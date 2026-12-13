/**
 * Deterministic pseudo-random numbers.
 * Every procedural mesh / texture uses this, so two renders of the same script
 * are pixel-identical. Never use Math.random() in this project.
 *
 *   const rand = makeRng(1234);
 *   rand();        // 0..1
 *   rand.range(a, b);
 *   rand.pick([...]);
 */
export function makeRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (min, max) => min + next() * (max - min);
  next.int = (min, max) => Math.floor(next.range(min, max + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length) % arr.length];
  next.sign = () => (next() < 0.5 ? -1 : 1);
  return next;
}

/** Stable hash for a string -> unsigned int, used to seed per-script randomness. */
export function hashString(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
