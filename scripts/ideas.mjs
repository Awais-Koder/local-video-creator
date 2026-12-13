#!/usr/bin/env node
/**
 * The idea bank.
 *
 *   node scripts/ideas.mjs --seed                 load stories/ideas.json into SQLite
 *   node scripts/ideas.mjs --list [--channel story] [--status new]
 *   node scripts/ideas.mjs --add --channel story --title "..." --premise "..."
 *   node scripts/ideas.mjs --next --channel story
 */
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { ROOT } from "../src/util/env.js";
import { openDb, seedIdeas, listIdeas, nextIdea, addIdea, stats } from "../src/db/db.js";
import { slugify } from "../src/ai/validate.js";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(`--${n}`);
function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

openDb();

if (has("seed")) {
  const file = path.join(ROOT, "stories", "ideas.json");
  if (!existsSync(file)) {
    console.error(`[ideas] ${file} not found`);
    process.exit(1);
  }
  const added = seedIdeas(JSON.parse(readFileSync(file, "utf8")));
  console.log(`[ideas] seeded ${added} new idea(s) from stories/ideas.json`);
}

if (has("add")) {
  const title = flag("title");
  const premise = flag("premise", "");
  const channel = flag("channel", "story");
  if (!title || title === true) {
    console.error('usage: node scripts/ideas.mjs --add --channel story --title "..." --premise "..."');
    process.exit(1);
  }
  const id = flag("id", slugify(title));
  addIdea({ id, channel, title: String(title), premise: String(premise === true ? "" : premise), tags: [] });
  console.log(`[ideas] added "${title}" (${id}) to channel ${channel}`);
}

if (has("next")) {
  const channel = flag("channel", null);
  const idea = nextIdea({ channel: channel && channel !== true ? String(channel) : null });
  console.log(idea ? JSON.stringify(idea, null, 2) : "[ideas] none left");
}

if (has("list") || (!has("seed") && !has("add") && !has("next"))) {
  const channel = flag("channel", null);
  const status = flag("status", null);
  const rows = listIdeas({
    channel: channel && channel !== true ? String(channel) : null,
    status: status && status !== true ? String(status) : null,
    limit: 200,
  });
  if (!rows.length) {
    console.log("[ideas] empty. Seed the bank: node scripts/ideas.mjs --seed");
  } else {
    const pad = (s, n) => String(s).padEnd(n).slice(0, n);
    console.log(`${pad("id", 22)} ${pad("channel", 10)} ${pad("status", 6)} title`);
    for (const r of rows) console.log(`${pad(r.id, 22)} ${pad(r.channel, 10)} ${pad(r.status, 6)} ${r.title}`);
    console.log(`\n${rows.length} idea(s)`);
  }
}

console.log(
  `\n[db] ${stats().ideas} ideas (${stats().ideasNew} new), ${stats().videos} videos, ${stats().uploads} upload(s)`
);
