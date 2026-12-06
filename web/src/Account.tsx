import { useState } from "react";
import { ArrowRight, LockKeyhole, Plus, Trash2 } from "lucide-react";
import { Account, api, Config, Workspace } from "./model";
import { Change } from "./store";
import { Empty, Modal } from "./ui";

export function SignIn({
  config,
  login,
  close,
}: {
  config: Config;
  login: (a: Account) => Promise<void>;
  close: () => void;
}) {
  const [mode, setMode] = useState("Sign in"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [ticket, setTicket] = useState(""),
    [err, setErr] = useState(""),
    [info, setInfo] = useState(""),
    [busy, setBusy] = useState(false);
  const go = (next: string) => {
    setMode(next);
    setErr("");
    setInfo("");
    setPassword("");
    setCode("");
  };
  async function submit() {
    setBusy(true);
    setErr("");
    setInfo("");
    try {
      if (mode === "Sign in") {
        const r = await api("/auth/login", { email, password });
        await login({
          token: r.access_token,
          email: r.student.email,
          id: r.student.id,
        });
        close();
      }
      if (mode === "Create account") {
        await api("/auth/register", { email });
        go("Verify email");
        setInfo("Enter the six-digit code sent to your university email.");
      }
      if (mode === "Verify email") {
        const r = await api("/auth/verify", { email, code });
        setTicket(r.ticket);
        go("Create password");
      }
      if (mode === "Create password") {
        await api("/auth/complete-registration", { email, password, ticket });
        go("Sign in");
        setInfo("Your account is ready. Sign in to open your workspace.");
      }
      if (mode === "Forgot password") {
        await api("/auth/forgot-password", { email });
        go("Reset password");
        setInfo("If you have an account, check your email for a reset code.");
      }
      if (mode === "Reset password") {
        await api("/auth/reset-password", {
          email,
          code,
          new_password: password,
        });
        go("Sign in");
        setInfo("Password updated. Sign in with your new password.");
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={mode}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {config.accounts ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <p className="form-note">
            {info ||
              (mode === "Sign in"
                ? "Open your personal study workspace."
                : mode === "Create account"
                  ? "Use your university email to create a personal workspace."
                  : mode === "Create password"
                    ? "Choose a unique password of at least 12 characters."
                    : email)}
          </p>
          {["Sign in", "Create account", "Forgot password"].includes(mode) && (
            <label>
              University email
              <input
                autoFocus
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
              />
            </label>
          )}
          {["Verify email", "Reset password"].includes(mode) && (
            <label>
              Email code
              <input
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          {["Sign in", "Create password", "Reset password"].includes(mode) && (
            <label>
              Password
              <input
                required
                type="password"
                autoComplete={
                  mode === "Sign in" ? "current-password" : "new-password"
                }
                minLength={mode === "Sign in" ? 1 : 12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {err && (
            <p role="alert" className="error-text">
              {err}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "Forgot password"
                ? "Send reset code"
                : mode}
            <ArrowRight size={15} />
          </button>
          <div className="auth-links">
            {mode === "Sign in" ? (
              config.email ? (
                <>
                  <button type="button" onClick={() => go("Create account")}>
                    Create account
                  </button>
                  <button type="button" onClick={() => go("Forgot password")}>
                    Forgot password?
                  </button>
                </>
              ) : (
                <p>
                  Email registration and recovery are unavailable in this
                  preview.
                </p>
              )
            ) : (
              <button type="button" onClick={() => go("Sign in")}>
                Back to sign in
              </button>
            )}
          </div>
        </form>
      ) : (
        <>
          <p className="form-note">
            This edition uses a demo workspace saved in this browser. Account
            sign-in becomes available when an account backend is connected.
          </p>
          <button className="primary full" onClick={close}>
            Continue in demo
          </button>
        </>
      )}
    </Modal>
  );
}
export function Settings({
  w,
  change,
  account,
  auth,
  logout,
}: {
  w: Workspace;
  change: Change;
  account: Account | null;
  auth: () => void;
  logout: () => void;
}) {
  const [name, setName] = useState(w.name),
    [minutes, setMinutes] = useState(w.focusMinutes),
    [memory, setMemory] = useState(""),
    [saved, setSaved] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Workspace settings</h1>
          <p>Make AURA feel like your own study space.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel">
          <h2>Profile & preferences</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                name.trim() &&
                (await change((s) => ({
                  ...s,
                  name: name.trim(),
                  focusMinutes: minutes,
                })))
              )
                setSaved(true);
            }}
          >
            <label>
              Display name
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <label>
              Default focus duration (minutes)
              <input
                type="number"
                required
                min={1}
                max={180}
                value={minutes || ""}
                onChange={(e) => {
                  setMinutes(+e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <button className="primary" disabled={!name.trim()}>
              {saved ? "Preferences saved" : "Save preferences"}
            </button>
          </form>
          <div className="setting-line">
            <div>
              <strong>Reduce motion</strong>
              <p>Minimize movement and page transitions.</p>
            </div>
            <button
              className={"switch" + (w.reducedMotion ? " on" : "")}
              role="switch"
              aria-label="Reduce motion"
              aria-checked={w.reducedMotion}
              onClick={() =>
                change((s) => ({ ...s, reducedMotion: !s.reducedMotion }))
              }
            />
          </div>
        </section>
        <section className="panel">
          <h2>Account</h2>
          <p className="form-note">
            {account
              ? account.email
              : "You’re exploring a sample student workspace. Your edits are saved in this browser."}
          </p>
          <button className="secondary" onClick={account ? logout : auth}>
            <LockKeyhole size={15} />
            {account ? "Sign out" : "Sign in"}
          </button>
        </section>
        <section className="panel memory-panel">
          <div className="setting-line">
            <div>
              <h2>Companion memory</h2>
              <p>
                Save study preferences yourself. Enabled memories are included
                when you ask the companion for help.
              </p>
            </div>
            <button
              className={"switch" + (w.memoryOn ? " on" : "")}
              aria-checked={w.memoryOn}
              role="switch"
              aria-label="Companion memory"
              onClick={() => change((s) => ({ ...s, memoryOn: !s.memoryOn }))}
            />
          </div>
          {w.memories.map((m, i) => (
            <div className="memory-row" key={i}>
              <span>{m}</span>
              <button
                className="icon-btn"
                aria-label={"Delete memory " + m}
                onClick={() =>
                  change((s) => ({
                    ...s,
                    memories: s.memories.filter((_, j) => j !== i),
                  }))
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {!w.memories.length && <Empty>No study preferences saved.</Empty>}
          {w.memoryOn && (
            <form
              className="inline"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  memory.trim() &&
                  (await change((s) => ({
                    ...s,
                    memories: [...s.memories, memory.trim()].slice(0, 30),
                  })))
                )
                  setMemory("");
              }}
            >
              <input
                aria-label="Study preference"
                maxLength={300}
                placeholder="e.g. I learn best with worked examples"
                value={memory}
                onChange={(e) => setMemory(e.target.value)}
              />
              <button
                className="secondary"
                disabled={!memory.trim() || w.memories.length >= 30}
              >
                <Plus size={15} />
                Save
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
