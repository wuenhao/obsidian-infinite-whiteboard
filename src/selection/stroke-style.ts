import { BoardElement, BoardShape, Stroke } from "../model/types";

export const FONT_SIZE_PRESETS = [12, 14, 18, 24, 32] as const;

export function defaultShapeLabelFontSize(shape: BoardShape): number {
  return shape.kind === "container" ? 13 : 14;
}

export function elementFontSize(element: BoardElement): number | null {
  if (element.type === "text") return element.fontSize;
  if (element.type === "shape") return element.labelFontSize ?? defaultShapeLabelFontSize(element);
  return null;
}

export function stepFontSizeValue(current: number, direction: 1 | -1, max = 96): number {
  let step: number;
  if (direction > 0) {
    step = current < 20 ? 2 : current < 40 ? 4 : 8;
  } else {
    step = current <= 20 ? 2 : current <= 40 ? 4 : 8;
  }
  const next = current + direction * step;
  return Math.round(Math.min(max, Math.max(10, next)));
}

export interface StrokeStyleEdit {
  before: Stroke[];
  after: Stroke[];
}

function clampStrokeSize(stroke: Stroke, size: number): number {
  const max = stroke.tool === "highlighter" ? 64 : 16;
  return Number(Math.min(max, Math.max(1, size)).toFixed(1));
}

function monotonicScale(base: number, factor: number, clamped: number): number {
  if (factor > 1) return Math.max(base, clamped);
  if (factor < 1) return Math.min(base, clamped);
  return clamped;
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
    const nextSize = monotonicScale(baseSize, factor, clampStrokeSize(element, baseSize * factor));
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

export interface ElementStyleEdit {
  before: BoardElement[];
  after: BoardElement[];
}

export function recolorSelectedElements(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  color: string,
  target: "ink" | "fill",
  now = new Date().toISOString()
): ElementStyleEdit | null {
  const isTransparent = target === "fill" && color === "transparent";
  if (!isTransparent && !/^#[0-9a-f]{6}$/i.test(color)) return null;
  const before: BoardElement[] = [];
  const after: BoardElement[] = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "stroke" && target === "ink") {
      const currentColor = (element.brush?.color ?? element.color).toLowerCase();
      if (currentColor === color.toLowerCase()) continue;
      before.push(element);
      after.push({
        ...element,
        color,
        brush: element.brush ? { ...element.brush, color } : undefined,
        updatedAt: now
      });
    } else if (element.type === "text") {
      if (target === "ink") {
        if (element.color.toLowerCase() === color.toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, color, updatedAt: now });
      } else {
        const nextBg = isTransparent ? undefined : color;
        if ((element.backgroundColor ?? "").toLowerCase() === (nextBg ?? "").toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, backgroundColor: nextBg, updatedAt: now });
      }
    } else if (element.type === "shape") {
      if (target === "ink") {
        if (element.strokeColor.toLowerCase() === color.toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, strokeColor: color, updatedAt: now });
      } else {
        const nextFill = isTransparent ? undefined : color;
        if ((element.fillColor ?? "").toLowerCase() === (nextFill ?? "").toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, fillColor: nextFill, updatedAt: now });
      }
    }
  }
  return after.length > 0 ? { before, after } : null;
}

export function adjustSelectedFontOrWidth(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  factor: number,
  now = new Date().toISOString()
): ElementStyleEdit | null {
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const before: BoardElement[] = [];
  const after: BoardElement[] = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "stroke") {
      const baseSize = element.brush?.size ?? element.size;
      const nextSize = monotonicScale(baseSize, factor, clampStrokeSize(element, baseSize * factor));
      if (Math.abs(nextSize - baseSize) < 0.05) continue;
      before.push(element);
      after.push({
        ...element,
        size: nextSize,
        brush: element.brush ? { ...element.brush, size: nextSize } : undefined,
        updatedAt: now
      });
    } else if (element.type === "text") {
      const nextFontSize = monotonicScale(element.fontSize, factor, Number(Math.min(96, Math.max(10, element.fontSize * factor)).toFixed(1)));
      if (Math.abs(nextFontSize - element.fontSize) < 0.2) continue;
      before.push(element);
      after.push({ ...element, fontSize: nextFontSize, updatedAt: now });
    } else if (element.type === "shape") {
      const nextWidth = monotonicScale(element.strokeWidth, factor, Number(Math.min(24, Math.max(1, element.strokeWidth * factor)).toFixed(1)));
      if (Math.abs(nextWidth - element.strokeWidth) < 0.1) continue;
      before.push(element);
      after.push({ ...element, strokeWidth: nextWidth, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}

export function setSelectedFontSize(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  fontSize: number,
  now = new Date().toISOString()
): ElementStyleEdit | null {
  if (!Number.isFinite(fontSize) || fontSize <= 0) return null;
  const before: BoardElement[] = [];
  const after: BoardElement[] = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "text") {
      const next = Math.round(Math.min(96, Math.max(10, fontSize)));
      if (Math.abs(next - element.fontSize) < 0.1) continue;
      before.push(element);
      after.push({ ...element, fontSize: next, updatedAt: now });
    } else if (element.type === "shape") {
      const clamped = Math.round(Math.min(72, Math.max(10, fontSize)));
      const def = defaultShapeLabelFontSize(element);
      const next = clamped === def ? undefined : clamped;
      const cur = element.labelFontSize ?? def;
      if (Math.abs(clamped - cur) < 0.1 && (element.labelFontSize === next)) continue;
      before.push(element);
      after.push({ ...element, labelFontSize: next, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}

export function stepSelectedFontSize(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  direction: 1 | -1,
  now = new Date().toISOString()
): ElementStyleEdit | null {
  const before: BoardElement[] = [];
  const after: BoardElement[] = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "text") {
      const next = stepFontSizeValue(element.fontSize, direction, 96);
      if (Math.abs(next - element.fontSize) < 0.1) continue;
      before.push(element);
      after.push({ ...element, fontSize: next, updatedAt: now });
    } else if (element.type === "shape") {
      const def = defaultShapeLabelFontSize(element);
      const cur = element.labelFontSize ?? def;
      const nextVal = stepFontSizeValue(cur, direction, 72);
      if (Math.abs(nextVal - cur) < 0.1) continue;
      const next = nextVal === def ? undefined : nextVal;
      before.push(element);
      after.push({ ...element, labelFontSize: next, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}
