import { Building2, Lock } from 'lucide-react';
import type { ReactNode } from 'react';

import { SearchableSelect } from '~/components/admin/SearchableSelect';

interface ConversationHeaderProps {
  title: string;
  accountId: string | null;
  accountName: string | null;
  accountOptions: { value: string; label: string }[];
  /** True once the chat has begun — the account is then locked to the chat. */
  locked: boolean;
  onSelectAccount: (accountId: string) => void;
  /** Shown before the account selector (e.g. the chat usage badge). */
  extra?: ReactNode;
}

/**
 * Enterprise AI Healthcare Assistant Workspace header:
 * The session title on the left, and the
 * Target Account badge/selector dropdown on the right.
 */
export function ConversationHeader({
  title,
  accountId,
  accountName,
  accountOptions,
  locked,
  onSelectAccount,
  extra,
}: ConversationHeaderProps) {
  const label = accountName ?? accountId ?? 'Select account';

  return (
    <header
      className="h-12 px-6 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white"
      data-purpose="workspace-header"
    >
      {/* Breadcrumb / Active Session */}
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="text-base font-semibold text-slate-900 tracking-tight truncate max-w-[340px]"
          title={title}
        >
          {title}
        </span>
      </div>

      {/* Account Selector Dropdown Badge */}
      <div
        className="flex items-center gap-2.5 shrink-0"
        data-purpose="account-selector-wrapper"
      >
        {extra}
        {locked ? (
          <span
            id="account-selector"
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50/80 border border-brand-200/70 rounded-xl shadow-xs shadow-brand-500/5 group"
            title={`${label} (Locked to this chat)`}
          >
            <Building2 className="w-4 h-4 text-brand-600 shrink-0" />
            <span className="tracking-wide max-w-[220px] truncate">{label}</span>
            <Lock className="w-3.5 h-3.5 text-brand-400 shrink-0 ml-0.5" />
          </span>
        ) : (
          <SearchableSelect
            id="account-selector"
            value={accountId ?? ''}
            onChange={onSelectAccount}
            options={accountOptions}
            placeholder="Select target account"
            searchPlaceholder="Search accounts..."
            emptyText="No accounts found"
            ariaLabel="Target Account"
            className="shrink-0"
            leadingIcon={<Building2 className="w-4 h-4 text-brand-600 shrink-0" />}
            buttonClassName="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50/80 hover:bg-brand-100/70 border border-brand-200/70 rounded-xl transition-all duration-150 shadow-xs shadow-brand-500/5 group"
          />
        )}
      </div>
    </header>
  );
}
