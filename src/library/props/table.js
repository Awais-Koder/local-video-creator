/** PROP "table" - wooden table, sized for two laptops and a cash pile. */
import * as THREE from "three";
import { woodTexture } from "../../engine/util/textures.js";

export const id = "table";
export const meta = { id, label: "Wooden table (1.7m x 0.85m)", props: ["width", "depth", "height"] };

export function build({ params = {}, quality = "medium" } = {}) {
  const w = params.width ?? 1.7;
  const d = params.depth ?? 0.85;
  const h = params.height ?? 0.75;
  const size = quality === "low" ? 256 : 512;
  const wood = woodTexture(size, { repeat: [2, 1], seed: 41 });

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: "#33251a", roughness: 0.6, metalness: 0.08 });

  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), mat);
  top.position.y = h;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.09, d - 0.14), dark);
  apron.position.y = h - 0.08;
  apron.castShadow = true;
  group.add(apron);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, h - 0.04, 0.07), dark);
      leg.position.set((sx * (w - 0.16)) / 2, (h - 0.04) / 2, (sz * (d - 0.16)) / 2);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  // a closed notebook adds a story detail on the table
  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.03, 0.17),
    new THREE.MeshStandardMaterial({ color: "#8a3b2c", roughness: 0.75 })
  );
  book.position.set(-0.62, h + 0.05, 0.14);
  book.rotation.y = 0.3;
  book.castShadow = true;
  group.add(book);

  return {
    object: group,
    top: h,
    bounds: { width: w, depth: d },
  };
}
