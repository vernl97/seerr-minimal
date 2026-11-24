import type {
  LetterboxdList,
  LetterboxdProgress,
  ProgressCallback,
} from '@server/api/letterboxd';
import LetterboxdAPI, {
  LetterboxdError,
  mapLimit,
  parseListUrl,
} from '@server/api/letterboxd';
import TheMovieDb from '@server/api/themoviedb';
import { MediaType } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import type {
  LetterboxdImportStarted,
  LetterboxdImportStatus,
  LetterboxdListResponse,
  LetterboxdMovie,
} from '@server/interfaces/api/letterboxdInterfaces';
import logger from '@server/logger';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { In } from 'typeorm';

const letterboxdRoutes = Router();

// TMDB lookups at once; they are cached and shared with the details page
const TMDB_CONCURRENCY = 8;

// Finished imports are kept this long for the client to pick up
const JOB_TTL_MS = 10 * 60 * 1000;

interface ImportJob {
  userId: number;
  // Which list this is, so different links to one list join a single run
  listKey: string;
  input: string;
  status: LetterboxdImportStatus;
  finishedAt?: number;
}

// In memory: an import only lives as long as someone is waiting for it
const jobs = new Map<string, ImportJob>();

// The same for every form of a letterboxd.com list link. A boxd.it link is
// only known once resolved, so it is keyed on itself.
const listKeyFor = (input: string, ref: ReturnType<typeof parseListUrl>) =>
  ref && ref !== 'short'
    ? `${ref.username.toLowerCase()}/${ref.slug.toLowerCase()}`
    : `short:${input}`;

const pruneJobs = () => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.finishedAt && now - job.finishedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
};

// Adds posters, titles and the current request state to a parsed list
const buildResponse = async (
  list: LetterboxdList,
  onProgress: ProgressCallback
): Promise<LetterboxdListResponse> => {
  const seen = new Set<number>();
  const matched = list.films.filter((film) => {
    if (!film.tmdbId || seen.has(film.tmdbId)) {
      return false;
    }
    seen.add(film.tmdbId);
    return true;
  });

  const tmdb = new TheMovieDb();
  let done = 0;
  onProgress({ stage: 'details', done, total: matched.length });
  const results = await mapLimit(
    matched,
    TMDB_CONCURRENCY,
    async (film): Promise<LetterboxdMovie> => {
      const tmdbId = film.tmdbId as number;
      const movie = await tmdb
        .getMovie({ movieId: tmdbId })
        .catch(() => undefined);
      const year = Number(movie?.release_date?.slice(0, 4));
      onProgress({ stage: 'details', done: ++done, total: matched.length });

      return {
        tmdbId,
        title: movie?.title ?? film.title,
        year: year || film.year,
        posterPath: movie?.poster_path,
      };
    }
  );

  // Chunked to stay below SQLite's limit on bound parameters
  const media: Media[] = [];
  for (let i = 0; i < results.length; i += 500) {
    media.push(
      ...(await getRepository(Media).find({
        where: {
          tmdbId: In(results.slice(i, i + 500).map((r) => r.tmdbId)),
          mediaType: MediaType.MOVIE,
        },
        relations: { requests: true },
      }))
    );
  }
  const mediaByTmdbId = new Map(media.map((m) => [m.tmdbId, m]));

  for (const result of results) {
    const info = mediaByTmdbId.get(result.tmdbId);
    if (info) {
      result.mediaInfo = {
        status: info.status,
        requests: (info.requests ?? []).map((r) => ({ status: r.status })),
      };
    }
  }

  return {
    title: list.title,
    url: list.url,
    results,
    unmatched: list.films
      .filter((film) => !film.tmdbId)
      .map(({ slug, title, year }) => ({ slug, title, year })),
  };
};

const runImport = async (job: ImportJob) => {
  const onProgress = (progress: LetterboxdProgress) => {
    if (job.status.state === 'running') {
      job.status = { state: 'running', progress };
    }
  };

  try {
    const letterboxd = new LetterboxdAPI();
    const ref = await letterboxd.resolveListUrl(job.input);
    const list = await letterboxd.getList(ref, onProgress);
    job.status = {
      state: 'done',
      result: await buildResponse(list, onProgress),
    };
  } catch (e) {
    if (!(e instanceof LetterboxdError)) {
      logger.error('Failed to import Letterboxd list', {
        label: 'Letterboxd',
        errorMessage: e.message,
      });
    }
    job.status = {
      state: 'failed',
      message:
        e instanceof LetterboxdError
          ? e.message
          : 'Could not read the list from Letterboxd. Try again later.',
    };
  } finally {
    job.finishedAt = Date.now();
  }
};

// Starts reading a Letterboxd list. Nothing is requested here: the client
// sends the movies the user picks to POST /request one by one.
letterboxdRoutes.post<never, LetterboxdImportStarted, { url: string }>(
  '/list',
  validateBody({ url: 'string' }),
  (req, res, next) => {
    const userId = req.user?.id as number;
    const input = req.body.url.trim();
    const ref = parseListUrl(input);

    if (ref === null) {
      return next({
        status: 400,
        message: 'That is not a link to a Letterboxd list.',
      });
    }

    pruneJobs();
    const listKey = listKeyFor(input, ref);

    // Loading the same list again while it is still running joins that run;
    // one user reads one list at a time
    for (const [id, job] of jobs) {
      if (job.userId !== userId || job.status.state !== 'running') {
        continue;
      }
      if (job.listKey === listKey) {
        return res.status(202).json({ id });
      }
      return next({
        status: 409,
        message: 'Another list is still loading. Try again once it is done.',
      });
    }

    const id = randomUUID();
    const job: ImportJob = {
      userId,
      listKey,
      input,
      status: {
        state: 'running',
        progress: { stage: 'pages', done: 0, total: 0 },
      },
    };
    jobs.set(id, job);
    void runImport(job);

    return res.status(202).json({ id });
  }
);

letterboxdRoutes.get<{ id: string }, LetterboxdImportStatus>(
  '/list/:id',
  (req, res, next) => {
    pruneJobs();
    const job = jobs.get(req.params.id);
    if (!job || job.userId !== req.user?.id) {
      return next({ status: 404, message: 'Import not found.' });
    }
    return res.status(200).json(job.status);
  }
);

export default letterboxdRoutes;
