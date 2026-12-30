/* Logique des dettes, sans aucun affichage : facile à tester.
   Tous les montants sont stockés en CENTIMES (entiers) pour éviter les erreurs de virgule.
   sens : 'creance' = on me doit de l'argent ; 'dette' = je dois de l'argent. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEVISES = ['USD', 'CDF'];
  const SENS = ['creance', 'dette'];

  function etatVide(maintenant) {
    return {
      version: 2,
      clients: [], operations: [],
      produits: [], ventes: [], depenses: [], // stock, caisse et dépenses (voir commerce.js)
      reglages: { installeLe: maintenant, licenceJusquau: 0, codesUtilises: [], idAppareil: '', pinHash: '', boutique: '' }
    };
  }

  let compteur = 0;
  function nouvelId(prefixe) {
    compteur += 1;
    return prefixe + Date.now().toString(36) + compteur.toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }

  // --- Montants ---
  /* "12,5" -> 1250 ; "1 000" -> 100000. Refuse vide, négatif, zéro, texte. */
  function lireMontant(texte) {
    const propre = String(texte == null ? '' : texte).trim().replace(/\s+/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(propre)) {
      throw new Error('Montant invalide : écris un nombre positif (ex. 12,50).');
    }
    const centimes = Math.round(parseFloat(propre) * 100);
    if (centimes <= 0) throw new Error('Le montant doit être supérieur à zéro.');
    return centimes;
  }

  function formaterMontant(centimes, devise) {
    const negatif = centimes < 0;
    const abs = Math.abs(centimes);
    const entier = Math.floor(abs / 100);
    const reste = abs % 100;
    const partieEntiere = String(entier).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const decimales = reste === 0 && devise === 'CDF' ? '' : ',' + String(reste).padStart(2, '0');
    const symbole = devise === 'USD' ? '$' : 'FC';
    return (negatif ? '-' : '') + partieEntiere + decimales + ' ' + symbole;
  }

  // --- Clients ---
  function ajouterClient(etat, { nom, tel, note }) {
    const n = String(nom || '').trim();
    if (n.length < 2) throw new Error('Le nom doit avoir au moins 2 lettres.');
    if (etat.clients.some(c => c.nom.toLowerCase() === n.toLowerCase())) {
      throw new Error('Cette personne existe déjà dans ton carnet.');
    }
    const client = { id: nouvelId('c'), nom: n, tel: String(tel || '').trim(), note: String(note || '').trim() };
    etat.clients.push(client);
    return client;
  }

  function modifierClient(etat, clientId, { nom, tel, note }) {
    const client = etat.clients.find(c => c.id === clientId);
    if (!client) throw new Error('Personne introuvable.');
    const n = String(nom || '').trim();
    if (n.length < 2) throw new Error('Le nom doit avoir au moins 2 lettres.');
    if (etat.clients.some(c => c.id !== clientId && c.nom.toLowerCase() === n.toLowerCase())) {
      throw new Error('Une autre personne porte déjà ce nom.');
    }
    client.nom = n; client.tel = String(tel || '').trim(); client.note = String(note || '').trim();
    return client;
  }

  function supprimerClient(etat, clientId) {
    if (etat.operations.some(o => o.clientId === clientId)) {
      throw new Error('Impossible : cette personne a encore des dettes enregistrées. Supprime-les d\'abord.');
    }
    etat.clients = etat.clients.filter(c => c.id !== clientId);
  }

  // --- Opérations (dettes) ---
  function ajouterOperation(etat, d) {
    if (!etat.clients.some(c => c.id === d.clientId)) throw new Error('Personne introuvable.');
    if (!SENS.includes(d.sens)) throw new Error('Choisis : on me doit, ou je dois.');
    if (!DEVISES.includes(d.devise)) throw new Error('Devise inconnue.');
    const montant = typeof d.montant === 'number' ? d.montant : lireMontant(d.montant);
    if (!Number.isInteger(montant) || montant <= 0) throw new Error('Montant invalide.');
    if (d.echeance && d.echeance < d.date) throw new Error('L\'échéance ne peut pas être avant la date de la dette.');
    const op = {
      id: nouvelId('o'), clientId: d.clientId, sens: d.sens, devise: d.devise, montant,
      date: d.date, echeance: d.echeance || null, motif: String(d.motif || '').trim(), paiements: []
    };
    etat.operations.push(op);
    return op;
  }

  const totalPaye = op => op.paiements.reduce((s, p) => s + p.montant, 0);
  const solde = op => op.montant - totalPaye(op);
  const estSoldee = op => solde(op) === 0;
  /* En retard = échéance dépassée ET reste de l'argent à payer. Dates au format AAAA-MM-JJ. */
  const estEnRetard = (op, aujourdhui) => !!op.echeance && !estSoldee(op) && op.echeance < aujourdhui;

  function ajouterPaiement(etat, opId, montantTexteOuCentimes, date, note) {
    const op = etat.operations.find(o => o.id === opId);
    if (!op) throw new Error('Dette introuvable.');
    const montant = typeof montantTexteOuCentimes === 'number' ? montantTexteOuCentimes : lireMontant(montantTexteOuCentimes);
    if (montant > solde(op)) {
      throw new Error('Ce paiement dépasse ce qui reste à payer (' + formaterMontant(solde(op), op.devise) + ').');
    }
    const p = { id: nouvelId('p'), montant, date, note: String(note || '').trim() };
    op.paiements.push(p);
    return p;
  }

  function supprimerPaiement(etat, opId, paiementId) {
    const op = etat.operations.find(o => o.id === opId);
    if (!op) throw new Error('Dette introuvable.');
    op.paiements = op.paiements.filter(p => p.id !== paiementId);
  }

  function supprimerOperation(etat, opId) {
    etat.operations = etat.operations.filter(o => o.id !== opId);
  }

  // --- Totaux ---
  /* Retourne { creance: {USD, CDF}, dette: {USD, CDF}, retard: nombre } (soldes restants, en centimes). */
  function totaux(etat, aujourdhui) {
    const t = { creance: { USD: 0, CDF: 0 }, dette: { USD: 0, CDF: 0 }, retard: 0 };
    for (const op of etat.operations) {
      t[op.sens][op.devise] += solde(op);
      if (estEnRetard(op, aujourdhui)) t.retard += 1;
    }
    return t;
  }

  /* Solde net d'un client par devise : positif = il me doit, négatif = je lui dois. */
  function soldeClient(etat, clientId) {
    const net = { USD: 0, CDF: 0 };
    for (const op of etat.operations) {
      if (op.clientId !== clientId) continue;
      net[op.devise] += (op.sens === 'creance' ? 1 : -1) * solde(op);
    }
    return net;
  }

  // --- Rappel (SMS / WhatsApp) ---
  function messageRappel(etat, op, aujourdhui) {
    const client = etat.clients.find(c => c.id === op.clientId);
    const nom = client ? client.nom : '';
    const reste = formaterMontant(solde(op), op.devise);
    const motif = op.motif ? ' (' + op.motif + ')' : '';
    if (op.sens === 'creance') {
      const retard = estEnRetard(op, aujourdhui) ? ' Le délai prévu était le ' + op.echeance + '.' : '';
      return 'Bonjour ' + nom + ', petit rappel : il reste ' + reste + ' à me rembourser' + motif + '.' + retard + ' Merci !';
    }
    return 'Bonjour ' + nom + ', je te confirme que je te dois encore ' + reste + motif + '. Je te règle bientôt.';
  }

  // --- Sauvegarde ---
  function exporterJson(etat) {
    const copie = JSON.parse(JSON.stringify(etat));
    delete copie.reglages; // la sauvegarde contient les dettes, pas la licence ni le code PIN
    return JSON.stringify(copie, null, 2);
  }

  function importerJson(texte) {
    let d;
    try { d = JSON.parse(texte); } catch (e) { throw new Error('Fichier illisible : ce n\'est pas une sauvegarde valide.'); }
    if (!d || !Array.isArray(d.clients) || !Array.isArray(d.operations)) {
      throw new Error('Sauvegarde incomplète : clients ou dettes manquants.');
    }
    const ids = new Set(d.clients.map(c => c.id));
    for (const c of d.clients) {
      if (!c.id || typeof c.nom !== 'string') throw new Error('Sauvegarde invalide : un client est mal formé.');
    }
    for (const o of d.operations) {
      const ok = o && ids.has(o.clientId) && SENS.includes(o.sens) && DEVISES.includes(o.devise)
        && Number.isInteger(o.montant) && o.montant > 0 && Array.isArray(o.paiements)
        && o.paiements.every(p => Number.isInteger(p.montant) && p.montant > 0)
        && o.paiements.reduce((s, p) => s + p.montant, 0) <= o.montant;
      if (!ok) throw new Error('Sauvegarde invalide : une dette est mal formée.');
    }
    return { clients: d.clients, operations: d.operations };
  }

  function exporterCsv(etat) {
    const echap = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lignes = [['Personne', 'Sens', 'Devise', 'Montant', 'Paye', 'Reste', 'Date', 'Echeance', 'Motif'].join(',')];
    for (const op of etat.operations) {
      const c = etat.clients.find(x => x.id === op.clientId);
      lignes.push([
        echap(c ? c.nom : ''), op.sens === 'creance' ? 'On me doit' : 'Je dois', op.devise,
        (op.montant / 100).toFixed(2), (totalPaye(op) / 100).toFixed(2), (solde(op) / 100).toFixed(2),
        op.date, op.echeance || '', echap(op.motif)
      ].join(','));
    }
    return lignes.join('\n');
  }

  return {
    DEVISES, etatVide, lireMontant, formaterMontant, ajouterClient, modifierClient, supprimerClient, ajouterOperation,
    totalPaye, solde, estSoldee, estEnRetard, ajouterPaiement, supprimerPaiement, supprimerOperation,
    totaux, soldeClient, messageRappel, exporterJson, importerJson, exporterCsv
  };
});
