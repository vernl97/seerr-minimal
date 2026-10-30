import Button from '@app/components/Common/Button';
import ConfirmButton from '@app/components/Common/ConfirmButton';
import SlideOver from '@app/components/Common/SlideOver';
import Tooltip from '@app/components/Common/Tooltip';
import DownloadBlock from '@app/components/DownloadBlock';
import RequestBlock from '@app/components/RequestBlock';
import useSettings from '@app/hooks/useSettings';
import useToasts from '@app/hooks/useToasts';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import defineMessages from '@app/utils/defineMessages';
import { ServerIcon } from '@heroicons/react/24/outline';
import {
  CheckCircleIcon,
  DocumentMinusIcon,
  TrashIcon,
} from '@heroicons/react/24/solid';
import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type { DownloadingItem } from '@server/lib/downloadtracker';
import type { RadarrSettings } from '@server/lib/settings';
import type { MovieDetails } from '@server/models/Movie';
import axios from 'axios';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

// Radarr can report one download under several queue entries
const filterDuplicateDownloads = (
  items: DownloadingItem[] = []
): DownloadingItem[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.downloadId)) return false;
    seen.add(item.downloadId);
    return true;
  });
};

const messages = defineMessages('components.ManageSlideOver', {
  manageModalTitle: 'Manage {mediaType}',
  manageModalRequests: 'Requests',
  manageModalMedia: 'Media',
  manageModalMedia4k: '4K Media',
  manageModalAdvanced: 'Advanced',
  manageModalClearMedia: 'Clear Data',
  manageModalClearMediaWarning:
    '* This will irreversibly remove all data for this movie, including any requests. If Radarr still has the movie, its status will be recreated during the next Radarr scan.',
  manageModalRemoveMediaWarning:
    '* This will irreversibly remove this movie from Radarr, including all files.',
  openarr: 'Open in Radarr',
  removearr: 'Remove from Radarr',
  openarr4k: 'Open in 4K Radarr',
  removearr4k: 'Remove from 4K Radarr',
  clearmediadataerror: 'Something went wrong while clearing the media data.',
  removemediaerror: 'Something went wrong while removing the media.',
  downloadstatus: 'Downloads',
  markavailable: 'Mark as Available',
  mark4kavailable: 'Mark as Available in 4K',
});

interface ManageSlideOverProps {
  show?: boolean;
  onClose: () => void;
  revalidate: () => void;
  data: MovieDetails;
}

const ManageSlideOver = ({
  show,
  onClose,
  data,
  revalidate,
}: ManageSlideOverProps) => {
  const { hasPermission } = useUser();
  const intl = useIntl();
  const { addToast } = useToasts();
  const settings = useSettings();
  const { data: radarrData } = useSWR<RadarrSettings[]>(
    hasPermission(Permission.ADMIN) ? '/api/v1/settings/radarr' : null
  );

  const deleteMedia = async () => {
    if (data.mediaInfo) {
      try {
        await axios.delete(`/api/v1/media/${data.mediaInfo.id}`);
        revalidate();
        onClose();
      } catch {
        addToast(intl.formatMessage(messages.clearmediadataerror), {
          appearance: 'error',
          autoDismiss: true,
        });
      }
    }
  };

  const deleteMediaFile = async (is4k = false) => {
    if (data.mediaInfo) {
      try {
        await axios.delete(
          `/api/v1/media/${data.mediaInfo.id}/file?is4k=${is4k}`
        );
      } catch (e) {
        if (!axios.isAxiosError(e) || e.response?.status !== 404) {
          addToast(intl.formatMessage(messages.removemediaerror), {
            appearance: 'error',
            autoDismiss: true,
          });
          revalidate();
          return;
        }
      }
      revalidate();
      onClose();
    }
  };

  const isDefaultService = (is4k: boolean) =>
    radarrData?.some(
      (radarr) =>
        radarr.isDefault &&
        radarr.is4k === is4k &&
        radarr.id ===
          (is4k ? data.mediaInfo?.serviceId4k : data.mediaInfo?.serviceId)
    ) ?? false;

  const markAvailable = async (is4k = false) => {
    if (data.mediaInfo) {
      await axios.post(`/api/v1/media/${data.mediaInfo?.id}/available`, {
        is4k,
      });
      revalidate();
    }
  };

  const requests =
    data.mediaInfo?.requests?.filter(
      (request) => request.status !== MediaRequestStatus.DECLINED
    ) ?? [];

  const radarrActions = (is4k: boolean) => {
    const serviceUrl = is4k
      ? data.mediaInfo?.serviceUrl4k
      : data.mediaInfo?.serviceUrl;

    if (!serviceUrl) {
      return null;
    }

    return (
      <div>
        <h3 className="mb-2 text-xl font-bold">
          {intl.formatMessage(
            is4k ? messages.manageModalMedia4k : messages.manageModalMedia
          )}
        </h3>
        <div className="space-y-2">
          <a
            href={serviceUrl}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            <Button buttonType="ghost" className="w-full">
              <ServerIcon />
              <span>
                {intl.formatMessage(
                  is4k ? messages.openarr4k : messages.openarr
                )}
              </span>
            </Button>
          </a>
          {isDefaultService(is4k) && (
            <div>
              <ConfirmButton
                onClick={() => deleteMediaFile(is4k)}
                confirmText={intl.formatMessage(globalMessages.areyousure)}
                className="w-full"
              >
                <TrashIcon />
                <span>
                  {intl.formatMessage(
                    is4k ? messages.removearr4k : messages.removearr
                  )}
                </span>
              </ConfirmButton>
              <div className="mt-1 text-xs text-gray-400">
                {intl.formatMessage(messages.manageModalRemoveMediaWarning)}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <SlideOver
      show={show}
      title={intl.formatMessage(messages.manageModalTitle, {
        mediaType: intl.formatMessage(globalMessages.movie),
      })}
      onClose={() => onClose()}
      subText={data.title}
    >
      <div className="space-y-6">
        {((data?.mediaInfo?.downloadStatus ?? []).length > 0 ||
          (data?.mediaInfo?.downloadStatus4k ?? []).length > 0) && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {intl.formatMessage(messages.downloadstatus)}
            </h3>
            <div className="overflow-hidden rounded-md border border-gray-700 shadow">
              <ul>
                {filterDuplicateDownloads(data.mediaInfo?.downloadStatus).map(
                  (status, index) => (
                    <Tooltip
                      key={`dl-status-${status.externalId}-${index}`}
                      content={status.title}
                    >
                      <li className="border-b border-gray-700 last:border-b-0">
                        <DownloadBlock downloadItem={status} />
                      </li>
                    </Tooltip>
                  )
                )}
                {filterDuplicateDownloads(data.mediaInfo?.downloadStatus4k).map(
                  (status, index) => (
                    <Tooltip
                      key={`dl-status-4k-${status.externalId}-${index}`}
                      content={status.title}
                    >
                      <li className="border-b border-gray-700 last:border-b-0">
                        <DownloadBlock downloadItem={status} is4k />
                      </li>
                    </Tooltip>
                  )
                )}
              </ul>
            </div>
          </div>
        )}
        {requests.length > 0 && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {intl.formatMessage(messages.manageModalRequests)}
            </h3>
            <div className="overflow-hidden rounded-md border border-gray-700 shadow">
              <ul>
                {requests.map((request) => (
                  <li
                    key={`manage-request-${request.id}`}
                    className="border-b border-gray-700 last:border-b-0"
                  >
                    <RequestBlock
                      request={request}
                      onUpdate={() => revalidate()}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {hasPermission(Permission.ADMIN) && radarrActions(false)}
        {hasPermission(Permission.ADMIN) && radarrActions(true)}
        {hasPermission(Permission.ADMIN) && data?.mediaInfo && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {intl.formatMessage(messages.manageModalAdvanced)}
            </h3>
            <div className="space-y-2">
              {data.mediaInfo.status !== MediaStatus.AVAILABLE && (
                <Button
                  onClick={() => markAvailable()}
                  className="w-full"
                  buttonType="success"
                >
                  <CheckCircleIcon />
                  <span>{intl.formatMessage(messages.markavailable)}</span>
                </Button>
              )}
              {data.mediaInfo.status4k !== MediaStatus.AVAILABLE &&
                settings.currentSettings.movie4kEnabled && (
                  <Button
                    onClick={() => markAvailable(true)}
                    className="w-full"
                    buttonType="success"
                  >
                    <CheckCircleIcon />
                    <span>{intl.formatMessage(messages.mark4kavailable)}</span>
                  </Button>
                )}
              <div>
                <ConfirmButton
                  onClick={() => deleteMedia()}
                  confirmText={intl.formatMessage(globalMessages.areyousure)}
                  className="w-full"
                >
                  <DocumentMinusIcon />
                  <span>
                    {intl.formatMessage(messages.manageModalClearMedia)}
                  </span>
                </ConfirmButton>
                <div className="mt-2 text-xs text-gray-400">
                  {intl.formatMessage(messages.manageModalClearMediaWarning)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </SlideOver>
  );
};

export default ManageSlideOver;
