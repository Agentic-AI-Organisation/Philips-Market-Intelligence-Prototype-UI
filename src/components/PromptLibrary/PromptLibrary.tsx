import { Library, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { SavedLibraryTab } from './SavedLibraryTab';
import { SystemLibraryTab } from './SystemLibraryTab';

type LibraryTab = 'system' | 'saved';

const TABS: { id: LibraryTab; label: string }[] = [
  { id: 'system', label: 'System prompts' },
  { id: 'saved', label: 'Saved prompts' },
];

interface PromptLibraryProps {
  onClose: () => void;
  onUse: (text: string) => void;
}

/**
 * Central prompt library modal, launched from the chat widget. System tab is
 * read-only (admin-owned); Saved tab is the user's own collection backed by
 * the server. The list never unmounts during create/edit/delete, so search
 * text and scroll depth survive.
 */
export function PromptLibrary({ onClose, onUse }: PromptLibraryProps) {
  const [tab, setTab] = useState<LibraryTab>('saved');
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto p-4 pt-16 md:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Prompt library"
    >
      <div
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Library size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                Prompt library
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close prompt library"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} />
          </button>
        </div>

        <div className="shrink-0 border-b border-gray-100 px-5 py-3">
          <div
            role="tablist"
            aria-label="Prompt collections"
            className="flex gap-1 rounded-lg bg-gray-100 p-1"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  tab === t.id
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative mt-2.5">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
            />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or text…"
              aria-label="Search prompts"
              className="h-9 w-full rounded-lg border border-gray-300 bg-white pr-3 pl-9 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:border-brand-500"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3">
          {tab === 'system' ? (
            <SystemLibraryTab search={search} onUse={onUse} />
          ) : (
            <SavedLibraryTab search={search} onUse={onUse} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
