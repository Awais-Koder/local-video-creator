/**
 * SET "tiny" - one small rented room: one table, one chair, one mattress.
 *
 * Made for the "One Chair. Two Dreams." reel. Two dressings live in the same
 * geometry: a poor night room, and the same space one year later as a small
 * bright office. The script switches with `"officeAt": 46` (seconds), so one
 * film can hold both without a set change the engine cannot do.
 *
 * Positions and anchors use the same names as the other sets, so actions,
 * camera moves and the mock writer keep working.
 */
import * as THREE from "three";
import { woodTexture, wallTexture, fabricTexture } from "../../engine/util/textures.js";
import { props } from "../props/index.js";

export const id = "tiny";
export const meta = {
  id,
  label: "Tiny rented room with one chair, re-dressable as a small office",
  params: ["officeAt (seconds)"],
  positions: [
    "seatA",
    "seatB",
    "floorSeat",
    "mattress",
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
    "trophyStand",
    "officeWalk",
  ],
  anchors: ["table", "door", "window", "stageMid", "calendar", "note", "chairOld", "trophy", "lamp"],
};

// The box runs well past the furniture so a wide portrait shot keeps the
// camera inside the room instead of looking at it like a doll's house.
const ROOM = { minX: -3.2, maxX: 3.2, minZ: -4.6, maxZ: 12.0, height: 2.9 };

/** Glass with rain streaks, drawn once on a canvas. */
function rainGlassTexture(size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, size);
  grd.addColorStop(0, "#16233a");
  grd.addColorStop(1, "#0d1726");
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  let s = 991;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  g.strokeStyle = "rgba(170,205,255,0.35)";
  g.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 6 + rnd() * 28;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 1.5, y + len);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function build({ quality = "medium", officeAt = null } = {}) {
  const group = new THREE.Group();
  group.name = "set:tiny";
  const size = quality === "low" ? 256 : 512;
  const aniso = quality === "low" ? 1 : 4;
  const W = ROOM.maxX - ROOM.minX;
  const D = ROOM.maxZ - ROOM.minZ;
  const cz = (ROOM.minZ + ROOM.maxZ) / 2;
  const back = ROOM.minZ;

  // ------------------------------------------------------------- shell
  const floorTex = woodTexture(size, { repeat: [4, 5], seed: 31 });
  floorTex.anisotropy = aniso;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6, metalness: 0.04 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, cz);
  floor.receiveShadow = true;
  group.add(floor);

  const wallTex = wallTexture(size, { hue: 30, light: 17, repeat: [2, 2], seed: 44 });
  wallTex.anisotropy = aniso;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.94, metalness: 0 });
  const wall = (w, h, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const doorL = -2.9;
  const doorR = -1.9;
  const doorTop = 2.05;
  wall(doorL - ROOM.minX, ROOM.height, (ROOM.minX + doorL) / 2, ROOM.height / 2, back);
  wall(ROOM.maxX - doorR, ROOM.height, (doorR + ROOM.maxX) / 2, ROOM.height / 2, back);
  wall(doorR - doorL, ROOM.height - doorTop, (doorL + doorR) / 2, (ROOM.height + doorTop) / 2, back);
  wall(D, ROOM.height, ROOM.minX, ROOM.height / 2, cz, Math.PI / 2);
  wall(D, ROOM.height, ROOM.maxX, ROOM.height / 2, cz, -Math.PI / 2);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: "#1d1f25", roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, ROOM.height, cz);
  group.add(ceiling);

  // ------------------------------------------------------------ window
  const windowGroup = new THREE.Group();
  windowGroup.position.set(ROOM.maxX - 0.03, 1.7, -1.4);
  windowGroup.rotation.y = -Math.PI / 2;
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.1),
    new THREE.MeshStandardMaterial({
      map: rainGlassTexture(size),
      emissive: new THREE.Color("#2b4a78"),
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.15,
    })
  );
  windowGroup.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: "#11141a", roughness: 0.5, metalness: 0.2 });
  windowGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.14, 0.05), frameMat));
  windowGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.05), frameMat));
  group.add(windowGroup);

  // ------------------------------------------------------- poor dressing
  const poor = new THREE.Group();
  poor.name = "dressing:poor";
  group.add(poor);

  const table = props.create("table", { quality, params: { width: 1.6, depth: 0.8, height: 0.74 } });
  table.object.position.set(0, 0, -3.2);
  poor.add(table.object);

  const oldChair = props.create("chair", { quality, params: { broken: true } });
  oldChair.object.position.set(0.1, 0, -2.6);
  oldChair.object.rotation.y = Math.PI;
  poor.add(oldChair.object);

  const laptop = props.create("laptop", { quality, params: { accent: "#69b8ff", mode: "code" } });
  laptop.object.position.set(0.1, 0.74, -3.12);
  laptop.object.rotation.y = Math.PI;
  poor.add(laptop.object);

  const mattress = props.create("mattress", { quality, params: { color: "#3d424e" } });
  mattress.object.position.set(-2.0, 0, -1.1);
  poor.add(mattress.object);

  const calendar = props.create("calendar", { quality, params: { month: "MARCH" } });
  calendar.object.position.set(2.35, 1.95, back + 0.02);
  poor.add(calendar.object);

  const note = props.create("wallNote", { quality });
  note.object.position.set(0.45, 1.75, back + 0.02);
  poor.add(note.object);

  // the door stays in both dressings
  const door = props.create("door", { quality });
  door.object.position.set(-2.4, 0, back + 0.02);
  group.add(door.object);

  const lamp = props.create("lamp", { quality });
  lamp.object.position.set(-2.95, 0, -3.9);
  poor.add(lamp.object);

  // ----------------------------------------------------- office dressing
  const office = new THREE.Group();
  office.name = "dressing:office";
  office.visible = false;
  group.add(office);

  // two desks per side, one clear aisle down the middle
  const deskSpots = [
    [-2.1, 0.35, -0.3],
    [2.1, 0.3, -0.35],
    [-2.1, 1.95, 0.2],
    [2.1, 1.9, 0.25],
  ];
  for (const [x, z, ry] of deskSpots) {
    const desk = props.create("table", { quality, params: { width: 1.2, depth: 0.7, height: 0.74 } });
    desk.object.position.set(x, 0, z);
    desk.object.rotation.y = ry;
    office.add(desk.object);

    const chair = props.create("chair", { quality });
    chair.object.position.set(x - 0.1, 0, z + 0.75);
    chair.object.rotation.y = ry + Math.PI;
    office.add(chair.object);
  }

  // the original table stays in the office: it is where the story started
  const officeTable = props.create("table", { quality, params: { width: 1.6, depth: 0.8, height: 0.74 } });
  officeTable.object.position.set(0, 0, -3.2);
  office.add(officeTable.object);

  const officeChair = props.create("chair", { quality });
  officeChair.object.position.set(0.1, 0, -2.6);
  officeChair.object.rotation.y = Math.PI;
  office.add(officeChair.object);

  const officeLaptop = props.create("laptop", { quality, params: { accent: "#7fd4a8", mode: "chart" } });
  officeLaptop.object.position.set(0.0, 0.74, -3.12);
  officeLaptop.object.rotation.y = 0.05;
  office.add(officeLaptop.object);

  for (const [x, z] of [
    [-2.85, -1.4],
    [2.85, -1.5],
  ]) {
    const plant = props.create("plant", { quality });
    plant.object.position.set(x, 0, z);
    office.add(plant.object);
  }

  // the old broken chair, kept like a trophy on a low stand in the corner
  const stand = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.55, 0.62),
    new THREE.MeshStandardMaterial({ color: "#2a2c31", roughness: 0.55, metalness: 0.15 })
  );
  stand.position.set(-2.55, 0.275, -4.05);
  stand.castShadow = true;
  stand.receiveShadow = true;
  office.add(stand);

  const trophyChair = props.create("chair", { quality, params: { broken: true } });
  trophyChair.object.position.set(-2.55, 0.55, -4.05);
  trophyChair.object.rotation.y = 0.35;
  trophyChair.object.scale.setScalar(0.9);
  office.add(trophyChair.object);

  // ---------------------------------------------------------- positions
  const P = (x, z, rot = 0) => ({ pos: [x, 0, z], rot });
  const positions = {
    seatA: P(0.1, -2.6, Math.PI),
    seatB: P(-0.62, -2.6, Math.PI),
    floorSeat: P(1.05, -2.55, Math.PI * 0.9),
    mattress: P(-2.0, -1.1, Math.PI / 2),
    center: P(0, 0.9, Math.PI),
    stageL: P(-0.95, -1.9, 0),
    stageR: P(0.95, -1.9, 0),
    doorInside: P(-2.4, -3.9, Math.PI),
    doorway: P(-2.4, -5.2, 0),
    exit: P(-2.4, -6.0, 0),
    line1: P(-1.2, -2.1, Math.PI),
    line2: P(-0.6, -2.15, Math.PI),
    line3: P(0, -2.1, Math.PI),
    line4: P(0.6, -2.15, Math.PI),
    line5: P(-1.0, 0.55, Math.PI),
    trophyStand: P(-1.7, -3.5, Math.PI * 0.75),
    officeWalk: P(1.0, 0.9, Math.PI),
  };

  const anchors = {
    table: [0, 0.79, -3.2],
    door: [-2.4, 1.1, -4.55],
    window: [ROOM.maxX - 0.1, 1.7, -1.4],
    stageMid: [0, 1.15, -1.1],
    calendar: [2.35, 1.95, back + 0.05],
    note: [0.45, 1.75, back + 0.05],
    chairOld: [0.1, 0.95, -2.6],
    trophy: [-2.55, 0.95, -4.05],
    lamp: [-2.95, 1.4, -3.9],
  };

  const obstacles = [
    { minX: -0.9, maxX: 0.9, minZ: -3.65, maxZ: -2.75 },
    // office desks (harmless when the poor dressing is on: empty floor)
    { minX: -2.8, maxX: -1.4, minZ: -0.1, maxZ: 0.8 },
    { minX: 1.4, maxX: 2.8, minZ: -0.15, maxZ: 0.75 },
    { minX: -2.8, maxX: -1.4, minZ: 1.5, maxZ: 2.4 },
    { minX: 1.4, maxX: 2.8, minZ: 1.45, maxZ: 2.35 },
  ];

  // office dressing swaps in when the story says so; before that, the room is poor
  const switchAt = Number.isFinite(Number(officeAt)) ? Number(officeAt) : null;
  let officeOn = false;

  return {
    group,
    positions,
    anchors,
    obstacles,
    doors: { door },
    table,
    lamp,
    get isOffice() {
      return officeOn;
    },
    update(t) {
      lamp.update?.(t);
      if (switchAt === null) return;
      const on = t >= switchAt;
      if (on !== officeOn) {
        officeOn = on;
        office.visible = on;
        poor.visible = !on;
        // the office is lit by the sky beats; the poor room keeps its lamp
      }
    },
  };
}
