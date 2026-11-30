// The world: one flat byte per block, filled by seeded terrain (hills, sea, sand shores, trees),
// plus the queries the rest of the game asks of it — is this solid, is this opaque, can the player
// see the sky from here — and the chunk bookkeeping the mesher uses to rebuild only what changed.
import { AIR, BEDROCK, BLOCKS, DIRT, GRASS, LEAVES, OPAQUE, SAND, SOLID, STONE, WATER, WOOD } from './blocks.js';
import { CHUNK, WORLD } from './config.js';
import { createRandom, fbm, noise2, ridge } from './random.js';

export function createWorld(seed) {
  let current = seed >>> 0;
  const { sx, sy, sz, sea } = WORLD;
  const blocks = new Uint8Array(sx * sy * sz);
  /** Highest daylight-blocking block in each column, or -1 for open air: the shade map. */
  const skyline = new Int16Array(sx * sz).fill(-1);
  /** Chunks whose mesh is out of date, keyed cx + cz * chunksX. */
  const dirty = new Set();
  const chunksX = Math.ceil(sx / CHUNK);
  const chunksZ = Math.ceil(sz / CHUNK);

  const index = (x, y, z) => (y * sz + z) * sx + x;
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;

  /** A block id; everything outside the box reads as air (below the floor, as bedrock). */
  function get(x, y, z) {
    if (y < 0) return BEDROCK;
    if (!inside(x, y, z)) return AIR;
    return blocks[index(x, y, z)];
  }

  /** Solid for the body: the world's own floor and walls are solid, so nobody walks off it. */
  function solidAt(x, y, z) {
    if (x < 0 || z < 0 || x >= sx || z >= sz || y < 0) return true;
    if (y >= sy) return false;
    return SOLID[blocks[index(x, y, z)]] === true;
  }

  /** Daylight-blocking: leaves, dirt, glass' neighbours and stone stop the sun; water and glass do not. */
  function opaqueAt(x, y, z) {
    if (y < 0 || !inside(x, y, z)) return false;
    return OPAQUE[blocks[index(x, y, z)]] === true;
  }

  function chunkOf(x, z) {
    return Math.floor(x / CHUNK) + Math.floor(z / CHUNK) * chunksX;
  }

  function markChunk(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= chunksX || cz >= chunksZ) return;
    dirty.add(cx + cz * chunksX);
  }

  /** Recompute one column's skyline, top down; the shade map every burn check reads. */
  function resky(x, z) {
    let top = -1;
    for (let y = sy - 1; y >= 0; y -= 1) {
      if (OPAQUE[blocks[index(x, y, z)]] === true) {
        top = y;
        break;
      }
    }
    skyline[z * sx + x] = top;
  }

  /** Write a block and queue the meshes it touches (the chunk and, on a seam, its neighbours). */
  function set(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    const i = index(x, y, z);
    if (blocks[i] === id) return false;
    blocks[i] = id;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    markChunk(cx, cz);
    if (x % CHUNK === 0) markChunk(cx - 1, cz);
    if (x % CHUNK === CHUNK - 1) markChunk(cx + 1, cz);
    if (z % CHUNK === 0) markChunk(cx, cz - 1);
    if (z % CHUNK === CHUNK - 1) markChunk(cx, cz + 1);
    // The skyline only changes if the block was, or now is, a daylight blocker on top.
    if (OPAQUE[id] === true) {
      if (y > skyline[z * sx + x]) skyline[z * sx + x] = y;
    } else if (y === skyline[z * sx + x]) resky(x, z);
    return true;
  }

  /** The block a column stands on: the highest solid block, or -1. */
  function groundY(x, z) {
    for (let y = sy - 1; y >= 0; y -= 1) if (SOLID[get(x, y, z)]) return y;
    return -1;
  }

  /** Is the sky hidden above (x, y, z)? The answer the sunburn rule turns on. */
  function coveredAt(x, y, z) {
    if (x < 0 || z < 0 || x >= sx || z >= sz) return false;
    return skyline[z * sx + x] > y;
  }

  /** Plant one tree: a wood trunk with a leafy crown, on grass above the water. */
  function plantTree(x, z, random) {
    const ground = groundY(x, z);
    if (ground < 0 || get(x, ground, z) !== GRASS) return false;
    const trunk = 3 + Math.floor(random() * 2);
    const top = ground + trunk;
    for (let y = ground + 1; y <= top; y += 1) set(x, y, z, WOOD);
    for (let dy = -1; dy <= 1; dy += 1) {
      const radius = dy >= 0 ? 1 : 2;
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let dz = -radius; dz <= radius; dz += 1) {
          if (Math.abs(dx) + Math.abs(dz) > radius + 0.5) continue;
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          if (random() < 0.16) continue;
          const ly = top + dy;
          if (get(x + dx, ly, z + dz) === AIR) set(x + dx, ly, z + dz, LEAVES);
        }
      }
    }
    set(x, top + 1, z, LEAVES);
    return true;
  }

  /** Raise the whole landscape: seeded hills, a ridge of high ground, sea, shores and trees. */
  function generate() {
    blocks.fill(AIR);
    const random = createRandom(current ^ 0x9e3779b9);
    const north = 0.5 + (noise2(current % 97, 3.5, current) - 0.5) * 0.4;

    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        const hills = fbm(x * 0.021, z * 0.021, current, 5);
        const crags = ridge(x * 0.0105, z * 0.0105, current + 613, 3);
        const plateau = fbm(x * 0.006, z * 0.006, current + 77, 2);
        let h = Math.round(WORLD.base + (hills - 0.44) * 24 + crags * 15 * (0.4 + plateau * 0.9) - north * 3);
        h = Math.max(3, Math.min(sy - 10, h));

        for (let y = 0; y <= h; y += 1) {
          let id = STONE;
          if (y === 0) id = BEDROCK;
          else if (y <= 2 && random() < 0.55) id = BEDROCK;
          else if (y > h - 4) id = DIRT;
          if (y === h) id = h <= sea + 1 ? SAND : GRASS;
          blocks[index(x, y, z)] = id;
        }
        for (let y = h + 1; y <= sea; y += 1) blocks[index(x, y, z)] = WATER;
      }
    }

    // Trees: scattered where the grass is dry enough and no neighbour within four blocks.
    const taken = [];
    const trees = Math.round(sx * sz * 0.005);
    for (let i = 0; i < trees * 6 && taken.length < trees; i += 1) {
      const x = 3 + Math.floor(random() * (sx - 6));
      const z = 3 + Math.floor(random() * (sz - 6));
      if (taken.some(([tx, tz]) => Math.abs(tx - x) < 7 && Math.abs(tz - z) < 7)) continue;
      if (plantTree(x, z, random)) taken.push([x, z]);
    }

    for (let z = 0; z < sz; z += 1) for (let x = 0; x < sx; x += 1) resky(x, z);

    dirty.clear();
    for (let cz = 0; cz < chunksZ; cz += 1) for (let cx = 0; cx < chunksX; cx += 1) dirty.add(cx + cz * chunksX);
  }

  /**
   * A clear, dry, open-sky spot to start on: high ground near the middle, with no trunk or canopy
   * crowding the first few steps, so a run never opens with the camera inside a tree.
   */
  function spawnPoint() {
    let best = { x: sx / 2, y: sy - 2, z: sz / 2 };
    let bestScore = -Infinity;
    for (let z = 10; z < sz - 10; z += 3) {
      for (let x = 10; x < sx - 10; x += 3) {
        const g = groundY(x, z);
        if (g <= sea + 1) continue;
        const top = get(x, g, z);
        if (top !== GRASS && top !== SAND) continue;
        if (get(x, g + 1, z) !== AIR || get(x, g + 2, z) !== AIR || get(x, g + 3, z) !== AIR) continue;
        // How open the first few steps are, and whether anything hangs overhead.
        let open = 0;
        let crowded = 0;
        for (let dz = -3; dz <= 3; dz += 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            const b = get(x + dx, g + 2, z + dz);
            if (b === AIR) open += 1;
            else if (b === WOOD || b === LEAVES) crowded += 1;
          }
        }
        if (coveredAt(x, g + 4, z)) continue;
        const centreness = 1 - (Math.abs(x - sx / 2) + Math.abs(z - sz / 2)) / (sx + sz);
        const score = open * 0.5 + g * 0.55 + centreness * 12 - crowded * 2.5;
        if (score > bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: g + 1.02, z: z + 0.5 };
        }
      }
    }
    return best;
  }

  /** A random dry surface spot a ring away from `around`: where the night's shards rise. */
  function surfaceSpot(random, around, minR = 7, maxR = 30) {
    for (let tries = 0; tries < 260; tries += 1) {
      const angle = random() * Math.PI * 2;
      const radius = minR + random() * (maxR - minR);
      const x = Math.floor(around.x + Math.cos(angle) * radius);
      const z = Math.floor(around.z + Math.sin(angle) * radius);
      if (x < 3 || z < 3 || x >= sx - 3 || z >= sz - 3) continue;
      const g = groundY(x, z);
      if (g < 0 || g <= sea) continue;
      if (get(x, g, z) === WATER || get(x, g, z) === LEAVES) continue;
      if (get(x, g + 1, z) !== AIR) continue;
      return { x: x + 0.5, y: g + 1.05, z: z + 0.5 };
    }
    return null;
  }

  /** Generate again from a new seed: what a restart does. */
  function reseed(next) {
    current = next >>> 0;
    generate();
  }

  return {
    get seed() {
      return current;
    },
    reseed,
    size: { sx, sy, sz, sea },
    chunksX,
    chunksZ,
    dirty,
    get,
    set,
    solidAt,
    opaqueAt,
    coveredAt,
    groundY,
    chunkOf,
    generate,
    spawnPoint,
    surfaceSpot,
    skylineAt: (x, z) => (inside(x, 0, z) ? skyline[z * sx + x] : -1),
    blockName: (id) => BLOCKS[id].name,
  };
}
