import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  resolve: { alias: { rrule: "rrule/dist/es5/rrule.js" } },
  server: { host: "127.0.0.1", port: 5179, strictPort: true },
  build: {
    outDir: "dist",
    target: "esnext",
    sourcemap: false,
    cssMinify: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("@fullcalendar") || id.includes("luxon"))
            return "calendar-engine";
          if (id.includes("lunar-javascript")) return "almanac";
          if (id.includes("rrule")) return "recurrence";
          if (id.includes("node_modules/react")) return "react-vendor";
          return undefined;
        },
      },
    },
  },
});
