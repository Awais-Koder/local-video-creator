/**
 * SET registry. Add a set = one module + one line here.
 * A set returns { group, positions, anchors, obstacles, doors, update }.
 */
import { Registry } from "../../engine/registry.js";
import * as room from "./room.js";
import * as cafe from "./cafe.js";
import * as street from "./street.js";
import * as tiny from "./tiny.js";

export const sets = new Registry("sets");
for (const mod of [room, cafe, street, tiny]) {
  sets.register(mod.id, (payload) => mod.build(payload), mod.meta || { id: mod.id });
}
