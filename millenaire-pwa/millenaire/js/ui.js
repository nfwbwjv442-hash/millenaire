'use strict';
// ============================================================================
//  Interface : HUD, panneaux, écran de ville, conseillers, entrées tactiles
// ============================================================================
const $ = (id) => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const fmtSign = n => (n > 0 ? '+' : '') + n;
const plural = (n, s, p) => n + ' ' + (n > 1 ? (p || s + 's') : s);

const UI = {
  settings: { sound: true, music: true, fastAI: false, confirmAttack: true },
  sel: 0, report: [], pendingTarget: -1, busy: false, queue: [], showingModal: false, cityOpen: null, miniVisible: true,

  init() {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('millenaire_settings') || '{}')); } catch (e) {}
    SFX.sfxOn = this.settings.sound; SFX.musicOn = this.settings.music;
    R.init($('map'), $('mini'));
    this.bindInput();
    this.bindEvents();
    this.buildHud();
    for (const ev of ['pointerdown', 'touchend', 'click']) document.addEventListener(ev, () => SFX.unlock(), { passive: true });
    this.titleScreen();
  },
  saveSettings() { try { localStorage.setItem('millenaire_settings', JSON.stringify(this.settings)); } catch (e) {} },

  // ======================================================================= HUD
  buildHud() {
    const top = $('top');
    top.innerHTML = '';
    top.append(
      h('button', { class: 'icon-btn', id: 'btn-menu', 'aria-label': 'Menu', onclick: () => this.menu() }, '☰'),
      h('div', { class: 'stats' },
        h('button', { class: 'stat', id: 'st-gold', onclick: () => this.ratesPanel() }, h('span', { class: 'ico' }, '🪙'), h('b', { id: 'gold' }), h('small', { id: 'income' })),
        h('button', { class: 'stat sci', id: 'st-sci', onclick: () => this.sciencePanel() }, h('span', { class: 'ico' }, '🔬'), h('span', { id: 'research' }), h('i', { class: 'bar' }, h('i', { id: 'researchbar' }))),
        h('div', { class: 'stat year' }, h('b', { id: 'year' }), h('small', { id: 'turn' })),
      ),
      h('div', { class: 'advisors' },
        h('button', { class: 'icon-btn', title: 'Villes', onclick: () => this.citiesPanel() }, '🏛️'),
        h('button', { class: 'icon-btn', title: 'Unités', onclick: () => this.unitsPanel() }, '🪖'),
        h('button', { class: 'icon-btn', title: 'Diplomatie', onclick: () => this.diploPanel() }, '🤝'),
        h('button', { class: 'icon-btn', title: 'Classement', onclick: () => this.scorePanel() }, '🏆'),
      ),
    );
    $('btn-end').onclick = () => this.endTurn();
    $('btn-mini').onclick = () => { this.miniVisible = !this.miniVisible; $('mini-wrap').classList.toggle('hidden', !this.miniVisible); R.miniDirty = true; };
    $('btn-center').onclick = () => { const u = G && G.units[this.sel]; if (u) R.centerOn(u.tile); else { const c = civCities(G.human)[0]; if (c) R.centerOn(c.tile); } };
  },
  updateHud() {
    if (!G) return;
    const civ = G.civs[G.human];
    let income = 0, sci = 0;
    for (const c of civCities(G.human)) { const s = cityStats(c); income += s.tax - s.upkeep; sci += s.sci; }
    $('gold').textContent = civ.gold;
    $('income').textContent = fmtSign(income);
    $('income').className = income < 0 ? 'neg' : '';
    const cost = techCost(G.human);
    if (civ.researching) {
      $('research').textContent = TECH[civ.researching].name;
      const turns = sci > 0 ? Math.max(1, Math.ceil((cost - civ.bulbs) / sci)) : '∞';
      $('research').title = turns + ' tours';
      $('researchbar').style.width = clamp(civ.bulbs / cost * 100, 0, 100) + '%';
    } else { $('research').textContent = 'Choisir une recherche'; $('researchbar').style.width = '0%'; }
    $('year').textContent = yearLabel(G.turn);
    $('turn').textContent = `Tour ${G.turn} · ${civ.anarchy > 0 ? 'Anarchie' : GOVS[civ.gov].name}`;
    this.updateUnitPanel();
    R.dirty = true; R.miniDirty = true;
  },

  // ============================================================== panneau unité
  updateUnitPanel() {
    const panel = $('unitpanel');
    panel.innerHTML = '';
    const u = G.units[this.sel];
    const endBtn = $('btn-end');
    const waiting = this.nextUnit(true) == null;
    endBtn.classList.toggle('ready', waiting && !this.busy);
    endBtn.disabled = this.busy;
    if (!u || u.owner !== G.human) {
      panel.append(h('div', { class: 'unit-card empty' },
        h('div', { class: 'u-ico' }, '🗺️'),
        h('div', { class: 'u-info' }, h('b', null, waiting ? 'Tous les ordres sont donnés' : 'Aucune unité sélectionnée'),
          h('small', null, waiting ? 'Touchez « Fin du tour » pour continuer.' : 'Touchez une unité ou une ville.'))));
      return;
    }
    const d = UNIT[u.type], t = G.tiles[u.tile];
    const mvTxt = `${Math.floor(u.mv / 3)}${u.mv % 3 ? ' ' + (u.mv % 3) + '/3' : ''}/${maxMoves(u) / 3}`;
    const home = G.cities[u.home];
    panel.append(h('div', { class: 'unit-card' },
      h('button', { class: 'u-ico', 'aria-label': 'Centrer la carte sur cette unité', style: { background: G.civs[u.owner].color }, onclick: () => { SFX.play('click'); R.centerOn(u.tile); R.dirty = true; R.miniDirty = true; } }, this.uIcon(u.type)),
      h('div', { class: 'u-info' },
        h('b', null, d.name, u.vet ? h('span', { class: 'vet' }, ' ★ vétéran') : ''),
        h('small', null, `⚔ ${d.a}  🛡 ${d.d}  👣 ${mvTxt}  ❤ ${u.hp}/${d.hp}`),
        atRisk(u) ? h('small', { class: 'warn' }, '⚠️ Haute mer : 60 % de naufrage en fin de tour') : null,
        h('small', { class: 'dim' }, (t.t === 'ocean' ? (t.shallow ? 'Hauts-fonds' : 'Haute mer') : TERRAIN[t.t].name) + (t.river ? ', rivière' : '') + (t.rail ? ', voie ferrée' : t.road ? ', route' : '') + (home ? ' · 🏠 ' + home.name : '') + (u.work ? ` · travaux ${u.work.prog}/${workTime(u.work.kind, t.t, t, u.owner, u.tile)}` : ''))),
    ));
    const acts = h('div', { class: 'actions' });
    for (const a of this.unitActions(u)) {
      acts.append(h('button', { class: 'act' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), onclick: () => { SFX.play('click'); a.fn(); } },
        h('span', null, a.icon), h('small', null, a.label)));
    }
    panel.append(acts);
  },
  unitActions(u) {
    const d = UNIT[u.type], out = [];
    const done = () => { u.done = true; this.afterAction(u); };
    if (d.carry && cargoOf(u).length) {
      const coast = MAP.neighbors(u.tile).some(j => G.tiles[j].t !== 'ocean');
      out.push({ icon: '⚓', label: coast ? `Débarquer (${cargoOf(u).length})` : `Cargaison (${cargoOf(u).length})`, primary: coast, fn: () => coast ? this.toast('Touchez la case de terre où débarquer.', '⚓', null, 2200) : this.stackChooser(u.tile, true) });
    }
    if (canFoundCity(u)) out.push({ icon: '🏛️', label: 'Fonder', primary: true, fn: () => this.foundCityUI(u) });
    for (const k of workOptions(u)) {
      const lab = { road: ['🛤️', 'Route'], rail: ['🚂', 'Voie ferrée'], irr: ['💧', hasWaterAccess(u.tile) ? 'Irriguer' : 'Canal'], farm: ['🌾', 'Champs'], mine: G.tiles[u.tile].t === 'ocean' ? ['🏗️', 'Plateforme'] : ['⛏️', 'Mine'], clear: ['🪓', TERRAIN[G.tiles[u.tile].t].name === 'Forêt' ? 'Défricher' : 'Assécher'] }[k];
      out.push({ icon: lab[0], label: `${lab[1]} (${Math.ceil(workTime(k, G.tiles[u.tile].t, G.tiles[u.tile], u.owner, u.tile) / workRate(u))})`, fn: () => { startWork(u, k); this.afterAction(u); } });
    }
    const here = cityAt(u.tile);
    // rattacher l'unité à la ville où elle se trouve : c'est désormais cette ville qui paie son entretien
    if (here && here.owner === u.owner && u.home !== here.id && !u.carriedBy) out.push({ icon: '📌', label: `Rattacher à ${here.name}`, fn: () => {
      const old = G.cities[u.home];
      u.home = here.id;
      this.toast(`${d.name} rattachée à ${here.name}` + (old ? ` (au lieu de ${old.name})` : '') + ' : son entretien est désormais payé par cette ville.', '📌', here.tile, 3000);
      this.updateUnitPanel(); this.updateHud();
    } });
    if (d.flags.has('settle') && here && here.owner === u.owner && here.size < sizeCap(here)) out.push({ icon: '🏘️', label: 'Rejoindre', fn: () => { here.size++; autoAssign(here); killUnit(u, 'join'); this.toast(`Les colons rejoignent ${here.name} (+1 habitant).`, '🏘️', here.tile); this.selectUnit(this.nextUnit()); this.updateHud(); } });
    if (!d.sea && !u.carriedBy && boardableShip(u, u.tile)) out.push({ icon: '⛵', label: 'Embarquer', fn: () => { const s = boardableShip(u, u.tile); u.carriedBy = s.id; u.sentry = 1; this.toast(`${d.name} embarque à bord : ${UNIT[s.type].name}.`, '⛵'); this.afterAction(u); } });
    { const t = upgradeTarget(u.owner, u.type), c0 = cityAt(u.tile);
      if (t && c0 && c0.owner === u.owner && !u.carriedBy && !upgradeResOk(u, t)) { const r = RESOURCES[UNIT[t].res];
        out.push({ icon: '⬆️', label: 'Améliorer', fn: () => this.toast(`Il faut 1 ${r.icon} ${r.name} libre pour obtenir des ${UNIT[t].name}.`, r.icon) }); } }
    if (canUpgrade(u)) {
      const t = upgradeTarget(u.owner, u.type), cost = upgradeCost(u), gold = G.civs[u.owner].gold;
      out.push({ icon: '⬆️', label: `Améliorer (${cost} 🪙)`, primary: gold >= cost, fn: async () => {
        if (gold < cost) return this.toast(`Il faut ${cost} 🪙 pour transformer en ${UNIT[t].name} (trésor : ${gold} 🪙).`, '🪙');
        if (await this.confirm('Améliorer l’unité', `Transformer ${d.name} en ${UNIT[t].name} (⚔${UNIT[t].a} 🛡${UNIT[t].d} 👣${UNIT[t].mv}) pour ${cost} 🪙 ? L’unité garde son grade et termine son tour.`, 'Améliorer')) {
          upgradeUnit(u); SFX.play('build'); this.updateHud(); this.afterAction(u);
        }
      } });
    }
    if (d.flags.has('work') || d.flags.has('seawork')) out.push({ icon: '🤖', label: 'Auto', fn: async () => { u.order = { type: 'autowork' }; this.busy = true; await executeOrders(u); this.busy = false; this.afterAction(u, true); } });
    if (d.mil && !d.sea) out.push({ icon: '🧱', label: 'Fortifier', fn: () => { u.fort = 1; u.order = null; done(); } });
    out.push({ icon: '💤', label: 'Veille', fn: () => { u.sentry = 1; u.order = null; done(); } });
    if (!d.flags.has('settle') || true) out.push({ icon: '🧭', label: 'Explorer', fn: async () => { u.order = { type: 'explore' }; this.busy = true; await executeOrders(u); this.busy = false; this.afterAction(u, true); } });
    out.push({ icon: '⏳', label: 'Attendre', fn: () => { u.waitTurn = G.turn; this.selectUnit(this.nextUnit(false, u.id)); } });
    out.push({ icon: '⏭️', label: 'Passer', fn: done });
    if (u.order || u.work || u.fort || u.sentry) out.push({ icon: '✖️', label: 'Annuler', fn: () => { u.order = null; u.work = null; u.fort = 0; u.sentry = 0; this.updateUnitPanel(); } });
    const home = nearestOwnCity(u.owner, u.tile);
    if (home && home.tile !== u.tile) out.push({ icon: '🏠', label: 'Rentrer', fn: () => this.setGoto(u, home.tile, true) });
    out.push({ icon: '🗑️', label: 'Dissoudre', danger: true, fn: async () => {
      const ok = await this.confirm('Dissoudre l’unité', `Dissoudre ${d.name} ? Cette unité sera perdue.` + (cityAt(u.tile) && cityAt(u.tile).owner === u.owner ? ' La moitié de son coût sera versée à la production de la ville.' : ''), 'Dissoudre');
      if (!ok) return;
      const c = cityAt(u.tile); if (c && c.owner === u.owner) c.shields += Math.floor(d.cost / 2);
      killUnit(u, 'disband'); this.selectUnit(this.nextUnit()); } });
    return out;
  },
  afterAction(u, keep) {
    R.dirty = true;
    if (!G.units[u.id] || u.mv <= 0 || u.done || u.fort || u.sentry || u.work || (u.order && !keep)) setTimeout(() => this.selectUnit(this.nextUnit(false, u.id)), 120);
    else this.updateUnitPanel();
  },
  needsOrders(u) {
    return u.owner === G.human && u.mv > 0 && !u.fort && !u.sentry && !u.work && !u.order && !u.done && !u.carriedBy;
  },
  nextUnit(check = false, after = 0) {
    const mine = civUnits(G.human).filter(u => this.needsOrders(u));
    if (!mine.length) return null;
    if (check) return mine[0].id;
    const fresh = mine.filter(u => u.waitTurn !== G.turn && u.id !== after);
    const pool = fresh.length ? fresh : mine.filter(u => u.id !== after).length ? mine.filter(u => u.id !== after) : mine;
    const cur = G.units[after] || G.units[this.sel];
    if (cur) pool.sort((a, b) => MAP.dist(a.tile, cur.tile) - MAP.dist(b.tile, cur.tile));
    return pool[0].id;
  },
  selectUnit(id, center = true) {
    this.sel = id || 0; this.pendingTarget = -1; R.path = null;
    R.selected = this.sel || null;
    const u = G.units[this.sel];
    if (u) { u.sentry = 0; if (center && !R.isOnScreen(u.tile)) R.centerOn(u.tile); SFX.play('select'); }
    this.updateUnitPanel(); R.dirty = true;
  },

  // ============================================================== actions
  async foundCityUI(u) {
    const name = await this.askText('Fonder une ville', 'Nom de la nouvelle ville :', nextCityNamePreview(u.owner));
    if (name === null) return;
    const c = foundCity(u, name || undefined);
    this.updateHud();
    this.selectUnit(this.nextUnit());
    if (!G.civs[G.human].researching) this.queue.push(() => this.chooseTech(true));
    if (civCities(G.human).length === 1) this.queue.unshift(() => { this.openCity(c); return new Promise(r => { const iv = setInterval(() => { if (!this.cityOpen) { clearInterval(iv); r(); } }, 200); }); });
    this.pump();
  },
  async tryMove(u, to) {
    if (this.busy) return;
    if (UNIT[u.type].sea && G.tiles[to].t !== 'ocean' && cargoOf(u).length && !(cityAt(to) && cityAt(to).owner === u.owner) && !enemyAt(u.owner, to)) return this.unloadUI(u, to);
    const en = enemyAt(u.owner, to);
    if (en && atWar(u.owner, en.owner) && en.units.length) {
      const d = UNIT[u.type];
      if (!d.mil || d.a === 0) { this.toast('Cette unité ne peut pas attaquer.', '⚠️'); SFX.play('error'); return; }
      if (u.mv <= 0) return;
      if (this.settings.confirmAttack) {
        const def = bestDefender(to, u);
        const p = winChance(u, to);
        const ok = await this.confirm('Attaque', h('div', { class: 'duel' },
          this.unitMini(u), h('div', { class: 'vs' }, h('b', { class: p >= 0.6 ? 'good' : p >= 0.4 ? 'mid' : 'bad' }, Math.round(p * 100) + ' %'), h('small', null, 'de victoire')), this.unitMini(def)), 'Attaquer');
        if (!ok) return;
      }
    }
    this.busy = true;
    const r = stepUnit(u, to);
    await R.waitAnims();
    this.busy = false;
    if (r === 'blocked') { SFX.play('error'); this.explainBlocked(u, to); }
    if (r === 'moved' && G.units[u.id] && atRisk(u)) this.toast('Haute mer ! Une trirème qui finit son tour hors des hauts-fonds a 60 % de risque de sombrer.', '🌊', u.tile, 4500);
    if (r === 'nomoves') SFX.play('error');
    this.updateHud();
    if (!G.units[u.id] || u.mv <= 0) setTimeout(() => this.selectUnit(this.nextUnit(false, u.id)), 160);
  },
  explainBlocked(u, to) {
    const d = UNIT[u.type], t = G.tiles[to];
    const ow = tileOwner(to);
    if (!d.sea && t.t === 'ocean') this.toast('Il faut un navire avec de la place pour prendre la mer.', '🌊');
    else if (d.sea && t.t !== 'ocean') this.toast('Un navire ne peut entrer que dans vos villes côtières.', '⚓');
    else if (ow >= 0 && ow !== u.owner && G.civs[u.owner].rel[ow] === 'peace') this.toast(`Le traité avec les ${G.civs[ow].name} interdit à vos troupes d’entrer sur leur territoire.`, '📜');
    else this.toast('Déplacement impossible.', '⛔');
  },
  async setGoto(u, target, run = true) {
    u.order = { type: 'goto', target }; u.fort = 0; u.sentry = 0; u.work = null;
    R.path = null; this.pendingTarget = -1;
    if (run) { this.busy = true; await executeOrders(u); this.busy = false; }
    this.updateHud();
    if (!G.units[u.id] || u.mv <= 0 || u.order) setTimeout(() => this.selectUnit(this.nextUnit(false, u.id)), 150);
  },
  // icône d'unité pour l'interface : dessin pour les unités modernes, emoji sinon
  uIcon(type) { const url = R.unitArtURL(type); return url ? h('img', { class: 'u-art', src: url, alt: '' }) : UNIT[type].icon; },
  unitMini(u) {
    if (!u) return h('div', { class: 'umini' }, '—');
    const d = UNIT[u.type];
    return h('div', { class: 'umini' }, h('div', { class: 'u-ico', style: { background: G.civs[u.owner].color } }, this.uIcon(u.type)),
      h('b', null, d.name), h('small', null, G.civs[u.owner].name), h('small', null, `⚔${d.a} 🛡${d.d} ❤${u.hp}/${d.hp}${u.vet ? ' ★' : ''}`));
  },

  // ============================================================== entrées
  bindInput() {
    const cv = $('map');
    const ptrs = new Map();
    let start = null, panning = false, pinch = null, longT = null, lastTap = 0;
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        start = { x: e.clientX, y: e.clientY, cx: R.cam.x, cy: R.cam.y, t: performance.now() }; panning = false;
        clearTimeout(longT);
        longT = setTimeout(() => { if (!panning && ptrs.size === 1 && !pinch) { const tile = R.screenToTile(start.x, start.y); if (tile >= 0) this.tileInfo(tile); start = null; } }, 520);
      } else if (ptrs.size === 2) {
        clearTimeout(longT);
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: R.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        start = null;
      }
    });
    cv.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        R.setZoom(pinch.z * d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!panning && Math.hypot(dx, dy) > 9) { panning = true; clearTimeout(longT); }
      if (panning) { R.camAnim = null; R.cam.x = start.cx - dx / R.cam.z; R.cam.y = start.cy - dy / R.cam.z; R.clampCam(); R.dirty = true; R.miniDirty = true; }
    });
    const end = e => {
      clearTimeout(longT);
      const had = ptrs.has(e.pointerId);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = pinch && ptrs.size === 0 ? null : pinch;
      if (!had) return;
      if (start && !panning && e.type === 'pointerup' && ptrs.size === 0) {
        const tile = R.screenToTileSnap(e.clientX, e.clientY, this.tapFilter());
        if (tile >= 0) this.onTap(tile);
      }
      if (ptrs.size === 0) { start = null; pinch = null; panning = false; }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', e => { e.preventDefault(); R.setZoom(R.cam.z * Math.pow(1.0018, -e.deltaY), e.clientX, e.clientY); }, { passive: false });
    cv.addEventListener('mousemove', e => { if (e.buttons || !G) return; });
    // minicarte
    const mini = $('mini');
    const miniNav = e => { if (!G) return; const r = mini.getBoundingClientRect(); const [wx, wy] = R.miniToWorld(e.clientX - r.left, e.clientY - r.top); R.cam.x = wx; R.cam.y = wy; R.clampCam(); R.dirty = true; R.miniDirty = true; };
    mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); miniNav(e); });
    mini.addEventListener('pointermove', e => { if (e.buttons) miniNav(e); });
    // clavier (bureau)
    document.addEventListener('keydown', e => this.onKey(e));
    // empêcher le zoom de page iOS
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault());
  },
  onKey(e) {
    if (!G || this.showingModal || this.cityOpen || e.target.tagName === 'INPUT') { if (e.key === 'Escape') this.closeTop(); return; }
    const u = G.units[this.sel];
    const dirKeys = { ArrowUp: 0, Numpad8: 0, Numpad9: 1, ArrowRight: 2, Numpad6: 2, Numpad3: 3, ArrowDown: 4, Numpad2: 4, Numpad1: 5, ArrowLeft: 6, Numpad4: 6, Numpad7: 7 };
    const k = e.code in dirKeys ? dirKeys[e.code] : e.key in dirKeys ? dirKeys[e.key] : -1;
    if (k >= 0 && u) { e.preventDefault(); const n = MAP.neighbor(u.tile, k); if (n >= 0) this.tryMove(u, n); return; }
    const key = e.key.toLowerCase();
    if (e.key === 'Enter') { this.endTurn(); return; }
    if (!u) { if (key === 'c') this.citiesPanel(); return; }
    const acts = { b: () => canFoundCity(u) && this.foundCityUI(u), f: () => { u.fort = 1; u.done = true; this.afterAction(u); }, s: () => { u.sentry = 1; this.afterAction(u); }, ' ': () => { u.done = true; this.afterAction(u); }, w: () => { u.waitTurn = G.turn; this.selectUnit(this.nextUnit(false, u.id)); },
      r: () => workOptions(u).includes('road') && (startWork(u, 'road'), this.afterAction(u)), i: () => workOptions(u).includes('irr') && (startWork(u, 'irr'), this.afterAction(u)), m: () => workOptions(u).includes('mine') && (startWork(u, 'mine'), this.afterAction(u)) };
    if (acts[key]) { e.preventDefault(); acts[key](); }
  },
  // quelles cases conviennent à l'unité sélectionnée (pour la tolérance de toucher)
  tapFilter() {
    const u = G && G.units[this.sel];
    if (!u || u.owner !== G.human) return null;
    const d = UNIT[u.type];
    return t => {
      if (t === u.tile || cityAt(t) || unitsAt(t).length) return true;
      if (!G.civs[G.human].known[t]) return false;
      return d.sea ? G.tiles[t].t === 'ocean' : G.tiles[t].t !== 'ocean';
    };
  },
  // explique pourquoi aucun trajet n'existe
  explainNoPath(u, tile) {
    const d = UNIT[u.type], t = G.tiles[tile], ow = tileOwner(tile);
    if (!d.sea && t.t === 'ocean') return this.toast(`Vos ${d.name} ne peuvent pas aller en mer sans navire. Touchez une case de terre.`, '🌊', null, 3500);
    if (d.sea && t.t !== 'ocean') return this.toast('Un navire ne peut aller que sur l’eau ou dans vos villes côtières.', '⚓', null, 3500);
    if (ow >= 0 && ow !== G.human && G.civs[G.human].rel[ow] === 'peace' && d.mil) return this.toast(`Le traité de paix avec les ${G.civs[ow].name} interdit d’entrer sur leur territoire.`, '📜', null, 3500);
    this.toast('Aucun chemin connu : la case est isolée ou le passage traverse des zones inexplorées.', '🧭', null, 3500);
  },
  async onTap(tile) {
    if (!G || this.busy) return;
    const civ = G.civs[G.human];
    const u = G.units[this.sel];
    const city = cityAt(tile);
    R.hoverTile = -1;
    // confirmation d'un trajet
    if (u && this.pendingTarget === tile) { SFX.play('click'); return this.setGoto(u, tile); }
    const ownHere = unitsAt(tile).some(x => x.owner === G.human);
    // case voisine : déplacement / attaque (une case occupée par vos unités sert plutôt à les sélectionner)
    if (u && u.owner === G.human && MAP.dist(u.tile, tile) === 1 && u.mv > 0 && (!ownHere || (city && city.owner === G.human) || UNIT[u.type].sea !== UNIT[unitsAt(tile).find(x => x.owner === G.human).type].sea)) {
      return this.tryMove(u, tile);
    }
    if (city && city.owner === G.human) {
      // unités dans la ville ? si la sélection n'y est pas, sélectionner d'abord ; deuxième tap = écran de ville
      return this.openCity(city);
    }
    const mine = unitsAt(tile).filter(x => x.owner === G.human && (!x.carriedBy || true));
    if (mine.length) {
      if (mine.length === 1) { this.selectUnit(mine[0].id, false); return; }
      return this.stackChooser(tile);
    }
    if (!civ.known[tile] && !(u && u.owner === G.human)) return;
    if (u && u.owner === G.human && u.tile !== tile) {
      const en = civ.known[tile] ? enemyAt(G.human, tile) : null;
      const p = findPath(u, tile, { attack: !!en, unknown: true, closest: true, maxNodes: 6000 });
      if (!p) { SFX.play('error'); this.explainNoPath(u, tile); R.path = null; this.pendingTarget = -1; return; }
      R.path = p; this.pendingTarget = tile; R.dirty = true;
      this.toast('Touchez à nouveau la destination pour confirmer.', '👣', null, 1600);
      return;
    }
    this.tileInfo(tile);
  },
  // débarquement : chaque passager encore capable de bouger descend sur la case de terre choisie
  unloadUI(ship, to) {
    const list = cargoOf(ship);
    const go = async (units) => {
      this.busy = true; let moved = 0, tired = 0, last = null;
      for (const x of units) {
        if (x.mv <= 0) { tired++; continue; }
        x.sentry = 0; x.fort = 0; x.done = false;
        const r = stepUnit(x, to);
        if (r === 'moved' || r === 'captured') { moved++; last = x; await R.waitAnims(); }
      }
      this.busy = false; this.updateHud();
      if (!moved) { SFX.play('error'); this.toast(tired ? 'Les passagers ont déjà bougé ce tour : débarquement au prochain tour.' : 'Impossible de débarquer ici.', '⚓'); return; }
      if (tired) this.toast(`${plural(tired, 'passager')} ${tired > 1 ? 'débarqueront' : 'débarquera'} au prochain tour.`, '⚓');
      this.selectUnit(last.id, false);
    };
    const body = h('div', { class: 'list' });
    let m;
    for (const x of list) {
      const d = UNIT[x.type];
      body.append(h('button', { class: 'row', onclick: () => { m.close(); setTimeout(() => go([x]), 200); } },
        h('span', { class: 'u-ico sm', style: { background: G.civs[x.owner].color } }, this.uIcon(x.type)),
        h('span', { class: 'grow' }, h('b', null, d.name + (x.vet ? ' ★' : '')), h('small', null, x.mv > 0 ? `👣 ${Math.ceil(x.mv / 3)}/${maxMoves(x) / 3} · prêt à débarquer` : 'a déjà bougé ce tour')),
        h('span', { class: 'chev' }, '›')));
    }
    m = this.modal({ title: 'Débarquer', body, buttons: [
      { label: 'Annuler', value: false },
      { label: 'Tout débarquer', primary: true, action: () => { setTimeout(() => go(list), 200); } }] });
  },
  stackChooser(tile, cargoOnly = false) {
    let list = unitsAt(tile).filter(x => x.owner === G.human);
    if (cargoOnly) { const ship = G.units[this.sel]; list = cargoOf(ship); }
    const body = h('div', { class: 'list' });
    const m = this.modal({ title: cargoOnly ? 'Cargaison' : 'Unités sur la case', body, buttons: [
      { label: 'Tout réveiller', action: () => { list.forEach(x => { x.fort = 0; x.sentry = 0; x.done = false; }); this.updateUnitPanel(); } },
      { label: 'Fermer', primary: true }] });
    for (const x of list) {
      const d = UNIT[x.type];
      body.append(h('button', { class: 'row', onclick: () => { x.sentry = 0; x.fort = 0; x.done = false; m.close(); this.selectUnit(x.id, false); } },
        h('span', { class: 'u-ico sm', style: { background: G.civs[x.owner].color } }, this.uIcon(x.type)),
        h('span', { class: 'grow' }, h('b', null, d.name + (x.vet ? ' ★' : '')), h('small', null, `⚔${d.a} 🛡${d.d} 👣${Math.ceil(x.mv / 3)}/${maxMoves(x) / 3} ❤${x.hp}/${d.hp}` + (x.fort ? ' · fortifiée' : x.sentry ? ' · en veille' : x.work ? ' · travaux' : x.carriedBy ? ' · à bord' : ''))),
        h('span', { class: 'chev' }, '›')));
    }
  },
  tileInfo(tile) {
    const civ = G.civs[G.human];
    if (!civ.known[tile]) return;
    const t = G.tiles[tile], def = TERRAIN[t.t];
    const [f, s, tr] = tileYield(tile, null, G.human);
    const vis = visibility(G.human)[tile];
    const ow = tileOwner(tile);
    const lines = [];
    lines.push(h('div', { class: 'yields big' }, h('span', { class: 'y-f' }, '🌾 ' + f), h('span', { class: 'y-s' }, '⚒️ ' + s), h('span', { class: 'y-t' }, '🪙 ' + tr)));
    { const loss = penaltyLoss(tile, null, G.human); if (loss.some(v => v > 0)) lines.push(h('p', { class: 'dim' }, `Despotisme : −1 ${['🌾', '⚒️', '🪙'].filter((_, k) => loss[k] > 0).join(' ')} (une case qui produirait plus de 2 en perd 1 ; la Monarchie supprime cette pénalité).`)); }
    const feats = [];
    if (t.sp >= 0) feats.push(def.sp[t.sp].icon + ' ' + def.sp[t.sp].name);
    if (t.river) feats.push('〰️ Rivière');
    if (t.rail) feats.push('🚂 Voie ferrée'); else if (t.road) feats.push('🛤️ Route'); if (t.irr) feats.push('💧 Irrigation'); if (t.farm) feats.push('🌾 Champs cultivés'); if (t.mine) feats.push('⛏️ Mine');
    if (t.hut) feats.push('🛖 Ruines inexplorées');
    { const r = tileResource(tile); if (r) feats.push(`Ressource stratégique : ${RESOURCES[r].icon} ${RESOURCES[r].name}` + (t.mine || cityAt(tile) ? ' (exploitée)' : ' — à exploiter par une mine')); }
    if (feats.length) lines.push(h('p', null, feats.join(' · ')));
    lines.push(h('p', { class: 'dim' }, `Déplacement ${def.mv} · Défense ×${def.def * (t.river ? 1.25 : 1)}` + (ow >= 0 ? ` · Territoire des ${G.civs[ow].name}` : '')));
    const c = cityAt(tile);
    if (c && c.owner !== G.human) lines.push(h('p', null, `🏙️ ${c.name} (${c.size}) — ${G.civs[c.owner].name}`));
    if (vis) for (const x of unitsAt(tile)) if (x.owner !== G.human) { const d = UNIT[x.type]; lines.push(h('p', null, `${d.icon} ${d.name} (${G.civs[x.owner].name}) ⚔${d.a} 🛡${d.d} ❤${x.hp}/${d.hp}${x.vet ? ' ★' : ''}`)); }
    const u = G.units[this.sel];
    const buttons = [];
    if (u && u.owner === G.human && u.tile !== tile && !this.busy) {
      buttons.push({ label: MAP.dist(u.tile, tile) === 1 ? 'Déplacer ici' : 'Aller ici', action: () => {
        setTimeout(() => { if (!G.units[u.id]) return; if (MAP.dist(u.tile, tile) === 1) this.tryMove(u, tile); else if (findPath(u, tile, { unknown: true, closest: true, maxNodes: 6000 })) this.setGoto(u, tile); else { SFX.play('error'); this.explainNoPath(u, tile); } }, 200);
      } });
    }
    buttons.push({ label: 'OK', primary: true });
    this.modal({ title: t.t === 'ocean' ? (t.shallow ? 'Hauts-fonds' : 'Haute mer') : def.name, body: h('div', null, ...lines), buttons, small: true });
  },

  // ============================================================== tours
  async startPlayerTurn() {
    this.busy = true;
    this.updateHud();
    const civ = G.civs[G.human];
    // ordres permanents
    for (const u of civUnits(G.human)) {
      if (!G.units[u.id]) continue;
      // réveil des sentinelles si un ennemi approche
      if ((u.sentry || u.fort) && dangerAt(G.human, u.tile) && !cityAt(u.tile)) { u.sentry = 0; }
      if (u.sentry && dangerAt(G.human, u.tile)) u.sentry = 0;
      if (u.order && u.mv > 0) { try { await executeOrders(u); } catch (e) { console.error(e); } }
    }
    this.busy = false;
    for (const c of G.civs) if (c.alive && shipOf(c.idx).launch) { const n = shipArrival(c.idx) - G.turn; if (n > 0 && n < SHIP_FLIGHT) this.toast(`${c.idx === G.human ? 'Votre vaisseau' : `Vaisseau des ${c.name}`} : arrivée dans ${plural(n, 'tour')}.`, '🚀', null, 3500); }
    // villes sans production
    for (const c of civCities(G.human)) if (!c.prod) this.queue.push(() => this.chooseProduction(c, true));
    if (!civ.researching && researchable(G.human).length && civCities(G.human).length) this.queue.push(() => this.chooseTech(true));
    this.updateHud();
    const next = this.nextUnit();
    this.selectUnit(next);
    if (!next) { const c = civCities(G.human)[0]; }
    if (!saveGame() && !this._saveWarned) { this._saveWarned = true; this.toast('Sauvegarde impossible : mémoire pleine. Supprimez une ancienne partie (Menu → Mes parties).', '⚠️', null, 6000); }
    this.pump();
  },
  async endTurn() {
    if (this.busy || !G || G.over && G.over.final) return;
    if (this.showingModal) return;
    this.busy = true; this.selectUnit(0, false);
    $('btn-end').disabled = true;
    $('aiturn').classList.add('show');
    SFX.play('turn');
    await new Promise(r => setTimeout(r, 30));
    this.report = [];
    try { await runEndTurn(); } catch (e) { console.error(e); }
    $('aiturn').classList.remove('show');
    this.busy = false;
    this.militaryReport();
    await this.startPlayerTurn();
  },

  // Rapport militaire de fin de tour : attaques subies et villes menacées
  militaryReport() {
    const rows = [...(this.report || [])];
    this.report = [];
    for (const c of civCities(G.human)) {
      let n = 0;
      for (const t of MAP.inRadius(c.tile, 2)) for (const x of unitsAt(t)) if (x.owner !== G.human && atWar(x.owner, G.human) && UNIT[x.type].a > 0 && visibility(G.human)[t]) n++;
      if (!n) continue;
      const d = cityDefenders(c).length;
      rows.push({ icon: d ? '⚠️' : '🚨', text: `${c.name} menacée : ${plural(n, 'unité ennemie', 'unités ennemies')} à proximité, ${d ? plural(d, 'défenseur') : 'aucun défenseur !'}`, tile: c.tile, bad: !d, city: true });
      R.effect(c.tile, 'ring', { color: '#ef6b5e', dur: 2500 });
    }
    if (!rows.some(r => r.city || r.bad)) return;
    this.queue.unshift(() => {
      const body = h('div', { class: 'list' });
      const m = this.modal({ icon: '⚔️', title: 'Rapport militaire', body, buttons: [{ label: 'Compris', primary: true }] });
      for (const r of rows) body.append(h('button', { class: 'row' + (r.bad ? ' alert-row' : ''), onclick: () => { m.close(); R.centerOn(r.tile); } },
        h('span', { class: 'p-ico' }, r.icon), h('span', { class: 'grow' }, h('b', null, r.text)), h('span', { class: 'chev' }, '›')));
      return m;
    });
  },

  // ============================================================== modales
  modal({ title, body, buttons = [{ label: 'OK', primary: true }], wide = false, small = false, icon = null, cls = '' }) {
    const root = $('modals');
    const back = h('div', { class: 'modal-back' });
    let resolve; const p = new Promise(r => resolve = r);
    const close = (v) => { back.classList.add('out'); setTimeout(() => { back.remove(); if (!root.children.length) this.fixViewport(); }, 180); this.showingModal = root.children.length > 1; resolve(v); setTimeout(() => this.pump(), 200); };
    const card = h('div', { class: 'modal' + (wide ? ' wide' : '') + (small ? ' small' : '') + (cls ? ' ' + cls : '') });
    if (icon) card.append(h('div', { class: 'm-icon' }, icon));
    if (title) card.append(h('h2', null, title));
    const b = h('div', { class: 'm-body' }); if (typeof body === 'string') b.innerHTML = body; else if (body) b.append(body);
    card.append(b);
    if (buttons && buttons.length) {
      const bar = h('div', { class: 'm-buttons' });
      for (const bt of buttons) bar.append(h('button', { class: 'btn' + (bt.primary ? ' primary' : '') + (bt.danger ? ' danger' : ''), onclick: () => { SFX.play('click'); // seule une action qui renvoie false garde la fenêtre ouverte (un bouton de valeur false, comme « Annuler », la ferme)
        const v = bt.action ? bt.action() : undefined; if (!(bt.action && v === false)) close(bt.value ?? bt.label); } }, bt.label));
      card.append(bar);
    }
    back.append(card);
    back.addEventListener('pointerdown', e => { if (e.target === back && small) close(null); });
    root.append(back);
    this.showingModal = true;
    p.close = close;
    return Object.assign(p, { close, el: card });
  },
  // iOS peut faire défiler ou zoomer la page entière derrière une feuille qui défile (arbre des connaissances) :
  // on remet la page en place et on recalcule la carte quand la dernière feuille se ferme.
  fixViewport() {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    document.documentElement.scrollLeft = document.documentElement.scrollTop = 0;
    document.body.scrollLeft = document.body.scrollTop = 0;
    R.resize();
  },
  closeTop() { const root = $('modals'); const last = root.lastElementChild; if (last) last.querySelector('.m-buttons .btn:last-child')?.click(); else if (this.cityOpen) this.closeCity(); },
  confirm(title, body, okLabel = 'Confirmer') {
    return new Promise(res => { const m = this.modal({ title, body: typeof body === 'string' ? h('p', null, body) : body, buttons: [{ label: 'Annuler', value: false }, { label: okLabel, primary: true, value: true }] }); m.then(v => res(v === true)); });
  },
  askText(title, label, def) {
    const inp = h('input', { type: 'text', value: def, maxlength: 24, id: 'ask-input', autocomplete: 'off' });
    return new Promise(res => {
      const m = this.modal({ title, body: h('div', null, h('label', { for: 'ask-input' }, label), inp), buttons: [{ label: 'Annuler', value: '__cancel' }, { label: 'Valider', primary: true, value: '__ok' }] });
      m.then(v => res(v === '__ok' ? inp.value.trim() : null));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') m.close('__ok'); });
    });
  },
  pump() {
    if (this.showingModal || this.cityOpen || this.pumping) return;
    const f = this.queue.shift(); if (!f) return;
    this.pumping = true;
    Promise.resolve(f()).finally(() => { this.pumping = false; setTimeout(() => this.pump(), 60); });
  },
  notify(opts) { this.queue.push(() => this.modal(opts)); this.pump(); },
  // Résultat du choix après la prise d'une ville (les technologies ont leur propre annonce)
  showCaptureResult(name, res) {
    if (!res) return;
    if (res.mode === 'raze') { SFX.play('attack'); this.toast(`${name} est rasée : ${res.gold} 🪙 pillés` + (res.techs.length ? '' : ', aucune découverte.'), '🔥'); }
    else this.toast(`${name} est annexée` + (res.techs.length ? ` : ${res.techs.length} technologie${res.techs.length > 1 ? 's' : ''} acquise${res.techs.length > 1 ? 's' : ''}.` : '.'), '🏛️');
    R.citySprites = {}; R.dirty = true; R.miniDirty = true; this.updateHud();
  },
  toast(text, icon = 'ℹ️', tile = null, ms = 3200) {
    const box = $('toasts');
    for (const old of box.children) if (old.dataset.text === text) old.remove();
    const t = h('div', { class: 'toast', onclick: () => { if (tile != null) R.centerOn(tile); t.remove(); } }, h('span', { class: 'ico' }, icon), h('span', null, text));
    t.dataset.text = text;
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  },

  // ============================================================== événements
  bindEvents() {
    EV.on('unitMoved', (u, from, to) => { R.animateMove(u, from, to); if (u.owner === G.human) SFX.play('move'); R.miniDirty = true; });
    EV.on('unitKilled', () => { R.dirty = true; });
    EV.on('combat', r => {
      R.effect(r.tile, 'boom');
      const human = G.human;
      const involved = r.att.owner === human || r.def.owner === human;
      if (involved || nearVision(human)[r.tile]) SFX.play('attack');
      if (!involved) return;
      setTimeout(() => SFX.play((r.attWon ? r.att.owner : r.def.owner) === human ? 'win' : 'lose'), 380);
      const an = UNIT[r.att.type].name, dn = UNIT[r.def.type].name;
      const ac = G.civs[r.att.owner], dc = G.civs[r.def.owner];
      if (r.att.owner === human) {
        if (r.attWon) { R.effect(r.tile, 'text', { text: 'Victoire !', color: '#9ff59a' }); this.toast(`${an} a vaincu ${dn} (${dc.name})` + (r.stackKilled > 1 ? ` — ${r.stackKilled} unités détruites` : '') + (r.promoted === 'att' ? ' · promu vétéran ★' : ''), '⚔️', r.tile); }
        else { R.effect(r.tile, 'text', { text: 'Défaite', color: '#ff8a7a' }); this.toast(`${an} a été détruit par ${dn} (${dc.name}).`, '💀', r.tile); }
      } else {
        const city = cityAt(r.tile);
        const where = city ? `${city.name} attaquée : ` : '';
        const left = city ? cityDefenders(city).length : 0;
        const tail = city && r.attWon ? (left ? ` Il reste ${plural(left, 'défenseur')}.` : ' ⚠️ Plus aucun défenseur !') : '';
        const text = r.attWon
          ? `${where}défaite de vos ${dn} face à ${an} (${ac.name})` + (r.stackKilled > 1 ? ` — ${r.stackKilled} unités perdues` : '') + '.' + tail
          : `${where}victoire de vos ${dn} sur ${an} (${ac.name})` + (r.promoted === 'def' ? ' · promotion vétéran ★' : '') + '.';
        const icon = r.attWon ? '💀' : '🛡️';
        this.report.push({ icon, text, tile: r.tile, bad: r.attWon, city: !!city });
        this.toast(text, icon, r.tile, city ? 6000 : 3200);
        if (city) R.effect(r.tile, 'ring', { color: r.attWon ? '#ef6b5e' : '#7fd88a' });
      }
    });
    EV.on('cityFounded', c => {
      R.citySprites = {};
      if (c.owner === G.human) { SFX.play('city'); R.effect(c.tile, 'ring'); this.toast(`${c.name} est fondée !`, '🏛️', c.tile); }
      R.dirty = true; R.miniDirty = true;
    });
    EV.on('cityCaptured', e => {
      const H = G.human;
      if (e.to === H && e.choice) {
        SFX.play('win');
        const c = e.city, pv = e.preview || {};
        const nT = n => n ? `${n} technologie${n > 1 ? 's' : ''}` : 'aucune technologie (rien de neuf à apprendre)';
        this.queue.push(() => {
          if (!c.capture || !G.cities[c.id]) return; // déjà réglé (fin de tour)
          R.centerOn(c.tile);
          return this.modal({ icon: '🏴', title: `${e.name} est prise !`, body: h('div', null,
            h('p', null, `Vos troupes ont pris ${e.name} aux ${G.civs[e.from].name}.` + (e.loot ? ` Butin du trésor : ${e.loot} 🪙.` : '')),
            h('p', null, h('b', null, 'Annexer : '), `vous gardez la ville (${c.size} hab.) et ses savants vous livrent ${nT(pv.annexTechs)}.`),
            h('p', null, h('b', null, 'Raser : '), `la ville disparaît, pillage de ${pv.razeGold} 🪙` + (pv.razeTech ? ', et une chance sur deux de découvrir une technologie.' : '.')
              + (pv.wonders ? ' Ses merveilles seront perdues.' : ''))),
            buttons: [
              { label: '🔥 Raser', danger: true, action: () => this.showCaptureResult(e.name, resolveCapture(c, 'raze')) },
              { label: '🏛️ Annexer', primary: true, action: () => this.showCaptureResult(e.name, resolveCapture(c, 'annex')) },
            ] });
        });
        this.pump();
      } else if (e.to === H) {
        SFX.play('win');
        const sp = e.spoils || {};
        this.notify({ icon: '🏴', title: e.destroyed ? `${e.name} est rasée` : `${e.name} est à vous !`, body: h('div', null,
          h('p', null, e.destroyed ? 'La ville, trop petite, a été détruite.' : `Vos troupes ont pris ${e.name} aux ${G.civs[e.from].name}.`),
          e.loot ? h('p', null, `Butin : ${e.loot} 🪙`) : null, sp.gold ? h('p', null, `Pillage : ${sp.gold} 🪙`) : null,
          (sp.techs || []).length ? h('p', null, `Vos savants découvrent : ${sp.techs.map(t => TECH[t].name).join(', ')}`) : null) });
      } else if (e.from === H) {
        SFX.play('lose');
        this.notify({ icon: '🔥', title: `${e.name} est tombée`, body: h('p', null, `Les ${G.civs[e.to].name} ont ${e.destroyed ? 'détruit' : 'pris'} ${e.name}.` + (e.loot ? ` Ils ont pillé ${e.loot} 🪙.` : '')) });
      } else if (G.civs[H].known[e.tile]) this.toast(`Les ${G.civs[e.to].name} ont pris ${e.name} aux ${G.civs[e.from].name}.`, '🏴', e.tile);
      R.citySprites = {}; R.dirty = true; R.miniDirty = true;
    });
    EV.on('captureResolved', e => { if (e.city.owner === G.human) this.toast(`${e.city.name} est annexée.`, '🏛️', e.city.tile); });
    EV.on('tech', (ci, id, source) => {
      if (ci !== G.human) return;
      SFX.play('tech');
      const t = TECH[id];
      const unlocks = techUnlocks(id);
      this.notify({ icon: '💡', title: t.name, cls: 'tech-modal', body: h('div', null,
        h('p', { class: 'dim' }, source === 'research' ? 'Vos savants ont fait une découverte.' : `Découverte obtenue (${source}).`),
        unlocks.length ? h('div', { class: 'unlocks' }, ...unlocks.map(u => h('span', { class: 'chip' }, u))) : null) });
      this.updateHud();
    });
    EV.on('shipLaunch', (ci, cap) => {
      const mine = ci === G.human, civ = G.civs[ci];
      SFX.play('wonder');
      // annonce prioritaire : avant les choix de production en attente
      this.queue.unshift(() => this.modal({ icon: '🚀', title: mine ? 'Décollage !' : `Les ${civ.name} ont lancé leur vaisseau !`, cls: 'wonder-modal', body: h('div', null,
        h('p', null, `Arrivée dans ${SHIP_FLIGHT} tours, en ${yearLabel(shipArrival(ci))}`),
        h('p', { class: 'dim' }, mine ? `Défendez ${cap.name} : si votre capitale tombe pendant le vol, le vaisseau est perdu.` : `Pour les arrêter, prenez leur capitale, ${cap.name}, avant l’arrivée.`)),
        buttons: [{ label: `Voir ${cap.name}`, action: () => { R.centerOn(cap.tile); } }, { label: 'Compris', primary: true }] }));
      this.pump();
    });
    EV.on('shipFail', ci => {
      const mine = ci === G.human;
      this.notify({ icon: '💥', title: mine ? 'Votre vaisseau est perdu' : `Le vaisseau des ${G.civs[ci].name} est perdu`, body: h('p', null, mine ? 'Votre capitale est tombée pendant le vol. Le Programme spatial reste acquis, mais les composants sont à reconstruire.' : 'Leur capitale est tombée pendant le vol : la mission a échoué.') });
    });
    EV.on('satelliteSwitch', c => c.owner === G.human && this.toast(`Spoutnik a été lancé ailleurs : ${c.name} poursuit avec votre propre satellite, sans perte de production.`, '📡', c.tile, 6000));
    EV.on('shipArrive', ci => this.toast(ci === G.human ? 'Votre vaisseau a atteint les étoiles !' : `Le vaisseau des ${G.civs[ci].name} a atteint les étoiles.`, '🚀', null, 5000));
    EV.on('built', (c, p, u) => {
      if (p.kind === 'build' && BUILD[p.id].ship) return this.shipBuilt(c, p.id);
      if (p.id === 'sputnik' && c.owner === G.human) { R.dirty = true; R.miniDirty = true; }
      if (p.kind === 'build' && BUILD[p.id].wonder) {
        SFX.play('wonder');
        const mine = c.owner === G.human;
        this.notify({ icon: BUILD[p.id].icon, title: BUILD[p.id].name, cls: 'wonder-modal', body: h('div', null,
          h('p', null, mine ? `${c.name} a achevé une merveille du monde !` : `Les ${G.civs[c.owner].name} ont achevé cette merveille à ${G.civs[G.human].known[c.tile] ? c.name : 'une ville lointaine'}.`),
          h('p', { class: 'dim' }, BUILD[p.id].desc)) });
        return;
      }
      if (c.owner !== G.human) return;
      SFX.play('build');
      if (p.kind === 'build') { this.toast(`${c.name} a construit : ${BUILD[p.id].name}`, BUILD[p.id].icon, c.tile, 4200); this.queue.push(() => this.chooseProduction(c, true)); this.pump(); }
      else this.toast(`${c.name} a produit : ${UNIT[p.id].name}`, UNIT[p.id].icon, c.tile);
    });
    EV.on('hut', (u, msg) => { if (u.owner === G.human) { SFX.play('win'); this.notify({ icon: '🛖', title: 'Ruines anciennes', body: h('p', null, msg), small: true }); this.updateHud(); } });
    EV.on('contact', (a, b) => {
      const H = G.human; if (a !== H && b !== H) return;
      const o = G.civs[a === H ? b : a];
      this.notify({ icon: '🤝', title: `Rencontre : les ${o.name}`, body: h('div', null,
        h('p', null, h('b', null, o.leader), ` vous salue au nom de la civilisation ${o.adj}.`),
        h('p', { class: 'dim' }, 'Vous êtes en paix. Vos troupes ne peuvent pas entrer sur leur territoire tant que dure le traité.')),
        buttons: [{ label: 'Déclarer la guerre', danger: true, action: () => { setRelation(H, o.idx, 'war', 'declare'); } }, { label: 'Paix', primary: true }] });
    });
    EV.on('relation', (a, b, rel, reason) => {
      const H = G.human;
      if (a !== H && b !== H) { if (G.civs[H].contact[a] && G.civs[H].contact[b]) this.toast(`${G.civs[a].name} et ${G.civs[b].name} : ${rel === 'war' ? 'guerre !' : 'paix signée.'}`, rel === 'war' ? '⚔️' : '🕊️'); return; }
      const o = G.civs[a === H ? b : a];
      SFX.play(rel === 'war' ? 'war' : 'peace');
      if (rel === 'war' && a !== H) this.notify({ icon: '⚔️', title: 'Déclaration de guerre', body: h('p', null, `${o.leader} déclare la guerre à votre peuple ! Les ${o.name} sont désormais vos ennemis.`) });
      else if (rel === 'peace') this.toast(`Traité de paix signé avec les ${o.name}.`, '🕊️');
      this.updateHud();
    });
    EV.on('needWar', (u, owner, to) => {
      if (u.owner !== G.human) return;
      const o = G.civs[owner];
      this.queue.push(async () => {
        const ok = await this.confirm('Rompre le traité ?', `Attaquer les ${o.name} rompra la paix et déclenchera la guerre.`, 'Déclarer la guerre');
        if (ok) { setRelation(G.human, owner, 'war', 'declare'); if (G.units[u.id]) await this.tryMove(u, to); }
      });
      this.pump();
    });
    EV.on('aiDemand', (ai, hu, amount) => {
      const o = G.civs[ai];
      this.notify({ icon: '👑', title: `Ultimatum des ${o.name}`, body: h('p', null, `${o.leader} exige un tribut de ${amount} 🪙. Sinon, ce sera la guerre.`),
        buttons: [{ label: 'Refuser', danger: true, action: () => setRelation(ai, hu, 'war', 'declare') }, { label: `Payer ${amount} 🪙`, primary: true, action: () => { G.civs[hu].gold -= amount; G.civs[ai].gold += amount; G.civs[ai].attitude[hu] = (G.civs[ai].attitude[hu] || 0) + 15; this.updateHud(); } }] });
    });
    EV.on('aiOffer', (ai, hu, kind) => {
      const o = G.civs[ai];
      this.notify({ icon: '🕊️', title: `Proposition des ${o.name}`, body: h('p', null, `${o.leader} propose de cesser les hostilités et de signer la paix.`),
        buttons: [{ label: 'Refuser', action: () => { G.civs[ai].attitude[hu] = (G.civs[ai].attitude[hu] || 0) - 10; } }, { label: 'Signer la paix', primary: true, action: () => setRelation(ai, hu, 'peace', 'treaty') }] });
    });
    EV.on('eliminated', ci => { const o = G.civs[ci]; if (ci !== G.human) this.notify({ icon: '🏳️', title: `Fin des ${o.name}`, body: h('p', null, `La civilisation ${o.adj} a disparu de l’histoire.`) }); });
    EV.on('victory', o => this.queue.push(() => this.endScreen(o)) && this.pump());
    EV.on('disorder', c => this.toast(`Désordre civil à ${c.name} ! Production et commerce bloqués.`, '🔥', c.tile, 5000));
    EV.on('orderRestored', c => this.toast(`L’ordre est rétabli à ${c.name}.`, '🕊️', c.tile));
    EV.on('famine', (c, settler) => c.owner === G.human && this.toast(settler ? `Famine à ${c.name} : des colons ont été perdus.` : `Famine à ${c.name} : la population diminue.`, '🥀', c.tile));
    EV.on('shipLost', (u, cargo) => { if (u.owner === G.human) { SFX.play('lose'); this.toast(`Naufrage ! Votre ${UNIT[u.type].name} a sombré en haute mer` + (cargo ? ` avec ${plural(cargo, 'unité')} à bord.` : '.'), '🌊', u.tile, 6000); this.report.push({ icon: '🌊', text: `Naufrage : ${UNIT[u.type].name} perdue en haute mer` + (cargo ? ` (${plural(cargo, 'unité')} à bord)` : ''), tile: u.tile, bad: true, city: false }); } });
    EV.on('governor', c => this.toast(`${c.name} allait souffrir de la famine : répartition automatique rétablie.`, '🌾', c.tile, 4500));
    EV.on('needAqueduct', c => this.toast(`${c.name} a besoin d’un ${c.size >= 16 ? 'réseau d’égouts' : 'aqueduc'} pour grandir.`, '🚰', c.tile));
    EV.on('cantBuildSettlers', c => this.toast(`${c.name} doit atteindre 2 habitants pour former des colons.`, '🏕️', c.tile));
    EV.on('wonderLost', (c, id) => { if (c.owner === G.human) { this.toast(`${BUILD[id].name} a été construite ailleurs. ${c.name} doit choisir une autre production.`, '😞', c.tile, 5000); this.queue.push(() => this.chooseProduction(c, true)); } });
    EV.on('sold', (c, b) => c.owner === G.human && this.toast(`Trésor vide : ${BUILD[b].name} de ${c.name} a été vendu.`, '💸', c.tile, 5000));
    EV.on('upkeepStall', (c, st) => { if (c.owner !== G.human) return; const text = `${c.name} : production à 0, tout part dans l’entretien de ${plural(st.unitCost, 'unité')}.`; this.toast(text, '⚒️', c.tile, 5500); this.report.push({ icon: '⚒️', text, tile: c.tile, bad: true, city: true }); });
    EV.on('disbanded', (c, u) => c.owner === G.human && this.toast(`${c.name} ne peut plus entretenir ${UNIT[u.type].name} : unité dissoute.`, '⚠️', c.tile));
    EV.on('barbarians', (ci, tile) => ci === G.human && this.toast('Des barbares ont été aperçus près de vos frontières !', '🪓', tile, 5000));
    EV.on('newGov', ci => { if (ci === G.human) { this.notify({ icon: '📜', title: 'Nouveau gouvernement', body: h('p', null, `Votre peuple adopte : ${GOVS[G.civs[ci].gov].name}. ${GOVS[G.civs[ci].gov].desc}`) }); this.updateHud(); } else if (G.civs[G.human].contact[ci]) this.toast(`Les ${G.civs[ci].name} adoptent : ${GOVS[G.civs[ci].gov].name}.`, '📜'); });
    EV.on('revolution', ci => { if (ci === G.human) this.toast('Révolution ! Le pays traverse une période d’anarchie.', '✊', null, 5000); });
    EV.on('workDone', (tile, k, owner) => { R.dirty = true; });
    EV.on('needResource', (c, r) => { const k = c.id + ':' + G.turn; if (this._needRes === k) return; this._needRes = k; this.toast(`${c.name} attend un accès à ${RESOURCES[r].icon} ${RESOURCES[r].name} (mine ou achat) pour achever ${prodName(c.prod)}.`, RESOURCES[r].icon, c.tile, 3500); });
    EV.on('dealEnded', (d, why) => {
      const H = G.human; if (d.from !== H && d.to !== H) return;
      const other = G.civs[d.from === H ? d.to : d.from], r = RESOURCES[d.res];
      const txt = { expired: 'arrive à échéance', war: 'est rompu par la guerre', unpaid: 'est rompu faute de paiement', gone: 'prend fin', lost: 'est rompu : la mine a été perdue' }[why] || 'prend fin';
      this.toast(`L’accord sur ${r.icon} ${r.name} avec les ${other.name} ${txt}.`, '📜');
    });
    EV.on('orderFailed', (u, why) => { if (u.owner === G.human && why === 'obstacle') this.toast(`${UNIT[u.type].name} s’arrête : obstacle sur le chemin.`, '⛔', u.tile, 2200); });
    EV.on('engineers', (ci, n) => { if (ci === G.human) this.notify({ icon: '👷', title: 'Révolution industrielle', body: h('p', null, `Vos ${plural(n, 'ouvrier')} deviennent des ingénieurs : 2 mouvements et des travaux deux fois plus rapides.`), small: true }); });
    EV.on('upgraded', (u, old, how) => u.owner === G.human && this.toast(`${how === 'gold' ? 'Unité améliorée' : 'Atelier de Léonard'} : ${UNIT[old].name} → ${UNIT[u.type].name}`, how === 'gold' ? '⬆️' : '⚙️', u.tile));
    EV.on('exploreDone', (u, home) => u.owner === G.human && this.toast(home && u.order ? `${UNIT[u.type].name} : exploration terminée, retour vers ${home.name}.` : `${UNIT[u.type].name} : plus rien à explorer à portée.`, '🧭', u.tile));
  },

  // ============================================================== vaisseau spatial
  shipBuilt(c, id) {
    const ci = c.owner, civ = G.civs[ci], mine = ci === G.human, n = shipOf(ci).parts.length, b = BUILD[id];
    if (id === SATELLITE.id) {
      if (!mine) { if (G.civs[G.human].contact[ci]) this.toast(`Les ${civ.name} ont mis un satellite en orbite.`, b.icon, null, 4500); return; }
      SFX.play('wonder'); R.dirty = true; R.miniDirty = true;
      this.notify({ icon: b.icon, title: 'Satellite en orbite', cls: 'wonder-modal', body: h('p', null, `${c.name} a lancé votre satellite : le monde entier est sous vos yeux.`) });
      this.queue.push(() => this.chooseProduction(c, true)); this.pump(); return;
    }
    if (!mine) {
      if (!G.civs[G.human].contact[ci]) return;
      if (id === SHIP_PROGRAM.id) this.notify({ icon: '🚀', title: 'La course à l’espace', body: h('p', null, `Les ${civ.name} ont achevé leur Programme spatial et commencent à construire un vaisseau.`) });
      else if (!shipOf(ci).launch) this.toast(`Vaisseau des ${civ.name} : ${n}/${SHIP_PARTS.length} composants.`, '🚀', null, 4000);
      return;
    }
    SFX.play(id === SHIP_PROGRAM.id || shipReady(ci) ? 'wonder' : 'build');
    if (id === SHIP_PROGRAM.id) this.notify({ icon: '🚀', title: 'Programme spatial', cls: 'wonder-modal', body: h('div', null,
      h('p', null, `${c.name} ouvre le chantier du vaisseau spatial.`),
      h('p', { class: 'dim' }, `Construisez ses ${SHIP_PARTS.length} composants, répartis entre vos villes, puis lancez-le : ${SHIP_FLIGHT} tours de vol et la victoire est à vous.`)) });
    else if (shipReady(ci)) this.queue.push(() => this.shipPanel());
    else this.toast(`${c.name} a construit : ${b.name} (${n}/${SHIP_PARTS.length})`, b.icon, c.tile, 4200);
    this.queue.push(() => this.chooseProduction(c, true)); this.pump();
  },
  // chantier ouvert à la consultation dès que la technologie est connue ou qu'un rival s'est lancé
  shipVisible() { return G.civs[G.human].techs.includes(SHIP_PROGRAM.tech) || G.civs.some(c => c.alive && shipOf(c.idx).program && (c.idx === G.human || G.civs[G.human].contact[c.idx])); },
  shipPanel() {
    const H = G.human, s = shipOf(H), mine = civCities(H), body = h('div', { class: 'prod-list' });
    const builder = id => mine.find(c => c.prod && c.prod.kind === 'build' && c.prod.id === id);
    const line = b => {
      const done = shipHas(H, b.id) || s.launch, c = !done && builder(b.id);
      return h('div', { class: 'row static' + (done ? ' current' : '') }, h('span', { class: 'p-ico' }, b.icon),
        h('span', { class: 'grow' }, h('b', null, b.name), h('small', null, c ? `En construction à ${c.name} (${Math.min(c.shields, b.cost)}/${b.cost} ⚒️)` : b.desc)),
        h('span', { class: 'cost' }, h('b', null, done ? '✅' : c ? '🏗️' : '—'), h('small', null, done ? 'prêt' : b.cost + ' ⚒️')));
    };
    body.append(h('p', null, s.launch ? `En vol : arrivée dans ${plural(Math.max(0, shipArrival(H) - G.turn), 'tour')}. Protégez votre capitale !`
      : shipReady(H) ? `Le vaisseau est prêt. Le vol durera ${SHIP_FLIGHT} tours ; si votre capitale tombe avant l’arrivée, il est perdu.`
      : s.program ? `${s.parts.length} composants sur ${SHIP_PARTS.length}. Construisez-les depuis la production de vos villes.`
      : 'Achevez d’abord le Programme spatial dans l’une de vos villes (technologie Conquête spatiale).'));
    if (!s.program) body.append(line(SHIP_PROGRAM));
    body.append(h('h3', null, 'Composants'), ...SHIP_PARTS.map(line));
    const rivals = G.civs.filter(c => c.idx !== H && c.alive && !c.barbarian && G.civs[H].contact[c.idx] && shipOf(c.idx).program);
    if (rivals.length) body.append(h('h3', null, 'Vos rivaux'), ...rivals.map(c => { const r = shipOf(c.idx); return h('div', { class: 'row static' + (r.launch ? ' alert-row' : '') }, h('span', { class: 'flag', style: { background: c.color } }),
      h('span', { class: 'grow' }, h('b', null, c.name), h('small', null, r.launch ? `En vol : arrivée dans ${plural(Math.max(0, shipArrival(c.idx) - G.turn), 'tour')}` : `${r.parts.length} composants sur ${SHIP_PARTS.length}`))); }));
    const ready = shipReady(H);
    return this.modal({ icon: '🚀', title: 'Vaisseau spatial', body, wide: true, buttons: ready
      ? [{ label: 'Plus tard' }, { label: '🚀 Lancer', primary: true, action: () => { if (!launchShip(H)) this.toast('Il faut une capitale pour lancer le vaisseau.', '⚠️'); } }]
      : [{ label: 'Fermer', primary: true }] });
  },

  // ============================================================== écran de ville
  openCity(c) {
    if (this.cityOpen) this.closeCity(true);
    this.cityOpen = c.id;
    SFX.play('select');
    const root = $('city');
    root.classList.add('show');
    this.renderCity();
  },
  closeCity(silent) {
    this.cityOpen = null; $('city').classList.remove('show');
    R.highlight = null; this.updateHud();
    if (!silent) setTimeout(() => this.pump(), 50);
  },
  renderCity() {
    const c = G.cities[this.cityOpen];
    if (!c) return this.closeCity();
    const root = $('city');
    root.innerHTML = '';
    const st = cityStats(c);
    const civ = G.civs[c.owner];
    const mine = civCities(G.human);
    const idx = mine.indexOf(c);
    const nav = (d) => { const n = mine[(idx + d + mine.length) % mine.length]; if (n) { this.cityOpen = n.id; this.renderCity(); R.centerOn(n.tile, false); } };
    root.append(h('header', { class: 'c-head', style: { '--civ': civ.color } },
      h('button', { class: 'icon-btn', onclick: () => nav(-1), 'aria-label': 'Ville précédente' }, '‹'),
      h('div', { class: 'c-title', onclick: async () => { const n = await this.askText('Renommer', 'Nouveau nom :', c.name); if (n) { c.name = n; this.renderCity(); } } },
        h('span', { class: 'c-size' }, c.size), h('h1', null, c.name), civ.capital === c.id ? h('span', { class: 'cap' }, '★ Capitale') : null),
      h('button', { class: 'icon-btn', onclick: () => nav(1), 'aria-label': 'Ville suivante' }, '›'),
      h('button', { class: 'icon-btn close', onclick: () => this.closeCity(), 'aria-label': 'Fermer' }, '✕')));
    const body = h('div', { class: 'c-body' });
    root.append(body);
    // --- colonne carte
    const mapCol = h('section', { class: 'c-map' });
    const cv = h('canvas', { class: 'c-canvas' });
    mapCol.append(cv);
    // citoyens
    const cit = h('div', { class: 'citizens' });
    for (let i = 0; i < st.happy; i++) cit.append(h('span', { title: 'Heureux' }, '😄'));
    for (let i = 0; i < st.content; i++) cit.append(h('span', { title: 'Content' }, '🙂'));
    for (let i = 0; i < st.unhappy; i++) cit.append(h('span', { title: 'Mécontent' }, '😠'));
    for (let i = 0; i < c.specialists; i++) cit.append(h('button', { class: 'spec', title: 'Artiste (+2 luxe). Touchez pour le remettre au travail.', onclick: () => { c.manual = true; c.specialists--; const free = MAP.cityTiles(c.tile).filter(t => cityWorkable(c, t) && !c.worked.includes(t)).sort((a, b) => sum3(tileYield(b, c)) - sum3(tileYield(a, c)))[0]; if (free != null) c.worked.push(free); else c.specialists++; this.renderCity(); } }, '🎭'));
    mapCol.append(cit);
    mapCol.append(h('p', { class: 'hint' }, 'Touchez une case pour y placer ou retirer un travailleur.'));
    if (st.disorder) mapCol.append(h('p', { class: 'alert' }, '🔥 Désordre civil : plus de mécontents que d’heureux. Ajoutez du luxe, un temple ou des artistes.'));
    if (c.worked.concat([c.tile]).some(t => penaltyLoss(t, c).some(v => v > 0))) mapCol.append(h('p', { class: 'hint' }, '« −1 » : sous le ' + GOVS[civ.anarchy > 0 ? 'anarchy' : civ.gov].name + ', une case qui produirait plus de 2 en perd 1. La Monarchie supprime cette pénalité.'));
    mapCol.append(h('button', { class: 'btn small', onclick: () => { c.manual = false; autoAssign(c); this.renderCity(); } }, '⚙️ Répartition automatique'));
    body.append(mapCol);
    // --- colonne infos
    const info = h('section', { class: 'c-info' });
    const growTurns = st.foodSurplus > 0 ? Math.ceil((st.growBox - c.food) / st.foodSurplus) : st.foodSurplus < 0 ? -Math.ceil(c.food / -st.foodSurplus) : null;
    info.append(this.bar('🌾 Nourriture', c.food, st.growBox, `${fmtSign(st.foodSurplus)} / tour` + (growTurns > 0 ? ` · croissance en ${plural(growTurns, 'tour')}` : growTurns < 0 ? ` · famine dans ${plural(-growTurns, 'tour')}` : ' · stagnation') + (c.size >= sizeCap(c) ? ' · taille max.' : ''), 'food'));
    // production
    const cost = c.prod ? prodCost(c.prod) : 0;
    const pt = c.prod && st.shieldSurplus > 0 ? Math.max(1, Math.ceil((cost - c.shields) / st.shieldSurplus)) : '∞';
    const isConv = c.prod && c.prod.kind === 'convert';
    const prodBox = h('div', { class: 'prod' },
      h('div', { class: 'prod-head' },
        h('span', { class: 'p-ico' }, c.prod ? (c.prod.kind === 'unit' ? this.uIcon(c.prod.id) : prodIcon(c.prod)) : '❔'),
        h('div', { class: 'grow' }, h('b', null, c.prod ? prodName(c.prod) : 'Aucune production'), h('small', null,
          isConv ? `+${st.conv} ${CONVERSIONS[c.prod.id].unit} / tour (50 % de ${Math.max(0, st.rawShields - st.unitCost)} ⚒️)` + (st.unitCost ? ` · entretien ${st.unitCost} ⚒️` : '') + (c.prod.id === 'culture' ? ' · aucune révolte' : '')
          : c.prod ? `${c.shields}/${cost} ⚒️ · ${pt} tours · ${fmtSign(st.shieldSurplus)} ⚒️/tour` + (st.unitCost ? ` (entretien ${st.unitCost})` : '') : 'Choisissez quoi construire.'))),
      isConv ? null : this.bar(null, c.shields, cost || 1, null, 'prod'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary', onclick: () => this.chooseProduction(c) }, 'Changer'),
        c.prod && !isConv ? (() => { const bc = buyCost(c); const ok = bc > 0 && civ.gold >= bc; return h('button', { class: 'btn', disabled: !ok, onclick: async () => {
          if (await this.confirm('Acheter', `Achever ${prodName(c.prod)} pour ${bc} 🪙 ? (trésor : ${civ.gold} 🪙)`, 'Acheter')) { civ.gold -= bc; c.shields = Math.max(c.shields, prodCost(c.prod)); SFX.play('build'); this.renderCity(); this.updateHud(); }
        } }, bc > 0 ? `Acheter · ${bc} 🪙` : 'Terminé'); })() : null));
    info.append(prodBox);
    if (st.unitCost > 0 && st.shieldSurplus <= 0 && !st.disorder && !isConv) info.append(h('p', { class: 'alert' },
      `⚠️ Toute la production (${st.rawShields} ⚒️) part dans l’entretien de ${plural(st.unitCost, 'unité')}. Dissolvez ou rattachez des unités à une autre ville, ou faites travailler des forêts, collines et mines.`));
    // commerce
    info.append(h('div', { class: 'trade' },
      h('div', null, h('small', null, 'Commerce'), h('b', null, '🪙 ' + st.trade)),
      h('div', null, h('small', null, 'Corruption'), h('b', null, st.corruption ? '−' + st.corruption : '0')),
      h('div', null, h('small', null, 'Impôts'), h('b', null, '💰 ' + st.tax)),
      h('div', null, h('small', null, 'Science'), h('b', null, '🔬 ' + st.sci)),
      h('div', null, h('small', null, 'Luxe'), h('b', null, '🎭 ' + st.lux)),
      h('div', null, h('small', null, 'Entretien'), h('b', null, st.upkeep ? '−' + st.upkeep : '0'))));
    // bâtiments
    const bl = h('div', { class: 'buildings' });
    const ws = Object.keys(G.wonders).filter(w => G.wonders[w] === c.id);
    for (const w of ws) bl.append(h('button', { class: 'bld wonder', onclick: () => this.notify({ icon: BUILD[w].icon, title: BUILD[w].name, body: h('p', null, BUILD[w].desc), small: true }) }, h('span', null, BUILD[w].icon), BUILD[w].name));
    for (const b of c.buildings) {
      const bd = BUILD[b];
      bl.append(h('button', { class: 'bld', onclick: async () => {
        if (b === 'palace') return this.notify({ icon: bd.icon, title: bd.name, body: h('p', null, bd.desc), small: true });
        const m = this.modal({ icon: bd.icon, title: bd.name, body: h('div', null, h('p', null, bd.desc), h('p', { class: 'dim' }, `Entretien : ${bd.upkeep} 🪙/tour`)), buttons: [
          { label: c.soldTurn === G.turn ? 'Déjà vendu ce tour' : `Vendre (+${bd.cost} 🪙)`, danger: true, action: () => { if (c.soldTurn === G.turn) return false; c.buildings = c.buildings.filter(x => x !== b); c.soldTurn = G.turn; civ.gold += bd.cost; this.renderCity(); this.updateHud(); } },
          { label: 'Fermer', primary: true }] });
      } }, h('span', null, bd.icon), bd.name, bd.upkeep ? h('small', null, bd.upkeep + '🪙') : null));
    }
    if (!c.buildings.length && !ws.length) bl.append(h('p', { class: 'dim' }, 'Aucun bâtiment pour l’instant.'));
    info.append(h('h3', null, 'Bâtiments'), bl);
    // unités
    const here = unitsAt(c.tile).filter(u => u.owner === c.owner);
    const sup = supportedUnits(c);
    const ul = h('div', { class: 'units-row' });
    for (const u of here) ul.append(h('button', { class: 'u-ico sm', title: UNIT[u.type].name, style: { background: civ.color }, onclick: () => { this.closeCity(true); u.fort = 0; u.sentry = 0; u.done = false; this.selectUnit(u.id); } }, this.uIcon(u.type)));
    info.append(h('h3', null, `Unités présentes (${here.length}) · soutenues ${sup.length}`), here.length ? ul : h('p', { class: 'dim' }, 'Aucune garnison : la ville est vulnérable !'));
    body.append(info);
    // dessin de la mini-carte
    requestAnimationFrame(() => this.drawCityMap(cv, c));
  },
  bar(label, v, max, sub, kind) {
    const pct = clamp(v / Math.max(1, max) * 100, 0, 100);
    return h('div', { class: 'meter ' + kind },
      label ? h('div', { class: 'm-label' }, h('b', null, label), h('span', null, `${v}/${max}`)) : null,
      h('div', { class: 'm-track' }, h('i', { style: { width: pct + '%' } })),
      sub ? h('small', null, sub) : null);
  },
  drawCityMap(cv, c) {
    const rect = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = rect.width * dpr; cv.height = rect.height * dpr;
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const z = Math.min(rect.width / (TW * 3.9), rect.height / (TH * 4.4));
    const cx = rect.width / 2, cy = rect.height / 2 + 4 * z;
    x.fillStyle = '#0a0d12'; x.fillRect(0, 0, rect.width, rect.height);
    const known = G.civs[G.human].known;
    const tiles = [];
    for (const [da, db] of MAP.cityOffsets) {
      const t = MAP.fromD(MAP.A[c.tile] + da, MAP.B[c.tile] + db); if (t < 0) continue;
      tiles.push([t, cx + (da - db) * TW / 2 * z, cy + (da + db) * TH / 2 * z]);
    }
    tiles.sort((p, q) => p[2] - q[2]);
    const hit = [];
    for (const [t, sx, sy] of tiles) {
      if (!known[t]) { x.fillStyle = '#000'; continue; }
      const tt = G.tiles[t];
      let key = tt.t; if (key === 'ocean' && tt.shallow) key = 'shallow';
      const v = (hash2(t, 1, 7) * 4) | 0;
      x.drawImage(R.sprites[key + v], sx - (TW / 2 + 2) * z, sy - (HEAD + TH / 2 + 2) * z, (TW + 4) * z, (TH + HEAD + 4) * z);
      if (tt.sp >= 0) { const e = R.emojiSprite(TERRAIN[tt.t].sp[tt.sp].icon, 40), s = 13 * z; x.drawImage(e, sx + 12 * z - s / 2, sy - 6 * z - s / 2, s, s); }
      if (tt.river) { const [ox, oy] = R.dirOffset(t, tt.riverTo); x.strokeStyle = '#3b8bd0'; x.lineWidth = 2.5 * z; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + ox * z, sy + oy * z); x.stroke(); }
      hit.push([t, sx, sy]);
    }
    // ville au centre
    const spr = R.citySprite(c.owner, c.size, cityHas(c, 'walls'), G.civs[c.owner].capital === c.id);
    x.drawImage(spr, cx - (TW + 8) / 2 * z, cy - (HEAD + 20 + TH / 2) * z, (TW + 8) * z, (TH + HEAD + 20) * z);
    // rendements
    for (const [t, sx, sy] of hit) {
      const worked = c.worked.includes(t) || t === c.tile;
      const blocked = t !== c.tile && !cityWorkable(c, t);
      if (blocked && !worked) { x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.moveTo(sx, sy - TH / 2 * z); x.lineTo(sx + TW / 2 * z, sy); x.lineTo(sx, sy + TH / 2 * z); x.lineTo(sx - TW / 2 * z, sy); x.closePath(); x.fill(); continue; }
      if (!worked) continue;
      const [f, s, tr] = tileYield(t, c);
      if (t !== c.tile) { x.strokeStyle = 'rgba(255,230,150,.95)'; x.lineWidth = 1.8; x.beginPath(); x.moveTo(sx, sy - TH / 2 * z + 2); x.lineTo(sx + TW / 2 * z - 3, sy); x.lineTo(sx, sy + TH / 2 * z - 2); x.lineTo(sx - TW / 2 * z + 3, sy); x.closePath(); x.stroke(); }
      this.drawPips(x, sx, sy + (t === c.tile ? 10 * z : 0), z, f, s, tr);
      // Despotisme : rendement amputé sur cette case
      if (penaltyLoss(t, c).some(v => v > 0)) {
        const lx = sx + TW * 0.26 * z, ly = sy - TH * 0.18 * z;
        x.font = `700 ${Math.max(9, 8.5 * z)}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText('−1', lx, ly); x.fillStyle = '#ff8a7a'; x.fillText('−1', lx, ly); x.textBaseline = 'alphabetic';
      }
    }
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top;
      let best = null, bd = 1e9;
      for (const [t, sx, sy] of hit) { const d = Math.abs(px - sx) / (TW / 2 * z) + Math.abs(py - sy) / (TH / 2 * z); if (d < bd) { bd = d; best = t; } }
      if (best == null || bd > 1.05 || best === c.tile) return;
      c.manual = true;
      if (c.worked.includes(best)) { c.worked = c.worked.filter(t => t !== best); c.specialists++; }
      else if (cityWorkable(c, best)) {
        if (c.specialists > 0) c.specialists--; else { // échanger avec la case la moins utile
          c.worked.sort((a, b) => sum3(tileYield(b, c)) - sum3(tileYield(a, c))); c.worked.pop();
        }
        c.worked.push(best);
      } else { SFX.play('error'); return; }
      SFX.play('click');
      this.renderCity();
    };
  },
  drawPips(x, sx, sy, z, f, s, t) {
    const items = [];
    for (let i = 0; i < f; i++) items.push('f'); for (let i = 0; i < s; i++) items.push('s'); for (let i = 0; i < t; i++) items.push('t');
    const r = 3.2 * z, gap = Math.min(7 * z, (TW * 0.8 * z) / Math.max(1, items.length));
    const w = (items.length - 1) * gap;
    items.forEach((k, i) => {
      const px = sx - w / 2 + i * gap, py = sy + 2 * z;
      x.beginPath();
      if (k === 'f') { x.fillStyle = '#7ddc5a'; x.arc(px, py, r, 0, 7); }
      else if (k === 's') { x.fillStyle = '#b9c3d6'; x.rect(px - r, py - r, r * 2, r * 2); }
      else { x.fillStyle = '#ffd34d'; x.moveTo(px, py - r * 1.2); x.lineTo(px + r, py + r * 0.8); x.lineTo(px - r, py + r * 0.8); x.closePath(); }
      x.fill(); x.strokeStyle = 'rgba(0,0,0,.75)'; x.lineWidth = 1; x.stroke();
    });
  },

  chooseProduction(c, auto = false) {
    if (!G.cities[c.id] || c.owner !== G.human) return Promise.resolve();
    if (auto && c.prod) return Promise.resolve();
    const opts = buildOptions(c);
    const st = cityStats(c);
    const body = h('div', { class: 'prod-list' });
    const turns = (p) => { const cost = prodCost(p); const s = st.shieldSurplus; return s > 0 ? Math.max(1, Math.ceil((cost - (c.prod && c.prod.kind === p.kind ? c.shields : Math.floor(c.shields / 2))) / s)) : '∞'; };
    let m;
    const item = (p) => {
      const isU = p.kind === 'unit', d = isU ? UNIT[p.id] : BUILD[p.id];
      const sub = (isU ? `⚔${d.a} 🛡${d.d} 👣${d.mv}${d.hp > 10 ? ' ❤' + d.hp : ''}${d.carry ? ' · transporte ' + d.carry : ''}` : d.desc) + (d.res ? ` · ${RESOURCES[d.res].icon} 1` : '');
      const cur = c.prod && c.prod.kind === p.kind && c.prod.id === p.id;
      return h('button', { class: 'row' + (cur ? ' current' : ''), onclick: () => { changeProduction(c, p); m.close(); SFX.play('click'); if (this.cityOpen) this.renderCity(); this.updateHud(); } },
        h('span', { class: 'p-ico' }, isU ? this.uIcon(p.id) : d.icon),
        h('span', { class: 'grow' }, h('b', null, d.name), h('small', null, sub)),
        h('span', { class: 'cost' }, h('b', null, turns(p) + ' t'), h('small', null, d.cost + ' ⚒️')));
    };
    const sec = (title, list) => list.length ? [h('h3', null, title), ...list.map(item)] : [];
    // reconversion : la ville ne construit plus rien et transforme 50 % de sa production
    const avail = Math.max(0, st.rawShields - st.unitCost);
    const convItem = (id) => {
      const cv = CONVERSIONS[id], p = { kind: 'convert', id }, cur = c.prod && c.prod.kind === 'convert' && c.prod.id === id;
      return h('button', { class: 'row' + (cur ? ' current' : ''), onclick: () => { changeProduction(c, p); m.close(); SFX.play('click'); if (this.cityOpen) this.renderCity(); this.updateHud(); } },
        h('span', { class: 'p-ico' }, cv.icon),
        h('span', { class: 'grow' }, h('b', null, cv.name), h('small', null, cv.desc)),
        h('span', { class: 'cost' }, h('b', null, `+${Math.floor(avail * CONVERSION_RATE)} ${cv.unit}`), h('small', null, 'par tour')));
    };
    const convs = Object.keys(CONVERSIONS).filter(id => canConvert(c.owner, id));
    body.append(this.resBar(G.human));
    body.append(...sec('Unités', opts.units), ...sec('Bâtiments', opts.blds), ...sec('Espace', opts.ship), ...sec('Merveilles du monde', opts.wds));
    if (convs.length) body.append(h('h3', null, 'Reconversion de la ville'), ...convs.map(convItem));
    // ce qui manque seulement d'une ressource : affiché grisé
    const blocked = [...UNITS.filter(d => d.res && !canBuildUnit(c.owner, d.id, c) && canBuildUnit(c.owner, d.id, c, true)).map(d => ({ kind: 'unit', id: d.id })),
      ...BUILDINGS.filter(b => b.res && !canBuildBuilding(c, b.id) && canBuildBuilding(c, b.id, true)).map(b => ({ kind: 'build', id: b.id }))];
    if (blocked.length) {
      body.append(h('h3', null, 'Ressource manquante'));
      for (const p of blocked) {
        const isU = p.kind === 'unit', d = isU ? UNIT[p.id] : BUILD[p.id], r = RESOURCES[d.res];
        body.append(h('button', { class: 'row dim-row', onclick: () => this.toast(`${d.name} : il faut un accès à ${r.icon} ${r.name}. Exploitez-en une (mine), achetez-en dans la diplomatie, ou cessez de vendre la vôtre.`, r.icon) },
          h('span', { class: 'p-ico' }, isU ? this.uIcon(p.id) : d.icon),
          h('span', { class: 'grow' }, h('b', null, d.name), h('small', null, `Demande ${r.icon} ${r.name}`)),
          h('span', { class: 'cost' }, h('b', null, r.icon), h('small', null, 'manquant'))));
      }
    }
    m = this.modal({ title: `${c.name} — production`, body, wide: true, buttons: [
      { label: 'Voir la ville', action: () => { setTimeout(() => this.openCity(c), 50); } }, { label: 'Fermer', primary: true }] });
    return m;
  },

  // ============================================================== science
  chooseTech(auto = false) {
    const civ = G.civs[G.human];
    const opts = researchable(G.human);
    if (!opts.length) return Promise.resolve();
    if (auto && civ.researching) return Promise.resolve();
    const sci = techRate(G.human), cost = techCost(G.human);
    const body = h('div', { class: 'prod-list' });
    body.append(h('p', { class: 'dim' }, `Coût d’une découverte : ${cost} 🔬 · production ${sci} 🔬/tour (${sci > 0 ? Math.ceil(Math.max(0, cost - civ.bulbs) / sci) : '∞'} tours)`));
    let m;
    for (const t of opts) {
      const un = techUnlocks(t.id);
      body.append(h('button', { class: 'row' + (civ.researching === t.id ? ' current' : ''), onclick: () => { civ.researching = t.id; m.close(); this.updateHud(); } },
        h('span', { class: 'p-ico' }, '📜'),
        h('span', { class: 'grow' }, h('b', null, t.name), h('small', null, ERAS[t.era] + (un.length ? ' · ' + un.join(' · ') : ''))),
        h('span', { class: 'chev' }, '›')));
    }
    m = this.modal({ title: 'Que doivent étudier vos savants ?', body, wide: true, buttons: [{ label: 'Arbre complet', action: () => { setTimeout(() => this.techTree(), 50); } }, { label: 'Fermer', primary: true }] });
    return m;
  },
  sciencePanel() { this.chooseTech(false); },
  techTree() {
    const civ = G.civs[G.human];
    const avail = new Set(researchable(G.human).map(t => t.id));
    const body = h('div', { class: 'tree' });
    for (let e = 0; e < ERAS.length; e++) {
      const col = h('div', { class: 'era' }, h('h3', null, ERAS[e]));
      for (const t of TECHS.filter(t => t.era === e)) {
        const known = civ.techs.includes(t.id);
        col.append(h('div', { class: 'tnode' + (known ? ' known' : avail.has(t.id) ? ' avail' : '') + (civ.researching === t.id ? ' cur' : ''), onclick: () => { if (avail.has(t.id)) { civ.researching = t.id; this.updateHud(); this.toast('Recherche : ' + t.name, '🔬'); } } },
          h('b', null, t.name), h('small', null, t.req.length ? '← ' + t.req.map(r => TECH[r].name).join(', ') : 'Aucun prérequis'),
          h('small', { class: 'un' }, techUnlocks(t.id).join(' '))));
      }
      body.append(col);
    }
    this.modal({ title: `Arbre des connaissances · ${civ.techs.length}/${TECHS.length}`, body, wide: true, cls: 'tree-modal', buttons: [{ label: 'Fermer', primary: true }] });
  },

  // ============================================================== taux / gouvernement
  ratesPanel() {
    const civ = G.civs[G.human];
    const max = GOVS[civ.anarchy > 0 ? 'despotism' : civ.gov].maxRate;
    const body = h('div', { class: 'rates' });
    const render = () => {
      body.innerHTML = '';
      let income = 0, sci = 0, lux = 0, up = 0;
      for (const c of civCities(G.human)) { const s = cityStats(c); income += s.tax; sci += s.sci; lux += s.lux; up += s.upkeep; }
      const row = (key, label, ico) => {
        const other = ['tax', 'lux', 'sci'].filter(k => k !== key);
        const set = (v) => {
          v = clamp(v, 0, max); const diff = v - civ[key];
          civ[key] = v;
          // compenser sur les deux autres
          let rest = -diff;
          for (const o of [...other].sort((a, b) => (rest > 0 ? civ[a] - civ[b] : civ[b] - civ[a]))) { const nv = clamp(civ[o] + rest, 0, max); rest -= nv - civ[o]; civ[o] = nv; }
          if (rest !== 0) civ[key] -= rest;
          render(); this.updateHud();
        };
        return h('div', { class: 'rate' },
          h('span', { class: 'r-ico' }, ico), h('b', null, label),
          h('button', { class: 'icon-btn sm', onclick: () => set(civ[key] - 10) }, '−'),
          h('span', { class: 'r-val' }, civ[key] + ' %'),
          h('button', { class: 'icon-btn sm', onclick: () => set(civ[key] + 10) }, '+'),
          h('i', { class: 'r-bar' }, h('i', { style: { width: civ[key] + '%' } })));
      };
      body.append(row('tax', 'Impôts', '💰'), row('lux', 'Luxe', '🎭'), row('sci', 'Science', '🔬'));
      body.append(h('p', { class: 'dim' }, `Maximum par poste sous ${GOVS[civ.gov].name} : ${max} %`));
      body.append(h('div', { class: 'trade' },
        h('div', null, h('small', null, 'Revenus'), h('b', null, '+' + income)), h('div', null, h('small', null, 'Entretien'), h('b', null, '−' + up)),
        h('div', null, h('small', null, 'Solde'), h('b', { class: income - up < 0 ? 'neg' : '' }, fmtSign(income - up))), h('div', null, h('small', null, 'Science'), h('b', null, sci + ' 🔬'))));
      // gouvernement
      const govs = Object.entries(GOVS).filter(([id, g]) => id !== 'anarchy' && (!g.tech || civ.techs.includes(g.tech)));
      body.append(h('h3', null, 'Gouvernement : ' + (civ.anarchy > 0 ? `Anarchie (${civ.anarchy} t)` : GOVS[civ.gov].name)));
      const gl = h('div', { class: 'govs' });
      for (const [id, g] of govs) gl.append(h('button', { class: 'gov' + (civ.gov === id ? ' current' : ''), disabled: civ.anarchy > 0 || civ.gov === id, onclick: async () => {
        if (await this.confirm('Révolution', `Passer à « ${g.name} » ? Votre empire traversera ${civ.techs.includes('philosophy') ? '1 tour' : '2 tours'} d’anarchie (ni impôts ni science).`, 'Lancer la révolution')) { startRevolution(G.human, id); if (civ.techs.includes('philosophy')) civ.anarchy = 1; m.close(); this.updateHud(); }
      } }, h('b', null, g.name), h('small', null, g.desc)));
      body.append(gl);
    };
    render();
    const m = this.modal({ title: 'Trésor & gouvernement', body, buttons: [{ label: 'Fermer', primary: true }] });
  },

  // ============================================================== conseillers
  // ressources stratégiques : accès (✓/✗) et détail mines / ventes / achats
  resBar(ci) {
    const sup = resSupply(ci), prod = resProduced(ci);
    let sold = { iron: 0, coal: 0, oil: 0 }, bought = { iron: 0, coal: 0, oil: 0 };
    for (const d of resDeals()) { if (d.from === ci) sold[d.res]++; if (d.to === ci) bought[d.res]++; }
    const box = h('div', { class: 'res-bar' });
    for (const [id, r] of Object.entries(RESOURCES)) {
      const ok = sup[id] > 0;
      const det = `${prod[id]} mine${prod[id] > 1 ? 's' : ''}` + (sold[id] ? ` · ${sold[id]} vendue${sold[id] > 1 ? 's' : ''}` : '') + (bought[id] ? ` · ${bought[id]} achetée${bought[id] > 1 ? 's' : ''}` : '');
      box.append(h('span', { class: 'res' + (ok ? '' : ' none'), title: r.name }, r.icon + ' ', h('b', null, ok ? '✓' : '✗'), h('small', null, ` ${r.name.toLowerCase()} · ${det}`)));
    }
    return box;
  },
  citiesPanel() {
    const list = civCities(G.human);
    const body = h('div', { class: 'prod-list' });
    body.append(h('h3', null, 'Ressources stratégiques'), this.resBar(G.human),
      h('p', { class: 'dim' }, 'Une case de fer, de charbon ou de pétrole sur votre territoire compte quand elle porte une mine (ou une ville). Une seule suffit pour construire autant d’unités ou de bâtiments que vous voulez (✓). Mais une ressource vendue ne vous sert plus : pour en profiter, gardez une mine de plus que ce que vous vendez.'));
    if (list.length) body.append(h('h3', null, 'Villes'));
    if (!list.length) body.append(h('p', { class: 'dim' }, 'Vous n’avez encore aucune ville. Fondez-en une avec vos colons (🏛️).'));
    let m;
    for (const c of list) {
      const st = cityStats(c);
      const cost = c.prod ? prodCost(c.prod) : 0;
      const pt = c.prod && c.prod.kind === 'convert' ? `+${st.conv}` : c.prod && st.shieldSurplus > 0 ? Math.max(1, Math.ceil((cost - c.shields) / st.shieldSurplus)) + ' t' : '∞ t';
      body.append(h('button', { class: 'row', onclick: () => { m.close(); R.centerOn(c.tile, false); setTimeout(() => this.openCity(c), 30); } },
        h('span', { class: 'c-size sm', style: { background: G.civs[c.owner].color } }, c.size),
        h('span', { class: 'grow' }, h('b', null, c.name + (st.disorder ? ' 🔥' : '')), h('small', null, `🌾${fmtSign(st.foodSurplus)} ⚒️${st.shieldSurplus} 🪙${st.trade} · ${st.happy}😄 ${st.unhappy}😠`)),
        h('span', { class: 'cost' }, h('b', null, c.prod ? prodIcon(c.prod) + ' ' + pt : '❔'), h('small', null, prodName(c.prod)))));
    }
    m = this.modal({ title: `Vos villes (${list.length})`, body, wide: true, buttons: [{ label: 'Fermer', primary: true }] });
  },
  unitsPanel() {
    const list = civUnits(G.human).sort((a, b) => (this.needsOrders(b) ? 1 : 0) - (this.needsOrders(a) ? 1 : 0) || UNIT[a.type].name.localeCompare(UNIT[b.type].name));
    const body = h('div', { class: 'prod-list' });
    let m;
    const status = u => u.carriedBy ? 'à bord' : u.work ? 'travaux' : u.order ? ({ goto: 'en route', explore: 'exploration', autowork: 'travail auto' }[u.order.type] || 'ordre') : u.fort ? 'fortifiée' : u.sentry ? 'en veille' : u.mv > 0 && !u.done ? 'attend des ordres' : 'a fini son tour';
    for (const u of list) {
      const d = UNIT[u.type], c = nearestOwnCity(G.human, u.tile);
      const where = cityAt(u.tile) ? 'dans ' + cityAt(u.tile).name : c ? `à ${MAP.dist(u.tile, c.tile)} cases de ${c.name}` : 'loin de tout';
      body.append(h('button', { class: 'row' + (this.needsOrders(u) ? ' current' : ''), onclick: () => { m.close(); u.sentry = 0; u.fort = 0; u.done = false; this.selectUnit(u.id, false); R.centerOn(u.tile); } },
        h('span', { class: 'u-ico sm', style: { background: G.civs[u.owner].color } }, this.uIcon(u.type)),
        h('span', { class: 'grow' }, h('b', null, d.name + (u.vet ? ' ★' : '')), h('small', null, `${status(u)} · ${where} · ❤${u.hp}/${d.hp}`)),
        h('span', { class: 'chev' }, '›')));
    }
    if (!list.length) body.append(h('p', { class: 'dim' }, 'Vous n’avez aucune unité.'));
    m = this.modal({ title: `Vos unités (${list.length})`, body, wide: true, buttons: [{ label: 'Fermer', primary: true }] });
  },
  diploPanel() {
    const H = G.human, me = G.civs[H];
    const body = h('div', { class: 'prod-list' });
    const others = G.civs.filter(c => !c.barbarian && c.idx !== H && c.alive && me.contact[c.idx]);
    if (!others.length) body.append(h('p', { class: 'dim' }, 'Vous n’avez encore rencontré aucune autre civilisation. Explorez le monde !'));
    let m;
    for (const o of others) {
      const rel = me.rel[o.idx];
      const att = o.attitude[H] || 0;
      const mood = att > 30 ? 'Amical' : att > 0 ? 'Cordial' : att > -30 ? 'Méfiant' : 'Hostile';
      const pw = militaryPower(o.idx) / Math.max(1, militaryPower(H));
      const btns = h('div', { class: 'row-btns' });
      if (rel === 'war') btns.append(h('button', { class: 'btn', onclick: () => {
        o.lastTalk[H] = G.turn;
        if (aiEvaluate(o.idx, H, 'peace')) { setRelation(H, o.idx, 'peace', 'treaty'); m.close(); this.notify({ icon: '🕊️', title: 'Paix', body: h('p', null, `${o.leader} accepte la paix.`), small: true }); }
        else { m.close(); this.notify({ icon: '😤', title: 'Refus', body: h('p', null, `${o.leader} refuse : « Nos armes parleront encore. »`), small: true }); }
      } }, '🕊️ Proposer la paix'));
      else btns.append(h('button', { class: 'btn danger', onclick: async () => { if (await this.confirm('Guerre', `Déclarer la guerre aux ${o.name} ?`, 'Déclarer la guerre')) { setRelation(H, o.idx, 'war', 'declare'); m.close(); } } }, '⚔️ Déclarer la guerre'));
      if (rel === 'peace') {
        btns.append(h('button', { class: 'btn', onclick: () => {
          const give = me.techs.filter(t => !o.techs.includes(t) && TECH[t].req.every(r => o.techs.includes(r)));
          const get = o.techs.filter(t => !me.techs.includes(t) && TECH[t].req.every(r => me.techs.includes(r)));
          m.close();
          if (!get.length) return this.notify({ title: 'Échange', body: h('p', null, `Les ${o.name} ne connaissent rien que vous ignoriez.`), small: true });
          if (!give.length) return this.notify({ title: 'Échange', body: h('p', null, `Vous n’avez rien à offrir aux ${o.name}.`), small: true });
          if (G.turn - (o.lastTrade || -99) < 8 || !aiEvaluate(o.idx, H, 'exchange')) return this.notify({ title: 'Échange refusé', body: h('p', null, `${o.leader} ne souhaite pas partager ses savoirs pour le moment.`), small: true });
          const g1 = pick(give), g2 = pick(get); o.lastTrade = G.turn;
          grantTech(o.idx, g1, 'échange'); grantTech(H, g2, 'échange avec les ' + o.name);
          o.attitude[H] = att + 5;
        } }, '📚 Échanger un savoir'));
      }
      if (rel === 'peace') this.resTradeButtons(o, btns, () => m.close());
      btns.append(h('button', { class: 'btn', disabled: me.gold < 50, onclick: () => { me.gold -= 50; o.gold += 50; o.attitude[H] = att + 12; this.updateHud(); m.close(); this.toast(`${o.leader} apprécie votre cadeau.`, '🎁'); } }, '🎁 Offrir 50 🪙'));
      body.append(h('div', { class: 'diplo-card', style: { '--civ': o.color } },
        h('div', { class: 'd-head' }, h('span', { class: 'flag', style: { background: o.color } }), h('div', { class: 'grow' }, h('b', null, o.name), h('small', null, `${o.leader} · ${GOVS[o.gov].name}`)),
          h('span', { class: 'rel ' + rel }, rel === 'war' ? 'Guerre' : 'Paix')),
        h('p', { class: 'dim' }, `Attitude : ${mood} · ${civCities(o.idx).length} villes · ${o.techs.length} savoirs · armée ${pw > 1.3 ? 'supérieure' : pw < 0.77 ? 'inférieure' : 'comparable'} à la vôtre`),
        this.dealLines(o.idx), btns));
    }
    m = this.modal({ title: 'Diplomatie', body, wide: true, buttons: [{ label: 'Fermer', primary: true }] });
  },
  dealLines(oi) {
    const H = G.human, ds = resDeals().filter(d => (d.from === H && d.to === oi) || (d.from === oi && d.to === H));
    if (!ds.length) return null;
    return h('p', { class: 'deals' }, '📜 ', ...ds.map((d, i) => {
      const r = RESOURCES[d.res], left = d.until - G.turn;
      const txt = d.from === H ? `vous cédez ${r.icon}${d.gpt ? ` (+${d.gpt} 🪙/tour)` : ''}` : `vous recevez ${r.icon}${d.gpt ? ` (−${d.gpt} 🪙/tour)` : ''}`;
      return (i ? ' · ' : '') + txt + ` · ${left} t`;
    }));
  },
  // boutons d'accord de 20 tours : vendre, acheter, troquer une ressource
  resTradeButtons(o, btns, close) {
    const H = G.human, me = G.civs[H];
    // mine = ce que je peux vendre (mes mines non vendues) ; theirs = leur accès ; leurs surplus = leurs mines non vendues
    const mine = resSellable(H), have = resFree(H), theirs = resFree(o.idx), theirSell = resSellable(o.idx), att = o.attitude[H] || 0;
    const lose = id => have[id] <= 1 ? ' — vous n’en aurez plus' : '';
    const ok = (bonus = 0) => att > -25 && rand() < 0.55 + att / 150 + bonus;
    const done = (msg) => { o.attitude[H] = (o.attitude[H] || 0) + 3; close(); this.updateHud(); this.notify({ icon: '📜', title: 'Accord conclu', body: h('p', null, msg + ` (${DEAL_TURNS} tours)`), small: true }); };
    const refuse = (why) => { o.lastResTalk = G.turn; close(); this.notify({ icon: '😐', title: 'Refus', body: h('p', null, `${o.leader} : « ${why} »`), small: true }); };
    const tired = () => o.lastResTalk === G.turn;
    for (const [id, r] of Object.entries(RESOURCES)) {
      // vendre
      if (mine[id] > 0 && theirs[id] <= 0 && resWanted(o.idx, id)) {
        btns.append(h('button', { class: 'btn', onclick: () => {
          if (tired() || o.gold < r.price * 4 || !ok(0.25)) return refuse('Nous n’en avons pas l’usage pour le moment.');
          makeDeal(H, o.idx, id, r.price); done(`Vous fournissez ${r.icon} ${r.name} aux ${o.name} contre ${r.price} 🪙 par tour.`);
        } }, `${r.icon} Vendre (+${r.price} 🪙/t)${lose(id)}`));
      }
      // acheter : ils gardent une mine pour eux s'ils en ont l'usage
      const spare = Math.min(theirSell[id], theirs[id] - (resWanted(o.idx, id) ? 1 : 0));
      if (spare > 0) {
        const price = r.price + 1;
        btns.append(h('button', { class: 'btn', disabled: me.gold < price, onclick: () => {
          if (tired() || !ok()) return refuse('Nous préférons garder nos réserves.');
          makeDeal(o.idx, H, id, price); done(`Les ${o.name} vous fournissent ${r.icon} ${r.name} contre ${price} 🪙 par tour.`);
        } }, `${r.icon} Acheter (−${price} 🪙/t)`));
        // troc contre une de vos ressources libres dont ils manquent
        for (const [id2, r2] of Object.entries(RESOURCES)) {
          if (id2 === id || mine[id2] <= 0 || theirs[id2] > 0 || !resWanted(o.idx, id2)) continue;
          btns.append(h('button', { class: 'btn', onclick: () => {
            if (tired() || !ok(0.3)) return refuse('Ce troc ne nous intéresse pas.');
            const a = makeDeal(o.idx, H, id, 0); makeDeal(H, o.idx, id2, 0, a.id);
            done(`Troc : vous recevez ${r.icon} ${r.name} contre ${r2.icon} ${r2.name}.`);
          } }, `🔁 ${r2.icon} contre ${r.icon}${lose(id2)}`));
        }
      }
    }
  },
  scorePanel() {
    const H = G.human;
    G.civs.forEach(c => c.alive && computeScore(c.idx));
    const list = G.civs.filter(c => !c.barbarian && (c.idx === H || G.civs[H].contact[c.idx])).sort((a, b) => b.score - a.score);
    const body = h('div', { class: 'prod-list' });
    list.forEach((c, i) => body.append(h('div', { class: 'row static' },
      h('span', { class: 'rank' }, i + 1), h('span', { class: 'flag', style: { background: c.color } }),
      h('span', { class: 'grow' }, h('b', null, c.name + (c.idx === H ? ' (vous)' : '') + (!c.alive ? ' — disparus' : '')), h('small', null, `${civCities(c.idx).length} villes · ${c.techs.length} savoirs · ${Object.keys(G.wonders).filter(w => hasWonder(c.idx, w)).length} merveilles`)),
      h('span', { class: 'cost' }, h('b', null, c.score), h('small', null, 'points')))));
    const wl = h('div', { class: 'buildings' });
    for (const w of WONDERS) {
      const cid = G.wonders[w.id]; const c = G.cities[cid];
      wl.append(h('div', { class: 'bld' + (cid ? ' wonder' : ' dim') }, h('span', null, w.icon), w.name, h('small', null, cid === -1 ? 'détruite' : c ? (G.civs[H].known[c.tile] ? c.name : G.civs[c.owner].name) : 'libre')));
    }
    body.append(h('h3', null, 'Merveilles du monde'), wl);
    body.append(h('p', { class: 'dim' }, `Victoire : éliminer tous les rivaux, faire arriver votre vaisseau spatial, ou avoir le meilleur score en ${yearLabel(maxTurn())} (tour ${maxTurn()}).`));
    this.modal({ title: 'Classement des civilisations', body, wide: true, buttons: [{ label: 'Fermer', primary: true }] });
  },

  // ============================================================== menu
  menu() {
    let m;
    const body = h('div', { class: 'menu-list' },
      h('button', { class: 'btn', onclick: () => { const ok = saveGame(); m.close(); this.toast(ok ? 'Partie sauvegardée.' : 'Échec de la sauvegarde : mémoire pleine ? Supprimez une ancienne partie.', '💾'); } }, '💾 Sauvegarder'),
      h('button', { class: 'btn', onclick: () => { m.close(); this.savesPanel(); } }, `📂 Mes parties (${gameList().length})`),      h('button', { class: 'btn', onclick: () => { m.close(); this.techTree(); } }, '🌳 Arbre des connaissances'),
      h('button', { class: 'btn', onclick: () => { m.close(); this.ratesPanel(); } }, '⚖️ Trésor & gouvernement'),
      this.shipVisible() ? h('button', { class: 'btn', onclick: () => { m.close(); this.shipPanel(); } }, '🚀 Vaisseau spatial') : null,
      h('button', { class: 'btn', onclick: () => { m.close(); this.help(); } }, '❓ Comment jouer'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', id: 'opt-sound', checked: this.settings.sound, onchange: e => { this.settings.sound = SFX.sfxOn = e.target.checked; this.saveSettings(); } }), 'Effets sonores'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', id: 'opt-music', checked: this.settings.music, onchange: e => { this.settings.music = e.target.checked; SFX.setMusic(e.target.checked); this.saveSettings(); } }), 'Musique'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', id: 'opt-fast', checked: this.settings.fastAI, onchange: e => { this.settings.fastAI = e.target.checked; this.saveSettings(); } }), 'Tours adverses rapides'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', id: 'opt-confirm', checked: this.settings.confirmAttack, onchange: e => { this.settings.confirmAttack = e.target.checked; this.saveSettings(); } }), 'Confirmer les attaques'),
      h('button', { class: 'btn danger', onclick: async () => { m.close(); if (await this.confirm('Nouvelle partie', 'La partie en cours est sauvegardée et restera disponible dans « Mes parties ».', 'Nouvelle partie')) { saveGame(); this.titleScreen(true); } } }, '🗺️ Nouvelle partie'),
    );
    m = this.modal({ title: 'Millénaire', body, buttons: [{ label: 'Reprendre', primary: true }] });
  },
  help() {
    this.modal({ title: 'Comment jouer', wide: true, body: h('div', { class: 'help' },
      h('h3', null, 'Le but'), h('p', null, 'Guidez votre peuple de l’an 4000 av. J.-C. jusqu’à l’ère spatiale. Vous gagnez en éliminant vos rivaux, en envoyant un vaisseau vers les étoiles, ou avec le meilleur score à la fin : an 2000 en partie normale (400 tours), an 2050 en partie longue (450 tours).'),
      h('h3', null, 'Vaisseau spatial'), h('p', null, `Avec la Conquête spatiale, achevez le Programme spatial puis les ${SHIP_PARTS.length} composants, répartis entre vos villes (Menu → Vaisseau spatial). Après le lancement, le vol dure ${SHIP_FLIGHT} tours : si votre capitale tombe avant l’arrivée, le vaisseau est perdu. Vos rivaux courent aussi ! La merveille Spoutnik (Fusées) dévoile toute la carte ; une fois qu’un peuple l’a lancée, les autres peuvent mettre en orbite leur propre satellite.`),
      h('h3', null, 'Commandes'), h('ul', null,
        h('li', null, 'Glissez pour déplacer la carte, pincez pour zoomer. Touchez la minicarte pour vous y rendre.'),
        h('li', null, 'Touchez une case voisine de l’unité sélectionnée pour la déplacer ou attaquer.'),
        h('li', null, 'Touchez une case lointaine pour tracer un trajet, puis touchez-la à nouveau pour confirmer.'),
        h('li', null, 'Appui long sur une case : informations sur le terrain. Touchez une de vos villes pour l’ouvrir.')),
      h('h3', null, 'Villes'), h('p', null, 'Chaque habitant exploite une case : 🌾 nourriture (croissance), ⚒️ production, 🪙 commerce (impôts, science, luxe). Les villes de plus de 8 habitants ont besoin d’un aqueduc. Trop de mécontents provoquent un désordre civil : construisez des temples, augmentez le luxe ou créez des artistes en retirant des travailleurs.'),
      h('h3', null, 'Colons et ouvriers'), h('p', null, 'Les colons fondent des villes (la ville doit avoir 2 habitants pour en former). Colons et ouvriers construisent routes (+commerce, déplacements), irrigation (+nourriture, près de l’eau ; partout par un canal avec la Construction, en deux fois plus de temps), mines (+production) et, avec l’Industrialisation, champs cultivés sur les cases irriguées (+50 % de nourriture).'),
      h('p', null, 'Ouvrier en mode Auto : il aménage d’abord sa ville d’origine, puis trace la route vers la ville la plus proche et l’aménage, et ainsi de suite. Une découverte qui ouvre un nouvel aménagement le renvoie chez lui. Avec le Chemin de fer (et du charbon), il relie d’abord toutes les villes par la voie ferrée.'),
      h('h3', null, 'Conquête'), h('p', null, 'Une ville prise peut être annexée (ses savants vous livrent une à trois technologies) ou rasée (pillage en or, une chance sur deux de découvrir une technologie).'),
      h('h3', null, 'Ressources stratégiques'), h('p', null, 'Une mine de fer, de charbon ou de pétrole suffit pour construire autant d’unités et de bâtiments qui en demandent que vous voulez. Une ressource vendue ne vous sert plus : gardez une mine de plus que ce que vous vendez.'),
      h('h3', null, 'Barbares'), h('p', null, 'Leur agressivité se règle en début de partie, de « Inexistants » à « Très agressifs ». Peu agressifs, ils campent et ne font que se défendre. Ils surgissent toujours en bordure, sur une case que vous ne voyez pas : jamais au cœur d’un empire entouré de plusieurs villes.'),
      h('h3', null, 'Combat'), h('p', null, 'L’attaque de l’assaillant affronte la défense du défenseur, modifiée par le terrain (collines ×1,5, montagnes ×2), la fortification (×1,5), les remparts (×3) et l’expérience (★ ×1,5). Hors des villes, si le défenseur perd, toute la pile est détruite.'),
      h('h3', null, 'Diplomatie'), h('p', null, 'À la rencontre, une paix s’installe : vos troupes ne peuvent pas entrer sur le territoire de l’autre. Les dirigeants changent d’avis selon votre puissance, vos cadeaux et vos frontières.'),
      h('h3', null, 'Gouvernements'), h('p', null, 'Le Despotisme pénalise les cases très productives. La Monarchie supprime cette pénalité. La République et la Démocratie augmentent fortement le commerce mais vos troupes à l’étranger mécontentent la population ; la Démocratie entretient gratuitement 15 ouvriers pour tout l’empire. Le Totalitarisme (Conscription) est le régime de guerre : 3 unités gratuites par ville, ouvriers gratuits, aucune lassitude de guerre, mais pas de bonus de commerce.'),
      h('h3', null, 'Reconversion des villes'), h('p', null, 'Avec la Banque, le Théâtre puis la Physique, une ville peut cesser de construire et transformer la moitié de sa production en or (Profit), en divertissement (Culture : jamais de révolte) ou en science (Recherche). Choisissez-le dans « Changer » la production.'),
      h('h3', null, 'Villes côtières'), h('p', null, 'Avec l’Aménagement marin (ère industrielle), construisez un Bateau-atelier : sur une case d’océan de votre territoire, il pose une plateforme marine (+2 ⚒️). Le bouton « Auto » le laisse aménager tout seul les cases autour de vos villes.'),
      h('h3', null, 'Ville de rattachement'), h('p', null, 'Chaque unité est entretenue par sa ville d’origine (🏠). Placez-la dans une autre de vos villes et touchez « 📌 Rattacher » pour que cette ville paie son entretien à la place.'),
    ), buttons: [{ label: 'Compris', primary: true }] });
  },

  // ============================================================== titre
  titleScreen(force) {
    const ts = $('title');
    this._titleForce = !!force;
    ts.innerHTML = '';
    ts.classList.add('show');
    const meta = lastGame(), nSaves = gameList().length;
    const st = { civ: 'gaul', size: 'normale', rivals: null, difficulty: 1, land: 'continents', barbarians: 2, length: 'normale' };
    const pane = h('div', { class: 't-pane' });
    const chips = (label, key, list) => h('div', { class: 'opt' }, h('h4', null, label), h('div', { class: 'chips' }, ...list.map(([v, l]) => h('button', { class: 'chip' + (st[key] === v ? ' on' : ''), onclick: e => { st[key] = v; e.target.parentNode.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); e.target.classList.add('on'); SFX.unlock(); SFX.play('click'); } }, l))));
    const civGrid = h('div', { class: 'civ-grid' });
    for (const c of CIVS) civGrid.append(h('button', { class: 'civ-pick' + (st.civ === c.id ? ' on' : ''), style: { '--civ': c.color }, onclick: e => { st.civ = c.id; civGrid.querySelectorAll('.civ-pick').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); SFX.unlock(); SFX.play('click'); } },
      h('span', { class: 'flag', style: { background: c.color } }), h('b', null, c.name), h('small', null, c.leader)));
    civGrid.append(h('button', { class: 'civ-pick random', onclick: e => { st.civ = 'random'; civGrid.querySelectorAll('.civ-pick').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); SFX.unlock(); SFX.play('click'); } },
      h('span', { class: 'flag' }, '🎲'), h('b', null, 'Au hasard'), h('small', null, 'Surprise !')));
    pane.append(
      h('div', { class: 'opt' }, h('h4', null, 'Votre peuple'), civGrid),
      chips('Durée', 'length', Object.entries(GAME_LENGTHS).map(([id, l]) => [id, `${l.name} · an ${yearOf(l.turns)}`])),
      chips('Monde', 'size', [['petite', 'Petit'], ['normale', 'Normal'], ['grande', 'Grand'], ['random', '🎲']]),
      chips('Terres', 'land', [['continents', 'Continents'], ['pangee', 'Pangée'], ['archipel', 'Archipels'], ['random', '🎲']]),
      chips('Rivaux', 'rivals', [[null, 'Auto'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6'], ['random', '🎲']]),
      chips('Difficulté', 'difficulty', DIFFICULTY.map((d, i) => [i, d.name])),
      chips('Barbares', 'barbarians', [...BARB_LEVELS.map((b, i) => [i, b.name]), ['random', '🎲']]),
      // même code + mêmes réglages = exactement la même partie (pour jouer à deux en parallèle)
      h('div', { class: 'opt' }, h('h4', null, 'Code de partie (facultatif)'),
        h('input', { type: 'text', inputmode: 'numeric', placeholder: 'au hasard', maxlength: 9, class: 'seed-input', autocomplete: 'off',
          oninput: e => { const v = e.target.value.replace(/\D/g, ''); e.target.value = v; st.seed = v ? parseInt(v, 10) : 0; } })),
      h('button', { class: 'btn primary big', onclick: () => { SFX.unlock(); this.startNew(st); } }, 'Fonder une civilisation'),
      h('button', { class: 'btn big surprise', onclick: () => { SFX.unlock(); this.startNew({ ...st, civ: 'random', size: 'random', land: 'random', rivals: 'random', barbarians: 'random' }); } }, '🎲 Partie surprise (tout au hasard)'),
    );
    ts.append(h('div', { class: 't-inner' },
      h('div', { class: 't-brand' }, h('div', { class: 't-mark' }, '⌖'), h('h1', null, 'Millénaire'), h('p', null, 'Bâtissez un empire qui traverse les âges')),
      meta && !force ? h('button', { class: 'btn primary big', onclick: () => { SFX.unlock(); if (loadGame(meta.gid)) { ts.classList.remove('show'); this.afterLoad(); } } }, `Continuer · ${meta.civ}, ${meta.year}`) : null,
      nSaves ? h('button', { class: 'btn big', onclick: () => { SFX.unlock(); this.savesPanel(); } }, `📂 Mes parties (${nSaves})`) : null,
      force && G && G.civs ? h('button', { class: 'btn', onclick: () => { ts.classList.remove('show'); } }, 'Retour à la partie') : null,
      h('details', { class: 't-new', open: !meta || force ? true : null }, h('summary', null, 'Nouvelle partie'), pane),
      h('p', { class: 't-foot' }, `Millénaire v${GAME_VERSION}`),
      h('p', { class: 't-foot' }, 'Astuce iPhone : Partager → « Sur l’écran d’accueil » pour jouer en plein écran, même hors ligne.')));
  },
  // liste des parties sauvegardées : reprendre ou supprimer
  savesPanel() {
    let m;
    const list = gameList(), cur = G && G.gid;
    const sizes = { petite: 'petit monde', normale: 'monde normal', grande: 'grand monde' };
    const when = d => d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const body = h('div', { class: 'prod-list' });
    if (!list.length) body.append(h('p', { class: 'dim' }, 'Aucune partie sauvegardée.'));
    for (const g of list) {
      const isCur = g.gid === cur;
      body.append(h('div', { class: 'row static save-row' },
        h('span', { class: 'flag', style: { background: g.color || '#888' } }),
        h('span', { class: 'grow' }, h('b', null, g.civ + (isCur ? ' (en cours)' : '') + (g.over ? ' — terminée' : '')),
          h('small', null, [g.year, g.turn ? `tour ${g.turn}` : '', sizes[g.size] || '', g.length === 'longue' ? 'partie longue' : '', g.seed ? `code ${g.seed}` : '', g.note || '', when(g.date)].filter(Boolean).join(' · '))),
        h('button', { class: 'btn primary', onclick: () => {
          if (isCur) { m.close(); $('title').classList.remove('show'); return; }
          if (G && G.civs && G.gid) saveGame(); // on range la partie en cours avant d'en ouvrir une autre
          m.close();
          if (loadGame(g.gid)) { $('title').classList.remove('show'); this.afterLoad(); } else this.toast('Impossible de charger cette partie.', '⚠️');
        } }, isCur ? 'Reprendre' : 'Jouer'),
        h('button', { class: 'btn danger', onclick: async () => {
          if (!(await this.confirm('Supprimer cette partie ?', `${g.civ}, ${g.year} : la sauvegarde sera effacée définitivement.`, 'Supprimer'))) return;
          deleteSave(g.gid); m.close(); this.savesPanel();
          if ($('title').classList.contains('show')) this.titleScreen(this._titleForce);
        } }, '🗑️')));
    }
    m = this.modal({ title: 'Mes parties', body, wide: true, buttons: [{ label: 'Fermer', primary: true }] });
  },
  startNew(st0) {
    if (G && G.civs && G.gid) saveGame(); // la partie en cours reste dans « Mes parties »
    // tirages au sort : peuple, taille, terres, nombre de rivaux
    const pickOne = a => a[Math.floor(Math.random() * a.length)];
    const st = { ...st0 }, drawn = [];
    if (st.civ === 'random') { st.civ = pickOne(CIVS).id; drawn.push('peuple'); }
    if (st.size === 'random') { st.size = pickOne(['petite', 'normale', 'grande']); drawn.push('monde'); }
    if (st.land === 'random') { st.land = pickOne(['continents', 'pangee', 'archipel']); drawn.push('terres'); }
    if (st.rivals === 'random') { const [lo, hi] = { petite: [2, 5], normale: [2, 6], grande: [3, 7] }[st.size]; st.rivals = lo + Math.floor(Math.random() * (hi - lo + 1)); drawn.push('rivaux'); }
    // barbares au hasard : tirage gardé secret, on le découvre en jouant
    if (st.barbarians === 'random') st.barbarians = Math.floor(Math.random() * BARB_LEVELS.length);
    $('title').classList.remove('show');
    $('loading').classList.add('show');
    setTimeout(() => {
      newGame({ civ: st.civ, size: st.size, rivals: st.rivals ?? undefined, difficulty: st.difficulty, land: st.land, barbarians: st.barbarians, length: st.length, seed: st.seed || undefined });
      R.citySprites = {};
      $('loading').classList.remove('show');
      const s = civUnits(G.human)[0];
      R.cam.z = window.innerWidth < 700 ? 1.15 : 1.3;
      R.centerOn(s.tile, false);
      this.queue = [];
      this.notify({ icon: '🏕️', title: `${yearLabel(1)}`, body: h('div', null,
        h('p', null, `Le peuple des ${G.civs[G.human].name} attend vos ordres, ${G.civs[G.human].leader}.`),
        drawn.length ? h('p', null, `🎲 Tirage : monde ${{ petite: 'petit', normale: 'normal', grande: 'grand' }[st.size]} · ${{ continents: 'continents', pangee: 'pangée', archipel: 'archipels' }[st.land]} · ${G.civs.filter(c => !c.barbarian).length - 1} rivaux.`) : null,
        (b => b ? h('p', null, '🎁 Bonus de départ : ' + (b.kind === 'settlers' ? 'un second colon.' : b.kind === 'tech' ? `la découverte « ${TECH[b.id].name} ».` : `une unité spéciale, ${UNIT[b.id].name} ${UNIT[b.id].icon}.`)) : null)(G.civs[G.human].startBonus),
        h('p', { class: 'dim' }, 'Vos colons (🏕️) peuvent fonder une ville dès maintenant. Explorez avec vos guerriers et faites travailler vos ouvriers.'),
        h('p', { class: 'dim' }, `Code de la partie : ${G.seed}`)),
        buttons: [{ label: 'Commencer', primary: true }] });
      this.startPlayerTurn();
    }, 60);
  },
  afterLoad() {
    R.citySprites = {}; this.queue = [];
    const u = civUnits(G.human)[0], c = civCities(G.human)[0];
    R.centerOn((c || u).tile, false);
    this.startPlayerTurn();
  },
  endScreen(o) {
    const H = G.human;
    G.over.final = false;
    const win = o.winner === H;
    const titles = { conquest: win ? 'Victoire par la conquête' : 'Le monde est conquis', space: win ? 'Victoire : vers les étoiles !' : 'Une autre civilisation a atteint les étoiles', score: win ? 'Victoire au score' : 'Fin de l’histoire', defeat: 'Votre civilisation a disparu' };
    computeScore(H);
    SFX.play(win ? 'wonder' : 'lose');
    return this.modal({ icon: win ? '👑' : '🏛️', title: titles[o.type], cls: 'end-modal', body: h('div', null,
      h('p', null, o.winner != null && !win ? `Les ${G.civs[o.winner].name} l’emportent.` : win ? `Le peuple des ${G.civs[H].name} entre dans la légende.` : 'Il ne reste de votre peuple que des ruines et des légendes.'),
      h('p', { class: 'dim' }, `${yearLabel(G.turn)} · score ${G.civs[H].score} · ${G.civs[H].techs.length} savoirs`)),
      buttons: [{ label: 'Continuer à jouer', value: 'go' }, { label: 'Nouvelle partie', primary: true, action: () => { setTimeout(() => this.titleScreen(true), 50); } }] });
  },
};

function nextCityNamePreview(ci) { const civ = G.civs[ci]; const save = civ.cityNames; const n = nextCityName(ci); civ.cityNames = save; return n; }
function techUnlocks(id) {
  const out = [];
  for (const u of UNITS) if (u.tech === id) out.push(u.icon + ' ' + u.name);
  for (const b of BUILDINGS) if (b.tech === id) out.push(b.icon + ' ' + b.name);
  for (const w of WONDERS) if (w.tech === id) out.push(w.icon + ' ' + w.name);
  for (const [gid, g] of Object.entries(GOVS)) if (g.tech === id) out.push('📜 ' + g.name);
  for (const cv of Object.values(CONVERSIONS)) if (cv.tech === id) out.push(cv.icon + ' Reconversion : ' + cv.name);
  if (id === SATELLITE.tech) out.push(`${SATELLITE.icon} ${SATELLITE.name} (après Spoutnik)`);
  if (id === SHIP_PROGRAM.tech) out.push(`${SHIP_PROGRAM.icon} ${SHIP_PROGRAM.name}`, `🛸 Vaisseau spatial (${SHIP_PARTS.length} composants)`);
  if (id === 'bridges') out.push('🛤️ Routes sur rivières');
  if (id === MARINE_TECH) out.push('🏗️ Plateformes marines (+' + TERRAIN.ocean.mine + ' ⚒️ sur l’océan)');
  return out;
}
