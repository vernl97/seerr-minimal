# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A deliberately minimal fork of Seerr: users search for a **movie**, open a slim details page, request it, and see their requests. Users can also paste a public **Letterboxd list** link (`/import`), see its movies and pick which to request. Every request is sent to Radarr immediately. Admins manage users, delete requests and configure Radarr. Users check request status on the site itself. There is **no TV, no discover/trending/genres, no issues, watchlists, blocklist, override rules, Sonarr, Tautulli, Jellyfin or Emby**, and also **no 4K requests, request quotas, advanced request options (per-request server/profile/folder/user), notifications of any kind (email, web push, Discord, …), password-reset emails, translations (English only), Logs/Jobs/About/Network settings pages, outbound HTTP proxy or DNS cache, or PWA splash screens**. There is exactly **one Radarr server** (`settings.radarr` is a single optional object, not a list); requests always go to it with its profile and folder; admins set passwords for local users directly, and users have **no settings of their own** (no profile page, username/email editing, self password change or Plex account linking). Plex is used only for sign-in and importing users (the Plex server is picked from the admin's plex.tv servers; only its `machineId` is stored, to check users' access); movie availability comes **only from Radarr** (the Radarr scan marks movies available, the availability sync resets them when Radarr loses the file). Keep changes within this scope unless asked.

**Keep it simple.** Every change and new feature must keep the app simple. The focus is always searching for a movie and then adding (requesting) it; anything that distracts from that flow, adds clutter, extra steps or more options should be left out or simplified.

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

pnpm migration:generate server/migration/<Name>
WITH_MIGRATIONS=true pnpm db:seed-test      # seeds config/ with test users admin@seerr.dev / demo@seerr.dev (password test1234)
```

Commits follow Conventional Commits (nothing enforces it; run `pnpm format` and `pnpm lint` before committing).

## Architecture

**Bootstrap (`server/index.ts`)**: initializes the TypeORM `dataSource`, runs DB migrations (production only), loads and migrates settings, starts scheduled jobs once a user exists (`server/job/schedule.ts`: plain `setInterval`s with fixed intervals in code — Radarr scan hourly, retry of failed requests from the last 7 days hourly, download sync every minute, availability sync daily, plus scan → retry → sync once a minute after boot; nothing about jobs is in settings), then mounts security headers, CSRF, sessions, `/api/v1` routes (unknown paths there return a JSON 404) and the Next handler. Posters load straight from `image.tmdb.org` (`Common/CachedImage` is just an unoptimised `next/image`).

- There is no OpenAPI spec. Every route that takes a JSON body declares it with `validateBody({ field: 'string', other: 'number?' })` (`server/utils/validateBody.ts`), which returns 400 on a wrong type and strips unlisted keys, so a new body field must be added there or the handler never sees it. Query and path params are parsed in the handlers (`Number(...)`, `switch` with a default).
- `server/routes/index.ts` wires sub-routers and applies `checkUser` + `isAuthenticated(Permission.X)` (`server/middleware/auth.ts`, bitflags in `server/lib/permissions.ts`; TV/issue/blocklist/4K bits still exist in the enum because they are stored in the DB). The UI only knows two roles: admins (`ADMIN`, set by the owner with one toggle on a user's Permissions page) and everyone else (`REQUEST`, given to every new user).
- Request bodies still carry `mediaType`; `MediaRequest.request()` rejects anything but `movie`.

**Database (`server/datasource.ts`)**: TypeORM with SQLite only (`config/db/db.sqlite3`). Entities: `Media`, `MediaRequest`, `Session`, `User`. Dev uses `synchronize: true`; production runs migrations on boot, so **every schema change needs a migration in `server/migration/`**. History starts at `*-Baseline.ts`, which creates the schema on a fresh install and adopts databases built by the old upstream migrations unchanged. `migration:generate` does not drop tables of deleted entities; add those drops by hand. Request side effects (sending to Radarr, status propagation) live in `server/subscriber/`.

**Settings (`server/lib/settings/`)**: JSON at `$CONFIG_DIRECTORY/settings.json` (default `config/settings.json`) via the `getSettings()` singleton. `trustProxy` and `csrfProtection` live in `main` and need a restart (`server/utils/restartFlag.ts`). Shape changes to existing settings need a numbered migration in `server/lib/settings/migrations/`; every migration runs on every boot, so each must be idempotent and tolerate shapes produced by later ones; the folder may be empty.

**Integrations**: `server/api/` holds TMDB, Radarr (`servarr/`), plex.tv (`plextv.ts`: sign-in, user import and listing the admin's owned servers; nothing talks to the Plex server itself), Letterboxd (`letterboxd.ts`: scrapes list pages and each film page's `data-tmdb-id`, since there is no public API; `POST /api/v1/letterboxd/list` starts reading a list in the background (in-memory job, no cap on list size) and the client polls `GET /api/v1/letterboxd/list/:id` for progress and the result; it only reads, the client then sends the picked movies to `POST /request` one by one); `server/lib/scanners/radarr` updates availability.

**Frontend (`src/`)**: pages in `src/pages/` wrap components in `src/components/`. `components/Layout` is a top header (title, `NavLinks`, `SearchInput`, `ThemeToggle`, `UserDropdown`) plus `MobileMenu` at the bottom on phones; there is no sidebar. Home (`components/Home`) has the hero search with request counters and a poster grid (`Home/RequestPoster`); `/requests` shows the same posters to regular users and detailed rows to managers. Users only ever see three states, Available / On the way / Failed: `src/utils/requestState.ts` maps requests and media to them, and the request list's `ready` / `ontheway` / `problem` server filters match them. Requesting has no confirm step (`hooks/useRequestMovie`, which refreshes every cached request list); the user menu only signs out, and `/users/[id]/settings` (admins) has just Password (set another user's password) and Permissions (owner only). Search uses `/api/v1/search` (movies only) through `useDiscover` + `ListView`. Data fetching is SWR against `/api/v1`; forms Formik + Yup. Imports use `@app/*` (→ `src/`) and `@server/*` (→ `server/`); ESLint forbids relative imports except within the same folder and enforces `import type`.

**Styling and theme**: the look copies the owner's "server starter" site: Fraunces (headings, `font-serif`) and Figtree (body), loaded from Google Fonts in `src/pages/_document.tsx`; cream key-style primary buttons (`shadow-key`); status colours blue = available (`indigo-400`), ginger = on the way (`orange-400`), pink = failed (`purple-400`). Tailwind's `white`, `gray`, `indigo`, `purple` and `orange` are **CSS variables** (`--c-*` RGB channels at the top of `src/styles/globals.css`) with a light palette on `:root` and a dark one for `prefers-color-scheme: dark` or `data-theme="dark"`. The gray scale is inverted in light mode (`gray-900` is always the page, `gray-200` always the main text), so keep using the existing classes rather than hex values, and draw overlays with `rgb(var(--c-gray-900) / <alpha>)` so they follow the theme. `ThemeToggle` stores an explicit choice in `localStorage.theme`; an inline script in `_document.tsx` applies it before first paint.

**Strings**: the app is English only and has no i18n library. Each component keeps its text in a plain `const messages = {...}` object (shared ones in `src/i18n/globalMessages.ts`) and renders it directly. Messages with `{placeholders}` or `<tag>…</tag>` markup go through `formatMessage(message, values)` from `src/utils/formatMessage.ts`, which also has English `formatDate`/`formatNumber`; relative times use `components/Common/RelativeTime`. Images are not run through Next's optimiser (`images.unoptimized`), so `sharp` is not used.

## Git and upstream

This is a GitHub fork of `seerr-team/seerr` (`origin` = `vernl97/seerr-minimal`, `upstream` = `seerr-team/seerr`, default branch `main`; `minimal` is kept equal to it). History is rebased on upstream commit `c0759ce0` (2026-10-29). Do not `git merge upstream/develop`: the fork deleted most of upstream, so a merge is mostly conflicts. Instead `git fetch upstream develop`, look at `git log c0759ce0..upstream/develop` and cherry-pick only fixes for code that still exists here (security advisories first), adapting them by hand. Record the last upstream commit reviewed here when you sync (reviewed up to `a60e1da6`, 2026-12-05). `gh` has no `delete_repo` scope.

## Deployment

Runs on the owner's home server `lahserv` (SSH alias; Docker Compose stack in `~/docker/mediastack/docker-compose.yaml`, service `seerr-minimal` on the `ingress_net` network behind Nginx Proxy Manager, next to the untouched upstream `overseerr` container). Source lives in `~/docker/mediastack/seerr-minimal-src`, config/DB in `~/docker/mediastack/seerr-minimal` (covered by the nightly volume backup). The `mediastack` folder itself is root-owned, so new folders there need the owner to run sudo. From the container, Radarr is `radarr:7878`. Redeploy:

```bash
rsync -az --delete --exclude node_modules --exclude .next --exclude dist --exclude 'config/*' --exclude .git --exclude cache ./ lahserv:~/docker/mediastack/seerr-minimal-src/
ssh lahserv 'cd ~/docker/mediastack && SEERR_MINIMAL_TAG=$(date +%Y%m%d%H%M) docker compose up -d --build seerr-minimal'
```

The client compares its build-time `commitTag` with `/api/v1/status` and shows a "Seerr Updated" modal on mismatch; the Dockerfile defaults `COMMIT_TAG` to `local` in both stages so they always agree, and the compose `SEERR_MINIMAL_TAG` arg gives each deploy a new tag.

## Tests

`node:test` + `node:assert` (not Jest), run through `server/test/index.mts`. Route tests mount a router on a fresh Express app and use supertest; call `setupTestDb()` from `server/test/db.ts`. `server/test/setup.ts` **blocks all non-loopback network requests** and fails the suite if any were attempted — stub API clients (e.g. `mock.method(TheMovieDb.prototype, ...)`) or set `ALLOW_NETWORK=true` deliberately. `VERBOSE=true` shows logger output (`server/logger.ts`, a small console logger honouring `LOG_LEVEL`).
