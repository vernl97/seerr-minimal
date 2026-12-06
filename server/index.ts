import csurf from '@dr.pogodin/csurf';
import dataSource, { getRepository } from '@server/datasource';
import { Session } from '@server/entity/Session';
import { User } from '@server/entity/User';
import { startJobs, stopJobs } from '@server/job/schedule';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { requireXhr } from '@server/middleware/requireXhr';
import routes from '@server/routes';
import { appDataPermissions } from '@server/utils/appDataVolume';
import { getAppVersion } from '@server/utils/appVersion';
import restartFlag from '@server/utils/restartFlag';
import { trustReverseProxy } from '@server/utils/trustProxy';
import '@server/utils/userAgent';
import { TypeormStore } from 'connect-typeorm/out';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import express from 'express';
import type { Store } from 'express-session';
import session from 'express-session';
import next from 'next';

logger.info(`Starting Seerr version ${getAppVersion()}`);
const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

if (!appDataPermissions()) {
  logger.error(
    'Something went wrong while checking config folder! Please ensure the config folder is set up properly.\nhttps://docs.seerr.dev/getting-started'
  );
}

app
  .prepare()
  .then(async () => {
    const dbConnection = dataSource.isInitialized
      ? dataSource
      : await dataSource.initialize();

    // Run migrations in production
    if (process.env.NODE_ENV === 'production') {
      await dbConnection.query('PRAGMA foreign_keys=OFF');
      await dbConnection.runMigrations();
      await dbConnection.query('PRAGMA foreign_keys=ON');
    }

    // Load Settings
    const settings = await getSettings().load();
    restartFlag.initializeSettings(settings.main);

    const userRepository = getRepository(User);
    const totalUsers = await userRepository.count();
    if (totalUsers > 0) {
      startJobs();
    } else {
      logger.info(
        'Skipping starting the scheduled jobs until the admin account is created',
        {
          label: 'Server',
        }
      );
    }

    const server = express();
    if (settings.main.trustProxy) {
      // One private-network hop (the reverse proxy), so clients can't pick
      // their own req.ip with a forged X-Forwarded-For
      server.set('trust proxy', trustReverseProxy);
    }
    server.use((_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=()'
      );
      next();
    });
    server.use(cookieParser());
    server.use(express.json());
    if (settings.main.csrfProtection) {
      server.use(
        csurf({
          cookie: {
            httpOnly: true,
            sameSite: true,
            secure: !dev,
            key: '_csrf',
            path: '/',
          },
        })
      );
      server.use((req, res, next) => {
        res.cookie('XSRF-TOKEN', req.csrfToken(), {
          sameSite: true,
          secure: !dev,
        });
        next();
      });
    }

    // Set up sessions
    const sessionRespository = getRepository(Session);
    server.use(
      '/api',
      session({
        secret: settings.sessionSecret,
        resave: false,
        saveUninitialized: false,
        // Expires after a week without visits
        rolling: true,
        cookie: {
          maxAge: 1000 * 60 * 60 * 24 * 7,
          httpOnly: true,
          sameSite: settings.main.csrfProtection ? 'strict' : 'lax',
          secure: 'auto',
        },
        store: new TypeormStore({
          cleanupLimit: 2,
          ttl: 60 * 60 * 24 * 7,
        }).connect(sessionRespository) as Store,
      })
    );
    server.use('/api/v1', requireXhr, routes);
    server.use('/api/v1', (_req, _res, next) =>
      next({ status: 404, message: 'Not found.' })
    );

    // Do not set cookies so CDNs can cache them

    server.get('*path', (req, res) => handle(req, res));
    server.use(
      (
        err: { status: number; message: string; errors: string[] },
        req: Request,
        res: Response,
        next: NextFunction
      ) => {
        if (res.headersSent) {
          return next(err);
        }
        const status = err.status || 500;
        // Don't leak internal error text (e.g. database errors) to clients
        if (status >= 500) {
          logger.error(err.message ?? String(err), {
            label: 'API',
            path: req.originalUrl,
          });
          return res.status(status).json({ message: 'Something went wrong.' });
        }
        res.status(status).json({
          message: err.message,
          errors: err.errors,
        });
      }
    );

    const port = Number(process.env.PORT) || 5055;
    const host = process.env.HOST;
    let httpServer;
    if (host) {
      httpServer = server.listen(port, host, () => {
        logger.info(`Server ready on ${host} port ${port}`, {
          label: 'Server',
        });
      });
    } else {
      httpServer = server.listen(port, () => {
        logger.info(`Server ready on port ${port}`, {
          label: 'Server',
        });
      });
    }
    httpServer.on('error', (err) => {
      logger.error('Failed to start server', {
        label: 'Server',
        message: err.message,
      });
      process.exit(1);
    });

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) {
        return;
      }
      shuttingDown = true;
      logger.info(`Received ${signal}, shutting down...`, { label: 'Server' });
      stopJobs();

      const forceExit = setTimeout(() => {
        logger.warn('Graceful shutdown timed out, exiting', {
          label: 'Server',
        });
        process.exit(1);
      }, 10000);
      forceExit.unref();

      httpServer.close(async () => {
        try {
          if (dataSource.isInitialized) {
            await dataSource.destroy();
          }
          clearTimeout(forceExit);
          process.exit(0);
        } catch (err) {
          logger.error('Error closing database during shutdown', {
            label: 'Server',
            message: err instanceof Error ? err.message : String(err),
          });
          process.exit(1);
        }
      });
    };

    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
  })
  .catch((err) => {
    logger.error(err.stack);
    process.exit(1);
  });
