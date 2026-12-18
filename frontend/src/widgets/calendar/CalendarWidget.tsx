import { useEffect, useState } from "react";

import { fetchEvents } from "../../api/client";
import type { Event } from "../../types";

// "Fri 18 Dec" for the day, "10:00" for the time, in the language of the Mac.
function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CalendarWidget() {
  const [events, setEvents] = useState<Event[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchEvents(7)
      .then(setEvents)
      .catch(() => setError("Server unreachable"));
  }, []);

  return (
    <section>
      <h2>Calendar</h2>
      {error && <p>{error}</p>}
      <ul>
        {events.map((event) => (
          <li key={event.id}>
            <strong>{formatDay(event.start)}</strong>{" "}
            {event.all_day
              ? "All day"
              : `${formatTime(event.start)} – ${formatTime(event.end)}`}{" "}
            {event.title}
            {event.location && <small> · {event.location}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
