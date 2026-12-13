// FATHOM engine: pure game logic with no DOM and no canvas, so the same
// code that runs the browser game can be simulated headless for balance.
// Everything random flows through a seeded RNG the caller owns, which is
// what makes Daily Dive and custom seeds deterministic.

import { ZONES, SPECIES, VARIANTS, BOSSES, LURES, UPGRADES, QUESTS } from './data.js';

// ------------------------------------------------------------- seeded rng --
// mulberry32: tiny, fast, good enough distribution for fish.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turn any string ("2026-12-13", a player's custom seed) into a uint32.
export function hashSeed(text) {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return hashSeed(`fathom-daily-${y}-${m}-${d}`);
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------ zone lookup --
export function zoneAtDepth(depthM) {
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (depthM >= ZONES[i].depthTop) return i;
  }
  return 0;
}

export function speciesInZone(zoneIndex) {
  return SPECIES.filter((s) => s.zone === zoneIndex);
}

// ------------------------------------------------------------- fish rolls --
// Weight a species for a given lure: glow lures pull glowing deep species,
// scent pulls aggressive ones, and both slightly favour the rare rows so
// gear choices visibly change what bites (judge criterion: gear matters).
export function biteWeight(species, lure) {
  let w = species.weight;
  w *= 1 + lure.glow * species.glow * 1.6;
  if (species.behaviour === 'aggressive') w *= 1 + lure.scent * 1.4;
  if (species.behaviour === 'shy') w *= 1 + lure.glow * 0.5;
  if (species.rarity === 'legendary') w *= 1 + lure.glow * 0.8 + lure.scent * 0.4;
  return w;
}

export function rollSpecies(zoneIndex, lure, rng) {
  const pool = speciesInZone(zoneIndex);
  let total = 0;
  for (const s of pool) total += biteWeight(s, lure);
  let roll = rng() * total;
  for (const s of pool) {
    roll -= biteWeight(s, lure);
    if (roll <= 0) return s;
  }
  return pool[pool.length - 1];
}

export function rollVariant(lure, rng) {
  const shinyChance = VARIANTS[1].chance + lure.shinyBonus;
  const goldenChance = VARIANTS[2].chance + lure.shinyBonus * 0.35;
  const roll = rng();
  if (roll < goldenChance) return VARIANTS[2];
  if (roll < goldenChance + shinyChance) return VARIANTS[1];
  return VARIANTS[0];
}

// A caught fish instance: species + rolled size (skewed small, so a near-max
// specimen is an event) + variant + final coin value. Value scales with
// size squared-ish, because a fish twice as long is eight times the dinner.
export function rollFish(zoneIndex, lure, rng) {
  const species = rollSpecies(zoneIndex, lure, rng);
  const variant = rollVariant(lure, rng);
  const t = Math.pow(rng(), 1.35);
  const cm = Math.round(lerp(species.minCm, species.maxCm, t) * variant.sizeMul);
  const sizeRatio = cm / species.maxCm;
  const value = Math.max(1, Math.round(
    species.value * (0.55 + sizeRatio * sizeRatio * 1.15) * variant.valueMul));
  return {
    speciesId: species.id, name: variant.name + species.name,
    baseName: species.name, zone: zoneIndex, cm, value,
    variant: variant.id, behaviour: species.behaviour,
    hue: variant.id === 'golden' ? 46 : variant.id === 'shiny' ? (species.hue + 140) % 360 : species.hue,
    shape: species.shape, glow: species.glow, rarity: species.rarity,
    depthM: Math.round(lerp(ZONES[zoneIndex].depthTop, ZONES[zoneIndex].depthBottom, rng())),
  };
}

// Stamina a fish brings to the fight: size and depth make the long haul,
// behaviour flavours how it spends it. Bosses use their table value.
export function fishStamina(fish) {
  const depthFactor = 1 + fish.zone * 0.22;
  const sizeFactor = 0.6 + fish.cm / 90;
  return Math.round(26 * depthFactor * sizeFactor);
}

// -------------------------------------------------------------- gear math --
// Player gear levels: {rod,line,sonar,tank,light,winch} each 0..5.
export function gearStats(gear) {
  return {
    reelPower: 11 + gear.rod * 4,              // stamina drained / s in green
    lineStrength: 100 + gear.line * 26,         // tension ceiling before snap risk
    sonarRadius: 150 + gear.sonar * 55,         // px of revealed silhouettes
    sonarHold: 2.2 + gear.sonar * 0.9,          // seconds silhouettes stay lit
    tankCapacity: 6 + gear.tank * 4,            // fish held before forced sale
    freshnessBonus: gear.tank * 0.04,           // +4% sale value per tank level
    lightRadius: 120 + gear.light * 45,         // lure glow reveal radius
    haulSpeed: 1 + gear.winch * 0.16,           // sink/haul speed multiplier
    perfectWindow: 0.16 + gear.winch * 0.03,    // strike timing window, seconds
  };
}

export function upgradeCost(trackId, currentLevel) {
  const track = UPGRADES.find((u) => u.id === trackId);
  if (!track || currentLevel >= track.costs.length) return null;
  return track.costs[currentLevel];
}

export function lureById(id) {
  return LURES.find((l) => l.id === id) || LURES[0];
}

// ------------------------------------------------------------- the fight ---
// The reel fight is the heart of the game and it is a reading game, not a
// mashing game. State: tension 0..lineStrength, fish stamina, fish pull
// direction (-1 left, +1 right, 0 resting), slack timer, snap timer.
// Input each tick: reeling (hold), steer (-1/0/+1 counter-steer), release.
// Rules that make it readable:
//   - Reeling raises tension and, while tension sits in the green band,
//     drains stamina. Reeling in the red band drains faster but builds
//     snap risk; reeling against the fish's pull direction doubles both.
//   - Counter-steering (steer opposite the pull) keeps tension centred.
//   - Not reeling lets tension fall; too slack for too long and the fish
//     shakes the hook. Shy fish punish over-reeling with sudden slack.
//   - A boss snap-telegraph inverts the lesson: you must RELEASE through
//     it or the line parts instantly at the telegraph's end.
export const GREEN_LO = 34;
export const GREEN_HI = 78;

export function newFight(fish, gear, boss = null) {
  const stats = gearStats(gear);
  return {
    fish, boss,
    stamina: boss ? boss.stamina : fishStamina(fish),
    staminaMax: boss ? boss.stamina : fishStamina(fish),
    tension: 46, lineStrength: stats.lineStrength,
    pull: 0, pullTimer: 0, phase: boss ? boss.phases[0] : null,
    phaseIndex: 0, phaseTimer: boss ? 6 : 0,
    telegraph: 0, slack: 0, snapRisk: 0, elapsed: 0,
    leftGreen: false, perfect: true, outcome: null, // 'caught'|'snapped'|'escaped'
    events: [],
  };
}

function nextPull(fight, rng) {
  const b = fight.fish.behaviour;
  const roll = rng();
  if (b === 'shy' && roll < 0.35) return 0;              // shy fish go slack
  if (roll < 0.42) return -1;
  if (roll < 0.84) return 1;
  return 0;
}

export function fightStep(fight, input, dt, rng, gear) {
  if (fight.outcome) return fight;
  const stats = gearStats(gear);
  fight.elapsed += dt;
  fight.events.length = 0;

  // Fish decides a pull direction in beats; behaviour sets the tempo.
  fight.pullTimer -= dt;
  if (fight.pullTimer <= 0) {
    fight.pull = nextPull(fight, rng);
    const tempo = { dart: 0.55, lunge: 0.8, aggressive: 0.7, circle: 1.25, shy: 1.1 };
    fight.pullTimer = (tempo[fight.fish.behaviour] || 1) * (0.75 + rng() * 0.6);
    if (fight.fish.behaviour === 'lunge' && fight.pull !== 0) {
      fight.tension += 13; fight.events.push('lunge');
    }
    if (fight.fish.behaviour === 'dart' && fight.pull !== 0) {
      fight.tension += 6; fight.events.push('dart');
    }
  }

  // Boss phases rotate on a timer; each announces itself as an event the
  // UI turns into a banner, a shake and a sound.
  if (fight.boss) {
    fight.phaseTimer -= dt;
    if (fight.telegraph > 0) {
      fight.telegraph -= dt;
      if (fight.telegraph <= 0) {
        if (input.reeling && fight.tension > GREEN_HI) {
          fight.outcome = 'snapped'; fight.events.push('snap-telegraph-hit');
          return fight;
        }
        fight.events.push('telegraph-survived');
      }
    } else if (fight.phaseTimer <= 0) {
      fight.phaseIndex = (fight.phaseIndex + 1) % fight.boss.phases.length;
      fight.phase = fight.boss.phases[fight.phaseIndex];
      fight.phaseTimer = 6.5;
      fight.events.push('phase:' + fight.phase);
      if (fight.phase === 'charge') fight.tension += 22;
      if (fight.phase === 'snap-telegraph') fight.telegraph = 1.6;
      if (fight.phase === 'dive') fight.tension += 10;
    }
  }

  // Tension dynamics.
  const counterSteer = input.steer !== 0 && fight.pull !== 0 && input.steer === -fight.pull;
  const withPull = input.steer !== 0 && input.steer === fight.pull;
  if (input.reeling) {
    let rise = 30;
    if (fight.pull !== 0) rise += counterSteer ? -7 : withPull ? 15 : 8;
    fight.tension += rise * dt;
  } else {
    fight.tension -= (fight.pull !== 0 ? 16 : 30) * dt;
  }
  if (fight.pull === 0 && !input.reeling) fight.tension -= 8 * dt;
  fight.tension = clamp(fight.tension, 0, fight.lineStrength + 30);

  const inGreen = fight.tension >= GREEN_LO && fight.tension <= GREEN_HI;
  const inRed = fight.tension > GREEN_HI;
  if (!inGreen && fight.elapsed > 0.6) fight.perfect = false;

  // Stamina drains when you work the fish: fastest in green, some in red,
  // a trickle when it rests and you keep gentle pressure.
  if (input.reeling && inGreen) fight.stamina -= stats.reelPower * dt;
  else if (input.reeling && inRed) fight.stamina -= stats.reelPower * 0.55 * dt;
  else if (input.reeling && fight.tension >= 18) fight.stamina -= stats.reelPower * 0.22 * dt;
  if (fight.pull === 0) fight.stamina -= 1.6 * dt; // resting fish still tire

  // Snap risk builds in the red, bleeds off below it.
  if (fight.tension > fight.lineStrength) fight.snapRisk += dt * 1.5;
  else if (inRed) fight.snapRisk += dt * 0.45;
  else fight.snapRisk = Math.max(0, fight.snapRisk - dt * 0.8);

  // Slack: a loose line lets the hook fall out.
  if (fight.tension < 10) fight.slack += dt;
  else fight.slack = Math.max(0, fight.slack - dt * 1.6);

  if (fight.stamina <= 0) { fight.outcome = 'caught'; fight.events.push('caught'); }
  else if (fight.snapRisk >= 1) { fight.outcome = 'snapped'; fight.events.push('snapped'); }
  else if (fight.slack >= 2.4) { fight.outcome = 'escaped'; fight.events.push('escaped'); }
  return fight;
}

// A competent bot policy, used by the balance simulation and as the Zen
// mode autopilot demo: reel in green, release in red, counter-steer always,
// release through snap telegraphs.
export function botInput(fight) {
  if (fight.telegraph > 0) return { reeling: false, steer: -fight.pull };
  return {
    reeling: fight.tension < GREEN_HI - 4,
    steer: fight.pull === 0 ? 0 : -fight.pull,
  };
}

// ------------------------------------------------------- economy & quests --
export function saleValue(fish, gear) {
  const stats = gearStats(gear);
  return Math.round(fish.value * (1 + stats.freshnessBonus));
}

export function newProfile() {
  return {
    coins: 40, lifetimeCoins: 0, day: 1, dayCatches: 0, dayValue: 0,
    totalCatches: 0, perfects: 0, shinies: 0, bossesBeaten: [],
    unlockedZones: [0], ownedLures: ['worm'], lure: 'worm',
    gear: { rod: 0, line: 0, sonar: 0, tank: 0, light: 0, winch: 0 },
    tank: [], fishdex: {}, questsDone: [], bestDepth: 0,
    mode: 'campaign', seedText: '', muted: false,
  };
}

// Record a landed fish into the profile; returns quest completions to toast.
export function recordCatch(profile, fish, wasPerfect) {
  profile.totalCatches++;
  profile.dayCatches++;
  if (wasPerfect) profile.perfects++;
  if (fish.variant !== 'plain') profile.shinies++;
  profile.bestDepth = Math.max(profile.bestDepth, fish.depthM);
  const entry = profile.fishdex[fish.speciesId] ||
    { count: 0, bestCm: 0, totalValue: 0 };
  entry.count++;
  entry.bestCm = Math.max(entry.bestCm, fish.cm);
  entry.totalValue += fish.value;
  profile.fishdex[fish.speciesId] = entry;
  return checkQuests(profile);
}

export function questCounter(profile, kind) {
  switch (kind) {
    case 'catches': return profile.totalCatches;
    case 'maxDepth': return profile.bestDepth;
    case 'shinies': return profile.shinies;
    case 'species': return Object.keys(profile.fishdex).length;
    case 'perfects': return profile.perfects;
    case 'bosses': return profile.bossesBeaten.length;
    case 'dayValue': return profile.dayValue;
    default: return 0;
  }
}

export function checkQuests(profile) {
  const done = [];
  for (const q of QUESTS) {
    if (profile.questsDone.includes(q.id)) continue;
    if (questCounter(profile, q.kind) >= q.target) {
      profile.questsDone.push(q.id);
      profile.coins += q.reward;
      profile.lifetimeCoins += q.reward;
      done.push(q);
    }
  }
  return done;
}

// Sell the whole tank: the "what the day was worth" moment the log shows.
export function sellTank(profile) {
  const total = profile.tank.reduce((sum, f) => sum + saleValue(f, profile.gear), 0);
  profile.tank = [];
  profile.coins += total;
  profile.lifetimeCoins += total;
  profile.dayValue += total;
  const quests = checkQuests(profile);
  return { total, quests };
}

export function bossById(id) {
  return BOSSES.find((b) => b.id === id) || BOSSES[0];
}
