'use strict';
/* Sons et musique synthétisés : aucun fichier audio, aucune connexion. */
const Snd = (() => {
  let A = null, out, mus, nb, last = {}, on = true, mOn = true, timer = 0, bar = 0, next = 0;
  function init() {
    if (A) { if (A.state !== 'running') A.resume().catch(() => { }); return; }
    const K = window.AudioContext || window.webkitAudioContext; if (!K) return;
    try { A = new K(); } catch { return; }
    out = A.createGain(); out.gain.value = on ? .5 : 0; const cp = A.createDynamicsCompressor(); out.connect(cp); cp.connect(A.destination); mus = A.createGain(); mus.gain.value = mOn ? .32 : 0; mus.connect(cp);
    nb = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A.resume().catch(() => { }); next = A.currentTime + .3; timer = setInterval(sched, 250);
  }
  const tone = (f, t, d, v, ty = 'triangle', f2, dst) => { const o = A.createOscillator(), g = A.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(dst || out); o.start(t); o.stop(t + d + .02); };
  const hiss = (t, d, v, f, q = 1, ty = 'bandpass', f2) => { const s = A.createBufferSource(), b = A.createBiquadFilter(), g = A.createGain(); s.buffer = nb; b.type = ty; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * .5, d + .05); };
  const FX = {
    chop: (t, v) => { hiss(t, .07, .35 * v, 900, 2); tone(190, t, .07, .22 * v, 'triangle', 90); },
    hammer: (t, v) => { tone(820, t, .06, .12 * v, 'square', 700); hiss(t, .04, .2 * v, 2600, 3); },
    hit: (t, v) => { hiss(t, .07, .32 * v, 1900 + Math.random() * 900, 2.4); tone(320, t, .06, .1 * v, 'square', 160); },
    shoot: (t, v) => hiss(t, .12, .22 * v, 3000, 1.6, 'bandpass', 900), lob: (t, v) => { hiss(t, .3, .25 * v, 500, 1, 'bandpass', 1400); tone(110, t, .16, .3 * v, 'triangle', 60); },
    boom: (t, v) => { hiss(t, .5, .7 * v, 700, .5, 'lowpass', 80); tone(90, t, .34, .6 * v, 'sine', 34); }, fell: (t, v) => { hiss(t, .5, .3 * v, 700, .8, 'bandpass', 200); },
    die: (t, v) => { tone(240, t, .22, .16 * v, 'sawtooth', 80); hiss(t, .16, .2 * v, 600, 1); }, crash: (t, v) => { hiss(t, .9, .7 * v, 1200, .4, 'lowpass', 90); tone(70, t, .6, .5 * v, 'sine', 30); },
    heal: (t, v) => { tone(880, t, .3, .08 * v, 'sine'); tone(1318, t + .07, .3, .06 * v, 'sine'); },
    gain: (t, v) => tone(1180, t, .07, .05 * v, 'triangle', 1500), tap: t => tone(520, t, .05, .1, 'triangle', 640), no: t => { tone(210, t, .1, .14, 'square', 180); tone(170, t + .1, .14, .14, 'square', 150); },
    go: t => { tone(392, t, .07, .12); tone(523, t + .06, .1, .12); }, atk: t => { tone(294, t, .08, .16, 'sawtooth'); tone(440, t + .07, .12, .14, 'sawtooth'); },
    done: t => [392, 494, 587].forEach((f, i) => tone(f, t + i * .09, .34, .15)), born: t => { tone(587, t, .12, .12); tone(784, t + .08, .2, .1); }, up: t => [440, 587, 740, 880].forEach((f, i) => tone(f, t + i * .08, .4, .12)),
    alert: t => { tone(330, t, .22, .2, 'sawtooth'); tone(330, t + .28, .22, .2, 'sawtooth'); tone(440, t + .56, .4, .2, 'sawtooth'); },
    win: t => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, t + i * .16, .9, .18)), lose: t => [392, 349, 311, 233].forEach((f, i) => tone(f, t + i * .26, 1, .18)),
  };
  /* musique générative : bourdon, basse et une ligne de vielle en mode dorien, jamais deux fois pareille */
  const SC = [0, 2, 3, 5, 7, 9, 10], ROOT = [0, 0, 3, 4, 0, 6, 3, 4]; let deg = 4;
  const hz = d => 146.83 * Math.pow(2, (SC[(d % 7 + 7) % 7] + 12 * Math.floor(d / 7)) / 12);
  function sched() {
    if (!A || A.state !== 'running' || !mOn) { if (A) next = Math.max(next, A.currentTime + .1); return; }
    while (next < A.currentTime + .6) { const b = .46, r = ROOT[bar % 8]; for (const k of [0, 4]) pad(hz(r + k - 7), next, b * 6.4, .07); tone(hz(r - 14), next, 1.3, .3, 'triangle', 0, mus); tone(hz(r - 10), next + b * 3, .9, .2, 'triangle', 0, mus); if (bar % 8 > 1) for (let i = 0; i < 6; i++) if (Math.random() < (i % 3 ? .42 : .85)) { deg = Math.max(0, Math.min(11, i ? deg + [-2, -1, -1, 1, 1, 2][Math.random() * 6 | 0] : r + [2, 4, 7][Math.random() * 3 | 0])); tone(hz(deg), next + i * b, b * 1.9, .12, 'triangle', 0, mus); tone(hz(deg + 7), next + i * b, b * .7, .025, 'sine', 0, mus); } bar++; next += b * 6; }
  }
  const pad = (f, t, d, v) => { const o = A.createOscillator(), g = A.createGain(), l = A.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = 520; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + 1); g.gain.linearRampToValueAtTime(.0001, t + d); o.connect(l); l.connect(g); g.connect(mus); o.start(t); o.stop(t + d + .1); };
  return {
    init, play(n, v = 1) { if (!A || !on || A.state !== 'running' || v < .05) return; const t = A.currentTime; if (last[n] && t - last[n] < .055) return; last[n] = t; FX[n] && FX[n](t, v); },
    set(s, m) { on = s; mOn = m; if (A) { out.gain.value = s ? .5 : 0; mus.gain.value = m ? .32 : 0; } }, hush(h) { if (A) h ? A.suspend().catch(() => { }) : A.resume().catch(() => { }); },
  };
})();
