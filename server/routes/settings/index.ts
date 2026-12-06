import PlexTvAPI from '@server/api/plextv';
import { getRepository } from '@server/datasource';
import { User } from '@server/entity/User';
import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import radarrRoutes from './radarr';

const settingsRoutes = Router();

settingsRoutes.use('/radarr', radarrRoutes);

settingsRoutes.get('/main', (_req, res) => {
  res.status(200).json(getSettings().main);
});

settingsRoutes.post(
  '/main',
  validateBody({
    applicationTitle: 'string?',
    applicationUrl: 'string?',
    localLogin: 'boolean?',
    mediaServerLogin: 'boolean?',
    newPlexLogin: 'boolean?',
    csrfProtection: 'boolean?',
    trustProxy: 'boolean?',
  }),
  async (req, res) => {
    const settings = getSettings();

    settings.main = req.body;
    await settings.save();

    return res.status(200).json(settings.main);
  }
);

settingsRoutes.get('/plex', (_req, res) => {
  const settings = getSettings();

  res.status(200).json(settings.plex);
});

const getOwnedPlexServers = async () => {
  const admin = await getRepository(User).findOneOrFail({
    select: { id: true, plexToken: true },
    where: { id: 1 },
  });
  return admin.plexToken ? new PlexTvAPI(admin.plexToken).getServers() : [];
};

settingsRoutes.get('/plex/servers', async (_req, res, next) => {
  try {
    return res.status(200).json(await getOwnedPlexServers());
  } catch (e) {
    logger.error('Something went wrong retrieving Plex server list', {
      label: 'API',
      errorMessage: e.message,
    });
    return next({
      status: 500,
      message: 'Unable to retrieve Plex server list.',
    });
  }
});

settingsRoutes.post(
  '/plex',
  validateBody({ machineId: 'string' }),
  async (req, res, next) => {
    const settings = getSettings();
    let server;
    try {
      server = (await getOwnedPlexServers()).find(
        (s) => s.machineId === req.body.machineId
      );
    } catch (e) {
      logger.error('Something went wrong retrieving Plex server list', {
        label: 'API',
        errorMessage: e.message,
      });
      return next({
        status: 500,
        message: 'Unable to retrieve Plex server list.',
      });
    }

    if (!server) {
      return next({
        status: 400,
        message: 'That Plex server is not owned by the admin account.',
      });
    }

    settings.plex = { name: server.name, machineId: server.machineId };
    await settings.save();

    return res.status(200).json(settings.plex);
  }
);

settingsRoutes.get(
  '/plex/users',
  isAuthenticated(Permission.MANAGE_USERS),
  async (req, res, next) => {
    const userRepository = getRepository(User);
    const qb = userRepository.createQueryBuilder('user');

    try {
      const admin = await userRepository.findOneOrFail({
        select: { id: true, plexToken: true },
        where: { id: 1 },
      });
      const plexApi = new PlexTvAPI(admin.plexToken ?? '');
      const plexUsersResponse = await plexApi.getUsers();
      const plexUsers = plexUsersResponse.MediaContainer.User.map(
        (user) => user.$
      ).filter((user) => user.email);

      const unimportedPlexUsers: {
        id: string;
        title: string;
        username: string;
        email: string;
        thumb: string;
      }[] = [];

      const plexIds = plexUsers.map((plexUser) => plexUser.id);
      const plexEmails = plexUsers.map((plexUser) =>
        plexUser.email.toLowerCase()
      );
      if (!plexIds.length) plexIds.push('-1');
      if (!plexEmails.length) plexEmails.push('@');

      const existingUsers = await qb
        .where('user.plexId IN (:...plexIds)', { plexIds })
        .orWhere('user.email IN (:...plexEmails)', { plexEmails })
        .getMany();

      await Promise.all(
        plexUsers.map(async (plexUser) => {
          if (
            !existingUsers.find(
              (user) =>
                user.plexId === parseInt(plexUser.id) ||
                user.email === plexUser.email.toLowerCase()
            ) &&
            (await plexApi.checkUserAccess(
              parseInt(plexUser.id),
              plexUsersResponse
            ))
          ) {
            unimportedPlexUsers.push(plexUser);
          }
        })
      );

      return res
        .status(200)
        .json(
          unimportedPlexUsers.sort((a, b) =>
            a.username.localeCompare(b.username)
          )
        );
    } catch (e) {
      logger.error('Something went wrong getting unimported Plex users', {
        label: 'API',
        errorMessage: e.message,
      });
      next({
        status: 500,
        message: 'Unable to retrieve unimported Plex users.',
      });
    }
  }
);

settingsRoutes.post('/initialize', async (_req, res) => {
  const settings = getSettings();

  settings.public.initialized = true;
  await settings.save();

  return res.status(200).json(settings.public);
});

export default settingsRoutes;
