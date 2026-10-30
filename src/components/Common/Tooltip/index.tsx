import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';

type TooltipProps = {
  content: React.ReactNode;
  children: React.ReactElement<any>;
  // Keeps the tooltip open while the pointer moves onto it
  interactive?: boolean;
  className?: string;
};

const GAP = 6;
const MARGIN = 8;

const Tooltip = ({
  children,
  content,
  interactive,
  className,
}: TooltipProps) => {
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);

  const show = () => {
    window.clearTimeout(hideTimer.current);
    if (trigger) {
      setAnchor(trigger.getBoundingClientRect());
    }
  };
  const hide = () => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(
      () => setAnchor(null),
      interactive ? 100 : 0
    );
  };

  useEffect(() => {
    if (!trigger) {
      return;
    }
    const close = () => setAnchor(null);
    trigger.addEventListener('mouseenter', show);
    trigger.addEventListener('mouseleave', hide);
    trigger.addEventListener('focusin', show);
    trigger.addEventListener('focusout', hide);
    window.addEventListener('scroll', close, true);
    return () => {
      trigger.removeEventListener('mouseenter', show);
      trigger.removeEventListener('mouseleave', hide);
      trigger.removeEventListener('focusin', show);
      trigger.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', close, true);
      window.clearTimeout(hideTimer.current);
    };
  });

  // Below the trigger, flipped above when it would overflow, kept on screen
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!anchor || !tooltip) {
      return;
    }
    const { width, height } = tooltip.getBoundingClientRect();
    const below = anchor.bottom + GAP;
    const top =
      below + height > window.innerHeight - MARGIN
        ? Math.max(MARGIN, anchor.top - GAP - height)
        : below;
    const left = Math.min(
      Math.max(MARGIN, anchor.left),
      window.innerWidth - MARGIN - width
    );
    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${Math.max(MARGIN, left)}px`;
    tooltip.style.visibility = 'visible';
  }, [anchor]);

  const tooltipStyle = [
    'fixed z-50 text-sm font-normal bg-gray-800 px-2 py-1 rounded border border-gray-600 shadow text-gray-100',
  ];

  if (className) {
    tooltipStyle.push(className);
  }

  return (
    <>
      {React.cloneElement(children, { ref: setTrigger })}
      {anchor &&
        content &&
        ReactDOM.createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            className={tooltipStyle.join(' ')}
            style={{
              visibility: 'hidden',
              maxWidth: `calc(100vw - ${MARGIN * 2}px)`,
            }}
            onMouseEnter={interactive ? show : undefined}
            onMouseLeave={interactive ? hide : undefined}
          >
            {content}
          </div>,
          document.body
        )}
    </>
  );
};

export default Tooltip;
