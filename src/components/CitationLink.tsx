import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { CITATION_TOOLTIP_ATTR, displayUrl } from '~/utils/citationLink';

const EDGE = 8;
/** Time to move the mouse from the badge into the tooltip. */
const HIDE_DELAY_MS = 150;
/**
 * A citation badge that links to its source, with a small hover/focus
 * tooltip: the source category (when there is one) and the link (cut to a
 * fixed length), itself clickable. The tooltip stays open while the mouse
 * moves into it. Portalled and fixed-positioned so dialogs and scroll
 * containers never clip it.
 */
export function CitationLink({
  url,
  label,
  className,
  children,
}: {
  url: string;
  /** Source category, e.g. "External research: News Mentions". */
  label?: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Badge centre and bottom; null = hidden. */
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  const cancelHide = useCallback(() => clearTimeout(hideTimer.current), []);
  const show = useCallback(() => {
    cancelHide();
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setAnchor((prev) => {
      const next = { x: r.left + r.width / 2, y: r.bottom + 4 };
      if (prev && prev.x === next.x && prev.y === next.y) return prev;
      setLeft(null);
      return next;
    });
  }, [cancelHide]);
  const hideNow = useCallback(() => {
    cancelHide();
    setAnchor(null);
  }, [cancelHide]);
  const hideSoon = useCallback(() => {
    cancelHide();
    hideTimer.current = setTimeout(() => setAnchor(null), HIDE_DELAY_MS);
  }, [cancelHide]);

  useEffect(() => cancelHide, [cancelHide]);

  // Centre it under the badge once it has rendered (its width depends on
  // the text), kept inside the screen.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!anchor || !tip) return;
    const viewport = document.documentElement.clientWidth || window.innerWidth;
    const width = tip.offsetWidth;
    setLeft(
      Math.max(EDGE, Math.min(anchor.x - width / 2, viewport - width - EDGE))
    );
  }, [anchor]);

  // A scroll would leave it floating away from its badge; Escape closes it.
  useEffect(() => {
    if (!anchor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideNow();
    };
    document.addEventListener('scroll', hideNow, { capture: true });
    window.addEventListener('resize', hideNow);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('scroll', hideNow, { capture: true });
      window.removeEventListener('resize', hideNow);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor, hideNow]);

  return (
    <>
      <a
        ref={ref}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label ? `${label}: ${url}` : url}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        onFocus={show}
        onBlur={hideSoon}
        className={className}
      >
        {children}
      </a>
      {anchor &&
        createPortal(
          <span
            ref={tipRef}
            role="tooltip"
            {...{ [CITATION_TOOLTIP_ATTR]: '' }}
            onMouseEnter={cancelHide}
            onMouseLeave={hideSoon}
            style={{
              left: left ?? EDGE,
              top: anchor.y,
              maxWidth: `calc(100vw - ${EDGE * 2}px)`,
              // Hidden for the one frame before it's measured and placed.
              visibility: left === null ? 'hidden' : 'visible',
            }}
            // Above dialogs (z-600) and the Accounts popover (z-90).
            className="fixed z-[700] flex flex-col whitespace-nowrap rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs leading-snug shadow-md"
          >
            {label && (
              <span className="font-medium text-gray-900">{label}</span>
            )}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={-1}
              onClick={hideNow}
              className="text-brand-600 underline decoration-brand-200 underline-offset-2 hover:text-brand-800"
            >
              {displayUrl(url)}
            </a>
          </span>,
          document.body
        )}
    </>
  );
}
