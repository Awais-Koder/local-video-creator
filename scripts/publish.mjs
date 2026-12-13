#!/usr/bin/env node
/**
 * Publish a finished film to YouTube and/or Facebook, and record it.
 *
 *   node scripts/publish.mjs my_slug                      (both platforms, public)
 *   node scripts/publish.mjs my_slug --platform youtube
 *   node scripts/publish.mjs my_slug --privacy unlisted
 *   node scripts/publish.mjs my_slug --schedule 2026-12-14T18:00
 *   node scripts/publish.mjs --pending --platform youtube  (everything not yet uploaded)
 *   node scripts/publish.mjs my_slug --dry-run             (show the payload, upload nothing)
 *
 * Setup (once):
 *   node scripts/publish.mjs --yt-id <client-id> --yt-secret <client-secret>
 *   node scripts/publish.mjs --connect-youtube
 *   node scripts/publish.mjs --facebook-token <user-token>
 *   node scripts/publish.mjs --facebook-pages
 *   node scripts/publish.mjs --facebook-page <page-id>
 *
 * State:
 *   node scripts/publish.mjs --status
 *
 * A video that is already on a platform is never sent again unless --force.
 */
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { ROOT } from "../src/util/env.js";
import { publishConfig, loadSecrets, publicSocial, setYoutubeCredentials, youtubeAuthUrl, youtubeConnect, saveFacebookToken, facebookPages, selectFacebookPage, youtubeUpload, facebookUpload } from "../src/publish/social.js";
import { buildCopy, readPublish } from "../src/publish/copy.js";
import { openDb, getVideo, getUpload, uploadsFor, recordUpload, deleteUpload, upsertVideo, listVideos } from "../src/db/db.js";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(`--${n}`);
function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const config = publishConfig();
const platformArg = String(flag("platform", "both"));
const platforms = platformArg === "both" ? ["youtube", "facebook"] : [platformArg];
const privacy = String(flag("privacy", config.privacy || "public"));
const schedule = flag("schedule", null);
const dryRun = has("dry-run");
const force = has("force");

openDb();

// ---------------------------------------------------------------- setup steps
if (has("yt-id")) {
  setYoutubeCredentials(flag("yt-id", ""), flag("yt-secret", ""), config);
  console.log("[publish] YouTube OAuth client saved");
  process.exit(0);
}

if (has("facebook-token")) {
  const token = flag("facebook-token", null) || process.env.FACEBOOK_TOKEN || "";
  if (!token || token === true) {
    console.error("[publish] give the token with --facebook-token <token> or FACEBOOK_TOKEN=...");
    process.exit(1);
  }
  saveFacebookToken(String(token), config);
  console.log("[publish] Facebook token saved - now load the pages: --facebook-pages");
  process.exit(0);
}

if (has("facebook-pages")) {
  const pages = await facebookPages(config);
  for (const p of pages) console.log(`  page ${p.id}  ${p.name}`);
  console.log("[publish] pick one: --facebook-page <id>");
  process.exit(0);
}

if (has("facebook-page")) {
  const page = selectFacebookPage(String(flag("facebook-page", "")), config);
  console.log(`[publish] Facebook page: ${page.name} (${page.id})`);
  process.exit(0);
}

if (has("connect-youtube")) {
  const port = Number(flag("port", 4780));
  const { url, redirect } = youtubeAuthUrl(port, config);
  console.log(`[publish] open this URL in a browser:\n\n  ${url}\n`);
  console.log(`[publish] the redirect URI for the Google Cloud OAuth client must be:\n\n  ${redirect}\n`);
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (u.pathname !== "/api/social/youtube/callback") {
      res.writeHead(404).end("not found");
      return;
    }
    const code = u.searchParams.get("code");
    const state = u.searchParams.get("state");
    const error = u.searchParams.get("error");
    try {
      if (error) throw new Error(error);
      if (!code || !state) throw new Error("missing code/state");
      const title = await youtubeConnect(code, state, port, config);
      res.writeHead(200, { "content-type": "text/html" }).end(
        `<h2>YouTube connected: ${title}</h2><p>You can close this tab.</p>`
      );
      console.log(`[publish] connected: ${title}`);
    } catch (err) {
      res.writeHead(400, { "content-type": "text/html" }).end(`<h2>Connect failed</h2><p>${err.message}</p>`);
      console.error(`[publish] connect failed: ${err.message}`);
    } finally {
      setTimeout(() => server.close(() => process.exit(0)), 800);
    }
  });
  server.listen(port, "127.0.0.1", () => console.log(`[publish] waiting for the callback on ${redirect}\n`));
} else if (has("status")) {
  const s = publicSocial(config);
  console.log(`secrets file: ${s.secretsFile}`);
  console.log(
    `youtube: ${s.youtube.connected ? `connected (${s.youtube.channelTitle})` : s.youtube.configured ? "credentials saved, not connected" : "not set up"}`
  );
  console.log(
    `facebook: ${s.facebook.pageName ? `page ${s.facebook.pageName}` : s.facebook.hasToken ? "token saved, pick a page" : "not set up"}`
  );
  const rows = listVideos({ limit: 100 });
  console.log(`\n${rows.length} video(s) in the library:`);
  for (const v of rows) {
    const ups = uploadsFor(v.slug);
    const marks = ups.map((u) => `${u.platform}${u.scheduled_at ? " (scheduled)" : ""}`).join(", ");
    console.log(`  ${v.slug.padEnd(28)} ${String(v.status).padEnd(10)} ${marks || "-"}`);
  }
  process.exit(0);
} else {
  await publishRequested();
}

// -------------------------------------------------------------------- upload
async function resolveTargets() {
  if (has("pending")) {
    const rows = listVideos({ limit: 200 }).filter((v) => v.video_path && existsSync(v.video_path));
    const targets = [];
    for (const row of rows) {
      const missing = platforms.filter((p) => !getUpload(row.slug, p));
      if (missing.length) targets.push({ slug: row.slug, outDir: path.dirname(row.video_path), videoPath: row.video_path, missing });
    }
    return targets;
  }
  const arg = argv.find((a) => !a.startsWith("--"));
  if (!arg) {
    console.error("usage: node scripts/publish.mjs <slug|path> [--platform both] [--privacy unlisted] [--schedule ISO] [--dry-run]");
    process.exit(1);
  }
  const abs = path.isAbsolute(arg) ? arg : path.resolve(ROOT, arg);
  const videoPath = abs.endsWith(".mp4") ? abs : path.join(path.resolve(ROOT, "out"), arg, "video.mp4");
  if (!existsSync(videoPath)) {
    console.error(`[publish] no video at ${path.relative(ROOT, videoPath)}`);
    process.exit(1);
  }
  const outDir = path.dirname(videoPath);
  return [{ slug: path.basename(outDir), outDir, videoPath, missing: platforms }];
}

async function publishRequested() {
  const secrets = loadSecrets(config);
  const targets = await resolveTargets();
  if (!targets.length) {
    console.log("[publish] nothing to do - every film is already uploaded");
    return;
  }

  for (const t of targets) {
    const scriptCopy = path.join(t.outDir, "script.json");
    const script = existsSync(scriptCopy) ? JSON.parse(readFileSync(scriptCopy, "utf8")) : { meta: { title: t.slug } };
    const stored = readPublish(t.outDir);
    const copy = stored
      ? { ...buildCopy({ script, outDir: t.outDir, config }), ...stored }
      : buildCopy({ script, outDir: t.outDir, config });
    const title = String(copy.title || t.slug).slice(0, 100);
    const description = String(copy.description || "").slice(0, 5000);
    const tags = copy.tags || [];

    if (!getVideo(t.slug)) {
      upsertVideo({ slug: t.slug, title, channel: script?.meta?.channel, video_path: t.videoPath, status: "rendered" });
    }

    console.log(`\n[publish] ${t.slug}`);
    console.log(`  title: ${title}`);
    console.log(`  tags:  ${tags.slice(0, 10).join(", ")}`);
    console.log(`  file:  ${path.relative(ROOT, t.videoPath)}`);

    for (const platform of platforms) {
      const previous = getUpload(t.slug, platform);
      if (previous && !force) {
        console.log(`  ${platform}: already uploaded - skipped (use --force to send again)`);
        continue;
      }
      // --force: the ledger has one row per (video, platform), so replace it
      if (previous && force && !dryRun) deleteUpload(previous.id);
      if (dryRun) {
        console.log(`  ${platform}: DRY RUN - would upload (privacy ${privacy}${schedule ? `, at ${schedule}` : ""})`);
        continue;
      }
      try {
        if (platform === "youtube") {
          if (!secrets.youtube.refreshToken) throw new Error("YouTube is not connected (--connect-youtube)");
          const r = await youtubeUpload(
            t.videoPath,
            { title, description, tags, privacy, publishAt: schedule, categoryId: copy.categoryId || config.categoryId, madeForKids: config.madeForKids },
            config
          );
          recordUpload({ slug: t.slug, platform, platformId: r.id, url: r.url, privacy, scheduledAt: r.scheduledFor || null });
          console.log(`  youtube: ${r.url}${r.scheduledFor ? ` (goes live ${r.scheduledFor})` : ""}`);
        } else if (platform === "facebook") {
          if (!secrets.facebook.pageId) throw new Error("No Facebook page selected (--facebook-page <id>)");
          const r = await facebookUpload(t.videoPath, { title, description, publishAt: schedule }, config);
          recordUpload({ slug: t.slug, platform, platformId: r.id, url: r.url, privacy, scheduledAt: r.scheduledFor || null });
          console.log(`  facebook: ${r.url}${r.scheduledFor ? ` (goes live ${r.scheduledFor})` : ""}`);
        } else {
          throw new Error(`unknown platform "${platform}"`);
        }
        upsertVideo({ slug: t.slug, title, channel: script?.meta?.channel, video_path: t.videoPath, status: "uploaded" });
      } catch (err) {
        console.error(`  ${platform}: FAILED - ${err.message}`);
        recordUpload({ slug: t.slug, platform, platformId: null, url: null, privacy, status: "failed" }).catch?.(() => {});
        process.exitCode = 1;
      }
    }
  }
  console.log("\n[publish] done. Check the record with: npm run db -- --videos");
}
