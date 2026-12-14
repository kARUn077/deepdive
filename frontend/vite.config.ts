import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    "import.meta.env.DEEP_DIVE_DEMO":
      mode === "demo" || (mode === "vercel" && !process.env.DOSSIER_BACKEND_URL?.trim()),
  },
  server: { proxy: { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } } },
}));
