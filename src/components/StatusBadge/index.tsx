import Spinner from '@app/assets/spinner.svg';
import Badge from '@app/components/Common/Badge';
import Tooltip from '@app/components/Common/Tooltip';
import DownloadBlock from '@app/components/DownloadBlock';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import { formatMessage } from '@app/utils/formatMessage';
import type { RequestState } from '@app/utils/requestState';
import { mediaState, requestStateMessages } from '@app/utils/requestState';
import type { MediaStatus } from '@server/constants/media';
import type { DownloadingItem } from '@server/lib/downloadtracker';

const messages = {
  openinarr: 'Open in {arr}',
  managemedia: 'Manage {mediaType}',
};

const badgeType: Record<RequestState, 'success' | 'primary' | 'danger'> = {
  available: 'success',
  onTheWay: 'primary',
  problem: 'danger',
};

interface StatusBadgeProps {
  status?: MediaStatus;
  // Overrides the state derived from `status`, e.g. for a failed request
  state?: RequestState;
  downloadItem?: DownloadingItem[];
  inProgress?: boolean;
  serviceUrl?: string;
  tmdbId?: number;
  title?: string | string[];
}

const StatusBadge = ({
  status,
  state = mediaState(status),
  downloadItem = [],
  inProgress = false,
  serviceUrl,
  tmdbId,
  title,
}: StatusBadgeProps) => {
  const { hasPermission } = useUser();

  if (!state) {
    return null;
  }

  let mediaLink: string | undefined;
  let mediaLinkDescription: string | undefined;

  if (hasPermission(Permission.MANAGE_REQUESTS)) {
    if (tmdbId) {
      mediaLink = `/movie/${tmdbId}?manage=1`;
      mediaLinkDescription = formatMessage(messages.managemedia, {
        mediaType: globalMessages.movie,
      });
    } else if (hasPermission(Permission.ADMIN) && serviceUrl) {
      mediaLink = serviceUrl;
      mediaLinkDescription = formatMessage(messages.openinarr, {
        arr: 'Radarr',
      });
    }
  }

  const download = downloadItem[0];
  const progress =
    inProgress && download?.size
      ? Math.round(((download.size - download.sizeLeft) / download.size) * 100)
      : 0;

  const tooltipContent = (
    <ul>
      {downloadItem.map((item, index) => (
        <li
          key={`dl-status-${item.externalId}-${index}`}
          className="border-b border-gray-700 last:border-b-0"
        >
          <DownloadBlock
            downloadItem={item}
            title={Array.isArray(title) ? title[index] : title}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <Tooltip
      content={inProgress ? tooltipContent : mediaLinkDescription}
      className={`${
        inProgress && 'hidden max-h-96 w-96 overflow-y-auto sm:block'
      }`}
      tooltipConfig={{
        ...(inProgress && { interactive: true, delayHide: 100 }),
      }}
    >
      <Badge
        badgeType={badgeType[state]}
        href={mediaLink}
        className="relative overflow-hidden"
      >
        {inProgress && (
          <div
            className="absolute left-0 top-0 z-10 h-full bg-gray-900/20 transition-all duration-200 ease-in-out"
            style={{ width: `${progress}%` }}
          />
        )}
        <div className="relative z-20 flex items-center">
          <span>{requestStateMessages[state]}</span>
          {inProgress && (
            <>
              <span className="ml-1">{progress}%</span>
              <Spinner className="ml-1 h-3 w-3" />
            </>
          )}
        </div>
      </Badge>
    </Tooltip>
  );
};

export default StatusBadge;
