#!/usr/bin/env node
/**
 * Narration only: speak the script's voiceover, time the words, cut the
 * captions and build the ducked mix. No rendering.
 *
 *   node scripts/voice.mjs queue/x.json
 *   node scripts/voice.mjs queue/x.json --force     (speak it again)
 *
 * Writes <out>/<slug>/audio/{voice.mp3,voice.wav,words.json,captions.json,mix.wav,audio.json}
 */
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { PROJECT_ROOT, loadConfig } from "../src/render/bins.js";
import { normalizeScript } from "../src/engine/schema.js";
import { prepareAudio, findEdgePython } from "../src/audio/prepare.js";

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith("--"));
const has = (n) => argv.includes(`--${n}`);
const value = (n, d) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d;
};

if (!file) {
  console.error("usage: node scripts/voice.mjs <script.json> [--force] [--out out]");
  process.exit(1);
}

const config = loadConfig();
const abs = path.isAbsolute(file) ? file : path.resolve(PROJECT_ROOT, file);
if (!existsSync(abs)) {
  console.error(`[voice] missing ${file}`);
  process.exit(1);
}

const raw = JSON.parse(readFileSync(abs, "utf8"));
const { script } = normalizeScript(raw, file);
const outRoot = path.resolve(PROJECT_ROOT, value("out", "out"));
const outDir = path.join(outRoot, script.meta.slug);

console.info(`[voice] script "${script.meta.title}" (${script.meta.duration}s)`);
if (!script.voiceover.length) console.warn("[voice] this script has no voiceover lines");
console.info(`[voice] python: ${findEdgePython(config) || "not found"}`);

const audio = await prepareAudio({ script, outDir, config, log: console, force: has("force") });
if (!audio) {
  console.error("[voice] nothing was produced");
  process.exit(1);
}

console.info(`\n[voice] ${audio.lines.length} lines, ${audio.captions.length} captions`);
console.info(`[voice] speech ends ${audio.voiceEnd.toFixed(2)}s, film ${audio.duration}s`);
for (const c of audio.captions.slice(0, 8)) {
  console.info(`  ${c.t.toFixed(2).padStart(6)}s  ${String(c.dur.toFixed(2)).padStart(5)}s  ${c.text}`);
}
if (audio.captions.length > 8) console.info(`  ... ${audio.captions.length - 8} more`);
console.info(`\n[voice] mix: ${path.relative(PROJECT_ROOT, audio.mixPath)}`);
console.info(`[voice] render it: npm run render -- ${file}`);
