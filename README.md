# Seerr Minimal

A stripped-down fork of [Seerr](https://github.com/seerr-team/seerr) for requesting **movies**, and nothing else.

- Search for a movie, open it, request it, and follow your requests on the home page.
- Sign in with Plex (users can be imported from your Plex server) or with a local email/password account.
- Requests go to [Radarr](https://radarr.video/); whether a movie is available is read from Radarr.
- Admins approve or decline requests, manage users and quotas, and configure notification agents (Discord, email, Gotify, ntfy, Pushbullet, Pushover, Slack, Telegram, webhook, web push).
- Light and dark theme, following your system setting, with a toggle in the header.
- Supports **SQLite** (default) and **PostgreSQL**.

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
3. **Configure Radarr**: add at least one Radarr server and mark it as default (add a second one marked 4K if you want 4K requests).

Radarr is scanned hourly to pick up downloaded movies; the schedule can be changed under Settings → Jobs & Cache. The "Version Check" option under Settings → General compares against upstream Seerr and can be turned off.

### PostgreSQL

Set `DB_TYPE=postgres` plus `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS` and `DB_NAME` (see `compose.postgres.yaml`). Migrations run on startup.

## Development

Requires Node 22 and pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

The app runs at http://localhost:5055 and the API docs at http://localhost:5055/api-docs. `pnpm typecheck`, `pnpm lint` and `pnpm test` cover the checks; see [CLAUDE.md](./CLAUDE.md) for commands and architecture notes.

## Credits

Based on [Seerr](https://github.com/seerr-team/seerr) (the successor to Overseerr and Jellyseerr) by the Seerr team and contributors, released under the [MIT License](./LICENSE). This fork is not affiliated with or supported by the Seerr project.
