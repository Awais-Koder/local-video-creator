/**
 * SET "street" - a night road with lamps, signs and a lit door at the end.
 *
 * Why this set exists: the room and the cafe are interiors. A channel needs
 * places to tell other kinds of stories, so the engine can now put the same
 * characters, actions and camera moves on an open road.
 *
 * Everything is procedural (asphalt, concrete, brick and window textures are
 * drawn on a canvas), and the set owns the same NAMED POSITIONS and ANCHORS as
 * the other sets, so no script or action needs to know it is outside.
 *
 * Layout (characters face +Z at rotation 0, the camera starts on +Z):
 *   - the road runs along Z from z=+10 (near) to z=-24 (the end building)
 *   - sidewalks on both sides, kerbs, lane dashes, street lamps
 *   - two road signs at the fork (anchors: signSafe, signRisk)
 *   - buildings with lit windows on both sides
 *   - an end building with a door, reached by doorInside -> doorway -> exit
 */
import * as THREE from "three";
import { wallTexture } from "../../engine/util/textures.js";
import { props } from "../props/index.js";

export const id = "street";
export const meta = {
  id,
  label: "Night street: road, kerbs, lamps, two road signs, buildings, lit door at the end",
  params: ["weather: dry | rain"],
  positions: [
    "seatA",
    "seatB",
    "center",
    "stageL",
    "stageR",
    "doorInside",
    "doorway",
    "exit",
    "laneL",
    "laneR",
    "line1",
    "line2",
    "line3",
    "line4",
    "line5",
    "forkL",
    "forkR",
    "safeLane",
    "fallSpot",
    "doorLeft",
    "doorRight",
    "crowd1",
    "crowd2",
    "crowd3",
    "crowd4",
    "crowd5",
    "crowd6",
    "applause1",
    "applause2",
    "applause3",
    "applause4",
    "applause5",
    "applause6",
  ],
  anchors: ["door", "table", "lamp", "window", "stageMid", "signSafe", "signRisk"],
};

const ROAD = { half: 3.6, near: 10, far: -24, walk: 0.12 };
const WALK = { inner: 3.6, outer: 6.4 };

/** Grainy asphalt drawn on a canvas - no image files. */
function asphaltTexture(size = 512, { repeat = [3, 12], seed = 3 } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "#2b2f36";
  g.fillRect(0, 0, size, size);
  let s = seed * 9301;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 9000; i++) {
    const v = rnd();
    g.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.02 + rnd() * 0.06})`;
    g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // faint wet patches
  for (let i = 0; i < 14; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 20 + rnd() * 70;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, "rgba(120,150,190,0.10)");
    grd.addColorStop(1, "rgba(120,150,190,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A road sign: painted panel with readable text, on a steel post. */
function signPost({ text, color, bg, x, z }) {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: "#8b95a1", roughness: 0.45, metalness: 0.7 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.0, 12), steel);
  post.position.set(x, 1.5, z);
  post.castShadow = true;
  g.add(post);

  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = color;
  ctx.font = "900 108px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.82, 0.08),
    [
      steel,
      steel,
      steel,
      steel,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05, emissive: new THREE.Color(color), emissiveIntensity: 0.12 }),
      steel,
    ]
  );
  panel.position.set(x, 3.0, z);
  panel.castShadow = true;
  g.add(panel);
  return g;
}

/** A building block with rows of lit windows (emissive strips, no textures). */
function building({ x, z, w, d, h, lit = 0.4, seed = 1 }) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: "#1b1f27", roughness: 0.9, metalness: 0.05 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.set(x, h / 2, z);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  let s = seed * 7919;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const warm = new THREE.MeshStandardMaterial({
    color: "#ffd9a0",
    emissive: new THREE.Color("#ffca7a"),
    emissiveIntensity: 1.5,
    roughness: 0.6,
  });
  const cool = new THREE.MeshStandardMaterial({
    color: "#a8c8ff",
    emissive: new THREE.Color("#7fb0ff"),
    emissiveIntensity: 1.1,
    roughness: 0.6,
  });
  const floors = Math.max(1, Math.floor(h / 3));
  const cols = Math.max(1, Math.floor(w / 2.4));
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() > lit) continue;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.35), rnd() > 0.45 ? warm : cool);
      // face the road: buildings sit at |x| > road
      win.position.set(x + (x > 0 ? -w / 2 - 0.03 : w / 2 + 0.03), 1.9 + f * 3, z - d / 2 + 1.2 + c * 2.4);
      win.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(win);
    }
  }
  return g;
}

export function build({ quality = "medium", weather = "dry" } = {}) {
  const rain = weather === "rain";
  const drops = rain ? (quality === "low" ? 500 : 1400) : 0;
  const group = new THREE.Group();
  group.name = "set:street";
  const size = quality === "low" ? 256 : 512;
  const aniso = quality === "low" ? 1 : 4;

  // ---------------------------------------------------------------- ground
  const groundMat = new THREE.MeshStandardMaterial({ color: "#191d24", roughness: 0.95, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(46, 60), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.01, -7);
  ground.receiveShadow = true;
  group.add(ground);

  const roadTex = asphaltTexture(size, { repeat: [3, 12], seed: 5 });
  roadTex.anisotropy = aniso;
  const road = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD.half * 2, 0.06, ROAD.near - ROAD.far),
    new THREE.MeshStandardMaterial({
      map: roadTex,
      // wet asphalt is darker, smoother and reflects the lamps
      roughness: rain ? 0.24 : 0.72,
      metalness: rain ? 0.45 : 0.08,
      color: rain ? "#8f96a4" : "#ffffff",
    })
  );
  road.position.set(0, 0.03, (ROAD.near + ROAD.far) / 2);
  road.receiveShadow = true;
  group.add(road);

  // sidewalks + kerbs
  const walkMat = new THREE.MeshStandardMaterial({ color: "#3a3f48", roughness: rain ? 0.5 : 0.9, metalness: rain ? 0.2 : 0.02 });
  const kerbMat = new THREE.MeshStandardMaterial({ color: "#565c66", roughness: 0.75, metalness: 0.05 });
  for (const sx of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(WALK.outer - WALK.inner, 0.12, ROAD.near - ROAD.far), walkMat);
    walk.position.set(sx * (WALK.inner + WALK.outer) / 2, 0.06, (ROAD.near + ROAD.far) / 2);
    walk.receiveShadow = true;
    group.add(walk);

    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, ROAD.near - ROAD.far), kerbMat);
    kerb.position.set(sx * (WALK.inner + 0.08), 0.08, (ROAD.near + ROAD.far) / 2);
    kerb.receiveShadow = true;
    group.add(kerb);
  }

  // lane dashes
  const paint = new THREE.MeshStandardMaterial({ color: "#cfd6de", roughness: 0.6, emissive: new THREE.Color("#aab4c0"), emissiveIntensity: 0.08 });
  for (let z = ROAD.near - 4; z > ROAD.far + 3; z -= 3.2) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.01, 1.7), paint);
    dash.position.set(0, 0.065, z);
    group.add(dash);
  }

  // ----------------------------------------------------------------- rain
  // Straight streaks, not a fluid: at 720x1280 the eye only needs speed and
  // direction. Positions are a pure function of time, so any frame renders
  // the same rain, in any order.
  let rainMesh = null;
  let rainBase = null;
  if (rain) {
    const SPAN = 12; // metres of fall before a drop wraps around
    const baseY = new Float32Array(drops);
    const speed = new Float32Array(drops);
    const pos = new Float32Array(drops * 6); // 2 points per streak
    let s = 4242;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < drops; i++) {
      const x = (rnd() - 0.5) * 18;
      const z = 8 - rnd() * 34;
      baseY[i] = rnd() * SPAN;
      speed[i] = 9 + rnd() * 6;
      pos[i * 6 + 0] = x;
      pos[i * 6 + 1] = baseY[i];
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x + 0.03;
      pos[i * 6 + 4] = baseY[i] - 0.42;
      pos[i * 6 + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    rainMesh = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: "#b9d0f0", transparent: true, opacity: 0.5, depthWrite: false })
    );
    rainMesh.frustumCulled = false;
    rainBase = { geo, baseY, speed, span: SPAN };
    group.add(rainMesh);

    // low cold fog close to the road, so the rain has something to fall into
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 44),
      new THREE.MeshBasicMaterial({ color: "#6f8db8", transparent: true, opacity: 0.08, depthWrite: false })
    );
    mist.rotation.x = -Math.PI / 2;
    mist.position.set(0, 1.1, -8);
    group.add(mist);
  }

  // ---------------------------------------------------------------- lamps
  const steel = new THREE.MeshStandardMaterial({ color: "#8b95a1", roughness: 0.42, metalness: 0.75 });
  const globeMat = new THREE.MeshStandardMaterial({
    color: "#ffe6b8",
    emissive: new THREE.Color("#ffd79a"),
    emissiveIntensity: 2.4,
    roughness: 0.4,
  });
  let lampN = 0;
  for (const sx of [-1, 1]) {
    for (let z = 6; z > ROAD.far + 2; z -= 10) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.6, 12), steel);
      post.position.set(sx * (WALK.inner + 0.5), 2.3, z);
      post.castShadow = true;
      group.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), steel);
      arm.position.set(sx * (WALK.inner + 1.05), 4.55, z);
      group.add(arm);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), globeMat);
      globe.position.set(sx * (WALK.inner + 1.6), 4.45, z);
      group.add(globe);
      // a few real lights: enough to read the road, still cheap to render
      if (lampN < 5) {
        const light = new THREE.PointLight(0xffc98a, 3.2, 18, 2);
        light.position.copy(globe.position);
        group.add(light);
        lampN++;
      }
    }
  }

  // cold moonlight over the whole street: the room's key light is tuned for a
  // 7 m room, so an open road needs its own broad light or it renders black.
  const moon = new THREE.DirectionalLight(0x9fb8e8, 0.85);
  moon.position.set(-9, 18, 8);
  moon.target.position.set(0, 0, -14);
  group.add(moon);
  group.add(moon.target);
  const bounce = new THREE.HemisphereLight(0x5b6f96, 0x20242c, 0.8);
  group.add(bounce);

  // ---------------------------------------------------------------- signs
  group.add(signPost({ text: "SAFE", color: "#8dffb4", bg: "#0d2a18", x: -4.5, z: -9 }));
  group.add(signPost({ text: "RISK", color: "#ff9a8d", bg: "#2a0f0d", x: 4.5, z: -9 }));

  // ------------------------------------------------------------ buildings
  group.add(building({ x: -9.5, z: -2, w: 6, d: 14, h: 11, lit: 0.45, seed: 2 }));
  group.add(building({ x: 9.5, z: 2, w: 6, d: 16, h: 13, lit: 0.4, seed: 7 }));
  group.add(building({ x: -9.5, z: -15, w: 6, d: 12, h: 9, lit: 0.35, seed: 11 }));
  group.add(building({ x: 9.5, z: -16, w: 6, d: 14, h: 12, lit: 0.5, seed: 13 }));

  // the end building: the door is the finish line of the street
  group.add(building({ x: 0, z: -26.5, w: 26, d: 6, h: 14, lit: 0.3, seed: 17 }));

  // ---------------------------------------------------------------- door
  const door = props.create("door", { quality });
  door.object.position.set(0, 0, -19.55);
  group.add(door.object);

  // warm light behind the door frame so it reads as "the way out"
  const doorGlow = new THREE.PointLight(0xffd9a0, 1.6, 7, 2);
  doorGlow.position.set(0, 2.0, -19.0);
  group.add(doorGlow);
  const lampMat = new THREE.MeshStandardMaterial({
    color: "#ffe9c2",
    emissive: new THREE.Color("#ffdc9e"),
    emissiveIntensity: 2.0,
    roughness: 0.5,
  });
  const doorLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), lampMat);
  doorLamp.position.set(0, 2.55, -19.6);
  group.add(doorLamp);

  // ------------------------------------------------------------- bench
  // small seating bench on the right sidewalk, the street's "table"
  const benchMat = new THREE.MeshStandardMaterial({ color: "#6b4a2f", roughness: 0.7, metalness: 0.05 });
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 2.0), benchMat);
  benchTop.position.set(5.0, 0.55, 2.3);
  benchTop.castShadow = true;
  group.add(benchTop);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 2.0), benchMat);
  backRest.position.set(5.28, 0.78, 2.3);
  backRest.castShadow = true;
  group.add(backRest);
  for (const dz of [-0.8, 0.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.07), steel);
    leg.position.set(5.0, 0.27, 2.3 + dz);
    group.add(leg);
  }

  // a brick wall texture on the end building, so the door has a face
  const brick = wallTexture(size, { hue: 18, light: 12, repeat: [8, 3], seed: 21 });
  brick.anisotropy = aniso;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 14),
    new THREE.MeshStandardMaterial({ map: brick, roughness: 0.92, metalness: 0 })
  );
  face.position.set(0, 7, -23.45);
  face.receiveShadow = true;
  group.add(face);

  // ---------------------------------------------------------- positions
  const P = (x, z, rot = 0) => ({ pos: [x, ROAD.walk, z], rot });
  const onRoad = (x, z, rot = 0) => ({ pos: [x, 0, z], rot });
  const positions = {
    seatA: P(4.85, 1.85, -Math.PI / 2),
    seatB: P(4.85, 2.75, -Math.PI / 2),
    center: onRoad(0, -2, 0),
    stageL: onRoad(-1.5, -6, 0),
    stageR: onRoad(1.5, -6, 0),
    laneL: onRoad(-2.2, 1.5, 0),
    laneR: onRoad(2.2, 1.5, 0),
    doorInside: onRoad(0, -18.0, 0),
    doorway: onRoad(0, -19.2, 0),
    exit: onRoad(0, -21.2, 0),
    line1: onRoad(-1.3, -12.6, 0),
    line2: onRoad(-0.65, -13.0, 0),
    line3: onRoad(0, -12.4, 0),
    line4: onRoad(0.65, -13.0, 0),
    line5: onRoad(1.3, -12.6, 0),
    forkL: onRoad(-2.4, -8.6, 0),
    forkR: onRoad(2.4, -8.6, 0),
    safeLane: P(-5.0, -13.0, Math.PI),
    fallSpot: onRoad(0.35, -12.4, 0),
    doorLeft: onRoad(-0.75, -18.0, 0),
    doorRight: onRoad(0.75, -18.0, 0),
    crowd1: onRoad(-2.2, -7.6, 0),
    crowd2: onRoad(-3.0, -8.2, 0),
    crowd3: onRoad(-1.4, -8.0, 0),
    crowd4: onRoad(-3.7, -8.9, 0),
    crowd5: onRoad(-1.9, -8.7, 0),
    crowd6: onRoad(-2.8, -9.3, 0),
    // the applause rows stand outside the door light, facing the camera, so
    // they never walk through the two actors
    applause1: onRoad(-2.2, -20.2, 0),
    applause2: onRoad(2.2, -20.2, 0),
    applause3: onRoad(-2.2, -21.0, 0),
    applause4: onRoad(2.2, -21.0, 0),
    applause5: onRoad(-3.4, -20.6, 0),
    applause6: onRoad(3.4, -20.6, 0),
  };

  const anchors = {
    door: [0, 1.3, -19.5],
    table: [5.0, 0.62, 2.3],
    lamp: [-5.2, 4.45, -4],
    window: [6.4, 3.2, -3],
    stageMid: [0, 1.15, -6],
    signSafe: [-4.5, 3.0, -9],
    signRisk: [4.5, 3.0, -9],
  };

  const obstacles = [
    { minX: -0.8, maxX: -0.0, minZ: -20.4, maxZ: -19.2, top: 2.1 },
    { minX: 4.5, maxX: 5.6, minZ: 1.2, maxZ: 3.4, top: 0.62 },
  ];

  return {
    group,
    positions,
    anchors,
    obstacles,
    doors: { door },
    update(time) {
      if (!rainBase) return;
      const { geo, baseY, speed, span } = rainBase;
      const arr = geo.attributes.position.array;
      for (let i = 0; i < drops; i++) {
        const fall = ((baseY[i] - time * speed[i]) % span + span) % span;
        arr[i * 6 + 1] = fall + 1.4;
        arr[i * 6 + 4] = fall + 1.4 - 0.42;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
