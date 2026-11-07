import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import express from 'express';
import request from 'supertest';
import { requireXhr } from './requireXhr';

const app = express();
app.use(requireXhr);
app.all('/thing', (_req, res) => {
  res.status(200).json({ ok: true });
});
app.use(
  (
    err: { status?: number },
    _req: express.Request,
    res: express.Response,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _next: express.NextFunction
  ) => {
    res.status(err.status ?? 500).json({});
  }
);

describe('requireXhr', () => {
  it('lets reads through', async () => {
    assert.strictEqual((await request(app).get('/thing')).status, 200);
  });

  it('rejects a form post without the header', async () => {
    const res = await request(app).post('/thing').type('form').send({ a: '1' });
    assert.strictEqual(res.status, 403);
  });

  it('accepts writes with the header', async () => {
    const res = await request(app)
      .delete('/thing')
      .set('X-Requested-With', 'XMLHttpRequest');
    assert.strictEqual(res.status, 200);
  });
});
