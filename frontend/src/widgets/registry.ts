// Every widget HubX knows, in one list.
// The grid reads this list: adding a widget means adding one line here.

import type { ComponentType } from "react";

import type { WidgetSize } from "../types";
import CalendarWidget from "./calendar/CalendarWidget";
import TasksWidget from "./tasks/TasksWidget";

export type { WidgetSize };

// How many grid cells each size takes.
export const SIZES: Record<WidgetSize, { w: number; h: number }> = {
  small: { w: 1, h: 1 },
  medium: { w: 2, h: 1 },
  large: { w: 2, h: 2 },
};

export interface WidgetDefinition {
  id: string; // unique, also the key of the widget in the saved layout
  component: ComponentType;
  sizes: WidgetSize[]; // the sizes this widget knows how to draw
  // Place and size on first launch, before any layout is saved.
  defaultPlace: { x: number; y: number };
  defaultSize: WidgetSize;
}

export const widgets: WidgetDefinition[] = [
  {
    id: "tasks",
    component: TasksWidget,
    sizes: ["small", "medium", "large"],
    defaultPlace: { x: 0, y: 0 },
    defaultSize: "large",
  },
  {
    id: "calendar",
    component: CalendarWidget,
    sizes: ["medium", "large"],
    defaultPlace: { x: 2, y: 0 },
    defaultSize: "large",
  },
];
