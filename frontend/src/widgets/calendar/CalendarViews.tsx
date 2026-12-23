import { useEffect, useRef } from "react";

import type { Event } from "../../types";
import common from "../common.module.css";
import styles from "./CalendarWidget.module.css";
import { addDays, byDay, dayKey, formatTime, mondayOf, monthGrid } from "./dates";

// The three ways of showing the calendar. Each receives every event the widget has (six weeks
// around today) and keeps the ones of its own window.

// "Friday 18 Dec", in the language of the Mac.
function formatDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

// Day: today and the next days, one block per day, one tile per event. For a small widget.
export function DayView({ events, today }: { events: Event[]; today: Date }) {
  const days = byDay(events);
  const window = Array.from({ length: 8 }, (_, index) => addDays(today, index)); // today and a week
  const shown = window.filter((day) => days.has(dayKey(day)));

  if (shown.length === 0) return <p className={common.muted}>Nothing this week</p>;
  return (
    <div className={common.scroll}>
      {shown.map((day) => (
        <div key={dayKey(day)}>
          <div className={styles.day}>{formatDay(day)}</div>
          {days.get(dayKey(day))!.map((event) => (
            <div key={event.id} className={`${styles.event} ${event.all_day ? styles.allDay : ""}`}>
              <span className={styles.bar} />
              <div className={styles.body}>
                <div className={common.oneLine}>{event.title}</div>
                <div className={styles.time}>
                  {event.all_day ? "All day" : `${formatTime(event.start)} – ${formatTime(event.end)}`}
                  {event.location && ` · ${event.location}`}
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// The whole day, midnight to midnight: the timetable scrolls, and opens on the hour of now.
const HOURS = 24;

// Minutes since the midnight of `day`, kept within that day: an event over midnight is cut at it.
function minutesInto(day: Date, iso: string): number {
  const minutes = (new Date(iso).getTime() - day.getTime()) / 60_000;
  return Math.min(Math.max(minutes, 0), 24 * 60);
}

// Events that overlap share the width of the day: each gets a lane, the first free one,
// in order of start. Returns the lane of each event and the number of lanes of the day.
function lanes(events: Event[]): { lane: Map<string, number>; count: number } {
  const lane = new Map<string, number>();
  const endOfLane: number[] = []; // when each lane is free again
  for (const event of [...events].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const start = Date.parse(event.start);
    let free = endOfLane.findIndex((end) => end <= start);
    if (free === -1) free = endOfLane.length;
    endOfLane[free] = Date.parse(event.end);
    lane.set(event.id, free);
  }
  return { lane, count: Math.max(endOfLane.length, 1) };
}

// Week: a timetable from Monday to Sunday, the hours down, each event as tall as it lasts.
export function WeekView({ events, today }: { events: Event[]; today: Date }) {
  const days = byDay(events);
  const week = Array.from({ length: 7 }, (_, index) => addDays(mondayOf(today), index));
  const ofDay = (day: Date) => days.get(dayKey(day)) ?? [];
  const hasAllDay = week.some((day) => ofDay(day).some((event) => event.all_day));

  // Where a moment of the day falls in the column, as a percentage of its height.
  const top = (minutes: number) => (minutes / (HOURS * 60)) * 100;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // Once, when the view appears: scroll so that the hour before now is at the top,
  // instead of opening on midnight. The user scrolls freely afterwards.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current!;
    element.scrollTop = (element.scrollHeight * Math.max(now.getHours() - 1, 0)) / HOURS;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={styles.week}>
      <div className={styles.weekRow}>
        <span />
        {week.map((day) => (
          <div key={dayKey(day)} className={`${styles.weekHead} ${dayKey(day) === dayKey(today) ? styles.today : ""}`}>
            <span>{day.toLocaleDateString(undefined, { weekday: "short" })}</span>
            <span className={styles.weekNumber}>{day.getDate()}</span>
          </div>
        ))}
      </div>

      {hasAllDay && (
        <div className={styles.weekRow}>
          <span className={styles.allDayLabel}>all day</span>
          {week.map((day) => (
            <div key={dayKey(day)} className={styles.allDayCell}>
              {ofDay(day).filter((event) => event.all_day).map((event) => (
                <div key={event.id} className={styles.allDayEvent} title={event.title}>{event.title}</div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div ref={scroller} className={styles.weekScroll}>
        {/* --hours tells the CSS how many hour lines to draw and how tall the day must be at least. */}
        <div className={`${styles.weekRow} ${styles.weekBody}`} style={{ "--hours": HOURS } as React.CSSProperties}>
          <div style={{ position: "relative" }}>
            {Array.from({ length: HOURS }, (_, index) => (
              <span key={index} className={styles.hourLabel} style={{ top: `${(index / HOURS) * 100}%` }}>
                {String(index).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {week.map((day) => {
            const dayEvents = ofDay(day).filter((event) => !event.all_day);
            const { lane, count } = lanes(dayEvents);
            const isToday = dayKey(day) === dayKey(today);
            return (
              <div key={dayKey(day)} className={`${styles.dayColumn} ${isToday ? styles.today : ""}`}>
                {dayEvents.map((event) => {
                  const start = minutesInto(day, event.start);
                  const end = minutesInto(day, event.end);
                  return (
                    <div
                      key={event.id}
                      className={styles.slot}
                      title={`${formatTime(event.start)} – ${formatTime(event.end)} ${event.title}`}
                      style={{
                        top: `${top(start)}%`,
                        height: `${top(end) - top(start)}%`,
                        left: `${(lane.get(event.id)! / count) * 100}%`,
                        width: `${100 / count}%`,
                      }}
                    >
                      <div className={styles.slotTime}>{formatTime(event.start)}</div>
                      <div className={styles.slotTitle}>{event.title}</div>
                    </div>
                  );
                })}
                {isToday && <div className={styles.now} style={{ top: `${top(nowMinutes)}%` }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// How many events a day of the month shows before "+2".
const PER_MONTH_DAY = 2;

// Month: six weeks from the Monday before the 1st, a few event titles in each day.
export function MonthView({ events, today }: { events: Event[]; today: Date }) {
  const days = byDay(events);
  const grid = monthGrid(today);
  // "Mon", "Tue"…: the names of the first week's days, in the language of the Mac.
  const names = grid.slice(0, 7).map((day) => day.toLocaleDateString(undefined, { weekday: "short" }));

  return (
    <div className={styles.month}>
      <div className={styles.monthTitle}>
        {today.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
      </div>
      <div className={styles.monthNames}>
        {names.map((name) => <span key={name}>{name}</span>)}
      </div>
      <div className={styles.monthGrid}>
        {grid.map((day) => {
          const dayEvents = days.get(dayKey(day)) ?? [];
          const classes = [
            styles.monthDay,
            day.getMonth() !== today.getMonth() ? styles.otherMonth : "",
            dayKey(day) === dayKey(today) ? styles.today : "",
          ].join(" ");
          return (
            <div key={dayKey(day)} className={classes}>
              <span className={styles.monthNumber}>{day.getDate()}</span>
              {dayEvents.slice(0, PER_MONTH_DAY).map((event) => (
                <span key={event.id} className={`${styles.monthEvent} ${event.all_day ? styles.allDay : ""}`}>
                  {event.title}
                </span>
              ))}
              {dayEvents.length > PER_MONTH_DAY && (
                <span className={styles.monthMore}>+{dayEvents.length - PER_MONTH_DAY}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
