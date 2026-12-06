import availabilitySync from '@server/lib/availabilitySync';
import downloadTracker from '@server/lib/downloadtracker';
import retryFailedRequests from '@server/lib/retryFailedRequests';
import { radarrScanner } from '@server/lib/scanners/radarr';
import logger from '@server/logger';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Boot jobs wait a moment so they don't compete with startup
const BOOT_DELAY = MINUTE;

const timers: NodeJS.Timeout[] = [];

const every = (
  interval: number,
  name: string,
  run: () => unknown,
  level: 'info' | 'debug' = 'info'
) => {
  timers.push(
    setInterval(() => {
      logger[level](`Starting scheduled job: ${name}`, { label: 'Jobs' });
      Promise.resolve()
        .then(run)
        .catch((e) =>
          logger.error(`Scheduled job failed: ${name}`, {
            label: 'Jobs',
            errorMessage: e instanceof Error ? e.message : String(e),
          })
        );
    }, interval)
  );
};

export const stopJobs = (): void => {
  timers.forEach((timer) => clearTimeout(timer));
  timers.length = 0;
};

export const startJobs = (): void => {
  // Reruns once the admin account is created after boot
  stopJobs();

  // Radarr is the source of movie availability
  every(HOUR, 'Radarr Scan', () => radarrScanner.run());

  // Resends requests that failed, e.g. while Radarr was down
  every(HOUR, 'Retry Failed Requests', () => retryFailedRequests());

  // Checks if available movies still have a file in Radarr
  every(DAY, 'Media Availability Sync', () => availabilitySync.run());

  every(
    MINUTE,
    'Download Sync',
    () => downloadTracker.updateDownloads(),
    'debug'
  );
  every(DAY, 'Download Sync Reset', () =>
    downloadTracker.resetDownloadTracker()
  );

  // Intervals only fire after a full period, and every deploy restarts the
  // server, so the daily sync would otherwise never run. Scan first so the
  // sync sees what Radarr has right now; retry before the sync so it sees the
  // retried requests too.
  timers.push(
    setTimeout(() => {
      logger.info(
        'Starting boot jobs: Radarr Scan, Retry Failed Requests, Media Availability Sync',
        {
          label: 'Jobs',
        }
      );
      Promise.resolve()
        .then(() => radarrScanner.run())
        .then(() => retryFailedRequests())
        .then(() => availabilitySync.run())
        .catch((e) =>
          logger.error('Boot jobs failed', {
            label: 'Jobs',
            errorMessage: e instanceof Error ? e.message : String(e),
          })
        );
    }, BOOT_DELAY)
  );

  logger.info('Scheduled jobs loaded', { label: 'Jobs' });
};
