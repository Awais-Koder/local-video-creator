/**
 * Post-processing: subtle bloom + a soft vignette, then OutputPass for correct
 * tone mapping / sRGB. Bloom is switched off entirely on the "low" preset; it is
 * the most expensive pass on integrated graphics.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    strength: { value: 0.55 },
    smoothness: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float strength;
    uniform float smoothness;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5));
      float v = smoothstep(0.92, 0.28 + smoothness * 0.2, d);
      color.rgb *= mix(1.0, v, strength);
      gl_FragColor = color;
    }
  `,
};

export function createPostFX(renderer, scene, camera, { width, height, quality }) {
  let composer;
  if (quality.msaa > 0) {
    const rt = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: quality.msaa,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    composer = new EffectComposer(renderer, rt);
  } else {
    composer = new EffectComposer(renderer);
  }

  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));

  let bloom = null;
  if (quality.bloom) {
    bloom = new UnrealBloomPass(
      new THREE.Vector2(width * quality.bloomScale, height * quality.bloomScale),
      0.32, // strength - subtle, it is a mood tool not a glow filter
      0.7, // radius
      0.9 // threshold (only real highlights bloom)
    );
    composer.addPass(bloom);
  }

  const vignette = new ShaderPass(VignetteShader);
  composer.addPass(vignette);
  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    vignette,
    render() {
      composer.render();
    },
    dispose() {
      composer.dispose();
      bloom?.dispose?.();
      vignette.dispose?.();
    },
  };
}
