'use client';

/**
 * Prototype-only stand-in for Azure AD sign-in and app roles. The real UI
 * reads the user from MSAL and the admin role from the access token's
 * `roles` claim; here both are fixed values plus a toggle in the Topbar's
 * "Prototype controls" menu, remembered per browser.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export const PROTOTYPE_USER = {
  name: 'Abbas, Sinan Sulaiman (Partner)',
  username: 'sinan.abbas@philips.com',
};

const STORAGE_KEY = 'prototype.isAdmin';
const SUPER_USER_STORAGE_KEY = 'prototype.isSuperUser';

interface RoleContextValue {
  /** acc_int.admin */
  isAdmin: boolean;
  setIsAdmin: (value: boolean) => void;
  /** acc_int.superuser: same document rights as an admin, nothing else. */
  isSuperUser: boolean;
  setIsSuperUser: (value: boolean) => void;
}

const RoleContext = createContext<RoleContextValue>({
  isAdmin: true,
  setIsAdmin: () => {},
  isSuperUser: false,
  setIsSuperUser: () => {},
});

// Read by the mock backend, which runs outside React, so admin-only
// endpoints can return 401 exactly like research-api does.
let currentIsAdmin = true;
let currentIsSuperUser = false;
export function prototypeIsAdmin(): boolean {
  return currentIsAdmin;
}
export function prototypeIsSuperUser(): boolean {
  return currentIsSuperUser;
}
/** research-api's document rights: acc_int.admin or acc_int.superuser. */
export function prototypeCanManageDocuments(): boolean {
  return currentIsAdmin || currentIsSuperUser;
}

function stored(key: string): boolean | null {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? null : value === '1';
  } catch {
    return null; // storage unavailable — keep the default
  }
}

function remember(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // storage unavailable — the toggle still works for this session
  }
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdminState] = useState(true);
  const [isSuperUser, setIsSuperUserState] = useState(false);

  useEffect(() => {
    const admin = stored(STORAGE_KEY);
    if (admin !== null) {
      currentIsAdmin = admin;
      setIsAdminState(admin);
    }
    const superUser = stored(SUPER_USER_STORAGE_KEY);
    if (superUser !== null) {
      currentIsSuperUser = superUser;
      setIsSuperUserState(superUser);
    }
  }, []);

  const setIsAdmin = useCallback((value: boolean) => {
    currentIsAdmin = value;
    setIsAdminState(value);
    remember(STORAGE_KEY, value);
  }, []);

  const setIsSuperUser = useCallback((value: boolean) => {
    currentIsSuperUser = value;
    setIsSuperUserState(value);
    remember(SUPER_USER_STORAGE_KEY, value);
  }, []);

  return (
    <RoleContext.Provider
      value={{ isAdmin, setIsAdmin, isSuperUser, setIsSuperUser }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export function useRole(): RoleContextValue {
  return useContext(RoleContext);
}
