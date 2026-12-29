import { BoardData, BoardElement, Point } from "../model/types";
import { visitElement } from "../model/element-visitor";

interface CachedStrokeEntry {
  kind: "stroke";
  json: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean | undefined;
  tool: string;
  color: string;
  size: number;
  opacity: number | undefined;
  brushKind: string | undefined;
  brushColor: string | undefined;
  brushSize: number | undefined;
  brushOpacity: number | undefined;
  brushPressure: string | undefined;
  brushInkEngine: string | undefined;
  brushStabilization: number | undefined;
  brushTaper: number | undefined;
  pointsSnapshot: Float64Array;
}

function sameNumber(a: number, b: number): boolean {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

function strokePointsMatchSnapshot(pts: readonly Point[], snap: Float64Array): boolean {
  const len = pts.length;
  if (snap.length !== len * 4) return false;
  for (let i = 0; i < len; i++) {
    const p = pts[i];
    const j = i * 4;
    if (
      !sameNumber(p.x, snap[j]) ||
      !sameNumber(p.y, snap[j + 1]) ||
      !sameNumber(p.pressure, snap[j + 2]) ||
      !sameNumber(p.time, snap[j + 3])
    ) {
      return false;
    }
  }
  return true;
}

function snapshotStrokePoints(pts: readonly Point[]): Float64Array {
  const snap = new Float64Array(pts.length * 4);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const j = i * 4;
    snap[j] = p.x;
    snap[j + 1] = p.y;
    snap[j + 2] = p.pressure;
    snap[j + 3] = p.time;
  }
  return snap;
}

interface CachedImageEntry {
  kind: "image";
  json: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean | undefined;
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

interface CachedTextEntry {
  kind: "text";
  json: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean | undefined;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  text: string;
  fontSize: number;
  color: string;
  backgroundColor: string | undefined;
  variant: string;
}

interface CachedNoteEntry {
  kind: "note";
  json: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean | undefined;
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  title: string | undefined;
}

interface CachedShapeEntry {
  kind: "shape";
  json: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean | undefined;
  shapeKind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  strokeColor: string;
  fillColor: string | undefined;
  strokeWidth: number;
  opacity: number | undefined;
  label: string | undefined;
  labelFontSize: number | undefined;
  startElementId: string | undefined;
  endElementId: string | undefined;
  lineStyle: string | undefined;
  routing: string | undefined;
}

type CachedElementEntry = CachedStrokeEntry | CachedImageEntry | CachedTextEntry | CachedNoteEntry | CachedShapeEntry;

const serializedElementCache = new WeakMap<BoardElement, CachedElementEntry>();

function persistentElement(element: BoardElement): BoardElement {
  const base = {
    id: element.id,
    type: element.type,
    createdAt: element.createdAt,
    updatedAt: element.updatedAt,
    locked: element.locked
  };
  return visitElement<BoardElement>(element, {
    image: element => ({
      ...base,
      type: "image",
      path: element.path,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      crop: {
        x: element.crop.x,
        y: element.crop.y,
        width: element.crop.width,
        height: element.crop.height
      }
    }),
    stroke: element => ({
      ...base,
      type: "stroke",
      tool: element.tool,
      color: element.color,
      size: element.size,
      opacity: element.opacity,
      brush: element.brush ? (() => {
        const persistedBrush: NonNullable<typeof element.brush> = {
          kind: element.brush.kind, color: element.brush.color, size: element.brush.size,
          opacity: element.brush.opacity, pressure: element.brush.pressure
        };
        if (element.brush.inkEngine !== undefined) persistedBrush.inkEngine = element.brush.inkEngine;
        if (element.brush.stabilization !== undefined) persistedBrush.stabilization = element.brush.stabilization;
        if (element.brush.taper !== undefined) persistedBrush.taper = element.brush.taper;
        return persistedBrush;
      })() : undefined,
      points: element.points.map(point => ({ x: point.x, y: point.y, pressure: point.pressure, time: point.time }))
    }),
    text: element => ({
      ...base,
      type: "text",
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      text: element.text,
      fontSize: element.fontSize,
      color: element.color,
      backgroundColor: element.backgroundColor,
      variant: element.variant
    }),
    note: element => ({
      ...base,
      type: "note",
      path: element.path,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      title: element.title
    }),
    shape: element => ({
      ...base,
      type: "shape",
      kind: element.kind,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      strokeColor: element.strokeColor,
      fillColor: element.fillColor,
      strokeWidth: element.strokeWidth,
      opacity: element.opacity,
      label: element.label,
      labelFontSize: element.labelFontSize,
      startElementId: element.startElementId,
      endElementId: element.endElementId,
      lineStyle: element.lineStyle,
      routing: element.routing
    })
  });
}

function serializeElementCached(element: BoardElement): string {
  const cached = serializedElementCache.get(element);
  if (element.type === "stroke") {
    const pts = element.points;
    const b = element.brush;
    if (
      cached &&
      cached.kind === "stroke" &&
      cached.id === element.id &&
      cached.createdAt === element.createdAt &&
      cached.updatedAt === element.updatedAt &&
      cached.locked === element.locked &&
      cached.tool === element.tool &&
      cached.color === element.color &&
      sameNumber(cached.size, element.size) &&
      (cached.opacity === element.opacity || (cached.opacity !== undefined && element.opacity !== undefined && sameNumber(cached.opacity, element.opacity))) &&
      cached.brushKind === b?.kind &&
      cached.brushColor === b?.color &&
      (cached.brushSize === b?.size || (cached.brushSize !== undefined && b?.size !== undefined && sameNumber(cached.brushSize, b.size))) &&
      (cached.brushOpacity === b?.opacity || (cached.brushOpacity !== undefined && b?.opacity !== undefined && sameNumber(cached.brushOpacity, b.opacity))) &&
      cached.brushPressure === b?.pressure &&
      cached.brushInkEngine === b?.inkEngine &&
      (cached.brushStabilization === b?.stabilization || (cached.brushStabilization !== undefined && b?.stabilization !== undefined && sameNumber(cached.brushStabilization, b.stabilization))) &&
      (cached.brushTaper === b?.taper || (cached.brushTaper !== undefined && b?.taper !== undefined && sameNumber(cached.brushTaper, b.taper))) &&
      strokePointsMatchSnapshot(pts, cached.pointsSnapshot)
    ) {
      return cached.json;
    }
    const json = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "stroke",
      json,
      id: element.id,
      createdAt: element.createdAt,
      updatedAt: element.updatedAt,
      locked: element.locked,
      tool: element.tool,
      color: element.color,
      size: element.size,
      opacity: element.opacity,
      brushKind: b?.kind,
      brushColor: b?.color,
      brushSize: b?.size,
      brushOpacity: b?.opacity,
      brushPressure: b?.pressure,
      brushInkEngine: b?.inkEngine,
      brushStabilization: b?.stabilization,
      brushTaper: b?.taper,
      pointsSnapshot: snapshotStrokePoints(pts)
    });
    return json;
  }

  if (element.type === "text") {
    if (
      cached &&
      cached.kind === "text" &&
      cached.id === element.id &&
      cached.createdAt === element.createdAt &&
      cached.updatedAt === element.updatedAt &&
      cached.locked === element.locked &&
      cached.x === element.x &&
      cached.y === element.y &&
      cached.width === element.width &&
      cached.height === element.height &&
      cached.rotation === element.rotation &&
      cached.text === element.text &&
      cached.fontSize === element.fontSize &&
      cached.color === element.color &&
      cached.backgroundColor === element.backgroundColor &&
      cached.variant === element.variant
    ) {
      return cached.json;
    }
    const json = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "text",
      json,
      id: element.id,
      createdAt: element.createdAt,
      updatedAt: element.updatedAt,
      locked: element.locked,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      text: element.text,
      fontSize: element.fontSize,
      color: element.color,
      backgroundColor: element.backgroundColor,
      variant: element.variant
    });
    return json;
  }

  if (element.type === "note") {
    if (
      cached &&
      cached.kind === "note" &&
      cached.id === element.id &&
      cached.createdAt === element.createdAt &&
      cached.updatedAt === element.updatedAt &&
      cached.locked === element.locked &&
      cached.path === element.path &&
      cached.x === element.x &&
      cached.y === element.y &&
      cached.width === element.width &&
      cached.height === element.height &&
      cached.rotation === element.rotation &&
      cached.title === element.title
    ) {
      return cached.json;
    }
    const json = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "note",
      json,
      id: element.id,
      createdAt: element.createdAt,
      updatedAt: element.updatedAt,
      locked: element.locked,
      path: element.path,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      title: element.title
    });
    return json;
  }

  if (element.type === "shape") {
    if (
      cached &&
      cached.kind === "shape" &&
      cached.id === element.id &&
      cached.createdAt === element.createdAt &&
      cached.updatedAt === element.updatedAt &&
      cached.locked === element.locked &&
      cached.shapeKind === element.kind &&
      cached.x === element.x &&
      cached.y === element.y &&
      cached.width === element.width &&
      cached.height === element.height &&
      cached.rotation === element.rotation &&
      cached.strokeColor === element.strokeColor &&
      cached.fillColor === element.fillColor &&
      cached.strokeWidth === element.strokeWidth &&
      cached.opacity === element.opacity &&
      cached.label === element.label &&
      cached.labelFontSize === element.labelFontSize &&
      cached.startElementId === element.startElementId &&
      cached.endElementId === element.endElementId &&
      cached.lineStyle === element.lineStyle &&
      cached.routing === element.routing
    ) {
      return cached.json;
    }
    const json = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "shape",
      json,
      id: element.id,
      createdAt: element.createdAt,
      updatedAt: element.updatedAt,
      locked: element.locked,
      shapeKind: element.kind,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      strokeColor: element.strokeColor,
      fillColor: element.fillColor,
      strokeWidth: element.strokeWidth,
      opacity: element.opacity,
      label: element.label,
      labelFontSize: element.labelFontSize,
      startElementId: element.startElementId,
      endElementId: element.endElementId,
      lineStyle: element.lineStyle,
      routing: element.routing
    });
    return json;
  }

  const c = element.crop;
  if (
    cached &&
    cached.kind === "image" &&
    cached.id === element.id &&
    cached.createdAt === element.createdAt &&
    cached.updatedAt === element.updatedAt &&
    cached.locked === element.locked &&
    cached.path === element.path &&
    cached.x === element.x &&
    cached.y === element.y &&
    cached.width === element.width &&
    cached.height === element.height &&
    cached.rotation === element.rotation &&
    cached.cropX === c.x &&
    cached.cropY === c.y &&
    cached.cropW === c.width &&
    cached.cropH === c.height
  ) {
    return cached.json;
  }
  const json = JSON.stringify(persistentElement(element));
  serializedElementCache.set(element, {
    kind: "image",
    json,
    id: element.id,
    createdAt: element.createdAt,
    updatedAt: element.updatedAt,
    locked: element.locked,
    path: element.path,
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
    cropX: c.x,
    cropY: c.y,
    cropW: c.width,
    cropH: c.height
  });
  return json;
}

export function invalidateSerializedElementCache(element: BoardElement): void {
  serializedElementCache.delete(element);
}

export function serializeBoardUncached(board: BoardData): string {
  const revision = {
    documentId: board.revision.documentId,
    revisionId: board.revision.revisionId,
    parentRevisionId: board.revision.parentRevisionId,
    ancestors: [...board.revision.ancestors],
    generation: board.revision.generation
  };
  const camera = { x: board.camera.x, y: board.camera.y, zoom: board.camera.zoom };
  const fragments = board.elements.map((element) => JSON.stringify(persistentElement(element)));
  return `{"schemaVersion":${JSON.stringify(board.schemaVersion)},"updatedAt":${JSON.stringify(board.updatedAt)},"revision":${JSON.stringify(revision)},"camera":${JSON.stringify(camera)},"elements":[${fragments.join(",")}]}`;
}

export function serializeBoard(board: BoardData): string {
  const revision = {
    documentId: board.revision.documentId,
    revisionId: board.revision.revisionId,
    parentRevisionId: board.revision.parentRevisionId,
    ancestors: [...board.revision.ancestors],
    generation: board.revision.generation
  };
  const camera = { x: board.camera.x, y: board.camera.y, zoom: board.camera.zoom };
  const elements = board.elements;
  const fragments = new Array<string>(elements.length);
  for (let i = 0; i < elements.length; i++) {
    fragments[i] = serializeElementCached(elements[i]);
  }
  return `{"schemaVersion":${JSON.stringify(board.schemaVersion)},"updatedAt":${JSON.stringify(board.updatedAt)},"revision":${JSON.stringify(revision)},"camera":${JSON.stringify(camera)},"elements":[${fragments.join(",")}]}`;
}

export function isExternalContent(current: string, lastSaved: string, pendingWrite: string | null): boolean {
  return current !== lastSaved && (pendingWrite === null || current !== pendingWrite);
}
