import TheMovieDb from '@server/api/themoviedb';
import Media from '@server/entity/Media';
import logger from '@server/logger';
import { mapMovieResult } from '@server/models/Search';
import { Router } from 'express';

const searchRoutes = Router();

searchRoutes.get('/', async (req, res, next) => {
  const query =
    typeof req.query.query === 'string' ? req.query.query.trim() : '';

  if (!query) {
    return res.status(200).json({
      page: 1,
      totalPages: 1,
      totalResults: 0,
      results: [],
    });
  }

  const tmdb = new TheMovieDb();

  try {
    const results = await tmdb.searchMovies({
      query,
      page: Number(req.query.page) || 1,
    });

    const media = await Media.getRelatedMedia(
      req.user,
      results.results.map((result) => ({
        tmdbId: result.id,
        mediaType: 'movie',
      }))
    );

    return res.status(200).json({
      page: results.page,
      totalPages: results.total_pages,
      totalResults: results.total_results,
      results: results.results.map((result) =>
        mapMovieResult(
          result,
          media.find((m) => m.tmdbId === result.id)
        )
      ),
    });
  } catch (e) {
    logger.debug('Something went wrong retrieving search results', {
      label: 'API',
      errorMessage: e.message,
      query: req.query.query,
    });
    return next({
      status: 500,
      message: 'Unable to retrieve search results.',
    });
  }
});

export default searchRoutes;
