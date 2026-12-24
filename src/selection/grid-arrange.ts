import { BoardElement } from "../model/types";
import { elementBounds, translateElement } from "./geometry";

export interface GridArrangeOptions {
  columns?: number;
  gap?: number;
}

export interface GridArrangeResult {
  before: BoardElement[];
  after: BoardElement[];
}

/**
 * Arranges selected unlocked elements into a neat left-to-right grid
 * anchored at the selection's current top-left corner.
 * Returns { before, after } ready for a single undoable UpdateElementsCommand.
 */
export function arrangeElementsInGrid(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  options: GridArrangeOptions = {}
): GridArrangeResult | null {
  const candidates = elements.filter(el => selectedIds.has(el.id) && !el.locked);
  if (candidates.length < 2) return null;

  const gap = options.gap ?? 24;
  const measured = candidates.map(element => ({
    element,
    bounds: elementBounds(element)
  }));

  // Anchor at the original top-left corner and preserve natural reading order (top-to-bottom, left-to-right).
  let anchorX = Infinity;
  let anchorY = Infinity;
  for (const item of measured) {
    if (item.bounds.minX < anchorX) anchorX = item.bounds.minX;
    if (item.bounds.minY < anchorY) anchorY = item.bounds.minY;
  }
  measured.sort((a, b) => {
    const rowDiff = Math.round((a.bounds.minY - b.bounds.minY) / 48);
    if (rowDiff !== 0) return rowDiff;
    return a.bounds.minX - b.bounds.minX;
  });

  const cols = Math.max(1, options.columns ?? Math.ceil(Math.sqrt(measured.length)));
  const before = measured.map(item => item.element);
  const after: BoardElement[] = [];

  let cursorY = anchorY;
  for (let rowStart = 0; rowStart < measured.length; rowStart += cols) {
    const row = measured.slice(rowStart, rowStart + cols);
    let cursorX = anchorX;
    let rowHeight = 0;
    for (const item of row) {
      const width = item.bounds.maxX - item.bounds.minX;
      const height = item.bounds.maxY - item.bounds.minY;
      const dx = cursorX - item.bounds.minX;
      const dy = cursorY - item.bounds.minY;
      const next = structuredClone(item.element);
      translateElement(next, item.element, dx, dy);
      after.push(next);
      cursorX += width + gap;
      if (height > rowHeight) rowHeight = height;
    }
    cursorY += rowHeight + gap;
  }

  return { before, after };
}
