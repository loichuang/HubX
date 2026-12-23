// Which task goes in which section: the same rules for the widget and the panel.
// Days are written "YYYY-MM-DD" (see dayKey): two of them compare as text, in the right order.

import type { Task } from "../../types";
import { addDays, dayKey } from "../calendar/dates";

// The sections of the panel, as in Reminders. A list is named by its title, kept apart from the
// three fixed sections so that a list called "today" can never be taken for one of them.
export type Section = { kind: "today" } | { kind: "scheduled" } | { kind: "all" } | { kind: "list"; name: string };

// A block of tasks under a heading. An empty title means no heading.
export type Group = { title: string; tasks: Task[] };

export const todayKey = () => dayKey(new Date());

// The last possible day has passed and the task is not done.
export function isDeadlinePassed(task: Task, today: string): boolean {
  return !task.completed && task.deadline !== null && task.deadline < today;
}

// Late: the day it was planned for, or its last possible day, has passed, and it is not done.
export function isLate(task: Task, today: string): boolean {
  return (!task.completed && task.due !== null && task.due < today) || isDeadlinePassed(task, today);
}

// Today as in Reminders, which keeps the late ones, plus the deadlines: a task planned for no day
// but due by today at the latest must not vanish from the board.
export function isToday(task: Task, today: string): boolean {
  return (task.due !== null && task.due <= today) || (task.deadline !== null && task.deadline <= today);
}

// The tasks of the widget: late ones first. sort keeps the order of Reminders between equals.
export function todayTasks(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((task) => isToday(task, today))
    .sort((a, b) => Number(isLate(b, today)) - Number(isLate(a, today)));
}

// The titles of the lists, in alphabetical order, each once.
export function listNames(tasks: Task[]): string[] {
  return [...new Set(tasks.map((task) => task.list_title))].sort((a, b) => a.localeCompare(b));
}

// "Today", "Tomorrow", then "Wednesday 24 December", in the language of the Mac.
export function dayTitle(day: string, today: string): string {
  if (day === today) return "Today";
  const [year, month, date] = day.split("-").map(Number);
  const value = new Date(year, month - 1, date);
  if (day === dayKey(addDays(new Date(), 1))) return "Tomorrow";
  return value.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

// Puts the tasks in blocks, keeping the order in which the blocks are first met.
function groupBy(tasks: Task[], titleOf: (task: Task) => string): Group[] {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const title = titleOf(task);
    groups.set(title, [...(groups.get(title) ?? []), task]);
  }
  return [...groups].map(([title, inGroup]) => ({ title, tasks: inGroup }));
}

// What the right column of the panel shows for one section.
export function groupsFor(section: Section, tasks: Task[], today: string): Group[] {
  const nonEmpty = (groups: Group[]) => groups.filter((group) => group.tasks.length > 0);

  switch (section.kind) {
    case "today": {
      const shown = todayTasks(tasks, today);
      return nonEmpty([
        { title: "Late", tasks: shown.filter((task) => isLate(task, today)) },
        { title: "Today", tasks: shown.filter((task) => !isLate(task, today)) },
      ]);
    }
    case "scheduled": {
      // Every task with a planned day, by day. The past days are gathered under "Late".
      const planned = tasks
        .filter((task) => task.due !== null)
        .sort((a, b) => a.due!.localeCompare(b.due!));
      return groupBy(planned, (task) => (task.due! < today ? "Late" : dayTitle(task.due!, today)));
    }
    case "all": {
      // Everything, one block per list, the lists in alphabetical order.
      const sorted = [...tasks].sort((a, b) => a.list_title.localeCompare(b.list_title));
      return groupBy(sorted, (task) => task.list_title);
    }
    case "list":
      // The list's name is already the panel's heading: no title on the block.
      return nonEmpty([{ title: "", tasks: tasks.filter((task) => task.list_title === section.name) }]);
  }
}

// How many tasks a section holds, for the number next to its name. Checked ones are not counted.
export function countFor(section: Section, tasks: Task[], today: string): number {
  return groupsFor(section, tasks, today)
    .flatMap((group) => group.tasks)
    .filter((task) => !task.completed).length;
}
