// The contract between the server and the interface.
// Mirror of backend/src/hubx/models.py: the two files must always change together.
// Dates arrive from the JSON as text: "2027-01-10" for a day,
// "2027-01-10T09:30:00+01:00" for a moment.

export interface Task {
  id: string;
  title: string;
  list_title: string;
  due: string | null; // a day "YYYY-MM-DD", never a time
  deadline: string | null; // last possible day, kept by HubX only, not by Reminders
  completed: boolean;
  notes: string | null;
}

export interface Event {
  id: string;
  title: string;
  start: string; // date and time
  end: string;
  all_day: boolean;
  calendar_title: string;
  location: string | null;
}

// The only three sizes a widget can take.
export type WidgetSize = "small" | "medium" | "large";

export interface LayoutEntry {
  id: string; // which widget
  x: number; // top left cell, counted from the top left corner
  y: number;
  size: WidgetSize;
}
