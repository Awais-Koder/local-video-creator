/**
 * ACTION "celebrate" - both arms up, small jump, lands on the beat end.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeOutCubic } from "../../engine/util/easing.js";

export const id = "celebrate";
export const meta = { id, label: "Raise both arms in celebration", moves: false };

export function sample({ p }) {
  const raise = easeOutCubic(clamp(p / 0.18)) * (1 - easeOutCubic(clamp((p - 0.8) / 0.2)));
  const jump = Math.sin(clamp((p - 0.1) / 0.6) * Math.PI) * 0.06 * (p < 0.8 ? 1 : 0);
  return {
    pose: mergePose(STANDING, {
      rootY: jump,
      spine: [-4 * raise, 0, 0],
      chest: [-3 * raise, 0, 0],
      neck: [-12 * raise, 0, 0],
      upperArmL: [-12, 0, 8 + 145 * raise],
      forearmL: [-8 - 12 * raise, 0, 0],
      upperArmR: [-12, 0, -8 - 145 * raise],
      forearmR: [-8 - 12 * raise, 0, 0],
    }),
  };
}
