import { contactName, type Contact } from '~/api/contacts';
import type { SortState } from '~/components/listControls/ListControls';

import { byText, compareNullable, textMatches } from './accountFormat';

// Search / filter / sort for the Contacts tab — GET /accounts/{id}/contacts
// returns the whole list, so this runs in the browser.

export type ContactSortKey = 'name';

/** Search (name, job title, email, phone) → sort. */
export function selectContacts(
  rows: readonly Contact[],
  query: string,
  sort: SortState<ContactSortKey>
): Contact[] {
  return rows
    .filter((c) =>
      textMatches(query, contactName(c), c.job_title, c.email, c.phone)
    )
    .sort((a, b) =>
      compareNullable(
        contactName(a) || null,
        contactName(b) || null,
        sort.dir,
        byText
      )
    );
}
