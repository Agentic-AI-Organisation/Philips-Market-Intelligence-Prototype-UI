import { useQuery } from '@tanstack/react-query';
import { Loader2, PackageOpen } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { ApiError, isAccountNotFound } from '~/api/client';
import type {
  OpportunitiesService,
  Opportunity,
  OpportunityLineItem,
} from '~/api/opportunities';
import { DialogError, HomeDialog } from '~/components/home/HomeDialog';
import { useAppQueryClient } from '~/utils/useCachedQuery';

import { useAccountNotFoundReporter } from './accountAccess';
import { lineItemTotals } from './opportunitiesSelect';

type LineItemsState =
  | { status: 'loading' }
  | { status: 'ready'; items: OpportunityLineItem[] }
  | { status: 'error'; message: string };

const DASH = <span className="text-gray-400">—</span>;

/** Plain number (currency has its own column); up to 2 decimals. */
function formatNumber(n: number | null): string | null {
  return typeof n === 'number' && Number.isFinite(n)
    ? n.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : null;
}

/**
 * Opportunities tab → one opportunity's line items, from GET /accounts/{account_id}/opportunities/{opportunity_id}/line-items.
 */
export function OpportunityDetailDialog({
  accountId,
  opportunity: o,
  service,
  onClose,
}: {
  accountId: string;
  opportunity: Opportunity;
  service: OpportunitiesService;
  onClose: () => void;
}) {
  const reportAccountNotFound = useAccountNotFoundReporter();
  const reportRef = useRef(reportAccountNotFound);
  reportRef.current = reportAccountNotFound;

  // Cached per opportunity: reopening it shows the line items at once.
  const client = useAppQueryClient();
  const query = useQuery(
    {
      queryKey: ['opportunityLineItems', accountId, o.opportunity_id],
      queryFn: () => service.lineItems(accountId, o.opportunity_id),
    },
    client
  );
  // The account itself is gone: the Account page says so instead.
  useEffect(() => {
    if (query.error) reportRef.current(query.error);
  }, [query.error]);

  let state: LineItemsState;
  if (query.data) state = { status: 'ready', items: query.data };
  else if (query.error && !isAccountNotFound(query.error)) {
    const err = query.error;
    state = {
      status: 'error',
      message:
        err instanceof ApiError && err.status === 404
          ? 'This opportunity is no longer available.'
          : `Couldn't load line items. ${
              err instanceof Error ? err.message : ''
            }`.trim(),
    };
  } else state = { status: 'loading' };

  const titleId = `opportunity-${o.opportunity_id}-title`;
  // Mixed currencies are never added together: one figure per currency.
  const totals = state.status === 'ready' ? lineItemTotals(state.items) : [];

  return (
    <HomeDialog
      account={null}
      subtitle="Line items"
      title={o.name?.trim() || 'Untitled opportunity'}
      titleId={titleId}
      closeLabel="Close opportunity"
      onClose={onClose}
      widthClass="max-w-2xl"
      titleAside={
        totals.length > 0 && (
          <p
            className="shrink-0 whitespace-nowrap text-sm text-gray-500"
            data-testid="line-items-total"
          >
            Total{' '}
            {totals.map(({ currency, total }, i) => (
              <span key={currency || i}>
                {i > 0 && <span className="text-gray-300"> · </span>}
                <span className="font-semibold text-gray-900 tabular-nums">
                  {formatNumber(total)}
                </span>
                {currency && ` ${currency}`}
              </span>
            ))}
          </p>
        )
      }
      footer={
        state.status === 'ready'
          ? `${state.items.length} line item${state.items.length === 1 ? '' : 's'}`
          : state.status === 'loading'
            ? 'Loading line items…'
            : 'Line items unavailable'
      }
    >
      <section aria-label="Line items">
        {state.status === 'loading' && (
          <p
            role="status"
            className="flex items-center gap-2 py-6 text-sm text-gray-500"
          >
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            Loading line items…
          </p>
        )}
        {state.status === 'error' && <DialogError message={state.message} />}
        {state.status === 'ready' && state.items.length === 0 && (
          <p className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-200 py-6 text-sm text-gray-500">
            <PackageOpen
              size={20}
              className="text-gray-400"
              aria-hidden="true"
            />
            No line items for this opportunity.
          </p>
        )}
        {state.status === 'ready' && state.items.length > 0 && (
          <LineItemsTable items={state.items} />
        )}
      </section>
    </HomeDialog>
  );
}

const NUM_CELL =
  'px-3 py-2.5 text-right whitespace-nowrap text-gray-700 tabular-nums';

/** Only the fields the popup shows: product, currency, prices, quantity. */
function LineItemsTable({ items }: { items: OpportunityLineItem[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500">
          <tr>
            <th scope="col" className="py-2 pr-3 pl-3 font-medium">
              Product
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Currency
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Unit price
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Quantity
            </th>
            <th scope="col" className="py-2 pr-3 pl-3 text-right font-medium">
              Total price
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {items.map((li) => {
            const name = li.commercial_product_name?.trim();
            return (
              <tr key={li.line_item_id}>
                <td
                  className="max-w-[260px] truncate py-2.5 pr-3 pl-3 font-medium text-gray-900"
                  title={name}
                >
                  {name || (
                    <span className="font-normal text-gray-400">
                      Unnamed product
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-gray-700">
                  {li.currency_iso_code?.trim() || DASH}
                </td>
                <td className={NUM_CELL}>
                  {formatNumber(li.unit_price) ?? DASH}
                </td>
                <td className={NUM_CELL}>
                  {formatNumber(li.quantity) ?? DASH}
                </td>
                <td className={`${NUM_CELL} pr-3 font-medium text-gray-900`}>
                  {formatNumber(li.total_price) ?? DASH}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
