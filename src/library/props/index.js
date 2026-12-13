/**
 * PROP registry. Add a prop = one module + one line here.
 * Every prop returns { object, update?(t), ... }.
 */
import { Registry } from "../../engine/registry.js";
import * as table from "./table.js";
import * as chair from "./chair.js";
import * as laptop from "./laptop.js";
import * as cashStack from "./cashStack.js";
import * as door from "./door.js";
import * as lamp from "./lamp.js";
import * as cup from "./cup.js";
import * as phone from "./phone.js";
import * as plant from "./plant.js";
import * as mattress from "./mattress.js";
import * as calendar from "./calendar.js";
import * as wallNote from "./wallNote.js";

export const props = new Registry("props");

for (const mod of [table, chair, laptop, cashStack, door, lamp, cup, phone, plant, mattress, calendar, wallNote]) {
  props.register(mod.id, (payload) => mod.build(payload), mod.meta || { id: mod.id });
}
