import { useEffect, useMemo, useState } from 'react';

import { promptsApi, type SystemPrompt } from '~/api/prompts';
import { isAccessDenied } from '~/utils/adminRole';

interface SystemLibraryTabProps {
  search: string;
  onUse: (text: string) => void;
}

const RENDER_CAP = 15;

/** Read-only admin repository. Click a card to load it into chat. */
export function SystemLibraryTab({ search, onUse }: SystemLibraryTabProps) {
  const [prompts, setPrompts] = useState<SystemPrompt[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    promptsApi
      .listSystemPrompts()
      .then((list) => {
        if (cancelled) return;
        setPrompts(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          isAccessDenied(err)
            ? 'System prompts need an admin role. Ask your administrator for access.'
            : err instanceof Error
              ? err.message
              : 'Failed to load system prompts'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return prompts ?? [];
    return (prompts ?? []).filter((p) =>
      [p.name, p.prompt_text].some((t) => t.toLowerCase().includes(q))
    );
  }, [prompts, search]);
  const rendered = useMemo(() => filtered.slice(0, RENDER_CAP), [filtered]);

  if (loading && !prompts) {
    return (
      <div className="mb-5 flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-gray-200 bg-white p-4"
          >
            <div className="h-4 w-48 animate-pulse rounded bg-gray-100" />
            <div className="mt-2 h-4 w-full animate-pulse rounded bg-gray-100" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p
        role="alert"
        className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700"
      >
        {error}
      </p>
    );
  }

  if (filtered.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-gray-500">
        {search
          ? 'No system prompts match your search.'
          : 'No system prompts yet.'}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-5">
      <ul className="flex flex-col gap-3">
        {rendered.map((row) => (
          <li
            key={row.id}
            className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/50 hover:shadow-xs"
          >
            <div
              role="button"
              tabIndex={0}
              aria-label={`Load prompt ${row.name} into chat`}
              title="Click to load into chat"
              onClick={() => onUse(row.prompt_text)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onUse(row.prompt_text);
                }
              }}
              className="cursor-pointer rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <p className="truncate text-sm font-medium text-gray-900">
                {row.name}
              </p>
              <p className="mt-1 line-clamp-3 text-xs leading-snug text-gray-600">
                {row.prompt_text}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {filtered.length > RENDER_CAP && (
        <p className="text-center text-xs text-gray-400">
          Showing first {RENDER_CAP} of {filtered.length.toLocaleString()} —
          refine search
        </p>
      )}
    </div>
  );
}
