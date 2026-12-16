'use client';

/**
 * Prototype-only shim: the subset of react-router-dom's API the real UI uses
 * (Link, NavLink, Navigate, Outlet, useNavigate, useParams, useSearchParams,
 * useLocation, useBlocker), implemented on top of Next.js App Router
 * navigation. It lets the real UI's components be ported here with only their
 * import path changed. Outlet is fed by <OutletProvider> from each Next layout.
 *
 * Two react-router features Next.js doesn't have are emulated here:
 * - Navigation `state` (navigate(to, { state })): kept in memory for the
 *   address it was sent to, cleared by the next navigation. Like
 *   react-router's, it's gone after a reload.
 * - useBlocker: navigations made through this shim (navigate, Link, NavLink,
 *   setSearchParams) ask the active blocker first. The browser's own
 *   back/forward buttons are not blocked.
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
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';

type To = string | { pathname?: string; search?: string; hash?: string };

function resolveTo(to: To, pathname: string): string {
  if (typeof to !== 'string') {
    const search = to.search
      ? to.search.startsWith('?')
        ? to.search
        : `?${to.search}`
      : '';
    return `${to.pathname ? resolveTo(to.pathname, pathname) : pathname}${search}${to.hash ?? ''}`;
  }
  if (to.startsWith('/') || to.startsWith('?')) {
    return to.startsWith('?') ? `${pathname}${to}` : to;
  }
  const base = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${base}${to}`;
}

// ---------------------------------------------------------------------------
// Navigation state and blocking (module-level: one app, one history)
// ---------------------------------------------------------------------------

interface Loc {
  pathname: string;
  search: string;
}

function splitHref(href: string): Loc {
  const [path, query = ''] = href.split('#')[0].split('?');
  return { pathname: path || '/', search: query ? `?${query}` : '' };
}

let navState: { href: string; state: unknown; key: string } | null = null;
let navCount = 0;

type BlockerFunction = (args: {
  currentLocation: Loc;
  nextLocation: Loc;
  historyAction: 'PUSH' | 'REPLACE' | 'POP';
}) => boolean;

let activeBlocker: {
  shouldBlock: () => BlockerFunction;
  block: (go: () => void, next: Loc) => void;
} | null = null;

/**
 * Runs `go` (the actual navigation to `href`) unless the active blocker
 * stops it, in which case the blocker keeps it for proceed().
 */
function guardedNavigate(
  href: string,
  replace: boolean,
  go: () => void,
  state?: unknown
): boolean {
  const next = splitHref(href);
  const current = {
    pathname: window.location.pathname,
    search: window.location.search,
  };
  const run = () => {
    navState =
      state === undefined
        ? null
        : { href: next.pathname + next.search, state, key: `nav-${++navCount}` };
    go();
  };
  if (
    activeBlocker &&
    activeBlocker.shouldBlock()({
      currentLocation: current,
      nextLocation: next,
      historyAction: replace ? 'REPLACE' : 'PUSH',
    })
  ) {
    activeBlocker.block(run, next);
    return false;
  }
  run();
  return true;
}

export function useLocation() {
  const pathname = usePathname() ?? '/';
  const searchParams = useNextSearchParams();
  const search = searchParams?.toString() ? `?${searchParams.toString()}` : '';
  const href = pathname + search;
  const carried = navState && navState.href === href ? navState : null;
  return {
    pathname,
    search,
    hash: '',
    state: carried ? carried.state : null,
    key: carried ? carried.key : href,
  };
}

interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}

export function useNavigate() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  return useCallback(
    (to: To | number, options?: NavigateOptions) => {
      if (typeof to === 'number') {
        if (to < 0) router.back();
        else router.forward();
        return;
      }
      const target = resolveTo(to, pathname);
      guardedNavigate(
        target,
        Boolean(options?.replace),
        () => (options?.replace ? router.replace(target) : router.push(target)),
        options?.state
      );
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
      guardedNavigate(
        target,
        Boolean(options?.replace),
        () =>
          options?.replace
            ? router.replace(target, { scroll: false })
            : router.push(target, { scroll: false }),
        options?.state
      );
    },
    [current, pathname, router]
  );
  return [current, setSearchParams];
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: To;
  replace?: boolean;
  state?: unknown;
  children?: ReactNode;
};

export function Link({ to, replace, state, children, onClick, ...rest }: LinkProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const href = resolveTo(to, pathname);
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      (rest.target && rest.target !== '_self')
    ) {
      return;
    }
    // The shim navigates, so it can apply state and the blocker.
    e.preventDefault();
    guardedNavigate(
      href,
      Boolean(replace),
      () => (replace ? router.replace(href) : router.push(href)),
      state
    );
  };
  return (
    <NextLink href={href} replace={replace} onClick={handleClick} {...rest}>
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

export function Navigate({
  to,
  replace,
  state,
}: {
  to: To;
  replace?: boolean;
  state?: unknown;
}) {
  const navigate = useNavigate();
  const target = typeof to === 'string' ? to : JSON.stringify(to);
  useEffect(() => {
    navigate(to, { replace, state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, target, replace]);
  return null;
}

// ---------------------------------------------------------------------------
// useBlocker
// ---------------------------------------------------------------------------

export type Blocker =
  | { state: 'unblocked'; reset: undefined; proceed: undefined; location: undefined }
  | { state: 'blocked'; reset: () => void; proceed: () => void; location: Loc }
  | { state: 'proceeding'; reset: undefined; proceed: undefined; location: Loc };

const UNBLOCKED: Blocker = {
  state: 'unblocked',
  reset: undefined,
  proceed: undefined,
  location: undefined,
};

export function useBlocker(shouldBlock: BlockerFunction | boolean): Blocker {
  const [blocker, setBlocker] = useState<Blocker>(UNBLOCKED);
  const fnRef = useRef<BlockerFunction>(() => false);
  fnRef.current =
    typeof shouldBlock === 'function' ? shouldBlock : () => shouldBlock;

  useEffect(() => {
    const entry = {
      shouldBlock: () => fnRef.current,
      block: (go: () => void, next: Loc) => {
        setBlocker({
          state: 'blocked',
          location: next,
          reset: () => setBlocker(UNBLOCKED),
          proceed: () => {
            setBlocker({
              state: 'proceeding',
              location: next,
              reset: undefined,
              proceed: undefined,
            });
            // `go` navigates directly, so it doesn't ask the blocker again.
            go();
            setTimeout(() => setBlocker(UNBLOCKED), 0);
          },
        });
      },
    };
    activeBlocker = entry;
    return () => {
      if (activeBlocker === entry) activeBlocker = null;
    };
  }, []);

  return blocker;
}

// ---------------------------------------------------------------------------
// Outlet
// ---------------------------------------------------------------------------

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
