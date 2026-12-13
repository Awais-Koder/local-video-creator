/**
 * Page boot: load the beat script, build the engine, expose it to the capture
 * loop. Everything runs in the browser; the Node side only screenshots.
 *
 *   /src/page/index.html?script=/stories/startup_pact.json&quality=medium
 */
import { StoryEngine } from "../engine/index.js";

const params = new URLSearchParams(location.search);
const scriptPath = params.get("script");
const stage = document.getElementById("stage");
const canvas = document.getElementById("c");
const overlayRoot = document.getElementById("overlay");

async function boot() {
  if (!scriptPath) throw new Error("missing ?script= parameter");

  const [script, config] = await Promise.all([
    fetch(scriptPath).then((r) => {
      if (!r.ok) throw new Error(`cannot load ${scriptPath} (HTTP ${r.status})`);
      return r.json();
    }),
    fetch("/config/render.json").then((r) => r.json()),
  ]);

  const qualityId = params.get("quality") || script?.meta?.quality || config.defaults.quality;
  const quality = config.quality[qualityId] || config.quality.medium;

  const [w, h] = Array.isArray(script?.meta?.resolution)
    ? script.meta.resolution
    : [config.defaults.width, config.defaults.height];

  stage.style.width = `${w}px`;
  stage.style.height = `${h}px`;
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  const engine = new StoryEngine({
    script,
    canvas,
    overlayRoot,
    quality,
    qualityId,
    width: w,
    height: h,
    sourceName: scriptPath,
  });

  await engine.init();
  await document.fonts.ready;
  engine.renderAt(0);

  window.__engine = engine;
  window.__engineInfo = engine.info();

  // Which WebGL backend did we actually get? Hardware or software?
  try {
    const gl = engine.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    window.__engineGPU = {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      version: gl.getParameter(gl.VERSION),
    };
  } catch {
    window.__engineGPU = null;
  }

  window.__engineReady = true;

  // Optional live preview: ?play makes the page run in real time.
  if (params.has("play")) {
    const start = performance.now();
    const loop = () => {
      const t = ((performance.now() - start) / 1000) % engine.duration;
      engine.renderAt(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

boot().catch((err) => {
  window.__engineError = String((err && err.stack) || err);
  console.error("[engine] boot failed:", err);
});
