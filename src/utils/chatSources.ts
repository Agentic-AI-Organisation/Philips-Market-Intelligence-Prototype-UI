import type { ChatSource } from '~/api/client';
import { noteHref } from '~/api/notes';
import { formatAgo } from '~/components/notes/noteFormat';

/**
 * In-app address of the note a source came from
 * (/accounts/{account_id}?tab=notes&note={note_id}), or null when the source
 * isn't one of the user's notes.
 */
export function noteSourceHref(source: ChatSource): string | null {
  if (source.source_type !== 'notes') return null;
  if (!source.note_id || !source.account_id) return null;
  return noteHref(source.account_id, source.note_id);
}

/** "Your note · edited 3 h ago" under a note source's title. */
export function noteSourceDetail(source: ChatSource): string {
  const edited = source.edited_at ? formatAgo(source.edited_at) : '';
  return edited ? `Your note · edited ${edited}` : 'Your note';
}

/**
 * Link for a source: the explicit url (e.g. Seismic documents) or, for web
 * sources, the first citation's url.
 */
export function sourceUrl(source: ChatSource): string | null {
  return source.url || source.citations?.[0]?.url || null;
}

/**
 * Secondary line under a source title: the citation's publisher/description
 * (e.g. "External - Clínica Colsanitas (official site) – Sobre nosotros").
 * Only when a source carries no citation text do we fall back to its
 * research metadata, so the line is never empty when the API has data.
 */
export function sourceDetail(source: ChatSource): string {
  if (source.source_type === 'notes') return noteSourceDetail(source);
  const cited = source.citations?.[0]?.source?.trim();
  if (cited) return cited;
  return [source.research_group, source.sub_requirement, source.recency]
    .filter(Boolean)
    .join(' · ');
}

// ---------------------------------------------------------------------------
// Per-paragraph source chips (/query citation_style "paragraph"): the answer
// ends each paragraph / bullet group / table with a token like
// [[src:1,4,7]] naming entries of `sources` by `index`.
// ---------------------------------------------------------------------------

export type SourceGroup =
  'documents' | 'notes' | 'external' | 'seismic' | 'internal' | 'other';

/** Group order in a chip's hover card. */
export const CARD_SOURCE_GROUPS: readonly SourceGroup[] = [
  'documents',
  'notes',
  'external',
  'seismic',
  'internal',
  'other',
];

/** Group order in the "Sources used" list under an answer. */
export const LIST_SOURCE_GROUPS: readonly SourceGroup[] = [
  'external',
  'seismic',
  'internal',
  'documents',
  'notes',
  'other',
];

export const SOURCE_GROUP_LABEL: Record<SourceGroup, string> = {
  documents: 'Your documents',
  notes: 'Your notes',
  external: 'External',
  seismic: 'Seismic',
  internal: 'Internal data',
  other: 'Other sources',
};

/**
 * The source's group: its source_type, or - for sources from older answers
 * saved without one - read from its citation's "External - …" /
 * "Internal data" label.
 */
export function sourceGroup(source: ChatSource): SourceGroup {
  const type = source.source_type;
  if (
    type === 'documents' ||
    type === 'notes' ||
    type === 'external' ||
    type === 'seismic' ||
    type === 'internal'
  )
    return type;
  if (source.data_kinds?.length) return 'internal';
  const label = source.citations?.[0]?.source?.trim() ?? '';
  if (/^External\b/i.test(label)) return 'external';
  if (/^Internal data\b/i.test(label)) return 'internal';
  return 'other';
}

/**
 * The sources a token's numbers ("1,4,7") name, in the token's order, each
 * once. A number with no matching source is skipped.
 */
export function sourcesForToken(
  indexes: string,
  sources: readonly ChatSource[] = []
): ChatSource[] {
  const seen = new Set<number>();
  const found: ChatSource[] = [];
  for (const part of indexes.split(',')) {
    const index = Number(part);
    if (seen.has(index)) continue;
    seen.add(index);
    const source = sources.find((s) => s.index === index);
    if (source) found.push(source);
  }
  return found;
}

/** A "page 4" / "pages 7-8" / "slide 3" / "sheet 2" part of a label. */
const PAGE_LOCATION = /^(pages?|slides?|sheets?)\s+\d+(\s*[-–]\s*\d+)?$/i;

/**
 * A cited document's label without its page numbers:
 * "Account document · pages 7-8" → "Account document". Other parts (such
 * as a Word file's section heading) stay.
 */
export function withoutPageNumbers(label: string | null | undefined): string {
  return (label ?? '')
    .split(' · ')
    .map((part) => part.trim())
    .filter((part) => part && !PAGE_LOCATION.test(part))
    .join(' · ');
}

/** "External - Inogen press release" → "Inogen press release". */
export function publisherName(citationSource: string | null | undefined) {
  return (citationSource ?? '').replace(/^\s*External\s*[-–—]\s*/i, '').trim();
}

/** "2026-11-02" → "2 Nov 2026"; anything else is shown as given. */
export function formatSourceDate(date: string | null | undefined): string {
  const value = date?.trim();
  if (!value) return '';
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value;
  // Built from parts so the day never shifts with the time zone.
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}
