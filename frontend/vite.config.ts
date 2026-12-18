import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  // GitHub Pages project sites live under /<repo>/ — set VITE_BASE accordingly.
  const base = env.VITE_BASE || "/";
  return {
    base,
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: "http://localhost:8000",
          changeOrigin: true,
        },
        "/uploads": {
          target: "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
  };
});
