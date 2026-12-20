import { useEffect, useRef, useState } from "react";

import { fetchTasks, setTaskCompleted, setTaskDeadline } from "../../api/client";
import type { Task } from "../../types";

// How long a checked task stays on screen, crossed out, before it leaves the list.
const UNDO_DELAY_MS = 3000;

// Today as "YYYY-MM-DD", on this Mac's clock. Two days written this way compare
// as text in the right order: "2027-01-05" < "2027-01-12".
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export default function TasksWidget() {
  // What the widget remembers between two drawings.
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);

  // One timer per task waiting to leave. A ref, not state: changing it must not redraw.
  const timers = useRef(new Map<string, number>());

  // Ask the server once, when the widget first appears.
  useEffect(() => {
    fetchTasks()
      .then(setTasks)
      .catch(() => setError("Server unreachable"));
    // When the widget goes away, cancel every pending timer.
    return () => timers.current.forEach((timer) => clearTimeout(timer));
  }, []);

  function show(id: string, completed: boolean) {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, completed } : task)),
    );
  }

  function toggle(id: string, completed: boolean) {
    // 1. The screen changes at once, without waiting for Reminders.
    show(id, completed);
    setError(null);

    // 2. Checked: leave the list after the delay. Unchecked in time: stay.
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (completed) {
      const timer = window.setTimeout(() => {
        timers.current.delete(id);
        setTasks((current) => current.filter((task) => task.id !== id || !task.completed));
      }, UNDO_DELAY_MS);
      timers.current.set(id, timer);
    }

    // 3. Sent to Reminders right away. If it fails, the screen goes back to the truth.
    setTaskCompleted(id, completed).catch(() => {
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      show(id, !completed);
      setError("Not saved in Reminders, try again");
    });
  }

  function changeDeadline(id: string, deadline: string | null) {
    // Kept to go back to it if the server refuses.
    const before = tasks.find((task) => task.id === id)?.deadline ?? null;
    const showDeadline = (value: string | null) =>
      setTasks((current) =>
        current.map((task) => (task.id === id ? { ...task, deadline: value } : task)),
      );

    // Same pattern as toggle: the screen first, then the server, back to the truth on failure.
    showDeadline(deadline);
    setError(null);
    setTaskDeadline(id, deadline).catch(() => {
      showDeadline(before);
      setError("Deadline not saved, try again");
    });
  }

  return (
    <section>
      <h2>Tasks</h2>
      {error && <p>{error}</p>}
      <ul style={{ listStyle: "none", paddingLeft: 0 }}>
        {tasks.map((task) => (
          <li key={task.id} style={{ opacity: task.completed ? 0.5 : 1 }}>
            <input
              type="checkbox"
              checked={task.completed}
              onChange={(event) => toggle(task.id, event.target.checked)}
            />{" "}
            <span style={{ textDecoration: task.completed ? "line-through" : "none" }}>
              {task.title}
            </span>
            {task.due && <small> · {task.due}</small>}
            <small> · {task.list_title}</small>
            <br />
            {/* Red once the last possible day has passed, unless the task is done. */}
            <small
              style={{
                color: task.deadline && task.deadline < today() && !task.completed ? "red" : "inherit",
              }}
            >
              deadline{" "}
              <input
                type="date"
                // An empty field means no deadline: React wants "", the server wants null.
                value={task.deadline ?? ""}
                onChange={(event) => changeDeadline(task.id, event.target.value || null)}
              />
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}
