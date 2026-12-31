const el = id => document.getElementById(id);
const PIN_KEY = "knowledge-show-remote-pin";
let client = null;
let channel = null;
let pin = "";
let connected = false;
let view = null;
let viewAt = 0;
let skipArmed = null;
let pingTimer = null;

function send(type, value) {
  if (!connected || !channel) return;
  channel.send({ type: "broadcast", event: "cmd", payload: { token: pin, type, value, phaseId: view?.phaseId } }).catch(() => {});
}
function pair(value) {
  pin = value.trim().toUpperCase();
  if (!/^[A-Z2-9]{8}$/.test(pin)) {
    el("pairStatus").textContent = "The PIN has 8 letters and numbers.";
    return;
  }
  if (SUPABASE_URL.includes("SEM_VLOZ") || !window.supabase) {
    el("pairStatus").textContent = "Add your Supabase settings to host.html and reload.";
    return;
  }
  try { client ||= supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY); }
  catch (error) { el("pairStatus").textContent = `Invalid Supabase configuration: ${error.message}`; return; }
  try { localStorage.setItem(PIN_KEY, pin); }
  catch (error) { console.warn("Could not save the PIN.", error); }
  disconnect();
  el("pairForm").hidden = true;
  el("remote").hidden = false;
  const nextChannel = client.channel(`quiz-host-${pin}`, { config: { broadcast: { self: false } } });
  channel = nextChannel;
  nextChannel.on("broadcast", { event: "host_state" }, ({ payload }) => {
    if (nextChannel !== channel || payload?.token !== pin) return;
    view = payload;
    viewAt = Date.now();
    render();
  }).subscribe(status => {
    if (nextChannel !== channel) return;
    connected = status === "SUBSCRIBED";
    if (connected) send("hello");
    renderLink();
  });
  pingTimer = setInterval(() => send("hello"), 5000);
}
function disconnect() {
  clearInterval(pingTimer);
  if (channel) client.removeChannel(channel);
  channel = null;
  connected = false;
  view = null;
}
function renderLink() {
  const online = connected && view && Date.now() - viewAt < 8000;
  el("linkStatus").textContent = online ? "CONNECTED" : connected ? "WAITING FOR MAIN SCREEN…" : "CONNECTING…";
  el("linkStatus").classList.toggle("online", Boolean(online));
  if (!online) ["nextBtn", "revealBtn", "pauseBtn", "skipBtn"].forEach(id => { el(id).disabled = true; });
  return online;
}
function renderTimer() {
  if (!renderLink()) return;
  const remaining = view.paused || !view.remaining ? view.remaining : Math.max(0, view.remaining - (Date.now() - viewAt));
  el("timer").textContent = view.paused ? `PAUSED ${Math.ceil(remaining / 1000)}s` :
    view.remaining ? `${Math.ceil(remaining / 1000)}s` : "—";
}
function render() {
  el("roomLabel").textContent = `ROOM ${view.room} · ${view.phase.replaceAll("_", " ").toUpperCase()}`;
  el("nextBtn").textContent = view.next || "WAIT FOR THE TIMER";
  el("nextBtn").disabled = !view.next;
  el("revealBtn").disabled = !view.canReveal;
  el("pauseBtn").disabled = !view.canPause;
  el("pauseBtn").textContent = view.paused ? "RESUME TIMER" : "PAUSE TIMER";
  el("skipBtn").disabled = !view.canSkip;
  if (!view.canSkip) resetSkip();
  el("cue").textContent = view.cue;
  el("questionBlock").hidden = !view.question;
  if (view.question) {
    el("question").textContent = `${view.question.category}: ${view.question.q}`;
    el("answers").replaceChildren(...view.question.options.map((option, i) => {
      const item = document.createElement("li");
      item.textContent = `${"ABCD"[i]}. ${option}${i === view.question.correct ? " ✓" : ""}`;
      item.classList.toggle("correct", i === view.question.correct);
      return item;
    }));
  }
  // Built once: replacing buttons on every update could swallow a tap.
  if (!el("hosts").children.length) {
    el("hosts").append(...["AUTO", ...view.hosts].map((label, id) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn secondary";
      button.textContent = id ? `${id} ${label}` : label;
      button.onclick = () => send("host", id);
      return button;
    }));
  }
  [...el("hosts").children].forEach((button, id) => button.setAttribute("aria-pressed", String(view.hostOverride === id)));
  el("muteBtn").textContent = view.soundOn ? "MUTE" : "UNMUTE";
  if (document.activeElement !== el("volume")) el("volume").value = view.volume;
  el("volumeLabel").textContent = `${el("volume").value}%`;
  el("audioHint").hidden = view.audioUnlocked;
  el("players").replaceChildren(...view.players.map(player => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const info = document.createElement("span");
    name.textContent = `${player.name}${player.boost ? " (x2)" : ""}${player.answered ? " ✓" : ""}`;
    info.textContent = view.phase.startsWith("pyramid") ? `STEP ${player.step + 1}` : `${player.score} PTS`;
    item.append(name, info);
    return item;
  }));
  renderTimer();
}
function resetSkip() {
  clearTimeout(skipArmed);
  skipArmed = null;
  el("skipBtn").textContent = "SKIP QUESTION";
}

el("pairForm").addEventListener("submit", event => {
  event.preventDefault();
  pair(el("pinInput").value);
});
el("nextBtn").addEventListener("click", () => {
  el("nextBtn").disabled = true;
  send("next");
});
el("revealBtn").addEventListener("click", () => {
  el("revealBtn").disabled = true;
  send("reveal");
});
el("pauseBtn").addEventListener("click", () => send("pause", !view.paused));
el("skipBtn").addEventListener("click", () => {
  if (skipArmed) {
    resetSkip();
    send("skip");
    return;
  }
  el("skipBtn").textContent = "TAP AGAIN TO SKIP";
  skipArmed = setTimeout(resetSkip, 3000);
});
el("muteBtn").addEventListener("click", () => send("sound", !view?.soundOn));
el("volume").addEventListener("input", () => {
  el("volumeLabel").textContent = `${el("volume").value}%`;
  send("volume", Number(el("volume").value));
});
el("unpairBtn").addEventListener("click", () => {
  disconnect();
  try { localStorage.removeItem(PIN_KEY); }
  catch (error) { console.warn("Could not forget the PIN.", error); }
  el("remote").hidden = true;
  el("pairForm").hidden = false;
});
setInterval(() => { if (!el("remote").hidden) renderTimer(); }, 250);

// A pairing link carries the PIN in the URL fragment, which is never sent to the web server.
let savedPin = new URLSearchParams(location.hash.slice(1)).get("pin");
if (savedPin) history.replaceState(null, "", location.pathname);
else {
  try { savedPin = localStorage.getItem(PIN_KEY); }
  catch (error) { console.warn("Could not load the saved PIN.", error); }
}
if (savedPin) {
  el("pinInput").value = savedPin;
  pair(savedPin);
}
