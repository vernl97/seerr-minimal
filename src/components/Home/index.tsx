import CachedImage from '@app/components/Common/CachedImage';
import PageTitle from '@app/components/Common/PageTitle';
import RequestPoster, {
  requestState,
  type RequestState,
} from '@app/components/Home/RequestPoster';
import RequestCard from '@app/components/RequestCard';
import { Permission, useUser } from '@app/hooks/useUser';
import defineMessages from '@app/utils/defineMessages';
import { MagnifyingGlassIcon } from '@heroicons/react/24/solid';
import type { RequestResultsResponse } from '@server/interfaces/api/requestInterfaces';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

const messages = defineMessages('components.Home', {
  home: 'Home',
  greeting: 'What are we watching next?',
  greetingName: 'What are we watching next, {name}?',
  searchhint:
    'Search for a movie, open it and hit request. It shows up below once Radarr has it.',
  searchplaceholder: 'Search movies…',
  search: 'Search',
  awaitingapproval: 'Waiting for approval',
  myrequests: 'Your requests',
  viewall: 'View all',
  norequests: 'Nothing requested yet.',
  norequestshint: 'Search for a movie above to make your first request.',
  statavailable: 'Ready to watch',
  statontheway: 'On the way',
  statpending: 'Waiting for approval',
  statproblem: 'Declined or failed',
});

const stats: {
  state: RequestState;
  message: keyof typeof messages;
  color: string;
}[] = [
  { state: 'available', message: 'statavailable', color: 'text-indigo-400' },
  { state: 'onTheWay', message: 'statontheway', color: 'text-orange-400' },
  { state: 'pending', message: 'statpending', color: 'text-gray-300' },
  { state: 'problem', message: 'statproblem', color: 'text-purple-400' },
];

const sectionHeading =
  'font-serif text-2xl font-medium text-gray-200 sm:text-3xl';

const Home = () => {
  const intl = useIntl();
  const router = useRouter();
  const { user, hasPermission } = useUser();
  const [query, setQuery] = useState('');
  const canManage = hasPermission(Permission.MANAGE_REQUESTS);

  const { data: backdrops } = useSWR<string[]>('/api/v1/backdrops', {
    revalidateOnFocus: false,
  });
  const { data: pending } = useSWR<RequestResultsResponse>(
    canManage
      ? '/api/v1/request?filter=pending&take=6&sort=added&skip=0'
      : null,
    { revalidateOnMount: true }
  );
  const { data: requests } = useSWR<RequestResultsResponse>(
    user
      ? `/api/v1/request?filter=all&take=100&sort=added&skip=0&requestedBy=${user.id}`
      : null,
    { revalidateOnMount: true }
  );

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      router.push({ pathname: '/search', query: { query: query.trim() } });
    }
  };

  const backdrop = backdrops?.[0];
  const stateCounts = (requests?.results ?? []).reduce(
    (counts, request) => {
      counts[requestState(request)] += 1;
      return counts;
    },
    { available: 0, onTheWay: 0, pending: 0, problem: 0 } as Record<
      RequestState,
      number
    >
  );

  return (
    <>
      <PageTitle title={intl.formatMessage(messages.home)} />

      <section className="relative -mx-4 mt-2 overflow-hidden px-4 py-12 sm:-mx-8 sm:rounded-2xl sm:px-12 sm:py-16 lg:mx-0 lg:py-20">
        {backdrop && (
          <div className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
            <CachedImage
              type="tmdb"
              alt=""
              src={`https://image.tmdb.org/t/p/w1920_and_h800_multi_faces${backdrop}`}
              fill
              priority
              style={{ objectFit: 'cover' }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-gray-900 via-gray-900/85 to-gray-900/40" />
            <div className="absolute inset-0 bg-gradient-to-t from-gray-900 to-transparent" />
          </div>
        )}
        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="max-w-2xl">
            <h1
              className="font-serif text-4xl font-medium leading-tight text-gray-200 sm:text-5xl"
              style={{ fontVariationSettings: "'SOFT' 50" }}
            >
              {user?.displayName
                ? intl.formatMessage(messages.greetingName, {
                    name: user.displayName.split(' ')[0],
                  })
                : intl.formatMessage(messages.greeting)}
            </h1>
            <p className="mt-4 text-lg text-gray-400">
              {intl.formatMessage(messages.searchhint)}
            </p>
            <form
              onSubmit={submitSearch}
              className="mt-8 flex flex-col gap-3 sm:flex-row"
            >
              <label htmlFor="home_search" className="sr-only">
                {intl.formatMessage(messages.search)}
              </label>
              <div className="relative flex-1">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input
                  id="home_search"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={intl.formatMessage(messages.searchplaceholder)}
                  className="block w-full rounded-xl border border-gray-600 bg-gray-900/80 py-4 pl-12 pr-4 text-lg text-gray-100 placeholder-gray-500 focus:border-indigo-400 focus:outline-none focus:ring-0"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-gray-200 px-6 py-4 text-lg font-semibold text-gray-900 shadow-key transition duration-150 hover:bg-gray-100 active:translate-y-0.5 active:shadow-key-pressed"
              >
                {intl.formatMessage(messages.search)}
              </button>
            </form>
          </div>
          {!!requests?.results.length && (
            <dl className="grid grid-cols-2 gap-3">
              {stats.map((stat) => (
                <div
                  key={stat.state}
                  className="rounded-xl border border-gray-700/70 bg-gray-900/70 px-4 py-3 backdrop-blur"
                >
                  <dt className="text-sm text-gray-400">
                    {intl.formatMessage(messages[stat.message])}
                  </dt>
                  <dd
                    className={`font-serif text-3xl font-medium ${stat.color}`}
                  >
                    {stateCounts[stat.state]}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>

      {canManage && pending && pending.results.length > 0 && (
        <section className="mt-12">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className={sectionHeading}>
              {intl.formatMessage(messages.awaitingapproval)}
              <span className="ml-3 align-middle font-sans text-base font-semibold text-orange-400">
                {pending.pageInfo.results}
              </span>
            </h2>
            <Link
              href="/requests?filter=pending"
              className="text-sm font-medium text-gray-400 hover:text-gray-100"
            >
              {intl.formatMessage(messages.viewall)} →
            </Link>
          </div>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {pending.results.map((request) => (
              <li key={`pending-${request.id}`}>
                <RequestCard request={request} fluid />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <h2 className={sectionHeading}>
            {intl.formatMessage(messages.myrequests)}
          </h2>
          {!!requests?.results.length && (
            <Link
              href="/requests?filter=all"
              className="text-sm font-medium text-gray-400 hover:text-gray-100"
            >
              {intl.formatMessage(messages.viewall)} →
            </Link>
          )}
        </div>
        {!requests ? (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
            {[...Array(6)].map((_, i) => (
              <li key={`placeholder-${i}`}>
                <div className="aspect-[2/3] animate-pulse rounded-xl bg-gray-800" />
              </li>
            ))}
          </ul>
        ) : requests.results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-700 px-6 py-12 text-center">
            <p className="font-serif text-xl text-gray-200">
              {intl.formatMessage(messages.norequests)}
            </p>
            <p className="mt-2 text-gray-400">
              {intl.formatMessage(messages.norequestshint)}
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
            {requests.results.slice(0, 24).map((request) => (
              <li key={`request-${request.id}`}>
                <RequestPoster request={request} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

export default Home;
