import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleCheck,
  ArrowLeft,
  Flower2,
  Grid2X2,
  Orbit,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./style.css";
import { tiltCard } from "./motion";
import {
  Account,
  asDate,
  currentPage,
  day,
  dueLabel,
  Page,
  pages,
  rank,
  slug,
  Workspace,
} from "./model";
import { useWorkspace } from "./store";
import {
  Chart,
  CourseTag,
  Empty,
  habitGlyph,
  Mark,
  Modal,
  priorityList,
  SectionLink,
  StarField,
  Stats,
  TaskRow,
} from "./ui";
import { Editor, EditItem, HabitPage, Planner } from "./Planner";
import { FocusPage, useFocus } from "./Focus";
import { Planet } from "./Planet";
import { Settings, SignIn } from "./Account";
import { Welcome } from "./Welcome";
import { CheckIn } from "./CheckIn";
import { Companion } from "./Companion";

const navIcons = {
  Overview: Grid2X2,
  "Academic planner": CalendarDays,
  "Focus studio": Orbit,
  Habits: Flower2,
  Insights: ChartNoAxesColumnIncreasing,
  "Ask AURA": Sparkles,
  Settings: Settings2,
};
function Insights({ w }: { w: Workspace }) {
  const done = w.tasks.filter((t) => t.done).length;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Study insights</h1>
          <p>Your study time and progress across courses.</p>
        </div>
      </div>
      <div className="insights-grid">
        <Chart w={w} />
        <section className="panel">
          <div className="card-head">
            <h2>Task completion</h2>
            <CircleCheck size={18} />
          </div>
          <div className="progress-number">
            {Math.round((done / Math.max(w.tasks.length, 1)) * 100)}
            <small>%</small>
          </div>
          <div className="meter">
            <i
              style={{
                width: (done / Math.max(w.tasks.length, 1)) * 100 + "%",
              }}
            />
          </div>
          <p className="form-note">
            {done} of {w.tasks.length} tasks completed
          </p>
        </section>
      </div>
      <section className="panel">
        <div className="card-head">
          <h2>Course progress</h2>
        </div>
        {w.courseList.map((c) => {
          const tasks = w.tasks.filter((t) => t.course === c.id),
            n = tasks.filter((t) => t.done).length;
          return (
            <div className="course-progress" key={c.id}>
              <CourseTag course={c} />
              <span>{c.name}</span>
              <div className="meter">
                <i
                  style={{ width: (n / Math.max(1, tasks.length)) * 100 + "%" }}
                />
              </div>
              <small>
                {n} / {tasks.length} tasks
              </small>
            </div>
          );
        })}
        {!w.courseList.length && (
          <Empty>Add a course in the planner to see its progress.</Empty>
        )}
      </section>
    </>
  );
}
function App() {
  const [page, setPage] = useState<Page>(currentPage),
    [mobile, setMobile] = useState(false),
    [compact, setCompact] = useState(false),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState(""),
    [notifs, setNotifs] = useState(false),
    [auth, setAuth] = useState<null | "signin" | "signup">(null),
    [editor, edit] = useState<Editor | null>(null),
    [toast, setToast] = useState(""),
    [profile, setProfile] = useState(false);
  const toastId = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notice = (s: string) => {
    setToast(s);
    clearTimeout(toastId.current);
    toastId.current = setTimeout(() => setToast(""), 5000);
  };
  const store = useWorkspace(notice),
    { w, change, account } = store;
  const focus = useFocus(
    account ? "account-" + account.id : "device",
    change,
    notice,
  );
  const [today, setToday] = useState(day);
  useEffect(() => {
    const t = setInterval(() => setToday(day()), 15000);
    return () => clearInterval(t);
  }, []);
  const openSearch = () => {
    setQuery("");
    setSearch(true);
    setMobile(false);
  };
  function go(p: Page) {
    if (page !== p) location.hash = slug(p);
    setPage(p);
    setMobile(false);
    setSearch(false);
    setNotifs(false);
    setProfile(false);
    window.scrollTo({ top: 0 });
  }
  useEffect(() => {
    const route = () => {
      setPage(currentPage());
      setMobile(false);
      edit(null);
      setNotifs(false);
      setSearch(false);
      setProfile(false);
      window.scrollTo(0, 0);
    };
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        openSearch();
      }
      if (e.key === "Escape") setMobile(false);
    };
    window.addEventListener("hashchange", route);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("hashchange", route);
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    document.title = page + " · AURA";
    document.documentElement.classList.toggle("reduce", w.reducedMotion);
  }, [page, w.reducedMotion]);
  function toggleTask(id: string) {
    change((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }));
  }
  function toggleHabit(id: string) {
    change((s) => ({
      ...s,
      habits: s.habits.map((h) =>
        h.id === id
          ? {
              ...h,
              days: h.days.includes(day())
                ? h.days.filter((d) => d !== day())
                : [...h.days, day()],
            }
          : h,
      ),
    }));
  }
  function startFocus() {
    if (!focus.timer) focus.start(w.focusMinutes, "");
    go("Focus studio");
  }
  const initials = w.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
  const due = [...w.tasks].filter((t) => !t.done && t.due <= day(3)).sort(rank);
  const priority = priorityList(w);
  const nav = (p: Page) => {
    const I = navIcons[p];
    return (
      <button
        key={p}
        title={p}
        aria-current={p === page ? "page" : undefined}
        className={"nav-item" + (p === page ? " active" : "")}
        onClick={() => go(p)}
      >
        <I size={18} />
        <span>{p}</span>
        {p === "Focus studio" && focus.timer && <i className="live-dot" />}
      </button>
    );
  };
  const allResults = [
    ...pages.map((p) => ({ label: p, detail: "Page", action: () => go(p) })),
    ...w.tasks.map((t) => ({
      label: t.title,
      detail: "Task · " + dueLabel(t.due),
      action: () => {
        setSearch(false);
        edit({ type: "task", item: t });
      },
    })),
    ...w.courseList.map((c) => ({
      label: c.code + " · " + c.name,
      detail: "Course",
      action: () => {
        setSearch(false);
        edit({ type: "course", item: c });
      },
    })),
    ...w.habits.map((h) => ({
      label: h.title,
      detail: "Habit",
      action: () => {
        setSearch(false);
        edit({ type: "habit", item: h });
      },
    })),
  ]
    .filter((r) => r.label.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 12);
  const login = async (a: Account, initial?: Workspace) => {
    await store.login(a, initial);
    go("Overview");
    notice("Your personal workspace is ready.");
  };
  const logout = () => {
    store.logout();
    setProfile(false);
    go("Overview");
    notice("You’ve signed out of your account.");
  };
  if (store.loading || (!w.name && store.loadingConfig && page !== "Ask AURA"))
    return (
      <div className="loading">
        <Mark />
        Opening your workspace…
      </div>
    );
  if (!account && !w.name && page === "Ask AURA") {
    return (
      <main className="guest-chat">
        <button
          className="text-button guest-back"
          onClick={() => go("Overview")}
        >
          <ArrowLeft size={15} /> Open workspace
        </button>
        <Companion w={w} account={null} config={store.config} />
      </main>
    );
  }
  if (!account && !w.name) {
    return (
      <>
        <Welcome
          talk={() => go("Ask AURA")}
          start={store.startWorkspace}
          signIn={
            store.config.accounts
              ? (create) => setAuth(create ? "signup" : "signin")
              : undefined
          }
        />
        {auth && store.config.accounts && (
          <SignIn
            initialMode={auth}
            workspace={w}
            config={store.config}
            login={login}
            close={() => setAuth(null)}
          />
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </>
    );
  }
  return (
    <div
      className={
        "app" + (compact ? " compact" : "") + (mobile ? " menu-open" : "")
      }
    >
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      {mobile && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => go("Overview")}
          aria-label="AURA overview"
        >
          <Mark />
          <span>
            <b>AURA</b>
            <small>Student companion</small>
          </span>
        </button>
        <div className="nav-area">
          <span className="nav-label">Workspace</span>
          <nav aria-label="Workspace">{pages.slice(0, 5).map(nav)}</nav>
          <div className="nav-separator" />
          <span className="nav-label">Companion</span>
          {nav("Ask AURA")}
        </div>
        <div className="sidebar-bottom">
          {nav("Settings")}
          <button
            className="profile"
            onClick={() => {
              setProfile(true);
              setMobile(false);
            }}
          >
            <span className="avatar">{initials}</span>
            <span className="profile-name">
              <b>{w.name}</b>
              <small>
                {account ? "Synced workspace" : "Personal workspace"}
              </small>
            </span>
            <ChevronsUpDown size={14} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="crumb">
            <button
              className="icon-btn nav-toggle"
              aria-label="Toggle navigation"
              onClick={() =>
                window.innerWidth <= 760
                  ? setMobile(!mobile)
                  : setCompact(!compact)
              }
            >
              <PanelLeft size={18} />
            </button>
            <span className="top-sep" />
            <span className="workspace-crumb">Workspace</span>
            <span className="mobile-brand">AURA</span>
            <ChevronRight size={13} />
            <b>{page}</b>
          </div>
          <div className="header-actions">
            <button className="search-open" onClick={openSearch}>
              <Search size={15} />
              <span>Search workspace</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="bell"
              aria-label="Deadline reminders"
              onClick={() => setNotifs(true)}
            >
              <Bell size={18} />
              {!!due.length && <i />}
            </button>
          </div>
        </header>
        <main
          onPointerMove={tiltCard}
          id="main"
          tabIndex={-1}
          className="main-content"
          key={account?.id || "guest"}
        >
          <div
            hidden={page !== "Ask AURA"}
            className={page === "Ask AURA" ? "page-enter" : undefined}
          >
            <Companion
              w={w}
              account={account}
              config={store.config}
              active={page === "Ask AURA"}
            />
          </div>
          <div className="page-enter" key={page}>
            {page === "Overview" ? (
              <>
                <div className="page-heading overview-heading">
                  <div>
                    <h1>
                      Welcome, {w.name.split(" ")[0]}
                      <span className="greeting-dot">.</span>
                    </h1>
                    <p>Here’s what’s happening in your study space today.</p>
                  </div>
                  <div className="date-chip">
                    <CalendarDays size={14} />
                    {asDate(today).toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>
                <section className="hero">
                  <StarField />
                  <Planet reduced={w.reducedMotion} />
                  <div className="hero-copy">
                    <div className="kicker">
                      <span className="live-dot" />
                      AI study companion
                    </div>
                    <h2>
                      Ask away<span>.</span>
                    </h2>
                    <p>Turn a tricky question into a conversation.</p>
                    <div className="hero-actions">
                      <button
                        className="hero-btn"
                        onClick={() => go("Ask AURA")}
                      >
                        <Sparkles size={15} /> Talk to AURA
                      </button>
                    </div>
                  </div>
                </section>
                <Stats w={w} go={go} />
                <div className="dashboard-grid">
                  <section className="panel priorities">
                    <div className="card-head">
                      <div className="heading-count">
                        <h2>Today’s priorities</h2>
                        <span className="count">{priority.length}</span>
                      </div>
                      <button
                        className="subtle-button"
                        onClick={() => edit({ type: "task" })}
                      >
                        <Plus size={14} />
                        Add task
                      </button>
                    </div>
                    {priority.slice(0, 4).map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        course={w.courseList.find((c) => c.id === t.course)}
                        toggle={() => toggleTask(t.id)}
                        edit={() => edit({ type: "task", item: t })}
                        showDue={t.due < today}
                      />
                    ))}
                    {!priority.length && (
                      <Empty>
                        Your day is clear. Add a task when you’re ready.
                      </Empty>
                    )}
                    <div className="card-footer">
                      <SectionLink
                        label="Open academic planner"
                        onClick={() => go("Academic planner")}
                      />
                    </div>
                  </section>
                  <Chart w={w} />
                </div>
                <div className="dashboard-grid lower">
                  <section className="panel">
                    <div className="card-head">
                      <h2>Daily habits</h2>
                      <SectionLink
                        label="View all"
                        onClick={() => go("Habits")}
                      />
                    </div>
                    <div className="mini-habits">
                      {w.habits.slice(0, 3).map((h) => {
                        const I = habitGlyph[h.icon],
                          done = h.days.includes(day());
                        return (
                          <button
                            key={h.id}
                            aria-pressed={done}
                            onClick={() => toggleHabit(h.id)}
                            className={"mini-habit" + (done ? " done" : "")}
                          >
                            <I size={18} />
                            <span>{h.title}</span>
                            <i>{done && <Check size={12} />}</i>
                          </button>
                        );
                      })}
                      {!w.habits.length && (
                        <button
                          className="secondary"
                          onClick={() => edit({ type: "habit" })}
                        >
                          <Plus size={14} />
                          Add habit
                        </button>
                      )}
                    </div>
                  </section>
                  <button
                    className="panel companion-promo"
                    onClick={startFocus}
                  >
                    <div className="companion-orb">
                      <Orbit size={23} />
                    </div>
                    <div>
                      <h2>Focus studio</h2>
                      <p>
                        {focus.timer
                          ? "Return to your running session."
                          : "Start a " +
                            w.focusMinutes +
                            "-minute focus session."}
                      </p>
                    </div>
                    <ArrowUpRight size={17} />
                  </button>
                </div>
              </>
            ) : page === "Academic planner" ? (
              <Planner w={w} edit={edit} toggle={toggleTask} />
            ) : page === "Focus studio" ? (
              <FocusPage w={w} focus={focus} />
            ) : page === "Habits" ? (
              <>
                <HabitPage w={w} edit={edit} toggle={toggleHabit} />
                <CheckIn key={today} w={w} change={change} />
              </>
            ) : page === "Insights" ? (
              <Insights w={w} />
            ) : page === "Ask AURA" ? null : (
              <Settings
                w={w}
                change={change}
                account={account}
                auth={
                  store.config.accounts ? () => setAuth("signin") : undefined
                }
                logout={logout}
              />
            )}
          </div>
        </main>
      </div>
      {editor && (
        <EditItem
          editor={editor}
          w={w}
          change={change}
          close={() => edit(null)}
        />
      )}
      {search && (
        <Modal title="Search workspace" onClose={() => setSearch(false)} wide>
          <div className="search-field">
            <Search size={18} />
            <input
              autoFocus
              aria-label="Search pages, tasks, courses, and habits"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pages, tasks, courses, and habits…"
            />
          </div>
          <div className="search-results">
            {allResults.map((r, i) => (
              <button key={i} onClick={r.action}>
                <span>
                  {r.label}
                  <small>{r.detail}</small>
                </span>
                <ArrowUpRight size={15} />
              </button>
            ))}
            {!allResults.length && <Empty>No matches for “{query}”.</Empty>}
          </div>
        </Modal>
      )}
      {notifs && (
        <Modal title="Deadline reminders" onClose={() => setNotifs(false)}>
          <p className="form-note">
            Open tasks due within the next three days, including overdue work.
          </p>
          {due.map((t) => (
            <button
              className="reminder-row"
              key={t.id}
              onClick={() => {
                setNotifs(false);
                edit({ type: "task", item: t });
              }}
            >
              <CalendarDays size={17} />
              <span>
                <b>{t.title}</b>
                <small>{dueLabel(t.due)}</small>
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
          {!due.length && <Empty>You’re all caught up.</Empty>}
        </Modal>
      )}
      {profile && (
        <Modal title="Your workspace" onClose={() => setProfile(false)}>
          <div className="profile-overview">
            <span className="avatar">{initials}</span>
            <div>
              <h2>{w.name}</h2>
              <p>
                {account
                  ? account.username || account.email
                  : "Saved in this browser on this device"}
              </p>
            </div>
          </div>
          <div className="dialog-actions">
            <button className="secondary" onClick={() => go("Settings")}>
              Settings
            </button>
            {(account || store.config.accounts) && (
              <button
                className="primary"
                onClick={() => {
                  setProfile(false);
                  if (account) logout();
                  else setAuth("signin");
                }}
              >
                {account ? "Sign out" : "Sign in"}
              </button>
            )}
          </div>
        </Modal>
      )}
      {auth && store.config.accounts && (
        <SignIn
          initialMode={auth}
          workspace={w}
          config={store.config}
          login={login}
          close={() => setAuth(null)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button aria-label="Dismiss message" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
