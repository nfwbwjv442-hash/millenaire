'use strict';
{
const $ = id => document.getElementById(id), map = $('map'), G = map.getContext('2d'), mini = $('mini'), MG = mini.getContext('2d');
const store = { get(k) { try { return localStorage.getItem('lauze.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('lauze.' + k, v); } catch { } }, del(k) { try { localStorage.removeItem('lauze.' + k); } catch { } } };
const opt = Object.assign({ snd: true, mus: true, done: 0, fac: 'lauze', lvl: 0, size: 48, foes: 1 }, JSON.parse(store.get('opt') || '{}')), keep = () => store.set('opt', JSON.stringify(opt));
let mode = 'title', sel = [], act = null, ghost = null, groups = [[], [], []], paused = false, spd = 1, parts = [], cam = { x: 0, y: 0, z: 1 }, vw = 0, vh = 0, dpr = 1, clockT = 0, box = null, marks = [], lastAlert = -9999, alertAt = null, shake = 0, revealed = false;
const mobile = matchMedia('(pointer:coarse)').matches;
const I = { go: 'M5 19L19 5M11 5h8v8', atk: 'M4 20l3-3M6 14l4 4M9 15L20 4M20 4v4M20 4h-4', stop: 'M7 7h10v10H7z', hold: 'M12 3l7 3v6c0 5-3 7-7 9-4-2-7-4-7-9V6z', flag: 'M6 21V4M6 5h12l-3 4 3 4H6', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', heal: 'M12 5v14M5 12h14' };
const svg = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;

/* ---------- caméra ---------- */
function resize() { const r = $('view').getBoundingClientRect(); dpr = Math.min(3, window.devicePixelRatio || 1); vw = r.width; vh = r.height; if (map.width !== Math.round(vw * dpr) || map.height !== Math.round(vh * dpr)) { map.width = Math.round(vw * dpr); map.height = Math.round(vh * dpr); } clamp(); }
function clamp() { if (!S) return; const mn = Math.max(.55, Math.min(vw / (S.w * TILE), 1)); cam.z = Math.max(mn, Math.min(2.6, cam.z)); const W = S.w * TILE, H = S.h * TILE, a = vw / 2 / cam.z, b = vh / 2 / cam.z, m = 40; cam.x = W + m * 2 < a * 2 ? W / 2 : Math.max(a - m, Math.min(W - a + m, cam.x)); cam.y = H + m * 2 < b * 2 ? H / 2 : Math.max(b - m, Math.min(H - b + m, cam.y)); }
const toW = (sx, sy) => [(sx - vw / 2) / cam.z / TILE + cam.x / TILE, (sy - vh / 2) / cam.z / TILE + cam.y / TILE];
const look = (x, y) => { cam.x = x * TILE; cam.y = y * TILE; clamp(); };
new ResizeObserver(resize).observe($('view'));

/* ---------- rendu ---------- */
const fogC = document.createElement('canvas'); let fogA = null, fogG = null, fogI = null, fogT = -1;
function drawFog() {
  if (fogC.width !== S.w || !fogA || fogA.length !== S.w * S.h) { fogC.width = S.w; fogC.height = S.h; fogG = fogC.getContext('2d'); fogI = fogG.createImageData(S.w, S.h); fogA = new Float32Array(S.w * S.h).fill(1); fogT = -1; for (let i = 0; i < fogA.length; i++) fogA[i] = vis[i] ? 0 : S.exp[i] ? .5 : 1; }
  const D = fogI.data; for (let i = 0; i < fogA.length; i++) { const t = vis[i] ? 0 : S.exp[i] ? .46 : 1; fogA[i] += (t - fogA[i]) * .16; const j = i * 4; D[j] = 22; D[j + 1] = 36; D[j + 2] = 52; D[j + 3] = fogA[i] * 255; }
  fogG.putImageData(fogI, 0, 0); G.imageSmoothingEnabled = true; G.imageSmoothingQuality = 'high'; G.drawImage(fogC, 0, 0, S.w * TILE, S.h * TILE);
}
const put = (s, x, y, flip) => { if (flip) { G.save(); G.translate(x, y); G.scale(-1, 1); G.drawImage(s.c, -s.ox, -s.oy, s.w, s.h); G.restore(); } else G.drawImage(s.c, x - s.ox, y - s.oy, s.w, s.h); };
function hbar(x, y, w, f) { G.fillStyle = '#0f1d2a'; G.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); G.fillStyle = f > .6 ? '#9ccc52' : f > .3 ? '#f3bd49' : '#ff6f57'; G.fillRect(x - w / 2, y, w * Math.max(0, f), 3); }
function render(al, now) {
  G.setTransform(dpr, 0, 0, dpr, 0, 0); G.fillStyle = '#162434'; G.fillRect(0, 0, vw, vh);
  const z = cam.z, sk = shake > .2 ? [(Math.random() - .5) * shake, (Math.random() - .5) * shake] : [0, 0]; shake *= .88;
  G.setTransform(z * dpr, 0, 0, z * dpr, (vw / 2 - cam.x * z + sk[0]) * dpr, (vh / 2 - cam.y * z + sk[1]) * dpr);
  const x0 = Math.max(0, (cam.x - vw / 2 / z) / TILE - 1 | 0), y0 = Math.max(0, (cam.y - vh / 2 / z) / TILE - 1 | 0), x1 = Math.min(S.w - 1, (cam.x + vw / 2 / z) / TILE + 1 | 0), y1 = Math.min(S.h - 1, (cam.y + vh / 2 / z) / TILE + 2 | 0);
  for (let cy = y0 / CH | 0; cy <= (y1 / CH | 0); cy++) for (let cx = x0 / CH | 0; cx <= (x1 / CH | 0); cx++) G.drawImage(chunk(cx, cy), cx * CH * TILE, cy * CH * TILE, CH * TILE + .4, CH * TILE + .4);
  G.strokeStyle = 'rgba(214,246,240,.5)'; G.lineWidth = 1.4; G.beginPath(); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (S.ter[at(x, y)] === 1 && h2(x, y) > .55) { const p = now / 1400 + h2(x, y, 2) * 6.28, a = Math.sin(p); if (a > 0) { const X = x * TILE + 16 + Math.cos(p * .5) * 4, Y = y * TILE + 8 + h2(x, y, 3) * 16; G.moveTo(X - 7 * a, Y); G.quadraticCurveTo(X, Y - 3, X + 7 * a, Y); } } G.stroke();
  const L = [], isSel = new Set(sel), all = mode === 'title' || revealed;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (S.ter[at(x, y)] === 3 && (all || S.exp[at(x, y)] || x > 0 && S.exp[at(x - 1, y)] || y > 0 && S.exp[at(x, y - 1)])) L.push({ y: y + .8, t: 1, x, v: h2(x, y, 1) });
  for (const e of S.ents) { if (e.x < x0 - 2 || e.x > x1 + 2 || e.y < y0 - 2 || e.y > y1 + 3 || e.hid) continue; if (e.p !== 0 && !all && !(e.p > 0 && S.pl[e.p].team === S.pl[0].team) && !seen(e)) continue; L.push({ y: e.k === 'u' ? e.py + (e.y - e.py) * al : e.ty_ + e.s - .15, e }); }
  // anneaux de sélection sous les objets
  for (const q of L) { const e = q.e; if (!e || !isSel.has(e.id)) continue; const own = e.p === 0, X = (e.k === 'u' ? e.px + (e.x - e.px) * al : e.x) * TILE; G.strokeStyle = own ? '#eaffb8' : e.p < 0 ? '#ffd9a0' : '#ff9c8a'; G.lineWidth = 2; G.beginPath(); if (e.k === 'u') G.ellipse(X, q.y * TILE + 8, e.ty === 'rider' || e.ty === 'siege' ? 17 : 11, e.ty === 'rider' || e.ty === 'siege' ? 7 : 5, 0, 0, 7); else G.roundRect(e.tx * TILE - 2, e.ty_ * TILE - 2, e.s * TILE + 4, e.s * TILE + 4, 7); G.stroke(); }
  L.sort((a, b) => a.y - b.y);
  for (const q of L) {
    if (q.t) { const v = q.v < .4 ? 0 : q.v < .68 ? 1 : q.v < .84 ? 2 : 3, s = Math.sin(now / 1500 + q.x + q.y) * .6; put(treeSpr(v), q.x * TILE + 16 + (h2(q.x, q.y | 0, 4) - .5) * 17 + s * .4, q.y * TILE + (h2(q.x, q.y | 0, 5) - .5) * 13); continue; }
    const e = q.e;
    if (e.k === 'm') { put(mineSpr(), e.tx * TILE, e.ty_ * TILE); continue; }
    const P = S.pl[e.p], fl = e.hit && S.t - e.hit < 3;
    if (e.k === 'b') {
      const s = bldSpr(P.fac, e.ty, e.p), X = e.tx * TILE, Y = e.ty_ * TILE, W = e.s * TILE;
      if (e.pr < 1) { G.fillStyle = 'rgba(120,96,62,.75)'; G.beginPath(); G.roundRect(X + 3, Y + 5, W - 6, W - 8, 6); G.fill(); const h = (W + 46) * (.12 + e.pr * .88), sy = s.h - h - 4; G.drawImage(s.c, 0, sy * SS, s.w * SS, (h + 4) * SS, X - 8, Y - 46 + sy, s.w, h + 4); G.strokeStyle = '#b98a52'; G.lineWidth = 2.4; G.beginPath(); for (const a of [.06, .5, .94]) { G.moveTo(X + W * a, Y + W); G.lineTo(X + W * a, Y + W - h - 4); } G.moveTo(X, Y + W - h * .5); G.lineTo(X + W, Y + W - h * .5); G.stroke(); hbar(X + W / 2, Y - 12, W * .7, e.pr); }
      else { put(s, X, Y); if (fl) { G.globalAlpha = .3; G.drawImage(flashSpr(s), X - s.ox, Y - s.oy, s.w, s.h); G.globalAlpha = 1; } const f = e.hp / maxHp(e); if (!paused && f < .6 && Math.random() < .14) part(e.x + (Math.random() - .5) * e.s * .6, e.y - Math.random() * e.s * .4, f < .35 && Math.random() < .5 ? '#ff9a3c' : 'rgba(60,62,72,.7)', 1, .4, -1.4, 5); if (!paused && e.ty === 'forge' && e.q.length && Math.random() < .1) part(e.tx + 1.55, e.ty_ - .1, 'rgba(90,92,100,.6)', 1, .3, -1.2, 5); if (f < .995 || isSel.has(e.id)) hbar(X + W / 2, Y - (e.ty === 'tower' ? 44 : 12), W * .8, f); }
      continue;
    }
    const X = (e.px + (e.x - e.px) * al) * TILE, Y = q.y * TILE + 8; let f = 0; const w = U[e.ty];
    if (e.an === 1) f = (S.t * w.spd * .13 + e.id) % 4 | 0; else if (e.at && S.t - e.at < 7 && e.cd >= 0) f = 4 + Math.min(2, (S.t - e.at) / 2.4 | 0); else if (e.ty === 'healer' && P.fac === 'mousse') f = (S.t / 4 + e.id | 0) % 4;
    const s = unitSpr(P.fac, e.ty, e.p, f); put(s, X, Y, e.f < 0);
    if (fl) { G.globalAlpha = .55; put({ ...s, c: flashSpr(s) }, X, Y, e.f < 0); G.globalAlpha = 1; }
    if (e.carry) { const o = C; C = G; if (e.ct === 'w') { G.save(); G.translate(X - e.f * 6, Y - 13); line([-5, 1, 5, -1], '#c79a63', 3.4); G.restore(); } else { poly([X - e.f * 6 - 4, Y - 10, X - e.f * 6 - 2, Y - 15, X - e.f * 6 + 3, Y - 14, X - e.f * 6 + 4, Y - 9], '#e08a45'); } C = o; }
    if (e.hp < w.hp - .5 || isSel.has(e.id)) hbar(X, Y - (e.ty === 'rider' || e.ty === 'siege' ? 40 : 31), 18, e.hp / w.hp);
  }
  // projectiles
  for (const q of S.proj) { const f = Math.min(1, (q.i + al) / q.n), x = (q.x + (q.tx - q.x) * f), y = (q.y + (q.ty - q.y) * f), D = Math.hypot(q.tx - q.x, q.ty - q.y), arc = Math.sin(f * 3.14) * D * (q.k === 'rock' ? .42 : .1), X = x * TILE, Y = (y - arc) * TILE; if (!all && !vis[at(Math.max(0, Math.min(S.w - 1, x | 0)), Math.max(0, Math.min(S.h - 1, y | 0)))]) continue; if (q.k === 'bolt') { const a = Math.atan2(q.ty - q.y - Math.cos(f * 3.14) * D * .3, q.tx - q.x); G.strokeStyle = '#2b2430'; G.lineWidth = 2.6; G.beginPath(); G.moveTo(X, Y); G.lineTo(X - Math.cos(a) * 11, Y - Math.sin(a) * 11); G.stroke(); G.strokeStyle = '#f4efe2'; G.lineWidth = 1.2; G.stroke(); } else { G.fillStyle = q.k === 'rock' ? S.pl[q.p].fac === 'lauze' ? '#8d98a5' : '#a9bf62' : '#e0f59a'; G.strokeStyle = INK; G.lineWidth = 1.2; G.beginPath(); G.arc(X, Y, q.k === 'rock' ? 6 : 3.4, 0, 7); G.fill(); G.stroke(); } }
  for (const p of parts) { G.globalAlpha = Math.max(0, p.l / p.m); if (p.txt) { G.font = '800 13px system-ui'; G.textAlign = 'center'; G.lineWidth = 3; G.strokeStyle = '#17293a'; G.strokeText(p.txt, p.x * TILE, p.y * TILE); G.fillStyle = p.c; G.fillText(p.txt, p.x * TILE, p.y * TILE); } else { G.fillStyle = p.c; G.beginPath(); G.arc(p.x * TILE, p.y * TILE, p.r * (p.c[0] === 'r' ? 1.6 - p.l / p.m * .8 : 1), 0, 7); G.fill(); } } G.globalAlpha = 1;
  if (!all) drawFog();
  for (const m of marks) { const f = m.l / .5; G.strokeStyle = m.c; G.lineWidth = 3; G.globalAlpha = f; G.beginPath(); G.ellipse(m.x * TILE, m.y * TILE, 6 + 16 * f, 3 + 9 * f, 0, 0, 7); G.stroke(); G.globalAlpha = 1; }
  const s1 = sel.length === 1 && byId.get(sel[0]); if (s1 && s1.p === 0 && s1.k === 'b' && s1.rally) { G.strokeStyle = '#ffe9b0'; G.setLineDash([6, 6]); G.lineWidth = 2; G.beginPath(); G.moveTo(s1.x * TILE, s1.y * TILE); G.lineTo(s1.rally.x * TILE, s1.rally.y * TILE); G.stroke(); G.setLineDash([]); const o = C; C = G; flag(s1.rally.x * TILE, s1.rally.y * TILE, COLORS[0]); C = o; }
  if (ghost) { const s = B[ghost.ty].s, X = ghost.x * TILE, Y = ghost.y * TILE; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const ok = ghost.ok || (free(ghost.x + i, ghost.y + j) && S.ter[at(ghost.x + i, ghost.y + j)] !== 5 && S.exp[at(ghost.x + i, ghost.y + j)]); G.fillStyle = ok ? 'rgba(170,230,90,.45)' : 'rgba(255,90,70,.55)'; G.fillRect(X + i * TILE + 1, Y + j * TILE + 1, TILE - 2, TILE - 2); } G.globalAlpha = .75; put(bldSpr(S.pl[0].fac, ghost.ty, 0), X, Y); G.globalAlpha = 1; }
  G.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (box && box.on) { G.fillStyle = 'rgba(243,189,73,.16)'; G.strokeStyle = '#f3bd49'; G.lineWidth = 2; const a = Math.min(box.x, box.X), b = Math.min(box.y, box.Y), w = Math.abs(box.X - box.x), h = Math.abs(box.Y - box.y); if (w + h > 8) { G.fillRect(a, b, w, h); G.strokeRect(a, b, w, h); } else { G.beginPath(); G.arc(box.x, box.y, 34, 0, 7); G.stroke(); } }
}
function part(x, y, c, n = 1, vx = 1, vy = 0, r = 2.5, l = .6) { for (let i = 0; i < n && parts.length < 260; i++) { const m = l * (.6 + Math.random() * .8); parts.push({ x, y, c, vx: (Math.random() - .5) * vx * 2, vy: vy + (Math.random() - .5) * vx, r: r * (.6 + Math.random() * .7), l: m, m, g: vy < 0 ? 0 : 3 }); } }
function tickFx(dt) { for (const p of parts) { p.l -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (!p.txt) p.vy += p.g * dt; } parts = parts.filter(p => p.l > 0); for (const m of marks) m.l -= dt; marks = marks.filter(m => m.l > 0); }

const terC = document.createElement('canvas'); let terT = -99;
function drawMini() {
  const w = S.w, k = mini.width / w; if (S.t - terT > 60 || S.t < terT || terC.width !== w) { terT = S.t; terC.width = terC.height = w; const g = terC.getContext('2d'), im = g.createImageData(w, w), c = [[152, 168, 86], [47, 151, 165], [122, 128, 138], [217, 154, 43], [204, 178, 124], [120, 190, 184], [152, 168, 86]]; for (let i = 0; i < w * w; i++) { const q = c[S.ter[i]]; im.data.set([q[0], q[1], q[2], 255], i * 4); } g.putImageData(im, 0, 0); }
  MG.imageSmoothingEnabled = false; MG.drawImage(terC, 0, 0, mini.width, mini.height); MG.imageSmoothingEnabled = true; if (!revealed) MG.drawImage(fogC, 0, 0, mini.width, mini.height);
  for (const e of S.ents) { if (e.p !== 0 && !revealed && !seen(e)) continue; MG.fillStyle = e.k === 'm' ? '#ffb070' : COLORS[e.p].l; if (e.k === 'u') MG.fillRect(e.x * k - 1.5, e.y * k - 1.5, 3.4, 3.4); else MG.fillRect(e.tx * k, e.ty_ * k, e.s * k, e.s * k); }
  if (alertAt && S.t - lastAlert < 100 && (S.t >> 2) % 2) { MG.strokeStyle = '#ff5b45'; MG.lineWidth = 3; MG.beginPath(); MG.arc(alertAt.x * k, alertAt.y * k, 9, 0, 7); MG.stroke(); }
  MG.strokeStyle = '#fff'; MG.lineWidth = 1.6; MG.strokeRect((cam.x - vw / 2 / cam.z) / TILE * k, (cam.y - vh / 2 / cam.z) / TILE * k, vw / cam.z / TILE * k, vh / cam.z / TILE * k);
}

/* ---------- événements du moteur ---------- */
function drain() {
  const cx = cam.x / TILE, cy = cam.y / TILE, R = vw / cam.z / TILE * .5 + 3;
  for (const { e, x, y, o } of EV) {
    if (mode === 'title') { if (e === 'boom') part(x, y, '#d9c3a4', 8, 3); if (e === 'die') part(x, y - .3, 'rgba(225,220,205,.8)', 6, 1.4); continue; }
    const v = inside(x | 0, y | 0) && vis[at(x | 0, y | 0)] ? Math.max(0, 1 - Math.hypot(x - cx, y - cy) / R / 1.3) : 0;
    if (e === 'chop' && v) { Snd.play('chop', v * .6); part(x, y - .2, '#e8c890', 2, 1.6); } else if (e === 'hammer' && v) { Snd.play('hammer', v * .7); part(x, y, '#d9c3a4', 1, 1.6); }
    else if (e === 'hit' && v) { Snd.play('hit', v); part(x, y - .4, S.pl[o.p] && S.pl[o.p].fac === 'mousse' ? '#b8d46a' : '#ffd9a0', 3, 2.2); } else if ((e === 'shoot' || e === 'lob' || e === 'fell') && v) { Snd.play(e, v); if (e === 'fell') part(x, y - .6, '#e6ab3f', 9, 2); }
    else if (e === 'boom' && v) { Snd.play('boom', v); part(x, y, '#c9b28a', 10, 4); part(x, y, 'rgba(120,112,104,.6)', 4, 1.4, -.6, 8); shake = Math.max(shake, 5 * v); }
    else if (e === 'die' && (v || o.p === 0)) { if (o.k === 'b') { Snd.play('crash', Math.max(v, .4)); part(x, y, '#a8a49a', 22, 4, 0, 4); part(x, y, 'rgba(90,86,84,.7)', 9, 2, -.7, 12, 1.1); shake = Math.max(shake, 9 * v); if (o.p === 0 && o.pr >= 1) toast(nameOf(S.pl[0].fac, o.ty) + ' : détruit', 1); } else { Snd.play('die', v); part(x, y - .3, S.pl[o.p].fac === 'mousse' ? '#a6c25a' : 'rgba(225,220,205,.8)', 8, 1.8); } }
    else if (e === 'gain') { if (v > .2) { parts.push({ x, y: y - .8, txt: '+' + o.n, c: o.k === 'c' ? '#ffab6b' : '#e9cfa2', vx: 0, vy: -1, l: .9, m: .9 }); Snd.play('gain', v); } }
    else if (e === 'heal' && v) { part(x, y - .4, '#fff0a0', 3, 1, -1); Snd.play('heal', v * .7); } else if (e === 'place' && o === 0) Snd.play('chop'); else if (e === 'done' && o.p === 0) { Snd.play('done'); toast(nameOf(S.pl[0].fac, o.ty) + ' : terminé'); part(x, y, '#ffe9b0', 14, 3); }
    else if (e === 'born' && o.p === 0) Snd.play('born', .8); else if (e === 'up' && o.p === 0) { Snd.play('up'); toast(UP[o.up].n + ' améliorées'); } else if (e === 'wave') { Snd.play('alert'); toast('Vague ' + o + ' en approche', 1, { x, y }); }
    else if (e === 'ouch' && S.t - lastAlert > 300 && Math.hypot(x - cx, y - cy) > R * .8) { lastAlert = S.t; alertAt = { x, y }; Snd.play('alert'); toast('On nous attaque : voir', 1, { x, y }); } else if (e === 'ouch' && Math.hypot(x - cx, y - cy) <= R * .8) lastAlert = Math.max(lastAlert, S.t - 200);
    else if (e === 'over') finish(o);
  } EV.length = 0;
}
function toast(t, bad, go) { const n = document.createElement(go ? 'button' : 'div'); n.textContent = t; if (bad) n.className = 'bad'; if (go) n.onclick = () => { look(go.x, go.y); n.remove(); }; const T = $('toast'); T.append(n); while (T.children.length > 3) T.firstChild.remove(); setTimeout(() => n.remove(), go ? 5000 : 2200); }

/* ---------- sélection et ordres ---------- */
const S_ = () => sel.map(i => byId.get(i)).filter(Boolean), mine = () => S_().filter(e => e.p === 0 && e.k === 'u');
function setSel(a, quiet) { sel = a.map(e => e.id); if (act === 'amove' && !mine().length) act = null; if (a.length && !quiet) Snd.play('tap'); uiKey = ''; ui(); }
const onScreen = e => { const [a, b] = toW(0, 0), [c, d] = toW(vw, vh); return e.x > a && e.x < c && e.y > b && e.y < d; };
let lastTap = { t: 0, id: 0 };
function tap(sx, sy) {
  const [x, y] = toW(sx, sy); if (!inside(x | 0, y | 0)) return;
  if (ghost) { moveGhost(x, y); return; }
  let t = pick(x, y, Math.max(.75, 20 / cam.z / TILE)); if (t && t.p !== 0 && !seen(t)) t = null; const M = mine(), b1 = S_()[0], now = performance.now();
  if (act === 'rally' && b1) { b1.rally = { x, y }; act = null; mark(x, y, '#ffe9b0'); Snd.play('go'); uiKey = ''; ui(); return; }
  if (act === 'amove' && M.length) { command(M, x, y, true); return; }
  if (t && t.p === 0) {
    const w = M.filter(e => e.ty === 'worker'); if (t.k === 'b' && w.length && (t.pr < 1 || t.hp < maxHp(t) - 1 || w.some(e => e.carry && depot(t, e.ct)))) { command(M, x, y); return; }
    if (t.k === 'u' && lastTap.id === t.id && now - lastTap.t < 380) { setSel(S.ents.filter(e => e.k === 'u' && e.p === 0 && e.ty === t.ty && !e.hid && onScreen(e))); lastTap.id = 0; return; }
    lastTap = { t: now, id: t.id }; setSel([t]); return;
  }
  if (M.length) { command(M, x, y); return; }
  if (t) setSel([t]); else setSel([]);
}
function command(M, x, y, am) { const r = smart(M, x, y, am); mark(x, y, r === 'atk' || am ? '#ff7a62' : r === 'move' ? '#eaffb8' : '#ffd36b'); Snd.play(r === 'atk' || am ? 'atk' : 'go'); }
const mark = (x, y, c) => marks.push({ x, y, c, l: .5 });
function endBox() { const [a, b] = toW(Math.min(box.x, box.X), Math.min(box.y, box.Y)), [c, d] = toW(Math.max(box.x, box.X), Math.max(box.y, box.Y)); let L = S.ents.filter(e => e.k === 'u' && e.p === 0 && !e.hid && e.x > a - .3 && e.x < c + .3 && e.y > b - .1 && e.y < d + .7); if (L.some(e => e.ty !== 'worker')) L = L.filter(e => e.ty !== 'worker'); if (L.length) setSel(L); act = act === 'box' ? null : act; uiKey = ''; ui(); }
function moveGhost(x, y) { const s = B[ghost.ty].s; ghost.x = Math.round(x - s / 2); ghost.y = Math.round(y - s / 2); ghost.ok = canPlace(ghost.ty, ghost.x, ghost.y, 0); $('place').querySelector('.yes').disabled = !ghost.ok; }
function startPlace(ty) { ghost = { ty, x: 0, y: 0 }; act = null; const p = $('place'); p.hidden = false; $('groups').hidden = $('side').hidden = true; p.querySelector('span').textContent = nameOf(S.pl[0].fac, ty); const w = mine()[0], c = [cam.x / TILE, cam.y / TILE]; let b = c; const s = B[ty].s; let bd = 1e9; const o = w && onScreen(w) ? [w.x, w.y] : c; for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const X = Math.round(o[0] - s / 2) + i, Y = Math.round(o[1] - s / 2) + j; if (canPlace(ty, X, Y, 0) && Math.hypot(i, j) < bd) { bd = Math.hypot(i, j); b = [X + s / 2, Y + s / 2]; } } moveGhost(...b); }
function stopPlace() { ghost = null; $('place').hidden = true; $('groups').hidden = $('side').hidden = false; }
function confirmPlace() { if (!ghost) return; const w = mine().filter(e => e.ty === 'worker'), q = why(0, ghost.ty); if (q) { toast(q); Snd.play('no'); } else place(0, ghost.ty, ghost.x, ghost.y, w); stopPlace(); }
$('place').querySelector('.yes').onclick = confirmPlace; $('place').querySelector('.no').onclick = stopPlace;

/* ---------- gestes ---------- */
const P = new Map(); let g0 = null, press = 0, inert = null;
const loc = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
map.addEventListener('pointerdown', e => {
  if (mode !== 'play') return; e.preventDefault(); try { map.setPointerCapture(e.pointerId); } catch { } const [x, y] = loc(e); inert = null; P.set(e.pointerId, { x, y, sx: x, sy: y, t: performance.now(), mv: false, b: e.button, m: e.pointerType === 'mouse' }); clearTimeout(press);
  if (P.size === 1) { const p = P.get(e.pointerId); if (act === 'box' || (p.m && e.button === 0 && !ghost)) box = { x, y, X: x, Y: y, on: act === 'box' }; else if (!p.m && !ghost) press = setTimeout(() => { if (P.size === 1 && !p.mv) box = { x, y, X: x, Y: y, on: true }; }, 330); }
  else { box = null; const [a, b] = [...P.values()]; g0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; for (const p of P.values()) p.mv = true; }
});
map.addEventListener('pointermove', e => {
  if (mode !== 'play') return; const [x, y] = loc(e), p = P.get(e.pointerId); mouse = { x, y, m: e.pointerType === 'mouse' }; if (!p) { if (ghost && e.pointerType === 'mouse') moveGhost(...toW(x, y)); return; }
  const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; if (!p.mv && Math.hypot(x - p.sx, y - p.sy) > (p.m ? 5 : 9)) { p.mv = true; clearTimeout(press); if (box) box.on = true; }
  if (P.size >= 2 && g0) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; cam.x -= (mx - g0.mx) / cam.z; cam.y -= (my - g0.my) / cam.z; g0.mx = mx; g0.my = my; zoomAt(g0.z * d / (g0.d || 1), mx, my); return; }
  if (!p.mv) return; if (box) { box.X = x; box.Y = y; return; } if (ghost && p.onG === undefined) { const [gx, gy] = toW(p.sx, p.sy), s = B[ghost.ty].s; p.onG = gx > ghost.x - 1 && gx < ghost.x + s + 1 && gy > ghost.y - 1.6 && gy < ghost.y + s + 1; } if (p.onG) { const [wx, wy] = toW(x, y); moveGhost(wx, wy - (p.m ? 0 : 1)); return; }
  cam.x -= dx / cam.z; cam.y -= dy / cam.z; p.vx = dx; p.vy = dy; p.vt = performance.now(); clamp();
});
const up = e => {
  const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); clearTimeout(press); if (P.size) { g0 = null; return; } g0 = null; if (e.type === 'pointercancel') { box = null; return; }
  if (box && box.on && (p.mv || !p.m)) { if (p.mv) endBox(); else if (performance.now() - p.t > 320) { act = 'box'; uiKey = ''; ui(); } else tap(p.x, p.y); box = null; return; } box = null;
  if (!p.mv) { if (p.b === 2) { const M = mine(); if (ghost) stopPlace(); else if (M.length) command(M, ...toW(p.x, p.y)); else { const b = S_()[0]; if (b && b.p === 0 && B[b.ty] && B[b.ty].make) { const [x, y] = toW(p.x, p.y); b.rally = { x, y }; mark(x, y, '#ffe9b0'); } } } else { tap(p.x, p.y); if (ghost && p.m && ghost.ok) confirmPlace(); } }
  else if (p.vt && performance.now() - p.vt < 50 && Math.hypot(p.vx, p.vy) > 3) inert = { x: p.vx, y: p.vy };
};
let mouse = null; map.addEventListener('pointerup', up); map.addEventListener('pointercancel', up); map.addEventListener('contextmenu', e => e.preventDefault());
function zoomAt(z, sx, sy) { const [a, b] = toW(sx, sy); cam.z = z; clamp(); const [c, d] = toW(sx, sy); cam.x += (a - c) * TILE; cam.y += (b - d) * TILE; clamp(); }
map.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'play') zoomAt(cam.z * Math.exp(-e.deltaY * .0015), ...loc(e)); }, { passive: false });
for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault()); document.addEventListener('touchmove', e => { if (!e.target.closest('.sheet')) e.preventDefault(); }, { passive: false });
const mm = e => { const r = mini.getBoundingClientRect(); look((e.clientX - r.left) / r.width * S.w, (e.clientY - r.top) / r.height * S.h); }; let mmD = false; mini.addEventListener('pointerdown', e => { mmD = true; inert = null; mini.setPointerCapture(e.pointerId); mm(e); }); mini.addEventListener('pointermove', e => mmD && mm(e)); for (const n of ['pointerup', 'pointercancel']) mini.addEventListener(n, () => mmD = false);
const keys = {}; addEventListener('keydown', e => { if (mode !== 'play' || $('modal').firstChild) return; keys[e.key] = 1; if (e.key === ' ') { e.preventDefault(); togglePause(); } if (e.key === 'Escape') { if (ghost) stopPlace(); else if (act) { act = null; uiKey = ''; ui(); } else if (sel.length) setSel([]); else menu(); } if (e.key === 'a' && mine().length) { act = act === 'amove' ? null : 'amove'; uiKey = ''; ui(); } if (/^[123]$/.test(e.key)) grp(+e.key - 1, e.ctrlKey || e.metaKey); }); addEventListener('keyup', e => delete keys[e.key]);

/* ---------- panneau ---------- */
let uiKey = '', cmds = [], hint = 0;
const cost = (c, w) => `<small><u>${c}</u>${w ? ' <s>' + w + '</s>' : ''}</small>`;
function ui() {
  if (mode !== 'play') return; const pl = S.pl[0], L = S_(); sel = L.map(e => e.id); const own = L.filter(e => e.p === 0), us = own.filter(e => e.k === 'u'), b = own.length === 1 && own[0].k === 'b' ? own[0] : null, fac = pl.fac; cmds = [];
  const add = (k, h, tip, fn, o = {}) => cmds.push({ k, h, tip, fn, ...o }), img = ty => `<img src="${icon(fac, ty, 0)}" alt="">`;
  if (us.length) {
    if (us.every(e => e.ty === 'worker')) for (const ty of BUILD_ORDER) { const q = why(0, ty); add('b' + ty, img(ty) + cost(B[ty].c, B[ty].w), nameOf(fac, ty) + ' : ' + ROLE[ty], () => { const w = why(0, ty); if (w) { toast(w); Snd.play('no'); } else startPlace(ty); }, { dim: !!q }); }
    else add('am', svg(I.atk) + '<small>Assaut</small>', 'Avancer en attaquant tout ce qui se présente', () => { act = act === 'amove' ? null : 'amove'; }, { on: act === 'amove' });
    if (!us.every(e => e.ty === 'worker')) add('ho', svg(I.hold) + '<small>Tenir</small>', 'Tenir la position sans poursuivre', () => { for (const e of mine()) order(e, { a: 'hold' }); }, { on: us.every(e => e.o.a === 'hold') });
    add('st', svg(I.stop) + '<small>Halte</small>', 'Tout arrêter', () => { for (const e of mine()) idle(e); });
    const kinds = [...new Set(us.map(e => e.ty))]; if (kinds.length > 1) for (const ty of kinds) add('k' + ty, img(ty) + `<small>×${us.filter(e => e.ty === ty).length}</small>`, 'Garder seulement : ' + nameOf(fac, ty), () => setSel(mine().filter(e => e.ty === ty)));
  } else if (b) {
    const d = B[b.ty]; if (b.pr >= 1) {
      for (const ty of d.make || []) add('t' + ty, img(ty) + cost(U[ty].c, U[ty].w), nameOf(fac, ty) + ' : ' + ROLE[ty], () => { const r = train(b, ty); if (r) { toast(r); Snd.play('no'); } else { Snd.play('tap'); if (pl.pop + U[ty].pop > pl.cap) toast('Plus de place : bâtis ' + (fac === 'lauze' ? 'une grange' : 'une champignonnière')); } }, { dim: !!why(0, ty) });
      for (const u of d.ups || []) { const l = pl.up[u], m = l >= UP[u].max; add('u' + u, svg(u === 'arm' ? I.hold : u === 'atk' ? I.atk : I.go) + (m ? '<small>Max</small>' : cost(UP[u].c[l], UP[u].w[l])), UP[u].n + ' ' + Math.min(l + 1, UP[u].max) + ' : ' + UP[u].d, () => { const r = research(b, u); if (r) { toast(r); Snd.play('no'); } else Snd.play('tap'); }, { dim: m }); }
      if (d.make) add('ra', svg(I.flag) + '<small>Rallier</small>', 'Choisir où vont les nouvelles recrues', () => { act = act === 'rally' ? null : 'rally'; if (act) toast('Touche le point de ralliement'); }, { on: act === 'rally' });
      b.q.forEach((q, i) => add('q' + i, (q.ty ? img(q.ty) : svg(I.go)) + '<em></em>', 'Annuler et récupérer les ressources', () => cancel(b, i), { q: 1 }));
    }
    if (!b.q.length) add('sc', svg(I.bin) + `<small>${b.pr < 1 ? 'Annuler' : 'Raser'}</small>`, b.pr < 1 ? 'Annuler le chantier, tout est remboursé' : 'Démolir ce bâtiment', () => { if (b.pr < 1) { scrap(b); setSel([]); } else ask('Raser ce bâtiment ?', 'Rien ne sera remboursé.', 'Raser', () => { scrap(b); setSel([]); }); });
  }
  const key = cmds.map(c => c.k + (c.dim ? 1 : 0) + (c.on ? 1 : 0) + c.h.length).join() + sel.join();
  if (key !== uiKey) { uiKey = key; const E = $('cmds'); E.innerHTML = cmds.map((c, i) => `<button data-i="${i}" class="${c.dim ? 'dim ' : ''}${c.on ? 'on ' : ''}${c.q ? 'q' : ''}" aria-label="${c.tip}">${c.h}</button>`).join(''); hint = 0; }
  if (b && b.q[0]) { const q = b.q[0], t = q.ty ? U[q.ty].t : UP[q.up].t, em = $('cmds').querySelector('em'); if (em) em.style.width = q.t / t / TPS * 100 + '%'; }
  info(L, us, b);
  $('rc').textContent = pl.c | 0; $('rw').textContent = pl.w | 0; $('rp').textContent = pl.pop + '/' + pl.cap; $('rpw').className = pl.pop >= pl.cap ? 'full' : '';
  const id = S.ents.filter(e => e.p === 0 && e.ty === 'worker' && e.o.a === 'idle').length, bi = $('bidle'); bi.disabled = !id; bi.lastChild.textContent = id; bi.lastChild.hidden = !id; $('bbox').className = act === 'box' ? 'on' : ''; $('bnone').disabled = !sel.length; $('barmy').disabled = !S.ents.some(e => e.k === 'u' && e.p === 0 && e.ty !== 'worker');
  setHTML($('goals'), S.goals.map(g => { const s = goalState(g); return `<div class="${s.ok ? 'ok' : ''}">${s.ok ? '✓ ' : ''}${s.t}</div>`; }).join('') + (paused ? '<div>Pause : tu peux donner des ordres</div>' : ''));
  groups = groups.map(g => g.filter(i => byId.has(i))); setHTML($('groups'), groups.map((g, i) => `<button data-g="${i}" class="${g.length ? 'set' : ''}" aria-label="Groupe ${i + 1}">${i + 1}<small>${g.length || '+'}</small></button>`).join(''));
}
const setHTML = (n, h) => { if (n._h !== h) { n._h = h; n.innerHTML = h; } };
function info(L, us, b) {
  if (hint > performance.now()) return; const N = $('info'), one = L.length === 1 ? L[0] : null;
  if (!L.length) { setHTML(N, `<p>${ghost ? 'Glisse le bâtiment, puis valide.' : 'Touche une unité ou un bâtiment. Appui long puis glisse pour en prendre plusieurs.'}</p>`); return; }
  if (!one) { const h = us.reduce((s, e) => s + e.hp / U[e.ty].hp, 0) / us.length; setHTML(N, `<p><b>${L.length} unités</b><br>${act === 'amove' ? 'Touche la zone à prendre d’assaut' : 'Touche le sol ou une cible'}</p>`); return; }
  if (one.k === 'm') { setHTML(N, `<p><b>Filon de cuivre</b><br>Reste ${one.amt}</p>`); return; }
  const f = S.pl[one.p].fac, mh = maxHp(one), d = stat(one); let l2 = '';
  if (b && one.pr < 1) l2 = 'En chantier, ' + (one.pr * 100 | 0) + ' %'; else if (b && one.q[0]) l2 = one.q[0].full ? 'Bloqué : plus de place' : 'En cours : ' + (one.q[0].ty ? nameOf(f, one.q[0].ty) : UP[one.q[0].up].n); else if (d.atk) { const P = S.pl[one.p]; l2 = `Dégâts ${d.atk + (one.ty === 'worker' ? 0 : P.up.atk * (d.splash ? 5 : 2))}, armure ${armor(one)}`; } else l2 = ROLE[one.ty];
  setHTML(N, `<img src="${icon(f, one.ty, one.p)}" alt=""><p><b>${nameOf(f, one.ty)}</b> ${Math.min(Math.round(mh), Math.ceil(one.hp))}/${Math.round(mh)}<br>${l2}</p>`);
}
$('cmds').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; const c = cmds[b.dataset.i]; if (c) { setHTML($('info'), `<p>${c.tip}</p>`); hint = performance.now() + 1600; } });
$('cmds').addEventListener('click', e => { const b = e.target.closest('button'), c = b && cmds[b.dataset.i]; if (c) { c.fn(); uiKey = ''; ui(); } });
$('side').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.id === 'bbox') { act = act === 'box' ? null : 'box'; if (act) toast('Glisse un doigt autour des unités'); } if (b.id === 'bnone') { act = null; setSel([]); }
  if (b.id === 'barmy') setSel(S.ents.filter(e => e.k === 'u' && e.p === 0 && e.ty !== 'worker')); if (b.id === 'bidle') { const a = S.ents.filter(e => e.p === 0 && e.ty === 'worker' && e.o.a === 'idle'), i = a.findIndex(e => e.id === sel[0]), n = a[(i + 1) % a.length]; if (n) { setSel([n]); look(n.x, n.y); } } uiKey = ''; ui();
});
let gT = 0, gL = false; function grp(i, set) { const M = mine(); if (set || !groups[i].length) { if (M.length) { groups[i] = M.map(e => e.id); toast('Groupe ' + (i + 1) + ' : ' + M.length + ' unités'); } else toast('Sélectionne d’abord des unités'); } else { const L = groups[i].map(k => byId.get(k)).filter(Boolean), same = L.length === sel.length && L.every(e => sel.includes(e.id)); setSel(L); if (same && L[0]) look(L[0].x, L[0].y); } ui(); }
$('groups').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; gL = false; const i = +b.dataset.g; gT = setTimeout(() => { gL = true; grp(i, true); }, 500); }); $('groups').addEventListener('click', e => { clearTimeout(gT); const b = e.target.closest('button'); if (b && !gL) grp(+b.dataset.g); });
function togglePause() { paused = !paused; $('bpause').className = paused ? 'on' : ''; ui(); } $('bpause').onclick = togglePause;
$('bspd').onclick = () => { spd = spd === 1 ? 1.5 : spd === 1.5 ? 2 : 1; $('bspd').textContent = '×' + String(spd).replace('.', ','); $('bspd').className = spd > 1 ? 'on' : ''; };

/* ---------- écrans ---------- */
const M = $('modal'); function close() { M.innerHTML = ''; } function sheet(h) { M.innerHTML = `<div class="sheet over"><div class="card">${h}</div></div>`; return M.querySelector('.card'); }
const on = (r, q, f) => r.querySelectorAll(q).forEach(n => n.onclick = () => { Snd.init(); Snd.play('tap'); f(n); });
let wasP = false; function hold() { if (mode === 'play') { wasP = paused; paused = true; } } function release() { close(); if (mode === 'play') { paused = wasP; ui(); } }
function ask(t, d, yes, fn) { hold(); const c = sheet(`<h2>${t}</h2><p>${d}</p><div class="two"><button class="btn n">Annuler</button><button class="btn main y">${yes}</button></div>`); on(c, '.n', release); on(c, '.y', () => { release(); fn(); }); }
function start(o) { newGame(o); begin(); const h = S.ents.find(e => e.ty === 'hq' && e.p === 0); cam.z = mobile ? 1.05 : 1.3; look(h.x, h.y); setSel(S.ents.filter(e => e.p === 0 && e.ty === 'worker'), true); save(); }
function begin() { mode = 'play'; resetTerrain(); fogA = null; terT = -99; parts = []; marks = []; sel = []; groups = [[], [], []]; act = null; ghost = null; paused = false; revealed = false; lastAlert = -9999; alertAt = null; EV = []; $('bpause').className = ''; $('title').hidden = true; $('hud').hidden = $('panel').hidden = false; stopPlace(); close(); $('toast').innerHTML = ''; uiKey = ''; resize(); ui(); }
function campaign(i) { const m = MISSIONS[i]; start({ size: m.size, seed: m.seed, goals: m.goals, start: m.start, mission: i, title: m.n, players: [{ fac: 'lauze', team: 0 }, ...m.foes.map(f => ({ fac: 'mousse', team: 1, ai: mkAI(f.mode, f.lvl) }))] }); brief(i, true); }
function brief(i, go) { hold(); const m = MISSIONS[i], c = sheet(`<h2>${m.n}</h2><p>${m.brief}</p><h3>Objectif</h3><p>${S.goals.map(g => goalState(g).t).join('<br>')}</p><button class="btn main">${go ? 'Commencer' : 'Reprendre'}</button>`); on(c, '.btn', () => { wasP = go ? false : wasP; release(); }); }
const save = () => { if (mode === 'play' && !S.over) { store.set('save', dump()); store.set('cam', JSON.stringify(cam)); } };
function resume() { try { load(store.get('save')); begin(); Object.assign(cam, JSON.parse(store.get('cam') || '{}')); clamp(); } catch { store.del('save'); title(); toast('Sauvegarde illisible'); } }
function finish(r) { revealed = true; paused = true; store.del('save'); Snd.play(r > 0 ? 'win' : 'lose'); const m = S.mission; if (r > 0 && m >= 0) { opt.done = Math.max(opt.done, m + 1); keep(); } const nx = r > 0 && m >= 0 && m < MISSIONS.length - 1; setTimeout(() => { const c = sheet(`<h2>${r > 0 ? 'Victoire' : 'Défaite'}</h2><p>${r > 0 ? (m === MISSIONS.length - 1 ? 'La vallée entière est à toi. La campagne est terminée.' : 'La combe est sûre, au moins jusqu’au prochain hiver.') : 'Il ne reste plus un mur debout. Le col se referme.'}</p><div class="stats"><div><b>${clock(S.t / TPS)}</b>durée</div><div><b>${S.st.made}</b>formés</div><div><b>${S.st.kill}</b>abattus</div><div><b>${S.st.lost}</b>perdus</div></div>${nx ? '<button class="btn main x">Mission suivante</button>' : ''}<button class="btn a ${nx ? '' : 'main'}">Rejouer</button><button class="btn t">Écran titre</button>`); on(c, '.x', () => campaign(m + 1)); on(c, '.a', () => m >= 0 ? campaign(m) : skirmish()); on(c, '.t', title); }, 1500); }
const HELP = `<ul class="help"><li><b>Toucher</b> une unité la sélectionne ; toucher ensuite le sol, un ennemi, un arbre ou un filon donne l’ordre qui convient.</li><li><b>Appui long puis glisser</b> trace un cadre de sélection. <b>Double toucher</b> prend toutes les unités du même type à l’écran.</li><li><b>Un doigt</b> déplace la carte, <b>deux doigts</b> zooment.</li><li><b>Assaut</b> : la troupe avance et combat tout ce qu’elle croise. Sans lui, elle marche sans s’arrêter.</li><li><b>1, 2, 3</b> : toucher pour enregistrer ou rappeler un groupe, appui long pour le remplacer.</li><li>Piquiers contre montures, montures contre tireurs, tireurs contre piquiers. Les engins ouvrent les bases, mais il leur faut une escorte.</li><li>À la souris : cadre au clic gauche, ordre au clic droit, molette pour zoomer, A pour l’assaut, espace pour la pause.</li></ul>`;
function help(back) { const c = sheet(`<h2>Comment jouer</h2>${HELP}<button class="btn main">Compris</button>`); on(c, '.btn', back); }
const sndBtns = () => `<div class="two"><button class="btn s">Sons : ${opt.snd ? 'oui' : 'non'}</button><button class="btn m">Musique : ${opt.mus ? 'oui' : 'non'}</button></div>`;
const sndOn = (c, re) => { on(c, '.s', () => { opt.snd = !opt.snd; keep(); Snd.set(opt.snd, opt.mus); re(); }); on(c, '.m', () => { opt.mus = !opt.mus; keep(); Snd.set(opt.snd, opt.mus); re(); }); };
function menu(again) { if (!again) hold(); const c = sheet(`<h2>${S.title}</h2><p>Partie sauvegardée automatiquement sur cet appareil.</p><button class="btn main r">Reprendre</button>${S.mission >= 0 ? '<button class="btn b">Relire l’objectif</button>' : ''}<button class="btn h">Comment jouer</button>${sndBtns()}<button class="btn n">Recommencer</button><button class="btn t">Quitter vers le titre</button>`); on(c, '.r', release); on(c, '.b', () => { const w = wasP; brief(S.mission); wasP = w; }); on(c, '.h', () => help(() => menu(true))); sndOn(c, () => menu(true)); on(c, '.n', () => { const m = S.mission; paused = wasP; ask('Recommencer ?', 'La partie en cours sera perdue.', 'Recommencer', () => m >= 0 ? campaign(m) : skirmish()); }); on(c, '.t', () => { save(); title(); }); }
$('bmenu').onclick = () => { Snd.play('tap'); menu(); };
function missions() { const c = sheet(`<h2>Campagne</h2>${MISSIONS.map((m, i) => `<button class="mis ${i < opt.done ? 'done' : ''}" data-i="${i}" ${i > opt.done ? 'disabled' : ''}><i>${i + 1}</i><div><b>${m.n}</b><span>${i < opt.done ? 'Gagnée, à rejouer si tu veux' : i === opt.done ? 'À jouer' : 'Gagne la précédente pour l’ouvrir'}</span></div></button>`).join('')}<button class="btn k">Retour</button>`); on(c, '.mis', n => campaign(+n.dataset.i)); on(c, '.k', close); }
function setup() {
  const sg = (k, a) => `<div class="seg" data-k="${k}">${a.map(([v, t]) => `<button data-v="${v}" class="${String(opt[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const c = sheet(`<h2>Escarmouche</h2><h3>Ton peuple</h3>${sg('fac', Object.keys(FAC).map(f => [f, `<img src="${icon(f, 'spear', 0)}" alt="">${FAC[f].n}`]))}<p style="margin:8px 0 0;font-size:14px">${FAC[opt.fac].d}</p><h3>Adversaire</h3>${sg('lvl', LEVELS.map((l, i) => [i, l.n]))}<h3>Vallée</h3>${sg('size', [[48, 'Étroite'], [64, 'Vaste']])}<h3>Colonies en face</h3>${sg('foes', [[1, 'Une'], [2, 'Deux alliées']])}<div class="two"><button class="btn k">Retour</button><button class="btn main g">Jouer</button></div>`);
  c.querySelectorAll('.seg button').forEach(n => n.onclick = () => { const k = n.parentNode.dataset.k; opt[k] = k === 'fac' ? n.dataset.v : +n.dataset.v; keep(); Snd.play('tap'); const y = M.firstChild.scrollTop; setup(); M.firstChild.scrollTop = y; }); on(c, '.k', close); on(c, '.g', skirmish);
}
function skirmish() { const o = opt.fac === 'lauze' ? 'mousse' : 'lauze', p = [{ fac: opt.fac, team: 0 }]; for (let i = 0; i < opt.foes; i++) p.push({ fac: o, team: 1, ai: mkAI('full', opt.lvl) }); start({ size: opt.size, seed: 1 + Math.random() * 99999 | 0, players: p }); }
function title() {
  close(); mode = 'title'; paused = false; $('title').hidden = false; $('hud').hidden = $('panel').hidden = true; sel = []; parts = []; ghost = null; act = null; const sv = store.get('save');
  // derrière le titre, l'ordinateur joue contre lui-même
  newGame({ size: 48, seed: 77, players: [{ fac: 'lauze', team: 0, ai: mkAI('full', 2) }, { fac: 'mousse', team: 1, ai: mkAI('full', 2) }] }); for (let i = 0; i < 2600; i++) step(); EV.length = 0; resetTerrain(); fogA = null; resize(); const h = S.ents.find(e => e.ty === 'hq' && e.p === 0) || S.ents[0]; cam.z = 1.15; look(h.x + 1, h.y + (vh > vw ? 4 : 0));
  const T = $('tbtn'); T.innerHTML = `${sv ? '<button class="btn main r">Reprendre la partie</button>' : ''}<button class="btn c ${sv ? '' : 'main'}">Campagne</button><button class="btn e">Escarmouche</button><div class="two"><button class="btn h">Comment jouer</button><button class="btn q">Son : ${opt.snd || opt.mus ? 'oui' : 'non'}</button></div>`;
  on(T, '.r', resume); on(T, '.c', missions); on(T, '.e', setup); on(T, '.h', () => help(close)); on(T, '.q', n => { opt.snd = opt.mus = !(opt.snd || opt.mus); keep(); Snd.set(opt.snd, opt.mus); n.textContent = 'Son : ' + (opt.snd ? 'oui' : 'non'); });
}

/* ---------- boucle ---------- */
let prev = 0, acc = 0, uiT = 0, saveT = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - prev) / 1000 || 0); prev = now; if (!S || document.hidden) return;
  if (!paused) { acc += dt * (mode === 'play' ? spd : .8); let n = 0; while (acc >= 1 / TPS && n++ < 6) { step(); acc -= 1 / TPS; } if (n >= 6) acc = 0; } drain(); tickFx(paused ? 0 : dt);
  if (mode === 'title') { const h = S.bases[0]; cam.x += (((h[0] + 3 + Math.sin(now / 9000) * 3) * TILE) - cam.x) * .01; if (S.over || S.t > 16000) title(); }
  else { const v = 620 * dt / cam.z; if (keys.ArrowLeft) cam.x -= v; if (keys.ArrowRight) cam.x += v; if (keys.ArrowUp) cam.y -= v; if (keys.ArrowDown) cam.y += v; if (inert) { cam.x -= inert.x / cam.z; cam.y -= inert.y / cam.z; inert.x *= .9; inert.y *= .9; if (Math.hypot(inert.x, inert.y) < .3) inert = null; } clamp(); }
  render(paused ? 1 : acc * TPS, now); if (mode === 'play') { if (now - uiT > 160) { uiT = now; ui(); drawMini(); } if (now - saveT > 15000) { saveT = now; save(); } }
}
document.addEventListener('visibilitychange', () => { Snd.hush(document.hidden); if (document.hidden) { save(); if (mode === 'play' && !paused) { paused = true; $('bpause').className = 'on'; } } }); addEventListener('pagehide', save); addEventListener('pointerdown', () => Snd.init(), true); addEventListener('touchend', () => Snd.init(), true);
Snd.set(opt.snd, opt.mus); resize(); title(); requestAnimationFrame(frame);
window.__t = { get cam() { return cam; }, toS: (x, y) => { const r = map.getBoundingClientRect(); return [r.left + vw / 2 + (x * TILE - cam.x) * cam.z, r.top + vh / 2 + (y * TILE - cam.y) * cam.z]; }, get sel() { return sel; }, look, ui };
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') { try { navigator.serviceWorker.register('sw.js').catch(() => { }); navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage('fill')).catch(() => { }); } catch { } }
}
