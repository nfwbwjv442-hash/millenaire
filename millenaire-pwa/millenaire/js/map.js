'use strict';
// ============================================================================
//  Carte : géométrie isométrique décalée, génération procédurale
// ============================================================================

// --- RNG déterministe -------------------------------------------------------
function mulberry32(a) {
  const f = function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  f.state = () => a | 0; // état courant, sauvegardé avec la partie (mulberry32(état) reprend la même suite)
  return f;
}
let RNG = mulberry32(Date.now() & 0xffffffff);
const rand = () => RNG();
const randInt = (n) => Math.floor(RNG() * n);
const pick = (arr) => arr[Math.floor(RNG() * arr.length)];
const chance = (p) => RNG() < p;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// --- Géométrie --------------------------------------------------------------
// Les tuiles sont stockées en grille décalée (col, row) de W x H.
// Coordonnées « diamant » (a, b) : écran x = (a-b)*TW/2, y = (a+b)*TH/2.
const DIRS = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]; // N, NE, E, SE, S, SW, W, NW
const DIR_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const MAP = {
  W: 0, H: 0, N: 0,
  A: null, B: null, nb: null, radius: null,
  init(W, H) {
    this.W = W; this.H = H; this.N = W * H;
    this.A = new Int32Array(this.N); this.B = new Int32Array(this.N);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, o = r & 1;
      this.A[i] = (r + 2 * c + o) / 2; this.B[i] = (r - 2 * c - o) / 2;
    }
    this.nb = new Int32Array(this.N * 8).fill(-1);
    for (let i = 0; i < this.N; i++) for (let d = 0; d < 8; d++) this.nb[i * 8 + d] = this.fromD(this.A[i] + DIRS[d][0], this.B[i] + DIRS[d][1]);
    // rayon de ville : « croix grasse » de 21 cases (diamant 5x5 sans les coins)
    this.cityOffsets = [];
    for (let da = -2; da <= 2; da++) for (let db = -2; db <= 2; db++) {
      if (Math.abs(da) === 2 && Math.abs(db) === 2) continue;
      this.cityOffsets.push([da, db, Math.max(Math.abs(da), Math.abs(db))]);
    }
    this.cityOffsets.sort((p, q) => p[2] - q[2]);
  },
  fromD(a, b) {
    const r = a + b;
    if (r < 0 || r >= this.H) return -1;
    const o = r & 1;
    let c = (a - b - o) / 2;
    c = ((c % this.W) + this.W) % this.W;
    return r * this.W + c;
  },
  col(i) { return i % this.W; },
  row(i) { return (i / this.W) | 0; },
  neighbor(i, d) { return this.nb[i * 8 + d]; },
  neighbors(i) { const out = []; for (let d = 0; d < 8; d++) { const n = this.nb[i * 8 + d]; if (n >= 0) out.push(n); } return out; },
  // les 4 voisins par arête (NE, SE, SW, NW) -> directions 1,3,5,7
  dist(i, j) {
    const da = this.A[j] - this.A[i], db = this.B[j] - this.B[i], W = this.W;
    let best = 1e9;
    for (let k = -1; k <= 1; k++) best = Math.min(best, Math.max(Math.abs(da + k * W), Math.abs(db - k * W)));
    return best;
  },
  // delta diamant le plus court (pour orientation / rayon)
  delta(i, j) {
    const da = this.A[j] - this.A[i], db = this.B[j] - this.B[i], W = this.W;
    let best = null, bd = 1e9;
    for (let k = -1; k <= 1; k++) { const x = da + k * W, y = db - k * W, d = Math.max(Math.abs(x), Math.abs(y)); if (d < bd) { bd = d; best = [x, y]; } }
    return best;
  },
  cityTiles(i) {
    const out = [];
    for (const [da, db] of this.cityOffsets) { const t = this.fromD(this.A[i] + da, this.B[i] + db); if (t >= 0) out.push(t); }
    return out;
  },
  inRadius(i, r) {
    const out = [];
    for (let da = -r; da <= r; da++) for (let db = -r; db <= r; db++) { const t = this.fromD(this.A[i] + da, this.B[i] + db); if (t >= 0) out.push(t); }
    return out;
  },
  // position monde (pixels, échelle de base) du centre de la tuile
  worldX(i, TW) { const r = this.row(i), c = this.col(i); return c * TW + (r & 1) * TW / 2 + TW / 2; },
  worldY(i, TH) { return this.row(i) * TH / 2 + TH / 2; },
};

// --- Bruit de valeur 3D (pour carte cylindrique sans couture) --------------
function makeNoise(seed) {
  const perm = new Uint8Array(512), rnd = mulberry32(seed);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const vals = new Float32Array(256); for (let i = 0; i < 256; i++) vals[i] = rnd();
  const fade = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const v = (x, y, z) => vals[perm[(perm[(perm[x & 255] + y) & 511] + z) & 511]];
  function n3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
    const x0 = lerp(v(xi, yi, zi), v(xi + 1, yi, zi), xf), x1 = lerp(v(xi, yi + 1, zi), v(xi + 1, yi + 1, zi), xf);
    const x2 = lerp(v(xi, yi, zi + 1), v(xi + 1, yi, zi + 1), xf), x3 = lerp(v(xi, yi + 1, zi + 1), v(xi + 1, yi + 1, zi + 1), xf);
    return lerp(lerp(x0, x1, yf), lerp(x2, x3, yf), zf);
  }
  return function fbm(x, y, z, oct = 5) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += a * n3(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  };
}

// --- Génération ------------------------------------------------------------
// Masses de terre : centres d'îles ou de continents, placés loin les uns des autres.
// Chaque case appartient à la masse la plus « forte » ; le relief vient du bruit.
let LAST_ISLANDS = null;
function placeLandmasses(mode, civs, seed) {
  const rnd = mulberry32(seed ^ 0x2f6b), N = MAP.N;
  const list = [];
  if (mode === 'archipel') {
    // une grande île par peuple (de quoi fonder 4 à 6 villes), quelques îles libres et des îlots
    const big = civs + 1 + Math.floor(rnd() * 2), small = civs + Math.floor(rnd() * 3);
    for (let k = 0; k < big; k++) list.push(1.0 + rnd() * 0.3);
    for (let k = 0; k < small; k++) list.push(0.3 + rnd() * 0.2);
  } else {
    const big = civs <= 3 ? 2 : civs <= 6 ? 2 + Math.floor(rnd() * 2) : 3;
    for (let k = 0; k < big; k++) list.push(2.2 + rnd() * 0.9);
    for (let k = 0; k < 3 + Math.floor(rnd() * 3); k++) list.push(0.45 + rnd() * 0.3);
  }
  // échelle : rayon de base pour que la somme des surfaces corresponde à la carte
  const base = Math.sqrt(N / list.reduce((s, w) => s + w * w * 4, 0)) * 0.95;
  const centers = [];
  for (const w of list) {
    const r = Math.max(2, w * base);
    let placed = false;
    for (let sep = 1.15; sep > 0.45 && !placed; sep -= 0.1) {
      for (let tries = 0; tries < 400; tries++) {
        const i = Math.floor(rnd() * N), row = MAP.row(i);
        const margin = Math.min(MAP.H * 0.2, 4 + r * 0.8);
        if (row < margin || row > MAP.H - 1 - margin) continue;
        if (centers.every(c => MAP.dist(c.i, i) >= (c.r + r) * sep + 2)) { centers.push({ i, r }); placed = true; break; }
      }
    }
  }
  return centers;
}

function generateMap(opts) {
  const { W, H, seed, landPct = 0.36, mode = 'continents', civs = 5 } = opts;
  MAP.init(W, H);
  const N = W * H;
  const noise = makeNoise(seed), noise2 = makeNoise(seed + 77), noise3 = makeNoise(seed + 991);
  const elev = new Float32Array(N), temp = new Float32Array(N), wet = new Float32Array(N);
  // archipels : petites îles construites une à une (buildIslands) ; continents : masses de terre
  const blobs = mode === 'continents';
  const centers = blobs ? placeLandmasses(mode, civs, seed) : [];
  const owner = new Int16Array(N).fill(-1), relief = new Float32Array(N);
  const R = W / (2 * Math.PI); // rayon du cylindre (en cases)
  const freq = mode === 'archipel' ? 0.16 : mode === 'pangee' ? 0.07 : 0.1;
  for (let i = 0; i < N; i++) {
    const r = MAP.row(i), c = MAP.col(i);
    const x = c + (r & 1) * 0.5, y = r * 0.5;
    const ang = x / W * Math.PI * 2;
    const cx = Math.cos(ang) * R, cz = Math.sin(ang) * R;
    let e = noise(cx * freq + 10, y * freq, cz * freq + 10, 6);
    relief[i] = e;
    if (blobs) {
      // distance à la masse de terre la plus proche (relative à son rayon) + côtes découpées par le bruit
      let best = -9, bo = -1;
      for (let k = 0; k < centers.length; k++) { const dd = MAP.delta(centers[k].i, i), v = 1 - Math.hypot(dd[0], dd[1]) / (centers[k].r * 1.15); if (v > best) { best = v; bo = k; } }
      owner[i] = bo;
      e = best + (e - 0.5) * (mode === 'archipel' ? 0.9 : 1.1);
    }
    // relief : bosses de continents
    const lat = Math.abs((r / (H - 1)) * 2 - 1);
    if (mode === 'pangee') {
      const cxm = Math.cos(ang - 1.2) * 0.5 + 0.5; e = e * 0.75 + cxm * 0.25;
    }
    e -= Math.pow(lat, 3) * 0.35; // moins de terres aux pôles
    elev[i] = e;
    temp[i] = 1 - lat + (noise2(cx * 0.12, y * 0.12, cz * 0.12, 3) - 0.5) * 0.35;
    const fq = mode === 'archipel' ? 2.4 : 1; // îles : climat plus varié
    wet[i] = noise3(cx * 0.11 * fq + 5, y * 0.11 * fq + 3, cz * 0.11 * fq, 4);
  }
  // seuil pour % de terres
  const sorted = Array.from(elev).sort((a, b) => a - b);
  const sea = sorted[Math.floor(N * (1 - landPct))];
  const rndA = mulberry32(seed ^ 0x9e3779b9);
  const islands = mode === 'archipel' ? buildIslands(W, H, elev, rndA, civs, landPct) : null;
  const land = islands ? islands.mask : Uint8Array.from(elev, e => e >= sea ? 1 : 0);
  const landVals = Array.from(blobs ? relief : elev).filter((v, i) => land[i]).sort((a, b) => a - b);
  const mountT = landVals[Math.floor(landVals.length * (islands ? 0.95 : 0.92))];
  const hillT = landVals[Math.floor(landVals.length * (islands ? 0.84 : 0.80))];
  const lowT = landVals[Math.floor(landVals.length * 0.12)];

  const tiles = new Array(N);
  for (let i = 0; i < N; i++) {
    const e = elev[i], t = temp[i], w = wet[i];
    const r = MAP.row(i);
    let ter;
    const rv = blobs ? relief[i] : e;
    if (!land[i]) ter = 'ocean';
    else if (rv >= mountT) ter = 'mount';
    else if (rv >= hillT) ter = t < 0.18 ? 'tundra' : 'hills';
    else if (t < 0.1) ter = 'glacier';
    else if (t < 0.22) ter = w > 0.55 ? 'forest' : 'tundra';
    else if (t > 0.78 && w < 0.42) ter = 'desert';
    else if (t > 0.74 && w > 0.6) ter = 'jungle';
    else if (w > 0.66 && (blobs ? e < sea + 0.025 : e < lowT)) ter = 'swamp';
    else if (w > 0.58) ter = 'forest';
    else if (t > 0.62 && w < 0.36) ter = 'desert';
    else ter = w > 0.47 ? 'grass' : 'plains';
    if (r <= 1 || r >= H - 2) ter = (r === 0 || r === H - 1 || chance(0.6)) ? 'glacier' : (ter === 'ocean' ? 'ocean' : 'tundra');
    tiles[i] = { t: ter, sp: -1, river: 0, riverTo: -1, road: 0, irr: 0, mine: 0, hut: 0, shallow: 0 };
  }
  // lissage : supprimer les cases d'océan isolées dans les terres, et petits bruits
  for (let i = 0; i < N; i++) {
    const n = MAP.neighbors(i);
    const water = n.filter(j => tiles[j].t === 'ocean').length;
    if (tiles[i].t === 'ocean' && water <= 1) tiles[i].t = 'grass';
  }
  if (blobs) {
    // détroits : deux masses de terre différentes ne se touchent jamais (même en diagonale)
    for (let i = 0; i < N; i++) {
      if (tiles[i].t === 'ocean') continue;
      for (const j of MAP.neighbors(i)) if (tiles[j].t !== 'ocean' && owner[j] !== owner[i] && owner[i] > owner[j]) { tiles[i].t = 'ocean'; break; }
    }
  }
  LAST_ISLANDS = islands ? islands.owner : null;
  // rivières : depuis collines/montagnes vers la mer
  const sources = [];
  for (let i = 0; i < N; i++) if ((tiles[i].t === 'hills' || tiles[i].t === 'mount') && wet[i] > 0.45) sources.push(i);
  shuffle(sources);
  const nRivers = Math.floor(N / 160);
  let made = 0;
  for (const s of sources) {
    if (made >= nRivers) break;
    let cur = s, path = [cur], ok = false;
    const seen = new Set([cur]);
    for (let step = 0; step < 30; step++) {
      // descendre vers l'élévation la plus basse (voisins orthogonaux d'arête uniquement pour un tracé propre)
      let best = -1, be = 1e9;
      for (const d of [1, 3, 5, 7]) {
        const n = MAP.neighbor(cur, d); if (n < 0 || seen.has(n)) continue;
        const v = elev[n] + hash2(n, step, seed) * 0.02;
        if (v < be) { be = v; best = n; }
      }
      if (best < 0) break;
      if (tiles[best].t === 'ocean' || tiles[best].river) { path.push(best); ok = true; break; }
      path.push(best); seen.add(best); cur = best;
    }
    if (ok && path.length >= 4) {
      made++;
      for (let k = 0; k < path.length - 1; k++) {
        const ti = tiles[path[k]];
        ti.river = 1; ti.riverTo = path[k + 1];
        if (ti.t === 'mount') ti.t = 'hills';
        if (ti.t === 'glacier') ti.t = 'tundra';
      }
    }
  }
  // hauts-fonds : le long des côtes, sur les plateaux peu profonds, et en bancs reliant des îles proches
  for (let i = 0; i < N; i++) {
    if (tiles[i].t !== 'ocean') continue;
    if (MAP.neighbors(i).some(j => tiles[j].t !== 'ocean')) tiles[i].shallow = 1;
    else if (mode !== 'archipel' && elev[i] > sea - 0.018) tiles[i].shallow = 1;
  }
  if (islands) {
    const list = islands.list;
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      let bd = 1e9, ba = -1, bb = -1;
      for (const x of list[p]) for (const y of list[q]) { const d = MAP.dist(x, y); if (d < bd) { bd = d; ba = x; bb = y; } }
      if (bd > 7 || rndA() > 0.5) continue;
      // banc de sable sinueux de ba vers bb
      let cur = ba, guard = 0;
      while (MAP.dist(cur, bb) > 1 && guard++ < 20) {
        const opts2 = MAP.neighbors(cur).filter(n => MAP.dist(n, bb) < MAP.dist(cur, bb));
        cur = opts2[Math.floor(rndA() * opts2.length)];
        if (tiles[cur].t === 'ocean') {
          tiles[cur].shallow = 1;
          if (rndA() < 0.35) { const side = MAP.neighbors(cur).filter(n => tiles[n].t === 'ocean'); if (side.length) tiles[side[Math.floor(rndA() * side.length)]].shallow = 1; }
        }
      }
    }
    // quelques hauts-fonds isolés au large
    for (let i = 0; i < N; i++) if (tiles[i].t === 'ocean' && rndA() < 0.005) for (const j of MAP.inRadius(i, 1)) if (tiles[j].t === 'ocean' && rndA() < 0.6) tiles[j].shallow = 1;
  }
  // île de départ : au moins 3 emplacements de ville espacés de 4 cases ; départ sur la côte, sur l'un d'eux
  MAP.genStarts = islands ? islands.startIslands.map(isl => {
    let lay = islandLayout(tiles, isl);
    if (lay.length < 3) { // montagnes ou glaciers mal placés : on les adoucit
      for (const t of isl) if (tiles[t].t === 'mount') tiles[t].t = 'hills'; else if (tiles[t].t === 'glacier') tiles[t].t = 'tundra';
      lay = islandLayout(tiles, isl);
    }
    return lay[0] ?? isl[0];
  }) : null;
  // ressources spéciales (motif pseudo-régulier comme dans les classiques)
  for (let i = 0; i < N; i++) {
    const ti = tiles[i], def = TERRAIN[ti.t];
    if (!def.sp) continue;
    if (ti.t === 'ocean') {
      if (!ti.shallow) continue;
      if (hash2(i, 3, seed) < 0.12) ti.sp = hash2(i, 5, seed) < 0.6 ? 0 : 1;
    } else if (hash2(i, 7, seed) < 0.085) ti.sp = Math.floor(hash2(i, 9, seed) * def.sp.length);
  }
  // ruines / villages tribaux
  for (let i = 0; i < N; i++) {
    const ti = tiles[i];
    if (ti.t !== 'ocean' && ti.t !== 'glacier' && hash2(i, 13, seed) < 0.022) ti.hut = 1;
  }
  return tiles;
}

// Archipels : de petites îles (2 ou 3 villes au plus), séparées par au moins 3 cases de mer.
// Les premières îles, plus grandes et bien espacées, accueillent les civilisations.
function buildIslands(W, H, elev, rnd, nStarts, landPct) {
  const N = W * H, mask = new Uint8Array(N), owner = new Int16Array(N).fill(-1);
  const list = [], startIslands = [];
  const GAP = 3;
  const okRow = t => { const r = MAP.row(t); return r >= 4 && r <= H - 5; }; // loin de la banquise (rangées 0-1) pour ne pas s'y souder
  const free = (t, id) => { if (!okRow(t) || owner[t] >= 0) return false; for (const j of MAP.inRadius(t, GAP)) if (owner[j] >= 0 && owner[j] !== id) return false; return true; };
  const grow = (seedTile, size, extra = []) => {
    const id = list.length, tiles = [seedTile];
    owner[seedTile] = id; mask[seedTile] = 1;
    let frontier = MAP.neighbors(seedTile);
    // germes secondaires (îles de départ) : l'île s'allonge pour loger 3 villes
    // chaque germe est relié au centre par une bande de terre (l'île reste d'un seul tenant)
    const seeds = [seedTile];
    for (const e of extra) {
      if (e < 0) continue;
      let cur = seedTile;
      while (cur !== e) {
        const nx = MAP.neighbors(cur).filter(n => MAP.dist(n, e) < MAP.dist(cur, e)).sort((x, y) => elev[y] - elev[x])[0];
        if (nx == null || (owner[nx] !== id && !free(nx, id))) break;
        if (owner[nx] !== id) { owner[nx] = id; mask[nx] = 1; tiles.push(nx); for (const n of MAP.neighbors(nx)) if (owner[n] < 0 && !frontier.includes(n)) frontier.push(n); }
        cur = nx;
      }
      if (cur !== seedTile) seeds.push(cur);
    }
    let guard = 0;
    while (tiles.length < size && frontier.length && guard++ < 500) {
      // préférer les cases hautes et compactes
      let bi = -1, bs = -1e9;
      for (let k = 0; k < frontier.length; k++) {
        const t = frontier[k]; if (!free(t, id)) continue;
        const nb = MAP.neighbors(t).filter(j => owner[j] === id).length;
        const near = seeds.length > 1 ? Math.min(...seeds.map(s0 => MAP.dist(s0, t))) * 0.5 : 0;
        const sc = elev[t] * 2 + nb * 0.35 + rnd() * 0.9 - near;
        if (sc > bs) { bs = sc; bi = k; }
      }
      if (bi < 0) break;
      const t = frontier[bi]; frontier.splice(bi, 1);
      owner[t] = id; mask[t] = 1; tiles.push(t);
      for (const n of MAP.neighbors(t)) if (owner[n] < 0 && !frontier.includes(n)) frontier.push(n);
    }
    list.push(tiles);
    return tiles;
  };
  // îles de départ, réparties sur la carte
  // assez loin les unes des autres pour qu'une île de ~35 cases + 3 cases de mer tienne autour de chaque départ
  let minD = Math.max(15, Math.floor(Math.sqrt(N / Math.max(1, nStarts)) * 0.7));
  const centers = [];
  for (let tries = 0; centers.length < nStarts && tries < 12000; tries++) {
    if (tries % 1500 === 1499) minD = Math.max(9, minD - 1);
    const t = Math.floor(rnd() * N); const r = MAP.row(t);
    if (r < 8 || r > H - 9) continue;
    if (centers.every(c => MAP.dist(c, t) >= minD)) centers.push(t);
  }
  for (const c of centers) {
    // axe d'allongement : celui dont les deux germes sont libres et les plus éloignés des autres îles
    let ext = [], bestFree = -1;
    const d0 = Math.floor(rnd() * 8);
    for (let k = 0; k < 8; k++) {
      const [da, db] = DIRS[(d0 + k) % 8];
      const e = [MAP.fromD(MAP.A[c] + 4 * da, MAP.B[c] + 4 * db), MAP.fromD(MAP.A[c] - 4 * da, MAP.B[c] - 4 * db)];
      const room = e.reduce((s0, t) => s0 + (t >= 0 && free(t, -2) ? 1 + MAP.inRadius(t, 3).filter(j => owner[j] < 0 && okRow(j)).length / 100 : 0), 0);
      if (room > bestFree) { bestFree = room; ext = e; }
    }
    startIslands.push(grow(c, 34 + Math.floor(rnd() * 6), ext));
  }
  // autres îles jusqu'à la proportion de terres voulue
  let landCount = list.reduce((a, l) => a + l.length, 0);
  const target = N * landPct * 0.85;
  for (let tries = 0; landCount < target && tries < 4000; tries++) {
    const t = Math.floor(rnd() * N);
    if (!free(t, -2)) continue;
    if (MAP.inRadius(t, GAP + 1).some(j => owner[j] >= 0)) continue;
    const size = rnd() < 0.25 ? 3 + Math.floor(rnd() * 4) : 8 + Math.floor(rnd() * 11);
    landCount += grow(t, size).length;
  }
  return { mask, owner, list, startIslands };
}

// Meilleure disposition de villes sur une île (espacement 4, comme l'IA) ; la 1re est côtière si possible
function islandLayout(tiles, isl) {
  const ok = t => { const ty = tiles[t].t; return ty !== 'ocean' && ty !== 'mount' && ty !== 'glacier'; };
  const coast = t => MAP.neighbors(t).some(j => tiles[j].t === 'ocean');
  const cands = isl.filter(ok).map(t => [t, siteValue(tiles, t) + (tiles[t].t === 'grass' || tiles[t].t === 'plains' ? 8 : 0)]).sort((a, b) => b[1] - a[1]);
  let best = [], bs = -1e9;
  for (const [a] of cands.slice(0, 20)) {
    const chosen = [a];
    for (const [b] of cands) if (chosen.every(c => MAP.dist(c, b) >= 4)) chosen.push(b);
    const sc = Math.min(chosen.length, 4) * 1000 + (coast(a) ? 500 : 0) + chosen.slice(0, 3).reduce((s, t) => s + siteValue(tiles, t), 0);
    if (sc > bs) { bs = sc; best = chosen; }
  }
  return best;
}

// Calcul d'une « valeur de site » pour fonder une ville
function siteValue(tiles, i, forAI = false) {
  const t = tiles[i];
  if (t.t === 'ocean' || t.t === 'glacier' || t.t === 'mount') return -1;
  let v = 0, food = 0, coast = 0;
  for (const j of MAP.cityTiles(i)) {
    const tj = tiles[j], def = TERRAIN[tj.t];
    let f = def.f, s = def.s, tr = def.t;
    if (tj.sp >= 0) { const sp = def.sp[tj.sp]; f += sp.f; s += sp.s; tr += sp.t; }
    if (tj.river) tr += 1;
    const d = MAP.dist(i, j);
    const w = d === 0 ? 2 : d === 1 ? 1.3 : 1;
    v += w * (f * 2.2 + s * 1.5 + tr * 0.9);
    food += f;
    if (tj.t === 'ocean') coast++;
  }
  if (coast > 0 && coast < 10) v += 6;
  if (coast >= 13) v -= 25;
  if (t.river) v += 8;
  if (t.t === 'hills') v += 6;
  if (t.t === 'grass' || t.t === 'plains') v += 5;
  if (t.t === 'swamp' || t.t === 'jungle' || t.t === 'forest') v -= 10;
  if (food < 18) v -= (18 - food) * 2;
  return v;
}

function pickStarts(tiles, n, seed) {
  const N = tiles.length;
  const cands = [];
  for (let i = 0; i < N; i++) {
    const r = MAP.row(i);
    if (r < 6 || r > MAP.H - 7) continue;
    const t = tiles[i].t;
    if (t !== 'grass' && t !== 'plains' && t !== 'hills') continue;
    // assez de terres alentour
    let land = 0; for (const j of MAP.inRadius(i, 3)) if (tiles[j].t !== 'ocean') land++;
    if (land < (LAST_ISLANDS ? 18 : 26)) continue;
    cands.push([i, siteValue(tiles, i) + hash2(i, 21, seed) * 10]);
  }
  cands.sort((a, b) => b[1] - a[1]);
  let minD = Math.floor(Math.sqrt(N / n) * 0.62);
  const isl = LAST_ISLANDS;
  if (isl) {
    // chacun sur une des n plus grandes îles, une île différente par peuple
    const size = {};
    for (let i = 0; i < N; i++) if (tiles[i].t !== 'ocean') size[isl[i]] = (size[isl[i]] || 0) + 1;
    const top = new Set(Object.keys(size).sort((a, b) => size[b] - size[a]).slice(0, n).map(Number).filter(k => size[k] >= 50));
    const big = cands.filter(([i]) => top.has(isl[i]));
    let d2 = minD;
    while (d2 > 3) {
      const starts = [], used = new Set();
      for (const [i] of big) {
        if (used.has(isl[i])) continue;
        if (starts.every(s => MAP.dist(s, i) >= d2)) { starts.push(i); used.add(isl[i]); }
        if (starts.length === n) return starts;
      }
      d2--;
    }
    // pas assez de grandes îles : on partage les plus grandes plutôt que de démarrer sur un îlot
    const bigger = cands.filter(([i]) => size[isl[i]] >= 60);
    for (d2 = minD; d2 > 3; d2--) {
      const starts = [];
      for (const [i] of bigger) { if (starts.every(s => MAP.dist(s, i) >= d2)) starts.push(i); if (starts.length === n) return starts; }
    }
    d2 = minD;
    while (d2 > 3) {
      const starts = [], used = new Set();
      for (const [i] of cands) {
        if (used.has(isl[i])) continue;
        if (starts.every(s => MAP.dist(s, i) >= d2)) { starts.push(i); used.add(isl[i]); }
        if (starts.length === n) return starts;
      }
      d2--;
    }
  }
  while (minD > 3) {
    const starts = [];
    for (const [i] of cands) {
      if (starts.every(s => MAP.dist(s, i) >= minD)) starts.push(i);
      if (starts.length === n) return starts;
    }
    minD--;
  }
  return cands.slice(0, n).map(c => c[0]);
}
