/**
 * chatquery-api — POST /query and the chat-history endpoints (sessions,
 * history, title, rename, pin, archive). Conversations live in memory; every
 * /query exchange is persisted into its chat so reopening it shows it.
 *
 * Ownership is keyed by chat_id + account_id only — user_id is accepted but
 * not enforced, since the prototype's getUserId() may return either the
 * prototype user's UPN or 'current-user'.
 */

import type { ChatSource } from '~/api/client';
import type { ChatSession } from '~/api/chat';

import { answerFor, titleFor } from './data/chatAnswers';
import { documentAnswer } from './docAnswers';
import { setChatLookup } from './documentsApi';
import { combineAnswers, isNotesListQuestion, noteAnswer } from './noteAnswers';
import { reply, route } from './server';
import { bodyOf, queryOne, uuid } from './util';

interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata: { sources?: ChatSource[]; stopped?: boolean } | null;
  created_at: string;
  /** How an answer ended (assistant rows only). */
  status?: 'completed' | 'stopped';
  error_code?: string | null;
}

/** Questions being answered, by X-Correlation-ID (POST /query/{id}/stop). */
interface Run {
  /** The chat it is answering in (or the new chat's requested id). */
  chatKey: string | undefined;
  stop: () => void;
}
const running = new Map<string, Run>();

const STOPPED_ANSWER_TEXT = 'You stopped this answer.';

interface StoredChat {
  chat_id: string;
  account_id: string;
  title: string | null;
  /** Title generated in the background — visible from this time (ms). */
  pending_title: { value: string; at: number } | null;
  last_message_at: string;
  pinned_at: string | null;
  active: boolean;
  messages: StoredMessage[];
}

const chats = new Map<string, StoredChat>();

// research-api's chat attachment routes check the chat's owner/account.
setChatLookup((chatId) => chats.get(chatId));

function materializeTitle(chat: StoredChat) {
  if (chat.pending_title && Date.now() >= chat.pending_title.at) {
    if (chat.title === null) chat.title = chat.pending_title.value;
    chat.pending_title = null;
  }
}

/**
 * The source's type, as chatquery-api sends it: "notes" for the user's
 * notes, "documents" for uploaded documents and chat attachments (already
 * set by docAnswers.ts), "external" for web research.
 */
function typed(source: ChatSource): ChatSource {
  if (source.source_type) return source;
  if (source.note_id) return { ...source, source_type: 'notes' };
  return { ...source, source_type: 'external' };
}

/**
 * chatquery-api's citation_style "paragraph": instead of inline [n] markers,
 * each paragraph / bullet group ends with one token naming its sources,
 * e.g. [[src:1,3]]. The UI shows the token as a source chip.
 */
export function toParagraphTokens(answer: string): string {
  return answer
    .split(/\n{2,}/)
    .map((block) => {
      const used: number[] = [];
      const stripped = block.replace(/ ?\[(\d+)\](?!\()/g, (_m, n: string) => {
        const index = Number(n);
        if (!used.includes(index)) used.push(index);
        return '';
      });
      if (used.length === 0) return block;
      const token = `[[src:${used.join(',')}]]`;
      // A table can't take the token on its last row: give it its own line.
      return /^\s*\|/.test(stripped.split('\n').at(-1) ?? '')
        ? `${stripped}\n\n${token}`
        : `${stripped.replace(/\s+$/, '')} ${token}`;
    })
    .join('\n\n');
}

function appendExchange(
  chat: StoredChat,
  question: string,
  at: number,
  documentIds: string[] = []
) {
  // The user's own notes for this account are searched on every turn, and
  // the documents too (account, organization and this chat's attachments;
  // the message's own attachments first).
  const attached = documentIds.length > 0;
  const notesPart = attached ? null : noteAnswer(chat.account_id, question);
  const docsPart = isNotesListQuestion(question)
    ? null
    : documentAnswer({
        accountId: chat.account_id,
        query: question,
        chatId: chat.chat_id,
        documentIds,
      });
  const raw =
    notesPart && docsPart
      ? combineAnswers(notesPart, docsPart)
      : (notesPart ?? docsPart ?? answerFor(chat.account_id, question));
  const answer = toParagraphTokens(raw.answer);
  const sources = raw.sources.map(typed);
  chat.messages.push(
    {
      role: 'user',
      content: question,
      metadata: null,
      created_at: new Date(at).toISOString(),
    },
    {
      role: 'assistant',
      content: answer,
      metadata: sources.length ? { sources } : null,
      created_at: new Date(at + 1000).toISOString(),
      status: 'completed',
      error_code: null,
    }
  );
  chat.last_message_at = new Date(at + 1000).toISOString();
  return { answer, sources };
}

// ---------------------------------------------------------------------------
// Seed conversations
// ---------------------------------------------------------------------------

const HOUR = 3_600_000;

const SEED_CHATS: {
  account_id: string;
  questions: string[];
  hoursAgo: number;
  pinnedHoursAgo?: number;
  title?: string;
}[] = [
  { account_id: 'Acc_001', questions: ['How many hospitals and beds does HCA operate?', 'What growth and expansion areas are they focused on?'], hoursAgo: 3, pinnedHoursAgo: 50, title: 'HCA footprint for QBR' },
  { account_id: 'Acc_010', questions: ['Any recent leadership changes at Mayo Clinic?'], hoursAgo: 26, pinnedHoursAgo: 30 },
  { account_id: 'Acc_002', questions: ['Summarize Sanford’s recent acquisitions and what they mean for us'], hoursAgo: 8 },
  { account_id: 'Acc_003', questions: ['Give me a pre-call briefing for Baylor Scott & White'], hoursAgo: 52 },
  { account_id: 'Acc_011', questions: ['What tenders or procurement opportunities are open at Guy’s and St Thomas’?', 'Which EHR and imaging vendors do they use?'], hoursAgo: 75 },
  { account_id: 'Acc_004', questions: ['What growth signals do we see at CommonSpirit?'], hoursAgo: 120 },
  { account_id: 'Acc_012', questions: ['Tell me about Charité'], hoursAgo: 240 },
];

for (const seed of SEED_CHATS) {
  const start = Date.now() - seed.hoursAgo * HOUR - seed.questions.length * 5 * 60_000;
  const chat: StoredChat = {
    chat_id: uuid(),
    account_id: seed.account_id,
    title: seed.title ?? titleFor(seed.questions[0], seed.account_id),
    pending_title: null,
    last_message_at: new Date(start).toISOString(),
    pinned_at: seed.pinnedHoursAgo ? new Date(Date.now() - seed.pinnedHoursAgo * HOUR).toISOString() : null,
    active: true,
    messages: [],
  };
  seed.questions.forEach((q, i) => appendExchange(chat, q, start + i * 5 * 60_000));
  chats.set(chat.chat_id, chat);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ownedChat(chatId: string | undefined, accountId: string | undefined): StoredChat | undefined {
  if (!chatId) return undefined;
  const chat = chats.get(chatId);
  if (!chat || !chat.active || (accountId && chat.account_id !== accountId)) return undefined;
  materializeTitle(chat);
  return chat;
}

function latestChat(accountId: string): StoredChat | undefined {
  let latest: StoredChat | undefined;
  for (const chat of chats.values()) {
    if (!chat.active || chat.account_id !== accountId) continue;
    if (!latest || chat.last_message_at > latest.last_message_at) latest = chat;
  }
  if (latest) materializeTitle(latest);
  return latest;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function missing(field: string, where: 'query' | 'body') {
  return reply(422, {
    detail: [{ loc: [where, field], msg: 'Field required', type: 'missing' }],
  });
}

// ---------------------------------------------------------------------------
// POST /query
// ---------------------------------------------------------------------------

route(
  'chat',
  'POST',
  '/query',
  async (req) => {
    const body = bodyOf(req);
    const accountId = str(body.account_id);
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!accountId) return missing('account_id', 'body');
    if (!query) return missing('query', 'body');
    if (!str(body.user_id)) return missing('user_id', 'body');
    if (!str(body.session_id)) return missing('session_id', 'body');

    // A question already running under this X-Correlation-ID, or in this
    // chat, is refused with 409 and nothing is saved — like chatquery-api.
    const requestId = req.headers['x-correlation-id'] || uuid();
    if (running.has(requestId)) {
      return reply(409, {
        detail: 'A question with this X-Correlation-ID is already running - send a new id.',
      });
    }
    const requested = str(body.chat_id);
    let chat = requested ? chats.get(requested) : latestChat(accountId);
    if (chat && (!chat.active || chat.account_id !== accountId)) {
      // A foreign or deleted chat_id never leaks — start a fresh chat instead.
      chat = undefined;
    }
    const chatKey = chat?.chat_id ?? requested;
    if (chatKey && [...running.values()].some((r) => r.chatKey === chatKey)) {
      return reply(409, {
        detail:
          'A question is already being answered in this chat - wait for its answer or stop it before asking another.',
      });
    }

    // ~1.5–2.5 s "thinking" time; POST /query/{id}/stop ends it early.
    const run: Run = { chatKey, stop: () => undefined };
    running.set(requestId, run);
    let stopped = false;
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 1500 + Math.floor(Math.random() * 1000));
        run.stop = () => {
          stopped = true;
          clearTimeout(timer);
          resolve();
        };
        req.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const error = new Error('canceled');
          error.name = 'CanceledError';
          reject(error);
        });
      });
    } finally {
      running.delete(requestId);
    }

    // The chat may have been archived while it was answering.
    if (chat && !chat.active) chat = undefined;
    const isNew = !chat;
    if (!chat) {
      chat = {
        chat_id: requested && !chats.has(requested) ? requested : uuid(),
        account_id: accountId,
        title: null,
        pending_title: null,
        last_message_at: new Date().toISOString(),
        pinned_at: null,
        active: true,
        messages: [],
      };
      chats.set(chat.chat_id, chat);
    }

    if (stopped) {
      // The question stays in the chat with a "stopped" answer under it.
      const at = Date.now();
      chat.messages.push(
        { role: 'user', content: query, metadata: null, created_at: new Date(at - 1000).toISOString() },
        {
          role: 'assistant',
          content: STOPPED_ANSWER_TEXT,
          metadata: { stopped: true },
          created_at: new Date(at).toISOString(),
          status: 'stopped',
          error_code: null,
        }
      );
      chat.last_message_at = new Date(at).toISOString();
      if (isNew || (chat.title === null && !chat.pending_title)) {
        chat.pending_title = { value: titleFor(query, accountId), at: Date.now() + 2500 };
      }
      return { chat_id: chat.chat_id, stopped: true };
    }

    // Chat attachments sent with this message (at most 5, like chatquery-api).
    const documentIds = Array.isArray(body.document_ids)
      ? body.document_ids.filter((d): d is string => typeof d === 'string')
      : [];
    if (documentIds.length > 5) {
      return reply(422, {
        detail: [{ loc: ['body', 'document_ids'], msg: 'At most 5 attachments per message', type: 'too_long' }],
      });
    }

    const { answer, sources } = appendExchange(chat, query, Date.now() - 1000, documentIds);
    if (isNew || (chat.title === null && !chat.pending_title)) {
      // Title is generated in the background after the first turn.
      chat.pending_title = { value: titleFor(query, accountId), at: Date.now() + 2500 };
    }

    // data_sources: which kinds of source the answer used ("documents" when
    // a document or attachment is cited).
    const used = [...new Set(sources.map((s) => s.source_type ?? 'external'))];
    return {
      chat_id: chat.chat_id,
      answer,
      sources,
      data_sources: used,
    };
  },
  // The answer's own wait is inside the handler, so it can be stopped.
  { delayMs: 50 }
);

// Stops this user's question sent with X-Correlation-ID {requestId}.
route('chat', 'POST', '/query/:requestId/stop', (req) => {
  const run = running.get(req.params.requestId);
  if (run) run.stop();
  return { request_id: req.params.requestId, status: run ? 'stopped' : 'not_running' };
});

// ---------------------------------------------------------------------------
// Chat history
// ---------------------------------------------------------------------------

route('chat', 'GET', '/chat-history/sessions', (req) => {
  if (!queryOne(req, 'user_id')) return missing('user_id', 'query');
  const accountId = queryOne(req, 'account_id');
  const sessions: ChatSession[] = [];
  for (const chat of chats.values()) {
    if (!chat.active || (accountId && chat.account_id !== accountId)) continue;
    materializeTitle(chat);
    sessions.push({
      chat_id: chat.chat_id,
      account_id: chat.account_id,
      title: chat.title,
      last_message_at: chat.last_message_at,
      pinned_at: chat.pinned_at,
      group_ids: [],
    });
  }
  // Pinned first (most recently pinned on top), then most recent activity.
  sessions.sort((a, b) => {
    if (a.pinned_at && b.pinned_at) return a.pinned_at < b.pinned_at ? 1 : -1;
    if (a.pinned_at) return -1;
    if (b.pinned_at) return 1;
    return a.last_message_at < b.last_message_at ? 1 : -1;
  });
  return { sessions };
});

route('chat', 'GET', '/chat-history', (req) => {
  const accountId = queryOne(req, 'account_id');
  if (!accountId) return missing('account_id', 'query');
  if (!queryOne(req, 'user_id')) return missing('user_id', 'query');
  const chatId = queryOne(req, 'chat_id');
  const chat = chatId ? ownedChat(chatId, accountId) : latestChat(accountId);
  if (!chat) return { chat_id: null, title: null, messages: [] };
  const pending = [...running.values()].some((r) => r.chatKey === chat.chat_id);
  return { chat_id: chat.chat_id, title: chat.title, pending, messages: chat.messages };
});

route('chat', 'GET', '/chat-history/title', (req) => {
  const chat = ownedChat(queryOne(req, 'chat_id'), queryOne(req, 'account_id'));
  if (!chat) return { chat_id: null, title: null };
  return { chat_id: chat.chat_id, title: chat.title };
});

route('chat', 'POST', '/chat-history/rename', (req) => {
  const body = bodyOf(req);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 60) {
    return reply(422, {
      detail: [
        {
          loc: ['body', 'title'],
          msg: title ? 'String should have at most 60 characters' : 'String should have at least 1 character',
          type: title ? 'string_too_long' : 'string_too_short',
        },
      ],
    });
  }
  const chat = ownedChat(str(body.chat_id), str(body.account_id));
  if (!chat) return { chat_id: null, title: null };
  chat.title = title;
  chat.pending_title = null;
  return { chat_id: chat.chat_id, title };
});

route('chat', 'POST', '/chat-history/pin', (req) => {
  const body = bodyOf(req);
  const chat = ownedChat(str(body.chat_id), str(body.account_id));
  if (!chat || typeof body.pinned !== 'boolean') return { chat_id: null, pinned: null };
  // Re-pinning keeps the original pinned_at (no jump to the top).
  chat.pinned_at = body.pinned ? (chat.pinned_at ?? new Date().toISOString()) : null;
  return { chat_id: chat.chat_id, pinned: body.pinned };
});

route('chat', 'POST', '/chat-history/archive', (req) => {
  const body = bodyOf(req);
  const accountId = str(body.account_id);
  const chat = str(body.chat_id)
    ? ownedChat(str(body.chat_id), accountId)
    : accountId
      ? latestChat(accountId)
      : undefined;
  if (!chat) return { chat_id: null };
  chat.active = false;
  return { chat_id: chat.chat_id };
});

route('chat', 'GET', '/health', () => ({ status: 'ok' }));
