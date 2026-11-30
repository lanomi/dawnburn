// The renderer: one WebGL2 context, four tiny programs, and the per-frame pass order — sky
// gradient, sun, moon and stars, the opaque world, the see-through pass (water and glass), the
// shards' additive halos, then the outline of the block the crosshair is on.
import { REBUILDS_PER_FRAME } from './config.js';
import { createProgram, lookAt, mat4, multiply, perspective, uploadMesh, freeMesh } from './gl.js';
import { meshChunk } from './mesher.js';

const WORLD_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in float aLight;
uniform mat4 uViewProj;
out vec2 vUV;
out float vLight;
out float vDepth;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  vUV = aUV;
  vLight = aLight;
  vDepth = clip.w;
}`;

const WORLD_FS = `#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uTint;
uniform float uAlpha;
uniform vec3 uFog;
uniform vec2 uFogRange;
in vec2 vUV;
in float vLight;
in float vDepth;
out vec4 outColor;
void main() {
  vec4 texel = texture(uAtlas, vUV);
  if (texel.a < 0.03) discard;
  vec3 color = texel.rgb * vLight * uTint;
  float fog = clamp((vDepth - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
  color = mix(color, uFog, fog * 0.9);
  outColor = vec4(color, texel.a * uAlpha);
}`;

const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uSplit;
in vec2 vUV;
out vec4 outColor;
void main() {
  float up = clamp((vUV.y - uSplit) / max(1.0 - uSplit, 0.001), 0.0, 1.0);
  vec3 color = mix(uHorizon, uZenith, pow(up, 0.72));
  float below = clamp((uSplit - vUV.y) / max(uSplit, 0.001), 0.0, 1.0);
  color *= 1.0 - below * 0.42;
  outColor = vec4(color, 1.0);
}`;

const SPRITE_VS = `#version 300 es
layout(location = 0) in vec3 aCenter;
layout(location = 1) in vec2 aCorner;
layout(location = 2) in float aSize;
layout(location = 3) in float aAlpha;
uniform mat4 uViewProj;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vCorner;
out float vAlpha;
void main() {
  vec3 world = aCenter + uRight * aCorner.x * aSize + uUp * aCorner.y * aSize;
  gl_Position = uViewProj * vec4(world, 1.0);
  vCorner = aCorner;
  vAlpha = aAlpha;
}`;

const SPRITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSprite;
uniform vec3 uColor;
in vec2 vCorner;
in float vAlpha;
out vec4 outColor;
void main() {
  float mask = texture(uSprite, vCorner * 0.5 + 0.5).a;
  float a = mask * vAlpha;
  outColor = vec4(uColor * a, a);
}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  outColor = vec4(uColor, 0.9);
}`;

const QUAD = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];

/** A canvas-backed texture; `smooth` picks LINEAR (sprites) or NEAREST (block atlas). */
function makeTexture(gl, source, smooth) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** A tiny dynamic vertex buffer for the per-frame sprites and the block outline. */
function dynamicBuffer(gl, floats) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, floats * 4, gl.DYNAMIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbo };
}

export function createRenderer(canvas, world, textures) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('this browser has no WebGL2 context');

  const worldProgram = createProgram(gl, WORLD_VS, WORLD_FS);
  const skyProgram = createProgram(gl, SKY_VS, SKY_FS);
  const spriteProgram = createProgram(gl, SPRITE_VS, SPRITE_FS);
  const lineProgram = createProgram(gl, LINE_VS, LINE_FS);

  const atlasTex = makeTexture(gl, textures.atlas, false);
  const sunTex = makeTexture(gl, textures.sun, true);
  const moonTex = makeTexture(gl, textures.moon, true);
  const glowTex = makeTexture(gl, textures.glow, true);
  const shardTex = makeTexture(gl, textures.shard, true);

  // Full-screen triangle for the sky.
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);

  // Sprites: room for the sun, the moon, 140 stars and a dozen shards.
  const MAX_SPRITES = 168;
  const spriteBuffer = dynamicBuffer(gl, MAX_SPRITES * 4 * 7);
  gl.bindVertexArray(spriteBuffer.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer.vbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 20);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 28, 24);
  gl.bindVertexArray(null);
  const spriteData = new Float32Array(MAX_SPRITES * 4 * 7);

  const lineBuffer = dynamicBuffer(gl, 24 * 3);
  gl.bindVertexArray(lineBuffer.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer.vbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);
  const lineData = new Float32Array(24 * 3);

  const chunks = new Map();
  let viewProjection = mat4();
  const fog = [0, 0, 0];
  let stars = [];

  /** Scatter a fixed star field on a sphere: the same sky every night. */
  function makeStars(seed) {
    let s = seed >>> 0;
    const rnd = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const out = [];
    for (let i = 0; i < 120; i += 1) {
      const theta = rnd() * Math.PI * 2;
      const y = 0.08 + rnd() * 0.92;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      out.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, size: 0.9 + rnd() * 1.7, alpha: 0.35 + rnd() * 0.65 });
    }
    return out;
  }
  stars = makeStars(world.seed ^ 0x51a2);

  /** Build or rebuild every chunk the world has marked dirty, a few per frame. */
  function rebuildChunks(limit = REBUILDS_PER_FRAME, all = false) {
    let built = 0;
    for (const key of [...world.dirty]) {
      if (!all && built >= limit) break;
      world.dirty.delete(key);
      const cx = key % world.chunksX;
      const cz = Math.floor(key / world.chunksX);
      const mesh = meshChunk(world, cx, cz);
      const old = chunks.get(key);
      if (old) {
        freeMesh(gl, old.opaque);
        freeMesh(gl, old.alpha);
      }
      chunks.set(key, { opaque: uploadMesh(gl, mesh.opaque), alpha: uploadMesh(gl, mesh.alpha) });
      built += 1;
    }
    return built;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  /** Push one sprite (a billboard quad) into the shared buffer; returns verts written. */
  function pushSprite(at, cx, cy, cz, size, alpha) {
    for (let i = 0; i < 6; i += 1) {
      const o = (at + i) * 7;
      spriteData[o] = cx;
      spriteData[o + 1] = cy;
      spriteData[o + 2] = cz;
      spriteData[o + 3] = QUAD[i][0];
      spriteData[o + 4] = QUAD[i][1];
      spriteData[o + 5] = size;
      spriteData[o + 6] = alpha;
    }
    return 6;
  }

  /**
   * Draw one frame. `state` carries the camera, the sky reading, the shards in the world and the
   * block under the crosshair (or null).
   */
  function draw(state) {
    const { eye, yaw, pitch, sky, shards, target, time } = state;
    resize();
    const width = canvas.width;
    const height = canvas.height;
    gl.viewport(0, 0, width, height);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const forward = [-sinY * cosP, sinP, -cosY * cosP];
    const right = [cosY, 0, -sinY];
    const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];

    const proj = perspective((70 * Math.PI) / 180, width / height, 0.08, 420);
    const view = lookAt(eye, [eye[0] + forward[0], eye[1] + forward[1], eye[2] + forward[2]], [0, 1, 0]);
    viewProjection = multiply(proj, view);

    fog[0] = sky.fog[0];
    fog[1] = sky.fog[1];
    fog[2] = sky.fog[2];

    gl.clearColor(fog[0], fog[1], fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ---- sky gradient ----
    // The sky is the one pass that must not blend: blending left on from last frame's sprites
    // would add the gradient onto the clear colour and wash the whole sky to white.
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProgram.program);
    gl.uniform3fv(skyProgram.uniform('uZenith'), sky.zenith);
    gl.uniform3fv(skyProgram.uniform('uHorizon'), sky.horizon);
    gl.uniform1f(skyProgram.uniform('uSplit'), Math.min(0.92, Math.max(0.1, 0.46 - pitch * 0.42)));
    gl.bindVertexArray(skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- sun, moon and stars ----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(spriteProgram.program);
    gl.uniformMatrix4fv(spriteProgram.uniform('uViewProj'), false, viewProjection);
    gl.uniform3fv(spriteProgram.uniform('uRight'), right);
    gl.uniform3fv(spriteProgram.uniform('uUp'), up);
    gl.uniform1i(spriteProgram.uniform('uSprite'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(spriteBuffer.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer.vbo);

    const skyDistance = 330;
    let spriteCount = 0;
    const starFade = Math.min(1, Math.max(0, -sky.elevation * 3.2 - 0.05));
    if (starFade > 0.01) {
      for (const star of stars) {
        if (star.y < 0.05) continue;
        spriteCount += pushSprite(
          spriteCount,
          eye[0] + star.x * skyDistance,
          eye[1] + star.y * skyDistance,
          eye[2] + star.z * skyDistance,
          star.size,
          star.alpha * starFade,
        );
      }
    }
    gl.uniform3f(spriteProgram.uniform('uColor'), 0.95, 0.97, 1.0);
    gl.bindTexture(gl.TEXTURE_2D, glowTex);
    if (spriteCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, spriteCount * 7));
      gl.drawArrays(gl.TRIANGLES, 0, spriteCount);
    }

    const sunAt = spriteCount;
    const sunVisible = sky.sunDir[1] > -0.12;
    if (sunVisible) {
      const fade = Math.min(1, Math.max(0, (sky.sunDir[1] + 0.12) * 4));
      spriteCount += pushSprite(spriteCount, eye[0] + sky.sunDir[0] * skyDistance, eye[1] + sky.sunDir[1] * skyDistance, eye[2] + sky.sunDir[2] * skyDistance, 30 + sky.burn * 10, fade);
      gl.uniform3f(spriteProgram.uniform('uColor'), 1.0, 0.74, 0.42);
      gl.bindTexture(gl.TEXTURE_2D, sunTex);
      gl.bufferSubData(gl.ARRAY_BUFFER, sunAt * 28, spriteData.subarray(sunAt * 7, spriteCount * 7));
      gl.drawArrays(gl.TRIANGLES, sunAt, 6);
    }

    const moonAt = spriteCount;
    const moonVisible = sky.moonDir[1] > -0.1;
    if (moonVisible) {
      const fade = Math.min(1, Math.max(0, (sky.moonDir[1] + 0.1) * 3.5));
      spriteCount += pushSprite(spriteCount, eye[0] + sky.moonDir[0] * skyDistance, eye[1] + sky.moonDir[1] * skyDistance, eye[2] + sky.moonDir[2] * skyDistance, 22, fade);
      gl.bindTexture(gl.TEXTURE_2D, moonTex);
      gl.uniform3f(spriteProgram.uniform('uColor'), 0.86, 0.93, 1.0);
      gl.bufferSubData(gl.ARRAY_BUFFER, moonAt * 28, spriteData.subarray(moonAt * 7, spriteCount * 7));
      gl.drawArrays(gl.TRIANGLES, moonAt, 6);
    }

    // ---- opaque world ----
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(worldProgram.program);
    gl.uniformMatrix4fv(worldProgram.uniform('uViewProj'), false, viewProjection);
    gl.uniform3f(worldProgram.uniform('uTint'), sky.light[0] * sky.lightStrong, sky.light[1] * sky.lightStrong, sky.light[2] * sky.lightStrong);
    gl.uniform1f(worldProgram.uniform('uAlpha'), 1);
    gl.uniform3fv(worldProgram.uniform('uFog'), fog);
    gl.uniform2f(worldProgram.uniform('uFogRange'), 116, 232);
    gl.uniform1i(worldProgram.uniform('uAtlas'), 0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);

    for (const chunk of chunks.values()) {
      if (!chunk.opaque) continue;
      gl.bindVertexArray(chunk.opaque.vao);
      gl.drawElements(gl.TRIANGLES, chunk.opaque.count, gl.UNSIGNED_INT, 0);
    }

    // ---- see-through pass: glass and water ----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(worldProgram.uniform('uAlpha'), 1);
    for (const chunk of chunks.values()) {
      if (!chunk.alpha) continue;
      gl.bindVertexArray(chunk.alpha.vao);
      gl.drawElements(gl.TRIANGLES, chunk.alpha.count, gl.UNSIGNED_INT, 0);
    }

    // ---- moonshard halos ----
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(spriteProgram.program);
    gl.uniformMatrix4fv(spriteProgram.uniform('uViewProj'), false, viewProjection);
    gl.uniform3fv(spriteProgram.uniform('uRight'), right);
    gl.uniform3fv(spriteProgram.uniform('uUp'), up);
    gl.uniform3f(spriteProgram.uniform('uColor'), 0.62, 0.92, 1.0);
    gl.bindTexture(gl.TEXTURE_2D, glowTex);
    gl.bindVertexArray(spriteBuffer.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer.vbo);
    let shardVerts = 0;
    for (const shard of shards) {
      const bob = Math.sin(time * 1.9 + shard.phase) * 0.22;
      const pulse = 0.72 + 0.28 * Math.sin(time * 3.4 + shard.phase);
      shardVerts += pushSprite(shardVerts, shard.x, shard.y + bob + 0.15, shard.z, 2.2 * pulse, shard.alpha);
    }
    if (shardVerts > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, shardVerts * 7));
      gl.drawArrays(gl.TRIANGLES, 0, shardVerts);
    }
    // The crystal inside the halo: small, bright, and spinning with the pulse.
    gl.bindTexture(gl.TEXTURE_2D, shardTex);
    gl.uniform3f(spriteProgram.uniform('uColor'), 1.0, 1.0, 1.0);
    let coreVerts = 0;
    for (const shard of shards) {
      const bob = Math.sin(time * 1.9 + shard.phase) * 0.22;
      const spin = 0.82 + 0.18 * Math.sin(time * 2.6 + shard.phase);
      coreVerts += pushSprite(coreVerts, shard.x, shard.y + bob + 0.15, shard.z, 0.62 * spin, shard.alpha);
    }
    if (coreVerts > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, coreVerts * 7));
      gl.drawArrays(gl.TRIANGLES, 0, coreVerts);
    }

    // ---- the block under the crosshair ----
    if (target) {
      gl.useProgram(lineProgram.program);
      gl.uniformMatrix4fv(lineProgram.uniform('uViewProj'), false, viewProjection);
      gl.uniform3f(lineProgram.uniform('uColor'), 1, 0.82, 0.46);
      gl.bindVertexArray(lineBuffer.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer.vbo);
      const e = 0.004;
      const x0 = target.x - e;
      const y0 = target.y - e;
      const z0 = target.z - e;
      const x1 = target.x + 1 + e;
      const y1 = target.y + 1 + e;
      const z1 = target.z + 1 + e;
      const edges = [
        [x0, y0, z0, x1, y0, z0], [x0, y0, z1, x1, y0, z1], [x0, y1, z0, x1, y1, z0], [x0, y1, z1, x1, y1, z1],
        [x0, y0, z0, x0, y1, z0], [x1, y0, z0, x1, y1, z0], [x0, y0, z1, x0, y1, z1], [x1, y0, z1, x1, y1, z1],
        [x0, y0, z0, x0, y0, z1], [x1, y0, z0, x1, y0, z1], [x0, y1, z0, x0, y1, z1], [x1, y1, z0, x1, y1, z1],
      ];
      for (let i = 0; i < 12; i += 1) {
        lineData.set(edges[i], i * 6);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.LINES, 0, 24);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  return {
    gl,
    draw,
    resize,
    rebuildChunks,
    chunkCount: () => chunks.size,
    triangleCount: () => {
      let total = 0;
      for (const c of chunks.values()) total += ((c.opaque?.count ?? 0) + (c.alpha?.count ?? 0)) / 3;
      return total;
    },
  };
}
