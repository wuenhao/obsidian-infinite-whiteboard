import { BoardElement, Stroke } from "../model/types";
import { Bounds, boundsIntersect, elementBounds } from "../selection/geometry";

interface CellRange {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MAX_INDEX_CELLS = 4096;

function safeCellRange(bounds: Bounds, cellSize: number): CellRange | null {
  if (
    !(cellSize > 0)
    || !Number.isFinite(bounds.minX)
    || !Number.isFinite(bounds.minY)
    || !Number.isFinite(bounds.maxX)
    || !Number.isFinite(bounds.maxY)
  ) {
    return null;
  }
  const minX = Math.floor(bounds.minX / cellSize);
  const minY = Math.floor(bounds.minY / cellSize);
  const maxX = Math.floor(bounds.maxX / cellSize);
  const maxY = Math.floor(bounds.maxY / cellSize);
  if (
    !Number.isSafeInteger(minX)
    || !Number.isSafeInteger(minY)
    || !Number.isSafeInteger(maxX)
    || !Number.isSafeInteger(maxY)
    || minX > maxX
    || minY > maxY
  ) {
    return null;
  }
  const horizontal = maxX - minX + 1;
  const vertical = maxY - minY + 1;
  if (horizontal <= 0 || vertical <= 0 || horizontal > MAX_INDEX_CELLS || vertical > MAX_INDEX_CELLS || horizontal * vertical > MAX_INDEX_CELLS) {
    return null;
  }
  return { minX, minY, maxX, maxY };
}

function cellsFor(range: CellRange): string[] {
  const keys: string[] = [];
  for (let y = range.minY; y <= range.maxY; y++) {
    for (let x = range.minX; x <= range.maxX; x++) keys.push(`${x}:${y}`);
  }
  return keys;
}

export class ElementSpatialIndex {
  private readonly cells = new Map<string, Set<string>>();
  private readonly elementCells = new Map<string, string[]>();
  private readonly globalIds = new Set<string>();
  private readonly records = new Map<string, { element: BoardElement; bounds: Bounds }>();
  private readonly orderById = new Map<string, number>();
  private readonly orderSpanById = new Map<string, number>();
  private nextOrder = 0;
  // High-water mark since rebuild. Removing a wide stroke can only overestimate.
  private widestStroke = 0;

  get maxStrokeWidth(): number { return this.widestStroke; }

  has(id: string): boolean { return this.records.has(id); }

  constructor(private readonly cellSize = 512) {}

  rebuild(elements: readonly BoardElement[]): void {
    this.clear();
    for (const element of elements) this.upsert(element);
  }

  upsert(element: BoardElement): void {
    if (element.type === "stroke") {
      this.widestStroke = Math.max(this.widestStroke, element.brush?.size ?? element.size);
    }
    if (!this.orderById.has(element.id)) {
      this.orderById.set(element.id, this.nextOrder);
      this.orderSpanById.set(element.id, 1);
      this.nextOrder += 1;
    }
    this.removeCells(element.id);
    const bounds = elementBounds(element);
    this.records.set(element.id, { element, bounds });
    const range = safeCellRange(bounds, this.cellSize);
    if (!range) {
      this.globalIds.add(element.id);
      this.elementCells.set(element.id, []);
      return;
    }
    const keys = cellsFor(range);
    this.elementCells.set(element.id, keys);
    for (const key of keys) {
      let ids = this.cells.get(key);
      if (!ids) {
        ids = new Set<string>();
        this.cells.set(key, ids);
      }
      ids.add(element.id);
    }
  }

  remove(id: string): void {
    this.removeCells(id);
    this.orderById.delete(id);
    this.orderSpanById.delete(id);
  }

  /** Replaces an erased stroke in its layer position, including split fragments, in O(1) amortized time. */
  replace(id: string, fragments: readonly BoardElement[]): void {
    let baseOrder = this.orderById.get(id);
    let baseSpan = this.orderSpanById.get(id) ?? 1;
    if (fragments.length === 0) {
      this.remove(id);
      return;
    }
    if (baseOrder === undefined) {
      this.remove(id);
      for (const fragment of fragments) this.upsert(fragment);
      return;
    }
    let subSpan = baseSpan / fragments.length;
    if (subSpan < 1e-12) {
      const sorted = [...this.orderById.entries()].sort((a, b) => a[1] - b[1]);
      this.orderById.clear();
      this.orderSpanById.clear();
      let slot = 0;
      for (const [existingId] of sorted) {
        if (existingId === id) {
          baseOrder = slot;
          baseSpan = 1;
        }
        this.orderById.set(existingId, slot);
        this.orderSpanById.set(existingId, 1);
        slot += 1;
      }
      this.nextOrder = slot;
      subSpan = baseSpan / fragments.length;
    }
    this.remove(id);
    for (let k = 0; k < fragments.length; k += 1) {
      const fragment = fragments[k];
      this.orderById.set(fragment.id, baseOrder + k * subSpan);
      this.orderSpanById.set(fragment.id, subSpan);
      this.upsert(fragment);
    }
  }

  boundsOf(id: string): Bounds | undefined {
    return this.records.get(id)?.bounds;
  }

  // The asset query intentionally prefetches 80 CSS px beyond the cache.
  // Avoid compiling expensive offscreen ink in that band or in forced selections.
  strokeHitsCache(stroke: Stroke, clip: Bounds): boolean {
    const record = this.records.get(stroke.id);
    if (!record || record.element !== stroke) return true;
    const b = record.bounds;
    if (boundsIntersect(b, clip)) return true;
    // Include pressure expansion and spline overshoot. Uniform Catmull-Rom's
    // negative weights sum to at most 1/8. Centripetal tangents are bounded
    // by twice the chord, with Hermite tangent weights summing to <= 1/4.
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const r = stroke.brush?.size ?? stroke.size;
    const extra = stroke.brush?.inkEngine === "calligraphy" ? Math.hypot(w, h) / 2 : 0;
    const dx = r + (extra || w / 8), dy = r + (extra || h / 8);
    return b.minX - dx <= clip.maxX && b.maxX + dx >= clip.minX &&
      b.minY - dy <= clip.maxY && b.maxY + dy >= clip.minY;
  }

  private removeCells(id: string): void {
    this.globalIds.delete(id);
    this.records.delete(id);
    const keys = this.elementCells.get(id);
    if (!keys) return;
    for (const key of keys) {
      const ids = this.cells.get(key);
      ids?.delete(id);
      if (ids?.size === 0) this.cells.delete(key);
    }
    this.elementCells.delete(id);
  }

  query(_elements: readonly BoardElement[], bounds: Bounds, includeIds: ReadonlySet<string> = new Set()): BoardElement[] {
    const range = safeCellRange(bounds, this.cellSize);
    const ids = new Set<string>(this.globalIds);
    // A zoomed-out or extreme-coordinate query must not allocate millions of cell keys or loop forever.
    if (!range) {
      for (const id of this.records.keys()) ids.add(id);
    } else {
      for (const key of cellsFor(range)) {
        for (const id of this.cells.get(key) ?? []) ids.add(id);
      }
    }
    for (const id of includeIds) ids.add(id);
    const matches: Array<{ id: string; element: BoardElement }> = [];
    for (const id of ids) {
      const record = this.records.get(id);
      if (record && (includeIds.has(id) || boundsIntersect(record.bounds, bounds))) matches.push({ id, element: record.element });
    }
    matches.sort((left, right) => (this.orderById.get(left.id) ?? 0) - (this.orderById.get(right.id) ?? 0));
    return matches.map(({ element }) => element);
  }

  clear(): void {
    this.cells.clear();
    this.elementCells.clear();
    this.globalIds.clear();
    this.records.clear();
    this.widestStroke = 0;
    this.orderById.clear();
    this.orderSpanById.clear();
    this.nextOrder = 0;
  }
}
