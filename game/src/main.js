// main.js — game orchestration for NEBULA PINBALL.
// Owns the game state, the fixed-step loop, scoring, ball save, multiball
// serving, high scores and the deterministic screenshot runner. Physics
// lives in physics.js, features in table.js, progression in missions.js.

import {
  VIEW_W, VIEW_H, TABLE_X, TABLE_Y, GEOMETRY, STEP, BALL_SAVE_SECONDS,
  PLUNGE_MIN_VY, PLUNGE_MAX_VY, PTS, JACKPOT_BASE, WIZARD_JACKPOT,
  LOCKS_FOR_MULTIBALL,
} from './config.js';
import { makeRng } from './random.js';
import {
  makeBall, makeFlipper, stepFlipper, collideFlipper, stepBall,
} from './physics.js';
import { makeTable, resetBallFeatures, resetGameFeatures, collideTable, plungerStep } from './table.js';
import {
  makeProgress, resetProgress, currentMission, scoreHit, progressStep,
  setBanner, addMission, startMultiball, endMultiball, bumperDuringMultiball,
  collectJackpot,
} from './missions.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { drawGame, initBackground } from './render.js';
import { shotPlan } from './shots.js';

const SCORE_KEY = 'nebula-pinball-top5';

export function makeGame(canvas) {
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') || '20261209') >>> 0;
  const shotName = params.get('shot') || null;

  const G = {
    canvas, ctx,
    rng: makeRng(seed),
    table: makeTable(),
    progress: makeProgress(),
    flippers: {
      left: makeFlipper(GEOMETRY.flippers.left.px, GEOMETRY.flippers.left.py, 'left'),
      right: makeFlipper(GEOMETRY.flippers.right.px, GEOMETRY.flippers.right.py, 'right'),
    },
    balls: [],
    particles: [],
    floats: [],
    score: 0,
    hiScore: 0,
    topScores: [],
    ballsLeft: 3,
    state: 'attract', // attract | ready | playing | gameover
    paused: false,
    frame: 0,
    time: 0,
    shake: 0,
    ballSaveTimer: 0,
    skillPending: false,
    skillTimer: 0,
    launchPower: 0,
    launchHeld: false,
    audio: makeAudio(),
  };

  // High scores: local only, best-effort (never breaks the game).
  try {
    const saved = JSON.parse(window.localStorage.getItem(SCORE_KEY) || '[]');
    if (Array.isArray(saved)) G.topScores = saved.filter((n) => typeof n === 'number').slice(0, 5);
    G.hiScore = G.topScores[0] || 0;
  } catch (e) { /* no storage */ }

  G.setBanner = function setBannerFn(text, seconds) {
    setBanner(G.progress, text, seconds);
  };

  G.spawnParticle = function spawnParticle(x, y, vx, vy, life, color, size) {
    G.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
    if (G.particles.length > 220) G.particles.splice(0, G.particles.length - 220);
  };

  G.addFloat = function addFloat(x, y, text, color) {
    G.floats.push({ x, y, text, life: 1.1, maxLife: 1.1, color });
    if (G.floats.length > 24) G.floats.shift();
  };

  G.burst = function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = G.rng.range(0, Math.PI * 2);
      const s = G.rng.range(speed * 0.3, speed);
      G.spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s,
        G.rng.range(0.5, 1.1), color, G.rng.range(2, 4.5));
    }
  };

  function saveTopScores() {
    try {
      window.localStorage.setItem(SCORE_KEY, JSON.stringify(G.topScores));
    } catch (e) { /* no storage */ }
  }

  function award(base, x, y, color) {
    const pts = scoreHit(G.progress, base);
    G.score += pts;
    if (x !== undefined) G.addFloat(x, y, `+${pts.toLocaleString('en-US')}`, color || '#f4f6ff');
    return pts;
  }

  G.serveBall = function serveBall() {
    const b = makeBall(GEOMETRY.plunger.x, GEOMETRY.plunger.restY);
    G.balls = [b];
    G.state = 'ready';
    G.ballSaveTimer = 0;
    G.skillPending = false;
    resetBallFeatures(G.table);
  };

  function launchBall(b, power) {
    b.vy = PLUNGE_MIN_VY + power * (PLUNGE_MAX_VY - PLUNGE_MIN_VY);
    b.vx = 0;
    G.state = 'playing';
    G.ballSaveTimer = BALL_SAVE_SECONDS;
    G.skillPending = true;
    G.skillTimer = 8;
    G.audio.launch();
  }

  G.launchBall = launchBall;

  function startGame() {
    G.score = 0;
    G.ballsLeft = 3;
    G.particles = [];
    G.floats = [];
    G.shake = 0;
    resetProgress(G.progress);
    resetGameFeatures(G.table);
    G.serveBall();
    G.audio.ensure();
    G.audio.startMusic();
  }

  function gameOver() {
    G.state = 'gameover';
    G.audio.gameOver();
    G.audio.stopMusic();
    if (G.score > 0) {
      G.topScores.push(G.score);
      G.topScores.sort((a, b) => b - a);
      G.topScores = G.topScores.slice(0, 5);
      G.hiScore = G.topScores[0] || 0;
      saveTopScores();
    }
  }

  function handleBallLost() {
    // A ball drained with no balls left in play.
    if (G.ballSaveTimer > 0) {
      G.ballSaveTimer = 0;
      G.setBanner('BALL SAVED!', 2);
      G.serveBall();
      return;
    }
    G.ballsLeft -= 1;
    G.audio.drain();
    if (G.ballsLeft > 0) {
      G.serveBall();
    } else {
      gameOver();
    }
  }

  function startMultiballNow() {
    startMultiball(G.progress);
    G.audio.multiball();
    G.shake = 7;
    // Three balls: one kicked out of the saucer, one launched up the
    // plunger lane, one dropped into the middle of the table.
    const b1 = makeBall(GEOMETRY.lockSaucer.x, GEOMETRY.lockSaucer.y);
    b1.vx = 420; b1.vy = -620;
    const b2 = makeBall(GEOMETRY.plunger.x, GEOMETRY.plunger.restY);
    b2.vy = -1900;
    const b3 = makeBall(300, 480);
    b3.vx = -160; b3.vy = -720;
    G.balls = [b1, b2, b3];
    G.state = 'playing';
    G.ballSaveTimer = BALL_SAVE_SECONDS;
  }

  function handleEvent(ev) {
    const p = G.progress;
    switch (ev.type) {
      case 'bumper': {
        G.audio.bumper();
        G.burst(ev.x, ev.y, '#ff3df0', 6, 190);
        award(PTS.bumper, ev.x, ev.y, '#ff3df0');
        if (p.multiball) bumperDuringMultiball(p);
        break;
      }
      case 'sling': {
        G.audio.sling();
        award(PTS.sling, ev.x, ev.y, '#f4f6ff');
        break;
      }
      case 'lane': {
        G.audio.lane();
        if (G.skillPending) {
          G.skillPending = false;
          const pts = PTS.skill[ev.index];
          G.score += pts;
          G.addFloat(ev.x, ev.y, `SKILL SHOT +${pts.toLocaleString('en-US')}`, '#ffc53d');
          G.setBanner(`SKILL SHOT  +${pts.toLocaleString('en-US')}`, 2);
        } else {
          award(PTS.lane, ev.x, ev.y, '#ffc53d');
        }
        if (G.table.lanesLit.every(Boolean)) {
          // Spelling N-E-B lights the kickback and advances the mission.
          G.table.kickbackLit = true;
          G.setBanner('N-E-B COMPLETE — KICKBACK LIT', 2.2);
        }
        {
          const r = addMission(p, 'nebula', 1);
          if (r === 'mission') { G.score += PTS.missionComplete; G.audio.mission(); }
          if (r === 'wizard') { G.score += PTS.missionComplete; G.audio.wizard(); }
        }
        break;
      }
      case 'target': {
        G.audio.target();
        G.burst(ev.x, ev.y, '#ff4d6d', 8, 220);
        award(PTS.dropTarget, ev.x, ev.y, '#ff4d6d');
        {
          const r = addMission(p, 'asteroid', 1);
          if (r === 'mission') { G.score += PTS.missionComplete; G.audio.mission(); }
          if (r === 'wizard') { G.score += PTS.missionComplete; G.audio.wizard(); }
        }
        if (G.table.targetsDown.every(Boolean)) {
          // All three down: reset them after a beat.
          setTimeout(() => { G.table.targetsDown = [false, false, false]; }, 900);
        }
        break;
      }
      case 'spinner-hit': {
        G.audio.spinner();
        break;
      }
      case 'spinner': {
        award(PTS.spinner * ev.turns, ev.x, ev.y, '#52ffa8');
        {
          const r = addMission(p, 'comet', ev.turns);
          if (r === 'mission') { G.score += PTS.missionComplete; G.audio.mission(); }
          if (r === 'wizard') { G.score += PTS.missionComplete; G.audio.wizard(); }
        }
        break;
      }
      case 'ramp': {
        G.audio.ramp();
        if (p.jackpotLit && collectJackpot(p)) {
          const jp = p.wizard ? WIZARD_JACKPOT : JACKPOT_BASE;
          G.score += jp;
          G.addFloat(ev.side === 'left' ? 200 : 400, 380, `JACKPOT +${jp.toLocaleString('en-US')}`, '#ffc53d');
          G.setBanner(`JACKPOT  +${jp.toLocaleString('en-US')}`, 2.6);
          G.audio.jackpot();
          G.burst(300, 300, '#ffc53d', 26, 320);
          G.shake = 8;
        } else {
          award(PTS.ramp, ev.side === 'left' ? 200 : 400, 380, '#ffc53d');
        }
        {
          const r = addMission(p, 'ramps', 1);
          if (r === 'mission') { G.score += PTS.missionComplete; G.audio.mission(); }
          if (r === 'wizard') { G.score += PTS.missionComplete; G.audio.wizard(); }
        }
        break;
      }
      case 'lock': {
        G.audio.lock();
        // The capturing ball is consumed by the saucer immediately, so it
        // cannot re-trigger the lock on the next step.
        if (ev.ball) ev.ball.alive = false;
        G.table.lockCount += 1;
        award(PTS.lock, ev.x, ev.y, '#ffc53d');
        {
          const r = addMission(p, 'supernova', 1);
          if (r === 'mission') { G.score += PTS.missionComplete; G.audio.mission(); }
          if (r === 'wizard') { G.score += PTS.missionComplete; G.audio.wizard(); }
        }
        // The capturing ball is gone; what happens next depends on locks.
        G.balls = G.balls.filter((b) => b.alive);
        if (G.table.lockCount >= LOCKS_FOR_MULTIBALL && !p.multiball) {
          startMultiballNow();
        } else if (p.multiball) {
          // During multiball the saucer kicks the ball straight back out.
          const b = makeBall(ev.x, ev.y);
          b.vx = 380; b.vy = -640;
          G.balls.push(b);
        } else {
          G.setBanner(`BALL ${G.table.lockCount} LOCKED`, 2);
          G.serveBall();
        }
        break;
      }
      case 'kickback': {
        G.audio.kickback();
        G.setBanner('KICKBACK!', 1.6);
        G.burst(ev.x, ev.y, '#52ffa8', 10, 240);
        break;
      }
      default:
        break;
    }
  }

  function stepFixed(dt) {
    G.frame += 1;
    G.time += dt;
    if (G.state === 'attract') {
      // Attract mode: flippers rest, lights cycle via the frame counter.
      stepFlipper(G.flippers.left, dt);
      stepFlipper(G.flippers.right, dt);
      return;
    }
    if (G.state === 'gameover') return;

    const wr = progressStep(G.progress, dt);
    if (wr === 'wizard-end') G.score += 500000;

    if (G.ballSaveTimer > 0) G.ballSaveTimer -= dt;
    if (G.skillTimer > 0) {
      G.skillTimer -= dt;
      if (G.skillTimer <= 0) G.skillPending = false;
    }
    if (G.shake > 0) G.shake = Math.max(0, G.shake - 22 * dt);

    // Particles / floats.
    for (const pt of G.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt;
    }
    G.particles = G.particles.filter((pt) => pt.life > 0);
    for (const f of G.floats) f.life -= dt;
    G.floats = G.floats.filter((f) => f.life > 0);

    // Plunger: charge while held and the ball rests in the lane.
    const resting = G.balls.find((b) => b.alive && b.x > 556 && b.y > 860 && Math.abs(b.vy) < 120 && Math.abs(b.vx) < 60);
    if (resting && (G.state === 'ready' || G.state === 'playing')) {
      const power = plungerStep(G.table, resting, dt, G.launchHeld);
      if (power > 0) launchBall(resting, power);
    }

    stepFlipper(G.flippers.left, dt);
    stepFlipper(G.flippers.right, dt);

    // Balls.
    for (const b of [...G.balls]) {
      if (!b.alive) continue;
      const wasRamp = !!b.ramp;
      const res = stepBall(b, dt, (ball) => {
        const events = collideTable(G.table, ball, dt);
        for (const ev of events) handleEvent(ev);
        collideFlipper(ball, G.flippers.left, 0.4);
        collideFlipper(ball, G.flippers.right, 0.4);
      }, GEOMETRY.drainY);
      if (wasRamp && !b.ramp && b.alive) {
        // Ramp ride finished: nothing extra; the enter event scored.
      }
      if (res === 'drained') {
        G.balls = G.balls.filter((x) => x.alive);
        if (G.balls.length === 0) {
          if (G.progress.multiball) endMultiball(G.progress);
          handleBallLost();
        } else if (G.progress.multiball && G.balls.length === 1) {
          endMultiball(G.progress);
        }
      }
      // Anti-stuck nudge: a ball at rest outside the plunger lane gets a
      // small seeded kick so play never soft-locks.
      const speed = Math.hypot(b.vx, b.vy);
      if (G.state === 'playing' && b.alive && !b.ramp && speed < 12 && b.x <= 556) {
        b.stuckTime = (b.stuckTime || 0) + dt;
        if (b.stuckTime > 2.5) {
          b.vx += G.rng.range(-140, 140);
          b.vy -= G.rng.range(90, 220);
          b.stuckTime = 0;
        }
      } else {
        b.stuckTime = 0;
      }
    }
  }

  function render() {
    drawGame(ctx, G);
    if (G.paused && G.state !== 'attract') {
      ctx.save();
      ctx.fillStyle = 'rgba(7,3,18,0.55)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.fillStyle = '#f4f6ff';
      ctx.font = '700 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
      ctx.restore();
    }
  }

  // Input wiring.
  const input = makeInput({
    onFlipper(side, down) {
      G.audio.ensure();
      G.flippers[side].pressed = down;
      if (down) G.audio.flipper();
    },
    onLaunch(down) {
      G.audio.ensure();
      G.launchHeld = down;
    },
    onUserGesture() {
      G.audio.ensure();
      if (G.state === 'attract') G.audio.startMusic();
    },
    canvasRect() {
      return canvas.getBoundingClientRect();
    },
  });

  function consumeInputEdges() {
    if (input.pressedStart) {
      input.pressedStart = false;
      if (G.state === 'attract' || G.state === 'gameover') startGame();
    }
    if (input.pressedPause) {
      input.pressedPause = false;
      if (G.state === 'playing' || G.state === 'ready') G.paused = !G.paused;
    }
    if (input.pressedMute) {
      input.pressedMute = false;
      G.audio.setMuted(!G.audio.muted);
    }
    if (input.pressedRestart) {
      input.pressedRestart = false;
      if (G.state !== 'attract') startGame();
    }
  }

  // Live loop.
  let last = 0;
  let acc = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (last === 0) last = t;
    let dt = (t - last) / 1000;
    last = t;
    if (dt > 0.25) dt = 0.25;
    consumeInputEdges();
    if (!G.paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 8) {
        stepFixed(STEP);
        acc -= STEP;
        n += 1;
      }
      if (n === 8) acc = 0;
    }
    render();
  }

  // Deterministic screenshot runner: fixed setup + fixed steps + one frame.
  function runShot(name) {
    const plan = shotPlan(name);
    // Fresh game state for the shot.
    G.score = 0;
    G.ballsLeft = 3;
    G.particles = [];
    G.floats = [];
    G.shake = 0;
    G.ballSaveTimer = 0;
    G.skillPending = false;
    G.frame = 0;
    G.time = 0;
    resetProgress(G.progress);
    resetGameFeatures(G.table);
    G.balls = [];
    plan.setup(G);
    for (let i = 0; i < plan.steps; i++) {
      const inp = plan.inputAt(i);
      G.flippers.left.pressed = inp.left;
      G.flippers.right.pressed = inp.right;
      stepFixed(STEP);
      // If the scripted ball drained mid-shot, or fell back down the
      // plunger lane and came to rest there, relaunch it at fixed power
      // so the frozen frame always shows live action.
      const resting = G.balls.find((b) => b.alive && b.x > 556 && b.y > 860 && Math.abs(b.vy) < 120 && Math.abs(b.vx) < 60);
      if (resting && (G.state === 'ready' || G.state === 'playing')) {
        launchBall(resting, 0.86);
      }
    }
    G.flippers.left.pressed = false;
    G.flippers.right.pressed = false;
    render();
    window.__shotReady = true;
  }

  // Boot.
  initBackground();
  G.serveBall();
  G.state = 'attract';
  // Keep one ball visible on the plunger in attract mode.
  G.balls = [makeBall(GEOMETRY.plunger.x, GEOMETRY.plunger.restY)];
  window.__game = G;
  window.__shotReady = false;

  if (shotName) {
    // Screenshot mode: no live loop, no audio, one frozen frame.
    try {
      runShot(shotName);
    } catch (e) {
      window.__shotError = String(e && e.message ? e.message : e);
    }
  } else {
    requestAnimationFrame(loop);
  }

  return G;
}
