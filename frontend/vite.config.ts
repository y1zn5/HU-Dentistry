import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  root: "frontend",
  plugins: [react(), tailwind()],
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
    fs: {
      allow: [".", "../shared", "../node_modules"],
      deny: [".env*", "**/.env*", "**/private/**", "**/.local/**"],
    },
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
});
