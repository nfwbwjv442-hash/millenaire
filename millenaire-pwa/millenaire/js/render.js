'use strict';
// ============================================================================
//  Rendu isométrique sur canvas (tuiles procédurales, unités, villes, effets)
// ============================================================================
const TW = 64, TH = 32, HEAD = 18, SS = 3; // taille tuile, marge haute des sprites, sur-échantillonnage

const TER_COL = {
  ocean: ['#1f4f7d', '#23598a'], shallow: ['#2f7aa6', '#3687b3'],
  grass: ['#5f9d3c', '#6aa843'], plains: ['#a4a24c', '#b2ae55'], desert: ['#dcbd7a', '#e6ca8a'],
  tundra: ['#8e9b80', '#9aa78b'], glacier: ['#e3edf3', '#f2f7fa'], forest: ['#4d8434', '#558f39'],
  jungle: ['#3f7b2d', '#478633'], swamp: ['#5f7a4c', '#678452'], hills: ['#8d9a4f', '#9aa657'],
  mount: ['#8c8774', '#97927e'],
};
const MINI_COL = {
  ocean: '#1e4c78', grass: '#5c9a3a', plains: '#a3a14b', desert: '#d8b972', tundra: '#8d9a80', glacier: '#e9f1f6',
  forest: '#3f7429', jungle: '#336a24', swamp: '#5b7449', hills: '#8a8f4c', mount: '#7d7868',
};

// ---------------------------------------------------------------------------
// Icônes dessinées des unités modernes (repère 64 × 64)
// ---------------------------------------------------------------------------
const ART_STEEL = ['#c9d1da', '#8e9aa7', '#55606c', '#2c333b'];
function artPath(x, pts, fill, stroke = 'rgba(15,18,22,.9)', lw = 1.6) {
  x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath();
  if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
}
function artRect(x, X, Y, w, h, fill, r = 1.5) {
  x.beginPath(); x.roundRect ? x.roundRect(X, Y, w, h, r) : x.rect(X, Y, w, h);
  x.fillStyle = fill; x.fill(); x.strokeStyle = 'rgba(15,18,22,.9)'; x.lineWidth = 1.4; x.stroke();
}
function artWater(x, y) {
  x.strokeStyle = 'rgba(160,215,255,.95)'; x.lineWidth = 2;
  x.beginPath(); for (let i = 0; i <= 64; i += 8) { x.moveTo(i - 4, y); x.quadraticCurveTo(i, y + 3, i + 4, y); } x.stroke();
}
function artHull(x, y, len, high, bowX) {
  // coque grise, proue effilée à droite
  const g = x.createLinearGradient(0, y - high, 0, y + 4);
  g.addColorStop(0, ART_STEEL[1]); g.addColorStop(1, ART_STEEL[2]);
  artPath(x, [bowX - len, y - high, bowX, y - high - 2, bowX - 6, y + 3, bowX - len + 3, y + 3], g);
  x.strokeStyle = '#7a2a24'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(bowX - len + 3, y + 1.5); x.lineTo(bowX - 5.5, y + 1.5); x.stroke();
}
function artTurret(x, cx, cy, dir = 1, barrels = 2, len = 9) {
  x.strokeStyle = ART_STEEL[3]; x.lineWidth = 1.6;
  for (let b = 0; b < barrels; b++) { const yy = cy - 1 + b * 2 - (barrels - 1); x.beginPath(); x.moveTo(cx, yy); x.lineTo(cx + dir * len, yy - 1.2); x.stroke(); }
  artPath(x, [cx - 4, cy + 2, cx - 3, cy - 2.5, cx + 3, cy - 2.5, cx + 4, cy + 2], ART_STEEL[0]);
}
const UNIT_ART = {
  // Char d'assaut : chenilles, galets, caisse et tourelle à long canon
  armor(x) {
    artRect(x, 8, 38, 46, 12, '#3a3f2c', 6);
    x.fillStyle = '#6f7552';
    for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(14 + i * 7, 44, 3, 0, 7); x.fill(); x.strokeStyle = '#1e2117'; x.lineWidth = 1; x.stroke(); }
    const g = x.createLinearGradient(0, 28, 0, 40); g.addColorStop(0, '#9aa26b'); g.addColorStop(1, '#5c6338');
    artPath(x, [6, 38, 12, 30, 52, 30, 58, 38], g);
    x.strokeStyle = '#2b2f1d'; x.lineWidth = 3; x.beginPath(); x.moveTo(36, 23); x.lineTo(60, 21); x.stroke();
    x.strokeStyle = '#2b2f1d'; x.lineWidth = 4; x.beginPath(); x.moveTo(58, 21.2); x.lineTo(61, 21); x.stroke();
    const t = x.createLinearGradient(0, 16, 0, 30); t.addColorStop(0, '#a9b178'); t.addColorStop(1, '#646c3d');
    artPath(x, [18, 30, 21, 20, 28, 16, 40, 17, 44, 23, 44, 30], t);
    x.fillStyle = '#2b2f1d'; x.fillRect(27, 13, 6, 3.5);
  },
  // Destroyer : coque basse et fine, une tourelle avant, passerelle, cheminée inclinée, mât
  destroyer(x) {
    artWater(x, 47);
    artHull(x, 44, 54, 6, 61);
    artPath(x, [22, 38, 22, 31, 34, 31, 36, 38], ART_STEEL[0]);             // superstructure
    artPath(x, [33, 31, 33, 26, 38, 26, 39, 31], ART_STEEL[1]);             // passerelle
    x.fillStyle = '#1f2a36'; x.fillRect(34.5, 27.3, 3.5, 1.6);
    artPath(x, [17, 38, 19, 28, 24, 28, 23, 38], '#5b6672');                // cheminée
    x.fillStyle = '#1c1f24'; x.fillRect(19, 28, 5, 2.2);
    x.strokeStyle = ART_STEEL[3]; x.lineWidth = 1.3; x.beginPath(); x.moveTo(29, 31); x.lineTo(29, 15); x.moveTo(25, 19); x.lineTo(33, 19); x.stroke();
    artTurret(x, 46, 36, 1, 1, 9);
    artTurret(x, 12, 36, -1, 1, 6);
  },
  // Navire de ligne : longue coque massive, trois tourelles à canons doubles, haute superstructure
  battleship(x) {
    artWater(x, 50);
    artHull(x, 47, 60, 9, 63);
    artPath(x, [20, 38, 20, 30, 40, 30, 42, 38], ART_STEEL[0]);
    artPath(x, [26, 30, 27, 22, 35, 22, 36, 30], ART_STEEL[1]);
    artPath(x, [28.5, 22, 29, 15, 33, 15, 33.5, 22], ART_STEEL[0]);
    x.fillStyle = '#1f2a36'; x.fillRect(28, 24, 7, 1.6); x.fillRect(29.5, 17, 3, 1.4);
    x.strokeStyle = ART_STEEL[3]; x.lineWidth = 1.2; x.beginPath(); x.moveTo(31, 15); x.lineTo(31, 7); x.stroke();
    artPath(x, [16, 38, 17.5, 29, 22, 29, 21, 38], '#5b6672');
    x.fillStyle = '#1c1f24'; x.fillRect(17.5, 29, 4.5, 2);
    artTurret(x, 47, 37, 1, 2, 11);
    artTurret(x, 54, 39, 1, 2, 8);
    artTurret(x, 9, 38, -1, 2, 7);
  },
  // Transport de troupes : coque grise, pont chargé de caisses, mâts de charge, passerelle à l'arrière
  transport(x) {
    artWater(x, 49);
    artHull(x, 46, 56, 8, 61);
    artPath(x, [8, 38, 8, 26, 20, 26, 20, 38], ART_STEEL[0]);
    x.fillStyle = '#1f2a36'; for (let i = 0; i < 3; i++) x.fillRect(10 + i * 3.5, 29, 2.2, 2);
    artPath(x, [10, 26, 11, 20, 18, 20, 18, 26], ART_STEEL[1]);
    artRect(x, 24, 32, 9, 6, '#7a6a48', 1); artRect(x, 34, 32, 9, 6, '#6b7a4c', 1); artRect(x, 29, 26, 9, 6, '#7a6a48', 1);
    x.strokeStyle = ART_STEEL[3]; x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(47, 38); x.lineTo(47, 16); x.moveTo(47, 18); x.lineTo(37, 25); x.moveTo(37, 25); x.lineTo(37, 29); x.stroke();
    artRect(x, 46, 32, 8, 6, '#6b7a4c', 1);
  },
};

const R = {
  canvas: null, ctx: null, dpr: 1, vw: 0, vh: 0,
  cam: { x: 0, y: 0, z: 1 },
  sprites: {}, emoji: {}, citySprites: {},
  dirty: true, anims: new Map(), effects: [], pending: [],
  selected: null, path: null, hoverTile: -1, highlight: null, cityPick: null,
  t0: performance.now(),
  mini: null, miniCtx: null, miniDirty: true, miniImg: null,

  init(canvas, mini) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.mini = mini; this.miniCtx = mini.getContext('2d');
    this.resize();
    // iOS (PWA) ne déclenche pas toujours 'resize' quand la zone d'affichage change
    // (fermeture d'une feuille qui défile, zoom involontaire…) : on surveille aussi le canvas lui-même.
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 300));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(canvas);
    this.buildSprites();
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    animWait = () => this.waitAnims();
  },
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return; // canvas masqué : on garde la taille précédente
    this.vw = r.width; this.vh = r.height;
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr);
    this.dirty = true;
  },
  get WW() { return G.W * TW; },
  get WH() { return G.H * TH / 2 + TH / 2; },

  // ------------------------------------------------------------------ sprites
  buildSprites() {
    for (const k of Object.keys(TER_COL)) for (let v = 0; v < 4; v++) this.sprites[k + v] = this.makeTerrain(k, v);
  },
  makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; const x = c.getContext('2d'); x.scale(SS, SS); return [c, x]; },
  diamond(x, cx, cy, w = TW, h = TH, grow = 0.6) {
    x.beginPath(); x.moveTo(cx, cy - h / 2 - grow); x.lineTo(cx + w / 2 + grow * 2, cy); x.lineTo(cx, cy + h / 2 + grow); x.lineTo(cx - w / 2 - grow * 2, cy); x.closePath();
  },
  makeTerrain(kind, v) {
    const [c, x] = this.makeCanvas(TW + 4, TH + HEAD + 4);
    const cx = TW / 2 + 2, cy = HEAD + TH / 2 + 2;
    const rnd = mulberry32(kind.length * 1000 + v * 77 + 13);
    const [c1, c2] = TER_COL[kind];
    x.save();
    this.diamond(x, cx, cy);
    const g = x.createLinearGradient(cx - TW / 2, cy - TH / 2, cx + TW / 2, cy + TH / 2);
    g.addColorStop(0, c2); g.addColorStop(1, c1);
    x.fillStyle = g; x.fill();
    x.clip();
    // texture
    const speck = (n, col, s0, s1, a = 1) => { x.globalAlpha = a; x.fillStyle = col; for (let i = 0; i < n; i++) { const px = cx + (rnd() - 0.5) * TW, py = cy + (rnd() - 0.5) * TH, s = s0 + rnd() * (s1 - s0); x.fillRect(px, py, s, s * 0.6); } x.globalAlpha = 1; };
    if (kind === 'ocean' || kind === 'shallow') {
      x.strokeStyle = kind === 'shallow' ? 'rgba(200,240,255,.35)' : 'rgba(170,215,255,.22)'; x.lineWidth = 0.8;
      for (let i = 0; i < 6; i++) { const px = cx + (rnd() - 0.5) * TW * 0.8, py = cy + (rnd() - 0.5) * TH * 0.7; x.beginPath(); x.moveTo(px - 4, py); x.quadraticCurveTo(px - 2, py - 1.6, px, py); x.quadraticCurveTo(px + 2, py - 1.6, px + 4, py); x.stroke(); }
    } else if (kind === 'grass') { speck(70, '#79b851', 0.8, 1.8, 0.8); speck(40, '#4d8a2f', 0.8, 1.6, 0.7); }
    else if (kind === 'plains') { speck(60, '#c2bc63', 0.8, 2, 0.8); speck(40, '#8d8b3d', 0.8, 1.5, 0.6); }
    else if (kind === 'desert') {
      speck(60, '#f0d9a0', 0.6, 1.6, 0.9); speck(30, '#c9a764', 0.6, 1.4, 0.7);
      x.strokeStyle = 'rgba(170,130,70,.45)'; x.lineWidth = 0.7;
      for (let i = 0; i < 3; i++) { const px = cx + (rnd() - 0.5) * TW * 0.6, py = cy + (rnd() - 0.5) * TH * 0.5; x.beginPath(); x.moveTo(px - 8, py + 2); x.quadraticCurveTo(px, py - 3, px + 8, py + 2); x.stroke(); }
    } else if (kind === 'tundra') { speck(50, '#b5bfa9', 0.6, 1.8, 0.9); speck(30, '#6e7b62', 0.6, 1.4, 0.7); speck(12, '#f4f8f8', 0.6, 1.4, 0.8); }
    else if (kind === 'glacier') {
      speck(30, '#c6dbe8', 1, 3, 0.8);
      x.strokeStyle = 'rgba(140,180,205,.6)'; x.lineWidth = 0.6;
      for (let i = 0; i < 4; i++) { const px = cx + (rnd() - 0.5) * TW * 0.6, py = cy + (rnd() - 0.5) * TH * 0.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 5 + rnd() * 5, py + (rnd() - 0.5) * 4); x.stroke(); }
    } else if (kind === 'swamp') {
      speck(50, '#7a9461', 0.8, 1.8, 0.8);
      for (let i = 0; i < 5; i++) { const px = cx + (rnd() - 0.5) * TW * 0.6, py = cy + (rnd() - 0.5) * TH * 0.55; x.fillStyle = '#41686f'; x.beginPath(); x.ellipse(px, py, 4 + rnd() * 4, 1.5 + rnd() * 1.5, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(160,210,220,.35)'; x.fillRect(px - 2, py - 0.6, 3, 0.6); }
      x.strokeStyle = '#2f4d24'; x.lineWidth = 0.7;
      for (let i = 0; i < 10; i++) { const px = cx + (rnd() - 0.5) * TW * 0.7, py = cy + (rnd() - 0.5) * TH * 0.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px - 0.5, py - 3.5); x.moveTo(px, py); x.lineTo(px + 1, py - 3); x.stroke(); }
    } else { speck(60, kind === 'hills' ? '#a7b05d' : kind === 'mount' ? '#a29d88' : '#6aa04a', 0.6, 1.8, 0.7); speck(40, 'rgba(0,0,0,.25)', 0.6, 1.6, 0.6); }
    x.restore();
    // éléments en relief (dépassent du losange)
    if (kind === 'forest' || kind === 'jungle') {
      const trees = [];
      const n = kind === 'forest' ? 11 : 13;
      for (let i = 0; i < n; i++) {
        let px, py; for (let k = 0; k < 10; k++) { px = (rnd() - 0.5) * 2; py = (rnd() - 0.5) * 2; if (Math.abs(px) + Math.abs(py) < 0.8) break; }
        trees.push([cx + px * TW / 2 * 0.95, cy + py * TH / 2 * 0.95]);
      }
      trees.sort((a, b) => a[1] - b[1]);
      for (const [px, py] of trees) {
        x.fillStyle = 'rgba(0,0,0,.22)'; x.beginPath(); x.ellipse(px + 1.5, py + 0.5, 4, 1.6, 0, 0, 7); x.fill();
        if (kind === 'forest') {
          const h = 9 + rnd() * 4;
          x.fillStyle = '#5a3a1e'; x.fillRect(px - 0.6, py - 2, 1.2, 2.5);
          const tg = x.createLinearGradient(px - 4, 0, px + 4, 0); tg.addColorStop(0, '#3f8a3a'); tg.addColorStop(1, '#1f5a25');
          x.fillStyle = tg; x.beginPath(); x.moveTo(px, py - h); x.lineTo(px + 4.2, py - 1.5); x.lineTo(px - 4.2, py - 1.5); x.closePath(); x.fill();
          x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(px, py - h); x.lineTo(px - 1, py - 3); x.lineTo(px - 4, py - 1.5); x.closePath(); x.fill();
        } else {
          x.fillStyle = '#4a3218'; x.fillRect(px - 0.6, py - 3, 1.2, 3.5);
          const r = 3.5 + rnd() * 2;
          const tg = x.createRadialGradient(px - 1, py - 6, 0.5, px, py - 5, r + 1); tg.addColorStop(0, '#5fae3e'); tg.addColorStop(1, '#1d5c1f');
          x.fillStyle = tg; x.beginPath(); x.arc(px, py - 5, r, 0, 7); x.fill();
        }
      }
    }
    if (kind === 'hills') {
      const hs = [[-12, 2, 13, 8], [9, -2, 12, 7], [0, 6, 14, 7]];
      for (const [dx, dy, w, h] of hs) {
        const px = cx + dx + (rnd() - 0.5) * 3, py = cy + dy;
        const hg = x.createLinearGradient(px - w, py - h, px + w, py);
        hg.addColorStop(0, '#b9b46c'); hg.addColorStop(0.55, '#8b8a48'); hg.addColorStop(1, '#5f6431');
        x.fillStyle = hg; x.beginPath(); x.moveTo(px - w, py); x.quadraticCurveTo(px - w * 0.3, py - h * 1.6, px + w, py); x.closePath(); x.fill();
        x.strokeStyle = 'rgba(60,60,30,.35)'; x.lineWidth = 0.6; x.stroke();
      }
    }
    if (kind === 'mount') {
      const ms = [[-11, 3, 11, 17], [10, 1, 10, 14], [0, 7, 13, 21]];
      for (const [dx, dy, w, h] of ms) {
        const px = cx + dx + (rnd() - 0.5) * 2, py = cy + dy, hh = h + rnd() * 4;
        x.fillStyle = '#6f6a5b'; x.beginPath(); x.moveTo(px - w, py); x.lineTo(px - 1, py - hh); x.lineTo(px + w, py); x.closePath(); x.fill();
        x.fillStyle = '#9c9784'; x.beginPath(); x.moveTo(px - w, py); x.lineTo(px - 1, py - hh); x.lineTo(px + 1, py); x.closePath(); x.fill();
        x.fillStyle = '#f4f6f7'; x.beginPath(); x.moveTo(px - 1, py - hh); x.lineTo(px - w * 0.33, py - hh * 0.66); x.lineTo(px - 0.5, py - hh * 0.6); x.lineTo(px + w * 0.3, py - hh * 0.68); x.closePath(); x.fill();
        x.strokeStyle = 'rgba(40,35,30,.35)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(px - w, py); x.lineTo(px - 1, py - hh); x.lineTo(px + w, py); x.stroke();
      }
    }
    return c;
  },
  // ------------------------------------------------------------------ icônes dessinées (unités modernes)
  // Dessin vectoriel dans un carré de 64 × 64, à la place d'un emoji peu lisible.
  unitArt(type, px = 52) {
    const draw = UNIT_ART[type]; if (!draw) return null;
    const key = 'art:' + type + px;
    if (this.emoji[key]) return this.emoji[key];
    const c = document.createElement('canvas'); c.width = c.height = Math.round(px * 1.3);
    const x = c.getContext('2d'); const k = c.width / 64; x.scale(k, k);
    x.lineJoin = 'round'; x.lineCap = 'round';
    draw(x);
    this.emoji[key] = c;
    return c;
  },
  unitArtURL(type) {
    const c = this.unitArt(type, 52); if (!c) return null;
    return c._url || (c._url = c.toDataURL());
  },
  emojiSprite(ch, px = 40) {
    const key = ch + px;
    if (this.emoji[key]) return this.emoji[key];
    const c = document.createElement('canvas'); c.width = c.height = px * 1.3;
    const x = c.getContext('2d');
    x.font = `${px}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(ch, c.width / 2, c.height / 2 + px * 0.06);
    this.emoji[key] = c;
    return c;
  },
  citySprite(ci, size, walls, capital) {
    const bucket = size >= 13 ? 4 : size >= 8 ? 3 : size >= 4 ? 2 : 1;
    const key = `${ci}_${bucket}_${walls ? 1 : 0}_${capital ? 1 : 0}`;
    if (this.citySprites[key]) return this.citySprites[key];
    const civ = G.civs[ci];
    const [c, x] = this.makeCanvas(TW + 8, TH + HEAD + 20);
    const cx = TW / 2 + 4, cy = HEAD + 20 + TH / 2;
    const rnd = mulberry32(ci * 31 + bucket * 7);
    // sol
    x.fillStyle = 'rgba(120,96,62,.85)'; this.diamond(x, cx, cy, TW * 0.82, TH * 0.82, 0); x.fill();
    x.fillStyle = 'rgba(160,130,88,.6)'; this.diamond(x, cx, cy - 1, TW * 0.64, TH * 0.64, 0); x.fill();
    const n = [3, 5, 8, 11][bucket - 1];
    const spots = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rnd() * 0.5, rr = i === 0 ? 0 : 0.35 + rnd() * 0.45;
      spots.push([cx + Math.cos(ang) * rr * TW * 0.33, cy + Math.sin(ang) * rr * TH * 0.33, i === 0 ? 1.35 : 0.85 + rnd() * 0.4]);
    }
    spots.sort((a, b) => a[1] - b[1]);
    const roof = civ.color;
    for (const [px, py, s] of spots) this.house(x, px, py, s, roof, rnd);
    if (bucket >= 3) this.tower(x, cx + 9, cy - 3, roof);
    if (walls) {
      x.strokeStyle = '#d9d2c0'; x.lineWidth = 2.2;
      this.diamond(x, cx, cy + 1, TW * 0.9, TH * 0.9, 0); x.stroke();
      x.strokeStyle = '#857b66'; x.lineWidth = 0.8; this.diamond(x, cx, cy + 2, TW * 0.9, TH * 0.9, 0); x.stroke();
      x.fillStyle = '#e6dfcd';
      for (const [dx, dy] of [[0, -TH * 0.45], [TW * 0.45, 0], [0, TH * 0.45], [-TW * 0.45, 0]]) { x.fillRect(cx + dx - 2.5, cy + 1 + dy - 5, 5, 6); x.fillStyle = '#857b66'; x.fillRect(cx + dx - 2.5, cy + 1 + dy, 5, 1); x.fillStyle = '#e6dfcd'; }
    }
    if (capital) {
      x.strokeStyle = '#3a2b1a'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(cx - 2, cy - 12); x.lineTo(cx - 2, cy - 26); x.stroke();
      x.fillStyle = '#ffd34d'; x.beginPath(); x.moveTo(cx - 2, cy - 26); x.lineTo(cx + 7, cy - 23); x.lineTo(cx - 2, cy - 20); x.fill();
    }
    this.citySprites[key] = c;
    return c;
  },
  house(x, px, py, s, roof, rnd) {
    const w = 6 * s, d = 4 * s, h = 4.5 * s;
    // façade gauche
    x.fillStyle = '#efe4cc'; x.beginPath(); x.moveTo(px - w, py - d * 0.5); x.lineTo(px, py); x.lineTo(px, py - h); x.lineTo(px - w, py - h - d * 0.5); x.closePath(); x.fill();
    // façade droite
    x.fillStyle = '#c9b996'; x.beginPath(); x.moveTo(px, py); x.lineTo(px + d * 1.2, py - d * 0.6); x.lineTo(px + d * 1.2, py - h - d * 0.6); x.lineTo(px, py - h); x.closePath(); x.fill();
    // toit
    x.fillStyle = roof; x.beginPath(); x.moveTo(px - w - 0.6, py - h - d * 0.5); x.lineTo(px - w * 0.5 + d * 0.6, py - h - d * 1.5 - 2.5 * s); x.lineTo(px + d * 1.2 + 0.6, py - h - d * 0.6); x.lineTo(px, py - h + 0.3); x.closePath(); x.fill();
    x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.moveTo(px, py - h + 0.3); x.lineTo(px - w * 0.5 + d * 0.6, py - h - d * 1.5 - 2.5 * s); x.lineTo(px + d * 1.2 + 0.6, py - h - d * 0.6); x.closePath(); x.fill();
    // porte / fenêtre
    x.fillStyle = '#5a4128'; x.fillRect(px - w * 0.55, py - h * 0.75, 1.2 * s, 2.2 * s);
    x.strokeStyle = 'rgba(60,40,20,.35)'; x.lineWidth = 0.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - h); x.stroke();
  },
  tower(x, px, py, roof) {
    x.fillStyle = '#e8dcc0'; x.fillRect(px - 2.5, py - 16, 5, 16);
    x.fillStyle = '#bfae88'; x.fillRect(px + 0.5, py - 16, 2, 16);
    x.fillStyle = roof; x.beginPath(); x.moveTo(px - 3.5, py - 16); x.lineTo(px, py - 23); x.lineTo(px + 3.5, py - 16); x.fill();
  },

  // ------------------------------------------------------------------ caméra
  wrapX(wx) { const WW = this.WW; return wx + Math.round((this.cam.x - wx) / WW) * WW; },
  toScreen(wx, wy) { const z = this.cam.z; return [(this.wrapX(wx) - this.cam.x) * z + this.vw / 2, (wy - this.cam.y) * z + this.vh / 2]; },
  tileCenter(i) { return [MAP.worldX(i, TW), MAP.worldY(i, TH)]; },
  // coordonnées « diamant » continues sous un point de l'écran (coordonnées client)
  screenToD(sx, sy) {
    const rc = this.canvas.getBoundingClientRect();
    sx -= rc.left; sy -= rc.top;
    const z = this.cam.z;
    const wx = (sx - this.vw / 2) / z + this.cam.x, wy = (sy - this.vh / 2) / z + this.cam.y;
    const u = (wx - TW / 2) / TW, v = (wy - TH / 2) / TH;
    return [u + v, v - u];
  },
  screenToTile(sx, sy) {
    const [a, b] = this.screenToD(sx, sy);
    return MAP.fromD(Math.round(a), Math.round(b));
  },
  // case touchée, avec tolérance : si la case exacte ne convient pas (ex. la mer pour une unité terrestre),
  // on retient la case voisine convenable la plus proche du doigt, si le toucher tombe près de sa bordure.
  screenToTileSnap(sx, sy, ok) {
    const [a, b] = this.screenToD(sx, sy);
    const exact = MAP.fromD(Math.round(a), Math.round(b));
    if (exact < 0 || !ok || ok(exact)) return exact;
    let best = exact, bd = 0.85;
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
      const ca = Math.round(a) + da, cb = Math.round(b) + db;
      const t = MAP.fromD(ca, cb); if (t < 0 || !ok(t)) continue;
      const d = Math.max(Math.abs(a - ca), Math.abs(b - cb));
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  },
  centerOn(tile, smooth = true) {
    const [wx, wy] = this.tileCenter(tile);
    const tx = this.wrapX(wx), ty = wy;
    if (!smooth) { this.cam.x = tx; this.cam.y = ty; this.clampCam(); this.dirty = true; return; }
    const sx = this.cam.x, sy = this.cam.y, t0 = performance.now(), dur = 260;
    this.camAnim = { sx, sy, tx, ty, t0, dur };
    this.dirty = true;
  },
  isOnScreen(tile, margin = 60) {
    const [wx, wy] = this.tileCenter(tile); const [x, y] = this.toScreen(wx, wy);
    return x > margin && y > margin + 40 && x < this.vw - margin && y < this.vh - margin - 120;
  },
  clampCam() {
    const halfH = this.vh / 2 / this.cam.z;
    const minY = Math.min(halfH - 40, this.WH / 2), maxY = Math.max(this.WH - halfH + 140, this.WH / 2);
    this.cam.y = clamp(this.cam.y, minY, maxY);
    this.cam.x = ((this.cam.x % this.WW) + this.WW) % this.WW;
  },
  setZoom(z, fx = this.vw / 2, fy = this.vh / 2) {
    z = clamp(z, 0.45, 2.6);
    const wx = (fx - this.vw / 2) / this.cam.z + this.cam.x, wy = (fy - this.vh / 2) / this.cam.z + this.cam.y;
    this.cam.z = z;
    this.cam.x = wx - (fx - this.vw / 2) / z; this.cam.y = wy - (fy - this.vh / 2) / z;
    this.clampCam(); this.dirty = true;
  },

  // ------------------------------------------------------------------ animations
  animateMove(u, from, to) {
    if (!G) return;
    const hv = visibility(G.human);
    if (u.owner !== G.human && !hv[from] && !hv[to]) return;
    const [fx, fy] = this.tileCenter(from), [tx, ty] = this.tileCenter(to);
    let dx = tx - fx; if (Math.abs(dx) > this.WW / 2) dx -= Math.sign(dx) * this.WW;
    const dur = u.owner === G.human ? 140 : (UI.settings.fastAI ? 50 : 110);
    this.anims.set(u.id, { fx, fy, dx, dy: ty - fy, t0: performance.now(), dur, tile: to });
    this.pending.push(performance.now() + dur);
    this.dirty = true;
  },
  waitAnims() {
    const now = performance.now();
    const end = Math.max(0, ...this.pending.filter(t => t > now));
    this.pending = [];
    if (end <= now) return Promise.resolve();
    return new Promise(r => setTimeout(r, end - now));
  },
  effect(tile, kind, extra = {}) { this.effects.push({ tile, kind, t0: performance.now(), dur: kind === 'boom' ? 650 : 1100, ...extra }); this.dirty = true; },

  // ------------------------------------------------------------------ boucle
  frame() {
    if (!G) return;
    const now = performance.now();
    if (this.camAnim) {
      const a = this.camAnim, t = clamp((now - a.t0) / a.dur, 0, 1), e = 1 - Math.pow(1 - t, 3);
      this.cam.x = a.sx + (a.tx - a.sx) * e; this.cam.y = a.sy + (a.ty - a.sy) * e;
      if (t >= 1) { this.camAnim = null; this.clampCam(); }
      this.dirty = true;
    }
    for (const [id, a] of this.anims) if (now - a.t0 > a.dur) { this.anims.delete(id); this.dirty = true; }
    this.effects = this.effects.filter(e => now - e.t0 < e.dur);
    const animating = this.anims.size || this.effects.length || this.camAnim;
    // la pulsation de sélection seule est redessinée à ~30 i/s pour économiser la batterie
    if (!this.dirty && !animating && !(this.selected && now - (this.lastDraw || 0) > 33)) return;
    this.lastDraw = now;
    this.dirty = false;
    this.draw(now);
    if (this.miniDirty) this.drawMini();
  },

  draw(now) {
    const x = this.ctx, z = this.cam.z, dpr = this.dpr;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = '#070a0e'; x.fillRect(0, 0, this.vw, this.vh);
    const hv = visibility(G.human), known = G.civs[G.human].known;
    const xmin = this.cam.x - this.vw / 2 / z - TW, xmax = this.cam.x + this.vw / 2 / z + TW;
    const ymin = this.cam.y - this.vh / 2 / z - TH * 2, ymax = this.cam.y + this.vh / 2 / z + TH * 2;
    const r0 = Math.max(0, Math.floor(ymin / (TH / 2))), r1 = Math.min(G.H - 1, Math.ceil(ymax / (TH / 2)));
    const c0 = Math.floor(xmin / TW) - 1, c1 = Math.ceil(xmax / TW) + 1;
    const W = G.W;
    const vis = []; // [tile, sx, sy]
    const tsz = TW * z, hsz = TH * z;
    // passe 1 : terrain
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cc = ((c % W) + W) % W, i = r * W + cc;
        const wx = c * TW + (r & 1) * TW / 2 + TW / 2, wy = r * TH / 2 + TH / 2;
        const sx = (wx - this.cam.x) * z + this.vw / 2, sy = (wy - this.cam.y) * z + this.vh / 2;
        if (!known[i]) continue;
        const t = G.tiles[i];
        let key = t.t;
        if (key === 'ocean' && this.isShallow(i)) key = 'shallow';
        const v = (hash2(i, 1, 7) * 4) | 0;
        const spr = this.sprites[key + v];
        x.drawImage(spr, sx - (TW / 2 + 2) * z, sy - (HEAD + TH / 2 + 2) * z, (TW + 4) * z, (TH + HEAD + 4) * z);
        vis.push([i, sx, sy]);
      }
    }
    // passe 2 : côtes, rivières, routes, aménagements, ressources
    x.lineCap = 'round';
    for (const [i, sx, sy] of vis) {
      const t = G.tiles[i];
      if (t.t !== 'ocean') {
        // plages
        x.strokeStyle = 'rgba(236,220,170,.85)'; x.lineWidth = 1.6 * z;
        const hw = tsz / 2, hh = hsz / 2;
        const edges = [[1, 0, -hh, hw, 0], [3, hw, 0, 0, hh], [5, 0, hh, -hw, 0], [7, -hw, 0, 0, -hh]];
        for (const [d, ax, ay, bx, by] of edges) {
          const n = MAP.neighbor(i, d); if (n < 0 || G.tiles[n].t !== 'ocean') continue;
          x.beginPath(); x.moveTo(sx + ax * 0.97, sy + ay * 0.97); x.lineTo(sx + bx * 0.97, sy + by * 0.97); x.stroke();
        }
      }
      if (t.river) {
        const [ox, oy] = this.dirOffset(i, t.riverTo);
        x.strokeStyle = '#2d77b8'; x.lineWidth = 3.2 * z;
        x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + ox * z, sy + oy * z); x.stroke();
        x.strokeStyle = '#5fa8e0'; x.lineWidth = 1.3 * z; x.stroke();
      }
      if (t.irr) {
        x.strokeStyle = 'rgba(90,170,230,.85)'; x.lineWidth = 1 * z;
        for (let k = -1; k <= 1; k++) { x.beginPath(); x.moveTo(sx - 10 * z + k * 6 * z, sy - 3 * z + k * 3 * z); x.lineTo(sx + 2 * z + k * 6 * z, sy + 3 * z + k * 3 * z); x.stroke(); }
      }
      if (t.farm && !cityAt(i)) {
        // champs cultivés : sillons dorés croisant les canaux
        x.strokeStyle = 'rgba(214,176,64,.9)'; x.lineWidth = 1.1 * z;
        for (let k = -1; k <= 1; k++) { x.beginPath(); x.moveTo(sx + 10 * z + k * 6 * z, sy - 3 * z - k * 3 * z); x.lineTo(sx - 2 * z + k * 6 * z, sy + 3 * z - k * 3 * z); x.stroke(); }
      }
      if (t.mine && t.t === 'ocean') {
        // plateforme marine : pont gris sur pilotis, petite grue orange
        x.strokeStyle = '#2a2e36'; x.lineWidth = 1.2 * z;
        for (const dx of [-5, 5]) { x.beginPath(); x.moveTo(sx + dx * z, sy - 1 * z); x.lineTo(sx + dx * z, sy + 5 * z); x.stroke(); }
        x.fillStyle = '#9aa3ad'; x.fillRect(sx - 7 * z, sy - 3 * z, 14 * z, 3 * z);
        x.strokeStyle = '#e8892b'; x.lineWidth = 1.3 * z;
        x.beginPath(); x.moveTo(sx + 3 * z, sy - 3 * z); x.lineTo(sx + 3 * z, sy - 10 * z); x.lineTo(sx - 4 * z, sy - 8 * z); x.stroke();
      } else if (t.mine) {
        x.fillStyle = '#3a3026'; x.beginPath(); x.moveTo(sx - 6 * z, sy + 5 * z); x.lineTo(sx, sy - 2 * z); x.lineTo(sx + 6 * z, sy + 5 * z); x.closePath(); x.fill();
        x.fillStyle = '#111'; x.beginPath(); x.arc(sx, sy + 3.5 * z, 2 * z, Math.PI, 0); x.fill();
      }
      if (t.road) {
        x.strokeStyle = 'rgba(122,88,50,.9)'; x.lineWidth = 1.7 * z;
        let any = false;
        const hasR = (n) => n >= 0 && known[n] && (G.tiles[n].road || cityAt(n));
        for (let d = 0; d < 8; d++) {
          const n = MAP.neighbor(i, d); if (!hasR(n)) continue;
          any = true;
          // liaison « en coin » inutile si les deux cases d'arête voisines sont déjà reliées
          if (d % 2 === 0 && hasR(MAP.neighbor(i, (d + 7) % 8)) && hasR(MAP.neighbor(i, (d + 1) % 8))) continue;
          const [ox, oy] = this.dirOffset(i, n);
          x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + ox * z, sy + oy * z); x.stroke();
        }
        if (!any && !cityAt(i)) { x.fillStyle = '#7d5a34'; x.beginPath(); x.arc(sx, sy, 2.2 * z, 0, 7); x.fill(); }
      }
      if (t.rail) {
        const hasF = (n) => n >= 0 && known[n] && (G.tiles[n].rail || cityAt(n));
        let anyR = false;
        for (let d = 0; d < 8; d++) {
          const n = MAP.neighbor(i, d); if (!hasF(n)) continue;
          anyR = true;
          if (d % 2 === 0 && hasF(MAP.neighbor(i, (d + 7) % 8)) && hasF(MAP.neighbor(i, (d + 1) % 8))) continue;
          const [ox, oy] = this.dirOffset(i, n);
          x.strokeStyle = 'rgba(40,36,34,.95)'; x.lineWidth = 2.6 * z; x.setLineDash([1.2 * z, 2.2 * z]);
          x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + ox * z, sy + oy * z); x.stroke();
          x.setLineDash([]); x.strokeStyle = 'rgba(170,175,185,.95)'; x.lineWidth = 0.9 * z;
          x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + ox * z, sy + oy * z); x.stroke();
        }
        if (!anyR && !cityAt(i)) { x.fillStyle = '#2a2624'; x.fillRect(sx - 3 * z, sy - 1.5 * z, 6 * z, 3 * z); }
      }
      if (t.sp >= 0) {
        const sp = TERRAIN[t.t].sp[t.sp];
        const e = this.emojiSprite(sp.icon, 40), s = 15 * z;
        x.drawImage(e, sx + 7 * z - s / 2, sy - 2 * z - s / 2, s, s);
      }
      if (t.hut) { const e = this.emojiSprite('🛖', 40), s = 20 * z; x.drawImage(e, sx - s / 2, sy - s * 0.75, s, s); }
    }
    // passe 3 : frontières
    x.setLineDash([4 * z, 3 * z]); x.lineWidth = 1.8 * z;
    for (const [i, sx, sy] of vis) {
      const ow = G._owner[i]; if (ow < 0) continue;
      const hw = tsz / 2 - 1.5 * z, hh = hsz / 2 - 0.8 * z;
      const edges = [[1, 0, -hh, hw, 0], [3, hw, 0, 0, hh], [5, 0, hh, -hw, 0], [7, -hw, 0, 0, -hh]];
      x.strokeStyle = G.civs[ow].color;
      for (const [d, ax, ay, bx, by] of edges) {
        const n = MAP.neighbor(i, d); if (n >= 0 && G._owner[n] === ow) continue;
        x.beginPath(); x.moveTo(sx + ax, sy + ay); x.lineTo(sx + bx, sy + by); x.stroke();
      }
    }
    x.setLineDash([]);
    // passe 4 : brouillard
    // un seul tracé pour toutes les cases : pas de liserés sombres là où les losanges se chevauchent
    x.fillStyle = 'rgba(5,8,14,.42)';
    x.beginPath();
    for (const [i, sx, sy] of vis) {
      if (hv[i]) continue;
      x.moveTo(sx, sy - hsz / 2 - 0.5); x.lineTo(sx + tsz / 2 + 1, sy); x.lineTo(sx, sy + hsz / 2 + 0.5); x.lineTo(sx - tsz / 2 - 1, sy); x.closePath();
    }
    x.fill('nonzero');
    // sélection de cases de ville (mode écran ville)
    if (this.highlight) {
      for (const [i, sx, sy] of vis) {
        const h = this.highlight.get(i); if (!h) continue;
        x.strokeStyle = h; x.lineWidth = 2 * z;
        x.beginPath(); x.moveTo(sx, sy - hsz / 2 + 2); x.lineTo(sx + tsz / 2 - 3, sy); x.lineTo(sx, sy + hsz / 2 - 2); x.lineTo(sx - tsz / 2 + 3, sy); x.closePath(); x.stroke();
      }
    }
    // chemin prévu
    if (this.path && this.path.length && this.selected) {
      const u = G.units[this.selected];
      if (u) {
        let mv = u.mv, turns = 0, prev = u.tile;
        const mvMax = maxMoves(u);
        x.fillStyle = 'rgba(255,255,255,.9)';
        for (const p of this.path) {
          const c = Math.min(moveCost(u, prev, p), mvMax);
          if (mv <= 0) { turns++; mv = mvMax; }
          mv -= c;
          const [wx, wy] = this.tileCenter(p); const [px, py] = this.toScreen(wx, wy);
          const last = p === this.path[this.path.length - 1];
          x.fillStyle = last ? '#ffd34d' : 'rgba(255,255,255,.85)';
          x.beginPath(); x.arc(px, py, (last ? 5 : 3) * z, 0, 7); x.fill();
          if (last) { x.font = `600 ${12 * z}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 3; const lab = turns + 1 + ' t'; x.strokeText(lab, px, py - 9 * z); x.fillText(lab, px, py - 9 * z); }
          prev = p;
        }
      }
    }
    // passe 5 : villes et unités triées par profondeur
    const objs = [];
    for (const c of Object.values(G.cities)) { if (!known[c.tile]) continue; const [wx, wy] = this.tileCenter(c.tile); const [sx, sy] = this.toScreen(wx, wy); if (sx < -80 || sx > this.vw + 80 || sy < -80 || sy > this.vh + 80) continue; objs.push([sy, 0, c, sx]); }
    const drawnTiles = new Set();
    for (const u of Object.values(G.units)) {
      if (u.carriedBy && !this.anims.has(u.id)) continue;
      if (u.owner !== G.human && !hv[u.tile]) continue;
      let wx, wy;
      const a = this.anims.get(u.id);
      if (a) { const t = clamp((now - a.t0) / a.dur, 0, 1), e = t * t * (3 - 2 * t); wx = a.fx + a.dx * e; wy = a.fy + a.dy * e; }
      else { [wx, wy] = this.tileCenter(u.tile); }
      const [sx, sy] = this.toScreen(wx, wy);
      if (sx < -60 || sx > this.vw + 60 || sy < -60 || sy > this.vh + 60) continue;
      objs.push([sy + 0.1, 1, u, sx, !!a]);
    }
    objs.sort((p, q) => p[0] - q[0]);
    const pulse = 0.5 + 0.5 * Math.sin(now / 220);
    for (const o of objs) {
      if (o[1] === 0) this.drawCity(x, o[2], o[3], o[0]);
    }
    // une seule unité dessinée par case (la sélectionnée ou la meilleure), sauf animations
    const topByTile = new Map();
    for (const o of objs) {
      if (o[1] !== 1) continue;
      const u = o[2];
      if (o[4]) continue;
      const cur = topByTile.get(u.tile);
      const score = (u.id === this.selected ? 1e6 : 0) + (UNIT[u.type].sea && !cityAt(u.tile) ? 5e5 : 0) + UNIT[u.type].d * 10 + UNIT[u.type].a;
      if (!cur || score > cur.score) topByTile.set(u.tile, { u, score });
    }
    for (const o of objs) {
      if (o[1] !== 1) continue;
      const u = o[2];
      if (!o[4] && topByTile.get(u.tile).u !== u) continue;
      const stack = o[4] ? 1 : unitsAt(u.tile).filter(v => !v.carriedBy || v.id === u.id).length + (UNIT[u.type].carry ? cargoOf(u).length : 0);
      const inCity = !!cityAt(u.tile) && !o[4];
      this.drawUnit(x, u, o[3] + (inCity ? -12 * z : 0), o[0] + (inCity ? -2 * z : 0), stack, u.id === this.selected ? pulse : -1);
    }
    for (const o of objs) if (o[1] === 0) this.drawCityLabel(x, o[2], o[3], o[0]);
    // effets
    for (const e of this.effects) {
      const t = (now - e.t0) / e.dur;
      const [wx, wy] = this.tileCenter(e.tile); const [sx, sy] = this.toScreen(wx, wy);
      if (e.kind === 'boom') {
        for (let k = 0; k < 3; k++) {
          const tt = clamp(t * 1.4 - k * 0.15, 0, 1); if (tt <= 0) continue;
          x.globalAlpha = 1 - tt; x.fillStyle = k === 0 ? '#fff3b0' : k === 1 ? '#ff9a3c' : '#a33';
          x.beginPath(); x.arc(sx + (k - 1) * 5 * z, sy - 10 * z, (6 + tt * 18) * z, 0, 7); x.fill();
        }
        x.globalAlpha = 1;
      } else if (e.kind === 'text') {
        x.globalAlpha = 1 - t; x.font = `700 ${14 * z}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center';
        x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.8)'; x.fillStyle = e.color || '#fff';
        x.strokeText(e.text, sx, sy - 24 * z - t * 22 * z); x.fillText(e.text, sx, sy - 24 * z - t * 22 * z); x.globalAlpha = 1;
      } else if (e.kind === 'ring') {
        x.globalAlpha = 1 - t; x.strokeStyle = e.color || '#ffd34d'; x.lineWidth = 2.5 * z;
        x.beginPath(); x.ellipse(sx, sy, (10 + t * 30) * z, (5 + t * 15) * z, 0, 0, 7); x.stroke(); x.globalAlpha = 1;
      }
    }
    // curseur de case ciblée
    if (this.hoverTile >= 0) {
      const [wx, wy] = this.tileCenter(this.hoverTile); const [sx, sy] = this.toScreen(wx, wy);
      x.strokeStyle = 'rgba(255,211,77,.9)'; x.lineWidth = 2 * z;
      x.beginPath(); x.moveTo(sx, sy - hsz / 2); x.lineTo(sx + tsz / 2, sy); x.lineTo(sx, sy + hsz / 2); x.lineTo(sx - tsz / 2, sy); x.closePath(); x.stroke();
    }
  },
  isShallow(i) {
    if (!this._shallow || this._shallowFor !== G.tiles) {
      this._shallow = new Uint8Array(MAP.N); this._shallowFor = G.tiles;
      for (let k = 0; k < MAP.N; k++) this._shallow[k] = G.tiles[k].t === 'ocean' && MAP.neighbors(k).some(j => G.tiles[j].t !== 'ocean') ? 1 : 0;
    }
    return this._shallow[i] === 1;
  },
  // décalage (en px monde) du centre de i vers le milieu de l'arête vers n
  dirOffset(i, n) {
    const d = MAP.delta(i, n); if (!d) return [0, 0];
    return [(d[0] - d[1]) * TW / 4, (d[0] + d[1]) * TH / 4];
  },
  drawCity(x, c, sx, sy) {
    const z = this.cam.z;
    const civ = G.civs[c.owner];
    const spr = this.citySprite(c.owner, c.size, cityHas(c, 'walls'), civ.capital === c.id);
    const w = (TW + 8) * z, h = (TH + HEAD + 20) * z;
    x.drawImage(spr, sx - w / 2, sy - (HEAD + 20 + TH / 2) * z, w, h);
    if (c.disorder) { const e = this.emojiSprite('🔥', 40), s = 16 * z; x.drawImage(e, sx + 10 * z, sy - 22 * z, s, s); }
  },
  drawCityLabel(x, c, sx, sy) {
    const z = Math.max(this.cam.z, 0.75);
    const civ = G.civs[c.owner];
    const fs = 11 * z;
    x.font = `600 ${fs}px "Iowan Old Style","Palatino",Georgia,serif`;
    const nw = x.measureText(c.name).width;
    const bw = fs * 1.5, pad = 5 * z, total = bw + nw + pad * 2;
    const lx = sx - total / 2, ly = sy + 9 * this.cam.z;
    x.fillStyle = 'rgba(12,14,20,.78)';
    this.rrect(x, lx, ly, total, fs * 1.5, 3 * z); x.fill();
    x.fillStyle = civ.color; this.rrect(x, lx, ly, bw, fs * 1.5, 3 * z); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 ${fs}px -apple-system,system-ui,sans-serif`;
    x.fillText(String(c.size), lx + bw / 2, ly + fs * 0.78);
    x.font = `600 ${fs}px "Iowan Old Style","Palatino",Georgia,serif`;
    x.textAlign = 'left'; x.fillStyle = '#f3ead6';
    x.fillText(c.name, lx + bw + pad, ly + fs * 0.8);
    if (c.owner === G.human) {
      // production en cours, sous le nom : icône, nom et nombre de tours
      const fs2 = fs * 0.82, py = ly + fs * 1.5 + 2 * z;
      let txt, icon = null;
      if (c.prod && c.prod.kind === 'convert') { txt = convLabel(c); icon = prodIcon(c.prod); }
      else if (c.prod) {
        const st = cityStats(c), left = prodCost(c.prod) - c.shields;
        const pt = st.shieldSurplus > 0 ? Math.max(1, Math.ceil(left / st.shieldSurplus)) : '∞';
        txt = `${prodName(c.prod)} · ${pt} t`; icon = prodIcon(c.prod);
      } else txt = '❔ À choisir';
      x.font = `600 ${fs2}px -apple-system,system-ui,sans-serif`;
      const tw = x.measureText(txt).width, isz = icon ? fs2 * 1.2 : 0, w2 = tw + isz + (icon ? 3 * z : 0) + pad * 2;
      const px = sx - w2 / 2;
      x.fillStyle = 'rgba(12,14,20,.72)'; this.rrect(x, px, py, w2, fs2 * 1.45, 3 * z); x.fill();
      if (icon) x.drawImage((c.prod.kind === 'unit' && this.unitArt(c.prod.id)) || this.emojiSprite(icon, 40), px + pad, py + fs2 * 0.12, isz, isz);
      x.fillStyle = c.prod ? '#e9dfc4' : '#ffd34d'; x.textAlign = 'left';
      x.fillText(txt, px + pad + isz + (icon ? 3 * z : 0), py + fs2 * 0.76);
    }
    x.textBaseline = 'alphabetic';
  },
  rrect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); },
  drawUnit(x, u, sx, sy, stack, pulse) {
    const z = this.cam.z, d = UNIT[u.type], civ = G.civs[u.owner];
    const s = 25 * z, by = sy - 6 * z;
    // ombre
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(sx, sy + 2 * z, 12 * z, 5 * z, 0, 0, 7); x.fill();
    if (pulse >= 0) {
      x.strokeStyle = `rgba(255,236,140,${0.5 + pulse * 0.5})`; x.lineWidth = 2.2 * z;
      x.beginPath(); x.ellipse(sx, sy + 2 * z, (15 + pulse * 3) * z, (7 + pulse * 1.5) * z, 0, 0, 7); x.stroke();
    }
    // écusson
    const bx = sx - s / 2, top = by - s * 0.8;
    const g = x.createLinearGradient(0, top, 0, top + s);
    g.addColorStop(0, civ.color2); g.addColorStop(0.18, civ.color); g.addColorStop(1, this.shade(civ.color, -0.35));
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(bx + 3 * z, top); x.lineTo(bx + s - 3 * z, top); x.quadraticCurveTo(bx + s, top, bx + s, top + 3 * z);
    x.lineTo(bx + s, top + s * 0.62); x.quadraticCurveTo(bx + s, top + s * 0.86, sx, top + s * 1.02);
    x.quadraticCurveTo(bx, top + s * 0.86, bx, top + s * 0.62); x.lineTo(bx, top + 3 * z); x.quadraticCurveTo(bx, top, bx + 3 * z, top); x.closePath();
    x.fill();
    x.lineWidth = 1.2 * z; x.strokeStyle = u.done || u.mv <= 0 && u.owner === G.human ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.85)'; x.stroke();
    const art = this.unitArt(u.type), e = art || this.emojiSprite(d.icon, 40), es = s * (art ? 0.9 : 0.78);
    if ((u.mv <= 0 || u.fort || u.sentry) && u.owner === G.human) x.globalAlpha = 0.6;
    x.drawImage(e, sx - es / 2, top + s * 0.42 - es / 2, es, es);
    x.globalAlpha = 1;
    // PV
    const hp = u.hp / d.hp;
    x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(bx - 4 * z, top + 1 * z, 3 * z, s * 0.8);
    x.fillStyle = hp > 0.66 ? '#5bd16b' : hp > 0.33 ? '#f0c23c' : '#e2483d';
    x.fillRect(bx - 4 * z, top + 1 * z + s * 0.8 * (1 - hp), 3 * z, s * 0.8 * hp);
    // pile
    if (stack > 1) {
      x.fillStyle = '#fff'; x.beginPath(); x.arc(bx + s, top, 6 * z, 0, 7); x.fill();
      x.fillStyle = '#111'; x.font = `700 ${8.5 * z}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(stack), bx + s, top + 0.5 * z); x.textBaseline = 'alphabetic';
    }
    if (u.vet) { x.fillStyle = '#ffd34d'; x.font = `700 ${9 * z}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.fillText('★', bx + s + 1 * z, top + s * 0.95); }
    // statut
    let st = '';
    if (u.fort) st = 'F'; else if (u.sentry) st = 'S'; else if (u.work) st = { road: 'R', rail: 'V', irr: 'I', farm: 'C', mine: 'M', clear: 'D' }[u.work.kind]; else if (u.order && u.order.type === 'goto') st = '→'; else if (u.order && u.order.type === 'explore') st = 'X'; else if (u.order && u.order.type === 'autowork') st = 'A';
    if (st) {
      x.fillStyle = 'rgba(10,12,18,.85)'; this.rrect(x, sx - 6 * z, top + s * 0.98, 12 * z, 9 * z, 2 * z); x.fill();
      x.fillStyle = '#ffe9a8'; x.font = `700 ${7.5 * z}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(st, sx, top + s * 0.98 + 4.7 * z); x.textBaseline = 'alphabetic';
    }
  },
  shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = v => clamp(Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt), 0, 255);
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  },

  // ------------------------------------------------------------------ minicarte
  drawMini() {
    this.miniDirty = false;
    const m = this.mini; if (!m || m.offsetParent === null) return;
    const W = G.W, H = G.H;
    const iw = W * 2 + 1, ih = H;
    if (!this.miniImg || this.miniImg.width !== iw) { this.miniImg = document.createElement('canvas'); this.miniImg.width = iw; this.miniImg.height = ih; }
    const ix = this.miniImg.getContext('2d');
    const img = ix.createImageData(iw, ih);
    const known = G.civs[G.human].known;
    const rgb = {}; for (const k in MINI_COL) { const n = parseInt(MINI_COL[k].slice(1), 16); rgb[k] = [n >> 16, (n >> 8) & 255, n & 255]; }
    const civRgb = G.civs.map(c => { const n = parseInt(c.color.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
    for (let i = 0; i < MAP.N; i++) {
      const r = MAP.row(i), c = MAP.col(i);
      let col = [7, 10, 14];
      if (known[i]) {
        col = rgb[G.tiles[i].t];
        const ow = G._owner[i];
        if (ow >= 0) { const cc = civRgb[ow]; col = [col[0] * 0.5 + cc[0] * 0.5, col[1] * 0.5 + cc[1] * 0.5, col[2] * 0.5 + cc[2] * 0.5]; }
        const cit = cityAt(i); if (cit) col = [255, 255, 255];
      }
      for (let k = 0; k < 2; k++) {
        const px = c * 2 + (r & 1) + k, o = (r * iw + px) * 4;
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
    }
    ix.putImageData(img, 0, 0);
    const dpr = this.dpr;
    const rect = m.getBoundingClientRect();
    if (m.width !== Math.round(rect.width * dpr)) { m.width = Math.round(rect.width * dpr); m.height = Math.round(rect.height * dpr); }
    const mx = this.miniCtx;
    mx.setTransform(1, 0, 0, 1, 0, 0);
    mx.imageSmoothingEnabled = false;
    mx.fillStyle = '#05070a'; mx.fillRect(0, 0, m.width, m.height);
    // centrer la vue horizontalement sur la caméra (carte cylindrique)
    const sx = m.width / iw, sy = m.height / ih;
    const camCol = this.cam.x / TW * 2;
    const off = m.width / 2 - camCol * sx;
    for (const k of [-1, 0, 1]) mx.drawImage(this.miniImg, off + k * iw * sx, 0, iw * sx, ih * sy);
    // cadre de vue
    const vwT = this.vw / this.cam.z / TW * 2 * sx, vhT = this.vh / this.cam.z / (TH / 2) * sy;
    const cy = this.cam.y / (TH / 2) * sy;
    mx.strokeStyle = '#ffd34d'; mx.lineWidth = Math.max(1, dpr);
    mx.strokeRect(m.width / 2 - vwT / 2, cy - vhT / 2, vwT, vhT);
  },
  miniToWorld(px, py) {
    const m = this.mini, rect = m.getBoundingClientRect();
    const iw = G.W * 2 + 1;
    const sxp = rect.width / iw, syp = rect.height / G.H;
    const dxTiles = (px - rect.width / 2) / sxp / 2; // en colonnes
    const row = py / syp;
    return [this.cam.x + dxTiles * TW, row * TH / 2];
  },
};
