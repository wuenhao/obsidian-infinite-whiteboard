var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => InfiniteBoardPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian19 = require("obsidian");

// src/model/types.ts
var SCHEMA_VERSION = 5;
var DEFAULT_SETTINGS = {
  activeTool: "pen",
  brushes: {
    ballpoint: { kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft" },
    pen: { kind: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, pressure: "strong" },
    highlighter: { kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.32, pressure: "off" }
  },
  laser: { color: "#ff3b30", opacity: 1, size: 5, holdMs: 2e3, fadeMs: 500, glow: 12 },
  eraser: { mode: "partial", size: 28 },
  selectionMode: "lasso",
  paper: { pattern: "grid", tone: "classic" },
  holdToShape: true,
  onboarding: { welcomeGuideVersion: 0 }
};

// src/model/revision.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function newId(prefix) {
  const random = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${random}`;
}
function uniqueIds(values) {
  if (!Array.isArray(values)) return [];
  const ids = [];
  for (const value of values) {
    if (typeof value === "string" && value && !ids.includes(value)) ids.push(value);
    if (ids.length === 32) break;
  }
  return ids;
}
function createBoardRevision() {
  return { documentId: newId("board"), revisionId: newId("revision"), parentRevisionId: null, ancestors: [], generation: 0 };
}
function advanceBoardRevision(current) {
  return {
    documentId: current.documentId,
    revisionId: newId("revision"),
    parentRevisionId: current.revisionId,
    ancestors: [current.revisionId, ...current.ancestors.filter((id) => id !== current.revisionId)].slice(0, 32),
    generation: current.generation + 1
  };
}
function normalizeBoardRevision(value) {
  if (!isRecord(value) || typeof value.documentId !== "string" || !value.documentId || typeof value.revisionId !== "string" || !value.revisionId) return null;
  const parentRevisionId = typeof value.parentRevisionId === "string" && value.parentRevisionId ? value.parentRevisionId : null;
  const ancestors = uniqueIds(value.ancestors);
  if (parentRevisionId && !ancestors.includes(parentRevisionId)) ancestors.unshift(parentRevisionId);
  return {
    documentId: value.documentId,
    revisionId: value.revisionId,
    parentRevisionId,
    ancestors: ancestors.slice(0, 32),
    generation: typeof value.generation === "number" && Number.isInteger(value.generation) && value.generation >= 0 ? value.generation : 0
  };
}
function legacyBoardRevision(board) {
  const elements = Array.isArray(board.elements) ? board.elements : [];
  const identity = `${typeof board.updatedAt === "string" ? board.updatedAt : ""}|${elements.map((element) => {
    var _a, _b;
    if (!isRecord(element)) return "?";
    return `${String((_a = element.id) != null ? _a : "")}:${String((_b = element.createdAt) != null ? _b : "")}`;
  }).join("|")}`;
  let hash = 2166136261;
  for (let index = 0; index < identity.length; index += 1) {
    hash ^= identity.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  return { documentId: `legacy-board-${suffix}`, revisionId: `legacy-revision-${suffix}`, parentRevisionId: null, ancestors: [], generation: 0 };
}
function compareBoardRevisions(local, external) {
  if (local.documentId !== external.documentId) return "unrelated";
  if (local.revisionId === external.revisionId) return "same";
  if (external.ancestors.includes(local.revisionId)) return "newer";
  if (local.ancestors.includes(external.revisionId)) return "older";
  return "diverged";
}

// src/model/migrations.ts
var migrations = {
  1: (board) => ({ ...board, schemaVersion: 2 }),
  2: (board) => {
    const { strokes, images, ...rest } = board;
    if (strokes !== void 0 && !Array.isArray(strokes)) throw new Error("Schema 2 strokes must be an array");
    if (images !== void 0 && !Array.isArray(images)) throw new Error("Schema 2 images must be an array");
    const updatedAt = typeof board.updatedAt === "string" ? board.updatedAt : (/* @__PURE__ */ new Date()).toISOString();
    const prepare = (value) => typeof value === "object" && value !== null ? { createdAt: updatedAt, updatedAt, ...value } : value;
    return {
      ...rest,
      schemaVersion: 3,
      elements: [
        ...(images != null ? images : []).map(prepare),
        ...(strokes != null ? strokes : []).map(prepare)
      ]
    };
  },
  3: (board) => {
    if (!Array.isArray(board.elements)) throw new Error("Schema 3 elements must be an array");
    return {
      ...board,
      schemaVersion: 4,
      elements: board.elements.map((value) => value && typeof value === "object" && value.type === "image" ? { rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 }, ...value } : value)
    };
  },
  4: (board) => ({
    ...board,
    schemaVersion: 5,
    revision: legacyBoardRevision(board)
  })
};
function migrateBoard(source) {
  const rawVersion = source.schemaVersion;
  if (rawVersion !== void 0 && (typeof rawVersion !== "number" || !Number.isFinite(rawVersion))) {
    throw new Error(`Invalid board schema ${String(rawVersion)}`);
  }
  let version = typeof rawVersion === "number" && Number.isFinite(rawVersion) ? rawVersion : 1;
  if (!Number.isInteger(version) || version < 1) throw new Error(`Invalid board schema ${String(rawVersion)}`);
  if (version > SCHEMA_VERSION) throw new Error(`Unsupported board schema ${version}`);
  let board = { ...source };
  while (version < SCHEMA_VERSION) {
    const migrate = migrations[version];
    if (!migrate) throw new Error(`Missing board migration from schema ${version}`);
    board = migrate(board);
    version += 1;
  }
  return board;
}

// src/model/vault-path.ts
function isVaultRelativePath(value) {
  return value.length > 0 && !/[\\:\u0000-\u001f]/.test(value) && value.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

// src/model/document-contract.ts
var rootKeys = /* @__PURE__ */ new Set(["schemaVersion", "updatedAt", "camera", "elements", "revision", "strokes", "images"]);
var strokeKeys = /* @__PURE__ */ new Set(["id", "type", "createdAt", "updatedAt", "locked", "tool", "color", "size", "opacity", "brush", "points"]);
var imageKeys = /* @__PURE__ */ new Set(["id", "type", "createdAt", "updatedAt", "locked", "path", "x", "y", "width", "height", "rotation", "crop"]);
var brushKeys = /* @__PURE__ */ new Set(["kind", "color", "size", "opacity", "pressure"]);
var pointKeys = /* @__PURE__ */ new Set(["x", "y", "pressure", "time"]);
var cameraKeys = /* @__PURE__ */ new Set(["x", "y", "zoom"]);
var cropKeys = /* @__PURE__ */ new Set(["x", "y", "width", "height"]);
var revisionKeys = /* @__PURE__ */ new Set(["documentId", "revisionId", "parentRevisionId", "ancestors", "generation"]);
var hasOwn = Object.prototype.hasOwnProperty;
function record(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function keys(value, allowed, label) {
  for (const key in value) {
    if (hasOwn.call(value, key) && !allowed.has(key)) throw new Error(`Unknown persistent field ${label}.${key}`);
  }
}
function checkFinite(value, label, name) {
  if (value !== void 0 && (typeof value !== "number" || !Number.isFinite(value))) throw new Error(`Invalid numeric field ${label}.${name}`);
}
function checkString(value, label, name) {
  if (value !== void 0 && typeof value !== "string") throw new Error(`Invalid text field ${label}.${name}`);
}
function validatePointFast(point) {
  if (!point || typeof point !== "object" || Array.isArray(point)) throw new Error("Invalid point");
  const p = point;
  for (const key in p) {
    if (key !== "x" && key !== "y" && key !== "pressure" && key !== "time") {
      if (hasOwn.call(p, key) && !pointKeys.has(key)) throw new Error(`Unknown persistent field point.${key}`);
    }
  }
  const x = p.x;
  if (x !== void 0 && (typeof x !== "number" || !Number.isFinite(x))) throw new Error("Invalid numeric field point.x");
  const y = p.y;
  if (y !== void 0 && (typeof y !== "number" || !Number.isFinite(y))) throw new Error("Invalid numeric field point.y");
  const pressure = p.pressure;
  if (pressure !== void 0 && (typeof pressure !== "number" || !Number.isFinite(pressure))) throw new Error("Invalid numeric field point.pressure");
  const time = p.time;
  if (time !== void 0 && (typeof time !== "number" || !Number.isFinite(time))) throw new Error("Invalid numeric field point.time");
}
function validateElementList(list, version) {
  if (!Array.isArray(list)) return;
  const requireId = typeof version === "number" && version >= 3;
  for (let i = 0; i < list.length; i++) {
    const element = list[i];
    if (!record(element)) throw new Error("Invalid persistent element");
    if (element.type !== "stroke" && element.type !== "image") throw new Error("Unknown persistent element type");
    keys(element, element.type === "stroke" ? strokeKeys : imageKeys, "element");
    checkString(element.id, "element", "id");
    checkString(element.createdAt, "element", "createdAt");
    checkString(element.updatedAt, "element", "updatedAt");
    if (requireId && (typeof element.id !== "string" || !element.id)) throw new Error("Missing stable element ID");
    if (element.locked !== void 0 && typeof element.locked !== "boolean") throw new Error("Invalid element lock");
    if (element.type === "image") {
      checkFinite(element.x, "image", "x");
      checkFinite(element.y, "image", "y");
      checkFinite(element.width, "image", "width");
      checkFinite(element.height, "image", "height");
      checkFinite(element.rotation, "image", "rotation");
      if (element.crop !== void 0) {
        if (!record(element.crop)) throw new Error("Invalid crop");
        keys(element.crop, cropKeys, "crop");
        checkFinite(element.crop.x, "crop", "x");
        checkFinite(element.crop.y, "crop", "y");
        checkFinite(element.crop.width, "crop", "width");
        checkFinite(element.crop.height, "crop", "height");
      }
    } else {
      checkFinite(element.size, "stroke", "size");
      checkFinite(element.opacity, "stroke", "opacity");
      checkString(element.color, "stroke", "color");
      if (element.brush !== void 0) {
        if (!record(element.brush)) throw new Error("Invalid brush");
        keys(element.brush, brushKeys, "brush");
        checkFinite(element.brush.size, "brush", "size");
        checkFinite(element.brush.opacity, "brush", "opacity");
        checkString(element.brush.color, "brush", "color");
        if (element.brush.kind !== void 0 && element.brush.kind !== element.tool) throw new Error("Inconsistent brush kind");
        const pressure = element.brush.pressure;
        if (pressure !== void 0 && pressure !== "off" && pressure !== "soft" && pressure !== "standard" && pressure !== "strong") {
          throw new Error("Invalid pressure mode");
        }
      }
      const points = element.points;
      if (!Array.isArray(points)) throw new Error("Invalid points");
      for (let j = 0; j < points.length; j++) validatePointFast(points[j]);
    }
  }
}
function validateDocumentContract(source) {
  var _a;
  keys(source, rootKeys, "board");
  const version = (_a = source.schemaVersion) != null ? _a : 1;
  if (typeof version === "number" && version >= 3 && (source.strokes !== void 0 || source.images !== void 0)) throw new Error("Legacy collections in current document");
  if (typeof version === "number" && version < 3 && (source.elements !== void 0 || source.revision !== void 0)) throw new Error("Unsupported fields in legacy document");
  checkString(source.updatedAt, "board", "updatedAt");
  if (source.camera !== void 0) {
    if (!record(source.camera)) throw new Error("Invalid camera");
    keys(source.camera, cameraKeys, "camera");
    checkFinite(source.camera.x, "camera", "x");
    checkFinite(source.camera.y, "camera", "y");
    checkFinite(source.camera.zoom, "camera", "zoom");
  }
  if (record(source.revision)) {
    keys(source.revision, revisionKeys, "revision");
    checkString(source.revision.documentId, "revision", "documentId");
    checkString(source.revision.revisionId, "revision", "revisionId");
    const revision = source.revision;
    if (revision.parentRevisionId !== null && typeof revision.parentRevisionId !== "string") throw new Error("Invalid revision parent");
    if (!Array.isArray(revision.ancestors) || revision.ancestors.length > 32 || revision.ancestors.some((id) => typeof id !== "string" || !id)) throw new Error("Invalid revision ancestors");
    if (new Set(revision.ancestors).size !== revision.ancestors.length) throw new Error("Duplicate revision ancestors");
    if (typeof revision.generation !== "number" || !Number.isSafeInteger(revision.generation) || revision.generation < 0) throw new Error("Invalid revision generation");
  }
  validateElementList(source.elements, version);
  validateElementList(source.strokes, version);
  validateElementList(source.images, version);
}

// src/model/board.ts
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function finite(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function normalizePoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record2 = value;
  const x = typeof record2.x === "number" && Number.isFinite(record2.x) ? record2.x : Number.NaN;
  const y = typeof record2.y === "number" && Number.isFinite(record2.y) ? record2.y : Number.NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const rawPressure = record2.pressure;
  const pressure = typeof rawPressure === "number" && Number.isFinite(rawPressure) ? rawPressure : 0.25;
  const rawTime = record2.time;
  const time = typeof rawTime === "number" && Number.isFinite(rawTime) ? rawTime : 0;
  return {
    x,
    y,
    pressure: pressure > 1 ? 1 : pressure < 0 ? 0 : pressure,
    time
  };
}
function normalizeStroke(value) {
  if (!isRecord2(value) || !Array.isArray(value.points)) return null;
  const rawTool = value.tool;
  if (rawTool !== "pen" && rawTool !== "highlighter" && rawTool !== "ballpoint") return null;
  const kind = rawTool === "highlighter" ? "highlighter" : rawTool === "ballpoint" ? "ballpoint" : "pen";
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const color2 = typeof value.color === "string" ? value.color : defaults.color;
  const size = Math.max(0.1, finite(value.size, defaults.size));
  const opacity = Math.min(1, Math.max(0.01, finite(value.opacity, kind === "highlighter" ? 0.32 : 1)));
  const rawBrush = isRecord2(value.brush) ? value.brush : {};
  const pressure = rawBrush.pressure === "off" || rawBrush.pressure === "soft" || rawBrush.pressure === "standard" || rawBrush.pressure === "strong" ? rawBrush.pressure : defaults.pressure;
  const rawPoints = value.points;
  const count = rawPoints.length;
  if (count === 0) return null;
  const points = new Array(count);
  for (let i = 0; i < count; i++) {
    const point = normalizePoint(rawPoints[i]);
    if (!point) return null;
    points[i] = point;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("stroke"),
    type: "stroke",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    tool: kind,
    color: color2,
    size,
    opacity,
    brush: {
      kind,
      color: typeof rawBrush.color === "string" ? rawBrush.color : color2,
      size: Math.max(0.1, finite(rawBrush.size, size)),
      opacity: Math.min(1, Math.max(0.01, finite(rawBrush.opacity, opacity))),
      pressure
    },
    points
  };
}
function normalizeImage(value) {
  if (!isRecord2(value) || typeof value.path !== "string" || !value.path) return null;
  if (!isVaultRelativePath(value.path)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const rawCrop = isRecord2(value.crop) ? value.crop : {};
  const cropX = Math.min(0.9999, Math.max(0, finite(rawCrop.x, 0)));
  const cropY = Math.min(0.9999, Math.max(0, finite(rawCrop.y, 0)));
  const cropWidth = Math.min(1 - cropX, Math.max(1e-4, finite(rawCrop.width, 1)));
  const cropHeight = Math.min(1 - cropY, Math.max(1e-4, finite(rawCrop.height, 1)));
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("image"),
    type: "image",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    path: value.path,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: (finite(value.rotation, 0) % 360 + 360) % 360,
    crop: { x: cropX, y: cropY, width: cropWidth, height: cropHeight }
  };
}
function emptyBoard() {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    revision: createBoardRevision(),
    camera: { x: 0, y: 0, zoom: 1 },
    elements: []
  };
}
function cloneBoard(data) {
  return JSON.parse(JSON.stringify(data));
}
function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function parseBoardWithSourceVersion(raw) {
  const source = JSON.parse(raw);
  if (!isRecord2(source)) throw new Error("Board root must be an object");
  const sourceSchemaVersion = typeof source.schemaVersion === "number" ? source.schemaVersion : 1;
  validateDocumentContract(source);
  const parsed = migrateBoard(source);
  const camera = isRecord2(parsed.camera) ? parsed.camera : {};
  if (!Array.isArray(parsed.elements)) throw new Error("Board elements must be an array");
  const rawElements = parsed.elements;
  const elements = new Array(rawElements.length);
  const ids = /* @__PURE__ */ new Set();
  for (let index = 0; index < rawElements.length; index++) {
    const value = rawElements[index];
    if (!isRecord2(value)) throw new Error(`Invalid element at index ${index}`);
    const element = value.type === "stroke" ? normalizeStroke(value) : value.type === "image" ? normalizeImage(value) : null;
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
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : (/* @__PURE__ */ new Date()).toISOString(),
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
function parseBoard(raw) {
  return parseBoardWithSourceVersion(raw).board;
}

// src/model/element-visitor.ts
function visitElement(element, handlers) {
  switch (element.type) {
    case "stroke":
      return handlers.stroke(element);
    case "image":
      return handlers.image(element);
    default:
      return unsupported(element);
  }
}
function unsupported(element) {
  throw new Error(`Unsupported persistent element: ${String(element.type)}`);
}
function referencedAssetPaths(element) {
  return visitElement(element, { stroke: () => [], image: (image) => [image.path] });
}

// src/persistence/serialization.ts
var serializedElementCache = /* @__PURE__ */ new WeakMap();
function persistentElement(element) {
  const base = {
    id: element.id,
    type: element.type,
    createdAt: element.createdAt,
    updatedAt: element.updatedAt,
    locked: element.locked
  };
  return visitElement(element, {
    image: (element2) => ({
      ...base,
      type: "image",
      path: element2.path,
      x: element2.x,
      y: element2.y,
      width: element2.width,
      height: element2.height,
      rotation: element2.rotation,
      crop: { ...element2.crop }
    }),
    stroke: (element2) => ({
      ...base,
      type: "stroke",
      tool: element2.tool,
      color: element2.color,
      size: element2.size,
      opacity: element2.opacity,
      brush: element2.brush ? {
        kind: element2.brush.kind,
        color: element2.brush.color,
        size: element2.brush.size,
        opacity: element2.brush.opacity,
        pressure: element2.brush.pressure
      } : void 0,
      points: element2.points.map((point) => ({ x: point.x, y: point.y, pressure: point.pressure, time: point.time }))
    })
  });
}
function serializeElementCached(element) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p;
  const cached = serializedElementCache.get(element);
  if (element.type === "stroke") {
    const pts = element.points;
    const len = pts.length;
    const first = len > 0 ? pts[0] : void 0;
    const last = len > 0 ? pts[len - 1] : void 0;
    const b = element.brush;
    if (cached && cached.kind === "stroke" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.tool === element.tool && cached.color === element.color && cached.size === element.size && cached.opacity === element.opacity && cached.brushKind === (b == null ? void 0 : b.kind) && cached.brushColor === (b == null ? void 0 : b.color) && cached.brushSize === (b == null ? void 0 : b.size) && cached.brushOpacity === (b == null ? void 0 : b.opacity) && cached.brushPressure === (b == null ? void 0 : b.pressure) && cached.pointCount === len && cached.firstX === ((_a = first == null ? void 0 : first.x) != null ? _a : Number.NaN) && cached.firstY === ((_b = first == null ? void 0 : first.y) != null ? _b : Number.NaN) && cached.firstP === ((_c = first == null ? void 0 : first.pressure) != null ? _c : Number.NaN) && cached.firstT === ((_d = first == null ? void 0 : first.time) != null ? _d : Number.NaN) && cached.lastX === ((_e = last == null ? void 0 : last.x) != null ? _e : Number.NaN) && cached.lastY === ((_f = last == null ? void 0 : last.y) != null ? _f : Number.NaN) && cached.lastP === ((_g = last == null ? void 0 : last.pressure) != null ? _g : Number.NaN) && cached.lastT === ((_h = last == null ? void 0 : last.time) != null ? _h : Number.NaN)) {
      return cached.json;
    }
    const json2 = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "stroke",
      json: json2,
      id: element.id,
      createdAt: element.createdAt,
      updatedAt: element.updatedAt,
      locked: element.locked,
      tool: element.tool,
      color: element.color,
      size: element.size,
      opacity: element.opacity,
      brushKind: b == null ? void 0 : b.kind,
      brushColor: b == null ? void 0 : b.color,
      brushSize: b == null ? void 0 : b.size,
      brushOpacity: b == null ? void 0 : b.opacity,
      brushPressure: b == null ? void 0 : b.pressure,
      pointCount: len,
      firstX: (_i = first == null ? void 0 : first.x) != null ? _i : Number.NaN,
      firstY: (_j = first == null ? void 0 : first.y) != null ? _j : Number.NaN,
      firstP: (_k = first == null ? void 0 : first.pressure) != null ? _k : Number.NaN,
      firstT: (_l = first == null ? void 0 : first.time) != null ? _l : Number.NaN,
      lastX: (_m = last == null ? void 0 : last.x) != null ? _m : Number.NaN,
      lastY: (_n = last == null ? void 0 : last.y) != null ? _n : Number.NaN,
      lastP: (_o = last == null ? void 0 : last.pressure) != null ? _o : Number.NaN,
      lastT: (_p = last == null ? void 0 : last.time) != null ? _p : Number.NaN
    });
    return json2;
  }
  const c = element.crop;
  if (cached && cached.kind === "image" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.path === element.path && cached.x === element.x && cached.y === element.y && cached.width === element.width && cached.height === element.height && cached.rotation === element.rotation && cached.cropX === c.x && cached.cropY === c.y && cached.cropW === c.width && cached.cropH === c.height) {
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
function serializeBoard(board) {
  const revision = {
    documentId: board.revision.documentId,
    revisionId: board.revision.revisionId,
    parentRevisionId: board.revision.parentRevisionId,
    ancestors: [...board.revision.ancestors],
    generation: board.revision.generation
  };
  const camera = { x: board.camera.x, y: board.camera.y, zoom: board.camera.zoom };
  const elements = board.elements;
  const fragments = new Array(elements.length);
  for (let i = 0; i < elements.length; i++) {
    fragments[i] = serializeElementCached(elements[i]);
  }
  return `{"schemaVersion":${JSON.stringify(board.schemaVersion)},"updatedAt":${JSON.stringify(board.updatedAt)},"revision":${JSON.stringify(revision)},"camera":${JSON.stringify(camera)},"elements":[${fragments.join(",")}]}`;
}
function isExternalContent(current, lastSaved, pendingWrite) {
  return current !== lastSaved && current !== pendingWrite;
}

// src/persistence/unsaved-recovery.ts
var UnsavedBoardRecovery = class {
  constructor() {
    this.snapshots = /* @__PURE__ */ new Map();
  }
  get size() {
    return this.snapshots.size;
  }
  capture(key, sourcePath, raw) {
    this.snapshots.set(key, Object.freeze({ key, sourcePath, raw, capturedAt: (/* @__PURE__ */ new Date()).toISOString() }));
  }
  list() {
    return [...this.snapshots.values()];
  }
  /** Clear only the exact snapshot that was successfully written and verified. */
  complete(snapshot) {
    if (this.snapshots.get(snapshot.key) !== snapshot) return false;
    return this.snapshots.delete(snapshot.key);
  }
};

// src/platform/runtime-integrity.ts
var RUNTIME_VERSION = "0.4.84";
var BUILD_FINGERPRINT = "0.4.84-dev-onboarding-r2";
function runtimeMatchesManifest(manifestVersion) {
  return manifestVersion === RUNTIME_VERSION;
}

// src/plugin/commands.ts
var import_obsidian3 = require("obsidian");

// src/persistence/board-bundle.ts
var encode = (text) => new TextEncoder().encode(text);
async function checksum(buffer) {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("SHA-256 is unavailable; backup verification cannot proceed");
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const result = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(result), (value) => value.toString(16).padStart(2, "0")).join("");
}
function safePath(path) {
  if (!isVaultRelativePath(path)) throw new Error("Unsafe bundle path");
}
function imagePaths(raw) {
  return [...new Set(parseBoard(raw).elements.flatMap(referencedAssetPaths))];
}
async function verify(contents, entry) {
  if (contents.byteLength !== entry.bytes || await checksum(contents) !== entry.sha256) throw new Error(`Bundle checksum mismatch: ${entry.file}`);
}
async function createBoardBundle(storage, request) {
  var _a;
  safePath(request.folder);
  safePath(request.sourcePath);
  const paths = imagePaths(request.raw);
  const boardBytes = encode(request.raw);
  const manifest = {
    format: "infinite-whiteboard-backup",
    version: 1,
    sourcePath: request.sourcePath,
    board: { file: "document.board", sha256: await checksum(boardBytes), bytes: boardBytes.byteLength },
    resources: [],
    missingPaths: [],
    complete: false
  };
  await storage.createFolder(request.folder);
  await storage.createFolder(`${request.folder}/assets`);
  await storage.createText(`${request.folder}/document.board`, request.raw);
  await verify(encode(await storage.readText(`${request.folder}/document.board`)), manifest.board);
  for (const [index, path] of paths.entries()) {
    try {
      const contents = await storage.readBinary(path);
      const extension = ((_a = path.split(".").pop()) == null ? void 0 : _a.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10)) || "bin";
      const file = `assets/${String(index).padStart(5, "0")}.${extension}`;
      const resource = { sourcePath: path, file, sha256: await checksum(contents), bytes: contents.byteLength };
      await storage.createBinary(`${request.folder}/${file}`, contents);
      await verify(await storage.readBinary(`${request.folder}/${file}`), resource);
      manifest.resources.push(resource);
    } catch (e) {
      manifest.missingPaths.push(path);
    }
  }
  manifest.complete = manifest.missingPaths.length === 0;
  await storage.createText(`${request.folder}/manifest.json`, JSON.stringify(manifest, null, 2));
  if (await storage.readText(`${request.folder}/manifest.json`) !== JSON.stringify(manifest, null, 2)) throw new Error("Backup manifest verification failed");
  return manifest;
}
function readManifest(raw) {
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object") throw new Error("Invalid backup manifest");
  const manifest = value;
  if (manifest.format !== "infinite-whiteboard-backup" || manifest.version !== 1 || manifest.complete !== true || !Array.isArray(manifest.missingPaths) || manifest.missingPaths.length || !Array.isArray(manifest.resources) || typeof manifest.sourcePath !== "string" || !manifest.board || manifest.board.file !== "document.board") throw new Error("Unsupported or incomplete backup");
  safePath(manifest.sourcePath);
  const sources = /* @__PURE__ */ new Set(), files = /* @__PURE__ */ new Set();
  for (const entry of [manifest.board, ...manifest.resources]) {
    if (!entry || typeof entry.file !== "string" || typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || files.has(entry.file)) throw new Error("Invalid bundle resource metadata");
    safePath(entry.file);
    files.add(entry.file);
  }
  for (const resource of manifest.resources) {
    if (typeof resource.sourcePath !== "string" || sources.has(resource.sourcePath) || !resource.file.startsWith("assets/")) throw new Error("Invalid bundle resource mapping");
    safePath(resource.sourcePath);
    sources.add(resource.sourcePath);
  }
  return manifest;
}
async function restoreBoardBundle(storage, folder, destination) {
  safePath(folder);
  safePath(destination);
  const manifest = readManifest(await storage.readText(`${folder}/manifest.json`));
  const original = await storage.readText(`${folder}/document.board`);
  await verify(encode(original), manifest.board);
  const paths = imagePaths(original);
  const bySource = new Map(manifest.resources.map((resource) => [resource.sourcePath, resource]));
  if (paths.length !== bySource.size || paths.some((path2) => !bySource.has(path2))) throw new Error("Backup has missing or unrelated resources");
  for (const resource of manifest.resources) await verify(await storage.readBinary(`${folder}/${resource.file}`), resource);
  await storage.createFolder(destination);
  await storage.createFolder(`${destination}/assets`);
  for (const resource of manifest.resources) {
    const contents = await storage.readBinary(`${folder}/${resource.file}`);
    await verify(contents, resource);
    await storage.createBinary(`${destination}/${resource.file}`, contents);
    await verify(await storage.readBinary(`${destination}/${resource.file}`), resource);
  }
  const board = parseBoard(original);
  for (const element of board.elements) if (element.type === "image") {
    const resource = bySource.get(element.path);
    if (!resource) throw new Error("Unmapped restored resource");
    element.path = `${destination}/${resource.file}`;
  }
  board.revision = createBoardRevision();
  const path = `${destination}/Restored.board`;
  const content = serializeBoard(board);
  await storage.createText(path, content);
  if (await storage.readText(path) !== content) throw new Error("Restored board verification failed");
  return path;
}

// src/rendering/paper-background.ts
var PAPER_TONES = {
  classic: { label: "\u7ECF\u5178\u7C73\u7070", bg: "#f7f7f5", line: "#d8d8d4", alpha: 0.36 },
  warm: { label: "\u62A4\u773C\u6696\u9EC4", bg: "#fbf7e9", line: "#d7ccb0", alpha: 0.42 },
  pure: { label: "\u7EAF\u767D", bg: "#ffffff", line: "#dcdce0", alpha: 0.36 }
};
var PAPER_PATTERNS = {
  grid: "\u65B9\u683C",
  dots: "\u70B9\u9635",
  ruled: "\u6A2A\u7EBF",
  plain: "\u7A7A\u767D"
};
var PAPER_PATTERN_ORDER = ["grid", "dots", "ruled", "plain"];
function nextPaperPattern(current) {
  const index = PAPER_PATTERN_ORDER.indexOf(current);
  return PAPER_PATTERN_ORDER[(index + 1) % PAPER_PATTERN_ORDER.length];
}
function paperBackgroundColor(paper) {
  var _a;
  return ((_a = PAPER_TONES[paper.tone]) != null ? _a : PAPER_TONES.classic).bg;
}
function drawPaperBackground(ctx, width, height, camera, paper) {
  var _a;
  const tone = (_a = PAPER_TONES[paper.tone]) != null ? _a : PAPER_TONES.classic;
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, width, height);
  if (paper.pattern === "plain") return;
  const base = 32 * camera.zoom;
  if (base < 9) return;
  const offsetX = (camera.x % base + base) % base;
  const offsetY = (camera.y % base + base) % base;
  ctx.save();
  ctx.globalAlpha = tone.alpha;
  if (paper.pattern === "grid") {
    ctx.beginPath();
    for (let x = offsetX; x < width; x += base) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = offsetY; y < height; y += base) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "ruled") {
    ctx.beginPath();
    for (let y = offsetY; y < height; y += base) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "dots") {
    const radius = Math.max(0.9, Math.min(2, camera.zoom * 1.15));
    ctx.fillStyle = tone.line;
    ctx.globalAlpha = Math.min(0.85, tone.alpha * 1.6);
    for (let y = offsetY; y < height; y += base) {
      for (let x = offsetX; x < width; x += base) {
        ctx.fillRect(x - radius / 2, y - radius / 2, radius, radius);
      }
    }
  }
  ctx.restore();
}

// src/ui/board-modals.ts
var import_obsidian = require("obsidian");

// src/onboarding/guide-strokes.generated.ts
var GUIDE_STYLES = [["highlighter", "#f4c542", 24, 0.5], ["ballpoint", "#2a3440", 3.6, 1], ["highlighter", "#9ed0e6", 48.36, 0.38], ["ballpoint", "#1f4e6b", 3, 1], ["ballpoint", "#1f4e6b", 2.6, 1], ["ballpoint", "#2a3440", 1.6, 1], ["ballpoint", "#d1432d", 2, 1], ["ballpoint", "#d1432d", 2.1, 1], ["ballpoint", "#d1432d", 1.8, 1], ["highlighter", "#f4c542", 21.08, 0.38], ["ballpoint", "#1f4e6b", 2.4, 1], ["highlighter", "#8fd0e6", 14, 0.5], ["ballpoint", "#1f4e6b", 2.2, 1], ["ballpoint", "#1f4e6b", 2.3, 1], ["ballpoint", "#8fa1b0", 1.8, 1], ["ballpoint", "#d1432d", 2.4, 1], ["highlighter", "#f4c542", 14, 0.5], ["highlighter", "#f4a7a0", 21.08, 0.38], ["highlighter", "#f4a7a0", 14, 0.5], ["ballpoint", "#d1432d", 3, 1], ["ballpoint", "#2a3440", 1.9, 1]];
var GUIDE_META = { "width": 620, "height": 3223, "practice": { "x": 30, "y": 2644.2000000000007, "width": 560, "height": 210 }, "ids": { "0": "guide-cover", "4367": "guide-practice-box" } };
var GUIDE_STROKES = [[0, "220 791 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 0 50 -1 50 0 50 -2 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 49 -3 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -2 50 -1 50 -2 50 0 50 -1 50 0 50 0 50 1 50 1 50 2 50 2 50 2 50 3 50 2 50 1 50 2 50 1 49 2 50 2 50 1 50 0 50 1 50 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 50 -2 50 -3 50 -3 50 -3 50 -3 50 -3 51 -3"], [1, "431 279 79 1 79 -13 80 -13 61 -3"], [1, "333 470 79 -4 79 -13 81 -10 81 -10 81 -9 75 14"], [1, "537 297 19 67 -20 79 -23 77 -35 75 -46 68 -61 55 -68 33"], [1, "580 491 22 68 -11 79 10 78 73 27 80 0 79 -17 16 -75 2 -38"], [1, "1120 292 72 -9 14 46 -23 72 41 69 -39 34 -36 -12"], [1, "1076 263 31 69 2 81 0 82 -1 84 -6 82 -11 81 2 32"], [1, "1344 289 73 -25 80 0 -1 77 -18 80 -11 57"], [1, "1344 385 96 -22"], [1, "1337 483 96 -10"], [1, "1297 258 31 71 4 81 1 81 -2 80 -4 80 -6 80 59 -15 50 -38"], [1, "1537 501 -21 59 -51 38"], [1, "1337 498 51 65 55 61 59 57 67 43 99 13"], [1, "2068 218 8 63 -51 62 -63 64"], [1, "1875 405 36 65 4 83 4 82 15 95"], [1, "1905 419 78 11 82 -6 82 -7 81 -12 72 15 -11 80 -16 79 -16 80 -31 72 -4 46"], [1, "1934 557 65 1 79 -9 90 5"], [1, "1934 688 64 6 82 -6 102 -2"], [1, "2546 452 81 -3 79 -21 79 -10"], [1, "2642 214 38 48 1 81 1 82 -1 81 -2 83 -2 83 -9 82 2 61"], [1, "2657 472 -21 73 -37 72 -46 67 -38 46"], [1, "2702 513 57 48"], [1, "3033 281 -73 17 -91 60"], [1, "2803 333 29 68 -5 82 -11 82 -22 78 -36 72 -29 39"], [1, "2846 497 78 -21 77 -3 -16 80 -28 76 -47 64 -67 43 -43 11"], [1, "2844 546 56 60 50 66 59 58 73 32 56 10"], [2, "5608 648 -24 32 -25 32 -27 29 -32 23 -39 7 -40 -4 -39 -10 -37 -15 -33 -22 -27 -29 -17 -37 -11 -38 -6 -39 -1 -40 5 -40 13 -37 24 -32 29 -28 31 -25 34 -21 36 -18 38 -12 40 -2 39 6 38 13 36 16 35 20 33 23 30 26 25 31 17 36 6 39 0 40 -3 40 -6 40 -8 39 -8 39 -8 39 -7 38"], [3, "5199 891 18 -64 18 -63 19 -66 22 -67 22 -66 22 -66 45 -42 63 -26 63 -27 63 -30 61 16 55 42 52 47 -16 67 -18 67 -21 67 -26 62 -69 20 -67 22 -67 25 -65 27 -66 27 -68 27 -43 15"], [3, "5196 905 47 -50 47 -53 47 -55 47 -57 60 -69"], [3, "5464 591 4 2"], [3, "5588 361 46 -52 53 17 49 42 36 47 -57 55"], [4, "478 1096 -35 -2 -34 17 -35 12 -20 4"], [4, "357 1173 37 0 36 -8 36 -10 14 1"], [4, "291 1235 36 -1 36 -8 37 -5 38 -5 37 -5 37 -4 32 1 13 4"], [4, "403 1118 18 28 6 37 4 37 4 37 1 37 -9 36 -28 3 -22 -11"], [4, "699 1118 -5 34 -9 34"], [4, "715 1128 36 0 37 -5 37 -4 35 8 -27 31"], [4, "753 1200 36 -7 40 -5"], [4, "737 1154 7 29 -8 37 2 31 36 -9 37 -5 37 1 6 31 -8 37 -11 35 -29 1 -18 -14"], [4, "663 1299 36 0 37 -6 37 -6 35 6"], [4, "1018 1174 37 -3 36 -11 18 -1"], [4, "1058 1179 9 32 -10 43"], [4, "1006 1284 34 -1 34 -16 33 -16 12 -6"], [4, "1111 1202 35 0 37 -9 36 -8 10 20 -4 37 -6 37 -9 36 -25 19 -26 -16"], [4, "1158 1100 16 26 -4 37 -4 36 -10 36 -16 34 -21 31 -26 27 -39 26"], [4, "1399 1102 4 29 -23 30 -8 27 36 -11 31 -3"], [4, "1432 1152 23 37"], [4, "1374 1217 11 33 -2 38 -5 37 -4 21"], [4, "1389 1228 34 -6 19 16 1 37 1 37 -2 35 -31 -10"], [4, "1392 1263 32 -4"], [4, "1388 1295 36 -4"], [4, "1539 1120 -12 26 -34 21"], [4, "1482 1106 7 33 -1 38 16 31 37 5 31 -11 -1 -26"], [4, "1556 1243 -13 26 -37 18"], [4, "1484 1232 10 33 -2 37 6 37 35 12 38 0 26 -15 0 -39"], [4, "1789 1096 5 31 -17 33 -22 31 -24 28 -28 25 -23 15"], [4, "1813 1122 22 26 27 26 29 24 35 11 42 4"], [4, "1761 1225 14 30 -5 37 -17 33 -31 25"], [4, "1828 1197 14 28 4 37 2 37 1 37 3 34"], [4, "2104 1118 2 31 -18 33 -18 33 32 3 14 -5"], [4, "2135 1170 -5 32 -23 30 -22 30 29 1 21 -7"], [4, "2059 1331 34 -7 32 -18 26 -16"], [4, "2168 1157 37 -3 36 -9 26 6 -3 37 -11 36 -36 -1"], [4, "2205 1161 0 32 -19 32 -29 34"], [4, "2167 1273 16 30 8 44"], [4, "2187 1273 32 -5 36 -9 8 30 -13 21"], [4, "2200 1335 33 -11 42 -3"], [5, "302 1669 8 20 -2 24 -4 24 -6 23 -11 22 -10 14"], [5, "339 1645 7 20 -7 28"], [5, "313 1707 23 -8 12 -1"], [5, "311 1739 23 -7 5 18 -3 24 -2 24 2 9"], [5, "435 1665 -22 4 -24 14"], [5, "368 1676 8 20 -2 24 -5 24 -8 23 -12 21 -6 8"], [5, "384 1720 22 -7 21 2 -5 23 -9 22 -16 18 -21 11 -15 3"], [5, "380 1729 14 19 13 20 16 18 21 10 14 4"], [5, "528 1693 22 1 24 -4 23 -3 24 -4 30 0"], [5, "580 1641 12 14 1 24 -1 24 0 25 -1 24 0 24 -2 24 -1 28"], [5, "584 1698 -10 22 -14 19 -16 19 -17 16 -19 15 -8 4"], [5, "598 1699 13 19 16 19 17 17 20 12 24 4 10 2"], [5, "551 1776 23 1 24 -4 26 0"], [5, "843 1642 -21 6 -16 16 -9 20 -6 21 -4 22 0 22 2 21 8 21 18 12 22 3 21 -4 17 -14 11 -19 6 -21 5 -21 1 -22 -2 -22 -6 -21 -15 -15 -22 -4 -10 0"], [5, "934 1767 -2 16 2 -16"], [5, "1074 1646 -16 16 -15 15 -16 16 -15 16 -14 16 -13 18 3 17 22 3 22 -1 22 -2 22 -3 22 -2"], [5, "1075 1645 -3 22 -3 22 -4 22 -3 22 -3 22 -3 22 -4 21 -1 11"], [5, "1138 1769 -4 15 4 -15"], [5, "1233 1642 -21 7 -13 17 -1 22 15 15 21 6 21 6 19 9 13 18 2 22 -8 20 -15 15 -21 7 -22 1 -22 -4 -17 -12 -7 -21 4 -21 14 -18 17 -12 22 -6 21 -5 21 -7 13 -17 2 -22 -14 -15 -21 -4 -23 1"], [5, "1418 1646 -15 15 -15 16 -16 15 -15 16 -15 17 -13 17 4 17 22 3 22 -1 22 -3 22 -2 21 -2"], [5, "1418 1646 -3 22 -3 22 -4 22 -3 22 -3 21 -3 22 -3 22 -1 11"], [6, "2786 1563 26 -1 25 -1 25 -2 25 0 25 -1 25 -1 25 2 24 7 20 14 16 19 10 23 4 24 0 26 -1 25 0 25 0 24 0 25 -3 24 -8 23 -14 19 -19 15 -22 9 -23 4 -24 0 -24 0 -24 1 -24 1 -24 1 -25 1 -24 -1 -23 -7 -20 -14 -15 -18 -10 -22 -4 -24 0 -25 -1 -25 0 -25 -1 -26 0 -25 3 -26 10 -23 15 -20 20 -14 23 -9 25 -3 26 -1 25 -1 25 -1 18 -1"], [7, "2807 1599 24 18"], [7, "2781 1641 26 -1 25 -6 24 -3"], [7, "2785 1656 12 16"], [7, "2838 1644 -3 23 -9 11"], [7, "2752 1693 25 0 25 -6 26 -6 27 -2"], [7, "2767 1725 25 -2 26 -7 25 -5 11 1"], [7, "2810 1691 8 20 0 26 -1 26 -17 3 -8 -5"], [7, "2782 1735 -10 33"], [7, "2824 1732 20 13"], [7, "2915 1614 -7 18 -25 14"], [7, "2868 1644 9 22 -1 27 -4 26 -8 25 -12 24 -8 9"], [7, "2882 1689 22 -6 26 -6 26 1"], [7, "2909 1691 11 12 0 27 -1 26 -1 26 -1 32"], [8, "3070 1550 21 -21 21 -21 8 -8"], [8, "3090 1620 28 -9 32 -11"], [5, "3290 1661 23 0 24 -5 26 -4"], [5, "3294 1687 24 -1 24 -6 19 0"], [5, "3316 1633 10 18 0 24 -6 30"], [5, "3266 1716 24 -1 23 -5 24 -3 25 -3 21 2"], [5, "3318 1719 -17 15 -17 17 -18 16 -26 15"], [5, "3300 1740 2 24 -2 24 16 0 24 -15"], [5, "3362 1714 -6 18 -14 8"], [5, "3313 1727 17 11 17 17 17 16 20 14 24 4 14 0"], [5, "3521 1675 23 -1 24 -6 25 -3"], [5, "3480 1730 23 -1 24 -5 23 -5 24 -4 24 -4 24 -3 17 5"], [5, "3556 1720 9 16 2 24 1 24 -12 15 -18 -9"], [5, "3515 1754 -10 22 -9 13"], [5, "3597 1747 20 14 16 19"], [5, "3723 1682 22 1 24 -4 24 -4 23 -5 28 0"], [5, "3767 1632 12 14 1 24 1 24 0 25 0 24 -1 24 -1 24 0 24"], [5, "3776 1684 -10 21 -13 20 -16 19 -17 17 -25 18"], [5, "3786 1688 14 19 16 18 17 17 21 11 32 5"], [5, "3741 1765 24 0 24 -4 24 0"], [5, "3933 1667 9 19 -1 25 -2 24 -6 23 -9 23 -11 17"], [5, "3972 1640 8 20 -7 30"], [5, "3948 1703 22 -8 14 -1"], [5, "3947 1737 23 -7 7 16 -2 24 -1 24 2 13"], [5, "4072 1658 -22 4 -24 15"], [5, "4007 1671 9 20 -1 24 -3 24 -7 24 -11 21 -8 11"], [5, "4022 1714 21 -7 22 1 -3 24 -9 23 -14 19 -21 11 -18 4"], [5, "4017 1729 15 19 14 20 16 18 21 11 19 5"], [5, "4194 1642 21 16"], [5, "4173 1673 24 -1 24 -5 16 -2"], [5, "4178 1684 10 14"], [5, "4221 1680 -5 21 -7 8"], [5, "4145 1718 23 0 23 -5 24 -5 18 -1"], [5, "4161 1745 23 -2 24 -6 27 -3"], [5, "4197 1719 7 19 -2 24 -2 22 -20 -6"], [5, "4171 1757 -10 28"], [5, "4207 1754 17 11"], [5, "4290 1655 -8 17 -20 11"], [5, "4245 1680 7 21 -2 24 -5 23 -9 23 -15 21"], [5, "4261 1716 20 -5 24 -5 18 1"], [5, "4282 1718 8 12 -1 24 -2 25 -1 24 -2 19"], [5, "4365 1699 23 -3 29 -6"], [5, "4392 1648 10 15 0 24 -1 24 -1 24 -4 10"], [5, "4356 1758 21 -1 21 -12 23 -13"], [5, "4441 1644 18 18"], [5, "4495 1630 -2 18 -20 17"], [5, "4423 1680 11 21 5 23 3 9"], [5, "4432 1678 23 0 24 -5 24 -3 21 8 -8 22 -8 23"], [5, "4465 1679 6 20 -4 18"], [5, "4448 1695 11 12"], [5, "4495 1686 -12 22"], [5, "4445 1731 23 -4 32 0"], [5, "4442 1740 7 23 -2 24 -1 16"], [5, "4451 1745 22 -1 23 -1 2 24 0 24 -13 3"], [5, "4455 1774 30 -4"], [5, "4450 1800 23 -5 9 -1"], [9, "470 2495 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "279 2591 12 -28 12 -28 12 -29 12 -28 11 -29 12 -28 21 -18 28 -9 29 -9 28 -9 25 11 20 24 18 24 -11 29 -12 29 -11 29 -13 26 -30 7 -29 7 -29 7 -29 7 -29 7 -29 7 -19 4"], [10, "276 2592 22 -20 22 -20 22 -20 23 -20 28 -25"], [10, "413 2473 3 2"], [10, "470 2376 23 -21 23 10 22 22 15 24 -26 23"], [11, "720 2611 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "873 2406 39 0 40 -6 38 -5 7 31 -18 28"], [3, "820 2468 38 1 39 -6 40 -2 39 -1 40 -2 24 21 -14 37 -17 36 -37 -16"], [3, "932 2322 16 4 -3 39 -3 40 -3 39 -3 40 -3 40 -3 40 -3 36"], [3, "1008 2353 30 32"], [3, "1224 2332 -1 37 -8 39"], [3, "1238 2348 38 -2 39 -8 39 -6 38 3 -12 29 -10 10"], [3, "1283 2420 37 -11 44 -8"], [3, "1261 2376 10 30 -6 40 2 38 37 -13 39 -8 39 -5 18 26 -4 39 -6 39 -24 21 -32 -21"], [3, "1204 2537 38 -2 39 -10 39 -8 42 2"], [3, "1648 2401 38 -3 38 -11 28 -3"], [3, "1629 2328 11 28 -4 40 -5 39 -1 39 34 -12 38 -10 39 -6 33 9 -4 40 -5 39 -11 38 -31 0 -18 -12"], [3, "1574 2520 39 -1 38 -8 39 -8 39 -4 16 6"], [3, "1967 2352 38 3 40 -5 39 -6 33 -1"], [3, "1964 2405 19 31 5 39 9 35"], [3, "1982 2409 30 2 39 -7 39 -4 19 26 -9 39 -9 38"], [3, "2002 2453 39 -5 34 0"], [3, "2029 2416 11 31 -6 42"], [3, "2003 2503 38 -9 45 -8"], [3, "1920 2467 17 34 -2 39 13 27 39 -9 38 -6 39 -6 40 -3 27 -6"], [3, "2141 2462 15 29 -4 40 -4 39 -3 24"], [3, "2315 2343 2 35 -20 34 -19 19"], [3, "2324 2375 38 -9 24 -3"], [3, "2338 2390 24 21"], [3, "2418 2318 3 34 -21 33 -10 11"], [3, "2429 2354 39 -7 36 -9"], [3, "2431 2377 33 25"], [3, "2436 2424 -37 2 -35 18 -42 14"], [3, "2315 2488 39 -2 39 -9 38 -11 20 -2"], [3, "2281 2548 39 -4 39 -10 38 -9 39 -8 39 -6 29 4"], [3, "2363 2452 15 31 -1 40 3 40 23 30 39 6 39 -2 39 -8 15 -29 -1 -33"], [12, "330 3109 6 -27 5 -26 14 -23 20 -19 19 -19 19 -20 19 -19 20 -19 19 -19 20 -18 25 3 12 20 -19 20 -19 21 -19 20 -19 21 -19 20 -18 21 -19 20 -22 16 -23 14 -25 15"], [12, "454 2935 19 20 19 20 12 12"], [12, "339 3124 28 0 27 1 28 0 27 0 27 0 28 0"], [13, "814 2883 11 26 0 29 0 30 -1 30 -2 30 -3 29 2 18"], [13, "830 2888 25 1 29 -6 29 -5 29 -4 26 6 1 26 0 30 0 29 2 30 1 30 -1 29 0 23"], [13, "859 2903 12 25 3 11"], [13, "872 2907 25 -3 25 1 -8 15"], [13, "881 2930 26 -3 22 -1"], [13, "861 2952 7 28 -2 35"], [13, "875 2954 28 -5 26 3 1 30 0 28"], [13, "890 2966 10 23 -6 30 -18 23 -20 7"], [13, "910 3017 26 23"], [13, "832 3070 20 -6 30 -3 30 -3 30 -3 20 -1"], [13, "1079 2925 29 -4 31 -7"], [13, "1083 2979 28 -6 27 -6"], [13, "1098 2925 9 25 0 30 -3 34"], [13, "1072 3036 26 -3 26 -14 23 -14"], [13, "1157 2903 3 24 -17 28"], [13, "1166 2932 29 -6 29 -8 13 -1"], [13, "1138 2975 29 -3 29 -6 29 -5 29 -2 11 2"], [13, "1187 2863 14 14 1 30 0 29 0 30 1 29 0 30 -2 29 0 36"], [13, "1206 2972 -19 22 -17 24 -20 22 -23 17"], [13, "1209 2974 16 24 19 22 24 16 29 7"], [13, "1381 2879 3 26 -14 26 -16 16"], [13, "1394 2914 29 -7 19 -3"], [13, "1403 2927 19 16"], [13, "1460 2870 3 25 -15 25 -9 10"], [13, "1476 2896 30 -5 29 -7"], [13, "1477 2917 27 19"], [13, "1481 2953 -28 1 -27 14 -35 12"], [13, "1385 3000 29 0 29 -7 29 -8 18 -2"], [13, "1365 3046 29 -2 29 -7 28 -7 29 -6 30 -5 28 2"], [13, "1425 2971 13 23 -1 29 3 30 15 25 28 7 30 -1 29 -4 21 -14 -3 -37"], [5, "816 3235 -3 22 -7 25"], [5, "823 3247 24 -1 23 -4 24 -3 24 1 -5 18 -9 7"], [5, "851 3290 23 -5 29 -5"], [5, "840 3262 4 18 -5 23 -3 24 23 -6 24 -4 24 -2 14 12 -5 24 -5 23 -12 21 -25 -16"], [5, "791 3359 24 0 24 -5 23 -5 28 3"], [5, "1096 3235 11 18 -2 24 0 24 1 25 0 24 0 24 -11 15 -26 -13"], [5, "1053 3296 -10 22 -14 21"], [5, "1147 3300 19 15 17 26"], [5, "1299 3226 25 19"], [5, "1261 3255 -6 22 -7 18"], [5, "1265 3267 22 -4 24 -3 24 -2 24 -1 10 13 -12 13"], [5, "1278 3294 22 0 24 -6 9 13 -17 16"], [5, "1308 3315 10 22 1 24 -3 24 -14 8 -19 -12"], [5, "1237 3336 23 3 24 -3 24 -1 24 -1 24 0 24 -1 14 7"], [5, "1490 3379 11 16 -9 18 -4 8"], [5, "1626 3255 23 2 24 -4 24 -4 18 -1"], [5, "1621 3290 10 19 3 24 4 19"], [5, "1636 3293 18 0 24 -4 24 -3 8 18 -7 23 -4 19"], [5, "1651 3318 24 -4 19 0"], [5, "1663 3292 7 19 -4 24"], [5, "1642 3348 23 -5 26 -5"], [5, "1598 3326 10 20 -2 24 11 13 23 -6 24 -4 24 -4 24 -2 11 -4"], [5, "1727 3317 8 19 -4 24 -3 24 -2 12"], [5, "1832 3241 1 20 -11 22 -12 21 18 4 11 -4"], [5, "1854 3276 -3 20 -14 20 -14 20 9 8 28 -10"], [5, "1801 3388 22 -3 21 -13 24 -14"], [5, "1868 3296 12 19 3 24 2 24 4 17"], [5, "1880 3296 18 0 24 -5 24 -5 18 2 -1 24 -2 24 -2 24 -5 23"], [5, "1896 3337 23 -6 22 -2"], [5, "1910 3302 7 18 0 24 -3 21"], [5, "1893 3378 22 -6 24 -4 8 -1"], [5, "2079 3246 1 19 -13 20 -14 20 10 10 15 -4"], [5, "2094 3280 -5 20 -16 19 -16 18 10 7 27 -8"], [5, "2034 3386 22 -2 21 -12 22 -12"], [5, "2115 3300 24 -2 23 -8 12 0"], [5, "2109 3330 24 -2 23 -6 31 -4"], [5, "2127 3242 13 17 1 24 3 24 5 24 6 24 10 22 13 20 19 14 9 -22 3 -17"], [5, "2173 3333 -5 22 -16 18 -19 14 -30 12"], [5, "2158 3252 22 20"], [5, "2284 3383 11 16 -8 18 -5 8"], [5, "2394 3260 24 0 23 -7 25 -3"], [5, "2417 3267 2 18 -12 21 -14 20 -7 7"], [5, "2417 3300 23 -7 11 10 -8 23 -11 22 -15 18 -18 17 -18 8"], [5, "2402 3322 17 15"], [5, "2475 3271 8 17 0 24 0 30"], [5, "2509 3233 12 17 0 24 1 24 2 25 1 24 1 24 -3 20 -26 -13"], [5, "2593 3293 24 -2 23 -7 15 -2"], [5, "2628 3230 10 19 -3 24 -1 24 -1 24 -1 24 0 24 -2 24 -15 0 -14 -7"], [5, "2577 3353 21 -8 18 -15 20 -14 11 -8"], [5, "2672 3245 9 22 3 24 1 8"], [5, "2682 3246 23 -2 24 -4 4 18 -7 23 -2 15"], [5, "2689 3274 26 -5"], [5, "2687 3296 25 -9"], [5, "2652 3323 24 -3 23 -4 24 -4 24 -2 11 2"], [5, "2695 3321 6 21 3 30"], [5, "2705 3350 30 -6"], [5, "2661 3338 1 21 -12 21 -11 11"], [5, "2672 3355 16 16 20 14 21 12 24 2 18 -2"], [5, "2854 3244 3 20 -12 21 -13 21 13 8 14 -4"], [5, "2878 3275 -2 21 -14 20 -15 19 12 6 22 -9"], [5, "2820 3387 22 -3 21 -12 23 -13"], [5, "2893 3271 9 21 0 24 -1 24 -1 24 -4 24 1 11"], [5, "2907 3277 21 -3 23 -7 23 -4 3 24 1 24 1 24 1 24 1 24 -4 23 -23 -4 -11 -2"], [5, "2947 3286 2 22 -8 23 -14 19 -15 13"], [5, "2917 3309 17 18 17 17 10 19"], [5, "3099 3399 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "312 3956 11 -25 10 -25 11 -25 11 -25 10 -26 11 -25 18 -16 26 -9 25 -9 26 -8 22 9 18 20 17 21 -9 26 -10 25 -10 26 -12 24 -26 7 -25 7 -26 7 -25 7 -26 6 -26 7 -16 4"], [12, "313 3959 20 -19 19 -18 20 -19 20 -19 24 -22"], [12, "431 3854 4 2"], [12, "484 3766 20 -19 20 8 18 19 13 21 -23 20"], [13, "849 3701 4 24 -15 25 -17 24 -18 24 -18 16"], [13, "841 3754 29 -5 13 -1"], [13, "819 3792 29 -4 26 -6"], [13, "811 3830 29 -3 38 -9"], [13, "836 3796 9 25 -1 29 -1 28 25 -15 10 -8"], [13, "895 3740 11 27 -1 29 -2 30 -3 30 -4 35"], [13, "913 3745 27 -1 29 -5 25 -1 1 29 -1 30 0 29 -1 30 -1 29 -21 6 -16 -9"], [13, "959 3768 2 27 -12 27 -19 23 -13 10"], [13, "922 3793 18 23 19 23 9 21"], [13, "1103 3706 0 26 -16 24 -15 13"], [13, "1112 3738 29 -5 18 -1"], [13, "1123 3748 16 16"], [13, "1183 3695 1 26 -18 23 -7 7"], [13, "1191 3730 29 -3 27 -4"], [13, "1197 3744 23 20"], [13, "1193 3780 -27 0 -28 12 -32 8"], [13, "1099 3817 30 1 29 -5 29 -6 15 0"], [13, "1073 3863 29 -1 29 -6 30 -4 29 -5 30 -2 20 4"], [13, "1132 3793 11 24 -4 29 1 30 16 23 28 6 30 1 29 -5 12 -21 0 -23"], [5, "822 4114 24 1 24 -4 23 -5 18 -1"], [5, "855 4060 11 17 -1 24 -1 24 -5 23"], [5, "819 4157 24 0 24 -6 20 4 -8 23 -12 21 -17 17 -22 11 -23 7 -15 2"], [5, "826 4172 20 12 17 16 18 17 20 14 21 11 24 1 19 1"], [5, "1026 4129 23 -1 24 -6 8 1"], [5, "1050 4073 10 18 -1 24 -2 24 0 24 0 25 0 24 -16 2 -9 -5"], [5, "1007 4182 20 -5 20 -13 21 -14"], [5, "1100 4111 24 -1 23 -6 12 0"], [5, "1120 4064 9 18 -1 24 -5 27"], [5, "1084 4143 23 -1 24 -4 24 -2 31 3"], [5, "1082 4172 23 0 24 -4 24 -4 25 2"], [5, "1136 4150 10 18 -1 24 -1 24 -3 23 -26 -12"], [5, "1099 4188 13 15"], [5, "1274 4099 23 1 23 -6 24 -5 20 -2"], [5, "1254 4090 9 21 -1 24 -3 24 -5 24 -9 23 -11 21 -12 15"], [5, "1286 4164 24 0 23 -6 24 -5 16 -1"], [5, "1310 4114 12 13 0 24 1 24 0 24 -3 16"], [5, "1267 4229 23 0 24 -3 24 -3 24 -3 24 -1 13 4"], [5, "1373 4179 20 14 4 8"], [5, "1497 4102 24 -1 24 -7 23 -6 10 -1"], [5, "1480 4099 10 19 -1 24 -6 23 -14 20 -14 12"], [5, "1510 4126 23 -8 13 -1"], [5, "1499 4145 10 21 1 10"], [5, "1509 4142 23 -7 0 19"], [5, "1518 4172 28 -7"], [5, "1530 4056 14 18 6 23 9 23 12 21 16 18 19 15 15 -7 2 -20"], [5, "1583 4103 1 21 -10 22 -16 18 -11 8"], [5, "1568 4060 21 15"], [5, "1495 4196 -5 23 -4 12"], [5, "1510 4193 12 21 20 13 23 5 24 -3 -5 -20 -6 -9"], [5, "1538 4182 22 14"], [5, "1590 4186 21 13 7 8"], [5, "1714 4213 11 17 -8 17 -5 8"], [5, "1828 4081 -2 23 -6 23"], [5, "1836 4088 23 -1 24 -5 24 -3 23 3 -16 23"], [5, "1865 4132 23 -6 27 -5"], [5, "1857 4100 5 18 -5 24 0 22 23 -7 24 -5 24 -2 8 17 -4 24 -6 23 -15 11 -18 -12"], [5, "1812 4202 23 -1 24 -5 23 -5 25 3"], [5, "2096 4053 21 12 6 7"], [5, "2058 4085 -5 22 -7 20"], [5, "2063 4103 22 -5 23 -4 24 -3 24 -3 21 7 -16 21"], [5, "2077 4125 23 -1 23 -7 16 9 -20 22"], [5, "2107 4147 11 21 3 24 -1 25 -10 16 -26 -14"], [5, "2034 4175 23 3 24 -4 24 -2 24 -2 24 -2 24 -2 23 6"], [5, "2262 4104 24 0 23 -4 24 -4 24 -4 24 -3 25 0 11 3"], [5, "2322 4049 4 22 -5 23 -9 23 -12 21 -15 19 -17 17 -20 15"], [5, "2314 4131 3 24 0 24 -3 24 -4 28"], [5, "2323 4128 23 -2 23 -3 5 21 2 25 2 24 2 24 -12 12 -16 -8"], [5, "2325 4159 22 -6 11 0"], [5, "2325 4189 23 -6 13 1"], [5, "2476 4112 23 -2 23 -8 11 0"], [5, "2512 4063 4 21 -8 23 -8 23 -9 22 16 5 23 -7 10 1"], [5, "2513 4135 6 19 0 24 0 24 0 25 3 11"], [5, "2468 4193 21 0 22 -9 22 -10 9 -4"], [5, "2553 4099 24 -3 24 -3 -8 20 -16 19 -18 15 -12 7"], [5, "2588 4132 21 9 15 14"], [5, "2553 4170 24 0 24 -5 12 1"], [5, "2576 4175 7 21 -5 19"], [5, "2534 4224 24 0 24 -3 24 -3 24 -1 12 4"], [5, "2814 4077 -23 1 -22 10 -28 7"], [5, "2706 4116 24 -1 23 -4 24 -2 24 -3 25 -3 24 -2 12 5"], [5, "2735 4134 9 21 6 30"], [5, "2746 4133 21 2 24 -3 25 -3 12 13 -6 23 -2 15"], [5, "2766 4158 24 -4 16 1"], [5, "2757 4180 18 -4 24 -3 10 -1"], [5, "2777 4089 9 16 0 24 -1 24 0 24 0 24 -5 23"], [5, "2754 4204 24 0 24 -4 17 2"], [5, "2720 4235 24 1 24 -2 24 -3 24 -1 25 -1 15 5"], [5, "2958 4210 11 17 -8 18 -5 7"], [5, "3077 4091 24 1 24 -4 23 -4 17 -1"], [5, "3073 4119 12 19 5 24 5 18"], [5, "3093 4125 19 0 24 -5 24 -2 8 18 -5 24 -3 18"], [5, "3103 4147 24 -4 19 0"], [5, "3116 4125 8 20 -3 24"], [5, "3098 4177 23 -5 25 -5"], [5, "3054 4161 11 20 0 24 11 13 23 -6 24 -4 24 -4 24 -2 10 -4"], [5, "3183 4148 9 18 -2 24 -2 24 -1 12"], [5, "3300 4090 24 1 24 -3 25 -1 24 -3 26 4"], [5, "3330 4066 10 19 2 19"], [5, "3383 4059 3 21 -12 24"], [5, "3317 4116 9 20 5 27"], [5, "3325 4116 21 1 24 -3 23 3 -4 22 -7 21"], [5, "3334 4139 21 -4 18 0"], [5, "3333 4155 24 -1 20 1"], [5, "3282 4188 24 1 24 -3 24 -2 24 -1 24 -1 24 -1 13 6"], [5, "3349 4156 9 16 -1 24 -2 24 -2 18"], [5, "3528 4084 7 22 -2 25 -2 24 -3 23 -4 24 -2 24"], [5, "3537 4085 23 1 24 -2 24 -2 24 -2 10 13 -2 24 -2 24 0 25 -1 24 0 23 -3 24"], [5, "3573 4097 -5 20 -17 18 -9 7"], [5, "3576 4119 23 -5 -1 15 -15 19 -20 14 -25 8"], [5, "3569 4129 18 14 20 14 28 6"], [5, "3581 4161 13 12"], [5, "3570 4183 19 21"], [5, "3527 4219 16 -4 24 0 24 -1 24 0 10 3"], [5, "3763 4079 24 0 24 -6 23 -5 10 0"], [5, "3750 4114 12 19 5 24 4 11"], [5, "3760 4115 21 -2 24 -5 24 -5 19 8 -6 23 -9 31"], [5, "3778 4137 23 -5 22 -2"], [5, "3773 4156 18 0 24 -4 11 -2"], [5, "3786 4083 11 9 0 25 -1 24 -1 24 -6 23 -16 19 -21 12 -31 10"], [5, "3742 4174 23 7 20 15 19 15 20 12 22 10 24 0 20 -1"], [5, "4024 4067 2 18 -17 25"], [5, "3985 4109 7 22 -2 24 -2 24 -3 24 -1 23"], [5, "3997 4114 23 -1 24 -6 20 0 4 18 -1 24 0 24 -1 25 -1 24 -19 0"], [5, "3997 4155 23 -6 24 -1"], [5, "3993 4188 23 -5 25 0"], [5, "3989 4226 22 -5 24 -2 16 2"], [5, "4215 4077 1 21 -13 20 -20 22"], [5, "4209 4119 23 -2 1 18 -12 21 -14 20 -25 20"], [5, "4204 4133 11 9"], [5, "4189 4144 12 16"], [5, "4247 4138 23 -3 24 -5 12 1"], [5, "4264 4075 10 19 -3 24 -4 24 -7 23 -17 17 -22 9"], [5, "4276 4149 12 20 17 18 26 6"], [5, "4295 4094 19 16"], [5, "4185 4205 -10 22 -8 11"], [5, "4215 4207 9 19"], [5, "4251 4207 16 21"], [5, "4293 4204 17 16 6 16"], [5, "4445 4236 -9 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "333 4750 9 -26 8 -25 10 -26 20 -18 20 -17 20 -18 20 -18 20 -18 20 3 19 19 19 19 6 21 -19 19 -19 19 -20 19 -19 18 -19 19 -23 11 -27 4 -27 3 -22 -11"], [12, "443 4612 19 19 19 19 24 25"], [12, "314 4797 27 -1 26 -1 27 0 27 -1 27 -1 27 -1 28 -1 11 -1"], [13, "816 4567 29 3 30 -4 29 -2 30 -2 29 -2 29 6"], [13, "857 4539 14 23 4 30"], [13, "933 4524 6 23 -11 27 -5 14"], [13, "826 4599 -7 27 -6 22"], [13, "833 4611 27 1 29 -5 30 -3 29 -2 27 8 -22 22"], [13, "830 4660 26 25"], [13, "959 4664 -25 4 -16 10"], [13, "883 4625 8 25 -7 29 -14 26 -22 20 -27 12 -13 4"], [13, "894 4679 14 25 20 22 21 20 29 6 11 2"], [13, "1150 4530 13 22 -1 30 -2 29 -6 11"], [13, "1106 4584 23 24"], [13, "1209 4560 -3 22 -27 21"], [13, "1074 4638 29 0 30 -4 29 -4 30 -3 29 -2 29 4"], [13, "1134 4648 -1 27 -17 24 -21 21 -32 17"], [13, "1163 4633 12 24 -3 29 2 30 19 20 30 3 29 -3 16 -17 0 -37"], [13, "1385 4532 2 26 -14 26 -16 15"], [13, "1396 4559 28 -6 20 -3"], [13, "1404 4573 19 17"], [13, "1464 4519 3 25 -15 25 -10 10"], [13, "1474 4544 30 -5 29 -7"], [13, "1482 4568 26 19"], [13, "1481 4599 -28 1 -26 13 -35 11"], [13, "1387 4649 29 0 29 -6 29 -8 19 -2"], [13, "1364 4692 29 -2 29 -7 29 -6 29 -6 30 -5 28 3"], [13, "1426 4620 12 22 -1 30 2 30 14 25 29 7 29 0 30 -4 20 -14 -2 -36"], [5, "821 4934 22 20"], [5, "914 4913 -2 17 -18 14"], [5, "833 4976 23 1 24 -5 24 -5 10 0"], [5, "788 5014 24 0 24 -4 24 -3 24 -3 24 -2 24 -2 23 0 10 4"], [5, "856 4908 15 14 -1 24 1 25 1 24 1 24 1 24 0 24 1 29"], [5, "1123 4917 -22 4 -21 13 -11 4"], [5, "1067 4957 22 -3 23 -6 24 -5 12 2"], [5, "1095 4934 7 19 3 28"], [5, "1098 4957 -13 20 -24 18"], [5, "1110 4951 19 14 21 11 28 0"], [5, "1069 5000 23 -4 23 -7 8 9 5 14 18 8 -6 24 -21 1"], [5, "1094 5000 1 21 -15 19 -9 6"], [5, "1023 4928 21 12 5 7"], [5, "1005 4992 23 -6 17 5 -5 23 12 22 -4 10"], [5, "1014 5056 23 -3 23 -1 24 7 23 7 24 4 24 3 29 -8"], [5, "1240 4937 9 21 0 24 0 25 2 20"], [5, "1247 4939 23 -3 17 3 2 25 1 24 1 24 -1 14"], [5, "1251 4981 21 -5"], [5, "1253 5020 28 -7"], [5, "1315 4922 11 20 1 24 -1 24 -2 24 -7 24 -11 21 -16 19 -11 7"], [5, "1335 4933 19 -9 18 -4 3 24 2 25 3 24 2 24 2 24 1 24 -18 3 -12 -6"], [5, "1335 4965 29 -5"], [5, "1330 5008 23 -6 11 0"], [5, "1462 4993 24 -2 23 -7 31 -8"], [5, "1484 4929 9 21 0 24 3 24 7 23 9 22 14 20 19 10 5 -24 1 -9"], [5, "1532 4998 -4 21 -15 20 -19 14 -28 14"], [5, "1517 4936 22 17"], [5, "1564 4965 8 22 -1 24 1 22"], [5, "1592 4919 12 15 0 24 0 24 1 24 1 25 2 24 -2 21 -20 -6 -7 -5"], [5, "1796 4917 -23 0 -22 11 -22 6 -9 3"], [5, "1679 4966 24 -1 24 -4 24 -4 24 -3 24 -3 24 -2 19 3"], [5, "1712 4983 10 20 6 32"], [5, "1721 4980 22 2 24 -4 24 -3 17 9 -6 23 -4 21"], [5, "1740 5003 24 -4 17 0"], [5, "1732 5025 19 -4 24 -3 13 -2"], [5, "1753 4935 9 16 0 24 -1 24 -1 24 0 25 -5 29"], [5, "1728 5054 24 0 24 -3 20 1"], [5, "1695 5085 24 1 23 -3 24 -3 24 -2 24 -1 22 5"], [5, "1984 4909 10 16 0 24 -4 23"], [5, "2002 4949 22 -7 18 -1"], [5, "1957 4976 10 20 5 26"], [5, "1965 4977 22 0 24 -5 20 6 -11 23"], [5, "1973 5021 20 -6 24 -4 18 3"], [5, "1943 5036 -10 22 -9 17"], [5, "1970 5039 13 25"], [5, "2001 5033 14 26"], [5, "2036 5027 18 16 16 24"], [5, "2163 5058 11 16 -8 18 -5 8"], [5, "2261 4937 23 1 24 -5 24 -4 24 -4 24 -4 28 6"], [5, "2337 4935 3 20 -13 20 -15 19 -16 18 -19 15 -20 13 -11 6"], [5, "2314 4960 12 20 1 25 1 24 -1 24 2 26"], [5, "2357 4988 20 12 20 14 15 19"], [5, "2547 4915 2 20 -12 21 -15 19 -18 17 -19 15 -10 5"], [5, "2560 4940 15 18 17 17 18 16 21 10 26 6"], [5, "2528 4992 23 -1 31 -3"], [5, "2499 5025 24 1 24 -4 24 -2 24 -1 20 4"], [5, "2560 5029 -17 16 -15 18 19 3 23 -5 23 -2"], [5, "2580 5043 17 17 12 21"], [5, "2747 4912 20 17"], [5, "2807 4900 -1 19 -17 17"], [5, "2746 4950 24 -1 24 -5 23 -5 10 -1"], [5, "2749 4977 24 -2 23 -5 27 -2"], [5, "2723 5011 24 -1 23 -5 24 -4 24 -3 24 -3 13 3"], [5, "2775 4955 8 21 -3 23"], [5, "2734 5028 13 19 9 20"], [5, "2742 5029 22 1 24 -5 23 -5 24 -1 6 20 -10 19"], [5, "2771 5035 4 22 5 10"], [5, "2802 5026 5 20 -5 16"], [5, "2714 5077 23 0 24 -4 24 -3 25 -2 24 -3 24 -2 26 4"], [5, "2963 4906 6 20 -11 21 -13 20 -15 19 -15 17"], [5, "2950 4973 5 22 1 25 -1 24 1 30"], [5, "3012 4910 21 11 7 10"], [5, "2988 4961 24 1 24 -4 23 -6 15 0"], [5, "2994 5010 23 0 24 -4 29 -2"], [5, "3023 4963 7 21 1 24 1 24 -4 14"], [5, "2974 5054 24 1 24 -4 24 -2 24 -2 26 4"], [5, "3141 4941 23 2 24 -5 23 -5 24 -4 24 -3 24 -4 23 1 10 5"], [5, "3221 4936 8 20 2 24 2 24 1 24 2 24 2 31"], [5, "3240 4973 21 11 24 18"], [5, "3415 4924 24 0 24 -5 23 -5 20 -1"], [5, "3447 4927 -1 19 -11 14"], [5, "3387 4970 14 19 4 24 4 24 5 20"], [5, "3397 4970 23 -1 24 -6 24 -4 24 -4 24 -2 12 18 -1 24 -2 24 -4 24 0 12"], [5, "3432 4973 8 16 2 24 6 30"], [5, "3473 4965 9 20 1 24 -2 28"], [5, "3450 4996 19 -5"], [5, "3451 5021 19 -5"], [5, "3423 5052 20 -5 24 -3 24 -3 24 -1"], [5, "3633 4906 2 17 -11 21 -9 13"], [5, "3605 4954 8 21 1 24 1 24 2 8"], [5, "3616 4959 24 -3 20 1 0 24 -2 24 -5 23 1 11"], [5, "3622 4993 24 -4"], [5, "3620 5029 23 -7"], [5, "3708 4892 5 20 -10 21 -13 21 -15 18"], [5, "3693 4956 24 -5 24 -1 3 21 -1 24 -1 25 -7 23 -14 17 -23 -15"], [5, "3685 4986 21 22"], [5, "3884 4893 25 17"], [5, "3848 4926 -5 23 -5 18"], [5, "3857 4941 22 -6 24 -5 23 -4 24 -4 12 12 -12 14"], [5, "3867 4964 22 -2 23 -8 10 11 -16 18"], [5, "3898 4983 10 22 3 24 -1 24 -14 9 -20 -10"], [5, "3826 5014 23 1 24 -5 24 -3 24 -3 24 -3 24 -3 14 5"], [5, "4100 5066 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "430 5415 8 26 8 25 9 24 26 9 25 8 14 10 -25 7 -26 8 -19 15 -7 25 -7 26 -8 24 -6 -26 -6 -26 -6 -26 -20 -15 -25 -9 -26 -9 18 -10 25 -8 26 -9 9 -25 9 -26 8 -24"], [12, "534 5410 -1 28 0 23"], [12, "506 5441 27 0 22 1"], [13, "808 5406 25 20"], [13, "797 5451 24 19"], [13, "806 5576 -1 -27 12 -27 14 -29"], [13, "875 5392 2 22 -14 22"], [13, "843 5434 12 26 4 21"], [13, "854 5436 27 -6 26 4 -8 28 -3 14"], [13, "862 5459 25 -5"], [13, "860 5476 29 -8"], [13, "871 5480 13 13"], [13, "836 5508 29 -5 29 -8 11 0"], [13, "872 5518 18 12 -9 28 -20 9 -11 -6"], [13, "867 5510 -9 25 -20 22 -14 9"], [13, "938 5399 6 24 -11 27 -19 33"], [13, "934 5468 29 -6 26 -6"], [13, "943 5471 8 24 -6 29 -15 25 -27 18"], [13, "909 5507 21 19 20 22 23 20 34 4"], [13, "1157 5389 14 22 -1 29 -1 30 -5 9"], [13, "1117 5438 23 22"], [13, "1218 5408 -2 21 -27 22"], [13, "1086 5496 29 -2 29 -6 29 -4 30 -4 29 -4 27 3"], [13, "1146 5501 -1 27 -15 25 -21 21 -30 18"], [13, "1177 5490 12 23 -2 30 3 30 21 17 30 1 29 -5 11 -21 0 -32"], [13, "1390 5394 1 26 -15 25 -16 14"], [13, "1399 5418 28 -7 18 -3"], [13, "1402 5430 17 16"], [13, "1464 5379 1 26 -16 24 -8 9"], [13, "1476 5406 29 -6 28 -6"], [13, "1480 5425 24 18"], [13, "1476 5457 -28 2 -26 13 -33 10"], [13, "1386 5503 29 0 29 -7 29 -8 15 -1"], [13, "1361 5547 29 -2 29 -7 29 -7 29 -6 29 -4 23 3"], [13, "1423 5480 11 23 -2 29 2 30 16 23 29 5 29 -2 29 -6 13 -20 0 -27"], [5, "796 5798 7 18 -1 25 0 22"], [5, "828 5751 11 18 0 25 0 24 0 24 0 24 -1 24 -1 30"], [5, "886 5752 7 19 -9 23 -11 22 -16 22"], [5, "889 5802 24 -3 24 -6 13 0"], [5, "891 5812 24 21"], [5, "859 5851 10 19 4 24 4 19"], [5, "873 5849 23 0 24 -4 21 5 -4 22 -10 19"], [5, "897 5858 6 21 -4 18"], [5, "880 5909 22 -6 24 -1 13 3"], [5, "1027 5764 7 22 -1 25 -2 24 -3 24 0 15"], [5, "1042 5769 23 -4 9 14 0 24 -1 24 -1 24 -2 24"], [5, "1035 5819 20 -4"], [5, "1037 5871 23 -6"], [5, "1084 5799 23 0 24 -4 24 -4 24 -3 9 2"], [5, "1138 5742 10 18 -2 24 -1 24 0 24 0 25 -1 24 -2 18 -22 -6 -8 -3"], [5, "1090 5829 21 22"], [5, "1244 5794 24 -2 23 -7 16 -2"], [5, "1272 5733 11 16 0 24 0 24 1 24 1 24 2 24 0 21 -29 -8"], [5, "1231 5858 21 -8 19 -15 20 -14 13 -8"], [5, "1365 5750 -8 17 -22 11 -8 5"], [5, "1315 5746 8 20 2 25 16 15 24 0 24 -6 2 -26"], [5, "1326 5829 8 22 -1 24 0 23"], [5, "1336 5837 22 -8 22 0 5 20 1 24 -3 21 -12 -3"], [5, "1336 5861 31 -5"], [5, "1339 5891 23 -5 16 1"], [5, "1512 5777 24 0 23 -6 26 -3"], [5, "1468 5831 24 0 23 -5 24 -5 24 -4 24 -3 25 -3 18 4"], [5, "1541 5825 10 16 1 24 1 24 -11 17 -20 -10"], [5, "1503 5854 -10 22 -9 14"], [5, "1586 5853 20 13 16 20"], [5, "1714 5887 11 16 -8 18 -5 7"], [5, "1843 5737 0 21 -14 20 -12 10"], [5, "1846 5759 24 -4 14 -1"], [5, "1855 5769 13 13"], [5, "1906 5729 1 21 -15 19 -6 6"], [5, "1912 5753 24 -3 22 -4"], [5, "1913 5768 19 16"], [5, "1912 5797 -23 0 -22 10 -26 6"], [5, "1834 5828 24 1 24 -4 23 -6 12 0"], [5, "1814 5860 24 -1 23 -4 24 -4 24 -3 25 -3 16 4"], [5, "1865 5810 8 20 -3 24 1 24 13 19 24 5 24 0 23 -4 10 -17 0 -19"], [5, "2123 5739 22 18"], [5, "2088 5788 23 -2 24 -5 23 -5 24 -2 9 3"], [5, "2117 5788 8 20 -3 24 -11 21 -12 10"], [5, "2142 5787 8 14 0 24 1 24 -2 21 -21 -5"], [5, "2103 5813 -12 27"], [5, "2158 5809 21 13 11 13"], [5, "2057 5749 23 20"], [5, "2032 5811 23 -6 15 9 -8 22 9 22 -2 9"], [5, "2031 5879 22 -3 24 -3 23 9 22 9 23 8 24 5 24 -2 11 -4"], [5, "2324 5795 23 0 24 -5 23 -5 30 -1"], [5, "2374 5739 10 18 -1 24 0 25 1 24 1 24 -11 11 -23 -7"], [5, "2328 5818 19 17"], [5, "2280 5745 24 19"], [5, "2260 5813 23 -6 14 10 -7 22 10 22 -3 10"], [5, "2259 5881 23 -3 23 -2 23 8 23 8 23 7 24 3 24 -4 9 -3"], [5, "2522 5771 8 19 -2 24 -4 24 -7 23 -13 21 -17 17 -12 7"], [5, "2536 5782 22 -8 23 -3 -4 22 -4 24 -3 24 -3 24 2 24 18 14 24 3 23 -5 8 -22 2 -15"], [5, "2769 5766 -22 4 -20 14 -16 8"], [5, "2690 5820 23 -3 23 -6 24 -6 8 0"], [5, "2737 5783 6 17 0 24 0 25 -1 24 -1 24 2 12"], [5, "2736 5816 -8 21 -13 20 -16 19 -6 7"], [5, "2745 5832 17 11"], [5, "2805 5758 10 16 -1 24 -1 25 0 21"], [5, "2784 5805 -6 28"], [5, "2830 5790 22 10 11 12"], [5, "2835 5821 1 20 -10 22 -14 20 -17 17 -19 14 -20 10"], [5, "3002 5751 4 18 -13 23"], [5, "2971 5796 9 21 1 24 0 25 0 24 1 19"], [5, "2984 5797 23 -3 23 -6 20 -3 4 23 2 24 2 24 2 24 0 22 -18 -5"], [5, "2982 5836 22 -7 22 -2"], [5, "2990 5869 22 -7 23 0"], [5, "2988 5902 22 -6 24 -3 13 2"], [5, "3176 5781 24 0 28 -3"], [5, "3151 5818 24 0 24 -4 28 -2"], [5, "3197 5819 -14 19 -13 20 18 1 27 -7"], [5, "3210 5836 14 27"], [5, "3234 5815 23 -1 24 -6 22 -2 -3 23 -4 24 -8 23 -14 16 -20 -14"], [5, "3263 5755 6 20 -5 24 -6 23 -8 23 -11 22 -14 19 -14 15"], [5, "3392 5761 23 19"], [5, "3374 5802 21 13"], [5, "3387 5905 -1 -22 10 -22 10 -22 4 -8"], [5, "3461 5748 10 18 1 24 -3 18"], [5, "3431 5775 16 16"], [5, "3503 5756 -5 17 -14 13"], [5, "3432 5807 9 20 -1 25 -1 24 -5 31"], [5, "3449 5811 22 -4 24 -6 7 20 1 24 2 24 2 24 -12 14 -19 -9"], [5, "3449 5841 24 -5 12 0"], [5, "3447 5867 22 -2 16 -3"], [5, "3644 5769 1 21 -13 20 -12 10"], [5, "3648 5798 24 -2 23 -5 31 -5"], [5, "3623 5843 23 -1 24 -4 24 -4 24 -3 24 -2 13 5"], [5, "3674 5745 12 17 -1 24 -2 24 -2 24 -5 24 -10 22 -17 16 -22 11 -21 6"], [5, "3688 5847 12 20 16 19 17 18 21 9 23 5"], [5, "3876 5915 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "318 6372 18 -19 19 -20 18 -19 19 -19 18 -19 19 -19 24 -10 24 13 19 19 19 19 20 20 10 24 -10 25 -19 19 -19 20 -19 19 -19 19 -19 18 -28 0 -25 -4 -18 -21 -18 -20 -17 -20 -18 -20"], [12, "395 6312 19 19 20 19 19 18 19 19 19 19 17 16"], [12, "445 6464 27 1 27 0 26 0 19 0"], [13, "782 6286 30 -3 38 -8"], [13, "819 6217 12 18 -1 30 -3 29 -3 29 -3 30 -3 29 -4 36"], [13, "820 6286 -10 27 -17 24 -23 27"], [13, "835 6302 11 14"], [13, "902 6203 -5 24 -27 26"], [13, "901 6234 30 -4 -5 19 -11 9"], [13, "858 6267 12 26 3 16"], [13, "866 6265 27 1 30 -6 29 1 -6 26 -8 10"], [13, "881 6304 27 -5 31 -6"], [13, "907 6266 -3 26 -16 25 -30 22"], [13, "892 6317 20 21 6 28 -3 30 -14 22 -26 -13"], [13, "903 6325 -15 23 -24 18 -11 5"], [13, "914 6339 -13 25 -22 20 -29 15"], [13, "954 6309 -9 21 -16 10"], [13, "927 6346 16 23 23 18 37 7"], [13, "1130 6286 21 -8 29 -6 29 -5 27 5 -18 27"], [13, "1111 6276 9 26 -4 29 -7 29 -13 27 -19 22 -17 11"], [13, "1167 6218 11 21 -2 30 -3 30 -7 22"], [13, "1138 6327 30 -3 28 -3 -2 27 -14 26 -20 21 -28 11 -22 5"], [13, "1129 6343 25 14 20 22 22 21 24 17 30 5 18 2"], [13, "1339 6288 28 -6 28 -8"], [13, "1370 6223 11 19 0 30 1 30 1 30 2 29 2 30 -13 16 -19 -9"], [13, "1330 6353 25 -11 23 -19 17 -15"], [13, "1440 6207 25 16"], [13, "1416 6241 -4 35"], [13, "1423 6257 27 -10 29 -6 29 -2 -10 23"], [13, "1433 6271 -17 23 -13 13"], [13, "1431 6285 24 1 -12 27 -17 24 -29 24"], [13, "1420 6297 13 8"], [13, "1410 6316 11 12"], [13, "1469 6280 28 -8 1 20 -9 10"], [13, "1460 6292 25 14 24 16 30 5 14 -1"], [13, "1438 6336 29 -5 18 -2"], [13, "1424 6365 29 -4 29 -7 31 -1"], [13, "1463 6359 9 26 -4 26 -22 -7"], [13, "1430 6382 -13 33"], [13, "1493 6378 27 14 10 13"], [5, "783 6621 22 2 24 -4 24 -4 24 -4 24 -3 24 -2 24 -1 9 5"], [5, "814 6650 9 20 5 27"], [5, "823 6655 23 -3 21 3 -12 25"], [5, "830 6694 22 -7 17 1"], [5, "895 6614 10 13 0 24 0 24 0 24 0 24 -1 25 -17 3 -16 -9"], [5, "1029 6634 10 18 -1 24 -3 24 17 -3 18 -16 17 -16"], [5, "1081 6618 19 18"], [5, "1140 6612 7 21 -5 24 -9 23 -11 21 -17 17 -20 14 -16 7"], [5, "1129 6692 17 16 16 18 2 10"], [5, "1235 6645 24 -2 24 -5"], [5, "1265 6593 9 16 -2 25 -2 24 -1 24 0 24 -1 24 -7 18 -19 -11"], [5, "1225 6698 21 -7 19 -15 17 -11"], [5, "1327 6586 20 16"], [5, "1300 6611 -6 28"], [5, "1310 6621 22 -6 24 -4 24 -1 -8 20"], [5, "1319 6635 -15 18 -12 11"], [5, "1315 6646 20 2 -11 21 -15 19 -19 15 -9 4"], [5, "1302 6660 9 8"], [5, "1295 6673 9 11"], [5, "1345 6642 23 -5 1 15 -8 9"], [5, "1338 6655 19 14 18 15 24 6 14 1"], [5, "1316 6691 24 -2 16 -1"], [5, "1305 6711 24 -1 23 -4 28 1"], [5, "1333 6716 6 21 -4 23 -19 -8"], [5, "1308 6726 -14 26"], [5, "1361 6725 21 12 8 12"], [5, "1457 6673 23 4 24 -4 24 -3 24 -2 24 -2 24 -1 22 7"], [5, "1747 6594 11 18 0 25 2 24 2 24 2 24 2 24 -17 6 -19 -7"], [5, "1709 6660 -9 23 -11 20"], [5, "1800 6652 20 14 18 23"], [5, "1958 6593 -3 18 -14 15"], [5, "1927 6621 11 19 3 24 2 24 1 24 0 25 1 29"], [5, "1943 6645 23 -8 11 -1"], [5, "1947 6680 22 -8 11 -1"], [5, "1906 6724 20 0 22 -11 22 -10 18 -8"], [5, "1995 6613 9 19 -2 24 -14 17"], [5, "2009 6618 21 -10 8 17 2 23 22 6 18 -1"], [5, "1994 6683 24 -4 22 -3 1 22 -9 22 -16 18 -22 11 -17 4"], [5, "1996 6696 20 13 17 18 19 15 20 10 31 2"], [5, "2164 6733 11 17 -8 18 -5 7"], [5, "2243 6691 22 -4 22 -10 21 -11 22 -11 21 -11 18 -2 -5 24 -6 24 -24 -1"], [5, "2315 6588 10 19 1 24 -1 24 -1 25 -1 27"], [5, "2277 6644 12 18 -1 24 3 24 10 21 23 8 24 2 24 0 24 -2 19 -11 -1 -24 -1 -11"], [5, "2479 6616 22 2 24 -4 24 -5 24 -3 24 -3 24 -2 20 5"], [5, "2500 6646 9 20 4 23"], [5, "2513 6644 23 -3 18 7 -11 20"], [5, "2521 6684 23 -6 14 1"], [5, "2576 6610 10 14 0 24 1 24 0 24 -1 24 -4 20 -26 -11"], [5, "2721 6627 11 19 0 24 -3 24 17 -3 17 -17 17 -16"], [5, "2774 6610 20 19"], [5, "2830 6599 7 21 -4 24 -8 23 -11 21 -17 18 -20 14 -15 7"], [5, "2823 6686 17 16 16 18 3 9"], [5, "2961 6612 24 -1 25 -3"], [5, "2952 6632 10 28"], [5, "2956 6630 23 0 23 -4 -2 17"], [5, "2965 6655 23 -5 24 -1"], [5, "2978 6586 8 16 -2 24 -3 24 -1 24 0 12"], [5, "2975 6658 -16 18 -20 14 -8 3"], [5, "2989 6660 15 13"], [5, "3045 6585 0 20 -12 21 -12 15"], [5, "3040 6625 24 -4 22 -3"], [5, "3059 6630 -1 21 -16 18 -24 10"], [5, "3026 6642 18 15 18 16 21 11 22 3"], [5, "2980 6694 24 1 24 -4 17 -1"], [5, "3006 6701 6 19 -5 27"], [5, "3019 6721 23 -5 9 1"], [5, "2970 6713 10 20 3 13"], [5, "2942 6754 23 1 24 -2 24 -2 24 -1 24 -1 21 5"], [5, "3182 6577 1 21 -13 20 -13 11"], [5, "3190 6600 23 -4 15 -2"], [5, "3197 6612 14 13"], [5, "3250 6565 1 21 -14 20 -7 6"], [5, "3252 6593 24 -3 23 -5"], [5, "3255 6606 20 16"], [5, "3258 6631 -23 1 -22 10 -27 7"], [5, "3178 6672 24 0 24 -5 24 -5 13 -1"], [5, "3156 6702 24 -2 24 -4 23 -5 24 -4 24 -2 20 3"], [5, "3209 6648 8 19 -2 24 1 24 12 20 23 5 24 0 24 -4 12 -15 0 -23"], [5, "3365 6642 23 -3 24 -6"], [5, "3399 6588 9 16 -2 24 -1 25 -1 24 0 24 -1 25 -7 17 -20 -9"], [5, "3354 6696 22 -8 19 -15 17 -13"], [5, "3461 6580 20 15"], [5, "3433 6611 -5 28"], [5, "3440 6616 22 -7 23 -5 24 -2 -8 21"], [5, "3450 6633 -15 18 -12 11"], [5, "3447 6642 20 1 -10 22 -15 19 -19 16 -9 5"], [5, "3433 6653 10 7"], [5, "3426 6668 8 10"], [5, "3475 6636 22 -6 2 16 -9 9"], [5, "3469 6652 20 13 19 14 23 5 14 1"], [5, "3447 6683 24 -2 15 -2"], [5, "3434 6711 23 -3 24 -4 28 0"], [5, "3465 6707 7 21 -4 23 -20 -7"], [5, "3442 6724 -13 27"], [5, "3492 6723 21 12 8 12"], [5, "3596 6623 24 -2 23 -6 11 0"], [5, "3624 6563 10 16 -1 25 -1 24 0 24 0 24 1 25 -2 21 -19 -1 -8 -5"], [5, "3581 6685 21 -4 20 -14 21 -12 8 -4"], [5, "3690 6559 9 20 -5 28"], [5, "3706 6586 23 -4 13 1"], [5, "3662 6617 10 21 6 30"], [5, "3673 6613 22 0 24 -3 20 7 -7 23 -5 18"], [5, "3678 6640 22 -5 17 0"], [5, "3679 6664 22 -4 16 0"], [5, "3648 6688 24 0 24 -2 24 -3 24 -1 25 4"], [5, "3688 6663 10 10 0 25 0 24 0 32"], [5, "3875 6742 -10 17 -19 0 -10 -16 7 -17 19 -3 13 21"], [12, "389 7152 -9 -26 -20 -17 -26 -5 -25 9 -17 21 -3 27 10 24 22 15 27 2 23 -12 15 -22 2 -17"], [12, "543 7142 -8 -25 -21 -17 -26 -4 -26 10 -17 22 -3 27 10 25 21 16 26 2 24 -12 14 -22 2 -17"], [12, "469 7270 -9 -25 -20 -17 -27 -4 -25 10 -16 21 -3 27 11 24 22 16 27 2 24 -13 14 -22 3 -17"], [13, "842 7050 28 20"], [13, "805 7100 28 -1 30 -6 18 1"], [13, "826 7123 11 17"], [13, "864 7109 -10 32"], [13, "824 7154 28 -2 37 -7"], [13, "802 7145 7 27 -6 29 -10 28 -19 26"], [13, "862 7163 -19 21 -19 15"], [13, "870 7193 -20 19 -28 20"], [13, "880 7221 -20 20 -21 21 -25 17"], [13, "900 7094 29 -2 29 -5 35 2"], [13, "934 7094 -20 30"], [13, "901 7125 8 27 -1 29 -1 29 1 11"], [13, "909 7130 29 -4 28 1 2 28 1 30 -1 38"], [13, "925 7149 13 22 -2 29 -6 29 -15 25 -32 19"], [13, "947 7234 23 19 16 25"], [13, "1151 7035 -2 25 -20 22 -22 20 -12 7"], [13, "1143 7079 29 -5 15 10 -18 24 -11 11"], [13, "1109 7131 28 -1 29 -7 28 -8 21 13 -17 31"], [13, "1148 7132 5 27 -7 11"], [13, "1102 7185 21 -6 29 -5 29 -5 28 0"], [13, "1089 7129 10 25 -2 29 1 30 11 27 27 12 29 3 30 0 30 -4 29 -6 4 -29 -1 -25"], [13, "1420 7106 28 -2 29 -7 28 -3"], [13, "1418 7048 7 20 -6 30 -6 29 -4 29 16 4 28 -8 30 -5 30 -3 13 18 -6 29 -7 29 -11 27 -24 0 -15 -11"], [13, "1351 7204 29 0 29 -5 30 -5 29 -4 23 5"], [13, "1664 7048 0 26 -17 24 -15 12"], [13, "1669 7077 29 -4 17 -1"], [13, "1679 7090 16 17"], [13, "1740 7045 1 26 -25 30"], [13, "1745 7076 30 -2 27 -5"], [13, "1749 7087 23 20"], [13, "1746 7124 -28 -1 -27 12 -31 7"], [13, "1651 7162 29 1 30 -4 29 -6 13 0"], [13, "1628 7202 29 0 29 -5 30 -4 29 -3 30 -2 19 5"], [13, "1689 7140 10 24 -3 30 1 29 16 23 28 7 30 0 29 -4 11 -22 1 -22"], [13, "1949 7079 27 -3 26 2 -10 22"], [13, "1940 7116 29 -8 31 -3"], [13, "1932 7075 8 26 -3 29 -6 29 -10 28 -14 26 -17 20"], [13, "1933 7154 5 29 -2 29"], [13, "1946 7159 24 -2 29 -5 8 21 -2 30 -21 -6"], [13, "1965 7130 9 25 0 29 0 30 -1 29 3 15"], [13, "2032 7109 8 26 0 30 0 24"], [13, "2066 7062 13 20 1 30 0 29 1 30 2 29 2 30 -14 14 -22 -12"], [5, "859 7421 9 17 -1 24 -4 20"], [5, "874 7460 23 -6 15 1"], [5, "830 7488 10 20 3 25"], [5, "837 7485 23 0 23 -5 17 11 -11 18"], [5, "846 7528 21 -6 24 -2 15 2"], [5, "816 7542 -10 22 -9 14"], [5, "838 7546 11 23"], [5, "873 7539 13 25"], [5, "906 7537 18 17 13 22"], [5, "1086 7413 -2 20 -17 18 -24 18"], [5, "1078 7447 24 -3 10 10 -14 19 -7 6"], [5, "1056 7488 23 -1 24 -4 23 -6 12 15 -12 20"], [5, "1087 7489 5 22 -5 7"], [5, "1055 7527 17 -5 24 -4 24 -4 18 1"], [5, "1041 7479 9 21 -2 24 2 24 11 21 22 8 24 3 25 0 24 -3 18 -10 0 -24 -1 -11"], [5, "1311 7424 11 16 0 24 -3 24"], [5, "1325 7459 22 -8 18 0"], [5, "1279 7493 11 19 6 27"], [5, "1292 7495 23 -1 23 -6 21 6 -11 23"], [5, "1302 7536 20 -6 24 -4 18 2"], [5, "1270 7551 -9 23 -9 17"], [5, "1294 7555 13 24"], [5, "1328 7548 15 26"], [5, "1360 7544 19 16 16 23"], [5, "1466 7479 24 -2 23 -6 12 0"], [5, "1498 7418 9 18 -2 24 -1 24 -1 25 0 24 -1 24 -7 14 -22 -11"], [5, "1450 7537 19 -6 20 -15 19 -14 10 -8"], [5, "1561 7421 -2 21 -15 19 -10 8"], [5, "1561 7453 24 -4 0 15 -14 19"], [5, "1533 7485 10 20 4 19"], [5, "1538 7489 22 -1 24 -4 21 5 -5 24 -8 9"], [5, "1517 7531 24 -1 24 -2 24 -3 24 -2 20 4"], [5, "1562 7493 5 20 -5 24 -12 21 -18 15 -15 6"], [5, "1574 7532 14 18 15 19 22 9 13 3"], [5, "1757 7416 -2 21 -17 17 -18 16 -11 6"], [5, "1745 7449 24 -3 14 8 -15 19 -11 10"], [5, "1716 7490 22 0 24 -4 24 -6 19 9 -14 28"], [5, "1751 7495 5 22 -6 10"], [5, "1717 7538 17 -4 23 -4 24 -3 25 0"], [5, "1705 7487 9 20 -3 24 1 24 7 23 20 12 24 4 24 2 24 -1 24 -5 9 -18 0 -28"], [5, "1940 7571 11 16 -8 18 -5 8"], [5, "2068 7439 24 1 24 -3 24 -5 31 -3"], [5, "2073 7471 7 22 0 24 -3 24 -6 24 -2 17"], [5, "2085 7471 21 -1 23 -5 21 0 3 20 0 24 0 24 -1 24 -7 20 -20 -7"], [5, "2111 7443 6 16 0 24 -2 25 -4 15"], [5, "2091 7501 24 -2 19 -3"], [5, "2029 7531 23 2 24 -3 24 -3 24 -2 24 -2 24 -1 26 5"], [5, "2323 7423 10 16 0 24 -4 23"], [5, "2337 7460 23 -7 17 1"], [5, "2295 7488 10 20 5 26"], [5, "2308 7490 23 1 23 -5 20 7 -11 22"], [5, "2310 7532 21 -5 24 -3 17 3"], [5, "2283 7544 -9 22 -9 16"], [5, "2308 7551 12 24"], [5, "2340 7548 14 27"], [5, "2376 7544 18 17 16 24"], [5, "2481 7514 23 4 24 -4 24 -3 24 -2 24 -2 24 -2 24 1 7 5"], [5, "2726 7459 21 23"], [5, "2708 7546 13 4 15 -19 18 -22"], [5, "2795 7433 5 20 -9 23 -13 20 -10 10"], [5, "2792 7484 24 -5 24 -5 2 16 -17 15"], [5, "2786 7503 6 21 -8 23 -16 18 -21 11 -13 2"], [5, "2799 7528 11 21 16 18 18 15 26 5"], [5, "3002 7459 0 20 -13 17"], [5, "3010 7478 23 -3 23 -7 11 -1"], [5, "3029 7432 10 17 0 25 -5 28"], [5, "2989 7513 23 -1 24 -5 24 -4 30 2"], [5, "3014 7516 1 21 -14 19 -14 11"], [5, "3037 7513 6 20 0 24 16 15 24 -1 9 -17 0 -20"], [5, "2951 7437 24 21"], [5, "2928 7510 23 -7 16 6 -9 22 10 22 -2 14"], [5, "2928 7571 23 -2 23 -1 23 8 23 8 23 7 24 4 24 -2 16 -4"], [5, "3164 7477 12 17 7 23 6 18"], [5, "3180 7475 21 -2 23 -5 24 -4 24 -4 17 9 -6 23 -8 9"], [5, "3191 7525 15 -6 24 -4 24 -4 24 -3 8 3"], [5, "3216 7425 14 15 0 24 1 25 1 24 1 24 2 24 1 24 1 18"], [5, "3415 7431 4 17 -11 22 -8 11"], [5, "3388 7478 9 21 1 24 3 31"], [5, "3400 7482 23 -3 19 2 0 24 0 25 -4 31"], [5, "3405 7515 23 -3"], [5, "3403 7551 22 -7"], [5, "3484 7421 6 20 -11 22 -12 21 -14 16"], [5, "3474 7482 24 -4 23 -1 3 22 0 25 -2 24 -6 23 -16 12 -19 -14"], [5, "3467 7510 21 22"], [5, "3637 7427 1 20 -13 21 -13 11"], [5, "3648 7447 23 -5 15 -2"], [5, "3649 7455 14 13"], [5, "3703 7415 1 21 -14 19 -7 7"], [5, "3708 7435 23 -4 23 -5"], [5, "3715 7453 20 15"], [5, "3709 7482 -23 1 -22 10 -27 8"], [5, "3634 7517 24 0 23 -5 24 -7 13 -1"], [5, "3612 7551 24 -2 23 -5 24 -5 24 -5 24 -3 19 2"], [5, "3666 7494 8 19 -2 24 1 24 13 20 24 4 24 -1 24 -4 11 -16 0 -22"], [5, "3852 7420 22 21"], [5, "3812 7481 23 -5 21 -8 0 19 -2 25 -2 24 17 -4 15 -12"], [5, "3893 7439 9 21 0 25 -2 24 -4 24 -9 23 -15 27"], [5, "3902 7444 21 0 23 -4 22 0 4 17 1 25 1 24 1 24 1 24 -2 24 -27 -6"], [5, "3915 7474 24 -3 21 -3"], [5, "3928 7454 8 21 -4 20"], [5, "3910 7499 24 -3 27 -3"], [5, "3910 7514 9 22 3 15"], [5, "3921 7518 22 -3 1 19"], [5, "3927 7544 30 -3"], [5, "4058 7456 14 24"], [5, "4114 7450 -11 25"], [5, "4037 7504 22 -1 24 -7 23 -6 20 -2"], [5, "4081 7412 12 14 0 24 0 25 0 24 -1 24 -1 24 -2 24 1 24"], [5, "4089 7499 -12 21 -14 20 -17 17 -7 6"], [5, "4100 7514 19 17"], [5, "4134 7448 9 20 1 24 0 24 1 24 -3 19"], [5, "4150 7452 21 -3 20 3 -1 24 0 24 0 24 -6 30"], [5, "4151 7487 24 -6"], [5, "4151 7524 24 -5"], [5, "4111 7566 24 -1 24 -3 24 -3 24 -2 20 4"], [5, "4306 7425 1 20 -11 22 -12 21 30 -3"], [5, "4332 7461 -3 21 -14 20 -14 19 14 4 22 -8"], [5, "4279 7567 21 -3 21 -12 21 -13"], [5, "4341 7478 12 20 3 24 3 24 4 13"], [5, "4351 7479 19 0 24 -5 24 -5 14 6 -1 24 -2 24 -4 24 -1 16"], [5, "4371 7516 23 -6 20 -2"], [5, "4385 7482 7 18 0 24 -3 18"], [5, "4367 7553 22 -6 30 -5"], [5, "4528 7564 11 17 -8 18 -5 7"], [5, "4741 7422 -22 2 -22 11 -16 4"], [5, "4672 7456 22 0 24 -4 24 -4 17 3"], [5, "4709 7434 5 20 -2 32"], [5, "4707 7459 -16 18 -19 14 -10 5"], [5, "4720 7459 18 16 19 14 31 3"], [5, "4675 7502 23 -1 24 -5 13 5 -7 20 24 3 -5 22 -14 17 -13 -9"], [5, "4693 7508 -2 21 -16 17 -13 8"], [5, "4631 7424 20 14 5 9"], [5, "4600 7492 23 -3 20 3 -9 22 7 23 -3 17"], [5, "4603 7559 22 -1 24 0 22 9 23 9 23 8 23 6 24 -1 16 -4"], [5, "4854 7437 9 21 1 24 -1 24 3 20"], [5, "4863 7438 22 -3 17 4 2 24 1 24 1 24 0 12"], [5, "4871 7477 21 -5"], [5, "4871 7515 28 -6"], [5, "4934 7425 10 20 1 24 0 24 -3 24 -7 23 -12 21 -16 18 -9 6"], [5, "4952 7430 20 -9 18 -2 2 24 3 24 2 25 2 24 2 24 1 24 -20 -1 -10 -5"], [5, "4948 7463 28 -5"], [5, "4950 7504 23 -5 10 0"], [5, "5144 7402 22 17"], [5, "5110 7436 24 2 24 -4 23 -5 28 -3"], [5, "5095 7434 8 20 -3 24 -4 24 -7 23 -9 23 -13 20 -13 15"], [5, "5108 7478 24 -1 24 -5 24 -4 24 -3 11 3"], [5, "5135 7449 8 21 2 33"], [5, "5173 7443 6 21 -8 24"], [5, "5148 7498 22 -6 13 2"], [5, "5128 7519 24 -1 24 -4 -3 20 -13 20 -19 15 -23 8 -20 3"], [5, "5124 7534 21 12 19 15 20 14 22 10 24 0 14 -1"], [5, "5342 7580 -9 16 -19 1 -11 -16 8 -17 19 -3 13 21"], [12, "424 7928 11 25 11 24 12 23 26 9 26 8 9 11 -25 10 -25 10 -17 19 -9 26 -9 25 -12 -12 -10 -25 -11 -25 -25 -10 -25 -9 -16 -11 25 -11 26 -11 19 -17 10 -26 9 -26 5 -13"], [13, "828 7902 5 25 -14 26 -15 25 -18 24 -12 12"], [13, "815 7970 5 29 -1 29 -1 30 -3 30 2 13"], [13, "899 7888 26 16"], [13, "868 7929 29 -1 29 -6 32 -5"], [13, "876 7954 16 34"], [13, "891 7952 27 -4 26 4 -10 14"], [13, "894 7982 27 -9 20 1"], [13, "855 7996 -3 28 -4 16"], [13, "862 8012 29 -7 28 -7 30 -5 27 3 -15 20"], [13, "872 8034 29 -3 28 -7 28 0"], [13, "909 8031 7 24 0 30 -15 17 -20 -10"], [13, "1074 7963 29 -2 29 -8 13 -1"], [13, "1072 7990 8 26 15 9 28 -10 13 -7"], [13, "1136 7972 6 26 -4 25"], [13, "1098 7899 13 19 0 30 -1 30 -1 29 -2 30 -2 29 26 -11 17 -12"], [13, "1162 7923 29 -2 29 -6 30 -4 24 3"], [13, "1198 7931 1 25 -5 10"], [13, "1167 7960 9 27 -1 29 -4 29 1 15"], [13, "1179 7969 29 -4 28 -4 7 26 0 30 2 29 -2 22"], [13, "1198 7988 13 22 -3 30 -5 29 -13 26 -23 19 -27 9"], [13, "1219 8076 22 19 18 27"], [13, "1425 7895 3 22 -18 31"], [13, "1384 7946 10 26 0 30 -1 29 -2 30 0 29"], [13, "1400 7954 29 -3 29 -7 26 -2 5 22 1 29 1 30 1 29 0 30 -23 2"], [13, "1401 8000 27 -9 30 -2"], [13, "1399 8041 27 -7 31 -2"], [13, "1398 8087 27 -7 30 -4 19 2"], [13, "1650 7950 29 -2 39 -7"], [13, "1618 8008 29 0 29 -8 29 -7 13 2"], [13, "1683 8008 -16 23 -13 26 15 6 27 -11 13 -4"], [13, "1700 8026 19 23 2 11"], [13, "1723 7997 29 -2 28 -9 29 -7 4 24 -3 30 -5 29 -10 28 -24 0 -15 -9"], [13, "1764 7908 10 24 -3 29 -5 29 -7 29 -11 27 -13 26 -18 24 -7 8"], [13, "1893 7963 30 -1 29 -7 18 -1"], [13, "1929 7893 12 20 0 30 -1 30 0 29 1 30 1 29 -8 24 -26 -18"], [13, "1873 8034 27 -3 24 -17 25 -15 15 -8"], [13, "2008 7910 25 16 6 10"], [13, "1991 7971 29 1 30 -5 27 -1"], [13, "1989 8004 14 28"], [13, "2043 7986 6 23 -11 28 -10 17"], [13, "1960 8068 29 2 30 -3 29 -1 30 -1 22 7"], [13, "2216 7947 28 2 29 -3 30 -3 30 -3 18 4"], [13, "2271 7904 8 23 -6 30 -9 22"], [13, "2232 7983 10 21 -1 30 -1 29 4 30"], [13, "2244 7982 29 1 29 -5 14 17 -4 30 -2 29 -7 32"], [13, "2248 8017 28 -6 14 0"], [13, "2247 8046 28 -7 12 1"], [13, "2250 8070 27 -7 15 1"], [13, "2177 8097 28 5 30 -3 29 -1 30 -1 30 -1 30 -1 20 8"], [6, "2627 7862 25 0 25 -1 25 0 24 -1 25 0 25 0 24 2 24 8 20 14 17 19 10 22 4 25 1 24 0 25 0 24 0 24 1 24 -3 23 -9 22 -15 19 -20 14 -23 9 -25 3 -26 0 -26 0 -26 1 -26 0 -26 1 -26 1 -26 -2 -24 -7 -21 -14 -15 -19 -10 -22 -4 -24 0 -25 1 -25 0 -25 1 -25 0 -25 4 -25 11 -23 16 -18 20 -14 24 -8 25 -2 25 0 24 -1 25 0 19 -1"], [7, "2639 7905 23 17"], [7, "2617 7943 25 -1 26 -6 18 -2"], [7, "2626 7955 12 15"], [7, "2672 7945 -3 23 -7 9"], [7, "2593 7991 24 0 26 -6 26 -5 19 -1"], [7, "2607 8016 25 -2 25 -7 30 -3"], [7, "2647 7989 8 20 1 26 0 26 -23 -7"], [7, "2623 8031 -9 31"], [7, "2664 8027 19 12"], [7, "2742 7918 -7 18 -22 12"], [7, "2702 7947 9 22 0 26 -3 27 -8 25 -14 25"], [7, "2717 7989 22 -7 26 -5 21 1"], [7, "2739 7986 10 13 1 26 1 27 0 26 1 23"], [8, "2902 7848 22 -21 21 -21 7 -8"], [8, "2922 7918 29 -9 31 -11"], [5, "822 8286 24 1 24 -5 24 -4 15 -1"], [5, "820 8316 11 19 4 24 5 16"], [5, "837 8319 19 -1 24 -5 23 -3 6 20 -5 23 -3 16"], [5, "847 8343 23 -5 18 -1"], [5, "861 8318 7 19 -3 23"], [5, "845 8373 23 -6 24 -6"], [5, "799 8355 11 20 -1 24 12 11 24 -7 23 -5 24 -4 30 -6"], [5, "924 8344 9 18 -3 24 -2 24 -2 10"], [5, "1047 8261 2 19 -11 22 -13 20 15 7 11 -4"], [5, "1069 8295 -3 20 -15 19 -15 19 16 4 22 -7"], [5, "1018 8402 21 -3 21 -13 19 -12"], [5, "1089 8314 24 -3 23 -8 10 1"], [5, "1086 8346 24 -3 23 -7 29 -4"], [5, "1097 8261 14 16 3 24 5 24 7 23 8 23 11 21 15 20 20 11 6 -24 2 -15"], [5, "1151 8346 -3 21 -15 20 -19 14 -26 11"], [5, "1130 8265 22 19"], [5, "1266 8401 11 16 -8 18 -5 8"], [5, "1391 8256 1 21 -20 25"], [5, "1403 8273 23 -4 13 -1"], [5, "1404 8283 13 8"], [5, "1450 8242 2 20 -16 27"], [5, "1460 8267 23 -6 18 -3"], [5, "1468 8276 15 9"], [5, "1407 8303 15 10"], [5, "1454 8290 -8 24"], [5, "1354 8333 23 0 24 -5 24 -4 24 -3 24 -3 24 -3 17 0 12 3"], [5, "1389 8345 8 22 -1 24 -3 24 -1 10"], [5, "1400 8350 22 -3 9 16 2 25 1 24 -6 14 -15 -7"], [5, "1408 8376 15 -4"], [5, "1407 8395 19 -5"], [5, "1451 8353 7 20 1 30"], [5, "1476 8335 12 19 1 24 3 24 -2 23 -25 -10"], [5, "1629 8275 23 17"], [5, "1613 8305 21 13 6 9"], [5, "1580 8357 24 1 24 -3 24 -2 24 -2 24 -2 24 -1 23 5"], [5, "1667 8260 13 15 -4 24 -4 24 -4 23 -8 23 -13 21 -19 15 -22 10 -16 3"], [5, "1688 8379 19 16 17 17 6 15"], [5, "1835 8405 11 17 -8 18 -5 7"], [5, "1948 8267 9 21 1 24 0 24 0 24 -1 25 -2 24 1 22"], [5, "1958 8270 20 2 24 -4 24 -3 24 -2 22 3 5 18 0 24 1 24 1 24 1 24 2 24 -3 24 1 9"], [5, "1982 8281 11 20 3 11"], [5, "1995 8283 21 -1 23 -1 -7 15"], [5, "1998 8307 22 -2 20 -1"], [5, "1984 8323 7 22 -1 32"], [5, "1997 8326 23 -2 22 1 1 24 1 27"], [5, "2008 8336 9 19 -4 24 -13 20 -20 7"], [5, "2029 8382 23 21"], [5, "1962 8424 17 -4 24 -2 24 -1 24 -2 22 0"], [5, "2168 8301 23 1 24 -4 24 -5 26 -2"], [5, "2158 8327 12 20 4 20"], [5, "2172 8335 23 -7 13 12 -9 13"], [5, "2176 8367 22 -7 11 1"], [5, "2146 8395 21 1 23 -9 22 -9 10 -4"], [5, "2213 8251 17 13 3 24 5 24 7 23 8 23 9 22 13 21 16 18 21 6 6 -23 2 -9"], [5, "2275 8325 2 21 -10 22 -14 20 -18 16 -21 13"], [5, "2262 8260 21 13 5 7"], [5, "2439 8266 20 13 9 11"], [5, "2377 8325 24 0 23 -5 24 -4 24 -4 24 -3 24 -2 15 5"], [5, "2455 8342 24 5 13 14 -5 24 -7 23 -15 15 -26 -14"], [5, "2447 8323 1 19 -12 21 -14 20 -16 18 -20 13 -9 5"], [5, "2601 8331 23 -4 23 -7 12 -1"], [5, "2627 8278 12 15 1 24 0 24 0 24 0 24 0 24 0 28"], [5, "2633 8333 -4 24 -11 22 -14 20 -6 9"], [5, "2642 8351 16 18"], [5, "2677 8293 22 -1 23 -6 24 -3"], [5, "2697 8327 23 -2 26 -5"], [5, "2700 8359 24 -5 23 -2"], [5, "2717 8330 6 20 -3 27"], [5, "2690 8385 23 -2 24 -5 22 1"], [5, "2665 8294 9 18 2 24 1 24 0 24 0 25 4 17 23 -6 24 -3 24 -2 20 2"], [5, "2855 8410 11 16 -8 18 -5 7"], [5, "2986 8279 0 21 -13 20 -11 10"], [5, "2993 8302 23 -4 13 -1"], [5, "2997 8312 13 13"], [5, "3048 8270 0 21 -19 24"], [5, "3050 8289 24 -3 21 -5"], [5, "3058 8309 18 14"], [5, "3058 8333 -23 1 -22 10 -24 7"], [5, "2982 8369 24 0 24 -5 23 -6 10 0"], [5, "2961 8399 24 -1 24 -5 24 -5 23 -4 24 -2 13 3"], [5, "3011 8347 8 20 -2 24 2 24 15 17 24 3 24 -2 23 -5 4 -22 0 -12"], [5, "3249 8268 9 19 -2 24 1 25"], [5, "3220 8298 -12 21 -6 9"], [5, "3283 8290 20 13 14 17"], [5, "3192 8365 24 2 24 -3 24 -3 24 -4 32 1"], [5, "3245 8340 8 20 -6 24 -12 20 -20 14 -23 7"], [5, "3256 8367 11 20 16 19 17 17 20 12 28 5"], [5, "3427 8257 3 20 -12 21 -13 20 -15 20 -9 9"], [5, "3422 8308 3 24 -1 24 -1 24 -3 24 1 11"], [5, "3490 8249 21 14"], [5, "3463 8278 23 0 24 -4 26 -3"], [5, "3470 8297 13 28"], [5, "3479 8302 22 -3 21 4 -8 11"], [5, "3488 8324 22 -6 17 1"], [5, "3450 8335 -3 22 -3 13"], [5, "3459 8348 24 -6 23 -4 24 -4 22 4 -12 16"], [5, "3465 8366 23 -1 24 -5 23 2"], [5, "3496 8365 6 20 -1 25 -12 13 -16 -9"], [5, "3647 8282 22 21"], [5, "3739 8269 -3 18 -18 13"], [5, "3651 8324 24 1 24 -4 24 -4 9 0"], [5, "3611 8362 24 2 24 -4 24 -2 24 -2 24 -2 24 -2 23 2 9 3"], [5, "3683 8257 14 15 -1 24 0 24 1 24 0 24 0 25 0 24 1 27"], [5, "3911 8280 -22 3 -20 13 -20 9"], [5, "3826 8332 23 -1 24 -6 23 -5 13 0"], [5, "3878 8298 7 17 -1 24 0 24 -1 25 -2 24 3 20"], [5, "3878 8331 -8 21 -14 20 -15 19 -10 10"], [5, "3887 8347 18 13"], [5, "3951 8270 10 16 -1 25 -1 24 0 27"], [5, "3929 8322 -6 29"], [5, "3982 8306 22 11 13 14"], [5, "3979 8339 2 20 -10 22 -14 20 -17 17 -19 14 -26 14"], [5, "4142 8250 3 18 -15 25"], [5, "4108 8290 9 21 0 24 0 25 -1 24 0 26"], [5, "4118 8297 23 -2 24 -6 21 0 5 17 2 24 1 24 1 24 1 24 -19 4"], [5, "4120 8334 22 -6 25 -2"], [5, "4121 8365 23 -5 25 -1"], [5, "4119 8405 23 -6 24 -2 16 2"], [5, "4317 8293 24 0 24 -5 9 1"], [5, "4287 8332 24 1 23 -5 24 -4 12 2"], [5, "4342 8336 -14 18 -12 21 11 6 23 -8 12 -2"], [5, "4356 8356 14 20 1 10"], [5, "4376 8331 23 0 24 -6 24 -4 3 19 -4 23 -6 24 -9 22 -19 2 -14 -10"], [5, "4410 8262 7 20 -4 23 -6 24 -7 23 -10 22 -12 21 -16 18 -7 7"], [5, "4569 8248 26 16"], [5, "4527 8295 24 -2 23 -5 24 -5 24 -3 24 -2 9 3"], [5, "4562 8293 9 20 0 32"], [5, "4600 8288 6 20 2 25 2 9"], [5, "4544 8307 -8 23 -7 14"], [5, "4623 8302 22 10 16 14"], [5, "4549 8362 24 -1 23 -7 21 5 -10 22 -14 20 -19 14 -23 9 -19 3"], [5, "4561 8373 21 10 19 15 20 14 23 8 24 0 13 0"], [5, "4752 8297 24 -2 30 -6"], [5, "4736 8333 23 -2 23 -7 26 -4"], [5, "4775 8253 10 15 -1 24 0 24 -2 25 -5 23 -12 21 -19 14 -9 4"], [5, "4786 8351 16 23"], [5, "4816 8266 9 21 0 24 -3 24 0 16"], [5, "4830 8269 22 0 22 1 3 22 0 25 1 24 -2 14"], [5, "4836 8284 9 18 -2 24 -3 24 -7 23 -13 20 -19 15 -10 4"], [5, "4850 8343 5 22 -1 24 11 20 23 3 24 -3 2 -24 -1 -11"], [5, "4981 8275 24 -1 28 -6"], [5, "4969 8294 10 21 2 8"], [5, "4982 8294 22 -1 23 -6 2 19"], [5, "4986 8319 23 -7 27 -1"], [5, "4996 8243 9 15 -1 24 -1 24 0 24 1 20"], [5, "5001 8322 -14 19 -19 15 -11 5"], [5, "5016 8328 17 12"], [5, "5066 8243 2 20 -10 22 -14 19"], [5, "5068 8284 24 -4 25 -4"], [5, "5085 8286 1 21 -14 19 -27 14"], [5, "5054 8301 18 14 18 16 21 11 29 3"], [5, "5010 8360 24 0 24 -4 21 -2"], [5, "5034 8367 7 19 -4 30"], [5, "5049 8386 24 -6 11 0"], [5, "4996 8380 11 20 5 15"], [5, "4967 8425 24 1 24 -4 24 -2 24 -3 24 -2 30 4"], [5, "5239 8418 -10 17 -19 1 -10 -16 8 -17 19 -3 12 21"], [14, "282 2080 31 -2 31 -2 31 -3 32 -1 31 -2 31 -1 31 0 31 1 30 1 29 1 29 2 29 2 28 1 29 2 28 1 28 0 28 0 29 0 29 0 29 0 30 0 29 1 31 1 30 1 30 2 30 2 30 1 30 2 30 0 29 1 29 -1 29 -1 30 -1 29 -2 29 -3 30 -2 30 -2 31 -1 31 -2 31 0 32 -1 32 1 32 0 32 0 32 0 32 0 31 0 31 -1 30 -1 30 -1 30 -1 29 -1 29 0 30 0 29 1 30 2 29 1 30 3 30 2 31 3 30 2 31 1 30 2 30 0 30 0 29 0 29 -1 28 -1 29 -1 28 0 28 -1 28 0 28 0 29 1 29 0 29 1 30 0 30 -1 31 -1 31 -1 31 -2 31 -3 31 -2 31 -2 31 -2 31 -1 30 -1 30 0 30 0 30 1 30 2 30 1 30 2 31 1 31 1 31 0 31 1 32 0 31 -1 32 0 31 0 32 1 31 1 30 1 30 2 29 2 29 2 29 1 28 2 29 1 28 0 28 0 29 -1 29 -2 29 -2 30 -2 30 -2 30 -2 30 -1 30 -1 30 -1 30 0 29 0 30 0 29 1 29 -1 29 0 29 -1 29 -1 29 -1 29 -1 30 -2 30 -1 31 0 31 0 32 1 32 2 32 2 32 2 32 2 31 3 32 2 31 1 30 1 30 1 30 0 30 -1 29 0 30 -1 30 0 29 -1 30 1 31 0 30 1 31 0 30 1 31 0 30 0 31 0 30 -2 29 -1 29 -2 29 -3 28 -2 28 -3 28 -1 28 -2 28 0 29 -1 28 1 29 1 30 1 30 1 30 1 31 1 31 1 31 0 30 0 31 0 31 0 30 0 31 0 30 0 29 2 30 1 30 2 30 2 30 2 30 7 31 6 28 14 28 14 24 19 23 20 17 24 15 25 10 27 6 28 2 28 1 29 0 30 -1 29 -1 30 -1 30 -2 30 -1 30 -2 30 -1 29 -1 29 -1 28 0 29 0 28 0 29 0 29 0 30 0 30 0 31 -1 31 -1 32 -1 32 -1 33 -1 32 -2 32 -1 31 -1 31 -1 30 -1 30 0 30 1 29 1 30 1 30 1 30 2 31 2 31 2 31 2 30 1 31 1 31 1 30 0 29 0 29 0 28 0 28 0 27 0 28 0 27 0 29 0 28 1 30 1 30 1 30 0 31 1 31 1 31 0 31 0 30 -1 30 -1 30 -1 30 -2 29 -2 30 -2 30 -2 30 -2 31 -1 32 -2 31 0 33 -1 32 0 32 1 32 0 32 1 30 0 31 1 29 0 29 1 29 0 28 -1 29 0 28 0 29 -1 29 0 30 0 30 0 30 1 30 1 30 1 30 2 29 2 29 2 28 2 29 2 28 1 28 1 29 1 29 0 29 0 30 -1 31 -1 32 -1 32 -1 32 -1 32 -1 32 -1 31 -1 32 0 30 0 30 0 30 0 30 0 30 0 30 0 30 -1 31 0 31 -2 31 -1 31 -1 31 -2 31 -2 31 -1 30 -2 29 -1 28 0 29 0 27 1 28 1 28 1 27 1 29 2 29 2 29 1 30 2 30 1 31 1 31 0 30 0 31 0 30 0 29 0 30 0 29 0 30 0 29 1 30 1 31 1 31 1 31 1 32 2 33 0 32 1 32 0 32 0 32 -1 31 -1 30 -2 30 -1 29 -2 29 -2 28 -2 29 -2 29 -1 29 -1 30 -1 30 0 30 0 30 0 30 1 30 0 29 0 29 1 29 0 28 -1 28 0 28 -1 28 0 29 -1 29 0 29 -1 30 0 31 1 32 1 32 1 32 1 31 2 32 2 31 2 31 2 31 2 30 2 30 0 29 1 30 0 31 0 30 -1 31 -1 32 -1 31 0 32 -1 31 -1 31 0 31 -1 29 0 30 1 28 0 28 0 28 0 28 -5 27 -5 28 -14 25 -15 26 -21 21 -23 22 -27 15 -29 14 -31 8 -31 5 -31 2 -31 -1 -30 0 -30 -1 -29 -1 -29 -1 -29 0 -29 0 -28 0 -29 2 -29 1 -29 2 -29 3 -29 2 -30 3 -30 1 -30 2 -30 1 -30 0 -30 -1 -30 0 -29 -1 -29 -1 -29 -1 -28 -1 -29 0 -28 0 -29 0 -29 0 -30 1 -29 0 -31 -1 -31 0 -31 -2 -32 -1 -31 -2 -32 -2 -32 -3 -32 -2 -31 -1 -31 -1 -31 -1 -30 1 -30 0 -30 2 -30 1 -30 2 -30 2 -30 1 -30 1 -30 0 -31 1 -31 0 -31 0 -31 -1 -31 1 -30 0 -30 1 -30 2 -30 1 -29 2 -28 2 -29 1 -28 1 -27 1 -28 0 -29 -1 -28 -2 -29 -1 -29 -3 -30 -2 -30 -2 -30 -1 -30 -2 -31 -1 -31 0 -30 0 -31 0 -30 1 -30 0 -30 0 -29 -1 -30 -1 -29 -1 -30 -1 -30 -1 -30 -1 -31 0 -31 0 -31 0 -32 2 -32 1 -32 3 -32 2 -32 2 -31 3 -31 1 -31 2 -30 0 -30 1 -30 -1 -29 0 -29 -1 -28 -1 -29 0 -29 -1 -29 0 -30 1 -29 0 -30 1 -30 0 -30 0 -31 0 -30 -1 -29 -1 -30 -2 -29 -2 -29 -3 -29 -2 -28 -2 -28 -2 -29 -1 -28 0 -29 0 -29 1 -29 1 -30 2 -31 1 -31 1 -31 1 -32 1 -31 0 -32 0 -31 0 -32 0 -31 0 -31 0 -30 1 -30 1 -30 2 -30 2 -30 2 -30 2 -30 1 -31 1 -30 1 -31 0 -31 -1 -31 -1 -32 -2 -31 -2 -31 -2 -30 -2 -30 -1 -30 -1 -30 -1 -28 0 -29 0 -28 0 -28 0 -28 0 -28 0 -28 -1 -29 -1 -29 -2 -30 -1 -29 -2 -30 -1 -31 0 -30 0 -30 1 -31 1 -30 2 -30 2 -30 2 -29 3 -30 2 -29 1 -29 1 -30 1 -29 0 -30 0 -31 -1 -31 0 -31 -1 -32 0 -31 0 -32 1 -32 -2 -32 -4 -30 -9 -28 -13 -25 -17 -22 -21 -19 -24 -13 -29 -11 -29 -4 -32 -2 -32 0 -33 1 -32 1 -31 0 -31 0 -31 0 -29 0 -30 0 -29 0 -28 0 -29 0 -30 0 -29 1 -30 1 -30 1 -30 2 -30 2 -31 2 -29 2 -30 1 -29 1 -28 1 -28 1 -28 0 -28 -1 -28 -1 -28 -1 -29 -1 -30 -2 -30 -1 -31 -1 -31 -1 -31 -1 -32 -1 -32 0 -31 0 -31 0 -31 0 -31 0 -30 0 -29 0 -30 -1 -31 -1 -30 -1 -31 -2 -31 -1 -31 -2 -32 -1 -32 -1 -31 -1 -31 0 -31 1 -30 0 -29 2 -29 1 -28 2 -28 2 -28 2 -28 1 -28 2 -28 1 -30 0 -29 1 -30 0 -30 0 -31 0 -30 -1 -30 0 -30 0 -29 1 -29 0 -29 1 -29 1 -29 1 -29 1 -30 0 -31 1 -31 0 -32 0 -32 0 -32 -1 -33 -2 -32 -2 -32 -1 -31 -3 -31 -2 -30 -1 -30 -2 -30 -1 -29 -1 -29 0 -29 -1 -30 1 -30 0 -30 1 -30 1 -31 0 -30 0 -30 1 -30 0 -29 -1 -29 0 -28 -1 -28 0 -28 0 -27 0 -28 0 -29 0 -29 1 -29 2 -30 2 -31 1 -31 3 -32 1 -31 2 -32 2 -31 1 -30 1 -31 0 -30 0 -30 -1 -30 -1 -30 -1 -30 -1 -31 -1 -31 -1 -31 -1 -32 0 -32 -1 -32 0 -32 0 -31 0 -30 1 -30 0 -30 -1 -28 0 -29 -1 -27 -1 -28 -2 -29 -1 -28 -2 -29 -2 -29 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 1 -30 0 -29 2 -29 1 -29 2 -29 1 -28 2 -29 1 -30 1 -29 1 -31 1 -31 0 -32 0 -32 0 -32 0 -33 0 -32 0 -32 0 -31 1 -31 1 -30 1 -30 1 -29 1 -30 2 -29 0 -30 1 -30 0 -30 0 -31 -1 -30 -1 -31 -1 -31 -2 -30 -2 -29 -2 -30 -2 -28 -2 -28 -1 -28 -1 -27 0 -28 -1 -28 0 -28 1 -29 0 -30 0 -30 1 -31 0 -31 0 -31 -1 -31 0 -31 -1 -31 0 -30 -1 -30 -1 -30 0 -30 0 -30 0 -30 1 -30 1 -31 2 -32 2 -31 5 -32 7 -32 11 -30 16 -29 18 -25 23 -22 24 -18 26 -13 28 -10 29 -3 29 -2 29 1 29 0 29 -1 4 0"], [9, "470 9341 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "389 9414 -21 -23 -20 -25 -17 -26 -14 -29 3 -29 28 0 23 21 8 -15 2 -30 2 -30 7 -29 29 -2 9 29 -1 31 -1 29 2 -30 2 -30 3 -31 26 -11 15 24 -2 30 -2 31 0 13 1 -30 17 -22 25 13 0 31 -1 32 -2 31 -5 30 -10 29 -18 24 -27 13 -29 -5 -27 -11"], [11, "720 9457 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "869 9189 39 4 39 -5 39 -5 28 -1"], [3, "865 9240 18 31 6 40 8 31"], [3, "886 9245 32 1 39 -6 39 -2 13 30 -9 38 -6 31"], [3, "908 9288 40 -5 30 0"], [3, "934 9250 11 32 -5 39"], [3, "899 9335 38 -7 41 -7"], [3, "828 9306 17 33 -2 40 17 23 39 -9 39 -6 40 -5 39 -1 18 -6"], [3, "1037 9292 14 30 -3 39 -5 39 -2 21"], [3, "1187 9212 37 0 39 -7 39 -7 39 -5 40 -4 50 5"], [3, "1281 9134 5 35 -14 38 -16 36 -20 34 -25 31 -30 26 -13 8"], [3, "1254 9276 1 39 -2 53"], [3, "1266 9274 29 1 39 -6 39 -6 18 26 0 39 -18 19 -23 -14"], [3, "1305 9226 15 19 2 39 1 39 0 39 1 40 0 40"], [3, "1641 9230 37 -3 38 -11 34 -5"], [3, "1621 9154 11 27 -6 40 -6 39 -4 40 26 -2 38 -10 39 -8 38 0 8 30 -7 39 -8 39 -19 33 -41 -23"], [3, "1549 9360 39 -1 38 -9 39 -8 39 -6 25 6"], [3, "2034 9212 -2 33 -21 24"], [3, "2040 9240 39 -4 51 -9"], [3, "2074 9171 14 31 -3 39 -9 40"], [3, "2008 9292 39 -1 39 -6 40 -5 40 5"], [3, "2050 9299 -1 34 -26 30 -19 13"], [3, "2085 9296 7 33 -2 39 30 21 38 -5 8 -34 0 -19"], [3, "1952 9177 35 34"], [3, "1911 9282 38 -9 22 14 -13 36 8 49"], [3, "1909 9386 37 -3 38 3 36 15 37 15 37 13 39 6 49 -8"], [3, "2291 9255 39 -5 38 -10 15 -1"], [3, "2346 9174 15 29 -3 40 -2 39 0 40 0 39 -1 39 -27 4 -23 -10"], [3, "2272 9353 34 -13 31 -25 39 -28"], [3, "2407 9195 39 -1 38 -8 -2 30 -22 33 -28 27 -33 21 -22 6"], [3, "2411 9215 32 20 30 26 33 21 39 6 28 0"], [3, "2412 9330 39 -2 50 -10"], [3, "2389 9375 39 -2 39 -7 38 -6 36 4"], [3, "2447 9296 13 24 0 39 -1 40 0 49"], [12, "413 9944 -17 -19 -17 -21 -15 -22 -11 -25 2 -26 25 1 19 18 7 -13 2 -28 1 -27 5 -26 24 -2 7 25 -2 27 -2 26 1 -27 2 -27 2 -27 23 -9 13 20 -1 27 -1 27 -1 10 2 -27 16 -21 22 11 0 27 -1 26 -2 27 -4 26 -10 25 -16 21 -24 12 -26 -4 -23 -9"], [13, "825 9752 30 0 29 -7 29 -6 25 -3"], [13, "794 9829 29 -2 29 -6 29 -6 30 -5 29 -5 32 3"], [13, "870 9757 9 24 -5 29 -7 29 -10 27 -16 26 -20 21 -28 16"], [13, "882 9828 10 24 -2 30 4 29 27 11 29 0 29 -7 9 -24 0 -20"], [13, "1091 9733 27 -5 5 17 -8 27 15 25 -17 11 -10 -3"], [13, "1077 9731 12 25 1 30 0 29 0 30 -3 30 -3 37"], [13, "1173 9736 26 -10 29 -2 -1 28 -6 29 -3 20"], [13, "1172 9766 34 -10"], [13, "1174 9801 34 -6"], [13, "1155 9725 12 25 1 30 1 30 -1 29 -2 30 -2 29 24 -12 15 -13"], [13, "1241 9800 -7 21 -18 14"], [13, "1172 9804 19 23 21 21 22 19 26 13 30 2"], [13, "1393 9745 28 3 30 -4 29 -4 25 0"], [13, "1389 9778 13 23 3 30 5 25"], [13, "1406 9783 23 2 29 -5 30 -3 13 20 -8 29 -8 28"], [13, "1418 9820 29 -4 25 0"], [13, "1438 9786 8 25 -5 31"], [13, "1413 9854 29 -6 32 -5"], [13, "1355 9829 12 25 -2 30 10 20 29 -6 30 -5 29 -3 30 -2 20 -4"], [13, "1524 9824 10 22 -4 29 -5 30 -3 18"], [13, "1630 9782 28 -1 29 -6 29 -7 30 -5 29 -4 30 3"], [13, "1701 9722 3 27 -9 28 -13 27 -14 26 -19 24 -26 23"], [13, "1680 9825 1 30 -1 37"], [13, "1685 9823 22 0 29 -7 29 -6 11 23 0 30 -18 5 -12 -6"], [13, "1710 9790 12 14 1 29 2 30 1 30 1 30 0 23"], [6, "2073 9680 25 1 24 1 25 0 25 1 25 0 25 0 25 1 24 7 20 13 16 17 11 22 3 23 0 24 -1 24 0 24 -1 24 -1 25 -4 25 -9 23 -15 20 -20 15 -24 10 -25 3 -25 0 -25 0 -24 0 -25 0 -24 -1 -24 0 -24 -3 -22 -9 -19 -15 -15 -19 -9 -23 -2 -24 0 -25 0 -24 1 -24 0 -24 0 -23 3 -24 10 -21 15 -19 20 -13 23 -8 25 -3 26 -1 25 -2 25 -1 19 -1"], [7, "2090 9720 23 18"], [7, "2065 9759 26 0 26 -5 20 -2"], [7, "2076 9772 12 16"], [7, "2120 9763 -4 23 -7 9"], [7, "2041 9805 25 0 26 -5 26 -5 21 0"], [7, "2056 9834 25 -2 26 -6 31 -2"], [7, "2093 9807 8 20 0 26 -1 27 -24 -7"], [7, "2070 9852 -10 31"], [7, "2110 9846 19 13"], [7, "2194 9738 -8 19 -23 11"], [7, "2150 9764 10 22 -1 27 -5 26 -8 25 -16 27"], [7, "2162 9805 23 -5 26 -5 21 2"], [7, "2185 9809 11 14 0 26 0 26 -1 27 0 25"], [8, "2352 9666 21 -21 21 -21 8 -8"], [8, "2372 9736 28 -9 32 -11"], [5, "804 10130 24 -1 24 -4 -3 23 -9 23 -12 21 -17 16 -27 9"], [5, "805 10155 17 17 17 17 15 19 3 8"], [5, "873 10119 24 -1 23 -6 8 13 -6 24 -10 22 -13 21 -18 16 -20 11"], [5, "865 10144 15 15 14 20 14 19 16 18 22 9 19 4"], [5, "1014 10140 24 -2 23 -5 15 -1"], [5, "1051 10077 9 17 -1 24 -1 24 0 24 0 25 0 24 -3 20 -26 -11"], [5, "1001 10193 21 -6 20 -14 20 -13 12 -7"], [5, "1143 10096 -10 17 -22 9 -8 5"], [5, "1089 10088 7 21 1 24 16 15 24 1 24 -5 2 -25"], [5, "1096 10170 7 22 -2 24 -2 22"], [5, "1105 10180 22 -7 23 1 2 22 0 24 -6 18 -9 -3"], [5, "1104 10204 30 -4"], [5, "1100 10237 23 -4 15 2"], [5, "1252 10115 24 -1 24 -5 23 -7 25 -3"], [5, "1249 10146 11 20 5 18"], [5, "1261 10146 22 -9 12 12 -8 13"], [5, "1265 10175 22 -8 10 1"], [5, "1237 10209 21 0 22 -10 22 -10 9 -4"], [5, "1294 10062 17 13 4 24 6 24 7 23 9 23 10 21 15 20 18 15 16 -9 5 -22"], [5, "1358 10128 1 22 -9 23 -14 20 -17 17 -19 13"], [5, "1344 10066 25 18"], [5, "1473 10082 24 21"], [5, "1456 10119 19 17"], [5, "1460 10233 -1 -22 10 -22 13 -30"], [5, "1538 10064 21 14"], [5, "1507 10102 23 -2 23 -6 24 -6 14 1"], [5, "1564 10103 27 16"], [5, "1518 10105 -6 19 -16 14"], [5, "1537 10117 -3 20 -5 16 23 -7 14 -3"], [5, "1564 10131 14 16"], [5, "1531 10160 -3 20 -16 18 -19 16 -15 8"], [5, "1527 10192 2 23 9 14 23 -18"], [5, "1596 10167 -20 6 -11 8"], [5, "1544 10173 19 12 18 16 20 13 28 0"], [5, "1685 10109 24 -2 23 -6 11 -1"], [5, "1713 10070 4 20 -7 24 -8 22 -8 23 23 -3 25 -4"], [5, "1719 10134 7 21 1 24 0 24 0 24 3 12"], [5, "1680 10196 23 -3 22 -9 22 -11"], [5, "1773 10083 6 20 -8 23 -11 21 -12 16"], [5, "1785 10105 14 19 18 17 21 9 13 3"], [5, "1806 10164 -20 6 -15 15"], [5, "1759 10157 6 22 1 24 11 19 24 2 22 -7 1 -31"], [5, "1978 10090 -23 3 -21 12 -16 7"], [5, "1896 10149 24 -2 23 -7 31 -5"], [5, "1938 10106 8 15 2 24 1 24 1 25 0 24 5 25"], [5, "1939 10149 -5 24 -13 20 -16 18 -8 7"], [5, "1951 10159 21 19"], [5, "2011 10067 -1 19 -15 19 -21 19"], [5, "2013 10094 24 -4 -1 20 -14 19 -18 17 -17 9"], [5, "1993 10116 16 9"], [5, "2041 10142 -16 16 -16 18 -19 14"], [5, "2031 10164 23 -5 10 13 -12 22 -13 20 -16 17 -19 15 -22 11 -12 2"], [5, "2013 10185 18 15"], [5, "2170 10116 24 -1 29 -3"], [5, "2140 10159 24 0 23 -5 29 -1"], [5, "2190 10160 -14 18 -12 21 17 0 27 -7"], [5, "2206 10177 14 27"], [5, "2221 10152 23 0 24 -6 22 -2 -2 23 -4 24 -7 23 -14 18 -21 -14"], [5, "2258 10090 7 21 -5 23 -6 24 -8 23 -11 21 -13 20 -15 16"], [5, "2390 10077 2 21 -11 21 -12 21 18 5 8 -3"], [5, "2411 10114 -3 21 -14 20 -14 18 18 2 16 -7"], [5, "2363 10216 22 -4 20 -12 15 -10"], [5, "2459 10067 25 17"], [5, "2438 10100 -4 23 -2 10"], [5, "2443 10106 21 -1 24 -5 24 -1 -9 23"], [5, "2442 10133 -2 21 -14 20 -7 6"], [5, "2438 10167 5 24 -1 24 0 28"], [5, "2465 10150 24 -2 23 -7 10 1"], [5, "2483 10153 -15 18"], [5, "2459 10175 6 22 0 25 1 14"], [5, "2467 10177 23 -3 23 -2 2 24 0 24 -2 23"], [5, "2473 10205 30 -5"], [5, "2470 10231 23 -6 13 0"], [5, "2619 10084 22 10 7 9"], [5, "2590 10139 23 -2 23 -6 31 -4"], [5, "2634 10165 22 5 -3 22 -7 23 -15 16 -19 -12"], [5, "2628 10140 -1 19 -11 21 -15 20 -23 22"], [5, "2687 10077 6 19 -6 23 -12 21 -7 11"], [5, "2685 10139 24 -5 23 -8 14 0"], [5, "2701 10140 9 19 -5 23 -12 22 -19 15 -15 6"], [5, "2670 10163 18 16 15 18 17 18 21 10 24 4"], [5, "2838 10224 10 17 -8 17 -5 8"], [5, "2960 10136 24 0 24 -4 23 -6 24 -5 9 0"], [5, "3004 10074 10 20 -4 24 -8 23 -10 22 -12 21 -14 20 -17 17 -18 15 -12 8"], [5, "2993 10182 24 0 24 -6 22 -2"], [5, "3015 10187 6 21 -6 20"], [5, "2966 10237 23 0 24 -4 24 -3 25 -2 30 3"], [5, "3146 10096 22 3 24 -3 25 -3 24 -2 24 -1 24 -2 29 8"], [5, "3224 10099 7 20 0 24 0 24 0 24 0 24 0 28"], [5, "3241 10133 19 12 22 20"], [5, "3434 10074 -2 21 -16 18 -20 13"], [5, "3436 10101 24 -5 14 6 -13 21 -7 8"], [5, "3405 10137 11 19 0 24 -2 24 -10 22 -17 15"], [5, "3421 10140 22 -2 21 -6 24 -5 14 10 2 24 2 24 2 24 -1 24 -27 -5"], [5, "3429 10169 24 -1 26 -6"], [5, "3430 10200 23 -1 24 -6 11 -1"], [5, "3447 10144 9 14 1 24 2 25 1 28"], [5, "3624 10089 3 20 -11 22 -11 22 27 0"], [5, "3644 10122 -2 20 -13 20 -12 19 18 0 15 -7"], [5, "3601 10228 22 -4 20 -13 13 -9"], [5, "3693 10079 24 16"], [5, "3672 10113 -3 22 -1 10"], [5, "3681 10116 21 -1 24 -6 23 -1 -8 23"], [5, "3679 10142 -1 21 -19 26"], [5, "3674 10181 6 23 0 24 1 28"], [5, "3699 10160 23 -3 23 -7 9 1"], [5, "3721 10166 -14 18"], [5, "3697 10183 7 22 1 24 1 14"], [5, "3707 10189 23 -4 22 -2 3 24 1 24 -1 21"], [5, "3710 10209 30 -6"], [5, "3712 10240 22 -7 13 -1"], [5, "3867 10082 21 12 9 10"], [5, "3830 10144 23 -1 24 -4 24 -4 9 2"], [5, "3872 10165 22 7 -2 21 -9 22 -14 18 -21 -14"], [5, "3868 10147 -1 19 -13 20 -15 19 -18 17 -8 5"], [5, "3934 10079 5 20 -7 23 -13 20 -9 12"], [5, "3930 10145 23 -4 24 -6 15 1"], [5, "3947 10147 8 19 -6 23 -12 21 -19 15 -19 6"], [5, "3912 10171 18 16 13 20 16 18 20 13 28 7"], [5, "4058 10108 9 20 0 25 -1 24 -5 24 -8 22 -12 21"], [5, "4074 10111 22 -7 5 22 1 24 1 24 1 24 1 24 -12 15 -17 -8"], [5, "4079 10152 17 -4"], [5, "4074 10184 21 -3"], [5, "4149 10085 24 18"], [5, "4125 10129 23 0 24 -5 24 -4 10 1"], [5, "4150 10159 -15 18 -16 18"], [5, "4180 10146 21 11 10 11"], [5, "4168 10170 7 20 -8 23 -18 16 -28 10"], [5, "4136 10187 18 14 16 18 17 16 21 12 26 2"], [5, "4323 10092 24 0 23 -6 15 0"], [5, "4314 10111 11 20"], [5, "4326 10116 23 -6 24 -4 7 12"], [5, "4327 10130 24 -5 24 -3 10 0"], [5, "4346 10077 7 19 -2 25 -3 10"], [5, "4293 10137 -7 27"], [5, "4301 10144 20 -1 24 -4 24 -3 24 -3 24 -2 -1 17 -9 7"], [5, "4310 10154 8 22"], [5, "4319 10155 23 -5 -5 12"], [5, "4322 10167 24 -2"], [5, "4357 10147 7 20"], [5, "4363 10150 23 -4 -3 10"], [5, "4365 10164 26 -2"], [5, "4312 10183 24 1 24 -3 29 -4"], [5, "4315 10197 24 0 24 -4 21 -1"], [5, "4331 10176 7 22 -2 12"], [5, "4359 10167 3 22 -4 14"], [5, "4295 10215 24 -1 24 -3 24 -2 24 -2 11 3"], [5, "4333 10220 -19 13 -20 13 -23 8"], [5, "4333 10229 -1 24 19 -4 11 -7"], [5, "4389 10220 -11 11"], [5, "4353 10216 18 16 20 15 22 8 22 2"], [5, "4500 10164 24 3 24 -4 24 -4 24 -3 24 -2 24 -2 20 6"], [5, "4798 10081 10 17 -2 24 -5 23"], [5, "4812 10119 23 -6 18 1"], [5, "4765 10147 9 20 4 27"], [5, "4776 10151 22 2 24 -4 20 6 -12 24"], [5, "4781 10194 20 -5 24 -3 18 4"], [5, "4751 10206 -10 22 -10 17"], [5, "4771 10210 11 26"], [5, "4807 10208 13 27"], [5, "4844 10205 17 17 14 25"], [5, "4979 10107 19 -10 22 0 0 20 -3 24 -2 10"], [5, "4980 10133 24 -6"], [5, "4977 10155 22 -8 7 -3"], [5, "4965 10095 9 21 2 24 0 24 -1 24 10 12 20 -13 11 -6"], [5, "5004 10164 17 17 7 12"], [5, "5063 10120 21 -2 21 -4 1 24 -2 24 -13 17 -15 -6"], [5, "5048 10116 10 9 1 24 1 24 0 24 1 24 0 24 1 14"], [5, "5230 10150 23 -2 24 -6 23 -5 12 1"], [5, "5256 10090 12 16 -1 25 -2 24 -4 23 -12 21 -23 17"], [5, "5272 10158 15 18 15 19 9 21"], [5, "5185 10095 21 13 4 8"], [5, "5163 10166 22 -7 14 10 -6 23 8 29"], [5, "5168 10233 22 -3 23 -3 24 7 22 7 24 7 24 4 23 -3 16 -5"], [5, "5446 10241 -10 16 -19 1 -11 -16 8 -17 19 -3 13 21"], [12, "400 10577 -27 -1 -27 -1 -22 5 -2 28 -2 27 -1 16"], [12, "473 10583 26 1 27 0 21 7 -1 26 -2 27 0 15"], [12, "316 10724 -1 26 -1 27 5 21 26 1 27 1 15 1"], [12, "540 10735 -1 27 -1 27 -6 21 -27 -1 -26 -1 -16 -1"], [13, "952 10566 -28 3 -27 12 -27 10"], [13, "849 10631 29 -2 29 -6 30 -5 29 -4 21 4"], [13, "902 10584 11 19 -1 30 -6 21"], [13, "872 10664 13 25 6 30"], [13, "879 10661 28 2 29 -6 16 15 -12 20"], [13, "897 10701 26 0 34 0"], [13, "806 10564 24 16 7 11"], [13, "778 10641 28 -7 22 5 -9 29 11 27 0 16"], [13, "781 10723 27 -5 29 -3 28 9 28 11 28 10 29 7 29 -3 15 -5"], [13, "1169 10540 3 25 -16 24 -19 23 -22 20 -23 18 -31 18"], [13, "1185 10568 14 20 20 21 21 21 25 14 29 5 13 2"], [13, "1132 10641 29 0 30 -5 18 0"], [13, "1110 10681 12 23 6 29 3 20"], [13, "1130 10679 27 1 30 -4 28 2 1 26 -14 16"], [13, "1135 10734 25 1 29 -3 28 3"], [13, "1376 10595 10 26 -1 30 -2 29 -5 29 -2 26"], [13, "1390 10599 21 3 29 -4 29 -5 30 -4 15 8 1 30 1 29 1 30 0 30 -5 28 -33 -12"], [13, "1439 10536 14 21 -2 30 -5 29 -9 28 -16 24 -23 15"], [13, "1449 10633 19 18 23 27"], [13, "1697 10541 28 21"], [13, "1647 10580 -7 27 -6 22"], [13, "1655 10591 27 0 29 -5 30 -4 29 -2 7 19 -12 12"], [13, "1682 10610 -8 23 -25 20"], [13, "1734 10618 27 12 12 15"], [13, "1702 10635 -2 24 -19 22 -22 20 -25 16 -28 13"], [13, "1719 10654 18 19 25 17 25 15 28 4 20 2"], [13, "1659 10712 13 24 7 34"], [13, "1678 10710 27 0 30 -4 20 12 -14 24"], [13, "1686 10754 27 1 29 -4 15 4"], [5, "784 11010 23 4 24 -3 24 -2 24 -2 24 -2 24 0 24 7"], [5, "1048 10917 5 20 -10 21 -12 22 -14 20 -12 14"], [5, "1045 10964 31 -9"], [5, "1030 10990 23 -5 15 -3"], [5, "1023 11025 23 -6 22 -6"], [5, "1039 10993 9 20 0 24 6 14 16 -14"], [5, "1108 10957 24 -4 23 -7 5 19 -8 19"], [5, "1106 10978 23 -5 23 -7 24 -4 14 1"], [5, "1113 11000 23 -5 27 -4"], [5, "1111 11018 23 -6 25 -5"], [5, "1110 11034 22 -5 23 -6 22 0"], [5, "1123 10915 11 16 0 24 1 24 1 24 0 25 1 29"], [5, "1072 10977 22 -6 -4 23 7 15 -2 23 -9 22 -15 20"], [5, "1078 11039 22 6 21 12 22 11 23 5 32 -5"], [5, "1244 10977 23 -2 23 -8 14 0"], [5, "1265 10913 10 16 1 24 1 24 1 24 3 24 2 24 -10 13 -17 -10"], [5, "1227 11031 21 -5 19 -15 20 -13 10 -7"], [5, "1331 10922 22 11 5 8"], [5, "1315 10972 24 -1 24 -5 19 -2"], [5, "1322 11000 13 21"], [5, "1363 10986 6 18 -7 23 -6 13"], [5, "1303 11050 24 0 24 -4 24 -3 25 -2 15 5"], [5, "1536 10954 23 -4 29 -7"], [5, "1520 10991 23 -1 24 -7 23 -7 19 -1"], [5, "1541 11000 -2 22 -15 19 -9 6"], [5, "1561 10989 6 20 0 24 17 15 24 -3 7 -19 0 -14"], [5, "1485 10929 24 18"], [5, "1457 10991 23 -5 19 3 -8 22 9 23 -1 13"], [5, "1459 11061 22 -2 24 -2 23 7 23 9 23 7 24 3 23 -5 9 -2"], [5, "1715 11061 11 17 -8 18 -5 8"], [5, "1920 10929 -23 0 -22 9 -31 7"], [5, "1850 10968 24 -1 23 -6 30 -5"], [5, "1809 11005 23 -1 23 -5 24 -5 24 -4 24 -3 24 -2 14 3"], [5, "1878 10943 4 16 -7 23 -8 23 -11 22 -13 20 -16 18 -18 14"], [5, "1869 11012 4 24 0 24 0 29"], [5, "1874 11013 22 -2 23 -5 6 19 2 24 2 24 -15 4"], [5, "1880 11043 31 -6"], [5, "1880 11062 23 -7 10 1"], [5, "1878 11081 22 -7 19 -1"], [5, "2043 10931 24 0 24 -5 19 -2"], [5, "2067 10937 -1 18 -14 19 14 4 23 -7 11 -1"], [5, "2096 10955 15 25"], [5, "2043 11018 24 -2 23 -6 14 -1"], [5, "2068 10985 7 20 -1 24 -4 12"], [5, "2028 11055 22 1 22 -8 23 -8 17 -7"], [5, "2129 10950 6 19 0 24 -1 26"], [5, "2164 10915 12 15 -1 24 -1 24 -1 24 0 25 1 24 -8 19 -25 -13"], [5, "2282 10930 23 0 28 -5"], [5, "2272 10948 10 30"], [5, "2279 10949 22 0 24 -5 0 18"], [5, "2287 10979 22 -5 27 -1"], [5, "2303 10904 9 15 -3 25 -2 24 -2 24 0 16"], [5, "2303 10978 -16 19 -20 14 -10 4"], [5, "2317 10983 16 13"], [5, "2369 10906 1 20 -12 21 -13 17"], [5, "2371 10941 23 -2 24 -4"], [5, "2387 10948 -1 21 -15 19 -27 11"], [5, "2352 10960 18 14 17 17 21 12 27 4"], [5, "2307 11017 23 1 24 -3 21 -1"], [5, "2332 11019 6 19 -6 29"], [5, "2344 11047 23 -5 11 0"], [5, "2297 11036 10 21 4 15"], [5, "2260 11077 24 2 24 -3 24 -1 24 -1 24 -1 26 5"], [5, "2501 10935 24 -3 16 6 -13 24"], [5, "2508 10977 21 -9 10 1"], [5, "2493 10967 5 21 1 20 24 -6 11 14 -4 24 -6 23 -17 11 -17 -11"], [5, "2614 10930 -3 20 -18 17 -7 4"], [5, "2547 10994 24 -2 23 -6 24 -4 26 1"], [5, "2561 10917 10 15 0 24 1 24 -1 24 -1 24 -2 24 9 13 23 -20"], [5, "2580 10996 16 17 16 18 19 15 28 4"], [5, "2768 10912 3 19 -14 19 -17 18"], [5, "2713 10973 12 19 3 24 3 24 5 25"], [5, "2723 10971 23 2 24 -4 24 -3 24 -5 18 8 -3 24 -3 23 -4 24 -7 30"], [5, "2738 11010 20 0 24 -4 25 0"], [5, "2741 11051 20 1 24 -2 27 -1"], [5, "2921 10977 24 -2 24 -7 22 -3"], [5, "2950 10907 11 14 0 24 0 24 0 24 0 24 0 24 -2 24 1 17"], [5, "2960 10979 -6 22 -11 21 -14 20 -10 13"], [5, "2970 10993 18 14"], [5, "3065 10924 -22 6 -26 17"], [5, "2999 10944 9 20 -1 24 -3 24 -7 23 -11 22 -7 10"], [5, "3012 10987 24 -6 22 -1 -5 24 -8 23 -14 19 -21 12 -11 3"], [5, "3016 10998 17 18 15 19 17 16 22 9 16 3"], [5, "3202 11073 -10 17 -19 1 -11 -16 8 -18 19 -2 13 21"], [12, "397 11440 -20 18 -20 19 -20 18 -15 21 20 18 20 19 19 18 9 8"], [12, "322 11513 27 1 27 1 26 1 27 1 26 1 26 5 23 15 14 22 3 27 -11 25 -23 16 -24 6"], [13, "794 11456 29 -3 35 -7"], [13, "824 11389 10 24 -1 29 1 30 0 30 0 30 0 29 -14 12 -17 -11"], [13, "780 11532 24 -11 23 -20 24 -19"], [13, "885 11392 24 20"], [13, "865 11434 29 -2 34 -6"], [13, "897 11443 -18 20 15 7 18 -3"], [13, "907 11453 13 20"], [13, "866 11493 7 27 -3 30 -5 31"], [13, "877 11495 27 -3 6 25 2 30 0 30 -22 3"], [13, "874 11526 21 -3"], [13, "873 11545 22 -3"], [13, "953 11402 7 25 -11 27 -20 34"], [13, "939 11472 29 -7 24 -4"], [13, "953 11481 8 25 -6 29 -15 26 -20 15"], [13, "924 11504 19 22 17 25 20 22 26 11 12 3"], [13, "1121 11371 6 23 -14 27 -15 25 -18 24 -24 27"], [13, "1114 11431 29 -9 14 -2"], [13, "1100 11467 29 -5 27 -6"], [13, "1084 11504 29 -3 28 -10 20 -3"], [13, "1111 11471 11 23 0 29 -2 30 24 -9 17 -13"], [13, "1204 11369 13 22 0 30 -4 30"], [13, "1169 11416 18 18"], [13, "1257 11387 -2 22 -21 20"], [13, "1179 11456 10 26 0 29 -2 30 -5 29 0 13"], [13, "1196 11457 28 -4 27 -1 4 28 2 30 2 29 1 30 -22 1 -10 -5"], [13, "1193 11498 28 -7 13 -1"], [13, "1195 11522 27 -4 18 -1"], [13, "1430 11455 28 -1 29 -7 22 -3"], [13, "1418 11398 7 21 -5 29 -6 29 -3 30 23 -5 29 -7 29 -5 29 2 -2 29 -7 29 -7 28 -21 13 -21 -15"], [13, "1362 11540 29 1 29 -6 29 -5 29 -3 16 6"], [13, "1753 11405 -28 1 -27 13 -35 9"], [13, "1619 11462 29 -1 29 -5 30 -4 29 -4 30 -3 29 -4 18 5"], [13, "1657 11484 14 25 8 37"], [13, "1664 11479 26 2 30 -4 29 -4 18 14 -8 29 -2 21"], [13, "1690 11507 29 -5 20 0"], [13, "1680 11537 22 -5 30 -4 13 -2"], [13, "1705 11424 12 19 1 29 0 30 1 30 0 30 -4 31"], [13, "1674 11563 29 1 29 -5 23 1"], [13, "1636 11602 29 1 29 -3 30 -3 29 -3 30 -1 22 5"], [13, "1940 11396 2 24 -17 25 -17 23 -28 27"], [13, "1922 11460 3 29 -2 30 -3 29 -2 31"], [13, "1943 11466 29 -3 32 -6"], [13, "1970 11403 9 16 -5 29 -5 29 -8 27"], [13, "1939 11508 9 27 2 24"], [13, "1948 11504 29 -2 10 18 -9 13"], [13, "1954 11551 36 -4"], [13, "2034 11400 6 25 -11 27 -13 27 -12 16"], [13, "2027 11469 29 -6 36 -6"], [13, "2046 11471 6 24 -8 28 -15 26 -22 19 -19 9"], [13, "2005 11503 20 20 16 25 19 23 26 13 16 3"], [5, "834 11749 2 20 -13 21 -20 17"], [5, "838 11779 24 -3 24 -5 21 -3"], [5, "825 11803 8 21 -4 23 -6 24 -3 20 24 -3 24 -1 24 0 25 2 16 6"], [5, "839 11805 22 -2 23 -4 10 16 0 25 -1 24 -1 24 -3 24 -17 9 -14 -8"], [5, "855 11818 12 13"], [5, "773 11854 23 2 24 -4 25 -4 24 -3 24 -3 24 -2 24 -2 13 6"], [5, "851 11860 13 13"], [5, "1022 11802 24 22"], [5, "1011 11888 14 3 13 -20 16 -24"], [5, "1082 11765 7 20 -8 23 -11 21 -10 11"], [5, "1090 11816 23 -7 24 -7 4 15 -16 18"], [5, "1087 11838 7 20 -6 24 -14 19 -21 13 -13 4"], [5, "1099 11863 13 19 17 18 19 13 27 3"], [5, "1267 11777 2 20 -11 22 -3 18 21 -5"], [5, "1287 11804 -3 20 -14 20 -5 19 27 -12"], [5, "1248 11898 21 -7 17 -14 8 -5"], [5, "1326 11764 27 17"], [5, "1324 11809 20 -4 22 -5 -5 25"], [5, "1320 11838 23 -6 29 -4"], [5, "1313 11805 5 20 -3 24 -6 23 -9 23 -13 20 -8 9"], [5, "1317 11866 4 24 -2 24 0 10"], [5, "1324 11869 20 -10 24 -5 23 -1 3 22 1 24 -18 11"], [5, "1329 11890 24 -5 27 -4"], [5, "1338 11869 5 22 1 15"], [5, "1359 11865 8 17 1 24 1 14"], [5, "1469 11792 24 -1 23 -6 13 0"], [5, "1500 11753 3 21 -8 22 -10 23 -6 21 23 -4 27 -3"], [5, "1502 11813 5 18 -1 24 -1 24 -1 25 2 14"], [5, "1459 11877 21 0 23 -8 26 -9"], [5, "1543 11768 10 21 2 10"], [5, "1552 11771 23 -6 14 11 -8 7"], [5, "1558 11792 23 -2 12 1"], [5, "1535 11814 23 0 24 -4 31 -2"], [5, "1544 11819 6 19 -3 33"], [5, "1579 11814 8 9 -1 24 0 25 -1 24 -1 24 0 18"], [5, "1553 11835 19 -4"], [5, "1554 11855 21 -3"], [5, "1524 11874 23 -1 24 -3 25 -2 24 -2 14 4"], [5, "1716 11795 23 -1 31 -3"], [5, "1737 11755 9 19 -2 24 -6 23"], [5, "1685 11832 23 2 24 -5 23 -5 24 -4 11 1"], [5, "1795 11786 -18 11 -14 20 -16 18 -16 18 -17 18 -18 16 -24 17"], [5, "1720 11852 5 22 -2 24 -1 18"], [5, "1733 11859 23 -7 13 12 -1 25 -3 23 1 13"], [5, "1730 11882 22 -3"], [5, "1729 11914 25 -2"], [5, "1814 11802 20 -10 5 15 -12 20 9 19 14 19 -2 23 -27 -10"], [5, "1797 11796 9 12 -1 24 -1 24 -1 24 -1 24 -1 24 -1 27"], [5, "1948 11763 2 18 -14 20 -4 17 23 -8 18 -3"], [5, "1965 11795 14 23"], [5, "1927 11843 7 22 -2 24 -3 24 -2 11"], [5, "1938 11846 21 -5 12 11 0 24 1 24 -4 21 -18 -7"], [5, "1939 11869 20 -3"], [5, "1937 11889 23 -3"], [5, "2035 11771 -8 17 -21 14"], [5, "1996 11761 5 22 0 24 12 19 24 1 17 -10 -1 -14"], [5, "2040 11851 -9 17 -23 12"], [5, "2000 11844 6 21 -1 24 5 23 24 5 24 -1 13 -14 0 -20"], [5, "2218 11761 22 -3 23 -1 1 21 -6 24 -2 9"], [5, "2220 11793 27 -5"], [5, "2220 11818 23 -6 9 -4"], [5, "2205 11761 8 21 1 24 -1 24 -2 24 2 18 21 -11 9 -5"], [5, "2280 11815 -7 17 -13 12"], [5, "2234 11837 20 14 19 15 14 19"], [5, "2154 11760 19 14 6 10"], [5, "2126 11824 24 -3 22 -1 -9 21 1 24 5 21"], [5, "2126 11894 23 1 23 -3 23 8 23 9 22 8 24 5 24 -1 17 -4"], [5, "2368 11790 13 20 4 23 2 24 3 24 5 19"], [5, "2380 11795 22 5 24 -2 24 -3 24 -3 24 -3 10 12 -2 24 -2 24 -2 24 -7 23 0 14"], [5, "2417 11825 10 20 4 20"], [5, "2427 11833 23 -6 16 10 -9 15"], [5, "2434 11864 23 -5 13 2"], [5, "2404 11894 14 -5 25 -1 24 -2 24 -2"], [5, "2613 11901 11 16 -8 18 -5 7"], [5, "2699 11863 23 -5 21 -10 22 -12 21 -11 21 -12 15 2 -4 24 -6 23 -22 -4"], [5, "2760 11764 11 19 1 24 0 24 0 25 -1 25"], [5, "2727 11816 12 18 0 24 4 24 11 19 23 7 24 2 25 -2 24 -3 15 -13 -3 -31"], [5, "2968 11752 3 19 -15 19 -11 20 23 -6 26 -4"], [5, "2987 11785 15 26"], [5, "2944 11832 6 22 -2 24 -4 24 -3 17"], [5, "2957 11838 21 -3 14 8 0 24 0 24 -1 25 -22 -3"], [5, "2951 11864 22 -2"], [5, "2952 11886 24 -2"], [5, "3062 11767 -8 16 -25 15"], [5, "3022 11755 5 22 -2 24 8 22 23 4 24 -2 1 -23"], [5, "3066 11851 -8 16 -26 14"], [5, "3019 11841 7 21 -3 24 3 24 20 10 25 1 22 -5 1 -32"], [5, "3162 11817 -5 24 -4 11"], [5, "3198 11797 16 17"], [5, "3183 11754 10 18 -1 24 -2 24 -3 24 -2 25 -4 24 -2 27"], [5, "3222 11799 24 0 24 -3 24 -4 14 1"], [5, "3253 11755 7 17 -7 23 -8 23 -11 21 -12 21 -16 18 -9 6"], [5, "3236 11850 7 15"], [5, "3291 11835 -7 18 -9 6"], [5, "3263 11826 5 21 -6 24 -10 22 -18 15 -17 8"], [5, "3264 11872 11 21 15 20 20 11 12 3"], [5, "3426 11745 -1 21 -15 18 -15 12"], [5, "3433 11769 24 -2 23 -5 27 -4"], [5, "3417 11787 8 20 5 29"], [5, "3427 11791 24 -1 23 -5 19 10 -8 23 -11 9"], [5, "3433 11819 23 -6 12 0"], [5, "3436 11832 22 -4 15 2"], [5, "3429 11842 -2 20 -17 17 -18 16 -23 12"], [5, "3438 11863 24 -3 22 1 -9 22 -14 20 -20 14 -22 8 -22 3"], [5, "3426 11875 20 12 17 17 20 15 22 8 24 2 10 0"], [5, "3651 11912 -10 17 -19 1 -10 -16 7 -17 19 -3 13 21"], [12, "343 12256 4 26 4 27 5 27 4 27 4 27 4 27 4 27 6 24 15 -21 16 -22 15 -22 25 -7 27 -3 28 -4 -1 -12 -21 -16 -21 -16 -21 -17 -21 -17 -21 -16 -22 -17 -28 -22"], [12, "428 12396 15 22 14 22 19 30"], [13, "873 12266 1 25 -16 21"], [13, "881 12291 29 -4 28 -8 13 -1"], [13, "905 12236 13 21 0 30 -5 35"], [13, "852 12335 30 -2 29 -6 29 -5 37 2"], [13, "887 12336 2 26 -17 24 -17 13"], [13, "913 12332 7 24 0 30 20 18 29 -2 11 -21 -1 -24"], [13, "811 12239 29 27"], [13, "781 12327 29 -8 20 7 -10 27 12 27 -2 16"], [13, "780 12404 28 -2 29 0 28 10 28 10 28 9 30 5 29 -3 20 -5"], [13, "1058 12313 29 -4 28 -8 17 -2"], [13, "1097 12245 13 21 0 30 0 30 1 29 1 30 1 30 -3 25 -28 -10 -10 -4"], [13, "1048 12391 25 -10 23 -19 24 -18 10 -8"], [13, "1154 12264 29 0 29 -7 7 18 -14 26 -19 23 -23 18 -30 11"], [13, "1152 12280 25 14 23 19 24 18 28 9 37 1"], [13, "1158 12371 29 -1 29 -8 14 0"], [13, "1141 12411 29 0 29 -5 29 -5 37 3"], [13, "1187 12340 11 16 2 30 1 30 0 29 1 20"], [5, "854 12599 10 16 1 24 -3 20"], [5, "868 12634 23 -7 15 0"], [5, "824 12666 11 19 5 25"], [5, "838 12663 23 0 23 -6 17 10 -10 18"], [5, "843 12704 20 -6 24 -3 15 2"], [5, "815 12720 -9 22 -7 15"], [5, "840 12725 13 23"], [5, "873 12719 15 25"], [5, "908 12711 18 16 15 22"], [5, "1085 12626 -1 20 -14 18"], [5, "1090 12648 24 -3 23 -7 12 -1"], [5, "1113 12602 9 18 -1 24 -6 30"], [5, "1066 12682 23 -1 24 -5 24 -4 31 2"], [5, "1096 12687 0 20 -14 20 -15 11"], [5, "1121 12679 4 20 -1 24 16 16 24 -1 10 -16 1 -21"], [5, "1036 12608 23 21"], [5, "1006 12675 23 -6 17 5 -10 22 9 23 -2 14"], [5, "1005 12744 22 -2 24 -1 23 8 22 9 23 7 24 5 24 -1 18 -5"], [5, "1266 12742 11 17 -8 18 -5 7"], [5, "1393 12620 24 1 24 -4 24 -4 26 -3"], [5, "1440 12586 -1 21 -11 22 -14 20 -17 18 -19 14 -19 11"], [5, "1456 12621 16 16 16 18 19 14 26 5"], [5, "1423 12654 23 -2 19 -2"], [5, "1418 12652 2 24 3 30"], [5, "1428 12677 22 -6 11 0"], [5, "1428 12693 23 -6 13 1"], [5, "1365 12714 24 0 24 -3 23 -3 25 -2 24 -2 20 4"], [5, "1431 12718 -17 14 -9 20 23 -5 24 -5 12 0"], [5, "1462 12726 17 19 8 20"], [5, "1627 12615 24 2 22 -4 32 -4"], [5, "1655 12586 7 20 -4 23 -5 11"], [5, "1599 12639 -7 21 -8 19"], [5, "1604 12645 22 0 24 -2 24 -3 24 -2 24 2 -11 24"], [5, "1650 12646 -6 18 -15 17 25 2"], [5, "1678 12662 -10 18 -19 14 -18 14 20 1 24 -4 10 1"], [5, "1680 12692 19 26"], [5, "1650 12713 6 21 -1 24 -15 6 -15 -7"], [5, "1618 12734 -12 21 -8 10"], [5, "1682 12733 19 15 8 17"], [5, "1829 12652 24 -1 24 -5 23 -6 26 -3"], [5, "1820 12681 13 20 5 20"], [5, "1837 12686 22 -9 14 12 -9 13"], [5, "1847 12714 22 -8 10 1"], [5, "1816 12745 21 0 22 -10 23 -10 9 -4"], [5, "1869 12600 17 13 5 24 6 23 8 23 9 23 10 21 14 20 18 17 19 3 7 -31"], [5, "1938 12669 2 22 -8 22 -13 20 -18 17 -19 14"], [5, "1918 12603 21 12 6 6"], [5, "2035 12657 23 -1 24 -6 13 0"], [5, "2068 12604 10 16 0 24 -2 24 -1 24 -2 25 -2 24 -3 30"], [5, "2069 12664 -6 24 -12 21 -15 19 -8 10"], [5, "2078 12682 16 20"], [5, "2116 12629 21 1 24 -4 25 -1"], [5, "2133 12659 23 -1 27 -3"], [5, "2130 12694 23 -3 24 0"], [5, "2154 12663 4 21 -5 28"], [5, "2124 12722 23 0 24 -4 23 3"], [5, "2105 12620 8 19 0 24 -1 25 -2 24 -2 24 2 21 23 -5 24 -2 24 -1 23 4"], [5, "2318 12622 1 20 -13 18"], [5, "2327 12645 23 -4 23 -7 11 -1"], [5, "2344 12596 11 17 0 25 -4 30"], [5, "2304 12680 24 -2 23 -6 24 -4 32 1"], [5, "2334 12684 2 21 -13 20 -14 12"], [5, "2354 12678 6 20 1 24 15 15 24 -1 10 -16 -1 -22"], [5, "2266 12607 20 13 5 8"], [5, "2246 12673 23 -7 17 5 -9 23 10 22 -1 15"], [5, "2249 12740 22 -2 24 -1 23 7 23 8 23 7 24 4 24 -1 20 -6"], [5, "2509 12741 11 16 -9 18 -4 7"], [5, "2636 12603 24 1 24 -3 24 -4 24 -5 12 0"], [5, "2644 12635 8 21 0 24 -2 24 -4 24 -4 23"], [5, "2659 12639 21 -1 24 -5 21 -1 6 17 1 24 0 24 0 24 -1 25 -27 -2"], [5, "2679 12604 8 16 -1 25 0 24 -4 19"], [5, "2663 12666 24 -2 21 -3"], [5, "2600 12701 23 3 24 -3 24 -3 24 -3 24 -2 24 -2 24 0 10 6"], [5, "2828 12647 24 -2 23 -7 11 0"], [5, "2857 12583 10 19 -2 24 -1 25 0 24 0 24 0 25 -3 18 -25 -9"], [5, "2809 12704 21 -6 20 -13 21 -13 8 -5"], [5, "2917 12591 4 20 -11 21 -19 27"], [5, "2909 12635 24 -4 23 -6 13 0"], [5, "2872 12702 22 -4 23 -9 22 -9 22 -9 6 15 -7 23 -19 -7"], [5, "2924 12649 7 19 -1 24 -4 29"], [5, "2900 12668 6 21 -2 24 7 22 22 8 24 2 24 -1 16 -14 1 -30"], [5, "3078 12629 23 -1 29 -5"], [5, "3054 12671 23 0 24 -6 30 -4"], [5, "3101 12671 -12 19 -11 22 17 1 27 -9"], [5, "3117 12689 17 26"], [5, "3137 12667 24 -2 23 -7 21 -3 2 21 -2 24 -4 24 -10 21 -27 -13"], [5, "3163 12598 8 20 -2 24 -4 24 -6 24 -8 22 -12 21 -16 19"], [5, "3303 12734 11 17 -8 18 -5 7"], [5, "3429 12590 -1 21 -12 20 -12 21 26 -1"], [5, "3446 12623 -5 20 -15 19 -12 19 22 -4 11 -4"], [5, "3394 12719 22 -3 22 -12 11 -6"], [5, "3493 12587 22 18"], [5, "3474 12618 -6 30"], [5, "3479 12623 21 0 24 -4 23 3 -13 19"], [5, "3480 12650 -4 20 -19 23"], [5, "3471 12683 3 24 -2 24 -1 23"], [5, "3494 12663 23 -1 30 -4"], [5, "3515 12672 -15 16"], [5, "3491 12686 5 23 -1 24 1 10"], [5, "3499 12688 24 -2 20 2 1 24 -2 24 -2 15"], [5, "3503 12715 29 -4"], [5, "3499 12738 23 -5 11 1"], [5, "3654 12585 21 12 10 12"], [5, "3616 12643 24 0 24 -4 24 -4 12 2"], [5, "3664 12670 22 6 -1 21 -8 22 -12 21 -26 -15"], [5, "3656 12650 0 19 -13 21 -15 19 -17 17 -11 8"], [5, "3729 12583 7 19 -7 23 -12 21 -11 14"], [5, "3716 12646 24 -3 23 -6 18 0"], [5, "3740 12651 9 19 -5 23 -11 22 -19 15 -22 8"], [5, "3708 12678 17 16 14 20 16 19 18 14 24 7 11 3"], [5, "3893 12750 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "332 13094 -1 26 0 27 -1 26 -1 27 -1 26 0 27 -1 27 0 37"], [12, "380 13121 27 1 27 0 27 0 26 0 27 1 2 26 -5 24 -28 0 -27 0 -27 0 -27 0 -24 -4 -1 -27 1 -19"], [12, "380 13231 27 0 26 -1 27 0 6 21 0 27 -26 2 -27 0 -27 0 -8 -20 1 -29"], [13, "802 13130 29 -1 28 -7 2 25 -10 28 -15 26 -22 21 -25 15 -11 4"], [13, "808 13156 22 21 21 20 21 32"], [13, "881 13147 28 1 29 -5 29 -5 34 1"], [13, "942 13076 13 22 -1 29 0 30 1 30 0 29 1 30 -3 22 -24 -4 -17 -7"], [13, "891 13181 23 19 6 11"], [13, "1154 13069 28 10 8 8"], [13, "1111 13109 28 1 29 -4 29 -4 30 -3 12 3"], [13, "1191 13111 -1 24 -17 24 -23 18 -28 8 -32 0"], [13, "1133 13129 25 13 23 19 24 18 26 14 29 3 28 -1"], [13, "1144 13196 8 25 -9 28 -27 24"], [13, "1192 13193 9 25 0 30 4 39"], [13, "1426 13129 28 0 29 -5 26 -2"], [13, "1417 13072 8 21 -6 29 -6 29 -5 30 20 0 29 -6 30 -4 29 2 4 23 -6 29 -8 29 -16 24 -29 -20"], [13, "1356 13220 29 2 29 -5 30 -4 29 -2 19 6"], [13, "1662 13061 -2 26 -18 23 -9 8"], [13, "1670 13086 28 -6 13 0"], [13, "1674 13099 13 14"], [13, "1736 13055 -2 26 -17 19"], [13, "1738 13081 29 -6 19 -1"], [13, "1737 13095 22 18"], [13, "1675 13131 29 0 29 -6 20 -1"], [13, "1705 13104 9 25 -5 24"], [13, "1617 13170 28 0 30 -5 29 -4 29 -3 30 -3 29 -3 17 5"], [13, "1646 13206 29 -1 29 -5 30 -3 29 -3 24 3"], [13, "1724 13167 11 20 1 30 0 29 -9 25 -21 -11"], [13, "1672 13215 20 24"], [13, "1912 13093 13 24 5 25"], [13, "1923 13097 28 -3 22 9 -14 25"], [13, "1937 13141 28 -8 15 1"], [13, "1946 13143 9 24 0 29 -5 29"], [13, "1959 13185 26 -7"], [13, "1904 13177 14 24 -1 35"], [13, "1893 13245 27 1 28 -10 28 -11 16 -8"], [13, "2013 13100 29 1 29 -8 21 -1"], [13, "2017 13157 26 -8 29 -1 -1 26 -10 11"], [13, "2022 13197 28 -1 34 0"], [13, "1999 13095 11 26 0 30 0 30 -1 29 -2 30 14 15 29 -4 30 -2 32 5"], [5, "866 13428 -5 20 -17 17 -20 10"], [5, "869 13452 24 -1 7 13 -16 18 -18 16 -20 13 -24 12"], [5, "843 13472 15 14"], [5, "891 13504 -17 15 -18 15 -25 14"], [5, "880 13520 24 -4 15 8 -12 20 -15 19 -18 17 -20 13 -22 10 -19 3"], [5, "846 13542 21 20"], [5, "1082 13451 2 21 -13 18"], [5, "1089 13474 23 -4 23 -8 12 -1"], [5, "1106 13424 11 17 0 24 -4 30"], [5, "1073 13507 23 -3 24 -5 24 -5 31 0"], [5, "1098 13509 2 20 -13 20 -14 12"], [5, "1120 13504 6 20 1 24 16 15 24 -2 10 -17 -1 -21"], [5, "1027 13434 21 13 4 7"], [5, "1011 13503 23 -7 17 4 -8 22 10 22 -1 15"], [5, "1014 13573 23 -3 23 -2 23 7 24 7 23 7 24 3 24 -2 18 -6"], [5, "1358 13445 -23 1 -21 13 -26 13"], [5, "1270 13464 9 18 -1 24 -3 24 -8 23 -14 20 -18 14"], [5, "1282 13505 23 -2 23 -6 24 -5 24 -4 15 3"], [5, "1286 13539 11 19 6 24 2 13"], [5, "1295 13540 23 -1 23 -6 23 0 2 21 -11 16"], [5, "1307 13585 22 -7 24 -4 20 2"], [5, "1472 13460 9 22 0 24 -2 24 -1 25"], [5, "1484 13463 23 -2 22 1 0 24 0 24 1 24 -2 16"], [5, "1495 13481 11 18 -1 24 -3 24 -8 23 -17 17 -15 7"], [5, "1516 13564 20 23"], [5, "1574 13439 11 14 -1 25 0 24 -1 24 -5 17"], [5, "1590 13498 23 -5 18 -3"], [5, "1545 13546 11 19 4 24 3 15"], [5, "1559 13548 23 -1 23 -5 13 14 -13 27"], [5, "1569 13596 21 -5 32 0"], [5, "1749 13418 23 9 7 8"], [5, "1707 13453 22 2 24 -3 24 -3 24 -3 17 3"], [5, "1775 13461 0 20 -15 19 -19 15 -23 8 -24 2 -9 -1"], [5, "1726 13472 21 11 18 16 19 15 21 13 23 5 30 -1"], [5, "1736 13533 6 20 -8 23 -16 17 -10 5"], [5, "1774 13529 7 21 -2 24 0 24 2 13"], [5, "1971 13499 22 -2 23 -6 23 -6 11 11 -3 23 -4 24 -9 22 -23 -6"], [5, "2003 13435 9 20 -3 24 -4 24 -7 23 -10 22 -14 21"], [5, "1932 13437 20 13 5 9"], [5, "1904 13507 23 -6 21 -1 -7 23 7 22 0 21"], [5, "1906 13581 22 -2 23 -3 23 7 23 7 24 7 24 3 23 -3 14 -5"], [5, "2167 13448 0 19 -13 20 -11 20 27 -1"], [5, "2181 13479 -4 19 -14 19 -13 20 22 -3 11 -4"], [5, "2132 13573 22 -4 20 -13 14 -8"], [5, "2228 13439 -1 19 -13 20 12 9 18 -2"], [5, "2230 13463 24 -3 -2 17 -14 20"], [5, "2192 13508 24 -1 24 -5 24 -4 26 2"], [5, "2225 13509 -11 17 -21 13"], [5, "2214 13530 21 12 10 21 0 24 -10 22 -24 -12"], [5, "2223 13535 -11 19 -26 17"], [5, "2233 13545 -10 21 -17 17 -27 16"], [5, "2272 13521 -18 10 -10 11"], [5, "2248 13548 14 19 17 17 22 9 16 1"], [5, "2387 13581 11 16 -8 18 -5 8"], [5, "2496 13482 23 0 24 -4 24 -6 27 -4"], [5, "2488 13508 11 20 5 20"], [5, "2498 13517 22 -8 14 11 -10 14"], [5, "2503 13547 22 -7 10 1"], [5, "2473 13581 21 1 22 -10 22 -9 12 -6"], [5, "2537 13427 17 13 3 24 4 24 6 24 8 23 9 22 14 20 16 18 19 1 8 -29"], [5, "2600 13501 2 21 -11 22 -14 20 -17 17 -23 15"], [5, "2587 13435 26 18"], [5, "2739 13471 25 -1 23 -6 19 -1"], [5, "2764 13428 11 17 2 24 -4 32"], [5, "2695 13514 22 0 24 -4 24 -4 24 -4 24 -3 24 -2 29 3"], [5, "2822 13447 1 21 -13 20 -15 19 -16 18 -17 17 -19 15 -19 15 -27 15"], [5, "2758 13530 7 21 1 24 0 25"], [5, "2771 13539 22 -8 22 -1 2 24 2 24 -5 17 -9 -2"], [5, "2772 13569 31 -5"], [5, "2769 13594 23 -6 15 1"], [5, "2930 13504 24 -2 30 -6"], [5, "2948 13449 11 15 0 25 0 24 0 24 -4 8"], [5, "2925 13560 21 -4 21 -13 23 -15"], [5, "3022 13433 4 21 -11 22 -13 20 -8 9"], [5, "3011 13494 23 -6 24 -5 15 11 0 24 -2 24 -3 24 -7 23 -18 5 -16 -9"], [5, "3007 13515 23 16"], [5, "2993 13566 22 -6 20 -13 11 -8"], [5, "3203 13438 3 21 -11 21 -14 20 -15 13"], [5, "3203 13481 24 -4 23 -5 23 -1 10 17 0 24 0 24 -1 24 -4 24 -11 19 -27 -12"], [5, "3194 13515 29 13"], [5, "3178 13564 22 -2 21 -11 22 -11"], [5, "3383 13487 24 -4 23 -8 10 0"], [5, "3407 13425 10 15 -1 24 0 25 0 24 0 24 1 24 -1 22 -25 -6"], [5, "3366 13553 19 -6 19 -15 19 -15 7 -5"], [5, "3461 13446 10 13 0 24 0 25 0 24 0 24 -2 25 1 13"], [5, "3438 13492 27 -9"], [5, "3438 13524 29 -9"], [5, "3431 13554 22 -5 12 -9"], [5, "3495 13430 12 15 1 24 1 24 0 24 0 25 -1 24 -1 24 1 15"], [5, "3513 13480 22 -7 13 1"], [5, "3513 13513 24 -7 12 1"], [5, "3514 13544 23 -6 22 0"], [5, "3648 13459 23 1 24 -4 24 -4 13 0"], [5, "3600 13519 23 4 24 -4 24 -3 24 -2 24 -2 24 -1 23 2 8 4"], [5, "3651 13476 9 20 -3 24 -4 24 -11 22 -16 18 -10 6"], [5, "3704 13461 11 4 -1 24 0 25 -2 24 -1 24 -1 24 -1 24"], [5, "3875 13592 -10 17 -19 1 -10 -16 7 -17 19 -3 13 21"], [12, "325 13954 27 -2 28 -2 21 5 2 27 2 26 -14 14 -27 1 -27 2 -6 -23 -2 -27 -1 -25"], [12, "448 13946 27 -2 27 -2 22 6 1 26 2 26 -15 14 -27 1 -27 2 -7 -24 -1 -27 -2 -24"], [12, "332 14079 26 -2 27 -2 21 6 1 26 1 26 -15 14 -27 2 -27 1 -6 -23 -2 -27 -1 -25"], [12, "457 14068 27 -2 27 -3 22 6 1 27 2 27 -15 14 -28 2 -27 3 -7 -23 -2 -27 -2 -24"], [13, "808 13937 11 26 0 29 0 30 -1 30 -4 29 -2 26"], [13, "824 13943 21 2 30 -5 29 -4 29 -4 19 0 2 28 1 29 1 30 1 29 0 30 -5 26 -28 -7 -11 -4"], [13, "866 13963 3 26 -8 29 -14 26 -13 13"], [13, "836 13990 18 24 17 25 5 17"], [13, "917 13960 6 27 -7 29 -10 28 -23 31"], [13, "887 13990 18 24 18 23 10 25"], [13, "1058 13981 29 -3 29 -9 22 -3"], [13, "1084 13900 15 16 1 30 1 29 1 30 0 30 0 30 -1 29 1 22"], [13, "1094 13980 -8 27 -15 25 -17 25 -10 10"], [13, "1109 13999 23 17"], [13, "1172 13899 5 25 -13 27 -15 25 -8 9"], [13, "1170 13946 29 -7 13 13 -15 25 -17 24 -21 22 -22 20 -12 8"], [13, "1158 13967 20 14 24 17 26 15 28 8 30 1"], [13, "1153 14049 13 24 7 32"], [13, "1165 14048 27 -2 29 -6 8 24 -11 17"], [13, "1173 14099 26 -8 33 0"], [13, "1365 13972 29 0 29 -7 28 -9 35 -7"], [13, "1368 14014 29 -3 36 -7"], [13, "1394 14024 2 30"], [13, "1349 14067 27 2 27 -11 27 -12 23 -9"], [13, "1422 13890 16 22 6 29 9 28 10 29 12 27 14 26 18 24 23 18 13 -20 5 -28"], [13, "1473 13904 28 10 9 9"], [13, "1645 13924 29 -2 31 -6"], [13, "1631 13948 14 34"], [13, "1640 13944 27 -1 29 -6 -2 21"], [13, "1650 13980 27 -7 31 -2"], [13, "1664 13894 11 19 -1 30 -1 29 -1 30 2 15"], [13, "1669 13975 -18 23 -33 21"], [13, "1689 13982 19 15"], [13, "1743 13890 2 26 -13 26 -13 19"], [13, "1744 13935 29 -5 26 -4"], [13, "1766 13939 0 25 -18 24 -29 13"], [13, "1731 13957 22 17 23 20 26 12 30 4"], [13, "1679 14021 29 0 30 -5 21 -1"], [13, "1712 14029 8 23 -4 34"], [13, "1725 14059 29 -7 11 0"], [13, "1669 14051 14 24 5 16"], [13, "1632 14098 29 1 30 -4 29 -3 30 -2 30 -2 25 6"], [13, "1902 13932 29 -4 31 -6"], [13, "1906 13987 29 -6 25 -5"], [13, "1927 13942 9 18 2 30 1 30 -4 11"], [13, "1898 14051 26 -3 26 -14 29 -15"], [13, "1967 13916 14 23 6 29 8 31"], [13, "1986 13918 29 -3 29 -5 28 4 -2 28 -4 29 -4 23"], [13, "2002 13955 30 -6 19 0"], [13, "1998 13992 27 -7 23 -5"], [13, "2018 13921 10 14 1 29 1 30 1 30 -3 37"], [13, "1990 14028 28 0 29 -7 21 0"], [13, "1954 14069 30 0 29 -4 30 -3 29 -2 37 4"], [6, "2351 13872 26 -1 25 -1 24 -1 25 -1 25 -1 24 -2 24 2 23 6 19 13 15 18 10 23 3 24 -1 26 -1 25 0 25 -1 25 0 25 -3 25 -9 23 -14 20 -19 15 -22 9 -25 3 -24 -1 -25 0 -24 0 -25 0 -24 1 -25 0 -25 -2 -23 -7 -20 -13 -16 -18 -10 -22 -3 -23 0 -24 0 -25 0 -24 1 -25 0 -25 5 -25 10 -23 17 -20 21 -15 24 -9 25 -3 26 -2 26 -2 25 -1 19 -1"], [7, "2377 13894 25 19"], [7, "2351 13935 26 0 26 -5 22 -2"], [7, "2357 13948 13 17"], [7, "2405 13939 -3 23 -9 10"], [7, "2321 13987 25 1 26 -5 26 -5 25 -1"], [7, "2335 14014 25 -1 26 -6 35 -3"], [7, "2381 13983 9 20 0 26 -1 26 -17 2 -8 -6"], [7, "2350 14027 -10 33"], [7, "2395 14025 19 13"], [7, "2484 13918 -7 18 -25 13"], [7, "2432 13943 9 23 0 26 -4 26 -8 26 -12 23 -6 8"], [7, "2447 13987 22 -6 26 -5 24 1"], [7, "2474 13988 11 13 0 26 -1 26 0 27 -1 29"], [8, "2627 13856 21 -21 21 -21 8 -8"], [8, "2647 13926 28 -9 32 -11"], [5, "862 14303 -1 20 -12 16"], [5, "870 14321 23 -5 23 -7 8 -1"], [5, "887 14273 10 18 -1 24 -5 26"], [5, "851 14353 23 -2 24 -6 23 -5 26 0"], [5, "873 14353 0 21 -14 19 -13 10"], [5, "894 14349 5 20 0 24 19 12 23 -5 5 -20 -1 -13"], [5, "814 14287 22 19"], [5, "791 14353 22 -8 15 7 -7 22 9 22 -3 9"], [5, "793 14417 22 -3 23 -1 24 7 23 7 23 6 25 2 31 -9"], [5, "1015 14320 12 17 7 23 5 19"], [5, "1032 14316 22 0 23 -5 24 -3 24 -3 19 6 -5 24 -10 11"], [5, "1044 14368 16 -5 24 -3 24 -4 24 -2 10 3"], [5, "1069 14270 14 15 0 24 1 24 0 24 1 24 0 25 1 24 1 21"], [5, "1231 14357 23 4 24 -4 24 -3 24 -3 24 -2 24 -2 25 6"], [5, "1464 14341 24 -2 27 -5"], [5, "1488 14283 11 12 -1 24 -1 24 -2 24 -4 12"], [5, "1455 14396 22 -2 22 -11 27 -15"], [5, "1557 14274 3 20 -12 21 -14 20 -13 13"], [5, "1541 14332 5 23 -1 24 -2 24 -3 24 0 25"], [5, "1580 14289 17 17"], [5, "1557 14327 24 -1 23 -5 13 0"], [5, "1561 14358 24 -3 27 -1"], [5, "1559 14384 23 -4 30 -2"], [5, "1580 14335 6 20 0 24 -5 29"], [5, "1548 14416 18 0 24 -3 23 -3 20 3"], [5, "1702 14283 9 22 0 24 -1 24 -1 24 -3 24 -1 31"], [5, "1710 14283 23 0 24 -3 24 -2 24 -2 14 8 0 24 -1 25 1 24 1 24 1 24 -2 23 1 11"], [5, "1751 14297 -3 21 -16 18 -10 8"], [5, "1750 14317 24 -6 1 14 -14 20 -19 15 -28 10"], [5, "1745 14326 19 14 20 13 23 7 9 0"], [5, "1756 14361 15 12"], [5, "1753 14381 21 22"], [5, "1708 14425 15 -4 24 -1 24 -1 24 -1 14 3"], [5, "1947 14287 11 18 0 24 -1 24 -4 24 -9 23 -15 19 -15 12"], [5, "2010 14268 9 19 -2 24 -4 11"], [5, "1970 14336 24 -1 23 -5 24 -3"], [5, "1963 14376 23 -4 24 -6 19 2 -1 24 -2 24 1 24 2 9"], [5, "2163 14415 11 16 -8 18 -5 8"], [5, "2252 14363 24 3 24 -4 24 -4 24 -3 24 -3 24 -2 23 6"], [5, "2515 14278 2 20 -11 21 -14 20 -15 19 -12 12"], [5, "2514 14317 31 -7"], [5, "2493 14342 23 -4 15 -1"], [5, "2483 14377 23 -3 22 -5"], [5, "2503 14348 7 21 -3 24 7 12 16 -12"], [5, "2575 14314 24 -3 23 -5 3 21 -9 16"], [5, "2567 14339 24 -4 23 -5 24 -3 12 2"], [5, "2577 14357 24 -4 26 -2"], [5, "2576 14374 23 -4 25 -2"], [5, "2569 14396 22 -3 24 -4 21 1"], [5, "2591 14278 9 17 -2 25 -1 24 -1 24 -1 24 -2 27"], [5, "2534 14337 23 -5 -7 23 7 15 -5 22 -11 22 -16 17"], [5, "2535 14396 23 7 20 14 21 12 23 6 30 -3"], [5, "2706 14317 24 -2 30 -6"], [5, "2733 14254 9 16 0 24 -1 25 -1 24 1 24 0 25 -4 19 -21 -10"], [5, "2690 14376 20 -6 20 -13 23 -17"], [5, "2785 14279 10 14 0 24 0 24 -1 24 0 24 -2 24 0 9"], [5, "2760 14324 26 -7"], [5, "2760 14351 28 -7"], [5, "2750 14380 23 -5 11 -7"], [5, "2818 14264 11 15 1 24 0 25 0 24 -1 24 -1 25 -1 24 0 11"], [5, "2829 14317 23 -5 12 1"], [5, "2833 14348 23 -4 12 1"], [5, "2830 14379 24 -4 20 2"], [5, "2964 14321 23 -1 24 -5 23 -7 13 -1"], [5, "2946 14321 8 20 -1 24 -6 24 -11 21 -19 14"], [5, "2958 14364 22 -7 8 17 -5 23 -20 0"], [5, "2993 14259 12 19 2 24 4 24 8 23 8 23 12 21 15 19 19 16 15 -8 4 -23"], [5, "3045 14338 1 22 -11 22 -16 17 -20 14"], [5, "3035 14272 22 14"], [5, "3176 14293 24 -2 26 -5"], [5, "3166 14312 12 28"], [5, "3174 14312 23 -1 23 -5 0 17"], [5, "3180 14341 22 -7 25 -2"], [5, "3192 14265 9 14 -1 25 -1 24 0 24 1 14"], [5, "3196 14337 -14 19 -20 15 -8 4"], [5, "3211 14344 16 12"], [5, "3258 14267 2 20 -10 22 -12 15"], [5, "3261 14304 23 -4 23 -4"], [5, "3278 14307 1 20 -14 20 -25 12"], [5, "3247 14318 18 14 18 16 22 10 25 3"], [5, "3203 14374 24 0 23 -5 19 -1"], [5, "3229 14384 7 18 -4 28"], [5, "3241 14405 24 -6 9 -1"], [5, "3193 14399 11 19 5 14"], [5, "3164 14441 24 0 24 -4 24 -2 24 -2 24 -2 23 4"], [5, "3442 14257 28 15"], [5, "3408 14293 23 1 23 -4 24 -4 24 -4 11 2"], [5, "3474 14294 -1 20 -14 19 -19 15 -23 8 -27 1"], [5, "3422 14308 21 11 19 15 20 14 21 11 25 0 19 -2"], [5, "3432 14363 6 20 -9 22 -22 20"], [5, "3473 14356 7 21 -2 24 2 32"], [5, "3630 14268 4 17 -10 21 -10 15"], [5, "3601 14324 9 20 1 24 2 25 2 11"], [5, "3608 14326 23 -4 22 -3 1 25 -1 24 -3 23 -2 16"], [5, "3613 14363 25 -5"], [5, "3617 14398 22 -9"], [5, "3705 14254 6 20 -10 22 -12 21 -17 23"], [5, "3693 14319 24 -5 23 -5 6 21 -1 24 -1 24 -5 24 -10 22 -21 -8 -8 -6"], [5, "3679 14353 22 22"], [5, "3839 14291 10 21 1 24 0 24 0 24 -2 24 -2 27"], [5, "3854 14295 17 0 24 -4 24 -5 23 -4 19 4 4 11 1 24 1 24 2 25 1 24 1 24 -16 9 -22 -7"], [5, "3886 14310 4 21 -6 24 -10 22 -12 15"], [5, "3858 14333 15 19 14 20 6 15"], [5, "3928 14306 6 22 -5 24 -8 23 -12 21 -9 10"], [5, "3901 14332 16 19 15 18 10 22"], [5, "4051 14318 23 0 24 -6 21 -1"], [5, "4082 14247 11 14 -1 24 -1 24 -1 24 -2 24 -2 25 -3 24 -1 24"], [5, "4085 14321 -8 21 -14 20 -16 19 -10 10"], [5, "4095 14334 18 15"], [5, "4151 14255 2 20 -12 21 -13 20 -9 8"], [5, "4150 14295 24 -4 12 10 -14 19 -16 19 -17 17 -19 15 -16 9"], [5, "4137 14313 15 12 18 16 20 14 22 9 28 3"], [5, "4124 14379 10 20 4 28"], [5, "4135 14380 22 0 24 -3 7 18 -11 16"], [5, "4141 14420 22 -4 29 2"], [5, "4324 14426 -10 17 -19 1 -11 -16 8 -17 19 -3 13 21"], [14, "279 8918 32 1 32 1 32 1 31 1 31 0 30 0 30 0 30 0 29 -1 30 0 29 0 30 1 29 1 30 1 31 2 30 2 30 2 31 3 30 1 31 2 30 0 29 1 30 -1 29 -1 28 -2 29 -1 28 -2 28 -1 28 -1 28 -1 28 0 29 0 29 0 30 0 30 0 31 -1 31 0 31 -2 31 -1 31 -2 31 -2 31 -2 30 -1 30 -1 30 0 30 1 30 1 30 1 30 2 30 2 31 3 31 1 31 2 31 1 32 0 32 1 32 -1 31 0 32 0 30 0 31 0 30 1 29 1 29 1 29 1 29 1 28 1 29 1 28 -1 29 -1 29 -1 29 -2 30 -3 30 -2 30 -2 30 -2 30 -2 30 -1 30 0 29 0 29 0 29 1 29 1 29 0 28 1 29 0 29 -1 30 0 30 -1 30 0 31 -1 31 0 31 1 32 1 32 2 32 2 32 2 31 3 32 2 31 2 30 1 30 1 30 0 30 -1 30 -1 29 -1 30 -1 30 -2 30 -1 31 0 30 -1 31 0 31 0 30 1 31 0 30 -1 30 0 30 -1 29 -2 29 -2 28 -2 28 -2 28 -2 28 -1 28 -1 28 0 29 1 29 1 30 1 29 2 31 2 30 2 31 1 31 2 31 0 30 1 31 0 30 0 30 -1 30 1 30 0 29 1 30 1 30 1 30 1 31 2 30 1 32 1 31 0 32 0 32 -1 32 -2 32 -2 31 -2 31 -2 31 -2 31 -2 29 -2 30 0 29 -1 29 0 28 1 29 0 29 1 29 0 29 0 29 -1 30 0 30 -1 30 -1 30 -1 30 0 30 0 30 1 29 1 29 2 29 2 29 3 28 2 29 2 28 2 29 1 29 1 29 0 30 -1 30 0 31 -1 32 -2 31 4 31 4 29 13 28 14 24 20 23 21 16 26 14 26 8 29 5 29 2 28 0 28 0 28 0 28 0 28 0 28 1 28 1 30 1 29 1 31 1 31 1 31 0 32 1 32 0 31 -1 31 -1 31 -2 31 -1 30 -2 30 -2 30 -2 30 -2 30 -2 31 -1 31 -1 31 0 32 0 32 0 31 1 32 0 31 1 30 0 30 1 29 0 28 -1 28 0 28 -1 28 0 28 -1 28 0 29 0 29 0 30 1 30 1 30 2 31 1 30 2 30 2 29 2 29 2 29 2 29 1 29 0 29 1 30 0 30 -1 31 -1 31 -1 32 -1 32 -1 33 -1 32 -1 32 0 32 0 31 0 31 0 30 0 29 0 30 0 29 0 29 -1 30 -1 29 -1 31 -1 30 -2 30 -2 31 -2 30 -1 30 -1 30 -1 29 -1 28 0 28 1 28 0 28 2 27 1 28 2 29 1 29 2 30 1 30 1 31 1 32 0 31 0 32 0 31 0 31 0 30 0 30 0 30 1 30 1 30 1 30 1 31 1 31 1 31 2 32 1 32 0 32 1 31 -1 32 0 31 -2 30 -1 30 -2 29 -2 28 -2 28 -2 28 -1 28 -1 29 -1 28 -1 29 0 30 0 30 0 30 1 30 0 30 0 30 0 29 0 30 -1 28 0 29 -1 29 -1 28 -1 29 0 30 -1 30 0 31 1 32 1 32 1 32 2 32 2 32 2 32 2 32 2 31 1 30 2 30 1 30 0 29 0 30 0 30 0 29 -1 31 -1 30 -1 31 0 31 -1 30 0 31 0 30 0 29 1 29 0 28 0 28 0 28 0 27 0 28 -1 28 -1 29 -2 29 -2 30 -2 30 -2 31 -1 31 -2 31 -1 31 -1 31 0 31 0 30 0 30 -4 29 -3 30 -11 26 -13 27 -18 24 -20 22 -25 17 -26 16 -28 10 -29 7 -30 4 -30 2 -31 1 -29 0 -30 -1 -30 0 -29 -2 -29 -2 -28 -1 -29 -2 -28 -1 -28 -1 -29 -1 -29 0 -29 0 -30 0 -31 0 -30 0 -32 -1 -31 -1 -32 -1 -32 -2 -31 -1 -32 -2 -31 -1 -31 -1 -31 -1 -30 1 -30 0 -30 2 -30 2 -30 2 -30 2 -30 2 -30 2 -31 1 -31 1 -31 1 -31 0 -31 -1 -31 0 -31 0 -30 0 -30 0 -29 1 -29 0 -29 2 -28 1 -28 0 -28 1 -28 0 -28 -1 -29 -1 -29 -2 -29 -2 -29 -3 -30 -2 -31 -2 -30 -2 -31 -1 -30 -1 -31 0 -30 0 -30 1 -30 1 -29 1 -30 0 -29 1 -30 0 -29 0 -30 -1 -30 0 -31 -1 -31 0 -32 1 -31 1 -32 1 -32 2 -32 2 -32 2 -32 3 -31 2 -31 1 -30 1 -30 0 -29 0 -29 -1 -29 -1 -29 -2 -29 -1 -29 -2 -30 -1 -29 0 -30 -1 -30 0 -30 0 -31 1 -30 0 -30 -1 -29 -1 -30 -1 -29 -1 -29 -2 -28 -2 -28 -2 -29 -1 -28 -2 -28 0 -29 0 -29 1 -29 2 -30 1 -31 3 -31 2 -31 1 -31 2 -32 1 -31 1 -32 0 -31 0 -31 0 -31 -1 -30 0 -30 1 -30 1 -30 1 -30 1 -30 1 -30 1 -31 1 -31 1 -31 0 -31 -1 -31 -1 -32 -2 -31 -2 -31 -3 -31 -2 -30 -2 -30 -2 -29 -1 -29 -1 -28 0 -29 1 -28 0 -28 1 -28 0 -28 1 -29 0 -29 -1 -30 0 -29 -1 -30 -1 -31 0 -30 0 -30 0 -30 1 -30 2 -30 2 -30 2 -29 3 -29 2 -29 2 -30 1 -29 1 -30 1 -30 -1 -30 -1 -31 -1 -31 -1 -32 -1 -32 -1 -32 -1 -32 0 -32 0 -31 0 -32 0 -31 0 -30 0 -31 0 -29 -1 -30 -2 -29 -2 -29 -2 -30 -2 -29 -2 -30 -1 -29 -2 -30 -2 -30 -5 -29 -8 -27 -12 -25 -15 -21 -19 -19 -21 -13 -25 -11 -26 -4 -29 -2 -30 1 -29 2 -31 2 -30 2 -30 2 -29 1 -30 1 -28 0 -29 0 -29 0 -28 -1 -28 -1 -29 -1 -30 -2 -30 -1 -31 -1 -31 -1 -32 0 -32 -1 -32 0 -33 0 -32 0 -31 0 -31 0 -30 0 -30 0 -30 -1 -30 -2 -29 -1 -30 -2 -30 -1 -31 -2 -31 -1 -31 -1 -30 -1 -31 0 -31 0 -30 1 -29 1 -29 2 -29 1 -27 2 -28 2 -28 1 -27 2 -28 1 -29 0 -29 1 -30 0 -30 0 -31 0 -31 -1 -31 0 -31 1 -30 0 -30 1 -30 1 -30 1 -30 1 -29 1 -30 1 -30 1 -31 0 -31 0 -32 -1 -32 -1 -32 -1 -33 -2 -32 -2 -31 -2 -32 -2 -30 -2 -30 -1 -29 -1 -29 -1 -28 -1 -28 0 -29 1 -29 0 -29 1 -29 0 -30 0 -30 1 -30 0 -30 -1 -30 0 -30 -1 -29 0 -28 -1 -28 0 -29 0 -28 0 -28 1 -29 1 -29 1 -31 2 -30 2 -32 2 -32 2 -32 2 -32 1 -32 1 -31 1 -32 0 -30 0 -31 0 -30 -1 -30 -1 -29 -1 -30 -1 -30 -1 -31 0 -31 -1 -31 0 -31 0 -31 0 -31 0 -31 1 -30 0 -29 -1 -29 0 -28 -1 -28 -1 -28 -2 -27 -2 -28 -1 -28 -2 -29 -2 -29 -1 -30 -1 -31 -1 -30 0 -31 1 -30 0 -31 2 -30 1 -30 1 -29 2 -30 1 -29 2 -30 1 -30 0 -30 1 -31 0 -31 0 -32 0 -32 -1 -33 1 -32 0 -32 0 -32 1 -31 1 -30 2 -30 1 -29 1 -29 2 -29 1 -29 0 -28 1 -30 -1 -29 0 -30 -1 -30 -2 -30 -2 -30 -1 -30 -2 -30 -2 -29 -2 -29 -1 -28 -1 -28 0 -28 -1 -28 0 -28 1 -29 0 -29 0 -31 0 -30 0 -32 0 -31 2 -32 4 -32 8 -30 12 -28 16 -26 20 -21 23 -20 26 -13 28 -12 30 -5 31 -5 32 -2 32 -2 32 -3 8 0"], [9, "470 15349 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "273 15208 31 -2 31 -2 31 -3 31 -2 31 -3 31 -2 32 -3 31 -2 12 21 2 30 2 30 2 31 2 31 2 30 1 31 1 31 -13 19 -31 2 -31 1 -31 2 -31 1 -31 2 -30 1 -31 2 -26 -4 -2 -30 -2 -30 -2 -30 -2 -29 -2 -30 -2 -30 -2 -30 -2 -34"], [10, "302 15403 20 -23 21 -22 20 -23 23 10 23 21 24 11 18 -26 18 -25 20 -10 21 22 21 22 12 13"], [10, "351 15256 1 14"], [11, "720 15465 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "836 15207 15 35 1 39 0 40 -1 40 -4 39 0 53"], [3, "855 15221 37 0 39 -6 40 -5 40 -5 25 11 1 39 1 40 3 39 3 39 3 39 -3 37 3 22"], [3, "923 15230 -4 35 -25 31 -17 15"], [3, "926 15272 38 -10 4 23 -21 33 -30 25 -47 18"], [3, "914 15287 30 22 34 21 37 10 17 -1"], [3, "939 15341 25 20"], [3, "927 15373 36 35"], [3, "862 15447 25 -8 40 -3 40 -3 39 -2 25 4"], [3, "1231 15204 18 31 0 39 -3 39 -10 38 -18 35 -38 34"], [3, "1324 15174 13 32 -9 50"], [3, "1262 15267 38 -1 39 -8 30 -4"], [3, "1250 15329 38 -7 38 -9 24 13 -2 40 -3 39 5 36"], [3, "1644 15242 37 -1 39 -8 36 -4"], [3, "1634 15165 10 28 -7 40 -8 39 -6 39 23 3 38 -9 39 -6 40 -1 12 28 -8 38 -10 39 -17 35 -32 -10 -14 -10"], [3, "1555 15372 39 2 39 -6 40 -6 39 -5 29 8"], [3, "1960 15182 2 32 -20 34 -22 32 18 15 26 -5"], [3, "1986 15248 -6 34 -26 30 -23 30 33 1 28 -9"], [3, "1897 15406 36 -3 36 -17 32 -17"], [3, "2102 15186 -6 28 -30 24 -23 14"], [3, "2023 15253 14 33 -2 40 -4 39 7 28 42 -31"], [3, "2045 15305 39 -5 37 -14 19 -1"], [3, "2069 15245 16 30 5 39 10 39 17 35 28 29 25 -12 10 -46"], [3, "2318 15220 39 -6 20 17 -20 30"], [3, "2322 15285 49 -12"], [3, "2305 15271 7 35 7 26 39 -6 7 31 -7 39 -17 36 -43 -16"], [3, "2488 15219 -8 31 -37 30"], [3, "2382 15315 39 -4 39 -9 39 -6 32 4"], [3, "2415 15200 15 26 0 39 -1 40 -1 40 -3 39 -4 40 28 -9 21 -18"], [3, "2433 15320 26 28 26 29 33 23 34 4"], [12, "317 15751 27 0 27 -1 27 0 27 0 27 0 26 -1 27 0 27 0 8 19 0 27 0 27 0 26 0 27 0 27 0 27 0 27 -12 17 -27 1 -27 1 -27 1 -26 1 -27 1 -26 1 -27 1 -23 -5 0 -26 0 -27 0 -27 0 -27 0 -28 -1 -27 0 -27 0 -31"], [12, "329 15926 19 -19 19 -19 19 -20 20 10 19 18 21 11 16 -22 16 -21 18 -7 18 21 17 21 10 13"], [12, "382 15803 1 13"], [13, "796 15791 29 -5 37 -9"], [13, "827 15717 13 20 1 29 1 30 2 29 2 30 2 30 -4 24 -33 -13"], [13, "785 15861 25 -10 22 -19 28 -20"], [13, "949 15743 -28 4 -26 14 -16 6"], [13, "862 15808 30 -3 28 -6 30 -6 29 -3 12 3"], [13, "907 15763 13 23 2 30 1 30 2 30 -4 25"], [13, "912 15828 -25 15"], [13, "866 15845 13 24 6 29 6 22"], [13, "888 15870 24 -6"], [13, "936 15826 29 -4 13 19 -5 29 -5 35"], [13, "940 15867 27 -6"], [13, "896 15909 27 -5 29 -5 11 -3"], [13, "1172 15793 -6 28 -17 24 -19 22 -22 21 -32 20"], [13, "1124 15746 28 11 18 23 15 26 16 25 18 24 19 22 26 12 38 10"], [13, "1367 15722 10 27 -1 29 -2 30 -3 30 -4 29 -2 36"], [13, "1385 15730 28 0 30 -3 29 -3 30 -2 17 10 -2 30 -1 29 0 30 0 30 0 29 -4 28 1 12"], [13, "1430 15737 -5 26 -20 22 -13 11"], [13, "1429 15767 29 -7 1 17 -17 24 -24 18 -35 12"], [13, "1421 15778 22 17 24 17 38 8"], [13, "1438 15822 18 15"], [13, "1430 15847 25 27"], [13, "1375 15900 19 -4 29 -2 30 -1 30 -1 17 4"], [13, "1664 15746 15 22 2 29 0 30 -4 30 -11 27 -18 24 -12 9"], [13, "1735 15716 12 24 -1 30 -4 10"], [13, "1693 15801 29 -2 28 -8 25 -5"], [13, "1689 15847 28 -7 29 -8 21 6 0 30 0 30 6 32"], [5, "860 16086 10 16 -1 24 -4 23"], [5, "881 16127 23 -6 17 0"], [5, "832 16156 10 20 5 27"], [5, "847 16160 23 0 24 -5 20 7 -12 22"], [5, "848 16200 21 -6 24 -3 17 3"], [5, "822 16217 -9 23 -10 16"], [5, "846 16219 12 24"], [5, "880 16215 14 27"], [5, "916 16210 18 16 15 25"], [5, "1017 16140 24 -1 24 -7 11 1"], [5, "1050 16082 9 18 -3 24 -1 24 -2 25 -1 24 -2 24 -3 17 -25 -4"], [5, "1002 16207 21 -7 19 -15 20 -14 10 -7"], [5, "1120 16091 20 20"], [5, "1092 16133 -4 22 -2 11"], [5, "1098 16144 22 -7 23 -4 24 2 -12 23"], [5, "1116 16153 1 22 -9 22 -4 20 22 10 20 13 21 22"], [5, "1138 16183 3 22 -12 21 -17 15 -23 9 -14 1"], [5, "1069 16194 24 1 24 -3 24 -2 24 -1 30 5"], [5, "1290 16085 2 19 -13 21 -15 20 -15 18 -24 21"], [5, "1287 16128 24 -4 14 -1"], [5, "1262 16159 24 -3 20 -4"], [5, "1251 16195 24 -2 23 -6 16 -2"], [5, "1277 16162 7 20 -2 24 -3 24 22 -7 11 -6"], [5, "1334 16143 23 0 24 -5 17 5 -4 24 -5 24 -5 24 -7 10"], [5, "1355 16145 3 22 -4 23 -5 24 -6 12"], [5, "1325 16185 24 0 24 -3 11 -1"], [5, "1310 16233 24 1 24 -3 24 -2 24 0 11 4"], [5, "1490 16237 11 16 -8 18 -5 8"], [5, "1588 16128 15 20"], [5, "1642 16117 -11 24"], [5, "1574 16169 23 -2 23 -6 31 -6"], [5, "1610 16088 10 14 0 24 -1 25 -1 24 -1 24 -2 24 -1 32"], [5, "1614 16172 -11 21 -14 20 -21 21"], [5, "1630 16176 11 14"], [5, "1676 16094 11 11 -1 24 0 24 -5 30"], [5, "1690 16144 24 -5 13 -2"], [5, "1649 16191 9 21 4 27"], [5, "1658 16189 23 0 23 -5 11 16 -11 18"], [5, "1669 16228 21 -1 31 -1"], [5, "1806 16121 11 21 1 24 0 24 0 23"], [5, "1816 16123 22 -4 22 1 1 24 2 24 2 24 0 13"], [5, "1825 16143 12 17 0 24 -1 24 -6 23 -17 18 -13 7"], [5, "1853 16217 20 21"], [5, "1903 16093 12 13 1 24 1 24 1 24 -3 17"], [5, "1927 16145 23 -7 17 -4"], [5, "1882 16199 11 18 6 24 4 14"], [5, "1896 16200 22 -2 23 -7 13 14 -11 26"], [5, "1910 16246 20 -7 31 -1"], [5, "2058 16146 24 -1 23 -6 23 -7 24 -4"], [5, "2052 16174 13 20 6 18"], [5, "2063 16176 22 -9 13 12 -8 13"], [5, "2075 16209 21 -8 10 0"], [5, "2044 16244 21 -1 22 -10 21 -11 9 -4"], [5, "2095 16095 18 13 4 24 8 23 8 23 10 22 11 21 16 19 18 15 17 -4 5 -26"], [5, "2161 16159 3 22 -8 23 -12 20 -17 17 -18 13"], [5, "2144 16097 26 17"], [5, "2289 16124 22 2 24 -3 24 -4 24 -3 17 3"], [5, "2336 16088 7 19 -4 24 -7 20"], [5, "2300 16155 9 17 0 24 0 24 3 27"], [5, "2311 16155 23 0 24 -5 13 12 -2 24 -1 24 -5 30"], [5, "2317 16183 22 -7 12 1"], [5, "2318 16207 23 -6 10 0"], [5, "2317 16228 22 -6 13 0"], [5, "2255 16254 23 4 24 -4 24 -2 24 -1 24 -2 24 -1 21 6"], [5, "2481 16136 23 -2 24 -6 14 0"], [5, "2514 16076 10 16 -2 24 -3 25 -1 24 0 24 -1 25 -3 21 -27 -10"], [5, "2467 16196 20 -7 20 -14 20 -13 11 -7"], [5, "2576 16082 23 18"], [5, "2562 16118 23 0 24 -5 21 -2"], [5, "2566 16136 9 13"], [5, "2603 16122 2 20 -10 18"], [5, "2546 16163 23 0 24 -4 24 -3 15 1"], [5, "2574 16171 0 18 -10 22 10 14 22 9 21 12 16 15"], [5, "2605 16180 1 22 -12 21 -19 14 -23 7 -10 1"], [5, "2526 16196 23 1 24 -4 24 -2 25 -2 31 3"], [5, "2717 16156 24 -4 30 -9"], [5, "2740 16097 9 19 -1 24 0 25 1 24 0 24 1 25 -10 10 -16 -8"], [5, "2702 16210 21 -8 19 -14 25 -17"], [5, "2799 16095 4 20 -10 22 -17 24"], [5, "2794 16144 23 -6 23 -8 10 0"], [5, "2759 16202 22 -6 22 -10 22 -11 22 -9 0 20 -9 21 -14 -10"], [5, "2804 16149 7 19 -1 24 -3 25"], [5, "2783 16174 7 21 -2 24 11 20 24 5 24 -1 23 -5 7 -21 0 -19"], [5, "2993 16148 24 -1 23 -6 27 -5"], [5, "2985 16184 24 -2 23 -5 24 -4 28 2"], [5, "3006 16119 10 20 0 25 -4 23 -13 21 -9 8"], [5, "3032 16097 11 18 1 24 1 24 0 24 -1 24 1 19"], [5, "2950 16106 21 19"], [5, "2923 16173 24 -5 20 0 -8 22 9 22 0 14"], [5, "2926 16235 23 -4 23 -3 24 6 23 8 23 6 24 3 23 -6 10 -3"], [5, "3196 16124 24 2 24 -3 24 -3 13 0"], [5, "3200 16143 18 19"], [5, "3271 16135 -7 18 -11 7"], [5, "3170 16181 24 1 24 -2 24 -1 24 -1 24 -1 22 5"], [5, "3232 16092 10 14 0 24 -2 24 -1 25 -1 24 -2 24 -3 24 0 17"], [5, "3232 16184 -15 18 -18 17 -20 13 -17 6"], [5, "3243 16185 14 20 15 19 17 17 23 7 12 2"], [5, "3426 16246 -9 17 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "372 16586 -2 27 -1 28 -1 27 -1 27 -1 28 -1 27 13 14 28 2 27 2 28 2 27 1 28 1 26 2"], [12, "322 16633 27 2 26 1 27 2 27 2 26 1 27 2 12 14 -2 27 -2 27 -2 27 -2 27 -2 27 -1 27"], [13, "830 16620 29 -2 35 -5"], [13, "856 16583 11 24 -6 37"], [13, "799 16655 29 -2 30 -6 29 -5 30 -4 29 -5 20 6"], [13, "849 16661 18 14"], [13, "812 16686 28 -3 29 -6 22 -1"], [13, "857 16689 -17 23 -22 19 -25 11"], [13, "845 16715 0 29 17 4 13 -9"], [13, "905 16700 -25 11"], [13, "866 16703 24 17 11 14"], [13, "895 16573 15 21 3 29 5 29 6 29 9 28 12 27 17 24 24 15 8 -28 3 -11"], [13, "955 16667 2 24 -14 26 -19 23 -21 18"], [13, "936 16588 26 20"], [13, "1134 16558 22 18"], [13, "1205 16544 -1 22 -14 14"], [13, "1073 16604 29 0 29 -6 29 -5 29 -5 30 -4 29 -4 27 3"], [13, "1106 16622 8 26 -1 30 -1 18"], [13, "1120 16627 26 -10 18 11 1 29 -7 26 -17 -6"], [13, "1121 16647 23 -5"], [13, "1122 16668 24 -6"], [13, "1190 16615 8 26 1 25"], [13, "1226 16598 9 26 1 30 -14 15 -10 -5"], [13, "1113 16713 28 0 29 -6 29 -5 29 -4 4 25 -6 30 -17 21 -22 -12"], [13, "1163 16718 -4 24 -19 22 -25 16 -29 12"], [13, "1425 16627 28 0 30 -5 27 -2"], [13, "1418 16568 7 21 -7 30 -6 29 -6 29 17 3 29 -7 30 -3 29 -1 10 20 -7 29 -8 29 -14 26 -23 -7 -11 -8"], [13, "1352 16721 28 2 30 -5 29 -4 29 -2 22 6"], [13, "1648 16589 30 25"], [13, "1610 16657 30 -3 28 -10 24 -4"], [13, "1656 16674 26 7 -7 29 -8 29 -20 14 -11 -12"], [13, "1646 16660 2 25 -12 27 -17 24 -16 17"], [13, "1726 16567 4 24 -12 27 -21 32"], [13, "1724 16624 29 -5 34 -7"], [13, "1708 16665 27 -5 28 -9 27 3 -18 23"], [13, "1741 16672 8 23 0 29 4 22"], [13, "1753 16705 31 -9"], [13, "1709 16702 1 25 -13 26 -25 28"], [13, "1718 16727 22 18 26 16 27 10 38 -1"], [13, "1897 16617 30 0 29 -8 18 0"], [13, "1937 16563 4 25 -11 28 -12 27 -12 27 28 -1 35 -5"], [13, "1939 16638 6 27 -3 30 -3 29 -3 30 1 26"], [13, "1882 16717 26 0 28 -11 36 -14"], [13, "1989 16631 29 -1 29 -7 21 -2"], [13, "1968 16676 29 -1 29 -5 30 -5 37 3"], [13, "2022 16569 9 24 -5 29 -7 29 -8 29 -3 28 29 -6 28 -1 -13 23 -19 28"], [13, "2001 16737 22 20 19 30"], [5, "850 16945 0 20 -13 16"], [5, "855 16967 23 -3 24 -6 9 0"], [5, "873 16920 10 18 -1 24 -4 28"], [5, "835 16998 24 -2 23 -4 24 -3 28 2"], [5, "861 17001 1 21 -15 19 -12 9"], [5, "887 16996 5 20 1 25 17 14 24 -1 7 -18 0 -17"], [5, "798 16924 23 22"], [5, "779 16993 23 -6 15 7 -8 23 10 22 -2 11"], [5, "779 17057 22 -1 24 0 22 8 23 9 23 8 24 4 24 -2 13 -4"], [5, "1020 16972 12 18 7 23 4 14"], [5, "1033 16972 21 -2 24 -4 24 -4 24 -4 10 16 -12 24"], [5, "1051 17019 16 -5 24 -4 24 -4 27 0"], [5, "1071 16920 13 15 0 24 2 25 1 24 1 24 1 24 2 31"], [5, "1247 16933 9 21 0 24 0 25 -1 24 -2 24 -2 24 1 12"], [5, "1257 16938 23 0 23 -4 25 -3 24 -3 17 6 1 21 0 24 1 24 2 25 1 24 0 22 0 21"], [5, "1295 16942 -2 21 -15 19 -12 11"], [5, "1297 16969 24 -6 3 13 -13 21 -18 16 -22 10 -10 3"], [5, "1288 16981 19 13 20 13 23 8 12 -1"], [5, "1308 17014 15 12"], [5, "1301 17034 22 22"], [5, "1256 17078 14 -4 25 -2 24 -2 24 -1 18 3"], [5, "1494 16943 11 18 1 24 -1 24 -5 24 -9 22 -15 19 -12 9"], [5, "1549 16923 10 19 -1 24 -4 10"], [5, "1511 16987 23 -1 24 -6 22 -3"], [5, "1509 17025 23 -5 23 -6 18 4 0 24 -1 25 4 29"], [5, "1819 16936 -23 -2 -21 12 -30 12"], [5, "1725 16951 8 18 -2 24 -5 24 -9 22 -14 20 -23 16"], [5, "1739 16994 23 0 24 -4 23 -3 24 -3 20 5"], [5, "1737 17028 10 20 4 24 2 16"], [5, "1748 17029 22 2 24 -4 23 0 4 20 -13 20"], [5, "1759 17083 23 -6 24 -1 22 3"], [5, "1908 16976 23 -3 23 -7 9 -1"], [5, "1933 16915 10 19 -2 24 -1 24 1 24 0 24 0 24 -6 17 -21 -11"], [5, "1894 17030 21 -7 20 -14 27 -17"], [5, "1995 16915 4 20 -11 22 -18 25"], [5, "1990 16961 23 -5 23 -8 12 0"], [5, "1950 17025 23 -4 22 -10 22 -9 22 -10 2 18 -8 23 -16 -9"], [5, "1999 16972 7 20 -1 24 -3 26"], [5, "1976 16994 7 21 -2 24 9 21 23 7 24 0 24 -3 11 -18 1 -24"], [5, "2253 16922 -23 -1 -22 12 -23 8 -14 3"], [5, "2173 16972 24 -1 23 -6 23 -6 11 0"], [5, "2131 17017 23 -1 24 -5 24 -4 24 -4 23 -3 24 -4 21 -1 12 4"], [5, "2204 16940 12 19 4 24 3 24 2 25 0 24 -4 24 -18 6 -17 -8"], [5, "2353 16988 23 -2 23 -7 23 -4"], [5, "2384 16917 11 13 0 25 -1 24 -1 24 -1 24 -1 25 -3 24 0 15"], [5, "2387 16987 -8 22 -12 20 -21 25"], [5, "2400 17007 18 14"], [5, "2433 16967 24 -1 24 -6 22 -2"], [5, "2421 17004 9 21 -1 24 0 20"], [5, "2435 17006 21 -2 24 -4 24 -3 14 12 -1 24 -3 24 -7 23 -24 -10"], [5, "2459 16968 6 20 -4 24 -11 21 -6 8"], [5, "2466 17022 21 11 6 8"], [5, "2612 17064 11 16 -8 18 -5 8"], [5, "2772 16962 23 1 24 -4 24 -3 18 2"], [5, "2810 16966 -2 20 -14 20 -17 17 -21 16"], [5, "2797 16985 7 23 -2 24 -4 24 1 11"], [5, "2826 17005 20 13 10 16"], [5, "2733 16931 21 19"], [5, "2703 16999 23 -4 15 8 -8 22 7 22 -6 9"], [5, "2701 17062 23 -2 23 -1 23 9 22 9 23 8 24 5 31 -6"], [5, "2967 16914 3 18 -15 19 -11 20 23 -6 26 -3"], [5, "2987 16946 15 26"], [5, "2943 16995 7 21 -2 24 -4 24 -3 18"], [5, "2957 16998 22 -3 13 9 0 24 0 24 0 24 -23 -3"], [5, "2960 17021 22 -2"], [5, "2958 17046 25 -1"], [5, "3065 16926 -7 17 -26 14"], [5, "3026 16915 5 22 -2 24 7 22 24 6 24 -2 1 -23"], [5, "3069 17015 -9 17 -26 12"], [5, "3023 17003 6 21 -3 24 3 24 20 11 24 1 23 -4 2 -32"], [5, "3190 16918 3 19 -12 22 -13 20 -15 19 -14 14"], [5, "3186 16961 22 -8 11 -2"], [5, "3174 16989 23 -5 19 -4"], [5, "3167 17022 23 -4 27 -8"], [5, "3185 16999 7 18 0 24 3 20 25 -18"], [5, "3260 16913 8 19 -1 24 -4 8"], [5, "3237 16942 11 13"], [5, "3298 16922 -6 18 -10 10"], [5, "3235 16971 8 21 -1 24 -1 28"], [5, "3245 16972 23 -4 23 -4 4 22 1 25 -1 28"], [5, "3258 16993 9 19 -2 24 -6 23 -16 17 -23 10"], [5, "3276 17054 19 15 8 16"], [5, "3452 16909 22 19"], [5, "3406 16948 -3 22 -4 19"], [5, "3417 16962 22 -7 24 -5 24 -4 24 -3 5 15 -11 12"], [5, "3427 16987 24 -2 24 -5 12 -1"], [5, "3457 16990 8 19 -2 24 5 18"], [5, "3471 17023 22 -7 10 0"], [5, "3424 17014 1 21 -13 20 -16 18 -8 5"], [5, "3432 17033 16 15 20 14 21 11 22 9 24 0 21 -3"], [5, "3623 16954 21 -5 10 10 -11 21 11 19 0 19 -21 -4"], [5, "3607 16948 11 20 1 24 1 24 1 24 -2 25 -1 28"], [5, "3701 16929 20 14 7 11"], [5, "3661 16992 24 -2 23 -5 24 -4 24 -4 24 3"], [5, "3715 17012 23 1 12 15 -6 23 -7 23 -15 16 -21 -16"], [5, "3704 16992 3 19 -10 22 -13 20 -18 16 -21 14"], [5, "3893 16928 13 11 1 24 1 24 2 25 1 24 -4 22"], [5, "3917 16995 23 -2 29 -5"], [5, "3850 16992 12 19 3 24 7 26"], [5, "3827 17072 23 0 24 -4 24 -3 24 -2 24 -3 24 -2 24 5"], [5, "4072 16943 22 10 6 9"], [5, "4044 17010 23 -5 21 -9 1 21 -1 24 0 24 17 -4 10 -13"], [5, "4123 16948 11 20 5 17"], [5, "4137 16946 21 -4 22 2 -8 20"], [5, "4147 16980 21 -8 16 0"], [5, "4130 17006 24 -3 23 -7 10 0"], [5, "4117 17038 23 -2 24 -6 23 -5 24 -2 10 2"], [5, "4151 17006 8 20 -5 24 -13 20 -24 14"], [5, "4165 17033 15 19 17 17 21 9 16 4"], [5, "4336 16936 -23 4 -21 12 -14 6"], [5, "4263 16999 23 -3 24 -7 28 -4"], [5, "4302 16954 7 16 2 24 1 24 2 25 0 24 5 19"], [5, "4300 16998 -5 23 -12 21 -22 23"], [5, "4314 17010 20 17"], [5, "4375 16920 -2 20 -15 19 -18 17"], [5, "4375 16942 23 -4 -3 21 -14 19 -18 17 -13 6"], [5, "4354 16963 15 9"], [5, "4397 16990 -15 17 -17 18 -16 12"], [5, "4390 17009 24 -6 7 15 -11 22 -13 20 -17 17 -20 14 -26 10"], [5, "4375 17034 17 14"], [5, "4548 17092 -9 17 -20 0 -10 -16 7 -17 19 -3 13 21"], [12, "333 17438 27 2 27 1 27 2 27 1 26 1 27 0 27 1 10 16 -2 26 -1 27 -1 27 -1 26 -1 27 -1 27 -5 23 -27 -2 -26 -1 -27 -1 -26 -1 -27 -1 -26 -1 -27 -2 -5 -20 1 -28 2 -27 1 -28 1 -27 1 -28 1 -27 1 -18"], [12, "330 17509 28 1 27 1 28 1 27 2 28 1 27 1 28 1 11 0"], [12, "331 17576 27 1 27 2 27 1 27 1 27 1 26 1 27 0 11 1"], [12, "408 17442 -1 26 -1 27 -1 27 -1 26 -2 27 -1 27 -2 27 0 11"], [13, "836 17399 3 24 -15 25 -16 25 10 13 23 -4"], [13, "855 17454 -4 25 -19 23 -18 23 21 4 25 -9"], [13, "788 17577 27 -2 26 -14 26 -13"], [13, "939 17408 -3 20 -23 20 -18 12"], [13, "878 17461 11 25 -1 29 -2 30 3 24 24 -17 10 -8"], [13, "907 17498 29 -5 27 -11 16 -2"], [13, "921 17451 13 22 4 30 7 28 13 27 20 22 20 -4 9 -39"], [13, "1082 17427 28 -6 19 10 -13 26"], [13, "1098 17476 26 -12 11 0"], [13, "1076 17464 9 25 5 23 28 -7 13 19 -3 30 -7 29 -23 3 -15 -8"], [13, "1218 17416 -3 24 -26 25"], [13, "1150 17498 29 -4 28 -8 29 -6 28 1"], [13, "1159 17406 14 18 4 29 3 30 2 29 2 30 0 29 16 6 21 -21"], [13, "1189 17498 21 19 22 20 24 18 33 3"], [13, "1413 17405 11 26 0 29 0 19"], [13, "1369 17438 29 -2 18 2"], [13, "1354 17476 27 1 33 -14"], [13, "1493 17412 -13 19 -22 10"], [13, "1453 17395 6 26 -2 30 16 22 30 3 23 -11 0 -22"], [13, "1400 17498 9 26 -3 30 -4 29 -3 19"], [13, "1414 17500 25 -3 29 -1 6 27 2 30 1 29 -12 22 -17 -11"], [13, "1415 17532 38 -5"], [13, "1414 17551 29 -5 13 3"], [13, "1664 17408 13 26 8 32"], [13, "1669 17410 28 -3 30 -5 27 6 -5 26 -11 24"], [13, "1686 17441 28 -8 20 -1"], [13, "1691 17465 26 -7 23 -6"], [13, "1700 17462 19 18"], [13, "1614 17502 29 0 29 -6 29 -4 29 -4 30 -4 29 -3 37 3"], [13, "1666 17517 14 24 5 18"], [13, "1672 17521 29 -2 29 -6 21 10 -14 18"], [13, "1691 17552 27 -7 35 -2"], [13, "1709 17555 10 26 -2 29 -30 -1"], [13, "1670 17574 -13 27 -7 11"], [13, "1743 17567 26 14 19 20"], [6, "2073 17364 26 0 26 -1 26 0 25 -1 26 0 25 0 25 3 24 7 20 14 16 19 10 22 4 25 -1 24 0 25 -1 24 0 24 0 24 -3 24 -9 22 -14 18 -20 15 -23 8 -24 3 -25 0 -25 0 -25 1 -26 0 -25 1 -26 1 -25 -2 -24 -8 -21 -13 -17 -19 -10 -22 -5 -25 0 -24 -1 -25 -1 -25 0 -25 0 -26 3 -24 10 -23 16 -19 21 -13 24 -8 25 -2 26 -1 26 0 26 0 18 -1"], [7, "2102 17397 23 18"], [7, "2078 17442 25 0 26 -5 20 -2"], [7, "2081 17452 11 16"], [7, "2131 17444 -4 23 -9 10"], [7, "2046 17490 25 0 26 -5 26 -5 22 -1"], [7, "2058 17521 25 -2 26 -6 33 -3"], [7, "2106 17491 7 20 -1 27 -2 26 -24 -6"], [7, "2075 17531 -11 32"], [7, "2114 17524 19 13"], [7, "2208 17418 -8 19 -24 12"], [7, "2156 17445 8 22 -2 27 -5 26 -9 24 -18 28"], [7, "2170 17488 22 -6 26 -5 22 2"], [7, "2198 17489 10 13 -1 27 -2 26 -2 26 -1 26"], [8, "2352 17350 21 -21 21 -21 8 -8"], [8, "2372 17420 28 -9 32 -11"], [5, "856 17756 20 12 9 10"], [5, "799 17820 23 -1 24 -5 24 -6 23 -4 24 -4 24 -3 13 4"], [5, "879 17833 23 3 13 15 -5 23 -7 23 -15 13 -24 -12"], [5, "869 17811 1 19 -11 21 -13 20 -17 18 -27 19"], [5, "1015 17816 24 -3 23 -7 20 -3"], [5, "1038 17747 12 13 1 24 0 24 1 24 0 24 0 24 -1 25 1 20"], [5, "1045 17818 -6 22 -13 20 -14 20 -8 10"], [5, "1057 17833 19 14"], [5, "1108 17745 4 21 -10 22 -12 21 -7 8"], [5, "1107 17789 23 -6 12 9 -12 21 -14 20 -16 18 -17 17 -13 9"], [5, "1099 17805 17 11 20 14 21 12 22 7 27 0"], [5, "1091 17873 11 20 6 27"], [5, "1101 17870 22 -2 23 -5 8 19 -10 15"], [5, "1113 17910 22 -6 28 0"], [5, "1267 17905 10 17 -8 18 -5 7"], [5, "1434 17764 9 17 -1 24 -5 24"], [5, "1450 17802 23 -6 18 1"], [5, "1398 17833 9 20 4 27"], [5, "1414 17834 22 1 24 -5 21 6 -13 24"], [5, "1420 17874 21 -5 24 -3 18 3"], [5, "1386 17893 -10 22 -10 17"], [5, "1412 17897 12 25"], [5, "1447 17895 13 27"], [5, "1482 17887 18 17 15 24"], [5, "1596 17780 22 -6 5 15 -5 22 10 21 -24 2"], [5, "1579 17774 10 20 0 24 0 25 0 24 -2 24 -4 23 1 9"], [5, "1643 17807 24 1 23 -6 30 -4"], [5, "1677 17752 4 19 -7 23 -8 23 -10 23 -1 16 24 -3 24 -3 24 2"], [5, "1623 17896 24 0 24 -3 24 -3 24 -2 31 4"], [5, "1681 17825 7 15 -1 24 -1 24 0 24 0 25 2 10"], [5, "1836 17908 11 16 -9 18 -5 8"], [5, "1922 17819 23 -3 23 -7 16 -1"], [5, "1952 17755 12 10 0 24 0 24 1 24 0 25 0 24 -2 24 1 20"], [5, "1955 17823 -6 23 -12 21 -15 18 -8 9"], [5, "1968 17841 16 18"], [5, "1992 17797 24 0 23 -5 24 -7 13 -1"], [5, "2009 17772 11 20 -2 29"], [5, "2042 17755 8 20 -3 23 -5 18"], [5, "1981 17832 24 -1 23 -5 24 -4 24 -4 28 1"], [5, "1993 17848 10 20 5 27"], [5, "2004 17845 22 -2 23 -5 24 0 0 21 -7 27"], [5, "2015 17865 24 -5 14 0"], [5, "2026 17830 8 19 0 24 -3 10"], [5, "2013 17889 22 -5 25 -5"], [5, "2026 17907 -18 13 -26 15"], [5, "2055 17902 20 14 15 20"], [5, "2181 17762 2 19 -12 21 -14 20 16 7 11 -3"], [5, "2205 17799 -4 20 -15 19 -15 19 16 3 22 -6"], [5, "2150 17902 22 -3 21 -13 19 -11"], [5, "2222 17819 23 -2 23 -7 10 0"], [5, "2219 17851 23 -3 23 -6 29 -4"], [5, "2230 17761 14 16 2 24 5 24 6 23 8 23 12 22 14 19 20 12 6 -23 2 -15"], [5, "2284 17849 -4 21 -15 19 -20 14 -25 11"], [5, "2263 17767 22 20"], [5, "2405 17912 11 16 -8 18 -5 7"], [5, "2564 17758 24 17"], [5, "2520 17797 -3 22 -3 19"], [5, "2529 17799 18 0 24 -5 24 -5 24 -4 22 5 -15 24"], [5, "2548 17824 -1 19 -15 19 -8 7"], [5, "2595 17820 21 11 9 10"], [5, "2546 17873 24 0 23 -4 28 -5"], [5, "2577 17875 8 21 -4 13"], [5, "2514 17923 24 0 24 -3 23 -3 24 -3 24 -2 27 4"], [5, "2788 17770 2 19 -15 19 -17 17"], [5, "2727 17822 11 19 2 24 2 24 5 25"], [5, "2739 17827 23 3 24 -3 24 -3 24 -4 17 8 -3 24 -5 24 -4 23 -9 29"], [5, "2750 17867 20 0 24 -3 25 0"], [5, "2755 17905 19 2 24 -2 27 -1"], [5, "2976 17913 10 17 -8 17 -5 8"], [5, "3062 17841 21 1 24 -5 23 -5 14 6 -2 24 -4 24 -7 23 -15 14 -17 -10"], [5, "3098 17778 12 17 -4 24 -4 24 -7 23 -10 22 -13 20 -18 17 -10 5"], [5, "3156 17842 8 18 3 24 3 30"], [5, "3168 17845 23 -2 23 -1 2 21 -6 23 -6 7"], [5, "3175 17902 22 -5 20 2"], [5, "3331 17795 24 2 24 -4 24 -3 11 1"], [5, "3333 17844 24 -1 24 -3 28 1"], [5, "3294 17895 23 3 24 -3 24 -2 24 -1 24 -1 25 0 26 7"], [5, "3592 17787 -22 5 -20 13 -22 11"], [5, "3519 17847 24 -3 22 -8 19 -2"], [5, "3554 17806 7 15 -1 24 0 24 -1 24 -1 24 2 12"], [5, "3555 17848 -9 22 -14 20 -19 23"], [5, "3566 17860 17 12"], [5, "3589 17827 9 19 6 27"], [5, "3601 17829 18 -1 24 -5 23 -4 4 21 -8 11"], [5, "3611 17871 20 -7 24 -5 21 0"], [5, "3622 17771 13 16 -2 24 0 24 0 24 1 25 0 24 0 31"], [5, "3818 17752 24 17"], [5, "3789 17795 23 1 24 -5 23 -6 23 -3"], [5, "3774 17786 8 21 -3 24 -5 24 -7 23 -10 22 -14 20 -8 9"], [5, "3867 17812 -22 3 -21 12 -10 5"], [5, "3798 17827 9 20 -1 24 -3 24 17 1 19 -12"], [5, "3814 17863 24 -3 23 -8 23 -5"], [5, "3830 17826 13 18 6 23 12 21 15 19 19 14 12 -15 3 -16"], [5, "3828 17906 19 19"], [5, "4024 17759 -1 20 -15 19 -17 17 -9 7"], [5, "4017 17793 24 -5 13 8 -13 20 -9 10"], [5, "3995 17839 22 -2 23 -6 24 -7 18 8 -12 28"], [5, "4029 17839 6 21 -5 10"], [5, "3992 17881 17 -5 23 -6 24 -5 23 -1"], [5, "3976 17835 10 20 0 24 3 24 9 22 21 10 24 3 25 -1 23 -3 24 -7 5 -20 -3 -25"], [5, "4218 17907 11 16 -8 18 -5 8"], [5, "4327 17790 22 -7 -1 20 5 21 2 19 -17 -5"], [5, "4312 17787 10 19 3 24 2 24 1 24 -1 24 1 25"], [5, "4393 17810 24 -1 23 -8 14 -2"], [5, "4416 17769 7 17 -5 24 -9 22 -16 20"], [5, "4411 17833 2 24 -2 24 -1 20"], [5, "4414 17838 22 -5 7 20 3 23 2 24 -21 -3"], [5, "4415 17860 17 -4"], [5, "4419 17877 17 -4"], [5, "4363 17807 14 13"], [5, "4352 17863 23 -7 0 20 7 29"], [5, "4356 17908 23 1 23 8 23 7 24 6 24 -4 13 -3"], [5, "4537 17776 10 21 1 25 0 24 -1 24 2 22"], [5, "4551 17780 23 -4 12 12 1 25 1 24 1 24 0 31"], [5, "4554 17832 20 -5"], [5, "4555 17884 23 -6"], [5, "4598 17809 23 1 24 -4 24 -4 24 -4 14 2"], [5, "4656 17748 11 18 0 24 1 24 2 24 1 24 2 25 1 24 -15 1 -19 -8"], [5, "4612 17837 19 14 5 9"], [5, "4749 17840 23 -2 23 -7 24 -5"], [5, "4782 17767 9 19 -1 24 -2 24 -2 25 -3 24 17 -4 22 -18"], [5, "4832 17825 23 0 24 -6 23 -4 3 18 -3 24 -5 24 -8 22 -17 8 -13 -9"], [5, "4855 17831 4 21 -8 22 -13 21 -16 18 -25 18"], [5, "4987 17823 23 -4 23 -7 10 -1"], [5, "5018 17764 10 18 0 25 0 24 1 24 1 25 0 24 -13 5 -15 -6"], [5, "4976 17880 18 -7 19 -15 18 -16 8 -6"], [5, "5079 17762 -1 20 -15 20 -8 7"], [5, "5080 17787 24 -5 -2 17 -12 17"], [5, "5055 17822 10 21 6 17"], [5, "5063 17823 22 -2 23 -6 18 7 -10 29"], [5, "5041 17870 23 -2 24 -4 24 -4 24 -3 16 3"], [5, "5085 17828 6 21 -5 23 -11 22 -18 15 -11 5"], [5, "5090 17866 16 17 16 18 23 7 9 2"], [5, "5257 17920 -10 17 -19 0 -11 -16 8 -17 19 -3 13 21"], [12, "328 18308 27 -2 27 -2 27 -1 27 -2 27 -2 27 -1 27 -2 11 0"], [12, "330 18385 28 -2 27 -1 27 -1 27 -2 27 -2 27 -2 27 -1 11 -1"], [12, "332 18456 27 -1 27 -1 27 -1 27 -1 27 -1 27 -1 27 0 11 -1"], [13, "837 18261 29 2 29 -4 29 -4 27 -1"], [13, "840 18304 14 23 4 29 7 28"], [13, "857 18307 23 1 29 -6 30 -4 16 18 -7 29 -7 32"], [13, "868 18339 30 -4 26 -1"], [13, "894 18312 9 23 -4 33"], [13, "865 18380 28 -6 34 -7"], [13, "807 18355 14 25 -1 30 9 21 29 -7 29 -5 30 -5 30 -2 24 -5"], [13, "973 18341 12 22 -3 30 -3 29 -2 21"], [13, "1066 18331 29 -3 29 -8 24 -4"], [13, "1101 18247 13 18 0 30 0 29 0 30 -1 30 -1 29 -1 40"], [13, "1109 18331 -7 27 -14 26 -17 25 -10 13"], [13, "1116 18348 20 16"], [13, "1234 18266 -27 7 -29 20"], [13, "1152 18290 10 25 -2 30 -4 29 -10 28 -20 33"], [13, "1173 18342 28 -8 26 2 -7 29 -11 27 -20 22 -33 15"], [13, "1171 18353 20 22 18 24 22 20 28 8 13 2"], [13, "1423 18291 28 -3 29 -8 27 -5"], [13, "1412 18231 8 20 -4 29 -5 29 -4 30 16 3 29 -9 29 -7 29 -4 14 18 -5 29 -6 29 -10 28 -24 1 -15 -10"], [13, "1356 18394 28 -1 29 -7 29 -6 29 -6 23 4"], [13, "1657 18235 4 23 -13 27 -15 26 9 13 24 -5"], [13, "1683 18283 -3 25 -17 24 -17 24 20 4 26 -10"], [13, "1620 18416 27 -3 25 -15 26 -15"], [13, "1770 18235 -3 21 -22 21 -18 13"], [13, "1709 18288 12 24 1 30 -1 30 3 25 23 -17 11 -11"], [13, "1737 18333 29 -6 28 -12 17 -3"], [13, "1753 18282 14 22 6 29 9 28 14 26 20 21 22 -1 5 -29 2 -13"], [13, "1934 18261 29 -3 17 11 -17 25"], [13, "1935 18312 27 -9 11 1"], [13, "1923 18300 4 27 3 22 29 -5 9 21 -6 29 -11 27 -24 2 -13 -10"], [13, "2065 18261 -6 23 -30 23"], [13, "1985 18333 29 -1 29 -6 30 -3 27 4"], [13, "2007 18246 11 20 -1 29 -1 30 -2 29 -3 29 -4 30 16 5 22 -19"], [13, "2022 18340 18 21 19 23 23 19 30 5"], [13, "2183 18258 28 -1 29 -5 30 -3 29 -3 38 3"], [13, "2217 18231 15 23 4 18"], [13, "2287 18216 4 24 -9 26"], [13, "2279 18279 -27 2 -38 12"], [13, "2205 18307 25 23"], [13, "2247 18300 15 19"], [13, "2304 18287 -9 22 -16 13"], [13, "2183 18356 29 -1 29 -5 29 -3 30 -4 30 -2 10 5"], [13, "2256 18333 8 22 -1 29 0 30 4 30"], [13, "2253 18360 -17 24 -22 20 -25 15 -11 5"], [13, "2267 18357 19 22 23 19 26 14 35 5"], [13, "2503 18239 23 18 6 10"], [13, "2581 18225 0 22 -25 30"], [13, "2484 18290 15 22 9 29 4 15"], [13, "2499 18290 27 -3 29 -5 28 -4 24 11 -8 28 -7 25"], [13, "2519 18317 30 -5 29 -3"], [13, "2516 18351 29 -6 29 -4 14 -4"], [13, "2449 18386 29 0 29 -5 30 -3 29 -3 30 -3 29 -2 31 5"], [13, "2542 18287 13 10 1 30 1 30 1 30 0 30 1 29 0 12"], [6, "2897 18199 26 -1 27 -1 26 -1 26 -1 25 -1 26 -1 26 1 24 7 20 14 17 19 10 23 4 25 -1 26 0 25 -1 26 -1 26 0 25 -4 25 -9 24 -15 20 -20 15 -23 9 -25 4 -25 0 -25 0 -25 0 -25 0 -25 1 -25 1 -25 -2 -23 -7 -21 -14 -16 -18 -10 -22 -5 -24 -1 -25 0 -25 -1 -25 -1 -25 -1 -26 4 -26 9 -24 16 -20 20 -15 24 -10 25 -4 26 -1 25 -2 26 -1 19 -1"], [7, "2916 18235 23 17"], [7, "2893 18276 26 -2 25 -7 20 -3"], [7, "2897 18285 12 15"], [7, "2942 18275 -4 24 -8 9"], [7, "2859 18329 25 -1 25 -7 26 -7 21 -2"], [7, "2876 18354 25 -3 26 -8 31 -4"], [7, "2919 18322 8 19 0 27 0 26 -24 -6"], [7, "2895 18364 -10 32"], [7, "2929 18360 19 12"], [7, "3016 18250 -7 18 -23 14"], [7, "2972 18278 10 22 -1 27 -4 26 -8 25 -17 27"], [7, "2983 18317 22 -7 25 -7 22 0"], [7, "3012 18321 11 13 0 26 0 26 0 27 0 24"], [8, "3178 18188 21 -21 21 -21 8 -8"], [8, "3198 18258 28 -9 32 -11"], [5, "787 18657 24 1 24 -3 24 -3 24 -2 24 -2 24 -2 20 6"], [5, "859 18598 8 20 -7 24 -11 21 -12 21 -15 20 -17 17 -19 15 -20 11"], [5, "837 18701 2 24 3 24 1 12"], [5, "841 18706 22 -5 24 -5 21 6 -6 23 -9 12"], [5, "847 18753 21 -5 24 -4 18 2"], [5, "1084 18602 12 12 1 25 1 24 1 24 0 24 -3 24"], [5, "1104 18672 23 -6 25 -3"], [5, "1022 18746 24 3 24 -3 24 -3 24 -3 24 -2 25 -1 20 7"], [5, "1318 18586 -4 21 -18 16 -24 14"], [5, "1311 18613 24 -3 16 6 -15 19 -11 9"], [5, "1275 18649 7 20 -2 24 -6 24 -11 21 -22 18"], [5, "1292 18653 23 1 21 -4 24 -4 16 8 -1 25 -1 24 -2 24 -1 24 -19 3 -11 -4"], [5, "1297 18685 24 1 29 -3"], [5, "1291 18711 24 2 24 -4 14 0"], [5, "1320 18653 7 15 -1 24 -3 24 -2 32"], [5, "1490 18589 23 15"], [5, "1471 18626 23 -2 24 -7 19 -3"], [5, "1477 18640 12 14"], [5, "1519 18626 -2 22 -6 9"], [5, "1450 18677 23 -2 23 -6 24 -7 20 -2"], [5, "1462 18700 23 -3 23 -7 30 -5"], [5, "1499 18668 8 18 2 24 0 24 -22 -3"], [5, "1475 18712 -8 31"], [5, "1515 18702 19 11"], [5, "1587 18600 -5 17 -22 13"], [5, "1545 18629 10 20 1 24 -3 24 -6 24 -14 27"], [5, "1564 18666 20 -7 23 -6 21 0"], [5, "1585 18665 10 11 1 24 1 24 1 25 1 24"], [5, "1697 18628 24 -1 24 -5 24 -3 24 -3 29 2"], [5, "1724 18607 12 18 4 15"], [5, "1776 18597 5 20 -7 20"], [5, "1776 18646 -22 2 -30 10"], [5, "1713 18670 20 18"], [5, "1745 18660 13 14"], [5, "1796 18652 -7 18 -12 11"], [5, "1699 18709 23 -1 24 -4 24 -3 24 -4 23 -1 9 3"], [5, "1757 18689 7 17 1 24 1 25 4 24"], [5, "1753 18709 -13 20 -17 17 -28 16"], [5, "1765 18706 16 17 20 15 21 11 29 4"], [5, "1951 18609 23 20"], [5, "2009 18593 0 18 -18 23"], [5, "1938 18647 12 18 8 23 3 9"], [5, "1950 18649 22 -4 24 -5 22 -4 15 12 -7 23 -3 14"], [5, "1965 18669 23 -5 22 -3"], [5, "1962 18693 23 -6 24 -4 8 -4"], [5, "1917 18722 23 0 24 -5 24 -4 23 -3 24 -3 24 -3 17 4"], [5, "1979 18647 10 9 2 24 1 24 1 24 1 24 1 26"], [5, "2164 18741 11 17 -8 17 -5 8"], [5, "2273 18594 4 19 -11 22 -11 21 8 10 19 -4"], [5, "2298 18633 -2 21 -14 19 -13 19 17 2 20 -7"], [5, "2246 18735 22 -3 21 -12 21 -12"], [5, "2367 18594 -2 17 -18 17 -14 10"], [5, "2316 18636 11 19 1 24 1 24 2 22 19 -14 9 -9"], [5, "2340 18672 24 -4 22 -10 14 -2"], [5, "2351 18632 12 17 5 24 8 23 11 21 17 17 18 2 4 -24 2 -12"], [5, "2498 18615 24 -3 14 9 -13 21"], [5, "2502 18652 22 -7 9 0"], [5, "2489 18642 4 22 2 19 24 -5 9 17 -5 23 -8 23 -18 3 -13 -9"], [5, "2606 18616 -4 19 -24 19"], [5, "2543 18675 24 -1 23 -5 25 -3 23 3"], [5, "2561 18601 9 15 0 25 0 24 -1 24 -1 25 -3 24 12 6 19 -16"], [5, "2576 18677 15 17 16 18 18 16 27 5"], [5, "2733 18743 11 17 -8 17 -5 8"], [5, "2888 18624 21 -9 23 -6 -3 23"], [5, "2882 18646 21 -6 23 -5 11 0"], [5, "2872 18616 6 22 0 24 15 14 25 1 23 -5 11 -17 -1 -12"], [5, "2836 18714 23 2 24 -5 24 -4 24 -3 24 -3 24 -3 13 5"], [5, "2927 18683 10 17 0 24 0 24 -14 12 -17 -8"], [5, "2878 18719 18 19"], [5, "3086 18645 8 21 5 21 23 -8 23 -6 24 -5 16 -5"], [5, "3185 18626 7 21 -4 31"], [5, "3126 18593 15 9 1 25 2 24 1 24 2 24 1 25 -4 9"], [5, "3090 18708 12 19 -1 24 21 -5 24 -6 23 -6 27 -2"], [5, "3189 18704 12 19 3 24 2 16"], [5, "3304 18748 11 16 -8 18 -5 7"], [5, "3462 18608 -1 21 -16 18 -17 17 -13 9"], [5, "3457 18639 23 -6 24 0 -10 20 -14 20 -18 17 -19 14 -22 12 -23 5"], [5, "3454 18653 20 12 19 15 19 15 22 11 23 1 19 -1"], [5, "3425 18716 11 19 2 24 5 18"], [5, "3441 18720 23 0 24 -4 24 1 5 18 -5 23 -13 15"], [5, "3453 18748 24 -3 21 0"], [5, "3468 18723 5 22 -4 22"], [5, "3451 18772 22 -3 26 -2"], [5, "3653 18613 4 20 -13 21 -14 19 -17 18 -8 7"], [5, "3641 18670 4 23 -1 24 -3 24 1 21"], [5, "3687 18634 1 21 -11 21 -18 20"], [5, "3705 18606 18 15 13 20 14 20 19 14 24 5 9 2"], [5, "3673 18705 21 -1 24 -5 22 -5 5 20 -4 24 -7 23 -19 2 -10 -7"], [5, "3693 18708 1 20 -13 20 -15 19 -7 5"], [5, "3865 18641 23 -2 30 -5"], [5, "3886 18607 9 18 -2 24 -4 22"], [5, "3835 18683 23 1 23 -7 23 -6 24 -5 9 1"], [5, "3944 18627 -18 12 -13 20 -15 20 -15 18 -16 18 -17 17 -22 16"], [5, "3871 18702 6 22 -1 24 0 17"], [5, "3881 18706 23 -8 13 12 0 24 -2 24 1 10"], [5, "3884 18732 21 -5"], [5, "3883 18753 25 -3"], [5, "3961 18646 20 -10 4 15 -11 21 12 18 13 20 -4 22 -24 -10"], [5, "3947 18637 9 12 0 24 0 24 0 24 0 24 0 24 0 22"], [5, "4101 18651 24 -1 24 -5 23 -6 23 -6 11 0"], [5, "4148 18598 8 17 -9 23 -11 22 -11 21 -14 20 -15 19 -18 16 -17 11"], [5, "4104 18689 8 21 0 24 -2 25 1 22"], [5, "4140 18711 23 -1 24 -7 25 -4"], [5, "4166 18668 10 15 0 25 0 24 -4 17"], [5, "4126 18759 23 -1 24 -4 24 -3 24 -3 14 4"], [5, "4380 18610 26 18"], [5, "4362 18656 23 -1 24 -6 23 -6 15 0"], [5, "4410 18655 4 19 -8 23 -14 19 -20 12 -9 3"], [5, "4372 18683 21 13 20 14 19 15 11 16"], [5, "4313 18614 21 13 5 8"], [5, "4291 18675 24 -4 20 1 -7 23 8 22 0 17"], [5, "4294 18747 23 -2 23 -3 24 7 22 8 23 7 24 5 24 -3 12 -4"], [5, "4540 18627 14 18 6 24 9 25"], [5, "4552 18630 22 0 23 -4 24 -5 23 1 2 22 -6 23 -5 25"], [5, "4575 18659 24 -5 23 -2"], [5, "4573 18684 19 -1 24 -4 9 -2"], [5, "4585 18632 11 17 1 25 1 24 1 24 -3 29"], [5, "4565 18722 24 0 24 -5 27 -4"], [5, "4524 18765 23 1 24 -5 24 -3 24 -4 24 -3 24 -2 26 4"], [5, "4790 18767 -9 17 -19 1 -11 -16 8 -18 19 -2 13 21"], [14, "289 14930 29 2 30 2 29 2 29 3 29 2 30 1 29 2 30 0 30 0 30 0 30 -2 31 -1 30 -2 30 -1 30 -1 29 -1 29 0 29 0 29 0 28 0 28 0 28 0 28 -1 29 -1 28 -2 30 -1 29 -2 31 -2 30 -2 31 -1 31 -1 32 0 31 1 31 1 31 2 31 2 31 2 30 2 30 1 30 1 30 1 30 1 30 0 30 -1 31 0 31 0 31 1 32 0 31 1 32 1 31 2 31 1 31 1 31 1 30 0 29 -1 30 -1 28 -1 29 -2 28 -3 28 -2 28 -2 29 -2 29 -2 29 0 29 -1 30 1 30 0 30 1 30 0 30 1 30 0 30 -1 30 0 29 -1 29 -1 29 0 29 0 29 0 29 1 30 1 29 2 31 2 30 3 31 2 32 2 32 2 32 1 32 0 32 0 31 0 32 -1 31 -1 31 -2 30 -1 30 0 30 -1 29 0 30 0 29 0 30 1 29 0 30 -1 31 -1 30 -1 31 -2 30 -2 31 -2 30 -2 30 -2 30 -1 29 -1 29 0 28 1 28 1 28 2 28 1 28 2 29 2 28 1 29 1 29 1 30 0 31 0 30 0 31 0 31 0 31 0 31 1 31 2 31 1 30 2 30 1 30 2 30 0 30 1 30 -1 30 -1 30 -2 31 -2 31 -2 31 -2 32 -2 31 -2 32 -1 32 -1 31 0 32 0 31 1 30 0 30 0 29 0 29 0 29 -1 29 -1 28 -1 28 -1 29 0 29 -1 29 1 29 1 30 1 30 2 30 2 30 3 30 2 30 2 30 2 29 1 29 0 29 0 29 0 29 -1 28 -1 29 -1 29 -1 30 0 29 0 31 0 31 1 31 0 31 0 32 0 32 0 32 -1 32 -2 31 -2 32 -2 30 2 30 3 27 11 27 12 22 19 21 22 15 25 13 28 8 30 5 32 3 31 0 31 1 31 1 31 1 30 0 30 1 30 -1 30 0 30 -1 31 -1 30 -2 32 -2 31 -2 32 -2 32 -2 32 -2 31 -1 31 -1 30 0 30 0 28 0 29 0 28 1 28 1 28 1 28 0 28 1 30 0 29 0 30 0 30 -1 30 0 30 0 30 0 30 0 29 0 29 1 29 2 29 1 28 2 30 2 29 2 31 2 31 1 31 1 32 1 33 0 32 0 32 0 32 -1 32 -1 31 -2 30 -1 30 -1 30 -1 29 -1 29 -1 30 0 30 0 30 0 30 0 31 0 30 0 31 0 30 -1 30 -1 29 -1 29 -1 28 -2 28 -2 28 -1 27 -1 28 -1 28 -1 29 0 29 1 30 0 31 2 31 1 31 2 32 2 31 1 31 2 30 1 31 1 29 1 30 0 30 0 30 0 30 0 31 0 31 0 32 0 32 0 32 1 32 1 32 1 31 1 31 1 30 1 30 1 28 0 29 0 28 -1 28 -1 28 -2 29 -1 29 -2 29 -2 30 -2 30 -2 30 -2 30 -1 30 0 29 -1 30 0 29 0 28 1 29 1 28 0 29 0 29 1 30 0 30 -5 31 -5 31 -12 29 -14 29 -19 26 -22 23 -24 19 -26 15 -28 10 -28 5 -29 2 -28 0 -28 0 -28 -1 -28 0 -28 0 -29 1 -29 0 -29 1 -30 1 -30 1 -30 0 -31 0 -31 -1 -31 -1 -31 -2 -31 -2 -31 -3 -30 -2 -30 -2 -30 -2 -30 -1 -30 -1 -30 0 -30 1 -30 1 -31 1 -31 1 -31 0 -32 1 -31 0 -32 0 -32 0 -31 -1 -32 0 -31 0 -30 1 -30 1 -30 1 -29 2 -28 2 -29 2 -28 2 -29 2 -28 2 -29 0 -29 1 -30 -1 -29 -1 -30 -1 -30 -2 -31 -2 -30 -1 -29 -1 -30 -1 -30 0 -29 -1 -29 1 -28 0 -29 0 -29 -1 -28 0 -29 -2 -30 -1 -30 -2 -30 -2 -31 -1 -31 -2 -31 -1 -32 0 -32 0 -32 2 -32 1 -31 2 -32 2 -31 2 -30 2 -30 2 -30 1 -30 1 -30 0 -29 0 -30 -1 -30 0 -30 0 -31 0 -31 1 -30 1 -31 1 -31 1 -31 1 -30 1 -30 0 -29 0 -29 -1 -29 -1 -28 -2 -29 -2 -28 -3 -27 -2 -29 -2 -28 -2 -29 -1 -29 0 -29 0 -30 0 -30 1 -31 0 -30 1 -31 1 -31 0 -31 -1 -30 0 -30 -1 -30 0 -30 0 -30 0 -29 0 -30 1 -30 2 -30 2 -30 2 -31 3 -32 2 -31 2 -32 1 -32 1 -32 0 -32 0 -31 -1 -32 -2 -30 -1 -31 -1 -30 -1 -29 -1 -29 -1 -29 0 -29 0 -28 0 -29 1 -29 -1 -29 0 -30 -1 -30 -2 -30 -1 -30 -2 -30 -2 -30 -2 -30 -2 -29 -1 -30 0 -29 0 -28 1 -29 2 -28 2 -29 2 -28 2 -29 1 -29 2 -29 0 -30 1 -31 0 -31 0 -31 0 -31 0 -32 0 -32 1 -32 1 -31 1 -31 1 -31 2 -31 1 -30 1 -30 0 -30 0 -30 -1 -30 -1 -30 -2 -30 -3 -30 -2 -31 -2 -31 -2 -31 -2 -31 -1 -31 0 -31 0 -31 0 -30 1 -30 -2 -29 -4 -27 -7 -26 -14 -23 -16 -20 -22 -18 -23 -11 -28 -12 -27 -3 -30 -3 -29 0 -28 1 -29 0 -27 -1 -28 0 -28 -1 -27 0 -29 0 -28 -1 -29 0 -30 1 -31 0 -31 1 -31 0 -31 1 -31 0 -30 0 -31 0 -30 -1 -30 -1 -29 -1 -30 -2 -30 -2 -30 -2 -31 -2 -31 -2 -32 -1 -32 -2 -32 0 -32 0 -32 0 -32 0 -31 1 -30 1 -30 1 -29 1 -28 1 -29 0 -28 1 -28 0 -29 0 -29 0 -30 0 -29 -1 -30 0 -30 1 -30 0 -30 1 -30 2 -29 1 -28 2 -29 2 -28 1 -28 2 -29 1 -29 1 -30 1 -30 0 -31 -1 -31 -1 -32 -1 -32 -1 -33 -2 -32 -1 -31 -2 -32 -1 -30 -1 -31 0 -30 -1 -29 0 -30 0 -30 0 -30 1 -30 -1 -31 0 -31 -1 -31 0 -31 -1 -31 -2 -30 -1 -30 -2 -30 -1 -28 -1 -29 0 -27 -1 -28 1 -27 0 -28 2 -29 1 -28 2 -30 2 -30 2 -30 1 -31 2 -30 1 -31 1 -31 1 -30 0 -30 0 -30 -1 -29 0 -30 0 -29 0 -30 0 -31 0 -31 1 -31 0 -32 1 -32 1 -33 1 -32 0 -32 1 -31 0 -31 -1 -31 -1 -29 -1 -29 -2 -29 -1 -29 -3 -28 -2 -29 -2 -29 -1 -29 -2 -30 1 -30 4 -30 6 -29 14 -27 14 -26 22 -20 22 -20 28 -12 27 -12 30 -3 29 -3 30 -1 30 0 30 -1 15 -1"], [9, "470 19681 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "408 19527 0 31 0 31 0 30 0 31 0 30 0 17"], [10, "338 19627 21 21 21 22 21 22 24 -12 21 -21 22 -21 10 -10"], [10, "299 19772 30 -1 30 0 31 -1 30 0 30 0 29 0 30 0 12 0"], [11, "720 19797 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "892 19532 34 -14 38 -10 12 27 -13 12"], [3, "888 19574 34 -9 39 -8 22 0"], [3, "871 19521 11 35 -2 39 22 29 39 2 39 -7 29 -20 -3 -33"], [3, "802 19694 38 3 39 -8 39 -7 39 -6 39 -6 40 -5 36 8"], [3, "960 19631 17 29 1 40 0 40 -15 30 -37 -16"], [3, "882 19702 31 31"], [3, "1227 19575 13 34 3 39 38 -10 38 -10 39 -7 38 -11"], [3, "1402 19554 12 33 -8 39 -1 17"], [3, "1299 19498 25 15 1 39 2 40 2 39 2 39 1 39 -7 30"], [3, "1231 19695 20 31 -3 40 32 0 38 -11 39 -8 39 -6 17 2"], [3, "1406 19683 19 32 5 39 3 31"], [3, "1589 19742 18 26 -13 29 -8 13"], [3, "1843 19500 1 32 -24 32 -26 29 -21 17"], [3, "1845 19550 37 -11 39 -4 -13 33 -21 33 -26 29 -30 26 -34 20 -40 13"], [3, "1829 19576 35 16 32 23 34 20 36 16 39 -1 32 -5"], [3, "1795 19680 20 29 6 39 9 30"], [3, "1819 19684 38 -2 39 -8 39 -3 12 29 -6 39 -20 28"], [3, "1849 19730 39 -8 34 -2"], [3, "1870 19676 10 36 -3 38"], [3, "1839 19766 35 -8 43 -6"], [3, "2167 19519 6 32 -20 35 -23 33 -36 38"], [3, "2147 19615 8 38 -1 40 -3 39 2 28"], [3, "2220 19551 3 35 -17 35 -27 31"], [3, "2248 19506 30 23 22 33 25 30 34 19 44 6"], [3, "2206 19661 36 -3 38 -11 33 -8 6 35 -5 39 -13 38 -41 -12"], [3, "2234 19663 2 33 -20 34 -33 38"], [3, "2577 19574 37 0 39 -8 35 -2"], [3, "2561 19495 9 28 -8 39 -8 39 -7 38 25 2 39 -8 40 -5 39 1 9 30 -9 38 -10 38 -21 32 -41 -24"], [3, "2484 19694 38 2 39 -6 39 -5 39 -4 26 9"], [3, "2865 19535 17 34 3 39 -1 40 -2 39 -3 40 -6 52"], [3, "2887 19544 27 1 39 -8 39 -9 39 -8 27 14 1 38 3 39 4 40 3 40 2 39 -1 40 -32 4 -25 -9"], [3, "2919 19600 38 -2 50 -9"], [3, "2920 19647 15 33 8 38"], [3, "2940 19654 37 -13 31 10 -15 33"], [3, "2947 19708 37 -10 25 2"], [3, "3336 19505 13 31 -3 39 -8 28"], [3, "3358 19550 38 -8 32 -3"], [3, "3270 19541 18 33 -4 33"], [3, "3214 19626 38 -1 39 -7 39 -6 40 -5 39 -5 40 -4 33 5"], [3, "3336 19620 11 31 -4 39 -3 31"], [3, "3289 19636 -12 38 -12 23"], [3, "3407 19629 -5 35 -21 33 -26 29 -31 25 -34 20 -36 16 -15 5"], [12, "433 20084 0 28 0 27 0 28 0 28 0 27 -1 15"], [12, "370 20168 19 19 20 19 19 20 21 -10 19 -19 19 -18 9 -9"], [12, "333 20296 27 0 27 -1 27 0 27 -1 27 0 27 -1 26 0 11 -1"], [13, "852 20089 25 -10 29 -8 12 20 -11 11"], [13, "852 20115 25 -7 30 -5 18 0"], [13, "837 20077 10 26 0 29 14 24 30 3 29 -3 27 -10 -3 -31"], [13, "789 20204 29 3 29 -6 29 -5 29 -4 30 -3 30 -4 32 7"], [13, "914 20167 15 22 1 29 1 30 -7 27 -32 -14"], [13, "847 20214 25 25"], [13, "1096 20101 7 26 -1 29 28 -6 29 -6 30 -5 32 -7"], [13, "1229 20091 7 25 -10 29 -2 13"], [13, "1160 20043 18 12 -2 30 -1 30 -2 29 -2 30 -2 30 -8 23"], [13, "1096 20189 12 25 -5 29 23 1 29 -7 29 -5 30 -3 16 1"], [13, "1225 20185 12 24 1 30 1 23"], [13, "1417 20057 -3 27 -2 27 -3 27 -2 27 -3 27 -3 27 -2 27 -1 11"], [13, "1415 20058 27 -1 27 0 28 0 26 6 18 19 4 26 -7 26 -18 19 -25 8 -27 2 -27 0 -34 -1"], [13, "1595 20060 -3 27 -3 27 -2 27 -3 26 -3 27 -3 27 -3 26 -1 12"], [13, "1594 20061 14 24 13 23 13 24 13 23 14 24 13 23 13 24 14 23 6 12"], [13, "1727 20061 -3 27 -3 27 -3 27 -2 27 -3 26 -3 27 -3 27 -1 11"], [13, "1915 20103 -11 -25 -19 -19 -26 -5 -27 2 -23 14 -19 19 -14 23 -10 25 -5 27 0 27 6 26 14 23 22 16 27 1 26 -5 22 -17 17 -20 7 -36"], [13, "1855 20180 27 0 20 0"], [13, "2156 20059 -27 3 -26 14 -37 15"], [13, "2047 20137 28 -1 29 -7 29 -7 31 -3"], [13, "2108 20086 13 4 -1 30 0 29 -1 30 -1 29 -1 30 -2 33"], [13, "2112 20134 -9 28 -18 24 -19 22 -21 19"], [13, "2126 20161 29 20"], [13, "2166 20134 11 20 5 29 5 33"], [13, "2188 20144 24 -8 28 -7 10 22 -13 30"], [13, "2189 20200 26 -9 36 -1"], [13, "2404 20049 -3 27 -3 27 -3 27 -2 27 -3 27 -3 26 -2 27 -2 12"], [13, "2403 20049 27 0 27 0 27 0 26 7 18 19 5 26 -8 26 -18 19 -25 9 -27 1 -27 -1 -34 0"], [13, "2587 20053 -4 26 -4 27 -4 26 -3 27 -4 26 -4 27 -4 27 -1 13"], [13, "2587 20052 27 -1 27 0 27 3 22 16 13 23 7 27 -1 27 -5 26 -10 25 -14 23 -19 19 -25 11 -27 2 -27 0 -22 -1"], [13, "2763 20047 -4 27 -3 26 -4 27 -4 26 -4 27 -3 27 -4 26 -2 13"], [13, "2763 20048 27 0 27 0 27 0 26 0 16 0"], [13, "2749 20142 27 0 27 0 22 0"], [6, "3112 20019 25 0 25 0 25 1 26 1 25 0 25 0 26 3 24 7 21 13 17 18 12 22 4 24 1 23 0 24 0 24 0 24 0 24 -4 24 -9 22 -15 20 -21 15 -24 9 -26 4 -26 1 -25 0 -26 1 -26 0 -26 0 -25 0 -25 -2 -23 -9 -20 -15 -16 -19 -9 -23 -3 -25 0 -25 0 -25 0 -24 0 -25 0 -24 3 -23 9 -22 15 -18 20 -13 23 -7 24 -3 25 0 25 -1 25 -1 18 -1"], [7, "3139 20061 23 16"], [7, "3119 20101 25 -3 25 -7 17 -3"], [7, "3123 20114 12 15"], [7, "3168 20105 -3 23 -7 9"], [7, "3090 20155 25 -2 25 -7 26 -7 18 -1"], [7, "3107 20176 25 -4 25 -8 29 -4"], [7, "3149 20145 8 20 1 26 -2 24 -21 -5"], [7, "3120 20188 -9 31"], [7, "3160 20184 19 11"], [7, "3240 20072 -7 19 -22 12"], [7, "3193 20107 10 22 0 26 -3 26 -8 25 -13 24"], [7, "3212 20140 22 -7 26 -7 19 0"], [7, "3236 20143 10 13 1 27 1 26 0 26 0 20"], [8, "3391 20006 22 -21 21 -21 7 -8"], [8, "3411 20076 29 -9 31 -11"], [5, "794 20437 23 4 24 -4 24 -2 24 -3 24 -1 24 -2 27 7"], [5, "821 20470 9 21 4 25"], [5, "828 20471 23 -1 20 6 -13 22"], [5, "837 20511 22 -6 16 2"], [5, "901 20439 9 13 0 24 -1 25 -1 24 0 24 -3 24 -20 -5 -10 -7"], [5, "1080 20448 -1 20 -15 17"], [5, "1087 20472 23 -3 23 -6 12 -1"], [5, "1108 20421 9 18 -2 24 -7 29"], [5, "1063 20505 24 -2 23 -4 24 -3 32 1"], [5, "1091 20506 0 21 -15 19 -15 11"], [5, "1116 20502 4 19 -2 24 16 16 23 -1 11 -17 0 -20"], [5, "1031 20433 22 21"], [5, "1002 20495 23 -6 17 6 -10 22 8 22 -3 14"], [5, "998 20567 23 -2 23 0 23 8 22 9 23 8 24 4 24 -2 17 -4"], [5, "1247 20456 24 0 24 -4 24 -3 24 -3 24 -2 10 4"], [5, "1273 20430 13 18 6 26"], [5, "1328 20413 6 19 -6 24 -5 16"], [5, "1259 20479 19 17"], [5, "1247 20505 16 16"], [5, "1261 20582 1 -22 12 -21 10 -16"], [5, "1315 20493 21 -1 17 5 -4 23 -17 6 -8 -5"], [5, "1297 20485 9 20 0 24 3 24 13 19 24 3 24 -1 20 -9 -2 -30"], [5, "1470 20432 10 20 2 24 1 24 1 24 -1 25 0 24 2 8"], [5, "1482 20438 23 0 24 -5 24 -4 24 -4 18 5 4 22 2 24 2 24 3 24 4 24 -1 22 2 15"], [5, "1505 20467 23 -2 23 -7 17 -2"], [5, "1508 20489 24 -1 23 -6 13 -2"], [5, "1498 20515 23 -4 23 -6 24 -3 16 11 -7 23 -18 -3"], [5, "1527 20439 8 10 2 24 2 24 2 24 1 24 1 12"], [5, "1492 20578 16 -5 24 -3 24 -3 24 -2 18 -1"], [5, "1714 20567 11 16 -8 18 -5 7"], [5, "1818 20426 20 13 4 8"], [5, "1800 20474 21 19"], [5, "1813 20582 -1 -21 12 -21 11 -21 8 -14"], [5, "1869 20440 24 0 24 -6 22 -2"], [5, "1874 20463 24 -1 24 -6 14 0"], [5, "1895 20406 9 17 -2 24 -2 25 -3 8"], [5, "1844 20491 23 -1 24 -4 24 -4 24 -4 24 -2 11 4"], [5, "1872 20501 6 22 -2 24 -4 24 -3 16"], [5, "1881 20509 22 -3 24 -3 2 23 0 24 0 24 -6 22 -20 -8"], [5, "1881 20531 28 -4"], [5, "1876 20556 30 -4"], [5, "2025 20448 6 23 0 24 -2 24 -3 24 1 14"], [5, "2036 20452 23 -4 2 23 -1 24 0 24 -1 24 -1 14"], [5, "2038 20502 14 -5"], [5, "2032 20550 20 -7"], [5, "2073 20484 23 -5 24 -7"], [5, "2095 20416 10 16 0 24 -1 25 -1 24 -2 24 -2 24 -3 24 1 13"], [5, "2098 20485 -8 23 -13 20 -11 14"], [5, "2108 20501 15 11"], [5, "2184 20447 -21 7 -23 12"], [5, "2128 20466 9 20 -1 25 -6 23 -14 20 -8 5"], [5, "2143 20497 20 -6 23 -6 14 2"], [5, "2160 20497 8 9 -1 24 0 24 -1 24 0 25"], [5, "2322 20410 22 16"], [5, "2288 20451 24 2 24 -6 24 -5 24 -3"], [5, "2277 20442 9 20 -2 24 -3 24 -6 24 -8 22 -13 21 -9 11"], [5, "2293 20486 24 -3 23 -5 24 -4 32 0"], [5, "2314 20463 9 20 3 31"], [5, "2352 20454 7 20 -6 23"], [5, "2331 20508 22 -8 12 2"], [5, "2311 20528 24 -2 23 -3 -4 21 -13 20 -19 14 -23 8 -15 2"], [5, "2314 20541 21 10 19 15 21 12 23 9 24 -1 11 0"], [5, "2563 20427 -22 4 -21 10 -27 10"], [5, "2478 20487 22 0 24 -6 23 -5 20 -1"], [5, "2523 20445 9 4 0 24 -1 25 -1 24 -1 24 -1 25 -1 18"], [5, "2525 20485 -9 23 -15 19 -16 18 -14 12"], [5, "2539 20506 22 15"], [5, "2567 20481 9 16 3 24 3 23"], [5, "2585 20489 20 -6 23 -4 4 19 -9 20"], [5, "2588 20533 21 -7 27 0"], [5, "2760 20432 8 20 0 25 0 15"], [5, "2725 20463 24 -1 14 0"], [5, "2712 20491 23 -1 27 -13"], [5, "2832 20437 -11 15 -18 10"], [5, "2796 20420 4 22 -1 25 13 17 24 2 20 -9 0 -19"], [5, "2751 20503 7 22 -2 24 -3 24 -3 16"], [5, "2764 20508 21 -2 23 -2 5 21 1 24 1 24 -9 20 -15 -8"], [5, "2765 20535 31 -5"], [5, "2764 20556 23 -5 11 1"], [5, "2979 20432 11 21 5 26"], [5, "2987 20434 23 -1 24 -3 21 7 -5 20 -9 18"], [5, "2996 20453 23 -5 16 0"], [5, "3000 20472 21 -4 19 -4"], [5, "3005 20475 16 16"], [5, "2935 20506 23 0 24 -3 24 -3 25 -2 24 -2 24 -2 28 5"], [5, "2979 20518 12 20 3 15"], [5, "2986 20517 24 0 23 -4 17 10 -12 13"], [5, "2997 20549 23 -4 28 -1"], [5, "3013 20550 7 21 -2 24 -24 -2"], [5, "2978 20559 -11 22 -6 8"], [5, "3040 20560 21 12 15 17"], [5, "3182 20567 11 16 -8 18 -5 8"], [5, "3299 20494 23 0 24 -4 24 -3 24 -3 30 4"], [5, "3346 20421 13 16 -3 24 -4 24 -6 24 -9 22 -14 20 -19 15 -27 12"], [5, "3353 20499 10 22 14 20 14 19 18 16 23 6 12 3"], [5, "3512 20424 8 22 -1 24 -1 24 -2 25 -3 24 -2 30"], [5, "3527 20429 23 1 24 -2 24 -2 24 -1 14 9 -1 24 -1 24 0 24 1 24 1 24 -4 23 1 10"], [5, "3560 20439 -4 20 -16 18 -10 8"], [5, "3564 20465 24 -5 0 14 -14 20 -19 14 -28 8"], [5, "3555 20474 18 14 19 14 23 7 9 0"], [5, "3572 20509 15 12"], [5, "3565 20530 20 22"], [5, "3519 20568 16 -3 24 -1 24 0 24 0 14 3"], [5, "3714 20520 22 -4 22 -11 22 -10 22 -11 21 -11 19 -4 -5 24 -7 23 -18 6 -7 -5"], [5, "3787 20417 10 20 -2 24 -1 24 -3 24 -3 27"], [5, "3748 20469 11 19 -2 24 1 24 10 21 23 7 24 2 24 0 24 -3 16 -12 0 -24 0 -9"], [5, "3957 20456 23 1 24 -5 24 -5 23 -4 24 -3 20 6"], [5, "4032 20453 2 20 -13 21 -16 19 -16 17 -20 15 -24 16"], [5, "4009 20480 10 20 2 24 0 25 0 24 1 20"], [5, "4045 20506 21 12 20 14 11 16"], [5, "4244 20413 4 21 -12 21 -14 19 -16 19 -19 15 -17 12"], [5, "4258 20436 14 18 17 16 19 16 20 12 24 5 10 2"], [5, "4224 20497 24 0 23 -5 11 0"], [5, "4196 20528 24 0 23 -4 24 -3 24 -3 28 4"], [5, "4257 20534 -17 15 -15 19 14 6 24 -5 29 -4"], [5, "4282 20546 18 16 14 24"], [5, "4401 20457 14 20"], [5, "4459 20455 -20 16"], [5, "4388 20497 23 -2 23 -6 19 -2"], [5, "4418 20412 11 14 0 25 -1 24 0 24 -1 24 -2 24 -2 24 0 15"], [5, "4422 20499 -9 22 -13 20 -17 20"], [5, "4431 20516 13 12"], [5, "4453 20478 23 -2 24 -7 8 1"], [5, "4478 20416 8 16 -3 25 -3 24 -7 24"], [5, "4452 20509 9 21 3 17"], [5, "4461 20512 22 -4 10 14 -7 10"], [5, "4465 20543 30 -4"], [5, "4515 20449 9 20 -1 24 -3 24 -6 24 -12 21 -23 22"], [5, "4524 20448 22 -3 10 10 0 24 0 24 0 24 0 24 -2 23 -25 -4"], [5, "4529 20487 16 -3"], [5, "4523 20519 20 -4"], [5, "4669 20577 -9 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "431 20922 25 10 26 11 25 10 23 12 0 27 0 27 -1 27 -6 26 -13 23 -18 20 -22 16 -25 11 -27 4 -25 -10 -23 -14 -19 -19 -15 -22 -8 -26 -1 -27 1 -27 1 -27 13 -19 26 -10 26 -10 26 -10 12 -4"], [12, "393 21032 18 20 20 -9 19 -19 16 -16"], [13, "861 20861 27 12 10 10"], [13, "814 20912 -2 27 -3 24"], [13, "826 20917 28 -4 28 -7 29 -6 30 -6 13 15 -14 17"], [13, "848 20961 28 -5 37 -9"], [13, "820 21000 29 -3 29 -8 28 -8 36 -3"], [13, "858 21003 -1 25 -17 24 -22 19 -24 13"], [13, "892 20996 12 22 -1 30 11 27 28 6 30 -2 28 -7 0 -28 -2 -20"], [13, "1085 20925 30 -4 32 -8"], [13, "1074 20952 17 34"], [13, "1085 20950 27 -2 28 -8 2 22"], [13, "1099 20983 28 -9 31 -3"], [13, "1104 20890 13 18 1 30 1 30 2 30 3 18"], [13, "1114 20979 -17 24 -22 19 -10 5"], [13, "1131 20987 21 14"], [13, "1190 20889 5 25 -12 27 -13 21"], [13, "1189 20936 28 -6 28 -6"], [13, "1211 20935 2 25 -15 24 -30 16"], [13, "1174 20952 24 16 23 18 27 13 34 2"], [13, "1128 21026 29 0 29 -7 23 -2"], [13, "1163 21028 10 23 -2 36"], [13, "1181 21061 28 -9 12 0"], [13, "1119 21054 15 23 7 18"], [13, "1083 21108 29 0 29 -6 29 -4 30 -4 29 -3 30 3"], [13, "1418 20884 0 24 -18 23 -21 22 -16 11"], [13, "1420 20917 29 -7 29 0 -10 24 -16 25 -21 21 -24 19 -26 14 -31 8"], [13, "1411 20939 26 13 23 19 24 17 26 14 29 4 30 -3"], [13, "1385 21019 15 22 4 29 7 24"], [13, "1400 21020 28 -1 30 -4 29 -1 10 21 -5 29 -16 22"], [13, "1418 21057 30 -4 25 0"], [13, "1441 21028 8 27 -4 29"], [13, "1416 21095 26 -5 34 -3"], [13, "1656 20891 6 24 -15 26 -16 25 -19 23 -13 12"], [13, "1645 20963 6 28 0 30 -2 29 1 30"], [13, "1700 20915 3 26 -12 27 -23 27"], [13, "1715 20882 23 17 16 24 18 24 23 19 29 6 18 3"], [13, "1682 21005 26 -1 29 -7 29 -8 8 20 -3 30 -6 29 -19 15 -20 -14"], [13, "1713 21012 2 25 -14 26 -18 24 -11 9"], [13, "1967 20951 28 -1 29 -7 27 -4"], [13, "1956 20894 8 21 -4 29 -5 30 -4 29 18 2 28 -8 29 -5 30 -3 10 21 -6 29 -6 29 -13 27 -24 -7 -11 -7"], [13, "1903 21051 29 0 29 -6 29 -6 30 -4 21 5"], [13, "2184 20979 -5 30 -4 13"], [13, "2224 20954 20 19"], [13, "2207 20898 13 21 0 30 -2 29 -1 30 -2 30 -3 29 -1 33"], [13, "2254 20957 29 -1 29 -6 29 -7 17 1"], [13, "2291 20898 9 21 -8 29 -8 28 -12 27 -14 26 -18 24 -11 7"], [13, "2281 21011 9 18"], [13, "2347 20994 -9 23 -10 9"], [13, "2306 20978 7 27 -6 29 -12 27 -22 20 -19 10"], [13, "2318 21035 14 25 19 23 26 12 13 2"], [13, "2513 20879 0 25 -18 24 -16 13"], [13, "2520 20909 30 -2 29 -7 30 -4"], [13, "2505 20937 12 25 8 36"], [13, "2519 20939 29 -2 29 -5 21 13 -8 29 -12 7"], [13, "2527 20965 28 -7 14 1"], [13, "2533 20991 27 -5 16 2"], [13, "2524 20999 0 25 -20 22 -22 19 -24 13"], [13, "2536 21021 29 -4 27 3 -11 28 -17 24 -25 16 -28 10 -19 2"], [13, "2524 21031 24 15 22 20 24 18 27 10 30 2 12 0"], [5, "853 21301 24 2 24 -4 29 -3"], [5, "884 21262 3 21 -9 22 -10 22 0 14 24 -3 25 -3 13 2"], [5, "842 21370 24 1 23 -3 24 -1 24 0 8 3"], [5, "890 21317 6 17 -2 24 -1 24 -2 29"], [5, "815 21271 22 20"], [5, "790 21333 23 -5 14 9 -9 21 9 23 -1 10"], [5, "785 21403 22 -3 24 -1 22 9 22 11 23 8 24 3 27 -4"], [5, "1030 21280 9 22 0 24 -1 24 -1 24 -3 24 0 26"], [5, "1039 21284 22 0 24 -3 25 -3 24 -2 11 11 0 24 0 24 1 24 2 25 2 24 -2 25"], [5, "1078 21294 -4 21 -16 18 -8 8"], [5, "1076 21313 24 -6 0 16 -14 19 -19 15 -25 8"], [5, "1070 21325 19 14 20 14 30 5"], [5, "1087 21359 14 12"], [5, "1082 21375 20 21"], [5, "1040 21418 15 -4 24 -1 24 -2 25 0 10 3"], [5, "1267 21279 12 17 1 24 -1 24 -4 24 -8 23 -14 19 -16 14"], [5, "1327 21258 9 19 0 24 -5 11"], [5, "1288 21325 24 -1 23 -6 24 -5"], [5, "1286 21369 23 -6 23 -6 20 1 0 24 -1 24 0 24 3 10"], [5, "1463 21340 23 4 24 -2 24 -2 25 -1 24 -1 24 0 23 8"], [5, "1700 21300 24 -2 23 -6 9 0"], [5, "1718 21255 10 17 1 25 -4 28"], [5, "1673 21336 23 -1 24 -6 24 -5 18 0"], [5, "1725 21333 7 20 5 29"], [5, "1740 21360 23 -4"], [5, "1706 21349 1 21 -13 20 -20 20"], [5, "1708 21372 19 13 21 12 22 11 22 9 24 1 32 -5"], [5, "1776 21298 24 -4 12 12 -8 13"], [5, "1787 21330 21 -7 11 1"], [5, "1771 21322 6 21 5 23 24 6 23 -2 6 -27"], [5, "1965 21250 0 20 -15 19 -17 18 -13 10"], [5, "1960 21281 24 -6 23 0 -7 19 -13 21 -17 17 -19 15 -21 12 -26 7"], [5, "1956 21298 21 11 19 15 19 14 22 11 23 4 25 -2"], [5, "1932 21361 12 19 4 24 5 20"], [5, "1945 21366 24 0 24 -4 23 0 9 17 -4 23 -13 19"], [5, "1965 21391 24 -3 21 0"], [5, "1981 21368 6 21 -3 24"], [5, "1959 21422 21 -4 28 -2"], [5, "2158 21259 5 20 -12 21 -13 21 -15 19 -11 9"], [5, "2147 21322 6 23 0 25 -1 24 2 23"], [5, "2191 21277 3 21 -10 22 -18 23"], [5, "2208 21250 19 13 15 19 15 19 19 15 24 4 13 2"], [5, "2181 21349 22 -1 23 -7 23 -7 7 17 -2 24 -5 24 -17 11 -15 -10"], [5, "2205 21356 3 20 -12 21 -14 20 -8 8"], [5, "2388 21396 11 16 -8 18 -5 7"], [5, "2481 21316 -2 24 -3 12"], [5, "2510 21295 18 16"], [5, "2492 21250 11 17 1 24 0 24 0 24 0 25 -1 24 0 32"], [5, "2536 21300 23 -1 24 -4 24 -5 16 0"], [5, "2565 21249 9 16 -5 24 -6 23 -8 23 -11 22 -15 19 -10 8"], [5, "2557 21345 9 15"], [5, "2612 21329 -6 18 -8 8"], [5, "2579 21322 7 21 -3 24 -8 22 -17 17 -17 9"], [5, "2589 21365 12 20 16 18 20 12 15 3"], [5, "2752 21238 0 21 -14 20 -12 11"], [5, "2759 21260 24 -3 23 -6 24 -5"], [5, "2747 21281 10 20 7 28"], [5, "2756 21282 23 -3 24 -5 17 11 -7 23 -9 6"], [5, "2762 21306 22 -7 11 0"], [5, "2766 21324 22 -6 13 1"], [5, "2761 21331 0 20 -16 19 -18 16 -19 11"], [5, "2773 21347 24 -4 21 2 -9 22 -14 20 -19 14 -23 9 -15 2"], [5, "2764 21360 20 11 18 16 20 14 23 6 32 0"], [5, "2972 21306 23 -2 23 -6 23 -8 20 -4"], [5, "2955 21305 10 19 -1 24 -4 24 -9 23 -16 17 -7 6"], [5, "2971 21348 22 -9 11 13 -4 24 -13 13 -10 -7"], [5, "2999 21234 13 18 2 24 5 24 7 23 9 22 11 21 14 20 18 16 21 10 6 -23 2 -14"], [5, "3062 21319 2 21 -10 22 -15 19 -25 20"], [5, "3043 21248 25 14"], [5, "3199 21250 21 15"], [5, "3180 21284 24 -1 23 -5 17 -2"], [5, "3185 21295 11 13"], [5, "3224 21283 -3 22 -7 8"], [5, "3154 21329 22 -1 24 -5 24 -6 17 -1"], [5, "3167 21353 23 -3 23 -6 27 -3"], [5, "3207 21328 7 18 0 25 -1 23 -20 -6"], [5, "3180 21366 -8 29"], [5, "3215 21360 17 11"], [5, "3291 21265 -8 17 -20 11"], [5, "3249 21290 8 21 0 24 -4 24 -8 23 -14 22"], [5, "3263 21325 20 -6 23 -5 19 1"], [5, "3288 21324 9 12 0 25 0 24 0 24 -1 20"], [5, "3405 21274 23 2 24 -4 24 -4 21 -2"], [5, "3406 21310 13 18 4 24 6 22"], [5, "3418 21308 18 0 24 -4 24 -3 12 14 -4 24 -5 25"], [5, "3434 21338 23 -4 21 -1"], [5, "3448 21310 8 20 -3 26"], [5, "3428 21368 23 -6 27 -5"], [5, "3382 21348 12 20 0 24 8 17 23 -6 24 -5 23 -4 24 -2 19 -5"], [5, "3515 21340 10 18 -2 24 -1 24 -2 16"], [5, "3594 21325 24 -1 23 -6 23 -3"], [5, "3628 21252 10 15 -1 24 -1 24 -2 25 -1 24 -2 24 -3 24 0 16"], [5, "3630 21329 -8 22 -12 21 -14 20 -12 13"], [5, "3636 21340 16 14"], [5, "3737 21272 -22 5 -27 17"], [5, "3673 21289 8 21 -3 24 -5 24 -8 23 -12 21 -8 10"], [5, "3684 21334 23 -5 23 -1 -6 24 -10 22 -15 19 -21 12 -13 3"], [5, "3678 21347 16 18 14 20 17 17 22 8 14 2"], [5, "3855 21401 10 16 -8 18 -5 8"], [5, "3951 21286 23 2 24 -4 24 -4 24 -3 24 -2 29 7"], [5, "4035 21283 2 20 -13 20 -15 18 -17 17 -19 15 -20 13 -11 5"], [5, "4011 21309 11 20 1 24 1 25 -1 24 1 27"], [5, "4047 21336 21 13 19 15 16 20"], [5, "4216 21252 23 1 24 -3 24 -4 15 0"], [5, "4202 21274 11 19 3 14"], [5, "4212 21280 20 -6 24 -4 24 -2 25 -1 0 19 -3 9"], [5, "4233 21261 10 20 3 13"], [5, "4269 21256 3 21 -7 14"], [5, "4218 21301 24 -4 24 -4 24 -4 9 -1"], [5, "4210 21314 -6 20 -20 17"], [5, "4216 21342 -4 20 -17 17 -19 16 -9 5"], [5, "4209 21369 0 23 -2 24 1 11"], [5, "4253 21302 -5 20 -17 17"], [5, "4259 21320 23 -3 30 -5"], [5, "4247 21329 8 21 3 14"], [5, "4259 21333 21 -3 24 -3 4 19 -7 16"], [5, "4260 21352 22 -5 10 0"], [5, "4258 21367 23 -5 12 -3"], [5, "4257 21372 -10 19 -19 16 -12 5"], [5, "4264 21382 23 -5 7 13 -15 19 -22 11 -30 6"], [5, "4254 21391 19 13 20 14 22 8 25 0"], [5, "4449 21264 18 17"], [5, "4512 21250 -3 19 -17 15"], [5, "4448 21299 23 0 24 -4 30 -4"], [5, "4449 21321 24 0 23 -5 24 0"], [5, "4423 21351 24 0 24 -4 24 -3 24 -2 24 -1 8 4"], [5, "4478 21303 5 22 -3 21"], [5, "4429 21374 11 20 7 18"], [5, "4439 21374 21 1 24 -4 24 -3 23 2 -1 22 -9 13"], [5, "4468 21380 2 22 3 9"], [5, "4492 21371 4 21 -6 13"], [5, "4407 21415 24 1 24 -3 24 -2 24 -2 24 -2 24 -1 18 4"], [5, "4666 21266 23 1 24 -4 24 -4 23 -2"], [5, "4655 21264 8 20 -2 24 -4 24 -5 23 -9 23 -11 21 -15 19"], [5, "4722 21275 -14 17 -9 12"], [5, "4677 21307 12 19 5 24 4 8"], [5, "4687 21309 23 -2 24 -4 19 8 -6 23 -2 18"], [5, "4698 21329 22 -6 14 0"], [5, "4705 21353 23 -5 14 -3"], [5, "4718 21351 9 20 1 25 -7 20 -24 -9"], [5, "4681 21375 -9 22 -7 13"], [5, "4750 21373 21 13 12 17"], [5, "4881 21269 5 20 -12 21 -12 21 -15 19 -13 15"], [5, "4878 21319 2 24 0 24 -1 24 -2 24 1 10"], [5, "4917 21297 1 20 -17 23"], [5, "4925 21322 24 -4 23 -7 22 -4"], [5, "4893 21363 24 -2 23 -5 24 -5 24 -4 22 -3 12 3"], [5, "4943 21260 14 14 -1 24 0 24 0 24 0 24 0 25 1 24 0 23"], [5, "5118 21424 -9 17 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "332 21866 6 -27 12 -24 18 -20 23 -14 26 -8 27 0 26 7 23 14 16 16"], [12, "536 21778 -1 28 -4 23 -27 -1 -19 -1"], [12, "532 21874 -6 27 -13 24 -18 20 -23 14 -26 7 -27 0 -26 -7 -23 -14 -16 -15"], [12, "323 21968 2 -26 4 -24 28 2 19 1"], [13, "894 21718 -6 25 -22 19 -32 17"], [13, "895 21747 30 -2 14 13 -20 22 -22 20 -25 17 -25 15 -18 7"], [13, "861 21775 19 19"], [13, "923 21811 -22 17 -23 19 -25 16 -13 6"], [13, "903 21840 29 -6 25 7 -16 26 -19 23 -21 21 -24 18 -26 14 -28 9 -15 2"], [13, "866 21868 27 26"], [13, "1100 21753 22 25"], [13, "1072 21822 29 -4 36 -7"], [13, "1078 21845 12 27"], [13, "1117 21827 1 25 -14 32"], [13, "1054 21901 27 -2 26 -12 21 -10"], [13, "1194 21742 10 24 -8 34"], [13, "1165 21775 4 27 18 7 29 -7 21 -6"], [13, "1242 21765 3 26 -8 25"], [13, "1160 21847 30 -2 28 -8 16 -1"], [13, "1196 21859 -23 17"], [13, "1138 21880 7 27 0 29"], [13, "1144 21883 29 -3 29 -5 29 -4 27 6 -4 29 -5 29 -29 -9"], [13, "1167 21885 5 25 -1 17"], [13, "1199 21877 7 25 -3 30"], [13, "1367 21759 13 25 2 29 -1 30 -1 30 -2 29 -2 29"], [13, "1382 21763 21 1 29 -7 29 -6 29 -6 13 17 2 30 3 29 2 30 2 30 2 30 -14 18 -28 -8"], [13, "1408 21801 28 -3 34 -6"], [13, "1401 21830 11 24 6 26"], [13, "1417 21839 27 -10 21 10 -10 20"], [13, "1424 21875 28 -8 16 1"], [13, "1709 21734 11 22 -1 30 -5 21"], [13, "1730 21763 28 -7 24 -3"], [13, "1663 21759 15 24 -1 26"], [13, "1623 21830 29 -2 29 -7 29 -5 30 -5 29 -5 30 -4 27 2"], [13, "1711 21815 10 23 -1 30 0 25"], [13, "1677 21840 -7 28 -8 18"], [13, "1772 21827 -2 27 -14 25 -19 24 -21 20 -25 16 -27 14 -12 5"], [13, "1937 21743 4 25 -16 25 -17 25 -18 23 -15 13"], [13, "1923 21814 4 28 -1 30 -3 29 -3 30 1 15"], [13, "1971 21754 13 26 6 31"], [13, "1987 21756 26 -1 29 -7 18 13 -17 26"], [13, "1996 21797 27 -2 33 -1"], [13, "1950 21847 29 -2 30 -6 29 -5 30 -5 31 2"], [13, "2005 21803 8 15 0 30 0 29 -1 30 0 30 0 21"], [13, "2006 21850 -16 25 -20 22 -32 22"], [13, "2022 21846 18 24 20 22 26 13 26 4"], [13, "2166 21805 29 -5 28 -11 18 -3"], [13, "2199 21731 13 22 0 30 2 29 2 30 2 30 2 29 -16 6 -17 -8"], [13, "2153 21877 25 -11 22 -20 23 -18 11 -10"], [13, "2274 21737 33 20"], [13, "2274 21793 25 -4 28 -9 12 19 -11 14"], [13, "2275 21838 26 -9 29 -7 14 1"], [13, "2254 21788 12 24 0 30 -3 30 -7 28 -13 27 -6 9"], [5, "815 22109 9 21 1 24 -2 24 -3 24 -3 24 -4 30"], [5, "828 22115 17 2 24 -3 24 -4 24 -3 14 10 0 24 1 25 1 24 0 24 1 24 -4 24 -21 -3 -12 -5"], [5, "846 22151 24 0 30 -3"], [5, "842 22179 9 20 3 23"], [5, "853 22182 23 -7 18 8 -10 19"], [5, "862 22212 23 -5 15 2"], [5, "1087 22104 9 19 -1 24 -4 16"], [5, "1105 22132 23 -5 19 -2"], [5, "1049 22124 12 20 -1 20"], [5, "1018 22176 23 -1 24 -5 24 -4 24 -3 24 -3 23 -4 16 4"], [5, "1093 22172 7 18 0 25 -1 17"], [5, "1065 22184 -6 23 -6 14"], [5, "1132 22179 -1 22 -13 21 -15 18 -19 16 -20 13 -27 12"], [5, "1261 22113 19 13 5 9"], [5, "1251 22249 0 -22 12 -21 12 -21 7 -10"], [5, "1298 22147 10 20 6 29"], [5, "1309 22149 18 0 24 -4 24 -4 20 6 -8 22 -9 6"], [5, "1314 22196 20 -5 24 -3 24 -2 10 2"], [5, "1337 22101 13 15 -3 24 0 25 -1 24 -1 24 0 24 -1 25 0 10"], [5, "1520 22091 22 10 7 8"], [5, "1479 22127 -5 22 -4 17"], [5, "1485 22137 23 0 24 -5 24 -4 24 -3 22 6 -17 20"], [5, "1511 22148 -6 20 -19 17"], [5, "1553 22147 24 21"], [5, "1473 22214 24 -1 24 -4 24 -3 24 -4 28 3"], [5, "1525 22179 8 20 -5 24 -10 21 -17 17 -22 11 -11 3"], [5, "1540 22214 14 13 16 18 17 17 23 7 20 2"], [5, "1595 22177 21 19"], [5, "1688 22114 9 22 1 24 0 24 -1 24 1 18"], [5, "1702 22121 23 -5 10 13 2 25 0 24 1 24 -1 27"], [5, "1705 22173 19 -6"], [5, "1706 22221 22 -7"], [5, "1749 22147 23 0 24 -5 24 -4 24 -4 10 2"], [5, "1804 22088 10 18 0 24 2 25 1 24 1 24 2 24 -1 18 -18 0 -13 -5"], [5, "1760 22175 20 14 4 8"], [5, "1951 22108 4 21 -12 21 -13 20 -22 24"], [5, "1946 22161 4 23 0 25 -1 24 0 30"], [5, "1975 22117 11 20 6 22"], [5, "1985 22114 21 -2 24 -6 10 15 -10 16"], [5, "1999 22148 22 -2 24 -1"], [5, "1965 22187 24 -3 24 -5 23 -5 24 -4 18 2"], [5, "2008 22154 7 13 1 24 1 25 1 24 1 24 0 9"], [5, "2012 22184 -12 21 -16 18 -21 15"], [5, "2022 22184 15 19 16 17 23 8 16 2"], [5, "2192 22083 -10 17 -20 15"], [5, "2148 22106 10 20 1 24 16 0 13 -14"], [5, "2190 22126 13 19"], [5, "2213 22113 23 0 24 -4 20 -1 -2 21 -9 23 -17 9 -9 -8"], [5, "2235 22119 -1 19 -14 19 -24 20"], [5, "2153 22185 10 20 2 25 4 21"], [5, "2170 22186 22 3 24 -2 24 -4 21 6 -4 23 -6 24 -7 24"], [5, "2180 22216 24 -1 28 0"], [5, "2202 22196 6 20 -5 21"], [5, "2176 22240 19 1 24 -1 21 0"], [5, "2388 22127 23 0 24 -4 24 -5 31 -1"], [5, "2368 22165 8 21 0 24 -4 24 0 19"], [5, "2383 22175 18 -7 24 -4 24 -3 24 -3 22 0 5 21 -1 24 -2 24 -7 23 -21 -5 -10 -5"], [5, "2406 22134 7 20 -4 24 -9 23 -13 16"], [5, "2407 22190 17 18"], [5, "2442 22124 8 20 -3 24 -7 23 -10 22 -11 14"], [5, "2448 22192 17 15 7 12"], [5, "2611 22093 4 20 -12 21 -14 20 -16 18 -7 6"], [5, "2599 22151 4 23 0 24 -2 24 1 21"], [5, "2645 22111 2 21 -11 22 -18 19"], [5, "2662 22089 18 13 14 20 14 20 20 13 23 5 9 1"], [5, "2634 22183 21 -1 24 -6 21 -5 5 20 -3 24 -7 23 -19 1 -9 -7"], [5, "2652 22186 2 20 -13 21 -21 24"], [5, "2836 22234 11 17 -8 18 -5 7"], [5, "2964 22082 5 20 -12 21 -13 20 -15 19 -17 19"], [5, "2955 22140 3 23 -1 24 -1 25 -3 24 1 17"], [5, "3016 22077 6 20 -9 22 -11 22 -17 24"], [5, "3010 22143 23 -7 23 -7 22 3 -17 25"], [5, "3021 22159 11 16 0 25 0 24 0 24 -17 2 -13 -7"], [5, "2994 22189 -6 23 -6 13"], [5, "3060 22189 19 16 12 21"], [5, "3186 22083 4 16 -11 22 -11 15"], [5, "3157 22137 8 20 1 24 1 24 3 13"], [5, "3166 22140 24 -3 22 -2 0 24 -1 24 -3 24 -2 17"], [5, "3171 22176 25 -4"], [5, "3171 22217 24 -7"], [5, "3262 22077 6 20 -10 21 -13 21 -18 23"], [5, "3252 22138 24 -4 24 -3 6 20 -1 24 -2 24 -4 24 -11 22 -20 -5 -11 -8"], [5, "3237 22170 18 16 4 8"], [5, "3414 22098 0 21 -14 20 -11 9"], [5, "3420 22123 23 -4 13 -1"], [5, "3428 22134 13 13"], [5, "3477 22092 1 20 -20 25"], [5, "3482 22116 24 -3 21 -4"], [5, "3486 22127 19 15"], [5, "3486 22156 -23 1 -22 9 -24 7"], [5, "3406 22190 24 0 24 -4 23 -5 10 0"], [5, "3389 22222 24 -2 23 -4 24 -5 24 -3 24 -3 14 4"], [5, "3436 22170 8 20 -3 24 2 24 14 18 24 3 24 0 24 -6 6 -20 0 -14"], [5, "3686 22088 23 17"], [5, "3654 22139 23 -3 23 -6 24 -5 24 -4 11 3"], [5, "3679 22138 9 19 -1 24 -9 22 -13 13"], [5, "3709 22133 9 13 2 25 1 24 1 23 -23 -3"], [5, "3672 22164 -11 28"], [5, "3721 22164 21 12 13 13"], [5, "3619 22096 25 19"], [5, "3595 22161 23 -8 15 8 -7 23 11 21 -1 12"], [5, "3598 22231 22 -5 24 -3 23 7 23 8 23 7 24 5 24 -1 16 -6"], [5, "3840 22114 24 1 23 -5 24 -4 24 -4 24 -3 21 6"], [5, "3919 22114 2 20 -13 20 -15 19 -16 18 -19 15 -25 14"], [5, "3900 22139 11 21 2 24 1 24 -1 24 2 21"], [5, "3937 22165 21 12 20 14 13 17"], [5, "4128 22090 3 20 -12 21 -14 19 -16 19 -18 16 -21 14"], [5, "4137 22112 15 17 18 17 18 15 21 11 24 4 9 1"], [5, "4104 22176 24 -2 23 -6 12 0"], [5, "4071 22205 24 -1 23 -5 24 -4 24 -4 30 3"], [5, "4137 22209 -16 15 -15 19 10 8 24 -6 23 -6 10 0"], [5, "4161 22218 17 16 13 22"], [5, "4309 22102 23 20"], [5, "4269 22158 24 -1 23 -7 0 17 -12 21 -15 19 -19 19"], [5, "4311 22192 3 23 -1 25 0 25"], [5, "4339 22170 -6 16"], [5, "4326 22188 15 13"], [5, "4365 22144 22 -3 23 -7 13 9 -6 9"], [5, "4352 22144 9 20 -1 25 -4 23 -10 22 -21 21"], [5, "4382 22091 10 16 -1 24 0 24 -4 20"], [5, "4366 22186 23 -3 20 2 -7 23 -11 21 -18 16 -18 5"], [5, "4372 22194 17 15 16 18 17 16 23 6 10 0"], [5, "4502 22145 -3 24 -4 18"], [5, "4535 22133 17 19"], [5, "4521 22080 11 17 -1 25 -2 24 -1 24 -2 24 -3 24 -2 24 0 12"], [5, "4601 22083 9 18 -1 25 -6 26"], [5, "4568 22119 16 18"], [5, "4647 22101 -2 18 -20 18"], [5, "4572 22155 7 22 -2 24 -4 24 -6 29"], [5, "4589 22157 23 -1 23 -3 4 22 1 24 0 25 0 24 -17 5 -14 -8"], [5, "4586 22183 23 -3 9 0"], [5, "4583 22208 23 -3 13 0"], [5, "4733 22154 0 24 -2 15"], [5, "4766 22142 18 18"], [5, "4747 22094 12 16 1 24 1 24 0 24 1 25 -1 24 2 24"], [5, "4817 22095 11 18 1 24 -3 22"], [5, "4792 22128 17 16"], [5, "4860 22108 -1 18 -15 16"], [5, "4800 22163 9 21 0 24 -2 24 -2 24"], [5, "4811 22164 23 -4 22 -1 4 24 3 24 3 24 -1 23 -26 -9"], [5, "4813 22189 30 -4"], [5, "4813 22211 23 -4 10 0"], [5, "4997 22105 18 17"], [5, "5058 22091 -2 19 -17 16"], [5, "4996 22140 24 -1 23 -5 31 -5"], [5, "4998 22166 24 -1 23 -5 25 -2"], [5, "4975 22198 23 -2 24 -4 24 -4 24 -4 24 -2 9 3"], [5, "5027 22142 6 21 -3 22"], [5, "4980 22219 12 20 8 18"], [5, "4992 22217 21 0 24 -5 24 -4 23 1 1 22 -9 14"], [5, "5017 22220 2 23 4 9"], [5, "5043 22213 4 21 -6 14"], [5, "4957 22262 24 0 23 -4 24 -3 24 -2 24 -3 24 -2 21 4"], [5, "5181 22159 23 -3 24 -7 9 0"], [5, "5206 22100 10 16 -1 24 -1 24 0 25 1 24 1 24 -4 21 -23 -10"], [5, "5167 22219 21 -6 20 -13 27 -17"], [5, "5274 22093 9 20 -5 26"], [5, "5290 22121 23 -4 12 0"], [5, "5248 22148 10 20 6 28"], [5, "5252 22146 22 -1 24 -4 17 9 -7 23 -4 15"], [5, "5262 22171 22 -6 16 -1"], [5, "5262 22194 22 -5 15 0"], [5, "5228 22218 24 0 23 -4 25 -3 24 -2 21 3"], [5, "5274 22193 10 10 0 25 0 24 0 29"], [5, "5446 22262 -10 16 -19 1 -11 -16 8 -17 19 -2 13 20"], [12, "421 22599 -27 5 -24 10 -22 17 -17 21 -11 24 -5 26 2 26 8 26 14 23 19 18 23 14 26 9 27 1 27 -4 25 -10 22 -16 17 -20 12 -24 6 -26 0 -26 -7 -26 -13 -23 -18 -20 -23 -15 -25 -9 -31 -2"], [12, "427 22662 2 27 2 26 2 27 1 18"], [12, "380 22714 27 -1 28 -2 27 -2 19 -1"], [13, "799 22655 29 -4 28 -10 16 -2"], [13, "845 22588 11 21 -2 29 -1 30 0 30 0 29 0 30 -15 12 -22 -11"], [13, "787 22723 23 -7 24 -17 24 -18 16 -12"], [13, "897 22598 13 24 4 22"], [13, "910 22602 28 -9 28 -2 -9 29"], [13, "914 22639 27 -8 25 -1"], [13, "893 22663 9 26 -2 30 -1 24"], [13, "902 22664 29 -2 29 -8 11 22 1 29 -1 34"], [13, "920 22682 12 20 -1 30 -10 28 -23 19 -24 9"], [13, "948 22753 23 19 13 21"], [13, "1071 22653 29 -1 29 -7 17 0"], [13, "1103 22578 14 13 -2 30 -2 30 -2 29 -7 26"], [13, "1064 22722 27 -2 27 -12 31 -14"], [13, "1155 22619 29 -1 30 -5 29 -3 37 3"], [13, "1214 22621 1 24 -16 25 -19 23 -21 22 -22 19 -24 16"], [13, "1193 22654 11 27 0 29 -3 30 -2 29 2 23"], [13, "1233 22694 23 18 21 20 4 13"], [13, "1388 22592 29 2 29 -4 29 -4 27 -2"], [13, "1383 22631 13 24 4 29 6 28"], [13, "1404 22631 23 1 29 -5 30 -4 16 18 -7 28 -8 33"], [13, "1416 22669 29 -5 26 0"], [13, "1437 22635 8 24 -5 32"], [13, "1413 22703 28 -7 35 -6"], [13, "1350 22682 13 25 -2 30 9 21 28 -6 29 -6 30 -4 29 -3 26 -5"], [13, "1521 22669 11 22 -4 30 -4 30 -3 21"], [13, "1615 22656 29 -2 29 -8 26 -2"], [13, "1652 22571 13 18 0 30 -1 30 -1 29 -1 30 -1 30 -3 30 1 15"], [13, "1656 22663 -8 27 -14 26 -17 25 -12 13"], [13, "1674 22678 20 16"], [13, "1791 22602 -27 6 -31 20"], [13, "1709 22614 11 25 -3 30 -5 29 -9 28 -14 26 -8 10"], [13, "1722 22677 29 -7 27 2 -7 28 -12 28 -19 22 -26 14 -11 2"], [13, "1720 22692 20 22 18 23 21 21 27 10 16 3"], [13, "1974 22564 27 20"], [13, "1927 22608 -2 28 -2 21"], [13, "1937 22620 26 -10 29 -5 29 -5 25 -3 2 20 -14 16"], [13, "1975 22634 6 22 -9 29 -9 28 23 10 27 11 26 15 23 18 8 9"], [13, "2013 22671 8 25 -9 28 -17 24 -25 16 -37 9"], [13, "1883 22700 29 2 29 -7 29 -6 30 -5 29 -5 30 -4 29 -4 21 6"], [13, "2256 22571 3 25 -16 24 -19 23 -21 21 -23 18 -19 11"], [13, "2270 22595 17 20 21 21 23 18 28 9 30 2"], [13, "2214 22679 29 0 29 -7 28 -3"], [13, "2212 22722 28 0 29 -6 31 -3"], [13, "2252 22686 10 20 -1 30 -4 24"], [13, "2184 22772 29 1 29 -4 30 -4 29 -2 30 -2 17 6"], [13, "2497 22578 4 24 -15 26 -17 25 -19 23 -11 10"], [13, "2479 22650 5 29 -1 29 -2 30 -1 32"], [13, "2507 22646 6 24 0 30 1 23"], [13, "2558 22562 1 25 -16 25 -19 17"], [13, "2560 22611 29 -7 18 7 -17 25 -19 22 -25 17 -21 10"], [13, "2546 22622 25 15 22 20 24 17 27 10 33 -2"], [13, "2587 22677 -22 18 -24 15"], [13, "2605 22704 -22 18 -22 19 -21 12"], [13, "2604 22721 -5 25 -22 20 -24 16 -28 12"], [13, "2786 22560 0 26 -17 24 -17 14"], [13, "2793 22592 29 -3 29 -6 32 -4"], [13, "2780 22618 12 25 8 36"], [13, "2793 22619 29 -2 29 -6 23 12 -8 29 -13 9"], [13, "2799 22651 27 -8 15 1"], [13, "2803 22675 27 -5 17 2"], [13, "2801 22684 -1 24 -20 23 -23 19 -25 14"], [13, "2807 22708 29 -4 28 2 -11 28 -16 24 -24 17 -28 10 -23 3"], [13, "2798 22721 24 15 23 20 24 17 27 11 30 2 14 0"], [6, "3171 22529 25 1 25 0 25 1 24 1 25 1 25 1 24 3 23 9 21 14 15 19 11 23 4 24 0 25 0 24 0 24 1 24 1 24 -2 24 -8 22 -14 19 -18 14 -22 9 -24 3 -24 0 -24 0 -24 0 -25 1 -25 0 -25 0 -25 -4 -23 -8 -21 -15 -16 -20 -10 -24 -4 -25 0 -26 0 -26 0 -25 0 -25 0 -25 4 -24 9 -22 16 -18 20 -14 24 -7 24 -2 25 0 25 0 25 0 17 -1"], [7, "3192 22572 24 18"], [7, "3166 22613 25 -1 26 -5 21 -3"], [7, "3176 22629 12 16"], [7, "3221 22620 -4 24 -8 9"], [7, "3135 22667 24 0 26 -6 26 -5 22 -2"], [7, "3150 22694 26 -2 25 -6 33 -3"], [7, "3197 22662 8 20 0 27 -1 26 -24 -5"], [7, "3165 22706 -10 33"], [7, "3209 22699 19 13"], [7, "3296 22595 -7 19 -24 12"], [7, "3246 22623 10 22 -1 27 -4 26 -8 25 -17 28"], [7, "3261 22662 22 -6 26 -5 23 1"], [7, "3288 22663 10 13 0 26 -1 27 0 26 -1 27"], [8, "3453 22520 21 -21 22 -21 7 -8"], [8, "3473 22590 29 -9 31 -11"], [5, "794 22992 24 -1 23 -7 22 -3"], [5, "824 22929 11 16 0 24 -1 24 0 25 1 24 1 24 0 24 -27 -8"], [5, "775 23053 20 -3 20 -12 21 -13 21 -14"], [5, "870 22995 23 -2 24 -5 24 -3 23 2"], [5, "906 22999 9 11 1 25 1 24 1 24 -2 24 -22 -8 -8 -4"], [5, "1020 22970 23 3 24 -4 24 -3 24 -3 24 -3 28 7"], [5, "1099 22972 2 19 -14 20 -16 19 -17 17 -20 14 -20 13 -11 5"], [5, "1079 22997 10 21 1 24 0 24 -2 25 1 26"], [5, "1116 23027 20 13 20 15 14 20"], [5, "1267 22960 24 0 23 -6 24 -4 11 -1"], [5, "1230 23021 23 2 24 -4 24 -4 24 -2 24 -3 24 -2 26 5"], [5, "1271 22977 10 19 0 24 -3 24 -9 22 -22 22"], [5, "1317 22959 11 4 2 25 1 24 2 24 1 24 1 24 1 20"], [5, "1501 22952 3 17 -10 22 -8 12"], [5, "1472 23001 9 20 2 24 2 24 3 9"], [5, "1480 23006 23 -4 20 1 1 24 0 25 -5 23 1 10"], [5, "1487 23037 23 -4"], [5, "1492 23072 22 -7"], [5, "1571 22937 6 20 -10 22 -11 21 -14 18"], [5, "1563 23002 24 -5 23 -2 5 21 0 25 -1 24 -5 23 -14 16 -22 -14"], [5, "1552 23032 22 22"], [5, "1729 22981 24 0 24 -4 17 0"], [5, "1755 22937 10 18 -1 24 -6 28"], [5, "1686 23024 23 0 24 -5 24 -3 24 -3 24 -3 25 -2 24 4"], [5, "1813 22952 2 20 -14 20 -15 19 -17 18 -18 16 -18 15 -20 14 -20 11"], [5, "1819 23043 -22 5 -22 9 -14 5"], [5, "1750 23033 4 22 0 24 13 18 24 3 23 -5 9 -19 -1 -9"], [5, "1959 22956 23 3 24 -3 24 -3 19 -1"], [5, "1954 22983 10 20 1 24 4 19"], [5, "1966 22986 19 0 24 -3 23 -2 9 17 -7 23 -6 21"], [5, "1977 23016 24 -4 20 0"], [5, "1995 22992 6 20 -5 24"], [5, "1973 23046 23 -5 26 -4"], [5, "1926 23021 10 21 -3 24 9 14 23 -5 24 -3 24 -3 24 -1 14 -3"], [5, "2060 23019 7 18 -4 24 -5 24 -2 13"], [5, "2129 23008 24 -1 23 -7 21 -2"], [5, "2156 22936 11 15 -1 24 0 24 -1 24 -1 24 -1 24 -2 24 1 14"], [5, "2162 23016 -7 22 -11 21 -14 20 -11 12"], [5, "2174 23026 17 14"], [5, "2269 22957 -21 5 -26 17"], [5, "2203 22975 8 21 -2 24 -4 23 -7 23 -12 21 -7 9"], [5, "2213 23020 24 -5 22 0 -6 24 -9 22 -15 19 -21 12 -10 2"], [5, "2216 23032 16 18 15 19 17 16 22 8 14 2"], [5, "2353 22962 23 2 23 -5 24 -4 24 -3 24 -3 24 -3 20 6"], [5, "2379 22995 9 20 5 23"], [5, "2391 22994 23 -3 17 7 -10 19"], [5, "2402 23029 22 -7 14 2"], [5, "2458 22956 9 13 1 24 0 24 0 25 0 24 -5 19 -25 -11"], [5, "2604 22967 12 17 1 24 -2 25 13 4 17 -17 22 -23"], [5, "2653 22949 22 19"], [5, "2716 22939 8 21 -3 24 -7 23 -10 22 -14 19 -18 17 -24 12"], [5, "2714 23027 17 16 17 16 5 13"], [5, "2839 22936 12 19 9 29"], [5, "2854 22939 23 -1 23 -6 23 2 -5 23 -8 6"], [5, "2865 22980 20 -8 23 -4 16 1"], [5, "2826 23026 23 0 23 -5 24 -6 23 -6 16 1 0 23 -4 24 -8 23 -19 6 -16 -10"], [5, "2873 22985 5 19 -7 23 -10 22 -15 20 -17 17 -20 16"], [5, "3067 22965 24 0 24 -4 23 -6 31 -5"], [5, "3108 22921 6 20 -8 22 -11 22 -11 22 -14 20 -16 18 -22 20"], [5, "3067 23006 8 22 0 24 -3 24 1 22"], [5, "3109 22993 23 -2 22 -9 7 13 -15 16"], [5, "3136 23011 15 17 4 24 0 24 -9 22 -22 -11"], [5, "3095 23043 24 -2 23 -6 24 -4 24 -4 13 3"], [5, "3295 22921 3 20 -11 21 -13 21 -15 19 -11 10"], [5, "3281 22980 5 24 0 24 -2 24 0 28"], [5, "3302 22980 5 19 0 25 1 20"], [5, "3347 22908 2 20 -13 21 -16 15"], [5, "3344 22945 23 -7 17 5 -13 20 -16 19 -19 15 -21 11"], [5, "3334 22958 20 11 18 16 20 14 23 7 28 -2"], [5, "3368 23002 -17 15 -20 13"], [5, "3384 23023 -17 15 -18 16 -19 12"], [5, "3380 23039 -3 20 -18 17 -19 14 -25 12"], [5, "3534 22916 -1 21 -15 19 -11 9"], [5, "3538 22944 24 -2 23 -5 23 -3"], [5, "3532 22958 9 20 7 28"], [5, "3539 22961 23 -2 24 -4 15 13 -7 23 -9 3"], [5, "3548 22987 22 -7 11 1"], [5, "3550 23003 22 -4 13 2"], [5, "3545 23008 -1 20 -16 19 -19 15 -16 9"], [5, "3550 23025 24 -3 20 4 -9 22 -15 19 -21 12 -23 7 -11 1"], [5, "3541 23036 20 13 18 16 19 14 23 8 31 2"], [5, "3722 22948 24 -1 29 -6"], [5, "3716 22971 11 19 5 17"], [5, "3728 22973 22 -6 22 1 -9 18"], [5, "3734 23001 23 -7 17 0"], [5, "3703 23023 10 18 6 23 3 15"], [5, "3717 23025 22 -4 24 -4 24 1 -2 24 -4 24 -9 2"], [5, "3725 23049 24 -7 16 -1"], [5, "3741 23026 6 20 -3 17"], [5, "3725 23070 22 -7 22 -2"], [5, "3804 22969 7 21 1 25 0 23"], [5, "3829 22928 13 17 -1 24 1 25 1 24 1 24 1 24 -2 22 -26 -11"], [5, "3958 22973 22 1 24 -3 24 -3 24 -4 27 1"], [5, "4011 22920 10 15 -1 24 -1 24 -2 24 -2 24 -2 24 -4 24 -2 23"], [5, "4009 22977 -11 21 -14 19 -17 18 -18 16 -26 17"], [5, "4023 22984 12 20 15 19 16 18 21 11 28 5"], [5, "3971 23055 24 1 24 -3 23 1"], [5, "4184 23072 11 16 -8 18 -5 8"], [5, "4307 22936 23 1 24 -4 24 -5 22 -2"], [5, "4296 22930 9 19 -1 25 -2 24 -5 24 -8 23 -10 22 -13 18"], [5, "4364 22943 -13 17 -8 12"], [5, "4321 22969 13 19 6 24 4 8"], [5, "4331 22971 23 -2 24 -5 19 8 -4 24 -2 17"], [5, "4340 22996 22 -6 14 -1"], [5, "4344 23019 23 -5 13 -4"], [5, "4360 23018 10 19 1 24 -6 21 -24 -9"], [5, "4328 23042 -8 23 -6 12"], [5, "4398 23040 20 13 14 16"], [5, "4550 22932 21 12 4 8"], [5, "4509 22991 19 1 24 -4 23 -5 24 -5 28 0"], [5, "4575 22988 9 20 -6 24 -11 21 -18 16 -22 9 -28 6"], [5, "4526 23014 20 13 17 17 18 17 18 15 21 12 24 3 25 1"], [5, "4771 22937 4 20 -13 21 -13 20 -16 19 -10 10"], [5, "4764 22990 1 24 -1 24 -2 24 -1 30"], [5, "4800 22969 -1 21 -16 19"], [5, "4806 22991 24 -2 23 -6 20 -2"], [5, "4775 23033 23 -1 24 -4 24 -3 24 -3 29 2"], [5, "4829 22937 13 15 -2 24 -1 25 -1 24 0 24 -1 24 0 24 -1 16"], [5, "4972 22959 23 2 24 -3 24 -3 24 -3 24 -2 22 7"], [5, "5051 22961 0 20 -14 19 -16 18 -18 16 -20 14 -28 15"], [5, "5027 22985 9 21 -1 25 -1 24 -3 24 0 21"], [5, "5061 23014 20 14 19 15 11 17"], [5, "5204 22971 24 -1 28 -2"], [5, "5176 23009 24 1 24 -4 29 -2"], [5, "5224 23013 -14 18 -12 21 17 1 27 -7"], [5, "5237 23031 14 27"], [5, "5258 23009 23 -1 24 -5 22 -2 -2 23 -4 24 -8 23 -13 17 -22 -14"], [5, "5294 22948 6 20 -4 24 -6 24 -8 22 -11 22 -14 20 -15 16"], [5, "5446 23096 -9 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "311 23478 28 -2 27 -1 27 -1 28 -1 28 -1 27 0 28 -1 36 -1"], [12, "376 23477 -2 -27 17 -12 27 -1 26 -2 27 0 2 27 1 10"], [12, "351 23478 3 27 3 27 4 26 3 27 4 27 3 27 6 26 27 -1 28 -1 27 -1 27 -1 15 -15 1 -27 1 -27 0 -27 1 -27 0 -28 0 -28 0 -12"], [12, "403 23524 1 27 1 28 1 34"], [12, "456 23521 1 27 2 26 1 34"], [13, "813 23435 28 -6 3 18 -1 27 4 26 -20 -6"], [13, "797 23431 12 25 1 30 1 30 0 30 -2 29 0 37"], [13, "895 23430 7 24 -13 27 -14 26 -16 25 -12 14"], [13, "881 23509 4 29 0 30 -2 29 2 11"], [13, "899 23500 29 -3 29 -6 30 -5 19 4"], [13, "946 23419 14 22 -1 30 0 29 2 30 1 30 2 30 -10 17 -23 -12"], [13, "912 23527 21 22"], [13, "1117 23416 8 24 -13 27 -14 26 -17 25 -16 18"], [13, "1112 23480 4 29 2 30 1 29 -2 30 3 14"], [13, "1157 23451 3 25 -20 29"], [13, "1170 23482 29 -4 28 -9 28 -5"], [13, "1136 23540 29 -2 29 -7 29 -6 29 -5 27 -3 18 4"], [13, "1189 23406 19 16 0 30 1 30 2 30 2 29 2 30 3 30 2 32"], [13, "1386 23416 6 24 -14 26 -15 26 -17 25 -13 14"], [13, "1375 23492 5 30 0 29 0 30 0 36"], [13, "1448 23461 29 -6 28 -8 19 11 -7 29 -7 9"], [13, "1446 23489 23 -3 29 -6 29 -7 32 -1"], [13, "1451 23517 29 -5 28 -8 19 0"], [13, "1460 23538 30 -3 30 -8"], [13, "1456 23559 28 -4 29 -6 24 1"], [13, "1471 23409 15 19 0 30 0 29 0 30 1 29 1 30 1 14"], [13, "1398 23481 27 -7 -5 28 -8 29 20 10 -7 28 -14 27 -13 15"], [13, "1391 23560 29 6 26 14 27 14 28 11 29 2 37 -6"], [13, "1717 23392 26 21"], [13, "1676 23430 29 3 30 -3 29 -5 26 -1"], [13, "1654 23428 8 25 -5 29 -6 29 -11 28 -14 26 -24 28"], [13, "1691 23474 30 -1 29 -6 24 6 -8 29 -10 12"], [13, "1668 23500 29 1 29 -4 30 -3 29 -2 26 5"], [13, "1683 23526 29 0 30 -4 25 2"], [13, "1722 23441 10 11 -2 29 -1 30 -2 29 -2 30 -1 30 -20 -4 -11 -4"], [13, "1672 23538 24 18"], [13, "1647 23585 26 -5 31 -20"], [13, "1788 23538 -23 9 -12 9"], [13, "1728 23543 17 23 21 21 25 14 26 2"], [13, "1899 23474 29 -3 29 -8 17 -2"], [13, "1940 23399 14 17 1 30 0 29 -1 30 0 29 -1 30 -2 30 0 26"], [13, "1944 23477 -8 27 -14 26 -17 25 -15 18"], [13, "1957 23510 17 16"], [13, "2022 23408 6 24 -12 27 -16 26 -21 26"], [13, "2036 23436 16 22 20 22 25 14 28 5"], [13, "2004 23504 29 -3 26 -4"], [13, "1986 23539 22 25"], [13, "2017 23522 17 22"], [13, "2057 23516 4 24 -10 28 -10 14"], [13, "1984 23595 29 1 29 -3 30 -3 37 4"], [13, "2205 23449 29 1 29 -5 29 -5 30 -5 13 2"], [13, "2256 23399 13 21 0 30 -1 29 3 25"], [13, "2260 23450 -17 24 -21 21 -24 17 -17 8"], [13, "2276 23451 21 21 24 17 27 13 38 3"], [13, "2224 23520 14 23 9 33"], [13, "2238 23524 28 -3 29 -7 19 13 -7 29 -2 19"], [13, "2246 23554 27 -7 15 0"], [13, "2251 23578 29 -6 12 2"], [13, "2192 23603 29 1 29 -4 30 -2 30 -3 30 -2 26 6"], [6, "2624 23371 24 0 25 0 25 0 25 0 25 0 25 0 25 3 23 8 21 14 16 19 10 23 4 24 0 25 -1 25 0 24 -1 24 -1 24 -4 23 -9 22 -16 19 -20 14 -23 8 -25 3 -25 0 -25 -1 -24 1 -25 0 -24 0 -24 1 -24 -2 -22 -8 -19 -15 -15 -19 -9 -22 -2 -25 0 -25 0 -25 1 -26 0 -25 0 -25 3 -24 10 -23 15 -18 20 -14 23 -7 25 -2 25 0 26 0 25 -1 19 0"], [7, "2661 23409 21 17"], [7, "2635 23449 26 -1 26 -5 17 -2"], [7, "2639 23462 11 15"], [7, "2687 23455 -5 23 -8 9"], [7, "2603 23495 25 0 26 -5 26 -6 18 0"], [7, "2616 23524 26 -3 26 -6 29 -2"], [7, "2657 23498 7 20 -2 26 -4 24 -21 -6"], [7, "2630 23539 -11 31"], [7, "2668 23533 18 12"], [7, "2758 23431 -9 18 -23 11"], [7, "2714 23453 8 23 -3 26 -6 26 -10 24 -15 23"], [7, "2728 23494 22 -6 26 -5 20 2"], [7, "2752 23495 9 14 -1 26 -2 26 -2 27 -2 20"], [8, "2902 23358 22 -21 21 -21 7 -8"], [8, "2922 23428 29 -9 31 -11"], [5, "812 23775 20 14 4 8"], [5, "790 23820 21 18"], [5, "802 23926 0 -21 12 -21 11 -21 6 -11"], [5, "858 23786 24 0 24 -5 20 -2"], [5, "863 23813 23 -1 24 -4 12 0"], [5, "887 23759 9 18 -1 24 -5 30"], [5, "841 23838 23 -1 24 -4 24 -4 24 -2 31 2"], [5, "864 23851 6 21 -2 24 -4 24 -3 14"], [5, "871 23858 22 -3 24 -1 0 24 1 24 0 24 -11 17 -14 -8"], [5, "871 23883 27 -4"], [5, "869 23907 30 -3"], [5, "1019 23794 23 -2 26 -5"], [5, "1017 23833 23 -4 21 -4"], [5, "1039 23798 7 15 0 25 0 24 -4 9"], [5, "1007 23886 21 -2 22 -11 25 -12"], [5, "1073 23777 10 19 3 24 6 25"], [5, "1088 23783 24 -2 24 -4 22 3 -2 23 -5 23 -5 19"], [5, "1098 23813 24 -5 16 0"], [5, "1096 23842 22 -6 20 -3"], [5, "1108 23786 8 12 0 24 0 24 -1 24 -4 30"], [5, "1080 23875 24 0 24 -5 16 0"], [5, "1054 23906 24 1 24 -3 24 -2 24 -2 30 4"], [5, "1253 23771 23 20"], [5, "1234 23819 20 16"], [5, "1247 23928 -2 -22 12 -21 12 -21 7 -12"], [5, "1299 23780 8 21 -5 23 -21 22"], [5, "1313 23780 21 -4 16 7 -3 23 9 21 23 -1 15 0"], [5, "1302 23854 24 -5 22 -1 -4 24 -11 21 -18 16 -22 10 -17 4"], [5, "1291 23867 19 12 17 17 18 17 20 13 24 4 25 2"], [5, "1477 23777 10 20 0 25 -2 24 -3 24 -8 23 -15 29"], [5, "1494 23780 23 -1 23 -5 24 -5 21 6 1 22 2 24 1 25 2 24 2 24 -6 22 -24 -9"], [5, "1511 23821 24 -2 29 -7"], [5, "1507 23856 24 -2 23 -5 12 0"], [5, "1524 23782 11 5 1 24 0 25 0 24 1 24 0 27"], [5, "1697 23781 23 1 24 -5 20 -1"], [5, "1724 23791 0 19 -14 20 14 4 24 -7 11 -1"], [5, "1748 23804 17 25"], [5, "1701 23865 23 -1 24 -6 14 0"], [5, "1724 23834 8 20 1 25 -4 13"], [5, "1686 23902 22 3 23 -8 23 -8 17 -6"], [5, "1782 23803 7 19 1 24 1 28"], [5, "1820 23768 13 15 1 24 0 24 0 24 2 24 2 24 -4 22 -29 -14"], [5, "1934 23773 4 16 -10 22 -9 16"], [5, "1905 23827 10 20 2 24 2 24 3 12"], [5, "1918 23833 23 -4 21 -2 2 24 0 24 -2 24 -1 16"], [5, "1925 23864 25 -5"], [5, "1925 23903 23 -8"], [5, "2008 23758 7 20 -9 22 -11 21 -17 24"], [5, "1999 23825 23 -5 24 -5 7 20 0 25 0 24 -4 24 -9 22 -21 -6 -10 -7"], [5, "1989 23857 19 15 4 7"], [5, "2159 23772 8 22 -1 24 -2 24 -2 24 -4 24 -3 29"], [5, "2173 23777 23 0 24 -2 24 -3 24 -1 14 8 -2 25 -1 24 0 24 0 25 1 24 -4 22 1 10"], [5, "2207 23788 -4 20 -16 18 -11 9"], [5, "2210 23808 24 -5 0 14 -14 19 -19 15 -29 10"], [5, "2203 23822 18 14 20 14 30 6"], [5, "2213 23852 14 13"], [5, "2208 23873 20 21"], [5, "2163 23915 16 -4 24 -1 24 -1 24 0 13 3"], [5, "2399 23787 11 18 0 24 -2 25 -5 23 -9 23 -16 19 -16 11"], [5, "2459 23767 9 20 -2 24 -5 11"], [5, "2413 23831 24 0 24 -4 23 -3"], [5, "2411 23874 23 -4 23 -4 19 2 -1 24 -2 25 0 24 2 9"], [5, "2613 23912 10 17 -8 18 -5 7"], [5, "2756 23788 2 21 -13 20 -7 8"], [5, "2756 23820 24 -3 24 -5 25 -3"], [5, "2786 23767 10 16 -1 24 -1 24 -5 18"], [5, "2725 23862 23 -1 24 -5 24 -3 24 -3 24 -3 15 4"], [5, "2768 23867 -2 22 -14 19 -18 16 -23 11"], [5, "2792 23857 9 19 -3 24 3 24 17 14 24 3 24 -2 12 -18 0 -22"], [5, "2995 23818 24 -1 23 -6 29 -5"], [5, "2992 23854 24 -2 23 -5 24 -4 31 2"], [5, "3009 23788 9 19 1 25 -3 23 -11 22 -12 10"], [5, "3041 23766 11 17 1 24 1 25 1 24 0 24 1 24"], [5, "2954 23775 23 19"], [5, "2927 23846 24 -6 21 -2 -7 23 8 22 1 17"], [5, "2932 23912 22 -4 24 -3 23 6 23 7 23 7 24 2 24 -3 16 -5"], [5, "3152 23805 12 20 3 24 1 25 2 24 5 18"], [5, "3168 23809 22 4 24 -2 24 -3 23 -3 24 -4 11 10 -3 24 -2 25 -3 23 -8 23 -2 16"], [5, "3199 23837 9 21 4 19"], [5, "3211 23845 22 -6 17 8 -10 17"], [5, "3213 23875 22 -6 14 2"], [5, "3181 23909 14 -5 24 -2 24 -2 26 -3"], [5, "3389 23826 8 20 -2 24 3 17 25 -15"], [5, "3426 23786 9 14 -2 24 -2 24 -2 24 -2 24 -4 24 -1 23"], [5, "3479 23784 3 20 -10 22 -14 20 -6 8"], [5, "3466 23840 24 -4 23 -6 21 -3"], [5, "3488 23843 6 21 -6 23 -14 19 -21 13 -23 7"], [5, "3451 23865 17 15 14 19 16 19 19 13 24 6 11 2"], [5, "3641 23776 22 21"], [5, "3610 23835 24 -2 23 -6 21 -4"], [5, "3619 23863 10 22"], [5, "3662 23847 1 21 -13 28"], [5, "3605 23910 23 0 22 -9 27 -11"], [5, "3712 23778 12 10 -2 24 -1 25 -1 24 -4 14"], [5, "3727 23833 22 -9 21 -2"], [5, "3681 23882 10 20 4 24 2 15"], [5, "3693 23882 23 -1 23 -5 20 8 -8 23 -8 8"], [5, "3700 23922 22 0 24 -3 10 3"], [5, "3855 23921 11 16 -8 18 -5 7"], [5, "3970 23800 23 -6 -1 18 2 22 7 21 -22 -4"], [5, "3951 23794 10 21 2 24 1 24 0 24 -1 24 -2 31"], [5, "4036 23827 24 0 23 -7 17 -1"], [5, "4060 23784 7 17 -6 23 -10 23 -19 23"], [5, "4054 23853 1 24 -3 24 -3 23"], [5, "4061 23853 22 -4 8 18 1 25 2 24 -23 1"], [5, "4060 23877 17 -3"], [5, "4057 23899 19 -4"], [5, "4007 23819 13 14"], [5, "3990 23877 23 -5 1 19 6 22 -1 11"], [5, "3987 23921 23 3 23 8 23 9 23 7 24 -1 19 -4"], [5, "4169 23802 10 21 2 24 0 24 0 24 2 17"], [5, "4183 23810 22 -6 11 14 2 24 2 24 1 24 1 27"], [5, "4187 23859 20 -6"], [5, "4187 23910 22 -7"], [5, "4227 23834 23 0 24 -5 23 -5 24 -5 10 2"], [5, "4282 23775 11 18 0 24 2 24 2 24 3 25 2 24 0 17 -19 0 -13 -4"], [5, "4239 23863 19 14 5 7"], [5, "4396 23834 24 -3 23 -8 15 -2"], [5, "4425 23772 11 17 -1 25 1 24 1 24 2 24 1 24 -2 18 -28 -9"], [5, "4384 23894 20 -7 19 -15 20 -15 13 -9"], [5, "4459 23832 23 -4 23 -9 24 -6"], [5, "4478 23766 10 20 2 24 4 24 7 24 9 22 12 21 15 19 21 12 7 -23 2 -19"], [5, "4529 23837 -4 21 -14 20 -19 15 -21 11 -9 4"], [5, "4511 23779 27 16"], [5, "4630 23810 14 19 5 24 3 24 4 24 6 18"], [5, "4640 23813 22 2 24 -3 24 -4 24 -5 24 -5 10 12 -1 24 -1 24 -1 24 -6 23 0 14"], [5, "4677 23843 11 20 5 19"], [5, "4688 23846 22 -8 17 8 -9 16"], [5, "4693 23877 23 -7 13 1"], [5, "4667 23915 14 -5 24 -4 24 -3 25 -3"], [5, "4894 23937 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "436 24262 -14 22 -14 23 -15 23 -14 22 -15 23 -14 22 2 15 27 -2 27 -1 8 19 -2 27 -2 27 -2 27 15 -22 14 -23 14 -23 14 -23 14 -22 15 -23 -2 -16 -27 2 -27 1 -8 -19 2 -27 2 -27 2 -27"], [13, "832 24273 29 0 29 -7 38 -5"], [13, "817 24309 15 23 7 29 6 14"], [13, "834 24315 26 -2 29 -5 30 -6 21 14 -7 28 -8 33"], [13, "853 24341 29 -5 25 -2"], [13, "853 24367 23 0 30 -4 11 -2"], [13, "863 24283 14 12 1 30 2 30 0 30 -8 28 -20 22 -26 13 -31 9"], [13, "813 24386 28 9 23 18 24 18 25 16 27 11 30 2 24 -1"], [13, "1074 24324 -4 29 -5 17"], [13, "1112 24317 23 19"], [13, "1098 24253 13 19 -2 29 -2 30 -3 29 -3 30 -3 29 -5 29 0 16"], [13, "1146 24317 30 -2 29 -7 27 4 -8 29 -11 16"], [13, "1125 24373 29 0 29 -4 30 -3 29 -2 32 4"], [13, "1174 24255 12 19 -3 30 -3 30 -4 30 -6 29 -12 27 -22 20 -27 12"], [13, "1182 24378 13 26 18 25 21 21 28 9 14 3"], [13, "1384 24261 29 0 29 -6 29 -6 12 0"], [13, "1366 24296 16 23 6 29 7 15"], [13, "1382 24302 26 -1 29 -6 29 -6 25 10 -7 29 -9 38"], [13, "1401 24331 29 -6 27 -2"], [13, "1399 24356 23 0 29 -5 13 -2"], [13, "1418 24268 13 11 1 30 1 30 0 30 -7 29 -18 23 -26 14 -37 12"], [13, "1363 24375 28 9 24 18 23 17 25 17 27 12 30 2 29 -1"], [13, "1710 24254 -28 5 -25 15 -27 12"], [13, "1613 24327 29 -2 28 -8 34 -6"], [13, "1663 24274 8 18 0 30 0 29 0 30 -1 29 0 30 2 10"], [13, "1665 24323 -10 27 -17 25 -18 23 -11 11"], [13, "1678 24340 23 25"], [13, "1753 24237 0 24 -15 25 -19 18"], [13, "1752 24281 28 -9 5 16 -20 24"], [13, "1726 24318 29 -3 29 -7 20 11 -16 34"], [13, "1725 24347 30 -5 22 0"], [13, "1722 24368 29 -2 30 -5 18 2"], [13, "1711 24393 -7 29 -4 11"], [13, "1725 24408 13 25 26 14 30 2 15 -16 -10 -26"], [13, "1752 24385 18 17"], [13, "1802 24380 25 17 7 10"], [6, "2076 24209 25 0 26 0 26 -1 25 -1 25 -1 25 -1 25 1 23 6 20 13 16 17 10 22 3 25 -1 25 0 25 -1 25 0 26 0 26 -3 25 -9 24 -15 21 -19 16 -23 10 -25 3 -25 0 -25 0 -25 0 -26 0 -25 0 -26 0 -25 -2 -24 -8 -21 -14 -17 -19 -10 -22 -4 -23 -1 -24 0 -25 0 -24 0 -24 0 -25 4 -24 10 -23 16 -20 21 -15 25 -10 25 -4 26 -2 26 -3 25 -2 19 -1"], [7, "2101 24239 23 18"], [7, "2078 24275 26 -1 26 -5 21 -2"], [7, "2085 24292 12 16"], [7, "2133 24284 -4 23 -9 10"], [7, "2044 24327 25 0 26 -4 26 -5 23 -1"], [7, "2058 24355 26 -1 25 -6 34 -3"], [7, "2103 24329 7 20 -1 27 -1 26 -24 -5"], [7, "2077 24371 -11 33"], [7, "2114 24368 19 14"], [7, "2208 24260 -8 19 -24 12"], [7, "2161 24283 8 22 -2 26 -4 26 -9 25 -18 28"], [7, "2170 24329 22 -6 26 -5 23 2"], [7, "2199 24330 10 13 -1 27 -1 26 -2 27 -1 26"], [8, "2352 24196 21 -21 21 -21 8 -8"], [8, "2372 24266 28 -9 32 -11"], [5, "802 24685 23 -3 24 -6 23 -5 24 -5 24 -2 9 2"], [5, "834 24608 16 15 1 24 1 24 -2 24 -5 24 -10 22 -17 17 -19 14 -8 3"], [5, "858 24686 13 20 16 18 18 18 18 15 24 5 19 3"], [5, "1061 24617 24 3 24 -3 24 -2 19 0"], [5, "1055 24646 10 20 3 24 4 20"], [5, "1071 24650 19 1 24 -4 24 -1 9 17 -7 24 -5 20"], [5, "1081 24677 24 -3 19 0"], [5, "1095 24656 6 19 -4 25"], [5, "1072 24707 23 -5 26 -3"], [5, "1030 24688 9 21 -2 24 9 15 24 -5 24 -4 24 -3 25 0 13 -4"], [5, "1160 24680 8 18 -4 24 -4 24 -2 13"], [5, "1235 24673 24 -1 24 -6 20 -1"], [5, "1266 24608 11 15 -1 24 -1 24 -1 24 -1 24 -2 24 -2 24 0 11"], [5, "1270 24678 -7 21 -12 21 -15 20 -9 9"], [5, "1279 24690 16 14"], [5, "1378 24635 -21 4 -25 14"], [5, "1310 24642 8 21 -2 24 -4 24 -8 23 -18 26"], [5, "1324 24688 24 -5 21 3 -6 23 -10 22 -16 18 -28 10"], [5, "1320 24702 15 18 14 20 17 17 22 9 13 3"], [5, "1465 24662 23 -2 24 -7 16 -1"], [5, "1497 24604 11 17 0 24 0 24 1 24 2 24 1 24 -10 12 -15 -6"], [5, "1455 24719 19 -4 21 -12 20 -13 14 -10"], [5, "1535 24664 24 -3 24 -5 23 -4 17 3"], [5, "1576 24663 9 12 2 24 1 24 2 24 -9 15 -21 -10"], [5, "1726 24628 23 -1 24 -6 23 -6 16 -1"], [5, "1685 24692 22 2 24 -5 24 -4 24 -4 24 -4 24 -3 24 -3 13 6"], [5, "1731 24647 11 19 1 24 -1 24 -7 23 -13 20 -12 9"], [5, "1782 24625 12 3 2 24 2 24 2 24 2 24 3 24 2 30"], [5, "1939 24749 11 16 -8 18 -5 7"], [5, "2052 24622 1 21 -12 21 -9 21 25 -3"], [5, "2071 24656 -3 21 -14 20 -10 19 23 -6 9 -4"], [5, "2027 24753 22 -5 20 -13 11 -7"], [5, "2114 24614 23 15"], [5, "2096 24645 -4 30"], [5, "2104 24649 21 -2 23 -5 23 2 -12 19"], [5, "2107 24672 -3 21 -18 23"], [5, "2099 24707 5 24 -1 24 1 22"], [5, "2124 24690 23 -3 29 -6"], [5, "2144 24696 -13 17"], [5, "2120 24713 6 22 0 25 1 10"], [5, "2129 24715 23 -4 21 2 1 24 0 24 -2 14"], [5, "2129 24736 29 -5"], [5, "2131 24765 23 -6 10 0"], [5, "2299 24614 21 11 9 11"], [5, "2261 24673 23 -1 23 -5 24 -4 10 1"], [5, "2308 24699 22 6 -1 21 -8 23 -13 18 -23 -13"], [5, "2301 24676 0 19 -12 21 -15 19 -17 17 -8 6"], [5, "2368 24612 6 20 -6 23 -12 21 -9 12"], [5, "2358 24673 24 -4 23 -7 16 0"], [5, "2380 24676 9 19 -6 23 -10 22 -19 14 -19 7"], [5, "2347 24700 18 16 14 19 16 18 20 13 31 7"], [5, "2572 24613 -22 2 -23 9 -27 9"], [5, "2480 24665 22 1 24 -5 23 -4 21 -1"], [5, "2531 24630 9 5 -2 24 -3 24 -3 24 -2 24 -3 24 -2 19"], [5, "2529 24665 -10 22 -15 18 -18 17 -15 12"], [5, "2540 24690 22 17"], [5, "2574 24669 7 17 2 24 2 23"], [5, "2588 24673 20 -6 23 -3 4 19 -12 20"], [5, "2586 24717 22 -6 27 1"], [5, "2734 24610 6 20 -12 21 -12 21 -14 20 -9 9"], [5, "2726 24669 5 23 2 24 0 24 0 24 2 12"], [5, "2759 24622 12 19 8 26"], [5, "2769 24618 21 -1 23 -6 16 11 -11 21"], [5, "2782 24656 22 -2 27 -1"], [5, "2748 24695 23 -3 24 -5 24 -5 23 -5 24 2"], [5, "2791 24658 8 12 3 24 2 24 2 24 3 24 1 17"], [5, "2796 24691 -11 22 -15 19 -22 17"], [5, "2810 24690 15 18 18 17 21 10 24 3"], [5, "2965 24641 24 1 24 -5 24 -5 30 -5"], [5, "3006 24604 6 20 -9 22 -10 22 -13 21 -14 19 -16 18 -22 20"], [5, "2967 24691 8 22 -1 24 -3 24 0 20"], [5, "3006 24676 22 -2 23 -8 7 13 -15 16"], [5, "3031 24694 14 18 4 24 -1 24 -10 21 -21 -11"], [5, "2987 24724 24 -2 24 -5 24 -4 24 -3 13 3"], [5, "3177 24644 24 -1 31 -4"], [5, "3202 24604 9 18 -1 24 -6 24"], [5, "3148 24684 23 2 23 -5 24 -4 24 -5 11 2"], [5, "3260 24632 -18 11 -13 20 -16 19 -16 18 -16 18 -18 17 -23 15"], [5, "3185 24704 6 22 -1 25 -1 18"], [5, "3195 24709 23 -7 13 12 0 25 -2 24 1 12"], [5, "3199 24732 22 -4"], [5, "3197 24759 25 -1"], [5, "3281 24652 21 -9 5 15 -12 21 10 18 14 19 -1 24 -20 -5 -7 -5"], [5, "3260 24642 10 11 -1 25 0 24 0 24 -1 24 0 25 -1 28"], [5, "3423 24634 23 0 24 -5 32 -4"], [5, "3405 24665 11 20 5 24 3 11"], [5, "3418 24666 21 0 24 -5 24 -4 18 10 -8 23 -8 28"], [5, "3434 24688 24 -4 21 -1"], [5, "3429 24712 19 0 23 -4 10 -1"], [5, "3446 24641 10 10 -1 24 0 24 -2 24 -8 23 -17 17 -21 11 -28 7"], [5, "3401 24723 22 8 19 15 19 15 20 13 22 10 24 1 18 -1"], [5, "3614 24623 22 20"], [5, "3602 24662 19 16"], [5, "3607 24766 0 -22 12 -21 12 -21 4 -8"], [5, "3690 24603 24 18"], [5, "3660 24644 23 1 24 -4 24 -4 19 -2"], [5, "3698 24651 -16 17 -6 18 24 -6 22 -4"], [5, "3716 24660 17 17 3 8"], [5, "3656 24703 3 22 -10 22 -22 16"], [5, "3689 24704 4 22 -2 24 -1 12"], [5, "3714 24699 5 22 -2 24 8 21 24 3 16 -13 2 -19"], [5, "3824 24656 8 20 4 24 1 9"], [5, "3832 24663 23 -6 24 -2 6 19 -6 23 -7 8"], [5, "3842 24680 32 -4"], [5, "3840 24707 23 -4 11 -4"], [5, "3852 24610 10 9 -1 24 -1 24 -1 24 -1 24 -2 24 -3 24 1 9"], [5, "3894 24631 23 1 23 -3 -7 19 -16 18 -7 19 24 -4 24 -2 22 3 -2 24 -6 23 -9 22 -15 19 -24 -14"], [5, "3917 24689 -1 20 -16 19 -9 7"], [5, "3945 24687 1 20 -13 21 -16 18 -23 18"], [5, "4099 24776 -9 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [14, "278 19272 29 -1 29 0 29 -1 28 0 29 1 29 0 29 1 29 0 30 1 31 0 31 -1 31 -1 32 -2 32 -2 32 -2 32 -3 31 -2 32 -2 31 -1 30 -1 31 0 30 1 30 1 29 1 30 1 30 1 30 1 30 1 30 0 31 1 31 -1 30 0 31 0 31 0 31 1 30 1 29 2 30 1 29 2 28 3 28 1 28 2 28 1 28 0 29 0 28 -2 29 -1 29 -2 30 -2 30 -2 30 -1 31 -1 31 -1 30 0 31 -1 31 1 30 0 30 0 30 -1 29 0 30 -1 30 -2 30 -1 30 -2 30 -1 31 -1 31 0 31 0 32 1 32 1 32 2 31 3 32 2 32 2 31 2 30 1 30 1 30 1 29 0 29 -1 29 0 29 -1 29 0 28 0 29 1 30 0 29 1 30 1 30 1 30 0 30 0 30 -1 30 -1 30 -2 29 -2 29 -2 29 -3 28 -2 28 -2 29 -1 28 -1 29 0 29 1 30 0 30 1 31 2 31 0 31 1 32 0 32 0 31 0 32 0 31 -1 31 0 31 1 31 1 30 1 30 2 30 2 30 2 29 2 31 2 30 2 30 0 31 1 31 -1 31 -1 31 -1 31 -2 31 -1 31 -2 30 -1 30 -1 29 -1 28 0 29 0 28 0 28 0 28 0 28 0 28 -2 29 -1 29 -2 30 -1 29 -2 30 -2 31 -1 30 0 31 0 30 1 31 2 30 2 29 2 30 2 30 2 29 2 29 1 30 1 30 0 30 0 30 0 31 -1 31 0 32 0 32 1 32 1 32 1 32 1 32 1 31 1 31 0 30 0 30 -1 30 -1 29 -2 29 -2 29 -3 29 -2 30 -2 29 -2 29 -1 30 -1 30 0 30 1 30 1 31 0 30 1 30 0 29 5 29 5 25 12 26 13 20 20 20 21 13 25 12 27 7 30 3 31 1 32 0 32 0 32 1 33 1 32 1 31 2 31 1 30 2 30 1 29 1 29 1 28 0 29 1 29 0 29 0 29 -1 30 0 30 1 30 0 30 1 30 1 30 1 29 1 29 2 28 1 28 1 28 1 28 1 28 0 29 -1 30 -1 30 -1 31 -2 32 -2 32 -2 32 -1 32 -2 31 -1 32 -2 31 0 30 -1 30 0 30 0 30 1 30 0 30 0 31 0 31 0 31 0 31 -1 32 -1 31 -1 31 0 30 -1 30 -1 29 0 29 0 28 1 28 1 27 2 28 1 28 2 29 2 29 2 29 2 30 2 30 1 31 1 30 0 31 0 30 0 30 -1 29 -1 29 0 30 -1 29 -1 29 0 30 0 31 0 31 1 32 0 32 0 32 1 33 0 32 -1 32 0 31 -1 31 -2 30 -1 30 -2 29 -2 29 -2 29 -2 29 -1 29 -2 30 0 30 0 30 0 30 1 30 1 30 1 30 1 29 1 29 1 29 1 28 1 27 0 28 1 28 0 29 -1 29 0 29 0 31 1 31 0 31 1 32 1 31 1 32 2 31 1 31 2 31 2 30 1 30 1 30 0 30 0 30 -1 31 -1 31 -1 31 -2 32 -1 31 -2 32 -2 31 -1 31 -1 31 -1 30 0 29 -1 28 0 28 1 28 0 28 0 28 0 28 -1 29 0 29 -1 30 -1 30 -1 30 -1 30 -2 31 0 30 -1 29 0 30 0 29 1 29 1 29 2 29 2 29 2 30 2 31 2 31 1 32 2 32 1 33 0 32 0 32 0 32 0 31 0 31 -1 30 0 30 -1 29 0 29 1 29 0 30 1 29 0 30 1 31 0 30 0 31 -4 30 -5 29 -14 27 -15 26 -21 21 -23 19 -27 14 -29 11 -31 6 -31 2 -31 1 -31 -1 -31 0 -30 0 -29 1 -30 1 -29 2 -29 1 -29 1 -29 1 -29 1 -30 0 -29 0 -30 0 -31 0 -30 0 -30 1 -30 0 -30 2 -30 1 -29 2 -29 2 -28 2 -29 1 -28 1 -28 1 -28 0 -29 -1 -28 -1 -30 -2 -29 -2 -31 -2 -30 -2 -31 -2 -32 -1 -31 0 -32 -1 -31 0 -31 1 -31 0 -31 0 -30 -1 -31 0 -30 -1 -30 -2 -30 -1 -30 -1 -30 -1 -30 -1 -31 0 -31 1 -31 1 -32 2 -31 2 -31 3 -32 2 -30 2 -31 2 -30 1 -29 0 -30 1 -28 -1 -29 0 -28 -1 -28 0 -28 -1 -28 0 -29 1 -29 0 -29 1 -30 1 -30 0 -30 0 -30 0 -30 -1 -31 -2 -30 -2 -29 -2 -30 -2 -29 -3 -30 -2 -29 -1 -29 -1 -29 0 -29 0 -30 1 -30 1 -31 1 -31 1 -32 1 -31 1 -32 0 -32 0 -32 0 -32 0 -32 -1 -31 1 -31 0 -30 1 -30 2 -30 1 -29 3 -30 2 -29 2 -29 1 -30 1 -30 1 -30 0 -30 -1 -30 -2 -30 -1 -31 -2 -30 -2 -30 -1 -30 -2 -29 0 -29 -1 -29 0 -28 0 -28 0 -28 0 -28 0 -28 -1 -29 -1 -29 -1 -29 -2 -30 -1 -30 -2 -31 -1 -31 -1 -31 1 -31 0 -32 2 -31 1 -30 3 -31 2 -30 2 -31 2 -30 1 -29 1 -30 1 -30 0 -31 0 -30 -1 -31 0 -31 0 -31 0 -32 0 -32 1 -31 1 -32 1 -31 1 -31 1 -30 0 -30 -1 -30 -1 -29 -2 -28 -2 -29 -2 -28 -3 -28 -2 -29 -2 -28 -1 -29 -1 -29 0 -30 0 -30 1 -30 0 -30 1 -30 1 -30 1 -30 0 -30 0 -29 0 -29 -1 -29 0 -29 0 -29 0 -29 1 -29 1 -29 2 -30 2 -31 2 -30 2 -32 2 -31 2 -32 1 -32 0 -32 -2 -31 -6 -30 -10 -28 -15 -26 -18 -22 -23 -19 -24 -13 -27 -12 -28 -4 -30 -4 -29 0 -30 1 -30 0 -30 -1 -31 0 -31 -1 -31 0 -32 -1 -32 0 -32 -1 -32 0 -31 1 -30 1 -30 1 -29 2 -29 1 -28 3 -28 2 -28 2 -28 1 -29 2 -28 1 -30 0 -29 0 -30 0 -30 -1 -31 -1 -30 -1 -29 0 -30 -1 -29 -1 -29 0 -29 -1 -28 0 -29 1 -30 0 -30 0 -30 0 -31 0 -32 0 -32 -1 -33 -1 -32 -2 -32 -1 -32 -2 -31 -2 -31 -2 -30 -1 -30 -2 -30 0 -29 -1 -29 0 -30 1 -30 1 -30 1 -30 2 -31 1 -31 2 -30 1 -30 1 -30 1 -29 0 -29 0 -28 0 -28 0 -27 0 -28 0 -28 0 -28 1 -29 0 -30 2 -30 1 -31 1 -31 2 -31 1 -31 1 -31 1 -31 1 -31 0 -30 -1 -30 -1 -29 -1 -30 -1 -30 -2 -31 -2 -31 -2 -31 -2 -32 -1 -32 -1 -32 -1 -32 0 -32 0 -31 0 -30 0 -30 0 -29 0 -29 0 -29 0 -28 0 -28 -1 -28 -1 -29 -1 -29 -1 -29 0 -30 -1 -30 0 -30 0 -30 1 -30 1 -29 1 -30 2 -28 2 -29 2 -28 2 -29 2 -29 1 -29 2 -30 0 -31 1 -31 0 -32 -1 -32 0 -32 -1 -32 0 -32 -1 -32 0 -31 -1 -31 0 -30 1 -30 0 -29 0 -30 1 -30 0 -29 0 -31 0 -30 -1 -31 -1 -31 -1 -31 -2 -31 -2 -30 -2 -29 -2 -29 -2 -29 -1 -28 -1 -27 -1 -28 0 -28 0 -28 1 -28 1 -29 1 -30 1 -30 1 -30 1 -31 1 -31 1 -31 0 -31 0 -31 0 -30 0 -29 0 -30 0 -30 0 -30 1 -30 0 -30 2 -31 1 -32 2 -32 1 -32 2 -32 1 -32 2 -32 1 -31 0 -31 0 -30 -1 -29 -1 -29 -1 -28 -1 -29 0 -28 3 -28 7 -28 13 -26 15 -24 20 -22 22 -19 27 -14 27 -12 30 -4 30 -3 30 -1 29 0 30 1 7 0"], [9, "470 25689 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "285 25791 11 -29 12 -30 11 -29 11 -29 11 -29 11 -28 21 -19 28 -11 28 -10 28 -10 25 10 21 22 19 24 -11 29 -11 29 -11 29 -13 27 -29 8 -30 8 -29 9 -29 9 -30 8 -29 9 -18 6"], [15, "284 25790 21 -21 22 -22 21 -22 21 -21 27 -28"], [15, "408 25665 3 2"], [15, "464 25567 22 -22 23 9 22 21 17 23 -24 24"], [16, "720 25805 50 2 50 1 50 2 50 1 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 49 -3 50 -4 50 -4 50 -4 50 -3 50 -4 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 -1"], [3, "864 25532 37 31"], [3, "790 25648 37 -9 37 -13 4 25 -2 39 -3 39 13 21 38 -37"], [3, "925 25637 39 -5 37 -13 47 -12"], [3, "919 25686 39 -5 33 -6"], [3, "948 25692 3 38"], [3, "905 25755 36 -6 34 -19 19 -13"], [3, "969 25521 23 25 4 40 8 39 10 38 14 38 19 35 24 31 33 13 8 -50"], [3, "1022 25534 39 31"], [3, "1232 25526 34 29"], [3, "1159 25631 37 -8 36 -12 -1 30 -4 39 -4 40 21 4 29 -29"], [3, "1286 25617 38 -5 38 -14 41 -10"], [3, "1283 25666 39 -6 29 -5"], [3, "1313 25678 2 36"], [3, "1271 25738 37 -8 34 -20 15 -10"], [3, "1330 25509 22 27 3 39 7 39 9 39 14 37 19 35 27 28 23 -17 3 -28"], [3, "1384 25530 35 30"], [3, "1739 25513 -37 -4 -37 15 -38 11 -21 3"], [3, "1602 25590 39 2 38 -6 39 -8 16 1"], [3, "1528 25650 38 2 40 -5 39 -3 39 -2 40 -1 39 -2 33 3 15 6"], [3, "1660 25535 18 32 5 39 2 40 2 40 -1 40 -10 38 -30 4 -25 -14"], [3, "1959 25516 -6 37 -10 34"], [3, "1983 25534 38 0 40 -4 39 -3 36 10 -30 31"], [3, "2016 25603 38 -8 42 -4"], [3, "2005 25555 6 31 -10 38 3 31 39 -9 39 -4 39 2 3 35 -9 39 -14 37 -31 -4 -16 -13"], [3, "1928 25705 38 1 39 -6 40 -5 35 6"], [5, "344 26112 24 -1 24 -5 23 -6 29 -6"], [5, "387 26057 7 18 -9 22 -10 22 -12 22 -13 20 -17 18 -18 15 -9 6"], [5, "348 26143 9 21 0 25 -2 24 1 18"], [5, "377 26164 24 -2 23 -6 22 -4"], [5, "403 26121 9 16 0 24 0 24 -4 13"], [5, "370 26213 24 -2 24 -4 24 -3 23 -2 9 3"], [5, "538 26082 22 4 24 -3 24 -2 25 -2 24 -2 24 -1 23 3 10 6"], [5, "615 26084 5 21 -2 24 -2 24 -2 24 -2 24 -2 32"], [5, "630 26126 19 12 21 20"], [5, "791 26078 24 2 24 -3 24 -3 19 0"], [5, "819 26081 -3 19 -11 13"], [5, "758 26122 12 20 2 24 2 24 4 20"], [5, "770 26123 24 0 24 -4 24 -2 24 -2 24 1 9 18 -2 25 -4 24 -6 23 0 11"], [5, "806 26124 8 16 0 24 3 30"], [5, "843 26120 6 21 0 24 -4 28"], [5, "816 26147 19 -3"], [5, "815 26175 19 -4"], [5, "782 26202 21 -4 25 -1 24 -1 23 1"], [5, "1008 26066 4 17 -9 22 -10 14"], [5, "981 26117 10 20 2 24 2 24 3 12"], [5, "992 26123 23 -4 22 -1 1 24 0 25 -2 24 -1 15"], [5, "998 26156 25 -4"], [5, "999 26193 23 -8"], [5, "1084 26056 7 20 -10 22 -11 21 -16 22"], [5, "1076 26116 24 -4 23 -4 7 21 0 24 0 24 -4 24 -10 21 -21 -8 -9 -6"], [5, "1065 26152 19 15 4 8"], [5, "1189 26119 23 -3 24 -7 14 -1"], [5, "1219 26061 11 14 1 24 0 25 -1 24 0 24 -1 24 -2 24 1 10"], [5, "1224 26121 -5 24 -11 21 -13 20 -9 12"], [5, "1237 26140 17 20"], [5, "1275 26087 22 0 24 -5 26 -3"], [5, "1292 26119 24 -2 28 -4"], [5, "1294 26147 24 -4 25 -1"], [5, "1310 26119 6 20 -4 30"], [5, "1286 26182 23 -2 24 -4 24 1"], [5, "1265 26077 9 18 0 24 1 24 0 25 -1 24 1 24 21 -6 24 -3 24 -2 28 3"], [5, "1446 26070 14 18 7 23 9 25"], [5, "1460 26071 22 0 23 -4 24 -5 23 2 0 22 -6 24 -4 23"], [5, "1483 26100 24 -5 22 -2"], [5, "1482 26125 19 -1 23 -4 9 -2"], [5, "1495 26075 11 17 2 24 1 24 2 25 -3 27"], [5, "1474 26164 24 0 23 -5 26 -4"], [5, "1434 26204 23 0 24 -5 24 -3 24 -3 24 -3 25 -3 23 5"], [5, "1686 26068 -3 22 -6 22"], [5, "1695 26079 23 0 24 -4 24 -2 22 6 -19 19"], [5, "1718 26119 23 -5 25 -4"], [5, "1711 26090 4 18 -6 24 3 19 23 -7 24 -3 24 1 2 21 -5 24 -8 22 -19 -2 -10 -7"], [5, "1661 26183 24 0 24 -5 24 -3 21 3"], [5, "1921 26074 10 18 1 24 -1 25 -5 23 -9 23 -15 18 -14 11"], [5, "1939 26082 22 -9 22 -5 0 22 -2 24 -1 24 0 25 3 23 17 15 24 3 23 -6 10 -19 1 -22"], [5, "2179 26059 1 21 -13 20 -15 19 -16 18 -19 15 -14 8"], [5, "2192 26083 13 16 17 18 18 16 22 9 24 3"], [5, "2182 26121 7 17 -1 24 -2 24 0 25 3 15"], [5, "2391 26041 25 16"], [5, "2348 26074 -5 22 -6 18"], [5, "2358 26088 22 -6 24 -5 24 -3 24 -3 10 12 -11 14"], [5, "2366 26109 22 -2 23 -8 10 12 -17 18"], [5, "2398 26128 11 21 2 24 -1 24 -15 9 -19 -10"], [5, "2330 26153 23 1 24 -5 24 -3 24 -3 24 -3 24 -2 13 5"], [5, "2582 26195 11 17 -8 18 -5 7"], [5, "2712 26068 24 2 24 -3 24 -3 20 -1"], [5, "2708 26102 10 19 3 24 4 20"], [5, "2722 26103 19 1 24 -4 24 -3 10 17 -7 23 -5 22"], [5, "2736 26129 24 -3 20 0"], [5, "2748 26107 7 19 -5 25"], [5, "2727 26159 23 -5 27 -5"], [5, "2682 26138 10 21 -2 24 9 15 24 -6 23 -4 24 -3 24 -2 15 -3"], [5, "2816 26133 8 18 -3 24 -4 24 -2 14"], [5, "2973 26049 2 21 -12 21 -15 19 -16 18 -19 15 -11 7"], [5, "2985 26073 13 17 17 17 18 16 22 9 25 3"], [5, "2979 26111 7 18 0 24 0 24 0 24 4 14"], [5, "3137 26074 9 21 0 24 0 24 0 22 -3 24 -1 24 1 12"], [5, "3146 26075 22 2 23 -5 24 -4 24 -3 19 6 0 24 0 24 1 25 1 24 1 24 -3 24 2 11"], [5, "3168 26095 11 8"], [5, "3223 26078 -12 18"], [5, "3174 26113 24 -2 28 -5"], [5, "3160 26139 23 -3 24 -5 24 -3 16 1"], [5, "3192 26082 4 21 -5 24 -11 21 -17 17 -13 8"], [5, "3212 26135 19 14 23 8"], [5, "3187 26161 21 -7 1 21 -14 0"], [5, "3181 26155 1 24 12 17 24 -2 11 -22"], [5, "3149 26221 20 -5 24 -3 24 -2 32 -2"], [5, "3375 26199 11 17 -8 18 -5 7"], [5, "3485 26072 24 0 24 -3 24 -5 31 -4"], [5, "3496 26100 9 20 2 25 -1 24 -3 24 -1 19"], [5, "3508 26102 20 -1 24 -5 21 -1 5 19 2 24 2 24 1 24 -3 23 -23 -7"], [5, "3529 26071 8 16 1 24 1 24 -2 17"], [5, "3522 26134 23 -3 19 -3"], [5, "3460 26168 24 2 23 -5 24 -3 25 -3 24 -3 24 -2 28 5"], [5, "3765 26060 10 16 1 24 -3 23"], [5, "3782 26098 23 -6 17 0"], [5, "3736 26130 11 19 6 27"], [5, "3750 26131 23 0 23 -5 21 7 -11 22"], [5, "3754 26170 21 -6 24 -4 17 3"], [5, "3726 26189 -9 22 -9 16"], [5, "3755 26191 13 24"], [5, "3786 26186 15 27"], [5, "3818 26184 18 16 17 25"], [5, "3912 26122 23 -4 29 -8"], [5, "3937 26064 9 20 -2 24 0 24 0 24 -1 25 0 24 -12 10 -14 -8"], [5, "3900 26185 20 -10 18 -16 21 -18"], [5, "3982 26061 19 15"], [5, "3967 26103 24 -3 27 -6"], [5, "3991 26106 -15 17 10 6 17 -3"], [5, "4005 26110 11 16"], [5, "3968 26150 5 22 -2 24 -5 27"], [5, "3981 26152 22 -5 5 21 1 24 0 24 -18 4"], [5, "3974 26171 18 -3"], [5, "3975 26192 18 -4"], [5, "4037 26068 5 19 -9 23 -11 21 -6 8"], [5, "4031 26129 23 -7 21 -5"], [5, "4043 26134 6 20 -5 24 -12 21 -18 14"], [5, "4017 26157 16 18 13 20 17 17 30 9"], [5, "4177 26054 4 20 -10 22 -13 20 -14 20 -15 16"], [5, "4172 26099 23 -8 10 -2"], [5, "4161 26126 23 -5 20 -4"], [5, "4147 26164 24 -3 22 -9 13 -2"], [5, "4171 26132 9 19 0 24 1 22 20 -12 9 -7"], [5, "4240 26053 11 18 0 24 -4 21"], [5, "4216 26091 14 13"], [5, "4278 26063 -2 18 -15 15"], [5, "4223 26118 8 21 0 24 -1 24 -4 29"], [5, "4233 26121 23 -4 21 0 2 25 2 24 2 24 -3 23 -22 -10"], [5, "4237 26155 24 -6 8 -1"], [5, "4236 26173 22 -4 13 -2"], [5, "4393 26072 21 18"], [5, "4351 26145 23 -5 22 -8 0 18 -2 24 -2 24 13 3 18 -17"], [5, "4424 26134 24 -3 23 -8 25 -5"], [5, "4422 26167 24 -3 18 -3"], [5, "4439 26172 1 22"], [5, "4416 26205 22 -5 21 -12 9 -6"], [5, "4453 26066 13 17 2 24 5 24 5 23 9 23 11 21 17 18 15 -7 2 -20"], [5, "4487 26079 22 18"], [5, "4626 26072 21 19"], [5, "4589 26138 24 -5 22 -7 -1 21 -2 24 -2 24 15 -2 15 -14"], [5, "4666 26134 24 -2 23 -7 23 -4"], [5, "4661 26161 24 -2 17 -2"], [5, "4676 26165 1 22"], [5, "4651 26203 22 -4 21 -11 8 -5"], [5, "4688 26070 13 17 2 24 4 24 5 23 9 23 11 21 16 18 15 -7 2 -19"], [5, "4725 26083 22 20"], [5, "4863 26224 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [8, "460 26442 30 0 30 0 30 0 30 0 30 0"], [8, "700 26442 30 0 30 0 30 0 30 0 30 0"], [8, "940 26442 30 0 30 0 30 0 30 0 30 0"], [8, "1180 26442 30 0 30 0 30 0 30 0 30 0"], [8, "1420 26442 30 0 30 0 30 0 30 0 30 0"], [8, "1660 26442 30 0 30 0 30 0 30 0 30 0"], [8, "1900 26442 30 0 30 0 30 0 30 0 30 0"], [8, "2140 26442 30 0 30 0 30 0 30 0 30 0"], [8, "2380 26442 30 0 30 0 30 0 30 0 30 0"], [8, "2620 26442 30 0 30 0 30 0 30 0 30 0"], [8, "2860 26442 30 0 30 0 30 0 30 0 30 0"], [8, "3100 26442 30 0 30 0 30 0 30 0 30 0"], [8, "3340 26442 30 0 30 0 30 0 30 0 30 0"], [8, "3580 26442 30 0 30 0 30 0 30 0 30 0"], [8, "3820 26442 30 0 30 0 30 0 30 0 30 0"], [8, "4060 26442 30 0 30 0 30 0 30 0 30 0"], [8, "4300 26442 30 0 30 0 30 0 30 0 30 0"], [8, "4540 26442 30 0 30 0 30 0 30 0 30 0"], [8, "4780 26442 30 0 30 0 30 0 30 0 30 0"], [8, "5020 26442 30 0 30 0 30 0 30 0 30 0"], [8, "5260 26442 30 0 30 0 30 0 30 0 30 0"], [8, "5500 26442 30 0 30 0 30 0 30 0 30 0"], [8, "5740 26442 30 5 28 7 27 14 23 19 21 21"], [8, "5900 26622 0 30 0 30 0 30 0 30 0 30"], [8, "5900 26862 0 30 0 30 0 30 0 30 0 30"], [8, "5900 27102 0 30 0 30 0 30 0 30 0 30"], [8, "5900 27342 0 30 0 30 0 30 0 30 0 30"], [8, "5900 27582 0 30 0 30 0 30 0 30 0 30"], [8, "5900 27822 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28062 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28302 0 30 0 30 -2 30 -4 29 -11 28"], [8, "5799 28529 -29 8 -29 5 -30 0 -30 0 -30 0"], [8, "5561 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5321 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5081 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4841 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4601 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4361 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4121 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3881 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3641 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3401 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3161 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2921 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2681 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2441 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2201 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1961 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1721 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1481 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1241 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1001 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "761 28542 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "521 28542 -30 0 -30 0 -30 -5 -29 -7 -27 -14"], [8, "306 28422 -4 -29 -2 -30 0 -30 0 -30 0 -30"], [8, "300 28183 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 27943 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 27703 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 27463 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 27223 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 26983 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 26743 0 -30 0 -30 0 -30 0 -30 1 -30"], [8, "351 26487 23 -19 27 -13 28 -8 30 -5 30 -1"], [14, "281 25275 30 0 29 0 30 0 29 1 29 1 29 1 28 1 29 2 28 1 29 1 29 1 29 0 30 0 30 -1 31 -2 31 -2 32 -2 32 -2 31 -3 32 -1 32 -2 31 0 31 -1 31 1 31 0 30 0 30 1 29 0 30 0 30 -1 30 -1 30 0 31 -1 31 -1 31 0 31 0 31 1 30 1 31 2 30 2 30 3 30 2 29 2 29 2 28 1 28 1 28 0 28 -1 28 -1 28 -1 29 -1 29 -1 30 0 30 0 30 0 30 0 31 1 31 0 30 0 30 -1 31 -1 30 -1 29 -2 30 -2 29 -3 30 -2 29 -1 30 -2 31 -1 30 0 31 1 32 1 31 2 32 1 32 2 32 1 32 1 32 1 31 1 31 0 30 -1 30 0 29 0 29 1 29 1 29 1 29 1 29 2 29 2 30 2 30 1 29 1 31 0 30 -1 30 -1 30 -1 30 -2 29 -3 29 -2 29 -2 29 -1 28 -1 28 -1 29 0 28 0 29 1 29 0 29 0 30 0 30 -1 31 -1 31 -1 32 -1 32 -1 31 -1 32 0 31 0 31 1 31 1 30 2 30 3 30 2 30 2 30 3 30 1 30 1 31 0 31 0 31 0 31 -1 31 -1 31 0 31 -1 31 0 31 1 30 0 30 1 30 0 28 0 29 0 28 0 28 -1 28 -2 28 -2 29 -3 28 -2 29 -2 30 -2 30 -1 30 -1 30 0 30 1 31 1 30 1 30 1 30 2 29 1 30 0 29 1 29 0 30 0 29 0 30 0 30 0 30 0 31 1 31 2 32 2 32 2 32 2 32 2 32 1 31 1 32 0 31 -1 31 -1 30 -1 29 -2 30 -2 29 -2 29 -2 30 -1 29 -1 29 0 30 0 30 0 30 0 30 0 30 5 30 4 27 12 27 12 22 18 20 20 15 24 12 26 6 28 3 30 0 31 -2 32 -2 32 -1 32 -1 32 -1 33 0 32 1 31 1 31 1 30 1 30 2 30 1 29 1 30 1 29 1 30 0 31 0 30 0 31 0 31 0 31 0 30 0 30 1 29 1 29 1 28 1 28 2 27 1 28 2 28 1 28 1 29 1 29 0 30 0 31 -1 30 -1 32 -2 31 -1 31 -2 30 -2 31 -2 30 -1 29 -1 30 -1 30 0 30 0 30 0 31 0 31 0 32 0 32 0 32 0 33 -1 31 -1 32 -1 31 -1 30 -1 29 -1 29 0 29 -1 28 0 28 1 29 1 29 1 29 2 29 2 30 2 30 2 30 2 30 1 30 2 29 1 29 0 29 0 28 0 29 -1 28 0 29 -1 29 0 29 0 31 -1 31 1 31 0 32 0 32 1 33 0 32 1 31 0 32 0 30 -1 30 -1 30 -1 30 -2 30 -2 30 -2 30 -2 30 -2 31 -1 31 -2 31 0 31 -1 31 0 30 1 30 -4 29 -4 28 -11 25 -13 25 -18 20 -21 18 -24 14 -27 12 -28 7 -30 4 -30 2 -30 1 -30 0 -30 1 -30 1 -29 0 -29 1 -28 0 -29 -1 -28 0 -28 -1 -28 0 -29 0 -29 1 -29 1 -30 1 -31 2 -30 2 -32 3 -31 2 -32 2 -31 1 -32 1 -31 0 -31 0 -31 -1 -30 -1 -30 -2 -31 -1 -29 -2 -30 -1 -30 0 -31 0 -30 0 -31 0 -31 0 -31 0 -31 -1 -31 -1 -32 -1 -31 -2 -30 -1 -31 -2 -30 -2 -29 -2 -29 -1 -28 0 -29 0 -28 1 -28 2 -28 2 -28 2 -29 2 -29 2 -29 1 -30 1 -30 0 -30 1 -31 -1 -30 0 -30 0 -30 0 -30 1 -30 1 -29 1 -30 1 -29 1 -29 2 -29 1 -30 0 -30 0 -30 -1 -31 -2 -31 -1 -32 -3 -32 -2 -32 -2 -32 -2 -32 -2 -31 -1 -32 0 -31 0 -31 0 -30 0 -30 1 -29 0 -29 1 -30 -1 -29 0 -29 -1 -30 0 -29 -1 -30 0 -30 0 -31 0 -30 1 -30 2 -30 2 -30 3 -30 2 -29 2 -29 2 -29 1 -28 1 -28 0 -28 0 -28 -1 -29 -1 -28 -1 -29 -1 -30 -1 -30 -1 -30 0 -31 0 -31 0 -31 1 -32 0 -31 -1 -31 0 -31 -1 -31 -2 -30 -2 -30 -2 -30 -2 -30 -2 -30 -2 -30 -1 -30 0 -31 0 -31 1 -31 2 -31 2 -32 1 -31 2 -32 2 -31 1 -31 0 -31 1 -30 0 -30 0 -29 0 -29 0 -29 0 -28 1 -28 1 -28 2 -29 1 -28 2 -29 1 -30 1 -29 1 -30 -1 -30 0 -30 -2 -30 -2 -31 -2 -29 -2 -30 -3 -30 -1 -29 -2 -29 0 -29 -1 -29 0 -29 0 -29 1 -30 0 -30 0 -30 0 -31 -1 -31 0 -32 -1 -32 -1 -32 -1 -32 -1 -32 0 -32 1 -31 1 -31 2 -30 2 -30 3 -30 2 -30 2 -29 2 -29 1 -30 1 -30 0 -30 0 -30 -1 -30 -3 -30 -6 -29 -9 -27 -14 -25 -17 -22 -21 -19 -22 -13 -27 -10 -27 -4 -29 -2 -30 2 -31 2 -31 2 -32 2 -32 1 -33 1 -32 1 -32 1 -32 0 -31 -1 -30 -1 -30 -1 -29 -1 -28 -1 -29 -1 -28 0 -29 -1 -29 0 -29 0 -30 0 -30 0 -30 0 -30 0 -30 0 -29 0 -30 -1 -29 -1 -28 -2 -28 -1 -28 -2 -28 -2 -29 -2 -29 -1 -29 -1 -31 -1 -31 0 -31 0 -32 1 -32 1 -32 2 -32 1 -31 2 -32 1 -30 2 -30 1 -30 0 -30 1 -30 0 -30 0 -30 0 -31 0 -31 0 -31 0 -31 1 -32 0 -31 1 -30 1 -30 2 -29 1 -29 1 -28 1 -28 1 -28 1 -27 -1 -28 0 -28 -1 -29 -2 -30 -1 -29 -2 -31 -2 -30 -2 -31 -2 -31 -1 -30 -1 -30 -1 -30 0 -29 0 -30 0 -29 0 -29 1 -30 0 -31 0 -31 0 -31 0 -32 -1 -33 -1 -32 -1 -32 0 -32 -1 -32 0 -31 -1 -30 1 -30 0 -29 2 -29 1 -29 2 -28 2 -29 2 -30 2 -29 2 -30 1 -30 1 -30 1 -31 3 -29 4 -29 8 -28 13 -25 16 -23 20 -19 22 -17 26 -12 27 -11 30 -3 30 -4 30 -2 30 -2 31 -3 7 -1"], [17, "470 29417 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "416 29523 -23 -20 -23 -21 -21 -23 -20 -23 -18 -26 -13 -28 -5 -31 8 -29 21 -22 28 -11 29 7 22 21 15 6 19 -24 27 -13 29 6 24 19 12 27 -1 29 -11 28 -16 26 -19 24 -21 23 -21 22 -28 26"], [18, "720 29533 50 1 50 1 50 1 50 1 50 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -3 50 -2 50 -3 50 -3 49 -4 50 -3 50 -4 50 -3 50 -4 50 -4 50 -4 33 -3"], [19, "793 29294 39 -2 39 -10 36 -5"], [19, "817 29311 14 29 2 39 1 39 -6 30"], [19, "876 29291 12 34 2 39 1 40 1 39 2 40 1 47"], [19, "841 29355 29 -11"], [19, "841 29397 32 -9"], [19, "785 29466 36 -1 37 -15 36 -16 16 -9"], [19, "931 29286 28 34"], [19, "1015 29257 -4 30 -25 32"], [19, "926 29351 39 -3 38 -11 26 -3"], [19, "914 29416 39 -3 38 -9 39 -8 37 3"], [19, "961 29361 15 31 -4 40 -15 37 -27 29 -16 10"], [19, "983 29412 20 33 25 30 32 19 29 8"], [19, "1374 29238 -37 -4 -37 14 -39 10 -28 3"], [19, "1297 29258 -3 31 -31 25 6 19 37 -1 15 -2"], [19, "1360 29288 -13 31 -31 25 -33 22 -26 26 37 -2 39 -7 35 -1"], [19, "1354 29350 29 41"], [19, "1301 29398 13 27 -3 40 -7 38 -42 -18"], [19, "1232 29432 -22 33 -17 23"], [19, "1360 29424 31 23 18 30"], [19, "1651 29290 -37 9 -33 20 -21 11"], [19, "1551 29370 28 -1 38 -10 38 -11 38 -11 39 -10 20 1"], [19, "1597 29318 15 20 1 40 0 40 -1 40 -5 34 -36 -16"], [19, "1528 29437 32 2 36 -17 36 -17 35 -16"], [19, "1663 29218 17 33 1 40 6 39 9 39 13 37 19 35 23 31 31 25 20 -22 5 -33"], [19, "1740 29364 -5 35 -25 30 -33 22 -32 13"], [19, "1719 29255 44 26"], [20, "318 29853 26 -1 25 -5 27 -5 26 -4 26 -4 29 3"], [20, "383 29800 3 24 -7 25 -11 24 -14 23 -17 20 -20 18 -15 11"], [20, "371 29880 2 26 -2 26 -4 26 -4 24"], [20, "381 29879 24 -4 25 -1 2 25 1 27 2 26 -1 26 -28 -4"], [20, "380 29911 24 -7 10 0"], [20, "376 29943 25 -7 12 1"], [20, "562 29865 25 -1 26 -6 21 -2"], [20, "603 29812 9 21 -2 27 -2 26 -3 26 -2 28"], [20, "601 29867 -11 23 -18 20 -20 18"], [20, "614 29879 16 18"], [20, "642 29842 6 21 -1 26 -2 27 0 17"], [20, "655 29843 22 -4 21 6 -2 26 -1 27 -2 33"], [20, "659 29870 27 -5"], [20, "656 29897 30 -4"], [20, "650 29927 25 -5 10 -3"], [20, "578 29949 -7 25 -9 19"], [20, "600 29956 10 24 20 17 26 7 26 0 7 -19 -7 -21"], [20, "631 29946 20 19"], [20, "694 29943 23 14 6 11"], [20, "827 29824 22 15 4 9"], [20, "808 29867 20 20"], [20, "814 29975 1 -24 13 -23 13 -23 5 -9"], [20, "873 29865 26 0 26 -5 28 -3"], [20, "900 29810 11 17 -1 26 -2 27 -5 21"], [20, "849 29914 26 -1 26 -4 26 -3 26 -3 24 3"], [20, "909 29919 -18 16 -16 21 2 14 26 -6 32 -4"], [20, "929 29939 15 21 14 29"], [20, "1076 29966 12 17 -8 20 -6 8"], [20, "1252 29823 10 22 4 26 2 12"], [20, "1263 29827 23 0 26 -4 24 4 -5 25 -9 30"], [20, "1277 29854 27 -4 14 1"], [20, "1272 29877 26 -5 19 -2"], [20, "1241 29901 6 24 0 34"], [20, "1252 29900 24 -2 26 -4 27 -3 21 10 -5 26 -3 26 -20 3 -8 -4"], [20, "1289 29826 8 20 -2 27 -2 26 -6 26"], [20, "1260 29933 25 0 28 -7"], [20, "1306 29910 12 23"], [20, "1204 29816 23 24"], [20, "1170 29884 25 -3 21 3 -11 24 8 25 -4 21"], [20, "1171 29963 24 0 26 1 25 10 24 10 24 10 26 5 26 -1 17 -4"], [20, "1434 29829 26 0 26 -6 21 -2"], [20, "1460 29837 -1 20 -16 22 16 4 25 -8 12 -2"], [20, "1490 29858 18 28"], [20, "1436 29924 26 -2 26 -7 14 -1"], [20, "1465 29887 8 22 0 26 -4 13"], [20, "1424 29966 23 1 25 -9 24 -9 18 -7"], [20, "1524 29849 8 21 1 26 0 29"], [20, "1563 29811 14 16 -1 26 0 27 0 26 1 26 1 27 -7 21 -28 -14"], [20, "1739 29802 11 19 0 27 -5 25"], [20, "1757 29833 26 -3 21 -3"], [20, "1664 29888 26 0 26 -5 26 -4 26 -3 26 -4 26 -3 22 5"], [20, "1745 29879 7 19 -1 26 -1 27 -1 26 3 10"], [20, "1766 29902 24 12 10 12"], [20, "1913 29852 26 -2 34 -7"], [20, "1905 29880 6 24 16 5 31 -14"], [20, "1962 29864 6 24 -3 18"], [20, "1933 29801 10 18 1 26 0 27 -1 26 -2 26 8 17 28 -19"], [20, "1980 29823 26 -2 25 -5 27 -3 15 2"], [20, "2012 29826 -3 29"], [20, "1986 29851 8 24 0 27 -2 33"], [20, "2003 29856 26 -4 25 -1 3 25 2 26 0 26 -1 11"], [20, "2010 29870 10 19 -2 26 -5 26 -13 23 -22 14 -16 5"], [20, "2034 29944 21 17 14 22"], [20, "2173 29854 26 0 25 -5 26 -6 29 -4"], [20, "2168 29884 13 22 5 22"], [20, "2180 29893 25 -9 15 12 -10 16"], [20, "2187 29924 24 -8 12 0"], [20, "2155 29960 23 1 25 -11 24 -10 12 -5"], [20, "2219 29797 18 14 4 26 7 26 7 26 10 24 11 24 14 22 18 20 23 6 6 -26 2 -9"], [20, "2290 29878 2 24 -10 24 -15 22 -19 19 -23 16"], [20, "2274 29805 23 13 5 7"], [20, "2451 29842 26 1 26 -5 23 -1"], [20, "2483 29793 12 19 -1 26 -2 27 -4 11"], [20, "2397 29889 25 2 26 -3 26 -4 26 -2 27 -2 26 -2 26 1 12 4"], [20, "2544 29822 0 23 -16 21 -17 20 -19 18 -19 18 -21 15 -22 15 -23 13 -16 8"], [20, "2463 29912 7 23 -1 26 -2 30"], [20, "2478 29923 25 -8 24 0 3 24 0 26 -3 24 -15 -4"], [20, "2474 29953 25 -6 10 2"], [20, "2473 29985 24 -5 19 2"], [20, "2713 29804 -3 24 -3 24 -2 24 -3 24 -3 24 -3 23 -2 24 -2 11"], [20, "2712 29804 24 0 24 0 24 0 23 5 16 17 4 24 -11 21 -20 13 -17 5"], [20, "2703 29888 24 0 24 -1 24 1 23 5 16 17 3 23 -7 23 -16 17 -23 7 -24 1 -24 0 -31 0"], [20, "2859 29864 -2 23 -2 24 -2 24 -1 24 12 20 24 4 23 -5 18 -16 16 -14"], [20, "2952 29864 -2 24 -3 24 -2 23 -2 24 -2 23"], [20, "3096 29864 -2 24 -3 23 -3 24 -3 24 -3 23 -4 24 -12 20 -20 13 -24 3 -23 -10"], [20, "3092 29888 -16 -18 -22 -9 -24 3 -20 13 -15 18 -9 22 1 24 9 22 19 15 23 4 23 -6 24 -20"], [20, "3181 29959 12 18 -9 19 -6 9"], [20, "314 30207 26 -4 23 1 -6 25 -9 25 -16 21 -22 13 -11 2"], [20, "317 30232 20 17 20 17 18 25"], [20, "396 30149 6 21 -9 25 -15 25"], [20, "397 30203 25 -9 25 -6 11 14 -9 13"], [20, "405 30218 8 21 -6 26 -10 24 -18 20 -20 11"], [20, "422 30256 13 22 17 20 19 18 27 6"], [20, "648 30154 -6 20 -19 14"], [20, "610 30187 10 22 0 26 10 14 23 -19"], [20, "679 30195 23 -9 14 10 -2 26 -9 24 -20 -7"], [20, "661 30188 9 13 0 26 1 26 0 27 0 23"], [20, "571 30157 23 18"], [20, "547 30227 26 -5 19 5 -8 24 9 25 -2 9"], [20, "545 30294 25 -3 26 -2 25 8 25 10 25 8 26 4 26 -5 11 -2"], [20, "825 30170 7 24 -3 24 25 -8 25 -9 26 -7 26 -5 22 3"], [20, "870 30129 13 20 -4 26 -7 25 -10 25 -11 23 -15 22 -18 20 -24 19"], [20, "859 30240 25 -7 23 -5 1 24 -10 24 -16 21 -23 13 -25 8 -11 2"], [20, "858 30250 22 13 20 18 21 16 23 13 26 2 23 1"], [20, "915 30144 23 14 6 7"], [20, "1039 30202 13 21 4 26 3 26 4 10"], [20, "1051 30204 23 -1 26 -5 26 -3 7 18 -4 26 -4 27 -7 10"], [20, "1067 30242 26 -5 18 -1"], [20, "1079 30136 13 16 0 27 0 26 0 26 0 27 -4 8"], [20, "1068 30282 23 -7 27 -7"], [20, "1170 30168 24 -5 15 10 -12 24 8 20 18 19 1 26 -23 -1 -13 -4"], [20, "1152 30167 10 8 0 26 0 27 0 26 0 26 -1 27 0 23"], [20, "1338 30154 4 22 -13 22 -15 22 -17 20 -15 14"], [20, "1331 30208 1 26 -1 26 -3 26 -4 27 1 9"], [20, "1372 30188 0 22 -20 23"], [20, "1377 30213 26 -3 25 -6 24 -3"], [20, "1342 30261 26 0 26 -5 26 -3 26 -3 24 -1 12 3"], [20, "1405 30151 14 16 -2 27 -2 26 -1 27 -1 26 -1 27 -1 26 -1 24"], [20, "1588 30165 1 23 -14 22 -13 11"], [20, "1595 30201 26 -1 26 -5 32 -3"], [20, "1619 30141 11 17 -1 26 -1 26 -7 22"], [20, "1532 30248 25 0 26 -4 27 -3 26 -2 26 -3 27 -2 22 1 10 3"], [20, "1580 30272 12 22 7 34"], [20, "1597 30271 22 0 26 -4 23 7 -14 29"], [20, "1600 30309 21 1 26 -3 19 2"], [20, "1820 30139 24 20"], [20, "1768 30207 25 -5 25 -7 0 18 -3 26 -2 26 16 -2 20 -18"], [20, "1936 30152 -24 5 -22 15 -8 5"], [20, "1862 30172 10 21 0 26 -4 27 -9 25 -15 21 -15 12"], [20, "1881 30208 26 -1 25 -6 29 -5"], [20, "1906 30212 10 14 -1 26 0 27 -1 26 -2 28"], [20, "1895 30241 25 8 24 10 8 10"], [20, "2111 30183 -24 5 -23 12 -13 6"], [20, "2041 30231 20 0 25 -6 26 -6 26 -6 26 -5 9 2"], [20, "2076 30201 9 14 0 26 0 27 -1 26 -7 19 -20 -11"], [20, "2027 30281 22 2 24 -10 25 -10 20 -9"], [20, "2115 30142 10 22 0 26 4 26 6 26 9 25 11 23 16 21 21 16 11 -19 3 -17"], [20, "2170 30235 -4 23 -18 20 -22 13 -18 7"], [20, "2156 30162 29 18"], [20, "2300 30215 3 9"], [20, "2301 30320 2 10"], [10, "328 30640 31 1 30 0 30 1 30 0 30 1 30 0 29 1 30 1 9 22 -1 31 -1 31 -1 32 -1 31 0 32 -7 25 -30 -1 -31 0 -30 -1 -30 -1 -31 -1 -30 -1 -31 -1 -30 -1 -4 -28 1 -30 0 -31 1 -31 1 -30 1 -31 0 -18"], [10, "321 30668 26 18 26 18 25 18 26 18 26 16 26 -15 26 -17 26 -16 26 -16 25 -16"], [3, "804 30669 5 33 5 34 4 34 5 34 5 33"], [3, "899 30669 -13 31 -13 31 -13 32 -13 31 -13 31 -5 12"], [3, "899 30668 5 34 4 34 5 34 5 34 5 33"], [3, "996 30669 -13 31 -13 32 -14 31 -14 31 -13 32 -5 11"], [3, "1051 30667 -5 34 -6 34 -5 34 -3 34 15 29 33 6 33 -7 26 -20 24 -22"], [3, "1183 30668 -6 34 -5 33 -5 34 -5 34 -5 33"], [3, "1225 30739 34 0 34 1 34 0 34 -1 16 -18 -12 -31 -26 -22 -33 -3 -32 12 -26 21 -17 30 -8 33 5 33 19 27 30 15 34 -1 29 -17 21 -18"], [3, "1430 30667 -4 34 -4 34 -5 34 -4 34 -4 32"], [3, "1423 30714 25 -23 27 -21 33 -6 33 8 13 29 -2 35 -4 33 -4 34 -4 32"], [3, "1626 30582 -5 33 -4 34 -4 33 -4 34 -4 34 -5 34 -4 33 -2 16"], [3, "1611 30713 25 -23 27 -20 33 -6 33 7 13 29 -2 34 -5 34 -5 34 -4 31"], [3, "1949 30675 -5 34 -5 34 -5 34 -5 33 -5 33"], [3, "1943 30712 -22 -25 -32 -12 -33 4 -29 17 -22 25 -13 31 0 34 12 31 26 22 33 5 33 -10 34 -28"], [3, "2055 30676 -30 16 -24 24 -13 31 -1 34 10 31 25 24 32 8 33 -5 28 -20 20 -28 10 -32 -4 -34 -16 -29 -27 -20 -42 -1"], [3, "2387 30678 -15 -30 -33 -7 -33 6 -26 20 -15 31 -5 33 10 31 31 12 34 -3 26 -21 8 -14"], [3, "2320 30640 -26 22 -15 30 -8 33 8 33 11 14"], [3, "2392 30641 -8 33 -9 33 -8 34 7 28 33 6 27 -20 16 -29 8 -34 -7 -33 -12 -32 -23 -25 -31 -15 -33 -8 -33 3 -32 11 -30 16 -23 24 -17 30 -12 32 -3 33 8 33 14 31 25 22 32 13 33 6 34 -5 31 -12 30 -20"], [3, "2405 30641 -9 33 -8 34 -9 33 8 33"], [3, "2523 30590 -5 34 -4 34 -4 34 -4 34 -3 34 -4 34 -4 34 -2 15"], [3, "2507 30724 25 -24 27 -20 33 -6 33 7 13 29 -2 34 -4 33 -4 34 -4 31"], [3, "2756 30676 -30 16 -24 24 -13 31 -2 34 10 32 25 23 32 9 33 -5 27 -20 20 -28 10 -33 -4 -33 -16 -30 -27 -20 -42 -1"], [3, "2961 30581 -5 34 -5 34 -5 34 -5 34 -4 34 -4 33 1 33 28 17 23 -1"], [3, "2913 30665 34 0 34 -1 16 0"], [3, "3060 30669 -4 34 -4 34 -4 33 -5 34 -4 32"], [3, "3054 30718 24 -23 27 -20 33 -6 33 7 13 29 -2 34 -4 34 -4 34 -5 31"], [3, "3184 30719 25 -24 27 -20 33 -6 33 6 13 30 -2 33 -4 34 -4 33 -4 31"], [3, "3516 30672 -3 34 -4 35 -4 34 -3 34 -4 33"], [3, "3514 30709 -23 -26 -31 -12 -33 3 -29 18 -22 26 -11 32 1 34 13 30 27 22 33 5 32 -9 33 -28"], [3, "3586 30584 24 1 -24 -1"], [3, "3588 30668 -4 33 -5 34 -4 34 -5 34 -4 32"], [3, "3656 30581 -3 34 -3 34 -4 33 -3 34 -3 34 -3 34 -4 34 -1 14"], [3, "3704 30784 -4 24 4 -23"], [3, "3920 30705 -23 -25 -31 -12 -34 3 -29 18 -21 26 -11 32 1 34 14 31 26 21 33 5 32 -9 33 -29"], [3, "4037 30670 -30 16 -24 24 -13 31 -1 34 10 32 24 23 32 9 33 -6 28 -19 19 -28 10 -32 -3 -34 -16 -29 -27 -20 -42 -1"], [3, "4194 30671 -5 33 -5 34 -4 34 -5 33 -4 33"], [3, "4186 30718 25 -23 27 -20 33 -6 33 7 14 29 -2 34 -5 34 -4 34 -5 31"], [3, "4319 30719 26 -23 27 -20 33 -7 33 7 14 30 -3 34 -4 33 -6 34 -4 31"], [15, "752 30936 50 2 51 2 52 3 52 1 51 1 51 -1 51 -2 50 -2 50 -2 50 -1 50 0 51 1 52 1 52 0 51 0 51 -1 51 -1 49 0 49 1 48 1 48 3 47 4 49 3 49 2 50 1 50 0 50 -1 50 0 50 0 49 0 49 1 49 1 49 0 50 -2 51 -2 52 -3 53 -2 52 -2 52 -1 52 0 50 1 50 2 50 1 49 0 49 0 50 -1 50 0 51 0 50 1 51 2 49 2 49 1 48 0 48 -1 47 -2 48 -3 49 -3 50 -2 50 -2 51 -1 52 0 51 -1 51 -1 50 -2 50 -3 50 -2 50 -1 51 0 51 1 51 2 52 2 52 2 52 0 51 0 28 -1"], [5, "324 31223 23 -4 -2 17 4 21 -15 10"], [5, "311 31221 9 20 2 24 0 25 0 24 -2 24 2 16"], [5, "381 31218 5 19 -11 22 -11 21 -18 25"], [5, "374 31273 4 23 -1 24 1 26"], [5, "387 31267 23 -4 23 -5 24 -3 9 1"], [5, "421 31206 11 17 -1 24 2 24 1 24 2 24 -1 20 -22 -4"], [5, "392 31283 16 16"], [5, "585 31206 10 13 1 24 0 24 0 24 0 24 -4 18"], [5, "602 31271 23 -6 23 -2"], [5, "522 31336 23 4 24 -3 24 -2 24 -1 24 -1 24 0 14 7"], [5, "759 31197 24 17"], [5, "715 31264 23 -4 22 -9 6 12 -3 24 -2 24 12 5 19 -16"], [5, "810 31204 6 21 -6 24 -16 17"], [5, "819 31206 22 -4 11 12 -3 23 17 13 26 -2"], [5, "810 31276 24 -5 18 5 -6 23 -12 21 -19 14 -29 9"], [5, "800 31283 18 14 16 18 17 17 23 8 26 3"], [5, "1001 31186 -1 19 -15 19 -17 18 -10 7"], [5, "1001 31214 22 -7 23 -2 -11 22 -13 19 -17 18 -19 15 -21 12 -18 4"], [5, "996 31230 21 10 19 14 20 13 22 9 24 -3 12 -2"], [5, "974 31294 11 18 4 24 4 14"], [5, "983 31291 23 -2 23 -5 24 1 3 19 -5 23 -11 11"], [5, "999 31319 23 -5 19 -1"], [5, "1011 31292 6 22 -3 20"], [5, "997 31344 21 -5 24 -4"], [5, "1179 31215 24 -2 23 -6 21 -2"], [5, "1157 31251 23 -1 24 -5 23 -5 31 -4"], [5, "1196 31220 9 19 -1 24 -9 22 -21 20"], [5, "1225 31214 9 19 0 24 1 27"], [5, "1267 31215 6 22 2 29"], [5, "1291 31189 10 19 0 24 2 24 2 24 -17 2 -9 -3"], [5, "1214 31315 24 0 23 -5 28 -3"], [5, "1239 31286 9 18 0 25 -3 15"], [5, "1180 31358 24 0 24 -4 23 -4 24 -2 24 -3 24 3"], [5, "1407 31208 11 20 6 23"], [5, "1421 31211 20 -1 23 -5 12 13 -9 16"], [5, "1426 31250 21 -7 31 -2"], [5, "1374 31273 23 0 24 -4 24 -4 23 -4 24 -2 24 -1 9 3"], [5, "1428 31271 2 19 14 5 24 -5 8 19 -7 23 -13 19 -21 -16"], [5, "1673 31196 -22 2 -22 10 -25 8"], [5, "1585 31251 22 0 23 -5 24 -4 17 -1"], [5, "1635 31216 9 5 -2 24 -2 24 -2 24 -2 24 -2 24 -1 13"], [5, "1635 31248 -10 22 -15 19 -17 17 -12 10"], [5, "1646 31274 20 15"], [5, "1674 31251 7 17 3 24 2 20"], [5, "1687 31259 21 -6 22 -2 2 20 -10 16"], [5, "1691 31297 22 -6 25 1"], [5, "1806 31249 24 -3 26 -7"], [5, "1829 31198 9 19 1 24 1 24 2 24 2 23 1 23 -24 -3"], [5, "1802 31308 18 -9 17 -17 19 -18"], [5, "1877 31203 11 19 4 10"], [5, "1888 31204 23 -4 16 8 -8 9"], [5, "1896 31224 22 -3 13 1"], [5, "1863 31248 10 20 3 10"], [5, "1870 31250 22 -5 -1 19"], [5, "1877 31271 23 -5"], [5, "1907 31238 12 27"], [5, "1917 31237 21 -3 3 16"], [5, "1924 31264 26 -5"], [5, "1861 31296 24 -3 24 -5 23 -5 23 -3 13 2"], [5, "1901 31275 7 19 1 24 2 23 4 20"], [5, "1903 31296 -12 20 -17 17 -14 9"], [5, "1919 31302 18 17 20 11 28 3"], [5, "2054 31184 4 20 -11 21 -12 20 -15 20 -12 12"], [5, "2043 31235 8 21 2 24 0 24 2 32"], [5, "2106 31177 6 19 -9 23 -11 21 -21 23"], [5, "2100 31234 24 -3 23 -5 27 -5"], [5, "2115 31238 8 18 2 24 0 24 1 24 5 30"], [5, "2128 31274 22 -8 14 0"], [5, "2131 31306 22 -7 17 -1"], [5, "2308 31197 10 19 -1 24 -3 15"], [5, "2327 31224 23 -6 18 -2"], [5, "2271 31218 12 19 0 19"], [5, "2240 31269 23 -2 23 -6 24 -4 24 -4 23 -4 24 -4 15 3"], [5, "2311 31261 8 18 1 24 0 17"], [5, "2289 31278 -5 24 -5 13"], [5, "2358 31272 -1 21 -12 21 -15 19 -18 16 -20 13 -24 11"], [5, "2457 31218 23 -5 18 7 -4 24 -5 23"], [5, "2461 31234 4 21 1 23 24 -5 16 6 -3 24 -5 24 -23 1"], [5, "2441 31308 23 -4 25 -15"], [5, "2510 31210 24 -4 26 -3"], [5, "2517 31210 4 21 -3 22"], [5, "2545 31207 6 16 0 24 0 21"], [5, "2529 31224 14 -3"], [5, "2528 31240 13 -4"], [5, "2505 31261 22 -4 28 -13"], [5, "2557 31223 24 -3 -1 16 -16 18 -7 5"], [5, "2564 31238 20 12 14 14"], [5, "2569 31271 -22 7 -27 5"], [5, "2549 31284 4 19 -1 23 1 27"], [5, "2535 31292 -22 16"], [5, "2534 31308 -8 18 -16 11"], [5, "2579 31279 -14 20"], [5, "2557 31294 16 17 19 14 25 5"], [5, "2691 31331 11 16 -13 24"], [5, "2846 31229 -21 5 -21 11 -10 3"], [5, "2787 31272 18 0 24 -5 23 -6 24 -5 27 -2"], [5, "2819 31246 8 13 0 24 -1 24 -1 24 -10 12 -13 -8"], [5, "2772 31311 20 1 22 -9 22 -9 15 -7"], [5, "2856 31193 9 21 0 24 4 23 5 24 9 22 11 21 15 18 19 7 6 -30"], [5, "2897 31274 -4 21 -16 18 -21 11 -14 5"], [5, "2884 31214 25 16"], [5, "3058 31192 2 20 -12 20 -16 19 -17 17 -19 14 -16 10"], [5, "3068 31217 13 18 17 17 17 16 20 12 31 8"], [5, "3034 31275 24 0 23 -3 10 0"], [5, "3004 31305 23 0 24 -3 23 -2 24 -2 25 5"], [5, "3065 31307 -17 15 -15 18 13 6 24 -4 28 -3"], [5, "3089 31322 17 17 11 23"], [5, "3240 31210 24 -1 23 -6 24 -6 10 -1"], [5, "3225 31243 12 19 5 23 5 12"], [5, "3238 31243 21 -2 23 -5 24 -6 20 6 -6 23 -8 23 0 10"], [5, "3251 31268 23 -5 22 -2"], [5, "3252 31287 18 -1 23 -5 11 -2"], [5, "3261 31218 11 9 0 24 1 24 -1 24 -5 23 -15 19 -20 13 -22 8 -10 3"], [5, "3219 31304 23 6 20 14 19 15 21 12 22 9 24 0 21 -1"], [5, "3430 31263 -3 23 -2 10"], [5, "3459 31254 17 14"], [5, "3450 31207 9 16 0 24 -2 24 -1 24 -2 24 -3 24 -1 19"], [5, "3486 31259 23 -2 24 -5 14 11 -12 25"], [5, "3472 31295 24 0 23 -3 24 -2 24 -1 14 4"], [5, "3503 31212 9 17 -2 24 -2 23 -3 24 -6 23 -15 19 -25 13"], [5, "3511 31301 12 21 14 19 18 16 26 6"], [5, "3659 31219 24 -1 23 -5 11 0"], [5, "3664 31239 23 -1 26 -4"], [5, "3639 31265 23 0 24 -6 30 -5"], [5, "3690 31187 6 21 -2 24 -6 23 -10 22 -16 18 -12 7"], [5, "3738 31206 22 -3 2 16 3 20 12 19 -14 7 -16 -7"], [5, "3733 31206 5 18 -1 24 -1 29"], [5, "3678 31293 7 21 -3 29"], [5, "3690 31298 17 -4 24 -3 24 -1 4 20 -2 24 -22 -6"], [5, "3712 31273 9 15 -2 23 -1 24 -1 24 -1 14"], [5, "3896 31201 2 20 -13 20 -15 19 -16 18 -11 9"], [5, "3887 31256 1 23 -3 24 -3 23 -3 30"], [5, "3945 31203 2 21 -11 21 -13 21 -12 14"], [5, "3933 31262 24 -5 23 -5 13 11 -15 15"], [5, "3945 31276 9 17 -2 24 -2 23 -6 20 -21 -12"], [5, "3918 31300 -8 22 -5 9"], [5, "3977 31302 17 17 8 18"], [5, "4132 31180 22 19"], [5, "4088 31221 -4 22 -5 20"], [5, "4092 31231 21 -7 24 -4 24 -4 23 -4 8 13 -13 15"], [5, "4110 31262 23 -2 23 -6 14 0"], [5, "4131 31266 8 18 -2 24 3 19"], [5, "4146 31293 22 -6 11 0"], [5, "4098 31284 1 21 -13 20 -16 17 -9 6"], [5, "4105 31304 16 16 20 14 21 12 22 9 24 0 22 -3"], [5, "4321 31198 4 20 -11 21 -14 20 -14 19 -12 12"], [5, "4309 31253 5 22 0 24 -2 24 0 22"], [5, "4369 31197 24 19"], [5, "4345 31248 23 -1 24 -6 23 -6 10 0"], [5, "4353 31275 13 25"], [5, "4401 31263 3 20 -10 22 -11 16"], [5, "4327 31333 24 -1 24 -4 23 -3 24 -3 26 3"], [5, "4539 31356 -10 16 -19 0 -9 -17 11 -16 19 1 8 18"], [10, "4442 31686 25 0 26 0 25 0 25 0 25 0 25 0 26 0 25 0 25 0 25 1 25 0 25 0 26 0 25 0 25 0 25 0 26 0 25 0 25 -1 25 0"], [10, "5119 31598 10 26 3 39"], [10, "5153 31577 11 23 1 31 2 35"], [10, "5192 31585 31 -3 26 2 -10 30 -19 24 -37 15"], [10, "5190 31604 26 16 23 20 26 16 31 3 14 0"], [10, "5145 31674 9 28 -3 30 1 16"], [10, "5162 31680 28 -1 30 -7 17 15 0 31 -2 32"], [10, "5179 31693 13 23 -4 31 -12 28 -26 15 -30 6"], [10, "5210 31758 26 17 20 23"], [10, "5400 31598 18 23 8 29 12 35"], [10, "5420 31598 29 -3 30 -6 30 -6 25 10 -4 31 -6 30 -15 13"], [10, "5445 31638 30 -8 27 -2"], [10, "5462 31598 10 25 -3 39"], [10, "5444 31680 28 -9 37 -6"], [10, "5402 31709 -6 30 -7 19"], [10, "5436 31712 14 27 25 18 29 6 31 1 15 -17 -17 -29"], [10, "5474 31694 27 21"], [10, "5545 31678 28 12 16 16"], [10, "5742 31564 29 10 9 9"], [10, "5691 31618 29 0 30 -6 31 -6 30 -5 19 2"], [10, "5780 31614 0 25 -17 26 -24 20 -29 11 -40 3"], [10, "5721 31634 27 14 24 19 26 17 27 14 30 3 33 -3"], [10, "5734 31708 9 25 -9 30 -20 23 -11 5"], [10, "5784 31697 9 26 0 30 1 31 2 14"], [8, "277 28997 30 0 30 -1 30 0 30 0 30 1 30 1 30 1 31 2 31 3 31 2 31 2 32 2 32 1 32 1 31 0 32 0 30 -1 31 -2 30 -1 29 -2 30 -1 28 -1 29 0 28 0 29 0 28 0 29 0 29 0 29 -1 30 -1 30 -1 30 -2 30 -2 30 -2 30 -2 30 -1 29 -1 29 0 29 1 29 1 29 1 28 2 29 2 29 2 30 2 30 1 30 1 31 0 31 0 31 0 32 0 32 0 32 0 32 1 31 1 32 1 31 1 30 2 30 1 30 1 30 0 30 0 29 -1 30 -2 30 -2 30 -2 31 -3 30 -2 31 -2 31 -1 30 -1 31 0 30 0 30 0 30 1 29 0 29 1 28 0 28 -1 28 0 28 -1 28 -1 28 0 29 -1 29 1 30 0 29 2 31 1 30 3 31 2 31 2 31 3 30 1 31 2 30 0 30 0 30 0 30 -1 29 -1 30 -1 30 -1 30 -1 31 -1 30 0 32 0 31 1 32 0 32 0 32 0 32 -1 31 -2 31 -1 31 -2 31 -2 29 -3 30 -1 29 -2 29 -1 28 0 29 1 29 1 29 1 29 2 29 2 30 1 30 2 30 1 30 0 30 0 30 0 30 0 29 0 29 1 29 0 29 1 28 1 29 2 28 2 29 1 29 2 29 0 30 1 30 -1 31 -1 32 -1 31 -2 32 -3 32 -2 31 -2 32 -1 31 -2 31 0 31 -1 30 0 30 1 30 0 30 0 30 0 30 0 30 -1 30 -1 31 -1 31 -1 31 0 31 -1 31 0 31 1 30 2 31 1 30 3 29 2 29 3 28 2 29 1 28 2 28 0 28 0 28 0 28 -1 29 -1 29 -1 30 0 30 -1 30 0 31 0 30 1 31 0 30 1 30 4 30 4 27 12 26 12 22 18 20 19 15 23 14 25 7 27 5 28 3 29 1 30 2 30 1 31 2 32 2 31 2 32 2 31 2 31 1 31 0 30 1 30 0 30 -1 30 -1 30 -1 30 -1 31 -1 31 -1 32 -1 32 0 32 0 31 0 32 0 31 0 30 0 30 0 29 0 28 -1 28 -1 28 -1 28 -1 28 -2 29 -2 29 -2 29 -1 30 -1 30 -1 31 -1 30 0 30 1 29 0 29 2 29 1 29 2 29 1 29 2 29 1 29 1 31 1 30 0 32 0 32 0 32 0 32 0 33 0 32 0 31 1 31 1 31 1 30 1 29 1 30 1 29 2 30 1 30 0 30 1 30 -1 31 0 30 -2 31 -1 30 -2 30 -2 30 -2 29 -2 28 -1 28 -1 27 -1 28 -1 28 0 28 0 28 0 30 0 30 1 30 0 31 0 31 0 31 -1 31 0 31 -1 31 -6 30 -5 29 -14 27 -14 27 -20 22 -21 21 -25 16 -25 15 -27 9 -28 6 -28 4 -28 2 -28 2 -28 2 -29 1 -29 0 -29 0 -30 -1 -30 -2 -31 -2 -30 -1 -31 -2 -31 -2 -31 -1 -30 -1 -30 0 -30 0 -30 0 -30 0 -29 0 -30 0 -30 -1 -30 -1 -31 -2 -30 -1 -32 -2 -31 -1 -32 -1 -32 -1 -32 1 -32 1 -31 1 -31 2 -31 2 -31 3 -30 2 -29 2 -29 1 -29 1 -29 0 -28 0 -29 0 -29 -1 -29 0 -30 0 -29 0 -30 1 -30 0 -30 1 -31 1 -29 1 -30 0 -30 0 -29 0 -28 -2 -29 -1 -29 -2 -28 -3 -28 -2 -29 -3 -29 -1 -29 -2 -30 0 -31 -1 -30 1 -32 1 -31 1 -32 1 -32 0 -31 1 -32 0 -31 0 -31 0 -31 -1 -30 0 -30 0 -30 0 -30 1 -30 1 -30 2 -30 2 -30 3 -31 2 -31 2 -31 1 -31 1 -31 1 -31 -1 -31 -1 -30 -1 -30 -2 -29 -1 -29 -2 -29 -1 -28 -1 -28 0 -28 0 -28 0 -28 0 -29 0 -29 0 -29 -1 -29 -1 -30 -2 -31 -1 -30 -2 -31 -2 -30 -1 -31 -1 -30 -1 -30 0 -30 1 -29 2 -30 2 -29 2 -30 2 -29 2 -30 1 -30 1 -31 1 -31 0 -32 0 -31 0 -32 0 -32 0 -32 0 -32 1 -32 1 -31 1 -31 1 -30 1 -30 1 -29 1 -29 -1 -29 0 -29 -2 -29 -1 -29 -3 -30 -2 -29 -3 -30 -2 -30 -1 -30 -2 -31 0 -30 0 -30 0 -29 1 -30 0 -29 1 -29 0 -28 1 -28 -1 -29 0 -28 -1 -28 0 -29 -1 -29 0 -29 1 -30 1 -31 1 -31 2 -31 3 -31 2 -32 2 -31 2 -32 2 -31 1 -31 0 -31 0 -30 -1 -30 -2 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -31 -1 -31 1 -31 0 -31 0 -31 0 -32 -1 -31 -1 -31 -1 -31 -2 -30 -2 -30 -2 -29 -2 -29 -4 -28 -6 -26 -10 -25 -13 -22 -16 -20 -20 -17 -22 -12 -24 -10 -26 -4 -28 -4 -28 0 -29 0 -30 -1 -30 0 -30 0 -30 0 -30 0 -30 1 -29 0 -29 1 -29 1 -29 1 -28 0 -29 1 -29 0 -29 -1 -30 -1 -31 -1 -31 -1 -32 -2 -32 -2 -33 -2 -32 -2 -32 -2 -31 -2 -31 -1 -31 0 -30 0 -30 0 -29 0 -30 1 -30 1 -30 1 -30 0 -30 1 -31 0 -31 0 -31 0 -30 -1 -30 0 -30 0 -29 0 -28 0 -28 0 -28 1 -27 1 -28 2 -28 1 -29 2 -29 2 -30 2 -30 2 -31 1 -31 1 -31 0 -31 0 -30 0 -31 -1 -30 -1 -30 -1 -29 -2 -30 -1 -30 -1 -30 -1 -31 0 -31 -1 -31 0 -33 0 -32 0 -32 0 -32 0 -32 0 -31 -1 -30 0 -30 -2 -29 -1 -29 -2 -28 -1 -28 -2 -29 -1 -28 -1 -29 -1 -30 0 -30 0 -30 1 -30 1 -30 2 -30 1 -29 2 -29 5 -29 6 -28 11 -26 15 -25 18 -23 21 -20 24 -17 26 -14 28 -12 29 -6 30 -6 30 -3 30 -4 31 -3 4 -1"]];

// src/onboarding/guide-board.ts
var WELCOME_FOLDER = "Infinite Boards";
var WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8.board`;
var WELCOME_GUIDE_VERSION = 4;
var WELCOME_BOARD_LATEST_PATH = `${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8 (v${WELCOME_GUIDE_VERSION}).board`;
var FEEDBACK_EMAIL = "wuenhao@hotmail.com";
var WELCOME_DETERMINISTIC_TIMESTAMP = "2026-12-24T00:00:00.000Z";
var WELCOME_DOCUMENT_ID = `infinite-board-welcome-guide-v${WELCOME_GUIDE_VERSION}`;
function isCurrentWelcomeGuideContent(raw) {
  var _a;
  try {
    const parsed = JSON.parse(raw);
    return ((_a = parsed == null ? void 0 : parsed.revision) == null ? void 0 : _a.documentId) === WELCOME_DOCUMENT_ID;
  } catch (e) {
    return false;
  }
}
function welcomeCoverCamera(viewportWidth) {
  const coverWidth = GUIDE_META.width;
  const zoom = Math.min(1, Math.max(0.1, (viewportWidth - 24) / coverWidth));
  return { x: Math.max(12, (viewportWidth - coverWidth * zoom) / 2), y: 56, zoom };
}
function decodePoints(encoded) {
  const nums = encoded.split(" ");
  const points = [];
  let qx = 0;
  let qy = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const dx = Number(nums[i]);
    const dy = Number(nums[i + 1]);
    if (i === 0) {
      qx = dx;
      qy = dy;
    } else {
      qx += dx;
      qy += dy;
    }
    points.push({ x: qx / 10, y: qy / 10, pressure: 0.5, time: points.length * 12 });
  }
  return points;
}
function createWelcomeBoard() {
  var _a;
  const board = emptyBoard();
  board.updatedAt = WELCOME_DETERMINISTIC_TIMESTAMP;
  board.revision = {
    documentId: WELCOME_DOCUMENT_ID,
    revisionId: `${WELCOME_DOCUMENT_ID}-r0`,
    parentRevisionId: null,
    ancestors: [],
    generation: 0
  };
  board.camera = welcomeCoverCamera(350);
  const timestamp = board.updatedAt;
  const idMap = GUIDE_META.ids;
  for (let i = 0; i < GUIDE_STROKES.length; i++) {
    const [styleIndex, encoded] = GUIDE_STROKES[i];
    const [toolName, color2, size, opacity] = GUIDE_STYLES[styleIndex];
    const tool = toolName === "highlighter" ? "highlighter" : "ballpoint";
    const stroke = {
      type: "stroke",
      id: (_a = idMap[String(i)]) != null ? _a : `guide-s-${i}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      tool,
      color: color2,
      size,
      opacity,
      brush: { kind: tool, color: color2, size, opacity, pressure: "off" },
      points: decodePoints(encoded),
      locked: true
    };
    board.elements.push(stroke);
  }
  const p = GUIDE_META.practice;
  const editableInk = (id, coords, color2, size, opacity = 1) => {
    const tool = opacity < 1 ? "highlighter" : "ballpoint";
    return {
      type: "stroke",
      id: `guide-${id}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      tool,
      color: color2,
      size,
      opacity,
      brush: { kind: tool, color: color2, size, opacity, pressure: "off" },
      points: coords.map(([dx, dy], index) => ({ x: p.x + dx, y: p.y + dy, time: index * 12, pressure: 0.5 }))
    };
  };
  board.elements.push(
    editableInk("practice-underline", [[46, 132], [116, 128], [186, 130], [256, 126], [312, 129]], "#f4c542", 14, 0.44),
    editableInk("practice-check", [[352, 112], [372, 134], [392, 108], [428, 76]], "#1f4e6b", 5),
    editableInk("practice-wave", [[48, 168], [108, 158], [168, 174], [228, 160], [288, 170]], "#2a3440", 3)
  );
  return board;
}
async function openOrCreateWelcomeBoard(storage, boardPath = WELCOME_BOARD_PATH) {
  const existing = storage.findBoard(boardPath);
  if (existing) return { file: existing, created: false };
  await storage.ensureFolder(WELCOME_FOLDER);
  const board = createWelcomeBoard();
  try {
    return { file: await storage.createBoard(boardPath, serializeBoard(board)), created: true };
  } catch (error) {
    const concurrent = storage.findBoard(boardPath);
    if (concurrent) return { file: concurrent, created: false };
    throw error;
  }
}

// src/ui/board-modals.ts
var DiagnosticReportModal = class extends import_obsidian.Modal {
  constructor(app, report) {
    super(app);
    this.report = report;
  }
  onOpen() {
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "\u8F93\u5165\u8BCA\u65AD\u65E5\u5FD7" });
    this.contentEl.createDiv({ text: `\u957F\u6309\u6216\u5168\u9009\u590D\u5236\u4E0B\u9762\u7684\u65E5\u5FD7\uFF0C\u53D1\u9001\u5230 ${FEEDBACK_EMAIL} \u5373\u53EF\u5E2E\u52A9\u6211\u5FEB\u901F\u5B9A\u4F4D\u95EE\u9898\u3002` });
    const text = this.contentEl.createEl("textarea", {
      cls: "infinite-board-diagnostic-report",
      attr: { readonly: "", "aria-label": "\u8F93\u5165\u8BCA\u65AD\u65E5\u5FD7" }
    });
    text.value = this.report;
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const copy = actions.createEl("button", { text: "\u590D\u5236\u65E5\u5FD7", attr: { type: "button" } });
    copy.addEventListener("click", () => {
      var _a;
      void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(this.report).then(
        () => new import_obsidian.Notice("\u8BCA\u65AD\u65E5\u5FD7\u5DF2\u590D\u5236\u3002", 2400),
        () => {
          text.focus();
          text.select();
          new import_obsidian.Notice("\u8BF7\u624B\u52A8\u5168\u9009\u590D\u5236\u4E0A\u65B9\u65E5\u5FD7\u3002", 2800);
        }
      ));
    });
    const select = actions.createEl("button", { cls: "mod-cta", text: "\u5168\u9009\u65E5\u5FD7", attr: { type: "button" } });
    select.addEventListener("click", () => {
      text.focus();
      text.select();
    });
  }
};
var RenameBoardModal = class extends import_obsidian.Modal {
  constructor(app, currentName, rename) {
    super(app);
    this.currentName = currentName;
    this.rename = rename;
  }
  onOpen() {
    this.setTitle("\u91CD\u547D\u540D\u753B\u677F");
    const form = this.contentEl.createEl("form", { cls: "infinite-board-rename-form" });
    form.createEl("label", { text: "\u753B\u677F\u540D\u79F0", attr: { for: "infinite-board-rename-input" } });
    this.input = form.createEl("input", {
      attr: {
        id: "infinite-board-rename-input",
        type: "text",
        value: this.currentName,
        maxlength: "120",
        autocomplete: "off"
      }
    });
    const actions = form.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: "\u53D6\u6D88", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    actions.createEl("button", { cls: "mod-cta", text: "\u5B8C\u6210", attr: { type: "submit" } });
    form.addEventListener("submit", (event) => {
      var _a, _b;
      event.preventDefault();
      const name = (_b = (_a = this.input) == null ? void 0 : _a.value) != null ? _b : "";
      void this.submit(name);
    });
    window.setTimeout(() => {
      var _a, _b;
      (_a = this.input) == null ? void 0 : _a.focus();
      (_b = this.input) == null ? void 0 : _b.select();
    }, 0);
  }
  async submit(name) {
    try {
      await this.rename(name);
      this.close();
    } catch (error) {
      console.error("Infinite Board: rename failed", error);
      new import_obsidian.Notice(error instanceof Error ? error.message : "\u753B\u677F\u91CD\u547D\u540D\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", 5e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var SaveRecoveryModal = class extends import_obsidian.Modal {
  constructor(app, canRetry, retry, saveRecoveryCopy, createRepairCopy) {
    super(app);
    this.canRetry = canRetry;
    this.retry = retry;
    this.saveRecoveryCopy = saveRecoveryCopy;
    this.createRepairCopy = createRepairCopy;
  }
  onOpen() {
    this.setTitle(this.createRepairCopy ? "\u539F\u6587\u4EF6\u5DF2\u53D7\u4FDD\u62A4\uFF08\u672A\u4FEE\u6539\uFF09" : "\u4FDD\u5B58\u5931\u8D25\uFF0C\u5F53\u524D\u5185\u5BB9\u4ECD\u5728");
    this.contentEl.createDiv({
      text: this.createRepairCopy ? "\u68C0\u6D4B\u5230\u539F\u753B\u677F\u5305\u542B\u65E7\u683C\u5F0F\u6216\u5F02\u5E38\u5B57\u6BB5\u3002\u4E3A\u4FDD\u62A4\u4F60\u7684\u7B14\u8BB0\uFF0C\u539F\u6587\u4EF6\u672A\u505A\u4EFB\u4F55\u6539\u52A8\u3002\u4F60\u53EF\u4EE5\u4ECE\u539F\u6587\u4EF6\u63D0\u53D6\u53EF\u8BC6\u522B\u7684\u7B14\u8FF9\u4E0E\u56FE\u7247\uFF0C\u751F\u6210\u4E00\u4EFD\u5168\u65B0\u7684\u5B89\u5168\u4FEE\u590D\u526F\u672C\u5E76\u6253\u5F00\u7EE7\u7EED\u7F16\u8F91\u3002" : "\u753B\u677F\u8FD8\u4FDD\u7559\u5728\u5F53\u524D\u9875\u9762\u3002\u4F60\u53EF\u4EE5\u91CD\u8BD5\u4FDD\u5B58\uFF1B\u82E5\u62C5\u5FC3\u540C\u6B65\u6216\u5B58\u50A8\u5F02\u5E38\uFF0C\u4E5F\u53EF\u4EE5\u5148\u53E6\u5B58\u4E00\u4EFD\u6062\u590D\u526F\u672C\u3002"
    });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "\u7A0D\u540E\u5904\u7406", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.createRepairCopy) {
      const repair = actions.createEl("button", { cls: "mod-cta", text: "\u4ECE\u635F\u574F\u6587\u4EF6\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C", attr: { type: "button" } });
      repair.addEventListener("click", () => void this.runAction(repair, this.createRepairCopy));
    }
    const backup = actions.createEl("button", { text: "\u53E6\u5B58\u6062\u590D\u526F\u672C", attr: { type: "button" } });
    backup.addEventListener("click", () => void this.runAction(backup, this.saveRecoveryCopy));
    if (this.canRetry) {
      const retry = actions.createEl("button", { cls: "mod-cta", text: "\u7ACB\u5373\u91CD\u8BD5", attr: { type: "button" } });
      retry.addEventListener("click", () => {
        this.retry();
        this.close();
      });
    }
  }
  async runAction(button, action) {
    button.disabled = true;
    try {
      await action();
      this.close();
    } catch (error) {
      console.error("Infinite Board: recovery action failed", error);
      button.disabled = false;
      new import_obsidian.Notice("\u64CD\u4F5C\u5931\u8D25\u3002\u8BF7\u4FDD\u6301\u5F53\u524D\u753B\u677F\u6253\u5F00\u5E76\u68C0\u67E5\u5B58\u50A8\u7A7A\u95F4\u6216 Sync \u72B6\u6001\u3002", 6e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ConflictRecoveryModal = class extends import_obsidian.Modal {
  constructor(app, conflictPath, openConflictCopy) {
    super(app);
    this.conflictPath = conflictPath;
    this.openConflictCopy = openConflictCopy;
  }
  onOpen() {
    this.setTitle("\u540C\u6B65\u51B2\u7A81\u5DF2\u4FDD\u62A4");
    this.contentEl.createDiv({ text: "\u5F53\u524D\u753B\u677F\u6CA1\u6709\u88AB\u540C\u6B65\u5185\u5BB9\u8986\u76D6\u3002\u672C\u5730\u5185\u5BB9\u5DF2\u53E6\u5B58\u4E3A\u72EC\u7ACB\u51B2\u7A81\u526F\u672C\uFF0C\u539F\u753B\u677F\u4FDD\u6301\u505C\u6B62\u4FDD\u5B58\u3002" });
    this.contentEl.createDiv({ cls: "infinite-board-recovery-path", text: `\u51B2\u7A81\u526F\u672C\uFF1A${this.conflictPath}` });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "\u5173\u95ED", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    const open = actions.createEl("button", { cls: "mod-cta", text: "\u6253\u5F00\u51B2\u7A81\u526F\u672C", attr: { type: "button" } });
    open.addEventListener("click", () => void this.openCopy(open));
  }
  async openCopy(button) {
    button.disabled = true;
    try {
      await this.openConflictCopy();
      this.close();
    } catch (error) {
      console.error("Infinite Board: open conflict copy failed", error);
      button.disabled = false;
      new import_obsidian.Notice("\u65E0\u6CD5\u6253\u5F00\u51B2\u7A81\u526F\u672C\uFF0C\u8BF7\u5728\u6587\u4EF6\u5217\u8868\u4E2D\u6309\u4E0A\u65B9\u8DEF\u5F84\u67E5\u627E\u3002", 6e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ImageRecoveryModal = class extends import_obsidian.Modal {
  constructor(app, health, recover, trashUnlinked, elementCounts) {
    super(app);
    this.health = health;
    this.recover = recover;
    this.trashUnlinked = trashUnlinked;
    this.elementCounts = elementCounts;
  }
  onOpen() {
    var _a;
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "\u753B\u677F\u5065\u5EB7\u4E0E\u9644\u4EF6\u7BA1\u7406" });
    this.contentEl.createDiv({ text: `\u753B\u677F\u6587\u4EF6\uFF1A${(this.health.boardBytes / 1024 / 1024).toFixed(2)} MB` });
    if (this.elementCounts) {
      this.contentEl.createDiv({ text: `\u5143\u7D20\u7EDF\u8BA1\uFF1A\u7B14\u8FF9 ${this.elementCounts.strokes} \u6761 \xB7 \u56FE\u7247 ${this.elementCounts.images} \u5F20` });
    }
    this.contentEl.createDiv({ text: `\u5DF2\u5F15\u7528\u56FE\u7247\uFF1A${this.health.referencedImages} \u5F20\uFF1B\u7F3A\u5931\u9644\u4EF6\uFF1A${this.health.missingImages} \u5F20\uFF1B\u672A\u5173\u8054\u9644\u4EF6\uFF1A${this.health.unlinkedPaths.length} \u5F20` });
    if (this.health.missingImages > 0) {
      this.contentEl.createDiv({ text: "\u7F3A\u5931\u9644\u4EF6\u4ECD\u9700\u7B49\u5F85 Obsidian Sync \u4E0B\u8F7D\u5B8C\u6210\u3002\u63D2\u4EF6\u4F1A\u5728\u540E\u53F0\u8FDB\u884C\u6709\u754C\u91CD\u8BD5\u3002" });
    }
    let confirmTrashButton = null;
    if (this.health.unlinkedPaths.length > 0) {
      this.contentEl.createDiv({ text: "\u672A\u5173\u8054\u9644\u4EF6\u5B58\u5728\u4E8E\u5F53\u524D\u753B\u677F\u7684 .assets \u6587\u4EF6\u5939\uFF0C\u4F46\u753B\u677F JSON \u6CA1\u6709\u8BB0\u5F55\u5176\u4F4D\u7F6E\u3002\u6062\u590D\u540E\u4F1A\u6309\u7F51\u683C\u653E\u5230\u5F53\u524D\u89C6\u53E3\uFF0C\u53EF\u64A4\u9500\uFF1B\u6E05\u7406\u4F1A\u79FB\u5165\u7CFB\u7EDF\u56DE\u6536\u7AD9\uFF0C\u7EDD\u4E0D\u6C38\u4E45\u5220\u9664\u3002" });
      const list = this.contentEl.createEl("ul");
      for (const path of this.health.unlinkedPaths.slice(0, 12)) list.createEl("li", { text: (_a = path.split("/").pop()) != null ? _a : path });
      if (this.health.unlinkedPaths.length > 12) list.createEl("li", { text: `\u53E6\u6709 ${this.health.unlinkedPaths.length - 12} \u5F20\u2026\u2026` });
    }
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "\u5173\u95ED", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.health.unlinkedPaths.length > 0 && this.trashUnlinked) {
      let armed = false;
      confirmTrashButton = actions.createEl("button", { text: "\u79FB\u5165\u56DE\u6536\u7AD9", attr: { type: "button" } });
      confirmTrashButton.addEventListener("click", () => {
        if (!armed) {
          armed = true;
          confirmTrashButton.setText(`\u786E\u8BA4\u79FB\u5165\u56DE\u6536\u7AD9\uFF08${this.health.unlinkedPaths.length} \u5F20\uFF09`);
          confirmTrashButton.addClass("mod-warning");
          return;
        }
        confirmTrashButton.disabled = true;
        void this.trashUnlinked().then(() => this.close()).catch((error) => {
          console.error("Infinite Board: trash unlinked attachments failed", error);
          confirmTrashButton.disabled = false;
          new import_obsidian.Notice("\u79FB\u5165\u56DE\u6536\u7AD9\u5931\u8D25\uFF0C\u9644\u4EF6\u672A\u88AB\u4FEE\u6539\u3002", 5e3);
        });
      });
    }
    if (this.health.unlinkedPaths.length > 0) {
      const apply = actions.createEl("button", { cls: "mod-cta", text: `\u6062\u590D ${this.health.unlinkedPaths.length} \u5F20\u56FE\u7247`, attr: { type: "button" } });
      apply.addEventListener("click", () => {
        this.close();
        this.recover();
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var RestoreBundleModal = class extends import_obsidian.Modal {
  constructor(app, restore) {
    super(app);
    this.restore = restore;
  }
  onOpen() {
    this.setTitle("\u4ECE\u5B8C\u6574\u5907\u4EFD\u6062\u590D\u65B0\u753B\u677F");
    this.contentEl.createDiv({ text: "\u8F93\u5165\u5907\u4EFD\u6587\u4EF6\u5939\u5728\u5F53\u524D\u4ED3\u5E93\u4E2D\u7684\u76F8\u5BF9\u8DEF\u5F84\u3002\u6062\u590D\u4F1A\u521B\u5EFA\u65B0\u76EE\u5F55\uFF0C\u539F\u753B\u677F\u548C\u5907\u4EFD\u4FDD\u6301\u4E0D\u53D8\u3002" });
    const form = this.contentEl.createEl("form");
    const input = form.createEl("input", { attr: { type: "text", "aria-label": "\u5907\u4EFD\u6587\u4EF6\u5939\u8DEF\u5F84", placeholder: "Infinite Board Backups/\u2026", required: "" } });
    const submit = form.createEl("button", { cls: "mod-cta", text: "\u9A8C\u8BC1\u5E76\u6062\u590D", attr: { type: "submit" } });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit.disabled = true;
      void this.restore(input.value.trim()).then(() => this.close()).catch((error) => {
        submit.disabled = false;
        new import_obsidian.Notice(error instanceof Error ? error.message : "\u5907\u4EFD\u6062\u590D\u5931\u8D25\uFF0C\u539F\u6587\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002", 8e3);
      });
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ExportBoardModal = class extends import_obsidian.Modal {
  constructor(app, hasSelection, defaultBackgroundColor, onExport) {
    super(app);
    this.hasSelection = hasSelection;
    this.defaultBackgroundColor = defaultBackgroundColor;
    this.onExport = onExport;
    this.format = "png";
    this.exportScope = "all";
    this.scale = 2;
    this.includeBackground = true;
  }
  onOpen() {
    this.setTitle("\u5BFC\u51FA\u5F53\u524D\u753B\u677F");
    new import_obsidian.Setting(this.contentEl).setName("\u5BFC\u51FA\u683C\u5F0F").setDesc("PNG \u9002\u5408\u53D1\u5FAE\u4FE1/\u63D2\u5165\u6587\u6863\uFF0CPDF \u9002\u5408\u6253\u5370\u4E0E\u5F52\u6863\u3002").addDropdown((dropdown) => dropdown.addOption("png", "PNG \u56FE\u7247\uFF08\u9AD8\u6E05\uFF09").addOption("pdf", "PDF \u6587\u6863\uFF08\u5355\u9875\u9AD8\u6E05\uFF09").setValue(this.format).onChange((value) => {
      this.format = value;
    }));
    new import_obsidian.Setting(this.contentEl).setName("\u5BFC\u51FA\u8303\u56F4").addDropdown((dropdown) => {
      dropdown.addOption("all", "\u6574\u4E2A\u753B\u677F\u5185\u5BB9");
      if (this.hasSelection) dropdown.addOption("selection", "\u4EC5\u5F53\u524D\u9009\u4E2D\u5143\u7D20");
      dropdown.setValue(this.exportScope).onChange((value) => {
        this.exportScope = value;
      });
    });
    new import_obsidian.Setting(this.contentEl).setName("\u6E05\u6670\u5EA6\u500D\u7387").setDesc("\u8D85\u5927\u753B\u677F\u4F1A\u81EA\u52A8\u9650\u5236\u5728 8192px \u5185\u4EE5\u4FDD\u8BC1\u8BBE\u5907\u7A33\u5B9A\u3002").addDropdown((dropdown) => dropdown.addOption("1", "1\xD7 \u6807\u51C6").addOption("2", "2\xD7 \u9AD8\u6E05\uFF08\u63A8\u8350\uFF09").addOption("3", "3\xD7 \u8D85\u6E05").setValue(String(this.scale)).onChange((value) => {
      this.scale = Number(value);
    }));
    new import_obsidian.Setting(this.contentEl).setName("\u5305\u542B\u7EB8\u5F20\u80CC\u666F").setDesc("\u5173\u95ED\u540E PNG \u4E3A\u900F\u660E\u80CC\u666F\uFF0CPDF \u59CB\u7EC8\u4F7F\u7528\u7EAF\u767D/\u7EB8\u5F20\u5E95\u8272\u3002").addToggle((toggle) => toggle.setValue(this.includeBackground).onChange((value) => {
      this.includeBackground = value;
    }));
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: "\u53D6\u6D88", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", { cls: "mod-cta", text: "\u7ACB\u5373\u5BFC\u51FA", attr: { type: "button" } });
    confirm.addEventListener("click", () => {
      confirm.disabled = true;
      void this.onExport({
        format: this.format,
        scope: this.exportScope,
        scale: this.scale,
        includeBackground: this.includeBackground,
        backgroundColor: this.defaultBackgroundColor
      }).then(() => this.close()).catch((error) => {
        console.error("Infinite Board: export failed", error);
        confirm.disabled = false;
        new import_obsidian.Notice(error instanceof Error ? error.message : "\u5BFC\u51FA\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002", 6e3);
      });
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
function bundleStorage(app) {
  const file = (path) => {
    const entry = app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof import_obsidian.TFile)) throw new Error(`\u5907\u4EFD\u6587\u4EF6\u4E0D\u53EF\u7528\uFF1A${path}`);
    return entry;
  };
  return {
    readText: (path) => app.vault.read(file(path)),
    readBinary: (path) => app.vault.readBinary(file(path)),
    createFolder: async (path) => {
      await app.vault.createFolder(path);
    },
    createText: async (path, text) => {
      await app.vault.create(path, text);
    },
    createBinary: async (path, content) => {
      await app.vault.createBinary(path, content);
    }
  };
}

// src/ui/unsaved-recovery-modal.ts
var import_obsidian2 = require("obsidian");
var UnsavedRecoveryModal = class extends import_obsidian2.Modal {
  constructor(app, recovery, saveCopy) {
    super(app);
    this.recovery = recovery;
    this.saveCopy = saveCopy;
  }
  onOpen() {
    this.setTitle("\u6062\u590D\u672C\u6B21\u4F1A\u8BDD\u672A\u4FDD\u5B58\u753B\u677F");
    this.contentEl.createDiv({ text: "\u4EE5\u4E0B\u5185\u5BB9\u6682\u5B58\u5728\u5F53\u524D\u63D2\u4EF6\u5185\u5B58\u4E2D\uFF0C\u5C1A\u672A\u843D\u76D8\u3002\u8BF7\u52FF\u9000\u51FA Obsidian \u6216\u505C\u7528\u63D2\u4EF6\uFF1B\u91CA\u653E\u5B58\u50A8\u7A7A\u95F4\u540E\u53E6\u5B58\u4E3A\u6062\u590D\u526F\u672C\u3002" });
    if (!this.recovery.size) {
      this.contentEl.createDiv({ text: "\u5F53\u524D\u6CA1\u6709\u5F85\u6062\u590D\u7684\u4F1A\u8BDD\u5185\u5BB9\u3002" });
      return;
    }
    for (const snapshot of this.recovery.list()) {
      const row = this.contentEl.createDiv();
      row.createDiv({ text: snapshot.sourcePath });
      const save = row.createEl("button", { text: "\u53E6\u5B58\u6062\u590D\u526F\u672C", attr: { type: "button" } });
      save.addEventListener("click", () => {
        save.disabled = true;
        void this.saveCopy(snapshot).then(() => {
          row.remove();
          if (!this.recovery.size) this.close();
        }).catch((error) => {
          save.disabled = false;
          console.error("Infinite Board: emergency recovery failed", error);
          new import_obsidian2.Notice("\u4ECD\u65E0\u6CD5\u4FDD\u5B58\uFF0C\u4F1A\u8BDD\u6062\u590D\u5185\u5BB9\u7EE7\u7EED\u4FDD\u7559\u3002\u8BF7\u52FF\u9000\u51FA\u6216\u505C\u7528\u63D2\u4EF6\u3002", 1e4);
        });
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/plugin/commands.ts
function registerPluginCommands(plugin, getActiveView) {
  plugin.addCommand({
    id: "create-board",
    name: "\u65B0\u5EFA\u65E0\u9650\u753B\u5E03",
    callback: () => void plugin.createBoard()
  });
  plugin.addCommand({
    id: "open-welcome-guide",
    name: "\u6253\u5F00\u65E0\u9650\u767D\u677F\u5165\u95E8",
    callback: () => plugin.openWelcomeGuide()
  });
  plugin.addCommand({
    id: "recover-unlinked-board-images",
    name: "\u68C0\u67E5\u5E76\u6062\u590D\u5F53\u524D\u753B\u677F\u56FE\u7247",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.inspectAndRecoverImages();
      return true;
    }
  });
  plugin.addCommand({
    id: "backup-active-board",
    name: "\u5B8C\u6574\u5907\u4EFD\u5F53\u524D\u753B\u677F\uFF08\u542B\u56FE\u7247\u9644\u4EF6\uFF09",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.createCompleteBackup();
      return true;
    }
  });
  plugin.addCommand({
    id: "restore-board-backup",
    name: "\u4ECE\u5B8C\u6574\u5907\u4EFD\u6062\u590D\u65B0\u753B\u677F",
    callback: () => new RestoreBundleModal(plugin.app, async (folder) => {
      const root = "Infinite Board Restores";
      const entry = plugin.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof import_obsidian3.TFolder)) throw new Error("\u6062\u590D\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
      if (!entry) await plugin.app.vault.createFolder(root);
      const path = await restoreBoardBundle(bundleStorage(plugin.app), folder, `${root}/${makeId("restored")}`);
      new import_obsidian3.Notice(`\u5DF2\u6062\u590D\u5230\u65B0\u753B\u677F\uFF1A${path}`, 8e3);
    }).open()
  });
  plugin.addCommand({
    id: "recover-unsaved-session",
    name: "\u6062\u590D\u672C\u6B21\u4F1A\u8BDD\u672A\u4FDD\u5B58\u753B\u677F",
    callback: () => new UnsavedRecoveryModal(
      plugin.app,
      plugin.unsavedRecovery,
      (snapshot) => plugin.saveUnsavedSnapshot(snapshot)
    ).open()
  });
  plugin.addCommand({
    id: "export-active-board",
    name: "\u5BFC\u51FA\u5F53\u524D\u753B\u677F\uFF08PNG / PDF\uFF09",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openExportModal();
      return true;
    }
  });
  plugin.addCommand({
    id: "cycle-paper-pattern",
    name: "\u5207\u6362\u753B\u5E03\u7EB8\u5F20\u80CC\u666F",
    callback: () => {
      const next = nextPaperPattern(plugin.settings.paper.pattern);
      plugin.settings.paper.pattern = next;
      void plugin.saveSettings();
      plugin.refreshOpenViews();
      new import_obsidian3.Notice(`\u5DF2\u5207\u6362\u7EB8\u5F20\u80CC\u666F\uFF1A${PAPER_PATTERNS[next]}`, 2200);
    }
  });
}

// src/plugin/settings.ts
var TOOLS = ["ballpoint", "pen", "highlighter", "laser", "eraser", "select", "hand"];
var PRESSURE_MODES = ["off", "soft", "standard", "strong"];
var ERASER_MODES = ["partial", "stroke"];
var SELECTION_MODES = ["lasso", "rectangle"];
var PAPER_PATTERNS2 = ["grid", "dots", "ruled", "plain"];
var PAPER_TONES2 = ["classic", "warm", "pure"];
function numberInRange(value, fallback, minimum, maximum) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
}
function color(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}
function brush(kind, loaded) {
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  return {
    kind,
    color: color(loaded == null ? void 0 : loaded.color, defaults.color),
    size: numberInRange(loaded == null ? void 0 : loaded.size, defaults.size, 0.5, 64),
    opacity: numberInRange(loaded == null ? void 0 : loaded.opacity, defaults.opacity, 0.01, 1),
    pressure: (loaded == null ? void 0 : loaded.pressure) && PRESSURE_MODES.includes(loaded.pressure) ? loaded.pressure : defaults.pressure
  };
}
function laser(loaded) {
  var _a;
  const defaults = DEFAULT_SETTINGS.laser;
  return {
    color: color(loaded == null ? void 0 : loaded.color, defaults.color),
    opacity: numberInRange(loaded == null ? void 0 : loaded.opacity, (_a = defaults.opacity) != null ? _a : 1, 0.1, 1),
    size: numberInRange(loaded == null ? void 0 : loaded.size, defaults.size, 1, 64),
    holdMs: numberInRange(loaded == null ? void 0 : loaded.holdMs, defaults.holdMs, 0, 1e4),
    fadeMs: numberInRange(loaded == null ? void 0 : loaded.fadeMs, defaults.fadeMs, 50, 5e3),
    glow: numberInRange(loaded == null ? void 0 : loaded.glow, defaults.glow, 0, 64)
  };
}
function mergeSettings(loaded) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  const activeTool = (loaded == null ? void 0 : loaded.activeTool) && TOOLS.includes(loaded.activeTool) ? loaded.activeTool : DEFAULT_SETTINGS.activeTool;
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    ...loaded,
    activeTool,
    brushes: {
      ballpoint: brush("ballpoint", (_a = loaded == null ? void 0 : loaded.brushes) == null ? void 0 : _a.ballpoint),
      pen: brush("pen", (_b = loaded == null ? void 0 : loaded.brushes) == null ? void 0 : _b.pen),
      highlighter: brush("highlighter", (_c = loaded == null ? void 0 : loaded.brushes) == null ? void 0 : _c.highlighter)
    },
    laser: laser(loaded == null ? void 0 : loaded.laser),
    eraser: {
      mode: ((_d = loaded == null ? void 0 : loaded.eraser) == null ? void 0 : _d.mode) && ERASER_MODES.includes(loaded.eraser.mode) ? loaded.eraser.mode : DEFAULT_SETTINGS.eraser.mode,
      size: numberInRange((_e = loaded == null ? void 0 : loaded.eraser) == null ? void 0 : _e.size, DEFAULT_SETTINGS.eraser.size, 12, 96)
    },
    selectionMode: (loaded == null ? void 0 : loaded.selectionMode) && SELECTION_MODES.includes(loaded.selectionMode) ? loaded.selectionMode : DEFAULT_SETTINGS.selectionMode,
    paper: {
      pattern: ((_f = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _f.pattern) && PAPER_PATTERNS2.includes(loaded.paper.pattern) ? loaded.paper.pattern : DEFAULT_SETTINGS.paper.pattern,
      tone: ((_g = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _g.tone) && PAPER_TONES2.includes(loaded.paper.tone) ? loaded.paper.tone : DEFAULT_SETTINGS.paper.tone
    },
    holdToShape: typeof (loaded == null ? void 0 : loaded.holdToShape) === "boolean" ? loaded.holdToShape : DEFAULT_SETTINGS.holdToShape,
    onboarding: {
      welcomeGuideVersion: numberInRange(
        (_h = loaded == null ? void 0 : loaded.onboarding) == null ? void 0 : _h.welcomeGuideVersion,
        DEFAULT_SETTINGS.onboarding.welcomeGuideVersion,
        0,
        100
      )
    }
  };
}

// src/plugin/settings-tab.ts
var import_obsidian4 = require("obsidian");
var InfiniteBoardSettingTab = class extends import_obsidian4.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "\u65E0\u9650\u767D\u677F \xB7 Infinite Whiteboard" });
    containerEl.createEl("h3", { text: "\u4F7F\u7528\u6307\u5357" });
    new import_obsidian4.Setting(containerEl).setName("\u624B\u5199\u529F\u80FD\u4ECB\u7ECD\u753B\u677F").setDesc("\u968F\u65F6\u6253\u5F00\u624B\u5199\u98CE\u683C\u7684\u529F\u80FD\u5BFC\u89C8\u753B\u677F\uFF0C\u76F4\u63A5\u5728\u5E95\u90E8\u7EC3\u4E60\u533A\u8BD5\u7528\u94A2\u7B14\u3001\u8367\u5149\u7B14\u548C\u6A61\u76AE\u3002").addButton((button) => button.setButtonText("\u6253\u5F00\u4ECB\u7ECD\u753B\u677F").setCta().onClick(() => this.plugin.openWelcomeGuide()));
    new import_obsidian4.Setting(containerEl).setName("\u751F\u6210\u65B0\u7248\u5165\u95E8\u753B\u677F").setDesc("\u82E5\u4F60\u5DF2\u6709\u65E7\u7248\u5165\u95E8\u753B\u677F\uFF0C\u53EF\u53E6\u884C\u751F\u6210\u4E00\u4EFD\u5E26\u6700\u65B0\u529F\u80FD\u8BF4\u660E\u4E0E\u53CD\u9988\u5361\u7684\u526F\u672C\uFF08\u4E0D\u4F1A\u8986\u76D6\u65E7\u7248\uFF09\u3002").addButton((button) => button.setButtonText("\u751F\u6210\u65B0\u7248\u526F\u672C").onClick(() => {
      void this.plugin.createFreshWelcomeGuide();
    }));
    containerEl.createEl("h3", { text: "\u753B\u5E03\u5916\u89C2\uFF08\u7EB8\u5F20\u6A21\u677F\uFF09" });
    new import_obsidian4.Setting(containerEl).setName("\u7EB8\u5F20\u7EB9\u8DEF").setDesc("\u5207\u6362\u65B9\u683C\u3001\u70B9\u9635\u3001\u6A2A\u7EBF\u6216\u7A7A\u767D\u7EB8\u5F20\uFF08\u4EC5\u5F71\u54CD\u672C\u673A\u663E\u793A\u504F\u597D\uFF0C\u4E0D\u4FEE\u6539\u753B\u677F\u6587\u4EF6\u683C\u5F0F\uFF09\u3002").addDropdown((dropdown) => {
      for (const [key, label] of Object.entries(PAPER_PATTERNS)) dropdown.addOption(key, label);
      dropdown.setValue(this.plugin.settings.paper.pattern).onChange(async (value) => {
        this.plugin.settings.paper.pattern = value;
        await this.plugin.saveSettings();
        this.plugin.refreshOpenViews();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("\u7EB8\u5F20\u5E95\u8272").setDesc("\u4FDD\u6301\u6D45\u8272\u7EB8\u9762\uFF0C\u786E\u4FDD\u9ED1\u8272\u624B\u5199\u7B14\u8FF9\u5728\u6DF1\u8272\u4E3B\u9898\u4E0B\u540C\u6837\u6E05\u6670\u53EF\u8BFB\u3002").addDropdown((dropdown) => {
      for (const [key, meta] of Object.entries(PAPER_TONES)) dropdown.addOption(key, meta.label);
      dropdown.setValue(this.plugin.settings.paper.tone).onChange(async (value) => {
        this.plugin.settings.paper.tone = value;
        await this.plugin.saveSettings();
        this.plugin.refreshOpenViews();
      });
    });
    containerEl.createEl("h3", { text: "\u667A\u80FD\u8F85\u52A9" });
    new import_obsidian4.Setting(containerEl).setName("\u624B\u5199\u505C\u987F\u81EA\u52A8\u62C9\u76F4\uFF08Hold-to-Shape\uFF09").setDesc("\u753B\u76F4\u7EBF\u3001\u7BAD\u5934\u3001\u77E9\u5F62\u6216\u5706\u65F6\uFF0C\u6536\u7B14\u524D\u539F\u5730\u505C\u987F\u7EA6 0.5 \u79D2\u81EA\u52A8\u89C4\u6574\u56FE\u5F62\uFF1B\u751F\u6210\u666E\u901A\u7B14\u8FF9\uFF0C\u5B8C\u5168\u517C\u5BB9\u65E7\u7248\u672C\u3002").addToggle((toggle) => toggle.setValue(this.plugin.settings.holdToShape).onChange(async (value) => {
      this.plugin.settings.holdToShape = value;
      await this.plugin.saveSettings();
    }));
    containerEl.createEl("h3", { text: "\u53CD\u9988\u4E0E\u8054\u7CFB\u4F5C\u8005" });
    new import_obsidian4.Setting(containerEl).setName(`\u8054\u7CFB\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`).setDesc("\u4F7F\u7528\u4E2D\u6709\u4EFB\u4F55\u5EFA\u8BAE\u3001Bug \u6216\u529F\u80FD\u60F3\u6CD5\uFF0C\u6B22\u8FCE\u76F4\u63A5\u53D1\u90AE\u4EF6\u7ED9\u8D24\u601D\u9F50\u3002\u53CD\u9988\u95EE\u9898\u65F6\u53EF\u5728\u753B\u677F\u5DE6\u4E0B\u89D2\u201C\u5DF2\u4FDD\u5B58\u201D\u8FDE\u7EED\u70B9\u51FB 5 \u4E0B\u5BFC\u51FA\u8BCA\u65AD\u65E5\u5FD7\u3002").addButton((button) => button.setButtonText("\u590D\u5236\u90AE\u7BB1").onClick(() => {
      var _a;
      void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(FEEDBACK_EMAIL).then(
        () => new import_obsidian4.Notice(`\u5DF2\u590D\u5236\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 2800),
        () => new import_obsidian4.Notice(`\u8BF7\u624B\u52A8\u590D\u5236\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 4e3)
      ));
    })).addButton((button) => button.setButtonText("\u53D1\u9001\u90AE\u4EF6").onClick(() => {
      const subject = encodeURIComponent("Infinite Whiteboard \u610F\u89C1\u53CD\u9988");
      window.open(`mailto:${FEEDBACK_EMAIL}?subject=${subject}`);
    }));
  }
};

// src/plugin/welcome-service.ts
var import_obsidian5 = require("obsidian");
var WelcomeGuideService = class {
  constructor(app, viewType, getSettings, saveSettings) {
    this.app = app;
    this.viewType = viewType;
    this.getSettings = getSettings;
    this.saveSettings = saveSettings;
    this.openingWelcome = null;
    this.creatingWelcome = null;
    this.unloading = false;
  }
  async rememberWelcomeGuide() {
    const settings = this.getSettings();
    if (this.unloading || settings.onboarding.welcomeGuideVersion >= WELCOME_GUIDE_VERSION) return;
    settings.onboarding.welcomeGuideVersion = WELCOME_GUIDE_VERSION;
    try {
      await this.saveSettings();
    } catch (error) {
      console.error("Infinite Board: welcome version could not be saved", error);
    }
  }
  async provision() {
    if (this.unloading || this.getSettings().onboarding.welcomeGuideVersion >= WELCOME_GUIDE_VERSION) return;
    try {
      const { created } = await this.ensureWelcomeGuide();
      if (this.unloading) return;
      const fragment = document.createDocumentFragment();
      fragment.append(
        created ? "\u65E0\u9650\u767D\u677F\u5DF2\u66F4\u65B0\uFF01\u5DF2\u4E3A\u4F60\u51C6\u5907\u624B\u5199\u529F\u80FD\u4ECB\u7ECD\u753B\u677F\u3002" : "\u65E0\u9650\u767D\u677F\u5DF2\u66F4\u65B0\uFF01\u53EF\u6253\u5F00\u624B\u5199\u529F\u80FD\u4ECB\u7ECD\u4E86\u89E3\u65B0\u529F\u80FD\u3002"
      );
      const link = document.createElement("a");
      link.textContent = " \u7ACB\u5373\u6253\u5F00 ";
      link.href = "#";
      link.className = "infinite-board-notice-link";
      link.addEventListener("click", (event) => {
        event.preventDefault();
        this.open();
      });
      fragment.append(link, `\uFF08\u53CD\u9988\uFF1A${FEEDBACK_EMAIL}\uFF09`);
      new import_obsidian5.Notice(fragment, 12e3);
    } catch (error) {
      console.error("Infinite Board: automatic welcome guide creation failed", error);
      if (!this.unloading) new import_obsidian5.Notice("\u65E0\u6CD5\u81EA\u52A8\u521B\u5EFA\u65E0\u9650\u767D\u677F\u5165\u95E8\uFF0C\u8BF7\u68C0\u67E5\u4ED3\u5E93\u7A7A\u95F4\u6216\u540C\u540D\u8DEF\u5F84\u540E\u91CD\u8BD5\u3002", 7e3);
    }
  }
  open() {
    if (this.openingWelcome) return;
    this.openingWelcome = this.showWelcomeBoard().catch((error) => {
      console.error("Infinite Board: welcome guide failed", error);
      if (!this.unloading) new import_obsidian5.Notice("\u65E0\u6CD5\u6253\u5F00\u65E0\u9650\u767D\u677F\u5165\u95E8\uFF0C\u8BF7\u68C0\u67E5\u4ED3\u5E93\u7A7A\u95F4\u6216\u540C\u540D\u6587\u4EF6\u540E\u91CD\u8BD5\u3002", 7e3);
    }).finally(() => {
      this.openingWelcome = null;
    });
  }
  async createFresh() {
    try {
      let targetPath = WELCOME_BOARD_LATEST_PATH;
      if (this.app.vault.getAbstractFileByPath(targetPath)) {
        const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
        targetPath = (0, import_obsidian5.normalizePath)(`${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8 (v${WELCOME_GUIDE_VERSION} ${stamp}).board`);
        if (this.app.vault.getAbstractFileByPath(targetPath)) {
          targetPath = (0, import_obsidian5.normalizePath)(`${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8 (v${WELCOME_GUIDE_VERSION} ${stamp} ${makeId("guide")}).board`);
        }
      }
      const { file } = await this.createWelcomeGuide(targetPath);
      if (this.unloading) return;
      const workspace = this.app.workspace;
      const existing = workspace.getLeavesOfType(this.viewType).find((leaf) => leaf.view instanceof import_obsidian5.FileView && leaf.view.file === file);
      if (existing) await workspace.revealLeaf(existing);
      else await workspace.getLeaf("tab").openFile(file);
      new import_obsidian5.Notice(`\u5DF2\u751F\u6210\u65B0\u7248\u624B\u5199\u4ECB\u7ECD\uFF1A${file.path}`, 5e3);
    } catch (error) {
      console.error("Infinite Board: fresh welcome guide creation failed", error);
      new import_obsidian5.Notice("\u65E0\u6CD5\u521B\u5EFA\u65B0\u7248\u5165\u95E8\u753B\u677F\uFF0C\u8BF7\u68C0\u67E5\u540C\u540D\u6587\u4EF6\u6216\u5B58\u50A8\u7A7A\u95F4\u3002", 6e3);
    }
  }
  async resolveLatestGuidePath() {
    const existing = this.app.vault.getAbstractFileByPath(WELCOME_BOARD_PATH);
    if (!existing) return WELCOME_BOARD_PATH;
    if (existing instanceof import_obsidian5.TFile) {
      try {
        const raw = await this.app.vault.read(existing);
        if (isCurrentWelcomeGuideContent(raw)) return WELCOME_BOARD_PATH;
      } catch (e) {
      }
    }
    return WELCOME_BOARD_LATEST_PATH;
  }
  ensureWelcomeGuide() {
    if (!this.creatingWelcome) {
      this.creatingWelcome = this.resolveLatestGuidePath().then(async (targetPath) => {
        const result = await this.createWelcomeGuide(targetPath);
        await this.rememberWelcomeGuide();
        return result;
      }).finally(() => {
        this.creatingWelcome = null;
      });
    }
    return this.creatingWelcome;
  }
  async createWelcomeGuide(boardPath = WELCOME_BOARD_PATH) {
    const vault = this.app.vault;
    const checkActive = () => {
      if (this.unloading) throw new Error("Plugin unloaded during guide creation");
    };
    return openOrCreateWelcomeBoard({
      findBoard: (path) => {
        const entry = vault.getAbstractFileByPath(path);
        if (entry && !(entry instanceof import_obsidian5.TFile)) throw new Error(`Guide path is occupied: ${path}`);
        return entry instanceof import_obsidian5.TFile ? entry : null;
      },
      ensureFolder: async (path) => {
        checkActive();
        const entry = vault.getAbstractFileByPath(path);
        if (entry instanceof import_obsidian5.TFolder) return;
        if (entry) throw new Error(`Guide folder path is occupied: ${path}`);
        try {
          await vault.createFolder(path);
        } catch (error) {
          if (!(vault.getAbstractFileByPath(path) instanceof import_obsidian5.TFolder)) throw error;
        }
      },
      createBoard: (path, raw) => {
        checkActive();
        return vault.create(path, raw);
      }
    }, boardPath);
  }
  async showWelcomeBoard() {
    const { file } = await this.ensureWelcomeGuide();
    if (this.unloading) return;
    const workspace = this.app.workspace;
    const existing = workspace.getLeavesOfType(this.viewType).find((leaf) => leaf.view instanceof import_obsidian5.FileView && leaf.view.file === file);
    if (existing) await workspace.revealLeaf(existing);
    else await workspace.getLeaf("tab").openFile(file);
  }
};
async function saveEmergencyUnsavedSnapshot(app, recovery, snapshot) {
  const slash = snapshot.sourcePath.lastIndexOf("/");
  const basename = snapshot.sourcePath.slice(slash + 1).replace(/\.board$/i, "");
  const root = "Infinite Board Recoveries";
  const existing = app.vault.getAbstractFileByPath(root);
  if (existing && !(existing instanceof import_obsidian5.TFolder)) throw new Error("Recovery root is not a directory");
  if (!existing) await app.vault.createFolder(root);
  const path = (0, import_obsidian5.normalizePath)(`${root}/${basename} (\u4F1A\u8BDD\u6062\u590D ${makeId("copy")}).board`);
  const board = parseBoard(snapshot.raw);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) throw new Error("Emergency recovery verification failed");
  recovery.complete(snapshot);
  new import_obsidian5.Notice(`\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u53E6\u5B58\u5E76\u9A8C\u8BC1\uFF1A${path}`, 8e3);
}

// src/view/infinite-board-view.ts
var import_obsidian17 = require("obsidian");

// src/rendering/stroke-geometry.ts
function pressureScale(pressure, mode) {
  const normalized = Math.min(1, Math.max(0.05, pressure));
  if (mode === "off") return 1;
  if (mode === "soft") return 0.82 + 0.36 * normalized;
  if (mode === "standard") return 0.62 + 0.78 * normalized;
  return Math.min(1.67, 0.42 + 1.25 * Math.pow(normalized, 0.72));
}
function smoothCenterline(points) {
  if (points.length < 3) return points;
  const smoothed = points.map((point) => ({ ...point }));
  for (let index = 1; index < smoothed.length - 1; index++) {
    smoothed[index].x = smoothed[index - 1].x * 0.28 + points[index].x * 0.5 + points[index + 1].x * 0.22;
    smoothed[index].y = smoothed[index - 1].y * 0.28 + points[index].y * 0.5 + points[index + 1].y * 0.22;
  }
  for (let index = smoothed.length - 2; index > 0; index--) {
    smoothed[index].x = smoothed[index].x * 0.78 + smoothed[index + 1].x * 0.22;
    smoothed[index].y = smoothed[index].y * 0.78 + smoothed[index + 1].y * 0.22;
  }
  return smoothed;
}
function stabilizePressure(values, mode) {
  var _a;
  const normalized = [];
  for (const value of values) {
    normalized.push(Number.isFinite(value) && value > 0 ? Math.min(1, Math.max(0.05, value)) : (_a = normalized[normalized.length - 1]) != null ? _a : 0.35);
  }
  const result = normalized.map((_, index) => {
    let total = 0;
    let weightTotal = 0;
    for (let offset = -6; offset <= 6; offset++) {
      const sampleIndex = Math.min(normalized.length - 1, Math.max(0, index + offset));
      const weight = 7 - Math.abs(offset);
      total += normalized[sampleIndex] * weight;
      weightTotal += weight;
    }
    return total / weightTotal;
  });
  const maxDelta = mode === "soft" ? 0.012 : mode === "strong" ? 0.03 : 0.02;
  for (let index = 1; index < result.length; index++) {
    const delta = Math.max(-maxDelta, Math.min(maxDelta, result[index] - result[index - 1]));
    result[index] = result[index - 1] + delta;
  }
  return result;
}
function resampleCenterline(points, spacing) {
  const filtered = [];
  for (const point of points) {
    const previous = filtered[filtered.length - 1];
    if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.28) filtered.push(point);
  }
  const finalPoint = points[points.length - 1];
  if (finalPoint && filtered[filtered.length - 1] !== finalPoint) filtered.push(finalPoint);
  const base = smoothCenterline(filtered);
  if (base.length < 2) return base;
  const result = [];
  for (let index = 0; index < base.length - 1; index++) {
    const p0 = base[Math.max(0, index - 1)];
    const p1 = base[index];
    const p2 = base[index + 1];
    const p3 = base[Math.min(base.length - 1, index + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / spacing));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      result.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        pressure: p1.pressure + (p2.pressure - p1.pressure) * t,
        time: p1.time + (p2.time - p1.time) * t
      });
    }
  }
  result.push({ ...base[base.length - 1] });
  return result;
}
function pressureOutline(points, size, mode) {
  const samples = resampleCenterline(points, 0.9);
  if (samples.length < 2) return samples;
  const pressures = stabilizePressure(samples.map((point) => point.pressure), mode);
  const left = [];
  const right = [];
  for (let index = 0; index < samples.length; index++) {
    const before = samples[Math.max(0, index - 1)];
    const after = samples[Math.min(samples.length - 1, index + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.max(1e-4, Math.hypot(dx, dy));
    const nx = -dy / length;
    const ny = dx / length;
    const radius = size * pressureScale(pressures[index], mode) / 2;
    left.push({ ...samples[index], x: samples[index].x + nx * radius, y: samples[index].y + ny * radius });
    right.push({ ...samples[index], x: samples[index].x - nx * radius, y: samples[index].y - ny * radius });
  }
  const outline = [...left];
  const capSteps = 8;
  const end = samples[samples.length - 1];
  const endBefore = samples[samples.length - 2];
  const endAngle = Math.atan2(end.y - endBefore.y, end.x - endBefore.x);
  const endRadius = size * pressureScale(pressures[pressures.length - 1], mode) / 2;
  for (let step = 1; step <= capSteps; step++) {
    const angle = endAngle + Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...end, x: end.x + Math.cos(angle) * endRadius, y: end.y + Math.sin(angle) * endRadius });
  }
  for (let index = right.length - 2; index >= 0; index--) outline.push(right[index]);
  const start = samples[0];
  const startAfter = samples[1];
  const startAngle = Math.atan2(startAfter.y - start.y, startAfter.x - start.x);
  const startRadius = size * pressureScale(pressures[0], mode) / 2;
  for (let step = 1; step <= capSteps; step++) {
    const angle = startAngle - Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...start, x: start.x + Math.cos(angle) * startRadius, y: start.y + Math.sin(angle) * startRadius });
  }
  return outline;
}

// src/rendering/active-stroke-cache.ts
function centerlineToPath(points) {
  const path = new Path2D();
  if (points.length === 0) return path;
  path.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    path.lineTo(points[1].x, points[1].y);
    return path;
  }
  for (let index = 0; index < points.length - 1; index++) {
    const before = points[Math.max(0, index - 1)];
    const current = points[index];
    const next = points[index + 1];
    const after = points[Math.min(points.length - 1, index + 2)];
    path.bezierCurveTo(
      current.x + (next.x - before.x) / 6,
      current.y + (next.y - before.y) / 6,
      next.x - (after.x - current.x) / 6,
      next.y - (after.y - current.y) / 6,
      next.x,
      next.y
    );
  }
  return path;
}
function outlineToPath(points) {
  const path = new Path2D();
  if (!points.length) return path;
  const last = points[points.length - 1];
  path.moveTo((last.x + points[0].x) / 2, (last.y + points[0].y) / 2);
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const next = points[(index + 1) % points.length];
    path.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  path.closePath();
  return path;
}
var COMMIT_MARGIN = 24;
var CHUNK_STEP = 64;
var OVERLAP = 20;
var ActiveStrokeCache = class {
  constructor() {
    this.state = null;
  }
  resolve(stroke, brush2) {
    const points = stroke.points;
    const isOutline = brush2.kind !== "highlighter" && brush2.pressure !== "off" && points.length > 1;
    if (!this.state || this.state.strokeId !== stroke.id || points.length < this.state.committedEnd) {
      this.state = {
        strokeId: stroke.id,
        committedEnd: 0,
        bakedPaths: [],
        tailStart: 0,
        tailLength: 0,
        tailPath: new Path2D(),
        lastOutlineCount: 0
      };
    }
    const state = this.state;
    while (points.length - state.committedEnd >= CHUNK_STEP + COMMIT_MARGIN) {
      const chunkStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
      const chunkEnd = state.committedEnd + CHUNK_STEP + OVERLAP;
      const slice = points.slice(chunkStart, Math.min(points.length, chunkEnd));
      const path = isOutline ? outlineToPath(pressureOutline(slice, brush2.size, brush2.pressure)) : centerlineToPath(smoothCenterline(slice));
      state.bakedPaths.push(path);
      state.committedEnd += CHUNK_STEP;
    }
    const tailStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
    if (state.tailStart !== tailStart || state.tailLength !== points.length - tailStart) {
      const tail = points.slice(tailStart);
      if (isOutline) {
        const outline = pressureOutline(tail, brush2.size, brush2.pressure);
        state.tailPath = outlineToPath(outline);
        state.lastOutlineCount = outline.length;
      } else {
        const centerline = smoothCenterline(tail);
        state.tailPath = centerlineToPath(centerline);
        state.lastOutlineCount = centerline.length;
      }
      state.tailStart = tailStart;
      state.tailLength = tail.length;
    }
    return {
      bakedPaths: state.bakedPaths,
      tailPath: state.tailPath,
      outlineCount: state.lastOutlineCount
    };
  }
  invalidate(strokeId) {
    var _a;
    if (!strokeId || ((_a = this.state) == null ? void 0 : _a.strokeId) === strokeId) {
      this.state = null;
    }
  }
  clear() {
    this.state = null;
  }
};

// src/selection/geometry.ts
function imageLocalToWorld(image, point) {
  const centerX = image.x + image.width / 2;
  const centerY = image.y + image.height / 2;
  const radians = image.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  return { x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians), y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians) };
}
function imageCorners(image) {
  const centerX = image.x + image.width / 2;
  const centerY = image.y + image.height / 2;
  const radians = image.rotation * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return [
    { x: image.x, y: image.y },
    { x: image.x + image.width, y: image.y },
    { x: image.x + image.width, y: image.y + image.height },
    { x: image.x, y: image.y + image.height }
  ].map((point) => {
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    return { x: centerX + dx * cosine - dy * sine, y: centerY + dx * sine + dy * cosine };
  });
}
function imageCropHandlePoints(image) {
  const left = image.x;
  const right = image.x + image.width;
  const top = image.y;
  const bottom = image.y + image.height;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return {
    nw: imageLocalToWorld(image, { x: left, y: top }),
    n: imageLocalToWorld(image, { x: centerX, y: top }),
    ne: imageLocalToWorld(image, { x: right, y: top }),
    e: imageLocalToWorld(image, { x: right, y: centerY }),
    se: imageLocalToWorld(image, { x: right, y: bottom }),
    s: imageLocalToWorld(image, { x: centerX, y: bottom }),
    sw: imageLocalToWorld(image, { x: left, y: bottom }),
    w: imageLocalToWorld(image, { x: left, y: centerY })
  };
}
function imageRotationHandlePoint(image, distance) {
  return imageLocalToWorld(image, { x: image.x + image.width / 2, y: image.y - distance });
}
function elementBounds(element) {
  var _a, _b;
  if (element.type === "image") {
    const corners = imageCorners(element);
    return {
      minX: Math.min(...corners.map((point) => point.x)),
      minY: Math.min(...corners.map((point) => point.y)),
      maxX: Math.max(...corners.map((point) => point.x)),
      maxY: Math.max(...corners.map((point) => point.y))
    };
  }
  const radius = ((_b = (_a = element.brush) == null ? void 0 : _a.size) != null ? _b : element.size) / 2;
  const bounds = pointBounds(element.points);
  if (!bounds) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return {
    minX: bounds.minX - radius,
    minY: bounds.minY - radius,
    maxX: bounds.maxX + radius,
    maxY: bounds.maxY + radius
  };
}
function pointBounds(points, extra) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  if (extra) {
    minX = Math.min(minX, extra.x);
    minY = Math.min(minY, extra.y);
    maxX = Math.max(maxX, extra.x);
    maxY = Math.max(maxY, extra.y);
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY };
}
function unionBounds(elements) {
  let result = null;
  for (const element of elements) {
    const bounds = elementBounds(element);
    if (!result) result = { ...bounds };
    else {
      result.minX = Math.min(result.minX, bounds.minX);
      result.minY = Math.min(result.minY, bounds.minY);
      result.maxX = Math.max(result.maxX, bounds.maxX);
      result.maxY = Math.max(result.maxY, bounds.maxY);
    }
  }
  return result;
}
function boundsIntersect(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}
function pointInBounds(point, bounds, tolerance = 0) {
  return point.x >= bounds.minX - tolerance && point.x <= bounds.maxX + tolerance && point.y >= bounds.minY - tolerance && point.y <= bounds.maxY + tolerance;
}
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current++) {
    const a = polygon[current];
    const b = polygon[previous];
    const crosses = a.y > point.y !== b.y > point.y && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y || Number.EPSILON) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}
function orientation(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function pointOnSegment(point, start, end) {
  return Math.abs(orientation(start, end, point)) <= 1e-9 && point.x >= Math.min(start.x, end.x) - 1e-9 && point.x <= Math.max(start.x, end.x) + 1e-9 && point.y >= Math.min(start.y, end.y) - 1e-9 && point.y <= Math.max(start.y, end.y) + 1e-9;
}
function segmentsIntersect(a, b, c, d) {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  if ((abC > 0 && abD < 0 || abC < 0 && abD > 0) && (cdA > 0 && cdB < 0 || cdA < 0 && cdB > 0)) return true;
  return pointOnSegment(c, a, b) || pointOnSegment(d, a, b) || pointOnSegment(a, c, d) || pointOnSegment(b, c, d);
}
function polylineIntersectsPolygon(points, polygon) {
  for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex++) {
    for (let edgeIndex = 0; edgeIndex < polygon.length; edgeIndex++) {
      if (segmentsIntersect(points[pointIndex], points[pointIndex + 1], polygon[edgeIndex], polygon[(edgeIndex + 1) % polygon.length])) return true;
    }
  }
  return false;
}
function elementIntersectsLasso(element, polygon) {
  if (polygon.length < 3) return false;
  if (element.type === "stroke") {
    return element.points.some((point) => pointInPolygon(point, polygon)) || polylineIntersectsPolygon(element.points, polygon);
  }
  const corners = imageCorners(element);
  return corners.some((point) => pointInPolygon(point, polygon)) || polygon.some((point) => pointInPolygon(point, corners)) || polylineIntersectsPolygon([...corners, corners[0]], polygon);
}
function elementIntersectsBounds(element, bounds) {
  var _a, _b;
  if (!boundsIntersect(elementBounds(element), bounds)) return false;
  const rectangle = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY }
  ];
  if (element.type === "image") {
    const corners = imageCorners(element);
    return corners.some((point) => pointInBounds(point, bounds)) || rectangle.some((point) => pointInPolygon(point, corners)) || polylineIntersectsPolygon([...corners, corners[0]], rectangle);
  }
  const radius = ((_b = (_a = element.brush) == null ? void 0 : _a.size) != null ? _b : element.size) / 2;
  const expanded = { minX: bounds.minX - radius, minY: bounds.minY - radius, maxX: bounds.maxX + radius, maxY: bounds.maxY + radius };
  if (element.points.some((point) => pointInBounds(point, expanded))) return true;
  for (let index = 0; index < element.points.length - 1; index++) {
    const start = element.points[index];
    const end = element.points[index + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let minimum = 0;
    let maximum = 1;
    const clips = [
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
function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}
function hitTestElement(element, point, tolerance) {
  var _a, _b;
  if (!pointInBounds(point, elementBounds(element), tolerance)) return false;
  if (element.type === "image") {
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
  const radius = ((_b = (_a = element.brush) == null ? void 0 : _a.size) != null ? _b : element.size) / 2 + tolerance;
  if (element.points.length === 1) return Math.hypot(point.x - element.points[0].x, point.y - element.points[0].y) <= radius;
  for (let index = 0; index < element.points.length - 1; index++) {
    if (distanceToSegment(point, element.points[index], element.points[index + 1]) <= radius) return true;
  }
  return false;
}
function scaleElementFromAnchor(element, source, anchor, scale) {
  element.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (element.type === "image" && source.type === "image") {
    const sourceCenterX = source.x + source.width / 2;
    const sourceCenterY = source.y + source.height / 2;
    const centerX = anchor.x + (sourceCenterX - anchor.x) * scale;
    const centerY = anchor.y + (sourceCenterY - anchor.y) * scale;
    element.width = source.width * scale;
    element.height = source.height * scale;
    element.x = centerX - element.width / 2;
    element.y = centerY - element.height / 2;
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
function translateElement(element, source, dx, dy) {
  element.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (element.type === "image" && source.type === "image") {
    element.x = source.x + dx;
    element.y = source.y + dy;
  } else if (element.type === "stroke" && source.type === "stroke") {
    element.points = source.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
  }
}
function handlePoints(bounds) {
  return {
    nw: { x: bounds.minX, y: bounds.minY },
    ne: { x: bounds.maxX, y: bounds.minY },
    se: { x: bounds.maxX, y: bounds.maxY },
    sw: { x: bounds.minX, y: bounds.maxY }
  };
}

// src/rendering/stroke-paint.ts
function strokeCompositeOperation(_kind) {
  return "source-over";
}

// src/rendering/canvas-painter.ts
function resolveBrushForStroke(stroke, settings) {
  var _a;
  if (stroke.brush) return stroke.brush;
  const kind = stroke.tool === "highlighter" ? "highlighter" : stroke.tool === "ballpoint" ? "ballpoint" : "pen";
  return {
    ...settings.brushes[kind],
    kind,
    color: stroke.color,
    size: stroke.size,
    opacity: (_a = stroke.opacity) != null ? _a : kind === "highlighter" ? 0.32 : 1
  };
}
function drawStrokeElement(ctx, stroke, settings, isComplete, strokePathCache, activeStrokeCache) {
  if (stroke.points.length === 0) return 0;
  const brush2 = resolveBrushForStroke(stroke, settings);
  const isOutline = brush2.kind !== "highlighter" && brush2.pressure !== "off" && stroke.points.length > 1;
  let outlineCount = 0;
  if (!isComplete && activeStrokeCache && stroke.points.length > 1) {
    const resolved = activeStrokeCache.resolve(stroke, brush2);
    outlineCount = resolved.outlineCount;
    ctx.save();
    ctx.globalAlpha = brush2.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush2.kind);
    if (isOutline) {
      ctx.fillStyle = brush2.color;
      for (const path2 of resolved.bakedPaths) ctx.fill(path2);
      ctx.fill(resolved.tailPath);
    } else {
      ctx.strokeStyle = brush2.color;
      ctx.lineWidth = brush2.size;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const path2 of resolved.bakedPaths) ctx.stroke(path2);
      ctx.stroke(resolved.tailPath);
    }
    ctx.restore();
    return outlineCount;
  }
  const cached = strokePathCache.get(stroke.id);
  let path;
  if (isComplete && (cached == null ? void 0 : cached.pointCount) === stroke.points.length) {
    path = cached.path;
  } else {
    if (isOutline) {
      const outline = pressureOutline(stroke.points, brush2.size, brush2.pressure);
      outlineCount = outline.length;
      path = outlineToPath(outline);
    } else {
      const centerline = smoothCenterline(stroke.points);
      outlineCount = centerline.length;
      path = centerlineToPath(centerline);
    }
    if (isComplete) strokePathCache.set(stroke.id, { pointCount: stroke.points.length, path });
  }
  ctx.save();
  ctx.globalAlpha = brush2.opacity;
  ctx.globalCompositeOperation = strokeCompositeOperation(brush2.kind);
  if (isOutline) {
    ctx.fillStyle = brush2.color;
    ctx.fill(path);
  } else if (stroke.points.length > 1) {
    ctx.strokeStyle = brush2.color;
    ctx.lineWidth = brush2.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fillStyle = brush2.color;
    const pointScale = brush2.pressure === "off" ? 1 : pressureScale(stroke.points[0].pressure, brush2.pressure);
    ctx.beginPath();
    ctx.arc(stroke.points[0].x, stroke.points[0].y, brush2.size * pointScale / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return outlineCount;
}
function drawImageElement(ctx, item, image, renderSource) {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  if ((image == null ? void 0 : image.complete) && image.naturalWidth) {
    const source = renderSource != null ? renderSource : image;
    const srcW = source instanceof HTMLCanvasElement ? source.width : image.naturalWidth;
    const srcH = source instanceof HTMLCanvasElement ? source.height : image.naturalHeight;
    ctx.drawImage(
      source,
      srcW * item.crop.x,
      srcH * item.crop.y,
      srcW * item.crop.width,
      srcH * item.crop.height,
      -item.width / 2,
      -item.height / 2,
      item.width,
      item.height
    );
    ctx.restore();
    return;
  }
  ctx.fillStyle = "rgba(128, 128, 128, 0.12)";
  ctx.fillRect(-item.width / 2, -item.height / 2, item.width, item.height);
  ctx.restore();
}
function drawEraserPreviewOverlay(ctx, eraserPreview, eraserSize, zoom) {
  const radius = eraserSize / 2 / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.arc(eraserPreview.x, eraserPreview.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.fill();
  ctx.strokeStyle = "rgba(28, 28, 30, 0.72)";
  ctx.lineWidth = 1.25 / zoom;
  ctx.setLineDash([4 / zoom, 3 / zoom]);
  ctx.stroke();
  ctx.restore();
}
function drawSelectionOverlay(ctx, selected, bounds, editMode, dragView, zoom) {
  ctx.save();
  ctx.strokeStyle = "#0a84ff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  if (bounds) {
    const editableImage = selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
    const imageEditMode = editableImage ? editMode : null;
    if (editableImage && imageEditMode) {
      const corners = imageCorners(editableImage);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    }
    if (selected.length > 0 && selected.every((element) => !element.locked)) {
      ctx.setLineDash([]);
      const points = editableImage && imageEditMode === "crop" ? Object.values(imageCropHandlePoints(editableImage)) : imageEditMode === "rotate" ? [] : Object.values(handlePoints(bounds));
      for (const point of points) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 7 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (editableImage && imageEditMode === "rotate") {
        const top = imageCropHandlePoints(editableImage).n;
        const handle = imageRotationHandlePoint(editableImage, 34 / zoom);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(handle.x, handle.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, 8 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  if ((dragView == null ? void 0 : dragView.kind) === "lasso" && dragView.lasso.length > 1) {
    ctx.fillStyle = "rgba(10, 132, 255, 0.10)";
    ctx.strokeStyle = "rgba(10, 132, 255, 0.9)";
    ctx.beginPath();
    ctx.moveTo(dragView.lasso[0].x, dragView.lasso[0].y);
    for (const point of dragView.lasso.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if ((dragView == null ? void 0 : dragView.kind) === "marquee" && dragView.lasso.length === 2) {
    const start = dragView.lasso[0];
    const end = dragView.lasso[1];
    ctx.fillStyle = "rgba(10, 132, 255, 0.08)";
    ctx.strokeStyle = "rgba(10, 132, 255, 0.9)";
    ctx.fillRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
    ctx.strokeRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  }
  ctx.restore();
}

// src/rendering/render-metrics.ts
var RenderMetrics = class {
  constructor() {
    this.renderFrames = 0;
    this.maxRenderDurationMs = 0;
    this.sceneCacheBuilds = 0;
    this.sceneCacheHits = 0;
    this.maxSceneCacheBuildDurationMs = 0;
  }
  recordFrame(durationMs) {
    this.renderFrames += 1;
    this.maxRenderDurationMs = Math.max(this.maxRenderDurationMs, durationMs);
  }
  recordCacheBuild(durationMs) {
    this.sceneCacheBuilds += 1;
    this.maxSceneCacheBuildDurationMs = Math.max(this.maxSceneCacheBuildDurationMs, durationMs);
  }
  recordCacheHit() {
    this.sceneCacheHits += 1;
  }
  snapshot() {
    return {
      renderFrames: this.renderFrames,
      maxRenderDurationMs: this.maxRenderDurationMs,
      sceneCacheBuilds: this.sceneCacheBuilds,
      sceneCacheHits: this.sceneCacheHits,
      maxSceneCacheBuildDurationMs: this.maxSceneCacheBuildDurationMs
    };
  }
  reset() {
    this.renderFrames = 0;
    this.maxRenderDurationMs = 0;
    this.sceneCacheBuilds = 0;
    this.sceneCacheHits = 0;
    this.maxSceneCacheBuildDurationMs = 0;
  }
};

// src/rendering/scene-cache.ts
function sceneCacheKey(width, height, camera) {
  return `${width}x${height}:${camera.x}:${camera.y}:${camera.zoom}`;
}
function canReuseSceneCache(valid, cachedKey, nextKey) {
  return valid && cachedKey === nextKey;
}
var SceneCache = class {
  constructor() {
    this.canvas = null;
    this.valid = false;
    this.key = "";
    this.cachedCamera = null;
    this.cachedWidth = 0;
    this.cachedHeight = 0;
  }
  resolve(source, camera, build, allowTransformFallback = false) {
    const nextKey = sceneCacheKey(source.width, source.height, camera);
    if (!this.canvas) this.canvas = source.ownerDocument.createElement("canvas");
    if (this.canvas.width !== source.width || this.canvas.height !== source.height) {
      this.canvas.width = source.width;
      this.canvas.height = source.height;
      this.valid = false;
      this.cachedCamera = null;
    }
    if (canReuseSceneCache(this.valid, this.key, nextKey)) {
      return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: false };
    }
    if (allowTransformFallback && this.valid && this.cachedCamera && this.cachedWidth === source.width && this.cachedHeight === source.height) {
      return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: true };
    }
    this.valid = false;
    const context = this.canvas.getContext("2d");
    if (!context) return { canvas: this.canvas, reused: false, cachedCamera: null, transformed: false };
    build(context);
    this.valid = true;
    this.key = nextKey;
    this.cachedCamera = { x: camera.x, y: camera.y, zoom: camera.zoom };
    this.cachedWidth = source.width;
    this.cachedHeight = source.height;
    return { canvas: this.canvas, reused: false, cachedCamera: this.cachedCamera, transformed: false };
  }
  invalidate() {
    this.valid = false;
  }
  release() {
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
    this.canvas = null;
    this.valid = false;
    this.key = "";
    this.cachedCamera = null;
    this.cachedWidth = 0;
    this.cachedHeight = 0;
  }
};

// src/rendering/scene-renderer.ts
var SceneRenderer = class {
  constructor() {
    this.cache = new SceneCache();
    this.metrics = new RenderMetrics();
  }
  render(frame) {
    var _a;
    const frameStartedAt = performance.now();
    const rect = frame.canvas.getBoundingClientRect();
    const ratio = frame.canvas.width / Math.max(1, rect.width);
    const cacheStartedAt = performance.now();
    const scene = this.cache.resolve(frame.canvas, frame.camera, (context2) => {
      context2.setTransform(ratio, 0, 0, ratio, 0, 0);
      frame.drawBackground(context2, rect.width, rect.height);
      context2.save();
      context2.translate(frame.camera.x, frame.camera.y);
      context2.scale(frame.camera.zoom, frame.camera.zoom);
      frame.drawStaticWorld(context2);
      context2.restore();
    }, Boolean(frame.isCameraInteracting));
    const cacheDuration = performance.now() - cacheStartedAt;
    if (scene.reused) this.metrics.recordCacheHit();
    else this.metrics.recordCacheBuild(cacheDuration);
    const context = frame.context;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    if (scene.transformed && scene.cachedCamera) {
      context.fillStyle = (_a = frame.paperColor) != null ? _a : "#f7f7f5";
      context.fillRect(0, 0, frame.canvas.width, frame.canvas.height);
      const scale = frame.camera.zoom / scene.cachedCamera.zoom;
      const tx = (frame.camera.x - scene.cachedCamera.x * scale) * ratio;
      const ty = (frame.camera.y - scene.cachedCamera.y * scale) * ratio;
      context.drawImage(scene.canvas, tx, ty, scene.canvas.width * scale, scene.canvas.height * scale);
    } else {
      context.drawImage(scene.canvas, 0, 0);
    }
    context.restore();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.save();
    context.translate(frame.camera.x, frame.camera.y);
    context.scale(frame.camera.zoom, frame.camera.zoom);
    frame.drawDynamicWorld(context);
    context.restore();
    this.metrics.recordFrame(performance.now() - frameStartedAt);
  }
  invalidate() {
    this.cache.invalidate();
  }
  release() {
    this.cache.release();
  }
  metricsSnapshot() {
    return this.metrics.snapshot();
  }
  resetMetrics() {
    this.metrics.reset();
  }
};

// src/rendering/spatial-index.ts
function cellsFor(bounds, cellSize) {
  const keys2 = [];
  const minX = Math.floor(bounds.minX / cellSize);
  const minY = Math.floor(bounds.minY / cellSize);
  const maxX = Math.floor(bounds.maxX / cellSize);
  const maxY = Math.floor(bounds.maxY / cellSize);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) keys2.push(`${x}:${y}`);
  }
  return keys2;
}
var ElementSpatialIndex = class {
  constructor(cellSize = 512) {
    this.cellSize = cellSize;
    this.cells = /* @__PURE__ */ new Map();
    this.elementCells = /* @__PURE__ */ new Map();
    this.globalIds = /* @__PURE__ */ new Set();
    this.records = /* @__PURE__ */ new Map();
    this.orderIds = [];
    this.orderById = /* @__PURE__ */ new Map();
  }
  rebuild(elements) {
    this.clear();
    for (const element of elements) this.upsert(element);
  }
  upsert(element) {
    if (!this.orderById.has(element.id)) {
      this.orderById.set(element.id, this.orderIds.length);
      this.orderIds.push(element.id);
    }
    this.removeCells(element.id);
    const bounds = elementBounds(element);
    this.records.set(element.id, { element, bounds });
    const horizontalCells = Math.floor(bounds.maxX / this.cellSize) - Math.floor(bounds.minX / this.cellSize) + 1;
    const verticalCells = Math.floor(bounds.maxY / this.cellSize) - Math.floor(bounds.minY / this.cellSize) + 1;
    if (horizontalCells * verticalCells > 4096) {
      this.globalIds.add(element.id);
      this.elementCells.set(element.id, []);
      return;
    }
    const keys2 = cellsFor(bounds, this.cellSize);
    this.elementCells.set(element.id, keys2);
    for (const key of keys2) {
      let ids = this.cells.get(key);
      if (!ids) {
        ids = /* @__PURE__ */ new Set();
        this.cells.set(key, ids);
      }
      ids.add(element.id);
    }
  }
  remove(id) {
    this.removeCells(id);
    const index = this.orderById.get(id);
    if (index === void 0) return;
    this.orderIds.splice(index, 1);
    this.orderById.delete(id);
    this.reindexFrom(index);
  }
  /** Replaces an erased stroke in its layer position, including split fragments. */
  replace(id, fragments) {
    var _a;
    const index = (_a = this.orderById.get(id)) != null ? _a : this.orderIds.length;
    this.remove(id);
    this.orderIds.splice(index, 0, ...fragments.map((fragment) => fragment.id));
    this.reindexFrom(index);
    for (const fragment of fragments) this.upsert(fragment);
  }
  removeCells(id) {
    this.globalIds.delete(id);
    this.records.delete(id);
    const keys2 = this.elementCells.get(id);
    if (!keys2) return;
    for (const key of keys2) {
      const ids = this.cells.get(key);
      ids == null ? void 0 : ids.delete(id);
      if ((ids == null ? void 0 : ids.size) === 0) this.cells.delete(key);
    }
    this.elementCells.delete(id);
  }
  reindexFrom(index) {
    for (let position = index; position < this.orderIds.length; position += 1) {
      this.orderById.set(this.orderIds[position], position);
    }
  }
  query(_elements, bounds, includeIds = /* @__PURE__ */ new Set()) {
    var _a;
    const horizontalCells = Math.floor(bounds.maxX / this.cellSize) - Math.floor(bounds.minX / this.cellSize) + 1;
    const verticalCells = Math.floor(bounds.maxY / this.cellSize) - Math.floor(bounds.minY / this.cellSize) + 1;
    const ids = new Set(this.globalIds);
    if (horizontalCells * verticalCells > 4096) {
      for (const id of this.records.keys()) ids.add(id);
    } else {
      for (const key of cellsFor(bounds, this.cellSize)) {
        for (const id of (_a = this.cells.get(key)) != null ? _a : []) ids.add(id);
      }
    }
    for (const id of includeIds) ids.add(id);
    const matches = [];
    for (const id of ids) {
      const record2 = this.records.get(id);
      if (record2 && (includeIds.has(id) || boundsIntersect(record2.bounds, bounds))) matches.push({ id, element: record2.element });
    }
    matches.sort((left, right) => {
      var _a2, _b;
      return ((_a2 = this.orderById.get(left.id)) != null ? _a2 : 0) - ((_b = this.orderById.get(right.id)) != null ? _b : 0);
    });
    return matches.map(({ element }) => element);
  }
  clear() {
    this.cells.clear();
    this.elementCells.clear();
    this.globalIds.clear();
    this.records.clear();
    this.orderIds.length = 0;
    this.orderById.clear();
  }
};

// src/history/command-history.ts
var CommandHistory = class {
  constructor(limit = 100, maxBytes = Number.POSITIVE_INFINITY) {
    this.limit = limit;
    this.maxBytes = maxBytes;
    this.undoStack = [];
    this.redoStack = [];
    this.retainedBytes = 0;
  }
  get usage() {
    return { undoCount: this.undoStack.length, redoCount: this.redoStack.length, estimatedBytes: this.retainedBytes };
  }
  execute(command, state) {
    const next = command.execute(state);
    this.record(command);
    return next;
  }
  record(command) {
    var _a, _b, _c;
    for (const entry of this.redoStack) this.retainedBytes -= entry.bytes;
    this.redoStack = [];
    const bytes = Math.max(1, Math.floor((_a = command.estimatedBytes) != null ? _a : 1024));
    this.undoStack.push({ command, bytes });
    this.retainedBytes += bytes;
    while (this.undoStack.length > 1 && (this.undoStack.length > this.limit || this.retainedBytes > this.maxBytes)) {
      this.retainedBytes -= (_c = (_b = this.undoStack.shift()) == null ? void 0 : _b.bytes) != null ? _c : 0;
    }
  }
  undo(state) {
    const entry = this.undoStack.pop();
    if (!entry) return state;
    const previous = entry.command.undo(state);
    this.redoStack.push(entry);
    return previous;
  }
  redo(state) {
    const entry = this.redoStack.pop();
    if (!entry) return state;
    const next = entry.command.execute(state);
    this.undoStack.push(entry);
    return next;
  }
  clear() {
    this.undoStack = [];
    this.redoStack = [];
    this.retainedBytes = 0;
  }
};

// src/history/element-commands.ts
function cloneElements(elements) {
  return elements.map((element) => structuredClone(element));
}
function estimatedBytes(value) {
  return JSON.stringify(value).length * 2;
}
var ReplaceElementsCommand = class {
  constructor(before, after, label = "\u7F16\u8F91\u5143\u7D20", beforeCamera, afterCamera) {
    this.label = label;
    this.before = before.map((entry) => ({ index: entry.index, element: structuredClone(entry.element) }));
    this.after = after.map((entry) => ({ index: entry.index, element: structuredClone(entry.element) }));
    this.beforeCamera = beforeCamera ? { ...beforeCamera } : void 0;
    this.afterCamera = afterCamera ? { ...afterCamera } : void 0;
    this.changedIds = new Set([...this.before, ...this.after].map((entry) => entry.element.id));
    this.estimatedBytes = estimatedBytes([this.before, this.after, this.beforeCamera, this.afterCamera]);
  }
  execute(state) {
    return this.apply(state, this.after, this.afterCamera);
  }
  undo(state) {
    return this.apply(state, this.before, this.beforeCamera);
  }
  apply(state, entries, camera) {
    const elements = state.elements.filter((element) => !this.changedIds.has(element.id));
    for (const entry of entries) {
      elements.splice(Math.min(entry.index, elements.length), 0, structuredClone(entry.element));
    }
    return { ...state, elements, camera: camera ? { ...camera } : state.camera };
  }
};
var UpdateElementsCommand = class {
  constructor(before, after, label = "\u79FB\u52A8\u6216\u7F29\u653E\u5143\u7D20") {
    this.label = label;
    this.before = cloneElements(before);
    this.after = cloneElements(after);
    this.estimatedBytes = estimatedBytes([this.before, this.after]);
  }
  execute(state) {
    return this.apply(state, this.after);
  }
  undo(state) {
    return this.apply(state, this.before);
  }
  apply(state, replacements) {
    const byId = new Map(replacements.map((element) => [element.id, element]));
    return {
      ...state,
      elements: state.elements.map((element) => {
        const replacement = byId.get(element.id);
        return replacement ? structuredClone(replacement) : element;
      })
    };
  }
};
var DeleteElementsCommand = class {
  constructor(entries) {
    this.label = "\u5220\u9664\u5143\u7D20";
    this.entries = entries.map((entry) => ({ index: entry.index, element: structuredClone(entry.element) }));
    this.estimatedBytes = estimatedBytes(this.entries);
  }
  execute(state) {
    const ids = new Set(this.entries.map((entry) => entry.element.id));
    return { ...state, elements: state.elements.filter((element) => !ids.has(element.id)) };
  }
  undo(state) {
    const elements = [...state.elements];
    for (const entry of [...this.entries].sort((a, b) => a.index - b.index)) {
      elements.splice(Math.min(entry.index, elements.length), 0, structuredClone(entry.element));
    }
    return { ...state, elements };
  }
};
var InsertElementsCommand = class {
  constructor(entries, label = "\u590D\u5236\u5143\u7D20") {
    this.label = label;
    this.entries = entries.map((entry) => ({ index: entry.index, element: structuredClone(entry.element) }));
    this.estimatedBytes = estimatedBytes(this.entries);
  }
  execute(state) {
    const existing = new Set(state.elements.map((element) => element.id));
    const elements = [...state.elements];
    for (const entry of [...this.entries].sort((a, b) => a.index - b.index)) {
      if (!existing.has(entry.element.id)) elements.splice(Math.min(entry.index, elements.length), 0, structuredClone(entry.element));
    }
    return { ...state, elements };
  }
  undo(state) {
    const ids = new Set(this.entries.map((entry) => entry.element.id));
    return { ...state, elements: state.elements.filter((element) => !ids.has(element.id)) };
  }
};

// src/history/board-history.ts
var ReplaceBoardCommand = class {
  constructor(label, before, after) {
    this.before = before;
    this.after = after;
    this.label = label;
    this.estimatedBytes = (JSON.stringify(before).length + JSON.stringify(after).length) * 2;
  }
  execute() {
    return cloneBoard(this.after);
  }
  undo() {
    return cloneBoard(this.before);
  }
};
var HISTORY_MEMORY_BUDGET_BYTES = 32 * 1024 * 1024;
var BoardHistory = class {
  constructor() {
    this.commands = new CommandHistory(50, HISTORY_MEMORY_BUDGET_BYTES);
    this.pending = null;
  }
  get usage() {
    return this.commands.usage;
  }
  begin(current, label = "\u7F16\u8F91\u753B\u677F") {
    if (!this.pending) this.pending = { kind: "snapshot", label, board: cloneBoard(current) };
  }
  /** For gestures that replace or append elements without mutating existing objects in place. */
  beginElements(current, label = "\u7F16\u8F91\u753B\u677F") {
    if (!this.pending) this.pending = {
      kind: "elements",
      label,
      elements: [...current.elements],
      camera: { ...current.camera }
    };
  }
  commit(current) {
    if (!this.pending) return;
    const pending = this.pending;
    this.pending = null;
    if (pending.kind === "snapshot") {
      const after2 = cloneBoard(current);
      if (JSON.stringify(pending.board) !== JSON.stringify(after2)) {
        this.commands.record(new ReplaceBoardCommand(pending.label, pending.board, after2));
      }
      return;
    }
    const beforeById = new Map(pending.elements.map((element) => [element.id, element]));
    const afterById = new Map(current.elements.map((element) => [element.id, element]));
    const before = pending.elements.flatMap(
      (element, index) => afterById.get(element.id) === element ? [] : [{ index, element }]
    );
    const after = current.elements.flatMap(
      (element, index) => beforeById.get(element.id) === element ? [] : [{ index, element }]
    );
    const cameraChanged = pending.camera.x !== current.camera.x || pending.camera.y !== current.camera.y || pending.camera.zoom !== current.camera.zoom;
    if (before.length || after.length || cameraChanged) {
      this.commands.record(new ReplaceElementsCommand(
        before,
        after,
        pending.label,
        cameraChanged ? pending.camera : void 0,
        cameraChanged ? current.camera : void 0
      ));
    }
  }
  cancel() {
    this.pending = null;
  }
  recordApplied(command) {
    this.pending = null;
    this.commands.record(command);
  }
  undo(current) {
    this.commit(current);
    return this.commands.undo(current);
  }
  redo(current) {
    return this.commands.redo(current);
  }
  clear() {
    this.pending = null;
    this.commands.clear();
  }
};

// src/history/edit-coordinator.ts
var BoardEditCoordinator = class {
  constructor(allowed, history) {
    this.allowed = allowed;
    this.history = history;
  }
  submit(board, command, alreadyApplied = false) {
    if (!this.allowed()) return null;
    const next = alreadyApplied ? board : command.execute(board);
    this.history.recordApplied(command);
    return next;
  }
  undo(board) {
    if (!this.allowed()) return null;
    const previous = this.history.undo(board);
    return previous === board ? null : previous;
  }
  redo(board) {
    if (!this.allowed()) return null;
    const next = this.history.redo(board);
    return next === board ? null : next;
  }
};

// src/platform/stylus.ts
function usesNativeStylusTouch(isIosApp, mode) {
  return isIosApp && mode === "native-touch";
}
function usesCanvasPointerCapture(isIosApp, mode) {
  return isIosApp && mode === "pointer-capture";
}
function isStylusPointer(event) {
  if (event.pointerType === "pen") return true;
  if (event.pointerType !== "touch") return false;
  return event.width <= 2 && event.height <= 2 && event.pressure > 0 && Math.abs(event.pressure - 0.5) > 0.01;
}
function findStylusTouch(list, acceptConfirmedContact = false) {
  var _a;
  return (_a = Array.from(list).map((touch) => touch).find((touch) => {
    if (touch.touchType === "stylus") return true;
    if (touch.touchType !== void 0 || touch.radiusX > 2 || touch.radiusY > 2) return false;
    if (acceptConfirmedContact) return true;
    return touch.force > 0 && Math.abs(touch.force - 0.5) > 0.01;
  })) != null ? _a : null;
}
function findTouch(list, identifier) {
  var _a;
  return (_a = Array.from(list).map((touch) => touch).find((touch) => touch.identifier === identifier)) != null ? _a : null;
}
function shouldRecoverMissingStylus(touches, changedTouches, identifier) {
  return findTouch(changedTouches, identifier) === null && findTouch(touches, identifier) === null;
}
function isStylusOnlyTouchList(list) {
  const touches = Array.from(list);
  return touches.length > 0 && touches.every((touch) => touch.touchType === "stylus");
}
function shouldRecoverPenPointerMove(event, hasActivePointer, targetsCanvas) {
  return !hasActivePointer && targetsCanvas && event.pointerType === "pen" && (event.buttons & 1) === 1 && event.pressure > 0;
}
function shouldStartStylusTouchFallback(usesPointerInput, hasActivePointer, isStylusTouch) {
  return usesPointerInput && !hasActivePointer && isStylusTouch;
}

// src/platform/input-host-setup.ts
var import_obsidian7 = require("obsidian");

// src/ui/diagnostics-panel.ts
var import_obsidian6 = require("obsidian");

// src/platform/diagnostic-snapshot.ts
function diagnosticCounterSnapshot(counters) {
  return {
    orphanRecoveries: Math.max(0, Math.round(counters.orphanRecoveries)),
    inputDocumentScrolls: Math.max(0, Math.round(counters.inputDocumentScrolls)),
    hostDocumentScrolls: Math.max(0, Math.round(counters.hostDocumentScrolls)),
    hostDocumentPenStarts: Math.max(0, Math.round(counters.hostDocumentPenStarts)),
    scribbleTouchCancels: Math.max(0, Math.round(counters.scribbleTouchCancels)),
    recoveredPointerStarts: Math.max(0, Math.round(counters.recoveredPointerStarts)),
    stylusTouchFallbackStarts: Math.max(0, Math.round(counters.stylusTouchFallbackStarts)),
    presentationRecoveryFrames: Math.max(0, Math.round(counters.presentationRecoveryFrames)),
    maxEventLoopDelayMs: Math.max(0, Math.round(counters.maxEventLoopDelayMs)),
    lastSaveMs: Math.max(0, Math.round(counters.lastSaveMs)),
    maxSaveMs: Math.max(0, Math.round(counters.maxSaveMs))
  };
}

// src/ui/diagnostics-panel.ts
function formatTraceNumber(value, digits) {
  return Number.isFinite(value) ? Number(value).toFixed(digits) : "?";
}
function formatTraceTarget(target) {
  if (!target || typeof target.tagName !== "string") return "?";
  const element = target;
  const classes = Array.from(element.classList).slice(0, 2).join(".");
  return `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ""}`;
}
function formatTouchDetails(event) {
  const describe = (list) => Array.from(list).slice(0, 5).map((item) => {
    var _a;
    const touch = item;
    return `${touch.identifier}:${(_a = touch.touchType) != null ? _a : "?"}:r${formatTraceNumber(touch.radiusX, 1)}/${formatTraceNumber(touch.radiusY, 1)}:f${formatTraceNumber(touch.force, 3)}`;
  }).join(",") || "-";
  return `touches=[${describe(event.touches)}] changed=[${describe(event.changedTouches)}] target=${formatTraceTarget(event.target)} ts=${formatTraceNumber(event.timeStamp, 1)}`;
}
function diagnosticPlatformSummary() {
  const mode = import_obsidian6.Platform.isDesktopApp ? "desktop-app" : import_obsidian6.Platform.isMobileApp ? "mobile-app" : import_obsidian6.Platform.isDesktop ? "desktop" : "mobile";
  const os = import_obsidian6.Platform.isIosApp ? "ios" : import_obsidian6.Platform.isAndroidApp ? "android" : import_obsidian6.Platform.isMacOS ? "macos" : import_obsidian6.Platform.isWin ? "windows" : import_obsidian6.Platform.isLinux ? "linux" : "unknown";
  const screen2 = import_obsidian6.Platform.isTablet ? "tablet" : import_obsidian6.Platform.isPhone ? "phone" : "screen";
  return `${mode}/${os}/${screen2}${import_obsidian6.Platform.isSafari ? "/safari" : ""}`;
}
var DIAGNOSTIC_LABELS = [
  "Apple Pencil",
  "iOS\u8F93\u5165\u901A\u9053",
  "\u6700\u8FD1\u8F93\u5165",
  "\u538B\u611F",
  "\u91C7\u6837\u7387",
  "\u5408\u5E76\u91C7\u6837",
  "\u539F\u59CB\u70B9",
  "\u5E73\u6ED1\u8F6E\u5ED3",
  "\u89E6\u6478\u70B9",
  "Pencil \u53CC\u901A\u9053",
  "Touch \u63A5\u7BA1",
  "Pointer \u540E\u5907\u5B8C\u6210",
  "\u89E6\u7B14\u72B6\u6001\u81EA\u52A8\u56DE\u6536",
  "\u5F53\u524D\u8F93\u5165\u72B6\u6001",
  "\u4E3B\u7EBF\u7A0B\u6700\u5927\u505C\u987F",
  "\u6700\u8FD1/\u6700\u957F\u4FDD\u5B58",
  "\u98DE\u884C\u8BB0\u5F55",
  "\u8F93\u5165\u9694\u79BB",
  "\u8FD0\u884C/\u6E05\u5355\u7248\u672C",
  "\u6EDA\u52A8\uFF08\u8F93\u5165/\u5BBF\u4E3B\uFF09",
  "\u5BBF\u4E3B\u8D77\u7B14",
  "Scribble \u9632\u62A4",
  "Move \u6062\u590D\u8D77\u7B14",
  "Touch \u540E\u5907\u8D77\u7B14",
  "\u753B\u7B14\u8D77\u7B14/\u5B8C\u6210",
  "\u5448\u73B0\u6062\u590D\u5E27",
  "\u6E32\u67D3\u5E27/\u6700\u6162\u5E27",
  "\u573A\u666F\u7F13\u5B58\u6784\u5EFA/\u547D\u4E2D",
  "\u6700\u6162\u7F13\u5B58\u6784\u5EFA",
  "\u6700\u8FD1\u547D\u4E2D",
  "\u753B\u5E03\u5C3A\u5BF8",
  "\u50CF\u7D20\u500D\u7387"
];
var BoardDiagnosticsPanel = class {
  constructor(el, app, callbacks) {
    this.el = el;
    this.app = app;
    this.callbacks = callbacks;
    this.valueEls = /* @__PURE__ */ new Map();
  }
  build(uiEvents) {
    this.valueEls.clear();
    this.el.empty();
    const header = this.el.createDiv({ cls: "infinite-board-diagnostics-header" });
    header.createDiv({ cls: "infinite-board-diagnostics-title", text: "iPad \u8F93\u5165\u8BCA\u65AD" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-diagnostics-close",
      attr: { type: "button", "aria-label": "\u9690\u85CF\u8F93\u5165\u8BCA\u65AD", title: "\u9690\u85CF\u8F93\u5165\u8BCA\u65AD" }
    });
    (0, import_obsidian6.setIcon)(close, "x");
    uiEvents.registerDomEvent(close, "click", () => this.callbacks.hide());
    this.bodyEl = this.el.createDiv({ cls: "infinite-board-diagnostics-body" });
    for (const label of DIAGNOSTIC_LABELS) {
      const row = this.bodyEl.createDiv({ cls: "infinite-board-diagnostics-row" });
      row.createSpan({ text: label });
      this.valueEls.set(label, row.createSpan({ text: "--" }));
    }
    this.eventsEl = this.bodyEl.createDiv({ cls: "infinite-board-diagnostics-events" });
    const actions = this.el.createDiv({ cls: "infinite-board-diagnostics-actions" });
    const copy = actions.createEl("button", { cls: "mod-cta infinite-board-diagnostics-copy", text: "\u590D\u5236\u8BCA\u65AD\u65E5\u5FD7", attr: { type: "button" } });
    const reset = actions.createEl("button", { text: "\u5F00\u59CB\u65B0\u8BB0\u5F55", attr: { type: "button" } });
    const hide = actions.createEl("button", { text: "\u5173\u95ED\u8BCA\u65AD", attr: { type: "button", "aria-label": "\u5173\u95ED\u8F93\u5165\u8BCA\u65AD" } });
    this.inputModeButton = actions.createEl("button", { attr: { type: "button" } });
    copy.addEventListener("click", () => void this.copyReport());
    reset.addEventListener("click", () => this.callbacks.reset());
    hide.addEventListener("click", () => this.callbacks.hide());
    this.inputModeButton.addEventListener("click", () => this.callbacks.toggleInputMode());
  }
  update() {
    var _a, _b, _c;
    const s = this.callbacks.getSnapshot();
    if (s.activeInputSource !== null || !this.eventsEl) return;
    const rows = [
      ["Apple Pencil", s.pencilDetected ? "\u5DF2\u68C0\u6D4B\u5230" : "\u5C1A\u672A\u68C0\u6D4B\u5230"],
      ["iOS\u8F93\u5165\u901A\u9053", s.useIosTouchEvents ? s.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : s.iosStylusTouchConfirmed ? "\u539F\u751F Stylus Touch\uFF08\u65E7\uFF09" : "\u539F\u751F Touch\uFF08\u65E7\uFF09" : "Pointer Events"],
      ["\u6700\u8FD1\u8F93\u5165", s.lastInputType],
      ["\u538B\u611F", s.lastPressure.toFixed(3)],
      ["\u91C7\u6837\u7387", `${s.sampleRate} \u70B9/\u79D2`],
      ["\u5408\u5E76\u91C7\u6837", `${s.coalescedSamples} \u70B9`],
      ["\u539F\u59CB\u70B9", `${s.currentStrokePoints}`],
      ["\u5E73\u6ED1\u8F6E\u5ED3", `${s.lastOutlinePointCount} \u70B9`],
      ["\u89E6\u6478\u70B9", `${s.touchPointerCount}`],
      ["Pencil \u53CC\u901A\u9053", `P ${s.penPointerStarts} / T ${s.stylusTouchStarts}`],
      ["Touch \u63A5\u7BA1", `${s.stylusHandoffs} \u6B21`],
      ["Pointer \u540E\u5907\u5B8C\u6210", `${s.pointerFallbackStrokes} \u7B14`],
      ["\u89E6\u7B14\u72B6\u6001\u81EA\u52A8\u56DE\u6536", `${s.orphanedStylusRecoveries} \u6B21`],
      ["\u5F53\u524D\u8F93\u5165\u72B6\u6001", `${(_a = s.activeInputSource) != null ? _a : "\u7A7A\u95F2"} / ${(_b = s.stylusTouchId) != null ? _b : "-"}`],
      ["\u4E3B\u7EBF\u7A0B\u6700\u5927\u505C\u987F", `${Math.round(s.maxEventLoopDelay)} ms`],
      ["\u6700\u8FD1/\u6700\u957F\u4FDD\u5B58", `${Math.round(s.lastSaveDuration)} / ${Math.round(s.maxSaveDuration)} ms`],
      ["\u98DE\u884C\u8BB0\u5F55", `${s.inputTrace.size} \u6761`],
      ["\u8F93\u5165\u9694\u79BB", s.hasInputFrame ? "iPad \u5B50\u6587\u6863" : "\u4E3B\u6587\u6863"],
      ["\u8FD0\u884C/\u6E05\u5355\u7248\u672C", `${RUNTIME_VERSION} / ${s.manifestVersion}`],
      ["\u6784\u5EFA\u6807\u8BC6", BUILD_FINGERPRINT],
      ["\u6EDA\u52A8\uFF08\u8F93\u5165/\u5BBF\u4E3B\uFF09", `${s.inputDocumentScrolls} / ${s.hostDocumentScrolls}`],
      ["\u5BBF\u4E3B\u8D77\u7B14", `${s.hostDocumentPenStarts} \u6B21`],
      ["Scribble \u9632\u62A4", `${s.scribbleTouchCancels} \u4E2A Touch \u9636\u6BB5`],
      ["Move \u6062\u590D\u8D77\u7B14", `${s.recoveredPointerStarts} \u6B21`],
      ["Touch \u540E\u5907\u8D77\u7B14", `${s.stylusTouchFallbackStarts} \u6B21`],
      ["\u753B\u7B14\u8D77\u7B14/\u5B8C\u6210", s.inputToolMetrics.compactSummary()],
      ["\u5448\u73B0\u6062\u590D\u5E27", `${s.presentationRecoveryFrames} \u5E27`],
      ["\u6E32\u67D3\u5E27/\u6700\u6162\u5E27", `${s.renderMetrics.renderFrames} / ${s.renderMetrics.maxRenderDurationMs.toFixed(1)} ms`],
      ["\u573A\u666F\u7F13\u5B58\u6784\u5EFA/\u547D\u4E2D", `${s.renderMetrics.sceneCacheBuilds} / ${s.renderMetrics.sceneCacheHits}`],
      ["\u6700\u6162\u7F13\u5B58\u6784\u5EFA", `${s.renderMetrics.maxSceneCacheBuildDurationMs.toFixed(1)} ms`],
      ["\u6700\u8FD1\u547D\u4E2D", s.lastHitTarget],
      ["\u753B\u5E03\u5C3A\u5BF8", s.viewport],
      ["\u50CF\u7D20\u500D\u7387", `${Math.min(window.devicePixelRatio || 1, 3).toFixed(2)}\xD7`]
    ];
    for (const [label, value] of rows) {
      (_c = this.valueEls.get(label)) == null ? void 0 : _c.setText(value);
    }
    this.eventsEl.setText(s.recentPointerEvents.slice(-4).join("\n") || "\u5C1A\u65E0\u8F93\u5165\u4E8B\u4EF6");
    this.inputModeButton.setText(s.iosInputMode === "pointer-capture" ? "\u5207\u6362\u5230\u539F\u751F Touch\uFF08\u65E7\uFF09" : "\u5207\u6362\u5230\u65B0 Pointer");
  }
  async copyReport() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
    const s = this.callbacks.getSnapshot();
    const counters = diagnosticCounterSnapshot({
      orphanRecoveries: s.orphanedStylusRecoveries,
      inputDocumentScrolls: s.inputDocumentScrolls,
      hostDocumentScrolls: s.hostDocumentScrolls,
      hostDocumentPenStarts: s.hostDocumentPenStarts,
      scribbleTouchCancels: s.scribbleTouchCancels,
      recoveredPointerStarts: s.recoveredPointerStarts,
      stylusTouchFallbackStarts: s.stylusTouchFallbackStarts,
      presentationRecoveryFrames: s.presentationRecoveryFrames,
      maxEventLoopDelayMs: s.maxEventLoopDelay,
      lastSaveMs: s.lastSaveDuration,
      maxSaveMs: s.maxSaveDuration
    });
    const report = s.inputTrace.report({
      manifestVersion: s.manifestVersion,
      runtimeVersion: RUNTIME_VERSION,
      buildFingerprint: BUILD_FINGERPRINT,
      iosApp: s.useIosTouchEvents,
      iosInputMode: s.iosInputMode,
      inputDocument: s.hasInputFrame ? "isolated-child" : "host",
      runtimeMatchesManifest: runtimeMatchesManifest(s.manifestVersion),
      platform: diagnosticPlatformSummary(),
      viewport: s.clientSize,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 3),
      visibility: document.visibilityState,
      orientation: (_b = (_a = screen.orientation) == null ? void 0 : _a.type) != null ? _b : "unknown",
      elements: s.totalElements,
      points: s.totalPoints,
      historyUndoCount: s.historyUsage.undoCount,
      historyRedoCount: s.historyUsage.redoCount,
      historyEstimatedBytes: s.historyUsage.estimatedBytes,
      imageCacheEntries: s.imageCache.entries,
      imageCacheEstimatedBytes: s.imageCache.estimatedBytes,
      imageCacheVisibleEntries: s.imageCache.visibleEntries,
      imagePendingRetries: s.imageCache.pendingRetries,
      boardBytes: (_d = (_c = s.health) == null ? void 0 : _c.boardBytes) != null ? _d : 0,
      referencedImages: (_f = (_e = s.health) == null ? void 0 : _e.referencedImages) != null ? _f : 0,
      missingImages: (_h = (_g = s.health) == null ? void 0 : _g.missingImages) != null ? _h : 0,
      unlinkedImages: (_j = (_i = s.health) == null ? void 0 : _i.unlinkedPaths.length) != null ? _j : 0,
      pencilConfirmed: s.iosStylusTouchConfirmed,
      ...counters,
      renderFrames: s.renderMetrics.renderFrames,
      maxRenderDurationMs: Number(s.renderMetrics.maxRenderDurationMs.toFixed(1)),
      sceneCacheBuilds: s.renderMetrics.sceneCacheBuilds,
      sceneCacheHits: s.renderMetrics.sceneCacheHits,
      maxSceneCacheBuildDurationMs: Number(s.renderMetrics.maxSceneCacheBuildDurationMs.toFixed(1)),
      toolInputMetrics: s.inputToolMetrics.reportSummary(),
      lastHitTarget: s.lastHitTarget
    });
    try {
      await navigator.clipboard.writeText(report);
      new import_obsidian6.Notice("\u8F93\u5165\u8BCA\u65AD\u65E5\u5FD7\u5DF2\u590D\u5236\uFF0C\u8BF7\u76F4\u63A5\u7C98\u8D34\u53D1\u7ED9\u6211\u3002", 3500);
    } catch (error) {
      console.error("Infinite Board: diagnostic copy failed", error);
      new DiagnosticReportModal(this.app, report).open();
      new import_obsidian6.Notice("\u81EA\u52A8\u590D\u5236\u5931\u8D25\uFF0C\u5DF2\u6253\u5F00\u53EF\u624B\u52A8\u590D\u5236\u7684\u65E5\u5FD7\u3002", 4500);
    }
  }
};

// src/platform/input-host-setup.ts
function createIsolatedDrawingCanvas(app, contentEl, pluginId, useIosTouchEvents, onInputFrameCreated) {
  if (!useIosTouchEvents) {
    return contentEl.createEl("canvas", {
      cls: "infinite-board-canvas",
      attr: { tabindex: "0", "aria-label": "\u65E0\u9650\u753B\u5E03" }
    });
  }
  const frame = contentEl.createEl("iframe", {
    cls: "infinite-board-input-frame",
    attr: { title: "\u65E0\u9650\u753B\u5E03\u8F93\u5165\u5C42", tabindex: "-1" }
  });
  const frameDocument = frame.contentDocument;
  if (!frameDocument) throw new Error("iPad input document is unavailable");
  const stylesheetPath = (0, import_obsidian7.normalizePath)(`${app.vault.configDir}/plugins/${pluginId}/styles.css`);
  const inputMarkup = new DOMParser().parseFromString(
    [
      "<!doctype html>",
      '<html class="infinite-board-input-document">',
      "<head>",
      '<link rel="stylesheet" data-infinite-board-stylesheet>',
      "</head>",
      '<body class="infinite-board-input-body">',
      '<canvas class="infinite-board-canvas" aria-label="\u65E0\u9650\u753B\u5E03"></canvas>',
      "</body>",
      "</html>"
    ].join(""),
    "text/html"
  );
  const stylesheet = inputMarkup.querySelector("link[data-infinite-board-stylesheet]");
  if (!stylesheet) throw new Error("iPad input stylesheet template is unavailable");
  stylesheet.href = app.vault.adapter.getResourcePath(stylesheetPath);
  frameDocument.replaceChild(
    frameDocument.adoptNode(inputMarkup.documentElement),
    frameDocument.documentElement
  );
  const canvas = frameDocument.querySelector("canvas.infinite-board-canvas");
  if (!canvas) throw new Error("iPad input canvas is unavailable");
  onInputFrameCreated(frame);
  return canvas;
}
function registerScribbleGuard(target, scope, host) {
  if (!host.useIosTouchEvents) return;
  const guard = (event) => {
    if (!isStylusOnlyTouchList(event.changedTouches)) return;
    event.preventDefault();
    host.recordScribbleTouchCancel();
    if (scope === "input" && host.isEditingAllowed() && host.usesCanvasPointerInput()) {
      if (event.type === "touchstart" && shouldStartStylusTouchFallback(true, host.hasDrawingPointer(), true)) {
        host.recordStylusTouchFallbackStart();
        host.inputToolMetrics.recordRecovery(host.getTool(), "stylus-touch-fallback");
        host.traceInput("stylus-touch-fallback-start", formatTouchDetails(event));
        host.onTouchStart(event, true);
      } else if (host.getActiveInputSource() === "touch" && event.type === "touchmove") {
        host.onTouchMove(event, true);
      } else if (host.getActiveInputSource() === "touch" && event.type === "touchend") {
        host.onTouchEnd(event, "end", true);
      }
    }
    if (event.type !== "touchmove") {
      host.traceInput("scribble-touch-cancelled", `${scope} ${event.type} ${formatTouchDetails(event)}`);
    }
  };
  for (const type of ["touchstart", "touchmove", "touchend"]) {
    if (target.nodeType === Node.DOCUMENT_NODE) {
      host.uiEvents.registerDomEvent(target, type, guard, { capture: true, passive: false });
    } else {
      host.uiEvents.registerDomEvent(target, type, guard, { capture: true, passive: false });
    }
  }
}
function registerInputWindowEvents(host) {
  const canvas = host.getCanvas();
  const inputWindow = canvas.ownerDocument.defaultView;
  if (!inputWindow) throw new Error("Drawing input window is unavailable");
  const inputDocument = canvas.ownerDocument;
  registerScribbleGuard(inputDocument, "input", host);
  host.uiEvents.registerDomEvent(inputDocument, "selectstart", (event) => {
    var _a;
    if ((_a = host.getPasteProxy()) == null ? void 0 : _a.contains(event.target)) return;
    event.preventDefault();
    host.traceInput("selectstart-blocked", `target=${formatTraceTarget(event.target)}`);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputDocument, "scroll", (event) => {
    host.recordInputDocumentScroll();
    host.traceInput("input-scroll", `target=${formatTraceTarget(event.target)}`);
  }, { capture: true, passive: true });
  if (inputDocument !== document) {
    host.uiEvents.registerDomEvent(document, "pointerdown", (event) => {
      if (event.pointerType !== "pen" || !host.pointInsideView(event.clientX, event.clientY)) return;
      host.recordHostDocumentPenStart();
      host.traceInput("host-pointerdown", host.pointerDetails(event));
    }, { capture: true, passive: true });
    host.uiEvents.registerDomEvent(document, "scroll", (event) => {
      host.recordHostDocumentScroll();
      host.traceInput("host-scroll", `target=${formatTraceTarget(event.target)}`);
    }, { capture: true, passive: true });
  }
  host.uiEvents.registerDomEvent(inputWindow, "pointerdown", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    if (host.isCanvasInputEvent(event)) host.onPointerDown(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchstart", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    if (host.isCanvasInputEvent(event)) host.onTouchStart(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointermove", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerMove(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointerup", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerUp(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointercancel", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerUp(event, "cancel");
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchmove", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchMove(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchend", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchEnd(event, "end");
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchcancel", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchEnd(event, "cancel");
  }, { capture: true, passive: false });
}
function registerHostScribbleAndPenButtons(host) {
  if (!host.useIosTouchEvents) return;
  const contentEl = host.contentEl;
  registerScribbleGuard(contentEl, "host", host);
  let penButtonPress = null;
  let lastPenActivatedButton = null;
  let suppressPenClickUntil = 0;
  let dispatchingPenButtonClick = false;
  const closestButton = (target) => {
    if (!target || typeof target.closest !== "function") return null;
    const button = target.closest("button");
    return button instanceof HTMLButtonElement && contentEl.contains(button) ? button : null;
  };
  host.uiEvents.registerDomEvent(contentEl, "pointerdown", (event) => {
    if (event.pointerType !== "pen") return;
    const button = closestButton(event.target);
    penButtonPress = button ? { pointerId: event.pointerId, button } : null;
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "pointerup", (event) => {
    const press = penButtonPress;
    if (!press || event.pointerId !== press.pointerId) return;
    penButtonPress = null;
    const hit = press.button.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    if (!hit || !press.button.contains(hit)) return;
    lastPenActivatedButton = press.button;
    suppressPenClickUntil = performance.now() + 700;
    dispatchingPenButtonClick = true;
    press.button.click();
    dispatchingPenButtonClick = false;
    host.traceInput("pen-button-activated", formatTraceTarget(press.button));
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "pointercancel", (event) => {
    if ((penButtonPress == null ? void 0 : penButtonPress.pointerId) === event.pointerId) penButtonPress = null;
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "click", (event) => {
    if (dispatchingPenButtonClick || !event.isTrusted || performance.now() >= suppressPenClickUntil) return;
    const button = closestButton(event.target);
    if (!button || button !== lastPenActivatedButton) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    lastPenActivatedButton = null;
  }, { capture: true, passive: false });
}

// src/ui/touch-controls.ts
function supportsPhoneFingerDrawing(tool) {
  return tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser" || tool === "eraser" || tool === "select";
}
function bindRangeDrag(input) {
  let pointer = null;
  const apply = (event) => {
    const rect = input.getBoundingClientRect();
    const min = Number(input.min), max = Number(input.max), step = Number(input.step) || 1;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left - 12) / Math.max(1, rect.width - 24)));
    input.value = String(Math.max(min, Math.min(max, min + Math.round(ratio * (max - min) / step) * step)));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const down = (event) => {
    if (event.pointerType === "mouse" || pointer !== null) return;
    pointer = event.pointerId;
    event.preventDefault();
    input.setPointerCapture(pointer);
    apply(event);
  };
  const move = (event) => {
    if (event.pointerId !== pointer) return;
    event.preventDefault();
    apply(event);
  };
  const end = (event) => {
    if (event.pointerId !== pointer) return;
    if (event.type === "pointerup") apply(event);
    const id = pointer;
    pointer = null;
    if (input.hasPointerCapture(id)) input.releasePointerCapture(id);
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  input.addEventListener("pointerdown", down);
  input.addEventListener("pointermove", move);
  input.addEventListener("pointerup", end);
  input.addEventListener("pointercancel", end);
  input.addEventListener("lostpointercapture", end);
  return () => {
    input.removeEventListener("pointerdown", down);
    input.removeEventListener("pointermove", move);
    input.removeEventListener("pointerup", end);
    input.removeEventListener("pointercancel", end);
    input.removeEventListener("lostpointercapture", end);
  };
}
function bindPhoneGestures(canvas, update, onPointer) {
  const touch = (event) => {
    const rect = canvas.getBoundingClientRect();
    const points = Array.from(event.touches).filter((t) => t.target === canvas && t.touchType !== "stylus").map((t) => ({ id: t.identifier, x: t.clientX - rect.left, y: t.clientY - rect.top }));
    if (event.cancelable && Array.from(event.changedTouches).some((t) => t.target === canvas && t.touchType !== "stylus")) event.preventDefault();
    update(points, event.type === "touchmove");
  };
  const pointer = (event) => {
    if (event.pointerType === "touch") {
      onPointer(event);
      event.stopImmediatePropagation();
    }
  };
  const touchTypes = ["touchstart", "touchmove", "touchend", "touchcancel"];
  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"];
  for (const type of touchTypes) canvas.addEventListener(type, touch, { passive: false });
  for (const type of pointerTypes) canvas.addEventListener(type, pointer, true);
  return () => {
    for (const type of touchTypes) canvas.removeEventListener(type, touch);
    for (const type of pointerTypes) canvas.removeEventListener(type, pointer, true);
  };
}

// src/platform/phone-finger-controller.ts
var PhoneFingerController = class {
  constructor(host) {
    this.host = host;
    this.input = null;
    this.activeDrawingPointer = null;
  }
  get drawingPointer() {
    return this.activeDrawingPointer;
  }
  reset() {
    this.input = null;
    this.activeDrawingPointer = null;
  }
  onPointer(event) {
    if (!this.host.isEditingAllowed()) return;
    if (!supportsPhoneFingerDrawing(this.host.getTool())) {
      if (event.type === "pointerdown") this.host.beginCanvasLongPress(event);
      else if (event.type === "pointermove") this.host.updateCanvasLongPress(event);
      else this.host.cancelCanvasLongPress(event.pointerId);
      return;
    }
    const active = this.input;
    if (event.type === "pointerdown") {
      if (active && active.pointerId !== event.pointerId) this.cancel();
      if (!this.input) this.input = { pointerId: event.pointerId, down: event, started: false };
      return;
    }
    if (!active || active.pointerId !== event.pointerId) return;
    if (event.type === "pointermove") {
      if (!active.started) {
        if (this.host.getTouchPointerCount() > 1) {
          this.cancel();
          return;
        }
        this.activeDrawingPointer = active.pointerId;
        this.startDrawing(active.down);
        active.started = true;
      }
      this.moveDrawing(event);
      return;
    }
    if (event.type === "pointerup" && !active.started) {
      this.activeDrawingPointer = active.pointerId;
      this.startDrawing(active.down);
      active.started = true;
    }
    if (active.started) this.finishDrawing(event, event.type === "pointercancel" ? "cancel" : "up");
    this.reset();
  }
  cancel() {
    const active = this.input;
    this.host.cancelCanvasLongPress(active == null ? void 0 : active.pointerId);
    if ((active == null ? void 0 : active.started) && this.activeDrawingPointer === active.pointerId && this.host.getDrawingPointer() === active.pointerId) {
      const currentStroke = this.host.getCurrentStroke();
      const tool = this.host.getTool();
      if (currentStroke) {
        const elements = this.host.getData().elements;
        const index = elements.findIndex((element) => element.id === currentStroke.id);
        if (index >= 0) elements.splice(index, 1);
        this.host.getSpatialIndex().remove(currentStroke.id);
        this.host.deleteStrokePathCache(currentStroke.id);
        this.host.setCurrentStroke(null);
        this.host.clearActiveDiagnosticTool();
        this.host.invalidateSceneCache();
      } else if (tool === "select") {
        this.host.cancelSelection();
      } else if (tool === "laser") {
        this.host.finishActiveInput(false);
      } else if (tool === "eraser") {
        this.host.commitHistory();
      }
      this.host.setDrawingPointer(null);
      this.host.setActiveInputSource(null);
      this.host.setActivePointerStartedAt(0);
      this.host.setLastEraserPoint(null);
      this.host.setEraserPreview(null);
      this.host.setActiveInputPersistent(true);
      this.host.scheduleRender();
    }
    this.reset();
  }
  startDrawing(event) {
    const screen2 = this.host.eventPoint(event);
    const tool = this.host.getTool();
    this.host.clearSaveTimer();
    this.host.setDrawingPointer(event.pointerId);
    this.host.setActiveInputSource("pointer");
    this.host.setActivePointerStartedAt(event.timeStamp);
    try {
      this.host.getCanvas().setPointerCapture(event.pointerId);
    } catch (e) {
    }
    if (tool === "eraser") {
      this.host.setEraserPreview(this.host.screenToWorld(screen2));
      this.host.setActiveInputPersistent(false);
      this.host.setLastEraserPoint(null);
      this.host.pushHistory();
      this.host.eraseAlongPath(this.host.screenToWorld(screen2));
    } else if (tool === "select") {
      this.host.setActiveInputPersistent(false);
      this.host.startSelection(event.pointerId, screen2, false);
    } else if (tool === "laser") {
      this.host.recordToolStart(tool);
      this.host.createLaserStroke(this.host.makePoint(this.host.screenToWorld(screen2), event, 0.5));
    } else {
      this.host.recordToolStart(tool);
      this.host.setActiveInputPersistent(true);
      this.host.markDirty(false);
      const stroke = this.host.createPersistentStroke(this.host.makePoint(this.host.screenToWorld(screen2), event));
      this.host.setCurrentStroke(stroke);
      this.host.getData().elements.push(stroke);
      this.host.getSpatialIndex().upsert(stroke);
    }
    event.preventDefault();
    this.host.scheduleRender();
  }
  moveDrawing(event) {
    if (this.host.getDrawingPointer() !== event.pointerId) return;
    const screen2 = this.host.eventPoint(event);
    const tool = this.host.getTool();
    if (tool === "eraser") {
      this.host.setEraserPreview(this.host.screenToWorld(screen2));
      for (const sample of this.host.pointerSamples(event)) {
        this.host.eraseAlongPath(this.host.screenToWorld(this.host.eventPoint(sample)));
      }
    } else if (tool === "select" && this.host.isSelectionActive()) {
      this.host.updateSelection(this.host.screenToWorld(screen2));
    } else if (tool === "laser" && this.host.isLaserDrawing()) {
      const samples = this.host.pointerSamples(event);
      this.host.recordInput(event, samples.length, "touch");
      for (const sample of samples) {
        this.host.appendLaserPoint(this.host.makePoint(this.host.screenToWorld(this.host.eventPoint(sample)), sample, 0.5));
      }
    } else if (this.host.getCurrentStroke()) {
      const samples = this.host.pointerSamples(event);
      this.host.recordInput(event, samples.length, "touch");
      this.host.appendStrokeSamples(samples);
    }
    event.preventDefault();
    this.host.scheduleRender();
  }
  finishDrawing(event, kind) {
    if (this.host.getDrawingPointer() !== event.pointerId) return;
    const tool = this.host.getTool();
    if (tool === "select" && this.host.isSelectionActive()) {
      if (kind === "cancel") {
        this.host.cancelSelection();
        this.host.finishActiveInput(false);
      } else {
        const changed = this.host.finishSelection(this.host.screenToWorld(this.host.eventPoint(event)));
        this.host.finishActiveInput(changed);
      }
      event.preventDefault();
      return;
    }
    if (tool === "eraser" && kind === "up") this.host.eraseAlongPath(this.host.screenToWorld(this.host.eventPoint(event)));
    if (this.host.getCurrentStroke()) this.host.appendStrokeSamples([event]);
    if (tool === "laser" && this.host.isLaserDrawing()) {
      this.host.finishLaserStroke(this.host.makePoint(this.host.screenToWorld(this.host.eventPoint(event)), event, 0.5));
    }
    this.host.setEraserPreview(null);
    this.host.finishActiveInput(kind === "up" && this.host.isActiveInputPersistent());
    event.preventDefault();
  }
};

// src/persistence/board-session.ts
var BoardSession = class {
  constructor() {
    this.nextId = 0;
    this.active = null;
  }
  begin(file) {
    const token = { id: ++this.nextId, file };
    this.active = token;
    return token;
  }
  currentForFile(file) {
    var _a;
    return ((_a = this.active) == null ? void 0 : _a.file) === file ? this.active : null;
  }
  currentForPath(path) {
    var _a;
    return ((_a = this.active) == null ? void 0 : _a.file.path) === path ? this.active : null;
  }
  isCurrent(token) {
    return this.active === token;
  }
  end(token) {
    if (token && this.isCurrent(token)) this.active = null;
  }
};
var BoardSaveFlights = class {
  constructor() {
    this.active = /* @__PURE__ */ new Map();
  }
  track(token, operation) {
    const tracked = operation.finally(() => {
      if (this.active.get(token) === tracked) this.active.delete(token);
    });
    this.active.set(token, tracked);
    return tracked;
  }
  wait(token) {
    var _a;
    return (_a = this.active.get(token)) != null ? _a : Promise.resolve();
  }
};

// src/selection/operations.ts
function selectedEditable(elements, selectedIds) {
  return elements.filter((element) => selectedIds.has(element.id) && !element.locked);
}
function alignElements(elements, selectedIds, alignment) {
  const result = elements.map((element) => selectedIds.has(element.id) && !element.locked ? structuredClone(element) : element);
  const selected = selectedEditable(result, selectedIds);
  if (selected.length < 2) return result;
  const bounds = selected.map(elementBounds);
  const target = alignment === "left" ? Math.min(...bounds.map((value) => value.minX)) : alignment === "right" ? Math.max(...bounds.map((value) => value.maxX)) : alignment === "top" ? Math.min(...bounds.map((value) => value.minY)) : alignment === "bottom" ? Math.max(...bounds.map((value) => value.maxY)) : alignment === "center-x" ? (Math.min(...bounds.map((value) => value.minX)) + Math.max(...bounds.map((value) => value.maxX))) / 2 : (Math.min(...bounds.map((value) => value.minY)) + Math.max(...bounds.map((value) => value.maxY))) / 2;
  selected.forEach((element, index) => {
    const bound = bounds[index];
    const current = alignment === "left" ? bound.minX : alignment === "right" ? bound.maxX : alignment === "top" ? bound.minY : alignment === "bottom" ? bound.maxY : alignment === "center-x" ? (bound.minX + bound.maxX) / 2 : (bound.minY + bound.maxY) / 2;
    const horizontal = alignment === "left" || alignment === "right" || alignment === "center-x";
    const delta = target - current;
    if (Math.abs(delta) > 1e-9) translateElement(element, structuredClone(element), horizontal ? delta : 0, horizontal ? 0 : delta);
  });
  return result;
}
function distributeElements(elements, selectedIds, direction) {
  const result = elements.map((element) => selectedIds.has(element.id) && !element.locked ? structuredClone(element) : element);
  const selected = selectedEditable(result, selectedIds);
  if (selected.length < 3) return result;
  const entries = selected.map((element) => ({ element, bounds: elementBounds(element) })).sort((left, right) => direction === "horizontal" ? left.bounds.minX - right.bounds.minX : left.bounds.minY - right.bounds.minY);
  const first = entries[0].bounds;
  const last = entries[entries.length - 1].bounds;
  const totalSize = entries.reduce((sum, entry) => sum + (direction === "horizontal" ? entry.bounds.maxX - entry.bounds.minX : entry.bounds.maxY - entry.bounds.minY), 0);
  const span = direction === "horizontal" ? last.maxX - first.minX : last.maxY - first.minY;
  const gap = (span - totalSize) / (entries.length - 1);
  let cursor = direction === "horizontal" ? first.minX : first.minY;
  for (const entry of entries) {
    const current = direction === "horizontal" ? entry.bounds.minX : entry.bounds.minY;
    const delta = cursor - current;
    if (Math.abs(delta) > 1e-9) translateElement(entry.element, structuredClone(entry.element), direction === "horizontal" ? delta : 0, direction === "vertical" ? delta : 0);
    cursor += (direction === "horizontal" ? entry.bounds.maxX - entry.bounds.minX : entry.bounds.maxY - entry.bounds.minY) + gap;
  }
  return result;
}
function rotateImageToPoint(image, point) {
  const centerX = image.x + image.width / 2;
  const centerY = image.y + image.height / 2;
  const degrees = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI + 90;
  const result = structuredClone(image);
  result.rotation = (degrees % 360 + 360) % 360;
  result.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return result;
}
function cropImageFromHandle(image, handle, point, minimumSize) {
  const centerX = image.x + image.width / 2;
  const centerY = image.y + image.height / 2;
  const radians = -image.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
  const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
  const left = -image.width / 2;
  const right = image.width / 2;
  const top = -image.height / 2;
  const bottom = image.height / 2;
  let nextLeft = left;
  let nextRight = right;
  let nextTop = top;
  let nextBottom = bottom;
  if (handle.includes("w")) nextLeft = Math.min(right - minimumSize, Math.max(left, localX));
  if (handle.includes("e")) nextRight = Math.max(left + minimumSize, Math.min(right, localX));
  if (handle.includes("n")) nextTop = Math.min(bottom - minimumSize, Math.max(top, localY));
  if (handle.includes("s")) nextBottom = Math.max(top + minimumSize, Math.min(bottom, localY));
  return cropImage(image, {
    left: (nextLeft - left) / image.width,
    right: (right - nextRight) / image.width,
    top: (nextTop - top) / image.height,
    bottom: (bottom - nextBottom) / image.height
  });
}
function cropImage(image, margins) {
  const left = Math.min(0.9, Math.max(0, margins.left));
  const right = Math.min(0.9 - left, Math.max(0, margins.right));
  const top = Math.min(0.9, Math.max(0, margins.top));
  const bottom = Math.min(0.9 - top, Math.max(0, margins.bottom));
  if (left + right + top + bottom <= 1e-9) return structuredClone(image);
  const widthScale = 1 - left - right;
  const heightScale = 1 - top - bottom;
  const centerX = image.x + image.width / 2;
  const centerY = image.y + image.height / 2;
  const localShiftX = image.width * (left - right) / 2;
  const localShiftY = image.height * (top - bottom) / 2;
  const radians = image.rotation * Math.PI / 180;
  const shiftedCenterX = centerX + localShiftX * Math.cos(radians) - localShiftY * Math.sin(radians);
  const shiftedCenterY = centerY + localShiftX * Math.sin(radians) + localShiftY * Math.cos(radians);
  const result = structuredClone(image);
  result.width = image.width * widthScale;
  result.height = image.height * heightScale;
  result.x = shiftedCenterX - result.width / 2;
  result.y = shiftedCenterY - result.height / 2;
  result.crop = {
    x: image.crop.x + image.crop.width * left,
    y: image.crop.y + image.crop.height * top,
    width: image.crop.width * widthScale,
    height: image.crop.height * heightScale
  };
  result.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return result;
}

// src/selection/controller.ts
var SelectionController = class {
  constructor() {
    this.ids = /* @__PURE__ */ new Set();
    this.drag = null;
    this.imageEditMode = null;
  }
  get selectedIds() {
    return this.ids;
  }
  get activePointerId() {
    var _a, _b;
    return (_b = (_a = this.drag) == null ? void 0 : _a.pointerId) != null ? _b : null;
  }
  get dragView() {
    return this.drag ? { kind: this.drag.kind, lasso: this.drag.lasso } : null;
  }
  get editMode() {
    return this.imageEditMode;
  }
  setImageEditMode(mode) {
    this.imageEditMode = mode;
    this.drag = null;
  }
  toggleImageEditMode(mode) {
    this.setImageEditMode(this.imageEditMode === mode ? null : mode);
  }
  setSelected(ids) {
    const next = new Set(ids);
    const changed = next.size !== this.ids.size || [...next].some((id) => !this.ids.has(id));
    this.ids = next;
    if (changed || this.ids.size !== 1) this.imageEditMode = null;
  }
  clear() {
    this.ids.clear();
    this.drag = null;
    this.imageEditMode = null;
  }
  selected(elements) {
    return elements.filter((element) => this.ids.has(element.id));
  }
  bounds(elements) {
    return unionBounds(this.selected(elements));
  }
  transferPointer(pointerId) {
    if (this.drag) this.drag.pointerId = pointerId;
  }
  start(elements, hitCandidates, pointerId, world, zoom, additive, mode = "lasso") {
    const selectedImage = this.singleEditableImage(elements);
    const imageHandle = selectedImage && this.imageEditMode === "crop" ? this.imageCropHandleAt(selectedImage, world, zoom) : null;
    const rotationHandle = selectedImage && this.imageEditMode === "rotate" && this.imageRotationHandleAt(selectedImage, world, zoom);
    const handle = imageHandle || rotationHandle ? null : this.resizeHandleAt(elements, world, zoom);
    const hit = imageHandle || rotationHandle ? selectedImage : handle ? this.selected(elements)[0] : this.hitElement(hitCandidates, world, zoom);
    if (hit && !this.ids.has(hit.id)) {
      if (!additive) this.ids.clear();
      this.ids.add(hit.id);
    } else if (hit && additive) {
      this.ids.delete(hit.id);
      this.drag = null;
      this.imageEditMode = null;
      return;
    }
    if (this.ids.size !== 1 || hit && selectedImage && hit.id !== selectedImage.id) this.imageEditMode = null;
    const originals = /* @__PURE__ */ new Map();
    for (const element of this.selected(elements)) originals.set(element.id, structuredClone(element));
    this.drag = {
      pointerId,
      kind: imageHandle ? "crop" : rotationHandle ? "rotate" : handle ? "resize" : hit ? "move" : mode === "rectangle" ? "marquee" : "lasso",
      start: world,
      current: world,
      handle: handle != null ? handle : void 0,
      imageHandle: imageHandle != null ? imageHandle : void 0,
      originals,
      baseSelection: additive ? new Set(this.ids) : /* @__PURE__ */ new Set(),
      lasso: [world],
      changed: false
    };
    if (!hit && !additive) this.ids.clear();
  }
  update(elements, point, zoom, selectionCandidates = elements) {
    const drag = this.drag;
    if (!drag) return false;
    drag.current = point;
    if (drag.kind === "lasso" || drag.kind === "marquee") {
      const previous = drag.lasso[drag.lasso.length - 1];
      if (drag.kind === "marquee") drag.lasso = [drag.start, point];
      else if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 2 / zoom) drag.lasso.push(point);
      const selected = new Set(drag.baseSelection);
      const bounds = {
        minX: Math.min(drag.start.x, point.x),
        minY: Math.min(drag.start.y, point.y),
        maxX: Math.max(drag.start.x, point.x),
        maxY: Math.max(drag.start.y, point.y)
      };
      for (const element of selectionCandidates) {
        if (drag.kind === "marquee" ? elementIntersectsBounds(element, bounds) : elementIntersectsLasso(element, drag.lasso)) selected.add(element.id);
      }
      this.ids = selected;
      return false;
    }
    if (!drag.changed && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < 0.4 / zoom) return false;
    const editable = this.selected(elements).filter((element) => !element.locked);
    if (!editable.length) return false;
    drag.changed = true;
    if ((drag.kind === "crop" || drag.kind === "rotate") && editable.length === 1 && editable[0].type === "image") {
      const source = drag.originals.get(editable[0].id);
      if (!source || source.type !== "image") return false;
      const next = drag.kind === "crop" && drag.imageHandle ? cropImageFromHandle(source, drag.imageHandle, point, 24 / zoom) : rotateImageToPoint(source, point);
      Object.assign(editable[0], next);
    } else if (drag.kind === "resize" && drag.handle) {
      const originals = [...drag.originals.values()].filter((element) => !element.locked);
      const sourceBounds = unionBounds(originals);
      if (!sourceBounds) return false;
      const anchor = {
        x: drag.handle.includes("w") ? sourceBounds.maxX : sourceBounds.minX,
        y: drag.handle.includes("n") ? sourceBounds.maxY : sourceBounds.minY
      };
      const width = Math.max(1 / zoom, sourceBounds.maxX - sourceBounds.minX);
      const height = Math.max(1 / zoom, sourceBounds.maxY - sourceBounds.minY);
      const scale = Math.max(32 / zoom / Math.max(width, height), Math.hypot(point.x - anchor.x, point.y - anchor.y) / Math.hypot(width, height));
      for (const element of editable) {
        const source = drag.originals.get(element.id);
        if (source) scaleElementFromAnchor(element, source, anchor, scale);
      }
    } else {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      for (const element of editable) {
        const source = drag.originals.get(element.id);
        if (source) translateElement(element, source, dx, dy);
      }
    }
    return true;
  }
  finish(elements, point, zoom, selectionCandidates = elements) {
    if (!this.drag) return null;
    this.update(elements, point, zoom, selectionCandidates);
    const drag = this.drag;
    this.drag = null;
    if (!drag.changed) return null;
    return {
      before: [...drag.originals.values()].map((element) => structuredClone(element)),
      after: this.selected(elements).map((element) => structuredClone(element))
    };
  }
  cancel(elements) {
    if (!this.drag) return false;
    const drag = this.drag;
    this.drag = null;
    if (!drag.changed) return false;
    for (const element of elements) {
      const original = drag.originals.get(element.id);
      if (original) Object.assign(element, structuredClone(original));
    }
    return true;
  }
  resizeHandleAt(elements, point, zoom) {
    const selected = this.selected(elements);
    if (!selected.length || selected.some((element) => element.locked)) return null;
    const bounds = unionBounds(selected);
    if (!bounds) return null;
    const tolerance = 14 / zoom;
    for (const [handle, position] of Object.entries(handlePoints(bounds))) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }
  singleEditableImage(elements) {
    const selected = this.selected(elements);
    return selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
  }
  imageCropHandleAt(image, point, zoom) {
    const tolerance = 14 / zoom;
    for (const [handle, position] of Object.entries(imageCropHandlePoints(image))) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }
  imageRotationHandleAt(image, point, zoom) {
    const position = imageRotationHandlePoint(image, 34 / zoom);
    return Math.hypot(point.x - position.x, point.y - position.y) <= 14 / zoom;
  }
  hitElement(elements, point, zoom) {
    const tolerance = 8 / zoom;
    for (let index = elements.length - 1; index >= 0; index--) {
      const element = elements[index];
      if (hitTestElement(element, point, tolerance)) return element;
    }
    return null;
  }
};

// src/tools/registry.ts
function planToolTransition(previous, next, inputActive, inputPersistent) {
  var _a, _b;
  const previousRole = (_a = TOOL_DEFINITIONS.find((definition) => definition.id === previous)) == null ? void 0 : _a.role;
  const nextRole = (_b = TOOL_DEFINITIONS.find((definition) => definition.id === next)) == null ? void 0 : _b.role;
  if (!previousRole || !nextRole) throw new Error(`Unknown tool transition: ${previous} \u2192 ${next}`);
  return {
    finishActiveInput: previous !== next && inputActive,
    cancelActiveSelection: previousRole === "selection",
    persistFinishedInput: previousRole !== "selection" && inputPersistent,
    clearSelection: nextRole !== "selection",
    clearEraserPreview: nextRole !== "eraser"
  };
}
var ToolControllerRegistry = class {
  constructor() {
    this.controllers = /* @__PURE__ */ new Map();
    this.activeTool = null;
  }
  register(tool, controller) {
    this.controllers.set(tool, controller);
  }
  activate(tool) {
    var _a, _b;
    if (this.activeTool === tool) return;
    if (this.activeTool) (_a = this.controllers.get(this.activeTool)) == null ? void 0 : _a.onDeactivate();
    this.activeTool = tool;
    (_b = this.controllers.get(tool)) == null ? void 0 : _b.onActivate();
  }
  deactivate() {
    var _a;
    if (this.activeTool) (_a = this.controllers.get(this.activeTool)) == null ? void 0 : _a.onDeactivate();
    this.activeTool = null;
  }
  /** Reset the active controller when a board session is replaced or closed. */
  reset() {
    this.deactivate();
  }
  renderOverlays(context) {
    for (const controller of this.controllers.values()) controller.renderOverlay(context);
  }
};
var TOOL_DEFINITIONS = [
  { id: "select", icon: "mouse-pointer-2", label: "\u9009\u62E9", role: "selection", configurable: false, persistentOutput: false },
  { id: "hand", icon: "move", label: "\u79FB\u52A8\u753B\u5E03", role: "navigation", configurable: false, persistentOutput: false },
  { id: "ballpoint", icon: "pen-line", label: "\u5706\u73E0\u7B14", role: "drawing", configurable: true, persistentOutput: true },
  { id: "pen", icon: "pen-tool", label: "\u94A2\u7B14", role: "drawing", configurable: true, persistentOutput: true },
  { id: "highlighter", icon: "highlighter", label: "\u8367\u5149\u7B14", role: "drawing", configurable: true, persistentOutput: true },
  { id: "laser", icon: "sparkles", label: "\u6FC0\u5149\u7B14", role: "transient", configurable: true, persistentOutput: false },
  { id: "eraser", icon: "eraser", label: "\u5C40\u90E8\u6A61\u76AE\u64E6", role: "eraser", configurable: false, persistentOutput: true }
];

// src/tools/laser-state.ts
function createLaserStroke(point, config) {
  return { id: makeId("laser"), points: [point], config: structuredClone(config), completedAt: null };
}
function appendLaserPoint(stroke, point, minimumDistance = 0.18) {
  const previous = stroke.points[stroke.points.length - 1];
  if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) <= minimumDistance) return false;
  stroke.points.push(point);
  return true;
}
function laserAlpha(stroke, now) {
  if (stroke.completedAt === null) return 1;
  const fadeStart = stroke.completedAt + stroke.config.holdMs;
  if (now <= fadeStart) return 1;
  return Math.max(0, 1 - (now - fadeStart) / Math.max(1, stroke.config.fadeMs));
}
function isLaserExpired(stroke, now) {
  return stroke.completedAt !== null && laserAlpha(stroke, now) <= 0;
}

// src/tools/laser-controller.ts
var LaserController = class {
  constructor(getConfig, now = () => performance.now(), onDeactivateEffect = () => {
  }) {
    this.getConfig = getConfig;
    this.now = now;
    this.onDeactivateEffect = onDeactivateEffect;
    this.strokes = [];
    this.current = null;
  }
  get hasStrokes() {
    return this.strokes.length > 0;
  }
  get isDrawing() {
    return this.current !== null;
  }
  get visibleStrokes() {
    return this.strokes;
  }
  onActivate() {
  }
  onDeactivate() {
    this.onDeactivateEffect();
    this.clear();
  }
  onInputStart(input) {
    const stroke = createLaserStroke(input.point, this.getConfig());
    this.current = stroke;
    this.strokes.push(stroke);
  }
  onInputMove(input) {
    if (this.current) appendLaserPoint(this.current, input.point);
  }
  onInputEnd(input) {
    if (!this.current) return;
    appendLaserPoint(this.current, input.point);
    this.complete();
  }
  complete() {
    if (!this.current) return;
    this.current.completedAt = this.now();
    this.current = null;
  }
  pruneExpired(at = this.now()) {
    this.strokes = this.strokes.filter((stroke) => !isLaserExpired(stroke, at));
  }
  clear() {
    this.current = null;
    this.strokes = [];
  }
  renderOverlay(context) {
    const at = this.now();
    for (const stroke of this.strokes) this.drawStroke(context, stroke, at);
  }
  drawStroke(context, stroke, at) {
    var _a, _b, _c;
    if (!stroke.points.length) return;
    const alpha = laserAlpha(stroke, at);
    const path = this.centerlinePath(smoothCenterline(stroke.points));
    context.save();
    context.globalCompositeOperation = "source-over";
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = stroke.config.color;
    context.shadowColor = stroke.config.color;
    context.shadowBlur = stroke.config.glow;
    if (stroke.points.length === 1) {
      context.globalAlpha = alpha * ((_a = stroke.config.opacity) != null ? _a : 1);
      context.fillStyle = stroke.config.color;
      context.beginPath();
      context.arc(stroke.points[0].x, stroke.points[0].y, stroke.config.size / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.globalAlpha = alpha * ((_b = stroke.config.opacity) != null ? _b : 1) * 0.24;
      context.lineWidth = stroke.config.size * 2.4;
      context.stroke(path);
      context.globalAlpha = alpha * ((_c = stroke.config.opacity) != null ? _c : 1);
      context.lineWidth = stroke.config.size;
      context.stroke(path);
    }
    context.restore();
  }
  centerlinePath(points) {
    const path = new Path2D();
    if (!points.length) return path;
    path.moveTo(points[0].x, points[0].y);
    if (points.length === 2) {
      path.lineTo(points[1].x, points[1].y);
      return path;
    }
    for (let index = 0; index < points.length - 1; index++) {
      const before = points[Math.max(0, index - 1)];
      const current = points[index];
      const next = points[index + 1];
      const after = points[Math.min(points.length - 1, index + 2)];
      path.bezierCurveTo(
        current.x + (next.x - before.x) / 6,
        current.y + (next.y - before.y) / 6,
        next.x - (after.x - current.x) / 6,
        next.y - (after.y - current.y) / 6,
        next.x,
        next.y
      );
    }
    return path;
  }
};

// src/tools/stroke-eraser.ts
function sampleEraserPath(previous, current, spacing) {
  if (!previous) return [current];
  const distance = Math.hypot(current.x - previous.x, current.y - previous.y);
  const steps = Math.min(512, Math.max(1, Math.ceil(distance / Math.max(0.1, spacing))));
  const points = [];
  for (let step = 1; step <= steps; step++) {
    const amount = step / steps;
    points.push({
      x: previous.x + (current.x - previous.x) * amount,
      y: previous.y + (current.y - previous.y) * amount
    });
  }
  return points;
}
function interpolate(start, end, amount) {
  return {
    x: start.x + (end.x - start.x) * amount,
    y: start.y + (end.y - start.y) * amount,
    pressure: start.pressure + (end.pressure - start.pressure) * amount,
    time: start.time + (end.time - start.time) * amount
  };
}
function distanceSquared(point, center) {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return dx * dx + dy * dy;
}
function segmentCircleIntersections(start, end, center, radius) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const fx = start.x - center.x;
  const fy = start.y - center.y;
  const a = dx * dx + dy * dy;
  if (a <= Number.EPSILON) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant <= 0) return [];
  const root = Math.sqrt(discriminant);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)].filter((amount) => amount > 0 && amount < 1).sort((left, right) => left - right);
}
function pushDistinct(points, point) {
  const previous = points[points.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > 1e-6) points.push(point);
}
function eraseStrokeAt(stroke, center, eraserRadius, makeFragmentId) {
  var _a, _b;
  const strokeRadius = ((_b = (_a = stroke.brush) == null ? void 0 : _a.size) != null ? _b : stroke.size) / 2;
  const radius = Math.max(0, eraserRadius) + strokeRadius;
  const radiusSquared = radius * radius;
  if (stroke.points.length === 1) {
    if (distanceSquared(stroke.points[0], center) > radiusSquared) return { changed: false, fragments: [stroke] };
    return { changed: true, fragments: [] };
  }
  const pointFragments = [];
  let current = null;
  let removed = false;
  const finishCurrent = () => {
    if (current == null ? void 0 : current.length) pointFragments.push(current);
    current = null;
  };
  for (let index = 0; index < stroke.points.length - 1; index++) {
    const start = stroke.points[index];
    const end = stroke.points[index + 1];
    const amounts = [0, ...segmentCircleIntersections(start, end, center, radius), 1];
    for (let interval = 0; interval < amounts.length - 1; interval++) {
      const from = amounts[interval];
      const to = amounts[interval + 1];
      if (to - from <= Number.EPSILON) continue;
      const midpoint = interpolate(start, end, (from + to) / 2);
      const outside = distanceSquared(midpoint, center) > radiusSquared;
      if (outside) {
        if (!current) current = [];
        pushDistinct(current, interpolate(start, end, from));
        pushDistinct(current, interpolate(start, end, to));
      } else {
        removed = true;
        finishCurrent();
      }
    }
  }
  finishCurrent();
  if (!removed) return { changed: false, fragments: [stroke] };
  const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const baseBrush = stroke.brush ? {
    kind: stroke.brush.kind,
    color: stroke.brush.color,
    size: stroke.brush.size,
    opacity: stroke.brush.opacity,
    pressure: stroke.brush.pressure
  } : void 0;
  return {
    changed: true,
    fragments: pointFragments.map((points, index) => ({
      id: index === 0 ? stroke.id : makeFragmentId(),
      type: "stroke",
      createdAt: stroke.createdAt,
      updatedAt,
      locked: stroke.locked,
      tool: stroke.tool,
      color: stroke.color,
      size: stroke.size,
      opacity: stroke.opacity,
      brush: baseBrush ? { ...baseBrush } : void 0,
      points
    }))
  };
}
function eraseWholeStrokeAt(stroke, center, eraserRadius) {
  return hitTestElement(stroke, center, Math.max(0, eraserRadius)) ? { changed: true, fragments: [] } : { changed: false, fragments: [stroke] };
}

// src/tools/hold-to-shape.ts
function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
function pointToSegmentDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}
function medianPressure(points) {
  var _a;
  const sorted = points.map((p) => p.pressure).sort((a, b) => a - b);
  return (_a = sorted[sorted.length >> 1]) != null ? _a : 0.5;
}
function sampleSegment(start, end, pressure, baseTime, stepTime, minSteps = 2) {
  const len = dist(start, end);
  const steps = Math.max(minSteps, Math.min(48, Math.ceil(len / 8)));
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
      pressure,
      time: baseTime + i * stepTime
    });
  }
  return out;
}
function rdpSimplify(points, epsilon) {
  if (points.length <= 2) return [...points];
  let maxDist = 0;
  let splitIndex = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIndex = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, splitIndex + 1), epsilon);
    const right = rdpSimplify(points.slice(splitIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}
function tryLine(points, pressure) {
  const start = points[0];
  const end = points[points.length - 1];
  const chord = dist(start, end);
  if (chord < 24) return null;
  const totalLen = pathLength(points);
  if (totalLen > chord * 1.25) return null;
  const maxAllowed = Math.max(6, chord * 0.06);
  for (let i = 1; i < points.length - 1; i++) {
    if (pointToSegmentDist(points[i], start, end) > maxAllowed) return null;
  }
  return {
    kind: "line",
    points: sampleSegment(start, end, pressure, points[0].time, 12, 3)
  };
}
function tryArrow(points, pressure) {
  const totalLen = pathLength(points);
  if (totalLen < 36) return null;
  const simplified = rdpSimplify(points, Math.max(6, totalLen * 0.035));
  if (simplified.length === 4 || simplified.length === 5) {
    const shaftStart = simplified[0];
    const tip = simplified[1];
    const wing1 = simplified[2];
    const shaftLen = dist(shaftStart, tip);
    if (shaftLen < 24) return null;
    const dx = (tip.x - shaftStart.x) / shaftLen;
    const dy = (tip.y - shaftStart.y) / shaftLen;
    const backLen = dist(tip, wing1);
    if (backLen < 8 || backLen > shaftLen * 0.55) return null;
    const dot = ((wing1.x - tip.x) * dx + (wing1.y - tip.y) * dy) / backLen;
    if (dot > -0.25 || dot < -0.96) return null;
    const headLen = Math.min(28, Math.max(12, shaftLen * 0.16));
    const spread = Math.PI / 6;
    const baseAngle = Math.atan2(-dy, -dx);
    const pLeft = { x: tip.x + Math.cos(baseAngle + spread) * headLen, y: tip.y + Math.sin(baseAngle + spread) * headLen };
    const pRight = { x: tip.x + Math.cos(baseAngle - spread) * headLen, y: tip.y + Math.sin(baseAngle - spread) * headLen };
    const t0 = points[0].time;
    const shaft = sampleSegment(shaftStart, tip, pressure, t0, 10, 3);
    const leftWing = sampleSegment(tip, pLeft, pressure, t0 + 100, 10, 2);
    const backTip = sampleSegment(pLeft, tip, pressure, t0 + 140, 10, 2);
    const rightWing = sampleSegment(tip, pRight, pressure, t0 + 180, 10, 2);
    return {
      kind: "arrow",
      points: [...shaft, ...leftWing.slice(1), ...backTip.slice(1), ...rightWing.slice(1)]
    };
  }
  return null;
}
function tryRectangle(points, bounds, pressure) {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w < 20 || h < 20) return null;
  const diag = Math.hypot(w, h);
  const perimeter = pathLength(points);
  if (dist(points[0], points[points.length - 1]) > Math.max(24, diag * 0.35)) return null;
  const expectedPerim = 2 * (w + h);
  if (perimeter < expectedPerim * 0.72 || perimeter > expectedPerim * 1.38) return null;
  const eps = Math.max(6, diag * 0.06);
  const simplified = rdpSimplify(points, eps);
  const corners = simplified.length >= 4 && simplified.length <= 6 ? simplified : null;
  if (!corners) return null;
  const tolerance = Math.max(10, Math.min(w, h) * 0.16);
  let edgeErrorSum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const d = Math.min(
      Math.abs(p.x - bounds.minX),
      Math.abs(p.x - bounds.maxX),
      Math.abs(p.y - bounds.minY),
      Math.abs(p.y - bounds.maxY)
    );
    if (d > tolerance * 1.6) return null;
    edgeErrorSum += d;
  }
  if (edgeErrorSum / points.length > tolerance * 0.7) return null;
  const rectCorners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.minY }
  ];
  const out = [];
  let t = points[0].time;
  for (let i = 0; i < 4; i++) {
    const seg = sampleSegment(rectCorners[i], rectCorners[i + 1], pressure, t, 8, 3);
    if (i > 0) out.push(...seg.slice(1));
    else out.push(...seg);
    t += 40;
  }
  return { kind: "rectangle", points: out };
}
function tryEllipse(points, bounds, pressure) {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w < 18 || h < 18) return null;
  const diag = Math.hypot(w, h);
  if (dist(points[0], points[points.length - 1]) > Math.max(24, diag * 0.35)) return null;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const aspect = w / h;
  const isCircle = aspect >= 0.8 && aspect <= 1.25;
  const rx = isCircle ? (w + h) / 4 : w / 2;
  const ry = isCircle ? (w + h) / 4 : h / 2;
  let errorSum = 0;
  let maxError = 0;
  for (let i = 0; i < points.length; i++) {
    const nx = (points[i].x - cx) / rx;
    const ny = (points[i].y - cy) / ry;
    const err = Math.abs(Math.hypot(nx, ny) - 1);
    errorSum += err;
    if (err > maxError) maxError = err;
  }
  const meanError = errorSum / points.length;
  if (meanError > 0.14 || maxError > 0.38) return null;
  const approxPerimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const drawn = pathLength(points);
  if (drawn < approxPerimeter * 0.7 || drawn > approxPerimeter * 1.45) return null;
  const steps = Math.max(28, Math.min(72, Math.round(approxPerimeter / 8)));
  const out = [];
  const startAngle = Math.atan2((points[0].y - cy) / ry, (points[0].x - cx) / rx);
  for (let i = 0; i <= steps; i++) {
    const angle = startAngle + Math.PI * 2 * i / steps;
    out.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
      pressure,
      time: points[0].time + i * 8
    });
  }
  return { kind: "ellipse", points: out };
}
function recognizeHoldShape(points) {
  var _a, _b, _c;
  if (points.length < 6) return null;
  const totalLen = pathLength(points);
  if (totalLen < 24) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const bounds = { minX, minY, maxX, maxY };
  const pressure = medianPressure(points);
  return (_c = (_b = (_a = tryLine(points, pressure)) != null ? _a : tryArrow(points, pressure)) != null ? _b : tryRectangle(points, bounds, pressure)) != null ? _c : tryEllipse(points, bounds, pressure);
}

// src/tools/board-edit-helpers.ts
function eraseStrokeSamplesBatch(elements, samples, radius, wholeMode, spatialIndex, strokePathCache, makeFragmentId) {
  if (!samples.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  const candidates = spatialIndex.query(elements, {
    minX: minX - radius,
    minY: minY - radius,
    maxX: maxX + radius,
    maxY: maxY + radius
  });
  const candidateIds = new Set(candidates.filter((element) => element.type === "stroke" && !element.locked).map((element) => element.id));
  if (!candidateIds.size) return null;
  let changed = false;
  const nextElements = [];
  for (const element of elements) {
    if (element.type !== "stroke" || !candidateIds.has(element.id)) {
      nextElements.push(element);
      continue;
    }
    let currentFragments = [element];
    let elementChanged = false;
    for (const sample of samples) {
      if (!currentFragments.length) break;
      const updatedFragments = [];
      for (const fragment of currentFragments) {
        const result = wholeMode ? eraseWholeStrokeAt(fragment, sample, radius) : eraseStrokeAt(fragment, sample, radius, makeFragmentId);
        if (result.changed) elementChanged = true;
        for (const out of result.fragments) updatedFragments.push(out);
      }
      currentFragments = updatedFragments;
    }
    if (!elementChanged) {
      nextElements.push(element);
      continue;
    }
    changed = true;
    spatialIndex.replace(element.id, currentFragments);
    strokePathCache.delete(element.id);
    for (const fragment of currentFragments) nextElements.push(fragment);
  }
  return changed ? nextElements : null;
}
function applyIncrementalIndexAndCacheDiff(previous, updated, spatialIndex, strokePathCache) {
  const prevMap = /* @__PURE__ */ new Map();
  for (let i = 0; i < previous.length; i++) prevMap.set(previous[i].id, { index: i, element: previous[i] });
  const nextIds = /* @__PURE__ */ new Set();
  const toUpsert = [];
  const toRemove = [];
  let orderChanged = false;
  let lastPrevIndex = -1;
  for (let i = 0; i < updated.length; i++) {
    const element = updated[i];
    nextIds.add(element.id);
    const prev = prevMap.get(element.id);
    if (!prev) {
      toUpsert.push(element);
      strokePathCache.delete(element.id);
    } else {
      if (prev.index < lastPrevIndex) orderChanged = true;
      else lastPrevIndex = prev.index;
      if (prev.element !== element) {
        toUpsert.push(element);
        strokePathCache.delete(element.id);
      }
    }
  }
  for (const prev of previous) {
    if (!nextIds.has(prev.id)) {
      toRemove.push(prev.id);
      strokePathCache.delete(prev.id);
    }
  }
  const totalChanges = toUpsert.length + toRemove.length;
  if (orderChanged || totalChanges > Math.max(64, updated.length * 0.25)) {
    spatialIndex.rebuild(updated);
  } else {
    for (const id of toRemove) spatialIndex.remove(id);
    for (const element of toUpsert) spatialIndex.upsert(element);
  }
}
var HoldToShapeScheduler = class {
  constructor() {
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
  }
  clear() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
  }
  setAnchor(strokeId, point) {
    this.strokeId = strokeId;
    this.anchor = { x: point.x, y: point.y };
  }
  schedule(stroke, zoom, isEnabled, isStillActive, onSnapped) {
    if (!isEnabled() || stroke.points.length < 6) return;
    const latest = stroke.points[stroke.points.length - 1];
    if (this.strokeId !== stroke.id) {
      this.strokeId = stroke.id;
      this.anchor = { x: latest.x, y: latest.y };
    }
    if (this.anchor && Math.hypot(latest.x - this.anchor.x, latest.y - this.anchor.y) <= 6 / Math.max(0.1, zoom) && this.timer) {
      return;
    }
    this.anchor = { x: latest.x, y: latest.y };
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      if (!isEnabled() || !isStillActive(stroke)) return;
      const recognized = recognizeHoldShape(stroke.points);
      if (!recognized) return;
      stroke.points = recognized.points;
      stroke.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      onSnapped(stroke);
    }, 520);
  }
};

// src/assets/image-assets.ts
var DEFAULT_IMAGE_CACHE_LIMITS = {
  maxImages: 24,
  maxDecodedBytes: 96 * 1024 * 1024
};
var RETRY_DELAYS_MS = [250, 1e3, 3e3, 1e4, 3e4, 6e4];
function referencesImagePath(elements, path) {
  return elements.some((element) => element.type === "image" && element.path === path);
}
function unreferencedImagePaths(elements, candidates) {
  const referenced = new Set(elements.filter((element) => element.type === "image" && element.path).map((element) => element.path));
  return candidates.filter((path) => looksLikeImage(path) && !referenced.has(path));
}
function extensionForImageMime(mime) {
  var _a;
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif"
  };
  return (_a = extensions[mime.toLowerCase()]) != null ? _a : "png";
}
function looksLikeImage(name) {
  return /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(name);
}
function imageFilesFromTransfer(transfer) {
  var _a, _b;
  if (!transfer) return [];
  const candidates = [
    ...Array.from((_a = transfer.files) != null ? _a : []),
    ...Array.from((_b = transfer.items) != null ? _b : []).map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file) => file !== null)
  ];
  const unique = /* @__PURE__ */ new Map();
  for (const file of candidates) {
    if (file.type.startsWith("image/") || looksLikeImage(file.name)) unique.set(`${file.name}:${file.size}:${file.type}`, file);
  }
  return [...unique.values()];
}
function acceptsFileTransfer(transfer) {
  var _a, _b, _c, _d;
  if (!transfer) return false;
  if (Array.from((_a = transfer.types) != null ? _a : []).includes("Files")) return true;
  if (((_c = (_b = transfer.files) == null ? void 0 : _b.length) != null ? _c : 0) > 0) return true;
  return Array.from((_d = transfer.items) != null ? _d : []).some((item) => item.kind === "file");
}
function readImageDimensions(file, fallback = { width: 800, height: 600 }) {
  return new Promise((resolve) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    const finish = (dimensions) => {
      URL.revokeObjectURL(url);
      resolve(dimensions);
    };
    image.onload = () => finish({ width: image.naturalWidth || fallback.width, height: image.naturalHeight || fallback.height });
    image.onerror = () => finish(fallback);
    image.src = url;
  });
}
function readImageUrlDimensions(url, fallback = { width: 800, height: 600 }) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || fallback.width, height: image.naturalHeight || fallback.height });
    image.onerror = () => resolve(fallback);
    image.src = url;
  });
}
var ImageAssetCache = class {
  constructor(adapter, createImage = () => new Image(), scheduler = {
    schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
    cancel: (timer) => window.clearTimeout(timer)
  }, limits = DEFAULT_IMAGE_CACHE_LIMITS) {
    this.adapter = adapter;
    this.createImage = createImage;
    this.scheduler = scheduler;
    this.limits = limits;
    this.images = /* @__PURE__ */ new Map();
    this.mipmaps = /* @__PURE__ */ new Map();
    this.estimatedBytes = /* @__PURE__ */ new Map();
    this.retryAttempts = /* @__PURE__ */ new Map();
    this.retryTimers = /* @__PURE__ */ new Map();
    this.visible = /* @__PURE__ */ new Set();
    this.visibilityManaged = false;
    this.decodedBytes = 0;
  }
  get stats() {
    return {
      entries: this.images.size,
      estimatedBytes: this.decodedBytes,
      visibleEntries: [...this.visible].filter((path) => this.images.has(path)).length,
      pendingRetries: this.retryTimers.size
    };
  }
  isVisible(path) {
    return !this.visibilityManaged || this.visible.has(path);
  }
  retainVisible(paths) {
    this.visibilityManaged = true;
    this.visible = new Set(paths);
    for (const path of this.retryTimers.keys()) {
      if (!this.visible.has(path)) this.clearRetry(path);
    }
    for (const path of this.visible) this.load(path);
    this.enforceBudget();
  }
  get(path) {
    const image = this.images.get(path);
    if (image) {
      this.images.delete(path);
      this.images.set(path, image);
    }
    return image;
  }
  /**
   * Returns a downscaled cached canvas when the source image is much larger
   * than its on-screen draw size, cutting GPU upload and memory bandwidth on mobile.
   * Never alters the Vault source file; zooming in automatically returns the full image.
   */
  getRenderSource(path, screenWidthPx, screenHeightPx) {
    const image = this.get(path);
    if (!(image == null ? void 0 : image.complete) || !image.naturalWidth || !image.naturalHeight) return image;
    const needed = Math.max(screenWidthPx, screenHeightPx);
    const naturalMax = Math.max(image.naturalWidth, image.naturalHeight);
    if (needed <= 0 || naturalMax <= needed * 2.2) return image;
    const tier = needed <= 512 ? 512 : needed <= 1024 ? 1024 : 0;
    if (!tier || naturalMax <= tier * 1.35) return image;
    const cached = this.mipmaps.get(path);
    if (cached && cached.tier === tier) return cached.canvas;
    const doc = image.ownerDocument;
    if (!doc) return image;
    const scale = tier / naturalMax;
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return image;
    ctx.drawImage(image, 0, 0, width, height);
    this.mipmaps.set(path, { tier, canvas });
    return canvas;
  }
  load(path) {
    if (this.images.has(path) || this.retryTimers.has(path)) return;
    const resourceUrl = this.adapter.resourceUrl(path);
    if (!resourceUrl) {
      this.scheduleRetry(path);
      return;
    }
    const image = this.createImage();
    image.onload = () => {
      var _a;
      if (this.images.get(path) !== image) return;
      const size = image.naturalWidth * image.naturalHeight * 4;
      const bytes = Number.isFinite(size) ? Math.max(0, size) : 0;
      this.decodedBytes += bytes - ((_a = this.estimatedBytes.get(path)) != null ? _a : 0);
      this.estimatedBytes.set(path, bytes);
      this.clearRetry(path);
      this.enforceBudget();
      this.adapter.onReady();
    };
    image.onerror = () => {
      var _a;
      if (this.images.get(path) !== image) return;
      image.onload = null;
      image.onerror = null;
      this.images.delete(path);
      this.decodedBytes -= (_a = this.estimatedBytes.get(path)) != null ? _a : 0;
      this.estimatedBytes.delete(path);
      this.scheduleRetry(path);
    };
    this.images.set(path, image);
    image.src = resourceUrl;
    this.enforceBudget();
  }
  delete(path) {
    var _a;
    const image = this.images.get(path);
    if (image) {
      image.onload = null;
      image.onerror = null;
      image.src = "";
    }
    const mipmap = this.mipmaps.get(path);
    if (mipmap) {
      mipmap.canvas.width = 1;
      mipmap.canvas.height = 1;
      this.mipmaps.delete(path);
    }
    this.images.delete(path);
    this.decodedBytes -= (_a = this.estimatedBytes.get(path)) != null ? _a : 0;
    this.estimatedBytes.delete(path);
    this.clearRetry(path);
  }
  release() {
    for (const path of [...this.images.keys()]) this.delete(path);
    for (const timer of this.retryTimers.values()) this.scheduler.cancel(timer);
    this.retryTimers.clear();
    this.retryAttempts.clear();
    this.visible.clear();
    this.visibilityManaged = false;
    this.decodedBytes = 0;
  }
  clearRetry(path) {
    const timer = this.retryTimers.get(path);
    if (timer !== void 0) this.scheduler.cancel(timer);
    this.retryTimers.delete(path);
    this.retryAttempts.delete(path);
  }
  scheduleRetry(path) {
    var _a;
    if (this.visibilityManaged && !this.visible.has(path)) return;
    if (this.retryTimers.has(path)) return;
    const attempt = (_a = this.retryAttempts.get(path)) != null ? _a : 0;
    if (attempt >= RETRY_DELAYS_MS.length) return;
    this.retryAttempts.set(path, attempt + 1);
    const timer = this.scheduler.schedule(() => {
      this.retryTimers.delete(path);
      if (this.isVisible(path)) this.load(path);
    }, RETRY_DELAYS_MS[attempt]);
    this.retryTimers.set(path, timer);
  }
  enforceBudget() {
    while (this.images.size > this.limits.maxImages || this.decodedBytes > this.limits.maxDecodedBytes) {
      const offscreen = [...this.images.keys()].find((path) => !this.visible.has(path));
      if (!offscreen) break;
      this.delete(offscreen);
    }
  }
};

// src/assets/board-asset-coordinator.ts
var BoardAssetCoordinator = class {
  constructor(options) {
    this.cache = new ImageAssetCache(
      { resourceUrl: options.resourceUrl, onReady: options.onImageReady },
      options.createImage,
      options.scheduler,
      options.cacheLimits
    );
  }
  get(path) {
    return this.cache.get(path);
  }
  getRenderSource(path, screenWidthPx, screenHeightPx) {
    return this.cache.getRenderSource(path, screenWidthPx, screenHeightPx);
  }
  load(path) {
    this.cache.load(path);
  }
  updateVisible(elements) {
    this.cache.retainVisible(elements.filter((element) => element.type === "image" && element.path).map((element) => element.path));
  }
  refresh(path) {
    this.cache.delete(path);
    if (this.cache.isVisible(path)) this.cache.load(path);
  }
  /** Returns whether an arriving Vault file is relevant to the open board. */
  onVaultFile(path, elements) {
    if (!referencesImagePath(elements, path)) return false;
    if (this.cache.isVisible(path)) this.refresh(path);
    else this.cache.delete(path);
    return true;
  }
  get cacheStats() {
    return this.cache.stats;
  }
  inspect(elements, candidates, exists) {
    const referencedPaths = elements.filter((element) => element.type === "image" && typeof element.path === "string").map((element) => element.path);
    return {
      referencedPaths,
      missing: referencedPaths.filter((path) => !exists(path)).length,
      unlinkedPaths: unreferencedImagePaths(elements, candidates)
    };
  }
  release() {
    this.cache.release();
  }
};

// src/assets/board-io-controller.ts
var import_obsidian8 = require("obsidian");

// src/model/board-repair.ts
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function finite2(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function repairPoint(value) {
  if (!isRecord3(value)) return null;
  const x = typeof value.x === "number" && Number.isFinite(value.x) ? value.x : Number.NaN;
  const y = typeof value.y === "number" && Number.isFinite(value.y) ? value.y : Number.NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x,
    y,
    pressure: Math.min(1, Math.max(0, finite2(value.pressure, 0.25))),
    time: finite2(value.time, 0)
  };
}
function repairStroke(value, seenIds, warnings, index) {
  if (!Array.isArray(value.points)) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u5143\u7D20\uFF1A\u7F3A\u5C11\u6709\u6548\u91C7\u6837\u70B9\u6570\u7EC4`);
    return null;
  }
  const points = [];
  let droppedPoints = 0;
  for (let i = 0; i < value.points.length; i++) {
    const point = repairPoint(value.points[i]);
    if (point) points.push(point);
    else droppedPoints += 1;
  }
  if (droppedPoints > 0) {
    warnings.push(`\u7B14\u8FF9 #${index + 1} \u5DF2\u5254\u9664 ${droppedPoints} \u4E2A\u635F\u574F\u91C7\u6837\u70B9`);
  }
  if (!points.length) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u5143\u7D20\uFF1A\u65E0\u53EF\u7528\u91C7\u6837\u70B9`);
    return null;
  }
  const rawTool = value.tool;
  const kind = rawTool === "highlighter" ? "highlighter" : rawTool === "ballpoint" ? "ballpoint" : "pen";
  if (rawTool !== "pen" && rawTool !== "highlighter" && rawTool !== "ballpoint") {
    warnings.push(`\u7B14\u8FF9 #${index + 1} \u5DE5\u5177\u7C7B\u578B\u672A\u77E5\uFF0C\u5DF2\u56DE\u9000\u4E3A\u94A2\u7B14`);
  }
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const color2 = typeof value.color === "string" && value.color ? value.color : defaults.color;
  const size = Math.max(0.1, finite2(value.size, defaults.size));
  const opacity = Math.min(1, Math.max(0.01, finite2(value.opacity, kind === "highlighter" ? 0.32 : 1)));
  const rawBrush = isRecord3(value.brush) ? value.brush : {};
  const pressure = rawBrush.pressure === "off" || rawBrush.pressure === "soft" || rawBrush.pressure === "standard" || rawBrush.pressure === "strong" ? rawBrush.pressure : defaults.pressure;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let id = typeof value.id === "string" && value.id ? value.id : makeId("stroke");
  if (seenIds.has(id)) {
    id = makeId("stroke");
    warnings.push(`\u7B14\u8FF9 #${index + 1} ID \u91CD\u590D\uFF0C\u5DF2\u5206\u914D\u65B0 ID`);
  }
  seenIds.add(id);
  return {
    id,
    type: "stroke",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    tool: kind,
    color: color2,
    size,
    opacity,
    brush: {
      kind,
      color: typeof rawBrush.color === "string" && rawBrush.color ? rawBrush.color : color2,
      size: Math.max(0.1, finite2(rawBrush.size, size)),
      opacity: Math.min(1, Math.max(0.01, finite2(rawBrush.opacity, opacity))),
      pressure
    },
    points
  };
}
function repairImage(value, seenIds, warnings, index) {
  if (typeof value.path !== "string" || !value.path || !isVaultRelativePath(value.path)) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u56FE\u7247\u5143\u7D20\uFF1A\u8DEF\u5F84\u975E\u6CD5\u6216\u975E\u4ED3\u5E93\u76F8\u5BF9\u8DEF\u5F84`);
    return null;
  }
  const width = finite2(value.width, Number.NaN);
  const height = finite2(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u56FE\u7247\u5143\u7D20\uFF1A\u5C3A\u5BF8\u65E0\u6548`);
    return null;
  }
  const rawCrop = isRecord3(value.crop) ? value.crop : {};
  const cropX = Math.min(0.9999, Math.max(0, finite2(rawCrop.x, 0)));
  const cropY = Math.min(0.9999, Math.max(0, finite2(rawCrop.y, 0)));
  const cropWidth = Math.min(1 - cropX, Math.max(1e-4, finite2(rawCrop.width, 1)));
  const cropHeight = Math.min(1 - cropY, Math.max(1e-4, finite2(rawCrop.height, 1)));
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let id = typeof value.id === "string" && value.id ? value.id : makeId("image");
  if (seenIds.has(id)) {
    id = makeId("image");
    warnings.push(`\u56FE\u7247 #${index + 1} ID \u91CD\u590D\uFF0C\u5DF2\u5206\u914D\u65B0 ID`);
  }
  seenIds.add(id);
  return {
    id,
    type: "image",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    path: value.path,
    x: finite2(value.x, 0),
    y: finite2(value.y, 0),
    width,
    height,
    rotation: (finite2(value.rotation, 0) % 360 + 360) % 360,
    crop: { x: cropX, y: cropY, width: cropWidth, height: cropHeight }
  };
}
function repairDamagedBoard(raw) {
  let source;
  try {
    source = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!isRecord3(source)) return null;
  const warnings = [];
  if (typeof source.schemaVersion === "number" && source.schemaVersion > SCHEMA_VERSION) {
    warnings.push(`\u6E90\u6587\u4EF6\u6765\u81EA\u66F4\u65B0\u7684\u683C\u5F0F v${source.schemaVersion}\uFF0C\u5DF2\u4EC5\u63D0\u53D6\u53EF\u8BC6\u522B\u7684\u7B14\u8FF9\u4E0E\u56FE\u7247`);
  }
  const rawList = [];
  if (Array.isArray(source.elements)) rawList.push(...source.elements);
  if (Array.isArray(source.images)) rawList.push(...source.images);
  if (Array.isArray(source.strokes)) rawList.push(...source.strokes);
  if (!rawList.length && !Array.isArray(source.elements) && !Array.isArray(source.strokes) && !Array.isArray(source.images)) {
    return null;
  }
  const seenIds = /* @__PURE__ */ new Set();
  const elements = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!isRecord3(item)) {
      warnings.push(`\u8DF3\u8FC7\u7B2C ${i + 1} \u4E2A\u635F\u574F\u5143\u7D20\uFF1A\u975E\u5BF9\u8C61`);
      continue;
    }
    if (item.type === "stroke" || !item.type && Array.isArray(item.points)) {
      const stroke = repairStroke(item, seenIds, warnings, i);
      if (stroke) elements.push(stroke);
    } else if (item.type === "image" || !item.type && typeof item.path === "string") {
      const image = repairImage(item, seenIds, warnings, i);
      if (image) elements.push(image);
    } else {
      warnings.push(`\u8DF3\u8FC7\u7B2C ${i + 1} \u4E2A\u672A\u77E5\u7C7B\u578B\u5143\u7D20`);
    }
  }
  const rawCamera = isRecord3(source.camera) ? source.camera : {};
  const board = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    revision: createBoardRevision(),
    camera: {
      x: finite2(rawCamera.x, 0),
      y: finite2(rawCamera.y, 0),
      zoom: Math.min(8, Math.max(0.1, finite2(rawCamera.zoom, 1)))
    },
    elements
  };
  return { board, warnings };
}

// src/assets/board-health.ts
function boardHealthSnapshot(boardBytes, assets) {
  return {
    boardBytes: Math.max(0, Math.floor(boardBytes)),
    referencedImages: assets.referencedPaths.length,
    missingImages: assets.missing,
    unlinkedPaths: [...assets.unlinkedPaths]
  };
}

// src/assets/image-import-service.ts
var ImageImportService = class {
  constructor(storage, dimensions = readImageDimensions) {
    this.storage = storage;
    this.dimensions = dimensions;
  }
  async import(request) {
    var _a;
    const images = [];
    const failures = [];
    const writtenPaths = [];
    const active = () => {
      var _a2;
      return ((_a2 = request.shouldContinue) == null ? void 0 : _a2.call(request)) !== false;
    };
    if (!active()) return { images, failures, writtenPaths, cancelled: true };
    await this.storage.ensureFolder(request.folderPath);
    for (const file of request.files) {
      if (!active()) break;
      try {
        if (!file.type.startsWith("image/") && !looksLikeImage(file.name)) throw new Error(`Unsupported image type: ${file.type}`);
        const extensionFromName = file.name.includes(".") ? (_a = file.name.split(".").pop()) == null ? void 0 : _a.toLowerCase() : "";
        const extension = (extensionFromName || extensionForImageMime(file.type)).replace(/[^a-z0-9]/g, "") || "png";
        const path = `${request.folderPath}/${request.createId("image")}.${extension}`;
        const dimensions = await this.dimensions(file);
        await this.storage.writeBinary(path, await file.arrayBuffer());
        writtenPaths.push(path);
        const scale = Math.min(1, 720 / Math.max(1, dimensions.width));
        const offset = images.length * 28;
        const now = request.now();
        images.push({
          id: request.createId("image"),
          type: "image",
          createdAt: now,
          updatedAt: now,
          path,
          x: request.placement.x - dimensions.width * scale / 2 + offset,
          y: request.placement.y - dimensions.height * scale / 2 + offset,
          width: dimensions.width * scale,
          height: dimensions.height * scale,
          rotation: 0,
          crop: { x: 0, y: 0, width: 1, height: 1 }
        });
      } catch (error) {
        failures.push({ file, error });
      }
    }
    return { images, failures, writtenPaths, cancelled: !active() };
  }
};

// src/assets/image-import-task.ts
var ImageImportTask = class {
  constructor(sessions, session, file, folderPath, placement) {
    this.sessions = sessions;
    this.session = session;
    this.file = file;
    this.folderPath = folderPath;
    this.cancelled = false;
    this.placement = { ...placement };
  }
  get active() {
    return !this.cancelled && this.sessions.isCurrent(this.session);
  }
  cancel() {
    this.cancelled = true;
  }
};

// src/assets/image-recovery-service.ts
async function prepareImageRecovery(request) {
  const images = [], failedPaths = [];
  const columns = Math.max(1, Math.ceil(Math.sqrt(request.paths.length)));
  const seen = /* @__PURE__ */ new Set();
  for (const [index, path] of request.paths.entries()) {
    if (!request.active()) return { images: [], cancelled: true, failedPaths };
    if (seen.has(path) || request.referenced(path)) continue;
    seen.add(path);
    try {
      const dimensions = await request.dimensions(path);
      if (!request.active()) return { images: [], cancelled: true, failedPaths };
      if (!dimensions || !(dimensions.width > 0) || !(dimensions.height > 0)) {
        failedPaths.push(path);
        continue;
      }
      const scale = Math.min(1, 480 / dimensions.width, 340 / dimensions.height);
      const width = dimensions.width * scale, height = dimensions.height * scale;
      const now = request.now();
      images.push({
        id: request.createId(),
        type: "image",
        createdAt: now,
        updatedAt: now,
        path,
        x: request.center.x + (index % columns - (columns - 1) / 2) * 520 - width / 2,
        y: request.center.y + Math.floor(index / columns) * 380 - height / 2,
        width,
        height,
        rotation: 0,
        crop: { x: 0, y: 0, width: 1, height: 1 }
      });
    } catch (e) {
      failedPaths.push(path);
    }
  }
  return { images, cancelled: !request.active(), failedPaths };
}

// src/export/board-exporter.ts
var MAX_EXPORT_DIMENSION = 8192;
var EXPORT_PADDING = 40;
function planExportDimensions(elements, requestedScale, padding = EXPORT_PADDING, maxDimension = MAX_EXPORT_DIMENSION) {
  const raw = unionBounds(elements);
  if (!raw) return null;
  const bounds = {
    minX: raw.minX - padding,
    minY: raw.minY - padding,
    maxX: raw.maxX + padding,
    maxY: raw.maxY + padding
  };
  const cssWidth = Math.max(1, bounds.maxX - bounds.minX);
  const cssHeight = Math.max(1, bounds.maxY - bounds.minY);
  const maxAllowedScale = Math.min(requestedScale, maxDimension / cssWidth, maxDimension / cssHeight);
  const effectiveScale = Math.max(0.05, maxAllowedScale);
  return {
    bounds,
    cssWidth,
    cssHeight,
    pixelWidth: Math.max(1, Math.min(maxDimension, Math.round(cssWidth * effectiveScale))),
    pixelHeight: Math.max(1, Math.min(maxDimension, Math.round(cssHeight * effectiveScale))),
    effectiveScale
  };
}
function buildSinglePagePdfFromJpeg(jpegBytes, imageWidthPx, imageHeightPx, pageWidthPt, pageHeightPt) {
  const encoder = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const xref = [0];
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    offset += bytes.byteLength;
  };
  const pushText = (text) => pushBytes(encoder.encode(text));
  pushText("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");
  const startObj = (id) => {
    xref[id] = offset;
    pushText(`${id} 0 obj
`);
  };
  const wPt = Number(pageWidthPt.toFixed(2));
  const hPt = Number(pageHeightPt.toFixed(2));
  startObj(1);
  pushText("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  startObj(2);
  pushText("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  startObj(3);
  pushText(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>
endobj
`);
  startObj(4);
  pushText(`<< /Type /XObject /Subtype /Image /Width ${imageWidthPx} /Height ${imageHeightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>
stream
`);
  pushBytes(jpegBytes);
  pushText("\nendstream\nendobj\n");
  const content = `q
${wPt} 0 0 ${hPt} 0 0 cm
/Im0 Do
Q
`;
  const contentBytes = encoder.encode(content);
  startObj(5);
  pushText(`<< /Length ${contentBytes.byteLength} >>
stream
`);
  pushBytes(contentBytes);
  pushText("endstream\nendobj\n");
  const xrefStart = offset;
  pushText(`xref
0 ${xref.length}
0000000000 65535 f 
`);
  for (let i = 1; i < xref.length; i++) {
    pushText(`${String(xref[i]).padStart(10, "0")} 00000 n 
`);
  }
  pushText(`trailer
<< /Size ${xref.length} /Root 1 0 R >>
startxref
${xrefStart}
%%EOF
`);
  const result = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return result;
}

// src/assets/board-io-controller.ts
var BOARD_EXTENSION = "board";
var BoardIoController = class {
  constructor(host) {
    this.host = host;
  }
  currentBoardHealth() {
    var _a, _b;
    const file = this.host.getFile();
    if (!file) return null;
    const folderPath = (0, import_obsidian8.normalizePath)(`${(_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : ""}/${file.basename}.assets`);
    const folder = this.host.app.vault.getAbstractFileByPath(folderPath);
    const candidates = folder instanceof import_obsidian8.TFolder ? folder.children.filter((child) => child instanceof import_obsidian8.TFile && looksLikeImage(child.name)).map((child) => child.path) : [];
    const health = this.host.boardAssets.inspect(
      this.host.getData().elements,
      candidates,
      (path) => this.host.app.vault.getAbstractFileByPath(path) instanceof import_obsidian8.TFile
    );
    return boardHealthSnapshot(file.stat.size, health);
  }
  async importImages(files, placement) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return;
    const file = this.host.getFile();
    if (!file || files.length === 0) return;
    const session = this.host.boardSession.currentForFile(file);
    if (!session) return;
    const parent = (_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "";
    const folder = (0, import_obsidian8.normalizePath)(`${parent}/${file.basename}.assets`);
    const importer = new ImageImportService({
      ensureFolder: async (path) => {
        if (!this.host.app.vault.getAbstractFileByPath(path)) await this.host.app.vault.createFolder(path);
      },
      writeBinary: async (path, contents) => {
        await this.host.app.vault.createBinary(path, contents);
      }
    });
    const center = placement != null ? placement : (() => {
      const size = this.host.getCanvasSize();
      return this.host.screenToWorld({ x: size.width / 2, y: size.height / 2 });
    })();
    const task = new ImageImportTask(this.host.boardSession, session, file, folder, center);
    this.host.imageImportTasks.add(task);
    let result;
    try {
      result = await importer.import({
        files,
        folderPath: task.folderPath,
        placement: task.placement,
        createId: makeId,
        now: () => (/* @__PURE__ */ new Date()).toISOString(),
        shouldContinue: () => task.active && this.host.isEditingAllowed()
      });
    } catch (error) {
      if (!task.active) {
        this.notifyInterruptedImport(task, 0);
        return;
      }
      console.error("Infinite Board: failed to create attachment folder", error);
      new import_obsidian8.Notice("\u65E0\u6CD5\u521B\u5EFA\u753B\u5E03\u9644\u4EF6\u76EE\u5F55\uFF0C\u56FE\u7247\u672A\u5BFC\u5165\u3002", 5e3);
      return;
    } finally {
      this.host.imageImportTasks.delete(task);
    }
    if (!task.active || result.cancelled || !this.host.isEditingAllowed()) {
      this.notifyInterruptedImport(task, result.writtenPaths.length);
      return;
    }
    if (files.length > 1) new import_obsidian8.Notice(`\u6B63\u5728\u5BFC\u5165 ${files.length} \u5F20\u56FE\u7247\u2026`, 2500);
    for (const failure of result.failures) console.error("Infinite Board: image import failed", failure.file.name, failure.error);
    if (result.images.length > 0) {
      this.host.settleInputForCommand();
      const startIndex = this.host.getData().elements.length;
      const command = new InsertElementsCommand(
        result.images.map((element, index) => ({ index: startIndex + index, element })),
        "\u5BFC\u5165\u56FE\u7247"
      );
      if (!this.host.submitEdit(command)) return;
      this.host.setSelected(result.images.map((image) => image.id));
      for (const image of result.images) this.host.boardAssets.refresh(image.path);
      this.host.setToolSelect();
      this.host.scheduleSave();
      this.host.scheduleRender();
      new import_obsidian8.Notice(`\u5DF2\u63D2\u5165 ${result.images.length} \u5F20\u56FE\u7247${result.failures.length ? `\uFF0C${result.failures.length} \u5F20\u5931\u8D25` : ""}\u3002`, 4e3);
    } else {
      new import_obsidian8.Notice("\u56FE\u7247\u5BFC\u5165\u5931\u8D25\uFF0C\u8BF7\u6362\u7528 PNG \u6216 JPEG \u540E\u91CD\u8BD5\u3002", 5e3);
    }
  }
  cancelImports(session) {
    for (const task of this.host.imageImportTasks) {
      if (!session || task.session === session) task.cancel();
    }
  }
  notifyInterruptedImport(task, writtenCount) {
    var _a, _b;
    if (writtenCount === 0) {
      new import_obsidian8.Notice(`\u753B\u677F ${task.file.path} \u7684\u56FE\u7247\u5BFC\u5165\u5DF2\u505C\u6B62\uFF0C\u672A\u5199\u5165\u9644\u4EF6\u3002`, 6e3);
      return;
    }
    const currentFolder = (0, import_obsidian8.normalizePath)(`${(_b = (_a = task.file.parent) == null ? void 0 : _a.path) != null ? _b : ""}/${task.file.basename}.assets`);
    const recovery = currentFolder === task.folderPath ? "\u53EF\u5728\u539F\u753B\u677F\u4F7F\u7528\u201C\u68C0\u67E5\u5E76\u6062\u590D\u5F53\u524D\u753B\u677F\u56FE\u7247\u201D\u3002" : "\u753B\u677F\u53EF\u80FD\u5DF2\u91CD\u547D\u540D\uFF0C\u8BF7\u4FDD\u7559\u65E7\u9644\u4EF6\u76EE\u5F55\u5E76\u6309\u8DEF\u5F84\u67E5\u627E\u3002";
    new import_obsidian8.Notice(`\u753B\u677F ${task.file.path} \u7684\u5BFC\u5165\u5DF2\u505C\u6B62\uFF1B${writtenCount} \u4E2A\u9644\u4EF6\u4FDD\u7559\u5728 ${task.folderPath}\u3002${recovery}`, 1e4);
  }
  async inspectAndRecoverImages() {
    const file = this.host.getFile();
    const session = file ? this.host.boardSession.currentForFile(file) : null;
    if (!session) return;
    const health = this.currentBoardHealth();
    if (!health) return;
    let strokes = 0;
    let images = 0;
    for (const element of this.host.getData().elements) {
      if (element.type === "stroke") strokes += 1;
      else if (element.type === "image") images += 1;
    }
    new ImageRecoveryModal(
      this.host.app,
      health,
      () => void this.recoverImagePaths(health.unlinkedPaths, session),
      async () => {
        await this.trashUnlinkedAttachments(health.unlinkedPaths, session);
      },
      { strokes, images }
    ).open();
  }
  async trashUnlinkedAttachments(paths, session) {
    if (!this.host.boardSession.isCurrent(session)) return;
    let trashed = 0;
    for (const path of paths) {
      const entry = this.host.app.vault.getAbstractFileByPath(path);
      if (entry instanceof import_obsidian8.TFile) {
        await this.host.app.vault.trash(entry, true);
        trashed += 1;
      }
    }
    new import_obsidian8.Notice(`\u5DF2\u5C06 ${trashed} \u4E2A\u672A\u5173\u8054\u9644\u4EF6\u79FB\u5165\u7CFB\u7EDF\u56DE\u6536\u7AD9\uFF08\u53EF\u4ECE\u56DE\u6536\u7AD9\u627E\u56DE\uFF09\u3002`, 5e3);
  }
  async recoverImagePaths(paths, expectedSession) {
    const file = this.host.getFile();
    const session = expectedSession != null ? expectedSession : file ? this.host.boardSession.currentForFile(file) : null;
    if (!paths.length || !session || !this.host.boardSession.isCurrent(session) || this.host.imageRecoverySessions.has(session)) return;
    this.host.imageRecoverySessions.add(session);
    try {
      await this.recoverImagesInSession(paths, session);
    } catch (error) {
      console.error("Infinite Board: image recovery failed", error);
      if (this.host.boardSession.isCurrent(session)) new import_obsidian8.Notice("\u56FE\u7247\u6062\u590D\u5931\u8D25\uFF0C\u539F\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002", 5e3);
    } finally {
      this.host.imageRecoverySessions.delete(session);
    }
  }
  async recoverImagesInSession(paths, session) {
    const active = () => this.host.boardSession.isCurrent(session) && !this.host.isUnloadingSession(session) && this.host.isCanSave() && !this.host.isConflictDetected();
    if (!active()) return;
    const size = this.host.getCanvasSize();
    const center = this.host.screenToWorld({ x: size.width / 2, y: size.height / 2 });
    const prepared = await prepareImageRecovery({
      paths,
      center,
      active,
      referenced: (path) => this.host.getData().elements.some((element) => element.type === "image" && element.path === path),
      dimensions: async (path) => {
        const file = this.host.app.vault.getAbstractFileByPath(path);
        return file instanceof import_obsidian8.TFile ? readImageUrlDimensions(this.host.app.vault.getResourcePath(file)) : null;
      },
      createId: () => makeId("image"),
      now: () => (/* @__PURE__ */ new Date()).toISOString()
    });
    if (prepared.cancelled || !active()) return;
    const recovered = prepared.images;
    if (prepared.failedPaths.length) new import_obsidian8.Notice(`\u6709 ${prepared.failedPaths.length} \u5F20\u56FE\u7247\u672A\u80FD\u6062\u590D\uFF0C\u539F\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002`, 5e3);
    if (!recovered.length) {
      new import_obsidian8.Notice("\u672A\u627E\u5230\u53EF\u6062\u590D\u7684\u56FE\u7247\u9644\u4EF6\u3002", 3500);
      return;
    }
    if (!active()) return;
    this.host.settleInputForCommand();
    const startIndex = this.host.getData().elements.length;
    const command = new InsertElementsCommand(recovered.map((element, index) => ({ index: startIndex + index, element })), "\u6062\u590D\u56FE\u7247");
    if (!this.host.submitEdit(command)) return;
    this.host.setSelected(recovered.map((image) => image.id));
    for (const image of recovered) this.host.boardAssets.load(image.path);
    this.host.setToolSelect();
    this.host.scheduleSave();
    const saved = await this.host.saveNow();
    if (!this.host.boardSession.isCurrent(session)) return;
    this.host.scheduleRender();
    new import_obsidian8.Notice(
      saved === "saved" || saved === "clean" ? `\u5DF2\u6062\u590D ${recovered.length} \u5F20\u56FE\u7247\uFF0C\u5E76\u4FDD\u5B58\u5230\u5F53\u524D\u753B\u677F\u3002` : `\u5DF2\u63D2\u5165 ${recovered.length} \u5F20\u6062\u590D\u56FE\u7247\uFF1B\u5C1A\u672A\u5B8C\u6210\u4FDD\u5B58\uFF0C\u8BF7\u67E5\u770B\u4FDD\u5B58\u72B6\u6001\u3002`,
      5e3
    );
  }
  openExportModal() {
    if (!this.host.getFile()) return;
    const hasSelection = this.host.getSelectedIds().size > 0;
    new ExportBoardModal(
      this.host.app,
      hasSelection,
      paperBackgroundColor(this.host.getSettings().paper),
      (options) => this.exportBoard(options)
    ).open();
  }
  async exportBoard(options) {
    const file = this.host.getFile();
    if (!file) return;
    const sourceElements = options.scope === "selection" ? this.host.getSelectedElements() : this.host.getData().elements;
    const plan = planExportDimensions(sourceElements, options.scale);
    if (!plan) {
      new import_obsidian8.Notice("\u5F53\u524D\u8303\u56F4\u6CA1\u6709\u53EF\u5BFC\u51FA\u7684\u5185\u5BB9\u3002", 3500);
      return;
    }
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = plan.pixelWidth;
    exportCanvas.height = plan.pixelHeight;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) throw new Error("\u65E0\u6CD5\u521B\u5EFA\u5BFC\u51FA\u753B\u5E03");
    const settings = this.host.getSettings();
    const drawBackground = options.includeBackground || options.format === "pdf";
    const tempImages = /* @__PURE__ */ new Map();
    const missingPaths = /* @__PURE__ */ new Set();
    for (const element of sourceElements) {
      if (element.type !== "image") continue;
      const cached = this.host.boardAssets.get(element.path);
      if (!cached || !cached.complete || cached.naturalWidth === 0) missingPaths.add(element.path);
    }
    if (missingPaths.size > 0) {
      await Promise.all([...missingPaths].map(async (path) => {
        const entry = this.host.app.vault.getAbstractFileByPath(path);
        if (!(entry instanceof import_obsidian8.TFile)) return;
        const img = await loadTemporaryImage(this.host.app.vault.getResourcePath(entry), 5e3);
        if (img) tempImages.set(path, img);
      }));
    }
    let bytes;
    const exportFolder = "Infinite Board Exports";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const ext = options.format === "pdf" ? "pdf" : "png";
    const targetPath = (0, import_obsidian8.normalizePath)(`${exportFolder}/${file.basename}-${stamp}.${ext}`);
    try {
      ctx.save();
      ctx.scale(plan.effectiveScale, plan.effectiveScale);
      if (drawBackground) {
        drawPaperBackground(
          ctx,
          plan.cssWidth,
          plan.cssHeight,
          { x: -plan.bounds.minX, y: -plan.bounds.minY, zoom: 1 },
          settings.paper
        );
      }
      ctx.translate(-plan.bounds.minX, -plan.bounds.minY);
      for (const element of sourceElements) {
        visitElement(element, {
          image: (image) => {
            var _a;
            const img = (_a = tempImages.get(image.path)) != null ? _a : this.host.boardAssets.get(image.path);
            drawImageElement(ctx, image, img, img);
          },
          stroke: (stroke) => {
            drawStrokeElement(ctx, stroke, settings, true, this.host.strokePathCache, null);
          }
        });
      }
      ctx.restore();
      const existingFolder = this.host.app.vault.getAbstractFileByPath(exportFolder);
      if (existingFolder && !(existingFolder instanceof import_obsidian8.TFolder)) throw new Error("\u5BFC\u51FA\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
      if (!existingFolder) await this.host.app.vault.createFolder(exportFolder);
      if (options.format === "png") {
        const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("PNG \u7F16\u7801\u5931\u8D25");
        bytes = await blob.arrayBuffer();
      } else {
        const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, "image/jpeg", 0.92));
        if (!blob) throw new Error("PDF \u56FE\u50CF\u7F16\u7801\u5931\u8D25");
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        const pdf = buildSinglePagePdfFromJpeg(jpeg, plan.pixelWidth, plan.pixelHeight, plan.cssWidth, plan.cssHeight);
        bytes = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength);
      }
    } finally {
      for (const img of tempImages.values()) {
        img.onload = null;
        img.onerror = null;
        img.src = "";
      }
      tempImages.clear();
      exportCanvas.width = 1;
      exportCanvas.height = 1;
    }
    await this.host.app.vault.createBinary(targetPath, bytes);
    new import_obsidian8.Notice(`\u5DF2\u5BFC\u51FA\u4E3A\uFF1A${targetPath}\uFF08${plan.pixelWidth}\xD7${plan.pixelHeight}\uFF09`, 6e3);
  }
  async createRepairCopyFromDamaged() {
    var _a, _b;
    const file = this.host.getFile();
    const rawDamaged = this.host.getDamagedRawContent();
    if (!file || !rawDamaged) throw new Error("\u6CA1\u6709\u53EF\u4FEE\u590D\u7684\u539F\u6587\u4EF6\u6570\u636E\u3002");
    const repaired = repairDamagedBoard(rawDamaged);
    if (!repaired) {
      throw new Error("\u6587\u4EF6\u5185\u5BB9\u5DF2\u4E25\u91CD\u635F\u574F\uFF08\u975E\u6709\u6548 JSON\uFF09\uFF0C\u8BF7\u4ECE\u5907\u4EFD\u6216\u56DE\u6536\u7AD9\u6062\u590D\u3002");
    }
    const parent = (_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const path = (0, import_obsidian8.normalizePath)(`${parent}/${file.basename} (\u5B89\u5168\u4FEE\u590D ${stamp} ${makeId("fix")}).${BOARD_EXTENSION}`);
    const raw = serializeBoard(repaired.board);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("\u5B89\u5168\u4FEE\u590D\u526F\u672C\u6821\u9A8C\u5931\u8D25\u3002");
    const warningNote = repaired.warnings.length ? `\uFF08\u5DF2\u4FEE\u590D/\u8DF3\u8FC7 ${repaired.warnings.length} \u9879\u5F02\u5E38\uFF09` : "";
    new import_obsidian8.Notice(`\u539F\u6587\u4EF6\u672A\u4FEE\u6539\u3002\u5DF2\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C${warningNote}\uFF1A${path}`, 9e3);
    await this.host.app.workspace.getLeaf("tab").openFile(created);
  }
  async createCompleteBackup() {
    const file = this.host.getFile();
    if (!file) return;
    const sourcePath = file.path;
    const session = this.host.boardSession.currentForFile(file);
    if (!session) return;
    this.host.cancelSelection();
    this.host.finishActiveInput(false);
    const raw = this.host.isCanSave() || this.host.isConflictDetected() ? serializeBoard(this.host.getData()) : this.host.getLastSavedContent();
    if (!raw) {
      new import_obsidian8.Notice("\u6E90\u6587\u4EF6\u65E0\u6CD5\u89E3\u6790\uFF0C\u8BF7\u5148\u4FDD\u7559\u539F\u6587\u4EF6\u5E76\u4F7F\u7528\u6062\u590D\u9009\u9879\u3002", 6e3);
      return;
    }
    try {
      const root = "Infinite Board Backups";
      const entry = this.host.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof import_obsidian8.TFolder)) throw new Error("\u5907\u4EFD\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
      if (!entry) await this.host.app.vault.createFolder(root);
      const folder = `${root}/${makeId("backup")}`;
      const result = await createBoardBundle(bundleStorage(this.host.app), { folder, sourcePath, raw });
      new import_obsidian8.Notice(
        result.complete ? `\u5B8C\u6574\u5907\u4EFD\u5DF2\u9A8C\u8BC1\uFF1A${folder}` : `\u5907\u4EFD\u4E0D\u5B8C\u6574\uFF0C${result.missingPaths.length} \u4E2A\u56FE\u7247\u9644\u4EF6\u672A\u80FD\u590D\u5236\uFF1A${folder}\u3002\u8BF7\u4FDD\u7559\u539F\u4EF6\u5E76\u91CD\u8BD5\u3002`,
        1e4
      );
    } catch (error) {
      console.error("Infinite Board: complete backup failed", error);
      new import_obsidian8.Notice("\u5B8C\u6574\u5907\u4EFD\u5931\u8D25\uFF0C\u539F\u753B\u677F\u53CA\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002\u8BF7\u68C0\u67E5\u7A7A\u95F4\u4E0E\u540C\u6B65\u72B6\u6001\u3002", 8e3);
    }
  }
};
function loadTemporaryImage(url, timeoutMs) {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (!result) img.src = "";
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

// src/ui/creative-toolbar.ts
var TOOLBAR_PRESET_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30"];
var MORE_COLORS = [
  "#ffffff",
  "#eeeeef",
  "#d7d7da",
  "#b4b4ba",
  "#898991",
  "#62626b",
  "#3d3d45",
  "#202022",
  "#ffdddd",
  "#ffe8d1",
  "#fff2bd",
  "#e0f2ce",
  "#cff1e9",
  "#d5eaff",
  "#e4dcff",
  "#f5dcf6",
  "#ffabab",
  "#ffd096",
  "#ffe47a",
  "#bee596",
  "#9ae0ca",
  "#9dccfc",
  "#c5aff1",
  "#e7aee9",
  "#ff6268",
  "#ffac43",
  "#ffd03b",
  "#79cd54",
  "#45c49c",
  "#2184ff",
  "#9564de",
  "#d969d1",
  "#d93348",
  "#db7c1e",
  "#c6a310",
  "#3d9d48",
  "#148c77",
  "#2264b4",
  "#7043ae",
  "#a83f9c",
  "#822631",
  "#925324",
  "#7a671f",
  "#2c6235",
  "#215b51",
  "#254970",
  "#493267",
  "#6d305f"
];
function isColorTool(tool) {
  return tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser";
}
function inferredColorSource(color2) {
  return TOOLBAR_PRESET_COLORS.some((preset) => preset.toLowerCase() === color2.toLowerCase()) ? "preset" : "more";
}

// src/ui/brush-settings-panel.ts
var import_obsidian9 = require("obsidian");
function isConfigurableTool(tool) {
  return tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser" || tool === "eraser" || tool === "select";
}
var BrushSettingsPanel = class {
  constructor(panel, settings, actions) {
    this.panel = panel;
    this.settings = settings;
    this.actions = actions;
    this.listeners = null;
    this.rangeCleanups = [];
  }
  dispose() {
    var _a;
    (_a = this.listeners) == null ? void 0 : _a.abort();
    this.listeners = null;
    for (const cleanup of this.rangeCleanups.splice(0)) cleanup();
  }
  render(tool, colorOnlyRequested) {
    var _a, _b, _c, _d;
    this.dispose();
    this.panel.empty();
    if (!isConfigurableTool(tool)) {
      this.panel.hidden = true;
      return;
    }
    const signal = (this.listeners = new AbortController()).signal;
    const names = {
      ballpoint: "\u5706\u73E0\u7B14",
      pen: "\u94A2\u7B14",
      highlighter: "\u8367\u5149\u7B14",
      laser: "\u6FC0\u5149\u7B14",
      eraser: "\u6A61\u76AE\u64E6",
      select: "\u9009\u62E9"
    };
    const colorOnly = colorOnlyRequested && isColorTool(tool);
    const activeColorConfig = () => isColorTool(tool) ? tool === "laser" ? this.settings.laser : this.settings.brushes[tool] : null;
    this.panel.toggleClass("is-color-panel", colorOnly);
    this.panel.style.setProperty("--infinite-board-panel-ink", (_b = (_a = activeColorConfig()) == null ? void 0 : _a.color) != null ? _b : "#202022");
    const header = this.panel.createDiv({ cls: "infinite-board-brush-header" });
    header.createDiv({ cls: "infinite-board-brush-title", text: colorOnly ? "\u989C\u8272" : names[tool] });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u8BBE\u7F6E", title: "\u5173\u95ED\u8BBE\u7F6E" }
    });
    (0, import_obsidian9.setIcon)(close, "x");
    close.addEventListener("click", this.actions.close, { signal });
    const addRange = (label, minimum, maximum, step, current, format, apply) => {
      const section = this.panel.createDiv({ cls: "infinite-board-brush-section infinite-board-range-section" });
      const heading = section.createDiv({ cls: "infinite-board-range-heading" });
      heading.createSpan({ text: label });
      const output = heading.createEl("output", { text: format(current) });
      const input = section.createEl("input", {
        cls: "infinite-board-range",
        attr: { type: "range", min: String(minimum), max: String(maximum), step: String(step), value: String(current), "aria-label": label }
      });
      if (colorOnly) input.addClass("is-opacity-range");
      this.rangeCleanups.push(bindRangeDrag(input));
      input.addEventListener("input", () => {
        var _a2;
        const value = Number(input.value);
        apply(value);
        output.textContent = format(value);
        this.actions.updateButtons();
        const stroke = this.panel.querySelector(".infinite-board-brush-preview-stroke");
        const config = activeColorConfig();
        if (stroke && config) {
          stroke.style.strokeWidth = `${Math.min(24, config.size)}px`;
          stroke.style.opacity = String((_a2 = config.opacity) != null ? _a2 : 1);
        }
        this.actions.scheduleRender();
      }, { signal });
      input.addEventListener("change", () => {
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
    };
    const addNamedOptions = (label, values, current, labels, apply) => {
      const section = this.panel.createDiv({ cls: "infinite-board-brush-section" });
      section.createDiv({ cls: "infinite-board-brush-label", text: label });
      const options = section.createDiv({ cls: "infinite-board-options" });
      for (const value of values) {
        const option = options.createEl("button", {
          cls: `infinite-board-option${current === value ? " is-active" : ""}`,
          text: labels[value],
          attr: { type: "button", "aria-pressed": current === value ? "true" : "false" }
        });
        option.addEventListener("click", () => {
          apply(value);
          this.actions.saveSettings();
          this.render(tool, colorOnlyRequested);
          this.actions.scheduleRender();
        }, { signal });
      }
    };
    if (colorOnly) {
      const colorConfig2 = activeColorConfig();
      if (!colorConfig2 || !isColorTool(tool)) {
        this.panel.hidden = true;
        return;
      }
      const source = this.actions.colorSource(tool, colorConfig2.color);
      const grid = this.panel.createDiv({ cls: "infinite-board-color-grid", attr: { role: "group", "aria-label": "\u66F4\u591A\u989C\u8272" } });
      for (const color2 of MORE_COLORS) {
        const active = source === "more" && color2.toLowerCase() === colorConfig2.color.toLowerCase();
        const swatch = grid.createEl("button", {
          cls: `infinite-board-color-cell${active ? " is-active" : ""}`,
          attr: { type: "button", "aria-label": `\u9009\u62E9\u989C\u8272 ${color2}`, "aria-pressed": active ? "true" : "false" }
        });
        swatch.style.setProperty("--infinite-board-cell-color", color2);
        swatch.addEventListener("click", () => {
          colorConfig2.color = color2;
          this.actions.setMoreColor(tool);
          this.actions.saveSettings();
          this.actions.updateButtons();
          this.render(tool, colorOnlyRequested);
          this.actions.scheduleRender();
        }, { signal });
      }
      const opacity = tool === "laser" ? (_c = this.settings.laser.opacity) != null ? _c : 1 : this.settings.brushes[tool].opacity;
      addRange("\u4E0D\u900F\u660E\u5EA6", 10, 100, 1, Math.round(opacity * 100), (value) => `${Math.round(value)}%`, (value) => {
        if (tool === "laser") this.settings.laser.opacity = value / 100;
        else this.settings.brushes[tool].opacity = value / 100;
      });
      const valueRow = this.panel.createDiv({ cls: "infinite-board-color-value" });
      const dot = valueRow.createSpan({ cls: "infinite-board-color-value-dot", attr: { "aria-hidden": "true" } });
      dot.style.backgroundColor = colorConfig2.color;
      valueRow.createEl("output", { text: colorConfig2.color.toUpperCase() });
      return;
    }
    if (tool === "eraser") {
      const eraser = this.settings.eraser;
      addNamedOptions("\u64E6\u9664\u65B9\u5F0F", ["partial", "stroke"], eraser.mode, { partial: "\u5C40\u90E8\u64E6\u9664", stroke: "\u6574\u7B14\u64E6\u9664" }, (value) => eraser.mode = value);
      addRange("\u5927\u5C0F", 12, 96, 1, eraser.size, (value) => `${Math.round(value)} px`, (value) => eraser.size = value);
      return;
    }
    if (tool === "select") {
      addNamedOptions("\u9009\u62E9\u65B9\u5F0F", ["lasso", "rectangle"], this.settings.selectionMode, { lasso: "\u81EA\u7531\u5957\u7D22", rectangle: "\u77E9\u5F62\u6846\u9009" }, (value) => this.settings.selectionMode = value);
      return;
    }
    const colorConfig = activeColorConfig();
    if (!colorConfig || !isColorTool(tool)) return;
    const preview = this.panel.createDiv({ cls: "infinite-board-brush-preview", attr: { "aria-label": "\u7B14\u5237\u6548\u679C\u9884\u89C8" } });
    const previewSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    previewSvg.setAttribute("class", "infinite-board-brush-preview-svg");
    previewSvg.setAttribute("viewBox", "0 0 320 64");
    previewSvg.setAttribute("aria-hidden", "true");
    const previewStroke = document.createElementNS("http://www.w3.org/2000/svg", "path");
    previewStroke.setAttribute("class", `infinite-board-brush-preview-stroke is-${tool}`);
    previewStroke.setAttribute("d", "M 18 42 C 76 12, 126 14, 166 34 S 246 54, 302 20");
    previewStroke.style.stroke = colorConfig.color;
    previewStroke.style.color = colorConfig.color;
    const previewOpacity = tool === "laser" ? (_d = this.settings.laser.opacity) != null ? _d : 1 : this.settings.brushes[tool].opacity;
    previewStroke.style.opacity = String(previewOpacity);
    previewStroke.style.strokeWidth = `${Math.min(24, tool === "laser" ? this.settings.laser.size : this.settings.brushes[tool].size)}px`;
    previewSvg.appendChild(previewStroke);
    preview.appendChild(previewSvg);
    if (tool === "laser") {
      const laser2 = this.settings.laser;
      addRange("\u7C97\u7EC6", 1, 16, 0.5, laser2.size, (value) => `${value} px`, (value) => laser2.size = value);
      addRange("\u505C\u7559\u65F6\u95F4", 1, 10, 1, laser2.holdMs / 1e3, (value) => `${value} \u79D2`, (value) => laser2.holdMs = value * 1e3);
      addRange("\u5149\u6655", 0, 24, 1, laser2.glow, (value) => value === 0 ? "\u5173\u95ED" : `${value} px`, (value) => laser2.glow = value);
      return;
    }
    const brush2 = this.settings.brushes[tool];
    const maximumSize = tool === "highlighter" ? 64 : 16;
    addRange("\u7C97\u7EC6", 1, maximumSize, 0.5, brush2.size, (value) => `${value} px`, (value) => brush2.size = value);
    addRange("\u900F\u660E\u5EA6", 10, 100, 1, Math.round(brush2.opacity * 100), (value) => `${Math.round(value)}%`, (value) => brush2.opacity = value / 100);
    if (tool !== "highlighter") {
      const pressureValues = ["off", "soft", "standard", "strong"];
      const index = Math.max(0, pressureValues.indexOf(brush2.pressure));
      addRange("\u538B\u611F\u5F3A\u5EA6", 0, 3, 1, index, (value) => `${Math.round(value / 3 * 100)}%`, (value) => {
        brush2.pressure = pressureValues[Math.max(0, Math.min(3, Math.round(value)))];
      });
    }
  }
};

// src/ui/canvas-paste-controller.ts
var import_obsidian10 = require("obsidian");

// src/ui/canvas-paste-position.ts
function pasteMenuPointFromClient(client, viewOrigin, frameOrigin) {
  var _a, _b;
  return {
    x: client.x + ((_a = frameOrigin == null ? void 0 : frameOrigin.x) != null ? _a : 0) - viewOrigin.x,
    y: client.y + ((_b = frameOrigin == null ? void 0 : frameOrigin.y) != null ? _b : 0) - viewOrigin.y
  };
}
function useSystemPasteTarget(isIosApp, isTablet) {
  return isIosApp && isTablet;
}
function pasteMenuPosition(point, menu, view, edge = 10) {
  const maxX = Math.max(edge, view.width - menu.width - edge);
  const maxY = Math.max(edge, view.height - menu.height - edge);
  const above = point.y - menu.height - 12;
  const y = above >= edge ? above : point.y + 12;
  return {
    x: Math.max(edge, Math.min(maxX, point.x - menu.width / 2)),
    y: Math.max(edge, Math.min(maxY, y))
  };
}

// src/ui/canvas-paste-controller.ts
var CanvasPasteController = class {
  constructor(host) {
    this.host = host;
    this.proxy = null;
    this.proxyTimer = 0;
    this.point = { x: 0, y: 0 };
    this.longPress = null;
    this.ignoreContextMenuUntil = 0;
  }
  build(uiEvents) {
    const contentEl = this.host.getContentEl();
    this.menu = contentEl.createDiv({ cls: "infinite-board-canvas-paste-menu", attr: { "aria-label": "\u753B\u5E03\u7C98\u8D34" } });
    this.menu.hidden = true;
    this.actions = this.menu.createDiv({ cls: "infinite-board-canvas-paste-actions", attr: { role: "group", "aria-label": "\u753B\u5E03\u7C98\u8D34\u64CD\u4F5C" } });
    const paste = this.actions.createEl("button", {
      cls: "infinite-board-canvas-paste-action",
      attr: { type: "button" }
    });
    (0, import_obsidian10.setIcon)(paste.createSpan({ cls: "infinite-board-canvas-paste-icon" }), "clipboard-paste");
    paste.createSpan({ text: "\u7C98\u8D34\u56FE\u7247" });
    this.target = this.actions.createDiv({
      cls: "infinite-board-canvas-paste-target",
      attr: { contenteditable: "true", role: "textbox", "aria-label": "\u7C98\u8D34\u56FE\u7247\uFF1B\u957F\u6309\u53EF\u6253\u5F00\u7CFB\u7EDF\u7C98\u8D34", "data-placeholder": "\u7C98\u8D34\u56FE\u7247", tabindex: "0", inputmode: "none" }
    });
    this.target.hidden = true;
    const cancel = this.actions.createEl("button", {
      cls: "infinite-board-canvas-paste-dismiss",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u7C98\u8D34\u6D6E\u6761", title: "\u5173\u95ED" }
    });
    (0, import_obsidian10.setIcon)(cancel, "x");
    uiEvents.registerDomEvent(this.target, "paste", (event) => void this.onPaste(event));
    uiEvents.registerDomEvent(this.target, "input", () => {
      if (this.target.textContent) this.target.setText("");
    });
    uiEvents.registerDomEvent(this.target, "click", () => {
      if (useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet)) this.requestSystemPasteFromToolbarGesture();
    });
    uiEvents.registerDomEvent(this.menu, "touchstart", (event) => event.stopPropagation(), { passive: true });
    uiEvents.registerDomEvent(paste, "click", () => {
      if (useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet)) {
        this.requestSystemPasteFromToolbarGesture();
        return;
      }
      this.hide();
      void this.importFromClipboard();
    });
    uiEvents.registerDomEvent(cancel, "click", () => this.hide());
    uiEvents.registerDomEvent(contentEl, "pointerdown", (event) => {
      if (!this.menu.hidden && event.target instanceof Node && !this.menu.contains(event.target)) this.hide();
    });
  }
  beginLongPress(event) {
    if (event.pointerType !== "touch" || isStylusPointer(event) || this.host.isPenActive()) return;
    if (useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet) && this.host.getTouchCount() > 0) {
      this.cancelLongPress();
      return;
    }
    this.cancelLongPress();
    const point = this.host.eventPoint(event);
    const directSystemPaste = useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet);
    const timer = window.setTimeout(() => {
      const press = this.longPress;
      if (!press || press.pointerId !== event.pointerId) return;
      if (directSystemPaste) {
        if (this.host.getTouchCount() > 1) {
          this.cancelLongPress(event.pointerId);
          return;
        }
        press.ready = true;
        return;
      }
      this.longPress = null;
      this.showMenu(event.clientX, event.clientY);
    }, 560);
    this.longPress = { pointerId: event.pointerId, x: point.x, y: point.y, clientX: event.clientX, clientY: event.clientY, timer, ready: false };
  }
  updateLongPress(event) {
    const press = this.longPress;
    if (!press || press.pointerId !== event.pointerId) return;
    const point = this.host.eventPoint(event);
    if (Math.hypot(point.x - press.x, point.y - press.y) > 10) this.cancelLongPress(event.pointerId);
  }
  cancelLongPress(pointerId) {
    const press = this.longPress;
    if (!press || pointerId !== void 0 && press.pointerId !== pointerId) return;
    window.clearTimeout(press.timer);
    this.longPress = null;
  }
  finishLongPress(event) {
    const press = this.longPress;
    if (!press || press.pointerId !== event.pointerId) return;
    const requestSystemPaste = press.ready && useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet);
    this.cancelLongPress(event.pointerId);
    if (!requestSystemPaste) return;
    this.requestSystemPaste(press.clientX, press.clientY);
  }
  requestSystemPaste(clientX, clientY) {
    this.point = this.pastePointFromClient(clientX, clientY);
    this.ignoreContextMenuUntil = performance.now() + 750;
    const canvas = this.host.getCanvas();
    const doc = canvas.ownerDocument;
    this.releaseProxy();
    const proxy = doc.createElement("div");
    proxy.contentEditable = "true";
    proxy.setAttribute("inputmode", "none");
    const left = Math.max(0, Math.min(canvas.clientWidth - 44, clientX - 22));
    const top = Math.max(0, Math.min(canvas.clientHeight - 44, clientY - 22));
    proxy.className = "infinite-board-paste-proxy";
    proxy.style.setProperty("--infinite-board-paste-left", `${left}px`);
    proxy.style.setProperty("--infinite-board-paste-top", `${top}px`);
    doc.body.appendChild(proxy);
    this.proxy = proxy;
    let pasteReceived = false;
    proxy.addEventListener("paste", (event) => {
      pasteReceived = true;
      void this.onPaste(event);
    });
    proxy.focus({ preventScroll: true });
    let accepted = false;
    try {
      accepted = doc.execCommand("paste");
    } catch (error) {
      this.host.traceInput("paste-command-error", error instanceof Error ? error.name : "unknown");
    }
    this.host.traceInput("paste-command", accepted ? "accepted" : "rejected");
    if (!accepted && !pasteReceived) {
      this.releaseProxy();
      this.showNativeTarget();
      return;
    }
    if (this.proxy === proxy) this.proxyTimer = window.setTimeout(() => {
      if (this.proxy === proxy) this.host.traceInput("paste-command-timeout", "no-paste-event-after-15s");
      this.releaseProxy();
    }, 15e3);
  }
  releaseProxy() {
    var _a;
    window.clearTimeout(this.proxyTimer);
    this.proxyTimer = 0;
    (_a = this.proxy) == null ? void 0 : _a.remove();
    this.proxy = null;
  }
  pastePointFromClient(clientX, clientY) {
    var _a;
    const rect = this.host.getContentEl().getBoundingClientRect();
    const frame = (_a = this.host.getInputFrame()) == null ? void 0 : _a.getBoundingClientRect();
    return pasteMenuPointFromClient(
      { x: clientX, y: clientY },
      { x: rect.left, y: rect.top },
      frame ? { x: frame.left, y: frame.top } : void 0
    );
  }
  showMenu(clientX, clientY) {
    this.showMenuAt(this.pastePointFromClient(clientX, clientY));
  }
  showMenuAt(point) {
    var _a;
    this.point = point;
    this.actions.hidden = false;
    (_a = this.actions.querySelector(".infinite-board-canvas-paste-action")) == null ? void 0 : _a.removeAttribute("hidden");
    this.target.hidden = true;
    this.menu.hidden = false;
    this.position();
  }
  position() {
    const contentEl = this.host.getContentEl();
    const position = pasteMenuPosition(
      this.point,
      { width: this.menu.offsetWidth, height: this.menu.offsetHeight },
      { width: contentEl.clientWidth, height: contentEl.clientHeight }
    );
    this.menu.style.left = `${position.x}px`;
    this.menu.style.top = `${position.y}px`;
  }
  handleContextMenu(event) {
    event.preventDefault();
    if (event.pointerType === "pen") return;
    if (useSystemPasteTarget(import_obsidian10.Platform.isIosApp, import_obsidian10.Platform.isTablet)) {
      const press = this.longPress;
      if (press) {
        if (this.host.getTouchCount() > 1) {
          this.cancelLongPress(press.pointerId);
          return;
        }
        this.cancelLongPress(press.pointerId);
        this.requestSystemPaste(press.clientX, press.clientY);
        return;
      }
      if (performance.now() < this.ignoreContextMenuUntil) return;
    }
    this.cancelLongPress();
    if (import_obsidian10.Platform.isIosApp && !this.menu.hidden) return;
    this.showMenu(event.clientX, event.clientY);
  }
  hide() {
    if (this.menu) this.menu.hidden = true;
  }
  requestSystemPasteFromToolbarGesture() {
    this.showNativeTarget();
    this.target.focus({ preventScroll: true });
    let accepted = false;
    try {
      accepted = this.host.getContentEl().ownerDocument.execCommand("paste");
    } catch (error) {
      this.host.traceInput("paste-command-error", error instanceof Error ? error.name : "unknown");
    }
    this.host.traceInput("paste-command", `toolbar-click-${accepted ? "accepted" : "rejected"}`);
  }
  showNativeTarget() {
    var _a;
    this.actions.hidden = false;
    (_a = this.actions.querySelector(".infinite-board-canvas-paste-action")) == null ? void 0 : _a.setAttribute("hidden", "");
    this.target.hidden = false;
    this.menu.hidden = false;
    this.position();
    if (!this.host.getUseIosTouchEvents()) this.target.focus({ preventScroll: true });
  }
  async importFromClipboard() {
    if (!this.host.isEditingAllowed()) return;
    const clipboard = navigator.clipboard;
    if (!(clipboard == null ? void 0 : clipboard.read)) {
      this.showNativeTarget();
      return;
    }
    try {
      const items = await clipboard.read();
      const files = [];
      for (const item of items) {
        for (const type of item.types.filter((value) => value.startsWith("image/"))) {
          const blob = await item.getType(type);
          files.push(new File([blob], `clipboard-${Date.now()}.${extensionForImageMime(type)}`, { type }));
        }
      }
      if (!files.length) {
        new import_obsidian10.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7528\u7684\u56FE\u7247\u3002", 3500);
        return;
      }
      await this.host.importImages(files);
    } catch (error) {
      this.host.traceInput("clipboard-read-denied", error instanceof Error ? error.name : "unknown");
      this.showNativeTarget();
    }
  }
  async onPaste(event) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) {
      event.preventDefault();
      return;
    }
    const pastedIntoToolbar = event.target === this.target;
    if (pastedIntoToolbar) {
      event.preventDefault();
      this.hide();
      this.target.blur();
    }
    const data = event.clipboardData;
    const candidates = [
      ...Array.from((_a = data == null ? void 0 : data.files) != null ? _a : []),
      ...Array.from((_b = data == null ? void 0 : data.items) != null ? _b : []).map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file) => file !== null)
    ];
    const unique = /* @__PURE__ */ new Map();
    for (const file of candidates) {
      if (file.type.startsWith("image/")) unique.set(`${file.name}:${file.size}:${file.type}`, file);
    }
    const files = [...unique.values()];
    if (event.target === this.proxy) this.host.traceInput("paste-event", `images=${files.length}`);
    if (!files.length) {
      if (pastedIntoToolbar || event.target === this.proxy) {
        event.preventDefault();
        new import_obsidian10.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7C98\u8D34\u7684\u56FE\u7247\u3002", 3500);
      }
      if (event.target === this.proxy) this.releaseProxy();
      return;
    }
    event.preventDefault();
    if (event.target === this.proxy) this.releaseProxy();
    await this.host.importImages(files);
    this.hide();
  }
};

// src/ui/selection-toolbar-view.ts
var import_obsidian11 = require("obsidian");
var SINGLE_ACTIONS = /* @__PURE__ */ new Set(["duplicate", "crop", "rotate", "lock", "open", "delete"]);
var MULTI_ACTIONS = /* @__PURE__ */ new Set([
  "align-left",
  "align-center-x",
  "align-right",
  "align-top",
  "align-center-y",
  "align-bottom",
  "distribute-horizontal",
  "distribute-vertical",
  "grid-arrange"
]);
var SelectionToolbarView = class {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.el = null;
    this.buttons = /* @__PURE__ */ new Map();
  }
  build(parent, uiEvents) {
    this.buttons.clear();
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    const actions = [
      ["duplicate", "copy-plus", "\u5EFA\u7ACB\u526F\u672C", () => this.callbacks.duplicate()],
      ["crop", "crop", "\u88C1\u526A", () => this.callbacks.toggleImageEditMode("crop")],
      ["rotate", "rotate-cw", "\u65CB\u8F6C", () => this.callbacks.toggleImageEditMode("rotate")],
      ["lock", "lock-keyhole", "\u9501\u5B9A", () => this.callbacks.toggleLock()],
      ["open", "image", "\u6253\u5F00\u56FE\u7247\u67E5\u770B", () => this.callbacks.openImage()],
      ["delete", "trash-2", "\u5220\u9664", () => this.callbacks.deleteSelection()],
      ["align-left", "align-start-vertical", "\u5DE6\u5BF9\u9F50", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "\u6C34\u5E73\u5C45\u4E2D", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "\u53F3\u5BF9\u9F50", () => this.callbacks.align("right")],
      ["align-top", "align-start-horizontal", "\u9876\u5BF9\u9F50", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "\u5782\u76F4\u5C45\u4E2D", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "\u5E95\u5BF9\u9F50", () => this.callbacks.align("bottom")],
      ["distribute-horizontal", "columns-3", "\u6C34\u5E73\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "\u5782\u76F4\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "\u7F51\u683C\u5F0F\u6574\u7406", () => this.callbacks.gridArrange()]
    ];
    for (const [key, icon, label, action] of actions) {
      const button = toolbar.createEl("button", {
        cls: "infinite-board-selection-action",
        attr: { type: "button", "aria-label": label, title: label, "data-action": key }
      });
      (0, import_obsidian11.setIcon)(button, icon);
      uiEvents.registerDomEvent(button, "click", action);
      this.buttons.set(key, button);
    }
    this.el = toolbar;
  }
  update() {
    const toolbar = this.el;
    if (!toolbar) return;
    const selected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const allImages = selected.length > 0 && selected.every((element) => element.type === "image");
    const single = allImages && selected.length === 1;
    const multiple = allImages && selected.length > 1;
    const deleteOnly = selected.length > 0 && !allImages;
    if (!single && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    toolbar.hidden = !single && !multiple && !deleteOnly;
    if (!single && !multiple && !deleteOnly) return;
    for (const [key, button] of this.buttons) {
      button.hidden = !(single ? SINGLE_ACTIONS.has(key) : multiple ? MULTI_ACTIONS.has(key) : key === "delete");
      button.disabled = false;
      button.removeAttribute("aria-pressed");
      button.classList.remove("is-active");
    }
    if (single) {
      const image = selected[0];
      const locked = Boolean(image.locked);
      for (const key of ["crop", "rotate", "delete"]) {
        const button = this.buttons.get(key);
        if (button) button.disabled = locked;
      }
      const lockButton = this.buttons.get("lock");
      if (lockButton) {
        const label = locked ? "\u89E3\u9501" : "\u9501\u5B9A";
        lockButton.setAttribute("aria-label", label);
        lockButton.setAttribute("title", label);
        (0, import_obsidian11.setIcon)(lockButton, locked ? "lock-open" : "lock-keyhole");
      }
      for (const mode of ["crop", "rotate"]) {
        const button = this.buttons.get(mode);
        const active = !locked && this.callbacks.getEditMode() === mode;
        button == null ? void 0 : button.classList.toggle("is-active", active);
        button == null ? void 0 : button.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (locked && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    } else if (multiple) {
      const disabled = selected.some((element) => element.locked);
      for (const buttonKey of MULTI_ACTIONS) {
        const element = this.buttons.get(buttonKey);
        if (element) element.disabled = disabled || buttonKey.startsWith("distribute-") && selected.length < 3;
      }
    } else {
      const deleteButton = this.buttons.get("delete");
      if (deleteButton) deleteButton.disabled = !selected.some((element) => !element.locked);
    }
    toolbar.classList.toggle("is-single-image", single);
    toolbar.classList.toggle("is-multi-image", multiple);
    toolbar.classList.toggle("is-stroke-selection", deleteOnly);
    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const screenX = camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom;
    const screenY = camera.y + bounds.minY * camera.zoom;
    const halfWidth = Math.max(24, toolbar.offsetWidth / 2);
    toolbar.style.left = `${Math.max(halfWidth + 7, Math.min(canvasSize.width - halfWidth - 7, screenX))}px`;
    const bottomReserve = import_obsidian11.Platform.isMobile && window.matchMedia("(max-width: 700px)").matches ? 124 : 64;
    const selectionToolbarOffset = 100;
    toolbar.style.top = `${Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset))}px`;
  }
};

// src/view/infinite-board-view.ts
var import_obsidian18 = require("obsidian");

// src/view/board-keyboard-shortcuts.ts
var TOOL_KEY_MAP = {
  "1": "select",
  "2": "hand",
  "3": "ballpoint",
  "4": "pen",
  "5": "highlighter",
  "6": "laser",
  "7": "eraser"
};
function handleBoardKeyDown(event, actions) {
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && key === "z") {
    event.preventDefault();
    event.shiftKey ? actions.redo() : actions.undo();
  } else if (command && key === "y") {
    event.preventDefault();
    actions.redo();
  } else if (command && key === "d" && actions.hasSelection()) {
    event.preventDefault();
    actions.duplicateSelection();
  } else if (command && key === "c" && actions.hasSelection()) {
    event.preventDefault();
    actions.copySelection();
  } else if (command && key === "v" && actions.hasClipboard()) {
    event.preventDefault();
    actions.pasteCopiedElements();
  } else if ((event.key === "Delete" || event.key === "Backspace") && actions.hasSelection()) {
    event.preventDefault();
    actions.deleteSelection();
  } else if (event.key === "Escape") {
    if (actions.isBoardMenuOpen()) {
      actions.hideBoardMenu();
      return;
    }
    actions.clearSelection();
  } else {
    const tool = TOOL_KEY_MAP[event.key];
    if (tool) actions.setTool(tool);
  }
}

// src/view/board-sync-controller.ts
var import_obsidian12 = require("obsidian");

// src/model/board-file-name.ts
function normalizedBoardName(value) {
  const name = value.trim().replace(/\.board$/i, "").trim();
  if (!name || /[\\/:*?"<>|]/.test(name)) return null;
  return name;
}

// src/persistence/conflict-copies.ts
async function preserveConflictCopies(request) {
  const result = { localPath: null, externalPath: null, failures: [] };
  const snapshot = cloneBoard(request.board);
  snapshot.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  snapshot.revision = createBoardRevision();
  try {
    await request.create(request.localPath, serializeBoard(snapshot));
    result.localPath = request.localPath;
  } catch (error) {
    result.failures.push(error);
  }
  if (request.externalContent !== void 0) {
    try {
      await request.create(request.externalPath, request.externalContent);
      result.externalPath = request.externalPath;
    } catch (error) {
      result.failures.push(error);
    }
  }
  return result;
}

// src/persistence/conflict-recovery.ts
var ConflictRecoveryState = class {
  constructor() {
    this.path = null;
  }
  get currentPath() {
    return this.path;
  }
  record(path) {
    this.path = path;
  }
  clear() {
    this.path = null;
  }
};

// src/persistence/external-update.ts
function externalBoardUpdateDecision(local, external) {
  const relation = compareBoardRevisions(local, external);
  if (relation === "newer") return "reload";
  if (relation === "older") return "protect-older";
  if (relation === "same") return "protect-inconsistent";
  return "protect-diverged";
}

// src/persistence/save-state.ts
var BoardSaveState = class {
  constructor() {
    this.state = {
      dirty: false,
      revision: 0,
      saving: false,
      resaveRequested: false,
      lastSavedContent: "",
      pendingWriteContent: "",
      conflictDetected: false
    };
  }
  snapshot() {
    return { ...this.state };
  }
  get dirty() {
    return this.state.dirty;
  }
  get revision() {
    return this.state.revision;
  }
  get saving() {
    return this.state.saving;
  }
  get lastSavedContent() {
    return this.state.lastSavedContent;
  }
  get conflictDetected() {
    return this.state.conflictDetected;
  }
  initialize(content) {
    this.state = { ...this.state, dirty: false, saving: false, resaveRequested: false, lastSavedContent: content, pendingWriteContent: "", conflictDetected: false };
  }
  markDirty(enabled) {
    if (!enabled || this.state.conflictDetected) return false;
    this.state.dirty = true;
    this.state.revision += 1;
    return true;
  }
  decideSave(enabled, inputActive) {
    if (!enabled || this.state.conflictDetected || !this.state.dirty) return "skip";
    if (inputActive) {
      this.state.resaveRequested = true;
      return "defer-input";
    }
    if (this.state.saving) {
      this.state.resaveRequested = true;
      return "defer-saving";
    }
    this.state.saving = true;
    this.state.resaveRequested = false;
    return "start";
  }
  requestResave() {
    this.state.resaveRequested = true;
  }
  beginWrite(content) {
    this.state.pendingWriteContent = content;
  }
  completeWrite(content, revisionAtStart) {
    this.state.lastSavedContent = content;
    this.state.pendingWriteContent = "";
    this.state.dirty = this.state.revision !== revisionAtStart;
  }
  failWrite() {
    this.state.pendingWriteContent = "";
    this.state.dirty = true;
  }
  finishSave() {
    this.state.saving = false;
    const shouldResave = !this.state.conflictDetected && (this.state.resaveRequested || this.state.dirty);
    if (shouldResave) this.state.resaveRequested = false;
    return shouldResave;
  }
  classifyExternal(content) {
    if (!isExternalContent(content, this.state.lastSavedContent, this.state.pendingWriteContent)) return "ignore";
    return this.state.dirty || this.state.saving ? "conflict" : "reload";
  }
  acceptExternal(content) {
    this.state.lastSavedContent = content;
  }
  detectConflict() {
    this.state.conflictDetected = true;
  }
};

// src/persistence/migration-backup.ts
function contentKey(content) {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < content.length; index++) {
    first = Math.imul(first ^ content.charCodeAt(index), 16777619);
    second = Math.imul(second, 33) ^ content.charCodeAt(index);
  }
  return `${content.length}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}
async function ensureMigrationBackup(storage, request) {
  if (!isVaultRelativePath(request.filePath)) throw new Error("Invalid migration source path");
  const folder = `${request.filePath}.backups`;
  await storage.ensureFolder(folder);
  const preferred = `${folder}/schema-${request.fromSchema}-${contentKey(request.raw)}.board`;
  let path = preferred;
  const existing = await storage.read(path);
  if (existing === request.raw) return path;
  if (existing !== null) path = `${folder}/schema-${request.fromSchema}-${request.createId()}.board`;
  try {
    await storage.create(path, request.raw);
  } catch (error) {
    if (await storage.read(path) !== request.raw) throw error;
  }
  if (await storage.read(path) !== request.raw) throw new Error("Migration backup verification failed");
  return path;
}

// src/persistence/atomic-board-write.ts
var WriteConflict = class extends Error {
  constructor(content) {
    super("Board changed before commit");
    this.content = content;
  }
};
var WriteCancelled = class extends Error {
};
async function writeBoardIfUnchanged(storage, expectedContent, content, mayCommit) {
  try {
    await storage.process((current) => {
      if (current !== expectedContent) throw new WriteConflict(current);
      if (!mayCommit()) throw new WriteCancelled();
      return content;
    });
    return { kind: "saved" };
  } catch (error) {
    if (error instanceof WriteConflict) return { kind: "conflict", externalContent: error.content };
    if (error instanceof WriteCancelled) return { kind: "cancelled" };
    throw error;
  }
}

// src/persistence/save-coordinator.ts
var BoardSaveCoordinator = class {
  constructor(storage) {
    this.storage = storage;
    this.state = new BoardSaveState();
    this.flights = new BoardSaveFlights();
    this.sourceSchemaVersion = 5;
  }
  async write(request) {
    const expected = this.state.lastSavedContent;
    const sourceSchemaVersion = this.sourceSchemaVersion;
    const current = await this.storage.read(request.file);
    if (!request.isCurrent()) return { kind: "stale" };
    if (current !== expected) return { kind: "conflict", externalContent: current };
    if (request.inputActive()) return { kind: "deferred" };
    if (sourceSchemaVersion < request.board().schemaVersion) {
      await ensureMigrationBackup(this.storage.backup, {
        filePath: request.file.path,
        raw: expected,
        fromSchema: sourceSchemaVersion,
        createId: request.createId
      });
      if (!request.isCurrent()) return { kind: "stale" };
      if (request.inputActive()) return { kind: "deferred" };
    }
    const board = request.board();
    const savedAt = (/* @__PURE__ */ new Date()).toISOString();
    const revision = advanceBoardRevision(board.revision);
    const content = serializeBoard({ ...board, updatedAt: savedAt, revision });
    this.state.beginWrite(content);
    const result = await writeBoardIfUnchanged(
      { process: (update) => this.storage.process(request.file, update) },
      expected,
      content,
      request.mayCommit
    );
    if (!request.isCurrent()) return { kind: "stale" };
    if (result.kind === "conflict") return result;
    if (result.kind === "cancelled") return { kind: "deferred" };
    return { kind: "saved", content, savedAt, revision };
  }
};

// src/persistence/save-retry.ts
var SaveRetryPolicy = class {
  constructor() {
    this.failures = 0;
  }
  fail() {
    this.failures = Math.min(16, this.failures + 1);
    return this.failures === 1;
  }
  reset() {
    this.failures = 0;
  }
  get delayMs() {
    return this.failures ? Math.min(6e4, 1e3 * 2 ** (this.failures - 1)) : 500;
  }
};

// src/view/board-sync-controller.ts
var BoardSyncController = class {
  constructor(host, boardExtension) {
    this.host = host;
    this.boardExtension = boardExtension;
    this.saveRetry = new SaveRetryPolicy();
    this.conflictRecovery = new ConflictRecoveryState();
    this.canSave = true;
    this.damagedRawContent = null;
    this.saveTimer = 0;
    this.externalCheckTimer = 0;
    this.visibleSaveState = "saved";
    this.boardTitleEl = null;
    this.saveCoordinator = new BoardSaveCoordinator({
      read: (file) => this.host.app.vault.read(file),
      process: (file, update) => this.host.app.vault.process(file, update),
      backup: {
        ensureFolder: async (path) => {
          const existing = this.host.app.vault.getAbstractFileByPath(path);
          if (existing && !(existing instanceof import_obsidian12.TFolder)) throw new Error("Migration backup folder is not a directory");
          if (!existing) await this.host.app.vault.createFolder(path);
        },
        read: async (path) => {
          const backup = this.host.app.vault.getAbstractFileByPath(path);
          return backup instanceof import_obsidian12.TFile ? this.host.app.vault.read(backup) : null;
        },
        create: async (path, raw) => {
          await this.host.app.vault.create(path, raw);
        }
      }
    });
  }
  get state() {
    return this.saveCoordinator.state;
  }
  get flights() {
    return this.saveCoordinator.flights;
  }
  get sourceSchemaVersion() {
    return this.saveCoordinator.sourceSchemaVersion;
  }
  set sourceSchemaVersion(value) {
    this.saveCoordinator.sourceSchemaVersion = value;
  }
  get dirty() {
    return this.state.dirty;
  }
  get revision() {
    return this.state.revision;
  }
  get isSaving() {
    return this.state.saving;
  }
  get lastSavedContent() {
    return this.state.lastSavedContent;
  }
  get conflictDetected() {
    return this.state.conflictDetected;
  }
  async loadDataFromFile(file, session) {
    let raw = "";
    try {
      raw = await this.host.app.vault.read(file);
      if (!this.host.boardSession.isCurrent(session)) return;
      const parsed = parseBoardWithSourceVersion(raw);
      this.host.setData(parsed.board);
      this.sourceSchemaVersion = parsed.sourceSchemaVersion;
      this.damagedRawContent = null;
      this.host.rebuildSpatialIndex();
      this.host.invalidateSceneCache();
      this.canSave = true;
      this.state.initialize(raw);
      this.host.onSetSaveState("saved");
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session)) return;
      console.error("Infinite Board: failed to read board", error);
      this.host.setData(emptyBoard());
      this.damagedRawContent = raw || null;
      this.host.clearSpatialIndex();
      this.host.invalidateSceneCache();
      this.canSave = false;
      this.host.onSetSaveState("error", "\u539F\u6587\u4EF6\u672A\u4FEE\u6539\uFF0C\u70B9\u51FB\u67E5\u770B\u4FEE\u590D\u9009\u9879");
      new import_obsidian12.Notice("\u753B\u5E03\u6570\u636E\u65E0\u6CD5\u8BFB\u53D6\uFF0C\u539F\u6587\u4EF6\u672A\u88AB\u8986\u76D6\u3002\u70B9\u51FB\u201C\u4FDD\u5B58\u5931\u8D25\u201D\u53EF\u4ECE\u539F\u6587\u4EF6\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C\u3002", 8e3);
    }
  }
  setSaveState(state, detail) {
    if (!this.statusEl) return;
    const labels = {
      saved: "\u5DF2\u4FDD\u5B58",
      unsaved: "\u672A\u4FDD\u5B58",
      saving: "\u6B63\u5728\u4FDD\u5B58\u2026",
      error: "\u4FDD\u5B58\u5931\u8D25",
      conflict: "\u68C0\u6D4B\u5230\u540C\u6B65\u51B2\u7A81"
    };
    this.visibleSaveState = state;
    this.statusEl.className = `infinite-board-save-status is-${state}`;
    this.statusEl.setText(detail ? `${labels[state]} \xB7 ${detail}` : labels[state]);
    const actionable = state === "error" || state === "conflict";
    this.statusEl.toggleClass("is-actionable", actionable);
    this.statusEl.setAttribute("aria-disabled", "false");
    this.statusEl.setAttribute("title", actionable ? "\u70B9\u51FB\u67E5\u770B\u6062\u590D\u9009\u9879" : labels[state]);
    this.statusEl.setAttribute("aria-label", actionable ? `${labels[state]}\uFF0C\u70B9\u51FB\u67E5\u770B\u6062\u590D\u9009\u9879` : `${labels[state]}\uFF0C1500\u6BEB\u79D2\u5185\u5FEB\u901F\u70B9\u51FB\u4E94\u6B21\u6253\u5F00\u8F93\u5165\u8BCA\u65AD`);
  }
  openSaveRecovery() {
    if (this.visibleSaveState === "conflict") {
      if (!this.conflictRecovery.currentPath) {
        new import_obsidian12.Notice("\u672C\u5730\u5185\u5BB9\u5DF2\u53E6\u5B58\u4E3A\u51B2\u7A81\u526F\u672C\uFF0C\u8BF7\u5728\u6587\u4EF6\u5217\u8868\u4E2D\u67E5\u627E\u201C\u672C\u5730\u51B2\u7A81\u201D\u6587\u4EF6\u3002", 5e3);
        return;
      }
      const path = this.conflictRecovery.currentPath;
      new ConflictRecoveryModal(this.host.app, path, () => this.openConflictCopy(path)).open();
      return;
    }
    if (this.visibleSaveState !== "error") return;
    new SaveRecoveryModal(
      this.host.app,
      this.canSave && !this.conflictDetected,
      () => void this.saveNow(),
      async () => {
        await this.createRecoveryCopy("\u4FDD\u5B58\u5931\u8D25\u6062\u590D");
      },
      this.damagedRawContent ? () => this.host.createRepairCopyFromDamaged() : void 0
    ).open();
  }
  async openConflictCopy(path) {
    const file = this.host.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian12.TFile)) throw new Error(`Conflict copy is unavailable: ${path}`);
    await this.host.app.workspace.getLeaf("tab").openFile(file);
  }
  handleSaveStatusClick() {
    if (this.visibleSaveState === "error" || this.visibleSaveState === "conflict") {
      this.host.statusTaps.reset();
      this.openSaveRecovery();
      return;
    }
    if (this.host.statusTaps.register(performance.now())) this.host.toggleDiagnostics();
  }
  registerBoardTitleRename(containerEl, uiEvents) {
    var _a;
    const leaf = containerEl.closest(".workspace-leaf");
    const title = (_a = leaf == null ? void 0 : leaf.querySelector(".view-header-title")) != null ? _a : null;
    if (!title || title === this.boardTitleEl) return;
    this.boardTitleEl = title;
    title.addClass("infinite-board-title-rename-target");
    title.setAttribute("role", "button");
    title.setAttribute("tabindex", "0");
    title.setAttribute("aria-label", "\u91CD\u547D\u540D\u753B\u677F");
    title.setAttribute("title", "\u70B9\u51FB\u91CD\u547D\u540D\u753B\u677F");
    const open = () => this.openRenameBoardModal();
    uiEvents.registerDomEvent(title, "click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open();
    });
    uiEvents.registerDomEvent(title, "keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    });
  }
  openRenameBoardModal() {
    const currentFile = this.host.getFile();
    if (!currentFile) return;
    new RenameBoardModal(this.host.app, currentFile.basename, async (rawName) => {
      var _a, _b;
      const name = normalizedBoardName(rawName);
      if (!name) throw new Error('\u8BF7\u8F93\u5165\u540D\u79F0\uFF0C\u4E14\u4E0D\u8981\u4F7F\u7528 / \\ : * ? " < > | \u7B49\u5B57\u7B26\u3002');
      const file = this.host.getFile();
      if (!file) throw new Error("\u5F53\u524D\u753B\u677F\u5DF2\u5173\u95ED\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u540E\u518D\u91CD\u547D\u540D\u3002");
      const parent = (_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "";
      const path = (0, import_obsidian12.normalizePath)(`${parent}/${name}.${this.boardExtension}`);
      if (path === file.path) return;
      const existing = this.host.app.vault.getAbstractFileByPath(path);
      if (existing && existing !== file) throw new Error("\u5DF2\u6709\u540C\u540D\u6587\u4EF6\uFF0C\u8BF7\u6362\u4E00\u4E2A\u540D\u79F0\u3002");
      await this.host.app.fileManager.renameFile(file, path);
      new import_obsidian12.Notice("\u753B\u677F\u5DF2\u91CD\u547D\u540D\u3002", 2e3);
    }).open();
  }
  queueSave() {
    if (!this.host.isEditingAllowed()) return;
    this.host.commitHistory();
    this.markDirty();
    this.scheduleSave();
  }
  scheduleSave(delay = 1200) {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.saveNow(), delay);
  }
  markDirty(invalidateScene = true) {
    if (!this.state.markDirty(this.canSave)) return;
    if (invalidateScene) this.host.invalidateSceneCache();
    this.host.onSetSaveState("unsaved");
  }
  async saveNow() {
    window.clearTimeout(this.saveTimer);
    const file = this.host.getFile();
    if (!file) return "stale";
    const session = this.host.boardSession.currentForFile(file);
    if (!session) return "stale";
    const decision = this.state.decideSave(this.canSave, this.host.isInputActive());
    if (decision === "skip") return this.conflictDetected ? "conflict" : !this.canSave ? "error" : "clean";
    if (decision === "defer-input") {
      this.host.onScheduleSave(600);
      return "deferred";
    }
    if (decision === "defer-saving") return "deferred";
    const saveStartedAt = performance.now();
    this.host.traceInput("save-start", `revision=${this.revision} elements=${this.host.getData().elements.length}`);
    this.host.onSetSaveState("saving");
    const revisionAtStart = this.revision;
    const operation = (async () => {
      try {
        const result = await this.saveCoordinator.write({
          file,
          board: () => this.host.getData(),
          isCurrent: () => this.host.boardSession.isCurrent(session),
          inputActive: () => this.host.isInputActive(),
          mayCommit: () => !this.host.boardSession.isCurrent(session) || this.canSave && !this.conflictDetected && !this.host.isInputActive(),
          createId: () => makeId("original")
        });
        if (result.kind === "stale") return "stale";
        if (result.kind !== "saved") {
          this.state.failWrite();
          if (result.kind === "conflict") await this.protectConflict("\u63D0\u4EA4\u4FDD\u5B58\u65F6\u68C0\u6D4B\u5230\u5176\u4ED6\u4FEE\u6539", session, result.externalContent);
          else this.host.onSetSaveState("unsaved");
          return result.kind === "conflict" ? "conflict" : "deferred";
        }
        const data = this.host.getData();
        data.updatedAt = result.savedAt;
        data.revision = result.revision;
        this.sourceSchemaVersion = data.schemaVersion;
        this.state.completeWrite(result.content, revisionAtStart);
        this.saveRetry.reset();
        if (!this.dirty) {
          const retained = this.host.unsavedRecovery.list().find((snapshot) => snapshot.key === `${this.host.recoveryOwnerId}:${session.id}`);
          if (retained) this.host.unsavedRecovery.complete(retained);
        }
        this.host.onSetSaveState(this.dirty ? "unsaved" : "saved");
        return this.dirty ? "deferred" : "saved";
      } catch (error) {
        if (!this.host.boardSession.isCurrent(session)) return "stale";
        console.error("Infinite Board: save failed", error);
        this.state.failWrite();
        this.host.onSetSaveState("error");
        if (this.saveRetry.fail()) new import_obsidian12.Notice("\u65E0\u9650\u753B\u5E03\u4FDD\u5B58\u5931\u8D25\uFF0C\u5185\u5BB9\u4ECD\u4FDD\u7559\u5728\u5F53\u524D\u89C6\u56FE\u4E2D\u3002\u53EF\u70B9\u51FB\u4FDD\u5B58\u72B6\u6001\u91CD\u8BD5\u6216\u53E6\u5B58\u6062\u590D\u526F\u672C\u3002", 7e3);
        return "error";
      } finally {
        if (this.host.boardSession.isCurrent(session)) {
          const duration = performance.now() - saveStartedAt;
          this.host.recordSaveDuration(duration);
          this.host.traceInput("save-end", `duration=${Math.round(duration)}ms dirty=${this.dirty ? 1 : 0}`);
          this.host.scheduleDiagnostics();
          if (this.state.finishSave()) this.host.onScheduleSave(this.saveRetry.delayMs);
        }
      }
    })();
    return this.flights.track(session, operation);
  }
  async onExternalModify(file) {
    const current = this.host.getFile();
    const session = this.host.boardSession.currentForPath(file.path);
    if (!session || !current || file.path !== current.path || this.conflictDetected) return;
    window.clearTimeout(this.externalCheckTimer);
    this.externalCheckTimer = window.setTimeout(() => void this.checkExternalModify(file, session), 120);
  }
  async checkExternalModify(file, session) {
    const current = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !current || file.path !== current.path || this.conflictDetected) return;
    try {
      const raw = await this.host.app.vault.read(file);
      const afterRead = this.host.getFile();
      if (!this.host.boardSession.isCurrent(session) || !afterRead || file.path !== afterRead.path || this.conflictDetected) return;
      const decision = this.state.classifyExternal(raw);
      if (decision === "ignore") return;
      if (decision === "conflict") {
        await this.protectConflict("Obsidian Sync \u66F4\u65B0\u4E0E\u672C\u5730\u672A\u4FDD\u5B58\u5185\u5BB9\u91CD\u53E0", session, raw);
        return;
      }
      const parsedExternal = parseBoardWithSourceVersion(raw);
      const external = parsedExternal.board;
      const updateDecision = externalBoardUpdateDecision(this.host.getData().revision, external.revision);
      if (updateDecision === "protect-older") {
        await this.protectConflict("\u68C0\u6D4B\u5230\u8F83\u65E7\u7684\u540C\u6B65\u7248\u672C\uFF0C\u5F53\u524D\u753B\u677F\u672A\u88AB\u8986\u76D6", session, raw);
        return;
      }
      if (updateDecision === "protect-diverged") {
        await this.protectConflict("\u68C0\u6D4B\u5230\u5E76\u884C\u4FEE\u6539\u7684\u540C\u6B65\u7248\u672C\uFF0C\u5F53\u524D\u753B\u677F\u672A\u88AB\u8986\u76D6", session, raw);
        return;
      }
      if (updateDecision === "protect-inconsistent") {
        await this.protectConflict("\u540C\u6B65\u7248\u672C\u5185\u5BB9\u4E0E\u7248\u672C\u6807\u8BC6\u4E0D\u4E00\u81F4\uFF0C\u5F53\u524D\u753B\u677F\u672A\u88AB\u8986\u76D6", session, raw);
        return;
      }
      this.host.setData(external);
      this.sourceSchemaVersion = parsedExternal.sourceSchemaVersion;
      this.host.rebuildSpatialIndex();
      this.state.acceptExternal(raw);
      this.host.clearHistory();
      this.host.clearSelection();
      this.host.clearStrokePathCache();
      this.host.invalidateSceneCache();
      this.host.releaseBoardAssets();
      this.host.onSetSaveState("saved", "\u5DF2\u8F7D\u5165\u540C\u6B65\u66F4\u65B0");
      this.host.scheduleRender();
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session)) return;
      console.error("Infinite Board: external update failed", error);
      this.host.onSetSaveState("error", "\u65E0\u6CD5\u8BFB\u53D6\u540C\u6B65\u66F4\u65B0");
    }
  }
  async protectConflict(reason, session, externalContent) {
    var _a, _b;
    const file = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !file || this.conflictDetected) return;
    this.host.cancelSelection();
    this.host.finishActiveInput(false);
    this.host.cancelImageImports(session);
    this.state.detectConflict();
    this.canSave = false;
    window.clearTimeout(this.saveTimer);
    const parent = (_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const conflictPath = (0, import_obsidian12.normalizePath)(`${parent}/${file.basename} (\u672C\u5730\u51B2\u7A81 ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const externalPath = (0, import_obsidian12.normalizePath)(`${parent}/${file.basename} (\u540C\u6B65\u7248\u672C ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const copies = await preserveConflictCopies({
      board: this.host.getData(),
      localPath: conflictPath,
      externalPath,
      externalContent,
      create: async (path, raw) => {
        await this.host.app.vault.create(path, raw);
      }
    });
    if (!this.host.boardSession.isCurrent(session)) return;
    if (copies.localPath) this.conflictRecovery.record(copies.localPath);
    else this.conflictRecovery.clear();
    if (copies.failures.length === 0) {
      this.host.onSetSaveState("conflict", "\u672C\u5730\u5185\u5BB9\u5DF2\u53E6\u5B58");
      new import_obsidian12.Notice(`${reason}\u3002\u672C\u5730\u5185\u5BB9\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${conflictPath}`, 9e3);
    } else {
      console.error("Infinite Board: conflict backup failed", copies.failures);
      this.host.onSetSaveState("error", copies.localPath ? "\u672C\u5730\u5DF2\u53E6\u5B58\uFF0C\u5916\u90E8\u526F\u672C\u521B\u5EFA\u5931\u8D25" : "\u51B2\u7A81\u526F\u672C\u521B\u5EFA\u5931\u8D25");
      new import_obsidian12.Notice(
        copies.localPath ? `\u672C\u5730\u5185\u5BB9\u5DF2\u4FDD\u5B58\u5728 ${conflictPath}\uFF0C\u4F46\u540C\u6B65\u7248\u672C\u526F\u672C\u521B\u5EFA\u5931\u8D25\u3002\u539F\u753B\u677F\u5DF2\u505C\u6B62\u4FDD\u5B58\uFF0C\u8BF7\u68C0\u67E5\u5B58\u50A8\u3002` : "\u68C0\u6D4B\u5230\u540C\u6B65\u51B2\u7A81\uFF0C\u4F46\u51B2\u7A81\u526F\u672C\u521B\u5EFA\u5931\u8D25\u3002\u8BF7\u52FF\u5173\u95ED\u5F53\u524D\u753B\u5E03\u3002",
        9e3
      );
    }
  }
  async createRecoveryCopy(label) {
    var _a, _b;
    const file = this.host.getFile();
    if (!file) throw new Error("\u5F53\u524D\u753B\u677F\u5DF2\u5173\u95ED\uFF0C\u65E0\u6CD5\u521B\u5EFA\u6062\u590D\u526F\u672C\u3002");
    const parent = (_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    let path = (0, import_obsidian12.normalizePath)(`${parent}/${file.basename} (${label} ${stamp}).${this.boardExtension}`);
    if (this.host.app.vault.getAbstractFileByPath(path)) {
      path = (0, import_obsidian12.normalizePath)(`${parent}/${file.basename} (${label} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    }
    const snapshot = cloneBoard(this.host.getData());
    const session = this.host.boardSession.currentForFile(file);
    const retained = session ? this.host.unsavedRecovery.list().find((entry) => entry.key === `${this.host.recoveryOwnerId}:${session.id}`) : void 0;
    snapshot.revision = createBoardRevision();
    const raw = serializeBoard(snapshot);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("Recovery copy verification failed");
    if (retained) this.host.unsavedRecovery.complete(retained);
    new import_obsidian12.Notice(`\u6062\u590D\u526F\u672C\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${path}`, 7e3);
    return path;
  }
  clearTimers() {
    window.clearTimeout(this.saveTimer);
    window.clearTimeout(this.externalCheckTimer);
    this.saveTimer = 0;
    this.externalCheckTimer = 0;
  }
  resetSession() {
    this.clearTimers();
    this.boardTitleEl = null;
    this.damagedRawContent = null;
    this.canSave = false;
    this.state.initialize("");
    this.saveRetry.reset();
  }
};

// src/view/board-ui-builder.ts
var import_obsidian15 = require("obsidian");

// src/ui/creative-toolbar-view.ts
var import_obsidian13 = require("obsidian");

// src/ui/phone-rail-swipe.ts
var PhoneRailSwipe = class {
  constructor() {
    this.contactId = null;
    this.startX = 0;
    this.startY = 0;
    this.startScroll = 0;
    this.scale = 1;
    this.direction = null;
  }
  start(contacts, scrollLeft, scale = 1) {
    this.reset();
    if (contacts.length !== 1) return;
    this.contactId = contacts[0].identifier;
    this.startX = contacts[0].clientX;
    this.startY = contacts[0].clientY;
    this.startScroll = scrollLeft;
    this.scale = Math.max(0.01, scale);
  }
  move(contacts) {
    const contact = contacts.length === 1 ? contacts[0] : null;
    if (this.contactId === null || !contact || contact.identifier !== this.contactId) {
      this.reset();
      return { scrollLeft: null, preventDefault: true };
    }
    const dx = contact.clientX - this.startX;
    const dy = contact.clientY - this.startY;
    if (!this.direction) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return { scrollLeft: null, preventDefault: false };
      this.direction = Math.abs(dx) >= Math.abs(dy) ? "horizontal" : "vertical";
    }
    return {
      scrollLeft: this.direction === "horizontal" ? this.startScroll - dx / this.scale : null,
      preventDefault: true
    };
  }
  end() {
    const swiped = this.direction !== null;
    this.reset();
    return swiped;
  }
  reset() {
    this.contactId = null;
    this.direction = null;
  }
};
function bindPhoneToolbarSwipe(toolbar, rail, signal) {
  const gesture = new PhoneRailSwipe();
  let suppressClick = false;
  let suppressTimer;
  const contacts = (event) => Array.from(event.touches);
  toolbar.addEventListener("touchstart", (event) => {
    globalThis.clearTimeout(suppressTimer);
    suppressClick = false;
    gesture.start(contacts(event), rail.scrollLeft, rail.getBoundingClientRect().width / Math.max(1, rail.clientWidth));
    event.stopPropagation();
  }, { passive: true, signal });
  toolbar.addEventListener("touchmove", (event) => {
    const step = gesture.move(contacts(event));
    if (step.scrollLeft !== null) {
      rail.classList.add("is-dragging");
      rail.scrollLeft = step.scrollLeft;
    }
    if (step.preventDefault && event.cancelable) event.preventDefault();
    event.stopPropagation();
  }, { passive: false, signal });
  const finish = (event) => {
    suppressClick = gesture.end();
    if (suppressClick) {
      globalThis.clearTimeout(suppressTimer);
      suppressTimer = globalThis.setTimeout(() => {
        suppressClick = false;
      }, 250);
    }
    rail.classList.remove("is-dragging");
    event.stopPropagation();
  };
  toolbar.addEventListener("touchend", finish, { passive: true, signal });
  toolbar.addEventListener("touchcancel", finish, { passive: true, signal });
  signal.addEventListener("abort", () => {
    globalThis.clearTimeout(suppressTimer);
    rail.classList.remove("is-dragging");
  }, { once: true });
  toolbar.addEventListener("click", (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
    toolbar.addEventListener(type, (event) => {
      if (event.pointerType === "touch") event.stopPropagation();
    }, { signal });
  }
}

// src/ui/creative-toolbar-view.ts
function createCreativeToolbar(parent, actions) {
  const controller = new AbortController();
  const signal = controller.signal;
  const toolbar = parent.createDiv({ cls: "infinite-board-toolbar", attr: { role: "toolbar", "aria-label": "\u521B\u4F5C\u5DE5\u5177" } });
  const navigation = toolbar.createDiv({ cls: "infinite-board-toolbar-navigation" });
  for (const tool of ["select", "hand"]) addToolButton(navigation, tool);
  toolbar.createDiv({ cls: "infinite-board-toolbar-divider", attr: { role: "separator" } });
  const rail = toolbar.createDiv({ cls: "infinite-board-instrument-rail", attr: { "aria-label": "\u753B\u7B14\u4E0E\u6A61\u76AE" } });
  for (const tool of ["ballpoint", "pen", "highlighter", "laser", "eraser"]) addToolButton(rail, tool);
  if (import_obsidian13.Platform.isPhone) bindPhoneToolbarSwipe(toolbar, rail, signal);
  const palette = toolbar.createDiv({ cls: "infinite-board-toolbar-palette", attr: { "aria-label": "\u753B\u7B14\u989C\u8272" } });
  for (const color2 of TOOLBAR_PRESET_COLORS) {
    const button = palette.createEl("button", {
      cls: "infinite-board-toolbar-swatch",
      attr: { type: "button", "aria-label": `\u9009\u62E9\u989C\u8272 ${color2}`, "data-color": color2 }
    });
    button.style.setProperty("--infinite-board-swatch-color", color2);
    button.createSpan({ cls: "infinite-board-swatch-fill", attr: { "aria-hidden": "true" } });
    button.addEventListener("click", () => actions.selectColor(color2), { signal });
  }
  const more = palette.createEl("button", {
    cls: "infinite-board-toolbar-swatch infinite-board-more-colors",
    attr: { type: "button", "aria-label": "\u66F4\u591A\u989C\u8272", title: "\u66F4\u591A\u989C\u8272" }
  });
  const rainbow = more.createSpan({ cls: "infinite-board-swatch-fill", attr: { "aria-hidden": "true" } });
  rainbow.createSpan({ cls: "infinite-board-more-colors-core" });
  more.addEventListener("click", actions.openMoreColors, { signal });
  let drag = null;
  let suppressClick = false;
  let clickTimer = 0;
  rail.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || rail.scrollWidth <= rail.clientWidth) return;
    drag = { pointerId: event.pointerId, startX: event.clientX, startScroll: rail.scrollLeft, moved: false };
  }, { signal });
  rail.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(distance) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      rail.setPointerCapture(event.pointerId);
      rail.addClass("is-dragging");
    }
    rail.scrollLeft = drag.startScroll - distance;
  }, { signal });
  const finish = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) {
      suppressClick = true;
      window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => {
        suppressClick = false;
      }, 80);
    }
    drag = null;
    rail.removeClass("is-dragging");
  };
  rail.addEventListener("pointerup", finish, { signal });
  rail.addEventListener("pointercancel", finish, { signal });
  rail.addEventListener("lostpointercapture", finish, { signal });
  rail.addEventListener("click", (event) => {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  rail.addEventListener("wheel", (event) => {
    if (rail.scrollWidth <= rail.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const previous = rail.scrollLeft;
    rail.scrollLeft += event.deltaY;
    if (rail.scrollLeft !== previous) event.preventDefault();
  }, { passive: false, signal });
  const collapseLabel = "\u6536\u8D77\u521B\u4F5C\u5DE5\u5177\u680F";
  const toggle = toolbar.createEl("button", {
    cls: "infinite-board-tool infinite-board-action infinite-board-toolbar-toggle",
    attr: { type: "button", "aria-label": collapseLabel, title: collapseLabel, "aria-expanded": "true" }
  });
  (0, import_obsidian13.setIcon)(toggle, "chevron-down");
  toggle.addEventListener("click", () => {
    const collapsed = toolbar.classList.toggle("is-collapsed");
    (0, import_obsidian13.setIcon)(toggle, collapsed ? "pen-line" : "chevron-down");
    const label = collapsed ? "\u5C55\u5F00\u5DE5\u5177\u680F" : collapseLabel;
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("title", label);
    toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (collapsed) actions.collapse();
  }, { signal });
  return {
    toolbar,
    palette,
    dispose: () => {
      controller.abort();
      window.clearTimeout(clickTimer);
      drag = null;
    }
  };
  function addToolButton(container, tool) {
    const definition = TOOL_DEFINITIONS.find((candidate) => candidate.id === tool);
    if (!definition) return;
    const stationery = tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser" || tool === "eraser";
    const button = container.createEl("button", {
      cls: stationery ? `infinite-board-tool infinite-board-stationery infinite-board-stationery-${tool}` : "infinite-board-tool infinite-board-navigation-tool",
      attr: { type: "button", "aria-label": definition.label, title: isConfigurableTool(tool) ? `${definition.label} \xB7 \u518D\u6B21\u70B9\u51FB\u6253\u5F00\u8BBE\u7F6E` : definition.label, "data-tool": tool }
    });
    if (stationery) buildStationery(button, tool);
    else (0, import_obsidian13.setIcon)(button, definition.icon);
    button.createSpan({ cls: "infinite-board-tool-label", text: definition.label });
    button.addEventListener("click", () => actions.selectTool(tool), { signal });
  }
}
function buildStationery(button, tool) {
  const object = button.createSpan({ cls: "infinite-board-stationery-object", attr: { "aria-hidden": "true" } });
  if (tool === "ballpoint") {
    object.createSpan({ cls: "infinite-board-stationery-tip" });
    object.createSpan({ cls: "infinite-board-stationery-cone" });
  } else if (tool === "pen") {
    const nib = object.createSpan({ cls: "infinite-board-stationery-nib" });
    nib.createSpan({ cls: "infinite-board-stationery-nib-slit" });
    nib.createSpan({ cls: "infinite-board-stationery-nib-hole" });
    object.createSpan({ cls: "infinite-board-stationery-neck" });
  } else if (tool === "highlighter") {
    object.createSpan({ cls: "infinite-board-stationery-chisel" });
    object.createSpan({ cls: "infinite-board-stationery-shoulder" });
  } else if (tool === "laser") {
    const lens = object.createSpan({ cls: "infinite-board-stationery-lens" });
    lens.createSpan({ cls: "infinite-board-stationery-lens-core" });
    object.createSpan({ cls: "infinite-board-stationery-switch" });
  } else {
    object.createSpan({ cls: "infinite-board-stationery-rubber" });
    object.createSpan({ cls: "infinite-board-stationery-ferrule" });
  }
  object.createSpan({ cls: "infinite-board-stationery-body" });
}

// src/ui/board-menu-panel.ts
var import_obsidian14 = require("obsidian");
var TONE_ORDER = ["classic", "warm", "pure"];
var BoardMenuPanel = class {
  constructor(container, settings, actions) {
    this.container = container;
    this.settings = settings;
    this.actions = actions;
    this.listenerController = null;
  }
  dispose() {
    var _a;
    (_a = this.listenerController) == null ? void 0 : _a.abort();
    this.listenerController = null;
  }
  render() {
    var _a;
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "\u753B\u677F\u4E0E\u7EB8\u5F20" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u753B\u677F\u4E0E\u7EB8\u5F20\u83DC\u5355", title: "\u5173\u95ED" }
    });
    (0, import_obsidian14.setIcon)(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u7EB8\u5F20\u80CC\u666F" });
    const paperCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });
    const activeTone = (_a = PAPER_TONES[this.settings.paper.tone]) != null ? _a : PAPER_TONES.classic;
    const patternGrid = paperCard.createDiv({
      cls: "infinite-board-paper-grid",
      attr: { role: "group", "aria-label": "\u7EB8\u5F20\u7EB9\u8DEF" }
    });
    for (const pattern of PAPER_PATTERN_ORDER) {
      const selected = this.settings.paper.pattern === pattern;
      const label = PAPER_PATTERNS[pattern];
      const card = patternGrid.createEl("button", {
        cls: `infinite-board-paper-card${selected ? " is-active" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `\u7EB8\u5F20\u7EB9\u8DEF\uFF1A${label}`,
          "data-paper-pattern": pattern
        }
      });
      const thumb = card.createSpan({
        cls: `infinite-board-paper-thumb is-${pattern}`,
        attr: { "aria-hidden": "true" }
      });
      thumb.style.setProperty("--paper-preview-bg", activeTone.bg);
      thumb.style.setProperty("--paper-preview-line", activeTone.line);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }
    paperCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    const toneRow = paperCard.createDiv({
      cls: "infinite-board-tone-row",
      attr: { role: "group", "aria-label": "\u7EB8\u5F20\u5E95\u8272" }
    });
    for (const tone of TONE_ORDER) {
      const meta = PAPER_TONES[tone];
      const selected = this.settings.paper.tone === tone;
      const chip = toneRow.createEl("button", {
        cls: `infinite-board-tone-chip${selected ? " is-active" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `\u7EB8\u5F20\u5E95\u8272\uFF1A${meta.label}`,
          "data-paper-tone": tone
        }
      });
      const dot = chip.createSpan({ cls: "infinite-board-tone-dot", attr: { "aria-hidden": "true" } });
      dot.style.setProperty("--tone-dot-bg", meta.bg);
      chip.createSpan({ text: meta.label });
      chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
    }
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u4E66\u5199\u8F85\u52A9" });
    const assistCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const shapeOn = this.settings.holdToShape;
    const toggle = assistCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${shapeOn ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": shapeOn ? "true" : "false",
        "aria-label": "\u505C\u987F\u81EA\u52A8\u62C9\u76F4"
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    (0, import_obsidian14.setIcon)(toggleIcon, "sparkles");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: "\u505C\u987F\u81EA\u52A8\u62C9\u76F4" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-desc", text: "\u753B\u7EBF\u3001\u5706\u6216\u77E9\u5F62\u505C\u987F\u81EA\u52A8\u89C4\u6574" });
    const iosSwitch = toggle.createSpan({
      cls: `infinite-board-ios-switch${shapeOn ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    toggle.addEventListener("click", () => this.actions.toggleHoldToShape(), { signal });
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u753B\u677F\u5DE5\u5177" });
    const toolsCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const items = [
      { icon: "download", label: "\u5BFC\u51FA\u753B\u677F\uFF08PNG / PDF\uFF09", action: () => this.actions.openExport() },
      { icon: "image", label: "\u753B\u677F\u5065\u5EB7\u4E0E\u9644\u4EF6\u7BA1\u7406", action: () => this.actions.openHealth() },
      { icon: "archive", label: "\u5B8C\u6574\u5907\u4EFD\u5F53\u524D\u753B\u677F", action: () => this.actions.createBackup() },
      { icon: "help-circle", label: "\u624B\u5199\u4F7F\u7528\u6307\u5357", action: () => this.actions.openWelcomeGuide() }
    ];
    items.forEach((item, index) => {
      if (index > 0) toolsCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });
      const button = toolsCard.createEl("button", {
        cls: "infinite-board-freeform-row",
        attr: { type: "button", "aria-label": item.label }
      });
      const iconEl = button.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
      (0, import_obsidian14.setIcon)(iconEl, item.icon);
      button.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: item.label });
      const chevron = button.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      (0, import_obsidian14.setIcon)(chevron, "chevron-right");
      button.addEventListener("click", item.action, { signal });
    });
    const feedbackCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-feedback-card" });
    const footer = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": `\u590D\u5236\u53CD\u9988\u90AE\u7BB1 ${FEEDBACK_EMAIL}` }
    });
    const mailIcon = footer.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    (0, import_obsidian14.setIcon)(mailIcon, "mail");
    footer.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: "\u610F\u89C1\u53CD\u9988" });
    footer.createSpan({ cls: "infinite-board-freeform-value", text: FEEDBACK_EMAIL });
    footer.addEventListener("click", () => this.actions.copyFeedbackEmail(), { signal });
  }
};

// src/view/board-ui-builder.ts
function buildBoardUi(host) {
  host.uiEvents.unload();
  host.uiEvents.load();
  host.clearHeaderActions();
  host.disposePreviousUi();
  host.contentEl.empty();
  host.contentEl.addClass("infinite-board-view");
  host.contentEl.toggleClass("is-desktop", import_obsidian15.Platform.isDesktop);
  host.contentEl.toggleClass("is-phone", import_obsidian15.Platform.isPhone);
  host.contentEl.toggleClass("is-tablet", import_obsidian15.Platform.isTablet);
  host.addHeaderAction("sliders-horizontal", "\u753B\u677F\u4E0E\u7EB8\u5F20", () => host.toggleBoardMenu());
  host.addHeaderAction("maximize", "\u9002\u5408\u5185\u5BB9", () => host.fitContent());
  host.addHeaderAction("image-plus", "\u63D2\u5165\u56FE\u7247", () => host.openImagePicker());
  host.addHeaderAction("redo-2", "\u91CD\u505A", () => host.redo());
  host.addHeaderAction("undo-2", "\u64A4\u9500", () => host.undo());
  let brushPanel;
  let brushPanelView;
  let boardMenuEl;
  let boardMenuView;
  const toolbarUi = createCreativeToolbar(host.contentEl, {
    selectTool: (tool) => {
      if (host.getTool() === tool && isConfigurableTool(tool)) host.toggleBrushPanel(false);
      else host.setTool(tool);
    },
    selectColor: (color2) => host.applyToolbarColor(color2, "preset"),
    openMoreColors: () => {
      if (!isColorTool(host.getTool())) return;
      host.hideBoardMenu();
      host.setBrushPanelColorOnly(true);
      brushPanel.hidden = false;
      host.renderBrushPanel();
      host.updateToolButtons();
    },
    collapse: () => {
      brushPanel.hidden = true;
      brushPanelView.dispose();
      host.updateToolButtons();
    }
  });
  const zoomPillEl = host.contentEl.createDiv({
    cls: "infinite-board-zoom-pill",
    attr: { role: "group", "aria-label": "\u753B\u5E03\u7F29\u653E" }
  });
  host.uiEvents.registerDomEvent(zoomPillEl, "pointerdown", (event) => event.stopPropagation());
  host.uiEvents.registerDomEvent(zoomPillEl, "touchstart", (event) => event.stopPropagation(), { passive: true });
  const zoomOutBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn",
    attr: { type: "button", "aria-label": "\u7F29\u5C0F\u753B\u5E03", title: "\u7F29\u5C0F\u753B\u5E03" }
  });
  (0, import_obsidian15.setIcon)(zoomOutBtn, "minus");
  host.uiEvents.registerDomEvent(zoomOutBtn, "click", () => host.zoomByStep(1 / 1.25));
  const zoomLabelEl = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-value",
    attr: { type: "button", "aria-label": "\u9002\u5408\u5185\u5BB9", title: "\u70B9\u51FB\u9002\u5408\u5185\u5BB9" },
    text: `${Math.round(host.getZoom() * 100)}%`
  });
  host.uiEvents.registerDomEvent(zoomLabelEl, "click", () => host.fitContent());
  const zoomInBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn",
    attr: { type: "button", "aria-label": "\u653E\u5927\u753B\u5E03", title: "\u653E\u5927\u753B\u5E03" }
  });
  (0, import_obsidian15.setIcon)(zoomInBtn, "plus");
  host.uiEvents.registerDomEvent(zoomInBtn, "click", () => host.zoomByStep(1.25));
  const statusEl = host.contentEl.createDiv({ cls: "infinite-board-save-status" });
  statusEl.setAttribute("role", "button");
  statusEl.setAttribute("tabindex", "0");
  statusEl.setAttribute("aria-label", "\u4FDD\u5B58\u72B6\u6001\uFF1B\u8FDE\u7EED\u5FEB\u901F\u70B9\u51FB\u4E94\u6B21\u6253\u5F00\u8F93\u5165\u8BCA\u65AD");
  host.uiEvents.registerDomEvent(statusEl, "click", () => host.handleSaveStatusClick());
  host.uiEvents.registerDomEvent(statusEl, "keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      host.openSaveRecovery();
    }
  });
  const diagnosticsEl = host.contentEl.createDiv({ cls: "infinite-board-diagnostics" });
  diagnosticsEl.hidden = true;
  brushPanel = host.contentEl.createDiv({ cls: "infinite-board-brush-panel" });
  brushPanel.hidden = true;
  brushPanelView = new BrushSettingsPanel(brushPanel, host.settings, {
    close: () => {
      brushPanel.hidden = true;
      host.setBrushPanelColorOnly(false);
      brushPanelView.dispose();
      host.updateToolButtons();
    },
    updateButtons: () => host.updateToolButtons(),
    saveSettings: () => host.saveSettings(),
    scheduleRender: () => host.scheduleRender(),
    colorSource: (tool, color2) => host.colorSource(tool, color2),
    setMoreColor: (tool) => host.setMoreColor(tool)
  });
  boardMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu",
    attr: { role: "dialog", "aria-label": "\u753B\u677F\u4E0E\u7EB8\u5F20" }
  });
  boardMenuEl.hidden = true;
  boardMenuView = new BoardMenuPanel(boardMenuEl, host.settings, {
    close: () => host.hideBoardMenu(),
    setPaperPattern: (pattern) => {
      host.settings.paper.pattern = pattern;
      host.saveSettings();
      host.refreshOpenViews();
      boardMenuView.render();
    },
    setPaperTone: (tone) => {
      host.settings.paper.tone = tone;
      host.saveSettings();
      host.refreshOpenViews();
      boardMenuView.render();
    },
    toggleHoldToShape: () => {
      host.settings.holdToShape = !host.settings.holdToShape;
      host.saveSettings();
      boardMenuView.render();
    },
    openExport: () => {
      host.hideBoardMenu();
      host.openExportModal();
    },
    openHealth: () => {
      host.hideBoardMenu();
      void host.inspectAndRecoverImages();
    },
    createBackup: () => {
      host.hideBoardMenu();
      void host.createCompleteBackup();
    },
    openWelcomeGuide: () => {
      host.hideBoardMenu();
      host.openWelcomeGuide();
    },
    copyFeedbackEmail: () => {
      var _a;
      void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(FEEDBACK_EMAIL).then(
        () => new import_obsidian15.Notice(`\u5DF2\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 2800),
        () => new import_obsidian15.Notice(`\u8BF7\u624B\u52A8\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 4e3)
      ));
    }
  });
  host.uiEvents.registerDomEvent(host.contentEl, "pointerdown", (event) => {
    if (!boardMenuEl.hidden && event.target instanceof Node && !boardMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action") : null;
      if (!target) host.hideBoardMenu();
    }
  });
  const imageInput = host.contentEl.createEl("input", {
    cls: "infinite-board-file-input",
    attr: { type: "file", accept: "image/*", multiple: "", "aria-label": "\u9009\u62E9\u56FE\u7247" }
  });
  host.uiEvents.registerDomEvent(imageInput, "change", () => {
    var _a;
    const files = Array.from((_a = imageInput.files) != null ? _a : []);
    imageInput.value = "";
    if (files.length) void host.importImages(files);
  });
  host.registerHostScribbleGuard();
  const canvas = host.createDrawingCanvas();
  const dismissSettings = () => {
    if (!host.isCanvasPasteMenuHidden()) host.hideCanvasPasteMenu();
    if (boardMenuEl && !boardMenuEl.hidden) host.hideBoardMenu();
    if (brushPanel.hidden) return;
    brushPanel.hidden = true;
    host.setBrushPanelColorOnly(false);
    brushPanelView.dispose();
    host.updateToolButtons();
  };
  host.uiEvents.registerDomEvent(canvas, "pointerdown", dismissSettings, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(canvas, "touchstart", dismissSettings, { passive: true });
  if (import_obsidian15.Platform.isPhone) {
    host.uiEvents.register(bindPhoneGestures(canvas, (points, moving) => {
      if (!host.isEditingAllowed()) return;
      if (points.length >= 2) host.cancelCanvasLongPress();
      if (host.isPenActive()) return;
      if (host.isPhoneFingerActive()) {
        if (points.length < 2) return;
        host.cancelPhoneFingerInput();
      }
      const touchPointers = host.getTouchPointers();
      const sameContacts = points.length === touchPointers.size && points.every((point) => touchPointers.has(point.id));
      touchPointers.clear();
      for (const point of points) touchPointers.set(point.id, { x: point.x, y: point.y });
      if (moving && sameContacts) host.updateTouchGesture();
      else host.resetTouchGesture();
    }, (event) => {
      host.onPhoneFingerPointer(event);
    }));
  }
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Canvas 2D is unavailable");
  host.uiEvents.registerDomEvent(canvas, "pointerleave", () => {
    if (host.getDrawingPointer() === null) {
      host.clearEraserPreview();
      host.scheduleRender();
    }
  });
  host.uiEvents.registerDomEvent(canvas, "pointerdown", (event) => {
    if (!host.isEditingAllowed()) return;
    if (host.hasCanvasPasteProxy()) host.releaseCanvasPasteProxy();
    host.beginCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerDown(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointermove", (event) => {
    if (!host.isEditingAllowed()) return;
    host.updateCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerMove(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointerup", (event) => {
    if (!host.isEditingAllowed()) return;
    host.finishCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerUp(event, "up");
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointercancel", (event) => {
    if (!host.isEditingAllowed()) return;
    host.cancelCanvasLongPress(event.pointerId);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerUp(event, "cancel");
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "lostpointercapture", (event) => {
    if (host.usesCanvasPointerInput()) host.onLostPointerCapture(event);
  });
  host.uiEvents.registerDomEvent(canvas, "wheel", (event) => host.onWheel(event), { passive: false });
  if (host.hasInputFrame()) {
    host.registerInputDocumentDropTarget(canvas.ownerDocument);
    host.registerImageDropTarget(host.contentEl);
  } else {
    host.registerImageDropTarget(canvas);
  }
  host.uiEvents.registerDomEvent(canvas, "contextmenu", (event) => {
    host.handleContextMenu(event);
  });
  host.uiEvents.registerDomEvent(canvas, "keydown", (event) => host.onKeyDown(event));
  host.uiEvents.registerDomEvent(canvas, "paste", (event) => void host.onPaste(event));
  const resizeObserver = new ResizeObserver(() => host.resizeCanvas());
  resizeObserver.observe(host.contentEl);
  return {
    toolbarUi,
    toolbar: toolbarUi.toolbar,
    palette: toolbarUi.palette,
    zoomPillEl,
    zoomLabelEl,
    statusEl,
    diagnosticsEl,
    brushPanel,
    brushPanelView,
    boardMenuEl,
    boardMenuView,
    imageInput,
    canvas,
    context,
    resizeObserver
  };
}

// src/platform/canvas-resize.ts
function persistedCameraResizeDelta(previous, next, persistenceReady) {
  if (!previous || !persistenceReady) return null;
  const x = (next.width - previous.width) / 2;
  const y = (next.height - previous.height) / 2;
  return x === 0 && y === 0 ? null : { x, y };
}

// src/view/board-viewport-controller.ts
var BoardViewportController = class {
  constructor(host) {
    this.host = host;
    this.lastCanvasCssWidth = 0;
    this.lastCanvasCssHeight = 0;
    this.resizeCameraPersistenceReady = false;
    this.resizePersistenceFrame = 0;
    this.cameraInteracting = false;
    this.cameraSettleTimer = 0;
    this.lastZoomPercent = -1;
    this.lastTouchCenter = null;
    this.lastPinchDistance = 0;
  }
  attachZoomPill(pillEl, labelEl) {
    this.zoomPillEl = pillEl;
    this.zoomLabelEl = labelEl;
    this.lastZoomPercent = Math.round(this.host.getData().camera.zoom * 100);
  }
  updateZoomPill() {
    if (!this.zoomLabelEl) return;
    const percent = Math.round(this.host.getData().camera.zoom * 100);
    if (percent === this.lastZoomPercent) return;
    this.lastZoomPercent = percent;
    this.zoomLabelEl.textContent = `${percent}%`;
  }
  zoomAt(screen2, factor) {
    const camera = this.host.getData().camera;
    const oldZoom = camera.zoom;
    const newZoom = Math.min(8, Math.max(0.1, oldZoom * factor));
    const worldX = (screen2.x - camera.x) / oldZoom;
    const worldY = (screen2.y - camera.y) / oldZoom;
    camera.zoom = newZoom;
    camera.x = screen2.x - worldX * newZoom;
    camera.y = screen2.y - worldY * newZoom;
  }
  zoomByStep(factor) {
    const canvas = this.host.getCanvas();
    if (!this.host.isEditingAllowed() || !canvas) return;
    this.zoomAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, factor);
    this.markCameraInteracting();
    this.host.markDirty(false);
    this.host.scheduleSave(2500);
    this.host.scheduleRender();
  }
  fitContent() {
    const canvas = this.host.getCanvas();
    if (!this.host.isEditingAllowed() || !canvas) return;
    const data = this.host.getData();
    const bounds = unionBounds(data.elements);
    if (!bounds) {
      data.camera = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2, zoom: 1 };
    } else {
      const padding = 80;
      const width = Math.max(1, bounds.maxX - bounds.minX);
      const height = Math.max(1, bounds.maxY - bounds.minY);
      const zoom = Math.min(3, Math.max(0.1, Math.min((canvas.clientWidth - padding * 2) / width, (canvas.clientHeight - padding * 2) / height)));
      data.camera.zoom = zoom;
      data.camera.x = canvas.clientWidth / 2 - (bounds.minX + width / 2) * zoom;
      data.camera.y = canvas.clientHeight / 2 - (bounds.minY + height / 2) * zoom;
    }
    this.host.queueSave();
    this.host.scheduleRender();
  }
  markCameraInteracting() {
    this.cameraInteracting = true;
    window.clearTimeout(this.cameraSettleTimer);
    this.cameraSettleTimer = window.setTimeout(() => {
      this.cameraSettleTimer = 0;
      this.cameraInteracting = false;
      this.host.invalidateSceneCache();
      this.host.scheduleRender();
    }, 110);
  }
  viewportBounds(padding = 80) {
    const canvas = this.host.getCanvas();
    const camera = this.host.getData().camera;
    return {
      minX: (-camera.x - padding) / camera.zoom,
      minY: (-camera.y - padding) / camera.zoom,
      maxX: (canvas.clientWidth - camera.x + padding) / camera.zoom,
      maxY: (canvas.clientHeight - camera.y + padding) / camera.zoom
    };
  }
  resizeCanvas() {
    const canvas = this.host.getCanvas();
    if (!(canvas == null ? void 0 : canvas.isConnected)) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      const delta = persistedCameraResizeDelta(
        this.lastCanvasCssWidth > 0 && this.lastCanvasCssHeight > 0 ? { width: this.lastCanvasCssWidth, height: this.lastCanvasCssHeight } : null,
        { width: rect.width, height: rect.height },
        this.resizeCameraPersistenceReady
      );
      if (delta && this.host.isEditingAllowed()) {
        const camera = this.host.getData().camera;
        camera.x += delta.x;
        camera.y += delta.y;
        this.host.queueSave();
      }
      canvas.width = width;
      canvas.height = height;
    }
    this.lastCanvasCssWidth = rect.width;
    this.lastCanvasCssHeight = rect.height;
    this.host.scheduleDiagnostics();
    this.host.scheduleRender();
  }
  scheduleResizePersistenceReady() {
    this.resizePersistenceFrame = window.requestAnimationFrame(() => {
      this.resizePersistenceFrame = window.requestAnimationFrame(() => {
        this.resizePersistenceFrame = 0;
        this.resizeCameraPersistenceReady = true;
      });
    });
  }
  onWheel(event) {
    if (!this.host.isEditingAllowed()) return;
    event.preventDefault();
    const point = this.eventPoint(event);
    const camera = this.host.getData().camera;
    if (event.ctrlKey || event.metaKey) {
      this.zoomAt(point, Math.exp(-event.deltaY * 0.01));
    } else {
      camera.x -= event.deltaX;
      camera.y -= event.deltaY;
    }
    this.markCameraInteracting();
    this.host.markDirty(false);
    this.host.scheduleSave(2500);
    this.host.scheduleRender();
  }
  resetTouchGesture(touchPointers) {
    const values = [...touchPointers.values()];
    this.lastTouchCenter = values.length ? this.center(values) : null;
    this.lastPinchDistance = values.length >= 2 ? this.distance(values[0], values[1]) : 0;
  }
  updateTouchGesture(touchPointers) {
    const values = [...touchPointers.values()];
    if (!values.length) return;
    const center = this.center(values);
    const camera = this.host.getData().camera;
    if (values.length >= 2 && this.lastPinchDistance > 0) {
      if (this.lastTouchCenter) {
        camera.x += center.x - this.lastTouchCenter.x;
        camera.y += center.y - this.lastTouchCenter.y;
      }
      const dist2 = this.distance(values[0], values[1]);
      this.zoomAt(center, dist2 / this.lastPinchDistance);
      this.lastPinchDistance = dist2;
    } else if (this.lastTouchCenter) {
      camera.x += center.x - this.lastTouchCenter.x;
      camera.y += center.y - this.lastTouchCenter.y;
    }
    this.lastTouchCenter = center;
    this.markCameraInteracting();
    this.host.markDirty(false);
    this.host.scheduleRender();
  }
  eventPoint(event) {
    const rect = this.host.getCanvas().getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  screenToWorld(point) {
    const camera = this.host.getData().camera;
    return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
  }
  center(points) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length
    };
  }
  distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  reset(clearCssSize = true) {
    window.clearTimeout(this.cameraSettleTimer);
    this.cameraSettleTimer = 0;
    this.cameraInteracting = false;
    if (this.resizePersistenceFrame) window.cancelAnimationFrame(this.resizePersistenceFrame);
    this.resizePersistenceFrame = 0;
    this.resizeCameraPersistenceReady = false;
    if (clearCssSize) this.lastCanvasCssWidth = this.lastCanvasCssHeight = 0;
    this.lastTouchCenter = null;
    this.lastPinchDistance = 0;
  }
};

// src/platform/input-flight-recorder.ts
var InputFlightRecorder = class {
  constructor(limit = 2e3) {
    this.limit = limit;
    this.entries = [];
    this.nextIndex = 0;
    this.sequence = 0;
    this.startedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  record(at, event, details, state) {
    const entry = { sequence: ++this.sequence, at, event, details, state };
    if (this.entries.length < this.limit) {
      this.entries.push(entry);
      return;
    }
    this.entries[this.nextIndex] = entry;
    this.nextIndex = (this.nextIndex + 1) % this.limit;
  }
  reset() {
    this.entries = [];
    this.sequence = 0;
    this.nextIndex = 0;
    this.startedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  report(context) {
    const header = Object.entries(context).map(([key, value]) => `${key}: ${value}`).join("\n");
    const ordered = this.entries.length < this.limit || this.nextIndex === 0 ? this.entries : this.entries.slice(this.nextIndex).concat(this.entries.slice(0, this.nextIndex));
    const events = ordered.map(
      (entry) => `${entry.sequence.toString().padStart(4, "0")} t=${entry.at.toFixed(1)}ms ${entry.event} | ${entry.details} | ${entry.state}`
    ).join("\n");
    return ["Infinite Board input diagnostic", `startedAt: ${this.startedAt}`, header, "", events || "(no events)"].join("\n");
  }
  get size() {
    return this.entries.length;
  }
};

// src/platform/input-tool-metrics.ts
var TRACKED_TOOLS = ["pen", "ballpoint", "highlighter", "laser"];
function emptyMetric() {
  return { starts: 0, completions: 0, pointerStarts: 0, touchStarts: 0, pointerMoveRecoveries: 0, stylusTouchFallbacks: 0 };
}
function isTrackedInputTool(tool) {
  return tool === "pen" || tool === "ballpoint" || tool === "highlighter" || tool === "laser";
}
var InputToolMetrics = class {
  constructor() {
    this.metrics = this.createMetrics();
  }
  recordStart(tool, source) {
    if (!isTrackedInputTool(tool)) return null;
    const metric = this.metrics[tool];
    metric.starts += 1;
    if (source === "pointer") metric.pointerStarts += 1;
    else metric.touchStarts += 1;
    return tool;
  }
  recordCompletion(tool) {
    if (tool) this.metrics[tool].completions += 1;
  }
  recordRecovery(tool, kind) {
    if (!isTrackedInputTool(tool)) return;
    if (kind === "pointer-move") this.metrics[tool].pointerMoveRecoveries += 1;
    else this.metrics[tool].stylusTouchFallbacks += 1;
  }
  reset() {
    this.metrics = this.createMetrics();
  }
  snapshot() {
    return {
      pen: { ...this.metrics.pen },
      ballpoint: { ...this.metrics.ballpoint },
      highlighter: { ...this.metrics.highlighter },
      laser: { ...this.metrics.laser }
    };
  }
  compactSummary() {
    const labels = { pen: "\u94A2", ballpoint: "\u5706", highlighter: "\u8367", laser: "\u6FC0" };
    return TRACKED_TOOLS.map((tool) => `${labels[tool]} ${this.metrics[tool].starts}/${this.metrics[tool].completions}`).join(" \xB7 ");
  }
  reportSummary() {
    return TRACKED_TOOLS.map((tool) => {
      const metric = this.metrics[tool];
      return `${tool}[start=${metric.starts},complete=${metric.completions},pointer=${metric.pointerStarts},touch=${metric.touchStarts},moveRecovery=${metric.pointerMoveRecoveries},touchFallback=${metric.stylusTouchFallbacks}]`;
    }).join("; ");
  }
  createMetrics() {
    return { pen: emptyMetric(), ballpoint: emptyMetric(), highlighter: emptyMetric(), laser: emptyMetric() };
  }
};

// src/ui/rapid-tap-sequence.ts
var RapidTapSequence = class {
  constructor(requiredTaps = 5, windowMs = 1500) {
    this.requiredTaps = requiredTaps;
    this.windowMs = windowMs;
    this.taps = [];
  }
  register(timestamp) {
    this.taps = this.taps.filter((tap) => timestamp - tap <= this.windowMs);
    this.taps.push(timestamp);
    if (this.taps.length < this.requiredTaps) return false;
    this.reset();
    return true;
  }
  reset() {
    this.taps = [];
  }
};

// src/view/input-diagnostics-tracker.ts
var InputDiagnosticsTracker = class {
  constructor(host) {
    this.host = host;
    this.panel = null;
    this.statusTaps = new RapidTapSequence(5, 1500);
    this.diagnosticsVisible = false;
    this.diagnosticTimer = 0;
    this.lastDiagnosticUpdate = 0;
    this.lastInputType = "\u5C1A\u672A\u68C0\u6D4B";
    this.pencilDetected = false;
    this.lastPressure = 0;
    this.sampleRate = 0;
    this.lastSampleTime = 0;
    this.coalescedSamples = 0;
    this.lastOutlinePointCount = 0;
    this.recentPointerEvents = [];
    this.penPointerStarts = 0;
    this.stylusTouchStarts = 0;
    this.stylusHandoffs = 0;
    this.pointerFallbackStrokes = 0;
    this.orphanedStylusRecoveries = 0;
    this.maxEventLoopDelay = 0;
    this.lastSaveDuration = 0;
    this.maxSaveDuration = 0;
    this.inputDocumentScrolls = 0;
    this.hostDocumentScrolls = 0;
    this.hostDocumentPenStarts = 0;
    this.scribbleTouchCancels = 0;
    this.recoveredPointerStarts = 0;
    this.stylusTouchFallbackStarts = 0;
    this.presentationRecoveryFrames = 0;
    this.lastHitTarget = "--";
    this.inputTrace = new InputFlightRecorder();
    this.inputToolMetrics = new InputToolMetrics();
    this.activeDiagnosticTool = null;
    this.lastTracedMoveAt = 0;
  }
  buildPanel(containerEl, uiEvents) {
    this.panel = new BoardDiagnosticsPanel(containerEl, this.host.app, {
      hide: () => this.hide(containerEl),
      reset: () => this.reset(),
      toggleInputMode: () => this.host.toggleIosInputMode(),
      getSnapshot: () => {
        var _a, _b, _c, _d;
        const canvas = this.host.getCanvas();
        const rect = canvas == null ? void 0 : canvas.getBoundingClientRect();
        const elements = this.host.getData().elements;
        const totalPoints = elements.reduce((sum, element) => sum + (element.type === "stroke" ? element.points.length : 0), 0);
        return {
          manifestVersion: this.host.getManifestVersion(),
          useIosTouchEvents: this.host.getUseIosTouchEvents(),
          iosInputMode: this.host.getIosInputMode(),
          iosStylusTouchConfirmed: this.host.getIosStylusTouchConfirmed(),
          hasInputFrame: this.host.hasInputFrame(),
          pencilDetected: this.pencilDetected,
          lastInputType: this.lastInputType,
          lastPressure: this.lastPressure,
          sampleRate: this.sampleRate,
          coalescedSamples: this.coalescedSamples,
          currentStrokePoints: (_b = (_a = this.host.getCurrentStroke()) == null ? void 0 : _a.points.length) != null ? _b : 0,
          lastOutlinePointCount: this.lastOutlinePointCount,
          touchPointerCount: this.host.getTouchPointerCount(),
          penPointerStarts: this.penPointerStarts,
          stylusTouchStarts: this.stylusTouchStarts,
          stylusHandoffs: this.stylusHandoffs,
          pointerFallbackStrokes: this.pointerFallbackStrokes,
          orphanedStylusRecoveries: this.orphanedStylusRecoveries,
          activeInputSource: this.host.getActiveInputSource(),
          stylusTouchId: this.host.getStylusTouchId(),
          maxEventLoopDelay: this.maxEventLoopDelay,
          lastSaveDuration: this.lastSaveDuration,
          maxSaveDuration: this.maxSaveDuration,
          inputDocumentScrolls: this.inputDocumentScrolls,
          hostDocumentScrolls: this.hostDocumentScrolls,
          hostDocumentPenStarts: this.hostDocumentPenStarts,
          scribbleTouchCancels: this.scribbleTouchCancels,
          recoveredPointerStarts: this.recoveredPointerStarts,
          stylusTouchFallbackStarts: this.stylusTouchFallbackStarts,
          presentationRecoveryFrames: this.presentationRecoveryFrames,
          lastHitTarget: this.lastHitTarget,
          viewport: rect ? `${Math.round(rect.width)} \xD7 ${Math.round(rect.height)}` : "--",
          clientSize: `${(_c = canvas == null ? void 0 : canvas.clientWidth) != null ? _c : 0}x${(_d = canvas == null ? void 0 : canvas.clientHeight) != null ? _d : 0}`,
          totalElements: elements.length,
          totalPoints,
          renderMetrics: this.host.getSceneRenderer().metricsSnapshot(),
          recentPointerEvents: this.recentPointerEvents,
          historyUsage: this.host.getHistory().usage,
          imageCache: this.host.getBoardAssets().cacheStats,
          health: this.host.getBoardHealth(),
          inputTrace: this.inputTrace,
          inputToolMetrics: this.inputToolMetrics
        };
      }
    });
    this.panel.build(uiEvents);
  }
  toggle(containerEl) {
    this.setVisible(containerEl, !this.diagnosticsVisible);
  }
  setVisible(containerEl, visible) {
    this.diagnosticsVisible = visible;
    containerEl.hidden = !visible;
    if (visible) this.traceInput("diagnostics-open", "user");
    this.update();
  }
  hide(containerEl) {
    this.setVisible(containerEl, false);
  }
  scheduleUpdate() {
    if (!this.diagnosticsVisible || this.diagnosticTimer) return;
    const delay = Math.max(0, 250 - (performance.now() - this.lastDiagnosticUpdate));
    this.diagnosticTimer = window.setTimeout(() => {
      this.diagnosticTimer = 0;
      this.lastDiagnosticUpdate = performance.now();
      this.update();
    }, delay);
  }
  update() {
    var _a;
    (_a = this.panel) == null ? void 0 : _a.update();
  }
  clearTimer() {
    window.clearTimeout(this.diagnosticTimer);
    this.diagnosticTimer = 0;
  }
  startHeartbeat(registerInterval) {
    let expectedHeartbeat = performance.now() + 250;
    registerInterval(window.setInterval(() => {
      const now = performance.now();
      if (document.visibilityState === "visible") {
        const delay = Math.max(0, now - expectedHeartbeat);
        this.maxEventLoopDelay = Math.max(this.maxEventLoopDelay, delay);
        if (delay >= 120) this.traceInput("event-loop-delay", `${Math.round(delay)}ms`);
        this.scheduleUpdate();
      }
      expectedHeartbeat = now + 250;
    }, 250));
  }
  traceInput(event, details) {
    var _a, _b, _c, _d, _e, _f;
    if (!this.host.getUseIosTouchEvents() && !this.diagnosticsVisible) return;
    const state = [
      `src=${(_a = this.host.getActiveInputSource()) != null ? _a : "idle"}`,
      `touch=${(_b = this.host.getStylusTouchId()) != null ? _b : "-"}`,
      `draw=${(_c = this.host.getDrawingPointer()) != null ? _c : "-"}`,
      `pen=${(_d = this.host.getPenPointer()) != null ? _d : "-"}`,
      `stroke=${(_f = (_e = this.host.getCurrentStroke()) == null ? void 0 : _e.points.length) != null ? _f : 0}`,
      `tool=${this.host.getTool()}`,
      `dirty=${this.host.isDirty() ? 1 : 0}`,
      `saving=${this.host.isSaving() ? 1 : 0}`
    ].join(" ");
    this.inputTrace.record(performance.now(), event, details, state);
    this.scheduleUpdate();
  }
  traceMove(event, details) {
    const now = performance.now();
    if (now - this.lastTracedMoveAt < 200) return;
    this.lastTracedMoveAt = now;
    this.traceInput(event, details);
  }
  pointerDetails(event) {
    var _a;
    const canvas = this.host.getCanvas();
    const phase = event.eventPhase === Event.CAPTURING_PHASE ? "capture" : event.eventPhase === Event.AT_TARGET ? "target" : event.eventPhase === Event.BUBBLING_PHASE ? "bubble" : "none";
    const captured = (canvas == null ? void 0 : canvas.hasPointerCapture(event.pointerId)) ? 1 : 0;
    this.lastHitTarget = formatTraceTarget((_a = canvas == null ? void 0 : canvas.ownerDocument.elementFromPoint(event.clientX, event.clientY)) != null ? _a : null);
    return `id=${event.pointerId} type=${event.pointerType || "unknown"} pressure=${formatTraceNumber(event.pressure, 3)} buttons=${event.buttons} phase=${phase} captured=${captured} target=${formatTraceTarget(event.target)} hit=${this.lastHitTarget} ts=${formatTraceNumber(event.timeStamp, 1)}`;
  }
  touchDetails(event) {
    return formatTouchDetails(event);
  }
  traceNumber(value, digits) {
    return formatTraceNumber(value, digits);
  }
  reset() {
    this.inputTrace.reset();
    this.penPointerStarts = 0;
    this.stylusTouchStarts = 0;
    this.stylusHandoffs = 0;
    this.pointerFallbackStrokes = 0;
    this.orphanedStylusRecoveries = 0;
    this.maxEventLoopDelay = 0;
    this.lastSaveDuration = 0;
    this.maxSaveDuration = 0;
    this.inputDocumentScrolls = 0;
    this.hostDocumentScrolls = 0;
    this.hostDocumentPenStarts = 0;
    this.scribbleTouchCancels = 0;
    this.recoveredPointerStarts = 0;
    this.stylusTouchFallbackStarts = 0;
    this.presentationRecoveryFrames = 0;
    this.host.getSceneRenderer().resetMetrics();
    this.inputToolMetrics.reset();
    this.activeDiagnosticTool = null;
    this.lastHitTarget = "--";
    this.lastTracedMoveAt = 0;
    this.traceInput("diagnostics-reset", "user");
    this.update();
  }
  recordPointerEvent(kind, event) {
    this.recentPointerEvents.push(`${kind} \xB7 ${event.pointerType || "unknown"} #${event.pointerId}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    this.scheduleUpdate();
  }
  recordInput(event, sampleCount = 1, inputType) {
    var _a;
    this.lastInputType = (_a = inputType != null ? inputType : event.pointerType) != null ? _a : "unknown";
    if (this.lastInputType.startsWith("pen")) this.pencilDetected = true;
    this.lastPressure = event.pressure;
    this.coalescedSamples = sampleCount;
    const now = performance.now();
    if (this.lastSampleTime > 0) {
      const elapsed = now - this.lastSampleTime;
      if (elapsed > 0) {
        const instantaneous = Math.min(1e3, Math.round(sampleCount * 1e3 / elapsed));
        this.sampleRate = this.sampleRate === 0 ? instantaneous : Math.round(this.sampleRate * 0.75 + instantaneous * 0.25);
      }
    }
    this.lastSampleTime = now;
    this.scheduleUpdate();
  }
  updateTouchSampleRate(touch, timeStamp) {
    const now = timeStamp;
    if (this.lastSampleTime > 0) {
      const elapsed = now - this.lastSampleTime;
      if (elapsed > 0) {
        const instantaneous = Math.min(1e3, Math.round(1e3 / elapsed));
        this.sampleRate = this.sampleRate === 0 ? instantaneous : Math.round(this.sampleRate * 0.75 + instantaneous * 0.25);
      }
    }
    this.lastSampleTime = now;
    this.lastPressure = touch.force;
    this.coalescedSamples = 1;
  }
};

// src/view/selection-actions.ts
var import_obsidian16 = require("obsidian");

// src/selection/grid-arrange.ts
function arrangeElementsInGrid(elements, selectedIds, options = {}) {
  var _a, _b;
  const candidates = elements.filter((el) => selectedIds.has(el.id) && !el.locked);
  if (candidates.length < 2) return null;
  const gap = (_a = options.gap) != null ? _a : 24;
  const measured = candidates.map((element) => ({
    element,
    bounds: elementBounds(element)
  }));
  let anchorX = Infinity;
  let anchorY = Infinity;
  for (const item of measured) {
    if (item.bounds.minX < anchorX) anchorX = item.bounds.minX;
    if (item.bounds.minY < anchorY) anchorY = item.bounds.minY;
  }
  measured.sort((a, b) => {
    const rowDiff = Math.round((a.bounds.minY - b.bounds.minY) / 48);
    if (rowDiff !== 0) return rowDiff;
    return a.bounds.minX - b.bounds.minX;
  });
  const cols = Math.max(1, (_b = options.columns) != null ? _b : Math.ceil(Math.sqrt(measured.length)));
  const before = measured.map((item) => item.element);
  const after = [];
  let cursorY = anchorY;
  for (let rowStart = 0; rowStart < measured.length; rowStart += cols) {
    const row = measured.slice(rowStart, rowStart + cols);
    let cursorX = anchorX;
    let rowHeight = 0;
    for (const item of row) {
      const width = item.bounds.maxX - item.bounds.minX;
      const height = item.bounds.maxY - item.bounds.minY;
      const dx = cursorX - item.bounds.minX;
      const dy = cursorY - item.bounds.minY;
      const next = structuredClone(item.element);
      translateElement(next, item.element, dx, dy);
      after.push(next);
      cursorX += width + gap;
      if (height > rowHeight) rowHeight = height;
    }
    cursorY += rowHeight + gap;
  }
  return { before, after };
}

// src/view/selection-actions.ts
var SelectionActionsController = class {
  constructor(host) {
    this.host = host;
    this.elementClipboard = [];
    this.pasteSequence = 0;
    this.draggingSelectionActive = false;
  }
  selectedElements() {
    return this.host.selection.selected(this.host.getData().elements);
  }
  startSelection(pointerId, screen2, additive) {
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen2);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    this.host.selection.start(data.elements, candidates, pointerId, world, data.camera.zoom, additive, this.host.getSelectionMode());
    this.host.setActiveInputPersistent(false);
    this.host.scheduleRender();
  }
  updateSelection(point) {
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const candidates = this.selectionCandidates(point);
    if (this.host.selection.update(data.elements, point, data.camera.zoom, candidates)) {
      const justPromoted = !this.draggingSelectionActive;
      this.draggingSelectionActive = true;
      for (const id of this.host.selection.selectedIds) this.host.strokePathCache.delete(id);
      for (const element of this.host.selection.selected(data.elements)) this.host.spatialIndex.upsert(element);
      if (justPromoted) this.host.invalidateSceneCache();
    }
    this.host.scheduleRender();
  }
  finishSelection(point) {
    const data = this.host.getData();
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    const edit = this.host.selection.finish(data.elements, point, data.camera.zoom, this.selectionCandidates(point));
    const committed = edit !== null && this.host.submitEdit(new UpdateElementsCommand(edit.before, edit.after), true);
    if (wasDragging && !committed) this.host.invalidateSceneCache();
    this.host.scheduleRender();
    return committed;
  }
  selectionCandidates(point) {
    const data = this.host.getData();
    const drag = this.host.selection.dragView;
    if (!drag || drag.kind !== "lasso" && drag.kind !== "marquee") return data.elements;
    const bounds = pointBounds(drag.lasso, point);
    if (!bounds) return [];
    const padding = 8 / data.camera.zoom;
    return this.host.spatialIndex.query(data.elements, {
      minX: bounds.minX - padding,
      minY: bounds.minY - padding,
      maxX: bounds.maxX + padding,
      maxY: bounds.maxY + padding
    });
  }
  cancelSelection() {
    const data = this.host.getData();
    const affectedIds = new Set(this.host.selection.selectedIds);
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    if (this.host.selection.cancel(data.elements)) {
      for (const id of affectedIds) this.host.strokePathCache.delete(id);
      for (const element of data.elements) {
        if (affectedIds.has(element.id)) this.host.spatialIndex.upsert(element);
      }
      this.host.invalidateSceneCache();
    } else if (wasDragging) {
      this.host.invalidateSceneCache();
    }
    this.host.scheduleRender();
  }
  deleteSelection() {
    if (!this.host.isEditingAllowed()) return;
    if (!this.host.selection.selectedIds.size) return;
    this.host.settleInputForCommand();
    const entries = this.host.getData().elements.map((element, index) => ({ element, index })).filter((entry) => this.host.selection.selectedIds.has(entry.element.id) && !entry.element.locked);
    if (!entries.length) return;
    const command = new DeleteElementsCommand(entries);
    if (!this.host.submitEdit(command)) return;
    this.host.selection.clear();
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  duplicateSelection() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (!selected.length) return;
    const data = this.host.getData();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const offset = 20 / data.camera.zoom;
    const duplicates = this.cloneWithOffset(selected, offset, now);
    const startIndex = data.elements.length;
    const command = new InsertElementsCommand(duplicates.map((element, index) => ({ index: startIndex + index, element })));
    if (!this.host.submitEdit(command)) return;
    this.host.selection.setSelected(duplicates.map((element) => element.id));
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  copySelection() {
    const selected = this.selectedElements();
    if (!selected.length) return;
    this.elementClipboard = selected.map((element) => structuredClone(element));
    this.pasteSequence = 0;
    new import_obsidian16.Notice(`\u5DF2\u590D\u5236 ${selected.length} \u4E2A\u5143\u7D20\u3002`, 1800);
  }
  pasteCopiedElements() {
    if (!this.host.isEditingAllowed()) return;
    if (!this.elementClipboard.length) {
      new import_obsidian16.Notice("\u5F53\u524D\u6CA1\u6709\u5DF2\u590D\u5236\u7684\u753B\u5E03\u5143\u7D20\u3002", 2200);
      return;
    }
    this.host.settleInputForCommand();
    const data = this.host.getData();
    this.pasteSequence += 1;
    const offset = 20 * this.pasteSequence / data.camera.zoom;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const duplicates = this.cloneWithOffset(this.elementClipboard, offset, now);
    const startIndex = data.elements.length;
    const command = new InsertElementsCommand(duplicates.map((element, index) => ({ index: startIndex + index, element })));
    if (!this.host.submitEdit(command)) return;
    this.host.selection.setSelected(duplicates.map((element) => element.id));
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  recordSelectionUpdate(before, after, label) {
    if (!this.host.isEditingAllowed()) return;
    if (!before.length || JSON.stringify(before) === JSON.stringify(after)) return;
    const command = new UpdateElementsCommand(before, after, label);
    if (!this.host.submitEdit(command)) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  toggleSelectedImageEditMode(mode) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image" || selected[0].locked) return;
    this.host.selection.toggleImageEditMode(mode);
    this.host.scheduleRender();
  }
  async openSelectedImage() {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image") return;
    const file = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(file instanceof import_obsidian16.TFile)) {
      new import_obsidian16.Notice("\u627E\u4E0D\u5230\u56FE\u7247\u9644\u4EF6\u3002", 2400);
      return;
    }
    await this.host.app.workspace.getLeaf("tab").openFile(file);
  }
  toggleSelectionLock() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    if (!before.length) return;
    const lock = before.some((element) => !element.locked);
    const after = before.map((element) => ({ ...structuredClone(element), locked: lock || void 0, updatedAt: (/* @__PURE__ */ new Date()).toISOString() }));
    this.recordSelectionUpdate(before, after, lock ? "\u9501\u5B9A\u5143\u7D20" : "\u89E3\u9501\u5143\u7D20");
  }
  alignSelection(alignment) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    const next = alignElements(this.host.getData().elements, this.host.selection.selectedIds, alignment);
    const after = next.filter((element) => this.host.selection.selectedIds.has(element.id));
    this.recordSelectionUpdate(before, after, "\u5BF9\u9F50\u5143\u7D20");
  }
  distributeSelection(direction) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    const next = distributeElements(this.host.getData().elements, this.host.selection.selectedIds, direction);
    const after = next.filter((element) => this.host.selection.selectedIds.has(element.id));
    this.recordSelectionUpdate(before, after, "\u7B49\u8DDD\u5206\u5E03\u5143\u7D20");
  }
  gridArrangeSelection() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const arranged = arrangeElementsInGrid(this.host.getData().elements, this.host.selection.selectedIds);
    if (!arranged) return;
    this.recordSelectionUpdate(arranged.before, arranged.after, "\u7F51\u683C\u5F0F\u6574\u7406");
  }
  resetSession() {
    this.draggingSelectionActive = false;
  }
  cloneWithOffset(sources, offset, now) {
    return sources.map((source) => {
      const element = structuredClone(source);
      element.id = makeId(element.type);
      element.createdAt = now;
      element.updatedAt = now;
      element.locked = void 0;
      translateElement(element, source, offset, offset);
      return element;
    });
  }
};

// src/view/infinite-board-view.ts
var VIEW_TYPE = "infinite-board-view";
var BOARD_EXTENSION2 = "board";
var InfiniteBoardView = class extends import_obsidian17.FileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.recoveryOwnerId = makeId("view");
    this.uiEvents = new import_obsidian18.Component();
    this.data = {
      schemaVersion: 5,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      revision: { documentId: makeId("doc"), revisionId: makeId("rev"), parentRevisionId: null, ancestors: [], generation: 0 },
      camera: { x: 0, y: 0, zoom: 1 },
      elements: []
    };
    this.boardSession = new BoardSession();
    this.imageImportTasks = /* @__PURE__ */ new Set();
    this.unloadingSession = null;
    this.imageRecoverySessions = /* @__PURE__ */ new Set();
    this.inputFrame = null;
    this.toolbarUi = null;
    this.brushPanelView = null;
    this.boardMenuView = null;
    this.brushPanelColorOnly = false;
    this.colorSources = /* @__PURE__ */ new Map();
    this.headerActionEls = [];
    this.frame = 0;
    this.presentationFrame = 0;
    this.presentationUntil = 0;
    this.currentStroke = null;
    this.useIosTouchEvents = import_obsidian17.Platform.isIosApp;
    this.iosInputMode = "pointer-capture";
    this.iosStylusTouchConfirmed = false;
    this.activeInputSource = null;
    this.stylusTouchId = null;
    this.drawingPointer = null;
    this.activePointerStartedAt = 0;
    this.penPointer = null;
    this.stylusPointerIds = /* @__PURE__ */ new Set();
    this.touchPointers = /* @__PURE__ */ new Map();
    this.history = new BoardHistory();
    this.edits = new BoardEditCoordinator(() => this.editingAllowed, this.history);
    this.strokePathCache = /* @__PURE__ */ new Map();
    this.activeStrokeCache = new ActiveStrokeCache();
    this.holdShapeScheduler = new HoldToShapeScheduler();
    this.sceneRenderer = new SceneRenderer();
    this.toolControllers = new ToolControllerRegistry();
    this.laserFrame = 0;
    this.activeInputPersistent = true;
    this.lastEraserPoint = null;
    this.eraserPreview = null;
    this.selection = new SelectionController();
    this.spatialIndex = new ElementSpatialIndex();
    this.plugin = plugin;
    this.tool = plugin.settings.activeTool;
    this.boardAssets = new BoardAssetCoordinator({
      resourceUrl: (path) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        return file instanceof import_obsidian17.TFile ? this.app.vault.getResourcePath(file) : null;
      },
      onImageReady: () => {
        this.invalidateSceneCache();
        this.scheduleRender();
      }
    });
    this.diagnostics = new InputDiagnosticsTracker({
      app: this.app,
      getManifestVersion: () => this.plugin.manifest.version,
      getUseIosTouchEvents: () => this.useIosTouchEvents,
      getIosInputMode: () => this.iosInputMode,
      getIosStylusTouchConfirmed: () => this.iosStylusTouchConfirmed,
      hasInputFrame: () => Boolean(this.inputFrame),
      getCanvas: () => this.canvas,
      getData: () => this.data,
      getTouchPointerCount: () => this.touchPointers.size,
      getActiveInputSource: () => this.activeInputSource,
      getStylusTouchId: () => this.stylusTouchId,
      getDrawingPointer: () => this.drawingPointer,
      getPenPointer: () => this.penPointer,
      getCurrentStroke: () => this.currentStroke,
      getTool: () => this.tool,
      isDirty: () => this.dirty,
      isSaving: () => this.syncController.isSaving,
      getSceneRenderer: () => this.sceneRenderer,
      getHistory: () => this.history,
      getBoardAssets: () => this.boardAssets,
      getBoardHealth: () => this.ioController.currentBoardHealth(),
      toggleIosInputMode: () => this.toggleIosInputMode()
    });
    this.syncController = new BoardSyncController({
      app: this.app,
      boardSession: this.boardSession,
      unsavedRecovery: this.plugin.unsavedRecovery,
      recoveryOwnerId: this.recoveryOwnerId,
      statusTaps: this.diagnostics.statusTaps,
      getFile: () => this.file,
      getData: () => this.data,
      setData: (next) => {
        this.data = next;
      },
      isEditingAllowed: () => this.editingAllowed,
      isInputActive: () => this.drawingPointer !== null || this.penPointer !== null,
      rebuildSpatialIndex: () => this.rebuildSpatialIndex(),
      clearSpatialIndex: () => this.spatialIndex.clear(),
      clearHistory: () => this.history.clear(),
      commitHistory: () => this.history.commit(this.data),
      clearSelection: () => this.selection.clear(),
      clearStrokePathCache: () => this.strokePathCache.clear(),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      releaseBoardAssets: () => this.boardAssets.release(),
      cancelSelection: () => this.cancelSelection(),
      finishActiveInput: (save) => this.finishActiveInput(save),
      cancelImageImports: (session) => this.cancelImageImports(session),
      createRepairCopyFromDamaged: () => this.createRepairCopyFromDamaged(),
      toggleDiagnostics: () => this.toggleDiagnostics(),
      traceInput: (event, details) => this.traceInput(event, details),
      recordSaveDuration: (durationMs) => {
        this.diagnostics.lastSaveDuration = durationMs;
        this.diagnostics.maxSaveDuration = Math.max(this.diagnostics.maxSaveDuration, durationMs);
      },
      scheduleDiagnostics: () => this.scheduleDiagnostics(),
      scheduleRender: () => this.scheduleRender(),
      onScheduleSave: (delay) => this.scheduleSave(delay),
      onSetSaveState: (state, detail) => this.setSaveState(state, detail)
    }, BOARD_EXTENSION2);
    this.viewport = new BoardViewportController({
      getCanvas: () => this.canvas,
      getData: () => this.data,
      isEditingAllowed: () => this.editingAllowed,
      markDirty: (inv) => this.markDirty(inv),
      queueSave: () => this.queueSave(),
      scheduleSave: (delay) => this.scheduleSave(delay),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleRender: () => this.scheduleRender(),
      scheduleDiagnostics: () => this.scheduleDiagnostics()
    });
    this.selectionActions = new SelectionActionsController({
      app: this.app,
      selection: this.selection,
      spatialIndex: this.spatialIndex,
      strokePathCache: this.strokePathCache,
      getData: () => this.data,
      getSelectionMode: () => this.plugin.settings.selectionMode,
      isEditingAllowed: () => this.editingAllowed,
      setActiveInputPersistent: (value) => {
        this.activeInputPersistent = value;
      },
      screenToWorld: (point) => this.screenToWorld(point),
      settleInputForCommand: () => this.settleInputForCommand(),
      submitEdit: (cmd, alreadyApplied) => this.submitEdit(cmd, alreadyApplied),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleSave: () => this.scheduleSave(),
      scheduleRender: () => this.scheduleRender()
    });
    this.laserController = new LaserController(
      () => this.plugin.settings.laser,
      () => performance.now(),
      () => {
        if (this.laserFrame) window.cancelAnimationFrame(this.laserFrame);
        this.laserFrame = 0;
      }
    );
    this.toolControllers.register("laser", this.laserController);
    this.pasteController = new CanvasPasteController({
      getContentEl: () => this.contentEl,
      getCanvas: () => this.canvas,
      getInputFrame: () => this.inputFrame,
      getUseIosTouchEvents: () => this.useIosTouchEvents,
      isEditingAllowed: () => this.editingAllowed,
      isPenActive: () => this.penPointer !== null,
      getTouchCount: () => this.touchPointers.size,
      eventPoint: (event) => this.eventPoint(event),
      importImages: (files) => this.importImages(files),
      traceInput: (event, details) => this.traceInput(event, details)
    });
    this.selectionToolbarView = new SelectionToolbarView({
      duplicate: () => this.duplicateSelection(),
      toggleImageEditMode: (mode) => this.selectionActions.toggleSelectedImageEditMode(mode),
      toggleLock: () => this.selectionActions.toggleSelectionLock(),
      openImage: () => void this.selectionActions.openSelectedImage(),
      deleteSelection: () => this.deleteSelection(),
      align: (alignment) => this.selectionActions.alignSelection(alignment),
      distribute: (direction) => this.selectionActions.distributeSelection(direction),
      gridArrange: () => this.selectionActions.gridArrangeSelection(),
      getTool: () => this.tool,
      getSelected: () => this.selectionActions.selectedElements(),
      getBounds: () => this.selection.bounds(this.data.elements),
      getCamera: () => this.data.camera,
      getCanvasSize: () => ({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }),
      getEditMode: () => this.selection.editMode,
      setImageEditMode: (mode) => this.selection.setImageEditMode(mode)
    });
    this.phoneFingerController = new PhoneFingerController({
      isEditingAllowed: () => this.editingAllowed,
      getTool: () => this.tool,
      getCanvas: () => this.canvas,
      getTouchPointerCount: () => this.touchPointers.size,
      getDrawingPointer: () => this.drawingPointer,
      setDrawingPointer: (id) => {
        this.drawingPointer = id;
      },
      setActiveInputSource: (src) => {
        this.activeInputSource = src;
      },
      setActivePointerStartedAt: (ts) => {
        this.activePointerStartedAt = ts;
      },
      setActiveInputPersistent: (val) => {
        this.activeInputPersistent = val;
      },
      isActiveInputPersistent: () => this.activeInputPersistent,
      setEraserPreview: (pt) => {
        this.eraserPreview = pt;
      },
      setLastEraserPoint: (pt) => {
        this.lastEraserPoint = pt;
      },
      getCurrentStroke: () => this.currentStroke,
      setCurrentStroke: (s) => {
        this.currentStroke = s;
      },
      getData: () => this.data,
      getSpatialIndex: () => this.spatialIndex,
      deleteStrokePathCache: (id) => {
        this.strokePathCache.delete(id);
      },
      clearSaveTimer: () => window.clearTimeout(this.saveTimer),
      pushHistory: () => this.pushHistory(),
      commitHistory: () => this.history.commit(this.data),
      markDirty: (inv) => this.markDirty(inv),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleRender: () => this.scheduleRender(),
      eventPoint: (e) => this.eventPoint(e),
      screenToWorld: (p) => this.screenToWorld(p),
      makePoint: (w, e, fb) => this.makePoint(w, e, fb),
      pointerSamples: (e) => this.pointerSamples(e),
      recordToolStart: (t) => {
        this.activeDiagnosticTool = this.inputToolMetrics.recordStart(t, "pointer");
      },
      clearActiveDiagnosticTool: () => {
        this.activeDiagnosticTool = null;
      },
      recordInput: (e, sc, it) => this.recordInput(e, sc, it),
      createPersistentStroke: (p) => this.createPersistentStroke(p),
      appendStrokeSamples: (s) => this.appendStrokeSamples(s),
      createLaserStroke: (p) => this.createLaserStroke(p),
      appendLaserPoint: (p) => this.appendLaserPoint(p),
      finishLaserStroke: (p) => this.finishLaserStroke(p),
      isLaserDrawing: () => this.laserController.isDrawing,
      isSelectionActive: () => this.selection.activePointerId !== null,
      startSelection: (pid, s, add) => this.startSelection(pid, s, add),
      updateSelection: (w) => this.updateSelection(w),
      finishSelection: (w) => this.finishSelection(w),
      cancelSelection: () => this.cancelSelection(),
      eraseAlongPath: (w) => this.eraseAlongPath(w),
      finishActiveInput: (save) => this.finishActiveInput(save),
      beginCanvasLongPress: (e) => this.beginCanvasLongPress(e),
      updateCanvasLongPress: (e) => this.updateCanvasLongPress(e),
      cancelCanvasLongPress: (pid) => this.cancelCanvasLongPress(pid)
    });
    this.ioController = new BoardIoController({
      app: this.app,
      boardSession: this.boardSession,
      boardAssets: this.boardAssets,
      imageImportTasks: this.imageImportTasks,
      imageRecoverySessions: this.imageRecoverySessions,
      strokePathCache: this.strokePathCache,
      getFile: () => this.file,
      getData: () => this.data,
      getSettings: () => this.plugin.settings,
      getCanvasSize: () => ({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }),
      getLastSavedContent: () => this.syncController.lastSavedContent,
      getDamagedRawContent: () => this.syncController.damagedRawContent,
      isEditingAllowed: () => this.editingAllowed,
      isCanSave: () => this.canSave,
      isConflictDetected: () => this.conflictDetected,
      isUnloadingSession: (session) => this.unloadingSession === session,
      getSelectedIds: () => this.selection.selectedIds,
      getSelectedElements: () => this.selectionActions.selectedElements(),
      setSelected: (ids) => this.selection.setSelected(ids),
      setToolSelect: () => this.setTool("select"),
      screenToWorld: (p) => this.screenToWorld(p),
      settleInputForCommand: () => this.settleInputForCommand(),
      cancelSelection: () => this.cancelSelection(),
      finishActiveInput: (save) => this.finishActiveInput(save),
      submitEdit: (cmd) => this.submitEdit(cmd),
      scheduleSave: () => this.scheduleSave(),
      saveNow: () => this.saveNow(),
      scheduleRender: () => this.scheduleRender()
    });
  }
  // Compatibility accessors used by the frozen Pencil block and automated test harnesses.
  get editingAllowed() {
    return this.canSave && !this.conflictDetected && this.unloadingSession === null;
  }
  get canSave() {
    return this.syncController.canSave;
  }
  set canSave(value) {
    this.syncController.canSave = value;
  }
  get saveState() {
    return this.syncController.state;
  }
  get saveFlights() {
    return this.syncController.flights;
  }
  get dirty() {
    return this.syncController.dirty;
  }
  get conflictDetected() {
    return this.syncController.conflictDetected;
  }
  get conflictRecovery() {
    return this.syncController.conflictRecovery;
  }
  get saveTimer() {
    return this.syncController.saveTimer;
  }
  set saveTimer(value) {
    this.syncController.saveTimer = value;
  }
  get statusEl() {
    return this.syncController.statusEl;
  }
  get elementClipboard() {
    return this.selectionActions.elementClipboard;
  }
  set elementClipboard(value) {
    this.selectionActions.elementClipboard = value;
  }
  get canvasPasteMenu() {
    return this.pasteController.menu;
  }
  get canvasPasteActions() {
    return this.pasteController.actions;
  }
  get canvasPasteTarget() {
    return this.pasteController.target;
  }
  get canvasPasteProxy() {
    return this.pasteController.proxy;
  }
  get phoneFingerDrawingPointer() {
    return this.phoneFingerController.drawingPointer;
  }
  get lastTouchCenter() {
    return this.viewport.lastTouchCenter;
  }
  set lastTouchCenter(value) {
    this.viewport.lastTouchCenter = value;
  }
  get inputToolMetrics() {
    return this.diagnostics.inputToolMetrics;
  }
  get activeDiagnosticTool() {
    return this.diagnostics.activeDiagnosticTool;
  }
  set activeDiagnosticTool(value) {
    this.diagnostics.activeDiagnosticTool = value;
  }
  get recentPointerEvents() {
    return this.diagnostics.recentPointerEvents;
  }
  get lastInputType() {
    return this.diagnostics.lastInputType;
  }
  set lastInputType(value) {
    this.diagnostics.lastInputType = value;
  }
  get pencilDetected() {
    return this.diagnostics.pencilDetected;
  }
  set pencilDetected(value) {
    this.diagnostics.pencilDetected = value;
  }
  get lastPressure() {
    return this.diagnostics.lastPressure;
  }
  set lastPressure(value) {
    this.diagnostics.lastPressure = value;
  }
  get penPointerStarts() {
    return this.diagnostics.penPointerStarts;
  }
  set penPointerStarts(value) {
    this.diagnostics.penPointerStarts = value;
  }
  get stylusTouchStarts() {
    return this.diagnostics.stylusTouchStarts;
  }
  set stylusTouchStarts(value) {
    this.diagnostics.stylusTouchStarts = value;
  }
  get stylusHandoffs() {
    return this.diagnostics.stylusHandoffs;
  }
  set stylusHandoffs(value) {
    this.diagnostics.stylusHandoffs = value;
  }
  get pointerFallbackStrokes() {
    return this.diagnostics.pointerFallbackStrokes;
  }
  set pointerFallbackStrokes(value) {
    this.diagnostics.pointerFallbackStrokes = value;
  }
  get orphanedStylusRecoveries() {
    return this.diagnostics.orphanedStylusRecoveries;
  }
  set orphanedStylusRecoveries(value) {
    this.diagnostics.orphanedStylusRecoveries = value;
  }
  get recoveredPointerStarts() {
    return this.diagnostics.recoveredPointerStarts;
  }
  set recoveredPointerStarts(value) {
    this.diagnostics.recoveredPointerStarts = value;
  }
  get presentationRecoveryFrames() {
    return this.diagnostics.presentationRecoveryFrames;
  }
  set presentationRecoveryFrames(value) {
    this.diagnostics.presentationRecoveryFrames = value;
  }
  async onOpen() {
    await super.onOpen();
    this.diagnostics.startHeartbeat((id) => this.registerInterval(id));
    this.registerDomEvent(document, "visibilitychange", () => {
      this.traceInput("visibility", document.visibilityState);
      if (document.visibilityState === "hidden") {
        this.finishInputForBackground();
        void this.saveNow();
      }
    });
    this.registerDomEvent(window, "pagehide", () => {
      this.traceInput("pagehide", "window");
      this.finishInputForBackground();
      void this.saveNow();
    });
    this.registerDomEvent(window, "resize", () => this.resizeCanvas());
    this.registerDomEvent(window, "orientationchange", () => {
      window.setTimeout(() => this.resizeCanvas(), 120);
    });
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof import_obsidian17.TFile) {
        void this.syncController.onExternalModify(file);
        this.boardAssets.onVaultFile(file.path, this.data.elements);
      }
    }));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof import_obsidian17.TFile) this.boardAssets.onVaultFile(file.path, this.data.elements);
    }));
    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf !== this.leaf) this.cancelImageImports();
    }));
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    var _a, _b;
    return (_b = (_a = this.file) == null ? void 0 : _a.basename) != null ? _b : "\u65E0\u9650\u753B\u5E03";
  }
  getIcon() {
    return "pen-tool";
  }
  registerBoardTitleRename() {
    this.syncController.registerBoardTitleRename(this.containerEl, this.uiEvents);
  }
  async onLoadFile(file) {
    var _a, _b;
    this.resetBoardSessionState();
    const session = this.boardSession.begin(file);
    try {
      await super.onLoadFile(file);
      if (!this.boardSession.isCurrent(session)) return;
      this.conflictRecovery.clear();
      this.viewport.resizeCameraPersistenceReady = false;
      await this.syncController.loadDataFromFile(file, session);
      if (!this.boardSession.isCurrent(session)) return;
      this.buildUi();
      if (this.data.revision.generation === 0 && ((_a = this.data.elements[0]) == null ? void 0 : _a.id) === "guide-cover" && ((_b = this.canvas) == null ? void 0 : _b.clientWidth)) {
        this.data.camera = welcomeCoverCamera(this.canvas.clientWidth);
        this.scheduleRender();
      }
      this.registerBoardTitleRename();
    } catch (error) {
      this.boardSession.end(session);
      throw error;
    }
  }
  resetBoardSessionState() {
    var _a;
    this.uiEvents.unload();
    this.toolControllers.reset();
    this.cancelImageImports();
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.viewport.reset(true);
    this.selectionActions.resetSession();
    for (const frame of [this.frame, this.presentationFrame]) {
      if (frame) window.cancelAnimationFrame(frame);
    }
    this.frame = this.presentationFrame = 0;
    this.presentationUntil = 0;
    (_a = this.resizeObserver) == null ? void 0 : _a.disconnect();
    this.history.clear();
    this.selection.clear();
    this.strokePathCache.clear();
    this.activeStrokeCache.clear();
    this.boardAssets.release();
    this.sceneRenderer.release();
    this.clearLaserStrokes();
    this.currentStroke = null;
    this.drawingPointer = this.penPointer = this.stylusTouchId = null;
    this.activeInputSource = null;
    this.activeDiagnosticTool = null;
    this.activePointerStartedAt = 0;
    this.activeInputPersistent = true;
    this.stylusPointerIds.clear();
    this.touchPointers.clear();
    this.lastEraserPoint = this.eraserPreview = null;
    this.phoneFingerController.reset();
    this.cancelCanvasLongPress();
    this.releaseCanvasPasteProxy();
    this.unloadingSession = null;
    this.syncController.resetSession();
  }
  async onUnloadFile(file) {
    var _a, _b, _c, _d;
    const session = this.boardSession.currentForFile(file);
    if (session) this.cancelImageImports(session);
    if (session && this.boardSession.isCurrent(session)) {
      this.unloadingSession = session;
      this.finishInputForBackground();
      try {
        await this.saveFlights.wait(session);
        if (this.boardSession.isCurrent(session)) {
          await this.saveNow();
          if (this.dirty) await this.syncController.createRecoveryCopy("\u5173\u95ED\u6062\u590D");
        }
      } catch (error) {
        this.plugin.unsavedRecovery.capture(`${this.recoveryOwnerId}:${session.id}`, file.path, serializeBoard(this.data));
        this.unloadingSession = null;
        this.setSaveState("error", "\u5173\u95ED\u524D\u6062\u590D\u526F\u672C\u521B\u5EFA\u5931\u8D25");
        new import_obsidian17.Notice("\u5C1A\u672A\u5B89\u5168\u4FDD\u5B58\uFF0C\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u4FDD\u7559\u5728\u63D2\u4EF6\u5185\u5B58\u3002\u82E5\u6807\u7B7E\u5DF2\u5173\u95ED\uFF0C\u8BF7\u8FD0\u884C\u201C\u6062\u590D\u672C\u6B21\u4F1A\u8BDD\u672A\u4FDD\u5B58\u753B\u677F\u201D\u3002\u8BF7\u52FF\u9000\u51FA Obsidian \u6216\u505C\u7528\u63D2\u4EF6\u3002", 15e3);
        throw error;
      }
    }
    this.uiEvents.unload();
    (_a = this.toolbarUi) == null ? void 0 : _a.dispose();
    this.toolbarUi = null;
    (_b = this.brushPanelView) == null ? void 0 : _b.dispose();
    this.brushPanelView = null;
    (_c = this.boardMenuView) == null ? void 0 : _c.dispose();
    this.boardMenuView = null;
    this.syncController.clearTimers();
    this.syncController.boardTitleEl = null;
    this.syncController.damagedRawContent = null;
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.viewport.reset(false);
    this.selectionActions.resetSession();
    (_d = this.resizeObserver) == null ? void 0 : _d.disconnect();
    if (this.frame) window.cancelAnimationFrame(this.frame);
    if (this.presentationFrame) window.cancelAnimationFrame(this.presentationFrame);
    this.frame = this.presentationFrame = 0;
    this.strokePathCache.clear();
    this.activeStrokeCache.clear();
    this.touchPointers.clear();
    this.sceneRenderer.release();
    this.boardAssets.release();
    this.cancelCanvasLongPress();
    this.releaseCanvasPasteProxy();
    this.clearHeaderActions();
    this.toolControllers.reset();
    try {
      await super.onUnloadFile(file);
    } finally {
      this.boardSession.end(session);
      if (this.unloadingSession === session) this.unloadingSession = null;
    }
  }
  buildUi() {
    const refs = buildBoardUi({
      contentEl: this.contentEl,
      uiEvents: this.uiEvents,
      settings: this.plugin.settings,
      getTool: () => this.tool,
      getZoom: () => this.data.camera.zoom,
      isEditingAllowed: () => this.editingAllowed,
      isPenActive: () => this.penPointer !== null,
      isPhoneFingerActive: () => this.phoneFingerDrawingPointer !== null,
      getTouchPointers: () => this.touchPointers,
      getDrawingPointer: () => this.drawingPointer,
      hasCanvasPasteProxy: () => Boolean(this.canvasPasteProxy),
      isCanvasPasteMenuHidden: () => this.canvasPasteMenu.hidden,
      hasInputFrame: () => Boolean(this.inputFrame),
      usesCanvasPointerInput: () => this.usesCanvasPointerInput(),
      isCanSave: () => this.canSave,
      isDirty: () => this.dirty,
      clearHeaderActions: () => this.clearHeaderActions(),
      addHeaderAction: (icon, label, action) => this.addHeaderAction(icon, label, action),
      disposePreviousUi: () => {
        var _a, _b, _c;
        (_a = this.toolbarUi) == null ? void 0 : _a.dispose();
        (_b = this.brushPanelView) == null ? void 0 : _b.dispose();
        (_c = this.boardMenuView) == null ? void 0 : _c.dispose();
      },
      toggleBoardMenu: () => this.toggleBoardMenu(),
      hideBoardMenu: () => this.hideBoardMenu(),
      fitContent: () => this.viewport.fitContent(),
      openImagePicker: () => this.openImagePicker(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      setTool: (tool, persist) => this.setTool(tool, persist),
      toggleBrushPanel: (colorOnly) => this.toggleBrushPanel(colorOnly),
      setBrushPanelColorOnly: (val) => {
        this.brushPanelColorOnly = val;
      },
      renderBrushPanel: () => this.renderBrushPanel(),
      applyToolbarColor: (color2, source) => this.applyToolbarColor(color2, source),
      colorSource: (tool, color2) => this.colorSource(tool, color2),
      setMoreColor: (tool) => {
        this.colorSources.set(tool, "more");
      },
      updateToolButtons: () => this.updateToolButtons(),
      saveSettings: () => {
        void this.plugin.saveSettings();
      },
      refreshOpenViews: () => this.plugin.refreshOpenViews(),
      scheduleRender: () => this.scheduleRender(),
      openExportModal: () => this.openExportModal(),
      inspectAndRecoverImages: () => this.inspectAndRecoverImages(),
      createCompleteBackup: () => this.createCompleteBackup(),
      openWelcomeGuide: () => this.plugin.openWelcomeGuide(),
      zoomByStep: (factor) => this.viewport.zoomByStep(factor),
      handleSaveStatusClick: () => this.syncController.handleSaveStatusClick(),
      openSaveRecovery: () => this.syncController.openSaveRecovery(),
      buildDiagnosticsPanel: () => this.buildDiagnosticsPanel(),
      buildSelectionToolbar: () => this.buildSelectionToolbar(),
      buildCanvasPasteMenu: () => this.buildCanvasPasteMenu(),
      registerHostScribbleGuard: () => this.registerHostScribbleGuard(),
      createDrawingCanvas: () => this.createDrawingCanvas(),
      importImages: (files) => this.importImages(files),
      hideCanvasPasteMenu: () => this.hideCanvasPasteMenu(),
      releaseCanvasPasteProxy: () => this.releaseCanvasPasteProxy(),
      beginCanvasLongPress: (event) => this.beginCanvasLongPress(event),
      updateCanvasLongPress: (event) => this.updateCanvasLongPress(event),
      cancelCanvasLongPress: (pid) => this.cancelCanvasLongPress(pid),
      finishCanvasLongPress: (event) => this.finishCanvasLongPress(event),
      handleContextMenu: (event) => this.pasteController.handleContextMenu(event),
      onPhoneFingerPointer: (event) => this.phoneFingerController.onPointer(event),
      cancelPhoneFingerInput: () => this.phoneFingerController.cancel(),
      updateTouchGesture: () => this.updateTouchGesture(),
      resetTouchGesture: () => this.resetTouchGesture(),
      clearEraserPreview: () => {
        this.eraserPreview = null;
      },
      onCanvasPointerDown: (event) => this.onCanvasPointerDown(event),
      onCanvasPointerMove: (event) => this.onCanvasPointerMove(event),
      onCanvasPointerUp: (event, kind) => this.onCanvasPointerUp(event, kind),
      onLostPointerCapture: (event) => this.onLostPointerCapture(event),
      onWheel: (event) => this.viewport.onWheel(event),
      registerInputDocumentDropTarget: (target) => this.registerInputDocumentDropTarget(target),
      registerImageDropTarget: (target) => this.registerImageDropTarget(target),
      onKeyDown: (event) => this.onKeyDown(event),
      onPaste: (event) => this.pasteController.onPaste(event),
      registerInputWindowEvents: () => this.registerInputWindowEvents(),
      resizeCanvas: () => this.resizeCanvas(),
      scheduleResizePersistenceReady: () => this.viewport.scheduleResizePersistenceReady(),
      setSaveState: (state) => this.setSaveState(state),
      updateDiagnostics: () => this.updateDiagnostics()
    });
    this.toolbarUi = refs.toolbarUi;
    this.toolbar = refs.toolbar;
    this.palette = refs.palette;
    this.viewport.attachZoomPill(refs.zoomPillEl, refs.zoomLabelEl);
    this.syncController.statusEl = refs.statusEl;
    this.diagnosticsEl = refs.diagnosticsEl;
    this.buildDiagnosticsPanel();
    this.brushPanel = refs.brushPanel;
    this.brushPanelView = refs.brushPanelView;
    this.boardMenuEl = refs.boardMenuEl;
    this.boardMenuView = refs.boardMenuView;
    this.buildSelectionToolbar();
    this.imageInput = refs.imageInput;
    this.buildCanvasPasteMenu();
    this.canvas = refs.canvas;
    this.context = refs.context;
    this.registerInputWindowEvents();
    this.resizeObserver = refs.resizeObserver;
    this.setTool(this.tool, false);
    this.resizeCanvas();
    this.viewport.scheduleResizePersistenceReady();
    this.setSaveState(this.canSave ? this.dirty ? "unsaved" : "saved" : "error");
    this.updateDiagnostics();
  }
  inputHostCallbacks() {
    return {
      app: this.app,
      pluginId: this.plugin.manifest.id,
      contentEl: this.contentEl,
      uiEvents: this.uiEvents,
      useIosTouchEvents: this.useIosTouchEvents,
      inputToolMetrics: this.inputToolMetrics,
      getCanvas: () => this.canvas,
      getPasteProxy: () => this.canvasPasteProxy,
      getTool: () => this.tool,
      isEditingAllowed: () => this.editingAllowed,
      usesCanvasPointerInput: () => this.usesCanvasPointerInput(),
      isCanvasInputEvent: (event) => this.isCanvasInputEvent(event),
      pointInsideView: (x, y) => this.pointInsideView(x, y),
      hasDrawingPointer: () => this.drawingPointer !== null,
      getActiveInputSource: () => this.activeInputSource,
      recordInputDocumentScroll: () => {
        this.diagnostics.inputDocumentScrolls += 1;
      },
      recordHostDocumentScroll: () => {
        this.diagnostics.hostDocumentScrolls += 1;
      },
      recordHostDocumentPenStart: () => {
        this.diagnostics.hostDocumentPenStarts += 1;
      },
      recordScribbleTouchCancel: () => {
        this.diagnostics.scribbleTouchCancels += 1;
      },
      recordStylusTouchFallbackStart: () => {
        this.diagnostics.stylusTouchFallbackStarts += 1;
      },
      pointerDetails: (event) => this.pointerDetails(event),
      traceInput: (event, details) => this.traceInput(event, details),
      onPointerDown: (event) => this.onPointerDown(event),
      onPointerMove: (event) => this.onPointerMove(event),
      onPointerUp: (event, kind) => this.onPointerUp(event, kind),
      onTouchStart: (event, fallback) => this.onTouchStart(event, fallback),
      onTouchMove: (event, fallback) => this.onTouchMove(event, fallback),
      onTouchEnd: (event, kind, fallback) => this.onTouchEnd(event, kind, fallback),
      onInputFrameCreated: (frame) => {
        this.inputFrame = frame;
      }
    };
  }
  createDrawingCanvas() {
    return createIsolatedDrawingCanvas(
      this.app,
      this.contentEl,
      this.plugin.manifest.id,
      this.useIosTouchEvents,
      (frame) => {
        this.inputFrame = frame;
      }
    );
  }
  registerInputWindowEvents() {
    registerInputWindowEvents(this.inputHostCallbacks());
  }
  registerHostScribbleGuard() {
    registerHostScribbleAndPenButtons(this.inputHostCallbacks());
  }
  pointInsideView(clientX, clientY) {
    const rect = this.contentEl.getBoundingClientRect();
    return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  }
  activeColorConfig() {
    if (this.tool === "laser") return this.plugin.settings.laser;
    return isColorTool(this.tool) ? this.plugin.settings.brushes[this.tool] : null;
  }
  colorSource(tool, color2) {
    const current = this.colorSources.get(tool);
    if (current) return current;
    const inferred = inferredColorSource(color2);
    this.colorSources.set(tool, inferred);
    return inferred;
  }
  applyToolbarColor(color2, source) {
    var _a;
    const config = this.activeColorConfig();
    if (!config || !isColorTool(this.tool)) return;
    config.color = color2;
    this.colorSources.set(this.tool, source);
    if (source === "preset" && this.brushPanel && !this.brushPanel.hidden && this.brushPanelColorOnly) {
      this.brushPanel.hidden = true;
      this.brushPanelColorOnly = false;
      (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    } else if (this.brushPanel && !this.brushPanel.hidden) {
      this.renderBrushPanel();
    }
    this.updateToolButtons();
    void this.plugin.saveSettings();
    this.scheduleRender();
  }
  addHeaderAction(icon, label, action) {
    const button = this.addAction(icon, label, action);
    button.addClass("infinite-board-header-action");
    this.headerActionEls.push(button);
  }
  clearHeaderActions() {
    for (const button of this.headerActionEls) button.remove();
    this.headerActionEls.length = 0;
  }
  buildSelectionToolbar() {
    this.selectionToolbarView.build(this.contentEl, this.uiEvents);
  }
  buildCanvasPasteMenu() {
    this.pasteController.build(this.uiEvents);
  }
  beginCanvasLongPress(event) {
    this.pasteController.beginLongPress(event);
  }
  updateCanvasLongPress(event) {
    this.pasteController.updateLongPress(event);
  }
  cancelCanvasLongPress(pointerId) {
    this.pasteController.cancelLongPress(pointerId);
  }
  finishCanvasLongPress(event) {
    this.pasteController.finishLongPress(event);
  }
  requestCanvasSystemPaste(clientX, clientY) {
    this.pasteController.requestSystemPaste(clientX, clientY);
  }
  releaseCanvasPasteProxy() {
    this.pasteController.releaseProxy();
  }
  showCanvasPasteMenuAt(point) {
    this.pasteController.showMenuAt(point);
  }
  showNativePasteTarget() {
    this.pasteController.showNativeTarget();
  }
  hideCanvasPasteMenu() {
    this.pasteController.hide();
  }
  setSaveState(state, detail) {
    this.syncController.setSaveState(state, detail);
  }
  toggleDiagnostics() {
    this.diagnostics.toggle(this.diagnosticsEl);
  }
  scheduleDiagnostics() {
    this.diagnostics.scheduleUpdate();
  }
  buildDiagnosticsPanel() {
    this.diagnostics.buildPanel(this.diagnosticsEl, this.uiEvents);
  }
  updateDiagnostics() {
    this.diagnostics.update();
  }
  traceInput(event, details) {
    this.diagnostics.traceInput(event, details);
  }
  traceMove(event, details) {
    this.diagnostics.traceMove(event, details);
  }
  pointerDetails(event) {
    return this.diagnostics.pointerDetails(event);
  }
  touchDetails(event) {
    return this.diagnostics.touchDetails(event);
  }
  traceNumber(value, digits) {
    return this.diagnostics.traceNumber(value, digits);
  }
  recordPointerEvent(kind, event) {
    this.diagnostics.recordPointerEvent(kind, event);
  }
  recordInput(event, sampleCount = 1, inputType) {
    this.diagnostics.recordInput(event, sampleCount, inputType);
  }
  updateTouchSampleRate(touch, timeStamp) {
    this.diagnostics.updateTouchSampleRate(touch, timeStamp);
  }
  nativeStylusTouchEnabled() {
    return usesNativeStylusTouch(this.useIosTouchEvents, this.iosInputMode);
  }
  usesCanvasPointerInput() {
    return !this.useIosTouchEvents || usesCanvasPointerCapture(this.useIosTouchEvents, this.iosInputMode);
  }
  toggleIosInputMode() {
    if (!this.useIosTouchEvents) return;
    this.finishActiveInput(this.activeInputPersistent);
    this.iosInputMode = this.iosInputMode === "pointer-capture" ? "native-touch" : "pointer-capture";
    this.traceInput("input-mode", this.iosInputMode);
    this.updateDiagnostics();
    new import_obsidian17.Notice(`iPad \u8F93\u5165\u5DF2\u5207\u6362\u4E3A ${this.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : "\u539F\u751F Touch\uFF08\u65E7\uFF09"}\u3002`, 3e3);
  }
  isCanvasInputEvent(event) {
    var _a;
    if (!((_a = this.canvas) == null ? void 0 : _a.isConnected)) return false;
    return event.composedPath().includes(this.canvas);
  }
  setTool(tool, persist = true) {
    var _a;
    const previousTool = this.tool;
    const transition = planToolTransition(previousTool, tool, this.drawingPointer !== null, this.activeInputPersistent);
    if (transition.finishActiveInput) {
      if (transition.cancelActiveSelection) this.cancelSelection();
      this.finishActiveInput(transition.persistFinishedInput);
    }
    if (transition.clearSelection) {
      this.cancelSelection();
      this.selection.clear();
    }
    if (transition.clearEraserPreview) this.eraserPreview = null;
    this.tool = tool;
    if (previousTool !== tool) {
      this.brushPanelColorOnly = false;
      if (this.brushPanel) this.brushPanel.hidden = true;
      (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    }
    this.toolControllers.activate(tool);
    this.updateToolButtons();
    if (this.canvas) this.canvas.dataset.tool = tool;
    if (persist) {
      this.plugin.settings.activeTool = tool;
      void this.plugin.saveSettings();
    }
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    this.scheduleRender();
  }
  updateToolButtons() {
    var _a;
    this.toolbar.querySelectorAll("[data-tool]").forEach((element) => {
      const buttonTool = element.dataset.tool;
      const active = buttonTool === this.tool;
      element.toggleClass("is-active", active);
      element.setAttribute("aria-pressed", active ? "true" : "false");
      if (isColorTool(buttonTool)) {
        const config = buttonTool === "laser" ? this.plugin.settings.laser : this.plugin.settings.brushes[buttonTool];
        element.style.setProperty("--infinite-board-ink", config.color);
      }
    });
    const colorConfig = this.activeColorConfig();
    const source = isColorTool(this.tool) && colorConfig ? this.colorSource(this.tool, colorConfig.color) : null;
    this.palette.toggleClass("is-disabled", !colorConfig);
    this.palette.querySelectorAll("[data-color]").forEach((button) => {
      var _a2;
      const active = source === "preset" && ((_a2 = button.dataset.color) == null ? void 0 : _a2.toLowerCase()) === (colorConfig == null ? void 0 : colorConfig.color.toLowerCase());
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = !colorConfig;
    });
    const more = this.palette.querySelector(".infinite-board-more-colors");
    if (more) {
      const active = source === "more";
      more.toggleClass("is-active", active);
      more.setAttribute("aria-pressed", active ? "true" : "false");
      more.setAttribute("aria-expanded", !this.brushPanel.hidden && this.brushPanelColorOnly ? "true" : "false");
      more.disabled = !colorConfig;
      more.style.setProperty("--infinite-board-custom-color", (_a = colorConfig == null ? void 0 : colorConfig.color) != null ? _a : "#202022");
    }
  }
  toggleBoardMenu() {
    var _a, _b;
    if (!this.boardMenuEl) return;
    if (!this.boardMenuEl.hidden) {
      this.hideBoardMenu();
      return;
    }
    this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    this.updateToolButtons();
    this.boardMenuEl.hidden = false;
    (_b = this.boardMenuView) == null ? void 0 : _b.render();
  }
  hideBoardMenu() {
    var _a;
    if (!this.boardMenuEl || this.boardMenuEl.hidden) return;
    this.boardMenuEl.hidden = true;
    (_a = this.boardMenuView) == null ? void 0 : _a.dispose();
  }
  toggleBrushPanel(colorOnly = false) {
    var _a;
    if (!isConfigurableTool(this.tool)) this.setTool("pen");
    const closeExisting = !this.brushPanel.hidden && this.brushPanelColorOnly === colorOnly;
    if (!closeExisting) this.hideBoardMenu();
    this.brushPanelColorOnly = colorOnly;
    this.brushPanel.hidden = closeExisting;
    if (this.brushPanel.hidden) (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    else this.renderBrushPanel();
    this.updateToolButtons();
  }
  renderBrushPanel() {
    var _a;
    (_a = this.brushPanelView) == null ? void 0 : _a.render(this.tool, this.brushPanelColorOnly);
  }
  resizeCanvas() {
    this.viewport.resizeCanvas();
  }
  updateZoomPill() {
    this.viewport.updateZoomPill();
  }
  refreshPaperAppearance() {
    this.invalidateSceneCache();
    this.scheduleRender();
  }
  invalidateSceneCache() {
    this.sceneRenderer.invalidate();
  }
  rebuildSpatialIndex() {
    this.spatialIndex.rebuild(this.data.elements);
  }
  scheduleRender() {
    if (this.frame) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }
  render() {
    const dragSet = this.selectionActions.draggingSelectionActive ? this.selection.selectedIds : null;
    const paper = this.plugin.settings.paper;
    this.sceneRenderer.render({
      canvas: this.canvas,
      context: this.context,
      camera: this.data.camera,
      isCameraInteracting: this.viewport.cameraInteracting,
      paperColor: paperBackgroundColor(paper),
      drawBackground: (context, width, height) => {
        drawPaperBackground(context, width, height, this.data.camera, paper);
      },
      drawStaticWorld: (context) => {
        var _a;
        for (const element of this.visibleElements()) {
          if (element.id === ((_a = this.currentStroke) == null ? void 0 : _a.id)) continue;
          if (dragSet == null ? void 0 : dragSet.has(element.id)) continue;
          visitElement(element, {
            image: (image) => this.drawImage(context, image),
            stroke: (stroke) => this.drawStroke(context, stroke)
          });
        }
      },
      drawDynamicWorld: (context) => {
        if (dragSet) {
          for (const element of this.selectionActions.selectedElements()) {
            visitElement(element, {
              image: (image) => this.drawImage(context, image),
              stroke: (stroke) => this.drawStroke(context, stroke)
            });
          }
        }
        if (this.currentStroke) this.drawStroke(context, this.currentStroke);
        this.toolControllers.renderOverlays(context);
        this.drawEraserPreview(context);
        this.drawSelection(context);
      }
    });
    this.selectionToolbarView.update();
    this.updateZoomPill();
  }
  visibleElements() {
    const includeIds = new Set(this.selection.selectedIds);
    if (this.currentStroke) includeIds.add(this.currentStroke.id);
    const visible = this.spatialIndex.query(this.data.elements, this.viewport.viewportBounds(), includeIds);
    this.boardAssets.updateVisible(visible);
    return visible;
  }
  drawStroke(ctx, stroke) {
    var _a;
    const isComplete = ((_a = this.currentStroke) == null ? void 0 : _a.id) !== stroke.id;
    const count = drawStrokeElement(
      ctx,
      stroke,
      this.plugin.settings,
      isComplete,
      this.strokePathCache,
      isComplete ? null : this.activeStrokeCache
    );
    if (count > 0) this.diagnostics.lastOutlinePointCount = count;
  }
  drawImage(ctx, item) {
    const image = this.boardAssets.get(item.path);
    const renderSource = this.canvas ? this.boardAssets.getRenderSource(item.path, item.width * this.data.camera.zoom, item.height * this.data.camera.zoom) : void 0;
    drawImageElement(ctx, item, image, renderSource);
  }
  drawEraserPreview(ctx) {
    if (this.tool !== "eraser" || !this.eraserPreview) return;
    drawEraserPreviewOverlay(ctx, this.eraserPreview, this.plugin.settings.eraser.size, this.data.camera.zoom);
  }
  drawSelection(ctx) {
    if (this.tool !== "select") return;
    drawSelectionOverlay(
      ctx,
      this.selectionActions.selectedElements(),
      this.selection.bounds(this.data.elements),
      this.selection.editMode,
      this.selection.dragView,
      this.data.camera.zoom
    );
  }
  createPersistentStroke(point) {
    this.activeStrokeCache.clear();
    this.holdShapeScheduler.clear();
    const kind = this.tool === "ballpoint" || this.tool === "highlighter" ? this.tool : "pen";
    const brush2 = structuredClone(this.plugin.settings.brushes[kind]);
    const stroke = {
      id: makeId("stroke"),
      type: "stroke",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      tool: kind,
      color: brush2.color,
      size: brush2.size,
      opacity: brush2.opacity,
      brush: brush2,
      points: [point]
    };
    this.holdShapeScheduler.setAnchor(stroke.id, point);
    return stroke;
  }
  createLaserStroke(point) {
    this.laserController.onInputStart(this.laserInput(point));
    this.activeInputPersistent = false;
    this.ensureLaserAnimation();
  }
  appendLaserPoint(point) {
    this.laserController.onInputMove(this.laserInput(point));
  }
  completeLaserStroke() {
    if (!this.laserController.isDrawing) return;
    this.laserController.complete();
    this.ensureLaserAnimation();
  }
  finishLaserStroke(point) {
    this.laserController.onInputEnd(this.laserInput(point));
    this.ensureLaserAnimation();
  }
  laserInput(point) {
    var _a;
    return {
      pointerId: (_a = this.drawingPointer) != null ? _a : -1,
      point,
      source: this.activeInputSource === "touch" ? "stylus-touch" : "pointer"
    };
  }
  ensureLaserAnimation() {
    if (this.laserFrame || !this.laserController.hasStrokes) return;
    const animate = () => {
      this.laserFrame = 0;
      this.laserController.pruneExpired();
      this.scheduleRender();
      if (this.laserController.hasStrokes) this.laserFrame = window.requestAnimationFrame(animate);
    };
    this.laserFrame = window.requestAnimationFrame(animate);
  }
  clearLaserStrokes() {
    if (this.laserFrame) window.cancelAnimationFrame(this.laserFrame);
    this.laserFrame = 0;
    this.laserController.clear();
    this.scheduleRender();
  }
  startSelection(pointerId, screen2, additive) {
    this.selectionActions.startSelection(pointerId, screen2, additive);
  }
  updateSelection(point) {
    this.selectionActions.updateSelection(point);
  }
  finishSelection(point) {
    return this.selectionActions.finishSelection(point);
  }
  selectionCandidates(point) {
    return this.selectionActions.selectionCandidates(point);
  }
  cancelSelection() {
    this.selectionActions.cancelSelection();
  }
  deleteSelection() {
    this.selectionActions.deleteSelection();
  }
  duplicateSelection() {
    this.selectionActions.duplicateSelection();
  }
  pasteCopiedElements() {
    this.selectionActions.pasteCopiedElements();
  }
  settleInputForCommand() {
    if (this.selection.activePointerId !== null) this.cancelSelection();
    if (this.drawingPointer !== null || this.penPointer !== null || this.stylusTouchId !== null) {
      this.finishActiveInput(this.activeInputPersistent);
    }
    this.eraserPreview = null;
  }
  finishInputForBackground() {
    this.cancelSelection();
    this.finishActiveInput(false);
    this.eraserPreview = null;
    this.clearLaserStrokes();
  }
  // ===== FROZEN APPLE PENCIL INPUT BLOCK (SHA-256 verified by scripts/check-release.mjs) =====
  onCanvasPointerDown(event) {
    if (!isStylusPointer(event)) event.preventDefault();
    try {
      this.canvas.setPointerCapture(event.pointerId);
      this.traceInput("pointercapture-set", `id=${event.pointerId} type=${event.pointerType || "unknown"}`);
    } catch (error) {
      this.traceInput("pointercapture-unavailable", `id=${event.pointerId} ${error instanceof Error ? error.name : "unknown"}`);
    }
    this.onPointerDown(event);
  }
  onCanvasPointerUp(event, kind) {
    if (event.pointerType !== "pen" && !this.stylusPointerIds.has(event.pointerId)) event.preventDefault();
    this.onPointerUp(event, kind);
  }
  onCanvasPointerMove(event) {
    if (this.useIosTouchEvents && shouldRecoverPenPointerMove(
      event,
      this.drawingPointer !== null,
      this.isCanvasInputEvent(event)
    )) {
      this.recoveredPointerStarts += 1;
      this.inputToolMetrics.recordRecovery(this.tool, "pointer-move");
      this.traceInput("pointerdown-recovered-from-move", this.pointerDetails(event));
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        this.traceInput("recovery-capture-unavailable", `id=${event.pointerId} ${error instanceof Error ? error.name : "unknown"}`);
      }
      this.onPointerDown(event);
    }
    if (event.pointerType !== "pen" && !this.stylusPointerIds.has(event.pointerId)) event.preventDefault();
    this.onPointerMove(event);
  }
  onLostPointerCapture(event) {
    this.traceInput("pointercapture-lost", this.pointerDetails(event));
    if (this.drawingPointer !== event.pointerId) return;
    this.finishActiveInput(this.activeInputPersistent);
  }
  onPointerDown(event) {
    this.traceInput("pointerdown", this.pointerDetails(event));
    if (this.activeInputSource === "touch" && this.drawingPointer === event.pointerId) {
      this.traceInput("pointerdown-late-after-touch-fallback", `id=${event.pointerId}`);
      return;
    }
    if (this.useIosTouchEvents && event.pointerType === "pen") {
      this.penPointerStarts += 1;
      if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed) {
        this.traceInput("pointerdown-ignored", "native Stylus Touch is authoritative");
        this.recordPointerEvent("ignored-down", event);
        return;
      }
    }
    if (!this.useIosTouchEvents) this.canvas.focus({ preventScroll: true });
    const screen2 = this.eventPoint(event);
    if (this.tool === "eraser") this.eraserPreview = this.screenToWorld(screen2);
    const stylus = isStylusPointer(event);
    if (event.pointerType === "touch" && !stylus) {
      if (this.penPointer !== null) return;
      this.recordPointerEvent("down", event);
      this.recordInput(event);
      this.touchPointers.set(event.pointerId, screen2);
      this.resetTouchGesture();
      event.preventDefault();
      return;
    }
    if (event.button !== 0 && !stylus) return;
    window.clearTimeout(this.saveTimer);
    if (this.drawingPointer !== null) this.finishActiveInput(false);
    if (stylus) this.stylusPointerIds.add(event.pointerId);
    this.recordPointerEvent("down", event);
    this.recordInput(event, 1, stylus && event.pointerType !== "pen" ? "pen (touch\u517C\u5BB9)" : void 0);
    if (stylus) {
      this.penPointer = event.pointerId;
      this.touchPointers.clear();
      this.resetTouchGesture();
    }
    if (this.tool === "hand" || event.button === 1 || event.button === 2) {
      this.activeInputSource = "pointer";
      this.drawingPointer = event.pointerId;
      this.activePointerStartedAt = event.timeStamp;
      this.lastTouchCenter = screen2;
      return;
    }
    this.activeInputSource = "pointer";
    this.drawingPointer = event.pointerId;
    this.activePointerStartedAt = event.timeStamp;
    if (this.tool === "select") {
      this.startSelection(event.pointerId, screen2, event.shiftKey || event.ctrlKey || event.metaKey);
      if (!stylus) event.preventDefault();
      return;
    } else if (this.tool === "eraser") {
      this.activeInputPersistent = false;
      this.lastEraserPoint = null;
      this.pushHistory();
      this.eraseAlongPath(this.screenToWorld(screen2));
    } else if (this.tool === "laser") {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "pointer");
      const world = this.screenToWorld(screen2);
      this.createLaserStroke(this.makePoint(world, event));
    } else {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "pointer");
      this.activeInputPersistent = true;
      this.markDirty(false);
      const world = this.screenToWorld(screen2);
      this.currentStroke = this.createPersistentStroke(this.makePoint(world, event));
      this.data.elements.push(this.currentStroke);
      this.spatialIndex.upsert(this.currentStroke);
    }
    if (!stylus) event.preventDefault();
    this.scheduleRender();
  }
  onPointerMove(event) {
    if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed && event.pointerType === "pen") {
      this.traceMove("pointermove-ignored", this.pointerDetails(event));
      return;
    }
    if (this.useIosTouchEvents && event.pointerType === "pen") this.traceMove("pointermove", this.pointerDetails(event));
    const screen2 = this.eventPoint(event);
    if (this.tool === "eraser") {
      this.eraserPreview = this.screenToWorld(screen2);
      this.scheduleRender();
    }
    const stylus = event.pointerType === "pen" || this.stylusPointerIds.has(event.pointerId);
    if (event.pointerType === "touch" && !stylus) {
      if (this.penPointer !== null) return;
      if (!this.touchPointers.has(event.pointerId)) return;
      this.recordInput(event);
      this.touchPointers.set(event.pointerId, screen2);
      this.updateTouchGesture();
      event.preventDefault();
      return;
    }
    if (this.drawingPointer !== event.pointerId) return;
    if (this.tool === "hand") {
      this.recordInput(event);
      if (this.lastTouchCenter) {
        this.data.camera.x += screen2.x - this.lastTouchCenter.x;
        this.data.camera.y += screen2.y - this.lastTouchCenter.y;
      }
      this.lastTouchCenter = screen2;
      this.markDirty();
      this.scheduleRender();
      return;
    }
    if (this.tool === "eraser") {
      for (const sample of this.pointerSamples(event)) this.eraseAlongPath(this.screenToWorld(this.eventPoint(sample)));
    } else if (this.tool === "select" && this.selection.activePointerId !== null) {
      this.updateSelection(this.screenToWorld(screen2));
    } else if (this.tool === "laser" && this.laserController.isDrawing) {
      const samples = this.pointerSamples(event);
      this.recordInput(event, samples.length, stylus && event.pointerType !== "pen" ? "pen (touch\u517C\u5BB9)" : void 0);
      for (const sample of samples) {
        this.appendLaserPoint(this.makePoint(this.screenToWorld(this.eventPoint(sample)), sample, 0.5));
      }
    } else if (this.currentStroke) {
      const samples = this.pointerSamples(event);
      this.recordInput(event, samples.length, stylus && event.pointerType !== "pen" ? "pen (touch\u517C\u5BB9)" : void 0);
      this.appendStrokeSamples(samples);
    }
    if (!stylus) event.preventDefault();
    this.scheduleRender();
  }
  onPointerUp(event, kind = "up") {
    this.traceInput(`pointer${kind}`, this.pointerDetails(event));
    if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed && event.pointerType === "pen") {
      this.traceInput(`pointer${kind}-ignored`, "native Stylus Touch is authoritative");
      return;
    }
    this.recordPointerEvent(kind, event);
    const stylus = event.pointerType === "pen" || this.stylusPointerIds.has(event.pointerId);
    if (event.pointerType === "touch" && !stylus) {
      this.touchPointers.delete(event.pointerId);
      this.resetTouchGesture();
      this.scheduleSave(900);
      return;
    }
    this.stylusPointerIds.delete(event.pointerId);
    if (this.drawingPointer !== event.pointerId) return;
    if (event.timeStamp < this.activePointerStartedAt) return;
    if (this.tool === "select" && this.selection.activePointerId !== null) {
      if (kind === "cancel") {
        this.cancelSelection();
        this.finishActiveInput(false);
        return;
      }
      const changed = this.finishSelection(this.screenToWorld(this.eventPoint(event)));
      this.finishActiveInput(changed);
      return;
    }
    if (this.tool === "eraser" && kind !== "cancel") this.eraseAlongPath(this.screenToWorld(this.eventPoint(event)));
    if (this.currentStroke) this.appendStrokeSamples([event]);
    if (this.laserController.isDrawing) {
      this.finishLaserStroke(this.makePoint(this.screenToWorld(this.eventPoint(event)), event, 0.5));
    }
    this.finishActiveInput(this.activeInputPersistent);
  }
  finishActiveInput(scheduleSave) {
    const completedStroke = this.currentStroke;
    const completedSource = this.activeInputSource;
    const completedDiagnosticTool = this.activeDiagnosticTool;
    const completedLaser = this.laserController.isDrawing;
    if (this.selection.activePointerId !== null) this.cancelSelection();
    if (this.laserController.isDrawing) this.completeLaserStroke();
    this.drawingPointer = null;
    this.penPointer = null;
    this.stylusTouchId = null;
    this.stylusPointerIds.clear();
    this.activePointerStartedAt = 0;
    this.activeInputSource = null;
    this.currentStroke = null;
    this.activeDiagnosticTool = null;
    this.lastTouchCenter = null;
    this.lastEraserPoint = null;
    if (completedStroke) {
      const index = this.data.elements.findIndex((element) => element.id === completedStroke.id);
      if (index >= 0) {
        this.history.recordApplied(new InsertElementsCommand([{ index, element: completedStroke }], "\u4E66\u5199\u7B14\u8FF9"));
        this.spatialIndex.upsert(completedStroke);
        if (this.useIosTouchEvents && this.iosStylusTouchConfirmed && completedSource === "pointer") {
          this.pointerFallbackStrokes += 1;
        }
      }
      if (this.useIosTouchEvents) this.keepPresentationActive(650);
      this.invalidateSceneCache();
    } else {
      this.history.commit(this.data);
    }
    if (completedStroke || completedLaser) this.inputToolMetrics.recordCompletion(completedDiagnosticTool);
    this.scheduleRender();
    if (scheduleSave) this.scheduleSave(this.useIosTouchEvents ? 3e3 : 900);
    this.activeInputPersistent = true;
    this.traceInput("input-finished", `source=${completedSource != null ? completedSource : "none"} savedLater=${scheduleSave ? 1 : 0}`);
  }
  keepPresentationActive(durationMs) {
    this.presentationUntil = Math.max(this.presentationUntil, performance.now() + durationMs);
    if (this.presentationFrame) return;
    const tick = () => {
      this.presentationFrame = 0;
      if (performance.now() >= this.presentationUntil || document.visibilityState !== "visible") return;
      this.presentationRecoveryFrames += 1;
      this.scheduleRender();
      this.presentationFrame = window.requestAnimationFrame(tick);
    };
    this.presentationFrame = window.requestAnimationFrame(tick);
  }
  onTouchStart(event, allowPointerFallback = false) {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    this.traceInput("touchstart-raw", this.touchDetails(event));
    const touch = findStylusTouch(event.changedTouches, this.iosStylusTouchConfirmed);
    if (!touch) {
      this.traceInput("touchstart-rejected", "no stylus candidate");
      return;
    }
    this.stylusTouchStarts += 1;
    this.traceInput("touchstart-accepted", `id=${touch.identifier} force=${this.traceNumber(touch.force, 3)}`);
    this.iosStylusTouchConfirmed = true;
    window.clearTimeout(this.saveTimer);
    if (this.activeInputSource === "pointer" && this.penPointer !== null) {
      this.stylusHandoffs += 1;
      this.stylusTouchId = touch.identifier;
      this.drawingPointer = touch.identifier;
      this.penPointer = touch.identifier;
      this.activeInputSource = "touch";
      this.activePointerStartedAt = event.timeStamp;
      this.lastInputType = "stylus touch";
      this.pencilDetected = true;
      this.lastPressure = touch.force;
      this.selection.transferPointer(touch.identifier);
      if (this.currentStroke) {
        const world2 = this.screenToWorld(this.touchPoint(touch));
        const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
        if (Math.hypot(world2.x - previous.x, world2.y - previous.y) > 0.05) {
          this.currentStroke.points.push({ x: world2.x, y: world2.y, pressure: touch.force || previous.pressure, time: event.timeStamp });
        }
      } else if (this.laserController.isDrawing) {
        const world2 = this.screenToWorld(this.touchPoint(touch));
        this.appendLaserPoint({ x: world2.x, y: world2.y, pressure: touch.force || 0.5, time: event.timeStamp });
      }
      this.scheduleDiagnostics();
      return;
    }
    if (this.drawingPointer !== null) this.finishActiveInput(false);
    this.stylusTouchId = touch.identifier;
    this.activeInputSource = "touch";
    this.drawingPointer = touch.identifier;
    this.penPointer = touch.identifier;
    this.activePointerStartedAt = event.timeStamp;
    this.lastInputType = "stylus touch";
    this.pencilDetected = true;
    this.lastPressure = touch.force;
    this.recentPointerEvents.push(`down \xB7 stylus #${touch.identifier}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    const world = this.screenToWorld(this.touchPoint(touch));
    if (this.tool === "eraser") this.eraserPreview = world;
    if (this.tool === "select") {
      this.startSelection(touch.identifier, this.touchPoint(touch), false);
    } else if (this.tool === "eraser") {
      this.activeInputPersistent = false;
      this.lastEraserPoint = null;
      this.pushHistory();
      this.eraseAlongPath(world);
    } else if (this.tool === "hand") {
      this.activeInputPersistent = true;
      this.lastTouchCenter = this.touchPoint(touch);
    } else if (this.tool === "laser") {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "touch");
      this.createLaserStroke({ x: world.x, y: world.y, pressure: touch.force > 0 ? touch.force : 0.5, time: event.timeStamp });
    } else {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "touch");
      this.activeInputPersistent = true;
      this.markDirty(false);
      this.currentStroke = this.createPersistentStroke({
        x: world.x,
        y: world.y,
        pressure: touch.force > 0 ? touch.force : 0.25,
        time: event.timeStamp
      });
      this.data.elements.push(this.currentStroke);
      this.spatialIndex.upsert(this.currentStroke);
    }
    this.scheduleDiagnostics();
    this.scheduleRender();
  }
  onTouchMove(event, allowPointerFallback = false) {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    if (this.stylusTouchId === null) {
      this.traceMove("touchmove-no-active", this.touchDetails(event));
      return;
    }
    const touch = findTouch(event.touches, this.stylusTouchId);
    if (!touch) {
      this.traceInput("touchmove-orphan", this.touchDetails(event));
      this.orphanedStylusRecoveries += 1;
      this.finishActiveInput(this.activeInputPersistent);
      this.scheduleDiagnostics();
      return;
    }
    this.traceMove("touchmove", this.touchDetails(event));
    const screen2 = this.touchPoint(touch);
    if (this.tool === "eraser") this.eraserPreview = this.screenToWorld(screen2);
    this.updateTouchSampleRate(touch, event.timeStamp);
    if (this.tool === "hand") {
      if (this.lastTouchCenter) {
        this.data.camera.x += screen2.x - this.lastTouchCenter.x;
        this.data.camera.y += screen2.y - this.lastTouchCenter.y;
      }
      this.lastTouchCenter = screen2;
      this.markDirty();
    } else if (this.tool === "select" && this.selection.activePointerId !== null) {
      this.updateSelection(this.screenToWorld(screen2));
    } else if (this.tool === "eraser") {
      this.eraseAlongPath(this.screenToWorld(screen2));
    } else if (this.tool === "laser" && this.laserController.isDrawing) {
      const world = this.screenToWorld(screen2);
      this.appendLaserPoint({
        x: world.x,
        y: world.y,
        pressure: touch.force > 0 ? touch.force : 0.5,
        time: event.timeStamp
      });
    } else if (this.currentStroke) {
      const world = this.screenToWorld(screen2);
      const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
      if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.12) {
        this.currentStroke.points.push({
          x: world.x,
          y: world.y,
          pressure: touch.force > 0 ? touch.force : previous.pressure,
          time: event.timeStamp
        });
      }
    }
    this.scheduleDiagnostics();
    this.scheduleRender();
  }
  onTouchEnd(event, kind, allowPointerFallback = false) {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    if (this.stylusTouchId === null) {
      this.traceInput(`touch${kind}-no-active`, this.touchDetails(event));
      return;
    }
    this.traceInput(`touch${kind}-raw`, this.touchDetails(event));
    const touch = findTouch(event.changedTouches, this.stylusTouchId);
    if (!touch) {
      if (shouldRecoverMissingStylus(event.touches, event.changedTouches, this.stylusTouchId)) {
        this.traceInput(`touch${kind}-orphan`, "active identifier absent from all lists");
        this.orphanedStylusRecoveries += 1;
        this.finishActiveInput(this.activeInputPersistent);
        this.scheduleDiagnostics();
      }
      return;
    }
    if (event.timeStamp < this.activePointerStartedAt) {
      this.traceInput(`touch${kind}-late`, `started=${this.activePointerStartedAt.toFixed(1)}`);
      return;
    }
    if (this.tool === "select" && this.selection.activePointerId !== null) {
      if (kind === "cancel") {
        this.cancelSelection();
        this.stylusTouchId = null;
        this.finishActiveInput(false);
        return;
      }
      const changed = this.finishSelection(this.screenToWorld(this.touchPoint(touch)));
      this.recentPointerEvents.push(`${kind} \xB7 stylus #${touch.identifier}`);
      if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
      this.stylusTouchId = null;
      this.finishActiveInput(changed);
      return;
    } else if (this.tool === "eraser" && kind !== "cancel") {
      this.eraseAlongPath(this.screenToWorld(this.touchPoint(touch)));
    } else if (this.currentStroke) {
      const world = this.screenToWorld(this.touchPoint(touch));
      const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
      if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.05) {
        this.currentStroke.points.push({ x: world.x, y: world.y, pressure: previous.pressure, time: event.timeStamp });
      }
    } else if (this.laserController.isDrawing) {
      const world = this.screenToWorld(this.touchPoint(touch));
      this.finishLaserStroke({ x: world.x, y: world.y, pressure: touch.force || 0.5, time: event.timeStamp });
    }
    this.recentPointerEvents.push(`${kind} \xB7 stylus #${touch.identifier}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    this.stylusTouchId = null;
    this.eraserPreview = null;
    this.finishActiveInput(this.activeInputPersistent);
  }
  touchPoint(touch) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  }
  // ===== END FROZEN APPLE PENCIL INPUT BLOCK =====
  pointerSamples(event) {
    let samples = [];
    if (typeof event.getCoalescedEvents === "function") {
      try {
        samples = event.getCoalescedEvents();
      } catch (e) {
      }
    }
    const last = samples[samples.length - 1];
    if (!last || last.timeStamp !== event.timeStamp || last.clientX !== event.clientX || last.clientY !== event.clientY) {
      samples.push(event);
    }
    return samples.sort((a, b) => a.timeStamp - b.timeStamp);
  }
  appendStrokeSamples(samples) {
    var _a;
    const stroke = this.currentStroke;
    if (!stroke) return;
    let appended = false;
    for (const sample of samples) {
      const world = this.screenToWorld(this.eventPoint(sample));
      const previous = stroke.points[stroke.points.length - 1];
      if (!previous || Math.hypot(world.x - previous.x, world.y - previous.y) > 0.18) {
        stroke.points.push(this.makePoint(world, sample, (_a = previous == null ? void 0 : previous.pressure) != null ? _a : 0.25));
        appended = true;
      }
    }
    if (appended) {
      this.holdShapeScheduler.schedule(
        stroke,
        this.data.camera.zoom,
        () => this.plugin.settings.holdToShape,
        (target) => this.currentStroke === target && (this.drawingPointer !== null || this.penPointer !== null || this.stylusTouchId !== null),
        (target) => {
          this.activeStrokeCache.invalidate(target.id);
          this.strokePathCache.delete(target.id);
          this.spatialIndex.upsert(target);
          this.scheduleRender();
        }
      );
    }
  }
  resetTouchGesture() {
    this.viewport.resetTouchGesture(this.touchPointers);
  }
  updateTouchGesture() {
    this.viewport.updateTouchGesture(this.touchPointers);
  }
  eraseAt(point) {
    if (!this.editingAllowed) return;
    const radius = this.plugin.settings.eraser.size / 2 / this.data.camera.zoom;
    this.eraseSamplesAt([point], radius);
  }
  eraseAlongPath(point) {
    if (!this.editingAllowed) return;
    const radius = this.plugin.settings.eraser.size / 2 / this.data.camera.zoom;
    const samples = sampleEraserPath(this.lastEraserPoint, point, radius * 0.7);
    this.lastEraserPoint = point;
    if (!samples.length) return;
    this.eraseSamplesAt(samples, radius);
  }
  eraseSamplesAt(samples, radius) {
    const nextElements = eraseStrokeSamplesBatch(
      this.data.elements,
      samples,
      radius,
      this.plugin.settings.eraser.mode === "stroke",
      this.spatialIndex,
      this.strokePathCache,
      () => makeId("stroke")
    );
    if (!nextElements) return;
    this.data.elements = nextElements;
    this.activeInputPersistent = true;
    this.markDirty();
    this.scheduleRender();
  }
  pushHistory() {
    this.history.beginElements(this.data);
  }
  submitEdit(command, alreadyApplied = false) {
    const next = this.edits.submit(this.data, command, alreadyApplied);
    if (!next) return false;
    this.acceptCommittedEdit(next);
    return true;
  }
  acceptCommittedEdit(next) {
    const previous = this.data.elements;
    this.data = next;
    applyIncrementalIndexAndCacheDiff(previous, next.elements, this.spatialIndex, this.strokePathCache);
    this.markDirty();
  }
  undo() {
    this.replayEdit("undo");
  }
  redo() {
    this.replayEdit("redo");
  }
  replayEdit(direction) {
    if (!this.editingAllowed) return;
    this.settleInputForCommand();
    const next = this.edits[direction](this.data);
    if (!next) return;
    this.acceptCommittedEdit(next);
    this.selection.clear();
    this.scheduleSave();
    this.scheduleRender();
  }
  onKeyDown(event) {
    handleBoardKeyDown(event, {
      hasSelection: () => this.selection.selectedIds.size > 0,
      hasClipboard: () => this.elementClipboard.length > 0,
      isBoardMenuOpen: () => Boolean(this.boardMenuEl && !this.boardMenuEl.hidden),
      hideBoardMenu: () => this.hideBoardMenu(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      duplicateSelection: () => this.duplicateSelection(),
      copySelection: () => this.selectionActions.copySelection(),
      pasteCopiedElements: () => this.pasteCopiedElements(),
      deleteSelection: () => this.deleteSelection(),
      clearSelection: () => {
        this.cancelSelection();
        this.selection.clear();
        this.scheduleRender();
      },
      setTool: (tool) => this.setTool(tool)
    });
  }
  openImagePicker() {
    this.imageInput.value = "";
    try {
      if (typeof this.imageInput.showPicker === "function") this.imageInput.showPicker();
      else this.imageInput.click();
    } catch (e) {
      this.imageInput.click();
    }
  }
  registerImageDropTarget(target) {
    this.uiEvents.registerDomEvent(target, "dragover", (event) => this.acceptImageDrop(event));
    this.uiEvents.registerDomEvent(target, "drop", (event) => this.receiveImageDrop(event));
  }
  registerInputDocumentDropTarget(target) {
    this.uiEvents.registerDomEvent(target, "dragover", (event) => this.acceptImageDrop(event), { capture: true });
    this.uiEvents.registerDomEvent(target, "drop", (event) => {
      this.receiveImageDrop(event);
      if (event.defaultPrevented) event.stopPropagation();
    }, { capture: true });
  }
  acceptImageDrop(event) {
    if (!acceptsFileTransfer(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }
  receiveImageDrop(event) {
    if (!acceptsFileTransfer(event.dataTransfer)) return;
    event.preventDefault();
    const files = imageFilesFromTransfer(event.dataTransfer);
    if (!files.length) {
      new import_obsidian17.Notice("\u5DF2\u6536\u5230\u5916\u90E8\u6587\u4EF6\uFF0C\u4F46\u7CFB\u7EDF\u672A\u63D0\u4F9B\u53EF\u5BFC\u5165\u7684\u56FE\u7247\u6570\u636E\u3002\u8BF7\u4F7F\u7528\u201C\u63D2\u5165\u56FE\u7247\u201D\u6216\u957F\u6309\u7C98\u8D34\u3002", 5e3);
      return;
    }
    void this.importImages(files, this.screenToWorld(this.eventPoint(event)));
  }
  async importImages(files, placement) {
    await this.ioController.importImages(files, placement);
  }
  cancelImageImports(session) {
    this.ioController.cancelImports(session);
  }
  async inspectAndRecoverImages() {
    await this.ioController.inspectAndRecoverImages();
  }
  async recoverImagePaths(paths, expectedSession) {
    await this.ioController.recoverImagePaths(paths, expectedSession);
  }
  openExportModal() {
    this.ioController.openExportModal();
  }
  async createRepairCopyFromDamaged() {
    await this.ioController.createRepairCopyFromDamaged();
  }
  async createCompleteBackup() {
    await this.ioController.createCompleteBackup();
  }
  contentBounds() {
    return unionBounds(this.data.elements);
  }
  queueSave() {
    this.syncController.queueSave();
  }
  scheduleSave(delay = 1200) {
    this.syncController.scheduleSave(delay);
  }
  markDirty(invalidateScene = true) {
    this.syncController.markDirty(invalidateScene);
  }
  saveNow() {
    return this.syncController.saveNow();
  }
  checkExternalModify(file, session) {
    return this.syncController.checkExternalModify(file, session);
  }
  protectConflict(reason, session, externalContent) {
    return this.syncController.protectConflict(reason, session, externalContent);
  }
  eventPoint(event) {
    return this.viewport.eventPoint(event);
  }
  screenToWorld(point) {
    return this.viewport.screenToWorld(point);
  }
  makePoint(point, event, fallbackPressure = 0.25) {
    return {
      x: point.x,
      y: point.y,
      pressure: event.pressure > 0 ? event.pressure : fallbackPressure,
      time: event.timeStamp
    };
  }
};

// main.ts
var InfiniteBoardPlugin = class extends import_obsidian19.Plugin {
  constructor() {
    super(...arguments);
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.unsavedRecovery = new UnsavedBoardRecovery();
    this.welcomeService = new WelcomeGuideService(
      this.app,
      VIEW_TYPE,
      () => this.settings,
      () => this.saveSettings()
    );
  }
  async onload() {
    if (!runtimeMatchesManifest(this.manifest.version)) {
      new import_obsidian19.Notice(`Infinite Board \u6587\u4EF6\u5C1A\u672A\u540C\u6B65\u5B8C\u6574\uFF1A\u8FD0\u884C\u65F6\u4EE3\u7801 ${RUNTIME_VERSION}\uFF0C\u6E05\u5355 ${this.manifest.version}\u3002\u8BF7\u7B49\u5F85 Obsidian Sync \u5B8C\u6210\u540E\u5F7B\u5E95\u9000\u51FA\u5E76\u91CD\u65B0\u6253\u5F00 Obsidian\u3002`, 12e3);
    }
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new InfiniteBoardView(leaf, this));
    this.registerExtensions([BOARD_EXTENSION2], VIEW_TYPE);
    const syncMobileFocus = (leaf) => {
      const active = import_obsidian19.Platform.isPhone && (leaf == null ? void 0 : leaf.view.getViewType()) === VIEW_TYPE;
      document.body.classList.toggle("infinite-board-mobile-focus", active);
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", syncMobileFocus));
    this.app.workspace.onLayoutReady(() => syncMobileFocus(this.app.workspace.activeLeaf));
    this.addRibbonIcon("pen-tool", "\u65B0\u5EFA\u65E0\u9650\u753B\u5E03", () => void this.createBoard());
    registerPluginCommands(this, () => this.app.workspace.getActiveViewOfType(InfiniteBoardView));
    this.addSettingTab(new InfiniteBoardSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => void this.provisionWelcomeGuide());
  }
  onunload() {
    this.welcomeService.unloading = true;
    if (this.unsavedRecovery.size) {
      new import_obsidian19.Notice("\u63D2\u4EF6\u5185\u4ECD\u6709\u672A\u843D\u76D8\u7684\u4F1A\u8BDD\u6062\u590D\u5185\u5BB9\u3002\u9000\u51FA\u6216\u91CD\u8F7D\u53EF\u80FD\u4E22\u5931\uFF0C\u8BF7\u5148\u4FDD\u5B58\u6062\u590D\u526F\u672C\u3002", 15e3);
    }
    document.body.classList.remove("infinite-board-mobile-focus");
  }
  async saveUnsavedSnapshot(snapshot) {
    await saveEmergencyUnsavedSnapshot(this.app, this.unsavedRecovery, snapshot);
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  async loadSettings() {
    const loaded = await this.loadData();
    this.settings = mergeSettings(loaded);
  }
  async createBoard() {
    const folder = "Infinite Boards";
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const path = (0, import_obsidian19.normalizePath)(`${folder}/\u65E0\u9650\u753B\u5E03 ${stamp}.${BOARD_EXTENSION2}`);
    const file = await this.app.vault.create(path, serializeBoard(emptyBoard()));
    await this.app.workspace.getLeaf("tab").openFile(file);
  }
  refreshOpenViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof InfiniteBoardView) leaf.view.refreshPaperAppearance();
    }
  }
  provisionWelcomeGuide() {
    return this.welcomeService.provision();
  }
  openWelcomeGuide() {
    this.welcomeService.open();
  }
  createFreshWelcomeGuide() {
    return this.welcomeService.createFresh();
  }
};
