/** PROP "phone" - a smartphone lying on a table, screen up and glowing. */
import * as THREE from "three";

export const id = "phone";
export const meta = { id, label: "Smartphone with a glowing screen", props: ["color", "accent"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const group = new THREE.Group();
  const accent = params.accent || params.color || "#5fb8ff";

  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.009, 0.155),
    new THREE.MeshStandardMaterial({ color: "#1b1d21", roughness: 0.35, metalness: 0.6 })
  );
  shell.position.y = 0.005;
  shell.castShadow = true;
  group.add(shell);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.066, 0.142),
    new THREE.MeshStandardMaterial({
      color: "#0d1b2a",
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.y = 0.0098;
  group.add(screen);

  return { object: group };
}
