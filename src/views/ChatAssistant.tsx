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
  chatApi,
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
import { useChatLimit } from '~/components/chat/useChatLimit';
import { useChatStore } from '~/context/ChatStoreContext';
import { useClientContext } from '~/context/ClientContext';
import type { ChatMessage } from '~/context/chatStore';
import { generateSessionId, getUserId } from '~/utils/chatIdentity';
import { moveChatCount } from '~/utils/chatLimit';
import { readDeepDiveState } from '~/utils/deepDive';

/** The auto-title lands after /query responds; poll gently for a few seconds. */
const TITLE_POLL_INTERVAL_MS = 2500;
const TITLE_POLL_MAX_ATTEMPTS = 5;
const MAX_TITLE_LENGTH = 60;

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
  }));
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
  const { clients, selectedAccountId: contextAccountId } = useClientContext();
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

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  /**
   * Tracks which chat IDs currently have queries in-flight.
   * Using a Set enables concurrent queries across multiple chat sessions
   * and new sessions without blocking each other.
   */
  const [pendingChatIds, setPendingChatIds] = useState<Set<string>>(new Set());
  const [input, setInput] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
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
  const loadedThreadsRef = useRef<Set<string>>(new Set());
  /** Chats created client-side that the sessions list may not show yet. */
  const localSessionIdsRef = useRef<Set<string>>(new Set());
  /** Archived chats — never resurrect them from a stale sessions response. */
  const removedSessionIdsRef = useRef<Set<string>>(new Set());
  const historyAbortRef = useRef<AbortController | null>(null);
  /** In-flight query abort controllers mapped by chat ID to support concurrent chats. */
  const queryAbortsRef = useRef<Map<string, AbortController>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      historyAbortRef.current?.abort();
      for (const controller of queryAbortsRef.current.values()) {
        controller.abort();
      }
      queryAbortsRef.current.clear();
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
        setSessions(mergeSessionList(res.sessions, []));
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
        const mapped = mapHistoryMessages(effectChatId, data.messages);
        setThreads((prev) => ({ ...prev, [effectChatId]: mapped }));
        loadedThreadsRef.current.add(effectChatId);
        if (data.title) updateSessionTitle(effectChatId, data.title);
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
    updateSessionTitle,
  ]);

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------

  const activeSession = activeChatId
    ? (sessions.find((s) => s.chat_id === activeChatId) ?? null)
    : null;
  const thread = activeChatId ? (threads[activeChatId] ?? []) : [];
  const locked = activeChatId !== null;
  const effectiveAccountId = activeSession?.account_id ?? accountId;
  const accountName =
    clients.find((c) => c.account_id === effectiveAccountId)?.hospital_name ??
    null;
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
  // Its question isn't on the server yet — show it after the loaded thread
  // (skipping it if the server already returned it).
  const displayThread = useMemo(() => {
    if (!panelPending || !handoffAccount) return thread;
    const asked = chatStore.pendingMessages.get(handoffAccount) ?? [];
    const extra = asked.filter(
      (m) => !thread.some((t) => t.isUser && t.text.trim() === m.text.trim())
    );
    return extra.length > 0 ? [...thread, ...extra] : thread;
    // storeTick: pendingMessages is mutated outside React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread, panelPending, handoffAccount, chatStore, storeTick]);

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
  const isPendingForActiveChat =
    Boolean(activeChatId && pendingChatIds.has(activeChatId)) || panelPending;

  // Sidebar spinner for the handed-off chat too.
  const sidebarPendingChatIds = useMemo(
    () =>
      panelPending && activeChatId
        ? new Set(pendingChatIds).add(activeChatId)
        : pendingChatIds,
    [pendingChatIds, panelPending, activeChatId]
  );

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
        setThreads((prev) => ({
          ...prev,
          [chatId]: mapHistoryMessages(chatId, data.messages),
        }));
        loadedThreadsRef.current.add(chatId);
        if (data.title) updateSessionTitle(chatId, data.title);
      } catch (error) {
        if (!mountedRef.current) return;
        toast.error('Could not load the conversation', {
          description: errorText(error),
        });
      }
    },
    [updateSessionTitle]
  );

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

    const chatAccount =
      deepDiveAccountId ?? activeSession?.account_id ?? accountId;
    if (!chatAccount) {
      toast.warning('Choose a target account first');
      return;
    }

    let chatId = activeChatId;
    const isNewChat = chatId === null;
    // Every message counts toward this chat's limit. At the limit nothing
    // is sent, the draft stays in the box, and the new-chat options open.
    const newChatId = chatId ?? crypto.randomUUID();
    if (!chatLimit.trySend(newChatId, thread.filter((m) => m.isUser).length)) {
      chatLimit.showNewChatOptions();
      return;
    }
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
    };
    setThreads((prev) => ({
      ...prev,
      [targetChatId]: [...(prev[targetChatId] ?? []), userMessage],
    }));
    setInput('');
    setPendingChatIds((prev) => new Set(prev).add(targetChatId));

    const controller = new AbortController();
    queryAbortsRef.current.set(targetChatId, controller);

    let finalChatId = targetChatId;
    try {
      const result = await sendChatQuery(
        {
          account_id: chatAccount,
          user_id: getUserId(),
          session_id: sessionIdRef.current,
          query: text,
          chat_id: targetChatId,
        },
        controller.signal
      );

      finalChatId = result.chat_id;
      if (finalChatId !== targetChatId) {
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
        queryAbortsRef.current.delete(targetChatId);
        queryAbortsRef.current.set(finalChatId, controller);
        setPendingChatIds((prev) => {
          const next = new Set(prev);
          next.delete(targetChatId);
          next.add(finalChatId);
          return next;
        });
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
      if (!mountedRef.current) return;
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
    } finally {
      queryAbortsRef.current.delete(targetChatId);
      queryAbortsRef.current.delete(finalChatId);
      setPendingChatIds((prev) => {
        const next = new Set(prev);
        next.delete(targetChatId);
        next.delete(finalChatId);
        return next;
      });
    }
  };

  // Deep dive from a Home insight (InsightDetailDialog): its question arrives
  // in router state and opens a new chat on the insight's account. Waits for
  // the sessions list so the new chat isn't dropped from the sidebar when
  // that first load lands.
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

  const composerPlaceholder = chatLimit.reached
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
          accountOptions={accountOptions}
          locked={locked}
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
              disabled={!effectiveAccountId || historyLoading}
              pending={isPendingForActiveChat}
              placeholder={composerPlaceholder}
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
                  !effectiveAccountId || historyLoading || chatLimit.reached
                }
                pending={isPendingForActiveChat}
                placeholder={composerPlaceholder}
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
