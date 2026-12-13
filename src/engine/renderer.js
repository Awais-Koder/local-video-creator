/**
 * Renderer setup: sRGB output, ACES filmic tone mapping, PCFSoft shadows.
 * Quality decides shadow resolution, not the render size - the output is always
 * the exact pixel size of the video, so screenshots are 1:1.
 */
import * as THREE from "three";

export function createRenderer({ canvas, width, height, quality }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true, // required: frames are captured after render
    powerPreference: "high-performance",
    stencil: false,
  });

  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.info.autoReset = false;

  return renderer;
}

/** Neutral studio environment (built into three) for PBR reflections. */
export function buildEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  // RoomEnvironment is procedural - no HDRI download, no license.
  return import("three/addons/environments/RoomEnvironment.js").then(({ RoomEnvironment }) => {
    const envScene = new RoomEnvironment();
    const env = pmrem.fromScene(envScene, 0.04, 0.1, 30).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.35;
    envScene.dispose?.();
    pmrem.dispose();
    return env;
  });
}
