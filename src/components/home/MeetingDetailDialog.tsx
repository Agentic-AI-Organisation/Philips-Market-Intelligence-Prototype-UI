import type { MeetingItem, MeetingsService } from '~/api/meetings';
import { StatusBadge } from '~/components/StatusBadge';

import { DialogError, HomeDialog } from './HomeDialog';
import { formatMeetingMode, formatMeetingWhen } from './meetingFormat';
import { useDetail } from './useDetail';

interface MeetingDetailDialogProps {
  meeting: MeetingItem;
  service: MeetingsService;
  onClose: () => void;
}

export function MeetingDetailDialog({
  meeting: initial,
  service,
  onClose,
}: MeetingDetailDialogProps) {
  const { item: meeting, error } = useDetail(initial, service.get, {
    notFoundText: 'This meeting is no longer available.',
    noun: 'meeting',
  });

  return (
    <HomeDialog
      account={meeting}
      subtitle={formatMeetingMode(meeting)}
      title={meeting.title}
      titleId={`meeting-${meeting.id}-title`}
      closeLabel="Close meeting"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <time dateTime={meeting.start_at}>{formatMeetingWhen(meeting)}</time>
          <StatusBadge status={meeting.status} />
        </div>
      }
    >
      <dl className="flex flex-col gap-3 text-sm">
        <div>
          <dt className="text-xs font-medium text-gray-500">Agenda</dt>
          <dd className="mt-0.5 leading-relaxed text-gray-700">
            {meeting.agenda}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-gray-500">Attendees</dt>
          <dd className="mt-0.5 text-gray-700">
            {meeting.attendees.join(', ')}
          </dd>
        </div>
        {meeting.notes && (
          <div>
            <dt className="text-xs font-medium text-gray-500">Outcome</dt>
            <dd className="mt-0.5 leading-relaxed text-gray-700">
              {meeting.notes}
            </dd>
          </div>
        )}
      </dl>
      {error && <DialogError message={error} />}
    </HomeDialog>
  );
}
