// Builds the ZenArch UI into ui/dist, which `npm run serve` serves on 127.0.0.1:3700 (part 1.9, #68).
// The server's CSP allows no inline script, style or data: font, so every asset is emitted as a file.
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const FONTS = ["@fontsource-variable/inter", "@fontsource/ibm-plex-sans-arabic", "@fontsource-variable/jetbrains-mono"];

/** The SIL OFL texts travel with the font files (OFL 1.1, condition 2). */
function fontLicenses(): Plugin {
  return {
    name: "zenarch-font-licenses",
    generateBundle() {
      const text = FONTS.map((p) => `== ${p} ==\n\n${readFileSync(new URL(`node_modules/${p}/LICENSE`, import.meta.url), "utf8")}`).join("\n\n");
      this.emitFile({ type: "asset", fileName: "licenses/fonts.txt", source: text });
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), fontLicenses()],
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
