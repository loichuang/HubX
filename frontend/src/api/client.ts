// The only file of the interface that talks to the server.
// One function per route of the backend, each returning the types of the contract.

import type { Event, LayoutEntry, Task } from "../types";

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

export function fetchLayout(): Promise<LayoutEntry[]> {
  return get<LayoutEntry[]>("/layout");
}

// Replaces the saved layout with this one, the whole board at once.
export async function saveLayout(layout: LayoutEntry[]): Promise<void> {
  const response = await fetch("/api/layout", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(layout),
  });
  if (!response.ok) {
    throw new Error(`PUT /api/layout failed: ${response.status}`);
  }
}

// Checks (true) or unchecks (false) one task in Reminders, and returns it as saved.
export async function setTaskCompleted(id: string, completed: boolean): Promise<Task> {
  // The id comes from Apple and may hold characters that have a meaning in an address.
  const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ completed }),
  });
  if (!response.ok) {
    throw new Error(`PATCH /api/tasks/${id} failed: ${response.status}`);
  }
  return response.json();
}

// Sets the deadline of one task, or removes it with null. Saved by HubX only:
// Reminders is not touched. Returns the task with its new deadline.
export async function setTaskDeadline(id: string, deadline: string | null): Promise<Task> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(id)}/deadline`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deadline }),
  });
  if (!response.ok) {
    throw new Error(`PUT /api/tasks/${id}/deadline failed: ${response.status}`);
  }
  return response.json();
}
