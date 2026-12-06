import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";

type Recognition = {
  lang: string;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
  stop(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function VoiceInput({
  draft,
  onStart,
  onTranscript,
  onError,
}: {
  draft: boolean;
  onStart: () => void;
  onTranscript: (text: string) => void;
  onError: (text: string) => void;
}) {
  const running = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const browser = window as SpeechWindow;
  const Engine = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  useEffect(
    () => () => {
      if (running.current) {
        running.current.onend =
          running.current.onerror =
          running.current.onresult =
            null;
        running.current.abort();
      }
    },
    [],
  );
  function toggle() {
    if (running.current) {
      running.current.stop();
      return;
    }
    if (!Engine) return;
    const mic = new Engine();
    mic.lang = navigator.language;
    mic.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ");
      if (text.trim()) onTranscript(text.trim());
    };
    mic.onerror = (e) => {
      if (e.error === "aborted") return;
      onError(
        e.error === "not-allowed"
          ? "Microphone access is off. Allow it in your browser, or type your message."
          : e.error === "no-speech"
            ? "I didn’t hear anything. Tap the microphone to try again."
            : "Your browser couldn’t transcribe that. You can try again or type your message.",
      );
    };
    mic.onend = () => {
      setListening(false);
      running.current = null;
    };
    try {
      onError("");
      onStart();
      mic.start();
      running.current = mic;
      setListening(true);
    } catch {
      onError(
        "The microphone couldn’t start. Check your browser’s microphone permissions.",
      );
    }
  }
  if (!Engine) return null;
  return (
    <button
      type="button"
      className={"icon-btn voice-button" + (listening ? " listening" : "")}
      aria-label={
        listening
          ? "Finish speaking"
          : draft
            ? "Dictate into draft"
            : "Ask by voice"
      }
      title={
        listening
          ? "Finish speaking"
          : draft
            ? "Add spoken words to your draft"
            : "Send a spoken question and hear AURA’s answer"
      }
      aria-pressed={listening}
      onClick={toggle}
    >
      {listening ? <MicOff size={18} /> : <Mic size={18} />}
      <span>{listening ? "Finish" : draft ? "Dictate" : "Speak"}</span>
    </button>
  );
}
