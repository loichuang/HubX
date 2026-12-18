import CalendarWidget from "./widgets/calendar/CalendarWidget";
import TasksWidget from "./widgets/tasks/TasksWidget";

// The whole page. Each widget will be one component placed here.
export default function App() {
  return (
    <main>
      <h1>HubX</h1>
      <TasksWidget />
      <CalendarWidget />
    </main>
  );
}
