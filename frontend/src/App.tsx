import styles from "./App.module.css";
import Grid from "./layout/Grid";

// "Tuesday 22 December", in the language of the Mac.
const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

// The whole page: the picture at the back, a title, then the grid that holds every widget.
export default function App() {
  return (
    <main className={styles.page}>
      <div className={styles.backdrop} />
      <header className={styles.header}>
        <h1 className={styles.title}>HubX</h1>
        <span className={styles.date}>{today}</span>
      </header>
      <Grid />
    </main>
  );
}
