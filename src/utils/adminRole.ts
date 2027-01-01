import { ApiError } from '~/api/client';
import { useRole } from '~/prototype/roles';

export const SCHEDULING_ADMIN_ROLE = 'acc_int.admin';
/** Has the same document rights as acc_int.admin. */
export const SUPER_USER_ROLE = 'acc_int.superuser';
/** Roles that may manage organization documents (Settings → Documents). */
export const DOCUMENTS_ADMIN_ROLES: readonly string[] = [
  SCHEDULING_ADMIN_ROLE,
  SUPER_USER_ROLE,
];

/** Whether a token's roles include any of `wanted`. */
export function hasAnyRole(
  roles: readonly unknown[],
  wanted: readonly string[]
): boolean {
  return wanted.some((role) => roles.includes(role));
}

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

// Prototype: the roles come from the "Prototype controls" switches in the
// Topbar instead of the access token's `roles` claim. Same exports as the
// real UI's src/utils/adminRole.ts.
export function useIsSchedulingAdmin(): boolean | null {
  return useRole().isAdmin;
}

/** acc_int.admin or acc_int.superuser: may manage organization documents. */
export function useIsDocumentsAdmin(): boolean | null {
  const { isAdmin, isSuperUser } = useRole();
  return isAdmin || isSuperUser;
}

export function useIsChatAdmin(): boolean | null {
  return useRole().isAdmin;
}
