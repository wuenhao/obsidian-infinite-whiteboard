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
var import_obsidian21 = require("obsidian");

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
  favoriteBrushes: [
    { id: "preset-black-ball", kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft" },
    { id: "preset-blue-pen", kind: "pen", color: "#007aff", size: 3.6, opacity: 1, pressure: "strong" },
    { id: "preset-red-pen", kind: "pen", color: "#ff3b30", size: 3.2, opacity: 1, pressure: "standard" },
    { id: "preset-yellow-hl", kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.35, pressure: "off" }
  ],
  boardGroups: {},
  boardBookmarks: {},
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

// src/plugin/board-embed.ts
var import_obsidian = require("obsidian");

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

// src/rendering/stroke-paint.ts
function strokeCompositeOperation(_kind) {
  return "source-over";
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

// src/plugin/board-embed.ts
var PREVIEW_WIDTH = 560;
var PREVIEW_HEIGHT = 280;
function renderBoardPreviewToCanvas(canvas, board, settings, images = /* @__PURE__ */ new Map()) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = PREVIEW_WIDTH;
  const cssH = PREVIEW_HEIGHT;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bounds = unionBounds(board.elements);
  if (!bounds) {
    drawPaperBackground(ctx, cssW, cssH, { x: 0, y: 0, zoom: 1 }, settings.paper);
    return true;
  }
  const padding = 28;
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min(1.5, Math.min((cssW - padding * 2) / worldW, (cssH - padding * 2) / worldH));
  const offsetX = (cssW - worldW * scale) / 2 - bounds.minX * scale;
  const offsetY = (cssH - worldH * scale) / 2 - bounds.minY * scale;
  drawPaperBackground(ctx, cssW, cssH, { x: offsetX, y: offsetY, zoom: scale }, settings.paper);
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const cache = /* @__PURE__ */ new Map();
  for (const element of board.elements) {
    visitElement(element, {
      image: (image) => {
        const img = images.get(image.path);
        drawImageElement(ctx, image, img, img);
      },
      stroke: (stroke) => {
        drawStrokeElement(ctx, stroke, settings, true, cache, null);
      }
    });
  }
  ctx.restore();
  return true;
}
function loadEmbedImage(app, path) {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof import_obsidian.TFile)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (!value) img.src = "";
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 4e3);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = app.vault.getResourcePath(file);
  });
}
function registerBoardEmbedProcessor(plugin, getSettings) {
  plugin.registerMarkdownPostProcessor((el, ctx) => {
    const embeds = el.querySelectorAll(".internal-embed");
    for (const embed of Array.from(embeds)) {
      const src = embed.getAttribute("src");
      if (!src) continue;
      const target = plugin.app.metadataCache.getFirstLinkpathDest(src, ctx.sourcePath);
      if (!(target instanceof import_obsidian.TFile) || target.extension !== "board") continue;
      if (embed.dataset.infiniteBoardRendered === "true") continue;
      embed.dataset.infiniteBoardRendered = "true";
      const card = document.createElement("div");
      card.className = "infinite-board-embed-card";
      const canvas = card.createEl("canvas", {
        cls: "infinite-board-embed-canvas",
        attr: { "aria-label": `\u753B\u677F\u9884\u89C8\uFF1A${target.basename}` }
      });
      const footer = card.createDiv({ cls: "infinite-board-embed-footer" });
      const titleEl = footer.createSpan({ cls: "infinite-board-embed-title", text: target.basename });
      const metaEl = footer.createSpan({ cls: "infinite-board-embed-meta", text: "\u6B63\u5728\u8F7D\u5165\u9884\u89C8\u2026" });
      const openBtn = footer.createEl("button", {
        cls: "infinite-board-embed-open",
        text: "\u6253\u5F00\u753B\u677F",
        attr: { type: "button", "aria-label": `\u6253\u5F00\u753B\u677F ${target.basename}` }
      });
      openBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        void plugin.app.workspace.getLeaf("tab").openFile(target);
      });
      card.addEventListener("click", () => {
        void plugin.app.workspace.getLeaf("tab").openFile(target);
      });
      embed.empty();
      embed.appendChild(card);
      const child = new import_obsidian.MarkdownRenderChild(card);
      const decodedImages = /* @__PURE__ */ new Map();
      let disposed = false;
      child.register(() => {
        disposed = true;
        for (const img of decodedImages.values()) {
          img.onload = null;
          img.onerror = null;
          img.src = "";
        }
        decodedImages.clear();
        canvas.width = 1;
        canvas.height = 1;
      });
      ctx.addChild(child);
      void (async () => {
        try {
          const raw = await plugin.app.vault.read(target);
          if (disposed) return;
          const board = parseBoard(raw);
          const strokeCount = board.elements.filter((e) => e.type === "stroke").length;
          const imageElements = board.elements.filter((e) => e.type === "image");
          metaEl.setText(`${strokeCount} \u7B14\u8FF9 \xB7 ${imageElements.length} \u56FE\u7247`);
          renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages);
          const uniquePaths = [...new Set(imageElements.map((e) => e.path))].slice(0, 12);
          if (uniquePaths.length > 0) {
            await Promise.all(uniquePaths.map(async (path) => {
              const img = await loadEmbedImage(plugin.app, path);
              if (img && !disposed) decodedImages.set(path, img);
            }));
            if (!disposed && decodedImages.size > 0) {
              renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages);
            }
          }
        } catch (e) {
          if (disposed) return;
          titleEl.setText(target.basename);
          metaEl.setText("\u65E0\u6CD5\u9884\u89C8\uFF08\u70B9\u51FB\u6253\u5F00\u6216\u68C0\u67E5\u4FEE\u590D\u526F\u672C\uFF09");
        }
      })();
    }
  });
}

// src/plugin/commands.ts
var import_obsidian4 = require("obsidian");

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

// src/ui/board-modals.ts
var import_obsidian2 = require("obsidian");

// src/onboarding/guide-strokes.generated.ts
var GUIDE_STYLES = [["highlighter", "#f4c542", 24, 0.5], ["ballpoint", "#2a3440", 3.6, 1], ["highlighter", "#9ed0e6", 48.36, 0.38], ["ballpoint", "#1f4e6b", 3, 1], ["ballpoint", "#1f4e6b", 2.6, 1], ["ballpoint", "#2a3440", 1.6, 1], ["ballpoint", "#d1432d", 2, 1], ["ballpoint", "#d1432d", 2.1, 1], ["ballpoint", "#d1432d", 1.8, 1], ["highlighter", "#f4c542", 21.08, 0.38], ["ballpoint", "#1f4e6b", 2.4, 1], ["highlighter", "#8fd0e6", 14, 0.5], ["ballpoint", "#1f4e6b", 2.2, 1], ["ballpoint", "#1f4e6b", 2.3, 1], ["ballpoint", "#8fa1b0", 1.8, 1], ["ballpoint", "#d1432d", 2.4, 1], ["highlighter", "#f4c542", 14, 0.5], ["highlighter", "#f4a7a0", 21.08, 0.38], ["highlighter", "#f4a7a0", 14, 0.5], ["ballpoint", "#d1432d", 3, 1], ["ballpoint", "#2a3440", 1.9, 1]];
var GUIDE_META = { "width": 620, "height": 3338, "practice": { "x": 30, "y": 2758.8000000000006, "width": 560, "height": 210 }, "ids": { "0": "guide-cover", "4942": "guide-practice-box" } };
var GUIDE_STROKES = [[0, "220 791 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 0 50 -1 50 0 50 -2 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 49 -3 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -2 50 -1 50 -2 50 0 50 -1 50 0 50 0 50 1 50 1 50 2 50 2 50 2 50 3 50 2 50 1 50 2 50 1 49 2 50 2 50 1 50 0 50 1 50 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 50 -2 50 -3 50 -3 50 -3 50 -3 50 -3 51 -3"], [1, "431 279 79 1 79 -13 80 -13 61 -3"], [1, "333 470 79 -4 79 -13 81 -10 81 -10 81 -9 75 14"], [1, "537 297 19 67 -20 79 -23 77 -35 75 -46 68 -61 55 -68 33"], [1, "580 491 22 68 -11 79 10 78 73 27 80 0 79 -17 16 -75 2 -38"], [1, "1120 292 72 -9 14 46 -23 72 41 69 -39 34 -36 -12"], [1, "1076 263 31 69 2 81 0 82 -1 84 -6 82 -11 81 2 32"], [1, "1344 289 73 -25 80 0 -1 77 -18 80 -11 57"], [1, "1344 385 96 -22"], [1, "1337 483 96 -10"], [1, "1297 258 31 71 4 81 1 81 -2 80 -4 80 -6 80 59 -15 50 -38"], [1, "1537 501 -21 59 -51 38"], [1, "1337 498 51 65 55 61 59 57 67 43 99 13"], [1, "2068 218 8 63 -51 62 -63 64"], [1, "1875 405 36 65 4 83 4 82 15 95"], [1, "1905 419 78 11 82 -6 82 -7 81 -12 72 15 -11 80 -16 79 -16 80 -31 72 -4 46"], [1, "1934 557 65 1 79 -9 90 5"], [1, "1934 688 64 6 82 -6 102 -2"], [1, "2546 452 81 -3 79 -21 79 -10"], [1, "2642 214 38 48 1 81 1 82 -1 81 -2 83 -2 83 -9 82 2 61"], [1, "2657 472 -21 73 -37 72 -46 67 -38 46"], [1, "2702 513 57 48"], [1, "3033 281 -73 17 -91 60"], [1, "2803 333 29 68 -5 82 -11 82 -22 78 -36 72 -29 39"], [1, "2846 497 78 -21 77 -3 -16 80 -28 76 -47 64 -67 43 -43 11"], [1, "2844 546 56 60 50 66 59 58 73 32 56 10"], [2, "5608 648 -24 32 -25 32 -27 29 -32 23 -39 7 -40 -4 -39 -10 -37 -15 -33 -22 -27 -29 -17 -37 -11 -38 -6 -39 -1 -40 5 -40 13 -37 24 -32 29 -28 31 -25 34 -21 36 -18 38 -12 40 -2 39 6 38 13 36 16 35 20 33 23 30 26 25 31 17 36 6 39 0 40 -3 40 -6 40 -8 39 -8 39 -8 39 -7 38"], [3, "5199 891 18 -64 18 -63 19 -66 22 -67 22 -66 22 -66 45 -42 63 -26 63 -27 63 -30 61 16 55 42 52 47 -16 67 -18 67 -21 67 -26 62 -69 20 -67 22 -67 25 -65 27 -66 27 -68 27 -43 15"], [3, "5196 905 47 -50 47 -53 47 -55 47 -57 60 -69"], [3, "5464 591 4 2"], [3, "5588 361 46 -52 53 17 49 42 36 47 -57 55"], [4, "478 1096 -35 -2 -34 17 -35 12 -20 4"], [4, "357 1173 37 0 36 -8 36 -10 14 1"], [4, "291 1235 36 -1 36 -8 37 -5 38 -5 37 -5 37 -4 32 1 13 4"], [4, "403 1118 18 28 6 37 4 37 4 37 1 37 -9 36 -28 3 -22 -11"], [4, "699 1118 -5 34 -9 34"], [4, "715 1128 36 0 37 -5 37 -4 35 8 -27 31"], [4, "753 1200 36 -7 40 -5"], [4, "737 1154 7 29 -8 37 2 31 36 -9 37 -5 37 1 6 31 -8 37 -11 35 -29 1 -18 -14"], [4, "663 1299 36 0 37 -6 37 -6 35 6"], [4, "1018 1174 37 -3 36 -11 18 -1"], [4, "1058 1179 9 32 -10 43"], [4, "1006 1284 34 -1 34 -16 33 -16 12 -6"], [4, "1111 1202 35 0 37 -9 36 -8 10 20 -4 37 -6 37 -9 36 -25 19 -26 -16"], [4, "1158 1100 16 26 -4 37 -4 36 -10 36 -16 34 -21 31 -26 27 -39 26"], [4, "1399 1102 4 29 -23 30 -8 27 36 -11 31 -3"], [4, "1432 1152 23 37"], [4, "1374 1217 11 33 -2 38 -5 37 -4 21"], [4, "1389 1228 34 -6 19 16 1 37 1 37 -2 35 -31 -10"], [4, "1392 1263 32 -4"], [4, "1388 1295 36 -4"], [4, "1539 1120 -12 26 -34 21"], [4, "1482 1106 7 33 -1 38 16 31 37 5 31 -11 -1 -26"], [4, "1556 1243 -13 26 -37 18"], [4, "1484 1232 10 33 -2 37 6 37 35 12 38 0 26 -15 0 -39"], [4, "1789 1096 5 31 -17 33 -22 31 -24 28 -28 25 -23 15"], [4, "1813 1122 22 26 27 26 29 24 35 11 42 4"], [4, "1761 1225 14 30 -5 37 -17 33 -31 25"], [4, "1828 1197 14 28 4 37 2 37 1 37 3 34"], [4, "2104 1118 2 31 -18 33 -18 33 32 3 14 -5"], [4, "2135 1170 -5 32 -23 30 -22 30 29 1 21 -7"], [4, "2059 1331 34 -7 32 -18 26 -16"], [4, "2168 1157 37 -3 36 -9 26 6 -3 37 -11 36 -36 -1"], [4, "2205 1161 0 32 -19 32 -29 34"], [4, "2167 1273 16 30 8 44"], [4, "2187 1273 32 -5 36 -9 8 30 -13 21"], [4, "2200 1335 33 -11 42 -3"], [5, "302 1669 8 20 -2 24 -4 24 -6 23 -11 22 -10 14"], [5, "339 1645 7 20 -7 28"], [5, "313 1707 23 -8 12 -1"], [5, "311 1739 23 -7 5 18 -3 24 -2 24 2 9"], [5, "435 1665 -22 4 -24 14"], [5, "368 1676 8 20 -2 24 -5 24 -8 23 -12 21 -6 8"], [5, "384 1720 22 -7 21 2 -5 23 -9 22 -16 18 -21 11 -15 3"], [5, "380 1729 14 19 13 20 16 18 21 10 14 4"], [5, "528 1693 22 1 24 -4 23 -3 24 -4 30 0"], [5, "580 1641 12 14 1 24 -1 24 0 25 -1 24 0 24 -2 24 -1 28"], [5, "584 1698 -10 22 -14 19 -16 19 -17 16 -19 15 -8 4"], [5, "598 1699 13 19 16 19 17 17 20 12 24 4 10 2"], [5, "551 1776 23 1 24 -4 26 0"], [5, "843 1642 -21 6 -16 16 -9 20 -6 21 -4 22 0 22 2 21 8 21 18 12 22 3 21 -4 17 -14 11 -19 6 -21 5 -21 1 -22 -2 -22 -6 -21 -15 -15 -22 -4 -10 0"], [5, "934 1767 -2 16 2 -16"], [5, "1074 1646 -16 16 -15 15 -16 16 -15 16 -14 16 -13 18 3 17 22 3 22 -1 22 -2 22 -3 22 -2"], [5, "1075 1645 -3 22 -3 22 -4 22 -3 22 -3 22 -3 22 -4 21 -1 11"], [5, "1138 1769 -4 15 4 -15"], [5, "1233 1642 -21 7 -13 17 -1 22 15 15 21 6 21 6 19 9 13 18 2 22 -8 20 -15 15 -21 7 -22 1 -22 -4 -17 -12 -7 -21 4 -21 14 -18 17 -12 22 -6 21 -5 21 -7 13 -17 2 -22 -14 -15 -21 -4 -23 1"], [5, "1418 1646 -15 15 -15 16 -16 15 -15 16 -15 17 -13 17 4 17 22 3 22 -1 22 -3 22 -2 21 -2"], [5, "1418 1646 -3 22 -3 22 -4 22 -3 22 -3 21 -3 22 -3 22 -1 11"], [6, "2786 1563 26 -1 25 -1 25 -2 25 0 25 -1 25 -1 25 2 24 7 20 14 16 19 10 23 4 24 0 26 -1 25 0 25 0 24 0 25 -3 24 -8 23 -14 19 -19 15 -22 9 -23 4 -24 0 -24 0 -24 1 -24 1 -24 1 -25 1 -24 -1 -23 -7 -20 -14 -15 -18 -10 -22 -4 -24 0 -25 -1 -25 0 -25 -1 -26 0 -25 3 -26 10 -23 15 -20 20 -14 23 -9 25 -3 26 -1 25 -1 25 -1 18 -1"], [7, "2807 1599 24 18"], [7, "2781 1641 26 -1 25 -6 24 -3"], [7, "2785 1656 12 16"], [7, "2838 1644 -3 23 -9 11"], [7, "2752 1693 25 0 25 -6 26 -6 27 -2"], [7, "2767 1725 25 -2 26 -7 25 -5 11 1"], [7, "2810 1691 8 20 0 26 -1 26 -17 3 -8 -5"], [7, "2782 1735 -10 33"], [7, "2824 1732 20 13"], [7, "2915 1614 -7 18 -25 14"], [7, "2868 1644 9 22 -1 27 -4 26 -8 25 -12 24 -8 9"], [7, "2882 1689 22 -6 26 -6 26 1"], [7, "2909 1691 11 12 0 27 -1 26 -1 26 -1 32"], [8, "3070 1550 21 -21 21 -21 8 -8"], [8, "3090 1620 28 -9 32 -11"], [5, "3290 1661 23 0 24 -5 26 -4"], [5, "3294 1687 24 -1 24 -6 19 0"], [5, "3316 1633 10 18 0 24 -6 30"], [5, "3266 1716 24 -1 23 -5 24 -3 25 -3 21 2"], [5, "3318 1719 -17 15 -17 17 -18 16 -26 15"], [5, "3300 1740 2 24 -2 24 16 0 24 -15"], [5, "3362 1714 -6 18 -14 8"], [5, "3313 1727 17 11 17 17 17 16 20 14 24 4 14 0"], [5, "3521 1675 23 -1 24 -6 25 -3"], [5, "3480 1730 23 -1 24 -5 23 -5 24 -4 24 -4 24 -3 17 5"], [5, "3556 1720 9 16 2 24 1 24 -12 15 -18 -9"], [5, "3515 1754 -10 22 -9 13"], [5, "3597 1747 20 14 16 19"], [5, "3723 1682 22 1 24 -4 24 -4 23 -5 28 0"], [5, "3767 1632 12 14 1 24 1 24 0 25 0 24 -1 24 -1 24 0 24"], [5, "3776 1684 -10 21 -13 20 -16 19 -17 17 -25 18"], [5, "3786 1688 14 19 16 18 17 17 21 11 32 5"], [5, "3741 1765 24 0 24 -4 24 0"], [5, "3933 1667 9 19 -1 25 -2 24 -6 23 -9 23 -11 17"], [5, "3972 1640 8 20 -7 30"], [5, "3948 1703 22 -8 14 -1"], [5, "3947 1737 23 -7 7 16 -2 24 -1 24 2 13"], [5, "4072 1658 -22 4 -24 15"], [5, "4007 1671 9 20 -1 24 -3 24 -7 24 -11 21 -8 11"], [5, "4022 1714 21 -7 22 1 -3 24 -9 23 -14 19 -21 11 -18 4"], [5, "4017 1729 15 19 14 20 16 18 21 11 19 5"], [5, "4194 1642 21 16"], [5, "4173 1673 24 -1 24 -5 16 -2"], [5, "4178 1684 10 14"], [5, "4221 1680 -5 21 -7 8"], [5, "4145 1718 23 0 23 -5 24 -5 18 -1"], [5, "4161 1745 23 -2 24 -6 27 -3"], [5, "4197 1719 7 19 -2 24 -2 22 -20 -6"], [5, "4171 1757 -10 28"], [5, "4207 1754 17 11"], [5, "4290 1655 -8 17 -20 11"], [5, "4245 1680 7 21 -2 24 -5 23 -9 23 -15 21"], [5, "4261 1716 20 -5 24 -5 18 1"], [5, "4282 1718 8 12 -1 24 -2 25 -1 24 -2 19"], [5, "4365 1699 23 -3 29 -6"], [5, "4392 1648 10 15 0 24 -1 24 -1 24 -4 10"], [5, "4356 1758 21 -1 21 -12 23 -13"], [5, "4441 1644 18 18"], [5, "4495 1630 -2 18 -20 17"], [5, "4423 1680 11 21 5 23 3 9"], [5, "4432 1678 23 0 24 -5 24 -3 21 8 -8 22 -8 23"], [5, "4465 1679 6 20 -4 18"], [5, "4448 1695 11 12"], [5, "4495 1686 -12 22"], [5, "4445 1731 23 -4 32 0"], [5, "4442 1740 7 23 -2 24 -1 16"], [5, "4451 1745 22 -1 23 -1 2 24 0 24 -13 3"], [5, "4455 1774 30 -4"], [5, "4450 1800 23 -5 9 -1"], [9, "470 2495 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "279 2591 12 -28 12 -28 12 -29 12 -28 11 -29 12 -28 21 -18 28 -9 29 -9 28 -9 25 11 20 24 18 24 -11 29 -12 29 -11 29 -13 26 -30 7 -29 7 -29 7 -29 7 -29 7 -29 7 -19 4"], [10, "276 2592 22 -20 22 -20 22 -20 23 -20 28 -25"], [10, "413 2473 3 2"], [10, "470 2376 23 -21 23 10 22 22 15 24 -26 23"], [11, "720 2611 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "873 2406 39 0 40 -6 38 -5 7 31 -18 28"], [3, "820 2468 38 1 39 -6 40 -2 39 -1 40 -2 24 21 -14 37 -17 36 -37 -16"], [3, "932 2322 16 4 -3 39 -3 40 -3 39 -3 40 -3 40 -3 40 -3 36"], [3, "1008 2353 30 32"], [3, "1224 2332 -1 37 -8 39"], [3, "1238 2348 38 -2 39 -8 39 -6 38 3 -12 29 -10 10"], [3, "1283 2420 37 -11 44 -8"], [3, "1261 2376 10 30 -6 40 2 38 37 -13 39 -8 39 -5 18 26 -4 39 -6 39 -24 21 -32 -21"], [3, "1204 2537 38 -2 39 -10 39 -8 42 2"], [3, "1648 2401 38 -3 38 -11 28 -3"], [3, "1629 2328 11 28 -4 40 -5 39 -1 39 34 -12 38 -10 39 -6 33 9 -4 40 -5 39 -11 38 -31 0 -18 -12"], [3, "1574 2520 39 -1 38 -8 39 -8 39 -4 16 6"], [3, "1967 2352 38 3 40 -5 39 -6 33 -1"], [3, "1964 2405 19 31 5 39 9 35"], [3, "1982 2409 30 2 39 -7 39 -4 19 26 -9 39 -9 38"], [3, "2002 2453 39 -5 34 0"], [3, "2029 2416 11 31 -6 42"], [3, "2003 2503 38 -9 45 -8"], [3, "1920 2467 17 34 -2 39 13 27 39 -9 38 -6 39 -6 40 -3 27 -6"], [3, "2141 2462 15 29 -4 40 -4 39 -3 24"], [3, "2315 2343 2 35 -20 34 -19 19"], [3, "2324 2375 38 -9 24 -3"], [3, "2338 2390 24 21"], [3, "2418 2318 3 34 -21 33 -10 11"], [3, "2429 2354 39 -7 36 -9"], [3, "2431 2377 33 25"], [3, "2436 2424 -37 2 -35 18 -42 14"], [3, "2315 2488 39 -2 39 -9 38 -11 20 -2"], [3, "2281 2548 39 -4 39 -10 38 -9 39 -8 39 -6 29 4"], [3, "2363 2452 15 31 -1 40 3 40 23 30 39 6 39 -2 39 -8 15 -29 -1 -33"], [12, "330 3109 6 -27 5 -26 14 -23 20 -19 19 -19 19 -20 19 -19 20 -19 19 -19 20 -18 25 3 12 20 -19 20 -19 21 -19 20 -19 21 -19 20 -18 21 -19 20 -22 16 -23 14 -25 15"], [12, "454 2935 19 20 19 20 12 12"], [12, "339 3124 28 0 27 1 28 0 27 0 27 0 28 0"], [13, "814 2883 11 26 0 29 0 30 -1 30 -2 30 -3 29 2 18"], [13, "830 2888 25 1 29 -6 29 -5 29 -4 26 6 1 26 0 30 0 29 2 30 1 30 -1 29 0 23"], [13, "859 2903 12 25 3 11"], [13, "872 2907 25 -3 25 1 -8 15"], [13, "881 2930 26 -3 22 -1"], [13, "861 2952 7 28 -2 35"], [13, "875 2954 28 -5 26 3 1 30 0 28"], [13, "890 2966 10 23 -6 30 -18 23 -20 7"], [13, "910 3017 26 23"], [13, "832 3070 20 -6 30 -3 30 -3 30 -3 20 -1"], [13, "1079 2925 29 -4 31 -7"], [13, "1083 2979 28 -6 27 -6"], [13, "1098 2925 9 25 0 30 -3 34"], [13, "1072 3036 26 -3 26 -14 23 -14"], [13, "1157 2903 3 24 -17 28"], [13, "1166 2932 29 -6 29 -8 13 -1"], [13, "1138 2975 29 -3 29 -6 29 -5 29 -2 11 2"], [13, "1187 2863 14 14 1 30 0 29 0 30 1 29 0 30 -2 29 0 36"], [13, "1206 2972 -19 22 -17 24 -20 22 -23 17"], [13, "1209 2974 16 24 19 22 24 16 29 7"], [13, "1381 2879 3 26 -14 26 -16 16"], [13, "1394 2914 29 -7 19 -3"], [13, "1403 2927 19 16"], [13, "1460 2870 3 25 -15 25 -9 10"], [13, "1476 2896 30 -5 29 -7"], [13, "1477 2917 27 19"], [13, "1481 2953 -28 1 -27 14 -35 12"], [13, "1385 3000 29 0 29 -7 29 -8 18 -2"], [13, "1365 3046 29 -2 29 -7 28 -7 29 -6 30 -5 28 2"], [13, "1425 2971 13 23 -1 29 3 30 15 25 28 7 30 -1 29 -4 21 -14 -3 -37"], [5, "816 3235 -3 22 -7 25"], [5, "823 3247 24 -1 23 -4 24 -3 24 1 -5 18 -9 7"], [5, "851 3290 23 -5 29 -5"], [5, "840 3262 4 18 -5 23 -3 24 23 -6 24 -4 24 -2 14 12 -5 24 -5 23 -12 21 -25 -16"], [5, "791 3359 24 0 24 -5 23 -5 28 3"], [5, "1096 3235 11 18 -2 24 0 24 1 25 0 24 0 24 -11 15 -26 -13"], [5, "1053 3296 -10 22 -14 21"], [5, "1147 3300 19 15 17 26"], [5, "1299 3226 25 19"], [5, "1261 3255 -6 22 -7 18"], [5, "1265 3267 22 -4 24 -3 24 -2 24 -1 10 13 -12 13"], [5, "1278 3294 22 0 24 -6 9 13 -17 16"], [5, "1308 3315 10 22 1 24 -3 24 -14 8 -19 -12"], [5, "1237 3336 23 3 24 -3 24 -1 24 -1 24 0 24 -1 14 7"], [5, "1490 3379 11 16 -9 18 -4 8"], [5, "1626 3255 23 2 24 -4 24 -4 18 -1"], [5, "1621 3290 10 19 3 24 4 19"], [5, "1636 3293 18 0 24 -4 24 -3 8 18 -7 23 -4 19"], [5, "1651 3318 24 -4 19 0"], [5, "1663 3292 7 19 -4 24"], [5, "1642 3348 23 -5 26 -5"], [5, "1598 3326 10 20 -2 24 11 13 23 -6 24 -4 24 -4 24 -2 11 -4"], [5, "1727 3317 8 19 -4 24 -3 24 -2 12"], [5, "1832 3241 1 20 -11 22 -12 21 18 4 11 -4"], [5, "1854 3276 -3 20 -14 20 -14 20 9 8 28 -10"], [5, "1801 3388 22 -3 21 -13 24 -14"], [5, "1868 3296 12 19 3 24 2 24 4 17"], [5, "1880 3296 18 0 24 -5 24 -5 18 2 -1 24 -2 24 -2 24 -5 23"], [5, "1896 3337 23 -6 22 -2"], [5, "1910 3302 7 18 0 24 -3 21"], [5, "1893 3378 22 -6 24 -4 8 -1"], [5, "2079 3246 1 19 -13 20 -14 20 10 10 15 -4"], [5, "2094 3280 -5 20 -16 19 -16 18 10 7 27 -8"], [5, "2034 3386 22 -2 21 -12 22 -12"], [5, "2115 3300 24 -2 23 -8 12 0"], [5, "2109 3330 24 -2 23 -6 31 -4"], [5, "2127 3242 13 17 1 24 3 24 5 24 6 24 10 22 13 20 19 14 9 -22 3 -17"], [5, "2173 3333 -5 22 -16 18 -19 14 -30 12"], [5, "2158 3252 22 20"], [5, "2284 3383 11 16 -8 18 -5 8"], [5, "2394 3260 24 0 23 -7 25 -3"], [5, "2417 3267 2 18 -12 21 -14 20 -7 7"], [5, "2417 3300 23 -7 11 10 -8 23 -11 22 -15 18 -18 17 -18 8"], [5, "2402 3322 17 15"], [5, "2475 3271 8 17 0 24 0 30"], [5, "2509 3233 12 17 0 24 1 24 2 25 1 24 1 24 -3 20 -26 -13"], [5, "2593 3293 24 -2 23 -7 15 -2"], [5, "2628 3230 10 19 -3 24 -1 24 -1 24 -1 24 0 24 -2 24 -15 0 -14 -7"], [5, "2577 3353 21 -8 18 -15 20 -14 11 -8"], [5, "2672 3245 9 22 3 24 1 8"], [5, "2682 3246 23 -2 24 -4 4 18 -7 23 -2 15"], [5, "2689 3274 26 -5"], [5, "2687 3296 25 -9"], [5, "2652 3323 24 -3 23 -4 24 -4 24 -2 11 2"], [5, "2695 3321 6 21 3 30"], [5, "2705 3350 30 -6"], [5, "2661 3338 1 21 -12 21 -11 11"], [5, "2672 3355 16 16 20 14 21 12 24 2 18 -2"], [5, "2854 3244 3 20 -12 21 -13 21 13 8 14 -4"], [5, "2878 3275 -2 21 -14 20 -15 19 12 6 22 -9"], [5, "2820 3387 22 -3 21 -12 23 -13"], [5, "2893 3271 9 21 0 24 -1 24 -1 24 -4 24 1 11"], [5, "2907 3277 21 -3 23 -7 23 -4 3 24 1 24 1 24 1 24 1 24 -4 23 -23 -4 -11 -2"], [5, "2947 3286 2 22 -8 23 -14 19 -15 13"], [5, "2917 3309 17 18 17 17 10 19"], [5, "3099 3399 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "312 3956 11 -25 10 -25 11 -25 11 -25 10 -26 11 -25 18 -16 26 -9 25 -9 26 -8 22 9 18 20 17 21 -9 26 -10 25 -10 26 -12 24 -26 7 -25 7 -26 7 -25 7 -26 6 -26 7 -16 4"], [12, "313 3959 20 -19 19 -18 20 -19 20 -19 24 -22"], [12, "431 3854 4 2"], [12, "484 3766 20 -19 20 8 18 19 13 21 -23 20"], [13, "849 3701 4 24 -15 25 -17 24 -18 24 -18 16"], [13, "841 3754 29 -5 13 -1"], [13, "819 3792 29 -4 26 -6"], [13, "811 3830 29 -3 38 -9"], [13, "836 3796 9 25 -1 29 -1 28 25 -15 10 -8"], [13, "895 3740 11 27 -1 29 -2 30 -3 30 -4 35"], [13, "913 3745 27 -1 29 -5 25 -1 1 29 -1 30 0 29 -1 30 -1 29 -21 6 -16 -9"], [13, "959 3768 2 27 -12 27 -19 23 -13 10"], [13, "922 3793 18 23 19 23 9 21"], [13, "1103 3706 0 26 -16 24 -15 13"], [13, "1112 3738 29 -5 18 -1"], [13, "1123 3748 16 16"], [13, "1183 3695 1 26 -18 23 -7 7"], [13, "1191 3730 29 -3 27 -4"], [13, "1197 3744 23 20"], [13, "1193 3780 -27 0 -28 12 -32 8"], [13, "1099 3817 30 1 29 -5 29 -6 15 0"], [13, "1073 3863 29 -1 29 -6 30 -4 29 -5 30 -2 20 4"], [13, "1132 3793 11 24 -4 29 1 30 16 23 28 6 30 1 29 -5 12 -21 0 -23"], [5, "822 4114 24 1 24 -4 23 -5 18 -1"], [5, "855 4060 11 17 -1 24 -1 24 -5 23"], [5, "819 4157 24 0 24 -6 20 4 -8 23 -12 21 -17 17 -22 11 -23 7 -15 2"], [5, "826 4172 20 12 17 16 18 17 20 14 21 11 24 1 19 1"], [5, "1026 4129 23 -1 24 -6 8 1"], [5, "1050 4073 10 18 -1 24 -2 24 0 24 0 25 0 24 -16 2 -9 -5"], [5, "1007 4182 20 -5 20 -13 21 -14"], [5, "1100 4111 24 -1 23 -6 12 0"], [5, "1120 4064 9 18 -1 24 -5 27"], [5, "1084 4143 23 -1 24 -4 24 -2 31 3"], [5, "1082 4172 23 0 24 -4 24 -4 25 2"], [5, "1136 4150 10 18 -1 24 -1 24 -3 23 -26 -12"], [5, "1099 4188 13 15"], [5, "1274 4099 23 1 23 -6 24 -5 20 -2"], [5, "1254 4090 9 21 -1 24 -3 24 -5 24 -9 23 -11 21 -12 15"], [5, "1286 4164 24 0 23 -6 24 -5 16 -1"], [5, "1310 4114 12 13 0 24 1 24 0 24 -3 16"], [5, "1267 4229 23 0 24 -3 24 -3 24 -3 24 -1 13 4"], [5, "1373 4179 20 14 4 8"], [5, "1497 4102 24 -1 24 -7 23 -6 10 -1"], [5, "1480 4099 10 19 -1 24 -6 23 -14 20 -14 12"], [5, "1510 4126 23 -8 13 -1"], [5, "1499 4145 10 21 1 10"], [5, "1509 4142 23 -7 0 19"], [5, "1518 4172 28 -7"], [5, "1530 4056 14 18 6 23 9 23 12 21 16 18 19 15 15 -7 2 -20"], [5, "1583 4103 1 21 -10 22 -16 18 -11 8"], [5, "1568 4060 21 15"], [5, "1495 4196 -5 23 -4 12"], [5, "1510 4193 12 21 20 13 23 5 24 -3 -5 -20 -6 -9"], [5, "1538 4182 22 14"], [5, "1590 4186 21 13 7 8"], [5, "1714 4213 11 17 -8 17 -5 8"], [5, "1828 4081 -2 23 -6 23"], [5, "1836 4088 23 -1 24 -5 24 -3 23 3 -16 23"], [5, "1865 4132 23 -6 27 -5"], [5, "1857 4100 5 18 -5 24 0 22 23 -7 24 -5 24 -2 8 17 -4 24 -6 23 -15 11 -18 -12"], [5, "1812 4202 23 -1 24 -5 23 -5 25 3"], [5, "2096 4053 21 12 6 7"], [5, "2058 4085 -5 22 -7 20"], [5, "2063 4103 22 -5 23 -4 24 -3 24 -3 21 7 -16 21"], [5, "2077 4125 23 -1 23 -7 16 9 -20 22"], [5, "2107 4147 11 21 3 24 -1 25 -10 16 -26 -14"], [5, "2034 4175 23 3 24 -4 24 -2 24 -2 24 -2 24 -2 23 6"], [5, "2262 4104 24 0 23 -4 24 -4 24 -4 24 -3 25 0 11 3"], [5, "2322 4049 4 22 -5 23 -9 23 -12 21 -15 19 -17 17 -20 15"], [5, "2314 4131 3 24 0 24 -3 24 -4 28"], [5, "2323 4128 23 -2 23 -3 5 21 2 25 2 24 2 24 -12 12 -16 -8"], [5, "2325 4159 22 -6 11 0"], [5, "2325 4189 23 -6 13 1"], [5, "2476 4112 23 -2 23 -8 11 0"], [5, "2512 4063 4 21 -8 23 -8 23 -9 22 16 5 23 -7 10 1"], [5, "2513 4135 6 19 0 24 0 24 0 25 3 11"], [5, "2468 4193 21 0 22 -9 22 -10 9 -4"], [5, "2553 4099 24 -3 24 -3 -8 20 -16 19 -18 15 -12 7"], [5, "2588 4132 21 9 15 14"], [5, "2553 4170 24 0 24 -5 12 1"], [5, "2576 4175 7 21 -5 19"], [5, "2534 4224 24 0 24 -3 24 -3 24 -1 12 4"], [5, "2814 4077 -23 1 -22 10 -28 7"], [5, "2706 4116 24 -1 23 -4 24 -2 24 -3 25 -3 24 -2 12 5"], [5, "2735 4134 9 21 6 30"], [5, "2746 4133 21 2 24 -3 25 -3 12 13 -6 23 -2 15"], [5, "2766 4158 24 -4 16 1"], [5, "2757 4180 18 -4 24 -3 10 -1"], [5, "2777 4089 9 16 0 24 -1 24 0 24 0 24 -5 23"], [5, "2754 4204 24 0 24 -4 17 2"], [5, "2720 4235 24 1 24 -2 24 -3 24 -1 25 -1 15 5"], [5, "2958 4210 11 17 -8 18 -5 7"], [5, "3077 4091 24 1 24 -4 23 -4 17 -1"], [5, "3073 4119 12 19 5 24 5 18"], [5, "3093 4125 19 0 24 -5 24 -2 8 18 -5 24 -3 18"], [5, "3103 4147 24 -4 19 0"], [5, "3116 4125 8 20 -3 24"], [5, "3098 4177 23 -5 25 -5"], [5, "3054 4161 11 20 0 24 11 13 23 -6 24 -4 24 -4 24 -2 10 -4"], [5, "3183 4148 9 18 -2 24 -2 24 -1 12"], [5, "3300 4090 24 1 24 -3 25 -1 24 -3 26 4"], [5, "3330 4066 10 19 2 19"], [5, "3383 4059 3 21 -12 24"], [5, "3317 4116 9 20 5 27"], [5, "3325 4116 21 1 24 -3 23 3 -4 22 -7 21"], [5, "3334 4139 21 -4 18 0"], [5, "3333 4155 24 -1 20 1"], [5, "3282 4188 24 1 24 -3 24 -2 24 -1 24 -1 24 -1 13 6"], [5, "3349 4156 9 16 -1 24 -2 24 -2 18"], [5, "3528 4084 7 22 -2 25 -2 24 -3 23 -4 24 -2 24"], [5, "3537 4085 23 1 24 -2 24 -2 24 -2 10 13 -2 24 -2 24 0 25 -1 24 0 23 -3 24"], [5, "3573 4097 -5 20 -17 18 -9 7"], [5, "3576 4119 23 -5 -1 15 -15 19 -20 14 -25 8"], [5, "3569 4129 18 14 20 14 28 6"], [5, "3581 4161 13 12"], [5, "3570 4183 19 21"], [5, "3527 4219 16 -4 24 0 24 -1 24 0 10 3"], [5, "3763 4079 24 0 24 -6 23 -5 10 0"], [5, "3750 4114 12 19 5 24 4 11"], [5, "3760 4115 21 -2 24 -5 24 -5 19 8 -6 23 -9 31"], [5, "3778 4137 23 -5 22 -2"], [5, "3773 4156 18 0 24 -4 11 -2"], [5, "3786 4083 11 9 0 25 -1 24 -1 24 -6 23 -16 19 -21 12 -31 10"], [5, "3742 4174 23 7 20 15 19 15 20 12 22 10 24 0 20 -1"], [5, "4024 4067 2 18 -17 25"], [5, "3985 4109 7 22 -2 24 -2 24 -3 24 -1 23"], [5, "3997 4114 23 -1 24 -6 20 0 4 18 -1 24 0 24 -1 25 -1 24 -19 0"], [5, "3997 4155 23 -6 24 -1"], [5, "3993 4188 23 -5 25 0"], [5, "3989 4226 22 -5 24 -2 16 2"], [5, "4215 4077 1 21 -13 20 -20 22"], [5, "4209 4119 23 -2 1 18 -12 21 -14 20 -25 20"], [5, "4204 4133 11 9"], [5, "4189 4144 12 16"], [5, "4247 4138 23 -3 24 -5 12 1"], [5, "4264 4075 10 19 -3 24 -4 24 -7 23 -17 17 -22 9"], [5, "4276 4149 12 20 17 18 26 6"], [5, "4295 4094 19 16"], [5, "4185 4205 -10 22 -8 11"], [5, "4215 4207 9 19"], [5, "4251 4207 16 21"], [5, "4293 4204 17 16 6 16"], [5, "4445 4236 -9 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "333 4750 9 -26 8 -25 10 -26 20 -18 20 -17 20 -18 20 -18 20 -18 20 3 19 19 19 19 6 21 -19 19 -19 19 -20 19 -19 18 -19 19 -23 11 -27 4 -27 3 -22 -11"], [12, "443 4612 19 19 19 19 24 25"], [12, "314 4797 27 -1 26 -1 27 0 27 -1 27 -1 27 -1 28 -1 11 -1"], [13, "816 4567 29 3 30 -4 29 -2 30 -2 29 -2 29 6"], [13, "857 4539 14 23 4 30"], [13, "933 4524 6 23 -11 27 -5 14"], [13, "826 4599 -7 27 -6 22"], [13, "833 4611 27 1 29 -5 30 -3 29 -2 27 8 -22 22"], [13, "830 4660 26 25"], [13, "959 4664 -25 4 -16 10"], [13, "883 4625 8 25 -7 29 -14 26 -22 20 -27 12 -13 4"], [13, "894 4679 14 25 20 22 21 20 29 6 11 2"], [13, "1150 4530 13 22 -1 30 -2 29 -6 11"], [13, "1106 4584 23 24"], [13, "1209 4560 -3 22 -27 21"], [13, "1074 4638 29 0 30 -4 29 -4 30 -3 29 -2 29 4"], [13, "1134 4648 -1 27 -17 24 -21 21 -32 17"], [13, "1163 4633 12 24 -3 29 2 30 19 20 30 3 29 -3 16 -17 0 -37"], [13, "1385 4532 2 26 -14 26 -16 15"], [13, "1396 4559 28 -6 20 -3"], [13, "1404 4573 19 17"], [13, "1464 4519 3 25 -15 25 -10 10"], [13, "1474 4544 30 -5 29 -7"], [13, "1482 4568 26 19"], [13, "1481 4599 -28 1 -26 13 -35 11"], [13, "1387 4649 29 0 29 -6 29 -8 19 -2"], [13, "1364 4692 29 -2 29 -7 29 -6 29 -6 30 -5 28 3"], [13, "1426 4620 12 22 -1 30 2 30 14 25 29 7 29 0 30 -4 20 -14 -2 -36"], [5, "821 4934 22 20"], [5, "914 4913 -2 17 -18 14"], [5, "833 4976 23 1 24 -5 24 -5 10 0"], [5, "788 5014 24 0 24 -4 24 -3 24 -3 24 -2 24 -2 23 0 10 4"], [5, "856 4908 15 14 -1 24 1 25 1 24 1 24 1 24 0 24 1 29"], [5, "1123 4917 -22 4 -21 13 -11 4"], [5, "1067 4957 22 -3 23 -6 24 -5 12 2"], [5, "1095 4934 7 19 3 28"], [5, "1098 4957 -13 20 -24 18"], [5, "1110 4951 19 14 21 11 28 0"], [5, "1069 5000 23 -4 23 -7 8 9 5 14 18 8 -6 24 -21 1"], [5, "1094 5000 1 21 -15 19 -9 6"], [5, "1023 4928 21 12 5 7"], [5, "1005 4992 23 -6 17 5 -5 23 12 22 -4 10"], [5, "1014 5056 23 -3 23 -1 24 7 23 7 24 4 24 3 29 -8"], [5, "1240 4937 9 21 0 24 0 25 2 20"], [5, "1247 4939 23 -3 17 3 2 25 1 24 1 24 -1 14"], [5, "1251 4981 21 -5"], [5, "1253 5020 28 -7"], [5, "1315 4922 11 20 1 24 -1 24 -2 24 -7 24 -11 21 -16 19 -11 7"], [5, "1335 4933 19 -9 18 -4 3 24 2 25 3 24 2 24 2 24 1 24 -18 3 -12 -6"], [5, "1335 4965 29 -5"], [5, "1330 5008 23 -6 11 0"], [5, "1462 4993 24 -2 23 -7 31 -8"], [5, "1484 4929 9 21 0 24 3 24 7 23 9 22 14 20 19 10 5 -24 1 -9"], [5, "1532 4998 -4 21 -15 20 -19 14 -28 14"], [5, "1517 4936 22 17"], [5, "1564 4965 8 22 -1 24 1 22"], [5, "1592 4919 12 15 0 24 0 24 1 24 1 25 2 24 -2 21 -20 -6 -7 -5"], [5, "1796 4917 -23 0 -22 11 -22 6 -9 3"], [5, "1679 4966 24 -1 24 -4 24 -4 24 -3 24 -3 24 -2 19 3"], [5, "1712 4983 10 20 6 32"], [5, "1721 4980 22 2 24 -4 24 -3 17 9 -6 23 -4 21"], [5, "1740 5003 24 -4 17 0"], [5, "1732 5025 19 -4 24 -3 13 -2"], [5, "1753 4935 9 16 0 24 -1 24 -1 24 0 25 -5 29"], [5, "1728 5054 24 0 24 -3 20 1"], [5, "1695 5085 24 1 23 -3 24 -3 24 -2 24 -1 22 5"], [5, "1984 4909 10 16 0 24 -4 23"], [5, "2002 4949 22 -7 18 -1"], [5, "1957 4976 10 20 5 26"], [5, "1965 4977 22 0 24 -5 20 6 -11 23"], [5, "1973 5021 20 -6 24 -4 18 3"], [5, "1943 5036 -10 22 -9 17"], [5, "1970 5039 13 25"], [5, "2001 5033 14 26"], [5, "2036 5027 18 16 16 24"], [5, "2163 5058 11 16 -8 18 -5 8"], [5, "2261 4937 23 1 24 -5 24 -4 24 -4 24 -4 28 6"], [5, "2337 4935 3 20 -13 20 -15 19 -16 18 -19 15 -20 13 -11 6"], [5, "2314 4960 12 20 1 25 1 24 -1 24 2 26"], [5, "2357 4988 20 12 20 14 15 19"], [5, "2547 4915 2 20 -12 21 -15 19 -18 17 -19 15 -10 5"], [5, "2560 4940 15 18 17 17 18 16 21 10 26 6"], [5, "2528 4992 23 -1 31 -3"], [5, "2499 5025 24 1 24 -4 24 -2 24 -1 20 4"], [5, "2560 5029 -17 16 -15 18 19 3 23 -5 23 -2"], [5, "2580 5043 17 17 12 21"], [5, "2747 4912 20 17"], [5, "2807 4900 -1 19 -17 17"], [5, "2746 4950 24 -1 24 -5 23 -5 10 -1"], [5, "2749 4977 24 -2 23 -5 27 -2"], [5, "2723 5011 24 -1 23 -5 24 -4 24 -3 24 -3 13 3"], [5, "2775 4955 8 21 -3 23"], [5, "2734 5028 13 19 9 20"], [5, "2742 5029 22 1 24 -5 23 -5 24 -1 6 20 -10 19"], [5, "2771 5035 4 22 5 10"], [5, "2802 5026 5 20 -5 16"], [5, "2714 5077 23 0 24 -4 24 -3 25 -2 24 -3 24 -2 26 4"], [5, "2963 4906 6 20 -11 21 -13 20 -15 19 -15 17"], [5, "2950 4973 5 22 1 25 -1 24 1 30"], [5, "3012 4910 21 11 7 10"], [5, "2988 4961 24 1 24 -4 23 -6 15 0"], [5, "2994 5010 23 0 24 -4 29 -2"], [5, "3023 4963 7 21 1 24 1 24 -4 14"], [5, "2974 5054 24 1 24 -4 24 -2 24 -2 26 4"], [5, "3141 4941 23 2 24 -5 23 -5 24 -4 24 -3 24 -4 23 1 10 5"], [5, "3221 4936 8 20 2 24 2 24 1 24 2 24 2 31"], [5, "3240 4973 21 11 24 18"], [5, "3415 4924 24 0 24 -5 23 -5 20 -1"], [5, "3447 4927 -1 19 -11 14"], [5, "3387 4970 14 19 4 24 4 24 5 20"], [5, "3397 4970 23 -1 24 -6 24 -4 24 -4 24 -2 12 18 -1 24 -2 24 -4 24 0 12"], [5, "3432 4973 8 16 2 24 6 30"], [5, "3473 4965 9 20 1 24 -2 28"], [5, "3450 4996 19 -5"], [5, "3451 5021 19 -5"], [5, "3423 5052 20 -5 24 -3 24 -3 24 -1"], [5, "3633 4906 2 17 -11 21 -9 13"], [5, "3605 4954 8 21 1 24 1 24 2 8"], [5, "3616 4959 24 -3 20 1 0 24 -2 24 -5 23 1 11"], [5, "3622 4993 24 -4"], [5, "3620 5029 23 -7"], [5, "3708 4892 5 20 -10 21 -13 21 -15 18"], [5, "3693 4956 24 -5 24 -1 3 21 -1 24 -1 25 -7 23 -14 17 -23 -15"], [5, "3685 4986 21 22"], [5, "3884 4893 25 17"], [5, "3848 4926 -5 23 -5 18"], [5, "3857 4941 22 -6 24 -5 23 -4 24 -4 12 12 -12 14"], [5, "3867 4964 22 -2 23 -8 10 11 -16 18"], [5, "3898 4983 10 22 3 24 -1 24 -14 9 -20 -10"], [5, "3826 5014 23 1 24 -5 24 -3 24 -3 24 -3 24 -3 14 5"], [5, "4100 5066 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "430 5415 8 26 8 25 9 24 26 9 25 8 14 10 -25 7 -26 8 -19 15 -7 25 -7 26 -8 24 -6 -26 -6 -26 -6 -26 -20 -15 -25 -9 -26 -9 18 -10 25 -8 26 -9 9 -25 9 -26 8 -24"], [12, "534 5410 -1 28 0 23"], [12, "506 5441 27 0 22 1"], [13, "808 5406 25 20"], [13, "797 5451 24 19"], [13, "806 5576 -1 -27 12 -27 14 -29"], [13, "875 5392 2 22 -14 22"], [13, "843 5434 12 26 4 21"], [13, "854 5436 27 -6 26 4 -8 28 -3 14"], [13, "862 5459 25 -5"], [13, "860 5476 29 -8"], [13, "871 5480 13 13"], [13, "836 5508 29 -5 29 -8 11 0"], [13, "872 5518 18 12 -9 28 -20 9 -11 -6"], [13, "867 5510 -9 25 -20 22 -14 9"], [13, "938 5399 6 24 -11 27 -19 33"], [13, "934 5468 29 -6 26 -6"], [13, "943 5471 8 24 -6 29 -15 25 -27 18"], [13, "909 5507 21 19 20 22 23 20 34 4"], [13, "1157 5389 14 22 -1 29 -1 30 -5 9"], [13, "1117 5438 23 22"], [13, "1218 5408 -2 21 -27 22"], [13, "1086 5496 29 -2 29 -6 29 -4 30 -4 29 -4 27 3"], [13, "1146 5501 -1 27 -15 25 -21 21 -30 18"], [13, "1177 5490 12 23 -2 30 3 30 21 17 30 1 29 -5 11 -21 0 -32"], [13, "1390 5394 1 26 -15 25 -16 14"], [13, "1399 5418 28 -7 18 -3"], [13, "1402 5430 17 16"], [13, "1464 5379 1 26 -16 24 -8 9"], [13, "1476 5406 29 -6 28 -6"], [13, "1480 5425 24 18"], [13, "1476 5457 -28 2 -26 13 -33 10"], [13, "1386 5503 29 0 29 -7 29 -8 15 -1"], [13, "1361 5547 29 -2 29 -7 29 -7 29 -6 29 -4 23 3"], [13, "1423 5480 11 23 -2 29 2 30 16 23 29 5 29 -2 29 -6 13 -20 0 -27"], [5, "796 5798 7 18 -1 25 0 22"], [5, "828 5751 11 18 0 25 0 24 0 24 0 24 -1 24 -1 30"], [5, "886 5752 7 19 -9 23 -11 22 -16 22"], [5, "889 5802 24 -3 24 -6 13 0"], [5, "891 5812 24 21"], [5, "859 5851 10 19 4 24 4 19"], [5, "873 5849 23 0 24 -4 21 5 -4 22 -10 19"], [5, "897 5858 6 21 -4 18"], [5, "880 5909 22 -6 24 -1 13 3"], [5, "1027 5764 7 22 -1 25 -2 24 -3 24 0 15"], [5, "1042 5769 23 -4 9 14 0 24 -1 24 -1 24 -2 24"], [5, "1035 5819 20 -4"], [5, "1037 5871 23 -6"], [5, "1084 5799 23 0 24 -4 24 -4 24 -3 9 2"], [5, "1138 5742 10 18 -2 24 -1 24 0 24 0 25 -1 24 -2 18 -22 -6 -8 -3"], [5, "1090 5829 21 22"], [5, "1244 5794 24 -2 23 -7 16 -2"], [5, "1272 5733 11 16 0 24 0 24 1 24 1 24 2 24 0 21 -29 -8"], [5, "1231 5858 21 -8 19 -15 20 -14 13 -8"], [5, "1365 5750 -8 17 -22 11 -8 5"], [5, "1315 5746 8 20 2 25 16 15 24 0 24 -6 2 -26"], [5, "1326 5829 8 22 -1 24 0 23"], [5, "1336 5837 22 -8 22 0 5 20 1 24 -3 21 -12 -3"], [5, "1336 5861 31 -5"], [5, "1339 5891 23 -5 16 1"], [5, "1512 5777 24 0 23 -6 26 -3"], [5, "1468 5831 24 0 23 -5 24 -5 24 -4 24 -3 25 -3 18 4"], [5, "1541 5825 10 16 1 24 1 24 -11 17 -20 -10"], [5, "1503 5854 -10 22 -9 14"], [5, "1586 5853 20 13 16 20"], [5, "1714 5887 11 16 -8 18 -5 7"], [5, "1843 5737 0 21 -14 20 -12 10"], [5, "1846 5759 24 -4 14 -1"], [5, "1855 5769 13 13"], [5, "1906 5729 1 21 -15 19 -6 6"], [5, "1912 5753 24 -3 22 -4"], [5, "1913 5768 19 16"], [5, "1912 5797 -23 0 -22 10 -26 6"], [5, "1834 5828 24 1 24 -4 23 -6 12 0"], [5, "1814 5860 24 -1 23 -4 24 -4 24 -3 25 -3 16 4"], [5, "1865 5810 8 20 -3 24 1 24 13 19 24 5 24 0 23 -4 10 -17 0 -19"], [5, "2123 5739 22 18"], [5, "2088 5788 23 -2 24 -5 23 -5 24 -2 9 3"], [5, "2117 5788 8 20 -3 24 -11 21 -12 10"], [5, "2142 5787 8 14 0 24 1 24 -2 21 -21 -5"], [5, "2103 5813 -12 27"], [5, "2158 5809 21 13 11 13"], [5, "2057 5749 23 20"], [5, "2032 5811 23 -6 15 9 -8 22 9 22 -2 9"], [5, "2031 5879 22 -3 24 -3 23 9 22 9 23 8 24 5 24 -2 11 -4"], [5, "2324 5795 23 0 24 -5 23 -5 30 -1"], [5, "2374 5739 10 18 -1 24 0 25 1 24 1 24 -11 11 -23 -7"], [5, "2328 5818 19 17"], [5, "2280 5745 24 19"], [5, "2260 5813 23 -6 14 10 -7 22 10 22 -3 10"], [5, "2259 5881 23 -3 23 -2 23 8 23 8 23 7 24 3 24 -4 9 -3"], [5, "2522 5771 8 19 -2 24 -4 24 -7 23 -13 21 -17 17 -12 7"], [5, "2536 5782 22 -8 23 -3 -4 22 -4 24 -3 24 -3 24 2 24 18 14 24 3 23 -5 8 -22 2 -15"], [5, "2769 5766 -22 4 -20 14 -16 8"], [5, "2690 5820 23 -3 23 -6 24 -6 8 0"], [5, "2737 5783 6 17 0 24 0 25 -1 24 -1 24 2 12"], [5, "2736 5816 -8 21 -13 20 -16 19 -6 7"], [5, "2745 5832 17 11"], [5, "2805 5758 10 16 -1 24 -1 25 0 21"], [5, "2784 5805 -6 28"], [5, "2830 5790 22 10 11 12"], [5, "2835 5821 1 20 -10 22 -14 20 -17 17 -19 14 -20 10"], [5, "3002 5751 4 18 -13 23"], [5, "2971 5796 9 21 1 24 0 25 0 24 1 19"], [5, "2984 5797 23 -3 23 -6 20 -3 4 23 2 24 2 24 2 24 0 22 -18 -5"], [5, "2982 5836 22 -7 22 -2"], [5, "2990 5869 22 -7 23 0"], [5, "2988 5902 22 -6 24 -3 13 2"], [5, "3176 5781 24 0 28 -3"], [5, "3151 5818 24 0 24 -4 28 -2"], [5, "3197 5819 -14 19 -13 20 18 1 27 -7"], [5, "3210 5836 14 27"], [5, "3234 5815 23 -1 24 -6 22 -2 -3 23 -4 24 -8 23 -14 16 -20 -14"], [5, "3263 5755 6 20 -5 24 -6 23 -8 23 -11 22 -14 19 -14 15"], [5, "3392 5761 23 19"], [5, "3374 5802 21 13"], [5, "3387 5905 -1 -22 10 -22 10 -22 4 -8"], [5, "3461 5748 10 18 1 24 -3 18"], [5, "3431 5775 16 16"], [5, "3503 5756 -5 17 -14 13"], [5, "3432 5807 9 20 -1 25 -1 24 -5 31"], [5, "3449 5811 22 -4 24 -6 7 20 1 24 2 24 2 24 -12 14 -19 -9"], [5, "3449 5841 24 -5 12 0"], [5, "3447 5867 22 -2 16 -3"], [5, "3644 5769 1 21 -13 20 -12 10"], [5, "3648 5798 24 -2 23 -5 31 -5"], [5, "3623 5843 23 -1 24 -4 24 -4 24 -3 24 -2 13 5"], [5, "3674 5745 12 17 -1 24 -2 24 -2 24 -5 24 -10 22 -17 16 -22 11 -21 6"], [5, "3688 5847 12 20 16 19 17 18 21 9 23 5"], [5, "3876 5915 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "318 6372 18 -19 19 -20 18 -19 19 -19 18 -19 19 -19 24 -10 24 13 19 19 19 19 20 20 10 24 -10 25 -19 19 -19 20 -19 19 -19 19 -19 18 -28 0 -25 -4 -18 -21 -18 -20 -17 -20 -18 -20"], [12, "395 6312 19 19 20 19 19 18 19 19 19 19 17 16"], [12, "445 6464 27 1 27 0 26 0 19 0"], [13, "782 6286 30 -3 38 -8"], [13, "819 6217 12 18 -1 30 -3 29 -3 29 -3 30 -3 29 -4 36"], [13, "820 6286 -10 27 -17 24 -23 27"], [13, "835 6302 11 14"], [13, "902 6203 -5 24 -27 26"], [13, "901 6234 30 -4 -5 19 -11 9"], [13, "858 6267 12 26 3 16"], [13, "866 6265 27 1 30 -6 29 1 -6 26 -8 10"], [13, "881 6304 27 -5 31 -6"], [13, "907 6266 -3 26 -16 25 -30 22"], [13, "892 6317 20 21 6 28 -3 30 -14 22 -26 -13"], [13, "903 6325 -15 23 -24 18 -11 5"], [13, "914 6339 -13 25 -22 20 -29 15"], [13, "954 6309 -9 21 -16 10"], [13, "927 6346 16 23 23 18 37 7"], [13, "1130 6286 21 -8 29 -6 29 -5 27 5 -18 27"], [13, "1111 6276 9 26 -4 29 -7 29 -13 27 -19 22 -17 11"], [13, "1167 6218 11 21 -2 30 -3 30 -7 22"], [13, "1138 6327 30 -3 28 -3 -2 27 -14 26 -20 21 -28 11 -22 5"], [13, "1129 6343 25 14 20 22 22 21 24 17 30 5 18 2"], [13, "1339 6288 28 -6 28 -8"], [13, "1370 6223 11 19 0 30 1 30 1 30 2 29 2 30 -13 16 -19 -9"], [13, "1330 6353 25 -11 23 -19 17 -15"], [13, "1440 6207 25 16"], [13, "1416 6241 -4 35"], [13, "1423 6257 27 -10 29 -6 29 -2 -10 23"], [13, "1433 6271 -17 23 -13 13"], [13, "1431 6285 24 1 -12 27 -17 24 -29 24"], [13, "1420 6297 13 8"], [13, "1410 6316 11 12"], [13, "1469 6280 28 -8 1 20 -9 10"], [13, "1460 6292 25 14 24 16 30 5 14 -1"], [13, "1438 6336 29 -5 18 -2"], [13, "1424 6365 29 -4 29 -7 31 -1"], [13, "1463 6359 9 26 -4 26 -22 -7"], [13, "1430 6382 -13 33"], [13, "1493 6378 27 14 10 13"], [5, "783 6621 22 2 24 -4 24 -4 24 -4 24 -3 24 -2 24 -1 9 5"], [5, "814 6650 9 20 5 27"], [5, "823 6655 23 -3 21 3 -12 25"], [5, "830 6694 22 -7 17 1"], [5, "895 6614 10 13 0 24 0 24 0 24 0 24 -1 25 -17 3 -16 -9"], [5, "1029 6634 10 18 -1 24 -3 24 17 -3 18 -16 17 -16"], [5, "1081 6618 19 18"], [5, "1140 6612 7 21 -5 24 -9 23 -11 21 -17 17 -20 14 -16 7"], [5, "1129 6692 17 16 16 18 2 10"], [5, "1235 6645 24 -2 24 -5"], [5, "1265 6593 9 16 -2 25 -2 24 -1 24 0 24 -1 24 -7 18 -19 -11"], [5, "1225 6698 21 -7 19 -15 17 -11"], [5, "1327 6586 20 16"], [5, "1300 6611 -6 28"], [5, "1310 6621 22 -6 24 -4 24 -1 -8 20"], [5, "1319 6635 -15 18 -12 11"], [5, "1315 6646 20 2 -11 21 -15 19 -19 15 -9 4"], [5, "1302 6660 9 8"], [5, "1295 6673 9 11"], [5, "1345 6642 23 -5 1 15 -8 9"], [5, "1338 6655 19 14 18 15 24 6 14 1"], [5, "1316 6691 24 -2 16 -1"], [5, "1305 6711 24 -1 23 -4 28 1"], [5, "1333 6716 6 21 -4 23 -19 -8"], [5, "1308 6726 -14 26"], [5, "1361 6725 21 12 8 12"], [5, "1457 6673 23 4 24 -4 24 -3 24 -2 24 -2 24 -1 22 7"], [5, "1747 6594 11 18 0 25 2 24 2 24 2 24 2 24 -17 6 -19 -7"], [5, "1709 6660 -9 23 -11 20"], [5, "1800 6652 20 14 18 23"], [5, "1958 6593 -3 18 -14 15"], [5, "1927 6621 11 19 3 24 2 24 1 24 0 25 1 29"], [5, "1943 6645 23 -8 11 -1"], [5, "1947 6680 22 -8 11 -1"], [5, "1906 6724 20 0 22 -11 22 -10 18 -8"], [5, "1995 6613 9 19 -2 24 -14 17"], [5, "2009 6618 21 -10 8 17 2 23 22 6 18 -1"], [5, "1994 6683 24 -4 22 -3 1 22 -9 22 -16 18 -22 11 -17 4"], [5, "1996 6696 20 13 17 18 19 15 20 10 31 2"], [5, "2164 6733 11 17 -8 18 -5 7"], [5, "2243 6691 22 -4 22 -10 21 -11 22 -11 21 -11 18 -2 -5 24 -6 24 -24 -1"], [5, "2315 6588 10 19 1 24 -1 24 -1 25 -1 27"], [5, "2277 6644 12 18 -1 24 3 24 10 21 23 8 24 2 24 0 24 -2 19 -11 -1 -24 -1 -11"], [5, "2479 6616 22 2 24 -4 24 -5 24 -3 24 -3 24 -2 20 5"], [5, "2500 6646 9 20 4 23"], [5, "2513 6644 23 -3 18 7 -11 20"], [5, "2521 6684 23 -6 14 1"], [5, "2576 6610 10 14 0 24 1 24 0 24 -1 24 -4 20 -26 -11"], [5, "2721 6627 11 19 0 24 -3 24 17 -3 17 -17 17 -16"], [5, "2774 6610 20 19"], [5, "2830 6599 7 21 -4 24 -8 23 -11 21 -17 18 -20 14 -15 7"], [5, "2823 6686 17 16 16 18 3 9"], [5, "2961 6612 24 -1 25 -3"], [5, "2952 6632 10 28"], [5, "2956 6630 23 0 23 -4 -2 17"], [5, "2965 6655 23 -5 24 -1"], [5, "2978 6586 8 16 -2 24 -3 24 -1 24 0 12"], [5, "2975 6658 -16 18 -20 14 -8 3"], [5, "2989 6660 15 13"], [5, "3045 6585 0 20 -12 21 -12 15"], [5, "3040 6625 24 -4 22 -3"], [5, "3059 6630 -1 21 -16 18 -24 10"], [5, "3026 6642 18 15 18 16 21 11 22 3"], [5, "2980 6694 24 1 24 -4 17 -1"], [5, "3006 6701 6 19 -5 27"], [5, "3019 6721 23 -5 9 1"], [5, "2970 6713 10 20 3 13"], [5, "2942 6754 23 1 24 -2 24 -2 24 -1 24 -1 21 5"], [5, "3182 6577 1 21 -13 20 -13 11"], [5, "3190 6600 23 -4 15 -2"], [5, "3197 6612 14 13"], [5, "3250 6565 1 21 -14 20 -7 6"], [5, "3252 6593 24 -3 23 -5"], [5, "3255 6606 20 16"], [5, "3258 6631 -23 1 -22 10 -27 7"], [5, "3178 6672 24 0 24 -5 24 -5 13 -1"], [5, "3156 6702 24 -2 24 -4 23 -5 24 -4 24 -2 20 3"], [5, "3209 6648 8 19 -2 24 1 24 12 20 23 5 24 0 24 -4 12 -15 0 -23"], [5, "3365 6642 23 -3 24 -6"], [5, "3399 6588 9 16 -2 24 -1 25 -1 24 0 24 -1 25 -7 17 -20 -9"], [5, "3354 6696 22 -8 19 -15 17 -13"], [5, "3461 6580 20 15"], [5, "3433 6611 -5 28"], [5, "3440 6616 22 -7 23 -5 24 -2 -8 21"], [5, "3450 6633 -15 18 -12 11"], [5, "3447 6642 20 1 -10 22 -15 19 -19 16 -9 5"], [5, "3433 6653 10 7"], [5, "3426 6668 8 10"], [5, "3475 6636 22 -6 2 16 -9 9"], [5, "3469 6652 20 13 19 14 23 5 14 1"], [5, "3447 6683 24 -2 15 -2"], [5, "3434 6711 23 -3 24 -4 28 0"], [5, "3465 6707 7 21 -4 23 -20 -7"], [5, "3442 6724 -13 27"], [5, "3492 6723 21 12 8 12"], [5, "3596 6623 24 -2 23 -6 11 0"], [5, "3624 6563 10 16 -1 25 -1 24 0 24 0 24 1 25 -2 21 -19 -1 -8 -5"], [5, "3581 6685 21 -4 20 -14 21 -12 8 -4"], [5, "3690 6559 9 20 -5 28"], [5, "3706 6586 23 -4 13 1"], [5, "3662 6617 10 21 6 30"], [5, "3673 6613 22 0 24 -3 20 7 -7 23 -5 18"], [5, "3678 6640 22 -5 17 0"], [5, "3679 6664 22 -4 16 0"], [5, "3648 6688 24 0 24 -2 24 -3 24 -1 25 4"], [5, "3688 6663 10 10 0 25 0 24 0 32"], [5, "3875 6742 -10 17 -19 0 -10 -16 7 -17 19 -3 13 21"], [12, "389 7152 -9 -26 -20 -17 -26 -5 -25 9 -17 21 -3 27 10 24 22 15 27 2 23 -12 15 -22 2 -17"], [12, "543 7142 -8 -25 -21 -17 -26 -4 -26 10 -17 22 -3 27 10 25 21 16 26 2 24 -12 14 -22 2 -17"], [12, "469 7270 -9 -25 -20 -17 -27 -4 -25 10 -16 21 -3 27 11 24 22 16 27 2 24 -13 14 -22 3 -17"], [13, "842 7050 28 20"], [13, "805 7100 28 -1 30 -6 18 1"], [13, "826 7123 11 17"], [13, "864 7109 -10 32"], [13, "824 7154 28 -2 37 -7"], [13, "802 7145 7 27 -6 29 -10 28 -19 26"], [13, "862 7163 -19 21 -19 15"], [13, "870 7193 -20 19 -28 20"], [13, "880 7221 -20 20 -21 21 -25 17"], [13, "900 7094 29 -2 29 -5 35 2"], [13, "934 7094 -20 30"], [13, "901 7125 8 27 -1 29 -1 29 1 11"], [13, "909 7130 29 -4 28 1 2 28 1 30 -1 38"], [13, "925 7149 13 22 -2 29 -6 29 -15 25 -32 19"], [13, "947 7234 23 19 16 25"], [13, "1151 7035 -2 25 -20 22 -22 20 -12 7"], [13, "1143 7079 29 -5 15 10 -18 24 -11 11"], [13, "1109 7131 28 -1 29 -7 28 -8 21 13 -17 31"], [13, "1148 7132 5 27 -7 11"], [13, "1102 7185 21 -6 29 -5 29 -5 28 0"], [13, "1089 7129 10 25 -2 29 1 30 11 27 27 12 29 3 30 0 30 -4 29 -6 4 -29 -1 -25"], [13, "1420 7106 28 -2 29 -7 28 -3"], [13, "1418 7048 7 20 -6 30 -6 29 -4 29 16 4 28 -8 30 -5 30 -3 13 18 -6 29 -7 29 -11 27 -24 0 -15 -11"], [13, "1351 7204 29 0 29 -5 30 -5 29 -4 23 5"], [13, "1713 7038 9 25 -7 25"], [13, "1669 7059 19 21"], [13, "1764 7049 -10 21 -12 9"], [13, "1642 7094 -6 28 -3 15"], [13, "1650 7105 28 1 30 -3 29 -4 30 -2 28 6 -16 23"], [13, "1672 7116 12 25 3 16"], [13, "1684 7120 25 0 30 -3 -4 24"], [13, "1690 7151 26 -2 32 -1"], [13, "1661 7176 6 26 -3 30"], [13, "1674 7189 24 -6 30 -3 29 -2 10 22 -4 29 -28 -9"], [13, "1701 7157 9 17 0 30 -2 30 -1 36"], [13, "1934 7066 11 26 -1 29 -3 30 -5 29 -10 28 -15 25 -8 13"], [13, "1959 7076 28 2 29 -4 30 -4 26 7 2 26 0 30 1 30 0 30 1 30 -3 29 -25 -1 -12 -6"], [13, "1970 7127 29 0 38 -6"], [13, "1968 7168 29 1 30 -5 17 2"], [13, "1994 7077 13 7 0 29 -1 30 -1 30 -1 30 -1 39"], [13, "2203 7045 2 25 -16 26 -18 17"], [13, "2209 7073 29 -6 20 -3"], [13, "2218 7084 18 17"], [13, "2282 7030 2 25 -16 25 -10 10"], [13, "2291 7061 29 -4 30 -7"], [13, "2295 7073 26 20"], [13, "2296 7112 -28 1 -27 13 -37 11"], [13, "2196 7161 29 0 29 -6 28 -8 21 -2"], [13, "2167 7203 29 -2 28 -7 29 -6 29 -5 29 -5 31 3"], [13, "2233 7132 11 23 -3 29 1 30 12 26 28 7 30 1 29 -4 23 -12 0 -39"], [13, "2503 7073 26 -2 27 0 -11 26"], [13, "2496 7118 28 -7 35 -3"], [13, "2485 7069 6 25 -5 29 -8 29 -11 28 -14 26 -24 28"], [13, "2486 7161 4 29 -4 32"], [13, "2495 7163 23 -1 29 -4 11 18 -3 30 -23 -1"], [13, "2522 7135 7 25 -2 29 -2 30 -4 30 2 20"], [13, "2590 7112 6 27 -1 30 -2 27"], [13, "2627 7067 13 20 -2 30 -2 29 -1 30 0 30 0 30 -7 25 -32 -16"], [6, "2894 7023 26 1 26 1 26 0 26 1 26 -1 26 0 26 2 24 7 21 13 17 18 11 22 4 25 0 25 0 25 -1 25 0 25 0 25 -4 25 -9 23 -15 20 -19 15 -23 9 -25 2 -25 -1 -25 -1 -24 -1 -25 -1 -25 -1 -25 -1 -25 -4 -23 -9 -21 -15 -16 -19 -10 -22 -4 -24 -1 -25 -1 -24 -2 -24 -1 -24 0 -24 2 -25 9 -22 15 -19 20 -14 23 -8 25 -4 25 -1 26 -1 25 -1 19 -1"], [7, "2913 7053 24 18"], [7, "2890 7094 26 -2 25 -7 23 -3"], [7, "2898 7104 13 16"], [7, "2942 7092 -3 24 -9 11"], [7, "2857 7146 25 -1 25 -6 26 -7 25 -2"], [7, "2874 7176 25 -3 25 -7 26 -7 9 1"], [7, "2919 7141 9 19 0 27 -1 26 -25 -2"], [7, "2892 7184 -10 34"], [7, "2933 7180 20 12"], [7, "3018 7067 -6 19 -25 14"], [7, "2971 7098 9 22 0 26 -4 26 -7 26 -12 23 -7 9"], [7, "2989 7138 22 -7 25 -6 25 -1"], [7, "3012 7138 11 12 0 26 0 27 -1 26 0 30"], [8, "3178 7010 21 -21 21 -21 8 -8"], [8, "3198 7080 28 -9 32 -11"], [5, "824 7432 -1 21 -14 19 -11 9"], [5, "832 7457 24 -3 13 -1"], [5, "836 7465 12 13"], [5, "886 7426 0 20 -20 24"], [5, "890 7449 24 -3 21 -3"], [5, "894 7467 18 16"], [5, "892 7489 -22 1 -23 9 -24 6"], [5, "815 7520 24 1 24 -4 23 -5 10 1"], [5, "794 7553 24 -1 23 -4 24 -4 24 -3 24 -1 13 3"], [5, "842 7506 7 20 -3 24 1 24 15 17 24 4 24 -1 23 -4 5 -21 0 -13"], [5, "1059 7434 22 -1 22 0 -9 21"], [5, "1050 7467 24 -6 28 -1"], [5, "1042 7426 6 20 -5 24 -6 23 -9 22 -12 21 -21 24"], [5, "1044 7500 3 23 -3 27"], [5, "1050 7502 19 0 24 -4 9 14 -2 24 -20 0"], [5, "1071 7481 5 20 -2 24 -2 25 -3 24 2 18"], [5, "1125 7465 6 21 -2 24 -2 23"], [5, "1159 7423 10 16 -2 24 -1 24 -2 25 0 24 0 24 -4 22 -28 -12"], [5, "1273 7446 23 1 24 -4 24 -3 23 -2"], [5, "1302 7452 -2 19 -13 14"], [5, "1239 7493 12 20 2 24 1 24 4 22"], [5, "1250 7494 23 -1 24 -4 24 -4 24 -3 24 -2 14 15 -3 24 -3 24 -5 24 -4 18"], [5, "1286 7498 7 16 0 25 3 31"], [5, "1323 7487 7 20 -1 24 -5 31"], [5, "1297 7521 20 -5"], [5, "1300 7546 19 -5"], [5, "1264 7579 21 -4 24 -2 24 -2 27 0"], [5, "1458 7494 23 -3 23 -8 21 -3"], [5, "1486 7422 12 14 1 24 1 24 1 24 1 24 1 25 0 24 1 12"], [5, "1492 7497 -5 22 -10 22 -12 21 -9 12"], [5, "1504 7505 18 13"], [5, "1596 7439 -21 7 -24 17"], [5, "1532 7454 10 20 -1 25 -2 24 -6 23 -10 22 -6 8"], [5, "1551 7503 23 -7 22 0 -4 24 -8 23 -14 19 -29 14"], [5, "1545 7511 17 17 16 18 19 16 22 7 14 2"], [5, "1678 7449 23 4 24 -4 24 -3 24 -2 24 -1 25 -2 27 7"], [5, "1707 7480 9 20 5 26"], [5, "1717 7483 23 -1 20 5 -13 22"], [5, "1726 7518 22 -6 16 2"], [5, "1790 7449 9 13 0 24 0 25 -1 24 0 25 -2 24 -19 -4 -11 -7"], [5, "1912 7464 9 21 -1 24 5 16 23 -14"], [5, "1948 7423 10 14 0 24 0 24 0 25 -1 24 -2 24 0 22"], [5, "1997 7420 5 20 -9 22 -18 27"], [5, "1989 7480 23 -4 24 -6 18 -3"], [5, "2017 7481 8 20 -5 24 -13 19 -21 13 -20 5"], [5, "1976 7502 18 14 15 18 16 19 19 13 23 6 14 2"], [5, "2160 7444 24 0 24 -3 24 -2 25 -2 25 4"], [5, "2188 7427 12 18 2 15"], [5, "2242 7418 0 21 -6 18"], [5, "2190 7485 23 -5 24 -4 30 -4"], [5, "2177 7476 7 21 -1 24 -5 24 -8 23 -14 21"], [5, "2150 7478 5 22 19 3"], [5, "2134 7537 23 -2 18 -8"], [5, "2156 7543 -8 23 -11 13"], [5, "2204 7499 31 -2"], [5, "2218 7506 -1 12"], [5, "2202 7528 23 -6 1 16"], [5, "2203 7545 24 -3 8 1"], [5, "2215 7544 -1 13"], [5, "2195 7497 5 22 -2 25 -1 24 19 -4 22 0"], [5, "2228 7461 14 16 3 24 6 23 8 23 12 21 16 18 15 -7 4 -21"], [5, "2274 7501 4 21 -7 23 -13 21 -17 16 -7 6"], [5, "2263 7449 20 14"], [5, "2406 7423 10 20 4 24"], [5, "2415 7425 20 -2 24 -5 13 14 -8 23 -7 6"], [5, "2418 7448 23 -6 14 -1"], [5, "2427 7464 21 -5 13 -4"], [5, "2371 7488 23 0 24 -4 24 -4 24 -3 24 -3 19 3"], [5, "2390 7495 5 20 0 24 -3 12"], [5, "2426 7489 5 21 0 25 -2 24 -1 24 2 14"], [5, "2402 7515 19 -6"], [5, "2401 7533 19 -6"], [5, "2371 7557 23 -1 22 -9 27 -12"], [5, "2442 7506 23 -4 18 4 -8 23 -13 20 -21 12 -10 2"], [5, "2442 7516 19 15 16 17 19 15 23 4 15 2"], [5, "2662 7408 -4 20 -18 17 -26 13"], [5, "2667 7430 25 -1 12 11 -16 18 -18 16 -20 14 -21 12 -15 6"], [5, "2636 7452 16 16"], [5, "2690 7485 -18 15 -18 15 -20 14 -11 4"], [5, "2673 7504 24 -4 21 5 -13 21 -15 19 -17 17 -20 14 -21 11 -23 8 -14 2"], [5, "2640 7530 22 22"], [5, "2879 7428 20 12 6 9"], [5, "2818 7491 23 0 24 -4 24 -4 24 -2 24 -3 24 -2 15 5"], [5, "2862 7510 -2 21 -16 18 -20 12"], [5, "2914 7513 17 17 17 18 4 13"], [5, "3075 7468 24 -1 24 -5 23 -7 13 0"], [5, "3105 7416 10 17 -1 24 -1 24 -4 17"], [5, "3073 7511 24 -2 23 -6 15 7 -9 23 -13 20 -18 16 -22 11 -28 6"], [5, "3078 7520 21 12 18 16 18 15 21 13 23 5 30 0"], [5, "3335 7406 8 20 -6 23"], [5, "3299 7423 17 17"], [5, "3379 7413 -8 17 -12 9"], [5, "3273 7452 -5 22 -3 14"], [5, "3280 7456 23 1 24 -4 24 -3 24 -3 24 0 0 17 -8 8"], [5, "3299 7470 10 20 3 15"], [5, "3311 7471 20 0 24 -4 9 13 -9 8"], [5, "3319 7496 21 -2 29 -1"], [5, "3288 7521 5 21 -3 27"], [5, "3305 7529 19 -6 24 -2 24 -3 13 13 -1 24 -18 5 -10 -4"], [5, "3327 7506 8 14 -1 24 -1 24 -2 24 0 12"], [5, "3497 7430 10 20 2 24 -1 24 -3 24 -7 23 -13 25"], [5, "3512 7432 23 0 23 -5 24 -5 20 8 1 23 2 24 3 24 2 24 2 24 -9 16 -20 -8"], [5, "3529 7472 24 -2 27 -6"], [5, "3533 7507 23 -2 24 -5 11 1"], [5, "3542 7434 11 6 1 24 2 24 1 24 1 25 2 24"], [5, "3736 7416 2 21 -13 21 -14 13"], [5, "3743 7437 23 -4 16 -3"], [5, "3749 7448 14 14"], [5, "3799 7400 2 20 -13 21 -8 8"], [5, "3807 7429 24 -4 25 -5"], [5, "3810 7444 20 16"], [5, "3808 7472 -22 1 -22 11 -29 9"], [5, "3728 7506 24 0 24 -5 23 -7 16 -2"], [5, "3708 7544 24 -2 24 -6 24 -5 23 -5 24 -4 24 2"], [5, "3757 7489 10 19 -3 24 1 24 11 21 23 5 24 0 24 -4 17 -11 0 -30"], [5, "3960 7566 10 16 -8 18 -5 8"], [5, "4056 7501 23 4 24 -3 24 -3 24 -1 24 -2 24 -1 30 7"], [5, "4312 7422 4 20 -11 21 -14 20 -14 20 -15 15"], [5, "4310 7462 23 -7 9 0"], [5, "4290 7490 24 -4 16 -2"], [5, "4281 7525 23 -3 24 -5"], [5, "4304 7498 8 20 -2 25 4 17 20 -15"], [5, "4372 7460 24 -3 23 -6 6 18 -10 21"], [5, "4368 7483 24 -3 24 -5 24 -4 16 2"], [5, "4376 7502 24 -3 28 -3"], [5, "4376 7526 24 -4 26 -3"], [5, "4369 7545 22 -3 24 -5 24 1"], [5, "4394 7425 11 17 -2 24 -1 24 -1 24 0 24 -1 25 0 10"], [5, "4337 7482 22 -6 -5 23 4 16 0 21 -10 22 -19 23"], [5, "4338 7549 23 7 20 14 21 12 22 8 24 -1 12 -2"], [5, "4504 7503 24 -3 22 -8 23 -5"], [5, "4537 7432 9 19 0 24 -2 24 -2 24 -2 24 19 -8 19 -17"], [5, "4582 7486 23 -2 23 -6 23 -4 3 19 -3 24 -4 23 -9 23 -18 3 -10 -6"], [5, "4602 7488 4 20 -8 23 -12 20 -16 19 -23 17"], [5, "4720 7490 24 -2 23 -7 12 -1"], [5, "4752 7429 10 18 -1 24 1 24 0 24 1 24 0 25 -6 14 -23 -10"], [5, "4710 7550 19 -6 19 -15 19 -15 9 -8"], [5, "4814 7428 -1 21 -14 19 -10 9"], [5, "4815 7456 24 -4 1 16 -14 19"], [5, "4786 7495 10 20 6 19"], [5, "4796 7495 22 0 23 -6 21 5 -4 24 -7 9"], [5, "4775 7538 24 0 24 -4 24 -2 24 -3 20 4"], [5, "4817 7498 6 19 -4 24 -10 22 -18 16 -15 5"], [5, "4828 7540 16 18 16 18 21 10 14 3"], [5, "4998 7590 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "433 7922 9 26 10 26 11 24 26 10 25 11 9 11 -25 9 -25 9 -18 18 -10 25 -10 25 -12 -12 -9 -26 -10 -25 -24 -11 -26 -11 -16 -11 25 -8 25 -9 20 -14 10 -25 10 -24 5 -12"], [13, "832 7903 6 24 -13 27 -14 26 -17 24 -11 11"], [13, "827 7966 6 29 1 29 -1 30 -2 30 3 13"], [13, "904 7890 27 16"], [13, "877 7928 29 -1 29 -6 31 -5"], [13, "887 7947 18 34"], [13, "896 7948 27 -4 26 4 -10 14"], [13, "909 7985 27 -9 21 1"], [13, "867 7992 -2 28 -3 16"], [13, "880 8010 29 -7 29 -7 30 -5 27 4 -14 20"], [13, "885 8029 29 -2 29 -6 27 0"], [13, "921 8035 9 25 1 29 -14 17 -21 -10"], [13, "1066 7944 30 -2 29 -7 13 0"], [13, "1061 7977 6 28 15 9 29 -9 13 -7"], [13, "1128 7961 5 27 -5 24"], [13, "1101 7890 11 20 -2 30 -2 29 -3 30 -4 29 -4 29 26 -9 20 -12"], [13, "1159 7912 29 -1 29 -5 30 -3 24 4"], [13, "1193 7919 0 25 -6 9"], [13, "1159 7954 7 27 -2 29 -6 29 -1 14"], [13, "1179 7958 29 -3 28 -3 6 26 -1 30 -1 30 -3 21"], [13, "1191 7973 11 22 -5 30 -7 28 -14 26 -23 18 -29 9"], [13, "1204 8068 22 21 16 27"], [13, "1441 7896 4 22 -18 30"], [13, "1397 7946 11 26 0 30 0 30 -1 29 0 28"], [13, "1415 7955 29 -3 29 -7 25 -2 5 24 2 29 1 30 1 29 1 30 -23 -1"], [13, "1418 7999 27 -7 29 -2"], [13, "1416 8042 28 -8 29 0"], [13, "1415 8089 28 -7 29 -4 19 3"], [13, "1645 7947 29 -2 36 -6"], [13, "1614 7998 29 -1 29 -7 37 -4"], [13, "1677 8000 -16 24 -13 26 20 1 34 -12"], [13, "1691 8016 20 33"], [13, "1711 7987 29 -3 28 -8 27 -5 1 27 -3 29 -6 29 -12 26 -32 -16"], [13, "1749 7905 10 24 -3 29 -5 30 -7 28 -11 28 -15 26 -19 23"], [13, "1900 7970 29 -1 29 -8 19 -1"], [13, "1941 7890 11 20 -2 30 -2 29 -2 30 -1 30 -1 30 -8 24 -26 -17"], [13, "1875 8042 27 -3 24 -17 26 -16 17 -9"], [13, "2016 7904 25 16 5 10"], [13, "1992 7966 29 1 29 -5 28 -1"], [13, "1997 8001 13 28"], [13, "2053 7987 5 24 -12 27 -11 18"], [13, "1962 8063 29 2 29 -3 30 -2 30 -2 23 7"], [13, "2209 7932 28 3 29 -2 30 -3 29 -2 18 4"], [13, "2267 7889 9 24 -5 29 -8 22"], [13, "2225 7962 10 22 0 29 0 30 4 30"], [13, "2239 7963 29 1 29 -6 14 18 -3 30 -1 30 -6 32"], [13, "2246 7997 27 -7 14 1"], [13, "2244 8026 28 -6 12 1"], [13, "2247 8053 27 -6 15 1"], [13, "2173 8082 28 5 30 -2 30 -2 29 -1 30 0 30 -1 21 8"], [5, "819 8279 24 1 24 -4 24 -4 16 -1"], [5, "818 8307 12 20 4 23 5 19"], [5, "834 8308 19 0 24 -5 24 -3 7 18 -5 24 -3 18"], [5, "844 8335 24 -5 18 0"], [5, "863 8311 7 19 -3 24"], [5, "844 8364 23 -6 25 -6"], [5, "796 8349 11 20 -1 24 11 13 23 -7 24 -5 24 -4 24 -2 9 -4"], [5, "927 8338 9 18 -2 24 -3 24 -1 12"], [5, "1038 8278 2 19 -10 21 -12 21 17 6 10 -4"], [5, "1065 8312 -3 21 -14 20 -13 19 17 2 20 -7"], [5, "1018 8413 22 -4 20 -14 18 -12"], [5, "1082 8326 23 -4 23 -9 9 0"], [5, "1080 8357 24 -4 23 -8 28 -5"], [5, "1086 8274 14 16 4 24 6 23 8 23 9 22 13 20 15 19 21 8 4 -24 1 -13"], [5, "1147 8355 -2 22 -14 19 -19 16 -24 11"], [5, "1119 8276 23 18"], [5, "1265 8408 11 17 -8 18 -5 8"], [5, "1397 8259 0 21 -14 19 -6 7"], [5, "1404 8273 24 -4 12 -1"], [5, "1405 8285 13 8"], [5, "1456 8248 2 21 -17 27"], [5, "1461 8272 23 -5 19 -3"], [5, "1470 8280 14 8"], [5, "1407 8309 15 10"], [5, "1452 8298 -9 24"], [5, "1352 8337 24 0 23 -5 24 -4 24 -3 24 -4 24 -3 17 -1 13 4"], [5, "1392 8350 6 21 -2 24 -4 24 -1 11"], [5, "1399 8352 22 -4 9 16 1 24 0 24 -7 15 -15 -7"], [5, "1400 8377 16 -4"], [5, "1400 8403 20 -5"], [5, "1450 8352 6 21 0 30"], [5, "1473 8337 12 19 0 24 2 24 -3 24 -24 -10"], [5, "1619 8294 23 17"], [5, "1605 8321 20 13 7 9"], [5, "1571 8371 23 1 24 -4 25 -2 24 -2 24 -1 24 -2 24 5"], [5, "1658 8277 13 15 -4 24 -4 23 -5 24 -8 23 -13 20 -19 15 -22 10 -16 4"], [5, "1674 8393 19 15 17 18 7 15"], [5, "1835 8411 11 16 -8 18 -5 7"], [5, "1944 8279 8 22 -2 24 -2 24 -2 24 -3 24 -4 23 -1 20"], [5, "1953 8283 20 2 24 -3 24 -2 24 -2 22 6 2 17 -2 24 -2 24 -1 24 0 25 -1 24 -4 27"], [5, "1977 8296 9 21 2 10"], [5, "1985 8301 21 -1 22 1 -8 14"], [5, "1991 8323 21 -1 20 0"], [5, "1974 8335 5 22 -4 31"], [5, "1983 8339 23 -1 22 2 -1 25 -2 25"], [5, "1995 8348 7 20 -6 23 -15 19 -19 6"], [5, "2010 8397 20 21"], [5, "1943 8433 17 -3 24 -1 25 0 24 0 20 0"], [5, "2171 8305 24 0 24 -4 23 -6 22 -2"], [5, "2166 8334 11 20 4 18"], [5, "2179 8336 23 -8 11 14 -8 11"], [5, "2182 8369 22 -7 9 1"], [5, "2154 8399 21 0 22 -9 30 -12"], [5, "2213 8257 16 14 3 24 6 24 7 23 8 23 10 22 15 19 18 16 14 -12 5 -19"], [5, "2275 8323 1 22 -10 21 -14 20 -19 15 -17 11"], [5, "2261 8263 24 19"], [5, "2447 8266 20 13 7 11"], [5, "2386 8323 23 1 24 -4 24 -4 24 -2 24 -2 24 -2 13 5"], [5, "2460 8347 23 6 11 15 -6 23 -9 22 -16 12 -24 -14"], [5, "2457 8327 0 18 -13 21 -15 19 -17 17 -21 12 -9 5"], [5, "2597 8324 24 -3 23 -7 13 -2"], [5, "2629 8267 11 15 0 25 -1 24 -1 24 -1 25 -2 24 -1 28"], [5, "2630 8323 -5 24 -12 21 -13 20 -8 9"], [5, "2645 8338 15 19"], [5, "2683 8287 21 -1 24 -5 24 -3"], [5, "2696 8316 24 -2 26 -5"], [5, "2697 8349 24 -4 23 -2"], [5, "2714 8322 5 20 -4 28"], [5, "2687 8377 23 -2 24 -5 22 1"], [5, "2669 8283 8 18 1 24 0 24 -1 25 -1 24 3 18 23 -6 24 -4 24 -2 21 3"], [5, "2855 8408 11 16 -8 18 -5 8"], [5, "2983 8270 1 21 -13 20 -11 10"], [5, "2991 8288 23 -5 13 -2"], [5, "2994 8300 14 13"], [5, "3041 8259 1 21 -18 25"], [5, "3047 8279 24 -4 20 -4"], [5, "3052 8297 20 15"], [5, "3050 8321 -22 1 -22 11 -24 7"], [5, "2979 8358 24 -1 24 -5 23 -7 10 0"], [5, "2961 8392 23 -2 24 -5 24 -5 24 -5 24 -3 13 3"], [5, "3009 8338 9 19 -1 24 2 24 16 17 24 3 24 -2 23 -6 5 -20 -1 -14"], [5, "3241 8256 10 18 -1 25 1 27"], [5, "3210 8291 -10 21 -7 10"], [5, "3278 8285 21 13 15 18"], [5, "3179 8360 23 1 24 -3 24 -3 24 -4 24 -4 13 3"], [5, "3236 8339 9 20 -5 23 -11 21 -19 15 -27 10"], [5, "3253 8365 12 20 16 18 17 17 20 14 24 4 9 1"], [5, "3427 8255 6 20 -11 21 -12 21 -13 20 -11 11"], [5, "3426 8314 5 23 1 24 -1 24 -1 24 2 14"], [5, "3488 8245 22 14"], [5, "3465 8278 24 -1 23 -5 28 -3"], [5, "3469 8300 13 20 3 8"], [5, "3481 8297 22 -3 22 2 -8 13"], [5, "3491 8326 22 -7 17 1"], [5, "3456 8334 -2 23 -3 14"], [5, "3468 8348 24 -5 24 -5 24 -4 22 2 -10 18"], [5, "3474 8367 23 -2 24 -5 24 1"], [5, "3503 8368 7 20 1 24 -10 16 -19 -9"], [5, "3654 8279 21 21"], [5, "3745 8263 -4 17 -18 13"], [5, "3656 8317 24 1 24 -4 24 -4 9 1"], [5, "3614 8357 23 1 24 -3 25 -3 24 -1 24 -2 24 -2 22 2 8 3"], [5, "3689 8250 14 15 -3 24 -1 24 -1 25 -2 24 -1 24 -1 25 -1 26"], [5, "3921 8271 -22 3 -21 13 -21 9"], [5, "3840 8327 22 -1 24 -6 23 -5 14 0"], [5, "3884 8290 5 17 -1 24 -1 24 -2 24 -3 24 2 20"], [5, "3887 8326 -9 21 -14 20 -16 18 -11 11"], [5, "3894 8342 18 12"], [5, "3960 8266 9 16 -2 25 -3 24 -1 27"], [5, "3937 8317 -8 29"], [5, "3989 8303 21 11 13 14"], [5, "3987 8332 1 21 -11 21 -14 20 -17 17 -20 14 -28 15"], [5, "4136 8259 5 17 -15 27"], [5, "4106 8298 10 21 2 25 0 24 0 24 2 28"], [5, "4118 8306 23 -3 23 -7 22 0 6 14 2 24 3 24 2 24 1 24 -9 10 -10 -3"], [5, "4123 8343 22 -8 25 -2"], [5, "4125 8377 22 -7 26 -1"], [5, "4125 8414 22 -6 24 -4 17 1"], [5, "4312 8301 24 -1 28 -5"], [5, "4289 8341 24 -1 23 -6 29 -3"], [5, "4338 8339 -12 19 -11 22 19 -1 25 -9"], [5, "4355 8355 16 26"], [5, "4373 8335 23 -2 24 -6 21 -4 0 24 -3 24 -5 24 -14 16 -21 -12"], [5, "4403 8270 8 20 -3 24 -3 24 -7 23 -9 23 -12 20 -12 15"], [5, "4579 8250 24 16"], [5, "4534 8285 24 -1 23 -4 24 -4 24 -3 26 3"], [5, "4572 8287 7 20 0 29"], [5, "4607 8284 6 21 2 30"], [5, "4553 8304 -9 23 -7 12"], [5, "4627 8303 22 11 12 13"], [5, "4558 8352 24 0 23 -6 16 9 -11 22 -16 18 -21 11 -23 7 -11 1"], [5, "4568 8366 21 12 18 15 20 14 23 7 29 0"], [5, "4743 8307 24 -4 29 -7"], [5, "4729 8346 23 -4 22 -8 25 -6"], [5, "4760 8262 11 15 1 24 1 24 0 24 -4 24 -11 22 -25 19"], [5, "4784 8358 18 22"], [5, "4805 8273 10 21 2 24 -2 25 1 15"], [5, "4818 8273 23 -2 22 0 4 22 2 25 2 24 -1 13"], [5, "4827 8291 10 17 0 24 -2 24 -6 24 -12 20 -18 16 -9 5"], [5, "4844 8350 7 22 0 24 13 18 24 1 23 -5 -1 -24 -1 -10"], [5, "4988 8275 24 -1 25 -4"], [5, "4976 8294 10 28"], [5, "4986 8293 22 0 24 -5 -2 18"], [5, "4988 8320 22 -5 25 -1"], [5, "5005 8251 8 16 -2 24 -2 24 -2 24 1 12"], [5, "5003 8322 -15 18 -20 14 -8 3"], [5, "5020 8328 15 12"], [5, "5069 8255 1 20 -12 21 -12 14"], [5, "5067 8289 24 -4 22 -3"], [5, "5087 8294 -1 20 -16 18 -24 11"], [5, "5056 8305 18 15 17 16 21 11 23 3"], [5, "5009 8361 24 1 24 -4 18 -1"], [5, "5036 8365 6 19 -6 27"], [5, "5048 8388 24 -5 9 0"], [5, "4997 8378 10 20 3 13"], [5, "4969 8421 23 1 24 -3 25 -1 24 -2 24 0 20 4"], [5, "5239 8418 -10 17 -19 0 -10 -15 7 -18 19 -2 13 20"], [14, "283 2081 31 -2 30 -2 30 -2 30 -1 30 0 29 0 30 0 30 0 31 1 31 0 30 1 31 0 31 -1 31 0 31 -1 30 -1 30 0 30 0 29 0 29 1 28 2 28 2 28 2 28 3 28 2 28 2 29 1 29 1 30 0 29 0 31 -1 30 -1 31 -1 30 -1 31 -1 30 -1 31 0 30 0 29 0 30 1 30 0 29 0 30 -1 30 -1 30 -2 30 -2 31 -2 32 -2 31 -2 32 -1 32 -1 32 -1 32 0 32 1 31 2 31 1 30 2 30 2 30 1 29 2 29 0 28 1 29 0 29 0 29 0 30 0 29 0 30 1 30 1 30 1 30 2 30 2 30 1 30 1 29 1 29 -1 29 0 28 -2 29 -2 28 -2 28 -2 29 -2 29 -2 29 -1 30 -1 30 -1 31 0 31 0 32 1 31 0 32 0 32 0 31 0 31 -1 31 -1 31 -1 30 -1 30 -1 30 0 30 1 30 1 30 2 30 2 31 2 30 3 32 2 31 2 31 1 31 1 31 0 31 0 30 -1 30 -1 30 0 29 -1 28 -1 28 0 28 0 28 1 29 0 28 0 28 0 29 0 30 -1 29 -1 30 -2 30 -2 31 -2 30 -2 31 -2 30 -2 30 -1 30 0 29 0 30 1 29 1 29 1 29 2 30 1 30 2 30 0 31 1 31 0 32 0 31 0 32 0 33 0 32 1 31 1 32 1 31 2 31 2 30 2 30 1 29 1 30 1 29 0 29 -1 29 -1 29 -2 30 -2 30 -2 30 -2 30 -2 30 -1 30 -1 31 0 29 0 30 0 30 0 28 0 29 0 29 0 28 -1 28 -2 28 -1 28 -1 29 -1 29 -1 29 0 30 1 31 1 31 2 31 2 31 3 31 2 32 2 31 2 31 6 30 5 28 13 27 14 22 19 21 20 15 25 14 27 8 28 5 30 3 30 1 31 1 31 1 30 2 30 1 30 2 29 1 28 1 29 0 27 0 28 -1 27 -1 28 -2 29 -1 29 -2 29 -2 31 -2 30 -1 32 -1 31 -1 31 -1 31 0 31 0 30 0 30 1 30 0 30 0 30 0 30 -1 31 0 30 -1 32 -1 32 -1 32 -1 32 -1 32 0 31 0 32 0 30 1 30 1 29 2 29 2 28 2 28 2 28 2 29 1 28 2 30 1 29 0 30 0 30 0 30 0 30 -1 30 0 29 -1 29 0 29 -1 28 0 29 1 28 0 29 0 30 1 30 0 30 0 32 0 31 0 33 -1 32 -1 32 -2 32 -2 32 -2 31 -2 30 -2 30 -1 30 -2 30 -1 29 0 30 0 30 1 31 0 30 1 31 2 31 1 31 1 30 1 30 0 30 1 29 0 28 0 28 0 28 -1 28 0 27 1 28 0 29 1 29 1 29 1 31 2 30 1 31 2 31 2 31 1 31 1 30 1 30 0 30 0 30 -1 29 -1 30 -2 30 -1 31 -2 31 -1 32 -2 32 -1 32 -1 32 0 32 -1 32 0 31 0 31 1 30 0 29 -1 29 0 28 -1 28 0 29 -1 29 -2 29 -1 29 -1 30 -1 30 -1 30 0 30 0 30 0 29 1 29 2 29 1 28 2 29 2 28 2 28 2 29 1 29 2 30 0 31 1 31 0 32 -1 32 0 32 0 32 -1 32 0 31 0 31 0 31 1 30 1 30 0 29 1 30 1 30 0 31 0 30 0 31 -1 32 -1 31 -1 31 -2 30 -2 31 -2 29 -2 29 -2 28 -2 28 -1 28 -1 27 0 28 0 28 1 29 0 29 1 30 1 30 1 31 1 30 0 31 0 30 0 31 0 30 0 29 -1 30 0 29 0 30 1 30 0 30 1 31 2 31 1 32 2 32 2 32 2 33 2 32 1 31 1 32 1 30 0 30 -1 29 -1 29 -1 29 -1 28 -1 29 -2 29 -6 29 -6 30 -14 27 -14 26 -20 23 -21 21 -26 15 -26 13 -29 6 -30 3 -30 0 -31 -2 -31 -2 -31 -2 -32 -1 -31 -1 -32 0 -31 1 -31 1 -31 2 -30 2 -30 2 -29 1 -29 2 -29 1 -28 1 -28 0 -28 0 -29 0 -28 0 -29 0 -29 0 -30 1 -30 1 -30 1 -30 2 -30 1 -30 1 -30 1 -30 0 -30 0 -29 -1 -29 -2 -29 -2 -29 -3 -29 -2 -29 -2 -30 -2 -30 -1 -30 -1 -31 0 -31 0 -32 1 -32 0 -32 1 -32 0 -32 0 -32 -1 -31 -1 -31 0 -30 -1 -31 -1 -29 0 -30 0 -29 1 -30 2 -29 2 -30 2 -30 2 -30 3 -30 2 -30 1 -31 2 -30 0 -31 0 -30 -1 -30 -1 -29 -1 -29 -1 -29 -1 -29 0 -28 0 -28 0 -28 0 -28 0 -28 0 -29 0 -29 0 -29 -1 -30 -2 -31 -1 -31 -3 -31 -2 -31 -2 -31 -2 -31 -1 -31 -1 -30 0 -31 1 -30 1 -30 2 -30 1 -29 2 -30 2 -31 1 -30 0 -31 1 -31 0 -31 0 -32 0 -31 0 -32 0 -32 1 -31 1 -31 2 -31 1 -30 2 -30 2 -29 1 -29 1 -29 0 -28 -1 -28 -1 -29 -2 -29 -2 -28 -2 -30 -2 -29 -2 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 0 -30 1 -29 0 -29 -1 -29 0 -29 -1 -28 -1 -29 -1 -29 -1 -29 -1 -30 0 -30 0 -30 1 -31 2 -32 2 -32 2 -31 3 -32 2 -32 2 -32 1 -31 1 -32 1 -30 0 -31 -1 -30 -1 -30 0 -29 -1 -30 -1 -30 0 -29 0 -30 1 -31 0 -30 1 -31 0 -31 0 -30 -1 -31 -1 -30 -2 -31 -2 -29 -2 -30 -2 -29 -3 -28 -1 -28 -2 -28 0 -28 0 -28 1 -28 1 -29 1 -29 1 -29 2 -30 1 -30 1 -30 0 -31 0 -31 0 -30 0 -31 0 -31 0 -30 1 -30 1 -30 1 -30 2 -30 2 -30 2 -29 -1 -30 -3 -28 -9 -28 -14 -25 -17 -22 -22 -21 -25 -15 -29 -13 -29 -7 -32 -5 -31 -2 -32 -1 -30 0 -31 -1 -30 1 -30 1 -29 1 -30 1 -31 1 -30 2 -31 1 -31 1 -32 1 -31 0 -31 0 -31 0 -30 0 -30 0 -29 0 -28 0 -28 1 -28 0 -28 1 -27 2 -29 1 -28 2 -29 1 -30 2 -30 1 -31 1 -30 0 -31 0 -30 -1 -30 -1 -30 -1 -29 -2 -29 -2 -30 -2 -29 -1 -30 -2 -30 -1 -31 -1 -31 0 -32 0 -32 0 -33 0 -32 0 -32 0 -32 0 -31 0 -31 -1 -30 0 -29 -1 -29 -1 -29 -1 -29 -1 -29 -1 -29 -1 -30 0 -30 1 -30 1 -30 1 -30 1 -30 2 -30 2 -29 2 -29 2 -28 2 -28 1 -28 1 -28 1 -28 0 -28 0 -30 0 -30 -1 -30 -1 -31 0 -32 0 -32 -1 -31 0 -32 1 -31 0 -31 1 -31 0 -30 1 -30 0 -30 0 -30 -1 -30 -1 -31 -1 -31 -2 -31 -1 -31 -2 -32 -2 -32 -2 -31 -2 -31 -1 -30 -1 -30 -1 -29 0 -28 1 -28 0 -28 1 -27 1 -28 2 -29 1 -29 0 -29 1 -30 0 -30 0 -30 0 -30 0 -31 0 -30 0 -29 0 -30 0 -29 1 -29 1 -29 2 -29 1 -30 2 -30 2 -31 1 -31 2 -32 1 -32 1 -33 0 -32 0 -32 -1 -32 -1 -31 -1 -31 -2 -29 -2 -30 -1 -29 -2 -29 -1 -29 0 -30 -1 -30 0 -30 0 -30 0 -30 0 -31 0 -30 0 -30 -1 -29 0 -29 -1 -29 -1 -28 -2 -28 -1 -27 -1 -28 -1 -28 -1 -29 0 -29 0 -30 0 -31 1 -31 1 -31 2 -32 2 -31 2 -31 2 -31 2 -31 1 -30 1 -30 1 -30 0 -30 0 -30 0 -30 0 -31 -1 -32 0 -31 0 -32 0 -32 0 -32 1 -31 1 -31 0 -30 1 -30 1 -29 0 -28 0 -28 0 -28 0 -28 -2 -28 -1 -29 -2 -29 -2 -30 -2 -29 -2 -31 -2 -30 -1 -30 -1 -30 -1 -29 -1 -30 1 -28 0 -29 1 -29 0 -29 1 -29 1 -30 1 -30 0 -31 0 -31 0 -32 0 -33 -1 -32 3 -32 5 -32 9 -29 14 -28 18 -24 22 -22 25 -17 28 -13 30 -11 31 -4 32 -4 32 -1 31 -2 31 -2 4 -1"], [9, "470 9341 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "394 9418 -21 -23 -19 -24 -18 -26 -13 -29 2 -29 27 0 23 20 7 -16 1 -31 0 -30 6 -29 27 -3 8 28 -1 30 -2 30 2 -31 1 -31 3 -31 26 -12 16 23 -1 30 -1 31 0 12 1 -30 17 -22 25 13 1 31 -1 32 -2 31 -5 31 -10 30 -18 25 -27 14 -29 -5 -27 -10"], [11, "720 9457 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "849 9186 39 2 39 -6 39 -7 32 -2"], [3, "850 9243 19 30 6 39 9 33"], [3, "869 9244 31 0 38 -8 39 -5 18 27 -9 38 -7 37"], [3, "888 9285 39 -6 32 -2"], [3, "916 9249 12 31 -5 41"], [3, "886 9341 38 -9 43 -9"], [3, "806 9310 18 33 0 39 15 25 38 -10 39 -9 39 -6 39 -4 24 -6"], [3, "1023 9292 15 29 -4 40 -4 39 -3 24"], [3, "1198 9217 38 1 38 -5 39 -6 39 -4 40 -3 38 0 18 5"], [3, "1300 9134 3 35 -15 37 -18 36 -20 34 -26 31 -29 26 -20 13"], [3, "1260 9280 0 40 -6 39 1 16"], [3, "1269 9277 28 2 40 -6 39 -6 22 22 -2 40 -13 27 -29 -18"], [3, "1313 9235 15 19 0 39 -1 39 -1 39 -1 40 -1 46"], [3, "1635 9234 38 -4 38 -10 30 -4"], [3, "1617 9154 11 27 -7 40 -6 39 -4 40 32 -9 38 -11 38 -8 39 2 -4 39 -8 38 -10 38 -27 14 -26 -17"], [3, "1548 9355 39 -1 38 -9 39 -9 40 -6 19 7"], [3, "2021 9197 -1 33 -20 23"], [3, "2025 9236 39 -4 51 -9"], [3, "2057 9165 14 31 -2 39 -8 41"], [3, "1992 9286 39 -1 39 -6 39 -4 41 4"], [3, "2037 9289 0 34 -25 30 -18 13"], [3, "2074 9283 7 33 -1 40 30 21 39 -5 7 -33 1 -20"], [3, "1938 9169 36 34"], [3, "1899 9276 38 -9 22 14 -12 37 8 49"], [3, "1903 9373 38 -3 38 3 37 15 37 14 38 13 38 6 51 -9"], [3, "2267 9255 39 -7 38 -12 15 -2"], [3, "2312 9164 18 28 0 39 2 40 2 39 4 40 2 39 -22 12 -30 -12"], [3, "2252 9352 33 -15 29 -26 38 -30"], [3, "2379 9189 39 -2 38 -10 1 29 -19 34 -26 29 -33 22 -21 7"], [3, "2376 9214 33 18 31 24 33 20 38 7 35 -1"], [3, "2388 9324 40 -3 50 -11"], [3, "2366 9375 38 -2 39 -7 39 -8 38 4"], [3, "2424 9287 16 23 3 40 3 40 4 53"], [12, "412 9945 -19 -21 -17 -21 -16 -23 -11 -25 2 -26 25 0 21 17 7 -14 1 -27 2 -27 6 -26 25 -2 8 25 0 27 -1 26 2 -26 1 -27 2 -27 22 -10 14 21 -1 27 -1 26 -1 12 1 -27 14 -21 22 12 0 27 -1 27 -1 27 -4 28 -9 26 -15 22 -24 13 -26 -3 -23 -9"], [13, "848 9749 29 2 29 -4 30 -4 20 0"], [13, "812 9820 29 0 29 -4 30 -3 29 -3 30 -3 24 6"], [13, "883 9757 7 24 -7 29 -8 29 -13 27 -18 24 -23 18 -21 9"], [13, "897 9823 8 25 -3 30 4 29 27 10 29 1 29 -6 4 -29 0 -11"], [13, "1101 9732 27 -4 2 18 -4 26 13 26 -28 3"], [13, "1083 9730 11 26 1 29 0 30 -1 30 -4 29 -2 31"], [13, "1178 9735 27 -10 28 0 -3 29 -7 29 -2 15"], [13, "1173 9766 33 -9"], [13, "1176 9799 33 -6"], [13, "1161 9724 11 26 1 29 0 30 -1 30 -2 29 3 25 24 -17 10 -8"], [13, "1241 9797 -9 22 -17 13"], [13, "1176 9799 18 22 21 21 22 20 26 11 26 2"], [13, "1399 9746 29 0 30 -5 29 -5 18 -1"], [13, "1398 9779 14 24 4 29 5 19"], [13, "1417 9783 23 -1 29 -6 29 -3 6 24 -8 29 -4 18"], [13, "1430 9814 29 -6 21 -1"], [13, "1445 9788 8 25 -4 27"], [13, "1425 9847 28 -7 29 -7"], [13, "1368 9827 12 25 -1 30 16 12 28 -8 29 -6 30 -5 35 -7"], [13, "1524 9816 10 23 -3 30 -4 29 -2 12"], [13, "1646 9753 28 0 30 -5 29 -4 30 -4 29 -3 35 5"], [13, "1718 9699 3 27 -10 27 -14 27 -15 25 -19 23 -30 23"], [13, "1697 9794 0 30 -3 38"], [13, "1699 9796 22 0 29 -4 30 -4 12 21 -1 30 -15 10 -15 -9"], [13, "1726 9764 11 15 1 29 0 30 0 30 0 29 0 27"], [5, "802 10127 23 -1 24 -4 -2 22 -7 23 -12 21 -17 17 -27 10"], [5, "807 10150 18 16 17 17 16 18 3 9"], [5, "868 10118 24 -2 23 -6 9 13 -6 24 -8 22 -12 21 -17 17 -21 12"], [5, "868 10142 16 14 14 20 15 19 16 18 22 9 20 4"], [5, "1012 10142 24 -2 23 -6 17 -2"], [5, "1046 10079 10 16 -1 24 -1 25 -1 24 0 24 1 24 -2 21 -19 -2 -10 -4"], [5, "996 10202 21 -6 19 -14 21 -14 15 -9"], [5, "1143 10096 -10 17 -22 10 -10 6"], [5, "1090 10092 7 21 0 24 16 16 24 1 24 -4 5 -28"], [5, "1090 10177 7 22 -2 24 -1 24"], [5, "1104 10185 23 -7 22 0 4 19 0 24 -2 23 -13 -4"], [5, "1104 10209 23 -6 8 2"], [5, "1100 10238 23 -5 17 2"], [5, "1252 10117 24 1 24 -4 24 -5 23 -2"], [5, "1246 10144 11 20 4 19"], [5, "1256 10148 23 -7 11 14 -8 11"], [5, "1266 10178 22 -7 9 1"], [5, "1232 10207 21 1 23 -8 30 -12"], [5, "1295 10067 17 14 3 24 6 23 6 23 8 23 10 22 14 20 17 16 17 -4 6 -24"], [5, "1355 10139 2 22 -10 22 -15 20 -18 15 -18 11"], [5, "1344 10075 25 19"], [5, "1471 10095 20 14 4 8"], [5, "1455 10136 20 17"], [5, "1464 10249 -2 -22 10 -22 13 -30"], [5, "1536 10083 22 14"], [5, "1505 10116 23 -1 24 -6 24 -5 15 1"], [5, "1566 10118 22 10 6 7"], [5, "1523 10123 -6 19 -15 14"], [5, "1540 10133 -3 20 -5 17 23 -7 15 -2"], [5, "1564 10146 14 15"], [5, "1537 10175 -2 20 -16 18 -18 16 -16 8"], [5, "1532 10208 3 23 8 15 24 -18"], [5, "1601 10185 -19 6 -11 8"], [5, "1545 10190 19 13 18 16 20 13 31 1"], [5, "1699 10129 24 -2 23 -7 12 -1"], [5, "1730 10091 4 21 -9 23 -9 22 -10 22 19 2 30 -6"], [5, "1733 10152 5 21 -1 24 -1 24 -1 24 2 15"], [5, "1683 10218 22 -2 23 -10 25 -12"], [5, "1786 10098 6 19 -9 23 -12 21 -15 20"], [5, "1802 10120 14 20 16 17 21 9 13 3"], [5, "1820 10188 -20 6 -17 16"], [5, "1769 10179 5 21 -1 24 9 21 24 3 23 -7 6 -21 0 -12"], [5, "1982 10094 -22 4 -21 12 -15 5"], [5, "1910 10152 23 -2 23 -7 29 -5"], [5, "1949 10111 7 16 0 24 1 24 0 24 0 25 3 18"], [5, "1949 10152 -6 24 -13 20 -23 23"], [5, "1960 10163 19 18"], [5, "2024 10073 -3 20 -15 19 -18 16"], [5, "2018 10102 24 -3 -4 20 -15 19 -18 16 -13 7"], [5, "2004 10119 14 9"], [5, "2043 10147 -16 16 -16 18 -18 12"], [5, "2036 10169 23 -6 7 15 -12 21 -14 20 -17 17 -19 14 -27 10"], [5, "2017 10186 16 14"], [5, "2158 10120 24 -2 31 -5"], [5, "2132 10165 24 -1 23 -5 24 -6 10 2"], [5, "2184 10162 -13 19 -12 21 12 5 23 -9 11 -3"], [5, "2195 10177 15 19 1 9"], [5, "2220 10159 23 -1 23 -7 24 -5 2 19 -3 24 -5 24 -9 22 -19 0 -12 -8"], [5, "2252 10089 8 20 -4 24 -4 23 -7 24 -9 22 -12 21 -15 19 -5 6"], [5, "2384 10094 1 21 -11 21 -11 22 27 -2"], [5, "2404 10125 -2 20 -14 20 -11 20 20 -3 12 -6"], [5, "2362 10230 22 -5 20 -14 12 -8"], [5, "2450 10084 23 15"], [5, "2431 10114 -4 31"], [5, "2438 10120 21 -2 23 -6 24 0 -11 22"], [5, "2436 10145 -2 21 -18 25"], [5, "2430 10182 5 24 0 24 0 25"], [5, "2456 10158 24 -4 30 -7"], [5, "2479 10167 -14 18"], [5, "2456 10184 7 22 0 24 1 11"], [5, "2464 10187 23 -4 21 -1 2 24 1 24 -2 17"], [5, "2468 10211 30 -7"], [5, "2465 10237 23 -7 11 -1"], [5, "2620 10093 22 10 9 10"], [5, "2586 10153 23 -2 23 -6 24 -6 10 1"], [5, "2632 10175 22 5 -1 21 -7 23 -12 20 -24 -13"], [5, "2627 10157 1 19 -11 21 -14 20 -17 18 -9 8"], [5, "2690 10084 7 19 -5 23 -11 21 -9 14"], [5, "2684 10149 23 -6 23 -8 16 -1"], [5, "2704 10153 10 18 -5 24 -10 22 -18 16 -19 8"], [5, "2672 10180 18 15 15 19 17 17 21 11 29 5"], [5, "2837 10229 11 16 -8 18 -5 7"], [5, "2955 10148 24 1 23 -3 24 -5 24 -5 12 0"], [5, "2999 10081 10 19 -4 24 -9 23 -9 22 -13 21 -14 19 -16 18 -19 15 -16 10"], [5, "2983 10194 23 0 24 -4 25 -2"], [5, "3009 10198 6 21 -5 21"], [5, "2958 10251 23 0 24 -3 24 -2 24 -2 24 0 10 4"], [5, "3152 10107 23 3 24 -4 24 -3 24 -2 24 -2 25 -2 26 8"], [5, "3229 10112 7 20 0 24 0 24 -1 24 0 24 -1 26"], [5, "3246 10145 19 12 21 19"], [5, "3455 10078 -4 21 -17 16 -26 15"], [5, "3449 10108 24 -3 19 5 -15 19 -12 12"], [5, "3410 10146 9 20 -2 24 -5 23 -11 22 -24 20"], [5, "3428 10149 22 0 21 -4 24 -3 20 7 -2 22 0 24 -1 24 -1 24 -13 13 -18 -7"], [5, "3434 10177 24 1 31 -3"], [5, "3432 10208 24 2 24 -4 16 -1"], [5, "3457 10153 8 14 -1 24 -2 24 -2 24 -1 12"], [5, "3626 10091 1 21 -12 21 -11 21 26 -1"], [5, "3646 10123 -4 20 -14 20 -12 19 22 -3 10 -5"], [5, "3599 10220 21 -4 21 -12 12 -6"], [5, "3693 10084 23 17"], [5, "3672 10117 -5 31"], [5, "3676 10123 21 -1 24 -5 23 2 -12 21"], [5, "3679 10146 -3 21 -18 23"], [5, "3671 10179 4 24 0 24 -1 25"], [5, "3697 10163 24 -2 30 -4"], [5, "3720 10170 -14 17"], [5, "3694 10187 6 22 0 24 1 12"], [5, "3704 10186 23 -3 21 2 1 24 0 24 -2 17"], [5, "3704 10214 29 -5"], [5, "3702 10243 23 -6 11 1"], [5, "3861 10096 22 11 7 9"], [5, "3824 10151 23 -2 24 -5 31 -2"], [5, "3867 10176 22 6 -4 21 -8 23 -15 15 -19 -12"], [5, "3862 10151 -1 19 -13 21 -15 18 -25 22"], [5, "3928 10088 5 19 -7 23 -13 20 -8 11"], [5, "3922 10152 23 -4 24 -7 14 0"], [5, "3940 10154 8 19 -7 23 -12 21 -19 14 -16 5"], [5, "3909 10176 17 16 15 20 16 18 21 10 24 5"], [5, "4049 10104 9 20 0 24 -2 25 -4 23 -9 23 -13 22"], [5, "4064 10106 22 -7 6 21 0 24 1 24 1 25 1 24 -11 16 -18 -7"], [5, "4064 10148 17 -4"], [5, "4059 10179 21 -4"], [5, "4140 10079 24 18"], [5, "4115 10125 23 -1 24 -5 24 -5 11 1"], [5, "4137 10150 -14 18 -18 19"], [5, "4166 10138 21 11 9 10"], [5, "4157 10161 7 20 -8 22 -17 17 -29 11"], [5, "4121 10177 18 14 16 18 17 16 22 10 25 2"], [5, "4327 10077 24 -1 22 -5 18 -1"], [5, "4316 10097 12 21"], [5, "4328 10101 22 -7 24 -5 18 5 -9 7"], [5, "4332 10116 23 -5 24 -3 13 -2"], [5, "4349 10063 9 19 -1 24 -3 13"], [5, "4298 10125 -6 29"], [5, "4302 10129 20 0 24 -5 24 -4 24 -3 24 -3 9 13 -13 12"], [5, "4312 10140 10 22"], [5, "4321 10143 23 -7 -4 13"], [5, "4325 10161 24 -4"], [5, "4361 10132 9 21"], [5, "4367 10138 23 -6 -2 12"], [5, "4372 10149 27 -3"], [5, "4314 10174 24 0 24 -4 32 -4"], [5, "4322 10187 24 0 24 -4 24 -3"], [5, "4338 10162 8 21 -1 14"], [5, "4365 10156 5 21 -4 16"], [5, "4304 10207 24 -1 23 -4 24 -3 24 -2 16 3"], [5, "4344 10210 -19 13 -20 14 -24 10"], [5, "4341 10220 -1 24 18 -3 13 -9"], [5, "4400 10206 -11 13"], [5, "4362 10203 18 16 20 13 22 9 26 2"], [5, "4500 10161 24 2 23 -4 24 -4 24 -3 24 -3 24 -2 18 5"], [5, "4789 10077 10 15 1 25 -3 20"], [5, "4804 10118 23 -8 16 0"], [5, "4764 10146 11 19 6 25"], [5, "4773 10148 23 -1 23 -6 18 8 -10 20"], [5, "4782 10186 20 -7 23 -4 16 2"], [5, "4755 10203 -8 23 -8 15"], [5, "4777 10206 13 23"], [5, "4811 10199 15 25"], [5, "4847 10193 19 15 15 22"], [5, "4970 10090 20 -9 22 1 -1 21 -4 24 -2 10"], [5, "4974 10115 24 -5"], [5, "4972 10142 29 -10"], [5, "4955 10079 9 21 1 24 -1 24 -2 24 9 13 21 -13 11 -5"], [5, "4997 10152 17 17 6 13"], [5, "5054 10106 21 -1 21 -2 0 24 -3 24 -14 15 -14 -7"], [5, "5038 10103 10 9 0 24 0 25 0 24 0 24 0 24 0 14"], [5, "5227 10132 24 -1 24 -5 23 -5 14 1"], [5, "5252 10067 13 17 -1 24 -2 24 -4 24 -11 22 -25 17"], [5, "5269 10141 15 19 15 18 10 24"], [5, "5180 10074 20 13 6 9"], [5, "5162 10145 23 -7 14 9 -7 23 10 22 -1 9"], [5, "5162 10209 22 -3 24 -3 23 7 22 9 23 7 24 5 24 0 20 -5"], [5, "5446 10235 -10 17 -19 1 -11 -16 8 -18 19 -2 13 21"], [12, "327 10597 27 -1 27 -1 27 -1 27 -2 27 -1 27 0 27 -1 12 15 1 27 1 27 1 28 1 27 1 27 1 27 -3 23 -27 0 -27 1 -27 0 -27 0 -27 1 -27 0 -27 1 -8 -20 -1 -27 -1 -26 -1 -27 -1 -26 -1 -26 -1 -27 0 -17"], [12, "333 10668 27 -1 27 0 27 -1 27 -1 26 0 27 0 27 0 11 0"], [12, "331 10731 27 0 27 0 26 0 27 0 26 0 27 0 26 0 11 0"], [12, "400 10595 1 28 1 27 1 28 1 27 1 28 1 27 1 27 1 11"], [13, "865 10594 20 21"], [13, "955 10580 -6 22 -11 11"], [13, "857 10641 29 -1 29 -5 29 -5 23 3"], [13, "904 10564 12 23 -3 29 -3 30 -1 29 -2 30 1 18"], [13, "904 10647 -14 25 -21 21 -18 14"], [13, "933 10667 24 16 13 19"], [13, "818 10559 29 27"], [13, "786 10635 29 -5 18 9 -12 27 11 27 -3 15"], [13, "778 10728 28 -4 28 -1 28 10 27 12 28 9 29 5 37 -7"], [13, "1116 10543 3 25 -15 25 -17 24 -20 23 -16 14"], [13, "1104 10608 3 29 -1 29 -3 30 -3 29 1 14"], [13, "1176 10540 6 25 -12 27 -15 26 -17 22"], [13, "1166 10616 29 -7 29 -6 21 11 -20 23"], [13, "1184 10633 12 21 0 30 -1 29 -2 29 -33 -14"], [13, "1147 10671 -9 28 -6 14"], [13, "1221 10673 22 20 12 25"], [13, "1350 10637 29 -5 37 -9"], [13, "1376 10564 13 15 -1 30 -2 30 -1 30 -6 22"], [13, "1339 10706 26 -3 27 -13 23 -12"], [13, "1407 10655 28 -7 27 -13 26 -13 26 -14 9 19 -7 29 -13 20 -16 -8"], [13, "1468 10541 12 24 -2 30 -3 29 -4 29 -4 33"], [13, "1430 10597 7 25 -2 30 0 30 11 26 26 14 29 5 30 -4 23 -15 2 -30 1 -15"], [13, "1638 10558 10 26 -1 30 -1 30 -2 29 -3 30 -2 38"], [13, "1649 10563 28 0 29 -4 30 -4 29 -3 19 8 -1 30 0 30 0 30 2 30 1 29 -3 28 2 15"], [13, "1693 10572 -4 26 -19 23 -13 11"], [13, "1700 10603 29 -7 2 17 -17 24 -22 19 -36 13"], [13, "1686 10615 23 16 25 16 29 8 10 -1"], [13, "1703 10656 18 14"], [13, "1701 10683 26 26"], [13, "1647 10733 18 -5 30 -3 29 -2 30 -2 18 4"], [13, "1973 10603 28 -1 29 -8 25 -3"], [13, "1970 10546 8 20 -6 30 -5 29 -5 30 21 -2 28 -8 30 -5 29 0 4 23 -6 29 -8 29 -15 24 -29 -18"], [13, "1907 10699 29 0 29 -7 29 -6 29 -4 18 5"], [13, "2215 10607 29 -2 29 -6 29 -8 16 18 -13 30"], [13, "2183 10662 30 -1 28 -7 30 -5 29 -4 30 -3 28 4 -2 29 -8 28 -18 13 -19 -9"], [13, "2251 10541 13 0 1 29 2 30 1 30 1 29 2 30 1 30 2 29 0 14"], [13, "2324 10553 26 23"], [13, "2488 10552 1 26 -16 25 -12 11"], [13, "2503 10577 29 -5 13 0"], [13, "2504 10595 16 14"], [13, "2562 10546 3 25 -21 31"], [13, "2577 10579 29 -6 21 -3"], [13, "2570 10595 25 18"], [13, "2532 10606 -2 25 -20 22 -22 20 -24 17 -23 10"], [13, "2549 10625 19 14 24 17 26 15 29 4 13 0"], [13, "2511 10675 29 -1 37 -6"], [13, "2489 10706 24 24"], [13, "2530 10694 16 20"], [13, "2574 10683 1 24 -22 31"], [13, "2477 10753 29 1 29 -4 30 -3 29 -2 31 5"], [6, "2893 10511 25 -1 26 -1 25 -1 25 -1 26 0 25 0 25 3 24 8 20 14 16 20 11 23 3 26 0 26 0 25 0 26 0 25 0 25 -2 25 -8 23 -14 20 -19 15 -22 10 -23 3 -24 1 -24 0 -24 1 -25 1 -24 1 -24 1 -25 -2 -23 -8 -20 -14 -16 -19 -10 -23 -4 -25 -1 -26 0 -26 -1 -26 -1 -26 0 -26 3 -26 9 -24 16 -20 20 -15 23 -9 25 -3 25 -1 25 -1 25 -2 18 0"], [7, "2913 10551 23 16"], [7, "2894 10592 25 -3 26 -6 19 -3"], [7, "2898 10605 12 15"], [7, "2944 10593 -3 23 -7 10"], [7, "2864 10639 25 -1 25 -7 26 -7 20 -2"], [7, "2880 10669 25 -4 26 -7 31 -5"], [7, "2919 10639 8 19 0 27 -1 26 -23 -6"], [7, "2891 10681 -9 32"], [7, "2933 10674 19 11"], [7, "3014 10564 -7 18 -23 14"], [7, "2968 10591 9 22 -1 26 -3 26 -8 26 -15 26"], [7, "2988 10631 21 -7 26 -7 21 0"], [7, "3013 10630 11 13 0 26 0 26 0 27 0 23"], [8, "3178 10504 21 -21 21 -21 8 -8"], [8, "3198 10574 28 -9 32 -11"], [5, "861 10902 10 16 0 24 -4 25"], [5, "875 10940 23 -7 19 0"], [5, "827 10973 10 19 5 29"], [5, "840 10970 23 0 23 -5 22 4 -11 26"], [5, "851 11012 20 -5 24 -4 20 3"], [5, "816 11030 -9 22 -10 18"], [5, "845 11033 12 25"], [5, "879 11028 14 28"], [5, "916 11028 18 16 16 25"], [5, "1034 10926 1 21 -11 22 -12 21 27 -2"], [5, "1054 10959 -4 20 -14 20 -11 20 21 -4 11 -5"], [5, "1009 11057 22 -5 21 -13 11 -7"], [5, "1098 10922 23 15"], [5, "1076 10953 -5 31"], [5, "1085 10957 21 -2 23 -5 23 1 -11 21"], [5, "1086 10979 -3 21 -18 24"], [5, "1081 11016 4 24 0 24 0 24"], [5, "1102 10992 23 -2 30 -6"], [5, "1127 11001 -14 18"], [5, "1102 11017 6 22 -1 24 2 11"], [5, "1107 11021 23 -4 21 1 2 24 0 25 -2 16"], [5, "1112 11046 29 -6"], [5, "1112 11074 23 -7 11 0"], [5, "1274 10920 21 12 9 10"], [5, "1238 10977 23 0 24 -5 24 -3 9 2"], [5, "1282 11006 22 6 -3 21 -8 23 -14 18 -22 -14"], [5, "1276 10979 -1 19 -13 21 -15 19 -18 16 -8 6"], [5, "1341 10917 6 20 -7 23 -12 21 -10 11"], [5, "1332 10979 24 -3 23 -6 16 0"], [5, "1355 10986 8 19 -5 24 -12 21 -19 14 -18 6"], [5, "1321 11008 18 16 14 20 16 18 20 13 29 7"], [5, "1470 10931 8 21 -1 24 -3 24 -6 24 -9 22 -13 20"], [5, "1486 10937 23 -7 4 22 -1 24 0 24 0 24 -1 24 -13 13 -15 -6"], [5, "1482 10975 17 -3"], [5, "1481 11010 21 -4"], [5, "1557 10912 23 18"], [5, "1534 10955 24 0 23 -5 24 -4 10 2"], [5, "1559 10979 -15 17 -18 18"], [5, "1586 10968 22 11 8 10"], [5, "1580 10993 5 20 -9 22 -19 16 -28 9"], [5, "1541 11007 17 15 15 19 18 16 21 10 23 2"], [5, "1729 10923 24 -1 23 -6 18 -1"], [5, "1722 10942 13 21"], [5, "1731 10945 22 -7 24 -5 19 5 -9 7"], [5, "1740 10959 23 -6 24 -3 13 -2"], [5, "1750 10905 10 19 1 24 -2 14"], [5, "1698 10969 -4 29"], [5, "1707 10976 21 -1 23 -5 24 -4 24 -4 24 -4 11 13 -13 13"], [5, "1718 10986 12 22"], [5, "1733 10987 22 -7 -3 13"], [5, "1733 11002 25 -3"], [5, "1769 10974 10 21"], [5, "1775 10983 23 -7 -2 12"], [5, "1779 10998 27 -3"], [5, "1723 11020 24 1 24 -5 24 -4 9 0"], [5, "1731 11031 23 -1 24 -4 24 -3"], [5, "1746 11008 9 21 0 15"], [5, "1773 11001 6 22 -3 16"], [5, "1712 11052 24 -1 24 -4 24 -4 24 -2 16 3"], [5, "1755 11055 -18 14 -20 14 -24 10"], [5, "1751 11062 0 24 18 -2 13 -10"], [5, "1812 11052 -10 12"], [5, "1775 11048 19 15 20 14 22 9 29 2"], [5, "1915 10977 24 1 23 -4 24 -3 24 -2 24 -2 24 -2 18 5"], [5, "1980 10920 9 20 -6 24 -10 22 -11 21 -14 20 -17 17 -19 16 -17 9"], [5, "1964 11022 4 24 3 24 2 13"], [5, "1966 11023 23 -5 24 -6 20 7 -5 23 -9 12"], [5, "1976 11071 22 -6 24 -3 17 2"], [5, "2160 10921 4 20 -11 22 -12 21 -14 20 -17 19"], [5, "2146 10978 5 23 -1 24 -1 24 -3 25 1 10"], [5, "2177 10950 7 22 0 24 -2 24 -1 18"], [5, "2187 10952 23 -4 15 10 -2 24 0 24 -2 31"], [5, "2193 10972 10 18 -2 24 -4 24 -12 21 -25 14"], [5, "2210 11049 19 21"], [5, "2244 10968 5 21 0 31"], [5, "2270 10923 12 17 -2 24 0 24 0 24 1 24 0 24 -8 17 -20 -10"], [5, "2355 10996 23 -3 23 -7 10 -1"], [5, "2379 10932 11 12 -2 24 -1 24 -1 24 -6 25"], [5, "2342 11054 22 -1 22 -11 22 -12"], [5, "2399 11013 23 -5 22 -10 22 -10 21 -12 14 8 -5 23 -6 24 -21 -6"], [5, "2454 10915 10 19 -2 24 -2 24 -3 24 -4 24 -1 9"], [5, "2423 10963 5 20 -2 24 -1 24 7 24 19 14 23 6 24 0 23 -7 9 -20 2 -27"], [5, "2608 10935 8 22 -1 24 -1 24 -2 25 -3 24 -1 31"], [5, "2619 10940 22 1 24 -2 24 -2 24 -1 15 8 -1 24 0 24 0 24 1 24 1 24 -3 22 1 12"], [5, "2656 10952 -4 21 -16 18 -10 8"], [5, "2658 10972 23 -5 1 14 -14 20 -19 14 -28 9"], [5, "2650 10980 18 14 20 14 22 8 10 0"], [5, "2662 11016 14 13"], [5, "2657 11038 21 22"], [5, "2612 11077 16 -4 24 0 24 -1 24 0 14 4"], [5, "2829 10932 7 22 -1 24 -1 24 -3 24 -4 24 -2 31"], [5, "2840 10938 22 1 24 -2 24 -2 24 -1 15 8 -2 24 -1 24 0 24 0 24 0 24 -4 22 1 12"], [5, "2880 10947 -4 21 -17 17 -10 9"], [5, "2875 10969 24 -5 1 14 -15 20 -19 14 -29 10"], [5, "2869 10978 18 15 19 14 23 7 9 0"], [5, "2882 11015 14 13"], [5, "2876 11036 20 22"], [5, "2833 11073 15 -4 24 0 25 -1 24 0 14 4"], [5, "3021 10991 23 -4 23 -8 20 -5"], [5, "3055 10926 12 14 2 24 0 24 1 25 0 24 0 24 -1 24 1 15"], [5, "3061 10987 -4 22 -12 21 -13 21 -14 17"], [5, "3075 10995 11 13"], [5, "3108 10969 24 -3 23 -7 12 -1"], [5, "3099 11012 24 -3 23 -6 24 -5 28 0"], [5, "3134 11012 8 16 3 24 1 24 -18 4 -14 -4"], [5, "3105 11041 -8 22 -4 9"], [5, "3163 11031 19 15 11 17"], [5, "3286 11066 11 17 -8 18 -5 7"], [5, "3383 10947 23 4 24 -4 24 -3 24 -2 24 -2 24 -1 21 7"], [5, "3412 10980 10 20 4 25"], [5, "3421 10979 23 -2 18 7 -11 20"], [5, "3428 11014 22 -5 14 1"], [5, "3486 10946 9 14 1 24 0 24 0 25 0 24 -4 20 -26 -11"], [5, "3642 10925 4 21 -13 20 -13 20 -16 18 -10 9"], [5, "3634 10975 3 23 0 24 -2 24 -3 24 2 11"], [5, "3667 10935 10 20 6 25"], [5, "3679 10932 21 -1 24 -5 14 12 -13 20"], [5, "3686 10965 23 -1 26 -1"], [5, "3655 11004 24 -2 24 -5 23 -4 24 -3 24 2"], [5, "3700 10971 7 13 0 24 1 24 0 25 0 24 0 15"], [5, "3700 11003 -13 21 -16 18 -25 16"], [5, "3714 11003 14 19 16 18 21 10 20 3"], [5, "3854 10950 24 0 23 -5 24 -6 23 -7 10 0"], [5, "3894 10908 7 19 -7 23 -10 22 -11 21 -14 20 -15 19 -17 17 -7 7"], [5, "3856 10997 10 21 0 24 -2 24 2 24"], [5, "3896 10981 23 -2 22 -9 10 11 -16 19"], [5, "3926 11001 15 16 5 24 1 24 -7 23 -24 -9"], [5, "3883 11036 24 -2 23 -6 24 -5 24 -5 16 3"], [5, "4082 10939 23 1 24 -5 24 -4 19 -2"], [5, "4156 10957 0 21 -10 22 -14 20 -18 16 -19 12"], [5, "4105 10980 19 15 19 15 18 15 13 19"], [5, "4064 10934 9 13 1 24 0 25 -1 24 0 24 -3 24 12 10 24 -3 24 -2 24 -2 24 -1 19 5"], [5, "4275 10996 24 -4 30 -7"], [5, "4298 10933 10 15 -1 25 -1 24 -1 24 -4 12"], [5, "4265 11050 22 -2 21 -11 19 -10"], [5, "4341 10979 24 -2 23 -6 24 -6"], [5, "4329 11004 10 21 2 14"], [5, "4338 11009 22 -7 -1 21"], [5, "4343 11030 26 -6"], [5, "4316 11062 22 -1 22 -10 15 -8"], [5, "4365 10923 13 17 2 24 4 23 6 24 8 23 11 21 15 19 19 3 4 -23 1 -10"], [5, "4415 10986 2 21 -12 21 -14 19 -17 18 -7 6"], [5, "4398 10928 22 15"], [5, "4532 10960 23 0 24 -4 24 -5 14 13 -13 27"], [5, "4503 11007 24 1 23 -5 24 -3 24 -1 24 -1 23 3 1 21 -8 23 -13 15 -19 -11"], [5, "4563 10909 11 0 -1 25 0 24 -1 24 0 24 0 24 -1 24 0 25 0 15"], [5, "4621 10927 21 20"], [5, "4757 10920 1 21 -13 21 -10 10"], [5, "4768 10939 24 -6 10 0"], [5, "4771 10952 13 11"], [5, "4822 10908 2 21 -17 26"], [5, "4829 10933 23 -6 18 -3"], [5, "4826 10947 21 14"], [5, "4797 10960 -1 20 -15 19 -17 18 -20 14 -20 10"], [5, "4809 10976 16 10 20 14 22 11 24 2 11 0"], [5, "4777 11012 24 -1 30 -6"], [5, "4761 11041 20 20"], [5, "4790 11030 13 16"], [5, "4832 11023 1 20 -17 26"], [5, "4752 11078 24 -1 24 -4 24 -3 24 -3 27 3"], [5, "4945 11004 23 3 24 -3 24 -3 24 -3 24 -2 24 -2 31 7"], [5, "5205 10918 6 20 -9 22 -12 21 -13 21 -14 18"], [5, "5204 10963 22 -9 10 0"], [5, "5191 10990 23 -6 16 -3"], [5, "5184 11028 23 -6 24 -7"], [5, "5199 10995 9 20 1 24 4 18 19 -17"], [5, "5273 10952 23 -5 23 -8 9 17 -9 23"], [5, "5271 10978 24 -5 23 -7 23 -6 18 0"], [5, "5276 10997 23 -5 29 -5"], [5, "5277 11014 23 -6 28 -4"], [5, "5272 11038 22 -4 23 -7 25 -1"], [5, "5288 10914 12 16 0 24 1 25 1 24 2 24 1 24 1 14"], [5, "5233 10976 22 -8 -2 23 3 17 4 20 -8 23 -12 20 -6 7"], [5, "5238 11045 23 6 22 11 21 11 23 6 24 -3 15 -3"], [5, "5409 10933 11 20 5 20"], [5, "5420 10938 22 -8 11 13 -10 17"], [5, "5428 10974 29 -6"], [5, "5428 10973 7 19 -1 25 -4 17"], [5, "5444 10997 18 -4"], [5, "5397 10999 11 19 -1 26"], [5, "5388 11051 22 0 22 -10 24 -11"], [5, "5486 10928 9 15 -1 25 -1 24 -3 24 -8 23 -17 17 -21 11"], [5, "5462 10964 15 17"], [5, "5454 11013 21 -8 10 -9"], [5, "5514 10908 10 18 -4 24 -2 24 -1 25 -1 24 2 24 17 15 24 0 13 -17 0 -17"], [5, "5548 10949 -3 18 -13 12"], [5, "5533 10994 20 12 6 10"], [5, "5626 10955 24 -1 23 -7 14 -1"], [5, "5654 10913 4 20 -7 23 -9 23 -6 22 24 -4 25 -4"], [5, "5662 10970 6 21 0 24 -1 25 0 24 2 19"], [5, "5615 11038 21 -1 22 -10 27 -13"], [5, "5698 10966 23 -2 23 -6 16 -2"], [5, "5689 10997 24 -2 23 -5 24 -5 29 2"], [5, "5717 10912 9 19 -3 23 -3 24 -5 24 1 20 23 -6 22 1 -13 21 -11 20"], [5, "5715 11047 18 16 17 24"], [5, "5895 11074 -10 17 -19 0 -10 -15 7 -18 19 -2 13 20"], [12, "388 11422 -27 1 -27 2 -21 7 1 27 1 27 1 16"], [12, "466 11419 26 -1 27 -1 21 5 0 27 0 27 1 16"], [12, "318 11576 0 27 1 28 6 21 27 -1 27 -1 15 -1"], [12, "547 11564 1 27 1 28 -4 22 -28 2 -27 1 -15 1"], [13, "966 11403 -27 2 -28 10 -22 7"], [13, "862 11456 29 0 29 -4 30 -3 30 -1 12 4"], [13, "916 11418 10 21 -4 29 -6 16"], [13, "884 11491 11 27 4 26"], [13, "886 11485 28 2 29 -4 9 20 -11 14"], [13, "903 11526 27 1 29 2"], [13, "830 11390 28 26"], [13, "795 11464 28 -6 18 11 -9 27 8 36"], [13, "794 11541 28 -3 29 -1 27 12 27 13 28 10 29 6 31 -6"], [13, "1158 11399 4 24 -16 26 -18 23 -21 21 -24 18 -23 14"], [13, "1175 11428 14 20 21 21 22 20 26 13 39 5"], [13, "1130 11500 30 1 29 -6 16 0"], [13, "1110 11534 13 23 7 29 4 19"], [13, "1130 11534 28 1 29 -5 27 3 -2 28 -11 12"], [13, "1137 11587 24 1 30 -3 24 2"], [13, "1383 11451 11 27 0 29 -2 30 -4 29 -3 28"], [13, "1398 11457 20 2 30 -5 29 -5 29 -5 16 6 3 30 1 29 1 30 1 30 -3 29 -26 -4 -10 -5"], [13, "1441 11390 15 21 -1 30 -4 29 -8 29 -15 25 -24 17"], [13, "1455 11490 19 17 23 28"], [13, "1706 11385 27 20"], [13, "1653 11429 -6 26 -4 21"], [13, "1667 11438 28 -1 29 -5 30 -3 29 0 -10 28"], [13, "1690 11457 -7 23 -23 17"], [13, "1735 11459 27 13 11 14"], [13, "1714 11479 -2 24 -19 23 -23 19 -25 16 -20 9"], [13, "1725 11494 19 18 25 17 25 15 30 3 14 1"], [13, "1671 11549 13 24 7 32"], [13, "1690 11548 26 0 30 -4 15 16 -12 19"], [13, "1696 11584 28 1 29 -2 11 3"], [5, "782 11843 24 3 23 -5 24 -3 24 -3 24 -3 24 -3 21 6"], [5, "1043 11765 5 19 -10 23 -12 21 -13 20 -9 10"], [5, "1046 11806 30 -8"], [5, "1027 11834 23 -6 14 -2"], [5, "1024 11865 23 -6 20 -6"], [5, "1039 11838 9 19 0 24 9 11 13 -12"], [5, "1106 11799 24 -5 22 -6 4 20 -7 16"], [5, "1104 11818 24 -5 23 -6 24 -5 10 2"], [5, "1107 11838 24 -4 25 -4"], [5, "1110 11856 23 -6 24 -3"], [5, "1107 11875 21 -4 24 -6 20 -1"], [5, "1119 11763 12 16 0 24 1 25 1 24 2 24 1 25"], [5, "1068 11818 21 -6 -4 24 10 14 -5 24 -9 22 -12 16"], [5, "1075 11880 23 6 21 12 21 11 24 4 28 -4"], [5, "1243 11819 24 -1 23 -7 17 -1"], [5, "1274 11757 10 15 0 25 -1 24 -1 24 1 24 1 24 -3 22 -26 -11"], [5, "1225 11884 21 -3 20 -14 20 -13 15 -10"], [5, "1342 11770 21 13 6 8"], [5, "1321 11818 24 0 23 -4 25 -2"], [5, "1327 11846 12 23"], [5, "1374 11833 5 19 -8 23 -9 16"], [5, "1305 11902 23 1 24 -3 24 -2 24 -2 22 5"], [5, "1539 11775 23 -3 23 -7 10 -1"], [5, "1522 11817 24 -1 24 -6 23 -7 24 -2"], [5, "1543 11829 -1 21 -14 19 -11 8"], [5, "1568 11817 6 20 0 24 14 18 24 0 13 -15 0 -22"], [5, "1485 11751 25 19"], [5, "1456 11818 23 -4 21 0 -7 23 7 22 1 19"], [5, "1455 11884 23 -1 24 -3 23 8 22 9 23 8 24 5 24 -2 19 -4"], [5, "1715 11898 11 16 -8 18 -5 8"], [5, "1929 11755 -23 -2 -23 9 -23 5 -11 1"], [5, "1851 11788 23 0 24 -4 24 -5 9 0"], [5, "1808 11825 23 0 24 -4 24 -4 24 -4 24 -2 24 -2 20 4"], [5, "1877 11764 3 17 -8 22 -9 23 -11 21 -14 20 -17 17 -23 19"], [5, "1866 11839 2 24 -1 24 -2 31"], [5, "1873 11843 22 -2 24 -4 6 17 1 24 1 24 -16 9"], [5, "1874 11865 22 -6 10 1"], [5, "1876 11892 23 -6 11 1"], [5, "1871 11910 23 -6 20 0"], [5, "2054 11772 24 1 24 -4 17 -1"], [5, "2077 11780 -1 19 -14 19 19 1 28 -6"], [5, "2104 11796 16 24"], [5, "2053 11850 24 -1 23 -5 11 0"], [5, "2076 11821 7 20 0 24 -3 10"], [5, "2042 11888 22 2 23 -7 23 -8 12 -4"], [5, "2136 11794 6 19 1 24 0 24"], [5, "2166 11761 12 16 0 24 0 24 0 24 1 24 1 25 -13 8 -18 -10"], [5, "2275 11780 24 -2 28 -5"], [5, "2270 11800 11 21 2 9"], [5, "2279 11800 22 0 24 -6 2 19"], [5, "2286 11829 22 -6 28 -2"], [5, "2296 11750 10 15 0 24 0 24 0 25 2 18"], [5, "2298 11825 -14 20 -19 15 -10 4"], [5, "2317 11833 17 13"], [5, "2361 11751 3 20 -10 22 -12 18"], [5, "2366 11788 24 -3 24 -5"], [5, "2381 11795 1 21 -13 20 -27 13"], [5, "2351 11809 19 14 18 16 21 12 30 3"], [5, "2308 11868 24 0 24 -4 21 -2"], [5, "2334 11871 7 19 -3 30"], [5, "2351 11896 23 -6 11 0"], [5, "2295 11888 12 20 5 16"], [5, "2271 11929 24 1 24 -4 24 -2 24 -2 25 -2 28 5"], [5, "2499 11774 24 -4 13 9 -12 20"], [5, "2502 11814 21 -8 9 0"], [5, "2488 11808 5 21 4 17 24 -4 7 17 -4 24 -9 23 -19 -1 -9 -6"], [5, "2603 11770 -4 19 -23 19"], [5, "2545 11833 24 -3 23 -6 24 -4 21 2"], [5, "2557 11761 10 15 1 24 0 24 0 24 -1 24 -2 24 15 -1 15 -14"], [5, "2572 11835 16 17 17 17 20 14 23 3"], [5, "2773 11754 3 19 -14 19 -19 22"], [5, "2716 11815 11 18 3 24 2 24 6 29"], [5, "2723 11816 24 2 24 -3 24 -4 23 -5 22 3 0 23 -4 24 -4 24 -7 23 -3 17"], [5, "2736 11855 20 -1 23 -4 29 0"], [5, "2739 11898 19 1 24 -2 31 -2"], [5, "2920 11821 24 -1 23 -6 26 -3"], [5, "2959 11744 10 14 -1 24 -2 25 -2 24 -1 24 -2 24 -4 24 -1 23"], [5, "2956 11824 -7 21 -12 22 -14 19 -15 16"], [5, "2968 11836 17 15"], [5, "3073 11770 -22 4 -21 12 -8 6"], [5, "3004 11785 8 21 -3 24 -5 24 -8 23 -12 21 -12 14"], [5, "3017 11834 23 -5 24 -2 -5 23 -9 22 -14 20 -20 13 -19 5"], [5, "3013 11845 15 18 14 20 17 17 21 10 18 3"], [5, "3202 11912 -10 17 -19 0 -11 -16 8 -17 19 -3 12 21"], [12, "395 12279 -19 19 -19 20 -19 19 -15 21 21 18 21 18 21 19 9 8"], [12, "316 12354 28 1 27 0 28 1 27 0 27 0 27 4 23 14 16 21 4 27 -10 24 -22 16 -24 6"], [13, "792 12284 29 -3 37 -9"], [13, "823 12218 11 24 -1 29 0 30 0 30 0 29 0 30 -9 20 -24 -13"], [13, "783 12365 25 -12 22 -19 27 -22"], [13, "889 12213 24 20"], [13, "865 12265 29 -2 36 -7"], [13, "900 12274 -19 20 13 8 21 -4"], [13, "911 12275 14 20"], [13, "865 12322 7 27 -3 29 -5 35"], [13, "878 12321 27 -5 7 24 2 30 0 30 -22 8"], [13, "879 12348 22 -4"], [13, "876 12378 23 -3"], [13, "955 12225 7 24 -11 28 -14 26 -7 11"], [13, "947 12298 29 -8 26 -5"], [13, "957 12309 8 24 -6 29 -14 26 -24 18"], [13, "929 12333 20 22 16 25 20 22 26 11 15 4"], [13, "1121 12212 4 23 -14 27 -17 24 -18 24 -27 27"], [13, "1120 12272 28 -8 15 -1"], [13, "1096 12308 29 -4 28 -6"], [13, "1076 12346 30 -3 28 -9 21 -3"], [13, "1109 12309 10 24 -2 30 -3 30 24 -7 18 -13"], [13, "1210 12215 12 23 -1 29 -7 31"], [13, "1172 12259 17 19"], [13, "1259 12232 -3 22 -22 20"], [13, "1175 12294 10 26 -2 30 -3 29 -7 30 -1 13"], [13, "1195 12299 29 -3 27 0 2 28 0 29 1 30 0 29 -22 2 -10 -6"], [13, "1195 12342 29 -6 13 -1"], [13, "1192 12369 28 -3 18 -1"], [13, "1415 12286 28 -1 29 -6 24 -3"], [13, "1406 12227 7 21 -6 30 -5 29 -5 29 21 -2 29 -7 30 -4 29 1 3 25 -7 29 -7 28 -17 22 -27 -18"], [13, "1347 12377 29 0 30 -5 29 -5 29 -3 18 6"], [13, "1756 12229 -27 0 -27 13 -35 9"], [13, "1622 12280 30 0 29 -5 29 -4 30 -3 29 -4 30 -3 16 6"], [13, "1659 12303 13 25 8 37"], [13, "1672 12299 26 2 30 -4 29 -4 17 16 -8 29 -2 19"], [13, "1690 12332 30 -5 19 0"], [13, "1686 12359 23 -5 30 -3 12 -2"], [13, "1706 12245 11 20 1 30 0 30 0 29 1 30 -5 30"], [13, "1680 12384 30 0 29 -4 21 2"], [13, "1636 12418 28 2 30 -3 29 -3 30 -1 30 -1 20 5"], [13, "1932 12225 5 24 -16 25 -17 25 -20 22 -10 9"], [13, "1916 12292 4 29 -1 29 -2 30 -1 37"], [13, "1943 12292 29 -3 36 -7"], [13, "1973 12224 10 15 -4 29 -5 30 -9 33"], [13, "1936 12337 10 26 3 28"], [13, "1950 12338 28 -1 14 15 -10 17"], [13, "1955 12382 28 -6 11 3"], [13, "2033 12226 7 24 -10 28 -13 27 -13 21"], [13, "2025 12296 29 -6 39 -7"], [13, "2049 12299 7 23 -7 29 -13 26 -21 21 -25 13"], [13, "2009 12336 20 20 17 24 18 23 25 17 24 4"], [5, "836 12575 1 21 -13 20 -22 20"], [5, "842 12605 24 -3 23 -6 24 -3"], [5, "826 12631 7 21 -5 24 -7 23 -9 22 24 -1 24 -1 24 -1 24 2 22 7"], [5, "843 12635 21 -2 24 -5 10 15 0 24 -2 25 -2 24 -4 24 -12 18 -22 -11"], [5, "855 12648 12 14"], [5, "773 12681 23 2 23 -4 24 -3 24 -4 24 -2 24 -3 25 -2 18 5"], [5, "850 12691 12 14"], [5, "1022 12613 19 15 5 10"], [5, "1006 12700 14 5 14 -19 19 -26"], [5, "1094 12579 7 19 -7 23 -12 22 -13 15"], [5, "1094 12631 24 -6 23 -6 10 13 -20 21"], [5, "1093 12658 7 21 -6 23 -14 20 -20 13 -19 5"], [5, "1107 12681 12 21 16 18 18 17 23 5 11 2"], [5, "1266 12593 1 20 -13 21 -11 20 26 -2"], [5, "1283 12629 -4 19 -15 19 -13 20 23 -5 11 -4"], [5, "1233 12719 22 -5 19 -10 11 -7"], [5, "1327 12590 21 13 5 7"], [5, "1321 12631 20 -2 23 -4 1 20 -7 7"], [5, "1318 12666 24 -4 31 -1"], [5, "1310 12630 3 21 -6 23 -8 23 -10 22 -15 19 -14 14"], [5, "1309 12693 1 24 -4 24 -1 13"], [5, "1314 12700 20 -8 24 -3 24 -1 5 21 -1 24 -6 21 -15 -5"], [5, "1319 12721 23 -3 31 -2"], [5, "1333 12696 3 23 -1 17"], [5, "1349 12693 6 18 -1 24 -1 17"], [5, "1473 12625 24 -1 24 -6 13 0"], [5, "1502 12588 4 22 -8 22 -9 23 -7 22 24 -4 27 -4"], [5, "1505 12648 5 18 0 25 -1 24 0 24 2 16"], [5, "1460 12707 22 1 22 -9 26 -9"], [5, "1542 12601 11 20 2 11"], [5, "1555 12603 23 -7 14 11 -7 7"], [5, "1560 12625 23 -3 13 1"], [5, "1536 12644 23 0 24 -5 32 -2"], [5, "1545 12648 7 20 0 24 -2 8"], [5, "1586 12645 8 9 0 24 0 24 0 25 0 24 0 19"], [5, "1557 12665 19 -5"], [5, "1554 12684 21 -3"], [5, "1529 12710 24 -1 24 -4 24 -2 24 -2 14 4"], [5, "1708 12630 24 -3 27 -4"], [5, "1728 12596 10 19 0 24 -4 19"], [5, "1684 12669 23 0 24 -7 23 -6 27 -4"], [5, "1785 12616 -17 13 -12 21 -14 20 -15 19 -16 19 -17 17 -13 9"], [5, "1719 12685 7 22 1 24 0 14"], [5, "1729 12688 23 -8 11 14 2 24 1 29"], [5, "1734 12714 20 -4"], [5, "1734 12740 24 -3"], [5, "1803 12630 20 -10 3 17 -11 21 18 17 12 21 -10 14 -18 -8"], [5, "1790 12625 10 12 1 24 2 24 1 24 1 24 1 24 1 16"], [5, "1953 12584 3 18 -14 20 -10 20 23 -8 24 -5"], [5, "1972 12618 15 24"], [5, "1932 12665 7 21 -2 24 -3 24 -3 16"], [5, "1943 12669 22 -4 13 8 0 24 1 25 -1 22 -22 -2"], [5, "1945 12693 21 -4"], [5, "1941 12716 24 -4"], [5, "2048 12591 -7 17 -24 16"], [5, "2007 12583 5 22 -1 24 10 21 24 2 22 -6 -2 -20"], [5, "2054 12674 -8 17 -25 14"], [5, "2008 12671 6 21 -1 24 4 24 22 7 24 -1 19 -9 0 -28"], [5, "2221 12601 22 -3 23 -2 1 22 -5 32"], [5, "2223 12633 27 -6"], [5, "2227 12654 22 -7 9 -3"], [5, "2208 12597 9 21 2 24 1 24 -1 25 3 16 21 -11 8 -4"], [5, "2284 12649 -7 18 -12 11"], [5, "2241 12672 20 14 19 14 16 19"], [5, "2157 12594 19 14 7 10"], [5, "2133 12662 24 -4 22 -1 -8 22 3 23 5 20"], [5, "2139 12732 23 0 23 -3 23 8 23 8 23 7 23 5 24 -1 17 -5"], [5, "2362 12626 12 20 3 24 0 24 1 24 5 24"], [5, "2378 12627 22 4 24 -1 24 -3 24 -3 24 -3 17 7 -2 21 -4 24 -3 24 -5 24 -7 26"], [5, "2411 12664 9 21 3 22"], [5, "2425 12669 23 -6 19 7 -12 19"], [5, "2429 12698 23 -6 15 2"], [5, "2390 12738 14 -4 24 -2 24 -2 31 -2"], [5, "2612 12741 11 16 -8 18 -5 8"], [5, "2702 12696 22 -3 23 -9 22 -9 22 -10 22 -10 18 0 -6 23 -8 23 -24 -2"], [5, "2777 12600 10 20 -2 24 -2 24 -3 24 -4 26"], [5, "2737 12651 10 18 -2 24 0 24 9 21 23 9 23 4 24 1 25 -1 18 -11 0 -24 0 -10"], [5, "2963 12597 4 18 -14 20 -5 19 23 -9 21 -4"], [5, "2985 12626 16 24"], [5, "2946 12675 8 21 0 24 -2 24 -2 15"], [5, "2957 12678 22 -5 13 10 2 24 2 24 0 23 -21 -4"], [5, "2956 12701 21 -4"], [5, "2959 12728 23 -4"], [5, "3051 12601 -7 17 -22 15"], [5, "3011 12594 7 21 0 24 11 20 24 1 21 -7 -2 -19"], [5, "3066 12682 -8 17 -23 14"], [5, "3020 12679 7 20 0 25 6 23 22 7 24 -2 18 -10 -2 -27"], [5, "3160 12670 -3 23 -3 11"], [5, "3190 12655 17 15"], [5, "3176 12607 11 17 0 24 0 24 -1 24 -1 24 -2 24 0 24"], [5, "3213 12652 24 -2 23 -6 23 -6 13 0"], [5, "3241 12603 8 17 -6 23 -7 23 -9 23 -11 21 -15 19 -7 5"], [5, "3236 12696 8 14"], [5, "3286 12683 -6 18 -8 7"], [5, "3255 12674 6 21 -4 24 -10 22 -17 17 -14 7"], [5, "3265 12714 13 20 16 18 22 8 9 1"], [5, "3421 12587 0 21 -15 19 -12 11"], [5, "3426 12612 24 -3 23 -6 25 -3"], [5, "3414 12632 9 20 7 28"], [5, "3421 12635 23 -3 24 -5 17 10 -6 24 -10 6"], [5, "3428 12656 23 -7 11 1"], [5, "3430 12676 22 -5 14 1"], [5, "3424 12681 0 21 -16 18 -18 16 -20 12"], [5, "3435 12703 24 -4 21 2 -8 22 -14 20 -20 14 -22 8 -17 2"], [5, "3429 12711 20 12 18 16 20 14 22 7 25 1 9 0"], [5, "3651 12760 -9 17 -20 0 -10 -16 8 -17 19 -3 12 21"], [12, "345 13096 4 27 5 26 4 27 5 27 4 27 5 27 4 27 7 24 15 -22 15 -22 15 -23 25 -8 27 -4 27 -4 -1 -12 -22 -17 -22 -16 -23 -17 -22 -16 -22 -17 -23 -16 -30 -21"], [12, "433 13232 15 23 15 23 19 31"], [13, "879 13104 1 25 -16 21"], [13, "883 13132 29 -5 28 -9 13 -1"], [13, "905 13071 13 21 0 30 -4 36"], [13, "857 13171 29 -3 29 -6 29 -5 38 0"], [13, "896 13175 2 25 -17 24 -16 14"], [13, "925 13172 7 24 1 30 20 18 30 -1 11 -22 -2 -24"], [13, "815 13081 25 16 5 9"], [13, "785 13167 28 -9 21 6 -10 28 12 27 -2 16"], [13, "794 13250 28 -3 28 -2 28 9 28 10 29 8 29 5 29 -3 21 -6"], [13, "1067 13145 29 -5 29 -9 14 -2"], [13, "1101 13080 13 21 0 30 0 29 2 30 1 30 2 29 -11 17 -29 -11"], [13, "1056 13221 25 -11 22 -20 32 -26"], [13, "1150 13098 29 -2 29 -7 4 19 -14 27 -19 23 -23 18 -24 9"], [13, "1151 13117 25 13 24 18 25 15 28 6 31 -1"], [13, "1158 13202 29 -2 28 -8 12 -1"], [13, "1144 13235 28 -1 29 -6 30 -7 32 2"], [13, "1187 13170 11 17 2 29 1 30 2 30 0 14"], [13, "1412 13125 28 -1 29 -5 20 -2"], [13, "1406 13070 6 21 -6 29 -7 29 -3 30 27 -9 29 -6 29 -3 22 11 -6 29 -8 29 -12 27 -23 -5 -10 -7"], [13, "1347 13211 29 1 29 -5 29 -4 30 -2 10 5"], [13, "1604 13152 29 -5 28 -11 14 -1"], [13, "1640 13068 13 22 -1 30 1 30 2 30 1 29 2 30 -1 29 -35 -14"], [13, "1596 13224 25 -7 23 -18 32 -25"], [13, "1709 13169 29 -9"], [13, "1687 13121 12 25 2 30 -1 29 4 27 24 -18 13 -11"], [13, "1795 13126 -6 21 -27 18"], [13, "1739 13081 14 21 -1 30 0 30 2 29 3 30 16 24 29 5 25 -9 1 -36"], [13, "1950 13086 11 26 4 27"], [13, "1961 13086 29 0 30 -3 18 15 -10 28 -1 10"], [13, "1969 13115 28 -7 15 1"], [13, "1973 13136 26 -5 20 -2"], [13, "1897 13159 28 1 30 -4 30 -3 29 -2 30 -2 30 -2 29 6"], [13, "1939 13177 12 25 6 28"], [13, "1951 13178 26 -1 28 -2 30 0 2 24 -11 25"], [13, "1969 13200 30 -4 17 1"], [13, "1959 13227 26 -4 36 0"], [13, "1982 13183 7 21 -1 30 -2 30 -5 12"], [13, "1949 13251 29 1 30 -4 13 1"], [13, "1915 13283 29 2 30 -2 30 -1 30 -1 28 1 10 4"], [13, "2177 13115 28 -6 27 -4 -1 28 -10 15"], [13, "2194 13157 27 -6 17 -1"], [13, "2170 13155 14 24 0 29 15 10 31 -23"], [13, "2277 13062 7 24 -11 27 -15 26 -7 9"], [13, "2269 13141 29 -7 28 -8 24 -5"], [13, "2299 13139 11 23 -8 28 -16 25 -24 17 -31 11"], [13, "2250 13167 22 15 20 22 20 21 24 19 29 6 20 1"], [13, "2434 13136 30 -3 28 -8 20 -2"], [13, "2479 13058 13 16 -1 29 -1 30 -1 30 -2 29 -2 30 -3 29 0 14"], [13, "2486 13134 -8 28 -16 26 -18 24 -15 16"], [13, "2498 13154 21 26"], [13, "2537 13080 21 21"], [13, "2600 13062 -5 22 -16 17"], [13, "2534 13124 29 -1 30 -7 19 -2"], [13, "2531 13167 29 -1 30 -5 15 1"], [13, "2512 13207 29 -1 30 -4 29 -4 30 -2 15 4"], [13, "2560 13133 11 13 -1 30 0 29 -1 30 -1 29 -1 20"], [13, "2759 13147 28 -1 29 -7 28 -8 28 -5"], [13, "2763 13193 29 -3 33 -7"], [13, "2781 13196 2 29"], [13, "2740 13239 27 1 27 -11 27 -12 17 -7"], [13, "2808 13072 16 22 7 29 10 28 11 28 13 27 15 25 20 22 23 6 6 -29 2 -12"], [13, "2859 13085 35 18"], [6, "3171 13024 24 0 24 0 25 0 24 -1 24 1 25 0 24 3 24 8 21 15 16 20 12 24 4 26 1 26 1 26 1 26 1 25 1 25 -2 25 -8 23 -14 19 -19 15 -22 9 -25 2 -25 0 -25 -1 -25 0 -25 0 -25 0 -25 0 -25 -3 -24 -8 -20 -15 -15 -19 -9 -23 -3 -25 0 -26 0 -26 1 -26 0 -26 0 -26 4 -26 10 -23 15 -21 19 -14 23 -9 24 -3 24 -1 24 -1 24 0 17 -1"], [7, "3207 13060 24 18"], [7, "3181 13101 25 -1 26 -5 19 -2"], [7, "3190 13117 12 15"], [7, "3235 13109 -4 23 -7 9"], [7, "3151 13154 25 0 26 -6 26 -5 21 -1"], [7, "3165 13182 25 -2 26 -6 32 -3"], [7, "3208 13153 8 20 0 26 -1 26 -24 -7"], [7, "3182 13191 -9 32"], [7, "3223 13190 19 12"], [7, "3309 13081 -8 18 -23 12"], [7, "3262 13107 9 22 -1 27 -4 26 -8 25 -16 26"], [7, "3280 13148 22 -6 26 -5 21 1"], [7, "3301 13148 10 13 0 26 0 27 -1 26 0 25"], [8, "3453 13018 21 -21 22 -21 7 -8"], [8, "3473 13088 29 -9 31 -11"], [5, "853 13460 0 21 -12 14"], [5, "860 13480 23 -5 30 -7"], [5, "877 13434 9 18 0 24 -3 24"], [5, "842 13509 24 -2 23 -5 24 -5 24 1"], [5, "869 13512 0 20 -14 19 -10 9"], [5, "885 13506 5 20 1 24 20 11 23 -5 2 -21 -1 -11"], [5, "801 13440 23 19"], [5, "786 13509 23 -7 13 8 -6 23 7 28"], [5, "787 13569 22 -3 24 0 23 8 23 7 23 6 24 2 28 -7"], [5, "1023 13471 11 18 6 24 4 17"], [5, "1037 13473 22 -1 24 -4 24 -3 24 -2 16 9 -7 23 -9 9"], [5, "1048 13526 16 -5 24 -3 23 -2 32 1"], [5, "1076 13425 13 15 -1 25 0 24 -1 24 0 24 0 24 -1 25 0 16"], [5, "1275 13443 0 21 -13 20 -11 10"], [5, "1285 13462 23 -4 14 -2"], [5, "1288 13474 13 13"], [5, "1340 13435 1 21 -20 24"], [5, "1346 13457 24 -3 21 -5"], [5, "1351 13469 19 16"], [5, "1350 13495 -23 1 -22 10 -24 7"], [5, "1274 13531 24 0 24 -4 23 -6 10 0"], [5, "1249 13568 24 -1 23 -5 24 -4 24 -4 24 -3 15 3"], [5, "1302 13512 8 19 -2 24 2 25 14 17 24 4 25 -1 23 -5 6 -20 1 -15"], [5, "1548 13431 24 18"], [5, "1512 13482 24 -2 23 -6 24 -5 24 -3 11 2"], [5, "1540 13482 9 20 -3 24 -9 22 -14 12"], [5, "1567 13475 9 14 0 24 1 24 0 23 -23 -4"], [5, "1531 13509 -12 28"], [5, "1583 13506 21 12 12 14"], [5, "1480 13440 25 20"], [5, "1455 13503 23 -7 15 8 -8 22 10 22 -1 12"], [5, "1455 13575 22 -4 24 -3 23 7 22 9 23 7 24 5 24 -2 15 -5"], [5, "1812 13450 -23 0 -21 14 -22 9 -8 5"], [5, "1717 13470 9 18 -1 24 -4 24 -7 23 -12 21 -23 18"], [5, "1732 13513 22 -1 24 -6 24 -5 24 -4 20 2"], [5, "1737 13545 11 19 5 24 4 16"], [5, "1748 13548 22 -1 24 -5 23 -3 6 19 -12 22"], [5, "1757 13596 23 -7 24 -3 22 1"], [5, "1907 13467 23 2 24 -5 23 -4 24 -4 24 -3 24 -3 31 4"], [5, "1930 13496 11 20 6 26"], [5, "1942 13498 23 -3 21 3 -11 25"], [5, "1952 13535 23 -7 16 1"], [5, "2011 13458 10 13 3 24 1 24 2 24 1 24 1 24 -18 2 -15 -8"], [5, "2171 13475 22 0 24 -4 23 -4 24 -5 18 2"], [5, "2213 13432 9 19 -2 24 -5 21"], [5, "2182 13498 10 17 2 24 2 24 6 27"], [5, "2198 13503 24 -1 23 -6 14 11 0 24 1 25 -3 30"], [5, "2203 13527 22 -7 12 -1"], [5, "2206 13553 22 -8 11 0"], [5, "2208 13575 22 -7 13 0"], [5, "2151 13599 23 3 24 -4 24 -3 24 -3 24 -2 24 -3 22 6"], [5, "2356 13495 24 -4 23 -7 12 -1"], [5, "2387 13440 10 16 0 24 -1 24 0 24 1 25 0 24 -5 19 -23 -10"], [5, "2346 13557 20 -8 19 -15 20 -15 9 -6"], [5, "2447 13439 23 17"], [5, "2436 13476 23 -2 24 -7 18 -3"], [5, "2438 13493 10 12"], [5, "2478 13474 3 20 -9 17"], [5, "2423 13520 22 -1 24 -5 24 -5 13 1"], [5, "2452 13522 1 18 -8 23 12 12 22 8 22 11 13 12"], [5, "2479 13535 2 21 -12 21 -18 16 -31 8"], [5, "2406 13552 23 -1 24 -4 24 -4 24 -3 28 2"], [5, "2585 13501 23 -5 23 -9 11 -2"], [5, "2613 13435 10 18 -1 24 0 24 1 24 1 24 1 24 -3 21 -26 -10"], [5, "2577 13560 20 -6 19 -15 18 -15 7 -6"], [5, "2664 13517 24 -8"], [5, "2648 13476 10 20 1 25 -2 24 4 20 19 -14 10 -9"], [5, "2734 13477 -5 17 -22 15"], [5, "2693 13440 12 18 -1 24 0 24 1 24 2 24 13 18 24 2 19 -10 1 -27"], [5, "2846 13430 11 20 5 26"], [5, "2852 13435 23 0 24 -3 20 8 -6 23 -3 15"], [5, "2864 13458 24 -6 14 0"], [5, "2863 13478 21 -5 19 -3"], [5, "2799 13502 23 1 24 -4 24 -3 24 -3 24 -2 24 -2 24 -1 10 5"], [5, "2835 13511 11 19 6 26"], [5, "2850 13513 23 -1 21 -1 24 -2 9 16 -11 28"], [5, "2862 13532 24 -4 16 0"], [5, "2858 13555 21 -4 24 -3 9 3"], [5, "2878 13514 7 16 0 25 0 24 -4 15"], [5, "2849 13577 24 1 24 -4 14 1"], [5, "2820 13601 23 1 24 -2 24 -1 25 -1 24 -1 15 5"], [5, "3042 13479 23 -6 22 -4 1 22 -8 14"], [5, "3060 13518 22 -5 15 -1"], [5, "3041 13515 13 18 1 25 10 11 19 -15 8 -6"], [5, "3126 13435 7 20 -8 23 -11 21 -6 9"], [5, "3119 13501 23 -6 23 -7 21 -4"], [5, "3141 13502 10 18 -5 23 -11 21 -19 15 -28 10"], [5, "3106 13524 18 12 17 18 17 17 19 16 23 7 22 1"], [5, "3303 13416 21 16"], [5, "3267 13455 23 -1 24 -4 15 1"], [5, "3281 13471 8 14"], [5, "3310 13463 -10 25"], [5, "3277 13498 23 -2 30 -5"], [5, "3262 13494 4 22 -6 23 -9 23 -17 20"], [5, "3310 13509 -17 16 -15 12"], [5, "3318 13527 -17 16 -24 16"], [5, "3322 13555 -17 15 -18 17 -21 13"], [5, "3344 13449 24 -1 24 -3 28 2"], [5, "3372 13452 -17 24"], [5, "3343 13473 5 22 -2 24 -2 32"], [5, "3351 13479 23 -2 23 1 1 24 -1 24 -2 31"], [5, "3359 13498 9 18 -3 24 -6 23 -14 20 -26 14"], [5, "3374 13567 19 16 11 20"], [5, "3551 13411 -1 20 -16 18 -18 16 -9 5"], [5, "3543 13447 23 -3 13 9 -15 19 -8 9"], [5, "3518 13491 22 -1 24 -5 23 -6 16 11 -13 25"], [5, "3552 13492 5 22 -6 9"], [5, "3517 13532 17 -4 24 -4 24 -4 22 0"], [5, "3504 13484 9 20 -2 24 1 24 9 22 22 11 24 3 24 0 24 -2 24 -5 3 -24 -1 -20"], [5, "3786 13444 -22 4 -21 11 -26 11"], [5, "3699 13505 23 -1 23 -6 24 -6 20 -2"], [5, "3748 13462 10 4 -1 25 0 24 -1 24 0 24 -1 24 -1 19"], [5, "3747 13501 -8 22 -14 20 -16 18 -14 12"], [5, "3758 13521 22 15"], [5, "3787 13494 9 16 4 24 4 23"], [5, "3802 13506 20 -7 23 -5 5 19 -9 20"], [5, "3810 13547 22 -8 26 -1"], [5, "3947 13464 11 23"], [5, "4005 13459 -13 23"], [5, "3924 13509 23 0 24 -5 24 -5 18 0"], [5, "3975 13422 9 15 -2 24 -2 24 -3 24 -2 24 -4 24 -4 24 -1 20"], [5, "3973 13508 -13 20 -17 18 -18 17 -7 4"], [5, "3984 13525 17 18"], [5, "4027 13462 7 20 -2 24 -1 24 -2 24 -5 16"], [5, "4040 13462 22 -3 19 6 -4 23 -2 25 -3 24 -8 26"], [5, "4038 13500 23 -5"], [5, "4037 13537 23 -4"], [5, "3988 13576 24 1 24 -2 24 -1 24 -1 17 5"], [5, "4193 13426 0 20 -11 22 -12 20 30 -3"], [5, "4215 13460 -4 20 -14 20 -14 19 16 2 21 -7"], [5, "4166 13564 22 -3 21 -12 20 -12"], [5, "4228 13475 11 20 3 24 3 24 3 11"], [5, "4239 13476 20 0 23 -5 24 -5 12 8 -2 25 -2 24 -5 23 -1 13"], [5, "4251 13517 24 -5 18 -2"], [5, "4268 13479 6 19 0 24 -3 17"], [5, "4250 13552 21 -6 30 -5"], [5, "4427 13588 -9 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "334 13945 27 1 27 0 21 8 -1 27 -1 27 -15 13 -27 0 -27 -1 -5 -23 1 -27 1 -25"], [12, "455 13950 27 0 28 1 21 7 0 27 0 27 -16 12 -27 -1 -27 0 -4 -24 1 -27 0 -24"], [12, "328 14071 27 0 27 1 21 7 -1 27 -1 27 -16 13 -27 -1 -26 -1 -4 -24 1 -26 1 -25"], [12, "452 14068 27 1 26 1 21 8 -1 28 0 27 -16 13 -27 0 -27 0 -4 -23 1 -27 1 -24"], [13, "807 13913 11 27 1 30 0 29 0 30 -2 30 -2 29 2 13"], [13, "821 13914 28 -1 29 -4 30 -4 29 -3 21 6 1 29 1 30 2 30 3 29 2 30 0 28 1 22"], [13, "869 13928 -3 26 -18 23 -14 12"], [13, "870 13952 28 -7 4 16 -16 26 -22 19 -27 13 -11 2"], [13, "864 13968 23 16 25 16 28 8 14 0"], [13, "884 14011 20 14"], [13, "875 14041 27 26"], [13, "824 14094 18 -5 30 -3 29 -2 30 -2 21 3"], [13, "1119 13897 26 14 8 10"], [13, "1075 13971 23 1 29 -7 29 -6 29 -7 27 -4 10 2"], [13, "1156 13963 12 25 -5 29 -11 27 -21 21 -27 14 -37 9"], [13, "1096 13998 25 14 22 20 22 20 23 18 25 16 29 4 39 2"], [13, "1357 13993 28 6 30 -4 29 -2 30 -1 30 -2 29 0 23 9"], [13, "1651 13895 4 24 -13 26 -16 26 -18 23 -17 19"], [13, "1647 13947 28 -9 11 0"], [13, "1631 13977 28 -6 19 -3"], [13, "1614 14021 29 -5 28 -7"], [13, "1637 13987 10 24 -2 30 6 18 22 -17"], [13, "1726 13939 30 -5 28 -7 7 22 -12 25"], [13, "1725 13966 29 -5 29 -7 29 -6 19 2"], [13, "1730 13991 29 -5 34 -4"], [13, "1731 14013 29 -6 32 -4"], [13, "1719 14041 27 -4 29 -7 29 0"], [13, "1750 13896 13 20 -2 30 0 29 -1 30 -1 29 0 40"], [13, "1678 13966 27 -9 -6 29 5 20 -1 26 -12 27 -23 27"], [13, "1684 14048 27 8 25 16 26 14 28 8 30 -4 11 -1"], [13, "1940 13906 3 22 -15 26 -15 26 20 5 14 -3"], [13, "1967 13944 -3 25 -17 24 -17 24 20 5 24 -9"], [13, "1904 14077 26 -5 25 -16 23 -16"], [13, "2001 13939 10 25 2 29 1 30 1 30 -4 16"], [13, "2014 13938 29 -3 25 3 -1 29 1 29 2 30 -5 34"], [13, "2021 13984 28 -6"], [13, "2017 14029 28 -6"], [13, "1974 14076 29 0 29 -3 30 -3 30 -1 19 5"], [13, "2262 13898 4 25 -15 25 -19 23 -21 21 -23 19 -25 14"], [13, "2280 13920 15 19 20 22 22 20 26 14 29 4 12 1"], [13, "2233 14000 28 0 29 -6 17 1"], [13, "2219 14036 13 23 7 29 5 20"], [13, "2237 14034 27 1 30 -6 27 3 0 27 -12 13"], [13, "2245 14088 24 0 30 -3 25 2"], [6, "2618 13868 24 1 25 1 24 1 25 1 26 0 25 1 25 2 24 8 21 13 17 18 11 21 5 24 0 24 0 24 0 24 0 24 0 24 -3 24 -9 23 -14 19 -20 16 -23 9 -24 4 -25 0 -24 0 -25 0 -24 0 -24 -1 -24 0 -24 -4 -22 -9 -19 -15 -15 -19 -9 -24 -3 -24 0 -25 0 -25 0 -24 0 -24 -1 -24 3 -24 9 -21 15 -18 19 -14 23 -7 24 -2 24 -1 25 -1 24 -1 18 -1"], [7, "2650 13900 24 17"], [7, "2624 13937 25 -1 26 -7 22 -3"], [7, "2631 13952 13 16"], [7, "2681 13940 -3 23 -9 11"], [7, "2594 13991 25 -1 26 -7 26 -6 25 -2"], [7, "2614 14019 26 -3 25 -7 35 -5"], [7, "2655 13988 8 20 0 26 -1 27 -25 -3"], [7, "2626 14033 -10 34"], [7, "2667 14025 19 12"], [7, "2758 13912 -7 19 -25 14"], [7, "2710 13946 9 22 -1 26 -4 26 -7 25 -12 23 -7 8"], [7, "2727 13983 22 -6 25 -6 25 0"], [7, "2749 13983 10 12 1 27 -1 26 0 26 -1 29"], [8, "2902 13856 22 -21 21 -21 7 -8"], [8, "2922 13926 29 -9 31 -11"], [5, "857 14269 -3 20 -17 18 -23 14"], [5, "857 14289 24 -3 12 10 -15 19 -17 18 -19 15 -20 13 -11 5"], [5, "834 14313 17 14"], [5, "883 14342 -17 15 -17 17 -19 14 -9 4"], [5, "871 14361 23 -6 20 5 -12 21 -13 20 -16 18 -19 15 -21 12 -30 10"], [5, "841 14386 23 19"], [5, "1074 14298 0 20 -12 16"], [5, "1081 14317 24 -4 23 -8 9 -1"], [5, "1100 14275 10 18 0 24 -4 26"], [5, "1062 14351 24 -3 23 -7 24 -5 27 0"], [5, "1086 14352 1 20 -14 20 -12 10"], [5, "1110 14348 6 20 0 24 19 12 23 -4 5 -20 0 -14"], [5, "1028 14284 23 19"], [5, "1002 14352 23 -8 15 6 -8 23 10 22 -3 9"], [5, "1008 14417 22 -4 23 -1 24 7 23 7 23 5 24 2 24 -5 9 -3"], [5, "1258 14283 6 22 -1 24 -2 25 -3 24 -4 24 -2 24"], [5, "1268 14286 22 1 24 -3 25 -2 24 -2 9 12 -1 25 -2 24 0 24 0 24 -1 24 -3 23"], [5, "1304 14294 -5 21 -17 17 -9 8"], [5, "1302 14315 23 -5 -1 15 -15 19 -19 14 -26 8"], [5, "1297 14325 18 14 20 14 28 5"], [5, "1306 14360 13 12"], [5, "1302 14382 18 21"], [5, "1256 14421 15 -3 25 -2 24 0 24 -1 10 3"], [5, "1491 14283 12 17 1 24 0 24 -4 24 -8 23 -14 19 -14 11"], [5, "1545 14260 10 19 0 24 -4 10"], [5, "1510 14325 24 -2 23 -5 23 -4"], [5, "1507 14371 23 -5 24 -6 18 3 1 24 -1 24 5 31"], [5, "1775 14274 -22 3 -21 12 -23 10 -8 3"], [5, "1682 14334 22 -1 24 -7 23 -6 25 -3"], [5, "1731 14289 10 4 0 24 0 24 -1 24 0 24 0 24 -1 28"], [5, "1736 14329 -7 23 -14 20 -15 18 -17 17"], [5, "1750 14355 24 16"], [5, "1779 14326 9 15 4 24 4 26"], [5, "1797 14337 20 -7 22 -7 9 17 -11 26"], [5, "1800 14381 21 -8 30 -2"], [5, "1947 14263 1 21 -13 20 -12 11"], [5, "1955 14286 24 -4 15 -1"], [5, "1958 14297 14 14"], [5, "2010 14252 2 21 -14 19 -7 7"], [5, "2018 14276 24 -4 23 -4"], [5, "2021 14290 20 16"], [5, "2021 14320 -23 0 -22 11 -27 7"], [5, "1943 14354 24 0 24 -4 23 -5 13 -1"], [5, "1921 14388 23 -1 24 -4 24 -4 24 -4 24 -3 20 4"], [5, "1974 14337 9 19 -2 24 1 24 12 19 24 6 24 0 24 -3 13 -15 0 -24"], [5, "2212 14270 24 18"], [5, "2183 14321 23 -2 24 -6 24 -5 24 -3 10 2"], [5, "2211 14318 9 20 -1 24 -9 22 -13 12"], [5, "2237 14318 9 14 2 24 2 24 0 22 -22 -4"], [5, "2199 14348 -11 28"], [5, "2255 14342 21 12 12 13"], [5, "2146 14285 25 19"], [5, "2128 14345 23 -7 15 9 -7 22 11 22 -2 11"], [5, "2126 14416 22 -5 23 -3 23 7 23 9 23 7 24 4 24 -2 15 -5"], [5, "2351 14294 23 3 23 -4 24 -4 25 -3 24 -3 24 -2 28 6"], [5, "2380 14324 10 20 5 26"], [5, "2394 14326 22 -2 21 5 -12 22"], [5, "2399 14364 23 -7 15 1"], [5, "2459 14293 10 13 0 24 1 24 0 25 0 24 -1 24 -19 -3 -12 -7"], [5, "2617 14280 3 18 -12 21 -11 21 14 5 13 -4"], [5, "2636 14307 -2 21 -13 20 -14 20 14 4 22 -8"], [5, "2583 14422 21 -4 20 -14 20 -14"], [5, "2662 14302 9 20 1 24 1 24 1 24 -2 14"], [5, "2673 14308 23 -3 20 1 0 24 1 24 1 24 -3 28"], [5, "2682 14345 23 -6"], [5, "2682 14376 22 -6"], [5, "2645 14416 24 -1 24 -3 24 -3 24 -3 16 3"], [5, "2877 14263 3 20 -12 21 -14 19 -16 18 -18 15 -15 10"], [5, "2891 14284 13 15 17 16 19 15 22 8 27 2"], [5, "2853 14340 24 -2 23 -5 11 -1"], [5, "2842 14368 12 19 7 23 3 13"], [5, "2853 14369 23 -1 23 -6 22 4 -4 23 -7 7"], [5, "2866 14409 20 -1 24 -4 17 1"], [5, "3054 14308 24 0 24 -5 23 -6 20 -2"], [5, "3045 14333 11 20 5 17"], [5, "3055 14339 23 -7 10 14 -7 10"], [5, "3062 14365 30 -6"], [5, "3035 14399 21 0 23 -10 27 -12"], [5, "3093 14261 17 14 3 24 7 23 7 24 9 22 11 21 16 19 19 15 11 -17 4 -15"], [5, "3151 14323 1 22 -9 22 -14 20 -18 16 -15 9"], [5, "3136 14267 24 18"], [5, "3302 14259 -1 20 -15 20 -17 16"], [5, "3300 14287 23 -5 -2 16 -14 17"], [5, "3271 14320 7 21 -1 24 -4 24 -10 22 -7 11"], [5, "3282 14324 22 -3 23 -5 6 18 1 24 0 25 -1 24 -21 -1"], [5, "3291 14348 23 -6 11 -1"], [5, "3287 14371 23 -5 12 -3"], [5, "3300 14324 6 13 0 25 0 24 0 17"], [5, "3345 14285 24 -3 23 -6 13 9 -3 24 -23 0"], [5, "3369 14285 -4 21 -19 19"], [5, "3358 14333 -3 20 -7 11"], [5, "3357 14353 24 -5 26 -5"], [5, "3343 14381 24 -3 24 -5 24 -4 12 3"], [5, "3374 14327 8 12 1 24 0 24 0 24 0 22"], [5, "3517 14272 2 18 -13 21 -12 21 15 5 12 -3"], [5, "3543 14304 -3 20 -14 20 -15 19 15 4 21 -6"], [5, "3482 14411 22 -3 20 -13 20 -13"], [5, "3565 14303 8 20 0 24 0 24 0 25 -4 13"], [5, "3575 14304 23 -3 21 3 -2 23 0 25 0 24 -5 27"], [5, "3580 14342 23 -4"], [5, "3581 14376 23 -5"], [5, "3542 14414 24 1 24 -2 24 -2 24 -1 15 4"], [5, "3734 14411 11 16 -8 18 -5 7"], [5, "3822 14328 24 -3 31 -9"], [5, "3847 14267 10 18 -1 25 0 24 1 24 1 24 1 24 -7 14 -20 -10"], [5, "3812 14382 21 -8 19 -15 25 -17"], [5, "3909 14263 4 20 -10 22 -17 24"], [5, "3906 14310 23 -5 23 -8 11 -1"], [5, "3870 14373 22 -5 22 -10 22 -10 22 -10 2 19 -9 22 -15 -9"], [5, "3914 14323 8 19 0 25 -2 26"], [5, "3893 14343 8 21 -2 24 11 21 23 6 24 0 24 -5 8 -19 0 -22"], [5, "4066 14301 23 -2 29 -4"], [5, "4040 14345 24 -1 23 -6 31 -4"], [5, "4091 14344 -13 19 -11 22 15 1 29 -10"], [5, "4103 14360 15 27"], [5, "4123 14336 24 -2 23 -7 21 -3 1 21 -3 24 -6 23 -11 21 -25 -12"], [5, "4158 14272 7 20 -4 24 -5 23 -7 23 -9 23 -13 20 -16 20"], [5, "4284 14297 24 2 23 -4 24 -3 24 -2 24 -3 20 8"], [5, "4361 14292 1 20 -13 20 -16 18 -18 17 -20 14 -23 13"], [5, "4340 14321 10 21 1 24 0 24 -1 24 1 20"], [5, "4377 14345 21 13 19 15 12 17"], [5, "4533 14292 24 1 24 -3 24 -5 29 -3"], [5, "4540 14322 8 21 0 25 -1 24 -5 24 -1 16"], [5, "4554 14324 21 -1 23 -5 21 -2 3 23 1 24 0 25 1 24 -9 17 -17 -7"], [5, "4573 14296 8 16 0 24 0 24 -4 14"], [5, "4561 14351 24 -2 18 -3"], [5, "4499 14382 23 2 24 -3 24 -3 24 -3 24 -2 24 -2 23 6"], [5, "4743 14312 24 -1 23 -5 20 -3"], [5, "4760 14281 7 22 0 24 -3 9"], [5, "4793 14266 5 20 -4 24 -8 20"], [5, "4722 14344 22 1 23 -5 24 -5 18 0"], [5, "4755 14355 3 23 -4 24 -7 29"], [5, "4766 14360 23 -3 4 21 0 24 -1 24 -22 1"], [5, "4757 14384 19 -2"], [5, "4758 14401 22 -2"], [5, "4839 14277 5 20 -11 21 -11 22 -15 19"], [5, "4828 14340 24 -4 30 -8"], [5, "4848 14341 3 20 -7 23 -15 19 -25 12"], [5, "4818 14360 15 16 14 20 15 19 22 10 15 3"], [5, "4954 14307 24 -2 23 -5 16 7 -4 24 -15 14 -12 -7"], [5, "4985 14277 4 22 -9 23 -13 20 -20 19"], [5, "5031 14302 10 21 4 23"], [5, "5044 14301 22 -3 13 11 -9 17"], [5, "5047 14337 23 -6 10 2"], [5, "4953 14375 23 3 24 -4 24 -3 24 -2 24 -2 28 5"], [5, "5019 14350 7 20 1 25 -1 24 3 32"], [5, "5021 14381 -16 18 -17 16 -21 13 -14 6"], [5, "5033 14380 17 17 18 16 20 13 31 6"], [5, "5221 14436 -9 17 -19 0 -11 -16 8 -17 19 -3 12 21"], [12, "334 14767 0 27 -1 27 -1 28 -1 27 -1 28 -1 27 -1 27 -1 37"], [12, "381 14794 27 1 27 2 27 2 27 2 27 2 2 26 -6 24 -27 -1 -26 -1 -27 -1 -26 -1 -24 -6 2 -27 1 -19"], [12, "377 14905 28 1 27 1 28 1 6 22 -1 27 -25 0 -26 -1 -27 -1 -7 -20 1 -30"], [13, "806 14804 29 -1 28 -6 -2 27 -11 27 -16 25 -23 18 -28 14"], [13, "812 14831 22 21 21 21 17 28"], [13, "884 14817 28 1 29 -5 29 -5 28 1"], [13, "941 14749 12 23 -2 29 -1 30 0 30 1 30 -1 29 -9 15 -33 -14"], [13, "886 14849 27 28"], [13, "1135 14735 28 10 9 8"], [13, "1092 14777 28 1 29 -5 29 -5 30 -5 18 2"], [13, "1175 14782 1 24 -17 25 -22 19 -27 11 -39 2"], [13, "1116 14802 26 13 24 18 24 16 27 15 28 3 35 -2"], [13, "1131 14870 9 24 -8 28 -18 23 -10 5"], [13, "1182 14865 10 25 0 30 3 29 2 14"], [13, "1381 14926 13 20 -10 22 -6 9"], [13, "1549 14776 -1 24 -19 23 -23 19 -19 11"], [13, "1582 14746 22 17 16 25 17 24 21 20 29 6 21 3"], [13, "1527 14855 29 0 29 -6 29 -6 13 13 -5 29 -8 29 -15 26 -31 -13"], [13, "1563 14860 -2 25 -17 24 -23 19 -22 12"], [13, "1786 14781 28 0 30 -4 29 -5 29 -3 30 -3 29 1 11 3"], [13, "1858 14728 3 26 -11 27 -13 26 -16 26 -18 22 -22 20 -14 9"], [13, "1833 14830 0 30 -4 29 0 12"], [13, "1841 14835 21 1 29 -4 29 -4 16 17 -2 30 -11 18 -21 -12"], [13, "1872 14794 11 13 0 30 -1 30 -1 30 0 29 -1 34"], [13, "2104 14798 29 -2 28 -8 27 -5"], [13, "2093 14745 10 20 -3 29 -4 30 -2 29 17 3 28 -9 29 -7 29 -4 14 19 -4 29 -4 29 -10 28 -24 -2 -14 -9"], [13, "2043 14904 29 -1 28 -7 29 -7 30 -5 22 4"], [13, "2351 14777 12 25 1 30 0 30 0 29 -4 30 0 23"], [13, "2367 14780 21 2 30 -4 29 -4 30 -4 16 1 3 30 2 30 1 29 2 30 2 29 -11 20 -32 -10"], [13, "2402 14802 4 26 -7 29 -13 26 -11 11"], [13, "2375 14826 18 24 18 24 5 16"], [13, "2449 14796 6 27 -5 29 -11 28 -21 29"], [13, "2428 14831 19 23 18 23 10 24"], [13, "2600 14819 29 -2 29 -7 19 -1"], [13, "2633 14739 13 17 -1 30 -1 30 -2 29 -2 30 -2 30 -3 39"], [13, "2636 14823 -10 26 -17 24 -26 30"], [13, "2646 14841 21 17"], [13, "2714 14745 2 25 -14 26 -23 29"], [13, "2712 14789 30 -6 9 16 -17 24 -19 23 -22 20 -30 20"], [13, "2694 14808 20 15 23 19 25 16 29 6 22 2"], [13, "2683 14884 11 25 5 29"], [13, "2694 14883 27 -1 29 -2 2 26 -10 11"], [13, "2703 14933 28 -6 29 2"], [13, "2888 14759 29 -2 34 -6"], [13, "2882 14786 13 26 3 11"], [13, "2891 14791 27 0 29 -8 3 23"], [13, "2901 14823 28 -8 33 -2"], [13, "2910 14729 13 18 0 30 0 30 0 29 3 24"], [13, "2921 14823 -17 24 -24 18 -12 6"], [13, "2934 14825 21 16"], [13, "2994 14727 4 25 -12 27 -15 22"], [13, "2998 14775 29 -5 30 -6"], [13, "3021 14782 2 25 -16 25 -33 16"], [13, "2980 14798 23 16 23 19 25 15 38 4"], [13, "2926 14868 29 0 29 -5 27 -2"], [13, "2963 14878 9 23 -3 37"], [13, "2980 14907 29 -8 13 0"], [13, "2915 14893 15 24 7 19"], [13, "2882 14945 29 1 29 -4 30 -3 30 -3 29 -2 37 5"], [13, "3151 14774 29 -1 32 -5"], [13, "3146 14826 29 -4 25 -4"], [13, "3171 14781 8 19 -1 30 -1 29 -5 11"], [13, "3130 14886 26 -2 27 -12 31 -14"], [13, "3217 14756 12 24 3 29 5 31"], [13, "3235 14762 29 -2 29 -4 28 6 -4 27 -7 29 -6 23"], [13, "3244 14800 29 -5 19 0"], [13, "3239 14835 27 -6 24 -3"], [13, "3260 14766 10 14 -2 30 -1 29 -2 30 -6 36"], [13, "3226 14870 29 0 30 -5 20 1"], [13, "3189 14913 29 1 29 -3 30 -1 30 -2 36 6"], [5, "856 15100 -4 21 -17 17 -22 14"], [5, "860 15128 24 -2 10 11 -15 18 -17 17 -20 15 -20 13 -8 3"], [5, "835 15150 17 14"], [5, "883 15175 -17 16 -18 16 -26 18"], [5, "873 15199 24 -6 18 6 -12 21 -14 20 -16 18 -19 15 -22 11 -27 8"], [5, "842 15219 22 19"], [5, "1080 15124 0 21 -13 16"], [5, "1089 15145 23 -4 23 -8 9 0"], [5, "1105 15097 9 18 0 24 -5 27"], [5, "1067 15177 24 -2 24 -6 23 -4 28 0"], [5, "1093 15180 0 20 -14 20 -13 10"], [5, "1118 15176 5 19 0 24 18 13 23 -4 6 -20 0 -14"], [5, "1036 15108 23 20"], [5, "1009 15177 23 -7 15 6 -8 23 9 22 -3 10"], [5, "1009 15240 23 -3 23 0 23 7 23 7 24 6 24 3 24 -5 9 -3"], [5, "1255 15115 8 21 1 25 -1 24 -1 24 -2 24 -1 32"], [5, "1268 15119 23 1 24 -3 24 -2 25 -2 15 7 0 24 0 25 1 24 1 24 1 24 -2 22 1 14"], [5, "1306 15127 -3 21 -16 18 -10 9"], [5, "1308 15149 24 -6 2 15 -14 20 -19 15 -28 9"], [5, "1301 15158 18 14 20 14 23 7 10 0"], [5, "1319 15193 15 12"], [5, "1312 15213 22 22"], [5, "1268 15259 15 -4 24 -1 24 0 25 -1 14 4"], [5, "1500 15117 11 18 0 24 -2 25 -5 23 -10 22 -16 18 -9 6"], [5, "1559 15102 9 19 -2 25 -4 8"], [5, "1518 15163 23 0 24 -4 20 -2"], [5, "1513 15199 23 -4 24 -5 16 7 -1 24 -2 24 4 26"], [5, "1687 15120 8 22 0 24 -2 24 -2 25"], [5, "1695 15120 23 -2 22 1 0 24 -1 24 1 24 -2 17"], [5, "1709 15144 10 18 -1 24 -4 24 -7 23 -17 17 -17 8"], [5, "1728 15222 19 23"], [5, "1787 15096 11 14 -1 24 -1 24 -1 24 -5 19"], [5, "1809 15157 23 -5 18 -3"], [5, "1755 15206 10 20 4 24 3 15"], [5, "1770 15210 23 0 23 -6 14 14 -14 28"], [5, "1778 15258 21 -5 32 0"], [5, "1978 15096 23 8 8 8"], [5, "1939 15136 22 1 24 -4 24 -4 24 -3 18 2"], [5, "2008 15137 1 20 -14 20 -18 16 -22 9 -24 2 -11 0"], [5, "1958 15153 21 11 19 15 20 14 21 12 23 5 24 -2 9 0"], [5, "1968 15214 7 20 -6 23 -15 18 -10 6"], [5, "2012 15205 7 20 0 24 2 24 2 14"], [5, "2198 15163 21 -1 24 -5 24 -5 10 11 -4 23 -5 24 -10 22 -24 -6"], [5, "2231 15103 8 21 -3 24 -6 24 -7 22 -11 22 -17 21"], [5, "2158 15099 19 15 5 9"], [5, "2125 15172 23 -5 21 0 -8 23 5 22 0 21"], [5, "2124 15241 22 -2 23 -2 23 8 23 9 23 8 23 5 24 -2 16 -4"], [5, "2383 15118 1 19 -11 22 -10 21 27 -4"], [5, "2402 15149 -2 19 -13 20 -11 21 22 -5 10 -5"], [5, "2359 15247 21 -5 20 -14 13 -9"], [5, "2446 15104 1 19 -12 21 12 8 19 -4"], [5, "2446 15127 23 -4 0 17 -13 21"], [5, "2415 15176 24 -3 23 -7 24 -5 27 0"], [5, "2443 15177 -10 18 -20 14"], [5, "2439 15196 21 10 12 20 2 24 -8 23 -26 -10"], [5, "2447 15203 -10 20 -24 19"], [5, "2460 15209 -8 22 -16 18 -26 17"], [5, "2497 15183 -18 11 -9 11"], [5, "2472 15209 16 18 19 16 22 7 16 0"], [5, "2612 15248 11 17 -8 17 -5 8"], [5, "2705 15180 24 -2 23 -7 11 0"], [5, "2729 15118 11 15 0 25 0 24 0 24 -5 16"], [5, "2701 15240 21 -3 21 -13 20 -13 8 -5"], [5, "2807 15104 4 21 -11 21 -12 21 -12 13"], [5, "2794 15165 23 -5 24 -5 20 7 -1 24 -1 24 -3 24 -4 24 -12 20 -29 -14"], [5, "2787 15187 25 18"], [5, "2775 15244 22 -5 20 -14 15 -10"], [5, "2982 15099 3 21 -12 21 -14 19 -17 14"], [5, "2978 15144 24 -4 23 -4 24 -2 9 17 -1 24 0 24 -2 24 -4 23 -11 21 -28 -13"], [5, "2966 15170 29 14"], [5, "2950 15224 21 -2 22 -10 23 -12"], [5, "3142 15168 24 -4 23 -8 9 0"], [5, "3167 15105 11 15 0 24 1 24 2 24 2 24 2 24 -1 22 -24 -8"], [5, "3134 15228 19 -7 19 -15 23 -19"], [5, "3221 15121 11 13 2 24 2 24 1 24 1 24 0 24 1 12"], [5, "3203 15171 26 -10"], [5, "3204 15195 28 -9"], [5, "3199 15227 22 -6 11 -9"], [5, "3251 15105 13 14 3 24 2 24 2 24 1 24 1 24 0 24 2 14"], [5, "3273 15157 23 -7 12 1"], [5, "3278 15185 23 -6 12 0"], [5, "3276 15220 23 -7 22 1"], [5, "3418 15130 24 0 24 -5 23 -5 17 -1"], [5, "3371 15197 22 3 24 -5 24 -4 24 -3 24 -3 25 -3 24 -2 14 6"], [5, "3421 15155 9 20 0 24 -4 24 -8 23 -14 19 -14 11"], [5, "3473 15131 12 3 1 24 0 25 1 24 0 24 0 24 1 31"], [5, "3626 15167 24 -1 24 -5 23 -7 20 -2"], [5, "3622 15191 12 20 5 17"], [5, "3633 15197 22 -8 12 13 -8 10"], [5, "3639 15225 30 -8"], [5, "3616 15256 21 -1 22 -10 28 -13"], [5, "3663 15116 17 14 4 24 7 23 8 23 10 22 12 21 15 19 19 14 13 -14 3 -17"], [5, "3730 15177 2 22 -9 23 -13 20 -18 16 -14 11"], [5, "3713 15119 25 17"], [5, "3826 15160 24 -2 23 -7 10 0"], [5, "3861 15099 9 15 -2 24 -3 24 -1 24 -1 24 -1 25 -3 21 -25 -6"], [5, "3805 15222 20 -6 20 -13 20 -14 8 -5"], [5, "3909 15120 10 14 -2 24 -1 24 -2 24 -2 25 -4 24 0 14"], [5, "3886 15170 28 -8"], [5, "3882 15197 30 -7"], [5, "3874 15227 22 -4 13 -9"], [5, "3942 15105 11 15 -1 24 -1 25 -1 24 -2 24 -2 24 -3 24 0 18"], [5, "3960 15161 23 -5 13 1"], [5, "3959 15191 24 -5 13 2"], [5, "3955 15225 23 -5 22 2"], [5, "4094 15167 22 -1 24 -6 23 -7 16 -2"], [5, "4074 15164 9 20 0 24 -3 24 -10 22 -21 20"], [5, "4091 15209 22 -9 11 15 -4 24 -14 9 -8 -6"], [5, "4121 15100 14 18 2 24 5 24 8 22 10 23 11 21 15 19 18 16 21 9 4 -24 1 -11"], [5, "4182 15180 2 21 -10 22 -15 19 -22 17"], [5, "4165 15113 24 15"], [5, "4286 15133 9 21 0 24 0 24 -1 24 -3 24 -2 23"], [5, "4303 15139 17 1 23 -3 24 -4 24 -4 17 2 2 19 0 24 1 24 1 24 1 24 -2 23 -22 -1 -12 -5"], [5, "4332 15157 2 21 -6 23 -10 21 -12 12"], [5, "4310 15175 14 19 14 20 5 14"], [5, "4372 15146 4 22 -5 24 -9 22 -13 21 -7 7"], [5, "4351 15178 15 18 15 20 8 20"], [5, "4503 15174 24 -2 24 -7 18 -3"], [5, "4531 15107 11 14 0 24 -1 24 0 24 -1 24 -1 25 -3 24 1 17"], [5, "4535 15175 -8 22 -13 20 -14 19 -9 10"], [5, "4543 15188 18 14"], [5, "4600 15107 3 20 -11 22 -13 20 -7 8"], [5, "4597 15147 23 -6 11 10 -13 20 -15 19 -16 18 -19 16 -12 8"], [5, "4586 15165 17 12 19 14 21 13 22 5 23 0"], [5, "4578 15231 9 20 5 26"], [5, "4589 15227 22 -2 23 -4 6 19 -10 14"], [5, "4596 15268 22 -6 26 0"], [5, "4773 15273 -10 17 -19 1 -11 -16 8 -17 19 -3 12 21"], [14, "288 8919 28 2 29 2 28 2 29 2 29 2 29 1 29 0 30 0 30 0 30 0 30 0 30 -1 30 1 30 0 29 1 29 1 29 1 29 1 28 1 29 0 29 0 29 -1 29 -2 30 -2 31 -2 31 -3 31 -2 32 -2 31 -2 32 -1 32 0 32 0 32 1 31 1 30 0 31 1 30 1 30 0 30 0 29 -1 30 0 30 -1 30 0 30 0 31 1 31 1 30 2 31 2 31 2 30 3 31 2 30 1 29 2 29 0 28 0 29 -1 28 -1 28 -1 28 -2 28 -1 28 -1 29 -1 29 0 30 0 30 0 30 0 31 0 30 0 31 -1 31 -1 30 -2 31 -1 30 -2 30 -2 30 -2 29 -1 30 -1 30 0 30 1 30 1 30 2 31 2 32 2 31 2 32 1 32 1 32 1 32 0 31 0 32 0 30 0 30 0 30 0 30 1 29 1 28 1 29 2 29 1 29 1 29 1 29 0 29 0 30 -2 30 -1 30 -2 30 -3 30 -2 30 -2 30 -2 29 -1 29 -1 29 0 28 0 29 0 28 1 29 0 28 1 29 0 30 -1 30 0 31 -1 31 -1 31 0 32 0 31 0 32 1 32 1 31 2 31 2 31 3 31 2 30 2 30 2 30 1 30 0 29 0 30 0 31 -1 30 -2 31 -1 31 -1 31 0 31 -1 31 0 31 0 31 1 30 0 30 0 29 -1 29 -1 28 -1 28 -2 28 -2 28 -2 28 -2 29 -2 28 -1 29 -1 30 0 29 1 30 1 31 2 30 1 31 2 30 2 31 1 30 1 29 0 30 1 30 0 29 -1 29 0 30 1 30 0 30 1 30 2 31 1 31 2 32 2 32 1 32 0 32 1 32 -1 31 -1 32 -2 31 -2 30 -2 30 -2 30 2 29 3 26 12 26 13 21 20 20 21 15 26 13 27 7 29 5 29 2 30 0 29 1 29 0 29 0 29 -1 30 -1 29 -1 31 -1 31 -2 31 -1 32 -2 32 -2 33 -1 32 -2 32 -1 32 0 31 0 30 1 30 1 30 1 29 2 29 1 29 2 30 1 29 1 30 1 31 0 30 1 30 0 31 0 30 -1 29 0 29 1 28 0 28 1 28 1 28 1 28 1 28 2 28 1 30 1 30 1 30 1 31 0 32 -1 31 -1 32 -1 31 -2 31 -1 31 -2 30 -2 30 -2 30 -1 30 -1 30 -1 30 -1 31 0 32 0 31 1 32 0 32 0 32 0 31 0 31 0 30 -1 30 -1 28 0 29 -1 28 -1 28 -1 28 0 28 0 29 1 29 1 29 1 30 2 30 2 30 2 31 2 29 2 30 2 29 1 29 1 29 0 28 0 29 0 30 -1 29 -1 31 0 31 -1 31 0 32 -1 33 0 32 0 32 1 32 0 32 0 31 1 30 0 30 -1 29 0 30 -1 29 -2 30 -1 30 -2 30 -2 30 -2 31 -2 30 -1 31 -1 30 -1 30 0 29 0 29 1 28 0 28 2 28 1 27 1 28 1 28 1 29 1 30 0 30 1 30 0 31 -1 31 0 32 0 31 0 31 1 30 1 30 1 30 1 30 2 30 1 30 2 30 1 31 2 31 0 32 1 32 0 32 -1 32 -1 32 -1 31 -1 31 -2 30 -2 30 -1 28 -2 29 -1 28 -1 28 0 28 -1 29 0 29 1 29 0 30 0 30 0 30 -1 30 0 30 -1 30 -1 29 -1 29 -1 28 -1 29 -1 28 -1 29 0 29 0 30 1 30 1 31 2 32 2 32 2 32 2 32 1 32 2 32 2 31 1 31 0 30 0 30 0 30 0 30 0 29 -1 30 0 30 -1 31 0 31 1 31 0 31 0 30 1 31 1 29 0 30 0 28 0 28 0 28 -1 28 -1 27 -2 28 -1 28 -3 29 -2 30 -2 30 -1 30 -2 31 -1 31 0 31 -5 30 -5 30 -12 27 -13 27 -19 22 -20 20 -25 15 -26 14 -28 8 -30 6 -29 3 -31 2 -30 2 -30 2 -30 2 -30 2 -30 2 -29 0 -29 1 -28 -1 -29 -1 -28 -1 -28 -2 -28 -2 -29 -1 -29 -1 -29 -1 -29 0 -31 0 -30 0 -31 0 -31 0 -32 -1 -31 0 -32 -2 -31 -1 -31 -2 -31 -2 -30 -1 -31 -2 -30 -1 -30 0 -30 0 -30 2 -30 1 -30 2 -31 2 -31 2 -31 2 -31 2 -32 1 -31 0 -31 1 -31 -1 -31 0 -30 0 -30 0 -29 0 -28 1 -29 1 -28 1 -28 1 -28 1 -29 1 -28 1 -29 -1 -29 -1 -30 -1 -30 -2 -30 -2 -30 -3 -30 -2 -31 -2 -30 -2 -30 -1 -29 0 -30 0 -29 0 -29 1 -29 1 -29 0 -30 1 -29 0 -30 -1 -31 0 -31 -1 -31 0 -32 -1 -32 0 -32 1 -32 1 -32 2 -32 2 -31 2 -31 3 -30 2 -30 2 -30 1 -29 1 -30 0 -29 -1 -29 -1 -30 -1 -30 -1 -29 -1 -31 -1 -30 -1 -30 -1 -31 0 -30 0 -30 1 -30 0 -29 -1 -29 0 -29 -1 -28 -2 -28 -1 -28 -2 -28 -3 -29 -1 -28 -2 -29 -1 -29 0 -30 0 -30 1 -31 2 -31 2 -31 2 -31 2 -31 1 -31 1 -31 1 -31 1 -30 0 -31 0 -30 -1 -29 1 -30 0 -30 0 -31 2 -30 1 -31 1 -31 2 -31 1 -32 1 -31 0 -32 0 -32 -1 -31 -1 -31 -2 -30 -3 -30 -2 -30 -2 -29 -2 -29 -1 -28 -1 -28 -1 -29 0 -28 1 -29 0 -28 1 -30 0 -29 0 -30 -1 -30 0 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -29 1 -29 1 -29 2 -29 2 -29 2 -29 3 -29 2 -29 2 -30 1 -30 1 -31 0 -31 -1 -32 0 -32 -1 -32 -1 -32 -1 -32 -1 -31 0 -32 0 -31 0 -30 0 -31 0 -29 0 -30 0 -30 -1 -29 -1 -30 -2 -30 -2 -29 -5 -30 -7 -29 -11 -27 -15 -25 -18 -22 -21 -19 -23 -14 -26 -11 -26 -4 -28 -3 -28 1 -28 1 -29 2 -29 2 -30 2 -30 2 -30 2 -30 1 -30 1 -29 1 -30 0 -29 0 -28 -1 -29 0 -28 -1 -28 -1 -29 -1 -29 -1 -30 0 -30 -1 -31 0 -31 1 -32 0 -32 0 -33 0 -32 0 -31 0 -31 -1 -31 -1 -30 -2 -30 -1 -30 -2 -30 -2 -30 -2 -30 -1 -30 -2 -31 0 -31 -1 -31 0 -31 1 -31 1 -31 1 -29 1 -30 2 -28 1 -29 2 -27 1 -28 0 -27 1 -28 0 -29 0 -28 0 -30 0 -30 0 -30 0 -31 1 -31 0 -30 1 -31 2 -30 1 -30 1 -30 2 -29 1 -30 1 -29 1 -30 0 -31 -1 -31 0 -31 -2 -32 -1 -32 -2 -33 -2 -32 -2 -32 -1 -31 -2 -31 -1 -31 -1 -29 0 -29 0 -29 0 -29 0 -28 0 -29 0 -29 1 -29 -1 -30 0 -30 -1 -30 -1 -31 0 -29 -1 -30 -1 -29 -1 -29 0 -28 0 -28 1 -28 1 -28 1 -29 2 -29 2 -29 2 -31 2 -31 2 -31 1 -32 1 -32 1 -32 1 -32 0 -31 0 -31 -1 -31 -1 -30 0 -30 -1 -29 0 -30 -1 -31 0 -30 0 -31 1 -31 0 -31 1 -32 0 -31 0 -31 0 -30 -1 -30 -1 -30 -1 -28 -2 -28 -2 -28 -2 -28 -2 -27 -1 -28 -2 -29 -1 -29 -1 -29 0 -30 0 -30 1 -31 0 -31 2 -30 1 -30 1 -30 1 -29 1 -30 1 -29 0 -29 0 -30 0 -30 0 -30 0 -31 0 -32 0 -32 0 -33 1 -32 1 -32 2 -32 1 -32 2 -30 2 -31 1 -29 1 -29 1 -29 1 -29 0 -29 0 -29 -1 -30 -2 -30 -1 -30 -2 -30 -2 -30 -1 -30 -2 -30 -1 -29 0 -29 -1 -29 0 -28 0 -28 0 -27 0 -29 0 -28 0 -29 0 -30 -1 -30 -1 -31 -1 -31 -1 -32 -1 -32 -1 -31 -1 -32 -1 -31 0 -30 0 -31 1 -30 1 -30 1 -30 2 -30 2 -30 2 -31 2 -31 2 -32 1 -31 1 -32 1 -32 0 -31 0 -30 0 -30 -1 -29 0 -29 0 -28 2 -27 5 -28 10 -26 14 -25 18 -22 22 -21 24 -18 27 -13 28 -11 30 -5 29 -5 29 -1 29 -1 28 -1 4 0"], [9, "470 16187 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "273 16043 30 -1 31 -1 30 -2 31 -1 31 -1 31 -2 31 -2 31 -2 12 21 2 29 1 30 2 30 2 30 1 30 2 30 1 30 -13 20 -31 2 -30 1 -31 2 -30 2 -30 2 -30 1 -30 2 -26 -5 -1 -31 -1 -31 -1 -30 -1 -31 -2 -30 -1 -30 -2 -30 -2 -34"], [10, "299 16240 20 -22 21 -22 21 -23 23 10 23 21 23 11 18 -26 18 -25 20 -10 21 22 20 22 13 13"], [10, "346 16093 1 14"], [11, "720 16303 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "819 16030 15 34 0 40 0 39 -2 40 -4 39 -4 40 2 17"], [3, "838 16040 38 1 39 -4 40 -3 40 -3 27 9 1 39 0 39 1 40 2 39 2 39 -3 37 1 30"], [3, "905 16053 -6 34 -25 30 -18 16"], [3, "906 16096 39 -9 4 23 -22 33 -31 25 -36 15 -13 2"], [3, "895 16110 30 23 33 23 37 13 20 0"], [3, "918 16171 25 21"], [3, "911 16206 36 37"], [3, "841 16274 24 -6 40 -1 40 -2 39 -1 28 6"], [3, "1227 16044 17 31 1 39 -4 40 -9 38 -19 34 -36 33"], [3, "1321 16018 14 31 -9 50"], [3, "1261 16114 38 0 39 -8 29 -2"], [3, "1251 16171 38 -6 38 -9 23 15 -2 40 -2 40 5 33"], [3, "1587 16252 18 26 -13 30 -8 12"], [3, "1791 16031 6 32 -18 35 -20 34 11 19 33 -7"], [3, "1827 16099 -4 34 -23 32 -24 31 27 6 34 -13"], [3, "1741 16271 36 -4 34 -19 36 -21"], [3, "1940 16030 -4 28 -29 28 -25 18"], [3, "1859 16109 17 32 1 39 -1 40 2 35 32 -23 16 -15"], [3, "1898 16161 38 -7 36 -16 23 -3"], [3, "1912 16094 19 29 7 39 12 38 18 36 27 29 30 1 8 -38 3 -19"], [3, "2137 16060 39 -7 22 15 -17 33"], [3, "2153 16129 49 -14"], [3, "2133 16114 10 34 8 28 38 -8 13 29 -4 39 -13 37 -32 -3 -14 -9"], [3, "2314 16061 -5 32 -35 31"], [3, "2226 16162 38 -4 39 -10 39 -7 33 3"], [3, "2238 16042 17 24 3 40 3 39 2 40 1 39 -1 40 24 -2 24 -22"], [3, "2268 16161 27 26 29 28 32 23 41 4"], [3, "2584 16092 38 0 38 -8 33 -2"], [3, "2574 16012 9 28 -9 39 -9 39 -7 39 28 -1 39 -8 39 -4 39 3 3 32 -11 39 -11 37 -23 30 -36 -26"], [3, "2491 16215 38 2 40 -6 39 -6 40 -4 23 8"], [3, "2961 15987 13 33 -8 22"], [3, "2902 16013 10 36 24 9 39 -10 39 -8 23 -7"], [3, "3048 15989 2 35 -7 32"], [3, "2837 16160 37 -2 38 -11 38 -11 25 -1"], [3, "2866 16101 16 34 1 39 1 40 5 44"], [3, "2934 16081 10 32 1 40 1 39 2 40 -5 28"], [3, "2896 16201 33 -9"], [3, "2903 16244 37 -11"], [3, "3000 16070 5 33 -14 37 -15 22"], [3, "3002 16128 38 -14 33 3 -22 33"], [3, "3010 16151 9 34 -14 37 -28 27 -13 9"], [3, "3030 16195 23 31 30 25 43 6"], [3, "3341 16103 -12 36 -25 31 -28 27 -31 25 -35 20"], [3, "3292 16047 35 18 21 33 18 36 19 34 23 32 28 24 38 12 23 7"], [12, "321 16587 27 1 27 0 26 1 27 1 27 1 27 1 27 1 27 1 8 20 -1 27 -1 27 -1 27 -1 27 -1 26 -1 27 -1 26 -14 16 -27 -2 -27 -1 -27 -2 -27 -1 -27 -2 -27 -1 -27 -1 -22 -6 1 -26 2 -26 1 -27 2 -26 2 -27 2 -26 1 -27 2 -30"], [12, "325 16760 21 -18 20 -18 20 -18 20 11 19 21 20 11 18 -20 17 -21 19 -6 16 21 16 22 9 13"], [12, "385 16636 -1 12"], [13, "798 16631 29 -4 28 -8 12 0"], [13, "836 16561 12 21 -1 29 -2 30 0 29 0 30 0 29 -3 24 -26 -4 -10 -5"], [13, "781 16704 26 -9 24 -19 32 -21"], [13, "962 16585 -28 3 -27 13 -19 7"], [13, "868 16650 29 -2 29 -6 29 -5 30 -3 16 4"], [13, "918 16602 12 23 -1 30 0 29 -1 30 -6 28"], [13, "911 16675 -28 14"], [13, "867 16683 11 24 5 29 4 25"], [13, "886 16720 25 -5"], [13, "939 16673 29 -2 13 19 -8 28 -8 38"], [13, "946 16709 28 -6"], [13, "895 16757 27 -5 29 -2 14 -4"], [13, "1164 16631 -7 27 -18 24 -20 22 -22 20 -30 19"], [13, "1116 16584 27 12 17 24 15 26 14 26 18 24 19 23 25 10 35 10"], [13, "1358 16587 10 26 0 29 -1 30 -1 29 -4 30 -1 36"], [13, "1371 16593 27 0 30 -4 29 -3 30 -3 16 11 0 30 0 29 0 30 2 30 2 29 -4 28 2 11"], [13, "1422 16604 -4 26 -19 22 -12 11"], [13, "1424 16627 28 -7 2 18 -18 24 -23 18 -34 12"], [13, "1412 16639 22 17 25 16 28 8 11 0"], [13, "1433 16680 18 15"], [13, "1421 16708 25 26"], [13, "1368 16758 19 -4 30 -2 29 -1 30 -1 16 4"], [13, "1664 16582 16 22 2 29 1 30 -3 30 -9 28 -17 24 -18 16"], [13, "1738 16555 13 23 0 30 -4 14"], [13, "1692 16637 29 -2 28 -7 29 -5"], [13, "1685 16691 28 -7 28 -8 24 2 1 29 1 30 2 29 4 12"], [5, "857 16933 11 16 1 25 -3 22"], [5, "878 16975 23 -6 17 0"], [5, "831 17001 11 19 6 27"], [5, "842 17002 23 0 23 -5 20 8 -11 22"], [5, "851 17043 20 -5 24 -3 17 2"], [5, "821 17060 -9 22 -8 16"], [5, "848 17063 14 25"], [5, "884 17063 15 26"], [5, "915 17058 18 16 16 24"], [5, "1021 16997 24 -3 31 -8"], [5, "1045 16936 10 19 -1 24 0 24 1 24 0 25 1 24 -7 14 -18 -8"], [5, "1002 17059 20 -9 18 -16 25 -19"], [5, "1111 16943 20 18"], [5, "1084 16986 -2 23 -1 9"], [5, "1094 16995 21 -8 24 -6 21 4 -11 20"], [5, "1109 17001 2 21 -8 23 3 18 22 9 21 12 16 15"], [5, "1136 17031 5 22 -12 21 -17 16 -31 9"], [5, "1071 17039 23 0 24 -4 24 -3 24 -3 23 3"], [5, "1290 16927 3 19 -13 21 -13 20 -16 18 -18 17"], [5, "1283 16974 24 -6 11 -1"], [5, "1265 17000 24 -4 18 -4"], [5, "1257 17038 23 -4 24 -6 13 -1"], [5, "1278 17009 8 19 -2 24 1 22 29 -15"], [5, "1334 16984 24 -2 23 -4 14 8 -3 24 -4 23 -9 27"], [5, "1349 16988 4 22 -4 24 -3 24 -5 7"], [5, "1325 17027 23 0 32 -5"], [5, "1310 17071 24 0 24 -3 24 -3 30 3"], [5, "1491 17072 11 17 -8 18 -5 7"], [5, "1589 16959 16 21"], [5, "1655 16952 -6 18 -7 7"], [5, "1574 17006 24 -2 23 -6 24 -5 13 0"], [5, "1616 16922 10 13 -1 25 -1 24 -1 24 -2 24 -2 24 -2 24 -1 19"], [5, "1617 17006 -11 21 -14 20 -17 17 -8 8"], [5, "1637 17018 12 15"], [5, "1687 16931 11 11 0 24 -1 24 -1 24 -5 12"], [5, "1703 16984 23 -6 16 -1"], [5, "1658 17032 9 21 4 30"], [5, "1670 17030 23 0 24 -5 15 12 -14 24"], [5, "1675 17071 21 0 24 -3 10 3"], [5, "1816 16958 9 22 0 24 -2 24 0 21"], [5, "1823 16958 23 -3 21 1 0 24 0 24 1 24 -1 11"], [5, "1835 16980 10 17 0 25 -3 24 -8 23 -17 16 -12 6"], [5, "1860 17054 20 21"], [5, "1913 16933 11 15 0 24 0 24 -1 24 -3 14"], [5, "1931 16986 23 -6 16 -4"], [5, "1887 17039 11 19 5 24 2 12"], [5, "1903 17040 23 -2 23 -7 10 16 -11 24"], [5, "1908 17086 21 -6 30 -2"], [5, "2057 16971 24 -1 23 -4 24 -7 25 -3"], [5, "2050 17000 12 20 6 19"], [5, "2060 17001 23 -8 13 11 -8 13"], [5, "2073 17035 22 -8 10 1"], [5, "2041 17064 22 0 22 -9 22 -10 9 -4"], [5, "2097 16920 18 14 4 23 6 24 8 23 8 22 11 22 14 19 17 17 20 4 7 -31"], [5, "2161 16985 3 21 -9 23 -13 20 -18 17 -19 13"], [5, "2148 16924 21 12 6 7"], [5, "2292 16951 23 1 24 -4 24 -4 24 -3 19 1"], [5, "2342 16914 8 18 -3 24 -7 22"], [5, "2307 16981 9 16 1 25 1 24 4 28"], [5, "2319 16980 23 0 24 -6 14 11 -2 24 0 24 0 24 -5 8"], [5, "2325 17009 22 -6 13 -1"], [5, "2326 17032 22 -7 11 0"], [5, "2325 17051 22 -7 13 0"], [5, "2264 17078 23 4 24 -4 24 -3 24 -2 24 -2 24 -2 24 6"], [5, "2481 16970 24 -3 23 -6 9 0"], [5, "2513 16921 9 16 -1 24 -1 25 0 24 1 24 0 24 -14 6 -13 -7"], [5, "2471 17030 21 -8 19 -14 25 -17"], [5, "2569 16918 21 17"], [5, "2555 16955 23 -2 24 -5 15 -2"], [5, "2560 16972 9 12"], [5, "2592 16953 2 19 -8 14"], [5, "2548 16998 23 -1 24 -4 32 -3"], [5, "2572 17003 0 18 -9 23 16 10 22 10 20 13 8 7"], [5, "2596 17013 2 21 -13 21 -20 13 -25 6"], [5, "2527 17028 23 0 24 -4 24 -3 24 -2 20 3"], [5, "2696 16985 24 -2 23 -7 12 -1"], [5, "2727 16920 10 18 -2 24 0 25 0 24 0 24 0 25 -1 20 -18 -1 -9 -5"], [5, "2683 17043 21 -6 20 -14 20 -13 10 -6"], [5, "2790 16924 4 20 -11 22 -13 20 -7 8"], [5, "2784 16974 24 -5 23 -7 15 -1"], [5, "2740 17035 23 -3 22 -10 23 -9 21 -11 10 12 -6 23 -21 -2"], [5, "2797 16983 8 19 -2 24 -3 31"], [5, "2771 17007 8 21 -3 25 6 22 22 10 24 2 24 -1 20 -11 1 -24 0 -11"], [5, "2984 16975 23 -1 24 -7 28 -4"], [5, "2981 17012 24 -2 23 -5 24 -4 30 2"], [5, "3000 16947 9 20 0 24 -4 24 -12 21 -11 9"], [5, "3026 16924 11 17 0 24 1 25 0 24 -1 24 1 22"], [5, "2949 16935 23 19"], [5, "2918 17002 24 -5 21 -2 -8 23 8 22 0 15"], [5, "2918 17068 22 -3 24 -4 23 6 23 8 23 6 24 2 24 -4 13 -4"], [5, "3195 16952 24 1 24 -3 24 -5 16 0"], [5, "3199 16972 20 19"], [5, "3269 16964 -6 18 -11 9"], [5, "3167 17011 24 0 24 -3 24 -2 24 -2 24 -2 26 4"], [5, "3225 16916 11 13 1 24 1 25 0 24 0 24 0 24 -2 25 1 23"], [5, "3230 17010 -14 20 -17 17 -19 14 -19 9"], [5, "3244 17012 15 19 16 18 18 17 23 8 17 3"], [5, "3427 17081 -10 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "366 17428 1 27 0 26 1 27 1 27 0 27 1 27 14 13 27 -1 27 0 28 -1 27 0 27 -1 27 -1"], [12, "315 17480 26 0 27 0 27 0 27 -1 26 0 27 0 14 14 0 27 1 27 1 27 1 27 1 27 1 26"], [13, "830 17437 29 -2 29 -8 11 0"], [13, "854 17392 12 24 -1 30 -4 12"], [13, "801 17473 29 -3 28 -7 30 -5 29 -5 29 -5 31 4"], [13, "854 17475 19 13"], [13, "819 17512 29 -3 28 -8 27 -2"], [13, "861 17511 -16 23 -22 20 -30 15"], [13, "853 17537 1 30 15 8 18 -13"], [13, "912 17514 -26 13"], [13, "872 17528 24 17 14 16"], [13, "899 17382 17 21 3 29 5 29 7 30 8 28 12 27 16 25 21 22 19 -11 6 -29"], [13, "967 17477 4 24 -13 27 -18 23 -27 24"], [13, "945 17402 27 21"], [13, "1137 17380 20 18"], [13, "1204 17371 -3 23 -12 11"], [13, "1080 17418 29 1 30 -3 29 -2 30 -2 30 -1 30 -1 14 6"], [13, "1113 17437 6 27 -2 30 -2 13"], [13, "1127 17446 27 -8 15 16 -1 29 -14 16 -10 -4"], [13, "1124 17464 22 -3"], [13, "1125 17486 23 -4"], [13, "1188 17442 6 27 0 22"], [13, "1229 17428 8 26 0 30 -23 5"], [13, "1108 17526 28 2 30 -3 30 -3 27 4 -4 30 -9 28 -24 2 -9 -6"], [13, "1157 17530 -5 24 -22 20 -26 14 -22 6"], [13, "1409 17450 28 -1 28 -8 28 -3"], [13, "1399 17394 9 21 -5 29 -4 29 -4 29 17 3 29 -8 29 -5 29 -3 13 19 -5 29 -6 29 -10 28 -24 -3 -14 -9"], [13, "1347 17548 29 0 29 -6 29 -6 29 -5 23 5"], [13, "1653 17415 25 16 6 10"], [13, "1613 17484 30 -3 28 -8 26 -5"], [13, "1668 17498 26 8 -5 29 -8 29 -18 16 -13 -13"], [13, "1652 17483 3 25 -12 27 -16 25 -17 17"], [13, "1734 17397 5 24 -12 28 -21 32"], [13, "1733 17449 29 -5 34 -7"], [13, "1718 17492 27 -5 29 -9 27 2 -17 25"], [13, "1751 17492 9 23 0 29 5 24"], [13, "1765 17535 30 -8"], [13, "1718 17522 3 25 -14 26 -25 29"], [13, "1729 17549 23 18 25 15 27 12 30 0 12 0"], [13, "1903 17441 29 -1 29 -8 18 -2"], [13, "1939 17393 4 25 -11 27 -11 28 -13 26 28 -2 36 -6"], [13, "1946 17466 6 27 -2 30 -3 29 -4 30 2 26"], [13, "1885 17548 26 -1 28 -11 35 -16"], [13, "1992 17459 29 -1 28 -8 21 -2"], [13, "1977 17499 29 -2 29 -6 29 -5 38 2"], [13, "2027 17395 9 23 -5 29 -6 30 -8 28 -4 29 28 -6 29 -2 -12 23 -19 30"], [13, "2006 17559 21 20 20 30"], [5, "862 17794 -1 21 -11 15"], [5, "867 17816 23 -5 30 -7"], [5, "884 17768 10 18 -1 25 -4 24"], [5, "847 17847 23 -3 24 -6 24 -4 24 1"], [5, "873 17845 1 20 -15 20 -10 8"], [5, "894 17845 5 20 1 24 20 11 23 -6 2 -21 0 -10"], [5, "812 17781 22 19"], [5, "794 17841 22 -7 14 8 -6 23 6 28"], [5, "792 17904 22 -3 24 0 23 7 23 7 23 6 24 2 28 -8"], [5, "1022 17811 11 17 6 24 5 18"], [5, "1035 17814 22 0 23 -4 24 -3 24 -3 18 7 -6 24 -10 11"], [5, "1047 17864 16 -5 24 -3 24 -3 24 -2 10 3"], [5, "1077 17761 13 16 -1 24 0 24 -1 24 0 24 0 24 0 24 -1 19"], [5, "1260 17770 8 22 -1 24 -1 25 -2 24 -3 24 -2 31"], [5, "1273 17771 23 1 24 -3 24 -2 24 -2 15 7 -1 24 0 25 0 24 1 24 0 25 -3 22 1 13"], [5, "1309 17785 -3 21 -16 18 -11 9"], [5, "1307 17806 23 -6 2 14 -14 20 -20 14 -29 10"], [5, "1298 17816 19 14 20 14 23 7 9 0"], [5, "1314 17852 15 12"], [5, "1310 17874 21 22"], [5, "1264 17916 15 -4 24 -1 24 -1 24 0 15 3"], [5, "1497 17786 9 19 0 24 -3 24 -7 24 -11 21 -17 18 -10 6"], [5, "1555 17769 8 20 -3 24 -5 7"], [5, "1513 17829 23 0 24 -5 20 -2"], [5, "1507 17868 23 -4 23 -5 16 7 -2 24 -3 24 2 25"], [5, "1814 17776 -23 0 -20 13 -23 9 -9 5"], [5, "1719 17795 9 18 -2 24 -5 24 -7 23 -13 20 -18 16 -8 4"], [5, "1734 17843 22 -1 24 -6 24 -4 24 -4 22 2"], [5, "1734 17875 10 20 4 23 3 17"], [5, "1745 17879 23 0 24 -6 23 -3 6 19 -14 23"], [5, "1755 17928 23 -7 24 -3 24 1"], [5, "1916 17820 24 -2 23 -7 11 0"], [5, "1946 17762 9 19 -3 24 -1 24 0 24 -1 25 0 24 -3 18 -25 -9"], [5, "1899 17878 20 -7 20 -13 21 -13 9 -6"], [5, "2008 17762 3 20 -11 22 -14 19 -6 7"], [5, "2002 17811 24 -4 23 -7 13 -1"], [5, "1959 17876 22 -4 23 -9 22 -9 22 -11 7 14 -7 23 -20 -5"], [5, "2014 17822 7 20 -2 24 -4 28"], [5, "1985 17840 6 21 -3 24 7 22 22 8 24 1 24 -2 15 -14 3 -30"], [5, "2249 17769 -23 -1 -21 11 -23 8 -15 4"], [5, "2173 17817 23 -1 24 -5 23 -7 11 0"], [5, "2130 17863 23 -1 24 -5 24 -4 23 -4 24 -3 24 -3 21 -1 12 4"], [5, "2204 17781 11 19 4 24 2 24 2 24 1 24 -5 24 -18 5 -16 -8"], [5, "2349 17827 24 -1 23 -7 22 -4"], [5, "2378 17758 11 14 0 24 -1 25 -1 24 0 24 -2 24 -2 24 0 13"], [5, "2386 17827 -8 22 -13 20 -20 24"], [5, "2396 17849 17 15"], [5, "2430 17808 23 -1 24 -5 21 -2"], [5, "2417 17843 8 21 0 24 0 20"], [5, "2426 17846 21 -3 24 -3 24 -2 13 13 -2 24 -2 24 -10 21 -21 -10"], [5, "2450 17814 6 20 -4 24 -16 27"], [5, "2455 17861 21 11 6 9"], [5, "2612 17912 10 16 -8 18 -5 8"], [5, "2773 17805 23 0 24 -5 24 -5 18 1"], [5, "2808 17809 0 20 -13 20 -16 19 -20 16"], [5, "2802 17824 8 22 -1 24 -2 24 1 11"], [5, "2827 17848 20 12 12 16"], [5, "2730 17774 23 18"], [5, "2709 17842 23 -6 15 7 -6 22 8 23 -5 9"], [5, "2705 17910 22 -4 24 -1 23 7 22 9 24 6 23 4 32 -8"], [5, "2976 17765 1 18 -16 19 -6 17 24 -7 19 -2"], [5, "2995 17795 12 24"], [5, "2953 17839 5 22 -3 24 -5 23 -3 12"], [5, "2964 17843 22 -4 11 12 -1 24 -1 24 -5 22 -18 -8"], [5, "2960 17865 21 -2"], [5, "2958 17888 23 -2"], [5, "3066 17778 -9 16 -23 13"], [5, "3024 17769 4 22 -2 24 10 20 24 3 18 -9 0 -15"], [5, "3065 17856 -10 16 -23 11"], [5, "3027 17846 4 21 -3 24 4 24 23 7 24 0 15 -13 1 -21"], [5, "3187 17758 3 19 -13 21 -14 20 -15 18 -18 17"], [5, "3178 17802 23 -8 12 -1"], [5, "3166 17832 24 -4 21 -4"], [5, "3152 17869 24 -3 30 -7"], [5, "3172 17840 7 19 -1 24 -2 23 21 -12 9 -6"], [5, "3253 17758 7 19 -2 25 -4 10"], [5, "3229 17783 11 15"], [5, "3291 17769 -6 18 -11 11"], [5, "3225 17812 7 21 -2 24 -2 32"], [5, "3236 17819 24 -3 23 -4 5 21 -1 24 0 24 -2 10"], [5, "3251 17841 10 19 -4 24 -6 23 -16 18 -28 12"], [5, "3267 17899 18 17 9 17"], [5, "3439 17758 23 17"], [5, "3398 17799 -1 23 -3 18"], [5, "3409 17811 21 -8 24 -5 24 -5 24 -4 3 16 -9 12"], [5, "3425 17835 24 -3 23 -7 12 -1"], [5, "3452 17839 9 18 1 24 5 17"], [5, "3466 17869 22 -7 10 -1"], [5, "3417 17861 3 21 -12 21 -21 23"], [5, "3427 17882 17 15 21 13 21 10 23 8 24 -1 21 -4"], [5, "3621 17780 20 -5 11 10 -13 21 11 20 0 19 -22 -4"], [5, "3606 17773 11 20 0 24 1 24 -1 25 -2 24 -2 28"], [5, "3700 17758 20 14 7 11"], [5, "3659 17819 24 0 23 -5 24 -4 24 -3 24 3"], [5, "3708 17839 23 2 11 15 -6 24 -8 22 -15 17 -21 -17"], [5, "3700 17820 3 20 -10 22 -14 19 -18 17 -22 13"], [5, "3914 17777 11 12 -3 24 -2 25 -2 24 -2 24 -6 17"], [5, "3924 17843 23 -1 28 -3"], [5, "3866 17835 9 19 0 25 3 24"], [5, "3832 17910 24 2 24 -3 24 -1 24 -1 24 -1 24 0 18 5"], [5, "4075 17761 21 12 6 9"], [5, "4036 17827 23 -4 23 -6 -1 18 -4 24 -3 23 13 5 17 -16"], [5, "4127 17770 9 20 3 19"], [5, "4139 17767 22 -2 22 2 -10 21"], [5, "4140 17802 23 -7 17 1"], [5, "4126 17827 24 0 23 -5 12 1"], [5, "4107 17857 23 0 24 -4 24 -3 24 -1 13 4"], [5, "4142 17833 6 20 -8 23 -14 20 -28 14"], [5, "4152 17860 12 20 15 19 20 12 17 5"], [5, "4339 17769 -22 3 -21 12 -14 5"], [5, "4262 17823 24 -2 23 -7 27 -4"], [5, "4300 17786 7 16 0 24 1 24 0 24 0 25 4 17"], [5, "4305 17823 -6 23 -13 21 -21 21"], [5, "4315 17838 19 17"], [5, "4374 17750 -2 19 -16 19 -17 16"], [5, "4373 17777 23 -3 -4 20 -15 19 -19 16 -11 6"], [5, "4355 17795 15 9"], [5, "4399 17824 -16 16 -17 18 -16 11"], [5, "4385 17845 23 -5 6 15 -11 22 -14 19 -18 17 -20 13 -24 9"], [5, "4366 17860 17 15"], [5, "4549 17921 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "331 18275 27 0 27 1 27 1 27 2 27 1 27 1 27 1 10 16 0 28 -1 27 -1 27 -1 27 -1 27 0 27 -5 22 -27 -1 -27 -2 -27 -1 -27 -1 -27 -1 -26 0 -26 -1 -6 -20 1 -27 1 -27 1 -27 1 -27 1 -27 1 -28 1 -18"], [12, "329 18349 27 0 28 1 27 1 28 1 28 1 27 1 27 1 11 1"], [12, "326 18413 27 0 27 0 27 0 28 0 27 0 27 1 28 1 11 0"], [12, "405 18274 0 27 0 27 0 27 0 27 0 28 0 27 0 28 0 11"], [13, "844 18235 1 24 -16 25 -17 25 21 7 13 -3"], [13, "865 18286 -5 25 -20 23 -15 23 28 -4 15 -5"], [13, "791 18397 27 -3 27 -13 21 -10"], [13, "942 18247 -6 20 -23 19 -15 8"], [13, "883 18294 10 25 -2 29 -4 29 10 13 25 -19"], [13, "906 18329 29 -3 28 -10 11 0"], [13, "926 18289 11 23 3 30 8 28 13 26 22 20 14 -20 6 -24"], [13, "1092 18257 29 -3 20 9 -18 29"], [13, "1102 18308 26 -9 13 1"], [13, "1080 18297 6 26 -1 25 29 -5 15 17 -6 29 -9 28 -21 13 -21 -16"], [13, "1232 18265 -5 24 -23 19 -9 5"], [13, "1149 18337 29 -2 30 -5 29 -4 32 4"], [13, "1170 18248 12 19 0 30 -1 29 -2 30 -2 30 -4 29 9 18 30 -24"], [13, "1189 18342 19 21 19 23 22 19 36 8"], [13, "1411 18239 11 26 -1 29 -2 22"], [13, "1370 18273 29 -1 19 1"], [13, "1350 18313 27 0 36 -15"], [13, "1505 18243 -13 18 -25 12"], [13, "1460 18227 4 27 -2 29 13 24 29 4 29 -5 2 -30"], [13, "1403 18332 8 27 -3 29 -6 30 -4 23"], [13, "1414 18338 26 -2 29 -3 7 26 0 30 1 29 -8 28 -23 -10"], [13, "1414 18364 29 -6 11 1"], [13, "1413 18394 29 -5 14 3"], [13, "1666 18248 13 25 7 29"], [13, "1672 18250 29 -4 29 -5 24 7 -7 29 -9 18"], [13, "1684 18277 29 -8 17 -1"], [13, "1688 18298 26 -6 21 -6"], [13, "1698 18298 19 17"], [13, "1613 18335 29 -1 29 -6 30 -4 29 -4 30 -4 29 -4 28 5"], [13, "1664 18349 14 25 4 16"], [13, "1675 18350 29 -2 29 -7 17 14 -13 14"], [13, "1689 18388 27 -7 32 -1"], [13, "1708 18383 9 26 -2 30 -29 -4"], [13, "1664 18402 -13 27 -6 9"], [13, "1742 18401 26 15 16 18"], [13, "1971 18295 29 -2 28 -8 26 -4"], [13, "1962 18237 9 20 -4 30 -4 29 -3 30 19 0 28 -9 29 -6 29 -2 9 21 -5 29 -6 30 -13 25 -34 -14"], [13, "1905 18394 29 -1 29 -7 29 -7 29 -5 21 5"], [13, "2194 18273 29 -1 29 -6 29 -5 30 -4 30 -2 13 4"], [13, "2229 18244 15 22 4 19"], [13, "2301 18227 5 24 -9 27"], [13, "2297 18293 -28 3 -27 11 -12 4"], [13, "2216 18322 25 22"], [13, "2257 18313 16 19"], [13, "2322 18299 -9 22 -17 14"], [13, "2196 18372 29 -2 29 -5 30 -5 29 -4 29 -3 16 4"], [13, "2268 18343 8 22 0 29 0 30 4 34"], [13, "2270 18371 -17 24 -21 21 -24 17 -15 6"], [13, "2284 18369 20 22 23 19 25 14 38 4"], [13, "2499 18256 28 25"], [13, "2572 18243 -1 22 -24 28"], [13, "2479 18305 15 23 8 29 3 11"], [13, "2492 18304 27 -3 30 -5 27 -6 19 15 -10 28 -4 18"], [13, "2515 18332 29 -6 27 -3"], [13, "2506 18359 29 -6 29 -4 11 -4"], [13, "2444 18401 29 0 30 -6 29 -4 30 -4 30 -3 29 -3 22 5"], [13, "2532 18302 12 10 0 30 1 30 0 29 0 30 0 32"], [5, "793 18662 24 0 24 -4 24 -2 24 -3 23 -3 24 -2 17 5"], [5, "862 18609 8 21 -6 23 -11 22 -12 21 -14 19 -17 17 -19 16 -16 9"], [5, "842 18707 2 24 3 24 2 11"], [5, "852 18714 22 -6 24 -6 19 8 -6 23 -8 10"], [5, "851 18756 21 -6 24 -4 17 2"], [5, "1074 18619 11 12 1 24 0 24 0 24 0 24 -5 28"], [5, "1092 18686 23 -6 27 -4"], [5, "1008 18763 23 3 24 -3 24 -3 25 -2 24 -2 24 -1 25 7"], [5, "1309 18602 -4 21 -17 17 -24 14"], [5, "1305 18633 24 -4 17 6 -15 19 -11 11"], [5, "1269 18669 9 19 -2 25 -5 23 -11 22 -22 19"], [5, "1288 18669 22 -1 21 -4 24 -5 18 7 -1 24 -1 24 0 24 -1 24 -17 7 -13 -5"], [5, "1292 18699 24 0 29 -4"], [5, "1288 18727 24 1 24 -4 14 -1"], [5, "1314 18674 8 15 -1 24 -1 24 -2 24 0 9"], [5, "1480 18623 24 1 24 -3 24 -2 24 -1 25 0 13 4"], [5, "1509 18603 10 20 2 16"], [5, "1573 18593 3 20 -10 22"], [5, "1562 18648 -22 0 -23 8 -12 2"], [5, "1494 18671 19 20"], [5, "1534 18662 12 17"], [5, "1583 18656 -8 17 -16 11"], [5, "1477 18710 23 1 24 -3 24 -1 24 -1 24 -1 15 4"], [5, "1537 18688 5 18 -2 24 -2 24 0 29"], [5, "1533 18710 -16 18 -18 16 -21 11 -14 5"], [5, "1546 18714 14 20 18 16 19 14 32 7"], [5, "1720 18618 24 21"], [5, "1783 18605 0 18 -19 24"], [5, "1708 18654 13 18 7 23 3 11"], [5, "1720 18660 22 -3 23 -5 23 -5 19 9 -8 23 -5 18"], [5, "1738 18680 23 -5 23 -4"], [5, "1733 18702 23 -6 24 -4 10 -4"], [5, "1680 18739 23 -1 24 -5 24 -4 24 -3 24 -3 24 -3 22 4"], [5, "1750 18655 11 8 1 24 1 25 1 24 1 24 1 30"], [5, "1948 18643 24 1 24 -4 24 -4 15 -1"], [5, "1983 18591 10 18 -1 24 -2 24 -6 21"], [5, "1947 18684 25 0 23 -5 18 6 -10 22 -13 21 -18 15 -22 11 -24 5 -11 1"], [5, "1952 18698 20 13 17 17 18 16 19 15 22 9 24 1 14 1"], [5, "2136 18659 24 -3 31 -7"], [5, "2154 18604 11 17 1 24 1 24 2 24 2 25 1 24 -16 3 -8 -5"], [5, "2121 18719 20 -6 19 -15 19 -15"], [5, "2205 18641 23 -3 23 -7 12 -2"], [5, "2224 18592 11 18 1 24 -3 28"], [5, "2190 18674 23 -2 24 -5 24 -5 30 1"], [5, "2194 18706 24 -2 23 -6 24 -5 25 0"], [5, "2245 18674 11 17 2 24 1 25 -1 22 -26 -10"], [5, "2209 18715 15 14"], [5, "2420 18598 20 13 7 10"], [5, "2361 18662 24 0 24 -5 24 -4 23 -4 24 -3 24 -1 9 3"], [5, "2436 18677 23 4 12 16 -6 23 -8 23 -16 8 -21 -11"], [5, "2429 18657 0 18 -12 22 -14 19 -17 17 -25 16"], [5, "2573 18658 24 -3 23 -7 20 -3"], [5, "2601 18587 11 13 0 24 0 25 -1 24 -1 24 -1 24 -2 24 0 19"], [5, "2609 18659 -7 22 -14 21 -14 19 -10 10"], [5, "2619 18673 18 14"], [5, "2670 18587 3 21 -11 21 -13 21 -7 8"], [5, "2668 18630 24 -6 11 10 -13 21 -15 19 -17 18 -18 16 -13 9"], [5, "2658 18648 16 12 20 14 21 12 23 6 23 0"], [5, "2651 18711 10 20 4 27"], [5, "2659 18710 22 -2 23 -4 6 19 -10 14"], [5, "2666 18753 22 -6 27 0"], [5, "2837 18743 11 16 -8 18 -5 7"], [5, "2998 18591 9 17 0 24 -4 19"], [5, "3016 18627 23 -7 15 0"], [5, "2974 18657 10 20 4 24"], [5, "2985 18657 22 -1 24 -5 16 11 -10 17"], [5, "2993 18695 20 -6 24 -3 14 2"], [5, "2962 18716 -10 22 -8 15"], [5, "2986 18719 11 23"], [5, "3017 18713 13 25"], [5, "3049 18709 18 17 13 21"], [5, "3173 18615 22 -5 4 15 -4 22 9 21 -23 -1"], [5, "3156 18609 10 20 0 24 0 25 -1 24 -3 24 -2 29"], [5, "3220 18635 24 1 23 -6 28 -3"], [5, "3251 18585 4 20 -8 23 -8 22 -10 22 2 14 24 -3 24 -3 20 1"], [5, "3201 18725 24 0 24 -3 24 -3 24 -2 28 4"], [5, "3253 18656 6 16 -1 24 0 24 -1 24 2 31"], [5, "3407 18740 11 16 -8 18 -5 7"], [5, "3499 18650 24 -1 23 -7 13 0"], [5, "3535 18591 10 12 -1 24 -2 24 -2 24 -1 24 -2 24 -3 24 -1 10"], [5, "3537 18654 -8 23 -14 20 -16 18 -7 6"], [5, "3544 18674 14 17"], [5, "3577 18629 24 1 24 -5 23 -5 10 0"], [5, "3587 18606 8 21 -3 26"], [5, "3622 18596 6 20 -4 24 -6 14"], [5, "3558 18662 24 -1 24 -4 24 -3 24 -3 22 3"], [5, "3574 18681 8 22 3 24"], [5, "3577 18678 21 -1 24 -4 23 3 -6 23 -7 21"], [5, "3593 18702 24 -4 13 0"], [5, "3603 18666 6 20 -5 30"], [5, "3586 18721 23 -4 22 -4"], [5, "3594 18739 -20 12 -24 13"], [5, "3624 18733 19 14 12 19"], [5, "3755 18602 1 19 -13 21 -13 20 18 5 9 -3"], [5, "3772 18635 -4 20 -15 18 -15 19 19 2 18 -7"], [5, "3723 18735 21 -4 21 -12 18 -11"], [5, "3787 18654 24 -3 23 -8 8 1"], [5, "3782 18684 24 -2 23 -7 27 -3"], [5, "3797 18601 13 17 2 24 4 24 6 24 8 22 12 22 15 19 17 -1 6 -30"], [5, "3850 18683 -4 22 -16 19 -19 14 -24 10"], [5, "3832 18607 21 18"], [5, "3976 18739 10 17 -8 18 -5 7"], [5, "4136 18593 23 16"], [5, "4093 18631 -4 23 -3 16"], [5, "4105 18636 18 0 23 -5 24 -5 24 -4 16 10 -14 18"], [5, "4123 18656 -2 19 -22 24"], [5, "4168 18653 21 11 7 8"], [5, "4115 18699 24 0 24 -5 24 -4"], [5, "4144 18707 7 21 -5 11"], [5, "4087 18749 24 0 24 -4 24 -3 24 -2 24 -2 20 4"], [5, "4364 18609 4 19 -13 20 -14 17"], [5, "4316 18666 13 18 5 24 5 24 7 23"], [5, "4323 18668 24 1 23 -5 24 -4 24 -6 15 11 -1 24 -1 24 -2 24 -5 23"], [5, "4338 18705 20 -1 23 -5 23 -1"], [5, "4346 18740 19 0 24 -3 26 -2"], [5, "4584 18650 23 -1 24 -6 16 -1"], [5, "4578 18605 5 17 -5 24 -5 24 -2 23 21 -7 24 -5 24 -4 19 7 -5 24 -6 23 -9 23 -19 -2 -9 -7"], [5, "4532 18723 23 0 24 -4 24 -4 24 -2 9 3"], [5, "4789 18628 24 1 24 -5 24 -4 13 -1"], [5, "4791 18677 24 -2 24 -4 29 0"], [5, "4750 18733 23 2 24 -4 24 -3 24 -3 24 -2 24 -2 22 2 8 3"], [5, "5031 18625 -22 5 -20 13 -26 11"], [5, "4958 18683 24 -3 23 -7 21 -3"], [5, "4993 18639 7 15 -1 24 -1 24 -2 25 -2 24 3 17"], [5, "4995 18680 -9 21 -14 20 -21 25"], [5, "5006 18697 17 13"], [5, "5031 18667 9 20 6 28"], [5, "5043 18665 18 -1 24 -5 24 -5 6 19 -9 14"], [5, "5049 18708 20 -6 24 -4 23 0"], [5, "5066 18608 13 16 -2 24 -1 24 0 24 0 24 -1 24 0 25 0 12"], [5, "5265 18603 23 16"], [5, "5241 18640 23 0 24 -6 23 -6 19 -3"], [5, "5225 18632 7 20 -2 25 -5 24 -8 23 -11 21 -16 22"], [5, "5312 18659 -22 4 -28 16"], [5, "5249 18676 9 20 0 24 -3 24 21 -7 14 -9"], [5, "5271 18702 23 -3 23 -9 19 -4"], [5, "5284 18674 12 17 8 23 12 21 16 18 22 10 6 -31"], [5, "5282 18741 18 18"], [5, "5487 18594 -2 20 -17 17 -18 16 -11 7"], [5, "5478 18627 24 -3 13 8 -14 19 -11 11"], [5, "5449 18670 22 0 24 -5 24 -6 18 9 -14 28"], [5, "5483 18674 4 22 -6 9"], [5, "5447 18719 16 -5 24 -4 24 -4 24 0"], [5, "5435 18666 8 21 -3 24 1 24 7 23 21 11 24 3 24 1 24 -2 24 -6 7 -19 0 -26"], [5, "5688 18766 -10 17 -19 1 -10 -16 7 -18 19 -2 13 21"], [12, "324 19146 27 -2 27 -1 27 -2 27 -1 28 -2 27 -1 27 -2 12 -1"], [12, "331 19220 27 -1 27 -1 27 -1 27 0 27 -1 27 -1 27 -1 11 -1"], [12, "331 19293 27 -1 27 -2 27 -1 27 -1 28 0 27 -1 27 -1 11 0"], [13, "833 19075 3 26 -15 25 -15 15"], [13, "844 19103 28 -7 18 -3"], [13, "849 19117 18 16"], [13, "908 19061 3 26 -16 24 -8 9"], [13, "917 19092 29 -5 28 -7"], [13, "923 19107 25 18"], [13, "922 19143 -28 2 -26 13 -33 11"], [13, "829 19188 29 -1 29 -7 29 -9 16 -2"], [13, "805 19231 29 -3 29 -7 28 -7 30 -6 29 -5 24 3"], [13, "868 19163 12 23 -1 29 2 30 17 23 29 5 29 -2 30 -6 14 -19 -2 -29"], [13, "1116 19079 25 16 7 10"], [13, "1072 19162 28 -4 28 -7 -1 21 -5 29 -5 30 15 9 22 -15"], [13, "1182 19117 29 -3 29 -7 6 23 -17 26"], [13, "1194 19177 25 -10 31 -2"], [13, "1175 19163 7 23 -3 30 1 29 21 18 30 2 29 -3 20 -15 2 -29"], [13, "1370 19116 11 26 0 30 -1 29 -4 30 -3 29"], [13, "1386 19120 21 2 29 -5 29 -5 29 -5 18 4 3 29 2 30 1 30 1 29 -1 30 -24 0 -14 -6"], [13, "1427 19054 15 21 -2 30 -4 30 -7 28 -16 26 -25 18"], [13, "1440 19157 19 17 24 28"], [13, "1721 19059 10 25 -7 19"], [13, "1674 19079 6 27 16 11 29 -7 29 -3 23 -5"], [13, "1788 19070 1 27 -7 25"], [13, "1615 19193 27 1 29 -6 29 -6 23 0"], [13, "1644 19146 11 26 0 29 -1 30 3 40"], [13, "1699 19138 7 24 -1 30 0 30 0 29 -5 27"], [13, "1664 19225 27 -5"], [13, "1666 19266 29 -7"], [13, "1751 19134 4 24 -12 28 -13 18"], [13, "1748 19179 28 -9 27 3 -18 25"], [13, "1753 19197 6 26 -11 27 -21 20 -14 8"], [13, "1766 19228 16 25 21 21 36 9"], [13, "1897 19103 28 -4 28 -7 -15 32"], [13, "1923 19120 24 18"], [13, "1878 19162 28 -4 29 -8 29 -6 -3 27"], [13, "1930 19160 10 20 2 30 2 29 -13 17 -19 -8"], [13, "1979 19089 29 -3 29 -7 38 -1"], [13, "2015 19096 -7 32"], [13, "1993 19124 11 26 1 30 1 36"], [13, "2005 19131 29 -5 27 -2 4 28 4 30 2 36"], [13, "2015 19146 15 20 1 30 -3 29 -14 27 -34 20"], [13, "2049 19227 23 18 13 19"], [13, "2212 19106 10 26 5 27"], [13, "2240 19082 11 21 1 30 1 22"], [13, "2296 19071 3 25 -13 27 -13 17"], [13, "2296 19115 29 -5 31 -6"], [13, "2309 19132 25 20"], [13, "2239 19167 8 26 -2 39"], [13, "2251 19170 27 -2 28 -7 9 25 -1 30 -3 23"], [13, "2266 19192 8 23 -6 29 -15 26 -26 14 -17 3"], [13, "2276 19222 7 27 3 29 27 9 30 -2 17 -17 0 -27"], [6, "2625 19041 25 0 25 1 25 0 25 -1 25 0 25 0 25 1 23 7 21 13 16 19 10 22 4 24 -1 25 -1 26 -1 25 -1 25 -1 25 -4 25 -9 23 -16 19 -20 15 -23 8 -25 2 -25 -1 -25 -1 -24 -1 -25 -1 -24 -1 -24 -1 -24 -3 -23 -8 -19 -14 -15 -19 -9 -22 -3 -24 0 -24 0 -24 1 -24 -1 -25 0 -24 4 -25 10 -22 15 -19 20 -15 24 -8 25 -3 26 -2 25 -1 26 -1 19 0"], [7, "2642 19071 24 17"], [7, "2614 19112 25 -2 26 -6 22 -4"], [7, "2619 19124 13 16"], [7, "2667 19115 -4 24 -8 10"], [7, "2584 19165 25 -1 25 -7 26 -6 24 -3"], [7, "2601 19193 25 -3 25 -7 35 -5"], [7, "2644 19163 8 19 0 27 -1 26 -25 -4"], [7, "2614 19208 -10 33"], [7, "2656 19200 19 13"], [7, "2744 19085 -7 18 -25 14"], [7, "2697 19119 9 22 0 26 -4 26 -8 25 -12 24 -6 7"], [7, "2712 19157 22 -7 26 -6 24 0"], [7, "2737 19156 10 12 1 27 -1 26 0 27 -1 28"], [8, "2902 19026 22 -21 21 -21 7 -8"], [8, "2922 19096 29 -9 31 -11"], [5, "808 19481 24 2 24 -3 23 -4 32 -3"], [5, "854 19431 7 18 -11 22 -11 22 -12 20 -15 20 -17 16 -20 15 -11 6"], [5, "810 19514 8 22 -1 24 -2 24 0 21"], [5, "846 19540 24 0 24 -4 24 -2"], [5, "871 19501 10 17 -1 24 -1 24 -5 15"], [5, "834 19586 24 1 24 -1 24 -2 24 0 11 5"], [5, "1044 19445 1 21 -12 21 -12 11"], [5, "1051 19465 24 -5 14 -1"], [5, "1057 19476 15 13"], [5, "1107 19434 2 21 -13 19 -6 7"], [5, "1109 19457 24 -4 22 -5"], [5, "1114 19472 20 15"], [5, "1119 19499 -23 2 -22 10 -25 8"], [5, "1042 19534 24 -1 23 -5 23 -6 12 -1"], [5, "1019 19568 24 -2 23 -6 24 -5 24 -5 24 -3 17 3"], [5, "1068 19513 10 19 -2 24 2 24 14 18 24 3 24 -1 24 -5 8 -18 0 -19"], [5, "1271 19438 21 11 7 10"], [5, "1234 19513 23 -5 22 -7 2 16 -2 24 -2 24 9 13 21 -16"], [5, "1323 19471 24 -4 23 -7 9 16 -13 25"], [5, "1335 19517 20 -9 27 -3"], [5, "1318 19509 8 19 -2 24 3 24 15 16 24 1 24 -2 22 -10 0 -30"], [5, "1476 19494 11 18 7 24 4 16"], [5, "1487 19494 21 0 24 -4 24 -2 24 -2 12 13 -14 27"], [5, "1500 19544 17 -4 24 -3 24 -2 29 1"], [5, "1524 19450 13 16 -1 24 0 24 0 24 0 25 0 24 0 24 0 11"], [5, "1694 19488 24 -2 23 -8 11 -1"], [5, "1718 19449 5 21 -8 23 -8 23 -7 23 23 -4 25 -5"], [5, "1726 19508 7 20 0 25 -1 24 -1 24 3 17"], [5, "1683 19574 22 -2 21 -10 25 -12"], [5, "1786 19444 2 21 -11 21 -13 21 -11 12"], [5, "1796 19467 17 17 19 15 24 4 13 2"], [5, "1774 19511 23 -4 15 -2"], [5, "1756 19535 5 22 -2 24 -3 21"], [5, "1766 19539 22 -5 3 20 1 24 -3 24 -17 -6"], [5, "1764 19562 15 -4"], [5, "1763 19577 15 -4"], [5, "1806 19535 5 22 1 17"], [5, "1823 19517 8 18 1 24 1 24 1 24 -25 -4"], [5, "1993 19502 -7 22 -15 19 -17 17 -19 15 -22 12"], [5, "1960 19462 21 11 14 20 11 22 11 21 14 20 15 19 21 9 24 8"], [5, "2150 19505 24 -2 23 -4 -2 23 -7 24 -11 21 -17 17 -20 7"], [5, "2155 19522 18 16 18 16 20 25"], [5, "2213 19490 23 -2 23 -7 8 15 -4 24 -8 23 -12 21 -18 16 -13 8"], [5, "2216 19517 17 14 15 18 16 19 17 17 23 7 18 2"], [5, "2381 19451 1 20 -11 22 -14 20 -19 22"], [5, "2379 19493 27 -7"], [5, "2365 19519 23 -5 14 -2"], [5, "2350 19549 23 -4 25 -6"], [5, "2368 19524 8 20 -2 24 2 20 20 -14"], [5, "2439 19489 24 -1 24 -6 11 0"], [5, "2465 19453 3 21 -8 23 -9 22 3 14 24 -5 25 0"], [5, "2430 19558 23 -1 24 -3 24 -2 12 4"], [5, "2470 19504 6 18 -1 24 -2 24 -1 17"], [5, "2414 19473 13 16"], [5, "2397 19528 23 -3 -5 22 6 22 -2 8"], [5, "2401 19576 24 3 22 11 21 11 24 4 27 -3"], [5, "2667 19436 7 21 -6 15"], [5, "2627 19453 5 22 13 7 23 -6 24 -3 18 -5"], [5, "2720 19443 1 22 -6 20"], [5, "2579 19546 22 0 24 -5 24 -6 18 -1"], [5, "2604 19505 9 21 0 24 -2 24 2 31"], [5, "2650 19500 5 20 -1 24 -1 24 -1 24 -4 20"], [5, "2617 19570 22 -5"], [5, "2619 19604 23 -7"], [5, "2687 19490 2 20 -10 22 -11 15"], [5, "2691 19530 23 -7 22 1 -16 21"], [5, "2693 19546 4 21 -9 22 -18 16 -11 7"], [5, "2701 19569 13 20 18 17 27 5"], [5, "2882 19511 -5 23 -14 19 -16 18 -18 17 -22 14"], [5, "2850 19475 22 10 14 19 12 21 13 21 15 19 16 18 22 6 23 7"], [5, "3080 19467 23 2 24 -3 24 -2 19 -1"], [5, "3076 19497 11 20 2 24 4 19"], [5, "3091 19500 19 1 24 -3 23 -2 9 17 -7 23 -5 21"], [5, "3099 19527 24 -3 19 0"], [5, "3118 19500 7 20 -5 24"], [5, "3094 19557 24 -4 25 -5"], [5, "3050 19531 10 21 -2 24 9 15 24 -6 24 -3 24 -3 24 -1 13 -3"], [5, "3181 19531 8 18 -4 24 -3 24 -3 13"], [5, "3261 19507 23 -3 23 -8 20 -3"], [5, "3284 19437 11 15 2 24 1 24 0 24 1 24 0 25 1 31"], [5, "3292 19507 -6 22 -10 22 -13 20 -8 11"], [5, "3306 19518 17 12"], [5, "3392 19451 -21 6 -23 17"], [5, "3332 19470 9 20 -1 25 -3 23 -6 24 -16 26"], [5, "3351 19511 23 -7 20 1 -4 24 -9 23 -15 18 -26 13"], [5, "3348 19525 17 17 15 19 19 15 23 6 10 1"], [5, "3529 19439 21 13 5 7"], [5, "3489 19501 19 0 23 -5 24 -5 24 -5 25 0"], [5, "3553 19496 9 20 -6 24 -11 21 -18 16 -22 9 -25 5"], [5, "3510 19524 20 12 18 17 17 17 19 15 21 12 24 2 23 2"], [5, "3745 19431 4 20 -12 21 -13 21 -15 18 -10 10"], [5, "3739 19485 1 24 0 24 -2 24 0 30"], [5, "3777 19462 0 21 -17 20"], [5, "3781 19485 24 -3 24 -6 19 -2"], [5, "3754 19524 24 0 24 -4 24 -4 24 -2 29 2"], [5, "3800 19427 14 15 -2 24 -1 24 0 24 0 25 0 24 0 24 0 16"], [5, "3952 19463 19 -10 22 0 0 21 -4 32"], [5, "3955 19486 23 -7"], [5, "3956 19511 28 -12"], [5, "3935 19456 10 21 2 24 1 24 -1 24 12 7 20 -14 8 -4"], [5, "3981 19517 18 16 6 11"], [5, "4035 19467 21 -3 20 -3 1 24 -2 25 -14 14 -13 -5"], [5, "4017 19471 10 9 2 24 1 24 1 24 1 24 1 24 0 11"], [5, "4152 19457 22 3 24 -4 24 -3 24 -3 24 -3 25 -2 26 6"], [5, "4177 19488 10 20 5 25"], [5, "4188 19488 23 -2 19 6 -11 22"], [5, "4195 19526 23 -6 15 1"], [5, "4255 19458 9 13 1 24 0 25 0 24 0 24 -2 24 -20 -5 -10 -6"], [5, "4384 19467 22 -4 23 -5 -12 26"], [5, "4396 19478 20 14"], [5, "4366 19514 23 -4 24 -7 23 -5 -2 22"], [5, "4407 19514 8 17 2 24 2 24 -10 14 -17 -8"], [5, "4448 19455 24 -3 23 -6 31 0"], [5, "4477 19456 -5 26"], [5, "4454 19488 10 21 1 24 1 30"], [5, "4467 19489 23 -5 23 -1 3 24 3 24 2 30"], [5, "4476 19501 13 17 0 24 -2 24 -11 21 -20 14 -8 3"], [5, "4504 19568 20 14 10 16"], [5, "4618 19458 10 21 6 24"], [5, "4644 19440 10 16 3 24 1 21"], [5, "4689 19431 4 21 -9 22 -11 16"], [5, "4693 19468 24 -5 27 -6"], [5, "4700 19476 22 16"], [5, "4641 19514 9 21 -2 24 1 11"], [5, "4655 19514 21 -2 23 -8 10 19 0 24 -1 23"], [5, "4669 19531 9 19 -3 24 -11 22 -19 14 -18 4"], [5, "4683 19557 8 21 2 24 21 8 24 -1 19 -11 -2 -28"], [5, "4851 19432 0 21 -11 21 -12 21 26 1"], [5, "4866 19470 -3 21 -14 19 -14 19 18 1 15 -7"], [5, "4818 19569 22 -4 21 -12 14 -9"], [5, "4917 19429 23 16"], [5, "4895 19462 -4 22 -2 10"], [5, "4899 19465 21 -1 24 -5 23 0 -10 22"], [5, "4900 19487 -2 21 -14 20 -7 5"], [5, "4893 19524 4 23 -1 25 -1 26"], [5, "4922 19507 23 -2 24 -6 9 0"], [5, "4944 19514 -15 18"], [5, "4919 19530 6 22 -1 24 1 14"], [5, "4923 19534 23 -3 22 -1 1 24 0 24 -3 21"], [5, "4929 19559 31 -6"], [5, "4926 19584 23 -6 13 -1"], [5, "5041 19494 8 22 4 24 3 17"], [5, "5052 19500 22 -8 23 -2 6 19 -4 24 -2 16"], [5, "5058 19522 32 -4"], [5, "5068 19499 7 22 -3 22"], [5, "5061 19550 22 -7 8 -3"], [5, "5140 19441 3 20 -11 22 -19 24"], [5, "5142 19480 23 -7 7 13 -13 20 -14 19 -17 18 -17 17 -26 18"], [5, "5131 19495 17 18 18 16 19 14 22 9 21 3"], [5, "5117 19564 10 19 5 27"], [5, "5128 19563 21 -1 24 -2 0 21 -7 8"], [5, "5135 19595 22 -1 24 1"], [5, "5303 19444 8 22 -1 25 -1 24 -2 24 -4 24 -1 24"], [5, "5318 19446 23 1 24 -3 24 -2 24 -1 10 13 -1 24 -1 24 1 25 1 24 0 22 -1 23"], [5, "5352 19457 -5 21 -16 18 -8 6"], [5, "5352 19479 24 -5 -1 16 -15 19 -20 14 -23 7"], [5, "5345 19487 18 14 20 14 29 6"], [5, "5361 19521 14 12"], [5, "5351 19540 19 21"], [5, "5313 19577 16 -4 24 -1 24 0 25 0 9 3"], [5, "5549 19598 -10 17 -19 1 -10 -16 7 -18 19 -2 13 20"], [14, "274 15768 31 2 30 1 31 0 30 0 30 0 29 0 30 0 29 0 29 1 30 1 30 1 30 2 30 2 31 2 31 1 31 1 32 1 32 0 32 -1 32 -1 32 -2 31 -2 31 -2 31 -2 30 -2 30 -1 30 -1 29 -1 29 0 29 1 29 0 29 0 30 0 29 -1 30 0 30 -1 31 -2 30 -1 30 -1 30 0 30 0 29 0 29 1 29 2 28 2 28 3 28 2 29 2 28 2 29 1 29 1 29 0 30 0 31 -1 31 0 31 -1 31 0 32 -1 31 0 31 1 32 0 30 1 31 0 30 1 30 -1 30 -1 30 -1 30 -2 30 -2 31 -2 30 -3 31 -2 31 -2 32 -1 31 0 32 0 31 1 31 1 30 2 31 1 29 1 30 1 29 0 28 1 28 0 28 -1 29 0 28 0 28 1 29 1 29 1 30 2 29 2 31 2 30 2 30 1 30 1 30 1 30 0 30 -1 29 -1 30 -2 29 -2 29 -2 29 -2 29 -1 30 -1 30 -1 31 0 30 0 32 0 31 1 32 -1 32 0 32 -1 32 -1 32 -2 31 -1 31 -2 31 -1 30 0 30 0 29 0 30 2 29 1 29 3 30 2 29 2 30 2 30 2 31 1 30 1 30 0 31 0 30 -1 30 0 29 -1 29 0 29 0 29 1 28 1 28 1 28 0 28 1 28 0 29 0 29 -1 30 -2 30 -2 30 -2 31 -3 31 -2 32 -2 31 -2 31 -1 31 0 31 0 30 1 30 1 30 1 30 1 30 1 30 0 30 0 31 0 30 0 31 0 31 0 32 0 32 0 31 1 32 2 31 2 31 2 31 2 30 2 30 2 29 1 29 1 28 0 28 -1 29 -1 28 -2 29 -2 28 -1 30 -2 29 -1 30 -1 29 5 30 5 27 12 27 14 22 20 21 21 15 24 13 26 7 27 3 28 1 28 -1 28 -1 29 -1 29 0 30 0 31 1 31 1 32 1 32 2 32 2 32 2 32 2 32 1 31 2 30 1 30 1 30 0 30 0 30 0 30 0 30 -1 30 0 31 -1 31 0 32 0 31 1 30 0 30 1 30 1 29 0 28 1 28 0 28 -1 27 0 28 -1 28 -2 29 -2 29 -2 29 -2 31 -2 30 -2 31 -1 31 -1 30 -1 31 0 30 0 30 0 29 1 30 1 29 1 30 1 30 1 31 0 31 1 32 0 32 0 32 -1 33 0 32 0 32 0 31 0 30 1 30 1 29 1 29 2 29 2 29 1 28 2 29 2 29 1 30 1 30 1 30 0 30 -1 30 0 30 -2 29 -1 29 -2 29 -1 28 -1 28 -1 28 -1 28 -1 29 0 29 0 30 0 31 0 31 0 32 0 32 -1 32 0 32 -1 31 -1 31 -2 31 -1 30 -1 30 -2 30 -1 30 -1 30 0 30 0 31 1 31 1 31 2 32 1 31 2 31 2 31 2 30 1 30 2 29 1 28 0 28 0 27 0 28 0 28 0 28 0 29 -1 29 1 30 0 30 1 30 0 31 1 31 -3 29 -4 30 -10 27 -14 26 -18 23 -22 20 -25 16 -28 14 -30 9 -31 6 -32 4 -32 2 -32 2 -32 2 -31 3 -31 2 -31 2 -30 1 -30 0 -29 0 -30 0 -29 -1 -29 -2 -30 -1 -30 -1 -30 0 -30 -1 -30 0 -30 0 -31 1 -30 0 -30 0 -30 -1 -30 0 -29 -2 -29 -2 -28 -2 -28 -2 -28 -2 -28 -2 -28 -1 -29 -1 -28 0 -30 1 -29 1 -30 2 -31 1 -30 2 -31 2 -32 1 -31 1 -31 0 -31 0 -31 0 -30 0 -30 0 -30 1 -30 0 -30 1 -30 2 -30 1 -31 2 -30 2 -31 1 -31 1 -32 0 -32 -1 -31 -1 -32 -2 -31 -2 -31 -2 -31 -2 -30 -2 -30 -2 -29 -1 -29 0 -29 -1 -28 1 -28 0 -29 0 -28 0 -29 0 -29 0 -29 -1 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 1 -30 2 -29 2 -29 2 -29 3 -28 2 -29 2 -29 2 -29 1 -30 0 -30 0 -31 -1 -31 0 -31 -1 -32 -1 -32 -1 -32 0 -32 0 -31 1 -32 0 -31 0 -31 1 -30 0 -30 -1 -30 -1 -30 -2 -29 -2 -30 -2 -30 -2 -30 -3 -30 -1 -30 -2 -31 0 -30 0 -31 0 -31 1 -30 2 -30 1 -30 2 -29 1 -29 1 -29 0 -28 1 -28 0 -28 -1 -28 0 -28 1 -28 0 -29 1 -29 1 -30 2 -30 2 -31 2 -30 2 -31 1 -31 1 -31 0 -31 -1 -30 -1 -31 -1 -30 -2 -30 -2 -29 -2 -30 -2 -30 -1 -30 -1 -30 -1 -31 0 -31 0 -31 0 -32 1 -32 -1 -31 0 -32 -1 -32 -1 -31 -1 -31 -2 -31 -1 -30 -1 -30 0 -29 1 -29 1 -28 1 -29 2 -28 2 -29 3 -29 2 -29 2 -30 1 -29 1 -30 1 -30 0 -30 -1 -30 0 -30 -1 -30 0 -29 -1 -29 1 -29 0 -29 1 -28 0 -29 1 -29 0 -28 0 -30 -1 -29 -1 -31 -2 -30 -2 -31 -4 -31 -7 -31 -10 -28 -15 -28 -17 -23 -22 -21 -22 -15 -26 -14 -26 -5 -29 -5 -28 0 -29 0 -29 0 -29 1 -30 0 -30 0 -31 -1 -30 0 -30 -1 -29 -1 -30 -1 -29 -1 -28 -1 -28 0 -28 0 -28 0 -28 1 -28 1 -30 2 -29 2 -31 2 -31 2 -32 2 -31 2 -32 1 -32 1 -31 0 -31 1 -31 -1 -30 0 -30 -1 -30 0 -30 -1 -30 0 -31 -1 -31 0 -31 0 -31 1 -32 0 -32 1 -31 0 -31 0 -30 0 -30 0 -29 -1 -28 -1 -28 -2 -28 -2 -27 -2 -28 -2 -29 -2 -28 -1 -30 -2 -29 -1 -30 0 -31 0 -30 0 -30 1 -30 1 -30 1 -30 2 -29 1 -29 1 -29 0 -29 1 -30 0 -30 0 -31 0 -31 0 -32 0 -32 0 -33 0 -32 1 -32 1 -32 1 -31 2 -31 1 -30 2 -29 2 -30 1 -29 1 -29 1 -29 0 -29 0 -30 -1 -31 -1 -30 -2 -30 -1 -31 -2 -29 -1 -30 -2 -29 -1 -29 -1 -28 -1 -28 0 -27 0 -28 0 -28 0 -29 0 -29 0 -30 0 -30 -1 -31 0 -32 -1 -31 -2 -32 -1 -31 -1 -31 -1 -31 -1 -31 0 -30 0 -29 0 -30 1 -30 2 -31 1 -31 2 -31 2 -31 2 -32 2 -32 2 -32 1 -31 0 -31 1 -30 1 -30 5 -28 5 -28 14 -25 13 -24 21 -19 21 -19 27 -13 27 -12 30 -5 31 -5 30 -2 31 -2 30 -1 16 -1"], [9, "470 20519 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "412 20367 0 31 1 30 0 31 0 30 1 30 0 17"], [10, "336 20467 21 22 21 22 22 22 24 -12 22 -21 22 -21 11 -10"], [10, "292 20608 31 0 31 0 31 0 32 1 31 0 31 1 32 1 12 0"], [11, "720 20635 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "902 20371 35 -14 39 -9 8 30 -12 9"], [3, "892 20407 34 -8 39 -7 21 1"], [3, "874 20350 10 36 -1 39 22 28 39 4 40 -5 27 -21 -3 -29"], [3, "810 20518 38 4 39 -7 39 -5 39 -5 39 -4 40 -4 31 9"], [3, "968 20473 17 30 1 39 0 40 -17 27 -34 -16"], [3, "882 20532 30 32"], [3, "1234 20409 9 35 3 36 38 -11 39 -8 39 -6 31 -8"], [3, "1405 20392 7 34 -14 51"], [3, "1304 20331 22 18 -2 39 -3 39 -2 40 -2 40 -3 39 -10 18"], [3, "1228 20516 16 34 -7 39 36 -4 39 -8 39 -6 48 -2"], [3, "1396 20517 15 33 1 39 0 26"], [3, "1587 20570 17 26 -13 29 -8 13"], [3, "1846 20337 0 33 -23 32 -27 29 -21 17"], [3, "1839 20384 37 -12 39 -4 -12 32 -20 34 -26 30 -30 26 -33 22 -43 15"], [3, "1834 20416 35 17 32 23 34 22 36 16 38 0 33 -5"], [3, "1803 20523 20 29 6 39 9 30"], [3, "1820 20518 37 -3 39 -8 38 -4 13 27 -6 39 -20 30"], [3, "1842 20566 39 -8 34 -2"], [3, "1866 20518 11 35 -4 39"], [3, "1839 20608 35 -8 44 -7"], [3, "2158 20339 7 33 -21 33 -23 32 -27 30 -18 14"], [3, "2133 20439 7 38 -2 40 -4 40 0 39"], [3, "2210 20376 3 34 -18 36 -32 34"], [3, "2241 20334 29 23 21 33 22 33 29 26 39 10 23 5"], [3, "2193 20489 36 0 38 -8 39 -8 9 28 -5 39 -10 38 -28 16 -24 -19"], [3, "2227 20498 2 33 -21 33 -24 31 -15 11"], [3, "2568 20409 37 -2 38 -10 31 -3"], [3, "2556 20338 10 28 -5 40 -6 39 -4 40 31 -6 38 -10 40 -6 38 0 -1 38 -8 39 -9 38 -26 19 -30 -20"], [3, "2489 20532 39 0 39 -8 39 -7 39 -4 22 7"], [3, "2871 20364 16 33 2 40 -1 40 -3 39 -3 40 -5 51"], [3, "2896 20370 27 3 39 -8 38 -8 39 -7 26 15 1 39 2 40 3 39 2 40 2 39 -3 39 -33 1 -22 -9"], [3, "2928 20425 39 -2 50 -8"], [3, "2923 20473 16 33 7 38"], [3, "2945 20477 36 -12 30 11 -15 32"], [3, "2946 20526 37 -9 25 2"], [3, "3335 20335 15 31 -1 40 -8 29"], [3, "3356 20390 39 -7 32 -3"], [3, "3271 20373 19 32 -1 35"], [3, "3207 20458 39 0 39 -8 39 -5 39 -5 39 -4 39 -4 34 6"], [3, "3333 20457 12 31 -1 39 -2 33"], [3, "3288 20483 -11 38 -10 23"], [3, "3408 20469 -2 34 -20 34 -26 30 -30 25 -34 20 -49 21"], [12, "429 20920 0 27 0 27 0 27 0 27 0 27 0 15"], [12, "370 21011 19 19 18 19 19 19 20 -11 19 -20 19 -19 8 -10"], [12, "330 21131 28 0 27 0 28 1 27 0 28 1 27 0 28 0 11 0"], [13, "864 20912 25 -10 29 -8 -2 30"], [13, "856 20938 26 -7 29 -7 14 1"], [13, "846 20897 9 26 0 30 19 19 29 1 30 -5 16 -18 -2 -20"], [13, "801 21027 28 1 29 -6 29 -5 30 -5 29 -4 29 -5 21 6"], [13, "914 20987 13 21 2 29 1 30 -13 18 -25 -11"], [13, "852 21036 24 23"], [13, "1100 20941 9 26 1 29 28 -8 28 -8 29 -7 33 -10"], [13, "1236 20920 9 25 -7 28 -2 14"], [13, "1158 20877 18 11 1 29 0 30 1 29 0 30 0 30 -6 25"], [13, "1102 21028 15 23 -3 30 23 0 28 -9 29 -7 29 -6 17 1"], [13, "1236 21019 14 24 3 30 2 24"], [13, "1423 20892 -4 27 -3 26 -4 27 -3 27 -3 26 -4 27 -3 26 -2 13"], [13, "1423 20892 27 0 27 0 27 0 26 6 18 20 3 26 -8 25 -19 19 -25 8 -27 1 -27 0 -35 -1"], [13, "1594 20897 -3 27 -3 26 -3 27 -2 27 -3 27 -3 27 -2 26 -1 12"], [13, "1592 20896 14 24 13 23 13 23 14 24 13 23 14 24 13 23 14 24 7 12"], [13, "1726 20895 -2 27 -3 27 -3 27 -3 27 -2 27 -3 27 -3 27 -1 12"], [13, "1908 20937 -11 -25 -19 -18 -26 -6 -27 2 -23 14 -18 20 -13 23 -9 26 -3 27 1 27 7 25 15 23 22 15 27 1 26 -5 22 -17 17 -21 5 -34"], [13, "1852 21014 27 0 21 0"], [13, "2161 20897 -27 4 -26 14 -27 11 -11 5"], [13, "2046 20973 27 -1 29 -8 29 -7 32 -4"], [13, "2110 20922 12 4 0 29 -1 30 -1 30 0 29 -1 30 -1 36"], [13, "2113 20968 -9 28 -17 25 -20 22 -21 21"], [13, "2129 21000 29 19"], [13, "2170 20969 12 19 4 29 6 34"], [13, "2191 20977 25 -9 28 -8 11 21 -14 32"], [13, "2194 21032 27 -10 37 -2"], [13, "2408 20890 -3 27 -3 27 -4 27 -3 27 -3 27 -4 27 -3 27 -2 12"], [13, "2408 20891 27 -1 27 0 27 0 26 6 18 19 3 26 -8 26 -18 18 -26 9 -27 1 -27 0 -35 0"], [13, "2581 20885 -3 27 -3 27 -3 27 -2 27 -3 27 -3 27 -3 27 -1 12"], [13, "2581 20885 27 0 27 0 27 3 22 15 13 23 8 26 0 27 -4 27 -10 25 -13 23 -19 19 -25 11 -27 2 -27 0 -22 0"], [13, "2759 20895 -4 27 -3 26 -3 27 -4 27 -3 26 -3 27 -3 27 -2 12"], [13, "2759 20895 27 0 27 0 27 0 27 0 16 0"], [13, "2748 20990 26 0 27 0 22 0"], [5, "790 21281 23 2 23 -5 24 -5 24 -4 24 -3 24 -3 28 5"], [5, "820 21312 10 20 5 26"], [5, "832 21315 22 -4 20 4 -11 23"], [5, "840 21352 22 -8 16 1"], [5, "898 21277 9 12 2 24 1 25 0 24 1 24 -1 24 -20 -2 -11 -6"], [5, "1080 21280 0 20 -14 16"], [5, "1087 21301 24 -3 23 -7 11 0"], [5, "1108 21250 9 18 -1 24 -6 29"], [5, "1065 21333 24 -1 24 -4 24 -3 29 2"], [5, "1091 21335 0 20 -15 19 -14 11"], [5, "1115 21331 5 20 -1 24 16 15 24 -1 9 -17 0 -19"], [5, "1030 21261 23 21"], [5, "1003 21327 23 -6 17 6 -10 22 9 22 -2 13"], [5, "1005 21396 23 -2 23 0 23 8 22 9 23 8 24 4 24 -2 15 -4"], [5, "1239 21289 24 0 24 -4 24 -3 24 -3 24 -3 19 3"], [5, "1275 21256 13 18 5 29"], [5, "1330 21243 6 19 -6 23 -8 21"], [5, "1259 21312 20 18"], [5, "1243 21335 17 17"], [5, "1255 21425 1 -23 13 -20 13 -21"], [5, "1311 21326 20 -1 21 1 -4 24 -15 14 -14 -9"], [5, "1295 21322 8 20 -1 24 2 25 9 21 23 6 24 -1 24 -5 5 -19 -1 -17"], [5, "1489 21263 8 21 0 24 -1 24 -1 25 -2 24 0 26"], [5, "1498 21269 23 1 24 -3 24 -2 25 -2 14 9 0 24 0 25 1 24 2 24 1 24 -2 25"], [5, "1519 21297 24 0 23 -5 14 0"], [5, "1522 21321 24 0 24 -5 10 0"], [5, "1505 21340 24 -2 24 -4 24 -2 10 16 -10 20 -14 -7"], [5, "1545 21277 7 11 0 24 0 24 0 25 0 30"], [5, "1498 21404 17 -4 24 -1 24 -1 24 -1 12 1"], [5, "1715 21401 11 17 -8 18 -5 7"], [5, "1824 21266 23 21"], [5, "1804 21308 20 17"], [5, "1811 21409 0 -20 12 -21 12 -21 5 -9"], [5, "1871 21278 24 0 24 -5 18 -1"], [5, "1875 21301 23 -1 24 -4 11 0"], [5, "1900 21249 8 17 -2 25 -6 27"], [5, "1848 21327 24 0 24 -4 24 -4 24 -2 27 3"], [5, "1868 21338 5 21 -2 24 -6 24 -2 12"], [5, "1881 21343 22 -3 23 0 -1 24 0 25 0 24 -15 11 -10 -6"], [5, "1879 21369 26 -4"], [5, "1879 21391 28 -3"], [5, "2029 21277 7 22 -1 25 -3 23 -4 24 0 21"], [5, "2038 21279 23 -4 2 22 -1 24 -1 24 -1 24 -3 21"], [5, "2035 21330 15 -4"], [5, "2030 21385 21 -7"], [5, "2077 21314 23 -4 27 -7"], [5, "2102 21244 10 16 -1 24 -1 24 -2 24 -2 24 -3 24 -3 24 -1 23"], [5, "2104 21315 -8 23 -13 20 -13 17"], [5, "2113 21334 16 12"], [5, "2196 21281 -22 5 -25 13"], [5, "2134 21302 9 20 -2 24 -6 23 -12 20 -13 10"], [5, "2150 21331 20 -6 24 -5 17 1"], [5, "2171 21333 8 8 -1 25 -1 24 -1 24 -2 32"], [5, "2341 21257 20 16"], [5, "2304 21294 24 2 24 -5 23 -5 23 -3"], [5, "2290 21286 8 21 -4 24 -5 23 -7 23 -11 22 -13 20 -9 10"], [5, "2304 21326 24 -2 24 -5 23 -4 31 0"], [5, "2326 21306 7 20 2 30"], [5, "2366 21297 4 21 -8 22"], [5, "2340 21350 22 -6 11 2"], [5, "2322 21370 24 -2 24 -3 -7 22 -15 19 -20 13 -23 8 -14 1"], [5, "2319 21382 21 11 18 15 21 13 22 8 31 -2"], [5, "2569 21271 -22 3 -21 12 -29 12"], [5, "2479 21330 22 -1 23 -7 23 -7 24 -3"], [5, "2525 21289 10 3 0 24 0 25 -1 24 0 24 -1 24 0 24"], [5, "2527 21329 -8 23 -13 19 -16 19 -16 16"], [5, "2540 21350 23 15"], [5, "2571 21327 9 15 4 24 5 25"], [5, "2587 21333 20 -7 23 -6 7 17 -10 24"], [5, "2591 21376 22 -8 28 -2"], [5, "2736 21270 2 19 -13 21 -13 20 13 8 14 -4"], [5, "2750 21309 -5 20 -15 19 -14 18 21 -1 15 -5"], [5, "2697 21407 22 -2 22 -11 18 -9"], [5, "2818 21274 -4 16 -18 16 -14 8"], [5, "2771 21312 8 20 -1 24 -2 25 6 14 24 -18"], [5, "2785 21348 24 -3 22 -9 11 0"], [5, "2801 21311 10 19 3 24 6 23 11 22 17 16 14 -11 6 -24"], [5, "2948 21281 24 -4 15 7 -12 22"], [5, "2954 21323 22 -9 9 0"], [5, "2942 21312 5 22 3 18 23 -6 10 16 -4 24 -7 23 -18 5 -13 -9"], [5, "3059 21275 -3 19 -24 20"], [5, "2993 21342 23 -3 24 -6 24 -4 23 1"], [5, "3009 21266 10 15 1 24 1 24 0 24 -1 25 -1 24 12 5 18 -17"], [5, "3027 21344 16 16 17 17 19 14 26 3"], [5, "3211 21262 9 21 1 24 0 18"], [5, "3175 21297 23 -2 16 -1"], [5, "3159 21328 22 -1 28 -14"], [5, "3280 21265 -10 16 -20 11"], [5, "3245 21251 5 21 -1 24 11 19 24 2 24 -6 0 -24"], [5, "3203 21340 8 21 -1 25 -3 24 -3 19"], [5, "3217 21343 20 -3 24 -4 7 20 1 25 2 24 -5 23 -20 -7"], [5, "3216 21369 22 -7 9 1"], [5, "3213 21393 23 -6 12 1"], [5, "3424 21262 10 20 7 27"], [5, "3428 21261 24 -3 24 -4 21 5 -4 20 -9 21"], [5, "3441 21288 24 -6 16 -1"], [5, "3445 21309 21 -5 19 -5"], [5, "3451 21308 16 15"], [5, "3382 21340 23 0 24 -5 24 -4 23 -3 24 -3 24 -3 23 0 8 3"], [5, "3425 21352 11 20 4 15"], [5, "3433 21350 24 -1 23 -5 18 7 -12 16"], [5, "3445 21384 22 -5 29 -2"], [5, "3461 21379 7 21 -1 24 -25 0"], [5, "3426 21394 -11 21 -6 10"], [5, "3492 21393 21 12 15 16"], [5, "3632 21405 10 17 -8 17 -5 8"], [5, "3787 21260 24 18"], [5, "3754 21293 22 2 24 -2 25 -3 24 -2 8 3"], [5, "3811 21298 -7 19 -24 16"], [5, "3786 21310 21 11 14 13"], [5, "3762 21315 4 22 15 7 23 -5 31 -4"], [5, "3839 21310 4 22 -3 22"], [5, "3741 21369 8 21 0 25 2 16"], [5, "3750 21377 23 -1 24 -3 24 -2 24 -1 10 16 -2 25 -6 22 -20 -8"], [5, "3790 21352 3 19 -11 22 9 10 24 -6"], [5, "3816 21381 13 25"], [5, "3999 21267 23 1 24 -4 22 4 -12 20"], [5, "3993 21298 21 0 24 -3 29 0"], [5, "3987 21262 5 21 -5 23 -6 24 -8 22 -11 22 -14 20 -16 16"], [5, "4006 21316 12 15"], [5, "4056 21307 -5 19 -9 9"], [5, "3992 21342 23 0 24 -3 24 -3 14 2"], [5, "3972 21379 23 0 25 -3 24 -2 24 -1 31 4"], [5, "4006 21349 7 20 -5 23 -12 21 -17 13"], [5, "4048 21344 5 21 -1 24 -2 24 1 25"], [5, "4199 21266 8 22 0 24 0 24 -2 24 -2 24 -2 32"], [5, "4209 21267 23 1 23 -3 24 -2 25 -3 15 7 0 24 0 24 0 25 1 24 2 24 -3 22 2 14"], [5, "4249 21278 -3 21 -16 19 -11 9"], [5, "4249 21302 24 -6 2 15 -14 19 -19 15 -29 11"], [5, "4237 21308 18 13 20 14 23 7 10 0"], [5, "4252 21347 16 13"], [5, "4250 21367 21 21"], [5, "4206 21412 16 -4 24 -2 24 -1 24 -1 16 3"], [5, "4435 21261 12 18 1 24 -1 24 -5 24 -8 23 -15 19 -14 10"], [5, "4494 21244 9 20 -2 24 -4 10"], [5, "4453 21307 23 0 24 -4 23 -3"], [5, "4451 21353 23 -5 24 -5 18 3 0 24 -1 24 3 32"], [5, "4611 21349 23 -3 22 -9 22 -9 22 -10 22 -10 21 -7 -4 23 -7 24 -15 12 -11 -8"], [5, "4690 21244 10 20 -1 24 -2 25 -2 24 -4 31"], [5, "4646 21300 11 19 -2 24 1 24 8 22 21 10 24 4 24 1 25 0 23 -5 2 -24 0 -18"], [5, "4918 21249 3 21 -12 20 -15 19 -17 18 -18 15 -19 12"], [5, "4930 21271 15 18 17 17 18 16 21 12 31 6"], [5, "4893 21333 24 0 23 -5 11 0"], [5, "4862 21364 24 0 24 -4 24 -3 24 -3 27 4"], [5, "4923 21368 -17 15 -15 19 12 6 24 -5 30 -4"], [5, "4949 21379 17 17 13 23"], [5, "5136 21249 3 18 -17 26"], [5, "5100 21292 9 22 -1 24 -1 24 -2 24 -1 27"], [5, "5115 21294 23 -1 24 -5 21 2 5 14 1 25 0 24 0 24 0 25 -10 9 -10 -3"], [5, "5112 21334 23 -5 25 -1"], [5, "5113 21370 23 -5 26 0"], [5, "5109 21410 22 -5 24 -2 18 3"], [5, "5307 21294 24 -1 32 -6"], [5, "5280 21340 24 -1 23 -6 24 -6 11 1"], [5, "5334 21339 -12 19 -11 22 13 4 23 -10 10 -2"], [5, "5351 21353 15 19 2 9"], [5, "5370 21328 23 -3 23 -7 23 -6 4 19 -2 24 -4 24 -8 23 -19 1 -13 -8"], [5, "5402 21257 9 20 -2 24 -4 24 -5 24 -8 23 -11 22 -19 26"], [5, "5582 21265 21 -8 23 -5 5 18 -7 6"], [5, "5575 21290 21 -5 24 -4 12 1"], [5, "5564 21258 7 21 0 25 14 16 24 2 24 -3 15 -14 -2 -17"], [5, "5529 21359 23 2 24 -4 24 -4 24 -2 24 -3 24 -2 18 6"], [5, "5624 21331 11 18 0 24 1 24 -10 16 -21 -10"], [5, "5574 21367 18 20"], [5, "5777 21290 5 22 1 22 24 -6 23 -6 24 -3 20 -5"], [5, "5885 21279 5 21 -7 23 -2 9"], [5, "5822 21241 14 11 -2 24 -1 24 -1 24 -2 24 -2 24 -5 13"], [5, "5776 21353 9 20 -4 24 21 -2 24 -6 23 -4 31 -1"], [5, "5880 21354 9 20 0 24 1 17"], [5, "6016 21414 -10 17 -19 0 -11 -16 8 -17 19 -3 13 21"], [12, "431 21762 9 26 10 25 11 24 25 9 26 9 9 11 -26 9 -25 8 -17 18 -10 24 -9 25 -11 -13 -9 -26 -10 -25 -24 -11 -25 -10 -16 -11 26 -9 25 -9 20 -15 10 -25 9 -25 5 -13"], [13, "854 21726 0 26 -17 24 -16 14"], [13, "858 21757 29 -3 29 -8 31 -4"], [13, "844 21783 12 24 9 36"], [13, "859 21785 28 -3 29 -6 23 12 -7 29 -13 9"], [13, "865 21813 28 -9 14 0"], [13, "873 21837 27 -6 17 1"], [13, "864 21845 0 25 -19 23 -23 20 -24 14"], [13, "880 21865 29 -5 27 2 -10 28 -16 24 -24 18 -27 11 -22 3"], [13, "865 21878 25 14 22 19 25 17 27 10 30 1 14 0"], [13, "1097 21751 -1 25 -24 27"], [13, "1104 21780 29 -4 37 -5"], [13, "1062 21817 28 0 29 -4 29 -5 36 -1"], [13, "1088 21839 4 28 -5 34"], [13, "1101 21852 27 -7 30 -3 11 21 -4 29 -25 -4"], [13, "1132 21722 11 19 -2 30 -3 30 -3 29 -4 30 -4 29 -5 29 0 17"], [13, "1195 21782 7 26 -3 30 -2 25"], [13, "1236 21736 11 22 -3 29 -3 30 -2 29 -1 30 -1 29 -10 20 -28 -13"], [13, "1434 21771 -1 25 -17 19"], [13, "1445 21796 29 -3 29 -8 11 0"], [13, "1463 21738 12 23 -2 30 -7 33"], [13, "1415 21832 29 -1 30 -4 29 -4 34 3"], [13, "1444 21838 0 26 -18 22 -16 12"], [13, "1475 21836 6 25 -1 29 21 18 29 -1 9 -23 0 -20"], [13, "1373 21744 28 26"], [13, "1345 21823 29 -7 19 8 -11 27 11 28 -4 13"], [13, "1339 21902 28 -2 29 1 28 10 27 11 28 10 29 5 30 -3 15 -4"], [13, "1674 21750 28 1 29 -7 28 -6 25 -3"], [13, "1765 21775 1 26 -11 27 -17 25 -22 20 -23 15"], [13, "1700 21804 24 17 24 18 23 19 17 23"], [13, "1650 21744 12 16 1 30 1 30 1 29 0 30 -2 30 14 13 29 -5 30 -3 29 -2 30 -2 25 5"], [13, "1948 21731 22 19 5 11"], [13, "2013 21711 6 27 -10 28 -9 28 -13 27 -14 26 -17 24 -20 23 -23 19 -9 6"], [13, "1923 21801 26 2 29 -6 29 -6 29 -6 29 -5 9 11 -2 30 -3 29 -3 30 -10 27 -23 4 -21 -12"], [13, "2000 21833 28 27"], [13, "2178 21751 11 26 1 30 0 29 -1 30 -2 30 -2 29 1 17"], [13, "2194 21754 28 -1 29 -6 30 -4 29 -5 22 7 3 24 0 29 2 30 2 29 3 30 1 28 -1 29"], [13, "2245 21760 -2 26 -19 24 -14 14"], [13, "2244 21793 28 -8 6 15 -16 26 -22 20 -25 15 -15 3"], [13, "2239 21803 23 15 26 16 28 8 15 -1"], [13, "2257 21845 20 15"], [13, "2251 21875 28 26"], [13, "2197 21929 18 -6 29 -3 30 -3 29 -3 24 3"], [13, "2498 21739 13 22 0 30 -2 29 -6 30 -11 27 -19 23 -20 16"], [13, "2576 21718 11 24 -3 29 -5 14"], [13, "2521 21798 29 -1 29 -5 29 -4"], [13, "2510 21854 29 -5 29 -6 24 2 -2 30 -2 29 0 30 3 12"], [6, "2898 21694 25 0 26 0 25 0 25 1 25 1 25 0 25 3 23 8 21 14 16 19 11 23 4 24 1 25 0 24 1 24 0 23 1 24 -2 24 -8 22 -14 19 -20 14 -22 9 -25 3 -25 0 -26 0 -25 0 -26 0 -26 1 -26 0 -26 -3 -24 -8 -21 -15 -17 -19 -10 -23 -4 -25 -1 -26 0 -25 0 -25 0 -25 0 -25 4 -24 10 -22 16 -19 20 -13 23 -7 25 -2 25 0 25 0 24 0 18 -1"], [7, "2921 21726 24 19"], [7, "2896 21767 25 0 26 -5 23 -3"], [7, "2904 21781 12 17"], [7, "2948 21770 -4 23 -9 11"], [7, "2863 21821 25 1 26 -5 26 -6 26 -1"], [7, "2882 21851 25 -2 26 -6 25 -5 10 2"], [7, "2921 21819 8 20 -1 27 -2 26 -17 2 -7 -6"], [7, "2893 21859 -11 33"], [7, "2934 21858 19 13"], [7, "3030 21750 -8 19 -25 13"], [7, "2978 21776 9 22 -2 26 -5 26 -8 25 -12 23 -7 9"], [7, "2994 21819 22 -6 26 -4 26 1"], [7, "3019 21818 10 12 0 27 -1 26 -2 26 -1 30"], [8, "3178 21682 21 -21 21 -21 8 -8"], [8, "3198 21752 28 -9 32 -11"], [5, "857 22131 0 21 -12 16"], [5, "866 22154 23 -3 23 -7 9 0"], [5, "883 22103 10 18 0 24 -4 27"], [5, "842 22182 24 -2 23 -4 24 -4 28 2"], [5, "871 22188 1 20 -15 19 -12 10"], [5, "893 22182 6 20 0 24 17 14 24 -2 6 -19 0 -16"], [5, "806 22111 23 20"], [5, "786 22180 23 -7 15 7 -8 23 10 22 -3 10"], [5, "788 22243 23 -2 23 0 23 8 23 8 23 6 23 4 24 -4 12 -3"], [5, "1036 22135 11 18 7 23 4 15"], [5, "1049 22134 22 -1 23 -5 24 -4 24 -3 12 13 -14 27"], [5, "1061 22184 16 -5 24 -4 24 -4 28 1"], [5, "1086 22086 13 16 0 24 1 24 0 24 1 25 0 24 1 24 0 10"], [5, "1279 22134 24 2 24 -3 23 -5 24 -1"], [5, "1316 22141 9 16 -2 24 -2 24 -6 14"], [5, "1236 22230 23 4 24 -3 24 -2 25 -2 24 -2 24 -1 26 7"], [5, "1505 22102 10 19 0 25 1 24 0 24 -4 10"], [5, "1517 22105 21 -1 24 -5 15 12 -2 24 0 25 -1 24 -5 15"], [5, "1523 22133 22 -7 9 1"], [5, "1522 22156 22 -6 10 1"], [5, "1522 22184 23 -6 11 1"], [5, "1464 22210 23 3 24 -4 24 -3 24 -2 24 -3 25 -2 30 6"], [5, "1531 22226 -18 13 -18 16 -10 5"], [5, "1564 22224 20 13 21 24"], [5, "1752 22082 -5 20 -18 16 -19 14 -9 5"], [5, "1744 22108 24 -2 18 3 -14 20 -17 16 -20 14 -22 10 -24 4"], [5, "1730 22119 20 12 19 16 19 15 21 10 24 1 14 0"], [5, "1709 22193 22 1 24 -2 24 -3 20 2"], [5, "1752 22167 9 20 -2 24 -2 24 -13 10 -18 -8"], [5, "1717 22214 -14 19 -8 10"], [5, "1783 22211 20 14 13 20"], [5, "1912 22172 23 5 24 -3 24 -2 25 -1 24 -1 24 0 25 8"], [5, "2169 22089 4 20 -11 21 -12 21 -14 20 -12 13"], [5, "2166 22130 31 -8"], [5, "2149 22159 23 -5 14 -3"], [5, "2139 22191 24 -5 21 -6"], [5, "2157 22166 9 20 -1 24 7 13 15 -14"], [5, "2226 22126 24 -4 23 -7 4 20 -8 18"], [5, "2227 22151 24 -4 23 -7 24 -4 13 1"], [5, "2228 22168 24 -5 26 -3"], [5, "2231 22189 24 -6 24 -3"], [5, "2225 22209 22 -4 23 -6 22 0"], [5, "2241 22087 11 17 -1 24 0 24 0 24 0 25 0 28"], [5, "2188 22147 21 -6 -5 23 7 15 -3 22 -10 22 -16 19"], [5, "2193 22211 23 7 21 12 21 11 24 5 30 -4"], [5, "2400 22084 0 21 -15 19 -11 10"], [5, "2404 22103 24 -4 23 -6 22 -4"], [5, "2393 22123 10 20 6 26"], [5, "2406 22128 23 -3 23 -5 14 12 -6 23 -9 3"], [5, "2413 22150 23 -7 10 0"], [5, "2412 22164 23 -6 11 1"], [5, "2409 22174 -1 20 -15 18 -19 16 -16 10"], [5, "2420 22189 24 -4 20 3 -10 22 -14 19 -21 14 -23 8 -10 1"], [5, "2411 22199 20 11 19 16 20 13 23 5 28 0"], [5, "2605 22110 1 21 -14 21"], [5, "2615 22133 23 -5 27 -6"], [5, "2581 22166 23 -2 24 -6 23 -6 23 -2"], [5, "2606 22180 6 22 -1 25"], [5, "2618 22187 22 -8 24 -4 7 19 -2 23 -17 -6"], [5, "2627 22087 11 15 2 25 1 24 0 24 1 24 -1 25 1 28"], [5, "2686 22131 8 21 0 24 2 17"], [5, "2711 22089 11 17 0 24 1 24 2 25 2 24 2 24 -14 5 -14 -6"], [5, "2847 22095 17 17 4 8"], [5, "2900 22083 3 22 -9 22 -9 23 -11 21 -12 21 -15 19 -17 18 -26 19"], [5, "2824 22148 22 3 24 -4 23 -4 24 -4 24 -3 6 10 -2 25 -3 24 -4 23 -10 23 -18 1 -16 -10"], [5, "2886 22179 22 23"], [5, "3108 22073 21 15"], [5, "3057 22112 23 0 25 -4 24 -2 24 -2 24 -1 9 4"], [5, "3086 22129 10 21 2 12"], [5, "3096 22128 23 -1 23 -2 -6 21"], [5, "3102 22158 23 -6 21 0"], [5, "3053 22180 9 21 -3 24 -3 28"], [5, "3062 22185 20 0 24 -4 24 -3 24 -2 24 -2 9 18 -2 24 -3 24 -12 18 -23 -10"], [5, "3083 22201 10 21 3 15"], [5, "3094 22198 23 -1 22 -1 1 22"], [5, "3099 22232 21 -5 21 1"], [5, "3281 22103 19 14 4 8"], [5, "3264 22147 21 19"], [5, "3268 22255 0 -21 12 -21 12 -21 7 -12"], [5, "3332 22118 23 0 24 -5 21 -2"], [5, "3335 22143 24 -1 24 -5 13 1"], [5, "3360 22085 8 17 -2 24 -6 31"], [5, "3305 22167 24 0 23 -4 24 -4 24 -2 24 -1 9 3"], [5, "3331 22180 5 22 -2 24 -5 23 -3 16"], [5, "3344 22186 21 -3 24 -2 0 23 0 24 0 24 -9 20 -17 -9"], [5, "3340 22213 28 -3"], [5, "3339 22232 30 -3"], [5, "3501 22111 11 21 2 24 1 24 1 24 0 24 2 31"], [5, "3512 22110 23 -1 23 -4 24 -4 24 -4 15 8 2 24 2 24 3 24 3 24 4 24 -1 23 3 11"], [5, "3549 22120 -1 21 -14 20 -9 9"], [5, "3555 22142 23 -7 2 14 -12 21 -18 17 -26 11"], [5, "3548 22153 19 13 21 12 23 6 10 -1"], [5, "3567 22184 16 11"], [5, "3562 22205 23 20"], [5, "3520 22250 15 -5 24 -2 24 -3 24 -3 14 3"], [5, "3735 22240 11 16 -9 18 -5 8"], [5, "3860 22128 22 1 24 -4 24 -3 24 -4 17 2"], [5, "3908 22085 7 19 -4 24 -7 20"], [5, "3876 22152 8 17 0 24 0 24 4 26"], [5, "3885 22152 24 0 23 -6 13 12 -2 24 -1 25 -6 29"], [5, "3891 22179 22 -6 12 0"], [5, "3890 22202 22 -7 11 0"], [5, "3889 22227 22 -6 13 0"], [5, "3831 22252 23 3 23 -3 24 -3 24 -2 24 -1 25 -2 19 6"], [5, "4062 22153 23 -4 23 -8 12 -1"], [5, "4088 22094 11 16 -1 24 -1 24 0 24 1 25 0 24 -6 19 -22 -11"], [5, "4048 22214 20 -8 19 -16 19 -14 9 -6"], [5, "4151 22093 23 16"], [5, "4139 22128 24 -3 23 -7 19 -3"], [5, "4142 22147 9 12"], [5, "4175 22126 2 20 -8 16"], [5, "4126 22177 22 -2 24 -5 23 -5 13 0"], [5, "4150 22177 1 18 -9 23 12 12 22 8 22 11 13 12"], [5, "4182 22189 2 21 -11 22 -18 15 -31 9"], [5, "4110 22209 23 -1 24 -5 24 -5 24 -3 27 2"], [5, "4282 22135 15 20"], [5, "4343 22128 -11 23"], [5, "4268 22177 23 -1 24 -6 31 -5"], [5, "4306 22096 10 14 0 25 -1 24 -1 24 -1 24 -2 25 -1 32"], [5, "4311 22181 -11 22 -14 19 -21 20"], [5, "4324 22190 11 14"], [5, "4373 22110 11 11 -1 25 0 24 -5 30"], [5, "4388 22155 23 -5 14 -1"], [5, "4347 22201 9 20 4 28"], [5, "4355 22203 23 0 23 -5 11 16 -12 18"], [5, "4366 22237 21 1 31 0"], [5, "4511 22117 8 22 0 24 -3 24 -1 19"], [5, "4522 22121 22 -2 21 4 -2 24 0 24 -2 32"], [5, "4531 22138 9 18 -1 25 -4 24 -10 21 -19 15 -9 4"], [5, "4550 22218 18 22"], [5, "4610 22102 10 15 -1 24 -1 25 -1 24 -4 11"], [5, "4626 22155 23 -6 16 -2"], [5, "4578 22198 10 20 4 24 2 12"], [5, "4590 22202 23 -1 23 -5 8 18 -11 21"], [5, "4602 22250 21 -6 28 1"], [5, "4738 22111 24 0 24 -5 19 -1"], [5, "4758 22120 -2 19 -15 19 14 4 24 -7 11 -1"], [5, "4787 22136 15 25"], [5, "4736 22196 24 -1 23 -6 14 0"], [5, "4760 22165 6 20 -1 24 -4 12"], [5, "4719 22229 21 2 23 -8 23 -8 17 -5"], [5, "4821 22135 6 20 -1 24 -1 26"], [5, "4857 22096 12 16 -1 24 -2 24 -1 24 0 24 0 25 -9 18 -24 -14"], [5, "4945 22123 24 -3 23 -6 22 -2"], [5, "4957 22130 7 15 0 24 0 25 -5 22"], [5, "4994 22122 5 6 0 24 0 24 -1 25 0 24 0 24 0 17"], [5, "4968 22161 14 -5"], [5, "4969 22187 14 -4"], [5, "4935 22231 22 -1 22 -10 27 -15"], [5, "5050 22098 -2 19 -21 21"], [5, "5013 22141 8 20 -1 24 8 13 16 -14"], [5, "5040 22145 10 18 0 24 -6 24 -12 20 -19 19"], [5, "5082 22142 21 -5 13 11 -2 24 -11 20 -14 -8"], [5, "5070 22141 9 11 1 24 -1 24 0 24 0 24 0 25 0 12"], [5, "5217 22120 24 1 23 -4 24 -5 11 1"], [5, "5185 22172 22 0 24 -3 24 -4 24 -2 24 -2 16 4"], [5, "5236 22124 10 13 -3 24 -3 24 -10 22 -15 19 -21 11 -22 7"], [5, "5252 22177 11 21 13 20 15 20 19 14 31 8"], [5, "5417 22142 24 -1 23 -5 24 -7 22 -3"], [5, "5410 22172 12 20 5 18"], [5, "5424 22175 23 -9 12 12 -8 12"], [5, "5430 22207 22 -8 9 1"], [5, "5400 22237 21 -1 22 -10 30 -14"], [5, "5456 22094 17 14 4 24 7 23 7 23 10 23 11 21 15 19 19 15 13 -12 5 -20"], [5, "5519 22156 2 21 -9 23 -14 20 -17 16 -17 12"], [5, "5505 22097 25 17"], [5, "5646 22100 1 21 -12 21 -12 11"], [5, "5657 22121 24 -5 14 -2"], [5, "5660 22130 14 13"], [5, "5710 22090 2 20 -14 20 -6 6"], [5, "5715 22115 24 -4 22 -5"], [5, "5719 22125 19 15"], [5, "5718 22155 -22 1 -22 10 -26 8"], [5, "5642 22189 24 -1 24 -5 24 -6 12 -1"], [5, "5624 22225 23 -2 24 -5 24 -5 24 -4 24 -4 17 3"], [5, "5675 22168 9 19 -2 24 2 24 13 18 24 4 25 -1 23 -4 9 -18 0 -19"], [5, "822 22405 20 12 6 9"], [5, "784 22474 23 -3 23 -6 -1 19 -4 24 -2 24 14 5 16 -11"], [5, "869 22434 24 -3 24 -5 5 19 -13 21"], [5, "880 22480 21 -8 24 -1"], [5, "866 22472 6 19 -2 24 2 24 18 14 24 2 24 -2 15 -14 1 -22"], [5, "1062 22564 -10 17 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "424 22905 25 8 26 8 25 8 25 10 1 27 2 27 1 27 -4 27 -11 24 -17 21 -21 17 -24 13 -26 5 -26 -9 -24 -13 -21 -18 -15 -22 -10 -25 -3 -27 -1 -27 -1 -26 12 -19 25 -10 26 -10 25 -10 12 -4"], [12, "389 23019 20 19 20 -9 18 -20 16 -17"], [13, "880 22869 27 13 7 9"], [13, "831 22914 -4 27 -5 21"], [13, "846 22922 28 -2 29 -6 29 -4 30 -3 4 19 -12 11"], [13, "859 22960 29 -3 35 -7"], [13, "832 22997 28 -1 30 -6 29 -6 31 -1"], [13, "863 23004 -3 24 -18 23 -24 18 -22 10"], [13, "898 22996 10 24 -2 29 11 26 29 6 29 -1 23 -11 1 -30 0 -11"], [13, "1087 22917 29 -2 32 -7"], [13, "1076 22941 16 35"], [13, "1086 22940 27 -1 29 -7 0 22"], [13, "1100 22970 27 -8 31 -2"], [13, "1110 22887 12 18 0 30 0 29 0 30 3 17"], [13, "1116 22972 -17 24 -33 23"], [13, "1134 22980 21 15"], [13, "1192 22880 4 25 -13 27 -13 19"], [13, "1194 22929 29 -5 27 -5"], [13, "1211 22934 1 25 -17 24 -29 14"], [13, "1174 22952 23 16 22 19 26 14 32 3"], [13, "1128 23019 29 0 30 -5 22 -2"], [13, "1157 23025 9 23 -3 35"], [13, "1178 23049 29 -8 12 0"], [13, "1112 23045 15 24 6 18"], [13, "1082 23097 29 0 29 -5 30 -3 29 -3 30 -2 28 5"], [13, "1421 22882 -3 24 -19 23 -22 20 -15 10"], [13, "1415 22920 29 -7 30 0 -14 25 -18 24 -21 20 -24 17 -26 14 -27 6"], [13, "1412 22938 25 14 23 19 24 17 26 13 29 1 21 -2"], [13, "1380 23016 13 23 2 30 5 21"], [13, "1390 23016 28 0 30 -4 28 1 5 23 -7 29 -15 16"], [13, "1410 23054 29 -4 25 0"], [13, "1430 23017 6 27 -5 27"], [13, "1402 23086 27 -4 31 -3"], [13, "1669 22889 3 24 -16 25 -18 24 -28 27"], [13, "1654 22962 4 29 -2 29 -3 30 0 23"], [13, "1707 22920 2 26 -15 26 -21 21"], [13, "1734 22889 22 18 15 26 17 24 24 17 37 8"], [13, "1693 22999 27 0 29 -6 25 -4 4 25 -5 30 -10 27 -25 -3 -8 -7"], [13, "1721 23004 1 25 -16 25 -27 27"], [13, "1967 22943 28 1 29 -6 28 -2"], [13, "1960 22882 7 21 -7 28 -7 29 -7 29 16 5 29 -7 29 -4 29 -2 13 18 -8 29 -8 28 -13 27 -23 -1 -15 -12"], [13, "1892 23034 29 2 29 -5 29 -4 30 -3 23 6"], [13, "2177 22945 -5 29 -4 15"], [13, "2218 22928 22 21"], [13, "2199 22870 14 21 -1 29 -1 30 -1 29 -2 30 -3 30 -2 29 1 13"], [13, "2246 22926 29 -1 29 -5 29 -5 22 1"], [13, "2283 22870 10 21 -8 28 -8 29 -11 27 -15 26 -17 23 -16 12"], [13, "2271 22985 10 20"], [13, "2339 22972 -8 22 -11 9"], [13, "2301 22954 7 27 -5 29 -11 27 -21 21 -24 12"], [13, "2309 23010 13 25 19 23 24 16 19 4"], [13, "2508 22865 -1 26 -18 23 -13 12"], [13, "2513 22888 29 -3 29 -7 28 -3"], [13, "2498 22913 12 24 7 34"], [13, "2514 22915 28 -2 29 -5 18 16 -9 28 -10 5"], [13, "2523 22942 28 -8 12 1"], [13, "2522 22963 27 -5 15 2"], [13, "2515 22976 -2 25 -20 22 -23 19 -21 11"], [13, "2528 22995 29 -4 24 5 -12 27 -18 23 -25 16 -29 8 -13 1"], [13, "2515 23009 25 15 22 19 24 18 28 8 37 2"], [5, "846 23261 23 1 24 -4 24 -4 11 0"], [5, "879 23220 3 21 -8 22 -10 23 -9 22 23 -4 24 -4 27 1"], [5, "836 23340 24 1 24 -3 24 -2 24 -2 17 5"], [5, "886 23276 6 16 -1 24 -1 25 -2 24 -1 13"], [5, "808 23236 24 21"], [5, "778 23296 23 -5 18 4 -11 22 6 23 3 18"], [5, "778 23370 22 -4 24 -2 23 8 22 10 22 8 23 6 24 -1 16 -3"], [5, "1025 23255 11 21 2 24 2 24 1 25 -1 24 0 24 2 13"], [5, "1042 23259 22 -1 24 -5 24 -4 24 -4 18 6 3 20 2 24 3 24 3 24 3 25 2 22 1 23"], [5, "1080 23264 -1 21 -14 20 -11 11"], [5, "1083 23291 23 -8 5 13 -12 21 -17 17 -21 12 -10 2"], [5, "1076 23302 20 12 20 12 23 7 14 -1"], [5, "1095 23336 17 12"], [5, "1094 23358 24 21"], [5, "1048 23403 15 -5 24 -2 24 -3 24 -3 19 2"], [5, "1260 23258 13 17 2 24 1 25 -3 23 -7 23 -14 20 -13 12"], [5, "1319 23235 11 18 0 25 -4 11"], [5, "1281 23304 23 -2 24 -6 23 -4"], [5, "1281 23342 22 -6 24 -6 19 2 1 24 0 24 6 32"], [5, "1461 23318 23 2 24 -5 24 -3 24 -3 24 -3 24 -3 24 6"], [5, "1706 23273 24 -2 23 -7 12 -1"], [5, "1724 23226 11 17 0 25 -1 24 -3 9"], [5, "1675 23314 23 -1 24 -6 23 -5 25 -2"], [5, "1730 23310 8 20 0 24 4 7"], [5, "1742 23334 25 -5"], [5, "1704 23324 2 20 -12 21 -17 17 -7 6"], [5, "1714 23350 19 14 21 12 21 10 23 9 23 4 24 -4 16 -3"], [5, "1785 23271 24 -4 15 8 -9 18"], [5, "1796 23306 22 -8 12 1"], [5, "1782 23295 7 21 3 24 23 7 24 -1 12 -16 0 -14"], [5, "1962 23242 1 20 -15 19 -16 18 -12 9"], [5, "1962 23275 23 -7 24 -1 -8 21 -13 20 -16 18 -19 15 -21 12 -23 6"], [5, "1956 23288 21 10 19 15 20 13 22 11 23 2 23 -3"], [5, "1937 23352 12 18 4 24 6 19"], [5, "1946 23352 24 0 23 -4 24 -1 8 18 -4 24 -12 16"], [5, "1964 23381 24 -4 20 -1"], [5, "1980 23356 7 21 -2 24"], [5, "1961 23411 22 -4 26 -3"], [5, "2167 23249 4 20 -13 21 -14 19 -16 18 -12 10"], [5, "2154 23306 4 23 -1 25 -3 24 0 25"], [5, "2200 23270 2 21 -11 22 -20 21"], [5, "2218 23241 17 14 13 21 13 20 18 17 23 6 15 3"], [5, "2188 23343 22 0 23 -4 24 -5 6 16 -4 24 -6 24 -16 11 -17 -12"], [5, "2210 23351 2 20 -13 20 -16 19 -9 7"], [5, "2387 23384 11 16 -8 18 -5 8"], [5, "2484 23292 -3 23 -3 11"], [5, "2514 23277 17 16"], [5, "2499 23235 11 17 0 24 0 24 -1 24 0 24 -2 25 0 25"], [5, "2536 23281 24 -1 23 -4 24 -5 13 1"], [5, "2562 23232 8 17 -5 24 -6 24 -9 22 -12 21 -21 23"], [5, "2561 23324 8 15"], [5, "2613 23313 -6 18 -8 6"], [5, "2582 23298 6 21 -4 24 -9 22 -18 17 -14 6"], [5, "2586 23346 12 21 15 18 22 11 11 2"], [5, "2756 23236 -1 21 -15 19 -12 10"], [5, "2758 23262 24 -2 24 -6 23 -3"], [5, "2746 23281 9 21 5 27"], [5, "2756 23285 23 -2 24 -4 15 12 -7 23 -10 5"], [5, "2764 23306 23 -7 11 1"], [5, "2765 23322 22 -4 13 2"], [5, "2761 23332 -1 20 -17 18 -18 15 -20 10"], [5, "2770 23349 24 -3 21 3 -10 22 -15 19 -20 13 -23 8 -15 1"], [5, "2758 23360 20 13 18 16 19 14 23 8 31 1"], [5, "2964 23298 23 -2 24 -6 23 -7 13 -2"], [5, "2950 23296 8 20 -1 24 -5 24 -12 21 -18 16"], [5, "2962 23339 23 -8 8 16 -5 24 -21 1"], [5, "2995 23233 13 19 1 24 5 24 7 23 9 22 11 22 16 18 18 15 15 -10 3 -21"], [5, "3050 23312 1 21 -11 22 -16 18 -20 15"], [5, "3035 23248 23 14"], [5, "3184 23244 22 15"], [5, "3166 23283 23 -2 24 -7 18 -3"], [5, "3173 23293 11 13"], [5, "3213 23280 -2 22 -6 9"], [5, "3143 23330 22 -2 24 -6 23 -7 20 -2"], [5, "3155 23353 23 -4 23 -7 29 -5"], [5, "3192 23324 8 18 1 24 0 24 -22 -4"], [5, "3169 23362 -7 30"], [5, "3207 23358 18 10"], [5, "3279 23254 -6 17 -21 13"], [5, "3240 23282 9 20 1 24 -3 24 -6 23 -14 25"], [5, "3257 23317 20 -6 23 -7 20 0"], [5, "3276 23315 10 11 2 24 1 24 0 25 1 22"], [5, "3411 23264 24 2 24 -3 24 -2 19 -1"], [5, "3407 23294 11 20 3 24 4 20"], [5, "3421 23297 19 1 23 -3 24 -2 10 17 -6 23 -5 22"], [5, "3432 23323 24 -3 20 0"], [5, "3449 23299 7 20 -4 25"], [5, "3431 23352 24 -5 26 -4"], [5, "3383 23329 11 21 -1 24 8 15 24 -5 24 -3 24 -3 25 -1 14 -4"], [5, "3516 23326 8 18 -3 25 -3 24 -2 14"], [5, "3598 23307 24 -2 23 -6 24 -3"], [5, "3633 23236 11 14 0 24 -1 25 -1 24 -2 24 -1 24 -3 24 0 20"], [5, "3635 23311 -7 22 -11 21 -14 20 -13 15"], [5, "3647 23323 17 15"], [5, "3750 23256 -22 4 -21 12 -7 6"], [5, "3682 23275 8 21 -3 24 -4 24 -8 23 -11 21 -10 13"], [5, "3693 23319 24 -5 23 -2 -5 24 -8 22 -15 20 -20 13 -15 4"], [5, "3691 23333 16 18 15 20 17 17 21 10 17 3"], [5, "3856 23390 11 16 -9 18 -4 8"], [5, "3956 23276 24 1 23 -5 24 -4 24 -4 24 -3 20 6"], [5, "4034 23275 2 20 -14 20 -15 19 -17 17 -19 15 -26 16"], [5, "4009 23302 10 21 1 24 0 24 -1 24 1 20"], [5, "4047 23329 21 12 20 14 11 16"], [5, "4202 23251 24 1 24 -4 24 -3 12 0"], [5, "4188 23271 12 19 4 14"], [5, "4200 23278 20 -7 24 -3 24 -3 24 1 -3 27"], [5, "4219 23258 10 19 4 13"], [5, "4256 23255 4 21 -5 13"], [5, "4209 23300 23 -4 24 -3 31 -5"], [5, "4201 23312 -5 20 -19 16"], [5, "4209 23335 -4 20 -16 18 -25 19"], [5, "4200 23366 2 24 -1 25 1 9"], [5, "4239 23297 -4 21 -15 16"], [5, "4249 23316 24 -3 28 -5"], [5, "4234 23326 9 21 3 14"], [5, "4247 23328 21 -2 24 -3 3 21 -5 14"], [5, "4248 23346 22 -6 9 1"], [5, "4252 23361 24 -5 10 -2"], [5, "4252 23365 -9 19 -19 15 -9 5"], [5, "4257 23376 24 -5 6 15 -15 18 -22 11 -25 4"], [5, "4247 23386 20 12 20 14 22 9 26 0"], [5, "4443 23240 18 20"], [5, "4507 23231 -3 19 -19 16"], [5, "4440 23275 24 2 24 -3 24 -3 11 0"], [5, "4443 23306 23 1 24 -3 28 0"], [5, "4411 23336 24 1 24 -3 24 -2 24 -1 25 -1 14 5"], [5, "4475 23280 5 21 -5 24"], [5, "4416 23359 11 20 7 21"], [5, "4429 23355 21 2 24 -2 24 -3 24 1 4 20 -12 19"], [5, "4457 23364 1 23 4 11"], [5, "4484 23360 2 20 -7 15"], [5, "4393 23401 23 2 24 -2 24 -1 24 -1 24 -1 24 0 27 6"], [5, "4669 23252 23 0 24 -5 23 -4 20 -3"], [5, "4654 23246 8 20 -2 24 -3 24 -6 24 -8 22 -12 21 -12 16"], [5, "4720 23256 -14 18 -8 11"], [5, "4678 23290 12 19 8 30"], [5, "4687 23292 23 -3 23 -4 17 9 -5 24 -2 15"], [5, "4696 23313 22 -6 13 0"], [5, "4702 23332 23 -5 12 -4"], [5, "4714 23335 9 20 0 24 -8 18 -21 -7"], [5, "4681 23357 -9 23 -7 11"], [5, "4749 23350 21 13 11 15"], [5, "4882 23237 4 20 -13 21 -14 20 -16 18 -13 13"], [5, "4874 23288 1 24 -1 24 -3 24 -3 24 1 9"], [5, "4916 23270 -1 20 -18 21"], [5, "4922 23292 24 -2 24 -5 22 -2"], [5, "4888 23335 23 -1 24 -4 24 -3 24 -2 22 -1 12 3"], [5, "4945 23233 13 15 -3 24 -1 24 -2 24 -1 24 -1 24 -1 24 -1 22"], [5, "5118 23403 -10 17 -19 1 -11 -16 8 -17 19 -3 13 21"], [12, "333 23854 5 -25 13 -24 18 -19 22 -14 26 -8 27 -1 25 7 23 13 16 15"], [12, "533 23756 0 27 -4 24 -26 -1 -19 0"], [12, "532 23856 -5 27 -12 24 -18 20 -22 14 -26 8 -27 2 -27 -6 -23 -13 -17 -15"], [12, "327 23954 0 -27 4 -23 27 2 19 0"], [13, "892 23709 -6 25 -21 21 -25 14"], [13, "897 23737 29 -2 9 15 -19 22 -22 21 -24 18 -30 16"], [13, "862 23765 19 16"], [13, "923 23795 -21 19 -21 20 -31 19"], [13, "909 23822 28 -7 20 10 -16 25 -18 24 -21 21 -24 17 -26 14 -26 6"], [13, "871 23850 26 22"], [13, "1103 23727 21 24"], [13, "1081 23792 29 -3 31 -6"], [13, "1084 23813 12 25"], [13, "1120 23801 2 25 -13 29"], [13, "1066 23866 27 -3 27 -12 15 -8"], [13, "1199 23722 10 24 -7 31"], [13, "1161 23750 4 28 21 4 29 -6 15 -5"], [13, "1241 23740 3 26 -7 22"], [13, "1164 23818 29 -2 29 -7 11 0"], [13, "1193 23826 -21 16"], [13, "1143 23853 7 27 1 26"], [13, "1153 23852 28 -3 29 -5 30 -3 19 14 -3 29 -11 22 -20 -11"], [13, "1171 23852 7 26 -1 14"], [13, "1202 23850 8 25 -2 26"], [13, "1368 23721 12 26 2 30 -1 29 -2 30 -3 30 -5 39"], [13, "1392 23734 20 2 30 -5 29 -5 29 -5 20 12 0 29 2 29 1 30 2 30 1 29 -2 30 -24 1 -18 -7"], [13, "1412 23772 29 -1 38 -5"], [13, "1410 23804 11 25 6 29"], [13, "1426 23810 27 -9 24 9 -12 24"], [13, "1427 23848 27 -7 19 2"], [13, "1715 23725 11 23 -2 29 -5 20"], [13, "1735 23758 28 -7 24 -3"], [13, "1675 23753 14 24 -1 25"], [13, "1622 23817 29 -1 29 -6 30 -5 29 -5 30 -4 29 -4 23 3"], [13, "1717 23808 9 23 -1 29 -2 23"], [13, "1683 23829 -8 28 -8 17"], [13, "1768 23815 -3 26 -15 26 -19 22 -22 20 -25 16 -36 16"], [13, "1940 23720 4 25 -17 25 -17 24 -19 23 -13 11"], [13, "1922 23786 3 29 -2 29 -3 29 -4 30 2 12"], [13, "1969 23733 13 25 5 30"], [13, "1983 23732 26 -1 29 -7 16 16 -16 23"], [13, "1990 23773 27 -1 32 0"], [13, "1945 23817 30 -2 29 -6 29 -4 30 -4 27 3"], [13, "2009 23778 8 15 -1 30 0 29 -1 30 0 29 -1 17"], [13, "2004 23818 -17 25 -20 21 -30 20"], [13, "2020 23816 17 24 19 22 27 13 23 4"], [13, "2182 23773 28 -2 29 -8 19 -2"], [13, "2233 23708 10 23 -4 30 -2 29 -2 30 -2 29 -3 30 -15 7 -19 -11"], [13, "2164 23842 26 -8 24 -18 26 -16 15 -10"], [13, "2310 23717 29 23"], [13, "2295 23773 24 -2 29 -7 11 19 -14 15"], [13, "2292 23818 27 -7 30 -4 15 2"], [13, "2279 23764 8 25 -4 30 -8 29 -10 27 -16 25 -9 11"], [5, "802 24098 10 21 2 24 0 24 -1 24 -2 24 -3 30"], [5, "815 24100 16 1 24 -5 23 -6 24 -5 15 9 1 24 3 25 2 24 2 24 2 24 -2 24 -22 -2 -11 -4"], [5, "832 24131 24 -2 30 -6"], [5, "832 24162 10 19 5 23"], [5, "845 24167 22 -8 19 6 -9 19"], [5, "850 24196 22 -7 15 1"], [5, "1080 24077 9 19 -1 24 -5 16"], [5, "1100 24105 23 -6 19 -2"], [5, "1043 24099 11 20 -1 20"], [5, "1008 24153 23 -1 24 -5 23 -4 24 -3 24 -3 24 -3 17 3"], [5, "1084 24142 8 18 -1 25 -1 17"], [5, "1055 24162 -6 23 -6 14"], [5, "1125 24155 -2 21 -13 21 -15 19 -19 16 -20 12 -28 12"], [5, "1251 24091 20 13 5 9"], [5, "1252 24233 -2 -22 11 -22 12 -22 5 -11"], [5, "1290 24127 11 20 8 29"], [5, "1304 24131 18 0 24 -5 24 -4 20 4 -6 23 -9 6"], [5, "1312 24173 20 -6 24 -4 24 -2 10 2"], [5, "1326 24075 14 15 -1 24 1 24 0 24 1 24 1 25 1 24 0 12"], [5, "1520 24079 22 9 7 8"], [5, "1482 24109 -4 22 -4 17"], [5, "1490 24117 23 0 24 -5 23 -3 24 -3 20 8 -16 18"], [5, "1512 24129 -5 20 -18 16"], [5, "1552 24128 24 21"], [5, "1475 24194 24 0 24 -4 24 -3 24 -3 25 3"], [5, "1531 24158 8 20 -5 24 -10 22 -18 16 -29 12"], [5, "1539 24196 14 13 17 18 17 17 23 7 20 2"], [5, "1590 24155 21 19"], [5, "1696 24101 8 22 0 24 -1 24 -2 25 1 13"], [5, "1706 24101 23 -5 9 15 1 24 0 24 0 24 -1 22"], [5, "1709 24151 19 -6"], [5, "1709 24200 22 -6"], [5, "1751 24130 23 -1 24 -5 24 -5 31 -2"], [5, "1806 24072 10 18 -1 24 1 24 1 24 0 24 1 25 -3 16 -28 -9"], [5, "1760 24156 22 21"], [5, "1959 24076 3 21 -13 20 -14 19 -16 19 -10 9"], [5, "1943 24127 3 24 -2 24 -1 24 -3 24 1 11"], [5, "1983 24084 11 20 5 25"], [5, "1995 24085 20 -1 24 -5 14 12 -14 19"], [5, "2000 24116 22 -1 27 -1"], [5, "1967 24159 24 -2 23 -4 24 -4 24 -4 24 3"], [5, "2014 24122 6 13 0 24 0 24 0 25 -1 24 0 15"], [5, "2012 24157 -14 20 -16 18 -25 16"], [5, "2028 24158 13 19 17 18 21 11 20 3"], [5, "2191 24076 -10 18 -18 13"], [5, "2152 24100 10 20 3 24 16 -3 11 -12"], [5, "2187 24114 14 18"], [5, "2213 24105 24 0 24 -5 20 0 -5 24 -8 23 -24 -3"], [5, "2235 24108 -1 20 -14 19 -21 18"], [5, "2160 24174 10 20 3 24 5 20"], [5, "2174 24180 22 2 24 -3 24 -3 18 8 -4 24 -5 24 -5 18"], [5, "2186 24208 24 -2 26 0"], [5, "2207 24186 6 20 -4 20"], [5, "2181 24226 20 1 24 -2 18 1"], [5, "2384 24101 22 1 24 -4 24 -3 31 -1"], [5, "2366 24138 7 21 -1 24 -4 24 -1 18"], [5, "2382 24149 18 -7 24 -4 24 -3 24 -2 22 2 3 21 -1 24 -3 24 -9 22 -28 -12"], [5, "2406 24106 6 21 -4 24 -9 22 -12 15"], [5, "2405 24166 16 18"], [5, "2445 24103 7 20 -3 25 -8 23 -11 21 -9 13"], [5, "2451 24167 16 15 7 12"], [5, "2614 24079 4 20 -12 21 -13 21 -15 19 -8 6"], [5, "2604 24141 5 23 1 24 -2 24 2 20"], [5, "2650 24100 3 21 -10 22 -17 21"], [5, "2667 24074 18 13 14 20 16 18 20 12 31 5"], [5, "2638 24165 22 -2 23 -7 20 -6 6 19 -2 24 -7 23 -19 2 -9 -6"], [5, "2660 24169 2 20 -11 21 -21 25"], [5, "2836 24218 11 17 -8 17 -5 8"], [5, "2971 24079 4 20 -12 21 -13 20 -15 19 -11 11"], [5, "2969 24129 4 24 0 25 -1 24 -2 24 2 9"], [5, "3022 24075 5 20 -9 23 -11 22 -12 17"], [5, "3013 24136 23 -7 23 -6 16 9 -15 18"], [5, "3031 24152 11 16 1 24 0 25 -1 21 -26 -8"], [5, "3004 24181 -6 23 -4 10"], [5, "3065 24176 19 16 11 19"], [5, "3191 24076 3 16 -12 22 -9 12"], [5, "3160 24124 8 20 0 24 2 32"], [5, "3175 24133 24 -3 20 1 -2 24 -2 24 -6 23 1 11"], [5, "3178 24164 25 -3"], [5, "3177 24199 22 -7"], [5, "3266 24065 4 20 -11 21 -13 21 -16 18"], [5, "3253 24125 24 -4 23 -1 3 22 -2 24 -2 24 -7 23 -15 16 -22 -15"], [5, "3241 24159 20 22"], [5, "3407 24073 1 21 -12 21 -14 12"], [5, "3417 24099 24 -4 16 -2"], [5, "3427 24109 14 14"], [5, "3475 24065 2 21 -13 19 -9 8"], [5, "3480 24092 24 -3 24 -5"], [5, "3487 24102 21 17"], [5, "3487 24132 -22 0 -22 10 -30 8"], [5, "3405 24169 23 1 24 -5 24 -6 16 -1"], [5, "3385 24205 24 -1 24 -4 24 -5 24 -4 24 -3 24 3"], [5, "3434 24150 9 18 -2 24 1 24 10 22 23 6 24 1 24 -3 18 -10 0 -31"], [5, "3687 24074 24 19"], [5, "3656 24125 24 -2 24 -5 24 -5 24 -2 12 3"], [5, "3684 24129 9 19 -2 24 -9 23 -14 12"], [5, "3714 24125 8 14 2 24 1 24 1 25 -24 -5"], [5, "3668 24154 -11 27"], [5, "3725 24154 21 12 13 14"], [5, "3617 24083 20 13 4 8"], [5, "3596 24147 23 -6 16 8 -8 22 10 22 -1 13"], [5, "3596 24219 23 -3 24 -3 22 8 23 9 23 9 23 5 25 0 18 -5"], [5, "3843 24097 23 3 24 -4 24 -3 24 -2 25 -2 24 7"], [5, "3923 24098 1 19 -15 20 -17 17 -17 16 -20 14 -22 12 -10 4"], [5, "3896 24123 9 21 -1 24 -2 24 -3 24 -1 23"], [5, "3933 24152 19 13 19 16 11 18"], [5, "4123 24077 1 20 -13 20 -16 18 -17 17 -20 14 -13 7"], [5, "4128 24099 13 18 17 17 17 17 22 9 23 6"], [5, "4094 24155 23 0 32 -3"], [5, "4067 24181 23 0 24 -3 24 -2 24 -2 21 5"], [5, "4122 24190 -17 14 -16 18 16 5 23 -5 25 -2"], [5, "4146 24199 16 18 10 20"], [5, "4300 24083 19 14 4 8"], [5, "4260 24143 23 1 23 -7 3 16 -13 20 -15 19 -23 21"], [5, "4301 24178 4 24 -2 24 0 29"], [5, "4326 24159 -6 17"], [5, "4315 24175 15 14"], [5, "4357 24132 22 -2 23 -5 16 8 -7 10"], [5, "4345 24130 10 20 -1 24 -4 24 -9 22 -16 18 -8 5"], [5, "4375 24081 10 15 -1 25 -1 24 -5 23"], [5, "4356 24176 24 -2 21 0 -6 24 -12 21 -18 16 -21 6"], [5, "4361 24186 17 15 15 19 17 17 21 10 16 1"], [5, "4514 24146 -1 24 -2 15"], [5, "4546 24138 17 18"], [5, "4526 24094 12 16 1 24 0 25 0 24 0 24 -1 24 1 24"], [5, "4599 24088 11 18 1 24 -4 22"], [5, "4574 24120 16 16"], [5, "4645 24100 -2 17 -15 16"], [5, "4580 24153 8 21 0 24 -2 24 -3 23"], [5, "4595 24158 23 -4 22 -1 3 24 3 24 3 24 -2 23 -26 -9"], [5, "4595 24180 31 -5"], [5, "4592 24204 22 -4 11 0"], [5, "4735 24139 -2 24 -2 15"], [5, "4766 24126 16 18"], [5, "4751 24082 11 17 0 24 0 25 -1 24 -1 24 -1 24 0 24"], [5, "4820 24082 10 17 0 24 -4 22"], [5, "4796 24113 16 16"], [5, "4869 24094 -2 18 -16 15"], [5, "4802 24143 8 22 -1 24 -3 24 -3 23"], [5, "4812 24148 23 -3 22 -2 3 24 2 24 2 24 -2 23 -26 -10"], [5, "4813 24174 30 -4"], [5, "4813 24198 23 -4 10 0"], [5, "4993 24090 19 17"], [5, "5051 24071 -1 18 -15 16"], [5, "4991 24122 24 -1 24 -5 29 -5"], [5, "4996 24147 24 -1 23 -5 24 -2"], [5, "4971 24178 24 -1 24 -5 24 -4 24 -4 31 1"], [5, "5021 24124 8 21 -2 21"], [5, "4981 24202 13 19 9 18"], [5, "4992 24197 22 0 23 -5 24 -4 23 2 0 22 -7 12"], [5, "5024 24202 4 23 4 9"], [5, "5046 24197 5 21 -4 13"], [5, "4962 24243 23 0 24 -4 24 -3 24 -2 24 -3 25 -2 18 4"], [5, "5181 24140 23 -2 32 -5"], [5, "5206 24083 10 17 -1 24 -1 24 -1 25 1 24 0 24 -9 14 -17 -10"], [5, "5163 24200 22 -5 20 -13 25 -14"], [5, "5270 24084 8 20 -5 24"], [5, "5283 24109 23 -4 10 1"], [5, "5244 24133 10 21 5 26"], [5, "5250 24132 22 0 24 -3 14 11 -7 23 -3 12"], [5, "5260 24158 23 -6 14 0"], [5, "5258 24175 22 -4 14 0"], [5, "5225 24205 24 -1 24 -2 24 -3 24 -2 17 4"], [5, "5267 24181 10 11 -1 25 0 24 0 26"], [5, "5446 24246 -9 17 -20 1 -10 -16 7 -17 19 -3 13 21"], [12, "434 24581 -27 3 -26 8 -23 15 -19 19 -14 23 -8 26 -1 27 5 26 11 25 17 21 22 17 25 11 26 6 28 -1 26 -8 24 -13 19 -18 15 -23 9 -25 2 -27 -4 -27 -11 -25 -16 -22 -21 -18 -24 -13 -31 -7"], [12, "433 24647 -2 27 -2 27 -1 27 -1 18"], [12, "380 24694 27 2 26 2 27 1 19 1"], [13, "805 24618 29 -2 28 -8 14 0"], [13, "841 24561 10 22 -2 29 -1 30 -1 30 0 29 0 30 -18 7 -19 -11"], [13, "787 24690 24 -5 25 -16 25 -17 12 -8"], [13, "896 24578 11 25 5 21"], [13, "911 24584 28 -8 28 1 -10 27"], [13, "915 24616 27 -6 24 1"], [13, "890 24640 9 27 -2 29 -1 24"], [13, "905 24640 28 -1 29 -6 9 24 0 29 -1 31"], [13, "919 24655 12 21 -2 30 -10 28 -24 16 -22 6"], [13, "944 24729 22 20 13 21"], [13, "1067 24630 29 -4 28 -9 11 0"], [13, "1094 24561 14 13 2 30 1 30 2 29 -4 17"], [13, "1069 24698 26 -5 26 -14 23 -13"], [13, "1141 24598 29 -3 29 -7 29 -5 28 1"], [13, "1198 24597 4 25 -14 26 -16 25 -19 22 -22 21 -10 7"], [13, "1178 24625 14 25 3 29 1 30 1 30 4 13"], [13, "1224 24658 25 16 27 28"], [13, "1386 24576 29 0 29 -6 29 -5 21 -2"], [13, "1381 24610 14 24 4 29 6 22"], [13, "1400 24611 23 -1 29 -6 29 -4 10 22 -7 29 -4 23"], [13, "1418 24648 29 -6 22 -1"], [13, "1435 24617 9 24 -4 29"], [13, "1413 24684 28 -7 31 -7"], [13, "1356 24663 14 25 -1 30 14 14 28 -8 29 -7 30 -6 29 -3 12 -5"], [13, "1515 24645 10 22 -2 29 -4 30 -1 14"], [13, "1622 24632 29 -1 30 -7 24 -1"], [13, "1663 24553 11 18 -3 30 -3 30 -4 29 -3 30 -4 29 -5 39"], [13, "1663 24639 -10 26 -16 25 -19 23 -12 13"], [13, "1675 24655 19 17"], [13, "1792 24576 -27 6 -32 17"], [13, "1716 24599 7 25 -5 30 -7 28 -12 27 -23 31"], [13, "1725 24654 29 -6 25 4 -10 27 -13 27 -21 20 -35 13"], [13, "1722 24664 18 23 16 25 21 22 38 11"], [13, "1984 24531 26 22"], [13, "1933 24574 -3 27 -4 22"], [13, "1948 24595 26 -10 29 -5 29 -4 25 -4 8 18 -19 19"], [13, "1982 24607 5 23 -10 27 -11 28 18 11 28 13 25 14 24 18 10 14"], [13, "2016 24639 6 25 -10 28 -17 24 -24 17 -28 9 -15 2"], [13, "1890 24670 28 2 29 -6 29 -5 30 -4 29 -5 30 -4 29 -3 28 6"], [13, "2256 24539 2 25 -17 25 -19 22 -22 20 -24 17 -16 9"], [13, "2270 24564 16 20 21 21 23 19 27 9 28 2"], [13, "2215 24646 29 0 30 -6 27 -1"], [13, "2213 24691 29 1 29 -5 30 -3"], [13, "2251 24647 9 21 -1 30 -6 23"], [13, "2179 24736 29 2 30 -4 29 -2 30 -2 30 0 14 6"], [13, "2487 24548 3 24 -16 25 -17 24 -19 22 -12 10"], [13, "2465 24625 4 29 -2 30 -4 29 -2 31"], [13, "2493 24617 5 25 -3 29 0 22"], [13, "2553 24539 0 25 -17 24 -20 17"], [13, "2548 24588 28 -7 18 7 -17 24 -21 21 -24 17 -23 11"], [13, "2534 24594 24 15 22 20 24 18 28 8 28 -2"], [13, "2567 24655 -22 17 -24 16"], [13, "2583 24677 -22 17 -23 19 -21 12"], [13, "2585 24697 -6 25 -22 19 -25 17 -28 11"], [13, "2777 24541 1 26 -18 24 -15 13"], [13, "2788 24567 29 -2 29 -7 31 -4"], [13, "2774 24596 12 23 9 37"], [13, "2787 24598 29 -3 29 -5 22 12 -7 28 -13 9"], [13, "2796 24625 27 -9 14 1"], [13, "2799 24644 28 -6 17 2"], [13, "2789 24658 0 25 -20 22 -22 19 -24 14"], [13, "2800 24682 29 -4 27 2 -11 28 -16 24 -25 17 -28 10 -20 2"], [13, "2791 24695 25 14 22 20 24 17 28 11 29 2 16 1"], [5, "790 24980 24 -3 23 -8 19 -2"], [5, "824 24913 11 16 0 25 1 24 1 24 1 24 2 25 -3 20 -23 -8"], [5, "777 25039 20 -4 20 -13 21 -13 18 -12"], [5, "863 24979 23 -3 24 -6 24 -4 20 2"], [5, "902 24979 9 11 2 24 2 24 1 24 -4 20 -27 -10"], [5, "1020 24939 24 1 23 -5 24 -4 24 -4 24 -4 25 6"], [5, "1099 24937 2 20 -13 20 -15 19 -17 18 -19 15 -20 13 -8 4"], [5, "1073 24961 12 20 1 24 1 24 -1 24 2 24"], [5, "1110 24987 21 12 20 14 13 17"], [5, "1277 24942 24 0 23 -5 24 -5 17 -2"], [5, "1227 25009 23 2 24 -5 24 -4 24 -3 24 -3 24 -3 24 -2 14 6"], [5, "1281 24964 10 19 -1 25 -3 24 -8 22 -14 20 -14 10"], [5, "1329 24944 12 3 1 24 0 24 1 24 0 25 0 24 1 30"], [5, "1502 24916 2 17 -12 21 -11 14"], [5, "1470 24961 7 20 -1 24 -1 24 2 12"], [5, "1479 24971 23 -3 22 0 -1 24 -3 24 -5 23 -3 16"], [5, "1478 25001 26 -3"], [5, "1481 25043 24 -7"], [5, "1576 24903 5 20 -12 21 -14 20 -19 21"], [5, "1564 24970 24 -3 24 -2 4 20 -3 24 -3 24 -7 24 -12 20 -20 -8 -8 -7"], [5, "1549 24998 20 24"], [5, "1725 24956 23 1 24 -3 20 0"], [5, "1752 24910 11 17 -1 24 -2 25 -4 7"], [5, "1678 24997 24 1 23 -4 24 -3 24 -3 24 -2 24 -1 23 0 10 4"], [5, "1807 24927 3 20 -14 20 -15 19 -16 18 -18 16 -18 16 -20 14 -26 15"], [5, "1821 25020 -22 5 -23 9 -17 5"], [5, "1748 25015 5 22 -1 24 11 20 24 6 24 -2 15 -15 -2 -17"], [5, "1943 24944 23 1 24 -4 24 -4 17 -1"], [5, "1943 24971 12 19 4 24 5 19"], [5, "1959 24976 19 0 24 -5 24 -2 7 18 -5 24 -3 18"], [5, "1971 25002 24 -4 18 -1"], [5, "1985 24979 7 19 -3 24"], [5, "1966 25031 23 -5 25 -5"], [5, "1922 25011 11 21 -1 24 11 12 24 -6 23 -5 24 -3 24 -2 10 -4"], [5, "2046 25003 9 18 -2 24 -3 24 -1 11"], [5, "2137 24992 24 -3 23 -7 24 -4"], [5, "2167 24916 11 14 0 24 -1 24 0 24 -1 24 -1 24 -3 25 1 19"], [5, "2171 24995 -6 22 -11 22 -13 20 -13 15"], [5, "2184 25009 17 13"], [5, "2279 24935 -21 6 -21 13 -7 6"], [5, "2214 24958 9 20 -2 24 -4 24 -7 24 -11 21 -9 13"], [5, "2227 25004 24 -7 23 -2 -5 23 -9 23 -13 19 -20 14 -16 5"], [5, "2226 25014 16 18 15 19 18 16 22 8 15 2"], [5, "2361 24956 22 1 24 -5 24 -5 23 -5 24 -3 24 -4 30 4"], [5, "2388 24983 10 20 5 26"], [5, "2404 24982 22 -4 21 4 -11 24"], [5, "2409 25020 22 -8 16 1"], [5, "2472 24946 9 13 1 24 1 24 0 24 0 24 0 24 -19 0 -13 -7"], [5, "2596 24953 11 18 0 24 -3 24 12 5 18 -16 18 -17 6 -6"], [5, "2645 24933 21 20"], [5, "2709 24927 7 21 -5 24 -8 23 -10 22 -16 18 -18 16 -26 12"], [5, "2704 25015 16 17 16 17 5 13"], [5, "2853 24937 13 18 8 28"], [5, "2867 24937 23 -1 24 -5 21 5 -13 26"], [5, "2880 24979 20 -7 24 -3 13 1"], [5, "2837 25020 23 0 23 -5 24 -5 24 -5 14 6 -3 24 -5 23 -11 22 -21 -5 -9 -5"], [5, "2887 24980 5 20 -8 23 -11 22 -15 19 -18 16 -15 11"], [5, "3069 24943 23 1 24 -3 24 -5 24 -5 9 1"], [5, "3109 24902 6 20 -9 23 -10 21 -13 21 -14 20 -17 17 -24 21"], [5, "3066 24990 8 22 -1 24 -3 24 0 23"], [5, "3113 24979 23 -1 23 -7 8 12 -17 17"], [5, "3133 24996 14 18 4 24 -1 24 -8 22 -24 -11"], [5, "3092 25028 24 -1 24 -4 24 -4 24 -3 16 4"], [5, "3287 24932 3 20 -11 21 -13 21 -14 19 -11 11"], [5, "3270 24993 5 23 0 24 -2 25 1 26"], [5, "3295 24984 6 19 0 25 1 19"], [5, "3337 24919 2 20 -13 21 -15 16"], [5, "3336 24957 23 -8 16 4 -13 20 -15 19 -19 15 -20 12"], [5, "3323 24964 21 11 19 14 20 14 23 4 25 -3"], [5, "3361 25011 -17 15 -20 15"], [5, "3374 25027 -17 15 -17 17 -18 12"], [5, "3370 25047 -3 20 -17 17 -19 14 -24 12"], [5, "3541 24910 -1 21 -16 19 -11 9"], [5, "3547 24936 24 -2 23 -6 23 -3"], [5, "3536 24952 9 20 4 26"], [5, "3546 24954 23 -3 24 -4 13 13 -8 23 -8 3"], [5, "3548 24980 22 -6 11 0"], [5, "3551 24993 22 -5 12 2"], [5, "3545 25002 -2 20 -16 18 -19 15 -18 10"], [5, "3551 25022 24 -4 20 4 -11 22 -15 19 -21 12 -23 8 -11 1"], [5, "3544 25032 19 12 18 16 20 15 23 5 26 1"], [5, "3725 24933 23 -1 31 -6"], [5, "3712 24962 12 19 5 18"], [5, "3728 24965 23 -7 22 -1 -8 20"], [5, "3734 24991 22 -7 18 -1"], [5, "3702 25013 11 18 6 24 4 16"], [5, "3716 25013 22 -4 24 -4 24 0 1 22 -4 24 -10 6"], [5, "3726 25037 24 -6 17 -2"], [5, "3740 25012 8 20 -4 18"], [5, "3726 25062 22 -8 23 -3"], [5, "3804 24958 7 21 1 24 1 26"], [5, "3835 24908 13 16 0 24 0 25 2 24 1 24 2 24 0 23 -20 -2 -9 -5"], [5, "3946 24979 22 0 23 -4 24 -5 24 -4 30 -1"], [5, "3995 24918 12 14 2 24 1 24 0 25 1 24 0 24 -1 24 1 29"], [5, "4001 24978 -9 22 -13 21 -15 18 -17 18 -18 15 -8 5"], [5, "4013 24983 14 20 16 17 18 17 20 12 24 3 11 2"], [5, "3970 25060 24 0 24 -4 25 -1"], [5, "4183 25063 11 16 -8 18 -5 8"], [5, "4327 24928 23 2 24 -3 24 -4 16 0"], [5, "4309 24927 8 20 -3 24 -4 24 -6 23 -10 22 -13 20 -8 9"], [5, "4371 24940 -14 17 -8 10"], [5, "4329 24967 11 20 8 29"], [5, "4341 24968 23 -2 24 -3 13 13 -6 23 -1 10"], [5, "4352 24992 23 -5 11 1"], [5, "4356 25010 23 -4 11 -2"], [5, "4367 25012 8 21 0 24 -11 13 -17 -7"], [5, "4336 25032 -10 21 -6 10"], [5, "4398 25029 20 14 10 16"], [5, "4542 24907 21 11 6 8"], [5, "4503 24968 19 0 24 -5 24 -5 23 -5 30 -2"], [5, "4571 24962 10 20 -4 24 -10 22 -17 17 -21 11 -30 7"], [5, "4525 24995 21 12 18 16 17 16 19 15 21 13 23 3 31 1"], [5, "4764 24910 4 20 -12 20 -13 21 -16 18 -12 11"], [5, "4758 24963 2 24 -1 24 -2 25 -1 31"], [5, "4797 24945 0 21 -17 20"], [5, "4803 24965 24 -2 23 -5 21 -2"], [5, "4771 25012 24 0 24 -4 24 -3 24 -3 22 0 9 3"], [5, "4822 24913 14 14 -2 24 -1 25 -1 24 0 24 -1 24 0 24 0 20"], [5, "4959 24942 23 0 24 -5 23 -5 24 -5 24 -4 27 5"], [5, "5039 24933 2 20 -13 20 -15 20 -16 18 -19 15 -20 14 -12 7"], [5, "5016 24962 11 20 1 25 1 24 -1 24 1 25"], [5, "5055 24984 21 12 20 14 13 17"], [5, "5201 24951 24 -1 30 -4"], [5, "5176 24992 24 0 23 -5 32 -2"], [5, "5226 24993 -13 19 -11 22 15 2 30 -9"], [5, "5243 25010 15 19 1 9"], [5, "5259 24986 23 -1 24 -6 22 -3 2 21 -3 24 -5 23 -11 21 -27 -12"], [5, "5290 24921 8 20 -3 24 -5 24 -6 23 -9 22 -13 21 -17 20"], [5, "5446 25074 -10 16 -19 1 -11 -16 8 -17 19 -2 13 20"], [12, "320 25459 26 -1 27 -1 27 -1 26 0 27 -1 26 -1 26 -1 36 -1"], [12, "378 25461 0 -26 18 -11 28 -1 27 -1 27 1 1 26 1 9"], [12, "352 25457 2 27 3 27 3 27 3 27 3 27 3 27 5 26 27 0 28 0 27 0 27 0 15 -14 1 -26 2 -26 1 -27 1 -27 1 -27 1 -27 0 -12"], [12, "403 25509 0 27 0 28 1 33"], [12, "456 25505 1 28 1 28 1 34"], [13, "817 25401 28 -5 3 18 -2 26 6 28 -22 -6"], [13, "802 25395 12 26 1 30 0 30 0 29 -3 30 0 38"], [13, "893 25396 6 24 -13 26 -14 26 -16 25 -14 16"], [13, "880 25471 5 29 -1 29 -3 30 2 12"], [13, "900 25465 29 -2 29 -6 30 -5 21 4"], [13, "945 25388 14 21 -1 30 0 30 1 30 2 29 1 30 -8 21 -25 -13"], [13, "905 25490 22 23"], [13, "1112 25391 6 25 -14 25 -16 26 -18 24 -18 19"], [13, "1107 25462 3 29 0 30 -1 30 -3 29 2 15"], [13, "1160 25434 1 26 -22 28"], [13, "1168 25463 29 -3 29 -8 29 -4"], [13, "1125 25514 29 -1 29 -6 29 -4 29 -5 29 -3 17 5"], [13, "1191 25384 18 17 -2 30 0 30 0 29 0 30 0 29 1 30 0 34"], [13, "1376 25392 6 24 -14 27 -14 26 -17 24 -12 13"], [13, "1358 25466 6 29 1 29 0 30 1 35"], [13, "1433 25435 29 -5 28 -9 18 11 -12 37"], [13, "1428 25463 24 -4 28 -7 29 -7 31 -2"], [13, "1440 25492 28 -6 29 -8 18 -1"], [13, "1447 25510 29 -4 30 -7"], [13, "1443 25538 28 -5 29 -6 24 0"], [13, "1452 25381 15 19 0 30 1 29 1 30 2 30 1 30 1 13"], [13, "1382 25455 26 -7 -5 29 -7 28 20 10 -8 29 -13 26 -12 14"], [13, "1384 25538 29 6 26 14 27 13 28 10 29 2 36 -7"], [13, "1698 25385 28 20"], [13, "1663 25424 29 2 29 -6 29 -6 26 -2"], [13, "1648 25420 10 24 -4 30 -5 29 -9 28 -13 27 -22 30"], [13, "1678 25463 29 -3 28 -7 25 4 -7 29 -9 14"], [13, "1663 25494 29 -1 29 -5 30 -5 29 -3 27 3"], [13, "1681 25515 28 -2 29 -5 26 0"], [13, "1710 25436 10 9 0 30 0 30 0 30 0 29 0 30 -19 -1 -12 -5"], [13, "1665 25532 24 16"], [13, "1647 25584 26 -7 30 -21"], [13, "1784 25531 -22 10 -12 10"], [13, "1727 25533 18 23 22 19 26 13 26 1"], [13, "1893 25463 29 -3 28 -9 17 -2"], [13, "1926 25392 15 17 2 29 2 30 1 30 0 29 1 30 -1 30 2 27"], [13, "1940 25466 -6 28 -13 27 -16 25 -15 19"], [13, "1954 25500 18 16"], [13, "2012 25394 7 24 -11 28 -14 26 -20 27"], [13, "2028 25424 16 21 21 21 26 14 29 4"], [13, "2000 25491 29 -4 25 -4"], [13, "1987 25530 24 25"], [13, "2011 25516 18 21"], [13, "2052 25502 5 24 -9 28 -8 14"], [13, "1979 25580 28 1 30 -5 29 -4 38 3"], [13, "2206 25435 29 1 30 -4 29 -5 29 -4 12 2"], [13, "2257 25385 13 21 0 30 -1 30 3 23"], [13, "2263 25438 -18 24 -21 21 -24 16 -16 7"], [13, "2277 25439 21 21 24 18 26 13 38 4"], [13, "2224 25507 15 24 9 33"], [13, "2237 25506 28 -3 29 -7 17 15 -6 29 -2 18"], [13, "2245 25537 28 -6 14 0"], [13, "2253 25558 29 -5 11 3"], [13, "2195 25584 29 1 29 -4 29 -2 30 -2 29 -1 25 6"], [5, "802 25757 20 13 5 9"], [5, "783 25804 22 18"], [5, "797 25914 -1 -21 10 -22 11 -21 7 -14"], [5, "853 25768 24 -1 24 -5 22 -3"], [5, "856 25792 24 -1 23 -5 15 -1"], [5, "879 25739 9 17 0 24 -1 24 -3 8"], [5, "830 25819 24 0 23 -5 24 -5 24 -3 24 -2 12 4"], [5, "858 25835 7 21 -1 24 -3 24 -3 17"], [5, "867 25838 22 -3 24 -4 3 23 1 24 1 24 -5 23 -20 -8"], [5, "866 25866 28 -4"], [5, "870 25891 30 -5"], [5, "1012 25797 23 -1 27 -5"], [5, "1014 25841 24 -4 21 -4"], [5, "1034 25803 7 15 0 24 0 24 -4 10"], [5, "1004 25887 21 -1 22 -11 26 -12"], [5, "1070 25782 11 19 3 24 6 26"], [5, "1087 25782 24 -2 24 -3 23 3 -1 22 -5 24 -5 21"], [5, "1094 25819 24 -4 16 -1"], [5, "1094 25847 22 -5 20 -3"], [5, "1106 25789 8 12 0 24 0 24 -1 24 -4 32"], [5, "1083 25876 24 0 23 -4 18 0"], [5, "1051 25911 24 1 24 -3 24 -2 24 -2 24 1 8 3"], [5, "1252 25763 23 21"], [5, "1230 25810 19 17"], [5, "1247 25918 -1 -21 12 -22 12 -21 6 -10"], [5, "1293 25777 9 20 -6 23 -21 21"], [5, "1311 25777 21 -3 15 8 -3 24 10 20 24 0 12 2"], [5, "1304 25851 23 -4 22 1 -5 24 -12 21 -19 15 -23 8 -14 2"], [5, "1288 25859 19 13 17 17 18 17 19 14 23 7 27 2"], [5, "1488 25769 8 20 -1 24 -3 24 -5 24 -8 23 -13 20 -5 8"], [5, "1507 25772 23 0 23 -4 24 -4 21 6 0 23 0 24 0 24 0 24 0 24 -6 22 -25 -10"], [5, "1515 25812 24 -1 29 -6"], [5, "1511 25845 24 -1 24 -4 12 0"], [5, "1532 25771 11 6 -1 24 -1 24 -1 24 -1 25 -1 27"], [5, "1702 25773 24 -1 23 -5 19 -2"], [5, "1729 25779 -1 18 -14 20 15 3 24 -7 9 -1"], [5, "1756 25800 16 25"], [5, "1705 25856 23 -1 24 -6 13 -1"], [5, "1731 25824 8 20 0 24 -4 12"], [5, "1691 25895 21 2 23 -8 23 -8 16 -6"], [5, "1785 25791 7 19 0 25 0 26"], [5, "1823 25756 12 15 0 24 -1 24 0 24 1 24 1 24 -8 18 -24 -14"], [5, "1933 25771 4 17 -11 22 -9 14"], [5, "1903 25821 9 20 2 24 1 24 3 11"], [5, "1914 25822 23 -4 21 0 1 24 0 24 -4 24 0 14"], [5, "1922 25857 25 -4"], [5, "1926 25897 23 -8"], [5, "2006 25759 6 20 -10 22 -12 22 -16 20"], [5, "2000 25821 24 -4 23 -3 6 21 0 24 -1 24 -5 24 -11 21 -28 -16"], [5, "1984 25853 22 23"], [5, "2147 25773 8 22 0 24 -1 24 -2 24 -3 24 -3 24 0 13"], [5, "2160 25774 23 0 24 -3 24 -3 24 -3 17 7 2 19 -1 24 0 25 0 24 1 24 -1 23 -1 23"], [5, "2199 25783 -4 20 -15 19 -13 11"], [5, "2198 25806 23 -6 4 13 -14 20 -18 16 -21 11 -13 2"], [5, "2191 25819 19 13 20 14 23 7 12 0"], [5, "2205 25853 15 13"], [5, "2199 25878 21 22"], [5, "2155 25920 15 -4 24 -2 24 -2 24 -1 19 3"], [5, "2403 25780 11 18 1 24 -1 24 -4 24 -10 22 -23 23"], [5, "2458 25761 9 20 -5 31"], [5, "2421 25824 24 -1 23 -6 19 -3"], [5, "2415 25863 23 -5 23 -6 15 7 0 24 0 24 4 23"], [5, "2613 25902 11 17 -8 18 -5 7"], [5, "2755 25785 1 20 -14 20 -7 8"], [5, "2760 25816 24 -3 24 -6 24 -3"], [5, "2786 25758 9 16 -2 24 -2 24 -5 17"], [5, "2723 25856 24 0 24 -5 24 -4 24 -3 24 -3 14 4"], [5, "2767 25860 -3 21 -14 20 -18 15 -23 12"], [5, "2795 25850 8 18 -4 24 2 24 18 13 24 3 24 -3 10 -19 1 -20"], [5, "2990 25805 24 1 24 -5 29 -2"], [5, "2977 25837 24 -1 24 -3 24 -3 30 4"], [5, "3007 25777 8 21 -2 24 -5 23 -14 20 -11 8"], [5, "3037 25756 9 17 -1 24 -1 24 -1 24 -3 24 -1 21"], [5, "2953 25761 21 21"], [5, "2918 25826 24 -4 21 0 -9 22 6 22 -1 16"], [5, "2919 25891 23 -2 23 -1 23 8 22 9 23 8 24 4 24 -3 13 -3"], [5, "3163 25788 13 19 4 24 2 24 2 24 6 23"], [5, "3178 25794 22 4 25 -1 24 -3 24 -4 23 -3 16 6 -2 24 -2 24 -2 24 -4 24 -5 23"], [5, "3210 25822 10 20 4 22"], [5, "3225 25829 22 -6 19 8 -11 18"], [5, "3227 25859 23 -6 15 2"], [5, "3198 25899 14 -4 24 -2 24 -2 29 -3"], [5, "3392 25799 10 20 -1 25 1 21 21 -13 7 -5"], [5, "3429 25756 11 14 -1 24 0 24 -1 24 -1 25 -2 24 -1 31"], [5, "3485 25748 5 20 -9 22 -13 21 -8 11"], [5, "3474 25813 24 -5 23 -7 23 -5"], [5, "3500 25814 8 20 -5 24 -12 20 -19 14 -28 10"], [5, "3456 25837 18 13 16 19 16 18 19 14 23 5 18 3"], [5, "3636 25763 21 19"], [5, "3614 25821 23 -3 23 -8 17 -3"], [5, "3623 25842 11 20"], [5, "3659 25828 2 21 -11 27"], [5, "3605 25890 22 0 23 -10 23 -11"], [5, "3705 25760 11 11 0 24 1 24 0 24 -4 10"], [5, "3720 25810 22 -9 18 -2"], [5, "3680 25859 10 19 5 24 3 12"], [5, "3689 25858 23 -1 23 -7 17 11 -14 27"], [5, "3700 25900 21 -1 32 -1"], [5, "3856 25895 11 16 -8 18 -5 8"], [5, "3975 25776 22 -6 -1 18 1 21 4 21 -19 -5"], [5, "3961 25773 9 21 1 24 0 24 -1 25 -3 24 -2 27"], [5, "4039 25802 24 -1 24 -7 15 -1"], [5, "4064 25758 5 17 -7 23 -10 22 -19 22"], [5, "4054 25824 0 24 -4 24 -4 22"], [5, "4058 25828 22 -4 6 19 1 24 0 24 -22 -1"], [5, "4057 25852 17 -4"], [5, "4059 25873 18 -4"], [5, "4012 25800 12 14"], [5, "3992 25852 23 -6 0 19 6 22 -2 10"], [5, "3988 25896 23 2 23 8 23 9 23 6 24 -3 15 -3"], [5, "4169 25773 8 22 0 24 -1 25 -2 24 1 13"], [5, "4185 25778 22 -6 9 15 1 24 0 24 -1 25 -1 20"], [5, "4185 25822 18 -5"], [5, "4187 25869 22 -6"], [5, "4230 25805 23 -1 24 -4 23 -5 30 -2"], [5, "4282 25746 10 19 -1 24 1 24 0 24 1 25 0 24 -4 16 -27 -10"], [5, "4236 25828 21 21"], [5, "4392 25814 24 -3 23 -8 13 -2"], [5, "4415 25751 12 18 0 24 2 24 3 25 2 24 2 24 -3 18 -26 -11"], [5, "4382 25874 20 -7 19 -16 19 -15 11 -8"], [5, "4457 25813 23 -4 23 -9 22 -6"], [5, "4464 25749 12 19 2 24 6 23 7 23 10 22 13 20 16 18 21 10 5 -24 1 -17"], [5, "4520 25819 -3 22 -14 19 -19 16 -27 13"], [5, "4500 25759 27 17"], [5, "4624 25777 13 19 3 24 2 24 2 24 6 24"], [5, "4637 25774 22 4 24 -2 24 -3 24 -4 24 -5 18 8 -2 19 -2 24 -2 24 -4 24 -7 29"], [5, "4672 25810 10 20 4 22"], [5, "4686 25815 22 -7 20 6 -11 20"], [5, "4691 25845 22 -6 16 2"], [5, "4654 25885 15 -5 24 -3 24 -2 31 -3"], [5, "4894 25912 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [14, "280 20100 28 0 29 0 29 -1 30 -1 29 -1 30 -1 31 -1 30 0 30 1 30 1 30 1 30 2 29 3 30 2 29 2 29 2 29 2 29 1 30 0 30 0 31 -1 31 -1 31 0 32 -1 31 -1 33 0 32 0 32 1 31 0 32 1 30 0 31 0 30 -1 30 -1 29 -2 30 -2 29 -2 29 -3 30 -2 29 -2 30 -1 30 0 31 0 30 1 30 1 31 1 30 2 30 1 29 1 29 1 29 0 28 1 29 -1 28 0 28 0 28 1 28 0 29 1 29 2 30 2 30 1 30 2 31 2 31 1 32 1 31 0 31 -1 31 -1 31 -2 30 -2 30 -2 30 -2 30 -1 30 -2 30 0 30 -1 31 0 30 0 31 1 32 0 31 -1 32 0 31 -1 32 -1 31 -2 31 -1 31 -1 30 -1 30 0 29 1 29 1 28 1 28 3 29 2 28 2 28 3 29 1 29 2 30 0 30 1 30 -1 30 0 30 -1 30 0 30 -1 30 0 29 1 29 0 29 1 29 1 29 0 29 0 29 0 29 -1 30 -1 30 -2 31 -2 31 -3 31 -2 32 -2 32 -2 32 -1 32 -1 32 1 31 0 31 1 31 2 30 1 30 1 30 1 30 0 29 0 30 0 29 0 30 -1 30 1 31 0 30 1 31 1 31 2 30 2 31 2 30 2 29 2 30 1 28 1 29 0 28 -1 28 -1 28 -2 28 -2 28 -1 29 -2 29 -1 29 -1 30 -1 30 0 30 0 31 0 31 0 31 0 31 -1 31 -1 30 -1 31 -1 30 -2 30 -2 29 -1 30 0 30 -1 30 1 30 1 31 2 31 2 31 2 32 3 32 2 32 1 31 1 32 1 31 0 31 0 31 0 30 -1 29 0 29 0 29 0 29 1 28 6 28 5 26 14 25 14 22 20 20 21 16 25 13 25 8 26 5 28 2 27 0 28 -1 28 0 28 -1 29 -1 30 -2 30 -1 30 -2 31 -1 31 -1 31 -1 31 0 30 1 30 0 30 1 29 2 30 2 30 2 30 1 31 2 31 2 31 1 32 1 32 0 33 0 32 0 32 0 31 0 31 0 30 0 29 0 29 0 28 1 29 0 28 1 29 1 29 1 29 1 30 0 30 0 30 0 30 -1 30 -2 30 -1 29 -2 28 -2 29 -2 28 -2 28 -2 28 -1 29 -1 29 -1 30 0 31 0 31 1 32 0 32 1 32 1 32 0 32 1 31 0 31 0 30 -1 30 0 30 -1 30 0 30 0 30 0 30 1 31 1 31 1 31 1 32 2 31 2 31 2 30 2 29 2 29 1 29 1 28 0 27 0 28 0 28 -1 28 -1 28 -2 29 -1 30 -1 30 -1 31 -1 30 0 31 0 30 0 31 0 30 0 29 0 30 0 29 0 30 -1 29 -1 30 -1 31 -2 31 -2 32 -1 32 -2 33 -1 32 -1 32 -1 32 0 31 0 31 1 30 1 29 2 29 2 29 1 29 2 28 1 30 2 29 0 30 1 30 0 30 0 30 0 30 0 30 0 29 0 29 0 28 1 28 1 28 1 28 1 28 1 29 1 29 1 30 1 31 0 31 0 32 -1 31 -1 32 -1 32 -2 32 -2 31 -2 30 -2 31 -1 30 -2 29 -1 30 -1 30 0 31 0 31 0 31 0 31 1 32 0 31 1 32 0 30 0 31 -1 29 0 29 -1 28 -1 28 0 28 -1 28 0 28 1 28 0 29 1 29 2 30 2 30 2 30 2 31 2 30 2 30 1 30 1 29 1 30 0 29 0 29 -1 29 0 30 -1 30 -1 31 -1 31 -1 32 0 33 -1 32 0 32 1 33 0 31 0 31 -3 31 -5 29 -10 28 -15 25 -18 23 -23 20 -25 17 -29 13 -29 11 -32 4 -31 4 -31 0 -31 1 -31 0 -30 -1 -30 -1 -29 -1 -29 -2 -28 -2 -29 -2 -28 -2 -29 -2 -29 -2 -29 -1 -30 0 -29 1 -30 1 -30 1 -30 2 -30 2 -30 1 -30 1 -29 1 -29 1 -29 0 -29 0 -28 -1 -29 0 -28 1 -29 1 -30 1 -29 1 -31 2 -30 2 -32 1 -31 2 -32 1 -32 0 -31 -1 -32 -1 -32 -1 -31 -2 -31 -2 -30 -3 -30 -1 -30 -2 -30 -1 -30 -1 -30 0 -30 0 -30 1 -30 0 -31 0 -31 0 -30 -1 -31 -1 -31 -1 -31 -1 -30 -1 -30 -1 -30 0 -29 0 -29 1 -28 1 -28 2 -28 3 -28 2 -28 2 -29 2 -28 2 -29 1 -30 0 -30 0 -30 0 -30 -1 -31 0 -30 -1 -31 -1 -31 0 -30 1 -30 0 -30 1 -29 0 -30 0 -30 0 -29 0 -30 -1 -30 -2 -31 -2 -31 -2 -31 -3 -31 -2 -32 -2 -32 -1 -32 -1 -32 0 -32 0 -31 1 -31 2 -30 1 -30 1 -30 2 -29 0 -29 1 -29 0 -29 0 -28 0 -30 0 -29 0 -29 0 -30 1 -30 2 -30 2 -30 2 -31 2 -29 1 -30 2 -29 1 -29 0 -29 0 -28 -2 -29 -1 -28 -2 -28 -2 -29 -2 -29 -1 -29 -2 -30 -1 -31 0 -30 0 -32 0 -31 0 -32 0 -31 0 -32 -1 -31 -1 -32 -1 -30 -1 -31 -2 -30 -1 -30 -1 -30 0 -30 0 -30 1 -30 2 -30 2 -31 2 -31 2 -31 2 -31 2 -31 2 -31 1 -31 0 -31 0 -30 0 -30 -1 -30 0 -29 -1 -28 0 -29 1 -28 0 -28 1 -28 1 -28 0 -29 1 -28 0 -30 -1 -29 -1 -30 -2 -31 -2 -30 -3 -30 -2 -31 -2 -30 -2 -30 -1 -30 -1 -29 0 -30 0 -29 1 -29 1 -30 1 -29 1 -30 1 -31 0 -30 1 -31 -1 -32 0 -32 0 -32 -2 -31 -4 -31 -5 -29 -13 -28 -13 -22 -19 -22 -19 -14 -24 -13 -25 -5 -28 -4 -29 0 -30 1 -30 1 -31 1 -31 0 -32 0 -32 0 -32 0 -31 0 -31 0 -30 0 -31 0 -30 0 -29 1 -30 1 -31 1 -30 2 -31 1 -31 2 -32 2 -32 2 -31 1 -32 1 -31 1 -30 0 -30 -1 -29 -1 -28 -1 -28 -1 -28 -1 -28 -2 -28 -1 -28 -1 -29 -1 -29 -1 -30 0 -30 0 -30 0 -31 0 -30 0 -30 0 -29 0 -30 -1 -29 -1 -29 -1 -29 -1 -29 -2 -29 -1 -31 -2 -30 -1 -32 -1 -31 0 -33 0 -32 1 -33 1 -32 2 -31 1 -32 2 -30 2 -30 2 -30 1 -29 1 -29 1 -30 1 -29 0 -30 0 -30 0 -30 0 -30 -1 -31 0 -30 0 -30 1 -30 0 -29 1 -28 1 -28 1 -28 1 -28 1 -28 0 -28 0 -28 0 -29 -1 -30 -1 -31 -2 -31 -2 -31 -2 -31 -2 -32 -2 -31 -2 -31 -1 -31 -1 -30 0 -30 -1 -30 1 -30 0 -30 1 -30 0 -31 1 -31 0 -32 1 -32 0 -32 -1 -32 0 -31 0 -31 -1 -30 0 -30 0 -29 0 -29 0 -28 1 -28 1 -28 2 -28 2 -28 2 -30 2 -29 2 -30 1 -30 2 -30 1 -30 0 -30 0 -30 0 -29 -1 -29 -1 -28 -1 -29 -2 -29 -1 -29 -1 -29 0 -31 -1 -30 0 -32 0 -32 0 -32 0 -32 0 -33 0 -32 0 -31 -1 -31 -1 -31 -1 -30 -2 -29 -1 -30 -2 -29 -2 -30 -1 -30 -1 -30 -1 -30 0 -31 0 -31 1 -30 1 -31 2 -30 1 -29 2 -29 2 -28 1 -28 1 -28 1 -28 1 -27 0 -28 0 -29 0 -29 0 -30 0 -30 0 -31 0 -31 1 -32 0 -31 1 -31 2 -30 1 -30 1 -30 1 -30 1 -30 0 -30 0 -30 0 -31 -1 -31 -2 -31 -1 -32 -2 -32 -2 -32 -2 -32 -2 -32 -2 -31 -1 -30 0 -30 -1 -29 0 -29 0 -28 5 -28 5 -28 14 -25 13 -26 20 -21 21 -21 25 -16 26 -14 28 -8 29 -4 29 -3 30 0 29 -1 24 0"], [9, "470 26835 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "280 26929 12 -28 12 -29 12 -29 11 -28 12 -28 12 -28 21 -17 29 -9 28 -9 29 -8 25 11 20 24 19 24 -12 29 -12 28 -12 28 -14 26 -30 6 -30 7 -29 7 -31 7 -30 7 -30 8 -19 5"], [15, "277 26928 22 -20 22 -21 22 -20 22 -20 28 -25"], [15, "411 26814 3 2"], [15, "474 26714 22 -21 23 10 21 22 14 23 -26 22"], [16, "720 26951 50 2 50 1 50 2 50 1 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 49 -3 50 -4 50 -4 50 -4 50 -3 50 -4 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 -1"], [3, "858 26644 36 33"], [3, "788 26755 38 -6 37 -9 2 26 -4 40 -3 40 15 17 36 -32"], [3, "925 26751 39 -2 38 -11 45 -8"], [3, "913 26804 39 -3 32 -4"], [3, "944 26805 1 38"], [3, "902 26868 37 -5 35 -17 18 -11"], [3, "966 26642 23 26 2 40 7 39 8 39 12 37 18 36 23 32 32 15 9 -49"], [3, "1025 26664 37 34"], [3, "1228 26651 33 30"], [3, "1153 26762 38 -8 36 -13 -2 33 -4 39 -4 39 25 -3 24 -24"], [3, "1280 26754 39 -4 38 -12 39 -8"], [3, "1277 26802 39 -5 28 -4"], [3, "1304 26805 1 36"], [3, "1261 26864 37 -6 36 -18 13 -9"], [3, "1328 26649 21 27 2 39 6 39 8 39 14 38 19 35 28 28 19 -24 3 -22"], [3, "1380 26669 34 30"], [3, "1736 26655 -38 -2 -35 18 -37 12 -19 4"], [3, "1612 26737 40 -1 39 -8 52 -9"], [3, "1548 26800 38 0 39 -8 39 -6 39 -6 39 -5 40 -5 44 6"], [3, "1663 26677 19 30 7 40 5 39 4 40 2 39 -9 38 -32 1 -20 -10"], [3, "1960 26664 -3 37 -10 39"], [3, "1969 26671 38 0 39 -6 39 -4 39 5 -12 28 -12 10"], [3, "2018 26750 38 -8 46 -6"], [3, "2000 26702 9 29 -8 39 -3 38 38 -10 39 -6 39 -2 19 25 -6 39 -8 38 -22 26 -36 -25"], [3, "1927 26857 39 1 39 -7 39 -6 43 6"], [5, "331 27247 24 2 24 -4 24 -4 24 -5 9 1"], [5, "378 27196 8 18 -10 22 -10 22 -13 21 -14 20 -16 17 -20 15 -12 8"], [5, "335 27280 8 22 0 24 -2 24 1 23"], [5, "368 27311 24 0 24 -5 25 -3"], [5, "393 27267 10 16 0 24 -1 24 -4 16"], [5, "357 27354 24 1 24 -2 24 -2 24 -1 13 4"], [5, "526 27229 22 3 24 -4 24 -3 24 -3 24 -2 25 -2 23 3 8 5"], [5, "607 27233 7 20 1 25 0 24 0 24 0 24 1 31"], [5, "618 27269 19 12 23 20"], [5, "786 27220 24 1 24 -4 23 -5 23 -2"], [5, "821 27232 -1 19 -12 15"], [5, "755 27273 14 19 4 24 3 24 6 23"], [5, "768 27274 23 -1 24 -6 24 -4 23 -3 24 -2 16 13 0 25 -2 24 -3 24 -3 20"], [5, "805 27273 9 15 2 25 1 24 4 8"], [5, "848 27264 8 19 1 25 -2 31"], [5, "821 27295 19 -4"], [5, "823 27322 19 -5"], [5, "792 27357 20 -5 24 -2 24 -3 27 -1"], [5, "1020 27218 2 17 -12 21 -10 13"], [5, "982 27269 8 21 -1 24 0 24 1 9"], [5, "993 27276 23 -3 21 1 -2 24 -3 24 -6 23 -1 13"], [5, "997 27305 24 -3"], [5, "995 27341 23 -7"], [5, "1089 27208 4 20 -12 21 -13 20 -17 20"], [5, "1075 27274 24 -4 24 -1 3 21 -3 24 -3 23 -7 23 -14 19 -24 -17"], [5, "1063 27305 20 22"], [5, "1201 27277 23 -2 24 -6 13 -1"], [5, "1232 27218 11 16 0 24 -1 24 0 24 -1 24 -2 24 -1 30"], [5, "1235 27277 -5 24 -12 21 -14 19 -7 10"], [5, "1244 27293 16 19"], [5, "1285 27243 22 0 24 -4 25 -2"], [5, "1300 27271 23 0 27 -4"], [5, "1303 27306 24 -4 23 -1"], [5, "1321 27279 5 21 -3 28"], [5, "1292 27335 23 -1 24 -3 22 1"], [5, "1272 27235 9 19 0 24 1 24 -1 24 -1 24 2 21 23 -6 24 -3 25 -1 22 4"], [5, "1458 27232 13 19 4 24 7 24"], [5, "1468 27232 21 2 24 -3 24 -3 23 2 -2 23 -8 23 -6 23"], [5, "1492 27266 24 -4 23 -1"], [5, "1486 27292 20 0 24 -3 8 -1"], [5, "1502 27238 9 18 -1 24 -1 25 -1 24 -5 27"], [5, "1474 27325 24 1 24 -4 25 -2"], [5, "1431 27366 24 1 24 -3 24 -2 24 -2 24 -2 24 -1 23 6"], [5, "1695 27224 -3 22 -6 22"], [5, "1702 27231 23 -1 24 -4 24 -3 22 5 -17 21"], [5, "1726 27275 23 -6 26 -4"], [5, "1717 27252 4 19 -5 23 2 21 23 -7 24 -4 24 0 5 18 -4 24 -7 23 -18 4 -13 -10"], [5, "1674 27345 24 -1 23 -5 24 -4 23 3"], [5, "1927 27224 9 19 0 24 -2 24 -5 23 -11 22 -16 18 -11 7"], [5, "1941 27232 22 -8 23 -3 -3 23 -2 24 -1 24 0 25 4 23 19 14 24 1 24 -6 5 -22 1 -15"], [5, "2175 27213 2 21 -12 21 -15 19 -16 17 -19 15 -18 11"], [5, "2187 27235 12 17 17 18 17 17 21 11 31 5"], [5, "2173 27278 7 17 -1 24 -1 25 -1 24 4 20"], [5, "2404 27199 25 18"], [5, "2361 27228 -6 22 -7 19"], [5, "2368 27240 22 -6 24 -3 24 -3 24 -3 12 12 -13 15"], [5, "2380 27262 22 -1 23 -7 10 12 -17 17"], [5, "2407 27285 10 22 1 24 -2 24 -15 9 -19 -11"], [5, "2335 27310 24 2 24 -4 24 -2 24 -2 24 -2 24 -2 15 5"], [5, "2580 27347 11 16 -8 18 -5 8"], [5, "2715 27225 23 2 24 -3 24 -3 16 0"], [5, "2709 27256 10 20 2 24 3 17"], [5, "2722 27256 19 1 24 -3 24 -1 5 19 -7 23 -5 17"], [5, "2735 27284 25 -3 18 1"], [5, "2753 27266 6 20 -5 22"], [5, "2730 27314 23 -4 25 -4"], [5, "2687 27291 9 21 -3 24 11 12 24 -5 24 -3 24 -3 31 -3"], [5, "2814 27291 7 19 -4 24 -5 24 -2 10"], [5, "2970 27200 3 21 -13 21 -14 19 -16 18 -19 15 -15 9"], [5, "2980 27224 13 16 17 18 17 16 21 11 31 4"], [5, "2969 27263 7 17 1 24 0 24 0 24 4 19"], [5, "3130 27207 10 21 0 24 1 25 0 21 -2 25 -1 24 1 13"], [5, "3143 27209 21 2 24 -4 24 -3 24 -3 20 6 1 24 0 24 2 24 1 24 2 24 -2 24 2 13"], [5, "3166 27225 11 9"], [5, "3219 27214 -12 17"], [5, "3167 27248 24 -1 28 -5"], [5, "3151 27269 23 -2 24 -5 24 -3 16 3"], [5, "3186 27213 5 21 -5 24 -11 21 -17 17 -13 7"], [5, "3206 27270 19 14 24 9"], [5, "3183 27291 21 -7 1 21 -15 0"], [5, "3176 27287 2 24 12 18 24 -1 11 -23"], [5, "3144 27357 20 -5 24 -2 24 -1 32 -2"], [5, "3375 27342 11 16 -8 19 -5 7"], [5, "3491 27208 24 0 24 -4 23 -5 23 -6 13 -1"], [5, "3502 27240 8 21 1 24 -1 24 -3 24 -3 25"], [5, "3514 27243 20 -2 24 -6 21 -3 8 16 1 24 1 24 1 24 0 24 -18 5 -9 -4"], [5, "3538 27212 7 15 1 25 0 24 -3 21"], [5, "3523 27274 23 -3 22 -4"], [5, "3454 27308 24 2 23 -5 24 -4 24 -3 24 -4 24 -3 25 -2 12 5"], [5, "3766 27192 10 17 0 24 -3 19"], [5, "3786 27229 23 -6 15 1"], [5, "3742 27258 10 19 5 25"], [5, "3753 27256 23 0 24 -5 16 12 -10 17"], [5, "3761 27296 21 -5 24 -2 14 2"], [5, "3729 27312 -10 22 -7 14"], [5, "3755 27317 13 23"], [5, "3789 27309 14 26"], [5, "3818 27306 17 16 15 22"], [5, "3916 27263 23 -4 30 -9"], [5, "3935 27208 10 19 1 24 1 24 2 24 2 24 1 24 -7 17 -19 -11"], [5, "3908 27326 19 -10 17 -17 21 -19"], [5, "3985 27202 21 16"], [5, "3972 27244 23 -3 29 -7"], [5, "4000 27247 -14 17 11 6 17 -4"], [5, "4010 27256 12 17"], [5, "3974 27294 7 21 -1 24 -3 28"], [5, "3985 27294 23 -5 7 20 2 24 2 24 -18 6"], [5, "3988 27320 17 -4"], [5, "3986 27334 19 -4"], [5, "4042 27209 7 20 -7 23 -10 22 -5 9"], [5, "4038 27271 23 -7 21 -5"], [5, "4049 27277 8 20 -4 23 -10 22 -18 16"], [5, "4027 27298 16 17 14 19 17 17 22 8 13 3"], [5, "4177 27190 5 20 -10 21 -12 21 -14 20 -16 19"], [5, "4178 27238 23 -8 11 -1"], [5, "4164 27265 23 -5 20 -5"], [5, "4154 27302 24 -4 22 -9 14 -2"], [5, "4179 27270 9 19 1 25 0 24 20 -11 11 -9"], [5, "4246 27187 12 18 1 24 -3 22"], [5, "4223 27223 15 14"], [5, "4285 27197 -1 18 -15 16"], [5, "4227 27257 9 20 1 24 -1 24 -3 32"], [5, "4242 27256 23 -4 22 -1 2 24 3 24 3 24 0 24 -25 -6"], [5, "4244 27290 23 -6 9 -1"], [5, "4247 27313 22 -3 14 -2"], [5, "4391 27202 21 19"], [5, "4350 27268 23 -5 22 -7 1 17 -2 24 -3 24 11 7 20 -19"], [5, "4427 27262 23 -3 23 -7 27 -6"], [5, "4425 27295 24 -3 19 -2"], [5, "4439 27296 1 23"], [5, "4415 27337 22 -4 21 -12 10 -7"], [5, "4457 27193 13 17 2 24 4 23 5 24 7 23 11 21 15 19 18 -1 3 -24"], [5, "4489 27205 23 19"], [5, "4620 27212 22 18"], [5, "4580 27280 22 -5 23 -8 0 18 -2 24 -1 25 12 3 18 -18"], [5, "4655 27272 24 -3 23 -7 26 -6"], [5, "4653 27304 23 -4 18 -3"], [5, "4670 27308 1 23"], [5, "4644 27347 23 -4 21 -12 9 -6"], [5, "4682 27209 13 16 3 24 4 24 6 23 9 23 11 21 16 18 16 -5 3 -21"], [5, "4716 27221 23 19"], [5, "4862 27363 -9 17 -19 0 -11 -15 8 -18 19 -2 12 20"], [8, "460 27588 30 0 30 0 30 0 30 0 30 0"], [8, "700 27588 30 0 30 0 30 0 30 0 30 0"], [8, "940 27588 30 0 30 0 30 0 30 0 30 0"], [8, "1180 27588 30 0 30 0 30 0 30 0 30 0"], [8, "1420 27588 30 0 30 0 30 0 30 0 30 0"], [8, "1660 27588 30 0 30 0 30 0 30 0 30 0"], [8, "1900 27588 30 0 30 0 30 0 30 0 30 0"], [8, "2140 27588 30 0 30 0 30 0 30 0 30 0"], [8, "2380 27588 30 0 30 0 30 0 30 0 30 0"], [8, "2620 27588 30 0 30 0 30 0 30 0 30 0"], [8, "2860 27588 30 0 30 0 30 0 30 0 30 0"], [8, "3100 27588 30 0 30 0 30 0 30 0 30 0"], [8, "3340 27588 30 0 30 0 30 0 30 0 30 0"], [8, "3580 27588 30 0 30 0 30 0 30 0 30 0"], [8, "3820 27588 30 0 30 0 30 0 30 0 30 0"], [8, "4060 27588 30 0 30 0 30 0 30 0 30 0"], [8, "4300 27588 30 0 30 0 30 0 30 0 30 0"], [8, "4540 27588 30 0 30 0 30 0 30 0 30 0"], [8, "4780 27588 30 0 30 0 30 0 30 0 30 0"], [8, "5020 27588 30 0 30 0 30 0 30 0 30 0"], [8, "5260 27588 30 0 30 0 30 0 30 0 30 0"], [8, "5500 27588 30 0 30 0 30 0 30 0 30 0"], [8, "5740 27588 30 5 28 7 27 14 23 19 21 21"], [8, "5900 27768 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28008 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28248 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28488 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28728 0 30 0 30 0 30 0 30 0 30"], [8, "5900 28968 0 30 0 30 0 30 0 30 0 30"], [8, "5900 29208 0 30 0 30 0 30 0 30 0 30"], [8, "5900 29448 0 30 0 30 -2 30 -4 29 -11 28"], [8, "5799 29675 -29 8 -29 5 -30 0 -30 0 -30 0"], [8, "5561 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5321 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5081 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4841 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4601 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4361 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4121 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3881 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3641 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3401 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3161 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2921 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2681 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2441 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2201 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1961 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1721 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1481 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1241 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1001 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "761 29688 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "521 29688 -30 0 -30 0 -30 -5 -29 -7 -27 -14"], [8, "306 29568 -4 -29 -2 -30 0 -30 0 -30 0 -30"], [8, "300 29329 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 29089 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 28849 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 28609 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 28369 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 28129 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 27889 0 -30 0 -30 0 -30 0 -30 1 -30"], [8, "351 27633 23 -19 27 -13 28 -8 30 -5 30 -1"], [14, "286 26430 31 -1 30 -1 30 -1 29 -2 30 -1 29 -1 30 -1 30 0 29 0 30 0 31 0 30 0 31 0 30 -1 31 -1 30 -2 30 -1 30 -3 29 -1 29 -2 28 -1 28 -1 28 0 28 1 28 1 28 2 29 2 29 2 29 2 30 1 31 1 30 1 31 0 31 0 31 0 31 0 31 0 31 0 30 1 30 1 30 2 30 1 30 1 30 1 30 1 30 0 31 0 31 -2 31 -1 32 -3 32 -2 31 -2 32 -2 32 -2 31 -1 31 -1 30 0 30 0 29 1 29 0 29 1 28 0 29 0 28 -1 29 -1 29 0 29 -1 29 -1 30 0 30 1 30 0 30 2 30 2 30 2 30 3 29 2 29 2 29 2 29 1 28 0 29 0 29 -1 29 -1 30 -1 29 -1 31 -1 31 0 31 -1 32 0 31 1 32 0 32 0 32 0 32 0 31 -1 30 -2 31 -2 30 -2 30 -2 30 -2 29 -2 30 -1 30 -1 30 0 30 1 31 1 30 2 31 2 31 1 31 2 30 1 31 1 29 0 30 0 29 0 28 0 29 0 28 0 28 1 28 1 28 2 28 2 29 1 29 2 30 1 30 1 30 0 31 -1 30 -1 31 -2 31 -2 30 -2 31 -2 30 -2 30 -2 30 -1 29 0 30 0 30 0 30 0 30 0 30 0 31 0 32 0 31 -1 32 -1 32 -1 32 -1 32 -1 31 0 32 0 30 1 30 2 30 2 30 3 29 2 28 2 29 2 29 2 29 1 29 0 29 0 29 -1 30 -1 30 0 30 -1 30 -1 30 0 30 0 30 1 29 0 29 1 29 0 28 0 29 -1 28 -1 29 -2 28 -2 30 -2 29 -3 30 -2 31 -2 31 -1 31 0 32 0 31 1 32 1 32 1 31 6 31 6 27 14 28 15 22 20 21 21 16 26 13 26 8 29 5 30 2 30 0 31 1 32 1 31 1 32 1 32 1 32 1 31 1 31 0 30 0 29 -1 29 -1 29 -2 28 -2 28 -2 28 -2 28 -2 29 -1 29 -2 30 -1 30 0 30 -1 30 0 30 1 30 0 29 1 29 0 29 0 29 1 28 0 29 -1 29 0 30 -1 31 0 31 -1 31 0 32 0 33 0 32 1 32 1 32 2 32 2 30 2 31 2 29 2 30 1 29 2 30 1 30 0 30 1 30 -1 30 0 31 -1 31 -1 30 -1 31 -1 29 -1 29 -1 29 0 28 0 28 0 28 0 27 0 28 1 28 -1 29 0 30 -1 30 -1 30 -1 31 -2 32 -1 31 -2 31 -2 31 -1 30 -2 30 -1 30 0 30 0 29 1 31 1 30 1 31 2 31 1 32 2 32 1 32 1 32 1 32 0 31 1 31 0 30 0 29 0 29 0 29 0 28 0 28 1 28 1 29 1 29 1 30 2 29 1 30 1 31 1 30 -4 29 -5 29 -13 26 -14 26 -21 20 -23 20 -27 14 -28 12 -31 8 -31 4 -32 3 -31 1 -31 2 -30 2 -30 2 -30 2 -30 2 -29 2 -30 1 -30 1 -30 0 -30 0 -31 -1 -31 0 -31 0 -30 0 -31 0 -31 1 -30 1 -30 1 -29 1 -29 0 -29 1 -28 -1 -28 0 -28 -2 -28 -2 -28 -2 -29 -3 -28 -2 -30 -2 -29 -2 -30 -1 -30 0 -31 0 -31 0 -30 1 -31 1 -31 1 -30 1 -30 0 -30 0 -30 0 -29 -1 -30 0 -30 0 -30 0 -30 0 -30 1 -31 2 -32 2 -31 2 -32 2 -32 3 -32 1 -32 2 -31 0 -32 0 -30 0 -31 -1 -29 -2 -30 -1 -29 -2 -29 -1 -28 -1 -29 -1 -29 0 -29 0 -29 0 -30 0 -30 0 -30 0 -30 -1 -30 -1 -30 -2 -30 -2 -29 -2 -30 -2 -29 -1 -28 -1 -29 0 -28 1 -29 1 -28 1 -29 2 -29 2 -29 2 -30 2 -31 2 -31 1 -31 0 -32 0 -31 0 -32 0 -32 0 -31 0 -31 0 -31 1 -31 1 -30 1 -30 2 -30 1 -30 0 -30 1 -30 -1 -30 -1 -30 -1 -31 -2 -31 -2 -31 -3 -31 -2 -32 -2 -30 -2 -31 -1 -30 0 -30 0 -29 1 -29 0 -29 1 -28 0 -28 1 -28 0 -28 -1 -28 0 -29 -1 -29 -1 -29 0 -30 0 -30 1 -30 1 -31 2 -30 2 -30 2 -31 3 -30 2 -30 2 -29 1 -30 1 -29 0 -30 -1 -29 -1 -30 -1 -30 -1 -30 -2 -31 0 -31 -1 -32 0 -32 0 -32 0 -32 0 -32 0 -31 0 -32 -1 -31 -1 -31 -2 -30 -2 -29 -2 -30 -2 -29 -2 -29 -1 -29 -1 -29 0 -29 1 -30 1 -29 1 -30 2 -30 2 -31 2 -30 1 -30 1 -30 1 -30 0 -29 0 -29 0 -28 0 -29 0 -28 1 -28 0 -28 2 -29 1 -29 2 -29 1 -29 1 -31 1 -30 0 -31 0 -31 -1 -32 -2 -31 -4 -31 -7 -30 -11 -28 -16 -25 -18 -22 -23 -19 -23 -14 -27 -12 -27 -4 -30 -4 -29 -1 -30 0 -29 -1 -31 0 -30 -2 -31 -1 -31 -1 -31 -2 -30 -1 -31 -1 -30 -1 -29 0 -28 1 -29 0 -27 2 -28 1 -28 2 -27 2 -29 2 -28 2 -30 1 -30 1 -30 1 -31 0 -31 1 -31 0 -31 -1 -30 0 -31 0 -29 0 -30 0 -30 0 -30 1 -30 0 -30 1 -31 1 -31 1 -32 1 -32 0 -32 0 -33 -1 -32 -1 -31 -1 -31 -2 -30 -2 -30 -2 -28 -2 -29 -2 -28 -1 -29 -2 -28 -1 -29 0 -29 0 -30 0 -30 1 -30 0 -30 1 -30 1 -30 0 -29 1 -29 0 -28 0 -29 -1 -28 0 -28 0 -29 -1 -29 0 -29 0 -31 1 -31 1 -31 1 -32 2 -33 2 -32 2 -32 2 -31 1 -31 2 -31 1 -30 1 -30 0 -30 0 -30 0 -29 -1 -31 -1 -30 -2 -31 -1 -31 -1 -32 -1 -31 -1 -30 0 -31 0 -30 0 -29 0 -28 0 -28 0 -28 0 -28 -1 -27 0 -28 -1 -29 -2 -29 -1 -29 -2 -30 -2 -30 1 -31 4 -30 7 -29 13 -27 16 -25 22 -21 24 -19 28 -13 28 -12 32 -4 31 -5 32 -2 31 -2 31 -3 8 -1"], [17, "470 30563 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "414 30668 -23 -21 -22 -22 -21 -23 -20 -24 -18 -26 -14 -29 -5 -31 8 -29 21 -23 27 -11 29 7 21 22 15 7 18 -24 28 -12 30 8 23 20 13 28 -1 30 -10 29 -16 26 -18 24 -20 23 -22 22 -27 26"], [18, "720 30679 50 1 50 1 50 1 50 1 50 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -3 50 -2 50 -3 50 -3 49 -4 50 -3 50 -4 50 -3 50 -4 50 -4 50 -4 33 -3"], [19, "805 30407 39 0 39 -9 35 -3"], [19, "821 30418 14 30 1 39 1 39 -6 27"], [19, "880 30409 12 34 1 40 1 40 2 39 1 40 1 43"], [19, "845 30468 29 -9"], [19, "842 30509 32 -8"], [19, "786 30575 36 0 37 -14 36 -15 14 -7"], [19, "935 30399 28 34"], [19, "1015 30381 -4 30 -24 31"], [19, "925 30467 40 -2 38 -9 24 -2"], [19, "918 30525 38 -2 39 -7 39 -7 34 5"], [19, "961 30474 15 32 -5 39 -16 36 -28 28 -14 7"], [19, "982 30531 18 34 25 30 32 20 28 9"], [19, "1370 30383 -38 -4 -37 14 -38 8 -26 3"], [19, "1283 30404 -4 31 -31 24 10 17 48 -2"], [19, "1348 30433 -13 32 -32 23 -33 22 -20 26 39 -5 39 -6 30 0"], [19, "1342 30497 28 40"], [19, "1291 30530 13 28 -3 39 -9 38 -39 -20"], [19, "1224 30577 -21 33 -16 22"], [19, "1351 30569 32 25 17 29"], [19, "1656 30439 -35 8 -33 18 -14 5"], [19, "1562 30506 30 0 38 -10 39 -9 38 -9 41 -3"], [19, "1615 30459 14 22 1 40 0 40 0 39 -19 15 -19 -11"], [19, "1546 30574 33 2 37 -15 37 -16 21 -9"], [19, "1666 30376 16 33 2 39 7 39 11 38 16 36 20 35 26 29 31 8 8 -46"], [19, "1749 30511 -6 35 -27 28 -35 19 -18 7"], [19, "1727 30415 41 26"], [20, "324 31003 26 0 26 -4 26 -4 26 -3 26 -2 31 4"], [20, "393 30952 2 24 -8 25 -12 23 -14 22 -18 20 -20 17 -19 12"], [20, "380 31030 1 27 -2 26 -6 26 -5 26"], [20, "384 31030 25 -3 24 0 3 23 0 27 1 26 -1 26 -29 -3"], [20, "381 31064 25 -7 10 1"], [20, "381 31096 25 -6 12 1"], [20, "567 31002 26 -1 26 -5 22 -2"], [20, "610 30945 10 21 -1 27 -2 26 -2 26 -2 32"], [20, "608 31002 -11 22 -17 21 -20 18"], [20, "619 31014 17 18"], [20, "653 30975 7 21 1 27 -1 26 0 21"], [20, "665 30976 23 -3 22 5 -1 26 0 26 0 26 -1 11"], [20, "663 31007 28 -5"], [20, "664 31031 31 -3"], [20, "662 31063 24 -4 11 -3"], [20, "586 31086 -6 26 -9 19"], [20, "611 31093 11 23 19 18 25 8 26 2 14 -14 -10 -27"], [20, "644 31079 20 20"], [20, "704 31084 22 14 8 12"], [20, "821 30972 22 14 6 8"], [20, "801 31011 22 18"], [20, "813 31130 -1 -25 12 -23 11 -24 6 -12"], [20, "869 31011 26 -1 25 -7 31 -7"], [20, "890 30953 12 15 1 27 0 26 -4 25"], [20, "845 31063 26 -4 26 -6 26 -5 25 -6 28 1"], [20, "907 31058 -17 17 -14 22 -1 16 26 -7 25 -7 11 -1"], [20, "929 31079 18 21 16 30"], [20, "1077 31114 12 18 -9 19 -5 9"], [20, "1250 30984 10 21 8 34"], [20, "1256 30982 23 -2 26 -6 22 8 -7 25 -5 23"], [20, "1273 31006 26 -6 11 0"], [20, "1273 31036 25 -6 17 -3"], [20, "1246 31053 7 24 3 30"], [20, "1255 31056 24 -3 26 -5 26 -5 14 16 -1 26 -6 25 -22 -8"], [20, "1283 30987 9 20 0 26 0 27 -3 20"], [20, "1264 31088 25 -2 25 -7"], [20, "1310 31064 13 21"], [20, "1206 30979 24 21"], [20, "1180 31043 25 -6 18 6 -8 25 11 24 -4 13"], [20, "1184 31114 25 -2 26 1 25 9 25 9 25 7 26 3 31 -8"], [20, "1430 30991 26 -1 25 -6 18 -2"], [20, "1457 30995 -1 21 -15 22 20 0 31 -9"], [20, "1483 31016 18 25"], [20, "1437 31078 26 -2 25 -8 12 0"], [20, "1460 31047 8 22 1 26 -4 10"], [20, "1425 31120 24 1 24 -9 25 -10 13 -6"], [20, "1522 31010 8 21 1 26 1 26"], [20, "1555 30973 13 16 1 27 0 26 1 27 2 26 2 26 -15 10 -19 -10"], [20, "1744 30954 12 19 -1 26 -5 29"], [20, "1762 30989 26 -3 23 -4"], [20, "1664 31043 26 0 26 -5 26 -4 26 -3 26 -4 26 -3 29 5"], [20, "1744 31038 7 19 -1 26 -1 27 -1 26 3 15"], [20, "1765 31062 24 11 11 14"], [20, "1920 31007 26 -2 35 -6"], [20, "1914 31035 6 24 15 6 33 -13"], [20, "1973 31018 4 23 -4 19"], [20, "1945 30958 10 18 -1 26 -1 27 -2 26 -3 27 4 19 23 -13 9 -6"], [20, "1994 30980 26 -2 26 -4 26 -3 17 3"], [20, "2023 30982 -4 29"], [20, "1996 31014 7 24 -1 26 -4 35"], [20, "2009 31017 26 -3 25 -2 3 25 -1 26 0 27 -2 12"], [20, "2020 31034 9 20 -3 26 -7 26 -13 23 -22 14 -18 5"], [20, "2040 31107 19 18 13 22"], [20, "2183 31017 26 -2 26 -6 25 -7 21 -2"], [20, "2177 31042 13 21 6 18"], [20, "2196 31047 24 -9 11 15 -7 10"], [20, "2203 31077 32 -8"], [20, "2169 31111 24 -1 24 -11 28 -14"], [20, "2228 30963 18 14 5 26 8 25 9 25 11 24 13 22 18 20 22 13 9 -22 3 -13"], [20, "2297 31031 2 24 -10 24 -15 22 -19 18 -14 9"], [20, "2279 30967 27 18"], [20, "2455 30986 26 1 26 -4 18 -1"], [20, "2482 30944 12 20 -1 26 -6 32"], [20, "2405 31027 24 2 27 -3 26 -3 26 -2 26 -1 27 -1 26 5"], [20, "2544 30965 -1 23 -16 21 -17 19 -20 19 -20 17 -21 15 -23 15 -25 12"], [20, "2467 31056 6 24 -1 27 -2 25"], [20, "2477 31064 25 -8 23 2 0 26 1 27 -17 12"], [20, "2476 31093 33 -4"], [20, "2476 31124 24 -5 16 2"], [20, "2712 30962 -2 23 -3 24 -3 24 -3 23 -3 24 -3 24 -2 23 -2 11"], [20, "2713 30960 24 0 24 0 24 0 23 6 15 17 4 23 -12 22 -19 12 -17 6"], [20, "2704 31045 24 0 24 -1 23 1 24 5 15 17 3 24 -7 22 -16 17 -23 8 -24 1 -24 0 -31 0"], [20, "2865 31016 -4 23 -4 24 -3 24 -1 23 11 20 23 4 23 -5 19 -14 17 -16"], [20, "2958 31015 -3 24 -3 24 -4 24 -3 23 -3 24"], [20, "3094 31018 -2 24 -2 24 -3 23 -3 24 -2 24 -4 24 -12 20 -20 13 -24 2 -23 -9"], [20, "3092 31043 -17 -18 -21 -8 -24 2 -20 13 -16 18 -8 23 1 24 9 22 18 15 24 4 22 -6 23 -20"], [20, "3182 31110 12 18 -8 19 -6 9"], [20, "329 31339 26 -3 20 3 -8 25 -12 23 -18 20 -31 12"], [20, "327 31363 19 19 19 18 13 22"], [20, "413 31289 3 22 -11 24 -16 24"], [20, "407 31336 25 -7 26 -5 7 16 -9 11"], [20, "414 31355 5 22 -8 25 -13 23 -19 17 -19 10"], [20, "424 31389 12 23 16 21 19 17 21 6"], [20, "649 31295 -5 20 -19 14"], [20, "613 31327 10 21 2 26 10 15 23 -20"], [20, "678 31336 22 -10 15 10 -1 26 -9 25 -21 -7"], [20, "660 31331 10 13 2 26 2 26 1 26 2 24"], [20, "571 31307 24 17"], [20, "546 31376 26 -5 20 5 -7 24 11 24 -2 10"], [20, "550 31442 25 -3 26 -3 25 8 25 9 25 8 26 4 26 -5 12 -3"], [20, "829 31317 6 23 -3 23 26 -6 26 -6 26 -5 26 -2 16 5"], [20, "873 31282 12 21 -5 26 -9 25 -11 23 -14 23 -16 21 -20 17 -19 12"], [20, "861 31392 26 -5 24 -3 -3 25 -12 23 -18 18 -25 9 -29 5"], [20, "859 31400 21 14 19 19 20 17 22 15 26 4 20 2"], [20, "917 31300 26 23"], [20, "1037 31352 12 21 2 26 6 34"], [20, "1050 31358 23 -1 26 -5 25 -2 5 19 -4 26 -12 32"], [20, "1062 31393 26 -6 18 0"], [20, "1079 31292 12 17 -1 27 0 26 -1 26 -5 32"], [20, "1059 31429 23 -7 26 -6"], [20, "1162 31323 24 -5 13 12 -12 23 10 19 16 21 -4 25 -31 -9"], [20, "1148 31324 9 9 -1 27 -1 26 -1 27 -1 26 -1 26 -1 18"], [20, "1333 31289 5 22 -14 23 -14 22 -17 21 -13 13"], [20, "1325 31349 2 26 0 26 -1 26 -3 26 2 10"], [20, "1374 31325 0 22 -18 23"], [20, "1379 31348 27 -2 25 -7 23 -2"], [20, "1344 31398 26 0 26 -5 26 -4 26 -3 24 -1 12 3"], [20, "1402 31284 15 16 -1 26 -1 26 0 27 0 26 0 26 1 27 0 23"], [20, "1591 31317 3 23 -14 22 -12 12"], [20, "1597 31345 26 -2 26 -6 31 -4"], [20, "1623 31285 12 17 -1 26 0 27 -6 22"], [20, "1537 31392 26 0 26 -5 26 -4 26 -3 27 -3 26 -3 22 0 11 3"], [20, "1587 31419 12 21 8 34"], [20, "1599 31420 22 0 26 -6 23 7 -14 29"], [20, "1608 31460 21 0 26 -4 19 1"], [20, "1811 31272 25 22"], [20, "1765 31343 25 -4 25 -7 2 17 -3 26 -2 26 13 6 24 -22"], [20, "1931 31291 -24 3 -22 15 -9 6"], [20, "1861 31307 10 21 0 26 -2 27 -8 25 -15 22 -18 14"], [20, "1880 31348 25 0 26 -5 31 -4"], [20, "1907 31350 11 13 0 27 0 26 -1 26 -2 33"], [20, "1892 31379 25 9 24 10 11 12"], [20, "2110 31341 -24 5 -23 12 -11 3"], [20, "2044 31389 20 0 25 -5 26 -6 26 -5 31 -2"], [20, "2079 31355 8 15 -1 26 -1 27 -2 26 -11 12 -15 -9"], [20, "2027 31431 22 2 24 -10 25 -10 18 -7"], [20, "2122 31302 9 23 0 26 3 26 5 26 9 25 12 23 16 21 21 8 8 -33"], [20, "2170 31388 -5 23 -19 19 -23 13 -16 5"], [20, "2154 31325 27 19"], [20, "2300 31358 3 10"], [20, "2301 31465 2 9"], [10, "322 31791 30 0 31 0 30 -1 31 0 31 -1 30 0 31 0 30 -1 10 22 0 31 0 31 0 32 0 31 0 31 -7 25 -31 1 -30 0 -31 1 -31 0 -30 0 -30 0 -30 -1 -30 0 -4 -28 0 -31 0 -31 1 -31 0 -30 0 -31 -1 -18"], [10, "318 31821 26 16 26 16 26 16 26 17 27 14 26 -16 26 -17 26 -17 26 -17 25 -17"], [3, "803 31830 5 34 5 33 5 34 5 33 6 33"], [3, "899 31828 -13 31 -13 31 -13 32 -13 31 -18 42"], [3, "898 31830 5 33 5 33 5 34 6 33 5 33"], [3, "993 31828 -13 32 -13 31 -13 31 -13 32 -17 42"], [3, "1041 31823 -4 35 -3 34 -3 34 -1 34 17 28 33 6 33 -8 26 -21 22 -21"], [3, "1174 31823 -3 34 -3 34 -3 34 -3 35 -3 32"], [3, "1221 31893 34 1 34 1 34 1 34 -1 14 -18 -13 -31 -25 -21 -34 -4 -32 11 -26 21 -16 30 -7 33 7 34 20 27 30 15 34 -1 30 -17 20 -19"], [3, "1426 31827 -3 34 -4 34 -3 34 -3 34 -3 32"], [3, "1419 31875 25 -23 27 -21 33 -6 33 8 14 29 -1 34 -3 33 -3 34 -3 30"], [3, "1633 31739 -5 33 -5 34 -5 34 -5 34 -5 34 -5 34 -5 34 -2 16"], [3, "1612 31870 25 -23 28 -20 33 -6 33 7 13 29 -2 34 -5 34 -6 34 -5 32"], [3, "1946 31826 -5 34 -4 33 -4 34 -4 34 -5 33"], [3, "1940 31863 -23 -26 -30 -12 -34 4 -28 17 -22 26 -12 31 0 34 13 31 26 22 33 5 32 -9 34 -28"], [3, "2060 31832 -30 15 -24 24 -14 31 -3 33 9 32 24 24 32 10 33 -5 28 -19 20 -27 12 -31 -2 -34 -15 -29 -27 -21 -42 -1"], [3, "2383 31835 -16 -29 -32 -8 -33 6 -27 21 -13 31 -5 34 11 31 31 12 34 -3 25 -20 7 -13"], [3, "2315 31801 -26 23 -14 31 -6 33 9 33 12 13"], [3, "2385 31801 -8 33 -7 33 -7 34 9 28 33 6 27 -21 16 -30 6 -33 -8 -33 -13 -32 -23 -24 -31 -14 -33 -9 -34 3 -32 11 -30 17 -23 24 -16 30 -11 32 0 34 8 33 16 30 26 22 31 13 34 5 33 -6 32 -12 27 -20"], [3, "2398 31802 -7 33 -7 33 -7 33 9 32"], [3, "2517 31743 -3 34 -3 34 -3 34 -3 33 -4 34 -3 33 -3 34 -1 14"], [3, "2504 31874 25 -24 27 -20 33 -5 33 8 14 30 -1 34 -4 33 -3 34 -4 30"], [3, "2762 31833 -30 15 -24 23 -15 31 -3 33 8 33 23 24 32 9 33 -5 28 -19 21 -27 11 -32 -1 -34 -14 -30 -27 -21 -43 -2"], [3, "2950 31747 -4 34 -4 34 -4 33 -3 34 -3 34 -3 34 3 33 29 17 23 0"], [3, "2907 31831 34 0 34 0 16 0"], [3, "3055 31820 -3 34 -3 34 -4 34 -3 34 -3 32"], [3, "3049 31869 25 -23 27 -20 34 -5 32 7 15 30 -2 34 -3 34 -4 33 -3 31"], [3, "3181 31869 25 -23 27 -20 33 -5 33 7 14 30 -2 34 -3 34 -3 33 -3 30"], [3, "3522 31823 -4 34 -5 33 -4 34 -5 34 -4 34"], [3, "3517 31859 -22 -25 -31 -12 -33 3 -28 18 -22 26 -13 31 0 34 12 32 26 22 33 5 33 -9 33 -28"], [3, "3582 31738 23 1 -24 -1"], [3, "3585 31823 -4 33 -4 34 -3 33 -4 34 -4 32"], [3, "3664 31749 -4 34 -4 33 -5 34 -4 34 -4 34 -4 33 -4 34 -2 16"], [3, "3704 31928 -4 24 4 -24"], [3, "3922 31864 -23 -25 -32 -12 -33 3 -29 18 -22 26 -11 32 1 34 13 31 26 21 33 5 33 -9 32 -27"], [3, "4044 31833 -30 16 -25 23 -14 31 -4 33 9 33 23 24 32 10 33 -5 28 -19 21 -26 12 -32 -2 -34 -14 -30 -27 -21 -43 -3"], [3, "4194 31824 -5 34 -5 33 -5 34 -5 33 -5 33"], [3, "4189 31872 25 -23 27 -21 33 -6 32 6 14 30 -3 34 -4 33 -5 34 -5 32"], [3, "4320 31871 25 -23 27 -20 33 -6 33 7 14 30 -3 34 -5 34 -5 33 -5 32"], [15, "756 32078 52 -1 51 -1 51 -1 51 1 50 1 49 3 51 4 50 3 51 2 52 2 51 0 52 0 51 0 50 0 48 1 49 1 47 1 48 0 48 0 49 -2 49 -2 50 -3 51 -1 50 -1 50 0 50 2 49 2 49 1 49 1 50 1 50 0 52 0 52 1 52 1 53 3 51 2 52 2 50 1 50 0 49 -2 49 -3 49 -2 50 -2 50 -1 51 -1 50 0 50 -1 49 -1 49 -2 48 -2 47 -2 48 -2 48 0 49 1 50 2 51 2 52 2 51 1 52 0 51 -1 50 -2 50 0 50 -1 50 1 51 0 51 0 52 -1 51 -3 52 -3 51 -4 51 -3 49 -2 49 -1 48 0 27 0"], [5, "321 32356 23 -3 -1 15 2 22 -2 16 -11 -4"], [5, "311 32354 9 21 1 24 1 24 -1 24 -2 24 1 23"], [5, "385 32353 5 20 -11 21 -11 21 -14 20 -6 7"], [5, "373 32415 3 24 -1 24 0 29"], [5, "391 32409 23 -2 24 -4 24 -3 11 4"], [5, "427 32352 10 18 0 24 1 24 1 24 1 24 1 24 -15 3 -11 -6"], [5, "398 32430 16 18"], [5, "585 32348 10 12 -1 24 -1 24 -2 24 -1 24 -6 21"], [5, "597 32412 23 -5 25 -3"], [5, "519 32487 23 3 24 -2 24 -3 23 -1 24 -2 24 0 17 7"], [5, "757 32351 21 11 5 7"], [5, "714 32422 23 -4 22 -10 8 11 -2 24 -1 24 11 9 21 -19"], [5, "805 32358 8 21 -4 24 -16 19"], [5, "812 32360 22 -4 13 10 -2 24 16 14 29 -2"], [5, "813 32431 24 -5 19 4 -5 23 -10 21 -18 16 -22 9 -9 1"], [5, "803 32443 20 13 16 17 18 17 22 9 32 4"], [5, "1002 32343 0 20 -15 19 -16 17 -10 8"], [5, "1007 32371 23 -7 23 -1 -10 21 -13 20 -17 18 -19 14 -21 12 -17 4"], [5, "1001 32385 21 10 19 14 21 13 22 10 23 -2 15 -2"], [5, "978 32450 12 18 4 24 5 15"], [5, "992 32450 23 -1 23 -5 24 0 4 19 -4 24 -11 11"], [5, "1005 32475 24 -4 18 -1"], [5, "1023 32449 6 21 -2 21"], [5, "1002 32500 21 -4 25 -4"], [5, "1184 32356 23 -1 24 -5 20 0"], [5, "1155 32394 24 1 23 -4 24 -4 30 -2"], [5, "1195 32366 8 19 -3 23 -10 22 -21 18"], [5, "1224 32356 7 20 -1 24 -1 26"], [5, "1264 32363 5 22 0 28"], [5, "1294 32338 9 19 -1 24 1 24 0 24 -25 -4"], [5, "1207 32462 24 2 23 -4 27 -2"], [5, "1236 32434 8 18 -1 24 -4 14"], [5, "1174 32495 23 1 24 -2 24 -2 24 -2 23 -1 22 5"], [5, "1409 32358 11 19 7 25"], [5, "1418 32359 20 -2 23 -6 16 10 -10 20"], [5, "1426 32398 21 -7 24 -5 9 2"], [5, "1374 32430 23 -1 23 -5 24 -4 23 -4 24 -3 24 -3 15 4"], [5, "1430 32425 2 19 14 6 23 -6 12 15 -5 24 -12 21 -19 -6 -7 -6"], [5, "1670 32346 -22 2 -22 10 -28 9"], [5, "1579 32400 23 0 23 -4 24 -5 23 -1"], [5, "1633 32360 10 4 -1 24 0 24 -1 24 -1 24 -1 24 -2 24"], [5, "1634 32400 -9 22 -14 19 -17 18 -14 13"], [5, "1644 32422 22 17"], [5, "1675 32403 9 17 3 23 4 26"], [5, "1692 32408 21 -6 22 -4 7 19 -11 22"], [5, "1696 32456 21 -6 28 1"], [5, "1805 32395 23 -2 31 -7"], [5, "1832 32342 8 19 -2 24 -1 24 0 24 0 24 -1 24 -11 12 -15 -8"], [5, "1790 32457 18 -7 18 -16 19 -16 6 -5"], [5, "1879 32347 11 20 3 12"], [5, "1895 32349 22 -3 20 5 -11 13"], [5, "1897 32371 22 -2 16 2"], [5, "1863 32398 8 21 2 11"], [5, "1870 32396 22 -5 -1 20"], [5, "1873 32424 25 -4"], [5, "1910 32389 11 29"], [5, "1918 32389 22 -2 3 16"], [5, "1924 32415 29 -4"], [5, "1855 32449 23 -2 24 -4 23 -4 24 -3 19 3"], [5, "1904 32423 6 19 -2 24 -1 24 2 26"], [5, "1901 32450 -14 19 -17 16 -20 11"], [5, "1913 32455 17 18 19 13 31 5"], [5, "2063 32358 4 20 -12 21 -13 20 -15 19 -8 7"], [5, "2057 32407 7 22 1 24 0 24 2 24"], [5, "2111 32349 5 19 -9 22 -12 21 -18 18"], [5, "2110 32404 24 -3 23 -6 23 -4"], [5, "2122 32408 7 19 2 23 0 24 0 24 4 21"], [5, "2133 32437 22 -8 12 0"], [5, "2139 32466 22 -8 15 0"], [5, "2315 32350 8 19 -2 24 -6 18"], [5, "2331 32380 23 -4 20 -2"], [5, "2275 32371 10 20 -2 21"], [5, "2239 32420 23 1 24 -4 24 -3 24 -3 23 -2 24 -2 23 4"], [5, "2315 32420 6 19 -2 23 -2 20"], [5, "2284 32433 -8 23 -7 15"], [5, "2356 32428 -3 21 -13 19 -17 18 -18 15 -21 12 -22 10 -12 4"], [5, "2457 32362 24 -4 20 5 -6 23 -7 29"], [5, "2462 32377 3 21 -3 24 23 -2 21 1 -4 23 -5 24 -12 19 -16 -10"], [5, "2435 32458 23 -3 20 -10 9 -4"], [5, "2517 32356 24 -3 29 -2"], [5, "2527 32359 3 22 -5 24"], [5, "2552 32356 5 15 -2 24 -2 25"], [5, "2533 32375 15 -4"], [5, "2533 32393 13 -4"], [5, "2511 32412 22 -3 23 -8 10 -5"], [5, "2568 32375 24 -3 1 14 -16 18 -12 8"], [5, "2566 32389 19 13 15 15"], [5, "2573 32424 -21 6 -31 6"], [5, "2550 32437 3 19 -2 24 -1 31"], [5, "2533 32446 -24 16"], [5, "2530 32462 -9 19 -18 12"], [5, "2585 32432 -16 21"], [5, "2558 32450 15 18 18 16 28 6"], [5, "2692 32483 10 16 -13 23"], [5, "2845 32382 -22 5 -20 12 -10 4"], [5, "2784 32428 18 -1 23 -6 23 -6 23 -5 28 -3"], [5, "2818 32399 8 13 -1 24 -1 24 -1 24 -11 12 -13 -8"], [5, "2766 32465 19 1 23 -10 22 -9 16 -7"], [5, "2850 32348 9 20 0 24 3 24 5 23 9 22 11 22 16 18 19 4 6 -29"], [5, "2895 32424 -5 21 -16 17 -21 12 -14 6"], [5, "2883 32365 25 15"], [5, "3066 32331 1 20 -13 20 -15 18 -18 17 -19 15 -17 10"], [5, "3075 32356 13 19 17 17 17 17 21 11 27 6"], [5, "3042 32415 23 0 24 -4 10 0"], [5, "3008 32441 23 1 24 -4 24 -2 24 -2 24 4"], [5, "3070 32452 -17 14 -16 18 12 6 24 -4 29 -4"], [5, "3091 32461 16 18 11 21"], [5, "3236 32353 23 -2 23 -6 29 -6"], [5, "3225 32383 14 19 6 23 5 9"], [5, "3235 32383 20 -3 24 -6 23 -5 15 12 -6 24 -4 23"], [5, "3253 32406 23 -5 19 -2"], [5, "3253 32425 19 -2 30 -6"], [5, "3259 32360 10 9 2 24 2 24 0 24 -7 23 -16 17 -22 11 -19 6"], [5, "3225 32441 23 6 20 14 19 13 21 12 23 6 24 -1 14 -1"], [5, "3421 32406 -1 24 -3 12"], [5, "3452 32400 19 14"], [5, "3433 32349 11 15 1 24 0 24 0 24 0 24 0 24 -1 29"], [5, "3476 32397 24 -3 23 -7 19 6 -5 23 -7 9"], [5, "3463 32440 24 -1 23 -5 24 -3 24 -3 20 2"], [5, "3493 32351 10 16 0 24 -1 23 -1 24 -3 24 -10 22 -18 15 -14 6"], [5, "3508 32444 12 20 16 18 17 16 24 5 9 1"], [5, "3646 32368 23 -2 23 -7 9 0"], [5, "3653 32390 24 -3 23 -5"], [5, "3635 32415 23 -3 23 -7 27 -6"], [5, "3674 32334 8 20 -1 24 -3 24 -9 22 -16 18 -7 5"], [5, "3724 32351 22 -5 2 18 7 19 11 19 -16 4 -13 -5"], [5, "3717 32353 7 18 1 24 1 27"], [5, "3668 32437 9 21 0 27"], [5, "3685 32443 17 -6 23 -4 23 -1 4 21 -2 24 -20 -8"], [5, "3703 32418 9 14 1 24 1 24 1 24 1 10"], [5, "3882 32337 3 20 -11 21 -14 20 -15 18 -7 8"], [5, "3875 32389 3 23 0 24 -2 24 0 28"], [5, "3923 32334 5 20 -9 23 -12 21 -10 14"], [5, "3922 32392 23 -7 23 -6 11 11 -12 15"], [5, "3934 32406 10 17 0 24 0 24 -5 18 -21 -10"], [5, "3909 32431 -6 23 -4 9"], [5, "3966 32433 18 15 9 17"], [5, "4124 32327 22 19"], [5, "4081 32365 -3 22 -5 19"], [5, "4090 32378 22 -7 24 -4 23 -4 24 -3 8 13 -13 15"], [5, "4104 32403 23 -1 23 -6 14 -1"], [5, "4132 32410 7 18 -1 24 4 20"], [5, "4144 32437 22 -6 11 0"], [5, "4096 32429 1 21 -13 21 -16 17 -8 6"], [5, "4105 32451 16 16 19 13 21 12 22 9 24 1 23 -3"], [5, "4306 32344 5 20 -11 21 -13 20 -15 20 -13 14"], [5, "4298 32399 5 21 0 24 -1 24 0 24"], [5, "4356 32339 25 19"], [5, "4333 32391 23 -1 23 -6 24 -6 11 -1"], [5, "4338 32421 14 25"], [5, "4393 32403 3 20 -9 22 -12 18"], [5, "4317 32474 24 -1 23 -4 24 -3 24 -3 29 3"], [5, "4539 32491 -10 17 -19 -1 -9 -17 10 -16 19 2 8 17"], [10, "4442 32840 25 0 26 0 25 0 25 0 26 0 25 0 25 0 25 0 25 0 26 0 25 -1 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0"], [10, "5126 32749 10 26 4 35"], [10, "5155 32726 10 23 2 31 2 30"], [10, "5196 32730 30 -4 22 5 -11 29 -20 23 -29 11"], [10, "5197 32748 26 15 23 20 28 13 37 1"], [10, "5156 32821 10 27 -3 31 2 12"], [10, "5172 32820 28 -3 30 -7 14 20 1 31 -1 23"], [10, "5188 32835 13 23 -4 31 -14 27 -26 14 -22 4"], [10, "5213 32896 26 15 18 20"], [10, "5416 32738 17 22 7 31 8 29 5 12"], [10, "5438 32741 28 -3 30 -7 30 -6 30 2 1 27 -6 30 -8 29 -13 0"], [10, "5462 32781 30 -7 31 -3"], [10, "5489 32741 10 25 0 31 -4 13"], [10, "5461 32827 28 -10 30 -6 13 0"], [10, "5415 32862 -7 30 -9 24"], [10, "5451 32863 14 27 23 20 30 7 31 3 27 -9 -13 -27 -6 -14"], [10, "5490 32843 28 23"], [10, "5571 32827 28 12 18 18"], [10, "5751 32722 29 10 9 8"], [10, "5702 32768 29 0 30 -5 30 -6 31 -5 19 2"], [10, "5786 32762 0 26 -18 25 -23 20 -28 12 -41 3"], [10, "5725 32787 27 13 25 19 25 18 28 14 30 3 33 -2"], [10, "5737 32865 8 26 -9 29 -20 23 -10 5"], [10, "5786 32851 9 26 0 31 1 31 2 13"], [8, "286 30144 29 -1 30 0 30 0 29 0 30 1 30 1 31 2 30 2 31 2 31 2 30 2 31 2 30 1 30 1 30 -1 29 0 29 -2 28 -1 28 -2 28 -1 28 -2 28 0 28 -1 29 0 29 0 29 0 30 0 30 0 31 -1 31 -1 31 -1 31 -2 30 -2 31 -1 30 -2 30 -1 30 -1 30 0 30 1 29 1 30 2 30 2 31 2 31 2 31 2 31 1 32 1 32 0 32 1 32 -1 31 0 31 0 31 0 31 1 30 0 29 1 29 2 29 1 28 1 29 0 29 0 29 0 29 -1 29 -2 30 -2 30 -2 30 -3 30 -2 30 -2 30 -1 29 -1 30 0 29 0 29 0 29 1 28 1 28 0 29 1 29 0 29 -1 29 0 30 -1 31 0 30 -1 32 1 31 0 32 2 32 2 32 2 31 2 31 3 31 2 31 1 31 1 30 1 29 0 30 -1 30 -1 30 -1 30 -2 30 -1 31 -1 31 0 31 -1 31 0 31 1 31 0 30 0 31 -1 29 0 30 -2 29 -1 28 -2 29 -2 28 -2 27 -2 28 -1 29 -1 28 0 29 1 29 1 30 2 30 2 30 2 31 1 30 2 31 1 30 0 31 1 30 0 29 0 30 -1 30 1 29 0 30 1 29 1 30 1 31 2 30 1 31 2 32 0 32 0 31 0 32 -1 32 -2 32 -2 32 -3 31 -2 31 -2 30 -2 30 -1 29 -1 29 0 29 0 29 1 29 0 29 1 29 0 30 0 30 -1 29 -1 31 0 30 -1 30 -1 30 0 30 0 29 1 29 2 29 2 29 2 28 2 28 3 28 2 29 1 28 2 30 0 29 0 30 -1 31 -1 30 -1 32 -1 31 -1 32 0 31 0 32 0 31 0 31 0 31 1 30 4 30 4 27 12 26 12 22 18 22 19 15 23 14 25 9 27 6 28 3 29 1 31 1 30 2 31 1 32 0 32 0 31 0 32 -1 31 -1 31 -1 30 -2 30 -2 30 -2 30 -2 30 -1 30 -2 31 -1 31 0 32 0 31 0 32 0 32 0 31 1 31 0 30 0 29 0 29 -1 28 0 28 -1 28 -1 28 0 28 -1 29 0 29 0 29 0 30 1 30 1 31 2 30 2 30 2 30 2 29 2 29 2 29 1 29 1 29 1 29 0 30 -1 30 0 31 -1 32 -1 32 -1 32 0 33 -1 32 0 32 0 32 0 30 0 31 1 30 0 29 0 29 0 30 -1 29 0 30 -2 29 -1 31 -2 30 -2 31 -2 30 -1 30 -2 30 -1 29 -1 29 -1 29 1 27 0 28 1 28 1 28 1 28 2 29 1 29 1 30 1 31 1 31 0 31 0 32 0 31 0 31 0 31 -5 30 -4 29 -13 27 -13 27 -19 22 -19 21 -24 16 -26 15 -27 9 -28 6 -29 4 -29 2 -30 2 -31 1 -31 1 -31 0 -31 -1 -32 -1 -32 -1 -32 -2 -31 -2 -31 -2 -32 -2 -30 -1 -31 -1 -30 0 -30 0 -29 0 -30 0 -30 0 -30 0 -31 -1 -30 -1 -31 -1 -31 -2 -31 -1 -31 -1 -31 -1 -31 0 -30 0 -30 1 -29 2 -29 2 -29 2 -28 3 -28 2 -28 2 -28 1 -28 1 -29 0 -28 0 -30 0 -29 -1 -30 0 -30 -1 -31 0 -30 1 -31 0 -31 1 -30 1 -30 0 -30 1 -29 -1 -30 0 -29 -2 -30 -2 -29 -2 -30 -2 -31 -3 -30 -2 -31 -1 -32 -2 -32 0 -31 0 -32 0 -32 1 -32 1 -32 2 -31 1 -31 0 -30 1 -30 0 -29 0 -29 -1 -29 0 -29 0 -29 0 -29 1 -30 2 -29 1 -30 2 -30 3 -30 2 -30 2 -30 1 -30 1 -30 0 -30 -1 -29 -1 -28 -1 -29 -2 -28 -2 -29 -2 -28 -1 -28 -1 -29 0 -29 0 -29 0 -30 0 -31 0 -31 -1 -31 0 -31 -1 -32 -1 -32 -2 -31 -2 -31 -1 -31 -2 -31 0 -30 -1 -30 1 -30 1 -30 1 -30 3 -30 2 -31 2 -30 2 -31 2 -31 1 -31 0 -31 1 -32 -1 -31 0 -31 0 -31 0 -30 0 -30 0 -29 1 -29 1 -28 1 -28 1 -28 1 -29 0 -28 0 -28 -1 -29 -2 -29 -2 -29 -2 -30 -2 -30 -3 -30 -2 -31 -2 -30 -1 -30 0 -30 0 -30 0 -30 1 -29 1 -29 1 -30 1 -29 0 -29 0 -30 -1 -30 0 -30 0 -31 -1 -31 0 -32 1 -32 1 -32 2 -32 2 -32 2 -32 2 -31 2 -31 2 -31 2 -30 0 -30 0 -29 0 -29 -1 -29 -2 -30 -1 -29 -2 -30 -1 -29 -1 -30 0 -30 -1 -31 0 -30 1 -30 0 -30 -1 -30 0 -30 -1 -29 -1 -29 -2 -28 -2 -29 -2 -28 -2 -28 -4 -27 -5 -27 -10 -25 -13 -24 -16 -21 -20 -18 -21 -14 -24 -12 -26 -6 -28 -5 -28 -2 -29 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 0 -29 0 -30 0 -28 0 -29 0 -29 -1 -29 -1 -29 -1 -30 -1 -30 -2 -31 -1 -31 -2 -32 -1 -33 -1 -32 -1 -32 0 -32 0 -32 1 -31 1 -30 2 -30 2 -30 1 -29 2 -29 2 -30 1 -30 1 -30 1 -30 0 -31 0 -31 0 -30 0 -31 0 -30 0 -29 0 -29 0 -28 1 -28 1 -27 1 -28 1 -28 1 -28 1 -29 0 -29 1 -30 0 -30 -1 -31 -1 -31 -1 -32 -2 -31 -2 -31 -2 -30 -2 -30 -2 -30 -1 -30 -2 -30 0 -30 -1 -30 0 -31 0 -31 1 -32 0 -32 1 -32 0 -32 1 -32 0 -31 -1 -31 0 -30 -1 -30 0 -29 -1 -28 0 -29 0 -28 0 -28 1 -28 1 -29 1 -30 2 -29 2 -30 2 -31 2 -30 2 -29 1 -30 2 -29 3 -29 5 -28 10 -26 13 -26 16 -22 21 -21 22 -18 26 -13 26 -12 29 -6 30 -6 29 -4 30 -4 30 -4 4 0"]];

// src/onboarding/guide-board.ts
var WELCOME_FOLDER = "Infinite Boards";
var WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8.board`;
var WELCOME_GUIDE_VERSION = 5;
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
var DiagnosticReportModal = class extends import_obsidian2.Modal {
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
        () => new import_obsidian2.Notice("\u8BCA\u65AD\u65E5\u5FD7\u5DF2\u590D\u5236\u3002", 2400),
        () => {
          text.focus();
          text.select();
          new import_obsidian2.Notice("\u8BF7\u624B\u52A8\u5168\u9009\u590D\u5236\u4E0A\u65B9\u65E5\u5FD7\u3002", 2800);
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
var RenameBoardModal = class extends import_obsidian2.Modal {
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
      new import_obsidian2.Notice(error instanceof Error ? error.message : "\u753B\u677F\u91CD\u547D\u540D\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", 5e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var SaveRecoveryModal = class extends import_obsidian2.Modal {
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
      new import_obsidian2.Notice("\u64CD\u4F5C\u5931\u8D25\u3002\u8BF7\u4FDD\u6301\u5F53\u524D\u753B\u677F\u6253\u5F00\u5E76\u68C0\u67E5\u5B58\u50A8\u7A7A\u95F4\u6216 Sync \u72B6\u6001\u3002", 6e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ConflictRecoveryModal = class extends import_obsidian2.Modal {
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
      new import_obsidian2.Notice("\u65E0\u6CD5\u6253\u5F00\u51B2\u7A81\u526F\u672C\uFF0C\u8BF7\u5728\u6587\u4EF6\u5217\u8868\u4E2D\u6309\u4E0A\u65B9\u8DEF\u5F84\u67E5\u627E\u3002", 6e3);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ImageRecoveryModal = class extends import_obsidian2.Modal {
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
          new import_obsidian2.Notice("\u79FB\u5165\u56DE\u6536\u7AD9\u5931\u8D25\uFF0C\u9644\u4EF6\u672A\u88AB\u4FEE\u6539\u3002", 5e3);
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
var RestoreBundleModal = class extends import_obsidian2.Modal {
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
        new import_obsidian2.Notice(error instanceof Error ? error.message : "\u5907\u4EFD\u6062\u590D\u5931\u8D25\uFF0C\u539F\u6587\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002", 8e3);
      });
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ExportBoardModal = class extends import_obsidian2.Modal {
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
    new import_obsidian2.Setting(this.contentEl).setName("\u5BFC\u51FA\u683C\u5F0F").setDesc("PNG \u9002\u5408\u53D1\u5FAE\u4FE1/\u63D2\u5165\u6587\u6863\uFF0CPDF \u9002\u5408\u6253\u5370\u4E0E\u5F52\u6863\u3002").addDropdown((dropdown) => dropdown.addOption("png", "PNG \u56FE\u7247\uFF08\u9AD8\u6E05\uFF09").addOption("pdf", "PDF \u6587\u6863\uFF08\u5355\u9875\u9AD8\u6E05\uFF09").setValue(this.format).onChange((value) => {
      this.format = value;
    }));
    new import_obsidian2.Setting(this.contentEl).setName("\u5BFC\u51FA\u8303\u56F4").addDropdown((dropdown) => {
      dropdown.addOption("all", "\u6574\u4E2A\u753B\u677F\u5185\u5BB9");
      if (this.hasSelection) dropdown.addOption("selection", "\u4EC5\u5F53\u524D\u9009\u4E2D\u5143\u7D20");
      dropdown.setValue(this.exportScope).onChange((value) => {
        this.exportScope = value;
      });
    });
    new import_obsidian2.Setting(this.contentEl).setName("\u6E05\u6670\u5EA6\u500D\u7387").setDesc("\u8D85\u5927\u753B\u677F\u4F1A\u81EA\u52A8\u9650\u5236\u5728 8192px \u5185\u4EE5\u4FDD\u8BC1\u8BBE\u5907\u7A33\u5B9A\u3002").addDropdown((dropdown) => dropdown.addOption("1", "1\xD7 \u6807\u51C6").addOption("2", "2\xD7 \u9AD8\u6E05\uFF08\u63A8\u8350\uFF09").addOption("3", "3\xD7 \u8D85\u6E05").setValue(String(this.scale)).onChange((value) => {
      this.scale = Number(value);
    }));
    new import_obsidian2.Setting(this.contentEl).setName("\u5305\u542B\u7EB8\u5F20\u80CC\u666F").setDesc("\u5173\u95ED\u540E PNG \u4E3A\u900F\u660E\u80CC\u666F\uFF0CPDF \u59CB\u7EC8\u4F7F\u7528\u7EAF\u767D/\u7EB8\u5F20\u5E95\u8272\u3002").addToggle((toggle) => toggle.setValue(this.includeBackground).onChange((value) => {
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
        new import_obsidian2.Notice(error instanceof Error ? error.message : "\u5BFC\u51FA\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002", 6e3);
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
    if (!(entry instanceof import_obsidian2.TFile)) throw new Error(`\u5907\u4EFD\u6587\u4EF6\u4E0D\u53EF\u7528\uFF1A${path}`);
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
var import_obsidian3 = require("obsidian");
var UnsavedRecoveryModal = class extends import_obsidian3.Modal {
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
          new import_obsidian3.Notice("\u4ECD\u65E0\u6CD5\u4FDD\u5B58\uFF0C\u4F1A\u8BDD\u6062\u590D\u5185\u5BB9\u7EE7\u7EED\u4FDD\u7559\u3002\u8BF7\u52FF\u9000\u51FA\u6216\u505C\u7528\u63D2\u4EF6\u3002", 1e4);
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
      if (entry && !(entry instanceof import_obsidian4.TFolder)) throw new Error("\u6062\u590D\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
      if (!entry) await plugin.app.vault.createFolder(root);
      const path = await restoreBoardBundle(bundleStorage(plugin.app), folder, `${root}/${makeId("restored")}`);
      new import_obsidian4.Notice(`\u5DF2\u6062\u590D\u5230\u65B0\u753B\u677F\uFF1A${path}`, 8e3);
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
      new import_obsidian4.Notice(`\u5DF2\u5207\u6362\u7EB8\u5F20\u80CC\u666F\uFF1A${PAPER_PATTERNS[next]}`, 2200);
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
var BRUSH_KINDS = ["ballpoint", "pen", "highlighter"];
function mergeFavoriteBrushes(loaded) {
  if (!Array.isArray(loaded)) return structuredClone(DEFAULT_SETTINGS.favoriteBrushes);
  const out = [];
  for (const item of loaded) {
    if (out.length >= 6) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item;
    if (typeof raw.id !== "string" || !raw.id) continue;
    const kind = raw.kind && BRUSH_KINDS.includes(raw.kind) ? raw.kind : "pen";
    out.push({ id: raw.id, ...brush(kind, raw) });
  }
  return out;
}
function mergeBoardGroups(loaded) {
  const out = {};
  if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) return out;
  for (const [docId, groupMap] of Object.entries(loaded)) {
    if (!docId || !groupMap || typeof groupMap !== "object" || Array.isArray(groupMap)) continue;
    const cleanGroups = {};
    for (const [gid, ids] of Object.entries(groupMap)) {
      if (!gid || !Array.isArray(ids)) continue;
      const validIds = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))];
      if (validIds.length >= 2) cleanGroups[gid] = validIds;
    }
    if (Object.keys(cleanGroups).length > 0) out[docId] = cleanGroups;
  }
  return out;
}
function mergeBoardBookmarks(loaded) {
  const out = {};
  if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) return out;
  for (const [docId, list] of Object.entries(loaded)) {
    if (!docId || !Array.isArray(list)) continue;
    const clean = [];
    for (const item of list) {
      if (clean.length >= 12) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const bm = item;
      if (typeof bm.id !== "string" || !bm.id || typeof bm.name !== "string" || !bm.name.trim()) continue;
      const cam = bm.camera;
      if (!cam || typeof cam.x !== "number" || !Number.isFinite(cam.x) || typeof cam.y !== "number" || !Number.isFinite(cam.y) || typeof cam.zoom !== "number" || !Number.isFinite(cam.zoom) || cam.zoom <= 0) continue;
      clean.push({ id: bm.id, name: bm.name.trim().slice(0, 24), camera: { x: cam.x, y: cam.y, zoom: Math.min(8, Math.max(0.1, cam.zoom)) } });
    }
    if (clean.length > 0) out[docId] = clean;
  }
  return out;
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
    favoriteBrushes: mergeFavoriteBrushes(loaded == null ? void 0 : loaded.favoriteBrushes),
    boardGroups: mergeBoardGroups(loaded == null ? void 0 : loaded.boardGroups),
    boardBookmarks: mergeBoardBookmarks(loaded == null ? void 0 : loaded.boardBookmarks),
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
var import_obsidian5 = require("obsidian");
var InfiniteBoardSettingTab = class extends import_obsidian5.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "\u65E0\u9650\u767D\u677F \xB7 Infinite Whiteboard" });
    containerEl.createEl("h3", { text: "\u4F7F\u7528\u6307\u5357" });
    new import_obsidian5.Setting(containerEl).setName("\u624B\u5199\u529F\u80FD\u4ECB\u7ECD\u753B\u677F").setDesc("\u968F\u65F6\u6253\u5F00\u624B\u5199\u98CE\u683C\u7684\u529F\u80FD\u5BFC\u89C8\u753B\u677F\uFF0C\u76F4\u63A5\u5728\u5E95\u90E8\u7EC3\u4E60\u533A\u8BD5\u7528\u94A2\u7B14\u3001\u8367\u5149\u7B14\u548C\u6A61\u76AE\u3002").addButton((button) => button.setButtonText("\u6253\u5F00\u4ECB\u7ECD\u753B\u677F").setCta().onClick(() => this.plugin.openWelcomeGuide()));
    new import_obsidian5.Setting(containerEl).setName("\u751F\u6210\u65B0\u7248\u5165\u95E8\u753B\u677F").setDesc("\u82E5\u4F60\u5DF2\u6709\u65E7\u7248\u5165\u95E8\u753B\u677F\uFF0C\u53EF\u53E6\u884C\u751F\u6210\u4E00\u4EFD\u5E26\u6700\u65B0\u529F\u80FD\u8BF4\u660E\u4E0E\u53CD\u9988\u5361\u7684\u526F\u672C\uFF08\u4E0D\u4F1A\u8986\u76D6\u65E7\u7248\uFF09\u3002").addButton((button) => button.setButtonText("\u751F\u6210\u65B0\u7248\u526F\u672C").onClick(() => {
      void this.plugin.createFreshWelcomeGuide();
    }));
    containerEl.createEl("h3", { text: "\u753B\u5E03\u5916\u89C2\uFF08\u7EB8\u5F20\u6A21\u677F\uFF09" });
    new import_obsidian5.Setting(containerEl).setName("\u7EB8\u5F20\u7EB9\u8DEF").setDesc("\u5207\u6362\u65B9\u683C\u3001\u70B9\u9635\u3001\u6A2A\u7EBF\u6216\u7A7A\u767D\u7EB8\u5F20\uFF08\u4EC5\u5F71\u54CD\u672C\u673A\u663E\u793A\u504F\u597D\uFF0C\u4E0D\u4FEE\u6539\u753B\u677F\u6587\u4EF6\u683C\u5F0F\uFF09\u3002").addDropdown((dropdown) => {
      for (const [key, label] of Object.entries(PAPER_PATTERNS)) dropdown.addOption(key, label);
      dropdown.setValue(this.plugin.settings.paper.pattern).onChange(async (value) => {
        this.plugin.settings.paper.pattern = value;
        await this.plugin.saveSettings();
        this.plugin.refreshOpenViews();
      });
    });
    new import_obsidian5.Setting(containerEl).setName("\u7EB8\u5F20\u5E95\u8272").setDesc("\u4FDD\u6301\u6D45\u8272\u7EB8\u9762\uFF0C\u786E\u4FDD\u9ED1\u8272\u624B\u5199\u7B14\u8FF9\u5728\u6DF1\u8272\u4E3B\u9898\u4E0B\u540C\u6837\u6E05\u6670\u53EF\u8BFB\u3002").addDropdown((dropdown) => {
      for (const [key, meta] of Object.entries(PAPER_TONES)) dropdown.addOption(key, meta.label);
      dropdown.setValue(this.plugin.settings.paper.tone).onChange(async (value) => {
        this.plugin.settings.paper.tone = value;
        await this.plugin.saveSettings();
        this.plugin.refreshOpenViews();
      });
    });
    containerEl.createEl("h3", { text: "\u667A\u80FD\u8F85\u52A9" });
    new import_obsidian5.Setting(containerEl).setName("\u624B\u5199\u505C\u987F\u81EA\u52A8\u62C9\u76F4\uFF08Hold-to-Shape\uFF09").setDesc("\u753B\u76F4\u7EBF\u3001\u7BAD\u5934\u3001\u77E9\u5F62\u6216\u5706\u65F6\uFF0C\u6536\u7B14\u524D\u539F\u5730\u505C\u987F\u7EA6 0.5 \u79D2\u81EA\u52A8\u89C4\u6574\u56FE\u5F62\uFF1B\u751F\u6210\u666E\u901A\u7B14\u8FF9\uFF0C\u5B8C\u5168\u517C\u5BB9\u65E7\u7248\u672C\u3002").addToggle((toggle) => toggle.setValue(this.plugin.settings.holdToShape).onChange(async (value) => {
      this.plugin.settings.holdToShape = value;
      await this.plugin.saveSettings();
    }));
    containerEl.createEl("h3", { text: "\u53CD\u9988\u4E0E\u8054\u7CFB\u4F5C\u8005" });
    new import_obsidian5.Setting(containerEl).setName(`\u8054\u7CFB\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`).setDesc("\u4F7F\u7528\u4E2D\u6709\u4EFB\u4F55\u5EFA\u8BAE\u3001Bug \u6216\u529F\u80FD\u60F3\u6CD5\uFF0C\u6B22\u8FCE\u76F4\u63A5\u53D1\u90AE\u4EF6\u7ED9\u8D24\u601D\u9F50\u3002\u53CD\u9988\u95EE\u9898\u65F6\u53EF\u5728\u753B\u677F\u5DE6\u4E0B\u89D2\u201C\u5DF2\u4FDD\u5B58\u201D\u8FDE\u7EED\u70B9\u51FB 5 \u4E0B\u5BFC\u51FA\u8BCA\u65AD\u65E5\u5FD7\u3002").addButton((button) => button.setButtonText("\u590D\u5236\u90AE\u7BB1").onClick(() => {
      var _a;
      void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(FEEDBACK_EMAIL).then(
        () => new import_obsidian5.Notice(`\u5DF2\u590D\u5236\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 2800),
        () => new import_obsidian5.Notice(`\u8BF7\u624B\u52A8\u590D\u5236\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 4e3)
      ));
    })).addButton((button) => button.setButtonText("\u53D1\u9001\u90AE\u4EF6").onClick(() => {
      const subject = encodeURIComponent("Infinite Whiteboard \u610F\u89C1\u53CD\u9988");
      window.open(`mailto:${FEEDBACK_EMAIL}?subject=${subject}`);
    }));
  }
};

// src/plugin/welcome-service.ts
var import_obsidian6 = require("obsidian");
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
      new import_obsidian6.Notice(fragment, 12e3);
    } catch (error) {
      console.error("Infinite Board: automatic welcome guide creation failed", error);
      if (!this.unloading) new import_obsidian6.Notice("\u65E0\u6CD5\u81EA\u52A8\u521B\u5EFA\u65E0\u9650\u767D\u677F\u5165\u95E8\uFF0C\u8BF7\u68C0\u67E5\u4ED3\u5E93\u7A7A\u95F4\u6216\u540C\u540D\u8DEF\u5F84\u540E\u91CD\u8BD5\u3002", 7e3);
    }
  }
  open() {
    if (this.openingWelcome) return;
    this.openingWelcome = this.showWelcomeBoard().catch((error) => {
      console.error("Infinite Board: welcome guide failed", error);
      if (!this.unloading) new import_obsidian6.Notice("\u65E0\u6CD5\u6253\u5F00\u65E0\u9650\u767D\u677F\u5165\u95E8\uFF0C\u8BF7\u68C0\u67E5\u4ED3\u5E93\u7A7A\u95F4\u6216\u540C\u540D\u6587\u4EF6\u540E\u91CD\u8BD5\u3002", 7e3);
    }).finally(() => {
      this.openingWelcome = null;
    });
  }
  async createFresh() {
    try {
      let targetPath = WELCOME_BOARD_LATEST_PATH;
      if (this.app.vault.getAbstractFileByPath(targetPath)) {
        const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
        targetPath = (0, import_obsidian6.normalizePath)(`${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8 (v${WELCOME_GUIDE_VERSION} ${stamp}).board`);
        if (this.app.vault.getAbstractFileByPath(targetPath)) {
          targetPath = (0, import_obsidian6.normalizePath)(`${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8 (v${WELCOME_GUIDE_VERSION} ${stamp} ${makeId("guide")}).board`);
        }
      }
      const { file } = await this.createWelcomeGuide(targetPath);
      if (this.unloading) return;
      const workspace = this.app.workspace;
      const existing = workspace.getLeavesOfType(this.viewType).find((leaf) => leaf.view instanceof import_obsidian6.FileView && leaf.view.file === file);
      if (existing) await workspace.revealLeaf(existing);
      else await workspace.getLeaf("tab").openFile(file);
      new import_obsidian6.Notice(`\u5DF2\u751F\u6210\u65B0\u7248\u624B\u5199\u4ECB\u7ECD\uFF1A${file.path}`, 5e3);
    } catch (error) {
      console.error("Infinite Board: fresh welcome guide creation failed", error);
      new import_obsidian6.Notice("\u65E0\u6CD5\u521B\u5EFA\u65B0\u7248\u5165\u95E8\u753B\u677F\uFF0C\u8BF7\u68C0\u67E5\u540C\u540D\u6587\u4EF6\u6216\u5B58\u50A8\u7A7A\u95F4\u3002", 6e3);
    }
  }
  async resolveLatestGuidePath() {
    const existing = this.app.vault.getAbstractFileByPath(WELCOME_BOARD_PATH);
    if (!existing) return WELCOME_BOARD_PATH;
    if (existing instanceof import_obsidian6.TFile) {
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
        if (entry && !(entry instanceof import_obsidian6.TFile)) throw new Error(`Guide path is occupied: ${path}`);
        return entry instanceof import_obsidian6.TFile ? entry : null;
      },
      ensureFolder: async (path) => {
        checkActive();
        const entry = vault.getAbstractFileByPath(path);
        if (entry instanceof import_obsidian6.TFolder) return;
        if (entry) throw new Error(`Guide folder path is occupied: ${path}`);
        try {
          await vault.createFolder(path);
        } catch (error) {
          if (!(vault.getAbstractFileByPath(path) instanceof import_obsidian6.TFolder)) throw error;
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
    const existing = workspace.getLeavesOfType(this.viewType).find((leaf) => leaf.view instanceof import_obsidian6.FileView && leaf.view.file === file);
    if (existing) await workspace.revealLeaf(existing);
    else await workspace.getLeaf("tab").openFile(file);
  }
};
async function saveEmergencyUnsavedSnapshot(app, recovery, snapshot) {
  const slash = snapshot.sourcePath.lastIndexOf("/");
  const basename = snapshot.sourcePath.slice(slash + 1).replace(/\.board$/i, "");
  const root = "Infinite Board Recoveries";
  const existing = app.vault.getAbstractFileByPath(root);
  if (existing && !(existing instanceof import_obsidian6.TFolder)) throw new Error("Recovery root is not a directory");
  if (!existing) await app.vault.createFolder(root);
  const path = (0, import_obsidian6.normalizePath)(`${root}/${basename} (\u4F1A\u8BDD\u6062\u590D ${makeId("copy")}).board`);
  const board = parseBoard(snapshot.raw);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) throw new Error("Emergency recovery verification failed");
  recovery.complete(snapshot);
  new import_obsidian6.Notice(`\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u53E6\u5B58\u5E76\u9A8C\u8BC1\uFF1A${path}`, 8e3);
}

// src/view/infinite-board-view.ts
var import_obsidian19 = require("obsidian");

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
var import_obsidian8 = require("obsidian");

// src/ui/diagnostics-panel.ts
var import_obsidian7 = require("obsidian");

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
  const mode = import_obsidian7.Platform.isDesktopApp ? "desktop-app" : import_obsidian7.Platform.isMobileApp ? "mobile-app" : import_obsidian7.Platform.isDesktop ? "desktop" : "mobile";
  const os = import_obsidian7.Platform.isIosApp ? "ios" : import_obsidian7.Platform.isAndroidApp ? "android" : import_obsidian7.Platform.isMacOS ? "macos" : import_obsidian7.Platform.isWin ? "windows" : import_obsidian7.Platform.isLinux ? "linux" : "unknown";
  const screen2 = import_obsidian7.Platform.isTablet ? "tablet" : import_obsidian7.Platform.isPhone ? "phone" : "screen";
  return `${mode}/${os}/${screen2}${import_obsidian7.Platform.isSafari ? "/safari" : ""}`;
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
    (0, import_obsidian7.setIcon)(close, "x");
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
      new import_obsidian7.Notice("\u8F93\u5165\u8BCA\u65AD\u65E5\u5FD7\u5DF2\u590D\u5236\uFF0C\u8BF7\u76F4\u63A5\u7C98\u8D34\u53D1\u7ED9\u6211\u3002", 3500);
    } catch (error) {
      console.error("Infinite Board: diagnostic copy failed", error);
      new DiagnosticReportModal(this.app, report).open();
      new import_obsidian7.Notice("\u81EA\u52A8\u590D\u5236\u5931\u8D25\uFF0C\u5DF2\u6253\u5F00\u53EF\u624B\u52A8\u590D\u5236\u7684\u65E5\u5FD7\u3002", 4500);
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
  const stylesheetPath = (0, import_obsidian8.normalizePath)(`${app.vault.configDir}/plugins/${pluginId}/styles.css`);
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
  expandSelected(elements, extraIds) {
    let added = false;
    for (const id of extraIds) {
      if (!this.ids.has(id)) {
        this.ids.add(id);
        added = true;
      }
    }
    if (!added) return;
    if (this.ids.size !== 1) this.imageEditMode = null;
    if (this.drag) {
      for (const element of elements) {
        if (this.ids.has(element.id) && !this.drag.originals.has(element.id)) {
          this.drag.originals.set(element.id, structuredClone(element));
        }
      }
      this.drag.baseSelection = new Set(this.ids);
    }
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
var import_obsidian9 = require("obsidian");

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
    const folderPath = (0, import_obsidian9.normalizePath)(`${(_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : ""}/${file.basename}.assets`);
    const folder = this.host.app.vault.getAbstractFileByPath(folderPath);
    const candidates = folder instanceof import_obsidian9.TFolder ? folder.children.filter((child) => child instanceof import_obsidian9.TFile && looksLikeImage(child.name)).map((child) => child.path) : [];
    const health = this.host.boardAssets.inspect(
      this.host.getData().elements,
      candidates,
      (path) => this.host.app.vault.getAbstractFileByPath(path) instanceof import_obsidian9.TFile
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
    const folder = (0, import_obsidian9.normalizePath)(`${parent}/${file.basename}.assets`);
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
      new import_obsidian9.Notice("\u65E0\u6CD5\u521B\u5EFA\u753B\u5E03\u9644\u4EF6\u76EE\u5F55\uFF0C\u56FE\u7247\u672A\u5BFC\u5165\u3002", 5e3);
      return;
    } finally {
      this.host.imageImportTasks.delete(task);
    }
    if (!task.active || result.cancelled || !this.host.isEditingAllowed()) {
      this.notifyInterruptedImport(task, result.writtenPaths.length);
      return;
    }
    if (files.length > 1) new import_obsidian9.Notice(`\u6B63\u5728\u5BFC\u5165 ${files.length} \u5F20\u56FE\u7247\u2026`, 2500);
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
      new import_obsidian9.Notice(`\u5DF2\u63D2\u5165 ${result.images.length} \u5F20\u56FE\u7247${result.failures.length ? `\uFF0C${result.failures.length} \u5F20\u5931\u8D25` : ""}\u3002`, 4e3);
    } else {
      new import_obsidian9.Notice("\u56FE\u7247\u5BFC\u5165\u5931\u8D25\uFF0C\u8BF7\u6362\u7528 PNG \u6216 JPEG \u540E\u91CD\u8BD5\u3002", 5e3);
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
      new import_obsidian9.Notice(`\u753B\u677F ${task.file.path} \u7684\u56FE\u7247\u5BFC\u5165\u5DF2\u505C\u6B62\uFF0C\u672A\u5199\u5165\u9644\u4EF6\u3002`, 6e3);
      return;
    }
    const currentFolder = (0, import_obsidian9.normalizePath)(`${(_b = (_a = task.file.parent) == null ? void 0 : _a.path) != null ? _b : ""}/${task.file.basename}.assets`);
    const recovery = currentFolder === task.folderPath ? "\u53EF\u5728\u539F\u753B\u677F\u4F7F\u7528\u201C\u68C0\u67E5\u5E76\u6062\u590D\u5F53\u524D\u753B\u677F\u56FE\u7247\u201D\u3002" : "\u753B\u677F\u53EF\u80FD\u5DF2\u91CD\u547D\u540D\uFF0C\u8BF7\u4FDD\u7559\u65E7\u9644\u4EF6\u76EE\u5F55\u5E76\u6309\u8DEF\u5F84\u67E5\u627E\u3002";
    new import_obsidian9.Notice(`\u753B\u677F ${task.file.path} \u7684\u5BFC\u5165\u5DF2\u505C\u6B62\uFF1B${writtenCount} \u4E2A\u9644\u4EF6\u4FDD\u7559\u5728 ${task.folderPath}\u3002${recovery}`, 1e4);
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
      if (entry instanceof import_obsidian9.TFile) {
        await this.host.app.vault.trash(entry, true);
        trashed += 1;
      }
    }
    new import_obsidian9.Notice(`\u5DF2\u5C06 ${trashed} \u4E2A\u672A\u5173\u8054\u9644\u4EF6\u79FB\u5165\u7CFB\u7EDF\u56DE\u6536\u7AD9\uFF08\u53EF\u4ECE\u56DE\u6536\u7AD9\u627E\u56DE\uFF09\u3002`, 5e3);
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
      if (this.host.boardSession.isCurrent(session)) new import_obsidian9.Notice("\u56FE\u7247\u6062\u590D\u5931\u8D25\uFF0C\u539F\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002", 5e3);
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
        return file instanceof import_obsidian9.TFile ? readImageUrlDimensions(this.host.app.vault.getResourcePath(file)) : null;
      },
      createId: () => makeId("image"),
      now: () => (/* @__PURE__ */ new Date()).toISOString()
    });
    if (prepared.cancelled || !active()) return;
    const recovered = prepared.images;
    if (prepared.failedPaths.length) new import_obsidian9.Notice(`\u6709 ${prepared.failedPaths.length} \u5F20\u56FE\u7247\u672A\u80FD\u6062\u590D\uFF0C\u539F\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002`, 5e3);
    if (!recovered.length) {
      new import_obsidian9.Notice("\u672A\u627E\u5230\u53EF\u6062\u590D\u7684\u56FE\u7247\u9644\u4EF6\u3002", 3500);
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
    new import_obsidian9.Notice(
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
  async renderElementsToBlob(sourceElements, scale, mime, drawBackground) {
    const plan = planExportDimensions(sourceElements, scale);
    if (!plan) return null;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = plan.pixelWidth;
    exportCanvas.height = plan.pixelHeight;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) throw new Error("\u65E0\u6CD5\u521B\u5EFA\u5BFC\u51FA\u753B\u5E03");
    const settings = this.host.getSettings();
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
        if (!(entry instanceof import_obsidian9.TFile)) return;
        const img = await loadTemporaryImage(this.host.app.vault.getResourcePath(entry), 5e3);
        if (img) tempImages.set(path, img);
      }));
    }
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
      const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, mime, mime === "image/jpeg" ? 0.92 : void 0));
      if (!blob) throw new Error(mime === "image/png" ? "PNG \u7F16\u7801\u5931\u8D25" : "PDF \u56FE\u50CF\u7F16\u7801\u5931\u8D25");
      return { blob, pixelWidth: plan.pixelWidth, pixelHeight: plan.pixelHeight, cssWidth: plan.cssWidth, cssHeight: plan.cssHeight };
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
  }
  async copySelectionAsImage(scope = "selection") {
    const file = this.host.getFile();
    if (!file) return;
    const selected = this.host.getSelectedElements();
    const sourceElements = scope === "selection" && selected.length > 0 ? selected : this.host.getData().elements;
    const rendered = await this.renderElementsToBlob(sourceElements, 2, "image/png", true);
    if (!rendered) {
      new import_obsidian9.Notice("\u5F53\u524D\u8303\u56F4\u6CA1\u6709\u53EF\u590D\u5236\u7684\u5185\u5BB9\u3002", 3e3);
      return;
    }
    const clipboard = navigator.clipboard;
    if (typeof ClipboardItem !== "undefined" && typeof (clipboard == null ? void 0 : clipboard.write) === "function") {
      try {
        await clipboard.write([new ClipboardItem({ "image/png": rendered.blob })]);
        new import_obsidian9.Notice(`\u5DF2\u5C06\u9009\u4E2D\u533A\u57DF\u590D\u5236\u4E3A\u9AD8\u6E05\u56FE\u7247\uFF08${rendered.pixelWidth}\xD7${rendered.pixelHeight}\uFF09\u3002`, 3500);
        return;
      } catch (error) {
        console.error("Infinite Board: clipboard image write failed, falling back to export file", error);
      }
    }
    const exportFolder = "Infinite Board Exports";
    const existingFolder = this.host.app.vault.getAbstractFileByPath(exportFolder);
    if (existingFolder && !(existingFolder instanceof import_obsidian9.TFolder)) throw new Error("\u5BFC\u51FA\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
    if (!existingFolder) await this.host.app.vault.createFolder(exportFolder);
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const targetPath = (0, import_obsidian9.normalizePath)(`${exportFolder}/${file.basename}-\u9009\u533A-${stamp}.png`);
    await this.host.app.vault.createBinary(targetPath, await rendered.blob.arrayBuffer());
    new import_obsidian9.Notice(`\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u76F4\u63A5\u5199\u5165\u56FE\u7247\u526A\u8D34\u677F\uFF0C\u5DF2\u53E6\u5B58\u4E3A\uFF1A${targetPath}`, 6e3);
  }
  async exportBoard(options) {
    const file = this.host.getFile();
    if (!file) return;
    const sourceElements = options.scope === "selection" ? this.host.getSelectedElements() : this.host.getData().elements;
    const drawBackground = options.includeBackground || options.format === "pdf";
    const rendered = await this.renderElementsToBlob(
      sourceElements,
      options.scale,
      options.format === "png" ? "image/png" : "image/jpeg",
      drawBackground
    );
    if (!rendered) {
      new import_obsidian9.Notice("\u5F53\u524D\u8303\u56F4\u6CA1\u6709\u53EF\u5BFC\u51FA\u7684\u5185\u5BB9\u3002", 3500);
      return;
    }
    const exportFolder = "Infinite Board Exports";
    const existingFolder = this.host.app.vault.getAbstractFileByPath(exportFolder);
    if (existingFolder && !(existingFolder instanceof import_obsidian9.TFolder)) throw new Error("\u5BFC\u51FA\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
    if (!existingFolder) await this.host.app.vault.createFolder(exportFolder);
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const ext = options.format === "pdf" ? "pdf" : "png";
    const targetPath = (0, import_obsidian9.normalizePath)(`${exportFolder}/${file.basename}-${stamp}.${ext}`);
    let bytes;
    if (options.format === "png") {
      bytes = await rendered.blob.arrayBuffer();
    } else {
      const jpeg = new Uint8Array(await rendered.blob.arrayBuffer());
      const pdf = buildSinglePagePdfFromJpeg(jpeg, rendered.pixelWidth, rendered.pixelHeight, rendered.cssWidth, rendered.cssHeight);
      bytes = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength);
    }
    await this.host.app.vault.createBinary(targetPath, bytes);
    new import_obsidian9.Notice(`\u5DF2\u5BFC\u51FA\u4E3A\uFF1A${targetPath}\uFF08${rendered.pixelWidth}\xD7${rendered.pixelHeight}\uFF09`, 6e3);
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
    const path = (0, import_obsidian9.normalizePath)(`${parent}/${file.basename} (\u5B89\u5168\u4FEE\u590D ${stamp} ${makeId("fix")}).${BOARD_EXTENSION}`);
    const raw = serializeBoard(repaired.board);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("\u5B89\u5168\u4FEE\u590D\u526F\u672C\u6821\u9A8C\u5931\u8D25\u3002");
    const warningNote = repaired.warnings.length ? `\uFF08\u5DF2\u4FEE\u590D/\u8DF3\u8FC7 ${repaired.warnings.length} \u9879\u5F02\u5E38\uFF09` : "";
    new import_obsidian9.Notice(`\u539F\u6587\u4EF6\u672A\u4FEE\u6539\u3002\u5DF2\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C${warningNote}\uFF1A${path}`, 9e3);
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
      new import_obsidian9.Notice("\u6E90\u6587\u4EF6\u65E0\u6CD5\u89E3\u6790\uFF0C\u8BF7\u5148\u4FDD\u7559\u539F\u6587\u4EF6\u5E76\u4F7F\u7528\u6062\u590D\u9009\u9879\u3002", 6e3);
      return;
    }
    try {
      const root = "Infinite Board Backups";
      const entry = this.host.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof import_obsidian9.TFolder)) throw new Error("\u5907\u4EFD\u76EE\u5F55\u88AB\u540C\u540D\u6587\u4EF6\u5360\u7528\u3002");
      if (!entry) await this.host.app.vault.createFolder(root);
      const folder = `${root}/${makeId("backup")}`;
      const result = await createBoardBundle(bundleStorage(this.host.app), { folder, sourcePath, raw });
      new import_obsidian9.Notice(
        result.complete ? `\u5B8C\u6574\u5907\u4EFD\u5DF2\u9A8C\u8BC1\uFF1A${folder}` : `\u5907\u4EFD\u4E0D\u5B8C\u6574\uFF0C${result.missingPaths.length} \u4E2A\u56FE\u7247\u9644\u4EF6\u672A\u80FD\u590D\u5236\uFF1A${folder}\u3002\u8BF7\u4FDD\u7559\u539F\u4EF6\u5E76\u91CD\u8BD5\u3002`,
        1e4
      );
    } catch (error) {
      console.error("Infinite Board: complete backup failed", error);
      new import_obsidian9.Notice("\u5B8C\u6574\u5907\u4EFD\u5931\u8D25\uFF0C\u539F\u753B\u677F\u53CA\u9644\u4EF6\u4FDD\u6301\u4E0D\u53D8\u3002\u8BF7\u68C0\u67E5\u7A7A\u95F4\u4E0E\u540C\u6B65\u72B6\u6001\u3002", 8e3);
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
var import_obsidian10 = require("obsidian");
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
    (0, import_obsidian10.setIcon)(close, "x");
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
    const presetSection = this.panel.createDiv({ cls: "infinite-board-brush-section infinite-board-preset-section" });
    presetSection.createDiv({ cls: "infinite-board-brush-label", text: "\u5E38\u7528\u7B14\u5237" });
    const presetRow = presetSection.createDiv({ cls: "infinite-board-preset-row", attr: { role: "group", "aria-label": "\u5E38\u7528\u7B14\u5237\u6536\u85CF" } });
    const shortKind = { ballpoint: "\u5706\u73E0", pen: "\u94A2\u7B14", highlighter: "\u8367\u5149" };
    for (const preset of this.settings.favoriteBrushes) {
      const chip = presetRow.createEl("button", {
        cls: "infinite-board-preset-chip",
        attr: {
          type: "button",
          "aria-label": `\u5207\u6362\u9884\u8BBE\uFF1A${shortKind[preset.kind]} ${preset.size}px ${preset.color}`,
          "data-preset-id": preset.id
        }
      });
      const dot = chip.createSpan({ cls: "infinite-board-preset-dot", attr: { "aria-hidden": "true" } });
      dot.style.setProperty("--preset-color", preset.color);
      chip.createSpan({ cls: "infinite-board-preset-label", text: `${shortKind[preset.kind]} ${preset.size}` });
      const remove = chip.createSpan({
        cls: "infinite-board-preset-remove",
        attr: { role: "button", "aria-label": "\u5220\u9664\u5E38\u7528\u7B14\u5237", title: "\u79FB\u9664" }
      });
      (0, import_obsidian10.setIcon)(remove, "x");
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.settings.favoriteBrushes = this.settings.favoriteBrushes.filter((item) => item.id !== preset.id);
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
      chip.addEventListener("click", () => {
        this.actions.applyPreset(preset);
      }, { signal });
    }
    if (this.settings.favoriteBrushes.length < 6) {
      const addPreset = presetRow.createEl("button", {
        cls: "infinite-board-preset-add",
        text: "+ \u6536\u85CF",
        attr: { type: "button", "aria-label": "\u6536\u85CF\u5F53\u524D\u7B14\u5237\u4E3A\u5E38\u7528\u9884\u8BBE" }
      });
      addPreset.addEventListener("click", () => {
        const id = `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        this.settings.favoriteBrushes = [...this.settings.favoriteBrushes, { id, ...structuredClone(brush2) }].slice(0, 6);
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
    }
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

// src/ui/board-minimap.ts
var import_obsidian11 = require("obsidian");
var MAP_WIDTH = 176;
var MAP_HEIGHT = 104;
var PADDING = 120;
var BoardMinimapView = class {
  constructor(container, host) {
    this.container = container;
    this.host = host;
    this.canvas = null;
    this.bookmarksRow = null;
    this.timer = 0;
    this.lastDrawAt = 0;
    this.dragging = false;
    this.lastTransform = null;
  }
  build(uiEvents, onClose) {
    this.container.empty();
    this.container.hidden = true;
    uiEvents.registerDomEvent(this.container, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(this.container, "touchstart", (event) => event.stopPropagation(), { passive: true });
    const header = this.container.createDiv({ cls: "infinite-board-minimap-header" });
    header.createSpan({ cls: "infinite-board-minimap-title", text: "\u5BFC\u822A\u5730\u56FE" });
    const actions = header.createDiv({ cls: "infinite-board-minimap-actions" });
    const addBtn = actions.createEl("button", {
      cls: "infinite-board-minimap-add",
      text: "+ \u4E66\u7B7E",
      attr: { type: "button", "aria-label": "\u4FDD\u5B58\u5F53\u524D\u4F4D\u7F6E\u4E3A\u4E66\u7B7E" }
    });
    const closeBtn = actions.createEl("button", {
      cls: "infinite-board-minimap-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u5BFC\u822A\u5730\u56FE", title: "\u5173\u95ED" }
    });
    (0, import_obsidian11.setIcon)(closeBtn, "x");
    uiEvents.registerDomEvent(addBtn, "click", () => this.addBookmark());
    uiEvents.registerDomEvent(closeBtn, "click", onClose);
    const canvas = this.container.createEl("canvas", {
      cls: "infinite-board-minimap-canvas",
      attr: { width: String(MAP_WIDTH * 2), height: String(MAP_HEIGHT * 2), "aria-label": "\u753B\u5E03\u7F29\u7565\u5BFC\u822A\u56FE" }
    });
    this.canvas = canvas;
    const panFromEvent = (event) => {
      const transform = this.lastTransform;
      if (!transform) return;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / Math.max(1, rect.width) * MAP_WIDTH;
      const y = (event.clientY - rect.top) / Math.max(1, rect.height) * MAP_HEIGHT;
      const worldX = transform.bounds.minX + (x - transform.offsetX) / transform.scale;
      const worldY = transform.bounds.minY + (y - transform.offsetY) / transform.scale;
      this.host.panCameraCenterTo(worldX, worldY);
    };
    uiEvents.registerDomEvent(canvas, "pointerdown", (event) => {
      event.preventDefault();
      this.dragging = true;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (e) {
      }
      panFromEvent(event);
    });
    uiEvents.registerDomEvent(canvas, "pointermove", (event) => {
      if (!this.dragging) return;
      panFromEvent(event);
    });
    const stopDrag = () => {
      this.dragging = false;
    };
    uiEvents.registerDomEvent(canvas, "pointerup", stopDrag);
    uiEvents.registerDomEvent(canvas, "pointercancel", stopDrag);
    this.bookmarksRow = this.container.createDiv({ cls: "infinite-board-bookmark-row" });
    this.renderBookmarks();
  }
  get isOpen() {
    return !this.container.hidden;
  }
  toggle() {
    this.container.hidden = !this.container.hidden;
    if (!this.container.hidden) {
      this.renderBookmarks();
      this.drawNow();
    }
  }
  hide() {
    this.container.hidden = true;
    this.clearTimer();
  }
  scheduleUpdate() {
    if (this.container.hidden || this.timer) return;
    const delay = Math.max(0, 120 - (performance.now() - this.lastDrawAt));
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.drawNow();
    }, delay);
  }
  dispose() {
    this.clearTimer();
    this.dragging = false;
    this.lastTransform = null;
  }
  clearTimer() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
  }
  addBookmark() {
    const existing = this.host.getBookmarks();
    if (existing.length >= 12) {
      new import_obsidian11.Notice("\u6BCF\u5F20\u753B\u677F\u6700\u591A\u4FDD\u5B58 12 \u4E2A\u533A\u57DF\u4E66\u7B7E\u3002", 2600);
      return;
    }
    const camera = this.host.getData().camera;
    const next = {
      id: makeId("bm"),
      name: `\u533A\u57DF ${existing.length + 1}`,
      camera: { x: camera.x, y: camera.y, zoom: camera.zoom }
    };
    this.host.setBookmarks([...existing, next]);
    this.host.saveSettings();
    this.renderBookmarks();
    this.drawNow();
    new import_obsidian11.Notice(`\u5DF2\u4FDD\u5B58\u4E66\u7B7E\uFF1A${next.name}`, 2e3);
  }
  renderBookmarks() {
    const row = this.bookmarksRow;
    if (!row) return;
    row.empty();
    const bookmarks = this.host.getBookmarks();
    row.hidden = bookmarks.length === 0;
    for (const bm of bookmarks) {
      const chip = row.createEl("button", {
        cls: "infinite-board-bookmark-chip",
        attr: { type: "button", "aria-label": `\u8DF3\u8F6C\u5230${bm.name}`, "data-bookmark-id": bm.id }
      });
      chip.createSpan({ text: bm.name });
      const remove = chip.createSpan({ cls: "infinite-board-bookmark-remove", attr: { role: "button", "aria-label": "\u5220\u9664\u4E66\u7B7E" } });
      (0, import_obsidian11.setIcon)(remove, "x");
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.host.setBookmarks(this.host.getBookmarks().filter((item) => item.id !== bm.id));
        this.host.saveSettings();
        this.renderBookmarks();
        this.drawNow();
      });
      chip.addEventListener("click", () => {
        this.host.jumpToCamera({ ...bm.camera });
        this.drawNow();
      });
    }
  }
  drawNow() {
    var _a, _b, _c, _d, _e, _f, _g;
    const canvas = this.canvas;
    if (!canvas || this.container.hidden) return;
    this.lastDrawAt = performance.now();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = paperBackgroundColor(this.host.getPaper());
    ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
    const data = this.host.getData();
    const canvasSize = this.host.getCanvasSize();
    const viewWorld = {
      minX: -data.camera.x / data.camera.zoom,
      minY: -data.camera.y / data.camera.zoom,
      maxX: (Math.max(1, canvasSize.width) - data.camera.x) / data.camera.zoom,
      maxY: (Math.max(1, canvasSize.height) - data.camera.y) / data.camera.zoom
    };
    const contentBounds = unionBounds(data.elements);
    const bounds = contentBounds ? {
      minX: Math.min(contentBounds.minX, viewWorld.minX) - PADDING,
      minY: Math.min(contentBounds.minY, viewWorld.minY) - PADDING,
      maxX: Math.max(contentBounds.maxX, viewWorld.maxX) + PADDING,
      maxY: Math.max(contentBounds.maxY, viewWorld.maxY) + PADDING
    } : {
      minX: viewWorld.minX - PADDING,
      minY: viewWorld.minY - PADDING,
      maxX: viewWorld.maxX + PADDING,
      maxY: viewWorld.maxY + PADDING
    };
    const worldW = Math.max(1, bounds.maxX - bounds.minX);
    const worldH = Math.max(1, bounds.maxY - bounds.minY);
    const scale = Math.min((MAP_WIDTH - 8) / worldW, (MAP_HEIGHT - 8) / worldH);
    const offsetX = (MAP_WIDTH - worldW * scale) / 2;
    const offsetY = (MAP_HEIGHT - worldH * scale) / 2;
    this.lastTransform = { bounds, scale, offsetX, offsetY };
    const toX = (wx) => offsetX + (wx - bounds.minX) * scale;
    const toY = (wy) => offsetY + (wy - bounds.minY) * scale;
    for (const element of data.elements) {
      if (element.type === "image") {
        ctx.fillStyle = "rgba(0, 122, 255, 0.22)";
        ctx.strokeStyle = "rgba(0, 122, 255, 0.5)";
        ctx.lineWidth = 0.8;
        const x = toX(element.x);
        const y = toY(element.y);
        const w = Math.max(2, element.width * scale);
        const h = Math.max(2, element.height * scale);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if (element.points.length > 0) {
        ctx.strokeStyle = (_b = (_a = element.brush) == null ? void 0 : _a.color) != null ? _b : element.color;
        ctx.globalAlpha = Math.min(0.85, (_e = (_d = (_c = element.brush) == null ? void 0 : _c.opacity) != null ? _d : element.opacity) != null ? _e : 1);
        ctx.lineWidth = Math.max(0.8, Math.min(2.2, ((_g = (_f = element.brush) == null ? void 0 : _f.size) != null ? _g : element.size) * scale));
        ctx.beginPath();
        const step = Math.max(1, Math.floor(element.points.length / 24));
        for (let i = 0; i < element.points.length; i += step) {
          const px = toX(element.points[i].x);
          const py = toY(element.points[i].y);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        const last = element.points[element.points.length - 1];
        ctx.lineTo(toX(last.x), toY(last.y));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    for (const bm of this.host.getBookmarks()) {
      const cx = (Math.max(1, canvasSize.width) / 2 - bm.camera.x) / bm.camera.zoom;
      const cy = (Math.max(1, canvasSize.height) / 2 - bm.camera.y) / bm.camera.zoom;
      ctx.fillStyle = "#ff3b30";
      ctx.beginPath();
      ctx.arc(toX(cx), toY(cy), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const vx = toX(viewWorld.minX);
    const vy = toY(viewWorld.minY);
    const vw = Math.max(6, (viewWorld.maxX - viewWorld.minX) * scale);
    const vh = Math.max(6, (viewWorld.maxY - viewWorld.minY) * scale);
    ctx.fillStyle = "rgba(0, 122, 255, 0.10)";
    ctx.strokeStyle = "#007aff";
    ctx.lineWidth = 1.4;
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeRect(vx, vy, vw, vh);
  }
};

// src/ui/canvas-paste-controller.ts
var import_obsidian12 = require("obsidian");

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
    (0, import_obsidian12.setIcon)(paste.createSpan({ cls: "infinite-board-canvas-paste-icon" }), "clipboard-paste");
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
    (0, import_obsidian12.setIcon)(cancel, "x");
    uiEvents.registerDomEvent(this.target, "paste", (event) => void this.onPaste(event));
    uiEvents.registerDomEvent(this.target, "input", () => {
      if (this.target.textContent) this.target.setText("");
    });
    uiEvents.registerDomEvent(this.target, "click", () => {
      if (useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet)) this.requestSystemPasteFromToolbarGesture();
    });
    uiEvents.registerDomEvent(this.menu, "touchstart", (event) => event.stopPropagation(), { passive: true });
    uiEvents.registerDomEvent(paste, "click", () => {
      if (useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet)) {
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
    if (useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet) && this.host.getTouchCount() > 0) {
      this.cancelLongPress();
      return;
    }
    this.cancelLongPress();
    const point = this.host.eventPoint(event);
    const directSystemPaste = useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet);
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
    const requestSystemPaste = press.ready && useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet);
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
    if (useSystemPasteTarget(import_obsidian12.Platform.isIosApp, import_obsidian12.Platform.isTablet)) {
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
    if (import_obsidian12.Platform.isIosApp && !this.menu.hidden) return;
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
        new import_obsidian12.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7528\u7684\u56FE\u7247\u3002", 3500);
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
        new import_obsidian12.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7C98\u8D34\u7684\u56FE\u7247\u3002", 3500);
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
var import_obsidian13 = require("obsidian");
var SINGLE_IMAGE_ACTIONS = /* @__PURE__ */ new Set(["duplicate", "crop", "rotate", "lock", "open", "copy-image", "ungroup", "delete"]);
var MULTI_IMAGE_ACTIONS = /* @__PURE__ */ new Set([
  "group",
  "ungroup",
  "align-left",
  "align-center-x",
  "align-right",
  "align-top",
  "align-center-y",
  "align-bottom",
  "distribute-horizontal",
  "distribute-vertical",
  "grid-arrange",
  "copy-image",
  "duplicate",
  "delete"
]);
var STROKE_STYLE_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30", "#8e44ad"];
var SelectionToolbarView = class {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.el = null;
    this.stylePopover = null;
    this.styleOpen = false;
    this.buttons = /* @__PURE__ */ new Map();
  }
  build(parent, uiEvents) {
    this.buttons.clear();
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    const actions = [
      ["stroke-style", "palette", "\u4FEE\u6539\u7B14\u8FF9\u989C\u8272\u4E0E\u7C97\u7EC6", () => {
        this.styleOpen = !this.styleOpen;
        this.update();
      }],
      ["group", "group", "\u7EC4\u5408\u9009\u4E2D\u5143\u7D20", () => this.callbacks.groupSelection()],
      ["ungroup", "ungroup", "\u53D6\u6D88\u7EC4\u5408", () => this.callbacks.ungroupSelection()],
      ["duplicate", "copy-plus", "\u5EFA\u7ACB\u526F\u672C", () => this.callbacks.duplicate()],
      ["crop", "crop", "\u88C1\u526A", () => this.callbacks.toggleImageEditMode("crop")],
      ["rotate", "rotate-cw", "\u65CB\u8F6C", () => this.callbacks.toggleImageEditMode("rotate")],
      ["lock", "lock-keyhole", "\u9501\u5B9A", () => this.callbacks.toggleLock()],
      ["open", "image", "\u6253\u5F00\u56FE\u7247\u67E5\u770B", () => this.callbacks.openImage()],
      ["copy-image", "clipboard-copy", "\u590D\u5236\u4E3A\u9AD8\u6E05\u56FE\u7247", () => this.callbacks.copySelectionAsImage()],
      ["align-left", "align-start-vertical", "\u5DE6\u5BF9\u9F50", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "\u6C34\u5E73\u5C45\u4E2D", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "\u53F3\u5BF9\u9F50", () => this.callbacks.align("right")],
      ["align-top", "align-start-horizontal", "\u9876\u5BF9\u9F50", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "\u5782\u76F4\u5C45\u4E2D", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "\u5E95\u5BF9\u9F50", () => this.callbacks.align("bottom")],
      ["distribute-horizontal", "columns-3", "\u6C34\u5E73\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "\u5782\u76F4\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "\u7F51\u683C\u5F0F\u6574\u7406", () => this.callbacks.gridArrange()],
      ["delete", "trash-2", "\u5220\u9664", () => this.callbacks.deleteSelection()]
    ];
    for (const [key, icon, label, action] of actions) {
      const button = toolbar.createEl("button", {
        cls: "infinite-board-selection-action",
        attr: { type: "button", "aria-label": label, title: label, "data-action": key }
      });
      (0, import_obsidian13.setIcon)(button, icon);
      uiEvents.registerDomEvent(button, "click", action);
      this.buttons.set(key, button);
    }
    const popover = toolbar.createDiv({ cls: "infinite-board-style-popover", attr: { role: "group", "aria-label": "\u6279\u91CF\u8C03\u6574\u7B14\u8FF9\u6837\u5F0F" } });
    popover.hidden = true;
    uiEvents.registerDomEvent(popover, "pointerdown", (event) => event.stopPropagation());
    for (const color2 of STROKE_STYLE_COLORS) {
      const swatch = popover.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": `\u6539\u4E3A\u989C\u8272 ${color2}`, "data-recolor": color2 }
      });
      swatch.style.setProperty("--swatch-color", color2);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color2));
    }
    const thinner = popover.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "\u7EC6",
      attr: { type: "button", "aria-label": "\u7B14\u8FF9\u53D8\u7EC6", "data-size-action": "thinner" }
    });
    const thicker = popover.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "\u7C97",
      attr: { type: "button", "aria-label": "\u7B14\u8FF9\u53D8\u7C97", "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));
    this.stylePopover = popover;
    this.el = toolbar;
  }
  update() {
    const toolbar = this.el;
    if (!toolbar) return;
    const selected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const allImages = selected.length > 0 && selected.every((element) => element.type === "image");
    const hasStrokes = selected.some((element) => element.type === "stroke" && !element.locked);
    const single = allImages && selected.length === 1;
    const multiple = allImages && selected.length > 1;
    const strokeOrMixed = selected.length > 0 && !allImages;
    const grouped = selected.length > 0 && this.callbacks.isSelectionGrouped();
    const canGroup = selected.filter((element) => !element.locked).length >= 2;
    const anyUnlocked = selected.some((element) => !element.locked);
    if (!single && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    if (!strokeOrMixed || !hasStrokes) this.styleOpen = false;
    toolbar.hidden = !single && !multiple && !strokeOrMixed;
    if (!single && !multiple && !strokeOrMixed) return;
    for (const [key, button] of this.buttons) {
      let visible = false;
      if (single) visible = SINGLE_IMAGE_ACTIONS.has(key) && (key !== "ungroup" || grouped);
      else if (multiple) visible = MULTI_IMAGE_ACTIONS.has(key) && (key !== "group" || canGroup) && (key !== "ungroup" || grouped);
      else {
        visible = key === "duplicate" || key === "copy-image" || key === "lock" || key === "delete" || key === "stroke-style" && hasStrokes || key === "group" && canGroup || key === "ungroup" && grouped;
      }
      button.hidden = !visible;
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
        (0, import_obsidian13.setIcon)(lockButton, locked ? "lock-open" : "lock-keyhole");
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
      for (const buttonKey of MULTI_IMAGE_ACTIONS) {
        if (buttonKey === "copy-image" || buttonKey === "duplicate" || buttonKey === "ungroup") continue;
        const element = this.buttons.get(buttonKey);
        if (element) element.disabled = disabled || buttonKey.startsWith("distribute-") && selected.length < 3;
      }
    } else {
      const deleteButton = this.buttons.get("delete");
      if (deleteButton) deleteButton.disabled = !anyUnlocked;
      const lockButton = this.buttons.get("lock");
      if (lockButton) {
        const allLocked = selected.every((element) => element.locked);
        const label = allLocked ? "\u89E3\u9501" : "\u9501\u5B9A";
        lockButton.setAttribute("aria-label", label);
        lockButton.setAttribute("title", label);
        (0, import_obsidian13.setIcon)(lockButton, allLocked ? "lock-open" : "lock-keyhole");
      }
      const styleBtn = this.buttons.get("stroke-style");
      if (styleBtn) {
        styleBtn.classList.toggle("is-active", this.styleOpen);
        styleBtn.setAttribute("aria-pressed", this.styleOpen ? "true" : "false");
      }
    }
    if (this.stylePopover) {
      this.stylePopover.hidden = !(strokeOrMixed && hasStrokes && this.styleOpen);
    }
    toolbar.classList.toggle("is-single-image", single);
    toolbar.classList.toggle("is-multi-image", multiple);
    toolbar.classList.toggle("is-stroke-selection", strokeOrMixed);
    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const screenX = camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom;
    const screenY = camera.y + bounds.minY * camera.zoom;
    const halfWidth = Math.max(24, toolbar.offsetWidth / 2);
    toolbar.style.left = `${Math.max(halfWidth + 7, Math.min(canvasSize.width - halfWidth - 7, screenX))}px`;
    const bottomReserve = import_obsidian13.Platform.isMobile && window.matchMedia("(max-width: 700px)").matches ? 124 : 64;
    const selectionToolbarOffset = 100;
    toolbar.style.top = `${Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset))}px`;
  }
};

// src/view/infinite-board-view.ts
var import_obsidian20 = require("obsidian");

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
  } else if (command && key === "g" && actions.hasSelection()) {
    event.preventDefault();
    if (event.shiftKey) actions.ungroupSelection();
    else actions.groupSelection();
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
var import_obsidian14 = require("obsidian");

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
          if (existing && !(existing instanceof import_obsidian14.TFolder)) throw new Error("Migration backup folder is not a directory");
          if (!existing) await this.host.app.vault.createFolder(path);
        },
        read: async (path) => {
          const backup = this.host.app.vault.getAbstractFileByPath(path);
          return backup instanceof import_obsidian14.TFile ? this.host.app.vault.read(backup) : null;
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
      new import_obsidian14.Notice("\u753B\u5E03\u6570\u636E\u65E0\u6CD5\u8BFB\u53D6\uFF0C\u539F\u6587\u4EF6\u672A\u88AB\u8986\u76D6\u3002\u70B9\u51FB\u201C\u4FDD\u5B58\u5931\u8D25\u201D\u53EF\u4ECE\u539F\u6587\u4EF6\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C\u3002", 8e3);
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
        new import_obsidian14.Notice("\u672C\u5730\u5185\u5BB9\u5DF2\u53E6\u5B58\u4E3A\u51B2\u7A81\u526F\u672C\uFF0C\u8BF7\u5728\u6587\u4EF6\u5217\u8868\u4E2D\u67E5\u627E\u201C\u672C\u5730\u51B2\u7A81\u201D\u6587\u4EF6\u3002", 5e3);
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
    if (!(file instanceof import_obsidian14.TFile)) throw new Error(`Conflict copy is unavailable: ${path}`);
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
      const path = (0, import_obsidian14.normalizePath)(`${parent}/${name}.${this.boardExtension}`);
      if (path === file.path) return;
      const existing = this.host.app.vault.getAbstractFileByPath(path);
      if (existing && existing !== file) throw new Error("\u5DF2\u6709\u540C\u540D\u6587\u4EF6\uFF0C\u8BF7\u6362\u4E00\u4E2A\u540D\u79F0\u3002");
      await this.host.app.fileManager.renameFile(file, path);
      new import_obsidian14.Notice("\u753B\u677F\u5DF2\u91CD\u547D\u540D\u3002", 2e3);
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
        if (this.saveRetry.fail()) new import_obsidian14.Notice("\u65E0\u9650\u753B\u5E03\u4FDD\u5B58\u5931\u8D25\uFF0C\u5185\u5BB9\u4ECD\u4FDD\u7559\u5728\u5F53\u524D\u89C6\u56FE\u4E2D\u3002\u53EF\u70B9\u51FB\u4FDD\u5B58\u72B6\u6001\u91CD\u8BD5\u6216\u53E6\u5B58\u6062\u590D\u526F\u672C\u3002", 7e3);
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
    const conflictPath = (0, import_obsidian14.normalizePath)(`${parent}/${file.basename} (\u672C\u5730\u51B2\u7A81 ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const externalPath = (0, import_obsidian14.normalizePath)(`${parent}/${file.basename} (\u540C\u6B65\u7248\u672C ${stamp} ${makeId("copy")}).${this.boardExtension}`);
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
      new import_obsidian14.Notice(`${reason}\u3002\u672C\u5730\u5185\u5BB9\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${conflictPath}`, 9e3);
    } else {
      console.error("Infinite Board: conflict backup failed", copies.failures);
      this.host.onSetSaveState("error", copies.localPath ? "\u672C\u5730\u5DF2\u53E6\u5B58\uFF0C\u5916\u90E8\u526F\u672C\u521B\u5EFA\u5931\u8D25" : "\u51B2\u7A81\u526F\u672C\u521B\u5EFA\u5931\u8D25");
      new import_obsidian14.Notice(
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
    let path = (0, import_obsidian14.normalizePath)(`${parent}/${file.basename} (${label} ${stamp}).${this.boardExtension}`);
    if (this.host.app.vault.getAbstractFileByPath(path)) {
      path = (0, import_obsidian14.normalizePath)(`${parent}/${file.basename} (${label} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    }
    const snapshot = cloneBoard(this.host.getData());
    const session = this.host.boardSession.currentForFile(file);
    const retained = session ? this.host.unsavedRecovery.list().find((entry) => entry.key === `${this.host.recoveryOwnerId}:${session.id}`) : void 0;
    snapshot.revision = createBoardRevision();
    const raw = serializeBoard(snapshot);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("Recovery copy verification failed");
    if (retained) this.host.unsavedRecovery.complete(retained);
    new import_obsidian14.Notice(`\u6062\u590D\u526F\u672C\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${path}`, 7e3);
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
var import_obsidian17 = require("obsidian");

// src/ui/creative-toolbar-view.ts
var import_obsidian15 = require("obsidian");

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
  if (import_obsidian15.Platform.isPhone) bindPhoneToolbarSwipe(toolbar, rail, signal);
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
  (0, import_obsidian15.setIcon)(toggle, "chevron-down");
  toggle.addEventListener("click", () => {
    const collapsed = toolbar.classList.toggle("is-collapsed");
    (0, import_obsidian15.setIcon)(toggle, collapsed ? "pen-line" : "chevron-down");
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
    else (0, import_obsidian15.setIcon)(button, definition.icon);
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
var import_obsidian16 = require("obsidian");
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
    (0, import_obsidian16.setIcon)(close, "x");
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
    (0, import_obsidian16.setIcon)(toggleIcon, "sparkles");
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
      (0, import_obsidian16.setIcon)(iconEl, item.icon);
      button.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: item.label });
      const chevron = button.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      (0, import_obsidian16.setIcon)(chevron, "chevron-right");
      button.addEventListener("click", item.action, { signal });
    });
    const feedbackCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-feedback-card" });
    const footer = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": `\u590D\u5236\u53CD\u9988\u90AE\u7BB1 ${FEEDBACK_EMAIL}` }
    });
    const mailIcon = footer.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    (0, import_obsidian16.setIcon)(mailIcon, "mail");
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
  host.contentEl.toggleClass("is-desktop", import_obsidian17.Platform.isDesktop);
  host.contentEl.toggleClass("is-phone", import_obsidian17.Platform.isPhone);
  host.contentEl.toggleClass("is-tablet", import_obsidian17.Platform.isTablet);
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
  (0, import_obsidian17.setIcon)(zoomOutBtn, "minus");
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
  (0, import_obsidian17.setIcon)(zoomInBtn, "plus");
  host.uiEvents.registerDomEvent(zoomInBtn, "click", () => host.zoomByStep(1.25));
  const minimapBtn = host.contentEl.createEl("button", {
    cls: "infinite-board-minimap-toggle",
    attr: { type: "button", "aria-label": "\u8FF7\u4F60\u5730\u56FE\u4E0E\u4E66\u7B7E", title: "\u5BFC\u822A\u5730\u56FE\u4E0E\u4E66\u7B7E" }
  });
  (0, import_obsidian17.setIcon)(minimapBtn, "map");
  host.uiEvents.registerDomEvent(minimapBtn, "pointerdown", (event) => event.stopPropagation());
  host.uiEvents.registerDomEvent(minimapBtn, "touchstart", (event) => event.stopPropagation(), { passive: true });
  host.uiEvents.registerDomEvent(minimapBtn, "click", () => host.toggleMinimap());
  const minimapEl = host.contentEl.createDiv({
    cls: "infinite-board-minimap",
    attr: { role: "region", "aria-label": "\u5BFC\u822A\u5730\u56FE\u4E0E\u4E66\u7B7E" }
  });
  minimapEl.hidden = true;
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
    setMoreColor: (tool) => host.setMoreColor(tool),
    applyPreset: (preset) => host.applyBrushPreset(preset)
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
        () => new import_obsidian17.Notice(`\u5DF2\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 2800),
        () => new import_obsidian17.Notice(`\u8BF7\u624B\u52A8\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 4e3)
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
  if (import_obsidian17.Platform.isPhone) {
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
    minimapEl,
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
var import_obsidian18 = require("obsidian");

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

// src/selection/stroke-style.ts
function clampStrokeSize(stroke, size) {
  const max = stroke.tool === "highlighter" ? 64 : 16;
  return Number(Math.min(max, Math.max(1, size)).toFixed(1));
}
function recolorSelectedStrokes(elements, selectedIds, color2, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a, _b;
  if (!/^#[0-9a-f]{6}$/i.test(color2)) return null;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.type !== "stroke" || element.locked || !selectedIds.has(element.id)) continue;
    const currentColor = ((_b = (_a = element.brush) == null ? void 0 : _a.color) != null ? _b : element.color).toLowerCase();
    if (currentColor === color2.toLowerCase()) continue;
    before.push(element);
    after.push({
      ...element,
      color: color2,
      brush: element.brush ? { ...element.brush, color: color2 } : void 0,
      updatedAt: now
    });
  }
  return after.length > 0 ? { before, after } : null;
}
function scaleSelectedStrokesSize(elements, selectedIds, factor, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a, _b;
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.type !== "stroke" || element.locked || !selectedIds.has(element.id)) continue;
    const baseSize = (_b = (_a = element.brush) == null ? void 0 : _a.size) != null ? _b : element.size;
    const nextSize = clampStrokeSize(element, baseSize * factor);
    if (Math.abs(nextSize - baseSize) < 0.05) continue;
    before.push(element);
    after.push({
      ...element,
      size: nextSize,
      brush: element.brush ? { ...element.brush, size: nextSize } : void 0,
      updatedAt: now
    });
  }
  return after.length > 0 ? { before, after } : null;
}

// src/selection/group-store.ts
function pruneBoardGroups(groups, liveIds) {
  const next = {};
  for (const [groupId, memberIds] of Object.entries(groups)) {
    const alive = [...new Set(memberIds.filter((id) => liveIds.has(id)))];
    if (alive.length >= 2) next[groupId] = alive;
  }
  return next;
}
function expandIdsWithGroups(selectedIds, groups, liveIds) {
  const expanded = /* @__PURE__ */ new Set();
  for (const id of selectedIds) {
    if (liveIds.has(id)) expanded.add(id);
  }
  if (!groups || expanded.size === 0) return expanded;
  let changed = true;
  while (changed) {
    changed = false;
    for (const memberIds of Object.values(groups)) {
      if (!memberIds.some((id) => expanded.has(id))) continue;
      for (const id of memberIds) {
        if (liveIds.has(id) && !expanded.has(id)) {
          expanded.add(id);
          changed = true;
        }
      }
    }
  }
  return expanded;
}
function groupElementIds(groups, selectedIds, makeGroupId) {
  const unique = [...selectedIds].filter((id) => id.length > 0);
  if (unique.length < 2) return null;
  const memberSet = new Set(unique);
  const next = {};
  if (groups) {
    for (const [gid, ids] of Object.entries(groups)) {
      const remaining = ids.filter((id) => !memberSet.has(id));
      if (remaining.length >= 2) next[gid] = remaining;
    }
  }
  const groupId = makeGroupId();
  next[groupId] = unique;
  return { groups: next, groupId, memberIds: unique };
}
function ungroupElementIds(groups, selectedIds) {
  const next = {};
  let removed = 0;
  if (!groups) return { groups: next, removed };
  for (const [gid, ids] of Object.entries(groups)) {
    if (ids.some((id) => selectedIds.has(id))) {
      removed += 1;
      continue;
    }
    if (ids.length >= 2) next[gid] = [...ids];
  }
  return { groups: next, removed };
}
function hasGroupInSelection(groups, selectedIds) {
  if (!groups || selectedIds.size === 0) return false;
  return Object.values(groups).some((ids) => ids.length >= 2 && ids.some((id) => selectedIds.has(id)));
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
    const editMode = this.host.selection.editMode;
    const groups = this.host.getBoardGroups();
    if (groups && editMode === null && this.host.selection.selectedIds.size > 0) {
      const liveIds = new Set(data.elements.map((el) => el.id));
      const expanded = expandIdsWithGroups(this.host.selection.selectedIds, groups, liveIds);
      this.host.selection.expandSelected(data.elements, expanded);
    }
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
    new import_obsidian18.Notice(`\u5DF2\u590D\u5236 ${selected.length} \u4E2A\u5143\u7D20\u3002`, 1800);
  }
  pasteCopiedElements() {
    if (!this.host.isEditingAllowed()) return;
    if (!this.elementClipboard.length) {
      new import_obsidian18.Notice("\u5F53\u524D\u6CA1\u6709\u5DF2\u590D\u5236\u7684\u753B\u5E03\u5143\u7D20\u3002", 2200);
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
    if (!(file instanceof import_obsidian18.TFile)) {
      new import_obsidian18.Notice("\u627E\u4E0D\u5230\u56FE\u7247\u9644\u4EF6\u3002", 2400);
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
  recolorSelection(color2) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = recolorSelectedStrokes(this.host.getData().elements, this.host.selection.selectedIds, color2);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "\u4FEE\u6539\u7B14\u8FF9\u989C\u8272");
  }
  scaleSelectionStrokeSize(factor) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = scaleSelectedStrokesSize(this.host.getData().elements, this.host.selection.selectedIds, factor);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "\u8C03\u6574\u7B14\u8FF9\u7C97\u7EC6");
  }
  isSelectionGrouped() {
    return hasGroupInSelection(this.host.getBoardGroups(), this.host.selection.selectedIds);
  }
  groupSelection() {
    var _a;
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements().filter((element) => !element.locked);
    if (selected.length < 2) return;
    const liveIds = new Set(this.host.getData().elements.map((element) => element.id));
    const current = pruneBoardGroups((_a = this.host.getBoardGroups()) != null ? _a : {}, liveIds);
    const result = groupElementIds(current, new Set(selected.map((element) => element.id)), () => makeId("group"));
    if (!result) return;
    this.host.setBoardGroups(result.groups);
    this.host.saveSettings();
    this.host.scheduleRender();
    new import_obsidian18.Notice(`\u5DF2\u7EC4\u5408 ${result.memberIds.length} \u4E2A\u5143\u7D20\u3002`, 2200);
  }
  ungroupSelection() {
    if (!this.host.isEditingAllowed()) return;
    const current = this.host.getBoardGroups();
    if (!current) return;
    const { groups, removed } = ungroupElementIds(current, this.host.selection.selectedIds);
    if (removed === 0) return;
    this.host.setBoardGroups(Object.keys(groups).length > 0 ? groups : null);
    this.host.saveSettings();
    this.host.scheduleRender();
    new import_obsidian18.Notice("\u5DF2\u53D6\u6D88\u7EC4\u5408\u3002", 2200);
  }
  async copySelectionAsImage() {
    await this.host.copySelectionAsImage();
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
var InfiniteBoardView = class extends import_obsidian19.FileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.recoveryOwnerId = makeId("view");
    this.uiEvents = new import_obsidian20.Component();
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
    this.minimapView = null;
    this.brushPanelColorOnly = false;
    this.colorSources = /* @__PURE__ */ new Map();
    this.headerActionEls = [];
    this.frame = 0;
    this.presentationFrame = 0;
    this.presentationUntil = 0;
    this.currentStroke = null;
    this.useIosTouchEvents = import_obsidian19.Platform.isIosApp;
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
        return file instanceof import_obsidian19.TFile ? this.app.vault.getResourcePath(file) : null;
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
      getBoardGroups: () => this.plugin.settings.boardGroups[this.data.revision.documentId],
      setBoardGroups: (next) => {
        const docId = this.data.revision.documentId;
        if (!docId) return;
        if (next && Object.keys(next).length > 0) this.plugin.settings.boardGroups[docId] = next;
        else delete this.plugin.settings.boardGroups[docId];
      },
      saveSettings: () => {
        void this.plugin.saveSettings();
      },
      copySelectionAsImage: () => this.ioController.copySelectionAsImage("selection"),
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
      recolorSelection: (color2) => this.selectionActions.recolorSelection(color2),
      scaleStrokeSize: (factor) => this.selectionActions.scaleSelectionStrokeSize(factor),
      groupSelection: () => this.selectionActions.groupSelection(),
      ungroupSelection: () => this.selectionActions.ungroupSelection(),
      isSelectionGrouped: () => this.selectionActions.isSelectionGrouped(),
      copySelectionAsImage: () => void this.selectionActions.copySelectionAsImage(),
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
      if (file instanceof import_obsidian19.TFile) {
        void this.syncController.onExternalModify(file);
        this.boardAssets.onVaultFile(file.path, this.data.elements);
      }
    }));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof import_obsidian19.TFile) this.boardAssets.onVaultFile(file.path, this.data.elements);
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
    var _a, _b;
    this.uiEvents.unload();
    this.toolControllers.reset();
    this.cancelImageImports();
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    (_a = this.minimapView) == null ? void 0 : _a.dispose();
    this.viewport.reset(true);
    this.selectionActions.resetSession();
    for (const frame of [this.frame, this.presentationFrame]) {
      if (frame) window.cancelAnimationFrame(frame);
    }
    this.frame = this.presentationFrame = 0;
    this.presentationUntil = 0;
    (_b = this.resizeObserver) == null ? void 0 : _b.disconnect();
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
    var _a, _b, _c, _d, _e;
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
        new import_obsidian19.Notice("\u5C1A\u672A\u5B89\u5168\u4FDD\u5B58\uFF0C\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u4FDD\u7559\u5728\u63D2\u4EF6\u5185\u5B58\u3002\u82E5\u6807\u7B7E\u5DF2\u5173\u95ED\uFF0C\u8BF7\u8FD0\u884C\u201C\u6062\u590D\u672C\u6B21\u4F1A\u8BDD\u672A\u4FDD\u5B58\u753B\u677F\u201D\u3002\u8BF7\u52FF\u9000\u51FA Obsidian \u6216\u505C\u7528\u63D2\u4EF6\u3002", 15e3);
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
    (_d = this.minimapView) == null ? void 0 : _d.dispose();
    this.minimapView = null;
    this.syncController.clearTimers();
    this.syncController.boardTitleEl = null;
    this.syncController.damagedRawContent = null;
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.viewport.reset(false);
    this.selectionActions.resetSession();
    (_e = this.resizeObserver) == null ? void 0 : _e.disconnect();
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
        var _a, _b, _c, _d;
        (_a = this.toolbarUi) == null ? void 0 : _a.dispose();
        (_b = this.brushPanelView) == null ? void 0 : _b.dispose();
        (_c = this.boardMenuView) == null ? void 0 : _c.dispose();
        (_d = this.minimapView) == null ? void 0 : _d.dispose();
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
      applyBrushPreset: (preset) => this.applyBrushPreset(preset),
      toggleMinimap: () => this.toggleMinimap(),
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
    this.minimapView = new BoardMinimapView(refs.minimapEl, {
      getData: () => this.data,
      getPaper: () => this.plugin.settings.paper,
      getCanvasSize: () => {
        var _a, _b, _c, _d;
        return { width: (_b = (_a = this.canvas) == null ? void 0 : _a.clientWidth) != null ? _b : 0, height: (_d = (_c = this.canvas) == null ? void 0 : _c.clientHeight) != null ? _d : 0 };
      },
      getBookmarks: () => {
        var _a;
        return (_a = this.plugin.settings.boardBookmarks[this.data.revision.documentId]) != null ? _a : [];
      },
      setBookmarks: (next) => {
        const docId = this.data.revision.documentId;
        if (!docId) return;
        if (next.length > 0) this.plugin.settings.boardBookmarks[docId] = next;
        else delete this.plugin.settings.boardBookmarks[docId];
      },
      saveSettings: () => {
        void this.plugin.saveSettings();
      },
      jumpToCamera: (camera) => {
        this.data.camera = camera;
        this.invalidateSceneCache();
        this.scheduleRender();
        this.scheduleSave(2500);
      },
      panCameraCenterTo: (worldX, worldY) => {
        if (!this.canvas) return;
        this.data.camera.x = this.canvas.clientWidth / 2 - worldX * this.data.camera.zoom;
        this.data.camera.y = this.canvas.clientHeight / 2 - worldY * this.data.camera.zoom;
        this.viewport.markCameraInteracting();
        this.markDirty(false);
        this.scheduleRender();
        this.scheduleSave(2500);
      }
    });
    this.minimapView.build(this.uiEvents, () => {
      var _a;
      return (_a = this.minimapView) == null ? void 0 : _a.hide();
    });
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
    new import_obsidian19.Notice(`iPad \u8F93\u5165\u5DF2\u5207\u6362\u4E3A ${this.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : "\u539F\u751F Touch\uFF08\u65E7\uFF09"}\u3002`, 3e3);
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
    var _a;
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
        var _a2;
        for (const element of this.visibleElements()) {
          if (element.id === ((_a2 = this.currentStroke) == null ? void 0 : _a2.id)) continue;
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
    (_a = this.minimapView) == null ? void 0 : _a.scheduleUpdate();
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
  toggleMinimap() {
    var _a;
    (_a = this.minimapView) == null ? void 0 : _a.toggle();
  }
  applyBrushPreset(preset) {
    this.plugin.settings.brushes[preset.kind] = {
      kind: preset.kind,
      color: preset.color,
      size: preset.size,
      opacity: preset.opacity,
      pressure: preset.pressure
    };
    this.colorSources.set(preset.kind, inferredColorSource(preset.color));
    this.setTool(preset.kind, true);
    this.updateToolButtons();
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    void this.plugin.saveSettings();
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
      groupSelection: () => this.selectionActions.groupSelection(),
      ungroupSelection: () => this.selectionActions.ungroupSelection(),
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
      new import_obsidian19.Notice("\u5DF2\u6536\u5230\u5916\u90E8\u6587\u4EF6\uFF0C\u4F46\u7CFB\u7EDF\u672A\u63D0\u4F9B\u53EF\u5BFC\u5165\u7684\u56FE\u7247\u6570\u636E\u3002\u8BF7\u4F7F\u7528\u201C\u63D2\u5165\u56FE\u7247\u201D\u6216\u957F\u6309\u7C98\u8D34\u3002", 5e3);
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
var InfiniteBoardPlugin = class extends import_obsidian21.Plugin {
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
      new import_obsidian21.Notice(`Infinite Board \u6587\u4EF6\u5C1A\u672A\u540C\u6B65\u5B8C\u6574\uFF1A\u8FD0\u884C\u65F6\u4EE3\u7801 ${RUNTIME_VERSION}\uFF0C\u6E05\u5355 ${this.manifest.version}\u3002\u8BF7\u7B49\u5F85 Obsidian Sync \u5B8C\u6210\u540E\u5F7B\u5E95\u9000\u51FA\u5E76\u91CD\u65B0\u6253\u5F00 Obsidian\u3002`, 12e3);
    }
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new InfiniteBoardView(leaf, this));
    this.registerExtensions([BOARD_EXTENSION2], VIEW_TYPE);
    const syncMobileFocus = (leaf) => {
      const active = import_obsidian21.Platform.isPhone && (leaf == null ? void 0 : leaf.view.getViewType()) === VIEW_TYPE;
      document.body.classList.toggle("infinite-board-mobile-focus", active);
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", syncMobileFocus));
    this.app.workspace.onLayoutReady(() => syncMobileFocus(this.app.workspace.activeLeaf));
    this.addRibbonIcon("pen-tool", "\u65B0\u5EFA\u65E0\u9650\u753B\u5E03", () => void this.createBoard());
    registerPluginCommands(this, () => this.app.workspace.getActiveViewOfType(InfiniteBoardView));
    registerBoardEmbedProcessor(this, () => this.settings);
    this.addSettingTab(new InfiniteBoardSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => void this.provisionWelcomeGuide());
  }
  onunload() {
    this.welcomeService.unloading = true;
    if (this.unsavedRecovery.size) {
      new import_obsidian21.Notice("\u63D2\u4EF6\u5185\u4ECD\u6709\u672A\u843D\u76D8\u7684\u4F1A\u8BDD\u6062\u590D\u5185\u5BB9\u3002\u9000\u51FA\u6216\u91CD\u8F7D\u53EF\u80FD\u4E22\u5931\uFF0C\u8BF7\u5148\u4FDD\u5B58\u6062\u590D\u526F\u672C\u3002", 15e3);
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
    const path = (0, import_obsidian21.normalizePath)(`${folder}/\u65E0\u9650\u753B\u5E03 ${stamp}.${BOARD_EXTENSION2}`);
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
