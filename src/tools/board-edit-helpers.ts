import { BoardElement, ScreenPoint, Stroke } from "../model/types";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { eraseStrokeAt, eraseWholeStrokeAt } from "./stroke-eraser";
import { recognizeHoldShape } from "./hold-to-shape";

export function eraseStrokeSamplesBatch(
  elements: readonly BoardElement[],
  samples: readonly ScreenPoint[],
  radius: number,
  wholeMode: boolean,
  spatialIndex: ElementSpatialIndex,
  strokePathCache: Map<string, { pointCount: number; path: Path2D }>,
  makeFragmentId: () => string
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
  const candidates = spatialIndex.query(elements, {
    minX: minX - radius,
    minY: minY - radius,
    maxX: maxX + radius,
    maxY: maxY + radius
  });
  const candidateIds = new Set(candidates.filter((element) => element.type === "stroke" && !element.locked).map((element) => element.id));
  if (!candidateIds.size) return null;

  let changed = false;
  const nextElements: BoardElement[] = [];
  for (const element of elements) {
    if (element.type !== "stroke" || !candidateIds.has(element.id)) {
      nextElements.push(element);
      continue;
    }
    let currentFragments: Stroke[] = [element];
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
    if (!elementChanged) {
      nextElements.push(element);
      continue;
    }
    changed = true;
    spatialIndex.replace(element.id, currentFragments);
    strokePathCache.delete(element.id);
    for (const fragment of currentFragments) nextElements.push(fragment);
  }
  return changed ? nextElements : null;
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
  let lastPrevIndex = -1;

  for (let i = 0; i < updated.length; i++) {
    const element = updated[i];
    nextIds.add(element.id);
    const prev = prevMap.get(element.id);
    if (!prev) {
      toUpsert.push(element);
      strokePathCache.delete(element.id);
    } else {
      if (prev.index < lastPrevIndex) orderChanged = true;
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

export class HoldToShapeScheduler {
  private timer = 0;
  private anchor: ScreenPoint | null = null;
  private strokeId: string | null = null;
  private lastMovedAt = 0;
  private snappedStrokeId: string | null = null;

  clear(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
    this.lastMovedAt = 0;
    this.snappedStrokeId = null;
  }

  isSnapped(strokeId: string): boolean {
    return this.snappedStrokeId === strokeId;
  }

  setAnchor(strokeId: string, point: ScreenPoint): void {
    this.strokeId = strokeId;
    this.anchor = { x: point.x, y: point.y };
    this.lastMovedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.snappedStrokeId = null;
  }

  schedule(
    stroke: Stroke,
    zoom: number,
    isEnabled: () => boolean,
    isStillActive: (target: Stroke) => boolean,
    onSnapped: (target: Stroke) => void
  ): void {
    if (!isEnabled() || stroke.points.length < 6 || this.snappedStrokeId === stroke.id) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const latest = stroke.points[stroke.points.length - 1];
    if (this.strokeId !== stroke.id) {
      this.strokeId = stroke.id;
      this.anchor = { x: latest.x, y: latest.y };
      this.lastMovedAt = now;
      this.snappedStrokeId = null;
    }
    const stillnessRadius = STILLNESS_RADIUS_PX / Math.max(0.1, zoom);
    if (!this.anchor || Math.hypot(latest.x - this.anchor.x, latest.y - this.anchor.y) > stillnessRadius) {
      this.anchor = { x: latest.x, y: latest.y };
      this.lastMovedAt = now;
    }
    if (this.timer) return;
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
      if (!isEnabled() || !isStillActive(stroke) || this.snappedStrokeId === stroke.id) return;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const elapsed = now - this.lastMovedAt;
      if (elapsed < HOLD_DELAY_MS - 15) {
        this.armTimer(Math.max(30, HOLD_DELAY_MS - elapsed), stroke, isEnabled, isStillActive, onSnapped);
        return;
      }
      const recognized = recognizeHoldShape(stroke.points);
      if (!recognized) return;
      this.snappedStrokeId = stroke.id;
      stroke.points = recognized.points;
      if (stroke.brush?.inkEngine === "calligraphy") {
        stroke.brush.taper = 0;
        stroke.brush.stabilization = 0;
      }
      stroke.updatedAt = new Date().toISOString();
      onSnapped(stroke);
    }, delayMs);
  }
}
