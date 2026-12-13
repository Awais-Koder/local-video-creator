/**
 * StoryEngine - the whole engine, no per-video code.
 *
 *   const engine = new StoryEngine({ canvas, overlayRoot, script, quality });
 *   await engine.init();
 *   engine.renderAt(12.5);        // deterministic: any t, any order
 *
 * Pipeline inside:
 *   JSON -> normalizeScript -> set + props + characters -> resolveBeats
 *        -> GSAP timeline (camera / overlay / spotlight)
 *   renderAt(t) = seek timeline, pose characters, open doors, render composer
 */
import * as THREE from "three";
import { normalizeScript } from "./schema.js";
import { createRenderer, buildEnvironment } from "./renderer.js";
import { createPostFX } from "./postfx.js";
import { createLights } from "./lights.js";
import { createCameraRig } from "./camera.js";
import { Overlay } from "./overlay.js";
import { resolveBeats, buildTimeline, samplePath } from "./timeline.js";
import { sets } from "../library/sets/index.js";
import { props as propRegistry } from "../library/props/index.js";
import { characters as charRegistry } from "../library/characters/index.js";
import { actions as actionRegistry } from "../library/actions/index.js";
import { blendPoses } from "../library/actions/common.js";
import { clamp, easeInOutCubic } from "./util/easing.js";

const angleLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

const deg = (v) => (v * Math.PI) / 180;

/** Channel looks: a small, honest difference between video types. */
const LOOKS = {
  warm: { bg: "#0b0705", fogDensity: 0.038, exposure: 1.05 },
  cool: { bg: "#05080d", fogDensity: 0.036, exposure: 1.02 },
  neutral: { bg: "#06070b", fogDensity: 0.038, exposure: 1.0 },
  night: { bg: "#040509", fogDensity: 0.044, exposure: 0.94 },
};

/**
 * Skies for "sky" beats: change the background, the fog, the exposure and the
 * main lights over time. Scripts use them like { "t": 20, "sky": "dawn" }.
 */
const SKIES = {
  night: {
    bg: "#040509",
    fogDensity: 0.044,
    exposure: 0.94,
    key: ["#ffd2a1", 2.0],
    hemi: ["#3a4a6b", "#16110c", 0.7],
    fill: ["#9dbdff", 0.55],
    rim: ["#bcd6ff", 0.95],
  },
  neutral: {
    bg: "#06070b",
    fogDensity: 0.038,
    exposure: 1.0,
    key: ["#ffd2a1", 2.0],
    hemi: ["#3a4a6b", "#16110c", 0.75],
    fill: ["#9dbdff", 0.6],
    rim: ["#bcd6ff", 1.0],
  },
  dawn: {
    bg: "#241c2b",
    fogDensity: 0.022,
    exposure: 1.1,
    key: ["#ffb27a", 3.0],
    hemi: ["#7d86b8", "#2b2118", 1.0],
    fill: ["#c8a8ff", 1.1],
    rim: ["#ffd0b0", 1.3],
  },
  morning: {
    bg: "#93a9c4",
    fogDensity: 0.008,
    exposure: 1.18,
    key: ["#ffe3c0", 4.2],
    hemi: ["#c2dcf5", "#6a5f4c", 2.1],
    fill: ["#dbe9ff", 1.7],
    rim: ["#ffffff", 1.4],
  },
};

export class StoryEngine {
  constructor({
    script,
    canvas,
    overlayRoot,
    quality,
    qualityId = "medium",
    width,
    height,
    sourceName = "script",
    log = console,
  }) {
    this.rawScript = script;
    this.sourceName = sourceName;
    this.canvas = canvas;
    this.overlayRoot = overlayRoot;
    this.quality = quality;
    this.qualityId = qualityId;
    this.width = width;
    this.height = height;
    this.log = log;

    this.warnings = [];
    this.actors = [];
    this.props = [];
    this.declaredProps = [];
    this.time = 0;
    this.ready = false;
  }

  // ------------------------------------------------------------- build
  async init() {
    const { script, warnings } = normalizeScript(this.rawScript, this.sourceName);
    this.script = script;
    this.warnings = [...warnings];
    const warn = (msg) => {
      this.warnings.push(msg);
      console.warn(`[engine] ${msg}`);
    };

    this.width = this.width || script.meta.resolution[0];
    this.height = this.height || script.meta.resolution[1];
    this.duration = script.meta.duration;
    this.fps = script.meta.fps;

    // renderer + scene
    this.renderer = createRenderer({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      quality: this.quality,
    });

    const lookName = LOOKS[script.meta.style?.look] ? script.meta.style.look : "neutral";
    const look = LOOKS[lookName];
    this.lookName = lookName;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(look.bg);
    this.scene.fog = new THREE.FogExp2(look.bg, look.fogDensity);
    this.renderer.toneMappingExposure = look.exposure;

    await buildEnvironment(this.renderer, this.scene);

    // ------------------------------------------------------------- set
    const setPayload = {
      quality: this.qualityId,
      weather: script.set.weather,
      ...(script.set.params || {}),
    };
    let set = sets.create(script.set.id, setPayload);
    if (!set) {
      warn(`unknown set "${script.set.id}" - falling back to "room"`);
      set = sets.create("room", setPayload);
    }
    this.set = set;
    this.scene.add(set.group);

    // ----------------------------------------------------------- props
    this.buildProps(warn);

    // ------------------------------------------------------ characters
    await this.buildCharacters(warn);

    // ---------------------------------------------------------- lights
    this.lights = createLights(this.scene, { quality: this.quality });

    // ---------------------------------------------------------- camera
    this.cameraRig = createCameraRig({ width: this.width, height: this.height, obstacles: set.obstacles || [] });

    // -------------------------------------------------- resolve + time
    this.resolved = resolveBeats({
      script,
      set,
      actors: this.actors,
      warn,
    });

    // --------------------------------------------------------- overlay
    this.overlay = new Overlay(this.overlayRoot, {
      width: this.width,
      height: this.height,
      thumbnail: script.meta.thumbnail,
      style: script.meta.style,
    });

    const { tl, cameraState } = buildTimeline({
      script,
      resolved: this.resolved,
      overlay: this.overlay,
      lights: this.lights,
    });
    this.tl = tl;
    this.cameraState = cameraState;
    this.idle = actionRegistry.get("idle").factory();

    // ------------------------------------------------------------ post
    this.postfx = createPostFX(this.renderer, this.scene, this.cameraRig.camera, {
      width: this.width,
      height: this.height,
      quality: this.quality,
    });

    // prop visibility timeline (a prop can appear later, e.g. new cash)
    this.propVisibility = new Map();
    for (const p of this.props) {
      const evts = this.resolved.propEvents.filter((e) => e.id === p.id);
      const startHidden = p.desc.t > 0;
      this.propVisibility.set(p.id, { visible: !startHidden, events: evts });
    }
    for (const p of this.props) {
      if (p.desc.t > 0) {
        this.propVisibility.get(p.id).events.push({ t: p.desc.t, id: p.id, show: true });
      }
      this.propVisibility.get(p.id).events.sort((a, b) => a.t - b.t);
    }

    this.ready = true;
    this.renderAt(0);
    return this;
  }

  buildProps(warn) {
    for (const desc of this.script.props) {
      const instance = propRegistry.create(desc.type, {
        params: {
          ...(desc.params || {}),
          ...(desc.color ? { color: desc.color } : {}),
          ...(desc.screen ? { accent: desc.screen } : {}),
        },
        quality: this.qualityId,
      });
      if (!instance) {
        warn(`unknown prop type "${desc.type}" (id "${desc.id}") - skipped`);
        continue;
      }

      let base = null;
      if (desc.at && this.set.anchors?.[desc.at]) base = this.set.anchors[desc.at];
      else if (desc.at && this.set.positions?.[desc.at]) base = this.set.positions[desc.at].pos;
      else if (desc.at) warn(`prop "${desc.id}": unknown anchor/position "${desc.at}" - placed at origin`);

      const [ox, oy, oz] = desc.offset || [0, 0, 0];
      if (base) instance.object.position.set(base[0] + ox, base[1] + oy, base[2] + oz);
      else instance.object.position.set(ox, oy, oz);

      if (desc.rotation?.length) {
        instance.object.rotation.set(deg(desc.rotation[0]), deg(desc.rotation[1]), deg(desc.rotation[2]));
      }
      instance.object.scale.multiplyScalar(desc.scale || 1);
      instance.object.traverse?.((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(instance.object);
      this.props.push({ id: desc.id, type: desc.type, desc, instance, object: instance.object });
    }
  }

  async buildCharacters(warn) {
    for (const spec of this.script.characters) {
      let model = null;
      try {
        const result = charRegistry.create(spec.model, {
          color: spec.color,
          height: spec.height,
          file: spec.file,
          torn: spec.torn,
          quality: this.qualityId,
        });
        model = result && typeof result.then === "function" ? await result : result;
      } catch (err) {
        warn(`character "${spec.id}": model "${spec.model}" failed (${err.message}) - using mannequin`);
      }
      if (!model) {
        if (spec.model !== "mannequin") warn(`character "${spec.id}": unknown model "${spec.model}" - using mannequin`);
        model = charRegistry.create("mannequin", { color: spec.color, height: spec.height, torn: spec.torn, quality: this.qualityId });
      }

      // placement
      let pos = { x: 0, z: 0, rot: 0 };
      if (spec.at) {
        const p = this.set.positions?.[spec.at];
        if (p) pos = { x: p.pos[0], z: p.pos[2], rot: p.rot ?? 0 };
        else warn(`character "${spec.id}": unknown position "${spec.at}" - placed at origin`);
      }
      if (spec.facing) {
        const target = this.set.positions?.[spec.facing] || this.set.anchors?.[spec.facing];
        const tp = target?.pos ? target.pos : target;
        if (tp) pos.rot = Math.atan2(tp[0] - pos.x, tp[2] - pos.z);
      }

      model.root.position.set(pos.x, 0, pos.z);
      model.root.rotation.y = pos.rot;
      this.scene.add(model.root);

      this.actors.push({
        id: spec.id,
        spec,
        model,
        root: model.root,
        pos: { x: pos.x, z: pos.z },
        rot: pos.rot,
        visible: true,
      });
    }
  }

  // ------------------------------------------------------------- render
  /** Render the exact frame at time t (seconds). Safe to call in any order. */
  renderAt(t) {
    if (!this.ready) throw new Error("engine not ready: call init() first");
    const time = clamp(t, 0, this.duration);
    this.time = time;

    // 1. timeline: camera pose, overlay, spotlight values
    this.tl.time(time, false);

    // 2. camera
    this.cameraRig.apply(this.cameraState, time);

    // 3. characters
    for (const actor of this.actors) this.updateActor(actor, time);

    // 4. props
    for (const p of this.props) {
      const state = this.propVisibility.get(p.id);
      let visible = state.visible;
      for (const e of state.events) {
        if (e.t <= time && e.show !== undefined) visible = !!e.show;
      }
      p.object.visible = visible;
      p.instance.update?.(time);
    }

    // 5. door + set
    this.updateDoors(time);
    this.set.update?.(time);

    // 6. finale spotlight follows its GSAP-tweened state
    this.lights.applySpot();

    // 6b. sky beats: night -> dawn -> morning, blended, not cut
    this.applySky(time);

    // 7. render
    this.renderer.info.reset();
    this.postfx.render();
    return time;
  }

  /**
   * Apply "sky" beats at time t. Each beat blends from the sky before it to
   * its own sky over `dur` seconds, so night can turn to dawn while the actors
   * keep working. No beats = the look stays exactly as the script asked.
   */
  applySky(t) {
    const beats = this.resolved?.skyBeats || [];
    if (!beats.length) return;

    let fromName = this.lookName;
    let toName = this.lookName;
    let k = 1;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (b.t <= t) {
        fromName = i > 0 ? beats[i - 1].to : this.lookName;
        toName = b.to;
        k = b.dur > 0 ? clamp((t - b.t) / b.dur) : 1;
      }
    }
    if (k <= 0 && toName === fromName) return;

    const A = SKIES[fromName] || SKIES.night;
    const B = SKIES[toName] || A;
    const e = easeInOutCubic(clamp(k));
    const mix = (a, b) => a + (b - a) * e;

    if (!this._sky) {
      this._sky = {
        bg: new THREE.Color(),
        c1: new THREE.Color(),
        c2: new THREE.Color(),
        c3: new THREE.Color(),
        c4: new THREE.Color(),
      };
    }
    const s = this._sky;
    s.bg.set(A.bg).lerp(s.c1.set(B.bg), e);
    this.scene.background.copy(s.bg);
    if (this.scene.fog) {
      this.scene.fog.color.copy(s.bg);
      this.scene.fog.density = mix(A.fogDensity, B.fogDensity);
    }
    this.renderer.toneMappingExposure = mix(A.exposure, B.exposure);

    const L = this.lights;
    L.key.color.copy(s.c2.set(A.key[0]).lerp(s.c3.set(B.key[0]), e));
    L.key.intensity = mix(A.key[1], B.key[1]);
    L.hemi.color.copy(s.c2.set(A.hemi[0]).lerp(s.c3.set(B.hemi[0]), e));
    L.hemi.groundColor.copy(s.c2.set(A.hemi[1]).lerp(s.c3.set(B.hemi[1]), e));
    L.hemi.intensity = mix(A.hemi[2], B.hemi[2]);
    L.fill.color.copy(s.c2.set(A.fill[0]).lerp(s.c3.set(B.fill[0]), e));
    L.fill.intensity = mix(A.fill[1], B.fill[1]);
    L.rim.color.copy(s.c2.set(A.rim[0]).lerp(s.c3.set(B.rim[0]), e));
    L.rim.intensity = mix(A.rim[1], B.rim[1]);
  }

  updateActor(actor, t) {
    const list = this.resolved.actionBeats.get(actor.id) || [];
    let idx = -1;
    for (let i = 0; i < list.length; i++) if (list[i].t <= t + 1e-6) idx = i;

    let pose;
    let x = actor.pos.x;
    let z = actor.pos.z;
    let rot = actor.rot;

    if (idx < 0) {
      pose = this.idle.sample({ time: t }).pose;
    } else {
      const cur = list[idx];
      const p = clamp((t - cur.t) / cur.dur);
      const cameraYaw = this.cameraRig.yawFrom({ x: actor.root.position.x, z: actor.root.position.z }, actor.root.rotation.y);
      const sample = cur.action.sample({
        p,
        time: t,
        timeInBeat: t - cur.t,
        phase: p * cur.cycles,
        beat: cur.beat,
        character: actor,
        cameraYaw,
      });
      pose = sample.pose || {};

      // soft blend with the previous action so transitions do not snap
      const prev = list[idx - 1];
      if (prev && t - cur.t < 0.22) {
        const prevP = clamp((t - prev.t) / prev.dur);
        const prevSample = prev.action.sample({
          p: prevP,
          time: t,
          timeInBeat: t - prev.t,
          phase: prevP * prev.cycles,
          beat: prev.beat,
          character: actor,
          cameraYaw,
        });
        const k = easeInOutCubic((t - cur.t) / 0.22);
        pose = blendPoses([
          { pose: prevSample.pose || {}, w: 1 - k },
          { pose, w: k },
        ]);
      }

      // root motion
      if (cur.path && t < cur.end) {
        const moveFraction = cur.moveFraction || 1;
        const u = clamp((t - cur.t) / (cur.dur * moveFraction));
        const sp = samplePath(cur.path, u);
        x = sp.x;
        z = sp.z;
        if (u < 0.999 && (Math.abs(sp.dirX) + Math.abs(sp.dirZ) > 0.001)) {
          const dirRot = Math.atan2(sp.dirX, sp.dirZ);
          rot = angleLerp(cur.posBefore.rot, dirRot, clamp(u * 6));
        } else {
          rot = angleLerp(rot, cur.rotAfter, 0.5);
        }
      } else if (cur.path) {
        x = cur.posAfter.x;
        z = cur.posAfter.z;
        rot = cur.rotAfter;
      } else {
        x = cur.posAfter.x;
        z = cur.posAfter.z;
        rot = cur.rotAfter;
      }
    }

    actor.root.position.set(x, pose.rootY || 0, z);
    actor.root.rotation.y = rot;

    // visibility from scripted events
    actor.root.visible = this.visibleAt(actor.id, t);
    actor.model.setPose(pose);
    actor.model.update?.(0);
  }

  visibleAt(actorId, t) {
    const events = this.resolved.charEvents.get(actorId) || [];
    let visible = true;
    for (const e of events) if (e.t <= t) visible = e.visible;
    return visible;
  }

  updateDoors(t) {
    const doors = this.set.doors || {};
    const explicit = this.resolved.doorEvents;
    for (const [id, door] of Object.entries(doors)) {
      let ev = null;
      for (const e of explicit) if (e.t <= t) ev = e;

      let value = 0;
      if (ev) {
        const k = easeInOutCubic(clamp((t - ev.t) / ev.dur));
        value = ev.from + (ev.to - ev.from) * k;
      } else {
        const dp = door.object.position;
        for (const actor of this.actors) {
          if (!actor.root.visible) continue;
          const d = Math.hypot(actor.root.position.x - dp.x, actor.root.position.z - dp.z);
          value = Math.max(value, clamp(1 - (d - 0.8) / 1.15));
        }
      }
      door.setOpen(value);
    }
  }

  // ---------------------------------------------------------- utilities
  /** Switch to the thumbnail look and render the script's best frame. */
  thumbnail() {
    this.overlay.setThumbMode(true);
    return this.renderAt(this.script.meta.thumbnail.t);
  }

  setMode(mode = "video") {
    this.overlay.setThumbMode(mode === "thumbnail");
    this.renderAt(this.time);
  }

  info() {
    return {
      title: this.script.meta.title,
      slug: this.script.meta.slug,
      duration: this.duration,
      fps: this.fps,
      width: this.width,
      height: this.height,
      quality: this.qualityId,
      warnings: this.warnings,
      renderInfo: {
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      },
    };
  }

  dispose() {
    this.postfx?.dispose();
    this.overlay?.dispose();
    this.lights?.dispose();
    this.scene?.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m?.dispose?.();
      }
    });
    this.renderer?.dispose();
    this.ready = false;
  }
}
