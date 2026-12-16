import { CalendarClock, Info, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { FrequencyType } from '~/api/scheduling';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import {
  FREQUENCY_LABELS,
  computeNextRunAt,
  formatInZone,
  formatRelative,
  formatUtc,
  getPickerTimeZones,
  timezoneOptions,
  zoneAbbreviation,
} from '~/utils/scheduleTime';

import { SearchableSelect } from './SearchableSelect';
import { toast } from './toast';

const WEEKDAY_NAMES = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

type WeekdayName = (typeof WEEKDAY_NAMES)[number];

const WEEKDAY_OPTIONS: { id: WeekdayName; label: string }[] = [
  { id: 'monday', label: 'MON' },
  { id: 'tuesday', label: 'TUE' },
  { id: 'wednesday', label: 'WED' },
  { id: 'thursday', label: 'THU' },
  { id: 'friday', label: 'FRI' },
  { id: 'saturday', label: 'SAT' },
  { id: 'sunday', label: 'SUN' },
];

const DEFAULT_TIMEZONE = 'Europe/Amsterdam';

function normalizeDay(day: string | null | undefined): WeekdayName {
  if (!day) return 'monday';
  const clean = day.split(',')[0].trim().toLowerCase();
  const match = WEEKDAY_NAMES.find(
    (w) => w === clean || w.startsWith(clean.slice(0, 3))
  );
  return match || 'monday';
}

/** The global schedule rows this editor works with (GET response). */
export interface EditableSchedule {
  is_enabled: boolean;
  frequency_type: FrequencyType;
  days_of_week: string | null;
  time_of_day: string;
  timezone: string;
  next_run_at: string | null;
  last_triggered_at: string | null;
  last_run_status: string | null;
}

/** What the editor saves (PATCH body). */
export interface ScheduleSavePayload {
  is_enabled: boolean;
  frequency_type: 'daily' | 'weekly';
  days_of_week: string | null;
  time_of_day: string;
  timezone: string;
}

interface SignalScheduleEditorProps {
  heading: string;
  description: string;
  loadingText: string;
  successMessage: string;
  load: () => Promise<EditableSchedule>;
  save: (payload: ScheduleSavePayload) => Promise<EditableSchedule>;
}

function statusLabel(status: string) {
  const text = status.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Editor for one global daily/weekly schedule — used by Account Signals →
 * Refresh Schedule and → Notification Schedule.
 */
export function SignalScheduleEditor({
  heading,
  description,
  loadingText,
  successMessage,
  load,
  save,
}: SignalScheduleEditorProps) {
  const [schedule, setSchedule] = useState<EditableSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form draft state
  const [isEnabled, setIsEnabled] = useState(true);
  const [frequencyType, setFrequencyType] = useState<'daily' | 'weekly'>(
    'weekly'
  );
  const [selectedDay, setSelectedDay] = useState<WeekdayName>('monday');
  const [timeOfDay, setTimeOfDay] = useState('09:00');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [saving, setSaving] = useState(false);

  const applySchedule = (data: EditableSchedule) => {
    setSchedule(data);
    setIsEnabled(data.is_enabled);
    // Monthly / custom schedules (set outside this UI) open as weekly; the
    // notice below says so before anything is saved.
    setFrequencyType(data.frequency_type === 'daily' ? 'daily' : 'weekly');
    setSelectedDay(normalizeDay(data.days_of_week));
    setTimeOfDay(data.time_of_day ? data.time_of_day.slice(0, 5) : '09:00');
    setTimezone(data.timezone || DEFAULT_TIMEZONE);
  };

  const fetchSchedule = async () => {
    setLoading(true);
    setError(null);
    try {
      applySchedule(await load());
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to load schedule';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSchedule();
    // Load once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Common zones (North America first) pinned at the top with readable
  // names; every other zone follows and stays searchable.
  const tzOptions = useMemo(
    () => timezoneOptions(getPickerTimeZones(), timezone),
    [timezone]
  );

  // Compute live next run preview based on current form draft
  const previewNextRun = useMemo(() => {
    try {
      const row = {
        frequency_type: frequencyType,
        days_of_week: frequencyType === 'weekly' ? selectedDay : null,
        day_of_month: null,
        interval_days: null,
        time_of_day: timeOfDay.length === 5 ? `${timeOfDay}:00` : timeOfDay,
        timezone,
      };
      return computeNextRunAt(row);
    } catch {
      return null;
    }
  }, [frequencyType, selectedDay, timeOfDay, timezone]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await save({
        is_enabled: isEnabled,
        frequency_type: frequencyType,
        days_of_week: frequencyType === 'weekly' ? selectedDay : null,
        time_of_day: timeOfDay.length === 5 ? `${timeOfDay}:00` : timeOfDay,
        timezone,
      });
      applySchedule(updated);
      toast.success(successMessage);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update schedule';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <ScheduleEditorSkeleton label={loadingText} />;
  }

  if (error && !schedule) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-8 text-red-700">
        <p className="text-sm font-medium">{error}</p>
        <button
          type="button"
          onClick={() => void fetchSchedule()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
        >
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  const nextRunDate = schedule?.next_run_at
    ? new Date(schedule.next_run_at)
    : previewNextRun;
  const lastRunDate = schedule?.last_triggered_at
    ? new Date(schedule.last_triggered_at)
    : null;
  const activeTz = schedule?.timezone || timezone;
  const unsupportedFrequency =
    schedule &&
    schedule.frequency_type !== 'daily' &&
    schedule.frequency_type !== 'weekly'
      ? schedule.frequency_type
      : null;

  return (
    <div className="rise-in flex flex-col gap-5">
      {/* Top Card: Status & Info */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{heading}</h2>
            <p className="mt-0.5 text-xs text-gray-500">{description}</p>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 select-none">
            <div className="relative inline-flex items-center">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="peer sr-only"
              />
              <div className="peer h-6 w-11 rounded-full bg-gray-200 after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-brand-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-hidden peer-focus:ring-2 peer-focus:ring-brand-500"></div>
            </div>
            <span className="text-xs font-medium text-gray-700">
              {isEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </label>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          {nextRunDate && !Number.isNaN(nextRunDate.getTime()) && (
            <div className="flex items-start gap-4">
              <span className="w-16 shrink-0 text-xs font-semibold text-gray-700">
                Next run:
              </span>
              <div className="flex flex-col text-xs text-gray-800">
                <span>
                  {formatInZone(nextRunDate, activeTz)}{' '}
                  <span className="text-gray-500">
                    {zoneAbbreviation(nextRunDate, activeTz)}
                  </span>
                </span>
                <span className="text-[11px] text-gray-400">
                  {formatRelative(nextRunDate)}
                </span>
              </div>
            </div>
          )}

          {lastRunDate && !Number.isNaN(lastRunDate.getTime()) && (
            <div className="flex items-start gap-4">
              <span className="w-16 shrink-0 text-xs font-semibold text-gray-700">
                Last run:
              </span>
              <div className="flex flex-col text-xs text-gray-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    {formatInZone(lastRunDate, activeTz)}{' '}
                    <span className="text-gray-500">
                      {zoneAbbreviation(lastRunDate, activeTz)}
                    </span>
                  </span>
                  {schedule?.last_run_status && (
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                      {statusLabel(schedule.last_run_status)}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-gray-400">
                  {formatRelative(lastRunDate)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Card: Configuration Form */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        {unsupportedFrequency && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              This schedule is currently set to{' '}
              <strong>
                {FREQUENCY_LABELS[unsupportedFrequency].toLowerCase()}
              </strong>
              , which can&apos;t be edited here. Saving will switch it to the
              daily or weekly cadence chosen below.
            </span>
          </div>
        )}

        {/* Cadence Section */}
        <div>
          <span className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
            CADENCE
          </span>
          <div className="mt-2.5 flex flex-col gap-3">
            <div
              role="radiogroup"
              aria-label="Cadence frequency"
              className="inline-flex w-fit rounded-lg bg-gray-100 p-1"
            >
              <button
                type="button"
                role="radio"
                aria-checked={frequencyType === 'daily'}
                onClick={() => setFrequencyType('daily')}
                className={`rounded-md px-5 py-1.5 text-sm font-medium transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  frequencyType === 'daily'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Daily
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={frequencyType === 'weekly'}
                onClick={() => setFrequencyType('weekly')}
                className={`rounded-md px-5 py-1.5 text-sm font-medium transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  frequencyType === 'weekly'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Weekly
              </button>
            </div>

            {frequencyType === 'weekly' && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS.map((day) => {
                  const active = selectedDay === day.id;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => setSelectedDay(day.id)}
                      className={`h-8 w-12 rounded-lg border text-xs font-medium transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        active
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Time Section */}
        <div className="mt-6">
          <span className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
            TIME
          </span>
          <div className="mt-2.5 grid grid-cols-1 gap-4 sm:grid-cols-[10rem_1fr]">
            <div>
              <label
                htmlFor="time-of-day"
                className="block text-xs font-medium text-gray-700"
              >
                Time of day
              </label>
              <div className="relative mt-1">
                <input
                  id="time-of-day"
                  type="time"
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 pr-3 text-sm text-gray-900 outline-hidden focus:border-brand-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="timezone-select"
                className="block text-xs font-medium text-gray-700"
              >
                Timezone
              </label>
              <div className="mt-1">
                <SearchableSelect
                  id="timezone-select"
                  value={timezone}
                  onChange={setTimezone}
                  options={tzOptions}
                  placeholder="Select timezone"
                  searchPlaceholder="Search timezone..."
                  emptyText="No timezone found"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Next Run Preview */}
        <div className="mt-6 rounded-xl border border-brand-100 bg-brand-50/40 p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-brand-700">
            <CalendarClock size={15} aria-hidden="true" />
            <span>Next run preview</span>
          </div>
          <p className="mt-1 text-xs text-gray-600">
            {previewNextRun && !Number.isNaN(previewNextRun.getTime()) ? (
              <>
                {formatInZone(previewNextRun, timezone)}{' '}
                {zoneAbbreviation(previewNextRun, timezone)} (
                {formatRelative(previewNextRun)}) · {formatUtc(previewNextRun)}
              </>
            ) : (
              'Complete the settings above to preview next run'
            )}
          </p>
        </div>

        {/* Save button */}
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 size={16} className="animate-spin" />}
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}

const SKELETON_BAR = 'animate-pulse rounded bg-gray-100';

/**
 * Loader icon plus a placeholder in the shape of the loaded editor (status
 * card + form card), so the page doesn't jump when the schedule arrives.
 */
function ScheduleEditorSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <LoadingIndicator label={label} />

      <div
        aria-hidden="true"
        className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className={`h-5 w-56 ${SKELETON_BAR}`} />
            <div className={`mt-2 h-3.5 w-full max-w-md ${SKELETON_BAR}`} />
          </div>
          <div className={`h-6 w-20 rounded-full ${SKELETON_BAR}`} />
        </div>
        <div className="mt-6 flex flex-col gap-3">
          {[0, 1].map((row) => (
            <div key={row} className="flex items-start gap-4">
              <div className={`h-3.5 w-16 ${SKELETON_BAR}`} />
              <div className="flex flex-col gap-1.5">
                <div className={`h-3.5 w-48 ${SKELETON_BAR}`} />
                <div className={`h-3 w-20 ${SKELETON_BAR}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs"
      >
        <div className={`h-3 w-16 ${SKELETON_BAR}`} />
        <div className={`mt-2.5 h-9 w-44 rounded-lg ${SKELETON_BAR}`} />
        <div className={`mt-6 h-3 w-12 ${SKELETON_BAR}`} />
        <div className="mt-2.5 grid grid-cols-1 gap-4 sm:grid-cols-[10rem_1fr]">
          <div className={`h-9 rounded-lg ${SKELETON_BAR}`} />
          <div className={`h-9 rounded-lg ${SKELETON_BAR}`} />
        </div>
        <div className={`mt-6 h-16 rounded-xl ${SKELETON_BAR}`} />
        <div className="mt-6 flex justify-end">
          <div className={`h-9 w-32 rounded-lg ${SKELETON_BAR}`} />
        </div>
      </div>
    </div>
  );
}
