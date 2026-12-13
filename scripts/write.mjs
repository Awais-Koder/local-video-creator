#!/usr/bin/env node
/**
 * Write one script with AI, validate it, and drop it in the queue.
 *
 *   node scripts/write.mjs --channel story --next
 *   node scripts/write.mjs --channel explainer --idea why_ice_floats
 *   node scripts/write.mjs --channel story --title "..." --premise "..."
 *   node scripts/write.mjs --channel story --next --print-prompt
 *   node scripts/write.mjs --channel story --next --mock     (no key needed)
 *
 * Options
 *   --channel <id>        config/channels/<id>.json (default: story)
 *   --idea <id>           idea id from the DB / stories/ideas.json
 *   --next                next unused idea for the channel
 *   --title / --premise   write about a topic that is not in the idea bank
 *   --duration <s>        override the channel's middle length
 *   --language <code>     narration language (default: channel language)
 *   --out <dir>           where the script goes (default: queue)
 *   --print-prompt        print the exact prompt and stop (paste it anywhere)
 *   --mock                use the local mock writer, no network
 *   --force               write even if the validation has errors
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, loadEnv } from "../src/util/env.js";
import { loadChannel, listChannels } from "../src/ai/channels.js";
import { libraryBlueprint } from "../src/library/blueprint.js";
import { buildMessages, wordBudget } from "../src/ai/prompt.js";
import { loadAiConfig, chat, parseJsonReply, describeAi } from "../src/ai/provider.js";
import { validateReply, finalizeScript, slugify } from "../src/ai/validate.js";
import { mockReply } from "../src/ai/mock.js";
import { openDb, seedIdeas, nextIdea, markIdeaUsed, listIdeas } from "../src/db/db.js";

loadEnv();
const argv = process.argv.slice(2);
const has = (name) => argv.includes(`--${name}`);
function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const channel = loadChannel(String(flag("channel", "story")));
const blueprint = libraryBlueprint();
const config = loadAiConfig();
const duration = Number(flag("duration", Math.round(((channel.duration?.[0] || 30) + (channel.duration?.[1] || 60)) / 2)));
const language = String(flag("language", channel.language || "en"));
const outDir = path.resolve(ROOT, String(flag("out", "queue")));
const mock = has("mock") || config.provider === "mock";

// ---------------------------------------------------------------- idea bank
openDb();
const bankFile = path.join(ROOT, "stories", "ideas.json");
if (existsSync(bankFile)) seedIdeas(JSON.parse(readFileSync(bankFile, "utf8")));

function pickIdea() {
  const id = flag("idea", null);
  if (id && id !== true) {
    const fromDb = listIdeas({ limit: 500 }).find((i) => i.id === String(id));
    if (fromDb) return { id: fromDb.id, title: fromDb.title, premise: fromDb.premise, tags: fromDb.tags.split(",").filter(Boolean) };
    const fromFile = existsSync(bankFile)
      ? JSON.parse(readFileSync(bankFile, "utf8")).find((i) => i.id === String(id))
      : null;
    if (fromFile) return fromFile;
    console.error(`[write] idea "${id}" not found. Run: npm run ideas -- --list`);
    process.exit(1);
  }
  if (has("next")) {
    let next = nextIdea({ channel: channel.id });
    if (!next) {
      // A new channel (e.g. story-hd) has no ideas of its own yet: reuse an
      // unused idea from a channel with the same format, so a new type of film
      // can be produced on day one.
      const siblingIds = listChannels()
        .filter((c) => c.id !== channel.id && c.format === channel.format)
        .map((c) => c.id);
      next = listIdeas({ status: "new", limit: 500 }).find((i) => siblingIds.includes(i.channel)) || null;
      if (next) {
        console.info(`[write] no "${channel.id}" idea left - reusing "${next.channel}" idea "${next.title}" (same format)`);
      }
    }
    if (!next && !flag("title")) {
      console.error(`[write] no new "${channel.id}" ideas left. Add one with: npm run ideas -- --add --channel ${channel.id} --title "..." --premise "..."`);
      process.exit(1);
    }
    if (next) return { id: next.id, title: next.title, premise: next.premise, tags: next.tags.split(",").filter(Boolean) };
  }
  const title = flag("title", null);
  if (title && title !== true) {
    return {
      id: slugify(title),
      title: String(title),
      premise: String(flag("premise", title) === true ? title : flag("premise", title)),
      tags: [],
    };
  }
  return null;
}

const idea = pickIdea();

// --------------------------------------------------------------- prompt only
if (has("print-prompt")) {
  const messages = buildMessages({ blueprint, channel, idea: idea || { title: "Untitled", premise: "" }, duration, language, errors: [] });
  console.log(`# channel: ${channel.name} (${channel.id})   duration: ${duration}s   words: ~${wordBudget(duration)}`);
  console.log(`# provider: ${describeAi(config)}\n`);
  console.log("=========== SYSTEM PROMPT ===========\n");
  console.log(messages[0].content);
  console.log("\n=========== USER PROMPT ===========\n");
  console.log(messages[1].content);
  process.exit(0);
}

if (!idea) {
  console.error("usage: node scripts/write.mjs --channel story --next|--idea <id>|--title \"...\" --premise \"...\" [--mock] [--print-prompt]");
  process.exit(1);
}

console.log(`[write] channel "${channel.id}" (${channel.format}), ${duration}s, ~${wordBudget(duration)} spoken words`);
console.log(`[write] idea: ${idea.title}`);
console.log(`[write] writer: ${mock ? "local mock (no AI)" : describeAi(config)}`);

// -------------------------------------------------------------------- loop
const fixAttempts = Number(config.fixAttempts ?? 2);
let errors = [];
let lastRaw = null;
let final = null;

for (let attempt = 0; attempt <= fixAttempts; attempt++) {
  const messages = buildMessages({ blueprint, channel, idea, duration, language, errors });
  let reply;
  try {
    if (mock) {
      reply = mockReply({ idea, channel, duration });
      lastRaw = reply;
    } else {
      const r = await chat({ messages, config });
      lastRaw = r.text;
      reply = parseJsonReply(r.text);
    }
  } catch (err) {
    console.error(`[write] attempt ${attempt + 1} failed: ${err.message}`);
    errors = [`Your last reply could not be used: ${err.message}`];
    continue;
  }

  const check = validateReply(reply, { channel, duration, blueprint });
  for (const w of check.warnings) console.warn(`[check] warn: ${w}`);
  if (check.ok) {
    final = { script: finalizeScript(check.script, { channel, publish: check.publish, idea }), publish: check.publish };
    break;
  }
  errors = check.errors;
  console.warn(`[check] ${errors.length} error(s):`);
  for (const e of errors) console.warn(`  - ${e}`);
}

if (!final) {
  mkdirSync(path.join(outDir, "failed"), { recursive: true });
  const rawName = `failed/${slugify(idea.title)}_${Date.now()}.json`;
  writeFileSync(path.join(outDir, rawName), typeof lastRaw === "string" ? lastRaw : JSON.stringify(lastRaw, null, 2));
  console.error(`[write] gave up after ${fixAttempts + 1} attempt(s). Raw reply saved to ${path.join(outDir, rawName)}`);
  process.exit(1);
}

// ---------------------------------------------------------------- save it
mkdirSync(outDir, { recursive: true });
let slug = final.script.meta.slug;
let file = path.join(outDir, `${slug}.json`);
let n = 1;
while (existsSync(file)) file = path.join(outDir, `${slug}_${++n}.json`);

const json = JSON.stringify(final.script, null, 2);
writeFileSync(file, `${json}\n`);

const words = final.script.voiceover.reduce((s, v) => s + String(v.line).split(/\s+/).filter(Boolean).length, 0);
console.log(`\n[write] saved ${path.relative(ROOT, file)}`);
console.log(`[write] "${final.script.meta.title}"  ${final.script.meta.duration}s  ${final.script.beats.length} beats  ${final.script.voiceover.length} lines (${words} words)`);
console.log(`[write] publish title: ${final.script.publish.title}`);
console.log(`[write] render it: npm run render -- ${path.relative(ROOT, file)}`);
console.log(`[write] or render the whole queue: npm run queue`);

if (idea.id) markIdeaUsed(idea.id, slug);
