import type { StatusResponse } from '@server/interfaces/api/settingsInterfaces';
import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import settingsRoutes from '@server/routes/settings';
import {
  appDataPath,
  appDataPermissions,
  appDataStatus,
} from '@server/utils/appDataVolume';
import { getAppVersion, getCommitTag } from '@server/utils/appVersion';
import restartFlag from '@server/utils/restartFlag';
import { Router } from 'express';
import authRoutes from './auth';
import letterboxdRoutes from './letterboxd';
import mediaRoutes from './media';
import movieRoutes from './movie';
import requestRoutes from './request';
import searchRoutes from './search';
import user from './user';

const router = Router();

router.use(checkUser);

router.get<unknown, StatusResponse>('/status', (_req, res) => {
  return res.status(200).json({
    version: getAppVersion(),
    commitTag: getCommitTag(),
    restartRequired: restartFlag.isSet(),
  });
});

router.get('/status/appdata', (_req, res) => {
  const appData = appDataStatus();
  // The path is public, so only reveal it when the warning needs it
  return res.status(200).json({
    appData,
    ...(!appData && { appDataPath: appDataPath() }),
    appDataPermissions: appDataPermissions(),
  });
});

router.use('/user', isAuthenticated(), user);
router.get('/settings/public', (_req, res) => {
  return res.status(200).json(getSettings().fullPublicSettings);
});
router.use('/settings', isAuthenticated(Permission.ADMIN), settingsRoutes);
router.use('/search', isAuthenticated(), searchRoutes);
router.use('/request', isAuthenticated(), requestRoutes);
router.use('/movie', isAuthenticated(), movieRoutes);
router.use('/media', isAuthenticated(), mediaRoutes);
router.use(
  '/letterboxd',
  isAuthenticated([Permission.REQUEST, Permission.REQUEST_MOVIE], {
    type: 'or',
  }),
  letterboxdRoutes
);
router.use('/auth', authRoutes);

router.get('/', (_req, res) => {
  return res.status(200).json({
    api: 'Seerr API',
    version: '1.0',
  });
});

export default router;
