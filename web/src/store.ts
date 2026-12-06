import { useEffect, useRef, useState } from "react";
import {
  Account,
  api,
  ApiError,
  blank,
  Config,
  demo,
  Workspace,
} from "./model";

export function read<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback();
  } catch {
    return fallback();
  }
}
const guestKey = "aura.demo.v1";
const signKey = "aura.auth.v1";
export function useWorkspace(notice: (s: string) => void) {
  const [w, setW] = useState<Workspace>(() => read(guestKey, demo));
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(() =>
    Boolean(sessionStorage.getItem(signKey)),
  );
  const [config, setConfig] = useState<Config>({
    accounts: false,
    email: false,
    gemini: false,
  });
  const revision = useRef(0),
    busy = useRef(false),
    current = useRef(w),
    epoch = useRef(0);
  const apply = (next: Workspace) => {
    current.current = next;
    setW(next);
  };
  async function login(a: Account) {
    const at = ++epoch.current;
    const remote = await api("/workspace", undefined, a.token);
    if (at !== epoch.current) return;
    revision.current = remote.revision;
    const state = remote.data || blank(a.email.split("@")[0]);
    sessionStorage.setItem(signKey, JSON.stringify(a));
    apply(state);
    setAccount(a);
  }
  function logout() {
    epoch.current++;
    sessionStorage.removeItem(signKey);
    setAccount(null);
    apply(read(guestKey, demo));
    revision.current = 0;
  }
  useEffect(() => {
    api("/config")
      .then((c) =>
        setConfig({
          accounts: !!c.accounts,
          email: !!c.email,
          gemini: !!c.gemini,
        }),
      )
      .catch(() => {});
    const raw = sessionStorage.getItem(signKey);
    if (raw) {
      Promise.resolve()
        .then(() => login(JSON.parse(raw)))
        .catch((e) => {
          if (e instanceof ApiError && e.status === 401)
            sessionStorage.removeItem(signKey);
          notice(
            "Could not open your account. Your demo workspace is showing.",
          );
        })
        .finally(() => setLoading(false));
    }
  }, []);
  useEffect(() => {
    if (account) return;
    const handle = (e: StorageEvent) => {
      if (e.key === guestKey && e.newValue) apply(read(guestKey, demo));
    };
    window.addEventListener("storage", handle);
    return () => window.removeEventListener("storage", handle);
  }, [account]);
  async function change(make: (w: Workspace) => Workspace): Promise<boolean> {
    if (busy.current) {
      notice("Saving your previous change. Try again in a moment.");
      return false;
    }
    const at = epoch.current;
    busy.current = true;
    try {
      const src = account
        ? current.current
        : read(guestKey, () => current.current);
      const next = make(src);
      if (account) {
        const result = await api(
          "/workspace",
          { revision: revision.current, data: next },
          account.token,
          "PUT",
        );
        if (at !== epoch.current) return false;
        revision.current = result.revision;
      } else localStorage.setItem(guestKey, JSON.stringify(next));
      apply(next);
      return true;
    } catch (e) {
      if (at !== epoch.current) return false;
      if (account && e instanceof ApiError && e.status === 409) {
        try {
          await login(account);
          notice("Your latest workspace has loaded. Please repeat the change.");
        } catch {
          notice("Could not reload your workspace. Refresh to reconnect.");
        }
      } else if (account && e instanceof ApiError && e.status === 401) {
        logout();
        notice("Your session expired. Sign in again to edit your account.");
      } else
        notice(e instanceof Error ? e.message : "Unable to save your change.");
      return false;
    } finally {
      busy.current = false;
    }
  }
  return { w, change, account, login, logout, config, loading };
}
export type Change = (make: (w: Workspace) => Workspace) => Promise<boolean>;
