// The day, modelled once and asked for every frame. One cycle starts at sunrise (phase 0), reaches
// noon at a quarter, sets at a half and passes midnight at three quarters. Everything the game and
// the renderer need from the sun — elevation, directions, sky colours, light colour, the clock and
// how long until dawn — is computed here from that single phase.
import { BURN, CYCLE } from './config.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mixColor = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// The palette of a scorched sky, in linear-ish 0..1 triples.
const NIGHT_ZENITH = [0.028, 0.04, 0.082];
const NIGHT_HORIZON = [0.072, 0.098, 0.176];
const DAY_ZENITH = [0.34, 0.50, 0.70];
const DAY_HORIZON = [0.85, 0.76, 0.60];
const DUSK_ZENITH = [0.16, 0.15, 0.30];
const DUSK_HORIZON = [0.82, 0.34, 0.15];
const MOON_LIGHT = [0.42, 0.53, 0.80];
const SUN_LIGHT = [1.0, 0.97, 0.90];
const DAWN_LIGHT = [1.0, 0.68, 0.46];

/** The sun's height in the sky for a point in the cycle: 1 at noon, -1 at midnight. */
export function sunElevation(phase) {
  return Math.sin(phase * Math.PI * 2);
}

/**
 * Read the sky at `time` seconds into the cycle. `night` is true once the sun is well down, which
 * is when shards may rise; `burn` is the strength of the daylight that hurts, 0 at night.
 */
export function readSky(time) {
  const phase = ((time / CYCLE) % 1 + 1) % 1;
  const elevation = sunElevation(phase);
  const dayAmount = smooth(0.02, 0.34, elevation);
  const glow = clamp(1 - Math.abs(elevation) / 0.3, 0, 1);
  const night = elevation < -0.06;
  const day = elevation > 0.04;

  const baseZenith = mixColor(NIGHT_ZENITH, DAY_ZENITH, dayAmount);
  const baseHorizon = mixColor(NIGHT_HORIZON, DAY_HORIZON, dayAmount);
  const zenith = mixColor(baseZenith, DUSK_ZENITH, glow * 0.55);
  const horizon = mixColor(baseHorizon, DUSK_HORIZON, glow * 0.8);

  const light = mixColor(MOON_LIGHT, SUN_LIGHT, dayAmount);
  const lightColor = mixColor(light, DAWN_LIGHT, glow * 0.45);

  // Sun and moon ride opposite ends of one tilted arc.
  const sunDir = [Math.cos(phase * Math.PI * 2) * 0.95, elevation, 0.28];
  const len = Math.hypot(sunDir[0], sunDir[1], sunDir[2]);
  sunDir[0] /= len;
  sunDir[1] /= len;
  sunDir[2] /= len;

  const burn = Math.pow(clamp((elevation - 0.02) / 0.3, 0, 1), 0.8);
  const toSunrise = phase <= 0.001 ? 0 : (1 - phase) * CYCLE;
  const toSunset = phase < 0.5 ? (0.5 - phase) * CYCLE : 0;

  const hours = (phase * 24 + 6) % 24;
  const hh = Math.floor(hours);
  const mm = Math.floor((hours - hh) * 60);
  const clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

  return {
    phase,
    elevation,
    sunDir,
    moonDir: [-sunDir[0], -sunDir[1], -sunDir[2]],
    day,
    night,
    burn,
    zenith,
    horizon,
    fog: mixColor(horizon, zenith, 0.35),
    light: lightColor,
    lightStrong: 0.64 + dayAmount * 0.46,
    clock,
    toSunrise,
    toSunset,
    dawnWarning: !day && toSunrise <= BURN.warning,
    dawnIn: Math.ceil(toSunrise),
  };
}
