import Button from '@app/components/Common/Button';
import useRequestMovie from '@app/hooks/useRequestMovie';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type Media from '@server/entity/Media';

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

  // Mirrors the server, which refuses a request while another isn't completed
  const canRequest =
    (!media ||
      ((media.status === MediaStatus.UNKNOWN ||
        media.status === MediaStatus.DELETED) &&
        !(media.requests ?? []).some(
          (request) => request.status !== MediaRequestStatus.COMPLETED
        ))) &&
    hasPermission([Permission.REQUEST, Permission.REQUEST_MOVIE], {
      type: 'or',
    });

  if (!canRequest) {
    return null;
  }

  return (
    <Button
      buttonType="primary"
      className="ml-2"
      disabled={isRequesting}
      onClick={async () => {
        if (await requestMovie(tmdbId, title)) {
          onUpdate();
        }
      }}
    >
      <ArrowDownTrayIcon />
      <span>
        {isRequesting ? globalMessages.requesting : globalMessages.request}
      </span>
    </Button>
  );
};

export default RequestButton;
