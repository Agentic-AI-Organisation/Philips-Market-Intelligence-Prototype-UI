/**
 * Home page "Meetings" — PROVISIONAL frontend-only contract.
 *
 * The backend has no meetings endpoint yet (GET /meetings → 404), so these
 * types are a frontend proposal backing the Meetings UI, which stays
 * disabled until a real service exists (src/api/homeServices.ts). The
 * paging envelope is ASSUMED to match the confirmed research-api one
 * ({items,total,limit,offset}, see ./pagination.ts) — unconfirmed until the
 * endpoint exists. When the real API lands, align these fields with its
 * response model, add a real `meetingsApi` here (same MeetingsService
 * shape), and wire it up in src/api/homeServices.ts.
 */
import type { PageRequest, PageResponse } from './pagination';

export type MeetingStatus = 'scheduled' | 'completed' | 'cancelled';
export type MeetingMode = 'virtual' | 'in_person';
export type MeetingWhen = 'upcoming' | 'past';

export interface MeetingItem {
  id: number;
  account_id: string;
  hospital_name: string;
  has_logo: boolean;
  title: string;
  status: MeetingStatus;
  mode: MeetingMode;
  /** Room/address for in-person, platform name for virtual. */
  location: string;
  /** ISO datetimes. */
  start_at: string;
  end_at: string;
  attendees: string[];
  agenda: string;
  /** Outcome notes — completed meetings only. */
  notes: string | null;
}

export type MeetingsPage = PageResponse<MeetingItem>;

export type MeetingsListArgs = PageRequest & { when: MeetingWhen };

export interface MeetingsService {
  /**
   * `upcoming`: start_at >= now, soonest first.
   * `past`: start_at < now, most recent first.
   * Pass no `limit` to use the server's default page size.
   */
  list(args: MeetingsListArgs): Promise<MeetingsPage>;
  get(meetingId: number): Promise<MeetingItem>;
  /** Largest page size this endpoint accepts (assumed). */
  maxLimit: number;
}
