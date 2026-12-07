import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the same build works at a domain root or a repo subpath
// (GitHub Pages project sites).
export default defineConfig({
  base: "./",
  plugins: [react()],
});
