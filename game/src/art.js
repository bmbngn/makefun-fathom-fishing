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
  if (topDepth < 420) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = 120 + i * 175 + Math.sin(t * 0.24 + i * 1.7) * 26;
      const ray = ctx.createLinearGradient(x, 0, x + 130, H);
      const fade = clamp(1 - topDepth / 420, 0, 1) * 0.13;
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
// opts: {silhouette, alpha, mouthOpen, golden, shiny}. The body is a tapered
// bezier whose proportions come from the species shape; the tail wags, fins
// flutter, photophores glow along the flank in proportion to species.glow,
// and angler shapes carry their own lit lure on a stalk.
const SHAPE_PROPS = {
  dart:   { height: 0.30, tail: 0.34, nose: 0.10 },
  round:  { height: 0.54, tail: 0.30, nose: 0.22 },
  bulky:  { height: 0.50, tail: 0.28, nose: 0.30 },
  flat:   { height: 0.16, tail: 0.42, nose: 0.16 },
  eel:    { height: 0.20, tail: 0.10, nose: 0.12 },
  ribbon: { height: 0.34, tail: 0.16, nose: 0.14 },
  angler: { height: 0.56, tail: 0.26, nose: 0.34 },
};

export function drawFish(ctx, x, y, len, dir, hue, shape, glow, t, opts = {}) {
  const p = SHAPE_PROPS[shape] || SHAPE_PROPS.dart;
  const h = len * p.height;
  const wag = Math.sin(t * 6.5 + (opts.phase || 0)) * len * 0.07;
  const sil = opts.silhouette;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.globalAlpha = opts.alpha ?? 1;

  const bodyTop = sil ? 'rgba(6,14,30,0.96)'
    : opts.dark ? hsla(hue, 68, 24)
    : hsla(hue, opts.golden ? 92 : 60, opts.golden ? 58 : 44);
  const bodyBot = sil ? 'rgba(6,14,30,0.96)'
    : opts.dark ? hsla(hue, 75, 11)
    : hsla(hue, opts.golden ? 95 : 80, opts.golden ? 40 : 28);
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, bodyTop); grad.addColorStop(1, bodyBot);
  ctx.fillStyle = grad;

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
    // Tail fin first, behind the body.
    const tailX = -len / 2 + len * 0.06;
    const tailH = Math.min(h * 0.95, len * 0.36);
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.7, -tailH * 0.76 + wag, tailX - len * p.tail, -tailH + wag);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.45, wag * 0.6, tailX - len * p.tail, tailH + wag);
    ctx.quadraticCurveTo(tailX - len * p.tail * 0.7, tailH * 0.76 + wag, tailX, 0);
    ctx.fill();
    // Body: pointed nose, deep belly, narrow peduncle.
    ctx.beginPath();
    ctx.moveTo(len / 2, 0);
    ctx.quadraticCurveTo(len * 0.24, -h * 0.58, -len * 0.12, -h * 0.5);
    ctx.quadraticCurveTo(-len * 0.42, -h * 0.34, tailX, -h * 0.1);
    ctx.lineTo(tailX, h * 0.1);
    ctx.quadraticCurveTo(-len * 0.42, h * 0.4, -len * 0.1, h * 0.52);
    ctx.quadraticCurveTo(len * 0.26, h * 0.6, len / 2, 0);
    ctx.fill();
    // Dorsal fin + pectoral fin.
    ctx.beginPath();
    ctx.moveTo(len * 0.08, -h * 0.5);
    ctx.quadraticCurveTo(-len * 0.08, -h * 0.98, -len * 0.3, -h * 0.44);
    ctx.quadraticCurveTo(-len * 0.1, -h * 0.4, len * 0.08, -h * 0.5);
    ctx.fill();
    ctx.save();
    ctx.translate(len * 0.14, h * 0.16);
    ctx.rotate(0.65 + Math.sin(t * 7 + (opts.phase || 0)) * 0.28);
    ctx.beginPath();
    ctx.ellipse(0, len * 0.09, len * 0.045, len * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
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

  // Belly light + scale sheen (skipped for silhouettes).
  if (!sil) {
    ctx.fillStyle = `rgba(255,255,255,${0.2 * Math.min(1, 320 / len)})`;
    ctx.beginPath();
    ctx.ellipse(len * 0.08, h * 0.24, len * 0.3, h * 0.24, -0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hsla(hue, 80, 22, 0.35);
    ctx.lineWidth = Math.max(1, len * 0.008);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(len * (0.22 - i * 0.13), 0, h * 0.34, -1.1, 1.1);
      ctx.stroke();
    }
  }

  // Photophores: a dotted line of light along the flank.
  if (glow > 0.12) {
    const dots = Math.min(16, Math.max(3, Math.round(len / 26)));
    for (let i = 0; i < dots; i++) {
      const u = i / (dots - 1);
      const px = lerp(len * 0.34, -len * 0.4, u);
      const py = Math.sin(u * Math.PI) * h * 0.2 + h * 0.1;
      const r = Math.min(7, Math.max(1.6, len * 0.016)) * (0.8 + 0.35 * Math.sin(t * 3 + i * 1.4));
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 3.4);
      g.addColorStop(0, hsla(hue, 100, 88, 0.95 * glow));
      g.addColorStop(1, hsla(hue, 100, 70, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, r * 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Angler lure stalk with its own lamp.
  if (shape === 'angler') {
    ctx.strokeStyle = sil ? 'rgba(6,14,30,0.96)' : hsla(hue, 60, 30);
    ctx.lineWidth = Math.max(2, len * 0.014);
    ctx.beginPath();
    ctx.moveTo(len * 0.2, -h * 0.42);
    ctx.quadraticCurveTo(len * 0.42, -h * 0.95, len * 0.58, -h * 0.62 + Math.sin(t * 2.4) * 4);
    ctx.stroke();
    const lx = len * 0.58, ly = -h * 0.62 + Math.sin(t * 2.4) * 4;
    const lamp = ctx.createRadialGradient(lx, ly, 0, lx, ly, len * 0.16);
    lamp.addColorStop(0, 'rgba(255,244,190,0.98)');
    lamp.addColorStop(0.25, hsla(hue, 100, 78, 0.75));
    lamp.addColorStop(1, hsla(hue, 100, 70, 0));
    ctx.fillStyle = lamp;
    ctx.beginPath(); ctx.arc(lx, ly, len * 0.16, 0, Math.PI * 2); ctx.fill();
  }

  // Eye + mouth. A hooked fish gapes; a silhouette keeps only a glint.
  const eyeX = len * 0.33, eyeY = -h * 0.14;
  if (sil) {
    ctx.fillStyle = hsla(hue, 100, 85, 0.9);
    ctx.beginPath(); ctx.arc(eyeX, eyeY, Math.max(1.8, len * 0.014), 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(eyeX, eyeY, Math.min(10, Math.max(2.4, len * 0.026)), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10202e';
    ctx.beginPath(); ctx.arc(eyeX + len * 0.008, eyeY, Math.min(5.5, Math.max(1.3, len * 0.014)), 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = sil ? 'rgba(255,255,255,0.25)' : 'rgba(10,24,36,0.65)';
  ctx.lineWidth = Math.max(1.4, len * 0.01);
  ctx.beginPath();
  if (opts.mouthOpen) {
    ctx.ellipse(len * 0.46, h * 0.06, len * 0.045, h * 0.16, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(len * 0.4, h * 0.02, len * 0.07, 0.25, 1.5);
  }
  ctx.stroke();
  if (!sil && (shape === 'angler' || shape === 'bulky')) { // teeth
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 5; i++) {
      const tx = len * (0.5 - i * 0.035);
      ctx.beginPath();
      ctx.moveTo(tx, h * 0.1); ctx.lineTo(tx - len * 0.012, h * 0.1);
      ctx.lineTo(tx - len * 0.006, h * 0.1 + len * 0.03);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

// The little boat on the surface, rod bent by line tension, lantern lit.
export function drawBoat(ctx, x, y, t, bend = 0, lightLevel = 0) {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 1.4) * 3);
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
  return { x: x + 138, y: y - 52 + bend * 34 + Math.sin(t * 1.4) * 3 };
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
