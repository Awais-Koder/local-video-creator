#!/usr/bin/env node
/**
 * Render single stills at given times - the fast way to check framing, poses
 * and lighting while developing a story or a library item.
 *
 *   node scripts/still.mjs stories/startup_pact.json --at 0,5,14,57
 *   node scripts/still.mjs stories/startup_pact.json --at 57 --quality high
 *
 * Files: out/<slug>/stills/t_<time>.png
 */
import path from "node:path";
import { readFileSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { normalizeScript } from "../src/engine/schema.js";
import { startStaticServer } from "../src/render/server.js";
import { chromeArgs } from "../src/render/capture.js";
import { PROJECT_ROOT, loadConfig, findChrome } from "../src/render/bins.js";

const argv = process.argv.slice(2);
const input = argv.find((a) => !a.startsWith("--")) || "stories/startup_pact.json";
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const inputPath = path.resolve(PROJECT_ROOT, input);
const raw = JSON.parse(readFileSync(inputPath, "utf8"));
const { script } = normalizeScript(raw, input);
const times = String(opt("at", "0"))
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n));

const quality = String(opt("quality", script.meta.quality));
const config = loadConfig();
const glMode = String(opt("gl", null) || (argv.includes("--gpu") ? "gl" : config.chrome?.gl || "gl"));
const [width, height] = script.meta.resolution;
const outDir = path.join(PROJECT_ROOT, "out", script.meta.slug, "stills");
mkdirSync(outDir, { recursive: true });

const server = await startStaticServer({ root: PROJECT_ROOT });
const browser = await puppeteer.launch({
  executablePath: findChrome(config),
  headless: true,
  protocolTimeout: 0,
  defaultViewport: { width, height, deviceScaleFactor: 1 },
  args: chromeArgs({ width, height, gl: glMode }),
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) console.log(`  chrome ${m.type()}: ${m.text()}`);
  });
  await page.goto(
    `${server.url}/src/page/index.html?script=${encodeURIComponent("/" + input)}&quality=${quality}`,
    { waitUntil: "domcontentloaded", timeout: 120000 }
  );
  await page.waitForFunction("window.__engineReady === true || !!window.__engineError", {
    timeout: 240000,
    polling: 200,
  });
  const err = await page.evaluate(() => window.__engineError || null);
  if (err) throw new Error(err);

  const info = await page.evaluate(() => window.__engineInfo || window.__engine.info());
  const gpu = await page.evaluate(() => window.__engineGPU || null);
  console.log(`[still] WebGL: ${glMode} -> ${gpu?.renderer || "unknown"}`);
  if (info?.warnings?.length) {
    console.log(`[engine] ${info.warnings.length} warning(s):`);
    for (const w of info.warnings) console.log(`  - ${w}`);
  }

  const debug = argv.includes("--debug");
  for (const t of times) {
    await page.evaluate((time) => window.__engine.renderAt(time), t);
    if (debug) {
      const state = await page.evaluate(() => {
        const c = window.__engine.cameraState;
        const s = window.__engine.lights.spotState;
        return {
          cam: {
            tx: +c.tx.toFixed(2),
            ty: +c.ty.toFixed(2),
            tz: +c.tz.toFixed(2),
            dist: +c.dist.toFixed(2),
            az: +c.az.toFixed(2),
            el: +c.el.toFixed(2),
            fov: +c.fov.toFixed(1),
          },
          camPos: window.__engine.cameraRig.camera.position.toArray().map((n) => +n.toFixed(2)),
          spot: { i: +s.intensity.toFixed(2), b: +s.beam.toFixed(2) },
          actors: window.__engine.actors.map((a) => ({
            id: a.id,
            pos: a.root.position.toArray().map((n) => +n.toFixed(2)),
            vis: a.root.visible,
          })),
        };
      });
      console.log(`  [debug t=${t}]`, JSON.stringify(state));
    }
    const file = path.join(outDir, `t_${String(t).replace(".", "_")}.png`);
    await page.screenshot({ path: file, type: "png", captureBeyondViewport: false });
    console.log(`[still] t=${t}s -> ${path.relative(PROJECT_ROOT, file)}`);
  }
  if (argv.includes("--thumb")) {
    await page.evaluate(() => window.__engine.thumbnail());
    const thumb = path.join(PROJECT_ROOT, "out", script.meta.slug, "thumbnail.png");
    await page.screenshot({ path: thumb, type: "png", captureBeyondViewport: false });
    console.log(`[still] thumbnail -> ${path.relative(PROJECT_ROOT, thumb)}`);
  }

  console.log(`[still] draw calls: ${info.renderInfo?.drawCalls}, triangles: ${info.renderInfo?.triangles}`);
} finally {
  await browser.close().catch(() => {});
  await server.close();
}
