/* Sauvegarde sur le téléphone (localStorage). Si le stockage est refusé, l'application
   continue de marcher en mémoire et prévient l'utilisateur. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Stockage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CLE = 'carnet-dettes-v1';
  let enMemoire = null;
  let disponible = true;

  function charger() {
    try {
      const brut = localStorage.getItem(CLE);
      return brut ? JSON.parse(brut) : null;
    } catch (e) {
      disponible = false;
      return enMemoire;
    }
  }
  function sauver(etat) {
    enMemoire = etat;
    try { localStorage.setItem(CLE, JSON.stringify(etat)); return true; }
    catch (e) { disponible = false; return false; }
  }
  return { charger, sauver, estDisponible: () => disponible };
});
