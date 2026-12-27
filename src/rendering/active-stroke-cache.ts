import { BrushConfig, Point, Stroke } from "../model/types";
import { buildCalligraphyPath, isCalligraphyBrush } from "./ink-engine";
import { getFoldedCapsuleGeometry, pressureOutline, smoothCenterline } from "./stroke-geometry";

export function centerlineToPath(points: Point[]): Path2D {
  const path = new Path2D();
  if (points.length === 0) return path;
  path.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    path.lineTo(points[1].x, points[1].y);
    return path;
  }
  for (let index = 0; index < points.length - 1; index++) {
    const before = points[Math.max(0, index - 1)];
    const current = points[index];
    const next = points[index + 1];
    const after = points[Math.min(points.length - 1, index + 2)];
    path.bezierCurveTo(
      current.x + (next.x - before.x) / 6,
      current.y + (next.y - before.y) / 6,
      next.x - (after.x - current.x) / 6,
      next.y - (after.y - current.y) / 6,
      next.x,
      next.y
    );
  }
  return path;
}

function appendFoldedCapsuleRange(path: Path2D, samples: readonly Point[], radii: readonly number[], indices: readonly number[]): void {
  for (let k = 0; k < indices.length; k++) {
    const idx = indices[k];
    const p = samples[idx];
    const r = radii[idx];
    if (r <= 0) continue;
    path.moveTo(p.x + r, p.y);
    path.arc(p.x, p.y, r, 0, Math.PI * 2, false);
    path.closePath();
  }
  for (let k = 0; k < indices.length - 1; k++) {
    const i0 = indices[k];
    const i1 = indices[k + 1];
    const p0 = samples[i0];
    const p1 = samples[i1];
    const r0 = radii[i0];
    const r1 = radii[i1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);
    if (dist > Math.abs(r1 - r0) + 1e-4) {
      const ux = dx / dist;
      const uy = dy / dist;
      const sinA = Math.max(-1, Math.min(1, (r0 - r1) / dist));
      const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
      const n1x = ux * sinA - uy * cosA;
      const n1y = uy * sinA + ux * cosA;
      const n2x = ux * sinA + uy * cosA;
      const n2y = uy * sinA - ux * cosA;
      path.moveTo(p0.x + n2x * r0, p0.y + n2y * r0);
      path.lineTo(p1.x + n2x * r1, p1.y + n2y * r1);
      path.lineTo(p1.x + n1x * r1, p1.y + n1y * r1);
      path.lineTo(p0.x + n1x * r0, p0.y + n1y * r0);
      path.closePath();
    }
  }
}

export function outlineToPath(points: Point[], allowFoldedCapsule = false): Path2D {
  const path = new Path2D();
  if (!points.length) return path;
  const capsule = allowFoldedCapsule ? getFoldedCapsuleGeometry(points) : undefined;
  if (capsule) {
    const { samples, radii } = capsule;
    const lastIdx = samples.length - 1;
    const kept: number[] = [];
    let i = 0;
    while (i < lastIdx) {
      kept.push(i);
      const r = radii[i];
      const step = Math.max(1, Math.min(4, Math.floor((r * 0.25) / 0.9)));
      i += step;
    }
    kept.push(lastIdx);

    const maxPerChunk = 180;
    if (kept.length <= maxPerChunk || typeof path.addPath !== "function") {
      appendFoldedCapsuleRange(path, samples, radii, kept);
      return path;
    }
    for (let start = 0; start < kept.length - 1; ) {
      const end = Math.min(kept.length - 1, start + maxPerChunk - 1);
      const chunk = new Path2D();
      appendFoldedCapsuleRange(chunk, samples, radii, kept.slice(start, end + 1));
      path.addPath(chunk);
      if (end >= kept.length - 1) break;
      start = end;
    }
    return path;
  }
  const last = points[points.length - 1];
  path.moveTo((last.x + points[0].x) / 2, (last.y + points[0].y) / 2);
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const next = points[(index + 1) % points.length];
    path.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  path.closePath();
  return path;
}

const COMMIT_MARGIN = 24;
const CHUNK_STEP = 64;
const OVERLAP = 20;

interface ActiveStrokeState {
  strokeId: string;
  committedEnd: number;
  bakedPaths: Path2D[];
  tailStart: number;
  tailLength: number;
  tailPath: Path2D;
  lastOutlineCount: number;
  scannedPressureCount: number;
  minPressure: number;
  maxPressure: number;
}

/**
 * Incremental Path2D cache for the live stroke being drawn.
 * Keeps per-frame geometry cost bounded to the recent tail instead of O(N) over the entire stroke.
 * Completed strokes still use the full-stroke exact path for pixel-identical rendering.
 */
export class ActiveStrokeCache {
  private state: ActiveStrokeState | null = null;

  resolve(stroke: Stroke, brush: BrushConfig): { bakedPaths: readonly Path2D[]; tailPath: Path2D; outlineCount: number } {
    const points = stroke.points;
    const calligraphy = isCalligraphyBrush(brush) && points.length > 1;
    const isOutline = calligraphy || (brush.kind !== "highlighter" && brush.pressure !== "off" && points.length > 1);
    if (!this.state || this.state.strokeId !== stroke.id || points.length < this.state.committedEnd) {
      this.state = {
        strokeId: stroke.id,
        committedEnd: 0,
        bakedPaths: [],
        tailStart: 0,
        tailLength: 0,
        tailPath: new Path2D(),
        lastOutlineCount: 0,
        scannedPressureCount: 0,
        minPressure: Number.POSITIVE_INFINITY,
        maxPressure: Number.NEGATIVE_INFINITY
      };
    }

    const state = this.state;
    if (points.length < state.scannedPressureCount) {
      state.scannedPressureCount = 0;
      state.minPressure = Number.POSITIVE_INFINITY;
      state.maxPressure = Number.NEGATIVE_INFINITY;
    }
    for (let i = state.scannedPressureCount; i < points.length; i++) {
      const rawP = points[i].pressure;
      const p = Number.isFinite(rawP) ? (rawP < 0.02 ? 0.02 : rawP > 1 ? 1 : rawP) : 0.35;
      if (p < state.minPressure) state.minPressure = p;
      if (p > state.maxPressure) state.maxPressure = p;
    }
    state.scannedPressureCount = points.length;
    const hasStylusPressure = state.maxPressure - state.minPressure > 0.04;
    const allowFoldedCapsule = brush.inkEngine === "classic";
    // Bake settled prefix chunks whenever enough points accumulate behind the tip.
    while (points.length - state.committedEnd >= CHUNK_STEP + COMMIT_MARGIN) {
      const chunkStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
      const chunkEnd = state.committedEnd + CHUNK_STEP + OVERLAP;
      const slice = points.slice(chunkStart, Math.min(points.length, chunkEnd));
      const path = calligraphy
        ? buildCalligraphyPath(slice, brush, { isComplete: false, entryTaper: chunkStart === 0, exitTaper: false, hasStylusPressure }).path
        : isOutline
          ? outlineToPath(pressureOutline(slice, brush.size, brush.pressure), allowFoldedCapsule)
          : centerlineToPath(smoothCenterline(slice));
      state.bakedPaths.push(path);
      state.committedEnd += CHUNK_STEP;
    }

    const tailStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
    if (state.tailStart !== tailStart || state.tailLength !== points.length - tailStart) {
      const tail = points.slice(tailStart);
      if (calligraphy) {
        const built = buildCalligraphyPath(tail, brush, { isComplete: false, entryTaper: tailStart === 0, exitTaper: true, hasStylusPressure });
        state.tailPath = built.path;
        state.lastOutlineCount = built.outlineCount;
      } else if (isOutline) {
        const outline = pressureOutline(tail, brush.size, brush.pressure);
        state.tailPath = outlineToPath(outline, allowFoldedCapsule);
        state.lastOutlineCount = outline.length;
      } else {
        const centerline = smoothCenterline(tail);
        state.tailPath = centerlineToPath(centerline);
        state.lastOutlineCount = centerline.length;
      }
      state.tailStart = tailStart;
      state.tailLength = tail.length;
    }

    return {
      bakedPaths: state.bakedPaths,
      tailPath: state.tailPath,
      outlineCount: state.lastOutlineCount
    };
  }

  invalidate(strokeId?: string): void {
    if (!strokeId || this.state?.strokeId === strokeId) {
      this.state = null;
    }
  }

  clear(): void {
    this.state = null;
  }
}
