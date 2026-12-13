// FATHOM boot: canvas sizing, profile persistence, input wiring and the
// animation loop. All game logic lives in ui.js/engine.js; this file only
// connects the browser to them. Progress (coins, gear, Fishdex, quests,
// unlocked strata) persists in localStorage; ?shot=<name> freezes a
// composed state for screenshots and never touches the saved profile.

import { newProfile } from './engine.js';
import { createGame, update, render, handleKey, handlePointer, applyShot } from './ui.js';
import { W, H } from './art.js';
import { setMuted } from './audio.js';

const SAVE_KEY = 'fathom-profile-v1';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seedParam = params.get('seed');

function loadProfile() {
  if (shot) return newProfile(); // screenshots never read or write saves
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return newProfile();
    const saved = JSON.parse(raw);
    // Merge over a fresh profile so new fields appear after updates.
    const fresh = newProfile();
    return { ...fresh, ...saved, gear: { ...fresh.gear, ...(saved.gear || {}) } };
  } catch {
    return newProfile();
  }
}

const profile = loadProfile();
if (seedParam) profile.seedText = seedParam;
if (profile.muted) setMuted(true);

function save() {
  if (shot) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(profile));
  } catch {
    // Storage full or blocked: the game still plays, it just forgets.
  }
}

const game = createGame(profile, save);
if (shot) applyShot(game, shot);

// Fit the 1280x800 stage into the window while keeping its aspect; pointer
// coordinates are mapped back into stage space for button hit-tests.
function resize() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
  const hint = document.getElementById('hint');
  if (hint) hint.style.display = shot || scale < 0.98 ? 'none' : '';
}
window.addEventListener('resize', resize);
resize();

function stagePos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  const { x, y } = stagePos(event);
  handlePointer(game, x, y, true);
});
window.addEventListener('pointerup', (event) => {
  const { x, y } = stagePos(event);
  handlePointer(game, x, y, false);
});
canvas.addEventListener('pointermove', (event) => {
  const { x, y } = stagePos(event);
  game.pointer.x = x;
  game.pointer.y = y;
});

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) {
    event.preventDefault();
  }
  if (!event.repeat) handleKey(game, event.code, true);
});
window.addEventListener('keyup', (event) => handleKey(game, event.code, false));

// Fixed-step-ish loop: clamp dt so a backgrounded tab cannot teleport the
// lure through three strata in one frame.
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(game, dt);
  render(game, ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
