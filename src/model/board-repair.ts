import {
  BoardData,
  BoardElement,
  BoardImage,
  BrushKind,
  DEFAULT_SETTINGS,
  Point,
  SCHEMA_VERSION,
  Stroke
} from "./types";
import { createBoardRevision } from "./revision";
import { isVaultRelativePath } from "./vault-path";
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
    warnings.push(`跳过第 ${index + 1} 个元素：缺少有效采样点数组`);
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
    warnings.push(`笔迹 #${index + 1} 已剔除 ${droppedPoints} 个损坏采样点`);
  }
  if (!points.length) {
    warnings.push(`跳过第 ${index + 1} 个元素：无可用采样点`);
    return null;
  }
  const rawTool = value.tool;
  const kind: BrushKind = rawTool === "highlighter" ? "highlighter" : rawTool === "ballpoint" ? "ballpoint" : "pen";
  if (rawTool !== "pen" && rawTool !== "highlighter" && rawTool !== "ballpoint") {
    warnings.push(`笔迹 #${index + 1} 工具类型未知，已回退为钢笔`);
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
  let id = typeof value.id === "string" && value.id ? value.id : makeId("stroke");
  if (seenIds.has(id)) {
    id = makeId("stroke");
    warnings.push(`笔迹 #${index + 1} ID 重复，已分配新 ID`);
  }
  seenIds.add(id);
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
    brush: {
      kind,
      color: typeof rawBrush.color === "string" && rawBrush.color ? rawBrush.color : color,
      size: Math.max(0.1, finite(rawBrush.size, size)),
      opacity: Math.min(1, Math.max(0.01, finite(rawBrush.opacity, opacity))),
      pressure
    },
    points
  };
}

function repairImage(value: UnknownRecord, seenIds: Set<string>, warnings: string[], index: number): BoardImage | null {
  if (typeof value.path !== "string" || !value.path || !isVaultRelativePath(value.path)) {
    warnings.push(`跳过第 ${index + 1} 个图片元素：路径非法或非仓库相对路径`);
    return null;
  }
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) {
    warnings.push(`跳过第 ${index + 1} 个图片元素：尺寸无效`);
    return null;
  }
  const rawCrop = isRecord(value.crop) ? value.crop : {};
  const cropX = Math.min(0.9999, Math.max(0, finite(rawCrop.x, 0)));
  const cropY = Math.min(0.9999, Math.max(0, finite(rawCrop.y, 0)));
  const cropWidth = Math.min(1 - cropX, Math.max(0.0001, finite(rawCrop.width, 1)));
  const cropHeight = Math.min(1 - cropY, Math.max(0.0001, finite(rawCrop.height, 1)));
  const now = new Date().toISOString();
  let id = typeof value.id === "string" && value.id ? value.id : makeId("image");
  if (seenIds.has(id)) {
    id = makeId("image");
    warnings.push(`图片 #${index + 1} ID 重复，已分配新 ID`);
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
    warnings.push(`源文件来自更新的格式 v${source.schemaVersion}，已仅提取可识别的笔迹与图片`);
  }
  const rawList: unknown[] = [];
  if (Array.isArray(source.elements)) rawList.push(...source.elements);
  if (Array.isArray(source.images)) rawList.push(...source.images);
  if (Array.isArray(source.strokes)) rawList.push(...source.strokes);
  if (!rawList.length && !Array.isArray(source.elements) && !Array.isArray(source.strokes) && !Array.isArray(source.images)) {
    return null;
  }

  const seenIds = new Set<string>();
  const elements: BoardElement[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!isRecord(item)) {
      warnings.push(`跳过第 ${i + 1} 个损坏元素：非对象`);
      continue;
    }
    if (item.type === "stroke" || (!item.type && Array.isArray(item.points))) {
      const stroke = repairStroke(item, seenIds, warnings, i);
      if (stroke) elements.push(stroke);
    } else if (item.type === "image" || (!item.type && typeof item.path === "string")) {
      const image = repairImage(item, seenIds, warnings, i);
      if (image) elements.push(image);
    } else {
      warnings.push(`跳过第 ${i + 1} 个未知类型元素`);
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
