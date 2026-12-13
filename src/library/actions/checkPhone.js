/**
 * ACTION "checkPhone" - lift an imaginary phone to chest height, look down at
 * it, then lower it. The gesture reads clearly even without a prop in hand.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "checkPhone";
export const meta = { id, label: "Lift a phone, look down, lower it", moves: false };

export function sample({ p, time = 0 }) {
  const raise = easeInOutCubic(clamp(p / 0.25)) * (1 - easeInOutCubic(clamp((p - 0.78) / 0.22)));
  const tap = Math.max(0, Math.sin(time * 5.5)) * 4 * raise;

  return {
    pose: mergePose(STANDING, {
      spine: [4 * raise, 0, 0],
      chest: [2 * raise, 0, 0],
      upperArmR: [-32 * raise, 0, -24 * raise],
      forearmR: [-96 * raise - tap, 0, 0],
      handR: [-12 * raise, 0, -6 * raise],
      upperArmL: [-4, 0, 5],
      neck: [13 * raise, 0, 0],
      head: [9 * raise, 0, 0],
    }),
  };
}
