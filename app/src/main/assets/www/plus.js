/* Écrans « Calcul » et « Plus » (abonnement, sauvegarde, code PIN). Dépend de app.js. */
(function () {
  'use strict';
  const App = window.App, L = window.Logic, Lic = window.Licence, C = window.CONFIG, Calc = window.Calc;
  const h = App.h;

  // ---------- Calculatrice ----------
  const TOUCHES = ['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', ',', '%', '+'];

  /* Construit une calculatrice dans "zone". surUtiliser(valeur) est appelée par le bouton d'usage. */
  App.monterCalcul = function (zone, surUtiliser, libelleUsage) {
    let expr = '';
    zone.innerHTML = '<div class="calc-ecran"><div class="expr" aria-live="polite"></div><div class="res"></div></div>' +
      '<div class="calc-grille">' + TOUCHES.map(t => '<button type="button" data-k="' + t + '"' + (/[÷×\-+%]/.test(t) ? ' class="op"' : '') + (t === '⌫' ? ' aria-label="Effacer le dernier caractère"' : '') + '>' + t + '</button>').join('') + '</div>' +
      '<div class="rangee"><button type="button" class="btn second" data-k="=">=</button><button type="button" class="btn" data-k="usage" disabled>' + h(libelleUsage || 'Utiliser') + '</button></div>';
    const ecranExpr = zone.querySelector('.expr'), ecranRes = zone.querySelector('.res'), usage = zone.querySelector('[data-k="usage"]');

    function resultat() {
      if (!expr) return null;
      try { return Math.round(Calc.calculer(expr) * 100) / 100; } catch (e) { return null; }
    }
    function maj() {
      ecranExpr.textContent = expr || '0';
      const r = resultat();
      ecranRes.textContent = r === null ? '' : String(r).replace('.', ',');
      usage.disabled = r === null || r <= 0;
    }
    zone.addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'C') expr = '';
      else if (k === '⌫') expr = expr.slice(0, -1);
      else if (k === '=') { const r = resultat(); if (r !== null) expr = String(r); }
      else if (k === 'usage') { const r = resultat(); if (r !== null && r > 0) surUtiliser(r); return; }
      else if (expr.length < 60) expr += k;
      maj();
    });
    maj();
  };

  App.vues.calcul = function (el) {
    el.innerHTML = '<div id="calc-page"></div><p class="doux">Astuce : « Utiliser comme montant » ouvre une nouvelle dette avec ce montant.</p>';
    App.monterCalcul(el.querySelector('#calc-page'), valeur => {
      App.actions['nouvelle-dette']({ dataset: {} }); // ouvre le formulaire (ou le message d'abonnement)
      const champ = document.querySelector('#modal-racine input[name="montant"]');
      if (champ) champ.value = String(valeur).replace('.', ',');
    }, 'Utiliser comme montant');
  };

  // ---------- Partage / copie ----------
  function partager(texte, titre) {
    if (window.AndroidBridge && window.AndroidBridge.partager) { window.AndroidBridge.partager(titre, texte); return true; }
    if (navigator.share) { navigator.share({ title: titre, text: texte }).catch(() => { }); return true; }
    return false;
  }

  App.partager = partager;

  function fenetreExport(titre, texte) {
    const f = App.ouvrirModal('<h3>' + h(titre) + '</h3><p class="doux">Garde ce texte dans un endroit sûr (WhatsApp à toi-même, e-mail…). Il contient tes dettes.</p>' +
      '<textarea readonly rows="8" id="zone-export">' + h(texte) + '</textarea><div class="rangee"><button class="btn" data-x="partager">Partager</button><button class="btn second" data-x="copier">Copier</button><button class="btn second" data-act="fermer">Fermer</button></div><div class="doux" id="retour-export"></div>');
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      const zone = f.querySelector('#zone-export'), retour = f.querySelector('#retour-export');
      if (b.dataset.x === 'partager') { if (!partager(texte, titre)) retour.textContent = 'Partage indisponible ici : utilise « Copier ».'; }
      else { zone.select(); retour.textContent = document.execCommand && document.execCommand('copy') ? 'Copié.' : 'Sélectionne le texte et copie-le à la main.'; }
    });
  }

  App.fenetreExport = fenetreExport;

  function fenetreImport() {
    const f = App.ouvrirModal('<h3>Importer une sauvegarde</h3><p class="doux">Colle ici le texte d\'une sauvegarde (JSON). <strong>Cela remplace les dettes actuelles.</strong></p><form><textarea name="texte" rows="8" required></textarea><div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Importer</button></div></form>');
    f.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.target;
      let donnees;
      let com;
      try { donnees = L.importerJson(form.elements.texte.value); com = window.Commerce.importerCommerce(form.elements.texte.value); } catch (err) { return App.montrerErreur(form, err.message); }
      if (!(await App.confirmer('Remplacer tes données actuelles (' + App.etat().operations.length + ' dette(s), ' + App.etat().produits.length + ' produit(s), ' + App.etat().ventes.length + ' vente(s)) par la sauvegarde (' + donnees.operations.length + ' dette(s), ' + com.produits.length + ' produit(s), ' + com.ventes.length + ' vente(s)) ?', 'Remplacer'))) return;
      const nouveau = App.etat();
      nouveau.clients = donnees.clients; nouveau.operations = donnees.operations;
      nouveau.produits = com.produits; nouveau.ventes = com.ventes; nouveau.depenses = com.depenses;
      window.Commerce.migrer(nouveau);
      App.remplacerEtat(nouveau); App.fermerModal(); App.render();
    });
  }

  // ---------- Écran « Plus » ----------
  App.vues.plus = function (el) {
    const etat = App.etat(), r = etat.reglages, s = App.statutLic();
    const chiffres = C.CONTACT_PAIEMENT.replace(/\D/g, '');
    const contactReel = /[1-9]/.test(chiffres);
    const etatTxt = s.etat === 'expire' ? '<strong class="retard">Terminé</strong> : consultation seule' :
      s.etat === 'essai' ? '<strong>Essai gratuit</strong> : ' + s.joursRestants + ' jour(s) restant(s)' : '<strong class="creance">Actif</strong> : ' + s.joursRestants + ' jour(s) restant(s)';
    const gratuit = s.etat === 'gratuit';
    const carteAvis = '<div class="carte"><h2>Version de test</h2><p class="doux">Deni est gratuit pendant la phase de test. Dis-nous ce qui te sert, ce qui te manque et ce qui te bloque : ton avis décide des prochaines fonctions.</p>' +
      (contactReel ? '<button class="btn second" style="width:100%" id="btn-avis">Donner mon avis (WhatsApp)</button>' : '') + '</div>';
    el.innerHTML = (gratuit ? carteAvis : '') + (gratuit ? '' :
      '<div class="carte"><h2>Abonnement</h2><p>' + etatTxt + '</p>' +
      '<p class="doux">Prix : ' + C.PRIX_USD + ' $ par mois. Pour payer : envoie ' + C.PRIX_USD + ' $ au ' + h(C.CONTACT_PAIEMENT) + ' (M-Pesa, Airtel Money ou Orange Money), puis envoie-moi l\'identifiant de ce téléphone. Je te réponds avec un code.</p>' +
      '<div class="doux">Identifiant de ce téléphone</div><div class="id-appareil">' + h(r.idAppareil) + '</div>' +
      (contactReel ? '<div class="rangee"><button class="btn second" id="btn-envoyer-id">Envoyer mon identifiant (WhatsApp)</button></div>' : '') +
      '<form id="form-code"><label>Code d\'activation</label><input name="code" autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" maxlength="14" required><div class="erreur" hidden></div><button class="btn" style="width:100%;margin-top:10px">Activer 30 jours</button></form></div>') +
      '<div class="carte"><h2>Sauvegarde</h2><p class="doux">Tes dettes sont enregistrées sur ce téléphone seulement. Si tu perds le téléphone ou désinstalles l\'application, elles disparaissent : exporte-les de temps en temps.</p>' +
      '<div class="rangee"><button class="btn second" id="btn-json">Exporter (JSON)</button><button class="btn second" id="btn-csv">Exporter (tableau)</button></div><button class="btn second" style="width:100%" id="btn-import">Importer une sauvegarde</button></div>' +
      '<div class="carte"><h2>Sécurité</h2><p class="doux">Un code PIN protège l\'ouverture de l\'application (il cache tes dettes aux curieux ; ce n\'est pas un coffre-fort).</p>' +
      (r.pinHash ? '<button class="btn danger" id="btn-pin-off">Retirer le code PIN</button>' : '<form id="form-pin"><label>Nouveau PIN (4 à 8 chiffres)</label><input name="pin" type="password" inputmode="numeric" pattern="\\d{4,8}" maxlength="8" required><div class="erreur" hidden></div><button class="btn" style="width:100%;margin-top:10px">Activer le PIN</button></form>') + '</div>' +
      '<div class="carte"><h2>À propos</h2><p class="doux">' + h(C.NOM_APP) + ' fonctionne sans internet. Tes données ne quittent pas ton téléphone, sauf quand tu choisis de les partager. Les montants en dollars et en francs sont comptés séparément (aucune conversion).</p></div>';

    const envoyer = el.querySelector('#btn-envoyer-id');
    if (envoyer) envoyer.addEventListener('click', () => { window.location.href = 'https://wa.me/' + chiffres + '?text=' + encodeURIComponent('Bonjour, voici l\'identifiant de mon téléphone pour l\'abonnement : ' + r.idAppareil); });

    const avis = el.querySelector('#btn-avis');
    if (avis) avis.addEventListener('click', () => { window.location.href = 'https://wa.me/' + chiffres + '?text=' + encodeURIComponent('Bonjour, voici mon avis sur Deni : '); });

    const formCode = el.querySelector('#form-code');
    if (formCode) formCode.addEventListener('submit', e => {
      e.preventDefault();
      const form = e.target;
      const err = App.transaction(() => Lic.activer(App.etat().reglages, C.SECRET_LICENCE, r.idAppareil, form.elements.code.value, Date.now()));
      if (err) return App.montrerErreur(form, err);
      App.render();
      App.ouvrirModal('<h3>Merci !</h3><p>Ton abonnement est activé pour 30 jours de plus.</p><button class="btn" data-act="fermer">OK</button>');
    });
    el.querySelector('#btn-json').addEventListener('click', () => fenetreExport('Sauvegarde Deni', L.exporterJson(App.etat())));
    el.querySelector('#btn-csv').addEventListener('click', () => fenetreExport('Dettes (tableau CSV)', L.exporterCsv(App.etat())));
    el.querySelector('#btn-import').addEventListener('click', () => { if (App.ecritureOK()) fenetreImport(); });

    const formPin = el.querySelector('#form-pin');
    if (formPin) formPin.addEventListener('submit', e => {
      e.preventDefault();
      const pin = formPin.elements.pin.value;
      if (!/^\d{4,8}$/.test(pin)) return App.montrerErreur(formPin, 'Le PIN doit avoir 4 à 8 chiffres.');
      App.etat().reglages.pinHash = App.hashPin(pin); App.sauver(); App.render();
    });
    const off = el.querySelector('#btn-pin-off');
    if (off) off.addEventListener('click', async () => {
      if (await App.confirmer('Retirer le code PIN ?', 'Retirer')) { App.etat().reglages.pinHash = ''; App.sauver(); App.render(); }
    });
  };
})();
