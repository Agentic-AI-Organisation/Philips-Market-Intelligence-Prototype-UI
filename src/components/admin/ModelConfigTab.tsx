import { useEffect, useState } from 'react';

import { humanize } from '~/api/client';
import {
  EFFORTS,
  MODELS,
  schedulingApi,
  type Effort,
  type ModelName,
  type ResearchAreaModelConfig,
} from '~/api/scheduling';
import { LoadingIndicator } from '~/components/LoadingIndicator';
import { accessDeniedMessage, isAccessDenied } from '~/utils/adminRole';
import { formatRelative, formatUtc } from '~/utils/scheduleTime';

import { SearchableSelect } from './SearchableSelect';
import { toast } from './toast';

const modelItems = MODELS.map((m) => ({ value: m, label: m }));
const effortItems = EFFORTS.map((e) => ({
  value: e,
  label: e.charAt(0).toUpperCase() + e.slice(1),
}));

export function ModelConfigTab() {
  const [areas, setAreas] = useState<ResearchAreaModelConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    schedulingApi
      .listModelConfig()
      .then((list) => {
        if (cancelled) return;
        setAreas(list);
        setIsLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          isAccessDenied(err)
            ? accessDeniedMessage()
            : err instanceof Error
              ? err.message
              : 'Failed to load model config'
        );
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return (
    <section
      aria-labelledby="model-config-heading"
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-1 rounded-xl border border-gray-200 bg-white p-5">
        <h2
          id="model-config-heading"
          className="text-base font-semibold text-gray-900"
        >
          Model config
        </h2>
        <p className="text-xs text-gray-500">
          The model and reasoning effort each research area uses.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {error && areas.length === 0 ? (
          <p
            role="alert"
            className="px-6 py-12 text-center text-sm text-red-700"
          >
            Couldn&apos;t load model config. {error}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-700">
                  <th className="px-5 py-2.5">Research area</th>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="px-4 py-2.5">Effort</th>
                  <th className="px-4 py-2.5">Last updated</th>
                  <th className="px-4 py-2.5">
                    <span className="sr-only">Save</span>
                  </th>
                </tr>
              </thead>
              <tbody className="rise-in-stagger divide-y divide-gray-100">
                {isLoading
                  ? [
                      <tr key="loading">
                        <td colSpan={5} className="px-5 pt-4 pb-1">
                          <LoadingIndicator label="Loading model configuration…" />
                        </td>
                      </tr>,
                      ...Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i}>
                          {Array.from({ length: 5 }).map((__, j) => (
                            <td key={j} className="px-4 py-4 first:pl-5">
                              <div className="h-4 w-full max-w-32 animate-pulse rounded bg-gray-100" />
                            </td>
                          ))}
                        </tr>
                      )),
                    ]
                  : areas.map((row) => (
                      <ModelConfigRow
                        key={row.research_group_id}
                        row={row}
                        onSaved={() => setRefreshKey((k) => k + 1)}
                      />
                    ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function ModelConfigRow({
  row,
  onSaved,
}: {
  row: ResearchAreaModelConfig;
  onSaved: () => void;
}) {
  const [model, setModel] = useState<ModelName>(row.model);
  const [effort, setEffort] = useState<Effort>(row.effort);
  const [saving, setSaving] = useState(false);
  const label = humanize(row.name);
  const dirty = model !== row.model || effort !== row.effort;

  async function save() {
    // Always send both fields together — the backend accepts either or both,
    // but a complete body means no field is ever silently dropped.
    const payload = { model, effort };
    setSaving(true);
    try {
      await schedulingApi.updateModelConfig(row.research_group_id, payload);
      toast.success(`${label} updated`, {
        description: `${model} · ${effort} effort`,
      });
      onSaved();
    } catch (err) {
      if (isAccessDenied(err)) {
        toast.error("You don't have admin access", {
          description: accessDeniedMessage(),
        });
      } else {
        toast.error("Couldn't save model config", {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr className="hover:bg-gray-50">
      <td className="px-5 py-3">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-gray-800">{label}</span>
          <span className="text-xs text-gray-500">{row.research_group_id}</span>
        </span>
      </td>
      <td className="px-4 py-3">
        <SearchableSelect
          ariaLabel={`Model for ${label}`}
          value={model}
          onChange={(v) => {
            if (v) setModel(v as ModelName);
          }}
          options={modelItems}
          placeholder="Select model"
          searchPlaceholder="Search models…"
          emptyText="No models found."
          className="w-44"
        />
      </td>
      <td className="px-4 py-3">
        <SearchableSelect
          ariaLabel={`Effort for ${label}`}
          value={effort}
          onChange={(v) => {
            if (v) setEffort(v as Effort);
          }}
          options={effortItems}
          placeholder="Select effort"
          searchPlaceholder="Search efforts…"
          emptyText="No efforts found."
          className="w-32"
        />
      </td>
      <td className="px-4 py-3">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm text-gray-800">
            {formatRelative(row.updated_at)}
          </span>
          <span className="text-xs text-gray-500">
            {formatUtc(row.updated_at)}
          </span>
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <span className="flex items-center justify-end gap-2">
          {dirty && !saving && (
            <button
              type="button"
              onClick={() => {
                setModel(row.model);
                setEffort(row.effort);
              }}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={save}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </span>
      </td>
    </tr>
  );
}
