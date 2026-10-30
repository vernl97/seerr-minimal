# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A deliberately minimal fork of Seerr: users search for a **movie**, open a slim details page, request it, and see their requests. Admins approve/decline requests, manage users and configure Radarr and notifications. There is **no TV, no discover/trending/genres, no issues, watchlists, blocklist, override rules, Sonarr, Tautulli, Jellyfin or Emby**. Plex is used only for sign-in and importing users; movie availability comes **only from Radarr** (the Radarr scan marks movies available, the availability sync resets them when Radarr loses the file). Keep changes within this scope unless asked.

It is a single Node process: a custom Express server (`server/`) that also serves a Next.js pages-router frontend (`src/`). Requires Node 22 and pnpm 10 (`preinstall` enforces pnpm; `devenv.nix` provides both).

## Commands

```bash
pnpm install
pnpm dev                 # nodemon + ts-node on server/index.ts; Next runs in dev mode inside it, at http://localhost:5055
pnpm build               # next build + server tsc into dist/
pnpm start               # production server from dist/ (runs DB migrations on boot)

pnpm lint
pnpm format
pnpm typecheck           # server (server/tsconfig.json) and client (root tsconfig.json) separately

pnpm test                                        # all server/**/*.test.ts and src/**/*.test.ts
pnpm test server/routes/request.test.ts          # single file
pnpm test server/routes/request.test.ts -m "name pattern"

pnpm i18n:extract        # regenerate src/i18n/locale/en.json and server/i18n/locale/en.json
node bin/check-i18n.js   # fails if en.json files are out of sync with source

pnpm migration:generate server/migration/sqlite/<Name>
DB_TYPE=postgres pnpm migration:generate server/migration/postgres/<Name>
WITH_MIGRATIONS=true pnpm cypress:prepare   # seeds config/ with test users admin@seerr.dev / demo@seerr.dev (password test1234)
```

Postgres for local dev: `compose.postgres.yaml`. Commits follow Conventional Commits.

## Architecture

**Bootstrap (`server/index.ts`)**: initializes the TypeORM `dataSource`, runs DB migrations (production only), loads and migrates settings, starts scheduled jobs (`server/job/schedule.ts`: Radarr scan, availability sync, download sync, Plex token refresh, image cache cleanup) once a user exists, then mounts sessions, CSRF, Swagger UI at `/api-docs`, **express-openapi-validator against `seerr-api.yml`**, `/api/v1` routes, `/imageproxy`, and the Next handler.

- Every API request is validated against `seerr-api.yml`. Adding or changing an endpoint, query param or body shape requires updating the spec, or requests are rejected.
- `server/routes/index.ts` wires sub-routers and applies `checkUser` + `isAuthenticated(Permission.X)` (`server/middleware/auth.ts`, bitflags in `server/lib/permissions.ts`; TV/issue/blocklist bits still exist in the enum because they are stored in the DB, but the UI no longer exposes them).
- Request bodies still carry `mediaType`; `MediaRequest.request()` rejects anything but `movie`.

**Database (`server/datasource.ts`)**: TypeORM with SQLite (default) or Postgres (`DB_TYPE=postgres`). Entities: `Media`, `MediaRequest`, `Session`, `User`, `UserPushSubscription`, `UserSettings`. Dev SQLite uses `synchronize: true`; production and Postgres use migrations, so **every schema change needs a migration in both `server/migration/sqlite/` and `server/migration/postgres/`**. `migration:generate` does not drop tables of deleted entities; add those drops by hand (see `*-MinimalMoviesOnly.ts`). Request side effects (sending to Radarr, notifications, status propagation) live in `server/subscriber/`.

**Settings (`server/lib/settings/`)**: JSON at `$CONFIG_DIRECTORY/settings.json` (default `config/settings.json`) via the `getSettings()` singleton. Shape changes to existing settings need a numbered migration in `server/lib/settings/migrations/` (the migrator requires the directory to contain at least one file).

**Integrations**: `server/api/` holds TMDB, Radarr (`servarr/`), plex.tv (`plextv.ts`, sign-in and user import) and a minimal Plex server client (`plexapi.ts`, used only to resolve the server's machine ID); `server/lib/scanners/radarr` updates availability; `server/lib/notifications/agents/` has one class per agent.

**Frontend (`src/`)**: pages in `src/pages/` wrap components in `src/components/`. Home (`components/Home`) lists the user's requests; search uses `/api/v1/search` (movies only) through `useDiscover` + `ListView`. Data fetching is SWR against `/api/v1`; styling Tailwind; forms Formik + Yup. Imports use `@app/*` (→ `src/`) and `@server/*` (→ `server/`); ESLint forbids relative imports except within the same folder and enforces `import type`.

**i18n**: strings are declared with `defineMessages(prefix, {...})` (`src/utils/defineMessages.ts`). After changing strings run `pnpm i18n:extract`. Only edit `en.json`; other locale files still carry stale upstream keys, which is harmless.

## Tests

`node:test` + `node:assert` (not Jest), run through `server/test/index.mts`. Route tests mount a router on a fresh Express app and use supertest; call `setupTestDb()` from `server/test/db.ts`. `server/test/setup.ts` **blocks all non-loopback network requests** and fails the suite if any were attempted — stub API clients (e.g. `mock.method(TheMovieDb.prototype, ...)`) or set `ALLOW_NETWORK=true` deliberately. `VERBOSE=true` shows logger output.
