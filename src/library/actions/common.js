/**
 * Shared pose helpers for the action library.
 *
 * Every pose is plain data: { bone: [rx, ry, rz] } in degrees, plus rootY.
 * Actions are pure functions of progress/time, so any frame can be sampled
 * in any order - required for deterministic frame-by-frame rendering.
 */
import { clamp, lerp, easeInOutCubic } from "../../engine/util/easing.js";

export const D = (x = 0, y = 0, z = 0) => [x, y, z];

/** Merge poses; later entries win. */
export function mergePose(...poses) {
  const out = {};
  for (const p of poses) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      if (k === "rootY") out.rootY = v;
      else out[k] = v;
    }
  }
  return out;
}

/** Weighted blend of poses against the zero rest pose. */
export function blendPoses(entries) {
  const total = entries.reduce((s, e) => s + e.w, 0) || 1;
  const out = {};
  for (const { pose, w } of entries) {
    if (!pose || w <= 0) continue;
    for (const [k, v] of Object.entries(pose)) {
      if (k === "rootY") {
        out.rootY = (out.rootY || 0) + (v * w) / total;
        continue;
      }
      const cur = out[k] || [0, 0, 0];
      out[k] = [
        cur[0] + (v[0] || 0) * (w / total),
        cur[1] + (v[1] || 0) * (w / total),
        cur[2] + (v[2] || 0) * (w / total),
      ];
    }
  }
  return out;
}

/** Seated lower body + arms resting toward a table/keyboard. */
export const SEATED = {
  rootY: -0.43,
  hips: D(0, 0, 0),
  spine: D(7, 0, 0),
  chest: D(3, 0, 0),
  thighL: D(-87, 4, 3),
  shinL: D(84, 0, 0),
  footL: D(4, 0, 0),
  thighR: D(-87, -4, -3),
  shinR: D(84, 0, 0),
  footR: D(4, 0, 0),
  upperArmL: D(-50, 8, 12),
  forearmL: D(-48, 0, 0),
  handL: D(-8, 0, 0),
  upperArmR: D(-50, -8, -12),
  forearmR: D(-48, 0, 0),
  handR: D(-8, 0, 0),
};

/** Neutral standing pose (arms hang, slight natural asymmetry). */
export const STANDING = {
  rootY: 0,
  spine: D(2, 0, 0),
  upperArmL: D(-4, 0, 5),
  upperArmR: D(-4, 0, -5),
  forearmL: D(-6, 0, 0),
  forearmR: D(-6, 0, 0),
  neck: D(-2, 0, 0),
};

/**
 * One walk cycle. `phase` is cycles (0..n), not radians.
 * Returns legs/arms/torso only - the engine moves the root along the path.
 */
export function walkPose(phase, { amp = 26, armAmp = 20, bob = 0.02 } = {}) {
  const a = phase * Math.PI * 2;
  const s = Math.sin(a);
  const c = Math.cos(a);

  // Gait: the knee bends while the leg is BEHIND the body and swinging
  // forward (toe-off), and straightens before the foot lands. Getting this
  // phase wrong is what makes a walk look like a squat or a skip.
  const kneeL = 6 + 36 * Math.max(0, -s);
  const kneeR = 6 + 36 * Math.max(0, s);

  return {
    rootY: -bob + bob * Math.abs(c),
    spine: D(4 + 1.2 * c, 1.2 * s, 0),
    chest: D(1.5, 0, -s * 1.5),
    hips: D(0, s * 3, 0),
    thighL: D(-amp * s, 0, 1),
    shinL: D(kneeL, 0, 0),
    footL: D(2 - 0.5 * kneeL, 0, 0),
    thighR: D(amp * s, 0, -1),
    shinR: D(kneeR, 0, 0),
    footR: D(2 - 0.5 * kneeR, 0, 0),
    upperArmL: D(armAmp * s, 0, 6),
    forearmL: D(-16 - 6 * Math.max(0, s), 0, 0),
    upperArmR: D(-armAmp * s, 0, -6),
    forearmR: D(-16 - 6 * Math.max(0, -s), 0, 0),
    neck: D(-3, 0, 0),
  };
}

/** Blend two poses by t with smooth ease. */
export function poseMix(a, b, t) {
  return blendPoses([
    { pose: a, w: 1 - easeInOutCubic(clamp(t)) },
    { pose: b, w: easeInOutCubic(clamp(t)) },
  ]);
}

export { clamp, lerp };
