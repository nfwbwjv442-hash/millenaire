'use strict';
// ============================================================================
//  Audio synthétisé (aucun fichier externe) : effets et musique générative
// ============================================================================
const SFX = {
  ctx: null, master: null, musicGain: null, sfxGain: null, delay: null,
  musicOn: true, sfxOn: true, musicTimer: null, step: 0,
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.55; this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
    // écho doux pour la musique
    this.delay = this.ctx.createDelay(1.5); this.delay.delayTime.value = 0.42;
    const fb = this.ctx.createGain(); fb.gain.value = 0.38;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    this.delay.connect(lp); lp.connect(fb); fb.connect(this.delay); lp.connect(this.musicGain);
    if (this.musicOn) this.startMusic();
  },
  tone(freq, dur, type = 'sine', vol = 0.3, when = 0, dest = null, attack = 0.005) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  },
  noise(dur, vol = 0.3, when = 0, freq = 1200, q = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start(t);
  },
  play(name) {
    if (!this.sfxOn || !this.ctx) return;
    switch (name) {
      case 'click': this.tone(880, 0.05, 'triangle', 0.12); break;
      case 'select': this.tone(660, 0.07, 'triangle', 0.15); this.tone(990, 0.08, 'triangle', 0.1, 0.04); break;
      case 'move': this.noise(0.09, 0.18, 0, 380, 0.8); break;
      case 'error': this.tone(180, 0.18, 'square', 0.08); this.tone(150, 0.2, 'square', 0.08, 0.08); break;
      case 'attack':
        this.noise(0.25, 0.5, 0, 900, 0.7); this.noise(0.3, 0.35, 0.12, 2400, 2);
        this.tone(140, 0.3, 'sawtooth', 0.12, 0.02); break;
      case 'win': [523, 659, 784].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.18, i * 0.08)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, i * 0.1)); break;
      case 'city': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.14, i * 0.09)); break;
      case 'tech': [784, 988, 1175, 1568].forEach((f, i) => { this.tone(f, 0.9, 'sine', 0.13, i * 0.11); this.tone(f * 2, 0.4, 'sine', 0.04, i * 0.11); }); break;
      case 'build': this.noise(0.06, 0.3, 0, 2500, 3); this.noise(0.06, 0.3, 0.14, 2500, 3); this.tone(520, 0.2, 'triangle', 0.1, 0.28); break;
      case 'turn': this.tone(98, 1.2, 'sine', 0.25); this.tone(196, 1.0, 'sine', 0.08, 0.02); this.tone(294, 0.8, 'sine', 0.05, 0.04); break;
      case 'wonder': [262, 330, 392, 523, 659, 784].forEach((f, i) => { this.tone(f, 1.6, 'triangle', 0.12, i * 0.14); this.tone(f / 2, 1.6, 'sine', 0.08, i * 0.14); }); break;
      case 'war': this.tone(110, 0.8, 'sawtooth', 0.12); this.tone(116, 0.8, 'sawtooth', 0.12); this.noise(0.6, 0.2, 0, 200, 0.5); break;
      case 'peace': [440, 554, 659].forEach((f, i) => this.tone(f, 1.0, 'sine', 0.12, i * 0.15)); break;
    }
  },
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    // gamme dorienne, phrases lentes : ambiance « carte ancienne »
    const scale = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15];
    const roots = [146.83, 130.81, 164.81, 110];
    let root = 0, last = 4;
    const tick = () => {
      if (!this.musicOn || !this.ctx) return;
      this.step++;
      if (this.step % 16 === 0) root = (root + 1 + (Math.random() < 0.3 ? 1 : 0)) % roots.length;
      const base = roots[root];
      if (this.step % 8 === 1) { // nappe
        [0, 7, 15].forEach(s => this.tone(base * Math.pow(2, s / 12) / 2, 5.5, 'sine', 0.09, 0, this.musicGain, 1.4));
      }
      if (Math.random() < 0.62) {
        last = clamp(last + Math.floor(Math.random() * 5) - 2, 0, scale.length - 1);
        const f = base * 2 * Math.pow(2, scale[last] / 12);
        this.tone(f, 1.6, 'triangle', 0.08, 0, this.delay, 0.02);
        this.tone(f, 1.4, 'sine', 0.06, 0, this.musicGain, 0.02);
      }
    };
    this.musicTimer = setInterval(tick, 720);
  },
  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = null; },
  setMusic(on) { this.musicOn = on; if (on) this.startMusic(); else this.stopMusic(); },
};
