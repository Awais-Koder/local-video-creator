/**
 * Script normalisation + validation.
 *
 * Rule: this module NEVER throws on a bad script. It repairs what it can,
 * records human-readable warnings, and returns a script the engine can render.
 * Unknown actions / props / characters are dropped later by the engine with a
 * console warning, so a broken story still produces a video.
 */

const DEFAULT_META = {
  title: "Untitled Story",
  duration: 60,
  fps: 30,
  resolution: [720, 1280],
  quality: "medium",
};

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const slugify = (s) =>
  String(s || "story")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "story";

export const BONE_KEYS = null; // documented in SCHEMA.md, poses are library-side

/** Which beat op a beat uses (first recognised key wins). */
export function beatKind(beat) {
  if (!isObj(beat)) return "invalid";
  if (beat.action) return "action";
  if (beat.camera) return "camera";
  if (beat.counter) return "counter";
  if (beat.popup) return "popup";
  if (beat.text) return "text";
  if (beat.fade) return "fade";
  if (beat.spotlight) return "spotlight";
  if (beat.prop) return "prop";
  if (beat.caption) return "caption";
  if (beat.sky) return "sky";
  if (beat.marker) return "marker";
  if (beat.show !== undefined || beat.hide !== undefined) return "visibility";
  return "unknown";
}

function normalizeColor(value, fallback, warn, what) {
  if (typeof value === "string" && /^#?[0-9a-f]{3,8}$/i.test(value.trim())) {
    return value.trim().startsWith("#") ? value.trim() : `#${value.trim()}`;
  }
  if (value !== undefined) warn(`${what}: bad color "${value}", using ${fallback}`);
  return fallback;
}

/**
 * @param {object} raw          parsed JSON from stories/*.json
 * @param {string} [sourceName] file name, for warnings
 * @returns {{script: object, warnings: string[]}}
 */
export function normalizeScript(raw, sourceName = "script") {
  const warnings = [];
  const warn = (msg) => {
    warnings.push(msg);
    console.warn(`[schema] ${msg}`);
  };

  if (!isObj(raw)) {
    warn("script is not an object - replaced with an empty 5s scene");
    raw = { meta: { title: "Empty", duration: 5 } };
  }

  // ---------------------------------------------------------------- meta
  const rawMeta = isObj(raw.meta) ? raw.meta : {};
  const meta = { ...DEFAULT_META, ...rawMeta };
  meta.title = typeof meta.title === "string" ? meta.title : DEFAULT_META.title;
  meta.slug = typeof meta.slug === "string" && meta.slug ? slugify(meta.slug) : slugify(meta.title);

  if (!isNum(meta.duration) || meta.duration <= 0) {
    warn(`meta.duration invalid (${meta.duration}) - using 60`);
    meta.duration = 60;
  }
  meta.duration = Math.min(600, Math.max(1, meta.duration));

  if (!isNum(meta.fps) || meta.fps < 1) {
    warn(`meta.fps invalid (${meta.fps}) - using 30`);
    meta.fps = 30;
  }
  meta.fps = Math.min(60, Math.max(1, Math.round(meta.fps)));

  if (!Array.isArray(meta.resolution) || meta.resolution.length !== 2) {
    meta.resolution = [...DEFAULT_META.resolution];
  }
  meta.resolution = meta.resolution.map((v, i) =>
    isNum(v) && v >= 64 ? Math.round(v) : DEFAULT_META.resolution[i]
  );
  // Dimension must be even for H.264 yuv420p.
  meta.resolution = meta.resolution.map((v) => (v % 2 ? v + 1 : v));

  if (!["low", "medium", "high"].includes(meta.quality)) meta.quality = "medium";

  const thumb = isObj(meta.thumbnail) ? meta.thumbnail : {};
  meta.thumbnail = {
    t: isNum(thumb.t) ? Math.min(meta.duration - 0.1, Math.max(0, thumb.t)) : meta.duration * 0.8,
    title: typeof thumb.title === "string" ? thumb.title : meta.title,
    subtitle: typeof thumb.subtitle === "string" ? thumb.subtitle : "",
  };

  // ----------------------------------------------------------------- set
  let set = raw.set;
  if (typeof set === "string") set = { id: set };
  if (!isObj(set) || !set.id) {
    warn(`set missing - using "room"`);
    set = { id: "room" };
  }
  set = { variant: "night", ...set };

  // ---------------------------------------------------------- characters
  const seen = new Set();
  const characters = [];
  const rawChars = Array.isArray(raw.characters) ? raw.characters : [];
  rawChars.forEach((c, i) => {
    if (!isObj(c)) return warn(`characters[${i}] is not an object - skipped`);
    let id = typeof c.id === "string" && c.id.trim() ? c.id.trim() : `CHAR${i}`;
    if (seen.has(id)) {
      const fixed = `${id}${i}`;
      warn(`character id "${id}" duplicated - renamed to "${fixed}"`);
      id = fixed;
    }
    seen.add(id);
    characters.push({
      id,
      model: typeof c.model === "string" ? c.model : "mannequin",
      color: normalizeColor(c.color, "#c8c8c8", warn, `character ${id}`),
      height: isNum(c.height) ? Math.min(1.3, Math.max(0.6, c.height)) : 1,
      at: typeof c.at === "string" ? c.at : null,
      facing: typeof c.facing === "string" ? c.facing : null,
      // torn costume: darker, rougher material with visible rips
      torn: c.torn === true,
      label: typeof c.label === "string" ? c.label : id,
    });
  });
  if (!characters.length) warn("no characters - the scene will render empty");

  // --------------------------------------------------------------- props
  const props = [];
  const rawProps = Array.isArray(raw.props) ? raw.props : [];
  rawProps.forEach((p, i) => {
    if (!isObj(p)) return warn(`props[${i}] is not an object - skipped`);
    if (typeof p.type !== "string") return warn(`props[${i}] has no type - skipped`);
    props.push({
      id: typeof p.id === "string" ? p.id : `${p.type}${i}`,
      type: p.type,
      at: typeof p.at === "string" ? p.at : null,
      offset: Array.isArray(p.offset) ? p.offset.map((v) => (isNum(v) ? v : 0)) : [0, 0, 0],
      rotation: Array.isArray(p.rotation) ? p.rotation.map((v) => (isNum(v) ? v : 0)) : [0, 0, 0],
      scale: isNum(p.scale) ? p.scale : 1,
      color: p.color ? normalizeColor(p.color, "#ffffff", warn, `prop ${p.id}`) : null,
      screen: typeof p.screen === "string" ? p.screen : null,
      t: isNum(p.t) ? Math.max(0, p.t) : 0,
      params: isObj(p.params) ? p.params : {},
      raw: p,
    });
  });

  // --------------------------------------------------------------- beats
  const beats = [];
  const rawBeats = Array.isArray(raw.beats) ? raw.beats : [];
  rawBeats.forEach((b, i) => {
    if (!isObj(b)) return warn(`beats[${i}] is not an object - skipped`);
    if (!isNum(b.t)) return warn(`beats[${i}] has no numeric "t" - skipped`);
    const beat = { ...b, t: Math.max(0, b.t) };
    beat.dur = isNum(b.dur) && b.dur > 0 ? b.dur : beatKind(b) === "action" ? 1 : 2;
    const kind = beatKind(beat);
    if (kind === "unknown") {
      warn(`beat at t=${beat.t} has no known op (keys: ${Object.keys(b).join(", ")}) - skipped`);
      return;
    }
    beats.push(beat);
  });
  beats.sort((a, b) => a.t - b.t);

  // -------------------------------------------------------- voice / music
  const voiceover = (Array.isArray(raw.voiceover) ? raw.voiceover : []).filter(
    (v) => isObj(v) && typeof v.line === "string"
  );
  let music = raw.music ?? null;
  if (music !== null && typeof music !== "string" && !isObj(music)) {
    warn("music must be a string or { file, gain } - ignored");
    music = null;
  }
  if (isObj(music)) {
    music = {
      file: typeof music.file === "string" ? music.file : null,
      gain: isNum(music.gain) ? music.gain : -18,
    };
  }

  // ------------------------------------------------- captions (from the voice)
  // Written by the audio step: word-timed lines, [{ t, dur, text }]. The
  // script may also carry them by hand.
  const captions = (Array.isArray(raw.captions) ? raw.captions : [])
    .filter((c) => isObj(c) && typeof c.text === "string" && c.text.trim())
    .map((c) => ({
      t: isNum(c.t) ? Math.max(0, c.t) : 0,
      dur: isNum(c.dur) && c.dur > 0 ? Math.min(20, c.dur) : 2,
      text: c.text.trim(),
    }))
    .sort((a, b) => a.t - b.t);

  if (beats.length === 0) warn("script has no beats - only the set and characters will render");
  const lastBeat = beats.reduce((m, b) => Math.max(m, b.t + (b.dur || 0)), 0);
  if (lastBeat > meta.duration + 0.001) {
    warn(
      `last beat ends at ${lastBeat.toFixed(1)}s but duration is ${meta.duration}s - ` +
        `it will be cut. Consider increasing meta.duration.`
    );
  }

  console.info(
    `[schema] ${sourceName}: "${meta.title}" ${meta.resolution.join("x")}@${meta.fps}, ` +
      `${beats.length} beats, ${characters.length} characters, ${warnings.length} warning(s)`
  );

  return {
    script: {
      meta,
      set,
      characters,
      props,
      beats,
      voiceover,
      captions,
      music,
      source: sourceName,
    },
    warnings,
  };
}

/** Lightweight summary for logs / meta.txt. */
export function describeScript(script) {
  return `${script.meta.title} (${script.meta.resolution.join("x")} @ ${script.meta.fps}fps, ` +
    `${script.meta.duration}s, ${script.beats.length} beats)`;
}
