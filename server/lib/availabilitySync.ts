import RadarrAPI, { type RadarrMovie } from '@server/api/servarr/radarr';
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import MediaRequest from '@server/entity/MediaRequest';
import type { RadarrSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';

/**
 * Radarr is the only source of availability, so a movie marked available
 * is reset to DELETED once no Radarr server still has a file for it.
 */
class AvailabilitySync {
  public running = false;
  private radarrServers: RadarrSettings[];

  async run() {
    this.running = true;
    this.radarrServers = getSettings().radarr;

    try {
      logger.info(`Starting availability sync...`, {
        label: 'AvailabilitySync',
      });

      for await (const media of this.loadAvailableMediaPaginated(50)) {
        if (!this.running) {
          throw new Error('Job aborted');
        }

        if (
          media.status === MediaStatus.AVAILABLE &&
          !(await this.mediaExistsInRadarr(media, false))
        ) {
          await this.mediaUpdater(media, false);
        }

        if (
          media.status4k === MediaStatus.AVAILABLE &&
          !(await this.mediaExistsInRadarr(media, true))
        ) {
          await this.mediaUpdater(media, true);
        }
      }
    } catch (ex) {
      logger.error('Failed to complete availability sync.', {
        errorMessage: ex.message,
        label: 'AvailabilitySync',
      });
    } finally {
      logger.info(`Availability sync complete.`, {
        label: 'AvailabilitySync',
      });
      this.running = false;
    }
  }

  public cancel() {
    this.running = false;
  }

  private async *loadAvailableMediaPaginated(pageSize: number) {
    let offset = 0;
    const mediaRepository = getRepository(Media);
    const whereOptions = [
      { mediaType: MediaType.MOVIE, status: MediaStatus.AVAILABLE },
      { mediaType: MediaType.MOVIE, status4k: MediaStatus.AVAILABLE },
    ];

    let mediaPage: Media[];

    do {
      yield* (mediaPage = await mediaRepository.find({
        where: whereOptions,
        skip: offset,
        take: pageSize,
      }));
      offset += pageSize;
    } while (mediaPage.length > 0);
  }

  private async mediaUpdater(media: Media, is4k: boolean): Promise<void> {
    const mediaRepository = getRepository(Media);

    try {
      // An approved request still in flight keeps its Radarr references
      const isMediaProcessing = !!(await getRepository(MediaRequest)
        .createQueryBuilder('request')
        .leftJoinAndSelect('request.media', 'media')
        .where('(media.id = :id)', { id: media.id })
        .andWhere(
          '(request.is4k = :is4k AND request.status = :requestStatus)',
          { requestStatus: MediaRequestStatus.APPROVED, is4k }
        )
        .getOne());

      media[is4k ? 'status4k' : 'status'] = MediaStatus.DELETED;
      if (!isMediaProcessing) {
        media[is4k ? 'serviceId4k' : 'serviceId'] = null;
        media[is4k ? 'externalServiceId4k' : 'externalServiceId'] = null;
        media[is4k ? 'externalServiceSlug4k' : 'externalServiceSlug'] = null;
      }

      logger.debug(
        `The ${is4k ? '4K' : 'non-4K'} movie [TMDB ID ${media.tmdbId}] was not found in any Radarr instance. Status will be changed to deleted.`,
        { label: 'AvailabilitySync' }
      );

      await mediaRepository.save(media);
    } catch (ex) {
      logger.debug(
        `Failure updating the ${is4k ? '4K' : 'non-4K'} movie [TMDB ID ${media.tmdbId}].`,
        { errorMessage: ex.message, label: 'AvailabilitySync' }
      );
    }
  }

  private async mediaExistsInRadarr(
    media: Media,
    is4k: boolean
  ): Promise<boolean> {
    let existsInRadarr = false;

    const hasSameServerInBothModes = this.radarrServers.some((a) =>
      this.radarrServers.some(
        (b) =>
          a.is4k !== b.is4k && a.hostname === b.hostname && a.port === b.port
      )
    );

    // Check for availability in all of the available radarr servers
    // If any find the media, we will assume the media exists
    for (const server of this.radarrServers.filter(
      (server) => server.is4k === is4k
    )) {
      const radarrAPI = new RadarrAPI({
        apiKey: server.apiKey,
        url: RadarrAPI.buildUrl(server, '/api/v3'),
      });

      try {
        let radarr: RadarrMovie | undefined;

        if (media.externalServiceId && !is4k) {
          radarr = await radarrAPI.getMovie({
            id: media.externalServiceId,
          });
        }

        if (media.externalServiceId4k && is4k) {
          radarr = await radarrAPI.getMovie({
            id: media.externalServiceId4k,
          });
        }

        if (radarr && radarr.tmdbId !== media.tmdbId) {
          continue;
        }

        if (radarr && radarr.hasFile) {
          const resolution =
            radarr?.movieFile?.mediaInfo?.resolution?.split('x');
          const is4kMovie =
            resolution?.length === 2 && Number(resolution[0]) >= 2000;

          if (hasSameServerInBothModes && resolution?.length === 2) {
            // Same server in both modes then use resolution to distinguish
            existsInRadarr = is4k ? is4kMovie : !is4kMovie;
          } else {
            // One server type and if file exists, count it
            existsInRadarr = true;
          }
        }
      } catch (ex) {
        if (!ex.message.includes('404')) {
          existsInRadarr = true;
          logger.debug(
            `Failure retrieving the ${is4k ? '4K' : 'non-4K'} movie [TMDB ID ${
              media.tmdbId
            }] from Radarr.`,
            {
              errorMessage: ex.message,
              label: 'AvailabilitySync',
            }
          );
        }
      }

      if (existsInRadarr) break;
    }

    return existsInRadarr;
  }
}

const availabilitySync = new AvailabilitySync();
export default availabilitySync;
