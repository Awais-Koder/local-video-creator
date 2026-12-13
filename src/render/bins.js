/**
 * Shared-binary resolver. One source for FFmpeg/FFprobe across projects:
 *
 *   config.binaries.<name>   (explicit path)
 *   $FFMPEG_BIN / $FFPROBE_BIN
 *   ../shared/tools/<name>   (symlink to 2dvids/tools/ffmpeg + downloaded ffprobe)
 *   ../2dvids/tools/<name>
 *   <name> on PATH
 *
 * Nothing is vendored twice.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, "../..");
const PROJECTS_DIR = path.resolve(PROJECT_ROOT, "..");

const ENV_VARS = {
  ffmpeg: "FFMPEG_BIN",
  ffprobe: "FFPROBE_BIN",
};

function isExecutableFile(p) {
  try {
    return existsSync(p) && statSync(p).isFile();
  } catch {
    return false;
  }
}

function onPath(name) {
  const r = spawnSync("which", [name], { encoding: "utf8" });
  const out = (r.stdout || "").trim();
  return r.status === 0 && out ? out.split("\n")[0] : null;
}

export function resolveBin(name, config = {}) {
  const candidates = [];

  if (config?.binaries?.[name]) candidates.push(config.binaries[name]);
  const envVar = ENV_VARS[name];
  if (envVar && process.env[envVar]) candidates.push(process.env[envVar]);

  candidates.push(path.join(PROJECTS_DIR, "shared", "tools", name));
  candidates.push(path.join(PROJECTS_DIR, "2dvids", "tools", name));
  candidates.push(path.join(PROJECT_ROOT, "tools", name));

  for (const c of candidates) {
    if (c && isExecutableFile(c)) return c;
  }

  const fromPath = onPath(name);
  if (fromPath) return fromPath;

  throw new Error(
    `Cannot find "${name}". Tried:\n` +
      candidates.filter(Boolean).map((c) => `  - ${c}`).join("\n") +
      `\n  - PATH\n` +
      `Install it, or set ${envVar || "the binary path"} / config.binaries.${name}.`
  );
}

export function findChrome(config = {}) {
  const explicit = config?.chrome?.executablePath;
  if (explicit && isExecutableFile(explicit)) return explicit;

  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  for (const c of candidates) {
    if (c && isExecutableFile(c)) return c;
  }

  throw new Error(
    "Cannot find Chrome/Chromium. Set config.chrome.executablePath or CHROME_PATH.\n" +
      "On Debian/Ubuntu: sudo apt install chromium (or Google Chrome)."
  );
}

export function loadConfig() {
  const file = path.join(PROJECT_ROOT, "config", "render.json");
  return JSON.parse(readFileSync(file, "utf8"));
}

export const paths = {
  root: PROJECT_ROOT,
  stories: path.join(PROJECT_ROOT, "stories"),
  out: path.join(PROJECT_ROOT, "out"),
  assets: path.join(PROJECT_ROOT, "assets"),
};
