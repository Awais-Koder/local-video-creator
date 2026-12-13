/** ACTION "sitFloor" - sit on the floor beside the chair, knees up. */
import { SEATED, mergePose, clamp, D } from "./common.js";
import { easeInOutCubic } from "../../engine/util/easing.js";

export const id = "sitFloor";
export const meta = { id, label: "Sit on the floor", moves: false };

const FLOOR = mergePose(SEATED, {
  rootY: -0.8,
  hips: D(0, 0, 0),
  spine: D(8, 0, 0),
  chest: D(4, 0, 0),
  thighL: D(-84, 8, 4),
  shinL: D(64, 0, 0),
  footL: D(4, 0, 0),
  thighR: D(-84, -8, -4),
  shinR: D(64, 0, 0),
  footR: D(4, 0, 0),
  upperArmL: D(-34, 0, 10),
  forearmL: D(-40, 0, 0),
  upperArmR: D(-34, 0, -10),
  forearmR: D(-40, 0, 0),
  neck: D(-2, 0, 0),
});

export function sample({ p, time = 0 }) {
  const k = easeInOutCubic(clamp(p / 0.3));
  const pose = { ...FLOOR };
  pose.rootY = FLOOR.rootY * k;
  pose.spine = [FLOOR.spine[0] + Math.sin(time * 1.4) * 0.8, 0, 0];
  return { pose };
}
