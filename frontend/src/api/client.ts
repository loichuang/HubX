// The only file of the interface that talks to the server.
// One function per route of the backend, each returning the types of the contract.

import type { Event, Task } from "../types";

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`/api${path}`);
  if (!response.ok) {
    throw new Error(`GET /api${path} failed: ${response.status}`);
  }
  return response.json();
}

export function fetchTasks(): Promise<Task[]> {
  return get<Task[]>("/tasks");
}

export function fetchEvents(days = 7): Promise<Event[]> {
  return get<Event[]>(`/calendar?days=${days}`);
}
