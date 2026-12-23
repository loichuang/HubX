import type { Task } from "../../types";
import styles from "./TaskRow.module.css";
import { dayTitle, isDeadlinePassed } from "./tasks";

// One task, the same in the widget and in the panel: the round box to check, its title, then its
// list, its planned day and its deadline. It keeps nothing itself: what it shows comes from its
// parent, and every change goes back to it, which talks to the server.

export default function TaskRow({ task, today, showList = true, showNotes = false, selected = false, onToggle, onDeadline, onOpen }: {
  task: Task;
  today: string; // "YYYY-MM-DD", given by the parent so that every row agrees on the day
  showList?: boolean; // false in a section that is already one list
  showNotes?: boolean; // the panel has room for them, the widget does not
  selected?: boolean;
  onToggle: (id: string, completed: boolean) => void;
  onDeadline: (id: string, deadline: string | null) => void;
  onOpen?: (task: Task) => void; // given: the title becomes a button
}) {
  // Late on the plan: the planned day has passed. Not the same as a deadline passed, see tasks.ts.
  const overdue = !task.completed && task.due !== null && task.due < today;
  const deadlinePassed = isDeadlinePassed(task, today);

  return (
    <li className={`${styles.row} ${task.completed ? styles.done : ""} ${selected ? styles.selected : ""}`}>
      <input
        type="checkbox"
        className={styles.check}
        checked={task.completed}
        onChange={(event) => onToggle(task.id, event.target.checked)}
        aria-label={task.title}
      />
      <div className={styles.body}>
        {onOpen ? (
          <button type="button" className={`${styles.title} ${styles.open}`} onClick={() => onOpen(task)}>
            {task.title}
          </button>
        ) : (
          <div className={styles.title}>{task.title}</div>
        )}
        {showNotes && task.notes && <div className={styles.notes}>{task.notes}</div>}
        <div className={styles.meta}>
          {showList && <span>{task.list_title}</span>}
          {task.due && <span className={overdue ? styles.late : ""}>{dayTitle(task.due, today)}</span>}
          <label className={`${styles.deadline} ${deadlinePassed ? styles.late : ""}`}>
            deadline
            <input
              type="date"
              // An empty field means no deadline: React wants "", the server wants null.
              value={task.deadline ?? ""}
              onChange={(event) => onDeadline(task.id, event.target.value || null)}
            />
          </label>
        </div>
      </div>
    </li>
  );
}
