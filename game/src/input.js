// Input: the keyboard and one locked mouse. Every frame the game asks for the look delta, the wish
// direction, the jump, the hotbar slot and whether a swing started — so nothing here knows about
// the world, and the rules never read a DOM event themselves.
const SENSITIVITY = 0.0022;
const MAX_PITCH = Math.PI / 2 - 0.02;

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    yaw: -0.6,
    pitch: -0.06,
    locked: false,
    digHeld: false,
    placeHeld: false,
    digPressed: false,
    placePressed: false,
    slot: -1,
    jumpPressed: false,
  };
  const listeners = { lock: [] };

  const isTypingTarget = (target) => target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

  window.addEventListener('keydown', (event) => {
    if (isTypingTarget(event.target)) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!keys.has('Space')) state.jumpPressed = true;
      keys.add('Space');
    }
    if (event.code.startsWith('Digit')) {
      const n = Number.parseInt(event.code.slice(5), 10);
      if (n >= 1 && n <= 6) state.slot = n - 1;
    }
    keys.add(event.code);
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    state.digHeld = false;
    state.placeHeld = false;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (!state.locked) return;
    if (event.button === 0) {
      state.digHeld = true;
      state.digPressed = true;
    } else if (event.button === 2) {
      state.placeHeld = true;
      state.placePressed = true;
      event.preventDefault();
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) state.digHeld = false;
    if (event.button === 2) state.placeHeld = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('mousemove', (event) => {
    if (!state.locked) return;
    state.yaw -= event.movementX * SENSITIVITY;
    state.pitch -= event.movementY * SENSITIVITY;
    state.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, state.pitch));
  });

  window.addEventListener('wheel', (event) => {
    if (!state.locked) return;
    const step = event.deltaY > 0 ? 1 : -1;
    state.slot = ((state.slot < 0 ? 0 : state.slot) + step + 6) % 6;
  }, { passive: true });

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
    if (!state.locked) {
      state.digHeld = false;
      state.placeHeld = false;
      keys.clear();
    }
    for (const fn of listeners.lock) fn(state.locked);
  });

  function requestLock() {
    if (state.locked) return;
    const request = canvas.requestPointerLock?.({ unadjustedMovement: false });
    if (request && typeof request.catch === 'function') request.catch(() => {});
  }

  function releaseLock() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  /** The direction the camera faces, as a unit vector. */
  function lookDirection() {
    const cosP = Math.cos(state.pitch);
    return [-Math.sin(state.yaw) * cosP, Math.sin(state.pitch), -Math.cos(state.yaw) * cosP];
  }

  /** The movement wish in the camera's frame: forward is W, right is D, both in [-1, 1]. */
  function wish() {
    const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const right = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    return { forward, right, sprint };
  }

  /** Take this frame's one-shot flags and slot change; held states stay as they are. */
  function take() {
    const out = {
      digPressed: state.digPressed,
      placePressed: state.placePressed,
      digHeld: state.digHeld,
      placeHeld: state.placeHeld,
      jumpPressed: state.jumpPressed,
      slot: state.slot,
      jump: keys.has('Space'),
      wish: wish(),
    };
    state.digPressed = false;
    state.placePressed = false;
    state.jumpPressed = false;
    state.slot = -1;
    return out;
  }

  return {
    state,
    take,
    wish,
    lookDirection,
    requestLock,
    releaseLock,
    onLockChange: (fn) => listeners.lock.push(fn),
    get locked() {
      return state.locked;
    },
    get yaw() {
      return state.yaw;
    },
    get pitch() {
      return state.pitch;
    },
    setLook(yaw, pitch) {
      state.yaw = yaw;
      state.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
    },
  };
}
