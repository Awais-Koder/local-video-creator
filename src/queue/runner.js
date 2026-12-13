/**
 * The render queue.
 *
 * Drop script JSON files in queue/ and this runner does the rest, one film at a
 * time: render -> measure -> retry once if the measurement fails -> move the
 * script to queue/done or queue/failed -> record everything in SQLite.
 *
 * It is built for an overnight run: a bad script never stops the queue.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderOne } from "../pipeline/renderOne.js";
import { runQc } from "../qc/qc.js";
import { buildCopy } from "../publish/copy.js";
import { jobStart, jobEnd, upsertVideo, openDb } from "../db/db.js";
import { resolveBin } from "../render/bins.js";
import { validateLibraryRefs } from "../ai/validate.js";

/**
 * Refuse a script that cannot be rendered honestly, BEFORE spending minutes of
 * GPU time. Returns a readable one-line reason, or null when the script is fine.
 */
export function preflight(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    return `not valid JSON (${err.message})`;
  }
  const { errors } = validateLibraryRefs(raw);
  if (errors.length) return errors.join("; ");
  return null;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function listQueue(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => path.join(dir, f))
    .filter((f) => statSync(f).isFile())
    .sort();
}

function moveTo(dir, file, sub) {
  const dest = path.join(dir, sub);
  mkdirSync(dest, { recursive: true });
  let target = path.join(dest, path.basename(file));
  let n = 1;
  while (existsSync(target)) {
    const ext = path.extname(file);
    target = path.join(dest, `${path.basename(file, ext)}_${++n}${ext}`);
  }
  renameSync(file, target);
  return target;
}

/**
 * Render + measure one script, with one retry.
 * @returns {Promise<{ok:boolean, result?:object, qc?:object, error?:string, attempts:number}>}
 */
export async function processScript({ file, config, server, options, log = console, ffmpeg }) {
  const slug = path.basename(file, ".json");
  let lastError = null;

  // 1. check the script against the library first (cheap, no GPU)
  const reject = preflight(file);
  if (reject) {
    const job = jobStart({ slug, stage: "preflight", attempt: 1 });
    jobEnd(job, "rejected", reject);
    log.error(`[queue] rejected ${path.basename(file)}: ${reject}`);
    return { ok: false, error: reject, attempts: 0, rejected: true };
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    const job = jobStart({ slug, stage: attempt === 1 ? "render" : "render-retry", attempt });
    try {
      if (attempt > 1) log.warn(`[queue] retrying ${path.basename(file)} (attempt ${attempt})`);
      const result = await renderOne({ file, config, server, options, log });
      const qc = runQc({
        videoPath: result.videoPath,
        info: result.videoInfo,
        script: result.script,
        audio: result.audio,
        ffmpeg,
        log,
      });
      writeFileSync(path.join(result.outDir, "qc.json"), `${JSON.stringify(qc, null, 1)}\n`);

      if (qc.ok) {
        const copy = buildCopy({ script: result.script, outDir: result.outDir, config });
        writeFileSync(
          path.join(result.outDir, "publish.json"),
          `${JSON.stringify(
            {
              ...copy,
              slug: result.script.meta.slug,
              video: path.basename(result.videoPath),
              thumbnail: path.basename(result.thumbPath),
              duration: result.script.meta.duration,
              channel: result.script.meta.channel || null,
              renderedAt: new Date().toISOString(),
            },
            null,
            1
          )}\n`
        );
        upsertVideo({
          slug: result.script.meta.slug,
          title: result.script.meta.title,
          channel: result.script.meta.channel,
          story_path: path.relative(path.resolve(config.__root || process.cwd()), file),
          video_path: result.videoPath,
          thumb_path: result.thumbPath,
          duration: result.script.meta.duration,
          width: result.script.meta.resolution[0],
          height: result.script.meta.resolution[1],
          fps: result.script.meta.fps,
          bytes: result.bytes,
          quality: result.quality,
          status: "rendered",
          qc,
          render_ms: result.renderMs,
          warnings: result.warnings.length,
        });
        jobEnd(job, "done");
        return { ok: true, result, qc, attempts: attempt };
      }

      lastError = qc.summary;
      jobEnd(job, "qc_failed", qc.summary);
      log.warn(`[queue] QC failed for ${path.basename(file)}: ${qc.summary}`);
      // a failed QC gets one clean re-render: most failures are a stuck browser
      // or a missing frame, and a second run is cheap against a lost film
      continue;
    } catch (err) {
      lastError = err.message;
      jobEnd(job, "error", err.message);
      log.error(`[queue] ${path.basename(file)}: ${err.message}`);
      continue;
    }
  }
  return { ok: false, error: lastError, attempts: 2 };
}

/**
 * Run every script in the queue once.
 * @returns {Promise<{done:number, failed:number, rows:object[]}>}
 */
export async function runQueue({ config, server, dir, options = {}, log = console, limit = 0 }) {
  openDb();
  const ffmpeg = resolveBin("ffmpeg", config);
  config.__root = path.dirname(dir); // for a readable story_path in the DB
  let files = listQueue(dir);
  if (limit > 0) files = files.slice(0, limit);

  const rows = [];
  let done = 0;
  let failed = 0;

  if (!files.length) {
    log.info("[queue] nothing to render");
    return { done, failed, rows };
  }
  log.info(`[queue] ${files.length} script(s) to render`);

  for (const file of files) {
    log.info(`\n[queue] === ${path.basename(file)} ===`);
    const out = await processScript({ file, config, server, options, log, ffmpeg });
    if (out.ok) {
      done++;
      rows.push({
        file: path.basename(file),
        ok: true,
        slug: out.result.script.meta.slug,
        title: out.result.script.meta.title,
        seconds: Number((out.result.renderMs / 1000).toFixed(1)),
        minutes: Number((out.result.renderMs / 60000).toFixed(1)),
        qc: out.qc.summary,
        attempts: out.attempts,
      });
      moveTo(dir, file, "done");
    } else {
      failed++;
      rows.push({ file: path.basename(file), ok: false, error: out.error, attempts: out.attempts });
      moveTo(dir, file, "failed");
    }
    // keep the DB honest even when a film never made it to a file
    if (!out.ok) {
      let title = path.basename(file, ".json");
      try {
        const raw = JSON.parse(readFileSync(file, "utf8"));
        title = raw?.meta?.title || title;
      } catch {
        /* the file is unreadable: the name is the best title we have */
      }
      try {
        upsertVideo({
          slug: path.basename(file, ".json"),
          title,
          channel: (() => {
            try {
              return JSON.parse(readFileSync(file, "utf8"))?.meta?.channel || null;
            } catch {
              return null;
            }
          })(),
          video_path: null,
          status: "failed",
          qc: { summary: out.error },
        });
      } catch (err) {
        log.warn(`[queue] could not record the failure: ${err.message}`);
      }
    }
  }

  log.info(`\n[queue] done: ${done}, failed: ${failed}`);
  for (const r of rows) {
    log.info(
      r.ok
        ? `  ok   ${r.file}  -> ${r.slug}  ${r.minutes} min  (${r.qc})`
        : `  FAIL ${r.file}  ${r.error}`
    );
  }
  return { done, failed, rows };
}

/** Watch mode: keep rendering whatever appears in the queue. */
export async function watchQueue({ config, server, dir, options = {}, log = console, everyMs = 8000 }) {
  log.info(`[queue] watching ${dir} (Ctrl+C stops it)`);
  for (;;) {
    if (listQueue(dir).length) await runQueue({ config, server, dir, options, log });
    await sleep(everyMs);
  }
}
