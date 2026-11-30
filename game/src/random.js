// Deterministic randomness: one 32-bit seed drives a small PRNG and a value-noise field, so the
// same seed always builds the same hills, trees, shards and screenshots.

/** Mulberry32: a 32-bit seed in, a function returning floats in [0, 1) out. */
export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (min, max) => min + Math.floor(next() * (max - min + 1));
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.sign = () => (next() < 0.5 ? -1 : 1);
  return next;
}

/** A hash of two integers and a seed: the noise's lattice values, stable across runs. */
function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smoothstep, the interpolation the lattice uses so hills roll instead of stair-stepping. */
const smooth = (t) => t * t * (3 - 2 * t);

/** Value noise in the unit square: four hashed corners, smoothly blended. Returns [0, 1). */
export function noise2(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const tz = smooth(z - zi);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return top + (bottom - top) * tz;
}

/** Fractal noise: `octaves` layers, each twice as fine and half as loud. Returns [0, 1). */
export function fbm(x, z, seed, octaves = 4) {
  let sum = 0;
  let amp = 1;
  let total = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2(x * freq, z * freq, seed + i * 7919) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / total;
}

/** Ridged noise: the mountain shape, where the fine detail gathers on the crests. */
export function ridge(x, z, seed, octaves = 3) {
  let sum = 0;
  let amp = 1;
  let total = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(noise2(x * freq, z * freq, seed + i * 6151) * 2 - 1);
    sum += n * n * amp;
    total += amp;
    amp *= 0.55;
    freq *= 2.1;
  }
  return sum / total;
}
