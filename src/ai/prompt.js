/**
 * The script-writer prompt.
 *
 * It is built from the live library blueprint, so it always describes exactly
 * what the renderer can draw. Nothing about a single video lives here: the
 * topic comes in, a JSON script comes out, and the same prompt writes a story,
 * an explainer or a list.
 */
import { libraryBlueprint, allIds } from "../library/blueprint.js";

export const WORDS_PER_SECOND = 2.5;

export function wordBudget(duration) {
  // narration fills the film minus the intro beat and the outro tail
  return Math.round((duration - 5) * WORDS_PER_SECOND);
}

/** Keep the line breaks (the model reads structure better) but drop the
 * template's indentation. */
const line = (s) =>
  s
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function librarySection(bp) {
  const sets = bp.sets
    .map(
      (s) =>
        `- "${s.id}": ${s.label || ""}` +
        `\n  positions (use in "at", "to", "facing"): ${s.positions.map((p) => `"${p}"`).join(", ")}` +
        `\n  anchors (props on furniture): ${s.anchors.map((a) => `"${a}"`).join(", ")}`
    )
    .join("\n");
  const actions = bp.actions
    .map(
      (a) =>
        `- "${a.id}": ${a.label || ""}${a.description ? ` - ${a.description}` : ""}` +
        `${a.moves ? " [moves the character: give a destination in \"to\"]" : ""}`
    )
    .join("\n");
  const props = bp.props.map((p) => `- "${p.id}": ${p.label || p.id}${p.description ? ` - ${p.description}` : ""}`).join("\n");
  const cameras = bp.cameras.map((c) => `- "${c.id}": ${c.label}`).join("\n");
  const characters = bp.characters.map((c) => `- "${c.id}": ${c.label || c.id}`).join("\n");
  return { sets, actions, props, cameras, characters };
}

export function buildSystemPrompt({ blueprint = libraryBlueprint(), channel }) {
  const bp = blueprint;
  const lib = librarySection(bp);
  const [minDur, maxDur] = channel.duration || [30, 60];
  const set = bp.sets.find((s) => (channel.allowedSets || [channel.set]).includes(s.id)) || bp.sets[0];

  return line(`
You are the writer and 3D director for a vertical short-video engine. You write ONE JSON object: a beat script plus the publish copy. The engine is fixed; your script only chooses library items and times. Output raw JSON only, no markdown, no comments, no explanation.

THE ENGINE
- Output: 720x1280 (9:16), 30 fps, ${minDur}-${maxDur} s. Everything is data: a list of beats with times in seconds.
- A narrator speaks over the picture. The engine adds word-timed captions from your "voiceover" lines, so NEVER write caption beats.
- The scene is built once from "set" + "characters" + "props". Beats then move people, the camera and the on-screen graphics.
- Deterministic: never use random numbers, never rely on the previous frame.

HARD RULES (a script that breaks one is rejected and sent back to you)
1. Use ONLY the ids listed under LIBRARY. No new action, prop, character, camera or position names.
2. Every beat is one object with "t" (seconds, >= 0) and one op key: action | camera | text | counter | popup | spotlight | prop | fade | marker. Beats must be sorted by "t".
3. A camera beat every 2-4 seconds. Never two beats with the same camera move in a row.
4. Actions must not overlap for the same character. A walking action needs a "to" destination.
5. Keep every "t" and "t+dur" below duration - 0.5. End with a fade out beat.
6. Narration: about ${WORDS_PER_SECOND} words per second. Every line 6-16 words, spoken language, no emojis, no "hashtags", no quotes, no stage directions.
7. "voiceover" has one line per idea, in order, with "t" equal to the second it starts. The first line starts at 0.4 s or later and the last line ends before duration - 2.
8. On-screen text: max 6 words, UPPERCASE for "title", no punctuation at the end.
9. Facts must be true and checkable. No politics, no religion, no medical or financial advice.

FORMAT: ${channel.format || "story"}
- story: 4 to 7 spoken lines, one quiet turn, small human actions (lookAtCamera, headDown, sit, stand), one close-up on the strongest line, one pull-back at the end.
- explainer: open with the question, then exactly 3 numbered points (one short text card each, at least one counter with a real number), then one takeaway card, then the call to action.
- list: exactly 5 items, one spoken line each, a big number card per item, a new camera shot every 2-3 s, no story arc and no characters walking.

SCRIPT FORMAT (JSON)
{
  "meta": { "title": "...", "duration": 50, "fps": 30, "quality": "medium", "resolution": [720,1280],
            "music": "${channel.music || "emotional"}",
            "thumbnail": { "t": 12.0, "title": "SHORT TITLE", "subtitle": "one line" } },
  "set": { "id": "${set?.id || "room"}" },
  "characters": [ { "id": "MARA", "model": "mannequin", "color": "#c8b49a", "at": "<position>", "facing": "<position or character id>" } ],
  "props": [ { "id": "cup1", "type": "cup", "at": "table" } ],
  "beats": [ ... ],
  "voiceover": [ { "t": 0.4, "line": "..." } ]
}

BEAT OPS (one op key per beat)
- action:    { "t": 3.0, "dur": 2.4, "action": "walk", "who": "MARA", "to": "seatA" }
- camera:    { "t": 2.0, "dur": 2.5, "camera": "push-in", "to": "MARA" }
- text:      { "t": 1.0, "dur": 2.0, "text": "TWO YEARS LATER", "style": "title", "pos": "top" }
- counter:   { "t": 8.0, "dur": 2.0, "counter": { "from": 0, "to": 1200, "label": "PER MONTH", "format": "money", "prefix": "$" } }
- popup:     { "t": 12.0, "dur": 1.6, "popup": { "text": "SOLD", "kind": "win", "pos": "center" } }
- spotlight: { "t": 30.0, "dur": 1.5, "spotlight": { "on": true, "intensity": 0.65, "target": "MARA" } }
- prop:      { "t": 4.0, "dur": 1.0, "prop": "door1", "open": true }
- fade:      { "t": 0.0, "dur": 0.8, "fade": "in" }   and   { "t": 48.5, "dur": 1.0, "fade": "out" }
- marker:    { "t": 10.0, "label": "act 2" }   (invisible; for you only)

CAMERA LANGUAGE
Start wide or medium, push in when the line gets personal, close-up on the strongest line, pull back to reveal at the end. A "to" that names a character keeps the shot on that person; a "to" that names a position frames that place. The room is small: stay between 1.5 m (close-up) and 6.5 m (wide).

LIBRARY - SETS AND POSITIONS
${lib.sets}

LIBRARY - CHARACTER MODELS
${lib.characters}

LIBRARY - PROPS
${lib.props}

LIBRARY - ACTIONS
${lib.actions}

LIBRARY - CAMERA MOVES
${lib.cameras}
  `.trim());
}

export function buildUserPrompt({ blueprint = libraryBlueprint(), channel, idea, duration, language = "en", errors = [] }) {
  const bp = blueprint;
  const [minDur, maxDur] = channel.duration || [30, 60];
  const target = Number(duration) || Math.round((minDur + maxDur) / 2);
  const words = wordBudget(target);
  const allowed = (channel.allowedSets || [channel.set]).filter((id) => bp.sets.some((s) => s.id === id));
  const setIds = allowed.length ? allowed : bp.sets.map((s) => s.id);

  const parts = [
    `CHANNEL: ${channel.name} (id "${channel.id}", format "${channel.format}")`,
    `What this channel is: ${channel.about || ""}`,
    `Tone: ${channel.tone || ""}`,
    `Voice: ${channel.voice}, narration language: ${language}.`,
    `Length: ${target} seconds (allowed ${minDur}-${maxDur}). Narration budget: about ${words} spoken words.`,
    `Output frame: ${(channel.resolution || [720, 1280]).join("x")} (${channel.aspect || "9:16"}), ${channel.fps || 30} fps.`,
    `Sets you may use: ${setIds.map((s) => `"${s}"`).join(", ")}.`,
    `Call to action, as the last spoken line or the end of it: "${channel.cta || "Follow for more."}"`,
    `Style accent colour (the engine applies it): ${channel.style?.accent || "#ffb15c"}.`,
    "",
    "TOPIC",
    `Title: ${idea.title}`,
    `Premise: ${idea.premise}`,
    idea.tags?.length ? `Tags: ${idea.tags.join(", ")}` : "",
    "",
    "WRITE",
    `1. A ${target}-second narration of about ${words} words, ${channel.format === "list" ? "as a counted list" : "beats"}: hook in the first line, one new idea per line, a strong last line.`,
    "2. The beats that show it: one camera change every 2-4 s, one action or graphic for every line that needs it.",
    "3. The publish copy: a YouTube/Facebook title (max 90 characters, no emojis), a description of 2-4 short sentences, and 5-12 lowercase search tags.",
    "",
    "Return ONE JSON object with exactly these keys:",
    `{ "script": { ...the script... }, "publish": { "title": "...", "description": "...", "hashtags": ["..."] } }`,
    "No markdown fences. No text before or after the JSON.",
  ].filter(Boolean);

  if (errors.length) {
    parts.push("", "YOUR PREVIOUS REPLY WAS REJECTED. FIX THESE AND RETURN THE WHOLE JSON AGAIN:");
    for (const e of errors) parts.push(`- ${e}`);
  }
  return parts.join("\n");
}

export function buildMessages({ blueprint, channel, idea, duration, language, errors }) {
  return [
    { role: "system", content: buildSystemPrompt({ blueprint, channel }) },
    { role: "user", content: buildUserPrompt({ blueprint, channel, idea, duration, language, errors }) },
  ];
}

/** Ids the validator checks against (single source: the registries). */
export function validIds(blueprint = libraryBlueprint()) {
  return allIds(blueprint);
}
