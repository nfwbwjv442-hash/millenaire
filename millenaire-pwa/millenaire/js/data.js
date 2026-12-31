'use strict';
// Version du jeu : affichée sur l'écran titre, reprise dans le nom du cache (sw.js) et du zip de mise à jour
const GAME_VERSION = '4.2';
// ============================================================================
//  MILLÉNAIRE — données de règles
// ============================================================================

const TERRAIN = {
  ocean:   { name: 'Océan',     f: 1, s: 0, t: 2, mv: 1, def: 1,    irr: 0, mine: 2, road: false, water: true,
             sp: [{ name: 'Poissons', icon: '🐟', f: 2, s: 0, t: 0 }, { name: 'Baleines', icon: '🐋', f: 1, s: 1, t: 0 }] },
  grass:   { name: 'Prairie',   f: 2, s: 0, t: 0, mv: 1, def: 1,    irr: 1, mine: 0, road: true,
             sp: [{ name: 'Ressources', icon: '🪵', f: 0, s: 1, t: 0 }] },
  plains:  { name: 'Plaine',    f: 1, s: 1, t: 0, mv: 1, def: 1,    irr: 1, mine: 0, road: true,
             sp: [{ name: 'Bisons', icon: '🦬', f: 0, s: 2, t: 0 }, { name: 'Blé', icon: '🌾', f: 2, s: 0, t: 0 }] },
  desert:  { name: 'Désert',    f: 0, s: 1, t: 0, mv: 1, def: 1,    irr: 1, mine: 1, road: true,
             sp: [{ name: 'Oasis', icon: '🌴', f: 3, s: 0, t: 0 }, { name: 'Pétrole', icon: '🛢️', f: 0, s: 3, t: 0 }] },
  tundra:  { name: 'Toundra',   f: 1, s: 0, t: 0, mv: 1, def: 1,    irr: 1, mine: 0, road: false,
             sp: [{ name: 'Gibier', icon: '🦌', f: 2, s: 0, t: 0 }, { name: 'Fourrures', icon: '🦊', f: 0, s: 0, t: 3 }] },
  glacier: { name: 'Glacier',   f: 0, s: 0, t: 0, mv: 2, def: 1,    irr: 0, mine: 1, road: false,
             sp: [{ name: 'Ivoire', icon: '🦣', f: 1, s: 1, t: 4 }] },
  forest:  { name: 'Forêt',     f: 1, s: 2, t: 0, mv: 2, def: 1.25, irr: 0, mine: 0, road: false,
             sp: [{ name: 'Faisans', icon: '🦃', f: 2, s: 0, t: 0 }, { name: 'Soie', icon: '🧵', f: 0, s: 0, t: 3 }] },
  jungle:  { name: 'Jungle',    f: 1, s: 0, t: 0, mv: 2, def: 1,    irr: 0, mine: 0, road: false,
             sp: [{ name: 'Gemmes', icon: '💎', f: 0, s: 0, t: 4 }, { name: 'Fruits', icon: '🍍', f: 3, s: 0, t: 0 }] },
  swamp:   { name: 'Marais',    f: 1, s: 0, t: 0, mv: 2, def: 1,    irr: 0, mine: 0, road: false,
             sp: [{ name: 'Tourbe', icon: '🟫', f: 0, s: 4, t: 0 }, { name: 'Épices', icon: '🌶️', f: 2, s: 0, t: 4 }] },
  hills:   { name: 'Collines',  f: 1, s: 0, t: 0, mv: 2, def: 1.5,  irr: 1, mine: 3, road: false,
             sp: [{ name: 'Charbon', icon: '⚫', f: 0, s: 2, t: 0 }, { name: 'Vin', icon: '🍇', f: 0, s: 0, t: 4 }] },
  mount:   { name: 'Montagnes', f: 0, s: 1, t: 0, mv: 3, def: 2,    irr: 0, mine: 2, road: false,
             sp: [{ name: 'Or', icon: '🪙', f: 0, s: 0, t: 6 }, { name: 'Fer', icon: '⛓️', f: 0, s: 3, t: 0 }] },
};

// Coûts des aménagements (tours de travail d'un colon)
const WORK_TIME = {
  road:  { grass: 2, plains: 2, desert: 2, tundra: 2, glacier: 4, forest: 4, jungle: 4, swamp: 4, hills: 4, mount: 6 },
  rail:  { grass: 3, plains: 3, desert: 3, tundra: 3, glacier: 6, forest: 6, jungle: 6, swamp: 6, hills: 6, mount: 9 }, // sur une route, avec Chemin de fer
  irr:   { grass: 5, plains: 5, desert: 5, tundra: 5, hills: 10 },
  mine:  { desert: 5, glacier: 15, hills: 10, mount: 10, ocean: 6 }, // sur l'océan : plateforme marine (Bateau-atelier)
  clear: { forest: 5, jungle: 10, swamp: 15 }, // transforme en prairie/plaine
  farm:  { grass: 5, plains: 5, desert: 5, tundra: 5, hills: 8 }, // champs cultivés, sur une case irriguée
};
const CANAL_TECH = 'construction';      // irrigation possible loin de l'eau (temps doublé)
const FARM_TECH = 'industrialization';  // champs cultivés : +50 % de nourriture
const MARINE_TECH = 'marinework';        // plateformes marines sur l'océan (Bateau-atelier)

// ---------------------------------------------------------------------------
// Technologies
// ---------------------------------------------------------------------------
const TECHS = [
  // Antiquité
  ['alphabet', 'Alphabet', [], 0],
  ['bronze', 'Travail du bronze', [], 0],
  ['burial', 'Rites funéraires', [], 0],
  ['horse', 'Équitation', [], 0],
  ['masonry', 'Maçonnerie', [], 0],
  ['pottery', 'Poterie', [], 0],
  ['warcode', 'Code guerrier', [], 0],
  ['codelaws', 'Code de lois', ['alphabet'], 0],
  ['writing', 'Écriture', ['alphabet'], 0],
  ['iron', 'Travail du fer', ['bronze', 'warcode'], 0],
  ['wheel', 'La roue', ['horse'], 0],
  ['currency', 'Monnaie', ['bronze'], 0],
  ['mysticism', 'Mysticisme', ['burial', 'alphabet'], 0],
  ['maps', 'Cartographie', ['alphabet'], 0],
  ['math', 'Mathématiques', ['alphabet', 'masonry'], 0],
  ['monarchy', 'Monarchie', ['burial', 'codelaws'], 0],
  ['literacy', 'Lettres', ['writing', 'codelaws'], 1],
  ['trade', 'Commerce', ['pottery', 'literacy'], 1],
  ['seafaring', 'Navigation côtière', ['pottery', 'maps'], 1],
  ['construction', 'Construction', ['pottery', 'currency'], 1],
  ['astronomy', 'Astronomie', ['mysticism', 'math'], 1],
  ['philosophy', 'Philosophie', ['mysticism', 'literacy'], 1],
  ['republic', 'République', ['codelaws', 'literacy'], 1],
  ['bridges', 'Ponts', ['iron', 'construction'], 1],
  ['polytheism', 'Polythéisme', ['horse', 'mysticism'], 1],
  // Moyen Âge
  ['feudalism', 'Féodalité', ['monarchy', 'warcode'], 2],
  ['monotheism', 'Monothéisme', ['philosophy', 'polytheism'], 2],
  ['theatre', 'Théâtre', ['philosophy', 'trade'], 2],
  ['chivalry', 'Chevalerie', ['feudalism', 'horse'], 2],
  ['banking', 'Banque', ['trade', 'republic'], 2],
  ['university', 'Université', ['astronomy', 'philosophy'], 2],
  ['navigation', 'Navigation', ['seafaring', 'astronomy'], 2],
  ['invention', 'Invention', ['literacy', 'bridges'], 2],
  ['physics', 'Physique', ['literacy', 'navigation'], 2],
  ['gunpowder', 'Poudre à canon', ['invention', 'iron'], 2],
  // Renaissance
  ['gravity', 'Gravitation', ['astronomy', 'university'], 3],
  ['magnetism', 'Magnétisme', ['iron', 'physics'], 3],
  ['economics', 'Économie', ['banking', 'university'], 3],
  ['democracy', 'Démocratie', ['banking', 'invention'], 3],
  ['metallurgy', 'Métallurgie', ['gunpowder', 'university'], 3],
  ['leadership', 'Commandement', ['chivalry', 'gunpowder'], 3],
  ['conscription', 'Conscription', ['democracy', 'metallurgy'], 3],
  ['steam', 'Machine à vapeur', ['physics', 'invention'], 3],
  ['sanitation', 'Hygiène', ['economics', 'medicine'], 4],
  ['medicine', 'Médecine', ['philosophy', 'trade'], 2],
  // Ère industrielle
  ['railroad', 'Chemin de fer', ['steam', 'bridges'], 4],
  ['industrialization', 'Industrialisation', ['railroad', 'banking'], 4],
  ['marinework', 'Aménagement marin', ['industrialization', 'navigation'], 4],
  ['electricity', 'Électricité', ['metallurgy', 'magnetism'], 4],
  ['tactics', 'Tactique', ['conscription', 'leadership'], 4],
  ['corporation', 'Grandes entreprises', ['economics', 'industrialization'], 4],
  ['steel', 'Acier', ['electricity', 'industrialization'], 4],
  ['refining', 'Raffinage', ['corporation', 'steel'], 5],
  ['electronics', 'Électronique', ['electricity', 'corporation'], 5],
  ['machinetools', 'Machines-outils', ['tactics', 'steel'], 5],
  ['combustion', 'Moteur à explosion', ['refining', 'steam'], 5],
  ['automobile', 'Automobile', ['combustion', 'steel'], 5],
  ['mobilewar', 'Guerre mécanisée', ['automobile', 'tactics'], 5],
  // Ère moderne
  ['computers', 'Informatique', ['electronics', 'machinetools'], 6],
  ['rocketry', 'Fusées', ['computers', 'combustion'], 6],
  ['spaceflight', 'Conquête spatiale', ['rocketry', 'mobilewar'], 6],
].map(([id, name, req, era]) => ({ id, name, req, era }));
const TECH = Object.fromEntries(TECHS.map(t => [t.id, t]));
const ERAS = ['Antiquité', 'Antiquité classique', 'Moyen Âge', 'Renaissance', 'Révolution industrielle', 'Ère moderne', 'Ère spatiale'];
// Bonus de départ (un seul, tiré au sort pour chaque peuple) : second colon, découverte de l'Antiquité ou unité spéciale
const START_BONUS = ['settlers', 'tech', 'unit'];
const START_TECHS = TECHS.filter(t => t.era === 0 && !t.req.length).map(t => t.id); // découvertes sans prérequis
const START_UNITS = ['archers', 'horsemen', 'phalanx'];

// ---------------------------------------------------------------------------
// Unités  [id, nom, att, def, mv, pv, puissance, coût, tech, obsolète par, flags, icône]
// ---------------------------------------------------------------------------
const UNITS_RAW = [
  ['settlers',  'Colons',         0, 1, 1, 20, 1, 30, null,           null,         'settle work nonmil', '🏕️'],
  ['workers',   'Ouvriers',       0, 1, 1, 10, 1, 20, null,           'engineers',  'work nonmil', '⛏️'],
  ['engineers', 'Ingénieurs',     0, 2, 2, 20, 1, 40, 'industrialization', null,   'work nonmil fastwork', '👷'],
  ['explorer',  'Explorateur',    0, 1, 1, 10, 1, 20, 'seafaring',    null,         'nonmil allterrain explore', '🧭'],
  ['warriors',  'Guerriers',      1, 1, 1, 10, 1, 10, null,           'pikemen',    '', '🪓'],
  ['phalanx',   'Phalange',       1, 2, 1, 10, 1, 20, 'bronze',       'pikemen',    '', '🛡️'],
  ['archers',   'Archers',        3, 2, 1, 10, 1, 30, 'warcode',      'musketeers', '', '🏹'],
  ['horsemen',  'Cavaliers',      2, 1, 2, 10, 1, 20, 'horse',        'knights',    'horse', '🐎'],
  ['legion',    'Légion',         4, 2, 1, 10, 1, 40, 'iron',         'musketeers', '', '⚔️'],
  ['chariot',   'Char',           3, 1, 2, 10, 1, 30, 'wheel',        'knights',    'horse', '🛞'],
  ['catapult',  'Catapulte',      6, 1, 1, 10, 1, 40, 'math',         'cannon',     'siege', '🪨'],
  ['pikemen',   'Piquiers',       1, 2, 1, 10, 1, 20, 'feudalism',    'musketeers', 'antihorse', '🔱'],
  ['knights',   'Chevaliers',     4, 2, 2, 10, 1, 40, 'chivalry',     'dragoons',   'horse', '🏇'],
  ['musketeers','Mousquetaires',  3, 3, 1, 20, 1, 30, 'gunpowder',    'riflemen',   '', '💂'],
  ['cannon',    'Canon',          8, 1, 1, 20, 1, 40, 'metallurgy',   'artillery',  'siege', '💥'],
  ['dragoons',  'Dragons',        5, 1, 2, 20, 1, 50, 'leadership',   'cavalry',    'horse', '🐴'],
  ['riflemen',  'Fusiliers',      5, 4, 1, 20, 1, 40, 'conscription', 'mechinf',    '', '🪖'],
  ['alpine',    'Chasseurs alpins',5, 5, 1, 20, 1, 50, 'tactics',     null,         'allterrain', '🏔️'],
  ['cavalry',   'Cavalerie',      8, 3, 2, 20, 1, 60, 'tactics',      'armor',      'horse', '🎖️'],
  ['artillery', 'Artillerie',    10, 1, 1, 20, 2, 50, 'machinetools', null,         'siege', '🎯'],
  ['mechinf',   'Infanterie méca.',6, 6, 3, 30, 1, 50, 'mobilewar',   null,         '', '🚙'],
  ['armor',     'Blindés',       10, 5, 3, 30, 1, 80, 'mobilewar',    null,         '', '🚜'],
  // Marine
  ['trireme',   'Trirème',        1, 1, 3, 10, 1, 40, 'maps',         'caravel',    'sea coast carry2', '🛶'],
  ['caravel',   'Caravelle',      2, 1, 3, 10, 1, 40, 'navigation',   'galleon',    'sea carry3', '⛵'],
  ['galleon',   'Galion',         0, 2, 4, 20, 1, 40, 'magnetism',    'transport',  'sea carry4 nonmil', '🚣'],
  ['frigate',   'Frégate',        4, 2, 4, 20, 1, 50, 'magnetism',    'ironclad',   'sea carry2', '🏴‍☠️'],
  ['ironclad',  'Cuirassé',       4, 4, 4, 30, 1, 60, 'steam',        'destroyer',  'sea', '⚓'],
  ['destroyer', 'Destroyer',      4, 4, 8, 30, 1, 60, 'combustion',   null,         'sea', '🚤'],
  ['workboat',  'Bateau-atelier', 0, 1, 3, 10, 1, 40, 'marinework',   null,         'sea seawork nonmil', '🏗️'],
  ['transport', 'Transport',      0, 3, 5, 30, 1, 50, 'industrialization', null,    'sea carry8 nonmil', '🛳️'],
  ['battleship','Navire de ligne',12,12, 4, 40, 2,160, 'automobile',   null,         'sea', '🚢'],
];
const UNITS = UNITS_RAW.map(([id, name, a, d, mv, hp, fp, cost, tech, obs, flags, icon]) => {
  const f = flags.split(/\s+/).filter(Boolean);
  const carry = f.find(x => x.startsWith('carry'));
  return {
    id, name, a, d, mv, hp, fp, cost, tech, obs, icon,
    flags: new Set(f),
    sea: f.includes('sea'),
    carry: carry ? +carry.slice(5) : 0,
    mil: !f.includes('nonmil'),
  };
});
const UNIT = Object.fromEntries(UNITS.map(u => [u.id, u]));

// Ressources stratégiques (case spéciale exploitée par une mine) et ce qui en a besoin
const RESOURCES = {
  iron: { name: 'Fer',      icon: '⛓️', sp: 'Fer',      price: 3 },
  coal: { name: 'Charbon',  icon: '⚫', sp: 'Charbon',  price: 4 },
  oil:  { name: 'Pétrole',  icon: '🛢️', sp: 'Pétrole',  price: 6 },
};
const RES_NEEDS = { legion: 'iron', knights: 'iron', cannon: 'iron', artillery: 'iron', ironclad: 'coal', armor: 'oil', destroyer: 'oil', battleship: 'oil' };
for (const [id, r] of Object.entries(RES_NEEDS)) UNIT[id].res = r;
const DEAL_TURNS = 20;

// ---------------------------------------------------------------------------
// Bâtiments & Merveilles
// ---------------------------------------------------------------------------
const BUILDINGS_RAW = [
  // id, nom, coût, entretien, tech, requiert, description, icône
  ['palace',     'Palais',              100, 0, 'masonry',  null,        'Capitale : supprime la corruption ici et la réduit dans l’empire.', '🏛️'],
  ['barracks',   'Casernes',             30, 1, null,       null,        'Les unités terrestres produites sont vétérantes (+50 %). Soigne entièrement.', '🎪'],
  ['granary',    'Grenier',              40, 1, 'pottery',  null,        'Conserve la moitié de la nourriture quand la ville grandit.', '🌾'],
  ['temple',     'Temple',               40, 1, 'burial',   null,        'Rend 2 citoyens contents (4 avec Mysticisme).', '⛩️'],
  ['walls',      'Remparts',             60, 0, 'masonry',  null,        'Triple la défense contre les unités terrestres.', '🧱'],
  ['library',    'Bibliothèque',         90, 1, 'writing',  null,        '+50 % de science.', '📚'],
  ['market',     'Marché',               80, 1, 'currency', null,        '+50 % d’impôts et de luxe.', '⚖️'],
  ['courthouse', 'Tribunal',             60, 1, 'codelaws', null,        'Réduit la corruption de moitié. +1 citoyen content.', '⚖'],
  ['harbour',    'Port',                 60, 1, 'seafaring',null,        '+1 nourriture sur les cases d’océan.', '⚓'],
  ['aqueduct',   'Aqueduc',              80, 2, 'construction', null,    'Permet à la ville de dépasser 8 habitants.', '🚰'],
  ['colosseum',  'Amphithéâtre',         70, 3, 'construction', null,    'Rend 3 citoyens contents.', '🏟️'],
  ['cathedral',  'Cathédrale',          120, 3, 'monotheism', null,      'Rend 3 citoyens contents.', '⛪'],
  ['university', 'Université',          160, 3, 'university', 'library', '+50 % de science supplémentaires.', '🎓'],
  ['bank',       'Banque',              120, 2, 'banking',  'market',    '+30 % d’impôts et de luxe supplémentaires.', '🏦'],
  ['sewer',      'Égouts',              120, 2, 'sanitation','aqueduct', 'Permet à la ville de dépasser 16 habitants.', '🕳️'],
  ['factory',    'Usine',               200, 4, 'industrialization', null,'+50 % de production.', '🏭'],
  ['stock',      'Bourse',              160, 3, 'corporation','bank',    '+30 % d’impôts et de luxe supplémentaires.', '📈'],
  ['powerplant', 'Centrale électrique', 160, 4, 'refining', 'factory',   '+25 % de production supplémentaire.', '⚡'],
  ['researchlab','Laboratoire',         160, 3, 'computers','university','+50 % de science supplémentaires.', '🔬'],
  ['coastal',    'Fort côtier',          60, 1, 'metallurgy', null,      'Double la défense contre les navires.', '🏰'],
];
const BUILDINGS = BUILDINGS_RAW.map(([id, name, cost, upkeep, tech, req, desc, icon]) =>
  ({ id, name, cost, upkeep, tech, req, desc, icon, wonder: false }));

const WONDERS_RAW = [
  ['pyramids',   'Pyramides',              180, 'bronze',      '+25 % de production dans la ville.', '🔺'],
  ['gardens',    'Jardins suspendus',      180, 'pottery',     '+1 citoyen content dans chaque ville (+1 de plus ici).', '🌿'],
  ['colossus',   'Colosse',                160, 'bronze',      '+1 commerce sur chaque case d’océan de la ville.', '🗿'],
  ['lighthouse', 'Phare d’Alexandrie',     160, 'maps',        'Vos trirèmes ne craignent plus la haute mer et gagnent +1 mouvement ; vos navires sont vétérans.', '🗼'],
  ['greatwall',  'Grande Muraille',        220, 'construction','Effet de remparts dans toutes vos villes.', '🏯'],
  ['library_w',  'Grande Bibliothèque',    220, 'literacy',    'Vous recevez toute technologie connue de 2 autres civilisations.', '📜'],
  ['oracle',     'Temple d’Artémis',       200, 'mysticism',   'Double l’effet des temples dans toutes vos villes.', '🏺'],
  ['copernicus', 'Observatoire de Copernic',240,'astronomy',   '+100 % de science dans la ville.', '🔭'],
  ['marco',      'Route de la soie',       200, 'trade',       '+1 commerce sur chaque case travaillée produisant déjà du commerce, dans la ville.', '🐫'],
  ['suntzu',     'Académie de Sun Tzu',    240, 'feudalism',   'Toutes les nouvelles unités terrestres sont vétérantes.', '📯'],
  ['richard',    'Croisade du roi Richard',220, 'chivalry',    '+1 production sur chaque case travaillée de la ville.', '👑'],
  ['michelangelo','Chapelle Sixtine',      300, 'monotheism',  'Effet de cathédrale dans toutes vos villes.', '🎨'],
  ['magellan',   'Expédition de Magellan', 240, 'navigation',  '+2 mouvements pour tous vos navires.', '🧭'],
  ['leonardo',   'Atelier de Léonard',     400, 'invention',   'Améliore une unité obsolète chaque tour.', '⚙️'],
  ['shakespeare','Théâtre de Shakespeare', 300, 'sanitation',  'Aucun citoyen mécontent dans la ville.', '🎭'],
  ['newton',     'Collège d’Isaac Newton', 300, 'gravity',     '+100 % de science dans la ville.', '🍎'],
  ['smith',      'Compagnie d’Adam Smith', 300, 'economics',   'Paie l’entretien des bâtiments coûtant 1 or.', '💰'],
  ['darwin',     'Voyage de Darwin',       400, 'railroad',    'Accorde immédiatement deux découvertes.', '🐢'],
  ['eiffel',     'Tour Eiffel',            300, 'industrialization','+2 citoyens contents dans chaque ville.', '🗼'],
  ['hoover',     'Barrage Hoover',         500, 'electronics', 'Effet de centrale électrique dans toutes vos villes.', '🌊'],
  ['sputnik',    'Spoutnik',               600, 'rocketry',    'Dévoile toute la carte et supprime le brouillard de guerre ; les barbares ne surgissent plus chez vous.', '🛰️'],
];
const WONDERS = WONDERS_RAW.map(([id, name, cost, tech, desc, icon]) =>
  ({ id, name, cost, upkeep: 0, tech, req: null, desc, icon, wonder: true }));
// Vaisseau spatial : le Programme spatial (un par peuple) ouvre le chantier, puis un exemplaire de chaque composant.
// État dans civ.ship = { program, parts: [ids], launch: tour de lancement ou 0 }
const SHIP_FLIGHT = 10; // durée du vol, en tours
const SHIP_PART_COST = 200;
const SHIP_PARTS = [
  ['ship_hull',    'Coque',                 '🛸', 'La structure qui porte tout le vaisseau.'],
  ['ship_engine',  'Moteurs',               '🔥', 'La poussée nécessaire pour quitter la Terre.'],
  ['ship_tank',    'Réservoirs',            '🛢️', 'Le carburant du grand voyage.'],
  ['ship_shield',  'Bouclier thermique',    '🛡️', 'Protège l’équipage des frottements et des rayons.'],
  ['ship_solar',   'Panneaux solaires',     '🔆', 'L’énergie du bord, loin de toute centrale.'],
  ['ship_computer','Ordinateur de bord',    '🖥️', 'Calcule la trajectoire et pilote le vaisseau.'],
  ['ship_life',    'Support de vie',        '💨', 'Air, eau et température pour tout l’équipage.'],
  ['ship_garden',  'Serre',                 '🌱', 'De quoi se nourrir pendant la traversée.'],
  ['ship_habitat', 'Module d’habitation',   '🏠', 'Le foyer des futurs colons des étoiles.'],
  ['ship_lander',  'Module d’atterrissage', '🪂', 'Pour se poser en douceur sur un nouveau monde.'],
].map(([id, name, icon, desc]) => ({ id, name, cost: SHIP_PART_COST, upkeep: 0, tech: 'spaceflight', req: null, desc, icon, wonder: false, ship: true }));
const SHIP_PROGRAM = { id: 'apollo', name: 'Programme spatial', cost: 600, upkeep: 0, tech: 'spaceflight', req: null, icon: '🚀', wonder: false, ship: true,
  desc: `Ouvre le chantier du vaisseau spatial : ${SHIP_PARTS.length} composants à construire, puis ${SHIP_FLIGHT} tours de vol jusqu’à la victoire.` };
// Satellite : même effet que Spoutnik, un par peuple, une fois Spoutnik lancé par quelqu'un (civ.satellite)
const SATELLITE = { id: 'satellite', name: 'Satellite', cost: 600, upkeep: 0, tech: 'rocketry', req: null, icon: '📡', wonder: false, ship: true,
  desc: 'Votre propre satellite, après Spoutnik : dévoile toute la carte et supprime le brouillard de guerre.' };
// Durée de la partie (choix en début de partie ; « normale » pour les anciennes sauvegardes)
const GAME_LENGTHS = { normale: { name: 'Normale', turns: 400 }, longue: { name: 'Longue', turns: 450 } };
const BUILD_RES = { factory: 'coal', powerplant: 'oil' };
const BUILD = Object.fromEntries([...BUILDINGS, ...WONDERS, SATELLITE, SHIP_PROGRAM, ...SHIP_PARTS].map(b => [b.id, b]));
for (const [id, r] of Object.entries(BUILD_RES)) BUILD[id].res = r;

// ---------------------------------------------------------------------------
// Gouvernements
// ---------------------------------------------------------------------------
const GOVS = {
  anarchy:   { name: 'Anarchie',   tech: null,        maxRate: 0,  corruption: 0.6, freeUnits: 2, penalty: true,  tradeBonus: false, martial: 0, desc: 'Ni science ni impôts.' },
  despotism: { name: 'Despotisme', tech: null,        maxRate: 60, corruption: 0.35, freeUnits: 3, penalty: true,  tradeBonus: false, martial: 1, desc: '−1 sur les cases produisant plus de 2. Loi martiale.' },
  monarchy:  { name: 'Monarchie',  tech: 'monarchy',  maxRate: 70, corruption: 0.25, freeUnits: 3, penalty: false, tradeBonus: false, martial: 1, desc: 'Pas de pénalité de production. Loi martiale.' },
  republic:  { name: 'République', tech: 'republic',  maxRate: 80, corruption: 0.2, freeUnits: 0, penalty: false, tradeBonus: true,  martial: 0, desc: '+1 commerce sur les cases commerçantes. Unités payantes.' },
  // régime de guerre : armée et ouvriers bon marché, pas de lassitude de guerre, mais pas de bonus de commerce
  totalitarianism: { name: 'Totalitarisme', tech: 'conscription', maxRate: 70, corruption: 0.2, freeUnits: 3, freeWorkers: true, penalty: false, tradeBonus: false, martial: 1, desc: '3 unités gratuites par ville, ouvriers gratuits, aucune lassitude de guerre. Loi martiale. Pas de bonus de commerce.' },
  democracy: { name: 'Démocratie', tech: 'democracy', maxRate: 90, corruption: 0.05, freeUnits: 0, freeWorkerPool: 15, penalty: false, tradeBonus: true,  martial: 0, desc: '+1 commerce, corruption quasi nulle. 15 ouvriers gratuits pour tout l’empire ; autres unités payantes.' },
};

// ---------------------------------------------------------------------------
// Reconversion d'une ville : au lieu de construire, elle transforme la moitié
// de sa production (boucliers après entretien des unités) en or, culture ou science.
// Production : { kind: 'convert', id }
// ---------------------------------------------------------------------------
const CONVERSION_RATE = 0.5;
const CONVERSIONS = {
  gold:    { name: 'Profit',    tech: 'banking', icon: '💰', unit: '🪙', desc: '50 % de la production devient de l’or chaque tour.' },
  culture: { name: 'Culture',   tech: 'theatre', icon: '🎭', unit: '🎭', desc: '50 % de la production devient du divertissement : aucune révolte dans la ville.' },
  science: { name: 'Recherche', tech: 'physics', icon: '🔬', unit: '🔬', desc: '50 % de la production devient de la science chaque tour.' },
};

// ---------------------------------------------------------------------------
// Civilisations
// ---------------------------------------------------------------------------
const CIVS = [
  { id: 'gaul',    name: 'Gaulois',     adj: 'gauloise',    leader: 'Vercingétorix', color: '#2e6fd8', color2: '#bcd3ff',
    cities: ['Bibracte', 'Gergovie', 'Alésia', 'Lutèce', 'Avaricum', 'Burdigala', 'Massalia', 'Lugdunum', 'Cenabum', 'Durocortorum', 'Vesontio', 'Nemausus', 'Tolosa', 'Divodurum', 'Rotomagus', 'Condate'] },
  { id: 'rome',    name: 'Romains',     adj: 'romaine',     leader: 'Jules César',   color: '#d23a3a', color2: '#ffc4c4',
    cities: ['Rome', 'Capoue', 'Ravenne', 'Ostie', 'Neapolis', 'Mediolanum', 'Aquilée', 'Pompéi', 'Tarente', 'Brundisium', 'Verona', 'Arretium', 'Genua', 'Ancône', 'Syracuse', 'Cumes'] },
  { id: 'egypt',   name: 'Égyptiens',   adj: 'égyptienne',  leader: 'Hatchepsout',   color: '#e3b22b', color2: '#fff0b8',
    cities: ['Thèbes', 'Memphis', 'Héliopolis', 'Gizeh', 'Abydos', 'Assouan', 'Edfou', 'Saïs', 'Bubastis', 'Avaris', 'Tanis', 'Hermopolis', 'Kom Ombo', 'Dendérah', 'Amarna', 'Péluse'] },
  { id: 'china',   name: 'Chinois',     adj: 'chinoise',    leader: 'Qin Shi Huang', color: '#24a05a', color2: '#bff0d2',
    cities: ['Xianyang', 'Luoyang', 'Chang’an', 'Nankin', 'Pékin', 'Kaifeng', 'Hangzhou', 'Canton', 'Chengdu', 'Wuhan', 'Suzhou', 'Datong', 'Anyang', 'Qufu', 'Jinan', 'Xiamen'] },
  { id: 'aztec',   name: 'Aztèques',    adj: 'aztèque',     leader: 'Moctezuma',     color: '#14a8b8', color2: '#c0f3f8',
    cities: ['Tenochtitlan', 'Texcoco', 'Tlacopan', 'Teotihuacan', 'Tlatelolco', 'Xochimilco', 'Cholula', 'Tula', 'Coyoacán', 'Chalco', 'Tlaxcala', 'Culhuacán', 'Azcapotzalco', 'Malinalco', 'Tepexpan', 'Mixquic'] },
  { id: 'viking',  name: 'Vikings',     adj: 'viking',      leader: 'Ragnar',        color: '#8a8f98', color2: '#e6e9ef',
    cities: ['Trondheim', 'Kaupang', 'Birka', 'Hedeby', 'Uppsala', 'Ribe', 'Roskilde', 'Sigtuna', 'Jórvík', 'Dublin', 'Bergen', 'Hladir', 'Lund', 'Gotland', 'Reykjavik', 'Visby'] },
  { id: 'persia',  name: 'Perses',      adj: 'perse',       leader: 'Cyrus',         color: '#9b4ad6', color2: '#e6ccff',
    cities: ['Persépolis', 'Pasargades', 'Suse', 'Ecbatane', 'Bactres', 'Tarse', 'Gordion', 'Sardes', 'Babylone', 'Ninive', 'Herat', 'Merv', 'Ispahan', 'Chiraz', 'Tabriz', 'Rhagès'] },
  { id: 'mongol',  name: 'Mongols',     adj: 'mongole',     leader: 'Gengis Khan',   color: '#e2701e', color2: '#ffd8b8',
    cities: ['Karakorum', 'Khanbaliq', 'Sarai', 'Almaliq', 'Beshbalik', 'Kharkhorin', 'Avarga', 'Choibalsan', 'Hovd', 'Uliastai', 'Tsetserleg', 'Darkhan', 'Erdenet', 'Baruun', 'Zuunmod', 'Mörön'] },
];
const BARBARIAN = { id: 'barb', name: 'Barbares', adj: 'barbare', leader: 'Chef de guerre', color: '#3a2a22', color2: '#c9a68a', cities: [] };

// Agressivité des barbares (choisie en début de partie) :
// start/every = premier tour et intervalle des invasions (0 = jamais), extra = guerriers en plus par invasion,
// odds = chance de victoire minimale pour attaquer une unité voisine, siege = idem pour attaquer leur cible,
// range = distance de recherche d'une ville à attaquer, passive = ne font que se défendre.
const BARB_FRONTIER = 6; // les barbares n'apparaissent que là où une seule ville est à moins de 6 cases
const BARB_LEVELS = [
  { name: 'Inexistants',    start: 0,  every: 0,  extra: 0, odds: 1,    siege: 1,    range: 0,  passive: true },
  { name: 'Peu agressifs',  start: 50, every: 24, extra: 0, odds: 1,    siege: 1,    range: 0,  passive: true },
  { name: 'Normaux',        start: 40, every: 18, extra: 0, odds: 0.3,  siege: 0.25, range: 10, passive: false },
  { name: 'Agressifs',      start: 30, every: 13, extra: 1, odds: 0.22, siege: 0.18, range: 13, passive: false },
  { name: 'Très agressifs', start: 20, every: 9,  extra: 2, odds: 0.15, siege: 0.1,  range: 16, passive: false },
];

const DIFFICULTY = [
  { name: 'Chef',        content: 6, aiBonus: 0.75, aiScience: 0.8 },
  { name: 'Seigneur',    content: 5, aiBonus: 0.9,  aiScience: 0.9  },
  { name: 'Prince',      content: 4, aiBonus: 1.0,  aiScience: 1.0  },
  { name: 'Roi',         content: 4, aiBonus: 1.15, aiScience: 1.1  },
  { name: 'Empereur',    content: 3, aiBonus: 1.35, aiScience: 1.25  },
];
