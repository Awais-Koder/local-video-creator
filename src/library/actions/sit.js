/**
 * ACTION "sit" - walk to the seat, then lower into it.
 * First 35% of the beat walks, the rest blends walk -> seated.
 */
import { SEATED, poseMix, walkPose } from "./common.js";
import { clamp, easeInOutCubic } from "../../engine/util/easing.js";

export const id = "sit";
export const meta = { id, label: "Walk to a seat and sit down", moves: true };

export function sample({ p, phase }) {
  const walk = walkPose(phase);
  const seated = SEATED;
  const k = easeInOutCubic(clamp((p - 0.3) / 0.55));
  const pose = poseMix(walk, seated, k);
  pose.rootY = (walk.rootY || 0) * (1 - k) + seated.rootY * k;
  return { pose };
}
