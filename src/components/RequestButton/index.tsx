import Button from '@app/components/Common/Button';
import useRequestMovie from '@app/hooks/useRequestMovie';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import { canRequestMedia } from '@app/utils/requestState';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { MediaRequestStatus } from '@server/constants/media';
import type Media from '@server/entity/Media';

const messages = {
  tryagain: 'Try again',
};

interface RequestButtonProps {
  onUpdate: () => void;
  tmdbId: number;
  title?: string;
  media?: Media;
}

const RequestButton = ({
  tmdbId,
  title,
  onUpdate,
  media,
}: RequestButtonProps) => {
  const { hasPermission } = useUser();
  const { requestMovie, isRequesting } = useRequestMovie();

  // Mirrors the server, which refuses a request while another is still open
  const canRequest =
    canRequestMedia(media) &&
    hasPermission([Permission.REQUEST, Permission.REQUEST_MOVIE], {
      type: 'or',
    });
  const isRetry =
    (media?.requests ?? []).length > 0 &&
    (media?.requests ?? []).every(
      (request) => request.status === MediaRequestStatus.FAILED
    );

  if (!canRequest) {
    return null;
  }

  return (
    <Button
      buttonType="primary"
      disabled={isRequesting}
      onClick={async () => {
        if (await requestMovie(tmdbId, title)) {
          onUpdate();
        }
      }}
    >
      <ArrowDownTrayIcon />
      <span>
        {isRequesting
          ? globalMessages.requesting
          : isRetry
            ? messages.tryagain
            : globalMessages.request}
      </span>
    </Button>
  );
};

export default RequestButton;
