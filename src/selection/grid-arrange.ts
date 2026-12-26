import { deepClone } from "../model/clone";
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

function isBoundConnector(el: BoardElement): boolean {
  return el.type === "shape" && Boolean(el.startElementId && el.endElementId);
}

/**
 * Arranges selected unlocked elements into a neat left-to-right grid
 * anchored at the selection's current top-left corner.
 * Bound connectors are excluded so syncConnectedShapes keeps them attached.
 * Returns { before, after } ready for a single undoable UpdateElementsCommand.
 */
export function arrangeElementsInGrid(
  elements: readonly BoardElement[],
  selectedIds: ReadonlySet<string>,
  options: GridArrangeOptions = {}
): GridArrangeResult | null {
  const candidates = elements.filter(el => selectedIds.has(el.id) && !el.locked && !isBoundConnector(el));
  if (candidates.length < 2) return null;

  const gap = options.gap ?? 24;
  const measured = candidates.map((element, docIndex) => ({
    element,
    docIndex,
    bounds: elementBounds(element)
  }));

  // Anchor at the original top-left corner and preserve natural reading order (top-to-bottom, left-to-right).
  let anchorX = Infinity;
  let anchorY = Infinity;
  for (const item of measured) {
    if (item.bounds.minX < anchorX) anchorX = item.bounds.minX;
    if (item.bounds.minY < anchorY) anchorY = item.bounds.minY;
  }
  // Deterministic transitive row clustering (N05): sort by minY first, group within 48px of each row anchor, then sort each row by minX.
  measured.sort((a, b) => (a.bounds.minY - b.bounds.minY) || (a.bounds.minX - b.bounds.minX) || (a.docIndex - b.docIndex));
  const rows: typeof measured[] = [];
  for (const item of measured) {
    const currentRow = rows[rows.length - 1];
    if (!currentRow || item.bounds.minY - currentRow[0].bounds.minY > 48) {
      rows.push([item]);
    } else {
      currentRow.push(item);
    }
  }
  const ordered: typeof measured = [];
  for (const row of rows) {
    row.sort((a, b) => (a.bounds.minX - b.bounds.minX) || (a.docIndex - b.docIndex));
    ordered.push(...row);
  }

  const cols = Math.max(1, options.columns ?? Math.ceil(Math.sqrt(ordered.length)));
  const before = ordered.map(item => item.element);
  const after: BoardElement[] = [];

  let cursorY = anchorY;
  for (let rowStart = 0; rowStart < ordered.length; rowStart += cols) {
    const row = ordered.slice(rowStart, rowStart + cols);
    let cursorX = anchorX;
    let rowHeight = 0;
    for (const item of row) {
      const width = item.bounds.maxX - item.bounds.minX;
      const height = item.bounds.maxY - item.bounds.minY;
      const dx = cursorX - item.bounds.minX;
      const dy = cursorY - item.bounds.minY;
      const next = deepClone(item.element);
      translateElement(next, item.element, dx, dy);
      after.push(next);
      cursorX += width + gap;
      if (height > rowHeight) rowHeight = height;
    }
    cursorY += rowHeight + gap;
  }

  return { before, after };
}
