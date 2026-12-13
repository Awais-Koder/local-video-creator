/**
 * PROP "cashStack" - banded stacks of bills. `params.bundles` controls height,
 * so one prop can mean "life savings" or "first sale money".
 */
import * as THREE from "three";
import { cashTexture } from "../../engine/util/textures.js";

export const id = "cashStack";
export const meta = { id, label: "Stack of banded cash", props: ["bundles", "color"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const bundles = Math.max(1, Math.min(8, params.bundles ?? 4));
  const size = quality === "low" ? 128 : 256;
  const map = cashTexture(size);

  const group = new THREE.Group();
  const billMat = new THREE.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0.02 });
  const bandMat = new THREE.MeshStandardMaterial({ color: "#c9b25f", roughness: 0.35, metalness: 0.6 });

  const bw = 0.165;
  const bh = 0.042;
  const bd = 0.078;

  for (let i = 0; i < bundles; i++) {
    const bundle = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), billMat);
    block.castShadow = true;
    block.receiveShadow = true;
    bundle.add(block);

    const band = new THREE.Mesh(new THREE.BoxGeometry(bw * 1.02, bh * 0.34, bd * 1.02), bandMat);
    bundle.add(band);

    bundle.position.set((i % 2) * 0.01, bh / 2 + i * bh * 1.02, (i % 2) * 0.006);
    bundle.rotation.y = ((i * 37) % 11) * 0.012 - 0.05;
    group.add(bundle);
  }

  return { object: group, height: bundles * bh };
}
