/**
 * Lighting rig. Warm practical in the room, cool window light, and one
 * spotlight used for the finale beat.
 *
 * Shadow budget: only the key light casts shadows (plus the lamp on medium/high).
 */
import * as THREE from "three";

export function createLights(scene, { quality }) {
  const group = new THREE.Group();
  group.name = "lights";

  const hemi = new THREE.HemisphereLight(0x3a4a6b, 0x16110c, 0.7);
  group.add(hemi);

  const ambient = new THREE.AmbientLight(0xffffff, 0.06);
  group.add(ambient);

  // KEY: warm, from the lamp side, casts the main soft shadows
  const key = new THREE.DirectionalLight(0xffd2a1, 2.0);
  key.position.set(2.6, 3.4, 2.2);
  key.target.position.set(0, 0.9, -1);
  key.castShadow = quality.shadows;
  key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -4.5;
  key.shadow.camera.right = 4.5;
  key.shadow.camera.top = 4.5;
  key.shadow.camera.bottom = -4.5;
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 0.02;
  group.add(key);
  group.add(key.target);

  // FILL: cool bounce from the window
  const fill = new THREE.DirectionalLight(0x9dbdff, 0.55);
  fill.position.set(3.2, 2.2, 0.4);
  fill.target.position.set(-0.5, 0.9, -1);
  group.add(fill);
  group.add(fill.target);

  // RIM: separates the characters from the dark wall
  const rim = new THREE.DirectionalLight(0xbcd6ff, 0.95);
  rim.position.set(-1.4, 2.4, -3.6);
  rim.target.position.set(0, 1.1, 0.4);
  group.add(rim);
  group.add(rim.target);

  // FINALE SPOT
  const spotlight = new THREE.SpotLight(0xfff0d0, 0, 9, 0.5, 0.8, 1.6);
  spotlight.position.set(0, 4.2, 1.4);
  spotlight.target.position.set(0, 1, 0.9);
  spotlight.castShadow = false;
  group.add(spotlight);
  group.add(spotlight.target);

  // visible cone, driven by the same value as the light
  const beamGeo = new THREE.ConeGeometry(1.05, 3.4, 28, 1, true);
  beamGeo.translate(0, -1.7, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe9c0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.copy(spotlight.position);
  group.add(beam);

  // shadow floor catcher is not needed: the room floor already receives shadows
  scene.add(group);

  const spotState = { intensity: 0, beam: 0 };

  return {
    group,
    key,
    fill,
    rim,
    hemi,
    ambient,
    spotlight,
    spotState,
    /** Aim the finale spotlight (and its visible cone) at a world point. */
    aimSpot(target) {
      spotlight.target.position.set(target[0], target[1], target[2]);
      spotlight.target.updateMatrixWorld();
      beam.position.set(target[0], 4.2, target[2] + 0.5);
      beam.rotation.x = 0;
      // tilt the cone toward the target
      beam.lookAt(target[0], target[1], target[2]);
      beam.rotateX(Math.PI / 2);
      spotlight.position.set(target[0], 4.2, target[2] + 0.5);
    },
    applySpot() {
      spotlight.intensity = spotState.intensity * 60;
      beamMat.opacity = spotState.beam * 0.05;
      beam.visible = spotState.beam > 0.01;
    },
    dispose() {
      group.traverse((o) => {
        if (o.isLight) o.dispose?.();
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}
