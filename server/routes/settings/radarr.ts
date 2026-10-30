import RadarrAPI from '@server/api/servarr/radarr';
import type { RadarrSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';

const radarrRoutes = Router();

// The response is null until Radarr is configured.
radarrRoutes.get('/', (_req, res) => {
  res.status(200).json(getSettings().radarr ?? null);
});

radarrRoutes.put<undefined, RadarrSettings, RadarrSettings>(
  '/',
  validateBody({
    hostname: 'string',
    port: 'number',
    apiKey: 'string',
    useSsl: 'boolean',
    baseUrl: 'string?',
    activeProfileId: 'number',
    activeProfileName: 'string',
    activeDirectory: 'string',
    minimumAvailability: 'string',
    tags: 'number[]',
    externalUrl: 'string?',
    syncEnabled: 'boolean',
    preventSearch: 'boolean',
    tagRequests: 'boolean',
  }),
  async (req, res) => {
    const settings = getSettings();

    settings.radarr = req.body;
    await settings.save();

    return res.status(200).json(settings.radarr);
  }
);

radarrRoutes.delete('/', async (_req, res) => {
  const settings = getSettings();

  settings.radarr = undefined;
  await settings.save();

  return res.status(204).send();
});

radarrRoutes.post<
  undefined,
  Record<string, unknown>,
  RadarrSettings & { tagLabel?: string }
>(
  '/test',
  validateBody({
    hostname: 'string',
    port: 'number',
    apiKey: 'string',
    useSsl: 'boolean',
    baseUrl: 'string?',
  }),
  async (req, res, next) => {
    try {
      const radarr = new RadarrAPI({
        apiKey: req.body.apiKey,
        url: RadarrAPI.buildUrl(req.body, '/api/v3'),
      });

      const urlBase = await radarr
        .getSystemStatus()
        .then((value) => value.urlBase)
        .catch(() => req.body.baseUrl);
      const profiles = await radarr.getProfiles();
      const folders = await radarr.getRootFolders();
      const tags = await radarr.getTags();

      return res.status(200).json({
        profiles,
        rootFolders: folders.map((folder) => ({
          id: folder.id,
          path: folder.path,
        })),
        tags,
        urlBase,
      });
    } catch (e) {
      logger.error('Failed to test Radarr', {
        label: 'Radarr',
        message: e.message,
      });

      next({ status: 500, message: 'Failed to connect to Radarr' });
    }
  }
);

export default radarrRoutes;
