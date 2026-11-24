import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import LetterboxdAPI, { LetterboxdError } from '@server/api/letterboxd';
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
import type { LetterboxdImportStatus } from '@server/interfaces/api/letterboxdInterfaces';
import { Permission } from '@server/lib/permissions';
import { getSettings } from '@server/lib/settings';
import { checkUser, isAuthenticated } from '@server/middleware/auth';
import { setupTestDb } from '@server/test/db';
import type { Express } from 'express';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import authRoutes from './auth';
import letterboxdRoutes from './letterboxd';

Object.defineProperty(TheMovieDb.prototype, 'getMovie', {
  get() {
    return async ({ movieId }: { movieId: number }) => {
      if (movieId === 404) {
        throw new Error('[TMDB] Failed to fetch movie details');
      }
      return {
        id: movieId,
        title: `Movie ${movieId}`,
        release_date: '2022-03-18',
        poster_path: `/poster-${movieId}.jpg`,
      } as unknown as TmdbMovieDetails;
    };
  },
  set() {},
  configurable: true,
});

mock.method(LetterboxdAPI.prototype, 'getList', async () => ({
  title: 'My list',
  url: 'https://letterboxd.com/u/list/my-list/',
  films: [
    { slug: 'x-2022', title: 'X', year: 2022, tmdbId: 1 },
    { slug: 'a-series', title: 'A Series', year: 2020 },
    { slug: 'pearl-2022', title: 'Pearl', year: 2022, tmdbId: 2 },
    { slug: 'x-2022-again', title: 'X', year: 2022, tmdbId: 1 },
    { slug: 'lost', title: 'Lost Film', year: 1999, tmdbId: 404 },
  ],
}));

let app: Express;

before(() => {
  app = express();
  app.use(express.json());
  app.use(
    session({ secret: 'test-secret', resave: false, saveUninitialized: false })
  );
  app.use(checkUser);
  app.use('/auth', authRoutes);
  app.use(
    '/letterboxd',
    isAuthenticated([Permission.REQUEST, Permission.REQUEST_MOVIE], {
      type: 'or',
    }),
    letterboxdRoutes
  );
  app.use(
    (
      err: { status?: number; message?: string },
      _req: express.Request,
      res: express.Response,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      _next: express.NextFunction
    ) => {
      res.status(err.status ?? 500).json({ message: err.message });
    }
  );
});

setupTestDb();

async function loginAsDemo() {
  const settings = getSettings();
  const priorLocalLogin = settings.main.localLogin;
  settings.main.localLogin = true;
  try {
    const agent = request.agent(app);
    const res = await agent
      .post('/auth/local')
      .send({ email: 'demo@seerr.dev', password: 'test1234' });
    assert.equal(res.status, 200);
    return agent;
  } finally {
    settings.main.localLogin = priorLocalLogin;
  }
}

// Starts an import and polls it like the client does
async function runImport(
  agent: Awaited<ReturnType<typeof loginAsDemo>>,
  url: string
): Promise<LetterboxdImportStatus> {
  const started = await agent.post('/letterboxd/list').send({ url });
  assert.equal(started.status, 202);
  for (let i = 0; i < 100; i++) {
    const res = await agent.get(`/letterboxd/list/${started.body.id}`);
    assert.equal(res.status, 200);
    const status = res.body as LetterboxdImportStatus;
    if (status.state !== 'running') {
      return status;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('import did not finish');
}

describe('POST /letterboxd/list', () => {
  it('returns the movies with their state and the films it could not match', async () => {
    const owner = await getRepository(User).findOneOrFail({ where: { id: 1 } });
    const media = await getRepository(Media).save(
      new Media({
        tmdbId: 2,
        mediaType: MediaType.MOVIE,
        status: MediaStatus.PROCESSING,
      })
    );
    await getRepository(MediaRequest).save(
      new MediaRequest({
        type: MediaType.MOVIE,
        media,
        requestedBy: owner,
        modifiedBy: owner,
        status: MediaRequestStatus.FAILED,
      })
    );

    const agent = await loginAsDemo();
    const status = await runImport(
      agent,
      'https://letterboxd.com/u/list/my-list/'
    );

    assert.equal(status.state, 'done');
    const body = (status as Extract<typeof status, { state: 'done' }>).result;
    assert.equal(body.title, 'My list');
    assert.deepEqual(body.results, [
      {
        tmdbId: 1,
        title: 'Movie 1',
        year: 2022,
        posterPath: '/poster-1.jpg',
      },
      {
        tmdbId: 2,
        title: 'Movie 2',
        year: 2022,
        posterPath: '/poster-2.jpg',
        mediaInfo: {
          status: MediaStatus.PROCESSING,
          requests: [{ status: MediaRequestStatus.FAILED }],
        },
      },
      // TMDB failing for one movie still lists it, from Letterboxd's data
      { tmdbId: 404, title: 'Lost Film', year: 1999 },
    ]);
    assert.deepEqual(body.unmatched, [
      { slug: 'a-series', title: 'A Series', year: 2020 },
    ]);
  });

  it('rejects links that are not Letterboxd lists', async () => {
    const agent = await loginAsDemo();
    const res = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://example.com/u/list/my-list/' });

    assert.equal(res.status, 400);
    assert.match(res.body.message, /not a link to a Letterboxd list/);
  });

  it('reports a failed import', async (t) => {
    t.mock.method(LetterboxdAPI.prototype, 'resolveListUrl', async () => {
      throw new LetterboxdError('That list does not exist or is private.');
    });
    const agent = await loginAsDemo();

    const status = await runImport(agent, 'https://boxd.it/abc');

    assert.deepEqual(status, {
      state: 'failed',
      message: 'That list does not exist or is private.',
    });
  });

  it('joins a running import of the same list, whatever the link form', async (t) => {
    let finish: () => void = () => undefined;
    const getList = t.mock.method(
      LetterboxdAPI.prototype,
      'getList',
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              title: 'My list',
              url: 'https://letterboxd.com/u/list/my-list/',
              films: [],
            });
        })
    );
    const agent = await loginAsDemo();

    const first = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://letterboxd.com/u/list/my-list/' });
    const second = await agent
      .post('/letterboxd/list')
      .send({ url: 'www.letterboxd.com/U/list/my-list/detail/' });
    const other = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://letterboxd.com/u/list/another/' });

    assert.equal(first.status, 202);
    assert.equal(second.status, 202);
    assert.equal(second.body.id, first.body.id);
    assert.equal(other.status, 409);

    // Let the run finish so later tests can start their own
    await new Promise((resolve) => setImmediate(resolve));
    finish();
    for (let i = 0; i < 100; i++) {
      const res = await agent.get(`/letterboxd/list/${first.body.id}`);
      if (res.body.state !== 'running') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(getList.mock.callCount(), 1);
  });

  it("does not show one user's import to another", async () => {
    const agent = await loginAsDemo();
    const started = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://letterboxd.com/u/list/my-list/' });

    const other = request.agent(app);
    const res = await other.get(`/letterboxd/list/${started.body.id}`);

    assert.notEqual(res.status, 200);
  });

  it('needs request permission', async () => {
    const userRepository = getRepository(User);
    const demo = await userRepository.findOneOrFail({
      where: { email: 'demo@seerr.dev' },
    });
    demo.permissions = Permission.NONE;
    await userRepository.save(demo);

    const agent = await loginAsDemo();
    const res = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://letterboxd.com/u/list/my-list/' });

    assert.equal(res.status, 403);
  });
});
