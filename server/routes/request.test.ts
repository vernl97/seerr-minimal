import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

import RadarrAPI from '@server/api/servarr/radarr';
import TheMovieDb from '@server/api/themoviedb';
import type { TmdbMovieDetails } from '@server/api/themoviedb/interfaces';
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import { MediaRequest } from '@server/entity/MediaRequest';
import { User } from '@server/entity/User';
import { getSettings } from '@server/lib/settings';
import { checkUser } from '@server/middleware/auth';
import { MediaRequestSubscriber } from '@server/subscriber/MediaRequestSubscriber';
import { setupTestDb } from '@server/test/db';
import type { Express } from 'express';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import authRoutes from './auth';
import requestRoutes, { resetRadarrHealthCache } from './request';

const getMovieImpl: (args: {
  movieId: number;
  language?: string;
}) => Promise<TmdbMovieDetails> = async ({ movieId }) => fakeTmdbMovie(movieId);

Object.defineProperty(TheMovieDb.prototype, 'getMovie', {
  get() {
    return async (args: { movieId: number; language?: string }) =>
      getMovieImpl(args);
  },
  set() {},
  configurable: true,
});

function fakeTmdbMovie(tmdbId: number): TmdbMovieDetails {
  return {
    id: tmdbId,
    genres: [],
    original_language: 'en',
  } as unknown as TmdbMovieDetails;
}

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
  app.use('/request', requestRoutes);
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

async function seedRequest(status = MediaRequestStatus.PROCESSING) {
  const userRepo = getRepository(User);
  const mediaRepo = getRepository(Media);
  const requestRepo = getRepository(MediaRequest);

  const requestedBy = await userRepo.findOneOrFail({
    where: { email: 'demo@seerr.dev' },
  });

  const media = await mediaRepo.save(
    new Media({
      mediaType: MediaType.MOVIE,
      tmdbId: 12345,
      status: MediaStatus.UNKNOWN,
    })
  );

  const created = await requestRepo.save(
    new MediaRequest({
      type: MediaType.MOVIE,
      status,
      media,
      requestedBy,
      updatedAt: new Date('2025-03-01T00:00:00.000Z'),
    }),
    // Without subscribers, which would fail it at once with no Radarr server
    { listeners: false }
  );

  return requestRepo.findOneOrFail({
    where: { id: created.id },
    relations: { requestedBy: true, modifiedBy: true },
  });
}

describe('DELETE /request/:requestId', () => {
  it('allows an admin to delete any request', async () => {
    const mediaRequest = await seedRequest();

    const agent = await loginAs('admin@seerr.dev', 'test1234');
    const res = await agent.delete(`/request/${mediaRequest.id}`);

    assert.strictEqual(res.status, 204);
  });

  it('prevents a non-owner non-admin from deleting a request', async () => {
    const userRepo = getRepository(User);
    const mediaRepo = getRepository(Media);
    const requestRepo = getRepository(MediaRequest);

    // Create a request owned by admin, then try to delete as friend
    const owner = await userRepo.findOneOrFail({
      where: { email: 'admin@seerr.dev' },
    });

    const media = await mediaRepo.save(
      new Media({
        mediaType: MediaType.MOVIE,
        tmdbId: 54321,
        status: MediaStatus.UNKNOWN,
      })
    );

    const mediaRequest = await requestRepo.save(
      new MediaRequest({
        type: MediaType.MOVIE,
        status: MediaRequestStatus.PROCESSING,
        media,
        requestedBy: owner,
      })
    );

    const agent = await loginAs('demo@seerr.dev', 'test1234');
    const res = await agent.delete(`/request/${mediaRequest.id}`);

    assert.strictEqual(res.status, 403);
  });

  it('prevents the owner from deleting their own request', async () => {
    const mediaRequest = await seedRequest();

    const agent = await loginAs('demo@seerr.dev', 'test1234');
    const res = await agent.delete(`/request/${mediaRequest.id}`);

    assert.strictEqual(res.status, 403);
  });

  it('returns 404 for a non-existent request', async () => {
    const agent = await loginAs('admin@seerr.dev', 'test1234');
    const res = await agent.delete('/request/99999999');

    assert.strictEqual(res.status, 404);
  });

  it('deletes a request once when two deletes race', async () => {
    const repo = getRepository(MediaRequest);
    const mediaRequest = await seedRequest();
    const admin = await loginAs('admin@seerr.dev', 'test1234');

    const results = await Promise.all([
      admin.delete(`/request/${mediaRequest.id}`),
      admin.delete(`/request/${mediaRequest.id}`),
    ]);

    assert.deepStrictEqual(results.map((r) => r.status).sort(), [204, 404]);
    assert.strictEqual(await repo.count({ where: { id: mediaRequest.id } }), 0);
  });
});

describe('POST /request/:requestId/retry', () => {
  it('re-queues a failed request and records the acting user', async (t) => {
    const repo = getRepository(MediaRequest);
    const failed = await seedRequest(MediaRequestStatus.FAILED);
    // With no Radarr server the retried request would fail again at once
    t.mock.method(
      MediaRequestSubscriber.prototype,
      'sendToRadarr',
      async () => undefined
    );
    const admin = await loginAs('admin@seerr.dev', 'test1234');

    const res = await admin.post(`/request/${failed.id}/retry`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.status, MediaRequestStatus.PROCESSING);
    assert.strictEqual(res.body.modifiedBy.email, 'admin@seerr.dev');

    const persisted = await repo.findOneOrFail({
      where: { id: failed.id },
      relations: { modifiedBy: true },
    });

    assert.strictEqual(persisted.status, MediaRequestStatus.PROCESSING);
    assert.strictEqual(persisted.modifiedBy?.email, 'admin@seerr.dev');
    assert.ok(persisted.updatedAt > failed.updatedAt);
  });

  it('refuses to retry a request that has not failed', async () => {
    const repo = getRepository(MediaRequest);
    const inFlight = await seedRequest();
    const admin = await loginAs('admin@seerr.dev', 'test1234');

    const res = await admin.post(`/request/${inFlight.id}/retry`);

    assert.strictEqual(res.status, 409);
    assert.match(res.body.message, /failed/i);

    const persisted = await repo.findOneOrFail({ where: { id: inFlight.id } });
    assert.strictEqual(persisted.status, MediaRequestStatus.PROCESSING);
  });

  it('sends a concurrently retried request to *arr once', async (t) => {
    const repo = getRepository(MediaRequest);
    const failed = await seedRequest(MediaRequestStatus.FAILED);
    const admin = await loginAs('admin@seerr.dev', 'test1234');

    const sendToRadarr = t.mock.method(
      MediaRequestSubscriber.prototype,
      'sendToRadarr',
      async () => undefined
    );

    const results = await Promise.all([
      admin.post(`/request/${failed.id}/retry`),
      admin.post(`/request/${failed.id}/retry`),
    ]);

    assert.deepStrictEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.strictEqual(sendToRadarr.mock.callCount(), 1);

    const persisted = await repo.findOneOrFail({ where: { id: failed.id } });
    assert.strictEqual(persisted.status, MediaRequestStatus.PROCESSING);
  });
});

describe('POST /request after a failed request', () => {
  it('replaces the failed request with a new one', async (t) => {
    const repo = getRepository(MediaRequest);
    await seedRequest(MediaRequestStatus.FAILED);
    t.mock.method(
      MediaRequestSubscriber.prototype,
      'sendToRadarr',
      async () => undefined
    );
    const demo = await loginAs('demo@seerr.dev', 'test1234');

    const res = await demo
      .post('/request')
      .send({ mediaType: 'movie', mediaId: 12345 });

    assert.strictEqual(res.status, 201);
    const all = await repo.find({ where: { media: { tmdbId: 12345 } } });
    assert.strictEqual(
      all.filter((r) => r.status === MediaRequestStatus.FAILED).length,
      0
    );
    assert.strictEqual(
      all.filter((r) => r.status === MediaRequestStatus.PROCESSING).length,
      1
    );
  });
});

describe('DELETE /request/:requestId, deleted media status restoration', () => {
  async function seedDeletedMediaScenario() {
    const userRepo = getRepository(User);
    const mediaRepo = getRepository(Media);
    const requestRepo = getRepository(MediaRequest);

    const admin = await userRepo.findOneOrFail({
      where: { email: 'admin@seerr.dev' },
    });

    const media = await mediaRepo.save(
      new Media({
        mediaType: MediaType.MOVIE,
        tmdbId: 99001,
        status: MediaStatus.DELETED,
      })
    );

    const staleRequest = await requestRepo.save(
      new MediaRequest({
        type: MediaType.MOVIE,
        status: MediaRequestStatus.COMPLETED,
        media,
        requestedBy: admin,
      })
    );

    media.status = MediaStatus.PROCESSING;
    await mediaRepo.save(media);

    const newRequest = await requestRepo.save(
      new MediaRequest({
        type: MediaType.MOVIE,
        status: MediaRequestStatus.PROCESSING,
        media,
        requestedBy: admin,
      })
    );

    return { media, staleRequest, newRequest, admin };
  }

  it('restores media status to DELETED when the re-request is deleted and a stale completed request remains', async () => {
    const mediaRepo = getRepository(Media);
    const { media, newRequest } = await seedDeletedMediaScenario();

    const agent = await loginAs('admin@seerr.dev', 'test1234');
    const res = await agent.delete(`/request/${newRequest.id}`);

    assert.strictEqual(res.status, 204);

    const updated = await mediaRepo.findOneOrFail({ where: { id: media.id } });
    assert.strictEqual(updated.status, MediaStatus.DELETED);
  });

  it('resets media status to UNKNOWN when the stale completed request is also deleted', async () => {
    const mediaRepo = getRepository(Media);
    const requestRepo = getRepository(MediaRequest);
    const { media, newRequest, staleRequest } =
      await seedDeletedMediaScenario();

    const agent = await loginAs('admin@seerr.dev', 'test1234');

    await agent.delete(`/request/${newRequest.id}`);

    const res = await agent.delete(`/request/${staleRequest.id}`);
    assert.strictEqual(res.status, 204);

    const updated = await mediaRepo.findOneOrFail({ where: { id: media.id } });
    assert.strictEqual(updated.status, MediaStatus.UNKNOWN);

    const remaining = await requestRepo.find({
      where: { media: { id: media.id } },
    });
    assert.strictEqual(remaining.length, 0);
  });

  it('does not reset media status when other active requests still exist', async () => {
    const userRepo = getRepository(User);
    const mediaRepo = getRepository(Media);
    const requestRepo = getRepository(MediaRequest);

    const admin = await userRepo.findOneOrFail({
      where: { email: 'admin@seerr.dev' },
    });

    const media = await mediaRepo.save(
      new Media({
        mediaType: MediaType.MOVIE,
        tmdbId: 99002,
        status: MediaStatus.PROCESSING,
      })
    );

    const req1 = await requestRepo.save(
      new MediaRequest({
        type: MediaType.MOVIE,
        status: MediaRequestStatus.PROCESSING,
        media,
        requestedBy: admin,
      })
    );

    await requestRepo.save(
      new MediaRequest({
        type: MediaType.MOVIE,
        status: MediaRequestStatus.PROCESSING,
        media,
        requestedBy: admin,
      })
    );

    const agent = await loginAs('admin@seerr.dev', 'test1234');
    const res = await agent.delete(`/request/${req1.id}`);

    assert.strictEqual(res.status, 204);

    const updated = await mediaRepo.findOneOrFail({ where: { id: media.id } });
    assert.strictEqual(updated.status, MediaStatus.PROCESSING);
  });
});

describe('GET /request filters', () => {
  async function seed(
    tmdbId: number,
    mediaStatus: MediaStatus,
    status: MediaRequestStatus
  ) {
    const requestedBy = await getRepository(User).findOneOrFail({
      where: { email: 'demo@seerr.dev' },
    });
    const media = await getRepository(Media).save(
      new Media({ mediaType: MediaType.MOVIE, tmdbId, status: mediaStatus })
    );
    return getRepository(MediaRequest).save(
      new MediaRequest({ type: MediaType.MOVIE, status, media, requestedBy }),
      { listeners: false }
    );
  }

  it('matches the ready, on the way and problem states', async () => {
    const ready = await seed(
      1,
      MediaStatus.AVAILABLE,
      MediaRequestStatus.COMPLETED
    );
    const onTheWay = await seed(
      2,
      MediaStatus.PROCESSING,
      MediaRequestStatus.PROCESSING
    );
    const failed = await seed(
      3,
      MediaStatus.PROCESSING,
      MediaRequestStatus.FAILED
    );
    const lost = await seed(
      4,
      MediaStatus.DELETED,
      MediaRequestStatus.COMPLETED
    );

    const agent = await loginAs('admin@seerr.dev', 'test1234');
    const ids = async (filter: string) => {
      const res = await agent.get(`/request?filter=${filter}&take=100`);
      assert.strictEqual(res.status, 200);
      return res.body.results
        .map((r: { id: number }) => r.id)
        .sort((a: number, b: number) => a - b);
    };

    assert.deepStrictEqual(await ids('ready'), [ready.id]);
    assert.deepStrictEqual(await ids('ontheway'), [onTheWay.id]);
    assert.deepStrictEqual(await ids('problem'), [failed.id, lost.id]);

    const filteredRes = await agent.get('/request?filter=ready&take=1');
    assert.strictEqual(filteredRes.status, 200);
    assert.deepStrictEqual(filteredRes.body.counts, {
      available: 1,
      onTheWay: 1,
      problem: 2,
    });
  });
});

describe('GET /request radarrUnreachable', () => {
  beforeEach(() => {
    getSettings().radarr = undefined;
    resetRadarrHealthCache();
    mock.restoreAll();
  });

  it('only checks Radarr reachability for request managers', async () => {
    getSettings().radarr = {
      hostname: 'localhost',
      port: 7878,
      apiKey: 'key',
      useSsl: false,
      activeProfileId: 1,
      activeProfileName: 'Any',
      activeDirectory: '/movies',
      minimumAvailability: 'released',
      syncEnabled: true,
      preventSearch: false,
    };

    let statusCalls = 0;
    Object.defineProperty(RadarrAPI.prototype, 'getSystemStatus', {
      get() {
        return async () => {
          statusCalls += 1;
          throw new Error('ECONNREFUSED');
        };
      },
      set() {},
      configurable: true,
    });

    try {
      const demo = await loginAs('demo@seerr.dev', 'test1234');
      const userRes = await demo.get('/request');
      assert.strictEqual(userRes.status, 200);
      assert.strictEqual(userRes.body.radarrUnreachable, false);
      assert.strictEqual(statusCalls, 0);

      const admin = await loginAs('admin@seerr.dev', 'test1234');
      const adminRes = await admin.get('/request');
      assert.strictEqual(adminRes.status, 200);
      assert.strictEqual(adminRes.body.radarrUnreachable, true);
      assert.strictEqual(statusCalls, 1);
    } finally {
      delete (RadarrAPI.prototype as unknown as Record<string, unknown>)
        .getSystemStatus;
    }
  });
});

describe('GET /request user fields', () => {
  it("hides other users' emails from regular users", async () => {
    const request = await seedRequest(MediaRequestStatus.FAILED);
    const admin = await getRepository(User).findOneOrFail({
      where: { email: 'admin@seerr.dev' },
    });
    request.modifiedBy = admin;
    await getRepository(MediaRequest).save(request);

    const agent = await loginAs('demo@seerr.dev', 'test1234');
    const res = await agent.get('/request');

    assert.strictEqual(res.status, 200);
    const [result] = res.body.results;
    assert.strictEqual(result.modifiedBy.id, admin.id);
    assert.ok(!('email' in result.modifiedBy));
    assert.ok(!('email' in result.requestedBy));
  });
});
