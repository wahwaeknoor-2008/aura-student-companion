import { useState } from "react";
import { Battery, ChevronDown, ChevronUp, Heart, Trash2 } from "lucide-react";
import { asDate, day, Workspace } from "./model";
import { Change } from "./store";
import { Modal } from "./ui";

const energyLevels = ["Low", "Steady", "High"] as const;
export function CheckIn({ w, change }: { w: Workspace; change: Change }) {
  const entries = w.checkIns || [],
    today = day(),
    entry = entries.find((c) => c.date === today);
  const [energy, setEnergy] = useState(entry?.energy || "Steady"),
    [note, setNote] = useState(entry?.note || ""),
    [history, setHistory] = useState(false),
    [remove, setRemove] = useState(""),
    [saved, setSaved] = useState(false);
  async function save() {
    const ok = await change((s) => ({
      ...s,
      checkIns: [
        ...(s.checkIns || []).filter((c) => c.date !== today),
        { date: today, energy, note: note.trim() },
      ],
    }));
    setSaved(ok);
  }
  return (
    <section className="panel checkin">
      <div className="card-head">
        <h2>
          <Heart size={17} />
          Daily check-in
        </h2>
        <span className="muted-small">Optional</span>
      </div>
      <p className="form-note">
        How much energy do you have for studying today?
      </p>
      <div className="energy-levels">
        {energyLevels.map((value) => (
          <button
            key={value}
            className={energy === value ? "active" : ""}
            aria-pressed={energy === value}
            onClick={() => {
              setEnergy(value);
              setSaved(false);
            }}
          >
            <Battery size={15} />
            {value}
          </button>
        ))}
      </div>
      <label>
        Reflection
        <textarea
          value={note}
          rows={2}
          maxLength={800}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
          placeholder="Anything you want to remember about today?"
        />
      </label>
      <div className="card-head">
        <button className="secondary" onClick={save}>
          {saved
            ? "Check-in saved"
            : entry
              ? "Update check-in"
              : "Save check-in"}
        </button>
        {!!entries.length && (
          <button className="text-button" onClick={() => setHistory(!history)}>
            {history ? "Hide history" : "Check-in history"}
            {history ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      {history &&
        [...entries]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((c) => (
            <div className="memory-row" key={c.date}>
              <span>
                <b>
                  {asDate(c.date).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}{" "}
                  · {c.energy} energy
                </b>
                {c.note && <p>{c.note}</p>}
              </span>
              <button
                className="icon-btn"
                aria-label={"Delete check-in for " + c.date}
                onClick={() => setRemove(c.date)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
      {remove && (
        <Modal title="Delete this check-in?" onClose={() => setRemove("")}>
          <p className="form-note">
            This removes the energy rating and reflection for the selected day.
          </p>
          <div className="dialog-actions">
            <button className="secondary" onClick={() => setRemove("")}>
              Cancel
            </button>
            <button
              className="danger"
              onClick={async () => {
                if (
                  await change((s) => ({
                    ...s,
                    checkIns: (s.checkIns || []).filter(
                      (c) => c.date !== remove,
                    ),
                  }))
                ) {
                  if (remove === today) {
                    setNote("");
                    setEnergy("Steady");
                    setSaved(false);
                  }
                  setRemove("");
                }
              }}
            >
              Delete check-in
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
