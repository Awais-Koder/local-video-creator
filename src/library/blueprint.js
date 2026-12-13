/**
 * Library blueprint: the machine-readable list of everything a script may use.
 *
 * This is what makes the AI prompt honest: it is generated from the same
 * registries the engine builds from, so the model can never be told about an
 * action, prop, position or camera move that does not exist.
 *
 * Safe to import in Node (no DOM at import time) and in the browser.
 */
import { sets } from "./sets/index.js";
import { props } from "./props/index.js";
import { characters } from "./characters/index.js";
import { actions } from "./actions/index.js";
import { CAMERA_MOVES } from "./cameras/moves.js";

const pick = (meta, keys) => {
  const out = {};
  for (const key of keys) if (meta?.[key] !== undefined) out[key] = meta[key];
  return out;
};

export function libraryBlueprint() {
  return {
    sets: sets.manifest().map((meta) => ({
      ...pick(meta, ["id", "label", "description"]),
      positions: meta.positions || [],
      anchors: meta.anchors || [],
    })),
    characters: characters.manifest().map((meta) => pick(meta, ["id", "label", "description", "params"])),
    props: props.manifest().map((meta) => ({
      ...pick(meta, ["id", "label", "description", "params", "colors"]),
    })),
    actions: actions.manifest().map((meta) => ({
      ...pick(meta, ["id", "label", "description"]),
      moves: !!meta.moves,
      moveFraction: meta.moveFraction ?? null,
    })),
    cameras: Object.values(CAMERA_MOVES).map((m) => ({ id: m.id, label: m.label })),
  };
}

/** A set by id, with its positions and anchors, or null. */
export function setBlueprint(id) {
  return libraryBlueprint().sets.find((s) => s.id === id) || null;
}

export function allIds(blueprint) {
  return {
    sets: new Set(blueprint.sets.map((s) => s.id)),
    characters: new Set(blueprint.characters.map((c) => c.id)),
    props: new Set(blueprint.props.map((p) => p.id)),
    actions: new Set(blueprint.actions.map((a) => a.id)),
    cameras: new Set(blueprint.cameras.map((c) => c.id)),
  };
}
