// The mesher: one chunk of blocks in, triangles out. Each visible face becomes a quad lit by three
// things — which way it faces, how much sky reaches the column it sits in, and how crowded its
// corners are (ambient occlusion) — baked into one number per vertex so the shader stays cheap.
// Opaque blocks and see-through blocks (glass, water) come back as two separate meshes.
import { AIR, BLOCKS, OPAQUE, tileFor } from './blocks.js';
import { CHUNK, WORLD } from './config.js';

/** Face order matches blocks.js `tiles`: +X, -X, +Y, -Y, +Z, -Z. */
export const FACES = [
  { dir: [1, 0, 0], shade: 0.76, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], shade: 0.70, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0], shade: 1.00, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.52, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.86, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.80, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/** The uv each corner takes, in face order: bottom of the block at v = 1, top at v = 0. */
const FACE_UV = [
  [[1, 1], [0, 1], [0, 0], [1, 0]],
  [[1, 1], [0, 1], [0, 0], [1, 0]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
];

/** The four ambient-occlusion darkness steps, from no neighbours to a fully buried corner. */
const AO_STEPS = [1, 0.79, 0.63, 0.5];
const ATLAS = 4;

/** One tile's uv rectangle, inset by half a texel so a hardware filter never bleeds the neighbour. */
function tileUV(tile, out) {
  const col = tile % ATLAS;
  const row = Math.floor(tile / ATLAS);
  const step = 1 / ATLAS;
  const inset = 0.5 / 128;
  out[0] = col * step + inset;
  out[1] = row * step + inset;
  out[2] = (col + 1) * step - inset;
  out[3] = (row + 1) * step - inset;
}

/**
 * Mesh the chunk at (cx, cz). Returns `{ opaque, alpha }`, each `{ vertices, indices, count }` where
 * a vertex is position (3), uv (2) and baked light (1), or null when that pass has nothing in it.
 */
export function meshChunk(world, cx, cz) {
  const { sy, sx, sz } = WORLD;
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const x1 = Math.min(x0 + CHUNK, sx);
  const z1 = Math.min(z0 + CHUNK, sz);

  const opaque = { vertices: [], indices: [], count: 0 };
  const alpha = { vertices: [], indices: [], count: 0 };
  const uv = [0, 0, 0, 0];
  const get = world.get;
  const opaqueAt = world.opaqueAt;

  for (let y = 0; y < sy; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const seeThrough = block.alpha > 0;
        const target = seeThrough ? alpha : opaque;

        for (let f = 0; f < 6; f += 1) {
          const face = FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          const neighbour = get(nx, ny, nz);
          if (OPAQUE[neighbour] || neighbour === id) continue;

          tileUV(tileFor(id, f), uv);

          // How much sky this face sees: the column's highest blocker against this height.
          const sky = world.skylineAt(x, z);
          const depth = sky < 0 ? 12 : Math.max(0, sky - y);
          const skyLight = 0.30 + 0.70 * Math.pow(Math.max(0, 1 - depth / 6), 0.7);

          const base = target.vertices.length / 6;
          for (let c = 0; c < 4; c += 1) {
            const corner = face.corners[c];
            let ao = 0;
            if (!seeThrough) {
              // The two edge neighbours and the diagonal, all in the cell in front of the face.
              // Tangents are the two axes the normal does not use, in x, y, z order.
              const axes = [0, 1, 2].filter((a) => face.dir[a] === 0);
              const a1 = axes[0];
              const a2 = axes[1];
              const s1 = corner[a1] === 1 ? 1 : -1;
              const s2 = corner[a2] === 1 ? 1 : -1;
              const p = [nx, ny, nz];
              const q1 = p.slice();
              const q2 = p.slice();
              q1[a1] += s1;
              q2[a2] += s2;
              const q3 = p.slice();
              q3[a1] += s1;
              q3[a2] += s2;
              const side1 = opaqueAt(q1[0], q1[1], q1[2]);
              const side2 = opaqueAt(q2[0], q2[1], q2[2]);
              const diag = opaqueAt(q3[0], q3[1], q3[2]);
              ao = side1 && side2 ? 3 : Number(side1) + Number(side2) + Number(diag);
            }
            const light = face.shade * skyLight * AO_STEPS[ao];
            const u = uv[0] + (uv[2] - uv[0]) * FACE_UV[f][c][0];
            const v = uv[1] + (uv[3] - uv[1]) * FACE_UV[f][c][1];
            target.vertices.push(x + corner[0], y + corner[1], z + corner[2], u, v, light);
          }
          target.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          target.count += 6;
        }
      }
    }
  }

  const finish = (m) => {
    if (m.count === 0) return null;
    return {
      vertices: new Float32Array(m.vertices),
      indices: new Uint32Array(m.indices),
      count: m.count,
    };
  };
  return { opaque: finish(opaque), alpha: finish(alpha) };
}
