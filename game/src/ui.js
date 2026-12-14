// FATHOM ui: the game state machine and every screen. One vertical ocean,
// one boat, one glowing lure. Phases: aim (power meter) -> sinking (steer
// the lure down the strata, sonar-ping silhouettes) -> bite (strike window)
// -> fight (hold to reel, keep tension green, counter-steer the pull) ->
// caught (fish card, tank, counter). Title, shop/Fishdex log, help and
// pause are screens over the same ocean. ?shot= states freeze a composed
// scene for screenshots; they are real game states, just paused.

import { ZONES, SPECIES, BOSSES, LURES, UPGRADES, QUESTS, MODES, rankFor } from './data.js';
import {
  makeRng, hashSeed, dailySeed, clamp, lerp, zoneAtDepth, rollFish,
  gearStats, upgradeCost, lureById, newFight, fightStep, botInput,
  recordCatch, sellTank, saleValue, bossById, GREEN_LO, GREEN_HI,
} from './engine.js';
import {
  W, H, drawStrata, drawParticles, drawDressing, drawFish, drawBoat,
  drawLure, drawJelly, drawLeviathanHead, panel, text, bar, hsla, mixHex,
} from './art.js';
import { sfx, initAudio, setMuted, isMuted, setAmbienceDepth, titleMotif } from './audio.js';

const VIEW_METRES = 300; // metres of water on screen while playing

export function createGame(profile, save) {
  const g = {
    profile, save,
    screen: 'title',        // title | play | shop | help
    paused: false,
    phase: 'aim',           // aim | sinking | bite | fight | caught | over
    t: 0, frozen: false,
    rng: makeRng(hashSeed('fathom-' + (profile.seedText || 'open-water'))),
    buttons: [],
    toasts: [], floaters: [],
    // cast / lure state
    power: 0, powerDir: 1, castX: 640,
    lure: { x: 640, depth: 0, vx: 0 },
    camDepth: 130,
    fish: [],               // ambient swimmers near the camera
    target: null,           // the fish that is biting / hooked
    biteTimer: 0, biteWindow: 1,
    fight: null, boss: null,
    caughtFish: null, caughtTimer: 0, wasPerfect: false,
    hazardTimer: 6, snagged: 0, stingFlash: 0,
    sonarPings: [],         // expanding rings {x,y,r}
    keys: {}, pointer: { x: 0, y: 0, down: false },
    timer: 0, endlessDepth: 0, score: 0,
    shopTab: 'dex', dexSelected: null, titleZone: 0, bossPick: 2,
    shake: 0, reelClickTimer: 0, message: '', messageTimer: 0,
    strikeFlash: 0, // white-hot frame on a landed strike, decays fast
  };
  g.titleZone = Math.max(...profile.unlockedZones);
  seedAmbient(g, true);
  return g;
}

function lureOf(g) { return lureById(g.profile.lure); }
function statsOf(g) { return gearStats(g.profile.gear); }

function toast(g, str, color = '#ffe9a8') {
  g.toasts.push({ str, color, life: 3.4 });
  if (g.toasts.length > 4) g.toasts.shift();
}
function floater(g, str, x, y, color = '#bff6ff') {
  g.floaters.push({ str, x, y, color, life: 1.6 });
}
function say(g, str) { g.message = str; g.messageTimer = 3.2; }

// Ambient swimmers: silhouettes that drift through the camera window. Their
// species come from the stratum at their own depth, so sinking past a zone
// boundary visibly changes the fauna around your lure.
function seedAmbient(g, fresh = false) {
  const rng = g.rng;
  if (fresh) g.fish = [];
  while (g.fish.length < 14) {
    const depth = Math.max(8, g.camDepth + (rng() - 0.5) * VIEW_METRES * 1.5);
    const zone = zoneAtDepth(depth);
    const pool = SPECIES.filter((s) => s.zone === zone);
    const sp = pool[Math.floor(rng() * pool.length)];
    g.fish.push({
      species: sp, x: rng() * W, depth,
      dir: rng() < 0.5 ? -1 : 1, speed: 14 + rng() * 34,
      phase: rng() * 9, revealed: 0,
      len: clamp(46 + sp.maxCm * 0.55, 52, 210),
    });
  }
}

function startRun(g) {
  const p = g.profile;
  if (p.mode === 'daily') g.rng = makeRng(dailySeed());
  else if (p.seedText) g.rng = makeRng(hashSeed(p.seedText));
  else g.rng = makeRng((Math.random() * 1e9) >>> 0);
  g.screen = 'play';
  g.phase = 'aim';
  g.score = 0;
  g.timer = p.mode === 'time' ? 90 : 0;
  g.endlessDepth = 0;
  g.boss = p.mode === 'boss' ? BOSSES[g.bossPick] : null;
  const startZone = p.mode === 'boss' ? g.boss.zone
    : p.mode === 'campaign' ? g.titleZone : 0;
  g.camDepth = ZONES[startZone].depthTop + 130;
  g.lure = { x: 640, depth: Math.max(4, ZONES[startZone].depthTop + 6), vx: 0 };
  g.fish = [];
  seedAmbient(g, true);
  initAudio();
  say(g, p.mode === 'boss' ? `${g.boss.name} is below you. Drop the lure.`
    : 'Hold SPACE to charge the cast, release to drop the lure.');
}

function beginSink(g) {
  g.phase = 'sinking';
  g.lure.x = clamp(g.castX, 90, W - 90);
  const startZone = g.profile.mode === 'boss' ? g.boss.zone
    : g.profile.mode === 'campaign' ? g.titleZone : 0;
  g.lure.depth = Math.max(6, ZONES[startZone].depthTop + 8);
  g.hazardTimer = 7;
  sfx.cast(); sfx.splash();
}

function triggerBite(g, ambient) {
  const zone = zoneAtDepth(g.lure.depth);
  const fish = g.boss && g.profile.mode === 'boss'
    ? { speciesId: -1, name: g.boss.name, baseName: g.boss.name, zone: g.boss.zone,
        cm: g.boss.cm, value: g.boss.reward, variant: 'plain',
        behaviour: 'aggressive', hue: g.boss.hue, shape: g.boss.shape,
        glow: g.boss.glow, rarity: 'legendary', depthM: Math.round(g.lure.depth) }
    : rollFish(zone, lureOf(g), g.rng);
  g.target = { fish, x: ambient ? ambient.x : g.lure.x + 150, dir: ambient ? ambient.dir : -1,
    len: g.boss && g.profile.mode === 'boss' ? 900 : clamp(70 + fish.cm * 0.85, 84, 330) };
  g.phase = 'bite';
  g.biteWindow = g.boss ? 1.5 : 1.05;
  g.biteTimer = g.biteWindow;
  sfx.bite();
}

function strike(g) {
  if (g.phase !== 'bite') return;
  // The strike marker sweeps the window; centre is the perfect hook.
  const u = 1 - g.biteTimer / g.biteWindow; // 0..1 across the window
  const centreDist = Math.abs(u - 0.52);
  const perfect = centreDist <= statsOf(g).perfectWindow;
  g.wasPerfect = perfect;
  g.fight = newFight(g.target.fish, g.profile.gear,
    g.profile.mode === 'boss' ? g.boss : null);
  if (perfect) {
    g.fight.stamina *= 0.78;
    floater(g, 'PERFECT HOOK!', g.lure.x, lureScreenY(g) - 90, '#ffe066');
  }
  g.phase = 'fight';
  g.shake = Math.max(g.shake, 5);
  g.strikeFlash = perfect ? 1 : 0.55;
  sfx.strike();
  if (g.boss && g.profile.mode === 'boss') { sfx.groan(); say(g, `${g.boss.name} takes the lure!`); }
}

function landFish(g) {
  const p = g.profile;
  const fish = g.target.fish;
  g.caughtFish = fish;
  g.phase = 'caught';
  g.caughtTimer = 2.6;
  g.shake = Math.max(g.shake, 7);
  sfx.caught(fish.value >= 400 || !!g.boss);
  if (g.boss && p.mode === 'boss') {
    p.coins += g.boss.reward;
    p.lifetimeCoins += g.boss.reward;
    if (!p.bossesBeaten.includes(g.boss.id)) p.bossesBeaten.push(g.boss.id);
    toast(g, `${g.boss.name} defeated! +${g.boss.reward.toLocaleString()} coins`, '#ffd977');
    const quests = recordCatch(p, { ...fish, speciesId: 0, depthM: fish.depthM }, g.wasPerfect);
    quests.forEach((q) => { toast(g, `Quest: ${q.name} +${q.reward}c`); sfx.quest(); });
  } else {
    const quests = recordCatch(p, fish, g.wasPerfect);
    quests.forEach((q) => { toast(g, `Quest complete: ${q.name} +${q.reward}c`); sfx.quest(); });
    p.tank.push(fish);
    if (p.tank.length >= statsOf(g).tankCapacity) {
      const { total } = sellTank(p);
      toast(g, `Tank full — sold the haul for ${total.toLocaleString()} coins`, '#9fe8c0');
      sfx.coin();
    }
  }
  if (p.mode === 'time') { g.timer += 4 + Math.min(10, fish.value / 60); g.score += fish.value; }
  if (p.mode === 'endless') g.score += fish.value;
  g.save();
}

function loseFish(g, how) {
  const p = g.profile;
  if (how === 'snapped') { sfx.snap(); say(g, 'The line snapped! Ease off in the red.'); }
  else { sfx.escape(); say(g, 'It shook the hook. Keep gentle pressure — never slack.'); }
  g.shake = Math.max(g.shake, 6);
  g.target = null; g.fight = null;
  if (p.mode === 'endless' && how === 'snapped') { g.phase = 'over'; return; }
  if (p.mode === 'boss') { g.phase = 'over'; return; }
  g.phase = 'aim';
  g.lure.depth = Math.max(6, ZONES[p.mode === 'campaign' ? g.titleZone : 0].depthTop + 8);
}

function lureScreenY(g) {
  return H / 2 + ((g.lure.depth - g.camDepth) / VIEW_METRES) * H;
}
function depthToY(g, depth) {
  return H / 2 + ((depth - g.camDepth) / VIEW_METRES) * H;
}

// ----------------------------------------------------------------- update --
export function update(g, dt) {
  if (g.frozen) return;
  g.t += dt;
  g.toasts = g.toasts.filter((x) => (x.life -= dt) > 0);
  g.floaters = g.floaters.filter((x) => (x.life -= dt) > 0);
  if (g.messageTimer > 0) g.messageTimer -= dt;
  g.shake = Math.max(0, g.shake - dt * 22);
  g.stingFlash = Math.max(0, g.stingFlash - dt * 2.2);
  g.strikeFlash = Math.max(0, g.strikeFlash - dt * 3.4);
  for (const ping of g.sonarPings) ping.r += dt * 340;
  g.sonarPings = g.sonarPings.filter((p) => p.r < statsOf(g).sonarRadius + 60);
  if (g.paused || g.screen !== 'play') return;

  const p = g.profile;
  const stats = statsOf(g);
  const lure = lureOf(g);
  const left = g.keys.ArrowLeft || g.keys.KeyA;
  const right = g.keys.ArrowRight || g.keys.KeyD;
  const action = g.keys.Space || g.pointer.down;

  if (p.mode === 'time' && g.phase !== 'over') {
    g.timer -= dt;
    if (g.timer <= 0) { g.timer = 0; g.phase = 'over'; }
  }

  // Ambient fish always swim; recycle ones far from the camera.
  for (const f of g.fish) {
    f.x += f.dir * f.speed * dt;
    if (f.x < -240) { f.x = W + 200; f.dir = -1; }
    if (f.x > W + 240) { f.x = -200; f.dir = 1; }
    if (f.revealed > 0) f.revealed -= dt;
    if (Math.abs(f.depth - g.camDepth) > VIEW_METRES) {
      f.depth = g.camDepth + (g.rng() - 0.5) * VIEW_METRES * 1.4;
      const zone = zoneAtDepth(Math.max(8, f.depth));
      const pool = SPECIES.filter((s) => s.zone === zone);
      f.species = pool[Math.floor(g.rng() * pool.length)];
      f.len = clamp(46 + f.species.maxCm * 0.55, 52, 210);
    }
  }

  if (g.phase === 'aim') {
    if (action) {
      g.power += g.powerDir * dt * 1.15;
      if (g.power >= 1) { g.power = 1; g.powerDir = -1; }
      if (g.power <= 0) { g.power = 0; g.powerDir = 1; }
      g.castX = 640 + (g.power - 0.5) * 760;
    } else if (g.power > 0.02) {
      g.power = 0; g.powerDir = 1;
      beginSink(g);
    }
    g.camDepth = lerp(g.camDepth,
      ZONES[p.mode === 'boss' ? g.boss.zone : p.mode === 'campaign' ? g.titleZone : 0].depthTop + 130,
      dt * 2);
  }

  if (g.phase === 'sinking') {
    const zone = zoneAtDepth(g.lure.depth);
    const sinkRate = (26 + zone * 9) * lure.sink * stats.haulSpeed;
    if (g.snagged > 0) {
      g.snagged -= dt;
      if (left || right) g.snagged -= dt * 1.6; // wiggle free of the kelp
      if (g.snagged <= 0) say(g, 'Free of the kelp!');
    } else {
      g.lure.depth += sinkRate * dt * (action ? 1.7 : 1);
    }
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    g.lure.vx = lerp(g.lure.vx, steer * 265, dt * 5);
    if (zone === 2) g.lure.vx += Math.sin(g.t * 0.8) * 42 * dt; // twilight current
    g.lure.x = clamp(g.lure.x + g.lure.vx * dt, 60, W - 60);
    g.camDepth = lerp(g.camDepth, g.lure.depth + 24, dt * 2.4);
    setAmbienceDepth(g.lure.depth);
    if (p.mode === 'endless') g.endlessDepth = Math.max(g.endlessDepth, g.lure.depth);

    // A fish near the lure, inside its glow, may commit to a bite. Deeper
    // and rarer fish need the glow (or a sonar reveal) to find you.
    for (const f of g.fish) {
      const dy = Math.abs(f.depth - g.lure.depth);
      const dx = Math.abs(f.x - g.lure.x);
      const seen = dx < stats.lightRadius * (0.6 + lure.glow) || f.revealed > 0;
      if (dy < 26 && dx < 190 && seen && g.rng() < dt * (0.5 + lure.scent * 0.5)) {
        triggerBite(g, f);
        break;
      }
    }
    // Bosses do not wait to be found.
    if (p.mode === 'boss' && g.lure.depth > ZONES[g.boss.zone].depthTop + 60 && g.rng() < dt * 0.8) {
      triggerBite(g, null);
    }
    runHazards(g, dt, zone);
    // Sinking past the trench floor: haul back up and re-cast.
    if (g.lure.depth > 5950) { say(g, 'The trench floor. Nothing bites below this.'); g.phase = 'aim'; }
  }

  if (g.phase === 'bite') {
    g.biteTimer -= dt;
    // The fish closes on the lure, mouth working.
    g.target.x = lerp(g.target.x, g.lure.x + (g.target.dir > 0 ? -g.target.len * 0.42 : g.target.len * 0.42), dt * 3.2);
    g.camDepth = lerp(g.camDepth, g.lure.depth + 10, dt * 2.4);
    if (g.biteTimer <= 0) {
      say(g, 'Too slow — it spat the lure out. Strike in the window!');
      sfx.escape();
      g.target = null;
      g.phase = 'sinking';
    }
  }

  if (g.phase === 'fight' && g.fight) {
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    const input = p.mode === 'zen' && g.keys.KeyZ
      ? botInput(g.fight)
      : { reeling: !!action, steer };
    fightStep(g.fight, input, dt, g.rng, p.gear);
    if (p.mode === 'zen') { // Zen Drift never snaps or escapes
      g.fight.snapRisk = Math.min(g.fight.snapRisk, 0.6);
      g.fight.slack = Math.min(g.fight.slack, 1.4);
      if (g.fight.outcome === 'snapped' || g.fight.outcome === 'escaped') g.fight.outcome = null;
    }
    for (const ev of g.fight.events) {
      if (ev === 'lunge') { floater(g, 'LUNGE!', g.target.x, lureScreenY(g) - 70, '#ffb35c'); sfx.creak(); }
      if (ev === 'phase:charge') { say(g, `${g.boss.name} CHARGES — tension spiking!`); sfx.groan(); g.shake = 9; }
      if (ev === 'phase:summon') { say(g, 'It calls the small ones — they bump your line!'); sfx.sonar(g.lure.depth); }
      if (ev === 'phase:snap-telegraph') { say(g, 'LINE-SNAP TELEGRAPH — RELEASE the reel!'); sfx.telegraph(); }
      if (ev === 'phase:dive') { say(g, 'It dives for darker water!'); sfx.groan(); }
      if (ev === 'telegraph-survived') floater(g, 'HELD!', g.lure.x, lureScreenY(g) - 110, '#9fe8c0');
    }
    if (input.reeling) {
      g.reelClickTimer -= dt;
      if (g.reelClickTimer <= 0) {
        sfx.reelClick(g.fight.tension / g.fight.lineStrength);
        g.reelClickTimer = 0.16 - clamp(g.fight.tension / 900, 0, 0.09);
      }
    }
    // The hooked fish thrashes around the lure; camera rides the fight.
    const pullX = g.fight.pull * (g.boss && p.mode === 'boss' ? 130 : 74);
    g.target.x = lerp(g.target.x, g.lure.x + pullX, dt * 2.6);
    g.target.dir = g.fight.pull !== 0 ? g.fight.pull : g.target.dir;
    g.lure.depth = clamp(g.lure.depth + (g.fight.pull === 0 ? -7 : 5) * dt, 4, 5980);
    g.camDepth = lerp(g.camDepth, g.lure.depth + 16, dt * 2.2);
    if (g.fight.outcome === 'caught') landFish(g);
    else if (g.fight.outcome) loseFish(g, g.fight.outcome);
  }

  if (g.phase === 'caught') {
    g.caughtTimer -= dt;
    g.camDepth = lerp(g.camDepth, Math.max(120, g.lure.depth - 60), dt * 1.6);
    if (g.caughtTimer <= 0) {
      g.target = null; g.fight = null; g.caughtFish = null;
      if (p.mode === 'boss') g.phase = 'over';
      else g.phase = 'aim';
    }
  }
}

// Zone hazards while sinking: each stratum bites back in its own way.
function runHazards(g, dt, zone) {
  g.hazardTimer -= dt;
  if (g.hazardTimer > 0) return;
  g.hazardTimer = 6 + g.rng() * 6;
  const hazard = ZONES[zone].hazard;
  if (hazard === 'kelp snag' && g.rng() < 0.75) {
    g.snagged = 2.6; say(g, 'Snagged in the kelp! Wiggle ← → to break free.');
    sfx.creak();
  } else if (hazard === 'stinging jellies' && g.rng() < 0.7) {
    g.stingFlash = 1; g.lure.x = clamp(g.lure.x + (g.rng() < 0.5 ? -120 : 120), 60, W - 60);
    say(g, 'A jelly stings the line — the lure jerks sideways!');
    sfx.sting();
  } else if (hazard === 'bait thieves' && g.rng() < 0.55) {
    say(g, 'A bait-thief octopus grabs the lure! Sonar-ping to scare it off.');
    sfx.steal();
    g.lure.depth = Math.max(6, g.lure.depth - 90);
  } else if (hazard === 'scalding plumes' && g.rng() < 0.6) {
    say(g, 'A vent plume boils past — the lure rides the updraft!');
    g.lure.depth = Math.max(6, g.lure.depth - 130);
    sfx.splash();
  } else if (hazard === 'cross-current') {
    say(g, 'The twilight current shoves your lure sideways.');
    g.lure.vx += (g.rng() < 0.5 ? -1 : 1) * 190;
  }
}

function sonarPing(g) {
  const stats = statsOf(g);
  g.sonarPings.push({ x: g.lure.x, y: lureScreenY(g), r: 12 });
  sfx.sonar(g.lure.depth);
  for (const f of g.fish) {
    const dx = f.x - g.lure.x;
    const dy = depthToY(g, f.depth) - lureScreenY(g);
    if (Math.hypot(dx, dy) < stats.sonarRadius) f.revealed = stats.sonarHold;
  }
}

// ------------------------------------------------------------------ input --
export function handleKey(g, code, down) {
  g.keys[code] = down;
  if (!down) return;
  initAudio();
  if (code === 'KeyM') { g.profile.muted = setMuted(!isMuted()); g.save(); }
  if (code === 'Escape' || code === 'KeyP') {
    if (g.screen === 'play') g.paused = !g.paused;
    else if (g.screen !== 'title') g.screen = 'title';
  }
  if (code === 'KeyH') g.screen = g.screen === 'help' ? 'title' : 'help';
  if (code === 'KeyB' || code === 'KeyL') {
    g.screen = g.screen === 'shop' ? 'title' : 'shop';
  }
  if (g.screen !== 'play' || g.paused) return;
  if (code === 'Space') {
    if (g.phase === 'bite') strike(g);
    else if (g.phase === 'caught' && g.caughtTimer > 0.4) g.caughtTimer = 0.4;
  }
  if (code === 'KeyQ' || code === 'KeyE') {
    if (g.phase === 'sinking' || g.phase === 'fight') sonarPing(g);
  }
  if (code === 'KeyR' && g.phase === 'sinking') { g.phase = 'aim'; say(g, 'Reeled in. Cast again.'); }
  if (code === 'Enter' && g.phase === 'over') g.screen = 'title';
}

export function handlePointer(g, x, y, down) {
  g.pointer.x = x; g.pointer.y = y;
  initAudio();
  if (down && !g.pointer.down) {
    for (const b of g.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.onClick();
        g.pointer.down = down;
        return;
      }
    }
    if (g.screen === 'play' && !g.paused) {
      if (g.phase === 'bite') strike(g);
      else if (g.phase === 'sinking' && y < 120) sonarPing(g);
    }
  }
  g.pointer.down = down;
}

// ----------------------------------------------------------------- render --
function button(g, ctx, x, y, w, h, label, onClick, opts = {}) {
  const hover = g.pointer.x >= x && g.pointer.x <= x + w && g.pointer.y >= y && g.pointer.y <= y + h;
  ctx.save();
  // Pills (cover chrome) sit translucent over the scene so the cinematic
  // frame stays the subject; panels elsewhere keep the solid fill.
  ctx.fillStyle = opts.active ? 'rgba(255,176,66,0.95)'
    : hover ? 'rgba(38,110,150,0.92)'
    : opts.pill ? 'rgba(255,255,255,0.82)' : 'rgba(10,80,120,0.88)';
  ctx.strokeStyle = opts.active ? '#ffe1a8' : 'rgba(140,220,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, opts.pill ? h / 2 : 10);
  ctx.fill(); ctx.stroke();
  ctx.restore();
  text(ctx, label, x + w / 2, y + h / 2 + (opts.size || 17) * 0.36, opts.size || 17,
    opts.active ? '#2a1a05' : opts.pill ? '#0b3a54' : '#eaf6ff', 'center', 700);
  g.buttons.push({ x, y, w, h, onClick });
}

function hudChips(g, ctx) {
  const p = g.profile;
  panel(ctx, 16, 14, 430, 54);
  text(ctx, `🪙 ${p.coins.toLocaleString()}`, 34, 49, 23, '#ffd977', 'left', 800);
  text(ctx, `${p.dayCatches} caught today`, 168, 49, 19, '#eaf6ff', 'left', 700);
  text(ctx, `tank ${p.tank.length}/${statsOf(g).tankCapacity}`, 356, 49, 16, '#9fd8ef', 'left', 600);
  panel(ctx, W - 446, 14, 430, 54);
  const zone = ZONES[zoneAtDepth(g.lure.depth)];
  text(ctx, `${Math.round(g.lure.depth).toLocaleString()} m · ${zone.name}`, W - 34, 49, 19, '#bff6ff', 'right', 700);
}

function toastsAndFloaters(g, ctx) {
  g.toasts.forEach((tst, i) => {
    ctx.save();
    ctx.globalAlpha = clamp(tst.life, 0, 1);
    panel(ctx, W / 2 - 300, 84 + i * 46, 600, 40, 'rgba(20,34,10,0.85)', 'rgba(255,217,119,0.6)');
    text(ctx, tst.str, W / 2, 111 + i * 46, 18, tst.color, 'center', 700);
    ctx.restore();
  });
  for (const f of g.floaters) {
    ctx.save();
    ctx.globalAlpha = clamp(f.life, 0, 1);
    text(ctx, f.str, f.x, f.y - (1.6 - f.life) * 44, 30, f.color, 'center', 900);
    ctx.restore();
  }
  if (g.messageTimer > 0 && g.message) {
    panel(ctx, W / 2 - 390, H - 58, 780, 42);
    text(ctx, g.message, W / 2, H - 30, 18, '#eaf6ff', 'center', 600);
  }
}

// The title screen IS the cover, and the cover is one moment, not a menu:
// a speck of a boat on a bright surface, one thread of line down through
// the strata to a small amber lure — and a leviathan head filling the right
// two-thirds of the frame, jaws parted, its own esca lit, its eye already
// turned to the light. "6,000 m down, it looks back." Everything else —
// modes, zone/boss picker, shop, help, sound, stats — is demoted to pills
// and chips at the edges so the first two seconds read boat-vs-monster.
function renderTitle(g, ctx) {
  const p = g.profile;
  const t = g.t;

  // Strata as dramatic colour bands: thin bright shallows, then ever
  // taller, darker water. Boundaries are compressed, not to scale.
  const sky = ctx.createLinearGradient(0, 0, 0, 60);
  sky.addColorStop(0, '#fff7d6'); sky.addColorStop(1, '#ffd76e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 60);
  ctx.fillStyle = 'rgba(255,248,224,0.95)';
  ctx.beginPath(); ctx.arc(96, 30, 21, 0, Math.PI * 2); ctx.fill();
  const bounds = [58, 118, 188, 274, 380, 500, 614, 708, H];
  ZONES.forEach((z, i) => {
    const y = bounds[i], hgt = bounds[i + 1] - y;
    const grad = ctx.createLinearGradient(0, y, 0, y + hgt);
    grad.addColorStop(0, z.top); grad.addColorStop(1, z.bottom);
    ctx.fillStyle = grad; ctx.fillRect(0, y, W, hgt + 1);
  });
  // God rays slanting from the surface, dying by the twilight band.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const x = 60 + i * 150 + Math.sin(t * 0.22 + i * 1.9) * 18;
    const ray = ctx.createLinearGradient(x, 58, x + 190, 430);
    ray.addColorStop(0, 'rgba(255,250,205,0.34)');
    ray.addColorStop(1, 'rgba(255,250,205,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(x, 56); ctx.lineTo(x + 54, 56);
    ctx.lineTo(x + 250, 430); ctx.lineTo(x + 150, 430);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Surface line with a slow swell.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 32) {
    const y = 58 + Math.sin(t * 2 + x * 0.018) * 3;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  drawParticles(ctx, 2400, t, 11);
  // A few small residents for scale — everything here is prey-sized.
  drawFish(ctx, 540 + Math.sin(t * 0.6) * 14, 116, 78, -1, 200, 'dart', 0.2, t,
    { phase: 1.4 });
  drawFish(ctx, 330 + Math.sin(t * 0.45 + 2) * 20, 486, 128, 1, 285, 'ribbon', 0.85, t,
    { phase: 3.9 });
  drawJelly(ctx, 168, 420, 19, 322, t + 2);

  // THE HOOK: the head. Anchor at the right edge so the body runs
  // off-frame; jaw tips land near x=560, eye near (985, 315).
  const head = drawLeviathanHead(ctx, 1288, 438, 1.02, t, 266);

  // The lure: one small amber light at the centre of the frame, just
  // outside the gape, on a thread from the speck of a boat top-left.
  const lureX = 468 + Math.sin(t * 0.8) * 7;
  const lureY = 438 + Math.cos(t * 0.63) * 6;
  // Faint sight-line, eye to lure — it has already noticed you.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,214,140,0.2)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([3, 9]);
  ctx.beginPath(); ctx.moveTo(head.eye.x - 40, head.eye.y + 14);
  ctx.lineTo(lureX + 16, lureY - 6); ctx.stroke();
  ctx.restore();
  const tip = drawBoat(ctx, 238, 62, t, 0.32, p.gear.light, 0.52);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo(352, 268, lureX, lureY - 8); ctx.stroke();
  drawLure(ctx, lureX, lureY, t, 152, 46);
  // THE BRIGHT HOOK: the whole reef wants the lure — a swirling school of
  // candy-bright fish orbiting the light in clear turquoise water.
  const schoolHues = [8, 32, 52, 130, 175, 205, 265, 315, 345, 95, 155, 285];
  const schoolShapes = ['dart','round','ribbon','dart','round','eel','dart','ribbon','round','dart','eel','round'];
  for (let i = 0; i < 12; i++) {
    const ang = t * 0.55 + (i / 12) * Math.PI * 2;
    const rad = 118 + (i % 3) * 46 + Math.sin(t * 1.3 + i * 2.1) * 12;
    const fx = lureX + Math.cos(ang) * rad * 1.25;
    const fy = lureY + Math.sin(ang) * rad * 0.72;
    const dir = Math.cos(ang + Math.PI / 2) >= 0 ? 1 : -1;
    drawFish(ctx, fx, fy, 74 + (i % 4) * 16, dir, schoolHues[i], schoolShapes[i], 0.35, t,
      { phase: i * 1.37 });
  }
  // Rising bubbles catching the sun.
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const bx = (i * 173 + Math.sin(t * 0.9 + i) * 16) % W;
    const by = H - ((i * 97 + t * (26 + (i % 5) * 9)) % (H + 60));
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(bx, by, 3 + (i % 4) * 2.2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(bx - 2, by - 2, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Depth ruler down the left edge: 0 m at the surface, 6,000 m at the
  // trench floor, zone names whispered beside their bands.
  const rulerTop = 58, rulerBot = 638;
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(30, rulerTop); ctx.lineTo(30, rulerBot); ctx.stroke();
  for (let d = 0; d <= 6000; d += 1000) {
    const y = rulerTop + (d / 6000) * (rulerBot - rulerTop);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(38, y); ctx.stroke();
    if (d === 0 || d === 6000 || d === 3000) {
      text(ctx, d === 0 ? '0 m' : `${d.toLocaleString()} m`, 44, y + 4, 12,
        'rgba(255,255,255,0.85)', 'left', 700);
    }
  }
  // Vignette + floor shade so edge chrome stays legible over the scene.
  const vig = ctx.createRadialGradient(560, 400, 340, 640, 420, 980);
  vig.addColorStop(0, 'rgba(0,4,12,0)');
  vig.addColorStop(1, 'rgba(10,90,140,0.10)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  const floor = ctx.createLinearGradient(0, 612, 0, H);
  floor.addColorStop(0, 'rgba(1,3,10,0)');
  floor.addColorStop(1, 'rgba(20,80,170,0.18)');
  ctx.fillStyle = floor; ctx.fillRect(0, 612, W, H - 612);

  // Title block, left column over the bright water. The tagline is the
  // hook sentence; the content counts shrink to one quiet line under it.
  ctx.save();
  ctx.font = '900 94px system-ui, sans-serif';
  try { ctx.letterSpacing = '7px'; } catch { /* older canvas: no tracking */ }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,90,140,0.55)';
  ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
  ctx.fillText('FATHOM', 82, 200);
  ctx.restore();
  text(ctx, 'The whole ocean wants your lure.', 86, 248, 32, '#fff3b0', 'left', 900);
  text(ctx, '8 strata · 56 species · 6 leviathans · 6 modes', 88, 280, 16,
    'rgba(234,246,255,0.92)', 'left', 700);
  // Stats demoted to one small chip — proof of a living game, not a panel.
  panel(ctx, 86, 296, 434, 34, 'rgba(255,255,255,0.78)', 'rgba(255,255,255,0.9)');
  text(ctx, `🪙 ${p.coins.toLocaleString()} · ${p.dayCatches} caught today · Day ${p.day} · ${rankFor(p.lifetimeCoins)}`,
    104, 319, 15, '#0b3a54', 'left', 700);
  const mode = MODES.find((m) => m.id === p.mode);
  text(ctx, mode.blurb, 88, 364, 15.5, 'rgba(223,243,255,0.95)', 'left', 600);

  // Small chrome, top-right: shop / help / sound as quiet pills.
  button(g, ctx, 856, 13, 168, 37, '🛒 Shop & Log', () => { g.screen = 'shop'; },
    { pill: true, size: 15 });
  button(g, ctx, 1034, 13, 104, 37, 'How to fish', () => { g.screen = 'help'; },
    { pill: true, size: 15 });
  button(g, ctx, 1148, 13, 118, 37, isMuted() ? '🔇 Muted' : '🔊 Sound',
    () => { p.muted = setMuted(!isMuted()); g.save(); }, { pill: true, size: 15 });

  // One big amber verb, bottom-left. Everything else is a pill.
  button(g, ctx, 86, 552, 342, 68, '▶  DROP THE LURE', () => startRun(g),
    { active: true, pill: true, size: 25 });

  // Contextual picker row (campaign strata / boss leviathans), thin pills.
  if (p.mode === 'boss') {
    BOSSES.forEach((b, i) => {
      button(g, ctx, 64 + i * 196, 656, 186, 40, `${i + 1}. ${b.name.replace('The ', '')}`,
        () => { g.bossPick = i; }, { active: g.bossPick === i, pill: true, size: 14 });
    });
  } else if (p.mode === 'campaign') {
    ZONES.forEach((z, i) => {
      const unlocked = p.unlockedZones.includes(i);
      button(g, ctx, 64 + i * 148, 656, 140, 40,
        unlocked ? `${['Sunlit','Kelp','Twilight','Jellyfish','Midnight','Vents','Abyss','Trench'][i]} ${z.depthTop}m` : `🔒 ${z.unlock}c`,
        () => {
          if (unlocked) g.titleZone = i;
          else if (p.coins >= z.unlock) {
            p.coins -= z.unlock; p.unlockedZones.push(i); g.titleZone = i;
            toast(g, `${z.name} charted!`); sfx.buy(); g.save();
          } else toast(g, `Need ${z.unlock} coins to chart ${z.name}`, '#ffb3a8');
        }, { active: g.titleZone === i && unlocked, pill: true, size: 14 });
    });
  }
  // Modes: one pill row along the floor.
  MODES.forEach((m, i) => {
    button(g, ctx, 64 + i * 196, 708, 186, 46, m.name,
      () => { p.mode = m.id; g.save(); },
      { active: p.mode === m.id, pill: true, size: 16.5 });
  });
  text(ctx, 'SPACE cast · ←→ steer · Q sonar · B shop & log · H help',
    W / 2, 782, 13.5, 'rgba(190,225,245,0.75)', 'center', 600);
  toastsAndFloaters(g, ctx);
}

function renderPlay(g, ctx) {
  const p = g.profile;
  const t = g.t;
  ctx.save();
  if (g.shake > 0.2) ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  drawStrata(ctx, g.camDepth, VIEW_METRES, t);
  const zone = zoneAtDepth(g.lure.depth);
  drawDressing(ctx, zone, g.camDepth, t);
  drawParticles(ctx, g.camDepth, t, 7);

  // Surface + boat when the camera is shallow.
  const surfaceY = depthToY(g, 0);
  let tip = { x: 640, y: -40 };
  if (surfaceY > -160) {
    ctx.fillStyle = 'rgba(255,227,174,0.9)';
    ctx.fillRect(0, 0, W, Math.max(0, surfaceY));
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) {
      const y = surfaceY + Math.sin(t * 2.2 + x * 0.02) * 4;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    tip = drawBoat(ctx, 500, surfaceY + 4, t,
      g.fight ? clamp(g.fight.tension / g.fight.lineStrength, 0, 1) : 0.15, p.gear.light);
  }

  // Ambient fish: silhouettes until sonar or lure-glow reveals them.
  const stats = statsOf(g);
  for (const f of g.fish) {
    const y = depthToY(g, f.depth);
    if (y < -120 || y > H + 120) continue;
    const nearLure = Math.hypot(f.x - g.lure.x, y - lureScreenY(g)) < stats.lightRadius;
    const revealed = f.revealed > 0 || nearLure || f.depth < 320;
    drawFish(ctx, f.x, y, f.len, f.dir, f.species.hue, f.species.shape,
      f.species.glow, t, { silhouette: !revealed, phase: f.phase });
    if (f.revealed > 0 && f.depth >= 320) {
      text(ctx, f.species.name, f.x, y - f.len * 0.34 - 8, 13, 'rgba(190,240,255,0.9)', 'center', 600);
    }
  }

  // Sonar rings.
  for (const ping of g.sonarPings) {
    ctx.strokeStyle = `rgba(125,249,255,${clamp(0.75 - ping.r / stats.sonarRadius * 0.75, 0, 0.75)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ping.x, ping.y, ping.r, 0, Math.PI * 2); ctx.stroke();
  }

  // The line: from rod tip (or off-screen top) to the lure, sagging slack,
  // singing straight and red under dangerous tension.
  const ly = lureScreenY(g);
  const tensionRatio = g.fight ? g.fight.tension / g.fight.lineStrength : 0.2;
  ctx.strokeStyle = g.fight && g.fight.tension > GREEN_HI
    ? 'rgba(255,92,92,0.95)' : 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  const sag = g.fight && g.fight.tension < 14 ? 90 : 26 - tensionRatio * 20;
  ctx.quadraticCurveTo((tip.x + g.lure.x) / 2 + (g.fight ? g.fight.pull * 30 : 0),
    (tip.y + ly) / 2 + sag, g.lure.x, ly);
  ctx.stroke();

  // Target fish (biting / hooked / caught).
  if (g.target && g.phase !== 'aim') {
    const f = g.target.fish;
    const bob = g.phase === 'caught' ? Math.sin(t * 9) * 7 : 0;
    drawFish(ctx, g.target.x, ly + 12 + bob, g.target.len, g.target.dir,
      f.hue, f.shape, f.glow, t,
      { mouthOpen: g.phase !== 'caught', phase: 2.2, golden: f.variant === 'golden',
        shiny: f.variant === 'shiny', dark: !!(g.boss && p.mode === 'boss') });
  }
  drawLure(ctx, g.lure.x, ly, t, stats.lightRadius * 0.85, 46);

  if (g.stingFlash > 0) {
    ctx.fillStyle = `rgba(255,110,190,${g.stingFlash * 0.22})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (g.strikeFlash > 0) {
    // The hook sets: a white-hot bloom centred on the lure, not a flat wash.
    const bloom = ctx.createRadialGradient(g.lure.x, ly, 10, g.lure.x, ly, 620);
    bloom.addColorStop(0, `rgba(255,250,225,${g.strikeFlash * 0.75})`);
    bloom.addColorStop(1, 'rgba(255,250,225,0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  hudChips(g, ctx);
  if (p.mode === 'time') {
    panel(ctx, W / 2 - 150, 14, 300, 54);
    text(ctx, `⏱ ${Math.ceil(g.timer)}s · score ${g.score.toLocaleString()}`, W / 2, 49, 21,
      g.timer < 15 ? '#ff9d8a' : '#eaf6ff', 'center', 800);
  }
  if (p.mode === 'endless') {
    panel(ctx, W / 2 - 190, 14, 380, 54);
    text(ctx, `Abyss score ${g.score.toLocaleString()} · deepest ${Math.round(g.endlessDepth)} m`,
      W / 2, 49, 18, '#c39bff', 'center', 800);
  }

  if (g.phase === 'aim') {
    // First-minute onboarding is one huge verb at a time, no paragraphs:
    // HOLD… then, the moment the meter moves, RELEASE TO DROP!
    const charging = g.power > 0.02;
    const pulse = 1 + Math.sin(t * 6) * 0.045;
    text(ctx, charging ? 'RELEASE TO DROP!' : 'HOLD SPACE TO CHARGE THE CAST',
      W / 2, 196, (charging ? 54 : 40) * pulse, charging ? '#ffd977' : '#ffffff', 'center', 900);
    if (!charging) {
      text(ctx, 'your lure is a lantern on a thread — the deeper it sinks, the stranger what bites',
        W / 2, 232, 17, 'rgba(223,243,255,0.92)', 'center', 600);
    }
    panel(ctx, W / 2 - 320, H - 150, 640, 86);
    text(ctx, 'HOLD SPACE / mouse — release to drop the lure', W / 2, H - 116, 19, '#eaf6ff', 'center', 700);
    bar(ctx, W / 2 - 280, H - 98, 560, 20, g.power, g.power > 0.85 ? '#ff9d5c' : '#ffd977');
    text(ctx, `lure: ${lureOf(g).name} · zone: ${ZONES[zoneAtDepth(g.lure.depth)].name} · ←→ steer while sinking · Q sonar`,
      W / 2, H - 72 + 34, 15, '#9fd8ef', 'center', 600);
    // Cast target marker with a plunging arrow: where the light will fall.
    const markY = surfaceY > 0 ? surfaceY + 150 : 320;
    ctx.strokeStyle = 'rgba(255,217,119,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(g.castX, markY, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,217,119,0.95)';
    const bobY = markY - 58 + Math.sin(t * 4.4) * 7;
    ctx.beginPath();
    ctx.moveTo(g.castX - 13, bobY); ctx.lineTo(g.castX + 13, bobY);
    ctx.lineTo(g.castX, bobY + 24); ctx.closePath(); ctx.fill();
  }

  if (g.phase === 'sinking') {
    text(ctx, g.snagged > 0 ? 'SNAGGED — wiggle ← →!' : '← → steer · hold SPACE to sink fast · Q sonar ping · R reel in',
      W / 2, H - 24, 17, '#dff3ff', 'center', 700);
    // Early-sink steering arrows beside the lure, fading as you descend
    // past the shallows — teach the hands, then get out of the way.
    const startTop = ZONES[p.mode === 'campaign' ? g.titleZone : 0].depthTop;
    const teach = clamp(1 - (g.lure.depth - startTop) / 190, 0, 1);
    if (teach > 0.03 && g.snagged <= 0) {
      ctx.save();
      ctx.globalAlpha = teach * (0.62 + 0.38 * Math.sin(t * 5));
      const ay = lureScreenY(g);
      text(ctx, '◀', g.lure.x - 96 - Math.sin(t * 5) * 8, ay + 16, 44, '#bff6ff', 'center', 900);
      text(ctx, '▶', g.lure.x + 96 + Math.sin(t * 5) * 8, ay + 16, 44, '#bff6ff', 'center', 900);
      text(ctx, 'STEER THE LURE', g.lure.x, ay - 74, 21, '#ffffff', 'center', 900);
      ctx.restore();
    }
  }

  if (g.phase === 'bite') {
    const u = 1 - g.biteTimer / g.biteWindow;
    // Alarm vignette + one huge verb: the strike window is ~1 second, so
    // the screen itself has to shout before the bar can be read.
    const alarm = ctx.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 860);
    alarm.addColorStop(0, 'rgba(255,60,40,0)');
    alarm.addColorStop(1, `rgba(255,60,40,${0.3 + 0.18 * Math.sin(t * 14)})`);
    ctx.fillStyle = alarm; ctx.fillRect(0, 0, W, H);
    text(ctx, 'STRIKE!', W / 2, 262, 64 * (1 + Math.sin(t * 14) * 0.05), '#ffd977', 'center', 900);
    panel(ctx, W / 2 - 330, 92, 660, 96, 'rgba(40,16,8,0.88)', 'rgba(255,176,66,0.8)');
    text(ctx, `❗ ${g.target.fish.name} is biting — STRIKE (SPACE / click)!`, W / 2, 128, 23, '#ffd977', 'center', 900);
    // Strike window bar with the perfect centre marked.
    bar(ctx, W / 2 - 290, 146, 580, 22, 1, 'rgba(255,255,255,0.14)');
    const pw = stats.perfectWindow;
    ctx.fillStyle = '#7be495';
    ctx.fillRect(W / 2 - 290 + 580 * (0.52 - pw), 146, 580 * pw * 2, 22);
    ctx.fillStyle = '#fff';
    ctx.fillRect(W / 2 - 290 + 580 * u - 3, 140, 6, 34);
    text(ctx, 'strike in the green for a PERFECT HOOK', W / 2, 186, 14, '#bff6ff', 'center', 600);
  }

  if (g.phase === 'fight' && g.fight) renderFightHud(g, ctx);
  if (g.phase === 'caught' && g.caughtFish) renderCaughtCard(g, ctx);
  if (g.phase === 'over') renderOver(g, ctx);
  if (g.paused) {
    ctx.fillStyle = 'rgba(2,10,20,0.66)'; ctx.fillRect(0, 0, W, H);
    panel(ctx, W / 2 - 260, H / 2 - 170, 520, 340);
    text(ctx, 'PAUSED', W / 2, H / 2 - 104, 44, '#fff', 'center', 900);
    button(g, ctx, W / 2 - 180, H / 2 - 70, 360, 52, '▶ Keep fishing', () => { g.paused = false; }, { active: true, size: 20 });
    button(g, ctx, W / 2 - 180, H / 2 - 4, 360, 52, '🛒 Shop & Fishdex Log', () => { g.paused = false; g.screen = 'shop'; }, { size: 18 });
    button(g, ctx, W / 2 - 180, H / 2 + 62, 360, 52, 'Surface (title)', () => { g.paused = false; g.screen = 'title'; }, { size: 18 });
  }
  toastsAndFloaters(g, ctx);
}

function renderFightHud(g, ctx) {
  const f = g.fight;
  const fish = g.target.fish;
  // Fish stamina / boss HP.
  panel(ctx, W / 2 - 360, 82, 720, g.boss && g.profile.mode === 'boss' ? 104 : 78);
  text(ctx, `${fish.name} · ${fish.cm} cm${fish.variant !== 'plain' ? ' · ' + fish.variant.toUpperCase() : ''}`,
    W / 2, 112, 21, fish.variant === 'golden' ? '#ffd977' : '#eaf6ff', 'center', 800);
  bar(ctx, W / 2 - 320, 124, 640, 18, clamp(f.stamina / f.staminaMax, 0, 1),
    g.boss && g.profile.mode === 'boss' ? '#ff5c7a' : '#7be495');
  if (g.boss && g.profile.mode === 'boss') {
    text(ctx, `phase: ${f.phase}${f.telegraph > 0 ? ' — RELEASE NOW!' : ''}`,
      W / 2, 168, 17, f.telegraph > 0 ? '#ff8a7a' : '#c39bff', 'center', 800);
  }
  // Tension meter: slack / green / red bands with the needle.
  const mx = W / 2 - 380, my = H - 108, mw = 760;
  panel(ctx, mx - 24, my - 46, mw + 48, 118);
  text(ctx, 'LINE TENSION — hold SPACE to reel, keep the needle GREEN, counter-steer ← → against the pull',
    W / 2, my - 16, 16, '#eaf6ff', 'center', 700);
  const scale = mw / (f.lineStrength + 30);
  ctx.fillStyle = 'rgba(120,170,220,0.5)';
  ctx.fillRect(mx, my, GREEN_LO * scale, 26);
  ctx.fillStyle = 'rgba(80,220,130,0.85)';
  ctx.fillRect(mx + GREEN_LO * scale, my, (GREEN_HI - GREEN_LO) * scale, 26);
  ctx.fillStyle = 'rgba(255,170,60,0.85)';
  ctx.fillRect(mx + GREEN_HI * scale, my, (f.lineStrength - GREEN_HI) * scale, 26);
  ctx.fillStyle = 'rgba(255,70,70,0.95)';
  ctx.fillRect(mx + f.lineStrength * scale, my, 30 * scale, 26);
  const nx = mx + clamp(f.tension, 0, f.lineStrength + 30) * scale;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(nx, my - 8); ctx.lineTo(nx - 9, my - 22); ctx.lineTo(nx + 9, my - 22);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(nx - 2.5, my - 4, 5, 34);
  text(ctx, 'SLACK', mx + 8, my + 48, 13, '#9fd8ef', 'left', 700);
  text(ctx, 'GREEN = stamina drains', mx + GREEN_LO * scale + 6, my + 48, 13, '#7be495', 'left', 700);
  text(ctx, 'SNAP!', mx + mw - 8, my + 48, 13, '#ff8a7a', 'right', 800);
  if (f.pull !== 0) {
    text(ctx, f.pull < 0 ? '◀◀ it pulls LEFT — steer RIGHT ▶' : 'it pulls RIGHT — steer LEFT ◀◀',
      W / 2, my - 58, 20, '#ffd977', 'center', 900);
  }
  if (f.snapRisk > 0.35) text(ctx, '⚠ LINE CREAKING!', W / 2, 210, 26, '#ff8a7a', 'center', 900);
  if (f.slack > 1.1) text(ctx, '⚠ TOO SLACK — REEL!', W / 2, 210, 26, '#9fd8ef', 'center', 900);
}

function renderCaughtCard(g, ctx) {
  const fish = g.caughtFish;
  const p = g.profile;
  panel(ctx, W / 2 - 340, 150, 680, 300, 'rgba(6,30,26,0.92)', 'rgba(123,228,149,0.7)');
  text(ctx, g.wasPerfect ? '★ PERFECT CATCH!' : 'CAUGHT!', W / 2, 206, 38, '#ffe066', 'center', 900);
  drawFish(ctx, W / 2, 292, clamp(150 + fish.cm * 0.7, 170, 430), 1, fish.hue, fish.shape,
    fish.glow, g.t, { golden: fish.variant === 'golden', phase: 0.6 });
  text(ctx, `${fish.name} · ${fish.cm} cm · ${fish.depthM.toLocaleString()} m`, W / 2, 386, 24, '#fff', 'center', 800);
  text(ctx, `worth ${saleValue(fish, p.gear).toLocaleString()} coins · ${ZONES[fish.zone].name} · ${fish.rarity}`,
    W / 2, 418, 18, '#bff6ff', 'center', 700);
  text(ctx, `${p.dayCatches} caught today · tank ${p.tank.length}/${statsOf(g).tankCapacity} · Day ${p.day} haul ${p.dayValue.toLocaleString()}c`,
    W / 2, 444, 16, '#9fe8c0', 'center', 700);
}

function renderOver(g, ctx) {
  const p = g.profile;
  ctx.fillStyle = 'rgba(2,10,20,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, 190, 720, 360);
  const title = p.mode === 'boss'
    ? (p.bossesBeaten.includes(g.boss.id) ? 'LEVIATHAN LANDED!' : 'THE LEVIATHAN WINS')
    : p.mode === 'time' ? 'TIME!' : 'THE ABYSS CLAIMS THE LINE';
  text(ctx, title, W / 2, 262, 42, '#ffe066', 'center', 900);
  text(ctx, `${p.dayCatches} caught today · Day ${p.day} haul ${p.dayValue.toLocaleString()} coins`, W / 2, 316, 21, '#eaf6ff', 'center', 700);
  text(ctx, p.mode === 'time' || p.mode === 'endless'
    ? `score ${g.score.toLocaleString()} · deepest ${Math.round(Math.max(g.endlessDepth, p.bestDepth)).toLocaleString()} m`
    : `${rankFor(p.lifetimeCoins)} · ${Object.keys(p.fishdex).length}/56 species in the Fishdex`,
    W / 2, 352, 19, '#bff6ff', 'center', 600);
  button(g, ctx, W / 2 - 320, 400, 300, 56, '🛒 Sell & shop', () => { g.screen = 'shop'; }, { size: 19 });
  button(g, ctx, W / 2 + 20, 400, 300, 56, '▶ Fish again', () => startRun(g), { active: true, size: 19 });
  button(g, ctx, W / 2 - 160, 472, 320, 48, 'Surface (title)', () => { g.screen = 'title'; }, { size: 17 });
}

// Shop + Fishdex log: the "what the day was worth" screen. Left: the
// 56-species Fishdex grid (caught species in colour with counts, the rest
// as silhouettes with their stratum). Right: sell the tank, the day log,
// upgrade tracks and lures. Everything is a real button.
function renderShop(g, ctx) {
  const p = g.profile;
  drawStrata(ctx, 1500, 2400, g.t, { hideLabels: true });
  drawParticles(ctx, 1500, g.t, 5);
  ctx.fillStyle = 'rgba(2,12,24,0.45)'; ctx.fillRect(0, 0, W, H);
  text(ctx, '🛒 HARBOUR SHOP & FISHDEX LOG', 40, 58, 34, '#fff', 'left', 900);
  text(ctx, `🪙 ${p.coins.toLocaleString()} coins · ${rankFor(p.lifetimeCoins)} · Day ${p.day}`,
    W - 40, 58, 21, '#ffd977', 'right', 800);

  // Fishdex grid: 8 columns (one per stratum) x 7 rows.
  panel(ctx, 32, 82, 660, 560);
  text(ctx, `FISHDEX — ${Object.keys(p.fishdex).length}/56 species recorded`, 56, 118, 20, '#bff6ff', 'left', 800);
  ZONES.forEach((z, zi) => {
    text(ctx, z.name.split(' ')[0], 74 + zi * 80, 146, 12, 'rgba(190,230,255,0.85)', 'center', 700);
  });
  SPECIES.forEach((sp) => {
    const col = sp.zone;
    const row = SPECIES.filter((s) => s.zone === sp.zone).indexOf(sp);
    const x = 74 + col * 80, y = 192 + row * 62;
    const entry = p.fishdex[sp.id];
    ctx.save();
    ctx.fillStyle = entry ? 'rgba(30,90,110,0.65)' : 'rgba(10,26,44,0.65)';
    ctx.strokeStyle = g.dexSelected === sp.id ? '#ffd977' : 'rgba(140,220,255,0.25)';
    ctx.beginPath(); ctx.roundRect(x - 37, y - 28, 74, 56, 9); ctx.fill(); ctx.stroke();
    ctx.restore();
    drawFish(ctx, x, y - 4, 58, 1, sp.hue, sp.shape, sp.glow, g.t,
      { silhouette: !entry, phase: sp.id });
    text(ctx, entry ? `×${entry.count} · ${entry.bestCm}cm` : sp.rarity, x, y + 22, 11,
      entry ? '#9fe8c0' : 'rgba(160,190,215,0.8)', 'center', 700);
    g.buttons.push({ x: x - 37, y: y - 28, w: 74, h: 56, onClick: () => { g.dexSelected = sp.id; } });
  });
  const sel = g.dexSelected !== null ? SPECIES[g.dexSelected] : null;
  if (sel) {
    const entry = p.fishdex[sel.id];
    text(ctx, entry
      ? `${sel.name} — ${ZONES[sel.zone].name}, best ${entry.bestCm} cm, ${entry.count} caught, ${entry.totalValue.toLocaleString()}c lifetime`
      : `${sel.name} — ${ZONES[sel.zone].name}, ${sel.minCm}–${sel.maxCm} cm, ${sel.rarity}, fights: ${sel.behaviour}`,
      56, 628, 16, '#ffe9a8', 'left', 700);
  } else {
    text(ctx, 'Click a species for its record. Golden variants pay 12×.', 56, 628, 15, '#9fd8ef', 'left', 600);
  }

  // Day log + tank sale.
  panel(ctx, 716, 82, 532, 196);
  const tankValue = p.tank.reduce((s, f) => s + saleValue(f, p.gear), 0);
  text(ctx, `DAY ${p.day} LOG`, 744, 118, 20, '#bff6ff', 'left', 800);
  text(ctx, `${p.dayCatches} caught today · haul sold ${p.dayValue.toLocaleString()} coins`, 744, 150, 18, '#eaf6ff', 'left', 700);
  text(ctx, `tank: ${p.tank.length}/${statsOf(g).tankCapacity} fish worth ${tankValue.toLocaleString()} coins`, 744, 180, 17, '#9fe8c0', 'left', 700);
  const best = [...p.tank].sort((a, b) => b.value - a.value)[0];
  text(ctx, best ? `best in tank: ${best.name} ${best.cm}cm · ${best.value}c` : 'tank is empty — drop the lure!',
    744, 208, 15, '#9fd8ef', 'left', 600);
  button(g, ctx, 744, 222, 300, 44, `Sell tank (+${tankValue.toLocaleString()}c)`, () => {
    if (!p.tank.length) return;
    const { total, quests } = sellTank(p);
    toast(g, `Sold the day's haul: +${total.toLocaleString()} coins`, '#9fe8c0');
    quests.forEach((q) => toast(g, `Quest: ${q.name} +${q.reward}c`));
    sfx.coin(); g.save();
  }, { active: p.tank.length > 0, size: 17 });
  button(g, ctx, 1058, 222, 162, 44, 'New day →', () => {
    p.day++; p.dayCatches = 0; p.dayValue = 0; g.save();
    toast(g, `Day ${p.day}. The strata are waiting.`);
  }, { size: 16 });

  // Upgrades.
  panel(ctx, 716, 292, 532, 248);
  text(ctx, '⚙ UPGRADES', 744, 326, 19, '#bff6ff', 'left', 800);
  UPGRADES.forEach((u, i) => {
    const level = p.gear[u.id];
    const cost = upgradeCost(u.id, level);
    const y = 344 + i * 32;
    text(ctx, `${u.name} ${'●'.repeat(level)}${'○'.repeat(5 - level)}`, 744, y + 16, 16, '#eaf6ff', 'left', 700);
    if (cost === null) text(ctx, 'MAX', 1188, y + 16, 15, '#7be495', 'right', 800);
    else button(g, ctx, 1064, y - 4, 156, 30, `Upgrade ${cost}c`, () => {
      if (p.coins < cost) { toast(g, `Need ${cost} coins`, '#ffb3a8'); return; }
      p.coins -= cost; p.gear[u.id]++; sfx.buy(); g.save();
      toast(g, `${u.name} level ${p.gear[u.id]} — ${u.blurb}`, '#9fe8c0');
    }, { size: 14 });
  });
  // Lures.
  panel(ctx, 716, 552, 532, 90);
  text(ctx, '🪱 LURES (click to equip)', 744, 580, 16, '#bff6ff', 'left', 800);
  LURES.forEach((lure, i) => {
    const owned = p.ownedLures.includes(lure.id);
    button(g, ctx, 736 + i * 84, 592, 78, 38,
      owned ? lure.name.split(' ')[0] : `${lure.price}c`,
      () => {
        if (owned) { p.lure = lure.id; toast(g, `${lure.name}: ${lure.blurb}`); }
        else if (p.coins >= lure.price) {
          p.coins -= lure.price; p.ownedLures.push(lure.id); p.lure = lure.id;
          sfx.buy(); toast(g, `${lure.name} bought & equipped`);
        } else toast(g, `Need ${lure.price} coins for ${lure.name}`, '#ffb3a8');
        g.save();
      }, { active: p.lure === lure.id, size: 13 });
  });

  button(g, ctx, 32, H - 64, 280, 48, '▶ Back to the boat', () => { g.screen = 'title'; }, { active: true, size: 18 });
  const openQuests = QUESTS.filter((q) => !p.questsDone.includes(q.id)).slice(0, 2);
  text(ctx, openQuests.length
    ? 'Quests: ' + openQuests.map((q) => `${q.name} (+${q.reward}c)`).join(' · ')
    : 'All 12 quests complete. You are the Fathom.',
    336, H - 34, 16, '#ffe9a8', 'left', 700);
  toastsAndFloaters(g, ctx);
}

function renderHelp(g, ctx) {
  drawStrata(ctx, 900, 1800, g.t, { hideLabels: true });
  ctx.fillStyle = 'rgba(2,12,24,0.6)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, 190, 56, 900, 688);
  text(ctx, 'HOW TO FISH THE FATHOM', W / 2, 116, 38, '#fff', 'center', 900);
  const lines = [
    ['1 · CAST', 'Hold SPACE / mouse to charge the power meter, release to drop the glowing lure.'],
    ['2 · SINK', 'Steer ← → as the lure sinks through the strata. Hold SPACE to sink fast, R to reel in.'],
    ['3 · SONAR', 'Press Q: a ping reveals fish silhouettes around you. Deep fish only bite inside your glow.'],
    ['4 · STRIKE', 'When a fish bites, strike (SPACE / click) as the marker crosses the green centre —'],
    ['', 'a perfect hook tires the fish before the fight even starts.'],
    ['5 · FIGHT', 'Hold SPACE to reel. Keep tension in the GREEN band to drain stamina.'],
    ['', 'Counter-steer ← → against the pull arrows. Red builds snap risk; slack shakes the hook.'],
    ['6 · SELL', 'Land fish into the tank, sell the day\u2019s haul in the shop, buy gear, chart deeper strata.'],
    ['BOSSES', 'Six leviathans: they charge, summon, dive, and telegraph a line-snap you must RELEASE through.'],
    ['HAZARDS', 'Kelp snags, jelly stings, bait-thief octopus, vent plumes, twilight currents.'],
    ['MODES', 'Campaign · Boss Hunt · Time Attack 90s · Endless Abyss · Daily Dive (seeded) · Zen Drift.'],
    ['KEYS', 'SPACE cast/strike/reel · ←→/AD steer · Q sonar · B shop/log · H help · P pause · M mute'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 168 + i * 42;
    if (head) text(ctx, head, 252, y, 19, '#ffd977', 'left', 900);
    text(ctx, body, 392, y, 18, '#eaf6ff', 'left', 600);
  });
  button(g, ctx, W / 2 - 160, H - 118, 320, 52, '▶ Drop the lure', () => { g.screen = 'title'; }, { active: true, size: 19 });
}

export function render(g, ctx) {
  g.buttons = [];
  ctx.clearRect(0, 0, W, H);
  if (g.screen === 'title') renderTitle(g, ctx);
  else if (g.screen === 'shop') renderShop(g, ctx);
  else if (g.screen === 'help') renderHelp(g, ctx);
  else renderPlay(g, ctx);
}

// ---------------------------------------------------------- shot presets ---
// Frozen, composed states for screenshots — the same screens and HUD the
// player sees, with a believable mid-game profile so counters, the Fishdex
// and the day log all show real numbers.
export function applyShot(g, name) {
  const p = g.profile;
  g.frozen = true;
  g.t = 4.2;
  p.coins = 2840; p.lifetimeCoins = 9650; p.day = 6;
  p.dayCatches = 14; p.dayValue = 2340; p.totalCatches = 96;
  p.unlockedZones = [0, 1, 2, 3, 4, 5];
  p.gear = { rod: 3, line: 3, sonar: 2, tank: 2, light: 3, winch: 2 };
  p.ownedLures = ['worm', 'spoon', 'glowshrimp', 'bloodball'];
  p.lure = 'glowshrimp';
  p.tank = [
    { speciesId: 28, name: 'Anglerfish', cm: 52, value: 310, variant: 'plain', zone: 4, depthM: 1240, hue: 260, shape: 'angler', glow: 1, rarity: 'common', behaviour: 'aggressive' },
    { speciesId: 33, name: 'Shiny Fangtooth', cm: 29, value: 940, variant: 'shiny', zone: 4, depthM: 1380, hue: 10, shape: 'angler', glow: 0.6, rarity: 'rare', behaviour: 'aggressive' },
    { speciesId: 24, name: 'Moon Opah', cm: 98, value: 260, variant: 'plain', zone: 2, depthM: 540, hue: 330, shape: 'round', glow: 0.4, rarity: 'rare', behaviour: 'circle' },
  ];
  p.fishdex = {};
  SPECIES.slice(0, 34).forEach((sp, i) => {
    p.fishdex[sp.id] = { count: 1 + (i * 7) % 9, bestCm: Math.round(sp.maxCm * 0.82), totalValue: sp.value * 3 };
  });
  g.titleZone = 4;
  p.questsDone = QUESTS.slice(0, 8).map((q) => q.id);

  if (name === 'cover') {
    g.screen = 'title';
    p.mode = 'campaign';
  } else if (name === 'play') {
    g.screen = 'play'; p.mode = 'campaign';
    g.phase = 'fight';
    g.lure = { x: 700, depth: 1240, vx: 0 };
    g.camDepth = 1256;
    const fish = { speciesId: 28, name: 'Anglerfish', baseName: 'Anglerfish', zone: 4, cm: 57,
      value: 340, variant: 'plain', behaviour: 'aggressive', hue: 260, shape: 'angler',
      glow: 1, rarity: 'common', depthM: 1240 };
    g.target = { fish, x: 560, dir: 1, len: 300 };
    g.fight = newFight(fish, p.gear);
    g.fight.tension = 58; g.fight.pull = -1;
    g.fight.stamina = g.fight.staminaMax * 0.62;
    g.sonarPings = [{ x: 700, y: H / 2 - 14, r: 150 }];
    const midnight = SPECIES.filter((s) => s.zone === 4);
    g.fish.forEach((f, i) => {
      f.species = midnight[i % midnight.length];
      f.len = clamp(46 + f.species.maxCm * 0.55, 52, 190);
      f.revealed = i % 3 === 0 ? 3 : 0;
      f.depth = 1120 + (i * 37) % 260;
      f.x = 90 + (i * 173) % 1100;
      f.dir = i % 2 ? -1 : 1;
    });
    say(g, ''); g.messageTimer = 0;
  } else if (name === 'boss') {
    g.screen = 'play'; p.mode = 'boss';
    g.boss = BOSSES[5]; g.bossPick = 5;
    g.phase = 'fight';
    g.lure = { x: 878, depth: 4680, vx: 0 };
    g.camDepth = 4700;
    const fish = { speciesId: -1, name: g.boss.name, baseName: g.boss.name, zone: 7, cm: g.boss.cm,
      value: g.boss.reward, variant: 'plain', behaviour: 'aggressive', hue: g.boss.hue,
      shape: g.boss.shape, glow: 1, rarity: 'legendary', depthM: 4680 };
    g.target = { fish, x: 500, dir: 1, len: 720 };
    g.fight = newFight(fish, p.gear, g.boss);
    g.fight.tension = 71; g.fight.pull = 1;
    g.fight.stamina = g.fight.staminaMax * 0.58;
    g.fight.phase = 'snap-telegraph'; g.fight.telegraph = 1.2;
    g.message = 'LINE-SNAP TELEGRAPH — RELEASE the reel!';
    g.messageTimer = 99;
    const trench = SPECIES.filter((s) => s.zone === 7);
    g.fish.forEach((f, i) => {
      f.species = trench[i % trench.length];
      f.len = clamp(46 + f.species.maxCm * 0.4, 52, 150);
      f.revealed = 0;
      f.depth = 4580 + (i * 53) % 260;
      f.x = 70 + (i * 211) % 1140;
      f.dir = i % 2 ? -1 : 1;
    });
  } else if (name === 'shop') {
    g.screen = 'shop';
    g.dexSelected = 33;
  }
}
