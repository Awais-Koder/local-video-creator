#!/usr/bin/env node
/**
 * Render everything in queue/ (the overnight job).
 *
 *   node scripts/queue.mjs
 *   node scripts/queue.mjs --watch            keep running, render new files as they land
 *   node scripts/queue.mjs --limit 3          only the next three
 *   node scripts/queue.mjs --quality low --no-voice
 *
 * Finished scripts move to queue/done/, broken ones to queue/failed/.
 * Every film is measured (src/qc/qc.js) and recorded in data/studio.db.
 */
import path from "node:path";
import { PROJECT_ROOT, loadConfig } from "../src/render/bins.js";
import { startStaticServer } from "../src/render/server.js";
import { runQueue, watchQueue } from "../src/queue/runner.js";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(`--${n}`);
function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const config = loadConfig();
const dir = path.resolve(PROJECT_ROOT, String(flag("dir", "queue")));
const options = {
  quality: flag("quality", null),
  out: String(flag("out", "out")),
  keepFrames: !!flag("keep-frames", false),
  voice: !has("no-voice"),
  forceVoice: !!flag("force-voice", false),
  gl: flag("gl", null),
};
const limit = Number(flag("limit", 0)) || 0;

const server = await startStaticServer({ root: PROJECT_ROOT });
console.info(`[queue] serving ${PROJECT_ROOT} at ${server.url}`);
console.info(`[queue] folder ${path.relative(PROJECT_ROOT, dir)}`);

try {
  if (has("watch")) {
    await watchQueue({ config, server, dir, options, log: console });
  } else {
    const r = await runQueue({ config, server, dir, options, log: console, limit });
    process.exitCode = r.failed ? 1 : 0;
  }
} finally {
  await server.close();
}
