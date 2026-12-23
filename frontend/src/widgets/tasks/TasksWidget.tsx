import { useEffect, useRef, useState } from "react";

import { fetchTasks, setTaskCompleted, setTaskDeadline } from "../../api/client";
import type { Task } from "../../types";
import { addDays, dayKey } from "../calendar/dates";
import common from "../common.module.css";
import TaskRow from "./TaskRow";
import TasksPanel from "./TasksPanel";
import { isLate, todayKey, todayTasks } from "./tasks";

// The widget shows Today only: what to do today, the late tasks first. Everything else is in the
// panel, opened by the "All" button or by a task's title.

// How long a checked task stays on screen, crossed out, before it leaves the list.
const UNDO_DELAY_MS = 3000;
// A task placed by the AI, or added on the iPhone, shows up within a minute. Reminders is read on
// this Mac, without the network: a few milliseconds of work for the server.
const REFRESH_MS = 60_000;
// Coming back to the window right after a reload asks for nothing more.
const MIN_GAP_MS = 5_000;

// The panel, when open: the task clicked to open it, or null for the "All" button.
type Opened = { task: Task | null };

// A change made here, and when Reminders confirmed it. Infinity: not confirmed yet.
type Mark = { completed?: boolean; deadline?: string | null; at: number };

export default function TasksWidget() {
  // Every task, not only today's: the panel reads this same list, so both always agree.
  const [tasks, setTasks] = useState<Task[] | null>(null); // null: never loaded yet
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);

  // Kept between displays without causing one: refs, not states.
  const timers = useRef(new Map<string, number>()); // one timer per checked task waiting to leave
  const marks = useRef(new Map<string, Mark>());
  const loading = useRef(false); // a reload is on its way: never two at once
  const lastStart = useRef(0);

  // Every task again, on opening, every minute, and on coming back to the window.
  useEffect(() => {
    function reload() {
      if (loading.current || Date.now() - lastStart.current < MIN_GAP_MS) return;
      loading.current = true;
      const started = Date.now();
      lastStart.current = started;
      fetchTasks()
        .then((fresh) => {
          // A change confirmed before this reload left is already in its answer: forgotten.
          // One confirmed after, or still on its way, may be missing from it: it wins over the
          // answer, so a task just checked never comes back unchecked.
          for (const [id, mark] of marks.current) {
            if (mark.at <= started) marks.current.delete(id);
          }
          setTasks((current) => {
            const merged = fresh.map((task) => {
              const mark = marks.current.get(task.id);
              return mark ? { ...task, ...withoutAt(mark) } : task;
            });
            // The server gives the tasks not done only: a task checked a moment ago is missing from
            // its answer. Still waiting to leave, it stays, crossed out, at its place, to be unchecked.
            (current ?? []).forEach((task, index) => {
              if (timers.current.has(task.id) && !merged.some((other) => other.id === task.id)) {
                merged.splice(Math.min(index, merged.length), 0, task);
              }
            });
            return merged;
          });
          setOffline(false);
        })
        // The tasks already shown stay: only the first load has nothing else to show.
        .catch(() => setOffline(true))
        .finally(() => {
          loading.current = false;
        });
    }

    reload();
    // A hidden window skips its turn: coming back reloads at once anyway.
    const timer = setInterval(() => !document.hidden && reload(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && reload();
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisible);
    // The widget gone, nothing keeps asking the server, and no timer is left behind.
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisible);
      timers.current.forEach((pending) => clearTimeout(pending));
    };
  }, []);

  // A change is marked the moment it is made, and dated once Reminders has confirmed it.
  function mark(id: string, change: Omit<Mark, "at">) {
    marks.current.set(id, { ...marks.current.get(id), ...change, at: Infinity });
  }
  function confirm(id: string) {
    const current = marks.current.get(id);
    if (current) current.at = Date.now();
  }
  // Refused: the mark goes, the next reload brings back Reminders' truth.
  function forget(id: string) {
    marks.current.delete(id);
  }

  function update(id: string, change: Partial<Task>) {
    setTasks((current) => current && current.map((task) => (task.id === id ? { ...task, ...change } : task)));
  }

  function toggle(id: string, completed: boolean) {
    // 1. The screen changes at once, without waiting for Reminders.
    update(id, { completed });
    mark(id, { completed });
    setError(null);

    // 2. Checked: leave the list after the delay. Unchecked in time: stay.
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (completed) {
      const timer = window.setTimeout(() => {
        timers.current.delete(id);
        setTasks((current) => current && current.filter((task) => task.id !== id || !task.completed));
      }, UNDO_DELAY_MS);
      timers.current.set(id, timer);
    }

    // 3. Sent to Reminders right away. If it fails, the screen goes back to the truth.
    setTaskCompleted(id, completed)
      .then(() => confirm(id))
      .catch(() => {
        forget(id);
        clearTimeout(timers.current.get(id));
        timers.current.delete(id);
        update(id, { completed: !completed });
        setError("Not saved in Reminders, try again");
      });
  }

  function changeDeadline(id: string, deadline: string | null) {
    // Kept to go back to it if the server refuses.
    const before = tasks?.find((task) => task.id === id)?.deadline ?? null;

    // Same pattern as toggle: the screen first, then the server, back to the truth on failure.
    update(id, { deadline });
    mark(id, { deadline });
    setError(null);
    setTaskDeadline(id, deadline)
      .then(() => confirm(id))
      .catch(() => {
        forget(id);
        update(id, { deadline: before });
        setError("Deadline not saved, try again");
      });
  }

  // Read again at each drawing, so at least every minute: past midnight, the widget moves to the new day.
  const all = tasks ?? [];
  const today = todayKey();
  const shown = todayTasks(all, today);
  const toDo = shown.filter((task) => !task.completed).length;
  const late = shown.filter((task) => isLate(task, today)).length;
  // For an empty Today: what is planned in the next seven days, so the widget still says something.
  const inAWeek = dayKey(addDays(new Date(), 7));
  const comingUp = all.filter((task) => task.due !== null && task.due > today && task.due <= inAWeek).length;

  return (
    <section className={common.widget}>
      <header className={common.head}>
        <div>
          <div className={common.label}>
            Today
            {/* The tasks already loaded stay on screen, but they may be out of date. */}
            {offline && tasks && <span style={{ marginLeft: 6, textTransform: "none" }}>· offline</span>}
          </div>
          <div className={common.big}>{toDo}</div>
        </div>
        <span className={common.sub}>
          to do{late > 0 && <span className={common.accent}> · {late} late</span>}
        </span>
        <span className={common.spacer} />
        <button className={common.button} onClick={() => setOpened({ task: null })}>
          All {all.length > 0 && <span className={common.muted}>{all.length}</span>}
        </button>
      </header>
      {error && <p className={common.error}>{error}</p>}
      {offline && !tasks && <p className={common.error}>Server unreachable</p>}

      {!tasks && !offline && <p className={common.muted}>Loading…</p>}
      {tasks && shown.length === 0 && (
        <p className={common.muted}>
          Nothing today{comingUp > 0 && ` · ${comingUp} planned this week`}
        </p>
      )}
      {shown.length > 0 && (
        <ul className={`${common.list} ${common.scroll}`}>
          {shown.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              today={today}
              onToggle={toggle}
              onDeadline={changeDeadline}
              onOpen={(clicked) => setOpened({ task: clicked })}
            />
          ))}
        </ul>
      )}

      {opened && (
        <TasksPanel
          tasks={all}
          today={today}
          opened={opened.task}
          onToggle={toggle}
          onDeadline={changeDeadline}
          onClose={() => setOpened(null)}
        />
      )}
    </section>
  );
}

// The change carried by a mark, without its date: what is laid over the server's task.
function withoutAt({ at: _at, ...change }: Mark): Partial<Task> {
  return change;
}
