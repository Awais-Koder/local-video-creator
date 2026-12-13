/**
 * Beat resolution + GSAP timeline construction.
 *
 * Two responsibilities:
 *  1. resolveBeats(): turn the JSON beats into concrete, pure data - who moves
 *     where, the path they walk, when they are visible, which frame the camera
 *     needs, door state, spotlight target. Unknown names are warned and skipped.
 *  2. buildTimeline(): build ONE paused GSAP timeline. The engine only ever
 *     calls tl.time(t), so every frame is reproducible in any order.
 *
 * Rule for seekable tweens: always fromTo with explicit values,
 * immediateRender:false and overwrite:false.
 */
import { gsap } from "gsap";
import { CAMERA_MOVES, DEFAULT_POSE } from "../library/cameras/moves.js";
import { actions as actionRegistry } from "../library/actions/index.js";
import { clamp, easeInOutCubic } from "./util/easing.js";

const EPS = 0.06;
const isNear = (a, b) => Math.abs(a.x - b.x) < EPS && Math.abs(a.z - b.z) < EPS;

/** Cheap segment/rect test (sampled, deterministic, good enough for routing). */
function segmentHitsRect(a, b, rect) {
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (x > rect.minX && x < rect.maxX && z > rect.minZ && z < rect.maxZ) return true;
  }
  return false;
}

const dedupe = (pts) => {
  const out = [];
  for (const p of pts) if (!out.length || !isNear(out[out.length - 1], p)) out.push(p);
  return out;
};

/**
 * Route around simple box obstacles (the table). Straight line when clear,
 * otherwise around the nearer table end. No navmesh, no external library.
 */
export function route(from, to, obstacles = []) {
  const a = { x: from.x, z: from.z };
  const b = { x: to.x, z: to.z };
  const blocker = obstacles.find((o) => segmentHitsRect(a, b, o));
  if (!blocker) return dedupe([a, b]);

  const pad = 0.45;
  const left = blocker.minX - pad;
  const right = blocker.maxX + pad;
  const costLeft = Math.abs(a.x - left) + Math.abs(b.x - left);
  const costRight = Math.abs(a.x - right) + Math.abs(b.x - right);
  const edge = costLeft <= costRight ? left : right;

  return dedupe([a, { x: edge, z: a.z }, { x: edge, z: b.z }, b]);
}

export function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  }
  return total;
}

/** Constant-speed sample of a polyline. u in 0..1. */
export function samplePath(path, u) {
  if (!path.total) path.total = pathLength(path);
  const total = path.total || 1;
  let d = clamp(u) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= seg || i === path.length - 1) {
      const k = seg < 1e-6 ? 0 : clamp(d / seg);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      return {
        x: a.x + dx * k,
        z: a.z + dz * k,
        dirX: dx / len,
        dirZ: dz / len,
      };
    }
    d -= seg;
  }
  const p = path[path.length - 1];
  return { x: p.x, z: p.z, dirX: 0, dirZ: 1 };
}

const angleLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

const toPoint = (pose) => ({ x: pose.tx, z: pose.tz });

/**
 * Resolve every beat into data the renderer can evaluate at any time.
 * @returns a plain object with arrays - no THREE objects, easy to debug.
 */
export function resolveBeats({ script, set, actors, warn }) {
  const knownActions = new Set(actionRegistry.ids());
  const actorById = new Map(actors.map((a) => [a.id, a]));
  const actorPos = new Map(actors.map((a) => [a.id, { x: a.pos.x, z: a.pos.z, rot: a.rot }]));

  const actionBeats = new Map(actors.map((a) => [a.id, []]));
  const charEvents = new Map(actors.map((a) => [a.id, [{ t: 0, visible: true }]]));
  const propEvents = [];
  const doorEvents = [];
  const cameraBeats = [];
  const spotBeats = [];
  const skyBeats = [];

  const positions = set.positions || {};
  const anchors = set.anchors || {};

  const lookup = (name) => {
    if (!name) return null;
    const p = positions[name];
    // 1.45 m = chest height of the 1.9 m mannequin. The camera aims at the
    // person, not at their belt, which is what a close-up needs.
    if (p) return { x: p.pos[0], y: 1.45, z: p.pos[2], rot: p.rot ?? 0 };
    const a = anchors[name];
    if (a) return { x: a[0], y: a[1], z: a[2], rot: 0 };
    const actor = actorById.get(name);
    if (actor) return { x: actor.pos.x, y: 1.45, z: actor.pos.z, rot: actor.rot };
    return null;
  };

  const whoList = (beat) => {
    if (Array.isArray(beat.who)) return beat.who;
    if (typeof beat.who === "string") return [beat.who];
    return [];
  };

  const warnOnce = new Set();
  const warnUnique = (msg) => {
    if (warnOnce.has(msg)) return;
    warnOnce.add(msg);
    warn(msg);
  };

  for (const beat of script.beats) {
    switch (beat.kind || guessKind(beat)) {
      // -------------------------------------------------------- actions
      case "action": {
        const mod = actionRegistry.get(beat.action)?.factory();
        if (!mod) {
          warn(`t=${beat.t}s: unknown action "${beat.action}" - skipped`);
          break;
        }
        const who = whoList(beat);
        if (!who.length) {
          warn(`t=${beat.t}s: action "${beat.action}" has no "who" - skipped`);
          break;
        }
        // characters queue at slightly different spots so a group leaving
        // does not turn into one blob at the door
        const actorIndex = actors.findIndex((a) => a.id === who[0]);

        for (const [who_i, id] of who.entries()) {
          const actor = actorById.get(id);
          if (!actor) {
            warn(`t=${beat.t}s: action "${beat.action}" targets unknown character "${id}" - skipped`);
            continue;
          }
          const from = actorPos.get(id);
          let path = null;
          let dest = beat.to || beat.at || null;
          const moveFraction = mod.meta?.moveFraction ?? (mod.meta?.moves ? 1 : 0);

          if (mod.meta?.moves) {
            let points = [];
            const idx = actorIndex >= 0 ? actorIndex + who_i : who_i;
            const laneX = ((idx % 5) - 2) * 0.22;
            // depth lanes: a crowd at a door overlaps in z, not in a flat row
            const laneZ = [0, -0.5, -0.24, -0.72, -0.38][idx % 5];
            if (mod.id === "leaveThroughDoor") {
              const baseInside = lookup("doorInside") || lookup("doorway") || { x: -1.9, z: -3.1, rot: Math.PI };
              const baseDoor = lookup("doorway") || baseInside;
              const baseExit = lookup("exit") || { x: baseDoor.x, z: baseDoor.z - 1.6, rot: Math.PI };
              const doorInside = { x: baseInside.x + laneX * 0.6, z: baseInside.z + laneZ };
              const doorway = { x: baseDoor.x + laneX * 0.5, z: baseDoor.z + laneZ };
              const exit = { x: baseExit.x + laneX, z: baseExit.z - 0.4 * (idx % 2) };
              points = [
                ...route(from, doorInside, set.obstacles),
                { x: doorway.x, z: doorway.z },
                { x: exit.x, z: exit.z },
              ];
              dest = "exit";
            } else if (mod.id === "enterDoor") {
              const baseExit = lookup("exit") || { x: -1.9, z: -4.7, rot: Math.PI };
              const baseDoor = lookup("doorway") || { x: -1.9, z: -3.1, rot: Math.PI };
              const target = lookup(dest) || lookup("doorInside");
              const exit = { x: baseExit.x + laneX, z: baseExit.z };
              const doorway = { x: baseDoor.x + laneX * 0.5, z: baseDoor.z + laneZ };
              points = [
                { x: exit.x, z: exit.z },
                { x: doorway.x, z: doorway.z },
                ...(target
                  ? route(doorway, { x: target.x + laneX * 0.6, z: target.z + laneZ }, set.obstacles).slice(1)
                  : []),
              ];
              dest = dest || "doorInside";
            } else {
              const target = lookup(dest || "center");
              if (!target) {
                warn(`t=${beat.t}s: action "${mod.id}" targets unknown position/actor "${dest}" - skipped`);
                continue;
              }
              points = route(from, target, set.obstacles);
              dest = dest || "center";
            }
            if (points.length < 2) points = [{ x: from.x, z: from.z }, { x: from.x, z: from.z }];
            path = points;
            path.total = pathLength(path);
          }

          const destPos = dest ? lookup(dest) : null;
          // keep the final path point (it carries the door lane offset) rather
          // than the raw position, so a group does not stack on one spot
          const lastPoint = path ? path[path.length - 1] : null;
          // enterDoor always ends facing INTO the room (+Z) - they walk in to
          // confront YOU, they do not turn their backs at the threshold
          const endRot = mod.id === "enterDoor" ? 0 : (destPos?.rot ?? from.rot);
          const posAfter = lastPoint
            ? { x: lastPoint.x, z: lastPoint.z, rot: endRot }
            : destPos
              ? { x: destPos.x, z: destPos.z, rot: destPos.rot ?? 0 }
              : { ...from };

          const resolved = {
            kind: "action",
            id: mod.id,
            action: mod,
            actorId: id,
            t: beat.t,
            dur: Math.max(0.05, beat.dur),
            end: beat.t + beat.dur,
            beat,
            path,
            moveFraction,
            cycles: path ? Math.max(1, (path.total || 1) / 1.3) : 1,
            posAfter,
            posBefore: { x: from.x, z: from.z, rot: from.rot },
            rotAfter: destPos?.rot ?? from.rot,
          };

          actionBeats.get(id).push(resolved);
          actorPos.set(id, posAfter);

          if (mod.id === "enterDoor") {
            charEvents.get(id).push({ t: Math.max(0, beat.t - 0.05), visible: true });
          }
          if (mod.id === "leaveThroughDoor") {
            charEvents.get(id).push({ t: beat.t + beat.dur * 0.97, visible: false });
          }
        }
        break;
      }

      // --------------------------------------------------------- camera
      // ------------------------------------------------------ sky / time
      case "sky": {
        const to = typeof beat.sky === "string" ? beat.sky : "dawn";
        skyBeats.push({ t: beat.t, dur: Math.max(0.4, beat.dur || 3), to });
        break;
      }

      case "camera": {
        // A camera beat may be "push-in" or { "move": "push-in", "to": "table" }
        const moveId = typeof beat.camera === "string" ? beat.camera : beat.camera?.move || beat.camera?.id;
        if (!CAMERA_MOVES[moveId]) warn(`t=${beat.t}s: unknown camera move "${moveId}" - using static`);
        cameraBeats.push({
          t: beat.t,
          dur: Math.max(0.2, beat.dur),
          move: CAMERA_MOVES[moveId] ? moveId : "static",
          to: beat.to || beat.target || null,
          // optional framing override: a room needs 2-6 m, an open street 8-30 m
          dist: Number.isFinite(Number(beat.dist)) ? Number(beat.dist) : null,
          ease: typeof beat.ease === "string" ? beat.ease : "power2.inOut",
        });
        break;
      }

      // ------------------------------------------------------ spotlight
      case "spotlight": {
        const s = typeof beat.spotlight === "object" ? beat.spotlight : { on: !!beat.spotlight };
        const targetName = s.target || beat.to || null;
        const point = lookup(targetName);
        spotBeats.push({
          t: beat.t,
          dur: Math.max(0.2, beat.dur),
          on: s.on !== false,
          intensity: Number.isFinite(s.intensity) ? s.intensity : 2.2,
          point: point ? [point.x, 1.1, point.z] : null,
        });
        break;
      }

      // ------------------------------------------------------ door / prop
      case "prop": {
        const id = typeof beat.prop === "string" ? beat.prop : beat.prop?.id;
        const open = beat.open ?? beat.prop?.open;
        if (set.doors?.[id]) {
          doorEvents.push({
            t: beat.t,
            dur: Math.max(0.1, beat.dur),
            to: open === false ? 0 : 1,
            from: open === false ? 1 : 0,
          });
        } else {
          propEvents.push({
            t: beat.t,
            dur: beat.dur,
            id,
            show: beat.show,
            scale: beat.scale,
          });
        }
        break;
      }

      case "visibility": {
        const who = whoList(beat).length
          ? whoList(beat)
          : Array.isArray(beat.show)
            ? beat.show
            : Array.isArray(beat.hide)
              ? beat.hide
              : [];
        const visible = beat.hide !== undefined ? false : beat.show !== false;
        if (!who.length) warn(`t=${beat.t}s: visibility beat has no "who"`);
        for (const id of who) {
          if (!charEvents.has(id)) {
            warn(`t=${beat.t}s: visibility beat targets unknown character "${id}"`);
            continue;
          }
          charEvents.get(id).push({ t: beat.t, visible });
        }
        break;
      }

      case "counter":
      case "text":
      case "popup":
      case "fade":
      case "caption":
      case "marker":
        // handled by buildTimeline (overlay)
        break;

      default:
        warn(`t=${beat.t}s: unsupported beat - skipped`);
    }
  }

  for (const list of actionBeats.values()) list.sort((a, b) => a.t - b.t);
  for (const list of charEvents.values()) list.sort((a, b) => a.t - b.t);

  // -------------------------------------------------- camera keyframes
  // A new target more than 1.5 m away is a CUT to a wide shot of that target,
  // then the move plays. This is how film language works and it stops the
  // camera from flying through walls between unrelated subjects.
  const keyframes = [];
  let pose = { ...DEFAULT_POSE };
  for (const b of cameraBeats.sort((x, y) => x.t - y.t)) {
    const move = CAMERA_MOVES[b.move];
    let target = null;
    if (b.to) {
      const p = lookup(b.to);
      if (p) target = [p.x, p.y ?? 1.12, p.z];
      else warn(`t=${b.t}s: camera target "${b.to}" not found - keeping current target`);
    }

    let start = { ...pose };
    let cut = false;
    if (target) {
      const jump = Math.hypot(target[0] - pose.tx, target[2] - pose.tz);
      if (jump > 1.5) {
        start = { ...DEFAULT_POSE, tx: target[0], ty: target[1], tz: target[2], dist: b.dist ?? DEFAULT_POSE.dist };
        cut = true;
      }
    }

    let end = move.solve(start, target);
    if (b.dist) end = { ...end, dist: b.dist };
    end = {
      ...end,
      dist: clamp(end.dist, 1.1, 40),
      fov: clamp(end.fov, 20, 60),
      el: clamp(end.el, -0.1, 0.85),
    };
    keyframes.push({ t: b.t, dur: b.dur, start, end, ease: b.ease, cut });
    pose = end;
  }

  return {
    actionBeats,
    charEvents,
    propEvents,
    doorEvents,
    cameraKeyframes: keyframes,
    spotBeats: spotBeats.sort((a, b) => a.t - b.t),
    skyBeats: skyBeats.sort((a, b) => a.t - b.t),
    finalCamera: pose,
    lookup,
  };
}

function guessKind(beat) {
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

/**
 * Build the single paused GSAP timeline: camera, spotlight and every overlay
 * element. All tweens are explicit fromTo, so seeking backwards is exact.
 */
export function buildTimeline({ script, resolved, overlay, lights }) {
  gsap.ticker.lagSmoothing(0);
  const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false, overwrite: false } });
  const cameraState = { ...DEFAULT_POSE };

  // ------------------------------------------------------------- camera
  for (const k of resolved.cameraKeyframes) {
    // a cut lands instantly on the new subject, then the move plays from there
    if (k.cut) tl.set(cameraState, { ...k.start }, k.t);
    tl.fromTo(cameraState, { ...k.start }, { ...k.end, duration: k.dur, ease: k.ease }, k.t);
  }

  // ------------------------------------------------------ spotlight
  let spotAimed = false;
  for (const s of resolved.spotBeats) {
    if (s.point && !spotAimed) {
      lights.aimSpot(s.point);
      spotAimed = true;
    }
    tl.fromTo(
      lights.spotState,
      { intensity: 0, beam: 0 },
      {
        intensity: s.on ? s.intensity : 0,
        beam: s.on ? 1 : 0,
        duration: s.dur,
        ease: "power2.inOut",
      },
      s.t
    );
  }

  // ------------------------------------------------------- fades
  let hasFadeIn = false;
  for (const beat of script.beats) {
    if (beat.fade === "in") hasFadeIn = true;
  }
  if (hasFadeIn) {
    for (const beat of script.beats) {
      if (beat.fade !== "in") continue;
      tl.fromTo(
        overlay.fadeEl,
        { opacity: 1 },
        { opacity: 0, duration: Math.max(0.2, beat.dur), ease: "power1.inOut" },
        beat.t
      );
    }
  } else {
    tl.fromTo(overlay.fadeEl, { opacity: 1 }, { opacity: 0, duration: 0.6, ease: "power1.inOut" }, 0);
  }
  for (const beat of script.beats) {
    if (beat.fade !== "out") continue;
    tl.fromTo(
      overlay.fadeEl,
      { opacity: 0 },
      { opacity: 1, duration: Math.max(0.2, beat.dur), ease: "power1.inOut" },
      beat.t
    );
  }

  // ------------------------------------------------------ text overlays
  for (const beat of script.beats) {
    if (beat.kind !== "text" && !beat.text) continue;
    const text = typeof beat.text === "string" ? beat.text : beat.text?.value;
    if (!text) continue;
    const { inner } = overlay.addText({
      text,
      style: beat.style || "title",
      pos: beat.pos || "center",
    });
    const dur = Math.max(0.4, beat.dur || 3);
    const inDur = Math.min(0.6, dur * 0.25);
    const outDur = Math.min(0.5, dur * 0.2);
    // beat.hold = extra seconds on screen; hold:true = stay forever
    const keepFor = Number.isFinite(beat.hold) ? Math.max(dur, beat.hold) : dur;
    tl.fromTo(
      inner,
      { opacity: 0, y: 26, scale: 0.985 },
      { opacity: 1, y: 0, scale: 1, duration: inDur, ease: "power3.out" },
      beat.t
    );
    if (beat.hold !== true) {
      tl.to(inner, { opacity: 0, y: -16, duration: outDur, ease: "power2.in" }, beat.t + keepFor - outDur);
    }
  }

  // -------------------------------------------------------- counters
  for (const beat of script.beats) {
    if (!beat.counter) continue;
    const c = typeof beat.counter === "object" ? beat.counter : {};
    const from = Number.isFinite(Number(c.from)) ? Number(c.from) : 0;
    const to = Number.isFinite(Number(c.to)) ? Number(c.to) : from;
    const { inner, valueEl, spec } = overlay.addCounter({
      label: c.label || "",
      value: from,
      pos: c.pos || "top",
      format: c.format || "money",
      prefix: c.prefix,
      suffix: c.suffix,
      decimals: c.decimals,
      size: c.size,
    });
    tl.fromTo(
      inner,
      { opacity: 0, y: -14 },
      { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" },
      beat.t
    );
    const state = { v: from };
    tl.fromTo(
      state,
      { v: from },
      {
        v: to,
        duration: Math.max(0.2, beat.dur),
        ease: beat.ease || "power1.inOut",
        onUpdate: () => {
          valueEl.textContent = formatCounterValue(state.v, spec);
        },
      },
      beat.t
    );
    if (beat.hold !== true) {
      const keepFor = Number.isFinite(beat.hold) ? Math.max(0.4, beat.hold) : Math.max(0.4, beat.dur);
      tl.to(inner, { opacity: 0, y: -10, duration: 0.4, ease: "power2.in" }, beat.t + keepFor + 0.15);
    }
  }

  // ---------------------------------------------------------- popups
  for (const beat of script.beats) {
    if (!beat.popup) continue;
    const cfg = typeof beat.popup === "object" ? beat.popup : {};
    const text = typeof beat.popup === "string" ? beat.popup : cfg.text;
    if (!text) continue;
    const { inner } = overlay.addPopup({
      text,
      kind: cfg.kind || beat.kindHint || (String(text).toUpperCase().includes("REJECT") ? "fail" : "info"),
      pos: cfg.pos || beat.pos || "center",
    });
    const dur = Math.max(0.5, beat.dur || 2.5);
    tl.fromTo(
      inner,
      { opacity: 0, scale: 0.82, y: 12 },
      { opacity: 1, scale: 1, y: 0, duration: 0.32, ease: "back.out(2.2)" },
      beat.t
    );
    tl.to(
      inner,
      { opacity: 0, scale: 1.04, y: -10, duration: 0.3, ease: "power2.in" },
      beat.t + dur - 0.3
    );
  }

  // -------------------------------------------------------- captions
  for (const beat of script.beats) {
    if (!beat.caption) continue;
    const text = typeof beat.caption === "string" ? beat.caption : beat.caption.text;
    if (!text) continue;
    const { inner } = overlay.addCaption({ text });
    const dur = Math.max(0.6, beat.dur || 2.5);
    tl.fromTo(inner, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.3 }, beat.t);
    tl.to(inner, { opacity: 0, y: 8, duration: 0.25 }, beat.t + dur - 0.25);
  }

  // ------------------------------------------- word-timed captions (audio)
  // script.captions is written by the voice step: one short line per spoken
  // phrase, already timed to the real audio.
  for (const cap of script.captions || []) {
    if (!cap?.text) continue;
    const { inner } = overlay.addCaption({ text: cap.text });
    const dur = Math.max(0.5, cap.dur || 2);
    const inDur = Math.min(0.18, dur * 0.2);
    const outDur = Math.min(0.18, dur * 0.2);
    tl.fromTo(inner, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: inDur, ease: "power2.out" }, cap.t);
    tl.to(inner, { opacity: 0, y: 6, duration: outDur, ease: "power2.in" }, cap.t + dur - outDur);
  }

  return { tl, cameraState };
}

/** Counter formatting shared with the overlay module. */
function formatCounterValue(value, spec) {
  const format = spec.format || "money";
  const decimals = Number.isFinite(spec.decimals) ? spec.decimals : 0;
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  let text;
  if (format === "compact") {
    text =
      abs >= 1e6
        ? `${(abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`
        : abs >= 1e3
          ? `${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`
          : abs.toFixed(0);
  } else {
    text = abs.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  const prefix = spec.prefix ?? (format === "money" ? "$" : "");
  return `${n < 0 ? "-" : ""}${prefix}${text}${spec.suffix ?? ""}`;
}

export { angleLerp, toPoint, easeInOutCubic };
