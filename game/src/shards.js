// The moonshards: the only thing worth leaving shelter for. Each nightfall a handful rise from the
// open ground in a ring around the player, glow while the moon is up, dissolve in the daylight and
// are taken by walking into them. The count is what ends a run.
import { SHARD } from './config.js';

export function createShards(world) {
  const list = [];

  /** Raise this night's shards: `count` dry, open spots in a ring around the player. */
  function spawnNight(random, around, count, minR = 8, maxR = 28) {
    for (let i = 0; i < count; i += 1) {
      const spot = world.surfaceSpot(random, around, minR, maxR);
      if (!spot) continue;
      list.push({
        x: spot.x,
        y: spot.y,
        z: spot.z,
        phase: random() * Math.PI * 2,
        age: 0,
        alpha: 0,
        alive: true,
      });
    }
    return list.length;
  }

  /**
   * Fade the shards in at night and out at dawn, and take any the player touches. Returns how many
   * were collected this step.
   */
  function update(dt, player, night) {
    let collected = 0;
    const bx = player.body.x;
    const by = player.body.y + 0.9;
    const bz = player.body.z;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const shard = list[i];
      shard.age += dt;
      if (night) shard.alpha = Math.min(1, shard.alpha + dt / SHARD.lifetime);
      else shard.alpha = Math.max(0, shard.alpha - dt / (SHARD.lifetime * 0.7));

      const dx = shard.x - bx;
      const dz = shard.z - bz;
      const dy = shard.y - by;
      if (shard.alpha > 0.25 && Math.hypot(dx, dz) < SHARD.pickRadius && Math.abs(dy) < SHARD.pickHeight) {
        list.splice(i, 1);
        collected += 1;
        continue;
      }
      if (shard.alpha <= 0 && !night) list.splice(i, 1);
    }
    return collected;
  }

  /** The nearest shard to a point, for the HUD's hint and the staged screenshots. */
  function nearest(point) {
    let best = null;
    let bestDist = Infinity;
    for (const shard of list) {
      const d = Math.hypot(shard.x - point[0], shard.z - point[2]);
      if (d < bestDist) {
        bestDist = d;
        best = shard;
      }
    }
    return best === null ? null : { shard: best, distance: bestDist };
  }

  function clear() {
    list.length = 0;
  }

  return { list, spawnNight, update, nearest, clear };
}
