// The body: a box that walks on blocks. Horizontal speed comes from WASD in the direction the
// camera faces, gravity pulls it down, water slows both, and every move is swept one axis at a time
// against the voxels so it slides along walls instead of sticking to them. It also answers the one
// question the burn rule needs: how much of the sky can it see from where it stands?
import { PLAYER } from './config.js';
import { WATER } from './blocks.js';

const EPS = 1e-4;
const MAX_STEP = 0.2;

export function createPlayer(world) {
  const body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: false, inWater: false };

  const half = PLAYER.width / 2;

  /** Does the box at this position overlap a solid block? */
  function collides(x, y, z) {
    const x0 = Math.floor(x - half + EPS);
    const x1 = Math.floor(x + half - EPS);
    const y0 = Math.floor(y + EPS);
    const y1 = Math.floor(y + PLAYER.height - EPS);
    const z0 = Math.floor(z - half + EPS);
    const z1 = Math.floor(z + half - EPS);
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) {
        for (let bx = x0; bx <= x1; bx += 1) {
          if (world.solidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  function spawn(point) {
    body.x = point.x;
    body.y = point.y;
    body.z = point.z;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = false;
    body.inWater = false;
  }

  /** Is the box standing in water? Sampled at the chest, where the difference is felt. */
  function waterAt(x, y, z) {
    const bx = Math.floor(x);
    const by = Math.floor(y + PLAYER.height * 0.55);
    const bz = Math.floor(z);
    return world.get(bx, by, bz) === WATER || world.get(bx, Math.floor(y + 0.2), bz) === WATER;
  }

  /**
   * One step of movement. `wish` is the input pushed forward/right in the camera's frame, both in
   * [-1, 1]; `jump` is held or not. Returns nothing: the body is mutated in place.
   */
  function update(dt, yaw, wish, jump) {
    const inWater = waterAt(body.x, body.y, body.z);
    body.inWater = inWater;

    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Forward is where the camera looks on the ground plane; right is a quarter turn from it.
    const fx = -sinY;
    const fz = -cosY;
    const rx = cosY;
    const rz = -sinY;
    let wx = fx * wish.forward + rx * wish.right;
    let wz = fz * wish.forward + rz * wish.right;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) {
      wx /= wl;
      wz /= wl;
    }

    const speed = (wish.sprint && !inWater ? PLAYER.sprint : PLAYER.speed) * (inWater ? 0.64 : 1);
    const accel = (body.onGround ? PLAYER.accel : PLAYER.accel * 0.42) * dt;
    body.vx += (wx * speed - body.vx) * Math.min(1, accel);
    body.vz += (wz * speed - body.vz) * Math.min(1, accel);

    if (jump && body.onGround && !inWater) {
      body.vy = PLAYER.jump;
      body.onGround = false;
    } else if (jump && inWater) {
      body.vy = Math.min(body.vy + 14 * dt, 3.4);
    }

    body.vy -= PLAYER.gravity * dt * (inWater ? 0.3 : 1);
    if (inWater) body.vy = Math.max(body.vy, -2.6);
    else body.vy = Math.max(body.vy, -42);

    const dx = body.vx * dt;
    const dy = body.vy * dt;
    const dz = body.vz * dt;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / MAX_STEP));

    let blockedY = false;
    let blockedX = false;
    let blockedZ = false;
    for (let i = 0; i < steps; i += 1) {
      if (dx !== 0) {
        const nx = body.x + dx / steps;
        if (!collides(nx, body.y, body.z)) body.x = nx;
        else blockedX = true;
      }
      if (dz !== 0) {
        const nz = body.z + dz / steps;
        if (!collides(body.x, body.y, nz)) body.z = nz;
        else blockedZ = true;
      }
      if (dy !== 0) {
        const ny = body.y + dy / steps;
        if (!collides(body.x, ny, body.z)) body.y = ny;
        else blockedY = true;
      }
    }
    if (blockedX) body.vx = 0;
    if (blockedZ) body.vz = 0;
    if (blockedY) {
      body.onGround = dy < 0;
      body.vy = 0;
    } else {
      body.onGround = false;
    }
    // Standing on a ledge: a short probe catches the ground the swept move just skimmed.
    if (!body.onGround && body.vy <= 0 && collides(body.x, body.y - 0.06, body.z)) body.onGround = true;
    if (inWater) body.onGround = body.onGround || collides(body.x, body.y - 0.06, body.z);
  }

  /**
   * How much of the sky the body can see: a 3 by 3 sample of the space just above its head.
   * `covered` is 1 for a full roof, 0 under open sun; `enclosed` means a roof and four walls,
   * which is the only place the daylight cannot reach at all.
   */
  function exposure() {
    const headY = body.y + PLAYER.height + 0.06;
    let covered = 0;
    const r = half * 0.8;
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const x = Math.floor(body.x + i * r);
        const z = Math.floor(body.z + j * r);
        if (world.coveredAt(x, Math.floor(headY), z)) covered += 1;
      }
    }
    const roofed = covered >= 5;
    let walls = 0;
    if (roofed) {
      const bx = Math.floor(body.x);
      const bz = Math.floor(body.z);
      const feet = Math.floor(body.y + 0.9);
      const head = Math.floor(body.y + PLAYER.height - 0.2);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (world.opaqueAt(bx + ox, head, bz + oz) && world.opaqueAt(bx + ox, feet, bz + oz)) walls += 1;
      }
    }
    return { covered: covered / 9, roofed, enclosed: roofed && walls >= 4, walls };
  }

  /** The camera's eye, a little below the top of the head. */
  function eye() {
    return [body.x, body.y + PLAYER.eye, body.z];
  }

  return { body, spawn, update, exposure, eye, collides, waterAt };
}
