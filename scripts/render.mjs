#!/usr/bin/env node
/**
 * Render one or more beat scripts to MP4 (voice-over + captions + music mixed in).
 *
 *   node scripts/render.mjs stories/startup_pact.json
 *   node scripts/render.mjs queue/a.json queue/b.json --quality low
 *
 * Options:
 *   --quality low|medium|high       override meta.quality (perf vs look)
 *   --fps N                         override meta.fps
 *   --duration S                    override meta.duration
 *   --out DIR                       output root (default ./out)
 *   --keep-frames                   keep the frame sequence
 *   --gl gl|swiftshader|egl|vulkan  WebGL backend (default from config: gl = GPU)
 *   --gpu                           alias for --gl gl
 *   --capture jpeg|png              frame format (jpeg is ~5x faster)
 *   --no-voice                      skip narration/captions/mix (silent film)
 *   --force-voice                   re-run edge-tts even if the audio exists
 *   --mix FILE                      use this audio file instead of the generated mix
 *   --no-encode                     stop after frames (debug)
 */
import path from "node:path";
import { PROJECT_ROOT, loadConfig } from "../src/render/bins.js";
import { startStaticServer } from "../src/render/server.js";
import { renderOne } from "../src/pipeline/renderOne.js";

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(["quality", "fps", "duration", "out", "gl", "capture", "mix"]);

/** Positional inputs only: never mistake a flag value (--quality medium) for a script. */
function positionals(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.startsWith("--")) {
      if (VALUE_FLAGS.has(a.slice(2))) i++;
      continue;
    }
    if (a) out.push(a);
  }
  return out;
}

const inputs = positionals(argv);

function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

if (!inputs.length) {
  console.error("usage: node scripts/render.mjs <stories/script.json> [more.json ...] [--quality low] [--no-voice]");
  process.exit(1);
}

const config = loadConfig();
const options = {
  quality: flag("quality", null),
  fps: flag("fps", null),
  duration: flag("duration", null),
  out: String(flag("out", "out")),
  keepFrames: !!flag("keep-frames", false),
  noEncode: !!flag("no-encode", false),
  gl: String(flag("gl", null) || (flag("gpu", false) ? "gl" : config.chrome?.gl || "gl")),
  capture: flag("capture", null),
  voice: !flag("no-voice", false),
  forceVoice: !!flag("force-voice", false),
  mix: flag("mix", null) ? path.resolve(PROJECT_ROOT, String(flag("mix"))) : null,
};

console.info(`[render] Node ${process.version} | chrome ${path.basename(config.chrome?.executablePath || "chrome")}`);
console.info(`[render] quality=${options.quality || "script"}  gl=${options.gl}  voice=${options.voice ? "on" : "off"}`);

const server = await startStaticServer({ root: PROJECT_ROOT });
console.info(`[render] serving ${PROJECT_ROOT} at ${server.url}`);

let failures = 0;
for (const input of inputs) {
  try {
    const started = Date.now();
    const result = await renderOne({ file: input, config, server, options, log: console });
    const took = ((Date.now() - started) / 1000 / 60).toFixed(1);
    console.info(`[done] ${path.relative(process.cwd(), result.videoPath)}  in ${took} min\n`);
  } catch (err) {
    failures++;
    console.error(`[error] ${input}: ${err.message}\n`);
  }
}

await server.close();
process.exit(failures ? 1 : 0);
