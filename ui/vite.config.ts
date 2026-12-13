// Builds the ZenArch UI into ui/dist, which `npm run serve` serves on 127.0.0.1:3700 (part 1.9, #68).
// The server's CSP allows no inline script, style or data: font, so every asset is emitted as a file.
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  oxc: { jsx: { runtime: "automatic" } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    target: "es2022",
  },
  // `npm run dev`: open the server's start URL once first, so the browser holds its cookie.
  server: { host: "127.0.0.1", proxy: { "/api": { target: "http://127.0.0.1:3700", changeOrigin: true } } },
});
