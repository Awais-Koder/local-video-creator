/**
 * Camera rig.
 *
 * A pose is { tx, ty, tz, dist, az, el, fov } - plain numbers, so GSAP tweens it.
 * renderAt() converts the pose to a position each frame and adds a tiny
 * deterministic "handheld" drift so shots do not feel like a locked tripod.
 */
import * as THREE from "three";
import { DEFAULT_POSE } from "../library/cameras/moves.js";

export function createCameraRig({ width, height, obstacles = [] } = {}) {
  const camera = new THREE.PerspectiveCamera(DEFAULT_POSE.fov, width / height, 0.1, 60);
  camera.position.set(0, 1.6, 4.2);
  const blockers = Array.isArray(obstacles) ? obstacles : [];

  const target = new THREE.Vector3();

  return {
    camera,
    pose: { ...DEFAULT_POSE },
    target,
    apply(pose, time = 0, drift = true) {
      const az = pose.az + (drift ? Math.sin(time * 0.31) * 0.0055 : 0);
      const el = pose.el + (drift ? Math.sin(time * 0.23 + 1.2) * 0.0035 : 0);
      const ce = Math.cos(el);
      const px = pose.tx + pose.dist * Math.sin(az) * ce;
      let py = pose.ty + pose.dist * Math.sin(el);
      const pz = pose.tz + pose.dist * Math.cos(az) * ce;

      // Keep the lens out of the furniture: a close shot of someone at a table
      // must not end up inside the table. If the camera sits inside a blocker
      // footprint, it rides just above the top instead.
      for (const o of blockers) {
        if (px > o.minX && px < o.maxX && pz > o.minZ && pz < o.maxZ) {
          const top = Number.isFinite(o.top) ? o.top : 0.82;
          if (py < top + 0.22) py = top + 0.22;
        }
      }

      camera.position.set(px, py, pz);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      target.set(pose.tx, pose.ty, pose.tz);
      camera.lookAt(target);
      return camera;
    },
    /** Yaw from a character to the camera, for the lookAtCamera action. */
    yawFrom(position, rotY) {
      const dx = camera.position.x - position.x;
      const dz = camera.position.z - position.z;
      // characters face +Z at rotation 0; bring the angle into their local space
      return Math.atan2(dx, dz) - rotY;
    },
  };
}
