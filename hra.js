const el = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let channel = null;
let playerId = "";
let name = "";
let avatar = "";
let connected = false;
let accepted = false;
let current = null;
let pending = null;
let joinInterval = null;
let joinTimeout = null;
let selectedAttack = "goo";
let iceRemaining = 0;
let effectQueue = [];
let challengeAnswers = [];
let selectedChallengeIndex = null;
const CHALLENGE_COLORS = ["#5deaff", "#ff8ed4", "#ffd576", "#a3f793", "#c79cff", "#ffad85"];
let hostClockOffset = 0;

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id));
}
function setStatus(text) {
  el(accepted ? "gameStatus" : "joinStatus").textContent = text;
}
function send(event, payload) {
  if (!connected || !channel) { setStatus("Connection lost. Waiting to reconnect."); return; }
  channel.send({ type: "broadcast", event, payload }).then(result => {
    if (result !== "ok") setStatus("Could not send message; retrying.");
  }).catch(() => setStatus("Could not send message; retrying."));
}
function sendJoin() {
  send("join", { id: playerId, name, avatar });
}
function action(type, value, extra = {}) {
  if (!current || current.closed) return;
  pending = { id: playerId, phaseId: current.phaseId, type, value, ...extra };
  send("action", pending);
}
function joinGame() {
  const code = el("roomInput").value.trim();
  name = el("nameInput").value.trim();
  avatar = el("avatarInput").value;
  if (!/^\d{4}$/.test(code) || !name || name.length > 16) {
    setStatus("Enter a 4-digit room code and a name (up to 16 characters).");
    return;
  }
  if (SUPABASE_URL.includes("SEM_VLOZ") || SUPABASE_ANON_KEY.includes("SEM_VLOZ") || !window.supabase) {
    setStatus("Add your Supabase settings to both HTML files and reload.");
    return;
  }
  let sb;
  try { sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY); }
  catch (error) { setStatus(`Invalid Supabase configuration: ${error.message}`); return; }
  const storageKey = `quiz-player-${code}`;
  playerId = sessionStorage.getItem(storageKey) || crypto.randomUUID();
  sessionStorage.setItem(storageKey, playerId);
  el("joinBtn").disabled = true;
  setStatus("Connecting to the room…");
  channel = sb.channel(`quiz-room-${code}`, { config: { broadcast: { self: false, ack: true } } });
  channel.on("broadcast", { event: "state" }, ({ payload }) => {
    if (!payload || payload.targetId !== playerId) return;
    accepted = true;
    clearTimeout(joinTimeout);
    el("joinStatus").textContent = "";
    setStatus("");
    receiveState(payload);
  }).on("broadcast", { event: "join_rejected" }, ({ payload }) => {
    if (payload?.targetId !== playerId) return;
    stopJoining(payload.reason);
  }).subscribe((status, error) => {
    connected = status === "SUBSCRIBED";
    if (connected) {
      setStatus(accepted ? "Reconnected." : "Looking for the host…");
      sendJoin();
    } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
      setStatus(`Connection lost (${error?.message || status}). Check your internet.`);
    }
  });
  joinInterval = setInterval(() => {
    if (connected) {
      sendJoin();
      if (pending && current?.phaseId === pending.phaseId) send("action", pending);
    }
  }, 3000);
  joinTimeout = setTimeout(() => {
    if (!accepted) stopJoining("The host is not responding. Check the code, Supabase settings and main screen.");
  }, 15000);
}
function stopJoining(message) {
  clearInterval(joinInterval);
  clearTimeout(joinTimeout);
  connected = false;
  if (channel) channel.unsubscribe();
  channel = null;
  el("joinBtn").disabled = false;
  setStatus(message);
}
function receiveState(data) {
  if (current && data.phaseId < current.phaseId) return;
  if (current && data.phaseId === current.phaseId && Number.isFinite(data.hostTime) &&
      Number.isFinite(current.hostTime) && data.hostTime < current.hostTime) return;
  if (current && data.phaseId === current.phaseId && current.closed && !data.closed) return;
  const changed = !current || data.phaseId !== current.phaseId;
  current = data;
  if (Number.isFinite(data.hostTime)) hostClockOffset = data.hostTime - Date.now();
  if (pending && (pending.phaseId !== data.phaseId ||
      data.closed ||
      (pending.type === "vote" && data.vote === pending.value) ||
      (pending.type === "attack" && data.attacked) ||
      (["answer", "challenge"].includes(pending.type) && data.answered))) pending = null;
  if (!changed) {
    if (data.phase === "doors") renderDoorStats(data);
    if (data.closed) lockPhaseInputs();
    renderPhaseStatus();
    return;
  }
  clearEffects();
  if (data.phase === "doors" || data.phase === "opening") {
    const artworks = doorArtworks(data.doors);
    el("doorsList").innerHTML = data.doors.map((d, i) => {
      const art = artworks[i];
      return `<button class="btn door${art ? " has-art" : ""}${data.vote === i ? " selected" : ""}${data.phase === "opening" && data.openingDoor === i ? " winner" : ""}" ${data.phase === "opening" || data.closed ? "disabled" : ""} data-category="${escapeHTML(d.key || d.name.toLowerCase())}" onclick="voteDoor(${i}, this)">${art ? `<img class="mobile-door-art" src="${art}" alt="" onerror="this.parentElement.classList.add('art-missing');this.remove()">` : ""}<span class="mobile-door-icon">${escapeHTML(d.icon)}</span><span class="mobile-door-name">${escapeHTML(d.name.toUpperCase())}</span><span class="mobile-tokens" id="mobile-tokens-${i}"></span><span class="mobile-votes" id="mobile-votes-${i}">0%</span></button>`;
    }).join("");
    showScreen("screen-doors");
    renderDoorStats(data);
  } else if (data.phase === "powerplay") {
    el("targetsList").innerHTML = data.players.filter(p => p.id !== playerId).map(p =>
      `<button class="btn" ${data.attacked || data.closed ? "disabled" : ""} onclick="sendAttack('${escapeHTML(p.id)}', this)">${characterImage(p.avatar)} ${escapeHTML(p.name)}</button>`).join("");
    document.querySelectorAll(".btn.pp").forEach(button => { button.disabled = Boolean(data.closed); });
    showScreen("screen-powerplay");
  } else if (data.phase === "question_reading" || data.phase === "pyramid_reading") {
    el("qText").textContent = data.q;
    el("optionsList").replaceChildren();
    showScreen("screen-question");
  } else if (data.phase === "question" || data.phase === "pyramid") {
    el("qText").textContent = data.q;
    el("optionsList").innerHTML = data.options.map((opt, i) =>
      `<button class="btn opt" ${data.answered || data.closed ? "disabled" : ""} onclick="submitAnswer(${i}, this)">${"ABCD"[i]}: ${escapeHTML(opt)}</button>`).join("");
    showScreen("screen-question");
    if (!data.answered && !data.closed) {
      effectQueue = [...data.attacks];
      nextEffect();
    }
  } else if (data.phase === "reveal" || data.phase === "pyramid_reveal") {
    el("qText").textContent = data.q;
    el("optionsList").innerHTML = data.options.map((opt, i) =>
      `<button class="btn opt${i === data.correct ? " answer-correct" : i === data.selected ? " answer-wrong" : ""}" disabled>${"ABCD"[i]}: ${escapeHTML(opt)}${i === data.correct ? " ✓" : ""}</button>`).join("");
    showScreen("screen-question");
  } else if (data.phase === "challenge") {
    challengeAnswers = Array(data.challenge.prompts.length).fill(null);
    selectedChallengeIndex = null;
    el("challengeTitle").textContent = data.challenge.title;
    showScreen("screen-challenge");
    if (data.answered || data.closed) {
      el("challengeProgress").textContent = "Answer sent!";
      el("challengeOptions").innerHTML = "";
    } else renderChallenge();
  } else if (data.phase === "winner") {
    el("winnerText").textContent = `Winner: ${data.winner}!`;
    el("winnerAvatar").innerHTML = characterImage(data.winnerAvatar);
    showScreen("screen-winner");
  } else {
    el("waitText").textContent = data.phase === "lobby" ? `Welcome, ${name}! Waiting for the show to start.` :
      data.phase === "opening" ? "The doors are opening!" : "Watch the main screen.";
    showScreen("screen-wait");
  }
  if (data.closed) lockPhaseInputs();
  renderPhaseStatus();
  function renderDoorStats(data) {
    if (!data.doorStats) return;
    data.doorStats.forEach((stats, i) => {
      const votes = el(`mobile-votes-${i}`);
      const tokens = el(`mobile-tokens-${i}`);
      if (votes && tokens) {
        votes.textContent = `${stats.percent}%`;
        tokens.innerHTML = stats.voters.map(p => `<span title="${escapeHTML(p.name)}">${characterImage(p.avatar)}</span>`).join("");
      }
    });
    document.querySelectorAll("#doorsList .door").forEach((button, i) => {
      button.classList.toggle("preview", data.phase === "doors" && data.closed && data.openingDoor === i);
      if (data.closed) button.disabled = true;
    });
  }
}
function lockPhaseInputs() {
  clearEffects();
  document.querySelectorAll("#doorsList button, #targetsList button, .btn.pp, #optionsList button, #challengeOptions button")
    .forEach(button => { button.disabled = true; });
}
function renderPhaseStatus() {
  if (!current) return;
  const messages = {
    doors: "VOTING CLOSED – WAITING FOR HOST",
    powerplay: "POWER PLAY CLOSED – WAITING FOR HOST",
    question: "ANSWERS CLOSED – WAITING FOR HOST",
    pyramid: "FINALE PAUSED – WAITING FOR HOST",
    challenge: "CHALLENGE CLOSED – WAITING FOR HOST"
  };
  const status = el("gamePhaseStatus");
  if (current.closed && messages[current.phase]) status.textContent = messages[current.phase];
  else if (current.deadline && messages[current.phase]) {
    const remaining = Math.max(0, Math.ceil((current.deadline - Date.now() - hostClockOffset) / 1000));
    status.textContent = remaining ? `TIME LEFT: ${remaining}s` : "TIME'S UP – WAITING FOR HOST";
  } else if (["question_reading", "pyramid_reading"].includes(current.phase)) {
    status.textContent = "LISTEN TO THE QUESTION – ANSWERS COMING NEXT";
  } else if (["reveal", "pyramid_reveal"].includes(current.phase)) {
    status.textContent = "CORRECT ANSWER REVEALED – WAITING FOR HOST";
  } else if (["opening", "challenge_reveal", "host_switch", "finale_switch", "leaderboard", "pyramid_leaderboard"].includes(current.phase)) {
    status.textContent = "WAITING FOR HOST";
  } else status.textContent = "";
}
setInterval(renderPhaseStatus, 250);
function voteDoor(index, btn) {
  document.querySelectorAll("#doorsList .btn").forEach(b => b.classList.remove("selected"));
  btn.classList.add("selected");
  action("vote", index);
}
function selectAttack(type, btn) {
  selectedAttack = type;
  document.querySelectorAll(".btn.pp").forEach(b => b.classList.remove("selected"));
  btn.classList.add("selected");
}
function sendAttack(targetId, btn) {
  document.querySelectorAll("#targetsList .btn").forEach(b => { b.disabled = true; });
  btn.textContent = "Sending… ✅";
  action("attack", selectedAttack, { targetId });
}
function submitAnswer(index, btn) {
  document.querySelectorAll("#optionsList .btn").forEach(b => { b.disabled = true; });
  btn.classList.add("selected");
  action("answer", index);
}
function renderChallenge() {
  const challenge = current.challenge;
  const choices = [...new Set(challenge.options.flat())];
  const matched = challengeAnswers.filter(value => value !== null).length;
  el("challengeProgress").textContent = selectedChallengeIndex === null ?
    `${matched}/${challenge.prompts.length} CONNECTED · TAP A LEFT CIRCLE` : "NOW TAP A RIGHT CIRCLE TO CONNECT";
  el("challengeOptions").innerHTML = `<div class="challenge-board">
    <svg class="challenge-lines" aria-hidden="true"></svg>
    <div class="challenge-column">${challenge.prompts.map((prompt, i) =>
      `<button type="button" class="challenge-node left${selectedChallengeIndex === i ? " selected" : ""}${challengeAnswers[i] !== null ? " paired" : ""}" style="--pair-color:${CHALLENGE_COLORS[i % CHALLENGE_COLORS.length]}" aria-pressed="${selectedChallengeIndex === i}" onclick="challengeSelectPrompt(${i})"><span>${escapeHTML(prompt)}</span><span class="challenge-dot" id="challenge-left-${i}">${challengeAnswers[i] !== null ? "✓" : i + 1}</span></button>`).join("")}</div>
    <div class="challenge-column">${choices.map((option, i) => {
      const owner = challengeAnswers.findIndex((value, row) => value !== null && challenge.options[row][value] === option);
      const unavailable = selectedChallengeIndex !== null && !challenge.options[selectedChallengeIndex].includes(option);
      return `<button type="button" class="challenge-node right${owner >= 0 ? " paired" : ""}" style="--pair-color:${owner >= 0 ? CHALLENGE_COLORS[owner % CHALLENGE_COLORS.length] : "#83cfff"}" ${unavailable ? "disabled" : ""} onclick="challengeSelectOption(${i})"><span class="challenge-dot" id="challenge-right-${i}">${owner >= 0 ? "✓" : ""}</span><span>${escapeHTML(option)}</span></button>`;
    }).join("")}</div></div>
    <p class="challenge-hint">Tap a connection again to remove it. You can change your choices before submitting.</p>
    <button class="btn challenge-submit" type="button" onclick="submitChallenge()" ${matched !== challenge.prompts.length ? "disabled" : ""}>LOCK IN CONNECTIONS ▶</button>`;
  drawChallengeLines();
  requestAnimationFrame(drawChallengeLines);
}
function challengeSelectPrompt(index) {
  if (!current || current.phase !== "challenge" || current.closed || current.answered) return;
  selectedChallengeIndex = index;
  renderChallenge();
}
function challengeSelectOption(index) {
  if (!current || current.phase !== "challenge" || current.closed || current.answered) return;
  if (selectedChallengeIndex === null) {
    el("challengeProgress").textContent = "FIRST TAP A LEFT CIRCLE";
    return;
  }
  const options = current.challenge.options;
  const choice = [...new Set(options.flat())][index];
  const optionIndex = options[selectedChallengeIndex].indexOf(choice);
  if (optionIndex < 0) return;
  const previous = challengeAnswers[selectedChallengeIndex];
  challengeAnswers = challengeAnswers.map((value, row) =>
    value !== null && options[row][value] === choice ? null : value);
  challengeAnswers[selectedChallengeIndex] = previous === optionIndex ? null : optionIndex;
  selectedChallengeIndex = null;
  renderChallenge();
}
function submitChallenge() {
  if (!current || current.phase !== "challenge" || current.closed || current.answered ||
      challengeAnswers.some(value => value === null)) return;
  document.querySelectorAll("#challengeOptions button").forEach(button => { button.disabled = true; });
  el("challengeProgress").textContent = "CONNECTIONS SENT – WAITING FOR THE HOST";
  action("challenge", [...challengeAnswers]);
}
function drawChallengeLines() {
  if (current?.phase !== "challenge") return;
  const board = el("challengeOptions").querySelector(".challenge-board");
  if (!board) return;
  const svg = board.querySelector(".challenge-lines");
  const bounds = svg.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  svg.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
  const choices = [...new Set(current.challenge.options.flat())];
  svg.innerHTML = challengeAnswers.map((value, row) => {
    if (value === null) return "";
    const right = choices.indexOf(current.challenge.options[row][value]);
    const start = el(`challenge-left-${row}`).getBoundingClientRect();
    const end = el(`challenge-right-${right}`).getBoundingClientRect();
    const x1 = start.left + start.width / 2 - bounds.left, y1 = start.top + start.height / 2 - bounds.top;
    const x2 = end.left + end.width / 2 - bounds.left, y2 = end.top + end.height / 2 - bounds.top;
    const middle = (x1 + x2) / 2;
    return `<path d="M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}" stroke="${CHALLENGE_COLORS[row % CHALLENGE_COLORS.length]}" />`;
  }).join("");
}
window.addEventListener("resize", drawChallengeLines);
function clearEffects() {
  effectQueue = [];
  el("gooCanvas").style.display = "none";
  el("iceOverlay").style.display = "none";
  el("bombOverlay").replaceChildren();
}
function nextEffect() {
  const effect = effectQueue.shift();
  if (effect) {
    const screen = document.querySelector(".screen.active");
    screen.classList.remove("shaking");
    void screen.offsetWidth;
    screen.classList.add("shaking");
  }
  if (effect === "goo") activateGoo();
  if (effect === "ice") activateIce();
  if (effect === "bomb") activateBombs();
}
function activateGoo() {
  const canvas = el("gooCanvas");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.display = "block";
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.globalCompositeOperation = "source-over";
  const slime = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  slime.addColorStop(0, "rgba(180, 255, 66, 0.98)");
  slime.addColorStop(0.45, "rgba(61, 235, 32, 0.98)");
  slime.addColorStop(1, "rgba(10, 151, 54, 0.98)");
  ctx.fillStyle = slime;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#073b18";
  ctx.font = "bold 22px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("WIPE AWAY THE SLIME!", canvas.width / 2, canvas.height / 2);
  ctx.globalCompositeOperation = "destination-out";
  let down = false;
  let last = null;
  let moves = 0;
  function erase(e) {
    if (!down) return;
    e.preventDefault();
    ctx.lineWidth = 90;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(last?.x ?? e.clientX, last?.y ?? e.clientY);
    ctx.lineTo(e.clientX + 0.01, e.clientY + 0.01);
    ctx.stroke();
    last = { x: e.clientX, y: e.clientY };
    if (++moves % 8 !== 0) return;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0, total = 0;
    for (let y = 0; y < canvas.height; y += 20) {
      for (let x = 0; x < canvas.width; x += 20) {
        total++;
        if (pixels[(y * canvas.width + x) * 4 + 3] < 30) cleared++;
      }
    }
    if (cleared / total >= 0.35) {
      canvas.style.display = "none";
      down = false;
      nextEffect();
    }
  }
  canvas.onpointerdown = e => { down = true; last = null; canvas.setPointerCapture(e.pointerId); erase(e); };
  canvas.onpointermove = erase;
  canvas.onpointerup = () => { down = false; last = null; };
  canvas.onpointercancel = () => { down = false; last = null; };
}
function activateIce() {
  iceRemaining = 5;
  el("iceTaps").textContent = iceRemaining;
  el("iceOverlay").style.display = "flex";
}
function tapIce() {
  if (--iceRemaining <= 0) {
    el("iceOverlay").style.display = "none";
    nextEffect();
  } else el("iceTaps").textContent = iceRemaining;
}
function activateBombs() {
  const wrap = el("bombOverlay");
  wrap.replaceChildren();
  for (let i = 0; i < 5; i++) {
    const button = document.createElement("button");
    button.className = "bomb-badge";
    button.textContent = "💣";
    button.setAttribute("aria-label", "Remove bomb");
    button.style.cssText = `left:${8 + (i % 3) * 30}%;top:${25 + Math.floor(i / 3) * 23}%;pointer-events:auto;background:none;border:0;cursor:pointer`;
    button.onclick = () => { button.remove(); if (!wrap.children.length) nextEffect(); };
    wrap.appendChild(button);
  }
}
