const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const WWW = path.join(__dirname, '../app/src/main/assets/www');
const Calc = require(path.join(WWW, 'calc.js'));
const Logic = require(path.join(WWW, 'logic.js'));
const Licence = require(path.join(WWW, 'licence.js'));

// ---------- Calculatrice ----------
test('calc : priorités, parenthèses, virgule, symboles', () => {
  assert.equal(Calc.calculer('2+3*4'), 14);
  assert.equal(Calc.calculer('(2+3)*4'), 20);
  assert.equal(Calc.calculer('1500,50 + 2 499,50'), 4000);
  assert.equal(Calc.calculer('6×7'), 42);
  assert.equal(Calc.calculer('10÷4'), 2.5);
  assert.equal(Calc.calculer('-5+8'), 3);
  assert.equal(Calc.calculer('0.1+0.2'), 0.3);
  assert.equal(Calc.calculer('50%'), 0.5);
  assert.equal(Calc.calculer('200*15%'), 30);
});
test('calc : refuse les erreurs et le code malveillant', () => {
  for (const mauvais of ['', '2+', '(2+3', '2/0', '1..2', 'abc', 'alert(1)', '2**3', '1+1;process.exit()']) {
    assert.throws(() => Calc.calculer(mauvais), undefined, 'devrait refuser : ' + mauvais);
  }
});

// ---------- Montants ----------
test('montants : lecture et affichage', () => {
  assert.equal(Logic.lireMontant('12,5'), 1250);
  assert.equal(Logic.lireMontant('1 000'), 100000);
  assert.equal(Logic.lireMontant('0.30'), 30);
  for (const mauvais of ['', '0', '-5', 'abc', '1,234', '1e3']) {
    assert.throws(() => Logic.lireMontant(mauvais), undefined, 'devrait refuser : ' + mauvais);
  }
  assert.equal(Logic.formaterMontant(1250, 'USD'), '12,50 $');
  assert.equal(Logic.formaterMontant(500000, 'CDF'), '5 000 FC');
});

// ---------- Dettes ----------
function carnet() {
  const e = Logic.etatVide(0);
  const c = Logic.ajouterClient(e, { nom: 'Amani', tel: '+243900000000' });
  return { e, c };
}
const base = (c, extra) => Object.assign({ clientId: c.id, sens: 'creance', devise: 'USD', montant: '10', date: '2026-12-01' }, extra);

test('clients : doublons et suppression protégée', () => {
  const { e, c } = carnet();
  assert.throws(() => Logic.ajouterClient(e, { nom: ' amani ' }), /existe déjà/);
  assert.throws(() => Logic.ajouterClient(e, { nom: 'A' }));
  Logic.ajouterOperation(e, base(c));
  assert.throws(() => Logic.supprimerClient(e, c.id), /encore des dettes/);
});

test('clients : modification, doublon refusé', () => {
  const { e, c } = carnet();
  const autre = Logic.ajouterClient(e, { nom: 'Neema' });
  Logic.modifierClient(e, c.id, { nom: 'Amani K.', tel: '0990000000', note: 'voisin' });
  assert.equal(e.clients[0].nom, 'Amani K.');
  assert.throws(() => Logic.modifierClient(e, autre.id, { nom: 'amani k.' }), /déjà ce nom/);
  assert.throws(() => Logic.modifierClient(e, 'inconnu', { nom: 'Zed' }), /introuvable/);
});

test('paiements partiels, solde, dépassement refusé', () => {
  const { e, c } = carnet();
  const op = Logic.ajouterOperation(e, base(c, { montant: '10' }));
  Logic.ajouterPaiement(e, op.id, '4', '2026-12-02');
  assert.equal(Logic.solde(op), 600);
  assert.throws(() => Logic.ajouterPaiement(e, op.id, '6,01', '2026-12-03'), /dépasse/);
  Logic.ajouterPaiement(e, op.id, '6', '2026-12-03');
  assert.equal(Logic.estSoldee(op), true);
  assert.throws(() => Logic.ajouterPaiement(e, op.id, '0,01', '2026-12-04'));
});

test('retard : seulement si échéance dépassée et reste à payer', () => {
  const { e, c } = carnet();
  const op = Logic.ajouterOperation(e, base(c, { echeance: '2026-12-10' }));
  assert.equal(Logic.estEnRetard(op, '2026-12-10'), false);
  assert.equal(Logic.estEnRetard(op, '2026-12-11'), true);
  Logic.ajouterPaiement(e, op.id, '10', '2026-12-11');
  assert.equal(Logic.estEnRetard(op, '2026-12-20'), false);
  assert.throws(() => Logic.ajouterOperation(e, base(c, { echeance: '2026-11-01' })), /avant la date/);
});

test('totaux et solde net par devise (sans mélanger USD et CDF)', () => {
  const { e, c } = carnet();
  Logic.ajouterOperation(e, base(c, { montant: '10' }));                       // on me doit 10 $
  Logic.ajouterOperation(e, base(c, { sens: 'dette', montant: '3' }));          // je dois 3 $
  Logic.ajouterOperation(e, base(c, { devise: 'CDF', montant: '5000' }));       // on me doit 5000 FC
  const t = Logic.totaux(e, '2026-12-05');
  assert.deepEqual(t.creance, { USD: 1000, CDF: 500000 });
  assert.deepEqual(t.dette, { USD: 300, CDF: 0 });
  assert.deepEqual(Logic.soldeClient(e, c.id), { USD: 700, CDF: 500000 });
});

test('message de rappel', () => {
  const { e, c } = carnet();
  const op = Logic.ajouterOperation(e, base(c, { echeance: '2026-12-02', motif: 'sucre' }));
  const m = Logic.messageRappel(e, op, '2026-12-05');
  assert.match(m, /Amani/); assert.match(m, /10,00/); assert.match(m, /sucre/); assert.match(m, /2026-12-02/);
});

test('sauvegarde : aller-retour et refus des fichiers abîmés', () => {
  const { e, c } = carnet();
  const op = Logic.ajouterOperation(e, base(c));
  Logic.ajouterPaiement(e, op.id, '2', '2026-12-02');
  const json = Logic.exporterJson(e);
  assert.ok(!json.includes('reglages'), 'la licence ne doit pas être dans la sauvegarde');
  const lu = Logic.importerJson(json);
  assert.equal(lu.operations.length, 1);
  assert.throws(() => Logic.importerJson('pas du json'), /illisible/);
  assert.throws(() => Logic.importerJson('{"clients":[],"operations":[{"x":1}]}'), /mal formée/);
  const trop = JSON.parse(json); trop.operations[0].paiements[0].montant = 999999;
  assert.throws(() => Logic.importerJson(JSON.stringify(trop)), /mal formée/);
  assert.match(Logic.exporterCsv(e), /Amani/);
});

// ---------- Abonnement ----------
test('sha256 JS = sha256 Node (messages de tailles variées)', () => {
  for (const m of ['', 'abc', 'é à ç', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000)]) {
    assert.equal(Licence.sha256Hex(m), crypto.createHash('sha256').update(m, 'utf8').digest('hex'));
  }
});

test('abonnement : essai, expiration, activation, réutilisation refusée', () => {
  const J = Licence.JOUR_MS;
  const r = { installeLe: 0, licenceJusquau: 0, codesUtilises: [] };
  assert.deepEqual(Licence.statut(r, 10 * J), { etat: 'essai', joursRestants: 20, peutEcrire: true });
  assert.equal(Licence.statut(r, 31 * J).etat, 'expire');
  const id = 'ABCD-EFGH', secret = 'secret-de-test';
  const code = Licence.genererCode(secret, id, 1);
  assert.throws(() => Licence.activer(r, secret, 'ZZZZ-ZZZZ', code, 31 * J), /invalide/);   // autre téléphone
  assert.throws(() => Licence.activer(r, 'autre-secret', id, code, 31 * J), /invalide/);
  Licence.activer(r, secret, id, Licence.normaliser(code.toLowerCase().replace('-', ' ')), 31 * J);
  assert.deepEqual(Licence.statut(r, 31 * J), { etat: 'actif', joursRestants: 30, peutEcrire: true });
  assert.throws(() => Licence.activer(r, secret, id, code, 32 * J), /déjà été utilisé/);
  // payer avant la fin de l'essai n'avale pas les jours d'essai restants
  const r2 = { installeLe: 0, licenceJusquau: 0, codesUtilises: [] };
  Licence.activer(r2, secret, id, code, 5 * J);
  assert.equal(Licence.statut(r2, 5 * J).joursRestants, 55);
});

test('le script Python donne le même code que le JavaScript', () => {
  const dossier = path.join(__dirname, '../outils');
  const config = path.join(WWW, 'config.js');
  const fs = require('node:fs');
  const original = fs.readFileSync(config, 'utf8');
  try {
    fs.writeFileSync(config, original.replace(/SECRET_LICENCE: '[^']+'/, "SECRET_LICENCE: 'secret-de-test'"));
    for (const n of [1, 2, 37]) {
      const py = execFileSync('python3', ['-I', path.join(dossier, 'generer_code.py'), 'ABCD-EFGH', String(n)]).toString().trim();
      assert.equal(py, Licence.genererCode('secret-de-test', 'ABCD-EFGH', n));
    }
  } finally {
    fs.writeFileSync(config, original); // on remet le fichier comme avant, quoi qu'il arrive
  }
});
