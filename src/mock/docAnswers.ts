/**
 * How documents and chat attachments show up in answers and smart columns.
 *
 * Chat: a question is answered from documents when it lists them, when the
 * turn carries attachments, or when a document matches the question well
 * (its text, name or "when to use" instructions). Otherwise the normal
 * research answer is used.
 *
 * Smart columns: a custom column's cell gets one extra sentence from the
 * best-matching document that fed its last refresh.
 */

import type { ChatSource } from '~/api/client';

import { profileFor } from './data/accounts';
import {
  canSee,
  chatDocumentsFor,
  documents,
  enabledForMe,
  feedsSmartColumnsAt,
  statusOf,
  type ColumnKind,
  type StoredAttachment,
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

function docLabel(doc: StoredDocument): string {
  if (doc.scope === 'organization') return `Organization document · shared by ${ownerName(doc)}`;
  return `Account document · ${doc.visibility === 'private' ? 'Private' : 'Public'} · uploaded by ${ownerName(doc)}`;
}

function docSource(doc: StoredDocument, index: number): ChatSource {
  return {
    index,
    title: doc.name,
    citations: [{ url: '', date: doc.created_at.slice(0, 10), source: docLabel(doc) }],
    url: null,
    research_group: 'Documents',
    sub_requirement: '',
    recency: '',
    document_id: doc.id,
    file_name: doc.file_name,
  };
}

function attachmentSource(att: StoredAttachment, index: number): ChatSource {
  return {
    index,
    title: att.file_name,
    citations: [{ url: '', date: '', source: 'Attached in this chat' }],
    url: null,
    research_group: 'Chat attachment',
    sub_requirement: '',
    recency: '',
    attachment_id: att.attachment_id,
    file_name: att.file_name,
  };
}

const UNREADABLE =
  'In this prototype, text is extracted from Word, PowerPoint, Excel, CSV and text files. Reading PDFs and images is part of the real build.';

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

function attachmentAnswer(atts: StoredAttachment[], query: string, explicit: boolean): Answer {
  const qTerms = terms(query);
  const sources: ChatSource[] = [];
  const blocks: string[] = [];
  const summary = isSummaryQuestion(query) || qTerms.length === 0;

  for (const att of atts) {
    if (!att.text) {
      blocks.push(`I couldn't read the text in **${att.file_name}**. ${UNREADABLE}`);
      continue;
    }
    const index = sources.length + 1;
    const ranked = summary ? [] : rankSentences(att.text, qTerms).slice(0, 3);
    if (ranked.length > 0) {
      sources.push(attachmentSource(att, index));
      blocks.push(
        `**${att.file_name}** says:\n${ranked.map((s) => `- ${s.text} [${index}]`).join('\n')}`
      );
    } else if (summary || explicit) {
      const lead = leadSentences(att.text, 5);
      sources.push(attachmentSource(att, index));
      blocks.push(
        summary
          ? `Here are the key points of **${att.file_name}**:\n${lead.map((s) => `- ${s} [${index}]`).join('\n')}`
          : `I couldn't find anything about that in **${att.file_name}**. It mainly covers:\n${lead
              .slice(0, 3)
              .map((s) => `- ${s} [${index}]`)
              .join('\n')}`
      );
    }
  }
  return { answer: blocks.join('\n\n'), sources };
}

// ---------------------------------------------------------------------------
// "Which documents do we have?"
// ---------------------------------------------------------------------------

function listAnswer(accountId: string): Answer {
  const p = profileFor(accountId);
  const visible = documents.filter(
    (d) => canSee(d) && (d.scope === 'organization' || d.account_id === accountId)
  );
  const usable = chatDocumentsFor(accountId);
  const usableIds = new Set(usable.map((d) => d.id));
  const accountDocs = usable.filter((d) => d.scope === 'account');
  const orgDocs = usable.filter((d) => d.scope === 'organization');
  const sources: ChatSource[] = [];
  const line = (d: StoredDocument) => {
    const index = sources.length + 1;
    sources.push(docSource(d, index));
    const who = ownerName(d);
    const vis = d.scope === 'account' ? `${d.visibility === 'private' ? 'Private' : 'Public'}, ` : '';
    return `- **${d.name}**: ${vis}uploaded by ${who} on ${formatDate(d.created_at)} [${index}]`;
  };

  const parts: string[] = [];
  if (usable.length === 0) {
    parts.push(`There are no documents I can use for **${p?.name ?? accountId}** yet. Upload one in the account's Documents tab.`);
  } else {
    parts.push(`I can use ${usable.length} document${usable.length === 1 ? '' : 's'} for **${p?.name ?? accountId}**:`);
    if (accountDocs.length) parts.push(`### This account\n${accountDocs.map(line).join('\n')}`);
    if (orgDocs.length) parts.push(`### Organization\n${orgDocs.map(line).join('\n')}`);
  }
  const reasons = visible
    .filter((d) => !usableIds.has(d.id))
    .map((d) => {
      const status = statusOf(d);
      const reason =
        status === 'failed'
          ? 'it could not be read'
          : status === 'processing'
            ? 'it is still processing'
            : !d.use_in.includes('chat')
              ? 'chat is not enabled for it'
              : !enabledForMe(d)
                ? 'you turned it off'
                : 'the prototype only reads text from Word, PowerPoint, Excel, CSV and text files';
      return `- ${d.name} (${reason})`;
    });
  if (reasons.length) parts.push(`Not used in chat right now:\n${reasons.join('\n')}`);
  return { answer: parts.join('\n\n'), sources };
}

// ---------------------------------------------------------------------------
// Entry point for /query
// ---------------------------------------------------------------------------

export function documentAnswer(
  accountId: string,
  query: string,
  turnAttachments: StoredAttachment[],
  earlierAttachments: StoredAttachment[]
): Answer | null {
  if (turnAttachments.length > 0) {
    const answer = attachmentAnswer(turnAttachments, query, true);
    if (answer.answer) return answer;
  }
  if (isListQuestion(query)) return listAnswer(accountId);

  const qTerms = terms(query);
  const fileish = mentionsFiles(query);
  if (qTerms.length === 0 && !fileish) return null;

  // Attachments from earlier turns stay available to this chat only.
  if (earlierAttachments.length > 0 && (fileish || isSummaryQuestion(query))) {
    const answer = attachmentAnswer(earlierAttachments, query, fileish);
    if (answer.sources.length > 0) return answer;
  }

  const threshold = fileish ? 2 : 3;
  const candidates = chatDocumentsFor(accountId)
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

  if (candidates.length === 0) {
    if (earlierAttachments.length > 0 && /\b(it|this|that|attached)\b/i.test(query)) {
      const answer = attachmentAnswer(earlierAttachments, query, false);
      if (answer.sources.length > 0) return answer;
    }
    return null;
  }

  const sources: ChatSource[] = [];
  const bullets: string[] = [];
  for (const c of candidates) {
    const index = sources.length + 1;
    sources.push(docSource(c.doc, index));
    const top = c.ranked.filter((s) => s.score >= Math.max(1, c.best - 1)).slice(0, 3);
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
