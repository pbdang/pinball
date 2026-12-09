// input.js — keyboard + mouse input for NEBULA PINBALL.
// Flippers: Z / ArrowLeft (left), X / Slash / ArrowRight (right).
// Launch: hold Space / ArrowDown to charge the plunger, release to fire.
// Enter starts / restarts, P pauses, M mutes, R restarts the game.
// Mouse: pressing the left / right half of the table works the flippers;
// clicking anywhere starts the game from the attract screen.

export function makeInput(callbacks) {
  const input = {
    left: false,
    right: false,
    launchHeld: false,
    // Edge-triggered actions, consumed by the game loop each step.
    pressedStart: false,
    pressedPause: false,
    pressedMute: false,
    pressedRestart: false,
  };

  const LEFT_KEYS = new Set(['KeyZ', 'ArrowLeft']);
  const RIGHT_KEYS = new Set(['KeyX', 'Slash', 'ArrowRight']);
  const LAUNCH_KEYS = new Set(['Space', 'ArrowDown']);

  function onKeyDown(e) {
    if (e.repeat) return;
    if (LEFT_KEYS.has(e.code)) {
      input.left = true;
      callbacks.onFlipper?.('left', true);
      e.preventDefault();
    } else if (RIGHT_KEYS.has(e.code)) {
      input.right = true;
      callbacks.onFlipper?.('right', true);
      e.preventDefault();
    } else if (LAUNCH_KEYS.has(e.code)) {
      input.launchHeld = true;
      callbacks.onLaunch?.(true);
      e.preventDefault();
    } else if (e.code === 'Enter') {
      input.pressedStart = true;
      e.preventDefault();
    } else if (e.code === 'KeyP') {
      input.pressedPause = true;
    } else if (e.code === 'KeyM') {
      input.pressedMute = true;
    } else if (e.code === 'KeyR') {
      input.pressedRestart = true;
    }
  }

  function onKeyUp(e) {
    if (LEFT_KEYS.has(e.code)) {
      input.left = false;
      callbacks.onFlipper?.('left', false);
    } else if (RIGHT_KEYS.has(e.code)) {
      input.right = false;
      callbacks.onFlipper?.('right', false);
    } else if (LAUNCH_KEYS.has(e.code)) {
      input.launchHeld = false;
      callbacks.onLaunch?.(false);
    }
  }

  function onMouseDown(e) {
    callbacks.onUserGesture?.();
    const rect = callbacks.canvasRect?.();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const mid = rect.width / 2;
    if (x < mid) {
      input.left = true;
      callbacks.onFlipper?.('left', true);
    } else {
      input.right = true;
      callbacks.onFlipper?.('right', true);
    }
  }

  function onMouseUp(e) {
    const rect = callbacks.canvasRect?.();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const mid = rect.width / 2;
    if (x < mid) {
      input.left = false;
      callbacks.onFlipper?.('left', false);
    } else {
      input.right = false;
      callbacks.onFlipper?.('right', false);
    }
  }

  function onClick() {
    callbacks.onUserGesture?.();
    input.pressedStart = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('click', onClick);

  input.destroy = function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('click', onClick);
  };

  return input;
}
