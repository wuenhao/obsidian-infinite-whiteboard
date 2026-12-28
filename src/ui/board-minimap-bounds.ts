import type { Bounds } from "../selection/geometry";

export const MINIMAP_WIDTH = 176;
export const MINIMAP_HEIGHT = 104;
export const MINIMAP_PADDING = 120;
export const MINIMAP_VIEWPORT_MIN_SIZE = 8;
export const MINIMAP_VIEWPORT_MARGIN = 1;

export interface MinimapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Anchor minimap world bounds to board content so panning/zooming never
 * rescales or drifts the map background. Falls back to the padded camera
 * viewport only when the board has no elements yet.
 */
export function computeMinimapBounds(
  contentBounds: Bounds | null,
  viewWorld: Bounds,
  padding = MINIMAP_PADDING
): Bounds {
  if (contentBounds) {
    const padX = Math.max(padding, (contentBounds.maxX - contentBounds.minX) * 0.08);
    const padY = Math.max(padding, (contentBounds.maxY - contentBounds.minY) * 0.08);
    return {
      minX: contentBounds.minX - padX,
      minY: contentBounds.minY - padY,
      maxX: contentBounds.maxX + padX,
      maxY: contentBounds.maxY + padY
    };
  }
  return {
    minX: viewWorld.minX - padding,
    minY: viewWorld.minY - padding,
    maxX: viewWorld.maxX + padding,
    maxY: viewWorld.maxY + padding
  };
}

/**
 * Clamp the active viewport indicator into the visible minimap frame with a
 * minimum size so panning far away or zooming far out keeps a clear edge cue.
 */
export function clampMinimapViewport(
  raw: MinimapRect,
  mapWidth = MINIMAP_WIDTH,
  mapHeight = MINIMAP_HEIGHT,
  minSize = MINIMAP_VIEWPORT_MIN_SIZE,
  margin = MINIMAP_VIEWPORT_MARGIN
): MinimapRect {
  const maxW = Math.max(minSize, mapWidth - margin * 2);
  const maxH = Math.max(minSize, mapHeight - margin * 2);
  const w = Math.min(maxW, Math.max(minSize, raw.w));
  const h = Math.min(maxH, Math.max(minSize, raw.h));
  const centeredX = raw.x + (raw.w - w) / 2;
  const centeredY = raw.y + (raw.h - h) / 2;
  const x = Math.max(margin, Math.min(mapWidth - margin - w, centeredX));
  const y = Math.max(margin, Math.min(mapHeight - margin - h, centeredY));
  return { x, y, w, h };
}
