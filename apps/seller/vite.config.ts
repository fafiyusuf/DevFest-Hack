import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command }) => ({
  // The API serves the built dashboard at /seller/.
  base: command === "build" ? "/seller/" : "/",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    strictPort: true,
    allowedHosts: [".trycloudflare.com"],
    proxy: { "/api": "http://localhost:3000" },
  },
}));
