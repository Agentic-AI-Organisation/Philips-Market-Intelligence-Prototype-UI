import { Briefcase, CalendarCheck } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { accountServices } from '~/api/accountServices';
import type { OpportunitiesService, Opportunity } from '~/api/opportunities';
import {
  FilterSelect,
  SearchInput,
  SortHeader,
  SortSelect,
  ViewToggle,
  type ListView,
  type SortState,
} from '~/components/listControls/ListControls';
import { useDebouncedValue } from '~/components/listControls/useDebouncedValue';

import { AccountSection, SampleDataBadge } from './AccountSection';
import { OpportunityDetailDialog } from './OpportunityDetailDialog';
import { PAGE_SIZE_OPTIONS, PagedTable } from './PagedTable';
import { SalesPerformanceCard } from './SalesPerformanceCard';
import { formatAmount, formatDate } from './accountFormat';
import {
  NO_OPPORTUNITY_FILTERS,
  closeDateOf,
  distinctCloseYears,
  distinctValues,
  selectOpportunities,
  type OpportunityFilters,
  type OpportunitySortKey,
} from './opportunitiesSelect';
import { useAccountList } from './useAccountList';

const DEFAULT_SORT: SortState<OpportunitySortKey> = {
  key: 'amount',
  dir: 'desc',
};

const SORT_OPTIONS: [SortState<OpportunitySortKey>, string][] = [
  [DEFAULT_SORT, 'Highest amount'],
  [{ key: 'amount', dir: 'asc' }, 'Lowest amount'],
  [{ key: 'name', dir: 'asc' }, 'Name A–Z'],
];

const DASH = <span className="text-gray-400">—</span>;

/** Account page → Opportunities (GET /accounts/{account_id}/opportunities). */
export function AccountOpportunities({
  accountId,
  service = accountServices.opportunities,
  sampleData = accountServices.usesSampleData,
}: {
  accountId: string;
  service?: OpportunitiesService;
  /** Marks the list as local sample data. */
  sampleData?: boolean;
}) {
  const [filters, setFilters] = useState(NO_OPPORTUNITY_FILTERS);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [view, setView] = useState<ListView>('cards');
  const [selected, setSelected] = useState<Opportunity | null>(null);
  const closeDialog = useCallback(() => setSelected(null), []);
  const query = useDebouncedValue(filters.query.trim());
  const set = (patch: Partial<OpportunityFilters>) =>
    setFilters((f) => ({ ...f, ...patch }));

  const load = useCallback(() => service.list(accountId), [service, accountId]);
  // The search applies debounced (query), not on every keystroke.
  const { stage, closeYear } = filters;
  const select = useCallback(
    (rows: Opportunity[]) =>
      selectOpportunities(rows, { query, stage, closeYear }, sort),
    [query, stage, closeYear, sort]
  );
  const list = useAccountList(load, select, PAGE_SIZE_OPTIONS[0], [
    'opportunities',
    accountId,
  ]);

  // Stage is free text in the CRM, so the options come from the account's
  // own data.
  const stageOptions = useMemo(
    () => [
      ['', 'Any stage'] as const,
      ...distinctValues(list.all, 'stage_name').map((v) => [v, v] as const),
    ],
    [list.all]
  );

  // Only years the account's deals actually closed (or are due to close) in.
  const closeYearOptions = useMemo(
    () => [
      ['', 'All years'] as const,
      ...distinctCloseYears(list.all).map(
        (y) => [String(y), String(y)] as const
      ),
    ],
    [list.all]
  );

  const onSort = (key: OpportunitySortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'amount' ? 'desc' : 'asc' }
    );

  const filtered =
    Boolean(query) || Boolean(filters.stage) || Boolean(filters.closeYear);

  return (
    <AccountSection
      headingId="account-opportunities-heading"
      title="Opportunities"
      hideHeader
      badge={sampleData && <SampleDataBadge />}
      // The whole account's performance, above the search and filters that
      // only narrow the list below.
      intro={
        list.all &&
        list.all.length > 0 && <SalesPerformanceCard rows={list.all} />
      }
      toolbar={
        <>
          <SearchInput
            label="Search opportunities"
            value={filters.query}
            onChange={(v) => set({ query: v })}
          />
          <FilterSelect
            label="Stage"
            value={filters.stage}
            neutralValue=""
            onChange={(v) => set({ stage: v })}
            options={stageOptions}
          />
          <FilterSelect
            label="Close year"
            value={filters.closeYear}
            neutralValue=""
            onChange={(v) => set({ closeYear: v })}
            options={closeYearOptions}
          />
          <SortSelect
            sort={sort}
            defaultSort={DEFAULT_SORT}
            onChange={setSort}
            options={SORT_OPTIONS}
          />
          <ViewToggle value={view} onChange={setView} />
        </>
      }
    >
      <PagedTable
        list={list}
        noun="opportunities"
        view={view}
        minWidthClass="min-w-[880px]"
        filtered={filtered}
        onClearFilters={() => setFilters(NO_OPPORTUNITY_FILTERS)}
        emptyIcon={Briefcase}
        emptyTitle="No opportunities yet"
        emptyText="Opportunities for this account will appear here."
        head={
          <tr>
            <SortHeader
              label="Opportunity"
              sortKey="name"
              sort={sort}
              onSort={onSort}
              className="pl-4"
            />
            <th scope="col" className="px-3 py-2.5 font-medium">
              Stage
            </th>
            <SortHeader
              label="Amount"
              sortKey="amount"
              sort={sort}
              onSort={onSort}
            />
            <th scope="col" className="px-3 py-2.5 font-medium">
              Probability
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Close date
            </th>
            <th scope="col" className="px-3 py-2.5 pr-4 font-medium">
              Next step
            </th>
          </tr>
        }
        renderRow={(o) => (
          <OpportunityRow
            key={o.opportunity_id}
            opportunity={o}
            onOpen={setSelected}
          />
        )}
        renderCard={(o) => (
          <OpportunityCard
            key={o.opportunity_id}
            opportunity={o}
            onOpen={setSelected}
          />
        )}
      />
      {selected && (
        <OpportunityDetailDialog
          accountId={accountId}
          opportunity={selected}
          service={service}
          onClose={closeDialog}
        />
      )}
    </AccountSection>
  );
}

/** What both views show for one opportunity. */
function details(o: Opportunity) {
  // Closed deals show when they actually closed (same date the Close year
  // filter uses).
  const closeValue = closeDateOf(o);
  return {
    amount: formatAmount(o.amount, o.currency_iso_code),
    closeValue,
    closeDate: formatDate(closeValue),
    group: [o.business_group, o.business_type]
      .filter((v) => v?.trim())
      .join(' · '),
    probability:
      typeof o.probability === 'number' && Number.isFinite(o.probability)
        ? Math.round(Math.min(100, Math.max(0, o.probability)))
        : null,
  };
}

interface OpenProps {
  opportunity: Opportunity;
  /** Opens the opportunity's details (line items). */
  onOpen: (o: Opportunity) => void;
}

/** The opportunity's name as the button that opens its details. */
function OpenButton({
  opportunity: o,
  onOpen,
  className,
}: OpenProps & { className: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        // The row/card also opens on click; open once.
        e.stopPropagation();
        onOpen(o);
      }}
      title={o.name ?? ''}
      aria-haspopup="dialog"
      className={`max-w-full text-left outline-hidden hover:text-brand-700 focus-visible:rounded focus-visible:ring-2 focus-visible:ring-brand-500 ${className}`}
    >
      {o.name?.trim() || (
        <span className="text-gray-400">Untitled opportunity</span>
      )}
    </button>
  );
}

function OpportunityRow({ opportunity: o, onOpen }: OpenProps) {
  const { amount, closeValue, closeDate, group, probability } = details(o);

  return (
    // Mouse users can click anywhere on the row; keyboard users get the
    // name button.
    <tr
      onClick={() => onOpen(o)}
      className="cursor-pointer transition-colors hover:bg-gray-50/70"
    >
      <td className="max-w-[300px] py-3 pr-3 pl-4">
        <OpenButton
          opportunity={o}
          onOpen={onOpen}
          className="block truncate font-medium text-gray-900"
        />
        {group && <p className="truncate text-xs text-gray-500">{group}</p>}
      </td>
      <td className="max-w-[200px] px-3 py-3">
        {o.stage_name?.trim() ? (
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-500/20">
            {o.stage_name}
          </span>
        ) : (
          DASH
        )}
        {o.is_closed && o.reason?.trim() && (
          <p className="mt-1 truncate text-xs text-gray-500" title={o.reason}>
            {o.reason}
          </p>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap font-medium text-gray-900 tabular-nums">
        {amount ?? DASH}
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-gray-700 tabular-nums">
        {probability === null ? DASH : `${probability}%`}
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-gray-600">
        {closeDate && closeValue ? (
          <time dateTime={closeValue}>{closeDate}</time>
        ) : (
          DASH
        )}
      </td>
      <td
        className="max-w-[240px] truncate px-3 py-3 pr-4 text-gray-600"
        title={o.next_step ?? ''}
      >
        {o.next_step?.trim() || DASH}
      </td>
    </tr>
  );
}

// ---- Cards ---------------------------------------------------------------

function OpportunityCard({ opportunity: o, onOpen }: OpenProps) {
  const { amount, closeValue, closeDate, group, probability } = details(o);
  // Open deals: what happens next. Closed deals: why they closed.
  const note = o.is_closed ? o.reason?.trim() : o.next_step?.trim();

  return (
    <li
      onClick={() => onOpen(o)}
      className="flex cursor-pointer flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-xs transition-shadow hover:border-brand-200 hover:shadow-md"
    >
      <h3 className="line-clamp-2 text-sm font-semibold text-gray-900">
        <OpenButton opportunity={o} onOpen={onOpen} className="" />
      </h3>
      {group && (
        <p className="mt-0.5 truncate text-xs text-gray-500">{group}</p>
      )}

      {o.stage_name?.trim() && (
        <span className="mt-3 inline-flex w-fit items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
          {o.stage_name}
        </span>
      )}

      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-lg font-semibold text-gray-900 tabular-nums">
          {amount ?? (
            <span className="text-sm font-normal text-gray-400">No amount</span>
          )}
        </p>
        {probability !== null && (
          <p className="whitespace-nowrap text-xs text-gray-500">
            Probability{' '}
            <span className="font-semibold text-gray-900 tabular-nums">
              {probability}%
            </span>
          </p>
        )}
      </div>

      <dl className="mt-3 text-xs">
        <dt className="flex items-center gap-1 text-gray-500">
          <CalendarCheck size={12} aria-hidden="true" />
          {o.is_closed ? 'Closed on' : 'Close date'}
        </dt>
        <dd className="mt-0.5 font-medium text-gray-800">
          {closeDate && closeValue ? (
            <time dateTime={closeValue}>{closeDate}</time>
          ) : (
            DASH
          )}
        </dd>
      </dl>

      <div className="mt-3 flex-1" />
      {note && (
        <p
          className="line-clamp-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600"
          title={note}
        >
          <span className="font-medium text-gray-700">
            {o.is_closed ? 'Reason: ' : 'Next step: '}
          </span>
          {note}
        </p>
      )}
    </li>
  );
}
