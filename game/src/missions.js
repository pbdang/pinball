// missions.js — the mission chain, combo multiplier, multiball and the
// EVENT HORIZON wizard mode of NEBULA PINBALL.
// Missions are the game's progression spine: each one asks for a different
// feature (lanes, targets, spinner, ramps, locks), and finishing all five
// opens the wizard mode. The combo multiplier rewards chaining scoring
// hits without a pause.

import { MISSIONS, COMBO_WINDOW, COMBO_MAX, WIZARD_SECONDS } from './config.js';

export function makeProgress() {
  return {
    // Mission chain.
    missionIndex: 0,
    // Per-mission counters, keyed by mission id.
    missionCount: { nebula: 0, asteroid: 0, comet: 0, ramps: 0, supernova: 0 },
    missionsDone: 0,
    // Combo multiplier.
    combo: 1,
    comboTimer: 0,
    // Multiball / wizard.
    multiball: false,
    wizard: false,
    wizardTimer: 0,
    wizardDone: false,
    // Jackpot arming: during multiball, 3 bumper hits light the jackpot.
    jackpotLit: false,
    jackpotHits: 0,
    jackpots: 0,
    // Last meaningful message for the HUD banner.
    banner: '',
    bannerTimer: 0,
  };
}

export function resetProgress(p) {
  const fresh = makeProgress();
  Object.assign(p, fresh);
}

export function currentMission(p) {
  return MISSIONS[p.missionIndex] || null;
}

// Score a hit: apply the combo, then bump the combo for the next hit.
// Returns the points actually awarded.
export function scoreHit(p, base, wizardMult = 1) {
  const mult = p.combo * (p.wizard ? 5 : 1) * wizardMult;
  const pts = Math.round(base * mult);
  p.combo = Math.min(COMBO_MAX, p.combo + 1);
  p.comboTimer = COMBO_WINDOW;
  return pts;
}

// Called every fixed step: combo decay, wizard countdown, banner decay.
export function progressStep(p, dt) {
  if (p.comboTimer > 0) {
    p.comboTimer -= dt;
    if (p.comboTimer <= 0) p.combo = 1;
  }
  if (p.bannerTimer > 0) p.bannerTimer -= dt;
  if (p.wizard) {
    p.wizardTimer -= dt;
    if (p.wizardTimer <= 0) {
      p.wizard = false;
      p.wizardDone = true;
      setBanner(p, 'EVENT HORIZON COMPLETE  +500,000', 3);
      return 'wizard-end';
    }
  }
  return null;
}

export function setBanner(p, text, seconds = 2.2) {
  p.banner = text;
  p.bannerTimer = seconds;
}

// Advance one mission counter; returns 'mission' when a mission completes,
// 'wizard' when the last one completes and wizard mode opens.
export function addMission(p, id, amount = 1) {
  const mission = currentMission(p);
  if (!mission || mission.id !== id) return null;
  p.missionCount[id] = Math.min(mission.target, (p.missionCount[id] || 0) + amount);
  if (p.missionCount[id] >= mission.target) {
    p.missionsDone += 1;
    p.missionIndex += 1;
    if (p.missionIndex >= MISSIONS.length) {
      p.wizard = true;
      p.wizardTimer = WIZARD_SECONDS;
      setBanner(p, 'EVENT HORIZON — WIZARD MODE!', 4);
      return 'wizard';
    }
    setBanner(p, `MISSION COMPLETE: ${mission.name}`, 2.6);
    return 'mission';
  }
  return null;
}

// Multiball helpers.
export function startMultiball(p) {
  p.multiball = true;
  p.jackpotLit = false;
  p.jackpotHits = 0;
  setBanner(p, 'SUPERNOVA MULTIBALL!', 3);
}

export function endMultiball(p) {
  p.multiball = false;
  p.jackpotLit = false;
}

export function bumperDuringMultiball(p) {
  if (!p.multiball || p.jackpotLit) return false;
  p.jackpotHits += 1;
  if (p.jackpotHits >= 3) {
    p.jackpotLit = true;
    setBanner(p, 'JACKPOT LIT — HIT A RAMP!', 2.6);
    return true;
  }
  return false;
}

export function collectJackpot(p) {
  if (!p.jackpotLit) return false;
  p.jackpotLit = false;
  p.jackpotHits = 0;
  p.jackpots += 1;
  return true;
}
