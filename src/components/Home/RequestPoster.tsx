import CachedImage from '@app/components/Common/CachedImage';
import globalMessages from '@app/i18n/globalMessages';
import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type { MediaRequest } from '@server/entity/MediaRequest';
import type { NonFunctionProperties } from '@server/interfaces/api/common';
import type { MovieDetails } from '@server/models/Movie';
import Link from 'next/link';
import { useInView } from 'react-intersection-observer';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

interface RequestPosterProps {
  request: NonFunctionProperties<MediaRequest>;
}

type Tone = 'online' | 'busy' | 'asleep' | 'muted';

export type RequestState = 'available' | 'onTheWay' | 'pending' | 'problem';

export const requestState = (
  request: NonFunctionProperties<MediaRequest>
): RequestState => {
  const mediaStatus = request.media[request.is4k ? 'status4k' : 'status'];

  if (
    request.status === MediaRequestStatus.DECLINED ||
    request.status === MediaRequestStatus.FAILED ||
    (mediaStatus === MediaStatus.DELETED &&
      request.status !== MediaRequestStatus.PENDING)
  ) {
    return 'problem';
  }
  if (mediaStatus === MediaStatus.AVAILABLE) {
    return 'available';
  }
  if (request.status === MediaRequestStatus.PENDING) {
    return 'pending';
  }
  return 'onTheWay';
};

const toneClass: Record<Tone, string> = {
  online: 'bg-indigo-400 text-gray-900',
  busy: 'bg-orange-400 text-gray-900',
  asleep: 'bg-purple-400 text-gray-900',
  muted: 'bg-gray-700 text-gray-200',
};

const RequestPoster = ({ request }: RequestPosterProps) => {
  const intl = useIntl();
  const { ref, inView } = useInView({ triggerOnce: true });
  const { data: movie } = useSWR<MovieDetails>(
    inView ? `/api/v1/movie/${request.media.tmdbId}` : null
  );

  const mediaStatus = request.media[request.is4k ? 'status4k' : 'status'];
  const downloading =
    (request.media[request.is4k ? 'downloadStatus4k' : 'downloadStatus'] ?? [])
      .length > 0;

  // Same colour language as the server starter: blue when it's there,
  // ginger while it's on its way, pink when something went wrong
  const [label, tone]: [string, Tone] =
    request.status === MediaRequestStatus.DECLINED
      ? [intl.formatMessage(globalMessages.declined), 'asleep']
      : request.status === MediaRequestStatus.FAILED
        ? [intl.formatMessage(globalMessages.failed), 'asleep']
        : mediaStatus === MediaStatus.AVAILABLE
          ? [intl.formatMessage(globalMessages.available), 'online']
          : request.status === MediaRequestStatus.PENDING
            ? [intl.formatMessage(globalMessages.pending), 'muted']
            : mediaStatus === MediaStatus.DELETED
              ? [intl.formatMessage(globalMessages.deleted), 'asleep']
              : [
                  intl.formatMessage(
                    downloading
                      ? globalMessages.processing
                      : globalMessages.requested
                  ),
                  'busy',
                ];

  return (
    <div ref={ref}>
      <Link
        href={`/movie/${request.media.tmdbId}`}
        className="group block focus:outline-none"
      >
        <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-gray-800 ring-1 ring-gray-700 transition duration-300 group-hover:ring-gray-400 group-focus-visible:ring-2 group-focus-visible:ring-indigo-400">
          {movie ? (
            <CachedImage
              type="tmdb"
              src={
                movie.posterPath
                  ? `https://image.tmdb.org/t/p/w300_and_h450_face${movie.posterPath}`
                  : '/images/seerr_poster_not_found_logo_top.png'
              }
              alt=""
              fill
              style={{ objectFit: 'cover' }}
              className="transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="h-full w-full animate-pulse bg-gray-800" />
          )}
          <span
            className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-semibold ${toneClass[tone]}`}
          >
            {request.is4k ? `4K ${label}` : label}
          </span>
        </div>
        <div className="mt-2 truncate text-sm font-semibold text-gray-200">
          {movie?.title ?? ' '}
        </div>
        <div className="text-xs text-gray-400">
          {movie?.releaseDate?.slice(0, 4) ?? ' '}
        </div>
      </Link>
    </div>
  );
};

export default RequestPoster;
