// render.js — all drawing for NEBULA PINBALL.
// One 1280x960 canvas: the table sits center (600x920) with HUD panels on
// both sides. The nebula background is pre-rendered once from a seeded
// stream, so every frame — including screenshots — is identical for the
// same game state. Light animation is driven by the sim frame counter,
// never by wall-clock time.

import {
  VIEW_W, VIEW_H, TABLE_X, TABLE_Y, TABLE_W, TABLE_H, GEOMETRY, COLORS,
  MISSIONS,
} from './config.js';
import { makeRng } from './random.js';
import { flipperTip } from './physics.js';

const TAU = Math.PI * 2;

let bgCanvas = null;
let stars = [];

export function initBackground() {
  const rng = makeRng(20261209);
  bgCanvas = document.createElement('canvas');
  bgCanvas.width = VIEW_W;
  bgCanvas.height = VIEW_H;
  const c = bgCanvas.getContext('2d');
  const grad = c.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, COLORS.bg1);
  grad.addColorStop(0.55, COLORS.bg0);
  grad.addColorStop(1, COLORS.bg2);
  c.fillStyle = grad;
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  // Nebula blobs.
  const blobs = [
    [180, 180, 260, 'rgba(139, 92, 246, 0.20)'],
    [1100, 240, 300, 'rgba(255, 61, 240, 0.13)'],
    [640, 820, 340, 'rgba(55, 230, 255, 0.10)'],
    [900, 90, 200, 'rgba(255, 197, 61, 0.08)'],
    [240, 760, 220, 'rgba(82, 255, 168, 0.07)'],
  ];
  for (const [x, y, r, col] of blobs) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Stars.
  stars = [];
  for (let i = 0; i < 240; i++) {
    stars.push({
      x: rng.range(0, VIEW_W),
      y: rng.range(0, VIEW_H),
      r: rng.range(0.5, 1.8),
      phase: rng.range(0, TAU),
      speed: rng.range(0.4, 1.4),
    });
  }
  for (const s of stars) {
    c.fillStyle = 'rgba(244, 246, 255, 0.55)';
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, TAU);
    c.fill();
  }
}

function tx(x) { return TABLE_X + x; }
function ty(y) { return TABLE_Y + y; }

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function glowCircle(c, x, y, r, color, alpha) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.restore();
}

function drawRails(c, frame) {
  // Table base.
  c.save();
  roundRect(c, TABLE_X - 6, TABLE_Y - 6, TABLE_W + 12, TABLE_H + 12, 26);
  const g = c.createLinearGradient(TABLE_X, TABLE_Y, TABLE_X, TABLE_Y + TABLE_H);
  g.addColorStop(0, '#171036');
  g.addColorStop(0.5, '#0d0724');
  g.addColorStop(1, '#120a30');
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = COLORS.rail;
  c.shadowColor = COLORS.rail;
  c.shadowBlur = 14;
  c.stroke();
  c.restore();
  // Wall segments as glowing rails.
  c.save();
  c.strokeStyle = COLORS.rail;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.shadowColor = COLORS.rail;
  c.shadowBlur = 10;
  c.beginPath();
  for (const w of GEOMETRY.walls) {
    c.moveTo(tx(w.x1), ty(w.y1));
    c.lineTo(tx(w.x2), ty(w.y2));
  }
  c.stroke();
  c.restore();
  // Plunger lane label, vertical so it fits the narrow lane.
  c.save();
  c.fillStyle = 'rgba(244,246,255,0.5)';
  c.font = '600 13px system-ui, sans-serif';
  c.textAlign = 'center';
  'LAUNCH'.split('').forEach((ch, i) => c.fillText(ch, tx(574), ty(660 + i * 16)));
  c.restore();
  void frame;
}

function drawLanes(c, G) {
  GEOMETRY.lanes.forEach((lane, i) => {
    const lit = G.table.lanesLit[i];
    const pulse = lit ? 0.85 + 0.15 * Math.sin(G.frame * 0.12) : 0.25;
    glowCircle(c, tx(lane.x), ty(lane.y), lit ? 34 : 22, lit ? COLORS.gold : COLORS.rail, pulse);
    c.save();
    c.beginPath();
    c.arc(tx(lane.x), ty(lane.y), lane.r, 0, TAU);
    c.fillStyle = lit ? COLORS.gold : 'rgba(20, 16, 48, 0.9)';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = lit ? '#fff2c0' : COLORS.railDim;
    c.stroke();
    c.fillStyle = lit ? '#241a00' : 'rgba(244,246,255,0.75)';
    c.font = '700 17px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(lane.letter, tx(lane.x), ty(lane.y) + 1);
    c.restore();
  });
}

function drawTargets(c, G) {
  GEOMETRY.dropTargets.forEach((tg, i) => {
    if (G.table.targetsDown[i]) return;
    const x = tx(tg.x);
    const y = ty(tg.y);
    c.save();
    glowCircle(c, x, y, 26, COLORS.red, 0.5);
    roundRect(c, x - 13, y - 11, 26, 22, 6);
    c.fillStyle = '#3d0a18';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = COLORS.red;
    c.shadowColor = COLORS.red;
    c.shadowBlur = 8;
    c.stroke();
    c.fillStyle = COLORS.red;
    c.font = '700 13px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('◆', x, y + 1);
    c.restore();
  });
  // "ASTEROID" label.
  c.save();
  c.fillStyle = 'rgba(244,246,255,0.45)';
  c.font = '600 11px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('ASTEROIDS', tx(46), ty(560));
  c.restore();
}

function drawBumpers(c, G) {
  for (const bp of G.table.bumpers) {
    const x = tx(bp.x);
    const y = ty(bp.y);
    const flash = bp.flash > 0 ? 1 : 0.35 + 0.15 * Math.sin(G.frame * 0.08 + bp.x);
    glowCircle(c, x, y, 46, COLORS.magenta, flash);
    c.save();
    c.beginPath();
    c.arc(x, y, bp.r, 0, TAU);
    const g = c.createRadialGradient(x - 8, y - 9, 2, x, y, bp.r);
    g.addColorStop(0, '#ffd7fb');
    g.addColorStop(0.45, COLORS.magenta);
    g.addColorStop(1, '#4d0a4a');
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#ffd7fb';
    c.stroke();
    c.beginPath();
    c.arc(x, y, bp.r * 0.45, 0, TAU);
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fill();
    c.restore();
  }
}

function drawSlings(c, G) {
  for (const s of GEOMETRY.slings) {
    const flash = G.table.slingFlash[s.side] > 0 ? 1 : 0.3;
    c.save();
    c.beginPath();
    c.moveTo(tx(s.x1), ty(s.y1));
    c.lineTo(tx(s.x2), ty(s.y2));
    c.lineTo(tx(s.x3), ty(s.y3));
    c.closePath();
    c.fillStyle = flash > 0.5 ? 'rgba(255, 61, 240, 0.55)' : 'rgba(60, 24, 90, 0.85)';
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = COLORS.magenta;
    c.shadowColor = COLORS.magenta;
    c.shadowBlur = flash > 0.5 ? 16 : 6;
    c.stroke();
    c.restore();
  }
}

function drawSpinner(c, G) {
  const sp = GEOMETRY.spinner;
  const x = tx(sp.x);
  const y = ty(sp.y);
  const dx = Math.cos(G.table.spinnerAngle) * (sp.len / 2);
  const dy = Math.sin(G.table.spinnerAngle) * (sp.len / 2);
  c.save();
  glowCircle(c, x, y, 40, COLORS.green, 0.4);
  c.strokeStyle = COLORS.green;
  c.lineWidth = 5;
  c.lineCap = 'round';
  c.shadowColor = COLORS.green;
  c.shadowBlur = 12;
  c.beginPath();
  c.moveTo(x - dx, y - dy);
  c.lineTo(x + dx, y + dy);
  c.stroke();
  c.beginPath();
  c.arc(x, y, 7, 0, TAU);
  c.fillStyle = '#d9ffe9';
  c.fill();
  c.restore();
  c.save();
  c.fillStyle = 'rgba(244,246,255,0.45)';
  c.font = '600 11px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('COMET', x, y + 56);
  c.restore();
}

function drawSaucer(c, G) {
  const sc = GEOMETRY.lockSaucer;
  const x = tx(sc.x);
  const y = ty(sc.y);
  const lit = G.table.lockCount > 0;
  glowCircle(c, x, y, 40, lit ? COLORS.gold : COLORS.violet, lit ? 0.8 : 0.35);
  c.save();
  c.beginPath();
  c.arc(x, y, sc.r, 0, TAU);
  c.fillStyle = '#150e33';
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = lit ? COLORS.gold : COLORS.violet;
  c.shadowColor = lit ? COLORS.gold : COLORS.violet;
  c.shadowBlur = 12;
  c.stroke();
  c.fillStyle = lit ? COLORS.gold : 'rgba(244,246,255,0.8)';
  c.font = '700 12px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('LOCK', x, y - 4);
  c.fillText(`${G.table.lockCount}/3`, x, y + 11);
  c.restore();
}

function drawRamps(c, G) {
  for (const side of ['left', 'right']) {
    const ramp = GEOMETRY.ramps[side];
    const rides = G.table.rampRides[side];
    const lit = rides > 0;
    c.save();
    c.strokeStyle = lit ? COLORS.gold : COLORS.rail;
    c.lineWidth = 9;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.shadowColor = lit ? COLORS.gold : COLORS.rail;
    c.shadowBlur = 12;
    c.globalAlpha = 0.9;
    c.beginPath();
    ramp.path.forEach(([px, py], i) => {
      if (i === 0) c.moveTo(tx(px), ty(py));
      else c.lineTo(tx(px), ty(py));
    });
    c.stroke();
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(7,3,18,0.9)';
    c.lineWidth = 3;
    c.stroke();
    // Mouth ring.
    const mx = tx(ramp.mouth.x);
    const my = ty(ramp.mouth.y);
    c.beginPath();
    c.arc(mx, my, ramp.mouth.r, 0, TAU);
    c.strokeStyle = lit ? COLORS.gold : COLORS.rail;
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = lit ? COLORS.gold : 'rgba(244,246,255,0.7)';
    c.font = '700 12px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('RAMP', mx, my);
    c.restore();
  }
}

function drawFlippers(c, G) {
  for (const side of ['left', 'right']) {
    const f = G.flippers[side];
    const tip = flipperTip(f);
    const x1 = tx(f.px);
    const y1 = ty(f.py);
    const x2 = tx(tip.x);
    const y2 = ty(tip.y);
    c.save();
    c.strokeStyle = COLORS.white;
    c.lineWidth = 13;
    c.lineCap = 'round';
    c.shadowColor = f.flash > 0 ? COLORS.gold : COLORS.rail;
    c.shadowBlur = f.flash > 0 ? 18 : 8;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.strokeStyle = side === 'left' ? COLORS.rail : COLORS.magenta;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.beginPath();
    c.arc(x1, y1, 10, 0, TAU);
    c.fillStyle = '#2a1a5e';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = COLORS.rail;
    c.stroke();
    c.restore();
  }
}

function drawBalls(c, G) {
  for (const b of G.balls) {
    if (!b.alive) continue;
    // Trail.
    for (let i = 0; i < b.trail.length; i++) {
      const p = b.trail[i];
      const a = (i / b.trail.length) * 0.35;
      c.save();
      c.globalAlpha = a;
      c.beginPath();
      c.arc(tx(p.x), ty(p.y), b.r * (0.4 + 0.5 * (i / b.trail.length)), 0, TAU);
      c.fillStyle = COLORS.rail;
      c.fill();
      c.restore();
    }
    const x = tx(b.x);
    const y = ty(b.y);
    glowCircle(c, x, y, b.r * 2.6, COLORS.rail, 0.5);
    c.save();
    c.beginPath();
    c.arc(x, y, b.r, 0, TAU);
    const g = c.createRadialGradient(x - 3, y - 4, 1, x, y, b.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#bfe9ff');
    g.addColorStop(1, '#2b6cb0');
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.stroke();
    c.restore();
  }
}

function drawParticles(c, G) {
  for (const p of G.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    c.save();
    c.globalAlpha = a;
    c.globalCompositeOperation = 'lighter';
    c.beginPath();
    c.arc(tx(p.x), ty(p.y), p.size * (0.5 + a * 0.5), 0, TAU);
    c.fillStyle = p.color;
    c.fill();
    c.restore();
  }
}

function drawFloats(c, G) {
  c.save();
  c.textAlign = 'center';
  c.font = '700 18px system-ui, sans-serif';
  for (const f of G.floats) {
    const a = Math.max(0, f.life / f.maxLife);
    c.globalAlpha = a;
    c.fillStyle = f.color;
    c.shadowColor = f.color;
    c.shadowBlur = 8;
    c.fillText(f.text, tx(f.x), ty(f.y - (1 - a) * 34));
  }
  c.restore();
}

function panel(c, x, y, w, h) {
  c.save();
  roundRect(c, x, y, w, h, 14);
  c.fillStyle = COLORS.panel;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = COLORS.panelLine;
  c.stroke();
  c.restore();
}

function drawHud(c, G) {
  // Left panel: score, hi-score, balls, combo, missions.
  panel(c, 16, 16, 300, 928);
  c.save();
  c.fillStyle = COLORS.rail;
  c.font = '700 15px system-ui, sans-serif';
  c.textAlign = 'left';
  c.fillText('NEBULA PINBALL', 36, 52);
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 12px system-ui, sans-serif';
  c.fillText('STELLAR DRIFT · ORIGINAL TABLE', 36, 72);

  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('SCORE', 36, 116);
  c.fillStyle = COLORS.white;
  c.font = '700 34px system-ui, sans-serif';
  c.fillText(G.score.toLocaleString('en-US'), 36, 152);
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('HI-SCORE', 36, 186);
  c.fillStyle = COLORS.gold;
  c.font = '700 20px system-ui, sans-serif';
  c.fillText(G.hiScore.toLocaleString('en-US'), 36, 212);

  // Balls.
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('BALL', 36, 252);
  for (let i = 0; i < 3; i++) {
    const x = 52 + i * 30;
    const y = 272;
    c.beginPath();
    c.arc(x, y, 9, 0, TAU);
    c.fillStyle = i < G.ballsLeft ? '#eaf6ff' : 'rgba(244,246,255,0.15)';
    c.fill();
    if (i < G.ballsLeft) {
      c.lineWidth = 1.5;
      c.strokeStyle = COLORS.rail;
      c.stroke();
    }
  }
  // Combo meter.
  const combo = G.progress.combo;
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('COMBO', 36, 316);
  c.fillStyle = combo > 1 ? COLORS.magenta : 'rgba(244,246,255,0.7)';
  c.font = '700 26px system-ui, sans-serif';
  c.fillText(`×${combo}`, 36, 346);
  if (combo > 1) {
    c.fillStyle = COLORS.magenta;
    c.fillRect(36, 356, 120 * (G.progress.comboTimer / 3), 5);
  }
  // Missions.
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('MISSIONS', 36, 400);
  MISSIONS.forEach((m, i) => {
    const y = 428 + i * 52;
    const done = i < G.progress.missionIndex;
    const active = i === G.progress.missionIndex && !G.progress.wizard;
    const count = G.progress.missionCount[m.id] || 0;
    c.fillStyle = done ? COLORS.green : active ? COLORS.gold : 'rgba(244,246,255,0.4)';
    c.font = `700 ${active ? 15 : 14}px system-ui, sans-serif`;
    c.fillText(`${done ? '✓' : active ? '▸' : '·'} ${m.name}`, 36, y);
    c.fillStyle = 'rgba(244,246,255,0.5)';
    c.font = '600 11px system-ui, sans-serif';
    c.fillText(`${m.goal}  (${count}/${m.target})`, 52, y + 17);
  });
  // Status lines.
  let sy = 720;
  const status = [];
  if (G.table.kickbackLit) status.push(['KICKBACK READY', COLORS.green]);
  if (G.ballSaveTimer > 0) status.push([`BALL SAVE ${Math.ceil(G.ballSaveTimer)}s`, COLORS.rail]);
  if (G.progress.multiball) status.push(['MULTIBALL', COLORS.magenta]);
  if (G.progress.jackpotLit) status.push(['JACKPOT LIT', COLORS.gold]);
  if (G.progress.wizard) status.push([`EVENT HORIZON ${Math.ceil(G.progress.wizardTimer)}s`, COLORS.gold]);
  for (const [text, col] of status) {
    c.fillStyle = col;
    c.font = '700 15px system-ui, sans-serif';
    c.fillText(`● ${text}`, 36, sy);
    sy += 28;
  }
  // Controls.
  c.fillStyle = 'rgba(244,246,255,0.45)';
  c.font = '600 12px system-ui, sans-serif';
  c.fillText('Z / ←  left flipper      X / →  right flipper', 36, 900);
  c.fillText('SPACE hold: charge · release: launch', 36, 920);
  c.fillText('P pause · M mute · R restart', 36, 940);
  c.restore();

  // Right panel: skill shot, locks, jackpots, top scores.
  panel(c, 964, 16, 300, 928);
  c.save();
  c.fillStyle = COLORS.rail;
  c.font = '700 15px system-ui, sans-serif';
  c.fillText('SKILL SHOT', 984, 52);
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 12px system-ui, sans-serif';
  c.fillText('Full power → B lane · 100,000', 984, 72);
  // Plunger power meter.
  const pw = G.table.plungerPower;
  c.fillStyle = 'rgba(244,246,255,0.12)';
  roundRect(c, 984, 88, 260, 18, 9);
  c.fill();
  if (pw > 0) {
    const g = c.createLinearGradient(984, 0, 1244, 0);
    g.addColorStop(0, COLORS.green);
    g.addColorStop(0.7, COLORS.gold);
    g.addColorStop(1, COLORS.red);
    c.fillStyle = g;
    roundRect(c, 984, 88, 260 * pw, 18, 9);
    c.fill();
  }
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('BALL LOCKS', 984, 148);
  for (let i = 0; i < 3; i++) {
    const x = 1000 + i * 34;
    const y = 168;
    c.beginPath();
    c.arc(x, y, 11, 0, TAU);
    c.fillStyle = i < G.table.lockCount ? COLORS.gold : 'rgba(244,246,255,0.12)';
    c.fill();
    if (i < G.table.lockCount) {
      c.lineWidth = 2;
      c.strokeStyle = '#fff2c0';
      c.stroke();
    }
  }
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('JACKPOTS', 984, 208);
  c.fillStyle = COLORS.gold;
  c.font = '700 20px system-ui, sans-serif';
  c.fillText(`${G.progress.jackpots}`, 984, 234);
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 13px system-ui, sans-serif';
  c.fillText('TOP SCORES', 984, 280);
  G.topScores.forEach((s, i) => {
    c.fillStyle = i === 0 ? COLORS.gold : 'rgba(244,246,255,0.75)';
    c.font = '700 15px system-ui, sans-serif';
    c.fillText(`${i + 1}.  ${s.toLocaleString('en-US')}`, 984, 308 + i * 26);
  });
  if (G.topScores.length === 0) {
    c.fillStyle = 'rgba(244,246,255,0.4)';
    c.font = '600 13px system-ui, sans-serif';
    c.fillText('No scores yet — set one!', 984, 308);
  }
  c.fillStyle = 'rgba(244,246,255,0.45)';
  c.font = '600 12px system-ui, sans-serif';
  c.fillText('An original table. No assets,', 984, 900);
  c.fillText('no network — all art & sound', 984, 920);
  c.fillText('are generated in code.', 984, 940);
  c.restore();
}

function drawBanner(c, G) {
  if (G.progress.bannerTimer <= 0 || !G.progress.banner) return;
  const a = Math.min(1, G.progress.bannerTimer / 0.5);
  c.save();
  c.globalAlpha = a;
  c.textAlign = 'center';
  c.font = '700 34px system-ui, sans-serif';
  c.fillStyle = COLORS.gold;
  c.shadowColor = COLORS.gold;
  c.shadowBlur = 22;
  c.fillText(G.progress.banner, VIEW_W / 2, 120);
  c.restore();
}

function drawAttract(c, G) {
  c.save();
  c.fillStyle = 'rgba(7, 3, 18, 0.45)';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  c.textAlign = 'center';
  const bob = Math.sin(G.frame * 0.05) * 6;
  c.font = '700 64px system-ui, sans-serif';
  const g = c.createLinearGradient(340, 0, 940, 0);
  g.addColorStop(0, COLORS.rail);
  g.addColorStop(0.5, '#ffffff');
  g.addColorStop(1, COLORS.magenta);
  c.fillStyle = g;
  c.shadowColor = COLORS.magenta;
  c.shadowBlur = 30;
  c.fillText('NEBULA', VIEW_W / 2, 400 + bob);
  c.fillText('PINBALL', VIEW_W / 2, 472 + bob);
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(244,246,255,0.85)';
  c.font = '600 20px system-ui, sans-serif';
  c.fillText('S T E L L A R   D R I F T', VIEW_W / 2, 516 + bob);
  if (Math.floor(G.frame / 40) % 2 === 0) {
    c.fillStyle = COLORS.gold;
    c.font = '700 22px system-ui, sans-serif';
    c.fillText('PRESS ENTER OR CLICK TO START', VIEW_W / 2, 600);
  }
  c.fillStyle = 'rgba(244,246,255,0.55)';
  c.font = '600 15px system-ui, sans-serif';
  c.fillText('Five missions · Supernova multiball · Event Horizon wizard mode', VIEW_W / 2, 648);
  c.restore();
}

function drawGameOver(c, G) {
  c.save();
  c.fillStyle = 'rgba(7, 3, 18, 0.6)';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  c.textAlign = 'center';
  c.fillStyle = COLORS.gold;
  c.font = '700 52px system-ui, sans-serif';
  c.shadowColor = COLORS.gold;
  c.shadowBlur = 24;
  c.fillText('GAME OVER', VIEW_W / 2, 420);
  c.shadowBlur = 0;
  c.fillStyle = COLORS.white;
  c.font = '700 30px system-ui, sans-serif';
  c.fillText(`FINAL SCORE  ${G.score.toLocaleString('en-US')}`, VIEW_W / 2, 480);
  if (Math.floor(G.frame / 40) % 2 === 0) {
    c.fillStyle = COLORS.rail;
    c.font = '700 20px system-ui, sans-serif';
    c.fillText('PRESS ENTER TO PLAY AGAIN', VIEW_W / 2, 560);
  }
  c.restore();
}

export function drawGame(c, G) {
  if (!bgCanvas) initBackground();
  c.save();
  // Screen shake: deterministic — driven by the sim's shake value, which
  // decays every step; in screenshot mode it is zero at the frozen frame.
  if (G.shake > 0.2) {
    const s = G.shake;
    c.translate((G.frame % 3 - 1) * s * 0.4, ((G.frame + 1) % 3 - 1) * s * 0.4);
  }
  c.drawImage(bgCanvas, 0, 0);
  // Twinkling stars (seeded, frame-driven).
  c.save();
  for (const s of stars) {
    const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(G.frame * 0.02 * s.speed + s.phase));
    c.globalAlpha = a;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, TAU);
    c.fill();
  }
  c.restore();
  drawRails(c, G.frame);
  drawRamps(c, G);
  drawLanes(c, G);
  drawTargets(c, G);
  drawBumpers(c, G);
  drawSlings(c, G);
  drawSpinner(c, G);
  drawSaucer(c, G);
  drawFlippers(c, G);
  drawBalls(c, G);
  drawParticles(c, G);
  drawFloats(c, G);
  drawHud(c, G);
  drawBanner(c, G);
  if (G.state === 'attract') drawAttract(c, G);
  if (G.state === 'gameover') drawGameOver(c, G);
  // Ready prompt.
  if (G.state === 'ready') {
    c.save();
    c.textAlign = 'center';
    if (Math.floor(G.frame / 40) % 2 === 0) {
      c.fillStyle = COLORS.gold;
      c.font = '700 22px system-ui, sans-serif';
      c.shadowColor = COLORS.gold;
      c.shadowBlur = 14;
      c.fillText('HOLD SPACE TO CHARGE — RELEASE TO LAUNCH', VIEW_W / 2, 120);
    }
    c.restore();
  }
  c.restore();
}
