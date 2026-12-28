import { deepClone } from "../model/clone";
import { BoardElement, Point, ScreenPoint, Stroke } from "../model/types";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { Bounds, boundsIntersect, elementBounds } from "../selection/geometry";
import { eraseStrokeAt, eraseWholeStrokeAt } from "./stroke-eraser";
import { recognizeHoldShape, RecognizedShape } from "./hold-to-shape";

export function eraseStrokeSamplesBatch(
  elements: readonly BoardElement[],
  samples: readonly ScreenPoint[],
  radius: number,
  wholeMode: boolean,
  spatialIndex: ElementSpatialIndex,
  strokePathCache: Map<string, { pointCount: number; path: Path2D }>,
  makeFragmentId: () => string,
  outDirtyBounds?: { bounds: Bounds | null }
): BoardElement[] | null {
  if (!samples.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  const queryBounds = {
    minX: minX - radius,
    minY: minY - radius,
    maxX: maxX + radius,
    maxY: maxY + radius
  };
  const candidates = spatialIndex.query(elements, queryBounds);
  const strokeCandidates = candidates.filter((element): element is Stroke => element.type === "stroke" && !element.locked);
  if (!strokeCandidates.length) return null;

  const replacements = new Map<string, Stroke[]>();
  let dirtyBounds: Bounds | null = null;
  for (const stroke of strokeCandidates) {
    const strokeBounds = spatialIndex.boundsOf(stroke.id);
    if (strokeBounds && !boundsIntersect(strokeBounds, queryBounds)) continue;
    let currentFragments: Stroke[] = [stroke];
    let elementChanged = false;
    for (const sample of samples) {
      if (!currentFragments.length) break;
      const updatedFragments: Stroke[] = [];
      for (const fragment of currentFragments) {
        const result = wholeMode
          ? eraseWholeStrokeAt(fragment, sample, radius)
          : eraseStrokeAt(fragment, sample, radius, makeFragmentId);
        if (result.changed) elementChanged = true;
        for (const out of result.fragments) updatedFragments.push(out);
      }
      currentFragments = updatedFragments;
    }
    if (elementChanged) {
      replacements.set(stroke.id, currentFragments);
      if (outDirtyBounds) {
        const b = strokeBounds ?? elementBounds(stroke);
        const pad = (stroke.brush?.size ?? stroke.size) + 4;
        if (!dirtyBounds) {
          dirtyBounds = { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
        } else {
          if (b.minX - pad < dirtyBounds.minX) dirtyBounds.minX = b.minX - pad;
          if (b.minY - pad < dirtyBounds.minY) dirtyBounds.minY = b.minY - pad;
          if (b.maxX + pad > dirtyBounds.maxX) dirtyBounds.maxX = b.maxX + pad;
          if (b.maxY + pad > dirtyBounds.maxY) dirtyBounds.maxY = b.maxY + pad;
        }
      }
    }
  }
  if (replacements.size === 0) return null;
  if (outDirtyBounds) outDirtyBounds.bounds = dirtyBounds;

  for (const [id, fragments] of replacements) {
    spatialIndex.replace(id, fragments);
    strokePathCache.delete(id);
  }
  const nextElements: BoardElement[] = [];
  for (const element of elements) {
    const updated = replacements.get(element.id);
    if (!updated) {
      nextElements.push(element);
    } else {
      for (const fragment of updated) nextElements.push(fragment);
    }
  }
  return nextElements;
}

export function applyIncrementalIndexAndCacheDiff(
  previous: readonly BoardElement[],
  updated: readonly BoardElement[],
  spatialIndex: ElementSpatialIndex,
  strokePathCache: Map<string, { pointCount: number; path: Path2D }>
): void {
  const prevMap = new Map<string, { index: number; element: BoardElement }>();
  for (let i = 0; i < previous.length; i++) prevMap.set(previous[i].id, { index: i, element: previous[i] });
  const nextIds = new Set<string>();
  const toUpsert: BoardElement[] = [];
  const toRemove: string[] = [];
  let orderChanged = false;
  let sawNew = false;
  let lastPrevIndex = -1;

  for (let i = 0; i < updated.length; i++) {
    const element = updated[i];
    nextIds.add(element.id);
    const prev = prevMap.get(element.id);
    if (!prev) {
      sawNew = true;
      toUpsert.push(element);
      strokePathCache.delete(element.id);
    } else {
      if (sawNew || prev.index < lastPrevIndex) orderChanged = true;
      else lastPrevIndex = prev.index;
      if (prev.element !== element) {
        toUpsert.push(element);
        strokePathCache.delete(element.id);
      }
    }
  }
  for (const prev of previous) {
    if (!nextIds.has(prev.id)) {
      toRemove.push(prev.id);
      strokePathCache.delete(prev.id);
    }
  }

  const totalChanges = toUpsert.length + toRemove.length;
  if (orderChanged || totalChanges > Math.max(64, updated.length * 0.25)) {
    spatialIndex.rebuild(updated);
  } else {
    for (const id of toRemove) spatialIndex.remove(id);
    for (const element of toUpsert) spatialIndex.upsert(element);
  }
}

const HOLD_DELAY_MS = 450;
const STILLNESS_RADIUS_PX = 10;

export interface HoldShapePreview {
  strokeId: string;
  kind: RecognizedShape["kind"];
  points: Point[];
  anchor: ScreenPoint;
}

export function buildSnappedStroke(rawStroke: Stroke, preview: HoldShapePreview, updatedAt = new Date().toISOString()): Stroke {
  const nextBrush = rawStroke.brush ? deepClone(rawStroke.brush) : undefined;
  if (nextBrush?.inkEngine === "calligraphy") {
    nextBrush.taper = 0;
    nextBrush.stabilization = 0;
  }
  return {
    ...rawStroke,
    brush: nextBrush,
    points: preview.points.map((p) => ({ ...p })),
    updatedAt
  };
}

export class HoldToShapeScheduler {
  private timer = 0;
  private anchor: ScreenPoint | null = null;
  private strokeId: string | null = null;
  private lastMovedAt = 0;
  private preview: HoldShapePreview | null = null;
  private rejectedCount = 0;
  private previewStroke: Stroke | null = null;

  clear(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
    this.lastMovedAt = 0;
    this.rejectedCount = 0;
    this.preview = null;
    this.previewStroke = null;
  }

  isSnapped(strokeId: string): boolean {
    return this.preview?.strokeId === strokeId;
  }

  getPreview(strokeId: string): HoldShapePreview | null {
    return this.preview?.strokeId === strokeId ? this.preview : null;
  }

  displayStroke(raw: Stroke): Stroke {
    const preview = this.getPreview(raw.id);
    if (!preview) return raw;
    return this.previewStroke ??= buildSnappedStroke(raw, preview, raw.updatedAt);
  }

  consumeActivePreview(): HoldShapePreview | null {
    if (!this.preview) return null;
    const active = this.preview;
    this.clear();
    return active;
  }

  shouldCancelPreview(strokeId: string, worldPoint: ScreenPoint, zoom: number): boolean {
    if (this.preview?.strokeId !== strokeId) return false;
    const cancelRadius = (STILLNESS_RADIUS_PX * 1.5) / Math.max(0.1, zoom);
    return Math.hypot(worldPoint.x - this.preview.anchor.x, worldPoint.y - this.preview.anchor.y) > cancelRadius;
  }

  cancelPreview(strokeId: string, nextAnchor?: ScreenPoint): boolean {
    if (this.preview?.strokeId !== strokeId) return false;
    if (this.timer) {
      window.clearTimeout(this.timer);
      this.timer = 0;
    }
    this.preview = null;
    this.previewStroke = null;
    this.anchor = nextAnchor ? { x: nextAnchor.x, y: nextAnchor.y } : null;
    this.lastMovedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    return true;
  }

  setAnchor(strokeId: string, point: ScreenPoint): void {
    this.clear();
    this.strokeId = strokeId;
    this.anchor = { x: point.x, y: point.y };
    this.lastMovedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  schedule(
    stroke: Stroke,
    zoom: number,
    isEnabled: () => boolean,
    isStillActive: (target: Stroke) => boolean,
    onSnapped: (target: Stroke) => void
  ): void {
    if (!isEnabled() || stroke.points.length < 6 || this.preview?.strokeId === stroke.id) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const latest = stroke.points[stroke.points.length - 1];
    if (this.strokeId !== stroke.id) {
      this.setAnchor(stroke.id, latest);
    }
    const stillnessRadius = STILLNESS_RADIUS_PX / Math.max(0.1, zoom);
    if (!this.anchor || Math.hypot(latest.x - this.anchor.x, latest.y - this.anchor.y) > stillnessRadius) {
      this.anchor = { x: latest.x, y: latest.y };
      this.lastMovedAt = now;
    }
    if (this.timer || stroke.points.length === this.rejectedCount) return;
    this.armTimer(Math.max(40, HOLD_DELAY_MS - (now - this.lastMovedAt)), stroke, isEnabled, isStillActive, onSnapped);
  }

  private armTimer(
    delayMs: number,
    stroke: Stroke,
    isEnabled: () => boolean,
    isStillActive: (target: Stroke) => boolean,
    onSnapped: (target: Stroke) => void
  ): void {
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      if (!isEnabled() || !isStillActive(stroke) || this.preview?.strokeId === stroke.id) return;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const elapsed = now - this.lastMovedAt;
      if (elapsed < HOLD_DELAY_MS - 15) {
        this.armTimer(Math.max(30, HOLD_DELAY_MS - elapsed), stroke, isEnabled, isStillActive, onSnapped);
        return;
      }
      const recognized = recognizeHoldShape(stroke.points);
      if (!recognized) {
        this.rejectedCount = stroke.points.length;
        return;
      }
      const latest = stroke.points[stroke.points.length - 1];
      this.preview = {
        strokeId: stroke.id,
        kind: recognized.kind,
        points: recognized.points,
        anchor: this.anchor ? { ...this.anchor } : { x: latest.x, y: latest.y }
      };
      onSnapped(stroke);
    }, delayMs);
  }
}
