import type { RadarrMovie } from '@server/api/servarr/radarr';
import RadarrAPI from '@server/api/servarr/radarr';
import { MediaStatus, MediaType } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import type {
  RunnableScanner,
  StatusBase,
} from '@server/lib/scanners/baseScanner';
import BaseScanner from '@server/lib/scanners/baseScanner';
import { getSettings } from '@server/lib/settings';

class RadarrScanner
  extends BaseScanner<RadarrMovie>
  implements RunnableScanner<StatusBase>
{
  protected removeRequestsOnStatusReset = true;
  private radarrApi: RadarrAPI;
  private scannedTmdbIds: Set<number> = new Set();
  // Distinct from the scanned set, which also includes unmonitored titles.
  private processingTmdbIds: Set<number> = new Set();
  // Orphan cleanup and resets only run after a full, non-empty scan.
  private didScan = false;

  constructor() {
    super('Radarr Scan', { bundleSize: 50 });
  }

  public status(): StatusBase {
    return {
      running: this.running,
      progress: this.progress,
      total: this.items.length,
    };
  }

  public async run(): Promise<void> {
    const server = getSettings().radarr;
    const sessionId = this.startRun();
    this.scannedTmdbIds.clear();
    this.processingTmdbIds.clear();
    this.didScan = false;

    try {
      if (!server?.syncEnabled) {
        this.log('Radarr is not configured or sync is disabled. Skipping.');
        return;
      }

      this.radarrApi = new RadarrAPI({
        apiKey: server.apiKey,
        url: RadarrAPI.buildUrl(server, '/api/v3'),
      });

      this.items = await this.radarrApi.getMovies();

      if (this.items.length === 0) {
        this.log(
          'Radarr returned no movies. Orphan cleanup will be skipped.',
          'warn'
        );
      }

      await this.loop(this.processRadarrMovie.bind(this), { sessionId });
      this.didScan = this.items.length > 0;

      await this.resolveStatusResets(
        (media) => this.didScan && !this.processingTmdbIds.has(media.tmdbId)
      );

      await this.cleanupOrphanedMovies();
      this.log('Radarr scan complete', 'info');
    } catch (e) {
      this.log('Scan interrupted', 'error', { errorMessage: e.message });
    } finally {
      this.endRun(sessionId);
    }
  }

  private async processRadarrMovie(radarrMovie: RadarrMovie): Promise<void> {
    this.scannedTmdbIds.add(radarrMovie.tmdbId);

    const processing = !radarrMovie.hasFile && radarrMovie.monitored;
    if (processing) {
      this.processingTmdbIds.add(radarrMovie.tmdbId);
    }

    try {
      await this.processMovie(radarrMovie.tmdbId, {
        externalServiceId: radarrMovie.id,
        externalServiceSlug: radarrMovie.titleSlug,
        title: radarrMovie.title,
        processing,
        hasFile: radarrMovie.hasFile,
      });
    } catch (e) {
      this.log('Failed to process Radarr media', 'error', {
        errorMessage: e.message,
        title: radarrMovie.title,
      });
    }
  }

  // Catches movies added to Radarr after the scan fetched its list.
  private async existsInRadarr(tmdbId: number): Promise<boolean> {
    try {
      const movies = await this.radarrApi.getLibraryMoviesByTmdbId(tmdbId);

      return movies.some((movie) => movie.tmdbId === tmdbId);
    } catch (e) {
      this.log(
        `Could not confirm movie ${tmdbId} against Radarr. Skipping cleanup for it.`,
        'warn',
        { errorMessage: e.message }
      );
      return true;
    }
  }

  private async cleanupOrphanedMovies(): Promise<void> {
    const mediaRepository = getRepository(Media);

    if (this.didScan) {
      const processingMovies = await mediaRepository.find({
        where: { mediaType: MediaType.MOVIE, status: MediaStatus.PROCESSING },
        relations: { requests: true },
      });

      for (const media of processingMovies) {
        if (
          !this.scannedTmdbIds.has(media.tmdbId) &&
          !this.hasFailedRequest(media)
        ) {
          if (await this.existsInRadarr(media.tmdbId)) {
            continue;
          }

          media.status = MediaStatus.UNKNOWN;
          await mediaRepository.save(media);
          await this.removeOrphanedRequests(media);
          this.log(
            `Movie ${media.tmdbId} not found in Radarr. Status reset to UNKNOWN.`,
            'info'
          );
        }
      }
    } else {
      this.log(
        'Skipping orphaned movie cleanup: Radarr was not fully scanned.',
        'info'
      );
    }
  }
}

export const radarrScanner = new RadarrScanner();
