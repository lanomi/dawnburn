// The art, painted at load time: a 4 by 4 atlas of 32-pixel block tiles and three soft sprites
// for the sun, the moon and the shard glow. Nothing is loaded from disk or the network, and the
// same seed always paints the same tiles, so screenshots repeat exactly.
import { createRandom } from './random.js';

const TILE = 32;
const COLS = 4;

/** Paint one atlas cell: `paint` is called with a 2D context already clipped to the tile. */
function tile(ctx, index, paint) {
  const x = (index % COLS) * TILE;
  const y = Math.floor(index / COLS) * TILE;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, TILE, TILE);
  ctx.clip();
  ctx.translate(x, y);
  paint(ctx);
  ctx.restore();
}

/** Speckle a tile: `count` single-pixel grains from `colours`, deterministic per seed. */
function speckle(ctx, random, count, colours, alpha = 1) {
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = colours[Math.floor(random() * colours.length)];
    const s = random() < 0.82 ? 1 : 2;
    ctx.fillRect(Math.floor(random() * TILE), Math.floor(random() * TILE), s, s);
  }
  ctx.globalAlpha = 1;
}

/** A soft radial sprite, white in the middle and clear at the rim. */
function radial(size, stops) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** The disc of the moon with a few darker maria, so it is not a plain white circle. */
function paintMoon(size) {
  const canvas = radial(size, [
    [0, 'rgba(240,248,255,1)'],
    [0.62, 'rgba(214,236,255,1)'],
    [0.72, 'rgba(180,214,255,0.55)'],
    [1, 'rgba(150,190,255,0)'],
  ]);
  const ctx = canvas.getContext('2d');
  const rnd = createRandom(0x900d);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#7e9cc4';
  for (let i = 0; i < 7; i += 1) {
    const r = size * (0.04 + rnd() * 0.07);
    ctx.beginPath();
    ctx.arc(size / 2 + (rnd() - 0.5) * size * 0.6, size / 2 + (rnd() - 0.5) * size * 0.6, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * Build every texture the game draws: `atlas` (the block sheet), `sun`, `moon` and `glow` (the
 * shard halo). Each is a canvas the renderer uploads once.
 */
export function createTextures(seed = 0x5eed) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * COLS;
  canvas.height = TILE * COLS;
  const ctx = canvas.getContext('2d');
  const rnd = createRandom(seed);

  // 0: grass top, a churned green with darker clumps.
  tile(ctx, 0, (c) => {
    c.fillStyle = '#5c9a3d';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 340, ['#69a844', '#4f8a34', '#74b04c', '#447a2c', '#5d9b3e']);
  });

  // 1: grass side, dirt with a ragged green fringe on top.
  tile(ctx, 1, (c) => {
    c.fillStyle = '#8a5b34';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 300, ['#7a4f2d', '#966439', '#6d4526', '#a06d40']);
    for (let x = 0; x < TILE; x += 1) {
      const depth = 5 + Math.round(rnd() * 5);
      const shade = rnd() < 0.5 ? '#5c9a3d' : '#69a844';
      c.fillStyle = shade;
      c.fillRect(x, 0, 1, depth);
    }
    speckle(c, rnd, 90, ['#4f8a34', '#74b04c']);
  });

  // 2: dirt, coarse brown grains.
  tile(ctx, 2, (c) => {
    c.fillStyle = '#8a5b34';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 420, ['#7a4f2d', '#96643a', '#6b4425', '#a06d40', '#5d3a20']);
  });

  // 3: stone, cool grey with hairline cracks.
  tile(ctx, 3, (c) => {
    c.fillStyle = '#7c8087';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 380, ['#8a8e95', '#6f737a', '#95999f', '#63676e']);
    c.strokeStyle = 'rgba(60,63,69,0.55)';
    c.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
      c.beginPath();
      let x = rnd() * TILE;
      let y = rnd() * TILE;
      c.moveTo(x, y);
      for (let s = 0; s < 4; s += 1) {
        x += (rnd() - 0.5) * 10;
        y += (rnd() - 0.5) * 10;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });

  // 4: wood side, vertical bark with knots.
  tile(ctx, 4, (c) => {
    c.fillStyle = '#6b4726';
    c.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 1) {
      if (rnd() < 0.32) {
        c.fillStyle = rnd() < 0.5 ? '#5a3a1e' : '#7d5730';
        c.fillRect(x, 0, 1, TILE);
      }
    }
    c.fillStyle = '#4a2f18';
    for (let i = 0; i < 3; i += 1) c.fillRect(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), 2, 3);
  });

  // 5: wood end, growth rings.
  tile(ctx, 5, (c) => {
    c.fillStyle = '#b1874e';
    c.fillRect(0, 0, TILE, TILE);
    c.strokeStyle = 'rgba(110,74,38,0.75)';
    for (let r = 3; r < 22; r += 3.4) {
      c.beginPath();
      c.arc(16, 16, r, 0, Math.PI * 2);
      c.stroke();
    }
    speckle(c, rnd, 60, ['#9e7642', '#c19a5f']);
  });

  // 6: leaves, deep green canopy with shadow gaps.
  tile(ctx, 6, (c) => {
    c.fillStyle = '#2f6b2c';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 460, ['#255a23', '#3a7c34', '#468c3c', '#1d4a1c', '#549a45']);
    c.fillStyle = '#16381a';
    for (let i = 0; i < 22; i += 1) c.fillRect(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), 1, 2);
  });

  // 7: glass, a pale pane with a lit frame and one long highlight.
  tile(ctx, 7, (c) => {
    c.fillStyle = 'rgba(178,222,236,0.20)';
    c.fillRect(0, 0, TILE, TILE);
    c.strokeStyle = 'rgba(224,246,255,0.92)';
    c.lineWidth = 2;
    c.strokeRect(1, 1, TILE - 2, TILE - 2);
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(6, TILE - 6);
    c.lineTo(TILE - 8, 7);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(TILE - 12, 6, 5, 5);
  });

  // 8: water, moving bands of blue, painted translucent so the sand under it reads through.
  tile(ctx, 8, (c) => {
    c.fillStyle = 'rgba(38,96,140,0.76)';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 160, ['#35789f', '#2a648d', '#3d84ad'], 0.7);
    c.fillStyle = 'rgba(168,224,246,0.5)';
    for (let i = 0; i < 6; i += 1) {
      const y = Math.floor(rnd() * TILE);
      const w = 6 + Math.floor(rnd() * 12);
      c.fillRect(Math.floor(rnd() * (TILE - w)), y, w, 1);
    }
  });

  // 9: sand, warm and fine-grained with a few shells.
  tile(ctx, 9, (c) => {
    c.fillStyle = '#d9c58a';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 460, ['#e3d09a', '#cbb67b', '#efe0b0', '#bfa870']);
    c.fillStyle = 'rgba(255,246,214,0.8)';
    for (let i = 0; i < 5; i += 1) c.fillRect(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), 2, 1);
  });

  // 10: bedrock, the dark floor nothing breaks.
  tile(ctx, 10, (c) => {
    c.fillStyle = '#33333a';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 420, ['#26262c', '#414148', '#1c1c21', '#4c4c55']);
    c.fillStyle = 'rgba(10,10,12,0.55)';
    for (let i = 0; i < 14; i += 1) c.fillRect(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), 3, 2);
  });

  // 11: ash rock, the grey-red stone of the deep hills.
  tile(ctx, 11, (c) => {
    c.fillStyle = '#5d5450';
    c.fillRect(0, 0, TILE, TILE);
    speckle(c, rnd, 420, ['#6b615c', '#4e4642', '#786b64', '#413a36']);
    c.fillStyle = 'rgba(120,60,40,0.35)';
    for (let i = 0; i < 8; i += 1) c.fillRect(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), 2, 2);
  });

  // 12-15 stay unpainted: the atlas is clamped, so nothing ever samples them.
  for (let i = 12; i < 16; i += 1) {
    tile(ctx, i, (c) => {
      c.fillStyle = '#000000';
      c.fillRect(0, 0, TILE, TILE);
    });
  }

  const sun = radial(128, [
    [0, 'rgba(255,255,246,1)'],
    [0.26, 'rgba(255,246,206,1)'],
    [0.34, 'rgba(255,186,104,0.9)'],
    [0.62, 'rgba(255,120,50,0.35)'],
    [1, 'rgba(255,90,30,0)'],
  ]);

  const moon = paintMoon(128);

  // The shard itself: a bright diamond with facets, drawn additively inside its halo.
  const shard = document.createElement('canvas');
  shard.width = 64;
  shard.height = 64;
  const sc = shard.getContext('2d');
  const diamond = [[32, 2], [62, 32], [32, 62], [2, 32]];
  const body = sc.createLinearGradient(32, 2, 32, 62);
  body.addColorStop(0, 'rgba(255,255,255,1)');
  body.addColorStop(0.45, 'rgba(190,244,255,1)');
  body.addColorStop(1, 'rgba(96,196,255,0.95)');
  sc.beginPath();
  diamond.forEach(([x, y], i) => (i === 0 ? sc.moveTo(x, y) : sc.lineTo(x, y)));
  sc.closePath();
  sc.fillStyle = body;
  sc.fill();
  sc.strokeStyle = 'rgba(255,255,255,0.95)';
  sc.lineWidth = 2;
  sc.stroke();
  sc.beginPath();
  sc.moveTo(32, 6);
  sc.lineTo(32, 58);
  sc.moveTo(8, 32);
  sc.lineTo(56, 32);
  sc.strokeStyle = 'rgba(255,255,255,0.5)';
  sc.lineWidth = 1.5;
  sc.stroke();

  const glow = radial(96, [
    [0, 'rgba(255,255,255,0.95)'],
    [0.16, 'rgba(206,246,255,0.9)'],
    [0.4, 'rgba(120,214,255,0.42)'],
    [0.72, 'rgba(70,160,255,0.12)'],
    [1, 'rgba(60,120,255,0)'],
  ]);

  return { atlas: canvas, sun, moon, glow, shard };
}
