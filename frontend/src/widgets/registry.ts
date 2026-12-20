// Every widget HubX knows, in one list.
// The grid reads this list: adding a widget means adding one line here.

import type { ComponentType } from "react";

import CalendarWidget from "./calendar/CalendarWidget";
import TasksWidget from "./tasks/TasksWidget";

// A size in whole cells of the board.
export interface Cells {
  w: number;
  h: number;
}

export interface WidgetDefinition {
  id: string; // unique, also the key of the widget in the saved layout
  component: ComponentType;
  // The smallest size the widget can still draw. Any bigger size is allowed,
  // as long as it fits on the board and covers no other widget.
  minSize: Cells;
  // Place and size on first launch, before any layout is saved.
  defaultPlace: { x: number; y: number } & Cells;
}

export const widgets: WidgetDefinition[] = [
  {
    id: "tasks",
    component: TasksWidget,
    minSize: { w: 1, h: 1 },
    defaultPlace: { x: 0, y: 0, w: 2, h: 2 },
  },
  {
    id: "calendar",
    component: CalendarWidget,
    // Below two cells wide, a week of events has no room.
    minSize: { w: 2, h: 1 },
    defaultPlace: { x: 2, y: 0, w: 2, h: 2 },
  },
];
