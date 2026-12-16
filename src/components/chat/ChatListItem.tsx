import {
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { ChatSession } from '~/api/chat';

interface ChatListItemProps {
  session: ChatSession;
  selected: boolean;
  accountName: string | null;
  /**
   * True when this chat has an in-flight query running in the background.
   */
  isPending?: boolean;
  isPinned?: boolean;
  onSelect: () => void;
  onRename: () => void;
  onPin: () => void;
  onDelete: () => void;
}

/**
 * Enterprise AI Healthcare Assistant Workspace sidebar chat item.
 * Sleek single-line layout matching modern design reference:
 * - Left: MessageSquare outline icon
 * - Middle: Chat title (truncated) with pending bounce indicator
 * - Right: Blue filled star (pinned) or '...' actions menu button
 * - Action dropdown: Rename (pencil), Pin/Unpin (pin), Delete (trash in red)
 */
export function ChatListItem({
  session,
  selected,
  accountName,
  isPending = false,
  isPinned = false,
  onSelect,
  onRename,
  onPin,
  onDelete,
}: ChatListItemProps) {
  const title = session.title ?? 'New chat';
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(
    null
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleToggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      // Position above if tight space below
      const top = spaceBelow > 130 ? rect.bottom + 4 : rect.top - 110;
      const right = Math.max(12, window.innerWidth - rect.right);
      setMenuPos({ top, right });
    }
    setMenuOpen(true);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const handleScroll = () => {
      setMenuOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [menuOpen]);

  return (
    <div
      className={`group relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer text-xs select-none ${
        selected
          ? 'bg-slate-100 text-slate-900 font-medium'
          : 'text-slate-700 hover:bg-slate-100/70'
      }`}
      onClick={onSelect}
      title={accountName ? `${title} (${accountName})` : title}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      {/* Icon + Title */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
        <span
          className={`truncate ${session.title === null ? 'italic text-slate-400' : ''}`}
        >
          {title}
        </span>
        {isPending && (
          <span
            className="flex items-center gap-0.5 shrink-0 ml-0.5"
            title="Thinking…"
            aria-label="Thinking"
          >
            <span className="w-1 h-1 rounded-full bg-brand-500 animate-bounce [animation-delay:-0.3s]" />
            <span className="w-1 h-1 rounded-full bg-brand-500 animate-bounce [animation-delay:-0.15s]" />
            <span className="w-1 h-1 rounded-full bg-brand-500 animate-bounce" />
          </span>
        )}
      </div>

      {/* Right Controls: Pin (pinned chats) / More options (...) */}
      <div className="flex items-center gap-1 shrink-0">
        {isPinned && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPin();
            }}
            title="Unpin"
            aria-label="Unpin"
            className="p-0.5 text-brand-600 hover:opacity-75 transition-opacity"
          >
            <Pin className="w-3.5 h-3.5 fill-brand-600" />
          </button>
        )}

        <button
          ref={triggerRef}
          type="button"
          onClick={handleToggleMenu}
          className={`p-1 rounded-md text-slate-500 hover:bg-slate-200 transition-opacity ${
            menuOpen
              ? 'opacity-100 bg-slate-200'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
          title="Recent chat actions"
          aria-label="Recent chat actions"
          aria-expanded={menuOpen}
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Action Popover Menu (Panel 5 in design reference) */}
      {menuOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="fixed z-[100] w-36 origin-top-right animate-popover-in rounded-xl border border-slate-200 bg-white p-1 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
            role="menu"
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onRename();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-100 transition-colors text-left"
              role="menuitem"
            >
              <Pencil className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onPin();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-100 transition-colors text-left"
              role="menuitem"
            >
              <Pin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{isPinned ? 'Unpin' : 'Pin'}</span>
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-red-600 rounded-lg hover:bg-red-50 transition-colors text-left"
              role="menuitem"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
              <span>Delete</span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
