import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import MediaRequest from '@server/entity/MediaRequest';
import { User } from '@server/entity/User';
import BaseScanner from '@server/lib/scanners/baseScanner';
import { setupTestDb } from '@server/test/db';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

setupTestDb();

class HarnessScanner extends BaseScanner<unknown> {
  public constructor() {
    super('Harness Scan');
  }

  public scanAbandonedMovie(tmdbId: number): Promise<void> {
    return this.processMovie(tmdbId, {
      title: 'Test Movie',
      processing: false,
      hasFile: false,
    });
  }

  // Most permissive resolver possible, so a survivor means nothing was recorded.
  public resolve(): Promise<void> {
    return this.resolveStatusResets(() => true);
  }
}

async function seedInFlightMovie(
  tmdbId: number,
  status = MediaRequestStatus.PROCESSING
): Promise<MediaRequest> {
  const mediaRepository = getRepository(Media);
  const requestRepository = getRepository(MediaRequest);
  const userRepository = getRepository(User);

  const requestedBy = await userRepository.findOneOrFail({ where: { id: 1 } });

  const media = await mediaRepository.save(
    new Media({
      tmdbId,
      mediaType: MediaType.MOVIE,
      status: MediaStatus.PROCESSING,
    })
  );

  // Without subscribers: sendToRadarr would fail the request (no server) or
  // reach TMDB (leftover settings from another test).
  return requestRepository.save(
    new MediaRequest({
      type: MediaType.MOVIE,
      status,
      media,
      requestedBy,
    }),
    { listeners: false }
  );
}

describe('BaseScanner', () => {
  describe('status reset of an abandoned movie', () => {
    it('defers the reset to the resolve pass and removes the in-flight request', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const request = await seedInFlightMovie(7004);
      const scanner = new HarnessScanner();

      await scanner.scanAbandonedMovie(7004);

      const duringScan = await mediaRepository.findOneOrFail({
        where: { tmdbId: 7004 },
      });
      assert.strictEqual(duringScan.status, MediaStatus.PROCESSING);

      await scanner.resolve();

      const afterResolve = await mediaRepository.findOneOrFail({
        where: { tmdbId: 7004 },
      });
      const updated = await requestRepository.findOne({
        where: { id: request.id },
      });

      assert.strictEqual(afterResolve.status, MediaStatus.UNKNOWN);
      assert.strictEqual(updated, null);
    });

    it('resets a movie whose only request failed, keeping the failed request', async () => {
      const mediaRepository = getRepository(Media);
      const requestRepository = getRepository(MediaRequest);
      const request = await seedInFlightMovie(7005, MediaRequestStatus.FAILED);
      const scanner = new HarnessScanner();

      await scanner.scanAbandonedMovie(7005);
      await scanner.resolve();

      const media = await mediaRepository.findOneOrFail({
        where: { tmdbId: 7005 },
      });
      const failed = await requestRepository.findOneOrFail({
        where: { id: request.id },
      });

      assert.strictEqual(media.status, MediaStatus.UNKNOWN);
      assert.strictEqual(failed.status, MediaRequestStatus.FAILED);
    });
  });
});
