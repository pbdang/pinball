// physics.js — fixed-step pinball physics for NEBULA PINBALL.
// No randomness here except through the sim RNG passed in. The step is
// 1/120 s with two collision substeps, so fast balls cannot tunnel through
// thin walls. All collisions are circle-vs-segment or circle-vs-circle.

import {
  BALL_R, GRAVITY, STEP, MAX_BALL_SPEED, FLIPPER_LEN,
  FLIPPER_REST_LEFT, FLIPPER_UP_LEFT, FLIPPER_REST_RIGHT, FLIPPER_UP_RIGHT,
  FLIPPER_SPEED, FLIPPER_RETURN_SPEED,
} from './config.js';

export function makeBall(x, y) {
  return {
    x, y, vx: 0, vy: 0, r: BALL_R,
    // When set, the ball rides a ramp polyline: { points, t, speed }.
    ramp: null,
    // Trail of past positions for rendering (filled by the sim, capped).
    trail: [],
    alive: true,
  };
}

function clampSpeed(b) {
  const s2 = b.vx * b.vx + b.vy * b.vy;
  if (s2 > MAX_BALL_SPEED * MAX_BALL_SPEED) {
    const s = MAX_BALL_SPEED / Math.sqrt(s2);
    b.vx *= s;
    b.vy *= s;
  }
}

// Closest point on segment (x1,y1)-(x2,y2) to point (px,py).
function closestOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: x1 + dx * t, y: y1 + dy * t, t };
}

// Resolve a circle against a static segment. Returns the impact speed
// (normal component before the bounce) or 0 when there was no contact.
// `restitution` 0..1, `extra` an extra outward kick along the normal.
export function collideSegment(b, x1, y1, x2, y2, restitution, extra = 0) {
  const c = closestOnSegment(b.x, b.y, x1, y1, x2, y2);
  let nx = b.x - c.x;
  let ny = b.y - c.y;
  const d2 = nx * nx + ny * ny;
  const r = b.r;
  if (d2 >= r * r || d2 === 0) return 0;
  const d = Math.sqrt(d2);
  nx /= d;
  ny /= d;
  // Push out of the wall.
  b.x = c.x + nx * r;
  b.y = c.y + ny * r;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    const impact = -vn;
    b.vx -= (1 + restitution) * vn * nx;
    b.vy -= (1 + restitution) * vn * ny;
    if (extra) {
      b.vx += nx * extra;
      b.vy += ny * extra;
    }
    return impact;
  }
  return 0;
}

// Resolve a circle against a static circle (bumper / post).
export function collideCircle(b, cx, cy, cr, restitution, extra = 0) {
  let nx = b.x - cx;
  let ny = b.y - cy;
  const d = Math.hypot(nx, ny);
  const r = b.r + cr;
  if (d >= r || d === 0) return 0;
  nx /= d;
  ny /= d;
  b.x = cx + nx * r;
  b.y = cy + ny * r;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    const impact = -vn;
    b.vx -= (1 + restitution) * vn * nx;
    b.vy -= (1 + restitution) * vn * ny;
    if (extra) {
      b.vx += nx * extra;
      b.vy += ny * extra;
    }
    return impact;
  }
  return 0;
}

// A flipper: a rotating segment with a pivot, a rest angle and an up angle.
// The tip moves fast while swinging, and the ball picks up that velocity.
export function makeFlipper(px, py, side) {
  const rest = side === 'left' ? FLIPPER_REST_LEFT : FLIPPER_REST_RIGHT;
  const up = side === 'left' ? FLIPPER_UP_LEFT : FLIPPER_UP_RIGHT;
  return {
    px, py, side, len: FLIPPER_LEN,
    angle: rest, rest, up,
    // +1 swings toward `up`, -1 returns toward `rest`, 0 holds.
    dir: 0,
    angVel: 0,
    pressed: false,
    // Visual flash timer after a hit.
    flash: 0,
  };
}

export function flipperTip(f) {
  return {
    x: f.px + Math.cos(f.angle) * f.len,
    y: f.py + Math.sin(f.angle) * f.len,
  };
}

function stepFlipper(f, dt) {
  const target = f.pressed ? f.up : f.rest;
  const speed = f.pressed ? FLIPPER_SPEED : FLIPPER_RETURN_SPEED;
  const prev = f.angle;
  let next = prev;
  if (f.pressed) {
    // Left flipper swings counter-clockwise (angle decreases), right clockwise.
    next = f.side === 'left'
      ? Math.max(f.up, prev - speed * dt)
      : Math.min(f.up, prev + speed * dt);
  } else {
    next = f.side === 'left'
      ? Math.min(f.rest, prev + speed * dt)
      : Math.max(f.rest, prev - speed * dt);
  }
  f.angle = next;
  f.angVel = (next - prev) / dt;
  if (f.flash > 0) f.flash -= dt;
}

// Ball vs a moving flipper segment: the contact point inherits the
// flipper's surface velocity, which is what launches the ball.
export function collideFlipper(b, f, restitution) {
  const tip = flipperTip(f);
  const c = closestOnSegment(b.x, b.y, f.px, f.py, tip.x, tip.y);
  let nx = b.x - c.x;
  let ny = b.y - c.y;
  const d2 = nx * nx + ny * ny;
  if (d2 >= b.r * b.r || d2 === 0) return 0;
  const d = Math.sqrt(d2);
  nx /= d;
  ny /= d;
  b.x = c.x + nx * b.r;
  b.y = c.y + ny * b.r;
  // Surface velocity at the contact point: omega x r (2D, y down).
  const rx = c.x - f.px;
  const ry = c.y - f.py;
  const svx = -f.angVel * ry;
  const svy = f.angVel * rx;
  const rvx = b.vx - svx;
  const rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const impact = -vn;
    b.vx -= (1 + restitution) * vn * nx;
    b.vy -= (1 + restitution) * vn * ny;
    f.flash = 0.12;
    return impact;
  }
  return 0;
}

// Ramp riding: while attached, the ball follows the ramp polyline at its
// entry speed (slightly damped), ignoring table collisions, and is released
// at the far end with the ramp's exit velocity.
export function rampStep(b, dt) {
  const ramp = b.ramp;
  if (!ramp) return false;
  ramp.speed *= 1 - 0.35 * dt; // gentle friction along the tube
  ramp.t += (ramp.speed * dt) / ramp.length;
  if (ramp.t >= 1) {
    const end = ramp.points[ramp.points.length - 1];
    b.x = end[0];
    b.y = end[1];
    b.vx = ramp.exitVel.x;
    b.vy = ramp.exitVel.y;
    b.ramp = null;
    return 'released';
  }
  const pos = pointAlong(ramp.points, ramp.t * ramp.length);
  b.x = pos.x;
  b.y = pos.y;
  b.vx = pos.tx * ramp.speed;
  b.vy = pos.ty * ramp.speed;
  return true;
}

function polylineLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return len;
}

function pointAlong(points, dist) {
  let remaining = dist;
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    const seg = Math.hypot(x2 - x1, y2 - y1);
    if (remaining <= seg || i === points.length - 1) {
      const t = seg === 0 ? 0 : Math.min(1, remaining / seg);
      return {
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        tx: (x2 - x1) / (seg || 1),
        ty: (y2 - y1) / (seg || 1),
      };
    }
    remaining -= seg;
  }
  const last = points[points.length - 1];
  return { x: last[0], y: last[1], tx: 0, ty: 1 };
}

export function attachRamp(b, rampDef) {
  const points = rampDef.path;
  const length = polylineLength(points);
  const speed = Math.max(420, Math.hypot(b.vx, b.vy));
  b.ramp = { points, length, t: 0, speed, exitVel: rampDef.exitVel };
  b.x = points[0][0];
  b.y = points[0][1];
}

// One fixed step of ball motion: gravity + integrate + collide.
// Runs in 4 collision substeps (480 Hz) so a fast ball cannot tunnel
// through a thin rail. `collide` is a callback the table supplies:
// collide(b) -> events. Returns 'drained' when the ball fell below the
// drain line.
export function stepBall(b, dt, collide, drainY) {
  if (!b.alive) return null;
  if (b.ramp) {
    rampStep(b, dt);
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 10) b.trail.shift();
    return null;
  }
  const sub = dt / 4;
  for (let i = 0; i < 4; i++) {
    b.vy += GRAVITY * sub;
    b.x += b.vx * sub;
    b.y += b.vy * sub;
    clampSpeed(b);
    collide(b);
    if (!b.alive) break;
    if (b.ramp) break;
  }
  b.trail.push({ x: b.x, y: b.y });
  if (b.trail.length > 10) b.trail.shift();
  if (b.y - b.r > drainY) {
    b.alive = false;
    return 'drained';
  }
  return null;
}

export { STEP, stepFlipper };
