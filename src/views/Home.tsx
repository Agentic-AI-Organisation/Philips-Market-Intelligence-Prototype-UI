import {
  ArrowUpDown,
  Building2,
  CalendarDays,
  ChevronDown,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { homeServices, type HomeServices } from '~/api/homeServices';
import type { InsightSort } from '~/api/insights';
import type { MeetingWhen } from '~/api/meetings';
import { PageLoadingVeil } from '~/components/PageLoadingVeil';
import { SearchableSelect } from '~/components/admin/SearchableSelect';
import { InsightsPanel } from '~/components/home/InsightsPanel';
import { MeetingsPanel } from '~/components/home/MeetingsPanel';
import {
  HOME_INSIGHT_MAX_DAYS,
  HOME_INSIGHT_PERIOD_DEFAULT,
  INSIGHT_PERIOD_OPTIONS,
  insightAccountOptions,
} from '~/components/home/insightFilter';
import { useAllInsights } from '~/components/home/useAllInsights';

type HomeTab = 'insights' | 'meetings';

const SORT_LABEL: Record<InsightSort, string> = {
  desc: 'Newest',
  asc: 'Oldest',
};

const TAB_CLASS =
  'flex h-full items-center rounded-md px-2.5 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500';
// Every control in the header row is this tall, so they line up exactly.
const CONTROL_HEIGHT = 'h-8';
const TAB_ACTIVE = 'bg-brand-50 text-brand-700';
const TAB_IDLE = 'text-gray-600 hover:bg-gray-100';

export function Home({
  services = homeServices,
}: { services?: HomeServices } = {}) {
  const [tab, setTab] = useState<HomeTab>('insights');
  // The open list (Insights or Meetings) is loading: veil the whole page.
  const [listLoading, setListLoading] = useState(true);
  const [sort, setSort] = useState<InsightSort>('desc');
  const [when, setWhen] = useState<MeetingWhen>('upcoming');
  const meetingsAvailable = services.meetings !== null;
  // Account filter: '' = all accounts (the placeholder; × clears back to
  // it). Options come from the user's whole feed, loaded the first time the
  // dropdown is opened — until then the list shows the loading/error text.
  const [accountId, setAccountId] = useState('');
  // Sent-within filter, in days: Home shows at most the last 30 days.
  const [period, setPeriod] = useState<string>(HOME_INSIGHT_PERIOD_DEFAULT);
  // Home shows the last 30 days only: GET /insights has no date filter, so
  // the feed is loaded newest-first up to 30 days back, then filtered,
  // sorted and paged in the browser. The account options come from it too.
  const allInsights = useAllInsights(services.insights, HOME_INSIGHT_MAX_DAYS);
  const accountOptions = useMemo(
    () => insightAccountOptions(allInsights.items ?? []),
    [allInsights.items]
  );
  const accountEmptyText = allInsights.error
    ? `Couldn't load accounts. ${allInsights.error} Reopen to retry.`
    : allInsights.loading
      ? 'Loading accounts…'
      : 'No matching accounts';

  return (
    // Side gutter comes from Layout's <main> (16px), like every page.
    // flex-1 makes the page fill the screen, so the loading veil covers it.
    <div
      aria-busy={listLoading}
      className="relative flex flex-1 flex-col gap-2"
    >
      {listLoading && (
        <PageLoadingVeil
          label={
            tab === 'insights' || !services.meetings
              ? 'Loading insights…'
              : 'Loading meetings…'
          }
        />
      )}
      {/* Heading, tabs and filters share one row, so the list starts right
          under the top bar. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-lg font-semibold text-gray-900">Home</h1>
          <div
            role="tablist"
            aria-label="Home sections"
            className={`${CONTROL_HEIGHT} flex gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5`}
          >
            <button
              type="button"
              role="tab"
              id="home-tab-insights"
              aria-selected={tab === 'insights'}
              aria-controls="home-panel"
              onClick={() => setTab('insights')}
              className={`${TAB_CLASS} ${tab === 'insights' ? TAB_ACTIVE : TAB_IDLE}`}
            >
              Insights
            </button>
            {meetingsAvailable ? (
              <button
                type="button"
                role="tab"
                id="home-tab-meetings"
                aria-selected={tab === 'meetings'}
                aria-controls="home-panel"
                onClick={() => setTab('meetings')}
                className={`${TAB_CLASS} ${tab === 'meetings' ? TAB_ACTIVE : TAB_IDLE}`}
              >
                Meetings
              </button>
            ) : (
              // No meetings endpoint in the backend yet — shown disabled.
              <button
                type="button"
                role="tab"
                aria-selected="false"
                aria-disabled="true"
                title="Coming soon"
                className="flex h-full cursor-not-allowed items-center rounded-md px-2.5 text-xs font-medium text-gray-400"
              >
                Meetings
              </button>
            )}
          </div>
        </div>

        {tab === 'insights' ? (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Capture phase: start loading the feed as the dropdown opens
                (click or keyboard), so its options fill in while open. */}
            <div
              className="w-full sm:w-56"
              onClickCapture={() => void allInsights.load()}
            >
              <SearchableSelect
                value={accountId}
                onChange={setAccountId}
                options={accountOptions}
                placeholder="All accounts"
                searchPlaceholder="Search accounts…"
                emptyText={accountEmptyText}
                ariaLabel="Filter insights by account"
                showSelectedHint={false}
                leadingIcon={
                  <Building2
                    size={12}
                    aria-hidden="true"
                    className="shrink-0 text-gray-500"
                  />
                }
                clearable
                buttonClassName={`${CONTROL_HEIGHT} flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 text-left text-xs font-medium text-gray-700 outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500`}
              />
            </div>
            <div className="relative">
              <CalendarDays
                size={12}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-gray-500"
              />
              <select
                aria-label="Filter insights by date sent"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className={`${CONTROL_HEIGHT} cursor-pointer appearance-none rounded-lg border pr-7 pl-7 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  // Highlighted when narrowed below the default 30 days.
                  period !== HOME_INSIGHT_PERIOD_DEFAULT
                    ? 'border-brand-300 bg-brand-50 text-brand-800'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {INSIGHT_PERIOD_OPTIONS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400"
              />
            </div>
            <button
              type="button"
              onClick={() => setSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
              aria-label={`Sort: ${SORT_LABEL[sort]}. Switch to ${
                SORT_LABEL[sort === 'desc' ? 'asc' : 'desc']
              } first`}
              className={`${CONTROL_HEIGHT} flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-brand-500`}
            >
              <ArrowUpDown size={12} aria-hidden="true" />
              Sort: {SORT_LABEL[sort]}
            </button>
          </div>
        ) : (
          <div
            role="group"
            aria-label="Meeting time"
            className={`${CONTROL_HEIGHT} flex gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5`}
          >
            {(['upcoming', 'past'] as const).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={when === w}
                onClick={() => setWhen(w)}
                className={`flex h-full items-center rounded-md px-2.5 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  when === w ? TAB_ACTIVE : TAB_IDLE
                }`}
              >
                {w === 'upcoming' ? 'Upcoming' : 'Past'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        role="tabpanel"
        id="home-panel"
        aria-labelledby={`home-tab-${tab}`}
        className="overflow-hidden rounded-xl border border-gray-200 bg-white"
      >
        {tab === 'insights' || !services.meetings ? (
          <InsightsPanel
            service={services.insights}
            sort={sort}
            accountId={accountId}
            sentWithinDays={Number(period) || HOME_INSIGHT_MAX_DAYS}
            loadAll={allInsights.load}
            // The page's veil shows the spinner; keep the space blank.
            loadingView={<div aria-hidden="true" className="min-h-[45vh]" />}
            onLoadingChange={setListLoading}
            // At the widest period, "choose a longer period" isn't an option.
            {...(!accountId && period === HOME_INSIGHT_PERIOD_DEFAULT
              ? {
                  emptyTitle: 'No insights in the last 30 days',
                  emptyText:
                    'Insights sent to you about your accounts will appear here.',
                }
              : {})}
          />
        ) : (
          <MeetingsPanel
            service={services.meetings}
            when={when}
            loadingView={<div aria-hidden="true" className="min-h-[45vh]" />}
            onLoadingChange={setListLoading}
          />
        )}
      </div>
    </div>
  );
}
