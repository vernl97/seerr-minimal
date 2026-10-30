import Button from '@app/components/Common/Button';
import CachedImage from '@app/components/Common/CachedImage';
import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import ManageSlideOver from '@app/components/ManageSlideOver';
import RequestButton from '@app/components/RequestButton';
import StatusBadge from '@app/components/StatusBadge';
import useSettings from '@app/hooks/useSettings';
import { Permission, useUser } from '@app/hooks/useUser';
import ErrorPage from '@app/pages/_error';
import defineMessages from '@app/utils/defineMessages';
import { refreshIntervalHelper } from '@app/utils/refreshIntervalHelper';
import { CogIcon, PlayIcon } from '@heroicons/react/24/outline';
import { MediaStatus } from '@server/constants/media';
import type { MovieDetails as MovieDetailsType } from '@server/models/Movie';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

const messages = defineMessages('components.MovieDetails', {
  overview: 'Overview',
  runtime: '{minutes} min',
  overviewunavailable: 'Overview unavailable.',
  managemovie: 'Manage',
  watchtrailer: 'Trailer',
  details: 'Details',
  status: 'Status',
  releasedate: 'Release date',
  runtimeLabel: 'Runtime',
  originallanguage: 'Original language',
  originaltitle: 'Original title',
  budget: 'Budget',
  revenue: 'Revenue',
  studios: 'Studios',
  countries: 'Countries',
  directedby: 'Directed by',
  writtenby: 'Written by',
  starring: 'Starring',
  rating: 'TMDB rating',
});

interface MovieDetailsProps {
  movie?: MovieDetailsType;
}

const MovieDetails = ({ movie }: MovieDetailsProps) => {
  const settings = useSettings();
  const { hasPermission } = useUser();
  const router = useRouter();
  const intl = useIntl();
  const [showManager, setShowManager] = useState(false);

  const {
    data,
    error,
    mutate: revalidate,
  } = useSWR<MovieDetailsType>(`/api/v1/movie/${router.query.movieId}`, {
    fallbackData: movie,
    refreshInterval: refreshIntervalHelper(
      {
        downloadStatus: movie?.mediaInfo?.downloadStatus,
        downloadStatus4k: movie?.mediaInfo?.downloadStatus4k,
      },
      15000
    ),
  });

  useEffect(() => {
    if (router.query.manage === '1') {
      setShowManager(true);
      router.replace({
        pathname: router.pathname,
        query: { movieId: router.query.movieId },
      });
    }
  }, [router, router.query.manage]);

  if (!data && !error) {
    return <LoadingSpinner />;
  }

  if (!data) {
    return <ErrorPage statusCode={404} />;
  }

  const crewNames = (jobs: string[]) =>
    [
      ...new Set(
        data.credits.crew
          .filter((person) => jobs.includes(person.job))
          .map((person) => person.name)
      ),
    ]
      .slice(0, 3)
      .join(', ');

  const directors = crewNames(['Director']);
  const writers = crewNames(['Screenplay', 'Writer', 'Story']);
  const cast = data.credits.cast
    .slice(0, 6)
    .map((person) => person.name)
    .join(', ');

  const trailer = data.relatedVideos
    ?.filter((video) => video.type === 'Trailer' && video.url)
    .sort((a, b) => b.size - a.size)[0];

  const currency = (value: number) =>
    intl.formatNumber(value, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    });

  const facts: [string, string][] = (
    [
      [
        intl.formatMessage(messages.releasedate),
        data.releaseDate
          ? intl.formatDate(data.releaseDate, {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              timeZone: 'UTC',
            })
          : '',
      ],
      [
        intl.formatMessage(messages.runtimeLabel),
        data.runtime
          ? intl.formatMessage(messages.runtime, { minutes: data.runtime })
          : '',
      ],
      [intl.formatMessage(messages.status), data.status],
      [
        intl.formatMessage(messages.originaltitle),
        data.originalTitle !== data.title ? data.originalTitle : '',
      ],
      [
        intl.formatMessage(messages.originallanguage),
        data.spokenLanguages.find(
          (lang) => lang.iso_639_1 === data.originalLanguage
        )?.name ?? data.originalLanguage.toUpperCase(),
      ],
      [
        intl.formatMessage(messages.rating),
        data.voteCount > 0 ? `${data.voteAverage.toFixed(1)} / 10` : '',
      ],
      [
        intl.formatMessage(messages.budget),
        data.budget > 0 ? currency(data.budget) : '',
      ],
      [
        intl.formatMessage(messages.revenue),
        data.revenue > 0 ? currency(data.revenue) : '',
      ],
      [
        intl.formatMessage(messages.studios),
        data.productionCompanies
          .slice(0, 3)
          .map((company) => company.name)
          .join(', '),
      ],
      [
        intl.formatMessage(messages.countries),
        data.productionCountries.map((country) => country.name).join(', '),
      ],
    ] as [string, string][]
  ).filter(([, value]) => !!value);

  const canManage =
    hasPermission(Permission.MANAGE_REQUESTS) &&
    !!data.mediaInfo &&
    (data.mediaInfo.status !== MediaStatus.UNKNOWN ||
      data.mediaInfo.status4k !== MediaStatus.UNKNOWN);

  return (
    <div className="relative">
      <PageTitle title={data.title} />
      <ManageSlideOver
        data={data}
        onClose={() => {
          setShowManager(false);
          router.replace({
            pathname: router.pathname,
            query: { movieId: router.query.movieId },
          });
        }}
        revalidate={() => revalidate()}
        show={showManager}
      />

      {data.backdropPath && (
        <div className="absolute inset-x-0 top-0 -z-10 -mx-4 h-[30rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)] sm:-mx-8 lg:mx-0 lg:rounded-t-2xl">
          <CachedImage
            type="tmdb"
            alt=""
            src={`https://image.tmdb.org/t/p/w1920_and_h800_multi_faces${data.backdropPath}`}
            fill
            priority
            style={{ objectFit: 'cover' }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-gray-900/70 to-gray-900/20" />
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 pt-32 sm:pt-40 lg:grid-cols-12 lg:gap-10">
        <div className="mx-auto w-44 sm:w-56 lg:col-span-3 lg:mx-0 lg:w-full">
          <div className="relative aspect-[2/3] overflow-hidden rounded-xl shadow-2xl ring-1 ring-gray-700">
            <CachedImage
              type="tmdb"
              src={
                data.posterPath
                  ? `https://image.tmdb.org/t/p/w600_and_h900_bestv2${data.posterPath}`
                  : '/images/seerr_poster_not_found.png'
              }
              alt=""
              fill
              priority
              style={{ objectFit: 'cover' }}
            />
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="mb-3 flex flex-wrap gap-2">
            <StatusBadge
              status={data.mediaInfo?.status}
              downloadItem={data.mediaInfo?.downloadStatus}
              title={data.title}
              inProgress={(data.mediaInfo?.downloadStatus ?? []).length > 0}
              tmdbId={data.mediaInfo?.tmdbId}
              serviceUrl={data.mediaInfo?.serviceUrl}
            />
            {settings.currentSettings.movie4kEnabled &&
              hasPermission(
                [
                  Permission.MANAGE_REQUESTS,
                  Permission.REQUEST_4K,
                  Permission.REQUEST_4K_MOVIE,
                ],
                { type: 'or' }
              ) && (
                <StatusBadge
                  status={data.mediaInfo?.status4k}
                  downloadItem={data.mediaInfo?.downloadStatus4k}
                  title={data.title}
                  is4k
                  inProgress={
                    (data.mediaInfo?.downloadStatus4k ?? []).length > 0
                  }
                  tmdbId={data.mediaInfo?.tmdbId}
                  serviceUrl={data.mediaInfo?.serviceUrl4k}
                />
              )}
          </div>
          <h1
            className="font-serif text-4xl font-medium leading-tight text-gray-100 sm:text-5xl"
            style={{ fontVariationSettings: "'SOFT' 50" }}
            data-testid="media-title"
          >
            {data.title}{' '}
            {data.releaseDate && (
              <span className="font-normal italic text-gray-400">
                ({data.releaseDate.slice(0, 4)})
              </span>
            )}
          </h1>
          <p className="mt-3 text-gray-400">
            {[
              data.runtime &&
                intl.formatMessage(messages.runtime, { minutes: data.runtime }),
              data.genres.map((genre) => genre.name).join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 [&>*]:!ml-0">
            <RequestButton
              media={data.mediaInfo}
              tmdbId={data.id}
              onUpdate={() => revalidate()}
            />
            {trailer?.url && (
              <Button
                as="a"
                href={trailer.url}
                target="_blank"
                rel="noreferrer"
                buttonType="ghost"
              >
                <PlayIcon className="mr-2 h-5 w-5" />
                <span>{intl.formatMessage(messages.watchtrailer)}</span>
              </Button>
            )}
            {canManage && (
              <Button buttonType="ghost" onClick={() => setShowManager(true)}>
                <CogIcon className="mr-2 h-5 w-5" />
                <span>{intl.formatMessage(messages.managemovie)}</span>
              </Button>
            )}
          </div>

          {data.tagline && (
            <p className="mt-10 font-serif text-xl italic text-gray-300">
              {data.tagline}
            </p>
          )}
          <h2 className="mt-6 text-sm font-semibold uppercase tracking-wider text-gray-500">
            {intl.formatMessage(messages.overview)}
          </h2>
          <p className="mt-2 max-w-prose text-lg leading-relaxed text-gray-300">
            {data.overview || intl.formatMessage(messages.overviewunavailable)}
          </p>

          <dl className="mt-8 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {directors && (
              <div>
                <dt className="text-sm text-gray-500">
                  {intl.formatMessage(messages.directedby)}
                </dt>
                <dd className="font-medium text-gray-200">{directors}</dd>
              </div>
            )}
            {writers && (
              <div>
                <dt className="text-sm text-gray-500">
                  {intl.formatMessage(messages.writtenby)}
                </dt>
                <dd className="font-medium text-gray-200">{writers}</dd>
              </div>
            )}
            {cast && (
              <div className="sm:col-span-2">
                <dt className="text-sm text-gray-500">
                  {intl.formatMessage(messages.starring)}
                </dt>
                <dd className="font-medium text-gray-200">{cast}</dd>
              </div>
            )}
          </dl>
        </div>

        {facts.length > 0 && (
          <aside className="lg:col-span-3">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">
              {intl.formatMessage(messages.details)}
            </h2>
            <dl className="divide-y divide-gray-800 rounded-xl border border-gray-800 bg-gray-950/40">
              {facts.map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 px-4 py-3 text-sm"
                >
                  <dt className="text-gray-400">{label}</dt>
                  <dd className="text-right font-medium text-gray-200">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        )}
      </div>
    </div>
  );
};

export default MovieDetails;
