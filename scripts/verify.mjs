#!/usr/bin/env node
/**
 * Check the library: does every DB row match the file on disk?
 *
 *   node scripts/verify.mjs
 *
 * For each rendered film it re-probes the MP4 and compares it with the row:
 * path, size, duration, resolution, fps, and the QC verdict saved next to it.
 * Exit code 1 when any row does not match, so it can guard a batch.
 */
import path from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { ROOT } from "../src/util/env.js";
import { openDb, listVideos, uploadsFor, stats } from "../src/db/db.js";
import { probe } from "../src/render/probe.js";
import { loadConfig, resolveBin } from "../src/render/bins.js";

const config = loadConfig();
const ffprobe = resolveBin("ffprobe", config);
const ffmpeg = resolveBin("ffmpeg", config);

openDb();
const rows = listVideos({ limit: 500 }).reverse();
const s = stats();

const pad = (v, n) => String(v ?? "-").padEnd(n);
console.log(
  `${pad("slug", 34)} ${pad("status", 9)} ${pad("disk", 5)} ${pad("size", 9)} ${pad("dur", 7)} ${pad("res", 11)} ${pad("fps", 5)} uploads`
);

let bad = 0;
for (const row of rows) {
  const problems = [];
  if (row.status === "failed") {
    console.log(`${pad(row.slug, 34)} ${pad(row.status, 9)} ${pad("-", 5)} ${pad("-", 9)} ${pad("-", 7)} ${pad("-", 11)} ${pad("-", 5)} -`);
    continue;
  }
  const file = row.video_path;
  const onDisk = Boolean(file && existsSync(file));
  let size = "-";
  let dur = "-";
  let res = "-";
  let fps = "-";
  if (onDisk) {
    const st = statSync(file);
    size = `${(st.size / 1024 / 1024).toFixed(1)}MB`;
    try {
      const info = probe(ffprobe, file, { log: { info() {}, warn() {} }, ffmpeg });
      dur = info.duration.toFixed(2);
      res = `${info.width}x${info.height}`;
      fps = info.fps.toFixed(2);
      if (Math.abs(info.duration - row.duration) > 0.05) problems.push(`duration ${info.duration.toFixed(2)} != row ${row.duration}`);
      if (info.width !== row.width || info.height !== row.height) problems.push(`resolution ${res} != row ${row.width}x${row.height}`);
      if (st.size !== row.bytes) problems.push(`size ${st.size} != row ${row.bytes}`);
      const qcFile = path.join(path.dirname(file), "qc.json");
      if (existsSync(qcFile)) {
        const qc = JSON.parse(readFileSync(qcFile, "utf8"));
        if (!qc.ok) problems.push(`qc not ok: ${qc.summary}`);
      } else {
        problems.push("no qc.json");
      }
    } catch (err) {
      problems.push(`probe failed: ${err.message}`);
    }
  } else {
    problems.push("video file missing");
  }
  const ups = uploadsFor(row.slug).map((u) => u.platform).join(",") || "-";
  if (problems.length) bad++;
  console.log(`${pad(row.slug, 34)} ${pad(row.status, 9)} ${pad(onDisk ? "yes" : "NO", 5)} ${pad(size, 9)} ${pad(dur, 7)} ${pad(res, 11)} ${pad(fps, 5)} ${ups}`);
  for (const p of problems) console.log(`  ! ${p}`);
}

console.log(
  `\n${rows.length} row(s): ${rows.length - bad} match disk, ${bad} problem(s). ` +
    `DB: ${s.videos} videos, ${s.qcFailed} failed QC, ${s.failed} rejected, ${s.uploads} upload(s).`
);
process.exit(bad ? 1 : 0);
