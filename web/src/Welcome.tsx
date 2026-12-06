import { useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { Planet } from "./Planet";
import { Mark, StarField } from "./ui";
import { Workspace } from "./model";
import { previousWorkspace } from "./store";
import { validateWorkspace } from "./backup-format";

export function Welcome({
  talk,
  start,
  signIn,
}: {
  talk: () => void;
  start: (name: string, saved?: Workspace) => void;
  signIn?: (create: boolean) => void;
}) {
  const [previous] = useState(previousWorkspace);
  const [name, setName] = useState("");
  const [deviceOnly, setDeviceOnly] = useState(false);
  const [keep, setKeep] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="welcome">
      <div className="welcome-brand">
        <Mark />
        <b>AURA</b>
      </div>
      <section className="welcome-card panel" aria-labelledby="welcome-title">
        <div className="welcome-sky">
          <StarField />
          <Planet />
        </div>
        <div className="welcome-talk">
          <h1 id="welcome-title">Your AI study companion</h1>
          <p className="form-note">
            Ask a question, practice for an exam, or talk through your day.
          </p>
          <button className="primary full" onClick={talk}>
            <Sparkles size={16} />
            Talk to AURA
          </button>
        </div>
        {signIn && !deviceOnly ? (
          <div className="welcome-options">
            <h2>Your study workspace</h2>
            <p className="form-note">
              Plan coursework, track habits, and pick up your focus sessions
              across devices.
            </p>
            <button className="secondary full" onClick={() => signIn(true)}>
              Create cloud account <ArrowRight size={16} />
            </button>
            <button className="secondary full" onClick={() => signIn(false)}>
              Sign in
            </button>
            <button className="text-button" onClick={() => setDeviceOnly(true)}>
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
            <h2>Create your workspace</h2>
            <p className="form-note">
              Plan your coursework, build habits, and track time spent studying.
              Your work saves in this browser.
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
      </section>
    </main>
  );
}
