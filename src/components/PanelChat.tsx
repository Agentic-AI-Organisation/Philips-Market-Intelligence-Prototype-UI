import {
  MessageSquare,
  X,
  Send,
  SquarePen,
  Bot,
  Maximize2,
  Sparkles,
  MessageCircle,
  Loader2,
  Bookmark,
  Square,
  CircleStop,
} from 'lucide-react';
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useReducer,
  Fragment,
} from 'react';
import { useNavigate } from '~/prototype/router';

import {
  CHAT_BUSY_STATUS,
  chatApi,
  isStoppedReply,
  sendChatQuery,
  type ChatQueryPayload,
} from '~/api/chat';
import {
  ApiError,
  type ChatSource,
  type ChatHistoryMessage,
  type ChatHistoryResponse,
} from '~/api/client';
import { promptsApi } from '~/api/prompts';
import { useChatStore } from '~/context/ChatStoreContext';
import { useClientContext } from '~/context/ClientContext';
import type { ChatMessage } from '~/context/chatStore';
import { chatAxiosInstance } from '~/utils/apiClient';
import {
  STOPPED_ANSWER_TEXT,
  historyAnswered,
  historyOutcome,
  mergeHistory,
} from '~/utils/chatHistory';
import { generateSessionId, getUserId } from '~/utils/chatIdentity';
import {
  createRequestId,
  forgetRequestId,
  getRequestId,
  rememberRequestId,
} from '~/utils/chatRequestIds';

import { ChatMarkdown } from './ChatMarkdown';
import { PromptLibrary } from './PromptLibrary/PromptLibrary';
import { SavePromptDialog } from './PromptLibrary/SavePromptDialog';
import { UserAvatar } from './UserAvatar';
import { Toaster } from './admin/Toasts';
import { toast } from './admin/toast';
import {
  AttachButton,
  AttachmentChips,
  SentAttachments,
} from './chat/ChatAttachments';
import {
  ChatLimitBanner,
  ChatLimitDialog,
  ChatUsageIndicator,
} from './chat/ChatLimitNotices';
import { CopyResponseButton } from './chat/CopyResponseButton';
import { SourcesSheet, ViewSourcesButton } from './chat/SourcesPanel';
import { useChatAttachments } from './chat/useChatAttachments';
import { useChatLimit } from './chat/useChatLimit';

interface QuickPrompt {
  id: number;
  account_id: string;
  name: string;
  prompt_text: string;
}

/** The greeting shown in an empty thread; it gets no Copy button. */
const WELCOME_MESSAGE_ID = '1';

/**
 * A chat answering a question no call in this tab waits for (asked in
 * another tab, or before a refresh): how often its history is re-read.
 */
const SERVER_PENDING_POLL_MS = 4000;

function unescapeNewlines(text: string): string {
  return text.replace(/\\n/g, '\n');
}

function mapPanelHistory(messages: ChatHistoryMessage[]): ChatMessage[] {
  return messages.map((msg, index) => ({
    id: `history-${index}`,
    text: unescapeNewlines(msg.content),
    isUser: msg.role === 'user',
    timestamp: new Date(msg.created_at),
    sources:
      msg.role === 'assistant'
        ? (msg.metadata?.sources as ChatSource[] | undefined)
        : undefined,
    // error / timeout: error style; stopped: muted marker.
    ...historyOutcome(msg),
  }));
}

export function PanelChat() {
  const { selectedAccountId } = useClientContext();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: WELCOME_MESSAGE_ID,
      text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
      isUser: false,
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  // Derived from the shared store, NOT local state: the instance that sent
  // a query may have unmounted (account switch), so a completion must clear
  // the dots on whichever instance is mounted now. Mutations to
  // pendingRequests are always followed by notify(), which re-renders here.
  const {
    messageCache,
    pendingMessages,
    pendingRequests,
    chatIds,
    sessionIds,
    newChatAccounts,
    notify,
    subscribe,
  } = useChatStore();
  const [tick, bumpTick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => subscribe(bumpTick), [subscribe]);
  const isLoading =
    selectedAccountId !== null && pendingRequests.has(selectedAccountId);
  /**
   * This account's chat is answering a question no call in this tab waits
   * for (its history said `pending`, or /query answered 409).
   */
  const [serverPending, setServerPending] = useState(false);
  const isAnswering = isLoading || serverPending;
  const [stopping, setStopping] = useState(false);

  // Per-chat message limit (src/utils/chatLimit.ts), shared with Chat
  // Assistant: at the limit this chat stops taking messages.
  const userMessageCount = messages.filter((m) => m.isUser).length;
  const panelChatId =
    (selectedAccountId && chatIds.get(selectedAccountId)) || null;
  const chatLimit = useChatLimit(panelChatId, userMessageCount);
  // Files attached in this window's chat box, for the chat on screen.
  const attachments = useChatAttachments(panelChatId);

  // A completion that ran on an unmounted instance (send on A, switch away,
  // response lands while B is mounted) can only persist to the shared
  // cache — its setMessages is discarded. On every store notification, fold
  // newly cached rows into this instance's view. mergeHistory dedupes, and
  // we keep the previous reference when nothing new arrived (no churn).
  useEffect(() => {
    if (!selectedAccountId) return;
    const cached = messageCache.get(selectedAccountId);
    if (!cached || cached.length === 0) return;
    setMessages((prev) => {
      const merged = mergeHistory(prev, cached);
      return merged.length === prev.length ? prev : merged;
    });
  }, [tick, selectedAccountId, messageCache]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [showPrompts, setShowPrompts] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [saveText, setSaveText] = useState<string | null>(null);
  // Sources of one answer, shown in the side panel; null = closed.
  const [panelSources, setPanelSources] = useState<ChatSource[] | null>(null);
  const closeSources = useCallback(() => setPanelSources(null), []);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>([]);
  const [promptsLoading, setPromptsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const selectedAccountIdRef = useRef(selectedAccountId);

  useEffect(() => {
    selectedAccountIdRef.current = selectedAccountId;
  }, [selectedAccountId]);

  // chatAxiosInstance's baseURL is already chatquery-api's root, so these
  // are just its relative paths — no more splicing CHAT_API_URL by hand.
  const CHAT_HISTORY_PATH = '/chat-history';

  // Quick-prompt chips are global, not per account — fetch once.
  useEffect(() => {
    let cancelled = false;

    const fetchPrompts = async () => {
      setPromptsLoading(true);
      try {
        const items = await promptsApi.listQuickPrompts();
        if (cancelled) return;
        setQuickPrompts(
          items.map((item, index) => ({
            id: index,
            account_id: '',
            name: item.name,
            prompt_text: item.prompt_text,
          }))
        );
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to fetch prompts:', error);
        setQuickPrompts([]);
      } finally {
        if (!cancelled) setPromptsLoading(false);
      }
    };

    fetchPrompts();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedAccountId) return;

    // This effect re-runs per account, but an already-resolved fetch can't
    // be aborted — without this capture, a slow A-response landing after a
    // fast A→B switch paints A's full thread into B's window (stuck).
    const effectAccountId = selectedAccountId;

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    setIsHistoryLoading(true);
    setServerPending(false);
    // Unsent drafts belong to the account they were typed on — never carry
    // one into another account's box (wrong-account sends).
    setInputValue('');
    setMessages([
      {
        id: WELCOME_MESSAGE_ID,
        text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
        isUser: false,
        timestamp: new Date(),
      },
    ]);
    setShowPrompts(false);
    if (!chatIds.has(selectedAccountId)) {
      chatIds.set(selectedAccountId, crypto.randomUUID());
    }
    if (!sessionIds.has(selectedAccountId)) {
      sessionIds.set(selectedAccountId, generateSessionId());
    }

    const fetchChatHistory = async () => {
      try {
        const userId = getUserId();
        const response = await chatAxiosInstance.get<ChatHistoryResponse>(
          CHAT_HISTORY_PATH,
          {
            params: {
              account_id: selectedAccountId,
              user_id: userId,
              // After "New chat", load that exact conversation (empty until
              // its first message) instead of the account's latest chat.
              chat_id: newChatAccounts.has(selectedAccountId)
                ? chatIds.get(selectedAccountId)
                : undefined,
            },
            signal,
          }
        );

        // Abort misses already-resolved responses — drop stale completions
        // instead of painting another account's thread into this view.
        if (selectedAccountIdRef.current !== effectAccountId) return;

        const data = response.data;

        if (data.chat_id) {
          chatIds.set(selectedAccountId, data.chat_id);
        }

        const pending =
          data.pending === true && !pendingRequests.has(effectAccountId);
        setServerPending(pending);
        if (data.chat_id && !pending && !pendingRequests.has(effectAccountId)) {
          // Left from a question that has ended: nothing to stop any more.
          forgetRequestId(data.chat_id);
        }

        if (data.messages && data.messages.length > 0) {
          const mappedMessages = mapPanelHistory(data.messages);

          const localKnown = messageCache.get(selectedAccountId) ?? [];
          // Union, never overwrite: server rows first, then anything we
          // locally confirmed that the server doesn't list yet.
          const newMessages = mergeHistory(mappedMessages, localKnown);
          setMessages(newMessages);
          messageCache.set(selectedAccountId, newMessages);
          setShowPrompts(false);
        } else {
          const cached = messageCache.get(selectedAccountId) ?? [];
          const merged = mergeHistory([], cached);
          if (merged.length > 0) {
            setMessages(merged);
            messageCache.set(selectedAccountId, merged);
            setShowPrompts(false);
          } else {
            setMessages([
              {
                id: WELCOME_MESSAGE_ID,
                text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
                isUser: false,
                timestamp: new Date(),
              },
            ]);
            setShowPrompts(true);
          }
        }

        setIsHistoryLoading(false);
      } catch (error) {
        setIsHistoryLoading(false);
        if (signal.aborted) return;
        // Same staleness guard: a "service down" bubble for A must never
        // land in B's window either.
        if (selectedAccountIdRef.current !== effectAccountId) return;
        console.error('Failed to fetch chat history:', error);
        setMessages([
          {
            id: 'history-error',
            text: 'The chat service is currently down. Please try again later.',
            isUser: false,
            timestamp: new Date(),
            error: true,
          },
        ]);
        setShowPrompts(false);
      }
    };

    fetchChatHistory();

    return () => {
      abortControllerRef.current?.abort();
      setIsHistoryLoading(false);
    };
  }, [
    selectedAccountId,
    chatIds,
    messageCache,
    pendingRequests,
    sessionIds,
    newChatAccounts,
  ]);

  /**
   * Re-reads the account's current chat and shows it as the server holds it.
   * With `question` (after a failed or stopped /query), only when the server
   * holds an answer row for it; otherwise the local view stays.
   */
  const reloadPanelHistory = useCallback(
    async (accountId: string, question?: string) => {
      const chatId = chatIds.get(accountId);
      try {
        const { data } = await chatAxiosInstance.get<ChatHistoryResponse>(
          CHAT_HISTORY_PATH,
          {
            params: {
              account_id: accountId,
              user_id: getUserId(),
              chat_id: chatId,
            },
          }
        );
        // Another account (or a new chat) is on screen now.
        if (
          selectedAccountIdRef.current !== accountId ||
          chatIds.get(accountId) !== chatId
        ) {
          return;
        }
        const ownCall = pendingRequests.has(accountId);
        const pending = data.pending === true && !ownCall;
        setServerPending(pending);
        if (!data.chat_id) return;
        if (!pending && !ownCall) forgetRequestId(data.chat_id);
        if (
          !pending &&
          question !== undefined &&
          !historyAnswered(data.messages, question)
        ) {
          return;
        }
        const mapped = mapPanelHistory(data.messages);
        if (mapped.length === 0) return;
        setMessages(mapped);
        messageCache.set(accountId, mapped);
      } catch {
        // Best effort: keep what the window shows.
      }
    },
    [chatIds, messageCache, pendingRequests]
  );

  // Answering elsewhere: re-read the chat until its answer lands. Only
  // while the window is open; a reopened window picks it up again.
  useEffect(() => {
    if (!serverPending || isLoading || !isOpen || !selectedAccountId) return;
    const accountId = selectedAccountId;
    const timer = window.setInterval(
      () => void reloadPanelHistory(accountId),
      SERVER_PENDING_POLL_MS
    );
    return () => window.clearInterval(timer);
  }, [serverPending, isLoading, isOpen, selectedAccountId, reloadPanelHistory]);

  // The question ended: the Stop spinner goes with it.
  useEffect(() => {
    if (!isAnswering) setStopping(false);
  }, [isAnswering]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  const handleSend = async (text: string) => {
    if (
      !text.trim() ||
      !selectedAccountId ||
      isAnswering ||
      pendingRequests.has(selectedAccountId) ||
      isHistoryLoading
    ) {
      return;
    }
    // Attached files must be read (or removed, if they failed) first.
    if (attachments.blockedReason) {
      toast.warning(attachments.blockedReason);
      return;
    }

    const requestAccountId = selectedAccountId;
    const requestSessionId =
      sessionIds.get(requestAccountId) ?? generateSessionId();
    const requestChatId = chatIds.get(requestAccountId) ?? crypto.randomUUID();

    // Every message counts toward this chat's limit. At the limit nothing
    // is sent, the draft stays, and the new-chat options open.
    if (!chatLimit.trySend(requestChatId, userMessageCount)) {
      chatLimit.showNewChatOptions();
      return;
    }
    // This message's files: sent with it, and the chips cleared.
    const sentDocs = attachments.take(requestChatId);

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: text.trim(),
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

    setMessages((prev) => {
      const filtered = prev.filter((m) => !m.action);
      return [...filtered, userMessage];
    });
    const cachedForUser = messageCache.get(requestAccountId) ?? [];
    const filteredCache = cachedForUser.filter((m) => !m.action);
    messageCache.set(requestAccountId, [...filteredCache, userMessage]);
    setInputValue('');
    setShowPrompts(false);
    pendingRequests.add(requestAccountId);
    // Wake every mounted instance so the derived isLoading re-renders —
    // the completing instance may have unmounted (account switch).
    notify();

    const pending = pendingMessages.get(requestAccountId) ?? [];
    pendingMessages.set(requestAccountId, [...pending, userMessage]);

    // A fresh id per question names it for Stop; kept in sessionStorage so
    // Stop still works after a refresh, and forgotten when the call ends.
    const requestId = createRequestId();
    const previousRequestId = getRequestId(requestChatId);
    rememberRequestId(requestChatId, requestId);

    /** Adds a reply row, on screen only if this account is still shown. */
    const addReply = (reply: ChatMessage) => {
      const cached = messageCache.get(requestAccountId) ?? [];
      messageCache.set(requestAccountId, [...cached, reply]);
      // An instance that has unmounted (account switch) can't render: the
      // mounted one folds the cached row in via notify (finally notifies).
      if (requestAccountId === selectedAccountIdRef.current) {
        setMessages((prev) => [...prev, reply]);
      }
    };

    try {
      const payload: ChatQueryPayload = {
        account_id: requestAccountId || '',
        query: text.trim(),
        user_id: getUserId(),
        session_id: requestSessionId,
        chat_id: requestChatId,
        ...(sentDocs.length > 0
          ? { document_ids: sentDocs.map((d) => d.id) }
          : {}),
      };
      // Parses heartbeats, the stopped reply and 409s for us.
      const result = await sendChatQuery(payload, { requestId });

      if (isStoppedReply(result)) {
        // Stopped: a muted marker under the question, not an error.
        addReply({
          id: (Date.now() + 1).toString(),
          text: STOPPED_ANSWER_TEXT,
          isUser: false,
          timestamp: new Date(),
          stopped: true,
        });
        return;
      }

      addReply({
        id: (Date.now() + 1).toString(),
        text: unescapeNewlines(result.answer),
        isUser: false,
        timestamp: new Date(),
        sources: result.sources,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === CHAT_BUSY_STATUS) {
        // 409: this chat is answering another question (another tab or
        // device). Nothing was saved: take the question back out, give the
        // text back, and show the chat as answering until that answer lands.
        if (previousRequestId) {
          rememberRequestId(requestChatId, previousRequestId);
        }
        const cached = messageCache.get(requestAccountId) ?? [];
        messageCache.set(
          requestAccountId,
          cached.filter((m) => m.id !== userMessage.id)
        );
        if (requestAccountId === selectedAccountIdRef.current) {
          setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
          setInputValue((current) => (current.trim() ? current : text.trim()));
          setServerPending(true);
          toast.warning('This chat is still answering', {
            description:
              'Wait for the answer, or stop it, before asking another question.',
          });
        }
        return;
      }
      console.error('API Error:', error);
      // The files weren't used: put them back so the question can be retried.
      attachments.restore(requestChatId, sentDocs);
      addReply({
        id: (Date.now() + 1).toString(),
        text:
          error instanceof Error && error.message
            ? error.message
            : 'Failed to get response. Please try again.',
        isUser: false,
        timestamp: new Date(),
        error: true,
      });
      // The server usually saved the question with the reason (e.g. "took
      // too long"): show that, as a refresh would.
      if (requestAccountId === selectedAccountIdRef.current) {
        void reloadPanelHistory(requestAccountId, text.trim());
      }
    } finally {
      forgetRequestId(requestChatId, requestId);
      pendingRequests.delete(requestAccountId);
      const pendingList = pendingMessages.get(requestAccountId);
      if (pendingList) {
        const idx = pendingList.findIndex((m) => m.id === userMessage.id);
        if (idx >= 0) pendingList.splice(idx, 1);
        if (pendingList.length === 0) {
          pendingMessages.delete(requestAccountId);
        }
      }
      // Clearing the Set is not a React state update, so wake subscribers:
      // the mounted instance re-derives isLoading, even if this completion
      // ran on an instance that has since unmounted (account switch).
      notify();
    }
  };

  // This chat is full: no more messages until the user starts a new chat.
  const blockedByLimit = chatLimit.reached;

  const canSend =
    Boolean(inputValue.trim()) &&
    Boolean(selectedAccountId) &&
    !isAnswering &&
    !isHistoryLoading &&
    !blockedByLimit &&
    !attachments.blockedReason;

  /** Attach button: uploads to this window's chat for the account. */
  const attachFiles = (files: File[]) => {
    if (!selectedAccountId || blockedByLimit) return;
    let chatId = chatIds.get(selectedAccountId);
    if (!chatId) {
      chatId = crypto.randomUUID();
      chatIds.set(selectedAccountId, chatId);
      notify();
    }
    attachments.add(
      {
        chatId,
        // account_id only while the chat has no messages yet.
        accountId: userMessageCount === 0 ? selectedAccountId : undefined,
      },
      files
    );
  };

  // Stop replaces Send while answering, for a question this tab sent (it
  // holds the request id, kept across a refresh). panelChatId is above.
  const canStop = isAnswering && getRequestId(panelChatId) !== null;

  /**
   * Stop: POST /query/{request_id}/stop. A waiting call resolves with
   * `{stopped: true}` (handleSend adds the marker); with none (e.g. after a
   * refresh), the chat is re-read, which shows it.
   */
  const handleStop = async () => {
    if (!selectedAccountId || !panelChatId) return;
    const requestId = getRequestId(panelChatId);
    if (!requestId) return;
    const accountId = selectedAccountId;
    setStopping(true);
    let keepStopping = false;
    try {
      const res = await chatApi.stopQuery(requestId);
      if (pendingRequests.has(accountId)) {
        keepStopping = res.status === 'stopped';
        return;
      }
      forgetRequestId(panelChatId, requestId);
      void reloadPanelHistory(accountId);
    } catch (error) {
      toast.error('Could not stop the answer', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      if (!keepStopping) setStopping(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        handleSend(inputValue);
      }
    }
  };

  /**
   * "New chat" (header refresh icon). Same model as the full-page Chat
   * Assistant's New chat: a fresh client-generated chat_id that the server
   * creates on the first /query. The previous conversation is left intact —
   * nothing is archived — and stays available in Chat Assistant. The new
   * chat starts blank: nothing from the previous one is carried over.
   */
  const startNewChat = () => {
    if (!selectedAccountId || isLoading || isHistoryLoading) {
      return;
    }
    const accountId = selectedAccountId;
    chatIds.set(accountId, crypto.randomUUID());
    sessionIds.set(accountId, generateSessionId());
    newChatAccounts.add(accountId);
    messageCache.delete(accountId);
    pendingMessages.delete(accountId);
    pendingRequests.delete(accountId);
    notify();

    setServerPending(false);
    setInputValue('');
    setMessages([
      {
        id: WELCOME_MESSAGE_ID,
        text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
        isUser: false,
        timestamp: new Date(),
      },
    ]);
    setShowPrompts(true);
  };

  /**
   * Maximize: continue this exact conversation in the full-page Chat
   * Assistant. A conversation the server already holds opens by chat_id
   * (with its account, so it loads even when it isn't in the first page of
   * the sidebar list); an empty one opens a new chat on the same account.
   * Allowed while a reply is still loading: the request keeps running after
   * this window unmounts, and Chat Assistant picks it up from the shared
   * chat store (pending question + loading dots, then the answer).
   */
  const hasConversation = messages.some((m) => m.isUser);
  const openInChatAssistant = () => {
    if (!selectedAccountId) return;
    const chatId = chatIds.get(selectedAccountId);
    setIsOpen(false);
    if (hasConversation && chatId) {
      const params = new URLSearchParams({
        chat: chatId,
        account: selectedAccountId,
      });
      navigate(`/chat-assistant?${params.toString()}`);
    } else {
      navigate('/chat-assistant');
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg transition-all duration-300 hover:bg-brand-700 hover:shadow-xl"
        style={{
          opacity: isOpen ? 0 : 1,
          transform: isOpen ? 'scale(0)' : 'scale(1)',
        }}
      >
        <MessageSquare className="h-6 w-6" />
      </button>

      {/* Click-outside dismiss layer. Without it an outside click falls
          through to whatever is underneath (e.g. "Back to Accounts" or a
          sidebar link) and navigates away. This transparent layer sits
          between the page and the panel (z-50), so the first outside click
          only closes the panel. Prompt Library / Save Prompt dialogs stack
          above it, so clicks inside them don't close the panel. */}
      {isOpen && (
        <div
          data-testid="panel-chat-backdrop"
          aria-hidden="true"
          className="fixed inset-0 z-[45]"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Chat Panel */}
      <div
        className={`fixed bottom-0 right-0 z-50 flex flex-col rounded-t-2xl border border-gray-200 bg-white shadow-2xl transition-all duration-300 ${
          isOpen
            ? 'h-[73vh] w-[max(350px,25vw)] translate-y-0 opacity-100'
            : 'h-0 w-0 translate-y-4 opacity-0'
        }`}
      >
        {/* Panel Header */}
        <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600">
              <MessageSquare className="h-5 w-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                AI Assistant
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <ChatUsageIndicator limit={chatLimit} />
            <button
              onClick={() => startNewChat()}
              disabled={!hasConversation || isLoading || isHistoryLoading}
              className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              title="New chat"
              aria-label="New chat"
            >
              <SquarePen className="h-4 w-4" />
            </button>
            <button
              onClick={openInChatAssistant}
              disabled={!selectedAccountId}
              className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              title="Open in Chat Assistant"
              aria-label="Open in Chat Assistant"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto">
          {/* Messages */}
          <div className="space-y-4 p-4">
            {messages.map((message) => {
              if (!message.isUser && message.stopped) {
                // A stopped answer: a muted marker, not an error, with no
                // Copy or Sources.
                return (
                  <div
                    key={message.id}
                    className="flex justify-start pl-10"
                    data-testid="stopped-answer"
                  >
                    <p className="inline-flex items-center gap-1.5 text-xs italic text-gray-500">
                      <CircleStop className="h-3.5 w-3.5" aria-hidden="true" />
                      {message.text}
                    </p>
                  </div>
                );
              }
              return (
                <Fragment key={message.id}>
                  <div
                    className={`flex ${message.isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!message.isUser && (
                      <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-600 shadow-xs">
                        <Bot className="h-4 w-4 text-white" />
                      </div>
                    )}

                    {/* Message and its actions share one column (as in Chat
                        Assistant), so the actions line up with the bubble:
                        under a question on the right, an answer on the left. */}
                    <div
                      className={`flex min-w-0 max-w-[80%] flex-col gap-1 ${
                        message.isUser ? 'items-end' : ''
                      }`}
                    >
                      <div
                        className={`min-w-0 rounded-2xl px-4 py-3 ${
                          message.isUser
                            ? 'rounded-br-md bg-gradient-to-br from-brand-500 to-brand-600 text-white shadow-xs'
                            : message.error
                              ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-700'
                              : 'rounded-bl-md border border-gray-100 bg-white text-gray-900 shadow-xs'
                        }`}
                      >
                        {message.isUser ? (
                          <>
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                              {message.text}
                            </p>
                            <SentAttachments
                              attachments={message.attachments}
                            />
                          </>
                        ) : (
                          <ChatMarkdown
                            content={message.text}
                            sources={message.sources}
                          />
                        )}
                      </div>
                      {/* Under a question: Save, then Copy. */}
                      {message.isUser && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setSaveText(message.text)}
                            title="Save question as prompt"
                            aria-label="Save question as prompt"
                            className="inline-flex items-center rounded-lg px-1.5 py-1 text-xs text-slate-400 transition-colors hover:bg-white hover:text-brand-600 hover:shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
                          >
                            <Bookmark
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                          <CopyResponseButton
                            text={message.text}
                            kind="question"
                          />
                        </div>
                      )}
                      {/* Under an answer: Copy, then Sources (book icon) —
                          same as Chat Assistant; Sources opens the side
                          panel listing every source of this answer. */}
                      {!message.isUser &&
                        !message.error &&
                        message.id !== WELCOME_MESSAGE_ID &&
                        message.text.trim() && (
                          <div className="flex items-center gap-0.5">
                            <CopyResponseButton
                              text={message.text}
                              sources={message.sources}
                            />
                            {message.sources && message.sources.length > 0 && (
                              <ViewSourcesButton
                                count={message.sources.length}
                                onClick={() =>
                                  setPanelSources(message.sources ?? null)
                                }
                              />
                            )}
                          </div>
                        )}
                    </div>

                    {message.isUser && <UserAvatar className="ml-2" />}
                  </div>

                  {message.action && (
                    <div className="ml-10 mt-1">
                      <button
                        onClick={() => startNewChat()}
                        className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Start new chat
                      </button>
                    </div>
                  )}
                </Fragment>
              );
            })}

            {/* History loading indicator */}
            {isHistoryLoading && messages.length <= 1 && (
              <div className="flex justify-start">
                <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100">
                  <Bot className="h-5 w-5 text-brand-600" />
                </div>
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-gray-200 bg-white px-4 py-3">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
                  <span className="text-xs text-gray-500">
                    Loading conversation...
                  </span>
                </div>
              </div>
            )}

            {/* Loading indicator (also for a question answering elsewhere) */}
            {isAnswering && (
              <div className="flex justify-start">
                <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100">
                  <Bot className="h-5 w-5 text-brand-600" />
                </div>
                <div className="rounded-2xl rounded-bl-md border border-gray-200 bg-white px-4 py-3">
                  <div className="flex gap-1">
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.3s]" />
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.15s]" />
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400" />
                  </div>
                </div>
              </div>
            )}

            {/* Predefined prompt chips */}
            {showPrompts &&
              !isAnswering &&
              (promptsLoading || quickPrompts.length > 0) && (
                <div className="flex flex-col items-start gap-3 pl-10">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
                    <Sparkles className="h-3.5 w-3.5 text-brand-500" />
                    <span>Try asking</span>
                  </div>
                  {promptsLoading ? (
                    <div className="flex items-center gap-2 text-xs text-gray-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading prompts...</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {quickPrompts.map((prompt) => (
                        <button
                          key={prompt.id}
                          onClick={() => handleSend(prompt.prompt_text)}
                          title={prompt.prompt_text}
                          className="group flex items-start gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left transition-all hover:border-brand-400 hover:bg-brand-50 hover:shadow-md active:scale-[0.98]"
                        >
                          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-400 transition-colors group-hover:text-brand-600" />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-xs font-semibold text-gray-900 leading-snug transition-colors group-hover:text-brand-700">
                              {prompt.name}
                            </span>
                            <span className="line-clamp-1 text-[11px] text-gray-500 leading-snug transition-colors group-hover:text-brand-600">
                              {prompt.prompt_text}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area */}
        <div className="border-t border-gray-100 bg-gray-50 p-4">
          {/* "Running low", or — once this chat is full — the limit
              message with a way to start a new chat. */}
          <ChatLimitBanner limit={chatLimit} className="mb-3" />
          <AttachmentChips attachments={attachments} className="mb-2" />
          <div className="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white p-2 shadow-xs transition-all focus-within:border-brand-400 focus-within:shadow-md focus-within:ring-2 focus-within:ring-brand-100">
            {/* "+" menu: Add files and the Prompt library. A full chat takes
                no more messages, so neither files nor saved prompts. */}
            <AttachButton
              attachments={attachments}
              onPick={attachFiles}
              onOpenLibrary={() => setLibraryOpen(true)}
              disabled={blockedByLimit}
              filesDisabled={!selectedAccountId || isHistoryLoading}
              className="mb-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            />
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                blockedByLimit
                  ? 'This chat is full. Start a new chat to continue.'
                  : 'Ask about this account...'
              }
              disabled={blockedByLimit}
              rows={1}
              className="min-h-[44px] flex-1 resize-none rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-hidden disabled:cursor-not-allowed disabled:bg-transparent"
              style={{
                height: 'auto',
                minHeight: '44px',
                maxHeight: '100px',
              }}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = 'auto';
                target.style.height = Math.min(target.scrollHeight, 100) + 'px';
              }}
            />
            {canStop ? (
              <button
                type="button"
                onClick={() => void handleStop()}
                disabled={stopping}
                aria-label={stopping ? 'Stopping answer' : 'Stop answer'}
                title="Stop answer"
                className="mb-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white shadow-xs transition-all hover:bg-brand-700 active:scale-95 disabled:cursor-wait disabled:opacity-70"
              >
                {stopping ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Square className="h-3 w-3 fill-current" />
                )}
              </button>
            ) : (
              <button
                onClick={() => handleSend(inputValue)}
                disabled={!canSend}
                aria-label="Send message"
                title={attachments.blockedReason ?? undefined}
                className={`mb-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all ${
                  canSend
                    ? 'bg-brand-600 text-white shadow-xs hover:bg-brand-700 hover:shadow-md active:scale-95'
                    : 'bg-gray-100 text-gray-400'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {isAnswering ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
          <p className="mt-2 text-center text-[10px] text-gray-400">
            AI can make mistakes. Verify important information.
          </p>
        </div>
      </div>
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
      <ChatLimitDialog limit={chatLimit} onStartNewChat={startNewChat} />
      {/* Portalled above the panel and its click-outside layer, so clicks in
          it never close the chat. */}
      <SourcesSheet sources={panelSources} onClose={closeSources} />
      <Toaster />
    </>
  );
}
