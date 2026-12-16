import { useState } from 'react';

import { ModelConfigTab } from '~/components/admin/ModelConfigTab';
import { RunHistoryTab } from '~/components/admin/RunHistoryTab';
import { SchedulesTab } from '~/components/admin/SchedulesTab';

const TABS = [
  { id: 'schedules', label: 'Schedules' },
  { id: 'model-config', label: 'Model config' },
  { id: 'run-history', label: 'Run history' },
] as const;

type TabId = (typeof TABS)[number]['id'];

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
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
              tab === t.id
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
      </div>
    </div>
  );
}
