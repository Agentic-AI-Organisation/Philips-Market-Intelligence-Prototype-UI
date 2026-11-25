import { ApiError } from '~/api/client';
import { useRole } from '~/prototype/roles';

export const SCHEDULING_ADMIN_ROLE = 'acc_int.admin';

export function isAccessDenied(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 401;
}

/**
 * A signed-in-but-non-admin user is a normal case, not a bug — say so
 * instead of surfacing the raw backend message.
 */
export function accessDeniedMessage(
  role: string = SCHEDULING_ADMIN_ROLE
): string {
  return `You don't have admin access. Ask your administrator for the ${role} role.`;
}

// Prototype: the admin role comes from the "Prototype controls" toggle in the
// Topbar instead of the access token's `roles` claim.
export function useIsSchedulingAdmin(): boolean | null {
  return useRole().isAdmin;
}

export function useIsChatAdmin(): boolean | null {
  return useRole().isAdmin;
}
