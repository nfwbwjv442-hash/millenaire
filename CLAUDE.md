# Millénaire — consignes pour Claude

Jeu de stratégie 4X au tour par tour, en vue isométrique, pour iPhone (PWA).
HTML/CSS/JavaScript pur : aucune dépendance, aucune étape de compilation, graphismes et sons générés par le code.
Le propriétaire (Flavien) joue sur iPhone et pilote souvent Claude depuis son téléphone : **réponses en français**, courtes et concrètes.

## Où est le jeu

- Dépôt GitHub : `nfwbwjv442-hash/millenaire`, branche `main`.
- **Le jeu publié est uniquement le dossier `millenaire-pwa/millenaire/`** (GitHub Pages) :
  https://nfwbwjv442-hash.github.io/millenaire/millenaire-pwa/millenaire/
- À la racine du dépôt traînent des copies `css/`, `js/`, `sw.js` envoyées par erreur : **ne pas les modifier ni s'en servir**
  (et ne jamais supprimer de fichier : consigne de l'organisation ; le signaler au propriétaire si besoin).
- `tools/smoke.js` : test automatique (voir plus bas). `CLAUDE.md` : ce fichier.

## Façon de travailler (sessions depuis le téléphone)

1. Lire la demande, regarder les captures d'écran jointes, retrouver le code en cause avant de corriger.
2. Corriger dans `millenaire-pwa/millenaire/`.
3. **Monter la version** (voir « Version ») — à chaque livraison, sans exception.
4. Tester (voir « Tests ») ; ne pas annoncer « corrigé » sans l'avoir vérifié.
5. **Commit et push directement sur `main`** : le propriétaire le demande, GitHub Pages republie tout seul en 1 à 2 minutes.
   Message de commit en français, première ligne courte, puis le détail.
6. Répondre en français : ce qui a changé, ce qui a été vérifié, ce qui ne l'a pas été, le numéro de version,
   et rappeler sur iPhone : fermer complètement l'appli puis la relancer deux fois ; la version s'affiche en bas de l'écran titre.

Si le push est refusé (compte GitHub non relié à la session) : le dire tout de suite et fournir à la place un zip
`millenaire-vX.Y.zip` contenant `css/`, `js/`, `sw.js` (et tout autre fichier modifié) à glisser via
GitHub → dossier `millenaire-pwa/millenaire` → Add file → Upload files → Commit changes.

## Version

- `GAME_VERSION` dans `js/data.js` (affichée sur l'écran titre) **et** `CACHE` dans `sw.js` (`'millenaire-vX.Y'`) doivent toujours être identiques.
- Changer le nom du cache est indispensable : sinon l'iPhone garde l'ancienne version hors ligne.
- +0.1 par livraison (2.3 → 2.4…), +1.0 pour une très grosse nouveauté.
- Historique : 1.0 origine · 2.0 voie ferrée, ressources, amélioration d'unités, icônes, bouton Annuler, science de l'IA ·
  2.1 vraies îles/continents, parties au hasard · 2.2 grandes îles de départ, Cartographie offerte en archipel, débarquement ·
  2.3 passagers qui suivent leur navire, numéro de version ·
  2.4 ville prise : annexer (1 à 3 technologies) ou raser (or + une chance sur deux d'une technologie) ; canal (Construction) ;
  champs cultivés (Industrialisation, +50 % de nourriture) ; l'IA espace ses villes de 4 cases et limite leur nombre au seuil de bonheur ·
  2.5 ressources = accès (une mine suffit, une mine vendue ne sert plus chez soi) ; agressivité des barbares au choix ·
  2.6 plusieurs parties sauvegardées (« Mes parties ») ; code de partie ; hasard sauvegardé (parties rejouables à l'identique) ·
  2.7 ouvriers automatiques « en tournée » (ville d'origine → route vers la plus proche → l'aménager… ; retour chez soi après Construction/Industrialisation/Chemin de fer ; réseau ferré couvrant d'abord), aussi pour l'IA ·
  2.8 Totalitarisme (Conscription) : 3 unités gratuites par ville, ouvriers gratuits (`freeWorkers`), loi martiale, pas de lassitude de guerre ni de bonus de commerce ; Démocratie : 15 ouvriers gratuits pour tout l'empire (`freeWorkerPool`, les plus anciens) ; l'IA agressive choisit le Totalitarisme ·
  3.0 reconversion des villes (`c.prod = { kind: 'convert', id: 'gold'|'culture'|'science' }`, `CONVERSIONS`) : 50 % des boucliers (après entretien) en or (Banque), divertissement sans révolte possible (nouvelle techno Théâtre) ou science (Physique), calculé dans `cityStats` (`conv`, `convId`), rien ne s'accumule ni ne se construit ; action d'unité « 📌 Rattacher à <ville> » (change `u.home`), ville de rattachement affichée 🏠 dans le panneau d'unité ·
  3.1 Bateau-atelier (`workboat`, drapeau `seawork`, techno Aménagement marin `MARINE_TECH`) : plateforme marine = `t.mine` sur une case d'océan de son territoire (`TERRAIN.ocean.mine` = +2 ⚒️, 6 tours) ; « Auto » et IA via `autoSeaWork` (`u.seaTarget`) ; l'IA en construit un si une ville travaille ≥ 2 cases d'océan nues ; dessin pont + grue dans `render.js`.
  · 3.2 barbares seulement en bordure : case de `spawnBarbarians` avec au plus une ville (tous peuples) à moins de `BARB_FRONTIER` (6) cases — plus d'apparition dans les enclaves au cœur d'un empire.
  · 3.3 archipels en petites îles (`buildIslands` dans `map.js` : îles de 3 à 25 cases, 2 ou 3 villes au plus, au moins 3 cases de mer entre deux îles ; îles de départ côtières dans `MAP.genStarts`) ; hauts-fonds `t.shallow` (côtes, plateaux, bancs entre îles proches ; index 10 du tableau de case) ; trirème autorisée en haute mer, 60 % de naufrage si elle y finit son tour (`isDeep`, `atRisk`, événement `shipLost`), aucun risque sur les hauts-fonds ni avec le Phare ; l'IA colonise d'autres îles (`landMass`, ordre `sea`, `aiSettlerSea`, `landingTile`, `sailPath`, `c.wantShip`, `u.ferryTo`) et fonde d'abord un port si elle n'a aucune ville côtière.
  · 3.4 départ : 1 colon, 1 ouvrier, 2 guerriers + un bonus tiré au sort pour chaque peuple, IA comprise (`START_BONUS` dans `data.js`, `civ.startBonus`) : second colon, découverte de l'Antiquité sans prérequis (`START_TECHS`) ou unité spéciale (`START_UNITS` : archers, cavaliers, phalange) ; affiché dans le message de départ. Plus de Cartographie offerte en archipel (le joueur et l'IA doivent la chercher ; l'IA la privilégie en archipel dans `aiPickTech`).
  · 3.5 îles de départ en archipel : 34 à 39 cases, allongées le long d'un axe (`grow` avec germes à ±4 cases reliés au centre par une bande de terre), **au moins 3 emplacements de ville** espacés de 4 cases (`islandLayout` ; montagnes/glaciers adoucis sinon) ; départ côtier sur l'un de ces emplacements ; îles tenues à l'écart de la banquise (`okRow` : rangées 4 à H-5) pour ne pas s'y souder.
  · 3.6 entretien des unités : `unitUpkeep(c)` (partagé par `cityStats` et `autoAssign`) ; la répartition automatique échange des cases pour que la production couvre l'entretien + 1 sans créer de famine ; alerte `upkeepStall` (toast + rapport, au plus tous les 5 tours par ville) et encadré dans l'écran de ville ; Despotisme : « −1 » rouge sur les cases amputées (`penaltyLoss`, `tileYield(..., noPenalty)`), explication dans l'écran de ville et l'appui long.
  · 4.0 vaisseau spatial : `SHIP_PROGRAM` (id `apollo`, un par peuple, n'est plus une merveille ni une victoire immédiate) puis 10 `SHIP_PARTS` (`BUILD[id].ship`), état dans `civ.ship = { program, parts, launch }` lu via `shipOf(ci)` ; `launchShip`, `SHIP_FLIGHT` = 10 tours, `failShip` si la capitale tombe, arrivée dans `processShips` (avant le décompte au score) ; l'IA construit, lance et vise la capitale d'un peuple en vol ; merveille `sputnik` (carte et vision totales ; `nearVision` = vision sans satellite, pour les animations et les sons) ; durée de partie au choix `G.opts.length` (`GAME_LENGTHS` : normale = 400 tours, an 2000 ; longue = 450 tours, an 2050 ; normale si absent), lire via `maxTurn()`.
  · 4.1 satellites : `SATELLITE` (`BUILD.satellite`, `ship: true`, 600 ⚒️, achat au double comme une merveille), un par peuple dès que `G.wonders.sputnik` existe ; état `civ.satellite`, toujours lire `hasSatellite(ci)` (satellite ou Spoutnik) ; une ville devancée sur Spoutnik continue en satellite sans perte.
  · 4.2 défrichement par l'IA et l'« Auto » (`clearValue` dans `ai.js` : ville voisine qui manque de nourriture ou de commerce, ou plus de 40 % de bois ; jamais sur une ressource spéciale, garde des forêts sous 25 %) ; départs équilibrés (`balanceStart` : au plus un tiers de forêt/jungle/marais dans un rayon de 3, case de départ jamais boisée) ; Ingénieurs (`engineers`, Industrialisation, drapeau `fastwork`, 2 mvt, `workRate` = 2) : à la découverte, tous les ouvriers deviennent ingénieurs (`workersToEngineers`, unités et productions en cours ; événement `engineers`) et les ouvriers ne sont plus constructibles ; `deserialize` convertit aussi les parties d'avant 4.2.
- Hauts-fonds : toujours lire `t.shallow` (jamais « case d'océan voisine de la terre ») ; `deserialize` le recalcule pour les sauvegardes d'avant 3.3.
- `seawork` ≠ `work` exprès : les ouvriers terrestres (`planWork`, `cityTask`, `bestWorkNear`) ignorent l'océan.
- Production `kind: 'convert'` : `prodCost` = 0, pas d'achat ; tout code qui lit `BUILD[p.id]`/`UNIT[p.id]` doit d'abord exclure ce cas.
- Entretien des unités = **boucliers** de la ville d'origine (pas de l'or) ; le solde d'or ne dépend que des impôts et de l'entretien des bâtiments.

## Architecture (`millenaire-pwa/millenaire/`)

Scripts classiques chargés dans l'ordre par `index.html`, tout en variables globales (pas de modules) :

| Fichier | Rôle |
|---|---|
| `js/data.js` | Règles : terrains, `WORK_TIME`, technologies, unités (`UNITS_RAW` : id, nom, att, déf, mvt, pv, puissance, coût, tech, obsolète par, flags, icône), bâtiments, merveilles, gouvernements, peuples, `DIFFICULTY`, ressources stratégiques (`RESOURCES`, `RES_NEEDS`, `BUILD_RES`), `GAME_VERSION`. |
| `js/map.js` | Grille isométrique `MAP` (coordonnées A/B, carte cylindrique qui boucle en largeur), bruit, `generateMap` (îles/continents par « masses de terre », pangée au bruit), `pickStarts`. |
| `js/game.js` | État `G`, création de partie (`newGame`), sauvegarde (`serialize`/`deserialize`, cases compactées en tableaux), déplacements (`moveCost`, `canEnter`, `stepUnit`, `moveUnitTo`), combat, villes, production, travaux, ressources et accords, fin de tour (`runEndTurn`). |
| `js/ai.js` | A* (`findPath`, options `unknown`/`closest` pour le joueur), ordres (`executeOrders` : aller à, explorer, travail auto), IA des civilisations. |
| `js/render.js` | Rendu canvas `R` : carte, unités, étiquettes des villes (avec production en cours), minicarte, icônes dessinées `UNIT_ART` (blindés, destroyer, navire de ligne, transport). |
| `js/ui.js` | Interface `UI` : HUD, panneau d'unité et actions, fenêtres (`modal`, `confirm`), villes, production, science, diplomatie, écran titre. |
| `js/audio.js`, `js/main.js` | Sons générés ; démarrage et service worker. |
| `sw.js` | Cache hors ligne (réseau d'abord) — nom du cache = version. |

Mouvements en tiers : `u.mv` = points × 3 ; route = 1, voie ferrée = 0 (plafonné à 40 pas par tour via `u.railSteps`).

## Pièges déjà rencontrés (ne pas les réintroduire)

- **Navires** : `moveUnitTo` doit relever la cargaison (`cargoOf`) **avant** de déplacer le navire, sinon les passagers restent invisibles sur l'ancienne case. `deserialize` répare les vieilles sauvegardes.
- **Fenêtres** : dans `UI.modal`, seule une `action` qui renvoie `false` garde la fenêtre ouverte ; un bouton `value: false` (Annuler) doit la fermer.
- **Sauvegarde** : une nouvelle propriété de case doit être ajoutée à la fois dans `serialize` et `deserialize` (tableau compacté) avec une valeur par défaut pour les anciennes parties (ex. `rail: a[8] || 0`, `farm: a[9] || 0`).
- **Prise de ville** : `captureCity` laisse `c.capture` en attente pour le joueur (fenêtre Annexer/Raser) ; `settlePendingCaptures` annexe d'office en fin de tour si le choix n'a pas été fait.
- **Anciennes sauvegardes** : toute nouvelle donnée de `G` doit tolérer son absence (ex. `G.deals || (G.deals = [])`).
- **iPhone (PWA)** : hauteur en `100vh` en mode application ; la carte se redimensionne via `ResizeObserver`/`visualViewport` ; les fenêtres ne doivent pas faire défiler la page.
- **Difficulté** : `aiBonus` > 1 et `aiScience` > 1 avantagent l'IA ; les niveaux faciles ont des valeurs < 1.
- **Ressources** (depuis 2.5) : `resFree` = accès = mines (cases minées ou sous une ville, sur son territoire) + achats − ventes ; ≥ 1 suffit pour construire sans limite (rien n'est réservé par unité). `resSellable` = mines − ventes (on ne revend pas un achat).
- **Déterminisme** (depuis 2.6) : même code (`G.seed`) + mêmes réglages + mêmes actions = même partie, rechargement compris (`o.rng` dans la sauvegarde). Tout hasard de jeu passe par `rand`/`pick`/`chance`/`shuffle` (jamais `Math.random`, ni horloge dans la logique de jeu). Sert à jouer en miroir avec le propriétaire.
- **Sauvegardes** (depuis 2.6) : une par partie, `millenaire_game_<gid>` + index `millenaire_games` + `millenaire_last`. Les anciennes clés `millenaire_auto`/`manual` ont été reprises (`migrateSaves`) et laissées en place.
- **Ouvriers automatiques** (`ai.js`, `planWork`) : état dans `u.plan` (home, target, from, phase 'improve'|'road', visited, mark). `cityTask` ne défait jamais une irrigation par une mine (ni l'inverse). `roadPath` reste sur son territoire ou en terrain neutre. `bestWorkNear` ne sert plus que de secours.
- **Encodage** : ne jamais réécrire un fichier avec `Get-Content`/`Set-Content` de Windows PowerShell 5.1 (accents cassés) ; utiliser l'outil d'édition.
- **Barbares** : niveau `G.opts.barb` (index de `BARB_LEVELS`, « Normaux » si absent) ; lire via `barbLevel()`. `canBuildUnit`/`canBuildBuilding` ont un paramètre `ignoreRes` pour afficher les objets « ressource manquante ».

## Tests

Chromium et Playwright sont préinstallés dans les sessions cloud (ne pas les réinstaller).

```bash
# depuis la racine du dépôt : serveur local + test de fumée (cartes, 40 tours d'IA, sauvegarde/chargement)
(cd millenaire-pwa/millenaire && python3 -m http.server 8765 >/dev/null 2>&1 &) ; sleep 1 ; node tools/smoke.js
```

- Le serveur doit être lancé dans la même commande que le test (il ne survit pas d'un appel à l'autre).
- `node --check js/*.js` pour la syntaxe.
- Pour un bug précis : écrire un petit script Playwright (iPhone 13 émulé) qui reproduit la situation via les fonctions globales
  (`newGame`, `createUnit`, `foundCity`, `UI.selectUnit`, `UI.tryMove`…), vérifier avant/après, et faire une capture si l'affichage est en jeu.
- Après `deserialize`, `G` est un nouvel objet : relire `G.civs[...]`, `G.units[...]` au lieu de garder d'anciennes références.

## Style

- Code et commentaires en français, comme l'existant ; pas de bibliothèque externe.
- Textes du jeu en français soigné (apostrophes typographiques ’, guillemets « »).
- Pas de copie d'un jeu existant (noms, visuels, arbre des technologies recopié) : s'inspirer de mécaniques, rester original.
