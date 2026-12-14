# Container deployment

Requires a working Docker engine and Compose v2. Linux x86-64 and ARM64 use the multi-platform Node and unprivileged Nginx base images. Builds have no external JavaScript package installation.

## Explore the Lincoln example

```sh
docker compose up --build -d --wait
```

Open `http://127.0.0.1:8080`. This is a full editable server backed by a persistent Docker volume. The public GitHub Pages demo remains read-only.

## Start your own family instead

Run setup **before the first server start**, using a new volume:

```sh
docker compose build
docker compose run --rm backend node scripts/setup-family.mjs \
  --name "Our Family Archive" --person "Your Name"
docker compose up -d --wait
```

Setup refuses to overwrite an existing database or seed. An existing demo volume is still an existing archive; use a different Compose project name for a new family. For example, use `docker compose -p my-family ...` consistently with every command. That project gets a separate data volume.

Read your generated family code locally:

```sh
docker compose exec backend node -p \
  "JSON.parse(require('fs').readFileSync('/data/family-access.json','utf8')).familyCode"
```

The same private file contains the owner API token. The browser asks editors to select themselves from the tree and enter the family code. Credentials and records stay in the backend volume; they are never built into the frontend image.

## Network and storage

Only the frontend port is published, on loopback by default. Set `ARCHIVE_PORT=8090` to choose another host port, or `ARCHIVE_BIND=0.0.0.0` for LAN access. For internet hosting, use an HTTPS ingress that preserves the original Host and sends `X-Forwarded-Proto: https`. Nginx forwards that signal so sessions use Secure cookies. Trust that header only from your ingress; configure the edge to replace client-supplied forwarding headers. The frontend and API remain one browser origin, with no permissive CORS configuration.

The named `archive-data` volume contains `archive.sqlite`, originals, configuration, credentials and daily database snapshots. Both containers run without root and have read-only root filesystems with temporary scratch space. The backend waits to become healthy before the frontend starts. Application restart and image replacement preserve the volume. One backend is supported for this SQLite configuration; see the [database decision](architecture.md).

An HTTP frontend health check confirms that Nginx is responding. The backend has its own database/API health check. Inspect both:

```sh
docker compose ps
docker compose logs --tail 50
curl http://127.0.0.1:8080/api/v1/health
```

## Backup without stopping the archive

```sh
docker compose exec backend node scripts/backup.mjs /tmp/archive-backup
docker compose cp backend:/tmp/archive-backup ./private-backup
```

Choose a fresh `/tmp` directory for every run; the backup tool refuses overwrite. Copy the result out before replacing/restarting the container because `/tmp` is temporary. The full snapshot includes credentials, originals and a SHA-256 manifest. Store it privately outside this Git repository and retain the matching software version. The JSON export alone does not contain original file bytes.

To restore, stop the destination backend, preserve its old volume, and copy the snapshot's complete `data/` into a new volume accessible to the backend's `node` user (UID 1000). Start the matching software, verify `/api/v1/health`, sample profiles and original downloads. Never overlay a running SQLite file. Do not mount an existing private archive's live database into a second writer for testing.

## Updates and verification

```sh
git pull
docker compose up --build -d --wait
```

`docker compose down` stops the app and retains data. Removing volumes is a separate destructive operation. The integration check uses a uniquely named disposable project and removes only its own test volume:

```sh
npm run test:containers
```

It checks the real browser-facing proxy, gated edits, version conflicts, self-selected audit identity, uploads, byte ranges, backup and persistence across a backend restart. Docker is optional for ordinary `npm test` and the static Pages build.
