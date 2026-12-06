import TheMovieDb from '@server/api/themoviedb';
import cacheManager from '@server/lib/cache';
import logger from '@server/logger';
import { userAgentRequestInterceptor } from '@server/utils/userAgent';
import type { AxiosInstance } from 'axios';
import axios from 'axios';

// Letterboxd has no public API, so lists are read from their HTML pages: each
// list page shows up to 100 films (slug, name and year), and each film page
// carries its TMDB id.

const BASE_URL = 'https://letterboxd.com';

// Film pages fetched at once, to stay polite to Letterboxd
const FILM_CONCURRENCY = 6;

// A parsed list is reused for a while, so going back to it is instant
const LIST_TTL = 600;

const USERNAME = /^[A-Za-z0-9_]+$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// Thrown for anything the user can fix (bad link, missing list)
export class LetterboxdError extends Error {}

export interface LetterboxdListRef {
  username: string;
  slug: string;
}

export interface LetterboxdFilm {
  slug: string;
  title: string;
  year?: number;
  // Missing when Letterboxd has no TMDB movie for it (TV, shorts, …)
  tmdbId?: number;
}

export interface LetterboxdList {
  title: string;
  url: string;
  films: LetterboxdFilm[];
}

// Reading a list has three steps; done/total count list pages, then films,
// then (in the route) movie details
export interface LetterboxdProgress {
  stage: 'pages' | 'films' | 'details';
  done: number;
  total: number;
}

export type ProgressCallback = (progress: LetterboxdProgress) => void;

export const listUrl = ({ username, slug }: LetterboxdListRef): string =>
  `${BASE_URL}/${username}/list/${slug}/`;

// Accepts letterboxd.com/<user>/list/<slug>/ in any of its forms (with or
// without scheme or www, /detail/, /page/2/, sort suffixes). Short boxd.it
// links have to be resolved first, see resolveListUrl.
export const parseListUrl = (
  input: string
): LetterboxdListRef | 'short' | null => {
  let url: URL;
  try {
    const trimmed = input.trim();
    url = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (host === 'boxd.it') {
    return /^\/[A-Za-z0-9]+\/?$/.test(url.pathname) ? 'short' : null;
  }
  if (host !== 'letterboxd.com' && host !== 'www.letterboxd.com') {
    return null;
  }

  const [username, list, slug] = url.pathname.split('/').filter(Boolean);
  if (
    list !== 'list' ||
    !username ||
    !slug ||
    !USERNAME.test(username) ||
    !SLUG.test(slug)
  ) {
    return null;
  }

  return { username, slug };
};

const decodeEntities = (text: string): string =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16))
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const attribute = (tag: string, name: string): string | undefined => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? decodeEntities(match[1]) : undefined;
};

export const parseListPage = (
  html: string
): {
  title?: string;
  films: LetterboxdFilm[];
  hasNext: boolean;
  pageCount: number;
} => {
  const titleTag = html.match(/<meta[^>]+property="og:title"[^>]*>/)?.[0];
  const films: LetterboxdFilm[] = [];

  // One poster element per film: <div ... data-item-slug="x-2022"
  // data-item-name="X (2022)" ...>
  for (const [tag] of html.matchAll(
    /<[a-z]+\s[^>]*data-item-slug="[^"]*"[^>]*>/g
  )) {
    const slug = attribute(tag, 'data-item-slug');
    if (!slug || !SLUG.test(slug)) {
      continue;
    }
    const name =
      attribute(tag, 'data-item-full-display-name') ??
      attribute(tag, 'data-item-name') ??
      slug;
    const withYear = name.match(/^(.*) \((\d{4})\)$/);

    films.push({
      slug,
      title: withYear ? withYear[1] : name,
      year: withYear ? Number(withYear[2]) : undefined,
    });
  }

  return {
    title: titleTag ? attribute(titleTag, 'content') : undefined,
    films,
    // The last page shows a disabled <span class="next"> instead of a link
    hasNext: /<a\s[^>]*class="next"/.test(html),
    // The pagination links the last page; a one-page list has none
    pageCount: Math.max(
      1,
      ...[...html.matchAll(/href="[^"]*\/page\/(\d+)\/"/g)].map((m) =>
        Number(m[1])
      )
    ),
  };
};

export const parseFilmTmdbId = (html: string): number | undefined => {
  const body = html.match(/<body[^>]*>/)?.[0] ?? '';
  if (attribute(body, 'data-tmdb-type') !== 'movie') {
    return undefined;
  }
  const id = Number(attribute(body, 'data-tmdb-id'));
  return Number.isInteger(id) && id > 0 ? id : undefined;
};

// Runs fn over items with at most `limit` in flight, keeping the order
export const mapLimit = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
};

class LetterboxdAPI {
  private axios: AxiosInstance;
  private cache = cacheManager.getCache('letterboxd');

  constructor() {
    this.axios = axios.create({
      baseURL: BASE_URL,
      timeout: 15000,
      headers: { Accept: 'text/html' },
      responseType: 'text',
      // Lists that were renamed redirect to their new slug; never follow a
      // redirect off Letterboxd
      beforeRedirect: (options) => {
        if (
          options.hostname !== 'letterboxd.com' &&
          options.hostname !== 'www.letterboxd.com'
        ) {
          throw new LetterboxdError('Letterboxd redirected somewhere else.');
        }
      },
    });
    this.axios.interceptors.request.use(userAgentRequestInterceptor);
  }

  // boxd.it/abc answers with a redirect to the list it stands for
  public async resolveListUrl(input: string): Promise<LetterboxdListRef> {
    const parsed = parseListUrl(input);
    if (parsed === null) {
      throw new LetterboxdError('That is not a link to a Letterboxd list.');
    }
    if (parsed !== 'short') {
      return parsed;
    }

    const shortUrl = new URL(
      /^https?:\/\//i.test(input.trim())
        ? input.trim()
        : `https://${input.trim()}`
    );
    const response = await this.axios
      .get(`https://boxd.it${shortUrl.pathname}`, {
        maxRedirects: 0,
        validateStatus: (status) => status >= 300 && status < 400,
      })
      .catch(() => undefined);
    const location = response?.headers.location;
    const target = typeof location === 'string' ? parseListUrl(location) : null;
    if (!target || target === 'short') {
      throw new LetterboxdError('That short link does not point to a list.');
    }
    return target;
  }

  public async getList(
    ref: LetterboxdListRef,
    onProgress: ProgressCallback = () => undefined
  ): Promise<LetterboxdList> {
    const url = listUrl(ref);
    const cached = this.cache.get<LetterboxdList>(`list:${url}`);
    if (cached) {
      return cached;
    }

    let title: string | undefined;
    const films: LetterboxdFilm[] = [];
    const seen = new Set<string>();
    // Unknown (0) until the first page shows the pagination
    let pageCount = 0;

    for (let page = 1; ; page++) {
      onProgress({ stage: 'pages', done: page - 1, total: pageCount });
      const html = await this.getPage(
        page === 1 ? url : `${url}page/${page}/`,
        page === 1
      );
      const parsed = parseListPage(html);
      title ??= parsed.title;
      pageCount = Math.max(pageCount, parsed.pageCount, page);

      let added = 0;
      for (const film of parsed.films) {
        if (!seen.has(film.slug)) {
          seen.add(film.slug);
          films.push(film);
          added += 1;
        }
      }

      // A page with nothing new means Letterboxd is repeating itself
      if (!parsed.hasNext || added === 0) {
        break;
      }
    }

    let matched = 0;
    onProgress({ stage: 'films', done: 0, total: films.length });
    await mapLimit(films, FILM_CONCURRENCY, async (film) => {
      film.tmdbId = await this.getTmdbId(film);
      onProgress({ stage: 'films', done: ++matched, total: films.length });
    });

    const list = { title: title ?? ref.slug, url, films };
    this.cache.set(`list:${url}`, list, LIST_TTL);
    return list;
  }

  private async getPage(url: string, isFirst: boolean): Promise<string> {
    try {
      const response = await this.axios.get<string>(url);
      return response.data;
    } catch (e) {
      if (e instanceof LetterboxdError) {
        throw e;
      }
      if (isFirst && axios.isAxiosError(e) && e.response?.status === 404) {
        throw new LetterboxdError('That list does not exist or is private.');
      }
      throw new Error(`[Letterboxd] Failed to load ${url}: ${e.message}`, {
        cause: e,
      });
    }
  }

  // The film page links the TMDB movie; a film Letterboxd only knows as TV
  // has none. If the page cannot be loaded, fall back to a TMDB search on
  // title and year.
  private async getTmdbId(film: LetterboxdFilm): Promise<number | undefined> {
    const key = `film:${film.slug}`;
    const cached = this.cache.get<{ tmdbId: number | null }>(key);
    if (cached) {
      return cached.tmdbId ?? undefined;
    }

    try {
      const response = await this.axios.get<string>(`/film/${film.slug}/`);
      const tmdbId = parseFilmTmdbId(response.data);
      this.cache.set(key, { tmdbId: tmdbId ?? null });
      return tmdbId;
    } catch (e) {
      logger.debug('Letterboxd film page failed, searching TMDB instead', {
        label: 'Letterboxd',
        slug: film.slug,
        errorMessage: e.message,
      });
    }

    // A failed search leaves only this film unmatched, not the whole list
    try {
      const search = await new TheMovieDb().searchMovies({
        query: film.title,
        year: film.year,
      });
      const match = search.results.find(
        (result) =>
          result.title.toLowerCase() === film.title.toLowerCase() ||
          result.original_title.toLowerCase() === film.title.toLowerCase()
      );
      return match?.id;
    } catch (e) {
      logger.debug('TMDB search for a Letterboxd film failed', {
        label: 'Letterboxd',
        slug: film.slug,
        errorMessage: e.message,
      });
      return undefined;
    }
  }
}

export default LetterboxdAPI;
