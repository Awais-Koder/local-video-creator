/**
 * SQLite bookkeeping for the whole studio (Node's built-in node:sqlite, no
 * native module to compile).
 *
 * Tables
 *   ideas    the story bank (config/ideas + stories/ideas.json)
 *   videos   one row per rendered film, keyed by slug
 *   uploads  one row per platform per video: the proof that it went out
 *   jobs     every render attempt, so a failed job is visible, not lost
 *
 * Rules
 *   - The DB is a record, never the source of truth: files in out/ still work.
 *   - `uploads` has a UNIQUE(video_id, platform) key, so a video cannot be
 *     pushed to the same platform twice by accident (use --force to override).
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../util/env.js";

export const DB_PATH = process.env.STUDIO_DB || path.join(ROOT, "data", "studio.db");

const SCHEMA = `
create table if not exists ideas (
  id text primary key,
  channel text not null,
  title text not null,
  premise text not null,
  tags text default '',
  status text not null default 'new',
  created_at text not null,
  used_at text,
  video_slug text
);

create table if not exists videos (
  id integer primary key autoincrement,
  slug text not null unique,
  title text not null,
  channel text,
  story_path text,
  video_path text,
  thumb_path text,
  duration real,
  width integer,
  height integer,
  fps integer,
  bytes integer,
  quality text,
  status text not null default 'rendered',
  qc text,
  render_ms integer,
  warnings integer default 0,
  created_at text not null
);

create table if not exists uploads (
  id integer primary key autoincrement,
  video_id integer not null references videos(id),
  platform text not null,
  platform_id text,
  url text,
  privacy text,
  scheduled_at text,
  status text not null default 'uploaded',
  uploaded_at text not null,
  unique (video_id, platform)
);

create table if not exists jobs (
  id integer primary key autoincrement,
  slug text not null,
  stage text not null,
  status text not null,
  attempt integer default 1,
  error text,
  started_at text not null,
  finished_at text
);

create table if not exists meta (
  key text primary key,
  value text
);
`;

let db = null;

export function openDb(file = DB_PATH) {
  if (db) return db;
  mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec("pragma journal_mode = wal");
  db.exec("pragma foreign_keys = on");
  db.exec(SCHEMA);
  return db;
}

export function closeDb() {
  db?.close();
  db = null;
}

const now = () => new Date().toISOString();

// ------------------------------------------------------------------- ideas
export function seedIdeas(ideas = []) {
  const d = openDb();
  const insert = d.prepare(
    `insert into ideas (id, channel, title, premise, tags, status, created_at)
     values (?, ?, ?, ?, ?, 'new', ?)
     on conflict(id) do nothing`
  );
  let added = 0;
  for (const idea of ideas) {
    if (!idea?.id || !idea.title) continue;
    const r = insert.run(
      String(idea.id),
      String(idea.channel || "story"),
      String(idea.title),
      String(idea.premise || ""),
      Array.isArray(idea.tags) ? idea.tags.join(",") : String(idea.tags || ""),
      now()
    );
    if (r.changes) added++;
  }
  return added;
}

export function listIdeas({ channel = null, status = null, limit = 100 } = {}) {
  const d = openDb();
  const where = [];
  const args = [];
  if (channel) {
    where.push("channel = ?");
    args.push(channel);
  }
  if (status) {
    where.push("status = ?");
    args.push(status);
  }
  const sql = `select * from ideas ${where.length ? `where ${where.join(" and ")}` : ""} order by created_at desc limit ?`;
  return d.prepare(sql).all(...args, limit);
}

/** Next idea for a channel (or any channel), oldest first. */
export function nextIdea({ channel = null } = {}) {
  const d = openDb();
  const rows = channel
    ? d.prepare("select * from ideas where status = 'new' and channel = ? order by created_at asc limit 1").all(channel)
    : d.prepare("select * from ideas where status = 'new' order by created_at asc limit 1").all();
  return rows[0] || null;
}

export function markIdeaUsed(id, videoSlug = null) {
  openDb()
    .prepare("update ideas set status = 'used', used_at = ?, video_slug = ? where id = ?")
    .run(now(), videoSlug, String(id));
}

export function addIdea({ id, channel, title, premise, tags = [] }) {
  openDb()
    .prepare(
      `insert into ideas (id, channel, title, premise, tags, status, created_at)
       values (?, ?, ?, ?, ?, 'new', ?)
       on conflict(id) do update set title = excluded.title, premise = excluded.premise, tags = excluded.tags`
    )
    .run(String(id), String(channel), String(title), String(premise || ""), tags.join(","), now());
}

// ------------------------------------------------------------------ videos
export function upsertVideo(v) {
  const d = openDb();
  d.prepare(
    `insert into videos (slug, title, channel, story_path, video_path, thumb_path, duration, width, height, fps, bytes, quality, status, qc, render_ms, warnings, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict(slug) do update set
       title = excluded.title, channel = excluded.channel, story_path = excluded.story_path,
       video_path = excluded.video_path, thumb_path = excluded.thumb_path, duration = excluded.duration,
       width = excluded.width, height = excluded.height, fps = excluded.fps, bytes = excluded.bytes,
       quality = excluded.quality, status = excluded.status, qc = excluded.qc,
       render_ms = excluded.render_ms, warnings = excluded.warnings`
  ).run(
    String(v.slug),
    String(v.title || v.slug),
    v.channel ?? null,
    v.story_path ?? null,
    v.video_path ?? null,
    v.thumb_path ?? null,
    v.duration ?? null,
    v.width ?? null,
    v.height ?? null,
    v.fps ?? null,
    v.bytes ?? null,
    v.quality ?? null,
    v.status || "rendered",
    v.qc ? JSON.stringify(v.qc) : null,
    v.render_ms ?? null,
    v.warnings ?? 0,
    now()
  );
  return getVideo(v.slug);
}

export function getVideo(slug) {
  return openDb().prepare("select * from videos where slug = ?").get(String(slug)) || null;
}

export function listVideos({ limit = 50 } = {}) {
  return openDb()
    .prepare(
      `select v.*, (select count(*) from uploads u where u.video_id = v.id) as upload_count
       from videos v order by v.created_at desc limit ?`
    )
    .all(limit);
}

// ----------------------------------------------------------------- uploads
export function recordUpload({ slug, platform, platformId, url, privacy, scheduledAt = null, status = "uploaded" }) {
  const video = getVideo(slug);
  if (!video) throw new Error(`unknown video "${slug}" - render it first`);
  try {
    openDb()
      .prepare(
        `insert into uploads (video_id, platform, platform_id, url, privacy, scheduled_at, status, uploaded_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(video.id, String(platform), platformId ?? null, url ?? null, privacy ?? null, scheduledAt ?? null, status, now());
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String(err.message))) {
      const e = new Error(`${platform} is already recorded for "${slug}" (one upload per video + platform)`);
      e.code = "DUPLICATE_UPLOAD";
      throw e;
    }
    throw err;
  }
  return getUpload(slug, platform);
}

export function getUpload(slug, platform) {
  const video = getVideo(slug);
  if (!video) return null;
  return (
    openDb()
      .prepare("select * from uploads where video_id = ? and platform = ?")
      .get(video.id, String(platform)) || null
  );
}

export function uploadsFor(slug) {
  const video = getVideo(slug);
  if (!video) return [];
  return openDb().prepare("select * from uploads where video_id = ? order by uploaded_at").all(video.id);
}

export function deleteUpload(id) {
  openDb().prepare("delete from uploads where id = ?").run(Number(id));
}

// -------------------------------------------------------------------- jobs
export function jobStart({ slug, stage, attempt = 1 }) {
  const r = openDb()
    .prepare("insert into jobs (slug, stage, status, attempt, started_at) values (?, ?, 'running', ?, ?)")
    .run(String(slug), String(stage), attempt, now());
  return Number(r.lastInsertRowid);
}

export function jobEnd(id, status, error = null) {
  openDb()
    .prepare("update jobs set status = ?, error = ?, finished_at = ? where id = ?")
    .run(String(status), error ? String(error).slice(0, 2000) : null, now(), Number(id));
}

export function recentJobs(limit = 30) {
  return openDb().prepare("select * from jobs order by id desc limit ?").all(limit);
}

// ------------------------------------------------------------------- misc
export function setMeta(key, value) {
  openDb()
    .prepare(
      "insert into meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value"
    )
    .run(String(key), String(value));
}

export function getMeta(key, fallback = null) {
  return openDb().prepare("select value from meta where key = ?").get(String(key))?.value ?? fallback;
}

export function stats() {
  const d = openDb();
  const one = (sql) => d.prepare(sql).get();
  return {
    ideas: one("select count(*) as n from ideas").n,
    ideasNew: one("select count(*) as n from ideas where status = 'new'").n,
    videos: one("select count(*) as n from videos").n,
    rendered: one("select count(*) as n from videos where status = 'rendered' or status = 'uploaded'").n,
    qcFailed: one("select count(*) as n from videos where status = 'qc_failed'").n,
    failed: one("select count(*) as n from videos where status = 'failed'").n,
    uploads: one("select count(*) as n from uploads").n,
    youtube: one("select count(*) as n from uploads where platform = 'youtube'").n,
    facebook: one("select count(*) as n from uploads where platform = 'facebook'").n,
    jobs: one("select count(*) as n from jobs").n,
  };
}
