"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import {
  getMe,
  logout as apiLogout,
  getToken,
  getCachedUser,
  cacheUser,
  tokenUserId,
} from "@/lib/api";
import type { User } from "@/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
}

interface AuthContextValue extends AuthState {
  logout: () => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Whose sign-in a token is: the user id, or the whole token if that can't be read. */
function identityOf(token: string | null): string | null {
  return token && (tokenUserId(token) ?? token);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Keep SSR + first client render identical to avoid hydration mismatches
  // that can break form event handlers on the login flow.
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    error: null,
  });
  // Who this tab loaded as
  const identity = useRef<string | null>(null);
  // Set once nothing more will fill this screen in, so it can't simply be resumed
  const givenUp = useRef(false);
  // The page to move to after following another tab. A new object each time, so it can be asked twice.
  const [leaveFor, setLeaveFor] = useState<{ path: string } | null>(null);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setState({ user: null, loading: false, error: null });
      return;
    }

    const askedAs = identityOf(token);
    identity.current ??= askedAs;

    const cached = getCachedUser();
    if (cached) {
      setState({ user: cached, loading: false, error: null });
    }

    // While the server is answering, another tab can switch accounts, or a 401 can sign this one out
    const stale = () => {
      if (identityOf(getToken()) === askedAs) return false;
      givenUp.current = true;
      return true;
    };
    try {
      const user = await getMe();
      if (stale()) return;
      cacheUser(user);
      setState({ user, loading: false, error: null });
    } catch {
      if (stale()) return;
      setState({ user: null, loading: false, error: "Session expired" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- runs after hydration on purpose; see the SSR note on the useState above
    void refresh();
  }, [refresh]);

  // All tabs share one token, so follow a sign-out or an account switch made in another one
  useEffect(() => {
    function sync() {
      if (identity.current === null) return;
      const now = identityOf(getToken());
      if (now === identity.current) return;
      givenUp.current = true;
      // Take the old account's screen down. `loading` keeps the layouts from redirecting first.
      setState({ user: null, loading: true, error: null });
      setLeaveFor({ path: now === null ? "/login" : "/dashboard" });
    }
    function onPageShow(e: PageTransitionEvent) {
      // Back can restore a page that was given up, still on its loading screen
      if (e.persisted && givenUp.current && identityOf(getToken()) === identity.current) window.location.reload();
      else sync();
    }
    function onStorage(e: StorageEvent) {
      if (e.key === "automari_token" || e.key === null) sync();
    }
    // A sleeping tab can miss the storage event
    function onVisibilityChange() {
      if (document.visibilityState === "visible") sync();
    }

    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  // Navigating from an effect means the old screen, and any "Leave site?" guard on it, is gone first
  useEffect(() => {
    // A full load, so nothing from the old account stays in memory. `replace`, so Back isn't a trap.
    if (leaveFor) window.location.replace(leaveFor.path);
  }, [leaveFor]);

  const logout = useCallback(() => {
    apiLogout();
    setState({ user: null, loading: false, error: null });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
