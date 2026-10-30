import RadarrAPI from '@server/api/servarr/radarr';
import { MediaType } from '@server/constants/media';
import { getSettings } from '@server/lib/settings';
import logger from '@server/logger';

export interface DownloadingItem {
  mediaType: MediaType;
  externalId: number;
  size: number;
  sizeLeft: number;
  status: string;
  timeLeft: string;
  estimatedCompletionTime: Date;
  title: string;
  downloadId: string;
}

class DownloadTracker {
  private queue: DownloadingItem[] = [];

  public getMovieProgress(externalServiceId: number): DownloadingItem[] {
    return this.queue.filter((item) => item.externalId === externalServiceId);
  }

  public async resetDownloadTracker() {
    this.queue = [];
  }

  public async updateDownloads() {
    const server = getSettings().radarr;

    if (!server?.syncEnabled) {
      return;
    }

    const radarr = new RadarrAPI({
      apiKey: server.apiKey,
      url: RadarrAPI.buildUrl(server, '/api/v3'),
    });

    try {
      await radarr.refreshMonitoredDownloads();
      const queueItems = await radarr.getQueue();

      this.queue = queueItems.map((item) => ({
        externalId: item.movieId,
        estimatedCompletionTime: new Date(item.estimatedCompletionTime),
        mediaType: MediaType.MOVIE,
        size: item.size,
        sizeLeft: item.sizeleft,
        status: item.status,
        timeLeft: item.timeleft,
        title: item.title,
        downloadId: item.downloadId,
      }));

      if (queueItems.length > 0) {
        logger.debug(`Found ${queueItems.length} item(s) in progress`, {
          label: 'Download Tracker',
        });
      }
    } catch {
      logger.error('Unable to get queue from Radarr', {
        label: 'Download Tracker',
      });
    }
  }
}

const downloadTracker = new DownloadTracker();

export default downloadTracker;
