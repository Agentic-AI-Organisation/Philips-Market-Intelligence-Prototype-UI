/**
 * In-memory notes for the mock backend. Every note belongs to one user and
 * one account; the prototype user only ever sees their own.
 */

import type { AccountNote } from '~/api/notes';

import { CURRENT_USER, daysAgoIso } from '../util';

export interface StoredNote extends AccountNote {
  owner_id: string;
}

const hoursAgoIso = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

export const notes: StoredNote[] = [
  {
    id: 'note-hca-cio-call',
    owner_id: CURRENT_USER,
    account_id: 'Acc_001',
    title: 'Call with CIO – 18 Nov',
    body: [
      'Quarterly check-in with the CIO and the imaging director.',
      '',
      '### Takeaways',
      '- **Budget** for the imaging refresh is approved for the first half of FY27.',
      '- They want **one vendor** for CT and MR service across all hospitals.',
      '- Uptime at the three Texas hospitals is their biggest worry; two MR outages in October.',
      '- Open to a pilot of remote monitoring if it shows uptime gains within 90 days.',
      '',
      '### Next steps',
      '1. Send the uptime report for the Texas sites by 5 Dec.',
      '2. Propose a 90-day remote monitoring pilot.',
    ].join('\n'),
    created_at: daysAgoIso(16),
    updated_at: daysAgoIso(16),
  },
  {
    id: 'note-hca-pricing',
    owner_id: CURRENT_USER,
    account_id: 'Acc_001',
    title: 'Pricing sensitivities',
    body: [
      'Procurement compares **cost per scan**, not list price. Always show the cost-per-scan view.',
      '',
      '- Expect a request for an 8–10% discount on multi-year service.',
      '- They buy informatics licences separately; do not bundle them into the imaging deal.',
      '- Payment terms: they asked for 60 days last year and accepted 45.',
    ].join('\n'),
    created_at: daysAgoIso(9),
    updated_at: daysAgoIso(2),
  },
  {
    id: 'note-hca-stakeholders',
    owner_id: CURRENT_USER,
    account_id: 'Acc_001',
    title: '',
    body: [
      'Key people for the cardiology expansion',
      '',
      '- Dr. Maria Lopez, head of cardiology: clinical champion, prefers short evidence summaries.',
      '- James Carter, VP supply chain: final say on contract terms.',
      '- The new CFO starts in January; budget sign-off may slip until then.',
    ].join('\n'),
    created_at: hoursAgoIso(30),
    updated_at: hoursAgoIso(3),
  },
];

export function findNote(id: string): StoredNote | undefined {
  return notes.find((n) => n.id === id);
}

/** The signed-in user's notes for one account. */
export function myNotesFor(accountId: string): StoredNote[] {
  return notes.filter((n) => n.owner_id === CURRENT_USER && n.account_id === accountId);
}

export function toApi(note: StoredNote): AccountNote {
  const { owner_id: _owner, ...rest } = note;
  return rest;
}
