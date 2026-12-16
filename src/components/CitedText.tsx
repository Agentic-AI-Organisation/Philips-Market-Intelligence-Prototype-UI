import type { ReactNode } from 'react';

import type { CitationSource } from '~/utils/citations';

import { CitationLink } from './CitationLink';

const SUPERSCRIPT_MAP: Record<string, number> = {
  '¹': 1,
  '²': 2,
  '³': 3,
  '⁴': 4,
  '⁵': 5,
  '⁶': 6,
  '⁷': 7,
  '⁸': 8,
  '⁹': 9,
};

const BADGE_CLASS =
  'mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-brand-100 px-1 align-super text-[10px] font-bold text-brand-700';
const LINK_BADGE_CLASS = `${BADGE_CLASS} no-underline transition-colors hover:bg-brand-200`;

/** A source's title, when it says more than its url (e.g. a category). */
function labelOf(source: CitationSource): string | undefined {
  const title = source.title?.trim();
  return title && title !== source.url ? title : undefined;
}

/**
 * Renders cited text (see utils/citations.ts): [1], [2], unicode superscripts
 * ¹ ² and bare URLs become small lavender superscript badges linking to their
 * source; markdown links [title](url) render as plain links. Raw URL text is
 * never shown.
 */
export function CitedText({
  text,
  sources,
}: {
  text: string;
  sources: CitationSource[];
}) {
  const tokenRegex =
    /(\[(\d+)\]|([¹²³⁴⁵⁶⁷⁸⁹])|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)\]]+))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const citationIdx = match[2]
      ? parseInt(match[2], 10)
      : match[3]
        ? SUPERSCRIPT_MAP[match[3]]
        : null;

    if (citationIdx !== null) {
      const targetSource =
        sources.find((s) => s.index === citationIdx) ??
        sources[citationIdx - 1] ??
        sources[0];

      if (targetSource?.url) {
        parts.push(
          <CitationLink
            key={`cite-${match.index}`}
            url={targetSource.url}
            label={labelOf(targetSource)}
            className={LINK_BADGE_CLASS}
          >
            {citationIdx}
          </CitationLink>
        );
      } else {
        parts.push(
          <span key={`cite-${match.index}`} className={BADGE_CLASS}>
            {citationIdx}
          </span>
        );
      }
    } else if (match[4] && match[5]) {
      parts.push(
        <a
          key={`md-${match.index}`}
          href={match[5]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand-600 underline hover:text-brand-800"
        >
          {match[4]}
        </a>
      );
    } else if (match[6]) {
      const bareUrl = match[6];
      const targetSource = sources.find((s) => s.url === bareUrl);
      const label = targetSource ? targetSource.index : 1;
      parts.push(
        <CitationLink
          key={`url-${match.index}`}
          url={bareUrl}
          label={targetSource ? labelOf(targetSource) : undefined}
          className={LINK_BADGE_CLASS}
        >
          {label}
        </CitationLink>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <>{parts.length > 0 ? parts : text}</>;
}
