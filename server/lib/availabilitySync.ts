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

        if (!(await this.mediaExistsInRadarr(media))) {
          await this.mediaUpdater(media);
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
    const whereOptions = {
      mediaType: MediaType.MOVIE,
      status: MediaStatus.AVAILABLE,
    };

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

  private async mediaUpdater(media: Media): Promise<void> {
    const mediaRepository = getRepository(Media);

    try {
      // An approved request still in flight keeps its Radarr references
      const isMediaProcessing = !!(await getRepository(MediaRequest)
        .createQueryBuilder('request')
        .leftJoinAndSelect('request.media', 'media')
        .where('(media.id = :id)', { id: media.id })
        .andWhere('(request.status = :requestStatus)', {
          requestStatus: MediaRequestStatus.APPROVED,
        })
        .getOne());

      media.status = MediaStatus.DELETED;
      if (!isMediaProcessing) {
        media.resetServiceData();
      }

      logger.debug(
        `The movie [TMDB ID ${media.tmdbId}] was not found in any Radarr instance. Status will be changed to deleted.`,
        { label: 'AvailabilitySync' }
      );

      await mediaRepository.save(media);
    } catch (ex) {
      logger.debug(`Failure updating the movie [TMDB ID ${media.tmdbId}].`, {
        errorMessage: ex.message,
        label: 'AvailabilitySync',
      });
    }
  }

  private async mediaExistsInRadarr(media: Media): Promise<boolean> {
    let existsInRadarr = false;

    // Check for availability in all of the available radarr servers
    // If any find the media, we will assume the media exists
    for (const server of this.radarrServers) {
      const radarrAPI = new RadarrAPI({
        apiKey: server.apiKey,
        url: RadarrAPI.buildUrl(server, '/api/v3'),
      });

      try {
        let radarr: RadarrMovie | undefined;

        if (media.externalServiceId) {
          radarr = await radarrAPI.getMovie({
            id: media.externalServiceId,
          });
        }

        if (radarr && radarr.tmdbId !== media.tmdbId) {
          continue;
        }

        if (radarr && radarr.hasFile) {
          existsInRadarr = true;
        }
      } catch (ex) {
        if (!ex.message.includes('404')) {
          existsInRadarr = true;
          logger.debug(
            `Failure retrieving the movie [TMDB ID ${media.tmdbId}] from Radarr.`,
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
