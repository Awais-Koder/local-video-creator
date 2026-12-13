#!/usr/bin/env node
/**
 * Inspect the studio database (data/studio.db).
 *
 *   node scripts/db.mjs                 stats + the last videos
 *   node scripts/db.mjs --videos        every film, with its uploads
 *   node scripts/db.mjs --uploads       the upload record (the proof it went out)
 *   node scripts/db.mjs --jobs          render attempts, newest first
 *   node scripts/db.mjs --ideas [--channel story]
 *   node scripts/db.mjs --forget-upload <id>   remove one upload row (e.g. a mistake)
 */
import { openDb, stats, listVideos, uploadsFor, recentJobs, listIdeas, deleteUpload, DB_PATH } from "../src/db/db.js";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(`--${n}`);
const value = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d;
};

openDb();
const s = stats();

console.log(`database: ${DB_PATH}`);
console.log(
  `ideas ${s.ideas} (${s.ideasNew} new)   videos ${s.videos} (${s.rendered} ok, ${s.qcFailed} failed QC, ${s.failed} rejected)   ` +
    `uploads ${s.uploads} (YouTube ${s.youtube}, Facebook ${s.facebook})   jobs ${s.jobs}`
);

if (has("uploads") || has("videos") || argv.length === 0) {
  const rows = listVideos({ limit: has("videos") ? 200 : 12 });
  console.log(`\n${"slug".padEnd(30)} ${"status".padEnd(10)} ${"dur".padStart(5)}  uploads / reason`);
  for (const v of rows) {
    const ups = uploadsFor(v.slug);
    const marks = ups
      .map((u) => `${u.platform}${u.status === "failed" ? "!" : ""}${u.scheduled_at ? "*" : ""}`)
      .join(", ");
    let note = marks || "-";
    if (!ups.length && v.status !== "rendered" && v.qc) {
      try {
        note = JSON.parse(v.qc)?.summary || note;
      } catch {
        note = String(v.qc).slice(0, 70);
      }
    }
    console.log(
      `${String(v.slug).padEnd(30)} ${String(v.status).padEnd(10)} ${String(v.duration ?? "-").padStart(5)}  ${note}`
    );
  }
  console.log("\n(* scheduled, ! failed)");
}

if (has("uploads")) {
  const rows = listVideos({ limit: 200 });
  const all = rows.flatMap((v) => uploadsFor(v.slug).map((u) => ({ ...u, slug: v.slug })));
  console.log(`\n${"slug".padEnd(28)} ${"platform".padEnd(9)} ${"id".padEnd(14)} url`);
  for (const u of all) {
    console.log(`${u.slug.padEnd(28)} ${u.platform.padEnd(9)} ${String(u.platform_id || "-").padEnd(14)} ${u.url || u.status}`);
  }
}

if (has("jobs")) {
  console.log(`\n${"id".padStart(4)} ${"slug".padEnd(28)} ${"stage".padEnd(14)} ${"status".padEnd(10)} error`);
  for (const j of recentJobs(40)) {
    console.log(
      `${String(j.id).padStart(4)} ${String(j.slug).padEnd(28)} ${String(j.stage).padEnd(14)} ${String(j.status).padEnd(10)} ${j.error || ""}`
    );
  }
}

if (has("ideas")) {
  const rows = listIdeas({ channel: value("channel"), limit: 200 });
  console.log(`\n${"id".padEnd(22)} ${"channel".padEnd(10)} ${"status".padEnd(6)} title`);
  for (const r of rows) console.log(`${r.id.padEnd(22)} ${r.channel.padEnd(10)} ${r.status.padEnd(6)} ${r.title}`);
}

if (has("forget-upload")) {
  const id = Number(value("forget-upload", 0));
  if (!id) {
    console.error("usage: node scripts/db.mjs --forget-upload <id>");
    process.exit(1);
  }
  deleteUpload(id);
  console.log(`[db] upload ${id} removed - that video can be published again`);
}
