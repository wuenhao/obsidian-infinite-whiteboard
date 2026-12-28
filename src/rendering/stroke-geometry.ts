import { Point, PressureMode } from "../model/types";

export function pressureScale(pressure: number, mode: PressureMode): number {
  const normalized = Math.min(1, Math.max(0.05, pressure));
  if (mode === "off") return 1;
  if (mode === "soft") return 0.82 + 0.36 * normalized;
  if (mode === "standard") return 0.62 + 0.78 * normalized;
  return Math.min(1.67, 0.42 + 1.25 * Math.pow(normalized, 0.72));
}

export function smoothCenterline(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const smoothed = points.map((point) => ({ ...point }));
  for (let index = 1; index < smoothed.length - 1; index++) {
    smoothed[index].x = smoothed[index - 1].x * 0.28 + points[index].x * 0.5 + points[index + 1].x * 0.22;
    smoothed[index].y = smoothed[index - 1].y * 0.28 + points[index].y * 0.5 + points[index + 1].y * 0.22;
  }
  for (let index = smoothed.length - 2; index > 0; index--) {
    smoothed[index].x = smoothed[index].x * 0.78 + smoothed[index + 1].x * 0.22;
    smoothed[index].y = smoothed[index].y * 0.78 + smoothed[index + 1].y * 0.22;
  }
  return smoothed;
}

export function stabilizePressure(values: number[], mode: PressureMode): number[] {
  const len = values.length;
  const normalized = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    const value = values[i];
    normalized[i] = Number.isFinite(value) && value > 0
      ? Math.min(1, Math.max(0.05, value))
      : (i > 0 ? normalized[i - 1] : 0.35);
  }
  const result = new Array<number>(len);
  for (let index = 0; index < len; index++) {
    let total = 0;
    let weightTotal = 0;
    for (let offset = -6; offset <= 6; offset++) {
      const sampleIndex = Math.min(len - 1, Math.max(0, index + offset));
      const weight = 7 - Math.abs(offset);
      total += normalized[sampleIndex] * weight;
      weightTotal += weight;
    }
    result[index] = total / weightTotal;
  }
  const maxDelta = mode === "soft" ? 0.012 : mode === "strong" ? 0.03 : 0.02;
  for (let index = 1; index < len; index++) {
    const delta = Math.max(-maxDelta, Math.min(maxDelta, result[index] - result[index - 1]));
    result[index] = result[index - 1] + delta;
  }
  return result;
}

const MAX_CLASSIC_RESAMPLE_SAMPLES = 200_000;

export function resampleCenterline(points: Point[], spacing: number): Point[] {
  const filtered: Point[] = [];
  for (const point of points) {
    const previous = filtered[filtered.length - 1];
    if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.28) filtered.push(point);
  }
  const finalPoint = points[points.length - 1];
  if (finalPoint && filtered[filtered.length - 1] !== finalPoint) filtered.push(finalPoint);
  if (filtered.length < 2) return smoothCenterline(filtered);

  const budget = MAX_CLASSIC_RESAMPLE_SAMPLES - 1;
  const safeSpacing = Math.max(0.01, spacing);
  let sourcePoints: Point[] = filtered;
  let reduced = false;
  if (filtered.length - 1 > budget) {
    reduced = true;
    const strided: Point[] = new Array(budget + 1);
    const stride = (filtered.length - 1) / budget;
    for (let i = 0; i < budget; i++) {
      strided[i] = filtered[Math.min(filtered.length - 1, Math.round(i * stride))];
    }
    strided[budget] = filtered[filtered.length - 1];
    sourcePoints = strided;
  }

  const base = smoothCenterline(sourcePoints);
  if (base.length < 2) return base;
  let totalLen = 0;
  let estimatedSteps = 0;
  for (let index = 0; index < base.length - 1; index++) {
    const segLen = Math.hypot(base[index + 1].x - base[index].x, base[index + 1].y - base[index].y);
    totalLen += segLen;
    if (!Number.isFinite(totalLen)) break;
    estimatedSteps += Math.max(1, Math.ceil(segLen / safeSpacing));
  }

  const reserveRemaining = reduced || !Number.isFinite(totalLen) || estimatedSteps > budget;
  const effectiveSpacing = !Number.isFinite(totalLen)
    ? Infinity
    : reserveRemaining
      ? Math.max(safeSpacing, totalLen / Math.max(1, budget - (base.length - 1)))
      : spacing;

  const result: Point[] = [];
  for (let index = 0; index < base.length - 1; index++) {
    const p0 = base[Math.max(0, index - 1)];
    const p1 = base[index];
    const p2 = base[index + 1];
    const p3 = base[Math.min(base.length - 1, index + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rawSteps = Number.isFinite(segLen) && Number.isFinite(effectiveSpacing)
      ? Math.max(1, Math.ceil(segLen / effectiveSpacing))
      : 1;
    let steps: number;
    if (reserveRemaining) {
      const remainingSegs = base.length - 1 - index;
      const remainingBudget = budget - result.length;
      steps = Math.max(1, Math.min(rawSteps, Math.max(1, remainingBudget - (remainingSegs - 1))));
    } else {
      steps = Math.max(1, Math.min(MAX_CLASSIC_RESAMPLE_SAMPLES, rawSteps));
    }
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      result.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        pressure: p1.pressure + (p2.pressure - p1.pressure) * t,
        time: p1.time + (p2.time - p1.time) * t
      });
    }
  }
  result.push({ ...base[base.length - 1] });
  return result;
}

export interface StrokeCapsuleGeometry {
  samples: readonly Point[];
  radii: readonly number[];
}

const foldedCapsuleMap = new WeakMap<Point[], StrokeCapsuleGeometry>();

/**
 * Returns centerline capsule geometry when `pressureOutline` detected
 * inner-edge self-folding (e.g. thick brush on tight bends), so path
 * builders can emit a crack-free clockwise union with identical winding.
 */
export function getFoldedCapsuleGeometry(outline: Point[]): StrokeCapsuleGeometry | undefined {
  return foldedCapsuleMap.get(outline);
}

export function pressureOutline(points: Point[], size: number, mode: PressureMode): Point[] {
  const samples = resampleCenterline(points, 0.9);
  const n = samples.length;
  if (n < 2) return samples;
  const rawPressures = new Array<number>(n);
  for (let i = 0; i < n; i++) rawPressures[i] = samples[i].pressure;
  const pressures = stabilizePressure(rawPressures, mode);
  const left = new Array<Point>(n);
  const right = new Array<Point>(n);
  const radii = new Array<number>(n);
  for (let index = 0; index < n; index++) {
    const before = samples[index > 0 ? index - 1 : 0];
    const after = samples[index < n - 1 ? index + 1 : n - 1];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.max(0.0001, Math.hypot(dx, dy));
    const nx = -dy / length;
    const ny = dx / length;
    const radius = size * pressureScale(pressures[index], mode) / 2;
    const s = samples[index];
    radii[index] = radius;
    left[index] = { x: s.x + nx * radius, y: s.y + ny * radius, pressure: s.pressure, time: s.time };
    right[index] = { x: s.x - nx * radius, y: s.y - ny * radius, pressure: s.pressure, time: s.time };
  }
  let hasFold = false;
  for (let index = 0; index < samples.length - 1; index++) {
    const cx = samples[index + 1].x - samples[index].x;
    const cy = samples[index + 1].y - samples[index].y;
    if (cx * cx + cy * cy < 1e-8) continue;
    const lx = left[index + 1].x - left[index].x;
    const ly = left[index + 1].y - left[index].y;
    const rx = right[index + 1].x - right[index].x;
    const ry = right[index + 1].y - right[index].y;
    if (lx * cx + ly * cy < 0 || rx * cx + ry * cy < 0) {
      hasFold = true;
      break;
    }
  }
  const outline: Point[] = [...left];
  const capSteps = 8;
  const end = samples[samples.length - 1];
  const endBefore = samples[samples.length - 2];
  const endAngle = Math.atan2(end.y - endBefore.y, end.x - endBefore.x);
  const endRadius = size * pressureScale(pressures[pressures.length - 1], mode) / 2;
  for (let step = 1; step <= capSteps; step++) {
    const angle = endAngle + Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...end, x: end.x + Math.cos(angle) * endRadius, y: end.y + Math.sin(angle) * endRadius });
  }
  for (let index = right.length - 2; index >= 0; index--) outline.push(right[index]);
  const start = samples[0];
  const startAfter = samples[1];
  const startAngle = Math.atan2(startAfter.y - start.y, startAfter.x - start.x);
  const startRadius = size * pressureScale(pressures[0], mode) / 2;
  for (let step = 1; step <= capSteps; step++) {
    const angle = startAngle - Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...start, x: start.x + Math.cos(angle) * startRadius, y: start.y + Math.sin(angle) * startRadius });
  }
  if (hasFold) foldedCapsuleMap.set(outline, { samples, radii });
  return outline;
}
