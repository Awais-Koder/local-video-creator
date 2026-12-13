/**
 * ACTION "type" - seated at a laptop, hands working the keys, small head nods.
 * The typing motion is a phase-shifted sine per hand: continuous, deterministic
 * and independent of frame rate.
 */
import { SEATED, mergePose } from "./common.js";

export const id = "type";
export const meta = { id, label: "Sit and type on a laptop", moves: false };

export function sample({ time, timeInBeat }) {
  const fastL = Math.sin(time * 11.5);
  const fastR = Math.sin(time * 10.1 + 1.7);
  const nod = Math.sin(time * 1.1);
  const lean = Math.min(1, timeInBeat * 2);
  return {
    pose: mergePose(SEATED, {
      spine: [7 + lean * 2, 0, 0],
      chest: [3 + lean, 0, 0],
      neck: [10 + nod * 2, Math.sin(time * 0.5) * 3, 0],
      head: [4, Math.sin(time * 0.5) * 2, 0],
      upperArmL: [-52 + fastL * 2.5, 8, 12],
      forearmL: [-50 - fastL * 4, 0, fastL * 2],
      handL: [-8 - fastL * 6, 0, 0],
      upperArmR: [-52 + fastR * 2.5, -8, -12],
      forearmR: [-50 - fastR * 4, 0, -fastR * 2],
      handR: [-8 - fastR * 6, 0, 0],
    }),
  };
}
