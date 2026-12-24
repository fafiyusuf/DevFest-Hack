import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const appDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, appDir, "");
  const apiTarget = (env.VITE_API_URL ?? "").trim().replace(/\/+$/, "").replace(/\/api$/, "") || "http://localhost:3000";
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      allowedHosts: [".trycloudflare.com"],
      proxy: { "/api": { target: apiTarget, changeOrigin: true } },
    },
  };
});
