/** PROP "mattress" - a thin floor mattress with a folded jacket on it. */
import * as THREE from "three";
import { fabricTexture } from "../../engine/util/textures.js";

export const id = "mattress";
export const meta = { id, label: "Floor mattress with a jacket", props: ["color"] };

export function build({ quality = "medium", color = "#4a4f5c" } = {}) {
  const size = quality === "low" ? 128 : 256;
  const group = new THREE.Group();

  const mat = new THREE.MeshStandardMaterial({
    map: fabricTexture(size, { color }),
    roughness: 0.96,
    metalness: 0,
  });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 1.9), mat);
  bed.position.y = 0.07;
  bed.castShadow = true;
  bed.receiveShadow = true;
  group.add(bed);

  // pillow
  const pillowMat = new THREE.MeshStandardMaterial({ color: "#9aa0a8", roughness: 0.95 });
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.3), pillowMat);
  pillow.position.set(0, 0.17, -0.72);
  pillow.castShadow = true;
  group.add(pillow);

  // jacket used as a blanket
  const jacketMat = new THREE.MeshStandardMaterial({ color: "#2d3340", roughness: 0.8 });
  const jacket = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.9), jacketMat);
  jacket.position.set(0.02, 0.17, 0.28);
  jacket.rotation.y = 0.06;
  jacket.castShadow = true;
  group.add(jacket);

  return { object: group };
}
