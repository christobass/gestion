# 📦 Gestion Commandes — Import Chine

Application web tout-en-un pour gérer des commandes passées en Chine (1688, Alibaba, Taobao…) pour des clients particuliers :
avances clients, paiements fournisseurs en yuan, frais de livraison, expéditions groupées et bénéfices.

Application **statique** hébergée gratuitement sur **GitHub Pages**. Les données sont enregistrées dans **Supabase** (base de données en ligne gratuite) avec **connexion par e-mail et mot de passe** : on retrouve tout sur l'ordinateur et le téléphone. L'application continue de fonctionner hors connexion et envoie les modifications au retour du réseau. Elle s'installe sur téléphone comme une application.

## ✨ Fonctionnalités

| Module | Ce qu'il fait |
|---|---|
| **Tableau de bord** | Commandes en cours, CA et bénéfice du mois, avances détenues, reste à encaisser, reste à payer aux fournisseurs (¥), frais de livraison dus, caisse du mois, graphique 12 mois, alertes (retards, soldes à réclamer, fournisseurs à payer, remboursements). |
| **Commandes** | Création avec plusieurs articles (lien produit, variante, fournisseur, prix ¥, poids, prix de vente), application automatique d'une marge, estimation du transport selon vos tarifs, avance à la commande (30/50/70/100 %), 8 statuts (devis → livrée / annulée), vue tableau triable ou **Kanban glisser-déposer**, filtres (retard, solde dû, fournisseur à payer…), historique, duplication, export CSV. |
| **Paiements & caisse** | Encaissements clients (avance, acompte, solde, remboursement), paiements fournisseurs en ¥/$ avec taux du jour, frais de transitaire, dépenses générales. Journal filtrable, solde par moyen de paiement (Wave, Orange Money, Alipay…). |
| **Clients** | Fiche client, historique des commandes et paiements, solde dû, relance WhatsApp en un clic. |
| **Fournisseurs Chine** | Plateforme, WeChat, compte Alipay, évaluation, montants achetés / payés / restant dus en yuan. |
| **Expéditions** | Lots groupés chez le transitaire (aérien, maritime, express), suivi, **répartition automatique du coût au prorata du poids**, mise à jour du statut de toutes les commandes du lot en un clic. |
| **Factures et reçus** | Factures, factures proforma et reçus **numérotés** (FAC-2026-0001, PRO-…, REC-…), enregistrés dans un registre filtrable avec export CSV. Création libre (client de passage, lignes au choix) ou depuis une commande. La facture d'une commande garde son numéro et suit les paiements reçus. Une proforma se transforme en facture en un clic. Un reçu peut être ajouté à la caisse. Montant en toutes lettres (« Arrêtée la présente facture à la somme de… »). Un document annulé reste dans le registre et son numéro n'est jamais réutilisé. |
| **Documents** | Facture (tampon PAYÉ / AVANCE / NON PAYÉ), proforma, bon de livraison et reçu, imprimables ou en PDF. |
| **WhatsApp** | Message de suivi pré-rempli (statut, total, payé, reste, n° de suivi), modèle personnalisable. |
| **Calculateur** | Prix de revient complet (achat ¥ + frais de transfert + transport + livraison) et prix de vente conseillé selon la marge ; convertisseur ¥ / devise locale / $. |
| **Rapports** | Par période : CA, coûts, bénéfice brut et net, marge, panier moyen, meilleurs clients, achats par fournisseur, articles les plus vendus, encaissements par moyen ; exports CSV (compatibles Excel). |
| **Paramètres** | Devise (FCFA, €, DH, …), taux ¥ et $ (mise à jour en ligne), tarifs transport, marge par défaut, préfixes, thème clair/sombre, code PIN, sauvegarde/restauration JSON, compte en ligne (synchroniser, changer le mot de passe, se déconnecter). |
| **Compte et synchro** | Connexion, création de compte, mot de passe oublié. Enregistrement automatique dans Supabase, mises à jour en direct entre appareils, file d'attente hors connexion, état de la synchro en bas de la barre latérale. |

## ☁️ Mise en place de Supabase (une seule fois)

1. Créez un compte sur [supabase.com](https://supabase.com), puis **New project** (offre gratuite). Choisissez une région proche (par exemple Europe).
2. Dans le projet : **SQL Editor → New query**, collez le contenu de [`supabase/schema.sql`](supabase/schema.sql) puis **Run**. Cela crée la table `records` et les règles d'accès (chaque compte ne voit que ses propres données). Le script peut être relancé sans risque.
3. **Authentication → URL Configuration** :
   - *Site URL* : `https://VOTRE-COMPTE.github.io/gestion-commandes/`
   - *Redirect URLs* : ajoutez cette même adresse et `http://localhost:8765/` (liens de confirmation et de mot de passe oublié).
4. **Project Settings → API** : copiez la *Project URL* et la clé publique (*anon* ou *publishable*). Deux possibilités :
   - les coller dans [`js/config.js`](js/config.js) puis publier : tous vos appareils se connectent sans réglage (recommandé) ;
   - ou les saisir sur l'écran « Connecter votre base de données » au premier lancement (enregistrées sur cet appareil seulement).

   Cette clé est **publique par conception** : elle peut figurer dans le code. La sécurité vient des règles d'accès de la base. Ne mettez **jamais** la clé `service_role` (ou *secret*) dans l'application.
5. Ouvrez l'application, **Créer un compte**, puis confirmez votre e-mail avec le lien reçu.
6. Conseillé, une fois votre compte créé : **Authentication → Sign In / Providers → Email**, désactivez *Allow new users to sign up* pour que personne d'autre ne puisse créer de compte sur votre projet.

Au premier passage, si l'appareil contient déjà des données (utilisées avant Supabase), l'application propose de les envoyer dans votre compte.

> ℹ️ Un projet gratuit Supabase est **mis en pause après 7 jours sans activité** (il se réactive depuis le tableau de bord Supabase) et n'a **pas de sauvegarde automatique** : gardez l'habitude de « Télécharger une sauvegarde » (Paramètres) de temps en temps.

## 🚀 Mise en ligne sur GitHub Pages

1. Sur github.com : **New repository**, nom `gestion-commandes`. Laissez-le **vide** (ne cochez ni README, ni .gitignore, ni licence).
2. Le dossier est déjà un dépôt Git avec un premier commit sur `main`. Reliez-le puis envoyez :
   ```bash
   git remote add origin https://github.com/VOTRE-COMPTE/gestion-commandes.git
   git push -u origin main
   ```
   GitHub demande alors de vous connecter (navigateur ou jeton d'accès personnel).
3. Sur GitHub : **Settings → Pages → Source : GitHub Actions**.
   Le workflow `.github/workflows/pages.yml` publie l'application à chaque `push`.
4. Ouvrez `https://VOTRE-COMPTE.github.io/gestion-commandes/`.
   Sur téléphone : menu du navigateur → « Ajouter à l'écran d'accueil ».

> ℹ️ GitHub Pages sur un dépôt privé nécessite un compte GitHub Pro. Sur un dépôt public, le **code** est visible mais **vos données ne le sont jamais** : elles sont dans votre projet Supabase, protégées par votre connexion.

## 💻 Lancer en local

**Mac :** double-cliquez sur **`Lancer l'application.command`** : le navigateur s'ouvre sur l'application. Laissez la fenêtre du Terminal ouverte pendant l'utilisation.

Ou, dans un terminal :
```bash
python3 -m http.server 8765
```
Puis ouvrez http://localhost:8765.

> ⚠️ Ouvrir `index.html` directement (double-clic) ne fonctionne pas : le navigateur bloque les modules JavaScript en `file://`.

## 🔐 Où sont mes données ?

- **Avec un compte** : dans votre projet Supabase (table `records`, une ligne par client, commande, paiement, document…). Une copie est gardée dans le navigateur pour travailler hors connexion ; elle est effacée à la déconnexion.
- **Sans compte** (« Continuer sans compte, sur cet appareil ») : uniquement dans le navigateur de l'appareil. Paramètres → *Connecter Supabase* pour passer en ligne plus tard.
- Déplacer le dossier de l'application ne déplace pas les données : elles ne sont jamais dans les fichiers.
- Une modification faite hors connexion part dès que le réseau revient. Si deux appareils modifient **la même fiche** au même moment, la dernière enregistrée l'emporte.
- **Sauvegardez de temps en temps** : Paramètres → « Télécharger une sauvegarde » (fichier .json).
- Le code PIN est une protection d'écran simple, pas un chiffrement.

## 🧮 Comment sont calculés les montants ?

- **Total client** = Σ (qté × prix de vente) + livraison facturée + frais de service − remise
- **Coût marchandises** = (Σ qté × prix ¥ + port en Chine ¥) × taux de la commande — remplacé par le montant réellement décaissé quand le fournisseur est soldé
- **Bénéfice** = total client − marchandises − transport international − livraison locale − autres coûts
- **Bénéfice net (rapports)** = bénéfice des commandes − dépenses générales non rattachées à une commande
- Le taux ¥ est **figé dans chaque commande** à sa création : changer le taux dans les paramètres ne modifie pas l'historique.

## 🗂️ Structure

```
index.html            Coquille de l'application
css/style.css         Styles (clair/sombre, responsive, impression)
js/app.js             Routeur, navigation, connexion au démarrage, PIN, thème
js/store.js           Données, calculs métier, données de démo
js/config.js          Adresse et clé publique du projet Supabase
js/cloud.js           Synchronisation Supabase (file hors ligne, temps réel)
js/auth.js            Écrans de connexion, création de compte, mot de passe oublié
js/forms.js           Formulaires (commande, paiement, client, fournisseur, lot)
js/docs.js            Mise en page des factures, proformas, reçus, bons de livraison
js/billing.js         Formulaire des factures, proformas et reçus
js/charts.js          Graphiques SVG
js/utils.js           Outils (DOM, formats, modales, CSV)
js/views/*.js         Un fichier par écran
sw.js                 Mode hors ligne
supabase/schema.sql   Table et règles d'accès à créer dans Supabase
graphify-out/         Graphe de connaissance du code (Graphify)
```

## 🧠 Graphify (économie de tokens pour l'IA)

Le dossier `graphify-out/` contient un graphe de connaissance du code généré par [Graphify](https://pypi.org/project/graphifyy/).
Un assistant IA (Claude Code…) lit `graphify-out/GRAPH_REPORT.md` et interroge le graphe au lieu de relire tous les fichiers, ce qui réduit fortement la consommation de tokens. Voir `CLAUDE.md`.

```bash
graphify update .                         # mettre à jour le graphe après une modification (sans IA)
graphify query "calcul du bénéfice"       # trouver les fonctions concernées
graphify explain "orderCalc"              # voir une fonction et ses liens
```
