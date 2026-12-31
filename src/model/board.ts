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
import { migrateBoard } from "./migrations";
import { createBoardRevision, normalizeBoardRevision } from "./revision";
import { isVaultRelativePath } from "./vault-path";
import { validateDocumentContract } from "./document-contract";

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function normalizePoint(value: unknown): Point | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as UnknownRecord;
  const x = typeof record.x === "number" && Number.isFinite(record.x) ? record.x : Number.NaN;
  const y = typeof record.y === "number" && Number.isFinite(record.y) ? record.y : Number.NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const rawPressure = record.pressure;
  const pressure = typeof rawPressure === "number" && Number.isFinite(rawPressure) ? rawPressure : 0.25;
  const rawTime = record.time;
  const time = typeof rawTime === "number" && Number.isFinite(rawTime) ? rawTime : 0;
  return {
    x,
    y,
    pressure: pressure > 1 ? 1 : pressure < 0 ? 0 : pressure,
    time
  };
}

function normalizeStroke(value: unknown): Stroke | null {
  if (!isRecord(value) || !Array.isArray(value.points)) return null;
  const rawTool = value.tool;
  if (rawTool !== "pen" && rawTool !== "highlighter" && rawTool !== "ballpoint") return null;
  const kind: BrushKind = rawTool === "highlighter" ? "highlighter" : rawTool === "ballpoint" ? "ballpoint" : "pen";
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const color = typeof value.color === "string" ? value.color : defaults.color;
  const size = Math.max(0.1, finite(value.size, defaults.size));
  const opacity = Math.min(1, Math.max(0.01, finite(value.opacity, kind === "highlighter" ? 0.32 : 1)));
  const rawBrush = isRecord(value.brush) ? value.brush : {};
  const pressure = rawBrush.pressure === "off" || rawBrush.pressure === "soft" || rawBrush.pressure === "standard" || rawBrush.pressure === "strong"
    ? rawBrush.pressure
    : defaults.pressure;
  const rawPoints = value.points;
  const count = rawPoints.length;
  if (count === 0) return null;
  const points = new Array<Point>(count);
  for (let i = 0; i < count; i++) {
    const point = normalizePoint(rawPoints[i]);
    if (!point) return null;
    points[i] = point;
  }
  const now = new Date().toISOString();
  const inkEngine = rawBrush.inkEngine === "classic" || rawBrush.inkEngine === "calligraphy" ? rawBrush.inkEngine : undefined;
  const stabilization = typeof rawBrush.stabilization === "number" && Number.isFinite(rawBrush.stabilization)
    ? Math.min(1, Math.max(0, rawBrush.stabilization))
    : undefined;
  const taper = typeof rawBrush.taper === "number" && Number.isFinite(rawBrush.taper)
    ? Math.min(1, Math.max(0, rawBrush.taper))
    : undefined;
  const normalizedBrush: Stroke["brush"] = {
    kind,
    color: typeof rawBrush.color === "string" ? rawBrush.color : color,
    size: Math.max(0.1, finite(rawBrush.size, size)),
    opacity: Math.min(1, Math.max(0.01, finite(rawBrush.opacity, opacity))),
    pressure
  };
  if (inkEngine !== undefined) normalizedBrush.inkEngine = inkEngine;
  if (stabilization !== undefined) normalizedBrush.stabilization = stabilization;
  if (taper !== undefined) normalizedBrush.taper = taper;
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("stroke"),
    type: "stroke",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    tool: kind,
    color,
    size,
    opacity,
    brush: normalizedBrush,
    points
  };
}

function normalizeImage(value: unknown): BoardImage | null {
  if (!isRecord(value) || typeof value.path !== "string" || !value.path) return null;
  if (!isVaultRelativePath(value.path)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const rawCrop = isRecord(value.crop) ? value.crop : {};
  const cropX = Math.min(0.9999, Math.max(0, finite(rawCrop.x, 0)));
  const cropY = Math.min(0.9999, Math.max(0, finite(rawCrop.y, 0)));
  const cropWidth = Math.min(1 - cropX, Math.max(0.0001, finite(rawCrop.width, 1)));
  const cropHeight = Math.min(1 - cropY, Math.max(0.0001, finite(rawCrop.height, 1)));
  const now = new Date().toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("image"),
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

const VALID_SHAPE_KINDS = new Set<ShapeKind>(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);

function normalizeText(value: unknown): BoardText | null {
  if (!isRecord(value)) return null;
  if (value.variant !== "text" && value.variant !== "sticky") return null;
  if (typeof value.text !== "string") return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = new Date().toISOString();
  const defaultFontSize = value.variant === "sticky" ? 18 : 20;
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("text"),
    type: "text",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: ((finite(value.rotation, 0) % 360) + 360) % 360,
    text: value.text,
    fontSize: Math.min(96, Math.max(10, finite(value.fontSize, defaultFontSize))),
    color: typeof value.color === "string" && value.color ? value.color : "#1c1c1e",
    backgroundColor: typeof value.backgroundColor === "string" && value.backgroundColor ? value.backgroundColor : undefined,
    variant: value.variant
  };
}

function normalizeNoteCard(value: unknown): BoardNoteCard | null {
  if (!isRecord(value) || typeof value.path !== "string" || !value.path) return null;
  if (!isVaultRelativePath(value.path)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = new Date().toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("note"),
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

function normalizeShape(value: unknown): BoardShape | null {
  if (!isRecord(value) || typeof value.kind !== "string" || !VALID_SHAPE_KINDS.has(value.kind as ShapeKind)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = new Date().toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("shape"),
    type: "shape",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || undefined,
    kind: value.kind as ShapeKind,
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

export function emptyBoard(): BoardData {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    revision: createBoardRevision(),
    camera: { x: 0, y: 0, zoom: 1 },
    elements: []
  };
}

export function cloneBoard(data: BoardData): BoardData {
  return JSON.parse(JSON.stringify(data)) as BoardData;
}

let idCounter = 0;

export function makeId(prefix: string, usedIds?: Pick<ReadonlySet<string>, "has">): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const uuid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    const candidate = `${prefix}-${uuid}`;
    if (!usedIds?.has(candidate)) return candidate;
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
    if (!usedIds?.has(candidate)) return candidate;
  }
  throw new Error("Unable to allocate a unique element ID");
}

export interface ParsedBoardResult {
  board: BoardData;
  sourceSchemaVersion: number;
}

export function parseBoardWithSourceVersion(raw: string): ParsedBoardResult {
  const source: unknown = JSON.parse(raw);
  if (!isRecord(source)) throw new Error("Board root must be an object");
  const sourceSchemaVersion = typeof source.schemaVersion === "number" ? source.schemaVersion : 1;
  validateDocumentContract(source);
  const parsed = migrateBoard(source);
  const camera = isRecord(parsed.camera) ? parsed.camera : {};
  if (!Array.isArray(parsed.elements)) throw new Error("Board elements must be an array");
  const rawElements: unknown[] = parsed.elements;
  const elements = new Array<BoardElement>(rawElements.length);
  const ids = new Set<string>();
  for (let index = 0; index < rawElements.length; index++) {
    const value = rawElements[index];
    if (!isRecord(value)) throw new Error(`Invalid element at index ${index}`);
    const element = value.type === "stroke" ? normalizeStroke(value)
      : value.type === "image" ? normalizeImage(value)
      : value.type === "text" ? normalizeText(value)
      : value.type === "note" ? normalizeNoteCard(value)
      : value.type === "shape" ? normalizeShape(value)
      : null;
    if (!element) throw new Error(`Invalid element at index ${index}`);
    if (ids.has(element.id)) throw new Error(`Duplicate element id ${element.id}`);
    ids.add(element.id);
    elements[index] = element;
  }
  const revision = normalizeBoardRevision(parsed.revision);
  if (!revision) throw new Error("Invalid board revision metadata");
  return {
    sourceSchemaVersion,
    board: {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
      revision,
      camera: {
        x: finite(camera.x, 0),
        y: finite(camera.y, 0),
        zoom: Math.min(8, Math.max(0.1, finite(camera.zoom, 1)))
      },
      elements
    }
  };
}

export function parseBoard(raw: string): BoardData {
  return parseBoardWithSourceVersion(raw).board;
}
