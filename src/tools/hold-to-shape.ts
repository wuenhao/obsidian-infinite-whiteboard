import { Point } from "../model/types";

export type RecognizedShapeKind = "line" | "arrow" | "rectangle" | "ellipse";

export interface RecognizedShape {
  kind: RecognizedShapeKind;
  points: Point[];
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointToSegmentDist(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function pathLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

function medianPressure(points: readonly Point[]): number {
  const sorted = points.map(p => p.pressure).sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0.5;
}

function sampleSegment(
  start: { x: number; y: number },
  end: { x: number; y: number },
  pressure: number,
  baseTime: number,
  stepTime: number,
  minSteps = 2
): Point[] {
  const len = dist(start, end);
  const steps = Math.max(minSteps, Math.min(48, Math.ceil(len / 8)));
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
      pressure,
      time: baseTime + i * stepTime
    });
  }
  return out;
}

function rdpSimplify(points: readonly Point[], epsilon: number): Point[] {
  if (points.length <= 2) return [...points];
  let maxDist = 0;
  let splitIndex = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIndex = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, splitIndex + 1), epsilon);
    const right = rdpSimplify(points.slice(splitIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function tryLine(points: readonly Point[], pressure: number): RecognizedShape | null {
  const start = points[0];
  const end = points[points.length - 1];
  const chord = dist(start, end);
  if (chord < 24) return null;
  const totalLen = pathLength(points);
  if (totalLen > chord * 1.28) return null;
  const maxAllowed = Math.max(10, chord * 0.10);
  const meanAllowed = Math.max(6, chord * 0.055);
  let sum = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], start, end);
    if (d > maxAllowed) return null;
    sum += d;
  }
  if (points.length > 2 && sum / (points.length - 2) > meanAllowed) return null;
  return {
    kind: "line",
    points: sampleSegment(start, end, pressure, points[0].time, 12, 3)
  };
}

function tryArrow(points: readonly Point[], pressure: number): RecognizedShape | null {
  const totalLen = pathLength(points);
  if (totalLen < 36) return null;
  const simplified = rdpSimplify(points, Math.max(6, totalLen * 0.035));
  if (simplified.length === 4 || simplified.length === 5) {
    const shaftStart = simplified[0];
    const tip = simplified[1];
    const wing1 = simplified[2];
    const shaftLen = dist(shaftStart, tip);
    if (shaftLen < 24) return null;
    const dx = (tip.x - shaftStart.x) / shaftLen;
    const dy = (tip.y - shaftStart.y) / shaftLen;
    const backLen = dist(tip, wing1);
    if (backLen < 8 || backLen > shaftLen * 0.55) return null;
    // Wing must point backward relative to the shaft direction.
    const dot = ((wing1.x - tip.x) * dx + (wing1.y - tip.y) * dy) / backLen;
    if (dot > -0.25 || dot < -0.96) return null;
    const headLen = Math.min(28, Math.max(12, shaftLen * 0.16));
    const spread = Math.PI / 6;
    const baseAngle = Math.atan2(-dy, -dx);
    const pLeft = { x: tip.x + Math.cos(baseAngle + spread) * headLen, y: tip.y + Math.sin(baseAngle + spread) * headLen };
    const pRight = { x: tip.x + Math.cos(baseAngle - spread) * headLen, y: tip.y + Math.sin(baseAngle - spread) * headLen };
    const t0 = points[0].time;
    const shaft = sampleSegment(shaftStart, tip, pressure, t0, 10, 3);
    const leftWing = sampleSegment(tip, pLeft, pressure, shaft[shaft.length - 1].time, 10, 2);
    const backTip = sampleSegment(pLeft, tip, pressure, leftWing[leftWing.length - 1].time, 10, 2);
    const rightWing = sampleSegment(tip, pRight, pressure, backTip[backTip.length - 1].time, 10, 2);
    return {
      kind: "arrow",
      points: [...shaft, ...leftWing.slice(1), ...backTip.slice(1), ...rightWing.slice(1)]
    };
  }
  return null;
}

function tryRectangle(points: readonly Point[], bounds: { minX: number; minY: number; maxX: number; maxY: number }, pressure: number): RecognizedShape | null {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w < 20 || h < 20) return null;
  const diag = Math.hypot(w, h);
  const perimeter = pathLength(points);
  if (dist(points[0], points[points.length - 1]) > Math.max(24, diag * 0.35)) return null;
  const expectedPerim = 2 * (w + h);
  if (perimeter < expectedPerim * 0.72 || perimeter > expectedPerim * 1.38) return null;

  const eps = Math.max(6, diag * 0.06);
  const simplified = rdpSimplify(points, eps);
  // Closed rectangle simplifies to 5 points (start == end) or 4 corners if slightly open.
  const corners = simplified.length >= 4 && simplified.length <= 6 ? simplified : null;
  if (!corners) return null;
  // Verify points stay close to the axis-aligned bounding box edges.
  const tolerance = Math.max(10, Math.min(w, h) * 0.16);
  let edgeErrorSum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const d = Math.min(
      Math.abs(p.x - bounds.minX),
      Math.abs(p.x - bounds.maxX),
      Math.abs(p.y - bounds.minY),
      Math.abs(p.y - bounds.maxY)
    );
    if (d > tolerance * 1.6) return null;
    edgeErrorSum += d;
  }
  if (edgeErrorSum / points.length > tolerance * 0.7) return null;

  const rectCorners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.minY }
  ];
  const out: Point[] = [];
  let t = points[0].time;
  for (let i = 0; i < 4; i++) {
    const seg = sampleSegment(rectCorners[i], rectCorners[i + 1], pressure, t, 8, 3);
    if (i > 0) out.push(...seg.slice(1));
    else out.push(...seg);
    t = seg[seg.length - 1].time;
  }
  return { kind: "rectangle", points: out };
}

function tryEllipse(points: readonly Point[], bounds: { minX: number; minY: number; maxX: number; maxY: number }, pressure: number): RecognizedShape | null {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w < 18 || h < 18) return null;
  const diag = Math.hypot(w, h);
  if (dist(points[0], points[points.length - 1]) > Math.max(24, diag * 0.35)) return null;

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const aspect = w / h;
  const isCircle = aspect >= 0.8 && aspect <= 1.25;
  const rx = isCircle ? (w + h) / 4 : w / 2;
  const ry = isCircle ? (w + h) / 4 : h / 2;

  let errorSum = 0;
  let maxError = 0;
  for (let i = 0; i < points.length; i++) {
    const nx = (points[i].x - cx) / rx;
    const ny = (points[i].y - cy) / ry;
    const err = Math.abs(Math.hypot(nx, ny) - 1);
    errorSum += err;
    if (err > maxError) maxError = err;
  }
  const meanError = errorSum / points.length;
  if (meanError > 0.14 || maxError > 0.38) return null;

  const approxPerimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const drawn = pathLength(points);
  if (drawn < approxPerimeter * 0.7 || drawn > approxPerimeter * 1.45) return null;

  const steps = Math.max(28, Math.min(72, Math.round(approxPerimeter / 8)));
  const out: Point[] = [];
  const startAngle = Math.atan2((points[0].y - cy) / ry, (points[0].x - cx) / rx);
  for (let i = 0; i <= steps; i++) {
    const angle = startAngle + (Math.PI * 2 * i) / steps;
    out.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
      pressure,
      time: points[0].time + i * 8
    });
  }
  return { kind: "ellipse", points: out };
}

/**
 * Pure geometric recognizer for Hold-to-Shape snapping.
 * Returns clean regular Stroke points so output stays 100% schema v5 compatible.
 */
export function recognizeHoldShape(points: readonly Point[]): RecognizedShape | null {
  if (points.length < 6) return null;
  const totalLen = pathLength(points);
  if (totalLen < 24) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const bounds = { minX, minY, maxX, maxY };
  const pressure = medianPressure(points);

  return tryLine(points, pressure)
    ?? tryArrow(points, pressure)
    ?? tryRectangle(points, bounds, pressure)
    ?? tryEllipse(points, bounds, pressure);
}
