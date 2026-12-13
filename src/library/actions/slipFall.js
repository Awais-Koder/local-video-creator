/**
 * ACTION "slipFall" - stumble, go down on hands and knees, then get up.
 *
 * The knees bend like the seated pose (thigh/shin), the torso tips with the
 * spine, and the root drops by rootY. This keeps the figure readable from any
 * camera angle and avoids the "torso folded into a ball" look that rotating
 * the hips causes, because the legs hang from the hips too.
 *
 * Progress: 0 stand, .2 slip, .45 hands down, .64 kneeling, .82 half up, 1 stand.
 */
import { STANDING, mergePose, poseMix, clamp, D } from "./common.js";

export const id = "slipFall";
export const meta = { id, label: "Slip, fall to the ground, get up", moves: false };

const SLIP = mergePose(STANDING, {
  rootY: -0.04,
  hips: D(-8, 0, 4),
  spine: D(-10, 0, 0),
  chest: D(-6, 0, 0),
  thighL: D(-48, 0, 4),
  shinL: D(16, 0, 0),
  thighR: D(-18, 0, -4),
  shinR: D(58, 0, 0),
  upperArmL: D(-70, 0, -72),
  forearmL: D(-40, 0, 0),
  upperArmR: D(-70, 0, 72),
  forearmR: D(-40, 0, 0),
  neck: D(-10, 0, 0),
});

const HANDS = mergePose(STANDING, {
  rootY: -0.44,
  hips: D(0, 0, 0),
  spine: D(46, 0, 0),
  chest: D(10, 0, 0),
  thighL: D(-84, 0, 6),
  shinL: D(88, 0, 0),
  footL: D(-12, 0, 0),
  thighR: D(-84, 0, -6),
  shinR: D(88, 0, 0),
  footR: D(-12, 0, 0),
  upperArmL: D(-96, 0, -14),
  forearmL: D(-18, 0, 0),
  upperArmR: D(-96, 0, 14),
  forearmR: D(-18, 0, 0),
  neck: D(22, 0, 0),
  head: D(8, 0, 0),
});

const KNEEL = mergePose(STANDING, {
  rootY: -0.44,
  hips: D(0, 0, 0),
  spine: D(14, 0, 0),
  chest: D(6, 0, 0),
  thighL: D(-84, 0, 6),
  shinL: D(88, 0, 0),
  footL: D(-12, 0, 0),
  thighR: D(-84, 0, -6),
  shinR: D(88, 0, 0),
  footR: D(-12, 0, 0),
  upperArmL: D(-30, 0, 12),
  forearmL: D(-26, 0, 0),
  upperArmR: D(-30, 0, -12),
  forearmR: D(-26, 0, 0),
  neck: D(20, 0, 0),
  head: D(6, 0, 0),
});

const PUSH = mergePose(STANDING, {
  rootY: -0.28,
  hips: D(0, 0, 0),
  spine: D(20, 0, 0),
  chest: D(6, 0, 0),
  thighL: D(-70, 0, 6),
  shinL: D(80, 0, 0),
  thighR: D(-26, 0, -6),
  shinR: D(44, 0, 0),
  upperArmL: D(-60, 0, -16),
  forearmL: D(-30, 0, 0),
  upperArmR: D(-24, 0, -10),
  forearmR: D(-14, 0, 0),
  neck: D(-2, 0, 0),
});

const KEYS = [
  [0, STANDING],
  [0.2, SLIP],
  [0.45, HANDS],
  [0.64, KNEEL],
  [0.82, PUSH],
  [1, STANDING],
];

function poseAt(p) {
  for (let i = 1; i < KEYS.length; i++) {
    if (p <= KEYS[i][0]) {
      const [t0, a] = KEYS[i - 1];
      const [t1, b] = KEYS[i];
      const k = clamp((p - t0) / (t1 - t0 || 1));
      return poseMix(a, b, k);
    }
  }
  return { ...STANDING };
}

export function sample({ p }) {
  const pose = poseAt(clamp(p));
  // small body shake right after hitting the ground
  const hit = clamp((p - 0.42) / 0.06) * (1 - clamp((p - 0.54) / 0.1));
  if (hit > 0) pose.chest = [pose.chest[0] + 3 * hit, 0, 2 * hit];
  return { pose };
}
