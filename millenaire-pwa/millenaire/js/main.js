'use strict';
// Démarrage + service worker (mode hors ligne / PWA)
window.addEventListener('DOMContentLoaded', () => {
  UI.init();
  // sauvegarde quand l'app passe en arrière-plan (iOS ferme souvent les PWA sans prévenir)
  document.addEventListener('visibilitychange', () => { if (document.hidden && G && !UI.busy) saveGame('auto'); });
  window.addEventListener('pagehide', () => { if (G && !UI.busy) saveGame('auto'); });
});
try {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} });
  }
} catch (e) { /* environnement sans service worker */ }
