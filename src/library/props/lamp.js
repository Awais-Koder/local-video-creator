/**
 * PROP "lamp" - floor lamp: warm practical light + visible shade.
 * The light lives inside the prop, so a set only needs to place it.
 */
import * as THREE from "three";

export const id = "lamp";
export const meta = { id, label: "Floor lamp with warm light", props: ["color", "intensity"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: "#2c2b29", roughness: 0.4, metalness: 0.7 });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: params.color || "#ffd9a0",
    emissive: new THREE.Color(params.color || "#ffb765"),
    emissiveIntensity: 1.1,
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.04, 20), metal);
  base.position.y = 0.02;
  base.castShadow = true;
  group.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 10), metal);
  pole.position.y = 0.7;
  pole.castShadow = true;
  group.add(pole);

  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.26, 24, 1, true), shadeMat);
  shade.position.y = 1.45;
  group.add(shade);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe6b8 })
  );
  bulb.position.y = 1.42;
  group.add(bulb);

  const light = new THREE.PointLight(new THREE.Color("#ffb877"), params.intensity ?? 26, 9, 2);
  light.position.y = 1.4;
  light.castShadow = quality !== "low";
  light.shadow.mapSize.set(quality === "high" ? 1024 : 512, quality === "high" ? 1024 : 512);
  light.shadow.bias = -0.002;
  light.shadow.camera.near = 0.2;
  light.shadow.camera.far = 9;
  group.add(light);

  return {
    object: group,
    light,
    update(t) {
      // slow, tiny brightness drift - a real bulb, not a laser
      const f = 0.965 + 0.035 * Math.sin(t * 1.7) * Math.sin(t * 0.43 + 1.2);
      light.intensity = (params.intensity ?? 26) * f;
      shadeMat.emissiveIntensity = 1.1 * f;
    },
  };
}
