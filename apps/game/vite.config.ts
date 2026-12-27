import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/game": {
        target: "http://127.0.0.1:2569",
        ws: true,
        rewrite: path => path.replace(/^\/game/, ""),
      },
      "/api": {
        target: "http://127.0.0.1:2569",
      },
    },
  },
});
