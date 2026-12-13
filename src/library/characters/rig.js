/**
 * Humanoid rig helpers.
 *
 * Two things live here:
 *  1. `buildMannequinRig()` - a procedural, skinned-free humanoid built from
 *     bones (Object3D pivots) and capsule meshes. No external asset, fully
 *     recolorable, and its rest pose is arms-down so every action is a small
 *     set of bone rotations.
 *  2. `mapGltfBones()` - maps a rigged GLTF (Mixamo / Quaternius naming) onto
 *     the same bone names, so the same actions drive a downloaded model.
 *
 * Pose format: { boneName: [rx, ry, rz] } in DEGREES, plus optional rootY.
 * A pose is a pure value: the engine blends poses and applies them every frame,
 * so rendering at any time t is deterministic.
 */
import * as THREE from "three";
import { DEG } from "../../engine/util/easing.js";

export const BONE_NAMES = [
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  "shoulderL",
  "upperArmL",
  "forearmL",
  "handL",
  "shoulderR",
  "upperArmR",
  "forearmR",
  "handR",
  "thighL",
  "shinL",
  "footL",
  "thighR",
  "shinR",
  "footR",
];

/** Aliases used by common rigged models (Mixamo, Quaternius, Blender). */
const ALIASES = {
  hips: ["hips", "Hips", "pelvis", "Pelvis", "root"],
  spine: ["spine", "Spine"],
  chest: ["chest", "Chest", "spine1", "Spine1", "upperChest", "UpperChest"],
  neck: ["neck", "Neck"],
  head: ["head", "Head"],
  shoulderL: ["leftShoulder", "LeftShoulder", "shoulder.L", "shoulder_l"],
  upperArmL: ["leftArm", "LeftArm", "upper_arm.L", "upperarm_l", "arm.L"],
  forearmL: ["leftForeArm", "LeftForeArm", "forearm.L", "lowerarm_l"],
  handL: ["leftHand", "LeftHand", "hand.L"],
  shoulderR: ["rightShoulder", "RightShoulder", "shoulder.R", "shoulder_r"],
  upperArmR: ["rightArm", "RightArm", "upper_arm.R", "upperarm_r", "arm.R"],
  forearmR: ["rightForeArm", "RightForeArm", "forearm.R", "lowerarm_r"],
  handR: ["rightHand", "RightHand", "hand.R"],
  thighL: ["leftUpLeg", "LeftUpLeg", "thigh.L", "upperleg_l"],
  shinL: ["leftLeg", "LeftLeg", "shin.L", "lowerleg_l"],
  footL: ["leftFoot", "LeftFoot", "foot.L"],
  thighR: ["rightUpLeg", "RightUpLeg", "thigh.R", "upperleg_r"],
  shinR: ["rightLeg", "RightLeg", "shin.R", "lowerleg_r"],
  footR: ["rightFoot", "RightFoot", "foot.R"],
};

/** Find bones on a GLTF skeleton and return the engine bone map. */
export function mapGltfBones(root) {
  const byName = new Map();
  root.traverse((o) => {
    if (o.isBone || o.type === "Bone" || o.isObject3D) {
      const key = o.name.toLowerCase();
      if (!byName.has(key)) byName.set(key, o);
    }
  });
  const bones = {};
  for (const [bone, aliases] of Object.entries(ALIASES)) {
    for (const alias of aliases) {
      const found = byName.get(alias.toLowerCase());
      if (found) {
        bones[bone] = found;
        break;
      }
    }
  }
  return bones;
}

/** Reset + apply a pose to a bone map. Pure: same pose -> same rotations. */
export function applyPose(bones, pose = {}) {
  for (const name of BONE_NAMES) {
    const bone = bones[name];
    if (!bone) continue;
    bone.rotation.set(0, 0, 0);
  }
  for (const [name, rot] of Object.entries(pose)) {
    const bone = bones[name];
    if (!bone || !Array.isArray(rot)) continue;
    bone.rotation.set((rot[0] || 0) * DEG, (rot[1] || 0) * DEG, (rot[2] || 0) * DEG);
  }
}

const BODY_COLOR_CACHE = new Map();

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.02), Math.max(0, Math.min(1, hsl.l + amount)));
  return c;
}

function limbPart(radius, length, material, segments = 8) {
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.01, length), 3, segments);
  geo.translate(0, -length / 2, 0); // hang from the joint
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

function ball(radius, material, segments = 12) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, Math.max(6, segments / 2)), material);
  mesh.castShadow = true;
  return mesh;
}

function box(w, h, d, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Build the procedural mannequin.
 * Height in metres, feet on y=0, facing +Z when rotation.y = 0.
 */
export function buildMannequinRig({ color = "#c8c8c8", height = 1, segments = 8, torn = false } = {}) {
  const key = `${color}|${segments}|${torn ? "torn" : "clean"}`;
  let mats = BODY_COLOR_CACHE.get(key);
  if (!mats) {
    mats = {
      body: new THREE.MeshStandardMaterial({
        // torn = a dirty, rough outfit: darker, no sheen
        color: torn ? shade(color, -0.2).multiplyScalar(0.78) : shade(color, 0),
        roughness: torn ? 0.94 : 0.52,
        metalness: torn ? 0.0 : 0.06,
      }),
      joint: new THREE.MeshStandardMaterial({
        color: shade(color, -0.14).multiplyScalar(0.82),
        roughness: 0.42,
        metalness: 0.12,
      }),
      skin: new THREE.MeshStandardMaterial({
        color: torn ? shade(color, -0.02).multiplyScalar(0.86) : shade(color, 0.1),
        roughness: torn ? 0.8 : 0.6,
        metalness: 0.02,
      }),
    };
    BODY_COLOR_CACHE.set(key, mats);
  }

  const root = new THREE.Group();
  root.name = "mannequin";
  const body = new THREE.Group();
  body.scale.setScalar(height);
  root.add(body);

  const bones = {};

  // ------------------------------------------------------------- torso
  const hips = new THREE.Group();
  hips.position.y = 0.98;
  body.add(hips);
  bones.hips = hips;

  const pelvis = ball(0.138, mats.joint, segments + 2);
  pelvis.scale.set(1.05, 0.74, 0.82);
  hips.add(pelvis);

  const spine = new THREE.Group();
  spine.position.y = 0.09;
  hips.add(spine);
  bones.spine = spine;

  const torso = limbPart(0.15, 0.32, mats.body, segments); // hangs downward
  torso.rotation.x = Math.PI; // flip so the capsule grows upward
  torso.position.y = 0.32;
  spine.add(torso);

  const chest = new THREE.Group();
  chest.position.y = 0.31;
  spine.add(chest);
  bones.chest = chest;

  const ribcage = ball(0.158, mats.body, segments + 2);
  ribcage.scale.set(1.12, 0.8, 0.74);
  chest.add(ribcage);

  const neck = new THREE.Group();
  neck.position.y = 0.14;
  chest.add(neck);
  bones.neck = neck;

  const neckMesh = limbPart(0.055, 0.1, mats.skin, 8);
  neckMesh.rotation.x = Math.PI;
  neckMesh.position.y = 0.15;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.17;
  neck.add(head);
  bones.head = head;

  const skull = ball(0.102, mats.skin, segments + 4);
  skull.scale.set(0.94, 1.1, 1.0);
  skull.position.y = 0.1;
  head.add(skull);

  // Eyes give the mannequin a clear FRONT (characters face +Z at rotation 0).
  const eyeMat = new THREE.MeshStandardMaterial({ color: "#14161b", roughness: 0.25, metalness: 0.3 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 8, 6), eyeMat);
    eye.position.set(0.035 * sx, 0.115, 0.088);
    head.add(eye);
  }
  const browMat = new THREE.MeshStandardMaterial({ color: shade(color, -0.06), roughness: 0.6 });
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.008, 0.02), browMat);
  brow.position.set(0, 0.142, 0.088);
  head.add(brow);

  // ------------------------------------------------------------- arms
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.position.set(0.185 * s, 0.1, 0);
    chest.add(shoulder);
    bones[`shoulder${side}`] = shoulder;

    const upperArm = new THREE.Group();
    shoulder.add(upperArm);
    bones[`upperArm${side}`] = upperArm;
    upperArm.add(limbPart(0.052, 0.26, mats.body, segments));
    upperArm.add(ball(0.058, mats.joint, 8));

    const forearm = new THREE.Group();
    forearm.position.y = -0.29;
    upperArm.add(forearm);
    bones[`forearm${side}`] = forearm;
    forearm.add(limbPart(0.045, 0.23, mats.body, segments));
    forearm.add(ball(0.05, mats.joint, 8));

    const hand = new THREE.Group();
    hand.position.y = -0.26;
    forearm.add(hand);
    bones[`hand${side}`] = hand;
    const palm = box(0.055, 0.11, 0.085, mats.skin);
    palm.position.y = -0.05;
    hand.add(palm);
  }

  // ------------------------------------------------------------- legs
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const thigh = new THREE.Group();
    thigh.position.set(0.095 * s, -0.02, 0);
    hips.add(thigh);
    bones[`thigh${side}`] = thigh;
    thigh.add(limbPart(0.075, 0.44, mats.body, segments));
    thigh.add(ball(0.078, mats.joint, 8));

    const shin = new THREE.Group();
    shin.position.y = -0.46;
    thigh.add(shin);
    bones[`shin${side}`] = shin;
    shin.add(limbPart(0.058, 0.39, mats.body, segments));
    shin.add(ball(0.062, mats.joint, 8));

    const foot = new THREE.Group();
    foot.position.y = -0.42;
    shin.add(foot);
    bones[`foot${side}`] = foot;
    const shoe = box(0.095, 0.07, 0.22, mats.joint);
    shoe.position.set(0, 0.02, 0.05);
    foot.add(shoe);
  }

  for (const [name, bone] of Object.entries(bones)) bone.name = `bone_${name}`;

  return { root, bones, materials: mats, height };
}
