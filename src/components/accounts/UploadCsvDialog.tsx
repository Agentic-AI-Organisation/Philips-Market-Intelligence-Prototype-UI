import { FileSpreadsheet, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  customAccountsApi,
  type CustomAccountBulkResult,
  type CustomAccountBulkRow,
} from '~/api/customAccounts';
import { toast } from '~/components/admin/toast';
import { signalGenerationTracker } from '~/components/columns/signalGenerationTracker';
import { parseCsvWithHeader } from '~/utils/csv';

const EXIT_MS = 150;
const MAX_ROWS = 500;

interface PreviewRow {
  name: string;
  city: string;
  country: string;
  website: string;
  market: string;
  logo_url: string;
  checked: boolean;
}

/**
 * "Upload CSV" flow for the Accounts page's Add-accounts menu: parse a CSV
 * client-side, preview it as a checkbox table (same rules as
 * CustomAccountsDialog's single-add form — name required, everything else
 * optional), then bulk-submit the checked rows to
 * POST /additional-accounts/bulk and show each row's own outcome.
 */
export function UploadCsvDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<CustomAccountBulkResult[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setRows([]);
      setParseError(null);
      setFileName(null);
      setResults(null);
    }
  }, [open]);

  function handleFile(file: File | null | undefined) {
    if (!file) return;
    setFileName(file.name);
    setParseError(null);
    setResults(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { rows: parsed } = parseCsvWithHeader(String(reader.result ?? ''));
        if (parsed.length === 0) {
          setParseError('This file has no data rows.');
          setRows([]);
          return;
        }
        if (parsed.every((r) => !r.name)) {
          setParseError('No row has a "name" column — check the file has a header row.');
          setRows([]);
          return;
        }
        const limited = parsed.slice(0, MAX_ROWS);
        setRows(
          limited.map((r) => ({
            name: r.name ?? '',
            city: r.city ?? '',
            country: r.country ?? '',
            website: r.website ?? '',
            market: r.market ?? '',
            logo_url: r.logo_url ?? '',
            checked: Boolean(r.name),
          }))
        );
        if (parsed.length > MAX_ROWS) {
          toast.error(`Only the first ${MAX_ROWS} rows are shown — split larger files.`);
        }
      } catch {
        setParseError("Couldn't read this file as CSV.");
        setRows([]);
      }
    };
    reader.onerror = () => setParseError("Couldn't read this file.");
    reader.readAsText(file);
  }

  function toggle(index: number) {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, checked: !r.checked } : r))
    );
  }

  const checkedCount = rows.filter((r) => r.checked).length;
  const allChecked = rows.length > 0 && rows.every((r) => r.checked);
  function toggleAll() {
    setRows((prev) => prev.map((r) => ({ ...r, checked: !allChecked })));
  }

  async function submit() {
    setSubmitting(true);
    try {
      const payload: CustomAccountBulkRow[] = rows
        .filter((r) => r.checked && r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          city: r.city.trim() || null,
          country: r.country.trim() || null,
          website: r.website.trim() || null,
          market: r.market.trim() || null,
          logo_url: r.logo_url.trim() || null,
        }));
      const response = await customAccountsApi.bulkCreate(payload);
      setResults(response.results);
      const created = response.results.filter((r) => r.status === 'created').length;
      const failed = response.results.length - created;
      if (created > 0) onAdded();
      signalGenerationTracker.trackGroup(
        response.job_ids,
        created === 1 ? '1 new account' : `${created} new accounts`
      );
      if (failed === 0) {
        toast.success(created === 1 ? 'Added 1 account' : `Added ${created} accounts`);
      } else {
        toast.error(`Added ${created}, ${failed} failed — see details below.`);
      }
    } catch (err) {
      toast.error("Couldn't upload these accounts", {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  // Dialog chrome — same portal/animation convention as the other two
  // Add-accounts flows.
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) {
    leavingRef.current = false;
    setLeaving(false);
  }
  wasOpenRef.current = open;
  const timeoutRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    },
    []
  );

  if (!open || typeof document === 'undefined') return null;

  const resultByIndex = new Map((results ?? []).map((r) => [r.row_index, r]));

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload CSV"
    >
      <div
        className={`absolute inset-0 bg-gray-900/40 ${leaving ? 'overlay-exit' : 'overlay-enter'}`}
        onClick={requestClose}
        aria-hidden="true"
      />
      <div
        className={`relative flex h-[min(700px,80vh)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl ${
          leaving ? 'dialog-exit' : 'dialog-enter'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="text-base font-semibold text-gray-900">Upload CSV</h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-400 outline-hidden hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {rows.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-gray-600">
                Columns:{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">name</code> (required),{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">city</code>,{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">country</code>,{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">website</code>,{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">market</code>,{' '}
                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">logo_url</code>.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFile(e.dataTransfer.files[0]);
                }}
                className={`flex flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center text-sm outline-hidden ${
                  dragging ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:bg-gray-50'
                }`}
              >
                <FileSpreadsheet size={28} className="text-gray-400" aria-hidden="true" />
                <span className="font-medium text-gray-700">Click or drop a CSV file</span>
                {fileName && <span className="text-gray-500">{fileName}</span>}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              {parseError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {parseError}
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-500">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={toggleAll}
                      disabled={results !== null}
                      aria-label="Select all rows"
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Logo</th>
                  <th className="px-3 py-2.5 font-semibold">Name</th>
                  <th className="px-3 py-2.5 font-semibold">Location</th>
                  <th className="px-3 py-2.5 font-semibold">Website</th>
                  <th className="px-3 py-2.5 font-semibold">Market</th>
                  {results && <th className="px-3 py-2.5 font-semibold">Result</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((row, index) => {
                  const result = resultByIndex.get(index);
                  return (
                    <tr key={index} className={row.checked ? '' : 'opacity-50'}>
                      <td className="px-3 py-2.5 align-middle">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={() => toggle(index)}
                          disabled={!row.name.trim() || submitting || results !== null}
                          aria-label={`Select ${row.name || `row ${index + 1}`}`}
                          className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                        />
                      </td>
                      <td className="px-3 py-2.5 align-middle">
                        {row.logo_url ? (
                          <img
                            src={row.logo_url}
                            alt=""
                            className="h-6 w-6 rounded object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.visibility = 'hidden';
                            }}
                          />
                        ) : (
                          <span className="block h-6 w-6 rounded bg-gray-100" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-middle font-medium text-gray-900">
                        {row.name || <span className="text-red-600">Missing name</span>}
                      </td>
                      <td className="px-3 py-2.5 align-middle whitespace-nowrap text-gray-500">
                        {[row.city, row.country].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="max-w-[160px] truncate px-3 py-2.5 align-middle text-gray-500">
                        {row.website || '—'}
                      </td>
                      <td className="px-3 py-2.5 align-middle text-gray-500">{row.market || '—'}</td>
                      {results && (
                        <td className="px-3 py-2.5 align-middle">
                          {result?.status === 'created' ? (
                            <span className="text-xs font-medium text-emerald-700">Added</span>
                          ) : result?.status === 'failed' ? (
                            <span
                              className="text-xs font-medium text-red-700"
                              title={result.error ?? undefined}
                            >
                              Failed
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">Skipped</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-gray-100 px-5 py-4">
          <div className="text-sm text-gray-500">
            {rows.length > 0 && !results && `${checkedCount} of ${rows.length} selected`}
          </div>
          <div className="flex gap-2">
            {rows.length > 0 && !results && (
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setFileName(null);
                }}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Choose a different file
              </button>
            )}
            <button
              type="button"
              onClick={requestClose}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              {results ? 'Close' : 'Cancel'}
            </button>
            {rows.length > 0 && !results && (
              <button
                type="button"
                disabled={submitting || checkedCount === 0}
                onClick={() => void submit()}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {submitting ? 'Adding…' : `Add ${checkedCount} account${checkedCount === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
