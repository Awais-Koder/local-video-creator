/**
 * PROP "door" - a real door with a hinge.
 * setOpen(0..1) is driven by the engine (proximity + explicit door beats),
 * so the door is always in the right state for any frame.
 */
import * as THREE from "three";
import { woodTexture } from "../../engine/util/textures.js";

export const id = "door";
export const meta = { id, label: "Hinged door in a frame", props: ["color", "open"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const size = quality === "low" ? 128 : 256;
  const wood = woodTexture(size, { repeat: [1, 2], seed: 71, dark: 12 });
  const panelMat = new THREE.MeshStandardMaterial({
    map: wood,
    color: params.color || "#8a6a4a",
    roughness: 0.55,
    metalness: 0.05,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: "#1d1a17", roughness: 0.7, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ color: "#c8b070", roughness: 0.28, metalness: 0.9 });

  const W = 1.02;
  const H = 2.1;
  const group = new THREE.Group();

  // frame
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, H + 0.06, 0.16), frameMat);
    post.position.set((sx * W) / 2, (H + 0.06) / 2, 0);
    post.castShadow = true;
    group.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, 0.07, 0.16), frameMat);
  lintel.position.set(0, H + 0.03, 0);
  lintel.castShadow = true;
  group.add(lintel);

  // hinge group at the left edge
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2 + 0.03, 0, 0);
  group.add(hinge);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, H - 0.02, 0.045), panelMat);
  panel.position.set((W - 0.06) / 2, (H - 0.02) / 2, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;
  hinge.add(panel);

  // panels inset for depth
  for (const y of [0.55, 1.55]) {
    const inset = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.7, 0.012), panelMat);
    inset.position.set((W - 0.06) / 2, y, 0.028);
    hinge.add(inset);
  }

  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), metalMat);
  handle.position.set(W - 0.16, 1.0, 0.05);
  hinge.add(handle);

  let open = params.open === true ? 1 : 0;
  const apply = () => {
    // opens OUTWARD and folds back to the wall, so it never sweeps across the
    // room and never covers the people standing in the doorway
    hinge.rotation.y = 2.0 * open;
  };
  apply();

  return {
    object: group,
    setOpen(v) {
      const next = Math.max(0, Math.min(1, v));
      if (Math.abs(next - open) < 1e-5) return;
      open = next;
      apply();
    },
    getOpen: () => open,
    width: W,
    height: H,
  };
}
