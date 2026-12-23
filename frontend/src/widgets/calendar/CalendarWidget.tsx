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

// An event added on the iPhone shows up within a minute of reaching this Mac. Calendar is read
// on this Mac, without the network: a few milliseconds of work for the server.
const REFRESH_MS = 60_000;
// Coming back to the window right after a reload asks for nothing more.
const MIN_GAP_MS = 5_000;

export default function CalendarWidget() {
  const [events, setEvents] = useState<Event[] | null>(null); // null: never loaded yet
  const [offline, setOffline] = useState(false);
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

  // Kept between displays without causing one: refs, not states.
  const loading = useRef(false); // a reload is on its way: never two at once
  const lastStart = useRef(0);

  // Every event again, on opening, every minute, and on coming back to the window.
  // No marks as in Tasks and Mail: nothing is changed from this widget, so the answer is always right.
  useEffect(() => {
    function reload() {
      if (loading.current || Date.now() - lastStart.current < MIN_GAP_MS) return;
      loading.current = true;
      lastStart.current = Date.now();

      // One request for the three views: the six weeks of this month on screen, and at least a week
      // after today for the day view, even on the last days of the month. Worked out at each reload,
      // not once: left open past midnight or into a new month, the widget asks for the right days.
      const today = new Date();
      const first = monthGrid(today)[0];
      const end = Math.max(addDays(first, 41).getTime(), addDays(today, 8).getTime());
      const days = Math.round((end - first.getTime()) / 86_400_000);
      fetchEvents(days, dayKey(first))
        .then((fresh) => {
          setEvents(fresh);
          setOffline(false);
        })
        // The events already shown stay: only the first load has nothing else to show.
        .catch(() => setOffline(true))
        .finally(() => {
          loading.current = false;
        });
    }

    reload();
    // A hidden window skips its turn: coming back reloads at once anyway.
    const timer = setInterval(() => !document.hidden && reload(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && reload();
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisible);
    // The widget gone, nothing keeps asking the server for it.
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Read again at each drawing, so at each reload: the day, the next event and the line of now move on.
  const today = new Date();
  const view = choice === "auto" ? viewFor(size.width, size.height) : choice;

  // The big number: the next event with a time slot that is not over yet.
  const now = Date.now();
  const next = events?.find((event) => !event.all_day && Date.parse(event.end) > now);
  const started = next !== undefined && Date.parse(next.start) <= now;

  return (
    <section ref={ref} className={common.widget}>
      <header className={common.head}>
        <div>
          <div className={common.label}>
            Next
            {/* The events already loaded stay on screen, but they may be out of date. */}
            {offline && events && <span style={{ marginLeft: 6, textTransform: "none" }}>· offline</span>}
          </div>
          <div className={`${common.big} ${common.accent}`}>{next ? formatTime(next.start) : "–"}</div>
        </div>
        <span className={common.sub}>
          {next
            ? `${started ? "now · " : ""}${next.title}, ${new Date(next.start).toLocaleDateString(undefined, { weekday: "long" })}`
            : events && "Nothing planned"}
        </span>
        <span className={common.spacer} />
        <Switch<Choice> value={choice} onChange={setChoice} options={[
          { value: "auto", label: "Auto" },
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]} />
      </header>
      {offline && !events && <p className={common.error}>Server unreachable</p>}
      {!offline && !events && <p className={common.muted}>Loading…</p>}

      {events && view === "day" && <DayView events={events} today={today} />}
      {events && view === "week" && <WeekView events={events} today={today} />}
      {events && view === "month" && <MonthView events={events} today={today} />}
    </section>
  );
}
