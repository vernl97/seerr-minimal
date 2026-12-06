import PlexTvAPI from '@server/api/plextv';
import { UserType } from '@server/constants/user';
import { getRepository } from '@server/datasource';
import { User } from '@server/entity/User';
import { startJobs } from '@server/job/schedule';
import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import { validateBody } from '@server/utils/validateBody';
import bcrypt from 'bcrypt';
import type { Request } from 'express';
import { Router } from 'express';
import { LRUCache } from 'lru-cache';

const authRoutes = Router();

// Failed password sign-ins per IP and email, and per email from any IP,
// forgotten 15 minutes after the last one
const MAX_FAILED_LOGINS = 10;
const MAX_FAILED_LOGINS_PER_EMAIL = 50;
const failedLogins = new LRUCache<string, number>({
  max: 10000,
  ttl: 1000 * 60 * 15,
});

// Every attempt from an IP, whatever the email, reserves one of these before
// the password check and gives it back only on success. This bounds the
// bcrypt work and password spraying one IP can cause, also when it sends its
// attempts in parallel. Kept apart from the email counters so a flood of
// made-up emails can't evict them.
const MAX_FAILED_LOGINS_PER_IP = 30;
const ipAttempts = new LRUCache<string, number>({
  max: 10000,
  ttl: 1000 * 60 * 15,
});

// Compared against when the email is unknown, so the response takes as long
// as a real password check and doesn't reveal which emails have accounts
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);

// Starts a fresh session so an id set before sign-in can't be reused
const logIn = (req: Request, userId: number) =>
  new Promise<void>((resolve, reject) => {
    if (!req.session) {
      return resolve();
    }
    req.session.regenerate((err) => {
      if (err) {
        return reject(err);
      }
      req.session.userId = userId;
      resolve();
    });
  });

authRoutes.get('/me', isAuthenticated(), async (req, res, next) => {
  const userRepository = getRepository(User);
  if (!req.user) {
    return next({
      status: 401,
      message: 'Please sign in.',
    });
  }
  const user = await userRepository.findOneOrFail({
    where: { id: req.user.id },
  });

  return res.status(200).json(user);
});

authRoutes.post(
  '/plex',
  validateBody({ authToken: 'string' }),
  async (req, res, next) => {
    const settings = getSettings();
    const userRepository = getRepository(User);
    const body = req.body as { authToken?: string };

    if (!body.authToken) {
      return next({
        status: 400,
        message: 'Authentication token required.',
      });
    }

    // Setup always signs the first admin in through Plex.
    if (!settings.main.mediaServerLogin && (await userRepository.count()) > 0) {
      return next({
        status: 403,
        message: 'Plex login is disabled.',
      });
    }
    try {
      // First we need to use this auth token to get the user's email from plex.tv
      const plextv = new PlexTvAPI(body.authToken);
      const account = await plextv.getUser();

      // Next let's see if the user already exists
      let user = await userRepository
        .createQueryBuilder('user')
        .where('user.plexId = :id', { id: account.id })
        .orWhere('user.email = :email', {
          email: account.email.toLowerCase(),
        })
        .getOne();

      if (!user && !(await userRepository.count())) {
        user = new User({
          email: account.email,
          plexUsername: account.username,
          plexId: account.id,
          plexToken: account.authToken,
          permissions: Permission.ADMIN,
          avatar: account.thumb,
          userType: UserType.PLEX,
        });

        startJobs();

        await userRepository.save(user);
      } else {
        const mainUser = await userRepository.findOneOrFail({
          select: { id: true, plexToken: true, plexId: true, email: true },
          where: { id: 1 },
        });
        const mainPlexTv = new PlexTvAPI(mainUser.plexToken ?? '');

        if (!account.id) {
          logger.error('Plex ID was missing from Plex.tv response', {
            label: 'API',
            ip: req.ip,
            email: account.email,
            plexUsername: account.username,
          });

          return next({
            status: 500,
            message: 'Something went wrong. Try again.',
          });
        }

        if (
          account.id === mainUser.plexId ||
          (account.email === mainUser.email && !mainUser.plexId) ||
          (await mainPlexTv.checkUserAccess(account.id))
        ) {
          if (user) {
            if (!user.plexId) {
              logger.info(
                'Found matching Plex user; updating user with Plex data',
                {
                  label: 'API',
                  ip: req.ip,
                  email: user.email,
                  userId: user.id,
                  plexId: account.id,
                  plexUsername: account.username,
                }
              );
            }

            // Only the owner's token is ever used (to list servers and check
            // access); anyone else's would just be a full Plex login at rest
            user.plexToken = user.id === 1 ? body.authToken : null;
            user.plexId = account.id;
            user.avatar = account.thumb;
            user.email = account.email;
            user.plexUsername = account.username;
            user.userType = UserType.PLEX;

            await userRepository.save(user);
          } else if (!settings.main.newPlexLogin) {
            logger.warn(
              'Failed sign-in attempt by unimported Plex user with access to the media server',
              {
                label: 'API',
                ip: req.ip,
                email: account.email,
                plexId: account.id,
                plexUsername: account.username,
              }
            );
            return next({
              status: 403,
              message: 'Access denied.',
            });
          } else {
            logger.info(
              'Sign-in attempt from Plex user with access to the media server; creating new Seerr user',
              {
                label: 'API',
                ip: req.ip,
                email: account.email,
                plexId: account.id,
                plexUsername: account.username,
              }
            );
            user = new User({
              email: account.email,
              plexUsername: account.username,
              plexId: account.id,
              permissions: Permission.REQUEST,
              avatar: account.thumb,
              userType: UserType.PLEX,
            });

            await userRepository.save(user);
          }
        } else {
          logger.warn(
            'Failed sign-in attempt by Plex user without access to the media server',
            {
              label: 'API',
              ip: req.ip,
              email: account.email,
              plexId: account.id,
              plexUsername: account.username,
            }
          );
          return next({
            status: 403,
            message: 'Access denied.',
          });
        }
      }

      await logIn(req, user.id);

      return res.status(200).json(user?.filter() ?? {});
    } catch (e) {
      logger.error('Something went wrong authenticating with Plex account', {
        label: 'API',
        errorMessage: e.message,
        ip: req.ip,
      });
      return next({
        status: 500,
        message: 'Unable to authenticate.',
      });
    }
  }
);

authRoutes.post(
  '/local',
  validateBody({ email: 'string', password: 'string' }),
  async (req, res, next) => {
    const settings = getSettings();
    const userRepository = getRepository(User);
    const body = req.body as { email?: string; password?: string };

    if (!settings.main.localLogin) {
      return next({
        status: 403,
        message: 'Password sign-in is disabled.',
      });
    } else if (!body.email || !body.password) {
      return next({
        status: 400,
        message: 'You must provide both an email address and a password.',
      });
    }
    const emailKey = body.email.toLowerCase();
    const ipKey = req.ip ?? 'unknown';
    const throttleKey = `${ipKey}|${emailKey}`;
    const ipCount = ipAttempts.get(ipKey) ?? 0;
    if (
      ipCount >= MAX_FAILED_LOGINS_PER_IP ||
      (failedLogins.get(throttleKey) ?? 0) >= MAX_FAILED_LOGINS ||
      (failedLogins.get(emailKey) ?? 0) >= MAX_FAILED_LOGINS_PER_EMAIL
    ) {
      logger.warn('Too many failed sign-in attempts', {
        label: 'API',
        ip: req.ip,
        email: body.email,
      });
      return next({
        status: 429,
        message: 'Too many failed attempts. Try again later.',
      });
    }

    // Reserved before any await, so parallel attempts all count
    ipAttempts.set(ipKey, ipCount + 1);

    try {
      const user = await userRepository
        .createQueryBuilder('user')
        .select(['user.id', 'user.email', 'user.password', 'user.plexId'])
        .where('user.email = :email', { email: body.email.toLowerCase() })
        .getOne();

      if (!user) {
        await bcrypt.compare(body.password, DUMMY_HASH);
      }
      if (!user || !(await user.passwordMatch(body.password))) {
        logger.warn('Failed sign-in attempt using invalid Seerr password', {
          label: 'API',
          ip: req.ip,
          email: body.email,
          userId: user?.id,
        });
        failedLogins.set(throttleKey, (failedLogins.get(throttleKey) ?? 0) + 1);
        failedLogins.set(emailKey, (failedLogins.get(emailKey) ?? 0) + 1);
        return next({
          status: 403,
          message: 'Access denied.',
        });
      }

      failedLogins.delete(throttleKey);
      failedLogins.delete(emailKey);
      // Only this attempt's reservation: signing in to an account of one's
      // own must not wipe the failures racked up against other accounts
      const remaining = (ipAttempts.get(ipKey) ?? 1) - 1;
      if (remaining > 0) {
        ipAttempts.set(ipKey, remaining);
      } else {
        ipAttempts.delete(ipKey);
      }
      await logIn(req, user.id);

      return res.status(200).json(user?.filter() ?? {});
    } catch (e) {
      logger.error('Something went wrong authenticating with Seerr password', {
        label: 'API',
        errorMessage: e.message,
        ip: req.ip,
        email: body.email,
      });
      return next({
        status: 500,
        message: 'Unable to authenticate.',
      });
    }
  }
);

authRoutes.post('/logout', async (req, res, next) => {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      return res.status(200).json({ status: 'ok' });
    }

    req.session?.destroy((err: Error | null) => {
      if (err) {
        logger.error('Failed to destroy session', {
          label: 'Auth',
          error: err.message,
          userId,
        });
        return next({ status: 500, message: 'Failed to destroy session.' });
      }
      logger.debug('Successfully logged out user', {
        label: 'Auth',
        userId,
      });
      res.status(200).json({ status: 'ok' });
    });
  } catch (error) {
    logger.error('Error during logout process', {
      label: 'Auth',
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.session?.userId,
    });
    next({ status: 500, message: 'Error during logout process.' });
  }
});

export default authRoutes;
