import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Lightbulb,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { Account, api, Config, rank, Workspace } from "./model";
import { Mark } from "./ui";
import { VoiceInput } from "./VoiceInput";

type Message = { role: "user" | "assistant"; content: string };
const ideas = [
  { label: "Quiz me on photosynthesis", Icon: BookOpen },
  { label: "Explain compound interest", Icon: Lightbulb },
  { label: "I’m feeling overwhelmed", Icon: MessageCircle },
];
export function Companion({
  w,
  account,
  config,
  active = true,
}: {
  w: Workspace;
  account: Account | null;
  config: Config;
  active?: boolean;
}) {
  const gemini = !!account && config.gemini;
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [sharePlanner, setSharePlanner] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const liveUtterance = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    if (active && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages, busy, active]);
  useEffect(() => {
    if (!active) setSpeaking(null);
    return () => {
      if (liveUtterance.current) {
        window.speechSynthesis?.cancel();
        liveUtterance.current = null;
      }
    };
  }, [active]);
  function readAloud(message: string, i: number) {
    window.speechSynthesis.cancel();
    if (speaking === i) {
      setSpeaking(null);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(message);
    liveUtterance.current = utterance;
    utterance.onend = utterance.onerror = () => {
      if (liveUtterance.current === utterance) {
        setSpeaking(null);
        liveUtterance.current = null;
      }
    };
    setSpeaking(i);
    window.speechSynthesis.speak(utterance);
  }
  async function reply(history: Message[], content: string) {
    if (!content || pending.current) return;
    pending.current = true;
    setBusy(true);
    setErr("");
    setVoiceError("");
    setInput("");
    const next: Message[] = [...history, { role: "user", content }];
    setMessages(next);
    try {
      const r = await api(
        gemini ? "/chat" : "/tutor",
        {
          message: content,
          history: history
            .slice(-10)
            .map((m) => ({ ...m, content: m.content.slice(0, 4000) })),
          planner: sharePlanner
            ? w.tasks
                .filter((t) => !t.done)
                .sort(rank)
                .slice(0, 5)
                .map(({ title, priority, due }) => ({ title, priority, due }))
            : [],
          memories: w.memoryOn ? w.memories : [],
        },
        gemini ? account?.token : undefined,
      );
      if (typeof r.reply !== "string" || !r.reply.trim())
        throw new Error(
          "AURA couldn’t return an answer. Try sending your question again.",
        );
      setMessages([...next, { role: "assistant", content: r.reply }]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const failed = !!err && messages.at(-1)?.role === "user";
  const history = failed ? messages.slice(0, -1) : messages;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Ask AURA</h1>
          <p>Your AI study companion</p>
        </div>
      </div>
      <section className="panel chat-panel" aria-label="Conversation with AURA">
        <div className="card-head">
          <h2>
            <Sparkles size={18} />
            Conversation
          </h2>
          {messages.length > 0 && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                if (liveUtterance.current) window.speechSynthesis.cancel();
                setSpeaking(null);
                setMessages([]);
                setErr("");
                setVoiceError("");
                composer.current?.focus();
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
          aria-relevant="additions text"
        >
          {!messages.length && (
            <div className="chat-welcome">
              <Mark />
              <h2>What’s on your mind?</h2>
              <p>
                Bring a question from class, ask for a practice problem, or talk
                through a tough day.
              </p>
              <div className="prompt-list">
                {ideas.map(({ label, Icon }) => (
                  <button
                    className="secondary"
                    key={label}
                    onClick={() => reply([], label)}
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
              {m.role === "assistant" && "speechSynthesis" in window && (
                <button
                  className="text-button listen"
                  onClick={() => readAloud(m.content, i)}
                  aria-label={
                    speaking === i ? "Stop reading reply" : "Read reply aloud"
                  }
                >
                  {speaking === i ? (
                    <Square size={13} />
                  ) : (
                    <Volume2 size={13} />
                  )}{" "}
                  {speaking === i ? "Stop" : "Listen"}
                </button>
              )}
            </div>
          ))}
          {busy && (
            <p className="form-note thinking">
              <span className="live-dot" />
              AURA is thinking…{" "}
              {history.length === 0 && "The first reply may take a minute."}
            </p>
          )}
        </div>
        {err && (
          <div className="chat-error" role="alert">
            <p className="error-text">{err}</p>
            {failed && (
              <button
                className="text-button"
                onClick={() =>
                  reply(history, messages[messages.length - 1].content)
                }
              >
                <RefreshCw size={14} />
                Retry message
              </button>
            )}
          </div>
        )}
        {!!w.tasks.some((t) => !t.done) && (
          <label className="context-choice">
            <input
              type="checkbox"
              checked={sharePlanner}
              onChange={(e) => setSharePlanner(e.target.checked)}
            />
            Include my next five open tasks
          </label>
        )}
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            reply(history, input.trim());
          }}
        >
          <input
            ref={composer}
            aria-label="Message AURA"
            maxLength={4000}
            placeholder="Message AURA…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {active && !busy && (
            <VoiceInput
              append={(text) => {
                setInput((s) =>
                  [s.trimEnd(), text.trim()]
                    .filter(Boolean)
                    .join(" ")
                    .slice(0, 4000),
                );
                composer.current?.focus();
              }}
              onError={setVoiceError}
            />
          )}
          <button
            className="primary"
            aria-label="Send message"
            disabled={!input.trim() || busy}
          >
            <ArrowUp size={17} />
          </button>
        </form>
        {voiceError && (
          <p className="error-text" role="status">
            {voiceError}
          </p>
        )}
        <p className="chat-note">
          <BookOpen size={13} />
          {gemini
            ? "Google Gemini processes this conversation and any study context you include."
            : "AURA answers on its own server. Chat stays out of your saved workspace."}{" "}
          {("SpeechRecognition" in window ||
            "webkitSpeechRecognition" in window) &&
            "Dictation uses your browser’s speech service."}
        </p>
      </section>
    </>
  );
}
