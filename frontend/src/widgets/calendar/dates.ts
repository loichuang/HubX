// Small date helpers for the calendar views, all on this Mac's clock and time zone.

import type { Event } from "../../types";

// A day written "YYYY-MM-DD": two days compare as text, and it is the key that groups events.
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

// The Monday of the week of `date`, at midnight: weeks start on Monday, as in Europe.
export function mondayOf(date: Date): Date {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const sinceMonday = (monday.getDay() + 6) % 7; // getDay: 0 is Sunday
  return addDays(monday, -sinceMonday);
}

// The 42 days of a month on screen: six weeks from the Monday before the 1st, so every month fits.
export function monthGrid(date: Date): Date[] {
  const first = mondayOf(new Date(date.getFullYear(), date.getMonth(), 1));
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
}

// The events of each day, in the order the server gives them (by start).
// An event is put on the day it starts: one lasting several days shows on its first day only.
export function byDay(events: Event[]): Map<string, Event[]> {
  const days = new Map<string, Event[]>();
  for (const event of events) {
    const key = dayKey(new Date(event.start));
    days.set(key, [...(days.get(key) ?? []), event]);
  }
  return days;
}

// "10:00", in the language of the Mac.
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
