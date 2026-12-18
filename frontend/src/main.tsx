import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";

// Find the empty element of index.html and let React draw App inside it.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
