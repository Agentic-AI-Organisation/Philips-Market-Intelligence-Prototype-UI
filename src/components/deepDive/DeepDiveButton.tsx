import { Loader2, Telescope } from 'lucide-react';

const SIZES = {
  md: { cls: 'gap-1.5 px-3 py-1.5 text-sm', icon: 14 },
  sm: { cls: 'gap-1 px-2 py-1 text-xs', icon: 12 },
} as const;

/** The "Deep dive" action (see useDeepDive), with a spinner while busy. */
export function DeepDiveButton({
  busy,
  onClick,
  size = 'md',
}: {
  busy: boolean;
  onClick: () => void;
  size?: keyof typeof SIZES;
}) {
  const { cls, icon } = SIZES[size];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      className={`flex shrink-0 items-center rounded-lg bg-brand-600 font-medium text-white outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:opacity-50 ${cls}`}
    >
      {busy ? (
        <Loader2 size={icon} className="animate-spin" aria-hidden="true" />
      ) : (
        <Telescope size={icon} aria-hidden="true" />
      )}
      Deep dive
    </button>
  );
}
