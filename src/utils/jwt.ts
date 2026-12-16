/**
 * Decode the `roles` claim from a JWT payload. UI-side convenience check
 * only — signature validation stays on the backend.
 */
export function decodeJwtRoles(token: string): string[] {
  try {
    const segment = token.split('.')[1];
    if (!segment) return [];
    let base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) base64 += '=';
    const parsed: unknown = JSON.parse(atob(base64));
    if (typeof parsed !== 'object' || parsed === null) return [];
    const roles = (parsed as { roles?: unknown }).roles;
    if (!Array.isArray(roles)) return [];
    return roles.filter((r): r is string => typeof r === 'string');
  } catch {
    return [];
  }
}
