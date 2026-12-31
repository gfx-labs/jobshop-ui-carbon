import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ["legacy-js-api", "import", "global-builtin", "color-functions"],
      },
    },
  },
  // Relative asset paths so Jobshop Desk can mount one static build at any
  // base path prefix using <base href="...">.
  base: "./",
  build: {
    emptyOutDir: true,
    // Keep assets external so Desk's CSP (script-src 'self') never blocks them.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@carbon/charts") || id.includes("/d3-")) {
            return "vendor-charts";
          }
          if (id.includes("@carbon/react") || id.includes("@carbon/icons-react")) {
            return "vendor-carbon";
          }
          if (id.includes("@connectrpc") || id.includes("@bufbuild")) {
            return "vendor-rpc";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    // Desk checks Origin against Host for writes, so keep changeOrigin: false.
    proxy: {
      "/api": {
        target: process.env.JOBSHOP_DESK_TARGET || "http://127.0.0.1:7480",
        changeOrigin: false,
      },
      "/jobshop.desk.v1.DeskService": {
        target: process.env.JOBSHOP_DESK_TARGET || "http://127.0.0.1:7480",
        changeOrigin: false,
      },
    },
  },
});
