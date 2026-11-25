'use client';

/**
 * Prototype-only shim: the subset of react-router-dom's API the real UI uses
 * (Link, NavLink, Navigate, Outlet, useNavigate, useParams, useSearchParams,
 * useLocation), implemented on top of Next.js App Router navigation. It lets
 * the real UI's components be ported here with only their import path
 * changed. Outlet is fed by <OutletProvider> from each Next layout.
 */

import NextLink from 'next/link';
import {
  useParams as useNextParams,
  usePathname,
  useRouter,
  useSearchParams as useNextSearchParams,
} from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type AnchorHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react';

function resolveTo(to: string, pathname: string): string {
  if (to.startsWith('/') || to.startsWith('?')) {
    return to.startsWith('?') ? `${pathname}${to}` : to;
  }
  const base = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${base}${to}`;
}

export function useLocation() {
  const pathname = usePathname() ?? '/';
  const searchParams = useNextSearchParams();
  const search = searchParams?.toString() ? `?${searchParams.toString()}` : '';
  return { pathname, search, hash: '', state: null, key: pathname + search };
}

interface NavigateOptions {
  replace?: boolean;
}

export function useNavigate() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  return useCallback(
    (to: string | number, options?: NavigateOptions) => {
      if (typeof to === 'number') {
        if (to < 0) router.back();
        else router.forward();
        return;
      }
      const target = resolveTo(to, pathname);
      if (options?.replace) router.replace(target);
      else router.push(target);
    },
    [router, pathname]
  );
}

export function useParams<
  T extends Record<string, string | undefined> = Record<string, string | undefined>,
>(): T {
  const params = useNextParams() ?? {};
  const decoded: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(params)) {
    const raw = Array.isArray(value) ? value.join('/') : value;
    decoded[key] = raw === undefined ? undefined : decodeURIComponent(raw);
  }
  return decoded as T;
}

type SearchInit =
  | URLSearchParams
  | Record<string, string>
  | string
  | ((prev: URLSearchParams) => URLSearchParams | Record<string, string>);

export function useSearchParams(): [
  URLSearchParams,
  (next: SearchInit, options?: NavigateOptions) => void,
] {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const nextParams = useNextSearchParams();
  const current = useMemo(
    () => new URLSearchParams(nextParams?.toString() ?? ''),
    [nextParams]
  );
  const setSearchParams = useCallback(
    (next: SearchInit, options?: NavigateOptions) => {
      const value = typeof next === 'function' ? next(current) : next;
      const params = new URLSearchParams(
        value instanceof URLSearchParams || typeof value === 'string'
          ? value
          : (value as Record<string, string>)
      );
      const qs = params.toString();
      const target = qs ? `${pathname}?${qs}` : pathname;
      if (options?.replace) router.replace(target, { scroll: false });
      else router.push(target, { scroll: false });
    },
    [current, pathname, router]
  );
  return [current, setSearchParams];
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: string;
  replace?: boolean;
  children?: ReactNode;
};

export function Link({ to, replace, children, ...rest }: LinkProps) {
  const pathname = usePathname() ?? '/';
  return (
    <NextLink href={resolveTo(to, pathname)} replace={replace} {...rest}>
      {children}
    </NextLink>
  );
}

interface NavLinkRenderProps {
  isActive: boolean;
  isPending: boolean;
}

type NavLinkProps = Omit<LinkProps, 'className' | 'style' | 'children'> & {
  end?: boolean;
  className?: string | ((props: NavLinkRenderProps) => string);
  style?: CSSProperties | ((props: NavLinkRenderProps) => CSSProperties);
  children?: ReactNode | ((props: NavLinkRenderProps) => ReactNode);
};

export function NavLink({
  to,
  end,
  className,
  style,
  children,
  ...rest
}: NavLinkProps) {
  const pathname = usePathname() ?? '/';
  const target = resolveTo(to, pathname).split('?')[0];
  const isActive =
    target === '/'
      ? end
        ? pathname === '/'
        : true
      : end
        ? pathname === target
        : pathname === target || pathname.startsWith(`${target}/`);
  const state = { isActive, isPending: false };
  return (
    <Link
      to={to}
      aria-current={isActive ? 'page' : undefined}
      className={typeof className === 'function' ? className(state) : className}
      style={typeof style === 'function' ? style(state) : style}
      {...rest}
    >
      {typeof children === 'function' ? children(state) : children}
    </Link>
  );
}

export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(to, { replace });
  }, [navigate, to, replace]);
  return null;
}

const OutletContext = createContext<ReactNode>(null);

export function OutletProvider({
  outlet,
  children,
}: {
  outlet: ReactNode;
  children: ReactNode;
}) {
  return (
    <OutletContext.Provider value={outlet}>{children}</OutletContext.Provider>
  );
}

export function Outlet() {
  return <>{useContext(OutletContext)}</>;
}
