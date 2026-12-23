import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Loaded once, before any component: every style of the app reads these variables and this glass.
// Before App on purpose: the styles of the components come after, so they win when both set the
// same property, as the mail panel does to make its glass thicker.
import "./styles/tokens.css";
import "./styles/glass.css";
import App from "./App";

// Find the empty element of index.html and let React draw App inside it.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
