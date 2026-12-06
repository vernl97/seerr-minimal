# Seerr Minimal

A stripped-down fork of [Seerr](https://github.com/seerr-team/seerr) for requesting **movies**, and nothing else.

- Search for a movie, open it, request it, and follow your requests on the home page.
- Sign in with Plex (users can be imported from your Plex server) or with a local email/password account.
- Requests go to [Radarr](https://radarr.video/); whether a movie is available is read from Radarr.
- Paste a public Letterboxd list link on the Import page, pick movies from it and request them.
- Requests are sent to Radarr immediately, and failed ones are retried automatically for a week. Users see three states: Available, On the way, Failed. Admins manage users and configure Radarr.
- Light and dark theme, following your system setting, with a toggle in the header.
- Stores everything in **SQLite**.

Not included: TV shows, discover/trending/genre pages, Jellyfin/Emby, Sonarr, Tautulli, issues, watchlists, blocklists and override rules.

## Running with Docker

There is no published image; build it from this repository.

```yaml
services:
  seerr-minimal:
    build:
      context: ./seerr-minimal
      args:
        COMMIT_TAG: ${SEERR_MINIMAL_TAG:-local}
    container_name: seerr-minimal
    environment:
      TZ: Europe/Vienna
    volumes:
      - ./seerr-minimal-config:/app/config
    ports:
      - 5055:5055
    restart: unless-stopped
```

The container runs as uid 1000, so the config folder must be writable by that user. Pass a new `COMMIT_TAG` on every rebuild (for example `SEERR_MINIMAL_TAG=$(date +%Y%m%d%H%M) docker compose up -d --build`): open browser tabs compare it with the server's and offer to reload once after an update.

Then open `http://<host>:5055` and complete the three setup steps:

1. **Sign in** with the Plex account that owns your server; it becomes the admin.
2. **Configure Plex**: pick your server (used for sign-in and to check that imported users have access).
3. **Configure Radarr**: add your Radarr server; every request is sent there.

Radarr is scanned hourly to pick up downloaded movies. Behind a reverse proxy, turn on "Enable Proxy Support" under Settings → General so client IPs are logged correctly.

## Development

Requires Node 22 and pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

The app runs at http://localhost:5055. `pnpm typecheck`, `pnpm lint` and `pnpm test` cover the checks; see [CLAUDE.md](./CLAUDE.md) for commands and architecture notes.

## Credits

This is a real GitHub fork of Seerr: `origin` is [vernl97/seerr-minimal](https://github.com/vernl97/seerr-minimal), `upstream` is `seerr-team/seerr`, and the default branch is `main`. Our history is rebased on upstream commit `c0759ce0` (2026-10-29), so upstream fixes are cherry-picked rather than merged wholesale, because most of upstream's code has been removed here.

Based on [Seerr](https://github.com/seerr-team/seerr) (the successor to Overseerr and Jellyseerr) by the Seerr team and contributors, released under the [MIT License](./LICENSE). This fork is not affiliated with or supported by the Seerr project.
