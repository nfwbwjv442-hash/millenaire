'use strict';
/* Moteur de simulation, sans aucun accès à l'écran : il tourne aussi dans Node pour les tests.
   S est l'état complet de la partie, sérialisable en JSON. */
let S = null, byId = new Map(), occ = null, solid = null, pathBudget = 0;
let EV = [];                                    // événements pour l'affichage et le son
const ev = (e, x, y, o) => { if (EV.length < 400) EV.push({ e, x, y, o }); };

function rnd() { let t = S.r = (S.r + 0x6D2B79F5) | 0; t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const at = (x, y) => y * S.w + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < S.w && y < S.h;
const free = (x, y) => inside(x, y) && !solid[at(x, y)];
const hostile = (a, b) => a >= 0 && b >= 0 && S.pl[a].team !== S.pl[b].team;
const stat = e => e.k === 'u' ? U[e.ty] : B[e.ty];
const nameOf = (fac, ty) => (FAC[fac].u[ty] || FAC[fac].b[ty]);

/* ---------- carte ---------- */
function noise(seed, n, w, h) {
  const g = [], c = Math.ceil(w / n) + 2; let s = seed;
  const r = () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1013904223 | 0; return (s >>> 0) / 4294967296; };
  for (let i = 0; i < c * c; i++) g.push(r());
  const f = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const X = x / n, Y = y / n, i = X | 0, j = Y | 0, u = f(X - i), v = f(Y - j), a = j * c + i;
    return (g[a] * (1 - u) + g[a + 1] * u) * (1 - v) + (g[a + c] * (1 - u) + g[a + c + 1] * u) * v;
  };
}
/* terrain : 0 herbe, 1 eau, 2 roche, 3 mélèzes, 4 chemin, 5 gué, 6 souche */
function genMap(size, seed) {
  const w = size, h = size, ter = new Uint8Array(w * h), wood = new Uint8Array(w * h);
  const a = noise(seed + 11, 9, w, h), a2 = noise(seed + 5, 4, w, h), b = noise(seed + 223, 8, w, h), c = noise(seed + 907, 5, w, h);
  const q = 9, bases = [[q, h - q], [w - q, q], [w - q, h - q], [q, q]];
  const I = (x, y) => y * w + x;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = (x + y * w) * 2 < w * h ? [x, y] : [w - 1 - x, h - 1 - y];   // symétrie centrale : équité
    const n = a(...m) * .72 + a2(...m) * .28, r = b(...m) * .75 + a2(...m) * .25, f = c(...m);
    let t = 0; if (n < .3) t = 1; else if (r > .67) t = 2; else if (f > .56) t = 3;
    const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e < 1) t = t === 1 ? 1 : 2; else if (e < 2 && t === 0) t = 3;
    ter[I(x, y)] = t;
  }
  for (const [bx, by] of bases) {
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (Math.hypot(x, y) < 6.9) { const X = bx + x, Y = by + y; if (X > 0 && Y > 0 && X < w - 1 && Y < h - 1) ter[I(X, Y)] = 0; }
    const sx = bx < w / 2 ? 1 : -1, sy = by < h / 2 ? 1 : -1;               // bosquet garanti derrière la base
    for (let i = 0; i < 34; i++) { const X = bx - sx * 6 + (i % 4 - 1) * sx, Y = by + sy * (((i / 4) | 0) - 3); if (X > 0 && Y > 0 && X < w - 1 && Y < h - 1) ter[I(X, Y)] = 3; }
  }
  // couloirs garantis entre les bases, creusés au moindre coût
  const carve = (p, t) => {
    const D = new Float64Array(w * h).fill(1e9), P = new Int32Array(w * h).fill(-1), Q = [[0, I(...p)]]; D[I(...p)] = 0;
    while (Q.length) {
      let k = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[k][0]) k = i;
      const [d, u] = Q[k]; Q[k] = Q[Q.length - 1]; Q.pop(); if (d > D[u]) continue; if (u === I(...t)) break;
      const x = u % w, y = u / w | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy; if (X < 2 || Y < 2 || X >= w - 2 || Y >= h - 2) continue;
        const v = I(X, Y), nd = d + [1, 5, 7, 4, .6, .8][ter[v]] + b(X, Y) * 2; if (nd < D[v]) { D[v] = nd; P[v] = u; Q.push([nd, v]); }
      }
    }
    for (let u = I(...t); u >= 0; u = P[u]) {
      const x = u % w, y = u / w | 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = I(x + i, y + j), o = ter[v]; if (x + i < 1 || y + j < 1 || x + i > w - 2 || y + j > h - 2) continue; if (o === 1) ter[v] = 5; else if (o === 2 || o === 3) ter[v] = i || j ? 0 : 4; else if (!i && !j && o === 0) ter[v] = 4; }
    }
  };
  carve(bases[0], bases[1]); carve(bases[0], bases[2]); carve(bases[1], bases[3]); carve(bases[2], bases[1]);
  const mines = [];
  for (const [bx, by] of bases) { const sx = bx < w / 2 ? 1 : -1, sy = by < h / 2 ? 1 : -1; mines.push([bx + sx * 4 - (sx < 0 ? 1 : 0), by - sy * 5 - (sy > 0 ? 0 : 1) + (sy > 0 ? 0 : 1), 9000]); }
  const m = w >> 1; mines.push([m - 6, m - 5, 12000], [m + 4, m + 3, 12000]);
  for (const [x, y] of mines) for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const v = I(x + i, y + j); if (ter[v] !== 5) ter[v] = 0; }
  carve([m - 7, m - 3], bases[0]); carve([m + 6, m + 5], bases[1]);
  for (let i = 0; i < w * h; i++) if (ter[i] === 3) wood[i] = 64;
  return { w, h, ter, wood, bases, mines };
}

/* ---------- création ---------- */
function newGame(o) {   // o : {size,seed,players:[{fac,team,ai}],start,goals,mission}
  const m = genMap(o.size, o.seed);
  S = { v: 1, r: o.seed * 7 + 3 | 0, t: 0, w: m.w, h: m.h, ter: m.ter, wood: m.wood, ents: [], proj: [], id: 1, pl: [], bases: m.bases, goals: o.goals || [{ k: 'destroy' }], mission: o.mission ?? -1, title: o.title || 'Escarmouche', over: 0, exp: new Uint8Array(m.w * m.h), st: { made: 0, lost: 0, kill: 0 } };
  initGrids(); EV = [];
  for (const [x, y, n] of m.mines) addB('mine', -1, x, y, true).amt = n;
  o.players.forEach((p, i) => {
    const st = o.start || {}, P = { fac: p.fac, team: p.team, c: i ? 300 : st.c || 300, w: i ? 200 : st.w || 200, up: { atk: 0, arm: 0, rng: 0 }, ai: p.ai || null, pop: 0, cap: 0, hit: null };
    S.pl.push(P); const [bx, by] = m.bases[i], mode = P.ai && P.ai.mode;
    if (mode === 'waves') { P.ai.next = 75; P.ai.n = 0; return; }
    if (mode === 'rovers') { for (const [f, g] of [[.5, .5], [.62, .35], [.38, .66]]) for (let k = 0; k < 2; k++) { const q = nearFree(m.w * f | 0, m.h * g | 0); addU('spear', i, q[0] + .5, q[1] + .5); } return; }
    addB('hq', i, bx - 1, by - 1, true);
    for (let k = 0; k < 4; k++) { const q = nearFree(bx - 1 + k, by + 3); addU('worker', i, q[0] + .5, q[1] + .5); }
    if (mode === 'camp') {
      const put = (ty, n) => { for (let k = 0; k < n; k++) { const q = aiSpot(i, ty); if (q) addB(ty, i, q[0], q[1], true); } };
      put('camp', 1); put('house', 2); put('tower', 2);
      for (let k = 0; k < 4; k++) { const q = nearFree(bx - 3, by + 4); addU(k % 2 ? 'bow' : 'spear', i, q[0] + .5 + k * .3, q[1] + .5); }
    }
  });
  countPop(); fog(); return S;
}
function initGrids() {
  occ = new Int32Array(S.w * S.h); solid = new Uint8Array(S.w * S.h); byId = new Map();
  for (let i = 0; i < S.ter.length; i++) solid[i] = S.ter[i] >= 1 && S.ter[i] <= 3 ? 1 : 0;
  for (const e of S.ents) { byId.set(e.id, e); if (e.k !== 'u') stamp(e, e.id); }
  vis = new Uint8Array(S.w * S.h); regDirty = true;
}
function stamp(e, v) { for (let y = 0; y < e.s; y++) for (let x = 0; x < e.s; x++) { const i = at(e.tx + x, e.ty_ + y); occ[i] = v; solid[i] = v ? 1 : 0; } regDirty = true; }
/* zones reliées entre elles : évite de chercher un chemin vers un lieu inaccessible */
let reg = null, regDirty = true;
function region(x, y) {
  if (regDirty || !reg || reg.length !== solid.length) { regDirty = false; reg = new Int16Array(solid.length); let n = 0; const st = []; for (let i = 0; i < reg.length; i++) if (!solid[i] && !reg[i]) { reg[i] = ++n; st.push(i); while (st.length) { const u = st.pop(), X = u % S.w, Y = u / S.w | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (free(X + a, Y + b)) { const v = at(X + a, Y + b); if (!reg[v]) { reg[v] = n; st.push(v); } } } } }
  return inside(x, y) ? reg[at(x, y)] : 0;
}
function reach(e, R) { const g = region(e.x | 0, e.y | 0); for (let y = R.y0 - 1; y <= R.y1 + 1; y++) for (let x = R.x0 - 1; x <= R.x1 + 1; x++) if (region(x, y) === g && g) return true; return false; }
function addB(ty, p, tx, ty_, done) {
  const s = ty === 'mine' ? 2 : B[ty].s, hp = ty === 'mine' ? 1 : maxHp({ k: 'b', ty, p });
  const e = { id: S.id++, k: ty === 'mine' ? 'm' : 'b', ty, p, tx, ty_, s, x: tx + s / 2, y: ty_ + s / 2, hp: done ? hp : hp * .1, pr: done ? 1 : 0, q: [], cd: 0, rally: null };
  S.ents.push(e); byId.set(e.id, e); stamp(e, e.id); return e;
}
function addU(ty, p, x, y) {
  const e = { id: S.id++, k: 'u', ty, p, x, y, px: x, py: y, hp: maxHp({ k: 'u', ty, p }), o: { a: 'idle', x, y }, cd: 0, f: p ? -1 : 1, an: 0, at: 0, carry: 0, ct: '', hid: 0 };
  S.ents.push(e); byId.set(e.id, e); return e;
}
const maxHp = e => e.k === 'b' ? B[e.ty].hp * (S.pl[e.p].fac === 'lauze' ? 1.12 : 1) : U[e.ty].hp;
const armor = e => stat(e).arm + (e.k === 'u' ? S.pl[e.p].up.arm + (S.pl[e.p].fac === 'lauze' && e.ty !== 'worker' ? 1 : 0) : 0);
const range = e => stat(e).rng + (e.ty === 'bow' ? S.pl[e.p].up.rng : 0);
const speed = e => U[e.ty].spd * (S.pl[e.p].fac === 'mousse' ? 1.1 : 1) / TPS;
function nearFree(x, y, max = 14) { for (let r = 0; r <= max; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && free(x + i, y + j)) return [x + i, y + j]; return [x, y]; }
function countPop() { for (const p of S.pl) p.pop = p.cap = 0; for (const e of S.ents) if (e.k === 'u') S.pl[e.p].pop += U[e.ty].pop; else if (e.k === 'b' && e.pr >= 1) S.pl[e.p].cap += B[e.ty].cap || 0; for (const p of S.pl) p.cap = Math.min(p.cap, 70); }
const has = (p, ty) => S.ents.some(e => e.k === 'b' && e.p === p && e.ty === ty && e.pr >= 1);

/* ---------- chemins (A*) ---------- */
let G_, C_, M_, run = 0, heap = [], hf = [];
function hpush(i, f) { let k = heap.length; heap.push(i); hf.push(f); while (k) { const p = k - 1 >> 1; if (hf[p] <= f) break; heap[k] = heap[p]; hf[k] = hf[p]; k = p; } heap[k] = i; hf[k] = f; }
function hpop() { const r = heap[0], i = heap.pop(), f = hf.pop(), n = heap.length; if (n) { let k = 0; for (; ;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[k] = heap[c]; hf[k] = hf[c]; k = c; } heap[k] = i; hf[k] = f; } return r; }
const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
function astar(sx, sy, R, adj) {
  const n = S.w * S.h; if (!G_ || G_.length !== n) { G_ = new Float32Array(n); C_ = new Int32Array(n); M_ = new Int32Array(n); run = 0; }
  run += 2; heap.length = hf.length = 0;
  const H = (x, y) => { const dx = Math.max(R.x0 - x, 0, x - R.x1), dy = Math.max(R.y0 - y, 0, y - R.y1); return Math.max(dx, dy) + .414 * Math.min(dx, dy); };
  if (!reach({ x: sx, y: sy }, R)) adj = false;
  const s = at(sx, sy); G_[s] = 0; C_[s] = -1; M_[s] = run; hpush(s, H(sx, sy)); let best = s, bh = H(sx, sy), hit = false;
  let cap = reach({ x: sx, y: sy }, R) ? 1e9 : 500;
  while (heap.length && cap-- > 0) {
    const u = hpop(); if (M_[u] === run + 1) continue; M_[u] = run + 1;
    const x = u % S.w, y = u / S.w | 0, h = H(x, y); if (h < bh) { bh = h; best = u; }
    if (adj ? h < 1.5 : h === 0) { best = u; hit = true; break; }
    for (const [dx, dy, c] of N8) {
      const X = x + dx, Y = y + dy; if (!free(X, Y) || (dx && dy && (!free(X, y) || !free(x, Y)))) continue;
      const v = at(X, Y); if (M_[v] === run + 1) continue; const g = G_[u] + c; if (M_[v] !== run || g < G_[v]) { G_[v] = g; C_[v] = u; M_[v] = run; hpush(v, g + H(X, Y) * 1.001); }
    }
  }
  const p = []; for (let u = best; u >= 0; u = C_[u]) p.push([u % S.w + .5, (u / S.w | 0) + .5]); p.reverse();
  const out = []; let a = 0; while (a < p.length - 1) { let b = Math.min(p.length - 1, a + 14); while (b > a + 1 && !clear(p[a], p[b])) b--; out.push(p[b]); a = b; }
  out.hit = hit; return out;
}
function clear(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), n = Math.ceil(L * 3), ox = -dy / L * .34, oy = dx / L * .34; for (let i = 0; i <= n; i++) { const x = a[0] + dx * i / n, y = a[1] + dy * i / n; if (!free(x + ox | 0, y + oy | 0) || !free(x - ox | 0, y - oy | 0)) return false; } return true; }

const rectOf = t => t.k === 'u' ? { x0: t.x | 0, y0: t.y | 0, x1: t.x | 0, y1: t.y | 0 } : { x0: t.tx, y0: t.ty_, x1: t.tx + t.s - 1, y1: t.ty_ + t.s - 1 };
function dist(e, t) { if (t.k === 'u') return Math.hypot(t.x - e.x, t.y - e.y); return Math.hypot(Math.max(t.tx - e.x, 0, e.x - t.tx - t.s), Math.max(t.ty_ - e.y, 0, e.y - t.ty_ - t.s)) + .3; }
/* renvoie 1 quand le trajet est terminé (atteint, ou impossible d'aller plus près) */
function moveTo(e, R, adj, fx, fy) {
  const key = R.x0 + R.y0 * 997 + (adj ? .5 : 0);
  if (!e.path || (e.pk !== key && !(e.rp > S.t))) {
    if (pathBudget <= 0) return 0; pathBudget--;
    const p = astar(e.x | 0, e.y | 0, R, adj); if (fx !== undefined && p.hit) { if (p.length) p[p.length - 1] = [fx, fy]; else p.push([fx, fy]); }
    e.path = p; e.pk = key; e.pi = 0; e.rp = S.t + 12; e.lx = e.x; e.ly = e.y; e.lt = S.t; e.stk = 0;
  }
  if (e.pi >= e.path.length) return 1;
  const [wx, wy] = e.path[e.pi], dx = wx - e.x, dy = wy - e.y, d = Math.hypot(dx, dy), v = speed(e) * (S.ter[at(e.x | 0, e.y | 0)] === 5 ? .7 : 1);
  if (Math.abs(dx) > .08) e.f = dx > 0 ? 1 : -1; e.an = 1;
  if (d <= v) { e.x = wx; e.y = wy; e.pi++; return e.pi >= e.path.length ? 1 : 0; }
  const nx = e.x + dx / d * v, ny = e.y + dy / d * v;
  if (free(nx | 0, ny | 0)) { e.x = nx; e.y = ny; } else if (free(nx | 0, e.y | 0)) e.x = nx; else if (free(e.x | 0, ny | 0)) e.y = ny; else e.path = null;
  if (S.t - e.lt > 24) { if (Math.hypot(e.x - e.lx, e.y - e.ly) < .3) { if (++e.stk > 2 || d < 1.6 && e.path && e.pi === e.path.length - 1) { if (e.path) e.pi = e.path.length; return 1; } const k = e.stk; e.path = null; e.stk = k; } e.lx = e.x; e.ly = e.y; e.lt = S.t; }
  return 0;
}

/* ---------- ordres ---------- */
function order(e, o) { if (e.o.a === 'harv') e.last = e.o; e.o = o; e.path = null; e.tg = 0; e.wk = 0; if (o.a === 'harv') e.last = o; }
/* ordre contextuel : ce que ferait un clic sur ce point */
function smart(list, x, y, amove) {
  const tx = x | 0, ty = y | 0; if (!inside(tx, ty)) return 'move';
  let t = pick(x, y), res = 'move'; const p = list.length ? list[0].p : 0;
  if (t && t.k !== 'm' && hostile(p, t.p)) { for (const e of list) order(e, U[e.ty].atk ? { a: 'atk', t: t.id } : { a: 'amove', x, y }); return 'atk'; }
  const src = t && t.k === 'm' ? { a: 'harv', m: t.id } : S.ter[at(tx, ty)] === 3 ? { a: 'harv', x: tx, y: ty } : null, movers = [];
  for (const e of list) {
    if (e.ty === 'worker' && src) { order(e, { ...src }); res = 'harv'; }
    else if (e.ty === 'worker' && t && t.k === 'b' && t.p === p && (t.pr < 1 || t.hp < maxHp(t))) { order(e, { a: 'build', t: t.id }); res = 'build'; }
    else if (e.ty === 'worker' && e.carry && t && t.k === 'b' && t.p === p && depot(t, e.ct)) { order(e, { ...(e.last || { a: 'harv' }), a: 'harv' }); res = 'harv'; }
    else movers.push(e);
  }
  spread(movers, x, y, amove ? 'amove' : 'move'); return res;
}
function spread(list, x, y, a) {
  if (list.length === 1 && free(x | 0, y | 0)) { order(list[0], { a, x, y }); return; }
  const used = new Set(), slots = []; for (let r = 0; r < 12 && slots.length < list.length; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r) { const X = (x | 0) + i, Y = (y | 0) + j; if (free(X, Y)) slots.push([X + .5, Y + .5]); }
  const pr = { spear: 0, rider: 0, worker: 1, bow: 2, healer: 3, siege: 3 };
  for (const e of [...list].sort((a, b) => pr[a.ty] - pr[b.ty])) { let b = -1, bd = 1e9; for (let i = 0; i < Math.min(slots.length, list.length + 3); i++) if (!used.has(i)) { const d = Math.hypot(slots[i][0] - e.x, slots[i][1] - e.y); if (d < bd) { bd = d; b = i; } } if (b < 0) order(e, { a, x, y }); else { used.add(b); order(e, { a, x: slots[b][0], y: slots[b][1] }); } }
}
function pick(x, y, r = .75) { let b = null, bd = r; for (const e of S.ents) if (e.k === 'u' && !e.hid) { const d = Math.hypot(e.x - x, e.y - .35 - y); if (d < bd) { bd = d; b = e; } } if (b) return b; const i = inside(x | 0, y | 0) ? occ[at(x | 0, y | 0)] : 0; return i ? byId.get(i) : null; }
const depot = (b, ct) => b.k === 'b' && b.pr >= 1 && (b.ty === 'hq' || (b.ty === 'mill' && ct === 'w'));

function canPlace(ty, tx, ty_, p) { const s = B[ty].s; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (!free(tx + x, ty_ + y) || S.ter[at(tx + x, ty_ + y)] === 5 || (p === 0 && !S.exp[at(tx + x, ty_ + y)])) return false; for (const e of S.ents) if (e.k === 'm' && tx < e.tx + e.s + 1 && tx + s > e.tx - 1 && ty_ < e.ty_ + e.s + 1 && ty_ + s > e.ty_ - 1) return false; return true; }
function why(p, ty) { const d = U[ty] || B[ty], P = S.pl[p]; if (d.req && !has(p, d.req)) return 'Il faut d’abord : ' + nameOf(P.fac, d.req); if (P.c < d.c) return 'Pas assez de cuivre'; if (P.w < d.w) return 'Pas assez de bois'; return ''; }
function place(p, ty, tx, ty_, workers) { if (why(p, ty) || !canPlace(ty, tx, ty_, p)) return null; S.pl[p].c -= B[ty].c; S.pl[p].w -= B[ty].w; const b = addB(ty, p, tx, ty_, false); for (const e of workers) order(e, { a: 'build', t: b.id }); ev('place', b.x, b.y, p); return b; }
function train(b, ty) { const w = why(b.p, ty); if (w) return w; if (b.q.length >= 5) return 'File pleine'; S.pl[b.p].c -= U[ty].c; S.pl[b.p].w -= U[ty].w; b.q.push({ ty, t: 0 }); return ''; }
function research(b, up) { const P = S.pl[b.p], u = UP[up], l = P.up[up]; if (l >= u.max) return 'Déjà au maximum'; if (S.ents.some(e => e.k === 'b' && e.p === b.p && e.q.some(q => q.up === up))) return 'Déjà en cours'; if (P.c < u.c[l]) return 'Pas assez de cuivre'; if (P.w < u.w[l]) return 'Pas assez de bois'; P.c -= u.c[l]; P.w -= u.w[l]; b.q.push({ up, t: 0 }); return ''; }
function cancel(b, i) { const q = b.q[i]; if (!q) return; const P = S.pl[b.p]; if (q.ty) { P.c += U[q.ty].c; P.w += U[q.ty].w; } else { P.c += UP[q.up].c[P.up[q.up]]; P.w += UP[q.up].w[P.up[q.up]]; } b.q.splice(i, 1); }
function scrap(b) { if (b.pr < 1) { S.pl[b.p].c += B[b.ty].c; S.pl[b.p].w += B[b.ty].w; } b.hp = 0; ev('die', b.x, b.y, b); }

/* ---------- combat ---------- */
function acquire(e, r) {
  let b = null, bs = 1e9; const mn = stat(e).min || 0;
  for (const t of S.ents) { if (t.k === 'm' || t.hp <= 0 || t.hid || !hostile(e.p, t.p) || (e.ban === t.id && e.bt > S.t)) continue; const d = dist(e, t); if (d > r || d < mn) continue; let s = d + (t.k === 'b' ? (t.ty === 'tower' ? 2 : e.ty === 'siege' ? -3 : 6) : t.ty === 'worker' ? 1.5 : 0); if (stat(e).vs && stat(e).vs[t.ty]) s -= 1; if (s < bs) { bs = s; b = t; } }
  return b;
}
function strike(e, t) {
  const d = stat(e); e.cd = Math.round(d.cd * TPS); e.at = S.t;
  if (d.rng > 2) { const L = dist(e, t), n = Math.max(4, Math.round(L * (d.splash ? 3.2 : 1.8))); S.proj.push({ x: e.x, y: e.y - (e.k === 'b' ? 1.6 : .5), tx: t.x, ty: t.y - (t.k === 'b' ? .2 : .3), t: t.id, s: e.id, st: e.ty, p: e.p, i: 0, n, k: d.splash ? 'rock' : S.pl[e.p].fac === 'lauze' ? 'bolt' : 'spore' }); ev(d.splash ? 'lob' : 'shoot', e.x, e.y, e.p); }
  else { hurt(t, e.ty, e.p, e); ev('hit', t.x, t.y, t); }
}
function hurt(t, ty, p, src, f = 1) {
  if (t.hp <= 0) return; const d = U[ty] || B[ty], P = S.pl[p]; let a = d.atk + (ty === 'worker' ? 0 : P.up.atk * (d.splash ? 5 : 2)); a *= .85 + rnd() * .3; if (d.vs && d.vs[t.ty]) a *= d.vs[t.ty]; if (t.k === 'b') a *= d.bld || (ty === 'bow' ? .45 : ty === 'spear' || ty === 'rider' ? .8 : .6);
  t.hp -= Math.max(1, a * f - armor(t)); t.hit = S.t; const T = S.pl[t.p]; if (!T.hit || S.t - T.hit.t > 20) T.hit = { x: t.x, y: t.y, t: S.t };
  if (t.p === 0) ev('ouch', t.x, t.y, t);
  if (t.hp <= 0) { if (t.k === 'u') { if (t.p === 0) S.st.lost++; if (p === 0) S.st.kill++; } ev('die', t.x, t.y, t); return; }
  if (t.k === 'u' && src && src.hp > 0 && t.o.a === 'idle' && !t.tg && U[t.ty].atk && t.ty !== 'worker') t.tg = src.id;
}
/* attaque la cible ; renvoie false si elle n'existe plus ou est inatteignable */
function engage(e, id, stay) {
  const t = byId.get(id); if (!t || t.hp <= 0 || t.hid) { return false; }
  const d = dist(e, t), r = range(e);
  if (d <= r + (t.k === 'u' && r < 2 ? .1 : 0) && d >= (stat(e).min || 0)) { e.path = null; e.an = 2; e.f = t.x > e.x ? 1 : -1; if (e.cd <= 0) strike(e, t); return true; }
  if (stay || d < (stat(e).min || 0)) return false;
  if (moveTo(e, rectOf(t), true) && dist(e, t) > r + .1 && e.pk === keyOf(rectOf(t))) { if (e.path && e.pi >= e.path.length) { e.ban = id; e.bt = S.t + 80; e.path = null; return false; } }
  return true;
}
const keyOf = R => R.x0 + R.y0 * 997 + .5;

function seekTree(e, x, y, r = 9) { let b = null, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (!inside(X, Y) || S.ter[at(X, Y)] !== 3 || !reach(e, { x0: X, y0: Y, x1: X, y1: Y })) continue; const d = Math.hypot(i, j) + Math.hypot(X - e.x, Y - e.y) * .5 + rnd(); if (d < bd) { bd = d; b = [X, Y]; } } return b; }
function nearest(list, e) { let b = null, bd = 1e9; for (const t of list) { const d = dist(e, t); if (d < bd) { bd = d; b = t; } } return b; }

function harvest(e) {
  const o = e.o;
  if (e.carry) {
    const d = nearest(S.ents.filter(b => b.p === e.p && depot(b, e.ct)), e); if (!d) { idle(e); return; }
    const end = moveTo(e, rectOf(d), true);
    if (dist(e, d) < 1.2) { const P = S.pl[e.p], n = e.carry * (P.ai && P.ai.inc || 1); P[e.ct] += n; if (e.p === 0) ev('gain', e.x, e.y, { n: e.carry, k: e.ct }); e.carry = 0; e.path = null; if (o.m === undefined && o.x === undefined) idle(e); } else if (end) e.path = null;
    return;
  }
  if (o.m !== undefined) {
    let m = byId.get(o.m); if (!m || m.amt <= 0) { m = nearest(S.ents.filter(t => t.k === 'm' && t.amt > 0 && dist(e, t) < 12), e); if (!m) { idle(e); return; } o.m = m.id; }
    const end = moveTo(e, rectOf(m), true);
    if (dist(e, m) < 1.2) { e.hid = 44; e.path = null; } else if (end) { if ((o.f = (o.f || 0) + 1) > 4) idle(e); e.path = null; }
  } else if (o.x !== undefined) {
    if (S.ter[at(o.x, o.y)] !== 3) { const n = seekTree(e, o.x, o.y); if (!n) { idle(e); return; } o.x = n[0]; o.y = n[1]; e.path = null; }
    const R = { x0: o.x, y0: o.y, x1: o.x, y1: o.y }, cx = o.x + .5 - e.x, cy = o.y + .5 - e.y;
    if (Math.max(Math.abs(cx), Math.abs(cy)) < 1.35) {
      e.path = null; e.an = 2; e.f = cx > 0 ? 1 : -1; e.wk = (e.wk || 0) + 1; if (e.wk % 16 === 0) { e.at = S.t; ev('chop', o.x + .5, o.y + .5); }
      if (e.wk >= 70) { e.wk = 0; const i = at(o.x, o.y), n = Math.min(LOAD, S.wood[i]); S.wood[i] -= n; e.carry = n; e.ct = 'w'; if (S.wood[i] <= 0) { S.ter[i] = 6; solid[i] = 0; regDirty = true; ev('fell', o.x + .5, o.y + .5); } }
    } else if (moveTo(e, R, true)) { const n = seekTree(e, e.x | 0, e.y | 0); if (!n || (o.f = (o.f || 0) + 1) > 5) { idle(e); return; } o.x = n[0]; o.y = n[1]; e.path = null; }
  } else idle(e);
}
function idle(e) { order(e, { a: 'idle', x: e.x, y: e.y }); }

function build(e) {
  const b = byId.get(e.o.t); if (!b || b.hp <= 0) { afterBuild(e, null); return; }
  if (b.pr >= 1 && b.hp >= maxHp(b)) { afterBuild(e, b); return; }
  if (dist(e, b) < 1.25) {
    e.path = null; e.an = 2; e.f = b.x > e.x ? 1 : -1; const mh = maxHp(b), st = 1 / (B[b.ty].t * TPS); if ((S.t + e.id) % 14 === 0) { e.at = S.t; ev('hammer', b.x, b.y, b); }
    if (b.pr < 1) { b.pr += st; b.hp = Math.min(mh, b.hp + mh * .9 * st); if (b.pr >= 1) { b.pr = 1; countPop(); ev('done', b.x, b.y, b); } }
    else { const P = S.pl[b.p]; if (P.w >= .05) { P.w -= .04; b.hp = Math.min(mh, b.hp + mh * st * .7); } }
  } else if (moveTo(e, rectOf(b), true)) { if ((e.o.f = (e.o.f || 0) + 1) > 3) afterBuild(e, null); e.path = null; }
}
function afterBuild(e, b) {
  const n = nearest(S.ents.filter(t => t.k === 'b' && t.p === e.p && t.pr < 1 && dist(e, t) < 8), e); if (n && (!b || n !== b)) { order(e, { a: 'build', t: n.id }); return; }
  if (b && b.ty === 'mill') { const t = seekTree(e, b.x | 0, b.y | 0, 7); if (t) { order(e, { a: 'harv', x: t[0], y: t[1] }); return; } }
  if (e.last) order(e, { ...e.last, f: 0 }); else idle(e);
}

function stepU(e) {
  e.px = e.x; e.py = e.y; if (e.cd > 0) e.cd--; e.an = 0;
  if (e.hid) { if (--e.hid <= 0) { e.hid = 0; const m = byId.get(e.o.m); if (m) { const n = Math.min(LOAD, m.amt); m.amt -= n; e.carry = n; e.ct = 'c'; if (m.amt <= 0) { m.hp = 0; } } } return; }
  if (solid[at(e.x | 0, e.y | 0)]) { const q = nearFree(e.x | 0, e.y | 0), dx = q[0] + .5 - e.x, dy = q[1] + .5 - e.y, d = Math.hypot(dx, dy) || 1; e.x += dx / d * .14; e.y += dy / d * .14; e.path = null; return; }
  const o = e.o, d = U[e.ty];
  if (S.pl[e.p].fac === 'mousse' && e.hp < d.hp && S.t - (e.hit || -999) > 120) e.hp = Math.min(d.hp, e.hp + .05);
  if (o.a === 'harv') return harvest(e); if (o.a === 'build') return build(e);
  if (o.a === 'atk') { if (!engage(e, o.t)) idle(e); return; }
  if (o.a === 'move') { if (moveTo(e, { x0: o.x | 0, y0: o.y | 0, x1: o.x | 0, y1: o.y | 0 }, false, o.x, o.y)) idle(e); return; }
  // idle, hold, amove : on surveille les alentours
  if (d.heal) {
    if ((S.t + e.id) % 8 === 0 && !e.tg) { let b = null, bh = .97; for (const t of S.ents) if (t.k === 'u' && t.p === e.p && t !== e && !t.hid && dist(e, t) < 7) { const h = t.hp / U[t.ty].hp; if (h < bh) { bh = h; b = t; } } if (b) e.tg = b.id; }
    const t = byId.get(e.tg); if (t && t.hp > 0 && t.hp < U[t.ty].hp && dist(e, t) < 9) { if (dist(e, t) <= d.rng) { e.path = null; e.an = 2; if (e.cd <= 0) { e.cd = TPS; e.at = S.t; t.hp = Math.min(U[t.ty].hp, t.hp + d.heal); ev('heal', t.x, t.y); } } else moveTo(e, rectOf(t), true); return; } if (e.tg) { e.tg = 0; e.path = null; }
  } else if (e.ty !== 'worker' || o.a === 'amove') {
    if ((S.t + e.id) % 8 === 0) { const c = e.tg && byId.get(e.tg); if (!c || c.k === 'b' || dist(e, c) > range(e) + .5) { const n = acquire(e, o.a === 'hold' ? range(e) : Math.max(d.sight, range(e)) + .5); if (n && (!c || n.k !== 'b' || c.hp <= 0)) { if (e.tg !== n.id) e.path = null; e.tg = n.id; } } }
    if (e.tg) { if (o.a === 'idle' && Math.hypot(e.x - o.x, e.y - o.y) > 9) { e.tg = 0; order(e, { a: 'move', x: o.x, y: o.y }); return; } if (engage(e, e.tg, o.a === 'hold')) return; e.tg = 0; e.path = null; }
  }
  if (o.a === 'amove' && moveTo(e, { x0: o.x | 0, y0: o.y | 0, x1: o.x | 0, y1: o.y | 0 }, false, o.x, o.y)) idle(e);
}
function stepB(b) {
  if (b.k === 'm' || b.pr < 1) return; const d = B[b.ty], P = S.pl[b.p]; if (b.cd > 0) b.cd--;
  if (P.fac === 'mousse' && b.hp < maxHp(b) && S.t - (b.hit || -999) > 160) b.hp = Math.min(maxHp(b), b.hp + .12);
  if (d.atk && b.cd <= 0 && (S.t + b.id) % 4 === 0) { const t = acquire(b, d.rng); if (t) strike(b, t); }
  const q = b.q[0]; if (!q) return;
  if (q.up) { q.t++; if (q.t >= UP[q.up].t * TPS) { P.up[q.up]++; b.q.shift(); ev('up', b.x, b.y, { p: b.p, up: q.up }); } return; }
  const u = U[q.ty]; if (P.pop + u.pop > P.cap) { q.full = 1; return; } q.full = 0;
  if (++q.t >= u.t * TPS) {
    b.q.shift(); const r = b.rally || { x: b.x, y: b.y + 5 }; let s = null, bd = 1e9;
    for (let j = -1; j <= b.s; j++) for (let i = -1; i <= b.s; i++) if (free(b.tx + i, b.ty_ + j)) { const dd = Math.hypot(b.tx + i + .5 - r.x, b.ty_ + j + .5 - r.y); if (dd < bd) { bd = dd; s = [b.tx + i + .5, b.ty_ + j + .5]; } }
    if (!s) { const n = nearFree(b.x | 0, b.y | 0); s = [n[0] + .5, n[1] + .5]; }
    const e = addU(q.ty, b.p, s[0], s[1]); P.pop += u.pop; if (b.p === 0) S.st.made++; ev('born', e.x, e.y, e); if (b.rally) smart([e], r.x, r.y);
  }
}
/* les troupes s'écartent doucement au lieu de se bloquer */
function separate() {
  const g = new Map(); for (const e of S.ents) if (e.k === 'u' && !e.hid) { const k = (e.y | 0) * S.w + (e.x | 0); const a = g.get(k); if (a) a.push(e); else g.set(k, [e]); }
  for (const [k, a] of g) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 1]]) {
    const b = dx || dy ? g.get(k + dy * S.w + dx) : a; if (!b) continue;
    for (let i = 0; i < a.length; i++) for (let j = b === a ? i + 1 : 0; j < b.length; j++) {
      const m = a[i], n = b[j]; if (m.o.a === 'harv' && n.o.a === 'harv') continue; const R = .64 + (m.ty === 'siege' || n.ty === 'siege' || m.ty === 'rider' || n.ty === 'rider' ? .16 : 0);
      let x = n.x - m.x, y = n.y - m.y, d = Math.hypot(x, y); if (d >= R) continue; if (d < .01) { x = (m.id % 7 - 3) || 1; y = n.id % 5 - 2; d = Math.hypot(x, y) || 1; }
      const f = (R - Math.min(d, R)) * .22 / d, mv = (e, s) => { const X = e.x + x * f * s, Y = e.y + y * f * s; if (free(X | 0, Y | 0)) { e.x = X; e.y = Y; } }; const wm = m.an === 2 ? .3 : 1, wn = n.an === 2 ? .3 : 1; mv(m, -wm); mv(n, wn);
    }
  }
}
function stepProj() {
  for (const q of S.proj) { const t = byId.get(q.t); if (t && t.hp > 0 && q.k !== 'rock') { q.tx = t.x; q.ty = t.y - .3; } if (++q.i < q.n) continue; const src = byId.get(q.s), d = U[q.st] || B[q.st]; if (d.splash) { ev('boom', q.tx, q.ty); for (const e of S.ents) if (e.k !== 'm' && e.hp > 0 && !e.hid && hostile(q.p, e.p)) { const l = Math.max(0, dist({ x: q.tx, y: q.ty }, e) - (e.k === 'b' ? .3 : 0)); if (l < d.splash) hurt(e, q.st, q.p, src, l < .5 ? 1 : .6); } } else if (t && t.hp > 0) { hurt(t, q.st, q.p, src); ev('hit', t.x, t.y, t); } }
  S.proj = S.proj.filter(q => q.i < q.n);
}
let vis = null;
function fog() {
  vis.fill(0); for (const e of S.ents) { if (e.p < 0 || S.pl[e.p].team !== S.pl[0].team) continue; const r = e.k === 'b' && e.pr < 1 ? 2 : stat(e).sight, x0 = e.x | 0, y0 = e.y | 0, R = (r + .4) ** 2; for (let y = Math.max(0, y0 - r); y <= Math.min(S.h - 1, y0 + r); y++) for (let x = Math.max(0, x0 - r); x <= Math.min(S.w - 1, x0 + r); x++) if ((x - x0) ** 2 + (y - y0) ** 2 <= R) { const i = y * S.w + x; vis[i] = 1; S.exp[i] = 1; } }
  for (const e of S.ents) if (e.k !== 'u' && !e.seen) for (let j = 0; j < e.s && !e.seen; j++) for (let i = 0; i < e.s; i++) if (vis[at(e.tx + i, e.ty_ + j)]) { e.seen = 1; break; }
}
const seen = e => e.k === 'u' ? vis[at(e.x | 0, e.y | 0)] : e.seen;

function goalState(g) {
  if (g.k === 'have') { const n = S.ents.filter(e => e.p === 0 && e.ty === g.ty && (e.k === 'u' || e.pr >= 1)).length; return { t: nameOf(S.pl[0].fac, g.ty) + ' ' + Math.min(n, g.n) + '/' + g.n, ok: n >= g.n }; }
  if (g.k === 'survive') { const l = Math.max(0, g.s - S.t / TPS); return { t: 'Tenir encore ' + clock(l), ok: l <= 0 }; }
  const n = S.ents.filter(e => e.k === 'b' && hostile(0, e.p)).length; return { t: 'Raser les bâtiments ennemis' + (n && n < 5 ? ' (' + n + ')' : ''), ok: !n };
}
const clock = s => (s / 60 | 0) + ':' + String(s % 60 | 0).padStart(2, '0');
function step() {
  S.t++; pathBudget = 14;
  for (let i = 0; i < S.ents.length; i++) { const e = S.ents[i]; if (e.hp <= 0) continue; if (e.k === 'u') stepU(e); else stepB(e); }
  separate(); stepProj();
  if (S.ents.some(e => e.hp <= 0)) { for (const e of S.ents) if (e.hp <= 0) { byId.delete(e.id); if (e.k !== 'u') stamp(e, 0); } S.ents = S.ents.filter(e => e.hp > 0); countPop(); }
  if (S.t % 5 === 0) fog(); if (S.t % 20 === 0) { countPop(); S.pl.forEach((p, i) => { if (p.ai) aiStep(i); }); }
  if (S.t % 20 === 10 && !S.over) { if (!S.ents.some(e => e.k === 'b' && e.p === 0)) S.over = -1; else if (S.goals.every(g => goalState(g).ok)) S.over = 1; if (S.over) ev('over', 0, 0, S.over); }
}

/* ---------- sauvegarde ---------- */
function dump() { return JSON.stringify(S, (k, v) => v instanceof Uint8Array ? { u8: Array.from(v).join('') .length === v.length ? Array.from(v).join('') : Array.from(v) } : k === 'path' ? undefined : v); }
function load(txt) { S = JSON.parse(txt, (k, v) => v && v.u8 ? Uint8Array.from(typeof v.u8 === 'string' ? v.u8.split('').map(Number) : v.u8) : v); initGrids(); fog(); EV = []; return S; }
