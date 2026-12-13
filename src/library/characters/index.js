/**
 * CHARACTER registry. Each model is a small module that returns
 * { root, bones, setPose(pose), height }.
 *
 * Add a model with one line:
 *   import myModel from "./myModel.js";
 *   register(myModel);
 */
import { Registry } from "../../engine/registry.js";
import * as mannequin from "./mannequin.js";
import * as gltf from "./gltf.js";

export const characters = new Registry("characters");

function register(mod) {
  characters.register(mod.id, (payload) => mod.build(payload), mod.meta || { id: mod.id });
}

register(mannequin);
register(gltf);
