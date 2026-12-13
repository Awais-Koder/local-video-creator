#!/usr/bin/env node
/**
 * Speed check before a full render: measures render-only time and
 * render+screenshot time for a few frames, then estimates a 60s video.
 *
 *   node scripts/benchmark.mjs stories/startup_pact.json --frames 20
 *   node scripts/benchmark.mjs stories/startup_pact.json --gl swiftshader
 *   node scripts/benchmark.mjs stories/startup_pact.json --gl gl
 */
import path from "node:path";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { normalizeScript } from "../src/engine/schema.js";
import { startStaticServer } from "../src/render/server.js";
import { chromeArgs } from "../src/render/capture.js";
import { PROJECT_ROOT, loadConfig, findChrome } from "../src/render/bins.js";

const argv = process.argv.slice(2);
const input = argv.find((a) => !a.startsWith("--")) || "stories/startup_pact.json";
const num = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : fallback;
};
const frames = Math.max(4, num("frames", 20));
const glIndex = argv.indexOf("--gl");
const glMode = glIndex >= 0 ? argv[glIndex + 1] : argv.includes("--gpu") ? "gl" : config0Gl();

function config0Gl() {
  try {
    return JSON.parse(readFileSync(path.resolve(PROJECT_ROOT, "config/render.json"), "utf8")).chrome?.gl || "gl";
  } catch {
    return "gl";
  }
}
const quality = (() => {
  const i = argv.indexOf("--quality");
  return i >= 0 ? argv[i + 1] : "medium";
})();

const config = loadConfig();
const chromePath = findChrome(config);
const raw = JSON.parse(readFileSync(path.resolve(PROJECT_ROOT, input), "utf8"));
const { script } = normalizeScript(raw, input);
const [width, height] = script.meta.resolution;
const fps = script.meta.fps;
const duration = script.meta.duration;

const server = await startStaticServer({ root: PROJECT_ROOT });
const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: true,
  protocolTimeout: 0,
  defaultViewport: { width, height, deviceScaleFactor: 1 },
  args: chromeArgs({ width, height, gl: glMode }),
});

const tmp = path.join(PROJECT_ROOT, "out", "_bench");
mkdirSync(tmp, { recursive: true });

try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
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

  // warm up (shader compile is a one-time cost and must not pollute the average)
  for (let i = 0; i < 3; i++) {
    await page.evaluate((t) => window.__engine.renderAt(t), (i / frames) * duration);
  }

  let t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.__engine.renderAt(t), (i / frames) * duration);
  }
  const renderMs = (performance.now() - t0) / frames;

  t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.__engine.renderAt(t), (i / frames) * duration);
    if (argv.includes("--jpeg")) {
      await page.screenshot({ type: "jpeg", quality: 95, path: path.join(tmp, `b_${i}.jpg`) });
    } else {
      await page.screenshot({ type: "png", path: path.join(tmp, `b_${i}.png`), captureBeyondViewport: false });
    }
  }
  const fullMs = (performance.now() - t0) / frames;

  const info = await page.evaluate(() => window.__engineInfo || window.__engine.info());
  const gpu = await page.evaluate(() => window.__engineGPU || null);
  const totalFrames = Math.round(duration * fps);

  console.info(`\n[bench] ${input}  ${width}x${height} @ ${fps}fps  quality=${quality}  gl=${glMode}`);
  console.info(`[bench] renderer: ${gpu?.renderer || "unknown"}`);
  console.info(`[bench] ${frames} frames after warm-up`);
  console.info(`[bench] render only:        ${(renderMs / 1000).toFixed(3)} s/frame`);
  console.info(`[bench] render + screenshot (${argv.includes("--jpeg") ? "jpeg" : "png"}): ${(fullMs / 1000).toFixed(3)} s/frame`);
  console.info(`[bench] draw calls: ${info.renderInfo.drawCalls}, triangles: ${info.renderInfo.triangles}`);
  console.info(
    `[bench] estimated full render (${totalFrames} frames): ` +
      `${Math.round(((fullMs / 1000) * totalFrames) / 60)} min`
  );
} finally {
  await browser.close().catch(() => {});
  await server.close();
  rmSync(tmp, { recursive: true, force: true });
}
