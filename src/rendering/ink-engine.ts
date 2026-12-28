import { appendFoldedCapsules } from "./folded-capsules";
import { BrushConfig, Point, Stroke } from "../model/types";
import { strokeCompositeOperation } from "./stroke-paint";
import { isPaperStroke } from "./ink-version";
import type { ActiveStrokeCache } from "./active-stroke-cache";

export interface CalligraphyGeometry {
  samples: Point[];
  radii: number[];
  outline: Point[];
  hasFold: boolean;
  left?: Point[];
  right?: Point[];
  foldedFlags?: Uint8Array;
  paper?: boolean;
}

export interface CalligraphyBuildOptions {
  paper?: boolean;
  // Inclusive input knots. Neighbours outside this window only guide the filter.
  core?: readonly [number, number];
  isComplete?: boolean;
  entryTaper?: boolean;
  exitTaper?: boolean;
  hasStylusPressure?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function isCalligraphyBrush(brush: BrushConfig): boolean {
  return brush.kind !== "highlighter" && brush.inkEngine === "calligraphy";
}

function oneEuroAlpha(cutoffHz: number, dtSec: number): number {
  const safeDt = Math.max(0.002, Math.min(0.1, dtSec));
  const tau = 1 / (2 * Math.PI * Math.max(0.15, cutoffHz));
  return 1 / (1 + tau / safeDt);
}

const MAX_CALLIGRAPHY_SAMPLES = 8000;
const MAX_FOLD_CAPSULES_PER_PATH = 180;

function findChordDir(points: readonly Point[], index: number, step: 1 | -1, minDist = 1.8, maxSteps = 48): { x: number; y: number } | null {
  const origin = points[index];
  let i = index + step;
  let steps = 0;
  while (i >= 0 && i < points.length && steps < maxSteps) {
    const dx = step === 1 ? points[i].x - origin.x : origin.x - points[i].x;
    const dy = step === 1 ? points[i].y - origin.y : origin.y - points[i].y;
    const len = Math.hypot(dx, dy);
    if (len >= minDist) return { x: dx / len, y: dy / len };
    i += step;
    steps += 1;
  }
  return null;
}

/**
 * Speed-adaptive One-Euro smoothing with sharp corner & dwell protection.
 * Slow hand tremors are strongly damped while Chinese 横折/竖钩/撇折 corners
 * and fast sweeping lines remain crisp and lag-free.
 */
export function smoothCalligraphyPoints(points: readonly Point[], stabilization = 0.38, cornerChord = 6.5): Point[] {
  if (points.length === 0) return [];
  const filtered: Point[] = [{ ...points[0] }];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = filtered[filtered.length - 1];
    const curr = points[i];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (d1 < 0.2) continue;
    if (filtered.length >= 2) {
      const prev2 = filtered[filtered.length - 2];
      const d0 = Math.hypot(prev.x - prev2.x, prev.y - prev2.y);
      const d02 = Math.hypot(curr.x - prev2.x, curr.y - prev2.y);
      if (d0 <= 1.15 && d1 <= 1.15 && d02 < Math.max(d0, d1) * 0.85) {
        filtered.pop();
        if (d02 >= 0.2) filtered.push({ ...curr });
        continue;
      }
    }
    filtered.push({ ...curr });
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    const prev = filtered[filtered.length - 1];
    if (Math.hypot(last.x - prev.x, last.y - prev.y) >= 0.05 || filtered.length === 1) {
      filtered.push({ ...last });
    } else {
      filtered[filtered.length - 1] = { ...last };
    }
  }

  const n = filtered.length;
  if (n < 3) return filtered;
  const stab = clamp(stabilization, 0, 1);
  if (stab <= 0.001) return filtered;

  // Detect turning corners & deliberate pauses so sharp joints never round off.
  const cornerWeight = new Array<number>(n).fill(0);
  cornerWeight[0] = 1;
  cornerWeight[n - 1] = 1;
  const safeChord = Math.max(4.5, cornerChord);
  for (let i = 1; i < n - 1; i++) {
    const inDir = findChordDir(filtered, i, -1, safeChord);
    const outDir = findChordDir(filtered, i, 1, safeChord);
    let weight = 0;
    if (inDir && outDir) {
      const cosTheta = inDir.x * outDir.x + inDir.y * outDir.y;
      if (cosTheta <= 0.50) {
        weight = 1;
      } else if (cosTheta < 0.78) {
        weight = (0.78 - cosTheta) / (0.78 - 0.50);
      }
    }
    const prev = filtered[i - 1];
    const curr = filtered[i];
    const dt = Math.max(0, curr.time - prev.time);
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dt > 55 && dist / Math.max(1, dt) < 0.08) {
      weight = Math.max(weight, 0.85);
    }
    cornerWeight[i] = weight;
  }

  // Forward One-Euro speed-adaptive pass.
  const minCutoff = 1.65 - 1.15 * stab; // stab=0 -> 1.65 Hz, stab=1 -> 0.50 Hz
  const beta = 0.08 + 0.05 * (1 - stab);
  const fwd: Point[] = filtered.map((p) => ({ ...p }));
  let speedEma = 0;
  for (let i = 1; i < n - 1; i++) {
    const prevRaw = filtered[i - 1];
    const curr = filtered[i];
    const dtMs = curr.time > prevRaw.time ? curr.time - prevRaw.time : 8;
    const dtSec = dtMs / 1000;
    const instSpeed = Math.hypot(curr.x - prevRaw.x, curr.y - prevRaw.y) / Math.max(1, dtMs);
    speedEma = speedEma === 0 ? instSpeed : speedEma * 0.6 + instSpeed * 0.4;
    const cutoff = minCutoff + beta * speedEma * 1000 * 0.025;
    const alpha = oneEuroAlpha(cutoff, dtSec);
    const prevF = fwd[i - 1];
    const targetX = prevF.x + alpha * (curr.x - prevF.x);
    const targetY = prevF.y + alpha * (curr.y - prevF.y);
    const w = 1 - cornerWeight[i];
    fwd[i].x = curr.x + (targetX - curr.x) * w;
    fwd[i].y = curr.y + (targetY - curr.y) * w;
  }

  // Light backward zero-phase blend weighted away from corners.
  const out: Point[] = fwd.map((p) => ({ ...p }));
  const backMix = 0.34 * stab;
  for (let i = n - 2; i >= 1; i--) {
    const w = (1 - cornerWeight[i]) * backMix;
    out[i].x = out[i].x * (1 - w) + out[i + 1].x * w;
    out[i].y = out[i].y * (1 - w) + out[i + 1].y * w;
  }
  return out;
}

// Symmetric, corner-clamped Gaussian stabilizer with strictly finite support
// (R <= 8 plus corner lookup maxSteps = 6 -> 14 <= PaperStrokePath's 16-pt halo),
// guaranteeing bit-identical chunk seams while smoothing real multi-sample tremor.
function smoothPaperPoints(points: readonly Point[], stabilization: number, chord: number): Point[] {
  const n = points.length;
  const stab = clamp(stabilization, 0, 1);
  if (n < 3 || stab <= 0.001) return points.slice();

  const arc = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    arc[i] = arc[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }

  // Macroscopic corner & dwell detection so small ballpoint tremors are never
  // mistaken for sharp corners while real 90° joints stay razor sharp.
  const macroChord = Math.max(10, chord * 1.6);
  const cornerStrength = new Array<number>(n).fill(0);
  cornerStrength[0] = 1;
  cornerStrength[n - 1] = 1;
  for (let i = 1; i < n - 1; i++) {
    const incoming = findChordDir(points, i, -1, macroChord, 6);
    const outgoing = findChordDir(points, i, 1, macroChord, 6);
    let corner = 0;
    if (incoming && outgoing) {
      const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
      corner = 1 - smoothstep(0.22, 0.60, dot);
    }
    const prev = points[i - 1];
    const curr = points[i];
    const dt = Math.max(0, curr.time - prev.time);
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dt > 65 && dist / Math.max(1, dt) < 0.06) {
      corner = Math.max(corner, 0.85);
    }
    cornerStrength[i] = corner;
  }

  const R = Math.min(8, Math.max(2, Math.round(2 + 6 * stab)));
  const sigmaArc = 2.0 + 18.0 * Math.pow(stab, 1.2);
  const sigmaIdx = 1.0 + 5.0 * Math.pow(stab, 1.1);
  const invTwoSigmaArcSq = 0.5 / (sigmaArc * sigmaArc);
  const invTwoSigmaIdxSq = 0.5 / (sigmaIdx * sigmaIdx);
  const strength = smoothstep(0, 0.08, stab);

  const dst = points.slice();
  for (let i = 1; i < n - 1; i++) {
    const p = points[i];
    const a = points[i - 1];
    const b = points[i + 1];
    const l = Math.hypot(a.x - p.x, a.y - p.y);
    const r = Math.hypot(b.x - p.x, b.y - p.y);
    // Suppress tiny micro-backtracks at touchdown when stabilization is active.
    if (stab > 0.05 && i < 4 && l + r > 1e-5 && l + r < 0.65 * chord && Math.hypot(b.x - a.x, b.y - a.y) < 0.7 * (l + r)) {
      const t = l / (l + r);
      dst[i] = {
        ...p,
        x: p.x + (a.x + (b.x - a.x) * t - p.x) * 0.72,
        y: p.y + (a.y + (b.y - a.y) * t - p.y) * 0.72
      };
      continue;
    }

    const mix = (1 - cornerStrength[i]) * strength;
    if (mix <= 0.001) continue;

    // Symmetric half-window prevents straight segments near endpoints from drifting.
    const avail = Math.min(R, i, n - 1 - i);
    let sumW = 1;
    let sumX = p.x;
    let sumY = p.y;
    let leftBarrier = 1;
    let rightBarrier = 1;
    const centerArc = arc[i];

    for (let d = 1; d <= avail; d++) {
      const li = i - d;
      leftBarrier *= 1 - 0.9 * cornerStrength[li];
      if (leftBarrier > 0.001) {
        const dsL = centerArc - arc[li];
        const wL = leftBarrier * Math.exp(-(dsL * dsL * invTwoSigmaArcSq + d * d * invTwoSigmaIdxSq));
        sumW += wL;
        sumX += points[li].x * wL;
        sumY += points[li].y * wL;
      }

      const ri = i + d;
      rightBarrier *= 1 - 0.9 * cornerStrength[ri];
      if (rightBarrier > 0.001) {
        const dsR = arc[ri] - centerArc;
        const wR = rightBarrier * Math.exp(-(dsR * dsR * invTwoSigmaArcSq + d * d * invTwoSigmaIdxSq));
        sumW += wR;
        sumX += points[ri].x * wR;
        sumY += points[ri].y * wR;
      }
    }

    const avgX = sumX / sumW;
    const avgY = sumY / sumW;
    dst[i] = {
      ...p,
      x: p.x + (avgX - p.x) * mix,
      y: p.y + (avgY - p.y) * mix
    };
  }
  return dst;
}

function centripetalCatmullRomAt(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
  u: number
): { x: number; y: number } {
  const lerpPt = (ax: number, ay: number, bx: number, by: number, ta: number, tb: number): { x: number; y: number } => {
    const denom = tb - ta;
    if (denom <= 1e-6) return { x: ax, y: ay };
    const f1 = (tb - u) / denom;
    const f2 = (u - ta) / denom;
    return { x: ax * f1 + bx * f2, y: ay * f1 + by * f2 };
  };

  const a1 = lerpPt(p0.x, p0.y, p1.x, p1.y, t0, t1);
  const a2 = lerpPt(p1.x, p1.y, p2.x, p2.y, t1, t2);
  const a3 = lerpPt(p2.x, p2.y, p3.x, p3.y, t2, t3);
  const b1 = lerpPt(a1.x, a1.y, a2.x, a2.y, t0, t2);
  const b2 = lerpPt(a2.x, a2.y, a3.x, a3.y, t1, t3);
  return lerpPt(b1.x, b1.y, b2.x, b2.y, t1, t2);
}

/**
 * Centripetal Catmull-Rom spline resampling (alpha = 0.5) prevents cusps and
 * self-intersection loops around sharp Chinese character joints.
 */
export function resampleCentripetal(points: readonly Point[], spacing: number, maxSamples = MAX_CALLIGRAPHY_SAMPLES * 2, knots?: number[]): Point[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const safeSpacing = Math.max(0.45, spacing);
  const hardLimit = Math.max(64, maxSamples);
  const budget = hardLimit - 1;
  let source: readonly Point[] = points;
  if (points.length - 1 > budget) {
    const strided: Point[] = [];
    const stride = (points.length - 1) / budget;
    for (let i = 0; i < budget; i++) {
      strided.push(points[Math.min(points.length - 1, Math.round(i * stride))]);
    }
    strided.push(points[points.length - 1]);
    source = strided;
  }

  const stepLimit = knots ? 10 : 48;
  let totalLength = 0;
  let estimatedSteps = 0;
  for (let i = 0; i < source.length - 1; i++) {
    const segLen = Math.hypot(source[i + 1].x - source[i].x, source[i + 1].y - source[i].y);
    if (Number.isFinite(segLen)) totalLength += segLen;
    estimatedSteps += Math.max(1, Math.min(stepLimit, Math.ceil((Number.isFinite(segLen) ? segLen : 0) / safeSpacing)));
  }

  const effectiveSpacing = estimatedSteps > budget
    ? Math.max(safeSpacing, totalLength / Math.max(1, budget - (source.length - 1)))
    : safeSpacing;
  const scaleSteps = estimatedSteps > budget;

  const distPow = (a: Point, b: Point): number => Math.max(0.001, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));
  const result: Point[] = [];
  for (let i = 0; i < source.length - 1; i++) {
    if (result.length >= budget) break;
    knots?.push(result.length);
    const p1 = source[i];
    const p2 = source[i + 1];
    const p0 = i > 0 ? source[i - 1] : { x: p1.x * 2 - p2.x, y: p1.y * 2 - p2.y, pressure: p1.pressure, time: p1.time };
    const p3 = i + 2 < source.length ? source[i + 2] : { x: p2.x * 2 - p1.x, y: p2.y * 2 - p1.y, pressure: p2.pressure, time: p2.time };
    const t0 = 0;
    const t1 = t0 + distPow(p0, p1);
    const t2 = t1 + distPow(p1, p2);
    const t3 = t2 + distPow(p2, p3);
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const remainingSegs = source.length - 1 - i;
    const remainingBudget = budget - result.length;
    const rawSteps = Number.isFinite(segLen)
      ? Math.max(1, Math.min(stepLimit, Math.ceil(segLen / effectiveSpacing)))
      : 1;
    const steps = scaleSteps
      ? Math.max(1, Math.min(rawSteps, Math.max(1, remainingBudget - (remainingSegs - 1))))
      : rawSteps;
    for (let s = 0; s < steps; s++) {
      if (result.length >= budget) break;
      const t = s / steps;
      const u = t1 + (t2 - t1) * t;
      const pos = s === 0 ? p1 : centripetalCatmullRomAt(p0, p1, p2, p3, t0, t1, t2, t3, u);
      result.push({
        x: pos.x,
        y: pos.y,
        pressure: p1.pressure + (p2.pressure - p1.pressure) * t,
        time: p1.time + (p2.time - p1.time) * t
      });
    }
  }
  knots?.push(result.length);
  result.push({ ...source[source.length - 1] });
  return result;
}

function pressureRange(brush: BrushConfig): { min: number; max: number } {
  if (brush.pressure === "off") return { min: 1, max: 1 };
  if (brush.kind === "ballpoint") {
    if (brush.pressure === "soft") return { min: 0.86, max: 1.08 };
    if (brush.pressure === "standard") return { min: 0.78, max: 1.12 };
    return { min: 0.72, max: 1.16 };
  }
  if (brush.pressure === "soft") return { min: 0.68, max: 1.18 };
  if (brush.pressure === "standard") return { min: 0.48, max: 1.32 };
  return { min: 0.34, max: 1.48 };
}

function velocityRange(brush: BrushConfig): { min: number; max: number } {
  if (brush.pressure === "off") return { min: 1, max: 1 };
  if (brush.kind === "ballpoint") {
    if (brush.pressure === "soft") return { min: 0.90, max: 1.05 };
    if (brush.pressure === "standard") return { min: 0.84, max: 1.08 };
    return { min: 0.78, max: 1.12 };
  }
  if (brush.pressure === "soft") return { min: 0.84, max: 1.08 };
  if (brush.pressure === "standard") return { min: 0.66, max: 1.18 };
  return { min: 0.50, max: 1.28 };
}

/**
 * Computes responsive pressure + inverse-velocity calligraphy radii with
 * natural speed-aware entry/exit taper.
 */
export function computeCalligraphyRadii(
  samples: readonly Point[],
  brush: BrushConfig,
  options: CalligraphyBuildOptions = {}
): number[] {
  const n = samples.length;
  if (n === 0) return [];
  const baseRadius = Math.max(0.25, brush.size / 2);
  const isComplete = options.isComplete !== false;
  const entryEnabled = options.entryTaper !== false;
  const exitEnabled = options.exitTaper !== false;

  // Arc length and raw speed.
  const arc = new Array<number>(n).fill(0);
  const rawSpeed = new Array<number>(n).fill(0);
  let pMin = Number.POSITIVE_INFINITY;
  let pMax = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    const p = Number.isFinite(samples[i].pressure) ? clamp(samples[i].pressure, 0.02, 1) : 0.35;
    if (p < pMin) pMin = p;
    if (p > pMax) pMax = p;
    if (i > 0) {
      const dist = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
      arc[i] = arc[i - 1] + dist;
      const dt = samples[i].time - samples[i - 1].time;
      rawSpeed[i] = dt > 0.25 ? clamp(dist / dt, 0, 3.2) : rawSpeed[i - 1];
    }
  }
  if (n > 1) rawSpeed[0] = rawSpeed[1];
  if (options.paper) {
    // Individual interpolated timestamps can be <0.25ms. Use a short
    // arc-length window so fast flicks keep their speed through a bend.
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
      const dt = samples[b].time - samples[a].time;
      if (dt > 0.25) rawSpeed[i] = clamp((arc[b] - arc[a]) / dt, 0, 3.2);
    }
  }
  const totalLen = arc[n - 1];

  // Smooth speed with a lightweight EMA.
  const speed = new Array<number>(n).fill(0);
  speed[0] = rawSpeed[0];
  for (let i = 1; i < n; i++) speed[i] = speed[i - 1] * 0.72 + rawSpeed[i] * 0.28;
  for (let i = n - 2; i >= 0; i--) speed[i] = speed[i] * 0.72 + speed[i + 1] * 0.28;

  const hasStylusPressure = options.hasStylusPressure !== undefined ? options.hasStylusPressure : (pMax - pMin > 0.04);
  const filteredP = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    filteredP[i] = clamp(Number.isFinite(samples[i].pressure) ? samples[i].pressure : 0.35, 0.02, 1);
  }
  for (let i = 1; i < n; i++) filteredP[i] = filteredP[i - 1] * 0.62 + filteredP[i] * 0.38;
  for (let i = n - 2; i >= 0; i--) filteredP[i] = filteredP[i] * 0.62 + filteredP[i + 1] * 0.38;
  for (let i = 1; i < n; i++) {
    const segLen = Math.max(0.2, arc[i] - arc[i - 1]);
    const maxDelta = clamp(segLen * 0.06, 0.035, 0.14);
    filteredP[i] = filteredP[i - 1] + clamp(filteredP[i] - filteredP[i - 1], -maxDelta, maxDelta);
  }

  const range = hasStylusPressure ? pressureRange(brush) : velocityRange(brush);
  const rawRadii = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const vNorm = clamp(speed[i] / 1.15, 0, 1);
    let signal: number;
    if (brush.pressure === "off") {
      signal = 1;
    } else if (hasStylusPressure) {
      signal = 0.82 * Math.pow(filteredP[i], 0.78) + 0.18 * (1 - 0.55 * vNorm);
    } else {
      signal = 1 - 0.58 * Math.pow(vNorm, 0.85);
    }
    const scale = brush.pressure === "off" ? 1 : range.min + (range.max - range.min) * clamp(signal, 0, 1);
    // Soft ballpoint keeps a full ink line even on light strokes.
    rawRadii[i] = baseRadius * (options.paper && brush.kind === "ballpoint" && brush.pressure === "soft"
      ? 1.025 + (scale - 1) * 0.78 : scale);
  }

  // Natural entry & exit taper, scaled down cleanly for tiny dots.
  const defaultTaper = brush.kind === "pen" ? 0.65 : 0.15;
  const rawTaper = clamp(brush.taper ?? defaultTaper, 0, 1);
  const dotFactor = smoothstep(brush.size * 0.6, brush.size * 2.5, totalLen);
  const taper = rawTaper * dotFactor;

  if (taper > 0.01 && totalLen > 0.5) {
    if (entryEnabled) {
      const entryDist = Math.min(totalLen * 0.22, brush.size * (2.2 + 2.8 * taper));
      const entryMin = Math.max(0.28, 1 - 0.58 * taper);
      for (let i = 0; i < n; i++) {
        if (arc[i] >= entryDist) break;
        const factor = entryMin + (1 - entryMin) * smoothstep(0, entryDist, arc[i]);
        rawRadii[i] *= factor;
      }
    }

    if (exitEnabled) {
      let exitVSum = 0;
      let exitVCount = 0;
      const tailFrom = Math.max(0, n - Math.min(8, Math.max(4, Math.floor(n * 0.18))));
      for (let i = tailFrom; i < n; i++) {
        exitVSum += rawSpeed[i];
        exitVCount += 1;
      }
      const exitV = exitVCount > 0 ? exitVSum / exitVCount : 0;
      let flickFactor = clamp((exitV - 0.15) / 0.85, 0, 1);
      if (options.paper && brush.kind === "pen") {
        const release = filteredP[tailFrom] - filteredP[n - 1];
        flickFactor = Math.max(smoothstep(0, 1, flickFactor), smoothstep(0.06, 0.35, release));
      }

      const fullExitDist = Math.min(
        totalLen * (0.16 + 0.18 * flickFactor),
        brush.size * ((1.2 + 1.4 * taper) + (2.0 + 3.8 * taper) * flickFactor)
      );
      const fullExitMin = Math.max(
        0.14,
        (1 - 0.34 * taper) * (1 - flickFactor) + (1 - 0.84 * taper) * flickFactor
      );

      const exitDist = isComplete ? fullExitDist : Math.min(totalLen * 0.14, fullExitDist * 0.35);
      const tip = options.paper && brush.kind === "pen"
        ? fullExitMin * (1 - 0.35 * taper * flickFactor) : fullExitMin;
      const exitMin = isComplete ? tip : Math.max(0.45, 1 - (1 - fullExitMin) * 0.45);
      for (let i = n - 1; i >= 0; i--) {
        const distFromEnd = totalLen - arc[i];
        if (distFromEnd >= exitDist) break;
        const factor = exitMin + (1 - exitMin) * smoothstep(0, exitDist, distFromEnd);
        rawRadii[i] *= factor;
      }
    }
  }

  if (n > 2) {
    const prevRadii = rawRadii.slice();
    for (let i = 1; i < n - 1; i++) {
      rawRadii[i] = prevRadii[i - 1] * 0.25 + prevRadii[i] * 0.5 + prevRadii[i + 1] * 0.25;
    }
  }

  for (let i = 0; i < n; i++) {
    rawRadii[i] = Math.max(0.22, rawRadii[i]);
  }
  return rawRadii;
}

export function calligraphySpacing(size: number): number {
  return Math.max(0.5, Math.min(1.05, size * 0.26));
}

export function buildCalligraphyGeometry(
  points: readonly Point[],
  brush: BrushConfig,
  options: CalligraphyBuildOptions | boolean = true
): CalligraphyGeometry {
  const opts: CalligraphyBuildOptions = typeof options === "boolean" ? { isComplete: options } : options;
  const cornerChord = Math.max(5.5, brush.size * 1.4);
  const stabilization = brush.stabilization ?? (brush.kind === "pen" ? 0.38 : 0.48);
  const stabilized = opts.paper ? smoothPaperPoints(points, stabilization, cornerChord)
    : smoothCalligraphyPoints(points, stabilization, cornerChord);
  const baseSpacing = calligraphySpacing(brush.size);
  let polyLen = 0;
  for (let i = 1; i < stabilized.length; i++) {
    polyLen += Math.hypot(stabilized[i].x - stabilized[i - 1].x, stabilized[i].y - stabilized[i - 1].y);
  }
  const spacing = Math.max(baseSpacing, polyLen / MAX_CALLIGRAPHY_SAMPLES);
  const knots: number[] | undefined = opts.paper ? [] : undefined;
  let samples = resampleCentripetal(stabilized, spacing, undefined, knots);
  if (samples.length < 2) {
    return { samples, radii: samples.map(() => Math.max(0.25, brush.size / 2)), outline: samples.map((p) => ({ ...p })), hasFold: false };
  }
  let radii = computeCalligraphyRadii(samples, brush, opts);
  if (opts.core && knots) {
    // Keep the seam inside both paths, away from either rounded cap.
    const from = Math.max(0, knots[opts.core[0]] - 2);
    const to = knots[opts.core[1]] + 3;
    samples = samples.slice(from, to);
    radii = radii.slice(from, to);
  }

  const tangentSpan = Math.max(1, Math.min(3, Math.round(1.6 / Math.max(0.45, spacing))));
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i < samples.length; i++) {
    let before: Point;
    let after: Point;
    if (i === 0) {
      before = samples[0];
      after = samples[Math.min(samples.length - 1, tangentSpan)];
    } else if (i === samples.length - 1) {
      before = samples[Math.max(0, samples.length - 1 - tangentSpan)];
      after = samples[samples.length - 1];
    } else {
      const span = Math.min(tangentSpan, i, samples.length - 1 - i);
      before = samples[i - span];
      after = samples[i + span];
    }
    let dx = after.x - before.x;
    let dy = after.y - before.y;
    let len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      const b1 = samples[Math.max(0, i - 1)];
      const a1 = samples[Math.min(samples.length - 1, i + 1)];
      dx = a1.x - b1.x;
      dy = a1.y - b1.y;
      len = Math.hypot(dx, dy);
    }
    const safeLen = Math.max(0.0001, len);
    const nx = -dy / safeLen;
    const ny = dx / safeLen;
    const r = radii[i];
    left.push({ ...samples[i], x: samples[i].x + nx * r, y: samples[i].y + ny * r });
    right.push({ ...samples[i], x: samples[i].x - nx * r, y: samples[i].y - ny * r });
  }

  const foldedFlags = new Uint8Array(samples.length);
  let hasFold = false;
  for (let i = 0; i < samples.length - 1; i++) {
    const cx = samples[i + 1].x - samples[i].x;
    const cy = samples[i + 1].y - samples[i].y;
    const cLenSq = cx * cx + cy * cy;
    if (cLenSq < 1e-8) continue;
    const lx = left[i + 1].x - left[i].x;
    const ly = left[i + 1].y - left[i].y;
    const rx = right[i + 1].x - right[i].x;
    const ry = right[i + 1].y - right[i].y;
    const lDot = lx * cx + ly * cy;
    const rDot = rx * cx + ry * cy;
    if (lDot < 0 || rDot < 0) {
      const cLen = Math.sqrt(cLenSq);
      const backDist = -Math.min(lDot, rDot) / cLen;
      const foldThreshold = Math.max(0.22, Math.min(0.55, radii[i] * 0.22));
      if (backDist > foldThreshold) {
        foldedFlags[i] = 1;
        foldedFlags[i + 1] = 1;
        hasFold = true;
      } else {
        // Locally smooth out sub-threshold micro-reversal so ribbon stays clean without falling back to capsules.
        if (lDot < 0) {
          left[i + 1].x = (left[i].x + left[i + 1].x) * 0.5;
          left[i + 1].y = (left[i].y + left[i + 1].y) * 0.5;
        }
        if (rDot < 0) {
          right[i + 1].x = (right[i].x + right[i + 1].x) * 0.5;
          right[i + 1].y = (right[i].y + right[i + 1].y) * 0.5;
        }
      }
    }
  }

  const outline: Point[] = [...left];
  const capSteps = opts.paper ? 12 : 6;
  const end = samples[samples.length - 1];
  const endBefore = samples[samples.length - 2];
  const edge = left[left.length - 1];
  const endAngle = opts.paper ? Math.atan2(end.x - edge.x, edge.y - end.y)
    : Math.atan2(end.y - endBefore.y, end.x - endBefore.x);
  const endR = radii[radii.length - 1];
  for (let step = 1; step <= capSteps; step++) {
    const angle = endAngle + Math.PI / 2 - (Math.PI * step) / capSteps;
    outline.push({ ...end, x: end.x + Math.cos(angle) * endR, y: end.y + Math.sin(angle) * endR });
  }
  for (let i = right.length - 2; i >= 0; i--) outline.push(right[i]);
  const start = samples[0];
  const startAfter = samples[1];
  const startAngle = opts.paper ? Math.atan2(start.x - left[0].x, left[0].y - start.y)
    : Math.atan2(startAfter.y - start.y, startAfter.x - start.x);
  const startR = radii[0];
  for (let step = 1; step <= capSteps; step++) {
    const angle = startAngle - Math.PI / 2 - (Math.PI * step) / capSteps;
    outline.push({ ...start, x: start.x + Math.cos(angle) * startR, y: start.y + Math.sin(angle) * startR });
  }

  return { samples, radii, outline, hasFold, left, right, foldedFlags, paper: opts.paper };
}

function collectFoldedIndices(samples: readonly Point[], radii: readonly number[]): number[] {
  const lastIdx = samples.length - 1;
  const kept: number[] = [];
  let i = 0;
  while (i < lastIdx) {
    kept.push(i);
    const r = radii[i];
    const step = Math.max(1, Math.min(3, Math.floor((r * 0.25) / 0.85)));
    i += step;
  }
  kept.push(lastIdx);
  return kept;
}

function appendSmoothRibbonSpanCW(
  path: Path2D,
  samples: readonly Point[],
  radii: readonly number[],
  left: readonly Point[],
  right: readonly Point[],
  startIdx: number,
  endIdx: number,
  paper: boolean
): void {
  if (endIdx <= startIdx) return;
  const pts: Point[] = [];
  // Top/right edge forward (startIdx -> endIdx)
  for (let i = startIdx; i <= endIdx; i++) pts.push(right[i]);
  // Clockwise end cap (endAngle - PI/2 -> endAngle + PI/2)
  const capSteps = paper ? 12 : 6;
  const end = samples[endIdx];
  const endBefore = samples[Math.max(startIdx, endIdx - 1)];
  const endAngle = paper ? Math.atan2(end.x - left[endIdx].x, left[endIdx].y - end.y)
    : Math.atan2(end.y - endBefore.y, end.x - endBefore.x);
  const endR = radii[endIdx];
  for (let step = 1; step <= capSteps; step++) {
    const angle = endAngle - Math.PI / 2 + (Math.PI * step) / capSteps;
    pts.push({ ...end, x: end.x + Math.cos(angle) * endR, y: end.y + Math.sin(angle) * endR });
  }
  // Bottom/left edge backward (endIdx - 1 -> startIdx)
  for (let i = endIdx - 1; i >= startIdx; i--) pts.push(left[i]);
  // Clockwise start cap (startAngle + PI/2 -> startAngle + 3*PI/2)
  const start = samples[startIdx];
  const startAfter = samples[Math.min(endIdx, startIdx + 1)];
  const startAngle = paper ? Math.atan2(start.x - left[startIdx].x, left[startIdx].y - start.y)
    : Math.atan2(startAfter.y - start.y, startAfter.x - start.x);
  const startR = radii[startIdx];
  for (let step = 1; step <= capSteps; step++) {
    const angle = startAngle + Math.PI / 2 + (Math.PI * step) / capSteps;
    pts.push({ ...start, x: start.x + Math.cos(angle) * startR, y: start.y + Math.sin(angle) * startR });
  }
  const last = pts[pts.length - 1];
  path.moveTo((last.x + pts[0].x) / 2, (last.y + pts[0].y) / 2);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[(i + 1) % pts.length];
    path.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
  }
  path.closePath();
}

function appendHybridFoldedStroke(
  path: Path2D,
  geom: CalligraphyGeometry,
  maxFoldedSamples: number
): boolean {
  const { samples, radii, left, right, foldedFlags } = geom;
  const n = samples.length;
  if (!left || !right || !foldedFlags || n < 4 || n > 2000) return false;
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!foldedFlags[i]) continue;
    mask[i] = 1;
    if (i > 0) mask[i - 1] = 1;
    if (i + 1 < n) mask[i + 1] = 1;
  }
  let foldedCount = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i]) foldedCount += 1;
  }
  if (foldedCount === 0 || foldedCount > n * 0.55 || foldedCount > maxFoldedSamples) {
    return false;
  }
  let i = 0;
  while (i < n) {
    if (!mask[i]) {
      const a = i;
      while (i < n && !mask[i]) i += 1;
      const b = i - 1;
      const s = Math.max(0, a - 1);
      const e = Math.min(n - 1, b + 1);
      appendSmoothRibbonSpanCW(path, samples, radii, left, right, s, e, !!geom.paper);
    } else {
      const c = i;
      while (i < n && mask[i]) i += 1;
      const d = i - 1;
      const s = Math.max(0, c - 1);
      const e = Math.min(n - 1, d + 1);
      const indices: number[] = [];
      for (let k = s; k <= e; k++) indices.push(k);
      appendFoldedCapsules(path, samples, radii, indices);
    }
  }
  return true;
}

function geometryToPath(geom: CalligraphyGeometry): Path2D {
  const path = new Path2D();
  if (geom.samples.length === 0) return path;
  if (geom.hasFold) {
    if (appendHybridFoldedStroke(path, geom, MAX_FOLD_CAPSULES_PER_PATH)) {
      return path;
    }
    appendFoldedCapsules(path, geom.samples, geom.radii, collectFoldedIndices(geom.samples, geom.radii));
    return path;
  }

  const pts = geom.outline;
  if (pts.length === 0) return path;
  const last = pts[pts.length - 1];
  path.moveTo((last.x + pts[0].x) / 2, (last.y + pts[0].y) / 2);
  for (let i = 0; i < pts.length; i++) {
    const point = pts[i];
    const next = pts[(i + 1) % pts.length];
    path.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  path.closePath();
  return path;
}

/**
 * Splits large folded calligraphy strokes into bounded Path2D chunks so
 * Chromium/Electron Skia never hits quadratic slowdown on thousands of
 * overlapping subpaths in a single fill().
 */
export function geometryToPaths(
  geom: CalligraphyGeometry,
  maxCapsulesPerPath = MAX_FOLD_CAPSULES_PER_PATH,
  preserveSinglePathBelow = 0
): Path2D[] {
  if (geom.samples.length === 0) return [];
  if (!geom.hasFold) return [geometryToPath(geom)];
  const chunkLimit = Math.max(2, maxCapsulesPerPath);
  const hybridPath = new Path2D();
  if (appendHybridFoldedStroke(hybridPath, geom, chunkLimit)) {
    return [hybridPath];
  }
  const kept = collectFoldedIndices(geom.samples, geom.radii);
  if (kept.length <= chunkLimit || (preserveSinglePathBelow > 0 && kept.length <= preserveSinglePathBelow)) {
    const path = new Path2D();
    appendFoldedCapsules(path, geom.samples, geom.radii, kept);
    return [path];
  }
  const paths: Path2D[] = [];
  let start = 0;
  while (start < kept.length - 1) {
    const end = Math.min(kept.length - 1, start + chunkLimit - 1);
    const slice = kept.slice(start, end + 1);
    const path = new Path2D();
    appendFoldedCapsules(path, geom.samples, geom.radii, slice);
    paths.push(path);
    if (end >= kept.length - 1) break;
    start = end;
  }
  return paths;
}

export function buildCalligraphyPath(
  points: readonly Point[],
  brush: BrushConfig,
  options: CalligraphyBuildOptions | boolean = true
): { path: Path2D; outlineCount: number } {
  const geom = buildCalligraphyGeometry(points, brush, options);
  return { path: geometryToPath(geom), outlineCount: geom.outline.length };
}

export function buildCalligraphyPaths(
  points: readonly Point[],
  brush: BrushConfig,
  options: CalligraphyBuildOptions | boolean = true
): { paths: Path2D[]; outlineCount: number } {
  const geom = buildCalligraphyGeometry(points, brush, options);
  const preserveSinglePathBelow = brush.opacity < 0.99 ? 500 : 0;
  return {
    paths: geometryToPaths(geom, MAX_FOLD_CAPSULES_PER_PATH, preserveSinglePathBelow),
    outlineCount: geom.outline.length
  };
}

// Paper v1 uses identical windows for live, lift, reload and export. Every
// prefix has fixed lookahead regardless of event coalescing or frame cadence.
export class PaperStrokePath {
  private readonly pending: Point[] = [];
  private readonly bakedPaths: Path2D[] = [];
  private scanned = 0;
  private peakTime = -Infinity;
  private tail?: ReturnType<typeof buildCalligraphyPaths>;
  private minPressure = 1;
  private maxPressure = 0;

  // A coalesced batch may start by replaying earlier Pencil samples. Only
  // suppress exact repeats across a clock rewind, never a genuine retrace.
  private replay(points: Point[], i: number): boolean {
    const p = points[i];
    if (p.time > this.peakTime) {
      this.peakTime = p.time;
      return false;
    }
    if (p.time === this.peakTime && points[i - 1]?.time === p.time) return false;
    for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
      const q = points[j];
      if (q.time === p.time && q.x === p.x && q.y === p.y && q.pressure === p.pressure) return true;
    }
    return false;
  }

  private build(brush: BrushConfig, start: number, end: number, last: boolean) {
    const slice = last ? this.pending : this.pending.slice(0, end + 17);
    // Only latch pressure through the current window, independent of how
    // many additional points were delivered by this particular event.
    let min = this.minPressure, max = this.maxPressure;
    for (const p of slice) {
      const v = Number.isFinite(p.pressure) ? clamp(p.pressure, 0.02, 1) : 0.35;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    if (!last) {
      this.minPressure = min;
      this.maxPressure = max;
    }
    return buildCalligraphyPaths(slice, brush, {
      paper: true, core: [start, end], entryTaper: !start,
      exitTaper: last, hasStylusPressure: max - min > 0.04
    });
  }

  resolve(points: Point[], brush: BrushConfig) {
    let start = this.bakedPaths.length ? 16 : 0;
    for (; this.scanned < points.length; this.scanned++) {
      if (this.replay(points, this.scanned)) continue;
      this.pending.push(points[this.scanned]);
      this.tail = undefined;
      // 96 settled intervals, 16 neighbours on each side, 32 left for the tip.
      if (this.pending.length - start > 128) {
        const end = start + 96;
        this.bakedPaths.push(...this.build(brush, start, end, false).paths);
        this.pending.splice(0, end - 16);
        start = 16;
      }
    }
    this.tail ??= this.build(brush, start, this.pending.length - 1, true);
    const { paths, outlineCount } = this.tail;
    return { bakedPaths: this.bakedPaths, tailPath: paths[0], tailParts: paths, outlineCount };
  }

  finish(points: Point[], brush: BrushConfig) {
    const { bakedPaths, tailParts, outlineCount } = this.resolve(points, brush);
    return { paths: bakedPaths.concat(tailParts), outlineCount };
  }
}

type CalligraphyCacheEntry = { pointCount: number; path: Path2D; paths?: Path2D[] };

export function drawCalligraphyStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  brush: BrushConfig,
  isComplete: boolean,
  strokePathCache: Map<string, { pointCount: number; path: Path2D }>,
  activeStrokeCache: ActiveStrokeCache | null
): number {
  if (stroke.points.length === 0) return 0;
  if (!isComplete && activeStrokeCache && stroke.points.length > 1) {
    const resolved = activeStrokeCache.resolve(stroke, brush);
    ctx.save();
    ctx.globalAlpha = brush.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush.kind);
    ctx.fillStyle = brush.color;
    for (const path of resolved.bakedPaths) ctx.fill(path);
    for (const path of resolved.tailParts ?? [resolved.tailPath]) ctx.fill(path);
    ctx.restore();
    return resolved.outlineCount;
  }

  if (stroke.points.length === 1) {
    ctx.save();
    ctx.globalAlpha = brush.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush.kind);
    ctx.fillStyle = brush.color;
    const p = clamp(Number.isFinite(stroke.points[0].pressure) ? stroke.points[0].pressure : 0.45, 0.05, 1);
    const scale = brush.pressure === "off" ? 1 : (brush.kind === "ballpoint" ? 0.85 + 0.25 * p : 0.55 + 0.72 * Math.pow(p, 0.8));
    ctx.beginPath();
    ctx.arc(stroke.points[0].x, stroke.points[0].y, (brush.size * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return 1;
  }

  const cached = strokePathCache.get(stroke.id) as CalligraphyCacheEntry | undefined;
  let paths: Path2D[];
  let outlineCount = 0;
  if (isComplete && cached?.pointCount === stroke.points.length) {
    paths = cached.paths ?? [cached.path];
  } else {
    const built = (isComplete && activeStrokeCache?.takeExact(stroke, brush)) ||
      (isPaperStroke(stroke.id) ? new PaperStrokePath().finish(stroke.points, brush)
        : buildCalligraphyPaths(stroke.points, brush, isComplete));
    paths = built.paths;
    outlineCount = built.outlineCount;
    if (isComplete) {
      if (strokePathCache.size >= 12000) {
        const oldest = strokePathCache.keys().next().value;
        if (oldest !== undefined) strokePathCache.delete(oldest);
      }
      const entry: CalligraphyCacheEntry = { pointCount: stroke.points.length, path: paths[0] ?? new Path2D(), paths };
      strokePathCache.set(stroke.id, entry);
    }
  }

  const composite = strokeCompositeOperation(brush.kind);
  const needsStateSave = brush.opacity < 0.999 || composite !== "source-over";
  if (needsStateSave) {
    ctx.save();
    ctx.globalAlpha = brush.opacity;
    ctx.globalCompositeOperation = composite;
  }
  ctx.fillStyle = brush.color;
  for (const path of paths) ctx.fill(path);
  if (needsStateSave) ctx.restore();
  return outlineCount;
}
