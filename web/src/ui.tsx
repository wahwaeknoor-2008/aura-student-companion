import { useEffect, useRef, ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Droplets,
  Flame,
  Footprints,
  Leaf,
  ListTodo,
  Orbit,
  Sun,
  Target,
  X,
} from "lucide-react";
import {
  Course,
  Task,
  Workspace,
  day,
  asDate,
  duration,
  rank,
  thisWeek,
  streak,
  Page,
} from "./model";
import { useState } from "react";
export const habitGlyph = {
  book: BookOpen,
  water: Droplets,
  walk: Footprints,
  leaf: Leaf,
  sun: Sun,
};
export function Mark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Orbit />
    </span>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const previous = document.activeElement as HTMLElement;
    d.showModal();
    return () => {
      d.close();
      previous?.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={"dialog" + (wide ? " wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current!.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
      aria-label={title}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button
          className="icon-btn"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
export function CourseTag({ course }: { course?: Course }) {
  return (
    <span className={"course-tag tone-" + (course?.color || "blue")}>
      <i />
      {course?.code || "Personal"}
    </span>
  );
}
export function TaskRow({
  task,
  course,
  toggle,
  edit,
  showDue = false,
}: {
  task: Task;
  course?: Course;
  toggle: () => void;
  edit: () => void;
  showDue?: boolean;
}) {
  const date = asDate(task.due);
  return (
    <div className={"task-row" + (task.done ? " completed" : "")}>
      <button
        className="check"
        role="checkbox"
        aria-checked={task.done}
        aria-label={"Complete " + task.title}
        onClick={toggle}
      >
        {task.done && <Check size={14} />}
      </button>
      <button className="task-body" onClick={edit}>
        <strong>{task.title}</strong>
        <span>
          <CourseTag course={course} />
          <small>·</small>
          {showDue
            ? date.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })
            : task.kind}
        </span>
      </button>
      <span className={"priority " + task.priority.toLowerCase()}>
        <i />
        {task.priority}
      </span>
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
export function Stats({ w, go }: { w: Workspace; go: (p: Page) => void }) {
  const today = w.tasks.filter((t) => t.due === day()),
    minutes = w.sessions
      .filter((s) => s.date >= thisWeek() && s.date <= day())
      .reduce((a, b) => a + b.minutes, 0);
  const items = [
    {
      I: Target,
      label: "Focus time",
      v: duration(minutes),
      sub: "this week",
      color: "violet",
      page: "Focus studio",
    },
    {
      I: ListTodo,
      label: "Daily tasks",
      v: today.filter((t) => t.done).length,
      extra: " / " + today.length,
      sub: "completed",
      color: "teal",
      page: "Academic planner",
    },
    {
      I: Flame,
      label: "Habit streak",
      v: streak(w),
      extra: streak(w) === 1 ? " day" : " days",
      sub: "in a row",
      color: "amber",
      page: "Habits",
    },
  ];
  return (
    <div className="stats">
      {items.map(({ I, label, v, extra, sub, color, page }) => (
        <button
          className="stat-card panel"
          key={label}
          onClick={() => go(page as Page)}
        >
          <div className={"stat-icon tone-" + color}>
            <I size={20} />
          </div>
          <div>
            <span className="stat-label">{label}</span>
            <div className="stat-value">
              {v}
              {extra && <span>{extra}</span>} <small>{sub}</small>
            </div>
          </div>
          <ArrowUpRight className="stat-arrow" size={14} />
        </button>
      ))}
    </div>
  );
}
export function Chart({ w }: { w: Workspace }) {
  const [week, setWeek] = useState(0),
    [selected, select] = useState<number | null>(null);
  const monday = asDate(day(week * 7, asDate(thisWeek())));
  const bars = Array.from({ length: 7 }, (_, i) => {
    const d = day(i, monday);
    return {
      date: d,
      minutes: w.sessions
        .filter((s) => s.date === d)
        .reduce((a, v) => a + v.minutes, 0),
    };
  });
  const peak = Math.max(
      60,
      Math.ceil(Math.max(...bars.map((b) => b.minutes)) / 30) * 30,
    ),
    sum = bars.reduce((a, b) => a + b.minutes, 0);
  return (
    <section className="panel chart-card">
      <div className="card-head">
        <h2>Study activity</h2>
        <select
          className="small-select"
          value={week}
          aria-label="Study activity week"
          onChange={(e) => {
            setWeek(+e.target.value);
            select(null);
          }}
        >
          <option value="0">This week</option>
          <option value="-1">Last week</option>
        </select>
      </div>
      <div className="chart-summary">
        <strong>
          {duration(selected === null ? sum : bars[selected].minutes)}
        </strong>
        <span>
          {selected === null
            ? "total focus time"
            : asDate(bars[selected].date).toLocaleDateString(undefined, {
                weekday: "long",
              })}
        </span>
      </div>
      <div className="chart">
        <div className="axis">
          {[peak, peak / 2, 0].map((n) => (
            <span key={n}>{n}m</span>
          ))}
        </div>
        <div className="bars">
          {bars.map((b, i) => (
            <button
              key={b.date}
              onClick={() => select(i === selected ? null : i)}
              aria-label={
                asDate(b.date).toLocaleDateString(undefined, {
                  weekday: "long",
                }) +
                " " +
                duration(b.minutes)
              }
              aria-pressed={i === selected}
              title={duration(b.minutes)}
              className={
                "bar-col" +
                (b.date === day() ? " today" : "") +
                (i === selected ? " selected" : "")
              }
            >
              <span className="bar-space">
                <i
                  style={{
                    height: Math.max(2, (b.minutes / peak) * 100) + "%",
                  }}
                />
              </span>
              <span className="bar-day">
                {["M", "T", "W", "T", "F", "S", "S"][i]}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
export function priorityList(w: Workspace) {
  return [...w.tasks]
    .filter((t) => t.due === day() || (!t.done && t.due < day()))
    .sort(rank);
}
export function StarField() {
  return (
    <div className="starfield" aria-hidden="true">
      {Array.from({ length: 74 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 83.7) % 100) + "%",
            top: ((i * i * 7.73 + 11 * i) % 100) + "%",
            opacity: 0.18 + (i % 7) * 0.09,
            width: i % 7 === 0 ? 2 : 1,
            height: i % 7 === 0 ? 2 : 1,
          }}
        />
      ))}
    </div>
  );
}
export function SectionLink({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button className="text-button" onClick={onClick}>
      {label}
      <ChevronRight size={14} />
    </button>
  );
}
