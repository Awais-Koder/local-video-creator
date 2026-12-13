/**
 * ACTION "clap" - applause. Both hands meet in front of the chest and keep a
 * steady rhythm. Driven by absolute time, so it loops and seeks cleanly.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "clap";
export const meta = { id, label: "Clap / applause loop", moves: false };

export function sample({ p, time = 0 }) {
  const up = easeInOutCubic(clamp(p / 0.2)) * (1 - easeInOutCubic(clamp((p - 0.9) / 0.1)));
  const hit = Math.sin(time * 10); // hands together, then apart
  const close = 26 * up * (0.5 + 0.5 * hit);

  return {
    pose: mergePose(STANDING, {
      rootY: 0.01 * Math.abs(hit) * up,
      spine: [1.5 - 2 * up, 0, 0],
      chest: [-1 * up, 0, 0],
      upperArmL: [-72 * up, 0, 26 * up + 5],
      forearmL: [-62 * up - close, 0, 0],
      handL: [0, 0, -12 * up],
      upperArmR: [-72 * up, 0, -26 * up - 5],
      forearmR: [-62 * up - close, 0, 0],
      handR: [0, 0, 12 * up],
      neck: [-4 * up, 0, 0],
    }),
  };
}
