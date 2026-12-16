import { request } from './client';

// Account page → Contacts: GET /accounts/{account_id}/contacts
// (research-api). Returns the account's whole list, no paging:
//   { "contacts": [ { name, firstname, lastname, email, phone, job_title,
//                     kol_linkedin_page, last_modified_date } ] }

export interface Contact {
  name: string | null;
  firstname: string | null;
  lastname: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  /** LinkedIn profile URL. */
  kol_linkedin_page: string | null;
  /** ISO datetime. */
  last_modified_date: string | null;
}

export interface ContactsResponse {
  contacts: Contact[];
}

export interface ContactsService {
  /** Every contact of one account. */
  list(accountId: string): Promise<Contact[]>;
}

/** Display name: `name`, else first + last name. */
export function contactName(c: Contact): string {
  return (
    c.name?.trim() ||
    [c.firstname, c.lastname].filter((p) => p?.trim()).join(' ') ||
    ''
  );
}

/** Never crash the list on an unexpected payload: contacts always an array. */
export function toContacts(raw: unknown): Contact[] {
  const list = (raw as Partial<ContactsResponse> | null)?.contacts;
  return Array.isArray(list) ? list : [];
}

export const contactsApi: ContactsService = {
  list: async (accountId) =>
    toContacts(
      await request<unknown>(
        'get',
        `/accounts/${encodeURIComponent(accountId)}/contacts`
      )
    ),
};
