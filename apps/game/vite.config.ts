import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three-vendor";
          if (id.includes("node_modules/@colyseus")) return "colyseus-vendor";
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "react-vendor";
          }
          return undefined;
        },
      },
    },
  },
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
