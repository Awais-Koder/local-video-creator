/**
 * Procedural canvas textures. No downloads, no licenses, deterministic.
 *
 * Every texture is cached by (kind, size, options) so 7 mannequins and 30 props
 * share one GPU texture. Sizes are capped by the quality preset (512 / 1024).
 */
import * as THREE from "three";
import { makeRng } from "./rng.js";

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { srgb = true, repeat = [1, 1], anisotropy = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

/** Wood planks: warm, slightly worn, with per-plank tone differences. */
export function woodTexture(size = 512, { dark = 0, repeat = [1, 1], seed = 11 } = {}) {
  return cached(`wood:${size}:${dark}:${repeat}:${seed}`, () => {
    const c = canvas(size, size);
    const g = c.getContext("2d");
    const rand = makeRng(seed);
    const planks = 5;
    const ph = size / planks;

    for (let i = 0; i < planks; i++) {
      const tone = 30 + rand.range(-6, 6) - dark;
      g.fillStyle = `hsl(${26 + rand.range(-4, 4)}, ${32 + rand.range(-6, 6)}%, ${tone}%)`;
      g.fillRect(0, i * ph, size, ph);

      // grain
      for (let k = 0; k < 70; k++) {
        const y = i * ph + rand.range(1, ph - 1);
        const x = rand.range(-20, size);
        const len = rand.range(size * 0.1, size * 0.8);
        g.strokeStyle = `rgba(${rand.range(20, 60)},${rand.range(14, 40)},${rand.range(8, 24)},${rand.range(0.03, 0.13)})`;
        g.lineWidth = rand.range(0.5, 2.2);
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + rand.range(-2, 2), x + len * 0.7, y + rand.range(-2, 2), x + len, y);
        g.stroke();
      }
      // knots
      if (rand() < 0.35) {
        const kx = rand.range(0, size);
        const ky = i * ph + ph / 2;
        for (let r = 8; r > 0; r -= 2) {
          g.strokeStyle = `rgba(50,30,16,${0.05 + r * 0.01})`;
          g.beginPath();
          g.ellipse(kx, ky, r * 1.8, r, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // plank gap
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.fillRect(0, i * ph, size, Math.max(1, size / 512));
    }

    // gentle vignette so the floor does not look flat
    const grad = g.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "rgba(0,0,0,0.10)");
    grad.addColorStop(0.5, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.14)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    return toTexture(c, { repeat });
  });
}

/** Dark painted wall with subtle plaster noise and a soft gradient. */
export function wallTexture(size = 512, { hue = 220, light = 12, repeat = [1, 1], seed = 5 } = {}) {
  return cached(`wall:${size}:${hue}:${light}:${repeat}:${seed}`, () => {
    const c = canvas(size, size);
    const g = c.getContext("2d");
    const rand = makeRng(seed);
    g.fillStyle = `hsl(${hue}, 8%, ${light}%)`;
    g.fillRect(0, 0, size, size);

    for (let i = 0; i < 9000; i++) {
      const x = rand.range(0, size);
      const y = rand.range(0, size);
      const a = rand.range(0.01, 0.06);
      g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
      g.fillRect(x, y, rand.range(0.6, 2.2), rand.range(0.6, 2.2));
    }
    const grad = g.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, "rgba(255,255,255,0.05)");
    grad.addColorStop(0.6, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.28)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    return toTexture(c, { repeat });
  });
}

/** Cash bill: stylised, readable at 720p. */
export function cashTexture(size = 256) {
  return cached(`cash:${size}`, () => {
    const c = canvas(size * 2, size);
    const g = c.getContext("2d");
    const rand = makeRng(99);
    const w = c.width;
    const h = c.height;

    g.fillStyle = "#4d8065";
    g.fillRect(0, 0, w, h);

    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${rand.range(20, 90)},${rand.range(90, 150)},${rand.range(70, 120)},${rand.range(0.02, 0.12)})`;
      g.fillRect(rand.range(0, w), rand.range(0, h), rand.range(1, 3), rand.range(1, 3));
    }

    g.strokeStyle = "rgba(238,246,232,0.85)";
    g.lineWidth = Math.max(2, size / 64);
    g.strokeRect(w * 0.05, h * 0.09, w * 0.9, h * 0.82);

    g.fillStyle = "rgba(232,242,228,0.92)";
    g.beginPath();
    g.ellipse(w / 2, h / 2, h * 0.26, h * 0.3, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#3f6e56";
    g.font = `bold ${h * 0.3}px "DejaVu Sans", sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("100", w / 2, h * 0.5);

    g.fillStyle = "rgba(232,242,228,0.92)";
    g.font = `bold ${h * 0.09}px "DejaVu Sans", sans-serif`;
    g.fillText("ONE HUNDRED", w / 2, h * 0.2);
    g.fillText("DOLLARS", w / 2, h * 0.83);

    for (let i = 0; i < 4; i++) {
      g.fillStyle = "rgba(240,248,236,0.6)";
      g.fillRect(w * 0.1, h * (0.28 + i * 0.045), w * 0.34, h * 0.012);
      g.fillRect(w * 0.56, h * (0.28 + i * 0.045), w * 0.34, h * 0.012);
    }

    return toTexture(c, { srgb: true });
  });
}

/** Laptop screen: code editor / dashboard UI, tinted by accent color. */
export function screenTexture(size = 512, { accent = "#4ea9ff", mode = "code" } = {}) {
  return cached(`screen:${size}:${accent}:${mode}`, () => {
    const c = canvas(size, Math.round(size * 0.62));
    const g = c.getContext("2d");
    const rand = makeRng(21 + accent.length);
    const w = c.width;
    const h = c.height;

    g.fillStyle = "#0b1220";
    g.fillRect(0, 0, w, h);

    if (mode === "code") {
      // top bar
      g.fillStyle = "#141d2e";
      g.fillRect(0, 0, w, h * 0.09);
      g.fillStyle = accent;
      g.beginPath();
      g.arc(w * 0.035, h * 0.045, h * 0.017, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#2a3a55";
      g.fillRect(w * 0.08, h * 0.035, w * 0.22, h * 0.02);

      // code lines
      const cols = ["#7fd4a8", accent, "#e6c07b", "#c792ea", "#8fb7d9"];
      for (let line = 0; line < 14; line++) {
        const y = h * 0.14 + line * h * 0.058;
        let x = w * 0.06;
        const tokens = 2 + Math.floor(rand() * 4);
        for (let t = 0; t < tokens; t++) {
          const len = rand.range(w * 0.03, w * 0.18);
          g.fillStyle = cols[Math.floor(rand() * cols.length)];
          g.globalAlpha = rand.range(0.3, 0.95);
          g.fillRect(x, y, len, h * 0.022);
          x += len + w * 0.014;
        }
      }
      g.globalAlpha = 1;
    } else {
      // bar chart dashboard
      g.fillStyle = "#141d2e";
      g.fillRect(0, 0, w, h * 0.1);
      for (let i = 0; i < 12; i++) {
        const bw = w * 0.05;
        const bh = h * rand.range(0.1, 0.6);
        g.fillStyle = i > 8 ? "#7fd4a8" : accent;
        g.globalAlpha = 0.5 + i * 0.04;
        g.fillRect(w * 0.08 + i * w * 0.072, h * 0.86 - bh, bw, bh);
      }
      g.globalAlpha = 1;
      g.strokeStyle = "rgba(255,255,255,0.18)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(w * 0.08, h * 0.87);
      g.lineTo(w * 0.92, h * 0.87);
      g.stroke();
    }

    // glass reflection
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "rgba(255,255,255,0.10)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.015)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    return toTexture(c, { srgb: true });
  });
}

/** Soft fabric / rug: dark woven noise. */
export function fabricTexture(size = 256, { color = "#2a2622", seed = 31 } = {}) {
  return cached(`fabric:${size}:${color}:${seed}`, () => {
    const c = canvas(size, size);
    const g = c.getContext("2d");
    const rand = makeRng(seed);
    g.fillStyle = color;
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < size; i++) {
      g.fillStyle = `rgba(255,255,255,${rand.range(0.004, 0.02)})`;
      g.fillRect(0, i, size, 1);
      g.fillStyle = `rgba(0,0,0,${rand.range(0.01, 0.05)})`;
      g.fillRect(i, 0, 1, size);
    }
    return toTexture(c, { repeat: [2, 2] });
  });
}

export function disposeTextureCache() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
