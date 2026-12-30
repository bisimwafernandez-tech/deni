/* Interface : écrans Accueil, Dettes, Personnes + formulaires.
   Les écrans Calcul et Plus sont dans plus.js. Tout texte saisi par l'utilisateur passe par h()
   avant d'être affiché, pour qu'un nom comme <b>x</b> ne puisse jamais casser la page. */
(function () {
  'use strict';
  const L = window.Logic, Lic = window.Licence, C = window.CONFIG;
  const App = window.App = { vues: {}, actions: {} };
  let etat = null;
  let vue = 'accueil';
  let filtre = 'actives', recherche = '';

  const I = window.Icones.svg;
  const MENU = [['accueil', 'accueil', 'Accueil'], ['dettes', 'dettes', 'Dettes'], ['ventes', 'ventes', 'Ventes'], ['stock', 'stock', 'Stock'], ['calcul', 'calcul', 'Calcul'], ['plus', 'plus', 'Plus']];
  // Écrans qui ne sont pas dans le menu : ils s'ouvrent depuis un autre onglet (qui reste allumé).
  const SOUS_ECRANS = { personnes: ['Personnes', 'dettes'] };

  // ---------- Petits outils ----------
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fm = (c, d) => L.formaterMontant(c, d);
  // Avatar rond : initiales du nom + une couleur stable (toujours la même pour le même nom).
  const initiales = nom => { const m = String(nom || '').trim().split(/\s+/).filter(Boolean); const car = s => Array.from(s)[0]; return ((m[0] ? car(m[0]) : '?') + (m.length > 1 ? car(m[m.length - 1]) : '')).toUpperCase(); };
  const teinte = nom => { let n = 0; for (const c of String(nom || '')) n = (n * 31 + c.codePointAt(0)) % 6; return n; };
  const avatar = (nom, extra) => '<span class="avatar t' + teinte(nom) + (extra ? ' ' + extra : '') + '" aria-hidden="true">' + h(initiales(nom)) + '</span>';
  const nomClient = id => { const c = etat.clients.find(x => x.id === id); return c ? c.nom : '(supprimé)'; };
  function aujourdhui() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  const sauver = () => { if (!Stockage.sauver(etat)) console.warn('Sauvegarde impossible'); };
  // Phase de test : quand ABONNEMENT_ACTIF vaut false, personne n'est limité dans le temps.
  const statutLic = () => C.ABONNEMENT_ACTIF === false
    ? { etat: 'gratuit', joursRestants: 0, peutEcrire: true }
    : Lic.statut(etat.reglages, Date.now());

  /* Fait une modification "tout ou rien" : en cas d'erreur, on revient à l'état d'avant. */
  function transaction(fn) {
    const avant = JSON.stringify(etat);
    try { fn(); sauver(); return null; }
    catch (e) { etat = JSON.parse(avant); return e.message; }
  }

  // ---------- Fenêtres ----------
  function ouvrirModal(html) {
    const racine = document.getElementById('modal-racine');
    racine.innerHTML = '<div class="fond-modal" data-act="fond"><div class="feuille" role="dialog" aria-modal="true">' + html + '</div></div>';
    return racine.querySelector('.feuille');
  }
  const fermerModal = () => { document.getElementById('modal-racine').innerHTML = ''; };

  function confirmer(message, libelle) {
    return new Promise(resolve => {
      const div = document.createElement('div');
      div.className = 'fond-modal'; div.style.zIndex = 30;
      div.innerHTML = '<div class="feuille"><p>' + h(message) + '</p><div class="rangee"><button class="btn second" data-r="0">Annuler</button><button class="btn danger" data-r="1">' + h(libelle || 'Confirmer') + '</button></div></div>';
      div.addEventListener('click', e => {
        const b = e.target.closest('[data-r]');
        if (b || e.target === div) { div.remove(); resolve(!!b && b.dataset.r === '1'); }
      });
      document.body.appendChild(div);
    });
  }

  const montrerErreur = (form, msg) => { const e = form.querySelector('.erreur'); e.textContent = msg; e.hidden = false; e.scrollIntoView({ block: 'nearest' }); };

  function ecritureOK() {
    if (statutLic().peutEcrire) return true;
    ouvrirModal('<h3>Abonnement terminé</h3><p>Tu peux toujours consulter et sauvegarder tes dettes. Pour en ajouter ou modifier, active ton abonnement (' + C.PRIX_USD + ' $ par mois).</p><div class="rangee"><button class="btn second" data-act="fermer">Plus tard</button><button class="btn" data-act="vers-abonnement">S\'abonner</button></div>');
    return false;
  }

  // ---------- Écran principal ----------
  function render() {
    const sous = SOUS_ECRANS[vue], actif = sous ? sous[1] : vue;
    document.getElementById('menu').innerHTML = MENU.map(([id, ico, nom]) =>
      '<button data-act="vue" data-id="' + id + '"' + (actif === id ? ' aria-current="page"' : '') + '><span class="ico" aria-hidden="true">' + I(ico) + '</span>' + nom + '</button>').join('');
    const m = MENU.find(x => x[0] === vue);
    document.getElementById('titre').textContent = vue === 'accueil' ? C.NOM_APP : (m ? m[2] : (sous ? sous[0] : C.NOM_APP));
    document.querySelector('header').className = vue === 'accueil' ? 'accueil' : '';
    document.getElementById('actions-haut').innerHTML = boutonsHaut();
    majBandeau();
    const el = document.getElementById('contenu');
    el.innerHTML = '';
    (App.vues[vue] || (() => { }))(el);
    el.scrollTop = 0;
  }

  // Boutons ronds de la barre du haut : chercher et ajouter (l'ajout dépend de l'écran ouvert).
  const AJOUT_RAPIDE = { accueil: 'nouvelle-dette', dettes: 'nouvelle-dette', personnes: 'nouvelle-personne', ventes: 'nouvelle-vente', stock: 'nouveau-produit' };
  function boutonsHaut() {
    const rond = (act, nom, ico) => '<button class="rond" data-act="' + act + '" aria-label="' + nom + '">' + I(ico) + '</button>';
    return (vue === 'accueil' || vue === 'dettes' ? rond('chercher', 'Rechercher', 'chercher') : '') + (AJOUT_RAPIDE[vue] ? rond('ajout-rapide', 'Ajouter', 'ajouter') : '');
  }

  function majBandeau() {
    const b = document.getElementById('bandeau');
    const s = statutLic();
    b.className = '';
    if (s.etat === 'gratuit') { b.hidden = true; return; }
    if (s.etat === 'expire') {
      b.className = 'alerte'; b.hidden = false;
      b.innerHTML = 'Abonnement terminé : consultation seule. <button class="btn petit" data-act="vers-abonnement">S\'abonner</button>';
    } else if (s.etat === 'essai' || s.joursRestants <= 7) {
      b.hidden = false;
      b.innerHTML = (s.etat === 'essai' ? 'Essai gratuit' : 'Abonnement') + ' : ' + s.joursRestants + ' jour' + (s.joursRestants > 1 ? 's' : '') + ' restant' + (s.joursRestants > 1 ? 's' : '') + '.';
    } else { b.hidden = true; }
  }

  // ---------- Accueil ----------
  const lignesTotal = t => ['USD', 'CDF'].filter(d => t[d] > 0).map(d => fm(t[d], d)).join(' + ') || fm(0, 'USD');

  // Rangée de clients (comme les « stories ») : un anneau rouge = en retard, vert = me doit, orange = je dois.
  function rangeeClients() {
    if (!etat.clients.length) return '';
    const auj = aujourdhui(), dernier = {};
    etat.operations.forEach(o => { if (!dernier[o.clientId] || o.date > dernier[o.clientId]) dernier[o.clientId] = o.date; });
    const liste = etat.clients.slice().sort((x, y) => (dernier[y.id] || '').localeCompare(dernier[x.id] || '') || x.nom.localeCompare(y.nom, 'fr')).slice(0, 12);
    return '<div class="cercles" role="group" aria-label="Personnes">' +
      '<button class="cercle" data-act="nouvelle-personne"><span class="anneau nouveau"><span class="avatar ico">' + I('ajouter') + '</span></span><span class="nom">Nouveau</span></button>' +
      liste.map(c => {
        const net = L.soldeClient(etat, c.id);
        const enRetard = etat.operations.some(o => o.clientId === c.id && L.estEnRetard(o, auj));
        const anneau = enRetard ? 'retard' : (net.USD > 0 || net.CDF > 0) ? 'creance' : (net.USD < 0 || net.CDF < 0) ? 'dette' : '';
        return '<button class="cercle" data-act="client" data-id="' + h(c.id) + '"><span class="anneau ' + anneau + '">' + avatar(c.nom) + '</span><span class="nom">' + h(c.nom.split(/\s+/)[0]) + '</span></button>';
      }).join('') + '</div>';
  }

  App.vues.accueil = function (el) {
    const auj = aujourdhui(), t = L.totaux(etat, auj);
    const retards = etat.operations.filter(o => L.estEnRetard(o, auj)).slice(0, 5);
    const boutique = (etat.reglages && etat.reglages.boutique) || C.NOM_APP;
    // Carte de saisie rapide : une phrase qui ouvre la nouvelle dette, puis trois raccourcis
    let html = '<div class="carte composer"><div class="haut">' + avatar(boutique, 'grand') + '<button class="pilule" data-act="nouvelle-dette">Qui te doit de l\'argent ?</button></div>' +
      '<div class="actions"><button data-act="nouvelle-vente">' + I('ventes') + 'Vente</button><button data-act="nouvelle-depense">' + I('depense') + 'Dépense</button><button data-act="nouveau-produit">' + I('stock') + 'Produit</button></div></div>' +
      rangeeClients() +
      '<div class="tuiles"><div class="carte"><h2>On me doit</h2><div class="gros creance">' + lignesTotal(t.creance) + '</div></div>' +
      '<div class="carte"><h2>Je dois</h2><div class="gros dette">' + lignesTotal(t.dette) + '</div></div></div>';
    if (t.retard > 0) {
      html += '<div class="carte"><h2>En retard (' + t.retard + ')</h2>' + retards.map(o =>
        '<button class="liste-item rang" data-act="detail" data-id="' + h(o.id) + '">' + avatar(nomClient(o.clientId)) + '<div class="corps"><strong>' + h(nomClient(o.clientId)) + '</strong><div class="doux">Prévu le ' + h(o.echeance) + '</div></div><span class="montant retard">' + fm(L.solde(o), o.devise) + '</span></button>').join('') + '</div>';
    }
    if (etat.operations.length === 0) {
      html += '<div class="vide">Ton carnet est vide.<br>Note ta première dette pour ne plus jamais l\'oublier.</div>';
    }
    el.innerHTML = html;
  };

  // ---------- Liste des dettes ----------
  const FILTRES = [['actives', 'Actives'], ['creance', 'On me doit'], ['dette', 'Je dois'], ['retard', 'En retard'], ['soldees', 'Soldées']];

  function opsFiltrees() {
    const auj = aujourdhui(), q = recherche.trim().toLowerCase();
    return etat.operations.filter(o => {
      if (filtre === 'actives' && L.estSoldee(o)) return false;
      if (filtre === 'soldees' && !L.estSoldee(o)) return false;
      if ((filtre === 'creance' || filtre === 'dette') && (o.sens !== filtre || L.estSoldee(o))) return false;
      if (filtre === 'retard' && !L.estEnRetard(o, auj)) return false;
      if (q && !(nomClient(o.clientId).toLowerCase().includes(q) || (o.motif || '').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a, b) => (L.estSoldee(a) - L.estSoldee(b)) || ((a.echeance || '9999') < (b.echeance || '9999') ? -1 : 1) || (a.date < b.date ? 1 : -1));
  }

  function carteOperation(o) {
    const auj = aujourdhui();
    const reste = L.solde(o);
    const badge = L.estSoldee(o) ? '<span class="badge">Soldée</span>' : L.estEnRetard(o, auj) ? '<span class="badge retard">En retard</span>' : '';
    return '<button class="liste-item rang" data-act="detail" data-id="' + h(o.id) + '">' + avatar(nomClient(o.clientId)) + '<div class="corps"><strong>' + h(nomClient(o.clientId)) + badge + '</strong>' +
      '<div class="doux">' + (o.sens === 'creance' ? 'Me doit' : 'Je dois') + (o.motif ? ' · ' + h(o.motif) : '') + (reste !== o.montant ? ' · sur ' + fm(o.montant, o.devise) : '') + (o.echeance ? ' · avant le ' + h(o.echeance) : '') + '</div></div>' +
      '<span class="montant ' + (o.sens === 'creance' ? 'creance' : 'dette') + '">' + (o.sens === 'creance' ? '+' : '−') + fm(reste, o.devise) + '</span></button>';
  }

  function majListeDettes() {
    const zone = document.getElementById('liste-dettes');
    if (!zone) return;
    const ops = opsFiltrees();
    zone.innerHTML = ops.length ? ops.map(carteOperation).join('') : '<div class="vide">Aucune dette ici.</div>';
  }

  App.vues.dettes = function (el) {
    el.innerHTML = '<input type="search" id="recherche" placeholder="Chercher un nom ou un motif" value="' + h(recherche) + '" aria-label="Rechercher">' +
      '<div class="puces" role="group" aria-label="Filtres">' + FILTRES.map(([id, nom]) => '<button class="puce" data-act="filtre" data-id="' + id + '" aria-pressed="' + (filtre === id) + '">' + nom + '</button>').join('') + '</div>' +
      '<div id="liste-dettes"></div><button class="btn" style="width:100%;margin-top:10px" data-act="nouvelle-dette">+ Nouvelle dette</button>';
    el.querySelector('#recherche').addEventListener('input', e => { recherche = e.target.value; majListeDettes(); });
    majListeDettes();
  };

  // ---------- Personnes ----------
  App.vues.personnes = function (el) {
    const lignes = etat.clients.slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(c => {
      const net = L.soldeClient(etat, c.id);
      const txt = ['USD', 'CDF'].filter(d => net[d] !== 0).map(d => (net[d] > 0 ? 'Me doit ' : 'Je dois ') + fm(Math.abs(net[d]), d)).join(' · ') || 'Aucune dette en cours';
      return '<button class="liste-item rang" data-act="client" data-id="' + h(c.id) + '">' + avatar(c.nom) + '<div class="corps"><strong>' + h(c.nom) + '</strong><div class="doux">' + txt + '</div></div></button>';
    }).join('');
    el.innerHTML = (lignes || '<div class="vide">Aucune personne pour l\'instant.</div>') + '<button class="btn" style="width:100%;margin-top:10px" data-act="nouvelle-personne">+ Nouvelle personne</button>';
  };

  function formPersonne(titre, c, action) {
    c = c || {};
    ouvrirModal('<h3>' + titre + '</h3><form data-submit="' + action + '" data-id="' + h(c.id || '') + '">' +
      '<label>Nom</label><input name="nom" required maxlength="60" value="' + h(c.nom || '') + '">' +
      '<label>Téléphone (facultatif)</label><input name="tel" inputmode="tel" maxlength="20" value="' + h(c.tel || '') + '">' +
      '<label>Note (facultatif)</label><input name="note" maxlength="100" value="' + h(c.note || '') + '">' +
      '<div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>');
  }

  const plafondTexte = c => { const p = c.plafond || {}; const t = ['USD', 'CDF'].filter(d => p[d] > 0).map(d => fm(p[d], d)).join(' + '); return t ? ' : ' + t : '…'; };

  function ouvrirClient(id) {
    const c = etat.clients.find(x => x.id === id);
    if (!c) return;
    const net = L.soldeClient(etat, id);
    const ops = etat.operations.filter(o => o.clientId === id);
    ouvrirModal('<div class="entete-modal">' + avatar(c.nom, 'grand') + '<div><h3>' + h(c.nom) + '</h3><div class="doux">' + h(c.tel || 'Pas de téléphone') + (c.note ? ' · ' + h(c.note) : '') + '</div></div></div>' +
      '<div class="carte">' + (['USD', 'CDF'].filter(d => net[d] !== 0).map(d => '<div class="' + (net[d] > 0 ? 'creance' : 'dette') + '"><strong>' + (net[d] > 0 ? 'Me doit ' : 'Je dois ') + fm(Math.abs(net[d]), d) + '</strong></div>').join('') || '<div class="doux">Aucune dette en cours</div>') + '</div>' +
      ops.map(carteOperation).join('') +
      '<div class="rangee"><button class="btn" data-act="nouvelle-dette" data-id="' + h(id) + '">+ Dette</button><button class="btn second" data-act="modifier-client" data-id="' + h(id) + '">Modifier</button><button class="btn danger" data-act="supprimer-client" data-id="' + h(id) + '">Supprimer</button></div>' +
      '<button class="btn second" style="width:100%;margin-bottom:8px" data-act="plafond" data-id="' + h(id) + '">Plafond de crédit' + plafondTexte(c) + '</button>' +
      '<button class="btn second" style="width:100%" data-act="fermer">Fermer</button>');
  }

  // ---------- Nouvelle dette ----------
  function formDette(clientId, sens) {
    const options = etat.clients.slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(c => '<option value="' + h(c.id) + '"' + (c.id === clientId ? ' selected' : '') + '>' + h(c.nom) + '</option>').join('');
    const nouvelle = etat.clients.length === 0;
    sens = sens || 'creance';
    ouvrirModal('<h3>Nouvelle dette</h3><form data-submit="enregistrer-dette">' +
      '<div class="rangee" role="group" aria-label="Sens"><button type="button" class="puce" data-act="sens" data-id="creance" aria-pressed="' + (sens === 'creance') + '">On me doit</button><button type="button" class="puce" data-act="sens" data-id="dette" aria-pressed="' + (sens === 'dette') + '">Je dois</button></div>' +
      '<input type="hidden" name="sens" value="' + sens + '">' +
      '<label>Personne</label><select name="clientId" data-change="choix-personne">' + options + '<option value=""' + (nouvelle ? ' selected' : '') + '>+ Nouvelle personne…</option></select>' +
      '<div id="nouvelle-pers"' + (nouvelle ? '' : ' hidden') + '><label>Nom</label><input name="nom" maxlength="60"><label>Téléphone (facultatif)</label><input name="tel" inputmode="tel" maxlength="20"></div>' +
      '<label>Montant</label><div class="ligne"><input name="montant" inputmode="decimal" required placeholder="0,00"><button type="button" class="btn second petit" data-act="calc-inline" aria-label="Ouvrir la calculatrice">' + I('calcul') + '</button></div><div id="calc-inline" hidden></div>' +
      '<label>Devise</label><select name="devise"><option value="USD">Dollars ($)</option><option value="CDF">Francs congolais (FC)</option></select>' +
      '<label>Date</label><input type="date" name="date" required value="' + aujourdhui() + '">' +
      '<label>À rembourser avant le (facultatif)</label><input type="date" name="echeance">' +
      '<label>Motif (facultatif)</label><input name="motif" maxlength="80" placeholder="ex. sucre, farine, prêt">' +
      '<div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>');
  }

  // ---------- Détail d'une dette ----------
  function ouvrirDetail(opId) {
    const o = etat.operations.find(x => x.id === opId);
    if (!o) return;
    const reste = L.solde(o);
    ouvrirModal('<div class="entete-modal">' + avatar(nomClient(o.clientId), 'grand') + '<div><h3>' + h(nomClient(o.clientId)) + '</h3>' +
      '<div class="doux">' + (o.sens === 'creance' ? 'Me doit' : 'Je dois') + ' · ' + h(o.date) + (o.motif ? ' · ' + h(o.motif) : '') + (o.echeance ? ' · avant le ' + h(o.echeance) : '') + '</div></div></div>' +
      '<div class="carte"><div class="ligne"><span>Montant de départ</span><strong>' + fm(o.montant, o.devise) + '</strong></div><div class="ligne"><span>Déjà payé</span><strong>' + fm(L.totalPaye(o), o.devise) + '</strong></div><div class="ligne"><span>Reste</span><strong class="gros ' + (o.sens === 'creance' ? 'creance' : 'dette') + '">' + fm(reste, o.devise) + '</strong></div></div>' +
      (o.paiements.length ? '<h2 class="doux">Paiements</h2>' + o.paiements.map(p => '<div class="ligne" style="margin:6px 0"><span>' + h(p.date) + (p.note ? ' · ' + h(p.note) : '') + '</span><span>' + fm(p.montant, o.devise) + ' <button class="btn second petit" data-act="recu-paiement" data-id="' + h(o.id) + '" data-p="' + h(p.id) + '">Reçu</button> <button class="btn danger petit" data-act="suppr-paiement" data-id="' + h(o.id) + '" data-p="' + h(p.id) + '" aria-label="Supprimer ce paiement">' + I('fermer') + '</button></span></div>').join('') : '') +
      (reste > 0 ? '<form data-submit="payer" data-id="' + h(o.id) + '"><label>Nouveau paiement</label><div class="ligne"><input name="montant" inputmode="decimal" required placeholder="0,00"><button type="button" class="btn second petit" data-act="tout-payer" data-v="' + (reste / 100).toFixed(2).replace('.', ',') + '">Tout</button></div>' +
        '<label>Date</label><input type="date" name="date" required value="' + aujourdhui() + '"><label>Note (facultatif)</label><input name="note" maxlength="60"><div class="erreur" hidden></div><button class="btn" style="width:100%;margin-top:10px">Enregistrer le paiement</button></form>' +
        '<div class="rangee"><button class="btn second" data-act="rappel" data-id="' + h(o.id) + '" data-canal="sms">SMS</button><button class="btn second" data-act="rappel" data-id="' + h(o.id) + '" data-canal="wa">WhatsApp</button></div>' : '<div class="carte ligne-icone" style="background:var(--ok-fond)">' + I('ok') + '<span>Cette dette est entièrement réglée.</span></div>') +
      '<div class="rangee"><button class="btn danger" data-act="suppr-dette" data-id="' + h(o.id) + '">Supprimer la dette</button><button class="btn second" data-act="fermer">Fermer</button></div>');
  }

  function numeroInternational(tel) {
    const n = String(tel || '').replace(/[^\d+]/g, '');
    if (!n) return '';
    if (n.startsWith('+')) return n.slice(1);
    if (n.startsWith('00')) return n.slice(2);
    if (n.startsWith('0')) return '243' + n.slice(1);
    return n;
  }

  function envoyerRappel(opId, canal) {
    const o = etat.operations.find(x => x.id === opId);
    const c = o && etat.clients.find(x => x.id === o.clientId);
    if (!o) return;
    const msg = encodeURIComponent(L.messageRappel(etat, o, aujourdhui()));
    const num = numeroInternational(c && c.tel);
    window.location.href = canal === 'sms' ? 'sms:' + (num ? '+' + num : '') + '?body=' + msg : 'https://wa.me/' + num + '?text=' + msg;
  }

  // ---------- Actions (clics) ----------
  Object.assign(App.actions, {
    vue: b => { vue = b.dataset.id; fermerModal(); render(); },
    fond: (b, e) => { if (e.target === b) fermerModal(); },
    fermer: () => fermerModal(),
    filtre: b => { filtre = b.dataset.id; render(); },
    chercher: () => { vue = 'dettes'; fermerModal(); render(); const r = document.getElementById('recherche'); if (r) r.focus(); },
    'ajout-rapide': () => { const a = AJOUT_RAPIDE[vue]; if (a && App.actions[a]) App.actions[a]({ dataset: {} }); },
    detail: b => ouvrirDetail(b.dataset.id),
    client: b => ouvrirClient(b.dataset.id),
    'nouvelle-dette': b => { if (ecritureOK()) formDette(b.dataset.id); },
    'nouvelle-personne': () => { if (ecritureOK()) formPersonne('Nouvelle personne', null, 'creer-personne'); },
    'modifier-client': b => { if (ecritureOK()) formPersonne('Modifier', etat.clients.find(c => c.id === b.dataset.id), 'modifier-personne'); },
    sens: b => {
      const f = b.closest('form'); f.elements.sens.value = b.dataset.id;
      f.querySelectorAll('[data-act="sens"]').forEach(x => x.setAttribute('aria-pressed', x === b));
    },
    'tout-payer': b => { b.closest('form').elements.montant.value = b.dataset.v; },
    'vers-abonnement': () => { fermerModal(); vue = 'plus'; render(); },
    rappel: b => envoyerRappel(b.dataset.id, b.dataset.canal),
    'calc-inline': b => {
      const zone = document.getElementById('calc-inline');
      zone.hidden = !zone.hidden;
      if (!zone.hidden && !zone.dataset.pret) {
        zone.dataset.pret = '1';
        App.monterCalcul(zone, valeur => { b.closest('form').elements.montant.value = String(valeur).replace('.', ','); zone.hidden = true; }, 'Utiliser comme montant');
      }
    },
    'supprimer-client': async b => {
      if (!ecritureOK()) return;
      if (!(await confirmer('Supprimer cette personne ?', 'Supprimer'))) return;
      const err = transaction(() => L.supprimerClient(etat, b.dataset.id));
      if (err) { await confirmer(err, 'OK'); return; }
      fermerModal(); render();
    },
    'suppr-dette': async b => {
      if (!ecritureOK()) return;
      if (!(await confirmer('Supprimer cette dette et ses paiements ? Cette action est définitive.', 'Supprimer'))) return;
      transaction(() => L.supprimerOperation(etat, b.dataset.id)); fermerModal(); render();
    },
    'suppr-paiement': async b => {
      if (!ecritureOK()) return;
      if (!(await confirmer('Supprimer ce paiement ?', 'Supprimer'))) return;
      transaction(() => L.supprimerPaiement(etat, b.dataset.id, b.dataset.p)); ouvrirDetail(b.dataset.id); render();
    }
  });

  // ---------- Formulaires (envoi) ----------
  const SOUMISSIONS = {
    'enregistrer-dette': f => {
      if (!ecritureOK()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = transaction(() => {
        const clientId = d.clientId || L.ajouterClient(etat, { nom: d.nom, tel: d.tel }).id;
        L.ajouterOperation(etat, { clientId, sens: d.sens, devise: d.devise, montant: d.montant, date: d.date, echeance: d.echeance, motif: d.motif });
      });
      if (err) return montrerErreur(f, err);
      fermerModal(); if (vue === 'accueil' || vue === 'dettes' || vue === 'personnes') render();
    },
    payer: f => {
      if (!ecritureOK()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = transaction(() => L.ajouterPaiement(etat, f.dataset.id, d.montant, d.date, d.note));
      if (err) return montrerErreur(f, err);
      ouvrirDetail(f.dataset.id); render();
    },
    'creer-personne': f => {
      const d = Object.fromEntries(new FormData(f));
      const err = transaction(() => L.ajouterClient(etat, d));
      if (err) return montrerErreur(f, err);
      fermerModal(); render();
    },
    'modifier-personne': f => {
      const d = Object.fromEntries(new FormData(f));
      const err = transaction(() => L.modifierClient(etat, f.dataset.id, d));
      if (err) return montrerErreur(f, err);
      fermerModal(); render();
    }
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b && App.actions[b.dataset.act]) App.actions[b.dataset.act](b, e);
  });
  App.soumissions = SOUMISSIONS; // d'autres fichiers (commerce-ui.js) y ajoutent leurs formulaires
  document.addEventListener('submit', e => {
    e.preventDefault();
    const f = SOUMISSIONS[e.target.dataset.submit];
    if (f) f(e.target);
  });
  App.changements = { 'choix-personne': t => { document.getElementById('nouvelle-pers').hidden = t.value !== ''; } };
  document.addEventListener('change', e => {
    const f = App.changements[e.target.dataset.change];
    if (f) f(e.target, e);
  });

  // ---------- Démarrage ----------
  function verrouillage() {
    return new Promise(resolve => {
      if (!etat.reglages.pinHash) return resolve();
      const div = document.createElement('div');
      div.className = 'pin-ecran';
      div.innerHTML = '<h2>' + h(C.NOM_APP) + '</h2><p class="doux">Entre ton code PIN</p><input type="password" inputmode="numeric" maxlength="8" aria-label="Code PIN" autocomplete="off"><div class="erreur" hidden>Code incorrect</div>';
      const champ = div.querySelector('input');
      champ.addEventListener('input', () => {
        if (App.hashPin(champ.value) === etat.reglages.pinHash) { div.remove(); resolve(); }
        else if (champ.value.length >= 4) div.querySelector('.erreur').hidden = false;
      });
      document.body.appendChild(div); champ.focus();
    });
  }

  App.hashPin = pin => Lic.sha256Hex('pin|' + pin);
  App.etat = () => etat;
  App.remplacerEtat = nouveau => { etat = nouveau; sauver(); };
  App.render = render; App.sauver = sauver; App.transaction = transaction; App.h = h; App.fm = fm;
  App.ouvrirModal = ouvrirModal; App.fermerModal = fermerModal; App.confirmer = confirmer;
  App.avatar = avatar; App.montrerErreur = montrerErreur; App.statutLic = statutLic; App.aujourdhui = aujourdhui;
  App.numeroInternational = numeroInternational; App.ecritureOK = ecritureOK;
  App.I = I; App.nomClient = nomClient; App.lignesTotal = lignesTotal;

  async function demarrer() {
    etat = Stockage.charger() || L.etatVide(Date.now());
    const r = etat.reglages = Object.assign({ installeLe: Date.now(), licenceJusquau: 0, codesUtilises: [], idAppareil: '', pinHash: '' }, etat.reglages);
    window.Commerce.migrer(etat); // anciennes données : ajoute stock, ventes et dépenses vides
    if (!r.idAppareil) r.idAppareil = Lic.nouvelIdAppareil();
    sauver();
    await verrouillage();
    render();
    if (!Stockage.estDisponible()) ouvrirModal('<h3>Attention</h3><p>Ton téléphone refuse l\'enregistrement local. Tes dettes seront perdues à la fermeture. Exporte-les souvent depuis « Plus ».</p><button class="btn" data-act="fermer">Compris</button>');
  }
  // On attend que TOUS les scripts (dont plus.js) soient chargés avant d'afficher.
  window.addEventListener('load', demarrer);
})();
