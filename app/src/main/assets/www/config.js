/* RÉGLAGES À MODIFIER AVANT DE DISTRIBUER L'APPLICATION.
   - SECRET_LICENCE : une longue phrase que toi seul connais. Elle doit être IDENTIQUE
     dans outils/generer_code.py (qui la lit dans ce fichier). Ne la partage jamais.
   - CONTACT_PAIEMENT : le numéro (M-Pesa / Airtel Money / Orange Money) où les vendeurs paient.
   - ABONNEMENT_ACTIF : false = phase de test, tout est gratuit et sans limite de durée.
     Passe-le à true le jour où tu décides de faire payer (le code des abonnements est déjà prêt).
     Avant de le faire, remplace SECRET_LICENCE ci-dessous. */
window.CONFIG = {
  NOM_APP: 'Deni',
  ABONNEMENT_ACTIF: false,
  SECRET_LICENCE: 'REMPLACE-MOI-PAR-UNE-LONGUE-PHRASE-SECRETE',
  PRIX_USD: 1,
  CONTACT_PAIEMENT: '+243 98 497 6799'
};
