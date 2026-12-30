/* Calculatrice sûre : lit une expression et la calcule SANS eval().
   Accepte : + - * / ( ) % , . × ÷ et les espaces. Exemple : "(1500 + 2500) * 2 - 10%" */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Étape 1 : découper le texte en "jetons" (nombres et opérateurs).
  function decouper(texte) {
    const propre = String(texte).replace(/×/g, '*').replace(/÷/g, '/')
      .replace(/,/g, '.').replace(/\s+/g, '');
    if (propre === '') throw new Error('Expression vide');
    const jetons = [];
    let i = 0;
    while (i < propre.length) {
      const c = propre[i];
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < propre.length && /[0-9.]/.test(propre[j])) j++;
        const nombre = propre.slice(i, j);
        if ((nombre.match(/\./g) || []).length > 1 || nombre === '.') {
          throw new Error('Nombre invalide : ' + nombre);
        }
        jetons.push({ t: 'n', v: parseFloat(nombre) });
        i = j;
      } else if ('+-*/()%'.includes(c)) {
        jetons.push({ t: c });
        i++;
      } else {
        throw new Error('Caractère non autorisé : ' + c);
      }
    }
    return jetons;
  }

  // Étape 2 : calculer en respectant les priorités (* / avant + -).
  function calculer(texte) {
    const jetons = decouper(texte);
    let pos = 0;
    const voir = () => (pos < jetons.length ? jetons[pos].t : null);

    function expression() {           // + et -
      let v = terme();
      while (voir() === '+' || voir() === '-') {
        const op = jetons[pos++].t;
        const d = terme();
        v = op === '+' ? v + d : v - d;
      }
      return v;
    }
    function terme() {                // * et /
      let v = unaire();
      while (voir() === '*' || voir() === '/') {
        const op = jetons[pos++].t;
        const d = unaire();
        if (op === '/' && d === 0) throw new Error('Division par zéro');
        v = op === '*' ? v * d : v / d;
      }
      return v;
    }
    function unaire() {               // signe devant un nombre : -5, +3
      if (voir() === '-') { pos++; return -unaire(); }
      if (voir() === '+') { pos++; return unaire(); }
      return pourcent();
    }
    function pourcent() {             // 50% -> 0.5
      let v = base();
      while (voir() === '%') { pos++; v = v / 100; }
      return v;
    }
    function base() {                 // un nombre ou (expression)
      const j = jetons[pos];
      if (!j) throw new Error('Expression incomplète');
      if (j.t === 'n') { pos++; return j.v; }
      if (j.t === '(') {
        pos++;
        const v = expression();
        if (voir() !== ')') throw new Error('Parenthèse fermante manquante');
        pos++;
        return v;
      }
      throw new Error('Symbole inattendu : ' + j.t);
    }

    const resultat = expression();
    if (pos < jetons.length) throw new Error('Expression invalide');
    if (!Number.isFinite(resultat)) throw new Error('Résultat invalide');
    return Math.round(resultat * 1e8) / 1e8; // évite 0.1+0.2 = 0.30000000000000004
  }

  return { calculer };
});
