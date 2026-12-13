/**
 * ACTION "rise" - get up from the floor and stand. The reverse of "sleep",
 * so a swap reads as one movement instead of a jump cut.
 */
import { STANDING, mergePose, poseMix, clamp, D } from "./common.js";
import { easeInOutCubic } from "../../engine/util/easing.js";

export const id = "rise";
export const meta = { id, label: "Get up from the floor", moves: false };

const LIE = mergePose(STANDING, {
  rootY: -0.84,
  hips: D(-88, 0, 0),
  spine: D(-2, 0, 0),
  thighL: D(88, 0, 5),
  shinL: D(5, 0, 0),
  thighR: D(92, 0, -5),
  shinR: D(7, 0, 0),
  upperArmL: D(4, 0, 16),
  forearmL: D(-6, 0, 0),
  upperArmR: D(4, 0, -16),
  forearmR: D(-6, 0, 0),
  neck: D(8, 0, 0),
});

const KNEE = mergePose(STANDING, {
  rootY: -0.42,
  hips: D(0, 0, 0),
  spine: D(26, 0, 0),
  chest: D(6, 0, 0),
  thighL: D(-80, 0, 6),
  shinL: D(84, 0, 0),
  thighR: D(-30, 0, -6),
  shinR: D(48, 0, 0),
  upperArmL: D(-60, 0, -14),
  forearmL: D(-24, 0, 0),
  upperArmR: D(-24, 0, -10),
  forearmR: D(-12, 0, 0),
  neck: D(-6, 0, 0),
});

export function sample({ p }) {
  const k = clamp(p);
  const pose = k < 0.5 ? poseMix(LIE, KNEE, k / 0.5) : poseMix(KNEE, STANDING, (k - 0.5) / 0.5);
  pose.rootY = pose.rootY || 0;
  return { pose };
}

export { easeInOutCubic };
