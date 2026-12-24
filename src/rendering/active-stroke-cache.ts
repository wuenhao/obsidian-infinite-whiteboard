import { BrushConfig, Point, Stroke } from "../model/types";
import { pressureOutline, smoothCenterline } from "./stroke-geometry";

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

export function outlineToPath(points: Point[]): Path2D {
  const path = new Path2D();
  if (!points.length) return path;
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
    const isOutline = brush.kind !== "highlighter" && brush.pressure !== "off" && points.length > 1;
    if (!this.state || this.state.strokeId !== stroke.id || points.length < this.state.committedEnd) {
      this.state = {
        strokeId: stroke.id,
        committedEnd: 0,
        bakedPaths: [],
        tailStart: 0,
        tailLength: 0,
        tailPath: new Path2D(),
        lastOutlineCount: 0
      };
    }

    const state = this.state;
    // Bake settled prefix chunks whenever enough points accumulate behind the tip.
    while (points.length - state.committedEnd >= CHUNK_STEP + COMMIT_MARGIN) {
      const chunkStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
      const chunkEnd = state.committedEnd + CHUNK_STEP + OVERLAP;
      const slice = points.slice(chunkStart, Math.min(points.length, chunkEnd));
      const path = isOutline
        ? outlineToPath(pressureOutline(slice, brush.size, brush.pressure))
        : centerlineToPath(smoothCenterline(slice));
      state.bakedPaths.push(path);
      state.committedEnd += CHUNK_STEP;
    }

    const tailStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
    if (state.tailStart !== tailStart || state.tailLength !== points.length - tailStart) {
      const tail = points.slice(tailStart);
      if (isOutline) {
        const outline = pressureOutline(tail, brush.size, brush.pressure);
        state.tailPath = outlineToPath(outline);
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
