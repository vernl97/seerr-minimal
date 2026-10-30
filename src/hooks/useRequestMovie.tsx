import useToasts from '@app/hooks/useToasts';
import { formatMessage } from '@app/utils/formatMessage';
import type { MediaRequest } from '@server/entity/MediaRequest';
import axios from 'axios';
import { useCallback, useState } from 'react';
import { mutate } from 'swr';

const messages = {
  requestSuccess: '<strong>{title}</strong> requested',
  requesterror: 'Something went wrong while submitting the request.',
};

// Sends a movie request straight to the server (and from there to Radarr),
// without a confirm step, and refreshes every cached request list.
const useRequestMovie = () => {
  const { addToast } = useToasts();
  const [isRequesting, setIsRequesting] = useState(false);

  const requestMovie = useCallback(
    async (tmdbId: number, title?: string): Promise<boolean> => {
      setIsRequesting(true);
      try {
        await axios.post<MediaRequest>('/api/v1/request', {
          mediaId: tmdbId,
          mediaType: 'movie',
        });
        // Search results are infinite lists (keys prefixed with $inf$) that
        // carry each movie's request status
        mutate(
          (key) =>
            typeof key === 'string' &&
            (key.startsWith('/api/v1/request') ||
              key.startsWith('/api/v1/search') ||
              key.startsWith('$inf$/api/v1/search'))
        );
        mutate(`/api/v1/movie/${tmdbId}`);
        addToast(
          <span>
            {formatMessage(messages.requestSuccess, {
              title,
              strong: (msg: React.ReactNode) => <strong>{msg}</strong>,
            })}
          </span>,
          { appearance: 'success', autoDismiss: true }
        );
        return true;
      } catch {
        addToast(messages.requesterror, {
          appearance: 'error',
          autoDismiss: true,
        });
        return false;
      } finally {
        setIsRequesting(false);
      }
    },
    [addToast]
  );

  return { requestMovie, isRequesting };
};

export default useRequestMovie;
