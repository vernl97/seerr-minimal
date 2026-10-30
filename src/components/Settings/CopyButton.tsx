import Tooltip from '@app/components/Common/Tooltip';
import useToasts from '@app/hooks/useToasts';
import { ClipboardDocumentIcon } from '@heroicons/react/24/solid';
import type React from 'react';

type CopyButtonProps = {
  textToCopy: string;
  disabled?: boolean;
  toastMessage?: string;

  tooltipContent?: React.ReactNode;
};

const CopyButton = ({
  textToCopy,
  disabled,
  toastMessage,
  tooltipContent,
}: CopyButtonProps) => {
  const { addToast } = useToasts();

  const copy = async () => {
    await navigator.clipboard.writeText(textToCopy);
    if (toastMessage) {
      addToast(toastMessage, {
        appearance: 'info',
        autoDismiss: true,
      });
    }
  };

  return (
    <Tooltip content={tooltipContent}>
      <button
        onClick={(e) => {
          e.preventDefault();
          void copy();
        }}
        className="input-action"
        type="button"
        disabled={disabled}
      >
        <ClipboardDocumentIcon />
      </button>
    </Tooltip>
  );
};

export default CopyButton;
