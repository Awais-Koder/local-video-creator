/**
 * YouTube + Facebook publishing.
 *
 * Ported from 2dvids (studio/ui/social.mjs) so both projects share one proven
 * upload path: OAuth refresh for YouTube, a resumable upload, and the Facebook
 * Graph video upload. No dependencies - global fetch only.
 *
 * Credentials live in the secrets file from config/publish.json. By default
 * that is 2dvids' file, so an already-connected channel keeps working.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { ROOT } from "../util/env.js";

const GRAPH = "https://graph.facebook.com/v21.0";
const GRAPH_VIDEO = "https://graph-video.facebook.com/v21.0";
const YT_SCOPE =
  "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";

export function publishConfig() {
  const file = path.join(ROOT, "config", "publish.json");
  const raw = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  return {
    privacy: "public",
    categoryId: "24",
    madeForKids: false,
    defaultTags: [],
    ...raw,
  };
}

export function secretsFile(config = publishConfig()) {
  const configured = config.secretsFile || ".secrets.json";
  return path.isAbsolute(configured) ? configured : path.resolve(ROOT, configured);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function saveJson(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 1), { mode: 0o600 });
}

export function loadSecrets(config = publishConfig()) {
  const s = readJson(secretsFile(config));
  return {
    youtube: {
      clientId: String(s.youtube?.clientId ?? ""),
      clientSecret: String(s.youtube?.clientSecret ?? ""),
      refreshToken: String(s.youtube?.refreshToken ?? ""),
      channelTitle: String(s.youtube?.channelTitle ?? ""),
    },
    facebook: {
      token: String(s.facebook?.token ?? ""),
      pageId: String(s.facebook?.pageId ?? ""),
      pageName: String(s.facebook?.pageName ?? ""),
      pages: Array.isArray(s.facebook?.pages) ? s.facebook.pages : [],
    },
  };
}

export function saveSecrets(s, config = publishConfig()) {
  saveJson(secretsFile(config), s);
}

export function publicSocial(config = publishConfig()) {
  const s = loadSecrets(config);
  return {
    secretsFile: secretsFile(config),
    youtube: {
      configured: Boolean(s.youtube.clientId && s.youtube.clientSecret),
      connected: Boolean(s.youtube.refreshToken),
      channelTitle: s.youtube.channelTitle,
    },
    facebook: {
      hasToken: Boolean(s.facebook.token),
      pageId: s.facebook.pageId,
      pageName: s.facebook.pageName,
      pages: s.facebook.pages.map((p) => ({ id: p.id, name: p.name })),
    },
  };
}

export function setYoutubeCredentials(clientId, clientSecret, config = publishConfig()) {
  const s = loadSecrets(config);
  s.youtube.clientId = String(clientId ?? "").trim();
  s.youtube.clientSecret = String(clientSecret ?? "").trim();
  s.youtube.refreshToken = "";
  s.youtube.channelTitle = "";
  saveSecrets(s, config);
}

export function disconnectYoutube(config = publishConfig()) {
  const s = loadSecrets(config);
  s.youtube.refreshToken = "";
  s.youtube.channelTitle = "";
  saveSecrets(s, config);
}

// --------------------------------------------------------------- youtube auth
const states = new Map();

export function youtubeAuthUrl(port, config = publishConfig()) {
  const s = loadSecrets(config);
  if (!s.youtube.clientId || !s.youtube.clientSecret) {
    throw new Error("Save the YouTube OAuth client id and secret first (--yt-id and --yt-secret).");
  }
  const state = randomBytes(12).toString("hex");
  states.set(state, Date.now());
  for (const [key, at] of states) if (Date.now() - at > 15 * 60 * 1000) states.delete(key);
  const redirect = `http://127.0.0.1:${port}/api/social/youtube/callback`;
  const params = new URLSearchParams({
    client_id: s.youtube.clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: YT_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, redirect };
}

export function hasOAuthState(state) {
  return states.has(state);
}

async function ytJson(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!r.ok) {
    const msg =
      data?.error?.message || data?.error_description || data?.raw || `YouTube request failed (${r.status})`;
    throw new Error(msg);
  }
  return data;
}

export async function youtubeConnect(code, state, port, config = publishConfig()) {
  if (!states.has(state)) throw new Error("OAuth state expired. Start the connect step again.");
  states.delete(state);
  const s = loadSecrets(config);
  const body = new URLSearchParams({
    code,
    client_id: s.youtube.clientId,
    client_secret: s.youtube.clientSecret,
    redirect_uri: `http://127.0.0.1:${port}/api/social/youtube/callback`,
    grant_type: "authorization_code",
  });
  const token = await ytJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!token.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again."
    );
  }
  const channel = await ytJson("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  const title = channel.items?.[0]?.snippet?.title ?? "YouTube channel";
  const next = loadSecrets(config);
  next.youtube.refreshToken = token.refresh_token;
  next.youtube.channelTitle = title;
  saveSecrets(next, config);
  return title;
}

async function youtubeAccessToken(config = publishConfig()) {
  const s = loadSecrets(config);
  if (!s.youtube.refreshToken) throw new Error("Connect the YouTube channel first: npm run publish -- --connect-youtube");
  const body = new URLSearchParams({
    client_id: s.youtube.clientId,
    client_secret: s.youtube.clientSecret,
    refresh_token: s.youtube.refreshToken,
    grant_type: "refresh_token",
  });
  const token = await ytJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  return token.access_token;
}

/**
 * Resumable upload. `publishAt` makes YouTube hold the video private and flip
 * it public at that time (it needs at least a few minutes of notice).
 */
export async function youtubeUpload(file, { title, description, tags = [], privacy = "public", publishAt = null, categoryId = "24", madeForKids = false }, config = publishConfig()) {
  const access = await youtubeAccessToken(config);
  const bytes = readFileSync(file);
  const meta = {
    snippet: {
      title: String(title || path.basename(file)).slice(0, 100),
      description: String(description || "").slice(0, 5000),
      tags: tags.slice(0, 15).map((t) => String(t).replace(/^#/, "").slice(0, 30)),
      categoryId: String(categoryId || "24"),
    },
    status: {
      privacyStatus: publishAt ? "private" : privacy,
      selfDeclaredMadeForKids: !!madeForKids,
      ...(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
    },
  };
  const start = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${access}`,
        "content-type": "application/json; charset=UTF-8",
        "x-upload-content-type": "video/mp4",
        "x-upload-content-length": String(bytes.length),
      },
      body: JSON.stringify(meta),
      signal: AbortSignal.timeout(60_000),
    }
  );
  if (!start.ok) {
    const text = await start.text();
    let msg = text;
    try {
      msg = JSON.parse(text)?.error?.message ?? text;
    } catch {
      /* keep text */
    }
    throw new Error(`YouTube upload refused: ${msg}`);
  }
  const session = start.headers.get("location");
  if (!session) throw new Error("YouTube did not return an upload session URL.");

  const put = await fetch(session, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(bytes.length) },
    body: bytes,
    signal: AbortSignal.timeout(20 * 60_000),
  });
  const text = await put.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!put.ok || !data.id) {
    throw new Error(`YouTube upload failed (${put.status}): ${data?.error?.message ?? text.slice(0, 300)}`);
  }
  return {
    id: data.id,
    url: `https://youtu.be/${data.id}`,
    ...(publishAt ? { scheduledFor: new Date(publishAt).toISOString() } : {}),
  };
}

// -------------------------------------------------------------------- facebook
async function fbJson(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!r.ok || data.error) throw new Error(data?.error?.message || `Facebook request failed (${r.status})`);
  return data;
}

export function saveFacebookToken(token, config = publishConfig()) {
  const s = loadSecrets(config);
  s.facebook.token = String(token ?? "").trim();
  s.facebook.pageId = "";
  s.facebook.pageName = "";
  s.facebook.pages = [];
  saveSecrets(s, config);
}

export async function facebookPages(config = publishConfig()) {
  const s = loadSecrets(config);
  if (!s.facebook.token) throw new Error("Save a Facebook user access token first (--facebook-token or FACEBOOK_TOKEN).");
  const data = await fbJson(
    `${GRAPH}/me/accounts?fields=id,name,access_token&limit=100&access_token=${encodeURIComponent(s.facebook.token)}`
  );
  const pages = (data.data ?? []).map((p) => ({ id: p.id, name: p.name, access_token: p.access_token }));
  if (!pages.length) {
    throw new Error(
      "This token cannot see any pages. Add the pages_show_list, pages_read_engagement and pages_manage_posts permissions."
    );
  }
  const next = loadSecrets(config);
  next.facebook.pages = pages;
  const chosen = pages.find((p) => p.id === next.facebook.pageId) ?? null;
  if (chosen) next.facebook.pageName = chosen.name;
  saveSecrets(next, config);
  return pages.map((p) => ({ id: p.id, name: p.name }));
}

export function selectFacebookPage(pageId, config = publishConfig()) {
  const s = loadSecrets(config);
  const page = s.facebook.pages.find((p) => p.id === String(pageId));
  if (!page) throw new Error("Load the pages again (--facebook-pages), then pick one.");
  s.facebook.pageId = page.id;
  s.facebook.pageName = page.name;
  saveSecrets(s, config);
  return { id: page.id, name: page.name };
}

/** Graph video upload. `publishAt` schedules it (10 min to 6 months ahead). */
export async function facebookUpload(file, { title, description, publishAt = null }, config = publishConfig()) {
  const s = loadSecrets(config);
  const page = s.facebook.pages.find((p) => p.id === s.facebook.pageId);
  if (!page) throw new Error("Pick a Facebook page first (--facebook-page <id>).");
  const bytes = readFileSync(file);
  const form = new FormData();
  form.append("source", new Blob([bytes], { type: "video/mp4" }), path.basename(file));
  form.append("title", String(title || "").slice(0, 200));
  form.append("description", String(description || "").slice(0, 5000));
  if (publishAt) {
    form.append("published", "false");
    form.append("scheduled_publish_time", String(Math.floor(new Date(publishAt).getTime() / 1000)));
  }
  form.append("access_token", page.access_token);
  const r = await fetch(`${GRAPH_VIDEO}/${page.id}/videos`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(30 * 60_000),
  });
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!r.ok || data.error) throw new Error(data?.error?.message || `Facebook upload failed (${r.status})`);
  return {
    id: data.id,
    url: `https://www.facebook.com/${data.id}`,
    ...(publishAt ? { scheduledFor: new Date(publishAt).toISOString() } : {}),
  };
}
