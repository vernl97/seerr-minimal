import { MediaRequestStatus } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import { MediaRequest } from '@server/entity/MediaRequest';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { MoreThan } from 'typeorm';

const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/**
 * Sends FAILED requests from the last week to Radarr again, one at a time, so
 * a short Radarr outage doesn't leave them failed for good.
 */
const retryFailedRequests = async (): Promise<void> => {
  if (!getSettings().radarr) {
    return;
  }

  const failed = await getRepository(MediaRequest).find({
    select: { id: true },
    where: {
      status: MediaRequestStatus.FAILED,
      createdAt: MoreThan(new Date(Date.now() - MAX_AGE)),
    },
    order: { id: 'ASC' },
  });

  for (const { id } of failed) {
    try {
      if (await MediaRequest.retry(id)) {
        logger.info('Retried failed request', {
          label: 'Media Request',
          requestId: id,
        });
      }
    } catch (e) {
      // Deleted in the meantime, or the save failed; try the rest anyway
      logger.warn('Could not retry failed request', {
        label: 'Media Request',
        requestId: id,
        errorMessage: e instanceof Error ? e.message : String(e),
      });
    }
  }
};

export default retryFailedRequests;
