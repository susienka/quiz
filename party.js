// Main-screen party features: pause, skip, tie-breaker and the host remote bridge.
// Loaded before prezentacia.js and uses its globals only after it has started.
const HOST_TOKEN_KEY = "knowledge-show-host-token-v1";
const PAUSABLE_PHASES = ["doors", "powerplay", "question", "challenge", "pyramid"];
const SKIPPABLE_PHASES = ["question_reading", "question", "pyramid_reading", "pyramid"];
let hostToken = "";
let remoteChannel = null;
let remoteConnected = false;
let remoteSeenAt = 0;
let skipArmed = null;

function canPause() {
  return PAUSABLE_PHASES.includes(state.phase) && Boolean(state.deadline) && !state.closed;
}
function setPaused(paused) {
  if (!canPause() || paused === state.paused) return;
  if (paused) {
    const remaining = state.deadline - Date.now();
    if (remaining <= 0) return;
    state.pausedRemaining = remaining;
    state.paused = true;
    showNext("RESUME ▶");
  } else {
    // Moving the deadline keeps speed points and reaction times unaffected by the pause.
    state.deadline = Date.now() + state.pausedRemaining;
    state.paused = false;
    el("nextBtn").style.display = "none";
  }
  el("pauseBanner").hidden = !state.paused;
  syncAll();
}

function canSkipQuestion() {
  return SKIPPABLE_PHASES.includes(state.phase);
}
function updateSkipButton() {
  clearTimeout(skipArmed);
  skipArmed = null;
  el("skipBtn").textContent = "SKIP QUESTION";
  el("skipBtn").disabled = !canSkipQuestion();
}
function skipQuestion() {
  if (!canSkipQuestion()) return;
  clearInterval(state.timer);
  // It stays in state.used so the same game does not immediately draw it again.
  if (!state.currentQuestionWasUsed) unmarkQuestionUsed(state.currentQ.id);
  Object.values(state.players).forEach(p => { p.answer = null; p.pendingPoints = 0; p.pendingFastestMs = null; p.boost = false; });
  if (state.phase.startsWith("pyramid")) {
    nextPyramidQuestion();
    el("pyramidStatus").textContent = "QUESTION SKIPPED – READ THE NEW ONE";
  } else {
    startQuestionPhase(state.chosenCategory);
    el("questionStatus").textContent = "QUESTION SKIPPED – READ THE NEW ONE";
  }
}

function startDoorTieBreak() {
  const duration = TIEBREAK_SECONDS * 1000;
  phase("doors", duration);
  Object.values(state.players).forEach(p => { p.vote = null; });
  state.doors.forEach((_, i) => el(`door-${i}`).classList.toggle("tie-out", !state.tiedDoors.includes(i)));
  el("doorsStatus").textContent = "TIE-BREAKER! VOTE AGAIN – FASTEST VOTES WIN A DRAW";
  updateDoorVotesUI();
  sfx.play("whoosh");
  syncAll();
  countdown(duration, ms => { el("doorsTimer").textContent = Math.ceil(ms / 1000); }, closeDoorVoting);
}
// Among equally voted tied doors, the one whose last vote arrived first wins.
function breakDoorTie() {
  const votes = state.tiedDoors.map(door => {
    const voters = Object.values(state.players).filter(p => p.vote === door);
    return { door, count: voters.length, finished: Math.max(0, ...voters.map(p => p.voteAt)) };
  });
  const max = Math.max(...votes.map(v => v.count));
  if (!max) return shuffle(state.tiedDoors)[0];
  return votes.filter(v => v.count === max).sort((a, b) => a.finished - b.finished)[0].door;
}

function newHostToken() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), n => alphabet[n % alphabet.length]).join("");
}
function hostCue() {
  const names = list => list.map(p => p.name).join(", ");
  const players = Object.values(state.players);
  const leader = rankedPlayers(state.phase.startsWith("pyramid"))[0];
  if (state.paused) return "We're paused. Resume when everyone is ready.";
  switch (state.phase) {
    case "lobby": return players.length < 2 ? `Invite players: the room code is ${code}.` : `${players.length} players are in: ${names(players)}. Start the show!`;
    case "doors": return state.closed && state.openingDoor === null ? "It's a tie! Announce the tie-breaker." :
      state.tiedDoors ? "Tie-breaker: vote again, fast!" : `Round ${state.round}: pick a category door!`;
    case "opening": return `The winning door is ${state.doors[state.openingDoor].name}!`;
    case "powerplay": return "Power Play time: slime, freeze, bomb or bite your rivals!";
    case "question_reading": case "pyramid_reading": return state.finalists ?
      "SUDDEN DEATH! Only the tied leaders answer. Read the question." :
      state.phase === "pyramid_reading" ? "Read the question. Double or nothing is open!" : "Read the question aloud, then show the answers.";
    case "question": case "pyramid": return state.closed ? "Time's up! Look who picked what, then reveal." : "The clock is running, answer now!";
    case "reveal": return "Celebrate the correct answer and tease whoever missed it.";
    case "leaderboard": case "pyramid_leaderboard": return leader ? `${leader.name} is in the lead!` : "Here are the standings.";
    case "challenge": return state.closed ? "Challenge closed. Reveal the connections!" : "Quick challenge: connect the matching pairs!";
    case "challenge_reveal": return "These are the correct connections.";
    case "host_switch": case "finale_switch": return "Welcome the new host on stage!";
    case "pyramid_reveal": return state.winnerCandidate ? "Someone reached the summit. Build the suspense!" :
      state.finalists ? "A tie at the summit! Sudden death decides it." : "Watch the climb!";
    case "winner": return `${state.winner} wins the show!`;
    case "awards": return "Hand out the party awards and thank everyone.";
    default: return "";
  }
}
function remoteSnapshot() {
  const next = el("nextBtn");
  const q = state.currentQ && /^(question|pyramid|reveal)/.test(state.phase) ? state.currentQ : null;
  return {
    token: hostToken, room: code, phase: state.phase, phaseId: state.phaseId, round: state.round,
    next: state.phase === "lobby" ? "START THE SHOW ▶" : next.style.display !== "none" ? next.textContent : null,
    canReveal: Boolean(state.closed && ["question", "pyramid", "challenge"].includes(state.phase)),
    canPause: canPause(), paused: state.paused, canSkip: canSkipQuestion(),
    remaining: state.paused ? state.pausedRemaining : state.deadline && !state.closed ? Math.max(0, state.deadline - Date.now()) : 0,
    shownHost: moderatorId, hostOverride: state.hostOverride,
    hosts: Object.values(MODERATORS).map(m => m.name),
    soundOn: musicEnabled, volume: Math.round(musicVolume * 100), audioUnlocked: musicUnlocked,
    question: q && { q: q.q, options: q.options, correct: q.correct, category: q.category },
    cue: hostCue(),
    players: Object.values(state.players).map(p => ({ name: p.name, score: p.score, step: p.step, answered: p.answer !== null, boost: Boolean(p.boost) }))
  };
}
function pushRemoteState() {
  if (!remoteConnected || Date.now() - remoteSeenAt > 25000) return;
  remoteChannel.send({ type: "broadcast", event: "host_state", payload: remoteSnapshot() }).catch(() => {});
}
function runRemoteCommand({ type, value, phaseId }) {
  // Phase-bound commands are ignored if the show has already moved on (double taps, lag).
  const current = phaseId === state.phaseId;
  if (type === "next" && current) {
    if (state.phase === "lobby") startGame();
    else if (el("nextBtn").style.display !== "none") handleNextAction();
  } else if (type === "reveal" && current && state.closed && ["question", "pyramid", "challenge"].includes(state.phase)) {
    handleNextAction();
  } else if (type === "pause" && current) {
    setPaused(Boolean(value));
  } else if (type === "skip" && current) {
    skipQuestion();
  } else if (type === "host" && [0, 1, 2, 3].includes(value)) {
    state.hostOverride = value;
    setModerator(scriptedHost, el("modSpeech").textContent);
  } else if (type === "sound" && value !== musicEnabled) {
    el("musicToggle").click();
  } else if (type === "volume" && Number.isFinite(value) && value >= 0 && value <= 100) {
    el("musicVolume").value = value;
    el("musicVolume").dispatchEvent(new Event("input"));
  }
}
function connectRemote() {
  if (remoteChannel) realtimeClient.removeChannel(remoteChannel);
  remoteConnected = false;
  remoteSeenAt = 0;
  if (!realtimeClient) return;
  // The secret PIN is part of the channel name, so phones in the room cannot listen in.
  const nextChannel = realtimeClient.channel(`quiz-host-${hostToken}`, { config: { broadcast: { self: false } } });
  remoteChannel = nextChannel;
  nextChannel.on("broadcast", { event: "cmd" }, ({ payload }) => {
    if (nextChannel !== remoteChannel || payload?.token !== hostToken) return;
    remoteSeenAt = Date.now();
    el("remoteStatus").textContent = "REMOTE CONNECTED";
    if (payload.type !== "hello") runRemoteCommand(payload);
    pushRemoteState();
  }).subscribe(connection => {
    if (nextChannel === remoteChannel) remoteConnected = connection === "SUBSCRIBED";
  });
}
function initRemote() {
  try { hostToken = localStorage.getItem(HOST_TOKEN_KEY) || ""; }
  catch (error) { console.warn("Could not load the remote PIN.", error); }
  const saveToken = token => {
    hostToken = token;
    try { localStorage.setItem(HOST_TOKEN_KEY, token); }
    catch (error) { el("remoteStatus").textContent = "PIN COULD NOT BE SAVED"; }
    el("remotePin").textContent = token;
  };
  saveToken(/^[A-Z2-9]{8}$/.test(hostToken) ? hostToken : newHostToken());
  el("remoteShowPin").addEventListener("click", () => {
    el("remotePin").hidden = !el("remotePin").hidden;
    el("remoteShowPin").textContent = el("remotePin").hidden ? "SHOW REMOTE PIN" : "HIDE PIN";
  });
  el("remoteCopy").addEventListener("click", async () => {
    const link = new URL(`host.html#pin=${hostToken}`, location.href).href;
    try {
      await navigator.clipboard.writeText(link);
      el("remoteStatus").textContent = "LINK COPIED";
    } catch {
      el("remoteStatus").textContent = "COPY FAILED – TYPE THE PIN IN host.html";
    }
  });
  el("remoteNewPin").addEventListener("click", () => {
    saveToken(newHostToken());
    el("remoteStatus").textContent = "NEW PIN – PAIR THE REMOTE AGAIN";
    connectRemote();
  });
  el("skipBtn").addEventListener("click", () => {
    if (skipArmed) return skipQuestion();
    el("skipBtn").textContent = "CONFIRM SKIP?";
    skipArmed = setTimeout(updateSkipButton, 3000);
  });
  updateSkipButton();
  connectRemote();
  setInterval(pushRemoteState, 1000);
}
