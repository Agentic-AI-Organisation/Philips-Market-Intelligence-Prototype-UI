// Shared by the citation badge tooltip (components/CitationLink.tsx) and
// the popovers it opens over.

/** Longest link text shown in the tooltip; longer links end in "…". */
export const MAX_URL_CHARS = 50;

/**
 * Marks the tooltip, so a popover that closes on outside clicks (the
 * Accounts table's) can treat a click on it as inside.
 */
export const CITATION_TOOLTIP_ATTR = 'data-citation-tooltip';

/** The link cut to MAX_URL_CHARS, ending in "…" when longer. */
export function displayUrl(url: string): string {
  return url.length > MAX_URL_CHARS
    ? `${url.slice(0, MAX_URL_CHARS - 1)}…`
    : url;
}

/** True when `target` is inside a citation tooltip. */
export function isInCitationTooltip(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(`[${CITATION_TOOLTIP_ATTR}]`) !== null
  );
}
