export type Page =
  | "Overview"
  | "Academic planner"
  | "Focus studio"
  | "Habits"
  | "Insights"
  | "Ask AURA"
  | "Settings";
export const pages: Page[] = [
  "Overview",
  "Academic planner",
  "Focus studio",
  "Habits",
  "Insights",
  "Ask AURA",
  "Settings",
];
export const colors = [
  "violet",
  "teal",
  "amber",
  "blue",
  "rose",
  "lime",
] as const;
export type Color = (typeof colors)[number];
export const kinds = ["Assignment", "Exam", "Study", "Personal"] as const;
export const levels = ["High", "Medium", "Low"] as const;
export type Course = { id: string; name: string; code: string; color: Color };
export type Task = {
  id: string;
  title: string;
  course: string;
  kind: (typeof kinds)[number];
  priority: (typeof levels)[number];
  due: string;
  done: boolean;
};
export const habitIcons = ["book", "water", "walk", "leaf", "sun"] as const;
export type Habit = {
  id: string;
  title: string;
  icon: (typeof habitIcons)[number];
  days: string[];
};
export type Session = {
  id: string;
  date: string;
  minutes: number;
  task: string;
};
export type CheckInEntry = {
  date: string;
  energy: "Low" | "Steady" | "High";
  note: string;
};
export type Workspace = {
  checkIns?: CheckInEntry[];
  name: string;
  courseList: Course[];
  tasks: Task[];
  habits: Habit[];
  sessions: Session[];
  memories: string[];
  memoryOn: boolean;
  focusMinutes: number;
  reducedMotion: boolean;
};
export type Account = { token: string; email: string; id: number };
export type Config = { accounts: boolean; email: boolean; gemini: boolean };
export const uid = () => crypto.randomUUID();
export function day(offset = 0, base = new Date()) {
  const d = new Date(base);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const asDate = (key: string) => new Date(key + "T12:00:00");
export function dueLabel(key: string) {
  if (key === day()) return "Today";
  if (key === day(1)) return "Tomorrow";
  if (key === day(-1)) return "Yesterday";
  return asDate(key).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
export function duration(minutes: number) {
  const n = Math.round(minutes);
  return n >= 60
    ? Math.floor(n / 60) + "h" + (n % 60 ? " " + (n % 60) + "m" : "")
    : n + "m";
}
export const rank = (a: Task, b: Task) =>
  Number(a.done) - Number(b.done) ||
  a.due.localeCompare(b.due) ||
  levels.indexOf(a.priority) - levels.indexOf(b.priority) ||
  a.title.localeCompare(b.title);
export const thisWeek = () => day(-((new Date().getDay() + 6) % 7));
export function streak(w: Workspace) {
  const days = new Set(w.habits.flatMap((h) => h.days));
  let n = 0,
    offset = days.has(day()) ? 0 : -1;
  while (days.has(day(offset - n))) n++;
  return n;
}
export function blank(name: string): Workspace {
  return {
    name,
    courseList: [],
    tasks: [],
    habits: [],
    sessions: [],
    memories: [],
    memoryOn: false,
    focusMinutes: 25,
    reducedMotion: false,
  };
}
export function demo(): Workspace {
  const w = blank("Alex Morgan");
  const monday = asDate(thisWeek());
  w.courseList = [
    { id: "cs", name: "Computer Science", code: "CS 136", color: "violet" },
    { id: "math", name: "Calculus II", code: "MATH 138", color: "teal" },
    {
      id: "psy",
      name: "Intro to Psychology",
      code: "PSYCH 101",
      color: "amber",
    },
  ];
  w.tasks = [
    {
      id: "alg",
      title: "Finish algorithms problem set",
      course: "cs",
      kind: "Assignment",
      priority: "High",
      due: day(),
      done: false,
    },
    {
      id: "int",
      title: "Review integration techniques",
      course: "math",
      kind: "Study",
      priority: "Medium",
      due: day(),
      done: false,
    },
    {
      id: "psyread",
      title: "Read chapter 4 notes",
      course: "psy",
      kind: "Study",
      priority: "Low",
      due: day(),
      done: true,
    },
    {
      id: "exam",
      title: "Prepare for the calculus midterm",
      course: "math",
      kind: "Exam",
      priority: "High",
      due: day(2),
      done: false,
    },
    {
      id: "lab",
      title: "Submit lab reflection",
      course: "cs",
      kind: "Assignment",
      priority: "Medium",
      due: day(3),
      done: false,
    },
  ];
  w.habits = [
    {
      id: "read",
      title: "Read for 20 minutes",
      icon: "book",
      days: [day(-3), day(-2), day(-1)],
    },
    {
      id: "stretch",
      title: "Take a walk",
      icon: "walk",
      days: [day(-2), day(-1), day()],
    },
    { id: "water", title: "Stay hydrated", icon: "water", days: [day(-1)] },
  ];
  w.sessions = Array.from({ length: 14 }, (_, i) => ({
    id: "sample-" + i,
    date: day(i - 7, monday),
    minutes: [25, 50, 35, 65, 45, 20, 15, 35, 60, 40, 75, 50, 30, 25][i],
    task: ["Algorithms practice", "Calculus review", "Reading notes"][i % 3],
  })).filter((s) => s.date <= day());
  return w;
}
export const slug = (p: Page) => p.toLowerCase().replaceAll(" ", "-");
export function currentPage(): Page {
  return pages.find((p) => slug(p) === location.hash.slice(1)) || "Overview";
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export async function api(
  path: string,
  body?: unknown,
  token?: string,
  method?: string,
) {
  let response: Response;
  try {
    response = await fetch(base + path, {
      method: method || (body === undefined ? "GET" : "POST"),
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(path === "/chat" ? 70000 : 25000),
    });
  } catch {
    throw new Error(
      "Could not reach AURA. Check your connection and try again.",
    );
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      response.status,
      typeof data.detail === "string"
        ? data.detail
        : "AURA could not complete that request. Please check your entries.",
    );
  return data;
}
