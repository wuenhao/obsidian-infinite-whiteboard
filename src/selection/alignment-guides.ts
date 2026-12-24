import { BoardElement } from "../model/types";
import { Bounds, elementBounds } from "./geometry";

export interface AlignmentGuide {
  axis: "x" | "y";
  value: number;
  start: number;
  end: number;
}

export interface AlignmentSnap {
  dx: number;
  dy: number;
  guides: AlignmentGuide[];
}

const EPSILON = 0.01;

/**
 * Pure magnetic-alignment helper: finds the smallest X/Y offset (within
 * `threshold`) that snaps the moving bounds to any candidate edge or centre
 * and returns the reference lines that should be drawn for that snap.
 */
export function computeAlignmentGuides(
  movingBounds: Bounds,
  candidates: readonly BoardElement[],
  excludedIds: ReadonlySet<string>,
  threshold: number
): AlignmentSnap {
  const guides: AlignmentGuide[] = [];
  if (!Number.isFinite(threshold) || threshold <= 0) return { dx: 0, dy: 0, guides };

  const movingXs = [movingBounds.minX, (movingBounds.minX + movingBounds.maxX) / 2, movingBounds.maxX];
  const movingYs = [movingBounds.minY, (movingBounds.minY + movingBounds.maxY) / 2, movingBounds.maxY];
  const candidateBounds: Bounds[] = [];
  let bestX: { delta: number; distance: number } | null = null;
  let bestY: { delta: number; distance: number } | null = null;

  for (const element of candidates) {
    if (excludedIds.has(element.id)) continue;
    const bounds = elementBounds(element);
    candidateBounds.push(bounds);
    const candidateXs = [bounds.minX, (bounds.minX + bounds.maxX) / 2, bounds.maxX];
    const candidateYs = [bounds.minY, (bounds.minY + bounds.maxY) / 2, bounds.maxY];
    for (const movingX of movingXs) {
      for (const candidateX of candidateXs) {
        const delta = candidateX - movingX;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!bestX || distance < bestX.distance)) bestX = { delta, distance };
      }
    }
    for (const movingY of movingYs) {
      for (const candidateY of candidateYs) {
        const delta = candidateY - movingY;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!bestY || distance < bestY.distance)) bestY = { delta, distance };
      }
    }
  }

  const dx = bestX ? bestX.delta : 0;
  const dy = bestY ? bestY.delta : 0;
  if (!bestX && !bestY) return { dx, dy, guides };

  const snapped: Bounds = {
    minX: movingBounds.minX + dx,
    maxX: movingBounds.maxX + dx,
    minY: movingBounds.minY + dy,
    maxY: movingBounds.maxY + dy
  };
  const snappedXs = [snapped.minX, (snapped.minX + snapped.maxX) / 2, snapped.maxX];
  const snappedYs = [snapped.minY, (snapped.minY + snapped.maxY) / 2, snapped.maxY];

  for (const bounds of candidateBounds) {
    if (bestX) {
      const candidateXs = [bounds.minX, (bounds.minX + bounds.maxX) / 2, bounds.maxX];
      if (candidateXs.some((value) => snappedXs.some((snappedX) => Math.abs(value - snappedX) <= EPSILON))) {
        guides.push({
          axis: "x",
          value: snappedXs.find((snappedX) => candidateXs.some((value) => Math.abs(value - snappedX) <= EPSILON)) ?? snappedXs[0],
          start: Math.min(snapped.minY, bounds.minY),
          end: Math.max(snapped.maxY, bounds.maxY)
        });
      }
    }
    if (bestY) {
      const candidateYs = [bounds.minY, (bounds.minY + bounds.maxY) / 2, bounds.maxY];
      if (candidateYs.some((value) => snappedYs.some((snappedY) => Math.abs(value - snappedY) <= EPSILON))) {
        guides.push({
          axis: "y",
          value: snappedYs.find((snappedY) => candidateYs.some((value) => Math.abs(value - snappedY) <= EPSILON)) ?? snappedYs[0],
          start: Math.min(snapped.minX, bounds.minX),
          end: Math.max(snapped.maxX, bounds.maxX)
        });
      }
    }
  }

  return { dx, dy, guides };
}
