// FATHOM art: all canvas drawing. The ocean is a vertical cross-section —
// strata of coloured water stacked by depth — and every fish is a procedural
// silhouette (seven body shapes, wagging tails, photophore glow) so 56
// species and 6 leviathans need no image files at all.

import { ZONES } from './data.js';
import { clamp, lerp, makeRng } from './engine.js';

export const W = 1280;
export const H = 800;

export function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mixHex(a, b, t) {
  const ca = hexRgb(a), cb = hexRgb(b);
  const c = ca.map((v, i) => Math.round(lerp(v, cb[i], t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
export function hsla(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }

// Water colour at an absolute depth, interpolated inside its stratum.
export function waterColorAt(depthM) {
  for (const z of ZONES) {
    if (depthM <= z.depthBottom) {
      const t = clamp((depthM - z.depthTop) / (z.depthBottom - z.depthTop), 0, 1);
      return mixHex(z.top, z.bottom, t);
    }
  }
  return ZONES[ZONES.length - 1].bottom;
}

// Draw the strata behind a camera centred on camDepth (metres), showing
// viewMetres of water. Zone boundary lines get name + depth labels on the
// left ruler so the player always reads how deep they are.
export function drawStrata(ctx, camDepth, viewMetres, t, opts = {}) {
  const topDepth = camDepth - viewMetres / 2;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  for (let i = 0; i <= 8; i++) {
    grad.addColorStop(i / 8, waterColorAt(topDepth + (viewMetres * i) / 8));
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // God rays only where the sun still exists.
  if (topDepth < 900) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = 120 + i * 175 + Math.sin(t * 0.24 + i * 1.7) * 26;
      const ray = ctx.createLinearGradient(x, 0, x + 130, H);
      const fade = clamp(1 - topDepth / 900, 0, 1) * 0.30;
      ray.addColorStop(0, `rgba(255,250,205,${fade})`);
      ray.addColorStop(1, 'rgba(255,250,205,0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(x, -10); ctx.lineTo(x + 62, -10);
      ctx.lineTo(x + 230, H); ctx.lineTo(x + 90, H);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Zone boundaries + ruler labels.
  ctx.textAlign = 'left';
  for (const z of ZONES) {
    const y = ((z.depthTop - topDepth) / viewMetres) * H;
    if (y < -30 || y > H + 30) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.setLineDash([7, 7]);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    ctx.setLineDash([]);
    if (!opts.hideLabels) {
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(`${z.name.toUpperCase()} · ${z.depthTop} m`, 18, y + 22);
    }
  }
  // Depth ticks every 100 m on the right edge.
  if (opts.hideLabels) return;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.textAlign = 'right';
  const firstTick = Math.ceil(topDepth / 100) * 100;
  for (let d = firstTick; d < topDepth + viewMetres; d += 100) {
    const y = ((d - topDepth) / viewMetres) * H;
    ctx.fillRect(W - 26, y, 14, 1.5);
    ctx.fillText(`${d} m`, W - 32, y + 4);
  }
  ctx.textAlign = 'left';
}

// Marine snow / plankton: deterministic particle field drifting with depth,
// denser and brighter in the glow strata.
export function drawParticles(ctx, camDepth, t, seed = 7) {
  const rng = makeRng(seed);
  ctx.save();
  for (let i = 0; i < 130; i++) {
    const px = rng() * W;
    const baseY = rng() * (H + 240) - 120;
    const speed = 6 + rng() * 20;
    const size = 0.8 + rng() * 2.4;
    const drift = Math.sin(t * 0.5 + i * 1.3) * 9;
    const y = ((baseY + t * speed - camDepth * 0.55) % (H + 240) + H + 240) % (H + 240) - 120;
    const depthHere = camDepth + (y / H - 0.5) * 300;
    const glowZone = depthHere > 650;
    ctx.fillStyle = glowZone && i % 5 === 0
      ? `hsla(${180 + (i * 37) % 160},95%,78%,${0.5 + 0.4 * Math.sin(t * 2 + i)})`
      : `rgba(255,255,255,${0.16 + (i % 4) * 0.07})`;
    ctx.beginPath();
    ctx.arc(px + drift, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Zone dressing: kelp columns, jelly bells, vent chimneys, trench rocks.
// Drawn in screen space anchored to the camera depth so it scrolls past.
export function drawDressing(ctx, zoneIndex, camDepth, t) {
  ctx.save();
  if (zoneIndex === 1) { // Kelp Cathedral columns
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 145 + Math.sin(i * 7.3) * 30;
      ctx.strokeStyle = 'rgba(24,110,64,0.75)';
      ctx.lineWidth = 13;
      ctx.beginPath();
      for (let y = H + 20; y >= -20; y -= 46) {
        const sway = Math.sin(t * 0.7 + y * 0.012 + i * 2.1) * 22;
        if (y === H + 20) ctx.moveTo(x + sway, y); else ctx.lineTo(x + sway, y);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(46,160,90,0.8)';
      for (let k = 0; k < 6; k++) {
        const y = 90 + k * 125 + ((i * 53) % 60);
        const sway = Math.sin(t * 0.7 + y * 0.012 + i * 2.1) * 22;
        ctx.beginPath();
        ctx.ellipse(x + sway + (k % 2 ? 30 : -30), y, 34, 11, (k % 2 ? -0.5 : 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (zoneIndex === 3) { // Jellyfish Drift bells
    for (let i = 0; i < 11; i++) {
      const x = ((i * 173 + Math.sin(t * 0.3 + i) * 30) % (W + 120)) - 60;
      const y = ((i * 211 + t * (9 + i % 4 * 3)) % (H + 220)) - 110;
      drawJelly(ctx, x, y, 26 + (i % 4) * 13, 320 + (i % 3) * 14, t + i);
    }
  } else if (zoneIndex === 5) { // Hydrothermal vent chimneys
    for (let i = 0; i < 5; i++) {
      const x = 130 + i * 270;
      ctx.fillStyle = 'rgba(16,12,20,0.92)';
      ctx.beginPath();
      ctx.moveTo(x - 56, H); ctx.lineTo(x - 17, H - 190 - (i % 3) * 55);
      ctx.lineTo(x + 15, H - 205 - (i % 3) * 55); ctx.lineTo(x + 58, H);
      ctx.closePath(); ctx.fill();
      const plume = ctx.createLinearGradient(x, H - 200, x, H - 520);
      plume.addColorStop(0, 'rgba(30,26,34,0.55)');
      plume.addColorStop(1, 'rgba(30,26,34,0)');
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.moveTo(x - 13, H - 195); ctx.quadraticCurveTo(x + Math.sin(t + i) * 26, H - 360, x + 34, H - 540);
      ctx.lineTo(x + 74, H - 540); ctx.quadraticCurveTo(x + 44, H - 350, x + 15, H - 195);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,140,60,0.9)';
      ctx.beginPath(); ctx.arc(x, H - 200 - (i % 3) * 55, 6 + Math.sin(t * 6 + i) * 2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (zoneIndex >= 6) { // Abyss / trench rock silhouettes
    ctx.fillStyle = 'rgba(4,3,14,0.9)';
    for (const side of [0, 1]) {
      ctx.beginPath();
      const baseX = side ? W : 0;
      ctx.moveTo(baseX, 0);
      for (let y = 0; y <= H; y += 64) {
        const bite = 46 + Math.abs(Math.sin(y * 0.011 + side * 4 + camDepth * 0.002)) * 120;
        ctx.lineTo(side ? W - bite : bite, y);
      }
      ctx.lineTo(baseX, H);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawJelly(ctx, x, y, r, hue, t) {
  const pulse = 1 + Math.sin(t * 2.1) * 0.1;
  ctx.save();
  ctx.translate(x, y);
  const grad = ctx.createRadialGradient(0, -r * 0.3, r * 0.15, 0, 0, r * 1.25);
  grad.addColorStop(0, hsla(hue, 95, 86, 0.95));
  grad.addColorStop(0.65, hsla(hue, 90, 70, 0.62));
  grad.addColorStop(1, hsla(hue, 90, 62, 0.08));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * pulse, r * 0.82 / pulse, 0, Math.PI, 0);
  ctx.quadraticCurveTo(r * 0.5, r * 0.34, 0, r * 0.22);
  ctx.quadraticCurveTo(-r * 0.5, r * 0.34, -r * pulse, 0);
  ctx.fill();
  ctx.strokeStyle = hsla(hue, 95, 80, 0.55);
  ctx.lineWidth = 2.4;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.24, r * 0.2);
    ctx.quadraticCurveTo(i * r * 0.3 + Math.sin(t * 2 + i) * 8, r * 1.25,
      i * r * 0.2 + Math.sin(t * 1.6 + i * 1.4) * 13, r * 2.25);
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------- fish shapes --
// One procedural fish. len is nose-to-tail pixels, dir +1 faces right.
// opts: {silhouette, alpha, mouthOpen, golden, shiny, dark, look} where look
// is the pupil offset in eye radii (so a fish can stare at the lure).
// The read at screenshot size comes from contrast, not outline: a dark
// saturated back, a pale countershaded belly catching the lure light, a
// cyan rim along the spine, translucent rayed fins, two rows of photophore
// cores with halos, and — for the predators — a gape full of needle teeth.
// Detail is gated on len so the 56-cell Fishdex grid stays cheap and clean.
const SHAPE_PROPS = {
  dart:   { height: 0.30, tail: 0.34, nose: 0.10 },
  round:  { height: 0.54, tail: 0.30, nose: 0.22 },
  bulky:  { height: 0.54, tail: 0.28, nose: 0.30 },
  flat:   { height: 0.16, tail: 0.42, nose: 0.16 },
  eel:    { height: 0.20, tail: 0.10, nose: 0.12 },
  ribbon: { height: 0.34, tail: 0.16, nose: 0.14 },
  angler: { height: 0.62, tail: 0.26, nose: 0.34 },
};
const PREDATOR = new Set(['angler', 'bulky']);

export function drawFish(ctx, x, y, len, dir, hue, shape, glow, t, opts = {}) {
  const p = SHAPE_PROPS[shape] || SHAPE_PROPS.dart;
  const h = len * p.height;
  const wag = Math.sin(t * 6.5 + (opts.phase || 0)) * len * 0.07;
  const sil = opts.silhouette;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.globalAlpha = opts.alpha ?? 1;

  // Three-stop countershading: dark back, saturated flank, pale belly.
  // Predators keep a darker belly so the gape and teeth stay the highlight.
  const bellyL = PREDATOR.has(shape) ? 46 : 64;
  const stops = sil
    ? ['rgba(7,15,32,0.97)', 'rgba(5,11,26,0.97)', 'rgba(4,8,20,0.97)']
    : opts.dark
      ? [hsla(hue, 50, 15), hsla(hue, 56, 7), hsla(hue, 48, 13)]
      : opts.golden
        ? [hsla(hue, 92, 64), hsla(hue, 95, 50), hsla(hue, 88, 72)]
        : [hsla(hue, 58, 49), hsla(hue, 64, 33), hsla(hue, 44, bellyL)];
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, stops[0]);
  grad.addColorStop(0.55, stops[1]);
  grad.addColorStop(1, stops[2]);
  ctx.fillStyle = grad;
  const finFill = sil ? 'rgba(7,15,32,0.97)'
    : hsla(hue, opts.golden ? 90 : 72, opts.dark ? 20 : 42, 0.62);
  const rim = hsla(hue, 95, 82, sil ? 0.38 : 0.55);
  const detail = len > 90; // scales, mottling, fin rays, second light row

  if (shape === 'eel' || shape === 'ribbon') {
    // A swimming sine ribbon, thick at the head, tapering to the tail.
    ctx.beginPath();
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const px = len / 2 - u * len;
      const py = Math.sin(t * 5.2 - u * 6.2 + (opts.phase || 0)) * len * 0.075 * (0.3 + u);
      const thick = (h / 2) * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.62) * (1 - u * 0.72) + 1.5;
      if (i === 0) ctx.moveTo(px, py - thick); else ctx.lineTo(px, py - thick);
    }
    for (let i = segs; i >= 0; i--) {
      const u = i / segs;
      const px = len / 2 - u * len;
      const py = Math.sin(t * 5.2 - u * 6.2 + (opts.phase || 0)) * len * 0.075 * (0.3 + u);
      const thick = (h / 2) * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.62) * (1 - u * 0.72) + 1.5;
      ctx.lineTo(px, py + thick);
    }
    ctx.closePath(); ctx.fill();
  } else {
    // Tail fin first, behind the body: translucent, rayed, forked.
    const tailX = -len / 2 + len * 0.06;
    const tailH = Math.min(h * 0.95, len * 0.36);
    ctx.fillStyle = finFill;
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.7, -tailH * 0.76 + wag, tailX - len * p.tail, -tailH + wag);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.45, wag * 0.6, tailX - len * p.tail, tailH + wag);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.7, tailH * 0.76 + wag, tailX, 0);
    ctx.fill();
    if (detail && !sil) {
      ctx.strokeStyle = hsla(hue, 85, 72, 0.24);
      ctx.lineWidth = Math.max(1, len * 0.006);
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(tailX, 0);
        ctx.lineTo(tailX - len * p.tail * (i === 0 ? 0.55 : 0.94), i * tailH / 3.2 + wag);
        ctx.stroke();
      }
    }
    // Body: pointed nose, deep belly, narrow peduncle. Kept as a closure so
    // the detail pass can clip to exactly the same silhouette.
    const bodyPath = () => {
      ctx.beginPath();
      ctx.moveTo(len / 2, 0);
      ctx.quadraticCurveTo(len * 0.24, -h * 0.58, -len * 0.12, -h * 0.5);
      ctx.quadraticCurveTo(-len * 0.42, -h * 0.34, tailX, -h * 0.1);
      ctx.lineTo(tailX, h * 0.1);
      ctx.quadraticCurveTo(-len * 0.42, h * 0.4, -len * 0.1, h * 0.52);
      ctx.quadraticCurveTo(len * 0.26, h * 0.6, len / 2, 0);
      ctx.closePath();
    };
    ctx.fillStyle = grad;
    bodyPath(); ctx.fill();
    if (detail) {
      // Clipped interior: belly light pool, scale arcs, mottling, gill slit.
      ctx.save();
      bodyPath(); ctx.clip();
      if (!sil) {
        const pool = ctx.createRadialGradient(len * 0.18, h * 0.42, 0, len * 0.18, h * 0.42, len * 0.55);
        pool.addColorStop(0, 'rgba(255,246,214,0.2)');
        pool.addColorStop(1, 'rgba(255,246,214,0)');
        ctx.fillStyle = pool;
        ctx.fillRect(-len / 2, -h / 2, len, h);
        ctx.strokeStyle = hsla(hue, 80, 16, 0.17);
        ctx.lineWidth = Math.max(1, len * 0.007);
        const rows = 4, cols = Math.round(len / 34);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const sx = len * 0.3 - c * len * 0.085 - (r % 2) * len * 0.04;
            const sy = -h * 0.3 + r * h * 0.2;
            ctx.beginPath();
            ctx.arc(sx, sy, Math.min(24, len * 0.045), -1.15, 1.15);
            ctx.stroke();
          }
        }
        const speck = makeRng(7919 + hue * 13 + Math.round(len));
        ctx.fillStyle = hsla(hue, 85, 78, 0.16);
        for (let i = 0; i < 26; i++) {
          ctx.beginPath();
          ctx.arc((speck() - 0.42) * len, (speck() - 0.5) * h * 0.85,
            1 + speck() * len * 0.012, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Gill slit + lateral line read even on a silhouette.
      ctx.strokeStyle = sil ? 'rgba(160,220,255,0.3)' : hsla(hue, 75, 18, 0.55);
      ctx.lineWidth = Math.max(1.4, len * 0.011);
      ctx.beginPath();
      ctx.arc(len * 0.2, 0, h * 0.36, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = hsla(hue, 90, 80, sil ? 0.22 : 0.35);
      ctx.lineWidth = Math.max(1, len * 0.006);
      ctx.beginPath();
      ctx.moveTo(len * 0.34, -h * 0.02);
      ctx.quadraticCurveTo(0, h * 0.06, tailX + len * 0.02, 0);
      ctx.stroke();
      ctx.restore();
    }
    // Spine rim light: the lure catching the top edge.
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.4, len * 0.013);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(len / 2, 0);
    ctx.quadraticCurveTo(len * 0.24, -h * 0.58, -len * 0.12, -h * 0.5);
    ctx.quadraticCurveTo(-len * 0.42, -h * 0.34, tailX, -h * 0.1);
    ctx.stroke();
    // Dorsal fin (rayed fan) or, for predators, a row of back spines.
    ctx.fillStyle = finFill;
    if (PREDATOR.has(shape) && detail) {
      for (let i = 0; i < 6; i++) {
        const u = i / 5;
        const sx = lerp(len * 0.16, -len * 0.34, u);
        const sy = -h * (0.52 - Math.abs(u - 0.35) * 0.22);
        const sl = len * (0.1 - u * 0.045);
        ctx.beginPath();
        ctx.moveTo(sx - len * 0.03, sy + h * 0.06);
        ctx.quadraticCurveTo(sx - sl * 0.35, sy - sl * 0.7, sx - sl * 0.55, sy - sl);
        ctx.quadraticCurveTo(sx + len * 0.015, sy - sl * 0.4, sx + len * 0.035, sy + h * 0.06);
        ctx.closePath(); ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(len * 0.08, -h * 0.5);
      ctx.quadraticCurveTo(-len * 0.08, -h * 0.98, -len * 0.3, -h * 0.44);
      ctx.quadraticCurveTo(-len * 0.1, -h * 0.4, len * 0.08, -h * 0.5);
      ctx.fill();
    }
    // Pectoral fin: a fluttering fan with rays, not a blob.
    ctx.save();
    ctx.translate(len * 0.14, h * 0.14);
    ctx.rotate(0.7 + Math.sin(t * 7 + (opts.phase || 0)) * 0.3);
    ctx.fillStyle = finFill;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.1, len * 0.05, len * 0.075, len * 0.19);
    ctx.quadraticCurveTo(len * 0.01, len * 0.2, -len * 0.045, len * 0.1);
    ctx.quadraticCurveTo(-len * 0.03, len * 0.03, 0, 0);
    ctx.fill();
    if (detail && !sil) {
      ctx.strokeStyle = hsla(hue, 85, 74, 0.45);
      ctx.lineWidth = Math.max(1, len * 0.005);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(lerp(-len * 0.035, len * 0.07, i / 3), len * (0.12 + (i % 2) * 0.06));
        ctx.stroke();
      }
    }
    ctx.restore();
    if (shape === 'flat') { // ray wings
      ctx.beginPath();
      ctx.moveTo(len * 0.3, 0);
      ctx.quadraticCurveTo(0, -h * 2.5 + wag, -len * 0.34, -h * 0.4);
      ctx.quadraticCurveTo(0, -h * 0.5, len * 0.3, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(len * 0.3, 0);
      ctx.quadraticCurveTo(0, h * 2.5 + wag, -len * 0.34, h * 0.4);
      ctx.quadraticCurveTo(0, h * 0.5, len * 0.3, 0);
      ctx.fill();
    }
  }

  // Eels/ribbons get a lit belly stripe along the swimming sine instead of
  // the clipped scale pass (their silhouette is a moving ribbon).
  if ((shape === 'eel' || shape === 'ribbon') && detail) {
    ctx.strokeStyle = hsla(hue, 90, 80, sil ? 0.3 : 0.5);
    ctx.lineWidth = Math.max(1.4, len * 0.012);
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const px = len / 2 - u * len;
      const py = Math.sin(t * 5.2 - u * 6.2 + (opts.phase || 0)) * len * 0.075 * (0.3 + u)
        + h * 0.14 * (1 - u * 0.6);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Photophores: a flank row plus (on big glowing fish) a belly row, each
  // dot a white-hot core inside a coloured halo, pulsing out of phase so
  // the line of light ripples instead of blinking as one.
  if (glow > 0.12) {
    const rows = detail && glow > 0.4
      ? [{ yOff: 0.08, n: 1 }, { yOff: 0.34, n: 0.72 }]
      : [{ yOff: 0.1, n: 1 }];
    for (const row of rows) {
      const dots = Math.min(15, Math.max(3, Math.round(len / 30 * row.n)));
      for (let i = 0; i < dots; i++) {
        const u = dots === 1 ? 0 : i / (dots - 1);
        const px = lerp(len * 0.34, -len * 0.4, u);
        const py = Math.sin(u * Math.PI) * h * 0.16 + h * row.yOff;
        const pulse = 0.78 + 0.38 * Math.sin(t * 3.2 + i * 1.35 + row.yOff * 9);
        const r = Math.min(6.5, Math.max(1.5, len * 0.015)) * pulse;
        const halo = ctx.createRadialGradient(px, py, 0, px, py, r * 3.6);
        halo.addColorStop(0, hsla(hue, 100, 86, 0.9 * glow));
        halo.addColorStop(0.4, hsla(hue, 100, 70, 0.32 * glow));
        halo.addColorStop(1, hsla(hue, 100, 70, 0));
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(px, py, r * 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${0.92 * glow})`;
        ctx.beginPath(); ctx.arc(px, py, r * 0.55, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Angler esca: a tapered stalk arching over the gape, ending in a lamp
  // with a white core and dangling filaments — the fish's own lure, twin
  // to yours. It sways against the tail wag so it reads as bait, not fin.
  if (shape === 'angler') {
    const sway = Math.sin(t * 2.4 + (opts.phase || 0)) * len * 0.02;
    const lx = len * 0.6 + sway, ly = -h * 0.66 + Math.cos(t * 1.9) * len * 0.012;
    ctx.strokeStyle = sil ? 'rgba(6,14,30,0.96)' : hsla(hue, 55, 26);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.4, len * 0.02);
    ctx.beginPath();
    ctx.moveTo(len * 0.18, -h * 0.44);
    ctx.quadraticCurveTo(len * 0.34, -h * 0.92, len * 0.5, -h * 0.8);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.6, len * 0.011);
    ctx.beginPath();
    ctx.moveTo(len * 0.5, -h * 0.8);
    ctx.quadraticCurveTo(len * 0.58, -h * 0.78, lx, ly);
    ctx.stroke();
    const lamp = ctx.createRadialGradient(lx, ly, 0, lx, ly, len * 0.19);
    lamp.addColorStop(0, 'rgba(255,250,224,0.98)');
    lamp.addColorStop(0.22, hsla(hue, 100, 80, 0.8));
    lamp.addColorStop(1, hsla(hue, 100, 70, 0));
    ctx.fillStyle = lamp;
    ctx.beginPath(); ctx.arc(lx, ly, len * 0.19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(lx, ly, Math.max(2.2, len * 0.02), 0, Math.PI * 2); ctx.fill();
    if (detail) {
      ctx.strokeStyle = hsla(hue, 100, 84, 0.65);
      ctx.lineWidth = Math.max(1, len * 0.005);
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(lx + i * len * 0.012, ly + len * 0.018);
        ctx.quadraticCurveTo(lx + i * len * 0.03 + sway * 0.4, ly + len * 0.07,
          lx + i * len * 0.042, ly + len * 0.11);
        ctx.stroke();
      }
    }
    // Chin barbel, the angler's second feeler.
    ctx.strokeStyle = sil ? 'rgba(6,14,30,0.96)' : hsla(hue, 55, 28);
    ctx.lineWidth = Math.max(1.6, len * 0.01);
    ctx.beginPath();
    ctx.moveTo(len * 0.36, h * 0.42);
    ctx.quadraticCurveTo(len * 0.42, h * 0.68, len * 0.36 + sway * 0.6, h * 0.82);
    ctx.stroke();
  }

  // Mouth first (teeth and gape sit over the body), eye last on top.
  // Predators always show fangs; a hooked fish of any shape gapes.
  const gape = opts.mouthOpen || shape === 'angler';
  if (gape && shape !== 'eel' && shape !== 'ribbon') {
    const mx = len * 0.45, my = h * 0.05;
    const mrx = len * (shape === 'angler' ? 0.11 : 0.06);
    const mry = h * (shape === 'angler' ? 0.22 : 0.17);
    const mouth = ctx.createRadialGradient(mx, my, 0, mx, my, mrx * 1.6);
    mouth.addColorStop(0, sil ? 'rgba(2,4,10,0.98)' : 'rgba(46,6,18,0.97)');
    mouth.addColorStop(1, sil ? 'rgba(2,4,10,0.9)' : 'rgba(14,2,8,0.95)');
    ctx.fillStyle = mouth;
    ctx.beginPath(); ctx.ellipse(mx, my, mrx, mry, 0.08, 0, Math.PI * 2); ctx.fill();
    if (!sil && detail) { // tongue shadow at the floor of the gape
      ctx.fillStyle = 'rgba(150,52,78,0.34)';
      ctx.beginPath();
      ctx.ellipse(mx - mrx * 0.15, my + mry * 0.55, mrx * 0.72, mry * 0.34, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (!sil && (PREDATOR.has(shape) || shape === 'eel')) {
    // Needle teeth on both jaws, longest mid-gape, raked back toward the
    // throat so prey (and the eye) slide inward. Ivory, not flat white.
    const n = shape === 'angler' ? 9 : 6;
    ctx.fillStyle = 'rgba(242,238,218,0.96)';
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const tx = lerp(len * 0.5, len * 0.36, u);
      const long = (0.42 + Math.sin(u * Math.PI) * 0.8) * len * 0.042 * (i % 2 ? 0.62 : 1);
      const bw = Math.max(1.6, len * 0.011);
      const topY = h * lerp(-0.02, -0.16, u);
      ctx.beginPath();
      ctx.moveTo(tx - bw, topY); ctx.lineTo(tx + bw, topY);
      ctx.lineTo(tx - long * 0.22, topY + long);
      ctx.closePath(); ctx.fill();
      const botY = h * lerp(0.14, 0.3, u);
      ctx.beginPath();
      ctx.moveTo(tx - bw, botY); ctx.lineTo(tx + bw, botY);
      ctx.lineTo(tx - long * 0.22, botY - long * 0.85);
      ctx.closePath(); ctx.fill();
    }
  } else if (!sil && !gape) {
    ctx.strokeStyle = 'rgba(10,24,36,0.6)';
    ctx.lineWidth = Math.max(1.3, len * 0.009);
    ctx.beginPath();
    ctx.arc(len * 0.4, h * 0.02, len * 0.07, 0.25, 1.5);
    ctx.stroke();
  }

  // Eye: big on predators, amber iris, pupil aimed by opts.look (default
  // forward-down, toward where a lure would hang), twin highlights.
  // A silhouette keeps only the glint — something down there is awake.
  const eyeX = len * 0.32, eyeY = -h * 0.16;
  const eyeR = clamp(len * (PREDATOR.has(shape) ? 0.042 : 0.03), 2.4, 21);
  if (sil) {
    const glint = ctx.createRadialGradient(eyeX, eyeY, 0, eyeX, eyeY, eyeR * 2.6);
    glint.addColorStop(0, hsla(hue, 100, 88, 0.95));
    glint.addColorStop(1, hsla(hue, 100, 80, 0));
    ctx.fillStyle = glint;
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(eyeX, eyeY, Math.max(1.6, eyeR * 0.42), 0, Math.PI * 2); ctx.fill();
  } else {
    if (detail) { // heavy brow ridge over a predator's eye
      ctx.strokeStyle = hsla(hue, 60, opts.dark ? 34 : 30, 0.8);
      ctx.lineWidth = Math.max(2, eyeR * 0.42);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY - eyeR * 0.18, eyeR * 1.28, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    const sclera = ctx.createRadialGradient(
      eyeX - eyeR * 0.3, eyeY - eyeR * 0.3, eyeR * 0.1, eyeX, eyeY, eyeR);
    sclera.addColorStop(0, '#fff8e2');
    sclera.addColorStop(1, PREDATOR.has(shape) ? '#d9a84e' : '#cfe6ef');
    ctx.fillStyle = sclera;
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2); ctx.fill();
    const look = opts.look || { x: 0.34, y: 0.3 };
    const px = eyeX + look.x * eyeR * 0.52;
    const py = eyeY + look.y * eyeR * 0.52;
    ctx.fillStyle = PREDATOR.has(shape) ? hsla(36, 92, 42) : hsla(hue, 70, 30);
    ctx.beginPath(); ctx.arc(px, py, eyeR * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a141e';
    ctx.beginPath(); ctx.arc(px, py, eyeR * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(px - eyeR * 0.22, py - eyeR * 0.3, Math.max(1, eyeR * 0.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(px + eyeR * 0.26, py + eyeR * 0.34, Math.max(0.7, eyeR * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------- the leviathan head --
// The cover hook, drawn as one cinematic shape: a trench angler's head
// filling the right two-thirds of the frame, body running off-screen, jaws
// parted around darkness, its own esca lit above the gape, and one huge eye
// whose pupil is aimed left-down at the player's lure. Anchor (x, y) is the
// right-centre of the frame; local +x runs off-screen, -x toward the lure.
// Everything is layered for the 2-second read: silhouette first, then the
// mouth void, ivory needle teeth, the amber eye, photophore constellations,
// and a cyan rim where the lure light catches skin.
export function drawLeviathanHead(ctx, x, y, s, t, hue = 348) {
  const breathe = Math.sin(t * 0.7);
  const gape = 1 + breathe * 0.055;           // jaws slowly work
  const sway = Math.sin(t * 1.15) * 9;        // esca drift
  const upTip = { x: -712, y: -140 * gape };
  const loTip = { x: -662, y: 150 * gape };
  const throat = { x: -352, y: 6 };
  ctx.save();
  ctx.translate(x, y + breathe * 5);
  ctx.scale(s, s);

  const headPath = () => {
    ctx.beginPath();
    ctx.moveTo(upTip.x, upTip.y);
    ctx.bezierCurveTo(-575, -292, -335, -338, -118, -308); // brow to back
    ctx.bezierCurveTo(28, -292, 92, -215, 92, -110);       // off-frame right
    ctx.lineTo(92, 302);
    ctx.bezierCurveTo(-130, 320, -432, 292, loTip.x, loTip.y); // belly to jaw
    ctx.bezierCurveTo(-522, 98, -424, 56, throat.x, throat.y); // lower jaw in
    ctx.bezierCurveTo(-468, -58, -602, -98, upTip.x, upTip.y); // upper jaw out
    ctx.closePath();
  };

  // Skin: near-black violet, lit from the lure side, magenta from below.
  const skin = ctx.createLinearGradient(0, -330, 0, 320);
  skin.addColorStop(0, hsla(hue, 72, 62));
  skin.addColorStop(0.45, hsla(hue, 76, 48));
  skin.addColorStop(1, hsla(hue, 80, 36));
  ctx.fillStyle = skin;
  headPath(); ctx.fill();

  ctx.save();
  headPath(); ctx.clip();
  const lureLight = ctx.createRadialGradient(-770, 0, 40, -770, 0, 760);
  lureLight.addColorStop(0, 'rgba(110,225,255,0.34)');
  lureLight.addColorStop(0.5, 'rgba(80,180,240,0.12)');
  lureLight.addColorStop(1, 'rgba(80,180,240,0)');
  ctx.fillStyle = lureLight;
  ctx.fillRect(-780, -350, 900, 700);
  const underGlow = ctx.createRadialGradient(-260, 380, 30, -260, 380, 560);
  underGlow.addColorStop(0, hsla(330, 95, 62, 0.2));
  underGlow.addColorStop(1, hsla(330, 95, 62, 0));
  ctx.fillStyle = underGlow;
  ctx.fillRect(-780, -350, 900, 700);
  // Mottled hide + old scars, deterministic so the cover never shimmers.
  const speck = makeRng(4242 + hue);
  for (let i = 0; i < 150; i++) {
    const px = -700 + speck() * 790;
    const py = -320 + speck() * 630;
    ctx.fillStyle = speck() < 0.5
      ? hsla(hue, 80, 74, 0.05 + speck() * 0.08)
      : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(px, py, 3 + speck() * 17, 2 + speck() * 7, speck() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(220,235,245,0.2)';
  ctx.lineWidth = 2.4;
  for (const [sx, sy, len2, ang] of [[-210, -190, 92, 0.5], [-150, 120, 74, -0.4], [-330, 196, 58, 0.25]]) {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len2, sy + Math.sin(ang) * len2);
    ctx.stroke();
  }
  // Gill slits: three dark arcs behind the eye.
  ctx.strokeStyle = 'rgba(2,2,10,0.62)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.lineWidth = 11 - i * 2.4;
    ctx.beginPath();
    ctx.arc(-118 - i * 44, 6, 168 - i * 16, -1.02, 1.02);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(140,220,255,0.16)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-110 - i * 44, 6, 168 - i * 16, -1.02, 1.02);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(2,2,10,0.62)';
  }
  // Wrinkle folds where the jaw hinges.
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(throat.x - 26 - i * 30, 26, 66 + i * 34, -0.7, 1.15);
    ctx.stroke();
  }
  ctx.restore();

  // Pectoral fin fanning out of the dark at lower right.
  ctx.save();
  ctx.translate(-36, 168);
  ctx.rotate(0.62 + Math.sin(t * 1.6) * 0.05);
  ctx.fillStyle = hsla(hue, 66, 30, 0.5);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(150, 26, 196, 128);
  ctx.quadraticCurveTo(96, 168, 6, 104);
  ctx.quadraticCurveTo(-24, 44, 0, 0);
  ctx.fill();
  ctx.strokeStyle = hsla(hue, 85, 72, 0.4);
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(80 + i * 14, 44 + i * 12, 58 + i * 26, 104 + (i % 3) * 22);
    ctx.stroke();
  }
  ctx.restore();

  // Dorsal spines along the back, raked toward the tail off-screen.
  ctx.fillStyle = hsla(hue, 50, 12, 0.96);
  for (let i = 0; i < 7; i++) {
    const u = i / 6;
    const sx = lerp(-392, 46, u);
    const sy = -318 + Math.sin(u * Math.PI * 0.72) * 34 + u * 58;
    const sl = 62 - u * 26;
    ctx.beginPath();
    ctx.moveTo(sx - 24, sy + 26);
    ctx.quadraticCurveTo(sx + sl * 0.3, sy - sl * 0.62, sx + sl * 0.72, sy - sl);
    ctx.quadraticCurveTo(sx + 30, sy - sl * 0.3, sx + 34, sy + 26);
    ctx.closePath(); ctx.fill();
  }

  // Mouth void: the darkest shape on the cover, tongue in its floor.
  const mouthGrad = ctx.createRadialGradient(-492, 4, 24, -492, 4, 330);
  mouthGrad.addColorStop(0, '#ff7d9c');
  mouthGrad.addColorStop(0.62, '#e84a72');
  mouthGrad.addColorStop(1, '#b81f4d');
  ctx.fillStyle = mouthGrad;
  ctx.beginPath();
  ctx.moveTo(upTip.x, upTip.y);
  ctx.bezierCurveTo(-566, -72, -442, -30, throat.x, throat.y);
  ctx.bezierCurveTo(-452, 62, -562, 108, loTip.x, loTip.y);
  ctx.bezierCurveTo(-648, 42, -676, -62, upTip.x, upTip.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(148,44,72,0.3)';
  ctx.beginPath();
  ctx.ellipse(-498, 104 * gape, 128, 24, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,175,0.16)';
  ctx.beginPath();
  ctx.ellipse(-528, 84 * gape, 86, 15, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Needle teeth: two ivory rows following the jaw curves, longest
  // mid-gape, raked inward. Drawn over the void so they catch the light.
  const quad = (a, c, b, u) => ({
    x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x,
    y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y,
  });
  ctx.fillStyle = 'rgba(238,233,212,0.94)';
  const toothRow = (a, c, b, dirY, count, maxLen) => {
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const p0 = quad(a, c, b, u);
      const len2 = maxLen * (0.42 + Math.sin(Math.min(1, u * 1.12) * Math.PI) * 0.78)
        * (i % 2 ? 0.6 : 1);
      const bw = 8.5 - u * 2.6;
      ctx.beginPath();
      ctx.moveTo(p0.x - bw, p0.y);
      ctx.lineTo(p0.x + bw, p0.y);
      ctx.lineTo(p0.x + len2 * 0.16, p0.y + dirY * len2);
      ctx.closePath(); ctx.fill();
    }
  };
  toothRow(upTip, { x: -566, y: -72 }, throat, 1, 12, 84);
  toothRow(loTip, { x: -562, y: 108 }, throat, -1, 11, 74);

  // Jaw rim light so the gape edge separates from the water behind.
  ctx.strokeStyle = 'rgba(140,226,255,0.5)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(upTip.x, upTip.y);
  ctx.bezierCurveTo(-575, -292, -335, -338, -118, -308);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,150,200,0.34)';
  ctx.beginPath();
  ctx.moveTo(loTip.x, loTip.y);
  ctx.bezierCurveTo(-432, 292, -130, 320, 92, 302);
  ctx.stroke();

  // Photophore constellations: along the jaw, under the eye, down the flank.
  const dot = (px, py, r, dotHue, phase) => {
    const pulse = 0.8 + 0.34 * Math.sin(t * 2.6 + phase);
    const halo = ctx.createRadialGradient(px, py, 0, px, py, r * 3.4 * pulse);
    halo.addColorStop(0, hsla(dotHue, 100, 84, 0.95));
    halo.addColorStop(0.42, hsla(dotHue, 100, 66, 0.34));
    halo.addColorStop(1, hsla(dotHue, 100, 66, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(px, py, r * 3.4 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px, py, r * 0.52, 0, Math.PI * 2); ctx.fill();
  };
  for (let i = 0; i < 9; i++) {
    const p0 = quad(loTip, { x: -430, y: 268 }, { x: 30, y: 286 }, i / 8);
    dot(p0.x, p0.y - 16, 6.4, 332, i * 1.3);
  }
  for (let i = 0; i < 6; i++) dot(-392 + i * 52, -34 + Math.sin(i * 1.1) * 13, 5.2, 190, i * 1.7 + 2);
  for (let i = 0; i < 5; i++) dot(-96 + i * 38, -196 + i * 30, 4.6, 332, i * 2.1 + 4);

  // The eye. Amber, huge, pupil pinned on the lure: this is the "looks
  // back" the whole cover exists for, so it gets socket, brow and glints.
  const eyeX = -298, eyeY = -122, eyeR = 51;
  ctx.fillStyle = 'rgba(2,2,10,0.72)';
  ctx.beginPath(); ctx.ellipse(eyeX, eyeY, eyeR * 1.34, eyeR * 1.2, -0.12, 0, Math.PI * 2); ctx.fill();
  const sclera = ctx.createRadialGradient(eyeX - 18, eyeY - 20, 8, eyeX, eyeY, eyeR);
  sclera.addColorStop(0, '#fff3cf');
  sclera.addColorStop(0.62, '#d99e42');
  sclera.addColorStop(1, '#9a621e');
  ctx.fillStyle = sclera;
  ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2); ctx.fill();
  const pupilX = eyeX - 21 + Math.sin(t * 0.9) * 2.4;
  const pupilY = eyeY + 13;
  ctx.fillStyle = hsla(32, 94, 38);
  ctx.beginPath(); ctx.arc(pupilX, pupilY, 31, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#07090f';
  ctx.beginPath(); ctx.arc(pupilX, pupilY, 19.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.beginPath(); ctx.arc(pupilX - 11, pupilY - 14, 8.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(190,240,255,0.75)';
  ctx.beginPath(); ctx.arc(pupilX + 13, pupilY + 15, 4.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hsla(hue, 50, 22, 0.9); // brow ridge
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(eyeX, eyeY - 12, eyeR * 1.24, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,230,255,0.55)'; // brow rim
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(eyeX, eyeY - 14, eyeR * 1.38, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.fillStyle = 'rgba(2,2,10,0.8)'; // nostril
  ctx.beginPath(); ctx.ellipse(-556, -176, 10, 6, 0.5, 0, Math.PI * 2); ctx.fill();

  // Its own esca, arched over the gape: stalk, lamp, filaments. Cyan, so
  // the cover has two lights — yours (amber, small) and its (cyan, above).
  const bulb = { x: -652 + sway, y: -252 + Math.cos(t * 1.3) * 7 };
  ctx.strokeStyle = hsla(hue, 52, 22);
  ctx.lineCap = 'round';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(-366, -292);
  ctx.quadraticCurveTo(-548, -382, -622, -318);
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-622, -318);
  ctx.quadraticCurveTo(-656, -292, bulb.x, bulb.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,230,255,0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-366, -300);
  ctx.quadraticCurveTo(-548, -390, -622, -326);
  ctx.stroke();
  const lamp = ctx.createRadialGradient(bulb.x, bulb.y, 0, bulb.x, bulb.y, 132);
  lamp.addColorStop(0, 'rgba(240,255,255,0.98)');
  lamp.addColorStop(0.2, 'rgba(125,249,255,0.78)');
  lamp.addColorStop(1, 'rgba(125,249,255,0)');
  ctx.fillStyle = lamp;
  ctx.beginPath(); ctx.arc(bulb.x, bulb.y, 132, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4ffff';
  ctx.beginPath(); ctx.arc(bulb.x, bulb.y, 11.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(165,243,255,0.7)';
  ctx.lineWidth = 3;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(bulb.x + i * 7, bulb.y + 13);
    ctx.quadraticCurveTo(bulb.x + i * 15 + sway * 0.5, bulb.y + 52,
      bulb.x + i * 21, bulb.y + 84 + Math.abs(i) * 7);
    ctx.stroke();
  }
  ctx.restore();
  return { mouth: { x: x - 712 * s, y }, eye: { x: x - 298 * s, y: y - 122 * s } };
}

// The little boat on the surface, rod bent by line tension, lantern lit.
// scale shrinks it for the cover, where it must read as a speck.
export function drawBoat(ctx, x, y, t, bend = 0, lightLevel = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 1.4) * 3 * scale);
  ctx.scale(scale, scale);
  ctx.rotate(Math.sin(t * 1.1) * 0.02);
  // Hull
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath();
  ctx.moveTo(-86, 0); ctx.lineTo(92, 0); ctx.lineTo(66, 34);
  ctx.quadraticCurveTo(0, 48, -62, 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8543c';
  ctx.fillRect(-86, -7, 178, 9);
  ctx.fillStyle = '#5d2b20';
  ctx.fillRect(-58, 8, 116, 5);
  // Cabin + lantern
  ctx.fillStyle = '#f3e3c2';
  ctx.fillRect(-52, -42, 56, 36);
  ctx.fillStyle = '#31556e';
  ctx.fillRect(-44, -34, 18, 16); ctx.fillRect(-18, -34, 14, 16);
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath(); ctx.moveTo(-58, -42); ctx.lineTo(10, -42); ctx.lineTo(-24, -58); ctx.closePath(); ctx.fill();
  const lamp = ctx.createRadialGradient(38, -34, 0, 38, -34, 46 + lightLevel * 16);
  lamp.addColorStop(0, 'rgba(255,230,160,0.95)');
  lamp.addColorStop(1, 'rgba(255,210,110,0)');
  ctx.fillStyle = lamp;
  ctx.beginPath(); ctx.arc(38, -34, 46 + lightLevel * 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd977';
  ctx.beginPath(); ctx.arc(38, -34, 6, 0, Math.PI * 2); ctx.fill();
  // Angler silhouette with the rod
  ctx.strokeStyle = '#20313f';
  ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(16, -6); ctx.lineTo(20, -34); ctx.stroke(); // torso
  ctx.beginPath(); ctx.arc(22, -44, 8, 0, Math.PI * 2); ctx.fillStyle = '#20313f'; ctx.fill();
  ctx.fillRect(12, -54, 22, 5); // hat brim
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(20, -30); ctx.lineTo(44, -22); ctx.stroke(); // arm
  // Rod, bending under tension
  ctx.strokeStyle = '#3d2c1c';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(36, -18);
  ctx.quadraticCurveTo(96, -64 - bend * 6, 138, -52 + bend * 34);
  ctx.stroke();
  ctx.restore();
  // Rod tip in world space (where the line starts)
  return {
    x: x + 138 * scale,
    y: y + (-52 + bend * 34) * scale + Math.sin(t * 1.4) * 3 * scale,
  };
}

// The glowing lure at the end of the line, with its light halo.
export function drawLure(ctx, x, y, t, radius, hue = 46) {
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
  halo.addColorStop(0, hsla(hue, 100, 82, 0.5));
  halo.addColorStop(0.4, hsla(hue, 100, 70, 0.16));
  halo.addColorStop(1, hsla(hue, 100, 70, 0));
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y + Math.sin(t * 3.2) * 2.5);
  ctx.rotate(Math.sin(t * 2.6) * 0.35);
  ctx.fillStyle = hsla(hue, 95, 62);
  ctx.beginPath(); ctx.ellipse(0, 0, 13, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(-3, -2, 6, 2.4, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(9, 7, 6, Math.PI * 0.9, Math.PI * 2.15); ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ UI helpers ---
export function panel(ctx, x, y, w, h, fill = 'rgba(5,22,38,0.82)', stroke = 'rgba(140,220,255,0.4)') {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function text(ctx, str, x, y, size = 18, color = '#eaf6ff', align = 'left', weight = 600) {
  ctx.save();
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.shadowColor = 'rgba(0,10,24,0.75)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1.5;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function bar(ctx, x, y, w, h, ratio, fill, back = 'rgba(255,255,255,0.16)') {
  ctx.save();
  ctx.fillStyle = back;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  if (ratio > 0) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(h, w * clamp(ratio, 0, 1)), h, h / 2);
    ctx.fill();
  }
  ctx.restore();
}
