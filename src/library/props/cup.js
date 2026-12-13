/** PROP "cup" - a coffee cup on a saucer. Sits ON a table anchor. */
import * as THREE from "three";

export const id = "cup";
export const meta = { id, label: "Coffee cup with saucer", props: ["color"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const group = new THREE.Group();
  const porcelain = new THREE.MeshStandardMaterial({
    color: params.color || "#f2ede4",
    roughness: 0.25,
    metalness: 0.02,
  });
  const coffee = new THREE.MeshStandardMaterial({ color: "#2a1a10", roughness: 0.35, metalness: 0.05 });

  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.012, 24), porcelain);
  saucer.position.y = 0.006;
  saucer.castShadow = true;
  group.add(saucer);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.075, 24), porcelain);
  body.position.y = 0.05;
  body.castShadow = true;
  group.add(body);

  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 20), coffee);
  liquid.position.y = 0.084;
  group.add(liquid);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 16, Math.PI * 1.3), porcelain);
  handle.position.set(0.045, 0.055, 0);
  handle.rotation.y = Math.PI / 2;
  group.add(handle);

  return { object: group };
}
