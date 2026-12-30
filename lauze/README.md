# LAUZE & MOUSSE - version hors-ligne

Mise en ligne (une seule fois)
1. Déposer tout le contenu de ce dossier sur un hébergement HTTPS statique (GitHub Pages, Netlify, serveur du groupe...).
   Le HTTPS est obligatoire : sans lui, iOS refuse la mise en cache.
2. Sur l'iPhone, ouvrir l'adresse dans Safari et attendre l'écran titre.
3. Partager > Sur l'écran d'accueil.
4. Ouvrir une fois depuis l'icône avec du réseau, puis tester en mode avion.

Mise à jour : remplacer les fichiers et changer V dans sw.js (lauze-2 -> lauze-3), sinon l'iPhone garde l'ancienne version.
Équilibrage : tout est dans js/data.js. Aucune donnée n'est envoyée : la sauvegarde reste sur l'appareil.
