import { isPaperStroke, versionStrokeId } from "../rendering/ink-version";
import { Point, ScreenPoint, Stroke } from "../model/types";
import { hitTestElement } from "../selection/geometry";

export interface StrokeEraseResult {
  changed: boolean;
  fragments: Stroke[];
}

export function sampleEraserPath(previous: ScreenPoint | null, current: ScreenPoint, spacing: number): ScreenPoint[] {
  if (!previous) return [current];
  const distance = Math.hypot(current.x - previous.x, current.y - previous.y);
  const steps = Math.min(512, Math.max(1, Math.ceil(distance / Math.max(0.1, spacing))));
  const points: ScreenPoint[] = [];
  for (let step = 1; step <= steps; step++) {
    const amount = step / steps;
    points.push({
      x: previous.x + (current.x - previous.x) * amount,
      y: previous.y + (current.y - previous.y) * amount
    });
  }
  return points;
}

function interpolate(start: Point, end: Point, amount: number): Point {
  return {
    x: start.x + (end.x - start.x) * amount,
    y: start.y + (end.y - start.y) * amount,
    pressure: start.pressure + (end.pressure - start.pressure) * amount,
    time: start.time + (end.time - start.time) * amount
  };
}

function distanceSquared(point: Point, center: ScreenPoint): number {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return dx * dx + dy * dy;
}

function segmentCircleOverlap(start: Point, end: Point, center: ScreenPoint, radius: number): [number, number] | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const a = dx * dx + dy * dy;
  if (a <= Number.EPSILON) return distanceSquared(start, center) <= radius * radius ? [0, 1] : null;
  const fx = start.x - center.x;
  const fy = start.y - center.y;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant <= 0) return null;
  const root = Math.sqrt(discriminant);
  const enter = Math.max(0, (-b - root) / (2 * a));
  const exit = Math.min(1, (-b + root) / (2 * a));
  if (exit - enter <= 1e-9) return null;
  return [enter, exit];
}

function pushDistinct(points: Point[], point: Point): void {
  const previous = points[points.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > 1e-6) points.push(point);
}

export function eraseStrokeAt(
  stroke: Stroke,
  center: ScreenPoint,
  eraserRadius: number,
  makeFragmentId: () => string
): StrokeEraseResult {
  const strokeRadius = (stroke.brush?.size ?? stroke.size) / 2;
  const radius = Math.max(0, eraserRadius) + strokeRadius;
  const radiusSquared = radius * radius;
  if (stroke.points.length === 1) {
    if (distanceSquared(stroke.points[0], center) > radiusSquared) return { changed: false, fragments: [stroke] };
    return { changed: true, fragments: [] };
  }

  const pointFragments: Point[][] = [];
  let current: Point[] | null = null;
  let removed = false;
  const finishCurrent = (): void => {
    if (current?.length) pointFragments.push(current);
    current = null;
  };

  for (let index = 0; index < stroke.points.length - 1; index++) {
    const start = stroke.points[index];
    const end = stroke.points[index + 1];
    const overlap = segmentCircleOverlap(start, end, center, radius);
    if (!overlap) {
      if (!current) current = [];
      pushDistinct(current, start);
      pushDistinct(current, end);
      continue;
    }
    const [enter, exit] = overlap;
    if (enter > 1e-9) {
      if (!current) current = [];
      pushDistinct(current, start);
      pushDistinct(current, interpolate(start, end, enter));
    }
    removed = true;
    finishCurrent();
    if (1 - exit > 1e-9) {
      current = [];
      pushDistinct(current, interpolate(start, end, exit));
      pushDistinct(current, end);
    }
  }
  finishCurrent();

  if (!removed) return { changed: false, fragments: [stroke] };
  const updatedAt = new Date().toISOString();
  const baseBrush = stroke.brush ? (() => {
    const next: NonNullable<Stroke["brush"]> = {
      kind: stroke.brush.kind,
      color: stroke.brush.color,
      size: stroke.brush.size,
      opacity: stroke.brush.opacity,
      pressure: stroke.brush.pressure
    };
    if (stroke.brush.inkEngine !== undefined) next.inkEngine = stroke.brush.inkEngine;
    if (stroke.brush.stabilization !== undefined) next.stabilization = stroke.brush.stabilization;
    if (stroke.brush.taper !== undefined) next.taper = stroke.brush.taper;
    return next;
  })() : undefined;
  return {
    changed: true,
    fragments: pointFragments.map((points, index) => ({
      id: index === 0 ? stroke.id : versionStrokeId(makeFragmentId(), isPaperStroke(stroke.id)),
      type: "stroke",
      createdAt: stroke.createdAt,
      updatedAt,
      locked: stroke.locked,
      tool: stroke.tool,
      color: stroke.color,
      size: stroke.size,
      opacity: stroke.opacity,
      brush: baseBrush ? { ...baseBrush } : undefined,
      points
    }))
  };
}

export function eraseWholeStrokeAt(stroke: Stroke, center: ScreenPoint, eraserRadius: number): StrokeEraseResult {
  return hitTestElement(stroke, center, Math.max(0, eraserRadius))
    ? { changed: true, fragments: [] }
    : { changed: false, fragments: [stroke] };
}
