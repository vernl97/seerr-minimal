import CachedImage from '@app/components/Common/CachedImage';
import {
  requestState,
  requestStateClass,
  requestStateMessages,
} from '@app/utils/requestState';
import type { MediaRequest } from '@server/entity/MediaRequest';
import type { NonFunctionProperties } from '@server/interfaces/api/common';
import type { MovieDetails } from '@server/models/Movie';
import Link from 'next/link';
import { useInView } from 'react-intersection-observer';
import useSWR from 'swr';

interface RequestPosterProps {
  request: NonFunctionProperties<MediaRequest>;
}

const RequestPoster = ({ request }: RequestPosterProps) => {
  const { ref, inView } = useInView({ triggerOnce: true });
  const { data: movie } = useSWR<MovieDetails>(
    inView ? `/api/v1/movie/${request.media.tmdbId}` : null
  );

  const state = requestState(request);
  const download = request.media.downloadStatus?.[0];
  const progress =
    state === 'onTheWay' && download?.size
      ? Math.round(((download.size - download.sizeLeft) / download.size) * 100)
      : undefined;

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
            className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-semibold ${requestStateClass[state]}`}
          >
            {requestStateMessages[state]}
            {progress !== undefined && ` · ${progress}%`}
          </span>
          {progress !== undefined && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-gray-900/60">
              <div
                className="h-full bg-orange-400 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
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
