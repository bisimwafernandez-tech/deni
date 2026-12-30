/* Icônes vectorielles (SVG) : style "trait fin", une seule couleur héritée du texte (currentColor).
   Avantage par rapport aux emojis : même rendu sur tous les téléphones, suit le mode sombre,
   et donne un aspect sobre et professionnel. Aucune image à charger, tout est dans ce fichier. */
(function () {
  'use strict';
  const FORMES = {
    accueil: '<path d="M3.5 11 12 3.8l8.5 7.2"/><path d="M5.5 9.8V20h4.5v-5.5h4V20h4.5V9.8"/>',
    dettes: '<path d="M6.5 3h8l4 4v14h-12z"/><path d="M14.5 3v4h4"/><path d="M9.5 12.5h6M9.5 16.5h4"/>',
    personnes: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.2" cy="9" r="2.4"/><path d="M17.5 14.3c2 .4 3.5 2.2 3.5 4.7"/>',
    calcul: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><rect x="8" y="6" width="8" height="3.5" rx=".8"/><path d="M8.5 13.2h.01M12 13.2h.01M15.5 13.2h.01M8.5 16.8h.01M12 16.8h.01M15.5 16.8h.01"/>',
    plus: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    fermer: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    ajouter: '<path d="M12 5v14M5 12h14"/>',
    ventes: '<path d="M6 8.5h12l-1 11.5H7z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
    stock: '<path d="M3.5 8 12 4l8.5 4v8L12 20l-8.5-4z"/><path d="M3.5 8 12 12l8.5-4"/><path d="M12 12v8"/>',
    relance: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5h4"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.2 9.5"/>',
    chercher: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    depense: '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="M3.5 10h17"/><path d="M7 14.5h3"/>'
  };
  /* Icones.svg('accueil') renvoie le code HTML de l'icône ; la taille se règle en CSS (.svg). */
  const Icones = {
    svg(nom) {
      const f = FORMES[nom];
      if (!f) return '';
      return '<svg class="svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + f + '</svg>';
    },
    noms: Object.keys(FORMES)
  };
  window.Icones = Icones;
})();
