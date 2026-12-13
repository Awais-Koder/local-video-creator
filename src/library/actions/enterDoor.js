/**
 * ACTION "enterDoor" - come in through the door and walk to a position.
 * The character becomes visible when the beat starts.
 */
import { walkPose } from "./common.js";

export const id = "enterDoor";
export const meta = { id, label: "Enter through the door", moves: true };

export function sample({ phase }) {
  return { pose: walkPose(phase), showAtStart: true };
}
