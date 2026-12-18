import { useEffect, useState } from "react";

import { fetchTasks } from "../../api/client";
import type { Task } from "../../types";

export default function TasksWidget() {
  // What the widget remembers between two drawings.
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Ask the server once, when the widget first appears.
  useEffect(() => {
    fetchTasks()
      .then(setTasks)
      .catch(() => setError("Server unreachable"));
  }, []);

  return (
    <section>
      <h2>Tasks</h2>
      {error && <p>{error}</p>}
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            {task.title}
            {task.due && <small> · {task.due}</small>}
            <small> · {task.list_title}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
