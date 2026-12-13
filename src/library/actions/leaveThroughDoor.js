/**
 * ACTION "leaveThroughDoor" - walk out through the set door, then disappear.
 * The engine resolves the path (current -> door -> outside) and opens the door.
 */
import { walkPose } from "./common.js";

export const id = "leaveThroughDoor";
export const meta = { id, label: "Walk out through the door and leave the scene", moves: true };

export function sample({ phase }) {
  return { pose: walkPose(phase), hideAtEnd: true };
}
