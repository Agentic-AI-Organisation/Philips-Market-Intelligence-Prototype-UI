import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';

import type { ChatSource } from '~/api/client';
import {
  CARD_SOURCE_GROUPS,
  SOURCE_GROUP_LABEL,
  sourceGroup,
} from '~/utils/chatSources';

import { SourceDetails } from './SourceDetails';
import { SOURCE_GROUP_ICON } from './sourceGroupIcons';

const EDGE = 8;
const GAP = 4;
/** Time to move the mouse from the chip into the card. */
const HIDE_DELAY_MS = 150;

/**
 * One chip at the end of a paragraph, bullet group or table, standing for
 * the sources that part of the answer used (a [[src:…]] token). Shows the
 * source-type icons and a count, never citation numbers.
 *
 * Hover or focus previews the card. A click, tap or Enter keeps it open and
 * moves focus into it so its links can be reached by keyboard. Escape, a
 * click outside, or focus leaving closes it. The card is portalled and
 * fixed-positioned so the chat's scroll container never clips it.
 */
export function SourceChip({ sources }: { sources: ChatSource[] }) {
  const chipRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Opened by click/tap/Enter: stays until dismissed, not on mouse-out. */
  const pinned = useRef(false);
  const focusCardOnOpen = useRef(false);
  const cardId = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const cancelHide = useCallback(() => clearTimeout(hideTimer.current), []);
  const show = useCallback(() => {
    cancelHide();
    setOpen(true);
  }, [cancelHide]);
  const close = useCallback(() => {
    cancelHide();
    pinned.current = false;
    setOpen(false);
    setPos(null);
  }, [cancelHide]);
  const hideSoon = useCallback(() => {
    cancelHide();
    if (pinned.current) return;
    hideTimer.current = setTimeout(close, HIDE_DELAY_MS);
  }, [cancelHide, close]);

  useEffect(() => cancelHide, [cancelHide]);

  // Below the chip, or above it when there's no room below; kept on screen.
  useLayoutEffect(() => {
    const chip = chipRef.current;
    const card = cardRef.current;
    if (!open || !chip || !card) return;
    const r = chip.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const { offsetWidth: w, offsetHeight: h } = card;
    const left = Math.max(EDGE, Math.min(r.left, vw - w - EDGE));
    const below = r.bottom + GAP;
    const above = r.top - GAP - h;
    const top = below + h > vh - EDGE && above >= EDGE ? above : below;
    setPos((prev) =>
      prev && prev.left === left && prev.top === top ? prev : { left, top }
    );
    if (focusCardOnOpen.current) {
      focusCardOnOpen.current = false;
      card.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const hadFocus = cardRef.current?.contains(document.activeElement);
      close();
      if (hadFocus) chipRef.current?.focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        chipRef.current?.contains(target) ||
        cardRef.current?.contains(target)
      )
        return;
      close();
    };
    // The card would float away from its chip; scrolling the card's own
    // list is fine.
    const onScroll = (e: Event) => {
      if (cardRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('scroll', onScroll, { capture: true });
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (open && pinned.current) {
      close();
      return;
    }
    pinned.current = true;
    // detail 0 = keyboard (Enter/Space): take focus into the card.
    focusCardOnOpen.current = e.detail === 0;
    show();
    if (open && focusCardOnOpen.current) {
      focusCardOnOpen.current = false;
      cardRef.current?.focus();
    }
  };

  // Focus leaving both chip and card closes it, pinned or not.
  const onBlur = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (
      next &&
      (chipRef.current?.contains(next) || cardRef.current?.contains(next))
    )
      return;
    if (pinned.current && !next) return; // e.g. clicked a non-focusable spot inside
    close();
  };

  if (sources.length === 0) return null;

  const groups = CARD_SOURCE_GROUPS.map((group) => ({
    group,
    items: sources.filter((s) => sourceGroup(s) === group),
  })).filter((g) => g.items.length > 0);
  const count = `${sources.length} ${sources.length === 1 ? 'source' : 'sources'}`;
  const summary = groups.map((g) => SOURCE_GROUP_LABEL[g.group]).join(', ');

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        aria-label={`${count}: ${summary}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        onFocus={show}
        onBlur={onBlur}
        onClick={onClick}
        className="chat-source-chip ml-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-brand-100 bg-brand-50 px-1.5 py-0.5 align-middle text-[11px] font-medium leading-none text-brand-700 transition-colors hover:bg-brand-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        {groups.map(({ group }) => {
          const Icon = SOURCE_GROUP_ICON[group];
          return <Icon key={group} size={11} aria-hidden="true" />;
        })}
        <span>{count}</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={cardRef}
            id={cardId}
            role="dialog"
            aria-label={`Sources for this part of the answer (${count})`}
            tabIndex={-1}
            onMouseEnter={cancelHide}
            onMouseLeave={hideSoon}
            onBlur={onBlur}
            style={{
              left: pos?.left ?? EDGE,
              top: pos?.top ?? 0,
              maxWidth: `calc(100vw - ${EDGE * 2}px)`,
              // Hidden for the one frame before it's measured and placed.
              visibility: pos ? 'visible' : 'hidden',
            }}
            // Above dialogs (z-600), like the citation tooltip.
            className="fixed z-[700] max-h-72 w-80 space-y-2.5 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2.5 text-xs leading-snug shadow-lg outline-hidden"
          >
            {groups.map(({ group, items }) => {
              const Icon = SOURCE_GROUP_ICON[group];
              return (
                <section key={group}>
                  <h4 className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-gray-500">
                    <Icon size={12} aria-hidden="true" />
                    {SOURCE_GROUP_LABEL[group]}
                  </h4>
                  <ul className="space-y-1.5 pl-[18px]">
                    {items.map((source) => (
                      <li key={source.index}>
                        <SourceDetails source={source} onNavigate={close} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
