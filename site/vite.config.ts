import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves the repository's docs/ folder, so the build goes there.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "../docs", emptyOutDir: true },
});
