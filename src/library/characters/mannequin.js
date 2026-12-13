/**
 * CHARACTER model "mannequin" - the guaranteed built-in character.
 * Built in code, so no download, no license, no missing asset can break a render.
 * Register more models (GLTF etc.) in ./index.js without touching this file.
 */
import * as THREE from "three";
import { buildMannequinRig, applyPose } from "./rig.js";

export const id = "mannequin";
export const meta = {
  id: "mannequin",
  label: "Stylised humanoid mannequin (procedural)",
  props: ["color", "torn"],
  notes: "Built from bones and capsules. Recolorable with any hex color. torn: true adds rips.",
};

/** Thin dark planes on the chest and one thigh: reads as torn clothes at 720p. */
function addRips(bones) {
  const ripMat = new THREE.MeshStandardMaterial({ color: "#141110", roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const patch = (bone, { x = 0, y = 0, z = 0.14, w = 0.12, h = 0.08, rot = 0.3 }) => {
    if (!bone) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ripMat);
    m.position.set(x, y, z);
    m.rotation.z = rot;
    m.rotation.x = -0.15;
    bone.add(m);
  };
  patch(bones.chest, { x: 0.04, y: 0.02, z: 0.155, w: 0.15, h: 0.1, rot: 0.28 });
  patch(bones.chest, { x: -0.06, y: -0.04, z: 0.15, w: 0.1, h: 0.07, rot: -0.5 });
  patch(bones.spine, { x: 0.02, y: 0.06, z: 0.148, w: 0.09, h: 0.12, rot: 0.9 });
  patch(bones.thighL, { x: 0, y: -0.22, z: 0.075, w: 0.08, h: 0.14, rot: 0.15 });
}

export function build({ color = "#c8c8c8", height = 1, quality = "medium", torn = false } = {}) {
  const segments = quality === "low" ? 6 : quality === "medium" ? 8 : 12;
  const rig = buildMannequinRig({ color, height, segments, torn });
  if (torn) addRips(rig.bones);
  return {
    root: rig.root,
    bones: rig.bones,
    materials: rig.materials,
    height,
    setPose(pose) {
      applyPose(rig.bones, pose);
    },
  };
}
