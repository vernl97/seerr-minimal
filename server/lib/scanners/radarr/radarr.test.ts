import type { RadarrMovie } from '@server/api/servarr/radarr';
import RadarrAPI from '@server/api/servarr/radarr';
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import MediaRequest from '@server/entity/MediaRequest';
import { User } from '@server/entity/User';
import { radarrScanner } from '@server/lib/scanners/radarr';
import type { RadarrSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';
import { setupTestDb } from '@server/test/db';
import { runWithMockTimers } from '@server/test/runWithMockTimers';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

let getMoviesImpl: () => Promise<RadarrMovie[]> = async () => [];
Object.defineProperty(RadarrAPI.prototype, 'getMovies', {
  set() {},
  get() {
    return async () => getMoviesImpl();
  },
  configurable: true,
});

let getLibraryMoviesByTmdbIdImpl: (
  tmdbId: number
) => Promise<RadarrMovie[]> = async () => [];
Object.defineProperty(RadarrAPI.prototype, 'getLibraryMoviesByTmdbId', {
  set() {},
  get() {
    return async (tmdbId: number) => getLibraryMoviesByTmdbIdImpl(tmdbId);
  },
  configurable: true,
});

setupTestDb();

function configureRadarr(overrides: Partial<RadarrSettings> = {}): void {
  const settings = getSettings();
  settings.radarr = {
    hostname: 'localhost',
    port: 7878,
    apiKey: 'test-key',
    baseUrl: '',
    useSsl: false,
    activeProfileId: 1,
    activeDirectory: '/movies',
    minimumAvailability: 'released',
    tags: [],
    syncEnabled: true,
    preventSearch: false,
    externalUrl: '',
    ...overrides,
  } as RadarrSettings;
}

function fakeRadarrMovie(overrides: Partial<RadarrMovie> = {}): RadarrMovie {
  return {
    tmdbId: 550,
    id: 1,
    title: 'Test Movie',
    titleSlug: 'test-movie',
    monitored: true,
    hasFile: true,
    isAvailable: true,
    imdbId: 'tt0137523',
    folderName: '/movies/Test Movie (2024)',
    path: '/movies/Test Movie (2024)',
    profileId: 1,
    qualityProfileId: 1,
    added: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('Radarr Scanner', () => {
  beforeEach(() => {
    getMoviesImpl = async () => [];
    getLibraryMoviesByTmdbIdImpl = async () => [];
  });

  describe('unmonitored movie handling', () => {
    it('resets PROCESSING to UNKNOWN when movie is unmonitored and has no file', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 550;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ monitored: false, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 550 },
      });
      assert.strictEqual(updated.status, MediaStatus.UNKNOWN);
    });

    it('removes the attached request so the title can be requested again', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const userRepository = getRepository(User);

      const requestedBy = await userRepository.findOneOrFail({
        where: { id: 1 },
      });

      const media = await mediaRepository.save(
        new Media({
          tmdbId: 551,
          mediaType: MediaType.MOVIE,
          status: MediaStatus.PROCESSING,
        })
      );
      const request = await requestRepository.save(
        new MediaRequest({
          type: MediaType.MOVIE,
          status: MediaRequestStatus.PROCESSING,
          media,
          requestedBy,
        }),
        { listeners: false }
      );

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 551, monitored: false, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updatedRequest = await requestRepository.findOne({
        where: { id: request.id },
      });

      assert.strictEqual(updatedRequest, null);
    });

    it('does not create new media entry when movie is unmonitored and has no file', async () => {
      const mediaRepository = getRepository(Media);
      configureRadarr({ syncEnabled: true });

      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 777, monitored: false, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const media = await mediaRepository.findOne({
        where: { tmdbId: 777 },
      });
      assert.strictEqual(media, null);
    });

    it('sets AVAILABLE when movie has a file', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 551;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 551, monitored: true, hasFile: true }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 551 },
      });
      assert.strictEqual(updated.status, MediaStatus.AVAILABLE);
    });

    it('sets PROCESSING when movie is monitored but has no file', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 552;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.UNKNOWN;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 552, monitored: true, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 552 },
      });
      assert.strictEqual(updated.status, MediaStatus.PROCESSING);
    });

    it('preserves DELETED status when movie is monitored but has no file', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 553;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.DELETED;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 553, monitored: true, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 553 },
      });
      assert.strictEqual(updated.status, MediaStatus.DELETED);
    });

    it('keeps AVAILABLE status even when movie is unmonitored', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 554;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.AVAILABLE;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 554, monitored: false, hasFile: true }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 554 },
      });
      assert.strictEqual(updated.status, MediaStatus.AVAILABLE);
    });
  });

  describe('orphaned movie cleanup', () => {
    it('skips cleanup when sync is disabled', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 950;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: false });

      getMoviesImpl = async () => [];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 950 },
      });
      assert.strictEqual(updated.status, MediaStatus.PROCESSING);
    });

    it('resets PROCESSING to UNKNOWN when movie is not in Radarr', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 999;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 1, id: 99 })];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 999 },
      });
      assert.strictEqual(updated.status, MediaStatus.UNKNOWN);
    });

    it('does not reset AVAILABLE movie when missing from Radarr', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 888;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.AVAILABLE;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 888 },
      });
      assert.strictEqual(updated.status, MediaStatus.AVAILABLE);
    });

    it('does not reset PROCESSING movie that still exists in Radarr', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 700;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 700, monitored: true, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 700 },
      });
      assert.strictEqual(updated.status, MediaStatus.PROCESSING);
    });

    it('does not reset a movie added to Radarr after the scan started', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 910;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 111 })];
      getLibraryMoviesByTmdbIdImpl = async (tmdbId) => [
        fakeRadarrMovie({ tmdbId }),
      ];

      await radarrScanner.run();

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 910 },
      });
      assert.strictEqual(updated.status, MediaStatus.PROCESSING);
    });

    it('does not reset a movie when the server cannot be reached', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 911;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 111 })];
      getLibraryMoviesByTmdbIdImpl = async () => {
        throw new Error('connect ECONNREFUSED');
      };

      await radarrScanner.run();

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 911 },
      });
      assert.strictEqual(updated.status, MediaStatus.PROCESSING);
    });

    it('resets a movie when the server returns no row matching its id', async () => {
      const mediaRepository = getRepository(Media);

      const media = new Media();
      media.tmdbId = 912;
      media.mediaType = MediaType.MOVIE;
      media.status = MediaStatus.PROCESSING;
      await mediaRepository.save(media);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 111 })];
      getLibraryMoviesByTmdbIdImpl = async () => [
        fakeRadarrMovie({ tmdbId: 111 }),
        fakeRadarrMovie({ tmdbId: 222 }),
      ];

      await radarrScanner.run();

      const updated = await mediaRepository.findOneOrFail({
        where: { tmdbId: 912 },
      });
      assert.strictEqual(updated.status, MediaStatus.UNKNOWN);
    });
  });

  describe('orphaned request handling', () => {
    it('removes the processing request and resets media to UNKNOWN when the movie is orphaned', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const userRepository = getRepository(User);

      const requestedBy = await userRepository.findOneOrFail({
        where: { id: 1 },
      });

      const media = await mediaRepository.save(
        new Media({
          tmdbId: 1003596,
          mediaType: MediaType.MOVIE,
          status: MediaStatus.PROCESSING,
        })
      );
      const request = await requestRepository.save(
        new MediaRequest({
          type: MediaType.MOVIE,
          status: MediaRequestStatus.PROCESSING,
          media,
          requestedBy,
        }),
        { listeners: false }
      );

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 1, id: 99 })];

      await runWithMockTimers(() => radarrScanner.run());

      const updatedMedia = await mediaRepository.findOneOrFail({
        where: { tmdbId: 1003596 },
      });
      const updatedRequest = await requestRepository.findOne({
        where: { id: request.id },
      });

      assert.strictEqual(updatedMedia.status, MediaStatus.UNKNOWN);
      assert.strictEqual(updatedRequest, null);
    });

    it('does not remove the request when the movie still exists in Radarr', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const userRepository = getRepository(User);

      const requestedBy = await userRepository.findOneOrFail({
        where: { id: 1 },
      });

      const media = await mediaRepository.save(
        new Media({
          tmdbId: 700,
          mediaType: MediaType.MOVIE,
          status: MediaStatus.PROCESSING,
        })
      );
      const request = await requestRepository.save(
        new MediaRequest({
          type: MediaType.MOVIE,
          status: MediaRequestStatus.PROCESSING,
          media,
          requestedBy,
        }),
        { listeners: false }
      );

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 700, monitored: true, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const updatedRequest = await requestRepository.findOneOrFail({
        where: { id: request.id },
      });
      assert.strictEqual(updatedRequest.status, MediaRequestStatus.PROCESSING);
    });

    it('skips cleanup and leaves the request processing when Radarr returns an empty list', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const userRepository = getRepository(User);

      const requestedBy = await userRepository.findOneOrFail({
        where: { id: 1 },
      });

      const media = await mediaRepository.save(
        new Media({
          tmdbId: 1234,
          mediaType: MediaType.MOVIE,
          status: MediaStatus.PROCESSING,
        })
      );
      const request = await requestRepository.save(
        new MediaRequest({
          type: MediaType.MOVIE,
          status: MediaRequestStatus.PROCESSING,
          media,
          requestedBy,
        }),
        { listeners: false }
      );

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [];

      await runWithMockTimers(() => radarrScanner.run());

      const updatedMedia = await mediaRepository.findOneOrFail({
        where: { tmdbId: 1234 },
      });
      const updatedRequest = await requestRepository.findOneOrFail({
        where: { id: request.id },
      });

      assert.strictEqual(updatedMedia.status, MediaStatus.PROCESSING);
      assert.strictEqual(updatedRequest.status, MediaRequestStatus.PROCESSING);
    });

    it('removeOrphanedRequests throws when the requests relation is not loaded', async () => {
      const media = new Media();
      media.id = 1;
      media.tmdbId = 123;
      media.mediaType = MediaType.MOVIE;

      await assert.rejects(
        () =>
          (
            radarrScanner as unknown as {
              removeOrphanedRequests: (m: Media) => Promise<void>;
            }
          ).removeOrphanedRequests(media),
        /without the 'requests' relation loaded/
      );
    });

    // Seeds without subscribers, so no Radarr call or status cascade runs
    async function seedMovieRequests(
      tmdbId: number,
      mediaStatus: MediaStatus,
      requestStatuses: MediaRequestStatus[]
    ) {
      const requestedBy = await getRepository(User).findOneOrFail({
        where: { id: 1 },
      });
      const media = await getRepository(Media).save(
        new Media({ tmdbId, mediaType: MediaType.MOVIE, status: mediaStatus })
      );
      const requests = [];
      for (const status of requestStatuses) {
        requests.push(
          await getRepository(MediaRequest).save(
            new MediaRequest({
              type: MediaType.MOVIE,
              status,
              media,
              requestedBy,
            }),
            { listeners: false }
          )
        );
      }
      return { media, requests };
    }

    it('resets a movie with only a failed request to UNKNOWN when it is missing from Radarr', async () => {
      const {
        requests: [failed],
      } = await seedMovieRequests(8001, MediaStatus.PROCESSING, [
        MediaRequestStatus.FAILED,
      ]);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 1, id: 99 })];

      await runWithMockTimers(() => radarrScanner.run());

      const media = await getRepository(Media).findOneOrFail({
        where: { tmdbId: 8001 },
      });
      const request = await getRepository(MediaRequest).findOneOrFail({
        where: { id: failed.id },
      });
      assert.strictEqual(media.status, MediaStatus.UNKNOWN);
      assert.strictEqual(request.status, MediaRequestStatus.FAILED);
    });

    it('resets a movie with only a failed request to UNKNOWN when its Radarr entry is unmonitored with no file', async () => {
      const {
        requests: [failed],
      } = await seedMovieRequests(8002, MediaStatus.PROCESSING, [
        MediaRequestStatus.FAILED,
      ]);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 8002, monitored: false, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const media = await getRepository(Media).findOneOrFail({
        where: { tmdbId: 8002 },
      });
      const request = await getRepository(MediaRequest).findOneOrFail({
        where: { id: failed.id },
      });
      assert.strictEqual(media.status, MediaStatus.UNKNOWN);
      assert.strictEqual(request.status, MediaRequestStatus.FAILED);
    });

    it('returns a re-requested movie to DELETED when the re-request is orphaned', async () => {
      const {
        requests: [completed, reRequest],
      } = await seedMovieRequests(8003, MediaStatus.PROCESSING, [
        MediaRequestStatus.COMPLETED,
        MediaRequestStatus.PROCESSING,
      ]);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [fakeRadarrMovie({ tmdbId: 1, id: 99 })];

      await runWithMockTimers(() => radarrScanner.run());

      const media = await getRepository(Media).findOneOrFail({
        where: { tmdbId: 8003 },
      });
      assert.strictEqual(media.status, MediaStatus.DELETED);
      assert.strictEqual(
        await getRepository(MediaRequest).count({
          where: { id: reRequest.id },
        }),
        0
      );
      assert.ok(
        await getRepository(MediaRequest).findOne({
          where: { id: completed.id },
        })
      );
    });

    it('returns a re-requested movie to DELETED when its Radarr entry is unmonitored with no file', async () => {
      await seedMovieRequests(8004, MediaStatus.PROCESSING, [
        MediaRequestStatus.COMPLETED,
        MediaRequestStatus.PROCESSING,
      ]);

      configureRadarr({ syncEnabled: true });
      getMoviesImpl = async () => [
        fakeRadarrMovie({ tmdbId: 8004, monitored: false, hasFile: false }),
      ];

      await runWithMockTimers(() => radarrScanner.run());

      const media = await getRepository(Media).findOneOrFail({
        where: { tmdbId: 8004 },
      });
      assert.strictEqual(media.status, MediaStatus.DELETED);
    });
  });
});
