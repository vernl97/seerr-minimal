import RadarrAPI from '@server/api/servarr/radarr';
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
import { MoreThan } from 'typeorm';

/**
 * Radarr is the only source of availability, so a movie marked available
 * is reset to DELETED once Radarr no longer has a file for it.
 */
class AvailabilitySync {
  public running = false;

  async run() {
    const server = getSettings().radarr;

    // Without Radarr nothing could be confirmed, so nothing is reset.
    if (!server) {
      return;
    }

    this.running = true;

    try {
      logger.info(`Starting availability sync...`, {
        label: 'AvailabilitySync',
      });

      for await (const media of this.loadAvailableMediaPaginated(50)) {
        if (!this.running) {
          throw new Error('Job aborted');
        }

        if (!(await this.mediaExistsInRadarr(server, media))) {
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
    // Page by id: updating a row changes its status, which would shift
    // offset-based pages over the same filter and skip rows.
    let lastId = 0;
    const mediaRepository = getRepository(Media);

    let mediaPage: Media[];

    do {
      mediaPage = await mediaRepository.find({
        where: {
          mediaType: MediaType.MOVIE,
          status: MediaStatus.AVAILABLE,
          id: MoreThan(lastId),
        },
        order: { id: 'ASC' },
        take: pageSize,
      });
      yield* mediaPage;
      if (mediaPage.length > 0) {
        lastId = mediaPage[mediaPage.length - 1].id;
      }
    } while (mediaPage.length > 0);
  }

  private async mediaUpdater(media: Media): Promise<void> {
    const mediaRepository = getRepository(Media);

    try {
      // A processing request still in flight keeps its Radarr references
      const isMediaProcessing = !!(await getRepository(MediaRequest)
        .createQueryBuilder('request')
        .leftJoinAndSelect('request.media', 'media')
        .where('(media.id = :id)', { id: media.id })
        .andWhere('(request.status = :requestStatus)', {
          requestStatus: MediaRequestStatus.PROCESSING,
        })
        .getOne());

      media.status = MediaStatus.DELETED;
      if (!isMediaProcessing) {
        media.resetServiceData();
      }

      logger.debug(
        `The movie [TMDB ID ${media.tmdbId}] was not found in Radarr. Status will be changed to deleted.`,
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

  private async mediaExistsInRadarr(
    server: RadarrSettings,
    media: Media
  ): Promise<boolean> {
    const radarrAPI = new RadarrAPI({
      apiKey: server.apiKey,
      url: RadarrAPI.buildUrl(server, '/api/v3'),
    });

    try {
      if (!media.externalServiceId) {
        return false;
      }

      const radarr = await radarrAPI.getMovie({
        id: media.externalServiceId,
      });

      return radarr.tmdbId === media.tmdbId && radarr.hasFile;
    } catch (ex) {
      if (ex.message.includes('404')) {
        return false;
      }

      logger.debug(
        `Failure retrieving the movie [TMDB ID ${media.tmdbId}] from Radarr.`,
        {
          errorMessage: ex.message,
          label: 'AvailabilitySync',
        }
      );
      return true;
    }
  }
}

const availabilitySync = new AvailabilitySync();
export default availabilitySync;
