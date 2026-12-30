/* Logique « commerçant » : produits et stock, ventes, dépenses, rapports, plafond de crédit, relances, reçus.
   Aucun affichage ici : tout est testable avec Node (voir tests/commerce.test.js).
   Montants en CENTIMES (entiers). Quantités en CENTIÈMES d'unité (entiers) : 2,5 kg -> 250.
   Les devises (USD, CDF) ne sont JAMAIS converties entre elles : chaque vente a une seule devise. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.Commerce = factory(root.Logic);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  const DEVISES = L.DEVISES;
  /* Pas de catégorie « achat de marchandises » : ces achats sont comptés via le prix d'achat des produits,
     sinon on les compterait deux fois dans le bénéfice. */
  const CATEGORIES = ['Transport', 'Loyer ou taxe', 'Salaire', 'Électricité ou téléphone', 'Autre'];
  const QTE_MAX = 100000000; // 1 000 000 unités

  let compteur = 0;
  function nouvelId(prefixe) {
    compteur += 1;
    return prefixe + Date.now().toString(36) + compteur.toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }
  const vide = t => t == null || String(t).trim() === '';

  // ---------- Mise à jour des anciennes données ----------
  /* Une sauvegarde faite avant l'arrivée du stock et des ventes n'a pas ces listes : on les ajoute vides. */
  function migrer(etat) {
    if (!Array.isArray(etat.produits)) etat.produits = [];
    if (!Array.isArray(etat.ventes)) etat.ventes = [];
    if (!Array.isArray(etat.depenses)) etat.depenses = [];
    etat.reglages = etat.reglages || {};
    if (typeof etat.reglages.boutique !== 'string') etat.reglages.boutique = '';
    const entier = v => (Number.isInteger(v) && v > 0 ? v : 0);
    for (const c of etat.clients || []) {
      const p = c.plafond && typeof c.plafond === 'object' ? c.plafond : {};
      c.plafond = { USD: entier(p.USD), CDF: entier(p.CDF) };
    }
    etat.version = 2;
    return etat;
  }

  // ---------- Quantités ----------
  /* "2" -> 200 ; "1,5" -> 150. Refuse texte, négatif, plus de 2 décimales. */
  function lireQuantite(texte, options) {
    const propre = String(texte == null ? '' : texte).trim().replace(/\s+/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(propre)) throw new Error('Quantité invalide : écris un nombre (ex. 2 ou 1,5).');
    const c = Math.round(parseFloat(propre) * 100);
    if (c > QTE_MAX) throw new Error('Quantité trop grande.');
    if (c <= 0 && !(options && options.zeroOk)) throw new Error('La quantité doit être supérieure à zéro.');
    return c;
  }
  function formaterQuantite(c) {
    const entier = Math.floor(c / 100), reste = c % 100;
    return reste === 0 ? String(entier) : entier + ',' + String(reste).padStart(2, '0').replace(/0$/, '');
  }
  const totalLigne = (prixUnit, qte) => Math.round(prixUnit * qte / 100);

  // ---------- Produits et stock ----------
  function lireChampsProduit(d) {
    const nom = String(d.nom || '').trim();
    if (nom.length < 2) throw new Error('Le nom du produit doit avoir au moins 2 lettres.');
    if (!DEVISES.includes(d.devise)) throw new Error('Devise inconnue.');
    return {
      nom,
      unite: String(d.unite || '').trim().slice(0, 12) || 'pièce',
      devise: d.devise,
      prixVente: L.lireMontant(d.prixVente),
      prixAchat: vide(d.prixAchat) ? 0 : L.lireMontant(d.prixAchat),
      stock: vide(d.stock) ? 0 : lireQuantite(d.stock, { zeroOk: true }),
      seuil: vide(d.seuil) ? 0 : lireQuantite(d.seuil, { zeroOk: true })
    };
  }
  const memeNom = (etat, nom, sauf) => etat.produits.some(p => p.id !== sauf && p.nom.toLowerCase() === nom.toLowerCase());

  function ajouterProduit(etat, d) {
    const champs = lireChampsProduit(d);
    if (memeNom(etat, champs.nom)) throw new Error('Ce produit existe déjà.');
    const p = Object.assign({ id: nouvelId('pr') }, champs);
    etat.produits.push(p);
    return p;
  }
  function modifierProduit(etat, id, d) {
    const p = etat.produits.find(x => x.id === id);
    if (!p) throw new Error('Produit introuvable.');
    const champs = lireChampsProduit(d);
    if (memeNom(etat, champs.nom, id)) throw new Error('Un autre produit porte déjà ce nom.');
    Object.assign(p, champs);
    return p;
  }
  function supprimerProduit(etat, id) {
    etat.produits = etat.produits.filter(p => p.id !== id); // les ventes passées gardent leur propre copie du nom et du prix
  }
  function ajouterStock(etat, id, qteTexte) {
    const p = etat.produits.find(x => x.id === id);
    if (!p) throw new Error('Produit introuvable.');
    const q = lireQuantite(qteTexte);
    if (p.stock + q > QTE_MAX) throw new Error('Quantité trop grande.');
    p.stock += q;
    return p;
  }
  /* Inventaire : on remplace le stock par ce qu'on a vraiment compté (0 permis). */
  function corrigerStock(etat, id, qteTexte) {
    const p = etat.produits.find(x => x.id === id);
    if (!p) throw new Error('Produit introuvable.');
    p.stock = lireQuantite(qteTexte, { zeroOk: true });
    return p;
  }
  const stockBas = etat => etat.produits.filter(p => p.stock <= p.seuil)
    .sort((a, b) => a.stock - b.stock || a.nom.localeCompare(b.nom, 'fr'));
  /* Valeur du stock, par devise : au prix d'achat et au prix de vente. */
  function valeurStock(etat) {
    const v = { USD: { achat: 0, vente: 0 }, CDF: { achat: 0, vente: 0 } };
    for (const p of etat.produits) {
      v[p.devise].achat += totalLigne(p.prixAchat, p.stock);
      v[p.devise].vente += totalLigne(p.prixVente, p.stock);
    }
    return v;
  }

  // ---------- Ventes ----------
  /* Une ligne du panier : { produitId | null, libelle, devise, qte (centièmes), prixUnit (centimes) }.
     Pour un produit du stock, nom, devise et prix d'achat sont relus dans la fiche du produit. */
  function preparerLignes(etat, lignes) {
    if (!Array.isArray(lignes) || lignes.length === 0) throw new Error('Ajoute au moins un article.');
    let devise = null;
    const prets = lignes.map(l => {
      if (!Number.isInteger(l.qte) || l.qte <= 0 || l.qte > QTE_MAX) throw new Error('Quantité invalide.');
      if (!Number.isInteger(l.prixUnit) || l.prixUnit <= 0) throw new Error('Prix invalide.');
      let libelle = String(l.libelle || '').trim(), dev = l.devise, cout = 0;
      if (l.produitId) {
        const p = etat.produits.find(x => x.id === l.produitId);
        if (!p) throw new Error('Un produit de la vente n\'existe plus.');
        libelle = p.nom; dev = p.devise; cout = p.prixAchat;
      }
      if (!libelle) throw new Error('Donne un nom à l\'article.');
      if (!DEVISES.includes(dev)) throw new Error('Devise inconnue.');
      if (devise && dev !== devise) throw new Error('Une vente ne peut pas mélanger dollars et francs : fais deux ventes.');
      devise = dev;
      return { produitId: l.produitId || null, libelle: libelle.slice(0, 60), qte: l.qte, prixUnit: l.prixUnit, coutUnit: cout, total: totalLigne(l.prixUnit, l.qte), cout: totalLigne(cout, l.qte), retire: 0 };
    });
    return { devise, prets };
  }
  /* Quantités demandées en trop par rapport au stock : renvoie une liste de phrases (vide si tout va bien). */
  function manquesDeStock(etat, lignes) {
    const demande = {};
    for (const l of lignes) if (l.produitId) demande[l.produitId] = (demande[l.produitId] || 0) + l.qte;
    const msgs = [];
    for (const id of Object.keys(demande)) {
      const p = etat.produits.find(x => x.id === id);
      if (p && demande[id] > p.stock) msgs.push(p.nom + ' : il reste ' + formaterQuantite(p.stock) + ' ' + p.unite + ', tu en vends ' + formaterQuantite(demande[id]));
    }
    return msgs;
  }

  /* d : { date, lignes, paye (centimes, 0..total), clientId, echeance, permettreManque }
     Si tout n'est pas payé, le reste devient une dette « on me doit » liée à la personne choisie. */
  function ajouterVente(etat, d) {
    const { devise, prets } = preparerLignes(etat, d.lignes);
    const total = prets.reduce((s, l) => s + l.total, 0);
    if (!Number.isSafeInteger(total) || total <= 0) throw new Error('Le total de la vente est invalide.');
    const paye = d.paye == null ? total : d.paye;
    if (!Number.isInteger(paye) || paye < 0) throw new Error('Montant payé invalide.');
    if (paye > total) throw new Error('Le montant payé dépasse le total de la vente.');
    const reste = total - paye;
    if (reste > 0 && !etat.clients.some(c => c.id === d.clientId)) throw new Error('Pour une vente à crédit, choisis la personne qui doit le reste.');
    if (!d.permettreManque) {
      const manques = manquesDeStock(etat, prets);
      if (manques.length) throw new Error('Stock insuffisant — ' + manques.join(' ; '));
    }
    // Tout est vérifié : on modifie maintenant.
    for (const l of prets) {
      if (!l.produitId) continue;
      const p = etat.produits.find(x => x.id === l.produitId);
      const retire = Math.min(p.stock, l.qte);
      p.stock -= retire; l.retire = retire;
    }
    let operationId = null;
    if (reste > 0) {
      const resume = prets.map(l => formaterQuantite(l.qte) + ' ' + l.libelle).join(', ');
      const op = L.ajouterOperation(etat, {
        clientId: d.clientId, sens: 'creance', devise, montant: reste, date: d.date, echeance: d.echeance || null,
        motif: ('Vente : ' + resume).slice(0, 80)
      });
      operationId = op.id;
    }
    const vente = { id: nouvelId('v'), date: d.date, devise, clientId: d.clientId || null, lignes: prets, total, paye, operationId };
    etat.ventes.push(vente);
    return vente;
  }

  /* Reste à payer d'une vente (relu dans la dette liée, donc à jour des remboursements). */
  function resteVente(etat, v) {
    if (!v.operationId) return 0;
    const op = etat.operations.find(o => o.id === v.operationId);
    return op ? L.solde(op) : 0;
  }

  /* Annule une vente : le stock revient, la dette liée disparaît. Refusé si la dette a déjà reçu des paiements. */
  function annulerVente(etat, id) {
    const v = etat.ventes.find(x => x.id === id);
    if (!v) throw new Error('Vente introuvable.');
    const op = v.operationId && etat.operations.find(o => o.id === v.operationId);
    if (op && op.paiements.length) throw new Error('Des paiements sont déjà enregistrés sur la dette de cette vente. Supprime-les d\'abord.');
    if (op) etat.operations = etat.operations.filter(o => o.id !== op.id);
    for (const l of v.lignes) {
      const p = l.produitId && etat.produits.find(x => x.id === l.produitId);
      if (p) p.stock += l.retire;
    }
    etat.ventes = etat.ventes.filter(x => x.id !== id);
  }

  // ---------- Dépenses ----------
  function ajouterDepense(etat, d) {
    if (!CATEGORIES.includes(d.categorie)) throw new Error('Choisis une catégorie.');
    if (!DEVISES.includes(d.devise)) throw new Error('Devise inconnue.');
    if (!d.date) throw new Error('Choisis une date.');
    const dep = { id: nouvelId('d'), date: d.date, categorie: d.categorie, libelle: String(d.libelle || '').trim().slice(0, 60), devise: d.devise, montant: L.lireMontant(d.montant) };
    etat.depenses.push(dep);
    return dep;
  }
  function supprimerDepense(etat, id) { etat.depenses = etat.depenses.filter(d => d.id !== id); }

  // ---------- Rapports ----------
  function ajouterJours(date, n) {
    const [a, m, j] = date.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
  }
  /* 'jour' | '7j' | '30j' | 'mois' -> { debut, fin } (dates AAAA-MM-JJ incluses). */
  function periode(nom, aujourdhui) {
    if (nom === 'jour') return { debut: aujourdhui, fin: aujourdhui };
    if (nom === '7j') return { debut: ajouterJours(aujourdhui, -6), fin: aujourdhui };
    if (nom === '30j') return { debut: ajouterJours(aujourdhui, -29), fin: aujourdhui };
    if (nom === 'mois') return { debut: aujourdhui.slice(0, 8) + '01', fin: aujourdhui };
    throw new Error('Période inconnue.');
  }
  const dans = (date, debut, fin) => date >= debut && date <= fin;

  /* Par devise : ventes, part à crédit, coût des marchandises vendues, dépenses, bénéfice estimé, remboursements reçus.
     bénéfice estimé = ventes − coût des marchandises − dépenses (un article sans prix d'achat compte pour un coût nul). */
  function rapport(etat, debut, fin) {
    const r = {};
    for (const d of DEVISES) r[d] = { nbVentes: 0, ventes: 0, credit: 0, cout: 0, depenses: 0, benefice: 0, remboursementsRecus: 0 };
    for (const v of etat.ventes) {
      if (!dans(v.date, debut, fin)) continue;
      const x = r[v.devise];
      x.nbVentes += 1; x.ventes += v.total; x.credit += v.total - v.paye;
      x.cout += v.lignes.reduce((s, l) => s + l.cout, 0);
    }
    for (const dep of etat.depenses) if (dans(dep.date, debut, fin)) r[dep.devise].depenses += dep.montant;
    for (const op of etat.operations) {
      if (op.sens !== 'creance') continue;
      for (const p of op.paiements) if (dans(p.date, debut, fin)) r[op.devise].remboursementsRecus += p.montant;
    }
    for (const d of DEVISES) r[d].benefice = r[d].ventes - r[d].cout - r[d].depenses;
    return r;
  }
  /* Articles les plus vendus sur la période, par devise, classés par chiffre d'affaires. */
  function topProduits(etat, debut, fin, n) {
    const out = { USD: {}, CDF: {} };
    for (const v of etat.ventes) {
      if (!dans(v.date, debut, fin)) continue;
      for (const l of v.lignes) {
        const cle = l.libelle.toLowerCase();
        const x = out[v.devise][cle] || (out[v.devise][cle] = { libelle: l.libelle, qte: 0, total: 0 });
        x.qte += l.qte; x.total += l.total;
      }
    }
    const res = {};
    for (const d of DEVISES) res[d] = Object.values(out[d]).sort((a, b) => b.total - a.total).slice(0, n || 5);
    return res;
  }
  /* Ceux qui me doivent le plus (restes des dettes « on me doit »), par devise. */
  function plusGrosDebiteurs(etat, n) {
    const somme = { USD: {}, CDF: {} };
    for (const op of etat.operations) {
      if (op.sens !== 'creance') continue;
      const s = L.solde(op);
      if (s > 0) somme[op.devise][op.clientId] = (somme[op.devise][op.clientId] || 0) + s;
    }
    const res = {};
    for (const d of DEVISES) {
      res[d] = Object.keys(somme[d]).map(id => {
        const c = etat.clients.find(x => x.id === id);
        return { clientId: id, nom: c ? c.nom : '(supprimé)', montant: somme[d][id] };
      }).sort((a, b) => b.montant - a.montant).slice(0, n || 5);
    }
    return res;
  }

  // ---------- Plafond de crédit ----------
  /* USD / CDF : texte ("50") ou vide (= pas de plafond). */
  function definirPlafond(etat, clientId, d) {
    const c = etat.clients.find(x => x.id === clientId);
    if (!c) throw new Error('Personne introuvable.');
    c.plafond = { USD: vide(d.USD) ? 0 : L.lireMontant(d.USD), CDF: vide(d.CDF) ? 0 : L.lireMontant(d.CDF) };
    return c.plafond;
  }
  function creanceClient(etat, clientId, devise) {
    return etat.operations.filter(o => o.clientId === clientId && o.sens === 'creance' && o.devise === devise).reduce((s, o) => s + L.solde(o), 0);
  }
  /* Si on ajoute `montant` à ce que la personne doit déjà, dépasse-t-on son plafond ? null si non. */
  function depassePlafond(etat, clientId, devise, montant) {
    const c = etat.clients.find(x => x.id === clientId);
    const plafond = c && c.plafond ? c.plafond[devise] || 0 : 0;
    if (!plafond) return null;
    const apres = creanceClient(etat, clientId, devise) + montant;
    return apres > plafond ? { plafond, apres } : null;
  }

  // ---------- Relances groupées ----------
  function relancesEnRetard(etat, aujourdhui) {
    return etat.operations.filter(o => o.sens === 'creance' && L.estEnRetard(o, aujourdhui)).map(o => {
      const c = etat.clients.find(x => x.id === o.clientId);
      return { opId: o.id, nom: c ? c.nom : '(supprimé)', tel: c ? c.tel : '', reste: L.solde(o), devise: o.devise, echeance: o.echeance, message: L.messageRappel(etat, o, aujourdhui) };
    }).sort((a, b) => (a.echeance < b.echeance ? -1 : 1));
  }

  // ---------- Reçus (texte à envoyer par WhatsApp ou SMS) ----------
  function texteRecuVente(etat, v, boutique) {
    const reste = resteVente(etat, v);
    const lignes = v.lignes.map(l => '- ' + formaterQuantite(l.qte) + ' x ' + l.libelle + ' : ' + L.formaterMontant(l.total, v.devise));
    const out = [(boutique ? boutique + ' — ' : '') + 'Reçu de vente du ' + v.date].concat(lignes);
    out.push('Total : ' + L.formaterMontant(v.total, v.devise));
    out.push('Payé : ' + L.formaterMontant(v.paye, v.devise));
    if (reste > 0) out.push('Reste à payer : ' + L.formaterMontant(reste, v.devise));
    out.push('Merci pour ta confiance !');
    return out.join('\n');
  }
  function texteRecuPaiement(etat, op, paiement, boutique) {
    const c = etat.clients.find(x => x.id === op.clientId);
    const reste = L.solde(op);
    const out = [(boutique ? boutique + ' — ' : '') + 'Reçu de paiement du ' + paiement.date, c ? 'De : ' + c.nom : null];
    if (op.motif) out.push('Pour : ' + op.motif);
    out.push('Montant reçu : ' + L.formaterMontant(paiement.montant, op.devise));
    out.push(reste > 0 ? 'Reste à payer : ' + L.formaterMontant(reste, op.devise) : 'Dette entièrement réglée.');
    out.push('Merci !');
    return out.filter(Boolean).join('\n');
  }

  // ---------- Sauvegarde ----------
  /* Relit les parties « commerce » d'une sauvegarde. Une ancienne sauvegarde (sans stock) donne des listes vides. */
  function importerCommerce(texte) {
    const d = typeof texte === 'string' ? JSON.parse(texte) : texte;
    const liste = x => (x === undefined ? [] : x);
    const produits = liste(d.produits), ventes = liste(d.ventes), depenses = liste(d.depenses);
    if (![produits, ventes, depenses].every(Array.isArray)) throw new Error('Sauvegarde invalide : stock, ventes ou dépenses mal formés.');
    const ent = v => Number.isInteger(v) && v >= 0;
    for (const p of produits) {
      if (!p || !p.id || typeof p.nom !== 'string' || !DEVISES.includes(p.devise) || !ent(p.prixVente) || !ent(p.prixAchat) || !ent(p.stock) || !ent(p.seuil)) throw new Error('Sauvegarde invalide : un produit est mal formé.');
    }
    for (const v of ventes) {
      const ok = v && v.id && DEVISES.includes(v.devise) && Number.isInteger(v.total) && v.total > 0 && ent(v.paye) && v.paye <= v.total && Array.isArray(v.lignes) && v.lignes.length > 0
        && v.lignes.every(l => l && typeof l.libelle === 'string' && Number.isInteger(l.qte) && l.qte > 0 && ent(l.prixUnit) && ent(l.total) && ent(l.cout) && ent(l.retire));
      if (!ok) throw new Error('Sauvegarde invalide : une vente est mal formée.');
    }
    for (const x of depenses) {
      if (!x || !x.id || !CATEGORIES.includes(x.categorie) || !DEVISES.includes(x.devise) || !Number.isInteger(x.montant) || x.montant <= 0) throw new Error('Sauvegarde invalide : une dépense est mal formée.');
    }
    return { produits, ventes, depenses };
  }

  function exporterVentesCsv(etat) {
    const echap = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lignes = [['Date', 'Article', 'Quantite', 'Prix unitaire', 'Total ligne', 'Devise', 'Total vente', 'Paye', 'Personne'].join(',')];
    for (const v of etat.ventes) {
      const c = etat.clients.find(x => x.id === v.clientId);
      for (const l of v.lignes) {
        lignes.push([v.date, echap(l.libelle), (l.qte / 100).toFixed(2), (l.prixUnit / 100).toFixed(2), (l.total / 100).toFixed(2), v.devise, (v.total / 100).toFixed(2), (v.paye / 100).toFixed(2), echap(c ? c.nom : '')].join(','));
      }
    }
    return lignes.join('\n');
  }

  return {
    CATEGORIES, migrer, lireQuantite, formaterQuantite, totalLigne,
    ajouterProduit, modifierProduit, supprimerProduit, ajouterStock, corrigerStock, stockBas, valeurStock,
    manquesDeStock, ajouterVente, resteVente, annulerVente, ajouterDepense, supprimerDepense,
    ajouterJours, periode, rapport, topProduits, plusGrosDebiteurs,
    definirPlafond, creanceClient, depassePlafond, relancesEnRetard,
    texteRecuVente, texteRecuPaiement, importerCommerce, exporterVentesCsv
  };
});
