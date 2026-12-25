import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  build: { outDir: mode === "staff" ? "dist/staff" : "dist/public" },
  root: "frontend",
  plugins: [
    react(),
    tailwind(),
    {
      name: "portal-hosts",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = new URL(req.url || "/", "http://localhost").pathname;
          const staff =
            req.headers.host?.toLowerCase() === "admin.localhost:5173";
          if (
            !staff &&
            (/^\/admin(?:\/|$)/i.test(path) ||
              /^\/src\/(Admin|Records|Bulk|Stamp)\.tsx$/i.test(path) ||
              (/^\/api\//.test(path) &&
                !/^\/api\/v1\/public\/verify\/[^/]+$/.test(path)))
          ) {
            res.statusCode = 404;
            res.end("Not found");
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: {
      allow: [".", "../shared", "../node_modules"],
      deny: [".env*", "**/.env*", "**/private/**", "**/.local/**"],
    },
    proxy: { "/api": { target: "http://127.0.0.1:3000", changeOrigin: false } },
  },
}));
