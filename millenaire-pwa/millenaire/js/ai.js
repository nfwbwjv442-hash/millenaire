'use strict';
// ============================================================================
//  Recherche de chemin, automatisations et intelligence artificielle
// ============================================================================

// --- A* --------------------------------------------------------------------
class MinHeap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

// Retourne la liste des cases (sans la case de départ) ou null.
// opts.attack : la case d'arrivée peut contenir un ennemi ; opts.known : se limiter aux cases connues
// opts.unknown : (joueur) traverser les cases inconnues, supposées praticables ;
// opts.closest : si le but est inaccessible, chemin vers la case atteignable la plus proche du but
function findPath(u, goal, opts = {}) {
  if (u.tile === goal) return [];
  const def = UNIT[u.type], ci = u.owner, civ = G.civs[ci];
  const maxNodes = opts.maxNodes || 4000;
  const known = civ.known;
  const N = MAP.N;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const heap = new MinHeap();
  gScore[u.tile] = 0; heap.push(MAP.dist(u.tile, goal) * 2, u.tile);
  let expanded = 0, bestNode = u.tile, bestD = MAP.dist(u.tile, goal), bestG = 0;
  const mvMax = Math.max(1, def.mv * 3);
  while (heap.size) {
    const [, cur] = heap.pop();
    if (cur === goal) break;
    if (++expanded > maxNodes) break;
    const dc = MAP.dist(cur, goal);
    if (dc < bestD || (dc === bestD && gScore[cur] < bestG)) { bestD = dc; bestNode = cur; bestG = gScore[cur]; }
    for (let d = 0; d < 8; d++) {
      const n = MAP.nb[cur * 8 + d]; if (n < 0) continue;
      if (civ.human && !known[n]) {
        if (opts.unknown) {
          // case inconnue : on la suppose praticable (l'unité s'arrêtera devant l'obstacle une fois découvert)
          const g = gScore[cur] + 3;
          if (g < gScore[n]) { gScore[n] = g; came[n] = cur; heap.push(g + MAP.dist(n, goal) * 1.5, n); }
          continue;
        }
        if (n !== goal) continue;
      }
      const t = G.tiles[n];
      const city = cityAt(n);
      // terrain compatible
      if (def.sea) {
        if (t.t !== 'ocean' && !(city && city.owner === ci)) continue;
        if (def.flags.has('coast') && t.t === 'ocean' && !MAP.neighbors(n).some(j => G.tiles[j].t !== 'ocean')) continue;
      } else if (t.t === 'ocean') continue;
      // occupants
      if (n !== goal || !opts.attack) {
        if (city && city.owner !== ci) continue;
        const occ = G._ugrid[n];
        if (occ && occ.length && G.units[occ[0]] && G.units[occ[0]].owner !== ci) continue;
        if (!def.sea && def.mil && !civ.barbarian) { const ow = G._owner[n]; if (ow >= 0 && ow !== ci && civ.rel[ow] === 'peace' && !G.civs[ow].barbarian) continue; }
      }
      let c = moveCost(u, cur, n);
      c = Math.min(c, mvMax); // une unité peut toujours avancer d'une case par tour
      if (opts.avoidDanger && n !== goal && dangerAt(ci, n)) c += 6;
      const g = gScore[cur] + c;
      if (g < gScore[n]) { gScore[n] = g; came[n] = cur; heap.push(g + MAP.dist(n, goal) * 1.5, n); }
    }
  }
  let end = goal;
  if (came[goal] < 0) {
    if (!opts.closest || bestNode === u.tile) return null;
    end = bestNode;
  }
  const path = []; let k = end;
  while (k !== u.tile) { path.push(k); k = came[k]; if (path.length > 500) return null; }
  return path.reverse();
}
function dangerAt(ci, tile) {
  for (const n of MAP.neighbors(tile)) for (const x of unitsAt(n)) if (x.owner !== ci && atWar(ci, x.owner) && UNIT[x.type].a > 0) return true;
  return false;
}

// Suit un chemin (async pour permettre les animations). Retourne 'arrived' | 'blocked' | 'nomoves' | 'attacked'
async function followPath(u, path, opts = {}) {
  for (let k = 0; k < path.length; k++) {
    if (!G.units[u.id]) return 'dead';
    if (u.mv <= 0) return 'nomoves';
    const nt = path[k];
    const en = enemyAt(u.owner, nt);
    if (en && !opts.allowAttack) return 'blocked';
    const r = stepUnit(u, nt);
    if (r === 'moved' || r === 'captured') { await animWait(); continue; }
    if (r === 'attack') { await animWait(); return 'attacked'; }
    return r === 'nomoves' ? 'nomoves' : 'blocked';
  }
  return 'arrived';
}
// hook d'animation (redéfini par le rendu)
let animWait = async () => {};

// --- Exploration automatique -------------------------------------------------
function exploreTarget(u) {
  const civ = G.civs[u.owner], def = UNIT[u.type];
  // BFS jusqu'à une case connue adjacente à de l'inconnu
  const seen = new Uint8Array(MAP.N); const q = [u.tile]; seen[u.tile] = 1;
  let head = 0, best = -1, bestScore = -1;
  while (head < q.length && head < 2500) {
    const cur = q[head++];
    let unknown = 0;
    for (const n of MAP.inRadius(cur, 1)) if (!civ.known[n]) unknown++;
    if (unknown > 0 && cur !== u.tile && !dangerAt(u.owner, cur)) {
      const sc = unknown * 3 - MAP.dist(u.tile, cur) + (G.tiles[cur].hut ? 30 : 0);
      if (sc > bestScore) { bestScore = sc; best = cur; }
      if (head > 300 && best >= 0) break;
    }
    for (const n of MAP.neighbors(cur)) {
      if (seen[n] || !civ.known[n]) continue;
      const t = G.tiles[n];
      if (def.sea ? t.t !== 'ocean' : t.t === 'ocean') continue;
      if (def.flags.has('coast') && !MAP.neighbors(n).some(j => G.tiles[j].t !== 'ocean')) continue;
      if (unitsAt(n).some(x => x.owner !== u.owner) || (cityAt(n) && cityAt(n).owner !== u.owner)) continue;
      seen[n] = 1; q.push(n);
    }
  }
  return best;
}
async function autoExplore(u) {
  for (let guard = 0; guard < 6 && u.mv > 0 && G.units[u.id]; guard++) {
    const tgt = exploreTarget(u);
    if (tgt < 0) return false;
    const p = findPath(u, tgt, { maxNodes: 1500, avoidDanger: true });
    if (!p || !p.length) return false;
    // ne pas s'arrêter au contact d'un ennemi
    let steps = p.slice(0, 4);
    const stop = steps.findIndex(n => dangerAt(u.owner, n) && n !== tgt);
    if (stop === 0) return true;
    if (stop > 0) steps = steps.slice(0, stop);
    const r = await followPath(u, steps);
    if (r === 'blocked' || r === 'dead') return true;
  }
  return true;
}

// --- Travaux automatiques -------------------------------------------------
function workValue(ci, tile, kind) {
  const t = G.tiles[tile];
  let v = 0;
  const worked = Object.values(G.cities).some(c => c.owner === ci && c.worked.includes(tile));
  const nearCity = Object.values(G.cities).some(c => c.owner === ci && MAP.dist(c.tile, tile) <= 2);
  if (!nearCity) return kind === 'road' ? 0 : -1;
  if (kind === 'irr') v = (t.t === 'grass' || t.t === 'plains') ? 10 : t.t === 'hills' ? 6 : t.t === 'desert' ? (t.river ? 6 : 3) : 3;
  if (kind === 'mine') v = t.t === 'hills' ? (t.irr ? 2 : 8) : t.t === 'mount' ? 3 : t.t === 'desert' ? 2 : 0;
  if (kind === 'road') v = TERRAIN[t.t].road && worked ? 5 : Object.values(G.cities).some(c => c.owner === ci && MAP.dist(c.tile, tile) === 1) ? 2 : 0;
  if (kind === 'mine' && tileResource(tile) && G._owner[tile] === ci) v += 12; // ressource stratégique
  if (kind === 'rail') v = worked ? 6 : Object.values(G.cities).some(c => c.owner === ci && MAP.dist(c.tile, tile) <= 2) ? 2 : 0;
  if (kind === 'clear') v = t.t === 'swamp' ? 3 : t.t === 'jungle' ? 3 : 0;
  if (kind === 'farm') v = (t.t === 'grass' || t.t === 'plains') ? 9 : t.t === 'hills' ? 5 : 3;
  if (GOVS[G.civs[ci].gov].penalty && kind === 'irr' && t.t === 'grass' && t.sp < 0) v -= 3;
  if (worked) v *= 2;
  return v;
}
function bestWorkNear(u) {
  const ci = u.owner;
  let best = null, bs = 0;
  for (const tile of MAP.inRadius(u.tile, 6)) {
    const t = G.tiles[tile];
    if (t.t === 'ocean') continue;
    if (unitsAt(tile).some(x => x.owner !== ci)) continue;
    if (G._owner[tile] !== ci) continue;
    if (unitsAt(tile).some(x => x !== u && x.owner === ci && x.work)) continue;
    const fake = { ...u, tile };
    for (const k of workOptions(fake)) {
      const v = workValue(ci, tile, k) / workTime(k, t.t, t, ci, tile) * 10 - MAP.dist(u.tile, tile) * 0.6;
      if (v > bs) { bs = v; best = { tile, kind: k }; }
    }
  }
  return best;
}
async function autoWork(u) {
  if (u.work) return true;
  const b = bestWorkNear(u);
  if (!b) return false;
  if (b.tile === u.tile) { startWork(u, b.kind); return true; }
  const p = findPath(u, b.tile, { maxNodes: 1200 });
  if (!p) return false;
  await followPath(u, p);
  if (u.tile === b.tile && G.units[u.id] && workOptions(u).includes(b.kind)) startWork(u, b.kind);
  return true;
}

// --- Exécution des ordres (aller à, auto) — aussi pour le joueur ------------
async function executeOrders(u) {
  if (!u.order || u.mv <= 0) return;
  const o = u.order;
  if (o.type === 'goto') {
    if (u.tile === o.target) { u.order = null; return; }
    const human = G.civs[u.owner].human;
    if (!human) {
      const p = findPath(u, o.target, { attack: false });
      if (!p) { u.order = null; EV.emit('orderFailed', u); return; }
      const r = await followPath(u, p);
      if (u.tile === o.target || r === 'blocked') { u.order = null; }
      return;
    }
    // joueur : on avance case par case en recalculant le chemin à mesure que la carte se découvre,
    // et on ne s'arrête que devant un obstacle (mer, frontière, ennemi…)
    let guard = 0;
    while (G.units[u.id] && u.mv > 0 && u.tile !== o.target && guard++ < 200) {
      const p = findPath(u, o.target, { attack: false, unknown: true, closest: true, maxNodes: 6000 });
      if (!p || !p.length) { u.order = null; EV.emit('orderFailed', u, 'obstacle'); return; }
      const r = await followPath(u, p.slice(0, 1));
      if (r === 'blocked' || r === 'peace' || r === 'dead') { if (G.units[u.id]) { u.order = null; EV.emit('orderFailed', u, 'obstacle'); } return; }
      if (r === 'nomoves') break;
    }
    if (G.units[u.id] && u.tile === o.target) u.order = null;
  } else if (o.type === 'explore') {
    const ok = await autoExplore(u);
    if (!ok) {
      u.order = null;
      // exploration terminée : l'unité rentre d'elle-même à la ville la plus proche
      const home = nearestOwnCity(u.owner, u.tile);
      if (home && home.tile !== u.tile && findPath(u, home.tile)) { u.order = { type: 'goto', target: home.tile }; await executeOrders(u); }
      EV.emit('exploreDone', u, home);
    }
  } else if (o.type === 'autowork') {
    const ok = await autoWork(u);
    if (!ok) { /* rien à faire pour l'instant */ }
  }
}

// ============================================================================
//  IA
// ============================================================================
const AI_SITE_CACHE = {};
const AI_CITY_GAP = 4; // distance minimale entre une nouvelle ville de l'IA et toute autre ville
// Nombre de villes au-delà duquel le régime rend des citoyens mécontents (cf. cityStats)
const AI_HAPPY_CITIES = { anarchy: 6, despotism: 8, monarchy: 10, republic: 14, democracy: 16 };
function findCitySite(u) {
  const ci = u.owner;
  let best = -1, bs = 0;
  const cities = Object.values(G.cities);
  for (const tile of MAP.inRadius(u.tile, 9)) {
    const t = G.tiles[tile];
    if (t.t === 'ocean' || t.t === 'glacier' || t.t === 'mount') continue;
    // une ville exploite un rayon de 2 : à moins de 4 cases, deux villes se volent leurs terres
    if (cities.some(c => MAP.dist(c.tile, tile) < AI_CITY_GAP)) continue;
    const ow = G._owner[tile]; if (ow >= 0 && ow !== ci) continue;
    if (unitsAt(tile).some(x => x.owner !== ci)) continue;
    // ne pas viser une case déjà visée par un autre colon
    if (civUnits(ci).some(o => o !== u && o.order && o.order.type === 'settle' && MAP.dist(o.order.target, tile) < AI_CITY_GAP)) continue;
    let v = siteValue(G.tiles, tile, true);
    const own = cities.filter(c => c.owner === ci);
    const dmin = own.length ? Math.min(...own.map(c => MAP.dist(c.tile, tile))) : 4;
    if (dmin === 4) v += 6; else if (dmin === 5) v += 4; else if (dmin > 6) v -= (dmin - 6) * 6;
    v -= MAP.dist(u.tile, tile) * 3;
    if (dangerAt(ci, tile)) v -= 30;
    if (v > bs) { bs = v; best = tile; }
  }
  return best;
}

function cityDefenders(c) { return unitsAt(c.tile).filter(u => u.owner === c.owner && UNIT[u.type].mil && !UNIT[u.type].sea && UNIT[u.type].d >= 1); }
function atWarWithAnyone(ci) { return G.civs.some(o => o.alive && o.idx !== ci && !o.barbarian && G.civs[ci].rel[o.idx] === 'war'); }
function militaryPower(ci) {
  let p = 0;
  for (const u of civUnits(ci)) { const d = UNIT[u.type]; if (d.mil) p += (d.a + d.d) * (d.hp / 10) * (u.vet ? 1.3 : 1); }
  return p + civCities(ci).length * 3;
}
function threatNear(c, r = 4) {
  let t = 0;
  for (const tile of MAP.inRadius(c.tile, r)) for (const x of unitsAt(tile)) if (x.owner !== c.owner && atWar(x.owner, c.owner) && UNIT[x.type].a > 0) t += UNIT[x.type].a;
  return t;
}

function aiChooseProduction(c) {
  const ci = c.owner, civ = G.civs[ci];
  const st = cityStats(c);
  const defs = cityDefenders(c).length;
  const war = atWarWithAnyone(ci);
  const threat = threatNear(c);
  const ncity = civCities(ci).length;
  const units = civUnits(ci);
  if (civ.barbarian) return { kind: 'unit', id: bestUnitFor(ci, 'att', c) };
  const wantDef = 1 + (G.turn > 40 ? 1 : 0) + (threat > 0 ? 1 : 0) + (war && ncity > 3 ? 0 : 0);
  if (defs < wantDef) return { kind: 'unit', id: bestUnitFor(ci, 'def', c) };
  const settlers = units.filter(u => UNIT[u.type].flags.has('settle')).length + civCities(ci).filter(x => x !== c && x.prod && x.prod.id === 'settlers').length;
  // plafond : taille de la carte, et pas plus de 2 villes au-delà du seuil de bonheur du régime
  const maxCities = Math.min({ petite: 10, normale: 14, grande: 20 }[G.opts.size] || 14, (AI_HAPPY_CITIES[civ.gov] || 8) + 2);
  if (c.size >= 2 && st.foodSurplus >= 1 && settlers < Math.max(1, Math.ceil(ncity / 3)) && ncity < maxCities && hasExpansionRoom(ci) && !(threat > 0))
    return { kind: 'unit', id: 'settlers' };
  const workers = units.filter(u => u.type === 'workers').length + civCities(ci).filter(x => x !== c && x.prod && x.prod.id === 'workers').length;
  if (workers < Math.ceil(ncity * 0.7) && c.size >= 2) return { kind: 'unit', id: 'workers' };
  // guerre : unités offensives
  const attackers = units.filter(u => UNIT[u.type].mil && UNIT[u.type].a > UNIT[u.type].d && !UNIT[u.type].sea).length;
  if (war && attackers < ncity * (1 + civ.aggression) && rand() < 0.55 + civ.aggression * 0.3) {
    const siege = units.filter(u => UNIT[u.type].flags.has('siege')).length;
    const sid = UNITS.filter(d => d.flags.has('siege') && canBuildUnit(ci, d.id, c)).map(d => d.id).pop();
    if (sid && siege < attackers / 3 && rand() < 0.5) return { kind: 'unit', id: sid };
    return { kind: 'unit', id: bestUnitFor(ci, 'att', c) };
  }
  // bâtiments
  const can = id => canBuildBuilding(c, id);
  const coastalWater = c.worked.filter(t => G.tiles[t].t === 'ocean').length;
  const prio = [];
  if (st.unhappy > 0 || c.size >= 4) prio.push(['temple', 9]);
  if (war && threat > 0) prio.push(['walls', 10]);
  if (c.size >= 3) prio.push(['library', 6]);
  if (c.size >= 3) prio.push(['market', 6]);
  if (c.size >= 6 || st.unhappy > 1) prio.push(['colosseum', st.unhappy > 1 ? 8 : 3]);
  if (c.size >= 7) prio.push(['aqueduct', 9]);
  if (c.size >= 14) prio.push(['sewer', 8]);
  if (coastalWater >= 3) prio.push(['harbour', 7]);
  if (st.corruption >= 3) prio.push(['courthouse', 6]);
  prio.push(['granary', 3]);
  if (c.size >= 5) prio.push(['university', 5]);
  if (c.size >= 5) prio.push(['bank', 4]);
  if (c.size >= 6) prio.push(['factory', 6]);
  if (c.size >= 8) prio.push(['powerplant', 4]);
  if (c.size >= 8) prio.push(['cathedral', st.unhappy > 0 ? 7 : 2]);
  if (c.size >= 6) prio.push(['stock', 3]);
  if (c.size >= 6) prio.push(['researchlab', 5]);
  if (war && G.turn > 60) prio.push(['barracks', 2]);
  // merveilles : la ville la plus productive
  const best = civCities(ci).sort((a, b) => cityStats(b).shields - cityStats(a).shields)[0];
  if (best === c && st.shields >= 4) {
    const building = new Set(civCities(ci).map(x => x.prod && x.prod.id));
    const ws = WONDERS.filter(w => can(w.id) && !building.has(w.id));
    if (ws.length) prio.push([ws[0].id === 'apollo' ? 'apollo' : pick(ws).id, ws.some(w => w.id === 'apollo') ? 20 : 5 + civ.aggression * -2 + rand() * 3]);
  }
  const options = prio.filter(([id]) => can(id));
  options.sort((a, b) => b[1] - a[1]);
  if (options.length && options[0][1] > 0) return { kind: 'build', id: options[0][0] };
  // navires d'exploration si côtier et jamais construit
  if (isCoastal(c.tile) && !units.some(u => UNIT[u.type].sea) && canBuildUnit(ci, 'trireme', c) && rand() < 0.3) return { kind: 'unit', id: 'trireme' };
  return { kind: 'unit', id: rand() < 0.5 ? bestUnitFor(ci, 'att', c) : bestUnitFor(ci, 'def', c) };
}
function hasExpansionRoom(ci) {
  const key = ci + ':' + G.turn;
  if (AI_SITE_CACHE[ci] && AI_SITE_CACHE[ci].key === key) return AI_SITE_CACHE[ci].v;
  // existe-t-il un bon site atteignable près de nos villes ?
  let v = false;
  const cities = Object.values(G.cities);
  outer: for (const c of civCities(ci)) {
    for (const tile of MAP.inRadius(c.tile, 7)) {
      const t = G.tiles[tile];
      if (t.t === 'ocean' || t.t === 'glacier' || t.t === 'mount') continue;
      if (cities.some(x => MAP.dist(x.tile, tile) < 3)) continue;
      const ow = G._owner[tile]; if (ow >= 0 && ow !== ci) continue;
      if (siteValue(G.tiles, tile) > 60) { v = true; break outer; }
    }
  }
  AI_SITE_CACHE[ci] = { key, v };
  return v;
}

const TECH_PREF = {
  bronze: 3, alphabet: 3, pottery: 2, burial: 3, masonry: 2, warcode: 2, horse: 2, monarchy: 6, writing: 4, currency: 4,
  codelaws: 3, literacy: 3, republic: 4, philosophy: 4, trade: 4, construction: 3, math: 2, mysticism: 3, iron: 2,
  feudalism: 3, monotheism: 4, banking: 3, university: 5, gunpowder: 6, sanitation: 4, democracy: 3, invention: 4,
  railroad: 4, industrialization: 5, electricity: 4, conscription: 5, computers: 5, spaceflight: 8, rocketry: 6,
};
function aiPickTech(ci) {
  const civ = G.civs[ci];
  const opts = researchable(ci);
  if (!opts.length) return null;
  let best = null, bs = -1;
  for (const t of opts) {
    let s = (TECH_PREF[t.id] || 2) + rand() * 2.5;
    if (atWarWithAnyone(ci) && UNITS.some(u => u.tech === t.id && u.mil)) s += 2 + civ.aggression * 3;
    if (WONDERS.some(w => w.tech === t.id && !G.wonders[w.id])) s += 1;
    s -= t.era * 0.4;
    if (s > bs) { bs = s; best = t.id; }
  }
  return best;
}
function aiConsiderGov(ci) {
  const civ = G.civs[ci];
  if (civ.anarchy > 0) return;
  const has = t => civ.techs.includes(t);
  let target = civ.gov;
  if (civ.aggression > 0.6) { if (has('monarchy')) target = 'monarchy'; if (has('republic') && civ.aggression < 0.7) target = 'republic'; }
  else { if (has('monarchy')) target = 'monarchy'; if (has('republic')) target = 'republic'; if (has('democracy') && civ.aggression < 0.45) target = 'democracy'; }
  if (target !== civ.gov) startRevolution(ci, target);
}
function aiRates(ci) {
  const civ = G.civs[ci];
  const max = GOVS[civ.anarchy > 0 ? 'despotism' : civ.gov].maxRate;
  const cities = civCities(ci);
  let income = 0; for (const c of cities) { const s = cityStats(c); income += s.tax - s.upkeep; }
  const disorder = cities.filter(c => cityStats(c).disorder).length;
  civ.lux = disorder > cities.length / 3 ? 20 : 0;
  if (income < 0 && civ.gold < 80) { civ.tax = Math.min(max, civ.tax + 10); }
  else if (civ.gold > 200 + cities.length * 20) civ.tax = Math.max(10, civ.tax - 10);
  civ.sci = 100 - civ.tax - civ.lux;
  normalizeRates(civ);
  // dépenser le trésor excédentaire : achever ce qui est déjà bien avancé
  const reserve = 60 + cities.length * 15;
  if (civ.gold > reserve) {
    const opts = cities.filter(c => c.prod && c.shields > 0).map(c => ({ c, cost: buyCost(c) })).filter(o => o.cost > 0 && o.cost < civ.gold - reserve)
      .sort((a, b) => a.cost - b.cost);
    for (const o of opts.slice(0, 2)) { if (o.cost < civ.gold - reserve) { civ.gold -= o.cost; o.c.shields = prodCost(o.c.prod); } }
  }
  // amélioration des unités obsolètes stationnées en ville
  for (const u of civUnits(ci)) {
    if (!canUpgrade(u)) continue;
    const cost = upgradeCost(u); if (civ.gold - cost >= reserve) upgradeUnit(u);
  }
  // achat de défense en cas de menace
  for (const c of cities) {
    if (threatNear(c, 3) > 0 && cityDefenders(c).length < 2 && c.prod && c.prod.kind === 'unit' && UNIT[c.prod.id].d >= 2) {
      const cost = buyCost(c); if (cost && cost < civ.gold * 0.6) { civ.gold -= cost; c.shields = prodCost(c.prod); }
    }
  }
}

// --- Tour d'une IA -----------------------------------------------------------
async function aiTurn(ci) {
  const civ = G.civs[ci];
  if (!civ.barbarian) {
    aiRates(ci);
    if (!civ.researching) civ.researching = aiPickTech(ci);
    for (const c of civCities(ci)) {
      if (!c.prod || (c.prod.kind === 'build' && !canBuildBuilding(c, c.prod.id))) c.prod = aiChooseProduction(c);
      if (c.prod.kind === 'unit' && !canBuildUnit(ci, c.prod.id, c)) c.prod = aiChooseProduction(c);
      // réévaluer si menace soudaine
      if (threatNear(c, 3) > 0 && cityDefenders(c).length === 0 && c.prod.kind !== 'unit') changeProduction(c, { kind: 'unit', id: bestUnitFor(ci, 'def', c) });
    }
  }
  const list = civUnits(ci).sort((a, b) => (UNIT[a.type].mil ? 1 : 0) - (UNIT[b.type].mil ? 1 : 0));
  let k = 0;
  for (const u of list) {
    if (!G.units[u.id] || u.mv <= 0) continue;
    try { await aiUnit(u); } catch (e) { console.error('aiUnit', e); }
    if (++k % 12 === 0) await new Promise(r => setTimeout(r, 0));
  }
}

async function aiUnit(u) {
  const def = UNIT[u.type], ci = u.owner, civ = G.civs[ci];
  if (u.carriedBy && !def.sea) { // débarquer si possible
    const land = MAP.neighbors(u.tile).find(n => isLand(n) && canEnter(u, n));
    if (land !== undefined) stepUnit(u, land);
    return;
  }
  if (def.flags.has('settle')) return aiSettler(u);
  if (def.flags.has('work')) { await autoWork(u); return; }
  if (def.sea) return aiShip(u);
  if (def.flags.has('explore')) { await autoExplore(u); return; }
  return aiMilitary(u);
}

async function aiSettler(u) {
  const ci = u.owner;
  const ncities = civCities(ci).length;
  // première ville : sur place
  if (ncities === 0 && canFoundCity(u)) {
    const here = siteValue(G.tiles, u.tile);
    if (here > 40 || G.turn > 2) { foundCity(u); return; }
  }
  if (!u.order || u.order.type !== 'settle' || G.turn - (u.order.since || 0) > 15) {
    const site = findCitySite(u);
    if (site < 0) { u.order = null; await autoWork(u); return; }
    u.order = { type: 'settle', target: site, since: G.turn };
  }
  const tgt = u.order.target;
  if (u.tile === tgt) {
    if (canFoundCity(u) && !Object.values(G.cities).some(c => MAP.dist(c.tile, tgt) < AI_CITY_GAP)) { foundCity(u); return; }
    u.order = null; return;
  }
  const p = findPath(u, tgt, { avoidDanger: true, maxNodes: 2500 });
  if (!p) { u.order = null; return; }
  await followPath(u, p);
  if (G.units[u.id] && u.tile === tgt && canFoundCity(u) && !Object.values(G.cities).some(c => MAP.dist(c.tile, tgt) < AI_CITY_GAP)) foundCity(u);
}

function nearestOwnCity(ci, tile) {
  let best = null, bd = 1e9;
  for (const c of civCities(ci)) { const d = MAP.dist(c.tile, tile); if (d < bd) { bd = d; best = c; } }
  return best;
}

async function aiMilitary(u) {
  const def = UNIT[u.type], ci = u.owner, civ = G.civs[ci];
  const here = cityAt(u.tile);
  // barbares peu agressifs : ils campent et ne font que se défendre
  if (civ.barbarian && barbLevel().passive) { u.fort = 1; u.mv = 0; return; }
  // 1) garnison : rester si la ville manque de défenseurs
  if (here && here.owner === ci && !civ.barbarian) {
    const defs = cityDefenders(here).sort((a, b) => UNIT[b.type].d - UNIT[a.type].d);
    const need = 1 + (G.turn > 40 ? 1 : 0) + (threatNear(here) > 0 ? 1 : 0);
    const idx = defs.indexOf(u);
    if (idx >= 0 && idx < need && (def.d >= def.a || defs.length <= need)) {
      // attaque opportuniste d'un ennemi adjacent
      await aiOpportunisticAttack(u, 0.7);
      if (G.units[u.id]) { u.fort = 1; u.mv = 0; }
      return;
    }
  }
  // 2) blessé : rentrer se soigner
  if (u.hp < def.hp * 0.5 && !civ.barbarian) {
    const c = nearestOwnCity(ci, u.tile);
    if (c && c.tile !== u.tile) { const p = findPath(u, c.tile, { maxNodes: 1500 }); if (p) { await followPath(u, p); return; } }
    u.fort = 1; u.mv = 0; return;
  }
  // 3) attaque opportuniste
  if (await aiOpportunisticAttack(u, civ.barbarian ? barbLevel().odds : 0.55 - civ.aggression * 0.15)) return;
  if (!G.units[u.id] || u.mv <= 0) return;
  // 4) ville sans défenseur proche ? y aller
  const undefended = civCities(ci).find(c => cityDefenders(c).length === 0 && MAP.dist(c.tile, u.tile) <= 8);
  if (undefended && !civ.barbarian) {
    const p = findPath(u, undefended.tile, { maxNodes: 1500 }); if (p) { await followPath(u, p); return; }
  }
  // 5) guerre : marcher vers une cible
  const target = aiWarTarget(u);
  if (target >= 0) {
    const p = findPath(u, target, { attack: true, maxNodes: 3000 });
    if (p && p.length) {
      // s'arrêter à côté de la cible, puis attaquer si les chances sont bonnes
      const approach = p.slice(0, -1);
      const r = await followPath(u, approach);
      if (G.units[u.id] && u.mv > 0 && MAP.dist(u.tile, target) === 1) {
        const en = enemyAt(ci, target);
        if (en && en.units.length === 0 && en.city) stepUnit(u, target);
        else if (en && winChance(u, target) > (civ.barbarian ? barbLevel().siege : 0.45)) { stepUnit(u, target); await animWait(); }
        else { u.fort = 1; }
      }
      return;
    }
  }
  // 6) exploration précoce
  if (!civ.barbarian && G.turn < 80 && def.mv >= 1 && civUnits(ci).filter(x => x.order && x.order.type === 'explore').length < 1 && !here) {
    u.order = { type: 'explore' };
  }
  if (u.order && u.order.type === 'explore') { const ok = await autoExplore(u); if (!ok) u.order = null; return; }
  // 7) rejoindre la ville la plus proche / se fortifier
  if (civ.barbarian) {
    const any = Object.values(G.cities).sort((a, b) => MAP.dist(a.tile, u.tile) - MAP.dist(b.tile, u.tile))[0];
    if (any) { const p = findPath(u, any.tile, { attack: true, maxNodes: 2000 }); if (p) { await followPath(u, p.slice(0, -1)); if (G.units[u.id] && u.mv > 0 && MAP.dist(u.tile, any.tile) === 1) stepUnit(u, any.tile); return; } }
    if (rand() < 0.1) killUnit(u, 'disband');
    return;
  }
  const c = nearestOwnCity(ci, u.tile);
  if (c && c.tile !== u.tile && cityDefenders(c).length < 3) { const p = findPath(u, c.tile, { maxNodes: 1500 }); if (p) { await followPath(u, p); return; } }
  if (!u.fort) u.fort = 1;
  u.mv = 0;
}

async function aiOpportunisticAttack(u, minOdds) {
  const ci = u.owner;
  if (UNIT[u.type].a === 0) return false;
  let best = -1, bp = 0;
  for (const n of MAP.neighbors(u.tile)) {
    const en = enemyAt(ci, n);
    if (!en || !atWar(ci, en.owner)) continue;
    if (!UNIT[u.type].sea && G.tiles[n].t === 'ocean') continue;
    if (en.units.length === 0 && en.city) { stepUnit(u, n); await animWait(); return true; }
    const p = winChance(u, n) + (en.city ? 0.05 : 0) + (en.units.length > 1 && !en.city ? 0.1 : 0);
    if (p > bp) { bp = p; best = n; }
  }
  if (best >= 0 && bp >= minOdds) { stepUnit(u, best); await animWait(); return true; }
  return false;
}

function aiWarTarget(u) {
  const ci = u.owner, civ = G.civs[ci];
  const def = UNIT[u.type];
  if (def.a < 1) return -1;
  let best = -1, bs = -1e9;
  const range = civ.barbarian ? barbLevel().range : 14;
  for (const c of Object.values(G.cities)) {
    if (c.owner === ci || !atWar(ci, c.owner)) continue;
    if (!civ.known[c.tile]) continue;
    const d = MAP.dist(u.tile, c.tile); if (d > range) continue;
    const defs = unitsAt(c.tile).length;
    const s = 40 - d * 2 - defs * 6 + c.size * 2;
    if (s > bs) { bs = s; best = c.tile; }
  }
  // unités ennemies isolées proches
  for (const tile of MAP.inRadius(u.tile, 4)) {
    const en = enemyAt(ci, tile); if (!en || en.city || !atWar(ci, en.owner)) continue;
    if (G.tiles[tile].t === 'ocean') continue;
    const s = 30 - MAP.dist(u.tile, tile) * 3 + winChance(u, tile) * 20;
    if (s > bs) { bs = s; best = tile; }
  }
  return best;
}

async function aiShip(u) {
  const def = UNIT[u.type], ci = u.owner;
  // attaquer des navires ennemis adjacents
  if (def.a > 0 && await aiOpportunisticAttack(u, 0.6)) return;
  if (!G.units[u.id]) return;
  if (def.flags.has('coast') || def.carry) {
    const ok = await autoExplore(u);
    if (!ok) { const c = nearestOwnCity(ci, u.tile); if (c && c.tile !== u.tile) { const p = findPath(u, c.tile); if (p) await followPath(u, p); } else u.mv = 0; }
    return;
  }
  const ok = await autoExplore(u);
  if (!ok) u.mv = 0;
}

// --- Diplomatie IA --------------------------------------------------------
function aiDiplomacy() {
  const majors = G.civs.filter(c => c.alive && !c.barbarian);
  for (const a of majors) {
    if (a.human) continue;
    for (const b of majors) {
      if (a === b || !a.contact[b.idx]) continue;
      const rel = a.rel[b.idx];
      const pa = militaryPower(a.idx), pb = militaryPower(b.idx);
      const ratio = pa / Math.max(1, pb);
      const since = (rel === 'war' ? (a.warSince || {})[b.idx] : (a.peaceSince || {})[b.idx]) || a.contact[b.idx];
      const dur = G.turn - since;
      const last = a.lastTalk[b.idx] || 0;
      if (G.turn - last < 6) continue;
      // attitude dérive lentement vers 0
      a.attitude[b.idx] = Math.round((a.attitude[b.idx] || 0) * 0.97);
      // frontières communes = friction
      const border = civCities(a.idx).some(c => civCities(b.idx).some(d => MAP.dist(c.tile, d.tile) <= 7));
      if (rel === 'peace' && dur > 15 && G.turn > 25) {
        const want = a.aggression * (border ? 1.4 : 0.6) * (ratio > 1.3 ? 1.4 : ratio < 0.9 ? 0.3 : 0.8) - (a.attitude[b.idx] || 0) / 100;
        if (rand() < want * 0.08) {
          a.lastTalk[b.idx] = G.turn;
          if (b.human && rand() < 0.5 && b.gold >= 30) {
            const amount = Math.min(Math.floor(b.gold / 2), 50 + 25 * randInt(4));
            EV.emit('aiDemand', a.idx, b.idx, amount);
          } else {
            setRelation(a.idx, b.idx, 'war', 'declare');
          }
          continue;
        }
      }
      if (rel === 'war' && dur > 8) {
        const want = (ratio < 0.8 ? 0.5 : 0.1) + (dur > 25 ? 0.2 : 0) + (1 - a.aggression) * 0.2;
        if (rand() < want * 0.25) {
          a.lastTalk[b.idx] = G.turn;
          if (b.human) EV.emit('aiOffer', a.idx, b.idx, 'peace');
          else if (!b.human) { const pb2 = militaryPower(b.idx) / Math.max(1, pa); if (pb2 < 1.4 || rand() < 0.4) setRelation(a.idx, b.idx, 'peace', 'treaty'); }
        }
      }
      // échanges technologiques entre IA en paix
      if (rel === 'peace' && !b.human && rand() < 0.05) {
        const give = a.techs.filter(t => !b.techs.includes(t) && TECH[t].req.every(r => b.techs.includes(r)));
        const get = b.techs.filter(t => !a.techs.includes(t) && TECH[t].req.every(r => a.techs.includes(r)));
        if (give.length && get.length) { grantTech(b.idx, pick(give), 'échange'); grantTech(a.idx, pick(get), 'échange'); a.lastTalk[b.idx] = G.turn; }
      }
    }
  }
}
// Réponse de l'IA à une proposition du joueur
function aiEvaluate(ai, human, kind) {
  const a = G.civs[ai];
  const pa = militaryPower(ai), ph = militaryPower(human);
  const att = a.attitude[human] || 0;
  if (kind === 'peace') {
    const since = (a.warSince || {})[human] || 0;
    if (G.turn - since < 4) return false;
    const p = 0.25 + (pa < ph ? 0.35 : -0.1) + att / 200 - a.aggression * 0.3;
    return rand() < p;
  }
  if (kind === 'exchange') return att > -20 && rand() < 0.6 + att / 200;
  return false;
}
