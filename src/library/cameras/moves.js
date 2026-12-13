/**
 * CAMERA MOVES registry.
 *
 * A move takes the camera pose at the start of its beat and returns the pose at
 * the end. Poses are plain numbers so GSAP can tween them:
 *   { tx, ty, tz, dist, az, el, fov }
 *   position = target + spherical(dist around the target, azimuth az, elevation el)
 *
 * Distances are ABSOLUTE (metres), not relative to the previous shot: a push-in
 * always lands at the same framing, so shots cannot drift closer and closer.
 *
 * When a beat names a different target, the engine cuts to a default wide shot
 * of that target and then plays the move - a cut, never a 5 second fly-through.
 */
import { easeInOutCubic } from "../../engine/util/easing.js";

export const DEFAULT_POSE = {
  tx: 0,
  ty: 1.32,
  tz: 0,
  dist: 5.0,
  az: 0, // 0 = camera on the +Z side of the target
  el: 0.12,
  fov: 38,
};

const withTarget = (pose, target) =>
  target ? { ...pose, tx: target[0], ty: target[1], tz: target[2] } : pose;

export const CAMERA_MOVES = {
  static: { id: "static", label: "hold the current framing", solve: (from, target) => ({ ...withTarget(from, target) }) },

  "push-in": {
    id: "push-in",
    label: "dolly in to a medium shot of the subject",
    solve: (from, target) => ({
      ...withTarget(from, target),
      dist: 3.2,
      el: from.el * 0.95,
      fov: 36,
    }),
  },

  "pull-back": {
    id: "pull-back",
    label: "widen the shot and reveal the room",
    solve: (from, target) => ({
      ...withTarget(from, target),
      dist: 6.3,
      el: from.el * 0.95,
      fov: 39,
    }),
  },

  orbit: {
    id: "orbit",
    label: "arc 30 degrees around the subject",
    solve: (from, target) => ({
      ...withTarget(from, target),
      az: from.az + 0.55,
      dist: Math.min(from.dist, 5.0),
    }),
  },

  pan: {
    id: "pan",
    label: "slide sideways to the next subject",
    solve: (from, target) => {
      // A pan is a NEW framing, not a continuation: never inherit a close-up's
      // 2.4 m lens (that turns "pan to the table" into a tabletop close-up with
      // the people cut off). Low anchors (a table top, a counter) are lifted to
      // chest height so the faces around them stay in shot.
      const ty = target ? Math.max(target[1], 1.25) : from.ty;
      return {
        ...withTarget(from, target),
        ty,
        dist: 4.6,
        el: Math.max(from.el, 0.1),
      };
    },
  },

  "close-up": {
    id: "close-up",
    label: "tight portrait on the subject's head and shoulders",
    solve: (from, target) => {
      // head and shoulders of the 1.9 m mannequin (head centre ~1.79 m)
      const ty = target ? Math.min(1.75, Math.max(1.35, target[1] + 0.22)) : 1.62;
      return {
        ...withTarget(from, target),
        ty,
        // 2.4 m: close enough to read a face, far enough not to sit inside a
        // table when the subject is seated
        dist: 2.4,
        el: 0.05,
        fov: 32,
      };
    },
  },
};

/** Numeric interpolation used when a camera beat has no easing name. */
export function mixPose(a, b, t) {
  const k = easeInOutCubic(t);
  const out = {};
  for (const key of Object.keys(a)) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

export const cameraIds = () => Object.keys(CAMERA_MOVES);
