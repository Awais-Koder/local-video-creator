/**
 * ACTION registry. Add an action = create a module with { id, meta, sample }
 * and register it below. Nothing else in the engine changes.
 *
 * sample(ctx) -> { pose, hideAtEnd?, showAtStart? }
 *   ctx: { p, time, timeInBeat, phase, beat, character, set, cameraYaw }
 *   pose: { boneName: [rx, ry, rz] degrees, rootY }
 */
import { Registry } from "../../engine/registry.js";
import * as idle from "./idle.js";
import * as walk from "./walk.js";
import * as sit from "./sit.js";
import * as stand from "./stand.js";
import * as type from "./type.js";
import * as handshake from "./handshake.js";
import * as headDown from "./headDown.js";
import * as lookAtCamera from "./lookAtCamera.js";
import * as celebrate from "./celebrate.js";
import * as enterDoor from "./enterDoor.js";
import * as leaveThroughDoor from "./leaveThroughDoor.js";
import * as wave from "./wave.js";
import * as point from "./point.js";
import * as checkPhone from "./checkPhone.js";
import * as slipFall from "./slipFall.js";
import * as clap from "./clap.js";
import * as sleep from "./sleep.js";
import * as rise from "./rise.js";
import * as sitFloor from "./sitFloor.js";
import * as headOnTable from "./headOnTable.js";

export const actions = new Registry("actions");

for (const mod of [
  idle,
  walk,
  sit,
  stand,
  type,
  handshake,
  headDown,
  lookAtCamera,
  celebrate,
  enterDoor,
  leaveThroughDoor,
  wave,
  point,
  checkPhone,
  slipFall,
  clap,
  sleep,
  rise,
  sitFloor,
  headOnTable,
]) {
  actions.register(mod.id, (payload) => mod, mod.meta || { id: mod.id });
}
