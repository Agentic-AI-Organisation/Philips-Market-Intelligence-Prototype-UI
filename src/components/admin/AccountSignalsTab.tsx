import { schedulingApi } from '~/api/scheduling';

import { SignalScheduleEditor } from './SignalScheduleEditor';

/** Settings → Account Signals → Refresh Schedule. */
export function AccountSignalsTab() {
  return (
    <SignalScheduleEditor
      heading="Account signal regeneration"
      description="Controls how often standard account signals are regenerated for every known account."
      loadingText="Loading account signal schedule…"
      successMessage="Account signal schedule updated"
      load={() => schedulingApi.getAccountSignalSchedule()}
      save={(payload) => schedulingApi.updateAccountSignalSchedule(payload)}
    />
  );
}
