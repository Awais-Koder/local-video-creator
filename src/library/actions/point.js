/**
 * ACTION "point" - extend the right arm toward the camera and hold.
 * Used when a line refers to the viewer or to the thing in front of them.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "point";
export const meta = { id, label: "Point forward at the camera", moves: false };

export function sample({ p, cameraYaw = 0 }) {
  const u =
    easeInOutCubic(clamp(p / 0.28)) * (1 - easeInOutCubic(clamp((p - 0.86) / 0.14)));
  const settle = Math.sin(p * Math.PI) * 3;

  return {
    pose: mergePose(STANDING, {
      spine: [2, cameraYaw * 0.12 * u, 0],
      chest: [1, cameraYaw * 0.18 * u, 0],
      upperArmR: [-74 * u + settle, 0, -10 * u],
      forearmR: [-10 * u, 0, 0],
      handR: [-6 * u, 0, 0],
      upperArmL: [-4, 0, 6],
      neck: [-4 * u, cameraYaw * 0.35 * u, 0],
      head: [-3 * u, cameraYaw * 0.25 * u, 0],
    }),
  };
}
