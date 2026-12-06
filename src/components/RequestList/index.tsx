import Button from '@app/components/Common/Button';
import Header from '@app/components/Common/Header';
import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import RequestPoster from '@app/components/Home/RequestPoster';
import RequestItem from '@app/components/RequestList/RequestItem';
import { useUpdateQueryParams } from '@app/hooks/useUpdateQueryParams';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import ErrorPage from '@app/pages/_error';
import { formatMessage } from '@app/utils/formatMessage';
import { requestStateMessages } from '@app/utils/requestState';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/solid';
import { MediaStatus } from '@server/constants/media';
import type { RequestResultsResponse } from '@server/interfaces/api/requestInterfaces';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef } from 'react';
import useSWR from 'swr';

const messages = {
  requests: 'Requests',
  nothingyet: 'Nothing requested yet.',
  nothinginfilter: 'Nothing is {state} right now.',
  showall: 'Show all requests',
  unableToConnect:
    'Unable to connect to {services}. Some information may be unavailable.',
};

// The server filters that match the three states in src/utils/requestState.ts
const filters = [
  { value: 'all', label: globalMessages.all },
  { value: 'ready', label: requestStateMessages.available },
  { value: 'ontheway', label: requestStateMessages.onTheWay },
  { value: 'problem', label: requestStateMessages.problem },
] as const;

type Filter = (typeof filters)[number]['value'];

const PAGE_SIZE = 24;

const RequestList = () => {
  const router = useRouter();
  const { user } = useUser({
    id: Number(router.query.userId),
  });
  const { hasPermission } = useUser();
  const canManage = hasPermission(Permission.MANAGE_REQUESTS);

  const currentFilter: Filter =
    filters.find((f) => f.value === router.query.filter)?.value ?? 'all';
  const page = Math.max(1, Number(router.query.page) || 1);
  const pageIndex = page - 1;
  const updateQueryParams = useUpdateQueryParams({ page: page.toString() });
  const sawDownload = useRef(false);

  useEffect(() => {
    sawDownload.current = false;
  }, [currentFilter, page, router.query.userId]);

  const {
    data,
    error,
    mutate: revalidate,
  } = useSWR<RequestResultsResponse>(
    `/api/v1/request?take=${PAGE_SIZE}&skip=${
      pageIndex * PAGE_SIZE
    }&filter=${currentFilter}${
      router.query.userId ? `&requestedBy=${router.query.userId}` : ''
    }`,
    {
      // Keep download progress fresh while anything on the page is downloading,
      // and until the movie turns available after the queue empties.
      refreshInterval: (latest) => {
        const hasDownloads =
          latest?.results.some(
            (r) => (r.media.downloadStatus ?? []).length > 0
          ) ?? false;
        if (hasDownloads) {
          sawDownload.current = true;
          return 15000;
        }
        return sawDownload.current &&
          latest?.results.some((r) => r.media.status === MediaStatus.PROCESSING)
          ? 15000
          : 0;
      },
    }
  );

  if (!data && !error) {
    return <LoadingSpinner />;
  }

  if (!data) {
    return <ErrorPage statusCode={500} />;
  }

  const hasNextPage = data.pageInfo.pages > pageIndex + 1;
  const hasPrevPage = pageIndex > 0;

  const setFilter = (filter: Filter) =>
    router.replace(
      {
        pathname: router.pathname,
        query: {
          ...(router.query.userId ? { userId: router.query.userId } : {}),
          ...(filter !== 'all' ? { filter } : {}),
        },
      },
      undefined,
      { shallow: true }
    );

  return (
    <>
      <PageTitle
        title={[
          messages.requests,
          router.query.userId ? user?.displayName : '',
        ]}
      />
      <div className="mb-6 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <Header
          subtext={
            router.query.userId ? (
              <Link href={`/users/${user?.id}`} className="hover:underline">
                {user?.displayName}
              </Link>
            ) : (
              ''
            )
          }
        >
          {messages.requests}
        </Header>
        <div className="flex flex-wrap gap-2">
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setFilter(filter.value)}
              aria-pressed={currentFilter === filter.value}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition duration-150 ${
                currentFilter === filter.value
                  ? 'bg-gray-200 text-gray-900'
                  : 'bg-gray-800 text-gray-300 ring-1 ring-gray-700 hover:bg-gray-700'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {data.radarrUnreachable && canManage && (
        <div className="service-error-banner">
          <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
          <span>
            {formatMessage(messages.unableToConnect, {
              services: 'Radarr',
            })}
          </span>
        </div>
      )}

      {data.results.length === 0 ? (
        <div className="flex w-full flex-col items-center justify-center gap-3 py-24 text-center">
          <span className="font-serif text-2xl text-gray-200">
            {currentFilter === 'all'
              ? messages.nothingyet
              : formatMessage(messages.nothinginfilter, {
                  state:
                    requestStateMessages[
                      currentFilter === 'ready'
                        ? 'available'
                        : currentFilter === 'ontheway'
                          ? 'onTheWay'
                          : 'problem'
                    ].toLowerCase(),
                })}
          </span>
          {currentFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="text-sm font-medium text-gray-400 hover:text-gray-100"
            >
              {messages.showall}
            </button>
          )}
        </div>
      ) : canManage ? (
        data.results.map((request) => (
          <div className="py-2" key={`request-list-${request.id}`}>
            <RequestItem
              request={request}
              revalidateList={() => revalidate()}
            />
          </div>
        ))
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
          {data.results.map((request) => (
            <li key={`request-${request.id}`}>
              <RequestPoster request={request} />
            </li>
          ))}
        </ul>
      )}

      {(hasPrevPage || hasNextPage) && (
        <nav className="mt-6 flex justify-center gap-2" aria-label="Pagination">
          <Button
            disabled={!hasPrevPage}
            onClick={() => updateQueryParams('page', (page - 1).toString())}
          >
            <ChevronLeftIcon />
            <span>{globalMessages.previous}</span>
          </Button>
          <Button
            disabled={!hasNextPage}
            onClick={() => updateQueryParams('page', (page + 1).toString())}
          >
            <span>{globalMessages.next}</span>
            <ChevronRightIcon />
          </Button>
        </nav>
      )}
    </>
  );
};

export default RequestList;
