import { Bell, BellOff, Loader2 } from 'lucide-react';

import type { SubscriptionItem } from './types';

/**
 * Email-notification toggle for one standard signal column, shown in the
 * Accounts table header. A toggle button (aria-pressed) — on means the user
 * gets this signal in their notification email.
 */
export function SignalSubscriptionBell({
  label,
  item,
  onToggle,
}: {
  /** Display label of the column, e.g. "C-Suite Change". */
  label: string;
  item: SubscriptionItem;
  onToggle: (key: string, next: boolean) => void;
}) {
  const { enabled, pending } = item;
  const action = enabled
    ? `Stop email notifications for ${label}`
    : `Get email notifications for ${label}`;
  const Icon = pending ? Loader2 : enabled ? Bell : BellOff;

  return (
    <button
      type="button"
      aria-pressed={enabled}
      aria-label={action}
      aria-busy={pending || undefined}
      title={pending ? 'Saving…' : action}
      disabled={pending}
      onClick={() => onToggle(item.key, !enabled)}
      className={`inline-flex shrink-0 items-center justify-center rounded-md p-1 transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-wait ${
        enabled
          ? 'text-brand-600 hover:bg-brand-50'
          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'
      }`}
    >
      <Icon
        size={14}
        aria-hidden="true"
        className={pending ? 'animate-spin' : undefined}
        fill={enabled && !pending ? 'currentColor' : 'none'}
      />
    </button>
  );
}
