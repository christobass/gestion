# Graph Report - Gestion Commandes  (2026-12-07)

## Corpus Check
- 27 files · ~29,787 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .command 1, .webmanifest 1)

## Summary
- 275 nodes · 1317 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 23 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `82493cde`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- store.js
- steps
- orders.js
- forms.js
- $$
- num
- cloud.js
- app.js
- 📦 Gestion Commandes — Import Chine
- sw.js
- schema.sql

## God Nodes (most connected - your core abstractions)
1. `esc()` - 61 edges
2. `$$` - 56 edges
3. `num()` - 38 edges
4. `money()` - 36 edges
5. `renderDetail()` - 35 edges
6. `toast()` - 35 edges
7. `settings()` - 33 edges
8. `orderCalc()` - 33 edges
9. `todayISO()` - 33 edges
10. `get()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `Repères` --references--> `connect()`  [INFERRED]
  CLAUDE.md → js/app.js
- `Repères` --references--> `save()`  [INFERRED]
  CLAUDE.md → js/store.js
- `Repères` --references--> `payLocal()`  [INFERRED]
  CLAUDE.md → js/store.js
- `Repères` --references--> `orderCalc()`  [INFERRED]
  CLAUDE.md → js/store.js
- `Repères` --references--> `clientStats()`  [INFERRED]
  CLAUDE.md → js/store.js

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "store.js"
Cohesion: 0.18
Nodes (21): ACTIVE_STATUSES, commitRemote(), convertProforma(), docForOrder(), empty(), listeners, load(), loadDemo() (+13 more)

### Community 1 - "steps"
Cohesion: 0.08
Nodes (25): concurrency, cancel-in-progress, group, environment, runs-on, steps, name, url (+17 more)

### Community 2 - "orders.js"
Cohesion: 0.16
Nodes (42): amountWords(), below100(), below1000(), clientBlock(), enLettres(), header(), print(), printDoc() (+34 more)

### Community 3 - "forms.js"
Cohesion: 0.20
Nodes (30): field(), lineRow(), openDocForm(), orderOptions(), sortedClients(), donutChart(), field(), inp() (+22 more)

### Community 4 - "$$"
Cohesion: 0.21
Nodes (29): barChart(), compact(), hBars(), clientStats(), cny(), db, money(), moneyIn() (+21 more)

### Community 5 - "num"
Cohesion: 0.37
Nodes (13): payCNY(), payLocal(), remove(), SHIPMENT_STATUSES, shipModeLabel(), supplierStats(), num(), render() (+5 more)

### Community 6 - "cloud.js"
Cohesion: 0.10
Nodes (34): Gestion Commandes — notes pour l'assistant, Graphify : lire le graphe avant les fichiers (économie de tokens), Repères, clearConfig(), diff(), fetchAll(), flush(), getConfig() (+26 more)

### Community 7 - "app.js"
Cohesion: 0.14
Nodes (37): applyTheme(), backupReminder(), bindGlobal(), connect(), lockScreen(), navigate(), parseHash(), render() (+29 more)

### Community 8 - "📦 Gestion Commandes — Import Chine"
Cohesion: 0.22
Nodes (9): 🧮 Comment sont calculés les montants ?, ✨ Fonctionnalités, 📦 Gestion Commandes — Import Chine, 🧠 Graphify (économie de tokens pour l'IA), 💻 Lancer en local, 🚀 Mise en ligne sur GitHub Pages, ☁️ Mise en place de Supabase (une seule fois), 🔐 Où sont mes données ? (+1 more)

### Community 10 - "schema.sql"
Cohesion: 0.53
Nodes (4): public.records, public.records_touch(), records_touch, records_user_updated

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `esc()` connect `forms.js` to `store.js`, `orders.js`, `$$`, `num`, `app.js`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
- **Why does `📦 Gestion Commandes — Import Chine` connect `📦 Gestion Commandes — Import Chine` to `cloud.js`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `cloud.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09581646423751687 - nodes in this community are weakly interconnected._
- **Why does `$$` connect `$$` to `store.js`, `orders.js`, `forms.js`, `num`, `app.js`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1378048780487805 - nodes in this community are weakly interconnected._