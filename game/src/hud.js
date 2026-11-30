// The interface: plain DOM over the canvas. One update per frame writes only what changed, so the
// HUD costs nothing between seconds, and the overlay screens are toggled, never rebuilt.
import { HOTBAR, SWATCH } from './blocks.js';
import { SHARD } from './config.js';

const $ = (id) => document.getElementById(id);

export function createHud() {
  const refs = {
    hud: $('hud'),
    day: $('dayNum'),
    clock: $('clock'),
    phase: $('phase'),
    shardCount: $('shardCount'),
    shardDots: $('shardDots'),
    score: $('score'),
    healthFill: $('healthFill'),
    exposure: $('exposure'),
    slots: [...document.querySelectorAll('#hotbar .slot')],
    alert: $('alert'),
    alertTime: $('alertTime'),
    toast: $('toast'),
    title: $('title'),
    end: $('end'),
    endKicker: $('endKicker'),
    endTitle: $('endTitle'),
    endReason: $('endReason'),
    endShards: $('endShards'),
    endNights: $('endNights'),
    endScore: $('endScore'),
    pause: $('pause'),
  };

  for (let i = 0; i < SHARD.goal; i += 1) refs.shardDots.appendChild(document.createElement('i'));
  const dots = [...refs.shardDots.children];
  for (const slot of refs.slots) {
    const swatch = slot.querySelector('.swatch');
    const id = Number.parseInt(swatch.dataset.block, 10);
    swatch.style.background = SWATCH[id] ?? '#888';
  }

  const cache = { day: '', clock: '', phase: '', shards: -1, score: -1, health: -1, exposure: '', slot: -1, alert: null, toast: '' };

  /** Paint the HUD for this frame; only changed fields touch the DOM. */
  function update(game, sky, exposure) {
    const { run } = game;
    const day = `DAY ${run.day}`;
    if (day !== cache.day) {
      refs.day.textContent = day;
      cache.day = day;
    }
    if (sky.clock !== cache.clock) {
      refs.clock.textContent = sky.clock;
      cache.clock = sky.clock;
    }
    const phase = sky.night ? 'NIGHT — SAFE' : sky.day ? 'DAY — BURNING' : sky.elevation > 0 ? 'DAWN' : 'DUSK';
    if (phase !== cache.phase) {
      refs.phase.textContent = phase;
      refs.phase.style.color = sky.night ? 'var(--moon)' : sky.day ? 'var(--ember)' : 'var(--gold)';
      cache.phase = phase;
    }
    if (run.collected !== cache.shards) {
      refs.shardCount.innerHTML = `${run.collected} <span class="of">/ ${SHARD.goal}</span>`;
      for (let i = 0; i < dots.length; i += 1) dots[i].classList.toggle('on', i < run.collected);
      cache.shards = run.collected;
    }
    if (run.score !== cache.score) {
      refs.score.textContent = String(run.score);
      cache.score = run.score;
    }
    const pct = Math.max(0, Math.min(100, run.health));
    if (Math.round(pct) !== cache.health) {
      refs.healthFill.style.width = `${pct}%`;
      refs.healthFill.classList.toggle('low', pct < 34);
      cache.health = Math.round(pct);
    }

    let label = 'NIGHT — HEALING';
    let cls = 'exposure safe';
    if (sky.day && sky.burn > 0.02) {
      if (exposure.enclosed) {
        label = 'SHELTERED';
        cls = 'exposure safe';
      } else if (exposure.roofed) {
        label = 'IN SHADE — SLOWED';
        cls = 'exposure shade';
      } else {
        label = 'BURNING';
        cls = 'exposure burn';
      }
    } else if (!sky.night) {
      label = 'TWILIGHT — SAFE';
      cls = 'exposure safe';
    }
    if (label !== cache.exposure) {
      refs.exposure.textContent = label;
      refs.exposure.className = cls;
      cache.exposure = label;
    }

    if (run.slot !== cache.slot) {
      refs.slots.forEach((slot, i) => slot.classList.toggle('active', i === run.slot));
      cache.slot = run.slot;
    }

    const alert = run.mode === 'play' && sky.dawnWarning;
    if (alert !== cache.alert) {
      refs.alert.classList.toggle('hidden', !alert);
      cache.alert = alert;
    }
    if (alert) refs.alertTime.textContent = String(Math.max(1, Math.ceil(sky.toSunrise)));

    const toast = run.mode === 'play' && run.messageAge < 3.2 && run.message !== '' ? run.message : '';
    if (toast !== cache.toast) {
      refs.toast.textContent = toast;
      refs.toast.classList.toggle('hidden', toast === '');
      cache.toast = toast;
    }
  }

  function showTitle(visible) {
    refs.title.classList.toggle('hidden', !visible);
    refs.hud.classList.toggle('hidden', visible);
  }

  function showPause(visible) {
    refs.pause.classList.toggle('hidden', !visible);
  }

  function showEnd(win, run) {
    refs.end.classList.toggle('hidden', false);
    refs.end.classList.toggle('won', win);
    refs.endKicker.textContent = win ? 'THE LAST SHARD' : 'THE RUN ENDS';
    refs.endTitle.textContent = win ? 'DAYBREAK SURVIVED' : 'ASHES';
    refs.endReason.textContent = win
      ? `Twelve moonshards. The dawn finds you still breathing.`
      : run.cause === 'burn'
        ? 'The sunlight took the last of your health. Build a roof before the next dawn.'
        : 'The run is over.';
    refs.endShards.textContent = String(run.collected);
    refs.endNights.textContent = String(run.nights);
    refs.endScore.textContent = String(run.score);
  }

  function hideEnd() {
    refs.end.classList.add('hidden');
  }

  return { refs, update, showTitle, showPause, showEnd, hideEnd };
}
