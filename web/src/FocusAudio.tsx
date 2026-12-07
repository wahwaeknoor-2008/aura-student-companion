import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Pause, Play, Plus } from "lucide-react";
import { read } from "./store";

const library = {
  Ambient: [
    ["rain", "Steady rain"],
    ["surf", "Ocean waves"],
    ["birds", "Forest birds"],
    ["fire", "Fireplace"],
    ["pink-noise", "Pink noise"],
    ["brown-noise", "Brown noise"],
  ],
  "Classical piano": [
    ["bach-prelude", "Bach · Prelude in C major"],
    ["beethoven-elise", "Beethoven · Für Elise"],
    ["chopin-prelude", "Chopin · Prelude in A major"],
    ["mozart-andante", "Mozart · Sonata in A, opening theme"],
    ["satie-gymnopedie", "Satie · Gymnopédie No. 1"],
    ["schumann-scenes", "Schumann · Of Foreign Lands and People"],
  ],
} as const;
const preferenceKey = "aura.focus.audio.v1";
const defaultSettings = { track: "rain", volume: 40 };
function loadSettings() {
  const saved = read<Partial<typeof defaultSettings> | null>(
    preferenceKey,
    () => defaultSettings,
  );
  const track = Object.values(library)
    .flat()
    .find(([id]) => id === saved?.track)?.[0];
  const volume = saved?.volume;
  return {
    track: track ?? defaultSettings.track,
    volume:
      typeof volume === "number" && Number.isFinite(volume)
        ? Math.round(Math.max(0, Math.min(100, volume)))
        : defaultSettings.volume,
  };
}
type Phase = "idle" | "running" | "paused" | "finished";

export function FocusAudio({
  phase,
  sessionId,
}: {
  phase: Phase;
  sessionId?: string;
}) {
  const [settings, setSettings] = useState(loadSettings);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const graph = useRef<{ context: AudioContext; gain: GainNode } | null>(null);
  const intent = useRef(false);
  const version = useRef(0);
  const previous = useRef({ phase, sessionId });
  const prefs = useRef(settings);
  const stop = useCallback(() => {
    version.current++;
    intent.current = false;
    audio.current?.pause();
    setEnabled(false);
  }, []);

  const applyVolume = useCallback((value: number) => {
    const level = (value / 100) ** 1.5;
    if (graph.current) {
      const { context, gain } = graph.current;
      gain.gain.setTargetAtTime(level, context.currentTime, 0.015);
    } else if (audio.current) audio.current.volume = level;
  }, []);

  const play = useCallback(
    (track: string) => {
      const media = audio.current;
      if (!media) return;
      const attempt = ++version.current;
      intent.current = true;
      setEnabled(true);
      setError("");
      try {
        // Use a gain node where available, including browsers with hardware-only media volume.
        const Context =
          window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!graph.current && Context) {
          const context = new Context();
          try {
            const gain = context.createGain();
            gain.gain.value = (prefs.current.volume / 100) ** 1.5;
            context
              .createMediaElementSource(media)
              .connect(gain)
              .connect(context.destination);
            graph.current = { context, gain };
          } catch (cause) {
            void context.close().catch(() => {});
            throw cause;
          }
        }
        applyVolume(prefs.current.volume);
        const source = "/sounds/" + track + ".mp3";
        if (media.getAttribute("src") !== source || media.error)
          media.src = source;
        const resumed = graph.current?.context.resume();
        void Promise.all([resumed, media.play()]).catch(() => {
          if (attempt !== version.current) return;
          stop();
          setError("Sound couldn’t play. Press Play to try again.");
        });
      } catch {
        stop();
        setError("Audio is unavailable in this browser.");
      }
    },
    [applyVolume, stop],
  );

  function update(next: typeof settings) {
    prefs.current = next;
    setSettings(next);
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next));
    } catch {
      /* Playback still works without browser storage. */
    }
  }
  function changeVolume(value: number) {
    const volume = Math.min(100, Math.max(0, value));
    update({ ...prefs.current, volume });
    applyVolume(volume);
  }
  function selectTrack(track: string) {
    update({ ...prefs.current, track });
    setError("");
    if (intent.current && phase !== "paused") play(track);
  }

  useEffect(() => {
    const before = previous.current;
    previous.current = { phase, sessionId };
    if (
      phase === "finished" ||
      (before.sessionId && before.sessionId !== sessionId)
    )
      stop();
    else if (intent.current && phase === "paused") {
      version.current++;
      audio.current?.pause();
    } else if (
      intent.current &&
      before.phase === "paused" &&
      phase === "running"
    )
      play(prefs.current.track);
  }, [phase, sessionId, play, stop]);
  useEffect(() => {
    const media = audio.current;
    return () => {
      version.current++;
      intent.current = false;
      media?.pause();
      media?.removeAttribute("src");
      media?.load();
      void graph.current?.context.close().catch(() => {});
      graph.current = null;
    };
  }, []);

  return (
    <section className="timer-audio" aria-label="Timer sound controls">
      <audio
        ref={audio}
        preload="none"
        loop
        onError={() => {
          if (intent.current && audio.current?.error) {
            stop();
            setError("Couldn’t load this sound. Choose another or try again.");
          }
        }}
      />
      <div className="timer-sound-choice">
        <div className="sound-label">
          <label htmlFor="timer-sound">Timer sound</label>
          <a href="/sounds/credits.txt" target="_blank" rel="noreferrer">
            Sound credits
          </a>
        </div>
        <div className="timer-sound-picker">
          <button
            className="audio-toggle"
            type="button"
            disabled={phase === "finished"}
            aria-label={
              enabled
                ? "Turn sound off"
                : phase === "paused"
                  ? "Enable sound on resume"
                  : "Play timer sound"
            }
            aria-pressed={enabled}
            title={
              enabled
                ? "Turn sound off"
                : phase === "paused"
                  ? "Enable sound on resume"
                  : "Play timer sound"
            }
            onClick={() => {
              if (intent.current) stop();
              else if (phase === "paused") {
                intent.current = true;
                setEnabled(true);
                setError("");
              } else play(settings.track);
            }}
          >
            {enabled ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <select
            id="timer-sound"
            value={settings.track}
            onChange={(e) => selectTrack(e.target.value)}
          >
            {Object.entries(library).map(([group, tracks]) => (
              <optgroup label={group} key={group}>
                {tracks.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      <div className="timer-volume">
        <div className="volume-label">
          <label htmlFor="timer-volume">Volume</label>
          <output htmlFor="timer-volume">{settings.volume}%</output>
        </div>
        <div className="volume-controls">
          <button
            type="button"
            aria-label="Decrease volume"
            disabled={settings.volume === 0}
            onClick={() => changeVolume(settings.volume - 5)}
          >
            <Minus size={16} />
          </button>
          <input
            id="timer-volume"
            type="range"
            min="0"
            max="100"
            step="1"
            value={settings.volume}
            aria-valuetext={settings.volume + " percent"}
            onChange={(e) => changeVolume(e.target.valueAsNumber)}
          />
          <button
            type="button"
            aria-label="Increase volume"
            disabled={settings.volume === 100}
            onClick={() => changeVolume(settings.volume + 5)}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      {phase === "paused" && enabled && (
        <p className="audio-feedback" role="status">
          Sound will resume with the timer.
        </p>
      )}
      {error && (
        <p className="audio-feedback error-text" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
