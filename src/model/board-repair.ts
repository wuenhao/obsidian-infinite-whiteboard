import {
  BoardData,
  BoardElement,
  BoardImage,
  BoardNoteCard,
  BoardShape,
  BoardText,
  BrushKind,
  DEFAULT_SETTINGS,
  Point,
  SCHEMA_VERSION,
  ShapeKind,
  Stroke
} from "./types";
import { t } from "../i18n";
import { createBoardRevision } from "./revision";
import { isVaultRelativePath } from "./vault-path";
import { isPaperStroke, versionStrokeId } from "../rendering/ink-version";
import { makeId } from "./board";

type UnknownRecord = Record<string, unknown>;

export interface BoardRepairResult {
  board: BoardData;
  warnings: string[];
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function repairPoint(value: unknown): Point | null {
  if (!isRecord(value)) return null;
  const x = typeof value.x === "number" && Number.isFinite(value.x) ? value.x : Number.NaN;
  const y = typeof value.y === "number" && Number.isFinite(value.y) ? value.y : Number.NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x,
    y,
    pressure: Math.min(1, Math.max(0, finite(value.pressure, 0.25))),
    time: finite(value.time, 0)
  };
}

function repairStroke(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): Stroke | null {
  if (!Array.isArray(value.points)) {
    warnings.push(t("repair.missingPoints", { index: index + 1 }));
    return null;
  }
  const points: Point[] = [];
  let droppedPoints = 0;
  for (let i = 0; i < value.points.length; i++) {
    const point = repairPoint(value.points[i]);
    if (point) points.push(point);
    else droppedPoints += 1;
  }
  if (droppedPoints > 0) {
    warnings.push(t("repair.droppedPoints", { index: index + 1, count: droppedPoints }));
  }
  if (!points.length) {
    warnings.push(t("repair.noUsablePoints", { index: index + 1 }));
    return null;
  }
  const rawTool = value.tool;
  const kind: BrushKind = rawTool === "highlighter" ? "highlighter" : rawTool === "ballpoint" ? "ballpoint" : "pen";
  if (rawTool !== "pen" && rawTool !== "highlighter" && rawTool !== "ballpoint") {
    warnings.push(t("repair.unknownStrokeTool", { index: index + 1 }));
  }
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const color = typeof value.color === "string" && value.color ? value.color : defaults.color;
  const size = Math.max(0.1, finite(value.size, defaults.size));
  const opacity = Math.min(1, Math.max(0.01, finite(value.opacity, kind === "highlighter" ? 0.32 : 1)));
  const rawBrush = isRecord(value.brush) ? value.brush : {};
  const pressure = rawBrush.pressure === "off" || rawBrush.pressure === "soft" || rawBrush.pressure === "standard" || rawBrush.pressure === "strong"
    ? rawBrush.pressure
    : defaults.pressure;
  const now = new Date().toISOString();
  let id = typeof value.id === "string" && value.id ? value.id : makeId("stroke", seenIds);
  if (seenIds.has(id)) {
    id = makeId(versionStrokeId("stroke", isPaperStroke(id)), seenIds);
    warnings.push(t("repair.duplicateStrokeId", { index: index + 1 }));
  }
  seenIds.add(id);
  const inkEngine = rawBrush.inkEngine === "classic" || rawBrush.inkEngine === "calligraphy" ? rawBrush.inkEngine : undefined;
  const stabilization = typeof rawBrush.stabilization === "number" && Number.isFinite(rawBrush.stabilization)
    ? Math.min(1, Math.max(0, rawBrush.stabilization))
    : undefined;
  const taper = typeof rawBrush.taper === "number" && Number.isFinite(rawBrush.taper)
    ? Math.min(1, Math.max(0, rawBrush.taper))
    : undefined;
  const repairedBrush: Stroke["brush"] = {
    kind,
    color: typeof rawBrush.color === "string" && rawBrush.color ? rawBrush.color : color,
    size: Math.max(0.1, finite(rawBrush.size, size)),
    opacity: Math.min(1, Math.max(0.01, finite(rawBrush.opacity, opacity))),
    pressure
  };
  if (inkEngine !== undefined) repairedBrush.inkEngine = inkEngine;
  if (stabilization !== undefined) repairedBrush.stabilization = stabilization;
  if (taper !== undefined) repairedBrush.taper = taper;
  return {
    id,
    type: "stroke",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    tool: kind,
    color,
    size,
    opacity,
    brush: repairedBrush,
    points
  };
}

function repairImage(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): BoardImage | null {
  if (typeof value.path !== "string" || !value.path || !isVaultRelativePath(value.path)) {
    warnings.push(t("repair.invalidImagePath", { index: index + 1 }));
    return null;
  }
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) {
    warnings.push(t("repair.invalidImageSize", { index: index + 1 }));
    return null;
  }
  const rawCrop = isRecord(value.crop) ? value.crop : {};
  const cropX = Math.min(0.9999, Math.max(0, finite(rawCrop.x, 0)));
  const cropY = Math.min(0.9999, Math.max(0, finite(rawCrop.y, 0)));
  const cropWidth = Math.min(1 - cropX, Math.max(0.0001, finite(rawCrop.width, 1)));
  const cropHeight = Math.min(1 - cropY, Math.max(0.0001, finite(rawCrop.height, 1)));
  const now = new Date().toISOString();
  let id = typeof value.id === "string" && value.id ? value.id : makeId("image", seenIds);
  if (seenIds.has(id)) {
    id = makeId("image", seenIds);
    warnings.push(t("repair.duplicateImageId", { index: index + 1 }));
  }
  seenIds.add(id);
  return {
    id,
    type: "image",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    path: value.path,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: ((finite(value.rotation, 0) % 360) + 360) % 360,
    crop: { x: cropX, y: cropY, width: cropWidth, height: cropHeight }
  };
}

const REPAIR_SHAPE_KINDS = new Set<ShapeKind>(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);

function allocateRepairId(value: UnknownRecord, prefix: string, seenIds: Set<string>, warnings: string[], index: number, label: string): string {
  let id = typeof value.id === "string" && value.id ? value.id : makeId(prefix, seenIds);
  if (seenIds.has(id)) {
    id = makeId(prefix, seenIds);
    warnings.push(t("repair.duplicateElementId", { label, index: index + 1 }));
  }
  seenIds.add(id);
  return id;
}

function repairText(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): BoardText | null {
  const width = Math.max(24, finite(value.width, 220));
  const height = Math.max(24, finite(value.height, 140));
  const variant = value.variant === "sticky" ? "sticky" : "text";
  const text = typeof value.text === "string" ? value.text : "";
  const now = new Date().toISOString();
  const id = allocateRepairId(value, "text", seenIds, warnings, index, t("repair.entityText"));
  return {
    id,
    type: "text",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: ((finite(value.rotation, 0) % 360) + 360) % 360,
    text,
    fontSize: Math.min(96, Math.max(10, finite(value.fontSize, variant === "sticky" ? 18 : 20))),
    color: typeof value.color === "string" && value.color ? value.color : "#1c1c1e",
    backgroundColor: typeof value.backgroundColor === "string" && value.backgroundColor ? value.backgroundColor : undefined,
    variant
  };
}

function repairNoteCard(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): BoardNoteCard | null {
  if (typeof value.path !== "string" || !value.path || !isVaultRelativePath(value.path)) {
    warnings.push(t("repair.invalidNotePath", { index: index + 1 }));
    return null;
  }
  const width = finite(value.width, 260);
  const height = finite(value.height, 150);
  if (!(width > 0) || !(height > 0)) {
    warnings.push(t("repair.invalidNoteSize", { index: index + 1 }));
    return null;
  }
  const now = new Date().toISOString();
  const id = allocateRepairId(value, "note", seenIds, warnings, index, t("repair.entityNote"));
  return {
    id,
    type: "note",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    path: value.path,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: ((finite(value.rotation, 0) % 360) + 360) % 360,
    title: typeof value.title === "string" && value.title ? value.title : undefined
  };
}

function repairShape(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): BoardShape | null {
  const rawKind = typeof value.kind === "string" && REPAIR_SHAPE_KINDS.has(value.kind as ShapeKind) ? (value.kind as ShapeKind) : "rectangle";
  if (value.kind !== rawKind) warnings.push(t("repair.unknownShapeKind", { index: index + 1 }));
  const width = Math.max(12, finite(value.width, 160));
  const height = Math.max(12, finite(value.height, 100));
  const now = new Date().toISOString();
  const id = allocateRepairId(value, "shape", seenIds, warnings, index, t("repair.entityShape"));
  return {
    id,
    type: "shape",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    kind: rawKind,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: ((finite(value.rotation, 0) % 360) + 360) % 360,
    strokeColor: typeof value.strokeColor === "string" && value.strokeColor ? value.strokeColor : "#1c1c1e",
    fillColor: typeof value.fillColor === "string" && value.fillColor ? value.fillColor : undefined,
    strokeWidth: Math.min(32, Math.max(1, finite(value.strokeWidth, 2.5))),
    opacity: value.opacity !== undefined ? Math.min(1, Math.max(0.05, finite(value.opacity, 1))) : undefined,
    label: typeof value.label === "string" && value.label ? value.label : undefined,
    labelFontSize: value.labelFontSize !== undefined ? Math.min(72, Math.max(10, finite(value.labelFontSize, 14))) : undefined,
    startElementId: typeof value.startElementId === "string" && value.startElementId ? value.startElementId : undefined,
    endElementId: typeof value.endElementId === "string" && value.endElementId ? value.endElementId : undefined,
    lineStyle: value.lineStyle === "solid" || value.lineStyle === "dashed" ? value.lineStyle : undefined,
    routing: value.routing === "straight" || value.routing === "orthogonal" ? value.routing : undefined
  };
}

/**
 * Best-effort read-only recovery for slightly malformed legacy board JSON.
 * Never mutates the source string; caller must write the repaired board to a NEW file.
 */
export function repairDamagedBoard(raw: string): BoardRepairResult | null {
  let source: unknown;
  try {
    source = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(source)) return null;
  const warnings: string[] = [];
  if (typeof source.schemaVersion === "number" && source.schemaVersion > SCHEMA_VERSION) {
    warnings.push(t("repair.futureSchema", { version: String(source.schemaVersion) }));
  }
  const rawList: unknown[] = [];
  if (Array.isArray(source.elements)) rawList.push(...(source.elements as unknown[]));
  if (Array.isArray(source.images)) rawList.push(...(source.images as unknown[]));
  if (Array.isArray(source.strokes)) rawList.push(...(source.strokes as unknown[]));
  if (!rawList.length && !Array.isArray(source.elements) && !Array.isArray(source.strokes) && !Array.isArray(source.images)) {
    return null;
  }

  const seenIds = new Set<string>();
  const elements: BoardElement[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!isRecord(item)) {
      warnings.push(t("repair.nonObject", { index: i + 1 }));
      continue;
    }
    if (item.type === "stroke" || (!item.type && Array.isArray(item.points))) {
      const stroke = repairStroke(item, seenIds, warnings, i);
      if (stroke) elements.push(stroke);
    } else if (item.type === "image" || (!item.type && typeof item.path === "string" && item.type !== "note")) {
      const image = repairImage(item, seenIds, warnings, i);
      if (image) elements.push(image);
    } else if (item.type === "text") {
      const text = repairText(item, seenIds, warnings, i);
      if (text) elements.push(text);
    } else if (item.type === "note") {
      const note = repairNoteCard(item, seenIds, warnings, i);
      if (note) elements.push(note);
    } else if (item.type === "shape") {
      const shape = repairShape(item, seenIds, warnings, i);
      if (shape) elements.push(shape);
    } else {
      warnings.push(t("repair.unknownType", { index: i + 1 }));
    }
  }

  const rawCamera = isRecord(source.camera) ? source.camera : {};
  const board: BoardData = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    revision: createBoardRevision(),
    camera: {
      x: finite(rawCamera.x, 0),
      y: finite(rawCamera.y, 0),
      zoom: Math.min(8, Math.max(0.1, finite(rawCamera.zoom, 1)))
    },
    elements
  };
  return { board, warnings };
}
