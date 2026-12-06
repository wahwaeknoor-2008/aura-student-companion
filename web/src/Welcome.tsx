import { useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { Mark } from "./ui";
import { Workspace } from "./model";
import { previousWorkspace } from "./store";
import { validateWorkspace } from "./backup-format";

export function Welcome({
  loadingAccounts,
  talk,
  start,
  signIn,
}: {
  loadingAccounts: boolean;
  talk: () => void;
  start: (name: string, saved?: Workspace) => void;
  signIn?: (create: boolean) => void;
}) {
  const [previous] = useState(previousWorkspace);
  const [name, setName] = useState("");
  const [setup, setSetup] = useState(false);
  const [deviceOnly, setDeviceOnly] = useState(false);
  const [keep, setKeep] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="desk-landing">
      <header className="desk-masthead">
        <span className="desk-wordmark">
          <Mark />
          AURA
        </span>
        <span>Student companion</span>
      </header>
      <section className="desk-spread" aria-labelledby="welcome-title">
        <div className="desk-intro">
          {!setup ? (
            <>
              <h1 id="welcome-title">
                Your study desk<span>.</span>
              </h1>
              <p>
                Work through a question with AURA, or open your planner to see
                what’s due.
              </p>
              <div className="desk-actions">
                <button className="primary" onClick={talk}>
                  Talk to AURA <ArrowRight size={17} />
                </button>
                <button className="secondary" onClick={() => setSetup(true)}>
                  <BookOpen size={16} /> Open workspace
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                className="text-button desk-back"
                onClick={() => setSetup(false)}
              >
                <ArrowLeft size={15} /> Back
              </button>
              {loadingAccounts && !deviceOnly ? (
                <div className="welcome-options">
                  <h1 id="welcome-title">Your workspace</h1>
                  <p className="form-note" role="status">
                    Checking account options…
                  </p>
                  <button
                    className="secondary"
                    onClick={() => setDeviceOnly(true)}
                  >
                    Use on this device only
                  </button>
                </div>
              ) : signIn && !deviceOnly ? (
                <div className="welcome-options">
                  <h1 id="welcome-title">Your workspace</h1>
                  <p className="form-note">
                    Plan coursework, track habits, and pick up your focus
                    sessions across devices.
                  </p>
                  <button
                    className="secondary full"
                    onClick={() => signIn(true)}
                  >
                    Create cloud account <ArrowRight size={16} />
                  </button>
                  <button
                    className="secondary full"
                    onClick={() => signIn(false)}
                  >
                    Sign in
                  </button>
                  <button
                    className="text-button"
                    onClick={() => setDeviceOnly(true)}
                  >
                    Use on this device only
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!name.trim()) return;
                    try {
                      start(
                        name.trim(),
                        keep ? validateWorkspace(previous) : undefined,
                      );
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "This browser could not save your workspace.",
                      );
                    }
                  }}
                >
                  <h1 id="welcome-title">Create your workspace</h1>
                  <p className="form-note">
                    Plan your coursework, build habits, and track time spent
                    studying. Your work saves in this browser.
                  </p>
                  <label>
                    Your name
                    <input
                      name="name"
                      autoComplete="given-name"
                      required
                      maxLength={60}
                      placeholder="What should AURA call you?"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  {previous && (
                    <label className="context-choice">
                      <input
                        type="checkbox"
                        checked={keep}
                        onChange={(e) => setKeep(e.target.checked)}
                      />
                      Keep my earlier workspace, including its existing entries
                    </label>
                  )}
                  {error && (
                    <p role="alert" className="error-text">
                      {error}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="primary full"
                    disabled={!name.trim()}
                  >
                    Create workspace <ArrowRight size={16} />
                  </button>
                  {signIn && (
                    <div className="auth-links">
                      <button type="button" onClick={() => signIn(false)}>
                        Sign in or create a cloud account
                      </button>
                    </div>
                  )}
                </form>
              )}
            </>
          )}
        </div>
        <div className="desk-photo">
          <img
            src="/library.webp"
            alt="Sunlit shelves of well-used library books"
            fetchPriority="high"
          />
        </div>
      </section>
    </main>
  );
}
