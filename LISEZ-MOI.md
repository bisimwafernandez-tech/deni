# Deni : projet Android Studio (carnet de dettes)

Application hors-ligne pour noter ce que les gens te doivent et ce que tu dois (dollars et francs congolais),
avec paiements partiels, rappels SMS/WhatsApp, calculatrice intégrée, sauvegarde, code PIN. Pour l'instant (phase de test), tout est gratuit ; un abonnement de 1 $ par mois est préparé mais désactivé.

## 1. Ouvrir et lancer
1. Android Studio : **File > Open**, choisis le dossier `carnet-dettes` (celui qui contient `settings.gradle.kts`).
2. Attends la fin de « Gradle Sync » (internet nécessaire la première fois). Si Android Studio propose de mettre à jour le plugin Android (AGP) ou Gradle, accepte : c'est normal.
3. Branche un téléphone (débogage USB activé) ou lance un émulateur, puis clique sur **Run ▶**.

## 2. Fabriquer l'APK
- Pour tester : **Build > Build Bundle(s) / APK(s) > Build APK(s)** (APK « debug »).
- Pour distribuer : **Build > Generate Signed App Bundle / APK > APK**. Crée une clé (fichier `.jks`) et **sauvegarde-la
  en deux endroits** : sans elle, tu ne pourras plus mettre à jour l'application.

## 3. Phase de test gratuite (état actuel)
Dans `app/src/main/assets/www/config.js`, `ABONNEMENT_ACTIF: false` : aucun essai, aucun compte à rebours, aucune limite de durée.
L'écran **Plus** propose seulement un bouton « Donner mon avis (WhatsApp) » vers `CONTACT_PAIEMENT`.
Le jour où tu veux faire payer, mets `true`, puis fais d'abord les deux réglages ci-dessous.

### À faire avant d'activer l'abonnement
Ouvre `config.js` et change :
- `SECRET_LICENCE` : une longue phrase secrète (la même sera lue par l'outil Python). Ne la partage jamais.
- `CONTACT_PAIEMENT` : déjà réglé sur +243 98 497 6799 (WhatsApp Business de Deni). Ce numéro sert aussi d'adresse de paiement mobile money : change-le si ton compte M-Pesa / Airtel / Orange est un autre numéro.

## 4. Vendre un abonnement (30 jours = 1 $) : seulement si `ABONNEMENT_ACTIF` vaut `true`
1. Le vendeur paie 1 $ à ton numéro et t'envoie l'identifiant affiché dans l'application (écran **Plus**), ex. `ABCD-EFGH`.
2. Toi, sur ton ordinateur : `python3 outils/generer_code.py ABCD-EFGH 1`
   (le dernier nombre est 1 pour son 1er mois payé, 2 pour le 2e, etc.).
3. Tu lui envoies le code. Il le saisit dans **Plus > Code d'activation**.
Un code ne marche que sur le téléphone concerné et une seule fois. Les 30 premiers jours sont gratuits.
Quand l'abonnement est fini, l'application reste en **consultation seule** : il peut toujours voir et exporter ses dettes.

## 4 bis. Présentation de l'application
Style « réseau social » avec les couleurs de Deni : barre du haut avec boutons ronds (chercher, ajouter), carte de saisie rapide sur l'accueil,
rangée de personnes avec un anneau de couleur (rouge = en retard, vert = me doit, orange = je dois), avatars à initiales, pastilles de filtre, feuilles arrondies.
Tout se règle dans `style.css` (variables en haut du fichier) ; le mode sombre suit le réglage du téléphone.

## 5. Les fichiers et leur lien
| Fichier (dans `app/src/main/assets/www/`) | Rôle |
|---|---|
| `calc.js` | Calculatrice : calcule le texte saisi sans `eval` |
| `logic.js` | Règles des dettes : montants en centimes, paiements, totaux, rappels, sauvegarde |
| `licence.js` | Essai gratuit, codes d'activation (utilise un SHA-256) |
| `stockage.js` | Enregistre sur le téléphone (localStorage) |
| `commerce.js` | Règles du commerçant : produits et stock, ventes, dépenses, rapports, plafond de crédit, relances, reçus |
| `app.js` + `plus.js` + `commerce-ui.js` | Écrans et boutons ; appellent les fichiers de règles ci-dessus |
| `icones.js` | Icônes vectorielles du menu et des boutons |
| `index.html`, `style.css`, `config.js` | Page, apparence, réglages |

`MainActivity.java` n'est qu'une fenêtre (WebView) qui affiche ce dossier. `outils/generer_code.py` lit `config.js`.

## 6. Vérifier la logique sans Android
`node --test tests/logic.test.js tests/commerce.test.js` (30 tests : calculs, paiements, sauvegarde, abonnement, accord Python/JavaScript, stock, ventes, rapports, plafond, reçus, anciennes sauvegardes).

## 6 bis. Fonctions pour commerçants (stock, ventes, dépenses, rapports)
- **Stock** : produits avec prix de vente, prix d'achat (facultatif), quantité, unité (kg, sac…) et seuil d'alerte ; valeur du stock ; inventaire.
- **Ventes** : panier avec plusieurs articles, paiement complet, partiel ou à crédit (le reste devient une dette « on me doit »), stock mis à jour automatiquement, annulation d'une vente.
- **Dépenses** et **Rapport** (jour, 7 jours, 30 jours, mois) : ventes, coût des marchandises, dépenses, bénéfice estimé, articles les plus vendus, plus gros débiteurs.
- **Plafond de crédit** par personne (avertit, ne bloque pas), **relances groupées** des retards (messages prêts, envoyés par toi) et **reçus** de vente ou de paiement par WhatsApp.
- Dollars et francs ne sont jamais mélangés ni convertis. Quand l'abonnement est terminé, tout reste consultable mais on ne peut plus ajouter ni modifier.

## 7. Limites à connaître
- Le projet Android **n'a pas pu être compilé** là où il a été écrit (les serveurs Google/Gradle étaient inaccessibles). La partie web est testée ; le premier « Sync » dans Android Studio peut demander un ajustement de version.
- L'abonnement par code est un système **manuel de lancement**. Quelqu'un qui sait extraire le secret de l'APK peut fabriquer des codes. Pour un paiement automatique, il faudra plus tard une API de mobile money ou Google Play Billing (la publication sur Google Play impose en général son propre système de paiement : à vérifier avant de publier).
- Pas de synchronisation : les dettes sont sur le téléphone. Désinstaller l'application les efface (d'où l'export).
- Les dollars et les francs ne sont jamais convertis entre eux.
- L'application n'envoie aucun message toute seule : le bouton ouvre le SMS ou WhatsApp déjà écrit, l'utilisateur appuie sur « envoyer ».

## Icône de l'application

L'icône (un « D » blanc avec une pièce ambre, sur fond vert Deni) est dans `app/src/main/res/` : `mipmap-anydpi-v26/` (Android 8+, avec version thématique Android 13+) et `mipmap-*dpi/` (Android 7). Elle est déclarée dans `AndroidManifest.xml` par `android:icon` et `android:roundIcon`. Après une mise à jour, **désinstalle puis réinstalle** l'application : certains lanceurs gardent l'ancienne icône en cache.
