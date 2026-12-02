const patterns = {
  ready: [[290, 0, .14, .09]],
  start: [[440, 0, .19, .12]],
  hurry: [[350, 0, .09, .10]],
  wrong: [[121, 0, .18, .10], [92, .055, .19, .095]],
  correct: [[392, 0, .24, .12], [587, .08, .37, .10]],
  threshold: [[140, 0, .31, .11]],
  0: [[160, 0, .23, .13], [99, .16, .28, .09]],
  1: [[523.25, 0, .28, .12]],
  2: [[392, 0, .29, .11], [659.25, .095, .31, .11]],
  3: [[392, 0, .42, .12], [523.25, .09, .32, .12], [783.99, .20, .44, .11]],
  4: [[261.63, 0, .53, .16], [523.25, .10, .35, .11], [659.25, .19, .44, .11], [880, .29, .48, .09]],
  5: [[130.81, 0, 1.03, .20], [523.25, .05, .67, .12], [659.25, .17, .66, .14], [783.99, .28, .64, .12], [1046.50, .40, .75, .13], [1318.51, .54, .83, .10]],
  finish: [[329.63, 0, .44, .10], [440, .12, .44, .10], [523.25, .21, .55, .11], [659.25, .32, .71, .10]]
};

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
  }

  play(name) {
    if (!this.enabled() || !this.audio || this.audio.state !== 'running') return;
    const current = this.audio.currentTime;
    for (const [frequency, delay, duration, volume] of patterns[name] ?? []) {
      const wave = this.audio.createOscillator();
      const gain = this.audio.createGain();
      const start = current + delay;
      wave.type = frequency < 180 ? 'sine' : 'triangle';
      wave.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + .035);
      gain.gain.exponentialRampToValueAtTime(.001, start + duration);
      wave.connect(gain);
      gain.connect(this.master);
      wave.start(start);
      wave.stop(start + duration + .02);
    }
  }
}
