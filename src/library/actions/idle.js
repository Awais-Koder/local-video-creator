/**
 * ACTION "idle" - standing, breathing, tiny weight shift.
 * Loop-safe: it is a pure function of absolute time, so it can run for any
 * duration and still look the same when the timeline is seeked.
 */
import { mergePose } from "./common.js";

export const id = "idle";
export const meta = { id, label: "Stand still and breathe", moves: false };

export function sample({ time }) {
  const breath = Math.sin(time * 1.6);
  const sway = Math.sin(time * 0.6);
  return {
    pose: mergePose({
      rootY: 0.004 * breath,
      spine: [2 + breath * 0.8, sway * 1.2, 0],
      chest: [1 + breath * 1.2, 0, 0],
      neck: [-2 + breath * 0.8, sway * 2.5, 0],
      head: [0, sway * 1.5, 0],
      upperArmL: [-3 + breath, 0, 5 + breath * 0.8],
      upperArmR: [-3 + breath, 0, -5 - breath * 0.8],
      forearmL: [-6 - breath, 0, 0],
      forearmR: [-6 - breath, 0, 0],
      thighL: [0, 0, 1],
      thighR: [0, 0, -1],
    }),
  };
}
