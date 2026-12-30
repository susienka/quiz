// Drop transparent PNG artwork into these paths; emoji remain as fallbacks.
const MODERATORS = {
  1: { name: "Alex", image: "./assets/host1.png", fallbackEmoji: "🎤" },
  2: { name: "Maria", image: "./assets/host2.png", fallbackEmoji: "🎮" },
  3: { name: "Victor", image: "./assets/host3.png", fallbackEmoji: "👑" }
};

// The editable, grouped question bank is defined in prezentacia.html.
const CHALLENGES = [
  {
    title: "🔢 SORTING: NEAREST TO FARTHEST",
    description: "Put the planets in order of their distance from the Sun.",
    prompts: ["Choose the first planet", "Choose the second planet", "Choose the third planet"],
    options: [["Mars", "Earth", "Mercury"], ["Mars", "Earth", "Mercury"], ["Mars", "Earth", "Mercury"]],
    correct: [2, 1, 0]
  },
  {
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
    wrap.textContent = m.fallbackEmoji;
    if (m.image) {
      const img = document.createElement("img");
      img.alt = m.name;
      img.onerror = () => { wrap.textContent = m.fallbackEmoji; };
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
  el("leaderboardList").innerHTML = [...players].sort((a, b) => b.score - a.score).map((p, i) =>
    `<div class="score-row" style="--character-color:${characterColor(p.avatar)}"><span class="score-player">${i + 1}. ${characterImage(p.avatar)} ${escapeHTML(p.name)}</span><span class="pts">${p.score} pts</span></div>`).join("");
}
function publicPlayers() {
  return Object.values(state.players).map(({ id, name, avatar }) => ({ id, name, avatar }));
}
function snapshot(playerId) {
  const p = state.players[playerId];
  const data = { targetId: playerId, phase: state.phase, phaseId: state.phaseId, deadline: state.deadline, players: publicPlayers(), round: state.round };
  if (state.phase === "doors" || state.phase === "opening") Object.assign(data, {
    doors: state.doors, vote: p.vote, doorStats: doorStats(), openingDoor: state.openingDoor
  });
  if (state.phase === "powerplay") data.attacked = p.attacked;
  if (state.phase === "question" || state.phase === "pyramid") Object.assign(data, {
    q: state.currentQ.q, options: state.currentQ.options, answered: p.answer !== null,
    attacks: state.attacks[playerId] || []
  });
  if (state.phase === "challenge") Object.assign(data, {
    challenge: { title: state.challenge.title, prompts: state.challenge.prompts, options: state.challenge.options },
    answered: p.answer !== null
  });
  if (state.phase === "winner") data.winner = state.winner;
  return data;
}
function syncAll() {
  Object.keys(state.players).forEach(id => send("state", snapshot(id)));
}
function phase(name, duration) {
  clearInterval(state.timer);
  state.phase = name;
  state.phaseId++;
  state.deadline = duration ? Date.now() + duration : 0;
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
    if (!payload || payload.phaseId !== state.phaseId || (state.deadline && Date.now() > state.deadline)) return;
    const p = state.players[payload.id];
    if (!p) return;
    if (state.phase === "doors" && payload.type === "vote" && Number.isInteger(payload.value) && payload.value >= 0 && payload.value < state.doors.length) {
      p.vote = payload.value;
      updateDoorVotesUI();
      syncAll();
      if (allAnswered("vote")) resolveDoors();
    } else if (state.phase === "powerplay" && payload.type === "attack" && !p.attacked &&
      state.players[payload.targetId] && payload.targetId !== p.id && ["goo", "ice", "bomb"].includes(payload.value)) {
      p.attacked = true;
      (state.attacks[payload.targetId] ||= []).push(payload.value);
      send("state", snapshot(p.id));
    } else if ((state.phase === "question" || state.phase === "pyramid") && payload.type === "answer" &&
      p.answer === null && Number.isInteger(payload.value) && payload.value >= 0 && payload.value < 4) {
      p.answer = payload.value;
      if (payload.value === state.currentQ.correct) {
        if (state.phase === "question") {
          p.score += Math.max(100, Math.round(1000 * (state.deadline - Date.now()) / 15000));
          renderPlayers();
        } else {
          p.step++;
          renderPyramid();
          setModerator(3, `${p.name} climbs one step higher!`);
          if (p.step >= 7) { finishGame(p); return; }
        }
      }
      send("state", snapshot(p.id));
      if (allAnswered("answer")) state.phase === "question" ? revealAnswer() : nextPyramidQuestion();
    } else if (state.phase === "challenge" && payload.type === "challenge" && p.answer === null &&
      Array.isArray(payload.value) && payload.value.length === state.challenge.correct.length &&
      payload.value.every((v, i) => Number.isInteger(v) && v >= 0 && v < state.challenge.options[i].length)) {
      p.answer = payload.value;
      if (payload.value.every((v, i) => v === state.challenge.correct[i])) p.score += 500;
      renderPlayers();
      send("state", snapshot(p.id));
      if (allAnswered("answer")) revealChallenge();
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
  state.round = 1;
  startDoorsPhase();
}
function startDoorsPhase() {
  phase("doors", 12000);
  Object.values(state.players).forEach(p => { p.vote = null; p.answer = null; });
  state.attacks = {};
  const categories = [...new Map(questionPool.map(q => [q.category, { name: q.category, icon: q.icon, key: q.categoryKey }])).values()];
  state.doors = categories.slice(0, 4);
  setModerator(state.round <= 2 ? 1 : 2, `Round ${state.round}: pick a category door!`,
    state.round === 3 ? "midGameSwitch" : state.round <= 2 ? "chooseDoor" : null);
  el("doorsGrid").innerHTML = state.doors.map((d, i) =>
    `<div class="door-card" data-category="${escapeHTML(d.key)}" id="door-${i}"><div class="used-counter" id="door-used-${i}"></div><div class="cat-icon">${escapeHTML(d.icon)}</div><div class="cat-name">${escapeHTML(d.name.toUpperCase())}</div><div class="door-tokens" id="door-tokens-${i}"></div><div class="votes" id="door-votes-${i}">0%</div></div>`).join("");
  updateDoorVotesUI();
  showScreen("screen-doors");
  el("nextBtn").style.display = "none";
  syncAll();
  countdown(12000, ms => { el("doorsTimer").textContent = Math.ceil(ms / 1000); }, resolveDoors);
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
function resolveDoors() {
  if (state.phase !== "doors") return;
  const counts = state.doors.map((_, i) => Object.values(state.players).filter(p => p.vote === i).length);
  const max = Math.max(...counts);
  const winner = shuffle(counts.map((count, i) => count === max ? i : -1).filter(i => i >= 0))[0];
  const category = state.doors[winner].name;
  state.openingDoor = winner;
  phase("opening", 0);
  el(`door-${winner}`).classList.add("winner");
  syncAll();
  state.timer = setTimeout(() => startPowerPlayPhase(category), 1800);
}
function startPowerPlayPhase(category) {
  phase("powerplay", 8000);
  Object.values(state.players).forEach(p => { p.attacked = false; });
  showScreen("screen-powerplay");
  setModerator(state.round <= 2 ? 1 : 2, "Send your rivals slime, ice or bombs!");
  syncAll();
  countdown(8000, ms => { el("ppTimer").textContent = Math.ceil(ms / 1000); }, () => startQuestionPhase(category));
}
function pickQuestion(category) {
  let pool = questionPool.filter(q => (!category || q.category === category) && !state.used.has(q));
  if (!pool.length) {
    questionPool.filter(q => !category || q.category === category).forEach(q => state.used.delete(q));
    pool = questionPool.filter(q => !category || q.category === category);
  }
  const unseen = pool.filter(q => !playedIds.has(q.id));
  if (unseen.length) pool = unseen;
  const q = shuffle(pool)[0];
  state.used.add(q);
  state.currentQuestionWasUsed = playedIds.has(q.id);
  markQuestionUsed(q.id);
  return q;
}
function startQuestionPhase(category) {
  phase("question", 15000);
  state.currentQ = pickQuestion(category);
  Object.values(state.players).forEach(p => { p.answer = null; });
  el("qCategoryBadge").textContent = `${state.currentQ.icon} ${state.currentQ.category.toUpperCase()}${state.currentQuestionWasUsed ? " • PLAYED ✓" : ""}`;
  el("qText").textContent = state.currentQ.q;
  el("qOptions").innerHTML = state.currentQ.options.map((opt, i) =>
    `<div class="option-box" id="opt-${i}"><span class="opt-letter">${"ABCD"[i]}</span><span>${escapeHTML(opt)}</span></div>`).join("");
  showScreen("screen-question");
  setModerator(state.round <= 2 ? 1 : 2, "Answer as quickly as you can!");
  syncAll();
  countdown(15000, ms => { el("qTimerBar").style.width = `${ms / 150}%`; }, revealAnswer);
}
function revealAnswer() {
  if (state.phase !== "question") return;
  phase("reveal", 0);
  state.currentQ.options.forEach((_, i) => el(`opt-${i}`).classList.add(i === state.currentQ.correct ? "correct" : "wrong"));
  el("nextBtn").style.display = "inline-block";
  syncAll();
}
function handleNextAction() {
  if (state.phase !== "reveal" && state.phase !== "challenge_reveal") return;
  el("nextBtn").style.display = "none";
  if (state.phase === "reveal" && (state.round === 2 || state.round === 4)) return startChallenge();
  if (state.round < state.maxRounds) { state.round++; startDoorsPhase(); }
  else startPyramidPhase();
}
function startChallenge() {
  phase("challenge", 20000);
  state.challenge = CHALLENGES[state.round === 2 ? 0 : 1];
  Object.values(state.players).forEach(p => { p.answer = null; });
  showScreen("screen-challenge");
  el("challengeTitle").textContent = state.challenge.title;
  el("challengeText").textContent = `${state.challenge.description} A correct answer earns 500 points.`;
  // Druhý moderátor nastupuje pri prechode do druhej polovice.
  setModerator(2, "It's a quick challenge! Get it right for bonus points.");
  syncAll();
  countdown(20000, ms => { el("challengeTimer").textContent = Math.ceil(ms / 1000); }, revealChallenge);
}
function revealChallenge() {
  if (state.phase !== "challenge") return;
  phase("challenge_reveal", 0);
  el("challengeText").textContent = `Correct: ${state.challenge.correct.map((v, i) => state.challenge.options[i][v]).join(" → ")}.`;
  el("nextBtn").style.display = "inline-block";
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
    token.style.left = `${(100 - width) / 2 + width * (peers.indexOf(p) + 1) / (peers.length + 1)}%`;
    token.style.bottom = `${p.step * 12.5}%`;
  });
}
function nextPyramidQuestion() {
  phase("pyramid", 11000);
  state.currentQ = pickQuestion();
  state.attacks = {};
  Object.values(state.players).forEach(p => { p.answer = null; });
  el("pyrQuestionBox").textContent = `${state.currentQuestionWasUsed ? "PLAYED ✓ • " : ""}${state.currentQ.q} — ${state.currentQ.options.map((o, i) => `${"ABCD"[i]}: ${o}`).join(" | ")}`;
  syncAll();
  countdown(11000, () => {}, nextPyramidQuestion);
}
function finishGame(player) {
  phase("winner", 0);
  state.winner = player.name;
  el("winnerName").textContent = player.name;
  showScreen("screen-winner");
  setModerator(3, `We have a winner! Congratulations, ${player.name}!`);
  syncAll();
}
document.addEventListener("question-bank-changed", () => { if (state.phase === "doors") updateDoorVotesUI(); });
setModerator(1, "Welcome to the show! Join on your phone with the room code.");
initConnection();
