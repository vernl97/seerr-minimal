import availabilitySync from '@server/lib/availabilitySync';
import downloadTracker from '@server/lib/downloadtracker';
import refreshToken from '@server/lib/refreshToken';
import { radarrScanner } from '@server/lib/scanners/radarr';
import logger from '@server/logger';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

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

export const startJobs = (): void => {
  // Reruns once the admin account is created after boot
  timers.forEach((timer) => clearInterval(timer));
  timers.length = 0;

  // Keeps stored Plex tokens valid for Plex sign-in and user import
  every(DAY, 'Plex Refresh Token', () => refreshToken.run());

  // Radarr is the source of movie availability
  every(HOUR, 'Radarr Scan', () => radarrScanner.run());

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

  logger.info('Scheduled jobs loaded', { label: 'Jobs' });
};
