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
import type { ChatAttachment } from '~/api/documents';

import { findAccount } from './data/accounts';
import { answerFor, titleFor } from './data/chatAnswers';
import { chatAttachments, type StoredAttachment } from './data/documents';
import { documentAnswer } from './docAnswers';
import { combineAnswers, isNotesListQuestion, noteAnswer } from './noteAnswers';
import { reply, route } from './server';
import { bodyOf, queryOne, sleep, uuid } from './util';

interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  metadata: { sources?: ChatSource[]; attachments?: ChatAttachment[] } | null;
  created_at: string;
}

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
  /** Files attached in this chat — usable by this chat only. */
  attachment_ids: string[];
}

const chats = new Map<string, StoredChat>();

function materializeTitle(chat: StoredChat) {
  if (chat.pending_title && Date.now() >= chat.pending_title.at) {
    if (chat.title === null) chat.title = chat.pending_title.value;
    chat.pending_title = null;
  }
}

function publicAttachment(att: StoredAttachment): ChatAttachment {
  return {
    attachment_id: att.attachment_id,
    file_name: att.file_name,
    content_type: att.content_type,
    size_bytes: att.size_bytes,
  };
}

function appendExchange(
  chat: StoredChat,
  question: string,
  at: number,
  turnAttachments: StoredAttachment[] = []
) {
  const earlier = chat.attachment_ids
    .map((id) => chatAttachments.get(id))
    .filter((a): a is StoredAttachment => Boolean(a));
  // The user's own notes for this account are searched on every turn (except
  // when the turn is about a file just attached); documents as before.
  const notesPart =
    turnAttachments.length > 0 ? null : noteAnswer(chat.account_id, question);
  const docsPart = isNotesListQuestion(question)
    ? null
    : documentAnswer(chat.account_id, question, turnAttachments, earlier);
  const { answer, sources } =
    notesPart && docsPart
      ? combineAnswers(notesPart, docsPart)
      : (notesPart ?? docsPart ?? answerFor(chat.account_id, question));
  chat.attachment_ids.push(...turnAttachments.map((a) => a.attachment_id));
  chat.messages.push(
    {
      role: 'user',
      content: question,
      metadata: turnAttachments.length
        ? { attachments: turnAttachments.map(publicAttachment) }
        : null,
      created_at: new Date(at).toISOString(),
    },
    {
      role: 'assistant',
      content: answer,
      metadata: sources.length ? { sources } : null,
      created_at: new Date(at + 1000).toISOString(),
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
    attachment_ids: [],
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

    const attachmentIds = Array.isArray(body.attachment_ids)
      ? body.attachment_ids.filter((id): id is string => typeof id === 'string')
      : [];
    const turnAttachments = attachmentIds
      .map((id) => chatAttachments.get(id))
      .filter((a): a is StoredAttachment => Boolean(a && a.account_id === accountId));
    if (turnAttachments.length !== attachmentIds.length) {
      return reply(404, { detail: 'Attachment not found' });
    }

    // ~1.5–2.5 s total "thinking" time (route delay + jitter), plus ~2.5 s
    // to extract the contents of files attached to this message.
    await sleep(Math.floor(Math.random() * 1000) + (turnAttachments.length ? 2500 : 0));
    if (req.signal?.aborted) {
      const error = new Error('canceled');
      error.name = 'CanceledError';
      throw error;
    }

    const requested = str(body.chat_id);
    let chat = requested ? chats.get(requested) : latestChat(accountId);
    if (chat && (!chat.active || chat.account_id !== accountId)) {
      // A foreign or deleted chat_id never leaks — start a fresh chat instead.
      chat = undefined;
    }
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
        attachment_ids: [],
      };
      chats.set(chat.chat_id, chat);
    }

    const { answer, sources } = appendExchange(chat, query, Date.now() - 1000, turnAttachments);
    if (isNew || (chat.title === null && !chat.pending_title)) {
      // Title is generated in the background after the first turn.
      chat.pending_title = { value: titleFor(query, accountId), at: Date.now() + 2500 };
    }

    const dataSources = Array.isArray(body.data_sources)
      ? body.data_sources.filter((d): d is string => typeof d === 'string')
      : ['external'];
    return {
      chat_id: chat.chat_id,
      answer,
      sources: sources.map((s) => ({
        ...s,
        source_type: s.note_id
          ? 'notes'
          : s.document_id || s.attachment_id
            ? 'documents'
            : (dataSources[0] ?? 'external'),
      })),
      data_sources: sources.length ? dataSources : [],
    };
  },
  { delayMs: 1500 }
);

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
  return { chat_id: chat.chat_id, title: chat.title, messages: chat.messages };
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
