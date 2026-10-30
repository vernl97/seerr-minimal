import { validateBody } from '@server/utils/validateBody';
import type { Request, Response } from 'express';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const run = (shape: Parameters<typeof validateBody>[0], body: unknown) => {
  const req = { body } as Request;
  let error: { status: number; message: string } | undefined;
  validateBody(shape)(req, {} as Response, (err?: unknown) => {
    error = err as typeof error;
  });
  return { body: req.body, error };
};

describe('validateBody', () => {
  it('keeps only the listed fields', () => {
    const { body, error } = run(
      { email: 'string', admin: 'boolean?' },
      { email: 'a@b.c', apiKey: 'nope' }
    );
    assert.equal(error, undefined);
    assert.deepEqual(body, { email: 'a@b.c' });
  });

  it('rejects a missing required field', () => {
    assert.equal(run({ email: 'string' }, {}).error?.status, 400);
  });

  it('rejects wrong types, including objects in string fields', () => {
    assert.equal(
      run({ email: 'string' }, { email: { $ne: '' } }).error?.status,
      400
    );
    assert.equal(run({ port: 'number' }, { port: '7878' }).error?.status, 400);
    assert.equal(
      run({ tags: 'number[]' }, { tags: [1, '2'] }).error?.status,
      400
    );
  });

  it('allows null for optional fields', () => {
    const { body, error } = run({ baseUrl: 'string?' }, { baseUrl: null });
    assert.equal(error, undefined);
    assert.deepEqual(body, { baseUrl: null });
  });

  it('rejects a non-object body', () => {
    assert.equal(run({ ids: 'string[]?' }, ['1']).error?.status, 400);
  });
});
