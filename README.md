# Family Archive

A family tree with stories, photographs, videos, source citations and an audit trail. Deploy separate frontend and backend containers, or self-host it with Node.js and SQLite; browse the historical Lincoln example on GitHub Pages.

**[Try the Lincoln demo](https://ryantischer2.github.io/family-archive/)** · **[API reference](https://ryantischer2.github.io/family-archive/api/docs/)** · [MIT license](LICENSE)

## What you can do

- Explore ancestors and descendants, expand generations, or make any person the starting point.
- Add people, relationships, professions, public social links and profile photographs.
- Preserve original photographs, videos and PDFs, with captions and links to people.
- Keep citations and uncertainty alongside biographies, migration stories and military research.
- Browse birthdays, wedding anniversaries and death anniversaries without inventing missing dates.
- Upload documents to a review inbox; record transcriptions, findings and review status.
- Require a family editing code and a name from the tree; show changes in a public audit tab.
- Read and write through a versioned JSON API, with conflict detection and a Node.js client.

## Start your own family

Install **Node.js 24 or newer**. There are no external runtime packages or database services.

```sh
git clone https://github.com/ryantischer2/family-archive.git
cd family-archive
npm run setup -- --name "Our Family Archive" --person "Your Name"
npm start
```

Open `http://127.0.0.1:4080`. The first start creates `data/archive.sqlite` and a private `data/family-access.json` containing a generated family editing code and owner API token. Read that file locally to obtain your code. Keep the owner token private. Codes are initialized once; changing environment variables later does not rotate existing credentials.

If you skip setup, a fresh server starts with the bundled Lincoln example. Setup refuses to replace an existing archive. Change family records through the UI or API after initialization.

Edit `data/archive-config.json` to set the title, brand, `homePersonIds`, `homeLabel`, optional `branchPersonId` shortcut and research question cards. Your records, originals and configuration stay in `data/`, which Git ignores. `DATA_DIR` chooses another persistent location; `HOST` and `PORT` control binding. The default host is loopback. For LAN access use `HOST=0.0.0.0 npm start`; for internet use, place an HTTPS reverse proxy in front of it and retain the editing controls. The server stores files on its host computer, not in GitHub Pages.

### Reading, editing and attribution

The self-hosted app has **public reads**, including records, media, document inbox findings, exports and the audit log. Use it only for material you intend readers to see. Family code holders select a name from the tree before editing. That name is self-selected, not a verified identity. All authorized API writes use the automation actor. The audit is append-only through the application and records before/after values; a server owner with database access can still change the database.

Document processing is a manual/API review workflow. This software does not include an AI service, genealogical verification, nightly processing scheduler or third-party research subscriptions. HEIC and some video codecs are preserved but may need conversion for browser playback.

## Containers and architecture

```sh
docker compose up --build -d --wait
```

Open `http://127.0.0.1:8080`. The Nginx frontend and Node.js API run in separate containers. Only the backend mounts the persistent data volume; the frontend proxies API and media requests on the same origin. See the [container guide](docs/containers.md) for first-family setup, credentials, backups, updates and restore. The one-process `npm start` option remains supported.

The default database remains SQLite. [The architecture decision](docs/architecture.md) compares PostgreSQL and Neo4j and explains when a migration would help. Graph traversal and persistence now live in separate backend modules.

## API

On your server, visit `/api/docs` and `/api/openapi.json`. Reads are public. Writes need a family session or `Authorization: Bearer <owner token>`.

```js
import {FamilyArchiveAPI} from './client.mjs';
const api = new FamilyArchiveAPI('http://127.0.0.1:4080');
const matches = await api.people({q: 'Your Name'});
const current = await api.person(matches.items[0].id);
await api.updatePerson(current.id, {
  version: current.version,
  profession: 'Teacher'
});
```

The local client loads `data/family-access.json` for localhost:4080. Elsewhere set `FAMILY_ARCHIVE_API_TOKEN` and, optionally, `FAMILY_ARCHIVE_URL` or `FAMILY_ARCHIVE_ACCESS_FILE`. Read fresh versions before PATCH. Reconcile a 409 conflict; do not blindly retry POST. `node scripts/family-api.mjs --help` lists CLI operations.

## GitHub Pages example

Pages serves a **read-only static demo**, not the SQLite server. The expanded Lincoln tree includes 39 deceased historical people across ten generations, from Samuel’s 1637 immigration to the Isham and Beckwith descendants in 1985. It includes cited family facts, three Library of Congress portraits, a preserved 1909 genealogy excerpt, blended households, migration and military stories. It is selective, not a complete or independently certified genealogy. [Sources and image rights](examples/lincoln/ATTRIBUTION.md) accompany the example. The audit entry is explicitly an example publication event, not a historical record.

```sh
npm test
npm run demo:build
npm run demo:serve
```

Browse `http://127.0.0.1:4173/family-archive/`. The builder always uses `examples/lincoln`; it never reads a running server or private `data/`. To publish a fork, select **GitHub Actions** as the Pages source. The included workflow tests, builds and deploys `dist/` when `main` changes. The demo supports browsing and an emulated subset of API reads; it cannot save edits or uploads. A complete write API requires self-hosting.

## Backup and restore

The server creates one SQLite backup per day while running. These database-only copies do **not** include media. To create a full data snapshot:

```sh
npm run backup -- /absolute/path/outside-this-repository/backup
```

This uses SQLite's online backup API, copies originals and configuration, checks database integrity and writes a SHA-256 manifest. The snapshot includes editing credentials and must stay private. Copy the complete snapshot to private storage. Retain the matching software version as well.

To restore, stop the destination server, preserve its existing data, place the snapshot's `data/` at your chosen `DATA_DIR`, and start the matching software version. Never overlay a running SQLite database or restore just JSON metadata when the original media are needed. Verify profiles and media after restoring. A snapshot permits concurrent appends but does not protect against an administrator deleting files while it runs.

## Development and contributions

Run `npm test` before proposing changes. `npm run test:containers` exercises a disposable two-container deployment when Docker is available. Tests use temporary archives. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Software is MIT licensed; your family data remains yours, and historical assets retain their separate rights notices.

## Research loop

The Research queue keeps questions, prior searches, citations, blockers and follow-up leads. A bounded cycle balances family sides and preserves failed-search scope. Install the included `family-tree-research` Codex skill to drive the AI research workflow. See [research loop](docs/research-loop.md). Version 1.2 also includes the interactive family map.
