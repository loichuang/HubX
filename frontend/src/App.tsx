import Grid from "./layout/Grid";

// The whole page: a title, then the grid that holds every widget.
export default function App() {
  return (
    <main style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <h1 style={{ margin: "12px 12px 0" }}>HubX</h1>
      <Grid />
    </main>
  );
}
