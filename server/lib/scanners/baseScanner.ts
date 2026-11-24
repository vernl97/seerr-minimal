import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import MediaRequest from '@server/entity/MediaRequest';
import logger from '@server/logger';
import AsyncLock from '@server/utils/asyncLock';
import { randomUUID } from 'crypto';

// Default batch size (can be overidden); pause between batches
const BUNDLE_SIZE = 20;
const UPDATE_RATE = 4 * 1000;

export type StatusBase = {
  running: boolean;
  progress: number;
  total: number;
};

export interface RunnableScanner<T> {
  run: () => Promise<void>;
  status: () => T & StatusBase;
}

interface ProcessOptions {
  externalServiceId?: number;
  externalServiceSlug?: string;
  title?: string;
  processing?: boolean;
  hasFile?: boolean;
}

class BaseScanner<T> {
  private bundleSize;
  protected progress = 0;
  protected items: T[] = [];
  protected scannerName: string;
  protected sessionId: string;
  protected running = false;
  private statusResetCandidates = new Set<number>();
  readonly asyncLock = new AsyncLock();

  protected constructor(
    scannerName: string,
    { bundleSize }: { bundleSize?: number } = {}
  ) {
    this.scannerName = scannerName;
    this.bundleSize = bundleSize ?? BUNDLE_SIZE;
  }

  protected async processMovie(
    tmdbId: number,
    {
      externalServiceId,
      externalServiceSlug,
      processing = false,
      title = 'Unknown Title',
      hasFile = true,
    }: ProcessOptions = {}
  ): Promise<void> {
    const mediaRepository = getRepository(Media);

    await this.asyncLock.dispatch(tmdbId, async () => {
      const existing = await mediaRepository.findOne({
        where: { tmdbId, mediaType: MediaType.MOVIE },
      });

      if (existing) {
        let changedExisting = false;
        const previousStatus = existing.status;
        // Reset after the run, together with its requests (see resolveStatusResets).
        const deferredReset =
          !processing && !hasFile && previousStatus === MediaStatus.PROCESSING;

        if (deferredReset) {
          this.statusResetCandidates.add(existing.id);
        }

        if (previousStatus !== MediaStatus.AVAILABLE && !deferredReset) {
          existing.status =
            !processing && hasFile
              ? MediaStatus.AVAILABLE
              : processing
                ? previousStatus === MediaStatus.DELETED
                  ? MediaStatus.DELETED
                  : MediaStatus.PROCESSING
                : previousStatus;

          if (existing.status !== previousStatus) {
            changedExisting = true;
          }
        }

        if (
          externalServiceId !== undefined &&
          existing.externalServiceId !== externalServiceId
        ) {
          existing.externalServiceId = externalServiceId;
          changedExisting = true;
        }

        if (
          externalServiceSlug !== undefined &&
          existing.externalServiceSlug !== externalServiceSlug
        ) {
          existing.externalServiceSlug = externalServiceSlug;
          changedExisting = true;
        }

        if (changedExisting) {
          await mediaRepository.save(existing);
          this.log(
            `Media for ${title} exists. Changes were detected and the title will be updated.`,
            'info'
          );
        } else {
          this.log(`Title already exists and no changes detected for ${title}`);
        }
      } else {
        if (!processing && !hasFile) {
          return;
        }

        const newMedia = new Media();
        newMedia.tmdbId = tmdbId;

        newMedia.status = processing
          ? MediaStatus.PROCESSING
          : MediaStatus.AVAILABLE;
        newMedia.mediaType = MediaType.MOVIE;
        newMedia.externalServiceId = externalServiceId;
        newMedia.externalServiceSlug = externalServiceSlug;

        await mediaRepository.save(newMedia);
        this.log(`Saved new media: ${title}`);
      }
    });
  }

  /**
   * Deletes PROCESSING requests bound to media that has been orphaned before completion,
   * so the user can request it again.
   * Callers must load the requests relation on the media.
   */
  protected async removeOrphanedRequests(
    media: Media,
    reason = 'not found in Radarr'
  ): Promise<void> {
    if (media.requests === undefined) {
      throw new Error(
        `removeOrphanedRequests called for media ${media.id} without the 'requests' relation loaded`
      );
    }

    const requestRepository = getRepository(MediaRequest);

    const orphanedRequests = (media.requests ?? []).filter(
      (request) => request.status === MediaRequestStatus.PROCESSING
    );

    for (const request of orphanedRequests) {
      await requestRepository.remove(request);
      this.log(
        `Removed orphaned movie request ${request.id} for ${media.tmdbId} ${reason}.`,
        'info'
      );
    }
  }

  // Runs after the whole scan, so the caller can confirm the movie is still abandoned.
  protected async resolveStatusResets(
    isAbandoned: (media: Media) => boolean
  ): Promise<void> {
    const mediaRepository = getRepository(Media);

    for (const mediaId of this.statusResetCandidates) {
      const media = await mediaRepository.findOne({
        where: { id: mediaId },
        relations: { requests: true },
      });

      if (!media || !isAbandoned(media)) {
        continue;
      }

      if (media.status === MediaStatus.PROCESSING) {
        media.status = MediaStatus.UNKNOWN;
        await mediaRepository.save(media);
      } else if (media.status !== MediaStatus.UNKNOWN) {
        // Something finished or deleted it mid-run; it is no longer ours to reset.
        continue;
      }

      await this.removeOrphanedRequests(
        media,
        'reset to UNKNOWN after the Radarr entry went unmonitored with nothing downloaded'
      );
    }
  }

  /**
   * Call startRun from child class whenever a run is starting to
   * ensure required values are set
   *
   * Returns the session ID which is requried for the cleanup method
   */
  protected startRun(): string {
    const sessionId = randomUUID();
    this.sessionId = sessionId;
    this.statusResetCandidates.clear();

    this.log('Scan starting', 'info', { sessionId });

    this.running = true;

    return sessionId;
  }

  /**
   * Call at end of run loop to perform cleanup
   */
  protected endRun(sessionId: string): void {
    if (this.sessionId === sessionId) {
      this.running = false;
    }
  }

  protected async loop(
    processFn: (item: T) => Promise<void>,
    {
      start = 0,
      end = this.bundleSize,
      sessionId,
    }: {
      start?: number;
      end?: number;
      sessionId?: string;
    } = {}
  ): Promise<void> {
    const slicedItems = this.items.slice(start, end);

    if (!this.running) {
      throw new Error('Sync was aborted.');
    }

    if (this.sessionId !== sessionId) {
      throw new Error('New session was started. Old session aborted.');
    }

    if (start < this.items.length) {
      this.progress = start;
      await this.processItems(processFn, slicedItems);

      await new Promise<void>((resolve, reject) =>
        setTimeout(() => {
          this.loop(processFn, {
            start: start + this.bundleSize,
            end: end + this.bundleSize,
            sessionId,
          })
            .then(() => resolve())
            .catch((e) => reject(new Error(e.message)));
        }, UPDATE_RATE)
      );
    }
  }

  private async processItems(
    processFn: (items: T) => Promise<void>,
    items: T[]
  ) {
    await Promise.all(
      items.map(async (item) => {
        await processFn(item);
      })
    );
  }

  protected log(
    message: string,
    level: 'info' | 'error' | 'debug' | 'warn' = 'debug',
    optional?: Record<string, unknown>
  ): void {
    logger[level](message, { label: this.scannerName, ...optional });
  }
}

export default BaseScanner;
