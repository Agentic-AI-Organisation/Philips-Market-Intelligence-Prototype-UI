import { schedulingApi } from '~/api/scheduling';

import { SignalScheduleEditor } from './SignalScheduleEditor';

/**
 * Settings → Account Signals → Notification Schedule. One global schedule
 * (GET/PATCH /notification-schedule) for sending account-signal
 * notification emails to subscribed users.
 */
export function NotificationScheduleTab() {
  return (
    <SignalScheduleEditor
      heading="Signal notification emails"
      description="Controls how often users receive email notifications for the account signals they've subscribed to."
      loadingText="Loading notification schedule…"
      successMessage="Notification schedule updated"
      load={() => schedulingApi.getNotificationSchedule()}
      save={(payload) => schedulingApi.updateNotificationSchedule(payload)}
    />
  );
}
