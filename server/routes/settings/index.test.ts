import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';

import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import authRoutes from '@server/routes/auth';
import { setupTestDb } from '@server/test/db';
import type { Express } from 'express';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import settingsRoutes from '.';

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
  app.use('/settings', isAuthenticated(Permission.ADMIN), settingsRoutes);
  return app;
}

before(async () => {
  app = createApp();
  getSettings().main.localLogin = true;
});

afterEach(() => {
  mock.restoreAll();
});

setupTestDb();

async function loginAs(email: string) {
  const agent = request.agent(app);
  const res = await agent
    .post('/auth/local')
    .send({ email, password: 'test1234' });
  assert.strictEqual(res.status, 200);
  return agent;
}

describe('POST /settings/initialize', () => {
  it('marks setup as finished', async () => {
    const settings = getSettings();
    // Keep the test from writing config/settings.json
    mock.method(settings, 'save', async () => undefined);
    settings.public.initialized = false;

    const agent = await loginAs('admin@seerr.dev');
    const res = await agent.post('/settings/initialize');

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.initialized, true);
    assert.strictEqual(settings.public.initialized, true);
  });

  it('is admin only', async () => {
    const agent = await loginAs('demo@seerr.dev');
    const res = await agent.post('/settings/initialize');
    assert.strictEqual(res.status, 403);
  });
});
