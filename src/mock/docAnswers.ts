/**
 * How documents show up in chat answers — the mock's stand-in for
 * chatquery-api's documents lane (app/services/documents_evidence.py).
 *
 * - Every question searches the documents the user may use on this account:
 *   organization documents, the account's Public ones and the user's own
 *   Private ones, and this chat's attachments (chatDocumentsFor).
 * - Files attached to the message (`document_ids`) come first: "Summarize
 *   this file" answers from them only. One that is still being read or
 *   failed gets one short line instead, as chatquery-api does.
 * - Each cited document is a source with source_type "documents",
 *   document_id, scope, page_from / page_to / section, and a citation label
 *   such as "Account document · page 2" or "Chat attachment".
 *
 * Smart columns: documents don't feed them in this release (smartColumnNote
 * returns null; see DOCUMENTS_FEED_SMART_COLUMNS).
 */

import type { ChatSource } from '~/api/client';

import { profileFor } from './data/accounts';
import {
  canSee,
  chatAttachments,
  chatDocumentsFor,
  documents,
  feedsSmartColumnsAt,
  isOwner,
  statusOf,
  type ColumnKind,
  type StoredDocument,
} from './data/documents';
import {
  isListQuestion,
  isSummaryQuestion,
  leadSentences,
  mentionsFiles,
  rankSentences,
  terms,
} from './docSearch';
import { CURRENT_USER } from './util';

interface Answer {
  answer: string;
  sources: ChatSource[];
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function overlap(a: string[], b: string[]): number {
  const set = new Set(b);
  return a.filter((t) => set.has(t)).length;
}

/** "Menon, Priya" → "Priya Menon"; the signed-in user → "you". */
function ownerName(doc: StoredDocument): string {
  if (doc.owner_id === CURRENT_USER) return 'you';
  const clean = doc.owner_name.replace(/\s*\(.*\)\s*$/, '');
  const [last, first] = clean.split(',').map((x) => x.trim());
  return first ? `${first.split(/\s+/)[0]} ${last}` : clean;
}

// chatquery-api's CITATION_LABELS.
const CITATION_LABELS: Record<StoredDocument['scope'], string> = {
  account: 'Account document',
  organization: 'Organization document',
  chat: 'Chat attachment',
};

const PDF = 'application/pdf';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Lines per page of the generated sample PDFs (src/mock/pdf.ts). */
const LINES_PER_PDF_PAGE = 46;

interface Location {
  page_from: number | null;
  page_to: number | null;
  section: string | null;
}

/**
 * Where a cited sentence sits: a page for PDFs, a slide for PowerPoint
 * (both as page_from/page_to), the heading above it for Word. Other types
 * (Excel, CSV, text, images) have no location — like chatquery-api.
 */
function locate(doc: StoredDocument, sentence?: string): Location {
  const none = { page_from: null, page_to: null, section: null };
  if (!sentence || !doc.text) return none;
  const lines = doc.text.split('\n');
  const at = lines.findIndex((l) => l.includes(sentence.slice(0, 40)));
  if (at < 0) return none;
  if (doc.content_type === PDF) {
    const page = 1 + Math.floor(at / LINES_PER_PDF_PAGE);
    return { page_from: page, page_to: page, section: null };
  }
  if (doc.content_type === PPTX) {
    const slide = 1 + lines.slice(0, at + 1).filter((l) => /^#+\s/.test(l)).length - 1;
    return { page_from: Math.max(1, slide), page_to: Math.max(1, slide), section: null };
  }
  if (doc.content_type === DOCX) {
    const heading = lines
      .slice(0, at)
      .reverse()
      .find((l) => /^#+\s/.test(l));
    return { ...none, section: heading ? heading.replace(/^#+\s*/, '') : null };
  }
  return none;
}

function locationLabel(loc: Location, doc: StoredDocument): string {
  if (loc.page_from !== null) {
    const unit = doc.content_type === PPTX ? 'slide' : 'page';
    return loc.page_to !== null && loc.page_to !== loc.page_from
      ? `${unit}s ${loc.page_from}-${loc.page_to}`
      : `${unit} ${loc.page_from}`;
  }
  return loc.section ? `section "${loc.section}"` : '';
}

/** A document source exactly as chatquery-api sends it. */
function docSource(doc: StoredDocument, index: number, sentence?: string): ChatSource {
  const loc = locate(doc, sentence);
  const where = locationLabel(loc, doc);
  return {
    index,
    title: doc.name,
    source_type: 'documents',
    url: null,
    document_id: doc.id,
    scope: doc.scope,
    account_id: doc.account_id,
    ...loc,
    citations: [
      { source: where ? `${CITATION_LABELS[doc.scope]} · ${where}` : CITATION_LABELS[doc.scope], url: null, date: '' },
    ],
    research_group: '',
    sub_requirement: '',
    recency: '',
  };
}

// chatquery-api's notes for attachments it can't use (documents_evidence.py).
function unavailableLine(doc: StoredDocument): string | null {
  const status = statusOf(doc);
  if (status === 'uploaded' || status === 'processing') {
    return `${doc.file_name} is still being read. Ask again in a moment to include it.`;
  }
  if (status === 'failed') {
    return doc.failed_reason
      ? `${doc.file_name} couldn't be read: ${doc.failed_reason}`
      : `${doc.file_name} couldn't be read.`;
  }
  if (!doc.text) {
    // Prototype only: the browser can't extract PDF or image text. The real
    // service reads both (Azure Document Intelligence).
    return `(Prototype) ${doc.file_name} is ready, but the prototype can't read text from PDFs or images. Try a Word, PowerPoint, Excel, CSV or text file.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// "Which documents do we have?"
// ---------------------------------------------------------------------------

function listAnswer(accountId: string, chatId: string | null): Answer {
  const p = profileFor(accountId);
  const visible = documents.filter(
    (d) =>
      canSee(d) &&
      (d.scope === 'organization' ||
        (d.scope === 'account' && d.account_id === accountId) ||
        (d.scope === 'chat' && !!chatId && d.chat_id === chatId))
  );
  const usable = chatDocumentsFor(accountId, chatId);
  const usableIds = new Set(usable.map((d) => d.id));
  const sources: ChatSource[] = [];
  const line = (d: StoredDocument) => {
    const index = sources.length + 1;
    sources.push(docSource(d, index));
    const vis = d.scope === 'account' ? `${d.visibility === 'private' ? 'Private' : 'Public'}, ` : '';
    return `- **${d.name}**: ${vis}uploaded by ${ownerName(d)} on ${formatDate(d.created_at)} [${index}]`;
  };

  const parts: string[] = [];
  if (usable.length === 0) {
    parts.push(
      `There are no documents I can use for **${p?.name ?? accountId}** yet. Upload one in the account's Documents tab, or attach a file to this chat.`
    );
  } else {
    parts.push(`I can use ${usable.length} document${usable.length === 1 ? '' : 's'} for **${p?.name ?? accountId}**:`);
    const groups: [string, StoredDocument[]][] = [
      ['Attached to this chat', usable.filter((d) => d.scope === 'chat')],
      ['This account', usable.filter((d) => d.scope === 'account')],
      ['Organization', usable.filter((d) => d.scope === 'organization')],
    ];
    for (const [title, docs] of groups) {
      if (docs.length) parts.push(`### ${title}\n${docs.map(line).join('\n')}`);
    }
  }
  const reasons = visible
    .filter((d) => !usableIds.has(d.id))
    .map((d) => {
      const status = statusOf(d);
      const reason =
        status === 'failed'
          ? 'it could not be read'
          : status === 'uploaded' || status === 'processing'
            ? 'it is still processing'
            : !d.use_in.includes('chat')
              ? '"Use in: Chat" is off'
              : d.scope === 'account' && d.visibility === 'private' && !isOwner(d)
                ? "it's someone else's Private document (you see it as an admin or super user, but chat only uses your own and Public ones)"
                : 'the prototype only reads text from Word, PowerPoint, Excel, CSV and text files';
      return `- ${d.name} (${reason})`;
    });
  if (reasons.length) parts.push(`Not used in chat right now:\n${reasons.join('\n')}`);
  return { answer: parts.join('\n\n'), sources };
}

// ---------------------------------------------------------------------------
// Files attached to this message
// ---------------------------------------------------------------------------

function attachmentAnswer(
  attached: StoredDocument[],
  query: string,
  qTerms: string[]
): Answer {
  const sources: ChatSource[] = [];
  const blocks: string[] = [];
  const notes: string[] = [];
  const summary = isSummaryQuestion(query) || qTerms.length === 0;

  for (const doc of attached) {
    const note = unavailableLine(doc);
    if (note) {
      notes.push(note);
      continue;
    }
    const text = doc.text ?? '';
    const ranked = summary ? [] : rankSentences(text, qTerms);
    const picked = ranked.length
      ? ranked.slice(0, 3).map((r) => r.text)
      : leadSentences(text, 4);
    const index = sources.length + 1;
    sources.push(docSource(doc, index, picked[0]));
    const intro =
      ranked.length || summary
        ? `From **${doc.file_name}**:`
        : `I couldn't find that in **${doc.file_name}**. It covers:`;
    blocks.push(`${intro}\n\n${picked.map((t) => `- ${t} [${index}]`).join('\n')}`);
  }
  if (blocks.length === 0) {
    blocks.push("I can't use the attached file for this answer.");
  }
  return {
    answer: [...blocks, ...notes.map((n) => `_${n}_`)].join('\n\n'),
    sources,
  };
}

// ---------------------------------------------------------------------------
// Entry point for /query
// ---------------------------------------------------------------------------

export interface DocumentQuestion {
  accountId: string;
  query: string;
  /** The chat the question is in (its attachments are searched). */
  chatId?: string | null;
  /** Attachments sent with this message (chatquery-api's document_ids). */
  documentIds?: string[];
}

export function documentAnswer({
  accountId,
  query,
  chatId = null,
  documentIds = [],
}: DocumentQuestion): Answer | null {
  if (isListQuestion(query)) return listAnswer(accountId, chatId);

  const qTerms = terms(query);

  // Only this chat's attachments uploaded by the user count; any other id is
  // ignored, so a guessed id reaches nothing.
  if (chatId && documentIds.length) {
    const mine = new Map(chatAttachments(chatId).map((d) => [d.id, d]));
    const attached = [...new Set(documentIds)]
      .map((id) => mine.get(id))
      .filter((d): d is StoredDocument => !!d);
    if (attached.length) return attachmentAnswer(attached, query, qTerms);
  }

  const fileish = mentionsFiles(query);
  if (qTerms.length === 0 && !fileish) return null;

  const threshold = fileish ? 2 : 3;
  const candidates = chatDocumentsFor(accountId, chatId)
    .map((doc) => {
      const ranked = rankSentences(doc.text ?? '', qTerms);
      const best = ranked[0]?.score ?? 0;
      const bonus =
        Math.min(2, overlap(terms(doc.name), qTerms)) +
        Math.min(2, overlap(terms(doc.instructions ?? ''), qTerms));
      return { doc, ranked, score: best + bonus, best };
    })
    .filter((c) => c.best > 0 && c.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  if (candidates.length === 0) return null;

  const sources: ChatSource[] = [];
  const bullets: string[] = [];
  for (const c of candidates) {
    const index = sources.length + 1;
    const top = c.ranked.filter((s) => s.score >= Math.max(1, c.best - 1)).slice(0, 3);
    sources.push(docSource(c.doc, index, top[0]?.text));
    for (const s of top) bullets.push(`- ${s.text} [${index}]`);
  }
  const name = profileFor(accountId)?.name;
  const intro =
    candidates.length === 1
      ? `From **${candidates[0].doc.name}**:`
      : `Here's what your documents${name ? ` for **${name}**` : ''} say:`;
  return { answer: `${intro}\n\n${bullets.join('\n')}`, sources };
}

// ---------------------------------------------------------------------------
// Smart columns
// ---------------------------------------------------------------------------

/** Extra sentence for a column cell, from documents used at refresh `at`. */
export function smartColumnNote(
  accountId: string,
  columnText: string,
  at: number,
  kind: ColumnKind
): string | null {
  const p = profileFor(accountId);
  const colTerms = terms(columnText);
  // Whole-word match, so "HCA" doesn't match inside "healthcare".
  const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = p
    ? [p.name, p.short].map((n) => new RegExp(`(^|[^a-z])${escape(n.toLowerCase())}([^a-z]|$)`))
    : [];
  let best: { doc: StoredDocument; text: string; score: number } | null = null;

  for (const doc of documents) {
    if (!feedsSmartColumnsAt(doc, accountId, at, kind)) continue;
    for (const s of rankSentences(doc.text ?? '', colTerms)) {
      // Organization documents cover many accounts: only sentences that name
      // this account are relevant to its cell.
      if (doc.scope === 'organization' && !names.some((n) => n.test(s.text.toLowerCase()))) {
        continue;
      }
      const min = doc.scope === 'organization' ? 2 : 3;
      if (s.score >= min && (!best || s.score > best.score)) {
        best = { doc, text: s.text, score: s.score };
      }
    }
  }
  return best ? `From document “${best.doc.name}”: ${best.text}` : null;
}
