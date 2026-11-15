import Button from '@app/components/Common/Button';
import CachedImage from '@app/components/Common/CachedImage';
import StatePill from '@app/components/Common/StatePill';
import Placeholder from '@app/components/TitleCard/Placeholder';
import useRequestMovie from '@app/hooks/useRequestMovie';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import {
  canRequestMedia,
  downloadProgress,
  mediaStateWithRequests,
} from '@app/utils/requestState';
import { withProperties } from '@app/utils/typeHelpers';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import type Media from '@server/entity/Media';
import Link from 'next/link';

interface TitleCardProps {
  id: number;
  image?: string;
  year?: string;
  title: string;
  media?: Media;
}

// A search result: the same poster, title and status pill as a request, with a
// Request button underneath when the movie can still be requested.
const TitleCard = ({ id, image, year, title, media }: TitleCardProps) => {
  const { hasPermission } = useUser();
  const { requestMovie, isRequesting } = useRequestMovie();

  const state = mediaStateWithRequests(media);
  const progress = downloadProgress(state, media?.downloadStatus?.[0]);
  const canRequest =
    canRequestMedia(media) &&
    hasPermission([Permission.REQUEST, Permission.REQUEST_MOVIE], {
      type: 'or',
    });

  return (
    <div data-testid="title-card">
      <Link href={`/movie/${id}`} className="group block focus:outline-none">
        <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-gray-800 ring-1 ring-gray-700 transition duration-300 group-hover:ring-gray-400 group-focus-visible:ring-2 group-focus-visible:ring-indigo-400">
          <CachedImage
            src={
              image
                ? `https://image.tmdb.org/t/p/w300_and_h450_face${image}`
                : '/images/seerr_poster_not_found_logo_top.png'
            }
            alt=""
            fill
            style={{ objectFit: 'cover' }}
            className="transition duration-300 group-hover:scale-105"
          />
          {state && <StatePill state={state} progress={progress} />}
        </div>
        <div
          className="mt-2 truncate text-sm font-semibold text-gray-200"
          data-testid="title-card-title"
        >
          {title}
        </div>
        <div className="text-xs text-gray-400">{year?.slice(0, 4) ?? ' '}</div>
      </Link>
      {canRequest && (
        <Button
          buttonType="primary"
          buttonSize="sm"
          className="mt-2 w-full"
          disabled={isRequesting}
          onClick={() => requestMovie(id, title)}
        >
          <ArrowDownTrayIcon />
          <span>
            {isRequesting ? globalMessages.requesting : globalMessages.request}
          </span>
        </Button>
      )}
    </div>
  );
};

export default withProperties(TitleCard, { Placeholder });
