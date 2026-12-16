import { CalendarDays } from 'lucide-react';
import { useCallback, useState } from 'react';

import type { MeetingItem, MeetingsService, MeetingWhen } from '~/api/meetings';
import { AccountLogo } from '~/components/AccountLogo';
import { StatusBadge } from '~/components/StatusBadge';

import type { PageRequest } from '~/api/pagination';
import { useServerPagination } from '~/components/pagination/useServerPagination';

import { PagedListView } from './ListStates';
import { MeetingDetailDialog } from './MeetingDetailDialog';
import { formatMeetingMode, formatMeetingWhen } from './meetingFormat';

/** Meetings shown per page — same as Insights. */
const HOME_PAGE_SIZE = 20;

export function MeetingsPanel({
  service,
  when,
}: {
  service: MeetingsService;
  when: MeetingWhen;
}) {
  const fetchPage = useCallback(
    (request: PageRequest) => service.list({ ...request, when }),
    [service, when]
  );
  // Same fixed page size as Insights, capped by the endpoint's max.
  const list = useServerPagination(
    fetchPage,
    Math.min(HOME_PAGE_SIZE, service.maxLimit)
  );
  const [selected, setSelected] = useState<MeetingItem | null>(null);
  const closeDialog = useCallback(() => setSelected(null), []);

  return (
    <>
      <PagedListView
        list={list}
        noun="meetings"
        emptyIcon={CalendarDays}
        emptyTitle={when === 'upcoming' ? 'No upcoming meetings' : 'No past meetings'}
        emptyText={
          when === 'upcoming'
            ? 'Meetings scheduled with your accounts will appear here.'
            : 'Meetings that have already taken place will appear here.'
        }
        getKey={(item) => item.id}
        renderItem={(item) => <MeetingRow item={item} onOpen={setSelected} />}
      />
      {selected && (
        <MeetingDetailDialog
          meeting={selected}
          service={service}
          onClose={closeDialog}
        />
      )}
    </>
  );
}

function MeetingRow({
  item,
  onOpen,
}: {
  item: MeetingItem;
  onOpen: (item: MeetingItem) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full items-start gap-3 px-5 py-3 text-left outline-hidden transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
    >
      <AccountLogo
        accountId={item.account_id}
        name={item.hospital_name}
        hasLogo={item.has_logo}
        size={28}
        roundedClassName="rounded-md"
        className="mt-0.5 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-xs text-gray-500">{item.hospital_name}</p>
          <span className="shrink-0">
            <StatusBadge status={item.status} />
          </span>
        </div>
        <p
          className={`truncate text-sm font-semibold ${
            item.status === 'cancelled' ? 'text-gray-500 line-through' : 'text-gray-900'
          }`}
        >
          {item.title}
        </p>
        <p className="truncate text-sm text-gray-500">
          <time dateTime={item.start_at}>{formatMeetingWhen(item)}</time>
          {' · '}
          {formatMeetingMode(item)}
        </p>
      </div>
    </button>
  );
}
