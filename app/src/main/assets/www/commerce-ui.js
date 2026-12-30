/* Interface « commerçant » : onglets Ventes (caisse, dépenses, rapport) et Stock, relances groupées,
   plafond de crédit, reçus. La logique est dans commerce.js. Dépend de app.js et plus.js.
   Rappel : tout texte saisi passe par h() avant affichage. */
(function () {
  'use strict';
  const App = window.App, L = window.Logic, C = window.Commerce;
  const h = App.h, fm = App.fm, I = App.I;
  const qte = C.formaterQuantite;
  const DEV = ['USD', 'CDF'];
  const NOM_DEV = { USD: 'Dollars ($)', CDF: 'Francs congolais (FC)' };
  const prixTexte = c => (c / 100).toFixed(2).replace('.', ',');
  const nomTri = (a, b) => a.nom.localeCompare(b.nom, 'fr');

  let seg = 'ventes', per = 'jour', cart = null;

  // ---------- Petits morceaux d'affichage ----------
  const segments = (actif, liste, action) => '<div class="puces" role="group">' + liste.map(([id, nom]) =>
    '<button class="puce" data-act="' + action + '" data-id="' + id + '" aria-pressed="' + (actif === id) + '">' + nom + '</button>').join('') + '</div>';
  const ligneVal = (label, valeur, classe) => '<div class="ligne" style="margin:6px 0"><span>' + label + '</span><strong' + (classe ? ' class="' + classe + '"' : '') + '>' + valeur + '</strong></div>';

  // ============================================================
  //  Onglet VENTES : caisse, dépenses, rapport
  // ============================================================
  App.vues.ventes = function (el) {
    const e = App.etat(), auj = App.aujourdhui();
    const html = segments(seg, [['ventes', 'Ventes'], ['depenses', 'Dépenses'], ['rapport', 'Rapport']], 'seg-ventes') +
      (seg === 'ventes' ? htmlVentes(e, auj) : seg === 'depenses' ? htmlDepenses(e, auj) : htmlRapport(e, auj));
    el.innerHTML = html;
  };

  function carteVente(e, v) {
    const reste = C.resteVente(e, v);
    const resume = v.lignes.map(l => qte(l.qte) + ' ' + l.libelle).join(', ');
    return '<button class="liste-item rang" data-act="vente" data-id="' + h(v.id) + '"><span class="avatar ico">' + I('ventes') + '</span><div class="corps"><strong>' + h(resume) + '</strong>' +
      '<div class="doux">' + h(v.date) + (v.clientId ? ' · ' + h(App.nomClient(v.clientId)) : '') + (reste > 0 ? ' <span class="badge retard">Reste ' + fm(reste, v.devise) + '</span>' : '') + '</div></div><span class="montant">' + fm(v.total, v.devise) + '</span></button>';
  }

  function htmlVentes(e, auj) {
    const r = C.rapport(e, auj, auj);
    const lignes = DEV.filter(d => r[d].nbVentes > 0).map(d => ligneVal(r[d].nbVentes + ' vente' + (r[d].nbVentes > 1 ? 's' : ''), fm(r[d].ventes, d), 'creance')).join('');
    const recentes = e.ventes.slice().reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 40);
    return '<div class="carte"><h2>Aujourd\'hui</h2>' + (lignes || '<div class="doux">Pas encore de vente aujourd\'hui.</div>') + '</div>' +
      '<button class="btn" style="width:100%" data-act="nouvelle-vente">+ Nouvelle vente</button>' +
      (recentes.length ? '<h2 class="doux" style="margin:16px 0 0">Dernières ventes</h2>' + recentes.map(v => carteVente(e, v)).join('') : '<div class="vide">Aucune vente enregistrée.<br>Chaque vente met ton stock à jour toute seule.</div>');
  }

  function htmlDepenses(e, auj) {
    const mois = C.periode('mois', auj), r = C.rapport(e, mois.debut, mois.fin);
    const lignes = DEV.filter(d => r[d].depenses > 0).map(d => ligneVal('Dépenses du mois', fm(r[d].depenses, d), 'dette')).join('');
    const liste = e.depenses.slice().reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 50);
    return '<div class="carte"><h2>Ce mois-ci</h2>' + (lignes || '<div class="doux">Aucune dépense ce mois-ci.</div>') + '</div>' +
      '<button class="btn" style="width:100%" data-act="nouvelle-depense">+ Nouvelle dépense</button>' +
      '<p class="doux">Note ici le transport, le loyer, la taxe, le téléphone… Les achats de marchandises ne se notent pas ici : ils sont comptés avec le prix d\'achat de tes produits (onglet Stock).</p>' +
      liste.map(d => '<div class="liste-item rang"><span class="avatar ico">' + I('depense') + '</span><div class="corps"><strong>' + h(d.categorie) + '</strong><div class="doux">' + h(d.date) + (d.libelle ? ' · ' + h(d.libelle) : '') + '</div></div>' +
        '<span class="montant">' + fm(d.montant, d.devise) + ' <button class="btn danger petit" data-act="suppr-depense" data-id="' + h(d.id) + '" aria-label="Supprimer cette dépense">' + I('fermer') + '</button></span></div>').join('');
  }

  function htmlRapport(e, auj) {
    const { debut, fin } = C.periode(per, auj), r = C.rapport(e, debut, fin);
    const top = C.topProduits(e, debut, fin, 5), deb = C.plusGrosDebiteurs(e, 5);
    let html = segments(per, [['jour', 'Aujourd\'hui'], ['7j', '7 jours'], ['30j', '30 jours'], ['mois', 'Ce mois']], 'periode');
    let rien = true;
    for (const d of DEV) {
      const x = r[d];
      if (!(x.nbVentes || x.depenses || x.remboursementsRecus)) continue;
      rien = false;
      html += '<div class="carte"><h2>' + NOM_DEV[d] + '</h2>' +
        ligneVal('Ventes (' + x.nbVentes + ')', fm(x.ventes, d)) +
        (x.credit > 0 ? ligneVal('dont à crédit', fm(x.credit, d), 'dette') : '') +
        ligneVal('Coût des marchandises', '−' + fm(x.cout, d)) +
        ligneVal('Dépenses', '−' + fm(x.depenses, d)) +
        '<hr class="fin">' + ligneVal('Bénéfice estimé', fm(x.benefice, d), x.benefice >= 0 ? 'creance' : 'retard') +
        (x.remboursementsRecus > 0 ? ligneVal('Remboursements reçus', fm(x.remboursementsRecus, d)) : '') + '</div>';
      if (top[d].length) html += '<div class="carte"><h2>Les plus vendus (' + d + ')</h2>' + top[d].map(t => ligneVal(qte(t.qte) + ' × ' + h(t.libelle), fm(t.total, d))).join('') + '</div>';
    }
    if (rien) html += '<div class="vide">Aucune activité sur cette période.</div>';
    for (const d of DEV) {
      if (deb[d].length) html += '<div class="carte"><h2>Ceux qui me doivent le plus (' + d + ')</h2>' + deb[d].map(x => ligneVal(h(x.nom), fm(x.montant, d), 'dette')).join('') + '</div>';
    }
    return html + '<p class="doux">Bénéfice estimé = ventes − coût des marchandises (prix d\'achat de tes produits) − dépenses. Un article sans prix d\'achat est compté à coût zéro. Dollars et francs ne sont jamais mélangés.</p>';
  }

  // ---------- Nouvelle vente (panier) ----------
  const panierVide = () => ({ devise: null, lignes: [], champs: { paye: '', clientId: '', nom: '', echeance: '', date: App.aujourdhui() } });
  const totalPanier = () => cart.lignes.reduce((s, l) => s + C.totalLigne(l.prixUnit, l.qte), 0);

  function dessinerPanier() {
    const e = App.etat(), dev = cart.devise, total = totalPanier(), ch = cart.champs;
    const produits = e.produits.filter(p => !dev || p.devise === dev).sort(nomTri);
    const libreSeul = produits.length === 0;
    const optProduits = produits.map(p => '<option value="' + h(p.id) + '">' + h(p.nom) + ' — ' + fm(p.prixVente, p.devise) + ' (' + qte(p.stock) + ' ' + h(p.unite) + ')</option>').join('');
    const optClients = e.clients.slice().sort(nomTri).map(c => '<option value="' + h(c.id) + '">' + h(c.nom) + '</option>').join('');
    let html = '<h3>Nouvelle vente</h3>';
    if (cart.lignes.length) {
      html += '<div class="carte">' + cart.lignes.map((l, i) => '<div class="ligne" style="margin:6px 0"><span>' + qte(l.qte) + ' × ' + h(l.libelle) + '<div class="doux">' + fm(l.prixUnit, l.devise) + ' l\'unité</div></span><span>' + fm(C.totalLigne(l.prixUnit, l.qte), l.devise) +
        ' <button class="btn danger petit" data-act="vente-retirer" data-i="' + i + '" aria-label="Retirer cet article">' + I('fermer') + '</button></span></div>').join('') +
        '<hr class="fin">' + ligneVal('Total', fm(total, dev), 'gros') + '</div>';
    } else {
      html += '<div class="vide">Ajoute le premier article.</div>';
    }
    html += '<form data-submit="vente-ligne"><label>Article</label><select name="produit" data-change="vente-produit">' + optProduits + '<option value=""' + (libreSeul ? ' selected' : '') + '>Autre article (hors stock)…</option></select>' +
      '<div id="vente-libre"' + (libreSeul ? '' : ' hidden') + '><label>Nom de l\'article</label><input name="libelle" maxlength="60"><label>Prix unitaire</label><input name="prix" inputmode="decimal" placeholder="0,00">' +
      (dev ? '' : '<label>Devise</label><select name="devise"><option value="USD">' + NOM_DEV.USD + '</option><option value="CDF">' + NOM_DEV.CDF + '</option></select>') + '</div>' +
      '<label>Quantité</label><input name="qte" inputmode="decimal" value="1" required><div class="erreur" hidden></div>' +
      '<button class="btn second" style="width:100%;margin-top:10px">Ajouter à la vente</button></form>';
    if (cart.lignes.length) {
      html += '<form data-submit="vente-valider"><hr class="fin"><label>Payé maintenant (vide = tout payé)</label><input name="paye" inputmode="decimal" placeholder="' + h(fm(total, dev)) + '" value="' + h(ch.paye) + '">' +
        '<label>Personne (obligatoire si tout n\'est pas payé)</label><select name="clientId" data-change="vente-personne"><option value="">— Aucune —</option>' + optClients + '<option value="__nouvelle">+ Nouvelle personne…</option></select>' +
        '<div id="vente-nouvelle" hidden><label>Nom</label><input name="nom" maxlength="60" value="' + h(ch.nom) + '"></div>' +
        '<label>Reste à payer avant le (facultatif)</label><input type="date" name="echeance" value="' + h(ch.echeance) + '">' +
        '<label>Date de la vente</label><input type="date" name="date" required value="' + h(ch.date) + '"><div class="erreur" hidden></div>' +
        '<div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>';
    } else {
      html += '<div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button></div>';
    }
    const f = App.ouvrirModal(html);
    const sel = f.querySelector('select[name="clientId"]');
    if (sel) { sel.value = ch.clientId; f.querySelector('#vente-nouvelle').hidden = sel.value !== '__nouvelle'; }
    // On garde ce qui est tapé pour ne pas le perdre quand on ajoute un article.
    const garder = ev => { const n = ev.target.name; if (n && n in ch) ch[n] = ev.target.value; };
    f.addEventListener('input', garder); f.addEventListener('change', garder);
  }

  App.changements['vente-produit'] = t => { document.getElementById('vente-libre').hidden = t.value !== ''; };
  App.changements['vente-personne'] = t => { const z = document.getElementById('vente-nouvelle'); if (z) z.hidden = t.value !== '__nouvelle'; };

  function ouvrirDetailVente(id) {
    const e = App.etat(), v = e.ventes.find(x => x.id === id);
    if (!v) return;
    const reste = C.resteVente(e, v), op = v.operationId && e.operations.find(o => o.id === v.operationId);
    App.ouvrirModal('<h3>Vente du ' + h(v.date) + '</h3>' + (v.clientId ? '<div class="doux">' + h(App.nomClient(v.clientId)) + '</div>' : '') +
      '<div class="carte">' + v.lignes.map(l => '<div class="ligne" style="margin:6px 0"><span>' + qte(l.qte) + ' × ' + h(l.libelle) + '</span><span>' + fm(l.total, v.devise) + '</span></div>').join('') +
      '<hr class="fin">' + ligneVal('Total', fm(v.total, v.devise)) + ligneVal('Payé à la vente', fm(v.paye, v.devise)) +
      (v.operationId ? ligneVal('Reste à payer', fm(reste, v.devise), reste > 0 ? 'dette' : 'creance') : '') + '</div>' +
      '<div class="rangee"><button class="btn second" data-act="recu-vente" data-id="' + h(v.id) + '" data-canal="wa">Reçu WhatsApp</button><button class="btn second" data-act="recu-vente" data-id="' + h(v.id) + '" data-canal="partager">Partager le reçu</button></div>' +
      (op ? '<button class="btn second" style="width:100%" data-act="detail" data-id="' + h(op.id) + '">Voir la dette liée</button>' : '') +
      '<div class="rangee"><button class="btn danger" data-act="annuler-vente" data-id="' + h(v.id) + '">Annuler la vente</button><button class="btn second" data-act="fermer">Fermer</button></div>');
  }

  function envoyerTexte(texte, canal, tel) {
    if (canal === 'partager' && App.partager(texte, 'Reçu')) return;
    window.location.href = 'https://wa.me/' + App.numeroInternational(tel) + '?text=' + encodeURIComponent(texte);
  }

  // ---------- Dépenses ----------
  function formDepense() {
    App.ouvrirModal('<h3>Nouvelle dépense</h3><form data-submit="creer-depense"><label>Catégorie</label><select name="categorie">' + C.CATEGORIES.map(c => '<option>' + h(c) + '</option>').join('') + '</select>' +
      '<label>Montant</label><input name="montant" inputmode="decimal" required placeholder="0,00"><label>Devise</label><select name="devise"><option value="USD">' + NOM_DEV.USD + '</option><option value="CDF">' + NOM_DEV.CDF + '</option></select>' +
      '<label>Date</label><input type="date" name="date" required value="' + App.aujourdhui() + '"><label>Détail (facultatif)</label><input name="libelle" maxlength="60" placeholder="ex. moto vers le marché">' +
      '<div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>');
  }

  // ============================================================
  //  Onglet STOCK
  // ============================================================
  App.vues.stock = function (el) {
    const e = App.etat(), val = C.valeurStock(e);
    const devs = DEV.filter(d => val[d].achat > 0 || val[d].vente > 0);
    const carte = '<div class="carte"><h2>Valeur du stock</h2>' + (devs.length ? devs.map(d =>
      ligneVal('Au prix d\'achat', fm(val[d].achat, d)) + ligneVal('Au prix de vente', fm(val[d].vente, d), 'creance')).join('<hr class="fin">') : '<div class="doux">Ajoute tes produits pour suivre ton stock et voir quand il faut racheter.</div>') + '</div>';
    const liste = e.produits.slice().sort(nomTri).map(p => {
      const badge = p.stock === 0 ? '<span class="badge retard">Épuisé</span>' : p.stock <= p.seuil ? '<span class="badge dette">Stock bas</span>' : '';
      return '<button class="liste-item rang" data-act="produit" data-id="' + h(p.id) + '"><span class="avatar ico">' + I('stock') + '</span><div class="corps"><strong>' + h(p.nom) + badge + '</strong>' +
        '<div class="doux">Vente ' + fm(p.prixVente, p.devise) + (p.prixAchat ? ' · Achat ' + fm(p.prixAchat, p.devise) : '') + '</div></div><span class="montant">' + qte(p.stock) + ' ' + h(p.unite) + '</span></button>';
    }).join('');
    el.innerHTML = carte + (liste || '<div class="vide">Aucun produit pour l\'instant.</div>') + '<button class="btn" style="width:100%;margin-top:10px" data-act="nouveau-produit">+ Nouveau produit</button>';
  };

  function formProduit(p) {
    const nouveau = !p; p = p || {};
    App.ouvrirModal('<h3>' + (nouveau ? 'Nouveau produit' : 'Modifier le produit') + '</h3><form data-submit="' + (nouveau ? 'creer-produit' : 'modifier-produit') + '" data-id="' + h(p.id || '') + '">' +
      '<label>Nom</label><input name="nom" required maxlength="60" value="' + h(p.nom || '') + '">' +
      '<label>Unité de vente</label><input name="unite" maxlength="12" placeholder="pièce, kg, sac…" value="' + h(p.unite || '') + '">' +
      '<label>Devise</label><select name="devise"><option value="USD"' + (p.devise === 'USD' ? ' selected' : '') + '>' + NOM_DEV.USD + '</option><option value="CDF"' + (p.devise === 'CDF' ? ' selected' : '') + '>' + NOM_DEV.CDF + '</option></select>' +
      '<label>Prix de vente (par unité)</label><input name="prixVente" inputmode="decimal" required placeholder="0,00" value="' + (p.prixVente ? prixTexte(p.prixVente) : '') + '">' +
      '<label>Prix d\'achat (facultatif, sert à calculer ton bénéfice)</label><input name="prixAchat" inputmode="decimal" placeholder="0,00" value="' + (p.prixAchat ? prixTexte(p.prixAchat) : '') + '">' +
      '<label>' + (nouveau ? 'Quantité en stock' : 'Stock actuel') + '</label><input name="stock" inputmode="decimal" placeholder="0" value="' + (p.stock ? qte(p.stock) : '') + '">' +
      '<label>M\'avertir quand il en reste (facultatif)</label><input name="seuil" inputmode="decimal" placeholder="0" value="' + (p.seuil ? qte(p.seuil) : '') + '">' +
      '<div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>');
  }

  function ouvrirProduit(id) {
    const p = App.etat().produits.find(x => x.id === id);
    if (!p) return;
    const badge = p.stock === 0 ? '<span class="badge retard">Épuisé</span>' : p.stock <= p.seuil ? '<span class="badge dette">Stock bas</span>' : '';
    App.ouvrirModal('<h3>' + h(p.nom) + '</h3><div class="doux">Vente ' + fm(p.prixVente, p.devise) + ' par ' + h(p.unite) + (p.prixAchat ? ' · Achat ' + fm(p.prixAchat, p.devise) : '') + '</div>' +
      '<div class="carte"><h2>En stock</h2><div class="gros">' + qte(p.stock) + ' ' + h(p.unite) + badge + '</div>' + (p.seuil ? '<div class="doux">Avertissement à ' + qte(p.seuil) + ' ' + h(p.unite) + '</div>' : '') + '</div>' +
      '<form data-submit="stock-ajouter" data-id="' + h(p.id) + '"><label>J\'ai racheté / reçu</label><div class="ligne"><input name="qte" inputmode="decimal" required placeholder="Quantité"><button class="btn">Ajouter</button></div><div class="erreur" hidden></div></form>' +
      '<form data-submit="stock-corriger" data-id="' + h(p.id) + '"><label>J\'ai compté (inventaire) : il me reste</label><div class="ligne"><input name="qte" inputmode="decimal" required placeholder="Quantité"><button class="btn second">Corriger</button></div><div class="erreur" hidden></div></form>' +
      '<div class="rangee"><button class="btn" data-act="vendre-produit" data-id="' + h(p.id) + '">Vendre</button><button class="btn second" data-act="modifier-produit" data-id="' + h(p.id) + '">Modifier</button><button class="btn danger" data-act="suppr-produit" data-id="' + h(p.id) + '">Supprimer</button></div>' +
      '<button class="btn second" style="width:100%" data-act="fermer">Fermer</button>');
  }

  // ============================================================
  //  Plafond de crédit, relances groupées
  // ============================================================
  function formPlafond(id) {
    const c = App.etat().clients.find(x => x.id === id);
    if (!c) return;
    const p = c.plafond || {};
    App.ouvrirModal('<h3>Plafond de crédit</h3><div class="doux">' + h(c.nom) + '</div><p class="doux">Deni te prévient quand une nouvelle dette ferait dépasser ce plafond. Il ne bloque rien : c\'est toi qui décides. Laisse vide pour ne pas fixer de limite.</p>' +
      '<form data-submit="plafond" data-id="' + h(id) + '"><label>Plafond en dollars ($)</label><input name="USD" inputmode="decimal" placeholder="Pas de limite" value="' + (p.USD ? prixTexte(p.USD) : '') + '">' +
      '<label>Plafond en francs (FC)</label><input name="CDF" inputmode="decimal" placeholder="Pas de limite" value="' + (p.CDF ? prixTexte(p.CDF) : '') + '">' +
      '<div class="erreur" hidden></div><div class="rangee"><button type="button" class="btn second" data-act="fermer">Annuler</button><button class="btn">Enregistrer</button></div></form>');
  }

  function ouvrirRelances() {
    const r = C.relancesEnRetard(App.etat(), App.aujourdhui());
    App.ouvrirModal('<h3>Relancer les retards</h3><p class="doux">Un message est prêt pour chaque personne. Tu le vérifies, puis tu l\'envoies toi-même par SMS ou WhatsApp.</p>' +
      (r.length ? r.map(x => '<div class="carte"><div class="ligne"><span class="entete-modal" style="margin:0">' + App.avatar(x.nom) + '<strong>' + h(x.nom) + '</strong></span><span class="retard">' + fm(x.reste, x.devise) + '</span></div><div class="doux">Prévu le ' + h(x.echeance) + (x.tel ? '' : ' · pas de numéro') + '</div>' +
        '<div class="rangee"><button class="btn second petit" data-act="rappel" data-id="' + h(x.opId) + '" data-canal="sms">SMS</button><button class="btn second petit" data-act="rappel" data-id="' + h(x.opId) + '" data-canal="wa">WhatsApp</button></div></div>').join('') : '<div class="vide">Aucun retard. Bravo !</div>') +
      '<button class="btn second" style="width:100%" data-act="fermer">Fermer</button>');
  }

  // ============================================================
  //  Actions (clics)
  // ============================================================
  const ecrit = App.ecritureOK;
  Object.assign(App.actions, {
    'seg-ventes': b => { seg = b.dataset.id; App.render(); },
    periode: b => { per = b.dataset.id; App.render(); },
    'nouvelle-vente': () => { if (!ecrit()) return; cart = panierVide(); dessinerPanier(); },
    'vendre-produit': b => {
      if (!ecrit()) return;
      const p = App.etat().produits.find(x => x.id === b.dataset.id);
      if (!p) return;
      cart = panierVide(); cart.devise = p.devise;
      cart.lignes.push({ produitId: p.id, libelle: p.nom, devise: p.devise, qte: 100, prixUnit: p.prixVente });
      dessinerPanier();
    },
    'vente-retirer': b => { cart.lignes.splice(Number(b.dataset.i), 1); if (!cart.lignes.length) cart.devise = null; dessinerPanier(); },
    vente: b => ouvrirDetailVente(b.dataset.id),
    'recu-vente': b => {
      const e = App.etat(), v = e.ventes.find(x => x.id === b.dataset.id);
      if (!v) return;
      const c = e.clients.find(x => x.id === v.clientId);
      envoyerTexte(C.texteRecuVente(e, v, e.reglages.boutique), b.dataset.canal, c && c.tel);
    },
    'recu-paiement': b => {
      const e = App.etat(), op = e.operations.find(o => o.id === b.dataset.id), p = op && op.paiements.find(x => x.id === b.dataset.p);
      if (!p) return;
      const c = e.clients.find(x => x.id === op.clientId);
      envoyerTexte(C.texteRecuPaiement(e, op, p, e.reglages.boutique), 'partager', c && c.tel);
    },
    'annuler-vente': async b => {
      if (!ecrit()) return;
      if (!(await App.confirmer('Annuler cette vente ? Le stock sera remis et la dette liée supprimée.', 'Annuler la vente'))) return;
      const err = App.transaction(() => C.annulerVente(App.etat(), b.dataset.id));
      if (err) { await App.confirmer(err, 'OK'); return; }
      App.fermerModal(); App.render();
    },
    'nouvelle-depense': () => { if (ecrit()) formDepense(); },
    'suppr-depense': async b => {
      if (!ecrit()) return;
      if (!(await App.confirmer('Supprimer cette dépense ?', 'Supprimer'))) return;
      App.transaction(() => C.supprimerDepense(App.etat(), b.dataset.id)); App.render();
    },
    'nouveau-produit': () => { if (ecrit()) formProduit(null); },
    produit: b => ouvrirProduit(b.dataset.id),
    'modifier-produit': b => { if (ecrit()) formProduit(App.etat().produits.find(p => p.id === b.dataset.id)); },
    'suppr-produit': async b => {
      if (!ecrit()) return;
      if (!(await App.confirmer('Supprimer ce produit ? Tes anciennes ventes restent intactes.', 'Supprimer'))) return;
      App.transaction(() => C.supprimerProduit(App.etat(), b.dataset.id)); App.fermerModal(); App.render();
    },
    plafond: b => { if (ecrit()) formPlafond(b.dataset.id); },
    relances: () => ouvrirRelances()
  });

  // ============================================================
  //  Formulaires (envoi)
  // ============================================================
  Object.assign(App.soumissions, {
    'vente-ligne': f => {
      const d = Object.fromEntries(new FormData(f));
      try {
        const q = C.lireQuantite(d.qte);
        if (d.produit) {
          const p = App.etat().produits.find(x => x.id === d.produit);
          if (!p) throw new Error('Produit introuvable.');
          cart.devise = p.devise;
          cart.lignes.push({ produitId: p.id, libelle: p.nom, devise: p.devise, qte: q, prixUnit: p.prixVente });
        } else {
          const nom = String(d.libelle || '').trim();
          if (!nom) throw new Error('Donne un nom à l\'article.');
          const dev = cart.devise || d.devise || 'USD';
          cart.lignes.push({ produitId: null, libelle: nom, devise: dev, qte: q, prixUnit: L.lireMontant(d.prix) });
          cart.devise = dev;
        }
      } catch (err) { return App.montrerErreur(f, err.message); }
      dessinerPanier();
    },

    'vente-valider': async f => {
      if (!ecrit()) return;
      const d = Object.fromEntries(new FormData(f)), dev = cart.devise, total = totalPanier(), t = String(d.paye || '').trim();
      let paye;
      try { paye = t === '' ? total : (/^0([.,]0{1,2})?$/.test(t) ? 0 : L.lireMontant(t)); } catch (err) { return App.montrerErreur(f, err.message); }
      if (paye > total) return App.montrerErreur(f, 'Le montant payé dépasse le total de la vente.');
      const reste = total - paye, nouvelle = d.clientId === '__nouvelle';
      if (reste > 0 && !d.clientId) return App.montrerErreur(f, 'Il reste ' + fm(reste, dev) + ' à payer : choisis la personne qui doit le reste.');
      const e = App.etat();
      if (reste > 0 && d.clientId && !nouvelle) {
        const dep = C.depassePlafond(e, d.clientId, dev, reste);
        if (dep && !(await App.confirmer(App.nomClient(d.clientId) + ' devrait ' + fm(dep.apres, dev) + ' au total, plus que son plafond de ' + fm(dep.plafond, dev) + '. Vendre quand même ?', 'Vendre'))) return;
      }
      const manques = C.manquesDeStock(e, cart.lignes);
      if (manques.length && !(await App.confirmer('Stock insuffisant — ' + manques.join(' ; ') + '. Vendre quand même ? Le stock s\'arrêtera à 0.', 'Vendre'))) return;
      let vente = null;
      const err = App.transaction(() => {
        const et = App.etat();
        const clientId = nouvelle ? L.ajouterClient(et, { nom: d.nom, tel: '' }).id : (d.clientId || null);
        vente = C.ajouterVente(et, { date: d.date, lignes: cart.lignes, paye, clientId, echeance: d.echeance, permettreManque: manques.length > 0 });
      });
      if (err) return App.montrerErreur(f, err);
      cart = null; App.fermerModal(); App.render(); ouvrirDetailVente(vente.id);
    },

    'creer-depense': f => {
      if (!ecrit()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = App.transaction(() => C.ajouterDepense(App.etat(), d));
      if (err) return App.montrerErreur(f, err);
      App.fermerModal(); App.render();
    },

    'creer-produit': f => {
      if (!ecrit()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = App.transaction(() => C.ajouterProduit(App.etat(), d));
      if (err) return App.montrerErreur(f, err);
      App.fermerModal(); App.render();
    },
    'modifier-produit': f => {
      if (!ecrit()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = App.transaction(() => C.modifierProduit(App.etat(), f.dataset.id, d));
      if (err) return App.montrerErreur(f, err);
      ouvrirProduit(f.dataset.id); App.render();
    },
    'stock-ajouter': f => {
      if (!ecrit()) return;
      const err = App.transaction(() => C.ajouterStock(App.etat(), f.dataset.id, f.elements.qte.value));
      if (err) return App.montrerErreur(f, err);
      ouvrirProduit(f.dataset.id); App.render();
    },
    'stock-corriger': f => {
      if (!ecrit()) return;
      const err = App.transaction(() => C.corrigerStock(App.etat(), f.dataset.id, f.elements.qte.value));
      if (err) return App.montrerErreur(f, err);
      ouvrirProduit(f.dataset.id); App.render();
    },

    plafond: f => {
      if (!ecrit()) return;
      const d = Object.fromEntries(new FormData(f));
      const err = App.transaction(() => C.definirPlafond(App.etat(), f.dataset.id, d));
      if (err) return App.montrerErreur(f, err);
      App.fermerModal(); App.render();
    },

    boutique: f => {
      App.etat().reglages.boutique = String(new FormData(f).get('nom') || '').trim().slice(0, 40);
      App.sauver();
      const retour = f.querySelector('.doux.retour');
      if (retour) retour.textContent = 'Enregistré.';
    }
  });

  // Une nouvelle dette « on me doit » peut dépasser le plafond de la personne : on prévient avant d'enregistrer.
  const enregistrerDette = App.soumissions['enregistrer-dette'];
  App.soumissions['enregistrer-dette'] = async f => {
    const d = Object.fromEntries(new FormData(f));
    if (d.sens === 'creance' && d.clientId) {
      let dep = null;
      try { dep = C.depassePlafond(App.etat(), d.clientId, d.devise, L.lireMontant(d.montant)); } catch (e) { /* montant invalide : le formulaire normal le signalera */ }
      if (dep && !(await App.confirmer(App.nomClient(d.clientId) + ' devrait ' + fm(dep.apres, d.devise) + ' au total, plus que son plafond de ' + fm(dep.plafond, d.devise) + '. Enregistrer quand même ?', 'Enregistrer'))) return;
    }
    enregistrerDette(f);
  };

  // ============================================================
  //  Écrans existants, enrichis
  // ============================================================
  const segmentsDettes = actif => segments(actif, [['dettes', 'Dettes'], ['personnes', 'Personnes']], 'vue');

  const accueil = App.vues.accueil;
  App.vues.accueil = function (el) {
    accueil(el);
    const e = App.etat(), auj = App.aujourdhui(), r = C.rapport(e, auj, auj);
    let extra = '';
    const dv = DEV.filter(d => r[d].nbVentes > 0);
    if (dv.length) extra += '<div class="carte"><h2>Ventes du jour</h2>' + dv.map(d => ligneVal(r[d].nbVentes + ' vente' + (r[d].nbVentes > 1 ? 's' : ''), fm(r[d].ventes, d), 'creance')).join('') + '</div>';
    const bas = C.stockBas(e);
    if (bas.length) {
      extra += '<div class="carte"><h2>Stock à surveiller (' + bas.length + ')</h2>' + bas.slice(0, 4).map(p =>
        '<button class="liste-item" data-act="produit" data-id="' + h(p.id) + '"><div class="ligne"><strong>' + h(p.nom) + '</strong><span class="' + (p.stock === 0 ? 'retard' : 'dette') + '">' + (p.stock === 0 ? 'Épuisé' : qte(p.stock) + ' ' + h(p.unite)) + '</span></div></button>').join('') + '</div>';
    }
    if (extra) el.insertAdjacentHTML('beforeend', extra);
  };

  const dettes = App.vues.dettes;
  App.vues.dettes = function (el) {
    dettes(el);
    const n = C.relancesEnRetard(App.etat(), App.aujourdhui()).length;
    el.insertAdjacentHTML('afterbegin', segmentsDettes('dettes') + (n ? '<button class="btn second avec-icone" style="width:100%;margin-top:6px" data-act="relances">' + I('relance') + 'Relancer les retards (' + n + ')</button>' : ''));
  };

  const personnes = App.vues.personnes;
  App.vues.personnes = function (el) {
    personnes(el);
    el.insertAdjacentHTML('afterbegin', segmentsDettes('personnes'));
  };

  const plus = App.vues.plus;
  App.vues.plus = function (el) {
    plus(el);
    const cartes = el.querySelectorAll('.carte');
    if (cartes[0]) {
      cartes[0].insertAdjacentHTML('afterend', '<div class="carte"><h2>Ma boutique</h2><p class="doux">Ce nom apparaît en tête de tes reçus.</p>' +
        '<form data-submit="boutique"><label>Nom de ma boutique</label><input name="nom" maxlength="40" placeholder="ex. Chez Mama Neema" value="' + h(App.etat().reglages.boutique || '') + '"><button class="btn second" style="width:100%;margin-top:10px">Enregistrer</button><div class="doux retour" aria-live="polite"></div></form></div>');
    }
    const csv = el.querySelector('#btn-csv');
    if (csv) {
      csv.insertAdjacentHTML('afterend', '<button class="btn second" id="btn-csv-ventes">Exporter les ventes (tableau)</button>');
      el.querySelector('#btn-csv-ventes').addEventListener('click', () => App.fenetreExport('Ventes (tableau CSV)', C.exporterVentesCsv(App.etat())));
    }
  };
})();
