/**
 * Channel presets. A channel is a *type of video*: its voice, pace, look,
 * music, story format and publish defaults. The engine is the same for all of
 * them; this file is the only thing that changes.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../util/env.js";

export const CHANNELS_DIR = path.join(ROOT, "config", "channels");

/**
 * Output aspects. Only 9:16 shapes are listed: the overlay is laid out for a
 * 720x1280 design and is scaled by width, so a different ratio would need a new
 * layout, not a new number.
 */
export const ASPECTS = {
  "9:16": [720, 1280],
  "9:16-hd": [1080, 1920],
};

export function listChannels(dir = CHANNELS_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(readFileSync(path.join(dir, f), "utf8"));
      } catch (err) {
        console.warn(`[channels] ${f} is not valid JSON (${err.message}) - skipped`);
        return null;
      }
    })
    .filter(Boolean);
}

export function loadChannel(id, dir = CHANNELS_DIR) {
  const all = listChannels(dir);
  const found = all.find((c) => c.id === id) || all.find((c) => c.id === String(id || "story"));
  if (!found) {
    const names = all.map((c) => c.id).join(", ");
    throw new Error(`unknown channel "${id}" (have: ${names})`);
  }
  const channel = {
    language: "en",
    duration: [40, 60],
    format: "story",
    aspect: "9:16",
    music: "emotional",
    style: { accent: "#ffb15c", look: "warm", caption: "box" },
    hashtags: [],
    cta: "",
    ...found,
  };
  // aspect -> resolution; an explicit resolution in the preset wins
  if (!Array.isArray(channel.resolution)) {
    channel.resolution = ASPECTS[channel.aspect] || ASPECTS["9:16"];
  }
  if (!channel.aspect || !ASPECTS[channel.aspect]) channel.aspect = "9:16";
  return channel;
}

/** Merge the channel look into a script's meta, without overwriting the script. */
export function applyChannelStyle(script, channel) {
  if (!script?.meta) return script;
  script.meta.channel = channel.id;
  script.meta.aspect = channel.aspect;
  script.meta.style = { ...(channel.style || {}), ...(script.meta.style || {}) };
  if (!script.meta.music && channel.music) script.meta.music = channel.music;
  if (!script.set?.id && channel.set) script.set = { id: channel.set };
  if (channel.resolution) script.meta.resolution = [...channel.resolution];
  return script;
}
