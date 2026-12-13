/** ACTION "headOnTable" - seated, head down on the table, arms around it. */
import { SEATED, mergePose, clamp, D } from "./common.js";
import { easeInOutCubic } from "../../engine/util/easing.js";

export const id = "headOnTable";
export const meta = { id, label: "Head down on the table", moves: false };

const DOWN = mergePose(SEATED, {
  spine: D(26, 0, 0),
  chest: D(16, 0, 0),
  neck: D(30, 0, 0),
  head: D(12, 0, 0),
  upperArmL: D(-74, 10, 16),
  forearmL: D(-58, 0, 0),
  upperArmR: D(-74, -10, -16),
  forearmR: D(-58, 0, 0),
});

export function sample({ p }) {
  const k = easeInOutCubic(clamp(p / 0.3));
  const pose = mergePose(SEATED, {
    spine: [SEATED.spine[0] + (DOWN.spine[0] - SEATED.spine[0]) * k, 0, 0],
    chest: [DOWN.chest[0] * k, 0, 0],
    neck: [DOWN.neck[0] * k, 0, 0],
    head: [DOWN.head[0] * k, 0, 0],
    upperArmL: DOWN.upperArmL.map((v) => v * k),
    forearmL: DOWN.forearmL.map((v) => v * k),
    upperArmR: DOWN.upperArmR.map((v) => v * k),
    forearmR: DOWN.forearmR.map((v) => v * k),
  });
  return { pose };
}
