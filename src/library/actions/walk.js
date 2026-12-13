/**
 * ACTION "walk" - walk from the current position to a named position.
 * Root motion is done by the engine (it resolved the path), this only poses.
 */
import { walkPose } from "./common.js";

export const id = "walk";
export const meta = { id, label: "Walk to a named position", moves: true };

export function sample({ phase }) {
  return { pose: walkPose(phase) };
}
