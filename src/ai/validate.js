/**
 * Script validation for AI output (and for hand-written scripts).
 *
 * Errors block: the writer asks the model to fix them. Warnings do not block:
 * the engine already repairs or ignores them, and refusing a mostly-good film
 * because one sentence is three words short is not useful.
 */
import { normalizeScript, beatKind } from "../engine/schema.js";
import { libraryBlueprint, allIds } from "../library/blueprint.js";

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

export function slugify(s) {
  return (
    String(s || "story")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "story"
  );
}

const countWords = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

/**
 * @returns {{ok: boolean, errors: string[], warnings: string[], script: object|null, publish: object|null}}
 */
export function validateReply(reply, { channel, duration, blueprint = libraryBlueprint() } = {}) {
  const errors = [];
  const warnings = [];

  if (!isObj(reply)) {
    return { ok: false, errors: ["the reply is not a JSON object"], warnings, script: null, publish: null };
  }
  let script = reply.script || reply;
  let publish = isObj(reply.publish) ? reply.publish : null;

  if (!isObj(script)) return { ok: false, errors: ['"script" is missing or not an object'], warnings, script: null, publish };

  // ---------------------------------------------------------------- meta
  if (!isObj(script.meta)) errors.push('"meta" is missing');
  if (!Array.isArray(script.beats) || !script.beats.length) errors.push('"beats" is missing or empty');
  if (!Array.isArray(script.voiceover) || !script.voiceover.length) errors.push('"voiceover" is missing or empty');

  const { script: normalized, warnings: schemaWarnings } = normalizeScript(script, "ai-reply");
  warnings.push(...schemaWarnings);

  const dur = Number(normalized.meta.duration) || Number(duration) || 45;
  if (Number.isFinite(Number(duration)) && Math.abs(dur - Number(duration)) > 3) {
    warnings.push(`duration is ${dur}s but the channel asked for ${duration}s (allowed, the film is timed to ${dur}s)`);
  }
  if (dur < 15 || dur > 120) errors.push(`duration ${dur}s is outside 15-120 s`);

  // ------------------------------------------------------------ the ids
  const ids = allIds(blueprint);
  const setDef = blueprint.sets.find((s) => s.id === normalized.set.id);
  if (!ids.sets.has(normalized.set.id)) errors.push(`set "${normalized.set.id}" does not exist`);
  const positions = new Set(setDef?.positions || []);
  const anchors = new Set(setDef?.anchors || []);
  const charIds = new Set(normalized.characters.map((c) => c.id));

  const placeOk = (name) => positions.has(name) || anchors.has(name) || charIds.has(name);

  for (const c of normalized.characters) {
    if (!ids.characters.has(c.model)) errors.push(`character "${c.id}": unknown model "${c.model}"`);
    if (!c.at) warnings.push(`character "${c.id}" has no "at" - it stands at the origin`);
    else if (!positions.has(c.at)) warnings.push(`character "${c.id}": position "${c.at}" does not exist (engine puts it at the origin)`);
    if (c.facing && !placeOk(c.facing)) warnings.push(`character "${c.id}": facing "${c.facing}" does not exist`);
  }

  for (const p of normalized.props) {
    if (!ids.props.has(p.type)) errors.push(`prop "${p.id}": unknown type "${p.type}"`);
    if (p.at && !anchors.has(p.at) && !positions.has(p.at)) {
      warnings.push(`prop "${p.id}": anchor "${p.at}" does not exist (engine places it at the origin)`);
    }
  }

  // ------------------------------------------------------------ the beats
  let cameraTimes = [];
  for (const beat of normalized.beats) {
    const kind = beat.kind || beatKind(beat);
    if (kind === "action") {
      if (!ids.actions.has(beat.action)) errors.push(`t=${beat.t}: unknown action "${beat.action}"`);
      const who = Array.isArray(beat.who) ? beat.who : [beat.who];
      for (const id of who.filter(Boolean)) {
        if (!charIds.has(id)) errors.push(`t=${beat.t}: action "${beat.action}" targets unknown character "${id}"`);
      }
      if (!who.filter(Boolean).length) errors.push(`t=${beat.t}: action "${beat.action}" has no "who"`);
      const dest = beat.to || beat.at;
      if (dest && !placeOk(dest)) warnings.push(`t=${beat.t}: action target "${dest}" does not exist (engine skips it)`);
      const mod = blueprint.actions.find((a) => a.id === beat.action);
      if (mod?.moves && !dest) errors.push(`t=${beat.t}: action "${beat.action}" moves the character, so it needs "to"`);
    }
    if (kind === "camera") {
      const move = typeof beat.camera === "string" ? beat.camera : beat.camera?.move;
      if (!ids.cameras.has(move)) errors.push(`t=${beat.t}: unknown camera move "${move}"`);
      if (beat.to && !placeOk(beat.to)) warnings.push(`t=${beat.t}: camera target "${beat.to}" does not exist`);
      cameraTimes.push(beat.t);
    }
    if (kind === "prop" && beat.prop) {
      const id = typeof beat.prop === "string" ? beat.prop : beat.prop?.id;
      if (!normalized.props.some((p) => p.id === id) && !/door/i.test(String(id))) {
        warnings.push(`t=${beat.t}: prop beat targets "${id}" which is not in "props"`);
      }
    }
    if (beat.t > dur - 0.4) errors.push(`t=${beat.t}s is past the end of a ${dur}s film`);
    if (beat.t + (beat.dur || 0) > dur + 0.01) warnings.push(`t=${beat.t}s + dur runs past ${dur}s - it gets cut`);
  }

  cameraTimes.sort((a, b) => a - b);
  const gaps = cameraTimes.slice(1).map((t, i) => t - cameraTimes[i]);
  if (cameraTimes.length < 3) errors.push("fewer than 3 camera beats - the film must change shots");
  const longGap = gaps.find((g) => g > 5.5);
  if (longGap) warnings.push(`one shot holds for ${longGap.toFixed(1)}s - the rule is a new shot every 2-4s`);

  // -------------------------------------------------------- the narration
  const lines = normalized.voiceover.filter((v) => typeof v.line === "string" && v.line.trim());
  if (!lines.length) errors.push("voiceover has no usable lines");
  const words = lines.reduce((n, v) => n + countWords(v.line), 0);
  const budget = Math.round((dur - 5) * 2.5);
  if (words > budget * 1.35) errors.push(`narration is ${words} words, far over the ~${budget} the film has room for`);
  if (words < budget * 0.45) warnings.push(`narration is only ${words} words (about ${budget} expected) - the film will feel empty`);
  for (const v of lines) {
    if (v.t === undefined || v.t < 0) errors.push(`voiceover line "${String(v.line).slice(0, 30)}..." has no "t"`);
    if (v.t > dur - 1) errors.push(`voiceover line at ${v.t}s starts after the film ends`);
    if (!/^[a-z0-9]/i.test(String(v.line).trim())) warnings.push(`voiceover line starts with punctuation: "${v.line}"`);
  }
  const lastLine = lines.reduce((m, v) => Math.max(m, Number(v.t) || 0), 0);
  if (lastLine > dur - 1.5) warnings.push(`the last narration line starts at ${lastLine}s, very close to the end`);

  // --------------------------------------------------------- publish copy
  if (!publish) {
    warnings.push("no publish copy - the title is used as the YouTube/Facebook title");
  } else {
    if (typeof publish.title !== "string" || !publish.title.trim()) errors.push("publish.title is empty");
    else if (publish.title.length > 90) warnings.push(`publish.title is ${publish.title.length} chars (max 90)`);
    if (typeof publish.description !== "string") warnings.push("publish.description is missing");
    if (!Array.isArray(publish.hashtags)) warnings.push("publish.hashtags is not an array");
  }

  const ok = errors.length === 0;
  if (ok) {
    script = normalized;
  }
  return { ok, errors, warnings, script: ok ? normalized : null, publish: publish || null };
}

/**
 * Hard check for the queue: only things that make the film unrenderable or
 * misleading. Reads the RAW script on purpose - normalizeScript would repair an
 * unknown set to "room" and hide the mistake.
 * @returns {{errors: string[]}}
 */
export function validateLibraryRefs(raw, { blueprint = libraryBlueprint() } = {}) {
  const errors = [];
  if (!isObj(raw)) return { errors: ["the script is not a JSON object"] };
  const ids = allIds(blueprint);

  const setId = typeof raw.set === "string" ? raw.set : raw.set?.id;
  if (!setId) errors.push('no "set"');
  else if (!ids.sets.has(setId)) errors.push(`unknown set "${setId}" (have: ${[...ids.sets].join(", ")})`);

  const chars = Array.isArray(raw.characters) ? raw.characters : [];
  const charIds = new Set(chars.map((c) => c?.id).filter(Boolean));
  for (const c of chars) {
    if (!c?.id) errors.push("a character has no id");
    else if (c.model && !ids.characters.has(c.model)) errors.push(`character "${c.id}": unknown model "${c.model}"`);
  }

  for (const p of Array.isArray(raw.props) ? raw.props : []) {
    if (!p?.type) errors.push("a prop has no type");
    else if (!ids.props.has(p.type)) errors.push(`unknown prop type "${p.type}"`);
  }

  const beats = Array.isArray(raw.beats) ? raw.beats : [];
  if (!beats.length) errors.push('no "beats"');
  beats.forEach((b, i) => {
    if (!isObj(b)) return errors.push(`beats[${i}] is not an object`);
    if (typeof b.t !== "number" || !Number.isFinite(b.t)) errors.push(`beats[${i}] has no numeric "t"`);
    if (b.action && !ids.actions.has(b.action)) {
      errors.push(`t=${b.t}s: unknown action "${b.action}" (have: ${[...ids.actions].join(", ")})`);
    }
    if (b.camera) {
      const move = typeof b.camera === "string" ? b.camera : b.camera?.move;
      if (move && !ids.cameras.has(move)) errors.push(`t=${b.t}s: unknown camera move "${move}"`);
    }
    const who = Array.isArray(b.who) ? b.who : b.who ? [b.who] : [];
    for (const id of who) {
      if (!charIds.has(id)) errors.push(`t=${b.t}s: beat targets unknown character "${id}"`);
    }
  });

  return { errors };
}

/** Fill defaults the engine expects but the model may skip. */
export function finalizeScript(script, { channel, publish, idea }) {
  const out = script;
  out.meta.channel = channel.id;
  out.meta.aspect = channel.aspect || "9:16";
  out.meta.style = { ...(channel.style || {}), ...(out.meta.style || {}) };
  out.meta.music = out.meta.music || channel.music;
  out.meta.voice = out.meta.voice || channel.voice;
  if (!out.meta.voiceRate) out.meta.voiceRate = channel.voiceRate || "+0%";
  // the channel owns the output format: every film of a channel has its aspect
  if (channel.resolution) out.meta.resolution = [...channel.resolution];
  out.meta.slug = out.meta.slug || slugify(publish?.title || out.meta.title || idea?.title);
  out.meta.idea = idea?.id || null;
  out.publish = {
    title: publish?.title || out.meta.title,
    description: publish?.description || `${out.meta.title}\n\n${channel.cta || ""}`.trim(),
    hashtags: (publish?.hashtags || channel.hashtags || []).map((t) => String(t).trim()).filter(Boolean),
  };
  return out;
}
