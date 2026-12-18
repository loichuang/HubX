import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    // The page asks /api/... from Vite, which passes it on to the Python server.
    // Both look like one address to the browser, so no CORS setup is needed.
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
});
