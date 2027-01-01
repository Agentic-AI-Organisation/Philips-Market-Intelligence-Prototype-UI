import { X, type LucideIcon } from 'lucide-react';

export interface SelectionAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** The main action: solid brand blue. Others are plain. */
  primary?: boolean;
  disabled?: boolean;
}

/**
 * Floating bar for acting on the selected table rows ("2 accounts selected ·
 * Remove from view · ✕"), centred at the bottom of the page content (beside
 * the app sidebar). Takes a list of actions, so more bulk actions can be
 * added without changing the layout. Renders nothing when nothing is
 * selected.
 */
export function SelectionActionBar({
  count,
  noun,
  actions,
  onClear,
}: {
  count: number;
  /** Singular name of what's selected, e.g. "account". */
  noun: string;
  actions: SelectionAction[];
  onClear: () => void;
}) {
  if (count === 0) return null;
  const label = `${count} ${noun}${count === 1 ? '' : 's'} selected`;

  return (
    <div
      role="toolbar"
      aria-label={`Actions for ${label}`}
      // Centred over the content area: the sidebar's width (kept in
      // --sidebar-width by Sidebar.tsx) plus half of what's left.
      style={{
        left: 'calc(var(--sidebar-width, 15rem) + (100vw - var(--sidebar-width, 15rem)) / 2)',
      }}
      className="animate-fade-in-up fixed bottom-6 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-xl border border-gray-200 bg-white py-1.5 pr-1.5 pl-4 shadow-lg"
    >
      <span
        role="status"
        className="mr-2 text-sm font-medium whitespace-nowrap text-gray-900"
      >
        {label}
      </span>
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-gray-200" />
      {actions.map(
        ({ label: text, icon: Icon, onSelect, primary, disabled }) => (
          <button
            key={text}
            type="button"
            onClick={onSelect}
            disabled={disabled}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50 ${
              primary
                ? 'bg-brand-600 text-white hover:bg-brand-700'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            <Icon size={14} aria-hidden="true" />
            {text}
          </button>
        )
      )}
      <button
        type="button"
        onClick={onClear}
        aria-label="Clear selection"
        title="Clear selection"
        className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 outline-hidden transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
