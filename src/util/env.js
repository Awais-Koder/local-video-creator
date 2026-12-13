/**
 * Minimal .env loader (no dependency).
 *
 *   OPENROUTER_API_KEY=sk-or-...
 *   DEEPSEEK_API_KEY=sk-...
 *
 * Values already set in the real environment win, so CI/export still works.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");

export function loadEnv(file = path.join(ROOT, ".env")) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    const eq = s.indexOf("=");
    if (eq < 1) continue;
    const key = s.slice(0, eq).trim();
    let value = s.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
    if (!process.env[key]) process.env[key] = value;
  }
  return out;
}

export function envValue(name) {
  return process.env[name] || loadEnv()[name] || "";
}
