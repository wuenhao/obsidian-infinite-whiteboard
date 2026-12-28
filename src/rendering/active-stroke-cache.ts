import { appendFoldedCapsules } from "./folded-capsules";
import { BrushConfig, Point, Stroke } from "../model/types";
import { isPaperStroke } from "./ink-version";
import { PaperStrokePath, buildCalligraphyPaths, calligraphySpacing, isCalligraphyBrush } from "./ink-engine";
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
      appendFoldedCapsules(path, samples, radii, kept);
      return path;
    }
    for (let start = 0; start < kept.length - 1; ) {
      const end = Math.min(kept.length - 1, start + maxPerChunk - 1);
      const chunk = new Path2D();
      appendFoldedCapsules(chunk, samples, radii, kept.slice(start, end + 1));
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
const EXACT_POINT_LIMIT = 2 * CHUNK_STEP;

interface ActiveStrokeState {
  strokeId: string;
  points: Point[];
  arcLength: number;
  paper?: PaperStrokePath;
  exact?: ReturnType<typeof buildCalligraphyPaths>;
  committedEnd: number;
  bakedPaths: Path2D[];
  tailStart: number;
  tailLength: number;
  tailPath: Path2D;
  tailParts?: Path2D[];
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

  resolve(stroke: Stroke, brush: BrushConfig): { bakedPaths: readonly Path2D[]; tailPath: Path2D; tailParts?: readonly Path2D[]; outlineCount: number } {
    const points = stroke.points;
    const calligraphy = isCalligraphyBrush(brush) && points.length > 1;
    const isOutline = calligraphy || (brush.kind !== "highlighter" && brush.pressure !== "off" && points.length > 1);
    if (!this.state || this.state.strokeId !== stroke.id || this.state.points !== points || points.length < this.state.scannedPressureCount) {
      this.state = {
        strokeId: stroke.id,
        points,
        arcLength: 0,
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
    if (calligraphy && isPaperStroke(stroke.id)) {
      state.scannedPressureCount = points.length;
      state.paper ??= new PaperStrokePath();
      return state.paper.resolve(points, brush);
    }
    for (let i = state.scannedPressureCount; i < points.length; i++) {
      if (calligraphy && i > 0 && i < EXACT_POINT_LIMIT) {
        state.arcLength += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      }
      const rawP = points[i].pressure;
      const p = Number.isFinite(rawP) ? (rawP < 0.02 ? 0.02 : rawP > 1 ? 1 : rawP) : 0.35;
      if (p < state.minPressure) state.minPressure = p;
      if (p > state.maxPressure) state.maxPressure = p;
    }
    state.scannedPressureCount = points.length;
    // Use the final pressure detection, taper and path partition for ordinary handwriting.
    // Limit both raw input and estimated resampling work before switching to chunks.
    if (calligraphy && points.length <= EXACT_POINT_LIMIT && points.length + state.arcLength / calligraphySpacing(brush.size) <= 768) {
      if (!state.exact || state.tailLength !== points.length) {
        state.exact = buildCalligraphyPaths(points, brush);
        state.tailLength = points.length;
      }
      const { paths, outlineCount } = state.exact;
      return { bakedPaths: state.bakedPaths, tailPath: paths[0], tailParts: paths, outlineCount };
    }
    state.exact = undefined;
    const hasStylusPressure = state.maxPressure - state.minPressure > 0.04;
    const allowFoldedCapsule = brush.inkEngine === "classic";
    // Bake settled prefix chunks whenever enough points accumulate behind the tip.
    while (points.length - state.committedEnd >= CHUNK_STEP + COMMIT_MARGIN) {
      const chunkStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
      const chunkEnd = state.committedEnd + CHUNK_STEP + OVERLAP;
      const slice = points.slice(chunkStart, Math.min(points.length, chunkEnd));
      if (calligraphy) {
        // Apply the same capsule budget as static ink on sparse, high-speed folds.
        const { paths } = buildCalligraphyPaths(slice, brush, { entryTaper: chunkStart === 0, exitTaper: false, hasStylusPressure });
        for (const path of paths) state.bakedPaths.push(path);
      } else {
        state.bakedPaths.push(isOutline
          ? outlineToPath(pressureOutline(slice, brush.size, brush.pressure), allowFoldedCapsule)
          : centerlineToPath(smoothCenterline(slice)));
      }
      state.committedEnd += CHUNK_STEP;
    }

    const tailStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
    if (state.tailStart !== tailStart || state.tailLength !== points.length - tailStart) {
      const tail = points.slice(tailStart);
      if (calligraphy) {
        const built = buildCalligraphyPaths(tail, brush, tailStart ? { entryTaper: false, hasStylusPressure } : true);
        state.tailParts = built.paths;
        state.tailPath = built.paths[0];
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
      tailParts: state.tailParts,
      outlineCount: state.lastOutlineCount
    };
  }

  // Only the just-finished, append-only stroke can promote its live geometry.
  takeExact(stroke: Stroke, brush?: BrushConfig): ReturnType<typeof buildCalligraphyPaths> | undefined {
    const state = this.state;
    if (!state || state.strokeId !== stroke.id) return;
    this.state = null;
    if (state.points !== stroke.points || stroke.points.length < state.scannedPressureCount) return;
    if (state.paper && brush) return state.paper.finish(stroke.points, brush);
    return state.tailLength === stroke.points.length ? state.exact : undefined;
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

// Live points are append-only. A snapped preview or another stroke has a different array.
export class LiveStrokeBounds {
  private points: Point[] | null = null;
  private count = 0;
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  private reachSq = 0;

  clear(): void {
    this.points = null;
    this.count = this.reachSq = 0;
    this.minX = this.minY = Infinity;
    this.maxX = this.maxY = -Infinity;
  }

  private update(points: Point[]): void {
    if (this.points !== points || points.length < this.count) {
      this.clear();
      this.points = points;
    }
    for (; this.count < points.length; this.count++) {
      const { x, y } = points[this.count];
      this.minX = Math.min(x, this.minX);
      this.minY = Math.min(y, this.minY);
      this.maxX = Math.max(x, this.maxX);
      this.maxY = Math.max(y, this.maxY);
      this.reachSq = Math.max(this.reachSq, (x - points[0].x) ** 2 + (y - points[0].y) ** 2);
    }
  }

  moved(points: Point[], distance: number): boolean {
    this.update(points);
    return this.reachSq > distance * distance;
  }

  bounds(stroke: Stroke) {
    this.update(stroke.points);
    // Smoothed knots stay inside the sample box. Allow cubic overshoot on sparse
    // fast turns as well as the full pressure radius, in world units at any zoom.
    const w = this.maxX - this.minX;
    const h = this.maxY - this.minY;
    const diagonal = Math.hypot(w, h);
    const size = Math.max(0.5, stroke.brush?.size ?? stroke.size);
    // Centripetal tangent contribution per axis <= sqrt(axis span * diagonal).
    // The two Hermite tangent weights sum in magnitude to t(1-t) <= 1/4.
    const padX = size + Math.sqrt(w * diagonal) / 4;
    const padY = size + Math.sqrt(h * diagonal) / 4;
    return { minX: this.minX - padX, minY: this.minY - padY, maxX: this.maxX + padX, maxY: this.maxY + padY };
  }
}
