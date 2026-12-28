import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    assetsDir: "app",
    // Our content security policy doesn't allow inline data, so everything stays a real file.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 700,
    rollupOptions: { input: { index: "web/index.html", privacy: "web/privacy.html", alerts: "web/alerts.html" } },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
