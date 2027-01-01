import {
  ChevronDown,
  ChevronRight,
  Search,
  PanelLeft,
  SlidersHorizontal,
  SquarePen,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ChatSession } from '~/api/chat';
import { prefersReducedMotion, SIDEBAR_CLOSE_MS } from '~/utils/motion';

import { ChatListItem } from './ChatListItem';

const COLLAPSED_STORAGE_KEY = 'chat-sidebar-collapsed';

/** Per-viewer convenience — storage may be unavailable (private mode etc.). */
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore — the sidebar still collapses for this visit.
  }
}

/** Recent (unpinned) chats shown at first, and added per "Load more". */
const RECENTS_PAGE_SIZE = 30;

const ICON_BTN_CLASS =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-slate-500';

export type SortOrder = 'newest' | 'oldest';
export type GroupBy = 'recency' | 'account';

interface ChatSidebarProps {
  sessions: ChatSession[];
  selectedChatId: string | null;
  loading: boolean;
  accountNameOf: (accountId: string) => string | null;
  accountOptions?: { value: string; label: string }[];
  /** Set of chat IDs that currently have an in-flight query. */
  pendingChatIds?: Set<string>;
  onNewChat: () => void;
  onSelect: (session: ChatSession) => void;
  onRename: (session: ChatSession) => void;
  onPin: (session: ChatSession) => void;
  onDelete: (session: ChatSession) => void;
}

function matchesSearch(
  session: ChatSession,
  query: string,
  accountName: string | null
): boolean {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  return (
    (session.title ?? 'New chat').toLowerCase().includes(q) ||
    (accountName ?? '').toLowerCase().includes(q)
  );
}

function RadioItem({
  selected,
  label,
  onClick,
}: {
  selected: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50 rounded-md transition-colors text-left select-none"
    >
      <span
        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
          selected
            ? 'border-brand-600 bg-brand-600'
            : 'border-slate-300 bg-white'
        }`}
      >
        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
      </span>
      <span
        className={selected ? 'font-medium text-slate-900' : 'text-slate-600'}
      >
        {label}
      </span>
    </button>
  );
}

/**
 * Enterprise AI Healthcare Assistant Workspace sidebar.
 * Clean, compact design matching the official product reference:
 * - "+ New chat" primary action button
 * - "v Pinned" collapsible section
 * - "Recents" section with filter button & popover (Sort by date, Group by recency/account, Search chats)
 * - Footer showing recent chats count
 */
export function ChatSidebar({
  sessions,
  selectedChatId,
  loading,
  accountNameOf,
  pendingChatIds,
  onNewChat,
  onSelect,
  onRename,
  onPin,
  onDelete,
}: ChatSidebarProps) {
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [groupBy, setGroupBy] = useState<GroupBy>('recency');
  const [filterOpen, setFilterOpen] = useState(false);
  const [pinnedCollapsed, setPinnedCollapsed] = useState(false);
  // Account groups (Group by → Account) the user has folded away.
  const [collapsedAccounts, setCollapsedAccounts] = useState<Set<string>>(
    () => new Set()
  );
  const toggleAccountGroup = (accountId: string) =>
    setCollapsedAccounts((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // Animate only after the user has toggled it, so the sidebar doesn't grow
  // or shrink on page load.
  const [animateWidth, setAnimateWidth] = useState(false);
  // Closing: the full list stays on screen, fades out and shrinks to the
  // rail's width; then the rail replaces it.
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closeTimerRef.current), []);
  const expand = () => {
    clearTimeout(closeTimerRef.current);
    setClosing(false);
    writeCollapsed(false);
    setCollapsed(false);
  };
  const toggleCollapsed = () => {
    setAnimateWidth(true);
    // Clicking again mid-close keeps it open.
    if (collapsed || closing) {
      expand();
      return;
    }
    writeCollapsed(true);
    if (prefersReducedMotion()) {
      setCollapsed(true);
      return;
    }
    setClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setClosing(false);
      setCollapsed(true);
    }, SIDEBAR_CLOSE_MS);
  };

  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  // Quick-focus search input when pressing ⌘K or Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // The filter menu only exists in the expanded list.
        expand();
        setFilterOpen(true);
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 50);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close filter popover on click outside or Escape
  useEffect(() => {
    if (!filterOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node) &&
        filterBtnRef.current &&
        !filterBtnRef.current.contains(e.target as Node)
      ) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  // Filter and sort sessions
  const { pinned, history, totalMatches } = useMemo(() => {
    const isNewest = sortOrder === 'newest';

    const pinnedList = sessions
      .filter((session) => session.pinned_at !== null)
      .filter((session) =>
        matchesSearch(session, search, accountNameOf(session.account_id))
      )
      .sort((a, b) => {
        const timeA = new Date(a.pinned_at ?? a.last_message_at).getTime();
        const timeB = new Date(b.pinned_at ?? b.last_message_at).getTime();
        return isNewest ? timeB - timeA : timeA - timeB;
      });

    const historyList = sessions
      .filter((session) => session.pinned_at === null)
      .filter((session) =>
        matchesSearch(session, search, accountNameOf(session.account_id))
      )
      .sort((a, b) => {
        const timeA = new Date(a.last_message_at).getTime();
        const timeB = new Date(b.last_message_at).getTime();
        return isNewest ? timeB - timeA : timeA - timeB;
      });

    return {
      pinned: pinnedList,
      history: historyList,
      totalMatches: pinnedList.length + historyList.length,
    };
  }, [sessions, search, sortOrder, accountNameOf]);

  // Recents are revealed RECENTS_PAGE_SIZE at a time (newest first by
  // default). The chats API returns the full list in one response (no
  // server-side paging yet), so this limits what is rendered, not fetched.
  const [visibleCount, setVisibleCount] = useState(RECENTS_PAGE_SIZE);

  // A different search/sort/grouping starts again from the first page.
  useEffect(() => {
    setVisibleCount(RECENTS_PAGE_SIZE);
  }, [search, sortOrder, groupBy]);

  // Never hide the open chat behind "Load more" (e.g. an older chat opened
  // from the AI Assistant's maximize button).
  useEffect(() => {
    if (!selectedChatId) return;
    const index = history.findIndex((s) => s.chat_id === selectedChatId);
    if (index >= 0) {
      setVisibleCount((count) =>
        index < count
          ? count
          : Math.ceil((index + 1) / RECENTS_PAGE_SIZE) * RECENTS_PAGE_SIZE
      );
    }
  }, [selectedChatId, history]);

  const visibleHistory = useMemo(
    () => history.slice(0, visibleCount),
    [history, visibleCount]
  );
  const hiddenCount = history.length - visibleHistory.length;

  // Group history by account when groupBy is 'account'
  const groupedHistory = useMemo(() => {
    if (groupBy !== 'account') return null;
    const map = new Map<
      string,
      { accountName: string; sessions: ChatSession[] }
    >();
    for (const session of visibleHistory) {
      const accId = session.account_id || 'other';
      const accName = accountNameOf(session.account_id) || 'General';
      if (!map.has(accId)) {
        map.set(accId, { accountName: accName, sessions: [] });
      }
      map.get(accId)!.sessions.push(session);
    }
    return Array.from(map.entries()).map(([accountId, group]) => ({
      accountId,
      accountName: group.accountName,
      sessions: group.sessions,
    }));
  }, [groupBy, visibleHistory, accountNameOf]);

  const isFilterActive =
    search.trim().length > 0 || sortOrder !== 'newest' || groupBy !== 'recency';

  const renderSessionItem = (session: ChatSession) => (
    <ChatListItem
      key={session.chat_id}
      session={session}
      selected={session.chat_id === selectedChatId}
      accountName={accountNameOf(session.account_id)}
      isPending={Boolean(pendingChatIds?.has(session.chat_id))}
      isPinned={session.pinned_at !== null}
      onSelect={() => onSelect(session)}
      onRename={() => onRename(session)}
      onPin={() => onPin(session)}
      onDelete={() => onDelete(session)}
    />
  );

  // Search chats — plain icon button (ChatGPT-style). Search is not
  // available yet, so it is shown but disabled.
  const searchButton = (
    <button
      type="button"
      aria-label="Search chats"
      title="Search coming soon"
      disabled
      className={ICON_BTN_CLASS}
    >
      <Search className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );

  // Expanded only: ChatGPT-style sidebar icon in the header, next to search.
  // The collapsed rail has the same icon at its top to expand again.
  const collapseToggle = (
    <button
      type="button"
      onClick={toggleCollapsed}
      aria-label="Collapse chat list"
      aria-expanded
      title="Collapse chat list"
      className={ICON_BTN_CLASS}
    >
      <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );

  if (collapsed) {
    // Narrow rail (ChatGPT-style): the expand control is the rail's first
    // icon rather than a floating edge button, so it never crowds the main
    // app sidebar's toggle or the chat title. New chat and search follow.
    return (
      <div className="relative flex shrink-0">
        <aside
          className={`w-14 shrink-0 flex flex-col items-center gap-1.5 bg-slate-50 border-r border-slate-200/90 py-3 select-none ${
            animateWidth ? 'animate-fade-in' : ''
          }`}
          data-purpose="chat-sidebar"
          data-collapsed="true"
        >
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Expand chat list"
            aria-expanded={false}
            title="Expand chat list"
            className={ICON_BTN_CLASS}
          >
            <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          {/* ChatGPT-style compose icon on a soft tile. */}
          <button
            type="button"
            onClick={onNewChat}
            aria-label="New chat"
            title="New chat"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-200/70 text-slate-700 transition-colors hover:bg-slate-200 hover:text-slate-900 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <SquarePen className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          {searchButton}
        </aside>
      </div>
    );
  }

  return (
    <div className="relative flex shrink-0">
      <aside
        className={`w-64 shrink-0 flex flex-col bg-slate-50 border-r border-slate-200/90 overflow-hidden select-none ${
          closing
            ? 'chat-sidebar-collapse'
            : animateWidth
              ? 'chat-sidebar-expand'
              : ''
        }`}
        data-purpose="chat-sidebar"
      >
        {/* Primary Action: New Chat Button. Extra left padding (pl-5)
            clears the app sidebar's collapse toggle, which overlaps this
            edge by 12px. */}
        <div
          className="flex items-center gap-1 py-3 pb-2 pl-5 pr-3"
          data-purpose="sidebar-header"
        >
          <button
            type="button"
            onClick={onNewChat}
            // Compact compose icon + label on the brand-blue button.
            className="flex h-8 min-w-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-[13px] font-medium text-white shadow-xs shadow-brand-500/20 transition-colors hover:bg-brand-700 active:bg-brand-800 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1"
          >
            <SquarePen className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">New chat</span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            {searchButton}
            {collapseToggle}
          </div>
        </div>

        {/* Scrollable Chat History Navigation */}
        <div
          // Thin, unobtrusive scrollbar (no OS arrow buttons) like ChatGPT.
          className="flex-1 overflow-y-auto px-2 py-1 space-y-3 [scrollbar-width:thin] [scrollbar-color:theme(colors.slate.300)_transparent]"
          data-purpose="chat-history-list"
        >
          {/* Pinned Section */}
          {pinned.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setPinnedCollapsed((prev) => !prev)}
                className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors w-full text-left"
              >
                {pinnedCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Pinned</span>
              </button>
              {!pinnedCollapsed && (
                <div className="mt-1 space-y-0.5">
                  {pinned.map(renderSessionItem)}
                </div>
              )}
            </div>
          )}

          {/* Recents Section */}
          <div>
            <div className="relative flex items-center justify-between px-2 py-1 text-xs font-semibold text-slate-600">
              <span>Recents</span>
              <button
                ref={filterBtnRef}
                type="button"
                onClick={() => setFilterOpen((prev) => !prev)}
                className={`p-1 rounded-md transition-colors ${
                  filterOpen || isFilterActive
                    ? 'text-brand-600 bg-brand-50'
                    : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
                }`}
                title="Filter and sort recents"
                aria-label="Filter recents"
                aria-expanded={filterOpen}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              {/* Recents Filter Popover (Panel 4 in design reference) */}
              {filterOpen && (
                <div
                  ref={filterPopoverRef}
                  className="absolute right-0 top-7 z-50 w-56 origin-top-right animate-popover-in rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-xs font-normal"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Sort by */}
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                    Sort by
                  </div>
                  <div className="space-y-0.5 mb-2.5">
                    <RadioItem
                      selected={sortOrder === 'newest'}
                      label="Date: Newest first"
                      onClick={() => setSortOrder('newest')}
                    />
                    <RadioItem
                      selected={sortOrder === 'oldest'}
                      label="Oldest first"
                      onClick={() => setSortOrder('oldest')}
                    />
                  </div>

                  {/* Group by */}
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                    Group by
                  </div>
                  <div className="space-y-0.5 mb-2.5">
                    <RadioItem
                      selected={groupBy === 'recency'}
                      label="Recency"
                      onClick={() => setGroupBy('recency')}
                    />
                    <RadioItem
                      selected={groupBy === 'account'}
                      label="Account"
                      onClick={() => setGroupBy('account')}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Recents List */}
            <div className="mt-1 space-y-0.5">
              {loading && sessions.length === 0 && (
                <div className="space-y-1 px-1 py-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-8 w-full animate-pulse rounded-lg bg-slate-100"
                    />
                  ))}
                </div>
              )}

              {!loading && sessions.length === 0 && (
                <p className="px-3 py-4 text-center text-xs text-slate-400">
                  No chats yet. Start a new chat to begin.
                </p>
              )}

              {/* Recents Grouped by Account or Flat */}
              {groupedHistory
                ? groupedHistory.map((group) => {
                    const isGroupCollapsed = collapsedAccounts.has(
                      group.accountId
                    );
                    return (
                      <div key={group.accountId} className="space-y-0.5">
                        <button
                          type="button"
                          onClick={() => toggleAccountGroup(group.accountId)}
                          aria-expanded={!isGroupCollapsed}
                          title={
                            isGroupCollapsed
                              ? `Show chats for ${group.accountName}`
                              : `Hide chats for ${group.accountName}`
                          }
                          className="flex w-full items-center gap-1 rounded-md px-1.5 pt-2 pb-0.5 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-400 transition-colors hover:text-slate-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
                        >
                          <ChevronDown
                            className={`h-3 w-3 shrink-0 transition-transform duration-base ease-standard ${
                              isGroupCollapsed ? '-rotate-90' : ''
                            }`}
                          />
                          <span className="truncate">{group.accountName}</span>
                          <span className="ml-auto shrink-0 font-medium normal-case tracking-normal text-slate-400">
                            {group.sessions.length}
                          </span>
                        </button>
                        {!isGroupCollapsed && (
                          <div className="animate-collapse-in space-y-0.5">
                            {group.sessions.map(renderSessionItem)}
                          </div>
                        )}
                      </div>
                    );
                  })
                : visibleHistory.map(renderSessionItem)}

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((count) => count + RECENTS_PAGE_SIZE)
                  }
                  className="mt-1 w-full rounded-lg px-3 py-2 text-xs font-medium text-brand-600 transition-colors hover:bg-brand-50 hover:text-brand-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Load more ({Math.min(hiddenCount, RECENTS_PAGE_SIZE)} of{' '}
                  {hiddenCount} older)
                </button>
              )}

              {!loading && totalMatches === 0 && sessions.length > 0 && (
                <div className="px-3 py-5 text-center text-xs text-slate-400 flex flex-col items-center gap-1.5">
                  <p>No matching chats found.</p>
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="text-xs font-medium text-brand-600 hover:text-brand-700 underline"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer: Showing count of recent chats (e.g. "Showing 30 recent chats") */}
        <div className="px-3 py-2 text-center text-[11px] text-slate-400 border-t border-slate-100 bg-slate-50/40 shrink-0">
          {hiddenCount > 0
            ? `Showing ${visibleHistory.length} of ${history.length} recent chats`
            : `Showing ${history.length} recent ${history.length === 1 ? 'chat' : 'chats'}`}
        </div>
      </aside>
    </div>
  );
}
