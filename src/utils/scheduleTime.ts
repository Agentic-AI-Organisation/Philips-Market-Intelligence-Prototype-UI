import type { FrequencyType, ScheduleConfig } from '~/api/scheduling';

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

const SUNDAY_FIRST = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export const FREQUENCY_LABELS: Record<FrequencyType, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  custom_interval: 'Custom',
};

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function offsetMs(date: Date, timeZone: string) {
  const p = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );
  return asUtc - (date.getTime() - date.getMilliseconds());
}

function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const firstOffset = offsetMs(new Date(guess), timeZone);
  let result = guess - firstOffset;
  const secondOffset = offsetMs(new Date(result), timeZone);
  if (secondOffset !== firstOffset) result = guess - secondOffset;
  return new Date(result);
}

export type NextRunInput = Pick<
  ScheduleConfig,
  | 'frequency_type'
  | 'days_of_week'
  | 'day_of_month'
  | 'interval_days'
  | 'time_of_day'
  | 'timezone'
>;

/** Mirrors the backend's next-run computation — always strictly in the future. */
export function computeNextRunAt(
  row: NextRunInput,
  from: Date = new Date()
): Date | null {
  const tz = row.timezone;
  const [hour, minute] = row.time_of_day.split(':').map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  const local = getZonedParts(from, tz);

  const localDate = (addDays: number) =>
    new Date(Date.UTC(local.year, local.month - 1, local.day + addDays));
  const at = (addDays: number) => {
    const d = localDate(addDays);
    return zonedTimeToUtc(
      d.getUTCFullYear(),
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      hour,
      minute,
      tz
    );
  };

  switch (row.frequency_type) {
    case 'daily': {
      const candidate = at(0);
      return candidate <= from ? at(1) : candidate;
    }
    case 'weekly': {
      const days = new Set(
        (row.days_of_week ?? '')
          .split(',')
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean)
      );
      if (days.size === 0) return null;
      for (let i = 0; i <= 7; i++) {
        const weekday = SUNDAY_FIRST[localDate(i).getUTCDay()];
        if (!days.has(weekday)) continue;
        const candidate = at(i);
        if (candidate > from) return candidate;
      }
      return null;
    }
    case 'monthly': {
      const dom = row.day_of_month;
      if (!dom || dom < 1 || dom > 28) return null;
      const candidate = zonedTimeToUtc(
        local.year,
        local.month,
        dom,
        hour,
        minute,
        tz
      );
      if (candidate > from) return candidate;
      const next = new Date(Date.UTC(local.year, local.month, dom));
      return zonedTimeToUtc(
        next.getUTCFullYear(),
        next.getUTCMonth() + 1,
        dom,
        hour,
        minute,
        tz
      );
    }
    case 'custom_interval': {
      const interval = row.interval_days;
      if (!interval || interval < 1) return null;
      const candidate = at(0);
      return candidate <= from ? at(interval) : candidate;
    }
  }
}

const SHORT_DAY: Record<string, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
  sunday: 'Sun',
};

export function shortDay(day: string) {
  return SHORT_DAY[day] ?? day;
}

export function ordinal(n: number) {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export function sortDays(days: string[]) {
  return [...days].sort(
    (a, b) => WEEKDAYS.indexOf(a as never) - WEEKDAYS.indexOf(b as never)
  );
}

export function describeFrequency(row: NextRunInput) {
  switch (row.frequency_type) {
    case 'daily':
      return 'Daily';
    case 'weekly': {
      const days = sortDays(
        (row.days_of_week ?? '').split(',').filter(Boolean)
      );
      return days.length === 7
        ? 'Every day'
        : `Weekly · ${days.map(shortDay).join(', ')}`;
    }
    case 'monthly':
      return `Monthly · ${row.day_of_month ? ordinal(row.day_of_month) : '?'}`;
    case 'custom_interval':
      return `Every ${row.interval_days ?? '?'} ${row.interval_days === 1 ? 'day' : 'days'}`;
  }
}

/**
 * Whether the account screen may show a next-run line for this row: only an
 * enabled schedule with a computed next run. Dispatch failures, paused rows,
 * and absence all resolve to "show nothing" — never alarm copy, and schedule
 * state never gates existing research content.
 */
export function shouldShowNextRun(
  row: ScheduleConfig | null | undefined
): row is ScheduleConfig & { next_run_at: string } {
  return !!row && row.is_enabled && !!row.next_run_at;
}

export function formatTimeOfDay(time: string) {
  return time.slice(0, 5);
}

export function formatInZone(
  iso: string | Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {}
) {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...options,
  }).format(date);
}

export function zoneAbbreviation(date: Date, timeZone: string) {
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'short',
  })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? timeZone;
}

const relativeFormatter = new Intl.RelativeTimeFormat('en', {
  numeric: 'auto',
});

export function formatRelative(iso: string | Date, now: Date = new Date()) {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  const diffMs = date.getTime() - now.getTime();
  const abs = Math.abs(diffMs);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < hour)
    return relativeFormatter.format(Math.round(diffMs / minute), 'minute');
  if (abs < day)
    return relativeFormatter.format(Math.round(diffMs / hour), 'hour');
  return relativeFormatter.format(Math.round(diffMs / day), 'day');
}

export function formatUtc(iso: string | Date) {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * Every zone the settings screens offer, grouped by region (North America
 * first). The research schedule form lists only these; the signal, ADL sync
 * and notification editors pin them at the top of the full zone list.
 */
const SUPPORTED_TIMEZONES = [
  // North America
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Mexico_City',
  'America/Puerto_Rico',
  // South America
  'America/Bogota',
  'America/Argentina/Buenos_Aires',
  'America/Sao_Paulo',
  // Global reference
  'UTC',
  // Europe
  'Europe/London',
  'Europe/Lisbon',
  'Europe/Amsterdam',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Rome',
  'Europe/Athens',
  // Africa
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Harare',
  'Africa/Cairo',
  'Africa/Nairobi',
  // Middle East & Asia
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Asia/Tokyo',
  // Australia / Oceania
  'Australia/Perth',
  'Australia/Adelaide',
  'Australia/Sydney',
  'Pacific/Auckland',
];

/** The only timezones the scheduling UI offers — nothing else is listed. */
export const SCHEDULING_TIMEZONES = SUPPORTED_TIMEZONES;

/** The default selection for the timezone field. */
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/**
 * Form default: the preferred zone when allowed, else the default zone —
 * never blank (a value outside the allowed list matches no dropdown option
 * and renders empty).
 */
export function defaultTimezone(preferred?: string | null): string {
  if (preferred && SCHEDULING_TIMEZONES.includes(preferred)) return preferred;
  return DEFAULT_TIMEZONE;
}

const FALLBACK_ZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Amsterdam',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function getTimeZones(): string[] {
  const supported =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : FALLBACK_ZONES;
  return ['UTC', ...supported.filter((z) => z !== 'UTC')];
}

/** Readable name + search words for zones people look up by region. */
const ZONE_INFO: Record<string, { label: string; keywords: string[] }> = {
  'America/New_York': {
    label: 'Eastern Time (US & Canada)',
    keywords: [
      'eastern',
      'est',
      'edt',
      'et',
      'new york',
      'toronto',
      'north america',
    ],
  },
  'America/Chicago': {
    label: 'Central Time (US & Canada)',
    keywords: ['central', 'cst', 'cdt', 'ct', 'chicago', 'north america'],
  },
  'America/Denver': {
    label: 'Mountain Time (US & Canada)',
    keywords: [
      'mountain',
      'mst',
      'mdt',
      'mt',
      'denver',
      'calgary',
      'north america',
    ],
  },
  'America/Los_Angeles': {
    label: 'Pacific Time (US & Canada)',
    keywords: [
      'pacific',
      'pst',
      'pdt',
      'pt',
      'los angeles',
      'vancouver',
      'north america',
    ],
  },
  // Mexico dropped daylight saving in 2022: UTC−6 all year.
  'America/Mexico_City': {
    label: 'Central Standard Time (Mexico City)',
    keywords: ['cst', 'mexico', 'mexico city'],
  },
  'America/Puerto_Rico': {
    label: 'Atlantic Time (Puerto Rico)',
    keywords: ['atlantic', 'ast', 'puerto rico'],
  },
  'America/Bogota': {
    label: 'Colombia Time (Bogotá)',
    keywords: ['colombia', 'cot', 'bogota', 'south america'],
  },
  'America/Argentina/Buenos_Aires': {
    label: 'Argentina Time (Buenos Aires)',
    keywords: ['art', 'argentina', 'buenos aires', 'south america'],
  },
  'America/Sao_Paulo': {
    label: 'Brasília Time (São Paulo)',
    keywords: [
      'brt',
      'brazil',
      'brasilia',
      'sao paulo',
      'são paulo',
      'south america',
    ],
  },
  'Europe/London': {
    label: 'UK Time (London)',
    keywords: ['uk', 'gmt', 'bst', 'wet', 'west', 'britain', 'london'],
  },
  'Europe/Lisbon': {
    label: 'Western European Time (Lisbon)',
    keywords: ['wet', 'west', 'portugal', 'lisbon'],
  },
  'Europe/Amsterdam': {
    label: 'Central European Time (Amsterdam)',
    keywords: ['cet', 'cest', 'netherlands', 'amsterdam'],
  },
  'Europe/Paris': {
    label: 'Central European Time (Paris)',
    keywords: ['cet', 'cest', 'france', 'paris'],
  },
  'Europe/Berlin': {
    label: 'Central European Time (Berlin)',
    keywords: ['cet', 'cest', 'germany', 'berlin'],
  },
  'Europe/Rome': {
    label: 'Central European Time (Rome)',
    keywords: ['cet', 'cest', 'italy', 'rome'],
  },
  'Europe/Athens': {
    label: 'Eastern European Time (Athens)',
    keywords: ['eet', 'eest', 'greece', 'athens'],
  },
  'Africa/Lagos': {
    label: 'West Africa Time (Lagos)',
    keywords: ['wat', 'nigeria', 'lagos', 'africa'],
  },
  'Africa/Johannesburg': {
    label: 'South Africa Time (Johannesburg)',
    keywords: ['sast', 'cat', 'south africa', 'johannesburg', 'africa'],
  },
  'Africa/Harare': {
    label: 'Central Africa Time (Harare)',
    keywords: ['cat', 'zimbabwe', 'harare', 'africa'],
  },
  'Africa/Cairo': {
    label: 'Eastern European Time (Cairo)',
    keywords: ['eet', 'eest', 'egypt', 'cairo', 'africa'],
  },
  'Africa/Nairobi': {
    label: 'East Africa Time (Nairobi)',
    keywords: [
      'eat',
      'kenya',
      'nairobi',
      'ethiopia',
      'addis ababa',
      'africa',
    ],
  },
  'Asia/Dubai': {
    label: 'Gulf Standard Time (Dubai)',
    keywords: [
      'gst',
      'gulf',
      'uae',
      'dubai',
      'abu dhabi',
      'oman',
      'muscat',
      'middle east',
    ],
  },
  'Asia/Kolkata': {
    label: 'India Standard Time (Kolkata)',
    keywords: ['ist', 'india', 'kolkata', 'calcutta', 'sri lanka'],
  },
  'Asia/Shanghai': {
    label: 'China Standard Time (Shanghai)',
    keywords: ['cst', 'china', 'shanghai', 'beijing'],
  },
  'Asia/Tokyo': {
    label: 'Japan Standard Time (Tokyo)',
    keywords: ['jst', 'japan', 'tokyo'],
  },
  'Australia/Perth': {
    label: 'Australian Western Time (Perth)',
    keywords: ['awst', 'australia', 'perth'],
  },
  'Australia/Adelaide': {
    label: 'Australian Central Time (Adelaide)',
    keywords: ['acst', 'acdt', 'australia', 'adelaide'],
  },
  'Australia/Sydney': {
    label: 'Australian Eastern Time (Sydney)',
    keywords: ['aest', 'aedt', 'australia', 'sydney'],
  },
  'Pacific/Auckland': {
    label: 'New Zealand Time (Auckland)',
    keywords: ['nzst', 'nzdt', 'new zealand', 'auckland', 'oceania'],
  },
  UTC: {
    label: 'Coordinated Universal Time (UTC)',
    keywords: ['utc', 'gmt', 'universal'],
  },
};

/**
 * Zones listed first in the full timezone picker — North America first,
 * then the other regions the business schedules in. Keeps them visible
 * without searching (the picker shows only the first 100 options).
 */
export const PINNED_TIMEZONES = SUPPORTED_TIMEZONES;

/** Legacy names some browsers list instead of the current IANA id. */
const ZONE_ALIASES: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
};

export interface TimezoneOption {
  value: string;
  label: string;
  hint?: string;
  keywords: string[];
}

/** Dropdown option: readable label (id as hint) when known, else the id. */
export function timezoneOption(id: string): TimezoneOption {
  const spaced = id.replaceAll('_', ' ');
  const info = ZONE_INFO[id];
  return info
    ? {
        value: id,
        label: info.label,
        hint: id,
        keywords: [spaced, ...info.keywords],
      }
    : { value: id, label: id, keywords: [spaced] };
}

/**
 * Options for a timezone picker over `ids`, in order, without duplicates
 * or legacy aliases of a listed zone. `current` (the saved value) is kept
 * first when missing, so a saved zone never renders blank.
 */
export function timezoneOptions(
  ids: readonly string[],
  current?: string | null
): TimezoneOption[] {
  const listed = new Set(ids);
  const ordered = current && !listed.has(current) ? [current, ...ids] : ids;
  const seen = new Set<string>();
  const options: TimezoneOption[] = [];
  for (const id of ordered) {
    const alias = ZONE_ALIASES[id];
    if (seen.has(id) || (id !== current && alias && listed.has(alias))) {
      continue;
    }
    seen.add(id);
    options.push(timezoneOption(id));
  }
  return options;
}

/** Every supported zone, with the pinned (common) ones first. */
export function getPickerTimeZones(): string[] {
  return [...PINNED_TIMEZONES, ...getTimeZones()];
}

export function getBrowserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
