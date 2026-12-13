/**
 * ACTION "sleep" - lie down on the floor and stay there.
 * The body turns from standing to flat on its back over the first part of the
 * beat, then lies still with a slow breath.
 */
import { STANDING, mergePose, poseMix, clamp, D } from "./common.js";
import { easeInOutCubic } from "../../engine/util/easing.js";

export const id = "sleep";
export const meta = { id, label: "Lie down and sleep", moves: false };

const LIE = mergePose(STANDING, {
  rootY: -0.84,
  hips: D(-88, 0, 0),
  spine: D(-2, 0, 0),
  chest: D(0, 0, 0),
  thighL: D(88, 0, 5),
  shinL: D(5, 0, 0),
  footL: D(-6, 0, 0),
  thighR: D(92, 0, -5),
  shinR: D(7, 0, 0),
  footR: D(-6, 0, 0),
  upperArmL: D(4, 0, 16),
  forearmL: D(-6, 0, 0),
  upperArmR: D(4, 0, -16),
  forearmR: D(-6, 0, 0),
  neck: D(8, 0, 0),
  head: D(4, 0, 0),
});

export function sample({ p, time = 0 }) {
  const k = easeInOutCubic(clamp(p / 0.22));
  const pose = poseMix(STANDING, LIE, k);
  // slow breathing once on the floor
  const breath = Math.sin(time * 1.3) * 0.006 * k;
  pose.rootY = (pose.rootY || 0) + breath;
  const chest = pose.chest || [0, 0, 0];
  pose.chest = [chest[0] + 0.8 * Math.sin(time * 1.3) * k, 0, 0];
  return { pose };
}
