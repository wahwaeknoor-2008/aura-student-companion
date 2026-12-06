import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Layers,
  Plus,
  Trash2,
} from "lucide-react";
import {
  asDate,
  colors,
  Course,
  day,
  habitIcons,
  Habit,
  kinds,
  levels,
  rank,
  Task,
  thisWeek,
  uid,
  Workspace,
} from "./model";
import { Change } from "./store";
import { Empty, habitGlyph, Modal, TaskRow } from "./ui";

export type Editor =
  | { type: "task"; item?: Task; due?: string }
  | { type: "course"; item?: Course }
  | { type: "habit"; item?: Habit };
export function EditItem({
  editor,
  w,
  change,
  close,
}: {
  editor: Editor;
  w: Workspace;
  change: Change;
  close: () => void;
}) {
  const existing = !!editor.item,
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false);
  const item = editor.item;
  const [name, setName] = useState(
    item ? ("title" in item ? item.title : item.name) : "",
  );
  const t = editor.type === "task" ? editor.item : undefined,
    c = editor.type === "course" ? editor.item : undefined,
    h = editor.type === "habit" ? editor.item : undefined;
  const [course, setCourse] = useState(t?.course || ""),
    [kind, setKind] = useState<Task["kind"]>(t?.kind || "Assignment"),
    [priority, setPriority] = useState<Task["priority"]>(
      t?.priority || "Medium",
    ),
    [date, setDate] = useState(
      t?.due || (editor.type === "task" && editor.due) || day(),
    );
  const [code, setCode] = useState(c?.code || ""),
    [color, setColor] = useState<Course["color"]>(c?.color || "violet"),
    [icon, setIcon] = useState<Habit["icon"]>(h?.icon || "book");
  async function save(remove = false) {
    if (
      busy ||
      (!remove && !name.trim()) ||
      (!remove && editor.type === "course" && !code.trim())
    )
      return;
    setBusy(true);
    const ok = await change((state) => {
      const id = item?.id || uid();
      if (editor.type === "task") {
        const next = {
          id,
          title: name.trim(),
          course,
          kind,
          priority,
          due: date,
          done: state.tasks.find((t) => t.id === id)?.done || false,
        };
        return {
          ...state,
          tasks: [
            ...state.tasks.filter((t) => t.id !== id),
            ...(remove ? [] : [next]),
          ],
        };
      }
      if (editor.type === "course") {
        const next = { id, name: name.trim(), code: code.trim(), color };
        return {
          ...state,
          courseList: [
            ...state.courseList.filter((c) => c.id !== id),
            ...(remove ? [] : [next]),
          ],
          tasks: remove
            ? state.tasks.map((t) =>
                t.course === id ? { ...t, course: "" } : t,
              )
            : state.tasks,
        };
      }
      const next = {
        id,
        title: name.trim(),
        icon,
        days: state.habits.find((h) => h.id === id)?.days || [],
      };
      return {
        ...state,
        habits: [
          ...state.habits.filter((h) => h.id !== id),
          ...(remove ? [] : [next]),
        ],
      };
    });
    setBusy(false);
    if (ok) close();
  }
  return (
    <Modal title={(existing ? "Edit " : "Add ") + editor.type} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label>
          {editor.type === "task"
            ? "Task title"
            : editor.type === "course"
              ? "Course name"
              : "Habit name"}
          <input
            autoFocus
            required
            maxLength={
              editor.type === "course"
                ? 80
                : editor.type === "habit"
                  ? 100
                  : 180
            }
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              editor.type === "task"
                ? "What needs to get done?"
                : editor.type === "course"
                  ? "e.g. Introduction to Psychology"
                  : "e.g. Review my lecture notes"
            }
          />
        </label>
        {editor.type === "task" && (
          <>
            <label>
              Course
              <select
                aria-label="Course"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
              >
                <option value="">Personal</option>
                {w.courseList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label>
                Type
                <select
                  aria-label="Type"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Task["kind"])}
                >
                  {kinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  aria-label="Priority"
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as Task["priority"])
                  }
                >
                  {levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Due date
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </>
        )}
        {editor.type === "course" && (
          <>
            <label>
              Course code
              <input
                value={code}
                required
                maxLength={20}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. CS 136"
              />
            </label>
            <fieldset>
              <legend>Course color</legend>
              <div className="swatches">
                {colors.map((key) => (
                  <button
                    type="button"
                    aria-label={key}
                    aria-pressed={color === key}
                    key={key}
                    className={"swatch tone-" + key}
                    onClick={() => setColor(key)}
                  >
                    {color === key && <Check size={16} />}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {editor.type === "habit" && (
          <fieldset>
            <legend>Habit icon</legend>
            <div className="swatches">
              {habitIcons.map((key) => {
                const I = habitGlyph[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className={"choice-icon" + (icon === key ? " on" : "")}
                    onClick={() => setIcon(key)}
                    aria-pressed={icon === key}
                    aria-label={key}
                  >
                    <I size={20} />
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        {confirm && (
          <p className="form-note">
            Delete this {editor.type}?{" "}
            {editor.type === "course"
              ? "Its tasks will move to Personal."
              : "This will remove its saved record."}
          </p>
        )}
        <div className="dialog-actions">
          {existing && (
            <button
              type="button"
              disabled={busy}
              className="danger"
              onClick={() => (confirm ? save(true) : setConfirm(true))}
            >
              <Trash2 size={15} />
              {confirm ? "Confirm delete" : "Delete"}
            </button>
          )}
          <button className="primary" disabled={busy || !name.trim()}>
            {existing ? "Save changes" : "Add " + editor.type}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Planner({
  w,
  edit,
  toggle,
}: {
  w: Workspace;
  edit: (e: Editor) => void;
  toggle: (id: string) => void;
}) {
  const [tab, setTab] = useState("Tasks"),
    [status, setStatus] = useState("All"),
    [course, setCourse] = useState(""),
    [week, setWeek] = useState(0),
    [date, setDate] = useState("");
  const monday = asDate(day(week * 7, asDate(thisWeek())));
  const filtered = [...w.tasks]
    .filter(
      (t) =>
        (!date || t.due === date) &&
        (!course || t.course === course) &&
        (status === "All" || (status === "Completed" ? t.done : !t.done)),
    )
    .sort(rank);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Academic planner</h1>
          <p>Your courses, assignments, and upcoming deadlines.</p>
        </div>
        <button
          className="primary"
          onClick={() =>
            edit(
              tab === "Courses"
                ? { type: "course" }
                : { type: "task", due: date || day() },
            )
          }
        >
          <Plus size={16} /> Add {tab === "Courses" ? "course" : "task"}
        </button>
      </div>
      <div className="tabs">
        {["Tasks", "Courses"].map((t, i) => {
          const I = i ? GraduationCap : Layers;
          return (
            <button
              className={tab === t ? "active" : ""}
              key={t}
              onClick={() => setTab(t)}
            >
              <I size={16} />
              {t}
            </button>
          );
        })}
      </div>
      {tab === "Tasks" ? (
        <>
          <section className="panel week-panel">
            <div className="card-head">
              <h2>
                <CalendarDays size={18} />{" "}
                {monday.toLocaleDateString(undefined, {
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              <div className="inline">
                <button
                  className="icon-btn"
                  aria-label="Previous week"
                  onClick={() => {
                    setWeek(week - 1);
                    setDate("");
                  }}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setWeek(0);
                    setDate(day());
                  }}
                >
                  Today
                </button>
                <button
                  className="icon-btn"
                  aria-label="Next week"
                  onClick={() => {
                    setWeek(week + 1);
                    setDate("");
                  }}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
            <div className="week-grid">
              {Array.from({ length: 7 }, (_, i) => {
                const d = day(i, monday);
                return (
                  <button
                    key={d}
                    aria-pressed={d === date}
                    className={
                      (d === day() ? "is-today " : "") +
                      (d === date ? "active" : "")
                    }
                    onClick={() => setDate(d === date ? "" : d)}
                  >
                    <small>
                      {asDate(d).toLocaleDateString("en", { weekday: "short" })}
                    </small>
                    <strong>{asDate(d).getDate()}</strong>
                    <i
                      className={
                        w.tasks.some((t) => t.due === d) ? "has-task" : ""
                      }
                    />
                  </button>
                );
              })}
            </div>
          </section>
          <section className="panel">
            <div className="card-head wrap">
              <h2>
                {date
                  ? asDate(date).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })
                  : "All tasks"}{" "}
                <span className="count">{filtered.length}</span>
              </h2>
              <div className="inline wrap">
                {date && (
                  <button className="text-button" onClick={() => setDate("")}>
                    All dates
                  </button>
                )}
                <select
                  className="small-select"
                  value={course}
                  aria-label="Filter by course"
                  onChange={(e) => setCourse(e.target.value)}
                >
                  <option value="">All courses</option>
                  {w.courseList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <select
                  className="small-select"
                  aria-label="Task status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {["All", "Open", "Completed"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
            </div>
            {filtered.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                course={w.courseList.find((c) => c.id === t.course)}
                toggle={() => toggle(t.id)}
                edit={() => edit({ type: "task", item: t })}
                showDue
              />
            ))}
            {!filtered.length && (
              <Empty>
                No tasks match this view. Add a task or change the filters.
              </Empty>
            )}
          </section>
        </>
      ) : (
        <div className="course-grid">
          {w.courseList.map((c) => (
            <button
              className="panel course-card"
              key={c.id}
              onClick={() => edit({ type: "course", item: c })}
            >
              <div className={"stat-icon tone-" + c.color}>
                <BookOpen size={22} />
              </div>
              <span>{c.code}</span>
              <h2>{c.name}</h2>
              <p>
                {w.tasks.filter((t) => t.course === c.id && !t.done).length}{" "}
                open tasks
              </p>
            </button>
          ))}
          {!w.courseList.length && (
            <Empty>Add your first course to organize your assignments.</Empty>
          )}
        </div>
      )}
    </>
  );
}
export function HabitPage({
  w,
  edit,
  toggle,
}: {
  w: Workspace;
  edit: (e: Editor) => void;
  toggle: (id: string) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Daily habits</h1>
          <p>Build a routine one small check-in at a time.</p>
        </div>
        <button className="primary" onClick={() => edit({ type: "habit" })}>
          <Plus size={16} />
          Add habit
        </button>
      </div>
      <div className="habit-grid">
        {w.habits.map((h) => {
          const I = habitGlyph[h.icon],
            yes = h.days.includes(day());
          return (
            <section className="panel habit-card" key={h.id}>
              <div className="card-head">
                <div className="stat-icon tone-teal">
                  <I size={21} />
                </div>
                <button
                  className="text-button"
                  onClick={() => edit({ type: "habit", item: h })}
                >
                  Edit
                </button>
              </div>
              <h2>{h.title}</h2>
              <p>Last seven days</p>
              <div className="habit-week">
                {Array.from({ length: 7 }, (_, i) => {
                  const d = day(i - 6);
                  return (
                    <div key={d}>
                      <span className={h.days.includes(d) ? "checked" : ""}>
                        {h.days.includes(d) ? (
                          <Check size={15} />
                        ) : (
                          asDate(d).getDate()
                        )}
                      </span>
                      <small>
                        {asDate(d).toLocaleDateString("en", {
                          weekday: "narrow",
                        })}
                      </small>
                    </div>
                  );
                })}
              </div>
              <button
                className={yes ? "secondary" : "primary"}
                onClick={() => toggle(h.id)}
              >
                <Check size={16} />
                {yes ? "Checked in today" : "Check in today"}
              </button>
            </section>
          );
        })}
        {!w.habits.length && (
          <Empty>Add a daily habit to start tracking your routine.</Empty>
        )}
      </div>
    </>
  );
}
