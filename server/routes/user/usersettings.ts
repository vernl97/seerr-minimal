import PlexTvAPI from '@server/api/plextv';
import { ApiErrorCode } from '@server/constants/error';
import { UserType } from '@server/constants/user';
import { getRepository } from '@server/datasource';
import { User } from '@server/entity/User';
import type { UserSettingsGeneralResponse } from '@server/interfaces/api/userSettingsInterfaces';
import { Permission } from '@server/lib/permissions';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import { ApiError } from '@server/types/error';
import {
  isOwnProfile,
  isOwnProfileOrAdmin,
} from '@server/utils/profileMiddleware';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import { Not } from 'typeorm';
import { canMakePermissionsChange, canModifyUser } from '.';

const userSettingsRoutes = Router({ mergeParams: true });

userSettingsRoutes.get<{ id: string }, UserSettingsGeneralResponse>(
  '/main',
  isOwnProfileOrAdmin(),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      return res.status(200).json({
        username: user.username,
        email: user.email,
      });
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.post<
  { id: string },
  UserSettingsGeneralResponse,
  UserSettingsGeneralResponse
>(
  '/main',
  isOwnProfileOrAdmin(),
  validateBody({ username: 'string?', email: 'string?' }),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      // "Owner" user settings cannot be modified by other users
      if (
        (user.id === 1 && req.user?.id !== 1) ||
        !canModifyUser(user, req.user)
      ) {
        return next({
          status: 403,
          message: "You do not have permission to modify this user's settings.",
        });
      }

      const oldEmail = user.email;
      user.username = req.body.username;
      if (user.userType !== UserType.PLEX) {
        user.email = req.body.email || user.email;
      }

      const existingUser = await userRepository.findOne({
        where: { email: user.email, id: Not(user.id) },
      });

      if (oldEmail !== user.email && existingUser) {
        throw new ApiError(400, ApiErrorCode.InvalidEmail);
      }

      const savedUser = await userRepository.save(user);

      return res.status(200).json({
        username: savedUser.username,
        email: savedUser.email,
      });
    } catch (e) {
      if (e.errorCode) {
        return next({
          status: e.statusCode,
          message: e.errorCode,
        });
      }
      return next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.get<{ id: string }, { hasPassword: boolean }>(
  '/password',
  isOwnProfileOrAdmin(),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
        select: ['id', 'password'],
      });

      if (!user) {
        return next({ status: 404, message: 'User not found.' });
      }

      return res.status(200).json({ hasPassword: !!user.password });
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.post<
  { id: string },
  null,
  { currentPassword?: string; newPassword: string }
>(
  '/password',
  isOwnProfileOrAdmin(),
  validateBody({ currentPassword: 'string?', newPassword: 'string' }),
  async (req, res, next) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository.findOne({
        where: { id: Number(req.params.id) },
      });

      const userWithPassword = await userRepository.findOne({
        select: ['id', 'password'],
        where: { id: Number(req.params.id) },
      });

      if (!user || !userWithPassword) {
        return next({ status: 404, message: 'User not found.' });
      }

      if (req.body.newPassword.length < 8) {
        return next({
          status: 400,
          message: 'Password must be at least 8 characters.',
        });
      }

      if (
        (user.id === 1 && req.user?.id !== 1) ||
        (user.hasPermission(Permission.ADMIN) &&
          user.id !== req.user?.id &&
          req.user?.id !== 1)
      ) {
        return next({
          status: 403,
          message: "You do not have permission to modify this user's password.",
        });
      }

      // If the user has the permission to manage users and they are not
      // editing themselves, we will just set the new password
      if (
        req.user?.hasPermission(Permission.MANAGE_USERS) &&
        req.user?.id !== user.id
      ) {
        await user.setPassword(req.body.newPassword);
        await userRepository.save(user);
        logger.debug('Password overriden by user.', {
          label: 'User Settings',
          userEmail: user.email,
          changingUser: req.user.email,
        });
        return res.status(204).send();
      }

      // If the user has a password, we need to check the currentPassword is correct
      if (
        userWithPassword.password &&
        (!req.body.currentPassword ||
          !(await userWithPassword.passwordMatch(req.body.currentPassword)))
      ) {
        logger.debug(
          'Attempt to change password for user failed. Invalid current password provided.',
          { label: 'User Settings', userEmail: user.email }
        );
        return next({ status: 403, message: 'Current password is invalid.' });
      }

      await user.setPassword(req.body.newPassword);
      await userRepository.save(user);

      return res.status(204).send();
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

userSettingsRoutes.post<{ authToken: string }>(
  '/linked-accounts/plex',
  isOwnProfile(),
  validateBody({ authToken: 'string' }),
  async (req, res) => {
    const userRepository = getRepository(User);

    if (!req.user) {
      return res.status(404).json({ code: ApiErrorCode.Unauthorized });
    }
    // First we need to use this auth token to get the user's email from plex.tv
    const plextv = new PlexTvAPI(req.body.authToken);
    const account = await plextv.getUser();

    // Do not allow linking of an already linked account
    if (await userRepository.exist({ where: { plexId: account.id } })) {
      return res.status(422).json({
        message: 'This Plex account is already linked to a Seerr user',
      });
    }

    const user = req.user;

    // Emails do not match
    if (user.email !== account.email) {
      return res.status(422).json({
        message:
          'This Plex account is registered under a different email address.',
      });
    }

    // valid plex user found, link to current user
    user.userType = UserType.PLEX;
    user.plexId = account.id;
    user.plexUsername = account.username;
    user.plexToken = account.authToken;
    await userRepository.save(user);

    return res.status(204).send();
  }
);

userSettingsRoutes.delete<{ id: string }>(
  '/linked-accounts/plex',
  isOwnProfileOrAdmin(),
  async (req, res) => {
    const userRepository = getRepository(User);

    try {
      const user = await userRepository
        .createQueryBuilder('user')
        .addSelect('user.password')
        .where({
          id: Number(req.params.id),
        })
        .getOne();

      if (!user) {
        return res.status(404).json({ message: 'User not found.' });
      }

      if (user.id === 1) {
        return res.status(400).json({
          message:
            'Cannot unlink media server accounts for the primary administrator.',
        });
      }

      if (!canModifyUser(user, req.user)) {
        return res.status(403).json({
          message: "You do not have permission to modify this user's settings.",
        });
      }

      if (!user.email || !user.password) {
        return res.status(400).json({
          message: 'User does not have a local email or password set.',
        });
      }

      user.userType = UserType.LOCAL;
      user.plexId = null;
      user.plexUsername = null;
      user.plexToken = null;
      await userRepository.save(user);

      return res.status(204).send();
    } catch (e) {
      return res.status(500).json({ message: e.message });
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
