import { useEffect, useRef, useState } from "react";
import {
  Check,
  Clock3,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Change, read } from "./store";
import { day, duration, uid, Workspace } from "./model";
import { Empty, Modal, StarField } from "./ui";
import { Planet } from "./Planet";

type TimerState = {
  id: string;
  minutes: number;
  task: string;
  end: number | null;
  left: number;
};
export function useFocus(
  scope: string,
  change: Change,
  notice: (s: string) => void,
) {
  const key = "aura.timer." + scope;
  const [timer, setTimer] = useState<TimerState | null>(() =>
      read(key, () => null),
    ),
    [now, setNow] = useState(Date.now()),
    [settling, setSettling] = useState(false);
  const committing = useRef(false);
  useEffect(() => {
    setTimer(read(key, () => null));
    setNow(Date.now());
    const sync = (e: StorageEvent) => {
      if (e.key === key) setTimer(read(key, () => null));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  function save(next: TimerState | null) {
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
    setTimer(next);
    setNow(Date.now());
  }
  const left = timer
    ? Math.max(0, Math.ceil(timer.end ? (timer.end - now) / 1000 : timer.left))
    : 0;
  useEffect(() => {
    if (!timer?.end || left === 0) return;
    const id = setInterval(() => setNow(Date.now()), 350);
    return () => clearInterval(id);
  }, [timer?.end, left === 0]);
  async function finish() {
    if (!timer || committing.current) return;
    const elapsed =
      timer.minutes * 60 -
      Math.max(
        0,
        Math.ceil(timer.end ? (timer.end - Date.now()) / 1000 : timer.left),
      );
    if (elapsed <= 0) {
      save(null);
      return;
    }
    committing.current = true;
    setSettling(true);
    const session = {
      id: timer.id,
      date: day(
        0,
        new Date(timer.end && timer.end <= Date.now() ? timer.end : Date.now()),
      ),
      minutes: elapsed / 60,
      task: timer.task,
    };
    const ok = await change((w) =>
      w.sessions.some((s) => s.id === session.id)
        ? w
        : { ...w, sessions: [...w.sessions, session] },
    );
    if (ok) {
      save(null);
      notice("Focus session saved to your study activity.");
    }
    committing.current = false;
    setSettling(false);
  }
  function start(minutes: number, task: string) {
    save({
      id: uid(),
      minutes,
      task,
      end: Date.now() + minutes * 60000,
      left: minutes * 60,
    });
  }
  function pause() {
    if (!timer || left === 0) return;
    const remaining = timer.end
      ? Math.max(0, (timer.end - Date.now()) / 1000)
      : timer.left;
    save({
      ...timer,
      left: remaining,
      end: timer.end ? null : Date.now() + remaining * 1000,
    });
  }
  return {
    timer,
    left,
    start,
    pause,
    finish,
    discard: () => save(null),
    settling,
  };
}
export type Focus = ReturnType<typeof useFocus>;
export const clock = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, "0") +
  ":" +
  String(seconds % 60).padStart(2, "0");
function useAmbience() {
  const ctx = useRef<AudioContext | null>(null);
  const [on, setOn] = useState(false);
  function stop() {
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    setOn(false);
  }
  async function toggle() {
    if (ctx.current) {
      stop();
      return;
    }
    const ac = new AudioContext();
    ctx.current = ac;
    try {
      await ac.resume();
      const n = ac.sampleRate * 4,
        b = ac.createBuffer(1, n, ac.sampleRate),
        data = b.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < n; i++) {
        prev = (prev + (Math.random() * 2 - 1) * 0.03) / 1.03;
        data[i] = prev;
      }
      const src = ac.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const gain = ac.createGain();
      gain.gain.value = 0.55;
      src.connect(gain);
      gain.connect(ac.destination);
      src.start();
      setOn(true);
    } catch {
      stop();
    }
  }
  useEffect(
    () => () => {
      ctx.current?.close().catch(() => {});
    },
    [],
  );
  return { on, toggle };
}
export function FocusPage({ w, focus }: { w: Workspace; focus: Focus }) {
  const [mins, setMins] = useState(w.focusMinutes),
    [task, setTask] = useState(""),
    [end, setEnd] = useState(false);
  const ambient = useAmbience(),
    t = focus.timer;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Focus studio</h1>
          <p>Choose one thing to work on and give it your full attention.</p>
        </div>
      </div>
      <section className="studio panel">
        <StarField />
        <Planet reduced={w.reducedMotion} />
        <div className="studio-content">
          <div className="kicker">
            <span className="live-dot" />
            {t
              ? focus.left === 0
                ? "Session complete"
                : t.end
                  ? "Session in progress"
                  : "Session paused"
              : "Focus timer"}
          </div>
          <div className="timer-numbers" aria-label="Time remaining">
            {Array.from(clock(t ? focus.left : mins * 60), (digit, i) => (
              <span
                className={digit === ":" ? "clock-colon" : "clock-digit"}
                key={i}
              >
                <i key={digit}>{digit}</i>
              </span>
            ))}
          </div>
          <p>
            {t
              ? t.task || "Open focus session"
              : "Settle into a distraction-free study session."}
          </p>
          {!t && (
            <>
              <label className="studio-label">
                Duration
                <select
                  aria-label="Session duration"
                  value={mins}
                  onChange={(e) => setMins(+e.target.value)}
                >
                  {Array.from(new Set([1, 15, 25, 45, 50, 60, w.focusMinutes]))
                    .sort((a, b) => a - b)
                    .map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                </select>
              </label>
              <label className="studio-label">
                Focus task
                <select
                  aria-label="Focus task"
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                >
                  <option value="">Open focus session</option>
                  {w.tasks
                    .filter((t) => !t.done)
                    .map((t) => (
                      <option key={t.id} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          <div className="inline wrap studio-buttons">
            {!t ? (
              <button
                className="hero-btn"
                onClick={() => focus.start(mins, task)}
              >
                <Play fill="currentColor" size={13} />
                Start session
              </button>
            ) : focus.left > 0 ? (
              <>
                <button className="hero-btn" onClick={focus.pause}>
                  {t.end ? <Pause size={15} /> : <Play size={15} />}{" "}
                  {t.end ? "Pause" : "Resume"}
                </button>
                <button className="secondary" onClick={() => setEnd(true)}>
                  End session
                </button>
              </>
            ) : (
              <button
                className="hero-btn"
                disabled={focus.settling}
                onClick={focus.finish}
              >
                <Check size={16} />
                Save session
              </button>
            )}
            <button
              className="sound"
              aria-pressed={ambient.on}
              aria-label={
                ambient.on ? "Mute ambient sound" : "Play ambient sound"
              }
              title={ambient.on ? "Mute ambient sound" : "Play ambient sound"}
              onClick={ambient.toggle}
            >
              {ambient.on ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="card-head">
          <h2>
            <Headphones size={17} /> Recent sessions
          </h2>
        </div>
        {[...w.sessions]
          .reverse()
          .slice(0, 5)
          .map((s) => (
            <div className="history-row" key={s.id}>
              <span className="mini-icon">
                <Timer size={16} />
              </span>
              <div>
                <strong>{s.task || "Open focus session"}</strong>
                <small>{s.date}</small>
              </div>
              <span>{s.minutes < 1 ? "Under 1m" : duration(s.minutes)}</span>
            </div>
          ))}
        {!w.sessions.length && (
          <Empty>Your completed focus sessions will appear here.</Empty>
        )}
      </section>
      {end && (
        <Modal title="End this session?" onClose={() => setEnd(false)}>
          <p className="form-note">
            Save your elapsed study time to your activity, or discard this
            session.
          </p>
          <div className="dialog-actions">
            <button
              className="secondary"
              onClick={() => {
                focus.discard();
                setEnd(false);
              }}
            >
              <RotateCcw size={14} />
              Discard
            </button>
            <button
              className="primary"
              disabled={focus.settling}
              onClick={async () => {
                await focus.finish();
                setEnd(false);
              }}
            >
              <Clock3 size={15} />
              Save and end
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
