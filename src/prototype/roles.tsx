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

interface RoleContextValue {
  isAdmin: boolean;
  setIsAdmin: (value: boolean) => void;
}

const RoleContext = createContext<RoleContextValue>({
  isAdmin: true,
  setIsAdmin: () => {},
});

// Read by the mock backend, which runs outside React, so admin-only
// endpoints can return 401 exactly like research-api does.
let currentIsAdmin = true;
export function prototypeIsAdmin(): boolean {
  return currentIsAdmin;
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdminState] = useState(true);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored !== null) {
        currentIsAdmin = stored === '1';
        setIsAdminState(stored === '1');
      }
    } catch {
      // storage unavailable — keep the default
    }
  }, []);

  const setIsAdmin = useCallback((value: boolean) => {
    currentIsAdmin = value;
    setIsAdminState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
    } catch {
      // storage unavailable — the toggle still works for this session
    }
  }, []);

  return (
    <RoleContext.Provider value={{ isAdmin, setIsAdmin }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole(): RoleContextValue {
  return useContext(RoleContext);
}
