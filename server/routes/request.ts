import RadarrAPI from '@server/api/servarr/radarr';
import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import {
  DuplicateMediaRequestError,
  MediaRequest,
  RequestPermissionError,
} from '@server/entity/MediaRequest';
import type { User } from '@server/entity/User';
import type {
  MediaRequestBody,
  RequestResultsResponse,
  RequestStateCounts,
} from '@server/interfaces/api/requestInterfaces';
import { Permission } from '@server/lib/permissions';
import type { RadarrSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';
import { isAuthenticated } from '@server/middleware/auth';
import requestLock, { requestKey } from '@server/utils/requestLock';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import { Brackets, EntityNotFoundError } from 'typeorm';

const requestRoutes = Router();

const RADARR_HEALTH_TTL_MS = 15 * 1000;
let radarrHealthCache:
  | { key: string; unreachable: boolean; expiresAt: number }
  | undefined;

export const resetRadarrHealthCache = (): void => {
  radarrHealthCache = undefined;
};

const isRadarrUnreachable = async (
  radarrSettings: RadarrSettings
): Promise<boolean> => {
  const url = RadarrAPI.buildUrl(radarrSettings, '/api/v3');
  const key = `${url}|${radarrSettings.apiKey}`;
  const now = Date.now();
  if (
    radarrHealthCache &&
    radarrHealthCache.key === key &&
    radarrHealthCache.expiresAt > now
  ) {
    return radarrHealthCache.unreachable;
  }

  const unreachable = await new RadarrAPI({
    apiKey: radarrSettings.apiKey,
    url,
    timeout: 3000,
  })
    .getSystemStatus()
    .then(() => false)
    .catch(() => true);

  radarrHealthCache = {
    key,
    unreachable,
    expiresAt: now + RADARR_HEALTH_TTL_MS,
  };
  return unreachable;
};

requestRoutes.get<Record<string, unknown>, RequestResultsResponse>(
  '/',
  async (req, res, next) => {
    try {
      const pageSize = Math.min(Math.max(Number(req.query.take) || 10, 1), 100);
      const skip = Math.max(Number(req.query.skip) || 0, 0);
      const requestedBy = req.query.requestedBy
        ? Number(req.query.requestedBy)
        : null;
      // 'ready', 'ontheway' and 'problem' match the three states the UI
      // shows (src/utils/requestState.ts); anything else lists every request
      let statusFilter = [
        MediaRequestStatus.PROCESSING,
        MediaRequestStatus.FAILED,
        MediaRequestStatus.COMPLETED,
      ];
      let mediaStatusFilter = [
        MediaStatus.UNKNOWN,
        MediaStatus.PROCESSING,
        MediaStatus.AVAILABLE,
        MediaStatus.DELETED,
      ];

      switch (req.query.filter) {
        case 'ready':
          statusFilter = [
            MediaRequestStatus.PROCESSING,
            MediaRequestStatus.COMPLETED,
          ];
          mediaStatusFilter = [MediaStatus.AVAILABLE];
          break;
        case 'ontheway':
          statusFilter = [
            MediaRequestStatus.PROCESSING,
            MediaRequestStatus.COMPLETED,
          ];
          mediaStatusFilter = [MediaStatus.UNKNOWN, MediaStatus.PROCESSING];
          break;
      }

      let query = getRepository(MediaRequest)
        .createQueryBuilder('request')
        .leftJoinAndSelect('request.media', 'media')
        .leftJoinAndSelect('request.modifiedBy', 'modifiedBy')
        .leftJoinAndSelect('request.requestedBy', 'requestedBy')
        .where(
          // 'problem' is the only filter that needs an OR
          req.query.filter === 'problem'
            ? new Brackets((qb) =>
                qb
                  .where('request.status = :failed', {
                    failed: MediaRequestStatus.FAILED,
                  })
                  .orWhere('media.status = :deleted', {
                    deleted: MediaStatus.DELETED,
                  })
              )
            : new Brackets((qb) =>
                qb
                  .where('request.status IN (:...requestStatus)', {
                    requestStatus: statusFilter,
                  })
                  .andWhere('media.status IN (:...mediaStatus)', {
                    mediaStatus: mediaStatusFilter,
                  })
              )
        );

      const canViewOthers = !!req.user?.hasPermission(
        [Permission.MANAGE_REQUESTS, Permission.REQUEST_VIEW],
        { type: 'or' }
      );
      let scopedUserId: number | undefined;

      if (!canViewOthers) {
        if (requestedBy && requestedBy !== req.user?.id) {
          return next({
            status: 403,
            message: "You do not have permission to view this user's requests.",
          });
        }
        scopedUserId = req.user?.id;
      } else if (requestedBy) {
        scopedUserId = requestedBy;
      }

      if (scopedUserId !== undefined) {
        query = query.andWhere('requestedBy.id = :id', {
          id: scopedUserId,
        });
      } else if (!canViewOthers) {
        query = query.andWhere('1 = 0');
      }

      const [requests, requestCount] = await query
        .orderBy('request.createdAt', 'DESC')
        .addOrderBy('request.id', 'DESC')
        .take(pageSize)
        .skip(skip)
        .getManyAndCount();

      let countsQuery = getRepository(MediaRequest)
        .createQueryBuilder('request')
        .leftJoin('request.media', 'media')
        .leftJoin('request.requestedBy', 'requestedBy')
        .select(
          'COALESCE(SUM(CASE WHEN request.status = :failed OR media.status = :deleted THEN 1 ELSE 0 END), 0)',
          'problem'
        )
        .addSelect(
          'COALESCE(SUM(CASE WHEN request.status != :failed AND media.status = :available THEN 1 ELSE 0 END), 0)',
          'available'
        )
        .addSelect(
          'COALESCE(SUM(CASE WHEN request.status != :failed AND media.status IN (:...onTheWay) THEN 1 ELSE 0 END), 0)',
          'onTheWay'
        )
        .setParameters({
          failed: MediaRequestStatus.FAILED,
          deleted: MediaStatus.DELETED,
          available: MediaStatus.AVAILABLE,
          onTheWay: [MediaStatus.UNKNOWN, MediaStatus.PROCESSING],
        });

      if (scopedUserId !== undefined) {
        countsQuery = countsQuery.where('requestedBy.id = :id', {
          id: scopedUserId,
        });
      } else if (!canViewOthers) {
        countsQuery = countsQuery.where('1 = 0');
      }

      const rawCounts = await countsQuery.getRawOne<{
        available: string | number;
        onTheWay: string | number;
        problem: string | number;
      }>();

      const counts: RequestStateCounts = {
        available: Number(rawCounts?.available) || 0,
        onTheWay: Number(rawCounts?.onTheWay) || 0,
        problem: Number(rawCounts?.problem) || 0,
      };

      const settings = getSettings();
      const radarrSettings = settings.radarr;
      const canManage = !!req.user?.hasPermission(Permission.MANAGE_REQUESTS);

      const radarrUnreachable =
        canManage && radarrSettings
          ? await isRadarrUnreachable(radarrSettings)
          : false;

      const showEmails = !!req.user?.hasPermission(Permission.MANAGE_USERS);
      const mappedRequests = requests.map((r) => ({
        ...r,
        // Emails and Plex ids of other users are only for user managers
        requestedBy: r.requestedBy?.filter(showEmails) as User,
        modifiedBy: r.modifiedBy?.filter(showEmails) as User | undefined,
        ...(canManage && {
          canRemove: !!radarrSettings && r.media.externalServiceId != null,
        }),
      }));

      return res.status(200).json({
        pageInfo: {
          pages: Math.ceil(requestCount / pageSize),
          pageSize,
          results: requestCount,
          page: Math.ceil(skip / pageSize) + 1,
        },
        results: mappedRequests,
        counts,
        radarrUnreachable,
      });
    } catch (e) {
      next({ status: 500, message: e.message });
    }
  }
);

requestRoutes.post<never, MediaRequest, MediaRequestBody>(
  '/',
  validateBody({ mediaId: 'number', mediaType: 'string' }),
  async (req, res, next) => {
    try {
      if (!req.user) {
        return next({
          status: 401,
          message: 'You must be logged in to request media.',
        });
      }
      const request = await MediaRequest.request(req.body, req.user);

      return res.status(201).json(request);
    } catch (error) {
      if (!(error instanceof Error)) {
        return next({ status: 500, message: String(error) });
      }

      switch (error.constructor) {
        case RequestPermissionError:
          return next({ status: 403, message: error.message });
        case DuplicateMediaRequestError:
          return next({ status: 409, message: error.message });
        default:
          return next({ status: 500, message: error.message });
      }
    }
  }
);

requestRoutes.delete(
  '/:requestId',
  isAuthenticated(Permission.MANAGE_REQUESTS),
  async (req, res, next) => {
    const requestRepository = getRepository(MediaRequest);
    const requestId = Number(req.params.requestId);

    try {
      return await requestLock.dispatch(requestKey(requestId), async () => {
        const request = await requestRepository.findOneOrFail({
          where: { id: requestId },
          relations: { requestedBy: true, modifiedBy: true },
        });

        await requestRepository.remove(request);

        return res.status(204).send();
      });
    } catch (e) {
      if (e instanceof EntityNotFoundError) {
        return next({ status: 404, message: 'Request not found.' });
      }
      logger.error('Something went wrong deleting a request.', {
        label: 'API',
        errorMessage: e instanceof Error ? e.message : String(e),
      });
      next({
        status: 500,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }
);

requestRoutes.post<{
  requestId: string;
}>(
  '/:requestId/retry',
  isAuthenticated(Permission.MANAGE_REQUESTS),
  async (req, res, next) => {
    const requestId = Number(req.params.requestId);

    try {
      // Saving it as PROCESSING sends it to Radarr again
      const request = await MediaRequest.retry(requestId, req.user);

      if (!request) {
        return next({
          status: 409,
          message: 'Only failed requests can be retried.',
        });
      }

      return res.status(200).json(request);
    } catch (e) {
      if (e instanceof EntityNotFoundError) {
        return next({ status: 404, message: 'Request not found.' });
      }
      logger.error('Error processing request retry', {
        label: 'Media Request',
        message: e instanceof Error ? e.message : String(e),
      });
      next({
        status: 500,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }
);

export default requestRoutes;
