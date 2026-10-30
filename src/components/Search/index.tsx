import Header from '@app/components/Common/Header';
import ListView from '@app/components/Common/ListView';
import PageTitle from '@app/components/Common/PageTitle';
import useDiscover from '@app/hooks/useDiscover';
import ErrorPage from '@app/pages/_error';
import type { MovieResult } from '@server/models/Search';
import { useRouter } from 'next/router';

const messages = {
  search: 'Search',
  searchresults: 'Search Results',
};

const Search = () => {
  const router = useRouter();

  const {
    isLoadingInitialData,
    isEmpty,
    isLoadingMore,
    isReachingEnd,
    titles,
    fetchMore,
    error,
  } = useDiscover<MovieResult>(`/api/v1/search`, {
    query: router.query.query,
  });

  if (error) {
    return <ErrorPage statusCode={500} />;
  }

  const hasQuery = !!router.query.query;

  return (
    <>
      <PageTitle title={messages.search} />
      <div className="mb-5 mt-1">
        <Header>{messages.searchresults}</Header>
      </div>
      <ListView
        items={hasQuery ? titles : []}
        isEmpty={!hasQuery || isEmpty}
        isLoading={
          hasQuery &&
          (isLoadingInitialData || (isLoadingMore && (titles?.length ?? 0) > 0))
        }
        isReachingEnd={!hasQuery || isReachingEnd}
        onScrollBottom={fetchMore}
      />
    </>
  );
};

export default Search;
