import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Builds the static, server-free design preview into preview/dist.
export default defineConfig({
  root: path.resolve(import.meta.dirname),
  base: "./",
  publicDir: false,
  plugins: [
    react(),
    {
      name: "preview-nav",
      enforce: "pre",
      transform(code, id) {
        if (!id.includes("/web/src/")) return;
        // full-page redirects become in-memory route changes
        return code.replace(/location\.href = ([^;]+);/g, "(window as any).__previewNav($1);");
      },
    },
  ],
  resolve: { alias: [{ find: /^react-router-dom$/, replacement: path.resolve(import.meta.dirname, "src/router.tsx") }] },
  build: { outDir: path.resolve(import.meta.dirname, "dist"), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
});
