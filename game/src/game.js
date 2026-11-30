// The rules of a run. The sun is the antagonist: its height sets how hard the daylight bites, a
// roof cuts the bite to a slow sear, four walls and a roof stop it, and the night gives health back.
// Shards rise at nightfall and dissolve at dawn, so every point in the score was earned between
// one sunset and the next sunrise.
import { AIR, BEDROCK, HOTBAR, WATER } from './blocks.js';
import { ACTION_REPEAT, BURN, CYCLE, PLAYER, SCORE, SHARD } from './config.js';
import { pickVoxel } from './raycast.js';
import { readSky } from './sky.js';

export const MODE = { TITLE: 'title', PLAY: 'play', PAUSED: 'paused', WON: 'won', LOST: 'lost' };

/** The blocks a placed block would fill, as a box, so it never lands inside the player. */
function blockBox(x, y, z) {
  return { x0: x, x1: x + 1, y0: y, y1: y + 1, z0: z, z1: z + 1 };
}

function overlapsBody(body, x, y, z) {
  const half = PLAYER.width / 2;
  const b = blockBox(x, y, z);
  return (
    b.x0 < body.x + half &&
    b.x1 > body.x - half &&
    b.y0 < body.y + PLAYER.height &&
    b.y1 > body.y &&
    b.z0 < body.z + half &&
    b.z1 > body.z - half
  );
}

export function createGame({ world, player, shards, random }) {
  const run = {
    mode: MODE.TITLE,
    time: CYCLE * 0.03,
    elapsed: 0,
    health: PLAYER.spawnHealth,
    collected: 0,
    nights: 0,
    day: 1,
    score: 0,
    slot: 0,
    message: '',
    messageAge: 99,
    cause: '',
    digTimer: 0,
    placeTimer: 0,
    wasNight: false,
    sky: readSky(CYCLE * 0.03),
  };

  const look = { x: 0, y: 0, z: -1 };

  function say(text) {
    run.message = text;
    run.messageAge = 0;
  }

  function addScore() {
    run.score = run.collected * SCORE.perShard + run.nights * SCORE.perNight;
  }

  /** Start (or restart) a run: a fresh world from `seed`, the body on it, the clock at dawn. */
  function start(seed) {
    if (seed !== undefined) world.reseed(seed);
    else world.generate();
    const spawn = world.spawnPoint();
    player.spawn(spawn);
    shards.clear();
    run.mode = MODE.PLAY;
    run.time = CYCLE * 0.03;
    run.elapsed = 0;
    run.health = PLAYER.spawnHealth;
    run.collected = 0;
    run.nights = 0;
    run.day = 1;
    run.score = 0;
    run.slot = 0;
    run.cause = '';
    run.digTimer = 0;
    run.placeTimer = 0;
    run.wasNight = false;
    run.sky = readSky(run.time);
    say('You wake at dawn. The sun is not on your side.');
  }

  /** Break a block: reach-limited, bedrock excepted. Returns the id removed, or -1. */
  function breakAt(x, y, z) {
    const id = world.get(x, y, z);
    if (id === AIR || id === BEDROCK) return -1;
    world.set(x, y, z, AIR);
    return id;
  }

  /** Place the selected block against a face, if the space is free and not inside the body. */
  function placeAt(x, y, z, slot = run.slot) {
    const id = HOTBAR[slot];
    const current = world.get(x, y, z);
    if (current !== AIR && current !== WATER) return false;
    if (overlapsBody(player.body, x, y, z)) return false;
    return world.set(x, y, z, id);
  }

  /** The swing under the crosshair, honouring reach. */
  function swingDig() {
    const hit = pickVoxel(world, player.eye(), [look.x, look.y, look.z], PLAYER.reach);
    if (!hit) return false;
    if (hit.id === BEDROCK) {
      say('Bedrock — the floor will not break.');
      return false;
    }
    breakAt(hit.x, hit.y, hit.z);
    return true;
  }

  function swingPlace() {
    const hit = pickVoxel(world, player.eye(), [look.x, look.y, look.z], PLAYER.reach);
    if (!hit) return false;
    return placeAt(hit.x + hit.face[0], hit.y + hit.face[1], hit.z + hit.face[2]);
  }

  /**
   * One fixed step of play. `controls` is what the player asked for this step; the sky is read from
   * the run's own clock, so the frame the renderer draws matches the rules that just ran.
   */
  function step(dt, controls) {
    if (run.mode !== MODE.PLAY) return;
    run.time = (run.time + dt) % CYCLE;
    run.elapsed += dt;
    run.messageAge += dt;
    run.day = 1 + Math.floor(run.elapsed / CYCLE);

    const sky = readSky(run.time);
    run.sky = sky;

    look.x = controls.dir[0];
    look.y = controls.dir[1];
    look.z = controls.dir[2];

    player.update(dt, controls.yaw, controls.wish, controls.jump);

    if (controls.slot >= 0) run.slot = controls.slot;

    // Nightfall raises the shards; sunrise counts the night as survived.
    if (sky.night && !run.wasNight) {
      run.wasNight = true;
      shards.spawnNight(random, player.body, SHARD.perNight);
      say('Moonshards rise from the dark. Collect them before dawn.');
    } else if (!sky.night && run.wasNight) {
      run.wasNight = false;
      run.nights += 1;
      addScore();
      say('Dawn survived. Get under cover and heal.');
    }

    // The burn: full sun when the sky is open, a slow sear under a roof, nothing behind walls.
    const exposure = player.exposure();
    if (sky.night) {
      run.health = Math.min(PLAYER.spawnHealth, run.health + BURN.regen * dt);
    } else if (sky.burn > 0.02 && !exposure.enclosed) {
      const drain = sky.burn * (BURN.exposed * (1 - exposure.covered) + BURN.shade * exposure.covered);
      run.health -= drain * dt;
    } else if (!sky.night && sky.burn <= 0.02) {
      run.health = Math.min(PLAYER.spawnHealth, run.health + BURN.regen * 0.4 * dt);
    }

    const taken = shards.update(dt, player, sky.night);
    if (taken > 0) {
      run.collected += taken;
      addScore();
      say(taken === 1 ? 'Moonshard collected.' : `${taken} moonshards collected.`);
    }

    // Swings: a press acts at once, a held button repeats on a timer.
    run.digTimer = Math.max(0, run.digTimer - dt);
    run.placeTimer = Math.max(0, run.placeTimer - dt);
    if (controls.digPressed || (controls.digHeld && run.digTimer === 0)) {
      if (swingDig()) run.digTimer = ACTION_REPEAT;
    }
    if (controls.placePressed || (controls.placeHeld && run.placeTimer === 0)) {
      if (swingPlace()) run.placeTimer = ACTION_REPEAT;
    }

    if (run.collected >= SHARD.goal) {
      run.mode = MODE.WON;
      run.cause = 'win';
      addScore();
      return;
    }
    if (run.health <= 0) {
      run.health = 0;
      run.mode = MODE.LOST;
      run.cause = 'burn';
    }
  }

  /** The block the crosshair is on, or null: what the renderer outlines. */
  function targeted(dir) {
    const d = dir ?? [look.x, look.y, look.z];
    return pickVoxel(world, player.eye(), d, PLAYER.reach);
  }

  return {
    run,
    start,
    step,
    breakAt,
    placeAt,
    targeted,
    skyNow: () => readSky(run.time),
    look,
  };
}
