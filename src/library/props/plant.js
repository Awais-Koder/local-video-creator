/** PROP "plant" - a potted plant, for corners, counters and near a window. */
import * as THREE from "three";

export const id = "plant";
export const meta = { id, label: "Potted plant", props: ["color", "scale"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const group = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: params.potColor || "#9c5a3c", roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: params.color || "#2f6b3f", roughness: 0.75 });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.32, 18), potMat);
  pot.position.y = 0.16;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.175, 0.175, 0.02, 18),
    new THREE.MeshStandardMaterial({ color: "#2a1f16", roughness: 1 })
  );
  soil.position.y = 0.31;
  group.add(soil);

  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), leafMat);
    leaf.scale.set(1, 0.4, 1.7);
    leaf.position.set(Math.cos(a) * 0.14, 0.44 + (i % 3) * 0.12, Math.sin(a) * 0.14);
    leaf.rotation.y = a;
    leaf.rotation.z = 0.55;
    leaf.castShadow = true;
    group.add(leaf);
  }

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.3, 8), leafMat);
  stem.position.y = 0.45;
  group.add(stem);

  return { object: group };
}
