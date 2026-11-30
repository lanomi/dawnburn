// Every number that shapes a DAWNBURN run lives here, in one place, in block units and seconds.
// The world is measured in blocks (1 block = 1 unit), time in seconds of a single day cycle.

/** Fixed simulation step, seconds. The loop feeds the rules in whole steps, never partial ones. */
export const STEP = 1 / 60;

/** The world's size in blocks, its sea level and the depth of its bedrock floor. */
export const WORLD = { sx: 96, sz: 96, sy: 56, sea: 22, base: 25 };

/** A chunk is a column of blocks the mesher rebuilds as one unit: 16 by 16 blocks, full height. */
export const CHUNK = 16;

/** One full day, dawn to dawn, in seconds: the sun is up for a little more than half of it. */
export const CYCLE = 168;

/** The player's body and how it moves. */
export const PLAYER = {
  width: 0.62,
  height: 1.78,
  eye: 1.64,
  speed: 4.9,
  sprint: 7.4,
  accel: 46,
  gravity: 27,
  jump: 8.9,
  reach: 6,
  spawnHealth: 100,
};

/** Health rules: how fast the sun takes it, how fast the night gives it back. */
export const BURN = {
  /** Health lost per second standing in open daylight, at full noon sun. */
  exposed: 9.5,
  /** Health lost per second under a roof, leaves or an overhang: shade slows the burn. */
  shade: 1.6,
  /** Health regained per second at night, out of the sun. */
  regen: 3.4,
  /** Seconds of warning the HUD gives before the sun clears the horizon. */
  warning: 14,
};

/** Moonshards: how many end the run, how many rise each night, and when they may be taken. */
export const SHARD = {
  goal: 12,
  perNight: 4,
  pickRadius: 1.9,
  pickHeight: 2.6,
  bobHeight: 0.42,
  bobSpeed: 1.9,
  spin: 0.32,
  lifetime: 3,
};

/** Points: the two halves of the score, and the daily submission cap the site applies. */
export const SCORE = { perShard: 100, perNight: 250 };

/** Holding a button repeats it at this rate, seconds between swings. */
export const ACTION_REPEAT = 0.24;

/** How many dirty chunk meshes the renderer may rebuild in one frame before it stops for the frame. */
export const REBUILDS_PER_FRAME = 3;

/** The seed of the world: a run's seed comes from here, the ?seed= URL parameter, or the clock. */
export const DEFAULT_SEED = 0xda11b47;
