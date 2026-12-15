// Builds the package: compiles src/ to JavaScript in dist/ and copies the sensors (#111).
// Node runs .ts files by type stripping, but never under node_modules, so a global install needs dist/.
// TypeScript emits the files and rewrites the relative ".ts" imports to ".js" (rewriteRelativeImportExtensions).
// The sensors are already plain .mjs files that Claude Code runs as `node <file>`: they are copied as they are.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
rmSync(dist, { recursive: true, force: true });
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
execFileSync(process.execPath, [tsc, "-p", path.join(root, "tsconfig.build.json")], { stdio: "inherit" });
const from = path.join(root, "src", "sensors");
const to = path.join(dist, "sensors");
mkdirSync(to, { recursive: true });
const sensors = readdirSync(from).filter((f) => f.endsWith(".mjs"));
for (const f of sensors) copyFileSync(path.join(from, f), path.join(to, f));
copyFileSync(path.join(root, "src", "adapters", "catalog.json"), path.join(dist, "adapters", "catalog.json"));
copyFileSync(path.join(root, "src", "adapters", "claude-code", "recipe.json"), path.join(dist, "adapters", "claude-code", "recipe.json"));
console.log(`Built dist/ (sensors copied: ${sensors.join(", ")})`);
