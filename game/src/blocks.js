// The block table: what each block is called, which atlas tile each of its faces shows, whether
// it stops the body, and whether it stops daylight. Air is id 0 and never drawn.
//
// Atlas tiles are numbered by the procedural painter in textures.js, in reading order of a 4 by 4
// sheet: 0 grass top, 1 grass side, 2 dirt, 3 stone, 4 wood side, 5 wood end, 6 leaves, 7 glass,
// 8 water, 9 sand, 10 bedrock, 11 ash rock.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAVES = 5;
export const GLASS = 6;
export const WATER = 7;
export const SAND = 8;
export const BEDROCK = 9;

/**
 * Each block: `tiles` names a tile for every face in the order +X, -X, +Y, -Y, +Z, -Z (a single
 * number means all six), `solid` stops the body, `opaque` stops daylight and hides neighbours,
 * `alpha` draws it in the see-through pass.
 */
export const BLOCKS = [
  { id: AIR, name: 'Air', tiles: 0, solid: false, opaque: false, alpha: 0 },
  { id: GRASS, name: 'Grass', tiles: [1, 1, 0, 2, 1, 1], solid: true, opaque: true, alpha: 0 },
  { id: DIRT, name: 'Dirt', tiles: 2, solid: true, opaque: true, alpha: 0 },
  { id: STONE, name: 'Stone', tiles: 3, solid: true, opaque: true, alpha: 0 },
  { id: WOOD, name: 'Wood', tiles: [4, 4, 5, 5, 4, 4], solid: true, opaque: true, alpha: 0 },
  { id: LEAVES, name: 'Leaves', tiles: 6, solid: true, opaque: true, alpha: 0 },
  { id: GLASS, name: 'Glass', tiles: 7, solid: true, opaque: true, alpha: 0.42 },
  { id: WATER, name: 'Water', tiles: 8, solid: false, opaque: false, alpha: 0.68 },
  { id: SAND, name: 'Sand', tiles: 9, solid: true, opaque: true, alpha: 0 },
  { id: BEDROCK, name: 'Bedrock', tiles: 10, solid: true, opaque: true, alpha: 0 },
];

/** The six hotbar blocks, in the order the number keys pick them: 1 to 6. */
export const HOTBAR = [GRASS, DIRT, STONE, WOOD, LEAVES, GLASS];

/** Each block's colour, used by the hotbar swatches and the HUD; kept beside the table so the UI
 * never has to read a texture to know what a block looks like. */
export const SWATCH = {
  [AIR]: '#000000',
  [GRASS]: '#5a9b3c',
  [DIRT]: '#8a5b34',
  [STONE]: '#7d8188',
  [WOOD]: '#6e4a27',
  [LEAVES]: '#357a35',
  [GLASS]: '#a9d9e6',
  [WATER]: '#2f6f9c',
  [SAND]: '#d9c58a',
  [BEDROCK]: '#33333a',
};

/** All six blocks: a flat copy of the table for the mesher's hot loop. */
export const SOLID = BLOCKS.map((b) => b.solid);
export const OPAQUE = BLOCKS.map((b) => b.opaque);
export const ALPHA = BLOCKS.map((b) => b.alpha);

/** A block's face tile: 0..15, the atlas cell. */
export function tileFor(id, face) {
  const t = BLOCKS[id].tiles;
  return Array.isArray(t) ? t[face] : t;
}
