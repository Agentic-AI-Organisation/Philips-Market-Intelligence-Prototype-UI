import { Globe, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ApiError } from '~/api/client';
import {
  BARE_DOMAIN_RE,
  MAX_ACTIVE_SOURCE_DOMAINS,
  SOURCE_DOMAIN_ERRORS,
  normaliseDomain,
  sourceDomainsApi,
  type SourceDomain,
} from '~/api/sourceDomains';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import { AccessDeniedPanel } from '~/views/Settings';
import {
  SCHEDULING_ADMIN_ROLE,
  accessDeniedMessage,
  isAccessDenied,
  useIsSchedulingAdmin,
} from '~/utils/adminRole';
import { useCachedQuery } from '~/utils/useCachedQuery';

import { ConfirmDialog } from './ConfirmDialog';
import { SearchableSelect } from './SearchableSelect';
import { Sheet } from './Sheet';
import { areaLabel } from './areaLabel';
import { toast } from './toast';
import { useSchedulingLookups } from './useLookups';

const ALL_AREAS = '';
const NO_DOMAINS: SourceDomain[] = [];

const sourceDomainsQueryKey = (accountId: string) =>
  ['sourceDomains', accountId] as const;

const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong.';

const isGone = (err: unknown) =>
  err instanceof ApiError &&
  err.status === 404 &&
  err.code === SOURCE_DOMAIN_ERRORS.NOT_FOUND;

const limitMessage = `Only ${MAX_ACTIVE_SOURCE_DOMAINS} domains can be active for one account and research area. Switch one off first.`;

type FormState =
  { mode: 'create'; areaId: string } | { mode: 'edit'; domain: SourceDomain };

/**
 * Settings → Research configurations → Source domains (acc_int.admin).
 * Per account and research area, the websites the research agent searches
 * first, on top of its open-web search; at most 20 active per area. Read
 * fresh by every research run, so changes apply from the next run.
 */
export function SourceDomainsTab() {
  const isAdmin = useIsSchedulingAdmin();
  const { accounts, areas, areasById } = useSchedulingLookups();
  const [accountId, setAccountId] = useState('');
  const [areaFilter, setAreaFilter] = useState(ALL_AREAS);
  const [form, setForm] = useState<FormState | null>(null);
  const [deleting, setDeleting] = useState<SourceDomain | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [togglingIds, setTogglingIds] = useState<ReadonlySet<number>>(
    new Set()
  );

  const list = useCachedQuery({
    queryKey: sourceDomainsQueryKey(accountId),
    queryFn: () => sourceDomainsApi.list(accountId),
    enabled: !!accountId && isAdmin !== false,
    // Edited by other admins too; always re-read when an account opens.
    staleTime: 0,
    errorMessage: (err) =>
      isAccessDenied(err) ? accessDeniedMessage() : errorText(err),
  });
  const domains = list.data ?? NO_DOMAINS;

  const accountOptions = useMemo(
    () =>
      accounts.map((a) => ({
        value: a.account_id,
        label: a.hospital_name,
        // Still searchable by account ID, just not shown in the list.
        keywords: [a.account_id],
      })),
    [accounts]
  );
  const areaOptions = useMemo(
    () => [
      { value: ALL_AREAS, label: 'All research areas' },
      ...areas.map((g) => ({
        value: g.research_group_id,
        label: areaLabel(g.name, g.research_group_id),
      })),
    ],
    [areas]
  );

  const domainsByArea = useMemo(() => {
    const map = new Map<string, SourceDomain[]>();
    for (const d of domains) {
      const rows = map.get(d.research_group_id) ?? [];
      rows.push(d);
      map.set(d.research_group_id, rows);
    }
    return map;
  }, [domains]);
  const activeCount = (areaId: string) =>
    (domainsByArea.get(areaId) ?? []).filter((d) => d.active).length;

  // One card per research area — every known area, plus any area id a
  // domain uses that the lookups don't know (never hide a row).
  const cardAreaIds = useMemo(() => {
    const ids = areas.map((g) => g.research_group_id);
    for (const id of domainsByArea.keys()) if (!ids.includes(id)) ids.push(id);
    return areaFilter ? ids.filter((id) => id === areaFilter) : ids;
  }, [areas, domainsByArea, areaFilter]);

  const areaName = (id: string) => areaLabel(areasById.get(id)?.name, id);

  async function toggleActive(domain: SourceDomain, active: boolean) {
    if (
      active &&
      activeCount(domain.research_group_id) >= MAX_ACTIVE_SOURCE_DOMAINS
    ) {
      toast.warning('Active domain limit reached', {
        description: limitMessage,
      });
      return;
    }
    // Flip it on screen at once (and its area's count); the save runs in
    // the background and is undone if it fails — no waiting on a reload.
    const setActiveOnScreen = (value: boolean) =>
      list.setData((prev) =>
        prev?.map((d) => (d.id === domain.id ? { ...d, active: value } : d))
      );
    setActiveOnScreen(active);
    setTogglingIds((prev) => new Set(prev).add(domain.id));
    try {
      const saved = await sourceDomainsApi.update(domain.id, { active });
      if (saved && typeof saved === 'object' && saved.id === domain.id) {
        list.setData((prev) =>
          prev?.map((d) => (d.id === domain.id ? saved : d))
        );
      }
      toast.success(
        active
          ? `${domain.domain} is on — used from the next research run`
          : `${domain.domain} is off — not used by research`
      );
    } catch (err) {
      // Put it back as it was, then re-read what the server really has.
      setActiveOnScreen(domain.active);
      if (isGone(err)) toast.error('This domain no longer exists');
      else
        toast.error(`Couldn't update ${domain.domain}`, {
          description: errorText(err),
        });
      list.reload();
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(domain.id);
        return next;
      });
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await sourceDomainsApi.remove(deleting.id);
      toast.success(`Removed ${deleting.domain}`);
      setDeleting(null);
    } catch (err) {
      if (isGone(err)) {
        toast.error('This domain no longer exists');
        setDeleting(null);
      } else {
        toast.error(`Couldn't remove ${deleting.domain}`, {
          description: errorText(err),
        });
      }
    } finally {
      setDeleteBusy(false);
      list.reload();
    }
  }

  if (isAdmin === false) {
    return <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />;
  }

  return (
    <section
      aria-labelledby="source-domains-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
        <h2
          id="source-domains-heading"
          className="text-base font-semibold text-gray-900"
        >
          Source domains
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-64 flex-1 flex-col gap-1.5">
            <span className="text-xs font-medium text-gray-700">Account</span>
            <SearchableSelect
              value={accountId}
              onChange={setAccountId}
              options={accountOptions}
              ariaLabel="Account"
              placeholder="Choose an account"
              searchPlaceholder="Search by name or account ID…"
              emptyText="No account found."
            />
          </div>
          <div className="flex min-w-56 flex-col gap-1.5">
            <span className="text-xs font-medium text-gray-700">
              Research area
            </span>
            <SearchableSelect
              value={areaFilter}
              onChange={setAreaFilter}
              options={areaOptions}
              ariaLabel="Research area filter"
              placeholder="All research areas"
              searchPlaceholder="Search research areas…"
              emptyText="No research area found."
              disabled={!accountId}
            />
          </div>
          <button
            type="button"
            disabled={!accountId}
            onClick={() =>
              setForm({
                mode: 'create',
                areaId: areaFilter || areas[0]?.research_group_id || '',
              })
            }
            className="flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-xs outline-hidden hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={16} aria-hidden="true" />
            Add domain
          </button>
        </div>
      </div>

      {!accountId ? (
        <EmptyPanel text="Choose an account to see its source domains." />
      ) : list.loading ? (
        <div className="rounded-xl border border-gray-200 bg-white px-5 py-6">
          <LoadingIndicator label="Loading source domains…" />
        </div>
      ) : list.error && domains.length === 0 ? (
        <p
          role="alert"
          className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center text-sm text-red-700"
        >
          Couldn&apos;t load source domains. {list.error}
        </p>
      ) : cardAreaIds.length === 0 ? (
        <EmptyPanel text="No research areas found." />
      ) : (
        <div className="rise-in-stagger flex flex-col gap-4">
          {cardAreaIds.map((areaId) => (
            <AreaCard
              key={areaId}
              name={areaName(areaId)}
              domains={domainsByArea.get(areaId) ?? []}
              activeCount={activeCount(areaId)}
              togglingIds={togglingIds}
              onAdd={() => setForm({ mode: 'create', areaId })}
              onToggle={(d, active) => void toggleActive(d, active)}
              onEdit={(d) => setForm({ mode: 'edit', domain: d })}
              onDelete={setDeleting}
            />
          ))}
        </div>
      )}

      <DomainForm
        state={form}
        accountId={accountId}
        areaOptions={areaOptions.filter((o) => o.value !== ALL_AREAS)}
        areaName={areaName}
        activeCount={activeCount}
        onClose={() => setForm(null)}
        onSaved={() => {
          setForm(null);
          list.reload();
        }}
        onGone={() => {
          toast.error('This domain no longer exists');
          setForm(null);
          list.reload();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`Remove ${deleting?.domain ?? ''}?`}
        confirmLabel="Remove"
        busy={deleteBusy}
        busyLabel="Removing…"
        onCancel={() => {
          if (!deleteBusy) setDeleting(null);
        }}
        onConfirm={() => void confirmDelete()}
      >
        <p>
          This permanently removes it from{' '}
          {deleting ? areaName(deleting.research_group_id) : 'this area'}. To
          keep it for later, switch it off instead.
        </p>
      </ConfirmDialog>
    </section>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-gray-200 bg-white px-6 py-14 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-500">
        <Globe size={20} aria-hidden="true" />
      </span>
      <p className="text-sm text-gray-500">{text}</p>
    </div>
  );
}

function AreaCard({
  name,
  domains,
  activeCount,
  togglingIds,
  onAdd,
  onToggle,
  onEdit,
  onDelete,
}: {
  name: string;
  domains: SourceDomain[];
  activeCount: number;
  togglingIds: ReadonlySet<number>;
  onAdd: () => void;
  onToggle: (domain: SourceDomain, active: boolean) => void;
  onEdit: (domain: SourceDomain) => void;
  onDelete: (domain: SourceDomain) => void;
}) {
  const full = activeCount >= MAX_ACTIVE_SOURCE_DOMAINS;
  return (
    <section
      aria-label={name}
      className="overflow-hidden rounded-xl border border-gray-200 bg-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-gray-900">
            {name}
          </h3>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
              full ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'
            }`}
            title={
              full
                ? 'Limit reached — switch one off to activate another'
                : undefined
            }
          >
            {activeCount}/{MAX_ACTIVE_SOURCE_DOMAINS} active
          </span>
        </div>
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add domain to ${name}`}
          className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-sm font-medium text-brand-700 outline-hidden hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <Plus size={14} aria-hidden="true" />
          Add
        </button>
      </header>
      {domains.length === 0 ? (
        <p className="px-5 py-4 text-sm text-gray-500">
          No domains yet. Research for this area uses an open-web search only.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {domains.map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-4 px-5 py-2.5 hover:bg-gray-50"
            >
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-medium ${
                    d.active ? 'text-gray-900' : 'text-gray-400'
                  }`}
                  title={d.domain}
                >
                  {d.domain}
                  {!d.active && (
                    <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-500">
                      Off
                    </span>
                  )}
                </p>
                {d.notes && (
                  <p className="truncate text-xs text-gray-500" title={d.notes}>
                    {d.notes}
                  </p>
                )}
              </div>
              <ActiveSwitch
                checked={d.active}
                disabled={togglingIds.has(d.id)}
                label={`${d.domain} active`}
                onChange={(active) => onToggle(d, active)}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onEdit(d)}
                  aria-label={`Edit ${d.domain}`}
                  title="Edit notes"
                  className="rounded-md p-1.5 text-gray-500 outline-hidden hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(d)}
                  aria-label={`Remove ${d.domain}`}
                  title="Remove"
                  className="rounded-md p-1.5 text-gray-500 outline-hidden hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ActiveSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Used by research — click to switch off' : 'Off'}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // Disabled only while its save runs (no double clicks); it already
      // shows the new position, so it isn't faded.
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-progress ${
        checked ? 'bg-brand-600' : 'bg-gray-200'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function DomainForm({
  state,
  accountId,
  areaOptions,
  areaName,
  activeCount,
  onClose,
  onSaved,
  onGone,
}: {
  state: FormState | null;
  accountId: string;
  areaOptions: { value: string; label: string }[];
  areaName: (id: string) => string;
  activeCount: (areaId: string) => number;
  onClose: () => void;
  onSaved: () => void;
  onGone: () => void;
}) {
  const editing = state?.mode === 'edit' ? state.domain : null;
  return (
    <Sheet
      open={state !== null}
      onClose={onClose}
      title={editing ? `Edit ${editing.domain}` : 'Add source domain'}
      description={
        editing
          ? 'Only the notes can change. To use a different domain, remove this one and add the new one.'
          : 'A website the research agent searches first for this account and research area.'
      }
    >
      {state && (
        <DomainFormBody
          // A fresh form for each open.
          key={editing ? `edit-${editing.id}` : `new-${state.mode}`}
          state={state}
          accountId={accountId}
          areaOptions={areaOptions}
          areaName={areaName}
          activeCount={activeCount}
          onCancel={onClose}
          onSaved={onSaved}
          onGone={onGone}
        />
      )}
    </Sheet>
  );
}

function DomainFormBody({
  state,
  accountId,
  areaOptions,
  areaName,
  activeCount,
  onCancel,
  onSaved,
  onGone,
}: {
  state: FormState;
  accountId: string;
  areaOptions: { value: string; label: string }[];
  areaName: (id: string) => string;
  activeCount: (areaId: string) => number;
  onCancel: () => void;
  onSaved: () => void;
  onGone: () => void;
}) {
  const editing = state.mode === 'edit' ? state.domain : null;
  const [areaId, setAreaId] = useState(
    state.mode === 'create' ? state.areaId : state.domain.research_group_id
  );
  const [domain, setDomain] = useState('');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [active, setActive] = useState(true);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normalised = normaliseDomain(domain);
  const domainError = editing
    ? null
    : !normalised
      ? 'Enter a domain.'
      : !BARE_DOMAIN_RE.test(normalised)
        ? 'Enter a bare domain like hmenews.com — no https://, path, port or spaces.'
        : null;
  const areaError = !editing && !areaId ? 'Choose a research area.' : null;
  const overLimit =
    !editing && active && !!areaId
      ? activeCount(areaId) >= MAX_ACTIVE_SOURCE_DOMAINS
      : false;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    setServerError(null);
    if (domainError || areaError || overLimit) return;
    const trimmedNotes = notes.trim();
    setSubmitting(true);
    try {
      if (editing) {
        const nextNotes = trimmedNotes || null;
        if (nextNotes !== (editing.notes ?? null)) {
          await sourceDomainsApi.update(editing.id, { notes: nextNotes });
        }
        toast.success(`Saved ${editing.domain}`);
      } else {
        const created = await sourceDomainsApi.create({
          account_id: accountId,
          research_group_id: areaId,
          domain: normalised,
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
          active,
        });
        toast.success(`Added ${created.domain}`, {
          description: `${areaName(areaId)} — ${
            created.active ? 'used from the next research run' : 'off for now'
          }.`,
        });
      }
      onSaved();
    } catch (err) {
      if (isGone(err)) {
        onGone();
        return;
      }
      if (isAccessDenied(err)) setServerError(accessDeniedMessage());
      else setServerError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = (invalid: boolean) =>
    `w-full rounded-lg border bg-surface px-3 py-2 text-sm text-gray-900 outline-hidden placeholder:text-gray-400 focus:ring-2 ${
      invalid
        ? 'border-red-400 focus:ring-red-200'
        : 'border-gray-300 focus:border-brand-500 focus:ring-brand-100'
    }`;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700">Research area</span>
        {editing ? (
          <p className="text-sm text-gray-900">{areaName(areaId)}</p>
        ) : (
          <>
            <SearchableSelect
              value={areaId}
              onChange={setAreaId}
              options={areaOptions}
              ariaLabel="Research area"
              placeholder="Choose a research area"
              searchPlaceholder="Search research areas…"
              emptyText="No research area found."
              invalid={showErrors && !!areaError}
            />
            {showErrors && areaError && (
              <p className="text-xs text-red-700">{areaError}</p>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="source-domain-domain"
          className="text-sm font-medium text-gray-700"
        >
          Domain
        </label>
        {editing ? (
          <p className="text-sm text-gray-900">{editing.domain}</p>
        ) : (
          <>
            <input
              id="source-domain-domain"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="e.g. hmenews.com"
              aria-invalid={showErrors && !!domainError}
              aria-describedby="source-domain-domain-help"
              className={inputClass(showErrors && !!domainError)}
            />
            <p
              id="source-domain-domain-help"
              className={`text-xs ${
                showErrors && domainError ? 'text-red-700' : 'text-gray-500'
              }`}
            >
              {showErrors && domainError
                ? domainError
                : 'Just the domain, e.g. sec.gov — no https:// or path.'}
            </p>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="source-domain-notes"
          className="text-sm font-medium text-gray-700"
        >
          Notes <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <textarea
          id="source-domain-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. HME trade press"
          className={inputClass(false)}
        />
      </div>

      {!editing && (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
          />
          Active (used in the next research run)
        </label>
      )}

      {showErrors && overLimit && (
        <p
          role="alert"
          className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          {limitMessage} Or untick Active to add it switched off.
        </p>
      )}
      {serverError && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Saving…' : editing ? 'Save' : 'Add domain'}
        </button>
      </div>
    </form>
  );
}
