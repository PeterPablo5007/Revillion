const patterns = {
  ready: [[290, 0, .14, .09]],
  start: [[440, 0, .19, .12]],
  hurry: [[350, 0, .09, .10]],
  wrong: [[121, 0, .18, .10], [92, .055, .19, .095]],
  suggest: [[392, 0, .13, .08], [440, .065, .16, .065]],
  correct: [[392, 0, .24, .12], [587, .08, .37, .10]],
  0: [[160, 0, .23, .13], [99, .16, .28, .09]],
  1: [[523.25, 0, .28, .12]],
  2: [[392, 0, .29, .11], [659.25, .095, .31, .11]],
  3: [[392, 0, .42, .12], [523.25, .09, .32, .12], [783.99, .20, .44, .11]],
  4: [[261.63, 0, .53, .16], [523.25, .10, .35, .11], [659.25, .19, .44, .11], [880, .29, .48, .09]],
  finish: [[329.63, 0, .44, .10], [440, .12, .44, .10], [523.25, .21, .55, .11], [659.25, .32, .71, .10]],
  'mayhem-bell': [[660, 0, .57, .16], [1327, 0, .3, .055], [991, .13, .47, .095]]
};

const depthPings = [
  [[147, 0, .23, .10]],
  [[196, 0, .24, .11], [392, .027, .17, .025]],
  [[247, 0, .25, .12], [494, .032, .19, .035]],
  [[330, 0, .29, .13], [660, .035, .21, .045]]
];

function waterNoise(audio) {
  const length = Math.floor(audio.sampleRate * 2);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 418;
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const white = seed / 2147483648 - 1;
    low = low * .95 + white * .05;
    samples[i] = white * .66 + low * .90;
  }
  return buffer;
}

export class Sound {
  constructor(enabled) { this.enabled = enabled; }

  unlock() {
    if (!this.enabled()) return;
    try {
      if (!this.audio) {
        const Engine = window.AudioContext ?? window.webkitAudioContext;
        if (!Engine) return;
        this.audio = new Engine();
        this.master = this.audio.createGain();
        this.master.gain.value = .48;
        this.master.connect(this.audio.destination);
      }
      if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
    } catch {}
  }

  applyPreference() {
    if (this.master) this.master.gain.setTargetAtTime(this.enabled() ? .48 : 0, this.audio.currentTime, .024);
    if (!this.enabled()) this.stopSink();
  }

  sink(progress) {
    if (!this.enabled() || !this.audio || this.audio.state !== 'running' || progress >= 1) {
      this.stopSink();
      return;
    }
    if (!this.sinking) {
      const source = this.audio.createBufferSource();
      source.buffer = this.water ??= waterNoise(this.audio);
      source.loop = true;
      const filter = this.audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = .55;
      filter.frequency.value = 1200;
      const gain = this.audio.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();
      this.sinking = { source, filter, gain, progress: -1, bubble: Math.floor(progress * 4) };
    }
    const sinking = this.sinking;
    if (progress - sinking.progress < .025) return;
    const now = this.audio.currentTime;
    const swell = Math.sin(Math.PI * progress);
    sinking.filter.frequency.setTargetAtTime(1200 - 880 * progress, now, .09);
    sinking.gain.gain.setTargetAtTime(.12 * (1 - progress) + .78 * swell, now, .055);
    sinking.progress = progress;

    const bubble = Math.floor(progress * 4);
    if (bubble > sinking.bubble && progress < .88) {
      const pitch = 250 - 117 * progress;
      this.tone(pitch, now + .01, .15, .07, { attack: .012, glide: pitch * 1.6, type: 'sine' });
    }
    sinking.bubble = bubble;
  }

  stopSink() {
    if (!this.sinking) return;
    const { source, filter, gain } = this.sinking;
    this.sinking = null;
    const now = this.audio.currentTime;
    gain.gain.setTargetAtTime(0, now, .016);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    source.stop(now + .09);
  }

  play(name, threshold) {
    if (!this.enabled() || !this.audio || this.audio.state !== 'running') return;
    const start = this.audio.currentTime + .012;
    if (name === 5) {
      this.legendary(start);
      return;
    }
    const notes = name === 'threshold' ? depthPings[threshold - 1] : patterns[name];
    for (const [frequency, delay, duration, volume] of notes ?? []) {
      this.tone(frequency, start + delay, duration, volume);
    }
  }

  legendary(start) {
    // A low impact, fast glass notes, and an octave that rings out on the reveal.
    this.tone(180, start, .32, .28, { attack: .008, glide: 54, type: 'sine' });
    this.tone(293.66, start + .034, .69, .12, { attack: .014, type: 'sine' });
    const bells = [
      [587.33, .024, .52, .24],
      [739.99, .105, .55, .19],
      [880.00, .185, .70, .19],
      [1174.66, .265, .95, .23],
      [1760.00, .414, 1.03, .065]
    ];
    for (const [pitch, delay, duration, volume] of bells) {
      this.tone(pitch, start + delay, duration, volume, { attack: .012, type: 'sine' });
      this.tone(pitch * 2.73, start + delay, .17, volume * .15, { attack: .006, type: 'sine' });
    }
  }

  tone(frequency, start, duration, volume, { attack = .035, glide, type = frequency < 180 ? 'sine' : 'triangle' } = {}) {
    const wave = this.audio.createOscillator();
    const gain = this.audio.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(frequency, start);
    if (glide) wave.frequency.exponentialRampToValueAtTime(glide, start + duration * .60);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    wave.connect(gain);
    gain.connect(this.master);
    wave.start(start);
    wave.stop(start + duration + .02);
  }
}
