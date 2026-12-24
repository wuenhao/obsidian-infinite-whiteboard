import { BoardElement, Stroke } from "../model/types";

export interface StrokeStyleEdit {
  before: Stroke[];
  after: Stroke[];
}

function clampStrokeSize(stroke: Stroke, size: number): number {
  const max = stroke.tool === "highlighter" ? 64 : 16;
  return Number(Math.min(max, Math.max(1, size)).toFixed(1));
}

export function recolorSelectedStrokes(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  color: string,
  now = new Date().toISOString()
): StrokeStyleEdit | null {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return null;
  const before: Stroke[] = [];
  const after: Stroke[] = [];
  for (const element of elements) {
    if (element.type !== "stroke" || element.locked || !selectedIds.has(element.id)) continue;
    const currentColor = (element.brush?.color ?? element.color).toLowerCase();
    if (currentColor === color.toLowerCase()) continue;
    before.push(element);
    after.push({
      ...element,
      color,
      brush: element.brush ? { ...element.brush, color } : undefined,
      updatedAt: now
    });
  }
  return after.length > 0 ? { before, after } : null;
}

export function scaleSelectedStrokesSize(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  factor: number,
  now = new Date().toISOString()
): StrokeStyleEdit | null {
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const before: Stroke[] = [];
  const after: Stroke[] = [];
  for (const element of elements) {
    if (element.type !== "stroke" || element.locked || !selectedIds.has(element.id)) continue;
    const baseSize = element.brush?.size ?? element.size;
    const nextSize = clampStrokeSize(element, baseSize * factor);
    if (Math.abs(nextSize - baseSize) < 0.05) continue;
    before.push(element);
    after.push({
      ...element,
      size: nextSize,
      brush: element.brush ? { ...element.brush, size: nextSize } : undefined,
      updatedAt: now
    });
  }
  return after.length > 0 ? { before, after } : null;
}

export function setSelectedStrokesSize(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  size: number,
  now = new Date().toISOString()
): StrokeStyleEdit | null {
  if (!Number.isFinite(size) || size <= 0) return null;
  const before: Stroke[] = [];
  const after: Stroke[] = [];
  for (const element of elements) {
    if (element.type !== "stroke" || element.locked || !selectedIds.has(element.id)) continue;
    const baseSize = element.brush?.size ?? element.size;
    const nextSize = clampStrokeSize(element, size);
    if (Math.abs(nextSize - baseSize) < 0.05) continue;
    before.push(element);
    after.push({
      ...element,
      size: nextSize,
      brush: element.brush ? { ...element.brush, size: nextSize } : undefined,
      updatedAt: now
    });
  }
  return after.length > 0 ? { before, after } : null;
}
