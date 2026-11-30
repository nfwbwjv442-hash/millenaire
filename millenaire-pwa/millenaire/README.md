# Millénaire

Jeu de stratégie 4X au tour par tour, en vue isométrique, conçu pour iPhone (PWA). Aucune dépendance, aucun fichier externe : graphismes et sons sont générés par le code.

## Contenu

- Carte procédurale cylindrique (continents, pangée ou archipels), rivières, ressources spéciales, ruines.
- 8 civilisations jouables, 1 à 7 rivaux IA, barbares.
- 59 technologies sur 7 ères, 29 unités terrestres et navales, 20 bâtiments, 21 merveilles.
- Villes : croix de 21 cases, répartition manuelle des travailleurs, artistes, bonheur et désordre civil, famine, aqueduc et égouts, achat de la production.
- 5 gouvernements avec révolution et anarchie ; impôts, luxe et science réglables.
- Combat par manches avec points de vie, puissance de feu, terrain, fortification, remparts et vétérans.
- Diplomatie : paix ou guerre, ultimatums, échanges de savoirs, cadeaux.
- Victoire par conquête, par le Programme spatial ou au score au tour 400.
- Sauvegarde automatique à chaque tour, sauvegarde manuelle, jeu hors ligne.

## Installer sur iPhone

La PWA doit être servie en HTTPS. Le plus simple :

1. Publier le dossier `millenaire/` sur un hébergement statique (GitHub Pages, Netlify Drop, Cloudflare Pages…).
2. Ouvrir l’adresse dans Safari sur l’iPhone.
3. Partager → « Sur l’écran d’accueil ».

Le jeu se lance alors en plein écran et fonctionne hors ligne.

## Tester en local

```sh
cd millenaire
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Structure

| Fichier | Rôle |
| --- | --- |
| `js/data.js` | Règles : terrains, technologies, unités, bâtiments, gouvernements, civilisations |
| `js/map.js` | Géométrie isométrique et génération de la carte |
| `js/game.js` | Moteur : villes, combat, science, tours, sauvegarde |
| `js/ai.js` | Recherche de chemin, automatisations, IA et diplomatie |
| `js/render.js` | Rendu canvas : tuiles, villes, unités, effets, minicarte |
| `js/ui.js` | Interface tactile : HUD, écran de ville, conseillers, menus |
| `js/audio.js` | Effets sonores et musique synthétisés |
| `sw.js`, `manifest.webmanifest` | Mode hors ligne et installation |

Pour publier une mise à jour, changez `CACHE` dans `sw.js` (`millenaire-v2`, …) afin que les iPhones récupèrent la nouvelle version.
