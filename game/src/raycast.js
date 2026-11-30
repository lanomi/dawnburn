// Picking: walk the voxel grid from the eye along the look direction, one cell boundary at a time,
// and stop at the first block worth hitting. The cell walked in from gives the face to place
// against, so a placed block always lands on the side the player is looking at.
import { AIR, WATER } from './blocks.js';

/**
 * The first pickable block within `maxDistance`, as `{ x, y, z, id, face, distance }` where `face`
 * is the normal of the side that was hit, or null when the ray reaches open air first.
 */
export function pickVoxel(world, origin, direction, maxDistance) {
  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];
  const dx = direction[0];
  const dy = direction[1];
  const dz = direction[2];
  if (dx === 0 && dy === 0 && dz === 0) return null;

  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let maxX = stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - ox) / dx : (x - ox) / dx;
  let maxY = stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - oy) / dy : (y - oy) / dy;
  let maxZ = stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - oz) / dz : (z - oz) / dz;

  let normal = [0, 0, 0];
  let distance = 0;
  // A ceiling on steps keeps a bad direction from spinning: the reach is 6 blocks at most.
  for (let guard = 0; guard < 256; guard += 1) {
    const id = world.get(x, y, z);
    if (id !== AIR && id !== WATER) return { x, y, z, id, face: normal, distance };
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = [-stepX, 0, 0];
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = [0, 0, -stepZ];
    }
    if (distance > maxDistance) return null;
    if (y < -1 || y > world.size.sy + 1) return null;
  }
  return null;
}
