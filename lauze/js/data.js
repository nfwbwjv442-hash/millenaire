'use strict';
/* Lauze & Mousse — données du jeu. Tout l'équilibrage se règle ici.
   Unités : hp vie, atk dégâts, arm armure, rng portée (cases), cd secondes entre deux coups,
   spd cases/seconde, c cuivre, w bois, pop place occupée, t secondes de formation, sight vision. */
const TPS = 20;           // pas de simulation par seconde
const TILE = 32;          // taille d'une case en pixels monde
const LOAD = 8;           // charge d'un ouvrier

const U = {
  worker: { hp: 40, atk: 4, arm: 0, rng: 1.1, cd: 1.2, spd: 2.3, c: 50, w: 0, pop: 1, t: 11, sight: 5 },
  spear: { hp: 78, atk: 10, arm: 2, rng: 1.15, cd: 1.1, spd: 2.2, c: 65, w: 10, pop: 1, t: 14, sight: 6, vs: { rider: 1.7 } },
  bow: { hp: 48, atk: 8, arm: 0, rng: 5, cd: 1.3, spd: 2.3, c: 50, w: 40, pop: 1, t: 16, sight: 7, req: 'mill', vs: { spear: 1.15 } },
  rider: { hp: 125, atk: 14, arm: 2, rng: 1.25, cd: 1, spd: 3.6, c: 120, w: 20, pop: 2, t: 22, sight: 7, req: 'forge', vs: { bow: 1.5, siege: 2, worker: 1.2 } },
  siege: { hp: 95, atk: 42, arm: 1, rng: 8, min: 2.5, cd: 4, spd: 1.4, c: 150, w: 120, pop: 3, t: 30, sight: 7, splash: 1.1, bld: 2.2 },
  healer: { hp: 45, atk: 0, arm: 0, rng: 4, cd: 1, spd: 2.3, c: 80, w: 30, pop: 1, t: 18, sight: 6, heal: 6 },
};
const B = {
  hq: { hp: 1300, s: 3, c: 400, w: 300, t: 70, sight: 8, cap: 8, arm: 3, make: ['worker'] },
  house: { hp: 380, s: 2, c: 40, w: 60, t: 16, sight: 4, cap: 6, arm: 1 },
  camp: { hp: 750, s: 3, c: 120, w: 100, t: 28, sight: 5, arm: 2, make: ['spear', 'bow', 'rider'] },
  mill: { hp: 500, s: 2, c: 50, w: 80, t: 18, sight: 5, arm: 1, ups: ['rng'] },
  forge: { hp: 600, s: 2, c: 140, w: 110, t: 28, sight: 5, arm: 2, req: 'camp', ups: ['atk', 'arm'] },
  yard: { hp: 650, s: 3, c: 170, w: 160, t: 34, sight: 5, arm: 2, req: 'forge', make: ['siege', 'healer'] },
  tower: { hp: 420, s: 1, c: 80, w: 70, t: 20, sight: 9, arm: 3, atk: 11, rng: 6.5, cd: 1.1, req: 'camp' },
};
const BUILD_ORDER = ['house', 'camp', 'mill', 'forge', 'yard', 'tower', 'hq'];
const UP = {
  atk: { max: 2, c: [130, 240], w: [60, 140], t: 35, n: 'Lames', d: '+2 dégâts au corps à corps et à distance' },
  arm: { max: 2, c: [110, 220], w: [80, 160], t: 35, n: 'Cuirasses', d: '+1 armure' },
  rng: { max: 1, c: [120], w: [120], t: 30, n: 'Longue portée', d: '+1 case de portée pour les tireurs' },
};
const FAC = {
  lauze: {
    n: 'Les Ardoisiers', d: 'Maçons des crêtes. Troupes mieux protégées, bâtiments solides.',
    u: { worker: 'Compagnon', spear: 'Piquier', bow: 'Arbalétrière', rider: 'Monte-bouquetin', siege: 'Mangonneau', healer: 'Herboriste' },
    b: { hq: 'Maison commune', house: 'Grange', camp: "Salle d'armes", mill: 'Scierie', forge: 'Forge', yard: 'Atelier', tower: 'Tour de guet' },
  },
  mousse: {
    n: 'Les Sylves', d: 'Peuple des sous-bois. Plus rapides, et leurs blessures se referment hors combat.',
    u: { worker: 'Glaneur', spear: 'Épineux', bow: 'Souffle-spores', rider: 'Monte-lièvre', siege: 'Vieille Souche', healer: 'Luciole' },
    b: { hq: 'Souche-mère', house: 'Champignonnière', camp: "Cercle d'épines", mill: 'Rongerie', forge: 'Sèverie', yard: 'Couveuse', tower: 'Sentinelle' },
  },
};
const ROLE = {
  worker: 'Récolte, bâtit, répare', spear: 'Mêlée, fort contre les montures', bow: 'Tir, fragile de près',
  rider: 'Rapide, fort contre les tireurs', siege: 'Démolit les bâtiments, aveugle de près', healer: 'Soigne les troupes proches',
  hq: 'Forme les ouvriers, reçoit tout', house: '+6 places de population', camp: 'Forme les combattants', mill: 'Reçoit le bois, débloque les tireurs',
  forge: 'Améliorations, débloque les montures', yard: 'Engins et soigneurs', tower: 'Tire sur ce qui approche',
};
const COLORS = [
  { n: 'azur', a: '#2f86d6', d: '#1b5796', l: '#7fc0f5' },
  { n: 'garance', a: '#d8463a', d: '#93261f', l: '#f58e7c' },
  { n: 'prune', a: '#a052c4', d: '#672c86', l: '#d598ee' },
];
const LEVELS = [
  { n: 'Tranquille', wk: 7, first: 330, size: 5, grow: 2, inc: 0.75, max: 16 },
  { n: 'Équilibré', wk: 11, first: 250, size: 7, grow: 3, inc: 1, max: 30 },
  { n: 'Rude', wk: 15, first: 200, size: 9, grow: 4, inc: 1.3, max: 46 },
];
const MISSIONS = [
  {
    n: 'Premier feu', size: 48, seed: 1201, foes: [{ mode: 'rovers' }],
    brief: "L'hiver a fermé le col. Il te reste quatre compagnons et une maison commune au fond de la combe. Rebâtis de quoi tenir : le reste de la vallée n'est plus aussi vide qu'avant.",
    goals: [{ k: 'have', ty: 'house', n: 2 }, { k: 'have', ty: 'camp', n: 1 }, { k: 'have', ty: 'spear', n: 5 }],
  },
  {
    n: 'Le bois qui marche', size: 48, seed: 77, foes: [{ mode: 'camp' }],
    brief: "Les bûcherons parlent d'arbres qui changent de place la nuit. Un poste sylve garde l'autre versant. Monte une vraie troupe, puis fais-le tomber. La scierie te donnera des arbalétrières.",
    goals: [{ k: 'destroy' }],
  },
  {
    n: 'Tenir la nuit', size: 48, seed: 409, foes: [{ mode: 'waves' }],
    brief: 'Les feux de signal sont allumés, les renforts arrivent à l’aube. Dix minutes à tenir, vague après vague. Les tours tirent seules et tes compagnons savent les réparer.',
    goals: [{ k: 'survive', s: 600 }],
  },
  {
    n: 'Deux versants', size: 64, seed: 2024, foes: [{ mode: 'full', lvl: 1 }],
    brief: 'Plus de poste isolé : en face, une Souche-mère entière, avec ses récoltes, ses forges et ses ambitions. Elle grandit au même rythme que toi.',
    goals: [{ k: 'destroy' }],
  },
  {
    n: 'La vallée entière', size: 64, seed: 5150, foes: [{ mode: 'full', lvl: 1 }, { mode: 'full', lvl: 0 }], start: { c: 500, w: 400 },
    brief: 'Deux colonies sylves se sont entendues contre toi. Ne les laisse pas grossir ensemble : choisis laquelle tombe la première.',
    goals: [{ k: 'destroy' }],
  },
];
