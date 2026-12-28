import { deepClone } from "../model/clone";
import { BoardElement, BoardImage, BoardShape, BoxElement, ScreenPoint } from "../model/types";

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type ResizeHandle = "nw" | "ne" | "se" | "sw";
export type BoxResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type ImageCropHandle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

export function isBoxElement(element: BoardElement): element is BoxElement {
  return element.type !== "stroke";
}

export function isLineLikeShape(element: BoardElement): element is BoardShape {
  return element.type === "shape" && (element.kind === "line" || element.kind === "arrow");
}

/** True only for flowchart node shapes that support 4-way "+" quick-add extension handles. */
export function supportsQuickAddHandles(element: BoardElement): element is BoardShape {
  return element.type === "shape" && element.kind !== "line" && element.kind !== "arrow" && element.kind !== "container";
}

export function boxLocalToWorld(box: BoxElement, point: ScreenPoint): ScreenPoint {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const radians = box.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  return { x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians), y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians) };
}

export function boxWorldToLocal(box: BoxElement, point: ScreenPoint): ScreenPoint {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const radians = -box.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  return { x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians), y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians) };
}

export function boxHandlePoints(box: BoxElement): Record<BoxResizeHandle, ScreenPoint> {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  return {
    nw: boxLocalToWorld(box, { x: left, y: top }),
    n: boxLocalToWorld(box, { x: cx, y: top }),
    ne: boxLocalToWorld(box, { x: right, y: top }),
    e: boxLocalToWorld(box, { x: right, y: cy }),
    se: boxLocalToWorld(box, { x: right, y: bottom }),
    s: boxLocalToWorld(box, { x: cx, y: bottom }),
    sw: boxLocalToWorld(box, { x: left, y: bottom }),
    w: boxLocalToWorld(box, { x: left, y: cy })
  };
}

export function boxBottomCenterPoint(box: BoxElement): ScreenPoint {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y + box.height });
}

export function boxBottomRotationHandlePoint(box: BoxElement, distance: number): ScreenPoint {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y + box.height + distance });
}

export function lineEndpoints(shape: BoardShape, orthoPolyline?: readonly ScreenPoint[] | null): { start: ScreenPoint; end: ScreenPoint } {
  if (orthoPolyline && orthoPolyline.length >= 2) {
    return { start: orthoPolyline[0], end: orthoPolyline[orthoPolyline.length - 1] };
  }
  return {
    start: boxLocalToWorld(shape, { x: shape.x, y: shape.y + shape.height / 2 }),
    end: boxLocalToWorld(shape, { x: shape.x + shape.width, y: shape.y + shape.height / 2 })
  };
}

export function resizeBoxFromHandle(
  box: BoxElement,
  source: BoxElement,
  handle: BoxResizeHandle,
  worldPoint: ScreenPoint,
  options?: { lockAspect?: boolean; minWidth?: number; minHeight?: number }
): void {
  const minW = Math.max(12, options?.minWidth ?? 28);
  const minH = Math.max(12, options?.minHeight ?? 24);
  const local = boxWorldToLocal(source, worldPoint);
  const srcLeft = source.x;
  const srcRight = source.x + source.width;
  const srcTop = source.y;
  const srcBottom = source.y + source.height;
  const movesW = handle.includes("w");
  const movesE = handle.includes("e");
  const movesN = handle.includes("n");
  const movesS = handle.includes("s");

  let newW = source.width;
  let newH = source.height;
  if (movesW) newW = Math.max(minW, srcRight - local.x);
  else if (movesE) newW = Math.max(minW, local.x - srcLeft);
  if (movesN) newH = Math.max(minH, srcBottom - local.y);
  else if (movesS) newH = Math.max(minH, local.y - srcTop);

  const isCorner = (movesW || movesE) && (movesN || movesS);
  if (isCorner && options?.lockAspect && source.width > 0 && source.height > 0) {
    const ratio = source.width / source.height;
    const scale = Math.max(newW / source.width, newH / source.height, minW / source.width, minH / source.height);
    newW = source.width * scale;
    newH = Math.max(minH, newW / ratio);
  } else if (isCorner && source.type === "shape" && (source.kind === "ellipse" || source.kind === "diamond")) {
    if (Math.abs(newW - newH) <= 6) {
      const side = Math.max(minW, minH, (newW + newH) / 2);
      newW = side;
      newH = side;
    }
  }

  const newLeft = movesW ? srcRight - newW : movesE ? srcLeft : srcLeft + (source.width - newW) / 2;
  const newTop = movesN ? srcBottom - newH : movesS ? srcTop : srcTop + (source.height - newH) / 2;
  const worldCenter = boxLocalToWorld(source, { x: newLeft + newW / 2, y: newTop + newH / 2 });
  box.width = newW;
  box.height = newH;
  box.x = worldCenter.x - newW / 2;
  box.y = worldCenter.y - newH / 2;
  box.updatedAt = new Date().toISOString();
}

export function updateLineEndpoint(
  shape: BoardShape,
  source: BoardShape,
  end: "start" | "end",
  worldPoint: ScreenPoint,
  options?: { shiftKey?: boolean }
): { angle: number; length: number; snapped: boolean } {
  const original = lineEndpoints(source);
  const fixed = end === "start" ? original.end : original.start;
  const rawDx = worldPoint.x - fixed.x;
  const rawDy = worldPoint.y - fixed.y;
  const rawDist = Math.max(20, Math.hypot(rawDx, rawDy));
  let angleRad = Math.atan2(rawDy, rawDx);
  let rawDeg = ((angleRad * 180 / Math.PI) % 360 + 360) % 360;
  let snapped = false;
  if (options?.shiftKey) {
    rawDeg = Math.round(rawDeg / 15) * 15 % 360;
    angleRad = rawDeg * Math.PI / 180;
    snapped = true;
  } else {
    const target = Math.round(rawDeg / 45) * 45 % 360;
    const diff = Math.abs((((rawDeg - target) + 540) % 360) - 180);
    if (diff <= 4) {
      rawDeg = target;
      angleRad = rawDeg * Math.PI / 180;
      snapped = true;
    }
  }
  const dragged = { x: fixed.x + Math.cos(angleRad) * rawDist, y: fixed.y + Math.sin(angleRad) * rawDist };
  const p1 = end === "start" ? dragged : fixed;
  const p2 = end === "start" ? fixed : dragged;
  const dist = Math.max(20, Math.hypot(p2.x - p1.x, p2.y - p1.y));
  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const height = Math.max(24, source.height || 24);
  const angleDeg = ((Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI) % 360 + 360) % 360;
  shape.x = midX - dist / 2;
  shape.y = midY - height / 2;
  shape.width = dist;
  shape.height = height;
  shape.rotation = angleDeg;
  shape.updatedAt = new Date().toISOString();
  return { angle: Math.round(angleDeg) % 360, length: Math.round(dist), snapped };
}

export function boxCorners(box: BoxElement): ScreenPoint[] {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const radians = box.rotation * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height }
  ].map((point) => {
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    return { x: centerX + dx * cosine - dy * sine, y: centerY + dx * sine + dy * cosine };
  });
}

export function boxTopCenterPoint(box: BoxElement): ScreenPoint {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y });
}

export function boxRotationHandlePoint(box: BoxElement, distance: number): ScreenPoint {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y - distance });
}

export function imageCorners(image: BoardImage): ScreenPoint[] {
  return boxCorners(image);
}

export function imageCropHandlePoints(image: BoardImage): Record<ImageCropHandle, ScreenPoint> {
  const left = image.x;
  const right = image.x + image.width;
  const top = image.y;
  const bottom = image.y + image.height;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return {
    nw: boxLocalToWorld(image, { x: left, y: top }), n: boxLocalToWorld(image, { x: centerX, y: top }),
    ne: boxLocalToWorld(image, { x: right, y: top }), e: boxLocalToWorld(image, { x: right, y: centerY }),
    se: boxLocalToWorld(image, { x: right, y: bottom }), s: boxLocalToWorld(image, { x: centerX, y: bottom }),
    sw: boxLocalToWorld(image, { x: left, y: bottom }), w: boxLocalToWorld(image, { x: left, y: centerY })
  };
}

export function imageRotationHandlePoint(image: BoardImage, distance: number): ScreenPoint {
  return boxRotationHandlePoint(image, distance);
}

export function elementBounds(element: BoardElement): Bounds {
  if (isBoxElement(element)) {
    const corners = boxCorners(element);
    const pad = element.type === "shape" ? element.strokeWidth / 2 : 0;
    return {
      minX: Math.min(...corners.map((point) => point.x)) - pad,
      minY: Math.min(...corners.map((point) => point.y)) - pad,
      maxX: Math.max(...corners.map((point) => point.x)) + pad,
      maxY: Math.max(...corners.map((point) => point.y)) + pad
    };
  }
  const radius = (element.brush?.size ?? element.size) / 2;
  const bounds = pointBounds(element.points);
  if (!bounds) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return {
    minX: bounds.minX - radius, minY: bounds.minY - radius,
    maxX: bounds.maxX + radius, maxY: bounds.maxY + radius
  };
}

export function pointBounds(points: readonly ScreenPoint[], extra?: ScreenPoint): Bounds | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  if (extra) {
    minX = Math.min(minX, extra.x); minY = Math.min(minY, extra.y);
    maxX = Math.max(maxX, extra.x); maxY = Math.max(maxY, extra.y);
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY };
}

export function unionBounds(elements: readonly BoardElement[]): Bounds | null {
  let result: Bounds | null = null;
  for (const element of elements) {
    const bounds = elementBounds(element);
    if (!result) result = { ...bounds };
    else {
      result.minX = Math.min(result.minX, bounds.minX); result.minY = Math.min(result.minY, bounds.minY);
      result.maxX = Math.max(result.maxX, bounds.maxX); result.maxY = Math.max(result.maxY, bounds.maxY);
    }
  }
  return result;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function pointInBounds(point: ScreenPoint, bounds: Bounds, tolerance = 0): boolean {
  return point.x >= bounds.minX - tolerance && point.x <= bounds.maxX + tolerance
    && point.y >= bounds.minY - tolerance && point.y <= bounds.maxY + tolerance;
}

export function pointInPolygon(point: ScreenPoint, polygon: ScreenPoint[]): boolean {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current++) {
    const a = polygon[current];
    const b = polygon[previous];
    const crosses = (a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y || Number.EPSILON) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function orientation(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointOnSegment(point: ScreenPoint, start: ScreenPoint, end: ScreenPoint): boolean {
  return Math.abs(orientation(start, end, point)) <= 1e-9
    && point.x >= Math.min(start.x, end.x) - 1e-9 && point.x <= Math.max(start.x, end.x) + 1e-9
    && point.y >= Math.min(start.y, end.y) - 1e-9 && point.y <= Math.max(start.y, end.y) + 1e-9;
}

function segmentsIntersect(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint, d: ScreenPoint): boolean {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
  return pointOnSegment(c, a, b) || pointOnSegment(d, a, b) || pointOnSegment(a, c, d) || pointOnSegment(b, c, d);
}

function polylineIntersectsPolygon(points: readonly ScreenPoint[], polygon: readonly ScreenPoint[]): boolean {
  for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex++) {
    for (let edgeIndex = 0; edgeIndex < polygon.length; edgeIndex++) {
      if (segmentsIntersect(points[pointIndex], points[pointIndex + 1], polygon[edgeIndex], polygon[(edgeIndex + 1) % polygon.length])) return true;
    }
  }
  return false;
}

export function elementIntersectsLasso(element: BoardElement, polygon: ScreenPoint[], polyline?: readonly ScreenPoint[] | null): boolean {
  if (polygon.length < 3) return false;
  if (polyline && polyline.length >= 2) {
    return polyline.some((point) => pointInPolygon(point, polygon)) || polylineIntersectsPolygon(polyline, polygon);
  }
  if (element.type === "stroke") {
    return element.points.some((point) => pointInPolygon(point, polygon)) || polylineIntersectsPolygon(element.points, polygon);
  }
  if (isLineLikeShape(element)) {
    const start = boxLocalToWorld(element, { x: element.x, y: element.y + element.height / 2 });
    const end = boxLocalToWorld(element, { x: element.x + element.width, y: element.y + element.height / 2 });
    return pointInPolygon(start, polygon) || pointInPolygon(end, polygon) || polylineIntersectsPolygon([start, end], polygon);
  }
  const corners = boxCorners(element);
  return corners.some((point) => pointInPolygon(point, polygon))
    || polygon.some((point) => pointInPolygon(point, corners))
    || polylineIntersectsPolygon([...corners, corners[0]], polygon);
}

export function elementIntersectsBounds(element: BoardElement, bounds: Bounds, polyline?: readonly ScreenPoint[] | null): boolean {
  const rectangle = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY }
  ];
  if (polyline && polyline.length >= 2) {
    return polyline.some((point) => pointInBounds(point, bounds)) || polylineIntersectsPolygon(polyline, rectangle);
  }
  if (!boundsIntersect(elementBounds(element), bounds)) return false;
  if (isBoxElement(element)) {
    if (isLineLikeShape(element)) {
      const start = boxLocalToWorld(element, { x: element.x, y: element.y + element.height / 2 });
      const end = boxLocalToWorld(element, { x: element.x + element.width, y: element.y + element.height / 2 });
      return pointInBounds(start, bounds) || pointInBounds(end, bounds) || polylineIntersectsPolygon([start, end], rectangle);
    }
    const corners = boxCorners(element);
    return corners.some((point) => pointInBounds(point, bounds))
      || rectangle.some((point) => pointInPolygon(point, corners))
      || polylineIntersectsPolygon([...corners, corners[0]], rectangle);
  }
  const radius = (element.brush?.size ?? element.size) / 2;
  const expanded = { minX: bounds.minX - radius, minY: bounds.minY - radius, maxX: bounds.maxX + radius, maxY: bounds.maxY + radius };
  if (element.points.some((point) => pointInBounds(point, expanded))) return true;
  for (let index = 0; index < element.points.length - 1; index++) {
    const start = element.points[index];
    const end = element.points[index + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let minimum = 0;
    let maximum = 1;
    const clips: Array<[number, number]> = [
      [-dx, start.x - expanded.minX],
      [dx, expanded.maxX - start.x],
      [-dy, start.y - expanded.minY],
      [dy, expanded.maxY - start.y]
    ];
    let intersects = true;
    for (const [direction, distance] of clips) {
      if (direction === 0) {
        if (distance < 0) intersects = false;
        continue;
      }
      const ratio = distance / direction;
      if (direction < 0) minimum = Math.max(minimum, ratio);
      else maximum = Math.min(maximum, ratio);
      if (minimum > maximum) intersects = false;
    }
    if (intersects) return true;
  }
  return false;
}

function distanceToSegment(point: ScreenPoint, start: ScreenPoint, end: ScreenPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

export function hitTestElement(element: BoardElement, point: ScreenPoint, tolerance: number, polyline?: readonly ScreenPoint[] | null): boolean {
  if (polyline && polyline.length >= 2) {
    const polylineBounds = pointBounds(polyline);
    if (!polylineBounds) return false;
    const strokeHalf = element.type === "shape" ? element.strokeWidth / 2 : 0;
    const hitTol = Math.max(10, strokeHalf + tolerance);
    return pointInBounds(point, polylineBounds, hitTol) && distanceToPolyline(point, polyline) <= hitTol;
  }
  if (!pointInBounds(point, elementBounds(element), Math.max(tolerance, isLineLikeShape(element) ? 10 : 0))) return false;
  if (isLineLikeShape(element)) {
    const start = boxLocalToWorld(element, { x: element.x, y: element.y + element.height / 2 });
    const end = boxLocalToWorld(element, { x: element.x + element.width, y: element.y + element.height / 2 });
    const hitTol = Math.max(10, element.strokeWidth / 2 + tolerance);
    return distanceToSegment(point, start, end) <= hitTol;
  }
  if (isBoxElement(element)) {
    const centerX = element.x + element.width / 2;
    const centerY = element.y + element.height / 2;
    const radians = -element.rotation * Math.PI / 180;
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    const local = {
      x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians),
      y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians)
    };
    return pointInBounds(local, { minX: element.x, minY: element.y, maxX: element.x + element.width, maxY: element.y + element.height }, tolerance);
  }
  const radius = (element.brush?.size ?? element.size) / 2 + tolerance;
  if (element.points.length === 1) return Math.hypot(point.x - element.points[0].x, point.y - element.points[0].y) <= radius;
  for (let index = 0; index < element.points.length - 1; index++) {
    if (distanceToSegment(point, element.points[index], element.points[index + 1]) <= radius) return true;
  }
  return false;
}

export function scaleElementFromAnchor(element: BoardElement, source: BoardElement, anchor: ScreenPoint, scale: number): void {
  element.updatedAt = new Date().toISOString();
  if (isBoxElement(element) && isBoxElement(source)) {
    const sourceCenterX = source.x + source.width / 2;
    const sourceCenterY = source.y + source.height / 2;
    const centerX = anchor.x + (sourceCenterX - anchor.x) * scale;
    const centerY = anchor.y + (sourceCenterY - anchor.y) * scale;
    element.width = Math.max(12, source.width * scale);
    element.height = Math.max(12, source.height * scale);
    element.x = centerX - element.width / 2;
    element.y = centerY - element.height / 2;
    if (element.type === "text" && source.type === "text") {
      element.fontSize = Number(Math.min(96, Math.max(10, source.fontSize * scale)).toFixed(1));
    }
  } else if (element.type === "stroke" && source.type === "stroke") {
    element.size = source.size * scale;
    if (source.brush) element.brush = { ...source.brush, size: source.brush.size * scale };
    element.points = source.points.map((point) => ({
      ...point,
      x: anchor.x + (point.x - anchor.x) * scale,
      y: anchor.y + (point.y - anchor.y) * scale
    }));
  }
}

export function translateElement(element: BoardElement, source: BoardElement, dx: number, dy: number): void {
  element.updatedAt = new Date().toISOString();
  if (isBoxElement(element) && isBoxElement(source)) {
    element.x = source.x + dx;
    element.y = source.y + dy;
  } else if (element.type === "stroke" && source.type === "stroke") {
    element.points = source.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
  }
}

function clipRayToBounds(bounds: Bounds, dirX: number, dirY: number, gap = 6): ScreenPoint {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const hw = Math.max(1, (bounds.maxX - bounds.minX) / 2 + gap);
  const hh = Math.max(1, (bounds.maxY - bounds.minY) / 2 + gap);
  const scaleX = Math.abs(dirX) > 1e-6 ? hw / Math.abs(dirX) : Infinity;
  const scaleY = Math.abs(dirY) > 1e-6 ? hh / Math.abs(dirY) : Infinity;
  const t = Math.min(scaleX, scaleY);
  return { x: cx + dirX * t, y: cy + dirY * t };
}

export function syncConnectorGeometry(
  connector: BoardShape,
  startEl: BoardElement,
  endEl: BoardElement,
  now = new Date().toISOString()
): BoardShape {
  const sb = elementBounds(startEl);
  const eb = elementBounds(endEl);
  const scx = (sb.minX + sb.maxX) / 2;
  const scy = (sb.minY + sb.maxY) / 2;
  const ecx = (eb.minX + eb.maxX) / 2;
  const ecy = (eb.minY + eb.maxY) / 2;
  const dx = ecx - scx;
  const dy = ecy - scy;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-6 ? dx / len : 1;
  const uy = len > 1e-6 ? dy / len : 0;
  const p1 = clipRayToBounds(sb, ux, uy, 6);
  const p2 = clipRayToBounds(eb, -ux, -uy, 6);
  const vx = p2.x - p1.x;
  const vy = p2.y - p1.y;
  const rawDist = Math.hypot(vx, vy);
  const overlaps = (vx * ux + vy * uy) < 0;
  const start = overlaps ? { x: scx, y: scy } : p1;
  const end = overlaps ? { x: ecx, y: ecy } : p2;
  const dist = Math.max(20, overlaps ? len : rawDist);
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const height = Math.max(24, connector.height || 24);
  const angleDeg = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
  return {
    ...connector,
    x: midX - dist / 2,
    y: midY - height / 2,
    width: dist,
    height,
    rotation: angleDeg,
    updatedAt: now
  };
}

export function syncConnectedShapes(
  elements: BoardElement[],
  movedIds: ReadonlySet<string>,
  now = new Date().toISOString()
): { before: BoardShape[]; after: BoardShape[] } {
  const byId = new Map<string, BoardElement>();
  for (const el of elements) byId.set(el.id, el);
  const before: BoardShape[] = [];
  const after: BoardShape[] = [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.type !== "shape" || el.locked || movedIds.has(el.id)) continue;
    if (!el.startElementId || !el.endElementId) continue;
    if (!movedIds.has(el.startElementId) && !movedIds.has(el.endElementId)) continue;
    const startEl = byId.get(el.startElementId);
    const endEl = byId.get(el.endElementId);
    if (!startEl || !endEl) continue;
    const next = syncConnectorGeometry(el, startEl, endEl, now);
    if (
      Math.abs(next.x - el.x) < 1e-4 &&
      Math.abs(next.y - el.y) < 1e-4 &&
      Math.abs(next.width - el.width) < 1e-4 &&
      Math.abs(next.rotation - el.rotation) < 1e-4
    ) {
      continue;
    }
    before.push(deepClone(el));
    elements[i] = next;
    after.push(deepClone(next));
  }
  return { before, after };
}

export function resizeImageFromHandle(image: BoardImage, source: BoardImage, handle: ResizeHandle, point: ScreenPoint, minimumSize: number): void {
  const anchorX = handle.includes("w") ? source.x + source.width : source.x;
  const anchorY = handle.includes("n") ? source.y + source.height : source.y;
  const signX = handle.includes("w") ? -1 : 1;
  const signY = handle.includes("n") ? -1 : 1;
  const desiredWidth = Math.max(minimumSize, (point.x - anchorX) * signX);
  const desiredHeight = Math.max(minimumSize, (point.y - anchorY) * signY);
  const scale = Math.max(minimumSize / Math.min(source.width, source.height), Math.min(desiredWidth / source.width, desiredHeight / source.height));
  image.width = source.width * scale;
  image.height = source.height * scale;
  image.x = signX > 0 ? anchorX : anchorX - image.width;
  image.y = signY > 0 ? anchorY : anchorY - image.height;
  image.updatedAt = new Date().toISOString();
}

export function distanceToPolyline(point: ScreenPoint, points: readonly ScreenPoint[]): number {
  let best = Infinity;
  for (let index = 0; index < points.length - 1; index++) {
    best = Math.min(best, distanceToSegment(point, points[index], points[index + 1]));
  }
  return best;
}

export function polylineMidpoint(points: readonly ScreenPoint[]): ScreenPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  let total = 0;
  for (let index = 0; index < points.length - 1; index++) {
    total += Math.hypot(points[index + 1].x - points[index].x, points[index + 1].y - points[index].y);
  }
  if (total <= 1e-6) return { x: points[0].x, y: points[0].y };
  let remaining = total / 2;
  for (let index = 0; index < points.length - 1; index++) {
    const start = points[index];
    const end = points[index + 1];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (remaining <= length) {
      const ratio = length > 1e-6 ? remaining / length : 0;
      return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio };
    }
    remaining -= length;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}

/**
 * Three-segment orthogonal route between two elements: the end points land
 * `gap` pixels outside each box edge and every segment stays axis-aligned, so
 * architecture connectors never cut diagonally through nodes.
 */
function dedupePolylinePoints(raw: ScreenPoint[]): ScreenPoint[] {
  const result: ScreenPoint[] = [];
  for (const pt of raw) {
    const prev = result[result.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.5) result.push(pt);
  }
  if (result.length < 2 && raw.length >= 2) return [raw[0], raw[raw.length - 1]];
  return result;
}

export function computeOrthogonalConnectorPoints(startEl: BoardElement, endEl: BoardElement, gap = 6): ScreenPoint[] {
  const sb = elementBounds(startEl);
  const eb = elementBounds(endEl);
  const scx = (sb.minX + sb.maxX) / 2;
  const scy = (sb.minY + sb.maxY) / 2;
  const ecx = (eb.minX + eb.maxX) / 2;
  const ecy = (eb.minY + eb.maxY) / 2;
  if (Math.abs(ecx - scx) >= Math.abs(ecy - scy)) {
    const dir = ecx >= scx ? 1 : -1;
    const p1 = { x: dir > 0 ? sb.maxX + gap : sb.minX - gap, y: scy };
    const p2 = { x: dir > 0 ? eb.minX - gap : eb.maxX + gap, y: ecy };
    const midX = (p1.x + p2.x) / 2;
    return dedupePolylinePoints([p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2]);
  }
  const dir = ecy >= scy ? 1 : -1;
  const p1 = { x: scx, y: dir > 0 ? sb.maxY + gap : sb.minY - gap };
  const p2 = { x: ecx, y: dir > 0 ? eb.minY - gap : eb.maxY + gap };
  const midY = (p1.y + p2.y) / 2;
  return dedupePolylinePoints([p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2]);
}

/** World-space orthogonal routes for every resolvable orthogonal connector. */
export function orthogonalConnectorPolylines(elements: readonly BoardElement[]): Map<string, ScreenPoint[]> {
  const byId = new Map<string, BoardElement>();
  for (const element of elements) byId.set(element.id, element);
  const polylines = new Map<string, ScreenPoint[]>();
  for (const element of elements) {
    if (element.type !== "shape" || element.routing !== "orthogonal") continue;
    if (!element.startElementId || !element.endElementId) continue;
    const startEl = byId.get(element.startElementId);
    const endEl = byId.get(element.endElementId);
    if (!startEl || !endEl) continue;
    polylines.set(element.id, computeOrthogonalConnectorPoints(startEl, endEl));
  }
  return polylines;
}

export function handlePoints(bounds: Bounds): Record<ResizeHandle, ScreenPoint> {
  return {
    nw: { x: bounds.minX, y: bounds.minY },
    ne: { x: bounds.maxX, y: bounds.minY },
    se: { x: bounds.maxX, y: bounds.maxY },
    sw: { x: bounds.minX, y: bounds.maxY }
  };
}
