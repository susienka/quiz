// Sound effects shared by the main screen and phones. SFX_CLIPS is set in each HTML file;
// a synthesized sound plays whenever a file is missing or cannot be decoded.
const sfx = (() => {
  let context = null;
  let output = null;
  const buffers = {};

  function tone(freq, { at = 0, length = .15, type = "sine", gain = .25, to = freq } = {}) {
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    volume.gain.setValueAtTime(.0001, start);
    volume.gain.exponentialRampToValueAtTime(gain, start + .01);
    volume.gain.exponentialRampToValueAtTime(.0001, start + length);
    oscillator.connect(volume).connect(output);
    oscillator.start(start);
    oscillator.stop(start + length);
  }
  function noise({ at = 0, length = .2, gain = .25, from = 1200, to = from, filter = "lowpass" } = {}) {
    const start = context.currentTime + at;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    const band = context.createBiquadFilter();
    const volume = context.createGain();
    source.buffer = buffer;
    band.type = filter;
    band.frequency.setValueAtTime(from, start);
    band.frequency.exponentialRampToValueAtTime(to, start + length);
    volume.gain.setValueAtTime(gain, start);
    volume.gain.exponentialRampToValueAtTime(.0001, start + length);
    source.connect(band).connect(volume).connect(output);
    source.start(start);
  }

  const synths = {
    tick: () => tone(880, { length: .09, type: "square", gain: .14 }),
    door: () => {
      tone(95, { length: .9, type: "sawtooth", gain: .12, to: 170 });
      noise({ length: .9, gain: .12, from: 250, to: 1400, filter: "bandpass" });
    },
    whoosh: () => noise({ length: .5, gain: .25, from: 300, to: 4000, filter: "bandpass" }),
    correct: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * .08, length: .25, type: "triangle" })),
    wrong: () => [220, 165].forEach((f, i) => tone(f, { at: i * .2, length: .3, type: "sawtooth", gain: .16 })),
    fanfare: () => [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) =>
      tone(f, { at: i * .15, length: i === 6 ? .9 : .2, type: "triangle", gain: .3 })),
    slime: () => {
      noise({ length: .35, gain: .35, from: 900, to: 180 });
      tone(240, { length: .3, to: 70 });
    },
    ice: () => [0, .05, .11].forEach(at => noise({ at, length: .07, gain: .3, from: 5000, to: 2500, filter: "highpass" })),
    bombFuse: () => noise({ length: .7, gain: .12, from: 3000, to: 6000, filter: "highpass" }),
    bombBoom: () => {
      noise({ length: .7, gain: .5, from: 900, to: 60 });
      tone(120, { length: .6, to: 35, gain: .4 });
    },
    chomp: () => [0, .16].forEach(at => {
      noise({ at, length: .08, gain: .35, from: 2200, to: 500, filter: "bandpass" });
      tone(180, { at, length: .08, type: "square", gain: .12, to: 90 });
    })
  };

  function load(name, path) {
    fetch(path).then(response => response.ok ? response.arrayBuffer() : null)
      .then(data => data && context.decodeAudioData(data))
      .then(buffer => { if (buffer) buffers[name] = buffer; })
      .catch(() => {});
  }

  const api = {
    isMuted: () => false,
    // Must be called from a tap or click, otherwise browsers keep audio blocked.
    unlock() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!context) {
        context = new Context();
        output = context.createGain();
        output.gain.value = .8;
        output.connect(context.destination);
        Object.entries(SFX_CLIPS).forEach(([name, path]) => load(name, path));
      }
      if (context.state !== "running") context.resume().catch(() => {});
    },
    play(name) {
      if (!context || context.state !== "running" || api.isMuted()) return;
      if (!buffers[name]) { synths[name]?.(); return; }
      const source = context.createBufferSource();
      source.buffer = buffers[name];
      source.connect(output);
      source.start();
    }
  };
  return api;
})();
