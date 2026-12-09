// table.js — the playfield features of NEBULA PINBALL and their physics.
// Owns bumpers, slingshots, rollover lanes, drop targets, the comet
// spinner, the ball-lock saucer, both ramps, the kickback and the plunger
// lane. Each feature reports what happened as an event; scoring and
// missions live in main.js, which consumes the events.

import { GEOMETRY, KICKBACK_VY } from './config.js';
import {
  collideSegment, collideCircle, attachRamp,
} from './physics.js';

export function makeTable() {
  return {
    bumpers: GEOMETRY.bumpers.map((b) => ({ ...b, flash: 0 })),
    lanesLit: [false, false, false],
    targetsDown: [false, false, false],
    spinnerAngle: 0.6,
    spinnerVel: 0,
    spinnerTurns: 0,
    // How much angle has accumulated since the last spin point.
    spinnerAccum: 0,
    slingFlash: { left: 0, right: 0 },
    lockCount: 0,
    saucerFlash: 0,
    rampRides: { left: 0, right: 0 },
    kickbackLit: false,
    // Plunger charge 0..1 while the player holds the launch key.
    plungerPower: 0,
    plungerCharging: false,
  };
}

// Reset the per-ball features when a new ball is served.
export function resetBallFeatures(t) {
  t.lanesLit = [false, false, false];
  t.targetsDown = [false, false, false];
  t.plungerPower = 0;
  t.plungerCharging = false;
}

export function resetGameFeatures(t) {
  resetBallFeatures(t);
  t.lockCount = 0;
  t.rampRides = { left: 0, right: 0 };
  t.kickbackLit = false;
  t.spinnerTurns = 0;
  t.spinnerAccum = 0;
}

// One collision pass for a ball. Returns an array of events.
export function collideTable(t, b, dt) {
  const events = [];
  // Walls.
  for (const w of GEOMETRY.walls) {
    collideSegment(b, w.x1, w.y1, w.x2, w.y2, 0.35);
  }
  // Pop bumpers: hard kick + flash.
  t.bumpers.forEach((bp, i) => {
    const impact = collideCircle(b, bp.x, bp.y, bp.r, 0.85, 300);
    if (impact > 60) {
      bp.flash = 0.22;
      events.push({ type: 'bumper', index: i, x: bp.x, y: bp.y, impact });
    }
    if (bp.flash > 0) bp.flash -= dt;
  });
  // Slingshots: three segments each; a hit kicks the ball away.
  for (const s of GEOMETRY.slings) {
    const segs = [
      [s.x1, s.y1, s.x2, s.y2],
      [s.x2, s.y2, s.x3, s.y3],
      [s.x3, s.y3, s.x1, s.y1],
    ];
    for (const [x1, y1, x2, y2] of segs) {
      const impact = collideSegment(b, x1, y1, x2, y2, 0.55, 300);
      if (impact > 90) {
        t.slingFlash[s.side] = 0.18;
        events.push({ type: 'sling', side: s.side, x: b.x, y: b.y });
        break;
      }
    }
    if (t.slingFlash[s.side] > 0) t.slingFlash[s.side] -= dt;
  }
  // Rollover lanes N / E / B.
  GEOMETRY.lanes.forEach((lane, i) => {
    if (t.lanesLit[i]) return;
    const d = Math.hypot(b.x - lane.x, b.y - lane.y);
    if (d < lane.r + b.r * 0.5) {
      t.lanesLit[i] = true;
      events.push({ type: 'lane', index: i, letter: lane.letter, x: lane.x, y: lane.y });
    }
  });
  // Asteroid drop targets.
  GEOMETRY.dropTargets.forEach((tg, i) => {
    if (t.targetsDown[i]) return;
    const impact = collideCircle(b, tg.x, tg.y, tg.r, 0.5);
    if (impact > 40) {
      t.targetsDown[i] = true;
      events.push({ type: 'target', index: i, x: tg.x, y: tg.y });
    }
  });
  // Comet spinner: a free-spinning segment. Hits add spin; every half turn
  // scores.
  {
    const sp = GEOMETRY.spinner;
    const dx = Math.cos(t.spinnerAngle) * (sp.len / 2);
    const dy = Math.sin(t.spinnerAngle) * (sp.len / 2);
    const impact = collideSegment(b, sp.x - dx, sp.y - dy, sp.x + dx, sp.y + dy, 0.4, 60);
    if (impact > 40) {
      // Torque from the ball's velocity across the spinner arm.
      const cross = (b.vx * dy - b.vy * dx) / (sp.len / 2);
      t.spinnerVel += cross * 0.02;
      events.push({ type: 'spinner-hit', x: sp.x, y: sp.y });
    }
    const prevAngle = t.spinnerAngle;
    t.spinnerVel *= 1 - 1.6 * dt;
    if (Math.abs(t.spinnerVel) > 14) t.spinnerVel = Math.sign(t.spinnerVel) * 14;
    t.spinnerAngle += t.spinnerVel * dt;
    t.spinnerAccum += t.spinnerAngle - prevAngle;
    if (Math.abs(t.spinnerAccum) >= Math.PI) {
      const turns = Math.trunc(t.spinnerAccum / Math.PI);
      t.spinnerAccum -= turns * Math.PI;
      t.spinnerTurns += Math.abs(turns);
      events.push({ type: 'spinner', turns: Math.abs(turns), x: sp.x, y: sp.y });
    }
  }
  // Ball-lock saucer: slow balls touching the rim are captured, fast ones
  // bounce off. The capture check uses the same reach as the collision
  // (saucer radius + ball radius): the ball's center can never get closer
  // than that, so checking the saucer radius alone could never fire.
  {
    const sc = GEOMETRY.lockSaucer;
    const d = Math.hypot(b.x - sc.x, b.y - sc.y);
    const speed = Math.hypot(b.vx, b.vy);
    if (d < sc.r + b.r && speed < 520 && b.ramp === null) {
      t.saucerFlash = 0.4;
      events.push({ type: 'lock', x: sc.x, y: sc.y, ball: b });
    } else {
      collideCircle(b, sc.x, sc.y, sc.r, 0.5);
    }
    if (t.saucerFlash > 0) t.saucerFlash -= dt;
  }
  // Ramp mouths: a ball moving up through a mouth rides the ramp.
  for (const side of ['left', 'right']) {
    const ramp = GEOMETRY.ramps[side];
    if (b.ramp) break;
    const d = Math.hypot(b.x - ramp.mouth.x, b.y - ramp.mouth.y);
    if (d < ramp.mouth.r && b.vy < -60) {
      attachRamp(b, ramp);
      t.rampRides[side] += 1;
      events.push({ type: 'ramp', side, phase: 'enter' });
    }
  }
  // Kickback in the left outlane.
  if (t.kickbackLit && b.x < 70 && b.y > 700 && b.y < 900 && b.vy > 0) {
    t.kickbackLit = false;
    b.vy = KICKBACK_VY;
    b.vx = 170;
    events.push({ type: 'kickback', x: GEOMETRY.kickback.x, y: GEOMETRY.kickback.y });
  }
  return events;
}

// Charge the plunger while held; release launches the ball.
export function plungerStep(t, b, dt, holding) {
  if (!b || b.x <= 556) return 0;
  if (holding) {
    t.plungerCharging = true;
    // Power oscillates 0..1..0 so timing matters (classic skill shot).
    t.plungerPower += dt * 1.4;
    if (t.plungerPower > 1) t.plungerPower = 2 - t.plungerPower;
    if (t.plungerPower < 0) t.plungerPower = -t.plungerPower;
    return 0;
  }
  if (t.plungerCharging) {
    t.plungerCharging = false;
    const power = t.plungerPower;
    t.plungerPower = 0;
    return power;
  }
  return 0;
}
