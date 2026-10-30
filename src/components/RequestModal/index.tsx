import MovieRequestModal from '@app/components/RequestModal/MovieRequestModal';
import { Transition } from '@headlessui/react';
import type { MediaStatus } from '@server/constants/media';

interface RequestModalProps {
  show: boolean;
  tmdbId: number;
  onComplete?: (newStatus: MediaStatus) => void;
  onCancel?: () => void;
  onUpdating?: (isUpdating: boolean) => void;
}

const RequestModal = ({
  show,
  tmdbId,
  onComplete,
  onUpdating,
  onCancel,
}: RequestModalProps) => {
  return (
    <Transition
      as="div"
      enter="transition-opacity duration-300"
      enterFrom="opacity-0"
      enterTo="opacity-100"
      leave="transition-opacity duration-300"
      leaveFrom="opacity-100"
      leaveTo="opacity-0"
      show={show}
    >
      <MovieRequestModal
        onComplete={onComplete}
        onCancel={onCancel}
        tmdbId={tmdbId}
        onUpdating={onUpdating}
      />
    </Transition>
  );
};

export default RequestModal;
