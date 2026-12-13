/**
 * ACTION "lookAtCamera" - turn the head to the viewer, small confident lift.
 * The engine passes `cameraYaw` so the head turns the right way in any shot.
 */
import { STANDING, mergePose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "lookAtCamera";
export const meta = { id, label: "Turn the head toward the camera", moves: false };

export function sample({ p, cameraYaw = 0 }) {
  const k = easeInOutCubic(clamp(p / 0.3)) * (1 - easeInOutCubic(clamp((p - 0.88) / 0.12)) * 0.5);
  return {
    pose: mergePose(STANDING, {
      spine: [2, cameraYaw * 0.25 * k, 0],
      chest: [0, cameraYaw * 0.35 * k, 0],
      neck: [-4 * k, cameraYaw * 0.7 * k, 5 * k],
      head: [-3 * k, cameraYaw * 0.3 * k, 3 * k],
    }),
  };
}
