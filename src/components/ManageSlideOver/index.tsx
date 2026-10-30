import Button from '@app/components/Common/Button';
import ConfirmButton from '@app/components/Common/ConfirmButton';
import SlideOver from '@app/components/Common/SlideOver';
import Tooltip from '@app/components/Common/Tooltip';
import DownloadBlock from '@app/components/DownloadBlock';
import RequestBlock from '@app/components/RequestBlock';
import useToasts from '@app/hooks/useToasts';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import { formatMessage } from '@app/utils/formatMessage';
import { ServerIcon } from '@heroicons/react/24/outline';
import {
  CheckCircleIcon,
  DocumentMinusIcon,
  TrashIcon,
} from '@heroicons/react/24/solid';
import { MediaStatus } from '@server/constants/media';
import type { DownloadingItem } from '@server/lib/downloadtracker';
import type { MovieDetails } from '@server/models/Movie';
import axios from 'axios';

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

const messages = {
  manageModalTitle: 'Manage {mediaType}',
  manageModalRequests: 'Requests',
  manageModalMedia: 'Media',
  manageModalAdvanced: 'Advanced',
  manageModalClearMedia: 'Clear Data',
  manageModalClearMediaWarning:
    '* This will irreversibly remove all data for this movie, including any requests. If Radarr still has the movie, its status will be recreated during the next Radarr scan.',
  manageModalRemoveMediaWarning:
    '* This will irreversibly remove this movie from Radarr, including all files.',
  openarr: 'Open in Radarr',
  removearr: 'Remove from Radarr',
  clearmediadataerror: 'Something went wrong while clearing the media data.',
  removemediaerror: 'Something went wrong while removing the media.',
  downloadstatus: 'Downloads',
  markavailable: 'Mark as Available',
};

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
  const { addToast } = useToasts();

  const deleteMedia = async () => {
    if (data.mediaInfo) {
      try {
        await axios.delete(`/api/v1/media/${data.mediaInfo.id}`);
        revalidate();
        onClose();
      } catch {
        addToast(messages.clearmediadataerror, {
          appearance: 'error',
          autoDismiss: true,
        });
      }
    }
  };

  const deleteMediaFile = async () => {
    if (data.mediaInfo) {
      try {
        await axios.delete(`/api/v1/media/${data.mediaInfo.id}/file`);
      } catch (e) {
        if (!axios.isAxiosError(e) || e.response?.status !== 404) {
          addToast(messages.removemediaerror, {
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

  // serviceUrl is only set while Radarr is configured.
  const canRemoveFile = hasPermission(Permission.ADMIN);

  const markAvailable = async () => {
    if (data.mediaInfo) {
      await axios.post(`/api/v1/media/${data.mediaInfo?.id}/available`);
      revalidate();
    }
  };

  const requests = data.mediaInfo?.requests ?? [];

  const radarrActions = () => {
    const serviceUrl = data.mediaInfo?.serviceUrl;

    if (!serviceUrl) {
      return null;
    }

    return (
      <div>
        <h3 className="mb-2 text-xl font-bold">{messages.manageModalMedia}</h3>
        <div className="space-y-2">
          <a
            href={serviceUrl}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            <Button buttonType="ghost" className="w-full">
              <ServerIcon />
              <span>{messages.openarr}</span>
            </Button>
          </a>
          {canRemoveFile && (
            <div>
              <ConfirmButton
                onClick={() => deleteMediaFile()}
                confirmText={globalMessages.areyousure}
                className="w-full"
              >
                <TrashIcon />
                <span>{messages.removearr}</span>
              </ConfirmButton>
              <div className="mt-1 text-xs text-gray-400">
                {messages.manageModalRemoveMediaWarning}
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
      title={formatMessage(messages.manageModalTitle, {
        mediaType: globalMessages.movie,
      })}
      onClose={() => onClose()}
      subText={data.title}
    >
      <div className="space-y-6">
        {(data?.mediaInfo?.downloadStatus ?? []).length > 0 && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {messages.downloadstatus}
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
              </ul>
            </div>
          </div>
        )}
        {requests.length > 0 && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {messages.manageModalRequests}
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
        {hasPermission(Permission.ADMIN) && radarrActions()}
        {hasPermission(Permission.ADMIN) && data?.mediaInfo && (
          <div>
            <h3 className="mb-2 text-xl font-bold">
              {messages.manageModalAdvanced}
            </h3>
            <div className="space-y-2">
              {data.mediaInfo.status !== MediaStatus.AVAILABLE && (
                <Button
                  onClick={() => markAvailable()}
                  className="w-full"
                  buttonType="success"
                >
                  <CheckCircleIcon />
                  <span>{messages.markavailable}</span>
                </Button>
              )}
              <div>
                <ConfirmButton
                  onClick={() => deleteMedia()}
                  confirmText={globalMessages.areyousure}
                  className="w-full"
                >
                  <DocumentMinusIcon />
                  <span>{messages.manageModalClearMedia}</span>
                </ConfirmButton>
                <div className="mt-2 text-xs text-gray-400">
                  {messages.manageModalClearMediaWarning}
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
