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
let addMovieImpl: () => Promise<RadarrMovie> = () =>
  Promise.reject(new Error('addMovie not stubbed'));
Object.defineProperty(RadarrAPI.prototype, 'addMovie', {
  get() {
    return () => addMovieImpl();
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

async function insertRequest(tmdbId: number): Promise<MediaRequest> {
  const requestedBy = await getRepository(User).findOneOrFail({
    where: { email: 'demo@seerr.dev' },
  });
  const media = await getRepository(Media).save(
    new Media({
      mediaType: MediaType.MOVIE,
      tmdbId,
      status: MediaStatus.PROCESSING,
    })
  );
  return getRepository(MediaRequest).save(
    new MediaRequest({
      type: MediaType.MOVIE,
      status: MediaRequestStatus.PROCESSING,
      media,
      requestedBy,
    })
  );
}

const flush = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

describe('MediaRequestSubscriber', () => {
  beforeEach(() => {
    getSettings().radarr = undefined;
  });

  it('fails a request made while no Radarr server is configured, so it can be retried', async () => {
    const request = await insertRequest(70001);

    const persisted = await getRepository(MediaRequest).findOneOrFail({
      where: { id: request.id },
    });
    assert.strictEqual(persisted.status, MediaRequestStatus.FAILED);
  });

  it('does not overwrite a completed request when a late Radarr failure arrives', async () => {
    configureRadarr();
    let rejectAdd: (e: Error) => void = () => undefined;
    addMovieImpl = () =>
      new Promise<RadarrMovie>((_resolve, reject) => {
        rejectAdd = reject;
      });

    const request = await insertRequest(70002);

    // The movie turns up before Radarr's add call fails
    const media = await getRepository(Media).findOneOrFail({
      where: { tmdbId: 70002 },
    });
    media.status = MediaStatus.AVAILABLE;
    await getRepository(Media).save(media);

    rejectAdd(new Error('Radarr said no'));
    await flush();

    const persisted = await getRepository(MediaRequest).findOneOrFail({
      where: { id: request.id },
    });
    assert.strictEqual(persisted.status, MediaRequestStatus.COMPLETED);
  });

  it('fails a request when the Radarr add call fails', async () => {
    configureRadarr();
    addMovieImpl = () => Promise.reject(new Error('Radarr said no'));

    const request = await insertRequest(70003);
    await flush();

    const persisted = await getRepository(MediaRequest).findOneOrFail({
      where: { id: request.id },
    });
    assert.strictEqual(persisted.status, MediaRequestStatus.FAILED);
  });
});
