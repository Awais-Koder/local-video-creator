/**
 * CHARACTER model "gltf" - drop-in rigged GLB/GLTF support.
 *
 * Script usage:
 *   { "id": "HERO", "model": "gltf", "file": "assets/models/hero.glb", "color": "#ff7a1a" }
 *
 * Bones are matched by common names (Mixamo / Quaternius / Blender) through
 * mapGltfBones(). If the file is missing or has no usable bones, the engine
 * falls back to the mannequin with a warning - a render never fails on assets.
 *
 * Animation clips: if the GLB has clips, the first clip is played by an
 * AnimationMixer and mixed UNDER the procedural poses (poses win on the bones
 * they touch). This keeps sitting / typing / handshake procedural, as specified.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mapGltfBones, applyPose } from "./rig.js";

export const id = "gltf";
export const meta = {
  id: "gltf",
  label: "Your own rigged GLTF/GLB model",
  props: ["file", "color", "height"],
  notes: "Bones are matched by name (Mixamo naming works). Missing file falls back to the mannequin.",
};

export async function build({ file, color = "#c8c8c8", height = 1, fallback = null } = {}) {
  if (!file) throw new Error("gltf model needs a \"file\" path");
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(file);
  const root = gltf.scene;
  const bones = mapGltfBones(root);

  if (color) {
    const tint = new THREE.Color(color);
    root.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m.color) m.color.copy(tint).lerp(m.color, 0.35);
      }
    });
  }

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  root.scale.multiplyScalar(height);

  const holder = new THREE.Group();
  holder.add(root);

  let mixer = null;
  if (gltf.animations?.length) {
    mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(gltf.animations[0]).play();
  }

  return {
    root: holder,
    bones,
    height,
    // Called by the engine once per frame with the resolved pose.
    setPose(pose) {
      applyPose(bones, pose);
    },
    update(dt) {
      if (mixer) mixer.update(dt);
    },
  };
}
