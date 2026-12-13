/**
 * SET "room" - a moody night room.
 *
 * Everything is procedural: plank floor, painted walls, a door with a real
 * hinge, a table, two chairs, a floor lamp and a cold window.
 *
 * The set owns NAMED POSITIONS and ANCHORS. Scripts move characters and aim
 * the camera by name, never by coordinates, so no one-off scene code is needed.
 *
 * Coordinates: characters face +Z at rotation 0, the camera starts on +Z.
 * The room is open to the front (no front wall) and has a ceiling so wide
 * shots never show a black void.
 */
import * as THREE from "three";
import { woodTexture, wallTexture, fabricTexture } from "../../engine/util/textures.js";
import { props } from "../props/index.js";

export const id = "room";
export const meta = {
  id,
  label: "Moody night room: table, two laptops, door, lamp, window",
  positions: [
    "seatA",
    "seatB",
    "center",
    "stageL",
    "stageR",
    "doorInside",
    "doorway",
    "exit",
    "line1",
    "line2",
    "line3",
    "line4",
    "line5",
  ],
  anchors: ["table", "door", "lamp", "window", "stageMid"],
};

const ROOM = { minX: -3.5, maxX: 3.5, minZ: -4.1, maxZ: 6.6, height: 3.4 };

export function build({ quality = "medium" } = {}) {
  const group = new THREE.Group();
  group.name = "set:room";
  const size = quality === "low" ? 256 : 512;
  const aniso = quality === "low" ? 1 : 4;

  const W = ROOM.maxX - ROOM.minX;
  const D = ROOM.maxZ - ROOM.minZ;
  const cx = (ROOM.minX + ROOM.maxX) / 2;
  const cz = (ROOM.minZ + ROOM.maxZ) / 2;
  const back = ROOM.minZ;

  // ------------------------------------------------------------- floor
  const floorTex = woodTexture(size, { repeat: [4, 6], seed: 17 });
  floorTex.anisotropy = aniso;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = true;
  group.add(floor);

  // ------------------------------------------------------------- walls
  const wallTex = wallTexture(size, { hue: 216, light: 15, repeat: [2, 2], seed: 9 });
  wallTex.anisotropy = aniso;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0 });
  const wall = (w, h, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // back wall with a door opening at x [-2.45 .. -1.35]
  const doorL = -2.45;
  const doorR = -1.35;
  const doorTop = 2.16;
  wall(doorL - ROOM.minX, ROOM.height, (ROOM.minX + doorL) / 2, ROOM.height / 2, back);
  wall(ROOM.maxX - doorR, ROOM.height, (doorR + ROOM.maxX) / 2, ROOM.height / 2, back);
  wall(doorR - doorL, ROOM.height - doorTop, (doorL + doorR) / 2, (ROOM.height + doorTop) / 2, back);

  // side walls
  wall(D, ROOM.height, ROOM.minX, ROOM.height / 2, cz, Math.PI / 2);
  wall(D, ROOM.height, ROOM.maxX, ROOM.height / 2, cz, -Math.PI / 2);

  // ceiling (open front). Keeps wide shots solid instead of a black void.
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: "#22242b", roughness: 0.95, metalness: 0 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, ROOM.height, cz);
  group.add(ceiling);

  // baseboards
  const trimMat = new THREE.MeshStandardMaterial({ color: "#15151a", roughness: 0.6, metalness: 0.1 });
  for (const [w, x, z, ry] of [
    [W, cx, back + 0.02, 0],
    [D, ROOM.minX + 0.02, cz, Math.PI / 2],
    [D, ROOM.maxX - 0.02, cz, -Math.PI / 2],
  ]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.03), trimMat);
    trim.position.set(x, 0.05, z);
    trim.rotation.y = ry;
    group.add(trim);
  }

  // ------------------------------------------------------------ window
  const windowGroup = new THREE.Group();
  windowGroup.position.set(ROOM.maxX - 0.03, 1.75, -0.9);
  windowGroup.rotation.y = -Math.PI / 2;
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.25),
    new THREE.MeshStandardMaterial({
      color: "#16253f",
      emissive: new THREE.Color("#2a4a7d"),
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.1,
    })
  );
  windowGroup.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: "#14171c", roughness: 0.5, metalness: 0.2 });
  const barV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 0.05), frameMat);
  windowGroup.add(barV);
  const barH = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.05, 0.05), frameMat);
  windowGroup.add(barH);
  group.add(windowGroup);

  // --------------------------------------------------------------- rug
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 2.5),
    new THREE.MeshStandardMaterial({
      map: fabricTexture(quality === "low" ? 128 : 256, { color: "#26221f" }),
      roughness: 0.95,
      metalness: 0,
    })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.rotation.z = 0.02;
  rug.position.set(0, 0.006, -0.4);
  rug.receiveShadow = true;
  group.add(rug);

  // ------------------------------------------------------- table + chairs
  const table = props.create("table", { quality });
  group.add(table.object);

  for (const sx of [-1, 1]) {
    const chair = props.create("chair", { quality });
    chair.object.position.set(0.42 * sx, 0, -1.26);
    group.add(chair.object);
  }

  // ------------------------------------------------------------- door
  const door = props.create("door", { quality });
  door.object.position.set(-1.9, 0, back + 0.02);
  group.add(door.object);

  // ------------------------------------------------------------- lamp
  const lamp = props.create("lamp", { quality });
  lamp.object.position.set(2.55, 0, -1.9);
  group.add(lamp.object);

  // ---------------------------------------------------------- positions
  const P = (x, z, rot = 0) => ({ pos: [x, 0, z], rot });
  const positions = {
    seatA: P(-0.42, -0.95, 0),
    seatB: P(0.42, -0.95, 0),
    center: P(0, 1.4, Math.PI),
    stageL: P(-0.45, 0.9, Math.PI / 2),
    stageR: P(0.45, 0.9, -Math.PI / 2),
    doorInside: P(-2.15, -2.9, Math.PI),
    doorway: P(-1.9, -4.9, 0),
    exit: P(-1.9, -5.6, 0),
    line1: P(-1.22, -2.4, 0),
    line2: P(-0.62, -2.62, 0),
    line3: P(0, -2.42, 0),
    line4: P(0.62, -2.62, 0),
    line5: P(1.22, -2.4, 0),
  };

  const anchors = {
    table: [0, 0.79, 0],
    door: [-1.7, 1.15, -3.2],
    lamp: [2.55, 1.45, -1.9],
    window: [3.35, 1.75, -0.9],
    stageMid: [0, 1.15, 0.9],
  };

  // table footprint, used by the engine's simple path routing
  const obstacles = [{ minX: -0.95, maxX: 0.95, minZ: -0.55, maxZ: 0.55 }];

  return {
    group,
    positions,
    anchors,
    obstacles,
    doors: { door },
    table,
    lamp,
    update(t) {
      lamp.update?.(t);
    },
  };
}
