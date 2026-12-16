import { useEffect, useState } from 'react';

import {
  DEFAULT_UPLOAD_RULES,
  documentsApi,
  type UploadRules,
} from '~/api/documents';

let cached: Promise<UploadRules> | null = null;

/**
 * GET /documents/upload-rules, loaded once when the upload panel first opens
 * and shared afterwards. If it can't be loaded (e.g. a research-api without
 * the endpoint), the documented defaults are used and the next open tries
 * again. The server checks every upload either way.
 */
export function loadUploadRules(): Promise<UploadRules> {
  cached ??= documentsApi
    .getUploadRules()
    .then((rules) => ({ ...DEFAULT_UPLOAD_RULES, ...rules }))
    .catch(() => {
      cached = null;
      return DEFAULT_UPLOAD_RULES;
    });
  return cached;
}

/** Forgets the loaded rules (tests). */
export function resetUploadRules() {
  cached = null;
}

/** The upload rules; null while they load. */
export function useUploadRules(): UploadRules | null {
  const [rules, setRules] = useState<UploadRules | null>(null);
  useEffect(() => {
    let active = true;
    void loadUploadRules().then((r) => {
      if (active) setRules(r);
    });
    return () => {
      active = false;
    };
  }, []);
  return rules;
}
