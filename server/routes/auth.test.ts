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
  getSettings().main.apiKey = 'test-api-key';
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

describe('X-API-Key', () => {
  it('accepts the configured key', async () => {
    const res = await request(app)
      .get('/whoami')
      .set('X-API-Key', getSettings().main.apiKey);
    assert.strictEqual(res.status, 200);
  });

  it('rejects a wrong or empty key', async () => {
    for (const key of ['wrong', '']) {
      const res = await request(app).get('/whoami').set('X-API-Key', key);
      assert.strictEqual(res.status, 403);
    }
  });

  it('rejects any key when none is configured', async () => {
    const settings = getSettings();
    const apiKey = settings.main.apiKey;
    settings.main.apiKey = '';
    try {
      const res = await request(app).get('/whoami').set('X-API-Key', '');
      assert.strictEqual(res.status, 403);
    } finally {
      settings.main.apiKey = apiKey;
    }
  });
});
