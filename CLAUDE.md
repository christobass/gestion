# Gestion Commandes — notes pour l'assistant

Application web statique (HTML + modules ES, sans build ni dépendance) de gestion de commandes Chine → clients, hébergée sur GitHub Pages. Interface et code commentés en français.

## Graphify : lire le graphe avant les fichiers (économie de tokens)

Un graphe de connaissance du code est dans `graphify-out/`.
1. Pour comprendre l'architecture, lire d'abord `graphify-out/GRAPH_REPORT.md` (court) plutôt que d'ouvrir tous les fichiers.
2. Pour localiser du code, interroger le graphe avant tout grep ou lecture large :
   - `graphify query "<question>" --budget 1500`
   - `graphify explain "<fonction>"`
   - `graphify affected "<fonction>"` (impact d'un changement)
3. Ne lire ensuite que les fichiers/lignes ciblés.
4. Après avoir modifié du code : `graphify update .` (AST local, pas d'appel LLM).

## Repères

- Données : `js/store.js` (`db` en mémoire, copie locale `gc_data_v1:<userId>`, ou `gc_data_v1` en mode sans compte ; `upsert/remove/save`, calculs `orderCalc`, `clientStats`, `supplierStats`).
- Supabase : `js/cloud.js`. Une seule table `records` (user_id, collection, id, data jsonb, deleted), schéma dans `supabase/schema.sql`, RLS par utilisateur. À chaque `save()`, `diff()` compare avec le dernier état serveur et met en file (`gc_queue:<userId>`) ; `flush()` envoie par lots, `pull()` recharge tout, Realtime applique les changements des autres appareils. Les vues n'ont rien à faire de spécial : modifier `db` puis `save()` suffit.
- Connexion : `js/auth.js` (écrans) et `connect()` dans `js/app.js`. URL et clé publique dans `js/config.js` ou saisies sur l'appareil (`gc_supabase`). Mode sans compte : `gc_local_mode`.
- Nouvelle collection de données : l'ajouter à `COLLECTIONS` (store.js) **et** à la contrainte `check` de `supabase/schema.sql`.
- Chaque écran : `js/views/<nom>.js` exporte `render(el, route)` ; le routeur (`js/app.js`) recrée `#view` à chaque rendu et re-rend après toute sauvegarde.
- Formulaires modaux partagés : `js/forms.js`. Documents imprimables : `js/docs.js`.
- Montants : devise locale ; paiements en `LOCAL|CNY|USD` convertis par `payLocal()` avec le taux saisi.
- Toute nouvelle ressource JS doit être ajoutée à la liste `ASSETS` de `sw.js` (et incrémenter `CACHE`).
- Tester : `python3 -m http.server 8765` puis http://localhost:8765 (config `.claude/launch.json`, nom `app`).
