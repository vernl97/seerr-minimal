# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Seerr is a media request manager (successor to Overseerr/Jellyseerr) that integrates with Jellyfin, Plex and Emby media servers and with Sonarr/Radarr. It is a single Node process: a custom Express server (`server/`) that also serves a Next.js pages-router frontend (`src/`). Requires Node 22 and pnpm 10 (`preinstall` enforces pnpm; `devenv.nix` provides both).

## Commands

```bash
pnpm install
pnpm dev                 # nodemon + ts-node on server/index.ts; Next runs in dev mode inside it, at http://localhost:5055
pnpm build               # next build + server tsc into dist/ (copies templates & server i18n, rewrites path aliases)
pnpm start               # production server from dist/

pnpm lint                # eslint over server/ and src/
pnpm format              # prettier (organize-imports + tailwind plugins)
pnpm typecheck           # server (server/tsconfig.json) and client (root tsconfig.json) separately

pnpm test                                        # all server/**/*.test.ts and src/**/*.test.ts
pnpm test server/routes/request.test.ts          # single file
pnpm test server/routes/request.test.ts -m "name pattern"   # filter by test name
pnpm test --coverage

pnpm i18n:extract        # regenerate src/i18n/locale/en.json and server/i18n/locale/en.json
node bin/check-i18n.js   # fails if en.json files are out of sync with source

pnpm migration:generate server/migration/sqlite/<Name>                     # SQLite
DB_TYPE=postgres pnpm migration:generate server/migration/postgres/<Name>  # Postgres
pnpm cypress:build && pnpm start   # then pnpm cypress:open (e2e against :5055, creds in cypress.config.ts)
```

Postgres for local dev: `compose.postgres.yaml`. Commits follow Conventional Commits (commitlint + husky/lint-staged).

## Architecture

**Bootstrap (`server/index.ts`)**: runs the Overseerr→Seerr merge check, initializes the TypeORM `dataSource`, runs DB migrations (production only), loads settings, starts scheduled jobs (`server/job/schedule.ts`), then mounts Express middleware: sessions (stored in DB via connect-typeorm), CSRF, Swagger UI at `/api-docs`, **express-openapi-validator against `seerr-api.yml`**, then `/api/v1` routes, `/imageproxy`, `/avatarproxy`, and finally the Next request handler for everything else.

- Every API request is validated against `seerr-api.yml`. Adding or changing an endpoint, query param or body shape requires updating that spec, or requests will be rejected.
- `server/routes/index.ts` wires sub-routers and applies `checkUser` + `isAuthenticated(Permission.X)` (`server/middleware/auth.ts`, permission bitflags in `server/lib/permissions.ts`). The `/settings` router requires ADMIN.
- Request/response types shared with the frontend live in `server/interfaces/api/`.

**Database (`server/datasource.ts`)**: TypeORM with SQLite (default) or Postgres (`DB_TYPE=postgres`). Config is chosen by `NODE_ENV`: tests use in-memory SQLite with `synchronize`; dev SQLite uses `synchronize: true`; production and Postgres use migrations. **Every schema change needs a migration in both `server/migration/sqlite/` and `server/migration/postgres/`.** New entities must be registered in the `entities` array; entity lifecycle side effects (notifications, sending to Sonarr/Radarr, status propagation) live in `server/subscriber/`.

**Settings (`server/lib/settings/`)**: a JSON file at `$CONFIG_DIRECTORY/settings.json` (default `config/settings.json`), accessed via the `getSettings()` singleton. Shape changes to existing settings need a numbered migration in `server/lib/settings/migrations/`.

**Integrations**:
- `server/api/` — external API clients (TMDB, TVDB, Plex/plex.tv, Jellyfin/Emby, Sonarr/Radarr in `servarr/`, Tautulli, ratings), built on `ExternalAPI` (`externalapi.ts`) with caching.
- `server/lib/scanners/` — library scanners (plex, jellyfin, sonarr, radarr) extending `baseScanner.ts`, which update `Media`/`Season` availability.
- `server/lib/notifications/agents/` — one class per notification agent (discord, email, telegram, webpush, …) extending `agent.ts`. Email templates are pug files under `server/templates/`.
- `server/models/` map TMDB responses to API shapes; `server/lib/overrideRules.ts` applies per-request Sonarr/Radarr override rules.

**Frontend (`src/`)**: Next.js pages router; pages in `src/pages/` are thin wrappers around components in `src/components/`. Data fetching uses SWR against `/api/v1`; global state via contexts in `src/context/` (user, settings, language). Styling is Tailwind; forms use Formik + Yup. Imports use aliases `@app/*` (→ `src/`) and `@server/*` (→ `server/`); ESLint forbids relative imports except within the same folder, and enforces `import type` for type-only imports.

**i18n**: UI strings are declared with the project's `defineMessages(prefix, {...})` wrapper (`src/utils/defineMessages.ts`), which builds ids as `prefix.key`. After adding/changing strings run `pnpm i18n:extract` and commit the updated `en.json` (CI checks it). Only edit `en.json`; other locales come from the translation platform.

## Tests

Tests use Node's built-in `node:test` + `node:assert` (not Jest), run through `server/test/index.mts` with ts-node and `--experimental-test-module-mocks`. Route tests mount the router on a fresh Express app and drive it with supertest; call `setupTestDb()` from `server/test/db.ts` to seed and reset the in-memory DB per test. `server/test/setup.ts` **blocks all non-loopback network requests** and fails the suite if any were attempted — stub API clients (e.g. `mock.method(TheMovieDb.prototype, ...)`) instead, or set `ALLOW_NETWORK=true` deliberately. Set `VERBOSE=true` to see logger output.
