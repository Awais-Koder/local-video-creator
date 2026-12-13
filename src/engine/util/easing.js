/**
 * Small easing helpers for poses and motion that GSAP does not drive.
 * All are pure functions of 0..1 so a frame can be rendered at any time.
 */
export const clamp = (v, min = 0, max = 1) => (v < min ? min : v > max ? max : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
export const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInCubic = (t) => clamp(t) ** 3;

/** Remap t from [a,b] to 0..1, clamped. Guards a === b. */
export const span = (t, a, b) => (b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));

export const DEG = Math.PI / 180;
