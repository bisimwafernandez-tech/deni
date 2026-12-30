const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const WWW = path.join(__dirname, '../app/src/main/assets/www');
const L = require(path.join(WWW, 'logic.js'));
const C = require(path.join(WWW, 'commerce.js'));

function boutique() {
  const e = C.migrer(L.etatVide(0));
  const sucre = C.ajouterProduit(e, { nom: 'Sucre', unite: 'kg', devise: 'USD', prixVente: '2', prixAchat: '1,5', stock: '10', seuil: '3' });
  const savon = C.ajouterProduit(e, { nom: 'Savon', devise: 'CDF', prixVente: '1500', prixAchat: '1000', stock: '20', seuil: '5' });
  const neema = L.ajouterClient(e, { nom: 'Neema' });
  return { e, sucre, savon, neema };
}
const ligne = (p, qte) => ({ produitId: p.id, qte, prixUnit: p.prixVente });

test('quantités : lecture, affichage, refus', () => {
  assert.equal(C.lireQuantite('2'), 200);
  assert.equal(C.lireQuantite('1,5'), 150);
  assert.equal(C.formaterQuantite(150), '1,5');
  assert.equal(C.formaterQuantite(205), '2,05');
  assert.equal(C.formaterQuantite(300), '3');
  for (const mauvais of ['', '0', '-1', 'abc', '1,234', '1e3', '999999999']) {
    assert.throws(() => C.lireQuantite(mauvais), undefined, 'devrait refuser : ' + mauvais);
  }
  assert.equal(C.lireQuantite('0', { zeroOk: true }), 0);
  assert.equal(C.totalLigne(200, 250), 500); // 2,00 $ x 2,5 = 5,00 $
});

test('produits : création, doublons, modification, stock', () => {
  const { e, sucre } = boutique();
  assert.equal(sucre.stock, 1000);
  assert.equal(sucre.prixAchat, 150);
  assert.throws(() => C.ajouterProduit(e, { nom: 'sucre', devise: 'USD', prixVente: '2' }), /existe déjà/);
  assert.throws(() => C.ajouterProduit(e, { nom: 'X', devise: 'USD', prixVente: '2' }), /2 lettres/);
  assert.throws(() => C.ajouterProduit(e, { nom: 'Riz', devise: 'EUR', prixVente: '2' }), /Devise/);
  assert.throws(() => C.ajouterProduit(e, { nom: 'Riz', devise: 'USD', prixVente: '0' }), /supérieur à zéro/);
  C.ajouterStock(e, sucre.id, '5');
  assert.equal(sucre.stock, 1500);
  C.corrigerStock(e, sucre.id, '0');
  assert.equal(sucre.stock, 0);
  C.modifierProduit(e, sucre.id, { nom: 'Sucre blanc', unite: 'kg', devise: 'USD', prixVente: '2,5' });
  assert.equal(sucre.prixVente, 250);
  assert.equal(sucre.prixAchat, 0);
});

test('vente comptant : stock diminué, pas de dette', () => {
  const { e, sucre } = boutique();
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 250)] });
  assert.equal(v.total, 500);
  assert.equal(v.paye, 500);
  assert.equal(v.operationId, null);
  assert.equal(sucre.stock, 750);
  assert.equal(e.operations.length, 0);
  assert.equal(v.lignes[0].cout, 375); // 1,50 x 2,5
});

test('vente à crédit : le reste devient une dette liée', () => {
  const { e, sucre, neema } = boutique();
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 400)], paye: 300, clientId: neema.id, echeance: '2026-12-20' });
  assert.equal(v.total, 800);
  assert.equal(e.operations.length, 1);
  const op = e.operations[0];
  assert.equal(op.sens, 'creance');
  assert.equal(op.montant, 500);
  assert.equal(op.echeance, '2026-12-20');
  assert.match(op.motif, /^Vente : 4 Sucre/);
  assert.equal(C.resteVente(e, v), 500);
  L.ajouterPaiement(e, op.id, 200, '2026-12-11');
  assert.equal(C.resteVente(e, v), 300);
});

test('vente : refus des cas invalides, sans rien modifier', () => {
  const { e, sucre, savon, neema } = boutique();
  const avant = JSON.stringify(e);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [] }), /au moins un article/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [ligne(sucre, 100), ligne(savon, 100)] }), /mélanger/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [ligne(sucre, 100)], paye: 999 }), /dépasse/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [ligne(sucre, 100)], paye: 50 }), /choisis la personne/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [ligne(sucre, 100)], paye: -1 }), /invalide/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [{ produitId: null, libelle: '', devise: 'USD', qte: 100, prixUnit: 100 }] }), /nom à l'article/);
  assert.throws(() => C.ajouterVente(e, { date: 'x', lignes: [ligne(sucre, 5000)] }), /Stock insuffisant/);
  assert.equal(JSON.stringify(e), avant, 'aucune modification en cas d\'erreur');
  assert.ok(neema);
});

test('vente : stock insuffisant accepté si on le confirme, le stock s\'arrête à zéro', () => {
  const { e, sucre } = boutique();
  const l = [ligne(sucre, 1500)];
  assert.equal(C.manquesDeStock(e, l).length, 1);
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: l, permettreManque: true });
  assert.equal(sucre.stock, 0);
  assert.equal(v.lignes[0].retire, 1000);
  C.annulerVente(e, v.id);
  assert.equal(sucre.stock, 1000, 'on ne rend que ce qui avait vraiment été retiré');
});

test('vente : article libre (hors stock) et deux lignes du même produit', () => {
  const { e, sucre } = boutique();
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: [
    { produitId: null, libelle: 'Sachet', devise: 'USD', qte: 300, prixUnit: 10 },
    ligne(sucre, 200), ligne(sucre, 300)
  ] });
  assert.equal(v.total, 30 + 400 + 600);
  assert.equal(sucre.stock, 500);
  assert.equal(C.manquesDeStock(e, [ligne(sucre, 300), ligne(sucre, 300)]).length, 1);
});

test('annuler une vente : stock rendu, dette supprimée ; refusé si déjà remboursée', () => {
  const { e, sucre, neema } = boutique();
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 200)], paye: 0, clientId: neema.id });
  assert.equal(sucre.stock, 800);
  const op = e.operations[0];
  L.ajouterPaiement(e, op.id, 100, '2026-12-11');
  assert.throws(() => C.annulerVente(e, v.id), /paiements/);
  assert.equal(e.ventes.length, 1);
  L.supprimerPaiement(e, op.id, op.paiements[0].id);
  C.annulerVente(e, v.id);
  assert.equal(sucre.stock, 1000);
  assert.equal(e.operations.length, 0);
  assert.equal(e.ventes.length, 0);
});

test('stock bas et valeur du stock', () => {
  const { e, sucre, savon } = boutique();
  assert.equal(C.stockBas(e).length, 0);
  C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 800)] }); // reste 2 kg <= seuil 3
  assert.deepEqual(C.stockBas(e).map(p => p.nom), ['Sucre']);
  const val = C.valeurStock(e);
  assert.equal(val.USD.achat, 300);   // 2 kg x 1,50 $
  assert.equal(val.USD.vente, 400);
  assert.equal(val.CDF.vente, 20 * 1500 * 100);
  assert.ok(savon);
});

test('dépenses : validation', () => {
  const { e } = boutique();
  C.ajouterDepense(e, { date: '2026-12-10', categorie: 'Transport', libelle: 'Moto', devise: 'CDF', montant: '2000' });
  assert.equal(e.depenses[0].montant, 200000);
  assert.throws(() => C.ajouterDepense(e, { date: '2026-12-10', categorie: 'Achat de marchandises', devise: 'USD', montant: '5' }), /catégorie/);
  assert.throws(() => C.ajouterDepense(e, { date: '2026-12-10', categorie: 'Autre', devise: 'USD', montant: '0' }), /zéro/);
  C.supprimerDepense(e, e.depenses[0].id);
  assert.equal(e.depenses.length, 0);
});

test('périodes', () => {
  assert.deepEqual(C.periode('jour', '2026-12-10'), { debut: '2026-12-10', fin: '2026-12-10' });
  assert.deepEqual(C.periode('7j', '2026-12-10'), { debut: '2026-12-04', fin: '2026-12-10' });
  assert.deepEqual(C.periode('30j', '2026-12-10'), { debut: '2026-11-11', fin: '2026-12-10' });
  assert.deepEqual(C.periode('mois', '2026-12-10'), { debut: '2026-12-01', fin: '2026-12-10' });
  assert.equal(C.ajouterJours('2026-03-01', -1), '2026-02-28');
  assert.throws(() => C.periode('an', '2026-12-10'), /inconnue/);
});

test('rapport : ventes, coût, dépenses, bénéfice, remboursements, par devise', () => {
  const { e, sucre, savon, neema } = boutique();
  C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 400)], paye: 300, clientId: neema.id }); // 8,00 $ dont 5,00 à crédit ; coût 6,00
  C.ajouterVente(e, { date: '2026-12-09', lignes: [ligne(savon, 200)] });                                  // 3 000 FC ; coût 2 000
  C.ajouterVente(e, { date: '2026-11-01', lignes: [ligne(sucre, 100)] });                                  // hors période
  C.ajouterDepense(e, { date: '2026-12-10', categorie: 'Transport', libelle: '', devise: 'USD', montant: '1' });
  L.ajouterPaiement(e, e.operations[0].id, 200, '2026-12-10');
  const r = C.rapport(e, '2026-12-04', '2026-12-10');
  assert.deepEqual(r.USD, { nbVentes: 1, ventes: 800, credit: 500, cout: 600, depenses: 100, benefice: 100, remboursementsRecus: 200 });
  assert.equal(r.CDF.ventes, 300000);
  assert.equal(r.CDF.benefice, 100000);
  const top = C.topProduits(e, '2026-12-04', '2026-12-10', 5);
  assert.equal(top.USD[0].libelle, 'Sucre');
  assert.equal(top.CDF[0].libelle, 'Savon');
  const deb = C.plusGrosDebiteurs(e, 5);
  assert.equal(deb.USD[0].nom, 'Neema');
  assert.equal(deb.USD[0].montant, 300);
});

test('plafond de crédit : avertit sans bloquer', () => {
  const { e, neema, sucre } = boutique();
  assert.equal(C.depassePlafond(e, neema.id, 'USD', 99999), null, 'pas de plafond = pas de limite');
  C.definirPlafond(e, neema.id, { USD: '10', CDF: '' });
  assert.equal(C.depassePlafond(e, neema.id, 'USD', 900), null);
  assert.deepEqual(C.depassePlafond(e, neema.id, 'USD', 1100), { plafond: 1000, apres: 1100 });
  C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 300)], paye: 0, clientId: neema.id }); // 6,00 $ dus
  assert.equal(C.creanceClient(e, neema.id, 'USD'), 600);
  assert.ok(C.depassePlafond(e, neema.id, 'USD', 500));
  assert.equal(C.depassePlafond(e, neema.id, 'CDF', 10 ** 9), null);
  assert.throws(() => C.definirPlafond(e, neema.id, { USD: 'abc' }), /invalide/);
});

test('relances groupées : seulement les créances en retard', () => {
  const { e, neema } = boutique();
  const amani = L.ajouterClient(e, { nom: 'Amani', tel: '0990000000' });
  L.ajouterOperation(e, { clientId: neema.id, sens: 'creance', devise: 'USD', montant: 500, date: '2026-11-01', echeance: '2026-12-01', motif: 'farine' });
  L.ajouterOperation(e, { clientId: amani.id, sens: 'creance', devise: 'USD', montant: 700, date: '2026-11-01', echeance: '2026-11-20' });
  L.ajouterOperation(e, { clientId: amani.id, sens: 'dette', devise: 'USD', montant: 900, date: '2026-11-01', echeance: '2026-11-02' });
  L.ajouterOperation(e, { clientId: neema.id, sens: 'creance', devise: 'USD', montant: 100, date: '2026-12-09', echeance: '2026-12-30' });
  const r = C.relancesEnRetard(e, '2026-12-10');
  assert.deepEqual(r.map(x => x.nom), ['Amani', 'Neema']);
  assert.equal(r[0].tel, '0990000000');
  assert.match(r[1].message, /Neema/);
});

test('reçus', () => {
  const { e, sucre, neema } = boutique();
  const v = C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 250)], paye: 200, clientId: neema.id });
  const t = C.texteRecuVente(e, v, 'Chez Mama');
  assert.match(t, /^Chez Mama — Reçu de vente du 2026-12-10/);
  assert.match(t, /- 2,5 x Sucre : 5,00\s\$/);
  assert.match(t, /Payé : 2,00\s\$/);
  assert.match(t, /Reste à payer : 3,00\s\$/);
  const op = e.operations[0];
  const p = L.ajouterPaiement(e, op.id, 300, '2026-12-12');
  const r = C.texteRecuPaiement(e, op, p, '');
  assert.match(r, /De : Neema/);
  assert.match(r, /Montant reçu : 3,00\s\$/);
  assert.match(r, /entièrement réglée/);
  assert.doesNotMatch(t + r, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'pas d\'emoji dans les reçus');
});

test('sauvegarde : aller-retour avec le commerce, et ancienne sauvegarde sans stock', () => {
  const { e, sucre, neema } = boutique();
  C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 100)], paye: 0, clientId: neema.id });
  C.ajouterDepense(e, { date: '2026-12-10', categorie: 'Autre', libelle: 'sacs', devise: 'USD', montant: '1' });
  const texte = L.exporterJson(e);
  assert.doesNotMatch(texte, /pinHash|codesUtilises/);
  const base = L.importerJson(texte);
  const com = C.importerCommerce(texte);
  assert.equal(com.produits.length, 2);
  assert.equal(com.ventes.length, 1);
  assert.equal(com.depenses.length, 1);
  // ancienne sauvegarde (version 1) : pas de listes
  const vieux = JSON.stringify({ version: 1, clients: [{ id: 'c1', nom: 'Neema' }], operations: [] });
  const c2 = C.importerCommerce(vieux);
  assert.deepEqual(c2, { produits: [], ventes: [], depenses: [] });
  const etat = { clients: JSON.parse(vieux).clients, operations: [], reglages: {} };
  C.migrer(etat);
  assert.deepEqual(etat.clients[0].plafond, { USD: 0, CDF: 0 });
  assert.deepEqual(etat.produits, []);
  assert.equal(etat.reglages.boutique, '');
  // fichiers abîmés
  assert.throws(() => C.importerCommerce({ produits: [{ id: 'x', nom: 'A', devise: 'USD', prixVente: -1, prixAchat: 0, stock: 0, seuil: 0 }] }), /produit/);
  assert.throws(() => C.importerCommerce({ ventes: [{ id: 'v', devise: 'USD', total: 5, paye: 9, lignes: [] }] }), /vente/);
  assert.throws(() => C.importerCommerce({ depenses: [{ id: 'd', categorie: 'Achat', devise: 'USD', montant: 5 }] }), /dépense/);
  assert.throws(() => C.importerCommerce({ produits: 'oups' }), /mal formés/);
  assert.ok(base.clients.length);
});

test('export CSV des ventes', () => {
  const { e, sucre } = boutique();
  C.ajouterVente(e, { date: '2026-12-10', lignes: [ligne(sucre, 250)] });
  const csv = C.exporterVentesCsv(e).split('\n');
  assert.equal(csv.length, 2);
  assert.match(csv[1], /^2026-12-10,"Sucre",2\.50,2\.00,5\.00,USD,5\.00,5\.00,""$/);
});
