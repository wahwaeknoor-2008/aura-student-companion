import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  CalendarClock,
  Compass,
  ListChecks,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Account, api, Config, day, dueLabel, rank, Workspace } from "./model";
import { Mark } from "./ui";
type Message = { role: "user" | "assistant"; content: string };
const ideas = [
  { label: "Plan my study day", Icon: CalendarClock },
  { label: "What should I prioritize?", Icon: ListChecks },
  { label: "Review my habits", Icon: Compass },
];
function localReply(prompt: string, w: Workspace) {
  const open = w.tasks.filter((t) => !t.done).sort(rank),
    first = open[0],
    m = prompt.toLowerCase();
  const memory =
    w.memoryOn && w.memories.length
      ? "\n\nYour saved study preference: “" + w.memories[0] + "”"
      : "";
  if (/habit|routine/.test(m)) {
    const left = w.habits.filter((h) => !h.days.includes(day()));
    return !w.habits.length
      ? "Add a habit in the Habits tab. Something small, like reviewing one page of notes, is a good place to start."
      : left.length
        ? "You have " +
          left.length +
          " habit" +
          (left.length === 1 ? "" : "s") +
          " left today. Start with “" +
          left[0].title +
          "”. Check it off in Habits when you’re done."
        : "You’ve checked in on every habit for today. Give yourself a break.";
  }
  if (/plan|priorit|deadline|workload|schedule|focus|task/.test(m)) {
    if (!first)
      return (
        "Your planner is clear. Add an upcoming deadline in Academic planner, or open Focus studio for an independent study session." +
        memory
      );
    if (/priorit|deadline|next/.test(m))
      return (
        "Start with “" +
        first.title +
        "”. It’s due " +
        dueLabel(first.due).toLowerCase() +
        " and marked " +
        first.priority.toLowerCase() +
        " priority." +
        (open[1] ? " After that, move on to “" + open[1].title + "”." : "") +
        memory
      );
    return (
      "Here’s a study plan based on your open tasks.\n\n1. Spend " +
      w.focusMinutes +
      " minutes on “" +
      first.title +
      "”. Start with the smallest piece you can finish.\n2. Take a 5-minute break away from your desk.\n3. " +
      (open[1]
        ? "Review “" + open[1].title + "” and decide how much time it needs."
        : "Check your progress and update the task in your planner.") +
      memory
    );
  }
  if (/memory|preference/.test(m))
    return w.memoryOn && w.memories.length
      ? "You’ve saved these preferences:\n\n" +
          w.memories.map((v) => "• " + v).join("\n")
      : "You can enable companion memory in Settings and choose which study preferences to save.";
  return "I can use your planner and habit check-ins to suggest what to work on. Try “Plan my study day”, “What should I prioritize?”, or “Review my habits”. Open-ended tutoring is available when Gemini is connected.";
}
export function Companion({
  w,
  account,
  config,
}: {
  w: Workspace;
  account: Account | null;
  config: Config;
}) {
  const online = !!account && config.gemini,
    [messages, setMessages] = useState<Message[]>([]),
    [input, setInput] = useState(""),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState(""),
    [sharePlanner, setSharePlanner] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages, busy]);
  async function send(value: string) {
    const content = value.trim();
    if (!content || busy) return;
    setBusy(true);
    setErr("");
    setInput("");
    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    try {
      let reply: string;
      if (online) {
        const r = await api(
          "/chat",
          {
            message: content,
            planner: sharePlanner
              ? w.tasks
                  .filter((t) => !t.done)
                  .sort(rank)
                  .slice(0, 5)
                  .map((t) => ({
                    title: t.title,
                    priority: t.priority,
                    due: t.due,
                  }))
              : [],
            history: messages
              .slice(-10)
              .map((m) => ({ ...m, content: m.content.slice(0, 4000) })),
            memories: w.memoryOn ? w.memories : [],
          },
          account!.token,
        );
        reply = r.reply;
      } else reply = localReply(content, w);
      setMessages([...next, { role: "assistant", content: reply }]);
    } catch (e) {
      setErr((e as Error).message);
      setInput(content);
      setMessages(messages);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Ask AURA</h1>
          <p>Your study companion, one conversation at a time.</p>
        </div>
      </div>
      <section className="panel chat-panel">
        <div className="card-head">
          <h2>
            <Sparkles size={18} />
            {online ? "Gemini companion" : "Workspace guide"}
          </h2>
          {messages.length > 0 && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setMessages([]);
                setErr("");
              }}
            >
              <Trash2 size={14} />
              Clear chat
            </button>
          )}
        </div>
        <div
          className="chat-history"
          ref={scroll}
          role="log"
          aria-live="polite"
        >
          {!messages.length && (
            <div className="chat-welcome">
              <Mark />
              <h2>How can I help you study?</h2>
              <p>
                {online
                  ? "Ask a question, review a concept, or get help planning a study session."
                  : "Explore a study plan, your next deadline, or the habits you’re building."}
              </p>
              <div className="prompt-list">
                {ideas.map(({ label, Icon }) => (
                  <button
                    className="secondary"
                    onClick={() => send(label)}
                    key={label}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={"message " + m.role}>
              <b>{m.role === "user" ? "You" : "AURA"}</b>
              <p>{m.content}</p>
            </div>
          ))}
          {busy && <p className="form-note">AURA is thinking…</p>}
        </div>
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
        <>
          {online && (
            <label className="context-choice">
              <input
                type="checkbox"
                checked={sharePlanner}
                onChange={(e) => setSharePlanner(e.target.checked)}
              />
              Include my next five open tasks
            </label>
          )}
        </>
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            aria-label="Message AURA"
            maxLength={4000}
            placeholder="Message AURA…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            className="primary"
            aria-label="Send message"
            disabled={!input.trim() || busy}
          >
            <ArrowUp size={17} />
          </button>
        </form>
        <p className="chat-note">
          <BookOpen size={13} />
          {online
            ? "Messages, recent chat, enabled memories, and selected tasks are sent to Google Gemini."
            : "Local guide · suggestions use your planner and habits on this device."}
        </p>
      </section>
    </>
  );
}
