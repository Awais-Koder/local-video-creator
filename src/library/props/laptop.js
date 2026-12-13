/**
 * PROP "laptop" - open laptop whose screen is an emissive canvas texture.
 * The glow feeds the bloom pass, which is what makes the desk read as "working late".
 *
 * params: { accent: "#4ea9ff", mode: "code" | "chart" }
 */
import * as THREE from "three";
import { screenTexture } from "../../engine/util/textures.js";

export const id = "laptop";
export const meta = { id, label: "Open laptop with a glowing screen", props: ["accent", "mode"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const size = quality === "low" ? 256 : 512;
  const accent = params.accent || "#4ea9ff";
  const mode = params.mode || "code";
  const screen = screenTexture(size, { accent, mode });

  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: "#8d9298", roughness: 0.38, metalness: 0.55 });
  const keyMat = new THREE.MeshStandardMaterial({ color: "#1b1d21", roughness: 0.7, metalness: 0.2 });
  const screenMat = new THREE.MeshStandardMaterial({
    map: screen,
    emissiveMap: screen,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.1,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.25), bodyMat);
  base.position.y = 0.009;
  base.castShadow = true;
  group.add(base);

  const keys = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.004, 0.13), keyMat);
  keys.position.set(0, 0.02, 0.03);
  group.add(keys);

  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.003, 0.06), keyMat);
  trackpad.position.set(0, 0.02, -0.075);
  group.add(trackpad);

  // lid hinged at the back edge
  const lid = new THREE.Group();
  lid.position.set(0, 0.018, -0.125);
  lid.rotation.x = -0.19; // just past vertical
  group.add(lid);

  const lidShell = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.235, 0.012), bodyMat);
  lidShell.position.y = 0.118;
  lidShell.castShadow = true;
  lid.add(lidShell);

  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), screenMat);
  panel.position.set(0, 0.118, 0.008);
  lid.add(panel);

  // the screen light itself, so the face of the user is lit
  const light = new THREE.PointLight(new THREE.Color(accent), 0.55, 1.6, 2);
  light.position.set(0, 0.16, 0.12);
  group.add(light);

  return {
    object: group,
    screenLight: light,
    update(t) {
      // deterministic 3% flicker - free, but keeps the screen alive
      const f = 0.97 + 0.03 * Math.sin(t * 7.3) * Math.sin(t * 2.1);
      screenMat.emissiveIntensity = 0.85 * f;
      light.intensity = 0.55 * f;
    },
  };
}
