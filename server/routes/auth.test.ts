import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import { setupTestDb } from '@server/test/db';
import type { Express } from 'express';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import authRoutes from './auth';

let app: Express;

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(
    session({
      secret: 'test-secret',
      resave: false,
      saveUninitialized: false,
    })
  );
  app.use(checkUser);
  app.use('/auth', authRoutes);
  app.get('/whoami', isAuthenticated(), (req, res) => {
    res.json({ id: req.user?.id });
  });
  app.use(
    (
      err: { status?: number; message?: string },
      _req: express.Request,
      res: express.Response,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      _next: express.NextFunction
    ) => {
      res
        .status(err.status ?? 500)
        .json({ status: err.status ?? 500, message: err.message });
    }
  );
  return app;
}

before(async () => {
  app = createApp();
  getSettings().main.localLogin = true;
});

setupTestDb();

const sessionCookie = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((cookie) => cookie.startsWith('connect.sid='))
    ?.split(';')[0];

describe('POST /auth/local', () => {
  it('starts a new session on sign-in', async () => {
    const agent = request.agent(app);
    // Give the visitor a session before signing in
    await agent
      .post('/auth/local')
      .send({ email: 'demo@seerr.dev', password: 'test1234' });
    const first = await agent
      .post('/auth/local')
      .send({ email: 'demo@seerr.dev', password: 'test1234' });
    const second = await agent
      .post('/auth/local')
      .send({ email: 'demo@seerr.dev', password: 'test1234' });

    assert.strictEqual(second.status, 200);
    assert.ok(sessionCookie(first));
    assert.notStrictEqual(sessionCookie(first), sessionCookie(second));
    assert.strictEqual((await agent.get('/whoami')).status, 200);
  });

  it('rejects a body with the wrong shape', async () => {
    const res = await request(app)
      .post('/auth/local')
      .send({ email: { $ne: '' }, password: 'test1234' });
    assert.strictEqual(res.status, 400);
  });

  it('blocks an email after repeated wrong passwords', async () => {
    const email = 'admin@seerr.dev';
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post('/auth/local')
        .send({ email, password: 'wrong' });
      assert.strictEqual(res.status, 403);
    }

    const blocked = await request(app)
      .post('/auth/local')
      .send({ email, password: 'test1234' });
    assert.strictEqual(blocked.status, 429);

    // Other accounts are unaffected
    const other = await request(app)
      .post('/auth/local')
      .send({ email: 'demo@seerr.dev', password: 'test1234' });
    assert.strictEqual(other.status, 200);
  });
});

describe('POST /auth/local, throttling across IPs', () => {
  it('caps failures per email even when the IP changes', async () => {
    const app = express();
    app.set('trust proxy', 'loopback, linklocal, uniquelocal');
    app.use(express.json());
    app.use(session({ secret: 't', resave: false, saveUninitialized: false }));
    app.use('/auth', authRoutes);

    const email = 'demo@seerr.dev';
    let last = 0;
    for (let i = 0; i < 51; i++) {
      const res = await request(app)
        .post('/auth/local')
        // A forged public address must not reset the per-IP counter either
        .set('X-Forwarded-For', `203.0.113.${i}`)
        .send({ email, password: 'wrong' });
      last = res.status;
    }
    assert.strictEqual(last, 429);
  });
});

describe('X-API-Key', () => {
  it('is not accepted in place of a session', async () => {
    const res = await request(app).get('/whoami').set('X-API-Key', 'anything');
    assert.strictEqual(res.status, 403);
  });
});
