import { MediaStatus } from '@server/constants/media';
import type Media from '@server/entity/Media';
import type { DownloadingItem } from '@server/lib/downloadtracker';

export const refreshIntervalHelper = (
  downloadItem: {
    downloadStatus: DownloadingItem[] | undefined;
  },
  timer: number
) => {
  if ((downloadItem.downloadStatus ?? []).length > 0) {
    return timer;
  } else {
    return 0;
  }
};

export const mediaRefreshInterval = (
  media: Media | undefined,
  sawDownload: { current: boolean },
  timer: number
) => {
  if (refreshIntervalHelper({ downloadStatus: media?.downloadStatus }, timer)) {
    sawDownload.current = true;
    return timer;
  }

  // The queue empties before the media turns available
  return sawDownload.current && media?.status === MediaStatus.PROCESSING
    ? timer
    : 0;
};
