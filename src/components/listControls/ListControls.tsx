import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  LayoutGrid,
  List,
  Search,
} from 'lucide-react';

// Toolbar and table-header controls shared by the account tabs (Documents,
// Insights, Opportunities, Contacts) so their lists look and behave alike.

export function SearchInput({
  value,
  onChange,
  label,
  placeholder = label,
  className = 'w-52',
}: {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Search documents". */
  label: string;
  placeholder?: string;
  /** Width classes for the input. */
  className?: string;
}) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <Search
        size={15}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-gray-400"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${className} rounded-lg border border-gray-200 py-1.5 pr-3 pl-8 text-sm focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15`}
      />
    </label>
  );
}

/**
 * Native select styled as a filter chip. Highlighted while a value other
 * than `neutralValue` ("all" by default) is chosen.
 */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  neutralValue = 'all',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** [value, text] pairs. */
  options: readonly (readonly [string, string])[];
  neutralValue?: string;
}) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`cursor-pointer appearance-none rounded-lg border py-1.5 pr-8 pl-3 text-sm focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/15 ${
          value === neutralValue
            ? 'border-gray-200 bg-white text-gray-700'
            : 'border-brand-300 bg-brand-50 text-brand-800'
        }`}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400"
      />
    </label>
  );
}

export interface SortState<K extends string> {
  key: K;
  dir: 'asc' | 'desc';
}

/** Clickable column header that shows and toggles the sort direction. */
export function SortHeader<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className = '',
}: {
  label: string;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Arrow = sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      className={`group px-3 py-2.5 font-medium ${className}`}
      aria-sort={
        active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
      }
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-gray-900 ${active ? 'text-gray-900' : ''}`}
      >
        {label}
        <Arrow
          size={12}
          aria-hidden="true"
          className={
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
          }
        />
      </button>
    </th>
  );
}

export type ListView = 'cards' | 'table';

/** Cards / Table switch for a list. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: ListView;
  onChange: (view: ListView) => void;
}) {
  const options: [ListView, string, typeof LayoutGrid][] = [
    ['cards', 'Card view', LayoutGrid],
    ['table', 'Table view', List],
  ];
  return (
    <div
      role="group"
      aria-label="Layout"
      className="flex gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5"
    >
      {options.map(([view, label, Icon]) => (
        <button
          key={view}
          type="button"
          aria-pressed={value === view}
          aria-label={label}
          title={label}
          onClick={() => onChange(view)}
          className={`rounded-md p-1.5 outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 ${
            value === view
              ? 'bg-brand-50 text-brand-700'
              : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
          }`}
        >
          <Icon size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/**
 * Sort dropdown (cards have no column headers to click). Option values are
 * "key:dir", e.g. "name:asc"; stays neutral while `defaultSort` is chosen.
 */
export function SortSelect<K extends string>({
  sort,
  defaultSort,
  onChange,
  options,
}: {
  sort: SortState<K>;
  defaultSort: SortState<K>;
  onChange: (sort: SortState<K>) => void;
  options: readonly (readonly [SortState<K>, string])[];
}) {
  const encode = (s: SortState<K>) => `${s.key}:${s.dir}`;
  const current = encode(sort);
  // Keep the select valid when the table header picks an unlisted order.
  const listed = options.some(([s]) => encode(s) === current);
  return (
    <FilterSelect
      label="Sort"
      value={listed ? current : ''}
      neutralValue={encode(defaultSort)}
      onChange={(value) => {
        const match = options.find(([s]) => encode(s) === value);
        if (match) onChange(match[0]);
      }}
      options={[
        ...(listed ? [] : [['', 'Custom order'] as const]),
        ...options.map(([s, label]) => [encode(s), label] as const),
      ]}
    />
  );
}
