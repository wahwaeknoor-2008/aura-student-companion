import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { day, type Workspace } from "./model";
import { type Change } from "./store";
import { loadBackup } from "./backup-format";
import { Modal } from "./ui";

export function WorkspaceBackup({
  workspace,
  change,
}: {
  workspace: Workspace;
  change: Change;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Workspace | null>(null);
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          { format: "aura-workspace", version: 1, workspace },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aura-workspace-" + day() + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="backup-controls">
      <div className="inline wrap">
        <button className="secondary" onClick={download}>
          <Download size={15} />
          Download backup
        </button>
        <button className="secondary" onClick={() => input.current?.click()}>
          <Upload size={15} />
          Restore backup
        </button>
      </div>
      <input
        hidden
        type="file"
        ref={input}
        accept=".json,application/json"
        aria-label="Workspace backup file"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            setError("");
            setPending(await loadBackup(file));
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      />
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      {pending && (
        <Modal
          title="Restore this workspace?"
          onClose={() => {
            if (!saving) setPending(null);
          }}
        >
          <p className="form-note">
            Replace your current workspace with the backup for {pending.name}?
            It contains {pending.tasks.length} tasks, {pending.habits.length}{" "}
            habits, and {pending.sessions.length} focus sessions.
          </p>
          <div className="dialog-actions">
            <button
              className="secondary"
              disabled={saving}
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                if (await change(() => pending)) setPending(null);
                setSaving(false);
              }}
            >
              Restore workspace
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
