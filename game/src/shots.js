// The screenshot scenes behind ?shot=start|day|shade|night. Each one stands on open ground, sets the
// clock and the run's numbers, and leaves the camera still — the scene is played by the real rules,
// never drawn by hand, so what the browser photographs is what the game does.
import { AIR, GRASS, LEAVES, SAND, WOOD } from './blocks.js';
import { CYCLE, SCORE } from './config.js';
import { MODE } from './game.js';
import { readSky } from './sky.js';

/**
 * The best open column near a point for a given look direction: dry, sunlit ground, no canopy
 * overhead and a long sightline toward `dir`, so a screenshot never ends up against a wall of
 * blocks or under a tree.
 */
function openSpot(world, nearX, nearZ, dir, radius = 16) {
  const { sx, sz, sea } = world.size;
  const len = Math.hypot(dir[0], dir[2]) || 1;
  const lx = dir[0] / len;
  const lz = dir[2] / len;
  let best = null;
  let bestScore = -Infinity;
  for (let dz = -radius; dz <= radius; dz += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) {
      const x = Math.round(nearX) + dx;
      const z = Math.round(nearZ) + dz;
      if (x < 4 || z < 4 || x >= sx - 4 || z >= sz - 4) continue;
      const g = world.groundY(x, z);
      if (g <= sea + 1) continue;
      const top = world.get(x, g, z);
      if (top !== GRASS && top !== SAND) continue;
      if (world.get(x, g + 1, z) !== AIR || world.get(x, g + 2, z) !== AIR || world.get(x, g + 3, z) !== AIR) continue;
      // Nothing hanging over the spot, and nothing over the ground immediately around it.
      let roofed = false;
      for (let ox = -2; ox <= 2 && !roofed; ox += 1) {
        for (let oz = -2; oz <= 2 && !roofed; oz += 1) {
          if (world.coveredAt(x + ox, g + 4, z + oz)) roofed = true;
        }
      }
      if (roofed) continue;
      // Walls right beside the camera crop the frame: count ground standing above the eye line.
      let crowding = 0;
      for (let ox = -3; ox <= 3; ox += 1) {
        for (let oz = -3; oz <= 3; oz += 1) {
          if (ox === 0 && oz === 0) continue;
          if (world.groundY(x + ox, z + oz) > g + 2) crowding += 1;
        }
      }

      // The sightline: eye-height air for a dozen blocks toward the light, plus headroom.
      let clear = 0;
      let drop = 0;
      for (let d = 2; d <= 14; d += 1) {
        const px = Math.round(x + lx * d);
        const pz = Math.round(z + lz * d);
        if (world.get(px, g + 2, pz) === AIR) clear += 1;
        if (world.get(px, g + 3, pz) === AIR) clear += 1;
        // A cliff edge frames nothing: the ground ahead should stay near the camera's level.
        drop += Math.max(0, g - 7 - world.groundY(px, pz));
      }
      // Trunks and canopies right beside the camera crowd the frame even when the ground is open.
      let foliage = 0;
      for (let ox = -6; ox <= 6; ox += 1) {
        for (let oz = -6; oz <= 6; oz += 1) {
          for (let oy = 1; oy <= 6; oy += 1) {
            const id = world.get(x + ox, g + oy, z + oz);
            if (id === WOOD || id === LEAVES) foliage += 1;
          }
        }
      }
      const score = clear + g * 0.4 - drop * 0.6 - crowding * 1.1 - foliage * 0.16 - (Math.abs(dx) + Math.abs(dz)) * 0.06;
      if (score > bestScore) {
        bestScore = score;
        best = { x, z, ground: g };
      }
    }
  }
  return best ?? { x: Math.round(nearX), z: Math.round(nearZ), ground: world.groundY(Math.round(nearX), Math.round(nearZ)) };
}

/** Stand the body on a column, nudged up until it is clear of any block. */
function standOn(player, world, spot) {
  let y = spot.ground + 1.02;
  for (let i = 0; i < 4 && player.collides(spot.x + 0.5, y, spot.z + 0.5); i += 1) y += 1;
  player.spawn({ x: spot.x + 0.5, y, z: spot.z + 0.5 });
}

/** Look along a world direction, with a pitch in radians. */
function faceDirection(input, dir, pitch) {
  input.setLook(Math.atan2(-dir[0], -dir[2]), pitch);
}

/** Set a scene's run values in one place, so every shot keeps the HUD honest. */
function setRun(game, { time, health, collected, nights, day, mode = MODE.PLAY }) {
  const run = game.run;
  run.time = time;
  run.health = health;
  run.collected = collected;
  run.nights = nights;
  run.day = day;
  run.score = collected * SCORE.perShard + nights * SCORE.perNight;
  run.mode = mode;
  run.message = '';
  run.messageAge = 99;
  run.sky = readSky(time);
  return run;
}

/**
 * A lean-to over the player: four wood posts, a plank roof, a stone back wall and two glass panes,
 * open on the side `door` faces (a unit axis: [1,0], [-1,0], [0,1] or [0,-1]). It is the shape a
 * player builds in a hurry at dusk, and it leaves the landscape in frame.
 */
function buildShelter(game, player, door, radius = 2) {
  const b = player.body;
  const cx = Math.floor(b.x);
  const cz = Math.floor(b.z);
  const floor = Math.floor(b.y) - 1;
  const side = [door[1], door[0]];
  // Posts at the four corners, then the roof over the whole plot.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = cx + side[0] * sx * radius + door[0] * sz * radius;
      const pz = cz + side[1] * sx * radius + door[1] * sz * radius;
      for (let h = 1; h <= 3; h += 1) game.placeAt(px, floor + h, pz, 3);
    }
  }
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) game.placeAt(cx + dx, floor + 4, cz + dz, 3);
  }
  // The back wall, three wide and three tall, and glass in the two side bays.
  for (let i = -1; i <= 1; i += 1) {
    const wx = cx - door[0] * radius + side[0] * i;
    const wz = cz - door[1] * radius + side[1] * i;
    for (let h = 1; h <= 3; h += 1) game.placeAt(wx, floor + h, wz, 2);
  }
  for (const s of [-1, 1]) {
    game.placeAt(cx + side[0] * s * radius, floor + 3, cz + side[1] * s * radius, 5);
  }
}

/** The clock each scene sits at: afternoon sun for day, deep night, noon under the roof. */
function sceneTime(name) {
  if (name === 'day') return CYCLE * 0.4;
  if (name === 'shade') return CYCLE * 0.3;
  if (name === 'night') return CYCLE * 0.785;
  return CYCLE * 0.474;
}

/**
 * Stage `name` (start, day, shade or night; anything else is start) and return the sky to draw.
 */
export function stageShot(name, ctx) {
  const { game, world, player, shards, input, random, seed } = ctx;
  game.start(seed);
  const run = game.run;
  const spawn = world.spawnPoint();
  const time = sceneTime(name);
  const preset = readSky(time);
  const lookDir = name === 'shade' ? [0.1, 0, 1] : [preset.sunDir[0], 0, preset.sunDir[2]];
  const spot = openSpot(world, spawn.x, spawn.z, lookDir, 16);
  standOn(player, world, spot);
  faceDirection(input, lookDir, 0.06);

  if (name === 'day') {
    setRun(game, { time, health: 57, collected: 3, nights: 1, day: 2 });
    faceDirection(input, lookDir, 0.3);
  } else if (name === 'shade') {
    // Open the hut toward the sun, so the doorway frames the burning landscape.
    const sx = Math.abs(preset.sunDir[0]) > Math.abs(preset.sunDir[2]);
    const door = sx ? [Math.sign(preset.sunDir[0]), 0] : [0, Math.sign(preset.sunDir[2])];
    buildShelter(game, player, door, 2);
    const b = player.body;
    const cx = Math.floor(b.x);
    const cz = Math.floor(b.z);
    setRun(game, { time, health: 39, collected: 6, nights: 2, day: 3 });
    // Under the middle of the roof, looking out past the posts at the burning ground.
    player.spawn({ x: cx + 0.5, y: b.y + 0.02, z: cz + 0.5 });
    faceDirection(input, [door[0], 0, door[1]], 0.12);
  } else if (name === 'night') {
    setRun(game, { time, health: 100, collected: 8, nights: 2, day: 3 });
    shards.clear();
    shards.spawnNight(random, player.body, 6, 5, 15);
    for (const shard of shards.list) shard.alpha = 1;
    const near = shards.nearest([player.body.x, player.body.y, player.body.z]);
    if (near) {
      const s = near.shard;
      const back = { x: s.x + 3.4, z: s.z + 2.4 };
      const g = world.groundY(Math.floor(back.x), Math.floor(back.z));
      player.spawn({ x: back.x, y: (g < 0 ? s.y : g + 1.02), z: back.z });
      faceDirection(input, [s.x - back.x, 0, s.z - back.z], -0.14);
    }
  } else {
    setRun(game, { time, health: 100, collected: 0, nights: 0, day: 1, mode: MODE.TITLE });
    faceDirection(input, lookDir, 0.1);
  }

  return readSky(run.time);
}
