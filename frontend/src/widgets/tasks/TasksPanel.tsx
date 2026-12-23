import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";

import type { Task } from "../../types";
import common from "../common.module.css";
import TaskRow from "./TaskRow";
import rowStyles from "./TaskRow.module.css";
import styles from "./TasksPanel.module.css";
import { countFor, groupsFor, isToday, listNames, type Section } from "./tasks";

// The tasks panel, over the whole board, as in Reminders: the sections on the left, the tasks of
// the one chosen on the right. It keeps no task itself: it reads the widget's list and sends every
// change back to it, so the widget and the panel always agree.

const FIXED: { section: Section; label: string }[] = [
  { section: { kind: "today" }, label: "Today" },
  { section: { kind: "scheduled" }, label: "Scheduled" },
  { section: { kind: "all" }, label: "All" },
];

const sameSection = (a: Section, b: Section) =>
  a.kind === b.kind && (a.kind !== "list" || (b.kind === "list" && a.name === b.name));

const titleOf = (section: Section) =>
  section.kind === "list" ? section.name : FIXED.find((fixed) => fixed.section.kind === section.kind)!.label;

// The grid starts a drag on any mouse press inside a widget, and React passes the events of a
// portal up to the component that drew it, here the widget. Stopped at the panel's edge.
const stop = (event: SyntheticEvent) => event.stopPropagation();

export default function TasksPanel({ tasks, today, opened, onToggle, onDeadline, onClose }: {
  tasks: Task[]; // the widget's list
  today: string;
  opened: Task | null; // the task clicked in the widget, or null for the "All" button
  onToggle: (id: string, completed: boolean) => void;
  onDeadline: (id: string, deadline: string | null) => void;
  onClose: () => void;
}) {
  // Opened from a task of the widget, it is always in Today. From "All", Today too: the start of the day.
  const [section, setSection] = useState<Section>(
    opened && !isToday(opened, today) ? { kind: "list", name: opened.list_title } : { kind: "today" },
  );
  const [selected, setSelected] = useState<string | null>(opened?.id ?? null);
  const tasksColumn = useRef<HTMLDivElement>(null);

  const groups = groupsFor(section, tasks, today);
  const lists = listNames(tasks);

  // On opening, the task clicked is brought into view if the section is long.
  useEffect(() => {
    tasksColumn.current?.querySelector(`.${rowStyles.selected}`)?.scrollIntoView({ block: "nearest" });
  }, []);

  // Escape closes. No dependency list: subscribed again after every display, so it always sees
  // the current onClose.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function navItem(item: Section, label: string) {
    const count = countFor(item, tasks, today);
    return (
      <button
        key={item.kind === "list" ? `list:${item.name}` : item.kind}
        className={`${styles.navItem} ${sameSection(item, section) ? styles.active : ""}`}
        onClick={() => setSection(item)}
      >
        <span className={common.oneLine}>{label}</span>
        {count > 0 && <span className={styles.navCount}>{count}</span>}
      </button>
    );
  }

  // Drawn in <body>, out of the grid: the grid moves its widgets with CSS transforms, and inside a
  // transformed box "position: fixed" covers that box only, not the window.
  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={stop}
      onTouchStart={stop}
      onClick={(event) => event.target === event.currentTarget && onClose()} // a click on the dark edge
    >
      <div role="dialog" aria-modal="true" aria-label="Tasks" className={`glass ${styles.panel}`}>
        <header className={styles.header}>
          <h2 className={styles.title}>Tasks</h2>
          <span className={common.spacer} />
          <button onClick={onClose} aria-label="Close" className={`${common.button} ${styles.close}`}>✕</button>
        </header>

        <div className={styles.columns}>
          <nav className={styles.nav}>
            {FIXED.map((fixed) => navItem(fixed.section, fixed.label))}
            {lists.length > 0 && <div className={styles.navHeading}>Lists</div>}
            {lists.map((name) => navItem({ kind: "list", name }, name))}
          </nav>

          <div className={styles.tasks} ref={tasksColumn}>
            <h3 className={styles.sectionTitle}>{titleOf(section)}</h3>
            {groups.length === 0 && <p className={common.muted}>No task</p>}
            {groups.map((group) => (
              <div key={group.title} className={styles.group}>
                {group.title && <h4 className={styles.groupTitle}>{group.title}</h4>}
                <ul className={common.list}>
                  {group.tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      today={today}
                      showList={section.kind !== "list"}
                      showNotes
                      selected={task.id === selected}
                      onToggle={onToggle}
                      onDeadline={onDeadline}
                      onOpen={(clicked) => setSelected(clicked.id)}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
