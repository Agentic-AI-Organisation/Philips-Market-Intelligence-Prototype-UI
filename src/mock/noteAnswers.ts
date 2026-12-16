/**
 * How the signed-in user's notes show up in chat answers: the mock's
 * stand-in for "search my notes for this account". A note is used when the
 * question asks for notes, or when a note matches the question well. Every
 * note used is listed as a source ("Your note"), which opens it.
 */

import type { ChatSource } from '~/api/client';

import { profileFor } from './data/accounts';
import { displayTitle, myNotesFor, plainText, type StoredNote } from './data/notes';
import { isSummaryQuestion, leadSentences, rankSentences, terms } from './docSearch';

export interface Answer {
  answer: string;
  sources: ChatSource[];
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function noteSource(note: StoredNote, index: number): ChatSource {
  return {
    index,
    title: displayTitle(note),
    citations: [{ url: '', date: note.updated_at.slice(0, 10), source: `Your note · edited ${formatDate(note.updated_at)}` }],
    url: null,
    research_group: 'Notes',
    sub_requirement: '',
    recency: '',
    source_type: 'notes',
    note_id: note.id,
    account_id: note.account_id,
    edited_at: note.updated_at,
  };
}

function mentionsNotes(query: string): boolean {
  return /\b(note|notes|noted|wrote|written)\b/i.test(query);
}

export function isNotesListQuestion(query: string): boolean {
  return /\b(what|which|list|show)\b.*\bnotes\b|\bmy notes\b.*\b(have|there|list)\b/i.test(query);
}

function listAnswer(accountId: string): Answer {
  const mine = myNotesFor(accountId).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  const name = profileFor(accountId)?.name ?? accountId;
  if (mine.length === 0) {
    return {
      answer: `You have no notes for **${name}** yet. Add one in the account's Notes tab.`,
      sources: [],
    };
  }
  const sources = mine.map((n, i) => noteSource(n, i + 1));
  const lines = mine.map(
    (n, i) => `- **${displayTitle(n)}**, edited ${formatDate(n.updated_at)} [${i + 1}]`
  );
  return {
    answer: `You have ${mine.length} note${mine.length === 1 ? '' : 's'} for **${name}**. Only you can see them:\n\n${lines.join('\n')}`,
    sources,
  };
}

/** An answer from the user's notes, or null when no note is relevant. */
export function noteAnswer(accountId: string, query: string): Answer | null {
  if (isNotesListQuestion(query)) return listAnswer(accountId);

  const qTerms = terms(query);
  const explicit = mentionsNotes(query);
  if (qTerms.length === 0 && !explicit) return null;

  const threshold = explicit ? 1 : 2;
  const candidates = myNotesFor(accountId)
    .map((note) => {
      const text = `${note.title}\n${plainText(note.body)}`;
      const ranked = rankSentences(text, qTerms);
      return { note, ranked, best: ranked[0]?.score ?? 0 };
    })
    .filter((c) => c.best >= threshold)
    .sort((a, b) => b.best - a.best)
    .slice(0, 2);

  if (candidates.length === 0) {
    if (!explicit || !isSummaryQuestion(query)) return null;
    // "Summarize my notes": lead points of the most recent notes.
    const recent = myNotesFor(accountId)
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
      .slice(0, 2);
    if (recent.length === 0) return null;
    const sources = recent.map((n, i) => noteSource(n, i + 1));
    const blocks = recent.map(
      (n, i) =>
        `**${displayTitle(n)}**\n${leadSentences(plainText(n.body), 3)
          .map((s) => `- ${s} [${i + 1}]`)
          .join('\n')}`
    );
    return { answer: `Here's a summary of your latest notes:\n\n${blocks.join('\n\n')}`, sources };
  }

  const sources: ChatSource[] = [];
  const bullets: string[] = [];
  for (const c of candidates) {
    const index = sources.length + 1;
    sources.push(noteSource(c.note, index));
    const top = c.ranked.filter((s) => s.score >= Math.max(1, c.best - 1)).slice(0, 3);
    for (const s of top) bullets.push(`- ${s.text} [${index}]`);
  }
  const intro =
    candidates.length === 1
      ? `From your note **${displayTitle(candidates[0].note)}**:`
      : 'From your notes:';
  return { answer: `${intro}\n\n${bullets.join('\n')}`, sources };
}

/** One answer from two parts, renumbering the second part's [n] markers. */
export function combineAnswers(first: Answer, second: Answer): Answer {
  const offset = first.sources.length;
  const renumbered = second.answer.replace(/\[(\d+)\]/g, (_, n) => `[${Number(n) + offset}]`);
  return {
    answer: `${first.answer}\n\n${renumbered}`,
    sources: [
      ...first.sources,
      ...second.sources.map((s) => ({ ...s, index: s.index + offset })),
    ],
  };
}
