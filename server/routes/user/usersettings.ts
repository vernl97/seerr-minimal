import { getRepository } from '@server/datasource';
import { User } from '@server/entity/User';
import { Permission } from '@server/lib/permissions';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import { canMakePermissionsChange, canModifyUser } from '.';

const userSettingsRoutes = Router({ mergeParams: true });

// Admins set passwords for other users; nobody changes their own
userSettingsRoutes.post<{ id: string }, null, { newPassword: string }>(
  '/password',
  isAuthenticated(Permission.MANAGE_USERS),
  validateBody({ newPassword: 'string' }),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      if (req.body.newPassword.length < 8) {
        return next({
          status: 400,
          message: 'Password must be at least 8 characters.',
        });
      }

      if (
        user.id === 1 ||
        user.id === req.user?.id ||
        !canModifyUser(user, req.user)
      ) {
        return next({
          status: 403,
          message: "You do not have permission to modify this user's password.",
        });
      }

      await user.setPassword(req.body.newPassword);
      await userRepository.save(user);
      logger.debug('Password set by admin.', {
        label: 'User Settings',
        userEmail: user.email,
        changingUser: req.user?.email,
      });

      return res.status(204).send();
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.get<{ id: string }, { permissions?: number }>(
  '/permissions',
  isAuthenticated(Permission.MANAGE_USERS),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      return res.status(200).json({ permissions: user.permissions });
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.post<
  { id: string },
  { permissions?: number },
  { permissions: number }
>(
  '/permissions',
  isAuthenticated(Permission.MANAGE_USERS),
  validateBody({ permissions: 'number' }),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      // "Owner" user permissions cannot be modified, and users cannot set their own permissions
      if (
        user.id === 1 ||
        req.user?.id === user.id ||
        !canModifyUser(user, req.user)
      ) {
        return next({
          status: 403,
          message: 'You do not have permission to modify this user',
        });
      }

      if (!canMakePermissionsChange(req.body.permissions, req.user)) {
        return next({
          status: 403,
          message: 'You do not have permission to grant this level of access',
        });
      }
      user.permissions = req.body.permissions;

      await userRepository.save(user);

      return res.status(200).json({ permissions: user.permissions });
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

export default userSettingsRoutes;
