import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import { setupTestDb } from '@server/test/db';
import { trustReverseProxy } from '@server/utils/trustProxy';
import bcrypt from 'bcrypt';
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
    app.set('trust proxy', trustReverseProxy);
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

describe('POST /auth/local, throttling per IP', () => {
  // Each test signs in from its own address so the counters don't mix; the
  // admin account, since the test above leaves demo blocked per email
  function proxiedApp() {
    const app = express();
    app.set('trust proxy', trustReverseProxy);
    app.use(express.json());
    app.use(session({ secret: 't', resave: false, saveUninitialized: false }));
    app.use('/auth', authRoutes);
    return app;
  }

  const attempt = (
    app: Express,
    ip: string,
    email: string,
    password = 'wrong'
  ) =>
    request(app)
      .post('/auth/local')
      .set('X-Forwarded-For', ip)
      .send({ email, password });

  it('caps failures across different emails before checking passwords', async () => {
    const app = proxiedApp();
    const ip = '198.51.100.1';

    for (let i = 0; i < 30; i++) {
      const res = await attempt(app, ip, `nobody${i}@example.com`);
      assert.strictEqual(res.status, 403);
    }

    const compare = mock.method(bcrypt, 'compare');
    try {
      const blocked = await attempt(app, ip, 'admin@seerr.dev', 'test1234');
      assert.strictEqual(blocked.status, 429);
      // Blocked before any password work
      assert.strictEqual(compare.mock.callCount(), 0);
    } finally {
      compare.mock.restore();
    }

    // Another address is unaffected
    const other = await attempt(
      app,
      '198.51.100.2',
      'admin@seerr.dev',
      'test1234'
    );
    assert.strictEqual(other.status, 200);
  });

  it('counts parallel attempts', async () => {
    const app = proxiedApp();
    const ip = '198.51.100.3';

    const statuses = (
      await Promise.all(
        Array.from({ length: 40 }, (_, i) =>
          attempt(app, ip, `parallel${i}@example.com`)
        )
      )
    ).map((res) => res.status);

    assert.strictEqual(statuses.filter((s) => s === 403).length, 30);
    assert.strictEqual(statuses.filter((s) => s === 429).length, 10);
  });

  it('does not let a successful sign-in wipe earlier failures', async () => {
    const app = proxiedApp();
    const ip = '198.51.100.4';

    for (let i = 0; i < 29; i++) {
      await attempt(app, ip, `spray${i}@example.com`);
    }
    const ok = await attempt(app, ip, 'admin@seerr.dev', 'test1234');
    assert.strictEqual(ok.status, 200);

    // Still 29 failures on record: one more is allowed, then it's blocked
    assert.strictEqual(
      (await attempt(app, ip, 'last@example.com')).status,
      403
    );
    assert.strictEqual(
      (await attempt(app, ip, 'admin@seerr.dev', 'test1234')).status,
      429
    );
  });

  it('ignores addresses a LAN client puts in front of its own', async () => {
    const app = proxiedApp();
    // The proxy appends the real (private) client address; whatever the
    // client sent before it must not count as a new IP
    for (let i = 0; i < 30; i++) {
      await attempt(app, `203.0.113.${i}, 192.168.50.7`, `lan${i}@example.com`);
    }
    assert.strictEqual(
      (await attempt(app, '203.0.113.99, 192.168.50.7', 'x@example.com'))
        .status,
      429
    );
  });
});

describe('X-API-Key', () => {
  it('is not accepted in place of a session', async () => {
    const res = await request(app).get('/whoami').set('X-API-Key', 'anything');
    assert.strictEqual(res.status, 403);
  });
});
