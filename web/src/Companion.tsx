import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowUp, RefreshCw, Square, Trash2, Volume2 } from "lucide-react";
import { Account, api, ApiError, Config, day, rank, Workspace } from "./model";
import type { ChatUpdate } from "./chatStream";
import { VoiceInput } from "./VoiceInput";

const StudyAnswer = lazy(() =>
  import("./StudyAnswer").catch(() => ({
    default: ({ text }: { text: string }) => (
      <div className="study-answer">
        <p>{text}</p>
      </div>
    ),
  })),
);

type Message = { role: "user" | "assistant"; content: string };
const ideas = [
  "Why does bread rise?",
  "Help me brainstorm a story.",
  "Quiz me on space.",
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
  const composer = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<AbortController | null>(null);
  const followReplies = useRef(true);
  const [partial, setPartial] = useState("");
  const [status, setStatus] = useState("");
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  const voiceSession = useRef(0);
  const liveUtterance = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    if (active && scroll.current && followReplies.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages, busy, active, partial, status]);
  useEffect(() => {
    if (!active) setSpeaking(null);
    return () => {
      voiceSession.current++;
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
    const spoken = message
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "$1 over $2")
      .replace(/\^2\b/g, " squared ")
      .replace(/\^3\b/g, " cubed ")
      .replace(/\\(?:times|cdot)\b/g, " times ")
      .replace(/\\div\b/g, " divided by ")
      .replace(/[$*`#]/g, "")
      .replace(/\\[()[\]]/g, "");
    const utterance = new SpeechSynthesisUtterance(spoken);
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
    const controller = new AbortController();
    pending.current = controller;
    followReplies.current = true;
    setPartial("");
    setStatus("Connecting to AURA…");
    setBusy(true);
    setErr("");
    setVoiceError("");
    setInput("");
    const next: Message[] = [...history, { role: "user", content }];
    setMessages(next);
    try {
      const body = {
        message: content,
        local_date: sharePlanner ? day() : undefined,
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
      };
      const update = (event: ChatUpdate) => {
        if (controller.signal.aborted) return;
        if (event.type === "delta") setPartial((text) => text + event.text);
        else {
          const labels = {
            waiting:
              "Your question is queued. AURA is finishing another reply…",
            starting: "Starting the chat model…",
            preparing: "Reading your question…",
          };
          setStatus(labels[event.stage]);
        }
      };
      const options = { signal: controller.signal, update };
      let r;
      if (gemini) {
        try {
          r = await api("/chat", body, account?.token, undefined, options);
        } catch (error) {
          if (
            controller.signal.aborted ||
            (error instanceof ApiError && error.status < 500)
          )
            throw error;
          setStatus("Connecting to AURA’s built-in model…");
          r = await api("/tutor", body, undefined, undefined, options);
        }
      } else {
        r = await api("/tutor", body, undefined, undefined, options);
      }
      if (typeof r.reply !== "string" || !r.reply.trim())
        throw new Error(
          "AURA couldn’t return an answer. Try sending your question again.",
        );
      if (controller.signal.aborted) return;
      setPartial("");
      setMessages([...next, { role: "assistant", content: r.reply }]);
      return r.reply as string;
    } catch (e) {
      if (!controller.signal.aborted) setErr((e as Error).message);
    } finally {
      pending.current = null;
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
          <p>Ask a question, brainstorm an idea, or talk something through.</p>
        </div>
      </div>
      <section
        className={"panel chat-panel" + (!messages.length ? " new-chat" : "")}
        aria-label="Conversation with AURA"
      >
        <div className="card-head">
          {messages.length > 0 && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                if (liveUtterance.current) window.speechSynthesis.cancel();
                setSpeaking(null);
                setMessages([]);
                setPartial("");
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
          onScroll={(e) => {
            const log = e.currentTarget;
            followReplies.current =
              log.scrollHeight - log.scrollTop - log.clientHeight < 42;
          }}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {messages.map((m, i) => (
            <div key={i} className={"message " + m.role}>
              <b>{m.role === "user" ? "You" : "AURA"}</b>
              {m.role === "assistant" ? (
                <Suspense fallback={<p>{m.content}</p>}>
                  <StudyAnswer text={m.content} />
                </Suspense>
              ) : (
                <p>{m.content}</p>
              )}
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
          {partial && (
            <div className="message assistant" aria-live="off">
              <b>AURA</b>
              <p className="streaming-answer">{partial}</p>
            </div>
          )}
          {busy && !partial && (
            <p className="form-note thinking" role="status">
              <span className="live-dot" /> {status}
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
        {!messages.length && (
          <h2 className="question-heading">Your question</h2>
        )}
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            reply(history, input.trim());
          }}
        >
          <textarea
            rows={2}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            ref={composer}
            aria-label="Message AURA"
            maxLength={4000}
            placeholder={
              messages.length ? "Ask a follow-up…" : "Ask AURA anything…"
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {active && !busy && (
            <VoiceInput
              draft={!!input.trim()}
              onStart={() => {
                if (liveUtterance.current) window.speechSynthesis.cancel();
                setSpeaking(null);
              }}
              onTranscript={async (text) => {
                if (input.trim()) {
                  setInput((s) => (s.trimEnd() + " " + text).slice(0, 4000));
                  composer.current?.focus();
                  return;
                }
                const at = voiceSession.current;
                const answer = await reply(history, text.slice(0, 4000));
                if (
                  answer &&
                  at === voiceSession.current &&
                  document.visibilityState === "visible" &&
                  "speechSynthesis" in window
                )
                  readAloud(answer, history.length + 1);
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
        {!messages.length && (
          <div className="prompt-list">
            {ideas.map((question) => (
              <button
                className="text-button"
                key={question}
                onClick={() => reply(history, question)}
              >
                {question}
              </button>
            ))}
          </div>
        )}
        {voiceError && (
          <p className="error-text" role="status">
            {voiceError}
          </p>
        )}
        <details className="chat-details">
          <summary>About this chat</summary>
          <p className="chat-note">
            {gemini
              ? "Google Gemini processes this conversation and any study context you include. AURA’s built-in model can also answer if Gemini is unavailable."
              : "AURA answers on its own server. Chat stays out of your saved workspace."}{" "}
            {("SpeechRecognition" in window ||
              "webkitSpeechRecognition" in window) &&
              "Speak sends your question through your browser’s speech service and reads AURA’s reply aloud. With a draft open, it adds words to the draft."}
          </p>
        </details>
      </section>
    </>
  );
}
