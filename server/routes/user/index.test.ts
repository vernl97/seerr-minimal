import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

import { getRepository } from '@server/datasource';
import { User } from '@server/entity/User';
import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import authRoutes from '@server/routes/auth';
import { setupTestDb } from '@server/test/db';
import type { Express } from 'express';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import userRoutes from '.';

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
  app.use('/user', isAuthenticated(), userRoutes);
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
});

setupTestDb();

async function loginAs(email: string, password: string) {
  const settings = getSettings();
  const priorLocalLogin = settings.main.localLogin;
  settings.main.localLogin = true;

  try {
    const agent = request.agent(app);
    const res = await agent.post('/auth/local').send({ email, password });
    assert.strictEqual(res.status, 200);
    return agent;
  } finally {
    settings.main.localLogin = priorLocalLogin;
  }
}

describe('GET /user/:id', () => {
  it('returns private fields to the user themselves', async () => {
    const owner = await getRepository(User).findOneOrFail({
      where: { email: 'demo@seerr.dev' },
    });

    const agent = await loginAs('demo@seerr.dev', 'test1234');
    const res = await agent.get(`/user/${owner.id}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.email, 'demo@seerr.dev');
  });

  it('strips private fields for an unrelated user', async () => {
    const admin = await getRepository(User).findOneOrFail({
      where: { email: 'admin@seerr.dev' },
    });

    const agent = await loginAs('demo@seerr.dev', 'test1234');
    const res = await agent.get(`/user/${admin.id}`);

    assert.strictEqual(res.status, 200);
    assert.ok(!('email' in res.body));
    assert.ok(!('plexToken' in res.body));
  });
  it('always strips password and plexToken even when showFiltered is true', () => {
    const user = new User({
      id: 1,
      email: 'a@example.com',
      plexId: 42,
      password: 'hashed-password',
      plexToken: 'secret-token',
      avatar: '',
    });

    const filtered = user.filter(true);
    assert.strictEqual(filtered.email, 'a@example.com');
    assert.strictEqual(filtered.plexId, 42);
    assert.ok(!('password' in filtered));
    assert.ok(!('plexToken' in filtered));
  });
});

describe('GET /user', () => {
  it('is only available to user managers', async () => {
    const demo = await loginAs('demo@seerr.dev', 'test1234');
    assert.strictEqual((await demo.get('/user')).status, 403);

    const admin = await loginAs('admin@seerr.dev', 'test1234');
    const res = await admin.get('/user?take=100000');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.pageInfo.pageSize, 100);
  });
});
