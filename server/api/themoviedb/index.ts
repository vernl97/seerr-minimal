import ExternalAPI from '@server/api/externalapi';
import cacheManager from '@server/lib/cache';
import type { TmdbMovieDetails, TmdbSearchMovieResponse } from './interfaces';

interface SearchOptions {
  query: string;
  page?: number;
  includeAdult?: boolean;
  year?: number;
}

class TheMovieDb extends ExternalAPI {
  private locale = 'en';

  constructor() {
    super(
      'https://api.themoviedb.org/3',
      {
        api_key: '431a8708161bcd1f1fbe7536137e61ed',
      },
      {
        nodeCache: cacheManager.getCache('tmdb'),
        rateLimit: {
          maxRequests: 20,
          maxRPS: 50,
        },
      }
    );
  }

  public searchMovies = async ({
    query,
    page = 1,
    includeAdult = false,
    year,
  }: SearchOptions): Promise<TmdbSearchMovieResponse> => {
    try {
      const data = await this.get<TmdbSearchMovieResponse>('/search/movie', {
        params: {
          query,
          page,
          include_adult: includeAdult,
          language: this.locale,
          primary_release_year: year,
        },
      });

      return data;
    } catch {
      return {
        page: 1,
        results: [],
        total_pages: 1,
        total_results: 0,
      };
    }
  };

  public getMovie = async ({
    movieId,
  }: {
    movieId: number;
  }): Promise<TmdbMovieDetails> => {
    try {
      const data = await this.get<TmdbMovieDetails>(
        `/movie/${movieId}`,
        {
          params: {
            language: this.locale,
            append_to_response: 'credits,videos',
            include_video_language: this.locale,
          },
        },
        43200
      );

      return data;
    } catch (e) {
      throw new Error(`[TMDB] Failed to fetch movie details: ${e.message}`, {
        cause: e,
      });
    }
  };

  public getMovieTrending = async ({
    page = 1,
    timeWindow = 'day',
  }: {
    page?: number;
    timeWindow?: 'day' | 'week';
  } = {}): Promise<TmdbSearchMovieResponse> => {
    try {
      const data = await this.get<TmdbSearchMovieResponse>(
        `/trending/movie/${timeWindow}`,
        {
          params: {
            page,
            language: this.locale,
          },
        }
      );

      return data;
    } catch (e) {
      throw new Error(`[TMDB] Failed to fetch trending movies: ${e.message}`, {
        cause: e,
      });
    }
  };
}

export default TheMovieDb;
