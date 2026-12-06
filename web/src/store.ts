import { useEffect, useRef, useState } from "react";
import { Account, api, ApiError, blank, Config, Workspace } from "./model";

export function read<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback();
  } catch {
    return fallback();
  }
}
const deviceKey = "aura.workspace.v1";
const previousKey = "aura.demo.v1";

function deviceWorkspace() {
  return read(deviceKey, () => blank(""));
}

export function previousWorkspace(): Workspace | null {
  return read<Workspace | null>(previousKey, () => null);
}
const signKey = "aura.auth.v1";
export function useWorkspace(notice: (s: string) => void) {
  const [w, setW] = useState<Workspace>(deviceWorkspace);
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(() =>
    Boolean(sessionStorage.getItem(signKey)),
  );
  const [config, setConfig] = useState<Config>({
    accounts: false,
    handles: false,
    email: false,
    gemini: false,
  });
  const [loadingConfig, setLoadingConfig] = useState(true);
  const revision = useRef(0),
    busy = useRef(false),
    current = useRef(w),
    epoch = useRef(0);
  const apply = (next: Workspace) => {
    current.current = next;
    setW(next);
  };
  function startWorkspace(name: string, initial?: Workspace) {
    // A second tab may have finished setup while this form was open.
    const existing = deviceWorkspace();
    const state = existing.name
      ? existing
      : { ...(initial || blank(name)), name };
    if (initial && !existing.name) {
      const earlierTimer = localStorage.getItem("aura.timer.demo");
      if (earlierTimer && !localStorage.getItem("aura.timer.device")) {
        localStorage.setItem("aura.timer.device", earlierTimer);
      }
    }
    localStorage.setItem(deviceKey, JSON.stringify(state));
    apply(state);
  }
  async function login(a: Account, initial?: Workspace) {
    const at = ++epoch.current;
    const remote = await api("/workspace", undefined, a.token);
    if (at !== epoch.current) return;
    const state =
      remote.data ||
      initial ||
      blank(a.username || a.email?.split("@")[0] || "Student");
    if (initial && !remote.data) {
      const saved = await api(
        "/workspace",
        { revision: remote.revision, data: state },
        a.token,
        "PUT",
      );
      if (at !== epoch.current) return;
      revision.current = saved.revision;
    } else revision.current = remote.revision;
    sessionStorage.setItem(signKey, JSON.stringify(a));
    apply(state);
    setAccount(a);
  }
  function logout() {
    epoch.current++;
    sessionStorage.removeItem(signKey);
    setAccount(null);
    apply(deviceWorkspace());
    revision.current = 0;
  }
  useEffect(() => {
    api("/config")
      .then((c) =>
        setConfig({
          accounts: !!c.accounts,
          handles: !!c.handles,
          email: !!c.email,
          gemini: !!c.gemini,
        }),
      )
      .catch(() => {})
      .finally(() => setLoadingConfig(false));
    const raw = sessionStorage.getItem(signKey);
    if (raw) {
      Promise.resolve()
        .then(() => login(JSON.parse(raw)))
        .catch((e) => {
          if (e instanceof ApiError && e.status === 401)
            sessionStorage.removeItem(signKey);
          notice(
            "Could not open your cloud workspace. Sign in again to reconnect.",
          );
        })
        .finally(() => setLoading(false));
    }
  }, []);
  useEffect(() => {
    if (account) return;
    const handle = (e: StorageEvent) => {
      if (e.key === deviceKey || e.key === null) apply(deviceWorkspace());
    };
    window.addEventListener("storage", handle);
    return () => window.removeEventListener("storage", handle);
  }, [account]);
  useEffect(() => {
    if (!account) return;
    const at = epoch.current;
    let active = true,
      fetching = false;
    async function refresh() {
      if (!active || !account || document.hidden || busy.current || fetching)
        return;
      fetching = true;
      try {
        const snapshot = await api("/workspace", undefined, account.token);
        if (
          active &&
          at === epoch.current &&
          !busy.current &&
          snapshot.revision > revision.current &&
          snapshot.data
        ) {
          revision.current = snapshot.revision;
          apply(snapshot.data);
        }
      } catch (e) {
        if (
          active &&
          at === epoch.current &&
          e instanceof ApiError &&
          e.status === 401
        ) {
          logout();
          notice(
            "Your session expired. Sign in to reopen your cloud workspace.",
          );
        }
      } finally {
        fetching = false;
      }
    }
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [account]);
  async function change(make: (w: Workspace) => Workspace): Promise<boolean> {
    if (busy.current) {
      notice("Saving your previous change. Try again in a moment.");
      return false;
    }
    const at = epoch.current;
    busy.current = true;
    try {
      if (!account) {
        const save = () => {
          const next = make(deviceWorkspace());
          localStorage.setItem(deviceKey, JSON.stringify(next));
          if (at === epoch.current) apply(next);
        };
        if (navigator.locks) await navigator.locks.request(deviceKey, save);
        else save();
        return true;
      }
      const next = make(current.current);
      const result = await api(
        "/workspace",
        { revision: revision.current, data: next },
        account.token,
        "PUT",
      );
      if (at !== epoch.current) return false;
      revision.current = result.revision;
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
  return {
    w,
    startWorkspace,
    change,
    account,
    login,
    logout,
    config,
    loading,
    loadingConfig,
  };
}
export type Change = (make: (w: Workspace) => Workspace) => Promise<boolean>;
