// In-memory cache for the page session so logos are only fetched once per account
export const logoUrlCache = new Map<string, string>();
export const failedLogos = new Set<string>();
export const pendingFetches = new Map<string, Promise<string | null>>();

export function clearLogoCache(): void {
  logoUrlCache.clear();
  failedLogos.clear();
  pendingFetches.clear();
}

