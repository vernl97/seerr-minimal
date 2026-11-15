import LetterboxdAPI, { LetterboxdError } from '@server/api/letterboxd';
import TheMovieDb from '@server/api/themoviedb';
import { MediaType } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import type {
  LetterboxdListResponse,
  LetterboxdMovie,
} from '@server/interfaces/api/letterboxdInterfaces';
import logger from '@server/logger';
import { validateBody } from '@server/utils/validateBody';
import { Router } from 'express';
import { In } from 'typeorm';

const letterboxdRoutes = Router();

// TMDB lookups at once; they are cached and shared with the details page
const TMDB_CONCURRENCY = 8;

// Reads a Letterboxd list and returns its movies with their current state.
// Nothing is requested here: the client sends the movies the user picks to
// POST /request one by one.
letterboxdRoutes.post<never, LetterboxdListResponse, { url: string }>(
  '/list',
  validateBody({ url: 'string' }),
  async (req, res, next) => {
    try {
      const letterboxd = new LetterboxdAPI();
      const ref = await letterboxd.resolveListUrl(req.body.url);
      const list = await letterboxd.getList(ref);

      const seen = new Set<number>();
      const matched = list.films.filter((film) => {
        if (!film.tmdbId || seen.has(film.tmdbId)) {
          return false;
        }
        seen.add(film.tmdbId);
        return true;
      });

      const tmdb = new TheMovieDb();
      const results: LetterboxdMovie[] = new Array(matched.length);
      let next = 0;
      const worker = async () => {
        while (next < matched.length) {
          const index = next++;
          const film = matched[index];
          const tmdbId = film.tmdbId as number;
          const movie = await tmdb
            .getMovie({ movieId: tmdbId })
            .catch(() => undefined);
          const year = Number(movie?.release_date?.slice(0, 4));

          results[index] = {
            tmdbId,
            title: movie?.title ?? film.title,
            year: year || film.year,
            posterPath: movie?.poster_path,
          };
        }
      };
      await Promise.all(
        Array.from(
          { length: Math.min(TMDB_CONCURRENCY, matched.length) },
          worker
        )
      );

      const media = results.length
        ? await getRepository(Media).find({
            where: {
              tmdbId: In(results.map((r) => r.tmdbId)),
              mediaType: MediaType.MOVIE,
            },
            relations: { requests: true },
          })
        : [];

      for (const result of results) {
        const info = media.find((m) => m.tmdbId === result.tmdbId);
        if (info) {
          result.mediaInfo = {
            status: info.status,
            requests: (info.requests ?? []).map((r) => ({ status: r.status })),
          };
        }
      }

      return res.status(200).json({
        title: list.title,
        url: list.url,
        truncated: list.truncated,
        results,
        unmatched: list.films
          .filter((film) => !film.tmdbId)
          .map(({ slug, title, year }) => ({ slug, title, year })),
      });
    } catch (e) {
      if (e instanceof LetterboxdError) {
        return next({ status: 400, message: e.message });
      }
      logger.error('Failed to import Letterboxd list', {
        label: 'Letterboxd',
        errorMessage: e.message,
      });
      return next({
        status: 502,
        message: 'Could not read the list from Letterboxd. Try again later.',
      });
    }
  }
);

export default letterboxdRoutes;
