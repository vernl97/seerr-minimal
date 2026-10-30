import TheMovieDb from '@server/api/themoviedb';
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import MediaRequest from '@server/entity/MediaRequest';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import AsyncLock from '@server/utils/asyncLock';
import { randomUUID } from 'crypto';

// Default scan rates (can be overidden)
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
  is4k?: boolean;
  mediaAddedAt?: Date;
  imdbId?: string;
  serviceId?: number;
  externalServiceId?: number;
  externalServiceSlug?: string;
  title?: string;
  processing?: boolean;
  hasFile?: boolean;
}

class BaseScanner<T> {
  private bundleSize;
  private updateRate;
  protected progress = 0;
  protected items: T[] = [];
  protected totalSize?: number = 0;
  protected scannerName: string;
  protected enable4kMovie = false;
  protected sessionId: string;
  protected running = false;
  // Only the *arr scanners know whether a title is still being pursued.
  protected declineRequestsOnStatusReset = false;
  private statusResetCandidates = new Map<
    string,
    { mediaId: number; is4k: boolean }
  >();
  readonly asyncLock = new AsyncLock();
  readonly tmdb = new TheMovieDb();

  protected constructor(
    scannerName: string,
    {
      updateRate,
      bundleSize,
    }: {
      updateRate?: number;
      bundleSize?: number;
    } = {}
  ) {
    this.scannerName = scannerName;
    this.bundleSize = bundleSize ?? BUNDLE_SIZE;
    this.updateRate = updateRate ?? UPDATE_RATE;
  }

  private async getExisting(tmdbId: number, mediaType: MediaType) {
    const mediaRepository = getRepository(Media);

    const existing = await mediaRepository.findOne({
      where: { tmdbId: tmdbId, mediaType },
    });

    return existing;
  }

  protected async processMovie(
    tmdbId: number,
    {
      is4k = false,
      mediaAddedAt,
      imdbId,
      serviceId,
      externalServiceId,
      externalServiceSlug,
      processing = false,
      title = 'Unknown Title',
      hasFile = true,
    }: ProcessOptions = {}
  ): Promise<void> {
    const mediaRepository = getRepository(Media);

    await this.asyncLock.dispatch(tmdbId, async () => {
      const existing = await this.getExisting(tmdbId, MediaType.MOVIE);

      if (existing) {
        let changedExisting = false;
        const statusField = is4k ? 'status4k' : 'status';
        const previousStatus = existing[statusField];
        const abandonedEntry = !processing && !hasFile;
        // One server cannot speak for the others; settled after the whole run.
        const deferredReset =
          this.declineRequestsOnStatusReset &&
          abandonedEntry &&
          previousStatus === MediaStatus.PROCESSING;

        if (deferredReset) {
          this.recordStatusReset(existing.id, is4k);
        }

        if (previousStatus !== MediaStatus.AVAILABLE && !deferredReset) {
          existing[statusField] =
            !processing && hasFile
              ? MediaStatus.AVAILABLE
              : abandonedEntry && previousStatus === MediaStatus.PROCESSING
                ? MediaStatus.UNKNOWN
                : processing
                  ? previousStatus === MediaStatus.DELETED
                    ? MediaStatus.DELETED
                    : MediaStatus.PROCESSING
                  : previousStatus;

          if (existing[statusField] !== previousStatus) {
            if (mediaAddedAt) {
              existing.mediaAddedAt = mediaAddedAt;
            }
            changedExisting = true;
          }
        }

        if (!changedExisting && !existing.mediaAddedAt && mediaAddedAt) {
          existing.mediaAddedAt = mediaAddedAt;
          changedExisting = true;
        }

        if (imdbId && !existing.imdbId) {
          existing.imdbId = imdbId;
          changedExisting = true;
        }

        // Letting an abandoned entry claim these would make them scan-order dependent.
        if (!deferredReset) {
          if (
            serviceId !== undefined &&
            existing[is4k ? 'serviceId4k' : 'serviceId'] !== serviceId
          ) {
            existing[is4k ? 'serviceId4k' : 'serviceId'] = serviceId;
            changedExisting = true;
          }

          if (
            externalServiceId !== undefined &&
            existing[is4k ? 'externalServiceId4k' : 'externalServiceId'] !==
              externalServiceId
          ) {
            existing[is4k ? 'externalServiceId4k' : 'externalServiceId'] =
              externalServiceId;
            changedExisting = true;
          }

          if (
            externalServiceSlug !== undefined &&
            existing[is4k ? 'externalServiceSlug4k' : 'externalServiceSlug'] !==
              externalServiceSlug
          ) {
            existing[is4k ? 'externalServiceSlug4k' : 'externalServiceSlug'] =
              externalServiceSlug;
            changedExisting = true;
          }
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
        newMedia.imdbId = imdbId;

        newMedia.status =
          !is4k && !processing
            ? MediaStatus.AVAILABLE
            : !is4k && processing
              ? MediaStatus.PROCESSING
              : MediaStatus.UNKNOWN;
        newMedia.status4k =
          is4k && this.enable4kMovie && !processing
            ? MediaStatus.AVAILABLE
            : is4k && this.enable4kMovie && processing
              ? MediaStatus.PROCESSING
              : MediaStatus.UNKNOWN;
        newMedia.mediaType = MediaType.MOVIE;
        newMedia.serviceId = !is4k ? serviceId : undefined;
        newMedia.serviceId4k = is4k ? serviceId : undefined;
        newMedia.externalServiceId = !is4k ? externalServiceId : undefined;
        newMedia.externalServiceId4k = is4k ? externalServiceId : undefined;
        newMedia.externalServiceSlug = !is4k ? externalServiceSlug : undefined;
        newMedia.externalServiceSlug4k = is4k ? externalServiceSlug : undefined;

        if (mediaAddedAt) {
          newMedia.mediaAddedAt = mediaAddedAt;
        }

        await mediaRepository.save(newMedia);
        this.log(`Saved new media: ${title}`);
      }
    });
  }

  /**
   * Declines APPROVED requests bound to media that has been orphaned before completion.
   * DECLINED clears the duplicate-request guard so the user can re-request it.
   * Callers must load the requests relation on the media.
   */
  protected async declineOrphanedRequests(
    media: Media,
    is4k: boolean,
    reason = 'not found in any Radarr server'
  ): Promise<void> {
    if (media.requests === undefined) {
      throw new Error(
        `declineOrphanedRequests called for media ${media.id} without the 'requests' relation loaded`
      );
    }

    const requestRepository = getRepository(MediaRequest);

    const orphanedRequests = (media.requests ?? []).filter(
      (request) =>
        request.is4k === is4k && request.status === MediaRequestStatus.APPROVED
    );

    for (const request of orphanedRequests) {
      request.status = MediaRequestStatus.DECLINED;
      // Ensure that the media relation is set so the AfterUpdate
      // notification hook can resolve it
      request.media = media;
      await requestRepository.save(request);
      this.log(
        `Declined orphaned movie request ${request.id} for ${media.tmdbId} ${reason}.`,
        'info'
      );
    }
  }

  private recordStatusReset(mediaId: number, is4k: boolean): void {
    if (!this.declineRequestsOnStatusReset) {
      return;
    }

    this.statusResetCandidates.set(`${mediaId}:${is4k}`, { mediaId, is4k });
  }

  // Runs once the caller can answer for every server, not just the current one.
  protected async resolveStatusResets(
    isAbandoned: (media: Media, is4k: boolean) => boolean
  ): Promise<void> {
    const mediaRepository = getRepository(Media);

    for (const { mediaId, is4k } of this.statusResetCandidates.values()) {
      const media = await mediaRepository.findOne({
        where: { id: mediaId },
        relations: { requests: true },
      });

      if (!media || !isAbandoned(media, is4k)) {
        continue;
      }

      const statusField = is4k ? 'status4k' : 'status';

      if (media[statusField] === MediaStatus.PROCESSING) {
        media[statusField] = MediaStatus.UNKNOWN;
        await mediaRepository.save(media);
      } else if (media[statusField] !== MediaStatus.UNKNOWN) {
        // Something finished or deleted it mid-run; it is no longer ours to reset.
        continue;
      }

      await this.declineOrphanedRequests(
        media,
        is4k,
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
    const settings = getSettings();
    const sessionId = randomUUID();
    this.sessionId = sessionId;
    this.statusResetCandidates.clear();

    this.log('Scan starting', 'info', { sessionId });

    this.enable4kMovie = settings.radarr.some((radarr) => radarr.is4k);
    if (this.enable4kMovie) {
      this.log(
        'At least one 4K Radarr server was detected. 4K movie detection is now enabled',
        'info'
      );
    }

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

  public cancel(): void {
    this.running = false;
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
        }, this.updateRate)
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

  get protectedUpdateRate(): number {
    return this.updateRate;
  }

  get protectedBundleSize(): number {
    return this.bundleSize;
  }
}

export default BaseScanner;
