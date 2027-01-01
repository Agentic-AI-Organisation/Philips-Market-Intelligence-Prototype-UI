import { ExternalLink, Loader2, Paperclip, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { Link } from '~/prototype/router';

import { ApiError, type ChatSource } from '~/api/client';
import { downloadCitedDocument } from '~/api/documents';
import {
  formatSourceDate,
  noteSourceDetail,
  noteSourceHref,
  publisherName,
  sourceDetail,
  sourceGroup,
  sourceUrl,
  withoutPageNumbers,
} from '~/utils/chatSources';

const TITLE_CLASS = 'font-medium text-slate-700';
const TITLE_LINK_CLASS =
  'inline-flex max-w-full items-center gap-1 font-medium text-slate-700 transition-colors hover:text-brand-600 hover:underline';
const DETAIL_CLASS = 'mt-0.5 break-words text-[11px] text-slate-400';
const DETAIL_LINK_CLASS =
  'text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-brand-600';

function OutLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={TITLE_LINK_CLASS}
    >
      <span className="truncate">{children}</span>
      <ExternalLink size={11} className="shrink-0" aria-hidden="true" />
    </a>
  );
}

/**
 * A document the answer cites (account, organization or chat attachment):
 * its title downloads the file (never opens a tab); below it, what kind of
 * document it is, e.g. "Account document" (page numbers left out).
 */
function DocumentSource({
  source,
  title,
  onNavigate,
}: {
  source: ChatSource;
  title: string;
  onNavigate?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const detail = withoutPageNumbers(source.citations?.[0]?.source);
  const id = source.document_id;

  async function download() {
    if (!id || busy) return;
    setBusy(true);
    setError(null);
    try {
      await downloadCitedDocument(id, title);
      onNavigate?.();
    } catch (err) {
      // Deleted, or made Private, since the answer was given.
      setError(
        err instanceof ApiError && err.status === 404
          ? 'This document is no longer available.'
          : err instanceof Error
            ? err.message
            : 'Couldn’t download the document. Try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {id ? (
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          title={`Download ${title}`}
          className={`${TITLE_LINK_CLASS} text-left disabled:cursor-wait`}
        >
          {busy ? (
            <Loader2
              size={11}
              className="shrink-0 animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Paperclip size={11} className="shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{title}</span>
        </button>
      ) : (
        <p className={TITLE_CLASS}>{title}</p>
      )}
      {detail && <p className={DETAIL_CLASS}>{detail}</p>}
      {error && (
        <p role="alert" className="mt-0.5 text-[11px] text-red-600">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * What one source shows, by its type (the chat API's citation contract). The
 * same rows in a chip's hover card and in the "Sources used" list:
 * - external: title; then publisher (no "External - " prefix) · date for
 *   each article it rests on, each linked;
 * - seismic / account-plan documents: title, linked;
 * - internal CRM data (data_kinds): title only, never linked;
 * - notes: title, opening the note in the app; "Your note · edited …";
 * - documents: title, downloading the file; its kind, without page numbers.
 * Sources from older answers with no type keep the previous row.
 */
export function SourceDetails({
  source,
  onNavigate,
}: {
  source: ChatSource;
  /** Called when a link in the row is followed (the card closes). */
  onNavigate?: () => void;
}) {
  const group = sourceGroup(source);
  const title = source.title?.trim() || `Source ${source.index}`;

  if (group === 'documents') {
    return (
      <DocumentSource source={source} title={title} onNavigate={onNavigate} />
    );
  }

  if (group === 'notes') {
    const href = noteSourceHref(source);
    const detail =
      source.citations?.[0]?.source?.trim() || noteSourceDetail(source);
    return (
      <>
        {href ? (
          <Link to={href} onClick={onNavigate} className={TITLE_LINK_CLASS}>
            <StickyNote size={11} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{title}</span>
          </Link>
        ) : (
          <p className={TITLE_CLASS}>{title}</p>
        )}
        <p className={DETAIL_CLASS}>{detail}</p>
      </>
    );
  }

  if (group === 'external') {
    const citations = (source.citations ?? []).filter(
      (c) => c.url || publisherName(c.source)
    );
    // One article: the title itself links to it. Several: one linked line each.
    const single = citations.length === 1 ? citations[0] : null;
    // No citation has a link of its own: the source's url links the title.
    const titleUrl =
      single?.url ||
      (citations.every((c) => !c.url) ? source.url || null : null);
    return (
      <>
        {titleUrl ? (
          <OutLink href={titleUrl}>{title}</OutLink>
        ) : (
          <p className={TITLE_CLASS}>{title}</p>
        )}
        {citations.map((c, i) => {
          const publisher = publisherName(c.source) || c.url;
          const date = formatSourceDate(c.date);
          return (
            <p key={i} className={DETAIL_CLASS}>
              {c.url && !single ? (
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={DETAIL_LINK_CLASS}
                >
                  {publisher}
                </a>
              ) : (
                publisher
              )}
              {date && ` · ${date}`}
            </p>
          );
        })}
      </>
    );
  }

  if (group === 'internal' && source.data_kinds?.length) {
    return (
      <p className={TITLE_CLASS}>
        {source.title?.trim() ||
          `Internal data · ${source.data_kinds.join(', ')}`}
      </p>
    );
  }

  // Seismic documents and documents linked from the account plan: the title,
  // linked. Older untyped sources also keep their detail line.
  const url = sourceUrl(source);
  const detail = group === 'other' ? sourceDetail(source) : '';
  return (
    <>
      {url ? (
        <OutLink href={url}>{title}</OutLink>
      ) : (
        <p className={TITLE_CLASS}>{title}</p>
      )}
      {detail && <p className={DETAIL_CLASS}>{detail}</p>}
    </>
  );
}
