// Test de fumée de Millénaire : génère des cartes, joue 40 tours automatiques, vérifie qu'aucune erreur JS ne survient.
// Usage (depuis la racine du dépôt) :
//   (cd millenaire-pwa/millenaire && python3 -m http.server 8765 >/dev/null 2>&1 &) ; sleep 1 ; node tools/smoke.js
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(600);
  const maps = await p.evaluate(() => {
    const bad = [];
    for (const size of ['petite', 'normale', 'grande']) for (const land of ['archipel', 'continents', 'pangee']) for (const rivals of [2, 5, 7]) {
      newGame({ civ: 'gaul', size, land, rivals, seed: 1000 + rivals });
      const st = G.civs.filter(c => !c.barbarian).map(c => civUnits(c.idx)[0] && civUnits(c.idx)[0].tile);
      if (st.some(x => x == null) || new Set(st).size !== st.length || st.some(t => G.tiles[t].t === 'ocean')) bad.push(`${size}/${land}/${rivals}`);
    }
    return bad;
  });
  await p.evaluate(() => [...document.querySelectorAll('#title button')].find(x => /Fonder une/.test(x.textContent)).click());
  await p.waitForTimeout(1500);
  const game = await p.evaluate(async () => {
    animWait = async () => {};
    for (let i = 0; i < 40; i++) { document.querySelectorAll('#modals .modal-back').forEach(x => x.remove()); await runEndTurn(); }
    deserialize(serialize());
    return { turn: G.turn, units: Object.keys(G.units).length, version: GAME_VERSION };
  });
  console.log(JSON.stringify({ badStarts: maps, game, errors: errs.slice(0, 10) }));
  await b.close();
  process.exit(maps.length || errs.length ? 1 : 0);
})();
