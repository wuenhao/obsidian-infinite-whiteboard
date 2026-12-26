export interface EditorParentRect {
  left?: number;
  top: number;
  width: number;
  height: number;
}

export interface EditorVisualViewport {
  offsetLeft?: number;
  offsetTop: number;
  width?: number;
  height: number;
}

export interface EditorDoneSize {
  width: number;
  height: number;
}

export interface ClampedEditorLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  doneX: number;
  doneY: number;
}

function rotatedAabbSize(w: number, h: number, rotationDeg: number): { aabbW: number; aabbH: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    aabbW: w * c + h * s,
    aabbH: w * s + h * c
  };
}

/**
 * Clamps a rotated inline text editor AND its unrotated Done button strictly inside
 * the visible visualViewport (handling split-screen narrow widths, horizontal offsets,
 * soft keyboards, and arbitrary rotations including 85/90/180 degrees).
 */
export function clampEditorAndDoneToVisualViewport(
  x: number,
  y: number,
  w: number,
  h: number,
  rotationDeg: number,
  parentRect: EditorParentRect,
  viewport: EditorVisualViewport | null,
  doneSize: EditorDoneSize = { width: 64, height: 28 }
): ClampedEditorLayout {
  const gap = 8;
  const margin = 12;
  const doneW = Math.max(24, doneSize.width);
  const doneH = Math.max(20, doneSize.height);
  const doneReserve = Math.max(44, doneH + gap);

  let nextW = w;
  let nextH = h;
  let cx = x + w / 2;
  let cy = y + h / 2;

  const hasValidParent = parentRect.width > 0 && parentRect.height > 0;
  const visibleLeft = viewport && hasValidParent
    ? Math.max(margin, (viewport.offsetLeft ?? 0) - (parentRect.left ?? 0) + margin)
    : margin;
  const visibleRight = viewport && hasValidParent
    ? Math.min(
        parentRect.width - margin,
        (viewport.offsetLeft ?? 0) + (viewport.width && viewport.width > 0 ? viewport.width : parentRect.width) - (parentRect.left ?? 0) - margin
      )
    : (hasValidParent ? Math.max(margin, parentRect.width - margin) : x + w + doneW);
  const visibleTop = viewport && hasValidParent && viewport.height > 0
    ? Math.max(margin, viewport.offsetTop - parentRect.top + margin)
    : margin;
  const visibleBottom = viewport && hasValidParent && viewport.height > 0
    ? Math.min(parentRect.height - margin, viewport.offsetTop + viewport.height - parentRect.top - margin)
    : (hasValidParent ? Math.max(margin, parentRect.height - margin) : y + h + doneReserve);

  if (viewport && hasValidParent && viewport.height > 0) {
    // Allow shrinking below 110px in narrow split-screen panes (MIN3-01).
    const availW = Math.max(24, visibleRight - visibleLeft);
    const availH = Math.max(24, visibleBottom - visibleTop - doneReserve);
    const initialAabb = rotatedAabbSize(nextW, nextH, rotationDeg);
    const scale = Math.min(
      1,
      initialAabb.aabbW > 0 ? availW / initialAabb.aabbW : 1,
      initialAabb.aabbH > 0 ? availH / initialAabb.aabbH : 1
    );
    if (scale < 1) {
      nextW *= scale;
      nextH *= scale;
    }
    const clampedAabb = rotatedAabbSize(nextW, nextH, rotationDeg);
    const minCx = visibleLeft + clampedAabb.aabbW / 2;
    const maxCx = Math.max(minCx, visibleRight - clampedAabb.aabbW / 2);
    const minCy = visibleTop + clampedAabb.aabbH / 2;
    const maxCy = Math.max(minCy, visibleBottom - doneReserve - clampedAabb.aabbH / 2);
    cx = Math.min(Math.max(cx, minCx), maxCx);
    cy = Math.min(Math.max(cy, minCy), maxCy);
  }

  const finalAabb = rotatedAabbSize(nextW, nextH, rotationDeg);
  const aabbTop = cy - finalAabb.aabbH / 2;
  const aabbBottom = cy + finalAabb.aabbH / 2;
  const aabbRight = cx + finalAabb.aabbW / 2;

  let doneY = aabbBottom + gap;
  if (doneY + doneH > visibleBottom) {
    const aboveY = aabbTop - doneH - gap;
    doneY = aboveY >= visibleTop ? aboveY : Math.max(visibleTop, visibleBottom - doneH);
  }
  const doneX = Math.min(
    Math.max(aabbRight - doneW, visibleLeft),
    Math.max(visibleLeft, visibleRight - doneW)
  );
  const clampedDoneY = Math.min(
    Math.max(doneY, visibleTop),
    Math.max(visibleTop, visibleBottom - doneH)
  );

  return {
    x: cx - nextW / 2,
    y: cy - nextH / 2,
    w: nextW,
    h: nextH,
    doneX,
    doneY: clampedDoneY
  };
}

export function clampEditorRectToVisualViewport(
  x: number,
  y: number,
  w: number,
  h: number,
  parentRect: EditorParentRect,
  viewport: EditorVisualViewport | null
): { x: number; y: number; w: number; h: number } {
  const layout = clampEditorAndDoneToVisualViewport(x, y, w, h, 0, parentRect, viewport);
  return { x: layout.x, y: layout.y, w: layout.w, h: layout.h };
}
