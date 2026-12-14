# Frontend, backend and database decision

## Deployed shape

```mermaid
flowchart LR
  Browser -->|HTTP or HTTPS through an ingress| Frontend[Frontend container: Nginx + static UI]
  Frontend -->|same-origin API and original files| Backend[Backend container: Node.js API]
  Backend --> SQLite[(SQLite records, sessions and audit)]
  Backend --> Originals[Original media and documents]
  SQLite --- Volume[Persistent archive-data volume]
  Originals --- Volume
```

`frontend/public/` contains the browser app. `frontend/build.mjs` produces static assets and includes the date model from `shared/`. `backend/` owns HTTP routes, authorization, uploads, validation, graph traversal and SQLite persistence. `shared/` contains the browser/server date interpretation. The frontend container contains no family database, token, document or seeded family collection. Only the backend mounts the data volume. Public example data is bundled in the backend image as a default seed for a **new** archive; it never replaces existing records.

Nginx proxies `/api`, `/archive-config.json`, `/media` and `/documents`. The API is not published as a second host port. Browser cookies and mutation origins therefore remain on the same origin. The API-only backend does not serve the browser app; Nginx serves the developer reference page and proxies its OpenAPI data. The original `npm start` entry point still supports one-process local hosting.

## Decision: SQLite now; PostgreSQL when shared writers become necessary

This is a recommendation for this application's current shape, not a benchmark showing one database is universally faster. The private family archive was about 582 people and 948 relationships when this assessment began. Its important writes include evidence, files, optimistic versions and an atomic audit trail, as well as graph edges. One backend with a local persistent volume remains simple to run and restore. [SQLite describes its appropriate uses and concurrency limits](https://sqlite.org/whentouse.html).

The genealogy is already a graph: people are vertices, and typed parent, partner and step-parent relationships are edges. Drawing that graph does not require a graph database. SQLite supports [recursive CTEs for trees and graphs](https://sqlite.org/lang_with.html). Current ancestry queries build an adjacency map in the backend, deduplicate shared ancestors and bound cycles, depth and output size. The API now permits up to 20 parent/child hops, enough for the ten-generation example. Existing whole-archive browser reads remain a scalability constraint; a different storage engine alone would not remove that payload.

| Choice | Fit here | Reason to adopt |
| --- | --- | --- |
| SQLite | Default; implemented and container-tested | One backend, inexpensive deployment, atomic record/audit writes, straightforward full backup |
| PostgreSQL | Preferred next operational step | Multiple backend replicas, more simultaneous writers, hosted database operations; recursive SQL can still traverse family edges |
| Neo4j | Credible specialized option; not implemented | Frequent arbitrary kinship paths, complex common-ancestor exploration, relationship analytics that justify Cypher and another service |

[PostgreSQL documents recursive queries and cycle handling](https://www.postgresql.org/docs/current/queries-with.html). [Neo4j documents variable-length graph paths](https://neo4j.com/docs/cypher-manual/current/patterns/variable-length-paths/). Neo4j Community is a separate [GPLv3-licensed component](https://neo4j.com/legal-terms/); [Neo4j's edition comparison](https://neo4j.com/pricing/) distinguishes Community from commercial availability and security features. No Neo4j server, subscription or migration is required by this release.

`backend/store.mjs` is the record persistence boundary, and `backend/family-graph.mjs` isolates traversal. This is not a plug-and-play multi-database adapter: sessions, the audit ledger, backup and transaction coordination still use SQLite. A migration must move those together and preserve one transaction for each record change and its audit entry. Don't dual-write two authoritative stores without a reconciliation design.

## If a graph store is added later

Preserve stable person and relationship IDs, relationship evidence/status, conflicting dates, source provenance, optimistic versions and original-file references. Distinguish biological parent paths from step, adoptive and other relationships. Imported candidate ancestry must remain qualified. A Neo4j proof of concept should compare real read workloads while the existing SQLite archive remains authoritative, and demonstrate complete export/restore and atomic audited edits before replacing it.

For the current SQLite deployment, run one backend replica on one host with a local volume. Do not share its database file over a network filesystem between replicas. Keep the frontend independently replaceable; move to PostgreSQL before treating the backend as horizontally replicated application servers.
