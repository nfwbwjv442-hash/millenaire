'use strict';
// ============================================================================
//  Moteur de jeu : état, règles, villes, combat, science, tours
// ============================================================================

let G = null; // état de la partie

const EV = { // bus d'événements simple (UI / audio / rendu s'y abonnent)
  h: {},
  on(n, f) { (this.h[n] = this.h[n] || []).push(f); },
  emit(n, ...a) { (this.h[n] || []).forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); },
};

// ---------------------------------------------------------------------------
// Création de partie
// ---------------------------------------------------------------------------
const MAP_SIZES = {
  petite:  { W: 36, H: 56, rivals: 3 },
  normale: { W: 46, H: 72, rivals: 4 },
  grande:  { W: 60, H: 96, rivals: 6 },
};

function newGame(opts) {
  const seed = opts.seed || ((Math.random() * 1e9) | 0);
  RNG = mulberry32(seed ^ 0x5bd1e995);
  const sz = MAP_SIZES[opts.size] || MAP_SIZES.normale;
  const rivals = clamp(opts.rivals ?? sz.rivals, 1, 7);
  const landPct = opts.land === 'archipel' ? 0.34 : opts.land === 'pangee' ? 0.42 : 0.36;
  let tiles, starts;
  for (let attempt = 0; attempt < 8; attempt++) {
    tiles = generateMap({ W: sz.W, H: sz.H, seed: seed + attempt * 101, landPct, mode: opts.land || 'continents', civs: rivals + 1 });
    // archipels : une île de départ par peuple, préparée par generateMap
    starts = MAP.genStarts && MAP.genStarts.length >= rivals + 1 ? MAP.genStarts.slice(0, rivals + 1) : pickStarts(tiles, rivals + 1, seed + attempt);
    if (starts.length === rivals + 1) break;
  }
  G = {
    v: 1, gid: newGameId(), seed, W: sz.W, H: sz.H, tiles,
    turn: 1, diff: opts.difficulty ?? 2,
    civs: [], units: {}, cities: {}, wonders: {}, nextId: 1,
    log: [], over: null, human: 0, spaceRace: null,
    opts: { size: opts.size, land: opts.land, rivals, length: GAME_LENGTHS[opts.length] ? opts.length : 'normale', barb: clamp(opts.barbarians ?? 2, 0, BARB_LEVELS.length - 1) },
  };
  const playerCiv = CIVS.find(c => c.id === opts.civ) || CIVS[0];
  const others = shuffle(CIVS.filter(c => c !== playerCiv)).slice(0, rivals);
  const list = [playerCiv, ...others];
  list.forEach((def, idx) => G.civs.push(makeCiv(def, idx, idx === 0)));
  G.civs.push(makeCiv(BARBARIAN, list.length, false, true));
  G.barb = list.length;
  initRuntime();
  // unités de départ
  list.forEach((def, idx) => {
    const s = starts[idx];
    const civ = G.civs[idx];
    createUnit(idx, 'settlers', s);
    createUnit(idx, 'workers', s);
    createUnit(idx, 'warriors', s);
    const n = MAP.neighbors(s).filter(j => G.tiles[j].t !== 'ocean');
    createUnit(idx, 'warriors', n.length ? n[0] : s);
    // bonus de départ tiré au sort (aussi pour l'IA) : un second colon, une découverte de l'Antiquité ou une unité spéciale
    const kind = pick(START_BONUS);
    if (kind === 'settlers') { createUnit(idx, 'settlers', s); civ.startBonus = { kind }; }
    else if (kind === 'tech') { const id = pick(START_TECHS); civ.techs.push(id); civ.startBonus = { kind, id }; }
    else { const id = pick(START_UNITS); createUnit(idx, id, s); civ.startBonus = { kind, id }; }
    if (G.diff >= 3 && idx > 0) createUnit(idx, 'settlers', s);
    // dégager les ruines autour du départ
    for (const j of MAP.inRadius(s, 3)) G.tiles[j].hut = 0;
    balanceStart(s);
    civ.startTile = s;
    revealAround(idx, s, 2);
  });
  computeTerritory();
  EV.emit('newgame');
  return G;
}

// Départ équilibré : au plus un tiers de forêt, jungle ou marais autour du départ (rayon 3),
// sinon les cases en trop deviennent prairies ou plaines (une civilisation coincée dans la forêt n'a ni commerce ni science)
function balanceStart(s) {
  const land = MAP.inRadius(s, 3).filter(j => isLand(j) && G.tiles[j].t !== 'glacier');
  const thick = land.filter(j => ['forest', 'jungle', 'swamp'].includes(G.tiles[j].t))
    .sort((a, b) => MAP.dist(s, a) - MAP.dist(s, b) || hash2(a, 17, G.seed) - hash2(b, 17, G.seed));
  let extra = thick.length - Math.floor(land.length / 3);
  for (const j of thick) {
    if (extra <= 0) break;
    const t = G.tiles[j];
    if (t.sp >= 0 && MAP.dist(s, j) > 1) continue; // garder les ressources spéciales un peu plus loin
    t.t = hash2(j, 23, G.seed) < 0.55 ? 'grass' : 'plains'; t.sp = -1;
    extra--;
  }
  if (G.tiles[s].t === 'forest' || G.tiles[s].t === 'jungle' || G.tiles[s].t === 'swamp') { G.tiles[s].t = 'plains'; G.tiles[s].sp = -1; }
}

function makeCiv(def, idx, human, barbarian = false) {
  return {
    idx, id: def.id, name: def.name, adj: def.adj, leader: def.leader, color: def.color, color2: def.color2,
    human, barbarian, alive: true,
    gold: barbarian ? 0 : 30, tax: 40, lux: 0, sci: 60,
    techs: [], researching: null, bulbs: 0,
    gov: 'despotism', anarchy: 0, targetGov: null,
    known: new Uint8Array(G.W * G.H),
    rel: {}, // idx -> 'war' | 'peace'
    contact: {}, attitude: {}, lastTalk: {},
    capital: 0, cityNames: 0,
    aggression: barbarian ? 1 : 0.25 + RNG() * 0.6,
    score: 0, firstCityTurn: 0,
  };
}

// structures non sérialisées
function initRuntime() {
  MAP.init(G.W, G.H);
  G._ugrid = new Array(G.W * G.H);
  G._cgrid = new Int32Array(G.W * G.H);
  G._owner = new Int16Array(G.W * G.H).fill(-1);
  G._vis = G.civs.map(() => new Uint8Array(G.W * G.H));
  G._visDirty = G.civs.map(() => true);
  G._mass = null; G._near = [];
  for (const u of Object.values(G.units)) gridAdd(u);
  for (const c of Object.values(G.cities)) G._cgrid[c.tile] = c.id;
}

// ---------------------------------------------------------------------------
// Sauvegarde
// ---------------------------------------------------------------------------
function serialize() {
  const o = { ...G };
  delete o._ugrid; delete o._cgrid; delete o._owner; delete o._vis; delete o._visDirty; delete o._mass; delete o._near;
  o.civs = G.civs.map(c => ({ ...c, known: b64enc(c.known) }));
  const keys = Object.keys(TERRAIN);
  o.tiles = G.tiles.map(t => [keys.indexOf(t.t), t.sp, t.river, t.riverTo, t.road, t.irr, t.mine, t.hut, t.rail || 0, t.farm || 0, t.shallow ? 1 : 0]);
  o.tilesPacked = 1;
  o.rng = RNG.state ? RNG.state() : null; // le hasard reprend au même point après un rechargement
  return JSON.stringify(o);
}
function deserialize(s) {
  const o = JSON.parse(s);
  if (o.tilesPacked) {
    const keys = Object.keys(TERRAIN);
    o.tiles = o.tiles.map(a => ({ t: keys[a[0]], sp: a[1], river: a[2], riverTo: a[3], road: a[4], irr: a[5], mine: a[6], hut: a[7], rail: a[8] || 0, farm: a[9] || 0, shallow: a[10] }));
    delete o.tilesPacked;
  }
  if (o.rng != null) RNG = mulberry32(o.rng);
  delete o.rng;
  G = o;
  G.civs.forEach(c => { c.known = b64dec(c.known, G.W * G.H); });
  // hauts-fonds (depuis 3.3) : absents des anciennes sauvegardes → cases d'océan côtières
  if (G.tiles.some(t => t.shallow == null)) { MAP.init(G.W, G.H); G.tiles.forEach((t, i) => { if (t.shallow == null) t.shallow = t.t === 'ocean' && MAP.neighbors(i).some(j => G.tiles[j].t !== 'ocean') ? 1 : 0; }); }
  // réparation des anciennes sauvegardes : passagers restés sur place quand leur navire est parti
  for (const u of Object.values(G.units)) {
    if (!u.carriedBy) continue;
    const s = G.units[u.carriedBy];
    if (s && UNIT[s.type].carry) u.tile = s.tile;
    else u.carriedBy = 0;
  }
  // parties d'avant 4.2 où l'Industrialisation est déjà connue : conversion gratuite des ouvriers
  G.civs.forEach((c, i) => { if (c.techs.includes(UNIT.engineers.tech)) workersToEngineers(i); });
  initRuntime();
  // une unité terrestre perdue en mer sans navire rentre dans sa ville la plus proche
  for (const u of Object.values(G.units)) {
    if (UNIT[u.type].sea || u.carriedBy || G.tiles[u.tile].t !== 'ocean') continue;
    const c = nearestOwnCity(u.owner, u.tile);
    if (c) moveUnitTo(u, c.tile);
  }
  computeTerritory();
  return G;
}
function b64enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); }
function b64dec(s, n) { const b = atob(s), u = new Uint8Array(n); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

// ---------------------------------------------------------------------------
// Parties sauvegardées : une sauvegarde par partie (clé millenaire_game_<gid>), plus un index millenaire_games
// ---------------------------------------------------------------------------
function newGameId() { return 'g' + Date.now().toString(36); }
function gameList() {
  migrateSaves();
  try { const l = JSON.parse(localStorage.getItem('millenaire_games') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function setGameList(l) { localStorage.setItem('millenaire_games', JSON.stringify(l.sort((a, b) => b.date - a.date))); }
// anciennes versions : deux emplacements « auto » et « manual » → repris comme deux parties (les anciennes clés restent en place)
let _migrated = false;
function migrateSaves() {
  if (_migrated) return; _migrated = true;
  try {
    if (localStorage.getItem('millenaire_migrated')) return;
    let list = []; try { list = JSON.parse(localStorage.getItem('millenaire_games') || '[]'); } catch (e) {}
    for (const slot of ['auto', 'manual']) {
      const s = localStorage.getItem('millenaire_' + slot);
      let m = null; try { m = JSON.parse(localStorage.getItem('millenaire_' + slot + '_meta')); } catch (e) {}
      if (!s || !m) continue;
      const gid = 'old_' + slot;
      localStorage.setItem('millenaire_game_' + gid, s);
      list.push({ gid, civ: m.civ, year: m.year, turn: m.turn, date: m.date || 0, note: slot === 'manual' ? 'ancienne sauvegarde manuelle' : '' });
    }
    setGameList(list);
    if (!localStorage.getItem('millenaire_last') && list.length) localStorage.setItem('millenaire_last', list[0].gid);
    localStorage.setItem('millenaire_migrated', '1');
  } catch (e) { console.warn('migration des sauvegardes', e); }
}
// sauvegarde la partie en cours dans son propre emplacement (l'argument des anciennes versions est ignoré)
function saveGame() {
  if (!G || !G.civs) return false;
  if (!G.gid) G.gid = newGameId();
  try {
    localStorage.setItem('millenaire_game_' + G.gid, serialize());
    const civ = G.civs[G.human];
    const list = gameList().filter(x => x.gid !== G.gid);
    list.push({ gid: G.gid, civ: civ.name, leader: civ.leader, color: civ.color, year: yearLabel(G.turn), turn: G.turn, date: Date.now(),
      seed: G.seed, size: G.opts && G.opts.size, land: G.opts && G.opts.land, length: G.opts && G.opts.length, over: !!G.over });
    setGameList(list);
    localStorage.setItem('millenaire_last', G.gid);
    return true;
  } catch (e) { console.warn('save failed', e); return false; }
}
function loadGame(gid) {
  try {
    const s = localStorage.getItem('millenaire_game_' + gid); if (!s) return false;
    deserialize(s);
    if (!G.gid) G.gid = gid;
    localStorage.setItem('millenaire_last', gid);
    EV.emit('loaded'); return true;
  } catch (e) { console.warn('load failed', e); return false; }
}
// suppression demandée par le joueur depuis « Mes parties »
function deleteSave(gid) {
  try {
    localStorage.removeItem('millenaire_game_' + gid);
    setGameList(gameList().filter(x => x.gid !== gid));
    if (localStorage.getItem('millenaire_last') === gid) localStorage.removeItem('millenaire_last');
  } catch (e) { console.warn('delete failed', e); }
}
function lastGame() {
  const list = gameList(), gid = localStorage.getItem('millenaire_last');
  return list.find(x => x.gid === gid) || list[0] || null;
}

// ---------------------------------------------------------------------------
// Calendrier
// ---------------------------------------------------------------------------
function yearOf(turn) {
  let y = -4000, t = 1;
  const steps = [[60, 50], [100, 25], [150, 20], [200, 10], [250, 5], [400, 2], [Infinity, 1]];
  for (const [until, inc] of steps) { while (t < turn && t < until) { y += inc; t++; } if (t >= turn) break; }
  return y;
}
function yearLabel(turn) { const y = yearOf(turn); return y < 0 ? `${-y} av. J.-C.` : y === 0 ? '1 apr. J.-C.' : `${y} apr. J.-C.`; }
// dernier tour : an 2000 en partie normale, an 2050 en partie longue
function maxTurn() { return (GAME_LENGTHS[G && G.opts && G.opts.length] || GAME_LENGTHS.normale).turns; }

// ---------------------------------------------------------------------------
// Grilles
// ---------------------------------------------------------------------------
function gridAdd(u) { (G._ugrid[u.tile] = G._ugrid[u.tile] || []).push(u.id); }
function gridRemove(u) { const a = G._ugrid[u.tile]; if (!a) return; const k = a.indexOf(u.id); if (k >= 0) a.splice(k, 1); if (!a.length) G._ugrid[u.tile] = undefined; }
function unitsAt(tile) { const a = G._ugrid[tile]; return a ? a.map(id => G.units[id]).filter(Boolean) : []; }
function cityAt(tile) { const id = G._cgrid[tile]; return id ? G.cities[id] : null; }
function civUnits(ci) { return Object.values(G.units).filter(u => u.owner === ci); }
function civCities(ci) { return Object.values(G.cities).filter(c => c.owner === ci); }
function tileOwner(tile) { return G._owner[tile]; }
function isLand(tile) { return G.tiles[tile].t !== 'ocean'; }
// identifiant de masse terrestre (île / continent), calculé une fois par partie
function landMass(tile) {
  if (!G._mass) {
    const m = new Int32Array(MAP.N).fill(-1); let id = 0;
    for (let s = 0; s < MAP.N; s++) {
      if (m[s] >= 0 || !isLand(s)) continue;
      const q = [s]; m[s] = id;
      while (q.length) { const c = q.pop(); for (const n of MAP.neighbors(c)) if (m[n] < 0 && isLand(n)) { m[n] = id; q.push(n); } }
      id++;
    }
    G._mass = m;
  }
  return G._mass[tile];
}
// trirème : fragile hors des hauts-fonds
function isDeep(tile) { const t = G.tiles[tile]; return t.t === 'ocean' && !t.shallow; }
function atRisk(u) { return UNIT[u.type].flags.has('coast') && isDeep(u.tile) && !hasWonder(u.owner, 'lighthouse'); }

// ---------------------------------------------------------------------------
// Visibilité
// ---------------------------------------------------------------------------
function revealAround(ci, tile, r) {
  const civ = G.civs[ci];
  for (const j of MAP.inRadius(tile, r)) {
    if (!civ.known[j]) { civ.known[j] = 1; }
  }
  G._visDirty[ci] = true;
}
function visionRadius(u) {
  const t = G.tiles[u.tile].t;
  if (UNIT[u.type].flags.has('explore')) return 2;
  return (t === 'hills' || t === 'mount') ? 2 : 1;
}
function visibility(ci) {
  if (!G._visDirty[ci]) return G._vis[ci];
  const vis = G._vis[ci]; vis.fill(0);
  for (const u of Object.values(G.units)) if (u.owner === ci) for (const j of MAP.inRadius(u.tile, visionRadius(u))) vis[j] = 1;
  for (const c of Object.values(G.cities)) if (c.owner === ci) for (const j of MAP.inRadius(c.tile, 2)) vis[j] = 1;
  // Spoutnik : tout est visible ; la vision ordinaire reste dans G._near (animations, sons)
  if (hasSatellite(ci)) { G._near[ci] = vis.slice(); vis.fill(1); }
  G._visDirty[ci] = false;
  return vis;
}
// ce que le peuple voit de ses propres yeux, sans le satellite
function nearVision(ci) { const vis = visibility(ci); return hasSatellite(ci) && G._near[ci] || vis; }
function hasSatellite(ci) { return !!G.civs[ci].satellite || hasWonder(ci, 'sputnik'); }
function revealAll(ci) { G.civs[ci].known.fill(1); G._visDirty[ci] = true; }
function markVisDirty() { for (let i = 0; i < G._visDirty.length; i++) G._visDirty[i] = true; }

// ---------------------------------------------------------------------------
// Territoire
// ---------------------------------------------------------------------------
function computeTerritory() {
  resDirty();
  const own = G._owner; own.fill(-1);
  const best = new Float32Array(G.W * G.H).fill(1e9);
  for (const c of Object.values(G.cities)) {
    const rad = c.size >= 8 ? 3 : 2;
    for (const j of MAP.inRadius(c.tile, rad)) {
      const d = MAP.dist(c.tile, j) - c.size * 0.01;
      if (d < best[j]) { best[j] = d; own[j] = c.owner; }
    }
  }
  EV.emit('territory');
}

// ---------------------------------------------------------------------------
// Unités
// ---------------------------------------------------------------------------
function createUnit(ci, type, tile, home = 0, vet = false) {
  const def = UNIT[type];
  const u = { id: G.nextId++, owner: ci, type, tile, mv: def.mv * 3, hp: def.hp, vet, fort: 0, sentry: 0, home, order: null, work: null, carriedBy: 0, done: false };
  if (def.sea) u.mv = shipMoves(ci, def) * 3;
  G.units[u.id] = u; gridAdd(u);
  G._visDirty[ci] = true;
  return u;
}
function shipMoves(ci, def) {
  let m = def.mv;
  if (hasWonder(ci, 'lighthouse') && def.id === 'trireme') m += 1;
  if (hasWonder(ci, 'magellan')) m += 2;
  return m;
}
function maxMoves(u) { const d = UNIT[u.type]; return (d.sea ? shipMoves(u.owner, d) : d.mv) * 3; }
function killUnit(u, reason) {
  if (!G.units[u.id]) return;
  // les unités transportées coulent avec leur navire
  if (UNIT[u.type].carry) for (const c of cargoOf(u)) killUnit(c, 'sank');
  gridRemove(u); delete G.units[u.id];
  G._visDirty[u.owner] = true;
  EV.emit('unitKilled', u, reason);
}
function moveUnitTo(u, tile) {
  // la cargaison doit être relevée AVANT de déplacer le navire (sinon elle reste sur l'ancienne case)
  const cargo = UNIT[u.type].carry ? cargoOf(u) : [];
  gridRemove(u); u.tile = tile; gridAdd(u);
  for (const c of cargo) { gridRemove(c); c.tile = tile; gridAdd(c); }
  revealAround(u.owner, tile, visionRadius(u));
}
function cargoOf(ship) { return unitsAt(ship.tile).filter(x => x.carriedBy === ship.id); }

function canBuildUnit(ci, type, city, ignoreRes = false) {
  const d = UNIT[type], civ = G.civs[ci];
  if (d.tech && !civ.techs.includes(d.tech)) return false;
  if (d.res && !ignoreRes && resFree(ci)[d.res] <= 0 && !(city && city.prod && city.prod.id === type)) return false;
  if (d.sea && city && !isCoastal(city.tile)) return false;
  if (d.obs) { const o = UNIT[d.obs]; if (o.tech && civ.techs.includes(o.tech) && type !== 'settlers') return false; }
  if (type === 'settlers' && city && city.size < 2 && !(city.prod && city.prod.id === 'settlers')) return true;
  return true;
}
// ---------------------------------------------------------------------------
// Ressources stratégiques : une case de fer, charbon ou pétrole exploitée (mine, ou centre de ville)
// sur votre territoire fournit 1 accès. Un seul accès suffit pour construire autant d'unités ou de bâtiments
// qu'on veut ; mais un accès vendu à une autre nation ne sert plus chez soi (il faut une mine de plus que ce qu'on vend).
// ---------------------------------------------------------------------------
function tileResource(tile) {
  const t = G.tiles[tile]; if (t.sp < 0) return null;
  const sp = TERRAIN[t.t].sp[t.sp];
  for (const [id, r] of Object.entries(RESOURCES)) if (r.sp === sp.name) return id;
  return null;
}
// production propre : cases exploitées sur son territoire
// cache invalidé à chaque changement de territoire ou de travaux (pas d'horloge : la partie doit rester déterministe)
const _resCache = {};
let _resEpoch = 0;
function resDirty() { _resEpoch++; }
function resProduced(ci) {
  const k = _resCache[ci];
  if (k && k.turn === G.turn && k.epoch === _resEpoch && k.G === G) return { ...k.v };
  const v = resProducedRaw(ci); _resCache[ci] = { turn: G.turn, epoch: _resEpoch, G, v };
  return { ...v };
}
function resProducedRaw(ci) {
  const out = { iron: 0, coal: 0, oil: 0 };
  for (let i = 0; i < G.tiles.length; i++) {
    if (G._owner[i] !== ci) continue;
    const r = tileResource(i); if (!r) continue;
    if (G.tiles[i].mine || cityAt(i)) out[r]++;
  }
  return out;
}
function resDeals() { return G.deals || (G.deals = []); }
function resSupply(ci) {
  const out = resProduced(ci);
  for (const d of resDeals()) { if (d.to === ci) out[d.res]++; if (d.from === ci) out[d.res]--; }
  return out;
}
function prodResource(p) { return p ? (p.kind === 'unit' ? UNIT[p.id].res : BUILD[p.id] && BUILD[p.id].res) || null : null; }
function resUsed(ci) {
  const out = { iron: 0, coal: 0, oil: 0 };
  for (const u of civUnits(ci)) { const r = UNIT[u.type].res; if (r) out[r]++; }
  for (const c of civCities(ci)) for (const b of c.buildings) { const r = BUILD[b] && BUILD[b].res; if (r) out[r]++; }
  return out;
}
// accès disponibles chez soi : mines + achats − ventes (≥ 1 : on peut construire sans limite)
function resFree(ci) { return resSupply(ci); }
// ce qu'on peut encore vendre : ses propres mines moins ce qui est déjà vendu (on ne revend pas un achat)
function resSellable(ci) {
  const out = resProduced(ci);
  for (const d of resDeals()) if (d.from === ci) out[d.res]--;
  return out;
}
function hasResourceFor(ci, p) { const r = prodResource(p); return !r || resFree(ci)[r] > 0; }

// accords commerciaux (20 tours) : d.from cède 1 d.res à d.to, qui paie d.gpt 🪙 par tour (0 pour un troc)
function makeDeal(from, to, res, gpt, link) {
  const d = { id: G.nextId++, from, to, res, gpt, until: G.turn + DEAL_TURNS, link: link || 0 };
  resDeals().push(d); return d;
}
function cancelDeal(d, why) {
  const ids = new Set([d.id, d.link].filter(Boolean));
  for (const x of resDeals()) if (x.link === d.id) ids.add(x.id);
  const gone = resDeals().filter(x => ids.has(x.id));
  G.deals = resDeals().filter(x => !ids.has(x.id));
  for (const x of gone) EV.emit('dealEnded', x, why);
}
function processDeals() {
  for (const d of [...resDeals()]) {
    if (!resDeals().includes(d)) continue;
    const a = G.civs[d.from], b = G.civs[d.to];
    if (!a.alive || !b.alive) { cancelDeal(d, 'gone'); continue; }
    if (atWar(d.from, d.to)) { cancelDeal(d, 'war'); continue; }
    if (G.turn >= d.until) { cancelDeal(d, 'expired'); continue; }
    // le vendeur a perdu la mine qui alimentait l'accord
    if (resSellable(d.from)[d.res] < 0) { cancelDeal(d, 'lost'); continue; }
    if (d.gpt) {
      if (b.gold < d.gpt) { cancelDeal(d, 'unpaid'); continue; }
      b.gold -= d.gpt; a.gold += d.gpt;
    }
  }
}
// l'IA a-t-elle l'usage d'une ressource ? (une technologie connue la demande)
function resWanted(ci, r) {
  const civ = G.civs[ci];
  return UNITS.some(u => u.res === r && (!u.tech || civ.techs.includes(u.tech))) || BUILDINGS.some(b => b.res === r && (!b.tech || civ.techs.includes(b.tech)));
}

// Amélioration d'une unité obsolète : dernière unité de la lignée dont on connaît la technologie
function upgradeTarget(ci, type) {
  const civ = G.civs[ci]; let nt = null, cur = type;
  while (UNIT[cur].obs && UNIT[UNIT[cur].obs].tech && civ.techs.includes(UNIT[UNIT[cur].obs].tech)) { cur = UNIT[cur].obs; nt = cur; }
  return nt;
}
function upgradeCost(u) {
  const t = upgradeTarget(u.owner, u.type); if (!t) return 0;
  return Math.max(10, UNIT[t].cost * 2 - UNIT[u.type].cost);
}
// possible dans une de ses villes, avec assez d'or
function canUpgrade(u) {
  const t = upgradeTarget(u.owner, u.type); if (!t || u.carriedBy) return false;
  const c = cityAt(u.tile); if (!(c && c.owner === u.owner)) return false;
  return upgradeResOk(u, t);
}
// la nouvelle unité demande une ressource que l'ancienne ne réservait pas déjà
function upgradeResOk(u, t) {
  const r = UNIT[t].res; return !r || UNIT[u.type].res === r || resFree(u.owner)[r] > 0;
}
function upgradeUnit(u) {
  const t = upgradeTarget(u.owner, u.type), cost = upgradeCost(u), civ = G.civs[u.owner];
  if (!t || civ.gold < cost) return false;
  civ.gold -= cost;
  const old = u.type; u.type = t; u.hp = UNIT[t].hp; u.mv = 0; u.fort = 0;
  EV.emit('upgraded', u, old, 'gold');
  return true;
}
function isCoastal(tile) { return MAP.neighbors(tile).some(j => G.tiles[j].t === 'ocean'); }

const RAIL_MAX_STEPS = 40;
function moveCost(u, from, to) {
  const def = UNIT[u.type], tt = G.tiles[to], tf = G.tiles[from];
  if (def.sea) return 3;
  if (def.flags.has('allterrain')) return 1;
  // voie ferrée : déplacement gratuit (plafonné pour éviter les allers-retours infinis)
  if (tf.rail && tt.rail) return (u.railSteps || 0) < RAIL_MAX_STEPS ? 0 : 1;
  if (tf.road && tt.road) return 1;
  if (tf.river && tt.river && (tf.riverTo === to || tt.riverTo === from)) return 1;
  if (cityAt(to) && tf.road) return 1;
  return TERRAIN[tt.t].mv * 3;
}

// peut-on entrer sur la case (hors combat) ?
function canEnter(u, to, forPath = false) {
  const def = UNIT[u.type], tt = G.tiles[to];
  const city = cityAt(to);
  if (city && city.owner !== u.owner) return false;
  const others = unitsAt(to).filter(x => x.owner !== u.owner);
  if (others.length) return false;
  if (def.sea) {
    if (tt.t !== 'ocean' && !(city && city.owner === u.owner)) return false;
    return true;
  }
  if (tt.t === 'ocean') {
    if (forPath) return false;
    return !!boardableShip(u, to);
  }
  if (!forPath && G.civs[u.owner].rel) {
    // traité de paix : pas d'entrée sur le territoire d'autrui sans guerre (sauf non militaires)
    const ow = tileOwner(to);
    if (ow >= 0 && ow !== u.owner && G.civs[u.owner].rel[ow] === 'peace' && UNIT[u.type].mil && !G.civs[ow].barbarian) return false;
  }
  return true;
}
function boardableShip(u, tile) {
  for (const s of unitsAt(tile)) {
    if (s.owner !== u.owner) continue;
    const cap = UNIT[s.type].carry;
    if (cap && cargoOf(s).length < cap) return s;
  }
  return null;
}

// ennemis attaquables ?
function atWar(a, b) {
  if (a === b) return false;
  if (G.civs[a].barbarian || G.civs[b].barbarian) return true;
  return G.civs[a].rel[b] === 'war';
}
function enemyAt(ci, tile) {
  const c = cityAt(tile);
  const us = unitsAt(tile).filter(x => x.owner !== ci);
  if (us.length) return { owner: us[0].owner, units: us, city: c };
  if (c && c.owner !== ci) return { owner: c.owner, units: [], city: c };
  return null;
}

// Déplacement d'une case. Retourne : 'moved' | 'attack' | 'blocked' | 'nomoves' | ...
function stepUnit(u, to, opts = {}) {
  const def = UNIT[u.type];
  if (u.mv <= 0) return 'nomoves';
  if (MAP.dist(u.tile, to) !== 1) return 'blocked';
  const en = enemyAt(u.owner, to);
  if (en) {
    if (!atWar(u.owner, en.owner)) {
      if (G.civs[en.owner] && !G.civs[en.owner].barbarian) EV.emit('needWar', u, en.owner, to);
      return 'peace';
    }
    if (en.units.length === 0 && en.city) {
      if (!def.mil || def.sea) return 'blocked';
      captureCity(en.city, u.owner);
      doMove(u, to);
      return 'captured';
    }
    if (!def.mil || def.a === 0) return 'blocked';
    // un navire n'attaque pas l'intérieur des terres (sauf ville côtière) ; une unité terrestre n'attaque pas en mer
    if (!def.sea && G.tiles[to].t === 'ocean') return 'blocked';
    if (def.sea && G.tiles[to].t !== 'ocean' && !en.city) return 'blocked';
    if (u.carriedBy && !def.flags.has('marine')) return 'blocked';
    resolveCombat(u, to);
    return 'attack';
  }
  if (!canEnter(u, to)) return 'blocked';
  const cost = moveCost(u, u.tile, to);
  // débarquement depuis un navire
  if (u.carriedBy && !def.sea) u.carriedBy = 0;
  if (!def.sea && G.tiles[to].t === 'ocean') {
    const s = boardableShip(u, to); if (!s) return 'blocked';
    u.carriedBy = s.id; u.sentry = 1;
  }
  u.mv = Math.max(0, u.mv - cost);
  if (cost === 0) u.railSteps = (u.railSteps || 0) + 1;
  // Unité à mouvement fractionnaire : si coût > reste, on autorise (règle simple)
  doMove(u, to);
  u.fort = 0;
  return 'moved';
}
function doMove(u, to) {
  const from = u.tile;
  moveUnitTo(u, to);
  EV.emit('unitMoved', u, from, to);
  // ruine
  const t = G.tiles[to];
  if (t.hut && !UNIT[u.type].sea) { t.hut = 0; enterHut(u); }
  checkContact(u.owner, to);
}

function checkContact(ci, tile) {
  if (G.civs[ci].barbarian) return;
  for (const j of MAP.inRadius(tile, 2)) {
    const others = new Set(unitsAt(j).map(x => x.owner));
    const c = cityAt(j); if (c) others.add(c.owner);
    for (const o of others) {
      if (o === ci || G.civs[o].barbarian) continue;
      if (!G.civs[ci].contact[o]) makeContact(ci, o);
    }
  }
}
function makeContact(a, b) {
  const A = G.civs[a], B = G.civs[b];
  A.contact[b] = G.turn; B.contact[a] = G.turn;
  if (!A.rel[b]) A.rel[b] = B.rel[a] = 'peace';
  A.attitude[b] = A.attitude[b] ?? 10; B.attitude[a] = B.attitude[a] ?? 10;
  EV.emit('contact', a, b);
}
function setRelation(a, b, rel, reason) {
  const prev = G.civs[a].rel[b];
  G.civs[a].rel[b] = rel; G.civs[b].rel[a] = rel;
  if (rel === 'war') for (const d of [...resDeals()]) if ((d.from === a && d.to === b) || (d.from === b && d.to === a)) cancelDeal(d, 'war');
  if (prev !== rel) {
    if (rel === 'war') { G.civs[b].attitude[a] = (G.civs[b].attitude[a] || 0) - 40; G.civs[a].warSince = G.civs[a].warSince || {}; G.civs[a].warSince[b] = G.turn; G.civs[b].warSince = G.civs[b].warSince || {}; G.civs[b].warSince[a] = G.turn; }
    if (rel === 'peace') {
      G.civs[a].peaceSince = G.civs[a].peaceSince || {}; G.civs[a].peaceSince[b] = G.turn; G.civs[b].peaceSince = G.civs[b].peaceSince || {}; G.civs[b].peaceSince[a] = G.turn;
      expelUnits(a, b); expelUnits(b, a);
    }
    EV.emit('relation', a, b, rel, reason);
  }
}
// Après un traité, les unités militaires en territoire étranger sont renvoyées chez elles
function expelUnits(ci, host) {
  for (const u of civUnits(ci)) {
    if (!UNIT[u.type].mil || UNIT[u.type].sea) continue;
    if (tileOwner(u.tile) !== host) continue;
    const home = G.cities[u.home] && G.cities[u.home].owner === ci ? G.cities[u.home] : civCities(ci)[0];
    if (home) { gridRemove(u); u.tile = home.tile; gridAdd(u); u.order = null; } else killUnit(u, 'disband');
  }
  G._visDirty[ci] = true;
}

// ---------------------------------------------------------------------------
// Ruines
// ---------------------------------------------------------------------------
function enterHut(u) {
  const ci = u.owner, civ = G.civs[ci];
  if (civ.barbarian) return;
  const r = rand();
  let msg;
  if (r < 0.3) { const g = 25 + randInt(4) * 25; civ.gold += g; msg = `Vous trouvez ${g} pièces d’or dans les ruines.`; }
  else if (r < 0.52) {
    const t = researchable(ci); if (t.length) { const tech = pick(t); grantTech(ci, tech.id, 'ruines'); msg = `Des sages vous enseignent : ${tech.name} !`; }
    else { civ.gold += 50; msg = 'Vous trouvez 50 pièces d’or.'; }
  }
  else if (r < 0.72) {
    const types = ['horsemen', 'archers', 'legion', 'warriors'].filter(t => !UNIT[t].tech || true);
    const t = pick(types); createUnit(ci, t, u.tile, 0, false); msg = `Une tribu amicale se joint à vous : ${UNIT[t].name}.`;
  }
  else if (r < 0.82 && G.turn > 25 && barbLevel().every && !civCities(ci).some(c => MAP.dist(c.tile, u.tile) <= 4)) {
    const spots = MAP.neighbors(u.tile).filter(j => isLand(j) && !unitsAt(j).length && !cityAt(j));
    let n = 0; for (const s of spots.slice(0, 2 + randInt(2))) { createUnit(G.barb, G.turn > 120 ? 'musketeers' : 'legion', s); n++; }
    msg = n ? 'Des barbares surgissent des ruines !' : 'Les ruines sont désertes.';
  }
  else if (r < 0.9 && UNIT[u.type].mil) {
    msg = 'Une tribu nomade fonde une colonie pour vous.';
    createUnit(ci, 'settlers', u.tile);
  }
  else msg = 'Les ruines sont désertes.';
  EV.emit('hut', u, msg);
}

// ---------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------
function attackStrength(u) {
  const d = UNIT[u.type];
  let a = d.a * (u.vet ? 1.5 : 1);
  if (u.mv < 3) a *= Math.max(u.mv, 1) / 3;
  return a;
}
function defenseStrength(def, attacker, tile) {
  const d = UNIT[def.type], ad = attacker ? UNIT[attacker.type] : null;
  let s = d.d * (def.vet ? 1.5 : 1);
  const t = G.tiles[tile], city = cityAt(tile);
  if (!d.sea) {
    s *= TERRAIN[t.t].def;
    if (t.river) s *= 1.25;
  }
  if (def.carriedBy && !d.sea) s = d.d * 0.5; // unités transportées : sans défense
  if (city || def.fort) s *= 1.5;
  if (city && ad && !ad.sea && (city.buildings.includes('walls') || hasWonder(city.owner, 'greatwall'))) s *= city.buildings.includes('walls') ? 3 : 2;
  if (city && ad && ad.sea && city.buildings.includes('coastal')) s *= 2;
  if (ad && ad.flags.has('horse') && d.flags.has('antihorse')) s *= 2;
  if (ad && ad.sea && !d.sea && !city) s *= 1; // bombardement côtier
  if (d.sea && ad && !ad.sea) s *= 1;
  // un navire en ville est vulnérable
  if (city && d.sea) s *= 0.5;
  return s;
}
function bestDefender(tile, attacker) {
  let best = null, bs = -1;
  for (const d of unitsAt(tile)) {
    if (d.owner === attacker.owner) continue;
    const s = defenseStrength(d, attacker, tile) * (d.hp / UNIT[d.type].hp);
    if (s > bs) { bs = s; best = d; }
  }
  return best;
}
// probabilité de victoire estimée (simulation analytique rapide)
function winChance(att, tile) {
  const def = bestDefender(tile, att); if (!def) return 1;
  const A = attackStrength(att), D = defenseStrength(def, att, tile);
  if (A <= 0) return 0;
  const p = A / (A + D);
  const ad = UNIT[att.type], dd = UNIT[def.type];
  const dmgA = 3 * ad.fp, dmgD = 3 * dd.fp;
  const needA = Math.ceil(def.hp / dmgA), needD = Math.ceil(att.hp / dmgD);
  // P(l'attaquant gagne needA rounds avant d'en perdre needD) — binomiale négative
  let prob = 0;
  for (let k = 0; k < needD; k++) prob += binom(needA - 1 + k, k) * Math.pow(p, needA) * Math.pow(1 - p, k);
  return clamp(prob, 0, 1);
}
function binom(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }

function resolveCombat(att, tile) {
  const def = bestDefender(tile, att);
  if (!def) return;
  const A = attackStrength(att), D = defenseStrength(def, att, tile);
  const ad = UNIT[att.type], dd = UNIT[def.type];
  const p = A / (A + D);
  const startA = att.hp, startD = def.hp;
  while (att.hp > 0 && def.hp > 0) {
    if (rand() < p) def.hp -= 3 * ad.fp; else att.hp -= 3 * dd.fp;
  }
  att.mv = Math.max(0, att.mv - 3);
  att.fort = 0;
  const attWon = def.hp <= 0;
  const city = cityAt(tile);
  const result = { att: { ...att }, def: { ...def }, attWon, tile, from: att.tile, startA, startD };
  // déclarer contact / attitude
  if (!G.civs[def.owner].barbarian && !G.civs[att.owner].barbarian) G.civs[def.owner].attitude[att.owner] = (G.civs[def.owner].attitude[att.owner] || 0) - 5;
  if (attWon) {
    if (rand() < 0.5 && !att.vet) { att.vet = true; result.promoted = 'att'; }
    // hors ville : toute la pile périt
    if (!city && !G.tiles[tile].fortress) {
      const stack = unitsAt(tile).filter(x => x.owner === def.owner);
      result.stackKilled = stack.length;
      stack.forEach(x => killUnit(x, 'combat'));
    } else {
      killUnit(def, 'combat');
      if (city && ad.sea === false && city.size > 1 && rand() < 0.35) { city.size--; result.cityShrunk = true; }
    }
  } else {
    if (rand() < 0.5 && !def.vet) { def.vet = true; result.promoted = 'def'; }
    killUnit(att, 'combat');
  }
  EV.emit('combat', result);
  G._visDirty[att.owner] = true; G._visDirty[def.owner] = true;
  return result;
}

// ---------------------------------------------------------------------------
// Villes
// ---------------------------------------------------------------------------
function canFoundCity(u) {
  if (!UNIT[u.type].flags.has('settle')) return false;
  const t = G.tiles[u.tile];
  if (t.t === 'ocean' || u.carriedBy) return false;
  if (cityAt(u.tile)) return false;
  for (const j of MAP.inRadius(u.tile, 1)) if (cityAt(j)) return false;
  return true;
}
function nextCityName(ci) {
  const civ = G.civs[ci], def = CIVS.find(c => c.id === civ.id) || BARBARIAN;
  const used = new Set(Object.values(G.cities).map(c => c.name));
  for (let k = 0; k < 200; k++) {
    const i = civ.cityNames++;
    let nm = def.cities[i % Math.max(1, def.cities.length)] || ('Camp ' + (i + 1));
    if (i >= def.cities.length) nm = ['Nouvelle-', 'Port-', 'Haute-', 'Basse-'][Math.floor(i / def.cities.length) % 4] + nm;
    if (!used.has(nm)) return nm;
  }
  return 'Cité ' + G.nextId;
}
function foundCity(u, name) {
  const ci = u.owner, tile = u.tile;
  const c = {
    id: G.nextId++, owner: ci, name: name || nextCityName(ci), tile, size: 1, food: 0, shields: 0,
    prod: null, buildings: [], worked: [], specialists: 0, founded: G.turn, disorder: 0, bought: false,
    origOwner: ci, manual: false,
  };
  G.cities[c.id] = c; G._cgrid[tile] = c.id;
  const civ = G.civs[ci];
  if (!civ.capital || !G.cities[civ.capital]) { civ.capital = c.id; c.buildings.push('palace'); if (!civ.firstCityTurn) civ.firstCityTurn = G.turn; }
  const t = G.tiles[tile]; t.road = 1; if (t.t === 'forest' || t.t === 'jungle' || t.t === 'swamp') {}
  killUnit(u, 'settle');
  c.prod = defaultProduction(c);
  autoAssign(c);
  revealAround(ci, tile, 2);
  computeTerritory();
  checkContact(ci, tile);
  EV.emit('cityFounded', c);
  return c;
}
function defaultProduction(c) {
  const civ = G.civs[c.owner];
  const defenders = unitsAt(c.tile).filter(u => u.owner === c.owner && UNIT[u.type].mil).length;
  if (!defenders) return { kind: 'unit', id: bestUnitFor(c.owner, 'def') };
  return { kind: 'unit', id: 'warriors' };
}
function bestUnitFor(ci, role, city) {
  let best = null, bs = -1;
  for (const d of UNITS) {
    if (d.sea || !d.mil || !canBuildUnit(ci, d.id, city)) continue;
    const s = role === 'def' ? d.d * 2 + d.a * 0.2 + d.hp / 10 - d.cost / 40 : role === 'att' ? d.a * 2 + d.mv * 1.2 + d.hp / 10 - d.cost / 40 : d.a + d.d;
    if (s > bs) { bs = s; best = d.id; }
  }
  return best || 'warriors';
}

function hasWonder(ci, w) { const cid = G.wonders[w]; return !!(cid && G.cities[cid] && G.cities[cid].owner === ci); }
function cityHas(c, b) { return c.buildings.includes(b); }

// Rendement d'une case pour une ville
function tileYield(tile, c, ci, noPenalty = false) {
  const t = G.tiles[tile], def = TERRAIN[t.t];
  const owner = c ? c.owner : ci;
  const civ = G.civs[owner];
  let f = def.f, s = def.s, tr = def.t;
  if (t.sp >= 0) { const sp = def.sp[t.sp]; f += sp.f; s += sp.s; tr += sp.t; }
  if (t.t === 'grass' && t.sp < 0 && hash2(tile, 41, G.seed) < 0.0) s += 1;
  if (t.river) tr += 1;
  if (t.road && def.road) tr += 1;
  const isCenter = c && c.tile === tile;
  if (t.irr || (isCenter && def.irr && (t.river || MAP.neighbors(tile).some(j => G.tiles[j].t === 'ocean' || G.tiles[j].river || G.tiles[j].irr) || true))) {
    if (def.irr) f += def.irr;
  }
  if (t.mine && def.mine) s += def.mine;
  // champs cultivés (ère industrielle) : +50 % de nourriture sur une case irriguée
  if (t.farm && def.irr && (t.irr || isCenter)) f += Math.ceil(f / 2);
  if (t.rail && s > 0) s += Math.ceil(s / 2); // voie ferrée : +50 % de production
  if (isCenter && s === 0) s = 1;
  if (c) {
    if (t.t === 'ocean' && cityHas(c, 'harbour')) f += 1;
    if (t.t === 'ocean' && G.wonders.colossus === c.id) tr += 1;
    if (G.wonders.richard === c.id) s += 1;
    if (G.wonders.marco === c.id && tr > 0) tr += 1;
  }
  const gov = GOVS[civ.anarchy > 0 ? 'anarchy' : civ.gov];
  if (gov.tradeBonus && tr > 0) tr += 1;
  if (gov.penalty && !noPenalty) { if (f > 2) f--; if (s > 2) s--; if (tr > 2) tr--; }
  return [f, s, tr];
}
// Despotisme / Anarchie : rendements perdus sur la case (« −1 » au-delà de 2), pour l'affichage
function penaltyLoss(tile, c, ci) {
  const a = tileYield(tile, c, ci), b = tileYield(tile, c, ci, true);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

function cityWorkable(c, tile) {
  if (tile === c.tile) return false;
  const other = cityAt(tile); if (other) return false;
  for (const oc of Object.values(G.cities)) if (oc.id !== c.id && oc.worked.includes(tile)) return false;
  const en = unitsAt(tile).some(u => u.owner !== c.owner && atWar(u.owner, c.owner));
  if (en) return false;
  const ow = tileOwner(tile); if (ow >= 0 && ow !== c.owner) return false;
  if (!G.civs[c.owner].known[tile]) return false;
  return true;
}

function autoAssign(c) {
  if (c.manual) { // conserver la sélection manuelle valide
    c.worked = c.worked.filter(t => cityWorkable(c, t));
    while (c.worked.length + c.specialists > c.size) { if (c.specialists > 0) c.specialists--; else c.worked.pop(); }
    while (c.worked.length + c.specialists < c.size) {
      const free = MAP.cityTiles(c.tile).filter(t => cityWorkable(c, t) && !c.worked.includes(t));
      if (!free.length) { c.specialists++; continue; }
      free.sort((a, b) => sum3(tileYield(b, c)) - sum3(tileYield(a, c)));
      c.worked.push(free[0]);
    }
    return;
  }
  c.worked = []; c.specialists = 0;
  const cands = MAP.cityTiles(c.tile).filter(t => cityWorkable(c, t));
  const [cf] = tileYield(c.tile, c);
  let food = cf;
  const need = c.size * 2 + settlersFood(c);
  const scored = cands.map(t => ({ t, y: tileYield(t, c) }));
  for (let k = 0; k < c.size; k++) {
    let best = null, bs = -1e9;
    const hungry = food < need + 2;
    for (const o of scored) {
      if (c.worked.includes(o.t)) continue;
      const [f, s, tr] = o.y;
      const sc = (hungry ? f * 4 : f * 2.2) + s * 2 + tr * 1.3;
      if (sc > bs) { bs = sc; best = o; }
    }
    if (!best) { c.specialists++; continue; }
    c.worked.push(best.t); food += best.y[0];
  }
  // la production doit au moins payer l'entretien des unités (+1 pour avancer) :
  // on échange des cases sans affamer la ville
  const { unitCost } = unitUpkeep(c);
  const yOf = t => (scored.find(o => o.t === t) || { y: tileYield(t, c) }).y;
  let shields = tileYield(c.tile, c)[1] + c.worked.reduce((a, t) => a + yOf(t)[1], 0);
  const target = unitCost + 1;
  for (let guard = 0; shields < target && guard < c.size; guard++) {
    let bw = -1, bu = null, bg = 0, bl = 1e9;
    for (const w of c.worked) {
      const yw = yOf(w);
      for (const o of scored) {
        if (c.worked.includes(o.t)) continue;
        const gain = o.y[1] - yw[1]; if (gain <= 0) continue;
        const f2 = food - yw[0] + o.y[0];
        if (f2 < need && f2 < food) continue; // ne pas créer ou aggraver une famine
        const loss = (yw[0] - o.y[0]) * 2.2 + (yw[2] - o.y[2]) * 1.3;
        if (gain > bg || (gain === bg && loss < bl)) { bg = gain; bl = loss; bw = w; bu = o; }
      }
    }
    if (!bu) break;
    c.worked[c.worked.indexOf(bw)] = bu.t; food += bu.y[0] - yOf(bw)[0]; shields += bg;
  }
}
function settlersFood(c) {
  let n = 0;
  for (const u of Object.values(G.units)) if (u.home === c.id && UNIT[u.type].flags.has('settle')) n += 1;
  return n;
}

// Entretien des unités soutenues par la ville : boucliers (unités au-delà des gratuites) et nourriture (colons)
function unitUpkeep(c) {
  const civ = G.civs[c.owner];
  const govId = civ.anarchy > 0 ? 'anarchy' : civ.gov;
  const gov = GOVS[govId];
  const sup = supportedUnits(c);
  let free = gov.freeUnits, unitCost = 0, foodCost = 0;
  const pool = gov.freeWorkerPool && sup.some(isWorkerUnit) ? freeWorkerPoolIds(c.owner, gov.freeWorkerPool) : null;
  for (const u of sup) {
    if (UNIT[u.type].flags.has('settle')) foodCost += govId === 'despotism' || govId === 'anarchy' ? 1 : 2;
    if (gov.freeWorkers && isWorkerUnit(u)) continue; // ouvriers gratuits (Totalitarisme)
    if (pool && pool.has(u.id)) continue;              // forfait d'ouvriers gratuits (Démocratie)
    if (free > 0) { free--; continue; }
    unitCost++;
  }
  return { unitCost, foodCost };
}
function supportedUnits(c) { return Object.values(G.units).filter(u => u.home === c.id); }
const isWorkerUnit = u => { const fl = UNIT[u.type].flags; return fl.has('work') && !fl.has('settle'); };
// Démocratie : les N plus anciens ouvriers de l'empire ne coûtent rien (forfait pour tout l'empire)
function freeWorkerPoolIds(ci, n) {
  const ids = new Set();
  for (const u of Object.values(G.units)) { if (ids.size >= n) break; if (u.owner === ci && isWorkerUnit(u)) ids.add(u.id); }
  return ids;
}

// Statistiques complètes d'une ville
function cityStats(c) {
  const civ = G.civs[c.owner];
  const govId = civ.anarchy > 0 ? 'anarchy' : civ.gov;
  const gov = GOVS[govId];
  let food = 0, shields = 0, trade = 0;
  for (const t of [c.tile, ...c.worked]) { const [f, s, tr] = tileYield(t, c); food += f; shields += s; trade += tr; }
  // corruption
  let corruption = 0;
  const cap = G.cities[civ.capital];
  if (!cityHas(c, 'palace')) {
    const d = cap && cap.owner === c.owner ? MAP.dist(c.tile, cap.tile) : 20;
    corruption = Math.floor(trade * gov.corruption * clamp(d / 14, 0.15, 1.2));
    if (cityHas(c, 'courthouse')) corruption = Math.floor(corruption / 2);
  }
  const net = trade - corruption;
  // taux
  let sciR = civ.sci, luxR = civ.lux, taxR = civ.tax;
  if (govId === 'anarchy') { sciR = 0; taxR = 0; luxR = 100; }
  let lux = Math.round(net * luxR / 100);
  let sci = Math.round(net * sciR / 100);
  let tax = net - lux - sci;
  lux += c.specialists * 2;
  // multiplicateurs
  let sciM = 1, taxM = 1;
  if (cityHas(c, 'library')) sciM += 0.5;
  if (cityHas(c, 'university')) sciM += 0.5;
  if (cityHas(c, 'researchlab')) sciM += 0.5;
  if (G.wonders.copernicus === c.id) sciM += 1;
  if (G.wonders.newton === c.id) sciM += 1;
  if (cityHas(c, 'market')) taxM += 0.5;
  if (cityHas(c, 'bank')) taxM += 0.3;
  if (cityHas(c, 'stock')) taxM += 0.3;
  sci = Math.floor(sci * sciM); tax = Math.floor(tax * taxM); lux = Math.floor(lux * taxM);
  if (!civ.human && !civ.barbarian) sci = Math.floor(sci * DIFFICULTY[G.diff].aiScience);
  // production
  let prodM = 1;
  if (cityHas(c, 'factory')) prodM += 0.5;
  if (cityHas(c, 'powerplant') || (cityHas(c, 'factory') && hasWonder(c.owner, 'hoover'))) prodM += 0.25;
  if (G.wonders.pyramids === c.id) prodM += 0.25;
  shields = Math.floor(shields * prodM);
  // entretien des unités
  const { unitCost, foodCost } = unitUpkeep(c);
  // reconversion (Profit / Culture / Recherche) : 50 % des boucliers disponibles
  const convId = c.prod && c.prod.kind === 'convert' && CONVERSIONS[c.prod.id] ? c.prod.id : null;
  const conv = convId ? Math.floor(Math.max(0, shields - unitCost) * CONVERSION_RATE) : 0;
  if (convId === 'culture') lux += conv;
  // bonheur
  const workers = c.size - c.specialists;
  const ncities = civCities(c.owner).length;
  const thr = { anarchy: 6, despotism: 8, monarchy: 10, republic: 14, totalitarianism: 14, democracy: 16 }[govId];
  let base = DIFFICULTY[G.diff].content;
  if (!civ.human) base = 4;
  if (ncities > thr) base -= 1 + Math.floor((ncities - thr) / 8);
  let content = clamp(Math.min(workers, base), 0, workers), unhappy = workers - content, happy = 0;
  // luxe
  let l = lux;
  while (l >= 2) { if (content > 0) { content--; happy++; } else if (unhappy > 0) { unhappy--; content++; } else break; l -= 2; }
  // bâtiments
  const calm = (n) => { const k = Math.min(n, unhappy); unhappy -= k; content += k; };
  if (cityHas(c, 'temple')) calm(hasWonder(c.owner, 'oracle') ? 4 : (civ.techs.includes('mysticism') ? 3 : 2));
  if (cityHas(c, 'courthouse')) calm(1);
  if (cityHas(c, 'colosseum')) calm(3);
  if (cityHas(c, 'cathedral') || hasWonder(c.owner, 'michelangelo')) calm(3);
  if (hasWonder(c.owner, 'gardens')) calm(G.wonders.gardens === c.id ? 2 : 1);
  if (hasWonder(c.owner, 'eiffel')) calm(2);
  // loi martiale
  if (gov.martial) {
    const mil = unitsAt(c.tile).filter(u => u.owner === c.owner && UNIT[u.type].mil && !UNIT[u.type].sea).length;
    calm(Math.min(3, mil));
  }
  // lassitude de guerre (république/démocratie) : unités offensives hors du territoire
  if (govId === 'republic' || govId === 'democracy') {
    let away = 0;
    for (const u of supportedUnits(c)) { const d = UNIT[u.type]; if (d.mil && d.a > 0 && tileOwner(u.tile) !== c.owner) away++; }
    const k = Math.min(away * (govId === 'democracy' ? 2 : 1), content + happy);
    for (let i = 0; i < k; i++) { if (content > 0) { content--; unhappy++; } else if (happy > 0) { happy--; content++; } }
  }
  if (G.wonders.shakespeare === c.id) { content += unhappy; unhappy = 0; }
  if (convId === 'gold') tax += conv;
  if (convId === 'science') sci += conv;
  const disorder = convId === 'culture' ? false : unhappy > happy; // Culture : jamais de révolte
  const foodSurplus = food - c.size * 2 - foodCost;
  let upkeep = 0;
  for (const b of c.buildings) { const bd = BUILD[b]; if (!bd || bd.wonder) continue; let up = bd.upkeep; if (up === 1 && hasWonder(c.owner, 'smith')) up = 0; upkeep += up; }
  const shieldSurplus = shields - unitCost;
  return {
    food, shields, trade, corruption, sci: disorder ? 0 : sci, tax: disorder ? 0 : tax, lux,
    foodSurplus, shieldSurplus: disorder ? Math.min(0, shieldSurplus) : shieldSurplus, unitCost, foodCost,
    happy, content, unhappy, specialists: c.specialists, disorder, upkeep,
    growBox: foodBox(c), sciM, taxM, rawShields: shields, conv, convId,
  };
}
function foodBox(c) { return 8 + c.size * 7 + (c.size > 8 ? (c.size - 8) * 4 : 0); }
function sizeCap(c) { if (!cityHas(c, 'aqueduct')) return 8; if (!cityHas(c, 'sewer')) return 16; return 40; }

function prodCost(p) { return p.kind === 'convert' ? 0 : p.kind === 'unit' ? UNIT[p.id].cost : BUILD[p.id].cost; }
function prodName(p) { return p ? (p.kind === 'convert' ? CONVERSIONS[p.id].name : p.kind === 'unit' ? UNIT[p.id].name : BUILD[p.id].name) : '—'; }
function prodIcon(p) { return p ? (p.kind === 'convert' ? CONVERSIONS[p.id].icon : p.kind === 'unit' ? UNIT[p.id].icon : BUILD[p.id].icon) : ''; }
function canConvert(ci, id) { const cv = CONVERSIONS[id]; return !!cv && G.civs[ci].techs.includes(cv.tech); }
// libellé court d'une reconversion en cours : « Profit · +12 🪙 »
function convLabel(c, st) { const cv = CONVERSIONS[c.prod.id]; return `${cv.name} · +${(st || cityStats(c)).conv} ${cv.unit}`; }
function buyCost(c) {
  const p = c.prod; if (!p || p.kind === 'convert') return 0;
  const total = prodCost(p), rem = Math.max(0, total - c.shields);
  if (rem === 0) return 0;
  let cost = 2 * rem + Math.floor(rem * rem / 20);
  if (p.kind === 'unit') cost *= 1.0; else if (BUILD[p.id].wonder || BUILD[p.id].ship) cost *= 2;
  if (c.shields === 0) cost *= 2;
  return Math.ceil(cost);
}

function canBuildBuilding(c, id, ignoreRes = false) {
  const b = BUILD[id], civ = G.civs[c.owner];
  if (!b) return false;
  if (b.res && !ignoreRes && !cityHas(c, id) && resFree(c.owner)[b.res] <= 0 && !(c.prod && c.prod.id === id)) return false;
  if (b.tech && !civ.techs.includes(b.tech)) return false;
  if (b.ship) return canBuildShip(c, id);
  if (b.wonder) return !G.wonders[id] && !Object.values(G.cities).some(o => o.id !== c.id && o.owner === c.owner && o.prod && o.prod.id === id && false);
  if (cityHas(c, id)) return false;
  if (b.req && !cityHas(c, b.req)) return false;
  if (id === 'palace') return civ.capital !== c.id;
  if (id === 'harbour' || id === 'coastal') return isCoastal(c.tile);
  return true;
}
function buildOptions(c) {
  const units = UNITS.filter(d => canBuildUnit(c.owner, d.id, c)).map(d => ({ kind: 'unit', id: d.id }));
  const blds = BUILDINGS.filter(b => canBuildBuilding(c, b.id)).map(b => ({ kind: 'build', id: b.id }));
  const wds = WONDERS.filter(b => canBuildBuilding(c, b.id)).map(b => ({ kind: 'build', id: b.id }));
  const ship = [SATELLITE, SHIP_PROGRAM, ...SHIP_PARTS].filter(b => canBuildBuilding(c, b.id)).map(b => ({ kind: 'build', id: b.id }));
  return { units, blds, wds, ship };
}

// ---------------------------------------------------------------------------
// Vaisseau spatial
// ---------------------------------------------------------------------------
function shipOf(ci) { return G.civs[ci].ship || { program: false, parts: [], launch: 0 }; }
function shipHas(ci, id) { if (id === SATELLITE.id) return hasSatellite(ci); const s = shipOf(ci); return id === SHIP_PROGRAM.id ? s.program : s.parts.includes(id); }
function shipReady(ci) { const s = shipOf(ci); return !s.launch && s.parts.length >= SHIP_PARTS.length; }
function shipArrival(ci) { const s = shipOf(ci); return s.launch ? s.launch + SHIP_FLIGHT : 0; }
// un exemplaire de chaque, construit dans une seule ville à la fois
function canBuildShip(c, id) {
  const ci = c.owner;
  if (G.civs[ci].barbarian || shipHas(ci, id)) return false;
  if (id === SATELLITE.id) { if (!G.wonders.sputnik) return false; }
  else if (id !== SHIP_PROGRAM.id && !shipOf(ci).program) return false;
  if (c.prod && c.prod.kind === 'build' && c.prod.id === id) return true;
  return !civCities(ci).some(o => o.id !== c.id && o.prod && o.prod.kind === 'build' && o.prod.id === id);
}
function addShipPart(ci, id) {
  if (id === SATELLITE.id) { G.civs[ci].satellite = true; revealAll(ci); return; }
  const civ = G.civs[ci], s = civ.ship = shipOf(ci);
  if (id === SHIP_PROGRAM.id) s.program = true; else if (!s.parts.includes(id)) s.parts.push(id);
}
function launchShip(ci) {
  const civ = G.civs[ci], cap = G.cities[civ.capital];
  if (!shipReady(ci) || !cap || cap.owner !== ci) return false;
  civ.ship.launch = G.turn;
  // tous les peuples sont prévenus : la capitale à prendre est signalée, et les relations se tendent
  for (const o of G.civs) {
    if (o === civ || o.barbarian || !o.alive) continue;
    revealAround(o.idx, cap.tile, 1);
    if (!o.human && o.contact[ci]) o.attitude[ci] = (o.attitude[ci] || 0) - 40;
  }
  EV.emit('shipLaunch', ci, cap);
  return true;
}
// capitale perdue pendant le vol : vaisseau perdu, le Programme spatial reste acquis
function failShip(ci) {
  if (!shipOf(ci).launch) return;
  G.civs[ci].ship = { program: true, parts: [], launch: 0 };
  EV.emit('shipFail', ci);
}
function processShips() {
  for (const civ of G.civs) {
    if (!civ.alive || !shipOf(civ.idx).launch || G.turn < shipArrival(civ.idx)) continue;
    civ.ship = { program: true, parts: [], launch: 0 };
    if (G.over) { EV.emit('shipArrive', civ.idx); continue; } // partie déjà jouée, prolongée pour le plaisir
    G.over = { winner: civ.idx, type: 'space' }; EV.emit('victory', G.over);
  }
}

function changeProduction(c, p) {
  if (!p) return;
  // pénalité de 50 % en changeant de catégorie (unité <-> bâtiment <-> merveille)
  const cat = q => q ? (q.kind === 'convert' ? 'c' : q.kind === 'unit' ? 'u' : BUILD[q.id].wonder || BUILD[q.id].ship ? 'w' : 'b') : null;
  if (c.prod && cat(c.prod) !== cat(p) && c.shields > 0 && !c.changedThisTurn && c.prodTurn !== G.turn) c.shields = Math.floor(c.shields / 2);
  c.prod = p; c.changedThisTurn = true; c.prodTurn = G.turn;
}

function captureCity(c, ci) {
  const old = c.owner, oldCiv = G.civs[old], civ = G.civs[ci];
  const totalSize = civCities(old).reduce((s, x) => s + x.size, 0) || 1;
  const loot = Math.floor(oldCiv.gold * c.size / totalSize);
  oldCiv.gold -= loot; civ.gold += loot;
  const name = c.name;
  // unités soutenues par la ville : dissoutes
  for (const u of supportedUnits(c)) { if (u.owner === old) { const other = civCities(old).find(x => x.id !== c.id); if (other) u.home = other.id; else u.home = 0; } }
  const tile = c.tile;
  if (c.size <= 1 || civ.barbarian && c.size <= 2) {
    // ville trop petite pour être gardée : rasée d'office, avec le butin du pillage
    const spoils = civ.barbarian ? { gold: 0, techs: [] } : razeSpoils(c, ci, old);
    destroyCity(c);
    EV.emit('cityCaptured', { name, from: old, to: ci, destroyed: true, forced: true, loot, spoils, tile });
    checkElimination(old);
    return;
  }
  // savoir conservé dans la ville : une technologie, plus une si la ville est grande, plus une si elle a une bibliothèque ou une université
  const learned = c.buildings.includes('library') || c.buildings.includes('university');
  const techN = Math.min(3, 1 + (c.size >= 5 ? 1 : 0) + (learned ? 1 : 0));
  c.size--;
  c.owner = ci; c.manual = false; c.specialists = 0; c.disorder = 0;
  c.buildings = c.buildings.filter(b => BUILD[b].wonder || (b !== 'palace' && b !== 'courthouse' && rand() > 0.34));
  if (oldCiv.capital === c.id) { failShip(old); oldCiv.capital = 0; const nc = civCities(old)[0]; if (nc) { nc.buildings.push('palace'); oldCiv.capital = nc.id; } }
  c.shields = 0; c.prod = { kind: 'unit', id: bestUnitFor(ci, 'def', c) };
  c.capture = { from: old, techN: civ.barbarian ? 0 : techN }; // choix en attente : annexer ou raser
  autoAssign(c);
  computeTerritory(); markVisDirty();
  revealAround(ci, tile, 2);
  if (hasWonder(ci, 'sputnik')) revealAll(ci);
  if (civ.human) {
    // le joueur choisit dans une fenêtre (UI) ; à défaut, la ville est annexée à la fin du tour
    EV.emit('cityCaptured', { name, from: old, to: ci, destroyed: false, choice: true, loot, city: c, tile, preview: capturePreview(c) });
  } else {
    const mode = aiCaptureChoice(c, ci);
    const res = resolveCapture(c, mode);
    EV.emit('cityCaptured', { name, from: old, to: ci, destroyed: mode === 'raze', loot, spoils: res, city: c, tile });
  }
  checkElimination(old);
}
// Technologies de l'ancien propriétaire que le vainqueur ne connaît pas encore
function captureTechPool(ci, from) {
  const civ = G.civs[ci], o = G.civs[from];
  if (!o || civ.barbarian || o.barbarian) return [];
  return shuffle(o.techs.filter(x => !civ.techs.includes(x)));
}
// Or tiré du pillage : 10 par habitant + le quart de la valeur des bâtiments (hors merveilles)
function razeGold(c) {
  let v = c.size * 10;
  for (const b of c.buildings) { const bd = BUILD[b]; if (bd && !bd.wonder && b !== 'palace') v += Math.floor(bd.cost / 4); }
  return v;
}
function razeSpoils(c, ci, from) {
  const gold = razeGold(c); G.civs[ci].gold += gold;
  const pool = captureTechPool(ci, from);
  const techs = pool.length && rand() < 0.5 ? [pool[0]] : [];
  for (const t of techs) grantTech(ci, t, 'pillage');
  return { gold, techs };
}
// Ce que rapporterait chaque choix (pour la fenêtre du joueur)
function capturePreview(c) {
  const cap = c.capture || {};
  const pool = captureTechPool(c.owner, cap.from);
  return { annexTechs: Math.min(pool.length, cap.techN || 0), razeGold: razeGold(c), razeTech: pool.length > 0, wonders: Object.keys(G.wonders).filter(w => G.wonders[w] === c.id).length };
}
// Applique le choix : 'annex' (on garde la ville et ses savants) ou 'raze' (or + une chance sur deux de découvrir une technologie)
function resolveCapture(c, mode) {
  const cap = c.capture; if (!cap) return null;
  delete c.capture;
  const ci = c.owner;
  if (mode === 'raze') {
    const res = razeSpoils(c, ci, cap.from);
    destroyCity(c);
    return { mode, ...res };
  }
  const techs = captureTechPool(ci, cap.from).slice(0, cap.techN || 0);
  for (const t of techs) grantTech(ci, t, 'conquête');
  return { mode: 'annex', gold: 0, techs };
}
// IA : garde les villes utiles, rase les petites villes en terre lointaine (surtout si elle est belliqueuse)
function aiCaptureChoice(c, ci) {
  const civ = G.civs[ci];
  if (civ.barbarian) return 'annex';
  const own = civCities(ci).filter(x => x.id !== c.id);
  const far = !own.length ? false : Math.min(...own.map(x => MAP.dist(x.tile, c.tile))) > 8;
  if (c.size <= 2 && far && rand() < 0.3 + (civ.aggression || 0) * 0.4) return 'raze';
  return 'annex';
}
// Prises restées sans réponse (fenêtre fermée, partie rechargée) : annexion
function settlePendingCaptures(ci) {
  for (const c of civCities(ci)) if (c.capture) {
    const res = resolveCapture(c, 'annex');
    EV.emit('captureResolved', { city: c, res });
  }
}
function destroyCity(c) {
  G._cgrid[c.tile] = 0;
  for (const u of supportedUnits(c)) u.home = 0;
  for (const w of Object.keys(G.wonders)) if (G.wonders[w] === c.id) G.wonders[w] = -1; // merveille perdue
  const civ = G.civs[c.owner];
  delete G.cities[c.id];
  if (civ.capital === c.id) { failShip(c.owner); civ.capital = 0; const nc = civCities(c.owner)[0]; if (nc) { nc.buildings.push('palace'); civ.capital = nc.id; } }
  computeTerritory(); markVisDirty();
}
function checkElimination(ci) {
  const civ = G.civs[ci];
  if (!civ.alive || civ.barbarian) return;
  if (civCities(ci).length) return;
  if (civUnits(ci).some(u => UNIT[u.type].flags.has('settle')) && G.turn < 10) return;
  if (civUnits(ci).some(u => UNIT[u.type].flags.has('settle')) && civ.firstCityTurn === 0) return;
  civ.alive = false;
  for (const u of civUnits(ci)) killUnit(u, 'eliminated');
  EV.emit('eliminated', ci);
  checkVictory();
}

// ---------------------------------------------------------------------------
// Science
// ---------------------------------------------------------------------------
function techCost(ci) {
  const n = G.civs[ci].techs.length;
  let c = 20 + 8 * n + 0.95 * n * n;
  // diffusion : technologies déjà connues par d'autres civilisations, moins chères
  return Math.round(c);
}
function researchable(ci) {
  const civ = G.civs[ci];
  return TECHS.filter(t => !civ.techs.includes(t.id) && t.req.every(r => civ.techs.includes(r)));
}
// ouvriers → ingénieurs (unités et productions en cours) ; renvoie le nombre d'unités converties
function workersToEngineers(ci) {
  let n = 0;
  for (const u of Object.values(G.units)) if (u.owner === ci && u.type === 'workers') { u.type = 'engineers'; u.hp = UNIT.engineers.hp; n++; }
  for (const c of Object.values(G.cities)) if (c.owner === ci && c.prod && c.prod.id === 'workers') c.prod.id = 'engineers';
  return n;
}
function grantTech(ci, id, source) {
  const civ = G.civs[ci];
  if (civ.techs.includes(id)) return;
  civ.techs.push(id);
  if (civ.researching === id) { civ.researching = null; }
  EV.emit('tech', ci, id, source);
  // révolution industrielle : tous les ouvriers deviennent des ingénieurs (deux fois plus rapides)
  if (id === UNIT.engineers.tech) {
    const n = workersToEngineers(ci);
    if (n) EV.emit('engineers', ci, n);
  }
  // révolution possible
  if (!civ.human && ['monarchy', 'republic', 'democracy', 'conscription'].includes(id)) aiConsiderGov(ci);
}
function techRate(ci) { return civCities(ci).reduce((s, c) => s + cityStats(c).sci, 0); }

// ---------------------------------------------------------------------------
// Gouvernement
// ---------------------------------------------------------------------------
function startRevolution(ci, target) {
  const civ = G.civs[ci];
  civ.targetGov = target;
  civ.anarchy = civ.human ? 2 : 1;
  if (hasWonder(ci, 'statue')) civ.anarchy = 0;
  normalizeRates(civ);
  EV.emit('revolution', ci);
}
function normalizeRates(civ) {
  const max = GOVS[civ.anarchy > 0 ? 'despotism' : civ.gov].maxRate;
  civ.tax = clamp(civ.tax, 0, max); civ.lux = clamp(civ.lux, 0, max); civ.sci = clamp(civ.sci, 0, max);
  let tot = civ.tax + civ.lux + civ.sci;
  while (tot !== 100) {
    if (tot < 100) { if (civ.tax < max) civ.tax += Math.min(max - civ.tax, 100 - tot); else if (civ.sci < max) civ.sci += Math.min(max - civ.sci, 100 - tot); else civ.lux += 100 - tot; }
    else { if (civ.lux > 0) civ.lux -= Math.min(civ.lux, tot - 100); else if (civ.tax > 0) civ.tax -= Math.min(civ.tax, tot - 100); else civ.sci -= tot - 100; }
    tot = civ.tax + civ.lux + civ.sci;
  }
}

// ---------------------------------------------------------------------------
// Travaux
// ---------------------------------------------------------------------------
function workOptions(u) {
  const def = UNIT[u.type], sea = def.flags.has('seawork');
  if ((!def.flags.has('work') && !sea) || u.carriedBy) return [];
  const t = G.tiles[u.tile], civ = G.civs[u.owner], out = [];
  // Bateau-atelier : uniquement une plateforme marine, sur l'océan de son propre territoire
  if (sea) return t.t === 'ocean' && !t.mine && !cityAt(u.tile) && civ.techs.includes(MARINE_TECH) && tileOwner(u.tile) === u.owner ? ['mine'] : [];
  if (t.t === 'ocean') return out;
  if (!t.road && WORK_TIME.road[t.t]) out.push('road');
  if (t.road && !t.rail && WORK_TIME.rail[t.t] && civ.techs.includes('railroad') && !cityAt(u.tile) && resSupply(u.owner).coal > 0) out.push('rail');
  // irrigation : près de l'eau, ou partout par un canal une fois la Construction connue
  if (!t.irr && WORK_TIME.irr[t.t] && !cityAt(u.tile) && (hasWaterAccess(u.tile) || civ.techs.includes(CANAL_TECH))) out.push('irr');
  // champs cultivés : retour des ouvriers sur une case déjà irriguée (ou une ville), à l'ère industrielle
  if (!t.farm && WORK_TIME.farm[t.t] && (t.irr || cityAt(u.tile)) && civ.techs.includes(FARM_TECH)) out.push('farm');
  if (!t.mine && WORK_TIME.mine[t.t] && !cityAt(u.tile)) out.push('mine');
  if (WORK_TIME.clear[t.t] && !cityAt(u.tile)) out.push('clear');
  return out;
}
function hasWaterAccess(tile) {
  const t = G.tiles[tile]; if (t.river) return true;
  for (const d of [1, 3, 5, 7]) { const n = MAP.neighbor(tile, d); if (n < 0) continue; const tn = G.tiles[n]; if (tn.t === 'ocean' || tn.river || tn.irr || (cityAt(n) && false)) return true; }
  return false;
}
function workTime(kind, ter, tile, ci, idx) {
  let n = (WORK_TIME[kind] && WORK_TIME[kind][ter]) || 99;
  // canal : irriguer loin de l'eau prend deux fois plus de temps
  if (kind === 'irr' && idx != null && !hasWaterAccess(idx)) n *= 2;
  // une route sur une rivière demande un pont : deux fois plus long sans la technologie Ponts
  if (kind === 'road' && tile && tile.river && ci != null && !G.civs[ci].techs.includes('bridges')) n *= 2;
  return n;
}
// vitesse de travail : 2 par tour pour les ingénieurs, 1 sinon
function workRate(u) { return UNIT[u.type].flags.has('fastwork') ? 2 : 1; }
function startWork(u, kind) {
  u.work = { kind, prog: 0 }; if (!u.order || u.order.type !== 'autowork') u.order = null; u.fort = 0; u.mv = 0;
}
function progressWork(u) {
  const t = G.tiles[u.tile];
  const need = workTime(u.work.kind, t.t, t, u.owner, u.tile);
  // les ouvriers vétérans ou multiples accélèrent : on additionne les ouvriers sur la case
  u.work.prog += workRate(u);
  const helpers = unitsAt(u.tile).filter(x => x !== u && x.owner === u.owner && x.work && x.work.kind === u.work.kind);
  const total = u.work.prog + helpers.reduce((s, h) => s + h.work.prog, 0);
  if (total >= need) {
    const k = u.work.kind;
    if (k === 'road') t.road = 1;
    else if (k === 'rail') t.rail = 1;
    else if (k === 'irr') { t.irr = 1; t.mine = 0; }
    else if (k === 'farm') t.farm = 1;
    else if (k === 'mine') { t.mine = 1; t.irr = 0; t.farm = 0; }
    else if (k === 'clear') { t.t = t.t === 'forest' ? 'plains' : 'grass'; t.sp = -1; t.irr = 0; t.mine = 0; t.farm = 0; }
    resDirty();
    for (const h of [u, ...helpers]) { h.work = null; }
    EV.emit('workDone', u.tile, k, u.owner);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Fin de tour
// ---------------------------------------------------------------------------
function processCity(c) {
  const civ = G.civs[c.owner];
  if (civ.techs.includes('railroad')) G.tiles[c.tile].rail = 1;
  autoAssign(c);
  let st = cityStats(c);
  // une répartition manuelle qui mène à la famine est abandonnée
  if (c.manual && st.foodSurplus < 0 && c.food + st.foodSurplus < 0) { c.manual = false; autoAssign(c); st = cityStats(c); if (civ.human) EV.emit('governor', c); }
  // désordre : l'IA ajuste en créant des artistes
  if (st.disorder && (!civ.human || c.autoHappy !== false)) {
    for (let k = 0; k < c.size && st.disorder; k++) {
      if (c.worked.length === 0) break;
      // retirer la case la moins productive
      c.worked.sort((a, b) => sum3(tileYield(b, c)) - sum3(tileYield(a, c)));
      c.worked.pop(); c.specialists++; c.manual = c.manual || false;
      st = cityStats(c);
    }
  }
  const wasDisorder = c.disorder;
  c.disorder = st.disorder ? (c.disorder || 0) + 1 : 0;
  if (st.disorder && civ.human) EV.emit('disorder', c);
  if (!st.disorder && wasDisorder && civ.human) EV.emit('orderRestored', c);
  civ.gold += st.tax - st.upkeep;
  civ.bulbs += st.sci;
  // nourriture
  c.food += st.foodSurplus;
  if (c.food >= st.growBox) {
    if (c.size >= sizeCap(c)) { c.food = st.growBox; if (civ.human && c.size === sizeCap(c)) EV.emit('needAqueduct', c); }
    else {
      c.size++; c.food = cityHas(c, 'granary') ? Math.floor(foodBox(c) / 2) : 0;
      c.food = Math.min(c.food, foodBox(c) - 1);
      autoAssign(c);
      if (c.size >= 8 && c.size - 1 < 8) computeTerritory();
    }
  } else if (c.food < 0) {
    // famine : un colon soutenu est dissous en priorité
    const set = supportedUnits(c).find(u => UNIT[u.type].flags.has('settle'));
    if (set) { killUnit(set, 'famine'); EV.emit('famine', c, true); c.food = 0; }
    else if (c.size > 1) { c.size--; c.food = Math.floor(foodBox(c) / 3); autoAssign(c); EV.emit('famine', c, false); }
    else c.food = 0;
  }
  // production
  // production entièrement absorbée par l'entretien des unités : prévenir le joueur (au plus tous les 5 tours)
  if (civ.human && st.unitCost > 0 && st.shieldSurplus <= 0 && !st.disorder && G.turn - (c.stallWarn || -99) >= 5) { c.stallWarn = G.turn; EV.emit('upkeepStall', c, st); }
  if (st.shieldSurplus < 0) {
    // impossible de soutenir les unités : dissoudre une unité
    const u = supportedUnits(c).find(x => !UNIT[x.type].flags.has('settle'));
    if (u) { killUnit(u, 'upkeep'); EV.emit('disbanded', c, u); }
  } else if (!(c.prod && c.prod.kind === 'convert')) c.shields += st.shieldSurplus;
  c.changedThisTurn = false;
  if (c.prod && c.prod.kind === 'convert') {
    // reconversion : l'or / la science ont déjà été comptés via cityStats ; rien n'est construit
    if (!canConvert(c.owner, c.prod.id)) c.prod = civ.human ? null : aiChooseProduction(c);
    return;
  }
  if (!c.prod) c.prod = defaultProduction(c);
  const p = c.prod;
  if (p.kind === 'build' && BUILD[p.id].wonder && G.wonders[p.id]) {
    if (p.id === 'sputnik' && canBuildBuilding(c, SATELLITE.id)) { // devancé : le chantier continue, sans perte
      c.prod = { kind: 'build', id: SATELLITE.id }; EV.emit('satelliteSwitch', c); return;
    }
    EV.emit('wonderLost', c, p.id);
    c.prod = civ.human ? null : aiChooseProduction(c);
    if (!c.prod) c.prod = { kind: 'unit', id: bestUnitFor(c.owner, 'def', c) };
    return;
  }
  if (p.kind === 'build' && BUILD[p.id].ship && shipHas(c.owner, p.id)) { // déjà livré par une autre ville
    EV.emit('wonderLost', c, p.id);
    c.prod = civ.human ? null : aiChooseProduction(c);
    return;
  }
  const cost = prodCost(p) * (civ.human || civ.barbarian ? 1 : DIFFICULTY[G.diff].aiBonus === 1 ? 1 : 1 / DIFFICULTY[G.diff].aiBonus);
  if (c.shields >= cost && !hasResourceFor(c.owner, p)) {
    if (civ.human) EV.emit('needResource', c, prodResource(p));
    else c.prod = aiChooseProduction(c);
    return;
  }
  if (c.shields >= cost) {
    if (p.kind === 'unit') {
      const d = UNIT[p.id];
      if (d.flags.has('settle') && c.size < 2) { if (civ.human) EV.emit('cantBuildSettlers', c); return; }
      c.shields -= Math.round(cost);
      const vet = (cityHas(c, 'barracks') && !d.sea) || (hasWonder(c.owner, 'suntzu') && !d.sea) || (d.sea && hasWonder(c.owner, 'lighthouse'));
      const u = createUnit(c.owner, p.id, c.tile, c.id, vet);
      if (d.flags.has('settle')) { c.size--; autoAssign(c); }
      EV.emit('built', c, p, u);
      if (!civ.human) c.prod = aiChooseProduction(c);
    } else {
      const b = BUILD[p.id];
      if (!b.wonder && cityHas(c, p.id)) { c.prod = null; return; }
      c.shields -= Math.round(cost);
      if (b.wonder) {
        G.wonders[p.id] = c.id;
        if (p.id === 'darwin') { for (let k = 0; k < 2; k++) { const r = researchable(c.owner); if (r.length) grantTech(c.owner, (civ.researching && r.find(t => t.id === civ.researching) ? civ.researching : pick(r).id), 'Darwin'); } }
        if (p.id === 'sputnik') revealAll(c.owner);
      } else if (b.ship) {
        addShipPart(c.owner, p.id);
        if (!civ.human) launchShip(c.owner); // sans effet tant qu'il manque un composant
      } else {
        if (p.id === 'palace') { for (const oc of civCities(c.owner)) oc.buildings = oc.buildings.filter(x => x !== 'palace'); civ.capital = c.id; }
        c.buildings.push(p.id);
      }
      EV.emit('built', c, p);
      c.prod = civ.human ? suggestNext(c) : aiChooseProduction(c);
    }
  }
}
function sum3(a) { return a[0] * 1.5 + a[1] + a[2] * 0.7; }
function suggestNext(c) {
  // après un bâtiment : l'humain doit choisir, on propose une unité défensive par défaut (le joueur est notifié)
  return null;
}

function endCivTurn(ci) {
  const civ = G.civs[ci];
  if (!civ.alive) return;
  for (const c of civCities(ci)) processCity(c);
  // or négatif : vendre un bâtiment
  if (civ.gold < 0) {
    for (const c of civCities(ci)) {
      const b = c.buildings.find(x => !BUILD[x].wonder && x !== 'palace' && BUILD[x].upkeep > 0);
      if (b) { c.buildings = c.buildings.filter(x => x !== b); civ.gold += BUILD[b].cost; EV.emit('sold', c, b); break; }
    }
    if (civ.gold < 0) civ.gold = 0;
  }
  // science
  if (!civ.barbarian) {
    if (!civ.researching || civ.techs.includes(civ.researching)) {
      civ.researching = null;
      if (!civ.human) civ.researching = aiPickTech(ci);
    }
    const cost = techCost(ci);
    if (civ.researching && civ.bulbs >= cost) {
      civ.bulbs -= cost;
      const t = civ.researching;
      grantTech(ci, t, 'research');
      civ.researching = civ.human ? null : aiPickTech(ci);
    }
    // Grande Bibliothèque
    if (hasWonder(ci, 'library_w')) {
      const counts = {};
      for (const o of G.civs) if (o !== civ && o.alive && !o.barbarian) for (const t of o.techs) counts[t] = (counts[t] || 0) + 1;
      for (const t in counts) if (counts[t] >= 2 && !civ.techs.includes(t) && TECH[t].req.every(r => civ.techs.includes(r))) { grantTech(ci, t, 'Grande Bibliothèque'); break; }
    }
  }
  // Léonard
  if (hasWonder(ci, 'leonardo')) {
    for (const u of civUnits(ci)) {
      const d = UNIT[u.type];
      if (d.obs && UNIT[d.obs].tech && civ.techs.includes(UNIT[d.obs].tech)) {
        const nt = upgradeTarget(ci, u.type);
        if (!upgradeResOk(u, nt)) continue;
        const old = u.type; u.type = nt; u.hp = UNIT[nt].hp;
        EV.emit('upgraded', u, old); break;
      }
    }
  }
  // anarchie
  if (civ.anarchy > 0) {
    civ.anarchy--;
    if (civ.anarchy === 0 && civ.targetGov) { civ.gov = civ.targetGov; civ.targetGov = null; normalizeRates(civ); EV.emit('newGov', ci); if (!civ.human) { civ.sci = GOVS[civ.gov].maxRate; civ.lux = 0; civ.tax = 100 - civ.sci; normalizeRates(civ); } }
  }
}

function startTurnUnits(ci) {
  for (const u of civUnits(ci)) {
    const d = UNIT[u.type];
    // soins
    const max = d.hp;
    if (u.hp < max && u.mv === maxMoves(u)) {
      const c = cityAt(u.tile);
      let h = Math.ceil(max * 0.1);
      if (c && c.owner === ci) h = cityHas(c, 'barracks') ? max : Math.ceil(max / 3);
      else if (u.fort) h = Math.ceil(max * 0.2);
      u.hp = Math.min(max, u.hp + h);
    }
    // travaux
    if (u.work) progressWork(u);
    u.mv = maxMoves(u); u.railSteps = 0;
    if (u.work) u.mv = 0;
    u.done = false;
    // trirème qui finit son tour en haute mer : 60 % de risque de naufrage (aucun sur les hauts-fonds ; Phare = aucun risque)
    if (atRisk(u) && rand() < 0.6) {
      EV.emit('shipLost', u, cargoOf(u).length);
      killUnit(u, 'lost');
    }
  }
}

function computeScore(ci) {
  const civ = G.civs[ci];
  let s = 0;
  for (const c of civCities(ci)) {
    const st = cityStats(c);
    s += st.content + st.happy * 2 + c.specialists;
  }
  s += civ.techs.length * 2;
  s += Object.keys(G.wonders).filter(w => hasWonder(ci, w)).length * 5;
  civ.score = s;
  return s;
}

function checkVictory() {
  if (G.over) return;
  const majors = G.civs.filter(c => !c.barbarian);
  const alive = majors.filter(c => c.alive);
  if (!G.civs[G.human].alive) { G.over = { winner: null, type: 'defeat' }; EV.emit('victory', G.over); return; }
  if (alive.length === 1) { G.over = { winner: alive[0].idx, type: 'conquest' }; EV.emit('victory', G.over); return; }
  if (G.turn >= maxTurn()) {
    alive.forEach(c => computeScore(c.idx));
    const best = alive.reduce((a, b) => a.score >= b.score ? a : b);
    G.over = { winner: best.idx, type: 'score' }; EV.emit('victory', G.over);
  }
}

// Barbares : niveau d'agressivité de la partie (« Normaux » pour les anciennes sauvegardes)
function barbLevel() { return BARB_LEVELS[(G.opts && G.opts.barb) ?? 2] || BARB_LEVELS[2]; }
// Barbares : apparitions périodiques
function spawnBarbarians() {
  const lvl = barbLevel();
  if (!lvl.every || G.turn < lvl.start || G.turn % lvl.every !== 0) return;
  const majors = G.civs.filter(c => c.alive && !c.barbarian);
  const target = pick(majors); if (!target) return;
  const cs = civCities(target.idx); if (!cs.length) return;
  const city = pick(cs);
  // trouver une case de terre non vue proche, en bordure : une seule ville (tous peuples confondus)
  // à moins de BARB_FRONTIER cases — jamais dans une enclave au cœur d'un empire
  const allCities = Object.values(G.cities);
  const frontier = j => allCities.filter(c => MAP.dist(c.tile, j) < BARB_FRONTIER).length <= 1;
  const ring = MAP.inRadius(city.tile, 5).filter(j => MAP.dist(j, city.tile) >= 4 && isLand(j) && !unitsAt(j).length && !cityAt(j) && !visibility(target.idx)[j] && frontier(j));
  if (!ring.length) return;
  const spot = pick(ring);
  const era = target.techs.length;
  const type = era > 40 ? 'riflemen' : era > 28 ? 'musketeers' : era > 14 ? 'knights' : era > 6 ? 'legion' : 'horsemen';
  const n = 2 + lvl.extra + Math.min(3, Math.floor(G.turn / 80));
  for (let k = 0; k < n; k++) createUnit(G.barb, k === 0 && era > 10 ? 'catapult' : type, spot, 0, chance(0.3));
  EV.emit('barbarians', target.idx, spot);
}

// Tour complet après la fin du tour du joueur
async function runEndTurn() {
  const human = G.human;
  settlePendingCaptures(human);
  // IA
  for (const civ of G.civs) {
    if (civ.idx === human || !civ.alive) continue;
    try { await aiTurn(civ.idx); } catch (e) { console.error('AI error', e); }
  }
  // fin de tour : villes, science
  for (const civ of G.civs) {
    if (!civ.alive) continue;
    try { endCivTurn(civ.idx); } catch (e) { console.error('end civ', e); }
  }
  spawnBarbarians();
  try { processDeals(); } catch (e) { console.error('deals', e); }
  G.turn++;
  for (const civ of G.civs) if (civ.alive) startTurnUnits(civ.idx);
  for (const civ of G.civs) if (civ.alive && !civ.barbarian) checkElimination(civ.idx);
  for (const civ of G.civs) if (civ.alive) computeScore(civ.idx);
  markVisDirty();
  processShips(); // avant le décompte final : une arrivée au dernier tour l'emporte
  checkVictory();
  aiDiplomacy();
  EV.emit('turnStart', G.turn);
}
