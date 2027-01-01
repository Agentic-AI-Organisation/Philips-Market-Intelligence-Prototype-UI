import { useState } from 'react';

import { ModelConfigTab } from '~/components/admin/ModelConfigTab';
import { RunHistoryTab } from '~/components/admin/RunHistoryTab';
import { SchedulesTab } from '~/components/admin/SchedulesTab';
import { SourceDomainsTab } from '~/components/admin/SourceDomainsTab';

const TABS: readonly { id: TabId; label: string; disabled?: boolean }[] = [
  { id: 'schedules', label: 'Schedules' },
  { id: 'model-config', label: 'Model config' },
  { id: 'run-history', label: 'Run history' },
  // Per account and research area: websites the research agent searches
  // first (acc_int.admin only — checked inside the tab). Disabled until the
  // backend (/research-source-domains, research-api feat/crud-ops-domain)
  // is deployed — remove `disabled` to turn it on.
  { id: 'source-domains', label: 'Source domains', disabled: true },
  // Where users will configure their own research areas (the areas shown
  // under an account's Intelligence tab). Disabled until the
  // backend for it is ready; no panel is rendered for it yet.
  { id: 'research-areas', label: 'Research Areas', disabled: true },
];

type TabId =
  | 'schedules'
  | 'model-config'
  | 'run-history'
  | 'source-domains'
  | 'research-areas';

export function ResearchScheduling() {
  const [tab, setTab] = useState<TabId>('schedules');

  return (
    <div className="flex w-full flex-col gap-3">
      <div
        role="tablist"
        aria-label="Scheduling sections"
        className="flex gap-2 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1.5"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={t.disabled ? undefined : `panel-${t.id}`}
            disabled={t.disabled}
            title={t.disabled ? 'Coming soon' : undefined}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
              t.disabled
                ? 'cursor-not-allowed text-gray-400'
                : tab === t.id
                  ? 'bg-brand-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Keyed by tab so the entry animation replays on every switch. */}
      <div
        key={tab}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="animate-tab-in"
      >
        {tab === 'schedules' && <SchedulesTab />}
        {tab === 'model-config' && <ModelConfigTab />}
        {tab === 'run-history' && <RunHistoryTab />}
        {tab === 'source-domains' && <SourceDomainsTab />}
      </div>
    </div>
  );
}
