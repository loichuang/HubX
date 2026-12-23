import { useEffect, useRef, useState } from "react";

import { fetchEvents } from "../../api/client";
import type { Event } from "../../types";
import common from "../common.module.css";
import { Switch } from "../Switch";
import { DayView, MonthView, WeekView } from "./CalendarViews";
import { addDays, dayKey, formatTime, monthGrid } from "./dates";

type View = "day" | "week" | "month";
type Choice = View | "auto";

// The view a size calls for, as in the Calendar widget of macOS: a small card shows the day,
// a wide one the week, a wide and tall one the month. In pixels, so it also follows the window.
const WIDE = 560; // seven columns of about 75 px
const TALL = 440; // six weeks of about 55 px, under the head
function viewFor(width: number, height: number): View {
  if (width >= WIDE && height >= TALL) return "month";
  if (width >= WIDE) return "week";
  return "day";
}

export default function CalendarWidget() {
  const [events, setEvents] = useState<Event[]>([]);
  const [error, setError] = useState<string | null>(null);
  // "auto" until a view is chosen by hand; the size decides then.
  const [choice, setChoice] = useState<Choice>("auto");

  // The size of the card, measured again whenever the widget or the window is resized.
  const ref = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  // Fetched once for the three views: the six weeks of this month on screen, and at least a week
  // after today for the day view, even on the last days of the month.
  useEffect(() => {
    const today = new Date();
    const first = monthGrid(today)[0];
    const end = Math.max(addDays(first, 41).getTime(), addDays(today, 8).getTime());
    const days = Math.round((end - first.getTime()) / 86_400_000);
    fetchEvents(days, dayKey(first))
      .then(setEvents)
      .catch(() => setError("Server unreachable"));
  }, []);

  const today = new Date();
  const view = choice === "auto" ? viewFor(size.width, size.height) : choice;

  // The big number: the next event with a time slot that is not over yet.
  const now = Date.now();
  const next = events.find((event) => !event.all_day && Date.parse(event.end) > now);
  const started = next !== undefined && Date.parse(next.start) <= now;

  return (
    <section ref={ref} className={common.widget}>
      <header className={common.head}>
        <div>
          <div className={common.label}>Next</div>
          <div className={`${common.big} ${common.accent}`}>{next ? formatTime(next.start) : "–"}</div>
        </div>
        <span className={common.sub}>
          {next
            ? `${started ? "now · " : ""}${next.title}, ${new Date(next.start).toLocaleDateString(undefined, { weekday: "long" })}`
            : "Nothing planned"}
        </span>
        <span className={common.spacer} />
        <Switch<Choice> value={choice} onChange={setChoice} options={[
          { value: "auto", label: "Auto" },
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]} />
      </header>
      {error && <p className={common.error}>{error}</p>}

      {view === "day" && <DayView events={events} today={today} />}
      {view === "week" && <WeekView events={events} today={today} />}
      {view === "month" && <MonthView events={events} today={today} />}
    </section>
  );
}
