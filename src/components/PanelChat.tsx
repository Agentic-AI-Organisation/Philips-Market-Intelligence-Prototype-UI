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
  Library,
  Bookmark,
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

import { type ChatSource, type ChatHistoryResponse } from '~/api/client';
import { promptsApi } from '~/api/prompts';
import { useChatStore } from '~/context/ChatStoreContext';
import { useClientContext } from '~/context/ClientContext';
import type { ChatMessage } from '~/context/chatStore';
import { chatAxiosInstance, isAPIError } from '~/utils/apiClient';
import { mergeHistory } from '~/utils/chatHistory';
import { generateSessionId, getUserId } from '~/utils/chatIdentity';

import { ChatMarkdown } from './ChatMarkdown';
import { PromptLibrary } from './PromptLibrary/PromptLibrary';
import { SavePromptDialog } from './PromptLibrary/SavePromptDialog';
import { UserAvatar } from './UserAvatar';
import { Toaster } from './admin/Toasts';
import {
  AttachButton,
  DraftAttachmentList,
  MessageAttachments,
  PendingStatus,
  useDraftAttachments,
} from './chat/attachments';
import { ChatSourceItem } from './chat/ChatSourceItem';

interface QuickPrompt {
  id: number;
  account_id: string;
  name: string;
  prompt_text: string;
}

function unescapeNewlines(text: string): string {
  return text.replace(/\\n/g, '\n');
}

export function PanelChat() {
  const { selectedAccountId } = useClientContext();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
      isUser: false,
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const attachments = useDraftAttachments(selectedAccountId);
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
  const [expandedSources, setExpandedSources] = useState<Set<string>>(
    new Set()
  );
  const [showPrompts, setShowPrompts] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [saveText, setSaveText] = useState<string | null>(null);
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
    // Unsent drafts belong to the account they were typed on — never carry
    // one into another account's box (wrong-account sends).
    setInputValue('');
    attachments.clear();
    setMessages([
      {
        id: '1',
        text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
        isUser: false,
        timestamp: new Date(),
      },
    ]);
    setExpandedSources(new Set());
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

        if (data.messages && data.messages.length > 0) {
          const mappedMessages: ChatMessage[] = data.messages.map(
            (msg, index) => ({
              id: `history-${index}`,
              text: unescapeNewlines(msg.content),
              isUser: msg.role === 'user',
              timestamp: new Date(msg.created_at),
              sources:
                msg.role === 'assistant'
                  ? (msg.metadata?.sources as ChatSource[])
                  : undefined,
              attachments:
                msg.role === 'user'
                  ? (msg.metadata?.attachments as ChatMessage['attachments'])
                  : undefined,
            })
          );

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
                id: '1',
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

  const toggleSourceExpansion = (messageId: string) => {
    setExpandedSources((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  };

  const handleSend = async (text: string) => {
    if (
      !text.trim() ||
      !selectedAccountId ||
      isLoading ||
      pendingRequests.has(selectedAccountId) ||
      isHistoryLoading ||
      attachments.uploading
    ) {
      return;
    }
    const sentAttachments = attachments.ready;

    const requestAccountId = selectedAccountId;
    const requestSessionId =
      sessionIds.get(requestAccountId) ?? generateSessionId();
    const requestChatId = chatIds.get(requestAccountId) ?? crypto.randomUUID();

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: text.trim(),
      isUser: true,
      timestamp: new Date(),
      attachments: sentAttachments.length ? sentAttachments : undefined,
    };
    attachments.clear();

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

    try {
      const response = await chatAxiosInstance.post('/query', {
        account_id: requestAccountId || '',
        query: text.trim(),
        user_id: getUserId(),
        session_id: requestSessionId,
        chat_id: requestChatId,
        attachment_ids: sentAttachments.length
          ? sentAttachments.map((a) => a.attachment_id)
          : undefined,
      });

      const data = response.data;

      const botMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: unescapeNewlines(data.answer),
        isUser: false,
        timestamp: new Date(),
        sources: data.sources,
      };

      if (requestAccountId !== selectedAccountIdRef.current) {
        const cachedForBot = messageCache.get(requestAccountId) ?? [];
        messageCache.set(requestAccountId, [...cachedForBot, botMessage]);
        // No setMessages here: this instance may be unmounted (account
        // switch) — the mounted instance folds this row in via the
        // notify-driven merge below (finally notifies).
        return;
      }

      const cachedForBot = messageCache.get(requestAccountId) ?? [];
      messageCache.set(requestAccountId, [...cachedForBot, botMessage]);
      setMessages((prev) => [...prev, botMessage]);
    } catch (error) {
      console.error('API Error:', error);
      const message = isAPIError(error)
        ? ((error.response?.data as { detail?: string } | undefined)?.detail ??
          error.message)
        : error instanceof Error
          ? error.message
          : 'Failed to get response. Please try again.';
      const errorMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: message,
        isUser: false,
        timestamp: new Date(),
        error: true,
      };
      if (requestAccountId !== selectedAccountIdRef.current) {
        const cachedForErr = messageCache.get(requestAccountId) ?? [];
        messageCache.set(requestAccountId, [...cachedForErr, errorMessage]);
        // Same as above: the mounted instance picks this up via notify.
        return;
      }
      const cachedForErr = messageCache.get(requestAccountId) ?? [];
      messageCache.set(requestAccountId, [...cachedForErr, errorMessage]);
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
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

  const canSend =
    Boolean(inputValue.trim()) &&
    Boolean(selectedAccountId) &&
    !isLoading &&
    !isHistoryLoading &&
    !attachments.uploading;
  const lastUser = [...messages].reverse().find((m) => m.isUser);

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
   * nothing is archived — and stays available in Chat Assistant.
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

    setInputValue('');
    attachments.clear();
    setMessages([
      {
        id: '1',
        text: "Hello! I'm your AI research assistant. Ask me anything about the selected account.",
        isUser: false,
        timestamp: new Date(),
      },
    ]);
    setExpandedSources(new Set());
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

      {/* Chat Panel */}
      <div
        className={`fixed bottom-0 right-0 z-50 flex flex-col rounded-t-2xl border border-gray-200 bg-white shadow-2xl transition-all duration-300 ${
          isOpen
            ? 'h-[min(600px,calc(100vh-56px))] w-[420px] translate-y-0 opacity-100'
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
            <button
              onClick={startNewChat}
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
              const isSourceExpanded = expandedSources.has(message.id);
              const sourcesToShow = isSourceExpanded
                ? message.sources
                : message.sources?.slice(0, 3);
              const hasMore = (message.sources?.length ?? 0) > 3;
              const hasSources =
                !message.isUser &&
                message.sources &&
                message.sources.length > 0;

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

                    {message.isUser && (
                      <button
                        type="button"
                        onClick={() => setSaveText(message.text)}
                        title="Save question as prompt"
                        aria-label="Save question as prompt"
                        className="mr-1 self-center rounded-lg p-1.5 text-gray-300 transition-colors hover:bg-gray-100 hover:text-brand-600"
                      >
                        <Bookmark className="h-4 w-4" />
                      </button>
                    )}
                    <div className={`flex max-w-[80%] flex-col ${message.isUser ? 'items-end' : 'items-start'}`}>
                    {message.attachments && message.attachments.length > 0 && (
                      <MessageAttachments attachments={message.attachments} />
                    )}
                    <div
                      className={`rounded-2xl px-4 py-3 ${
                        message.isUser
                          ? 'rounded-br-md bg-gradient-to-br from-brand-500 to-brand-600 text-white shadow-xs'
                          : message.error
                            ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-700'
                            : 'rounded-bl-md border border-gray-100 bg-white text-gray-900 shadow-xs'
                      }`}
                    >
                      {message.isUser ? (
                        <p className="text-sm leading-relaxed">
                          {message.text}
                        </p>
                      ) : (
                        <ChatMarkdown
                          content={message.text}
                          sources={message.sources}
                        />
                      )}
                    </div>
                    </div>

                    {message.isUser && <UserAvatar className="ml-2" />}
                  </div>

                  {message.action && (
                    <div className="ml-10 mt-1">
                      <button
                        onClick={startNewChat}
                        className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Start new chat
                      </button>
                    </div>
                  )}

                  {hasSources && (
                    <div className="ml-10">
                      <div className="rounded-xl border border-gray-200 bg-gray-50">
                        <div className="p-3">
                          <div className="mb-2 flex items-center justify-between">
                            <p className="text-xs font-medium text-gray-500">
                              Sources
                              <span className="ml-1.5 rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px]">
                                {message.sources?.length}
                              </span>
                            </p>
                            {hasMore && (
                              <button
                                onClick={() =>
                                  toggleSourceExpansion(message.id)
                                }
                                className="text-[10px] font-medium text-brand-600 transition-colors hover:text-brand-700"
                              >
                                {isSourceExpanded
                                  ? 'Show less'
                                  : `Show all ${message.sources?.length}`}
                              </button>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            {sourcesToShow?.map((source) => (
                              <ChatSourceItem
                                key={source.index}
                                source={source}
                              />
                            ))}
                          </div>
                        </div>
                        {!isSourceExpanded && hasMore && (
                          <div className="border-t border-gray-100 bg-gray-100/50 px-3 py-2">
                            <p className="text-center text-[10px] text-gray-400">
                              +{(message.sources?.length ?? 0) - 3} more sources
                            </p>
                          </div>
                        )}
                      </div>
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

            {/* Loading indicator */}
            {isLoading && (
              <div className="flex justify-start">
                <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100">
                  <Bot className="h-5 w-5 text-brand-600" />
                </div>
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-gray-200 bg-white px-4 py-3">
                  <div className="flex gap-1">
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.3s]" />
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:-0.15s]" />
                    <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400" />
                  </div>
                  <PendingStatus
                    key={lastUser?.id}
                    fileNames={(lastUser?.attachments ?? []).map((a) => a.file_name)}
                  />
                </div>
              </div>
            )}

            {/* Predefined prompt chips */}
            {showPrompts &&
              !isLoading &&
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
          <div
            className="rounded-2xl border border-gray-200 bg-white p-2 shadow-xs transition-all focus-within:border-brand-400 focus-within:shadow-md focus-within:ring-2 focus-within:ring-brand-100"
            onDragOver={(e) => {
              if (!selectedAccountId || !e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
            }}
            onDrop={(e) => {
              if (!selectedAccountId) return;
              e.preventDefault();
              if (e.dataTransfer.files.length) attachments.add(e.dataTransfer.files);
            }}
          >
          <DraftAttachmentList draft={attachments} compact />
          <div className="flex items-end gap-2">
            <button
              onClick={() => setLibraryOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-all hover:bg-brand-100 hover:shadow-xs"
              title="Prompt library"
              aria-label="Open prompt library"
            >
              <Library className="h-5 w-5" />
            </button>
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                attachments.items.length
                  ? 'Ask about the attached file...'
                  : 'Ask about this account...'
              }
              rows={1}
              className="min-h-[44px] flex-1 resize-none rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-hidden"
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
            <AttachButton
              onPick={attachments.add}
              disabled={!selectedAccountId}
              className="h-10 w-9"
            />
            <button
              onClick={() => handleSend(inputValue)}
              disabled={!canSend}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all ${
                canSend
                  ? 'bg-brand-600 text-white shadow-xs hover:bg-brand-700 hover:shadow-md active:scale-95'
                  : 'bg-gray-100 text-gray-400'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {isLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send className="h-5 w-5" />
              )}
            </button>
          </div>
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
      <Toaster />
    </>
  );
}
