// Boot and the one loop. The title screen sits over a live world; Start regenerates it, locks the
// mouse and runs the rules at a fixed 1/60 s; losing the pointer pauses instead of killing the run;
// winning or burning out shows the tally over the last frame.
//
// ?seed=N chooses the world and ?shot=start|day|shade|night stages a screenshot scene: it paints
// twice and sets window.__shotReady when the frame is stable.
import { DEFAULT_SEED, STEP } from './config.js';
import { MODE, createGame } from './game.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createRandom } from './random.js';
import { createRenderer } from './renderer.js';
import { createShards } from './shards.js';
import { stageShot } from './shots.js';
import { createTextures } from './textures.js';
import { createWorld } from './world.js';

const MAX_FRAME = 0.12;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam >>> 0 : DEFAULT_SEED;

const canvas = document.getElementById('world');
const textures = createTextures(seed);
const world = createWorld(seed);
const player = createPlayer(world);
const shards = createShards(world);
const random = createRandom(seed ^ 0x5bf03635);
const game = createGame({ world, player, shards, random });
const input = createInput(canvas);
const hud = createHud();
const renderer = createRenderer(canvas, world, textures);

world.generate();
player.spawn(world.spawnPoint());
renderer.rebuildChunks(Infinity, true);

// A read-only handle for debugging and for the screenshot pass: nothing in the game reads it.
window.__dawnburn = { game, world, player, shards, renderer, input, canvas };

/** Everything the renderer needs for this frame, read from the live state. */
function frameState() {
  return {
    eye: player.eye(),
    yaw: input.yaw,
    pitch: input.pitch,
    sky: game.run.sky,
    shards: shards.list,
    target: game.run.mode === MODE.TITLE || game.run.mode === MODE.PLAY ? game.targeted(input.lookDirection()) : null,
    time: game.run.elapsed,
  };
}

function refreshHud() {
  hud.update(game, game.run.sky, player.exposure());
}

function runShot(name) {
  const sky = stageShot(name, { game, world, player, shards, input, random, seed });
  game.run.sky = sky;
  const title = game.run.mode === MODE.TITLE;
  hud.showTitle(title);
  hud.hideEnd();
  hud.showPause(false);
  let painted = 0;
  const paint = () => {
    renderer.rebuildChunks(Infinity, true);
    renderer.draw(frameState());
    refreshHud();
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

function runGame() {
  hud.showTitle(true);
  let accumulator = 0;
  let last = performance.now();
  let endShown = false;

  function beginRun() {
    hud.showTitle(false);
    hud.hideEnd();
    hud.showPause(false);
    endShown = false;
    game.start((Math.random() * 4294967296) >>> 0);
    renderer.rebuildChunks(Infinity, true);
    input.setLook(-0.7, -0.04);
    input.requestLock();
  }

  document.getElementById('startBtn').addEventListener('click', beginRun);
  document.getElementById('againBtn').addEventListener('click', beginRun);
  document.getElementById('resumeBtn').addEventListener('click', () => input.requestLock());

  canvas.addEventListener('click', () => {
    if (game.run.mode === MODE.PAUSED) input.requestLock();
  });

  input.onLockChange((locked) => {
    if (!locked && game.run.mode === MODE.PLAY) {
      game.run.mode = MODE.PAUSED;
      hud.showPause(true);
    } else if (locked && game.run.mode === MODE.PAUSED) {
      game.run.mode = MODE.PLAY;
      hud.showPause(false);
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    if (game.run.mode === MODE.PLAY) {
      accumulator += dt;
      const controls = input.take();
      controls.yaw = input.yaw;
      controls.dir = input.lookDirection();
      let guard = 0;
      while (accumulator >= STEP && guard < 6) {
        game.step(STEP, controls);
        accumulator -= STEP;
        guard += 1;
      }
      if (guard === 6) accumulator = 0;
    } else {
      input.take();
      accumulator = 0;
    }

    if ((game.run.mode === MODE.WON || game.run.mode === MODE.LOST) && !endShown) {
      endShown = true;
      input.releaseLock();
      hud.showPause(false);
      hud.showEnd(game.run.mode === MODE.WON, game.run);
    }

    renderer.rebuildChunks();
    renderer.draw(frameState());
    refreshHud();
  }

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
