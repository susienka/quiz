// Drop transparent PNG artwork into these paths; names remain as fallbacks.
const MODERATORS = {
  1: { name: "Alex", image: "./assets/host1.png", fallbackEmoji: "🎤" },
  2: { name: "Maria", image: "./assets/host2.png", fallbackEmoji: "🎮" },
  3: { name: "Victor", image: "./assets/host3.png", fallbackEmoji: "👑" }
};

// The editable, grouped question bank is defined in prezentacia.html.
const CHALLENGES = [
  {
    kind: "sort",
    title: "🔢 SORTING: NEAREST TO FARTHEST",
    description: "Put the planets in order of their distance from the Sun.",
    prompts: ["Choose the first planet", "Choose the second planet", "Choose the third planet"],
    options: [["Mars", "Earth", "Mercury"], ["Mars", "Earth", "Mercury"], ["Mars", "Earth", "Mercury"]],
    correct: [2, 1, 0]
  },
  {
    kind: "match",
    title: "🔗 MATCHING: COUNTRIES AND CAPITALS",
    description: "Match each country to its capital on your phone.",
    prompts: ["Slovakia", "Austria", "Czechia"],
    options: [["Prague", "Bratislava", "Vienna"], ["Prague", "Bratislava", "Vienna"], ["Prague", "Bratislava", "Vienna"]],
    correct: [1, 2, 0]
  }
];

const el = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const shuffle = list => {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const code = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
el("headerRoomCode").textContent = `ROOM: ${code}`;
el("lobbyCode").textContent = code;
const state = {
  players: {}, phase: "lobby", phaseId: 0, round: 0, maxRounds: 4,
  timer: null, deadline: 0, currentQ: null, doors: [], used: new Set(),
  challenge: null, attacks: {}, connected: false
};
let channel = null;
let moderatorId = 0;

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id));
  document.querySelector(".stage").dataset.screen = id;
}
function status(text) {
  el("connectionStatus").textContent = text;
}
function send(event, payload) {
  if (!channel || !state.connected) {
    status("Connection lost. Waiting to reconnect.");
    return;
  }
  channel.send({ type: "broadcast", event, payload }).then(result => {
    if (result !== "ok") status("Could not send a message. Check your connection.");
  }).catch(() => status("Could not send a message. Check your connection."));
}
function setModerator(id, text) {
  const m = MODERATORS[id];
  el("modName").textContent = m.name;
  const speech = el("modSpeech");
  speech.textContent = text;
  speech.classList.remove("speaking");
  void speech.offsetWidth;
  speech.classList.add("speaking");
  if (moderatorId !== id) {
    const wrap = el("modAvatarWrap");
    wrap.textContent = m.name;
    if (m.image) {
      const img = document.createElement("img");
      img.alt = m.name;
      img.onerror = () => { if (img.parentNode === wrap) wrap.textContent = m.name; };
      img.src = m.image;
      wrap.replaceChildren(img);
    }
    const panel = document.querySelector(".moderator-panel");
    panel.dataset.host = id;
    panel.classList.remove("switching");
    void panel.offsetWidth;
    panel.classList.add("switching");
    moderatorId = id;
  }
}
function renderPlayers() {
  const players = Object.values(state.players);
  el("lobbyPlayers").innerHTML = players.map(p => `<div class="player-chip" style="--character-color:${characterColor(p.avatar)}">${characterImage(p.avatar)} ${escapeHTML(p.name)}</div>`).join("");
}
function rankedPlayers(finale = false) {
  return Object.values(state.players).sort((a, b) => (finale ? b.step - a.step : 0) || b.score - a.score);
}
function rememberRanks(finale = false) {
  state.previousRanks = Object.fromEntries(rankedPlayers(finale).map((p, i) => [p.id, i]));
}
function showLeaderboard(next, finale = false) {
  phase(finale ? "pyramid_leaderboard" : "leaderboard", 0);
  state.nextTransition = next;
  const players = rankedPlayers(finale);
  el("leaderboardList").innerHTML = `<div class="leaderboard-track" style="--count:${players.length}">${players.map((p, i) =>
    `<div class="score-row" data-rank="${i}" style="--rank-position:${state.previousRanks?.[p.id] ?? i};--character-color:${characterColor(p.avatar)}"><span class="score-player"><b class="rank-number">${i === 0 ? "👑" : i + 1}</b>${characterImage(p.avatar)} <span>${escapeHTML(p.name)}</span></span><span class="score-delta">${finale ? `+${p.lastStepDelta || 0} STEP` : `+${p.lastScoreDelta || 0} PTS`}</span><span class="pts">${finale ? `STEP ${p.step + 1}` : `${p.score} PTS`}</span></div>`).join("")}</div>`;
  showScreen("screen-leaderboard");
  showNext("CONTINUE ▶");
  syncAll();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (state.phase !== "leaderboard" && state.phase !== "pyramid_leaderboard") return;
    el("leaderboardList").querySelectorAll(".score-row").forEach(row => row.style.setProperty("--rank-position", row.dataset.rank));
  }));
}
function renderAnswerProgress(pyramid = false) {
  const container = el(pyramid ? "pyramidAnswerProgress" : "answerProgress");
  container.innerHTML = Object.values(state.players).map(p =>
    `<span class="answer-player${p.answer !== null ? " answered" : ""}">${characterImage(p.avatar)}<span>${escapeHTML(p.name)}</span><b>${p.answer !== null ? "✓" : state.closed ? "—" : "…"}</b></span>`).join("");
}
function renderAnswerChoices(pyramid = false) {
  const prefix = pyramid ? "pyr-opt" : "opt";
  state.currentQ.options.forEach((_, i) => {
    el(`${prefix}-voters-${i}`).innerHTML = Object.values(state.players).filter(p => p.answer === i).map(p =>
      `<span class="answer-voter" title="${escapeHTML(p.name)}">${characterImage(p.avatar)}<span>${escapeHTML(p.name)}</span></span>`).join("");
  });
}
function publicPlayers() {
  return Object.values(state.players).map(({ id, name, avatar }) => ({ id, name, avatar }));
}
function snapshot(playerId) {
  const p = state.players[playerId];
  const data = { targetId: playerId, phase: state.phase, phaseId: state.phaseId, deadline: state.deadline, hostTime: Date.now(), closed: state.closed, players: publicPlayers(), round: state.round };
  if (state.phase === "doors" || state.phase === "opening") Object.assign(data, {
    doors: state.doors, vote: p.vote, doorStats: doorStats(), openingDoor: state.openingDoor
  });
  if (state.phase === "powerplay") data.attacked = p.attacked;
  if (state.phase === "question_reading" || state.phase === "pyramid_reading") data.q = state.currentQ.q;
  if (state.phase === "question" || state.phase === "pyramid") Object.assign(data, {
    q: state.currentQ.q, options: state.currentQ.options, answered: p.answer !== null,
    attacks: state.attacks[playerId] || []
  });
  if (state.phase === "reveal" || state.phase === "pyramid_reveal") Object.assign(data, {
    q: state.currentQ.q, options: state.currentQ.options, correct: state.currentQ.correct, selected: p.answer
  });
  if (state.phase === "challenge") Object.assign(data, {
    challenge: { kind: state.challenge.kind, title: state.challenge.title, prompts: state.challenge.prompts, options: state.challenge.options },
    answered: p.answer !== null
  });
  if (state.phase === "winner") { data.winner = state.winner; data.winnerAvatar = state.winnerAvatar; }
  return data;
}
function syncAll() {
  Object.keys(state.players).forEach(id => send("state", snapshot(id)));
}
function phase(name, duration) {
  clearInterval(state.timer);
  state.phase = name;
  state.phaseId++;
  state.closed = false;
  state.deadline = duration ? Date.now() + duration : 0;
  el("nextBtn").style.display = "none";
  setMusicPhase(name);
}
function showNext(label) {
  el("nextBtn").textContent = label;
  el("nextBtn").style.display = "inline-block";
}
function countdown(duration, update, done) {
  const deadline = state.deadline;
  update(duration);
  state.timer = setInterval(() => {
    const remaining = Math.max(0, deadline - Date.now());
    update(remaining);
    if (!remaining) {
      clearInterval(state.timer);
      done();
    }
  }, 200);
}
function allAnswered(field) {
  return Object.values(state.players).every(p => p[field] !== null);
}
function speedPoints(maximum, duration, receivedAt) {
  return Math.max(1, Math.ceil(maximum * (state.deadline - receivedAt) / duration));
}
function initConnection() {
  if (SUPABASE_URL.includes("SEM_VLOZ") || SUPABASE_ANON_KEY.includes("SEM_VLOZ") || !window.supabase) {
    status("Add SUPABASE_URL and SUPABASE_ANON_KEY to both HTML files and reload.");
    return;
  }
  let sb;
  try { sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY); }
  catch (error) { status(`Invalid Supabase configuration: ${error.message}`); return; }
  channel = sb.channel(`quiz-room-${code}`, { config: { broadcast: { self: false, ack: true } } });
  channel.on("broadcast", { event: "join" }, ({ payload }) => {
    if (!payload || typeof payload.id !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(payload.id)) return;
    let player = state.players[payload.id];
    if (!player) {
      if (state.phase !== "lobby") {
        send("join_rejected", { targetId: payload.id, reason: "The game has already started. Please wait for a new room." });
        return;
      }
      if (typeof payload.name !== "string" || !payload.name.trim() || payload.name.trim().length > 16 ||
          !Object.hasOwn(CHARACTERS, payload.avatar)) return;
      player = state.players[payload.id] = { id: payload.id, name: payload.name.trim(), avatar: payload.avatar, score: 0, step: 0, answer: null, vote: null, attacked: false };
      renderPlayers();
    }
    send("state", snapshot(player.id));
  }).on("broadcast", { event: "action" }, ({ payload }) => {
    if (!payload || payload.phaseId !== state.phaseId || state.closed || (state.deadline && Date.now() >= state.deadline)) return;
    const p = state.players[payload.id];
    if (!p) return;
    if (state.phase === "doors" && payload.type === "vote" && Number.isInteger(payload.value) && payload.value >= 0 && payload.value < state.doors.length) {
      p.vote = payload.value;
      updateDoorVotesUI();
      syncAll();
    } else if (state.phase === "powerplay" && payload.type === "attack" && !p.attacked &&
      state.players[payload.targetId] && payload.targetId !== p.id && ["goo", "ice", "bomb"].includes(payload.value)) {
      p.attacked = true;
      (state.attacks[payload.targetId] ||= []).push(payload.value);
      send("state", snapshot(p.id));
    } else if ((state.phase === "question" || state.phase === "pyramid") && payload.type === "answer" &&
      p.answer === null && Number.isInteger(payload.value) && payload.value >= 0 && payload.value < 4) {
      p.answer = payload.value;
      const receivedAt = Date.now();
      p.answerOrder = ++state.answerSequence;
      p.pendingPoints = state.phase === "question" && payload.value === state.currentQ.correct ?
        speedPoints(1000, state.questionDuration, receivedAt) : 0;
      renderAnswerProgress(state.phase === "pyramid");
      send("state", snapshot(p.id));
      if (allAnswered("answer")) state.phase === "question" ? closeQuestion() : closePyramidQuestion();
    } else if (state.phase === "challenge" && payload.type === "challenge" && p.answer === null &&
      Array.isArray(payload.value) && payload.value.length === state.challenge.correct.length &&
      payload.value.every((v, i) => Number.isInteger(v) && v >= 0 && v < state.challenge.options[i].length)) {
      p.answer = payload.value;
      p.pendingPoints = payload.value.every((v, i) => v === state.challenge.correct[i]) ?
        speedPoints(500, state.challengeDuration, Date.now()) : 0;
      send("state", snapshot(p.id));
      if (allAnswered("answer")) closeChallenge();
    }
  }).subscribe((connection, error) => {
    state.connected = connection === "SUBSCRIBED";
    if (state.connected) { status("Room ready."); syncAll(); }
    else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(connection)) status(`Room disconnected (${error?.message || connection}). Check Supabase and your internet.`);
  });
}
function startGame() {
  if (!state.connected) { status("Connect the room to Supabase first."); return; }
  if (Object.keys(state.players).length < 2) { status("At least two players must join."); return; }
  if (Object.values(questionBank).filter(items => items.length).length < 4) {
    status("Add questions to at least four categories in the gear menu before starting.");
    return;
  }
  state.round = 1;
  startDoorsPhase();
}
function startDoorsPhase() {
  const duration = TIMINGS.doorVoteSeconds * 1000;
  phase("doors", duration);
  state.openingDoor = null;
  Object.values(state.players).forEach(p => { p.vote = null; p.answer = null; });
  state.attacks = {};
  const categories = Object.keys(questionBank).filter(key => questionBank[key].length)
    .map(key => ({ ...CATEGORY_META[key], key }));
  state.doors = categories.length > 4 ? shuffle(categories).slice(0, 4) : categories;
  setModerator(state.round <= 2 ? 1 : 2, `Round ${state.round}: pick a category door!`,
    state.round === 3 ? "midGameSwitch" : state.round <= 2 ? "chooseDoor" : null);
  const artworks = doorArtworks(state.doors);
  el("doorsGrid").innerHTML = state.doors.map((d, i) => {
    const art = artworks[i];
    return `<div class="door-card${art ? " has-art" : ""}" data-category="${escapeHTML(d.key)}" id="door-${i}"><div class="door-leaf">${art ? `<img class="door-art" src="${art}" alt="" onerror="this.closest('.door-card').classList.add('art-missing');this.remove()">` : ""}<div class="cat-icon">${escapeHTML(d.icon)}</div><div class="cat-name">${escapeHTML(d.name.toUpperCase())}</div></div><div class="used-counter" id="door-used-${i}"></div><div class="door-tokens" id="door-tokens-${i}"></div><div class="votes" id="door-votes-${i}">0%</div></div>`;
  }).join("");
  updateDoorVotesUI();
  showScreen("screen-doors");
  el("doorsStatus").textContent = "";
  syncAll();
  countdown(duration, ms => { el("doorsTimer").textContent = Math.ceil(ms / 1000); }, closeDoorVoting);
}
function doorStats() {
  const players = Object.values(state.players);
  return state.doors.map((_, i) => {
    const voters = players.filter(p => p.vote === i);
    return { percent: players.length ? Math.round(voters.length * 100 / players.length) : 0, voters: voters.map(({ name, avatar }) => ({ name, avatar })) };
  });
}
function updateDoorVotesUI() {
  const stats = doorStats();
  state.doors.forEach((door, i) => {
    el(`door-votes-${i}`).textContent = `${stats[i].percent}%`;
    el(`door-tokens-${i}`).innerHTML = stats[i].voters.map(p => `<span title="${escapeHTML(p.name)}">${characterImage(p.avatar)}</span>`).join("");
    const items = questionBank[door.key];
    el(`door-used-${i}`).textContent = `${items.filter(q => playedIds.has(q.id)).length}/${items.length} USED`;
  });
}
function closeDoorVoting() {
  if (state.phase !== "doors" || state.closed) return;
  clearInterval(state.timer);
  state.closed = true;
  const counts = state.doors.map((_, i) => Object.values(state.players).filter(p => p.vote === i).length);
  const max = Math.max(...counts);
  state.openingDoor = shuffle(counts.map((count, i) => count === max ? i : -1).filter(i => i >= 0))[0];
  el(`door-${state.openingDoor}`).classList.add("preview");
  el("doorsStatus").textContent = `VOTING CLOSED – WAITING FOR HOST • ${state.doors[state.openingDoor].name.toUpperCase()} LEADS`;
  showNext("OPEN DOOR ▶");
  syncAll();
}
function resolveDoors() {
  if (state.phase !== "doors" || !state.closed) return;
  const winner = state.openingDoor;
  state.chosenCategory = state.doors[winner].key;
  phase("opening", 0);
  el(`door-${winner}`).classList.remove("preview");
  el(`door-${winner}`).classList.add("winner");
  el("doorsStatus").textContent = "DOOR REVEALED – WAITING FOR HOST";
  showNext("NEXT: POWER PLAY ▶");
  syncAll();
}
function startPowerPlayPhase(category) {
  const duration = TIMINGS.powerPlaySeconds * 1000;
  phase("powerplay", duration);
  Object.values(state.players).forEach(p => { p.attacked = false; });
  showScreen("screen-powerplay");
  el("powerStatus").textContent = "";
  setModerator(state.round <= 2 ? 1 : 2, "Send your rivals slime, ice or bombs!");
  syncAll();
  countdown(duration, ms => { el("ppTimer").textContent = Math.ceil(ms / 1000); }, closePowerPlay);
}
function closePowerPlay() {
  if (state.phase !== "powerplay" || state.closed) return;
  clearInterval(state.timer);
  state.closed = true;
  el("powerStatus").textContent = "POWER PLAY CLOSED – WAITING FOR HOST";
  showNext("NEXT: QUESTION ▶");
  syncAll();
}
function pickQuestion(category) {
  let pool = questionPool.filter(q => (!category || q.categoryKey === category) && !state.used.has(q.id));
  if (!pool.length) {
    questionPool.filter(q => !category || q.categoryKey === category).forEach(q => state.used.delete(q.id));
    pool = questionPool.filter(q => !category || q.categoryKey === category);
  }
  const unseen = pool.filter(q => !playedIds.has(q.id));
  if (unseen.length) pool = unseen;
  const q = shuffle(pool)[0];
  state.used.add(q.id);
  state.currentQuestionWasUsed = playedIds.has(q.id);
  markQuestionUsed(q.id);
  return q;
}
function startQuestionPhase(category) {
  phase("question_reading", 0);
  state.currentQ = pickQuestion(category);
  state.answerSequence = 0;
  Object.values(state.players).forEach(p => { p.answer = null; p.pendingPoints = 0; });
  el("qCategoryBadge").textContent = `${state.currentQ.icon} ${state.currentQ.category.toUpperCase()}${state.currentQuestionWasUsed ? " • PLAYED ✓" : ""}`;
  el("qText").textContent = state.currentQ.q;
  el("qOptions").innerHTML = "";
  el("answerProgress").replaceChildren();
  el("qTimerWrap").hidden = true;
  showScreen("screen-question");
  el("questionStatus").textContent = "READ THE QUESTION – WAITING FOR HOST";
  setModerator(state.round <= 2 ? 1 : 2, "Listen carefully to the question!");
  showNext("SHOW ANSWERS ▶");
  syncAll();
}
function startQuestionAnswers() {
  const duration = TIMINGS.questionSeconds * 1000;
  phase("question", duration);
  state.questionDuration = duration;
  el("qOptions").innerHTML = state.currentQ.options.map((opt, i) =>
    `<div class="option-box" id="opt-${i}"><span class="opt-letter">${"ABCD"[i]}</span><span class="option-content"><span>${escapeHTML(opt)}</span><span class="answer-voters" id="opt-voters-${i}"></span></span></div>`).join("");
  renderAnswerProgress();
  el("qTimerWrap").hidden = false;
  el("questionStatus").innerHTML = 'TIME LEFT: <span id="questionTimer"></span>s';
  setModerator(state.round <= 2 ? 1 : 2, "Answer as quickly as you can!");
  syncAll();
  countdown(duration, ms => {
    el("qTimerBar").style.width = `${ms / duration * 100}%`;
    el("questionTimer").textContent = Math.ceil(ms / 1000);
  }, closeQuestion);
}
function closeQuestion() {
  if (state.phase !== "question" || state.closed) return;
  clearInterval(state.timer);
  state.closed = true;
  renderAnswerProgress();
  renderAnswerChoices();
  el("questionStatus").textContent = "ANSWERS CLOSED – WAITING FOR HOST";
  showNext("REVEAL ANSWER ▶");
  syncAll();
}
function revealAnswer() {
  if (state.phase !== "question" || !state.closed) return;
  rememberRanks();
  Object.values(state.players).forEach(p => { p.lastScoreDelta = p.pendingPoints; p.score += p.pendingPoints; p.pendingPoints = 0; });
  renderPlayers();
  phase("reveal", 0);
  state.currentQ.options.forEach((_, i) => el(`opt-${i}`).classList.add(i === state.currentQ.correct ? "correct" : "wrong"));
  el("questionStatus").textContent = "ANSWER REVEALED – WAITING FOR HOST";
  showNext("CONTINUE ▶");
  syncAll();
}
function handleNextAction() {
  if (state.phase === "doors" && state.closed) return resolveDoors();
  if (state.phase === "opening") return startPowerPlayPhase(state.chosenCategory);
  if (state.phase === "powerplay" && state.closed) return startQuestionPhase(state.chosenCategory);
  if (state.phase === "question_reading") return startQuestionAnswers();
  if (state.phase === "question" && state.closed) return revealAnswer();
  if (state.phase === "challenge" && state.closed) return revealChallenge();
  if (state.phase === "pyramid_reading") return startPyramidAnswers();
  if (state.phase === "pyramid" && state.closed) return revealPyramidAnswer();
  if (state.phase === "pyramid_reveal") {
    return state.winnerCandidate ? finishGame(state.players[state.winnerCandidate]) : showLeaderboard(nextPyramidQuestion, true);
  }
  if (["host_switch", "finale_switch", "leaderboard", "pyramid_leaderboard"].includes(state.phase)) {
    const next = state.nextTransition;
    state.nextTransition = null;
    return next();
  }
  if (state.phase !== "reveal" && state.phase !== "challenge_reveal") return;
  const resultPhase = state.phase;
  showLeaderboard(() => continueAfterResult(resultPhase));
}
function continueAfterResult(resultPhase) {
  if (resultPhase === "reveal" && state.round === 2 && moderatorId !== 2) {
    return hostTransition(2, "Your next host is ready! Let's take on a quick challenge.", startChallenge);
  }
  if (resultPhase === "reveal" && (state.round === 2 || state.round === 4)) return startChallenge();
  if (state.round < state.maxRounds) { state.round++; startDoorsPhase(); }
  else hostTransition(3, "Welcome to the grand finale! The pyramid awaits.", startPyramidPhase);
}
function hostTransition(id, speech, next) {
  phase(id === 3 ? "finale_switch" : "host_switch", 0);
  state.nextTransition = next;
  setModerator(id, speech);
  el("hostTransitionTitle").textContent = `WELCOME ${MODERATORS[id].name.toUpperCase()}!`;
  showScreen("screen-host-transition");
  showNext("CONTINUE ▶");
  syncAll();
}
function startChallenge() {
  state.challengeDuration = 20000;
  phase("challenge", state.challengeDuration);
  state.challenge = CHALLENGES[state.round === 2 ? 0 : 1];
  Object.values(state.players).forEach(p => { p.answer = null; p.pendingPoints = 0; });
  showScreen("screen-challenge");
  el("challengeStatus").textContent = "";
  el("challengeTitle").textContent = state.challenge.title;
  el("challengeText").textContent = `${state.challenge.description} Faster correct answers earn up to 500 points.`;
  renderChallengeBoard(false);
  // Druhý moderátor nastupuje pri prechode do druhej polovice.
  setModerator(2, "It's a quick challenge! Get it right for bonus points.");
  syncAll();
  countdown(state.challengeDuration, ms => { el("challengeTimer").textContent = Math.ceil(ms / 1000); }, closeChallenge);
}
function renderChallengeBoard(revealed) {
  const challenge = state.challenge;
  if (revealed) {
    el("challengeBoard").innerHTML = challenge.prompts.map((prompt, i) =>
      `<div class="challenge-result"><span>${escapeHTML(prompt)}</span><b aria-hidden="true">→</b><strong>${escapeHTML(challenge.options[i][challenge.correct[i]])}</strong></div>`).join("");
  } else {
    el("challengeBoard").innerHTML = `<div class="challenge-stage-column">${challenge.prompts.map(prompt =>
      `<div>${escapeHTML(prompt)}</div>`).join("")}</div><div class="challenge-stage-link" aria-hidden="true">↔</div><div class="challenge-stage-column">${challenge.options[0].map(option =>
      `<div>${escapeHTML(option)}</div>`).join("")}</div>`;
  }
}
function closeChallenge() {
  if (state.phase !== "challenge" || state.closed) return;
  clearInterval(state.timer);
  state.closed = true;
  el("challengeStatus").textContent = "CHALLENGE CLOSED – WAITING FOR HOST";
  showNext("REVEAL CHALLENGE ▶");
  syncAll();
}
function revealChallenge() {
  if (state.phase !== "challenge" || !state.closed) return;
  rememberRanks();
  Object.values(state.players).forEach(p => { p.lastScoreDelta = p.pendingPoints; p.score += p.pendingPoints; p.pendingPoints = 0; });
  renderPlayers();
  phase("challenge_reveal", 0);
  el("challengeText").textContent = "The correct connections are:";
  renderChallengeBoard(true);
  el("challengeStatus").textContent = "RESULT REVEALED – WAITING FOR HOST";
  showNext("CONTINUE ▶");
  syncAll();
}
function startPyramidPhase() {
  const players = Object.values(state.players);
  const maxScore = Math.max(1, ...players.map(p => p.score));
  players.forEach(p => { p.step = Math.min(4, Math.floor(p.score / maxScore * 4)); });
  setModerator(3, "The finale! Every correct answer takes you higher. First to the top wins!");
  showScreen("screen-pyramid");
  renderPyramid();
  nextPyramidQuestion();
}
function renderPyramid() {
  const wrap = el("pyramidWrap");
  if (!state.pyramidInitialized) {
    wrap.innerHTML = Array.from({ length: 8 }, (_, s) =>
      `<div class="pyramid-step${s === 7 ? " top" : ""}" style="width:${100 - s * 8}%"><span class="step-num">${s === 7 ? "👑" : s + 1}</span></div>`).join("");
    state.pyramidInitialized = true;
  }
  Object.values(state.players).forEach(p => {
    let token = document.getElementById(`pyr-token-${p.id}`);
    if (!token) {
      token = document.createElement("span");
      token.id = `pyr-token-${p.id}`;
      token.className = "pyr-token";
      token.innerHTML = `${characterImage(p.avatar)}<span>${escapeHTML(p.name)}</span>`;
      wrap.appendChild(token);
    }
    const peers = Object.values(state.players).filter(other => other.step === p.step);
    const width = 100 - p.step * 8;
    const availableWidth = wrap.clientWidth * width / 100;
    token.style.setProperty("--pyramid-avatar-size", `${Math.max(28, Math.min(110, availableWidth / (peers.length + 1) * 0.9))}px`);
    token.style.left = `${(100 - width) / 2 + width * (peers.indexOf(p) + 1) / (peers.length + 1)}%`;
    token.style.bottom = `${p.step * 12.5}%`;
    if (token.dataset.step !== undefined && Number(token.dataset.step) !== p.step) {
      token.classList.remove("hopping");
      void token.offsetWidth;
      token.classList.add("hopping");
    }
    token.dataset.step = p.step;
  });
}
function nextPyramidQuestion() {
  phase("pyramid_reading", 0);
  showScreen("screen-pyramid");
  renderPyramid();
  state.winnerCandidate = null;
  state.currentQ = pickQuestion();
  state.attacks = {};
  state.answerSequence = 0;
  Object.values(state.players).forEach(p => { p.answer = null; p.answerOrder = null; });
  el("pyrQuestionBox").textContent = `${state.currentQuestionWasUsed ? "PLAYED ✓ • " : ""}${state.currentQ.q}`;
  el("pyrOptions").innerHTML = "";
  el("pyramidAnswerProgress").replaceChildren();
  el("pyramidStatus").textContent = "READ THE QUESTION – WAITING FOR HOST";
  showNext("SHOW ANSWERS ▶");
  syncAll();
}
function startPyramidAnswers() {
  const duration = TIMINGS.questionSeconds * 1000;
  phase("pyramid", duration);
  el("pyrOptions").innerHTML = state.currentQ.options.map((opt, i) =>
    `<div class="option-box" id="pyr-opt-${i}"><span class="opt-letter">${"ABCD"[i]}</span><span class="option-content"><span>${escapeHTML(opt)}</span><span class="answer-voters" id="pyr-opt-voters-${i}"></span></span></div>`).join("");
  renderAnswerProgress(true);
  syncAll();
  countdown(duration, ms => { el("pyramidStatus").textContent = `TIME LEFT: ${Math.ceil(ms / 1000)}s`; }, closePyramidQuestion);
}
function closePyramidQuestion() {
  if (state.phase !== "pyramid" || state.closed) return;
  clearInterval(state.timer);
  state.closed = true;
  renderAnswerProgress(true);
  renderAnswerChoices(true);
  el("pyramidStatus").textContent = "ANSWERS CLOSED – WAITING FOR HOST";
  showNext("REVEAL ANSWER ▶");
  syncAll();
}
function revealPyramidAnswer() {
  if (state.phase !== "pyramid" || !state.closed) return;
  rememberRanks(true);
  Object.values(state.players).forEach(p => { p.lastStepDelta = 0; });
  const correctPlayers = Object.values(state.players)
    .filter(p => p.answer === state.currentQ.correct)
    .sort((a, b) => a.answerOrder - b.answerOrder);
  correctPlayers.forEach(p => { p.step++; p.lastStepDelta = 1; });
  state.winnerCandidate = correctPlayers.find(p => p.step >= 7)?.id || null;
  renderPyramid();
  phase("pyramid_reveal", 0);
  state.currentQ.options.forEach((_, i) => el(`pyr-opt-${i}`).classList.add(i === state.currentQ.correct ? "correct" : "wrong"));
  el("pyramidStatus").textContent = "ANSWER REVEALED – WAITING FOR HOST";
  showNext(state.winnerCandidate ? "ANNOUNCE WINNER ▶" : "NEXT FINALE QUESTION ▶");
  syncAll();
}
function finishGame(player) {
  phase("winner", 0);
  state.winner = player.name;
  state.winnerAvatar = player.avatar;
  el("winnerName").textContent = player.name;
  el("winnerAvatar").innerHTML = characterImage(player.avatar);
  showScreen("screen-winner");
  setModerator(3, `We have a winner! Congratulations, ${player.name}!`);
  syncAll();
}
document.addEventListener("question-bank-changed", () => { if (state.phase === "doors") updateDoorVotesUI(); });
window.addEventListener("resize", () => {
  if (state.pyramidInitialized && document.querySelector("#screen-pyramid.active")) renderPyramid();
});
for (const [name, path] of Object.entries({ lobby: "./assets/backgrounds/lobby.jpg", doors: "./assets/backgrounds/doors.jpg", pyramid: "./assets/backgrounds/pyramid.jpg" })) {
  const image = new Image();
  image.onload = () => document.querySelector(".stage").classList.add(`has-${name}-art`);
  image.onerror = () => console.warn(`Stage artwork unavailable: ${path}`);
  image.src = path;
}
setModerator(1, "Welcome to the show! Join on your phone with the room code.");
initConnection();
