// PixelCore (github.com/xikhar/pixelcore) — live procedural pixel modelling for 时隙尖塔.
// All figures are built from the real vendored WebGL2 engine's primitives (createBiped / createQuadruped),
// not sprites or emoji. The engine is MIT licensed; see /vendor/pixelcore/LICENSE and UPSTREAM.md.
import {
  createRenderer, createBiped, createQuadruped, rampFrom, buildPalette, registerPalette,
  hexToLinear, Z, VIEWS, loopSway, loopBlink, loopBump,
} from '../vendor/pixelcore/engine/pixelcore.js';

const PALETTE = 'rlpc';
const OUT = 0x09080d;
const W = 240, H = 84;         // generated hero "model card" image
const BATTLE_W = 121, BATTLE_H = 158;
const ENEMY_W = 92, ENEMY_H = 92;
const BOSS_W = 109, BOSS_H = 104;

window.RL_PIXELCORE = window.RL_PIXELCORE || { name: 'PixelCore', repo: 'github.com/xikhar/pixelcore', status: 'loading', heroArt: {}, relicArt: {} };

// ---- material ramps: dark → light. Every colour below exists in the engine palette snapshot.
const SKIN_WARM = rampFrom([0x2c1810, 0x693a28, 0x9e5d3b, 0xd09263, 0xf0c79d], 5);
const SKIN_TAN = rampFrom([0x23140f, 0x543222, 0x805232, 0xb07b4d, 0xdcb285], 5);
const SKIN_PALE = rampFrom([0x241d25, 0x4e424e, 0x7c6e78, 0xac9da0, 0xd8cbc1], 5);
const GOLD = rampFrom([0x2b1706, 0x6d4b16, 0xad7d2c, 0xdfad52, 0xffe7a0], 5);
const IRON = rampFrom([0x101318, 0x272d38, 0x464e5d, 0x6c7787, 0x9da9b4], 5);
const CRIMSON = rampFrom([0x1e080c, 0x4e0f18, 0x851c25, 0xb9363a, 0xeb7f5c], 5);
const ROYAL = rampFrom([0x0d1027, 0x1b254b, 0x32457a, 0x5874a1, 0x9cb9d9], 5);
const JADE = rampFrom([0x061917, 0x0d3834, 0x1a6155, 0x358d78, 0x6bc6a1], 5);
const AQUA = rampFrom([0x07131f, 0x0c2c44, 0x165272, 0x2f8aa8, 0x7fc9db], 5);
const VIOLET = rampFrom([0x170b24, 0x2f1c43, 0x4b3165, 0x74518c, 0xa886bd], 5);
const AMBER = rampFrom([0x2a1707, 0x5c2c0d, 0x8c4e1a, 0xc37a2b, 0xefb158], 5);
const LEAF = rampFrom([0x0c1b0e, 0x19361d, 0x2f5a2b, 0x548540, 0x8ab56a], 5);
const SOOT = rampFrom([0x08090d, 0x141720, 0x252834, 0x3d4250], 4);
const PAPER = rampFrom([0x201c16, 0x473e30, 0x7f6f57, 0xb8a587, 0xe2d2b0], 5);
const FIRE = rampFrom([0x250504, 0x651109, 0xaa230e, 0xe95715, 0xffc94f], 5);
const BONE = rampFrom([0x1a1714, 0x40372c, 0x746650, 0xa99b76, 0xdcd0a8], 5);
const STONE = rampFrom([0x10131a, 0x232a36, 0x3b4552, 0x596876, 0x8296a1], 5);
const TURQUOISE = rampFrom([0x062023, 0x0c4142, 0x156c63, 0x30a08c, 0x79d5bd], 5);
const RUST = rampFrom([0x1f100a, 0x472218, 0x733b24, 0x9d5b37, 0xc98c58], 5);
const ROSE = rampFrom([0x2c101a, 0x642237, 0x9b4057, 0xcb6b7c, 0xf0a6a2], 5);
const ICE = rampFrom([0x101b2a, 0x264157, 0x447086, 0x70a7b7, 0xb5e0e0], 5);
const ALL_RAMPS = [SKIN_WARM, SKIN_TAN, SKIN_PALE, GOLD, IRON, CRIMSON, ROYAL, JADE, AQUA, VIOLET, AMBER, LEAF, SOOT, PAPER, FIRE, BONE, STONE, TURQUOISE, RUST, ROSE, ICE];
try { registerPalette(PALETTE, buildPalette({ ramps: ALL_RAMPS })); }
catch (e) { console.warn('[PixelCore] palette registration failed', e); }

// ---- mood environments. Values are linear RGB for the engine's light env.
const MOODS = {
  ember: { skyTop: [0.024, 0.011, 0.014], skyBot: [0.115, 0.047, 0.036], ambNear: [0.28, 0.2, 0.17], ambFar: [0.39, 0.29, 0.23], fogNear: [0.09, 0.045, 0.032], fogFar: [0.19, 0.09, 0.06] },
  gold: { skyTop: [0.028, 0.022, 0.012], skyBot: [0.115, 0.082, 0.042], ambNear: [0.3, 0.25, 0.18], ambFar: [0.42, 0.34, 0.23], fogNear: [0.085, 0.066, 0.04], fogFar: [0.17, 0.125, 0.075] },
  tide: { skyTop: [0.009, 0.019, 0.03], skyBot: [0.027, 0.1, 0.135], ambNear: [0.15, 0.24, 0.28], ambFar: [0.24, 0.35, 0.38], fogNear: [0.035, .075, .095], fogFar: [0.06, .13, .16] },
  verdant: { skyTop: [0.009, 0.02, 0.015], skyBot: [0.032, 0.085, 0.06], ambNear: [0.15, 0.23, 0.18], ambFar: [0.22, 0.32, 0.24], fogNear: [0.04, .07, .05], fogFar: [0.06, .11, .075] },
  violet: { skyTop: [0.015, 0.009, 0.028], skyBot: [0.078, 0.034, 0.12], ambNear: [0.19, 0.16, 0.27], ambFar: [0.29, 0.25, 0.39], fogNear: [0.055, .04, .08], fogFar: [0.09, .075, .14] },
  star: { skyTop: [0.007, 0.012, 0.03], skyBot: [0.023, 0.045, 0.115], ambNear: [0.14, 0.21, 0.3], ambFar: [0.22, 0.32, .43], fogNear: [0.03, .045, .085], fogFar: [0.055, .08, .15] },
  ash: { skyTop: [0.017, 0.015, 0.018], skyBot: [0.052, 0.046, 0.042], ambNear: [0.22, 0.2, 0.19], ambFar: [0.3, 0.28, 0.26], fogNear: [0.05, .045, .04], fogFar: [0.085, .08, .07] },
};
function envFor(mood) {
  const m = MOODS[mood] || MOODS.ember;
  return { palette: PALETTE, sky: { top: m.skyTop, bottom: m.skyBot }, ambient: { near: m.ambNear, far: m.ambFar },
    sun: { dir: [0.48, 0.88], intensity: 0.86 }, fog: { near: m.fogNear, far: m.fogFar, start: 0.55 } };
}

// ---- figure-part helpers. Rest space: u forward, v up; J supplies the posed joints.
function tri(fig, part, a, b, c) { fig.poly([a[0], b[0], c[0]], [a[1], b[1], c[1]], 3, part); }
function poly(fig, part, pts) { fig.poly(pts.map(p => p[0]), pts.map(p => p[1]), pts.length, part); }
function spike(fig, part, u, v, w, h) { tri(fig, part, [u - w, v], [u + w, v], [u, v + h]); }

function drawCrownAt(fig, J, part, k) {
  if (!part) return; k = k || 1;
  const u = J.headU, v = J.headV, r = J.headR, top = v + r * 0.9;
  fig.capsule(u - r * 0.76, top - r * 0.04, u + r * 0.56, top - r * 0.04, r * 0.18, r * 0.16, part);
  for (const dx of [-0.55, -0.13, 0.3]) spike(fig, part, u + r * dx, top, r * 0.15 * k, r * (dx > -0.1 ? 0.68 : 0.52) * k);
}
function drawPlumeAt(fig, J, part, k, from) {
  if (!part) return; k = k || 1;
  const u = J.headU, v = J.headV, r = J.headR;
  fig.capsule(u - r * 0.72, v + r * 0.65, u + r * 0.5, v + r * 0.87, r * 0.24, r * 0.2, part);
  fig.capsule(u - r * 0.5, v + r * 0.9, u - r * 1.45 * k, v + r * (1.32 + (from || 0)), r * 0.29, r * 0.16, part);
  fig.capsule(u - r * 1.05 * k, v + r * 1.37, u - r * 1.62 * k, v + r * 0.98, r * 0.2, r * 0.1, part);
}
function drawHornsAt(fig, J, part, k, up) {
  if (!part) return; k = k || 1; up = up || 1;
  const u = J.headU, v = J.headV, r = J.headR, top = v + r * 0.68;
  fig.capsule(u - r * 0.46, top, u - r * 0.78 * k, top + r * 0.8 * up * k, r * 0.22, r * 0.07, part);
  fig.capsule(u + r * 0.4, top, u + r * 0.76 * k, top + r * 0.92 * up * k, r * 0.22, r * 0.07, part);
  if (k > 1.05) fig.line(u - r * 0.7, top + r * 0.4, u - r * 1.04, top + r * 0.49, 2, part);
}
function drawButterflyEars(fig, J, part) {
  if (!part) return; const u = J.headU, v = J.headV, r = J.headR, top = v + r * 0.65;
  tri(fig, part, [u - r * 0.52, top], [u - r * 0.35, top + r * 1.25], [u - r * 0.05, top + r * 0.05]);
  tri(fig, part, [u + r * 0.2, top], [u + r * 0.42, top + r * 1.12], [u + r * 0.6, top - r * 0.02]);
  fig.capsule(u - r * 0.55, top + r * 0.05, u + r * 0.55, top + r * 0.05, r * 0.15, r * 0.15, part);
}
function drawCapeAt(fig, J, part, Hh) {
  if (!part) return;
  const sv = Math.max(J.shV[0], J.shV[1]) - Hh * 0.02;
  const bottom = Math.max(Hh * 0.16, J.hipV * 0.58);
  poly(fig, part, [[-Hh * 0.12, sv], [Hh * 0.09, sv], [Hh * 0.11, bottom], [-Hh * 0.31, bottom * 0.89]]);
}
function drawWingsAt(fig, J, part, Hh) {
  if (!part) return;
  const sh = Hh * 0.71;
  poly(fig, part, [[-Hh * 0.04, sh], [-Hh * 0.24, sh + Hh * 0.14], [-Hh * 0.46, sh + Hh * 0.29], [-Hh * 0.37, sh + Hh * 0.04], [-Hh * 0.12, sh - Hh * 0.03]]);
  poly(fig, part, [[-Hh * 0.02, sh + Hh * 0.05], [-Hh * 0.22, sh + Hh * 0.22], [-Hh * 0.3, sh + Hh * 0.33], [-Hh * 0.19, sh + Hh * 0.16], [-Hh * 0.04, sh + Hh * 0.01]]);
  fig.capsule(-Hh * 0.06, sh + Hh * 0.04, -Hh * 0.4, sh + Hh * 0.24, Hh * 0.022, Hh * 0.011, part);
}
function drawLeafCrown(fig, J, part) {
  if (!part) return; const u = J.headU, v = J.headV, r = J.headR, top = v + r * 0.85;
  fig.capsule(u - r * 0.56, top, u + r * 0.5, top - r * 0.03, r * 0.22, r * 0.14, part);
  for (const [dx, up] of [[-0.42, 0.8], [0.02, 1.0], [0.36, 0.75]]) {
    const ux = u + r * dx, vy = top + r * up;
    tri(fig, part, [ux - r * 0.22, top], [ux, vy], [ux + r * 0.23, top]);
  }
}
function drawHaloAt(fig, J, part) {
  if (!part) return; const u = J.headU, v = J.headV, r = J.headR;
  // a broken clock ring above the head: four lit ticks around a dark centre
  fig.capsule(u - r * 0.72, v + r * 1.37, u + r * 0.7, v + r * 1.37, r * 0.075, r * 0.075, part);
  fig.capsule(u - r * 0.85, v + r * 0.87, u - r * 0.85, v + r * 1.3, r * 0.075, r * 0.075, part);
  fig.capsule(u + r * 0.83, v + r * 0.87, u + r * 0.83, v + r * 1.3, r * 0.075, r * 0.075, part);
  fig.capsule(u + r * 0.06, v + r * 1.1, u + r * 0.13, v + r * 1.58, r * 0.055, r * 0.04, part);
}
function drawWeaponAt(fig, J, part, Hh, kind) {
  if (!part || !kind || kind === 'none') return;
  const u = J.handU[0], v = J.handV[0];
  switch (kind) {
    case 'sword': case 'dagger': {
      const len = Hh * (kind === 'dagger' ? 0.22 : 0.4), w = Hh * 0.022;
      fig.capsule(u - Hh * 0.015, v - Hh * 0.04, u + Hh * 0.07, v + len, w, w * 0.55, part);
      fig.capsule(u - Hh * 0.045, v + Hh * 0.015, u + Hh * 0.085, v + Hh * 0.005, Hh * 0.02, Hh * 0.018, part);
      break;
    }
    case 'spear': case 'trident': {
      const len = Hh * 0.7;
      fig.capsule(u - Hh * 0.05, v - Hh * 0.16, u + Hh * 0.08, v + len, Hh * 0.012, Hh * 0.01, part);
      if (kind === 'trident') {
        for (const dx of [-0.06, 0, 0.06]) fig.line(u + Hh * 0.08 + Hh * dx, v + len, u + Hh * (0.08 + dx * 1.1), v + len + Hh * 0.11, 2, part);
      } else tri(fig, part, [u + Hh * 0.035, v + len], [u + Hh * 0.13, v + len], [u + Hh * 0.08, v + len + Hh * 0.14]);
      break;
    }
    case 'staff': case 'crook': case 'scepter': {
      const len = Hh * 0.6;
      fig.capsule(u - Hh * 0.020, v - Hh * 0.15, u + Hh * 0.07, v + len, Hh * 0.013, Hh * 0.011, part);
      if (kind === 'crook') fig.capsule(u + Hh * 0.07, v + len, u - Hh * 0.015, v + len + Hh * 0.1, Hh * 0.014, Hh * 0.011, part);
      else if (kind === 'scepter') spike(fig, part, u + Hh * 0.07, v + len, Hh * 0.04, Hh * 0.09);
      else fig.ellipse(u + Hh * 0.07, v + len, Hh * 0.035, Hh * 0.04, part);
      break;
    }
    case 'fan': {
      for (const [dx, dv] of [[-0.12, 0.1], [-0.065, 0.16], [0, 0.19], [0.065, 0.16], [0.13, 0.1]]) fig.capsule(u, v, u + Hh * dx, v + Hh * dv, Hh * 0.011, Hh * 0.018, part);
      break;
    }
    case 'hammer': case 'wrench': {
      const len = Hh * (kind === 'hammer' ? 0.33 : 0.36);
      if (kind === 'wrench') fig.capsule(u, v - Hh * 0.05, u + Hh * 0.08, v + len, Hh * 0.018, Hh * 0.018, part);
      else fig.capsule(u, v - Hh * 0.05, u + Hh * 0.09, v + len, Hh * 0.017, Hh * 0.016, part);
      if (kind === 'hammer') fig.ellipse(u + Hh * 0.092, v + len, Hh * 0.1, Hh * 0.05, part);
      else fig.ellipse(u + Hh * 0.08, v + len + Hh * 0.01, Hh * 0.054, Hh * 0.04, part);
      break;
    }
    case 'glaive': case 'halberd': {
      const len = Hh * 0.68;
      fig.capsule(u - Hh * 0.02, v - Hh * 0.16, u + Hh * 0.075, v + len, Hh * 0.014, Hh * 0.011, part);
      tri(fig, part, [u + Hh * 0.06, v + len - Hh * 0.05], [u + Hh * 0.2, v + len + Hh * 0.03], [u + Hh * 0.075, v + len + Hh * 0.12]);
      break;
    }
    case 'club': case 'ember': {
      const len = Hh * 0.3;
      fig.capsule(u - Hh * 0.01, v - Hh * 0.04, u + Hh * 0.07, v + len, Hh * 0.026, Hh * 0.052, part);
      break;
    }
    case 'scroll': {
      fig.capsule(u - Hh * 0.03, v, u + Hh * 0.11, v - Hh * 0.02, Hh * 0.028, Hh * 0.028, part);
      break;
    }
    default: break;
  }
}

// A signature prop on the back layer for a few heroes.
function drawBackProp(fig, J, layer, P, look, Hh) {
  if (layer === 'back' && look.cape) drawCapeAt(fig, J, P.pxCape, Hh);
  if (layer === 'back' && look.wings) drawWingsAt(fig, J, P.pxWing, Hh);
}

function drawHeadGear(fig, J, layer, P, look, Hh) {
  if (layer !== 'head') return;
  const u = J.headU, v = J.headV, r = J.headR, top = v + r * 0.9;
  switch (look.gear) {
    case 'crown': drawCrownAt(fig, J, P.pxCrest, 1); break;
    case 'plume': drawPlumeAt(fig, J, P.pxCrest, 1); break;
    case 'scholar': fig.capsule(u - r * 0.42, top - 1, u + r * 0.22, top - 1, r * 0.28, r * 0.2, P.pxCrest); fig.capsule(u - r * 0.66, top + r * 0.02, u + r * 0.48, top + r * 0.02, r * 0.12, r * 0.11, P.pxCrest); break;
    case 'jackal':
      drawButterflyEars(fig, J, P.pxDark);
      fig.capsule(u - r * 0.62, top - r * 0.09, u + r * 0.48, top - r * 0.09, r * 0.17, r * 0.15, P.pxCrest);
      fig.capsule(u - r * 0.1, top + r * 0.06, u + r * 0.1, top - r * 0.35, r * 0.06, r * 0.035, P.pxCrest);
      break;
    case 'nemes':
      fig.ellipse(u - r * 0.08, v + r * 0.42, r * 1.06, r * 0.58, P.pxCrest);
      fig.capsule(u - r * 0.95, v + r * 0.38, u - r * 1.02, v - r * 0.65, r * 0.19, r * 0.12, P.pxCrest);
      fig.capsule(u - r * 0.78, v + r * 0.48, u + r * 0.38, v + r * 0.66, r * 0.055, r * 0.05, P.pxSecond);
      fig.capsule(u - r * 0.86, v + r * 0.2, u - r * 0.67, v - r * 0.55, r * 0.055, r * 0.045, P.pxSecond);
      break;
    case 'ibis':
      fig.capsule(u - r * 0.53, top - r * 0.16, u + r * 0.25, top - r * 0.22, r * 0.22, r * 0.18, P.pxCrest);
      tri(fig, P.pxCrest, [u + r * 0.4, v + r * 0.12], [u + r * 1.45, v - r * 0.14], [u + r * 0.42, v - r * 0.26]);
      fig.ellipse(u - r * 0.48, v + r * 1.3, r * 0.45, r * 0.47, P.pxCrest);
      fig.ellipse(u - r * 0.38, v + r * 1.3, r * 0.32, r * 0.35, P.pxDark);
      break;
    case 'wave':
      for (const [dx, h] of [[-0.68, 0.54], [-0.28, 0.8], [0.14, 0.96], [0.56, 0.62]]) spike(fig, P.pxCrest, u + r * dx, top - r * 0.13, r * 0.22, r * h);
      fig.capsule(u - r * 0.74, top - r * 0.13, u + r * 0.6, top - r * 0.13, r * 0.14, r * 0.13, P.pxCrest);
      break;
    case 'stonecrown':
      fig.capsule(u - r * 0.7, top - r * 0.06, u + r * 0.57, top - r * 0.06, r * 0.27, r * 0.24, P.pxCrest);
      spike(fig, P.pxCrest, u - r * 0.4, top + r * 0.15, r * 0.22, r * 0.45); spike(fig, P.pxCrest, u + r * 0.24, top + r * 0.15, r * 0.22, r * 0.38);
      break;
    case 'shell':
      for (const [dx, h] of [[-0.7, 0.48], [-0.32, 0.7], [0.05, 0.86], [0.42, 0.68], [0.76, 0.4]]) spike(fig, P.pxCrest, u + r * dx, top - r * 0.2, r * 0.25, r * h);
      fig.capsule(u - r * 0.6, top - r * 0.1, u + r * 0.56, top - r * 0.1, r * 0.16, r * 0.16, P.pxCrest);
      break;
    case 'tophat':
      fig.capsule(u, top + r * 0.16, u + r * 0.1, top + r * 1.16, r * 0.42, r * 0.34, P.pxDark);
      fig.capsule(u - r * 0.77, top + r * 0.16, u + r * 0.57, top + r * 0.16, r * 0.14, r * 0.13, P.pxDark);
      fig.capsule(u - r * 0.36, top + r * 0.31, u + r * 0.43, top + r * 0.31, r * 0.085, r * 0.075, P.pxCrest);
      break;
    case 'goggles':
      fig.capsule(u - r * 0.68, top - r * 0.02, u + r * 0.56, top - r * 0.08, r * 0.24, r * 0.2, P.pxDark);
      fig.capsule(u - r * 0.66, v + r * 0.32, u + r * 0.55, v + r * 0.28, r * 0.14, r * 0.13, P.pxCrest);
      fig.ellipse(u - r * 0.12, v + r * 0.3, r * 0.26, r * 0.23, P.pxCrest); fig.ellipse(u + r * 0.51, v + r * 0.27, r * 0.23, r * 0.22, P.pxCrest);
      fig.ellipse(u - r * 0.12, v + r * 0.3, r * 0.11, r * 0.11, P.pxDark); fig.ellipse(u + r * 0.51, v + r * 0.27, r * 0.1, r * 0.1, P.pxDark);
      break;
    case 'gearhat':
      fig.capsule(u - r * 0.58, top - r * 0.05, u + r * 0.56, top - r * 0.05, r * 0.2, r * 0.2, P.pxCrest);
      fig.ellipse(u, top + r * 0.15, r * 0.62, r * 0.5, P.pxCrest);
      for (const dx of [-0.95, -0.4, 0.5, 0.92]) spike(fig, P.pxCrest, u + r * dx, top + r * 0.25, r * 0.18, r * 0.34);
      fig.ellipse(u, top + r * 0.15, r * 0.27, r * 0.27, P.pxDark);
      break;
    case 'timehalo': drawHaloAt(fig, J, P.pxCrest); break;
    case 'veil':
      fig.capsule(u - r * 0.55, top - r * 0.13, u - r * 0.72, v - r * 0.86, r * 0.24, r * 0.16, P.pxDark);
      fig.capsule(u - r * 0.75, top - r * 0.1, u + r * 0.5, top - r * 0.15, r * 0.12, r * 0.1, P.pxCrest);
      for (const dx of [-0.4, 0.02, 0.38]) spike(fig, P.pxCrest, u + r * dx, top, r * 0.09, r * 0.28);
      break;
    case 'ribbon':
      fig.capsule(u - r * 0.68, top - r * 0.1, u + r * 0.5, top - r * 0.18, r * 0.16, r * 0.15, P.pxCrest);
      fig.capsule(u - r * 0.6, top - r * 0.08, u - r * 1.25, v + r * 0.05, r * 0.1, r * 0.05, P.pxCrest);
      fig.capsule(u - r * 0.63, top - r * 0.13, u - r * 1.13, v - r * 0.35, r * 0.09, r * 0.04, P.pxCrest);
      break;
    case 'horns': drawHornsAt(fig, J, P.pxCrest, look.hornK || 1, look.hornUp || 1); break;
    case 'antlers':
      for (const side of [-1, 1]) {
        fig.capsule(u + r * 0.25 * side, top + r * 0.1, u + r * 0.7 * side, top + r * 1.15, r * 0.14, r * 0.08, P.pxCrest);
        fig.line(u + r * 0.47 * side, top + r * 0.52, u + r * 0.93 * side, top + r * 0.64, 2, P.pxCrest);
        fig.line(u + r * 0.56 * side, top + r * 0.88, u + r * 0.28 * side, top + r * 1.05, 2, P.pxCrest);
      }
      break;
    case 'hood':
      spike(fig, P.pxDarker || P.pxDark, u - r * 0.05, top + r * 0.25, r * 0.55, r * 0.63);
      break;
    case 'leaf': drawLeafCrown(fig, J, P.pxCrest); break;
    case 'star':
      for (const [dx, h] of [[-0.64, 0.36], [-0.28, 0.64], [0.08, 0.88], [0.43, 0.62], [0.7, 0.32]]) spike(fig, P.pxCrest, u + r * dx, top, r * 0.17, r * h);
      break;
    case 'ember':
      spike(fig, P.pxCrest, u - r * 0.35, top, r * 0.25, r * 0.55); spike(fig, P.pxCrest, u + r * 0.1, top, r * 0.22, r * 0.77); spike(fig, P.pxCrest, u + r * 0.5, top, r * 0.2, r * 0.4);
      break;
    case 'flamecrown':
      fig.capsule(u - r * 0.67, top - r * 0.05, u + r * 0.55, top - r * 0.05, r * 0.18, r * 0.16, P.pxCrest);
      for (const [dx, h] of [[-0.5, 0.52], [-0.12, 0.85], [0.28, 0.67], [0.63, 0.42]]) spike(fig, P.pxCrest, u + r * dx, top, r * 0.15, r * h);
      break;
    case 'winged': case 'maw': case 'pages': default:
      if (look.hairLen) fig.capsule(u - r * 0.6, v + r * 0.15, u - r * 0.7, v - r * 1.0, r * 0.2, r * 0.11, P.pxDark);
      break;
  }
}

// The 15 playable 登塔者: each has one distinct PixelCore silhouette (hair/headgear, build, weapon, cloth colour).
const HERO_LOOKS = {
  zhudi: { name: '朱棣', mood: 'ember', skin: SKIN_TAN, top: CRIMSON, legs: CRIMSON, hair: SOOT, hairLen: 0.03, accent: GOLD, secondary: AQUA, build: 1.08, head: 0.29, hem: 0.45, belt: true, hairLen: 0.04, gear: 'crown', weapon: 'sword', cape: true, weaponRamp: GOLD },
  machao: { name: '马超', mood: 'ember', skin: SKIN_TAN, top: IRON, legs: SOOT, hair: IRON, over: CRIMSON, accent: GOLD, secondary: CRIMSON, build: 1.13, head: 0.29, hem: 0.39, belt: true, face: true, gear: 'plume', weapon: 'spear', weaponRamp: IRON, cape: true, capeRamp: CRIMSON },
  wolong: { name: '卧龙', mood: 'tide', skin: SKIN_WARM, top: PAPER, legs: ROYAL, hair: SOOT, hairLen: 0.14, accent: TURQUOISE, secondary: ROYAL, build: 0.98, head: 0.3, hem: 0.08, gear: 'scholar', weapon: 'fan', weaponRamp: PAPER, face: true },
  anubis: { name: '阿努比斯', mood: 'gold', skin: BONE, top: GOLD, legs: SOOT, hair: SOOT, accent: TURQUOISE, secondary: GOLD, build: 1.1, head: 0.27, hem: 0.24, belt: true, gear: 'jackal', weapon: 'staff', weaponRamp: GOLD, face: true },
  ramesses: { name: '法老拉美西斯', mood: 'gold', skin: SKIN_TAN, top: PAPER, legs: ROYAL, hair: GOLD, over: ROYAL, overSpan: [0.59, 0.32], accent: GOLD, secondary: ROYAL, build: 1.05, head: 0.27, hem: 0.1, belt: true, gear: 'nemes', weapon: 'crook', weaponRamp: GOLD, cape: true, capeRamp: ROYAL, face: true },
  thoth: { name: '托特', mood: 'tide', skin: BONE, top: JADE, legs: ROYAL, hair: TURQUOISE, accent: GOLD, secondary: ROYAL, build: 0.97, head: 0.3, hem: 0.08, gear: 'ibis', weapon: 'scroll', weaponRamp: PAPER, face: true },
  lanxi: { name: '澜汐', mood: 'tide', skin: SKIN_PALE, top: AQUA, legs: ROYAL, hair: AQUA, hairLen: 0.18, accent: ICE, secondary: TURQUOISE, build: 0.98, head: 0.28, hem: 0.1, gear: 'wave', weapon: 'trident', weaponRamp: ICE, face: true },
  cangyan: { name: '沧岩', mood: 'tide', skin: SKIN_TAN, top: STONE, legs: SOOT, hair: STONE, accent: JADE, secondary: AQUA, build: 1.34, head: 0.27, hem: 0.4, belt: true, gear: 'stonecrown', weapon: 'hammer', weaponRamp: STONE, face: true },
  jiaoge: { name: '鲛歌', mood: 'violet', skin: SKIN_PALE, top: VIOLET, legs: AQUA, hair: AQUA, hairLen: 0.28, accent: ROSE, secondary: TURQUOISE, build: 0.95, head: 0.28, hem: 0.08, gear: 'shell', weapon: 'staff', weaponRamp: ROSE, face: true },
  stephenson: { name: '斯蒂芬森', mood: 'gold', skin: SKIN_WARM, top: AMBER, legs: SOOT, hair: SOOT, accent: IRON, secondary: GOLD, build: 1.16, head: 0.27, hem: 0.37, hairLen: 0.05, gear: 'tophat', weapon: 'hammer', weaponRamp: IRON, belt: true, face: true },
  watt: { name: '瓦特', mood: 'gold', skin: SKIN_WARM, top: TURQUOISE, legs: IRON, hair: PAPER, accent: GOLD, secondary: AMBER, build: 1.02, head: 0.29, hem: 0.37, hairLen: 0.09, gear: 'goggles', weapon: 'wrench', weaponRamp: IRON, belt: true, face: true },
  akmonte: { name: '阿克蒙德', mood: 'gold', skin: SKIN_TAN, top: JADE, legs: SOOT, hair: SOOT, accent: GOLD, secondary: AMBER, build: 1.18, head: 0.27, hem: 0.38, hairLen: 0.08, gear: 'gearhat', weapon: 'wrench', weaponRamp: IRON, belt: true, face: true },
  kelvren: { name: '刻旅人', mood: 'star', skin: SKIN_PALE, top: ROYAL, legs: SOOT, hair: PAPER, accent: TURQUOISE, secondary: GOLD, build: 0.99, head: 0.3, hem: 0.08, hairLen: 0.11, gear: 'timehalo', weapon: 'glaive', weaponRamp: TURQUOISE, cape: true, capeRamp: ROYAL, face: true },
  ainuoer: { name: '艾诺尔', mood: 'tide', skin: SKIN_PALE, top: ICE, legs: PAPER, hair: PAPER, hairLen: 0.2, accent: AQUA, secondary: ROYAL, build: 0.95, head: 0.27, hem: 0.06, gear: 'veil', weapon: 'scepter', weaponRamp: GOLD, face: true },
  linuo: { name: '莉诺', mood: 'ember', skin: SKIN_WARM, top: CRIMSON, legs: ROYAL, hair: SOOT, hairLen: 0.12, accent: ROSE, secondary: TURQUOISE, build: 1.01, head: 0.29, hem: 0.38, belt: true, gear: 'ribbon', weapon: 'dagger', weaponRamp: ROSE, cape: true, capeRamp: SOOT, face: true },
};

function makeBipedFromLook(look, height, isBoss) {
  const Hh = height;
  const parts = {
    pxWing: { ramp: look.secondary || look.accent, layer: 'back' },
    pxCape: { ramp: look.capeRamp || look.accent, layer: 'back' },
    pxCrest: { ramp: look.accent, layer: 'head' },
    pxDark: { ramp: look.hair || look.top, layer: 'head' },
    pxSecond: { ramp: look.secondary || look.accent, layer: 'head' },
    pxWeapon: { ramp: look.weaponRamp || look.accent, layer: 'front' },
  };
  const opts = { H: Hh, skin: look.skin, top: look.top, legs: look.legs, hair: look.hair, outline: OUT, build: look.build || 1, head: look.head || 0.29, hem: look.hem == null ? 0.36 : look.hem, belt: !!look.belt, hairLen: look.hairLen || 0, face: look.face !== false, z: Z.HERO, name: look.name || 'figure', parts,
    add(fig, J, layer) {
      const P = fig.part;
      if (layer === 'back') drawBackProp(fig, J, layer, P, look, Hh);
      drawHeadGear(fig, J, layer, P, look, Hh);
      if (layer === 'head' && isBoss && look.gear !== 'crown' && look.gear !== 'flamecrown') drawCrownAt(fig, J, P.pxCrest, 1.08);
      if (layer === 'front') drawWeaponAt(fig, J, P.pxWeapon, Hh, look.weapon);
    } };
  if (look.over) { opts.over = look.over; if (look.overSpan) opts.overSpan = look.overSpan; }
  if (look.weaponRamp) opts.weaponRamp = look.weaponRamp;
  const rig = createBiped(opts);
  if (look.hair == null) { /* bald silhouettes are fine */ }
  return rig;
}
// ---- enemy looks: all 35 named enemies from the workbook have a silhouette row.
// `arch:'quad'` rows are assembled with createQuadruped; every other row is a createBiped with tier-specific scale.
const ENEMY_LOOKS = {
  '回廊杂兵': { mood: 'ash', skin: SKIN_TAN, top: RUST, legs: SOOT, hair: SOOT, accent: IRON, secondary: AMBER, build: 1.05, head: 0.28, hem: 0.37, belt: true, gear: 'hood', weapon: 'club', weaponRamp: AMBER },
  '骨哨斥候': { mood: 'ash', skin: BONE, top: LEAF, legs: SOOT, hair: SOOT, accent: GOLD, secondary: ROSE, build: 0.95, head: 0.28, hem: 0.34, gear: 'horns', hornK: 0.7, weapon: 'spear', weaponRamp: BONE },
  '锈蚀傀儡': { mood: 'ash', skin: RUST, top: IRON, legs: RUST, hair: IRON, accent: AMBER, secondary: TURQUOISE, build: 1.38, head: 0.21, hem: 0.46, belt: true, gear: 'stonecrown', weapon: 'club', weaponRamp: RUST },
  '残响守卫': { mood: 'gold', skin: SKIN_PALE, top: ROYAL, legs: IRON, hair: IRON, accent: GOLD, secondary: CRIMSON, build: 1.26, head: 0.26, hem: 0.4, belt: true, gear: 'plume', weapon: 'halberd', weaponRamp: IRON, cape: true, capeRamp: ROYAL },
  '回廊守灵': { mood: 'violet', skin: SKIN_PALE, top: SOOT, legs: VIOLET, hair: VIOLET, hairLen: 0.24, accent: TURQUOISE, secondary: VIOLET, build: 1.12, head: 0.28, hem: 0.07, gear: 'horns', hornK: 1.12, weapon: 'staff', weaponRamp: TURQUOISE, cape: true, capeRamp: VIOLET },
  '林蛊虫': { arch: 'quad', mood: 'verdant', coat: LEAF, belly: JADE, dark: SOOT, L: 42, legs: 0.42, neck: 0.28, headSize: 0.2, snout: 0.6, tailLen: 0.34, tailW: 0.1, ears: 'up' },
  '藤缚游魂': { mood: 'verdant', skin: SKIN_PALE, top: JADE, legs: LEAF, hair: LEAF, hairLen: 0.2, accent: TURQUOISE, secondary: LEAF, build: 1.05, head: 0.28, hem: 0.06, gear: 'horns', hornK: 0.95, weapon: 'staff', weaponRamp: LEAF, cape: true, capeRamp: JADE },
  '守咒树苗': { mood: 'verdant', skin: AMBER, top: LEAF, legs: RUST, hair: LEAF, accent: JADE, secondary: AMBER, build: 0.88, head: 0.29, hem: 0.2, gear: 'leaf', weapon: 'staff', weaponRamp: RUST },
  '蛊母信使': { mood: 'verdant', skin: SKIN_PALE, top: VIOLET, legs: JADE, hair: VIOLET, hairLen: 0.3, accent: TURQUOISE, secondary: ROSE, build: 1.08, head: 0.29, hem: 0.1, gear: 'shell', weapon: 'staff', weaponRamp: ROSE, cape: true, capeRamp: VIOLET },
  '缠骨巫母': { mood: 'violet', skin: BONE, top: VIOLET, legs: SOOT, hair: PAPER, hairLen: 0.35, accent: ROSE, secondary: TURQUOISE, build: 1.08, head: 0.27, hem: 0.06, gear: 'antlers', weapon: 'staff', weaponRamp: ROSE, cape: true, capeRamp: VIOLET },
  '熔火爬虫': { arch: 'quad', mood: 'ember', coat: FIRE, belly: AMBER, dark: SOOT, L: 42, legs: 0.43, neck: 0.25, headSize: 0.2, snout: 0.8, tailLen: 0.32, tailW: 0.1, ears: 'none' },
  '锻炉残魂': { mood: 'ember', skin: BONE, top: AMBER, legs: RUST, hair: FIRE, hairLen: 0.1, accent: FIRE, secondary: GOLD, build: 1.14, head: 0.27, hem: 0.15, gear: 'ember', weapon: 'hammer', weaponRamp: IRON },
  '焦岩守卫': { mood: 'ember', skin: STONE, top: STONE, legs: RUST, hair: STONE, accent: FIRE, secondary: AMBER, build: 1.36, head: 0.23, hem: 0.45, belt: true, gear: 'stonecrown', weapon: 'hammer', weaponRamp: STONE },
  '焰脉看守': { mood: 'ember', skin: AMBER, top: CRIMSON, legs: SOOT, hair: FIRE, accent: GOLD, secondary: FIRE, build: 1.2, head: 0.27, hem: 0.35, gear: 'horns', hornK: 1.22, weapon: 'glaive', weaponRamp: GOLD, cape: true, capeRamp: FIRE },
  '熔心地皇': { mood: 'ember', skin: AMBER, top: FIRE, legs: SOOT, hair: GOLD, accent: GOLD, secondary: CRIMSON, build: 1.2, head: 0.28, hem: 0.33, gear: 'flamecrown', weapon: 'sword', weaponRamp: GOLD, cape: true, capeRamp: FIRE },
  '云翼哨兵': { mood: 'tide', skin: SKIN_PALE, top: PAPER, legs: AQUA, hair: IRON, accent: GOLD, secondary: TURQUOISE, build: 1.05, head: 0.27, hem: 0.36, gear: 'winged', weapon: 'spear', weaponRamp: GOLD, wings: true },
  '断台流民': { mood: 'ash', skin: SKIN_TAN, top: PAPER, legs: SOOT, hair: SOOT, hairLen: 0.12, accent: RUST, secondary: STONE, build: 0.9, head: 0.3, hem: 0.34, gear: 'hood', weapon: 'dagger', weaponRamp: IRON },
  '风蚀石像': { mood: 'ash', skin: STONE, top: STONE, legs: STONE, hair: STONE, accent: ICE, secondary: GOLD, build: 1.35, head: 0.24, hem: 0.45, gear: 'stonecrown', weapon: 'none' },
  '风暴传令官': { mood: 'tide', skin: SKIN_PALE, top: ROYAL, legs: IRON, hair: TURQUOISE, accent: GOLD, secondary: ICE, build: 1.12, head: 0.28, hem: 0.36, gear: 'winged', weapon: 'glaive', weaponRamp: ICE, wings: true, cape: true, capeRamp: ROYAL },
  '风穹僭王': { mood: 'tide', skin: SKIN_PALE, top: AQUA, legs: ROYAL, hair: GOLD, accent: GOLD, secondary: TURQUOISE, build: 1.17, head: 0.29, hem: 0.32, gear: 'winged', weapon: 'spear', weaponRamp: GOLD, wings: true, cape: true, capeRamp: ROYAL },
  '星骸游者': { mood: 'star', skin: SKIN_PALE, top: ROYAL, legs: VIOLET, hair: TURQUOISE, accent: TURQUOISE, secondary: VIOLET, build: 1.06, head: 0.29, hem: 0.32, gear: 'star', weapon: 'staff', weaponRamp: TURQUOISE },
  '碎星哨兵': { mood: 'star', skin: SKIN_TAN, top: IRON, legs: ROYAL, hair: IRON, accent: TURQUOISE, secondary: GOLD, build: 1.22, head: 0.26, hem: 0.4, belt: true, gear: 'star', weapon: 'halberd', weaponRamp: IRON },
  '航道残舰灵': { mood: 'star', skin: SKIN_PALE, top: IRON, legs: AQUA, hair: TURQUOISE, hairLen: 0.22, accent: GOLD, secondary: TURQUOISE, build: 1.12, head: 0.29, hem: 0.08, gear: 'hood', weapon: 'glaive', weaponRamp: IRON, cape: true, capeRamp: AQUA },
  '星轨守卫': { mood: 'star', skin: SKIN_TAN, top: ROYAL, legs: SOOT, hair: GOLD, accent: GOLD, secondary: TURQUOISE, build: 1.16, head: 0.27, hem: 0.38, gear: 'star', weapon: 'spear', weaponRamp: GOLD, cape: true, capeRamp: ROYAL },
  '坠星仲裁者': { mood: 'star', skin: SKIN_PALE, top: VIOLET, legs: SOOT, hair: GOLD, accent: GOLD, secondary: TURQUOISE, build: 1.2, head: 0.28, hem: 0.3, gear: 'star', weapon: 'glaive', weaponRamp: GOLD, cape: true, capeRamp: VIOLET },
  '尘骸流民': { mood: 'ash', skin: BONE, top: PAPER, legs: STONE, hair: STONE, hairLen: 0.15, accent: PAPER, secondary: AMBER, build: 0.95, head: 0.3, hem: 0.2, gear: 'hood', weapon: 'club', weaponRamp: RUST },
  '锈蚀拾荒者': { mood: 'ash', skin: SKIN_TAN, top: RUST, legs: SOOT, hair: SOOT, accent: AMBER, secondary: IRON, build: 1.08, head: 0.28, hem: 0.37, belt: true, gear: 'goggles', weapon: 'wrench', weaponRamp: IRON },
  '残烬幻影': { mood: 'ash', skin: SKIN_PALE, top: AMBER, legs: SOOT, hair: FIRE, accent: FIRE, secondary: AMBER, build: 1.02, head: 0.28, hem: 0.06, gear: 'ember', weapon: 'dagger', weaponRamp: FIRE },
  '执念拾荒者': { mood: 'ash', skin: SKIN_TAN, top: RUST, legs: IRON, hair: STONE, accent: AMBER, secondary: GOLD, build: 1.26, head: 0.28, hem: 0.37, belt: true, gear: 'hood', weapon: 'hammer', weaponRamp: IRON, cape: true, capeRamp: RUST },
  '灰末聚合体': { mood: 'ash', skin: STONE, top: SOOT, legs: STONE, hair: SOOT, accent: AMBER, secondary: STONE, build: 1.5, head: 0.22, hem: 0.5, gear: 'horns', hornK: 1.25, weapon: 'club', weaponRamp: STONE },
  '褪色残影': { mood: 'violet', skin: PAPER, top: ROYAL, legs: SOOT, hair: PAPER, hairLen: 0.25, accent: ICE, secondary: VIOLET, build: 1.0, head: 0.29, hem: 0.06, gear: 'veil', weapon: 'none' },
  '失音游魂': { mood: 'violet', skin: SKIN_PALE, top: TURQUOISE, legs: VIOLET, hair: VIOLET, hairLen: 0.28, accent: TURQUOISE, secondary: ICE, build: 1.03, head: 0.28, hem: 0.06, gear: 'hood', weapon: 'staff', weaponRamp: TURQUOISE, cape: true, capeRamp: VIOLET },
  '断页幻象': { mood: 'violet', skin: PAPER, top: PAPER, legs: ROYAL, hair: PAPER, hairLen: 0.2, accent: VIOLET, secondary: ROYAL, build: 0.96, head: 0.3, hem: 0.08, gear: 'pages', weapon: 'dagger', weaponRamp: VIOLET },
  '守扉残响': { mood: 'violet', skin: BONE, top: STONE, legs: SOOT, hair: GOLD, accent: GOLD, secondary: TURQUOISE, build: 1.28, head: 0.26, hem: 0.39, belt: true, gear: 'antlers', weapon: 'glaive', weaponRamp: GOLD, cape: true, capeRamp: STONE },
  '原初静默': { mood: 'violet', skin: SKIN_PALE, top: SOOT, legs: VIOLET, hair: TURQUOISE, accent: ICE, secondary: TURQUOISE, build: 1.22, head: 0.28, hem: 0.06, gear: 'timehalo', weapon: 'none', cape: true, capeRamp: VIOLET },
};
const FALLBACK_LOOKS = {
  normal: { mood: 'ash', skin: SKIN_PALE, top: STONE, legs: SOOT, hair: SOOT, accent: IRON, secondary: AMBER, build: 1.04, head: 0.28, hem: 0.36, belt: true, gear: 'hood', weapon: 'club', weaponRamp: RUST },
  elite: { mood: 'violet', skin: SKIN_PALE, top: ROYAL, legs: SOOT, hair: GOLD, accent: GOLD, secondary: TURQUOISE, build: 1.18, head: 0.27, hem: 0.36, belt: true, gear: 'horns', hornK: 1.1, weapon: 'glaive', weaponRamp: GOLD, cape: true, capeRamp: ROYAL },
  boss: { mood: 'violet', skin: SKIN_PALE, top: SOOT, legs: VIOLET, hair: TURQUOISE, accent: ICE, secondary: GOLD, build: 1.2, head: 0.28, hem: 0.07, gear: 'crown', weapon: 'staff', weaponRamp: GOLD, cape: true, capeRamp: VIOLET },
  minion: { mood: 'ash', skin: SKIN_PALE, top: STONE, legs: SOOT, hair: SOOT, accent: IRON, secondary: AMBER, build: 0.94, head: 0.3, hem: 0.35, gear: 'hood', weapon: 'club', weaponRamp: RUST },
};
function cleanEnemyName(name) { return String(name || '').replace(/·召唤$/, '').trim(); }
function enemyLookFor(name, tier) { return ENEMY_LOOKS[cleanEnemyName(name)] || FALLBACK_LOOKS[tier] || FALLBACK_LOOKS.normal; }
function makeEnemyRig(name, tier, floor) {
  const look = enemyLookFor(name, tier);
  if (look.arch === 'quad') {
    const rig = createQuadruped({ L: look.L, coat: look.coat, belly: look.belly, dark: look.dark, outline: OUT, legs: look.legs, neck: look.neck, headSize: look.headSize, snout: look.snout, tailLen: look.tailLen, tailW: look.tailW, ears: look.ears, name: cleanEnemyName(name), z: Z.ACTOR });
    return { arch: 'quad', rig, look, tier, name: cleanEnemyName(name) };
  }
  const hh = tier === 'boss' ? 77 : tier === 'elite' ? 72 : 66;
  const ll = Object.assign({}, look, { name: cleanEnemyName(name) });
  return { arch: 'biped', rig: makeBipedFromLook(ll, hh, tier === 'boss'), look: ll, tier, name: cleanEnemyName(name) };
}
// ---- stage rendering: every figure is drawn by the engine's batch under real lights.
function paintStage(r, view, look) {
  const w = view.w, h = view.h, floorY = view.floorY;
  const b = r.batch;
  b.style({ z: Z.SURFACE, occ: 255, outline: null, shade: 'flat' });
  b.rect(0, floorY, w, h - floorY, STONE[2]);
  b.rect(0, floorY, w, 1, STONE[4]);
  for (let y = floorY + 5, i = 0; y < h; y += 7, i++) b.rect((i * 17) % 23, y, w - ((i * 31) % 41), 1, STONE[1]);
  // a recessed arch/disc behind the figure, built from the same light-receiving batch.
  const back = view.portrait ? look.accent : null;
  if (back) {
    b.style({ z: 0.83, occ: 0, outline: null, shade: 'flat' });
    b.circle(view.x + 2, floorY - view.h * 0.55, view.h * 0.36, back[0]);
    b.circle(view.x + 2, floorY - view.h * 0.55, view.h * 0.29, back[1]);
    b.circle(view.x + 2, floorY - view.h * 0.55, view.h * 0.2, back[0]);
    b.style({ z: 0.84, occ: 0, outline: null, shade: 'flat' });
    b.rect(view.x - view.w * 0.35, 0, 2, floorY, look.secondary ? look.secondary[1] : STONE[1]);
    b.rect(view.x + view.w * 0.35, 0, 2, floorY, look.secondary ? look.secondary[1] : STONE[1]);
  }
  b.style({ z: Z.SURFACE, occ: 255, outline: null, shade: 'flat' });
}

function drawActorFrame(r, model, t, view, phase) {
  r.begin({ x: 0, y: 0 }, t);
  paintStage(r, view, model.look);
  const rig = model.rig, p = rig.pose;
  if (model.arch === 'quad') {
    p.mode = 'stand';
    p.breath = loopSway(t, 3.8, 2);
    p.ear = loopBump(t, 5.2, 1, 0.25, 0.12);
    p.tail = loopBump(t, 4.7, 1, 0.6, 0.3);
    p.head = 0.12 + loopSway(t, 4.1, 1) * 0.06;
    p.yaw = view.yaw;
    rig.build(); rig.draw(r, view.x, view.floorY);
  } else {
    p.yaw = view.yaw;
    p.legs = 'stand';
    p.bob = 0;
    p.breath = loopSway(t, 4.2, 2);
    p.blink = loopBlink(t, 5.1, 3, 2);
    p.look = loopBump(t, 6.3, 1, 0.35, 0.25);
    rig.build(); rig.draw(r, view.x, view.floorY);
  }
  const lr = model.look;
  const accent = lr.accent || lr.coat || lr.belly || STONE;
  const secondary = lr.secondary || lr.belly || lr.coat || null;
  r.addLight({ x: Math.round(view.x - view.w * 0.3), y: Math.round(view.floorY - view.h * 0.48), color: hexToLinear(accent[4] || accent[3]), intensity: 0.9, radius: Math.round(view.w * 0.92), kind: 'point' });
  if (secondary) r.addLight({ x: Math.round(view.x + view.w * 0.32), y: Math.round(view.floorY - view.h * 0.4), color: hexToLinear(secondary[3] || secondary[2]), intensity: 0.38, radius: Math.round(view.w * 0.7), kind: 'point' });
  r.end();
}

// ---- stock hero model-cards: each is rendered once by PixelCore from its real rig, then used as the select-screen art.
function makeHeroRig(heroId, height) {
  const look = HERO_LOOKS[heroId] || HERO_LOOKS.zhudi;
  return { arch: 'biped', rig: makeBipedFromLook(look, height, false), look, tier: 'hero', name: look.name };
}

async function generateHeroPortraits() {
  const pc = window.RL_PIXELCORE; if (pc.status === 'generating portraits') return;
  pc.status = 'generating portraits';
  let cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  let r;
  try { r = createRenderer(cv, { width: W, height: H, quality: 'low', nopasses: 'gi,shafts,bloom', autoResize: false }); }
  catch (e) { pc.status = 'no-webgl2'; pc.error = String(e && e.message || e); console.warn('[PixelCore] renderer unavailable', e); return; }
  try {
    r.captureSettle = false;
    r.setLayers([]); r.preloadPalette(PALETTE);
    const ids = Object.keys(HERO_LOOKS);
    for (const id of ids) {
      const look = HERO_LOOKS[id];
      const model = makeHeroRig(id, 69);
      r.setEnvironment(envFor(look.mood));
      drawActorFrame(r, model, 0.74, { w: W, h: H, x: W / 2, floorY: H - 5, yaw: VIEWS.threeQuarter, portrait: true }, 0);
      const url = r.captureDataURL('final', 1);
      pc.heroArt[id] = url;
    }
    generateRelicIcons();
    pc.status = 'ready';
    pc.portraits = ids.length;
    if (window.S && window.render && window.S.view === 'rl') { try { window.render(); } catch (e) {} }
    console.info('[PixelCore] ' + ids.length + ' hero model-cards baked with the WebGL2 engine.');
  } catch (e) {
    pc.status = 'portrait error'; pc.error = String(e && e.stack || e); console.warn('[PixelCore] hero portrait generation failed', e);
  } finally {
    try { r && r.dispose && r.dispose(); } catch (e) {}
    try { cv.width = 0; cv.height = 0; } catch (e) {}
  }
}

// ---- live battle stage: slots are placeholders in the ordinary roguelike HTML; the module moves one persistent canvas
// per actor into the matching slot after each render, so its WebGL2 context survives re-renders.
const live = new Map();
let raf = 0, liveSeq = 0;
let liveErrors = 0;
function disposeLive(a) { try { a && a.r && a.r.dispose && a.r.dispose(); } catch (e) {} try { a && a.canvas && a.canvas.remove(); } catch (e) {} }

function liveSlotSignature(slot) {
  return [slot.dataset.pixelSlot || '', slot.dataset.enemyName || '', slot.dataset.enemyTier || '', slot.dataset.enemyFloor || '', slot.dataset.enemyUid || ''].join('|');
}

function createLiveActor(slot) {
  const key = slot.dataset.pixelSlot || ('actor' + (++liveSeq));
  const isHero = key.startsWith('hero:');
  let model, view, cw, ch;
  if (isHero) {
    const id = key.slice(5);
    model = makeHeroRig(id, 108);
    cw = BATTLE_W; ch = BATTLE_H;
    view = { w: cw, h: ch, x: Math.round(cw * 0.5), floorY: ch - 13, yaw: VIEWS.threeQuarter };
  } else {
    const nm = slot.dataset.enemyName || '回廊杂兵';
    const tier = slot.dataset.enemyTier || 'normal';
    const floor = Number(slot.dataset.enemyFloor) || 0;
    model = makeEnemyRig(nm, tier, floor);
    if (tier === 'boss') { cw = BOSS_W; ch = BOSS_H; } else { cw = ENEMY_W; ch = ENEMY_H; }
    view = { w: cw, h: ch, x: Math.round(cw * 0.5), floorY: ch - 9, yaw: VIEWS.threeQuarterLeft };
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'rl-pixel-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('draggable', 'false');
  canvas.width = cw; canvas.height = ch;
  slot.appendChild(canvas); slot.classList.add('is-live');
  let r;
  try { r = createRenderer(canvas, { width: cw, height: ch, quality: 'low', nopasses: 'gi,shafts,bloom', autoResize: true }); }
  catch (e) { console.warn('[PixelCore] live actor renderer unavailable', e); return null; }
  try { r.setLayers([]); r.setEnvironment(envFor(model.look.mood)); r.preloadPalette(PALETTE); }
  catch (e) { console.warn('[PixelCore] live actor scene setup failed', e); try { r.dispose && r.dispose(); } catch (e2) {} return null; }
  const a = { key, sig: liveSlotSignature(slot), canvas, r, model, view, frames: 0, phase: (key.length * 0.37 + (key.charCodeAt(key.length - 1) || 0) * 0.07) % 6.28 };
  return a;
}

function syncLiveActors() {
  const slots = Array.from(document.querySelectorAll('.rl-pixel-slot[data-pixel-slot]'));
  const wanted = new Set();
  for (const slot of slots) {
    const key = slot.dataset.pixelSlot; if (!key) continue;
    wanted.add(key);
    const sig = liveSlotSignature(slot);
    let a = live.get(key);
    if (a && a.sig !== sig) { disposeLive(a); live.delete(key); a = null; }
    if (!a) {
      try { a = createLiveActor(slot); if (a) live.set(key, a); else { slot.classList.remove('is-live'); liveErrors++; } }
      catch (e) { console.warn('[PixelCore] cannot create live actor', slot.dataset.enemyName || key, e); liveErrors++; continue; }
    }
    if (a) {
      if (a.canvas.parentElement !== slot) slot.appendChild(a.canvas);
      slot.classList.add('is-live');
    }
  }
  for (const [key, a] of Array.from(live.entries())) { if (!wanted.has(key)) { disposeLive(a); live.delete(key); } }
  if (live.size && !raf) raf = requestAnimationFrame(tickLive);
  if (!live.size && raf) { cancelAnimationFrame(raf); raf = 0; }
}

function tickLive(now) {
  raf = 0;
  const t = now / 1000;
  for (const [key, a] of Array.from(live.entries())) {
    try {
      if (!a.canvas.isConnected) continue;
      drawActorFrame(a.r, a.model, t + a.phase, a.view, a.phase);
      a.frames++;
    } catch (e) { console.warn('[PixelCore] actor draw failed', key, e); liveErrors++; disposeLive(a); live.delete(key); }
  }
  if (live.size) raf = requestAnimationFrame(tickLive);
}

window.RL_PIXELCORE.errors = () => liveErrors;
window.RL_PIXELCORE.liveActors = () => Array.from(live.values()).map(a => ({ key: a.key, frames: a.frames, width: a.view.w, height: a.view.h, tier: a.model.tier, gl: !!a.r.gl }));
window.RL_PIXELCORE.heroPortrait = (id) => (window.RL_PIXELCORE.heroArt && window.RL_PIXELCORE.heroArt[id]) || '';
window.rlPixelAfterRender = function (view) {
  try { syncLiveActors(); } catch (e) { console.warn('[PixelCore] actor sync failed', e); }
};
window.RL_PIXELCORE.snapshot = function () {
  try { return { status: window.RL_PIXELCORE.status, name: window.RL_PIXELCORE.name, repo: window.RL_PIXELCORE.repo, portraits: Object.keys(window.RL_PIXELCORE.heroArt || {}).length, live: window.RL_PIXELCORE.liveActors(), errors: liveErrors }; } catch (e) { return { error: String(e) }; }
};
window.RL_PIXELCORE.generateHeroPortraits = generateHeroPortraits;
window.RL_PIXELCORE.makeHeroRig = makeHeroRig;
window.RL_PIXELCORE.makeEnemyRig = makeEnemyRig;
window.RL_PIXELCORE.drawActorFrame = drawActorFrame; window.RL_PIXELCORE.envFor = envFor;

// Start baking the select-screen model cards right after the module's engine imports have loaded.
Promise.resolve().then(generateHeroPortraits).catch(e => { console.warn('[PixelCore] boot failed', e); window.RL_PIXELCORE.status = 'boot error'; window.RL_PIXELCORE.error = String(e && e.stack || e); });
// ---- relic pixel icons: one bespoke 32×32 emblem for every relic id in RL_RELICS.
// Each is drawn from PixelCore batch primitives and captured through the real engine.
function relicSpark(b, x, y, c) { b.rect(x, y, 1, 3, c); b.rect(x - 1, y + 1, 3, 1, c); }
function relicBackdrop(b, accent, dark) {
  b.rect(0, 0, 32, 32, SOOT[0]);
  b.rect(1, 1, 30, 30, accent[2]);
  b.rect(2, 2, 28, 28, accent[0]);
  b.rect(3, 3, 26, 26, dark || SOOT[1]);
  b.rect(2, 2, 2, 2, accent[4]); b.rect(28, 2, 2, 2, accent[4]); b.rect(2, 28, 2, 2, accent[4]); b.rect(28, 28, 2, 2, accent[4]);
  b.rect(4, 4, 1, 1, accent[3]); b.rect(27, 4, 1, 1, accent[3]); b.rect(4, 27, 1, 1, accent[3]); b.rect(27, 27, 1, 1, accent[3]);
}
function drawRelicIcon(r, id) {
  r.begin({ x: 0, y: 0 }, 0);
  const b = r.batch; b.style({ z: Z.ACTOR, occ: 0, outline: null, shade: 'flat' });
  const W = (x, y, w, h, c) => b.rect(x, y, w, h, c);
  const P = (x, y, c, w, h) => b.rect(x, y, w || 1, h || 1, c);
  const T = (x1, y1, x2, y2, x3, y3, c) => b.tri(x1, y1, x2, y2, x3, y3, c);
  const C = (x, y, rad, c) => b.circle(x, y, rad, c);
  // ---- 15 starting relics
  switch (id) {
    case 'rl_r_jingnan': // 靖难虎符 — tiger tally split down the middle
      relicBackdrop(b, GOLD, SOOT[1]);
      W(7, 12, 18, 11, GOLD[3]); W(9, 8, 3, 4, GOLD[3]); W(20, 8, 3, 4, GOLD[3]); W(5, 12, 4, 4, GOLD[2]); W(23, 12, 4, 4, GOLD[2]);
      W(13, 15, 2, 2, SOOT[0]); W(18, 15, 2, 2, SOOT[0]); W(14, 20, 4, 2, GOLD[4]); W(15, 10, 2, 2, GOLD[4]); W(10, 19, 2, 2, GOLD[4]);
      break;
    case 'rl_r_zhuifeng': // 追风银槊穗 — spear head and red tassel
      relicBackdrop(b, IRON, SOOT[1]);
      W(15, 5, 2, 15, IRON[4]); T(16, 2, 12, 8, 20, 8, IRON[3]); W(15, 4, 2, 2, PAPER[4]); W(13, 20, 6, 2, GOLD[3]);
      W(15, 22, 2, 3, CRIMSON[3]); W(11, 24, 5, 4, CRIMSON[2]); W(19, 23, 2, 5, CRIMSON[3]); W(13, 27, 3, 2, CRIMSON[4]);
      break;
    case 'rl_r_xingtu': // 白羽星图 — white feather over star points
      relicBackdrop(b, TURQUOISE, SOOT[1]);
      W(11, 9, 6, 4, PAPER[4]); W(10, 12, 5, 4, PAPER[3]); W(15, 7, 4, 4, PAPER[4]); W(12, 16, 4, 3, AQUA[4]); W(17, 11, 2, 12, PAPER[3]); W(12, 19, 6, 2, PAPER[3]);
      W(9, 26, 12, 2, GOLD[3]); relicSpark(b, 8, 7, GOLD[4]); relicSpark(b, 23, 15, TURQUOISE[4]); W(22, 8, 1, 1, PAPER[4]); W(19, 21, 1, 1, TURQUOISE[4]);
      break;
    case 'rl_r_yushi': // 冥衡羽饰 — judgement balance
      relicBackdrop(b, VIOLET, SOOT[1]);
      W(15, 7, 2, 16, GOLD[3]); W(8, 10, 16, 2, GOLD[3]); T(16, 5, 12, 10, 20, 10, GOLD[4]);
      W(8, 10, 2, 7, GOLD[2]); W(22, 10, 2, 7, GOLD[2]); W(5, 17, 8, 2, GOLD[3]); W(19, 17, 8, 2, GOLD[3]); W(13, 23, 6, 2, GOLD[3]); W(11, 25, 10, 2, GOLD[2]);
      W(7, 16, 4, 1, PAPER[4]); W(21, 16, 4, 1, PAPER[4]);
      break;
    case 'rl_r_shengyin': // 尼罗河圣印 — sun disk over the river
      relicBackdrop(b, GOLD, AQUA[0]);
      C(16, 12, 6, GOLD[3]); C(16, 12, 3, GOLD[4]); W(15, 4, 2, 2, GOLD[4]);
      W(5, 22, 5, 2, AQUA[3]); W(11, 25, 6, 2, AQUA[4]); W(18, 22, 5, 2, AQUA[3]); W(23, 25, 4, 2, AQUA[4]); W(8, 26, 4, 2, AQUA[2]); W(21, 26, 4, 2, AQUA[2]);
      W(15, 18, 2, 4, GOLD[4]);
      break;
    case 'rl_r_yuelun': // 月轮石板 — moon tablet
      relicBackdrop(b, ROYAL, SOOT[1]);
      W(9, 5, 15, 2, STONE[3]); W(7, 7, 2, 17, STONE[3]); W(24, 7, 2, 17, STONE[3]); W(9, 24, 15, 2, STONE[3]);
      C(16, 15, 7, GOLD[3]); C(18, 13, 6, SOOT[1]); W(9, 17, 1, 2, PAPER[4]); W(11, 22, 2, 1, PAPER[4]);
      break;
    case 'rl_r_chaoxin': // 潮心珠 — tide pearl with wave ring
      relicBackdrop(b, TURQUOISE, AQUA[0]);
      C(16, 17, 7, AQUA[3]); C(16, 17, 5, TURQUOISE[3]); C(16, 17, 4, ICE[4]); C(14, 14, 2, PAPER[4]);
      W(5, 25, 8, 2, TURQUOISE[4]); W(11, 23, 4, 2, AQUA[3]); W(23, 25, 4, 2, TURQUOISE[4]); W(7, 21, 2, 2, AQUA[3]);
      break;
    case 'rl_r_jiaoyan': // 礁岩核 — cracked reef core
      relicBackdrop(b, AMBER, RUST[0]);
      T(16, 5, 5, 25, 27, 25, STONE[3]); T(16, 8, 9, 24, 23, 24, STONE[4]); T(16, 9, 13, 18, 18, 15, RUST[3]);
      W(16, 13, 2, 5, AMBER[4]); W(13, 18, 4, 2, AMBER[4]); W(18, 20, 3, 2, FIRE[3]); W(21, 23, 3, 2, FIRE[3]); W(10, 22, 4, 2, FIRE[3]); W(20, 15, 2, 2, AMBER[4]);
      break;
    case 'rl_r_haiyin': // 海音螺 — spiral conch
      relicBackdrop(b, ROSE, AQUA[0]);
      C(17, 17, 8, AQUA[3]); C(16, 17, 6, ROSE[2]); C(16, 17, 4, PAPER[3]); C(16, 17, 2, ROSE[3]); W(8, 22, 4, 3, AQUA[4]); W(7, 24, 4, 2, AQUA[3]); W(20, 9, 4, 2, PAPER[4]); W(18, 12, 2, 2, PAPER[4]);
      break;
    case 'rl_r_duangang': // 锻钢砧 — anvil with hot steel
      relicBackdrop(b, IRON, RUST[0]);
      W(7, 11, 18, 4, IRON[4]); W(9, 15, 13, 4, IRON[3]); W(13, 19, 5, 4, IRON[3]); W(8, 23, 16, 3, IRON[4]); W(6, 26, 20, 2, SOOT[2]);
      W(19, 8, 6, 2, FIRE[3]); W(22, 5, 2, 3, AMBER[4]); W(23, 6, 1, 1, GOLD[4]); W(10, 10, 5, 1, IRON[4]);
      break;
    case 'rl_r_wenya': // 稳压汽阀 — valve wheel and steam
      relicBackdrop(b, TURQUOISE, SOOT[1]);
      C(13, 17, 7, IRON[3]); C(13, 17, 4, GOLD[3]); C(13, 17, 2, SOOT[0]); W(12, 24, 2, 4, IRON[3]); W(9, 27, 8, 2, IRON[2]); W(13, 3, 2, 7, IRON[4]);
      W(20, 8, 3, 2, AQUA[3]); W(23, 11, 4, 2, AQUA[3]); W(21, 14, 2, 2, AQUA[3]); W(24, 15, 2, 2, AQUA[4]);
      break;
    case 'rl_r_flies': // 传动飞轮 — spinning flywheel
      relicBackdrop(b, GOLD, SOOT[1]);
      C(16, 16, 10, IRON[3]); C(16, 16, 7, SOOT[1]); C(16, 16, 4, GOLD[3]); C(16, 16, 2, GOLD[4]);
      for (const [x, y] of [[16, 4], [16, 24], [4, 16], [24, 16]]) W(x, y, 2, 4, IRON[4]);
      for (const [x, y] of [[8, 8], [15, 15], [22, 22], [22, 8], [8, 22]]) W(x, y, 2, 2, GOLD[3]);
      W(15, 15, 2, 2, GOLD[4]);
      break;
    case 'rl_r_shike': // 时痕刻刀 — carving blade and clock tick
      relicBackdrop(b, TURQUOISE, SOOT[1]);
      T(8, 24, 12, 21, 22, 7, IRON[4]); W(16, 13, 4, 4, PAPER[4]); W(9, 23, 6, 4, ROSE[3]); W(10, 25, 4, 2, GOLD[3]);
      W(21, 17, 3, 2, TURQUOISE[4]); W(24, 21, 2, 2, TURQUOISE[4]); W(20, 24, 3, 2, ICE[4]); relicSpark(b, 23, 8, GOLD[4]);
      break;
    case 'rl_r_xujing': // 墟境玉璧 — jade bi ring
      relicBackdrop(b, JADE, SOOT[1]);
      C(16, 16, 10, TURQUOISE[3]); C(16, 16, 8, JADE[3]); C(16, 16, 4, SOOT[1]); C(16, 16, 2, TURQUOISE[4]); W(10, 11, 4, 2, ICE[4]); W(20, 21, 3, 2, JADE[2]); W(21, 9, 1, 3, TURQUOISE[4]);
      break;
    case 'rl_r_zhehen': // 折痕绢 — folded silk
      relicBackdrop(b, VIOLET, SOOT[1]);
      T(5, 9, 19, 6, 26, 12, PAPER[3]); T(5, 9, 12, 21, 26, 12, ROSE[2]); T(12, 21, 22, 15, 26, 24, PAPER[4]); T(12, 21, 6, 25, 26, 24, VIOLET[3]);
      W(12, 13, 8, 1, PAPER[4]); W(10, 17, 9, 1, ROSE[4]); W(18, 8, 4, 1, GOLD[3]);
      break;
    // ---- generic relics
    case 'rl_r2_bag': // 旧药囊 — medicine pouch
      relicBackdrop(b, BONE, RUST[0]);
      W(11, 7, 10, 3, RUST[3]); W(8, 10, 16, 14, PAPER[3]); W(10, 24, 12, 3, PAPER[2]); W(11, 14, 10, 2, PAPER[4]); W(14, 16, 4, 5, CRIMSON[3]); W(15, 15, 2, 7, CRIMSON[3]); W(16, 11, 1, 2, GOLD[3]);
      break;
    case 'rl_r2_weight': // 铜砝码 — copper weight
      relicBackdrop(b, AMBER, SOOT[1]);
      C(16, 8, 3, AMBER[4]); C(16, 8, 1, SOOT[1]); T(7, 26, 10, 11, 22, 11, AMBER[3]); W(11, 14, 10, 10, AMBER[4]); W(13, 17, 5, 2, GOLD[4]); W(12, 22, 8, 2, AMBER[2]); W(10, 25, 13, 3, AMBER[3]);
      break;
    case 'rl_r2_pad': // 粗布护垫 — quilted pad
      relicBackdrop(b, PAPER, RUST[0]);
      W(6, 9, 20, 15, PAPER[3]); W(8, 11, 16, 11, PAPER[4]); W(12, 11, 1, 11, RUST[2]); W(19, 11, 1, 11, RUST[2]); W(8, 16, 16, 1, RUST[1]); W(9, 7, 14, 2, RUST[3]); W(10, 24, 12, 2, RUST[3]);
      break;
    case 'rl_r2_bamboo': // 竹制筹筒 — bamboo tally tube
      relicBackdrop(b, LEAF, SOOT[1]);
      W(9, 10, 14, 14, AMBER[3]); W(7, 22, 18, 4, AMBER[2]); W(11, 5, 3, 18, JADE[3]); W(18, 4, 3, 19, LEAF[3]); W(15, 7, 2, 16, AMBER[4]); W(9, 14, 14, 1, AMBER[2]); W(9, 19, 14, 1, AMBER[2]);
      break;
    case 'rl_r2_dagger': // 碎石匕首 — stone dagger
      relicBackdrop(b, IRON, SOOT[1]);
      T(16, 3, 11, 11, 21, 11, IRON[4]); W(15, 11, 2, 13, IRON[3]); W(12, 14, 8, 2, GOLD[3]); W(14, 14, 4, 9, IRON[2]); W(15, 24, 2, 4, RUST[3]); W(20, 16, 3, 2, STONE[4]); W(8, 20, 2, 2, STONE[4]);
      break;
    case 'rl_r2_scroll': // 薄纸卷轴 — paper scroll
      relicBackdrop(b, PAPER, SOOT[1]);
      W(7, 11, 18, 10, PAPER[4]); W(6, 9, 4, 14, AMBER[3]); W(22, 9, 4, 14, AMBER[3]); W(11, 14, 10, 1, RUST[2]); W(11, 17, 7, 1, RUST[2]); W(16, 21, 5, 3, ROSE[3]); W(17, 9, 1, 6, CRIMSON[3]); W(18, 6, 2, 4, CRIMSON[3]);
      break;
    case 'rl_r2_lamp': // 陶土灯盏 — clay oil lamp
      relicBackdrop(b, AMBER, SOOT[1]);
      W(8, 20, 16, 5, RUST[3]); W(11, 17, 10, 4, AMBER[3]); W(15, 14, 3, 5, RUST[4]); W(16, 8, 2, 4, FIRE[4]); W(14, 10, 3, 3, GOLD[4]); W(16, 6, 2, 2, FIRE[3]); W(7, 25, 18, 2, RUST[2]); W(22, 19, 4, 2, RUST[3]);
      break;
    case 'rl_r2_food': // 干粮包 — trail ration pack
      relicBackdrop(b, PAPER, RUST[0]);
      W(9, 10, 14, 14, PAPER[3]); W(11, 8, 10, 2, PAPER[2]); W(9, 16, 14, 2, RUST[3]); W(13, 12, 6, 5, AMBER[3]); W(10, 22, 12, 2, AMBER[2]); W(18, 9, 2, 12, LEAF[3]); W(8, 19, 2, 2, LEAF[4]);
      break;
    case 'rl_r2_belt': // 铁扣腰带 — iron-buckle belt
      relicBackdrop(b, RUST, SOOT[1]);
      W(4, 13, 24, 6, RUST[3]); W(5, 15, 22, 2, RUST[4]); W(12, 11, 8, 10, GOLD[3]); W(14, 14, 4, 4, SOOT[1]); W(15, 15, 2, 2, GOLD[4]); W(7, 14, 4, 2, RUST[1]); W(21, 14, 4, 2, RUST[1]);
      break;
    case 'rl_r2_cloak': // 麻布斗篷 — hooded burlap cloak
      relicBackdrop(b, PAPER, SOOT[1]);
      T(16, 4, 7, 16, 25, 16, PAPER[3]); W(9, 15, 14, 11, PAPER[2]); W(12, 9, 8, 6, SOOT[1]); W(14, 6, 4, 8, PAPER[4]); W(11, 20, 10, 1, RUST[2]); W(15, 22, 2, 4, RUST[3]); W(9, 26, 14, 2, PAPER[1]);
      break;
    case 'rl_r2_whetstone': // 磨刀石 — whetstone and sparks
      relicBackdrop(b, STONE, SOOT[1]);
      T(5, 25, 12, 13, 27, 19, STONE[2]); T(8, 23, 14, 13, 26, 18, STONE[4]); W(9, 23, 10, 2, PAPER[4]); W(21, 8, 4, 2, GOLD[4]); W(24, 11, 2, 3, AMBER[4]); W(18, 7, 1, 1, PAPER[4]); W(26, 6, 1, 1, GOLD[4]);
      break;
    case 'rl_r2_echo': // 回音石 — echoing stone rings
      relicBackdrop(b, TURQUOISE, SOOT[1]);
      C(13, 18, 7, STONE[2]); C(13, 18, 5, STONE[4]); C(13, 18, 2, GOLD[3]); W(20, 11, 2, 3, TURQUOISE[4]); W(23, 8, 2, 5, TURQUOISE[3]); W(26, 6, 1, 5, TURQUOISE[4]); W(8, 22, 3, 2, STONE[1]);
      break;
    case 'rl_r2_bell': // 风鸣铃 — wind bell
      relicBackdrop(b, GOLD, SOOT[1]);
      W(15, 4, 2, 3, GOLD[4]); W(11, 8, 10, 3, GOLD[3]); W(8, 12, 16, 10, GOLD[3]); W(6, 22, 20, 3, GOLD[4]); W(11, 17, 10, 2, GOLD[2]); W(15, 25, 2, 3, CRIMSON[3]); W(13, 27, 6, 2, GOLD[3]); C(20, 14, 2, GOLD[4]);
      break;
    case 'rl_r2_bone': // 断骨锥 — bone spike
      relicBackdrop(b, BONE, SOOT[1]);
      W(14, 7, 4, 18, BONE[3]); C(16, 7, 4, BONE[4]); C(16, 25, 3, BONE[3]); W(17, 10, 3, 2, BONE[4]); W(18, 14, 2, 2, BONE[3]); T(16, 2, 11, 8, 21, 8, BONE[4]); W(15, 15, 2, 5, ROSE[3]); W(15, 20, 2, 3, FIRE[3]);
      break;
    case 'rl_r2_pen': // 信使羽笔 — quill and ink
      relicBackdrop(b, VIOLET, SOOT[1]);
      T(25, 5, 18, 9, 10, 26, PAPER[4]); W(18, 9, 4, 2, PAPER[3]); W(15, 14, 4, 2, VIOLET[3]); W(12, 20, 4, 2, VIOLET[2]); W(10, 26, 2, 2, GOLD[3]); W(6, 25, 4, 2, AQUA[2]); W(5, 27, 6, 1, AQUA[3]); relicSpark(b, 23, 12, GOLD[4]);
      break;
    case 'rl_r2_pearl': // 屏障贝壳 — shell and pearl shield
      relicBackdrop(b, AQUA, SOOT[1]);
      W(4, 10, 3, 14, JADE[3]); W(7, 8, 18, 4, JADE[4]); W(11, 7, 10, 5, JADE[3]); W(8, 13, 16, 12, AQUA[3]); W(12, 18, 8, 6, TURQUOISE[4]); C(16, 20, 4, PAPER[4]); C(14, 18, 2, ICE[4]); W(22, 10, 3, 4, JADE[4]);
      break;
    case 'rl_r2_jade': // 破局玉 — cracked jade ring saving one life
      relicBackdrop(b, TURQUOISE, SOOT[1]);
      C(16, 16, 10, TURQUOISE[3]); C(16, 16, 7, JADE[3]); C(16, 16, 4, SOOT[1]); W(15, 4, 2, 9, SOOT[0]); W(17, 12, 2, 5, SOOT[0]); W(18, 16, 4, 2, SOOT[0]); W(12, 11, 4, 2, ICE[4]); W(17, 21, 3, 2, TURQUOISE[4]); W(21, 9, 2, 2, PAPER[4]);
      break;
    case 'rl_r2_ember': // 烬火纹章 — ember crest
      relicBackdrop(b, AMBER, SOOT[1]);
      W(15, 4, 2, 6, FIRE[3]); W(11, 10, 10, 5, FIRE[3]); W(9, 15, 14, 5, FIRE[4]); W(12, 20, 8, 4, AMBER[4]); W(15, 24, 2, 2, FIRE[4]); W(14, 11, 4, 4, GOLD[4]); W(16, 6, 1, 2, GOLD[4]); W(7, 10, 2, 2, GOLD[4]); W(24, 13, 2, 2, GOLD[4]); W(10, 22, 2, 2, GOLD[2]); W(20, 20, 2, 2, GOLD[4]);
      break;
    default:
      relicBackdrop(b, GOLD, SOOT[1]); C(16, 16, 7, GOLD[3]); C(16, 16, 3, GOLD[4]);
      break;
  }
  r.end();
}

function generateRelicIcons() {
  const pc = window.RL_PIXELCORE;
  pc.status = 'drawing relics';
  const R = 32; let cv = document.createElement('canvas'); cv.width = R; cv.height = R; let r;
  try { r = createRenderer(cv, { width: R, height: R, quality: 'low', nopasses: true, autoResize: false }); }
  catch (e) { pc.status = 'no-webgl2'; pc.error = String(e && e.message || e); return 0; }
  try {
    r.captureSettle = false; r.setLayers([]); r.preloadPalette(PALETTE); r.setEnvironment(envFor('ember'));
    const ids = ['rl_r_jingnan','rl_r_zhuifeng','rl_r_xingtu','rl_r_yushi','rl_r_shengyin','rl_r_yuelun','rl_r_chaoxin','rl_r_jiaoyan','rl_r_haiyin','rl_r_duangang','rl_r_wenya','rl_r_flies','rl_r_shike','rl_r_xujing','rl_r_zhehen','rl_r2_bag','rl_r2_weight','rl_r2_pad','rl_r2_bamboo','rl_r2_dagger','rl_r2_scroll','rl_r2_lamp','rl_r2_food','rl_r2_belt','rl_r2_cloak','rl_r2_whetstone','rl_r2_echo','rl_r2_bell','rl_r2_bone','rl_r2_pen','rl_r2_pearl','rl_r2_jade','rl_r2_ember'];
    for (const id of ids) { drawRelicIcon(r, id); pc.relicArt[id] = r.captureDataURL('final', 1); }
    pc.relicCount = ids.length;
    return ids.length;
  } catch (e) { pc.relicError = String(e && e.stack || e); console.warn('[PixelCore] relic icon render failed', e); return 0; }
  finally { try { r && r.dispose && r.dispose(); } catch (e) {} try { cv.width = 0; cv.height = 0; } catch (e) {} }
}
window.RL_PIXELCORE.relicPortrait = (id) => (window.RL_PIXELCORE.relicArt && window.RL_PIXELCORE.relicArt[id]) || '';
window.RL_PIXELCORE.generateRelicIcons = generateRelicIcons;