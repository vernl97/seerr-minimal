import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LetterboxdProgress } from '@server/api/letterboxd';
import LetterboxdAPI, {
  parseFilmTmdbId,
  parseListPage,
  parseListUrl,
} from '@server/api/letterboxd';
import TheMovieDb from '@server/api/themoviedb';
import type { TmdbSearchMovieResponse } from '@server/api/themoviedb/interfaces';

// Trimmed from letterboxd.com list and film pages (November 2026)
const poster = (slug: string, name: string) =>
  `<li class="posteritem numbered-list-item" data-owner-rating="7"> <div class="react-component" data-component-class="LazyPoster" data-request-poster-metadata="true" data-image-width="125" data-item-name="${name}" data-item-slug="${slug}" data-item-link="/film/${slug}/" data-item-full-display-name="${name}" data-postered-identifier='{&quot;lid&quot;:&quot;sxVa&quot;}' data-target-link="/film/${slug}/" data-details-endpoint="/film/${slug}/json/" > <div class="poster film-poster"><img src="x.png" alt="x"/></div></div></li>`;

const listPage = (
  films: [string, string][],
  hasNext: boolean,
  lastPage = hasNext ? 2 : 1
) => `
<html><head><meta property="og:title" content="Horror &amp; Friends"></head>
<body><ul class="poster-list">${films.map(([s, n]) => poster(s, n)).join('\n')}</ul>
<div class="pagination">${
  lastPage > 1
    ? `<ul><li class="paginate-page"><a href="/u/list/l/page/${lastPage}/">${lastPage}</a></li></ul>`
    : ''
}${
  hasNext
    ? '<div class="paginate-nextprev"><a class="next" href="/u/list/l/page/2/">Next</a></div>'
    : '<div class="paginate-nextprev paginate-disabled"><span class="next">Next</span></div>'
}</div></body></html>`;

const filmPage = (tmdbId: number, type = 'movie') =>
  `<html><head></head><body class="film backdropped" data-tmdb-type="${type}" data-tmdb-id="${tmdbId}" data-type="film"></body></html>`;

describe('parseListUrl', () => {
  it('accepts the forms a list link comes in', () => {
    for (const input of [
      'https://letterboxd.com/dave/list/my-list/',
      'letterboxd.com/dave/list/my-list',
      'http://www.letterboxd.com/dave/list/my-list/detail/',
      'https://letterboxd.com/dave/list/my-list/page/3/',
      ' https://letterboxd.com/dave/list/my-list/by/name/?x=1 ',
    ]) {
      assert.deepEqual(parseListUrl(input), {
        username: 'dave',
        slug: 'my-list',
      });
    }
  });

  it('recognises short links', () => {
    assert.equal(parseListUrl('https://boxd.it/vI1cU'), 'short');
  });

  it('rejects anything that is not a list on Letterboxd', () => {
    for (const input of [
      '',
      'not a url',
      'https://letterboxd.com/film/x-2022/',
      'https://letterboxd.com/dave/watchlist/',
      'https://evil.example/dave/list/my-list/',
      'https://letterboxd.com.evil.example/dave/list/my-list/',
      'https://letterboxd.com/dave/list/../../film/',
      'https://boxd.it/a/b',
    ]) {
      assert.equal(parseListUrl(input), null, input);
    }
  });
});

describe('parseListPage', () => {
  it('reads title, films and whether another page follows', () => {
    const page = parseListPage(
      listPage(
        [
          ['x-2022', 'X (2022)'],
          ['the-thing', 'The Thing (1982)'],
          ['tom-jerry', 'Tom &amp; Jerry'],
        ],
        true
      )
    );

    assert.equal(page.title, 'Horror & Friends');
    assert.equal(page.hasNext, true);
    assert.equal(page.pageCount, 2);
    assert.deepEqual(page.films, [
      { slug: 'x-2022', title: 'X', year: 2022 },
      { slug: 'the-thing', title: 'The Thing', year: 1982 },
      { slug: 'tom-jerry', title: 'Tom & Jerry', year: undefined },
    ]);
  });

  it('sees the last page', () => {
    const page = parseListPage(listPage([], false));
    assert.equal(page.hasNext, false);
    assert.equal(page.pageCount, 1);
  });
});

describe('parseFilmTmdbId', () => {
  it('reads the TMDB movie id', () => {
    assert.equal(parseFilmTmdbId(filmPage(760104)), 760104);
  });

  it('ignores films Letterboxd maps to TV', () => {
    assert.equal(parseFilmTmdbId(filmPage(1399, 'tv')), undefined);
  });
});

const fakeLetterboxd = (pages: Record<string, string | number>) => {
  const api = new LetterboxdAPI();
  const requested: string[] = [];
  (api as unknown as { axios: unknown }).axios = {
    get: async (url: string) => {
      requested.push(url);
      const page = pages[url];
      if (page === undefined || typeof page === 'number') {
        throw Object.assign(new Error(`status ${page ?? 404}`), {
          isAxiosError: true,
          response: { status: page ?? 404 },
        });
      }
      return { data: page };
    },
  };
  return { api, requested };
};

describe('LetterboxdAPI.getList', () => {
  it('follows pages and resolves TMDB ids', async () => {
    const base = 'https://letterboxd.com/u/list/two-pages/';
    const { api } = fakeLetterboxd({
      [base]: listPage(
        [
          ['x-2022', 'X (2022)'],
          ['a-series', 'A Series (2020)'],
        ],
        true
      ),
      [`${base}page/2/`]: listPage(
        [
          ['pearl-2022', 'Pearl (2022)'],
          ['x-2022', 'X (2022)'],
        ],
        false
      ),
      '/film/x-2022/': filmPage(760104),
      '/film/a-series/': filmPage(1399, 'tv'),
      '/film/pearl-2022/': filmPage(949423),
    });

    const list = await api.getList({ username: 'u', slug: 'two-pages' });

    assert.equal(list.title, 'Horror & Friends');
    assert.deepEqual(
      list.films.map((f) => [f.slug, f.tmdbId]),
      [
        ['x-2022', 760104],
        ['a-series', undefined],
        ['pearl-2022', 949423],
      ]
    );
  });

  it('reports a missing list as something the user can fix', async () => {
    const { api } = fakeLetterboxd({});
    await assert.rejects(
      api.getList({ username: 'u', slug: 'gone' }),
      /does not exist or is private/
    );
  });

  it('reads every page of a long list and reports progress', async () => {
    const base = 'https://letterboxd.com/u/list/huge/';
    const pageCount = 8;
    const pages: Record<string, string> = {};
    for (let page = 1; page <= pageCount; page++) {
      const films: [string, string][] = Array.from({ length: 100 }, (_, i) => [
        `film-${page}-${i}`,
        `Film ${page} ${i} (2000)`,
      ]);
      pages[page === 1 ? base : `${base}page/${page}/`] = listPage(
        films,
        page < pageCount,
        pageCount
      );
      for (const [slug] of films) {
        pages[`/film/${slug}/`] = filmPage(page * 1000 + 1);
      }
    }
    const { api } = fakeLetterboxd(pages);
    const progress: LetterboxdProgress[] = [];

    const list = await api.getList({ username: 'u', slug: 'huge' }, (p) =>
      progress.push(p)
    );

    assert.equal(list.films.length, 800);
    assert.deepEqual(progress[0], { stage: 'pages', done: 0, total: 0 });
    assert.deepEqual(progress[1], { stage: 'pages', done: 1, total: 8 });
    assert.deepEqual(progress.filter((p) => p.stage === 'pages').at(-1), {
      stage: 'pages',
      done: 7,
      total: 8,
    });
    assert.deepEqual(progress.at(-1), {
      stage: 'films',
      done: 800,
      total: 800,
    });
  });

  it('stops when a page adds nothing new', async () => {
    const base = 'https://letterboxd.com/u/list/loop/';
    const same = listPage([['x-2022', 'X (2022)']], true);
    const { api, requested } = fakeLetterboxd({
      [base]: same,
      [`${base}page/2/`]: same,
      '/film/x-2022/': filmPage(760104),
    });

    const list = await api.getList({ username: 'u', slug: 'loop' });

    assert.equal(list.films.length, 1);
    assert.ok(!requested.includes(`${base}page/3/`));
  });

  it('falls back to a TMDB search when a film page fails', async () => {
    const base = 'https://letterboxd.com/u/list/fallback/';
    const { api } = fakeLetterboxd({
      [base]: listPage([['the-thing', 'The Thing (1982)']], false),
      '/film/the-thing/': 503,
    });
    const searches: unknown[] = [];
    // searchMovies is an instance field, so stub it through the prototype
    Object.defineProperty(TheMovieDb.prototype, 'searchMovies', {
      get() {
        return async (options: unknown) => {
          searches.push(options);
          return {
            results: [
              { id: 1, title: 'The Thing', original_title: 'The Thing' },
            ],
          } as unknown as TmdbSearchMovieResponse;
        };
      },
      set() {},
      configurable: true,
    });

    try {
      const list = await api.getList({ username: 'u', slug: 'fallback' });

      assert.equal(list.films[0].tmdbId, 1);
      assert.deepEqual(searches, [{ query: 'The Thing', year: 1982 }]);
    } finally {
      delete (TheMovieDb.prototype as unknown as Record<string, unknown>)
        .searchMovies;
    }
  });

  it('leaves a film unmatched when the TMDB search fails too', async () => {
    const base = 'https://letterboxd.com/u/list/both-fail/';
    const { api } = fakeLetterboxd({
      [base]: listPage(
        [
          ['the-thing', 'The Thing (1982)'],
          ['x-2022', 'X (2022)'],
        ],
        false
      ),
      '/film/the-thing/': 503,
      '/film/x-2022/': filmPage(760104),
    });
    Object.defineProperty(TheMovieDb.prototype, 'searchMovies', {
      get() {
        return async () => {
          throw new Error('[TMDB] search failed');
        };
      },
      set() {},
      configurable: true,
    });

    try {
      const list = await api.getList({ username: 'u', slug: 'both-fail' });

      assert.deepEqual(
        list.films.map((f) => [f.slug, f.tmdbId]),
        [
          ['the-thing', undefined],
          ['x-2022', 760104],
        ]
      );
    } finally {
      delete (TheMovieDb.prototype as unknown as Record<string, unknown>)
        .searchMovies;
    }
  });
});
