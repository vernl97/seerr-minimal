import Button from '@app/components/Common/Button';
import CachedImage from '@app/components/Common/CachedImage';
import { SmallLoadingSpinner } from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import StatePill from '@app/components/Common/StatePill';
import useToasts from '@app/hooks/useToasts';
import { formatMessage } from '@app/utils/formatMessage';
import {
  canRequestMedia,
  mediaStateWithRequests,
} from '@app/utils/requestState';
import { CheckIcon } from '@heroicons/react/24/solid';
import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type {
  LetterboxdListResponse,
  LetterboxdMovie,
} from '@server/interfaces/api/letterboxdInterfaces';
import axios from 'axios';
import { useState } from 'react';
import { mutate } from 'swr';

const messages = {
  title: 'Import a Letterboxd list',
  intro:
    'Paste the link to a public Letterboxd list. You pick which of its movies to request before anything is sent to Radarr.',
  urllabel: 'Letterboxd list link',
  urlplaceholder: 'https://letterboxd.com/user/list/…',
  load: 'Load list',
  loading: 'Reading the list… long lists take a moment.',
  loaderror: 'Could not read that list from Letterboxd. Try again later.',
  movies: '{count} movies',
  selected: '{count} selected',
  selectall: 'Select all',
  selectnone: 'Select none',
  nothingtorequest:
    'Every movie on this list is already available or on its way.',
  request: 'Request {count} movies',
  requestone: 'Request 1 movie',
  requesting: 'Requesting {done} of {total}…',
  requested: '<strong>{count}</strong> movies requested',
  requestfailed:
    '{count} requests failed. They stay selected, so you can try again.',
  truncated: 'This list is long, so only its first {count} movies are shown.',
  unmatched:
    '{count} entries are not movies on TMDB (TV, shorts, …) and are left out:',
  openlist: 'Open on Letterboxd',
};

// What the server would now say about a movie we just requested, so the grid
// shows it as on the way without loading the list again
const markRequested = (movie: LetterboxdMovie): LetterboxdMovie => ({
  ...movie,
  mediaInfo: {
    status:
      movie.mediaInfo?.status === MediaStatus.AVAILABLE
        ? MediaStatus.AVAILABLE
        : MediaStatus.PROCESSING,
    requests: [
      ...(movie.mediaInfo?.requests ?? []),
      { status: MediaRequestStatus.PROCESSING },
    ],
  },
});

const LetterboxdImport = () => {
  const { addToast } = useToasts();
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [list, setList] = useState<LetterboxdListResponse>();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number }>();

  const requestable = (list?.results ?? []).filter((movie) =>
    canRequestMedia(movie.mediaInfo)
  );

  const loadList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isLoading) {
      return;
    }
    setIsLoading(true);
    setLoadError(undefined);
    try {
      const { data } = await axios.post<LetterboxdListResponse>(
        '/api/v1/letterboxd/list',
        { url: url.trim() }
      );
      setList(data);
      // Nothing starts selected, so a long list can't be sent to Radarr
      // with a single click
      setSelected(new Set());
    } catch (error) {
      setList(undefined);
      setLoadError(
        axios.isAxiosError(error) && error.response?.status === 400
          ? error.response.data.message
          : messages.loaderror
      );
    } finally {
      setIsLoading(false);
    }
  };

  const toggle = (tmdbId: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(tmdbId)) {
        next.delete(tmdbId);
      } else {
        next.add(tmdbId);
      }
      return next;
    });
  };

  // One request at a time: the server handles a user's requests in order
  // anyway, and this keeps the progress honest
  const requestSelected = async () => {
    if (!list) {
      return;
    }
    const movies = list.results.filter((movie) => selected.has(movie.tmdbId));
    const succeeded = new Set<number>();
    let failed = 0;

    for (const [index, movie] of movies.entries()) {
      setProgress({ done: index, total: movies.length });
      try {
        await axios.post('/api/v1/request', {
          mediaId: movie.tmdbId,
          mediaType: 'movie',
        });
        succeeded.add(movie.tmdbId);
      } catch (error) {
        // 409: someone requested it meanwhile, or Radarr already has it
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          succeeded.add(movie.tmdbId);
        } else {
          failed += 1;
        }
      }
    }
    setProgress(undefined);

    setList({
      ...list,
      results: list.results.map((movie) =>
        succeeded.has(movie.tmdbId) ? markRequested(movie) : movie
      ),
    });
    setSelected(
      (current) =>
        new Set([...current].filter((tmdbId) => !succeeded.has(tmdbId)))
    );

    mutate(
      (key) =>
        typeof key === 'string' &&
        (key.startsWith('/api/v1/request') ||
          key.startsWith('/api/v1/search') ||
          key.startsWith('$inf$/api/v1/search') ||
          key.startsWith('/api/v1/movie/'))
    );

    if (succeeded.size > 0) {
      addToast(
        <span>
          {formatMessage(messages.requested, {
            count: succeeded.size,
            strong: (msg: React.ReactNode) => <strong>{msg}</strong>,
          })}
        </span>,
        { appearance: 'success', autoDismiss: true }
      );
    }
    if (failed > 0) {
      addToast(formatMessage(messages.requestfailed, { count: failed }), {
        appearance: 'error',
        autoDismiss: true,
      });
    }
  };

  const isRequesting = !!progress;

  return (
    <>
      <PageTitle title={messages.title} />

      <section className="mt-6 max-w-2xl">
        <h1 className="font-serif text-3xl font-medium text-gray-200 sm:text-4xl">
          {messages.title}
        </h1>
        <p className="mt-3 text-gray-400">{messages.intro}</p>
        <form
          onSubmit={loadList}
          className="mt-6 flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="letterboxd_url" className="sr-only">
            {messages.urllabel}
          </label>
          <input
            id="letterboxd_url"
            type="text"
            inputMode="url"
            autoComplete="off"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={messages.urlplaceholder}
            disabled={isLoading || isRequesting}
            className="block w-full flex-1 rounded-xl border border-gray-600 bg-gray-900/80 px-4 py-3 text-gray-100 placeholder-gray-500 focus:border-indigo-400 focus:outline-none focus:ring-0"
          />
          <Button
            type="submit"
            buttonType="primary"
            buttonSize="lg"
            disabled={!url.trim() || isLoading || isRequesting}
          >
            {messages.load}
          </Button>
        </form>
        {loadError && (
          <p className="mt-3 text-sm text-purple-400" role="alert">
            {loadError}
          </p>
        )}
      </section>

      {isLoading && (
        <div className="mt-12 flex flex-col items-center gap-4 text-gray-400">
          <div className="h-10">
            <SmallLoadingSpinner />
          </div>
          <p>{messages.loading}</p>
        </div>
      )}

      {list && !isLoading && (
        <section className="mt-10">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="truncate font-serif text-2xl font-medium text-gray-200 sm:text-3xl">
                {list.title}
              </h2>
              <p className="mt-1 text-sm text-gray-400">
                {formatMessage(messages.movies, {
                  count: list.results.length,
                })}
                {' · '}
                {formatMessage(messages.selected, { count: selected.size })}
                {' · '}
                <a
                  href={list.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-gray-100"
                >
                  {messages.openlist} →
                </a>
              </p>
            </div>
            {requestable.length > 0 && (
              <div className="flex gap-2">
                <Button
                  buttonSize="sm"
                  disabled={isRequesting}
                  onClick={() =>
                    setSelected(new Set(requestable.map((m) => m.tmdbId)))
                  }
                >
                  {messages.selectall}
                </Button>
                <Button
                  buttonSize="sm"
                  disabled={isRequesting}
                  onClick={() => setSelected(new Set())}
                >
                  {messages.selectnone}
                </Button>
              </div>
            )}
          </div>

          {list.truncated && (
            <p className="mb-4 text-sm text-orange-400">
              {formatMessage(messages.truncated, {
                count: list.results.length + list.unmatched.length,
              })}
            </p>
          )}
          {requestable.length === 0 && (
            <p className="mb-4 text-gray-400">{messages.nothingtorequest}</p>
          )}

          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
            {list.results.map((movie) => (
              <li key={movie.tmdbId}>
                <SelectablePoster
                  movie={movie}
                  selected={selected.has(movie.tmdbId)}
                  disabled={isRequesting}
                  onToggle={() => toggle(movie.tmdbId)}
                />
              </li>
            ))}
          </ul>

          {list.unmatched.length > 0 && (
            <div className="mt-10 text-sm text-gray-400">
              <p>
                {formatMessage(messages.unmatched, {
                  count: list.unmatched.length,
                })}
              </p>
              <p className="mt-1 text-gray-500">
                {list.unmatched
                  .map((film) =>
                    film.year ? `${film.title} (${film.year})` : film.title
                  )
                  .join(', ')}
              </p>
            </div>
          )}

          {(selected.size > 0 || isRequesting) && (
            <div className="sticky bottom-20 z-20 mt-8 flex justify-end sm:bottom-6">
              <Button
                buttonType="primary"
                buttonSize="lg"
                disabled={selected.size === 0 || isRequesting}
                onClick={requestSelected}
              >
                {progress
                  ? formatMessage(messages.requesting, {
                      done: progress.done + 1,
                      total: progress.total,
                    })
                  : selected.size === 1
                    ? messages.requestone
                    : formatMessage(messages.request, {
                        count: selected.size,
                      })}
              </Button>
            </div>
          )}
        </section>
      )}
    </>
  );
};

interface SelectablePosterProps {
  movie: LetterboxdMovie;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}

const SelectablePoster = ({
  movie,
  selected,
  disabled,
  onToggle,
}: SelectablePosterProps) => {
  const requestable = canRequestMedia(movie.mediaInfo);
  const state = mediaStateWithRequests(movie.mediaInfo);

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!requestable || disabled}
      aria-pressed={requestable ? selected : undefined}
      className="group block w-full text-left focus:outline-none disabled:cursor-default"
    >
      <div
        className={`relative aspect-[2/3] overflow-hidden rounded-xl bg-gray-800 transition duration-150 group-focus-visible:ring-2 group-focus-visible:ring-indigo-400 ${
          selected ? 'ring-2 ring-gray-200' : 'ring-1 ring-gray-700'
        } ${requestable ? 'group-hover:ring-gray-400' : ''}`}
      >
        <CachedImage
          src={
            movie.posterPath
              ? `https://image.tmdb.org/t/p/w300_and_h450_face${movie.posterPath}`
              : '/images/seerr_poster_not_found_logo_top.png'
          }
          alt=""
          fill
          style={{ objectFit: 'cover' }}
          className={requestable ? '' : 'opacity-60'}
        />
        {state && <StatePill state={state} />}
        {requestable && (
          <span
            className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 ${
              selected
                ? 'border-gray-200 bg-gray-200 text-gray-900'
                : 'border-gray-200 bg-gray-900/60'
            }`}
          >
            {selected && <CheckIcon className="h-4 w-4" />}
          </span>
        )}
      </div>
      <div className="mt-2 truncate text-sm font-semibold text-gray-200">
        {movie.title}
      </div>
      <div className="text-xs text-gray-400">{movie.year ?? ' '}</div>
    </button>
  );
};

export default LetterboxdImport;
