// audio.js — procedural WebAudio sound for NEBULA PINBALL.
// No audio files: every effect is synthesized with oscillators and filtered
// noise, and the music is a tiny sequenced bassline + pad. The context is
// created lazily on the first user gesture (autoplay policy) and stays
// suspended in screenshot mode, so shots are silent and deterministic.

export function makeAudio() {
  const audio = {
    ctx: null,
    master: null,
    muted: false,
    musicTimer: null,
    musicStep: 0,
    // Bumper pitch ladder: consecutive bumpers climb the scale.
    bumperStep: 0,
  };

  audio.ensure = function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return true;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      audio.ctx = new Ctx();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.5;
      audio.master.connect(audio.ctx.destination);
      return true;
    } catch (e) {
      return false;
    }
  };

  function tone(freq, dur, type, vol, slideTo, delay = 0) {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime + delay;
    const osc = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, delay = 0) {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(audio.ctx.sampleRate * dur));
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = audio.ctx.createBufferSource();
    src.buffer = buf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(audio.master);
    src.start(t0);
  }

  const bumpScale = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 1046.5];

  audio.bumper = function bumper() {
    const f = bumpScale[audio.bumperStep % bumpScale.length];
    audio.bumperStep += 1;
    tone(f, 0.14, 'sine', 0.5, f * 1.5);
    tone(f * 2, 0.08, 'triangle', 0.18);
  };

  audio.sling = function sling() {
    tone(220, 0.08, 'square', 0.25, 330);
    noise(0.05, 0.12, 1800);
  };

  audio.flipper = function flipper() {
    tone(180, 0.05, 'square', 0.16, 120);
  };

  audio.lane = function lane() {
    tone(880, 0.12, 'sine', 0.35, 1320);
    tone(1320, 0.1, 'sine', 0.2, 1760, 0.05);
  };

  audio.target = function target() {
    tone(392, 0.1, 'square', 0.3, 523);
    tone(523, 0.12, 'square', 0.25, 784, 0.04);
  };

  audio.ramp = function ramp() {
    noise(0.35, 0.3, 900);
    tone(330, 0.3, 'sine', 0.25, 990);
  };

  audio.spinner = function spinner() {
    tone(1200, 0.05, 'triangle', 0.2, 1500);
  };

  audio.lock = function lock() {
    tone(262, 0.12, 'triangle', 0.4);
    tone(392, 0.12, 'triangle', 0.4, null, 0.1);
    tone(523, 0.2, 'triangle', 0.4, null, 0.2);
  };

  audio.kickback = function kickback() {
    noise(0.2, 0.35, 600);
    tone(150, 0.25, 'sawtooth', 0.3, 600);
  };

  audio.drain = function drain() {
    tone(392, 0.5, 'sine', 0.35, 98);
    tone(196, 0.5, 'triangle', 0.2, 65, 0.1);
  };

  audio.launch = function launch() {
    noise(0.25, 0.25, 500);
    tone(220, 0.25, 'sine', 0.25, 660);
  };

  audio.jackpot = function jackpot() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => tone(f, 0.22, 'triangle', 0.4, null, i * 0.07));
    noise(0.5, 0.15, 3000, 0.1);
  };

  audio.multiball = function multiball() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => tone(f, 0.25, 'square', 0.22, null, i * 0.08));
  };

  audio.mission = function mission() {
    const notes = [659.25, 783.99, 1046.5];
    notes.forEach((f, i) => tone(f, 0.18, 'triangle', 0.35, null, i * 0.09));
  };

  audio.wizard = function wizard() {
    const notes = [261.6, 329.6, 392, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.14, null, i * 0.06));
    tone(130.8, 1.2, 'sine', 0.3, 261.6);
  };

  audio.gameOver = function gameOver() {
    const notes = [392, 329.6, 261.6, 196];
    notes.forEach((f, i) => tone(f, 0.4, 'triangle', 0.3, null, i * 0.22));
  };

  // Music: a slow minor bassline + shimmer, sequenced on a timer.
  // Only runs after a user gesture; screenshots never start it.
  const bassline = [55, 0, 55, 65.41, 0, 55, 49, 58.27];
  audio.startMusic = function startMusic() {
    if (!audio.ctx || audio.musicTimer) return;
    audio.musicTimer = setInterval(() => {
      if (audio.muted || !audio.ctx) return;
      const step = audio.musicStep % bassline.length;
      const f = bassline[step];
      if (f) tone(f, 0.42, 'triangle', 0.16);
      if (step % 4 === 0) tone(220, 0.8, 'sine', 0.05, 233);
      audio.musicStep += 1;
    }, 480);
  };

  audio.stopMusic = function stopMusic() {
    if (audio.musicTimer) {
      clearInterval(audio.musicTimer);
      audio.musicTimer = null;
    }
  };

  audio.setMuted = function setMuted(m) {
    audio.muted = m;
    if (audio.master) audio.master.gain.value = m ? 0 : 0.5;
  };

  return audio;
}
