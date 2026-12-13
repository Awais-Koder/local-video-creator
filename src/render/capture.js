/**
 * Headless frame capture.
 *
 * One Chrome page, one canvas. For each frame:
 *   page.evaluate(t => engine.renderAt(t))  ->  page.screenshot(PNG)
 *
 * WebGL backend (`gl`):
 *   "gl"         hardware GPU through ANGLE + Mesa. Fast. DEFAULT.
 *   "swiftshader" software rasteriser. Slower, bit-identical everywhere.
 *   "egl"/"vulkan" other hardware paths, useful when "gl" fails.
 *
 * If the hardware boot fails (no GPU, no driver), the job retries once with
 * SwiftShader so a render never dies because of the graphics stack.
 */
import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export function frameName(i, ext = "png") {
  return `frame_${String(i).padStart(5, "0")}.${ext}`;
}

/** Chrome flags for a WebGL backend. */
export function chromeArgs({ width, height, gl = "gl" }) {
  const args = [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--force-device-scale-factor=1",
    "--font-render-hinting=none",
    "--disable-lcd-text",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-ipc-flooding-protection",
    "--disable-gpu-sandbox",
    `--window-size=${width},${height}`,
  ];

  if (gl === "swiftshader") {
    args.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader");
  } else if (gl === "egl") {
    args.push("--use-gl=egl", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--enable-zero-copy");
  } else if (gl === "vulkan") {
    args.push("--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-gpu-rasterization");
  } else {
    // "gl": ANGLE on top of the system OpenGL driver (Mesa on Linux)
    args.push("--use-gl=angle", "--use-angle=gl", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--enable-zero-copy");
  }
  return args;
}

async function openSession({ browser, baseUrl, scriptPath, quality, width, height, log }) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });

  const pageErrors = [];
  page.on("console", (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === "error") pageErrors.push(text);
    else if (type === "warning" && /\[(engine|schema|registry)/.test(text)) log.warn(`  chrome: ${text}`);
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  const url = `${baseUrl}/src/page/index.html?script=${encodeURIComponent(scriptPath)}&quality=${quality}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction("window.__engineReady === true || !!window.__engineError", {
    timeout: 240000,
    polling: 200,
  });

  const bootError = await page.evaluate(() => window.__engineError || null);
  if (bootError) throw new Error(`engine boot failed:\n${bootError}`);

  const info = await page.evaluate(() => window.__engineInfo || window.__engine.info());
  const gpu = await page.evaluate(() => window.__engineGPU || null);
  return { page, info, gpu, pageErrors };
}

async function renderWithBackend({
  baseUrl,
  scriptPath,
  quality,
  width,
  height,
  fps,
  duration,
  outDir,
  chromePath,
  gl,
  captureFormat = "png",
  jpegQuality = 95,
  log,
  onProgress,
}) {
  const framesDir = path.join(outDir, "frames");
  mkdirSync(framesDir, { recursive: true });
  const ext = captureFormat === "jpeg" || captureFormat === "jpg" ? "jpg" : "png";
  const shotOptions =
    ext === "jpg"
      ? { type: "jpeg", quality: jpegQuality, captureBeyondViewport: false }
      : { type: "png", optimizeForSpeed: true, captureBeyondViewport: false };

  const total = Math.round(duration * fps);
  const started = Date.now();

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    protocolTimeout: 0,
    defaultViewport: { width, height, deviceScaleFactor: 1 },
    args: chromeArgs({ width, height, gl }),
  });

  try {
    const { page, info, gpu, pageErrors } = await openSession({
      browser,
      baseUrl,
      scriptPath,
      quality,
      width,
      height,
      log,
    });

    log.info(`[capture] WebGL backend: ${gl}  renderer: ${gpu?.renderer || "unknown"}`);

    for (let i = 0; i < total; i++) {
      const t = i / fps;
      await page.evaluate((time) => window.__engine.renderAt(time), t);
      const buffer = await page.screenshot(shotOptions);
      writeFileSync(path.join(framesDir, frameName(i + 1, ext)), buffer);
      if (onProgress) onProgress(i + 1, total, Date.now() - started);
    }

    await page.evaluate(() => {
      window.__engine.thumbnail();
    });
    const thumbPath = path.join(outDir, "thumbnail.png");
    await page.screenshot({ path: thumbPath, type: "png", captureBeyondViewport: false });

    if (pageErrors.length) {
      log.warn(`[capture] chrome reported ${pageErrors.length} error(s):`);
      for (const e of pageErrors.slice(0, 10)) log.warn(`  - ${e}`);
    }

    return {
      info,
      gpu,
      gl,
      frameExt: ext,
      thumbnail: thumbPath,
      frames: total,
      seconds: (Date.now() - started) / 1000,
      pageErrors,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Render all frames + a thumbnail for one job.
 * Tries hardware WebGL first, then SwiftShader if the boot fails.
 */
export async function captureJob(opts) {
  const { gl = "gl", fallbackToSoftware = true, log = console } = opts;
  try {
    return await renderWithBackend({ ...opts, log, gl });
  } catch (err) {
    if (gl === "swiftshader" || !fallbackToSoftware) throw err;
    log.warn(`[capture] ${gl} backend failed (${String(err.message).split("\n")[0]})`);
    log.warn("[capture] retrying with SwiftShader (software, slower but stable)");
    return renderWithBackend({ ...opts, log, gl: "swiftshader" });
  }
}

export function cleanFrames(outDir) {
  rmSync(path.join(outDir, "frames"), { recursive: true, force: true });
}
