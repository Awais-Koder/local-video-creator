/**
 * SET "cafe" - a bright daytime cafe.
 *
 * A second set, built the same way as the room: procedural geometry, named
 * positions and anchors, no per-video code. It exists so the engine is not a
 * one-set engine: a different channel can look completely different while the
 * script format stays the same.
 *
 * Layout (camera starts on +Z, characters face +Z at rotation 0):
 *   - counter along the back wall, with an espresso machine and a pastry case
 *   - three round tables with stools, the main one at the centre
 *   - a window wall on the right with daylight
 *   - pendant lamps, plants, a chalkboard menu
 */
import * as THREE from "three";
import { woodTexture, wallTexture } from "../../engine/util/textures.js";

export const id = "cafe";
export const meta = {
  id,
  label: "Bright daytime cafe: counter, tables, window daylight, pendant lamps",
  positions: [
    "seatA",
    "seatB",
    "seatC",
    "center",
    "counter",
    "stageL",
    "stageR",
    "door",
    "line1",
    "line2",
    "line3",
    "line4",
    "line5",
  ],
  anchors: ["table", "table2", "counter", "machine", "window", "chalkboard", "stageMid"],
};

const ROOM = { minX: -3.9, maxX: 3.9, minZ: -4.4, maxZ: 5.6, height: 3.2 };

export function build({ quality = "medium" } = {}) {
  const group = new THREE.Group();
  group.name = "set:cafe";
  const size = quality === "low" ? 256 : 512;
  const aniso = quality === "low" ? 1 : 4;
  const cast = quality !== "low";

  const W = ROOM.maxX - ROOM.minX;
  const D = ROOM.maxZ - ROOM.minZ;
  const cx = (ROOM.minX + ROOM.maxX) / 2;
  const cz = (ROOM.minZ + ROOM.maxZ) / 2;
  const back = ROOM.minZ;

  const box = (w, h, d, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // ------------------------------------------------------------- floor
  const floorTex = woodTexture(size, { repeat: [5, 7], seed: 61, dark: -0.18 });
  floorTex.anisotropy = aniso;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62, metalness: 0.04 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = true;
  group.add(floor);

  // ------------------------------------------------------------- walls
  const wallTex = wallTexture(size, { hue: 36, light: 62, repeat: [3, 2], seed: 12 });
  wallTex.anisotropy = aniso;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, metalness: 0 });
  const wall = (w, h, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  wall(W, ROOM.height, cx, ROOM.height / 2, back); // back
  wall(D, ROOM.height, ROOM.minX, ROOM.height / 2, cz, Math.PI / 2); // left

  // ceiling, open at the front
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: "#e6ded2", roughness: 0.96 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, ROOM.height, cz);
  group.add(ceiling);

  // --------------------------------------------------- window wall (right)
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#dbe9f4",
    emissive: new THREE.Color("#cfe6f7"),
    emissiveIntensity: 1.5,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.92,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: "#2a2620", roughness: 0.5, metalness: 0.25 });

  const winW = 6.4;
  const winH = 2.1;
  const winZ = 0.4;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), glassMat);
  glass.position.set(ROOM.maxX - 0.02, 1.45, winZ);
  glass.rotation.y = -Math.PI / 2;
  group.add(glass);

  // mullions
  for (let i = 0; i <= 4; i++) {
    const z = winZ - winW / 2 + (winW / 4) * i;
    box(0.08, winH, 0.09, frameMat, ROOM.maxX - 0.04, 1.45, z, 0);
  }
  box(0.1, 0.09, winW, frameMat, ROOM.maxX - 0.04, 1.45, winZ, 0);
  box(0.12, 0.16, winW + 0.1, frameMat, ROOM.maxX - 0.04, 2.52, winZ, 0);
  box(0.12, 0.16, winW + 0.1, frameMat, ROOM.maxX - 0.04, 0.38, winZ, 0);
  // wall above and below the window
  wall(D, ROOM.height - winH - 0.42, ROOM.maxX, (ROOM.height + 2.52) / 2, cz, -Math.PI / 2);

  // -------------------------------------------------------------- counter
  const counterMat = new THREE.MeshStandardMaterial({ color: "#2f4034", roughness: 0.55, metalness: 0.12 });
  const counterTop = new THREE.MeshStandardMaterial({ color: "#d9d2c6", roughness: 0.35, metalness: 0.1 });
  const counterW = 4.2;
  const counterD = 1.05;
  const counterH = 1.02;
  const counterZ = back + counterD / 2 + 0.02;
  box(counterW, counterH, counterD, counterMat, -0.9, counterH / 2, counterZ);
  box(counterW + 0.14, 0.08, counterD + 0.12, counterTop, -0.9, counterH + 0.04, counterZ);
  // kick plate + two shelves behind
  box(counterW, 0.12, counterD - 0.1, new THREE.MeshStandardMaterial({ color: "#1b1d19", roughness: 0.8 }), -0.9, 0.06, counterZ);
  for (let s = 0; s < 2; s++) {
    box(counterW - 0.4, 0.05, 0.34, counterTop, -0.9, 1.45 + s * 0.5, back + 0.2);
  }

  // espresso machine
  const machineMat = new THREE.MeshStandardMaterial({ color: "#8d1f1c", roughness: 0.28, metalness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: "#b8bcc0", roughness: 0.3, metalness: 0.85 });
  const machineX = -2.0;
  const machineY = counterH + 0.08;
  box(1.4, 0.62, 0.62, machineMat, machineX, machineY + 0.34, counterZ - 0.08);
  box(1.44, 0.12, 0.66, steel, machineX, machineY + 0.68, counterZ - 0.08);
  for (const gx of [-0.36, 0.36]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 16), steel);
    head.position.set(machineX + gx, machineY + 0.02, counterZ + 0.2);
    head.castShadow = cast;
    group.add(head);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), steel);
    handle.position.set(machineX + gx, machineY - 0.04, counterZ + 0.36);
    group.add(handle);
  }
  // steam wand
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), steel);
  wand.position.set(machineX + 0.78, machineY + 0.18, counterZ + 0.12);
  wand.rotation.z = 0.35;
  group.add(wand);

  // pastry case (glass box with shelves)
  const glassBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.55, 0.55),
    new THREE.MeshStandardMaterial({ color: "#eaf3f8", roughness: 0.05, metalness: 0.05, transparent: true, opacity: 0.35 })
  );
  glassBox.position.set(0.3, counterH + 0.4, counterZ - 0.12);
  group.add(glassBox);
  const pastry = new THREE.MeshStandardMaterial({ color: "#c98b4b", roughness: 0.7 });
  for (let i = 0; i < 4; i++) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), pastry);
    bun.scale.set(1, 0.7, 1);
    bun.position.set(0.3 - 0.36 + i * 0.24, counterH + 0.24, counterZ - 0.12);
    group.add(bun);
  }

  // --------------------------------------------------------------- tables
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTexture(size, { repeat: [2, 2], seed: 33 }),
    roughness: 0.55,
    metalness: 0.05,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: "#2b2b2b", roughness: 0.45, metalness: 0.7 });

  const roundTable = (x, z, radius = 0.62) => {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.06, 32), woodMat);
    top.position.y = 0.75;
    top.castShadow = cast;
    top.receiveShadow = true;
    g.add(top);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 12), metalMat);
    stem.position.y = 0.37;
    g.add(stem);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 24), metalMat);
    foot.position.y = 0.02;
    g.add(foot);
    g.position.set(x, 0, z);
    group.add(g);
    return g;
  };

  const tablePos = { x: 0, z: 0.1 };
  roundTable(tablePos.x, tablePos.z, 0.66);
  roundTable(-2.15, 1.5, 0.58);
  roundTable(1.85, 2.1, 0.58);

  // stools (simple, sturdy, one per side of the main table)
  const stool = (x, z) => {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.07, 20), woodMat);
    seat.position.set(x, 0.66, z);
    seat.castShadow = cast;
    group.add(seat);
    for (const [dx, dz] of [
      [0.14, 0.14],
      [-0.14, 0.14],
      [0.14, -0.14],
      [-0.14, -0.14],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 8), metalMat);
      leg.position.set(x + dx * 0.9, 0.33, z + dz * 0.9);
      group.add(leg);
    }
  };
  stool(-0.72, 1.02);
  stool(0.72, 1.02);
  stool(-0.72, -0.86);
  stool(0.72, -0.86);
  stool(-2.75, 1.9);
  stool(-1.55, 1.05);

  // ---------------------------------------------------------- pendant lamps
  const shadeMat = new THREE.MeshStandardMaterial({
    color: "#f3e6cf",
    emissive: new THREE.Color("#ffd9a6"),
    emissiveIntensity: 0.9,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const pendant = (x, z, y = 2.1) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, ROOM.height - y, 6), metalMat);
    cord.position.set(x, (ROOM.height + y) / 2, z);
    group.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.2, 20, 1, true), shadeMat);
    shade.position.set(x, y, z);
    shade.rotation.x = Math.PI;
    group.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
    bulb.position.set(x, y - 0.1, z);
    group.add(bulb);
  };
  pendant(0, 0.1);
  pendant(-2.15, 1.5);
  pendant(1.85, 2.1);

  // lights: two warm pendants over the room, one big cool window fill
  const p1 = new THREE.PointLight(new THREE.Color("#ffd3a0"), 12, 7, 2);
  p1.position.set(0, 2.0, 0.1);
  p1.castShadow = cast;
  if (p1.castShadow) {
    p1.shadow.mapSize.set(quality === "high" ? 1024 : 512, quality === "high" ? 1024 : 512);
    p1.shadow.bias = -0.003;
    p1.shadow.camera.near = 0.2;
    p1.shadow.camera.far = 8;
  }
  group.add(p1);

  const p2 = new THREE.PointLight(new THREE.Color("#ffd3a0"), 9, 6, 2);
  p2.position.set(-2.15, 2.0, 1.5);
  group.add(p2);

  const daylight = new THREE.DirectionalLight(new THREE.Color("#dcecff"), 1.5);
  daylight.position.set(6.5, 3.4, 0.4);
  daylight.target.position.set(0, 1.0, 0.4);
  group.add(daylight);
  group.add(daylight.target);

  // ---------------------------------------------------------- chalkboard
  box(
    2.1,
    1.15,
    0.06,
    new THREE.MeshStandardMaterial({ color: "#1f2b26", roughness: 0.95 }),
    2.5,
    1.85,
    back + 0.05
  );
  for (let i = 0; i < 5; i++) {
    const lineMat = new THREE.MeshBasicMaterial({ color: "#e8e3d2" });
    const len = 1.4 - (i % 2) * 0.45;
    const chalk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.01), lineMat);
    chalk.position.set(2.5 - 0.15 + (1.4 - len) / 2 - 0.6, 2.24 - i * 0.19, back + 0.09);
    group.add(chalk);
  }

  // --------------------------------------------------------------- plants
  const potMat = new THREE.MeshStandardMaterial({ color: "#9c5a3c", roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: "#2f6b3f", roughness: 0.75 });
  const plant = (x, z, scale = 1) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.34, 16), potMat);
    pot.position.set(x, 0.17 * scale, z);
    pot.scale.setScalar(scale);
    pot.castShadow = cast;
    group.add(pot);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), leafMat);
      leaf.scale.set(1, 0.42, 1.7);
      leaf.position.set(x + Math.cos(a) * 0.16 * scale, (0.44 + (i % 3) * 0.1) * scale, z + Math.sin(a) * 0.16 * scale);
      leaf.rotation.y = a;
      leaf.rotation.z = 0.5;
      group.add(leaf);
    }
  };
  plant(3.3, 4.6);
  plant(-3.4, 3.9);
  plant(3.2, -1.6, 1.3);

  // ------------------------------------------------------------- positions
  const P = (x, z, rot = 0) => ({ pos: [x, 0, z], rot });
  const positions = {
    seatA: P(-0.5, 1.0, Math.PI),
    seatB: P(0.5, 1.0, Math.PI),
    seatC: P(-2.75, 2.3, Math.PI),
    center: P(0, 2.4, Math.PI),
    counter: P(-0.9, -2.6, 0),
    stageL: P(-1.5, 2.0, Math.PI / 2),
    stageR: P(1.5, 2.0, -Math.PI / 2),
    door: P(2.9, 4.9, Math.PI),
    line1: P(-1.3, 1.8, Math.PI),
    line2: P(-0.65, 2.0, Math.PI),
    line3: P(0, 2.2, Math.PI),
    line4: P(0.65, 2.0, Math.PI),
    line5: P(1.3, 1.8, Math.PI),
  };

  const anchors = {
    table: [0, 0.78, 0.1],
    table2: [-2.15, 0.78, 1.5],
    counter: [-0.9, 1.06, counterZ],
    machine: [machineX, 1.4, counterZ - 0.08],
    window: [ROOM.maxX - 0.1, 1.5, winZ],
    chalkboard: [2.5, 1.85, back + 0.1],
    stageMid: [0, 1.15, 2.2],
  };

  // footprints the collider and path router use ("top" = height to ride over)
  const obstacles = [
    { minX: -3.0, maxX: 1.2, minZ: back, maxZ: back + 1.1, top: 1.1 }, // counter
    { minX: -0.66, maxX: 0.66, minZ: -0.56, maxZ: 0.76, top: 0.8 }, // main table
    { minX: -2.73, maxX: -1.57, minZ: 0.92, maxZ: 2.08, top: 0.8 },
    { minX: 1.27, maxX: 2.43, minZ: 1.52, maxZ: 2.68, top: 0.8 },
  ];

  return {
    group,
    positions,
    anchors,
    obstacles,
    doors: {},
    update() {},
  };
}
