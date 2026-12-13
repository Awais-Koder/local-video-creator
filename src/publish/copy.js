/**
 * Publish copy for a finished film: title, description, tags.
 *
 * Source order: script.publish (written by the AI) -> meta.title -> folder name.
 * Hashtags are appended as YouTube tags and as a short line on Facebook, which
 * is what both platforms read best.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadChannel } from "../ai/channels.js";

const cleanTag = (t) => String(t || "").replace(/^#/, "").trim().toLowerCase();

export function buildCopy({ script, outDir, config = {} }) {
  const publish = script?.publish || {};
  const channelId = script?.meta?.channel;
  let channel = null;
  try {
    if (channelId) channel = loadChannel(channelId);
  } catch {
    channel = null;
  }

  const storyTitle = script?.meta?.title || path.basename(outDir || "video");
  const title = String(publish.title || storyTitle).slice(0, 90);

  const baseDesc = String(
    publish.description ||
      [
        storyTitle,
        channel?.about || "",
        channel?.cta || "Follow for more.",
      ]
        .filter(Boolean)
        .join("\n\n")
  ).slice(0, 4500);

  const tags = [...(publish.hashtags || []), ...(channel?.hashtags || []), ...(config.defaultTags || [])]
    .map(cleanTag)
    .filter(Boolean);

  const uniqueTags = [...new Set(tags)];
  const tagLine = uniqueTags.slice(0, 8).map((t) => `#${t.replace(/\s+/g, "")}`).join(" ");
  const description = tagLine ? `${baseDesc}\n\n${tagLine}`.slice(0, 5000) : baseDesc;

  return {
    title,
    description,
    tags: uniqueTags.slice(0, 15),
    hashtags: uniqueTags.slice(0, 8),
    channel: channelId || null,
    community: channel?.name || null,
  };
}

/** `/out/<slug>/publish.json` written by the queue; falls back to the script copy. */
export function readPublish(outDir) {
  const file = path.join(outDir, "publish.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
