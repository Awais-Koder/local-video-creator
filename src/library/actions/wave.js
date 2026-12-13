/**
 * ACTION "wave" - raise the right hand and wave it, a friendly hello.
 * The wrist swings with absolute time, so it is loop-safe and seek-safe.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "wave";
export const meta = { id, label: "Raise a hand and wave", moves: false };

export function sample({ p, time = 0 }) {
  const up =
    easeInOutCubic(clamp(p / 0.22)) * (1 - easeInOutCubic(clamp((p - 0.82) / 0.18)));
  const swing = Math.sin(time * 7.5) * 16 * up;

  return {
    pose: mergePose(STANDING, {
      rootY: 0.006 * Math.sin(time * 2.2) * up,
      spine: [1.5, 0, -3 * up],
      chest: [0, 0, -2 * up],
      upperArmR: [-18 * up, 0, -108 * up],
      forearmR: [-62 * up, 0, -8 * up],
      handR: [0, 0, swing],
      upperArmL: [-4, 0, 5],
      neck: [-3, 4 * up, 0],
      head: [-2, 3 * up, 2 * up],
    }),
  };
}
