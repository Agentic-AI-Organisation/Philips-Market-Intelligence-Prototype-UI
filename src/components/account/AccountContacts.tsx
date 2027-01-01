import { ExternalLink, Mail, Phone, Users } from 'lucide-react';
import { Linkedin } from '~/prototype/icons';
import { useCallback, useState, type ReactNode } from 'react';

import { accountServices } from '~/api/accountServices';
import {
  contactName,
  type Contact,
  type ContactsService,
} from '~/api/contacts';
import {
  SearchInput,
  SortHeader,
  SortSelect,
  ViewToggle,
  type ListView,
  type SortState,
} from '~/components/listControls/ListControls';
import { useDebouncedValue } from '~/components/listControls/useDebouncedValue';
import { getAvatarColorClass, getInitials } from '~/utils/avatar';

import { AccountSection, SampleDataBadge } from './AccountSection';
import { PAGE_SIZE_OPTIONS, PagedTable } from './PagedTable';
import { safeHttpUrl } from './accountFormat';
import { selectContacts, type ContactSortKey } from './contactsSelect';
import { useAccountList } from './useAccountList';

const DEFAULT_SORT: SortState<ContactSortKey> = { key: 'name', dir: 'asc' };

const SORT_OPTIONS: [SortState<ContactSortKey>, string][] = [
  [DEFAULT_SORT, 'Name A–Z'],
  [{ key: 'name', dir: 'desc' }, 'Name Z–A'],
];

const DASH = <span className="text-gray-400">—</span>;

/** Account page → Contacts (GET /accounts/{account_id}/contacts). */
export function AccountContacts({
  accountId,
  service = accountServices.contacts,
  sampleData = accountServices.usesSampleData,
}: {
  accountId: string;
  service?: ContactsService;
  /** Marks the list as local sample data. */
  sampleData?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [view, setView] = useState<ListView>('cards');
  const search = useDebouncedValue(query.trim());

  const load = useCallback(() => service.list(accountId), [service, accountId]);
  const select = useCallback(
    (rows: Contact[]) => selectContacts(rows, search, sort),
    [search, sort]
  );
  const list = useAccountList(load, select, PAGE_SIZE_OPTIONS[0], [
    'contacts',
    accountId,
  ]);

  const onSort = (key: ContactSortKey) =>
    setSort((s) => ({ key, dir: s.dir === 'asc' ? 'desc' : 'asc' }));

  return (
    <AccountSection
      headingId="account-contacts-heading"
      title="Contacts"
      hideHeader
      badge={sampleData && <SampleDataBadge />}
      toolbar={
        <>
          <SearchInput
            label="Search contacts"
            value={query}
            onChange={setQuery}
          />
          <SortSelect
            sort={sort}
            defaultSort={DEFAULT_SORT}
            onChange={setSort}
            options={SORT_OPTIONS}
          />
          <ViewToggle value={view} onChange={setView} />
        </>
      }
    >
      <PagedTable
        list={list}
        noun="contacts"
        view={view}
        filtered={Boolean(search)}
        onClearFilters={() => setQuery('')}
        emptyIcon={Users}
        emptyTitle="No contacts yet"
        emptyText="Contacts for this account will appear here."
        head={
          <tr>
            <SortHeader
              label="Name"
              sortKey="name"
              sort={sort}
              onSort={onSort}
              className="pl-4"
            />
            <th scope="col" className="px-3 py-2.5 font-medium">
              Job title
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Email
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Phone
            </th>
            <th scope="col" className="px-3 py-2.5 pr-4 font-medium">
              LinkedIn
            </th>
          </tr>
        }
        // The API has no contact id: position on the page keys the row.
        renderRow={(contact, index) => (
          <ContactRow key={list.rangeStart + index} contact={contact} />
        )}
        renderCard={(contact, index) => (
          <ContactCard key={list.rangeStart + index} contact={contact} />
        )}
      />
    </AccountSection>
  );
}

function ContactRow({ contact }: { contact: Contact }) {
  const name = contactName(contact);
  const linkedin = safeHttpUrl(contact.kol_linkedin_page);
  const email = contact.email?.trim();
  const phone = contact.phone?.trim();
  return (
    <tr className="transition-colors hover:bg-gray-50/70">
      <td className="max-w-[280px] py-3 pr-3 pl-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white ${getAvatarColorClass(name)}`}
          >
            {getInitials(name) ?? '?'}
          </span>
          <span className="truncate font-medium text-gray-900">
            {name || <span className="text-gray-400">Unnamed contact</span>}
          </span>
        </div>
      </td>
      <td className="max-w-[240px] truncate px-3 py-3 text-gray-700">
        {contact.job_title?.trim() || DASH}
      </td>
      <td className="max-w-[260px] px-3 py-3">
        {email ? (
          <a
            href={`mailto:${email}`}
            className="flex items-center gap-1.5 text-gray-600 hover:text-brand-700 hover:underline"
          >
            <Mail size={13} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{email}</span>
          </a>
        ) : (
          DASH
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {phone ? (
          <a
            href={`tel:${phone.replace(/\s+/g, '')}`}
            className="flex items-center gap-1.5 text-gray-600 hover:text-brand-700 hover:underline"
          >
            <Phone size={13} aria-hidden="true" className="shrink-0" />
            {phone}
          </a>
        ) : (
          DASH
        )}
      </td>
      <td className="px-3 py-3 pr-4 whitespace-nowrap">
        {linkedin ? <LinkedInLink url={linkedin} name={name} /> : DASH}
      </td>
    </tr>
  );
}

function ContactCard({ contact }: { contact: Contact }) {
  const name = contactName(contact);
  const title = contact.job_title?.trim();
  const linkedin = safeHttpUrl(contact.kol_linkedin_page);
  const email = contact.email?.trim();
  const phone = contact.phone?.trim();

  return (
    <li className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-xs transition-shadow hover:border-brand-200 hover:shadow-md">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white ${getAvatarColorClass(name)}`}
        >
          {getInitials(name) ?? '?'}
        </span>
        <div className="min-w-0 flex-1">
          <h3
            className="truncate text-sm font-semibold text-gray-900"
            title={name}
          >
            {name || <span className="text-gray-400">Unnamed contact</span>}
          </h3>
          <p
            className={`mt-0.5 line-clamp-2 text-sm ${title ? 'text-gray-500' : 'text-gray-400'}`}
          >
            {title || 'No job title'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex-1 space-y-1.5 text-sm">
        <ContactLine icon={Mail} label="Email">
          {email ? (
            <a
              href={`mailto:${email}`}
              className="truncate text-gray-700 hover:text-brand-700 hover:underline"
              title={email}
            >
              {email}
            </a>
          ) : null}
        </ContactLine>
        <ContactLine icon={Phone} label="Phone">
          {phone ? (
            <a
              href={`tel:${phone.replace(/\s+/g, '')}`}
              className="text-gray-700 hover:text-brand-700 hover:underline"
            >
              {phone}
            </a>
          ) : null}
        </ContactLine>
        <ContactLine icon={Linkedin} label="LinkedIn" empty="No LinkedIn">
          {linkedin ? <LinkedInLink url={linkedin} name={name} /> : null}
        </ContactLine>
      </div>
    </li>
  );
}

function ContactLine({
  icon: Icon,
  label,
  empty = `No ${label.toLowerCase()}`,
  children,
}: {
  icon: typeof Mail;
  label: string;
  /** Shown when there is no value. */
  empty?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gray-50 text-gray-500">
        <Icon size={14} aria-label={label} />
      </span>
      {children ?? <span className="text-gray-400">{empty}</span>}
    </div>
  );
}

/** kol_linkedin_page, already checked to be an http(s) URL. */
function LinkedInLink({ url, name }: { url: string; name: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${name || 'Contact'} on LinkedIn (opens in a new tab)`}
      title={url}
      className="inline-flex items-center gap-1 font-medium text-[#0A66C2] hover:underline"
    >
      View profile
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}
