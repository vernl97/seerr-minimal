import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type { MediaRequest } from '@server/entity/MediaRequest';
import type { NonFunctionProperties } from '@server/interfaces/api/common';

// The three states a user ever sees, in the server starter's colour language:
// blue when it's there, ginger while it's on its way, pink when something
// went wrong.
export type RequestState = 'available' | 'onTheWay' | 'problem';

export const requestStateMessages = {
  available: 'Available',
  onTheWay: 'On the way',
  problem: 'Failed',
};

export const requestStateClass: Record<RequestState, string> = {
  available: 'bg-indigo-400 text-gray-900',
  onTheWay: 'bg-orange-400 text-gray-900',
  problem: 'bg-purple-400 text-gray-900',
};

export const requestState = (
  request: NonFunctionProperties<MediaRequest>
): RequestState => {
  const mediaStatus = request.media.status;

  if (
    request.status === MediaRequestStatus.FAILED ||
    mediaStatus === MediaStatus.DELETED
  ) {
    return 'problem';
  }
  if (mediaStatus === MediaStatus.AVAILABLE) {
    return 'available';
  }
  return 'onTheWay';
};

// A movie whose every request failed stays PROCESSING on the media itself, so
// look at the requests too, like the request list does.
export const mediaStateWithRequests = (
  media?: {
    status: MediaStatus;
    requests?: { status: MediaRequestStatus }[];
  } | null
): RequestState | undefined => {
  if (
    media?.status === MediaStatus.PROCESSING &&
    media.requests &&
    media.requests.length > 0 &&
    media.requests.every((r) => r.status === MediaRequestStatus.FAILED)
  ) {
    return 'problem';
  }
  return mediaState(media?.status);
};

// State of a movie without looking at a specific request. A movie Radarr lost
// (DELETED) can simply be requested again, so it has no state here.
export const mediaState = (
  status: MediaStatus | undefined
): RequestState | undefined => {
  switch (status) {
    case MediaStatus.AVAILABLE:
      return 'available';
    case MediaStatus.PROCESSING:
      return 'onTheWay';
    default:
      return undefined;
  }
};

// A movie can be requested unless Radarr has it or a request is still open.
// Failed requests don't block, the user simply tries again.
export const canRequestMedia = (
  media?: {
    status: MediaStatus;
    requests?: { status: MediaRequestStatus }[];
  } | null
): boolean =>
  !media ||
  (media.status !== MediaStatus.AVAILABLE &&
    !(media.requests ?? []).some(
      (request) =>
        request.status !== MediaRequestStatus.COMPLETED &&
        request.status !== MediaRequestStatus.FAILED
    ));

// Percentage of the first download, while the movie is on its way
export const downloadProgress = (
  state: RequestState | undefined,
  download?: { size: number; sizeLeft: number }
): number | undefined =>
  state === 'onTheWay' && download?.size
    ? Math.round(((download.size - download.sizeLeft) / download.size) * 100)
    : undefined;
