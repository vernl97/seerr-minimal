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
  LetterboxdImportStarted,
  LetterboxdImportStatus,
  LetterboxdListResponse,
  LetterboxdMovie,
  LetterboxdProgress,
} from '@server/interfaces/api/letterboxdInterfaces';
import axios from 'axios';
import { useEffect, useRef, useState } from 'react';
import { mutate } from 'swr';

const messages = {
  title: 'Import a Letterboxd list',
  urllabel: 'Letterboxd list link',
  urlplaceholder: 'https://letterboxd.com/user/list/…',
  load: 'Load list',
  stagestart: 'Reading the list…',
  stagepages: 'Reading the list: page {done} of {total}',
  stagefilms: 'Finding the movies: {done} of {total}',
  stagedetails: 'Loading posters: {done} of {total}',
  step: 'Step {step} of 3',
  loaderror: 'Could not read that list from Letterboxd. Try again later.',
  interrupted: 'The import was interrupted. Load the list again.',
  movies: '{count} movies',
  moviesone: '1 movie',
  selected: '{count} selected',
  selectall: 'Select all',
  selectnone: 'Select none',
  nothingtorequest:
    'Every movie on this list is already available or on its way.',
  request: 'Request {count} movies',
  requestone: 'Request 1 movie',
  requesting: 'Requesting {done} of {total}…',
  requestingtitle: 'Sending to Radarr: {done} of {total}',
  requested: '<strong>{count}</strong> movies requested',
  requestedone: '<strong>1</strong> movie requested',
  requestfailed:
    '{count} requests failed. They stay selected, so you can try again.',
  requestfailedone:
    '1 request failed. It stays selected, so you can try again.',
  unmatched:
    '{count} entries are not movies on TMDB (TV, shorts, …) and are left out:',
  unmatchedone:
    '1 entry is not a movie on TMDB (TV, short, …) and is left out:',
  openlist: 'Open on Letterboxd',
};

// What the server would now say about a movie we just requested (or found
// already available), so the grid shows it without loading the list again
const markRequested = (
  movie: LetterboxdMovie,
  available: boolean
): LetterboxdMovie => ({
  ...movie,
  mediaInfo: {
    status:
      available || movie.mediaInfo?.status === MediaStatus.AVAILABLE
        ? MediaStatus.AVAILABLE
        : MediaStatus.PROCESSING,
    requests: [
      ...(movie.mediaInfo?.requests ?? []),
      { status: MediaRequestStatus.PROCESSING },
    ],
  },
});

const POLL_INTERVAL_MS = 1000;
// Failed polls in a row before giving up, so one network blip doesn't end it
const POLL_ATTEMPTS = 3;

const stageOrder: LetterboxdProgress['stage'][] = ['pages', 'films', 'details'];

const stageMessage: Record<LetterboxdProgress['stage'], string> = {
  pages: messages.stagepages,
  films: messages.stagefilms,
  details: messages.stagedetails,
};

// Rough share of the total time each step takes, for one overall bar
const stageWeight: Record<LetterboxdProgress['stage'], [number, number]> = {
  pages: [0, 0.1],
  films: [0.1, 0.8],
  details: [0.8, 1],
};

const overallPercent = ({ stage, done, total }: LetterboxdProgress) => {
  const [start, end] = stageWeight[stage];
  return Math.round(
    (start + (end - start) * (total ? Math.min(done / total, 1) : 0)) * 100
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ProgressBar = ({ percent }: { percent: number }) => (
  <div
    className="h-2 w-full overflow-hidden rounded-full bg-gray-800"
    role="progressbar"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percent}
  >
    <div
      className="h-full rounded-full bg-orange-400 transition-all duration-500"
      style={{ width: `${percent}%` }}
    />
  </div>
);

const LetterboxdImport = () => {
  const { addToast } = useToasts();
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [list, setList] = useState<LetterboxdListResponse>();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [loadProgress, setLoadProgress] = useState<LetterboxdProgress>();
  // Stops polling when the user leaves the page
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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
    setLoadProgress(undefined);
    setList(undefined);
    try {
      const {
        data: { id },
      } = await axios.post<LetterboxdImportStarted>('/api/v1/letterboxd/list', {
        url: url.trim(),
      });

      // The server reads the list in the background; ask how far it got
      let failedPolls = 0;
      while (mounted.current) {
        let status: LetterboxdImportStatus;
        try {
          ({ data: status } = await axios.get<LetterboxdImportStatus>(
            `/api/v1/letterboxd/list/${id}`
          ));
          failedPolls = 0;
        } catch (error) {
          // 404: the server restarted and the import is gone
          if (axios.isAxiosError(error) && error.response?.status === 404) {
            setLoadError(messages.interrupted);
            break;
          }
          if (++failedPolls >= POLL_ATTEMPTS) {
            throw error;
          }
          await sleep(POLL_INTERVAL_MS);
          continue;
        }
        if (status.state === 'done') {
          setList(status.result);
          // Nothing starts selected, so a long list can't be sent to Radarr
          // with a single click
          setSelected(new Set());
          break;
        }
        if (status.state === 'failed') {
          setLoadError(status.message);
          break;
        }
        setLoadProgress(status.progress);
        await sleep(POLL_INTERVAL_MS);
      }
    } catch (error) {
      setLoadError(
        axios.isAxiosError(error) &&
          (error.response?.status === 400 || error.response?.status === 409)
          ? error.response.data.message
          : messages.loaderror
      );
    } finally {
      if (mounted.current) {
        setIsLoading(false);
        setLoadProgress(undefined);
      }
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

    try {
      for (const [index, movie] of movies.entries()) {
        // Leaving the page stops sending the rest
        if (!mounted.current) {
          return;
        }
        setProgress({ done: index, total: movies.length });
        let ok = false;
        let available = false;
        try {
          await axios.post('/api/v1/request', {
            mediaId: movie.tmdbId,
            mediaType: 'movie',
          });
          ok = true;
        } catch (error) {
          // 409: someone requested it meanwhile, or Radarr already has it
          if (axios.isAxiosError(error) && error.response?.status === 409) {
            ok = true;
            available = /already available/i.test(
              error.response.data?.message ?? ''
            );
          }
        }

        if (ok) {
          succeeded.add(movie.tmdbId);
          // Flip the poster to "On the way" (or "Available") right away
          setList(
            (current) =>
              current && {
                ...current,
                results: current.results.map((m) =>
                  m.tmdbId === movie.tmdbId ? markRequested(m, available) : m
                ),
              }
          );
          setSelected((current) => {
            const next = new Set(current);
            next.delete(movie.tmdbId);
            return next;
          });
        } else {
          failed += 1;
        }
      }
    } finally {
      if (mounted.current) {
        setProgress(undefined);
      }

      if (succeeded.size > 0) {
        mutate(
          (key) =>
            typeof key === 'string' &&
            (key.startsWith('/api/v1/request') ||
              key.startsWith('/api/v1/search') ||
              key.startsWith('$inf$/api/v1/search') ||
              key.startsWith('/api/v1/movie/'))
        );
      }
    }

    if (!mounted.current) {
      return;
    }

    if (succeeded.size > 0) {
      addToast(
        <span>
          {formatMessage(
            succeeded.size === 1 ? messages.requestedone : messages.requested,
            {
              count: succeeded.size,
              strong: (msg: React.ReactNode) => <strong>{msg}</strong>,
            }
          )}
        </span>,
        { appearance: 'success', autoDismiss: true }
      );
    }
    if (failed > 0) {
      addToast(
        formatMessage(
          failed === 1 ? messages.requestfailedone : messages.requestfailed,
          { count: failed }
        ),
        {
          appearance: 'error',
          autoDismiss: true,
        }
      );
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
        <div
          className="mt-12 flex max-w-md flex-col gap-3 text-gray-400"
          aria-live="polite"
        >
          {loadProgress ? (
            <>
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {formatMessage(messages.step, {
                  step: stageOrder.indexOf(loadProgress.stage) + 1,
                })}
              </div>
              <p className="text-gray-200">
                {loadProgress.total === 0
                  ? messages.stagestart
                  : formatMessage(stageMessage[loadProgress.stage], {
                      // A page counts while it loads; films once they're done
                      done:
                        loadProgress.stage === 'pages'
                          ? Math.min(loadProgress.done + 1, loadProgress.total)
                          : loadProgress.done,
                      total: loadProgress.total,
                    })}
              </p>
              <ProgressBar percent={overallPercent(loadProgress)} />
            </>
          ) : (
            <div className="h-10 self-start">
              <SmallLoadingSpinner />
            </div>
          )}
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
                {formatMessage(
                  list.results.length === 1
                    ? messages.moviesone
                    : messages.movies,
                  {
                    count: list.results.length,
                  }
                )}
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

          {progress && (
            <div
              className="mb-6 flex max-w-md flex-col gap-2"
              aria-live="polite"
            >
              <p className="text-sm text-gray-200">
                {formatMessage(messages.requestingtitle, {
                  done: progress.done,
                  total: progress.total,
                })}
              </p>
              <ProgressBar
                percent={Math.round((progress.done / progress.total) * 100)}
              />
            </div>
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
                {formatMessage(
                  list.unmatched.length === 1
                    ? messages.unmatchedone
                    : messages.unmatched,
                  { count: list.unmatched.length }
                )}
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
