import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import LetterboxdAPI from '@server/api/letterboxd';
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
import type { LetterboxdListResponse } from '@server/interfaces/api/letterboxdInterfaces';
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
  truncated: false,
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
    const res = await agent
      .post('/letterboxd/list')
      .send({ url: 'https://letterboxd.com/u/list/my-list/' });

    assert.equal(res.status, 200);
    const body = res.body as LetterboxdListResponse;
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
