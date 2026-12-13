/**
 * ACTION "headDown" - dejected: head down, shoulders dropped, arms limp.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "headDown";
export const meta = { id, label: "Drop the head and shoulders", moves: false };

export function sample({ p }) {
  const k = easeInOutCubic(clamp(p / 0.25)) * (1 - easeInOutCubic(clamp((p - 0.85) / 0.15)) * 0.35);
  return {
    pose: mergePose(STANDING, {
      rootY: -0.025 * k,
      spine: [2 + 9 * k, 0, 0],
      chest: [3 * k, 0, 0],
      neck: [-2 + 26 * k, 0, 0],
      head: [10 * k, 0, 0],
      shoulderL: [0, 0, -6 * k],
      shoulderR: [0, 0, 6 * k],
      upperArmL: [-4 + 6 * k, 0, 3],
      upperArmR: [-4 + 6 * k, 0, -3],
      forearmL: [-6 - 4 * k, 0, 0],
      forearmR: [-6 - 4 * k, 0, 0],
    }),
  };
}
