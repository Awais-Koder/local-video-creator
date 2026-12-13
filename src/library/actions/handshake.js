/**
 * ACTION "handshake" - two characters shake hands.
 * Both hold their right arm forward; the pump is a damped sine so the hand
 * ends still at the end of the beat.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp } from "../../engine/util/easing.js";

export const id = "handshake";
export const meta = { id, label: "Shake hands with the other character", moves: false };

export function sample({ p, time }) {
  // Raise in the first 25%, pump, hold.
  const rise = clamp(p / 0.25);
  const pump = Math.sin(clamp((p - 0.25) / 0.5) * Math.PI * 5) * (1 - clamp((p - 0.6) / 0.4)) * 7;
  return {
    pose: mergePose(STANDING, {
      spine: [5, 0, 0],
      chest: [2, 0, 0],
      neck: [-4, 0, 0],
      upperArmR: [-62 * rise - 8, 6, -14 * rise],
      forearmR: [-34 * rise - pump, 0, 0],
      handR: [-10 * rise, 0, 0],
      // left arm relaxed back
      upperArmL: [8, 0, 8],
      forearmL: [-10, 0, 0],
      thighL: [0, 0, 2],
      thighR: [0, 0, -2],
      rootY: -0.01,
    }),
  };
}
