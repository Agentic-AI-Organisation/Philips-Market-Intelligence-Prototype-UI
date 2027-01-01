import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useLocation, useSearchParams } from '~/prototype/router';

import {
  CHAT_BUSY_STATUS,
  chatApi,
  isStoppedReply,
  sendChatQuery,
  type ChatHistoryDetail,
  type ChatSession,
} from '~/api/chat';
import { ApiError } from '~/api/client';
import { promptsApi, type QuickPrompt } from '~/api/prompts';
import { PromptLibrary } from '~/components/PromptLibrary/PromptLibrary';
import { SavePromptDialog } from '~/components/PromptLibrary/SavePromptDialog';
import { ConfirmDialog } from '~/components/admin/ConfirmDialog';
import { Toaster } from '~/components/admin/Toasts';
import { toast } from '~/components/admin/toast';
import { ChatEmptyState } from '~/components/chat/ChatEmptyState';
import {
  ChatLimitBanner,
  ChatLimitDialog,
  ChatUsageIndicator,
} from '~/components/chat/ChatLimitNotices';
import { ChatSidebar } from '~/components/chat/ChatSidebar';
import { Composer } from '~/components/chat/Composer';
import { ConversationHeader } from '~/components/chat/ConversationHeader';
import { MessageThread } from '~/components/chat/MessageThread';
import { RenameChatDialog } from '~/components/chat/RenameChatDialog';
import {
  useChatAttachments,
  type AttachTarget,
} from '~/components/chat/useChatAttachments';
import { useChatLimit } from '~/components/chat/useChatLimit';
import { useChatStore } from '~/context/ChatStoreContext';
import { useClientContext } from '~/context/ClientContext';
import type { ChatMessage } from '~/context/chatStore';
import {
  STOPPED_ANSWER_TEXT,
  historyAnswered,
  historyOutcome,
  sameMessageText,
} from '~/utils/chatHistory';
import { generateSessionId, getUserId } from '~/utils/chatIdentity';
import { moveChatCount } from '~/utils/chatLimit';
import {
  createRequestId,
  forgetRequestId,
  getRequestId,
  moveRequestId,
  rememberRequestId,
} from '~/utils/chatRequestIds';
import { readDeepDiveState } from '~/utils/deepDive';

/** The auto-title lands after /query responds; poll gently for a few seconds. */
const TITLE_POLL_INTERVAL_MS = 2500;
const TITLE_POLL_MAX_ATTEMPTS = 5;
const MAX_TITLE_LENGTH = 60;
/**
 * A chat answering a question no call of ours is waiting for (asked in
 * another tab or device, or before a refresh): how often its history and
 * the sessions list are re-read until the answer lands.
 */
const SERVER_PENDING_POLL_MS = 4000;

function mapHistoryMessages(
  chatId: string,
  messages: ChatHistoryDetail['messages']
): ChatMessage[] {
  return messages.map((msg, index) => ({
    id: `${chatId}-history-${index}`,
    text: msg.content.replace(/\\n/g, '\n'),
    isUser: msg.role === 'user',
    timestamp: new Date(msg.created_at),
    sources: msg.role === 'assistant' ? msg.metadata?.sources : undefined,
    // error / timeout: error style; stopped: muted marker.
    ...historyOutcome(msg),
  }));
}

function isChatBusy(error: unknown): boolean {
  return error instanceof ApiError && error.status === CHAT_BUSY_STATUS;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return 'Something went wrong.';
}

/**
 * Enterprise AI Healthcare Assistant Workspace.
 * Layout follows the modern enterprise reference:
 * - LeftSidebar: New chat action, ⌘K search, Pinned and History sections, user license footer.
 * - MainWorkspace: HeaderBar with session title and Target Account selector,
 *   centered Empty State with 3-column prompt suggestion chips, and modern Composer card.
 */
export function ChatAssistant() {
  const {
    clients,
    loading: clientsLoading,
    selectedAccountId: contextAccountId,
  } = useClientContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeChatId = searchParams.get('chat');
  /** Account of a chat opened from the AI Assistant's maximize button. */
  const accountHint = searchParams.get('account');
  const location = useLocation();

  // The AI Assistant window (PanelChat) keeps its in-flight request in the
  // app-wide chat store. When the user maximizes mid-answer, that request
  // keeps running; subscribing here lets this page show it and pick up the
  // answer when it lands.
  const chatStore = useChatStore();
  const [storeTick, bumpStoreTick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => chatStore.subscribe(bumpStoreTick), [chatStore]);
  const isPanelPending = useCallback(
    (chatId: string, chatAccountId: string) =>
      chatStore.chatIds.get(chatAccountId) === chatId &&
      chatStore.pendingRequests.has(chatAccountId),
    [chatStore]
  );

  // Questions this page sent before it was last unmounted and that are still
  // waiting (chatStore.assistantPending): their brand-new chats aren't on the
  // server yet, so they're seeded into the sidebar as local chats.
  const [pendingNewChats] = useState<ChatSession[]>(() =>
    [...chatStore.assistantPending.entries()]
      .filter(([, q]) => q.isNewChat)
      .map(([chatId, q]) => ({
        chat_id: chatId,
        account_id: q.accountId,
        title: null,
        last_message_at: q.sentAt,
        pinned_at: null,
        group_ids: [],
      }))
  );
  const [sessions, setSessions] = useState<ChatSession[]>(pendingNewChats);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  /**
   * Tracks which chat IDs currently have queries in-flight.
   * Using a Set enables concurrent queries across multiple chat sessions
   * and new sessions without blocking each other.
   */
  const [pendingChatIds, setPendingChatIds] = useState<Set<string>>(new Set());
  const pendingChatIdsRef = useRef(pendingChatIds);
  pendingChatIdsRef.current = pendingChatIds;
  /** Chats whose last history read said `pending` (answering on the server). */
  const [historyPendingIds, setHistoryPendingIds] = useState<Set<string>>(
    new Set()
  );
  const historyPendingIdsRef = useRef(historyPendingIds);
  historyPendingIdsRef.current = historyPendingIds;
  /** Chats with a Stop request on its way. */
  const [stoppingChatIds, setStoppingChatIds] = useState<Set<string>>(
    new Set()
  );
  const [input, setInput] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  // A new chat gets its id when the first file is attached (attachments need
  // a chat id before Send); the same id is then used for its first /query.
  const [draft, setDraft] = useState<{
    chatId: string;
    accountId: string;
  } | null>(null);
  const [renaming, setRenaming] = useState<ChatSession | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [deleting, setDeleting] = useState<ChatSession | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>([]);
  const [promptsLoading, setPromptsLoading] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [saveText, setSaveText] = useState<string | null>(null);

  const sessionIdRef = useRef(generateSessionId());
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeChatIdRef = useRef(activeChatId);
  /** Threads we already hold (server-fetched or seeded locally) — no refetch. */
  const loadedThreadsRef = useRef<Set<string>>(
    new Set(pendingNewChats.map((c) => c.chat_id))
  );
  /** Chats created client-side that the sessions list may not show yet. */
  const localSessionIdsRef = useRef<Set<string>>(
    new Set(pendingNewChats.map((c) => c.chat_id))
  );
  /** Archived chats — never resurrect them from a stale sessions response. */
  const removedSessionIdsRef = useRef<Set<string>>(new Set());
  const historyAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  // In-flight queries are NOT aborted on unmount: leaving the page while an
  // answer is coming (e.g. a Deep dive) must not lose it. They're tracked in
  // chatStore.assistantPending, which a remounted page picks up.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      historyAbortRef.current?.abort();
    };
  }, []);

  // -------------------------------------------------------------------------
  // Sessions (sidebar) loading
  // -------------------------------------------------------------------------

  /**
   * Server list + local reconciliation: drop archived chats, and keep
   * locally created chats visible until the server lists them (a brand-new
   * chat can lag a sessions refetch by a moment).
   */
  const mergeSessionList = useCallback(
    (server: ChatSession[], local: ChatSession[]): ChatSession[] => {
      const kept = server.filter(
        (s) => !removedSessionIdsRef.current.has(s.chat_id)
      );
      const serverIds = new Set(kept.map((s) => s.chat_id));
      const extras: ChatSession[] = [];
      for (const id of localSessionIdsRef.current) {
        if (serverIds.has(id)) {
          localSessionIdsRef.current.delete(id);
          continue;
        }
        const localSession = local.find((s) => s.chat_id === id);
        if (localSession) extras.push(localSession);
      }
      return [...extras, ...kept];
    },
    []
  );

  const refreshSessions = useCallback(async () => {
    try {
      const res = await chatApi.listSessions(getUserId());
      if (!mountedRef.current) return;
      setSessions((prev) => mergeSessionList(res.sessions, prev));
    } catch {
      // Best-effort refresh — keep showing what we already have.
    }
  }, [mergeSessionList]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await chatApi.listSessions(getUserId());
        if (cancelled || !mountedRef.current) return;
        // prev: chats seeded from still-pending questions (see above).
        setSessions((prev) => mergeSessionList(res.sessions, prev));
      } catch (error) {
        if (cancelled) return;
        toast.error('Could not load your chats', {
          description: errorText(error),
        });
      } finally {
        if (!cancelled) setSessionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mergeSessionList]);

  // Default the account picker to the app-wide selection until a chat overrides it.
  useEffect(() => {
    setAccountId((current) => current ?? contextAccountId);
  }, [contextAccountId]);

  // Quick-prompt chips for the empty state — global, fetched once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const items = await promptsApi.listQuickPrompts();
        if (cancelled || !mountedRef.current) return;
        setQuickPrompts(Array.isArray(items) ? items : []);
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to fetch quick prompts:', error);
        setQuickPrompts([]);
      } finally {
        if (!cancelled) setPromptsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Opening a chat
  // -------------------------------------------------------------------------

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  const updateSessionTitle = useCallback((chatId: string, title: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.chat_id === chatId ? { ...s, title } : s))
    );
  }, []);

  /**
   * A call in this tab is waiting for the chat's answer: sent from this page
   * (now or before it was last unmounted) or from the AI Assistant window.
   * Its own reply shows the outcome, so no polling is needed for it.
   */
  const isOwnRequest = useCallback(
    (chatId: string) => {
      if (
        pendingChatIdsRef.current.has(chatId) ||
        chatStore.assistantPending.has(chatId)
      ) {
        return true;
      }
      for (const [chatAccountId, id] of chatStore.chatIds) {
        if (id === chatId && chatStore.pendingRequests.has(chatAccountId)) {
          return true;
        }
      }
      return false;
    },
    [chatStore]
  );

  const setHistoryPending = useCallback((chatId: string, pending: boolean) => {
    setHistoryPendingIds((prev) => {
      if (prev.has(chatId) === pending) return prev;
      const next = new Set(prev);
      if (pending) next.add(chatId);
      else next.delete(chatId);
      return next;
    });
  }, []);

  const setStopping = useCallback((chatIds: string[], stopping: boolean) => {
    setStoppingChatIds((prev) => {
      if (chatIds.every((id) => prev.has(id) === stopping)) return prev;
      const next = new Set(prev);
      for (const id of chatIds) {
        if (stopping) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  /** Shows a chat as the server holds it, including whether it's answering. */
  const applyHistory = useCallback(
    (chatId: string, data: ChatHistoryDetail) => {
      setThreads((prev) => ({
        ...prev,
        [chatId]: mapHistoryMessages(chatId, data.messages),
      }));
      loadedThreadsRef.current.add(chatId);
      if (data.title) updateSessionTitle(chatId, data.title);
      const pending = data.pending === true;
      setHistoryPending(chatId, pending);
      // A request id left from a question that has ended (e.g. answered
      // while the page was reloading) can't stop anything any more.
      if (!pending && !isOwnRequest(chatId)) forgetRequestId(chatId);
    },
    [updateSessionTitle, setHistoryPending, isOwnRequest]
  );

  /** Drops a chat that only existed locally (the server never kept it). */
  const removeLocalChat = useCallback(
    (chatId: string) => {
      localSessionIdsRef.current.delete(chatId);
      loadedThreadsRef.current.delete(chatId);
      setSessions((prev) => prev.filter((s) => s.chat_id !== chatId));
      setThreads((prev) => {
        if (!(chatId in prev)) return prev;
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      if (activeChatIdRef.current === chatId) {
        setSearchParams({}, { replace: true });
      }
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (!activeChatId) return;

    if (loadedThreadsRef.current.has(activeChatId)) {
      const known = sessionsRef.current.find((s) => s.chat_id === activeChatId);
      if (known) setAccountId(known.account_id);
      return;
    }

    const session = sessions.find((s) => s.chat_id === activeChatId);
    if (!session) {
      if (!sessionsLoading) {
        // Maximized from the AI Assistant while a brand-new chat's first
        // answer is still in flight: the server doesn't list it yet. Show it
        // as a local chat; it is reloaded from the server once answered.
        if (accountHint && isPanelPending(activeChatId, accountHint)) {
          localSessionIdsRef.current.add(activeChatId);
          loadedThreadsRef.current.add(activeChatId);
          setAccountId(accountHint);
          setSessions((prev) =>
            prev.some((s) => s.chat_id === activeChatId)
              ? prev
              : [
                  {
                    chat_id: activeChatId,
                    account_id: accountHint,
                    title: null,
                    last_message_at: new Date().toISOString(),
                    pinned_at: null,
                    group_ids: [],
                  },
                  ...prev,
                ]
          );
          return;
        }
        toast.error('Chat not found', {
          description: 'It may have been deleted.',
        });
        // Opened from the AI Assistant's maximize: keep its account so the
        // user can carry on with a new chat on the same account.
        if (accountHint) setAccountId(accountHint);
        setSearchParams({}, { replace: true });
        void refreshSessions();
      }
      return;
    }

    const effectChatId = activeChatId;
    const accountForChat = session.account_id;
    historyAbortRef.current?.abort();
    const controller = new AbortController();
    historyAbortRef.current = controller;
    setHistoryLoading(true);
    setAccountId(accountForChat);

    (async () => {
      try {
        const data = await chatApi.getHistory(
          effectChatId,
          accountForChat,
          getUserId()
        );
        if (controller.signal.aborted || !mountedRef.current) return;
        if (data.chat_id === null) {
          toast.error('Chat not found', {
            description: 'It may have been deleted.',
          });
          setSearchParams({}, { replace: true });
          void refreshSessions();
          return;
        }
        applyHistory(effectChatId, data);
      } catch (error) {
        if (controller.signal.aborted || !mountedRef.current) return;
        toast.error('Could not load the conversation', {
          description: errorText(error),
        });
      } finally {
        if (!controller.signal.aborted) setHistoryLoading(false);
      }
    })();
  }, [
    activeChatId,
    sessions,
    sessionsLoading,
    accountHint,
    isPanelPending,
    setSearchParams,
    refreshSessions,
    applyHistory,
  ]);

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------

  const activeSession = activeChatId
    ? (sessions.find((s) => s.chat_id === activeChatId) ?? null)
    : null;
  const thread = activeChatId ? (threads[activeChatId] ?? []) : [];
  const locked = activeChatId !== null;
  // Files attached in the chat box on screen (the open chat, or the new
  // chat's draft id).
  const composerChatId = activeChatId ?? draft?.chatId ?? null;
  const attachments = useChatAttachments(composerChatId);
  // A new chat with files attached stays on the account they were attached
  // for: the server ties the chat to it with the first attachment.
  const draftAttachedAccount =
    !activeChatId && draft && attachments.items.length > 0
      ? draft.accountId
      : null;
  // A new chat only starts on an account the user can still access. Opening
  // an old chat sets `accountId` to that chat's account, which may have been
  // revoked since; "New chat" must not carry it over — the user picks one.
  const draftAccountId =
    accountId && clients.some((c) => c.account_id === accountId)
      ? accountId
      : null;
  const effectiveAccountId = locked
    ? (activeSession?.account_id ?? accountId)
    : (draftAttachedAccount ?? draftAccountId);
  const accountName =
    clients.find((c) => c.account_id === effectiveAccountId)?.hospital_name ??
    null;
  // An opened chat whose account the user no longer has: the header says so
  // instead of showing the raw account id.
  const accountUnavailable =
    locked && Boolean(effectiveAccountId) && !clientsLoading && !accountName;
  const accountOptions = useMemo(
    () => clients.map((c) => ({ value: c.account_id, label: c.hospital_name })),
    [clients]
  );
  const accountNameOf = useCallback(
    (id: string) =>
      clients.find((c) => c.account_id === id)?.hospital_name ?? null,
    [clients]
  );

  // A reply for this chat still running in the AI Assistant window.
  const handoffAccount = activeSession?.account_id ?? accountHint;
  const panelPending = Boolean(
    activeChatId &&
    handoffAccount &&
    isPanelPending(activeChatId, handoffAccount)
  );
  // A question this page sent before it was unmounted (the user left and
  // came back) and that is still waiting: this mount didn't send it, so it
  // isn't in pendingChatIds or the thread.
  const orphanPending = useCallback(
    (chatId: string) =>
      chatStore.assistantPending.has(chatId) && !pendingChatIds.has(chatId),
    [chatStore, pendingChatIds]
  );
  // storeTick: assistantPending is mutated outside React.
  const orphanQuestion =
    activeChatId && storeTick >= 0 && orphanPending(activeChatId)
      ? chatStore.assistantPending.get(activeChatId)!.question
      : null;

  // Its question isn't on the server yet — show it after the loaded thread
  // (skipping it if the server already returned it).
  const displayThread = useMemo(() => {
    if (orphanQuestion) {
      return thread.some(
        (t) => t.isUser && t.text.trim() === orphanQuestion.text.trim()
      )
        ? thread
        : [...thread, orphanQuestion];
    }
    if (!panelPending || !handoffAccount) return thread;
    const asked = chatStore.pendingMessages.get(handoffAccount) ?? [];
    const extra = asked.filter(
      (m) => !thread.some((t) => t.isUser && t.text.trim() === m.text.trim())
    );
    return extra.length > 0 ? [...thread, ...extra] : thread;
    // storeTick: pendingMessages is mutated outside React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    thread,
    orphanQuestion,
    panelPending,
    handoffAccount,
    chatStore,
    storeTick,
  ]);

  const showEmptyState = displayThread.length === 0 && !historyLoading;

  // Per-chat message limit (src/utils/chatLimit.ts), shared with the AI
  // Assistant: at the limit this chat stops taking messages.
  const chatLimit = useChatLimit(
    activeChatId,
    displayThread.filter((m) => m.isUser).length
  );

  /**
   * True only when the in-flight query belongs to the chat currently on screen
   * (sent here, or still running from the AI Assistant window). Other chats
   * running in the background will not show loading dots here.
   */
  const ownPendingForActiveChat =
    Boolean(activeChatId && pendingChatIds.has(activeChatId)) ||
    panelPending ||
    orphanQuestion !== null;

  /**
   * Chats the server says are answering: their history read said `pending`,
   * or the sessions list says `is_answering` (asked in any tab or device).
   */
  const answeringIds = useMemo(() => {
    const ids = new Set(historyPendingIds);
    for (const s of sessions) if (s.is_answering) ids.add(s.chat_id);
    return ids;
  }, [historyPendingIds, sessions]);

  /** The chat on screen is answering a question no call of ours waits for. */
  const activeAnsweringElsewhere =
    Boolean(activeChatId && answeringIds.has(activeChatId)) &&
    !ownPendingForActiveChat;

  const isPendingForActiveChat =
    ownPendingForActiveChat || activeAnsweringElsewhere;

  // Stop only for a question this tab sent (it holds the request id, kept
  // across a refresh); one asked in another tab can't be stopped from here.
  const canStopActiveChat =
    isPendingForActiveChat && getRequestId(activeChatId) !== null;
  const stoppingActiveChat = Boolean(
    activeChatId && stoppingChatIds.has(activeChatId)
  );

  // Sidebar spinner for the handed-off chat, for questions left pending by
  // an earlier mount of this page, and for chats answering elsewhere.
  const sidebarPendingChatIds = useMemo(() => {
    const ids = new Set(pendingChatIds);
    if (panelPending && activeChatId) ids.add(activeChatId);
    for (const id of chatStore.assistantPending.keys()) ids.add(id);
    for (const id of answeringIds) ids.add(id);
    return ids;
    // storeTick: assistantPending is mutated outside React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pendingChatIds,
    panelPending,
    activeChatId,
    chatStore,
    storeTick,
    answeringIds,
  ]);

  // -------------------------------------------------------------------------
  // Sending
  // -------------------------------------------------------------------------

  const pollTitle = useCallback(
    async (chatId: string, chatAccountId: string) => {
      for (let attempt = 0; attempt < TITLE_POLL_MAX_ATTEMPTS; attempt++) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, TITLE_POLL_INTERVAL_MS)
        );
        if (!mountedRef.current) return;
        try {
          const res = await chatApi.getTitle(
            chatId,
            chatAccountId,
            getUserId()
          );
          if (!mountedRef.current || res.chat_id === null) return;
          if (res.title) {
            updateSessionTitle(chatId, res.title);
            return;
          }
        } catch {
          // Transient — keep polling until the attempts run out.
        }
      }
    },
    [updateSessionTitle]
  );

  /** Re-read one chat from the server without the loading state. */
  const reloadThread = useCallback(
    async (chatId: string, chatAccountId: string) => {
      try {
        const data = await chatApi.getHistory(
          chatId,
          chatAccountId,
          getUserId()
        );
        if (!mountedRef.current || data.chat_id === null) return;
        applyHistory(chatId, data);
      } catch (error) {
        if (!mountedRef.current) return;
        toast.error('Could not load the conversation', {
          description: errorText(error),
        });
      }
    },
    [applyHistory]
  );

  /**
   * After a failed /query: the server has usually saved the question with
   * the reason (e.g. "took too long"), so show what it holds and the user
   * sees the same after a refresh. Kept local when the server has no answer
   * row for this question (it failed before being saved).
   */
  const reloadAfterFailure = useCallback(
    async (chatId: string, chatAccountId: string, question: string) => {
      try {
        const data = await chatApi.getHistory(
          chatId,
          chatAccountId,
          getUserId()
        );
        if (!mountedRef.current || data.chat_id === null) return;
        if (data.pending || historyAnswered(data.messages, question)) {
          applyHistory(chatId, data);
        }
      } catch {
        // The local error message already explains what happened.
      }
    },
    [applyHistory]
  );

  /**
   * After a stopped reply. A question stopped before it was saved leaves
   * nothing on the server (a brand-new chat is removed): the text goes back
   * into the box.
   */
  const syncAfterStop = useCallback(
    async (
      chatId: string,
      chatAccountId: string,
      question: string,
      wasNewChat: boolean
    ) => {
      try {
        const data = await chatApi.getHistory(
          chatId,
          chatAccountId,
          getUserId()
        );
        if (!mountedRef.current) return;
        const saved =
          data.chat_id !== null &&
          data.messages.some(
            (m) =>
              m.role === 'user' &&
              sameMessageText(m.content.replace(/\\n/g, '\n'), question)
          );
        if (!saved)
          setInput((current) => (current.trim() ? current : question));
        if (data.chat_id === null) {
          if (wasNewChat) removeLocalChat(chatId);
          return;
        }
        applyHistory(chatId, data);
      } catch {
        // The local "stopped" marker stays until the chat is next loaded.
      }
    },
    [applyHistory, removeLocalChat]
  );

  // ---- Chats answering elsewhere (another tab, device, or before a refresh)

  // The chat on screen: re-read its history until `pending` turns false.
  const activeAccountForPoll = activeSession?.account_id ?? null;
  /** Chats a poll already re-read when they stopped answering. */
  const syncedAnsweredRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!activeAnsweringElsewhere || !activeChatId || !activeAccountForPoll) {
      return;
    }
    const chatId = activeChatId;
    const chatAccountId = activeAccountForPoll;
    let busy = false;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const data = await chatApi.getHistory(
          chatId,
          chatAccountId,
          getUserId()
        );
        if (cancelled || !mountedRef.current || data.chat_id === null) return;
        if (data.pending) return;
        syncedAnsweredRef.current.add(chatId);
        applyHistory(chatId, data);
        setSessions((prev) =>
          prev.map((s) =>
            s.chat_id === chatId ? { ...s, is_answering: false } : s
          )
        );
        void refreshSessions();
      } catch {
        // Transient: try again on the next tick.
      } finally {
        busy = false;
      }
    }, SERVER_PENDING_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    activeAnsweringElsewhere,
    activeChatId,
    activeAccountForPoll,
    applyHistory,
    refreshSessions,
  ]);

  // The sidebar: nothing says when `is_answering` turns false, so re-read
  // the sessions list while a chat answers a question none of ours waits for.
  const sessionsNeedPolling = sessions.some(
    (s) => s.is_answering && !isOwnRequest(s.chat_id)
  );
  useEffect(() => {
    if (!sessionsNeedPolling) return;
    const timer = window.setInterval(
      () => void refreshSessions(),
      SERVER_PENDING_POLL_MS
    );
    return () => window.clearInterval(timer);
  }, [sessionsNeedPolling, refreshSessions]);

  // A chat stopped answering: one on screen is re-read (unless a poll just
  // did); others load fresh when next opened.
  const prevAnsweringRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const prev = prevAnsweringRef.current;
    prevAnsweringRef.current = answeringIds;
    for (const chatId of prev) {
      if (answeringIds.has(chatId)) continue;
      if (syncedAnsweredRef.current.delete(chatId)) continue;
      if (isOwnRequest(chatId)) continue;
      // (Its request id is forgotten when a history read confirms it ended.)
      if (activeChatIdRef.current !== chatId) {
        loadedThreadsRef.current.delete(chatId);
        continue;
      }
      const session = sessionsRef.current.find((s) => s.chat_id === chatId);
      if (session) void reloadThread(chatId, session.account_id);
    }
  }, [answeringIds, isOwnRequest, reloadThread]);

  // Leaving a chat whose history said `pending`: its history is no longer
  // polled, so the sidebar spinner hands over to the sessions list (marked
  // answering until a sessions read says otherwise, which the sessions poll
  // above then fetches).
  const prevActiveChatIdRef = useRef(activeChatId);
  useEffect(() => {
    const prev = prevActiveChatIdRef.current;
    prevActiveChatIdRef.current = activeChatId;
    if (
      prev &&
      prev !== activeChatId &&
      historyPendingIdsRef.current.has(prev)
    ) {
      setSessions((list) =>
        list.map((s) => (s.chat_id === prev ? { ...s, is_answering: true } : s))
      );
      setHistoryPending(prev, false);
      void refreshSessions();
    }
  }, [activeChatId, setHistoryPending, refreshSessions]);

  // When the AI Assistant's in-flight reply lands, load the chat from the
  // server so the answer (and its sources) appear here.
  const handoffRef = useRef<{ chatId: string; accountId: string } | null>(null);
  useEffect(() => {
    if (panelPending && activeChatId && handoffAccount) {
      handoffRef.current = { chatId: activeChatId, accountId: handoffAccount };
      return;
    }
    const handoff = handoffRef.current;
    if (!handoff || isPanelPending(handoff.chatId, handoff.accountId)) return;
    handoffRef.current = null;
    void reloadThread(handoff.chatId, handoff.accountId);
    void refreshSessions();
    const known = sessionsRef.current.find((s) => s.chat_id === handoff.chatId);
    if (!known?.title) void pollTitle(handoff.chatId, handoff.accountId);
  }, [
    storeTick,
    panelPending,
    activeChatId,
    handoffAccount,
    isPanelPending,
    reloadThread,
    refreshSessions,
    pollTitle,
  ]);

  // A question left pending by an earlier mount was answered (or failed):
  // the answer is on the server, so the chat is re-read from there. Chats
  // not on screen are just marked to load fresh when opened.
  const orphansRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    for (const [chatId, q] of chatStore.assistantPending) {
      if (!pendingChatIds.has(chatId))
        orphansRef.current.set(chatId, q.accountId);
    }
    for (const [chatId, chatAccountId] of [...orphansRef.current]) {
      if (chatStore.assistantPending.has(chatId)) continue;
      orphansRef.current.delete(chatId);
      const finalId = chatStore.assistantRenamed.get(chatId) ?? chatId;
      chatStore.assistantRenamed.delete(chatId);
      loadedThreadsRef.current.delete(chatId);
      if (finalId !== chatId) {
        localSessionIdsRef.current.delete(chatId);
        setSessions((prev) => prev.filter((s) => s.chat_id !== chatId));
      }
      void refreshSessions();
      if (activeChatIdRef.current === chatId) {
        if (finalId !== chatId) {
          setSearchParams({ chat: finalId }, { replace: true });
        } else {
          void reloadThread(chatId, chatAccountId);
        }
        void pollTitle(finalId, chatAccountId);
      }
    }
  }, [
    storeTick,
    chatStore,
    pendingChatIds,
    reloadThread,
    refreshSessions,
    pollTitle,
    setSearchParams,
  ]);

  /**
   * `deepDiveAccountId`: a deep-dive handoff — start the new chat on that
   * account and replace the history entry that carried the question.
   */
  const handleSend = async (raw: string, deepDiveAccountId?: string) => {
    const text = raw.trim();
    if (!text) return;
    // Prevent double-sending in the SAME chat if it is already waiting for a
    // response (sent here, or still running from the AI Assistant window).
    if (isPendingForActiveChat) return;
    // An old chat whose account no longer exists (deleted, or access
    // removed) is read-only. A deep dive always starts a new chat instead.
    if (!deepDiveAccountId && accountUnavailable) return;
    // Attached files must be read (or removed, if they failed) first.
    if (!deepDiveAccountId && attachments.blockedReason) {
      toast.warning(attachments.blockedReason);
      return;
    }

    const chatAccount = deepDiveAccountId ?? effectiveAccountId;
    if (!chatAccount) {
      toast.warning('Choose a target account first');
      return;
    }

    let chatId = activeChatId;
    const isNewChat = chatId === null;
    // Every message counts toward this chat's limit. At the limit nothing
    // is sent, the draft stays in the box, and the new-chat options open.
    // A new chat uses the id its attachments were uploaded to. A deep dive
    // starts its own chat and sends no attachments.
    const draftChatId =
      !deepDiveAccountId && draft?.accountId === chatAccount
        ? draft.chatId
        : null;
    const newChatId = chatId ?? draftChatId ?? crypto.randomUUID();
    if (!chatLimit.trySend(newChatId, thread.filter((m) => m.isUser).length)) {
      chatLimit.showNewChatOptions();
      return;
    }
    // This message's files: sent with it, and the chips cleared.
    const sentDocs = deepDiveAccountId ? [] : attachments.take(newChatId);
    if (draftChatId && draftChatId === newChatId) setDraft(null);
    if (chatId === null) {
      chatId = newChatId;
      localSessionIdsRef.current.add(newChatId);
      loadedThreadsRef.current.add(newChatId);
      setAccountId(chatAccount);
      setSessions((prev) => [
        {
          chat_id: newChatId,
          account_id: chatAccount,
          title: null,
          last_message_at: new Date().toISOString(),
          pinned_at: null,
          group_ids: [],
        },
        ...prev,
      ]);
      setSearchParams(
        { chat: newChatId },
        { replace: deepDiveAccountId !== undefined }
      );
    }
    const targetChatId = chatId;

    const userMessage: ChatMessage = {
      id: `local-${Date.now()}`,
      text,
      isUser: true,
      timestamp: new Date(),
      ...(sentDocs.length > 0
        ? {
            attachments: sentDocs.map((d) => ({
              id: d.id,
              name: d.name,
              file_name: d.file_name,
            })),
          }
        : {}),
    };
    setThreads((prev) => ({
      ...prev,
      [targetChatId]: [...(prev[targetChatId] ?? []), userMessage],
    }));
    setInput('');
    setPendingChatIds((prev) => new Set(prev).add(targetChatId));
    // Kept app-wide too, so the question survives leaving the page.
    chatStore.assistantPending.set(targetChatId, {
      accountId: chatAccount,
      question: userMessage,
      isNewChat,
      sentAt: new Date().toISOString(),
    });
    chatStore.notify();

    // A fresh id per question names it for Stop; kept in sessionStorage so
    // Stop still works after a refresh, and forgotten when the call ends.
    const requestId = createRequestId();
    const previousRequestId = getRequestId(targetChatId);
    rememberRequestId(targetChatId, requestId);

    let finalChatId = targetChatId;
    try {
      const result = await sendChatQuery(
        {
          account_id: chatAccount,
          user_id: getUserId(),
          session_id: sessionIdRef.current,
          query: text,
          chat_id: targetChatId,
          ...(sentDocs.length > 0
            ? { document_ids: sentDocs.map((d) => d.id) }
            : {}),
        },
        { requestId }
      );

      finalChatId = result.chat_id;
      if (finalChatId !== targetChatId) {
        moveRequestId(targetChatId, finalChatId);
        // A page remounted meanwhile is still showing the sent id; the
        // pending entry moves with the chat (as pendingChatIds does below).
        chatStore.assistantRenamed.set(targetChatId, finalChatId);
        const entry = chatStore.assistantPending.get(targetChatId);
        chatStore.assistantPending.delete(targetChatId);
        if (entry) chatStore.assistantPending.set(finalChatId, entry);
        moveChatCount(getUserId(), targetChatId, finalChatId);
        setThreads((prev) => {
          const next = { ...prev };
          const curThread = next[targetChatId] ?? [];
          delete next[targetChatId];
          next[finalChatId] = curThread;
          return next;
        });
        loadedThreadsRef.current.delete(targetChatId);
        // Mark the final server-assigned chat ID as already loaded so the
        // history-fetch effect doesn't overwrite our freshly saved response
        // when the user navigates back to this chat.
        loadedThreadsRef.current.add(finalChatId);
        localSessionIdsRef.current.delete(targetChatId);
        localSessionIdsRef.current.add(finalChatId);
        setSessions((prev) =>
          prev.map((s) =>
            s.chat_id === targetChatId ? { ...s, chat_id: finalChatId } : s
          )
        );
        // Only update the URL if the user is still looking at that chat.
        if (activeChatIdRef.current === targetChatId) {
          setSearchParams({ chat: finalChatId }, { replace: true });
        }
        setPendingChatIds((prev) => {
          const next = new Set(prev);
          next.delete(targetChatId);
          next.add(finalChatId);
          return next;
        });
      }

      if (isStoppedReply(result)) {
        // Stopped: a marker under the question, not an error. The server
        // has saved the same marker (or nothing, when stopped before the
        // question was saved), so the chat is re-read from there.
        const stoppedMessage: ChatMessage = {
          id: `stopped-${Date.now()}`,
          text: STOPPED_ANSWER_TEXT,
          isUser: false,
          timestamp: new Date(),
          stopped: true,
        };
        setThreads((prev) => ({
          ...prev,
          [finalChatId]: [...(prev[finalChatId] ?? []), stoppedMessage],
        }));
        void syncAfterStop(finalChatId, chatAccount, text, isNewChat);
        void refreshSessions();
        return;
      }

      const botMessage: ChatMessage = {
        id: `bot-${Date.now()}`,
        text: result.answer.replace(/\\n/g, '\n'),
        isUser: false,
        timestamp: new Date(),
        sources: result.sources,
      };
      setThreads((prev) => ({
        ...prev,
        [finalChatId]: [...(prev[finalChatId] ?? []), botMessage],
      }));
      setSessions((prev) =>
        prev.map((s) =>
          s.chat_id === finalChatId
            ? { ...s, last_message_at: new Date().toISOString() }
            : s
        )
      );

      if (isNewChat) void pollTitle(finalChatId, chatAccount);
      void refreshSessions();
    } catch (error) {
      if (isChatBusy(error)) {
        // 409: the chat is answering another question (another tab or
        // device). Nothing was saved: take the question back out, give the
        // text back, and show the chat as answering until that answer lands.
        if (previousRequestId)
          rememberRequestId(targetChatId, previousRequestId);
        if (!mountedRef.current) return;
        setThreads((prev) => ({
          ...prev,
          [targetChatId]: (prev[targetChatId] ?? []).filter(
            (m) => m.id !== userMessage.id
          ),
        }));
        setInput((current) => (current.trim() ? current : text));
        toast.warning('This chat is still answering', {
          description:
            'Wait for the answer, or stop it, before asking another question.',
        });
        if (isNewChat) {
          removeLocalChat(targetChatId);
        } else {
          setHistoryPending(targetChatId, true);
          void reloadThread(targetChatId, chatAccount);
        }
        return;
      }
      if (!mountedRef.current) return;
      // The files weren't used: put them back so the question can be retried.
      attachments.restore(targetChatId, sentDocs);
      toast.error('Could not send your message', {
        description: errorText(error),
      });
      const errorMessage: ChatMessage = {
        id: `error-${Date.now()}`,
        text: 'Something went wrong while sending that. Please try again.',
        isUser: false,
        timestamp: new Date(),
        error: true,
      };
      setThreads((prev) => ({
        ...prev,
        [targetChatId]: [...(prev[targetChatId] ?? []), errorMessage],
      }));
      // The server usually saved the question with the reason (e.g. "took
      // too long"): show that, as a refresh would.
      void reloadAfterFailure(targetChatId, chatAccount, text);
    } finally {
      forgetRequestId(targetChatId, requestId);
      forgetRequestId(finalChatId, requestId);
      setStopping([targetChatId, finalChatId], false);
      chatStore.assistantPending.delete(targetChatId);
      chatStore.assistantPending.delete(finalChatId);
      chatStore.notify();
      setPendingChatIds((prev) => {
        const next = new Set(prev);
        next.delete(targetChatId);
        next.delete(finalChatId);
        return next;
      });
    }
  };

  /**
   * Stop: POST /query/{request_id}/stop with the id this tab sent the
   * question with. When a call of ours is waiting, it resolves with
   * `{stopped: true}` and handleSend shows the marker; otherwise (e.g. after
   * a refresh) the chat is re-read, which shows it. `not_running`: the
   * answer was already ready and arrives (or has arrived) as normal.
   */
  const handleStop = async () => {
    const chatId = activeChatId;
    const requestId = getRequestId(chatId);
    if (!chatId || !requestId) return;
    const chatAccountId = activeSession?.account_id ?? handoffAccount ?? null;
    setStopping([chatId], true);
    let keepStopping = false;
    try {
      const res = await chatApi.stopQuery(requestId);
      if (!mountedRef.current) return;
      if (isOwnRequest(chatId)) {
        // The waiting call ends the spinner when its stopped reply lands.
        keepStopping = res.status === 'stopped';
        return;
      }
      forgetRequestId(chatId, requestId);
      if (chatAccountId) void reloadThread(chatId, chatAccountId);
    } catch (error) {
      if (!mountedRef.current) return;
      toast.error('Could not stop the answer', {
        description: errorText(error),
      });
    } finally {
      if (!keepStopping) setStopping([chatId], false);
    }
  };

  // Deep dive from a Home insight (InsightDetailDialog): its question arrives
  // in router state and opens a new chat on the insight's account. Waits for
  // the sessions list so the new chat isn't dropped from the sidebar when
  // that first load lands.
  // Coming back to Chat Assistant (e.g. from the sidebar) while a question
  // sent here is still waiting: open that chat, so the question shows.
  const reopenedPendingRef = useRef(false);
  useEffect(() => {
    if (reopenedPendingRef.current) return;
    reopenedPendingRef.current = true;
    if (activeChatId || readDeepDiveState(location.state)) return;
    const latest = [...chatStore.assistantPending.entries()].sort((a, b) =>
      b[1].sentAt.localeCompare(a[1].sentAt)
    )[0];
    if (latest) setSearchParams({ chat: latest[0] }, { replace: true });
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Attach button: uploads to the open chat, or to the new chat's draft id. */
  const attachFiles = (files: File[]) => {
    if (accountUnavailable || chatLimit.reached) return;
    if (!effectiveAccountId) {
      toast.warning('Choose a target account first');
      return;
    }
    let target: AttachTarget;
    if (activeChatId) {
      // account_id only while the chat has no messages yet.
      const hasMessages = displayThread.some((m) => m.isUser);
      target = {
        chatId: activeChatId,
        accountId: hasMessages ? undefined : effectiveAccountId,
      };
    } else {
      const current =
        draft?.accountId === effectiveAccountId
          ? draft
          : { chatId: crypto.randomUUID(), accountId: effectiveAccountId };
      if (current !== draft) setDraft(current);
      target = current;
    }
    attachments.add(target, files);
  };
  const composerAttachments = {
    control: attachments,
    onPick: attachFiles,
    hideButton: accountUnavailable || chatLimit.reached,
  };

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;
  const consumedDeepDiveRef = useRef<string | null>(null);
  useEffect(() => {
    const deepDive = readDeepDiveState(location.state);
    if (!deepDive || sessionsLoading) return;
    if (consumedDeepDiveRef.current === location.key) return;
    consumedDeepDiveRef.current = location.key;
    // handleSend opens the new chat with a replacing navigation, which also
    // drops this state: Back or a reload never re-sends the question.
    setAccountId(deepDive.accountId);
    void handleSendRef.current(deepDive.query, deepDive.accountId);
  }, [location, sessionsLoading]);

  // -------------------------------------------------------------------------
  // Sidebar actions
  // -------------------------------------------------------------------------

  const handleSelect = (session: ChatSession) => {
    if (session.chat_id === activeChatIdRef.current) return;
    historyAbortRef.current?.abort();
    setHistoryLoading(false);
    setAccountId(session.account_id);
    setSearchParams({ chat: session.chat_id });
  };

  /** Opens a new, blank chat: nothing from the previous one carries over. */
  const handleNewChat = () => {
    historyAbortRef.current?.abort();
    setHistoryLoading(false);
    setInput('');
    setSearchParams({});
  };

  const submitRename = async (title: string) => {
    if (!renaming) return;
    const session = renaming;
    const trimmed = title.trim().slice(0, MAX_TITLE_LENGTH);
    if (!trimmed) return;
    setRenameBusy(true);
    setSessions((prev) =>
      prev.map((s) =>
        s.chat_id === session.chat_id ? { ...s, title: trimmed } : s
      )
    );
    try {
      const res = await chatApi.renameChat(
        session.chat_id,
        session.account_id,
        getUserId(),
        trimmed
      );
      if (res.chat_id === null) {
        toast.error('Chat not found', {
          description: 'It may have been deleted.',
        });
        setSessions((prev) =>
          prev.filter((s) => s.chat_id !== session.chat_id)
        );
        if (activeChatIdRef.current === session.chat_id) {
          setSearchParams({}, { replace: true });
        }
      }
    } catch (error) {
      toast.error('Could not rename chat', { description: errorText(error) });
    } finally {
      setRenameBusy(false);
      setRenaming(null);
    }
  };

  const handlePin = async (session: ChatSession) => {
    const next = session.pinned_at === null;
    const stamp = new Date().toISOString();
    setSessions((prev) =>
      prev.map((s) =>
        s.chat_id === session.chat_id
          ? { ...s, pinned_at: next ? stamp : null }
          : s
      )
    );
    try {
      const res = await chatApi.pinChat(
        session.chat_id,
        session.account_id,
        getUserId(),
        next
      );
      if (res.chat_id === null) {
        toast.error('Chat not found', {
          description: 'It may have been deleted.',
        });
        void refreshSessions();
      }
    } catch (error) {
      setSessions((prev) =>
        prev.map((s) =>
          s.chat_id === session.chat_id
            ? { ...s, pinned_at: session.pinned_at }
            : s
        )
      );
      toast.error(next ? 'Could not pin chat' : 'Could not unpin chat', {
        description: errorText(error),
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const session = deleting;
    setDeleteBusy(true);
    try {
      await chatApi.archiveChat(
        session.chat_id,
        session.account_id,
        getUserId()
      );
      removedSessionIdsRef.current.add(session.chat_id);
      localSessionIdsRef.current.delete(session.chat_id);
      loadedThreadsRef.current.delete(session.chat_id);
      setSessions((prev) => prev.filter((s) => s.chat_id !== session.chat_id));
      setThreads((prev) => {
        if (!(session.chat_id in prev)) return prev;
        const next = { ...prev };
        delete next[session.chat_id];
        return next;
      });
      if (activeChatIdRef.current === session.chat_id) {
        historyAbortRef.current?.abort();
        setSearchParams({}, { replace: true });
      }
      setDeleting(null);
    } catch (error) {
      toast.error('Could not delete chat', { description: errorText(error) });
    } finally {
      setDeleteBusy(false);
    }
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const composerPlaceholder = accountUnavailable
    ? 'This account is no longer available. Start a new chat to continue.'
    : chatLimit.reached
      ? 'This chat is full. Start a new chat to continue.'
      : thread.length > 0
        ? 'Ask a follow-up...'
        : accountName
          ? `Ask about ${accountName}...`
          : 'Ask about target account...';

  return (
    <div
      // One joined card: the sidebar's border-r is the divider between the
      // chat list and the conversation (ChatGPT-style), not two cards + gap.
      // Flush to the content area's edges — no frame, radius or shadow.
      className="flex h-full w-full overflow-hidden min-h-0 bg-white"
      data-purpose="workspace-wrapper"
    >
      {/* LeftSidebar */}
      <ChatSidebar
        sessions={sessions}
        selectedChatId={activeChatId}
        loading={sessionsLoading}
        accountNameOf={accountNameOf}
        accountOptions={accountOptions}
        pendingChatIds={sidebarPendingChatIds}
        onNewChat={() => handleNewChat()}
        onSelect={handleSelect}
        onRename={setRenaming}
        onPin={(session) => void handlePin(session)}
        onDelete={setDeleting}
      />

      {/* MainWorkspace */}
      <main
        className="flex-1 min-w-0 min-h-0 flex flex-col bg-white overflow-hidden relative"
        data-purpose="chat-main-container"
      >
        <ConversationHeader
          title={activeSession?.title ?? 'New chat'}
          accountId={effectiveAccountId}
          accountName={accountName}
          accountUnavailable={accountUnavailable}
          accountOptions={accountOptions}
          locked={locked || draftAttachedAccount !== null}
          onSelectAccount={setAccountId}
          extra={<ChatUsageIndicator limit={chatLimit} />}
        />

        {showEmptyState ? (
          /* Empty State Viewport with Centered Hero and Bottom Composer */
          <div
            className="flex-1 flex flex-col justify-between overflow-y-auto px-6 "
            data-purpose="chat-viewport"
          >
            <ChatEmptyState
              variant={effectiveAccountId ? 'ready' : 'choose-account'}
              prompts={quickPrompts}
              promptsLoading={promptsLoading}
              // Same as the AI Assistant window: a quick prompt starts the
              // conversation right away instead of only filling the box.
              onPickPrompt={(text) => void handleSend(text)}
            />

            <Composer
              value={input}
              onChange={setInput}
              onSend={() => void handleSend(input)}
              onOpenLibrary={() => setLibraryOpen(true)}
              disabled={
                !effectiveAccountId || historyLoading || accountUnavailable
              }
              pending={isPendingForActiveChat}
              placeholder={composerPlaceholder}
              attachments={composerAttachments}
              onStop={canStopActiveChat ? () => void handleStop() : undefined}
              stopping={stoppingActiveChat}
            />
          </div>
        ) : (
          /* Populated Message Thread Viewport */
          <div
            className="flex-1 flex flex-col min-h-0 overflow-hidden"
            data-purpose="chat-viewport"
          >
            <MessageThread
              messages={displayThread}
              pending={isPendingForActiveChat}
              loading={historyLoading}
              onSaveMessage={setSaveText}
            />

            <div className="px-6 pb-6 pt-2 shrink-0 bg-slate-50/60">
              {/* "Running low", or — once this chat is full — the limit
                  message with a way to start a new chat. */}
              <ChatLimitBanner
                limit={chatLimit}
                className="mx-auto mb-3 w-full max-w-3xl"
              />
              <Composer
                value={input}
                onChange={setInput}
                onSend={() => void handleSend(input)}
                onOpenLibrary={() => setLibraryOpen(true)}
                disabled={
                  !effectiveAccountId ||
                  historyLoading ||
                  chatLimit.reached ||
                  accountUnavailable
                }
                pending={isPendingForActiveChat}
                placeholder={composerPlaceholder}
                attachments={composerAttachments}
                onStop={canStopActiveChat ? () => void handleStop() : undefined}
                stopping={stoppingActiveChat}
              />
            </div>
          </div>
        )}
      </main>

      <ChatLimitDialog limit={chatLimit} onStartNewChat={handleNewChat} />

      <RenameChatDialog
        open={renaming !== null}
        initialTitle={renaming?.title ?? ''}
        busy={renameBusy}
        onCancel={() => setRenaming(null)}
        onSubmit={(title) => void submitRename(title)}
      />

      {libraryOpen && (
        <PromptLibrary
          onClose={() => setLibraryOpen(false)}
          onUse={(text) => {
            setLibraryOpen(false);
            // A saved prompt starts the conversation right away.
            void handleSend(text);
          }}
        />
      )}
      {saveText !== null && (
        <SavePromptDialog text={saveText} onClose={() => setSaveText(null)} />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete chat"
        confirmLabel="Delete"
        busy={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      >
        <p>
          “{deleting?.title ?? 'New chat'}” will be removed from your sidebar
          and can no longer be opened.
        </p>
      </ConfirmDialog>

      <Toaster />
    </div>
  );
}
