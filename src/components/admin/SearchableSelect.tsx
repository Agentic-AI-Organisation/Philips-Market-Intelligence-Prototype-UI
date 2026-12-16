import { Check, ChevronDown, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SearchableOption {
  value: string;
  label: string;
  hint?: string;
  keywords?: string[];
}

interface SearchableSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  /** Replaces the trigger button's default classes wholesale (not merged). */
  buttonClassName?: string;
  ariaLabel?: string;
  leadingIcon?: React.ReactNode;
  clearable?: boolean;
  /**
   * Show the selected option's hint next to its label on the closed button
   * (default true). Hints always show in the option list.
   */
  showSelectedHint?: boolean;
}

interface DropPos {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
}

/**
 * Button-triggered combobox used for every dropdown in scheduling and chat.
 * The option list is portalled to document.body with viewport-fixed positioning,
 * so it is never clipped by scrollable ancestors (tables, sheets, sidebars).
 */
export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  invalid,
  className,
  buttonClassName,
  ariaLabel,
  leadingIcon,
  clearable,
  showSelectedHint = true,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<DropPos | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 100);
    return options
      .filter((o) =>
        [o.label, o.hint ?? '', ...(o.keywords ?? [])].some((t) =>
          t.toLowerCase().includes(q)
        )
      )
      .slice(0, 100);
  }, [options, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) {
        const width = Math.max(rect.width, 256);
        const left = Math.min(rect.left, window.innerWidth - width - 8);
        const needsFlip =
          rect.bottom + 320 > window.innerHeight &&
          rect.top > window.innerHeight / 2;
        setPos(
          needsFlip
            ? { bottom: window.innerHeight - rect.top + 4, left, width }
            : { top: rect.bottom + 4, left, width }
        );
      }
      searchRef.current?.focus({ preventScroll: true });
    } else {
      setPos(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (dropdownRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={className ?? ''}>
      <button
        type="button"
        id={id}
        ref={triggerRef}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={
          buttonClassName ??
          `flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 text-left text-sm text-gray-900 outline-hidden disabled:cursor-not-allowed disabled:opacity-60 ${
            invalid
              ? 'border-red-400'
              : 'border-gray-300 focus:border-brand-500'
          }`
        }
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {leadingIcon}
          <span className={`truncate ${selected ? '' : 'text-gray-400'}`}>
            {selected?.label ?? placeholder}
          </span>
          {showSelectedHint && selected?.hint && (
            <span className="shrink-0 text-xs text-gray-400">
              {selected.hint}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {clearable && Boolean(value) && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              title="Clear selection"
              aria-label="Clear selection"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
            >
              <X size={12} />
            </span>
          )}
          <ChevronDown
            size={14}
            className="shrink-0 text-gray-400 transition-transform duration-150"
          />
        </span>
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              left: Math.max(pos.left, 8),
              width: pos.width,
              zIndex: 650,
            }}
            className="animate-popover-in overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-black/5"
          >
            <div className="border-b border-slate-100 p-2 bg-slate-50/50">
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 outline-hidden placeholder:text-slate-400 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
              />
            </div>
            <ul className="max-h-64 overflow-y-auto py-1" role="listbox">
              {filtered.length === 0 && (
                <li className="px-3 py-2 text-xs text-slate-400">
                  {emptyText}
                </li>
              )}
              {filtered.map((option) => {
                const active = option.value === value;
                return (
                  <li key={option.value} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(option.value);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs ${
                        active
                          ? 'bg-brand-50 font-semibold text-brand-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Check
                        size={14}
                        className={
                          active ? 'opacity-100 text-brand-600' : 'opacity-0'
                        }
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {option.label}
                      </span>
                      {option.hint && (
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {option.hint}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
