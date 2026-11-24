import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { RadarrMovie } from '@server/api/servarr/radarr';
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
import retryFailedRequests from '@server/lib/retryFailedRequests';
import type { RadarrSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';
import { setupTestDb } from '@server/test/db';

Object.defineProperty(TheMovieDb.prototype, 'getMovie', {
  get() {
    return async ({ movieId }: { movieId: number }) =>
      ({
        id: movieId,
        title: 'Test Movie',
        release_date: '2024-01-01',
      }) as unknown as TmdbMovieDetails;
  },
  set() {},
  configurable: true,
});

// addMovie and clearCache are instance properties; the no-op setters keep the
// constructor from shadowing these getters.
let addMovieCalls = 0;
Object.defineProperty(RadarrAPI.prototype, 'addMovie', {
  get() {
    return async () => {
      addMovieCalls++;
      return { id: 1, titleSlug: 'test-movie' } as RadarrMovie;
    };
  },
  set() {},
  configurable: true,
});
Object.defineProperty(RadarrAPI.prototype, 'clearCache', {
  get() {
    return () => undefined;
  },
  set() {},
  configurable: true,
});

setupTestDb();

function configureRadarr(): void {
  getSettings().radarr = {
    hostname: 'localhost',
    port: 7878,
    apiKey: 'test-key',
    baseUrl: '',
    useSsl: false,
    activeProfileId: 1,
    activeProfileName: 'Any',
    activeDirectory: '/movies',
    minimumAvailability: 'released',
    tags: [],
    syncEnabled: true,
    preventSearch: false,
    externalUrl: '',
  } as RadarrSettings;
}

async function insertFailedRequest(
  tmdbId: number,
  createdAt = new Date()
): Promise<MediaRequest> {
  const requestedBy = await getRepository(User).findOneOrFail({
    where: { email: 'demo@seerr.dev' },
  });
  const media = await getRepository(Media).save(
    new Media({
      mediaType: MediaType.MOVIE,
      tmdbId,
      status: MediaStatus.UNKNOWN,
    })
  );
  return getRepository(MediaRequest).save(
    new MediaRequest({
      type: MediaType.MOVIE,
      status: MediaRequestStatus.FAILED,
      media,
      requestedBy,
      createdAt,
    }),
    { listeners: false }
  );
}

const statusOf = async (id: number) =>
  (await getRepository(MediaRequest).findOneOrFail({ where: { id } })).status;

const flush = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

describe('retryFailedRequests', () => {
  beforeEach(() => {
    getSettings().radarr = undefined;
    addMovieCalls = 0;
  });

  it('sends a recent failed request to Radarr again', async () => {
    configureRadarr();
    const request = await insertFailedRequest(80001);

    await retryFailedRequests();
    await flush();

    assert.strictEqual(
      await statusOf(request.id),
      MediaRequestStatus.PROCESSING
    );
    assert.strictEqual(addMovieCalls, 1);
  });

  it('leaves failed requests older than 7 days alone', async () => {
    configureRadarr();
    const request = await insertFailedRequest(
      80002,
      new Date(Date.now() - 8 * 24 * 60 * 60 * 1000)
    );

    await retryFailedRequests();
    await flush();

    assert.strictEqual(await statusOf(request.id), MediaRequestStatus.FAILED);
    assert.strictEqual(addMovieCalls, 0);
  });

  it('does nothing while no Radarr server is configured', async () => {
    const request = await insertFailedRequest(80003);

    await retryFailedRequests();
    await flush();

    assert.strictEqual(await statusOf(request.id), MediaRequestStatus.FAILED);
    assert.strictEqual(addMovieCalls, 0);
  });
});
