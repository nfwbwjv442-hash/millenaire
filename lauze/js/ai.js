'use strict';
/* Adversaire. Il suit les mêmes règles que le joueur, avec un multiplicateur de récolte selon le niveau (inc). */
function mkAI(mode, lvl) { const L = LEVELS[lvl ?? 1]; return { mode, lvl: lvl ?? 1, inc: L.inc, size: L.size, next: L.first, n: 0 }; }

function aiSpot(p, ty) {
  const hq = S.ents.find(e => e.p === p && e.ty === 'hq') || S.ents.find(e => e.p === p && e.k === 'b'); if (!hq) return null;
  const s = B[ty].s, foe = S.bases[p === 0 ? 1 : 0], cx = S.w / 2 - hq.x, cy = S.h / 2 - hq.y, L = Math.hypot(cx, cy) || 1; let b = null, bs = 1e9;
  let ax = hq.x, ay = hq.y; if (ty === 'tower') { ax += cx / L * 5.5; ay += cy / L * 5.5; } else if (ty === 'camp') { ax += cx / L * 4; ay += cy / L * 4; }
  if (ty === 'mill') { const t = seekTree(hq, hq.x | 0, hq.y | 0, 12); if (t) { ax = t[0]; ay = t[1]; } }
  const mine = nearest(S.ents.filter(e => e.k === 'm'), hq);
  for (let y = (hq.y | 0) - 12; y < hq.y + 12; y++) for (let x = (hq.x | 0) - 12; x < hq.x + 12; x++) {
    let ok = true; for (let j = -1; j <= s && ok; j++) for (let i = -1; i <= s; i++) { const inn = i >= 0 && j >= 0 && i < s && j < s; if (!inside(x + i, y + j) || (inn ? !free(x + i, y + j) || S.ter[at(x + i, y + j)] === 5 : occ[at(x + i, y + j)])) { ok = false; break; } }
    if (!ok) continue; const mx = x + s / 2, my = y + s / 2; let d = Math.hypot(mx - ax, my - ay) + ((x * 7 + y * 13 + S.t) % 5) * .15;
    if (mine) { const a = Math.hypot(mx - hq.x, my - hq.y) + Math.hypot(mx - mine.x, my - mine.y) - Math.hypot(hq.x - mine.x, hq.y - mine.y); if (a < 3) d += 9; }   // ne pas barrer le trajet du cuivre
    if (d < bs) { bs = d; b = [x, y]; }
  }
  return b;
}
function aiSoldiers(p) { return S.ents.filter(e => e.k === 'u' && e.p === p && e.ty !== 'worker'); }
function aiTarget(p, from) { return nearest(S.ents.filter(e => e.k === 'b' && hostile(p, e.p)), from) || nearest(S.ents.filter(e => e.k === 'u' && hostile(p, e.p)), from); }

function aiStep(p) {
  const P = S.pl[p], A = P.ai, sec = S.t / TPS, L = LEVELS[A.lvl];
  if (A.mode === 'rovers') return;
  if (A.mode === 'waves') {
    if (sec >= A.next) {
      const n = A.n++, k = 3 + n * 1.5 | 0, c = S.bases[n % 3 === 2 ? 2 : 1]; A.next = sec + Math.max(44, 66 - n * 2);
      for (let i = 0; i < k; i++) { const ty = n > 4 && i === 0 ? 'siege' : n > 2 && i % 4 === 1 ? 'rider' : i % 3 === 2 ? 'bow' : 'spear', q = nearFree(c[0] - 2 + i % 5, c[1] + (i / 5 | 0)), e = addU(ty, p, q[0] + .5, q[1] + .5), t = aiTarget(p, e); if (t) order(e, { a: 'amove', x: t.x, y: t.y }); }
      ev('wave', c[0], c[1], n + 1);
    }
    for (const e of aiSoldiers(p)) if (e.o.a === 'idle' && !e.tg) { const t = aiTarget(p, e); if (t) order(e, { a: 'amove', x: t.x, y: t.y }); } return;
  }
  const mine = S.ents.filter(e => e.p === p), wk = mine.filter(e => e.ty === 'worker'), bl = mine.filter(e => e.k === 'b'), hq = bl.find(b => b.ty === 'hq' && b.pr >= 1), n = ty => bl.filter(b => b.ty === ty).length, army = aiSoldiers(p), passive = A.mode === 'camp';
  // défense
  if (P.hit && S.t - P.hit.t < 60) for (const e of army) if ((e.o.a === 'idle' && !e.tg) && Math.hypot(e.x - P.hit.x, e.y - P.hit.y) < 26) order(e, { a: 'amove', x: P.hit.x, y: P.hit.y });
  // ouvriers
  const cop = wk.filter(e => e.o.a === 'harv' && e.o.m !== undefined).length, woo = wk.filter(e => e.o.a === 'harv' && e.o.x !== undefined).length; let c = cop, w = woo;
  const hqs = bl.filter(b => b.ty === 'hq' && b.pr >= 1);
  const toMine = e => { const m = nearest(S.ents.filter(t => t.k === 'm' && reach(e, rectOf(t))), hqs.length ? nearest(hqs, e) : e); if (m) { order(e, { a: 'harv', m: m.id }); c++; return true; } }, toWood = e => { const b = nearest(bl.filter(b => depot(b, 'w')), e) || e, t = seekTree(e, b.x | 0, b.y | 0, 14); if (t) { order(e, { a: 'harv', x: t[0], y: t[1] }); w++; return true; } };
  for (const e of wk) if (e.o.a === 'idle') { if (c <= w * 1.4 + 1) toMine(e) || toWood(e); else toWood(e) || toMine(e); }
  if (wk.length > 4 && S.t % 200 === 0) { if (P.w < 60 && P.c > 350) { const e = wk.find(e => e.o.m !== undefined && !e.carry && !e.hid); if (e) toWood(e); } else if (P.c < 60 && P.w > 350) { const e = wk.find(e => e.o.a === 'harv' && e.o.x !== undefined && !e.carry); if (e) toMine(e); } }
  const hand = () => wk.find(e => e.o.a === 'idle') || wk.find(e => e.o.a === 'harv' && !e.carry && !e.hid), un = bl.find(b => b.pr < 1 && !wk.some(e => e.o.a === 'build' && e.o.t === b.id)); if (un) { const e = hand(); if (e) order(e, { a: 'build', t: un.id }); }
  const hurtB = bl.find(b => b.pr >= 1 && b.hp < maxHp(b) * .7 && S.t - (b.hit || 0) > 80); if (hurtB && P.fac === 'lauze' && !wk.some(e => e.o.a === 'build')) { const e = hand(); if (e) order(e, { a: 'build', t: hurtB.id }); }
  if (!hq) { if (!n('hq') && P.c >= 400 && P.w >= 300 && wk.length) { const q = aiSpot(p, 'hq'); if (q) place(p, 'hq', q[0], q[1], wk.slice(0, 3)); } }
  else if (wk.length + hq.q.length < (passive ? 5 : L.wk) && hq.q.length < 1) train(hq, 'worker');
  if (passive && army.length >= 7) return;
  // bâtir
  const busy = bl.filter(b => b.pr < 1).length; let want = null;
  if (P.cap < 70 && P.pop + 3 + n('camp') * 2 >= P.cap && !bl.some(b => b.ty === 'house' && b.pr < 1)) want = 'house';
  else if (!n('camp')) want = 'camp'; else if (!n('mill')) want = 'mill'; else if (!passive) { if (!n('forge') && sec > 120) want = 'forge'; else if (n('tower') < 1 + A.lvl && sec > 200) want = 'tower'; else if (n('camp') < 2 && A.lvl && sec > 260) want = 'camp'; else if (!n('yard') && sec > 330) want = 'yard'; else if (A.lvl === 2 && n('camp') < 3 && P.c > 500) want = 'camp'; }
  if (want && busy < 2 && !why(p, want)) { const q = aiSpot(p, want), e = hand(); if (q && e) place(p, want, q[0], q[1], want === 'house' || want === 'tower' ? [e] : [e, ...wk.filter(t => t !== e && t.o.a === 'harv' && !t.carry && !t.hid).slice(0, 1)]); }
  const saving = A.ext && army.length > 6 && P.c < 450 || want && want !== 'house' && army.length > 4 && why(p, want).startsWith('Pas');
  // le filon s'épuise : fonder une seconde base près du suivant
  if (!passive && hq && S.t % 100 === 0 && n('hq') < 3 && !S.ents.some(m => m.k === 'm' && m.amt > 1500 && hqs.some(h => dist(h, m) < 9))) { A.ext = 1; const m = nearest(S.ents.filter(m => m.k === 'm' && m.amt > 2500 && reach({ x: hq.tx - 1, y: hq.ty_ - 1 }, rectOf(m))), hq); if (m && !why(p, 'hq')) { let b = null, bd = 1e9; for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (canPlace('hq', m.tx + x, m.ty_ + y, p)) { const d = Math.hypot(x - .5, y - .5) + Math.hypot(m.tx + x - hq.x, m.ty_ + y - hq.y) * .2; if (d < bd) { bd = d; b = [m.tx + x, m.ty_ + y]; } } if (b && place(p, 'hq', b[0], b[1], wk.slice(0, 3))) A.ext = 0; } }
  // former
  if (!saving && army.length < L.max) for (const b of bl) if (b.pr >= 1 && b.q.length < 1) {
    if (b.ty === 'camp') { const r = rnd(), ty = has(p, 'forge') && r < .3 ? 'rider' : has(p, 'mill') && r < .64 ? 'bow' : 'spear'; if (train(b, ty)) train(b, 'spear'); }
    if (b.ty === 'yard') { const s = army.filter(e => e.ty === 'siege').length, h = army.filter(e => e.ty === 'healer').length; if (s < 1 + A.lvl) train(b, 'siege'); else if (h < 2) train(b, 'healer'); }
    if (b.ty === 'forge' && army.length > 5) { if (research(b, 'atk')) research(b, 'arm'); } if (b.ty === 'mill' && army.length > 8) research(b, 'rng');
  }
  if (passive || !hq && !army.length) return;
  // regrouper, puis attaquer
  const home = hq || bl[0] || army[0]; if (!home) return; const cx = S.w / 2 - home.x, cy = S.h / 2 - home.y, l = Math.hypot(cx, cy) || 1, gx = home.x + cx / l * 6, gy = home.y + cy / l * 6;
  for (const b of bl) if (b.ty === 'camp' || b.ty === 'yard') b.rally = { x: gx, y: gy };
  const near = army.filter(e => Math.hypot(e.x - home.x, e.y - home.y) < 15), size = Math.min(L.max * .8, A.size + A.n * L.grow);
  if (sec > A.next && near.length >= size) { A.n++; A.next = sec + 70; const t = aiTarget(p, home); if (t) for (const e of near) { e.raid = 1; order(e, { a: 'amove', x: t.x, y: t.y }); } }
  for (const e of army) if (e.raid && e.o.a === 'idle' && !e.tg) { const t = aiTarget(p, e); if (t) order(e, { a: 'amove', x: t.x + rnd() * 2 - 1, y: t.y + rnd() * 2 - 1 }); }
}
