/**
 * ACTION "stand" - stand up from a seated pose (optionally walk afterwards).
 * First half rises, second half walks in place / toward the target.
 */
import { SEATED, poseMix, walkPose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "stand";
export const meta = { id, label: "Stand up from the chair", moves: true };

export function sample({ p, phase }) {
  const walk = walkPose(phase);
  const k = easeInOutCubic(clamp(p / 0.6));
  const pose = poseMix(SEATED, walk, k);
  pose.rootY = SEATED.rootY * (1 - k) + (walk.rootY || 0) * k;
  return { pose };
}
