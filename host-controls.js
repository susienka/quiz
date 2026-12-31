const TIMINGS_KEY = "knowledge-show-timings-v1";
const MUSIC_KEY = "knowledge-show-music-v1";
const TIMING_KEYS = ["doorVoteSeconds", "powerPlaySeconds", "questionSeconds"];
const timingStatus = document.getElementById("timingStatus");
const timingWarning = document.getElementById("timingWarning");
const musicStatus = document.getElementById("musicStatus");
const musicPlayer = new Audio();
musicPlayer.loop = true;
musicPlayer.preload = "none";
let musicEnabled = true;
let musicVolume = 0.35;
let musicUnlocked = false;
let musicPhase = "lobby";
let musicSequence = 0;
let musicFade = null;
let musicSettingsError = "";

function validTimings(values) {
  return values && !Array.isArray(values) && TIMING_KEYS.every(key =>
    Number.isInteger(values[key]) && values[key] >= 1 && values[key] <= 300);
}
try {
  const saved = localStorage.getItem(TIMINGS_KEY);
  if (saved !== null) {
    const values = JSON.parse(saved);
    if (!validTimings(values)) throw new Error("Durations must be whole seconds from 1 to 300.");
    TIMING_KEYS.forEach(key => { TIMINGS[key] = values[key]; });
  }
} catch (error) {
  timingStatus.textContent = `Could not load saved timings: ${error.message}`;
  timingWarning.textContent = "Could not load saved timings. Check host settings.";
}
try {
  const saved = localStorage.getItem(MUSIC_KEY);
  if (saved !== null) {
    const values = JSON.parse(saved);
    if (typeof values.enabled !== "boolean" || typeof values.volume !== "number" ||
        !Number.isFinite(values.volume) || values.volume < 0 || values.volume > 1) {
      throw new Error("Invalid music settings.");
    }
    musicEnabled = values.enabled;
    musicVolume = values.volume;
  }
} catch (error) {
  musicSettingsError = `Could not load music settings: ${error.message}`;
  musicStatus.textContent = musicSettingsError;
}
TIMING_KEYS.forEach(key => { document.getElementById(key).value = TIMINGS[key]; });
document.getElementById("timingForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = Object.fromEntries(TIMING_KEYS.map(key => [key, Number(document.getElementById(key).value)]));
  if (!validTimings(values)) {
    timingStatus.textContent = "Enter whole seconds from 1 to 300.";
    return;
  }
  try {
    localStorage.setItem(TIMINGS_KEY, JSON.stringify(values));
    Object.assign(TIMINGS, values);
    timingStatus.textContent = "Timings saved for the next phase.";
    timingWarning.textContent = "";
  } catch (error) {
    timingStatus.textContent = `Could not save timings: ${error.message}`;
    timingWarning.textContent = "Could not save timings. Check host settings.";
  }
});
function saveMusicSettings() {
  try {
    localStorage.setItem(MUSIC_KEY, JSON.stringify({ enabled: musicEnabled, volume: musicVolume }));
    musicSettingsError = "";
  } catch (error) {
    musicSettingsError = `Could not save music settings: ${error.message}`;
    musicStatus.textContent = musicSettingsError;
  }
}
function updateMusicControls() {
  const toggle = document.getElementById("musicToggle");
  toggle.textContent = musicEnabled ? "SOUND ON" : "SOUND OFF";
  toggle.setAttribute("aria-pressed", String(musicEnabled));
  document.getElementById("musicVolume").value = Math.round(musicVolume * 100);
  document.getElementById("audioBtn").textContent = musicUnlocked ? "AUDIO ENABLED" : "ENABLE AUDIO";
}
function fadeMusic(from, to, sequence, done) {
  clearInterval(musicFade);
  const started = Date.now();
  musicFade = setInterval(() => {
    if (sequence !== musicSequence) { clearInterval(musicFade); return; }
    const progress = Math.min(1, (Date.now() - started) / 250);
    musicPlayer.volume = Math.max(0, Math.min(1, from + (to - from) * progress));
    if (progress === 1) {
      clearInterval(musicFade);
      musicFade = null;
      if (done) done();
    }
  }, 50);
}
function startMusic(track, userGesture = false) {
  if (!musicEnabled || (!musicUnlocked && !userGesture)) return;
  const path = MUSIC_TRACKS[track];
  if (!path) {
    musicStatus.textContent = `No music file is configured for ${track}.`;
    return;
  }
  const sequence = ++musicSequence;
  clearInterval(musicFade);
  const play = () => {
    if (sequence !== musicSequence) return;
    musicPlayer.pause();
    musicPlayer.src = path;
    musicPlayer.volume = 0;
    musicPlayer.play().then(() => {
      if (sequence !== musicSequence) return;
      musicUnlocked = true;
      updateMusicControls();
      musicStatus.textContent = musicSettingsError;
      fadeMusic(0, musicVolume, sequence, () => { musicPlayer.volume = musicVolume; });
    }).catch(error => {
      if (sequence !== musicSequence) return;
      musicStatus.textContent = `${musicSettingsError} Could not play ${path}: ${error.message}. Check the file or enable audio again.`.trim();
      updateMusicControls();
    });
  };
  if (userGesture || musicPlayer.paused) play();
  else fadeMusic(musicPlayer.volume, 0, sequence, play);
}
function setMusicPhase(phaseName) {
  const track = phaseName === "lobby" ? "lobby" :
    ["pyramid", "pyramid_reading", "pyramid_reveal", "pyramid_leaderboard", "winner", "awards", "finale_switch"].includes(phaseName) ? "finale" :
      ["question", "question_reading", "reveal"].includes(phaseName) ? "tension" : "gameplay";
  if (musicPhase === track && !musicPlayer.paused) return;
  musicPhase = track;
  startMusic(track);
}
document.getElementById("audioBtn").addEventListener("click", () => {
  sfx.unlock();
  if (!musicEnabled) {
    musicEnabled = true;
    saveMusicSettings();
    updateMusicControls();
  }
  startMusic(musicPhase, true);
});
document.getElementById("musicToggle").addEventListener("click", () => {
  musicEnabled = !musicEnabled;
  saveMusicSettings();
  updateMusicControls();
  if (musicEnabled) startMusic(musicPhase, true);
  else {
    const sequence = ++musicSequence;
    clearInterval(musicFade);
    if (!musicPlayer.paused) fadeMusic(musicPlayer.volume, 0, sequence, () => musicPlayer.pause());
    musicStatus.textContent = musicSettingsError;
  }
  syncAll();
});
document.getElementById("musicVolume").addEventListener("input", event => {
  musicVolume = Number(event.target.value) / 100;
  if (!musicFade) musicPlayer.volume = musicVolume;
  saveMusicSettings();
});
updateMusicControls();
