import TheMovieDb from '@server/api/themoviedb';
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from '@server/constants/media';
import { getRepository } from '@server/datasource';
import type { MediaRequestBody } from '@server/interfaces/api/requestInterfaces';
import { Permission } from '@server/lib/permissions';
import logger from '@server/logger';
import requestLock, {
  mediaKey,
  mediaLock,
  requestKey,
  userKey,
} from '@server/utils/requestLock';
import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import Media from './Media';
import { User } from './User';

export class RequestPermissionError extends Error {}
export class DuplicateMediaRequestError extends Error {}

@Entity()
export class MediaRequest {
  public static async request(
    requestBody: MediaRequestBody,
    user: User
  ): Promise<MediaRequest> {
    return requestLock.dispatch(userKey(user.id), () =>
      mediaLock.dispatch(
        mediaKey(requestBody.mediaType, requestBody.mediaId),
        () => MediaRequest.createRequest(requestBody, user)
      )
    );
  }

  /**
   * Re-queues a FAILED request; saving it as PROCESSING makes the subscriber
   * send it to Radarr again. Returns null if the request is not FAILED and
   * throws if it does not exist.
   */
  public static async retry(
    requestId: number,
    modifiedBy?: User
  ): Promise<MediaRequest | null> {
    const requestRepository = getRepository(MediaRequest);

    return requestLock.dispatch(requestKey(requestId), async () => {
      const { media } = await requestRepository.findOneOrFail({
        where: { id: requestId },
      });

      return mediaLock.dispatch(
        mediaKey(media.mediaType, media.tmdbId),
        async () => {
          // Re-read under the media lock so a concurrent change is seen
          const request = await requestRepository.findOneOrFail({
            where: { id: requestId },
            relations: { requestedBy: true, modifiedBy: true },
          });

          if (request.status !== MediaRequestStatus.FAILED) {
            return null;
          }

          request.status = MediaRequestStatus.PROCESSING;
          if (modifiedBy) {
            request.modifiedBy = modifiedBy;
          }
          return requestRepository.save(request);
        }
      );
    });
  }

  private static async createRequest(
    requestBody: MediaRequestBody,
    user: User
  ): Promise<MediaRequest> {
    const tmdb = new TheMovieDb();
    const mediaRepository = getRepository(Media);
    const requestRepository = getRepository(MediaRequest);

    if (requestBody.mediaType !== MediaType.MOVIE) {
      throw new RequestPermissionError('Only movie requests are supported.');
    }

    if (
      !user.hasPermission([Permission.REQUEST, Permission.REQUEST_MOVIE], {
        type: 'or',
      })
    ) {
      throw new RequestPermissionError(
        'You do not have permission to make movie requests.'
      );
    }

    const tmdbMedia = await tmdb.getMovie({ movieId: requestBody.mediaId });

    let media = await mediaRepository.findOne({
      where: {
        tmdbId: requestBody.mediaId,
        mediaType: requestBody.mediaType,
      },
      relations: ['requests'],
    });

    // Nothing to fetch: Radarr already has the file.
    if (media?.status === MediaStatus.AVAILABLE) {
      throw new DuplicateMediaRequestError('This movie is already available.');
    }

    if (!media) {
      media = new Media({
        tmdbId: tmdbMedia.id,
        status: MediaStatus.PROCESSING,
        mediaType: requestBody.mediaType,
      });
    } else if (
      media.status === MediaStatus.UNKNOWN ||
      media.status === MediaStatus.DELETED
    ) {
      media.status = MediaStatus.PROCESSING;
    }

    const existing = await requestRepository
      .createQueryBuilder('request')
      .leftJoinAndSelect('request.media', 'media')
      .leftJoinAndSelect('request.requestedBy', 'user')
      .where('media.tmdbId = :tmdbId', { tmdbId: tmdbMedia.id })
      .andWhere('media.mediaType = :mediaType', {
        mediaType: requestBody.mediaType,
      })
      .getMany();

    // A request that is still open blocks a new one. Failed ones don't: the
    // user retries, and the failed attempts are dropped so the lists show the
    // movie once.
    if (
      existing.some(
        (request) =>
          request.status !== MediaRequestStatus.COMPLETED &&
          request.status !== MediaRequestStatus.FAILED
      )
    ) {
      logger.warn('Duplicate request for media blocked', {
        tmdbId: tmdbMedia.id,
        mediaType: requestBody.mediaType,
        label: 'Media Request',
      });

      throw new DuplicateMediaRequestError(
        'This movie has already been requested.'
      );
    }

    const failed = existing.filter(
      (request) => request.status === MediaRequestStatus.FAILED
    );
    if (failed.length > 0) {
      await requestRepository.remove(failed);
      media.requests = (media.requests ?? []).filter(
        (request) => request.status !== MediaRequestStatus.FAILED
      );
      media.status = MediaStatus.PROCESSING;
    }

    await mediaRepository.save(media);

    const request = new MediaRequest({
      type: MediaType.MOVIE,
      media,
      requestedBy: user,
      status: MediaRequestStatus.PROCESSING,
      modifiedBy: user,
    });

    await requestRepository.save(request);
    return request;
  }

  @PrimaryGeneratedColumn()
  public id: number;

  @Column({ type: 'integer' })
  @Index()
  public status: MediaRequestStatus;

  @ManyToOne(() => Media, (media) => media.requests, {
    eager: true,
    onDelete: 'CASCADE',
  })
  @Index()
  public media: Media;

  @ManyToOne(() => User, (user) => user.requests, {
    eager: true,
    onDelete: 'CASCADE',
  })
  @Index()
  public requestedBy: User;

  @ManyToOne(() => User, {
    nullable: true,
    eager: true,
    onDelete: 'SET NULL',
  })
  @Index()
  public modifiedBy?: User;

  @Column({ type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  public createdAt: Date;

  @UpdateDateColumn({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  public updatedAt: Date;

  @Column({ type: 'varchar' })
  public type: MediaType;

  @Column({ default: false })
  public isAutoRequest: boolean;

  constructor(init?: Partial<MediaRequest>) {
    Object.assign(this, init);
  }
}

export default MediaRequest;
