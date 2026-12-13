/** PROP "chair" - simple wooden chair, seat at 0.45m. */
import * as THREE from "three";
import { woodTexture } from "../../engine/util/textures.js";

export const id = "chair";
export const meta = { id, label: "Wooden chair", props: ["broken"] };

export function build({ quality = "medium", params = {} } = {}) {
  const broken = params.broken === true;
  const size = quality === "low" ? 256 : 512;
  const wood = woodTexture(size, { repeat: [1, 1], seed: 23, dark: 8 });
  const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.62, metalness: 0.04 });

  const group = new THREE.Group();
  const seatY = 0.45;

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.44), mat);
  seat.position.y = seatY;
  seat.castShadow = true;
  seat.receiveShadow = true;
  group.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.05), mat);
  back.position.set(0, seatY + 0.25, -0.2);
  back.castShadow = true;
  group.add(back);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, seatY, 0.045), mat);
      leg.position.set(sx * 0.18, seatY / 2, sz * 0.18);
      leg.castShadow = true;
      // the broken chair has one leg bent in, so it never sits straight
      if (broken && sx < 0 && sz < 0) leg.rotation.z = 0.16;
      group.add(leg);
    }
  }

  if (broken) {
    // grey tape around the cracked leg, and a slight lean of the back
    const tapeMat = new THREE.MeshStandardMaterial({ color: "#c9c4b4", roughness: 1, metalness: 0 });
    for (const y of [0.14, 0.24]) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.075), tapeMat);
      tape.position.set(-0.18, y, -0.18);
      group.add(tape);
    }
    back.rotation.x = 0.07;
    back.position.z = -0.215;
    group.rotation.z = 0.015;
  }

  return { object: group };
}
