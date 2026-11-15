import TitleCard from '@app/components/TitleCard';
import useVerticalScroll from '@app/hooks/useVerticalScroll';
import globalMessages from '@app/i18n/globalMessages';
import type { MovieResult } from '@server/models/Search';

type ListViewProps = {
  items?: MovieResult[];
  isEmpty?: boolean;
  isLoading?: boolean;
  isReachingEnd?: boolean;
  onScrollBottom: () => void;
};

const ListView = ({
  items,
  isEmpty,
  isLoading,
  onScrollBottom,
  isReachingEnd,
}: ListViewProps) => {
  useVerticalScroll(onScrollBottom, !isLoading && !isEmpty && !isReachingEnd);

  return (
    <>
      {isEmpty && (
        <div className="mt-32 w-full text-center text-2xl text-gray-400">
          {globalMessages.noresults}
        </div>
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
        {items?.map((title, index) => (
          <li key={`${title.id}-${index}`}>
            <TitleCard
              id={title.id}
              image={title.posterPath}
              title={title.title}
              year={title.releaseDate}
              media={title.mediaInfo}
            />
          </li>
        ))}
        {isLoading &&
          !isReachingEnd &&
          [...Array(20)].map((_item, i) => (
            <li key={`placeholder-${i}`}>
              <TitleCard.Placeholder />
            </li>
          ))}
      </ul>
    </>
  );
};

export default ListView;
