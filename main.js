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
var import_obsidian27 = require("obsidian");

// src/model/types.ts
var SCHEMA_VERSION = 6;
var DEFAULT_SETTINGS = {
  activeTool: "pen",
  brushes: {
    ballpoint: { kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft", inkEngine: "calligraphy", stabilization: 0.48, taper: 0.15 },
    pen: { kind: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, pressure: "strong", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    highlighter: { kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.32, pressure: "off" }
  },
  laser: { color: "#ff3b30", opacity: 1, size: 5, holdMs: 2e3, fadeMs: 500, glow: 12 },
  eraser: { mode: "partial", size: 28 },
  selectionMode: "lasso",
  paper: { pattern: "grid", tone: "classic", followObsidianTheme: true, darkTone: "dark", density: "standard" },
  holdToShape: true,
  favoriteBrushes: [
    { id: "preset-black-ball", kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft", inkEngine: "calligraphy", stabilization: 0.48, taper: 0.15 },
    { id: "preset-blue-pen", kind: "pen", color: "#007aff", size: 3.6, opacity: 1, pressure: "strong", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    { id: "preset-red-pen", kind: "pen", color: "#ff3b30", size: 3.2, opacity: 1, pressure: "standard", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    { id: "preset-yellow-hl", kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.35, pressure: "off" }
  ],
  boardGroups: {},
  boardBookmarks: {},
  shapeBarDock: "left",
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
  }),
  5: (board) => ({
    ...board,
    schemaVersion: 6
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
var textKeys = /* @__PURE__ */ new Set(["id", "type", "createdAt", "updatedAt", "locked", "x", "y", "width", "height", "rotation", "text", "fontSize", "color", "backgroundColor", "variant"]);
var noteKeys = /* @__PURE__ */ new Set(["id", "type", "createdAt", "updatedAt", "locked", "path", "x", "y", "width", "height", "rotation", "title"]);
var shapeKeys = /* @__PURE__ */ new Set(["id", "type", "createdAt", "updatedAt", "locked", "kind", "x", "y", "width", "height", "rotation", "strokeColor", "fillColor", "strokeWidth", "opacity", "label", "labelFontSize", "startElementId", "endElementId", "lineStyle", "routing"]);
var validShapeKinds = /* @__PURE__ */ new Set(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);
var brushKeys = /* @__PURE__ */ new Set(["kind", "color", "size", "opacity", "pressure", "inkEngine", "stabilization", "taper"]);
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
    if (element.type !== "stroke" && element.type !== "image" && element.type !== "text" && element.type !== "note" && element.type !== "shape") {
      throw new Error("Unknown persistent element type");
    }
    if ((element.type === "text" || element.type === "note" || element.type === "shape") && (typeof version !== "number" || version < 6)) {
      throw new Error("Unsupported element type in legacy document");
    }
    const allowedKeys = element.type === "stroke" ? strokeKeys : element.type === "image" ? imageKeys : element.type === "text" ? textKeys : element.type === "note" ? noteKeys : shapeKeys;
    keys(element, allowedKeys, "element");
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
    } else if (element.type === "text") {
      checkFinite(element.x, "text", "x");
      checkFinite(element.y, "text", "y");
      checkFinite(element.width, "text", "width");
      checkFinite(element.height, "text", "height");
      checkFinite(element.rotation, "text", "rotation");
      checkString(element.text, "text", "text");
      checkFinite(element.fontSize, "text", "fontSize");
      checkString(element.color, "text", "color");
      checkString(element.backgroundColor, "text", "backgroundColor");
      if (element.variant !== "text" && element.variant !== "sticky") throw new Error("Invalid text variant");
    } else if (element.type === "note") {
      checkString(element.path, "note", "path");
      checkFinite(element.x, "note", "x");
      checkFinite(element.y, "note", "y");
      checkFinite(element.width, "note", "width");
      checkFinite(element.height, "note", "height");
      checkFinite(element.rotation, "note", "rotation");
      checkString(element.title, "note", "title");
    } else if (element.type === "shape") {
      if (typeof element.kind !== "string" || !validShapeKinds.has(element.kind)) throw new Error("Invalid shape kind");
      checkFinite(element.x, "shape", "x");
      checkFinite(element.y, "shape", "y");
      checkFinite(element.width, "shape", "width");
      checkFinite(element.height, "shape", "height");
      checkFinite(element.rotation, "shape", "rotation");
      checkString(element.strokeColor, "shape", "strokeColor");
      checkString(element.fillColor, "shape", "fillColor");
      checkFinite(element.strokeWidth, "shape", "strokeWidth");
      checkFinite(element.opacity, "shape", "opacity");
      checkString(element.label, "shape", "label");
      checkFinite(element.labelFontSize, "shape", "labelFontSize");
      checkString(element.startElementId, "shape", "startElementId");
      checkString(element.endElementId, "shape", "endElementId");
      if (element.lineStyle !== void 0 && element.lineStyle !== "solid" && element.lineStyle !== "dashed") throw new Error("Invalid shape line style");
      if (element.routing !== void 0 && element.routing !== "straight" && element.routing !== "orthogonal") throw new Error("Invalid connector routing");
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
        const inkEngine = element.brush.inkEngine;
        if (inkEngine !== void 0 && inkEngine !== "classic" && inkEngine !== "calligraphy") {
          throw new Error("Invalid brush inkEngine");
        }
        checkFinite(element.brush.stabilization, "brush", "stabilization");
        checkFinite(element.brush.taper, "brush", "taper");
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
  const inkEngine = rawBrush.inkEngine === "classic" || rawBrush.inkEngine === "calligraphy" ? rawBrush.inkEngine : void 0;
  const stabilization = typeof rawBrush.stabilization === "number" && Number.isFinite(rawBrush.stabilization) ? Math.min(1, Math.max(0, rawBrush.stabilization)) : void 0;
  const taper = typeof rawBrush.taper === "number" && Number.isFinite(rawBrush.taper) ? Math.min(1, Math.max(0, rawBrush.taper)) : void 0;
  const normalizedBrush = {
    kind,
    color: typeof rawBrush.color === "string" ? rawBrush.color : color2,
    size: Math.max(0.1, finite(rawBrush.size, size)),
    opacity: Math.min(1, Math.max(0.01, finite(rawBrush.opacity, opacity))),
    pressure
  };
  if (inkEngine !== void 0) normalizedBrush.inkEngine = inkEngine;
  if (stabilization !== void 0) normalizedBrush.stabilization = stabilization;
  if (taper !== void 0) normalizedBrush.taper = taper;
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
    brush: normalizedBrush,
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
var VALID_SHAPE_KINDS = /* @__PURE__ */ new Set(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);
function normalizeText(value) {
  if (!isRecord2(value)) return null;
  if (value.variant !== "text" && value.variant !== "sticky") return null;
  if (typeof value.text !== "string") return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const defaultFontSize = value.variant === "sticky" ? 18 : 20;
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("text"),
    type: "text",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: (finite(value.rotation, 0) % 360 + 360) % 360,
    text: value.text,
    fontSize: Math.min(96, Math.max(10, finite(value.fontSize, defaultFontSize))),
    color: typeof value.color === "string" && value.color ? value.color : "#1c1c1e",
    backgroundColor: typeof value.backgroundColor === "string" && value.backgroundColor ? value.backgroundColor : void 0,
    variant: value.variant
  };
}
function normalizeNoteCard(value) {
  if (!isRecord2(value) || typeof value.path !== "string" || !value.path) return null;
  if (!isVaultRelativePath(value.path)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("note"),
    type: "note",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    path: value.path,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: (finite(value.rotation, 0) % 360 + 360) % 360,
    title: typeof value.title === "string" && value.title ? value.title : void 0
  };
}
function normalizeShape(value) {
  if (!isRecord2(value) || typeof value.kind !== "string" || !VALID_SHAPE_KINDS.has(value.kind)) return null;
  const width = finite(value.width, Number.NaN);
  const height = finite(value.height, Number.NaN);
  if (!(width > 0) || !(height > 0)) return null;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: typeof value.id === "string" && value.id ? value.id : makeId("shape"),
    type: "shape",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    kind: value.kind,
    x: finite(value.x, 0),
    y: finite(value.y, 0),
    width,
    height,
    rotation: (finite(value.rotation, 0) % 360 + 360) % 360,
    strokeColor: typeof value.strokeColor === "string" && value.strokeColor ? value.strokeColor : "#1c1c1e",
    fillColor: typeof value.fillColor === "string" && value.fillColor ? value.fillColor : void 0,
    strokeWidth: Math.min(32, Math.max(1, finite(value.strokeWidth, 2.5))),
    opacity: value.opacity !== void 0 ? Math.min(1, Math.max(0.05, finite(value.opacity, 1))) : void 0,
    label: typeof value.label === "string" && value.label ? value.label : void 0,
    labelFontSize: value.labelFontSize !== void 0 ? Math.min(72, Math.max(10, finite(value.labelFontSize, 14))) : void 0,
    startElementId: typeof value.startElementId === "string" && value.startElementId ? value.startElementId : void 0,
    endElementId: typeof value.endElementId === "string" && value.endElementId ? value.endElementId : void 0,
    lineStyle: value.lineStyle === "solid" || value.lineStyle === "dashed" ? value.lineStyle : void 0,
    routing: value.routing === "straight" || value.routing === "orthogonal" ? value.routing : void 0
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
    const element = value.type === "stroke" ? normalizeStroke(value) : value.type === "image" ? normalizeImage(value) : value.type === "text" ? normalizeText(value) : value.type === "note" ? normalizeNoteCard(value) : value.type === "shape" ? normalizeShape(value) : null;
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
    case "text":
      return handlers.text(element);
    case "note":
      return handlers.note(element);
    case "shape":
      return handlers.shape(element);
    default:
      return unsupported(element);
  }
}
function unsupported(element) {
  throw new Error(`Unsupported persistent element: ${String(element.type)}`);
}
function referencedAssetPaths(element) {
  return visitElement(element, {
    stroke: () => [],
    image: (image) => [image.path],
    text: () => [],
    note: () => [],
    shape: () => []
  });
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
      brush: element2.brush ? (() => {
        const persistedBrush = {
          kind: element2.brush.kind,
          color: element2.brush.color,
          size: element2.brush.size,
          opacity: element2.brush.opacity,
          pressure: element2.brush.pressure
        };
        if (element2.brush.inkEngine !== void 0) persistedBrush.inkEngine = element2.brush.inkEngine;
        if (element2.brush.stabilization !== void 0) persistedBrush.stabilization = element2.brush.stabilization;
        if (element2.brush.taper !== void 0) persistedBrush.taper = element2.brush.taper;
        return persistedBrush;
      })() : void 0,
      points: element2.points.map((point) => ({ x: point.x, y: point.y, pressure: point.pressure, time: point.time }))
    }),
    text: (element2) => ({
      ...base,
      type: "text",
      x: element2.x,
      y: element2.y,
      width: element2.width,
      height: element2.height,
      rotation: element2.rotation,
      text: element2.text,
      fontSize: element2.fontSize,
      color: element2.color,
      backgroundColor: element2.backgroundColor,
      variant: element2.variant
    }),
    note: (element2) => ({
      ...base,
      type: "note",
      path: element2.path,
      x: element2.x,
      y: element2.y,
      width: element2.width,
      height: element2.height,
      rotation: element2.rotation,
      title: element2.title
    }),
    shape: (element2) => ({
      ...base,
      type: "shape",
      kind: element2.kind,
      x: element2.x,
      y: element2.y,
      width: element2.width,
      height: element2.height,
      rotation: element2.rotation,
      strokeColor: element2.strokeColor,
      fillColor: element2.fillColor,
      strokeWidth: element2.strokeWidth,
      opacity: element2.opacity,
      label: element2.label,
      labelFontSize: element2.labelFontSize,
      startElementId: element2.startElementId,
      endElementId: element2.endElementId,
      lineStyle: element2.lineStyle,
      routing: element2.routing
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
    if (cached && cached.kind === "stroke" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.tool === element.tool && cached.color === element.color && cached.size === element.size && cached.opacity === element.opacity && cached.brushKind === (b == null ? void 0 : b.kind) && cached.brushColor === (b == null ? void 0 : b.color) && cached.brushSize === (b == null ? void 0 : b.size) && cached.brushOpacity === (b == null ? void 0 : b.opacity) && cached.brushPressure === (b == null ? void 0 : b.pressure) && cached.brushInkEngine === (b == null ? void 0 : b.inkEngine) && cached.brushStabilization === (b == null ? void 0 : b.stabilization) && cached.brushTaper === (b == null ? void 0 : b.taper) && cached.pointCount === len && cached.firstX === ((_a = first == null ? void 0 : first.x) != null ? _a : Number.NaN) && cached.firstY === ((_b = first == null ? void 0 : first.y) != null ? _b : Number.NaN) && cached.firstP === ((_c = first == null ? void 0 : first.pressure) != null ? _c : Number.NaN) && cached.firstT === ((_d = first == null ? void 0 : first.time) != null ? _d : Number.NaN) && cached.lastX === ((_e = last == null ? void 0 : last.x) != null ? _e : Number.NaN) && cached.lastY === ((_f = last == null ? void 0 : last.y) != null ? _f : Number.NaN) && cached.lastP === ((_g = last == null ? void 0 : last.pressure) != null ? _g : Number.NaN) && cached.lastT === ((_h = last == null ? void 0 : last.time) != null ? _h : Number.NaN)) {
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
      brushInkEngine: b == null ? void 0 : b.inkEngine,
      brushStabilization: b == null ? void 0 : b.stabilization,
      brushTaper: b == null ? void 0 : b.taper,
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
  if (element.type === "text") {
    if (cached && cached.kind === "text" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.x === element.x && cached.y === element.y && cached.width === element.width && cached.height === element.height && cached.rotation === element.rotation && cached.text === element.text && cached.fontSize === element.fontSize && cached.color === element.color && cached.backgroundColor === element.backgroundColor && cached.variant === element.variant) {
      return cached.json;
    }
    const json2 = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "text",
      json: json2,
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
    return json2;
  }
  if (element.type === "note") {
    if (cached && cached.kind === "note" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.path === element.path && cached.x === element.x && cached.y === element.y && cached.width === element.width && cached.height === element.height && cached.rotation === element.rotation && cached.title === element.title) {
      return cached.json;
    }
    const json2 = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "note",
      json: json2,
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
    return json2;
  }
  if (element.type === "shape") {
    if (cached && cached.kind === "shape" && cached.id === element.id && cached.createdAt === element.createdAt && cached.updatedAt === element.updatedAt && cached.locked === element.locked && cached.shapeKind === element.kind && cached.x === element.x && cached.y === element.y && cached.width === element.width && cached.height === element.height && cached.rotation === element.rotation && cached.strokeColor === element.strokeColor && cached.fillColor === element.fillColor && cached.strokeWidth === element.strokeWidth && cached.opacity === element.opacity && cached.label === element.label && cached.labelFontSize === element.labelFontSize && cached.startElementId === element.startElementId && cached.endElementId === element.endElementId && cached.lineStyle === element.lineStyle && cached.routing === element.routing) {
      return cached.json;
    }
    const json2 = JSON.stringify(persistentElement(element));
    serializedElementCache.set(element, {
      kind: "shape",
      json: json2,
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
function isBoxElement(element) {
  return element.type !== "stroke";
}
function isLineLikeShape(element) {
  return element.type === "shape" && (element.kind === "line" || element.kind === "arrow");
}
function supportsQuickAddHandles(element) {
  return element.type === "shape" && element.kind !== "line" && element.kind !== "arrow" && element.kind !== "container";
}
function boxLocalToWorld(box, point) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const radians = box.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  return { x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians), y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians) };
}
function boxWorldToLocal(box, point) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const radians = -box.rotation * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  return { x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians), y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians) };
}
function boxHandlePoints(box) {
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
function boxBottomCenterPoint(box) {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y + box.height });
}
function boxBottomRotationHandlePoint(box, distance) {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y + box.height + distance });
}
function lineEndpoints(shape, orthoPolyline) {
  if (orthoPolyline && orthoPolyline.length >= 2) {
    return { start: orthoPolyline[0], end: orthoPolyline[orthoPolyline.length - 1] };
  }
  return {
    start: boxLocalToWorld(shape, { x: shape.x, y: shape.y + shape.height / 2 }),
    end: boxLocalToWorld(shape, { x: shape.x + shape.width, y: shape.y + shape.height / 2 })
  };
}
function resizeBoxFromHandle(box, source, handle, worldPoint, options) {
  var _a, _b;
  const minW = Math.max(12, (_a = options == null ? void 0 : options.minWidth) != null ? _a : 28);
  const minH = Math.max(12, (_b = options == null ? void 0 : options.minHeight) != null ? _b : 24);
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
  if (isCorner && (options == null ? void 0 : options.lockAspect) && source.width > 0 && source.height > 0) {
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
  box.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
}
function updateLineEndpoint(shape, source, end, worldPoint, options) {
  const original = lineEndpoints(source);
  const fixed = end === "start" ? original.end : original.start;
  const rawDx = worldPoint.x - fixed.x;
  const rawDy = worldPoint.y - fixed.y;
  const rawDist = Math.max(20, Math.hypot(rawDx, rawDy));
  let angleRad = Math.atan2(rawDy, rawDx);
  let rawDeg = (angleRad * 180 / Math.PI % 360 + 360) % 360;
  let snapped = false;
  if (options == null ? void 0 : options.shiftKey) {
    rawDeg = Math.round(rawDeg / 15) * 15 % 360;
    angleRad = rawDeg * Math.PI / 180;
    snapped = true;
  } else {
    const target = Math.round(rawDeg / 45) * 45 % 360;
    const diff = Math.abs((rawDeg - target + 540) % 360 - 180);
    if (diff <= 4) {
      rawDeg = target;
      angleRad = rawDeg * Math.PI / 180;
      snapped = true;
    }
  }
  const dragged = { x: fixed.x + Math.cos(angleRad) * rawDist, y: fixed.y + Math.sin(angleRad) * rawDist };
  const p1 = end === "start" ? dragged : fixed;
  const p2 = end === "start" ? fixed : dragged;
  const dist2 = Math.max(20, Math.hypot(p2.x - p1.x, p2.y - p1.y));
  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const height = Math.max(24, source.height || 24);
  const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI % 360 + 360) % 360;
  shape.x = midX - dist2 / 2;
  shape.y = midY - height / 2;
  shape.width = dist2;
  shape.height = height;
  shape.rotation = angleDeg;
  shape.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return { angle: Math.round(angleDeg) % 360, length: Math.round(dist2), snapped };
}
function boxCorners(box) {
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
function boxTopCenterPoint(box) {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y });
}
function boxRotationHandlePoint(box, distance) {
  return boxLocalToWorld(box, { x: box.x + box.width / 2, y: box.y - distance });
}
function imageCropHandlePoints(image) {
  const left = image.x;
  const right = image.x + image.width;
  const top = image.y;
  const bottom = image.y + image.height;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return {
    nw: boxLocalToWorld(image, { x: left, y: top }),
    n: boxLocalToWorld(image, { x: centerX, y: top }),
    ne: boxLocalToWorld(image, { x: right, y: top }),
    e: boxLocalToWorld(image, { x: right, y: centerY }),
    se: boxLocalToWorld(image, { x: right, y: bottom }),
    s: boxLocalToWorld(image, { x: centerX, y: bottom }),
    sw: boxLocalToWorld(image, { x: left, y: bottom }),
    w: boxLocalToWorld(image, { x: left, y: centerY })
  };
}
function elementBounds(element) {
  var _a, _b;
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
function elementIntersectsLasso(element, polygon, polyline) {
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
  return corners.some((point) => pointInPolygon(point, polygon)) || polygon.some((point) => pointInPolygon(point, corners)) || polylineIntersectsPolygon([...corners, corners[0]], polygon);
}
function elementIntersectsBounds(element, bounds, polyline) {
  var _a, _b;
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
function hitTestElement(element, point, tolerance, polyline) {
  var _a, _b;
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
  const radius = ((_b = (_a = element.brush) == null ? void 0 : _a.size) != null ? _b : element.size) / 2 + tolerance;
  if (element.points.length === 1) return Math.hypot(point.x - element.points[0].x, point.y - element.points[0].y) <= radius;
  for (let index = 0; index < element.points.length - 1; index++) {
    if (distanceToSegment(point, element.points[index], element.points[index + 1]) <= radius) return true;
  }
  return false;
}
function scaleElementFromAnchor(element, source, anchor, scale) {
  element.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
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
function translateElement(element, source, dx, dy) {
  element.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (isBoxElement(element) && isBoxElement(source)) {
    element.x = source.x + dx;
    element.y = source.y + dy;
  } else if (element.type === "stroke" && source.type === "stroke") {
    element.points = source.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
  }
}
function clipRayToBounds(bounds, dirX, dirY, gap = 6) {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const hw = Math.max(1, (bounds.maxX - bounds.minX) / 2 + gap);
  const hh = Math.max(1, (bounds.maxY - bounds.minY) / 2 + gap);
  const scaleX = Math.abs(dirX) > 1e-6 ? hw / Math.abs(dirX) : Infinity;
  const scaleY = Math.abs(dirY) > 1e-6 ? hh / Math.abs(dirY) : Infinity;
  const t = Math.min(scaleX, scaleY);
  return { x: cx + dirX * t, y: cy + dirY * t };
}
function syncConnectorGeometry(connector, startEl, endEl, now = (/* @__PURE__ */ new Date()).toISOString()) {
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
  const overlaps = vx * ux + vy * uy < 0;
  const start = overlaps ? { x: scx, y: scy } : p1;
  const end = overlaps ? { x: ecx, y: ecy } : p2;
  const dist2 = Math.max(20, overlaps ? len : rawDist);
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const height = Math.max(24, connector.height || 24);
  const angleDeg = (Math.atan2(dy, dx) * 180 / Math.PI % 360 + 360) % 360;
  return {
    ...connector,
    x: midX - dist2 / 2,
    y: midY - height / 2,
    width: dist2,
    height,
    rotation: angleDeg,
    updatedAt: now
  };
}
function syncConnectedShapes(elements, movedIds, now = (/* @__PURE__ */ new Date()).toISOString()) {
  const byId = /* @__PURE__ */ new Map();
  for (const el of elements) byId.set(el.id, el);
  const before = [];
  const after = [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.type !== "shape" || el.locked || movedIds.has(el.id)) continue;
    if (!el.startElementId || !el.endElementId) continue;
    if (!movedIds.has(el.startElementId) && !movedIds.has(el.endElementId)) continue;
    const startEl = byId.get(el.startElementId);
    const endEl = byId.get(el.endElementId);
    if (!startEl || !endEl) continue;
    const next = syncConnectorGeometry(el, startEl, endEl, now);
    if (Math.abs(next.x - el.x) < 1e-4 && Math.abs(next.y - el.y) < 1e-4 && Math.abs(next.width - el.width) < 1e-4 && Math.abs(next.rotation - el.rotation) < 1e-4) {
      continue;
    }
    before.push(structuredClone(el));
    elements[i] = next;
    after.push(structuredClone(next));
  }
  return { before, after };
}
function distanceToPolyline(point, points) {
  let best = Infinity;
  for (let index = 0; index < points.length - 1; index++) {
    best = Math.min(best, distanceToSegment(point, points[index], points[index + 1]));
  }
  return best;
}
function polylineMidpoint(points) {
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
function dedupePolylinePoints(raw) {
  const result = [];
  for (const pt of raw) {
    const prev = result[result.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.5) result.push(pt);
  }
  if (result.length < 2 && raw.length >= 2) return [raw[0], raw[raw.length - 1]];
  return result;
}
function computeOrthogonalConnectorPoints(startEl, endEl, gap = 6) {
  const sb = elementBounds(startEl);
  const eb = elementBounds(endEl);
  const scx = (sb.minX + sb.maxX) / 2;
  const scy = (sb.minY + sb.maxY) / 2;
  const ecx = (eb.minX + eb.maxX) / 2;
  const ecy = (eb.minY + eb.maxY) / 2;
  if (Math.abs(ecx - scx) >= Math.abs(ecy - scy)) {
    const dir2 = ecx >= scx ? 1 : -1;
    const p12 = { x: dir2 > 0 ? sb.maxX + gap : sb.minX - gap, y: scy };
    const p22 = { x: dir2 > 0 ? eb.minX - gap : eb.maxX + gap, y: ecy };
    const midX = (p12.x + p22.x) / 2;
    return dedupePolylinePoints([p12, { x: midX, y: p12.y }, { x: midX, y: p22.y }, p22]);
  }
  const dir = ecy >= scy ? 1 : -1;
  const p1 = { x: scx, y: dir > 0 ? sb.maxY + gap : sb.minY - gap };
  const p2 = { x: ecx, y: dir > 0 ? eb.minY - gap : eb.maxY + gap };
  const midY = (p1.y + p2.y) / 2;
  return dedupePolylinePoints([p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2]);
}
function orthogonalConnectorPolylines(elements) {
  const byId = /* @__PURE__ */ new Map();
  for (const element of elements) byId.set(element.id, element);
  const polylines = /* @__PURE__ */ new Map();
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
var foldedCapsuleMap = /* @__PURE__ */ new WeakMap();
function getFoldedCapsuleGeometry(outline) {
  return foldedCapsuleMap.get(outline);
}
function pressureOutline(points, size, mode) {
  const samples = resampleCenterline(points, 0.9);
  if (samples.length < 2) return samples;
  const pressures = stabilizePressure(samples.map((point) => point.pressure), mode);
  const left = [];
  const right = [];
  const radii = [];
  for (let index = 0; index < samples.length; index++) {
    const before = samples[Math.max(0, index - 1)];
    const after = samples[Math.min(samples.length - 1, index + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.max(1e-4, Math.hypot(dx, dy));
    const nx = -dy / length;
    const ny = dx / length;
    const radius = size * pressureScale(pressures[index], mode) / 2;
    radii.push(radius);
    left.push({ ...samples[index], x: samples[index].x + nx * radius, y: samples[index].y + ny * radius });
    right.push({ ...samples[index], x: samples[index].x - nx * radius, y: samples[index].y - ny * radius });
  }
  let hasFold = false;
  for (let index = 0; index < samples.length - 1; index++) {
    const cx = samples[index + 1].x - samples[index].x;
    const cy = samples[index + 1].y - samples[index].y;
    if (cx * cx + cy * cy < 1e-8) continue;
    const lx = left[index + 1].x - left[index].x;
    const ly = left[index + 1].y - left[index].y;
    const rx = right[index + 1].x - right[index].x;
    const ry = right[index + 1].y - right[index].y;
    if (lx * cx + ly * cy < 0 || rx * cx + ry * cy < 0) {
      hasFold = true;
      break;
    }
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
  if (hasFold) foldedCapsuleMap.set(outline, { samples, radii });
  return outline;
}

// src/rendering/stroke-paint.ts
function strokeCompositeOperation(_kind) {
  return "source-over";
}

// src/rendering/ink-engine.ts
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
function isCalligraphyBrush(brush2) {
  return brush2.kind !== "highlighter" && brush2.inkEngine === "calligraphy";
}
function oneEuroAlpha(cutoffHz, dtSec) {
  const safeDt = Math.max(2e-3, Math.min(0.1, dtSec));
  const tau = 1 / (2 * Math.PI * Math.max(0.15, cutoffHz));
  return 1 / (1 + tau / safeDt);
}
function findChordDir(points, index, step, minDist = 1.8) {
  const origin = points[index];
  let i = index + step;
  while (i >= 0 && i < points.length) {
    const dx = step === 1 ? points[i].x - origin.x : origin.x - points[i].x;
    const dy = step === 1 ? points[i].y - origin.y : origin.y - points[i].y;
    const len = Math.hypot(dx, dy);
    if (len >= minDist) return { x: dx / len, y: dy / len };
    i += step;
  }
  return null;
}
function smoothCalligraphyPoints(points, stabilization = 0.38, cornerChord = 6.5) {
  if (points.length === 0) return [];
  const filtered = [{ ...points[0] }];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = filtered[filtered.length - 1];
    const curr = points[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 0.2) {
      filtered.push({ ...curr });
    }
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    const prev = filtered[filtered.length - 1];
    if (Math.hypot(last.x - prev.x, last.y - prev.y) >= 0.05 || filtered.length === 1) {
      filtered.push({ ...last });
    } else {
      filtered[filtered.length - 1] = { ...last };
    }
  }
  const n = filtered.length;
  if (n < 3) return filtered;
  const stab = clamp(stabilization, 0, 1);
  if (stab <= 1e-3) return filtered;
  const cornerWeight = new Array(n).fill(0);
  cornerWeight[0] = 1;
  cornerWeight[n - 1] = 1;
  const safeChord = Math.max(4.5, cornerChord);
  for (let i = 1; i < n - 1; i++) {
    const inDir = findChordDir(filtered, i, -1, safeChord);
    const outDir = findChordDir(filtered, i, 1, safeChord);
    let weight = 0;
    if (inDir && outDir) {
      const cosTheta = inDir.x * outDir.x + inDir.y * outDir.y;
      if (cosTheta <= 0.5) {
        weight = 1;
      } else if (cosTheta < 0.78) {
        weight = (0.78 - cosTheta) / (0.78 - 0.5);
      }
    }
    const prev = filtered[i - 1];
    const curr = filtered[i];
    const dt = Math.max(0, curr.time - prev.time);
    const dist2 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dt > 55 && dist2 / Math.max(1, dt) < 0.08) {
      weight = Math.max(weight, 0.85);
    }
    cornerWeight[i] = weight;
  }
  const minCutoff = 1.65 - 1.15 * stab;
  const beta = 0.08 + 0.05 * (1 - stab);
  const fwd = filtered.map((p) => ({ ...p }));
  let speedEma = 0;
  for (let i = 1; i < n - 1; i++) {
    const prevRaw = filtered[i - 1];
    const curr = filtered[i];
    const dtMs = curr.time > prevRaw.time ? curr.time - prevRaw.time : 8;
    const dtSec = dtMs / 1e3;
    const instSpeed = Math.hypot(curr.x - prevRaw.x, curr.y - prevRaw.y) / Math.max(1, dtMs);
    speedEma = speedEma === 0 ? instSpeed : speedEma * 0.6 + instSpeed * 0.4;
    const cutoff = minCutoff + beta * speedEma * 1e3 * 0.025;
    const alpha = oneEuroAlpha(cutoff, dtSec);
    const prevF = fwd[i - 1];
    const targetX = prevF.x + alpha * (curr.x - prevF.x);
    const targetY = prevF.y + alpha * (curr.y - prevF.y);
    const w = 1 - cornerWeight[i];
    fwd[i].x = curr.x + (targetX - curr.x) * w;
    fwd[i].y = curr.y + (targetY - curr.y) * w;
  }
  const out = fwd.map((p) => ({ ...p }));
  const backMix = 0.34 * stab;
  for (let i = n - 2; i >= 1; i--) {
    const w = (1 - cornerWeight[i]) * backMix;
    out[i].x = out[i].x * (1 - w) + out[i + 1].x * w;
    out[i].y = out[i].y * (1 - w) + out[i + 1].y * w;
  }
  return out;
}
function centripetalCatmullRomAt(p0, p1, p2, p3, t0, t1, t2, t3, u) {
  const lerpPt = (ax, ay, bx, by, ta, tb) => {
    const denom = tb - ta;
    if (denom <= 1e-6) return { x: ax, y: ay };
    const f1 = (tb - u) / denom;
    const f2 = (u - ta) / denom;
    return { x: ax * f1 + bx * f2, y: ay * f1 + by * f2 };
  };
  const a1 = lerpPt(p0.x, p0.y, p1.x, p1.y, t0, t1);
  const a2 = lerpPt(p1.x, p1.y, p2.x, p2.y, t1, t2);
  const a3 = lerpPt(p2.x, p2.y, p3.x, p3.y, t2, t3);
  const b1 = lerpPt(a1.x, a1.y, a2.x, a2.y, t0, t2);
  const b2 = lerpPt(a2.x, a2.y, a3.x, a3.y, t1, t3);
  return lerpPt(b1.x, b1.y, b2.x, b2.y, t1, t2);
}
function resampleCentripetal(points, spacing) {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const safeSpacing = Math.max(0.45, spacing);
  const distPow = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));
  const result = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const p0 = i > 0 ? points[i - 1] : { x: p1.x * 2 - p2.x, y: p1.y * 2 - p2.y, pressure: p1.pressure, time: p1.time };
    const p3 = i + 2 < points.length ? points[i + 2] : { x: p2.x * 2 - p1.x, y: p2.y * 2 - p1.y, pressure: p2.pressure, time: p2.time };
    const t0 = 0;
    const t1 = t0 + distPow(p0, p1);
    const t2 = t1 + distPow(p1, p2);
    const t3 = t2 + distPow(p2, p3);
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.min(48, Math.ceil(segLen / safeSpacing)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const u = t1 + (t2 - t1) * t;
      const pos = centripetalCatmullRomAt(p0, p1, p2, p3, t0, t1, t2, t3, u);
      result.push({
        x: pos.x,
        y: pos.y,
        pressure: p1.pressure + (p2.pressure - p1.pressure) * t,
        time: p1.time + (p2.time - p1.time) * t
      });
    }
  }
  result.push({ ...points[points.length - 1] });
  return result;
}
function pressureRange(brush2) {
  if (brush2.pressure === "off") return { min: 1, max: 1 };
  if (brush2.kind === "ballpoint") {
    if (brush2.pressure === "soft") return { min: 0.86, max: 1.08 };
    if (brush2.pressure === "standard") return { min: 0.78, max: 1.12 };
    return { min: 0.72, max: 1.16 };
  }
  if (brush2.pressure === "soft") return { min: 0.68, max: 1.18 };
  if (brush2.pressure === "standard") return { min: 0.48, max: 1.32 };
  return { min: 0.34, max: 1.48 };
}
function velocityRange(brush2) {
  if (brush2.pressure === "off") return { min: 1, max: 1 };
  if (brush2.kind === "ballpoint") {
    if (brush2.pressure === "soft") return { min: 0.9, max: 1.05 };
    if (brush2.pressure === "standard") return { min: 0.84, max: 1.08 };
    return { min: 0.78, max: 1.12 };
  }
  if (brush2.pressure === "soft") return { min: 0.84, max: 1.08 };
  if (brush2.pressure === "standard") return { min: 0.66, max: 1.18 };
  return { min: 0.5, max: 1.28 };
}
function computeCalligraphyRadii(samples, brush2, options = {}) {
  var _a;
  const n = samples.length;
  if (n === 0) return [];
  const baseRadius = Math.max(0.25, brush2.size / 2);
  const isComplete = options.isComplete !== false;
  const entryEnabled = options.entryTaper !== false;
  const exitEnabled = options.exitTaper !== false;
  const arc = new Array(n).fill(0);
  const rawSpeed = new Array(n).fill(0);
  let pMin = Number.POSITIVE_INFINITY;
  let pMax = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    const p = Number.isFinite(samples[i].pressure) ? clamp(samples[i].pressure, 0.02, 1) : 0.35;
    if (p < pMin) pMin = p;
    if (p > pMax) pMax = p;
    if (i > 0) {
      const dist2 = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
      arc[i] = arc[i - 1] + dist2;
      const dt = samples[i].time - samples[i - 1].time;
      rawSpeed[i] = dt > 0.25 ? clamp(dist2 / dt, 0, 3.2) : rawSpeed[i - 1];
    }
  }
  if (n > 1) rawSpeed[0] = rawSpeed[1];
  const totalLen = arc[n - 1];
  const speed = new Array(n).fill(0);
  speed[0] = rawSpeed[0];
  for (let i = 1; i < n; i++) speed[i] = speed[i - 1] * 0.72 + rawSpeed[i] * 0.28;
  for (let i = n - 2; i >= 0; i--) speed[i] = speed[i] * 0.72 + speed[i + 1] * 0.28;
  const hasStylusPressure = pMax - pMin > 0.04;
  const filteredP = new Array(n).fill(0.5);
  for (let i = 0; i < n; i++) {
    const p0 = clamp(Number.isFinite(samples[Math.max(0, i - 1)].pressure) ? samples[Math.max(0, i - 1)].pressure : 0.35, 0.02, 1);
    const p1 = clamp(Number.isFinite(samples[i].pressure) ? samples[i].pressure : 0.35, 0.02, 1);
    const p2 = clamp(Number.isFinite(samples[Math.min(n - 1, i + 1)].pressure) ? samples[Math.min(n - 1, i + 1)].pressure : 0.35, 0.02, 1);
    filteredP[i] = p0 * 0.22 + p1 * 0.56 + p2 * 0.22;
  }
  for (let i = 1; i < n; i++) {
    const delta = clamp(filteredP[i] - filteredP[i - 1], -0.12, 0.12);
    filteredP[i] = filteredP[i - 1] + delta;
  }
  const range = hasStylusPressure ? pressureRange(brush2) : velocityRange(brush2);
  const rawRadii = new Array(n);
  for (let i = 0; i < n; i++) {
    const vNorm = clamp(speed[i] / 1.15, 0, 1);
    let signal;
    if (brush2.pressure === "off") {
      signal = 1;
    } else if (hasStylusPressure) {
      signal = 0.82 * Math.pow(filteredP[i], 0.78) + 0.18 * (1 - 0.55 * vNorm);
    } else {
      signal = 1 - 0.58 * Math.pow(vNorm, 0.85);
    }
    const scale = brush2.pressure === "off" ? 1 : range.min + (range.max - range.min) * clamp(signal, 0, 1);
    rawRadii[i] = baseRadius * scale;
  }
  const defaultTaper = brush2.kind === "pen" ? 0.65 : 0.15;
  const rawTaper = clamp((_a = brush2.taper) != null ? _a : defaultTaper, 0, 1);
  const dotFactor = smoothstep(brush2.size * 0.6, brush2.size * 2.5, totalLen);
  const taper = rawTaper * dotFactor;
  if (taper > 0.01 && totalLen > 0.5) {
    if (entryEnabled) {
      const entryDist = Math.min(totalLen * 0.22, brush2.size * (2.2 + 2.8 * taper));
      const entryMin = Math.max(0.28, 1 - 0.58 * taper);
      for (let i = 0; i < n; i++) {
        if (arc[i] >= entryDist) break;
        const factor = entryMin + (1 - entryMin) * smoothstep(0, entryDist, arc[i]);
        rawRadii[i] *= factor;
      }
    }
    if (exitEnabled) {
      let exitVSum = 0;
      let exitVCount = 0;
      const tailFrom = Math.max(0, n - Math.min(8, Math.max(4, Math.floor(n * 0.18))));
      for (let i = tailFrom; i < n; i++) {
        exitVSum += rawSpeed[i];
        exitVCount += 1;
      }
      const exitV = exitVCount > 0 ? exitVSum / exitVCount : 0;
      const flickFactor = clamp((exitV - 0.15) / 0.85, 0, 1);
      const fullExitDist = Math.min(
        totalLen * (0.16 + 0.18 * flickFactor),
        brush2.size * (1.2 + 1.4 * taper + (2 + 3.8 * taper) * flickFactor)
      );
      const fullExitMin = Math.max(
        0.14,
        (1 - 0.34 * taper) * (1 - flickFactor) + (1 - 0.84 * taper) * flickFactor
      );
      const exitDist = isComplete ? fullExitDist : Math.min(totalLen * 0.14, fullExitDist * 0.35);
      const exitMin = isComplete ? fullExitMin : Math.max(0.45, 1 - (1 - fullExitMin) * 0.45);
      for (let i = n - 1; i >= 0; i--) {
        const distFromEnd = totalLen - arc[i];
        if (distFromEnd >= exitDist) break;
        const factor = exitMin + (1 - exitMin) * smoothstep(0, exitDist, distFromEnd);
        rawRadii[i] *= factor;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    rawRadii[i] = Math.max(0.22, rawRadii[i]);
  }
  return rawRadii;
}
function buildCalligraphyGeometry(points, brush2, options = true) {
  var _a;
  const opts = typeof options === "boolean" ? { isComplete: options } : options;
  const cornerChord = Math.max(5.5, brush2.size * 1.4);
  const stabilized = smoothCalligraphyPoints(points, (_a = brush2.stabilization) != null ? _a : brush2.kind === "pen" ? 0.38 : 0.48, cornerChord);
  const spacing = Math.max(0.5, Math.min(1.05, brush2.size * 0.26));
  const samples = resampleCentripetal(stabilized, spacing);
  if (samples.length < 2) {
    return { samples, radii: samples.map(() => Math.max(0.25, brush2.size / 2)), outline: samples.map((p) => ({ ...p })), hasFold: false };
  }
  const radii = computeCalligraphyRadii(samples, brush2, opts);
  const left = [];
  const right = [];
  for (let i = 0; i < samples.length; i++) {
    const before = samples[Math.max(0, i - 1)];
    const after = samples[Math.min(samples.length - 1, i + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const r = radii[i];
    left.push({ ...samples[i], x: samples[i].x + nx * r, y: samples[i].y + ny * r });
    right.push({ ...samples[i], x: samples[i].x - nx * r, y: samples[i].y - ny * r });
  }
  let hasFold = false;
  for (let i = 0; i < samples.length - 1; i++) {
    const cx = samples[i + 1].x - samples[i].x;
    const cy = samples[i + 1].y - samples[i].y;
    if (cx * cx + cy * cy < 1e-8) continue;
    const lx = left[i + 1].x - left[i].x;
    const ly = left[i + 1].y - left[i].y;
    const rx = right[i + 1].x - right[i].x;
    const ry = right[i + 1].y - right[i].y;
    if (lx * cx + ly * cy < 0 || rx * cx + ry * cy < 0) {
      hasFold = true;
      break;
    }
  }
  const outline = [...left];
  const capSteps = 6;
  const end = samples[samples.length - 1];
  const endBefore = samples[samples.length - 2];
  const endAngle = Math.atan2(end.y - endBefore.y, end.x - endBefore.x);
  const endR = radii[radii.length - 1];
  for (let step = 1; step <= capSteps; step++) {
    const angle = endAngle + Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...end, x: end.x + Math.cos(angle) * endR, y: end.y + Math.sin(angle) * endR });
  }
  for (let i = right.length - 2; i >= 0; i--) outline.push(right[i]);
  const start = samples[0];
  const startAfter = samples[1];
  const startAngle = Math.atan2(startAfter.y - start.y, startAfter.x - start.x);
  const startR = radii[0];
  for (let step = 1; step <= capSteps; step++) {
    const angle = startAngle - Math.PI / 2 - Math.PI * step / capSteps;
    outline.push({ ...start, x: start.x + Math.cos(angle) * startR, y: start.y + Math.sin(angle) * startR });
  }
  return { samples, radii, outline, hasFold };
}
function geometryToPath(geom) {
  const path = new Path2D();
  if (geom.samples.length === 0) return path;
  if (geom.hasFold) {
    const { samples, radii } = geom;
    const lastIdx = samples.length - 1;
    const kept = [];
    let i = 0;
    while (i < lastIdx) {
      kept.push(i);
      const r = radii[i];
      const step = Math.max(1, Math.min(3, Math.floor(r * 0.25 / 0.85)));
      i += step;
    }
    kept.push(lastIdx);
    for (let k = 0; k < kept.length; k++) {
      const idx = kept[k];
      const p = samples[idx];
      const r = radii[idx];
      if (r <= 0) continue;
      path.moveTo(p.x + r, p.y);
      path.arc(p.x, p.y, r, 0, Math.PI * 2, false);
      path.closePath();
    }
    for (let k = 0; k < kept.length - 1; k++) {
      const i0 = kept[k];
      const i1 = kept[k + 1];
      const p0 = samples[i0];
      const p1 = samples[i1];
      const r0 = radii[i0];
      const r1 = radii[i1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist2 = Math.hypot(dx, dy);
      if (dist2 > Math.abs(r1 - r0) + 1e-4) {
        const ux = dx / dist2;
        const uy = dy / dist2;
        const sinA = clamp((r0 - r1) / dist2, -1, 1);
        const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
        const n1x = ux * sinA - uy * cosA;
        const n1y = uy * sinA + ux * cosA;
        const n2x = ux * sinA + uy * cosA;
        const n2y = uy * sinA - ux * cosA;
        path.moveTo(p0.x + n2x * r0, p0.y + n2y * r0);
        path.lineTo(p1.x + n2x * r1, p1.y + n2y * r1);
        path.lineTo(p1.x + n1x * r1, p1.y + n1y * r1);
        path.lineTo(p0.x + n1x * r0, p0.y + n1y * r0);
        path.closePath();
      }
    }
    return path;
  }
  const pts = geom.outline;
  if (pts.length === 0) return path;
  const last = pts[pts.length - 1];
  path.moveTo((last.x + pts[0].x) / 2, (last.y + pts[0].y) / 2);
  for (let i = 0; i < pts.length; i++) {
    const point = pts[i];
    const next = pts[(i + 1) % pts.length];
    path.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  path.closePath();
  return path;
}
function buildCalligraphyPath(points, brush2, options = true) {
  const geom = buildCalligraphyGeometry(points, brush2, options);
  return { path: geometryToPath(geom), outlineCount: geom.outline.length };
}
function drawCalligraphyStroke(ctx, stroke, brush2, isComplete, strokePathCache, activeStrokeCache) {
  if (stroke.points.length === 0) return 0;
  if (!isComplete && activeStrokeCache && stroke.points.length > 1) {
    const resolved = activeStrokeCache.resolve(stroke, brush2);
    ctx.save();
    ctx.globalAlpha = brush2.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush2.kind);
    ctx.fillStyle = brush2.color;
    for (const path2 of resolved.bakedPaths) ctx.fill(path2);
    ctx.fill(resolved.tailPath);
    ctx.restore();
    return resolved.outlineCount;
  }
  if (stroke.points.length === 1) {
    ctx.save();
    ctx.globalAlpha = brush2.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush2.kind);
    ctx.fillStyle = brush2.color;
    const p = clamp(Number.isFinite(stroke.points[0].pressure) ? stroke.points[0].pressure : 0.45, 0.05, 1);
    const scale = brush2.pressure === "off" ? 1 : brush2.kind === "ballpoint" ? 0.85 + 0.25 * p : 0.55 + 0.72 * Math.pow(p, 0.8);
    ctx.beginPath();
    ctx.arc(stroke.points[0].x, stroke.points[0].y, brush2.size * scale / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return 1;
  }
  const cached = strokePathCache.get(stroke.id);
  let path;
  let outlineCount = 0;
  if (isComplete && (cached == null ? void 0 : cached.pointCount) === stroke.points.length) {
    path = cached.path;
  } else {
    const built = buildCalligraphyPath(stroke.points, brush2, isComplete);
    path = built.path;
    outlineCount = built.outlineCount;
    if (isComplete) {
      if (strokePathCache.size >= 3e3) {
        const oldest = strokePathCache.keys().next().value;
        if (oldest !== void 0) strokePathCache.delete(oldest);
      }
      strokePathCache.set(stroke.id, { pointCount: stroke.points.length, path });
    }
  }
  ctx.save();
  ctx.globalAlpha = brush2.opacity;
  ctx.globalCompositeOperation = strokeCompositeOperation(brush2.kind);
  ctx.fillStyle = brush2.color;
  ctx.fill(path);
  ctx.restore();
  return outlineCount;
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
  const capsule = getFoldedCapsuleGeometry(points);
  if (capsule) {
    const { samples, radii } = capsule;
    const lastIdx = samples.length - 1;
    const kept = [];
    let i = 0;
    while (i < lastIdx) {
      kept.push(i);
      const r = radii[i];
      const step = Math.max(1, Math.min(4, Math.floor(r * 0.25 / 0.9)));
      i += step;
    }
    kept.push(lastIdx);
    for (let k = 0; k < kept.length; k++) {
      const idx = kept[k];
      const p = samples[idx];
      const r = radii[idx];
      if (r <= 0) continue;
      path.moveTo(p.x + r, p.y);
      path.arc(p.x, p.y, r, 0, Math.PI * 2, false);
      path.closePath();
    }
    for (let k = 0; k < kept.length - 1; k++) {
      const i0 = kept[k];
      const i1 = kept[k + 1];
      const p0 = samples[i0];
      const p1 = samples[i1];
      const r0 = radii[i0];
      const r1 = radii[i1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist2 = Math.hypot(dx, dy);
      if (dist2 > Math.abs(r1 - r0) + 1e-4) {
        const ux = dx / dist2;
        const uy = dy / dist2;
        const sinA = Math.max(-1, Math.min(1, (r0 - r1) / dist2));
        const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
        const n1x = ux * sinA - uy * cosA;
        const n1y = uy * sinA + ux * cosA;
        const n2x = ux * sinA + uy * cosA;
        const n2y = uy * sinA - ux * cosA;
        path.moveTo(p0.x + n2x * r0, p0.y + n2y * r0);
        path.lineTo(p1.x + n2x * r1, p1.y + n2y * r1);
        path.lineTo(p1.x + n1x * r1, p1.y + n1y * r1);
        path.lineTo(p0.x + n1x * r0, p0.y + n1y * r0);
        path.closePath();
      }
    }
    return path;
  }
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
    const calligraphy = isCalligraphyBrush(brush2) && points.length > 1;
    const isOutline = calligraphy || brush2.kind !== "highlighter" && brush2.pressure !== "off" && points.length > 1;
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
      const path = calligraphy ? buildCalligraphyPath(slice, brush2, { isComplete: false, entryTaper: chunkStart === 0, exitTaper: false }).path : isOutline ? outlineToPath(pressureOutline(slice, brush2.size, brush2.pressure)) : centerlineToPath(smoothCenterline(slice));
      state.bakedPaths.push(path);
      state.committedEnd += CHUNK_STEP;
    }
    const tailStart = state.committedEnd === 0 ? 0 : Math.max(0, state.committedEnd - OVERLAP);
    if (state.tailStart !== tailStart || state.tailLength !== points.length - tailStart) {
      const tail = points.slice(tailStart);
      if (calligraphy) {
        const built = buildCalligraphyPath(tail, brush2, { isComplete: false, entryTaper: tailStart === 0, exitTaper: true });
        state.tailPath = built.path;
        state.lastOutlineCount = built.outlineCount;
      } else if (isOutline) {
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
function drawRoundedHandlePill(ctx, center, width, height, angleDeg) {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(hw, hh);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angleDeg * Math.PI / 180);
  ctx.beginPath();
  ctx.moveTo(-hw + r, -hh);
  ctx.lineTo(hw - r, -hh);
  ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
  ctx.lineTo(hw, hh - r);
  ctx.quadraticCurveTo(hw, hh, hw - r, hh);
  ctx.lineTo(-hw + r, hh);
  ctx.quadraticCurveTo(-hw, hh, -hw, hh - r);
  ctx.lineTo(-hw, -hh + r);
  ctx.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
function drawRotateGlyph(ctx, center, zoom, active) {
  const r = 4.9 / zoom;
  const startAngle = Math.PI * 0.28;
  const endAngle = Math.PI * 1.75;
  ctx.save();
  ctx.strokeStyle = active ? "#007aff" : "#3a3a3c";
  ctx.lineWidth = 1.55 / zoom;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(center.x, center.y, r, startAngle, endAngle, false);
  ctx.stroke();
  const tx = center.x + Math.cos(endAngle) * r;
  const ty = center.y + Math.sin(endAngle) * r;
  const tangentAngle = endAngle + Math.PI / 2;
  const wing = 2.65 / zoom;
  ctx.beginPath();
  ctx.moveTo(tx + Math.cos(tangentAngle + 2.38) * wing, ty + Math.sin(tangentAngle + 2.38) * wing);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx + Math.cos(tangentAngle - 2.38) * wing, ty + Math.sin(tangentAngle - 2.38) * wing);
  ctx.stroke();
  ctx.restore();
}
function drawDragHudPill(ctx, hud, zoom) {
  const fs = 12 / zoom;
  ctx.save();
  ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  const textW = ctx.measureText(hud.label).width;
  const padX = 8 / zoom;
  const pw = textW + padX * 2;
  const ph = 22 / zoom;
  const px = hud.point.x + 16 / zoom;
  const py = hud.point.y - ph - 14 / zoom;
  const r = ph / 2;
  ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
  ctx.shadowBlur = 8 / zoom;
  ctx.shadowOffsetY = 2 / zoom;
  ctx.fillStyle = hud.snapped ? "#007aff" : "rgba(28, 28, 30, 0.9)";
  ctx.beginPath();
  ctx.moveTo(px + r, py);
  ctx.lineTo(px + pw - r, py);
  ctx.quadraticCurveTo(px + pw, py, px + pw, py + r);
  ctx.lineTo(px + pw, py + ph - r);
  ctx.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
  ctx.lineTo(px + r, py + ph);
  ctx.quadraticCurveTo(px, py + ph, px, py + ph - r);
  ctx.lineTo(px, py + r);
  ctx.quadraticCurveTo(px, py, px + r, py);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(hud.label, px + pw / 2, py + ph / 2 + 0.5 / zoom);
  ctx.restore();
}
function drawSelectionOverlay(ctx, selected, bounds, editMode, dragView, zoom, editingElementId = null, guides = [], selectedOrthoPolyline = null, connectStartBounds = null, dragHud = null, attachTargetBounds = null) {
  ctx.save();
  ctx.strokeStyle = "#007aff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([]);
  const hideForEditor = editingElementId !== null && selected.length === 1 && selected[0].id === editingElementId;
  if (attachTargetBounds) {
    const pad = 5 / zoom;
    const x = attachTargetBounds.minX - pad;
    const y = attachTargetBounds.minY - pad;
    const w = attachTargetBounds.maxX - attachTargetBounds.minX + pad * 2;
    const h = attachTargetBounds.maxY - attachTargetBounds.minY + pad * 2;
    ctx.save();
    ctx.strokeStyle = "rgba(52, 199, 89, 0.28)";
    ctx.lineWidth = 8 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = "#34c759";
    ctx.lineWidth = 2.4 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
  if (connectStartBounds) {
    const pad = 5 / zoom;
    const x = connectStartBounds.minX - pad;
    const y = connectStartBounds.minY - pad;
    const w = connectStartBounds.maxX - connectStartBounds.minX + pad * 2;
    const h = connectStartBounds.maxY - connectStartBounds.minY + pad * 2;
    ctx.save();
    ctx.strokeStyle = "rgba(0, 122, 255, 0.28)";
    ctx.lineWidth = 7 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = "#007aff";
    ctx.lineWidth = 2.2 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
  const singleLine = selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked ? selected[0] : null;
  if (singleLine && !hideForEditor) {
    const poly = selectedOrthoPolyline && selectedOrthoPolyline.length >= 2 ? selectedOrthoPolyline : null;
    const endpoints = lineEndpoints(singleLine, poly);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.24)";
    ctx.lineWidth = 8 / zoom;
    ctx.beginPath();
    if (poly) {
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i].x, poly[i].y);
    } else {
      ctx.moveTo(endpoints.start.x, endpoints.start.y);
      ctx.lineTo(endpoints.end.x, endpoints.end.y);
    }
    ctx.stroke();
    ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = 2 / zoom;
    ctx.strokeStyle = "#007aff";
    ctx.fillStyle = "#ffffff";
    for (const pt of [endpoints.start, endpoints.end]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (bounds && !hideForEditor) {
    const editableImage = selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
    const rotatableBox = selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked ? selected[0] : null;
    const activeEditMode = editMode === "crop" && editableImage ? "crop" : editMode === "rotate" && rotatableBox ? "rotate" : null;
    if (rotatableBox) {
      const corners = boxCorners(rotatableBox);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    }
    if (selected.length > 0 && selected.every((element) => !element.locked)) {
      if (editableImage && activeEditMode === "crop") {
        ctx.save();
        const cx = editableImage.x + editableImage.width / 2;
        const cy = editableImage.y + editableImage.height / 2;
        const hw = editableImage.width / 2;
        const hh = editableImage.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate(editableImage.rotation * Math.PI / 180);
        if ((dragView == null ? void 0 : dragView.kind) === "crop") {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
          ctx.lineWidth = 1 / zoom;
          ctx.beginPath();
          for (const f of [-1 / 6, 1 / 6]) {
            ctx.moveTo(editableImage.width * f, -hh);
            ctx.lineTo(editableImage.width * f, hh);
            ctx.moveTo(-hw, editableImage.height * f);
            ctx.lineTo(hw, editableImage.height * f);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = "#007aff";
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.strokeRect(-hw, -hh, editableImage.width, editableImage.height);
        ctx.setLineDash([]);
        const arm = Math.min(22 / zoom, hw * 0.45, hh * 0.45);
        const edgeBar = Math.min(22 / zoom, Math.min(editableImage.width, editableImage.height) * 0.35);
        const drawBrackets = (stroke, width) => {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(-hw, -hh + arm);
          ctx.lineTo(-hw, -hh);
          ctx.lineTo(-hw + arm, -hh);
          ctx.moveTo(hw - arm, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw, -hh + arm);
          ctx.moveTo(hw, hh - arm);
          ctx.lineTo(hw, hh);
          ctx.lineTo(hw - arm, hh);
          ctx.moveTo(-hw + arm, hh);
          ctx.lineTo(-hw, hh);
          ctx.lineTo(-hw, hh - arm);
          if (editableImage.width * zoom >= 56) {
            ctx.moveTo(-edgeBar / 2, -hh);
            ctx.lineTo(edgeBar / 2, -hh);
            ctx.moveTo(-edgeBar / 2, hh);
            ctx.lineTo(edgeBar / 2, hh);
          }
          if (editableImage.height * zoom >= 56) {
            ctx.moveTo(-hw, -edgeBar / 2);
            ctx.lineTo(-hw, edgeBar / 2);
            ctx.moveTo(hw, -edgeBar / 2);
            ctx.lineTo(hw, edgeBar / 2);
          }
          ctx.stroke();
        };
        ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        drawBrackets("#ffffff", 6 / zoom);
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        drawBrackets("#007aff", 3 / zoom);
        ctx.restore();
      } else if (rotatableBox && !activeEditMode) {
        const pts = boxHandlePoints(rotatableBox);
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        if (rotatableBox.width * zoom >= 56) {
          drawRoundedHandlePill(ctx, pts.n, 18 / zoom, 5.5 / zoom, rotatableBox.rotation);
          drawRoundedHandlePill(ctx, pts.s, 18 / zoom, 5.5 / zoom, rotatableBox.rotation);
        }
        if (rotatableBox.height * zoom >= 56) {
          drawRoundedHandlePill(ctx, pts.e, 5.5 / zoom, 18 / zoom, rotatableBox.rotation);
          drawRoundedHandlePill(ctx, pts.w, 5.5 / zoom, 18 / zoom, rotatableBox.rotation);
        }
        for (const corner of [pts.nw, pts.ne, pts.se, pts.sw]) {
          ctx.beginPath();
          ctx.arc(corner.x, corner.y, 5.5 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        const rotatingNow = (dragView == null ? void 0 : dragView.kind) === "rotate";
        const bottomAnchor = boxBottomCenterPoint(rotatableBox);
        const rotatePt = boxBottomRotationHandlePoint(rotatableBox, 28 / zoom);
        const knobR = 10 / zoom;
        const stemDx = rotatePt.x - bottomAnchor.x;
        const stemDy = rotatePt.y - bottomAnchor.y;
        const stemLen = Math.max(1e-3, Math.hypot(stemDx, stemDy));
        const stemEndX = rotatePt.x - stemDx / stemLen * knobR;
        const stemEndY = rotatePt.y - stemDy / stemLen * knobR;
        ctx.save();
        ctx.strokeStyle = rotatingNow ? "#007aff" : "rgba(0, 122, 255, 0.38)";
        ctx.lineWidth = 1.15 / zoom;
        ctx.beginPath();
        ctx.moveTo(bottomAnchor.x, bottomAnchor.y);
        ctx.lineTo(stemEndX, stemEndY);
        ctx.stroke();
        ctx.shadowColor = "rgba(0, 0, 0, 0.14)";
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 1.5;
        ctx.lineWidth = (rotatingNow ? 1.6 : 1.1) / zoom;
        ctx.strokeStyle = rotatingNow ? "#007aff" : "rgba(60, 60, 67, 0.18)";
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(rotatePt.x, rotatePt.y, knobR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawRotateGlyph(ctx, rotatePt, zoom, rotatingNow);
      } else if (!activeEditMode) {
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        for (const point of Object.values(handlePoints(bounds))) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 6 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (rotatableBox && activeEditMode === "rotate") {
        const top = boxTopCenterPoint(rotatableBox);
        const handle = boxRotationHandlePoint(rotatableBox, 34 / zoom);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(handle.x, handle.y);
        ctx.stroke();
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, 7.5 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  if (guides.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#007aff";
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.92;
    const tick = 4 / zoom;
    for (const guide of guides) {
      ctx.beginPath();
      if (guide.axis === "x") {
        ctx.moveTo(guide.value, guide.start);
        ctx.lineTo(guide.value, guide.end);
        ctx.moveTo(guide.value - tick, guide.start);
        ctx.lineTo(guide.value + tick, guide.start);
        ctx.moveTo(guide.value - tick, guide.end);
        ctx.lineTo(guide.value + tick, guide.end);
      } else {
        ctx.moveTo(guide.start, guide.value);
        ctx.lineTo(guide.end, guide.value);
        ctx.moveTo(guide.start, guide.value - tick);
        ctx.lineTo(guide.start, guide.value + tick);
        ctx.moveTo(guide.end, guide.value - tick);
        ctx.lineTo(guide.end, guide.value + tick);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  if ((dragView == null ? void 0 : dragView.kind) === "lasso" && dragView.lasso.length > 1) {
    ctx.fillStyle = "rgba(0, 122, 255, 0.10)";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.9)";
    ctx.beginPath();
    ctx.moveTo(dragView.lasso[0].x, dragView.lasso[0].y);
    for (const point of dragView.lasso.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if ((dragView == null ? void 0 : dragView.kind) === "marquee" && dragView.lasso.length === 2) {
    const start = dragView.lasso[0];
    const end = dragView.lasso[1];
    ctx.fillStyle = "rgba(0, 122, 255, 0.08)";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.9)";
    ctx.fillRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
    ctx.strokeRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  }
  ctx.setLineDash([]);
  if (dragHud) drawDragHudPill(ctx, dragHud, zoom);
  ctx.restore();
}

// src/assets/note-excerpt.ts
var MAX_EXCERPT_LENGTH = 260;
function buildNoteExcerpt(content) {
  const withoutFrontmatter = content.replace(/^---[\s\S]*?---(?:\r?\n|$)/, "");
  const cleaned = withoutFrontmatter.replace(/!\[[^\]]*\]\([^)]+\)/g, "").replace(/!\[\[[^\]]+\]\]/g, "").replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/```[\s\S]*?```/g, "").replace(/`([^`]+)`/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/^>\s*/gm, "").replace(/^[-*+]\s+/gm, "\u2022 ").replace(/[*_~]+/g, "").replace(/\r?\n{2,}/g, "\n").trim();
  if (cleaned.length <= MAX_EXCERPT_LENGTH) return cleaned;
  return `${cleaned.slice(0, MAX_EXCERPT_LENGTH).trimEnd()}\u2026`;
}
function noteBaseTitle(path) {
  var _a;
  const name = (_a = path.split("/").pop()) != null ? _a : path;
  return name.endsWith(".md") ? name.slice(0, -3) : name;
}

// src/rendering/dark-theme-colors.ts
var DARK_INK_ADAPTED = "#f2f2f7";
function parseHexColor(color2) {
  const trimmed = color2.trim();
  const m6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(trimmed);
  if (m6) {
    return {
      r: parseInt(m6[1], 16),
      g: parseInt(m6[2], 16),
      b: parseInt(m6[3], 16)
    };
  }
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(trimmed);
  if (m3) {
    return {
      r: parseInt(m3[1] + m3[1], 16),
      g: parseInt(m3[2] + m3[2], 16),
      b: parseInt(m3[3] + m3[3], 16)
    };
  }
  return null;
}
function relativeLuminance({ r, g, b }) {
  const lin = (channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function rgbToHex({ r, g, b }) {
  const clamp2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${clamp2(r)}${clamp2(g)}${clamp2(b)}`;
}
function liftDarkColoredInk({ r, g, b }, minLightness = 0.56) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (l >= minLightness) return rgbToHex({ r, g, b });
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = (gn - bn) / delta % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const targetL = minLightness;
  const targetS = Math.min(0.88, Math.max(0.45, s));
  const c = (1 - Math.abs(2 * targetL - 1)) * targetS;
  const x = c * (1 - Math.abs(h / 60 % 2 - 1));
  const m = targetL - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return rgbToHex({ r: (rp + m) * 255, g: (gp + m) * 255, b: (bp + m) * 255 });
}
function isNearBlackNeutral(color2) {
  const rgb = parseHexColor(color2);
  if (!rgb) return false;
  const chroma = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
  return relativeLuminance(rgb) < 0.16 && chroma <= 38;
}
function isLightColor(color2) {
  const rgb = parseHexColor(color2);
  if (!rgb) return true;
  return relativeLuminance(rgb) >= 0.45;
}
function adaptInkColorForCanvas(color2, darkCanvas) {
  if (!darkCanvas) return color2;
  if (isNearBlackNeutral(color2)) return DARK_INK_ADAPTED;
  const rgb = parseHexColor(color2);
  if (!rgb) return color2;
  if (relativeLuminance(rgb) < 0.14) return liftDarkColoredInk(rgb, 0.56);
  return color2;
}
function adaptStrokeForDarkCanvas(stroke, darkCanvas) {
  var _a, _b;
  if (!darkCanvas) return stroke;
  const rawColor = (_b = (_a = stroke.brush) == null ? void 0 : _a.color) != null ? _b : stroke.color;
  const adapted = adaptInkColorForCanvas(rawColor, true);
  if (adapted === rawColor) return stroke;
  return {
    ...stroke,
    color: adapted,
    brush: stroke.brush ? { ...stroke.brush, color: adapted } : void 0
  };
}

// src/rendering/element-painter.ts
var CANVAS_FONT_FAMILY = `-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
function wrapCanvasText(ctx, text, maxWidth, maxLines = 24) {
  const lines = [];
  const safeMax = Math.max(12, maxWidth);
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    if (para.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const candidate = current + ch;
      if (current && ctx.measureText(candidate).width > safeMax) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = candidate;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
  }
  return lines;
}
function drawTextElement(ctx, item, hideTextForEditor = false, darkCanvas = false) {
  var _a;
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const isSticky = item.variant === "sticky";
  const pad = isSticky ? 18 : 8;
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  if (isSticky) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.13)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.fillStyle = (_a = item.backgroundColor) != null ? _a : "#fff3a3";
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, -hh, 0, hh);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0.24)");
    sheen.addColorStop(0.55, "rgba(255, 255, 255, 0)");
    sheen.addColorStop(1, "rgba(0, 0, 0, 0.045)");
    ctx.fillStyle = sheen;
    ctx.fillRect(-hw, -hh, item.width, item.height);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 0.5);
    ctx.lineTo(hw - 2, -hh + 0.5);
    ctx.stroke();
    ctx.restore();
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.07)";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (item.backgroundColor) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.06)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.fillStyle = item.backgroundColor;
    ctx.fill();
    ctx.restore();
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.strokeStyle = "rgba(60, 60, 67, 0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (!item.text.trim() && !hideTextForEditor) {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = darkCanvas ? "rgba(235, 235, 245, 0.28)" : "rgba(60, 60, 67, 0.30)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!hideTextForEditor) {
    const isPlaceholder = item.text.trim().length === 0;
    const content = isPlaceholder ? isSticky ? "\u53CC\u51FB\u8F93\u5165\u4FBF\u7B7E\u2026" : "\u53CC\u51FB\u8F93\u5165\u6587\u5B57\u2026" : item.text;
    const fontSize = Math.max(10, Math.min(96, item.fontSize));
    const lineHeight = fontSize * (isSticky ? 1.48 : 1.42);
    ctx.save();
    roundedRectPath(ctx, -hw + 2, -hh + 2, Math.max(1, item.width - 4), Math.max(1, item.height - 4), isSticky ? 5 : 8);
    ctx.clip();
    ctx.font = `${isSticky ? "500" : "400"} ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const textInk = isSticky ? item.color : item.backgroundColor ? isLightColor(item.backgroundColor) ? item.color : adaptInkColorForCanvas(item.color, true) : adaptInkColorForCanvas(item.color, darkCanvas);
    ctx.fillStyle = isPlaceholder ? darkCanvas && !isSticky && (!item.backgroundColor || !isLightColor(item.backgroundColor)) ? "rgba(235, 235, 245, 0.45)" : "rgba(60, 60, 67, 0.42)" : textInk;
    const innerW = Math.max(12, item.width - pad * 2);
    const maxLines = Math.max(1, Math.floor((item.height - pad * 2) / lineHeight) + 1);
    const lines = wrapCanvasText(ctx, content, innerW, maxLines);
    let y = -hh + pad;
    for (const line of lines) {
      if (y > hh - 4) break;
      ctx.fillText(line, -hw + pad, y);
      y += lineHeight;
    }
    ctx.restore();
  }
  ctx.restore();
}
function drawNoteCardElement(ctx, item, preview, darkCanvas = false) {
  var _a, _b, _c;
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const pad = 16;
  const radius = 16;
  const isMissing = Boolean(preview == null ? void 0 : preview.missing);
  const accent = isMissing ? darkCanvas ? "#ff9f0a" : "#ff9500" : darkCanvas ? "#0a84ff" : "#007aff";
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  ctx.save();
  ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.36)" : "rgba(0, 0, 0, 0.11)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 7;
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.fillStyle = darkCanvas ? "#2c2c30" : "#ffffff";
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.clip();
  const headerH = 46;
  ctx.fillStyle = isMissing ? darkCanvas ? "rgba(255, 159, 10, 0.16)" : "rgba(255, 149, 0, 0.09)" : darkCanvas ? "rgba(10, 132, 255, 0.16)" : "rgba(0, 122, 255, 0.065)";
  ctx.fillRect(-hw, -hh, item.width, headerH);
  ctx.strokeStyle = isMissing ? darkCanvas ? "rgba(255, 159, 10, 0.28)" : "rgba(255, 149, 0, 0.16)" : darkCanvas ? "rgba(10, 132, 255, 0.26)" : "rgba(0, 122, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh + headerH - 0.5);
  ctx.lineTo(hw, -hh + headerH - 0.5);
  ctx.stroke();
  const badgeSize = 26;
  const badgeX = -hw + 12;
  const badgeY = -hh + (headerH - badgeSize) / 2;
  roundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 7);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.45;
  roundedRectPath(ctx, badgeX + 7, badgeY + 5.5, 12, 15, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(badgeX + 9.5, badgeY + 10.5);
  ctx.lineTo(badgeX + 16.5, badgeY + 10.5);
  ctx.moveTo(badgeX + 9.5, badgeY + 14.5);
  ctx.lineTo(badgeX + 15, badgeY + 14.5);
  ctx.stroke();
  const title = item.title || (preview == null ? void 0 : preview.title) || noteBaseTitle(item.path);
  ctx.font = `600 14.5px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const maxTitleW = Math.max(24, item.width - 78);
  const rawTitle = (_a = wrapCanvasText(ctx, title, maxTitleW, 1)[0]) != null ? _a : title;
  const displayTitle = rawTitle.length < title.length ? `${rawTitle.slice(0, Math.max(1, rawTitle.length - 1))}\u2026` : rawTitle;
  ctx.fillText(displayTitle, badgeX + badgeSize + 9, -hh + headerH / 2 + 0.5);
  ctx.font = `600 13px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = isMissing ? darkCanvas ? "rgba(255, 159, 10, 0.88)" : "rgba(178, 94, 0, 0.78)" : darkCanvas ? "rgba(10, 132, 255, 0.88)" : "rgba(0, 122, 255, 0.72)";
  ctx.textAlign = "right";
  ctx.fillText("\u2197", hw - 13, -hh + headerH / 2 + 0.5);
  ctx.font = `400 12.5px ${CANVAS_FONT_FAMILY}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (isMissing) {
    ctx.fillStyle = darkCanvas ? "#ff9f0a" : "#b25e00";
    ctx.fillText("\u627E\u4E0D\u5230\u7B14\u8BB0\u6587\u4EF6\uFF08\u53EF\u80FD\u5DF2\u79FB\u52A8\u6216\u5220\u9664\uFF09", -hw + pad, -hh + headerH + 12);
  } else {
    const excerpt = (_b = preview == null ? void 0 : preview.excerpt) != null ? _b : "\u6B63\u5728\u8F7D\u5165\u7B14\u8BB0\u9884\u89C8\u2026";
    ctx.fillStyle = darkCanvas ? "#c7c7cc" : "#3c3c43";
    const footerH2 = 26;
    const bodyMaxH = Math.max(18, item.height - headerH - footerH2 - 16);
    const bodyLines = wrapCanvasText(ctx, excerpt || "\uFF08\u7A7A\u767D\u7B14\u8BB0\uFF09", Math.max(20, item.width - pad * 2), Math.max(1, Math.floor(bodyMaxH / 18.5)));
    let by = -hh + headerH + 11;
    for (const line of bodyLines) {
      if (by > hh - footerH2 - 6) break;
      ctx.fillText(line, -hw + pad, by);
      by += 18.5;
    }
  }
  const footerH = 26;
  ctx.fillStyle = darkCanvas ? "rgba(255, 255, 255, 0.05)" : "rgba(60, 60, 67, 0.045)";
  ctx.fillRect(-hw, hh - footerH, item.width, footerH);
  ctx.font = `400 11px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = darkCanvas ? "rgba(235, 235, 245, 0.56)" : "rgba(60, 60, 67, 0.58)";
  ctx.textBaseline = "middle";
  const footerLines = wrapCanvasText(ctx, item.path, Math.max(20, item.width - pad * 2), 1);
  ctx.fillText((_c = footerLines[0]) != null ? _c : item.path, -hw + pad, hh - footerH / 2 + 0.5);
  ctx.restore();
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.strokeStyle = isMissing ? darkCanvas ? "rgba(255, 159, 10, 0.55)" : "rgba(255, 149, 0, 0.50)" : darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.13)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}
function drawOrthogonalConnector(ctx, item, points, hideLabelForEditor, darkCanvas = false) {
  var _a, _b;
  const strokeColor = adaptInkColorForCanvas(item.strokeColor, darkCanvas);
  ctx.save();
  ctx.globalAlpha = (_a = item.opacity) != null ? _a : 1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = item.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (item.lineStyle === "dashed") ctx.setLineDash([7, 5]);
  const last = points[points.length - 1];
  let previous = points[points.length - 2];
  let dirX = last.x - previous.x;
  let dirY = last.y - previous.y;
  let length = Math.hypot(dirX, dirY);
  for (let index = points.length - 2; index >= 0 && length <= 1e-3; index -= 1) {
    previous = points[index];
    dirX = last.x - previous.x;
    dirY = last.y - previous.y;
    length = Math.hypot(dirX, dirY);
  }
  if (length <= 1e-3) {
    ctx.restore();
    return;
  }
  const ux = dirX / length;
  const uy = dirY / length;
  const headLen = Math.min(18, Math.max(13, item.strokeWidth * 4.4));
  const headHalfW = Math.max(6.5, item.strokeWidth * 2.5);
  const notch = { x: last.x - ux * headLen * 0.72, y: last.y - uy * headLen * 0.72 };
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length - 1; index += 1) ctx.lineTo(points[index].x, points[index].y);
  if (item.kind === "arrow") ctx.lineTo(notch.x, notch.y);
  else ctx.lineTo(last.x, last.y);
  ctx.stroke();
  if (item.kind === "arrow") {
    ctx.setLineDash([]);
    const perpX = -uy;
    const perpY = ux;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(last.x - ux * headLen + perpX * headHalfW, last.y - uy * headLen + perpY * headHalfW);
    ctx.lineTo(notch.x, notch.y);
    ctx.lineTo(last.x - ux * headLen - perpX * headHalfW, last.y - uy * headLen - perpY * headHalfW);
    ctx.closePath();
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }
  ctx.setLineDash([]);
  if (item.label && !hideLabelForEditor) {
    const mid = polylineMidpoint(points);
    const fontSize = (_b = item.labelFontSize) != null ? _b : 14;
    ctx.font = `500 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const measured = ctx.measureText(item.label).width;
    const padX = Math.max(9, Math.round(fontSize * 0.65));
    const pw = Math.min(Math.max(38, measured + padX * 2), 420);
    const ph = Math.max(24, Math.round(fontSize * 1.65));
    ctx.save();
    ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    roundedRectPath(ctx, mid.x - pw / 2, mid.y - ph / 2, pw, ph, ph / 2);
    ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
    ctx.fill();
    ctx.restore();
    roundedRectPath(ctx, mid.x - pw / 2, mid.y - ph / 2, pw, ph, ph / 2);
    ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
    ctx.fillText(item.label, mid.x, mid.y + 0.5, pw - padX);
  }
  ctx.restore();
}
function drawContainerTitle(ctx, item, darkCanvas = false) {
  var _a;
  const title = item.label || "\u5206\u7EC4\u57DF";
  const fontSize = (_a = item.labelFontSize) != null ? _a : 13;
  ctx.font = `600 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
  const measured = ctx.measureText(title).width;
  const padX = Math.max(10, Math.round(fontSize * 0.72));
  const pw = Math.min(Math.max(44, measured + padX * 2), Math.max(44, item.width - 24));
  const ph = Math.max(24, Math.round(fontSize * 1.75));
  const x = -item.width / 2 + 12;
  const y = -item.height / 2 + 12;
  ctx.save();
  ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  roundedRectPath(ctx, x, y, pw, ph, ph / 2);
  ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
  ctx.fill();
  ctx.restore();
  roundedRectPath(ctx, x, y, pw, ph, ph / 2);
  ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, x + padX, y + ph / 2 + 0.5, Math.max(12, pw - padX * 2));
}
function drawShapeElement(ctx, item, hideLabelForEditor = false, orthoWorldPoints = null, darkCanvas = false) {
  var _a, _b, _c;
  if (orthoWorldPoints && orthoWorldPoints.length >= 2 && (item.kind === "line" || item.kind === "arrow")) {
    drawOrthogonalConnector(ctx, item, orthoWorldPoints, hideLabelForEditor, darkCanvas);
    return;
  }
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const dashed = item.lineStyle === "dashed" || item.kind === "container" && item.lineStyle !== "solid";
  const capRy = Math.max(6, Math.min(hh * 0.3, item.width * 0.16));
  const strokeColor = adaptInkColorForCanvas(item.strokeColor, darkCanvas);
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  ctx.globalAlpha = (_a = item.opacity) != null ? _a : 1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = item.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dashed) ctx.setLineDash([7, 5]);
  const drawClosedFill = () => {
    if (!item.fillColor) return;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.075)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = item.fillColor;
    ctx.fill();
    ctx.restore();
  };
  if (item.kind === "rectangle") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, Math.min(14, item.width / 6, item.height / 6));
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "pill") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, Math.min(item.width, item.height) / 2);
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, Math.PI * 2);
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "diamond") {
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "cylinder") {
    const topY = -hh + capRy;
    const bottomY = hh - capRy;
    ctx.beginPath();
    ctx.moveTo(-hw, topY);
    ctx.lineTo(-hw, bottomY);
    ctx.ellipse(0, bottomY, Math.max(1, hw), capRy, 0, Math.PI, 0, true);
    ctx.lineTo(hw, topY);
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI, false);
    ctx.closePath();
    drawClosedFill();
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = (_b = item.fillColor) != null ? _b : darkCanvas ? "rgba(44, 44, 48, 0.72)" : "rgba(255, 255, 255, 0.9)";
    ctx.fill();
    ctx.fillStyle = darkCanvas ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.32)";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (item.kind === "container") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 16);
    ctx.save();
    ctx.fillStyle = darkCanvas ? "rgba(10, 132, 255, 0.10)" : "rgba(0, 122, 255, 0.04)";
    ctx.fill();
    if (item.fillColor) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.restore();
    ctx.stroke();
  } else if (item.kind === "line") {
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.stroke();
  } else if (item.kind === "arrow") {
    const headLen = Math.min(item.width * 0.42, Math.max(13, item.strokeWidth * 4.4));
    const headHalfW = Math.min(Math.max(6.5, item.strokeWidth * 2.5), Math.max(9, hh));
    const notchX = hw - headLen * 0.72;
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(notchX, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(hw - headLen, -headHalfW);
    ctx.lineTo(notchX, 0);
    ctx.lineTo(hw - headLen, headHalfW);
    ctx.closePath();
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }
  ctx.setLineDash([]);
  if (item.kind === "container") {
    if (!hideLabelForEditor) drawContainerTitle(ctx, item, darkCanvas);
  } else if (item.label && !hideLabelForEditor) {
    const fontSize = (_c = item.labelFontSize) != null ? _c : 14;
    ctx.font = `500 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (item.kind === "line" || item.kind === "arrow") {
      const measured = ctx.measureText(item.label).width;
      const padX = Math.max(9, Math.round(fontSize * 0.65));
      const pw = Math.min(Math.max(38, item.width), measured + padX * 2);
      const ph = Math.max(24, Math.round(fontSize * 1.65));
      ctx.save();
      ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      roundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
      ctx.fill();
      ctx.restore();
      roundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
      ctx.fillText(item.label, 0, 0.5, Math.max(12, pw - padX));
    } else {
      const labelCenterY = item.kind === "cylinder" ? capRy : 0;
      const lineH = Math.max(16, Math.round(fontSize * 1.38));
      const lines = wrapCanvasText(ctx, item.label, Math.max(20, item.width - 20), Math.max(1, Math.floor((item.height - 16) / lineH)));
      const totalH = lines.length * lineH;
      let ly = labelCenterY - totalH / 2 + lineH / 2;
      const hasLightFill = Boolean(item.fillColor && isLightColor(item.fillColor));
      ctx.fillStyle = hasLightFill ? "#1c1c1e" : darkCanvas ? "#f2f2f7" : "#1c1c1e";
      for (const line of lines) {
        ctx.fillText(line, 0, ly);
        ly += lineH;
      }
    }
  }
  ctx.restore();
}

// src/rendering/paper-background.ts
var PAPER_TONES = {
  classic: { label: "\u7ECF\u5178\u7C73\u7070", bg: "#f7f7f5", line: "#d8d8d4", alpha: 0.36, isDark: false },
  warm: { label: "\u62A4\u773C\u6696\u9EC4", bg: "#fbf7e9", line: "#d7ccb0", alpha: 0.42, isDark: false },
  pure: { label: "\u7EAF\u767D", bg: "#ffffff", line: "#dcdce0", alpha: 0.36, isDark: false },
  dark: { label: "\u6DF1\u9083\u70AD\u9ED1", bg: "#1e1e20", line: "#3c3c44", alpha: 0.5, isDark: true },
  midnight: { label: "\u5348\u591C\u58A8\u84DD", bg: "#161c26", line: "#2d3b52", alpha: 0.54, isDark: true }
};
var LIGHT_PAPER_TONES = ["classic", "warm", "pure"];
var DARK_PAPER_TONES = ["dark", "midnight"];
var PAPER_PATTERNS = {
  grid: "\u65B9\u683C",
  dots: "\u70B9\u9635",
  ruled: "\u6A2A\u7EBF",
  plain: "\u7A7A\u767D"
};
var PAPER_PATTERN_ORDER = ["grid", "dots", "ruled", "plain"];
var PAPER_DENSITIES = {
  compact: { label: "\u7D27\u51D1", spacing: 24, thumbSize: 7 },
  standard: { label: "\u6807\u51C6", spacing: 32, thumbSize: 9 },
  wide: { label: "\u5BBD\u677E", spacing: 44, thumbSize: 12 }
};
var PAPER_DENSITY_ORDER = ["compact", "standard", "wide"];
function paperSpacing(paper) {
  var _a, _b;
  return ((_b = PAPER_DENSITIES[(_a = paper.density) != null ? _a : "standard"]) != null ? _b : PAPER_DENSITIES.standard).spacing;
}
function nextPaperPattern(current) {
  const index = PAPER_PATTERN_ORDER.indexOf(current);
  return PAPER_PATTERN_ORDER[(index + 1) % PAPER_PATTERN_ORDER.length];
}
function isObsidianDarkTheme(doc) {
  var _a, _b, _c;
  const target = doc != null ? doc : typeof document !== "undefined" ? document : null;
  return (_c = (_b = (_a = target == null ? void 0 : target.body) == null ? void 0 : _a.classList) == null ? void 0 : _b.contains("theme-dark")) != null ? _c : false;
}
function resolvePaperTone(paper, obsidianDark = isObsidianDarkTheme()) {
  const rawTone = paper.tone in PAPER_TONES ? paper.tone : "classic";
  const follow = paper.followObsidianTheme !== false;
  if (!follow) return rawTone;
  if (obsidianDark) {
    return PAPER_TONES[rawTone].isDark ? rawTone : paper.darkTone === "midnight" ? "midnight" : "dark";
  }
  return rawTone;
}
function isDarkPaper(paper, obsidianDark = isObsidianDarkTheme()) {
  return PAPER_TONES[resolvePaperTone(paper, obsidianDark)].isDark;
}
function paperBackgroundColor(paper, obsidianDark = isObsidianDarkTheme()) {
  return PAPER_TONES[resolvePaperTone(paper, obsidianDark)].bg;
}
function applyPaperToneSelection(paper, selectedTone, obsidianDark = isObsidianDarkTheme()) {
  var _a, _b;
  const isDark = (_b = (_a = PAPER_TONES[selectedTone]) == null ? void 0 : _a.isDark) != null ? _b : false;
  if (paper.followObsidianTheme !== false) {
    if (obsidianDark && isDark) {
      paper.darkTone = selectedTone;
    } else if (!obsidianDark && !isDark) {
      paper.tone = selectedTone;
    } else {
      paper.tone = selectedTone;
      if (isDark) paper.darkTone = selectedTone;
      paper.followObsidianTheme = false;
    }
  } else {
    paper.tone = selectedTone;
    if (isDark) paper.darkTone = selectedTone;
  }
}
function toggleFollowObsidianTheme(paper) {
  var _a;
  const next = paper.followObsidianTheme === false;
  paper.followObsidianTheme = next;
  if (next && ((_a = PAPER_TONES[paper.tone]) == null ? void 0 : _a.isDark)) {
    paper.darkTone = paper.tone;
    paper.tone = "classic";
  }
}
function drawPaperBackground(ctx, width, height, camera, paper, obsidianDark = isObsidianDarkTheme()) {
  const tone = PAPER_TONES[resolvePaperTone(paper, obsidianDark)];
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, width, height);
  if (paper.pattern === "plain") return;
  const base = paperSpacing(paper) * camera.zoom;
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
function renderBoardPreviewToCanvas(canvas, board, settings, images = /* @__PURE__ */ new Map(), notePreviews = /* @__PURE__ */ new Map()) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = PREVIEW_WIDTH;
  const cssH = PREVIEW_HEIGHT;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const obsidianDark = isObsidianDarkTheme();
  const darkCanvas = isDarkPaper(settings.paper, obsidianDark);
  const bounds = unionBounds(board.elements);
  if (!bounds) {
    drawPaperBackground(ctx, cssW, cssH, { x: 0, y: 0, zoom: 1 }, settings.paper, obsidianDark);
    return true;
  }
  const padding = 28;
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min(1.5, Math.min((cssW - padding * 2) / worldW, (cssH - padding * 2) / worldH));
  const offsetX = (cssW - worldW * scale) / 2 - bounds.minX * scale;
  const offsetY = (cssH - worldH * scale) / 2 - bounds.minY * scale;
  drawPaperBackground(ctx, cssW, cssH, { x: offsetX, y: offsetY, zoom: scale }, settings.paper, obsidianDark);
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const cache = /* @__PURE__ */ new Map();
  const orthoPolylines = orthogonalConnectorPolylines(board.elements);
  for (const element of board.elements) {
    visitElement(element, {
      image: (image) => {
        const img = images.get(image.path);
        drawImageElement(ctx, image, img, img);
      },
      stroke: (stroke) => {
        const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
        const brush2 = resolveBrushForStroke(adapted, settings);
        if (isCalligraphyBrush(brush2)) {
          drawCalligraphyStroke(ctx, adapted, brush2, true, cache, null);
        } else {
          drawStrokeElement(ctx, adapted, settings, true, cache, null);
        }
      },
      text: (text) => drawTextElement(ctx, text, false, darkCanvas),
      note: (note) => drawNoteCardElement(ctx, note, notePreviews.get(note.path), darkCanvas),
      shape: (shape) => {
        var _a;
        return drawShapeElement(ctx, shape, false, (_a = orthoPolylines.get(shape.id)) != null ? _a : null, darkCanvas);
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
      let loadedBoard = null;
      let disposed = false;
      child.registerEvent(plugin.app.workspace.on("css-change", () => {
        if (!disposed && loadedBoard) {
          renderBoardPreviewToCanvas(canvas, loadedBoard, getSettings(), decodedImages);
        }
      }));
      child.register(() => {
        disposed = true;
        loadedBoard = null;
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
          loadedBoard = board;
          const strokeCount = board.elements.filter((e) => e.type === "stroke").length;
          const imageElements = board.elements.filter((e) => e.type === "image");
          const cardCount = board.elements.filter((e) => e.type === "text" || e.type === "note" || e.type === "shape").length;
          metaEl.setText(cardCount > 0 ? `${strokeCount} \u7B14\u8FF9 \xB7 ${imageElements.length} \u56FE\u7247 \xB7 ${cardCount} \u5361\u7247/\u56FE\u5F62` : `${strokeCount} \u7B14\u8FF9 \xB7 ${imageElements.length} \u56FE\u7247`);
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
var GUIDE_META = { "width": 620, "height": 2804, "practice": { "x": 30, "y": 2225.2, "width": 560, "height": 210 }, "ids": { "0": "guide-cover", "4520": "guide-practice-box" } };
var GUIDE_STROKES = [[0, "220 791 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 0 50 -1 50 0 50 -2 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 49 -3 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -2 50 -1 50 -2 50 0 50 -1 50 0 50 0 50 1 50 1 50 2 50 2 50 2 50 3 50 2 50 1 50 2 50 1 49 2 50 2 50 1 50 0 50 1 50 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 50 -2 50 -3 50 -3 50 -3 50 -3 50 -3 51 -3"], [1, "431 279 79 1 79 -13 80 -13 61 -3"], [1, "333 470 79 -4 79 -13 81 -10 81 -10 81 -9 75 14"], [1, "537 297 19 67 -20 79 -23 77 -35 75 -46 68 -61 55 -68 33"], [1, "580 491 22 68 -11 79 10 78 73 27 80 0 79 -17 16 -75 2 -38"], [1, "1120 292 72 -9 14 46 -23 72 41 69 -39 34 -36 -12"], [1, "1076 263 31 69 2 81 0 82 -1 84 -6 82 -11 81 2 32"], [1, "1344 289 73 -25 80 0 -1 77 -18 80 -11 57"], [1, "1344 385 96 -22"], [1, "1337 483 96 -10"], [1, "1297 258 31 71 4 81 1 81 -2 80 -4 80 -6 80 59 -15 50 -38"], [1, "1537 501 -21 59 -51 38"], [1, "1337 498 51 65 55 61 59 57 67 43 99 13"], [1, "2068 218 8 63 -51 62 -63 64"], [1, "1875 405 36 65 4 83 4 82 15 95"], [1, "1905 419 78 11 82 -6 82 -7 81 -12 72 15 -11 80 -16 79 -16 80 -31 72 -4 46"], [1, "1934 557 65 1 79 -9 90 5"], [1, "1934 688 64 6 82 -6 102 -2"], [1, "2546 452 81 -3 79 -21 79 -10"], [1, "2642 214 38 48 1 81 1 82 -1 81 -2 83 -2 83 -9 82 2 61"], [1, "2657 472 -21 73 -37 72 -46 67 -38 46"], [1, "2702 513 57 48"], [1, "3033 281 -73 17 -91 60"], [1, "2803 333 29 68 -5 82 -11 82 -22 78 -36 72 -29 39"], [1, "2846 497 78 -21 77 -3 -16 80 -28 76 -47 64 -67 43 -43 11"], [1, "2844 546 56 60 50 66 59 58 73 32 56 10"], [2, "5608 648 -24 32 -25 32 -27 29 -32 23 -39 7 -40 -4 -39 -10 -37 -15 -33 -22 -27 -29 -17 -37 -11 -38 -6 -39 -1 -40 5 -40 13 -37 24 -32 29 -28 31 -25 34 -21 36 -18 38 -12 40 -2 39 6 38 13 36 16 35 20 33 23 30 26 25 31 17 36 6 39 0 40 -3 40 -6 40 -8 39 -8 39 -8 39 -7 38"], [3, "5199 891 18 -64 18 -63 19 -66 22 -67 22 -66 22 -66 45 -42 63 -26 63 -27 63 -30 61 16 55 42 52 47 -16 67 -18 67 -21 67 -26 62 -69 20 -67 22 -67 25 -65 27 -66 27 -68 27 -43 15"], [3, "5196 905 47 -50 47 -53 47 -55 47 -57 60 -69"], [3, "5464 591 4 2"], [3, "5588 361 46 -52 53 17 49 42 36 47 -57 55"], [4, "478 1096 -35 -2 -34 17 -35 12 -20 4"], [4, "357 1173 37 0 36 -8 36 -10 14 1"], [4, "291 1235 36 -1 36 -8 37 -5 38 -5 37 -5 37 -4 32 1 13 4"], [4, "403 1118 18 28 6 37 4 37 4 37 1 37 -9 36 -28 3 -22 -11"], [4, "699 1118 -5 34 -9 34"], [4, "715 1128 36 0 37 -5 37 -4 35 8 -27 31"], [4, "753 1200 36 -7 40 -5"], [4, "737 1154 7 29 -8 37 2 31 36 -9 37 -5 37 1 6 31 -8 37 -11 35 -29 1 -18 -14"], [4, "663 1299 36 0 37 -6 37 -6 35 6"], [4, "1018 1174 37 -3 36 -11 18 -1"], [4, "1058 1179 9 32 -10 43"], [4, "1006 1284 34 -1 34 -16 33 -16 12 -6"], [4, "1111 1202 35 0 37 -9 36 -8 10 20 -4 37 -6 37 -9 36 -25 19 -26 -16"], [4, "1158 1100 16 26 -4 37 -4 36 -10 36 -16 34 -21 31 -26 27 -39 26"], [4, "1399 1102 4 29 -23 30 -8 27 36 -11 31 -3"], [4, "1432 1152 23 37"], [4, "1374 1217 11 33 -2 38 -5 37 -4 21"], [4, "1389 1228 34 -6 19 16 1 37 1 37 -2 35 -31 -10"], [4, "1392 1263 32 -4"], [4, "1388 1295 36 -4"], [4, "1539 1120 -12 26 -34 21"], [4, "1482 1106 7 33 -1 38 16 31 37 5 31 -11 -1 -26"], [4, "1556 1243 -13 26 -37 18"], [4, "1484 1232 10 33 -2 37 6 37 35 12 38 0 26 -15 0 -39"], [4, "1789 1096 5 31 -17 33 -22 31 -24 28 -28 25 -23 15"], [4, "1813 1122 22 26 27 26 29 24 35 11 42 4"], [4, "1761 1225 14 30 -5 37 -17 33 -31 25"], [4, "1828 1197 14 28 4 37 2 37 1 37 3 34"], [4, "2104 1118 2 31 -18 33 -18 33 32 3 14 -5"], [4, "2135 1170 -5 32 -23 30 -22 30 29 1 21 -7"], [4, "2059 1331 34 -7 32 -18 26 -16"], [4, "2168 1157 37 -3 36 -9 26 6 -3 37 -11 36 -36 -1"], [4, "2205 1161 0 32 -19 32 -29 34"], [4, "2167 1273 16 30 8 44"], [4, "2187 1273 32 -5 36 -9 8 30 -13 21"], [4, "2200 1335 33 -11 42 -3"], [5, "302 1669 8 20 -2 24 -4 24 -6 23 -11 22 -10 14"], [5, "339 1645 7 20 -7 28"], [5, "313 1707 23 -8 12 -1"], [5, "311 1739 23 -7 5 18 -3 24 -2 24 2 9"], [5, "435 1665 -22 4 -24 14"], [5, "368 1676 8 20 -2 24 -5 24 -8 23 -12 21 -6 8"], [5, "384 1720 22 -7 21 2 -5 23 -9 22 -16 18 -21 11 -15 3"], [5, "380 1729 14 19 13 20 16 18 21 10 14 4"], [5, "528 1693 22 1 24 -4 23 -3 24 -4 30 0"], [5, "580 1641 12 14 1 24 -1 24 0 25 -1 24 0 24 -2 24 -1 28"], [5, "584 1698 -10 22 -14 19 -16 19 -17 16 -19 15 -8 4"], [5, "598 1699 13 19 16 19 17 17 20 12 24 4 10 2"], [5, "551 1776 23 1 24 -4 26 0"], [5, "843 1642 -21 6 -16 16 -9 20 -6 21 -4 22 0 22 2 21 8 21 18 12 22 3 21 -4 17 -14 11 -19 6 -21 5 -21 1 -22 -2 -22 -6 -21 -15 -15 -22 -4 -10 0"], [5, "934 1767 -2 16 2 -16"], [5, "1074 1646 -16 16 -15 15 -16 16 -15 16 -14 16 -13 18 3 17 22 3 22 -1 22 -2 22 -3 22 -2"], [5, "1075 1645 -3 22 -3 22 -4 22 -3 22 -3 22 -3 22 -4 21 -1 11"], [5, "1138 1769 -4 15 4 -15"], [5, "1233 1642 -21 7 -13 17 -1 22 15 15 21 6 21 6 19 9 13 18 2 22 -8 20 -15 15 -21 7 -22 1 -22 -4 -17 -12 -7 -21 4 -21 14 -18 17 -12 22 -6 21 -5 21 -7 13 -17 2 -22 -14 -15 -21 -4 -23 1"], [5, "1418 1646 -15 15 -15 16 -16 15 -15 16 -15 17 -13 17 4 17 22 3 22 -1 22 -3 22 -2 21 -2"], [5, "1418 1646 -3 22 -3 22 -4 22 -3 22 -3 21 -3 22 -3 22 -1 11"], [6, "2786 1563 26 -1 25 -1 25 -2 25 0 25 -1 25 -1 25 2 24 7 20 14 16 19 10 23 4 24 0 26 -1 25 0 25 0 24 0 25 -3 24 -8 23 -14 19 -19 15 -22 9 -23 4 -24 0 -24 0 -24 1 -24 1 -24 1 -25 1 -24 -1 -23 -7 -20 -14 -15 -18 -10 -22 -4 -24 0 -25 -1 -25 0 -25 -1 -26 0 -25 3 -26 10 -23 15 -20 20 -14 23 -9 25 -3 26 -1 25 -1 25 -1 18 -1"], [7, "2807 1599 24 18"], [7, "2781 1641 26 -1 25 -6 24 -3"], [7, "2785 1656 12 16"], [7, "2838 1644 -3 23 -9 11"], [7, "2752 1693 25 0 25 -6 26 -6 27 -2"], [7, "2767 1725 25 -2 26 -7 25 -5 11 1"], [7, "2810 1691 8 20 0 26 -1 26 -17 3 -8 -5"], [7, "2782 1735 -10 33"], [7, "2824 1732 20 13"], [7, "2915 1614 -7 18 -25 14"], [7, "2868 1644 9 22 -1 27 -4 26 -8 25 -12 24 -8 9"], [7, "2882 1689 22 -6 26 -6 26 1"], [7, "2909 1691 11 12 0 27 -1 26 -1 26 -1 32"], [8, "3070 1550 21 -21 21 -21 8 -8"], [8, "3090 1620 28 -9 32 -11"], [5, "3290 1661 23 0 24 -5 26 -4"], [5, "3294 1687 24 -1 24 -6 19 0"], [5, "3316 1633 10 18 0 24 -6 30"], [5, "3266 1716 24 -1 23 -5 24 -3 25 -3 21 2"], [5, "3318 1719 -17 15 -17 17 -18 16 -26 15"], [5, "3300 1740 2 24 -2 24 16 0 24 -15"], [5, "3362 1714 -6 18 -14 8"], [5, "3313 1727 17 11 17 17 17 16 20 14 24 4 14 0"], [5, "3521 1675 23 -1 24 -6 25 -3"], [5, "3480 1730 23 -1 24 -5 23 -5 24 -4 24 -4 24 -3 17 5"], [5, "3556 1720 9 16 2 24 1 24 -12 15 -18 -9"], [5, "3515 1754 -10 22 -9 13"], [5, "3597 1747 20 14 16 19"], [5, "3723 1682 22 1 24 -4 24 -4 23 -5 28 0"], [5, "3767 1632 12 14 1 24 1 24 0 25 0 24 -1 24 -1 24 0 24"], [5, "3776 1684 -10 21 -13 20 -16 19 -17 17 -25 18"], [5, "3786 1688 14 19 16 18 17 17 21 11 32 5"], [5, "3741 1765 24 0 24 -4 24 0"], [5, "3933 1667 9 19 -1 25 -2 24 -6 23 -9 23 -11 17"], [5, "3972 1640 8 20 -7 30"], [5, "3948 1703 22 -8 14 -1"], [5, "3947 1737 23 -7 7 16 -2 24 -1 24 2 13"], [5, "4072 1658 -22 4 -24 15"], [5, "4007 1671 9 20 -1 24 -3 24 -7 24 -11 21 -8 11"], [5, "4022 1714 21 -7 22 1 -3 24 -9 23 -14 19 -21 11 -18 4"], [5, "4017 1729 15 19 14 20 16 18 21 11 19 5"], [5, "4194 1642 21 16"], [5, "4173 1673 24 -1 24 -5 16 -2"], [5, "4178 1684 10 14"], [5, "4221 1680 -5 21 -7 8"], [5, "4145 1718 23 0 23 -5 24 -5 18 -1"], [5, "4161 1745 23 -2 24 -6 27 -3"], [5, "4197 1719 7 19 -2 24 -2 22 -20 -6"], [5, "4171 1757 -10 28"], [5, "4207 1754 17 11"], [5, "4290 1655 -8 17 -20 11"], [5, "4245 1680 7 21 -2 24 -5 23 -9 23 -15 21"], [5, "4261 1716 20 -5 24 -5 18 1"], [5, "4282 1718 8 12 -1 24 -2 25 -1 24 -2 19"], [5, "4365 1699 23 -3 29 -6"], [5, "4392 1648 10 15 0 24 -1 24 -1 24 -4 10"], [5, "4356 1758 21 -1 21 -12 23 -13"], [5, "4441 1644 18 18"], [5, "4495 1630 -2 18 -20 17"], [5, "4423 1680 11 21 5 23 3 9"], [5, "4432 1678 23 0 24 -5 24 -3 21 8 -8 22 -8 23"], [5, "4465 1679 6 20 -4 18"], [5, "4448 1695 11 12"], [5, "4495 1686 -12 22"], [5, "4445 1731 23 -4 32 0"], [5, "4442 1740 7 23 -2 24 -1 16"], [5, "4451 1745 22 -1 23 -1 2 24 0 24 -13 3"], [5, "4455 1774 30 -4"], [5, "4450 1800 23 -5 9 -1"], [9, "470 2495 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "279 2591 12 -28 12 -28 12 -29 12 -28 11 -29 12 -28 21 -18 28 -9 29 -9 28 -9 25 11 20 24 18 24 -11 29 -12 29 -11 29 -13 26 -30 7 -29 7 -29 7 -29 7 -29 7 -29 7 -19 4"], [10, "276 2592 22 -20 22 -20 22 -20 23 -20 28 -25"], [10, "413 2473 3 2"], [10, "470 2376 23 -21 23 10 22 22 15 24 -26 23"], [11, "720 2611 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "873 2406 39 0 40 -6 38 -5 7 31 -18 28"], [3, "820 2468 38 1 39 -6 40 -2 39 -1 40 -2 24 21 -14 37 -17 36 -37 -16"], [3, "932 2322 16 4 -3 39 -3 40 -3 39 -3 40 -3 40 -3 40 -3 36"], [3, "1008 2353 30 32"], [3, "1224 2332 -1 37 -8 39"], [3, "1238 2348 38 -2 39 -8 39 -6 38 3 -12 29 -10 10"], [3, "1283 2420 37 -11 44 -8"], [3, "1261 2376 10 30 -6 40 2 38 37 -13 39 -8 39 -5 18 26 -4 39 -6 39 -24 21 -32 -21"], [3, "1204 2537 38 -2 39 -10 39 -8 42 2"], [3, "1648 2401 38 -3 38 -11 28 -3"], [3, "1629 2328 11 28 -4 40 -5 39 -1 39 34 -12 38 -10 39 -6 33 9 -4 40 -5 39 -11 38 -31 0 -18 -12"], [3, "1574 2520 39 -1 38 -8 39 -8 39 -4 16 6"], [3, "1967 2352 38 3 40 -5 39 -6 33 -1"], [3, "1964 2405 19 31 5 39 9 35"], [3, "1982 2409 30 2 39 -7 39 -4 19 26 -9 39 -9 38"], [3, "2002 2453 39 -5 34 0"], [3, "2029 2416 11 31 -6 42"], [3, "2003 2503 38 -9 45 -8"], [3, "1920 2467 17 34 -2 39 13 27 39 -9 38 -6 39 -6 40 -3 27 -6"], [3, "2141 2462 15 29 -4 40 -4 39 -3 24"], [3, "2315 2343 2 35 -20 34 -19 19"], [3, "2324 2375 38 -9 24 -3"], [3, "2338 2390 24 21"], [3, "2418 2318 3 34 -21 33 -10 11"], [3, "2429 2354 39 -7 36 -9"], [3, "2431 2377 33 25"], [3, "2436 2424 -37 2 -35 18 -42 14"], [3, "2315 2488 39 -2 39 -9 38 -11 20 -2"], [3, "2281 2548 39 -4 39 -10 38 -9 39 -8 39 -6 29 4"], [3, "2363 2452 15 31 -1 40 3 40 23 30 39 6 39 -2 39 -8 15 -29 -1 -33"], [12, "318 3121 9 -25 10 -25 10 -26 10 -25 10 -26 10 -25 18 -17 26 -10 25 -9 25 -10 22 9 19 19 16 21 -9 26 -10 26 -10 26 -12 24 -27 8 -26 7 -26 8 -26 8 -26 7 -26 7 -16 5"], [12, "316 3122 19 -18 19 -19 19 -18 19 -19 24 -23"], [12, "428 3015 3 2"], [12, "483 2926 19 -19 20 9 18 19 14 20 -23 21"], [13, "844 2928 30 -3 29 -7 28 -6 10 22 -12 24"], [13, "810 2981 29 -2 29 -7 29 -5 30 -4 29 -4 23 11 -7 29 -10 28 -32 -5"], [13, "880 2865 12 1 1 30 1 29 0 30 1 29 1 30 0 30 1 31"], [13, "946 2877 25 22"], [13, "1104 2883 30 24"], [13, "1085 2931 23 20"], [13, "1096 3051 0 -28 14 -26 17 -35"], [13, "1151 2926 29 -3 29 -8 29 -6"], [13, "1185 2866 13 19 0 29 -1 30 -5 22"], [13, "1133 2980 29 -4 29 -7 30 -6 29 -6 24 2"], [13, "1199 2979 -19 20 -16 24 5 14 28 -8 33 -7"], [13, "1221 3001 19 23 16 30"], [13, "1392 2861 1 26 -16 25 -16 14"], [13, "1404 2884 29 -5 18 -2"], [13, "1404 2900 17 17"], [13, "1466 2849 2 26 -17 24 -9 8"], [13, "1477 2876 29 -4 28 -5"], [13, "1482 2895 24 20"], [13, "1483 2928 -28 0 -27 13 -33 9"], [13, "1388 2976 30 1 29 -6 29 -7 17 0"], [13, "1361 3017 30 -1 29 -5 29 -6 30 -4 29 -4 24 5"], [13, "1420 2946 11 24 -3 29 1 30 15 24 29 7 29 0 30 -3 16 -18 0 -30"], [13, "1672 2865 1 26 -14 26 -17 24 -21 20 -13 11"], [13, "1669 2908 27 -11 13 -1"], [13, "1647 2947 29 -9 26 -7"], [13, "1625 2992 29 -6 28 -10 11 -2"], [13, "1652 2948 12 24 -1 30 3 23 -10 18 -2 15"], [13, "1742 2856 0 25 -16 25 -17 20"], [13, "1740 2892 29 -7 2 19 -18 23 -20 22 -32 23"], [13, "1731 2906 20 17 24 17 26 13 30 2 11 -1"], [13, "1720 2980 30 -2 29 -8 10 -1"], [13, "1717 3006 29 -5 29 -7 10 2"], [13, "1699 3031 29 -2 29 -5 30 -5 29 -4 14 4"], [13, "1745 2949 12 13 0 29 -1 30 -1 30 -1 38"], [13, "1976 2935 28 -2 29 -7 20 -2"], [13, "1967 2878 7 21 -4 29 -5 30 -1 29 27 -11 29 -6 29 -5 22 10 -4 30 -6 29 -11 27 -24 -5 -9 -7"], [13, "1914 3024 29 0 29 -6 29 -5 30 -3 10 5"], [13, "2192 2909 25 -8 8 15 -12 26 19 23 -14 15 -15 -2"], [13, "2175 2910 13 25 2 30 2 29 1 30 -3 29 1 23"], [13, "2278 2884 25 17 6 10"], [13, "2236 2956 29 -4 28 -8 30 -6 29 -5 20 3"], [13, "2297 2978 28 1 12 20 -7 29 -10 28 -21 9 -17 -13"], [13, "2281 2957 4 24 -12 27 -17 24 -21 20 -20 13"], [13, "2458 2942 29 -2 28 -8 14 0"], [13, "2492 2869 12 18 -1 30 -2 29 -1 30 -1 30 1 29 -11 21 -24 -11"], [13, "2436 3011 26 -7 25 -16 26 -14 12 -7"], [13, "2548 2911 28 15"], [13, "2544 2952 28 17"], [13, "2523 2995 29 0 29 -6 30 -4 29 -3 34 4"], [13, "2589 2869 17 19 -2 30 -1 29 0 30 -1 29 0 30 0 29 -1 36"], [6, "2895 2836 25 0 25 1 25 0 24 -1 25 0 24 -1 25 2 23 6 20 13 17 18 11 22 4 24 0 25 1 25 1 25 1 25 1 25 -2 25 -7 23 -14 20 -19 14 -22 9 -24 2 -24 -1 -25 -1 -25 -1 -25 -1 -26 0 -25 -1 -25 -3 -24 -8 -20 -14 -16 -19 -10 -22 -4 -24 0 -24 0 -24 0 -23 1 -25 0 -24 4 -24 9 -23 16 -19 20 -14 23 -8 24 -4 25 -1 24 -1 24 -1 18 -1"], [7, "2909 2865 24 18"], [7, "2886 2905 25 -1 26 -6 21 -3"], [7, "2896 2923 12 16"], [7, "2939 2910 -3 23 -8 11"], [7, "2858 2959 25 -1 26 -6 25 -6 24 -2"], [7, "2875 2988 25 -2 26 -7 33 -4"], [7, "2920 2954 8 19 0 27 0 26 -25 -4"], [7, "2891 3000 -9 33"], [7, "2929 2996 19 13"], [7, "3016 2880 -7 19 -24 13"], [7, "2972 2915 10 22 -1 26 -3 26 -8 25 -17 30"], [7, "2988 2954 22 -7 26 -6 23 0"], [7, "3011 2951 10 12 1 27 0 26 -1 26 0 28"], [8, "3178 2820 21 -21 21 -21 8 -8"], [8, "3198 2890 28 -9 32 -11"], [5, "828 3221 2 20 -13 20 -15 19 -15 19 -12 9"], [5, "823 3268 24 -4 9 0"], [5, "808 3292 24 -2 19 -4"], [5, "796 3322 24 -3 29 -5"], [5, "816 3297 7 20 -3 24 2 20 26 -18"], [5, "863 3253 7 21 -1 24 -2 25 -4 23 -4 24"], [5, "877 3258 22 -1 24 -3 18 2 0 24 -1 24 -1 25 -1 24 -4 22 -25 -8"], [5, "911 3277 1 22 -11 21 -17 18 -8 6"], [5, "884 3292 15 19 15 19 5 15"], [5, "1043 3232 0 21 -13 19 -14 12"], [5, "1050 3254 24 -3 15 -1"], [5, "1058 3266 14 14"], [5, "1109 3224 1 21 -15 19 -8 7"], [5, "1116 3247 24 -2 23 -4"], [5, "1115 3261 19 17"], [5, "1114 3290 -23 0 -22 9 -28 7"], [5, "1034 3322 24 2 24 -4 24 -5 13 0"], [5, "1012 3356 24 0 24 -4 23 -4 24 -3 24 -2 20 3"], [5, "1065 3305 8 20 -4 23 0 25 11 20 24 6 24 0 24 -2 13 -15 1 -23"], [5, "1254 3236 8 22 0 24 -1 24 -2 24 -2 24 -3 24 1 10"], [5, "1264 3243 20 2 24 -4 24 -2 24 -2 18 7 -1 24 -1 24 0 25 0 24 0 24 -3 24 1 10"], [5, "1284 3254 10 21 1 8"], [5, "1295 3256 21 -2 19 4 -7 10"], [5, "1304 3276 21 -1 17 0"], [5, "1288 3291 5 23 -3 27"], [5, "1295 3292 23 -2 20 6 0 24 -1 20"], [5, "1305 3305 7 19 -6 23 -16 17 -14 4"], [5, "1324 3346 20 20"], [5, "1262 3385 17 -4 24 -1 24 0 25 -1 13 0"], [5, "1462 3270 23 -3 25 -5"], [5, "1465 3312 23 -4 21 -5"], [5, "1480 3274 6 21 -1 25 -4 25"], [5, "1452 3358 21 -3 22 -11 18 -10"], [5, "1528 3254 1 19 -15 22"], [5, "1531 3279 24 -4 23 -7 10 0"], [5, "1512 3310 24 -3 23 -5 24 -4 30 0"], [5, "1552 3223 11 12 -1 24 -1 24 0 24 -2 25 -1 24 -3 24 0 24"], [5, "1563 3309 -16 17 -14 19 -17 18 -19 13"], [5, "1563 3309 12 20 16 19 20 12 19 4"], [5, "1719 3232 -1 21 -14 20 -12 10"], [5, "1727 3254 24 -4 14 -1"], [5, "1730 3267 13 13"], [5, "1783 3228 0 20 -15 19 -6 6"], [5, "1788 3248 24 -2 22 -4"], [5, "1794 3265 18 16"], [5, "1792 3294 -23 1 -22 9 -26 6"], [5, "1712 3324 24 1 24 -4 24 -5 11 0"], [5, "1691 3357 24 0 23 -4 24 -4 24 -3 25 -2 15 4"], [5, "1740 3303 8 20 -3 24 0 24 13 18 24 5 24 0 24 -4 8 -19 1 -17"], [5, "1957 3239 4 20 -14 20 -14 20 -17 18 -8 7"], [5, "1943 3292 3 24 -2 24 -2 24 -3 25 1 9"], [5, "1981 3254 10 20 4 25"], [5, "1992 3251 21 -1 24 -4 13 14 -13 18"], [5, "2003 3288 22 0 25 0"], [5, "1964 3325 24 -1 24 -3 24 -3 24 -3 21 3"], [5, "2012 3293 6 13 0 24 0 24 -1 25 0 24 -1 13"], [5, "2012 3328 -14 20 -17 17 -23 14"], [5, "2026 3324 14 20 16 19 21 11 20 4"], [5, "2206 3238 -4 21 -17 17 -25 14"], [5, "2203 3269 24 -3 18 5 -15 18 -12 12"], [5, "2164 3303 8 20 -2 24 -6 23 -11 22 -23 20"], [5, "2182 3306 22 1 21 -5 24 -4 19 7 -2 23 -1 25 -1 24 -1 24 -15 9 -16 -6"], [5, "2188 3336 24 1 30 -3"], [5, "2182 3367 24 1 24 -4 15 0"], [5, "2209 3310 8 15 -2 24 -2 24 -2 24 -1 10"], [5, "2380 3264 21 -6 10 11 -12 21 12 20 -1 18 -20 -4"], [5, "2362 3260 11 21 2 24 1 24 1 24 -2 25 -1 27"], [5, "2455 3238 20 14 7 11"], [5, "2419 3301 24 -1 23 -5 24 -5 24 -3 24 3"], [5, "2467 3321 23 1 12 16 -5 23 -8 23 -15 16 -20 -16"], [5, "2459 3301 3 20 -9 22 -13 20 -18 17 -20 14"], [5, "2594 3299 24 -3 23 -6 11 0"], [5, "2621 3240 9 15 -2 24 -2 24 -2 24 -1 25 -1 24 -10 13 -17 -8"], [5, "2575 3351 21 -6 21 -12 21 -12 10 -5"], [5, "2670 3273 22 11"], [5, "2663 3301 23 14"], [5, "2645 3341 24 -1 24 -5 24 -3 24 -3 26 3"], [5, "2701 3238 13 15 -2 25 -2 24 -1 24 -1 24 -1 25 -1 24 -1 26"], [5, "2837 3383 11 17 -8 18 -5 7"], [5, "3007 3263 24 -1 24 -5 14 -1"], [5, "2994 3292 11 20 3 14"], [5, "3007 3290 23 -1 24 -5 17 8 -10 16"], [5, "3011 3322 23 -6 24 -3 12 2"], [5, "3028 3230 10 17 0 24 0 24 0 24 -1 24 -2 24 0 11"], [5, "3029 3323 -12 20 -19 16 -9 5"], [5, "3048 3332 20 13 12 13"], [5, "2953 3244 23 19"], [5, "2929 3303 23 -4 15 8 -5 23 6 29"], [5, "2931 3368 23 -2 24 0 23 9 22 9 23 8 24 5 28 -6"], [5, "3217 3229 22 17"], [5, "3187 3266 23 2 24 -4 24 -5 24 -2"], [5, "3171 3265 8 20 -2 24 -4 24 -6 23 -9 22 -13 21 -10 11"], [5, "3188 3305 24 -2 24 -5 24 -3 24 -2 9 2"], [5, "3208 3281 9 21 3 31"], [5, "3247 3272 6 21 -7 23"], [5, "3225 3326 23 -6 11 2"], [5, "3208 3350 24 -2 23 -2 -4 21 -14 20 -19 13 -23 8 -16 2"], [5, "3204 3359 21 11 19 15 20 13 22 10 24 0 13 0"], [5, "3414 3286 6 21 -1 24 23 -5 23 -6 24 -4 27 -6"], [5, "3524 3276 6 21 -7 23 -2 11"], [5, "3461 3237 15 10 -1 24 -1 24 -1 24 -2 25 -1 24 -6 20"], [5, "3412 3354 10 20 -4 24 19 1 23 -6 24 -4 24 -3 14 1"], [5, "3521 3354 10 20 1 24 0 20"], [5, "3641 3237 0 21 -12 21 -15 19 -18 16 -8 6"], [5, "3642 3268 22 -7 9 -1"], [5, "3619 3301 24 -6 20 -4"], [5, "3602 3332 24 -3 31 -8"], [5, "3625 3300 9 20 -1 24 3 18 -10 16 -1 9"], [5, "3698 3227 0 20 -14 20 -14 14"], [5, "3699 3259 23 -4 -1 16 -15 19 -18 16 -23 15"], [5, "3688 3268 15 15 20 14 21 12 31 3"], [5, "3677 3329 24 0 31 -5"], [5, "3677 3346 23 -3 31 -2"], [5, "3659 3367 23 -1 24 -2 24 -2 24 0 9 3"], [5, "3699 3304 9 12 -1 24 -1 24 -1 24 -1 29"], [5, "3855 3379 11 16 -8 18 -5 7"], [5, "3976 3260 24 0 24 -4 23 -5 23 -3"], [5, "4010 3267 -1 19 -12 15"], [5, "3947 3309 14 19 4 23 3 24 5 22"], [5, "3959 3310 24 -2 23 -6 24 -5 24 -4 24 -3 15 14 -2 24 -2 24 -2 24 -3 18"], [5, "3995 3310 9 16 1 24 6 32"], [5, "4034 3304 8 20 1 24 -2 30"], [5, "4006 3333 19 -5"], [5, "4011 3357 20 -6"], [5, "3978 3393 20 -5 25 -3 24 -3 26 -2"], [5, "4175 3307 24 -2 23 -7 22 -3"], [5, "4210 3239 10 14 -1 25 0 24 -1 24 -1 24 -2 24 -2 24 0 13"], [5, "4213 3312 -7 22 -11 21 -14 20 -11 13"], [5, "4224 3324 16 13"], [5, "4321 3253 -22 6 -26 17"], [5, "4256 3272 7 20 -2 24 -5 24 -8 23 -11 21 -8 9"], [5, "4265 3319 23 -6 22 0 -6 24 -9 22 -15 19 -21 12 -11 3"], [5, "4266 3331 16 18 14 19 18 17 22 6 12 2"], [5, "4469 3227 23 18"], [5, "4427 3265 -5 22 -4 16"], [5, "4436 3270 21 0 24 -5 24 -4 24 -2 9 14 -12 14"], [5, "4446 3294 17 12"], [5, "4431 3321 24 17"], [5, "4411 3356 24 -1 23 -5 24 -3 24 -3 24 -3 29 3"], [5, "4481 3280 11 17 -4 24 -4 24 -9 22 -16 19 -21 12 -29 11"], [5, "4498 3376 20 14 16 19"], [5, "4617 3253 9 22 0 24 -1 24 -1 24 1 13"], [5, "4634 3257 23 -6 9 16 1 24 0 24 0 24 -1 21"], [5, "4634 3306 19 -5"], [5, "4633 3356 22 -7"], [5, "4680 3285 23 -1 23 -5 24 -4 30 -2"], [5, "4729 3225 10 18 -1 24 1 24 1 24 1 25 0 24 -4 15 -26 -10"], [5, "4687 3310 23 21"], [5, "4859 3249 23 -3 23 -4 -13 25"], [5, "4871 3265 19 15"], [5, "4841 3294 23 -3 24 -6 23 -4 -3 22"], [5, "4880 3295 7 17 0 24 0 24 -12 14 -16 -8"], [5, "4927 3240 24 -1 23 -5 31 0"], [5, "4953 3244 -8 25"], [5, "4929 3267 7 22 -1 24 -1 30"], [5, "4936 3273 24 -4 22 -1 2 24 1 24 -1 30"], [5, "4949 3288 11 17 -2 24 -4 24 -12 20 -20 13 -9 2"], [5, "4971 3357 18 15 9 16"], [5, "5087 3244 9 21 5 24"], [5, "5115 3234 10 17 1 24 2 19"], [5, "5160 3223 3 21 -10 22 -10 14"], [5, "5158 3256 24 -4 26 -4"], [5, "5171 3267 22 17"], [5, "5113 3300 8 21 -2 24 1 9"], [5, "5121 3304 22 -2 23 -5 8 19 0 25 -1 20"], [5, "5138 3318 8 19 -4 24 -11 21 -21 12 -15 2"], [5, "5149 3343 6 21 3 24 21 8 24 -1 17 -12 -2 -25"], [5, "5342 3389 -9 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "331 3946 6 -25 5 -26 14 -21 19 -19 20 -18 19 -18 19 -19 19 -19 20 -19 20 -17 26 2 12 20 -19 19 -18 20 -19 19 -19 19 -18 19 -19 20 -19 20 -22 16 -24 13 -26 15"], [12, "456 3775 19 19 19 19 11 12"], [12, "343 3960 27 0 27 -1 27 0 27 0 27 0 27 0"], [13, "806 3719 12 26 1 30 0 30 0 29 -1 30 -2 29 1 22"], [13, "828 3726 25 1 29 -5 30 -4 29 -4 26 7 3 22 0 30 1 29 1 30 2 29 1 30 -2 30"], [13, "852 3738 13 25 3 13"], [13, "864 3743 26 -2 26 1 -8 16"], [13, "871 3764 27 -3 23 -1"], [13, "855 3782 8 27 -2 38"], [13, "866 3788 29 -3 27 2 1 30 0 30"], [13, "882 3800 10 24 -4 29 -18 24 -21 8"], [13, "907 3858 26 24"], [13, "826 3906 20 -5 30 -2 30 -3 29 -2 23 -1"], [13, "1072 3764 29 -5 31 -8"], [13, "1079 3821 29 -7 25 -8"], [13, "1096 3769 8 26 1 29 -4 33"], [13, "1067 3875 26 -4 26 -16 23 -14"], [13, "1154 3737 2 24 -17 29"], [13, "1164 3766 29 -7 28 -10 13 -1"], [13, "1137 3811 29 -4 28 -8 29 -6 40 -3"], [13, "1183 3697 14 13 1 30 1 30 0 30 1 29 0 30 -2 30 1 34"], [13, "1201 3802 -19 22 -16 25 -19 22 -24 19"], [13, "1201 3805 17 24 20 22 25 14 27 4"], [13, "1389 3691 0 26 -16 24 -16 14"], [13, "1398 3722 29 -5 18 -1"], [13, "1398 3734 17 17"], [13, "1462 3684 1 25 -18 24 -8 7"], [13, "1472 3709 30 -3 28 -5"], [13, "1475 3732 24 20"], [13, "1476 3764 -28 0 -27 12 -33 9"], [13, "1376 3804 29 1 29 -5 29 -7 15 -1"], [13, "1351 3847 29 -1 29 -6 29 -5 29 -4 30 -3 22 4"], [13, "1414 3785 10 24 -4 29 1 30 16 24 29 5 30 0 29 -4 13 -21 1 -25"], [13, "1696 3759 28 -3 28 -8 24 -3"], [13, "1686 3702 8 20 -4 30 -5 29 -3 30 23 -5 28 -8 30 -6 29 0 0 27 -5 30 -6 28 -19 17 -23 -15"], [13, "1637 3851 29 -1 29 -7 29 -6 29 -5 16 5"], [13, "1953 3697 3 24 -16 25 -18 24 -19 24 -15 13"], [13, "1944 3756 29 -5 12 1"], [13, "1927 3787 29 -3 24 -5"], [13, "1910 3829 29 -3 36 -7"], [13, "1938 3795 9 24 -2 30 1 26 33 -22"], [13, "1996 3743 10 26 -1 30 -2 30 -4 29 -4 32"], [13, "2011 3744 27 0 30 -5 23 2 0 30 -1 30 0 29 -1 30 -3 26 -24 0 -10 -6"], [13, "2054 3767 2 26 -13 27 -19 22 -11 8"], [13, "2022 3790 19 23 18 23 8 21"], [13, "2210 3706 2 26 -15 25 -18 18"], [13, "2221 3732 29 -6 20 -4"], [13, "2231 3749 18 17"], [13, "2294 3689 2 25 -15 25 -11 11"], [13, "2301 3722 29 -5 30 -7"], [13, "2306 3740 25 18"], [13, "2308 3776 -28 1 -26 14 -37 13"], [13, "2208 3829 30 -1 29 -6 28 -9 21 -3"], [13, "2184 3873 29 -3 28 -8 29 -7 29 -7 29 -6 31 2"], [13, "2250 3794 12 23 -3 30 2 29 13 26 29 6 30 -1 29 -4 22 -14 0 -38"], [5, "799 4080 10 21 1 24 1 24 0 25 -1 24 -1 24 2 18"], [5, "817 4084 20 0 23 -5 24 -4 24 -4 22 4 3 18 1 24 1 25 2 24 2 24 2 24 -1 25"], [5, "838 4098 11 20 3 10"], [5, "848 4095 21 -2 22 -1 -7 14"], [5, "853 4122 22 -3 19 -2"], [5, "841 4135 7 22 0 30"], [5, "850 4137 23 -4 22 1 2 24 0 25"], [5, "864 4147 9 18 -3 24 -14 20 -17 7"], [5, "880 4190 22 20"], [5, "817 4236 16 -5 24 -3 24 -3 24 -2 19 -2"], [5, "1023 4115 24 -2 26 -5"], [5, "1023 4160 23 -4 22 -4"], [5, "1044 4121 5 21 -2 24 -5 26"], [5, "1009 4208 22 -1 21 -11 21 -10"], [5, "1091 4104 1 19 -16 22"], [5, "1094 4128 24 -3 23 -6 11 0"], [5, "1069 4159 23 -2 24 -4 24 -3 25 -1 8 2"], [5, "1113 4073 11 12 -2 24 -1 24 -1 24 -2 24 -2 24 -3 24 -2 29"], [5, "1124 4158 -16 17 -15 19 -17 17 -21 14"], [5, "1124 4158 12 21 15 19 19 13 22 6"], [5, "1261 4068 2 21 -12 20 -13 13"], [5, "1269 4091 24 -5 15 -1"], [5, "1279 4100 15 13"], [5, "1328 4060 3 21 -13 20 -8 7"], [5, "1336 4080 24 -4 24 -5"], [5, "1340 4097 21 16"], [5, "1343 4125 -23 0 -21 11 -29 8"], [5, "1262 4164 24 0 23 -5 24 -6 15 -1"], [5, "1244 4197 23 -2 24 -5 24 -5 24 -4 24 -4 22 3"], [5, "1290 4141 10 19 -2 24 2 24 11 21 24 6 24 0 24 -4 16 -12 -1 -29"], [5, "1595 4089 -22 3 -22 11 -17 6"], [5, "1516 4136 24 -3 24 -5 24 -4 24 -3 9 2"], [5, "1551 4102 9 16 -1 24 -3 13"], [5, "1533 4164 11 21 5 20"], [5, "1536 4158 23 0 23 -6 8 17 -7 11"], [5, "1550 4193 22 0 23 0"], [5, "1484 4087 24 19"], [5, "1459 4148 23 -6 14 7 -4 23 9 28"], [5, "1465 4208 22 -5 24 -2 23 8 23 8 23 7 24 2 23 -7"], [5, "1766 4079 2 20 -13 20 -16 19 -17 17 -19 15 -15 9"], [5, "1780 4097 13 16 17 17 18 16 23 6 22 2"], [5, "1741 4155 23 -1 24 -6 10 0"], [5, "1726 4185 10 19 5 24 3 11"], [5, "1737 4187 22 -1 24 -5 21 5 -6 23 -7 5"], [5, "1749 4219 20 0 24 -4 16 2"], [5, "1949 4101 24 1 24 -4 24 -5 27 -3"], [5, "1989 4108 10 16 -1 24 -2 24 -6 17"], [5, "1912 4201 23 3 23 -3 25 -3 24 -3 24 -2 24 -1 24 0 8 6"], [5, "2161 4084 24 -1 27 -5"], [5, "2152 4105 12 29"], [5, "2159 4108 22 0 23 -5 0 18"], [5, "2166 4134 23 -6 26 0"], [5, "2183 4062 9 15 -1 25 -2 24 -1 24 1 16"], [5, "2182 4132 -15 19 -20 14 -9 4"], [5, "2197 4137 16 13"], [5, "2250 4063 2 21 -11 21 -12 17"], [5, "2248 4100 24 -4 23 -3"], [5, "2265 4103 0 21 -15 19 -26 11"], [5, "2235 4118 18 14 18 16 21 12 27 4"], [5, "2186 4172 24 1 24 -4 20 -1"], [5, "2213 4176 7 19 -5 29"], [5, "2226 4202 23 -5 10 0"], [5, "2174 4194 11 21 4 14"], [5, "2144 4235 23 2 24 -3 25 -1 24 -2 24 -1 26 5"], [5, "2439 4073 10 18 0 24 0 24 2 24 1 24 1 24 -15 9 -22 -8"], [5, "2398 4137 -9 22 -12 21"], [5, "2487 4129 20 14 17 23"], [5, "2639 4060 22 10 6 8"], [5, "2598 4096 -4 23 -6 20"], [5, "2608 4109 21 -6 24 -5 24 -4 24 -3 22 6 -14 21"], [5, "2622 4133 23 -1 23 -8 17 8 -19 23"], [5, "2658 4156 12 20 4 24 1 24 -8 19 -29 -14"], [5, "2582 4185 23 1 24 -4 24 -4 24 -3 24 -3 24 -2 25 4"], [5, "2836 4210 11 16 -8 18 -5 8"], [5, "2971 4057 3 19 -13 20 -14 20 -15 19 -14 12"], [5, "2967 4100 24 -4 10 0"], [5, "2950 4125 24 -3 20 -4"], [5, "2943 4156 24 -3 30 -6"], [5, "2962 4135 7 20 -2 24 0 22 20 -13 8 -6"], [5, "3010 4089 8 21 -1 24 -2 24 -4 24 -3 27"], [5, "3021 4092 22 0 24 -4 19 0 1 24 -1 24 -1 24 -1 24 -1 24 -19 2 -10 -7"], [5, "3058 4105 1 22 -10 22 -16 18 -10 8"], [5, "3029 4130 15 19 15 19 7 16"], [5, "3184 4059 0 21 -13 20 -13 12"], [5, "3192 4082 23 -3 16 -2"], [5, "3197 4095 14 14"], [5, "3252 4054 1 20 -14 20 -8 7"], [5, "3255 4074 24 -2 24 -4"], [5, "3257 4094 20 17"], [5, "3255 4118 -22 0 -23 9 -27 8"], [5, "3179 4156 24 1 24 -4 23 -5 14 -1"], [5, "3157 4188 24 0 23 -4 24 -4 24 -4 24 -2 20 4"], [5, "3212 4135 8 19 -3 24 1 24 11 21 23 6 24 0 24 -2 14 -14 1 -25"], [5, "3411 4107 24 2 24 -4 23 -4 17 0"], [5, "3448 4057 10 18 -1 24 -1 24 -5 22"], [5, "3413 4150 24 1 23 -5 19 5 -9 22 -12 21 -18 16 -21 11 -24 6 -12 1"], [5, "3414 4167 20 12 17 17 18 17 19 14 22 11 24 2 17 1"], [5, "3608 4134 24 -3 23 -6 12 -1"], [5, "3636 4078 10 16 0 25 -1 24 0 24 1 24 1 24 -11 15 -16 -10"], [5, "3593 4196 20 -6 20 -14 23 -18"], [5, "3685 4115 24 -2 23 -7 15 -2"], [5, "3705 4062 11 17 0 24 -5 32"], [5, "3668 4149 24 -1 23 -5 24 -5 24 -2 13 3"], [5, "3672 4178 23 -2 24 -5 24 -5 30 1"], [5, "3723 4152 11 17 0 25 0 24 -1 24 -19 -4 -9 -4"], [5, "3686 4195 15 15"], [5, "3865 4086 22 -1 24 -6 23 -6 17 -2"], [5, "3849 4080 9 20 -1 24 -2 24 -5 24 -8 22 -11 22 -9 10"], [5, "3877 4154 24 -1 23 -5 24 -6 13 -1"], [5, "3904 4101 12 12 1 25 1 24 2 24 -3 12"], [5, "3859 4212 24 0 24 -5 24 -4 24 -3 31 1"], [5, "3964 4163 24 20"], [5, "4089 4108 23 -1 24 -7 23 -6 9 0"], [5, "4074 4103 9 19 -2 24 -7 23 -15 19 -14 11"], [5, "4095 4134 24 -7 12 -1"], [5, "4090 4147 9 21 1 9"], [5, "4099 4152 23 -6 -1 19"], [5, "4101 4176 28 -7"], [5, "4122 4064 12 19 5 23 9 23 11 21 15 19 20 14 13 -12 2 -16"], [5, "4171 4110 1 21 -11 22 -17 17 -11 8"], [5, "4157 4068 20 14"], [5, "4082 4205 -6 23 -5 11"], [5, "4094 4198 11 21 20 13 24 4 24 -3 -12 -27"], [5, "4123 4187 21 14"], [5, "4174 4193 20 13 6 8"], [5, "4290 4109 24 -2 23 -8 11 0"], [5, "4325 4064 2 22 -8 22 -10 22 -10 22 16 5 23 -7 10 1"], [5, "4321 4134 5 19 -1 24 -2 24 -1 24 3 11"], [5, "4277 4197 21 0 23 -9 22 -9 9 -4"], [5, "4362 4099 23 -3 24 -3 -9 20 -16 18 -19 15 -12 7"], [5, "4393 4129 22 9 13 13"], [5, "4359 4166 23 0 24 -5 12 1"], [5, "4384 4172 5 21 -6 19"], [5, "4343 4224 23 0 24 -3 25 -2 24 -1 10 4"], [5, "4616 4077 -23 0 -22 10 -28 7"], [5, "4507 4121 24 0 23 -4 24 -2 24 -3 24 -2 25 -2 14 5"], [5, "4536 4138 10 21 7 30"], [5, "4543 4136 22 2 24 -3 24 -3 14 12 -6 24 -2 16"], [5, "4565 4162 24 -4 16 0"], [5, "4556 4183 18 -3 24 -3 11 -2"], [5, "4571 4091 10 16 0 24 1 24 0 24 0 24 -3 26"], [5, "4551 4205 24 0 24 -3 18 1"], [5, "4519 4238 24 1 24 -2 24 -2 24 -1 25 -1 17 5"], [5, "4790 4070 25 15"], [5, "4739 4109 24 -1 23 -5 24 -4 24 -4 25 -2 10 3"], [5, "4780 4108 7 20 0 32"], [5, "4819 4102 5 20 1 24 2 10"], [5, "4760 4126 -8 22 -8 15"], [5, "4837 4123 22 10 14 16"], [5, "4766 4179 24 -1 24 -6 21 4 -10 22 -14 20 -19 14 -22 10 -24 4"], [5, "4779 4195 21 11 18 16 20 13 22 9 24 1 13 -1"], [5, "4992 4077 4 20 -13 21 -14 19 -16 19 -18 16"], [5, "4979 4140 4 23 -1 24 -2 24 -1 25"], [5, "5081 4101 -1 20 -17 18 -18 15 -19 16 -19 11"], [5, "5025 4086 11 18 -4 24 -2 24 -2 24 0 25 8 22 23 7 24 0 22 -8 1 -24 1 -10"], [5, "5221 4237 -9 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "328 4748 8 -26 9 -25 9 -25 21 -18 20 -17 20 -17 21 -18 20 -17 22 3 19 19 19 20 7 20 -18 19 -19 19 -19 18 -19 18 -18 19 -23 11 -26 4 -27 3 -22 -11"], [12, "442 4610 19 19 19 19 24 25"], [12, "320 4799 26 -2 27 -2 26 -3 27 -2 26 -2 27 -2 26 -1 12 -1"], [13, "812 4576 30 -1 29 -6 29 -4 30 -4 29 -4 14 5"], [13, "847 4551 16 22 6 25"], [13, "911 4533 7 23 -10 36"], [13, "824 4611 -4 28 -3 17"], [13, "830 4616 28 -2 29 -6 29 -4 30 -4 10 16 -14 12"], [13, "836 4665 25 21"], [13, "951 4654 -24 7 -11 8"], [13, "880 4631 10 25 -5 29 -13 26 -22 19 -26 12"], [13, "894 4677 17 23 22 21 24 15 32 3"], [13, "1156 4539 12 22 -2 30 -8 37"], [13, "1116 4589 21 23"], [13, "1214 4569 -5 21 -26 19"], [13, "1082 4642 29 0 30 -4 29 -2 30 -3 29 -2 23 6"], [13, "1132 4648 -2 27 -17 24 -23 19 -28 15"], [13, "1165 4641 10 24 -3 29 1 30 23 16 29 3 29 -5 9 -23 1 -27"], [13, "1394 4534 1 26 -17 24 -16 14"], [13, "1402 4564 29 -5 19 -1"], [13, "1408 4579 17 17"], [13, "1470 4526 0 25 -17 24 -10 9"], [13, "1480 4557 30 -3 29 -4"], [13, "1479 4573 24 20"], [13, "1482 4607 -27 0 -28 12 -34 8"], [13, "1386 4653 29 1 29 -5 29 -6 17 -1"], [13, "1354 4691 29 0 29 -5 29 -4 30 -4 29 -3 26 5"], [13, "1421 4622 11 23 -4 30 1 29 13 26 28 7 30 2 29 -3 18 -16 1 -32"], [13, "1693 4593 28 0 29 -5 27 -2"], [13, "1688 4537 8 21 -6 30 -5 29 -5 29 18 3 30 -6 29 -4 29 0 9 22 -7 29 -7 28 -15 25 -24 -10 -9 -7"], [13, "1621 4688 29 1 29 -4 30 -4 29 -2 21 6"], [13, "1908 4554 23 21"], [13, "1890 4602 23 20"], [13, "1898 4720 -1 -27 13 -27 14 -28"], [13, "1975 4543 1 22 -15 22"], [13, "1938 4586 11 27 3 21"], [13, "1954 4591 27 -5 26 5 -10 28 -4 13"], [13, "1959 4610 24 -4"], [13, "1958 4631 29 -6"], [13, "1969 4634 12 13"], [13, "1931 4657 29 -3 29 -7 10 1"], [13, "1971 4671 17 12 -9 28 -21 8 -10 -7"], [13, "1966 4662 -10 24 -21 21 -14 9"], [13, "2038 4548 4 24 -11 27 -20 32"], [13, "2026 4617 29 -5 27 -4"], [13, "2043 4625 7 24 -7 29 -15 25 -28 16"], [13, "2006 4657 21 19 20 23 22 20 34 6"], [13, "2254 4554 13 21 -1 30 -6 38"], [13, "2212 4608 23 22"], [13, "2308 4578 -3 22 -27 22"], [13, "2180 4660 29 -2 29 -6 29 -5 30 -5 29 -4 26 4"], [13, "2230 4669 -1 27 -15 25 -21 21 -30 17"], [13, "2263 4657 12 23 -3 29 3 30 22 16 30 0 29 -5 10 -22 0 -31"], [13, "2491 4550 2 25 -14 26 -15 15"], [13, "2500 4570 28 -6 18 -3"], [13, "2505 4586 18 16"], [13, "2570 4531 3 25 -16 25 -7 8"], [13, "2574 4561 29 -5 28 -7"], [13, "2582 4577 25 18"], [13, "2584 4613 -27 2 -27 14 -32 10"], [13, "2490 4660 30 -2 29 -7 28 -9 16 -2"], [13, "2466 4706 29 -3 29 -7 28 -8 29 -6 29 -5 23 2"], [13, "2525 4630 12 23 -1 30 3 30 17 23 29 4 30 -1 29 -6 13 -20 -2 -28"], [5, "802 4936 24 1 24 -3 24 -3 24 -2 24 -2 20 5"], [5, "836 4914 12 18 4 23"], [5, "893 4902 5 19 -8 23 -3 9"], [5, "810 4964 -4 22 -4 16"], [5, "822 4971 22 0 24 -4 24 -4 24 -2 19 8 -17 16"], [5, "819 5007 21 19"], [5, "916 5009 -20 4 -11 8"], [5, "862 4983 7 21 -5 23 -11 21 -18 17 -29 12"], [5, "873 5018 13 20 17 18 18 15 31 4"], [5, "1091 4909 10 17 -1 24 -2 24 -5 12"], [5, "1051 4950 19 19"], [5, "1142 4927 -2 18 -24 19"], [5, "1028 5001 24 -2 23 -5 24 -4 24 -3 24 -4 28 3"], [5, "1074 5005 -1 21 -13 21 -16 17 -20 14 -9 4"], [5, "1100 4994 10 18 -3 24 1 25 15 16 24 2 24 -3 16 -11 0 -24 1 -11"], [5, "1268 4903 2 21 -12 21 -11 10"], [5, "1280 4924 23 -6 14 -2"], [5, "1287 4936 14 13"], [5, "1334 4893 2 20 -18 26"], [5, "1336 4912 24 -4 21 -6"], [5, "1347 4926 20 15"], [5, "1346 4957 -23 2 -21 11 -24 8"], [5, "1270 4994 24 -1 23 -6 23 -7 11 -1"], [5, "1255 5027 24 -3 23 -6 24 -5 23 -5 24 -4 16 2"], [5, "1301 4970 10 19 0 24 3 24 15 18 24 3 24 -2 24 -5 6 -19 -1 -18"], [5, "1503 4928 22 22"], [5, "1592 4911 -2 17 -19 13"], [5, "1507 4969 23 1 24 -3 24 -4 12 1"], [5, "1464 5011 23 2 24 -3 24 -2 24 -2 24 -1 24 -1 25 -1 11 6"], [5, "1538 4902 15 15 -2 24 0 24 0 25 1 24 0 24 0 25 0 33"], [5, "1803 4898 -23 3 -21 13 -14 5"], [5, "1735 4941 23 -2 23 -6 24 -6 17 2"], [5, "1771 4917 7 19 1 32"], [5, "1771 4937 -14 20 -18 16 -8 4"], [5, "1783 4935 19 15 21 12 31 1"], [5, "1740 4988 23 -3 23 -8 13 5 -3 20 23 1 -3 24 -13 17 -12 -8"], [5, "1760 4986 0 21 -14 19 -12 8"], [5, "1692 4911 21 12 6 9"], [5, "1670 4976 23 -5 20 2 -7 23 10 22 -2 17"], [5, "1677 5046 23 -2 23 -2 23 7 23 7 24 6 24 4 24 -2 15 -5"], [5, "1913 4918 7 22 0 24 -2 25 1 20"], [5, "1924 4921 23 -1 16 4 1 25 0 24 -1 24 -2 13"], [5, "1927 4958 21 -3"], [5, "1925 4994 28 -5"], [5, "1991 4909 9 20 -1 24 -2 24 -4 24 -8 22 -13 20 -18 17 -9 6"], [5, "2012 4914 21 -7 18 -2 1 24 1 25 0 24 1 25 0 24 0 24 -20 -1 -10 -6"], [5, "2008 4950 29 -3"], [5, "2004 4990 23 -4 10 1"], [5, "2143 4981 24 -2 23 -7 23 -8 9 0"], [5, "2168 4917 8 21 0 24 3 25 6 23 9 23 14 19 19 9 6 -32"], [5, "2212 4988 -5 22 -15 19 -19 15 -21 10 -8 3"], [5, "2199 4926 21 17"], [5, "2242 4955 7 22 -1 24 0 22"], [5, "2274 4911 11 15 0 24 0 25 0 24 1 24 0 24 -1 21 -20 -6 -8 -5"], [5, "2461 4909 -23 2 -21 11 -29 9"], [5, "2357 4956 24 -1 23 -6 24 -3 24 -4 24 -4 23 -3 15 3"], [5, "2388 4971 11 20 9 30"], [5, "2393 4971 22 0 24 -4 23 -4 16 11 -5 24 -1 17"], [5, "2413 4992 23 -5 17 -1"], [5, "2409 5017 19 -4 24 -5 11 -2"], [5, "2423 4921 10 15 2 24 1 24 2 25 2 24 -2 26"], [5, "2404 5038 24 -1 24 -4 18 0"], [5, "2375 5073 24 0 24 -4 24 -3 24 -3 24 -1 18 3"], [5, "2667 4913 9 16 -1 25 -4 20"], [5, "2682 4952 23 -6 15 1"], [5, "2634 4977 10 20 4 25"], [5, "2647 4981 22 0 24 -4 17 10 -11 18"], [5, "2651 5020 21 -5 24 -3 14 3"], [5, "2621 5036 -10 22 -9 15"], [5, "2646 5039 11 24"], [5, "2682 5034 12 25"], [5, "2711 5032 17 17 13 23"], [5, "2838 5052 11 16 -9 18 -5 8"], [5, "2939 4915 21 17"], [5, "2930 4959 20 17"], [5, "2936 5061 -2 -22 10 -22 13 -27"], [5, "2998 4901 2 18 -13 20"], [5, "2972 4943 9 21 4 20"], [5, "2977 4944 23 -4 22 1 -4 22 -4 17"], [5, "2986 4962 22 -4"], [5, "2989 4983 24 -6"], [5, "2990 4980 12 11"], [5, "2962 5007 24 -3 23 -7 13 0"], [5, "3001 5017 15 9 -7 23 -14 13 -14 -8"], [5, "2991 5007 -6 20 -16 18 -14 10"], [5, "3052 4910 5 19 -9 23 -10 22 -7 9"], [5, "3048 4970 24 -4 24 -6"], [5, "3058 4970 7 20 -4 23 -10 22 -19 15 -8 4"], [5, "3031 5003 18 15 16 18 18 16 23 7 11 1"], [5, "3216 4909 11 17 -1 24 -1 24 -5 9"], [5, "3182 4952 19 19"], [5, "3266 4929 -2 17 -22 19"], [5, "3158 4999 24 -2 23 -5 24 -4 24 -3 24 -4 24 3"], [5, "3201 5003 -1 21 -13 21 -17 17 -26 16"], [5, "3228 4992 9 19 -2 24 2 24 17 15 24 0 23 -3 12 -16 -1 -29"], [5, "3410 4908 1 21 -14 20 -13 11"], [5, "3417 4931 23 -3 15 -1"], [5, "3421 4940 14 14"], [5, "3474 4900 1 21 -14 19 -7 7"], [5, "3480 4922 24 -2 23 -4"], [5, "3484 4938 20 17"], [5, "3485 4967 -22 -1 -23 10 -27 6"], [5, "3406 5000 23 1 24 -4 24 -5 13 0"], [5, "3383 5035 24 0 24 -4 24 -4 24 -3 24 -2 20 4"], [5, "3437 4979 9 19 -3 24 1 25 11 20 23 7 24 1 24 -2 14 -14 1 -25"], [5, "3639 4934 9 18 0 25 -2 24 -5 23 -10 22 -16 19 -15 11"], [5, "3653 4947 22 -8 22 -5 0 22 -3 24 -1 24 -2 24 2 24 15 17 23 5 24 -3 15 -15 2 -27"], [5, "3892 4935 -22 3 -21 13 -16 7"], [5, "3814 4982 22 -1 24 -5 32 -4"], [5, "3857 4949 7 17 -1 25 -1 24 -1 24 -1 24 3 12"], [5, "3861 4981 -9 22 -14 19 -22 24"], [5, "3870 4999 17 11"], [5, "3923 4925 9 17 -1 24 -1 24 0 21"], [5, "3909 4973 -6 28"], [5, "3955 4962 22 11 11 13"], [5, "3957 4989 1 20 -11 22 -14 19 -18 17 -20 14 -17 8"], [5, "4123 4897 3 18 -17 26"], [5, "4089 4940 8 21 -1 24 -1 24 -2 24 0 27"], [5, "4100 4947 23 -1 24 -5 22 1 5 15 0 25 0 24 1 24 -1 24 -11 8 -8 -3"], [5, "4104 4983 22 -6 26 0"], [5, "4103 5018 22 -5 26 0"], [5, "4098 5054 22 -4 24 -2 17 2"], [5, "4302 4952 24 -1 32 -5"], [5, "4274 4989 23 1 24 -6 24 -5 11 2"], [5, "4328 4994 -13 19 -11 21 13 5 23 -8 10 -2"], [5, "4338 5009 16 19 2 10"], [5, "4364 4985 23 -1 24 -6 23 -5 4 19 -3 24 -3 24 -9 23 -19 0 -13 -8"], [5, "4389 4915 9 20 -3 24 -4 24 -6 23 -8 23 -11 21 -20 26"], [5, "4532 4927 21 20"], [5, "4513 4968 19 14"], [5, "4519 5072 0 -22 12 -21 16 -28"], [5, "4599 4921 8 19 -2 24 -4 16"], [5, "4569 4944 13 16"], [5, "4640 4929 -7 17 -14 12"], [5, "4571 4977 7 22 -3 24 -3 24 -6 28"], [5, "4585 4980 23 -3 24 -4 5 21 -1 24 0 24 0 24 -15 7 -15 -8"], [5, "4579 5011 24 -3 12 0"], [5, "4579 5033 23 -1 15 -1"], [5, "4756 4936 2 20 -13 21 -8 8"], [5, "4760 4965 24 -4 23 -7 27 -5"], [5, "4739 5012 24 -2 23 -6 24 -5 24 -5 31 1"], [5, "4786 4913 12 16 1 24 0 25 -1 24 -5 23 -11 22 -18 16 -22 10 -12 4"], [5, "4801 5005 14 19 17 18 18 16 23 6 17 3"], [5, "4997 5074 -10 17 -19 1 -10 -16 7 -17 19 -3 13 21"], [12, "320 5536 20 -19 19 -19 20 -18 19 -19 19 -18 19 -18 23 -10 23 12 18 20 19 19 18 19 9 24 -11 24 -19 19 -20 18 -19 18 -19 19 -20 17 -27 -1 -25 -5 -18 -21 -17 -21 -17 -21 -18 -21"], [12, "395 5477 19 19 19 19 19 20 18 19 19 19 17 16"], [12, "440 5623 28 0 27 0 28 1 19 0"], [13, "779 5465 29 -4 28 -8 11 -1"], [13, "817 5389 13 18 0 30 -1 29 -2 30 -2 30 -2 29 -3 30 0 12"], [13, "822 5465 -9 26 -16 26 -23 29"], [13, "836 5479 13 13"], [13, "903 5373 -4 24 -27 28"], [13, "902 5408 29 -6 -2 19 -13 11"], [13, "862 5440 14 25 3 17"], [13, "865 5439 28 0 29 -6 29 -2 -1 26 -10 13"], [13, "882 5477 27 -5 32 -7"], [13, "908 5443 -2 25 -15 25 -31 25"], [13, "896 5488 20 20 8 28 -1 29 -11 26 -31 -13"], [13, "905 5500 -13 23 -24 18 -13 7"], [13, "915 5517 -12 25 -22 21 -30 17"], [13, "953 5483 -8 22 -17 12"], [13, "933 5523 17 22 24 17 29 6 10 1"], [13, "1138 5459 22 -8 29 -6 29 -6 25 6 -16 26"], [13, "1117 5446 11 25 -3 30 -5 29 -12 27 -19 22 -15 10"], [13, "1171 5392 12 21 -1 30 -2 29 -5 23"], [13, "1146 5500 30 -3 28 -2 -2 27 -13 27 -20 21 -28 10 -19 4"], [13, "1140 5520 25 13 21 22 21 20 24 17 29 6 21 2"], [13, "1350 5447 29 -4 29 -6"], [13, "1384 5383 9 21 -3 29 -3 30 -2 30 -2 29 -2 30 -13 15 -19 -10"], [13, "1328 5510 26 -9 25 -17 20 -14"], [13, "1463 5377 23 19"], [13, "1426 5404 -8 34"], [13, "1437 5414 27 -7 30 -5 29 0 -12 23"], [13, "1449 5438 -19 21 -15 13"], [13, "1438 5450 24 2 -15 26 -20 22 -23 18 -10 5"], [13, "1429 5465 11 9"], [13, "1413 5474 9 13"], [13, "1478 5447 28 -5 0 19 -10 10"], [13, "1472 5457 23 17 23 18 29 7 14 1"], [13, "1440 5501 30 -2 18 -1"], [13, "1423 5524 28 -2 29 -4 33 2"], [13, "1463 5529 7 26 -7 27 -22 -10"], [13, "1431 5545 -17 31"], [13, "1495 5548 25 16 8 14"], [5, "776 5768 23 2 24 -5 23 -6 24 -4 24 -4 24 -3 24 -1 8 4"], [5, "806 5796 11 20 5 26"], [5, "817 5797 22 -3 21 2 -11 25"], [5, "826 5836 22 -7 17 0"], [5, "886 5754 10 12 2 24 1 25 1 24 0 24 0 24 -17 2 -15 -7"], [5, "1069 5756 20 -8 23 -5 15 13 -13 17"], [5, "1063 5788 21 -6 24 -4 20 1"], [5, "1051 5742 7 20 -4 23 -5 24 -8 23 -10 22 -14 20 -17 18"], [5, "1055 5818 24 -2 24 -3 24 -4 24 -3 8 14 -1 24 -2 24 -5 24 -12 21 -22 -15"], [5, "1056 5840 9 21 5 22"], [5, "1067 5843 21 -1 22 3 -11 20"], [5, "1072 5878 23 -7 16 2"], [5, "1272 5729 21 16"], [5, "1248 5774 24 -1 23 -6 17 -1"], [5, "1257 5790 9 15"], [5, "1297 5776 -1 21 -7 11"], [5, "1224 5824 23 1 24 -5 24 -5 22 -4 8 2"], [5, "1247 5840 10 20 5 22"], [5, "1255 5841 22 -3 23 1 -1 22"], [5, "1267 5875 21 -7 18 0"], [5, "1344 5773 20 -11 10 12 -13 21 7 19 16 18 2 24 -31 -7"], [5, "1327 5762 10 8 0 24 1 24 0 24 0 24 1 24 0 31"], [5, "1452 5800 23 -4 22 -6"], [5, "1475 5747 9 16 0 24 0 24 1 24 2 25 1 24 -10 12 -15 -7"], [5, "1439 5848 21 -9 19 -15 14 -12"], [5, "1536 5738 20 14"], [5, "1513 5763 -3 27"], [5, "1522 5773 22 -7 23 -5 24 -1 -9 18"], [5, "1531 5786 -14 19 -10 10"], [5, "1525 5801 20 1 -10 22 -15 19 -23 19"], [5, "1516 5811 10 7"], [5, "1506 5819 9 10"], [5, "1558 5793 23 -6 0 16 -7 8"], [5, "1549 5803 20 12 20 14 23 4 13 0"], [5, "1533 5840 24 -3 14 -2"], [5, "1519 5865 23 -3 23 -5 26 0"], [5, "1554 5864 8 21 -3 21 -19 -6"], [5, "1526 5874 -11 26"], [5, "1576 5870 21 11 8 12"], [5, "1714 5779 21 -10 -5 21 4 21 -6 17 -13 -4"], [5, "1704 5771 8 21 -1 24 -1 24 -3 24 -5 24 0 11"], [5, "1793 5750 2 20 -12 21 -14 20 -15 16"], [5, "1799 5770 15 19 17 16 22 10 19 3"], [5, "1767 5824 24 -4 20 -3"], [5, "1747 5850 24 -1 24 -4 24 -3 17 3"], [5, "1785 5824 6 19 -1 24 -1 24 -23 0"], [5, "1758 5865 -13 29"], [5, "1814 5869 19 15 7 13"], [5, "1935 5794 24 -1 24 -5 23 -7 23 -2"], [5, "1926 5822 11 20 4 17"], [5, "1940 5827 22 -9 12 13 -8 11"], [5, "1946 5853 22 -7 9 0"], [5, "1916 5890 21 0 22 -10 22 -10 8 -4"], [5, "1978 5745 16 14 4 24 6 24 7 23 8 22 11 22 15 19 19 15 13 -13 5 -19"], [5, "2036 5806 1 21 -9 23 -14 19 -18 17 -17 12"], [5, "2023 5750 25 17"], [5, "2152 5778 24 -2 24 -5"], [5, "2140 5797 12 27"], [5, "2148 5797 22 -1 24 -4 -1 17"], [5, "2156 5824 22 -7 24 -1"], [5, "2168 5753 9 15 0 24 0 25 1 24 1 12"], [5, "2170 5824 -15 19 -26 18"], [5, "2187 5829 16 12"], [5, "2229 5750 3 20 -11 22 -10 15"], [5, "2234 5788 23 -5 22 -4"], [5, "2247 5792 0 20 -14 20 -23 11"], [5, "2222 5805 19 13 18 16 22 10 24 3"], [5, "2180 5863 24 0 24 -5 17 -1"], [5, "2203 5864 8 19 -3 27"], [5, "2219 5884 23 -6 9 0"], [5, "2170 5877 12 20 5 13"], [5, "2139 5922 24 1 24 -4 24 -2 25 -3 24 -1 21 4"], [5, "2382 5752 2 21 -12 21 -15 14"], [5, "2392 5775 24 -5 16 -3"], [5, "2398 5788 15 14"], [5, "2447 5742 2 20 -12 21 -9 9"], [5, "2456 5763 24 -4 24 -7"], [5, "2460 5780 21 15"], [5, "2461 5810 -22 2 -21 11 -30 10"], [5, "2381 5849 24 0 24 -6 23 -6 17 -3"], [5, "2357 5887 24 -2 24 -6 23 -5 24 -5 24 -4 25 1"], [5, "2411 5828 10 19 -2 24 2 24 10 21 24 6 24 -1 24 -4 18 -10 -1 -32"], [5, "2586 5805 24 -3 23 -5"], [5, "2618 5749 8 17 -2 24 -2 24 -1 24 0 24 -1 24 -8 18 -19 -11"], [5, "2571 5855 21 -7 20 -15 17 -11"], [5, "2679 5742 20 15"], [5, "2650 5772 -6 28"], [5, "2657 5782 22 -6 24 -4 23 -1 -8 20"], [5, "2668 5793 -16 17 -12 11"], [5, "2662 5811 19 1 -11 22 -15 18 -19 16 -9 4"], [5, "2654 5815 10 8"], [5, "2644 5829 9 11"], [5, "2695 5802 23 -4 1 15 -9 9"], [5, "2685 5818 19 13 19 15 23 6 14 1"], [5, "2667 5846 24 -2 16 -1"], [5, "2649 5873 24 -2 23 -3 28 1"], [5, "2683 5873 7 21 -5 22 -19 -8"], [5, "2660 5888 -14 26"], [5, "2706 5884 21 13 8 12"], [5, "2814 5801 24 -4 23 -8 8 1"], [5, "2838 5745 10 16 0 24 1 25 1 24 1 24 2 25 -6 17 -20 -9"], [5, "2803 5858 21 -6 19 -15 26 -16"], [5, "2902 5739 9 19 -4 25"], [5, "2919 5761 23 -5 11 -1"], [5, "2875 5791 11 19 7 27"], [5, "2887 5789 22 -2 23 -5 17 10 -6 23 -3 13"], [5, "2897 5813 22 -7 15 -1"], [5, "2898 5835 22 -5 14 -1"], [5, "2868 5864 23 -2 24 -4 24 -4 24 -3 18 2"], [5, "2907 5836 10 10 1 24 1 24 1 27"], [5, "3061 5896 11 16 -8 18 -5 8"], [5, "3182 5803 24 -1 23 -5 23 -7 13 -1"], [5, "3211 5755 11 17 1 25 0 24 -4 18"], [5, "3183 5848 24 -3 23 -7 16 6 -8 23 -11 21 -18 17 -21 11 -29 7"], [5, "3190 5861 20 11 19 15 19 15 20 12 23 6 24 -1 9 0"], [5, "3380 5819 23 -3 24 -6 10 -1"], [5, "3406 5762 11 17 -1 24 0 24 1 25 1 24 0 24 -12 10 -13 -7"], [5, "3363 5877 20 -6 19 -15 22 -16"], [5, "3455 5802 24 -3 23 -7 14 -1"], [5, "3475 5752 10 18 0 24 -4 30"], [5, "3440 5834 24 -2 24 -5 24 -4 24 -3 10 3"], [5, "3440 5866 23 -2 24 -5 23 -5 29 1"], [5, "3496 5834 11 18 0 24 0 24 -1 24 -28 -10"], [5, "3456 5880 14 14"], [5, "3608 5832 23 5 24 -4 24 -2 24 -2 24 -2 24 -1 28 8"], [5, "3855 5747 4 19 -11 22 -13 20 -15 20 -17 18"], [5, "3852 5789 23 -7 10 0"], [5, "3833 5819 23 -4 17 -2"], [5, "3826 5851 24 -4 24 -5"], [5, "3843 5824 8 20 -1 24 2 19 21 -16"], [5, "3922 5786 23 -3 24 -6 8 17 -11 23"], [5, "3915 5815 23 -3 24 -6 24 -4 18 2"], [5, "3920 5830 24 -3 30 -3"], [5, "3923 5850 24 -4 28 -3"], [5, "3916 5875 22 -3 23 -5 26 1"], [5, "3937 5749 11 16 -1 25 -1 24 -1 24 0 24 -1 24 0 15"], [5, "3881 5808 23 -7 -5 23 2 18 3 19 -10 22 -14 20 -7 7"], [5, "3882 5878 23 7 20 13 20 13 23 8 24 -1 15 -1"], [5, "4044 5817 24 -4 27 -7"], [5, "4067 5764 8 20 0 24 0 24 0 25 1 24 -1 24 -15 3 -10 -5"], [5, "4033 5880 19 -11 18 -16 19 -16"], [5, "4109 5762 19 15"], [5, "4098 5798 24 -4 26 -5"], [5, "4125 5807 -15 17 13 4 14 -3"], [5, "4133 5812 10 16"], [5, "4094 5845 6 22 -2 24 -3 24"], [5, "4106 5845 22 -5 5 21 1 25 0 24 -17 0"], [5, "4109 5870 17 -3"], [5, "4105 5886 18 -3"], [5, "4167 5766 5 20 -8 22 -15 27"], [5, "4158 5828 23 -7 19 -4"], [5, "4170 5830 6 20 -5 24 -12 21 -15 11"], [5, "4147 5849 16 18 14 19 17 18 28 6"], [5, "4307 5751 4 19 -11 22 -14 20 -14 20 -18 18"], [5, "4301 5798 23 -7 11 -1"], [5, "4287 5825 24 -4 21 -5"], [5, "4276 5856 24 -3 23 -8 15 -2"], [5, "4299 5829 8 19 -1 24 -2 23 21 -11 11 -8"], [5, "4373 5751 10 18 -1 24 -4 22"], [5, "4345 5786 14 14"], [5, "4413 5762 -2 18 -16 15"], [5, "4353 5815 8 21 -1 24 -2 24 -5 31"], [5, "4364 5817 23 -3 23 0 0 24 1 24 2 24 -2 24 -23 -9"], [5, "4363 5849 23 -6 10 0"], [5, "4364 5874 23 -3 13 -1"], [5, "4549 5911 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "390 6317 -8 -26 -21 -17 -27 -6 -25 10 -17 20 -4 26 10 24 22 16 26 2 24 -12 15 -22 2 -17"], [12, "543 6310 -8 -25 -21 -17 -26 -5 -25 10 -17 20 -4 26 11 24 22 15 26 2 24 -13 15 -22 2 -18"], [12, "473 6432 -8 -25 -20 -17 -27 -4 -25 10 -17 21 -3 27 10 24 22 16 27 2 24 -12 14 -22 2 -17"], [13, "855 6203 27 19"], [13, "820 6254 28 -1 30 -6 17 1"], [13, "833 6271 11 17"], [13, "872 6261 -11 31"], [13, "829 6303 29 -2 36 -6"], [13, "817 6295 6 27 -5 29 -11 28 -18 25"], [13, "871 6314 -19 20 -18 15"], [13, "885 6342 -21 19 -27 20"], [13, "893 6367 -20 19 -21 21 -24 16"], [13, "908 6240 29 -2 29 -5 34 2"], [13, "946 6243 -20 30"], [13, "904 6276 8 27 -1 29 0 39"], [13, "918 6279 29 -4 28 1 2 29 0 30 -1 37"], [13, "931 6304 13 21 -2 30 -6 29 -16 24 -31 17"], [13, "956 6384 23 19 16 25"], [13, "1149 6201 -3 25 -19 22 -22 21 -11 7"], [13, "1137 6242 29 -5 15 11 -18 24 -11 11"], [13, "1104 6295 27 -2 29 -7 28 -8 20 13 -16 31"], [13, "1152 6296 5 27 -6 10"], [13, "1103 6348 21 -6 29 -7 29 -6 27 0"], [13, "1088 6289 10 24 -2 30 2 30 11 26 28 11 30 2 29 0 30 -5 28 -8 1 -30 0 -22"], [13, "1427 6285 28 -1 29 -6 21 -2"], [13, "1427 6231 6 22 -7 29 -7 29 -4 29 25 -7 29 -6 29 -4 26 6 -6 29 -9 28 -11 27 -22 4 -15 -12"], [13, "1357 6368 29 0 29 -5 29 -5 30 -2 12 5"], [13, "1721 6209 10 25 -8 27"], [13, "1685 6232 20 22"], [13, "1781 6216 -9 21 -15 11"], [13, "1651 6263 -6 27 -4 17"], [13, "1658 6274 29 1 29 -4 29 -4 29 -3 30 1 -4 21 -8 8"], [13, "1688 6292 12 25 3 17"], [13, "1700 6289 24 0 30 -4 9 17 -11 9"], [13, "1701 6326 25 -2 35 -1"], [13, "1667 6351 7 25 -4 33"], [13, "1683 6363 23 -6 29 -3 30 -3 15 17 -3 29 -23 3 -9 -5"], [13, "1715 6328 10 18 -1 29 -2 29 -2 30 -1 12"], [13, "1927 6230 11 25 -1 30 -3 30 -6 29 -9 28 -15 26 -6 9"], [13, "1943 6238 28 -1 29 -6 29 -6 25 8 0 28 1 29 1 30 1 29 0 30 -7 26 -30 -11"], [13, "1960 6292 29 -3 36 -8"], [13, "1955 6327 29 -2 29 -6 15 0"], [13, "1978 6241 13 7 0 29 0 30 0 30 -1 30 0 33"], [13, "2219 6231 1 26 -16 25 -17 16"], [13, "2226 6257 28 -6 20 -2"], [13, "2229 6269 17 16"], [13, "2297 6213 2 25 -17 25 -10 10"], [13, "2306 6247 29 -5 30 -6"], [13, "2310 6266 25 19"], [13, "2305 6294 -28 1 -27 13 -35 11"], [13, "2210 6349 30 -1 29 -6 28 -8 19 -2"], [13, "2178 6391 29 -2 30 -6 29 -7 29 -5 30 -5 28 3"], [13, "2245 6320 11 23 -3 30 0 30 14 25 29 7 29 0 30 -4 19 -16 1 -34"], [13, "2497 6241 26 -3 27 2 -11 22"], [13, "2489 6281 28 -9 31 -3"], [13, "2477 6242 8 25 -4 29 -6 29 -10 28 -14 26 -17 21"], [13, "2486 6320 6 28 -2 30"], [13, "2498 6323 23 -2 29 -6 8 21 -2 29 -21 -5"], [13, "2512 6297 8 25 0 30 -1 29 -1 30 3 13"], [13, "2573 6270 8 26 0 30 0 23"], [13, "2609 6224 13 20 0 30 0 29 1 29 2 30 2 29 -14 14 -22 -11"], [5, "823 6592 0 21 -13 20 -16 13"], [5, "832 6614 23 -4 16 -1"], [5, "834 6624 14 14"], [5, "890 6581 1 20 -14 20 -9 8"], [5, "893 6604 24 -3 25 -5"], [5, "895 6624 20 16"], [5, "894 6650 -22 -1 -22 10 -31 9"], [5, "812 6686 23 1 24 -4 24 -6 17 -1"], [5, "787 6723 24 -1 24 -5 24 -4 24 -4 23 -3 26 3"], [5, "847 6663 8 19 -4 24 -1 24 9 22 23 6 24 1 24 -2 19 -10 2 -31"], [5, "1059 6599 22 -1 22 0 -8 21"], [5, "1055 6638 23 -6 29 -2"], [5, "1049 6595 5 21 -4 24 -7 23 -9 23 -12 21 -15 19 -7 6"], [5, "1043 6671 3 23 -3 27"], [5, "1053 6677 18 0 25 -4 10 13 -3 24 -20 2"], [5, "1071 6652 5 20 -1 24 -3 24 -3 24 2 20"], [5, "1131 6634 5 22 -2 24 -2 24"], [5, "1162 6595 10 17 -1 24 -2 24 -1 24 -1 24 0 24 -3 23 -20 -6 -9 -5"], [5, "1282 6608 24 1 24 -4 24 -4 24 -1"], [5, "1312 6612 -3 19 -13 15"], [5, "1250 6656 12 19 3 24 1 25 4 23"], [5, "1258 6656 24 -1 24 -5 24 -3 24 -4 24 -2 16 13 -2 25 -4 23 -3 24 -5 22"], [5, "1292 6657 8 16 0 24 0 24 3 9"], [5, "1334 6648 7 20 -1 24 -4 31"], [5, "1308 6678 20 -4"], [5, "1308 6707 20 -4"], [5, "1274 6739 20 -5 24 -2 25 -1 27 -1"], [5, "1451 6653 24 -3 23 -8 22 -4"], [5, "1479 6583 12 13 1 25 1 24 1 24 0 24 1 25 -1 24 1 16"], [5, "1484 6657 -5 22 -11 22 -12 21 -11 14"], [5, "1501 6668 17 13"], [5, "1596 6595 -22 6 -25 19"], [5, "1529 6614 9 20 0 24 -3 24 -6 23 -10 22 -8 11"], [5, "1540 6661 23 -7 23 -1 -4 24 -8 23 -14 20 -20 14 -11 3"], [5, "1541 6671 17 17 15 19 18 16 23 7 15 2"], [5, "1684 6608 22 1 24 -5 24 -5 24 -4 24 -4 24 -3 27 4"], [5, "1715 6638 11 20 6 25"], [5, "1725 6636 23 -3 20 4 -10 23"], [5, "1736 6675 22 -7 16 0"], [5, "1793 6598 10 13 2 24 2 24 2 24 1 24 1 24 -20 -2 -12 -6"], [5, "1911 6621 9 19 0 25 0 23 21 -12 9 -6"], [5, "1944 6577 11 13 0 25 0 24 -1 24 0 25 -1 24 -2 24 0 11"], [5, "2003 6574 6 20 -9 22 -12 22 -9 11"], [5, "1990 6640 23 -3 24 -7 24 -4"], [5, "2017 6639 9 20 -5 24 -12 20 -19 14 -29 10"], [5, "1979 6660 17 14 16 19 16 18 18 16 23 7 24 5"], [5, "2152 6601 24 1 24 -3 25 -2 24 -1 27 4"], [5, "2178 6583 12 19 3 14"], [5, "2238 6576 0 21 -8 19"], [5, "2182 6642 23 -4 24 -5 23 -4 9 0"], [5, "2168 6632 6 21 -2 24 -5 24 -8 23 -16 23"], [5, "2144 6634 4 22 19 3"], [5, "2122 6691 23 -2 19 -7"], [5, "2143 6697 -9 23 -12 14"], [5, "2197 6658 32 -2"], [5, "2209 6667 -1 13"], [5, "2195 6687 23 -6 0 16"], [5, "2192 6704 23 -3 9 1"], [5, "2208 6704 -1 13"], [5, "2188 6657 5 22 -3 24 -1 24 17 -2 24 -1"], [5, "2221 6617 14 16 3 24 5 23 8 23 10 22 16 18 17 -5 5 -23"], [5, "2264 6660 3 22 -8 22 -13 21 -18 16 -9 8"], [5, "2261 6607 20 15"], [5, "2416 6591 20 12 7 10"], [5, "2351 6649 23 1 24 -3 24 -3 24 -2 24 -2 24 -1 21 5"], [5, "2401 6677 -1 20 -17 18 -22 13"], [5, "2452 6681 17 17 16 18 4 15"], [5, "2616 6620 24 0 24 -5 23 -6 13 0"], [5, "2645 6568 10 17 0 24 -1 24 -5 18"], [5, "2616 6660 24 -1 23 -7 16 8 -10 22 -12 21 -19 16 -21 10 -29 6"], [5, "2621 6675 20 12 18 16 19 16 20 13 23 6 33 0"], [5, "2875 6573 10 20 -5 20"], [5, "2844 6595 17 16"], [5, "2918 6578 -6 17 -11 9"], [5, "2818 6622 -3 23 -2 13"], [5, "2826 6631 23 -2 24 -5 23 -5 24 -4 24 1 -11 22"], [5, "2845 6641 11 20 3 12"], [5, "2858 6644 20 -2 23 -5 6 15 -7 6"], [5, "2862 6667 20 -4 27 -3"], [5, "2839 6691 7 20 -1 26"], [5, "2853 6699 18 -6 24 -5 24 -4 10 16 0 24 -25 -3"], [5, "2876 6671 9 14 1 24 0 25 1 31"], [5, "3054 6582 10 20 0 24 -1 25 -4 23 -7 24 -11 21 -7 10"], [5, "3068 6587 23 0 24 -4 24 -3 22 4 2 22 1 24 1 24 1 24 1 24 -1 24 -20 0 -10 -5"], [5, "3083 6634 24 -1 30 -5"], [5, "3079 6665 23 -1 24 -4 14 1"], [5, "3098 6594 11 5 1 24 0 24 0 24 0 24 0 33"], [5, "3295 6587 1 21 -14 20 -13 13"], [5, "3300 6607 23 -4 16 -2"], [5, "3308 6622 14 14"], [5, "3357 6576 1 21 -14 19 -8 8"], [5, "3364 6600 24 -3 23 -4"], [5, "3366 6618 19 16"], [5, "3365 6642 -23 1 -22 10 -29 8"], [5, "3287 6681 23 0 24 -4 24 -5 14 -1"], [5, "3265 6714 23 -1 24 -5 24 -4 24 -3 23 -3 22 3"], [5, "3321 6659 8 19 -3 24 1 24 11 21 23 5 24 1 24 -3 15 -13 1 -26"], [5, "3510 6726 11 16 -8 18 -5 7"], [5, "3643 6625 24 1 24 -4 24 -6 18 -1"], [5, "3679 6570 10 18 -2 24 -2 24 -6 23"], [5, "3644 6669 24 -1 24 -5 20 3 -9 22 -13 21 -17 17 -21 12 -23 8 -18 2"], [5, "3646 6683 20 12 18 17 17 16 20 14 22 9 24 1 15 0"], [5, "3828 6643 24 -2 23 -8 11 0"], [5, "3847 6587 12 17 0 24 1 24 2 24 2 24 1 24 -10 13 -15 -8"], [5, "3813 6706 20 -6 19 -15 22 -17"], [5, "3902 6624 23 -2 23 -7 14 -2"], [5, "3917 6576 12 17 1 24 -4 31"], [5, "3884 6657 24 -2 23 -5 24 -5 24 -3 11 3"], [5, "3888 6689 24 -2 23 -5 24 -6 29 0"], [5, "3941 6659 12 17 1 24 1 24 0 25 -20 -5 -9 -4"], [5, "3908 6706 15 14"], [5, "4128 6580 2 18 -17 24"], [5, "4093 6620 7 22 -1 24 -2 24 -3 24 -1 24"], [5, "4107 6630 23 -1 23 -6 22 0 3 18 0 25 -1 24 -1 24 -1 24 -19 1"], [5, "4102 6666 23 -6 24 -1"], [5, "4100 6696 22 -5 25 0"], [5, "4098 6734 23 -5 24 -2 16 2"], [5, "4344 6580 21 18"], [5, "4300 6614 -3 22 -3 18"], [5, "4308 6627 22 -7 24 -4 24 -3 24 -3 -1 18 -8 9"], [5, "4322 6649 24 -1 23 -5 11 0"], [5, "4347 6655 8 18 -1 24 5 17"], [5, "4358 6686 23 -6 9 0"], [5, "4313 6674 1 21 -13 20 -22 20"], [5, "4323 6699 16 16 20 14 22 12 22 9 24 0 18 -2"], [5, "4540 6624 24 18"], [5, "4593 6617 9 21 -3 24 -7 23 -12 21 -18 17 -20 12 -23 9 -17 4"], [5, "4520 6665 20 12 16 18 17 17 18 17 20 13 23 5 32 2"], [5, "4768 6583 22 15"], [5, "4737 6619 24 -1 24 -4 13 0"], [5, "4753 6636 9 14"], [5, "4781 6632 -8 26"], [5, "4751 6665 23 -2 28 -5"], [5, "4735 6657 5 22 -5 24 -9 23 -14 18"], [5, "4787 6673 -16 17 -14 11"], [5, "4791 6691 -17 16 -21 16"], [5, "4793 6714 -16 16 -17 17 -19 13"], [5, "4810 6615 24 -1 24 -5 26 2"], [5, "4841 6620 -15 24"], [5, "4808 6639 7 22 -1 24 -1 30"], [5, "4821 6645 23 -3 23 1 0 24 1 24 -1 27"], [5, "4830 6660 9 18 -1 24 -5 24 -14 19 -23 12"], [5, "4850 6729 19 15 12 20"], [5, "5025 6582 -2 20 -16 17 -18 16 -11 7"], [5, "5019 6620 24 -4 13 8 -14 19 -11 10"], [5, "4987 6661 22 0 24 -5 23 -7 18 10 -15 27"], [5, "5023 6663 4 22 -6 10"], [5, "4983 6710 17 -5 24 -4 24 -4 24 0"], [5, "4976 6659 8 20 -3 24 1 24 8 22 21 11 24 2 24 1 24 -2 24 -6 6 -21 -1 -23"], [5, "5222 6752 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "433 7089 9 26 9 25 11 24 25 11 25 10 9 12 -25 9 -25 8 -18 18 -10 25 -10 24 -11 -13 -8 -26 -9 -26 -24 -12 -25 -11 -16 -12 25 -9 26 -10 19 -15 10 -25 10 -25 5 -12"], [13, "833 7061 5 25 -15 26 -16 24 -18 24 -11 9"], [13, "824 7123 4 29 -1 29 -2 30 -3 29 2 13"], [13, "906 7048 25 17"], [13, "876 7088 29 1 29 -6 31 -2"], [13, "879 7111 16 35"], [13, "897 7114 27 -2 26 6 -11 13"], [13, "897 7147 28 -7 20 2"], [13, "858 7158 -3 27 -4 16"], [13, "869 7172 29 -5 30 -5 29 -3 26 6 -16 19"], [13, "874 7190 29 -1 29 -5 27 3"], [13, "917 7197 7 25 -1 29 -15 15 -19 -10"], [13, "1084 7111 29 -2 39 -8"], [13, "1076 7141 7 28 17 6 28 -10 9 -6"], [13, "1142 7125 6 26 -4 22"], [13, "1105 7054 12 20 1 30 -1 30 -1 29 -2 29 5 24 25 -16 11 -8"], [13, "1164 7078 29 -3 29 -5 29 -4 20 3"], [13, "1199 7083 -4 33"], [13, "1171 7116 9 27 0 30 -4 40"], [13, "1186 7116 29 -5 28 -2 4 27 1 30 1 30 -1 15"], [13, "1196 7137 12 22 -2 29 -6 29 -14 26 -24 17 -21 7"], [13, "1219 7220 23 19 16 25"], [13, "1436 7046 3 22 -19 30"], [13, "1395 7099 10 26 -1 30 -2 30 -2 29 -1 30"], [13, "1408 7100 28 -1 29 -7 26 0 4 23 0 29 1 30 0 30 -1 29 -23 1"], [13, "1407 7151 28 -8 29 -1"], [13, "1406 7193 28 -6 30 0"], [13, "1401 7233 27 -6 30 -3 19 3"], [13, "1639 7100 29 -1 37 -6"], [13, "1608 7147 29 1 29 -7 30 -5 10 1"], [13, "1675 7148 -16 23 -13 26 19 3 37 -11"], [13, "1693 7166 18 23 3 11"], [13, "1714 7141 28 -2 29 -8 27 -3 4 24 -3 29 -5 29 -12 27 -25 -7 -10 -7"], [13, "1750 7060 10 24 -3 30 -5 29 -7 29 -11 28 -14 26 -21 26"], [13, "1905 7137 29 -3 28 -10 22 -2"], [13, "1944 7061 13 18 0 30 -1 29 0 30 1 30 1 30 -3 27 -31 -13"], [13, "1887 7210 26 -5 23 -18 25 -17 19 -13"], [13, "2024 7069 26 14 7 10"], [13, "2005 7131 29 -1 29 -7 29 -4"], [13, "2004 7170 15 28"], [13, "2063 7148 7 22 -10 28 -11 21"], [13, "1977 7235 29 0 29 -5 29 -4 30 -3 27 5"], [13, "2216 7086 27 2 30 -4 29 -4 30 -3 22 2"], [13, "2273 7039 8 23 -6 29 -9 25"], [13, "2231 7121 10 21 -1 30 -1 30 4 33"], [13, "2247 7125 29 0 29 -6 16 14 -4 29 -3 30 -8 37"], [13, "2248 7157 27 -7 16 1"], [13, "2248 7183 27 -8 14 1"], [13, "2246 7209 27 -7 17 1"], [13, "2173 7239 28 4 30 -3 29 -3 30 -1 30 -2 29 -1 27 8"], [5, "831 7449 24 1 24 -5 23 -4 18 -2"], [5, "827 7476 12 19 4 24 5 18"], [5, "842 7481 19 0 23 -6 24 -3 9 18 -6 23 -3 20"], [5, "855 7505 24 -5 19 -1"], [5, "868 7480 8 19 -3 24"], [5, "849 7538 23 -6 25 -6"], [5, "802 7516 12 20 -1 24 11 13 23 -6 24 -6 24 -4 24 -2 11 -5"], [5, "935 7507 9 18 -2 24 -2 24 -1 12"], [5, "1049 7429 1 19 -13 21 -14 20 14 8 12 -3"], [5, "1067 7466 -4 20 -16 18 -16 18 14 6 23 -7"], [5, "1014 7567 22 -3 21 -12 21 -12"], [5, "1085 7485 23 -2 24 -7 10 0"], [5, "1078 7516 24 -2 23 -6 30 -4"], [5, "1098 7429 13 17 2 24 4 24 5 24 7 23 11 21 13 20 20 10 6 -23 3 -14"], [5, "1147 7517 -4 21 -16 19 -19 14 -27 11"], [5, "1132 7431 22 20"], [5, "1266 7568 11 16 -9 18 -5 8"], [5, "1391 7422 0 21 -20 26"], [5, "1401 7440 24 -4 12 -2"], [5, "1406 7455 13 8"], [5, "1447 7410 2 21 -17 26"], [5, "1453 7439 23 -5 18 -4"], [5, "1466 7443 14 8"], [5, "1400 7474 15 9"], [5, "1447 7462 -9 24"], [5, "1350 7504 24 0 23 -5 24 -4 24 -3 24 -4 24 -3 17 0 11 3"], [5, "1387 7517 7 21 -3 24 -4 24 0 10"], [5, "1395 7517 22 -4 8 17 1 24 0 24 -9 13 -13 -7"], [5, "1399 7544 16 -4"], [5, "1397 7566 20 -5"], [5, "1445 7520 6 21 0 29"], [5, "1470 7503 12 19 0 24 2 24 -5 23 -23 -10"], [5, "1620 7447 24 16"], [5, "1603 7480 21 12 7 8"], [5, "1580 7529 24 0 24 -5 24 -3 24 -3 24 -3 24 -3 19 5"], [5, "1659 7433 13 14 -2 24 -2 25 -2 24 -7 23 -13 20 -19 15 -22 11 -10 2"], [5, "1681 7545 20 15 18 16 7 14"], [5, "1836 7571 10 16 -8 18 -4 7"], [5, "1938 7441 9 21 1 24 0 25 -1 24 -1 24 -1 24 1 10"], [5, "1954 7441 21 1 23 -4 24 -4 24 -3 18 5 1 24 0 25 0 24 1 24 2 24 -3 24 2 11"], [5, "1971 7457 10 20 2 9"], [5, "1980 7454 21 -3 20 3 -7 11"], [5, "1987 7478 21 -4 17 0"], [5, "1972 7489 6 22 -1 28"], [5, "1982 7494 23 -4 20 4 1 24 0 21"], [5, "1993 7504 8 20 -5 23 -15 18 -14 5"], [5, "2013 7541 20 19"], [5, "1951 7588 17 -5 24 -2 24 -2 24 -3 14 0"], [5, "2177 7466 24 0 24 -3 23 -6 21 -1"], [5, "2166 7492 11 20 4 18"], [5, "2179 7497 23 -7 10 14 -8 10"], [5, "2184 7524 22 -6 9 1"], [5, "2152 7557 21 1 23 -9 28 -11"], [5, "2216 7422 16 14 2 24 6 24 6 23 8 23 10 22 15 19 18 16 13 -14 5 -17"], [5, "2275 7486 0 22 -10 22 -15 20 -19 15 -15 9"], [5, "2264 7429 24 19"], [5, "2450 7421 21 14 9 12"], [5, "2388 7484 23 1 24 -4 24 -4 24 -3 24 -2 24 -2 21 5"], [5, "2464 7505 24 5 15 13 -6 24 -7 23 -13 19 -21 -11 -10 -5"], [5, "2456 7487 1 19 -12 21 -14 20 -16 17 -20 14 -13 7"], [5, "2595 7493 24 -1 24 -6 14 -1"], [5, "2632 7436 10 15 -1 24 -1 24 -3 24 -2 24 -3 24 -3 24 0 10"], [5, "2631 7497 -6 23 -13 20 -14 19 -10 12"], [5, "2641 7514 15 20"], [5, "2682 7458 21 1 24 -3 27 -2"], [5, "2696 7490 24 0 28 -3"], [5, "2700 7522 23 -2 25 0"], [5, "2719 7502 5 20 -5 29"], [5, "2688 7553 23 0 24 -3 24 2"], [5, "2670 7453 8 18 -1 24 -1 24 -2 24 -2 24 -1 24 22 -5 24 -2 25 0 28 4"], [5, "2854 7572 11 17 -8 18 -5 7"], [5, "2980 7434 5 20 -11 22 -11 21 -14 20 -8 7"], [5, "2975 7484 5 23 1 25 0 24 -2 24 2 9"], [5, "3039 7422 22 13"], [5, "3013 7453 24 -1 23 -5 25 -3"], [5, "3022 7470 15 27"], [5, "3029 7471 22 -3 21 4 -8 10"], [5, "3037 7501 22 -7 16 0"], [5, "3007 7509 -1 23 -3 12"], [5, "3015 7519 24 -6 24 -5 23 -4 22 4 -13 15"], [5, "3018 7537 23 -2 23 -5 21 1"], [5, "3052 7540 7 20 1 24 -12 13 -16 -8"], [5, "3209 7452 22 20"], [5, "3299 7424 -3 18 -18 15"], [5, "3211 7494 24 0 23 -6 24 -5 12 -1"], [5, "3168 7536 23 0 24 -5 24 -4 24 -3 24 -4 24 -3 24 -2 12 5"], [5, "3241 7423 15 15 -1 24 0 24 0 24 0 24 1 24 0 24 1 32"], [5, "3461 7443 -22 3 -21 12 -20 8"], [5, "3377 7497 22 -1 24 -5 24 -4 12 0"], [5, "3427 7462 6 17 -1 24 -2 24 -2 24 -2 24 2 18"], [5, "3427 7496 -9 22 -14 19 -16 18 -10 9"], [5, "3436 7514 18 12"], [5, "3497 7437 9 16 -2 24 -2 24 0 26"], [5, "3476 7485 -7 29"], [5, "3529 7474 21 11 12 14"], [5, "3525 7506 1 20 -11 22 -14 19 -18 17 -19 14 -25 12"], [5, "3695 7422 3 18 -15 25"], [5, "3662 7461 9 21 -1 24 0 24 -1 24 0 21"], [5, "3673 7465 23 -2 24 -7 20 -2 3 21 1 24 1 25 1 24 0 24 -18 -4"], [5, "3673 7507 22 -7 24 -2"], [5, "3673 7537 23 -7 23 0"], [5, "3673 7572 22 -6 24 -3 14 2"], [5, "3867 7469 23 -2 30 -5"], [5, "3843 7507 23 -1 24 -6 30 -3"], [5, "3894 7511 -12 19 -10 22 17 1 27 -10"], [5, "3910 7524 17 27"], [5, "3928 7501 23 -2 23 -7 22 -3 2 21 -2 24 -4 24 -10 21 -27 -12"], [5, "3955 7435 9 20 -2 24 -4 24 -5 24 -8 23 -12 21 -15 19"], [5, "4067 7468 24 -3 23 -7 9 -1"], [5, "4050 7510 24 -2 22 -8 29 -6"], [5, "4089 7425 11 15 0 24 -1 24 -1 25 -5 23 -10 22 -17 17 -15 8"], [5, "4104 7523 18 23"], [5, "4133 7434 9 20 0 25 -3 23 0 20"], [5, "4148 7436 23 -2 22 -2 4 22 0 24 1 25 -2 19"], [5, "4155 7451 9 17 -1 24 -3 24 -7 23 -12 21 -18 16 -16 9"], [5, "4167 7517 6 22 -2 24 10 21 24 3 24 -3 6 -21 -1 -17"], [5, "4323 7447 24 -3 25 -5"], [5, "4315 7468 11 27"], [5, "4319 7468 22 -1 24 -5 -2 17"], [5, "4328 7496 22 -6 24 -2"], [5, "4341 7426 9 15 -1 25 -2 24 0 24 1 11"], [5, "4342 7492 -15 19 -27 18"], [5, "4354 7495 16 12"], [5, "4403 7423 1 20 -11 22 -11 14"], [5, "4405 7458 24 -4 21 -4"], [5, "4420 7464 0 20 -15 19 -23 11"], [5, "4389 7476 19 14 18 15 22 10 22 2"], [5, "4345 7533 24 0 23 -5 17 -1"], [5, "4372 7536 6 19 -4 27"], [5, "4386 7556 23 -6 9 0"], [5, "4338 7551 11 20 4 13"], [5, "4308 7591 24 0 24 -3 24 -3 24 -2 24 -2 19 4"], [5, "4566 7581 -9 17 -19 0 -11 -16 8 -17 19 -2 12 20"], [14, "277 2077 30 2 30 2 31 3 31 2 31 2 31 1 32 1 32 0 31 -1 32 -1 31 -1 31 -1 31 -2 30 -1 30 0 29 -1 28 0 29 1 28 0 29 0 28 -1 29 0 29 -1 29 -2 30 -2 30 -2 30 -2 30 -2 30 -1 30 -1 30 0 29 1 29 1 29 1 29 2 29 2 29 2 29 1 29 2 29 0 30 1 30 0 30 0 32 -1 31 1 32 0 32 1 32 1 32 1 31 1 32 2 31 1 30 1 30 0 30 0 30 -1 30 -2 29 -2 30 -2 30 -2 30 -2 31 -2 30 -2 31 0 31 -1 30 0 31 1 30 0 30 1 30 0 29 0 29 -1 28 0 28 -1 28 -1 28 -1 28 0 29 0 28 1 29 1 29 2 30 2 31 3 30 2 31 2 31 2 30 1 31 1 31 0 30 -1 30 0 30 -2 30 -1 29 0 30 -1 30 0 30 0 31 0 30 0 31 0 32 0 32 0 31 -1 32 -1 32 -2 32 -2 31 -2 31 -2 31 -2 30 -2 29 -1 29 0 29 1 29 1 28 1 29 2 29 2 29 1 29 1 30 1 30 1 30 0 30 0 30 0 30 0 30 0 29 1 29 1 29 1 29 2 28 2 29 1 28 2 29 1 29 0 29 -1 30 -1 30 -1 31 -2 31 -2 32 -3 32 -1 31 -2 32 -1 32 -1 31 0 31 0 31 0 30 1 30 0 30 -1 30 0 30 -1 30 -1 30 -1 30 -1 31 -1 31 0 31 0 31 1 31 1 31 2 30 2 31 3 30 2 29 2 29 2 29 1 28 1 28 0 28 -1 28 -1 28 0 28 -1 29 -1 29 0 30 0 30 1 30 0 31 1 30 0 31 0 30 0 31 -1 30 -2 29 -2 30 -2 30 -3 29 3 29 3 27 11 26 13 23 20 21 21 17 27 15 28 9 30 7 31 4 31 2 31 2 30 1 30 2 30 0 30 1 30 0 30 -1 31 -1 31 -1 31 -1 32 -1 32 -1 32 -1 31 0 32 0 31 0 30 0 30 0 29 0 28 0 28 0 28 -1 28 0 29 -2 28 -1 29 -2 30 -1 30 -2 30 -2 30 -1 30 -1 30 -1 29 0 30 0 28 1 29 1 29 2 28 1 29 2 30 2 30 1 31 1 32 1 32 0 32 0 32 0 32 0 32 0 32 0 31 0 30 1 30 0 30 1 29 2 30 1 30 1 29 1 31 1 30 1 31 0 31 0 30 0 31 -1 30 -2 29 -2 29 -2 28 -1 28 -2 28 -2 27 -1 28 -1 28 -1 29 0 29 0 30 0 30 0 31 1 31 0 31 0 31 0 31 0 31 -1 30 -1 30 -1 29 0 30 -1 30 0 30 0 31 0 31 1 32 1 32 1 32 2 32 2 32 2 32 2 31 2 30 2 30 1 29 0 28 1 28 -1 29 0 28 -1 29 -1 29 0 29 -1 30 -1 30 0 30 0 30 0 30 0 29 1 29 0 29 0 29 0 28 0 28 -1 29 -1 29 -2 29 -1 31 -2 31 -2 31 -2 32 -2 32 -1 32 -1 33 0 31 0 32 0 30 1 31 1 30 1 29 2 30 1 30 1 30 1 30 1 31 0 31 0 31 0 31 0 31 0 30 0 30 0 29 1 29 1 28 1 28 1 27 2 28 1 28 2 28 1 29 1 29 1 30 0 30 0 31 -1 31 -1 31 -2 31 -1 30 -2 30 -2 30 -2 29 -1 30 -1 30 -1 29 0 31 0 31 0 31 0 32 0 32 0 33 0 32 0 32 -1 31 -1 31 -1 30 -5 30 -6 28 -13 26 -15 25 -20 21 -21 20 -25 15 -25 13 -28 8 -28 4 -28 3 -27 0 -28 0 -29 -1 -28 -1 -29 -1 -29 -1 -29 -2 -30 -2 -31 -2 -30 -2 -30 -1 -31 0 -30 0 -31 1 -30 2 -30 2 -29 2 -30 2 -29 1 -30 2 -29 1 -30 1 -30 0 -31 0 -31 0 -31 -1 -32 0 -32 1 -32 1 -32 1 -32 1 -32 1 -31 1 -31 1 -30 1 -30 0 -29 -1 -30 -1 -29 -2 -29 -2 -28 -3 -30 -2 -29 -2 -29 -2 -30 -1 -30 -1 -30 0 -30 1 -31 0 -30 1 -29 0 -30 1 -29 0 -29 -1 -28 0 -29 -1 -28 -1 -28 0 -29 0 -28 0 -29 1 -29 2 -30 2 -31 2 -30 3 -32 2 -31 2 -32 1 -31 1 -32 1 -31 -1 -31 -1 -31 -1 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 0 -31 0 -31 0 -31 0 -31 0 -31 -1 -31 -2 -32 -2 -31 -2 -30 -2 -31 -2 -30 -1 -29 -2 -29 0 -29 0 -28 1 -28 2 -28 1 -28 2 -28 2 -29 2 -29 1 -29 0 -30 1 -30 0 -30 0 -31 0 -30 0 -30 0 -30 1 -30 1 -30 1 -29 2 -29 2 -30 1 -29 1 -29 1 -30 -1 -30 0 -30 -2 -31 -2 -31 -2 -32 -2 -31 -2 -32 -2 -32 -2 -32 -1 -32 0 -32 0 -31 0 -30 1 -31 0 -30 0 -29 0 -29 -1 -30 0 -29 -1 -29 -1 -30 -1 -29 0 -30 0 -30 0 -31 1 -30 2 -30 2 -31 3 -30 2 -29 2 -29 2 -29 2 -29 0 -28 0 -28 0 -28 -1 -28 0 -29 -1 -28 -1 -29 -1 -30 0 -30 0 -30 0 -31 1 -31 0 -31 0 -32 0 -31 -1 -31 -1 -31 -2 -31 -2 -30 -2 -30 -3 -30 -2 -30 -1 -30 -1 -30 -1 -30 1 -31 1 -31 1 -31 1 -31 2 -32 1 -31 2 -32 1 -31 0 -31 0 -31 0 -30 0 -30 0 -29 -2 -29 -4 -26 -8 -25 -12 -23 -15 -20 -19 -17 -21 -13 -26 -10 -26 -4 -29 -4 -30 0 -30 0 -32 0 -32 0 -32 0 -32 0 -32 0 -31 1 -32 0 -30 1 -31 2 -30 1 -30 1 -29 0 -30 1 -30 0 -31 -1 -31 -1 -31 -1 -31 -2 -31 -2 -31 -2 -31 -2 -30 -1 -29 -2 -29 -1 -28 -1 -28 -1 -28 0 -27 0 -28 1 -28 0 -29 1 -29 0 -30 1 -31 0 -30 -1 -31 0 -30 0 -31 -1 -30 -1 -30 0 -29 0 -30 0 -29 1 -30 1 -30 1 -30 2 -31 1 -31 3 -32 2 -32 1 -33 2 -32 1 -32 1 -32 1 -31 -1 -30 0 -30 -1 -29 -1 -29 -1 -29 -1 -28 -1 -29 0 -30 -1 -29 0 -30 0 -30 0 -30 0 -30 0 -30 0 -30 0 -29 0 -29 -1 -28 -1 -28 -2 -28 -1 -28 -2 -28 -2 -29 -2 -29 -1 -31 -1 -30 -1 -32 0 -31 0 -32 1 -32 1 -32 2 -31 1 -31 2 -31 1 -30 1 -30 1 -30 1 -30 1 -30 0 -30 0 -31 0 -32 0 -31 0 -32 0 -31 0 -31 1 -31 1 -30 1 -29 2 -29 1 -28 1 -28 1 -27 1 -28 1 -28 -1 -29 0 -28 -1 -30 -2 -30 -1 -30 -2 -30 -2 -31 -2 -30 -2 -30 -1 -30 -1 -29 -1 -30 0 -29 0 -29 0 -29 1 -30 0 -31 0 -31 0 -31 0 -32 0 -33 -1 -32 -1 -32 -1 -32 -1 -32 0 -31 -1 -30 0 -30 1 -29 0 -29 2 -29 1 -29 2 -30 2 -29 2 -30 2 -30 2 -31 1 -30 1 -30 1 -30 0 -29 0 -29 0 -29 -1 -28 -1 -27 0 -28 -1 -28 -1 -28 0 -29 0 -30 0 -30 1 -31 0 -31 0 -31 1 -32 -1 -32 0 -31 -1 -31 -1 -31 -1 -30 -2 -30 -2 -30 -2 -30 -2 -30 -1 -31 -2 -30 -1 -32 0 -31 2 -32 5 -31 9 -30 15 -28 18 -26 22 -21 24 -18 28 -13 28 -10 30 -3 30 -2 30 1 30 0 30 0 8 0"], [9, "470 8503 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "400 8581 -23 -21 -22 -22 -19 -24 -16 -26 0 -30 28 -2 24 18 7 -16 -1 -31 -1 -32 4 -29 28 -5 11 27 1 30 1 30 -1 -31 -2 -31 1 -30 24 -14 17 22 0 30 1 30 1 12 -1 -31 15 -24 26 11 3 30 1 31 2 31 -2 31 -8 30 -15 26 -25 17 -30 -2 -27 -8"], [11, "720 8619 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "865 8357 39 3 39 -6 39 -5 29 -1"], [3, "860 8412 19 31 6 39 9 32"], [3, "881 8417 30 1 40 -7 39 -3 15 29 -9 39 -6 34"], [3, "901 8460 39 -6 31 -1"], [3, "931 8421 11 32 -5 41"], [3, "898 8511 37 -9 42 -7"], [3, "821 8479 18 34 -1 39 16 24 39 -10 39 -7 39 -6 40 -3 20 -6"], [3, "1035 8462 15 30 -4 39 -4 40 -2 21"], [3, "1197 8383 38 1 40 -4 39 -5 40 -3 39 -2 46 8"], [3, "1299 8317 1 36 -16 36 -19 35 -23 33 -27 29 -31 24 -13 7"], [3, "1259 8450 -2 39 -7 51"], [3, "1266 8448 29 2 39 -5 40 -5 14 28 -4 40 -22 12 -19 -12"], [3, "1305 8401 13 20 -1 39 -3 40 -2 39 -3 40 -2 36"], [3, "1589 8564 18 26 -13 30 -9 12"], [3, "1788 8329 2 31 -19 34 -21 34 29 8 17 -5"], [3, "1817 8399 -6 33 -25 31 -18 32 37 -8 19 -6"], [3, "1735 8549 36 -3 35 -18 27 -13"], [3, "1920 8343 -7 27 -30 26 -18 11"], [3, "1851 8405 15 33 -1 39 -4 40 14 18 34 -26"], [3, "1876 8455 39 -5 37 -14 14 -1"], [3, "1896 8396 17 31 7 38 12 38 19 34 30 27 20 -24 6 -35"], [3, "2138 8364 38 -5 26 13 -22 37"], [3, "2144 8431 36 -13 16 1"], [3, "2124 8408 8 35 2 33 38 -8 18 25 -7 39 -12 38 -28 13 -26 -18"], [3, "2322 8359 -7 32 -41 32"], [3, "2218 8466 39 -1 38 -8 39 -5 41 4"], [3, "2242 8341 16 25 0 40 0 39 -1 40 -2 39 -4 40 14 19 37 -31"], [3, "2269 8468 25 28 26 30 30 26 45 8"], [3, "2554 8407 38 -3 38 -10 33 -5"], [3, "2536 8327 12 27 -4 40 -4 39 -3 40 27 -3 38 -11 39 -8 39 0 8 31 -5 39 -6 39 -19 32 -40 -23"], [3, "2474 8535 38 -1 39 -9 39 -8 39 -6 25 6"], [3, "2885 8311 37 31"], [3, "2823 8407 39 -1 37 -12 3 27 -21 33 -23 33 -28 28 -20 16"], [3, "2885 8461 6 39 0 40 0 42"], [3, "2912 8452 23 24"], [3, "2946 8336 12 35 2 40 -1 39 2 21"], [3, "2962 8341 36 -4 38 -5 6 36 3 40 2 39 -1 23"], [3, "2984 8377 15 29 -2 40 -7 38 -14 37 -25 30 -32 18"], [3, "3003 8464 11 36 -1 40 20 29 40 3 38 -7 7 -36 0 -22"], [3, "3234 8338 13 35 -1 40 -2 40 -3 39 -6 39 -3 51"], [3, "3254 8348 37 0 39 -5 40 -4 39 -4 25 11 -1 40 -1 39 0 39 1 40 1 40 -5 36 2 21"], [3, "3314 8363 -6 34 -26 30 -18 15"], [3, "3318 8401 39 -9 2 23 -22 32 -31 25 -49 17"], [3, "3304 8424 30 23 33 22 37 11 15 -1"], [3, "3323 8473 24 20"], [3, "3312 8509 33 35"], [3, "3247 8581 25 -7 39 -2 39 -2 40 -1 24 5"], [12, "329 8919 27 -1 28 0 27 -1 27 -1 27 -1 27 -1 27 -1 11 16 1 26 0 27 1 27 0 27 1 27 0 27 -3 23 -28 1 -27 1 -27 2 -27 1 -27 2 -27 2 -27 1 -7 -19 -1 -27 -1 -26 -2 -27 -1 -27 -1 -27 -1 -28 -1 -18"], [12, "332 8998 26 -1 27 0 26 -1 27 -2 27 -1 26 -1 27 -1 11 0"], [12, "332 9060 26 -1 27 -1 27 -1 27 -1 27 -1 27 -1 27 -1 11 -1"], [12, "402 8917 1 28 1 26 0 27 1 27 0 27 1 27 0 27 1 11"], [13, "856 8896 -2 26 -17 23 -22 21 -14 8"], [13, "806 8919 24 16 19 23 7 29 2 29 -2 30 -9 28 -24 -1 -11 -6"], [13, "847 8969 -9 28 -18 23 -21 22 -11 9"], [13, "875 8966 14 23 8 34"], [13, "887 8962 28 -1 29 -8 28 1 -11 30"], [13, "901 9014 24 -9 29 -6 24 0"], [13, "915 8904 14 15 0 30 0 29 0 30 -1 30 -4 13"], [13, "875 9063 27 2 28 -9 35 -9"], [13, "955 9020 19 23 10 26"], [13, "1151 8889 27 14 9 8"], [13, "1110 8956 29 1 29 -5 29 -6 38 -4"], [13, "1120 8984 18 24 3 13"], [13, "1192 8972 7 23 -11 27 -17 28"], [13, "1063 9064 28 4 29 -6 30 -5 29 -2 30 -1 29 1 37 12"], [13, "1390 8888 4 24 -14 26 -14 26 18 9 16 -5"], [13, "1414 8933 -3 26 -17 24 -15 25 27 -4 17 -6"], [13, "1359 9058 27 -4 25 -15 22 -12"], [13, "1494 8892 -3 20 -22 21 -15 10"], [13, "1438 8941 13 24 1 29 0 30 8 18 28 -24"], [13, "1462 8981 29 -6 27 -12 13 -1"], [13, "1477 8933 15 22 6 29 10 28 15 26 22 20 18 -10 4 -34"], [13, "1641 8921 29 -5 16 11 -13 24"], [13, "1647 8973 36 -10"], [13, "1634 8961 7 26 6 21 29 -6 9 22 -3 30 -9 28 -24 -3 -10 -6"], [13, "1771 8915 -3 24 -27 23"], [13, "1702 8997 29 -3 29 -7 29 -6 25 3"], [13, "1713 8904 13 18 3 30 2 30 2 29 0 30 0 30 19 -2 17 -17"], [13, "1740 8992 20 20 21 21 24 16 30 4"], [13, "1969 8946 28 0 29 -6 23 -2"], [13, "1967 8887 6 21 -6 29 -7 29 -5 30 23 -4 30 -5 29 -3 29 2 -5 30 -8 28 -9 28 -21 12 -20 -16"], [13, "1898 9036 29 2 30 -5 29 -4 30 -2 15 6"], [13, "2193 8886 23 24"], [13, "2175 8936 20 19"], [13, "2195 9053 -2 -26 13 -27 18 -36"], [13, "2244 8884 -5 26 -5 20"], [13, "2254 8901 28 -6 29 -3 30 -1 -8 30"], [13, "2268 8915 -7 25 -15 12"], [13, "2306 8925 25 22"], [13, "2236 8984 29 -1 30 -3 29 -3 38 5"], [13, "2281 8951 8 25 0 30 -2 30 -2 30 3 21"], [13, "2285 8993 -17 24 -21 21 -33 20"], [13, "2300 8991 17 24 20 22 24 17 31 8"], [13, "2532 8866 -3 24 -20 22 -21 21 -12 7"], [13, "2527 8908 29 -4 16 10 -18 24 -11 12"], [13, "2492 8963 27 -1 29 -8 29 -8 20 12 -16 32"], [13, "2532 8959 6 27 -7 11"], [13, "2491 9013 20 -6 29 -6 29 -6 28 0"], [13, "2474 8953 10 25 -3 30 2 30 10 27 27 11 30 2 29 0 30 -4 29 -8 3 -29 -1 -25"], [13, "2772 8917 27 -10 16 14 -9 10"], [13, "2770 8942 29 -7 19 1"], [13, "2759 8909 5 26 -6 29 -11 28 -22 28"], [13, "2762 8969 7 28 3 18"], [13, "2772 8973 27 -6 1 26"], [13, "2775 9004 27 -9 13 1"], [13, "2860 8884 22 16"], [13, "2837 8918 30 -3 36 -7"], [13, "2843 8926 11 15"], [13, "2881 8913 -3 25 -7 9"], [13, "2828 8958 29 -1 29 -5 37 -3"], [13, "2838 8985 29 -2 29 -5 23 2"], [13, "2861 8959 8 24 -2 32"], [13, "2794 9043 29 1 29 -6 21 0"], [13, "2815 9014 10 24 -2 29 -5 11"], [13, "2743 9085 28 2 30 -4 29 -2 30 -2 30 -1 21 6"], [13, "3028 8881 3 24 -14 26 -15 26 18 8 16 -5"], [13, "3055 8929 -4 26 -17 24 -15 24 26 -3 18 -7"], [13, "2992 9050 27 -4 25 -15 22 -13"], [13, "3135 8883 -4 21 -21 20 -15 10"], [13, "3077 8929 12 24 0 30 -2 30 10 16 26 -23"], [13, "3102 8971 29 -6 28 -12 12 -1"], [13, "3115 8925 13 22 5 29 10 28 14 26 23 19 15 -17 4 -28"], [6, "3449 8835 25 -1 25 -1 25 -1 25 0 26 0 25 0 25 2 24 8 21 14 17 20 12 23 4 26 1 25 1 26 0 25 0 25 0 25 -3 25 -9 23 -15 20 -20 15 -24 10 -26 3 -26 1 -26 1 -26 1 -26 1 -26 1 -25 1 -25 -2 -24 -8 -20 -14 -16 -19 -9 -23 -4 -25 1 -26 0 -26 0 -26 0 -26 0 -26 3 -25 10 -24 15 -20 20 -15 23 -8 24 -4 25 -1 24 -1 25 -1 18 -1"], [7, "3476 8879 23 17"], [7, "3456 8919 26 -2 25 -6 19 -3"], [7, "3463 8933 12 15"], [7, "3508 8918 -3 24 -8 9"], [7, "3424 8967 24 -1 26 -6 26 -6 19 -2"], [7, "3440 8994 25 -3 26 -6 30 -4"], [7, "3480 8966 8 20 0 26 -2 26 -23 -7"], [7, "3458 9008 -9 32"], [7, "3493 9000 18 12"], [7, "3577 8895 -7 19 -23 12"], [7, "3531 8921 9 22 -1 26 -5 26 -8 25 -16 25"], [7, "3549 8960 22 -6 26 -6 21 1"], [7, "3571 8960 10 13 0 26 -1 27 0 26 -1 22"], [8, "3729 8828 21 -21 21 -21 8 -8"], [8, "3749 8898 28 -9 32 -11"], [5, "787 9273 24 -1 24 -6 23 -2"], [5, "822 9281 10 16 1 24 1 24 1 24 -5 21 -27 -11"], [5, "865 9256 22 -1 24 -5 23 -4 17 3"], [5, "890 9263 -1 20 -7 9"], [5, "870 9290 9 20 2 24 -1 24 0 18"], [5, "879 9295 24 -4 23 -4 9 18 1 24 2 24 0 20"], [5, "893 9309 13 16 -1 25 -2 24 -9 22 -17 17 -20 9"], [5, "923 9383 19 16 14 21"], [5, "1014 9305 24 -2 23 -8 16 -1"], [5, "1039 9246 12 11 1 24 1 24 0 25 1 24 0 24 -1 24 1 19"], [5, "1048 9305 -4 24 -11 22 -13 20 -13 17"], [5, "1058 9330 17 19"], [5, "1092 9276 18 16"], [5, "1138 9252 0 19 -15 19"], [5, "1084 9308 24 0 23 -5 24 -3"], [5, "1091 9346 24 0 23 -5 10 0"], [5, "1074 9389 24 -1 24 -3 24 -3 23 -1 10 3"], [5, "1287 9254 1 21 -14 20 -17 17 -15 8"], [5, "1245 9271 20 13 16 17 8 23 3 24 0 24 -4 24 -15 11 -19 -9"], [5, "1283 9317 -7 23 -15 19 -16 18 -11 9"], [5, "1301 9313 12 18 8 31"], [5, "1318 9309 23 0 24 -5 23 -2 1 22 -7 7"], [5, "1330 9352 18 -7 24 -5 23 0"], [5, "1337 9256 13 12 1 24 0 24 1 25 1 24 -4 18"], [5, "1307 9392 21 3 23 -7 23 -7 9 -1"], [5, "1375 9362 16 19 10 25"], [5, "1525 9247 22 10 10 7"], [5, "1497 9309 23 0 24 -6 23 -7 23 -5 9 0"], [5, "1507 9335 16 18 4 11"], [5, "1567 9316 8 18 -6 23 -12 26"], [5, "1467 9402 23 2 24 -6 23 -6 24 -4 24 -2 24 -1 24 3 11 5"], [5, "1765 9308 -7 22 -14 19 -17 17 -19 16 -24 14"], [5, "1736 9272 22 11 13 19 11 22 12 21 14 20 16 17 22 7 21 6"], [5, "1933 9299 13 17 4 24 4 24 6 24"], [5, "1947 9304 22 1 24 -4 24 -5 21 7 0 17 -6 24 -10 21"], [5, "1963 9382 20 -6 24 -4 32 1"], [5, "2164 9390 10 17 -8 18 -5 7"], [5, "2293 9270 24 0 23 -5 24 -5 18 -2"], [5, "2327 9275 5 20 -4 24 -4 23 -5 24 -6 9"], [5, "2293 9325 23 -1 24 -5 24 -5 10 14 -5 24 -9 22"], [5, "2253 9388 23 2 24 -6 23 -5 24 -3 25 -2 24 0 24 2 14 6"], [5, "2553 9238 -4 21 -17 17 -18 15 -11 6"], [5, "2540 9274 24 -2 12 8 -15 19 -11 9"], [5, "2510 9316 23 0 23 -4 24 -6 16 11 -15 26"], [5, "2544 9315 3 21 -6 9"], [5, "2508 9362 17 -4 24 -4 24 -3 23 1"], [5, "2497 9312 6 21 -3 24 -1 24 8 23 21 10 24 4 24 1 24 -2 24 -5 4 -23 1 -20"], [5, "2741 9260 22 -9 18 8 -9 13"], [5, "2740 9282 23 -6 19 0"], [5, "2727 9250 5 20 -4 24 -7 23 -12 21 -8 10"], [5, "2732 9309 8 23 3 18"], [5, "2745 9307 21 -5 11 13 -7 9"], [5, "2746 9339 22 -8 13 0"], [5, "2816 9227 20 13"], [5, "2802 9258 24 -2 24 -6 10 -1"], [5, "2801 9271 11 13"], [5, "2835 9259 0 20 -7 10"], [5, "2787 9297 24 -1 23 -5 24 -4 12 0"], [5, "2802 9323 23 -3 24 -4 24 1"], [5, "2824 9296 7 19 -1 31"], [5, "2762 9373 24 1 24 -5 21 -2"], [5, "2782 9343 10 19 0 24 -4 14"], [5, "2726 9406 24 2 24 -3 24 -3 24 -1 24 -2 28 5"], [5, "2959 9252 2 20 -11 21 -13 21 14 7 14 -4"], [5, "2979 9291 -3 21 -15 19 -13 19 21 -2 15 -5"], [5, "2928 9390 21 -3 22 -11 18 -10"], [5, "3045 9258 -3 17 -18 16 -13 7"], [5, "2999 9297 10 20 0 24 -2 24 7 14 23 -18"], [5, "3020 9327 24 -3 22 -9 11 -1"], [5, "3030 9290 10 18 4 24 8 23 11 21 17 17 14 -10 5 -26"], [5, "3194 9270 24 0 24 -5 23 -5 16 0"], [5, "3199 9324 24 -2 24 -4 23 -2 9 2"], [5, "3162 9381 22 2 24 -4 24 -4 24 -3 24 -3 24 -2 22 0 13 4"], [5, "3372 9295 24 -1 24 -7 15 -1"], [5, "3407 9230 12 17 0 24 -1 24 -1 24 -1 25 -2 24 -1 24 -1 18"], [5, "3410 9298 -7 22 -12 21 -14 20 -15 17"], [5, "3422 9322 14 14"], [5, "3476 9250 10 18 0 25 -6 30"], [5, "3447 9287 16 18"], [5, "3513 9265 -1 17 -17 19"], [5, "3444 9329 24 -2 24 -5 24 -4 6 19 -5 23 -9 16"], [5, "3442 9357 23 -1 24 -5 14 1"], [5, "3442 9391 24 0 24 -4 31 0"], [5, "3626 9255 19 17"], [5, "3606 9269 11 20 1 24 0 24 1 25 -3 24 1 15"], [5, "3664 9260 24 -3 23 -5 17 -1 2 24 2 24 2 24 2 25 2 24 1 24 -17 1 -17 -8"], [5, "3646 9303 7 22 0 24 0 16"], [5, "3658 9306 22 -8 19 3 3 24 1 24 0 16"], [5, "3660 9328 25 -6"], [5, "3657 9357 23 -7 12 -1"], [5, "3839 9259 10 21 4 19"], [5, "3848 9260 23 -2 18 7 -11 20"], [5, "3855 9296 24 -6 11 1"], [5, "3860 9297 7 20 -1 24 -5 23"], [5, "3873 9329 21 -6"], [5, "3831 9324 11 19 -2 27"], [5, "3819 9380 22 0 23 -8 23 -9 13 -7"], [5, "3919 9261 24 -1 24 -6 17 -1"], [5, "3923 9304 21 -6 24 -1 -1 21 -9 9"], [5, "3924 9337 23 -1 27 0"], [5, "3909 9258 8 21 0 24 0 24 -1 25 -2 24 12 11 24 -4 25 -2 24 3"], [5, "4080 9380 11 16 -8 18 -5 7"], [5, "4182 9256 23 -6 -1 17 0 22 8 21 -23 -4"], [5, "4168 9251 9 20 1 24 0 24 0 24 -2 24 -2 31"], [5, "4250 9279 24 -1 24 -7 17 -2"], [5, "4276 9234 6 17 -7 23 -9 22 -20 25"], [5, "4270 9304 0 25 -3 24 -4 23"], [5, "4276 9303 22 -4 7 18 1 24 1 24 -23 2"], [5, "4273 9333 18 -4"], [5, "4273 9350 18 -4"], [5, "4223 9275 13 13"], [5, "4205 9332 23 -7 1 19 5 22 -1 11"], [5, "4202 9379 23 1 23 8 23 8 23 7 24 -2 19 -5"], [5, "4403 9240 20 19"], [5, "4386 9283 18 16"], [5, "4408 9381 -3 -21 9 -23 9 -22 5 -10"], [5, "4444 9240 -3 23 -3 17"], [5, "4451 9250 22 -6 24 -4 24 -4 4 17 -7 9"], [5, "4466 9265 -4 20 -13 12"], [5, "4494 9264 23 17"], [5, "4440 9320 23 -2 24 -4 24 -4 25 -2 9 3"], [5, "4479 9289 7 20 1 25 1 24 -1 24 4 21"], [5, "4480 9321 -13 20 -16 18 -19 15 -9 5"], [5, "4494 9321 15 18 17 17 20 13 29 6"], [5, "4679 9219 -1 20 -16 19 -18 16 -8 5"], [5, "4674 9256 24 -3 12 9 -14 20 -8 8"], [5, "4649 9299 22 -1 24 -5 23 -6 16 11 -12 24"], [5, "4684 9300 5 21 -5 9"], [5, "4647 9344 17 -5 24 -4 24 -5 21 1"], [5, "4635 9291 9 20 -1 24 2 24 10 22 22 10 24 3 24 0 24 -3 24 -5 1 -24 -2 -20"], [5, "4917 9232 3 18 -17 25"], [5, "4885 9275 7 21 -1 24 -1 25 -3 24 0 24"], [5, "4899 9277 23 -1 23 -6 22 0 3 18 0 24 0 24 0 24 0 24 -19 2"], [5, "4897 9321 23 -6 24 0"], [5, "4897 9348 23 -6 25 0"], [5, "4895 9388 22 -5 24 -2 16 2"], [5, "5098 9278 24 -2 28 -4"], [5, "5075 9318 23 -1 24 -6 29 -3"], [5, "5123 9321 -13 19 -11 21 17 0 27 -9"], [5, "5139 9334 15 26"], [5, "5159 9312 23 -2 24 -7 21 -4 0 24 -3 23 -5 24 -13 18 -22 -13"], [5, "5187 9245 7 20 -3 24 -4 24 -7 23 -10 22 -13 21 -13 17"], [5, "5414 9248 -23 -3 -22 10 -29 6"], [5, "5323 9260 9 19 -1 24 -3 24 -8 23 -11 22 -17 17 -12 8"], [5, "5339 9310 23 -4 23 -7 12 11 -8 23 -11 22 -17 17 -20 13 -23 6"], [5, "5338 9327 19 14 16 18 18 17 19 15 23 4 19 1"], [5, "5593 9237 -3 20 -16 18 -24 19"], [5, "5581 9272 24 -4 9 10 -20 25"], [5, "5557 9316 22 -1 24 -6 23 -5 10 15 -10 19"], [5, "5594 9316 4 22 -5 7"], [5, "5557 9356 17 -5 24 -5 24 -4 17 0"], [5, "5545 9312 8 20 -2 24 2 25 12 20 23 7 24 1 25 0 24 -5 14 -14 -1 -30"], [5, "5791 9403 -9 17 -19 1 -11 -16 8 -18 18 -2 13 20"], [12, "386 9743 -27 1 -27 1 -21 7 1 28 1 27 1 16"], [12, "464 9743 28 -1 27 -2 22 5 1 27 1 27 1 15"], [12, "322 9900 1 27 1 26 6 21 26 -1 27 -2 15 0"], [12, "542 9885 2 28 1 28 -4 22 -27 1 -27 2 -15 2"], [13, "832 9727 1 26 -14 26 -15 26 33 -1"], [13, "852 9770 -4 25 -18 24 -15 23 25 -2 15 -7"], [13, "792 9891 27 -5 25 -16 15 -9"], [13, "906 9719 28 20"], [13, "882 9759 -5 28 -2 10"], [13, "890 9764 26 -2 29 -6 28 1 -13 26"], [13, "891 9796 -3 26 -24 30"], [13, "887 9838 4 29 -1 29 -1 31"], [13, "915 9810 28 -3 38 -7"], [13, "943 9817 -17 22"], [13, "914 9843 8 28 -1 30 1 14"], [13, "918 9844 29 -4 26 0 2 29 -1 30 -2 22"], [13, "923 9877 36 -6"], [13, "921 9909 28 -7 14 0"], [13, "1120 9731 26 13 11 11"], [13, "1079 9801 28 -2 29 -7 29 -7 13 2"], [13, "1132 9832 27 7 -2 26 -9 28 -16 24 -29 -16"], [13, "1128 9804 0 23 -15 26 -18 24 -21 21 -12 10"], [13, "1205 9723 7 24 -8 29 -14 25 -12 16"], [13, "1200 9800 29 -6 28 -9 20 -1"], [13, "1222 9802 11 23 -7 29 -13 26 -22 20 -25 10"], [13, "1181 9836 21 19 18 23 20 22 25 15 35 6"], [13, "1381 9897 13 20 -10 22 -6 9"], [13, "1669 9745 -28 2 -27 11 -25 8"], [13, "1566 9803 29 0 29 -4 30 -3 30 -2 15 4"], [13, "1618 9763 9 20 -4 29 -6 18"], [13, "1586 9836 11 27 4 28"], [13, "1587 9836 28 3 30 -5 11 19 -12 17"], [13, "1603 9873 26 1 32 2"], [13, "1529 9738 29 27"], [13, "1492 9813 29 -6 19 9 -10 27 11 28 -2 12"], [13, "1489 9889 27 -3 30 -2 27 12 26 13 28 10 29 6 35 -5"], [13, "1849 9712 32 23"], [13, "1813 9761 23 2 30 -4 29 -5 28 -3 11 2"], [13, "1798 9757 8 26 -6 29 -8 29 -12 27 -15 25 -19 20"], [13, "1817 9826 22 32"], [13, "1848 9812 21 28"], [13, "1913 9794 4 24 -13 27 -14 26 -13 18"], [13, "1789 9900 28 3 30 -4 29 -3 30 -3 29 1 13 5"], [13, "2123 9725 28 1 29 -5 28 1 -13 29"], [13, "2113 9764 26 -1 29 -4 30 -4 10 3"], [13, "2103 9719 7 25 -6 29 -7 29 -10 28 -12 27 -17 25 -25 28"], [13, "2135 9783 16 19"], [13, "2197 9770 -6 24 -13 12"], [13, "2115 9816 29 0 29 -4 30 -5 21 2"], [13, "2092 9864 29 1 29 -5 30 -3 29 -2 30 -1 16 5"], [13, "2128 9829 9 25 -6 29 -13 26 -26 20"], [13, "2185 9819 7 25 -1 30 -2 29 1 36"], [13, "2353 9747 29 -1 30 -5 29 -3 30 -2 28 3"], [13, "2380 9721 14 23 3 14"], [13, "2443 9711 4 25 -10 23"], [13, "2371 9764 11 26 5 21"], [13, "2389 9769 25 -1 30 -4 14 17 -11 33"], [13, "2394 9793 29 -7 11 1"], [13, "2395 9808 29 -6 14 -2"], [13, "2329 9839 29 1 29 -4 30 -4 29 -3 30 -2 36 4"], [13, "2400 9816 -7 24 -20 21 -24 18 -27 11 -12 4"], [13, "2448 9833 23 18 23 19 29 7 17 2"], [13, "2384 9864 2 29 0 14"], [13, "2393 9864 27 0 30 -4 13 20 -9 23 -17 -10"], [13, "2414 9841 7 22 0 30 -1 30 -1 17"], [13, "2670 9771 28 -2 29 -8 25 -4"], [13, "2662 9713 8 20 -3 30 -4 29 -2 30 19 0 29 -9 29 -6 29 -1 8 21 -4 29 -5 29 -14 26 -32 -16"], [13, "2610 9865 29 0 29 -7 29 -6 29 -5 20 4"], [13, "2863 9804 28 -5 37 -9"], [13, "2886 9728 14 15 0 30 0 29 -1 30 -5 25"], [13, "2852 9871 26 -3 26 -14 24 -12"], [13, "2918 9821 28 -7 27 -12 27 -14 26 -14 9 20 -5 29 -13 19 -16 -8"], [13, "2976 9706 13 24 -1 30 -2 29 -2 30 -4 34"], [13, "2941 9764 7 25 -1 29 1 29 11 27 26 15 29 5 29 -2 25 -13 2 -30 0 -19"], [13, "3175 9719 10 26 1 30 -1 29 -1 30 -3 29 -1 37"], [13, "3191 9725 28 0 29 -5 30 -4 29 -4 18 9 0 30 0 30 1 29 2 30 1 30 -3 28 2 13"], [13, "3237 9735 -4 26 -19 23 -13 11"], [13, "3239 9760 29 -8 2 18 -17 25 -23 19 -35 13"], [13, "3227 9774 23 16 25 16 28 7 11 -1"], [13, "3250 9820 18 14"], [13, "3242 9840 26 26"], [13, "3189 9898 18 -5 30 -3 30 -2 29 -2 18 3"], [6, "3603 9675 25 0 25 0 25 1 25 0 25 1 24 1 24 3 23 8 19 15 16 19 9 24 3 25 -1 25 -1 25 0 25 -1 24 0 24 -3 24 -9 22 -15 19 -19 14 -23 9 -24 2 -25 0 -24 -1 -25 0 -25 0 -25 0 -25 0 -25 -2 -24 -9 -20 -14 -16 -20 -10 -23 -3 -26 0 -25 0 -26 0 -26 1 -25 0 -26 5 -25 10 -22 17 -19 21 -14 24 -8 26 -2 26 0 26 0 25 0 19 0"], [7, "3630 9714 23 18"], [7, "3607 9753 25 0 26 -5 21 -2"], [7, "3609 9762 11 16"], [7, "3658 9751 -4 24 -9 9"], [7, "3575 9799 25 0 26 -5 26 -5 23 0"], [7, "3590 9830 25 -2 26 -6 32 -2"], [7, "3633 9798 7 20 -2 26 -2 27 -24 -7"], [7, "3602 9840 -12 32"], [7, "3643 9836 18 13"], [7, "3734 9732 -9 18 -24 11"], [7, "3689 9755 8 23 -2 26 -6 26 -9 24 -18 27"], [7, "3700 9801 22 -6 26 -5 23 2"], [7, "3726 9802 10 13 -1 26 -2 27 -2 26 -1 26"], [8, "3877 9666 21 -21 22 -21 7 -8"], [8, "3897 9736 29 -9 31 -11"], [5, "783 10136 23 1 24 -4 24 -2 25 -3 24 -2 24 -2 25 5"], [5, "855 10074 10 21 -6 23 -9 22 -12 22 -13 19 -16 18 -18 16 -23 14"], [5, "834 10184 4 24 3 24 2 15"], [5, "843 10188 23 -5 23 -5 23 3 -4 24 -10 16"], [5, "852 10236 21 -5 24 -3 20 2"], [5, "1015 10113 23 4 24 -4 24 -2 24 -2 24 -2 24 -1 27 8"], [5, "1093 10115 6 21 -1 24 -1 24 -2 25 -1 24 -1 26"], [5, "1105 10151 19 12 21 19"], [5, "1306 10079 -4 20 -17 17 -24 13"], [5, "1304 10109 24 -3 16 6 -15 19 -11 10"], [5, "1269 10138 8 20 -2 24 -6 24 -11 21 -22 17"], [5, "1282 10143 22 0 21 -4 24 -4 17 8 -2 24 -1 24 -1 24 -2 25 -18 3 -11 -4"], [5, "1293 10174 23 0 30 -3"], [5, "1284 10201 23 1 24 -4 14 0"], [5, "1308 10147 7 15 -1 24 -2 24 -3 32"], [5, "1491 10086 2 21 -10 22 -12 21 18 4 9 -3"], [5, "1508 10122 -3 21 -13 20 -13 19 17 1 17 -7"], [5, "1467 10228 22 -4 20 -13 15 -10"], [5, "1559 10080 24 17"], [5, "1538 10110 -2 23 -2 9"], [5, "1546 10115 20 -1 24 -6 24 -1 -8 24"], [5, "1543 10141 -1 21 -13 20 -7 7"], [5, "1537 10182 5 23 0 24 0 28"], [5, "1567 10158 23 -3 24 -7 9 0"], [5, "1585 10168 -14 18"], [5, "1563 10183 7 22 0 24 2 14"], [5, "1568 10186 23 -4 22 -3 3 24 1 24 -2 23"], [5, "1576 10209 31 -6"], [5, "1576 10240 22 -7 13 -1"], [5, "1717 10086 21 11 8 9"], [5, "1681 10145 23 -1 24 -5 31 -3"], [5, "1726 10166 22 6 -3 22 -8 23 -15 15 -19 -12"], [5, "1719 10150 -1 19 -12 21 -16 19 -23 21"], [5, "1783 10083 6 19 -7 23 -12 21 -8 10"], [5, "1778 10146 24 -4 23 -7 14 1"], [5, "1795 10148 8 19 -6 24 -12 21 -19 14 -16 6"], [5, "1767 10174 18 16 14 19 17 18 21 11 24 5"], [5, "1923 10095 8 20 0 24 -2 24 -6 24 -9 22 -12 20"], [5, "1937 10100 23 -6 4 21 0 24 1 24 0 24 -1 25 -13 12 -15 -7"], [5, "1939 10140 17 -4"], [5, "1930 10170 21 -4"], [5, "2008 10074 24 18"], [5, "1987 10118 23 0 24 -5 23 -4 10 2"], [5, "2010 10146 -15 17 -17 18"], [5, "2039 10133 21 11 9 10"], [5, "2027 10154 6 21 -9 22 -18 16 -27 10"], [5, "1992 10172 18 15 16 18 18 16 21 10 23 2"], [5, "2167 10082 24 0 22 -6 19 -1"], [5, "2162 10103 13 22"], [5, "2174 10106 22 -8 24 -4 19 3 -8 9"], [5, "2180 10119 24 -6 23 -4 15 -1"], [5, "2191 10067 9 18 1 24 -3 15"], [5, "2138 10132 -5 30"], [5, "2147 10136 20 -1 24 -5 24 -4 23 -4 25 -3 14 10 -15 15"], [5, "2158 10147 11 23"], [5, "2170 10147 22 -7 -2 14"], [5, "2173 10167 25 -3"], [5, "2206 10139 10 21"], [5, "2217 10144 23 -7 -2 13"], [5, "2219 10156 28 -3"], [5, "2162 10177 24 1 23 -4 24 -4 11 -1"], [5, "2169 10192 24 0 23 -4 26 -3"], [5, "2181 10170 8 20 0 16"], [5, "2210 10161 6 21 -4 18"], [5, "2148 10216 23 -1 24 -5 24 -3 24 -3 18 3"], [5, "2191 10220 -18 13 -20 14 -25 11"], [5, "2187 10229 0 25 18 -2 13 -10"], [5, "2248 10216 -10 13"], [5, "2213 10215 19 15 20 14 21 10 31 2"], [5, "2413 10061 -2 20 -16 19 -18 16 -11 7"], [5, "2405 10100 3 23 -3 24 1 17"], [5, "2441 10058 18 15"], [5, "2415 10087 24 0 24 -5 22 -2"], [5, "2425 10112 23 -3 32 -3"], [5, "2421 10133 24 -2 23 -5 12 2"], [5, "2444 10094 7 20 -1 24 -4 10"], [5, "2408 10153 19 0 24 -3 24 -3 20 3"], [5, "2362 10183 24 0 24 -3 24 -3 24 -2 24 -2 25 -2 16 5"], [5, "2439 10160 5 22 0 24 -2 24 1 20"], [5, "2438 10182 -17 17 -19 16 -21 12 -13 5"], [5, "2448 10183 16 19 18 16 21 11 26 4"], [5, "2617 10139 22 -1 24 -6 23 -7 17 -2"], [5, "2600 10133 9 20 0 24 -4 23 -10 22 -21 20"], [5, "2616 10181 22 -8 11 15 -4 24 -14 9 -8 -6"], [5, "2645 10072 13 18 2 24 5 23 8 23 9 23 11 21 15 19 17 17 21 9 5 -24 1 -11"], [5, "2706 10154 2 21 -10 22 -15 19 -23 17"], [5, "2687 10082 24 15"], [5, "2944 10090 -22 3 -22 10 -22 8"], [5, "2864 10140 24 -2 24 -5 23 -4 24 -3 16 2"], [5, "2906 10105 9 16 -2 24 -5 16"], [5, "2878 10170 10 21 4 23"], [5, "2886 10167 23 1 23 -5 12 12 -10 17"], [5, "2895 10197 22 0 27 0"], [5, "2827 10088 20 13 5 8"], [5, "2803 10147 23 -5 17 4 -7 23 9 23 0 12"], [5, "2802 10219 22 -4 24 -3 23 8 23 9 23 7 24 5 23 -3 10 -4"], [5, "3101 10072 21 11 6 7"], [5, "3069 10118 19 2 23 -4 24 -4 24 -5 9 3"], [5, "3051 10114 7 21 -4 24 -5 23 -9 23 -11 21 -16 19"], [5, "3071 10174 17 18 3 8"], [5, "3103 10157 19 23"], [5, "3149 10145 5 19 -10 22 -11 22 -11 16"], [5, "3055 10235 23 2 24 -5 24 -2 24 -3 24 -1 12 5"], [5, "3316 10077 23 -1 24 -5 22 3 -11 21"], [5, "3315 10110 20 -1 24 -5 29 -2"], [5, "3304 10072 7 21 -3 24 -5 23 -7 24 -9 22 -13 20 -14 17"], [5, "3330 10120 13 15"], [5, "3375 10108 -4 19 -9 9"], [5, "3314 10149 24 -1 23 -4 24 -5 13 1"], [5, "3301 10185 23 0 24 -5 24 -3 24 -3 31 3"], [5, "3330 10155 8 20 -4 24 -10 21 -17 14"], [5, "3371 10150 6 20 1 24 0 24 3 25"], [5, "3497 10096 23 -2 24 -5 24 -3 24 -3 18 2"], [5, "3523 10078 13 19 2 10"], [5, "3571 10063 4 21 -6 16"], [5, "3517 10110 10 20 4 16"], [5, "3529 10113 21 -1 23 -5 9 16 -6 23"], [5, "3533 10129 31 -6"], [5, "3537 10145 23 -5 10 -2"], [5, "3487 10166 23 -1 24 -4 24 -4 24 -3 24 -3 24 3"], [5, "3545 10147 -6 20 -15 19 -20 14 -26 11"], [5, "3576 10159 20 13 19 14 24 4 11 1"], [5, "3531 10187 2 24 1 10"], [5, "3536 10189 22 -2 24 -4 9 18 -9 13 -11 -5"], [5, "3555 10169 7 18 0 24 1 24 0 10"], [5, "3735 10217 11 17 -8 18 -5 7"], [5, "3843 10097 6 22 1 28"], [5, "3870 10082 9 20 -1 24 -2 26"], [5, "3908 10090 24 -2 19 4 -9 22 -16 17 -25 8"], [5, "3899 10104 19 14 18 17 19 15 23 4 13 1"], [5, "3892 10139 -6 19 -18 17 28 4"], [5, "3925 10151 -10 18 -20 14 -19 14 17 3 24 -3 16 1"], [5, "3923 10179 17 22"], [5, "3902 10205 6 21 -3 24 -24 -5"], [5, "3860 10219 -17 26"], [5, "3934 10216 18 16 11 18"], [5, "4094 10077 4 20 -12 21 -14 20 -15 19 -17 16"], [5, "4097 10107 21 12 10 15"], [5, "4087 10138 19 18"], [5, "4063 10179 22 -2 23 -8 7 16 -16 24"], [5, "4081 10203 17 16 5 13"], [5, "4158 10117 22 -10 7 14 -11 22 15 17 12 20 -6 20 -27 -10"], [5, "4141 10108 10 11 0 25 0 24 0 24 0 24 0 24 0 21"], [5, "4278 10168 24 -5 30 -10"], [5, "4295 10102 12 12 0 24 1 24 0 24 -4 20"], [5, "4276 10224 22 -4 20 -12 19 -12"], [5, "4322 10180 22 -7 21 -12 21 -12 21 -13 9 13 -4 24 -8 20 -15 -7"], [5, "4372 10080 10 19 0 24 0 25 -2 24 -2 27"], [5, "4340 10132 7 20 -1 24 2 24 10 22 21 10 24 3 24 -4 19 -13 1 -24 0 -15"], [5, "4520 10090 9 22 0 24 0 24 -1 25 -3 24 -2 24 1 10"], [5, "4532 10092 22 0 24 -4 24 -3 24 -3 17 4 0 25 0 24 1 24 1 25 2 24 -1 22 1 17"], [5, "4570 10098 -3 21 -15 18 -11 11"], [5, "4577 10124 23 -6 3 13 -13 20 -18 16 -22 11 -9 2"], [5, "4569 10136 18 13 21 13 23 7 10 -1"], [5, "4580 10169 15 13"], [5, "4574 10189 22 22"], [5, "4533 10231 15 -4 24 -2 24 -2 24 -2 17 3"], [5, "4786 10121 23 -2 24 -6 18 -2"], [5, "4775 10075 5 17 -4 24 -5 24 -3 24 19 -5 23 -6 24 -4 23 1 -3 24 -5 24 -7 23 -17 9 -16 -11"], [5, "4734 10196 23 -1 24 -5 23 -4 24 -3 12 4"], [5, "4978 10123 24 -1 24 -4 24 -6 11 16 -11 23"], [5, "4951 10170 24 0 24 -5 24 -4 24 -2 24 -2 23 5 -4 24 -7 23 -17 6 -12 -6"], [5, "5015 10075 11 0 0 25 0 24 0 24 1 24 0 24 0 25 1 32"], [5, "5069 10087 21 19"], [5, "5210 10075 1 21 -14 20 -12 11"], [5, "5217 10093 24 -5 11 0"], [5, "5219 10111 13 11"], [5, "5272 10063 2 21 -13 20 -6 7"], [5, "5280 10092 23 -6 19 -2"], [5, "5276 10104 21 15"], [5, "5243 10118 -2 21 -16 18 -17 17 -20 14 -25 12"], [5, "5260 10135 16 11 19 15 21 12 24 3 13 1"], [5, "5222 10170 24 -1 23 -5 9 0"], [5, "5205 10202 19 21"], [5, "5236 10188 13 17"], [5, "5278 10182 0 20 -13 21 -6 6"], [5, "5188 10240 24 0 24 -3 24 -3 24 -2 31 4"], [5, "5446 10245 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "326 10621 28 -2 27 -1 28 -1 27 -2 28 -1 27 0 28 -1 11 0"], [12, "327 10697 27 -1 28 -1 27 -1 28 -2 27 -1 28 -2 27 -1 12 0"], [12, "335 10770 27 -1 27 -1 26 -1 27 -2 27 -1 26 0 27 -1 10 0"], [13, "807 10621 30 1 29 -4 29 -3 30 -3 30 -2 29 -2 19 6"], [13, "891 10556 10 25 -8 28 -13 27 -15 26 -18 24 -21 20 -24 18 -18 10"], [13, "865 10675 4 29 3 30 2 14"], [13, "874 10682 28 -7 29 -6 23 10 -8 29 -9 11"], [13, "879 10739 26 -7 30 -4 19 3"], [13, "1112 10551 5 24 -13 27 -15 25 -17 25 -17 18"], [13, "1111 10604 28 -9 10 0"], [13, "1086 10638 29 -5 19 -3"], [13, "1079 10683 29 -6 27 -7"], [13, "1099 10644 10 24 -1 30 7 20 22 -18"], [13, "1186 10598 29 -5 29 -8 7 23 -11 25"], [13, "1187 10626 29 -5 28 -7 30 -6 18 2"], [13, "1191 10652 29 -5 34 -4"], [13, "1189 10673 29 -6 32 -4"], [13, "1184 10698 28 -4 29 -7 28 0"], [13, "1210 10554 13 20 -1 30 0 30 1 30 0 29 0 30 0 11"], [13, "1137 10623 28 -8 -6 29 6 19 0 26 -11 27 -21 28"], [13, "1145 10705 28 8 25 15 26 15 28 8 29 -3 13 -2"], [13, "1425 10596 29 -1 28 -7 22 -3"], [13, "1413 10546 7 21 -5 30 -5 29 -3 29 24 -6 29 -7 30 -5 27 4 -4 29 -6 29 -9 28 -21 8 -19 -13"], [13, "1359 10692 28 0 29 -6 29 -5 29 -3 14 5"], [13, "1644 10578 29 -1 29 -5 30 -5 29 -3 30 -2 16 4"], [13, "1687 10548 14 23 4 20"], [13, "1757 10533 5 23 -10 29"], [13, "1752 10597 -28 2 -27 10 -14 4"], [13, "1665 10630 25 24"], [13, "1711 10617 16 19"], [13, "1773 10605 -9 22 -18 15"], [13, "1642 10678 29 -1 30 -4 29 -4 30 -3 30 -3 19 5"], [13, "1720 10652 8 22 -1 30 -1 30 3 36"], [13, "1723 10678 -18 24 -21 20 -25 16 -16 7"], [13, "1733 10676 19 23 23 19 25 15 29 4 11 2"], [13, "1943 10550 30 26"], [13, "2014 10534 0 22 -23 30"], [13, "1925 10599 16 22 9 28 4 13"], [13, "1941 10600 27 -4 29 -6 27 -6 23 12 -9 28 -5 22"], [13, "1959 10627 29 -6 28 -4"], [13, "1957 10654 28 -8 29 -5 12 -5"], [13, "1895 10700 29 -1 29 -6 29 -5 30 -4 29 -4 30 -4 26 5"], [13, "1973 10597 12 9 2 30 2 29 1 30 1 29 2 37"], [13, "2177 10622 -3 29 -4 18"], [13, "2218 10614 24 19"], [13, "2199 10551 14 19 0 30 -1 29 -1 30 -1 29 -2 30 -3 29 0 18"], [13, "2249 10614 29 -2 29 -8 28 2 -6 29 -11 17"], [13, "2233 10666 28 -1 30 -5 29 -5 29 -3 33 3"], [13, "2279 10553 13 18 -1 30 -2 30 -2 30 -4 29 -11 28 -20 21 -28 14"], [13, "2294 10674 15 25 18 24 22 20 27 9 18 3"], [13, "2456 10619 29 -3 29 -8 11 -1"], [13, "2492 10551 11 17 -2 30 -1 29 -1 30 0 29 0 30 -12 16 -24 -10"], [13, "2435 10697 23 -8 24 -19 30 -24"], [13, "2540 10576 30 -2 28 -8 17 -1"], [13, "2533 10614 30 -3 28 -9 25 5 -7 29 1 11"], [13, "2525 10644 28 -2 29 -7 29 -5 30 -3 13 3"], [13, "2534 10667 27 -4 29 -6 21 0"], [13, "2564 10541 13 7 0 30 -1 30 -1 30 0 30 -1 30 4 21"], [13, "2585 10695 26 -11 15 1"], [13, "2536 10680 1 25 -16 25 -15 15"], [13, "2542 10704 21 18 25 16 26 13 29 1 17 -3"], [13, "2761 10536 28 19"], [13, "2737 10582 28 -2 29 -7 25 -4"], [13, "2745 10602 15 17"], [13, "2797 10584 -3 26 -9 12"], [13, "2705 10643 28 -1 29 -7 28 -7 28 -3"], [13, "2722 10674 28 -4 28 -8 39 -5"], [13, "2766 10641 10 21 1 30 0 30 -28 -4"], [13, "2741 10692 -10 37"], [13, "2786 10683 22 14"], [13, "2878 10555 -7 21 -27 15"], [13, "2830 10590 11 25 0 30 -3 29 -8 29 -13 26 -7 9"], [13, "2849 10634 25 -8 29 -7 27 0"], [13, "2873 10634 12 14 1 30 1 29 0 30 1 33"], [13, "3079 10590 29 -3 29 -7 22 8 -6 29 -6 9"], [13, "3060 10619 29 -2 29 -6 29 -5 29 -4 25 2"], [13, "3083 10641 29 -3 29 -6 21 0"], [13, "3085 10668 29 -2 29 -6 21 0"], [13, "3072 10691 28 -1 30 -5 29 -5 27 2"], [13, "3108 10545 15 19 0 30 0 30 0 30 1 29 1 30 1 13"], [13, "3000 10602 28 -4 21 3 -13 26 -2 24 22 6 -8 29 -12 27 -20 22 -18 12"], [13, "3004 10689 29 6 26 14 25 14 27 14 27 11 29 7 29 -2 24 -3"], [6, "3443 10514 24 0 25 0 25 0 25 0 25 0 25 0 26 2 24 7 22 13 17 18 11 22 5 23 1 25 1 24 0 24 0 25 1 24 -3 25 -9 24 -15 20 -19 16 -23 11 -25 4 -25 1 -25 2 -24 1 -25 0 -24 1 -25 0 -24 -2 -22 -9 -20 -14 -15 -20 -9 -23 -3 -25 0 -25 0 -24 0 -25 -1 -25 0 -24 3 -24 8 -22 15 -19 19 -14 22 -8 24 -4 24 -1 24 -2 25 -2 17 -2"], [7, "3473 10553 24 18"], [7, "3446 10596 26 -1 25 -5 23 -3"], [7, "3451 10612 12 16"], [7, "3500 10602 -4 23 -9 11"], [7, "3414 10645 25 0 25 -6 26 -5 25 -2"], [7, "3431 10676 25 -3 26 -6 26 -5 9 1"], [7, "3475 10648 8 20 -1 26 -2 27 -25 -4"], [7, "3441 10689 -11 33"], [7, "3487 10682 19 13"], [7, "3579 10575 -7 18 -26 13"], [7, "3527 10600 9 23 -2 26 -5 26 -8 25 -13 23 -7 8"], [7, "3546 10646 22 -6 26 -5 25 0"], [7, "3570 10647 10 13 0 26 -2 27 -1 26 -2 29"], [8, "3729 10504 21 -21 21 -21 8 -8"], [8, "3749 10574 28 -9 32 -11"], [5, "847 10902 21 11 6 8"], [5, "805 10967 19 0 23 -6 24 -6 23 -5 24 -5 8 2"], [5, "872 10962 9 19 -4 24 -9 22 -17 18 -21 12 -23 7 -10 1"], [5, "825 10989 21 11 18 16 18 16 19 15 20 13 24 2 31 1"], [5, "1060 10906 5 20 -12 21 -13 21 -15 19 -10 10"], [5, "1051 10960 2 23 0 25 -2 24 0 31"], [5, "1093 10941 0 21 -16 20"], [5, "1099 10966 24 -2 24 -6 20 -2"], [5, "1064 11006 24 -1 24 -4 24 -3 24 -2 22 0 8 2"], [5, "1114 10908 14 15 -1 24 -1 24 0 24 1 25 0 24 0 24 1 18"], [5, "1256 10934 24 1 24 -5 23 -1"], [5, "1276 10943 1 19 -13 20 -21 23"], [5, "1276 10976 24 -5 9 12 -10 22 -12 21 -17 17 -19 15 -16 6"], [5, "1260 10996 15 16"], [5, "1334 10953 5 18 -1 24 -2 29"], [5, "1370 10914 11 18 -2 24 0 25 -1 24 0 24 -1 24 -7 16 -22 -14"], [5, "1496 10940 24 -2 24 -6 26 -7"], [5, "1503 10968 24 -4 23 -6 20 -3"], [5, "1525 10908 11 17 1 24 -5 32"], [5, "1476 10997 23 -3 24 -7 23 -5 24 -5 24 1"], [5, "1530 10994 -16 16 -16 18 -17 17 -20 14 -7 4"], [5, "1512 11024 2 23 0 24 16 0 24 -18"], [5, "1575 10989 -4 19 -15 10"], [5, "1524 11008 17 9 18 16 19 15 20 13 24 2 15 -1"], [5, "1694 10971 23 0 24 -5 24 -3 24 -4 24 -3 25 -2 14 4"], [5, "1758 10910 9 21 -6 23 -10 22 -12 22 -14 19 -17 18 -18 15 -14 8"], [5, "1740 11014 4 24 3 24 2 11"], [5, "1748 11016 23 -6 23 -6 19 7 -5 24 -8 9"], [5, "1758 11060 21 -6 23 -4 16 1"], [5, "1940 10910 5 20 -10 22 -12 21 -14 20 -17 20"], [5, "1937 10952 23 -8 10 -1"], [5, "1921 10982 23 -6 17 -4"], [5, "1912 11017 23 -5 24 -7"], [5, "1930 10987 9 20 -1 24 3 20 21 -18"], [5, "2005 10947 24 -5 23 -7 9 15 -10 25"], [5, "2002 10970 23 -4 24 -7 23 -6 19 1"], [5, "2007 10991 23 -4 30 -6"], [5, "2008 11012 24 -5 28 -5"], [5, "1999 11030 22 -4 23 -6 27 -1"], [5, "2020 10909 12 16 -1 24 0 24 0 24 1 24 0 24 0 15"], [5, "1962 10970 22 -9 -3 23 1 18 4 19 -8 23 -13 20 -8 8"], [5, "1969 11036 23 5 21 13 21 11 24 7 24 -3 14 -2"], [5, "2193 10911 26 19"], [5, "2155 10968 19 0 23 -6 23 -5 24 -6 26 -1"], [5, "2218 10966 9 20 -5 24 -11 21 -18 17 -22 10 -25 7"], [5, "2170 10990 20 12 18 16 18 17 19 14 22 11 24 1 21 0"], [5, "2388 10923 5 20 -12 21 -12 20 -15 19 -11 12"], [5, "2383 10976 2 23 0 25 -1 24 0 32"], [5, "2425 10953 1 20 -16 21"], [5, "2430 10977 24 -3 23 -7 20 -3"], [5, "2399 11021 24 -2 24 -5 23 -4 24 -3 22 -1 10 2"], [5, "2448 10916 14 14 0 24 0 25 0 24 1 24 0 24 1 25 1 19"], [5, "2630 10956 24 2 24 -4 24 -4 11 1"], [5, "2625 10976 22 22"], [5, "2700 10971 -5 18 -13 12"], [5, "2586 11016 24 1 24 -2 24 -1 24 -1 25 -1 24 -1 12 6"], [5, "2657 10921 11 14 -1 24 -2 24 -2 24 -3 24 -9 23 -17 17 -22 10 -15 4"], [5, "2669 11021 13 20 15 19 16 18 22 9 16 4"], [5, "2837 11065 11 17 -8 18 -5 7"], [5, "2939 10970 24 0 24 -4 24 -6 27 -3"], [5, "2936 10996 11 19 5 20"], [5, "2950 10999 23 -8 13 11 -9 14"], [5, "2957 11031 22 -7 10 1"], [5, "2925 11065 21 0 22 -9 23 -10 10 -4"], [5, "2986 10918 17 13 3 24 6 24 7 23 8 22 10 23 13 20 17 17 20 6 6 -24 2 -8"], [5, "3050 10983 2 22 -9 23 -14 20 -17 16 -21 15"], [5, "3035 10923 21 12 6 7"], [5, "3188 10942 23 2 24 -3 24 -4 22 -1"], [5, "3184 10974 12 19 3 24 5 23"], [5, "3202 10975 19 1 24 -4 23 -4 14 15 -6 23 -5 26"], [5, "3214 11008 24 -4 21 0"], [5, "3230 10976 7 19 -3 27"], [5, "3210 11037 24 -5 27 -5"], [5, "3163 11013 11 20 -1 25 7 17 24 -5 23 -5 24 -3 24 -2 21 -4"], [5, "3295 11006 9 18 -2 24 -3 24 -2 17"], [5, "3376 11001 24 -2 23 -8 24 -4"], [5, "3408 10926 11 13 1 25 0 24 -1 24 0 24 0 24 -2 24 1 20"], [5, "3412 11004 -6 22 -11 22 -13 20 -12 16"], [5, "3424 11014 18 13"], [5, "3527 10944 -21 6 -21 13 -7 6"], [5, "3459 10962 9 20 -2 24 -3 24 -7 23 -10 22 -10 13"], [5, "3472 11010 24 -6 23 -3 -4 24 -8 23 -14 20 -19 14 -16 5"], [5, "3470 11021 16 17 15 19 18 16 23 8 16 2"], [5, "3638 10923 25 18"], [5, "3592 10997 23 -4 23 -8 8 10 -3 24 -3 24 10 10 23 -19"], [5, "3689 10937 6 21 -5 24 -17 19"], [5, "3697 10940 23 -3 12 10 -3 24 16 15 29 -2"], [5, "3690 11007 24 -4 19 4 -5 24 -12 21 -18 16 -23 8 -9 2"], [5, "3680 11021 20 14 16 19 17 17 22 9 30 4"], [5, "3853 10934 11 20 5 19"], [5, "3858 10934 23 -1 24 -4 24 -1 24 0 0 20 -5 18"], [5, "3889 10935 7 22"], [5, "3917 10929 -3 26"], [5, "3871 10970 23 -4 24 -3 26 -4"], [5, "3844 10991 24 2 24 -3 24 -3 24 -4 23 1"], [5, "3898 10969 6 20 -6 18"], [5, "3868 11005 7 22 0 25 -3 28"], [5, "3876 11010 23 0 24 -4 11 15 -2 25 0 24 -5 9"], [5, "3882 11036 22 -6 11 0"], [5, "3880 11049 24 -5 10 0"], [5, "3880 11071 23 -5 13 0"], [5, "3830 11090 23 3 24 -3 24 -2 24 -2 24 -1 24 -1 17 7"], [5, "4044 11003 23 5 24 -4 24 -2 25 -2 24 -1 24 -2 27 8"], [5, "4317 10913 4 20 -11 21 -13 21 -15 19 -14 15"], [5, "4314 10954 23 -7 9 0"], [5, "4292 10980 24 -4 16 -2"], [5, "4284 11017 24 -4 23 -5"], [5, "4301 10988 9 20 -2 24 4 18 19 -15"], [5, "4378 10954 23 -2 24 -6 6 18 -10 21"], [5, "4374 10976 24 -3 24 -5 24 -3 16 2"], [5, "4380 10997 24 -3 28 -2"], [5, "4377 11018 24 -4 26 -2"], [5, "4375 11038 22 -2 24 -5 24 1"], [5, "4395 10912 11 17 -1 24 -1 24 0 24 0 24 0 25 0 11"], [5, "4337 10973 22 -6 -5 24 4 16 0 21 -9 22 -19 23"], [5, "4338 11035 23 7 20 14 20 13 23 8 24 -1 13 -1"], [5, "4540 10915 22 17"], [5, "4518 10952 23 -1 24 -4 20 -2"], [5, "4524 10965 12 15"], [5, "4566 10957 -3 21 -8 10"], [5, "4489 10996 23 1 24 -4 23 -5 23 -1"], [5, "4505 11024 23 -2 23 -5 32 -2"], [5, "4545 10996 7 19 -1 24 0 24 -23 -5"], [5, "4516 11035 -9 30"], [5, "4554 11031 18 12"], [5, "4637 10933 -7 17 -22 11"], [5, "4594 10961 8 21 -1 24 -3 24 -8 23 -17 28"], [5, "4606 10999 20 -5 24 -4 22 1"], [5, "4631 10999 10 12 0 24 -1 24 -1 25 0 26"], [5, "4791 10946 24 -2 23 -6 16 8 -10 29"], [5, "4773 10972 24 -1 23 -5 24 -4 24 -3 18 2"], [5, "4795 10990 23 -2 24 -5 16 0"], [5, "4792 11006 23 -1 24 -5 15 0"], [5, "4782 11028 24 -1 23 -4 24 -4 20 2"], [5, "4812 10910 12 16 -1 25 -1 24 0 24 0 24 0 30"], [5, "4727 10954 23 -3 15 3 -11 22 1 17 14 8 -6 23 -12 21 -17 17 -12 7"], [5, "4723 11025 23 5 21 12 21 12 21 11 23 9 23 5 24 -2 14 -2"], [5, "4997 11078 -10 17 -19 1 -10 -16 7 -18 19 -2 13 21"], [12, "344 11420 4 26 5 26 4 26 5 26 5 26 5 26 5 26 6 24 16 -23 15 -22 15 -22 25 -8 27 -3 26 -3 0 -12 -22 -15 -22 -15 -23 -16 -22 -15 -23 -16 -22 -16 -30 -21"], [12, "430 11556 15 23 15 22 20 31"], [13, "866 11385 26 14 7 9"], [13, "816 11459 23 0 29 -7 29 -6 29 -7 36 -3"], [13, "897 11454 12 25 -6 29 -12 27 -20 21 -27 14 -35 9"], [13, "842 11486 26 14 22 20 22 20 24 18 25 15 30 3 34 0"], [13, "1144 11382 32 20"], [13, "1100 11417 -6 27 -7 24"], [13, "1103 11436 27 -9 29 -6 29 -5 29 -5 20 12 -17 21"], [13, "1120 11462 27 -2 28 -10 16 12 -22 25"], [13, "1155 11486 14 26 3 29 -1 30 -16 15 -27 -14"], [13, "1070 11524 28 1 29 -6 30 -4 29 -4 29 -4 30 -4 21 6"], [13, "1422 11387 32 21"], [13, "1373 11425 -5 27 -6 23"], [13, "1380 11438 26 -8 30 -5 29 -5 30 -3 17 13 -15 19"], [13, "1400 11470 28 -1 28 -10 15 14 -21 23"], [13, "1439 11489 14 26 4 29 0 30 -15 15 -28 -14"], [13, "1354 11527 29 2 29 -5 29 -4 30 -3 29 -4 30 -2 21 6"], [13, "1664 11411 13 23 7 31"], [13, "1683 11415 25 -1 29 -6 17 13 -13 23"], [13, "1691 11465 26 -8 30 -5 11 2"], [13, "1620 11496 29 0 29 -4 29 -5 29 -3 30 -3 29 -2 17 5"], [13, "1693 11494 1 24 17 7 29 -6 12 21 -7 29 -15 25 -31 -17"], [13, "1972 11455 28 -2 29 -8 23 -3"], [13, "1967 11401 7 21 -5 29 -5 29 -3 30 23 -7 29 -8 29 -5 29 0 -3 29 -5 29 -8 29 -21 11 -20 -13"], [13, "1909 11552 29 -1 29 -7 29 -6 29 -4 15 4"], [13, "2188 11443 15 20"], [13, "2264 11440 -26 19"], [13, "2170 11491 28 -3 29 -7 27 -3"], [13, "2221 11393 12 17 -2 30 -2 30 -2 29 -2 30 -3 29 -2 36"], [13, "2217 11492 -10 27 -17 25 -24 24"], [13, "2230 11506 19 16"], [13, "2273 11427 30 -1 29 -6 21 -2"], [13, "2275 11460 29 -1 38 -5"], [13, "2301 11386 12 22 -2 29 -7 36"], [13, "2261 11483 30 -2 29 -5 30 -4 33 3"], [13, "2276 11500 7 27 -4 29 -8 39"], [13, "2289 11507 28 -4 20 11 0 30 2 29 -8 26 -22 -14"], [13, "2292 11534 31 -4"], [13, "2289 11559 34 -4"], [13, "2488 11402 0 26 -24 29"], [13, "2499 11426 29 -7 14 -3"], [13, "2498 11440 23 14"], [13, "2566 11387 3 25 -14 26 -10 12"], [13, "2572 11420 29 -7 25 -6"], [13, "2581 11430 23 14"], [13, "2497 11467 17 14"], [13, "2474 11481 11 23 1 30 -1 29 -2 40"], [13, "2543 11475 29 -4 29 -6 13 18 2 29 1 30 2 30 -8 25 -24 -10"], [13, "2517 11505 9 26 -1 30 1 11"], [13, "2533 11503 27 -6 19 11 1 29 -2 34"], [13, "2533 11534 25 -6"], [13, "2535 11563 30 -7"], [13, "2739 11402 26 23"], [13, "2725 11458 26 18"], [13, "2740 11577 -3 -27 13 -27 11 -25"], [13, "2865 11404 -27 4 -27 13 -12 4"], [13, "2786 11437 18 20"], [13, "2820 11429 14 17"], [13, "2875 11413 -8 21 -17 14"], [13, "2795 11471 28 -1 28 -7 8 17 -17 16"], [13, "2829 11498 17 22 5 29 -2 30 -19 16 -15 -9"], [13, "2762 11520 30 0 29 -4 29 -3 30 -3 37 5"], [13, "3084 11384 28 20"], [13, "3031 11411 -7 27 -7 20"], [13, "3042 11429 29 -6 30 -3 29 -2 30 -1 15 13 -17 15"], [13, "3069 11439 -10 24 -18 12"], [13, "3117 11436 27 26"], [13, "3087 11459 -4 23 -10 12"], [13, "3041 11493 8 26 -1 30 -2 30 1 18"], [13, "3055 11503 27 -5 29 -6 29 -5 14 14 0 30 -1 29 -3 29 -1 17"], [13, "3085 11508 -11 23 -12 9"], [13, "3090 11518 29 -3 -11 23 -23 19 -23 10"], [13, "3085 11534 25 15 17 15"], [13, "3049 11589 23 -5 30 -2 31 -2"], [6, "3446 11353 25 -1 25 0 25 -1 25 0 25 0 25 0 25 2 25 8 21 13 17 19 12 22 4 25 2 24 1 24 0 25 1 24 1 24 -3 24 -8 23 -15 20 -19 15 -24 9 -25 4 -26 1 -25 1 -26 2 -26 1 -26 1 -25 1 -26 -2 -23 -7 -21 -14 -15 -19 -10 -23 -4 -25 1 -25 0 -25 0 -26 0 -25 -1 -25 4 -25 9 -22 15 -19 19 -14 23 -8 24 -3 24 -1 24 -1 25 -1 18 -1"], [7, "3473 11393 25 17"], [7, "3454 11436 26 -2 25 -7 22 -4"], [7, "3461 11453 12 15"], [7, "3505 11435 -2 23 -8 11"], [7, "3423 11490 25 -2 26 -7 25 -6 24 -3"], [7, "3443 11517 25 -4 26 -7 34 -6"], [7, "3481 11485 9 20 1 26 0 26 -24 -3"], [7, "3459 11528 -8 33"], [7, "3500 11521 20 12"], [7, "3584 11409 -6 19 -24 14"], [7, "3534 11437 10 21 0 27 -3 26 -7 25 -17 31"], [7, "3551 11481 22 -7 26 -7 24 0"], [7, "3576 11477 11 12 2 26 0 27 1 26 1 28"], [8, "3729 11342 21 -21 21 -21 8 -8"], [8, "3749 11412 28 -9 32 -11"], [5, "842 11756 22 23"], [5, "905 11744 -2 18 -22 24"], [5, "821 11792 11 19 5 23 2 12"], [5, "838 11793 22 -2 24 -3 23 -4 19 10 -9 22 -7 20"], [5, "848 11820 24 -4 24 -2"], [5, "845 11844 24 -4 24 -3 11 -3"], [5, "787 11876 24 1 24 -4 24 -2 24 -2 24 -2 25 -1 24 5"], [5, "868 11796 9 8 0 24 -2 25 -1 24 -2 24 -2 32"], [5, "1077 11775 -1 21 -13 15"], [5, "1086 11794 23 -3 24 -6 8 0"], [5, "1106 11754 9 18 -1 24 -5 26"], [5, "1065 11827 24 -2 24 -4 24 -3 26 1"], [5, "1092 11830 0 21 -15 19 -12 9"], [5, "1110 11826 5 20 0 24 17 13 24 -3 6 -20 0 -13"], [5, "1030 11758 21 21"], [5, "1005 11821 23 -6 14 8 -8 22 9 22 -3 9"], [5, "1006 11886 23 -2 23 1 23 8 23 8 23 7 24 4 23 -4 9 -3"], [5, "1313 11749 -4 21 -17 17 -21 11"], [5, "1313 11770 24 -3 7 12 -15 19 -18 16 -19 15 -24 13"], [5, "1289 11792 15 13"], [5, "1339 11816 -16 15 -18 17 -25 16"], [5, "1327 11838 24 -5 16 7 -12 21 -15 19 -17 18 -19 14 -22 10 -21 6"], [5, "1298 11863 22 19"], [5, "1540 11785 -1 20 -13 16"], [5, "1545 11805 24 -3 23 -6 9 0"], [5, "1565 11761 9 18 -1 25 -6 26"], [5, "1523 11837 23 0 24 -4 24 -4 28 3"], [5, "1547 11841 0 21 -15 18 -13 10"], [5, "1572 11841 5 20 -1 24 17 14 24 -3 7 -19 0 -15"], [5, "1490 11764 22 21"], [5, "1466 11833 23 -6 15 7 -9 22 9 23 -3 10"], [5, "1464 11898 22 -1 24 0 23 9 22 8 23 8 24 4 24 -3 11 -3"], [5, "1717 11772 2 21 -12 21 -10 21 27 -3"], [5, "1739 11802 -3 20 -14 20 -14 19 21 0 14 -5"], [5, "1694 11900 22 -4 21 -12 15 -9"], [5, "1776 11768 24 15"], [5, "1761 11807 24 -1 23 -7 18 -3"], [5, "1773 11814 0 19 -5 18 23 -8 18 -4"], [5, "1808 11824 15 19"], [5, "1772 11863 -1 22 -13 20 -22 15"], [5, "1794 11845 6 19 0 24 4 24 21 9 24 -3 9 -19 0 -16"], [5, "1907 11848 23 4 24 -3 24 -2 24 -2 24 -2 24 -1 27 7"], [5, "2160 11748 22 22"], [5, "2121 11812 23 -4 22 -8 0 17 -2 24 -3 24 15 3 19 -15"], [5, "2199 11769 8 21 -1 24 -2 24 -5 24 -8 23 -11 21 -7 9"], [5, "2211 11774 20 1 24 -4 22 0 5 15 1 24 0 24 0 24 1 25 -2 24 -18 2 -11 -3"], [5, "2221 11804 24 -2 21 -3"], [5, "2236 11783 7 20 -4 22"], [5, "2220 11832 24 -4 29 -2"], [5, "2219 11846 8 22 3 17"], [5, "2230 11848 22 -3 1 20"], [5, "2229 11875 23 -4 9 2"], [5, "2422 11748 21 12 5 7"], [5, "2379 11776 -5 22 -6 19"], [5, "2387 11789 22 -6 24 -3 24 -2 24 -2 16 10 -14 17"], [5, "2397 11813 23 0 23 -7 13 11 -19 19"], [5, "2430 11836 11 21 3 24 -1 24 -11 13 -24 -13"], [5, "2358 11863 23 2 24 -3 24 -2 24 -2 24 -1 24 -2 19 6"], [5, "2619 11763 11 19 8 26"], [5, "2629 11766 21 -1 23 -5 16 9 -10 20"], [5, "2639 11803 21 -8 23 -4 10 2"], [5, "2583 11833 24 0 23 -5 24 -4 24 -4 24 -3 24 -2 16 4"], [5, "2646 11832 3 19 13 6 24 -6 12 16 -5 23 -11 22 -19 -6 -8 -6"], [5, "2838 11904 10 17 -8 18 -5 7"], [5, "2985 11774 21 23"], [5, "3046 11762 -2 18 -21 22"], [5, "2967 11810 11 19 5 23 2 10"], [5, "2979 11809 22 -1 24 -3 22 -3 17 11 -10 23 -5 16"], [5, "2995 11834 23 -4 24 -1"], [5, "2985 11857 24 -4 24 -2 10 -3"], [5, "2933 11884 23 2 24 -3 24 -2 24 -1 24 -1 25 -1 20 5"], [5, "3007 11810 9 9 -1 24 -1 24 -1 24 -2 24 -2 29"], [5, "3172 11782 23 -5 13 10 -9 16"], [5, "3181 11811 23 -4 8 1"], [5, "3169 11809 5 21 6 14 23 0 -1 22 -6 24 -13 18 -17 -11"], [5, "3295 11763 -22 6 -20 14 -9 7"], [5, "3228 11784 7 21 -1 24 -4 24 -7 23 -10 22 -12 17"], [5, "3248 11790 10 18 0 25 -2 24 -2 24 6 16 18 -13"], [5, "3276 11870 16 26"], [5, "3267 11803 11 21 11 22 13 20 19 14 16 6"], [5, "3406 11768 20 14 3 8"], [5, "3372 11820 24 -1 24 -6 20 -3"], [5, "3409 11836 21 8 -6 23 -8 23 -16 11 -9 -10"], [5, "3400 11826 1 20 -11 22 -15 19 -13 13"], [5, "3472 11753 2 20 -11 22 -18 25"], [5, "3466 11801 24 -3 27 -5"], [5, "3452 11834 22 -3 23 -6 22 3 -16 19"], [5, "3476 11839 6 18 -2 25 3 18"], [5, "3486 11870 25 -6"], [5, "3452 11859 0 21 -12 21 -21 21"], [5, "3459 11881 18 16 19 13 22 10 31 1"], [5, "3596 11800 24 -2 23 -7 14 -2"], [5, "3623 11755 4 21 -7 23 -9 23 -9 22 23 -3 29 -5"], [5, "3631 11816 6 21 -1 25 -1 24 -1 24 2 21"], [5, "3589 11884 22 -2 22 -10 28 -14"], [5, "3670 11805 23 -3 23 -7 17 -3"], [5, "3659 11843 24 -2 23 -6 24 -5 30 0"], [5, "3694 11753 8 19 -3 24 -4 24 -5 23 -2 24 24 -7 23 -2 -9 19 -14 25"], [5, "3686 11892 18 16 17 23"], [5, "3876 11803 23 -2 23 -6 18 -3"], [5, "3870 11755 6 17 -3 24 -3 24 -1 24 20 -6 23 -6 24 -5 22 4 -2 24 -4 23 -7 23 -17 5 -14 -9"], [5, "3829 11879 23 0 24 -6 23 -4 24 -3 11 4"], [5, "4087 11787 1 20 -13 20 -17 17 -13 8"], [5, "4107 11765 20 12 16 18 15 19 19 15 24 4 19 2"], [5, "4076 11850 23 -2 23 -6 23 -7 11 12 -2 24 -3 24 -11 21 -25 -11"], [5, "4106 11858 1 20 -12 21 -17 16 -15 10"], [5, "4321 11756 2 18 -13 20 -13 21 11 7 16 -3"], [5, "4342 11785 -4 20 -14 19 -16 18 11 8 25 -7"], [5, "4278 11897 21 -3 21 -12 23 -14"], [5, "4366 11780 8 21 -1 24 -1 24 -1 24 -4 16"], [5, "4376 11781 23 -2 21 2 -1 24 -1 24 -1 24 -1 24 -5 8"], [5, "4379 11823 24 -4"], [5, "4381 11859 23 -5"], [5, "4338 11896 24 1 24 -3 24 -1 24 -1 19 5"], [5, "4514 11774 24 -2 10 12 -9 13"], [5, "4520 11809 28 -5"], [5, "4508 11796 3 22 7 10 23 0 -2 24 -5 24 -14 19 -16 -10"], [5, "4571 11764 17 18"], [5, "4620 11753 -1 19 -18 22"], [5, "4557 11800 9 21 4 27"], [5, "4568 11804 21 -1 24 -3 23 1 -1 21 -7 25"], [5, "4579 11824 24 -4 13 0"], [5, "4577 11845 22 -5 21 -3"], [5, "4550 11868 24 0 23 -4 24 -3 24 -2 15 4"], [5, "4591 11803 10 8 -1 24 -1 24 -1 24 -1 24 -1 19"], [5, "4785 11772 22 -5 24 -4 22 -1 -10 25"], [5, "4780 11796 22 0 24 -3 31 0"], [5, "4769 11758 6 21 -4 24 -6 23 -8 23 -11 22 -14 20 -14 16"], [5, "4796 11828 24 0 23 -5 11 1"], [5, "4766 11861 23 0 24 -3 25 -2 24 -2 22 4"], [5, "4819 11863 -16 16 -16 19 17 4 24 -4 21 -1"], [5, "4840 11878 17 18 10 25"], [5, "4997 11913 -9 17 -20 0 -10 -15 8 -18 19 -2 12 20"], [12, "331 12253 0 27 -1 27 -1 27 0 27 -1 28 -1 27 -1 27 -1 36"], [12, "380 12281 27 0 27 0 27 1 27 0 27 1 3 25 -6 23 -26 -1 -27 0 -26 -1 -26 0 -24 -4 1 -27 1 -18"], [12, "380 12395 26 0 27 0 27 0 6 21 0 27 -26 0 -27 -1 -27 0 -8 -21 1 -30"], [13, "866 12267 0 25 -13 18"], [13, "876 12292 29 -5 36 -9"], [13, "898 12235 12 22 0 29 -5 30"], [13, "855 12327 29 -2 29 -6 29 -5 29 2"], [13, "886 12335 1 26 -18 23 -12 10"], [13, "909 12330 7 24 1 30 24 14 29 -7 2 -25 0 -13"], [13, "810 12244 27 24"], [13, "783 12328 28 -9 16 12 -6 27 8 34"], [13, "787 12405 28 -4 29 2 28 9 28 10 29 8 29 3 35 -9"], [13, "1078 12300 29 -4 28 -10 14 -1"], [13, "1110 12235 13 21 0 29 0 30 1 30 1 29 1 30 -12 15 -28 -10"], [13, "1067 12374 25 -11 22 -20 23 -19 8 -6"], [13, "1166 12252 29 -1 29 -8 3 19 -14 26 -19 23 -23 18 -24 9"], [13, "1165 12268 25 13 23 18 25 16 29 6 29 -1"], [13, "1173 12357 29 -3 28 -8 12 -1"], [13, "1156 12392 28 -2 29 -6 30 -6 32 1"], [13, "1197 12326 11 17 2 29 1 30 2 29 0 14"], [13, "1381 12404 14 20 -10 22 -6 9"], [13, "1539 12226 3 22 -15 26 -15 26 15 9 19 -4"], [13, "1567 12270 -2 26 -18 24 -18 23 14 10 31 -10"], [13, "1498 12402 27 -3 25 -16 26 -18"], [13, "1601 12257 11 24 1 30 1 29 1 30 -4 21"], [13, "1609 12265 29 -3 26 1 0 29 0 30 1 29 0 30 -5 11"], [13, "1620 12312 29 -6"], [13, "1621 12357 29 -5"], [13, "1570 12406 30 1 29 -3 30 -2 30 -1 24 5"], [13, "1856 12231 3 25 -15 24 -19 23 -21 21 -24 18 -22 12"], [13, "1873 12257 14 19 21 22 22 20 26 12 37 5"], [13, "1825 12329 29 0 29 -5 15 0"], [13, "1809 12363 12 23 7 29 4 18"], [13, "1828 12364 27 1 30 -5 27 4 -4 28 -10 10"], [13, "1837 12412 25 2 29 -3 23 3"], [13, "2111 12277 28 -2 29 -7 26 -4"], [13, "2107 12218 7 21 -6 29 -6 29 -5 29 19 0 28 -8 29 -5 29 -1 7 21 -6 29 -8 29 -15 25 -32 -15"], [13, "2045 12377 29 0 29 -6 30 -5 29 -5 20 5"], [13, "2344 12273 28 -2 29 -6 -1 27 -9 28 -15 25 -22 20 -28 15"], [13, "2347 12297 22 20 22 19 20 30"], [13, "2420 12286 28 1 29 -6 29 -5 29 0"], [13, "2472 12215 13 22 0 30 2 29 2 30 2 30 2 29 -6 18 -36 -13"], [13, "2424 12318 24 18 5 9"], [13, "2665 12207 28 10 10 9"], [13, "2623 12255 28 1 29 -5 30 -5 29 -5 22 2"], [13, "2710 12260 1 24 -16 25 -21 20 -28 11 -29 4 -13 -1"], [13, "2649 12278 26 13 24 18 24 17 26 14 29 6 30 -2 11 -1"], [13, "2660 12352 10 25 -7 28 -19 23 -12 7"], [13, "2716 12344 9 25 1 30 2 29 3 17"], [5, "833 12645 24 0 24 -4 24 -5 14 0"], [5, "870 12594 10 18 -2 24 -3 24 -5 19"], [5, "833 12689 24 -1 24 -5 16 6 -10 22 -13 20 -19 16 -22 10 -23 5 -9 1"], [5, "835 12702 19 13 18 16 18 17 19 13 23 7 24 1 9 1"], [5, "1022 12654 24 -3 31 -7"], [5, "1045 12597 10 17 -1 25 0 24 1 24 1 24 0 25 -24 -5"], [5, "1005 12709 20 -7 19 -14 20 -15"], [5, "1093 12635 24 -2 23 -7 11 -1"], [5, "1112 12586 11 18 0 24 -5 26"], [5, "1079 12669 23 -2 24 -5 24 -4 29 1"], [5, "1076 12700 24 -2 23 -6 24 -5 24 1"], [5, "1129 12671 10 18 0 24 0 24 -3 20 -24 -10"], [5, "1094 12711 14 14"], [5, "1234 12669 23 -4 23 -8 11 -1"], [5, "1262 12601 9 19 -1 24 0 24 0 24 0 24 0 24 -4 21 -26 -11"], [5, "1223 12721 21 -6 19 -14 26 -19"], [5, "1314 12684 24 -7"], [5, "1299 12644 9 21 1 24 -2 24 3 21 20 -15 10 -7"], [5, "1387 12650 -6 16 -22 15"], [5, "1347 12611 11 18 -3 24 -1 24 1 24 1 24 13 19 23 3 20 -9 2 -27"], [5, "1504 12593 10 20 5 26"], [5, "1513 12592 23 0 25 -3 20 6 -7 23 -3 16"], [5, "1519 12614 23 -7 15 1"], [5, "1523 12635 21 -5 19 -3"], [5, "1456 12661 23 1 24 -4 24 -4 24 -3 24 -2 24 -2 24 -2 11 4"], [5, "1495 12672 10 20 6 25"], [5, "1502 12668 23 -2 22 -1 24 -3 10 16 -12 29"], [5, "1518 12691 24 -4 17 0"], [5, "1512 12710 20 -4 24 -3 9 2"], [5, "1534 12672 7 16 -1 25 -1 24 -4 16"], [5, "1504 12732 23 1 24 -5 16 1"], [5, "1474 12765 24 0 24 -2 24 -2 24 -2 24 -1 16 4"], [5, "1710 12623 24 -3 22 -2 -1 22 -9 12"], [5, "1720 12659 22 -4 15 1"], [5, "1700 12658 10 20 -1 24 10 11 20 -14 8 -5"], [5, "1792 12583 4 20 -10 22 -13 20 -7 8"], [5, "1779 12646 24 -3 24 -6 21 -3"], [5, "1801 12648 9 19 -8 23 -14 19 -20 13 -28 8"], [5, "1762 12669 17 13 16 19 15 19 18 17 23 7 18 2"], [5, "1910 12648 23 -3 23 -8 20 -3"], [5, "1946 12582 12 12 -1 24 -1 24 0 24 -1 25 -2 24 -2 24 0 21"], [5, "1950 12645 -6 23 -12 21 -14 20 -16 18"], [5, "1958 12662 18 21"], [5, "1994 12589 18 18"], [5, "2051 12576 -4 18 -15 17"], [5, "1991 12631 24 -2 23 -6 20 -3"], [5, "1991 12666 24 -2 24 -5 16 0"], [5, "1973 12705 23 -1 24 -5 24 -4 24 -4 19 3"], [5, "2017 12641 10 9 0 24 0 24 -1 24 0 25 -1 23"], [5, "2161 12658 24 -1 23 -5 23 -7 25 -4"], [5, "2165 12691 24 -2 27 -5"], [5, "2183 12692 1 23"], [5, "2146 12732 22 1 23 -9 22 -9 14 -6"], [5, "2208 12591 12 18 5 23 8 23 7 23 10 22 12 21 16 18 19 6 6 -24 1 -10"], [5, "2250 12602 28 15"], [5, "2389 12734 11 16 -8 18 -5 7"], [5, "2527 12595 2 18 -12 21 -13 20 10 8 16 -3"], [5, "2549 12624 -3 20 -15 19 -15 19 10 8 25 -8"], [5, "2487 12737 21 -3 21 -13 22 -14"], [5, "2571 12620 8 20 0 24 -1 25 -1 24 -4 16"], [5, "2587 12624 23 -2 21 1 -1 23 -1 24 -1 24 -1 24 -5 9"], [5, "2585 12665 24 -5"], [5, "2588 12697 23 -5"], [5, "2545 12737 24 1 24 -3 24 -1 24 -2 20 5"], [5, "2787 12591 2 20 -13 20 -15 19 -17 17 -19 16 -22 14"], [5, "2799 12613 12 15 17 18 18 16 22 10 30 3"], [5, "2757 12672 24 0 24 -5 13 -1"], [5, "2743 12701 10 19 5 24 3 15"], [5, "2756 12705 22 0 24 -4 23 1 -1 22 -10 11"], [5, "2766 12741 20 0 24 -3 21 1"], [5, "2962 12583 1 21 -14 19 -18 18"], [5, "2965 12613 24 -5 0 15 -14 19"], [5, "2940 12651 8 20 1 24 -3 24 -7 23 -9 15"], [5, "2950 12651 22 -2 24 -6 8 16 2 24 1 24 1 25 -13 8 -10 -4"], [5, "2957 12677 23 -5 12 -1"], [5, "2957 12698 23 -5 13 -3"], [5, "2967 12651 7 13 1 24 1 24 1 22"], [5, "3013 12612 23 -2 24 -6 16 7 -2 24 -16 9 -9 -5"], [5, "3040 12615 -3 21 -18 21"], [5, "3028 12664 -3 19 -7 13"], [5, "3030 12683 24 -4 27 -5"], [5, "3016 12712 24 -2 23 -5 24 -4 16 3"], [5, "3047 12655 9 12 2 24 1 24 2 25 1 27"], [5, "3199 12593 2 18 -12 21 -12 21 15 5 12 -3"], [5, "3221 12622 -3 20 -15 20 -14 19 15 4 21 -7"], [5, "3163 12729 22 -3 20 -14 20 -13"], [5, "3245 12620 9 21 0 24 0 24 0 24 -3 12"], [5, "3255 12623 23 -3 20 2 -1 24 0 24 -1 24 -4 27"], [5, "3258 12661 23 -5"], [5, "3257 12692 23 -5"], [5, "3217 12727 24 0 24 -3 24 -2 24 -2 16 4"], [5, "3407 12732 11 17 -8 18 -5 7"], [5, "3502 12640 23 -1 24 -5 -1 21 -8 23 -12 21 -18 16 -23 12"], [5, "3507 12660 18 16 18 16 16 24"], [5, "3565 12653 23 1 23 -5 24 -4 24 0"], [5, "3611 12593 11 18 -1 25 1 24 1 24 2 24 1 24 -5 15 -30 -11"], [5, "3568 12675 20 15 4 7"], [5, "3780 12575 22 9 8 8"], [5, "3743 12611 22 2 24 -3 24 -3 24 -3 19 2"], [5, "3813 12611 0 20 -14 19 -18 16 -23 8 -24 2 -11 -1"], [5, "3763 12624 21 11 18 16 20 14 20 13 23 6 24 0 10 0"], [5, "3770 12685 7 21 -7 23 -16 18 -10 5"], [5, "3813 12683 7 20 -1 24 1 24 2 15"], [5, "3982 12615 2 20 -14 20 -18 17 -16 10"], [5, "4007 12589 20 13 14 19 15 19 18 17 22 7 26 3"], [5, "3965 12682 23 0 24 -5 23 -6 14 8 -2 24 -4 24 -9 23 -20 -2 -10 -5"], [5, "4000 12684 1 20 -13 21 -17 17 -19 11"], [5, "4185 12626 23 1 24 -3 24 -4 24 -2 24 -2 24 1 10 3"], [5, "4249 12583 2 21 -10 23 -11 21 -13 20 -16 19 -18 16 -12 7"], [5, "4229 12665 -1 24 -4 23 0 10"], [5, "4233 12666 17 1 24 -3 24 -3 13 14 -2 24 -9 16 -17 -11"], [5, "4256 12636 9 11 0 25 -1 24 -1 24 -1 24 -2 28"], [5, "4462 12633 23 -1 24 -5 17 -2"], [5, "4453 12585 6 17 -4 24 -4 24 -3 25 21 -6 24 -5 24 -3 21 6 -4 24 -5 23 -7 23 -19 2 -12 -8"], [5, "4409 12707 24 1 24 -5 24 -3 24 -2 10 4"], [5, "4643 12607 8 21 -1 25 -1 24 -2 24 -4 24 -3 27"], [5, "4657 12614 16 2 24 -2 24 -3 24 -3 19 5 3 12 0 24 -1 24 0 24 0 24 -1 24 -16 9 -21 -9"], [5, "4689 12630 2 22 -7 23 -11 21 -14 14"], [5, "4665 12653 14 20 13 21 5 16"], [5, "4730 12628 4 22 -6 23 -10 22 -13 20 -10 9"], [5, "4704 12657 15 19 13 20 9 23"], [5, "4846 12652 24 -1 24 -6 21 -2"], [5, "4877 12590 11 13 -1 24 -2 24 -2 24 -2 24 -2 25 -3 23 -2 24"], [5, "4879 12659 -8 21 -14 20 -15 19 -11 11"], [5, "4887 12676 17 15"], [5, "4948 12591 3 21 -12 20 -14 20 -9 9"], [5, "4945 12633 24 -5 12 10 -14 20 -15 18 -17 17 -19 16 -17 10"], [5, "4933 12650 16 12 18 16 20 13 23 7 25 2"], [5, "4921 12714 9 20 3 28"], [5, "4929 12718 22 -1 24 -4 6 18 -11 16"], [5, "4937 12757 22 -5 28 1"], [5, "5083 12623 24 -3 25 -6"], [5, "5073 12645 13 28"], [5, "5082 12643 22 -2 23 -6 0 18"], [5, "5089 12669 22 -7 25 -2"], [5, "5102 12597 9 15 0 24 -1 24 0 25 2 13"], [5, "5106 12670 -15 19 -18 15 -9 4"], [5, "5117 12675 16 11"], [5, "5168 12593 2 20 -10 22 -11 16"], [5, "5167 12630 23 -5 22 -4"], [5, "5187 12636 1 20 -14 20 -24 12"], [5, "5155 12648 19 13 19 15 22 10 24 2"], [5, "5111 12709 23 -1 24 -5 18 -2"], [5, "5139 12710 7 19 -3 28"], [5, "5151 12731 24 -7 9 0"], [5, "5103 12727 11 19 5 14"], [5, "5076 12771 23 0 24 -5 24 -3 24 -3 24 -3 22 4"], [5, "5303 12627 24 -1 28 -5"], [5, "5300 12670 24 -4 22 -3"], [5, "5320 12629 7 15 0 25 0 24 -4 12"], [5, "5290 12720 22 -1 22 -10 27 -13"], [5, "5358 12610 11 19 3 24 6 28"], [5, "5373 12612 24 -1 24 -4 24 2 0 22 -5 24 -6 24"], [5, "5386 12648 24 -4 17 0"], [5, "5381 12680 22 -6 21 -2"], [5, "5396 12617 9 12 -1 24 -1 24 0 25 -1 24 -4 11"], [5, "5366 12707 24 1 23 -5 20 0"], [5, "5336 12744 24 1 24 -3 24 -1 24 -2 23 0 12 4"], [5, "5567 12760 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [14, "289 8091 31 2 31 2 30 2 29 0 29 1 29 -1 29 -1 28 -1 29 -1 28 -1 29 -1 29 -1 30 0 29 0 30 0 30 0 30 0 30 0 30 0 30 -1 29 -2 30 -2 28 -2 29 -2 29 -2 28 -1 29 -2 29 0 30 0 29 1 31 2 30 1 32 2 31 2 32 2 32 1 32 1 31 0 32 0 31 0 31 0 31 0 30 0 30 1 29 1 30 1 30 2 30 2 30 1 30 1 31 0 30 0 31 0 31 -2 31 -2 30 -2 31 -2 30 -2 29 -2 29 -2 29 -1 28 0 28 0 28 0 28 0 28 1 29 0 28 0 29 -1 30 0 30 -1 30 -1 31 -1 30 0 31 0 31 0 30 1 31 2 30 2 30 3 30 2 29 2 30 2 29 2 30 0 31 1 30 -1 31 0 31 -1 32 -1 32 -1 32 -1 31 0 32 0 32 0 31 1 31 0 30 0 30 0 30 -1 29 -1 29 -2 28 -2 29 -2 29 -2 29 -3 29 -1 30 -1 29 -1 30 1 30 1 31 1 30 1 30 2 29 2 30 1 29 1 28 0 29 0 28 0 29 0 28 0 29 0 29 1 29 1 30 1 30 2 31 2 31 2 32 1 32 1 31 1 32 0 32 -1 31 -1 31 -2 30 -2 31 -3 30 -2 30 -1 29 -1 30 -1 30 0 31 0 30 0 31 0 31 0 31 0 31 -1 31 0 31 -2 31 -1 30 -1 30 -1 29 0 29 0 29 0 28 1 28 2 28 2 28 3 28 2 29 2 29 2 29 1 30 1 29 0 31 0 30 -1 31 0 30 -1 30 0 31 -1 30 1 29 0 30 1 29 0 30 1 29 0 30 -1 30 -1 30 -1 31 -2 31 -2 31 -3 32 -2 32 -2 32 -2 32 4 31 4 29 14 27 14 23 21 22 23 15 26 13 28 7 30 4 30 1 30 -1 30 -1 30 0 29 -1 30 0 31 0 31 0 31 1 32 0 32 0 32 -1 32 0 31 -1 32 -1 30 -2 30 -2 29 -2 29 -1 28 -2 28 -1 28 -1 29 -1 28 0 29 1 30 1 29 1 31 1 30 2 30 1 30 1 29 2 29 1 29 0 28 0 29 1 29 -1 28 0 30 0 30 0 31 1 31 0 32 1 32 1 32 2 32 1 32 2 32 1 31 1 31 0 30 1 30 -1 29 0 30 -1 29 -2 30 -2 31 -2 30 -1 31 -2 31 -2 31 -1 30 -1 30 0 30 -1 29 0 28 1 28 0 28 0 27 0 28 0 28 0 28 -1 30 0 29 -1 30 -1 31 -1 31 -1 31 0 31 0 31 1 30 0 31 2 29 1 30 2 30 2 30 2 30 2 30 2 31 1 32 1 32 1 32 0 32 0 32 -1 32 0 31 -1 31 -1 30 0 29 -1 29 0 28 0 28 1 29 0 28 0 29 1 30 0 29 0 30 -1 30 -1 30 -1 30 -2 30 -1 29 -2 29 -2 28 -2 28 -2 29 -1 28 -1 29 0 29 0 30 0 31 1 31 1 32 2 32 1 32 1 33 1 31 1 32 0 31 0 30 0 30 0 30 0 30 0 29 0 30 1 31 0 30 1 31 2 32 1 31 2 31 1 30 2 30 1 30 1 29 1 28 0 28 0 28 -1 27 -1 28 -2 28 -2 29 -6 28 -6 30 -13 27 -15 28 -20 23 -22 22 -25 17 -27 14 -28 9 -30 4 -29 2 -30 -1 -31 0 -30 0 -31 0 -31 1 -31 1 -31 2 -31 2 -31 2 -31 3 -30 2 -30 1 -30 2 -29 0 -28 0 -28 -1 -29 -1 -27 -1 -29 -2 -28 -1 -28 -1 -29 -1 -29 0 -30 0 -30 0 -30 0 -31 0 -30 0 -30 -1 -31 -1 -30 -2 -30 -1 -29 -2 -30 -2 -29 -2 -30 -1 -29 -1 -30 0 -30 1 -30 1 -31 2 -31 2 -31 2 -32 2 -32 1 -32 1 -32 1 -32 0 -31 0 -32 0 -30 0 -31 0 -29 0 -30 1 -29 1 -29 1 -29 2 -29 1 -30 1 -29 1 -30 0 -30 0 -30 -2 -30 -1 -30 -2 -30 -3 -30 -2 -30 -2 -29 -2 -29 -1 -29 -1 -28 0 -29 0 -28 0 -28 1 -28 0 -29 1 -29 0 -30 -1 -29 0 -31 -1 -31 -1 -31 0 -31 -1 -32 1 -31 0 -32 2 -31 2 -31 2 -30 3 -30 2 -31 2 -30 2 -29 1 -30 0 -30 0 -31 -1 -30 -1 -31 -1 -32 -1 -31 -1 -31 0 -32 -1 -31 0 -31 1 -31 0 -30 0 -30 0 -29 -1 -29 0 -28 -2 -29 -2 -28 -2 -28 -2 -28 -2 -29 -2 -28 -1 -30 -1 -29 0 -30 1 -30 1 -30 2 -30 1 -31 2 -30 2 -30 1 -29 1 -30 0 -29 0 -29 0 -29 0 -29 0 -30 1 -29 0 -30 1 -31 2 -31 1 -31 2 -31 2 -32 1 -32 1 -32 0 -32 -1 -32 -1 -31 -2 -31 -2 -31 -2 -30 -2 -30 -2 -29 -2 -30 -1 -29 0 -29 -1 -30 1 -30 0 -30 0 -30 0 -30 0 -30 0 -31 -1 -30 -1 -30 -1 -30 -1 -30 -1 -29 0 -29 0 -28 1 -28 2 -28 2 -28 2 -28 3 -29 2 -28 2 -29 2 -30 1 -30 0 -31 0 -30 -1 -32 0 -31 -1 -31 -1 -31 -1 -31 0 -31 0 -30 1 -30 0 -30 0 -30 -2 -30 -4 -28 -9 -27 -15 -25 -17 -22 -24 -21 -24 -15 -29 -14 -30 -6 -31 -6 -31 -2 -31 -1 -30 -1 -29 -1 -29 0 -29 0 -28 1 -29 1 -28 2 -29 1 -30 2 -30 2 -30 1 -30 1 -30 1 -30 1 -29 0 -29 0 -29 0 -28 0 -28 0 -28 0 -29 0 -28 1 -30 1 -29 1 -31 1 -31 1 -32 1 -32 1 -32 1 -32 0 -32 0 -31 -1 -31 -1 -30 -1 -30 -2 -30 -2 -30 -2 -30 -2 -30 -1 -30 -2 -31 -1 -32 -1 -31 0 -31 0 -31 0 -31 0 -30 1 -30 0 -29 1 -28 0 -28 0 -28 -1 -27 0 -28 -1 -28 -1 -29 0 -29 -1 -30 0 -30 1 -30 0 -31 1 -30 2 -31 1 -30 2 -30 3 -29 2 -30 1 -29 2 -29 1 -30 1 -30 0 -31 0 -31 0 -32 -1 -32 -1 -33 -1 -32 -1 -32 -1 -32 0 -31 -1 -31 0 -30 1 -29 0 -29 0 -29 0 -29 0 -29 0 -29 -1 -29 -1 -30 -1 -30 -2 -31 -1 -30 -2 -30 -2 -29 -2 -30 -1 -28 -1 -29 -1 -28 0 -28 1 -28 0 -28 2 -28 1 -30 1 -30 2 -30 1 -31 1 -32 1 -32 1 -31 0 -32 0 -31 0 -31 0 -31 0 -30 0 -30 0 -30 1 -30 1 -30 1 -31 1 -31 2 -31 1 -31 2 -32 1 -32 1 -31 0 -31 0 -30 -1 -30 -1 -28 -2 -29 -1 -28 -2 -28 -2 -27 -2 -28 -1 -28 -2 -29 0 -30 -1 -29 0 -30 0 -31 0 -30 0 -30 1 -30 0 -30 -1 -30 0 -29 0 -29 -1 -29 -1 -29 1 -30 3 -30 7 -29 13 -28 15 -28 22 -23 23 -23 28 -16 28 -15 32 -7 31 -6 32 -2 32 -1 32 -1 12 -1"], [9, "470 13673 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "288 13519 30 2 31 0 31 1 30 1 31 0 30 1 31 1 31 1 9 22 -1 31 0 30 -1 31 -1 30 -1 31 0 30 -1 30 -15 18 -31 -2 -30 -2 -31 -2 -31 -1 -31 -2 -32 -1 -31 -2 -27 -6 1 -30 0 -30 1 -30 1 -30 1 -30 1 -30 1 -30 2 -34"], [10, "292 13716 23 -21 23 -21 23 -21 23 12 21 22 24 14 20 -24 21 -23 21 -7 19 24 18 24 11 15"], [10, "359 13574 -1 15"], [11, "720 13789 50 2 50 2 50 2 50 2 50 1 50 1 50 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 49 -3 50 -3 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 0 50 -1 50 0 50 0 50 1 50 1 50 2 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 2 50 1 49 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -3 50 -2 50 -2 50 -3 50 -2 50 -3 50 -3 50 -2 50 -3 50 -3 50 -3 18 -1"], [3, "842 13526 15 35 2 39 1 40 -1 39 -2 39 1 49"], [3, "864 13529 37 0 39 -6 39 -4 39 -5 23 15 1 39 2 40 3 40 4 39 4 40 -2 36 2 16"], [3, "927 13547 -4 34 -25 31 -15 14"], [3, "924 13582 38 -10 3 25 -22 33 -30 25 -44 16"], [3, "914 13599 31 21 33 22 37 10 15 -1"], [3, "940 13656 25 19"], [3, "932 13685 35 35"], [3, "865 13761 24 -7 39 -3 40 -3 39 -2 22 4"], [3, "1262 13491 34 20 8 13"], [3, "1198 13588 31 1 39 -7 39 -7 39 -8 36 -4 14 3"], [3, "1300 13584 14 33 -10 38 -17 36 -29 27 -35 17 -52 11"], [3, "1221 13634 33 20 28 28 29 28 30 25 33 21 40 5 44 3"], [3, "1589 13724 17 27 -13 29 -9 13"], [3, "1775 13510 36 31"], [3, "1752 13574 30 25"], [3, "1774 13734 0 -36 18 -36 22 -42"], [3, "1890 13482 38 27"], [3, "1844 13549 38 -1 39 -9 39 -8 26 -3"], [3, "1906 13553 -24 29 -4 26 38 -11 29 -5"], [3, "1933 13569 33 38"], [3, "1846 13643 5 35 -15 36 -31 24"], [3, "1886 13640 8 35 -2 39 -1 17"], [3, "1931 13628 9 35 -1 40 19 32 39 0 18 -28 1 -21"], [3, "2227 13488 -37 3 -34 19 -38 12"], [3, "2088 13581 36 0 39 -9 39 -9 21 0"], [3, "2163 13508 10 27 -1 40 -2 39 -2 39 -4 40 2 49"], [3, "2165 13581 -16 34 -24 32 -26 29 -15 13"], [3, "2182 13600 30 33"], [3, "2243 13506 15 33 6 40"], [3, "2263 13504 34 -1 39 -4 2 34 -14 18"], [3, "2270 13573 36 -9 35 2"], [3, "2235 13606 39 2 39 -7 37 -1"], [3, "2231 13658 38 0 39 -6 33 1"], [3, "2279 13613 10 30 -3 39 -8 21"], [3, "2205 13716 36 3 40 -3 40 -3 39 -3 30 9"], [3, "2513 13510 13 36 -1 39 -2 40 -3 39 -6 39 -2 41"], [3, "2532 13512 36 1 39 -4 39 -3 40 -3 16 21 -2 39 -1 40 1 40 1 39 1 40 -3 38"], [3, "2589 13528 -7 34 -27 29 -14 11"], [3, "2592 13561 38 -8 -1 25 -24 31 -32 23 -40 12"], [3, "2576 13579 29 23 33 22 47 10"], [3, "2603 13636 22 20"], [3, "2590 13663 32 34"], [3, "2519 13731 25 -6 40 -1 39 -1 40 -1 16 6"], [3, "2931 13567 38 -3 39 -9 27 -3"], [3, "2926 13495 8 29 -9 39 -8 39 -4 39 35 -12 39 -8 39 -6 31 11 -7 38 -10 38 -15 37 -31 -2 -16 -11"], [3, "2847 13687 39 0 39 -8 39 -6 40 -3 15 6"], [3, "3245 13509 5 34 -19 35 -19 20"], [3, "3263 13545 38 -9 25 -3"], [3, "3274 13564 25 22"], [3, "3348 13485 5 34 -20 34 -11 12"], [3, "3366 13524 39 -7 38 -9"], [3, "3374 13546 35 25"], [3, "3377 13596 -37 2 -34 18 -45 15"], [3, "3250 13661 39 -2 38 -8 38 -12 23 -2"], [3, "3219 13718 39 -4 38 -10 39 -9 39 -8 38 -7 34 4"], [3, "3299 13627 17 30 -1 40 5 40 20 32 39 8 39 -1 40 -7 22 -22 -3 -44"], [3, "3621 13486 35 18 13 16"], [3, "3567 13618 37 -8 37 -14 6 24 -3 39 -3 39 8 32 42 -30"], [3, "3720 13537 39 -6 38 -12 19 23 -12 38 -11 9"], [3, "3742 13624 33 -16 45 -6"], [3, "3712 13597 14 30 -1 39 4 40 23 29 40 4 39 -3 38 -12 5 -36 0 -20"], [12, "326 14091 28 -1 28 -2 22 6 1 27 1 26 -15 14 -27 1 -27 1 -6 -23 -1 -27 -1 -24"], [12, "452 14089 27 0 27 -1 22 7 0 27 1 27 -15 13 -27 1 -27 1 -6 -24 -1 -28 0 -26"], [12, "331 14215 28 -1 27 -1 22 7 1 26 2 27 -15 14 -27 0 -27 1 -6 -23 -1 -27 -1 -25"], [12, "457 14214 26 -1 26 -1 21 7 1 26 0 27 -15 15 -28 0 -27 2 -6 -23 -1 -27 0 -25"], [13, "848 14051 1 26 -17 24 -22 21 -17 11"], [13, "792 14070 25 16 20 22 9 28 3 30 0 29 -5 29 -19 12 -23 -11"], [13, "841 14133 -9 28 -18 24 -20 22 -14 11"], [13, "867 14122 14 22 10 38"], [13, "880 14122 28 -1 29 -7 29 -2 1 27 -9 8"], [13, "898 14173 23 -8 29 -6 28 0"], [13, "906 14058 15 14 1 30 0 30 1 30 0 30 -4 21"], [13, "872 14222 27 3 29 -9 38 -9"], [13, "955 14184 19 23 13 30"], [13, "1159 14057 26 14 10 8"], [13, "1116 14125 30 2 29 -6 29 -6 34 -3"], [13, "1129 14156 19 23 3 12"], [13, "1201 14133 8 23 -10 28 -14 26"], [13, "1075 14225 29 4 29 -6 29 -4 29 -2 30 0 29 1 31 12"], [13, "1373 14054 9 26 -1 30 -2 30 -3 29 -5 29 -4 40"], [13, "1390 14054 28 1 29 -4 29 -3 30 -3 19 8 -1 30 -2 29 -1 30 0 29 1 30 -5 27 1 17"], [13, "1429 14067 -5 26 -20 22 -14 12"], [13, "1434 14095 28 -7 3 17 -18 24 -23 18 -27 12 -11 2"], [13, "1420 14112 22 17 24 17 28 8 11 -1"], [13, "1440 14152 17 15"], [13, "1432 14174 25 27"], [13, "1379 14224 19 -4 29 -2 30 -1 30 -1 19 4"], [13, "1642 14067 29 0 29 -5 34 0"], [13, "1609 14134 25 2 30 -5 29 -5 29 -5 14 2"], [13, "1656 14076 13 24 -3 29 -5 29 -12 27 -19 22 -13 7"], [13, "1700 14071 9 22 -2 29 -1 30 -2 29 -1 30 2 12"], [13, "1787 14049 -4 25 -19 22 -21 15"], [13, "1789 14112 -6 24 -21 21 -22 14"], [13, "1797 14161 -3 25 -18 24 -22 20 -25 15 -29 11"], [13, "1974 14047 -5 25 -21 21 -23 18 -9 6"], [13, "1971 14081 29 -5 22 5 -16 24 -21 21 -24 18 -27 13 -25 5"], [13, "1953 14095 26 14 23 19 24 17 27 12 30 0 15 -1"], [13, "1932 14185 27 1 30 -4 29 -4 23 2"], [13, "1983 14144 12 24 -1 30 -1 29 -17 11 -20 -8"], [13, "1945 14203 -16 25 -8 11"], [13, "2020 14200 25 17 18 22"], [13, "2239 14099 29 -1 29 -6 20 -1"], [13, "2233 14044 6 21 -6 29 -6 30 -2 29 27 -9 29 -5 30 -3 21 11 -5 29 -7 29 -12 27 -24 -5 -9 -8"], [13, "2175 14185 29 1 29 -5 30 -4 29 -1 11 5"], [13, "2461 14062 27 24"], [13, "2449 14111 24 20"], [13, "2457 14234 -1 -27 13 -26 17 -34"], [13, "2549 14037 29 21"], [13, "2512 14090 29 0 29 -6 29 -5 21 -3"], [13, "2557 14098 -18 22 -4 20 29 -7 23 -4"], [13, "2578 14104 26 30"], [13, "2516 14167 4 26 -11 27 -24 19"], [13, "2547 14165 6 26 -1 30 0 14"], [13, "2580 14151 7 26 -1 30 14 24 29 2 16 -20 0 -19"], [13, "2813 14054 -27 4 -26 15 -26 9"], [13, "2719 14128 27 -1 29 -8 29 -7 14 0"], [13, "2771 14078 9 20 1 30 1 30 0 30 -1 29 4 34"], [13, "2771 14128 -10 27 -16 25 -19 22 -9 9"], [13, "2786 14139 24 23"], [13, "2825 14071 13 24 7 30"], [13, "2838 14066 26 -2 28 -3 3 26 -9 12"], [13, "2854 14115 27 -8 25 1"], [13, "2825 14146 30 0 29 -5 26 -2"], [13, "2827 14180 29 -1 29 -6 23 1"], [13, "2862 14151 9 22 1 29 -5 15"], [13, "2811 14228 28 2 29 -3 30 -3 30 -3 20 6"], [13, "3013 14049 11 26 0 30 0 30 -2 30 -3 29 -3 30 1 16"], [13, "3031 14053 28 1 30 -4 29 -3 30 -2 22 9 1 24 0 30 0 29 1 30 2 30 0 27 -1 29"], [13, "3076 14064 -4 25 -19 23 -15 13"], [13, "3078 14093 29 -7 4 17 -17 24 -22 19 -27 13 -14 2"], [13, "3069 14109 23 17 24 17 27 10 16 0"], [13, "3092 14149 19 16"], [13, "3085 14181 27 28"], [13, "3026 14230 18 -4 30 -2 30 -1 29 -1 23 5"], [6, "3446 14003 24 0 24 -1 24 0 25 0 25 1 24 0 25 3 24 8 21 14 17 19 11 23 4 25 1 25 1 25 0 25 1 25 0 24 -3 25 -9 24 -14 20 -20 16 -23 10 -25 4 -25 2 -25 1 -24 1 -25 1 -25 1 -24 0 -24 -2 -22 -8 -20 -15 -14 -20 -9 -23 -2 -26 0 -26 1 -26 0 -26 1 -25 0 -26 3 -25 9 -23 15 -19 19 -15 23 -8 24 -3 24 -2 24 -1 24 -2 18 -1"], [7, "3486 14043 23 19"], [7, "3456 14081 25 0 26 -5 22 -2"], [7, "3459 14095 12 17"], [7, "3511 14087 -5 23 -9 10"], [7, "3423 14130 25 1 26 -4 26 -5 24 -1"], [7, "3435 14161 26 -1 26 -6 34 -2"], [7, "3480 14131 7 20 -2 26 -2 26 -25 -5"], [7, "3453 14174 -12 32"], [7, "3494 14172 18 13"], [7, "3586 14065 -9 18 -25 12"], [7, "3538 14094 8 23 -3 26 -5 26 -9 25 -14 23 -6 7"], [7, "3553 14132 22 -5 26 -4 25 1"], [7, "3575 14134 10 13 -2 26 -2 26 -2 27 -2 28"], [8, "3729 13998 21 -21 21 -21 8 -8"], [8, "3749 14068 28 -9 32 -11"], [5, "795 14434 24 -1 23 -4 24 -3"], [5, "830 14441 9 17 -1 24 -1 24 -2 24 -7 21 -25 -12"], [5, "876 14423 21 -1 24 -4 24 -3 17 3"], [5, "898 14424 -4 20 -8 9"], [5, "870 14453 8 20 0 24 -4 24 -1 18"], [5, "886 14457 23 -3 24 -4 7 18 -2 24 0 24 -2 20"], [5, "898 14473 10 17 -2 24 -5 24 -10 22 -18 15 -22 10"], [5, "917 14549 18 17 12 21"], [5, "1015 14466 23 -1 24 -6 16 -1"], [5, "1046 14409 10 12 -1 24 -2 24 -1 24 -2 24 -2 24 -4 24 -1 19"], [5, "1044 14473 -7 23 -13 21 -14 19 -14 16"], [5, "1057 14494 16 20"], [5, "1089 14438 17 17"], [5, "1143 14425 -3 19 -16 18"], [5, "1086 14476 24 1 24 -4 24 -1"], [5, "1087 14511 24 1 24 -4 9 1"], [5, "1068 14552 24 0 24 -2 24 -1 24 1 9 3"], [5, "1295 14418 -3 20 -16 19 -18 15 -12 6"], [5, "1255 14433 19 14 13 20 4 24 -1 24 -3 24 -10 22 -27 -8"], [5, "1288 14484 -10 22 -16 18 -18 16 -9 7"], [5, "1306 14477 9 19 5 28"], [5, "1318 14477 23 1 24 -4 22 2 -11 24"], [5, "1323 14515 19 -7 24 -3 18 1"], [5, "1345 14429 10 13 -2 24 -1 24 -2 25 -2 24 -5 8"], [5, "1300 14556 22 3 23 -6 28 -5"], [5, "1371 14525 14 20 6 21"], [5, "1518 14407 22 11 7 7"], [5, "1484 14464 24 1 23 -5 24 -5 31 -3"], [5, "1495 14489 14 20 3 10"], [5, "1555 14475 6 18 -10 22 -13 24"], [5, "1450 14552 23 3 23 -5 24 -4 24 -2 24 -1 24 0 31 10"], [5, "1699 14420 8 22 0 24 -1 24 -1 24 -2 24 -3 24 1 13"], [5, "1710 14425 23 0 24 -3 24 -2 24 -3 18 7 2 20 -1 24 1 24 1 24 1 24 0 23 -1 23"], [5, "1755 14431 -3 21 -16 19 -12 10"], [5, "1752 14459 23 -6 4 13 -13 20 -19 16 -22 10 -11 3"], [5, "1744 14466 18 14 20 14 23 7 12 0"], [5, "1761 14501 16 13"], [5, "1754 14528 22 23"], [5, "1708 14568 15 -4 24 -2 24 -1 24 -1 19 4"], [5, "1929 14427 24 0 24 -3 28 0"], [5, "1902 14477 20 2 24 -3 24 -4 24 -3 12 2"], [5, "1938 14434 10 20 -2 24 -4 24 -10 22 -16 18 -11 6"], [5, "1976 14429 7 18 -1 24 -1 24 -2 25 -1 24 2 10"], [5, "2053 14409 -3 20 -16 19 -17 12"], [5, "2048 14462 -4 20 -18 16 -18 11"], [5, "2058 14506 -3 21 -14 20 -18 16 -21 12 -24 9"], [5, "2199 14403 -4 20 -16 17 -19 16 -10 6"], [5, "2197 14432 24 -5 20 2 -14 21 -16 17 -19 16 -22 11 -25 6"], [5, "2180 14442 21 11 19 15 20 14 22 10 24 0 16 -1"], [5, "2162 14518 23 1 24 -4 24 -3 21 0"], [5, "2204 14488 10 19 0 24 -1 24 -11 13 -20 -8"], [5, "2173 14538 -13 20 -7 10"], [5, "2241 14531 20 13 15 19"], [5, "2360 14437 22 2 24 -4 24 -4 24 -4 24 -3 24 -2 29 5"], [5, "2392 14469 10 20 6 25"], [5, "2401 14465 22 -3 21 4 -11 24"], [5, "2412 14505 22 -7 16 1"], [5, "2467 14433 10 13 2 24 1 25 1 24 0 24 0 24 -19 -1 -12 -7"], [5, "2623 14405 5 20 -12 21 -13 21 -14 19 -11 11"], [5, "2616 14460 4 23 -1 25 -2 24 -3 24 1 12"], [5, "2683 14392 21 13"], [5, "2657 14428 24 -1 24 -5 27 -3"], [5, "2661 14445 13 28"], [5, "2675 14447 22 -3 22 3 -9 12"], [5, "2681 14472 22 -6 17 0"], [5, "2645 14479 -3 22 -3 14"], [5, "2651 14495 24 -5 23 -5 24 -4 23 2 -12 18"], [5, "2660 14515 24 -2 23 -5 24 0"], [5, "2692 14514 6 20 0 25 -11 14 -18 -8"], [5, "2856 14409 -4 21 -21 18"], [5, "2857 14432 24 -1 24 -5 17 -1"], [5, "2878 14401 9 20 -6 30"], [5, "2801 14460 24 0 24 -4 24 -2 24 -2 24 -3 24 -2 22 5"], [5, "2849 14470 10 21 3 10"], [5, "2859 14472 23 0 24 -4 0 18"], [5, "2868 14493 21 0 31 0"], [5, "2863 14506 7 21 0 24 -3 24 1 10"], [5, "2828 14518 24 1 11 2"], [5, "2824 14540 24 0 15 0"], [5, "2809 14569 23 0 30 -11"], [5, "2898 14502 7 19 0 25 -1 24 0 23"], [5, "2910 14517 23 -5 10 0"], [5, "2911 14538 23 -1 13 1"], [5, "2910 14567 23 -4 30 1"], [5, "3062 14558 10 17 -8 18 -5 7"], [5, "3187 14489 2 21 -12 21 -15 18 -22 17"], [5, "3213 14441 18 14 12 21 11 22 13 20 16 18 21 10 30 8"], [5, "3444 14439 -23 5 -20 12 -23 10"], [5, "3371 14498 24 -2 23 -7 19 -2"], [5, "3404 14457 7 16 -2 24 -1 24 -2 24 -2 25 2 13"], [5, "3408 14497 -9 21 -15 20 -20 22"], [5, "3417 14513 17 14"], [5, "3444 14479 9 20 4 27"], [5, "3451 14483 19 -1 24 -4 23 -3 4 20 -9 11"], [5, "3459 14527 21 -6 24 -4 21 1"], [5, "3476 14425 12 16 -2 25 -2 24 0 24 -1 24 -1 24 -1 33"], [5, "3620 14432 9 21 1 24 1 24 -1 25 -2 24 -1 24 1 10"], [5, "3630 14431 23 0 24 -4 24 -4 24 -3 16 4 2 24 0 25 2 24 2 24 2 24 -1 23 2 18"], [5, "3672 14441 -2 21 -15 19 -11 10"], [5, "3673 14465 23 -6 3 13 -12 21 -18 16 -22 11 -9 2"], [5, "3666 14474 19 12 21 13 23 7 11 -1"], [5, "3681 14509 15 11"], [5, "3678 14533 22 21"], [5, "3635 14575 15 -5 24 -2 24 -3 24 -1 17 2"], [5, "3845 14442 23 -1 24 -5 26 -2"], [5, "3826 14496 20 0 24 -5 23 -6 24 -5 8 2"], [5, "3859 14450 11 19 -1 24 -3 24 -10 22 -22 23"], [5, "3892 14442 7 17 1 24 0 25 0 24 3 30"], [5, "3962 14424 -2 21 -15 19 -15 12"], [5, "3964 14470 -4 20 -17 17 -16 12"], [5, "3974 14509 -2 21 -13 20 -18 17 -20 14 -21 9"], [5, "4112 14460 23 -3 24 -6 17 -3"], [5, "4107 14414 6 17 -4 24 -4 24 -1 24 20 -8 24 -6 24 -5 20 5 -4 24 -4 24 -8 23 -18 2 -12 -7"], [5, "4066 14536 24 -1 23 -6 24 -5 23 -3 10 3"], [5, "4276 14458 13 19 3 24 3 24 7 32"], [5, "4292 14463 22 1 24 -4 24 -4 24 -1 24 -2 23 4 5 21 -5 24 -5 23 -7 24 -4 15"], [5, "4331 14464 5 20 -8 23 -13 16"], [5, "4362 14458 9 19 0 24 20 10 16 -1"], [5, "4306 14547 17 3 25 -1 24 -1 31 3"], [5, "4565 14413 2 16 -13 20 -18 21"], [5, "4505 14470 12 20 3 24 2 24 6 25"], [5, "4516 14473 23 -2 24 -5 24 -4 23 -3 24 -3 9 14 -1 24 -1 24 -2 24 -8 22 -26 -10"], [5, "4544 14501 10 20 5 23"], [5, "4553 14499 23 -2 22 2 -10 25"], [5, "4566 14535 22 -7 17 0"], [5, "4855 14422 -22 4 -20 14 -22 10"], [5, "4819 14444 8 21 0 24 -4 25"], [5, "4830 14475 24 -6 10 0"], [5, "4786 14477 9 19 0 24 15 5 24 -6 24 -1 10 4"], [5, "4721 14448 23 -3 15 3 -11 22 -1 20 19 5 -8 23 -11 21 -18 16 -21 13"], [5, "4722 14520 23 6 21 11 21 13 21 11 23 10 23 2 24 -2 10 -2"], [5, "4987 14424 2 20 -12 21 -15 20 -15 18 -13 11"], [5, "4974 14476 5 23 0 24 -2 24 1 26"], [5, "5004 14468 10 19 5 23 4 22"], [5, "5012 14470 21 -1 23 -5 24 -5 11 16 -5 23 -12 23"], [5, "5030 14498 24 -5 19 -1"], [5, "5027 14527 23 -6 26 -5"], [5, "5037 14414 13 15 -2 25 1 24 0 24 0 24 1 25 0 24 0 18"], [5, "5235 14440 23 1 24 -5 32 -5"], [5, "5262 14402 5 21 -7 23 -9 23 -3 19 24 -5 23 -5 20 0"], [5, "5231 14521 23 -1 24 -4 24 -3 24 -2 13 4"], [5, "5274 14457 8 16 0 24 0 24 0 24 0 9"], [5, "5192 14416 24 20"], [5, "5167 14484 23 -6 17 6 -9 22 10 22 2 15"], [5, "5171 14551 22 -5 23 -3 23 8 23 9 22 7 24 4 24 -4 10 -2"], [5, "5423 14418 2 19 -11 21 -13 21 19 5 8 -4"], [5, "5445 14451 -3 20 -14 20 -14 19 19 1 19 -7"], [5, "5401 14554 22 -4 21 -13 17 -11"], [5, "5467 14470 23 -4 23 -7 9 0"], [5, "5463 14499 23 -3 23 -8 27 -4"], [5, "5469 14414 14 16 4 24 5 24 7 23 9 22 12 21 16 18 19 6 4 -24 1 -11"], [5, "5526 14500 -3 22 -15 19 -19 15 -23 10"], [5, "5504 14420 23 18"], [5, "5670 14570 -9 17 -19 1 -11 -16 8 -18 19 -2 13 21"], [12, "331 14948 27 1 27 1 27 1 27 1 27 1 27 1 27 2 11 0"], [12, "333 15023 27 1 27 1 26 0 27 1 27 1 26 1 27 1 11 0"], [12, "327 15097 28 1 27 2 27 1 27 1 27 1 27 1 27 1 11 0"], [13, "867 14875 25 15 6 11"], [13, "817 14943 23 2 30 -5 29 -5 29 -5 30 -5 11 4"], [13, "895 14946 10 25 -8 29 -14 26 -22 20 -27 13 -29 7 -12 1"], [13, "838 14975 24 15 21 22 20 21 22 20 24 17 29 5 38 4"], [13, "1149 14889 30 21"], [13, "1098 14921 -7 27 -7 22"], [13, "1107 14941 26 -7 30 -4 29 -4 29 -2 11 16 -14 16"], [13, "1119 14966 28 -1 29 -9 10 16 -20 20"], [13, "1158 14995 13 27 2 29 -3 30 -18 9 -23 -12"], [13, "1067 15023 29 2 30 -4 29 -3 30 -3 30 -3 30 -2 14 7"], [13, "1381 15064 14 20 -10 22 -6 10"], [13, "1538 14885 4 24 -15 26 -17 24 -19 23 -13 12"], [13, "1523 14954 7 28 0 29 -1 30 -2 29 1 11"], [13, "1582 14898 29 0 29 -7 18 0"], [13, "1564 14942 13 24 9 38"], [13, "1574 14940 25 0 30 -5 29 -4 21 14 -13 27 -8 24"], [13, "1592 14971 29 -4 23 -1"], [13, "1588 15002 26 -6 34 0"], [13, "1606 14908 14 15 0 29 -1 30 -1 29 -8 29 -21 20 -36 14"], [13, "1557 15009 28 8 23 19 23 18 24 17 27 11 35 0"], [13, "1878 14921 -28 1 -26 13 -27 9"], [13, "1775 14984 28 2 30 -5 29 -5 21 1"], [13, "1830 14940 12 19 -2 29 -2 30 -2 29 -3 30 0 16"], [13, "1833 14981 -14 26 -19 23 -22 20 -12 10"], [13, "1851 15002 23 26"], [13, "1901 14949 8 27 -3 30 -1 25"], [13, "1941 14904 12 20 -1 30 -2 30 0 29 0 30 0 30 -12 19 -30 -16"], [13, "2046 14914 11 26 1 29 -2 30 -1 26"], [13, "2059 14913 28 -3 26 3 0 29 1 30 1 29 -1 14"], [13, "2074 14939 13 22 -1 30 -3 29 -10 28 -22 20 -14 6"], [13, "2098 15035 23 27"], [13, "2167 14884 14 18 0 29 -1 30 0 30 -5 17"], [13, "2191 14954 28 -7 20 -3"], [13, "2135 15015 13 24 6 29 3 16"], [13, "2151 15018 27 -1 29 -7 13 20 -14 29"], [13, "2162 15078 26 -8 36 0"], [13, "2385 14937 28 -2 29 -7 27 -4"], [13, "2378 14885 7 21 -5 29 -6 29 -4 30 16 2 29 -8 29 -6 30 -3 11 19 -6 29 -7 29 -12 27 -24 -3 -13 -9"], [13, "2317 15038 28 0 29 -6 29 -6 29 -4 22 5"], [13, "2620 14958 29 -4 29 -5 -4 29 -9 28 -13 27 -22 20 -27 11"], [13, "2617 14982 23 19 22 20 23 30"], [13, "2698 14941 28 -3 29 -10 9 19 -6 29 -11 27 -14 26 -22 20 -18 12"], [13, "2694 14973 20 16 18 24 19 22 21 21 28 7 20 3"], [13, "2904 14895 3 25 -12 27 -16 25 -21 26"], [13, "2906 14944 32 -10"], [13, "2886 14971 28 -7 17 -3"], [13, "2875 15010 29 -6 29 -8"], [13, "2892 14975 11 25 0 29 3 24 24 -17"], [13, "2981 14939 30 -2 28 -8 14 0"], [13, "3004 14887 5 26 -8 28 -11 28 7 15 29 -6 29 -1"], [13, "2972 15020 29 -1 29 -6 29 -2 15 3"], [13, "3018 14956 8 22 0 29 0 30 0 20"], [13, "2944 14919 17 18"], [13, "2926 14979 28 -6 -4 28 7 36"], [13, "2932 15046 29 4 27 12 27 12 29 6 33 -5"], [13, "3227 14882 12 22 0 30 -5 28"], [13, "3250 14916 28 -2 24 -3"], [13, "3142 14974 29 0 29 -5 30 -4 29 -3 30 -3 30 -3 24 6"], [13, "3232 14971 8 22 -1 29 -1 30 0 29 4 12"], [13, "3256 14996 26 13 12 15"], [13, "3457 14908 14 22 1 30 -1 30 -5 29 -11 27 -18 24 -16 12"], [13, "3535 14881 12 24 -2 30 -5 13"], [13, "3482 14967 29 -1 29 -6 28 -4"], [13, "3477 15017 28 -5 29 -7 22 4 0 30 -2 29 5 38"], [5, "789 15287 23 -1 24 -5 22 -2"], [5, "822 15295 10 16 1 24 -1 24 0 24 -8 20 -23 -12"], [5, "864 15273 22 -1 24 -5 23 -3 16 3"], [5, "892 15278 -3 20 -6 8"], [5, "865 15304 9 20 0 24 -2 24 0 16"], [5, "877 15306 24 -3 23 -4 7 19 0 24 2 25 -1 18"], [5, "890 15323 12 17 -1 24 -4 24 -10 22 -18 16 -18 8"], [5, "915 15399 18 15 13 21"], [5, "1016 15302 24 -1 23 -7 18 -1"], [5, "1044 15243 11 11 1 25 0 24 -1 24 0 24 -1 24 -2 24 0 24"], [5, "1048 15307 -5 24 -12 21 -13 20 -15 17"], [5, "1060 15328 17 20"], [5, "1097 15271 18 18"], [5, "1143 15255 -1 19 -17 20"], [5, "1092 15310 24 1 23 -4 26 -2"], [5, "1092 15349 24 1 24 -4 11 0"], [5, "1078 15387 24 0 24 -2 24 -2 24 1 11 4"], [5, "1233 15318 21 1 23 -6 24 -5 17 2 -3 24 -3 24 -6 23 -12 21 -23 -12"], [5, "1277 15252 12 17 -4 24 -4 23 -7 24 -9 22 -13 21 -17 17 -15 9"], [5, "1333 15318 9 18 2 24 4 32"], [5, "1347 15323 23 -2 22 -2 4 19 -6 24 -8 9"], [5, "1355 15382 22 -6 22 1"], [5, "1502 15256 11 19 7 26"], [5, "1518 15256 20 -1 24 -5 16 9 -11 20"], [5, "1525 15297 21 -7 23 -4 11 2"], [5, "1467 15323 23 0 24 -4 24 -4 24 -3 24 -3 24 -2 16 4"], [5, "1528 15318 2 19 13 7 23 -6 13 15 -6 24 -12 21 -19 -5 -8 -7"], [5, "1684 15303 24 -3 30 -7"], [5, "1717 15247 10 16 -1 25 0 24 1 24 1 24 0 24 -6 18 -24 -11"], [5, "1675 15362 21 -8 19 -15 23 -15"], [5, "1816 15266 -22 3 -22 11 -13 4"], [5, "1741 15319 24 -2 24 -5 24 -4 24 -2 8 2"], [5, "1782 15279 10 19 0 25 1 24 0 24 -4 19"], [5, "1780 15334 -21 11"], [5, "1743 15347 10 20 4 23 4 18"], [5, "1760 15372 19 -4"], [5, "1803 15337 24 -2 9 17 -5 24 -5 26"], [5, "1807 15363 21 -6"], [5, "1767 15400 22 -4 24 -3 8 -3"], [5, "1994 15307 -5 22 -14 19 -16 18 -18 17 -27 17"], [5, "1959 15268 22 10 15 19 12 21 13 21 14 20 15 18 20 10 24 7 9 3"], [5, "2165 15250 4 20 -11 21 -13 21 -15 19 -10 9"], [5, "2154 15308 7 22 0 24 0 24 1 32"], [5, "2205 15266 24 -1 23 -6 14 -1"], [5, "2187 15297 11 20 8 29"], [5, "2194 15296 21 -1 23 -5 24 -4 16 12 -10 22 -6 18"], [5, "2211 15320 24 -5 19 -2"], [5, "2213 15342 21 -6 26 0"], [5, "2224 15268 12 12 1 24 0 24 -1 25 -6 23 -17 16 -27 12"], [5, "2186 15354 22 6 20 15 19 14 21 13 22 7 26 -1"], [5, "2435 15259 -23 3 -21 12 -18 8"], [5, "2356 15316 23 0 24 -6 23 -6 14 0"], [5, "2403 15276 11 15 1 24 2 24 0 25 1 24 1 10"], [5, "2407 15311 -9 21 -14 20 -16 18 -6 6"], [5, "2419 15328 20 20"], [5, "2452 15280 9 21 1 24 2 19"], [5, "2484 15243 12 16 2 24 2 24 2 24 3 24 3 24 -12 11 -21 -10"], [5, "2592 15261 10 21 0 24 -1 24 -1 25"], [5, "2603 15262 23 -3 22 0 1 24 0 24 1 25 -1 16"], [5, "2616 15284 11 17 -1 24 -2 24 -8 23 -16 18 -16 9"], [5, "2638 15362 19 22"], [5, "2693 15233 11 14 0 24 0 24 0 24 -5 19"], [5, "2712 15289 23 -7 18 -4"], [5, "2665 15344 11 19 4 23 3 15"], [5, "2684 15347 22 -1 24 -7 13 13 -13 28"], [5, "2691 15391 21 -6 32 -2"], [5, "2836 15388 11 16 -8 18 -5 8"], [5, "2992 15246 24 20"], [5, "2950 15300 19 1 24 -4 24 -4 24 -4 26 0"], [5, "3014 15299 8 20 -6 23 -12 21 -18 16 -22 9 -26 4"], [5, "2967 15324 20 13 17 18 17 17 18 15 21 13 24 2 22 2"], [5, "3223 15227 21 12 5 8"], [5, "3184 15261 -6 22 -7 20"], [5, "3191 15274 21 -5 24 -3 24 -2 24 -1 21 8 -17 20"], [5, "3199 15298 23 0 23 -6 16 10 -21 21"], [5, "3229 15323 10 22 2 24 -1 24 -11 17 -26 -15"], [5, "3156 15348 23 4 25 -4 24 -1 24 -1 24 -2 25 0 23 6"], [5, "3363 15299 23 -3 23 -7 17 -2"], [5, "3392 15237 12 15 0 24 -1 24 -1 24 -1 24 -1 24 -2 24 0 16"], [5, "3400 15301 -5 24 -11 21 -14 20 -11 14"], [5, "3408 15319 16 20"], [5, "3449 15260 22 0 23 -6 29 -3"], [5, "3465 15296 24 -2 29 -5"], [5, "3466 15330 24 -4 26 -2"], [5, "3487 15302 6 20 -4 31"], [5, "3457 15361 23 -2 24 -4 27 0"], [5, "3438 15257 9 19 0 24 0 24 0 24 -2 24 0 25 18 -1 23 -5 24 -2 24 -1 12 3"], [5, "3660 15291 23 -1 24 -5 16 -1"], [5, "3656 15245 5 18 -4 24 -5 24 -2 24 21 -8 24 -4 24 -3 19 8 -5 24 -6 23 -9 23 -19 -3 -9 -6"], [5, "3608 15361 23 1 24 -4 23 -4 24 -1 10 4"], [5, "3854 15251 2 21 -13 20 -10 11"], [5, "3862 15271 23 -5 14 -2"], [5, "3867 15280 14 13"], [5, "3920 15237 2 21 -19 25"], [5, "3924 15263 23 -4 22 -5"], [5, "3930 15276 20 14"], [5, "3932 15301 -23 1 -21 11 -25 8"], [5, "3856 15343 24 -1 23 -5 23 -7 11 -1"], [5, "3836 15375 23 -2 24 -6 23 -5 24 -5 24 -4 15 3"], [5, "3883 15321 10 19 -1 24 2 24 15 18 24 3 25 -2 23 -6 6 -19 -1 -17"], [5, "4063 15251 22 10 9 11"], [5, "4031 15331 23 -4 22 -8 4 14 -1 24 -1 25 6 19 26 -18"], [5, "4121 15284 23 -4 23 -8 13 15 -7 23 -6 5"], [5, "4137 15336 20 -10 28 -4"], [5, "4121 15325 9 18 0 24 3 24 14 18 24 3 24 -2 23 -7 4 -21 -1 -14"], [5, "4343 15250 11 18 2 24 -3 23"], [5, "4365 15281 23 -3 19 -4"], [5, "4280 15337 24 -1 24 -5 24 -4 24 -4 24 -3 24 -4 19 4"], [5, "4353 15325 8 17 1 24 1 25 2 24 3 9"], [5, "4375 15349 22 10 10 11"], [5, "4537 15272 12 18 1 24 0 24 -4 24 -9 22 -15 19 -11 9"], [5, "4594 15249 9 19 0 24 -4 9"], [5, "4558 15317 23 -2 23 -6 21 -4"], [5, "4557 15356 23 -5 23 -7 17 4 0 24 0 24 4 28"], [5, "4752 15396 11 17 -8 18 -5 7"], [5, "4863 15311 24 -1 24 -3 -3 24 -9 22 -12 21 -19 16 -24 7"], [5, "4862 15333 18 17 16 17 15 19 3 9"], [5, "4926 15303 23 0 24 -6 7 15 -6 23 -10 22 -13 21 -18 15 -18 10"], [5, "4921 15329 15 15 14 20 14 19 15 19 22 9 19 4"], [5, "5101 15297 24 1 24 -4 23 -6 23 -3"], [5, "5067 15348 23 2 24 -5 24 -4 24 -4 24 -3 24 -3 24 0 7 5"], [5, "5133 15247 14 9 1 24 2 25 2 24 1 24 2 24 -4 13"], [5, "5096 15360 8 21 -1 24 21 -3 23 -6 24 -5 24 -4 8 3"], [5, "5190 15352 13 17 5 23 4 27"], [5, "5327 15257 2 21 -13 20 -12 21 27 -2"], [5, "5344 15289 -4 20 -15 19 -13 20 21 -3 13 -5"], [5, "5295 15387 22 -5 19 -11 11 -7"], [5, "5393 15252 21 12 6 7"], [5, "5387 15295 20 -2 23 -6 3 20 -8 8"], [5, "5380 15332 24 -5 32 -2"], [5, "5373 15293 3 21 -5 23 -8 24 -10 22 -14 19 -16 16"], [5, "5370 15356 2 24 -4 24 0 13"], [5, "5377 15361 21 -8 23 -3 24 -3 6 20 0 24 -4 24 -17 -5"], [5, "5382 15383 24 -3 31 -3"], [5, "5395 15362 4 22 -1 18"], [5, "5414 15359 7 18 -2 24 0 19"], [5, "5521 15296 24 -2 23 -8 15 -2"], [5, "5549 15254 3 21 -7 22 -9 23 -9 22 21 -1 23 -8 9 0"], [5, "5549 15312 6 18 0 25 -1 24 0 24 3 18"], [5, "5508 15377 21 -1 22 -10 28 -13"], [5, "5594 15265 11 20 2 11"], [5, "5604 15267 23 -8 16 9 -9 9"], [5, "5610 15284 22 -4 14 0"], [5, "5584 15308 23 -2 23 -6 24 -6 11 1"], [5, "5593 15314 7 19 0 24 -3 10"], [5, "5635 15305 9 8 0 24 0 24 0 24 1 24 0 22"], [5, "5604 15332 20 -6"], [5, "5609 15350 21 -5"], [5, "5577 15375 23 -2 24 -5 24 -5 24 -3 18 3"], [5, "5792 15416 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "371 15753 -1 26 -1 27 -1 26 -1 26 -1 27 -1 26 14 13 27 1 28 0 27 1 28 1 27 1 27 1"], [12, "320 15799 28 2 28 1 27 2 27 1 27 1 28 1 12 14 -1 26 -1 27 -1 26 -2 27 -1 26 -1 26"], [13, "795 15781 29 -3 39 -8"], [13, "838 15714 11 21 -3 30 -2 29 -1 30 -1 30 0 30 -7 23 -31 -14"], [13, "782 15852 26 -9 24 -18 30 -20"], [13, "964 15738 -27 3 -27 13 -18 6"], [13, "868 15801 29 -2 29 -5 29 -5 30 -2 12 4"], [13, "918 15758 11 24 -1 30 -2 29 -1 30 -7 24"], [13, "910 15822 -27 14"], [13, "867 15834 10 24 4 29 3 22"], [13, "885 15868 24 -5"], [13, "940 15827 29 -2 11 20 -8 28 -9 35"], [13, "940 15858 27 -5"], [13, "892 15908 27 -4 29 -2 12 -4"], [13, "1159 15802 -7 27 -18 25 -20 21 -22 20 -28 17"], [13, "1118 15757 26 11 18 24 14 26 15 25 18 24 19 23 26 9 32 10"], [13, "1372 15741 10 26 0 30 -1 29 -2 30 -4 29 -3 30 1 14"], [13, "1389 15743 28 0 29 -5 30 -3 29 -4 22 8 1 25 -1 30 0 30 2 29 1 30 -1 28 -1 26"], [13, "1436 15752 -4 25 -19 23 -15 13"], [13, "1437 15782 29 -8 5 16 -17 25 -22 20 -26 13 -15 4"], [13, "1424 15796 23 16 25 17 28 8 13 -1"], [13, "1446 15838 18 15"], [13, "1439 15865 26 27"], [13, "1379 15918 19 -5 29 -2 30 -3 30 -2 22 3"], [13, "1668 15745 13 23 -1 30 -3 30 -7 29 -12 27 -19 23 -19 13"], [13, "1743 15723 10 24 -3 30 -6 13"], [13, "1689 15805 28 1 30 -5 28 -3"], [13, "1680 15857 28 -4 29 -5 24 4 -2 29 -3 30 2 39"], [13, "1982 15782 28 0 29 -5 21 -1"], [13, "1971 15728 6 22 -6 28 -7 29 -3 29 27 -9 30 -5 29 -3 22 11 -6 29 -7 29 -12 27 -24 -5 -10 -7"], [13, "1911 15872 29 1 29 -5 30 -4 29 -1 11 5"], [13, "2205 15778 30 -1 38 -5"], [13, "2236 15734 9 24 -3 30 -5 10"], [13, "2172 15810 29 -1 29 -5 30 -4 29 -4 30 -3 28 5"], [13, "2224 15818 17 14"], [13, "2187 15849 28 -2 29 -5 26 -1"], [13, "2231 15852 -18 23 -23 18 -30 13"], [13, "2218 15876 -2 29 15 7 17 -10"], [13, "2281 15858 -26 12"], [13, "2235 15867 23 18 11 15"], [13, "2277 15725 15 20 0 30 4 29 4 29 7 29 10 28 15 25 21 21 15 -21 6 -20"], [13, "2332 15828 2 24 -16 26 -19 22 -27 22"], [13, "2318 15750 25 22"], [13, "2509 15720 23 18"], [13, "2570 15707 0 23 -13 13"], [13, "2454 15763 29 -1 29 -7 30 -5 29 -4 29 -4 30 -5 23 4"], [13, "2480 15781 10 26 0 30 0 17"], [13, "2498 15791 25 -10 18 11 2 30 -8 23 -15 -5"], [13, "2503 15805 22 -5"], [13, "2504 15827 23 -6"], [13, "2566 15776 9 26 2 24"], [13, "2603 15759 11 26 3 30 -24 10"], [13, "2494 15877 28 0 29 -6 29 -6 28 -2 4 27 -5 29 -19 16 -18 -10"], [13, "2542 15879 -3 24 -19 23 -24 17 -26 10"], [13, "2771 15728 4 24 -13 27 -17 25 -17 23 -15 15"], [13, "2766 15781 27 -10 13 -2"], [13, "2750 15815 28 -6 23 -4"], [13, "2741 15853 29 -5 33 -9"], [13, "2761 15820 10 22 0 30 5 24 29 -20"], [13, "2850 15721 11 23 -1 30 -4 10"], [13, "2820 15753 15 16"], [13, "2897 15735 -7 22 -10 12"], [13, "2821 15791 11 26 -1 30 0 35"], [13, "2836 15795 29 -4 28 -4 5 28 2 29 0 34"], [13, "2849 15817 12 23 -1 30 -7 29 -20 21 -27 11"], [13, "2878 15890 23 19 12 21"], [13, "3075 15720 28 22"], [13, "3021 15768 -3 27 -5 24"], [13, "3031 15786 27 -9 29 -6 29 -6 30 -5 6 18 -14 16"], [13, "3051 15816 29 -3 29 -8 16 -1"], [13, "3078 15822 10 22 -1 30 5 22"], [13, "3097 15858 28 -9 12 -1"], [13, "3042 15848 2 26 -15 25 -20 22 -9 7"], [13, "3056 15871 20 19 25 16 26 13 28 10 29 -1 24 -5"], [5, "815 16125 24 0 24 -4 23 -6 17 -1"], [5, "850 16072 11 17 0 24 0 25 -4 22"], [5, "817 16172 24 -1 24 -6 19 3 -7 23 -12 21 -17 17 -21 12 -23 7 -13 1"], [5, "821 16185 20 12 18 16 19 16 20 14 21 9 25 1 18 1"], [5, "1010 16142 24 -1 24 -5 9 0"], [5, "1037 16086 10 17 -2 24 -1 25 -1 24 0 24 0 24 -15 5 -11 -7"], [5, "992 16196 20 -4 20 -13 22 -14"], [5, "1087 16126 24 -1 24 -5 12 0"], [5, "1106 16082 10 18 -1 24 -6 28"], [5, "1069 16159 24 0 23 -3 24 -3 24 0 9 3"], [5, "1068 16191 23 0 24 -4 24 -3 26 2"], [5, "1125 16166 9 18 0 24 -2 24 -2 24 -27 -13"], [5, "1085 16208 14 16"], [5, "1244 16143 24 -2 23 -7 12 0"], [5, "1272 16081 9 19 -4 24 -2 24 -2 24 -1 24 -2 24 -3 18 -25 -9"], [5, "1220 16201 21 -6 21 -13 21 -12 9 -6"], [5, "1338 16086 3 20 -13 20 -14 20 -7 7"], [5, "1328 16131 24 -3 24 -6 13 -1"], [5, "1281 16193 23 -3 22 -9 23 -8 22 -10 7 13 -7 23 -21 -5"], [5, "1336 16142 6 20 -3 24 -5 28"], [5, "1311 16163 5 21 -4 24 6 23 22 9 24 2 25 -1 16 -13 3 -30"], [5, "1550 16138 -7 22 -15 19 -17 17 -19 16 -25 15"], [5, "1517 16103 21 11 13 20 11 22 11 21 14 20 15 17 23 8 19 6"], [5, "1688 16115 16 20"], [5, "1743 16103 -10 25"], [5, "1676 16163 23 -2 23 -7 24 -7 9 0"], [5, "1710 16075 11 14 0 25 0 24 -1 24 0 24 -2 25 -1 24 0 11"], [5, "1717 16158 -11 22 -13 20 -21 23"], [5, "1729 16171 12 13"], [5, "1776 16084 11 11 0 24 0 24 -4 31"], [5, "1794 16132 23 -7 14 -1"], [5, "1754 16179 9 20 5 28"], [5, "1765 16178 22 0 24 -6 12 15 -11 20"], [5, "1771 16218 21 -1 32 -1"], [5, "1916 16110 8 22 0 24 -2 24 -1 19"], [5, "1924 16111 23 -2 20 4 -1 24 1 25 -1 31"], [5, "1933 16132 10 18 -1 24 -4 24 -9 22 -19 15 -9 3"], [5, "1953 16207 18 21"], [5, "2009 16092 10 15 0 24 -1 24 -1 25 -4 11"], [5, "2025 16144 23 -6 15 -2"], [5, "1983 16192 10 20 5 24 2 11"], [5, "1993 16197 23 -1 23 -5 9 18 -12 21"], [5, "2003 16245 21 -5 29 0"], [5, "2146 16087 9 21 1 25 0 24 0 24 -2 24 0 32"], [5, "2153 16090 23 0 24 -4 24 -3 24 -3 16 6 1 24 0 24 2 25 2 24 2 24 -1 22 1 14"], [5, "2197 16097 -2 21 -16 19 -10 9"], [5, "2195 16122 23 -6 3 14 -13 20 -19 16 -28 11"], [5, "2189 16136 19 13 20 14 23 6 10 0"], [5, "2207 16168 16 12"], [5, "2201 16188 22 21"], [5, "2159 16234 15 -4 24 -2 24 -2 24 -1 16 2"], [5, "2398 16106 11 18 1 25 -2 24 -5 23 -10 22 -15 19 -9 5"], [5, "2453 16084 8 19 -1 24 -4 8"], [5, "2416 16147 23 -1 24 -5 19 -2"], [5, "2409 16184 23 -5 23 -6 16 7 -1 24 -1 25 4 24"], [5, "2612 16227 11 16 -8 18 -5 8"], [5, "2710 16114 23 1 24 -5 23 -4 24 -4 24 -4 24 -2 20 5"], [5, "2736 16146 11 20 6 23"], [5, "2744 16146 22 -3 19 6 -10 20"], [5, "2753 16182 22 -7 14 1"], [5, "2811 16107 10 13 1 24 2 24 1 25 1 24 -3 20 -27 -11"], [5, "2950 16119 24 -3 32 -6"], [5, "2971 16086 9 19 -1 24 -3 9"], [5, "2930 16153 23 -3 23 -6 24 -5 24 -5 23 -5 25 2"], [5, "2971 16155 15 10"], [5, "2939 16176 23 -3 23 -7 21 -3"], [5, "2976 16175 -13 20 -18 16 -24 13"], [5, "2968 16203 0 24 12 5 14 -10"], [5, "3017 16183 -21 11"], [5, "2981 16192 21 13 10 12"], [5, "3007 16075 14 16 2 24 4 24 5 23 8 23 9 22 14 20 18 16 12 -15 4 -19"], [5, "3056 16150 4 19 -11 22 -15 19 -22 20"], [5, "3043 16085 22 16"], [5, "3208 16072 17 15"], [5, "3267 16064 0 19 -12 11"], [5, "3162 16110 23 0 24 -4 24 -4 24 -2 24 -3 24 -3 22 4"], [5, "3186 16126 6 21 -2 24 -1 15"], [5, "3196 16131 21 -7 15 8 0 24 -5 22 -15 -6"], [5, "3199 16143 18 -4"], [5, "3202 16164 20 -5"], [5, "3257 16123 5 21 1 20"], [5, "3285 16110 8 21 0 24 -11 13 -9 -4"], [5, "3187 16200 22 1 24 -4 24 -4 24 -2 4 21 -5 23 -14 19 -18 -11"], [5, "3231 16200 -3 20 -16 18 -21 13 -24 9"], [5, "3406 16232 11 17 -8 18 -5 7"], [5, "3541 16098 23 20"], [5, "3506 16146 24 -1 23 -7 17 -2"], [5, "3543 16161 20 8 -6 23 -8 23 -23 -2"], [5, "3538 16150 1 20 -11 22 -15 19 -11 10"], [5, "3603 16082 2 20 -10 22 -16 22"], [5, "3599 16124 24 -4 25 -4"], [5, "3586 16156 23 -3 23 -7 17 6 -13 15"], [5, "3606 16161 6 19 -2 24 3 15"], [5, "3621 16192 24 -6"], [5, "3584 16182 0 21 -13 21 -19 19"], [5, "3590 16202 18 15 20 13 23 8 26 0"], [5, "3728 16124 24 0 23 -7 16 -1"], [5, "3757 16086 4 21 -9 23 -10 22 -10 22 20 1 23 -5 10 1"], [5, "3765 16146 5 21 -2 24 -2 24 -3 24 2 24"], [5, "3713 16215 21 0 23 -9 22 -9 9 -4"], [5, "3801 16140 24 -1 23 -6 19 -2"], [5, "3792 16172 23 -1 24 -4 24 -4 24 -1 9 3"], [5, "3831 16087 8 19 -4 24 -5 23 -6 23 -5 24 22 -3 24 -3 -5 17 -14 20 -4 8"], [5, "3813 16226 18 17 16 25"], [5, "3967 16132 24 0 23 -5 24 -6 19 -1"], [5, "3964 16157 11 20 4 17"], [5, "3972 16163 23 -8 9 14 -7 9"], [5, "3981 16192 30 -6"], [5, "3954 16223 21 0 22 -9 27 -12"], [5, "4012 16084 16 15 3 24 6 23 7 23 8 23 12 21 15 19 20 13 9 -20 3 -12"], [5, "4069 16150 1 22 -10 22 -14 19 -19 15 -13 9"], [5, "4055 16090 23 17"], [5, "4201 16101 3 20 -11 21 -14 21 -15 19 -13 14"], [5, "4200 16146 23 -9 10 -2"], [5, "4185 16174 23 -5 19 -4"], [5, "4177 16208 23 -4 28 -8"], [5, "4194 16175 7 19 0 24 3 19 24 -18"], [5, "4268 16097 8 19 0 25 -4 7"], [5, "4244 16124 11 13"], [5, "4306 16103 -6 18 -9 10"], [5, "4245 16154 8 21 -1 24 -1 28"], [5, "4251 16153 23 -3 23 -4 4 22 1 24 0 28"], [5, "4265 16177 10 19 -2 24 -6 23 -16 18 -23 10"], [5, "4289 16233 19 15 8 16"], [5, "4457 16095 21 19"], [5, "4419 16129 -4 22 -5 18"], [5, "4427 16139 22 -6 24 -3 24 -3 24 -3 2 16 -11 11"], [5, "4435 16167 24 -1 23 -5 12 0"], [5, "4460 16176 6 18 -2 24 3 17"], [5, "4472 16201 23 -6 9 1"], [5, "4427 16191 0 21 -14 19 -24 21"], [5, "4435 16212 15 16 19 15 21 12 22 10 24 0 19 -2"], [5, "4642 16118 21 -5 7 12 -12 21 14 20 -10 13 -14 -4"], [5, "4629 16116 9 21 0 24 -1 24 -1 24 -4 24 -1 21"], [5, "4718 16101 19 15 6 10"], [5, "4680 16156 23 0 24 -5 24 -3 24 -2 18 4"], [5, "4729 16179 23 3 9 17 -7 23 -10 22 -17 7 -14 -12"], [5, "4717 16162 1 19 -11 22 -15 18 -19 15 -17 10"], [5, "4857 16094 21 11 7 9"], [5, "4829 16165 23 -5 22 -8 1 19 -1 24 -1 24 14 1 14 -15"], [5, "4912 16101 11 20 4 18"], [5, "4924 16099 21 -4 23 2 -8 21"], [5, "4929 16134 22 -8 17 1"], [5, "4915 16157 24 -2 24 -6 11 0"], [5, "4895 16191 24 -1 24 -5 24 -4 24 -2 12 3"], [5, "4933 16165 7 20 -6 24 -12 20 -26 14"], [5, "4946 16193 13 20 17 17 20 11 19 4"], [5, "5146 16109 -22 3 -22 11 -14 4"], [5, "5067 16158 24 -2 23 -6 27 -3"], [5, "5108 16122 6 17 -1 24 -2 24 -1 24 -2 24 2 16"], [5, "5109 16160 -7 23 -15 20 -23 20"], [5, "5115 16170 17 18"], [5, "5185 16087 -4 19 -16 18 -19 15"], [5, "5183 16114 24 -2 -6 20 -16 18 -19 15 -13 6"], [5, "5162 16130 14 9"], [5, "5200 16161 -17 15 -18 17 -17 11"], [5, "5189 16180 24 -5 4 16 -13 20 -15 19 -18 16 -20 12 -27 9"], [5, "5173 16198 15 15"], [5, "5343 16252 -10 17 -19 0 -11 -15 8 -18 19 -2 12 20"], [12, "318 16589 28 1 27 1 28 1 27 0 27 1 27 1 27 0 27 0 9 19 0 27 -1 26 0 27 0 26 -1 26 0 27 0 27 -13 16 -27 -1 -26 0 -27 0 -27 -1 -27 0 -27 0 -27 0 -23 -6 0 -27 0 -27 0 -28 0 -27 -1 -27 0 -28 0 -27 -1 -31"], [12, "328 16762 20 -18 19 -19 18 -19 20 10 19 19 20 11 17 -21 17 -21 18 -7 16 22 17 22 10 13"], [12, "380 16638 0 12"], [13, "820 16578 3 25 -14 26 -16 17"], [13, "835 16602 28 -7 19 -3"], [13, "836 16618 19 17"], [13, "898 16563 4 25 -15 25 -10 11"], [13, "912 16591 29 -5 30 -7"], [13, "916 16610 27 19"], [13, "918 16640 -28 2 -26 13 -35 12"], [13, "823 16693 29 -1 29 -7 29 -8 19 -3"], [13, "798 16740 29 -3 29 -7 29 -7 29 -6 30 -5 29 2"], [13, "858 16666 13 22 -1 30 3 29 13 26 29 7 29 -1 29 -4 22 -14 -3 -38"], [13, "1108 16560 25 16 8 13"], [13, "1053 16651 28 -3 28 -8 3 18 -6 29 -5 30 4 23 34 -19"], [13, "1174 16605 30 -3 29 -6 12 19 -21 32"], [13, "1185 16671 26 -10 34 -1"], [13, "1163 16651 8 23 -5 30 -1 29 16 23 29 4 30 0 29 -6 6 -28 1 -14"], [13, "1384 16621 9 27 -2 30 -3 29 -6 29 -3 23"], [13, "1398 16624 20 3 30 -5 29 -5 29 -4 13 10 0 30 0 29 -1 30 -1 30 -11 22 -27 -12"], [13, "1440 16563 13 22 -4 29 -5 29 -10 28 -18 23 -21 14"], [13, "1452 16661 18 18 21 26"], [13, "1709 16565 11 24 -6 19"], [13, "1660 16584 7 27 17 10 29 -8 29 -4 22 -6"], [13, "1777 16571 3 27 -6 25"], [13, "1615 16700 28 0 28 -8 29 -7 22 -1"], [13, "1641 16652 13 25 2 30 1 30 5 39"], [13, "1696 16640 9 24 1 29 1 30 2 30 -3 26"], [13, "1665 16729 26 -6"], [13, "1667 16771 29 -9"], [13, "1743 16636 5 24 -10 28 -12 19"], [13, "1744 16674 28 -10 27 2 -17 26"], [13, "1753 16696 7 25 -9 28 -21 20 -12 8"], [13, "1766 16729 17 23 22 20 36 7"], [13, "1971 16552 29 24"], [13, "1923 16592 -6 27 -5 19"], [13, "1929 16601 26 0 30 -4 29 -3 30 -2 7 20 -12 15"], [13, "1948 16634 21 15"], [13, "1932 16663 30 21"], [13, "1902 16704 29 1 30 -4 29 -3 30 -2 30 -2 33 6"], [13, "1993 16616 14 22 -4 29 -5 29 -12 27 -19 22 -26 14 -33 9"], [13, "2015 16734 24 17 20 26"], [13, "2180 16599 9 27 -1 30 -3 30 -4 29 0 21"], [13, "2195 16601 28 -4 11 17 0 30 -2 29 -1 30 -3 32"], [13, "2190 16663 25 -5"], [13, "2186 16726 28 -6"], [13, "2249 16642 28 2 29 -4 30 -4 30 -3 12 4"], [13, "2320 16573 11 23 -2 30 -1 30 -1 30 -1 30 -1 29 -2 22 -24 -3 -14 -6"], [13, "2259 16676 27 29"], [13, "2474 16593 28 -3 28 -4 -17 30"], [13, "2491 16613 23 18"], [13, "2444 16650 28 -3 29 -6 29 -4 -5 27"], [13, "2496 16653 8 21 0 30 0 30 -15 15 -19 -10"], [13, "2551 16586 29 -2 29 -5 37 2"], [13, "2582 16590 -10 31"], [13, "2557 16625 9 27 -2 29 -2 36"], [13, "2564 16628 29 -5 28 1 1 29 1 29 -1 36"], [13, "2580 16640 13 21 -2 30 -5 30 -16 24 -35 18"], [13, "2608 16725 22 20 10 19"], [13, "2749 16594 11 25 7 29"], [13, "2784 16575 12 20 3 30 2 24"], [13, "2839 16561 4 25 -11 28 -12 18"], [13, "2842 16601 29 -6 31 -7"], [13, "2850 16614 26 19"], [13, "2783 16661 11 26 -2 29 2 11"], [13, "2798 16660 27 -3 28 -8 10 24 1 30 -1 24"], [13, "2812 16676 10 23 -4 29 -13 26 -25 16 -18 4"], [13, "2828 16711 9 26 4 29 27 9 30 -3 19 -16 -2 -30"], [5, "817 16967 24 2 24 -3 24 -5 24 -4 14 0"], [5, "867 16916 7 17 -11 22 -12 21 -13 21 -14 19 -17 18 -18 15 -21 12"], [5, "815 16999 8 23 -3 24 -3 24 -1 25"], [5, "850 17029 24 0 24 -5 28 -3"], [5, "884 16984 9 16 -1 24 -2 24 -6 19"], [5, "835 17077 23 1 24 -2 25 -1 24 -1 16 5"], [5, "1046 16923 3 21 -12 21 -13 13"], [5, "1053 16946 23 -5 15 -3"], [5, "1063 16954 15 13"], [5, "1109 16908 3 20 -12 21 -7 7"], [5, "1116 16933 24 -4 23 -6"], [5, "1122 16951 21 15"], [5, "1123 16975 -23 1 -22 11 -27 9"], [5, "1044 17016 23 0 24 -5 23 -7 14 -1"], [5, "1029 17050 24 -2 23 -6 24 -5 24 -5 24 -4 21 2"], [5, "1074 16992 10 19 0 24 2 24 12 20 24 5 24 0 24 -4 15 -13 -1 -27"], [5, "1256 16930 22 11 7 9"], [5, "1219 17002 23 -4 23 -7 1 16 -1 24 -1 24 12 9 18 -14"], [5, "1310 16961 24 -4 23 -8 8 18 -12 24"], [5, "1326 17004 20 -10 25 -3"], [5, "1307 16997 9 18 0 24 3 24 17 15 24 1 24 -3 19 -11 -1 -28"], [5, "1478 16970 10 18 6 24 4 15"], [5, "1491 16974 22 0 24 -3 24 -2 24 -2 10 15 -14 24"], [5, "1505 17023 17 -5 24 -2 24 -3 27 2"], [5, "1531 16926 12 16 -1 24 0 25 -1 24 0 24 0 24 -1 25 0 8"], [5, "1695 16963 24 -1 23 -7 11 -1"], [5, "1724 16925 3 21 -8 23 -9 22 -9 23 23 -4 25 -4"], [5, "1729 16986 5 21 -1 24 -1 25 -2 24 1 16"], [5, "1682 17051 21 -1 22 -10 24 -11"], [5, "1790 16924 2 20 -12 21 -13 20 -12 11"], [5, "1798 16944 16 18 19 15 23 5 13 2"], [5, "1773 16992 24 -3 14 -3"], [5, "1754 17012 4 23 -3 24 -3 20"], [5, "1764 17016 22 -4 2 20 0 24 -5 23 -17 -7"], [5, "1762 17040 15 -4"], [5, "1766 17055 15 -3"], [5, "1804 17016 4 22 1 17"], [5, "1827 16996 6 19 1 24 0 24 0 24 -24 -5"], [5, "1984 16983 -7 22 -16 18 -17 16 -20 15 -19 10"], [5, "1954 16946 21 12 13 20 10 22 12 21 13 20 16 16 23 8 15 6"], [5, "2156 16977 24 -2 23 -3 -4 24 -9 22 -12 21 -19 16 -24 7"], [5, "2152 17002 18 16 17 18 17 26"], [5, "2219 16972 23 -1 24 -6 7 15 -7 24 -10 22 -13 20 -19 16 -17 9"], [5, "2215 16993 15 15 14 20 14 19 16 18 23 8 17 4"], [5, "2383 16929 2 20 -10 22 -13 21 -20 25"], [5, "2379 16971 28 -9"], [5, "2366 16997 23 -5 15 -4"], [5, "2352 17030 23 -5 26 -7"], [5, "2373 17003 10 20 -1 25 0 22 22 -16"], [5, "2443 16966 24 -2 23 -7 14 -1"], [5, "2464 16925 4 21 -8 23 -8 23 0 16 24 -5 29 -3"], [5, "2436 17035 24 -2 24 -4 24 -3 14 3"], [5, "2474 16981 7 17 -1 25 0 24 0 19"], [5, "2417 16953 14 16"], [5, "2400 17005 23 -5 -2 22 6 22 -2 11"], [5, "2402 17054 24 2 22 10 22 10 23 5 30 -5"], [5, "2668 16919 6 21 -5 13"], [5, "2628 16938 4 22 15 6 23 -5 24 -3 13 -4"], [5, "2713 16929 0 22 -6 18"], [5, "2584 17024 22 0 24 -5 23 -5 15 0"], [5, "2605 16983 9 21 -2 24 -1 24 1 26"], [5, "2646 16979 5 20 -2 24 -1 24 -1 23 -3 17"], [5, "2616 17048 21 -4"], [5, "2617 17076 22 -6"], [5, "2686 16974 1 21 -10 22 -9 12"], [5, "2688 17008 23 -8 20 4 -15 18"], [5, "2690 17024 4 21 -10 22 -18 15 -8 4"], [5, "2696 17050 13 20 18 16 24 5"], [5, "2888 16978 -6 22 -15 19 -18 16 -19 15 -20 11"], [5, "2856 16944 21 11 14 20 11 21 11 21 14 20 15 18 23 7 20 7"], [5, "3061 16947 24 2 24 -4 24 -4 20 -1"], [5, "3060 16978 12 19 4 24 5 20"], [5, "3071 16980 19 0 24 -5 24 -3 11 16 -5 24 -5 23"], [5, "3086 17006 24 -4 20 -1"], [5, "3101 16982 7 19 -4 26"], [5, "3080 17039 23 -6 27 -5"], [5, "3033 17019 11 20 -1 24 8 16 24 -6 23 -5 24 -4 24 -2 17 -5"], [5, "3170 17010 9 18 -2 25 -3 24 -1 15"], [5, "3253 16988 23 -1 24 -5 22 -2"], [5, "3290 16921 10 14 -2 24 -2 25 -2 24 -3 24 -2 24 -4 24 -1 15"], [5, "3288 16996 -8 21 -13 20 -14 20 -12 12"], [5, "3302 17005 16 14"], [5, "3399 16940 -22 5 -27 16"], [5, "3335 16955 7 21 -4 24 -5 23 -9 23 -13 21 -9 9"], [5, "3344 17002 24 -5 22 0 -7 24 -10 21 -16 18 -21 12 -12 3"], [5, "3338 17015 15 18 13 20 17 18 22 8 12 2"], [5, "3511 17068 10 17 -8 18 -5 7"], [5, "3614 16948 23 -6 -1 19 4 21 4 20 -19 -5"], [5, "3600 16946 11 20 2 24 1 24 1 24 -1 24 -1 28"], [5, "3682 16973 24 -1 23 -7 15 -1"], [5, "3702 16931 7 17 -6 23 -9 23 -17 21"], [5, "3702 16999 2 24 -2 24 -2 21"], [5, "3707 17002 22 -5 8 20 2 24 2 24 -22 -1"], [5, "3705 17027 16 -4"], [5, "3703 17044 18 -4"], [5, "3654 16969 13 14"], [5, "3640 17024 23 -6 0 19 8 22 -2 10"], [5, "3640 17069 24 2 22 8 23 8 23 6 24 -3 17 -4"], [5, "3826 16931 20 19"], [5, "3817 16977 18 16"], [5, "3834 17075 -3 -21 10 -23 9 -22 4 -8"], [5, "3870 16934 -4 22 -3 17"], [5, "3880 16942 23 -6 24 -3 24 -3 2 18 -6 7"], [5, "3890 16960 -5 20 -12 11"], [5, "3922 16959 22 18"], [5, "3867 17013 24 -2 24 -3 24 -3 24 -2 8 3"], [5, "3904 16987 7 20 1 24 0 25 0 24 3 19"], [5, "3907 17015 -12 21 -17 17 -19 15 -8 4"], [5, "3919 17015 15 19 17 18 19 13 28 6"], [5, "4065 16952 22 12 5 7"], [5, "4053 16992 24 17"], [5, "4074 17095 -1 -23 11 -22 9 -22"], [5, "4109 16998 24 -5 22 -9 14 -3"], [5, "4102 17025 23 -4 23 -8 23 -8 20 -3"], [5, "4109 16944 15 14 4 24 7 23 7 23 11 22 13 20 17 17 17 -3 5 -30"], [5, "4175 17025 -3 22 -15 18 -20 15 -21 9"], [5, "4159 16945 22 16"], [5, "4342 16920 21 12 7 10"], [5, "4304 16978 23 0 24 -5 23 -5 32 -5"], [5, "4310 17030 23 0 24 -5 23 -7 15 -1"], [5, "4352 16985 9 15 0 25 -1 24 -5 25"], [5, "4270 17085 23 4 23 -4 24 -4 25 -3 24 -3 24 -2 24 -2 15 7"], [5, "4516 16938 9 22 4 24"], [5, "4527 16937 22 -3 22 2 -4 23 -4 23"], [5, "4527 16964 22 -4"], [5, "4529 16982 20 -3"], [5, "4494 17006 24 0 23 -5 24 -5 12 1"], [5, "4538 17005 6 20 3 30"], [5, "4546 17031 25 -3"], [5, "4514 17019 0 21 -14 20 -17 17"], [5, "4520 17039 16 13 21 13 22 10 23 9 23 3 25 -4 8 -2"], [5, "4589 16940 24 0 24 -7 13 0"], [5, "4600 16947 -5 23"], [5, "4586 16966 7 22 -2 24 0 15"], [5, "4597 16970 23 -4 20 2 1 24 -1 25 -1 11"], [5, "4605 16981 8 19 -3 24 -11 22 -22 11"], [5, "4624 17035 19 15 7 13"], [5, "4797 16935 22 18"], [5, "4752 16965 -7 21 -3 15"], [5, "4759 16970 22 1 24 -4 24 -2 24 -1 -1 18 -7 8"], [5, "4773 16995 16 12"], [5, "4757 17022 23 16"], [5, "4736 17055 23 0 24 -3 24 -2 24 -3 25 -1 21 4"], [5, "4810 16989 10 18 -5 23 -5 24 -11 21 -18 17 -22 10 -21 5"], [5, "4823 17074 19 15 14 19"], [5, "4945 16958 9 22 1 24 -2 24 -1 24 1 22"], [5, "4960 16959 23 -4 11 13 1 24 0 25 1 24 -1 30"], [5, "4961 17012 20 -4"], [5, "4959 17065 23 -5"], [5, "5007 16995 23 1 24 -3 25 -4 24 -3 13 2"], [5, "5060 16936 11 18 -1 24 1 24 1 24 1 25 1 24 0 23 -15 1 -18 -8"], [5, "5019 17021 19 15 5 9"], [5, "5178 16949 23 -2 24 -5 -6 18 -7 8"], [5, "5196 16969 20 15"], [5, "5156 17001 23 -3 24 -5 24 -4 -2 22"], [5, "5197 17001 7 17 0 24 -1 24 -10 18 -18 -10"], [5, "5248 16944 24 -2 24 -4 24 -1 9 2"], [5, "5273 16948 -8 26"], [5, "5252 16976 7 21 -2 24 -2 32"], [5, "5260 16977 24 -3 23 -1 2 23 1 24 0 24 -1 10"], [5, "5271 16991 12 17 -2 24 -4 24 -11 21 -20 13 -13 4"], [5, "5293 17064 18 16 9 17"], [5, "5418 16945 10 21 6 24"], [5, "5446 16929 10 16 2 24 2 22"], [5, "5493 16918 3 21 -9 22 -10 17"], [5, "5496 16955 23 -5 28 -7"], [5, "5507 16964 22 16"], [5, "5446 17000 9 21 -2 24 2 11"], [5, "5456 17003 22 -3 23 -7 10 18 1 25 -1 23"], [5, "5472 17014 9 19 -3 24 -11 21 -19 14 -17 5"], [5, "5487 17040 7 21 2 24 22 8 24 -1 19 -11 -2 -28"], [5, "5671 17091 -10 17 -19 0 -11 -15 8 -18 19 -2 12 20"], [14, "290 13249 29 1 29 2 28 1 29 1 28 1 28 1 28 0 29 0 28 0 30 0 29 0 30 1 30 0 30 2 31 1 30 2 30 2 30 2 30 1 29 2 30 0 29 0 29 -1 29 -2 30 -1 29 -2 30 -3 31 -1 31 -2 31 -1 32 0 32 -1 32 0 32 1 32 0 32 0 31 -1 31 0 30 -2 30 -1 30 -1 29 -1 30 -1 29 -1 29 0 30 1 29 1 30 2 30 2 30 3 31 2 30 2 30 2 30 1 30 1 30 0 29 -1 28 0 29 -1 28 0 28 -1 28 0 28 1 29 0 29 1 29 1 30 0 30 0 30 0 31 -1 32 -2 31 -2 31 -2 31 -3 31 -2 31 -2 31 -1 30 -1 30 0 30 0 30 1 30 1 30 1 30 1 31 1 31 1 31 0 32 0 31 0 32 0 31 -1 32 1 30 0 31 1 30 2 29 2 29 2 29 2 29 2 28 1 28 1 28 1 29 0 29 -1 29 -2 29 -1 30 -2 30 -2 30 -1 30 -2 31 0 29 -1 30 0 30 0 29 0 29 0 29 0 29 -1 29 -1 29 -1 29 -2 30 -2 30 -1 31 -1 31 -1 32 1 32 0 32 2 32 2 32 2 31 2 32 2 31 2 30 2 31 0 30 1 29 0 30 0 29 -1 30 0 30 0 29 0 30 1 31 0 30 1 31 1 30 1 31 1 30 0 30 -1 30 -1 29 -2 29 -2 28 -2 28 -3 28 -2 28 -2 28 -1 29 -1 28 0 29 0 30 1 29 1 31 0 30 1 31 1 31 0 31 0 31 0 31 -1 31 0 30 0 30 0 30 1 30 1 30 2 29 2 31 2 30 2 31 2 31 2 31 1 32 0 31 0 32 -1 32 -1 31 -1 32 -2 30 3 30 4 27 12 26 13 21 20 20 21 14 25 12 27 7 29 3 29 1 28 -1 29 0 28 -1 28 0 28 0 29 0 29 0 29 0 30 0 31 -1 31 -1 32 -1 32 -1 32 -1 32 -2 32 -1 31 -1 31 -1 30 0 30 1 30 1 30 1 30 1 30 2 31 2 31 2 31 2 31 1 31 1 31 1 31 1 30 0 29 0 29 -1 28 0 28 0 28 0 27 0 28 0 28 1 29 0 29 1 30 1 30 1 31 1 31 0 30 0 31 -1 30 -1 30 -1 29 -2 29 -2 30 -2 29 -2 30 -2 31 -2 30 -1 32 -1 32 0 32 0 33 0 32 1 32 0 32 1 31 1 30 0 30 1 29 0 29 0 29 -1 28 0 29 0 29 -1 30 0 30 1 30 0 30 1 30 1 30 2 30 2 29 2 28 2 29 2 28 1 28 1 28 1 28 0 29 0 29 0 30 -1 31 -2 31 -1 32 -1 32 -1 32 -1 32 -1 31 0 31 -1 30 0 31 0 29 1 30 0 30 -1 31 0 30 -1 31 -1 31 -1 32 -1 31 -2 32 -2 31 -1 30 -2 30 0 30 -1 29 0 28 1 28 0 27 2 28 1 28 2 28 2 29 1 30 2 30 -3 30 -4 30 -11 27 -13 27 -19 24 -21 20 -25 17 -26 13 -28 8 -30 4 -29 2 -29 0 -29 0 -29 1 -29 2 -29 2 -29 2 -30 3 -29 2 -31 2 -30 1 -31 1 -32 1 -32 0 -32 -1 -32 -1 -32 -1 -31 -1 -32 -1 -31 0 -30 0 -31 0 -30 0 -29 1 -30 0 -30 0 -29 -1 -30 -1 -30 -2 -30 -2 -30 -2 -31 -2 -30 -2 -31 -2 -30 -1 -31 -1 -30 0 -29 1 -30 1 -28 2 -29 2 -28 1 -28 2 -28 1 -28 0 -28 1 -29 0 -29 -1 -29 0 -30 1 -30 0 -31 1 -31 1 -31 2 -31 2 -30 1 -31 2 -31 1 -30 1 -30 0 -30 -1 -30 -1 -30 -2 -29 -2 -31 -2 -30 -2 -31 -2 -31 -1 -31 -1 -32 -1 -31 0 -32 0 -32 1 -32 0 -31 0 -31 -1 -30 0 -30 -1 -29 -1 -30 -2 -28 -1 -29 0 -28 0 -29 0 -29 1 -28 2 -30 2 -29 2 -30 3 -30 2 -30 2 -30 1 -30 1 -30 0 -29 0 -30 0 -29 -1 -29 -1 -28 0 -29 -1 -28 0 -29 1 -29 0 -30 1 -30 0 -30 0 -31 0 -31 -1 -31 -1 -32 -2 -32 -2 -32 -2 -32 -3 -31 -2 -31 -1 -31 -1 -31 -1 -30 0 -30 1 -30 1 -29 1 -30 2 -30 1 -30 1 -30 1 -31 0 -31 0 -31 0 -30 0 -31 0 -31 0 -30 1 -30 1 -30 1 -29 2 -28 2 -29 2 -28 2 -28 1 -27 1 -29 0 -28 -1 -29 -1 -29 -2 -29 -2 -30 -2 -31 -1 -30 -2 -31 -1 -30 -1 -31 0 -31 0 -30 0 -30 0 -30 0 -30 0 -29 -1 -30 -1 -30 -1 -29 -2 -31 -1 -30 -1 -31 -1 -31 0 -32 0 -32 1 -32 2 -32 2 -32 3 -31 2 -31 2 -31 2 -31 1 -29 1 -30 0 -29 0 -29 -1 -29 0 -28 -1 -29 0 -29 0 -29 1 -30 0 -30 1 -30 1 -30 1 -30 0 -30 0 -30 -3 -29 -6 -28 -10 -26 -16 -24 -18 -20 -23 -18 -24 -12 -29 -11 -28 -4 -30 -4 -29 1 -30 0 -29 0 -29 -1 -29 -2 -29 -1 -29 -2 -30 -2 -30 -1 -30 -2 -30 -1 -31 -1 -30 0 -29 0 -29 0 -29 0 -28 0 -28 0 -28 0 -27 0 -29 -1 -28 -1 -30 -1 -30 -1 -30 -1 -31 -1 -32 -1 -32 -1 -31 0 -32 0 -31 1 -31 1 -30 1 -30 2 -30 2 -30 2 -30 2 -31 2 -30 1 -32 1 -31 1 -32 0 -31 0 -32 0 -31 0 -31 -1 -30 0 -30 -1 -28 0 -29 0 -28 1 -27 0 -28 1 -28 1 -29 0 -29 1 -29 0 -30 -1 -30 -1 -31 -1 -30 -1 -30 -2 -30 -2 -29 -2 -29 -2 -29 -2 -29 -1 -29 -1 -30 -1 -29 0 -31 0 -31 1 -31 0 -32 1 -33 1 -32 1 -32 1 -32 0 -32 1 -31 0 -30 0 -30 -1 -30 0 -29 0 -29 0 -29 0 -30 1 -30 1 -30 1 -30 2 -31 2 -30 2 -30 2 -30 1 -30 1 -28 1 -29 1 -28 0 -27 -1 -28 -1 -28 -1 -28 -1 -29 -2 -29 -1 -30 -2 -31 -1 -31 0 -31 -1 -32 0 -31 0 -31 0 -31 0 -31 0 -30 0 -30 -1 -30 0 -29 -1 -31 -1 -30 -2 -31 -1 -32 -2 -31 -1 -32 -1 -32 1 -32 4 -31 7 -30 14 -27 15 -26 23 -20 23 -19 29 -12 28 -12 31 -3 31 -3 31 -1 31 -1 31 -1 15 -1"], [9, "470 18005 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "405 17849 3 31 2 31 2 31 1 31 2 31 1 18"], [10, "337 17957 22 21 23 21 23 21 23 -12 20 -23 21 -23 10 -11"], [10, "299 18100 31 -2 31 -2 31 -1 31 -1 30 -2 31 -1 31 -1 12 0"], [11, "720 18121 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "914 17869 35 -13 38 -8 7 31 -11 9"], [3, "908 17916 35 -7 39 -5 20 1"], [3, "890 17854 11 35 -1 40 22 28 39 5 39 -4 27 -21 -3 -29"], [3, "824 18020 38 5 40 -6 39 -4 40 -3 40 -3 39 -2 30 11"], [3, "975 17976 17 29 0 40 0 39 -17 27 -34 -17"], [3, "892 18040 31 33"], [3, "1210 17905 11 35 1 38 38 -10 39 -8 39 -7 38 -9"], [3, "1381 17890 10 34 -11 38 -2 16"], [3, "1282 17826 24 16 -1 40 -1 39 0 40 -1 40 -1 39 -9 28"], [3, "1209 18021 18 32 -5 40 32 0 38 -10 39 -6 39 -6 16 3"], [3, "1387 18018 17 33 3 39 2 31"], [3, "1589 18068 18 26 -13 29 -9 13"], [3, "1825 17835 -1 33 -25 31 -27 28 -18 12"], [3, "1826 17882 38 -10 39 -2 -18 36 -22 32 -28 29 -31 23 -35 19 -31 7"], [3, "1813 17911 35 17 31 24 33 22 36 16 39 -1 26 -4"], [3, "1781 18015 18 30 6 39 8 26"], [3, "1803 18011 38 -1 39 -7 38 1 7 32 -7 39 -19 20"], [3, "1822 18058 39 -7 31 0"], [3, "1846 18015 10 37 -5 35"], [3, "1821 18103 36 -7 41 -5"], [3, "2161 17847 4 32 -21 33 -23 32 -37 37"], [3, "2134 17933 5 39 -2 39 -5 39 1 27"], [3, "2214 17880 2 34 -19 35 -27 30"], [3, "2232 17833 29 23 22 33 25 31 34 18 42 7"], [3, "2186 17985 35 -2 39 -10 34 -7 4 34 -7 39 -15 36 -40 -14"], [3, "2217 17994 1 32 -21 34 -34 36"], [3, "2572 17906 37 -1 39 -9 29 -2"], [3, "2566 17829 9 28 -8 39 -9 38 -6 39 32 -7 38 -8 39 -5 38 4 -6 39 -10 39 -12 38 -28 13 -26 -18"], [3, "2479 18024 38 0 39 -7 40 -6 39 -3 19 7"], [3, "2870 17833 15 34 0 40 -3 40 -4 39 -5 39 -7 46"], [3, "2895 17839 26 3 40 -7 39 -8 39 -6 22 17 0 40 0 40 1 40 0 40 0 40 -7 38 -37 -7 -15 -6"], [3, "2924 17894 38 -2 49 -8"], [3, "2917 17942 14 33 6 36"], [3, "2936 17952 37 -12 30 11 -16 31"], [3, "2946 17993 37 -9 24 2"], [3, "3327 17827 14 31 -2 40 -7 26"], [3, "3357 17877 38 -9 30 -3"], [3, "3268 17870 18 33 -2 33"], [3, "3209 17955 39 -1 38 -8 40 -6 39 -6 39 -5 40 -5 27 5"], [3, "3331 17942 12 31 -1 40 -2 29"], [3, "3286 17966 -10 38 -11 22"], [3, "3401 17957 -4 35 -20 33 -26 31 -30 26 -35 20 -44 20"], [12, "427 18409 0 27 0 27 0 27 0 27 1 27 0 15"], [12, "368 18496 20 20 19 19 20 20 21 -10 19 -19 20 -18 9 -9"], [12, "332 18618 27 0 26 0 27 0 27 0 27 0 27 1 27 0 11 0"], [13, "871 18412 26 -10 29 -7 -3 30"], [13, "863 18440 26 -6 29 -6 14 1"], [13, "850 18402 9 26 0 30 19 19 29 1 30 -4 16 -19 -3 -19"], [13, "808 18525 28 2 29 -5 29 -5 29 -4 30 -3 29 -4 20 7"], [13, "921 18491 14 22 1 29 1 30 -13 18 -25 -11"], [13, "860 18535 24 23"], [13, "1096 18437 8 26 2 28 29 -9 28 -6 30 -5 25 -6"], [13, "1224 18417 8 26 -7 29 -2 11"], [13, "1151 18373 18 12 0 30 0 30 0 29 0 30 0 30 -6 17"], [13, "1094 18516 14 24 -3 29 25 -2 29 -7 30 -5 38 -2"], [13, "1223 18512 13 24 3 30 1 21"], [13, "1421 18378 -3 27 -3 26 -4 27 -3 27 -3 26 -3 27 -3 27 -2 12"], [13, "1421 18379 27 -1 26 0 27 0 26 6 18 20 3 26 -8 26 -18 19 -26 8 -27 1 -27 0 -34 -1"], [13, "1595 18386 -3 27 -3 27 -3 27 -3 26 -3 27 -3 27 -3 27 -2 12"], [13, "1597 18387 13 24 13 23 13 24 13 24 13 23 13 24 13 23 13 23 6 11"], [13, "1728 18386 -3 27 -3 27 -3 26 -3 27 -3 27 -3 27 -3 27 -1 12"], [13, "1912 18434 -11 -24 -19 -19 -26 -6 -27 2 -23 13 -19 19 -13 23 -10 26 -4 26 0 27 8 26 14 23 22 15 27 2 27 -6 21 -16 17 -21 7 -34"], [13, "1854 18510 27 0 21 0"], [13, "2156 18379 -27 3 -27 12 -32 10"], [13, "2053 18443 27 1 29 -6 29 -6 23 0"], [13, "2109 18399 11 6 -1 29 -1 30 -2 29 -2 30 -1 29 -1 22"], [13, "2111 18444 -11 28 -18 23 -21 21 -15 13"], [13, "2127 18475 27 20"], [13, "2161 18442 11 20 4 30 4 28"], [13, "2184 18450 25 -7 28 -2 5 24 -12 23"], [13, "2184 18506 27 -7 32 1"], [13, "2403 18378 -3 27 -2 27 -3 27 -3 27 -2 26 -3 27 -2 27 -1 11"], [13, "2402 18378 27 -1 27 0 27 0 26 6 18 19 5 27 -8 25 -18 19 -25 9 -27 1 -27 0 -35 -1"], [13, "2579 18376 -3 27 -2 27 -3 27 -3 27 -3 27 -2 27 -3 27 -2 12"], [13, "2579 18377 27 -1 27 0 27 3 22 15 14 23 8 25 0 27 -3 27 -10 25 -13 24 -19 19 -24 11 -27 2 -27 0 -22 0"], [13, "2754 18380 -3 27 -2 27 -3 27 -3 27 -2 27 -3 26 -2 27 -2 12"], [13, "2754 18380 27 0 27 0 27 0 27 0 15 0"], [13, "2744 18475 27 0 27 0 23 0"], [5, "794 18770 11 18 7 18"], [5, "807 18773 22 -8 10 13 -7 12"], [5, "816 18804 29 -7"], [5, "821 18802 8 21 1 24 -3 13"], [5, "831 18830 19 -6"], [5, "793 18826 11 19 1 24"], [5, "786 18878 19 -1 23 -9 29 -14"], [5, "868 18756 22 -4 23 0 -2 24 -2 24 -6 10"], [5, "874 18790 22 -6"], [5, "876 18817 24 -9"], [5, "856 18755 10 18 3 24 1 24 1 25 -1 24 0 24 18 -7 13 -12"], [5, "924 18811 -3 18 -15 13"], [5, "876 18821 14 13 16 18 17 18 22 9 23 3"], [5, "1036 18777 23 -7 -1 19 5 21 3 20 -18 -5"], [5, "1017 18775 11 19 3 24 2 25 2 24 -1 24 1 26"], [5, "1098 18802 24 -1 23 -8 14 -2"], [5, "1119 18759 7 17 -4 24 -9 22 -16 21"], [5, "1120 18827 3 24 -2 24 -2 20"], [5, "1124 18827 22 -6 8 20 3 24 2 24 -22 -2"], [5, "1127 18849 16 -4"], [5, "1128 18870 17 -4"], [5, "1073 18799 13 13"], [5, "1061 18850 23 -7 0 20 9 21 -2 9"], [5, "1063 18898 23 1 23 7 24 8 23 5 24 -3 14 -4"], [5, "1305 18749 10 19 -2 24 -6 26"], [5, "1263 18773 21 23"], [5, "1359 18756 -2 18 -22 19"], [5, "1266 18824 24 1 24 -2 24 -4 22 1 5 19 -6 23 -13 23"], [5, "1255 18858 23 2 24 -3 24 -2 12 2"], [5, "1257 18894 19 1 24 -2 24 -2 24 -2 12 4"], [5, "1513 18748 20 20"], [5, "1576 18734 -2 19 -15 15"], [5, "1460 18789 23 2 23 -4 24 -5 24 -3 24 -3 24 -3 22 -1 12 4"], [5, "1493 18814 7 21 -1 24 -3 24 -3 22"], [5, "1505 18820 22 -8 12 11 1 24 1 24 0 24 -22 -1"], [5, "1502 18843 21 -4"], [5, "1502 18868 21 -4"], [5, "1562 18817 6 21 0 24 0 13"], [5, "1593 18793 7 17 1 25 1 24 1 24 0 25 -19 -5 -7 -6"], [5, "1729 18751 23 0 24 -5 23 -1 -8 24"], [5, "1728 18783 21 -1 23 -5 24 -4 9 3"], [5, "1714 18750 7 20 -1 24 -4 24 -6 23 -8 23 -11 21 -18 23"], [5, "1746 18794 14 16"], [5, "1796 18785 -3 20 -10 10"], [5, "1734 18825 24 0 23 -5 24 -5 17 0"], [5, "1719 18866 23 -1 24 -4 24 -4 24 -3 24 -2 13 4"], [5, "1749 18833 9 19 -3 24 -9 23 -19 17"], [5, "1790 18828 7 20 2 24 1 24 4 29"], [5, "1935 18769 24 -2 23 -5 24 -4 24 -3 21 2"], [5, "1957 18752 13 18 3 11"], [5, "2004 18737 4 20 -6 18"], [5, "1953 18785 10 20 5 17"], [5, "1965 18787 21 -1 24 -6 11 14 -7 26"], [5, "1969 18803 23 -7 9 0"], [5, "1972 18820 23 -6 10 -3"], [5, "1920 18841 23 -1 24 -4 24 -5 24 -3 24 -3 27 2"], [5, "1974 18824 -5 20 -15 19 -19 15 -22 10 -8 3"], [5, "2016 18834 20 13 19 15 24 3 13 2"], [5, "1965 18860 3 24 1 11"], [5, "1968 18863 23 -2 23 -4 11 16 -7 17 -13 -7"], [5, "1985 18846 7 18 1 24 0 24 1 13"], [5, "2169 18759 22 -9 16 8 -8 12"], [5, "2167 18782 23 -6 18 0"], [5, "2153 18753 6 20 -3 24 -7 24 -11 21 -6 8"], [5, "2164 18805 8 23 4 17"], [5, "2173 18809 22 -5 11 14 -7 8"], [5, "2175 18839 22 -8 12 0"], [5, "2242 18726 20 14"], [5, "2226 18762 24 -2 24 -6 9 -1"], [5, "2225 18773 11 13"], [5, "2264 18758 -1 21 -5 9"], [5, "2218 18796 23 -2 24 -4 24 -5 10 1"], [5, "2230 18824 24 -2 24 -5 22 1"], [5, "2247 18796 8 19 1 30"], [5, "2193 18876 24 1 24 -5 21 -1"], [5, "2212 18844 10 19 1 24 -3 13"], [5, "2159 18907 23 1 24 -3 24 -3 24 -2 25 -1 27 4"], [5, "2395 18749 2 20 -11 21 -13 20 14 8 14 -4"], [5, "2411 18789 -4 21 -15 19 -13 19 21 -2 15 -5"], [5, "2359 18888 21 -2 22 -11 18 -10"], [5, "2480 18754 -4 17 -18 16 -13 8"], [5, "2431 18796 9 20 0 24 -2 24 7 14 23 -18"], [5, "2448 18827 24 -4 23 -9 10 -1"], [5, "2463 18788 10 19 4 23 7 23 11 22 18 16 14 -11 4 -25"], [5, "2649 18757 21 -8 24 -5 -3 23"], [5, "2647 18781 21 -5 24 -4 11 0"], [5, "2634 18745 7 21 0 25 15 15 24 2 23 -4 13 -15 -2 -15"], [5, "2598 18846 23 2 24 -4 24 -4 24 -3 24 -2 24 -3 15 6"], [5, "2691 18817 10 18 0 24 0 24 -11 14 -19 -9"], [5, "2638 18853 18 19"], [5, "2839 18776 6 22 3 22 23 -7 23 -6 24 -4 19 -5"], [5, "2939 18762 6 21 -8 31"], [5, "2878 18725 14 10 0 25 0 24 -1 24 0 24 -1 25 -5 11"], [5, "2839 18839 10 20 -3 23 21 -3 24 -6 23 -4 29 -2"], [5, "2937 18840 10 19 2 24 1 17"], [5, "3061 18881 11 17 -8 18 -5 7"], [5, "3220 18729 24 18"], [5, "3181 18767 23 1 24 -4 24 -3 24 -4 11 3"], [5, "3242 18766 -6 19 -25 18"], [5, "3214 18779 21 10 14 13"], [5, "3193 18788 5 22 14 8 23 -6 24 -3 9 -4"], [5, "3267 18777 4 22 -3 23"], [5, "3170 18846 8 21 1 24 2 17"], [5, "3184 18845 23 -1 23 -5 24 -3 24 -2 14 13 -2 24 -4 24 -23 -6"], [5, "3223 18823 3 19 -10 22 7 11 26 -7"], [5, "3250 18848 14 26"], [5, "3430 18754 22 -1 24 -5 22 4 -11 20"], [5, "3426 18787 20 -1 24 -4 28 -1"], [5, "3416 18754 6 20 -4 24 -5 24 -7 23 -10 22 -13 20 -14 15"], [5, "3440 18799 13 15"], [5, "3488 18790 -4 19 -9 8"], [5, "3432 18824 23 0 24 -5 24 -4 12 1"], [5, "3415 18863 23 -1 24 -4 24 -3 24 -3 30 3"], [5, "3445 18833 8 20 -4 23 -11 22 -17 13"], [5, "3482 18825 7 20 0 24 -1 24 2 24"], [5, "3610 18746 9 22 1 24 0 24 -1 25 -2 24 -2 24 1 13"], [5, "3626 18749 23 -1 23 -4 24 -4 24 -3 18 6 2 19 0 25 1 24 1 24 2 24 0 23 0 24"], [5, "3664 18756 -2 21 -15 19 -12 12"], [5, "3667 18782 23 -7 4 12 -13 21 -18 16 -21 12 -13 3"], [5, "3655 18795 19 13 21 13 23 7 12 -1"], [5, "3674 18832 16 12"], [5, "3671 18854 22 21"], [5, "3624 18894 15 -5 24 -2 24 -2 24 -3 19 3"], [5, "3853 18761 12 18 1 24 -1 25 -4 24 -8 22 -15 20 -15 12"], [5, "3912 18740 10 19 -1 24 -5 11"], [5, "3870 18809 24 -2 23 -5 23 -4"], [5, "3869 18847 23 -5 24 -6 19 2 0 24 -1 24 1 25 3 8"], [5, "4121 18738 2 18 -16 25"], [5, "4089 18780 8 22 -1 24 -2 24 -2 24 0 23"], [5, "4102 18788 23 -2 24 -6 21 0 3 18 1 24 0 24 0 25 0 24 -19 0"], [5, "4100 18825 22 -6 24 -1"], [5, "4100 18856 23 -6 25 0"], [5, "4097 18894 22 -5 24 -2 16 2"], [5, "4306 18784 23 -2 31 -6"], [5, "4274 18825 24 -1 23 -7 24 -6 9 1"], [5, "4328 18826 -12 19 -11 22 13 4 22 -10 10 -2"], [5, "4345 18842 15 19 1 8"], [5, "4366 18815 23 -3 23 -7 22 -6 4 20 -3 24 -4 24 -9 22 -20 -1 -11 -7"], [5, "4392 18746 8 19 -3 24 -4 25 -6 23 -9 23 -11 21 -19 25"], [5, "4542 18751 24 18"], [5, "4501 18803 23 -1 23 -9 5 12 -14 20 -16 18 -18 16 -12 7"], [5, "4538 18837 3 24 -3 24 -1 25"], [5, "4567 18817 -7 18"], [5, "4556 18835 16 18"], [5, "4596 18753 10 15 0 25 -1 24 -1 24 -2 25 -2 24 -1 29"], [5, "4609 18812 19 11 21 12 5 8"], [5, "4796 18744 2 20 -14 20 -15 19 -18 16 -19 14 -14 8"], [5, "4810 18767 12 17 18 17 18 15 22 8 25 3"], [5, "4767 18832 24 0 24 -4 22 -1"], [5, "4762 18865 23 1 24 -4 25 -2"], [5, "4794 18837 8 17 -1 25 -4 19"], [5, "4735 18906 24 1 24 -3 24 -2 24 -1 24 0 13 5"], [5, "4997 18909 -10 17 -19 1 -10 -16 7 -18 19 -2 13 21"], [12, "425 19245 11 25 11 24 13 23 27 8 26 8 10 10 -25 11 -24 10 -17 19 -8 25 -8 25 -12 -12 -11 -24 -13 -24 -25 -10 -26 -7 -18 -10 24 -10 25 -10 18 -16 8 -25 8 -25 4 -13"], [13, "852 19214 0 26 -18 24 -14 12"], [13, "856 19246 30 -3 29 -8 28 -4"], [13, "842 19273 12 24 8 34"], [13, "856 19272 28 -3 29 -6 19 14 -8 28 -11 6"], [13, "863 19298 28 -9 13 1"], [13, "867 19325 27 -6 16 2"], [13, "861 19332 -2 24 -19 23 -23 19 -22 12"], [13, "873 19350 29 -5 25 4 -11 27 -17 24 -25 16 -28 10 -16 2"], [13, "862 19367 24 15 23 19 24 17 28 8 38 0"], [13, "1095 19234 1 25 -21 29"], [13, "1097 19265 29 -6 37 -8"], [13, "1062 19307 28 -1 29 -7 29 -6 35 -3"], [13, "1091 19328 7 27 -2 35"], [13, "1103 19338 27 -9 29 -5 13 20 -1 29 -25 -2"], [13, "1122 19210 13 18 0 30 0 30 -1 29 -1 30 -1 30 -3 29 1 17"], [13, "1193 19266 10 26 -1 30 1 25"], [13, "1232 19212 13 21 0 29 -1 30 1 29 1 30 1 30 -7 21 -29 -12"], [13, "1431 19257 1 25 -14 20"], [13, "1438 19281 29 -5 28 -9 11 -1"], [13, "1462 19222 13 21 0 30 -4 34"], [13, "1416 19320 29 -3 29 -7 29 -5 34 0"], [13, "1449 19323 2 25 -16 25 -15 12"], [13, "1477 19319 7 24 2 30 22 16 29 -3 7 -23 -1 -20"], [13, "1368 19238 30 24"], [13, "1341 19316 28 -9 19 7 -8 28 13 26 -3 14"], [13, "1349 19400 28 -3 29 -1 28 9 29 9 29 7 29 4 29 -4 16 -5"], [13, "1675 19228 28 2 29 -4 29 -5 26 -1"], [13, "1761 19255 1 26 -12 27 -18 23 -23 19 -24 14"], [13, "1696 19281 23 18 23 20 22 20 18 25"], [13, "1648 19219 11 17 0 29 0 30 0 30 -1 29 -3 30 12 15 29 -3 29 -1 30 -1 29 0 28 7"], [13, "1950 19230 25 30"], [13, "2015 19211 3 27 -12 28 -12 27 -14 26 -16 25 -19 22 -21 21 -31 22"], [13, "1918 19295 26 4 30 -5 29 -4 29 -5 29 -4 5 15 -4 29 -5 30 -7 29 -13 26 -24 -5 -15 -9"], [13, "1988 19328 25 28"], [13, "2254 19199 25 18"], [13, "2196 19245 29 0 30 -5 29 -3 30 -2 30 4"], [13, "2234 19265 12 26 2 12"], [13, "2239 19265 29 -3 28 0 -9 23"], [13, "2254 19294 28 -7 22 1"], [13, "2190 19320 11 26 -3 29 -2 30"], [13, "2207 19323 25 0 29 -4 29 -4 30 -2 28 2 2 29 -2 29 -6 29 -25 0 -11 -6"], [13, "2231 19345 12 25 4 17"], [13, "2246 19344 28 -1 27 2 -2 23"], [13, "2250 19382 27 -7 22 2"], [13, "2469 19229 25 16 7 10"], [13, "2450 19283 29 22"], [13, "2473 19418 -3 -25 12 -28 12 -26 6 -14"], [13, "2532 19237 29 -1 29 -7 26 -3"], [13, "2536 19269 29 -2 29 -8 16 0"], [13, "2557 19197 13 21 1 29 -3 39"], [13, "2508 19302 29 -1 29 -7 30 -5 29 -5 30 -2 10 4"], [13, "2536 19321 10 26 0 29 -2 30 -2 19"], [13, "2558 19325 27 -5 29 -4 3 29 4 30 3 30 -9 24 -21 -9"], [13, "2555 19358 34 -6"], [13, "2555 19383 35 -6"], [13, "2734 19230 11 26 0 30 1 29 -1 30 -3 30 0 33"], [13, "2749 19231 27 1 30 -4 29 -4 29 -2 15 12 1 30 1 30 2 30 2 30 3 30 -1 34"], [13, "2799 19243 -4 26 -19 22 -10 10"], [13, "2800 19270 29 -8 1 19 -17 24 -24 19 -30 10"], [13, "2793 19280 23 16 25 17 38 7"], [13, "2810 19322 19 14"], [13, "2808 19351 26 26"], [13, "2756 19400 19 -5 29 -2 30 -1 29 -1 14 4"], [5, "863 19609 0 21 -13 16"], [5, "868 19633 23 -3 24 -7 9 0"], [5, "890 19584 9 18 -1 24 -5 27"], [5, "845 19663 24 -1 23 -5 24 -3 28 2"], [5, "875 19667 0 21 -15 19 -12 9"], [5, "894 19666 5 20 0 24 17 14 24 -2 6 -20 0 -15"], [5, "811 19594 23 21"], [5, "788 19656 23 -6 15 7 -8 22 9 23 -3 10"], [5, "789 19721 23 -2 23 0 23 8 23 9 23 7 24 4 24 -3 11 -3"], [5, "1023 19626 12 18 6 23 4 16"], [5, "1034 19625 21 0 24 -5 24 -3 24 -3 12 14 -14 27"], [5, "1048 19676 16 -5 24 -3 24 -4 29 1"], [5, "1073 19578 13 16 -1 24 0 24 0 25 0 24 0 24 0 25 0 10"], [5, "1270 19623 24 1 24 -3 24 -5 25 -2"], [5, "1307 19625 10 16 -1 24 -2 24 -6 15"], [5, "1227 19717 23 3 24 -3 24 -2 24 -3 24 -1 24 -2 29 7"], [5, "1506 19596 9 20 0 24 0 24 -4 32"], [5, "1520 19597 21 -1 24 -5 12 15 -3 24 -1 24 -1 24 -6 11"], [5, "1521 19630 23 -7 9 1"], [5, "1518 19649 22 -5 10 1"], [5, "1519 19678 23 -5 11 1"], [5, "1460 19703 23 3 24 -3 24 -3 25 -2 24 -2 24 -1 26 6"], [5, "1529 19720 -18 13 -19 15 -8 4"], [5, "1557 19719 19 14 19 23"], [5, "1755 19576 -4 20 -17 17 -19 15 -10 6"], [5, "1751 19601 24 -3 20 2 -14 20 -17 17 -19 15 -22 11 -26 5"], [5, "1737 19615 20 11 19 15 19 15 21 10 24 1 16 -1"], [5, "1717 19686 23 1 24 -3 24 -3 21 2"], [5, "1756 19659 9 20 -1 24 -1 24 -12 12 -19 -9"], [5, "1725 19708 -14 20 -7 11"], [5, "1795 19707 19 14 15 20"], [5, "1911 19675 24 4 24 -4 24 -4 24 -2 24 -3 24 -2 25 7"], [5, "2175 19582 3 20 -11 21 -13 21 -15 19 -10 10"], [5, "2174 19618 30 -7"], [5, "2153 19645 24 -4 13 -1"], [5, "2149 19676 23 -4 20 -4"], [5, "2167 19650 8 20 -2 24 8 12 14 -12"], [5, "2234 19617 24 -2 23 -5 2 21 -7 15"], [5, "2231 19642 24 -4 24 -4 24 -4 11 3"], [5, "2235 19660 24 -3 26 -2"], [5, "2233 19680 24 -5 24 -2"], [5, "2232 19695 22 -2 24 -5 20 1"], [5, "2247 19581 10 17 -1 24 0 25 0 24 0 24 0 26"], [5, "2194 19638 22 -4 -6 23 8 15 -5 23 -11 21 -14 15"], [5, "2199 19702 23 7 20 14 21 12 23 6 29 -3"], [5, "2412 19573 -2 21 -15 18 -12 10"], [5, "2415 19600 24 -2 24 -6 23 -3"], [5, "2405 19619 9 20 4 27"], [5, "2412 19622 23 -2 24 -5 14 12 -8 23 -9 4"], [5, "2417 19642 23 -7 10 1"], [5, "2420 19659 22 -4 12 1"], [5, "2412 19668 -2 20 -17 17 -19 15 -18 10"], [5, "2419 19684 24 -3 20 3 -11 22 -15 19 -21 13 -23 7 -13 2"], [5, "2413 19699 20 12 18 16 19 15 23 6 28 0"], [5, "2613 19602 1 21 -18 24"], [5, "2617 19629 23 -4 32 -5"], [5, "2585 19661 23 0 24 -4 24 -5 31 -2"], [5, "2607 19683 5 22 -2 30"], [5, "2618 19692 23 -6 24 -4 11 16 0 24 -22 0"], [5, "2635 19582 11 15 0 25 0 24 -1 24 -1 24 -1 25 -2 24 1 18"], [5, "2693 19630 8 21 -1 24 0 23"], [5, "2725 19592 11 17 -1 24 0 25 0 24 1 24 1 24 -2 21 -28 -10"], [5, "2837 19730 11 16 -8 18 -5 7"], [5, "2956 19622 23 2 24 -3 24 -3 24 -2 16 2"], [5, "3007 19587 6 19 -4 24 -7 19"], [5, "2970 19650 8 17 0 24 -1 25 2 25"], [5, "2981 19649 23 0 24 -5 12 13 -3 24 -1 25 -7 28"], [5, "2984 19681 23 -6 12 1"], [5, "2983 19701 22 -6 10 1"], [5, "2986 19721 22 -5 13 1"], [5, "2928 19746 22 4 24 -3 24 -2 24 -1 25 -1 24 -1 18 7"], [5, "3151 19633 23 -1 24 -6 12 0"], [5, "3176 19582 10 17 -1 24 -1 24 0 24 0 24 0 25 -4 20 -25 -12"], [5, "3138 19697 20 -7 20 -15 20 -13 9 -6"], [5, "3244 19580 23 18"], [5, "3228 19617 24 -1 24 -4 19 -2"], [5, "3233 19638 10 13"], [5, "3270 19623 2 20 -9 16"], [5, "3215 19663 23 0 24 -3 24 -4 13 2"], [5, "3243 19670 1 19 -9 22 12 13 22 10 21 12 15 15"], [5, "3270 19686 2 21 -12 21 -19 15 -31 6"], [5, "3197 19700 24 1 24 -4 24 -2 24 -2 28 4"], [5, "3386 19623 15 21"], [5, "3452 19613 -12 24"], [5, "3372 19664 24 -1 23 -6 24 -5 10 1"], [5, "3419 19584 10 14 -1 24 -2 24 -2 24 -2 24 -3 24 -3 24 0 14"], [5, "3414 19668 -12 21 -15 19 -23 22"], [5, "3434 19679 11 15"], [5, "3485 19594 11 11 -2 25 -2 24 -1 24 -5 9"], [5, "3497 19645 24 -5 14 -1"], [5, "3452 19690 8 21 3 29"], [5, "3464 19692 23 1 23 -4 13 14 -13 21"], [5, "3467 19730 21 0 24 -2 9 3"], [5, "3606 19603 8 21 0 24 -2 24 -2 25"], [5, "3617 19606 23 -1 22 2 0 24 -1 24 0 24 -1 16"], [5, "3629 19629 10 18 -2 24 -3 24 -8 23 -18 16 -15 8"], [5, "3647 19708 19 23"], [5, "3709 19582 11 15 -1 24 -1 24 -1 24 -5 18"], [5, "3726 19641 24 -5 18 -2"], [5, "3680 19693 11 20 4 24 2 15"], [5, "3692 19696 22 0 24 -5 12 15 -13 27"], [5, "3704 19745 21 -6 31 1"], [5, "3845 19599 24 0 24 -5 20 -3"], [5, "3866 19602 -1 19 -14 19 14 4 22 -7 12 -2"], [5, "3895 19622 16 25"], [5, "3844 19682 24 -2 23 -6 14 -1"], [5, "3872 19650 7 20 -1 24 -4 12"], [5, "3829 19720 22 2 23 -8 22 -8 18 -7"], [5, "3930 19617 7 20 0 24 0 26"], [5, "3962 19580 12 15 -1 24 -1 24 0 25 1 24 0 24 -7 20 -25 -13"], [5, "4060 19599 23 -1 23 -5 18 0"], [5, "4069 19607 7 16 0 24 -1 24 -4 17"], [5, "4100 19598 5 8 -1 24 0 24 -1 24 0 25 -1 31"], [5, "4081 19633 14 -3"], [5, "4080 19663 13 -4"], [5, "4049 19698 22 -1 22 -9 24 -11"], [5, "4154 19585 -3 19 -19 17"], [5, "4125 19614 6 21 -1 24 12 8 12 -11"], [5, "4148 19624 9 19 -1 24 -7 24 -14 19 -14 13"], [5, "4188 19627 21 -4 10 15 -3 24 -15 10 -7 -4"], [5, "4175 19625 8 12 0 24 0 24 -1 24 0 25 -1 27"], [5, "4312 19601 24 -1 23 -6 24 -6 10 0"], [5, "4287 19661 23 -1 24 -5 23 -5 24 -4 24 -4 16 4"], [5, "4337 19606 11 13 -1 24 -1 24 -7 23 -14 20 -21 13 -20 8"], [5, "4352 19651 12 20 15 19 16 18 20 13 24 5 8 2"], [5, "4516 19617 23 -1 24 -5 23 -7 26 -4"], [5, "4508 19646 12 20 5 20"], [5, "4522 19647 22 -9 14 11 -9 14"], [5, "4529 19681 21 -8 11 0"], [5, "4498 19714 21 0 22 -10 22 -11 10 -5"], [5, "4557 19564 18 13 3 24 6 23 7 24 9 22 10 22 15 19 17 17 19 -2 6 -28"], [5, "4623 19631 2 22 -9 22 -14 20 -17 17 -20 16"], [5, "4604 19567 26 17"], [5, "4749 19580 1 21 -13 20 -11 10"], [5, "4758 19604 24 -4 14 -1"], [5, "4763 19613 14 13"], [5, "4813 19574 1 21 -14 20 -6 5"], [5, "4817 19592 24 -3 22 -4"], [5, "4822 19606 20 16"], [5, "4821 19639 -23 1 -22 9 -25 7"], [5, "4746 19669 23 1 24 -5 24 -5 11 0"], [5, "4725 19705 24 -1 23 -5 24 -4 24 -3 24 -3 17 4"], [5, "4779 19649 9 19 -2 24 2 24 12 20 24 5 24 0 24 -4 10 -17 -1 -20"], [5, "4977 19575 21 13 7 10"], [5, "4937 19652 23 -3 23 -7 3 15 -2 24 -3 24 5 18 26 -16"], [5, "5031 19608 24 -3 23 -6 10 15 -15 28"], [5, "5041 19663 21 -9 27 -2"], [5, "5024 19646 7 19 -1 24 1 25 13 18 24 3 24 0 23 -6 4 -23 0 -11"], [5, "5222 19737 -10 17 -19 1 -11 -16 8 -18 19 -2 13 20"], [12, "429 20084 26 8 25 9 25 9 23 10 0 27 0 26 -1 27 -5 27 -12 24 -18 21 -22 16 -24 12 -26 5 -25 -9 -23 -14 -19 -18 -14 -22 -8 -26 -2 -27 1 -27 0 -27 13 -19 25 -9 26 -10 25 -9 12 -4"], [12, "395 20193 19 20 21 -8 19 -19 17 -16"], [13, "873 20053 -1 25 -18 23 -21 21 -19 13"], [13, "875 20089 28 -6 29 -1 -8 23 -16 25 -21 21 -24 19 -26 14 -38 11"], [13, "860 20114 25 14 23 19 24 18 26 15 28 5 33 -2"], [13, "835 20192 14 23 4 29 6 26"], [13, "846 20196 29 0 29 -3 29 -1 12 19 -6 29 -7 28 -10 -2"], [13, "863 20232 30 -3 27 0"], [13, "889 20196 7 27 -5 30"], [13, "864 20263 26 -4 36 -3"], [13, "1124 20065 3 25 -16 24 -17 24 -20 22 -12 9"], [13, "1105 20135 4 29 -2 30 -4 29 0 26"], [13, "1164 20093 2 26 -15 26 -23 24"], [13, "1182 20062 22 18 16 25 17 25 23 17 29 6 10 2"], [13, "1143 20177 26 0 30 -7 28 -6 5 24 -5 29 -9 28 -23 6 -13 -11"], [13, "1172 20182 1 25 -17 25 -19 22 -10 8"], [13, "1382 20233 13 20 -10 22 -6 9"], [13, "1539 20061 4 24 -14 27 -16 25 -18 24 -15 14"], [13, "1520 20135 5 29 0 30 -3 29 0 36"], [13, "1549 20128 7 24 -1 30 2 25"], [13, "1600 20047 1 25 -15 25 -21 20"], [13, "1598 20096 29 -9 21 5 -16 24 -19 23 -23 18 -27 15"], [13, "1585 20106 25 14 23 19 24 17 28 10 35 -3"], [13, "1633 20161 -22 18 -25 18"], [13, "1645 20186 -21 19 -22 20 -24 15"], [13, "1644 20208 -3 24 -22 21 -23 18 -32 14"], [13, "1818 20055 -1 26 -17 23 -17 14"], [13, "1830 20087 30 -4 28 -7 31 -5"], [13, "1818 20109 12 24 7 35"], [13, "1824 20112 29 -3 29 -6 21 12 -9 28 -12 9"], [13, "1834 20142 28 -9 14 1"], [13, "1834 20166 27 -7 16 2"], [13, "1829 20172 -1 24 -19 23 -22 19 -25 15"], [13, "1841 20196 29 -5 26 2 -11 28 -17 24 -24 17 -28 11 -21 4"], [13, "1829 20210 24 14 22 20 24 17 28 8 39 0"], [13, "2119 20110 28 -1 30 -6 20 -1"], [13, "2113 20060 6 22 -6 29 -6 29 -3 30 27 -9 30 -6 29 -3 22 11 -6 29 -8 29 -11 27 -24 -5 -10 -8"], [13, "2056 20200 29 1 29 -5 30 -4 29 -2 11 5"], [13, "2352 20075 10 26 1 29 -3 30 -3 30 -4 29 -3 28"], [13, "2365 20084 21 2 29 -5 29 -4 30 -4 10 20 0 29 1 30 1 29 1 30 -1 30 -17 13 -24 -10"], [13, "2389 20116 28 0 34 -4"], [13, "2384 20152 10 25 4 25"], [13, "2395 20160 28 -8 19 12 -11 19"], [13, "2403 20192 28 -6 16 3"], [13, "2684 20066 12 22 -1 30 -5 24"], [13, "2704 20103 28 -6 25 -2"], [13, "2641 20096 15 24 0 29"], [13, "2590 20156 29 0 29 -6 30 -4 29 -3 30 -3 30 -3 31 5"], [13, "2689 20151 10 23 -1 30 -1 27"], [13, "2657 20175 -7 29 -8 19"], [13, "2745 20166 -1 26 -15 26 -19 23 -22 20 -25 15 -27 13 -14 5"], [13, "2923 20060 3 25 -17 25 -18 23 -27 27"], [13, "2912 20127 2 29 -2 30 -3 29 -2 34"], [13, "2955 20075 12 26 4 26"], [13, "2966 20074 25 -1 30 -6 9 20 -13 17"], [13, "2971 20114 28 -1 28 1"], [13, "2932 20162 29 -1 29 -5 30 -4 29 -4 19 4"], [13, "2983 20117 7 16 0 30 -1 29 -1 30 -2 37"], [13, "2989 20159 -18 24 -21 21 -26 15"], [13, "2999 20155 16 25 20 22 27 11 17 3"], [13, "3148 20135 29 -5 28 -10 19 -3"], [13, "3188 20062 12 22 -2 30 0 30 0 30 0 30 0 29 -16 7 -17 -9"], [13, "3135 20202 25 -10 22 -19 24 -19 14 -11"], [13, "3266 20066 31 19"], [13, "3255 20120 24 -4 29 -9 12 18 -13 16"], [13, "3256 20161 27 -9 29 -6 15 0"], [13, "3239 20113 9 25 -1 29 -5 30 -9 28 -14 27 -8 10"], [5, "803 20425 20 13 6 10"], [5, "799 20571 -1 -22 12 -21 12 -21 8 -14"], [5, "840 20467 11 20 6 31"], [5, "852 20468 18 0 24 -4 23 -4 21 2 -3 21 -11 11"], [5, "865 20515 20 -6 24 -3 24 -3 13 2"], [5, "886 20411 13 16 -2 24 0 24 -1 24 0 24 -1 24 0 24 0 18"], [5, "1078 20399 22 10 7 8"], [5, "1040 20437 -5 22 -4 17"], [5, "1048 20442 23 0 24 -5 24 -5 24 -3 22 5 -17 21"], [5, "1069 20453 -5 20 -20 17"], [5, "1111 20454 24 21"], [5, "1033 20519 23 -1 24 -4 24 -4 24 -3 28 2"], [5, "1087 20482 7 20 -5 24 -10 22 -17 16 -22 11 -12 4"], [5, "1095 20521 14 13 16 18 17 16 23 7 20 2"], [5, "1153 20482 21 19"], [5, "1287 20401 -8 18 -19 16"], [5, "1242 20427 11 19 4 24 16 0 12 -15"], [5, "1285 20445 15 19"], [5, "1308 20426 23 -1 24 -6 20 -3 -1 22 -6 23 -17 9 -9 -6"], [5, "1334 20431 0 19 -13 21 -21 21"], [5, "1257 20506 11 19 4 24 7 22"], [5, "1274 20506 22 1 24 -3 24 -5 22 4 -2 24 -4 24 -4 25"], [5, "1286 20532 24 -3 28 -1"], [5, "1309 20510 8 20 -3 22"], [5, "1284 20559 18 0 24 -3 21 0"], [5, "1479 20468 24 -2 24 -3 -2 23 -8 23 -12 21 -17 16 -25 8"], [5, "1482 20491 18 16 17 17 16 19 3 9"], [5, "1548 20457 24 -1 23 -6 8 15 -6 23 -9 22 -12 21 -18 16 -18 10"], [5, "1545 20483 16 14 14 19 14 19 17 18 21 9 22 5"], [5, "1730 20421 3 20 -13 20 -15 19 -16 18 -8 6"], [5, "1716 20480 4 23 -1 24 -3 24 0 19"], [5, "1760 20443 1 21 -12 21 -18 19"], [5, "1776 20415 18 14 12 21 14 19 20 13 30 7"], [5, "1750 20508 21 -1 24 -5 21 -4 4 19 -4 24 -8 23 -19 0 -9 -7"], [5, "1766 20511 0 21 -13 20 -22 23"], [5, "1940 20560 11 16 -8 18 -5 7"], [5, "2099 20415 27 18"], [5, "2060 20447 -4 22 -4 16"], [5, "2066 20455 23 -2 23 -5 24 -4 24 -2 0 18 -8 7"], [5, "2079 20486 23 -3 28 -5"], [5, "2055 20515 24 -1 23 -6 24 -5 23 0"], [5, "2085 20520 -3 19 -16 18 -19 14 -17 8"], [5, "2112 20511 7 19 -2 24 10 20 24 4 24 -2 15 -12 1 -28"], [5, "2276 20440 24 -2 28 -6"], [5, "2267 20460 11 21 3 9"], [5, "2271 20462 23 -1 23 -6 3 18"], [5, "2281 20485 22 -6 27 -2"], [5, "2291 20412 10 14 1 25 0 24 0 24 3 19"], [5, "2297 20488 -14 20 -19 15 -9 5"], [5, "2312 20493 17 12"], [5, "2359 20410 4 20 -10 22 -12 18"], [5, "2361 20451 24 -4 24 -5"], [5, "2381 20455 1 20 -13 20 -26 14"], [5, "2347 20467 19 13 18 16 21 12 31 3"], [5, "2305 20525 24 0 23 -5 22 -1"], [5, "2333 20533 8 18 -3 31"], [5, "2350 20554 24 -6 10 -1"], [5, "2297 20547 13 20 6 15"], [5, "2268 20591 24 1 24 -4 24 -3 24 -2 24 -2 29 4"], [5, "2535 20411 0 20 -16 18 -17 17 -15 11"], [5, "2532 20446 24 -6 23 -1 -7 18 -13 20 -17 18 -19 15 -21 11 -31 9"], [5, "2528 20459 20 11 19 16 19 14 22 12 23 4 24 -2"], [5, "2501 20527 11 19 3 24 5 20"], [5, "2515 20527 23 0 23 -3 24 -1 9 16 -5 24 -14 20"], [5, "2529 20559 24 -3 22 0"], [5, "2546 20530 5 22 -4 24"], [5, "2526 20585 22 -3 28 -3"], [5, "2731 20431 5 20 -12 22 -13 20 -15 19 -9 8"], [5, "2723 20488 5 24 0 24 -1 24 1 21"], [5, "2769 20449 2 21 -10 22 -18 21"], [5, "2782 20425 19 13 14 20 15 19 20 13 24 3 9 2"], [5, "2757 20518 21 -1 24 -7 22 -7 5 19 -2 24 -6 23 -18 6 -11 -8"], [5, "2779 20523 2 20 -11 21 -14 20 -8 6"], [5, "2957 20564 11 17 -8 18 -5 7"], [5, "3082 20421 3 20 -12 21 -14 20 -15 19 -11 9"], [5, "3067 20479 4 24 -1 24 -3 24 -1 26"], [5, "3087 20480 4 19 -1 24 1 19"], [5, "3130 20410 0 20 -13 21 -16 14"], [5, "3130 20447 23 -7 16 5 -14 20 -16 18 -20 15 -20 10"], [5, "3121 20461 20 12 19 16 19 14 23 7 26 -2"], [5, "3150 20506 -17 15 -20 13"], [5, "3166 20525 -17 14 -19 16 -18 11"], [5, "3166 20538 -3 20 -18 16 -20 14 -25 10"], [5, "3333 20421 -2 21 -15 18 -12 9"], [5, "3333 20442 24 -1 24 -5 22 -2"], [5, "3323 20460 9 21 5 27"], [5, "3335 20461 24 -1 24 -3 14 13 -8 23 -9 3"], [5, "3339 20484 23 -6 10 2"], [5, "3339 20505 23 -4 12 2"], [5, "3334 20513 -2 20 -16 17 -19 15 -18 9"], [5, "3343 20527 24 -2 20 4 -11 22 -15 18 -22 12 -23 7 -11 0"], [5, "3336 20539 19 13 18 17 19 15 22 7 30 2"], [5, "3549 20470 23 -1 23 -6 21 -2"], [5, "3544 20422 6 17 -4 24 -5 23 -4 24 16 0 24 -6 24 -3 24 0 5 18 -5 24 -6 23 -12 20 -26 -13"], [5, "3497 20545 24 1 24 -5 23 -4 24 -3 16 5"], [5, "3737 20447 13 19 3 25 1 24 2 24 4 17"], [5, "3748 20451 22 4 24 -2 24 -3 24 -4 24 -4 8 13 -2 24 -3 24 -3 24 -9 22 -1 14"], [5, "3780 20484 9 20 3 19"], [5, "3790 20488 23 -6 16 9 -10 15"], [5, "3795 20520 23 -6 13 2"], [5, "3765 20552 15 -5 24 -2 24 -2 25 -2"], [5, "3952 20474 10 19 1 24 0 24 20 -12 9 -7"], [5, "3990 20426 11 13 0 24 1 24 0 24 0 24 -1 25 -2 24 1 11"], [5, "4050 20421 6 20 -8 23 -12 21 -9 13"], [5, "4039 20485 24 -4 23 -7 24 -5"], [5, "4068 20491 9 19 -4 24 -11 21 -19 15 -30 11"], [5, "4024 20510 18 14 16 18 17 18 18 15 24 7 23 4"], [5, "4200 20429 21 20"], [5, "4172 20484 23 -2 24 -6 16 -2"], [5, "4183 20510 10 20"], [5, "4222 20494 1 21 -10 25"], [5, "4171 20555 22 0 23 -8 22 -9"], [5, "4265 20432 11 11 0 25 0 24 -1 24 -3 8"], [5, "4282 20483 23 -8 18 -1"], [5, "4239 20528 10 20 5 23 2 12"], [5, "4250 20530 23 0 23 -5 15 13 -13 24"], [5, "4261 20569 22 0 31 1"], [5, "4407 20430 25 19"], [5, "4394 20475 22 17"], [5, "4417 20576 -2 -21 10 -22 13 -29"], [5, "4458 20443 24 -2 23 -6 18 -2"], [5, "4462 20464 23 -2 24 -6 9 0"], [5, "4478 20410 10 17 1 25 -2 27"], [5, "4439 20493 24 -2 23 -6 24 -4 24 -4 26 1"], [5, "4463 20505 7 21 0 24 -3 24 0 11"], [5, "4475 20505 22 -5 22 0 2 24 3 24 3 24 -15 9 -9 -4"], [5, "4480 20534 26 -5"], [5, "4479 20552 28 -5"], [5, "4617 20459 24 -1 29 -5"], [5, "4617 20503 24 -3 23 -5"], [5, "4638 20462 7 15 1 24 -1 24 -4 14"], [5, "4606 20557 21 -1 22 -11 29 -13"], [5, "4674 20445 11 19 4 24 6 29"], [5, "4692 20449 24 -2 24 -3 24 0 2 21 -5 24 -6 27"], [5, "4703 20480 24 -4 18 0"], [5, "4699 20513 21 -6 23 -3"], [5, "4712 20449 9 11 -1 25 0 24 -1 24 0 24 -4 14"], [5, "4686 20541 24 1 23 -5 21 0"], [5, "4656 20581 24 1 24 -3 24 -2 24 -1 25 -2 13 5"], [5, "4894 20584 -9 17 -19 0 -11 -16 8 -17 18 -3 13 21"], [14, "274 17585 30 -2 30 -2 30 -1 32 0 31 0 32 1 32 1 32 1 32 2 31 1 32 1 31 1 31 1 30 0 30 0 29 0 29 0 29 0 29 1 29 1 29 1 29 2 30 2 29 2 30 1 30 1 31 1 30 0 30 -1 29 -1 30 -2 29 -2 29 -2 28 -2 29 -2 28 -1 28 -1 29 0 28 0 30 0 29 0 30 0 31 0 31 0 31 -1 31 -1 32 -2 32 -1 31 -1 31 -1 31 0 31 1 31 1 30 2 30 2 30 2 29 3 30 2 31 2 30 1 31 1 31 0 31 0 31 -1 31 -1 32 0 31 0 30 -1 30 1 30 0 29 1 29 0 29 1 28 0 28 0 28 -1 28 -2 28 -1 29 -3 29 -2 30 -3 29 -2 30 -1 31 -1 30 -1 30 1 31 0 30 1 30 2 29 1 30 1 29 1 29 0 30 0 29 0 30 0 30 0 30 0 31 0 31 1 32 2 32 1 32 2 32 2 32 2 32 2 31 1 31 1 31 0 30 -1 30 -1 29 -2 29 -2 29 -2 29 -1 30 -2 29 -1 30 0 30 0 30 0 30 0 30 0 31 0 30 -1 30 -1 29 -1 29 -2 29 -1 29 -2 28 -1 28 0 28 0 28 0 29 1 29 2 29 2 29 3 30 2 31 2 31 1 31 2 32 0 31 0 31 0 31 0 31 -1 31 0 30 0 30 0 30 1 30 1 30 1 30 1 31 0 30 0 31 0 31 -1 31 -2 32 -2 32 -2 31 -2 31 -3 31 -2 31 -1 30 -1 29 -1 30 1 28 0 29 1 28 1 28 1 28 1 29 0 28 0 29 0 30 0 29 -1 30 0 30 0 31 1 30 1 30 1 30 2 30 3 29 2 29 2 29 2 29 1 29 5 29 5 26 12 26 12 23 19 22 19 16 24 15 26 10 27 6 29 4 30 2 30 2 30 2 30 1 30 1 29 0 29 0 29 0 29 -1 28 0 28 -1 28 0 29 -1 29 0 30 1 31 0 31 0 32 1 32 0 32 1 32 0 32 -1 31 0 31 -1 31 -2 30 -1 30 -2 29 -2 30 -2 30 -2 31 -2 30 -1 31 -1 32 0 31 0 31 1 30 1 31 1 29 1 29 1 28 1 28 1 28 0 28 1 27 0 28 -1 29 0 29 0 30 0 30 0 31 1 30 1 31 1 30 1 31 2 30 2 29 2 30 1 29 2 30 0 30 1 30 0 30 -1 32 0 32 -2 32 -1 32 -2 32 -1 33 -2 31 -1 31 -1 31 -1 30 0 29 0 29 0 29 0 29 0 28 0 29 0 30 -1 29 -1 30 -1 31 -1 30 -1 30 -1 29 -2 30 -1 29 0 28 0 28 0 28 1 28 1 28 1 29 2 29 2 30 -2 31 -3 30 -9 30 -12 28 -17 26 -21 23 -24 18 -26 15 -29 11 -30 5 -30 3 -30 0 -30 0 -30 0 -30 0 -29 1 -29 1 -30 1 -29 2 -29 1 -30 1 -30 1 -30 0 -31 0 -31 -1 -32 -2 -32 -2 -32 -2 -32 -3 -32 -2 -32 -2 -31 -1 -31 -1 -31 0 -30 0 -30 1 -29 0 -29 1 -30 0 -29 0 -29 -1 -29 0 -30 -1 -30 -1 -30 -1 -31 0 -30 0 -30 1 -30 1 -30 2 -30 3 -29 2 -29 2 -28 3 -29 1 -28 1 -28 1 -28 0 -28 -1 -29 -1 -29 -1 -30 -1 -30 -1 -30 0 -31 0 -31 0 -32 0 -31 0 -31 0 -32 0 -30 0 -31 -1 -30 -1 -31 -2 -30 -2 -29 -3 -30 -2 -30 -2 -31 -1 -30 -1 -31 0 -31 1 -32 1 -31 2 -32 1 -31 2 -31 1 -31 2 -31 0 -30 1 -30 0 -29 0 -29 0 -28 0 -29 0 -28 1 -28 1 -28 1 -29 2 -29 2 -29 2 -30 1 -30 1 -30 0 -30 -1 -30 -1 -30 -1 -30 -2 -30 -3 -29 -2 -30 -2 -29 -1 -29 -1 -29 -1 -29 0 -29 0 -30 0 -30 1 -30 0 -31 -1 -32 0 -31 -1 -32 -1 -32 -1 -33 -1 -31 -1 -32 0 -31 0 -31 1 -30 2 -30 2 -30 2 -30 2 -29 3 -29 2 -30 1 -30 1 -30 1 -30 0 -30 -1 -31 -1 -30 0 -31 -1 -30 -1 -30 0 -30 0 -29 1 -29 0 -29 1 -28 0 -28 0 -28 -1 -28 -1 -28 -1 -29 -2 -28 -3 -30 -2 -29 -2 -31 -2 -30 -1 -31 -1 -31 0 -31 0 -31 1 -31 2 -31 1 -30 2 -31 1 -30 1 -30 0 -29 0 -30 0 -30 0 -30 0 -31 0 -31 1 -31 1 -32 1 -31 2 -32 2 -32 2 -31 2 -32 1 -31 1 -30 0 -30 -1 -30 -1 -29 -1 -29 -2 -28 -2 -29 -2 -28 -2 -29 -1 -28 -1 -29 0 -30 0 -29 0 -30 0 -30 -2 -30 -5 -29 -7 -26 -15 -26 -16 -21 -22 -19 -23 -13 -28 -12 -28 -4 -30 -3 -29 1 -29 1 -29 0 -28 0 -27 0 -28 0 -28 -2 -28 -1 -28 -2 -29 -2 -30 -2 -30 -2 -31 -1 -30 -1 -31 -1 -30 -1 -30 0 -30 0 -29 0 -30 0 -29 1 -29 0 -30 0 -30 0 -31 -1 -31 0 -32 -1 -32 -1 -32 0 -33 -1 -32 0 -32 0 -31 0 -31 1 -30 1 -29 2 -29 2 -29 2 -29 2 -29 2 -29 1 -30 2 -30 1 -30 0 -30 1 -30 -1 -30 0 -30 -1 -29 -1 -29 -1 -28 0 -28 -1 -28 0 -28 0 -28 0 -29 0 -29 1 -30 0 -30 0 -31 0 -32 0 -31 -1 -32 -1 -32 -2 -31 -2 -31 -1 -31 -2 -30 -2 -30 -2 -30 -1 -30 -1 -30 -1 -30 1 -31 0 -32 1 -31 1 -32 1 -32 2 -31 1 -31 1 -30 1 -30 1 -29 0 -28 0 -28 0 -28 0 -28 0 -28 0 -28 0 -29 1 -29 1 -30 1 -30 1 -30 2 -30 1 -31 2 -30 6 -29 6 -29 15 -26 13 -25 21 -21 20 -20 25 -15 25 -13 27 -8 28 -6 28 -4 29 -4 28 -4 19 -3"], [9, "470 21499 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "271 21596 13 -27 13 -27 12 -28 14 -28 13 -28 13 -28 23 -18 30 -10 29 -10 30 -10 25 11 21 22 18 24 -11 28 -13 28 -12 28 -15 26 -30 6 -29 7 -30 6 -30 7 -29 6 -30 6 -18 4"], [15, "277 21596 22 -21 23 -20 23 -20 23 -21 28 -25"], [15, "407 21477 4 2"], [15, "473 21382 23 -21 22 11 20 23 14 23 -26 22"], [16, "720 21615 50 2 50 1 50 2 50 1 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 49 -3 50 -4 50 -4 50 -4 50 -3 50 -4 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 -1"], [3, "868 21339 34 29"], [3, "800 21445 38 -8 35 -13 -1 35 -3 40 -3 39 26 -5 22 -23"], [3, "923 21437 39 -5 37 -12 38 -8"], [3, "918 21488 39 -6 27 -5"], [3, "948 21492 1 36"], [3, "913 21552 36 -7 34 -19 13 -10"], [3, "966 21325 21 27 4 39 7 39 9 38 16 37 20 34 29 27 19 -24 2 -22"], [3, "1017 21349 36 30"], [3, "1223 21338 34 29"], [3, "1165 21442 38 -8 36 -12 -1 35 -4 39 -3 40 26 -5 23 -22"], [3, "1284 21438 39 -3 39 -12 38 -7"], [3, "1282 21479 38 -4 28 -3"], [3, "1304 21492 3 35"], [3, "1265 21547 37 -7 35 -18 12 -9"], [3, "1321 21327 22 27 4 39 8 38 9 39 14 36 20 34 28 29 21 -19 3 -25"], [3, "1378 21350 35 31"], [3, "1755 21351 -38 -3 -37 14 -38 9 -16 2"], [3, "1622 21419 39 2 39 -5 49 -6"], [3, "1552 21478 38 2 39 -5 40 -3 39 -2 40 -2 40 -2 37 9"], [3, "1675 21367 17 32 3 40 1 39 1 40 -3 39 -14 37 -34 -11 -13 -7"], [3, "1959 21343 -2 37 -7 38"], [3, "1974 21352 38 -2 39 -8 40 -6 37 4 -22 38"], [3, "2015 21423 37 -10 44 -9"], [3, "1996 21381 9 30 -5 39 2 38 37 -13 39 -8 40 -5 16 27 -5 39 -7 39 -24 18 -31 -19"], [3, "1937 21539 38 -2 38 -10 38 -8 42 2"], [5, "330 21905 24 0 24 -4 24 -6 23 -5 13 -1"], [5, "383 21855 7 18 -10 22 -11 21 -12 21 -14 20 -16 18 -18 16 -20 13"], [5, "332 21939 8 22 -1 24 -2 24 -1 25"], [5, "368 21964 24 -1 23 -6 28 -4"], [5, "396 21921 10 16 -1 24 -1 24 -4 19"], [5, "353 22015 24 -1 24 -3 24 -2 24 -2 16 4"], [5, "521 21891 22 3 24 -5 24 -3 24 -3 24 -3 24 -3 24 3 8 4"], [5, "598 21893 8 19 1 25 1 24 0 24 1 24 1 31"], [5, "618 21930 20 12 23 19"], [5, "788 21895 23 1 24 -5 24 -4 23 -3"], [5, "824 21900 -1 19 -12 15"], [5, "760 21941 14 19 4 24 3 24 7 24"], [5, "769 21945 24 -1 23 -6 24 -4 24 -4 24 -2 17 12 -1 25 -1 24 -2 24 -4 21"], [5, "807 21943 9 16 2 24 2 24 4 9"], [5, "850 21938 9 20 1 24 -2 31"], [5, "824 21968 19 -5"], [5, "827 21994 19 -6"], [5, "796 22030 20 -6 24 -2 24 -3 28 -1"], [5, "1013 21883 4 16 -10 22 -9 15"], [5, "985 21934 10 20 2 24 1 24 3 10"], [5, "999 21938 23 -5 21 -1 1 24 -1 24 -3 24 0 14"], [5, "1000 21969 25 -5"], [5, "1005 22010 22 -9"], [5, "1085 21866 6 20 -9 22 -11 21 -16 22"], [5, "1080 21929 23 -5 24 -4 6 21 -1 24 0 24 -4 23 -11 22 -29 -15"], [5, "1067 21962 22 21"], [5, "1198 21927 23 -3 23 -7 16 -2"], [5, "1224 21869 12 15 1 24 0 24 0 24 -1 24 -1 25 -2 24 1 14"], [5, "1233 21931 -5 24 -11 22 -13 20 -10 13"], [5, "1242 21946 17 19"], [5, "1280 21893 22 0 23 -5 28 -4"], [5, "1298 21922 24 -2 29 -6"], [5, "1303 21956 23 -4 26 -2"], [5, "1322 21930 6 20 -4 30"], [5, "1291 21988 23 -2 24 -4 26 0"], [5, "1268 21888 9 18 1 24 1 24 -1 24 0 24 0 24 18 -2 24 -4 24 -3 24 -1 10 3"], [5, "1446 21874 13 18 5 24 9 30"], [5, "1457 21877 21 1 24 -3 24 -3 23 -1 8 19 -7 23 -9 23 -1 11"], [5, "1480 21909 24 -4 25 -1"], [5, "1475 21936 19 1 24 -3 12 -2"], [5, "1494 21881 10 18 0 24 0 24 0 24 -1 24 -4 12"], [5, "1464 21972 24 2 24 -3 31 -4"], [5, "1423 22012 23 2 24 -3 25 -2 24 -2 24 -1 24 -1 23 0 12 6"], [5, "1684 21870 -1 23 -5 22"], [5, "1695 21881 23 0 24 -4 24 -3 23 5 -16 21"], [5, "1721 21927 23 -6 25 -3"], [5, "1709 21897 5 18 -4 24 2 21 23 -7 24 -4 24 0 5 19 -3 24 -6 23 -18 2 -13 -9"], [5, "1668 21988 23 0 24 -4 24 -4 22 3"], [5, "1919 21883 9 19 0 24 -3 24 -6 23 -11 22 -16 18 -13 8"], [5, "1938 21893 21 -8 23 -4 -3 22 -3 25 -2 24 -1 24 2 24 19 14 24 1 23 -6 7 -22 2 -16"], [5, "2169 21869 2 21 -12 21 -14 20 -16 18 -19 15 -13 9"], [5, "2180 21891 13 17 17 17 18 16 23 8 25 3"], [5, "2169 21933 8 17 -1 25 0 24 0 24 4 16"], [5, "2402 21848 26 17"], [5, "2361 21879 -6 22 -6 19"], [5, "2368 21896 22 -5 23 -5 24 -3 24 -3 13 12 -13 15"], [5, "2381 21917 23 -1 23 -7 10 11 -17 18"], [5, "2408 21936 11 22 2 24 -2 24 -14 10 -20 -11"], [5, "2339 21963 23 1 24 -4 24 -3 24 -2 24 -3 24 -2 15 6"], [5, "2582 22005 11 17 -8 17 -5 8"], [5, "2710 21889 23 2 24 -3 24 -4 19 -1"], [5, "2706 21919 10 19 2 25 4 19"], [5, "2717 21923 18 1 24 -4 24 -2 8 17 -7 23 -5 21"], [5, "2729 21950 24 -4 20 0"], [5, "2747 21924 6 19 -5 25"], [5, "2722 21979 24 -5 26 -5"], [5, "2676 21957 9 21 -2 24 9 14 24 -5 24 -4 24 -4 24 -1 13 -4"], [5, "2809 21950 8 18 -4 24 -4 24 -3 14"], [5, "2968 21863 2 21 -12 21 -14 19 -16 19 -18 16 -17 11"], [5, "2980 21886 13 16 17 17 18 17 21 10 31 4"], [5, "2969 21930 7 17 0 24 0 25 0 24 3 20"], [5, "3127 21880 12 20 2 25 2 24 1 24 0 22 0 24 2 24"], [5, "3136 21879 22 1 23 -4 24 -4 24 -4 22 2 7 19 2 24 2 25 3 24 3 24 3 24 1 30"], [5, "3164 21900 12 9"], [5, "3223 21885 -12 19"], [5, "3173 21925 24 -2 31 -6"], [5, "3156 21951 23 -3 24 -5 24 -4 21 1"], [5, "3186 21886 6 20 -3 24 -9 22 -15 19 -17 12"], [5, "3210 21944 19 13 28 9"], [5, "3193 21969 20 -8 5 20 -17 2"], [5, "3179 21966 3 23 10 19 24 0 16 -12 -1 -13"], [5, "3149 22036 20 -5 24 -3 24 -3 24 -2 15 0"], [5, "3375 22008 11 17 -9 18 -5 7"], [5, "3500 21872 24 1 24 -3 24 -5 23 -5 14 0"], [5, "3506 21907 9 21 1 24 -1 24 -3 24 -3 26"], [5, "3523 21909 20 -1 24 -5 21 -2 9 15 1 25 1 24 1 24 0 24 -16 7 -12 -4"], [5, "3543 21876 8 16 1 24 0 24 -3 21"], [5, "3529 21936 24 -2 21 -4"], [5, "3464 21975 23 3 24 -4 24 -4 24 -3 24 -2 24 -3 24 -1 14 6"], [5, "3761 21861 10 16 1 25 -4 21"], [5, "3775 21898 22 -7 17 0"], [5, "3732 21932 11 20 5 25"], [5, "3747 21932 22 -1 23 -6 19 8 -10 21"], [5, "3751 21969 20 -6 24 -4 17 2"], [5, "3724 21988 -9 23 -8 16"], [5, "3748 21990 12 23"], [5, "3782 21987 14 26"], [5, "3815 21982 18 15 15 23"], [5, "3910 21923 24 -4 29 -8"], [5, "3938 21870 9 19 0 24 0 24 1 24 0 24 0 25 -8 15 -18 -10"], [5, "3902 21993 20 -10 18 -17 21 -18"], [5, "3982 21867 20 16"], [5, "3967 21907 24 -3 28 -7"], [5, "3993 21912 -14 17 9 7 18 -4"], [5, "4003 21918 11 16"], [5, "3968 21953 6 22 -2 24 -4 28"], [5, "3981 21956 22 -5 6 20 2 24 1 25 -18 6"], [5, "3982 21977 17 -4"], [5, "3979 21995 19 -4"], [5, "4041 21874 6 20 -8 22 -11 22 -6 9"], [5, "4036 21936 23 -7 21 -5"], [5, "4043 21938 7 21 -4 23 -11 22 -19 15"], [5, "4020 21963 16 17 14 20 17 18 22 8 10 2"], [5, "4181 21866 3 19 -12 22 -14 19 -15 19 -17 16"], [5, "4177 21910 23 -6 11 -1"], [5, "4159 21939 23 -4 20 -3"], [5, "4146 21969 23 -2 24 -7 13 -1"], [5, "4175 21941 8 19 -2 24 0 23 21 -11 10 -6"], [5, "4245 21866 10 18 -2 25 -4 21"], [5, "4221 21903 14 15"], [5, "4288 21883 -3 18 -16 15"], [5, "4224 21931 7 22 -1 24 -3 24 -5 29"], [5, "4234 21938 24 -3 21 2 0 24 1 24 1 24 -4 23 -22 -11"], [5, "4236 21964 24 -5 8 0"], [5, "4234 21985 22 -2 13 0"], [5, "4401 21882 21 19"], [5, "4357 21946 23 -3 22 -6 0 18 -3 24 -2 24 13 4 18 -16"], [5, "4434 21942 24 -1 23 -7 26 -4"], [5, "4432 21975 24 -2 18 -2"], [5, "4448 21979 1 22"], [5, "4423 22014 22 -3 22 -11 9 -6"], [5, "4459 21878 14 17 1 24 4 23 5 24 8 23 11 21 15 19 17 -2 3 -22"], [5, "4497 21894 22 20"], [5, "4627 21885 20 19"], [5, "4578 21949 24 -4 22 -7 -2 20 -4 24 -4 24 15 -1 16 -14"], [5, "4655 21949 24 -2 23 -6 24 -4"], [5, "4648 21972 24 -2 17 -2"], [5, "4669 21981 -1 22"], [5, "4642 22015 22 -3 22 -10 9 -5"], [5, "4686 21883 12 18 0 24 3 24 4 24 7 23 11 22 16 18 13 -13 3 -14"], [5, "4717 21895 21 20"], [5, "4863 22034 -10 17 -19 1 -11 -16 8 -18 19 -2 13 20"], [8, "460 22252 30 0 30 0 30 0 30 0 30 0"], [8, "700 22252 30 0 30 0 30 0 30 0 30 0"], [8, "940 22252 30 0 30 0 30 0 30 0 30 0"], [8, "1180 22252 30 0 30 0 30 0 30 0 30 0"], [8, "1420 22252 30 0 30 0 30 0 30 0 30 0"], [8, "1660 22252 30 0 30 0 30 0 30 0 30 0"], [8, "1900 22252 30 0 30 0 30 0 30 0 30 0"], [8, "2140 22252 30 0 30 0 30 0 30 0 30 0"], [8, "2380 22252 30 0 30 0 30 0 30 0 30 0"], [8, "2620 22252 30 0 30 0 30 0 30 0 30 0"], [8, "2860 22252 30 0 30 0 30 0 30 0 30 0"], [8, "3100 22252 30 0 30 0 30 0 30 0 30 0"], [8, "3340 22252 30 0 30 0 30 0 30 0 30 0"], [8, "3580 22252 30 0 30 0 30 0 30 0 30 0"], [8, "3820 22252 30 0 30 0 30 0 30 0 30 0"], [8, "4060 22252 30 0 30 0 30 0 30 0 30 0"], [8, "4300 22252 30 0 30 0 30 0 30 0 30 0"], [8, "4540 22252 30 0 30 0 30 0 30 0 30 0"], [8, "4780 22252 30 0 30 0 30 0 30 0 30 0"], [8, "5020 22252 30 0 30 0 30 0 30 0 30 0"], [8, "5260 22252 30 0 30 0 30 0 30 0 30 0"], [8, "5500 22252 30 0 30 0 30 0 30 0 30 0"], [8, "5740 22252 30 5 28 7 27 14 23 19 21 21"], [8, "5900 22432 0 30 0 30 0 30 0 30 0 30"], [8, "5900 22672 0 30 0 30 0 30 0 30 0 30"], [8, "5900 22912 0 30 0 30 0 30 0 30 0 30"], [8, "5900 23152 0 30 0 30 0 30 0 30 0 30"], [8, "5900 23392 0 30 0 30 0 30 0 30 0 30"], [8, "5900 23632 0 30 0 30 0 30 0 30 0 30"], [8, "5900 23872 0 30 0 30 0 30 0 30 0 30"], [8, "5900 24112 0 30 0 30 -2 30 -4 29 -11 28"], [8, "5799 24339 -29 8 -29 5 -30 0 -30 0 -30 0"], [8, "5561 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5321 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5081 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4841 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4601 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4361 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4121 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3881 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3641 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3401 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3161 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2921 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2681 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2441 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2201 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1961 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1721 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1481 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1241 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1001 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "761 24352 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "521 24352 -30 0 -30 0 -30 -5 -29 -7 -27 -14"], [8, "306 24232 -4 -29 -2 -30 0 -30 0 -30 0 -30"], [8, "300 23993 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 23753 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 23513 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 23273 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 23033 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 22793 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 22553 0 -30 0 -30 0 -30 0 -30 1 -30"], [8, "351 22297 23 -19 27 -13 28 -8 30 -5 30 -1"], [14, "280 21079 29 -1 30 -1 29 -1 29 0 29 0 29 1 28 1 29 2 29 2 29 3 29 2 30 2 31 2 31 1 31 1 32 0 31 -1 32 0 32 -2 32 -1 31 -1 31 0 31 0 30 0 31 0 29 0 30 0 30 0 30 0 30 -1 30 -1 30 -2 31 -2 31 -2 30 -3 31 -1 31 -2 31 -1 30 0 30 1 29 1 29 1 29 2 28 2 28 1 28 2 28 0 28 1 28 0 29 0 29 0 30 0 30 0 30 1 31 1 31 1 30 2 31 2 30 1 31 2 30 1 30 0 29 -1 30 -1 29 -1 30 -2 30 -2 30 -3 31 -2 31 -1 31 -1 32 -1 32 0 32 0 32 0 32 0 31 1 31 -1 31 0 30 -1 30 -1 29 -1 29 -1 29 -1 29 0 29 0 29 1 29 1 29 2 30 3 30 2 30 2 30 3 30 1 30 1 30 1 29 0 29 -1 29 0 29 -1 28 -1 29 -1 28 0 29 0 28 1 29 0 30 1 30 0 31 0 31 -1 31 -1 31 -1 32 -2 32 -2 31 -3 32 -2 31 -2 31 -1 30 -1 30 0 30 0 30 1 30 2 30 1 30 2 31 1 30 1 31 0 31 0 31 0 31 0 31 0 31 0 31 1 30 1 30 1 29 2 29 2 28 2 28 1 28 2 28 1 29 0 28 0 29 -1 29 -2 29 -2 30 -2 30 -2 30 -2 30 -1 31 -1 30 0 31 0 30 0 29 0 30 0 29 0 30 -1 29 -1 30 -1 29 -1 30 -2 31 -1 31 -1 31 0 32 0 31 1 32 2 33 2 32 2 31 2 32 3 31 2 30 1 30 1 30 0 29 0 29 0 30 -1 29 0 29 -1 29 0 30 1 29 0 30 1 30 1 31 0 30 5 29 5 27 12 26 12 22 19 20 19 14 23 12 24 6 26 3 28 0 29 -1 29 -2 30 0 30 -1 31 0 31 1 31 1 31 1 31 2 31 1 30 1 30 2 30 1 29 1 30 0 31 0 30 0 31 0 32 0 32 0 32 0 32 1 32 0 32 1 31 2 30 1 30 2 29 1 28 1 28 1 29 1 28 0 29 -1 29 -1 29 -1 30 -1 30 -2 30 -2 30 -2 30 -2 29 -1 29 -1 29 -1 28 0 29 0 28 0 29 0 29 0 29 0 31 0 31 0 31 0 32 -1 32 -1 33 0 32 -1 31 -1 32 -1 31 0 30 0 30 1 29 1 30 1 30 2 30 2 30 2 31 2 31 2 31 1 31 2 31 0 30 1 30 0 29 0 29 -1 28 -1 28 0 27 -1 28 0 28 -1 28 0 29 0 29 1 30 0 30 1 31 0 31 0 31 0 31 -1 30 -1 30 -1 30 -2 29 -2 30 -2 30 -2 30 -2 30 -1 31 -1 31 -1 32 0 32 0 33 1 32 1 32 -4 31 -3 31 -12 27 -12 26 -19 22 -21 19 -24 15 -27 12 -29 7 -29 3 -30 2 -30 -1 -30 0 -30 0 -29 0 -29 0 -28 0 -29 -1 -28 -1 -29 -2 -28 -1 -29 -2 -29 -2 -29 -2 -30 -1 -31 0 -31 0 -31 1 -32 2 -31 2 -32 2 -32 2 -31 2 -31 1 -31 1 -30 1 -30 0 -31 0 -29 0 -30 0 -30 0 -30 0 -31 1 -30 1 -31 1 -31 1 -31 1 -32 1 -31 1 -31 0 -30 -1 -30 -1 -30 -2 -29 -3 -29 -2 -29 -2 -28 -2 -28 -2 -28 -1 -28 -1 -28 0 -29 1 -29 0 -29 1 -30 0 -30 1 -30 0 -31 -1 -30 0 -31 -1 -30 -1 -30 0 -30 0 -29 0 -30 1 -29 2 -29 2 -30 2 -30 3 -30 2 -30 2 -31 2 -31 0 -32 1 -31 -1 -32 -1 -33 -1 -32 -1 -31 -1 -32 -1 -31 -1 -30 0 -30 0 -30 0 -30 0 -29 0 -29 0 -29 0 -29 -1 -29 -2 -30 -2 -30 -2 -30 -2 -30 -2 -30 -2 -30 -1 -30 0 -30 0 -30 1 -29 2 -29 1 -29 2 -28 2 -28 2 -28 1 -29 1 -28 0 -29 0 -29 0 -29 0 -31 0 -30 0 -31 1 -31 1 -32 1 -31 2 -32 2 -31 1 -31 1 -31 1 -30 -1 -30 0 -30 -2 -30 -2 -30 -2 -30 -2 -30 -3 -31 -1 -31 -2 -31 -1 -31 0 -31 0 -32 0 -31 1 -31 0 -31 0 -31 0 -30 -1 -30 0 -29 -1 -29 -1 -28 -1 -28 0 -28 0 -29 0 -28 1 -28 2 -29 2 -30 3 -29 2 -30 2 -30 2 -30 2 -31 0 -30 1 -30 -1 -30 -1 -29 0 -30 -1 -29 -1 -29 -1 -29 0 -29 0 -29 0 -30 1 -30 0 -31 0 -31 0 -31 -1 -32 -1 -32 -2 -32 -2 -32 -2 -32 -3 -31 -2 -32 -1 -31 -1 -30 -1 -30 1 -30 1 -29 1 -29 1 -30 2 -29 2 -30 1 -30 1 -30 0 -30 0 -30 -2 -30 -5 -29 -9 -27 -13 -25 -16 -21 -20 -18 -22 -13 -25 -10 -25 -3 -28 -2 -28 2 -29 2 -29 1 -31 2 -30 1 -32 1 -32 0 -32 0 -32 -1 -32 -1 -32 -1 -31 -1 -31 -1 -30 -1 -30 -1 -30 -1 -29 0 -30 0 -31 0 -30 0 -31 0 -31 0 -31 0 -31 0 -31 -1 -31 -1 -30 -2 -29 -1 -29 -2 -28 -2 -28 -1 -28 -1 -27 -1 -28 -1 -28 0 -29 0 -29 1 -30 2 -30 1 -31 2 -31 1 -30 2 -31 1 -30 2 -30 0 -29 1 -30 0 -29 0 -30 0 -30 0 -30 0 -31 0 -31 0 -32 1 -33 1 -32 1 -32 1 -32 1 -32 1 -31 1 -30 1 -30 0 -29 0 -29 -1 -29 -1 -28 -1 -29 -2 -29 -2 -30 -2 -30 -2 -30 -2 -30 -1 -30 -1 -30 -1 -30 0 -29 0 -28 0 -29 1 -28 0 -28 1 -28 0 -28 0 -29 -1 -29 0 -31 -1 -30 0 -32 -1 -32 -1 -31 0 -32 0 -32 1 -31 0 -31 2 -31 1 -30 2 -30 2 -30 2 -30 2 -30 2 -31 1 -30 1 -32 1 -31 0 -32 2 -31 4 -31 8 -29 13 -26 15 -24 20 -20 22 -18 27 -11 27 -10 29 -2 30 -3 31 0 30 0 30 -1 7 0"], [17, "470 25227 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "417 25330 -23 -19 -23 -21 -21 -22 -20 -23 -17 -25 -14 -27 -5 -30 8 -29 20 -22 27 -11 28 7 21 22 15 5 17 -24 27 -13 29 5 23 19 13 26 0 30 -10 28 -15 25 -18 25 -19 23 -20 22 -27 26"], [18, "720 25343 50 1 50 1 50 1 50 1 50 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -3 50 -2 50 -3 50 -3 49 -4 50 -3 50 -4 50 -3 50 -4 50 -4 50 -4 33 -3"], [19, "816 25079 39 1 39 -7 32 -1"], [19, "830 25094 12 30 -1 40 -1 39 -7 23"], [19, "892 25081 9 34 -1 40 0 39 -1 40 -1 40 -1 38"], [19, "851 25139 29 -8"], [19, "848 25181 31 -6"], [19, "798 25243 36 0 37 -13 49 -19"], [19, "940 25077 26 34"], [19, "1018 25055 -6 30 -25 29"], [19, "931 25140 38 -1 39 -8 22 0"], [19, "921 25208 38 0 40 -7 39 -5 30 6"], [19, "963 25159 13 32 -7 38 -18 35 -40 31"], [19, "987 25212 17 34 24 32 31 18 24 8"], [19, "1383 25059 -37 -3 -36 14 -39 9 -19 2"], [19, "1305 25072 -5 31 -30 25 17 13 41 -1"], [19, "1360 25102 -14 31 -32 23 -32 22 -9 23 39 -7 39 -6 19 2"], [19, "1359 25165 28 38"], [19, "1302 25201 13 28 -2 40 -13 33 -32 -19"], [19, "1250 25236 -21 33 -15 19"], [19, "1367 25239 31 24 16 26"], [19, "1653 25091 -37 7 -35 18 -19 9"], [19, "1548 25165 29 0 39 -9 39 -8 39 -9 38 -7 17 3"], [19, "1600 25120 14 21 -2 40 -2 39 -3 40 -10 31 -31 -17"], [19, "1518 25239 32 3 37 -14 37 -15 33 -13"], [19, "1663 25034 15 33 -1 39 4 40 7 39 12 37 16 36 23 33 30 25 18 -28 5 -28"], [19, "1741 25170 -7 34 -27 29 -34 19 -30 11"], [19, "1722 25071 43 28"], [20, "318 25671 26 0 26 -5 26 -4 27 -4 26 -3 31 4"], [20, "384 25623 3 24 -7 25 -11 24 -13 23 -17 20 -20 17 -16 12"], [20, "374 25700 3 26 -2 26 -4 26 -4 25"], [20, "383 25699 25 -3 24 -1 4 24 1 26 2 26 0 26 -28 -2"], [20, "386 25735 24 -7 10 1"], [20, "384 25765 25 -6 12 1"], [20, "564 25668 26 -2 25 -6 21 -3"], [20, "600 25610 11 21 0 26 0 27 -1 26 1 31"], [20, "602 25670 -10 23 -16 21 -18 18"], [20, "615 25681 18 17"], [20, "641 25635 8 21 2 26 0 27 2 19"], [20, "656 25640 23 -4 22 4 0 26 2 27 0 34"], [20, "657 25669 27 -6"], [20, "660 25698 29 -5"], [20, "658 25724 24 -6 10 -3"], [20, "589 25750 -6 26 -7 19"], [20, "608 25757 12 23 20 16 26 7 26 1 10 -17 -10 -24"], [20, "637 25740 22 19"], [20, "701 25742 23 13 8 11"], [20, "823 25634 25 22"], [20, "808 25676 20 18"], [20, "818 25784 1 -25 12 -23 15 -29"], [20, "864 25672 26 0 26 -6 25 -3"], [20, "890 25620 11 17 0 26 -1 27 -4 17"], [20, "847 25720 26 -2 26 -4 26 -4 26 -4 19 4"], [20, "907 25726 -17 17 -15 21 7 11 26 -6 26 -4"], [20, "924 25741 16 21 13 27"], [20, "1076 25779 12 18 -9 19 -5 9"], [20, "1242 25641 10 22 6 35"], [20, "1250 25640 24 -1 26 -4 22 7 -8 26 -6 23"], [20, "1268 25667 26 -4 12 0"], [20, "1259 25689 26 -5 17 -2"], [20, "1231 25712 7 24 1 30"], [20, "1243 25716 24 -2 27 -5 26 -3 15 14 -3 26 -5 26 -23 -8"], [20, "1274 25646 7 21 0 26 -1 26 -5 21"], [20, "1249 25750 25 -2 25 -6"], [20, "1296 25723 13 22"], [20, "1200 25638 22 22"], [20, "1166 25703 25 -4 19 6 -10 24 10 25 -5 14"], [20, "1171 25775 25 -1 26 1 24 10 25 10 25 8 26 4 33 -6"], [20, "1439 25639 26 -1 26 -6 17 -1"], [20, "1464 25648 -2 21 -15 21 20 0 31 -7"], [20, "1494 25663 17 25"], [20, "1442 25727 26 -2 26 -6 11 0"], [20, "1464 25696 8 22 0 26 -4 9"], [20, "1430 25764 23 1 25 -9 25 -9 13 -5"], [20, "1526 25663 7 21 0 26 0 25"], [20, "1561 25626 13 17 0 26 -1 27 0 26 2 26 1 27 -17 6 -16 -10"], [20, "1742 25617 11 20 0 26 -5 29"], [20, "1759 25650 25 -1 23 -3"], [20, "1660 25699 25 1 26 -4 27 -3 26 -2 26 -2 26 -2 29 6"], [20, "1740 25701 7 19 -1 26 -1 26 -1 26 4 16"], [20, "1763 25721 24 12 11 15"], [20, "1921 25676 26 -4 34 -8"], [20, "1918 25702 7 23 16 5 25 -10 7 -5"], [20, "1975 25684 6 23 -3 20"], [20, "1940 25622 12 17 1 27 0 26 0 27 -1 26 6 20 22 -15 8 -7"], [20, "1991 25645 26 -4 26 -6 26 -4 17 1"], [20, "2026 25646 -3 29"], [20, "1997 25671 9 24 0 26 -1 36"], [20, "2013 25677 25 -5 25 -3 5 24 2 26 2 27 -1 13"], [20, "2026 25690 11 19 -2 26 -4 27 -12 23 -21 16 -18 7"], [20, "2050 25767 20 16 15 22"], [20, "2178 25678 26 0 26 -3 26 -6 23 -1"], [20, "2164 25704 10 23 3 19"], [20, "2180 25712 25 -8 11 15 -9 11"], [20, "2187 25741 24 -7 10 1"], [20, "2152 25772 23 1 25 -9 32 -13"], [20, "2227 25622 17 16 2 26 5 26 6 26 8 25 10 25 15 21 21 17 13 -18 5 -16"], [20, "2288 25697 0 24 -12 23 -17 21 -21 16 -18 10"], [20, "2272 25632 26 21"], [20, "2442 25666 27 0 26 -5 21 -2"], [20, "2469 25614 12 19 0 26 0 26 -4 10"], [20, "2390 25710 25 1 26 -4 26 -4 26 -4 26 -3 27 -2 34 4"], [20, "2529 25636 1 23 -15 22 -17 21 -18 19 -19 18 -21 17 -21 15 -23 14 -10 5"], [20, "2456 25731 7 24 0 26 -1 29"], [20, "2474 25742 24 -9 24 -1 3 26 1 27 -5 21 -12 -3"], [20, "2470 25773 34 -5"], [20, "2467 25804 25 -6 18 2"], [20, "2712 25622 -3 24 -2 24 -3 24 -3 24 -2 23 -3 24 -3 24 -1 11"], [20, "2711 25624 24 -1 25 0 24 0 23 5 16 17 3 23 -11 21 -19 13 -18 5"], [20, "2703 25707 24 0 24 0 24 0 23 5 16 18 4 23 -7 23 -17 17 -22 7 -24 1 -24 0 -31 0"], [20, "2861 25678 -2 24 -3 24 -2 23 -1 24 12 20 23 4 23 -5 19 -14 16 -15"], [20, "2955 25678 -3 24 -3 24 -2 24 -3 24 -2 23"], [20, "3092 25680 -2 24 -2 24 -2 24 -2 24 -3 24 -3 23 -12 20 -20 13 -24 2 -23 -9"], [20, "3090 25705 -16 -17 -22 -8 -24 2 -20 13 -15 18 -8 23 2 24 9 22 19 15 23 4 23 -7 23 -20"], [20, "3182 25772 11 17 -8 20 -6 8"], [20, "324 26009 25 -5 24 -2 -5 26 -7 25 -14 23 -21 15 -15 4"], [20, "324 26035 21 16 21 16 21 24"], [20, "398 25948 7 21 -8 26 -15 28"], [20, "406 25998 24 -10 25 -7 14 11 -10 16"], [20, "415 26016 9 21 -5 26 -9 25 -16 20 -23 15"], [20, "427 26051 15 22 17 20 20 18 29 5"], [20, "660 25940 -5 20 -22 16"], [20, "615 25973 10 21 -1 26 6 22 21 -15 9 -8"], [20, "683 25987 23 -10 17 7 -2 26 -8 25 -26 -2"], [20, "667 25977 9 13 0 26 0 26 0 26 0 34"], [20, "571 25944 25 20"], [20, "543 26021 26 -3 23 1 -10 24 8 25 0 17"], [20, "542 26090 25 -2 26 -3 25 8 25 10 24 10 26 6 26 1 25 -6"], [20, "823 25967 7 23 -3 24 25 -7 25 -8 26 -6 26 -4 21 3"], [20, "869 25930 13 20 -5 26 -7 26 -11 24 -12 24 -15 21 -19 19 -24 18"], [20, "860 26044 25 -6 24 -5 0 24 -10 24 -17 20 -23 12 -26 7 -9 1"], [20, "854 26054 22 13 19 18 21 17 22 14 26 2 23 1"], [20, "912 25949 22 14 5 8"], [20, "1047 26015 11 21 3 26 5 33"], [20, "1057 26019 23 -1 26 -4 25 1 3 21 -4 26 -12 28"], [20, "1073 26056 26 -5 16 1"], [20, "1087 25960 12 17 -1 27 -1 26 -1 27 -5 29"], [20, "1071 26091 23 -5 25 -6"], [20, "1169 25991 24 -4 12 13 -12 23 12 19 15 22 -7 23 -29 -10"], [20, "1155 25989 10 10 -1 26 -1 27 -1 26 -1 26 -2 27 0 14"], [20, "1340 25953 5 23 -14 22 -15 22 -18 20 -11 10"], [20, "1327 26006 1 26 -1 27 -2 26 -2 33"], [20, "1375 25987 -1 23 -18 21"], [20, "1381 26010 26 -2 26 -5 21 -2"], [20, "1342 26059 26 0 27 -3 26 -3 26 -2 33 3"], [20, "1399 25949 15 16 -2 26 -1 26 -1 27 -1 26 0 27 0 26 -1 18"], [20, "1573 25979 3 22 -13 23 -14 14"], [20, "1583 26011 26 -3 26 -7 25 -6 10 1"], [20, "1609 25947 12 16 0 26 -1 26 -6 26"], [20, "1520 26060 26 0 26 -6 26 -4 26 -4 26 -4 26 -3 26 -4 14 5"], [20, "1571 26084 12 21 6 26 3 10"], [20, "1588 26081 22 -1 26 -6 24 3 -4 26 -8 8"], [20, "1598 26123 21 0 26 -4 22 1"], [20, "1820 25954 24 20"], [20, "1771 26018 26 -5 24 -8 0 19 -3 26 -2 27 18 -6 17 -17"], [20, "1937 25964 -24 6 -29 19"], [20, "1866 25984 9 21 0 26 -3 26 -9 25 -16 21 -13 11"], [20, "1883 26018 25 -2 26 -6 27 -5"], [20, "1909 26024 9 14 0 26 0 27 -1 26 -2 26"], [20, "1898 26050 26 8 25 9 6 10"], [20, "2108 25997 -23 7 -22 14 -10 4"], [20, "2045 26048 19 -1 25 -8 25 -8 25 -8 28 -3"], [20, "2079 26014 9 15 1 26 0 26 0 26 -13 11 -12 -7"], [20, "2032 26092 21 -1 24 -11 24 -12 16 -7"], [20, "2112 25957 11 22 2 26 4 26 8 25 11 25 14 22 19 19 18 -2 4 -27"], [20, "2168 26045 -5 23 -17 20 -22 15 -14 5"], [20, "2152 25981 27 15"], [20, "2300 26020 3 10"], [20, "2301 26125 2 9"], [10, "326 26458 31 0 31 1 30 0 31 0 30 -1 30 0 30 -1 30 -1 10 21 -1 30 0 30 -1 30 0 30 -1 31 -6 24 -30 0 -31 0 -30 0 -31 0 -31 0 -30 0 -31 -1 -31 0 -4 -28 -1 -31 0 -31 0 -30 -1 -31 0 -30 0 -17"], [10, "324 26481 26 16 25 17 26 17 25 17 26 15 27 -15 25 -16 26 -16 25 -16 25 -16"], [3, "804 26502 5 34 5 33 4 34 5 34 4 33"], [3, "900 26502 -13 31 -13 31 -14 31 -13 31 -14 31 -5 12"], [3, "900 26502 5 33 5 33 4 34 5 33 5 33"], [3, "997 26501 -14 31 -13 31 -13 31 -14 31 -13 32 -5 11"], [3, "1045 26491 -4 34 -4 34 -4 33 -2 34 17 28 33 6 33 -8 26 -21 23 -21"], [3, "1178 26491 -4 34 -4 34 -4 34 -4 33 -4 33"], [3, "1225 26564 34 1 33 1 34 1 34 -1 14 -18 -13 -31 -25 -22 -34 -3 -32 11 -26 21 -17 29 -7 33 6 33 20 27 30 15 34 -2 29 -16 20 -19"], [3, "1426 26496 -3 34 -4 34 -3 34 -4 34 -3 33"], [3, "1420 26545 24 -23 27 -20 34 -6 33 8 14 30 -1 34 -3 34 -4 33 -3 30"], [3, "1621 26410 -3 34 -4 33 -3 34 -4 34 -3 33 -4 34 -3 34 -2 15"], [3, "1608 26542 25 -23 27 -21 33 -6 33 7 13 30 -1 33 -4 34 -5 34 -3 31"], [3, "1940 26492 -3 34 -3 34 -3 33 -4 34 -3 33"], [3, "1937 26529 -23 -25 -31 -13 -34 3 -29 18 -21 26 -12 32 2 34 13 31 26 21 34 5 32 -9 34 -28"], [3, "2061 26497 -31 15 -24 24 -15 30 -3 33 8 33 24 23 32 10 33 -6 28 -19 21 -26 12 -32 -1 -34 -14 -30 -26 -21 -43 -2"], [3, "2387 26508 -15 -30 -32 -8 -33 6 -26 21 -14 31 -6 33 10 31 30 12 34 -3 26 -20 7 -14"], [3, "2321 26471 -26 23 -15 30 -7 33 8 32 11 14"], [3, "2392 26473 -8 33 -9 33 -8 33 8 28 33 6 27 -20 16 -30 8 -33 -6 -33 -12 -32 -23 -24 -31 -14 -33 -8 -34 3 -33 11 -29 16 -25 23 -17 30 -12 31 -3 33 8 33 14 31 25 22 31 13 34 6 33 -5 32 -12 29 -20"], [3, "2404 26471 -8 33 -9 33 -8 33 8 33"], [3, "2526 26407 -5 33 -4 33 -4 34 -5 33 -4 34 -5 34 -4 33 -2 16"], [3, "2509 26538 25 -23 27 -21 33 -5 33 7 13 29 -2 34 -4 34 -5 33 -5 32"], [3, "2762 26501 -30 15 -24 23 -14 31 -4 33 9 33 24 24 32 9 33 -5 28 -19 21 -26 11 -32 -2 -34 -14 -31 -27 -21 -43 -2"], [3, "2958 26405 -5 34 -4 34 -5 34 -4 34 -5 34 -3 34 1 33 29 17 23 0"], [3, "2911 26490 34 0 34 0 16 0"], [3, "3061 26493 -5 34 -5 33 -4 34 -5 34 -5 33"], [3, "3054 26539 25 -23 27 -20 33 -6 33 7 14 29 -3 34 -4 34 -5 34 -4 32"], [3, "3187 26539 25 -23 27 -21 33 -6 33 7 14 30 -2 34 -5 34 -5 34 -5 31"], [3, "3521 26500 -4 34 -4 34 -4 34 -5 34 -4 32"], [3, "3515 26535 -23 -25 -30 -11 -34 3 -28 18 -22 27 -11 32 0 33 13 31 26 22 33 5 33 -9 33 -29"], [3, "3588 26406 23 1 -23 -1"], [3, "3588 26490 -5 33 -4 34 -5 33 -4 34 -5 32"], [3, "3657 26410 -4 34 -3 34 -4 33 -3 34 -4 33 -3 34 -4 33 -1 15"], [3, "3706 26601 -4 24 4 -23"], [3, "3924 26526 -22 -26 -32 -12 -33 4 -29 18 -22 26 -12 31 1 34 12 32 27 22 33 5 32 -9 34 -28"], [3, "4037 26497 -30 15 -23 24 -13 31 -2 33 10 32 24 24 32 9 33 -5 28 -20 19 -27 11 -32 -4 -33 -16 -29 -27 -20 -42 -2"], [3, "4192 26491 -4 34 -4 33 -5 34 -4 34 -4 33"], [3, "4186 26541 25 -23 27 -21 34 -6 33 6 14 30 -2 33 -5 34 -4 34 -5 31"], [3, "4317 26539 25 -23 27 -20 33 -7 32 7 14 30 -2 34 -4 34 -5 34 -4 31"], [15, "755 26748 51 0 50 0 51 1 50 1 50 0 49 -1 50 -2 51 -2 51 -2 51 -1 52 1 53 1 52 3 51 2 51 2 49 1 49 1 48 0 49 1 49 1 49 2 50 3 50 2 50 2 49 0 50 -1 48 -2 48 -2 48 -3 49 -1 49 0 50 0 51 1 52 0 52 -1 52 -1 52 -1 51 -1 50 0 50 1 50 2 50 3 50 2 51 2 51 0 52 -1 51 -1 50 -1 49 -1 49 -1 48 0 47 0 48 0 48 -2 49 -3 50 -3 50 -4 51 -2 50 -2 51 0 50 1 49 1 49 1 50 0 50 -1 51 -1 51 0 53 0 52 1 52 1 52 2 51 1 50 0 49 -1 28 -2"], [5, "332 27026 23 -4 -3 17 4 22 -16 9"], [5, "320 27023 8 22 1 24 0 24 -2 24 -3 24 1 16"], [5, "388 27020 3 20 -11 22 -12 20 -19 24"], [5, "375 27078 3 24 -2 24 -1 25"], [5, "391 27074 24 -2 23 -5 24 -2 8 2"], [5, "429 27018 10 18 -1 24 0 24 0 24 1 24 -2 21 -23 -6"], [5, "398 27094 16 16"], [5, "596 27002 11 12 -1 24 -1 24 -2 25 -1 24 -6 24"], [5, "611 27073 23 -5 26 -3"], [5, "524 27142 23 4 24 -2 24 -2 24 -1 24 -1 24 -1 21 8"], [5, "765 27003 25 18"], [5, "720 27071 23 -3 23 -9 5 13 -2 24 -2 24 14 3 17 -15"], [5, "812 27015 7 22 -5 23 -16 17"], [5, "824 27012 23 -3 10 11 -2 24 18 12 25 -1"], [5, "817 27083 23 -4 18 6 -7 23 -12 20 -19 14 -27 8"], [5, "808 27092 19 14 16 18 17 17 23 8 26 3"], [5, "1005 26990 -1 19 -16 19 -17 16 -14 10"], [5, "1004 27024 23 -6 23 0 -8 19 -14 19 -17 17 -20 14 -21 11 -27 6"], [5, "997 27037 20 12 18 15 20 15 20 11 24 3 21 -2"], [5, "972 27100 11 19 2 24 4 19"], [5, "981 27101 23 1 24 -3 24 -1 7 18 -5 23 -14 17"], [5, "997 27132 24 -2 21 0"], [5, "1014 27106 4 22 -4 24"], [5, "993 27158 21 -3 27 -2"], [5, "1181 27029 23 -3 23 -6 17 -1"], [5, "1159 27065 23 -1 24 -6 23 -5 25 -3"], [5, "1193 27038 8 19 -3 23 -10 22 -17 16"], [5, "1219 27030 8 21 0 24 1 21"], [5, "1258 27032 6 22 1 26"], [5, "1286 27003 9 19 0 24 2 24 0 24 -23 -7"], [5, "1210 27124 24 0 24 -5 23 -3"], [5, "1231 27100 8 19 0 24 -3 11"], [5, "1178 27166 24 -1 23 -4 24 -3 24 -4 24 -3 15 4"], [5, "1408 27024 11 18 6 23"], [5, "1419 27022 20 -1 24 -6 12 13 -10 15"], [5, "1431 27059 21 -7 31 -2"], [5, "1376 27083 23 -1 24 -4 24 -5 23 -3 24 -3 24 -1 8 3"], [5, "1431 27083 1 19 15 4 24 -5 7 19 -6 23 -13 19 -21 -15"], [5, "1668 26998 -22 3 -22 10 -28 9"], [5, "1577 27054 22 0 23 -5 24 -4 22 -1"], [5, "1625 27016 9 5 -1 24 -1 23 -1 24 -1 24 -2 24 -1 23"], [5, "1628 27052 -9 22 -15 19 -16 17 -15 12"], [5, "1638 27078 22 17"], [5, "1669 27054 8 16 4 24 3 25"], [5, "1685 27064 20 -6 23 -4 6 19 -11 21"], [5, "1689 27108 21 -6 28 0"], [5, "1803 27057 23 -3 27 -6"], [5, "1824 27006 9 19 0 24 1 24 1 25 2 24 0 22 -24 -3"], [5, "1792 27117 18 -9 18 -16 19 -18"], [5, "1871 27012 12 18 3 11"], [5, "1884 27013 23 -4 16 8 -8 9"], [5, "1889 27036 22 -3 13 1"], [5, "1856 27056 10 21 2 9"], [5, "1863 27058 21 -5 -1 19"], [5, "1870 27080 22 -5"], [5, "1903 27046 13 27"], [5, "1911 27045 22 -3 3 16"], [5, "1920 27073 27 -5"], [5, "1854 27104 23 -2 24 -6 23 -4 24 -4 12 3"], [5, "1897 27081 6 19 1 24 0 24 4 20"], [5, "1901 27105 -13 20 -17 16 -15 9"], [5, "1908 27112 17 16 21 12 28 3"], [5, "2070 27000 2 20 -13 20 -14 19 -16 18 -12 9"], [5, "2055 27051 5 22 -1 24 -2 24 -1 27"], [5, "2122 26995 4 20 -11 22 -14 20 -21 20"], [5, "2109 27049 24 -2 24 -5 25 -3"], [5, "2122 27055 6 19 -1 24 -1 24 -2 25 2 24"], [5, "2133 27091 23 -7 13 1"], [5, "2134 27121 23 -6 15 1"], [5, "2313 27013 9 18 -2 24 -4 14"], [5, "2330 27038 23 -5 16 0"], [5, "2283 27031 11 20 -1 18"], [5, "2245 27075 23 1 24 -4 24 -2 24 -2 24 -2 24 -1 10 4"], [5, "2315 27078 7 19 -1 24 -1 15"], [5, "2292 27088 -7 23 -5 12"], [5, "2358 27089 -2 21 -13 20 -16 18 -19 14 -21 11 -21 8"], [5, "2460 27018 23 -4 20 6 -5 24 -5 25"], [5, "2463 27035 4 21 0 24 23 -3 19 4 -3 24 -4 23 -15 12 -11 -7"], [5, "2444 27114 22 -3 27 -14"], [5, "2517 27012 23 -3 28 -3"], [5, "2523 27013 4 22 -3 23"], [5, "2548 27011 6 15 0 24 0 24"], [5, "2535 27034 14 -3"], [5, "2535 27045 13 -4"], [5, "2513 27067 22 -3 30 -13"], [5, "2566 27028 24 -3 0 16 -16 18 -8 5"], [5, "2567 27042 20 13 16 15"], [5, "2574 27080 -21 6 -29 5"], [5, "2554 27093 5 19 -1 24 1 29"], [5, "2541 27103 -22 17"], [5, "2540 27112 -8 19 -16 11"], [5, "2588 27089 -14 20"], [5, "2561 27101 16 17 18 15 28 6"], [5, "2690 27143 11 17 -12 23"], [5, "2851 27045 -22 7 -20 12 -8 3"], [5, "2795 27093 17 -1 23 -7 23 -7 23 -7 25 -3"], [5, "2823 27062 8 13 1 24 -1 24 0 23 -13 8 -10 -6"], [5, "2782 27133 19 -1 22 -10 22 -10 13 -7"], [5, "2856 27013 9 20 0 24 4 24 7 23 9 22 13 20 17 17 16 -6 3 -22"], [5, "2903 27089 -5 21 -16 18 -20 12 -12 5"], [5, "2891 27028 24 14"], [5, "3058 27004 2 20 -13 21 -15 18 -17 17 -19 14 -9 5"], [5, "3069 27022 14 18 17 17 18 16 21 11 25 5"], [5, "3039 27078 23 -1 31 -3"], [5, "3009 27106 23 1 24 -3 24 -3 24 -1 18 4"], [5, "3065 27112 -16 15 -15 18 19 3 23 -5 21 -2"], [5, "3090 27123 17 17 11 20"], [5, "3252 27026 24 0 23 -5 31 -4"], [5, "3238 27055 12 19 4 24 4 10"], [5, "3252 27055 21 -1 23 -5 24 -4 16 11 -7 22 -8 27"], [5, "3266 27078 23 -4 21 -1"], [5, "3263 27100 18 0 24 -4 9 -1"], [5, "3277 27030 11 9 -1 25 0 24 -2 24 -8 22 -16 17 -22 11 -25 7"], [5, "3235 27117 22 8 19 15 19 15 20 12 22 9 24 1 16 -1"], [5, "3424 27069 -2 23 -3 12"], [5, "3458 27065 18 15"], [5, "3445 27016 11 16 0 24 -1 24 -1 24 -1 23 -2 24 -1 28"], [5, "3484 27070 24 -1 23 -5 19 8 -7 23 -7 7"], [5, "3467 27108 23 0 24 -3 24 -2 24 -2 18 4"], [5, "3504 27022 11 16 -2 24 -1 24 -3 24 -4 24 -12 20 -19 14 -12 4"], [5, "3511 27109 11 21 15 19 16 18 24 6 9 3"], [5, "3657 27044 24 -3 30 -6"], [5, "3658 27065 24 -4 22 -4"], [5, "3640 27090 23 -2 22 -7 25 -5"], [5, "3677 27012 8 20 -1 24 -5 23 -10 22 -21 19"], [5, "3727 27029 22 -4 0 18 9 18 8 21 -27 -5"], [5, "3720 27029 6 18 0 24 1 24"], [5, "3677 27110 8 20 -1 26"], [5, "3688 27116 17 -6 24 -4 22 2 1 22 -5 20 -16 -8"], [5, "3707 27090 9 15 1 24 0 24 1 30"], [5, "3886 27014 3 20 -11 21 -14 20 -15 18 -7 7"], [5, "3879 27059 3 24 0 24 -2 24 0 28"], [5, "3931 27009 4 20 -9 23 -11 21 -10 13"], [5, "3924 27068 23 -7 23 -6 11 12 -12 14"], [5, "3936 27078 9 17 1 24 0 24 -5 19 -21 -10"], [5, "3916 27109 -7 23 -3 9"], [5, "3973 27102 18 16 9 17"], [5, "4125 26995 21 18"], [5, "4085 27032 -3 22 -4 18"], [5, "4092 27044 22 -6 23 -4 24 -3 24 -2 -1 18 -8 9"], [5, "4110 27070 23 -1 24 -5 10 0"], [5, "4129 27074 8 18 -1 24 4 17"], [5, "4146 27103 22 -6 9 1"], [5, "4099 27095 0 21 -13 20 -22 20"], [5, "4106 27115 16 16 19 14 21 12 22 9 24 0 18 -2"], [5, "4311 27013 5 20 -11 21 -12 21 -14 19 -10 12"], [5, "4306 27070 6 21 1 24 -1 24 2 23"], [5, "4364 27016 25 19"], [5, "4343 27066 23 -1 23 -6 24 -5 9 -1"], [5, "4349 27089 15 25"], [5, "4399 27078 3 21 -8 22 -11 17"], [5, "4327 27148 23 -1 24 -4 24 -3 24 -2 27 3"], [5, "4539 27165 -10 16 -19 0 -9 -17 11 -16 19 1 7 18"], [10, "4442 27505 25 0 25 -1 25 0 26 0 25 0 25 0 25 0 25 -1 25 0 25 0 26 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0"], [10, "5131 27428 7 26 1 37"], [10, "5161 27404 8 24 0 30 -1 33"], [10, "5203 27415 30 -2 24 3 -12 28 -20 23 -36 13"], [10, "5197 27431 25 17 23 21 26 15 40 3"], [10, "5149 27505 7 29 -5 30 0 13"], [10, "5167 27505 28 -1 30 -6 15 17 -2 31 -3 29"], [10, "5181 27519 11 24 -6 30 -14 27 -27 14 -28 5"], [10, "5208 27582 26 17 17 22"], [10, "5412 27418 16 23 7 30 7 30 5 11"], [10, "5433 27422 29 -2 30 -5 30 -5 30 3 -2 30 -8 30 -20 25"], [10, "5461 27462 30 -6 30 -2"], [10, "5479 27421 10 26 -1 30 -5 12"], [10, "5454 27507 28 -9 31 -4 12 -1"], [10, "5411 27533 -8 30 -10 23"], [10, "5445 27541 13 28 23 20 29 8 31 3 25 -10 -13 -27 -5 -12"], [10, "5483 27519 27 23"], [10, "5562 27512 28 14 17 18"], [10, "5765 27387 28 12 9 9"], [10, "5716 27430 28 3 31 -3 31 -4 30 -3 22 4"], [10, "5801 27438 -2 25 -19 24 -25 19 -29 10 -30 2 -13 -1"], [10, "5742 27455 26 15 23 21 24 19 26 17 29 5 36 0"], [10, "5746 27534 7 26 -11 29 -21 22 -13 6"], [10, "5799 27523 7 27 -3 31 -1 30 1 16"], [8, "279 24805 30 0 30 1 30 1 30 1 31 0 30 0 31 -1 31 0 31 0 32 -1 31 0 32 1 31 1 31 2 31 2 30 2 30 2 29 2 29 2 28 2 28 0 28 0 29 0 28 -1 29 -2 29 -1 29 -2 30 -1 29 -1 31 0 30 -1 30 0 30 1 30 0 30 -1 29 0 29 -1 29 -1 29 -2 29 -2 29 -2 30 -2 29 -1 31 -1 30 0 31 1 32 1 31 1 32 2 32 2 32 2 32 2 32 1 31 1 31 1 30 0 30 0 30 -1 29 0 30 1 29 0 30 1 29 1 30 1 31 2 30 1 30 1 31 0 30 0 31 -1 30 -2 29 -2 30 -2 29 -3 28 -2 29 -2 28 -1 28 -1 28 -1 28 0 28 1 29 0 29 1 30 0 30 1 31 -1 31 0 31 -1 31 0 31 -1 31 0 31 0 30 1 30 1 30 2 30 2 30 2 30 3 30 2 30 2 31 1 31 0 31 0 31 0 32 -1 32 -1 31 -1 32 -2 31 0 31 -1 31 0 30 0 29 0 30 0 28 0 29 0 28 -1 29 -1 28 -1 29 -2 29 -3 29 -2 30 -1 30 -2 30 -1 30 0 30 1 30 1 30 1 29 2 29 2 29 2 29 1 29 1 29 1 28 0 29 0 30 0 30 0 30 0 30 0 32 1 31 1 32 2 32 2 32 1 32 1 31 1 32 1 31 -1 30 -1 30 -1 30 -2 30 -3 30 -2 29 -2 30 -2 30 -1 30 -1 31 0 30 0 31 0 31 1 30 0 31 0 30 0 30 -1 30 -1 29 -1 29 -1 28 0 28 -1 28 1 28 0 28 2 29 2 28 2 29 2 30 3 29 2 31 2 30 1 31 0 31 0 31 0 30 -1 31 -1 30 -1 30 4 29 4 27 13 26 14 22 20 21 22 16 25 14 27 9 28 5 29 4 29 2 28 2 27 1 28 2 28 2 28 1 29 1 29 1 30 -1 30 0 31 -1 31 -1 32 -1 32 -2 31 -1 31 -1 31 -1 30 -1 30 0 30 0 30 0 30 0 30 0 31 0 31 0 32 -1 32 -1 32 -1 31 -1 32 -2 31 -1 30 -2 30 -1 29 -1 28 -1 28 0 28 0 28 1 28 1 29 2 29 2 29 1 30 2 30 2 30 1 30 1 30 1 30 0 29 0 29 0 29 0 29 0 29 0 29 0 30 0 30 1 31 1 31 1 32 1 32 1 33 1 32 0 32 1 32 0 31 -1 30 -1 30 -1 30 -2 29 -2 29 -2 30 -2 30 -2 30 -2 30 -1 30 -1 31 0 31 0 30 0 30 1 29 0 29 1 29 0 28 1 27 0 28 -1 28 0 28 0 28 -1 29 -1 30 -5 30 -4 31 -13 28 -13 28 -20 23 -19 23 -24 15 -25 14 -27 8 -27 4 -28 2 -29 0 -29 0 -29 1 -30 1 -30 1 -30 2 -31 2 -31 2 -31 2 -31 2 -31 1 -31 0 -30 0 -31 -1 -30 -2 -29 -2 -30 -2 -30 -1 -30 -2 -30 -1 -31 -1 -31 0 -31 0 -31 0 -32 0 -32 0 -32 -1 -31 0 -32 -1 -31 -2 -30 -1 -30 -2 -30 -1 -29 -1 -29 0 -28 0 -29 1 -28 1 -29 2 -28 2 -29 3 -30 2 -29 2 -30 1 -30 1 -30 1 -30 0 -30 -1 -30 0 -30 -1 -29 0 -29 0 -29 1 -28 0 -29 1 -29 1 -29 1 -29 0 -30 0 -30 -1 -31 -1 -31 -2 -31 -2 -32 -2 -32 -3 -32 -2 -32 -2 -31 -1 -32 -1 -31 0 -30 1 -30 0 -30 1 -30 1 -30 1 -30 1 -29 0 -30 0 -30 0 -31 0 -30 -1 -31 0 -31 1 -31 0 -30 2 -31 1 -30 2 -29 3 -30 2 -28 2 -29 1 -28 1 -28 1 -28 -1 -28 -1 -28 -1 -29 -2 -29 -1 -29 -2 -30 -1 -30 -1 -30 0 -31 -1 -31 0 -31 1 -30 0 -31 -1 -30 0 -30 -1 -30 -2 -30 -1 -29 -2 -30 -2 -30 -1 -30 -1 -31 -1 -30 0 -31 1 -32 2 -32 2 -32 2 -32 2 -31 2 -32 2 -31 1 -31 1 -31 0 -30 0 -29 0 -29 -1 -29 0 -29 0 -29 1 -28 1 -29 1 -29 1 -30 1 -29 1 -30 0 -30 0 -30 0 -30 -2 -30 -2 -30 -2 -30 -2 -29 -3 -29 -2 -28 -2 -29 -1 -28 0 -29 -1 -28 1 -29 0 -29 1 -30 1 -31 0 -30 1 -32 0 -31 -1 -32 0 -32 -1 -31 0 -32 0 -31 0 -31 1 -31 2 -30 1 -30 3 -30 2 -30 2 -30 2 -30 2 -30 1 -30 0 -31 0 -31 -1 -31 -1 -31 -2 -31 -1 -31 -1 -31 -1 -30 -1 -30 0 -29 0 -29 0 -29 0 -28 0 -28 -3 -28 -6 -26 -10 -25 -16 -23 -18 -20 -24 -17 -25 -13 -28 -12 -29 -4 -30 -5 -29 0 -29 -1 -29 0 -28 -1 -28 0 -28 1 -28 0 -29 0 -29 1 -30 1 -29 0 -30 0 -31 0 -30 -1 -29 -1 -30 -1 -29 -2 -29 -2 -29 -2 -28 -2 -29 -2 -29 -1 -29 -1 -30 -1 -31 -1 -31 0 -32 1 -33 1 -32 1 -32 1 -32 1 -32 1 -31 0 -30 1 -30 0 -30 0 -30 0 -29 0 -30 0 -30 0 -30 0 -30 0 -31 1 -31 1 -31 2 -30 2 -30 1 -30 2 -29 2 -28 1 -28 1 -28 1 -27 0 -28 0 -28 -1 -28 -1 -29 -2 -30 -1 -31 -2 -30 -1 -31 -2 -31 -1 -32 0 -30 -1 -31 0 -30 0 -30 0 -30 0 -29 0 -30 0 -30 0 -31 -1 -31 -1 -32 -2 -32 -1 -32 -1 -32 -2 -32 -1 -32 0 -31 -1 -30 1 -30 0 -29 1 -29 2 -28 1 -28 2 -29 2 -28 2 -29 2 -30 4 -29 6 -30 10 -28 14 -27 17 -23 21 -21 23 -18 27 -12 27 -10 30 -3 30 -2 30 0 30 0 31 -1 4 0"]];

// src/onboarding/guide-board.ts
var WELCOME_FOLDER = "Infinite Boards";
var WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8.board`;
var WELCOME_GUIDE_VERSION = 7;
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
  plugin.addCommand({
    id: "insert-text-box",
    name: "\u63D2\u5165\u6587\u5B57\u6846",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertTextBox();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-sticky-note",
    name: "\u63D2\u5165\u4FBF\u5229\u8D34",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertStickyNote();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-note-card",
    name: "\u63D2\u5165 Obsidian \u7B14\u8BB0\u5361\u7247",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openNotePicker();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-arrow-shape",
    name: "\u63D2\u5165\u7BAD\u5934",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertShape("arrow");
      return true;
    }
  });
}

// src/plugin/settings.ts
var TOOLS = ["ballpoint", "pen", "highlighter", "laser", "eraser", "select", "hand"];
var INK_ENGINES = ["classic", "calligraphy"];
var PRESSURE_MODES = ["off", "soft", "standard", "strong"];
var ERASER_MODES = ["partial", "stroke"];
var SELECTION_MODES = ["lasso", "rectangle"];
var PAPER_PATTERNS2 = ["grid", "dots", "ruled", "plain"];
var PAPER_DENSITIES2 = ["compact", "standard", "wide"];
var PAPER_TONES2 = ["classic", "warm", "pure", "dark", "midnight"];
var DARK_PAPER_TONES2 = ["dark", "midnight"];
var SHAPE_BAR_DOCKS = ["left", "top", "right"];
function numberInRange(value, fallback, minimum, maximum) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
}
function color(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}
function brush(kind, loaded) {
  var _a, _b, _c;
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const base = {
    kind,
    color: color(loaded == null ? void 0 : loaded.color, defaults.color),
    size: numberInRange(loaded == null ? void 0 : loaded.size, defaults.size, 0.5, 64),
    opacity: numberInRange(loaded == null ? void 0 : loaded.opacity, defaults.opacity, 0.01, 1),
    pressure: (loaded == null ? void 0 : loaded.pressure) && PRESSURE_MODES.includes(loaded.pressure) ? loaded.pressure : defaults.pressure
  };
  if (kind !== "highlighter") {
    base.inkEngine = (loaded == null ? void 0 : loaded.inkEngine) && INK_ENGINES.includes(loaded.inkEngine) ? loaded.inkEngine : (_a = defaults.inkEngine) != null ? _a : "calligraphy";
    base.stabilization = numberInRange(loaded == null ? void 0 : loaded.stabilization, (_b = defaults.stabilization) != null ? _b : 0.38, 0, 1);
    base.taper = numberInRange(loaded == null ? void 0 : loaded.taper, (_c = defaults.taper) != null ? _c : kind === "pen" ? 0.65 : 0.15, 0, 1);
  }
  return base;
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
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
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
      tone: ((_g = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _g.tone) && PAPER_TONES2.includes(loaded.paper.tone) ? loaded.paper.tone : DEFAULT_SETTINGS.paper.tone,
      followObsidianTheme: typeof ((_h = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _h.followObsidianTheme) === "boolean" ? loaded.paper.followObsidianTheme : true,
      darkTone: ((_i = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _i.darkTone) && DARK_PAPER_TONES2.includes(loaded.paper.darkTone) ? loaded.paper.darkTone : "dark",
      density: ((_j = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _j.density) && PAPER_DENSITIES2.includes(loaded.paper.density) ? loaded.paper.density : "standard"
    },
    holdToShape: typeof (loaded == null ? void 0 : loaded.holdToShape) === "boolean" ? loaded.holdToShape : DEFAULT_SETTINGS.holdToShape,
    favoriteBrushes: mergeFavoriteBrushes(loaded == null ? void 0 : loaded.favoriteBrushes),
    boardGroups: mergeBoardGroups(loaded == null ? void 0 : loaded.boardGroups),
    boardBookmarks: mergeBoardBookmarks(loaded == null ? void 0 : loaded.boardBookmarks),
    shapeBarDock: (loaded == null ? void 0 : loaded.shapeBarDock) && SHAPE_BAR_DOCKS.includes(loaded.shapeBarDock) ? loaded.shapeBarDock : DEFAULT_SETTINGS.shapeBarDock,
    onboarding: {
      welcomeGuideVersion: numberInRange(
        (_k = loaded == null ? void 0 : loaded.onboarding) == null ? void 0 : _k.welcomeGuideVersion,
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
    new import_obsidian5.Setting(containerEl).setName("\u7EB8\u5F20\u95F4\u8DDD").setDesc("\u8C03\u6574\u65B9\u683C\u3001\u70B9\u9635\u4E0E\u6A2A\u7EBF\u7684\u758F\u5BC6\uFF0C\u5339\u914D\u4F60\u7684\u65E5\u5E38\u5B57\u53F7\u4E60\u60EF\u3002").addDropdown((dropdown) => {
      var _a;
      for (const [key, meta] of Object.entries(PAPER_DENSITIES)) dropdown.addOption(key, meta.label);
      dropdown.setValue((_a = this.plugin.settings.paper.density) != null ? _a : "standard").onChange(async (value) => {
        this.plugin.settings.paper.density = value;
        await this.plugin.saveSettings();
        this.plugin.refreshOpenViews();
      });
    });
    new import_obsidian5.Setting(containerEl).setName("\u8DDF\u968F Obsidian \u6DF1\u8272\u5916\u89C2").setDesc("\u5F00\u542F\u540E\uFF0CObsidian \u5207\u6362\u81F3\u6DF1\u8272\u4E3B\u9898\u65F6\u81EA\u52A8\u5207\u6362\u6DF1\u8272\u62A4\u773C\u58C1\u7EB8\uFF0C\u5E76\u81EA\u52A8\u53CD\u8272\u663E\u793A\u9ED1\u8272\u7B14\u8FF9\uFF08\u4E0D\u4FEE\u6539\u539F\u7B14\u8BB0\uFF09\u3002").addToggle((toggle) => toggle.setValue(this.plugin.settings.paper.followObsidianTheme !== false).onChange(async (value) => {
      var _a;
      this.plugin.settings.paper.followObsidianTheme = value;
      if (value && ((_a = PAPER_TONES[this.plugin.settings.paper.tone]) == null ? void 0 : _a.isDark)) {
        this.plugin.settings.paper.darkTone = this.plugin.settings.paper.tone;
        this.plugin.settings.paper.tone = "classic";
      }
      await this.plugin.saveSettings();
      this.plugin.refreshOpenViews();
    }));
    new import_obsidian5.Setting(containerEl).setName("\u58C1\u7EB8\u989C\u8272").setDesc("\u53EF\u9009 3 \u79CD\u6D45\u8272\u7EB8\u5F20\u4E0E 2 \u79CD\u6DF1\u8272\u58C1\u7EB8\uFF1B\u6DF1\u8272\u58C1\u7EB8\u4E0B\u9ED1\u8272\u7B14\u8FF9\u4E0E\u6587\u5B57\u4EC5\u5728\u663E\u793A\u5C42\u53CD\u8272\uFF0C\u4E0D\u6539\u52A8\u539F\u753B\u677F\u6587\u4EF6\u3002").addDropdown((dropdown) => {
      for (const [key, meta] of Object.entries(PAPER_TONES)) dropdown.addOption(key, meta.label);
      dropdown.setValue(this.plugin.settings.paper.tone).onChange(async (value) => {
        applyPaperToneSelection(this.plugin.settings.paper, value);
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
    new import_obsidian5.Setting(containerEl).setName(`\u8054\u7CFB\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`).setDesc("\u4F7F\u7528\u4E2D\u6709\u4EFB\u4F55\u5EFA\u8BAE\u3001Bug \u6216\u529F\u80FD\u60F3\u6CD5\uFF0C\u6B22\u8FCE\u76F4\u63A5\u53D1\u90AE\u4EF6\u7ED9\u8D24\u601D\u9F50\u3002\u53CD\u9988\u95EE\u9898\u65F6\u53EF\u5728\u753B\u677F\u53F3\u4E0A\u89D2\u201C\u5DF2\u4FDD\u5B58\u201D\u8FDE\u7EED\u70B9\u51FB 5 \u4E0B\u5BFC\u51FA\u8BCA\u65AD\u65E5\u5FD7\u3002").addButton((button) => button.setButtonText("\u590D\u5236\u90AE\u7BB1").onClick(() => {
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
var import_obsidian25 = require("obsidian");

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
var ReorderElementsCommand = class {
  constructor(beforeIds, afterIds) {
    this.beforeIds = beforeIds;
    this.afterIds = afterIds;
    this.label = "\u8C03\u6574\u56FE\u5C42";
    this.estimatedBytes = estimatedBytes([beforeIds, afterIds]);
  }
  execute(state) {
    return this.apply(state, this.afterIds);
  }
  undo(state) {
    return this.apply(state, this.beforeIds);
  }
  apply(state, order) {
    const byId = new Map(state.elements.map((element) => [element.id, element]));
    const ordered = order.map((id) => byId.get(id)).filter((element) => element !== void 0);
    const included = new Set(order);
    return { ...state, elements: [...ordered, ...state.elements.filter((element) => !included.has(element.id))] };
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
  const swallowedPointers = /* @__PURE__ */ new Set();
  const swallowedTouches = /* @__PURE__ */ new Set();
  let swallowController = null;
  const releaseSwallowListeners = () => {
    if (swallowedPointers.size > 0 || swallowedTouches.size > 0) return;
    swallowController == null ? void 0 : swallowController.abort();
    swallowController = null;
  };
  const ensureSwallowListeners = () => {
    if (swallowController) return;
    const controller = new AbortController();
    swallowController = controller;
    const opts = { capture: true, passive: false, signal: controller.signal };
    inputWindow.addEventListener("pointermove", (event) => {
      if (!swallowedPointers.has(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, opts);
    inputWindow.addEventListener("pointerup", (event) => {
      if (!swallowedPointers.delete(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    }, opts);
    inputWindow.addEventListener("pointercancel", (event) => {
      if (!swallowedPointers.delete(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    }, opts);
    inputWindow.addEventListener("touchmove", (event) => {
      if (swallowedTouches.size === 0) return;
      for (let i = 0; i < event.changedTouches.length; i++) {
        if (swallowedTouches.has(event.changedTouches[i].identifier)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
      }
    }, opts);
    const finishTouch = (event) => {
      if (swallowedTouches.size === 0) return;
      let matched = false;
      for (let i = 0; i < event.changedTouches.length; i++) {
        if (swallowedTouches.delete(event.changedTouches[i].identifier)) matched = true;
      }
      if (!matched) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    };
    inputWindow.addEventListener("touchend", finishTouch, opts);
    inputWindow.addEventListener("touchcancel", finishTouch, opts);
  };
  host.uiEvents.register(() => {
    swallowedPointers.clear();
    swallowedTouches.clear();
    swallowController == null ? void 0 : swallowController.abort();
    swallowController = null;
  });
  host.uiEvents.registerDomEvent(inputWindow, "pointerdown", (event) => {
    if (!host.isTextEditing()) return;
    if (!host.isCanvasInputEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowedPointers.add(event.pointerId);
    ensureSwallowListeners();
    host.commitTextEditor(true);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchstart", (event) => {
    if (!host.isTextEditing()) return;
    if (!host.isCanvasInputEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    for (let i = 0; i < event.changedTouches.length; i++) {
      swallowedTouches.add(event.changedTouches[i].identifier);
    }
    ensureSwallowListeners();
    host.commitTextEditor(true);
  }, { capture: true, passive: false });
  registerScribbleGuard(inputDocument, "input", host);
  host.uiEvents.registerDomEvent(inputDocument, "selectstart", (event) => {
    var _a;
    if ((_a = host.getPasteProxy()) == null ? void 0 : _a.contains(event.target)) return;
    event.preventDefault();
    host.traceInput("selectstart-blocked", `target=${formatTraceTarget(event.target)}`);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "resize", () => {
    host.onViewportGeometryChanged();
  }, { passive: true });
  if (typeof window !== "undefined" && window.visualViewport) {
    const visualViewport = window.visualViewport;
    const onVisualViewport = () => host.onViewportGeometryChanged();
    visualViewport.addEventListener("resize", onVisualViewport, { passive: true });
    visualViewport.addEventListener("scroll", onVisualViewport, { passive: true });
    host.uiEvents.register(() => {
      visualViewport.removeEventListener("resize", onVisualViewport);
      visualViewport.removeEventListener("scroll", onVisualViewport);
    });
  }
  host.uiEvents.registerDomEvent(inputDocument, "scroll", (event) => {
    host.recordInputDocumentScroll();
    host.traceInput("input-scroll", `target=${formatTraceTarget(event.target)}`);
    if (host.useIosTouchEvents && !host.isTextEditing()) host.onViewportGeometryChanged();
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
      if (host.useIosTouchEvents && !host.isTextEditing()) host.onViewportGeometryChanged();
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
    penButtonPress = button ? { pointerId: event.pointerId, button, startX: event.clientX, startY: event.clientY } : null;
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "pointerup", (event) => {
    const press = penButtonPress;
    if (!press || event.pointerId !== press.pointerId) return;
    penButtonPress = null;
    const hit = press.button.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    const rect = press.button.getBoundingClientRect();
    const slop = 10;
    const withinPaddedRect = event.clientX >= rect.left - slop && event.clientX <= rect.right + slop && event.clientY >= rect.top - slop && event.clientY <= rect.bottom + slop;
    const withinTapDistance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY) <= 18;
    if (!(hit && press.button.contains(hit)) && !(withinPaddedRect && withinTapDistance)) return;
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

// src/platform/ios-viewport-resync.ts
var POST_EDIT_DELAYS_MS = [60, 280, 520];
var VIEWPORT_DEBOUNCE_DELAYS_MS = [90, 320];
var FRAME_RESYNC_CLASS = "is-ios-frame-resync";
function resetAncestorScrollOffsets(start) {
  var _a, _b;
  if (!start) return 0;
  let resetCount = 0;
  const seen = /* @__PURE__ */ new Set();
  const clear = (el) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    if (el.scrollTop !== 0 || el.scrollLeft !== 0) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
      resetCount += 1;
    }
  };
  let cursor = start;
  while (cursor) {
    clear(cursor);
    cursor = cursor.parentElement;
  }
  clear((_a = start.ownerDocument) == null ? void 0 : _a.body);
  clear((_b = start.ownerDocument) == null ? void 0 : _b.documentElement);
  return resetCount;
}
var IosViewportResyncController = class {
  constructor(host) {
    this.host = host;
    this.postEditTimers = [];
    this.viewportTimers = [];
    this.nudgeFrame = 0;
    this.nudgeInFlight = false;
  }
  getWin() {
    if (this.host.win) return this.host.win;
    return typeof window !== "undefined" ? window : null;
  }
  clearTimers(list, win) {
    if (win) {
      for (const id of list) win.clearTimeout(id);
    }
    list.length = 0;
  }
  cancelNudge(win) {
    var _a;
    if (this.nudgeFrame && win) win.cancelAnimationFrame(this.nudgeFrame);
    this.nudgeFrame = 0;
    this.nudgeInFlight = false;
    (_a = this.host.getInputFrame()) == null ? void 0 : _a.classList.remove(FRAME_RESYNC_CLASS);
  }
  resyncNow(forceFrameNudge = false) {
    var _a;
    const win = this.getWin();
    const contentEl = this.host.getContentEl();
    const inputFrame = this.host.getInputFrame();
    let resetCount = resetAncestorScrollOffsets(contentEl);
    const frameDoc = inputFrame == null ? void 0 : inputFrame.contentDocument;
    for (const el of [frameDoc == null ? void 0 : frameDoc.body, frameDoc == null ? void 0 : frameDoc.documentElement]) {
      if (el && (el.scrollTop !== 0 || el.scrollLeft !== 0)) {
        el.scrollTop = 0;
        el.scrollLeft = 0;
        resetCount += 1;
      }
    }
    try {
      (_a = inputFrame == null ? void 0 : inputFrame.contentWindow) == null ? void 0 : _a.scrollTo(0, 0);
    } catch (e) {
    }
    const hadHostScroll = win ? win.scrollX !== 0 || win.scrollY !== 0 : false;
    const vvOffset = (win == null ? void 0 : win.visualViewport) ? win.visualViewport.offsetTop !== 0 || win.visualViewport.offsetLeft !== 0 : false;
    if (hadHostScroll && win) {
      try {
        win.scrollTo(0, 0);
      } catch (e) {
      }
    }
    if (win && this.host.isIosInput() && !this.host.isTextEditing() && (forceFrameNudge || hadHostScroll || resetCount > 0 || vvOffset)) {
      this.cancelNudge(win);
      this.nudgeInFlight = true;
      try {
        win.scrollTo(0, 1);
      } catch (e) {
      }
      inputFrame == null ? void 0 : inputFrame.classList.add(FRAME_RESYNC_CLASS);
      this.nudgeFrame = win.requestAnimationFrame(() => {
        var _a2, _b, _c;
        this.nudgeFrame = 0;
        this.nudgeInFlight = false;
        try {
          win.scrollTo(0, 0);
        } catch (e) {
        }
        const frame = this.host.getInputFrame();
        frame == null ? void 0 : frame.classList.remove(FRAME_RESYNC_CLASS);
        try {
          (_a2 = frame == null ? void 0 : frame.contentWindow) == null ? void 0 : _a2.scrollTo(0, 0);
        } catch (e) {
        }
        this.host.onResizeCanvas();
        (_c = (_b = this.host).onTrace) == null ? void 0 : _c.call(
          _b,
          "ios-viewport-resync",
          `forced=${forceFrameNudge ? 1 : 0} hostScroll=${hadHostScroll ? 1 : 0} resets=${resetCount} vv=${vvOffset ? 1 : 0}`
        );
      });
    }
    this.host.onResizeCanvas();
  }
  schedulePostEditResync() {
    const win = this.getWin();
    this.clearTimers(this.postEditTimers, win);
    if (!win) {
      this.host.onResizeCanvas();
      return;
    }
    for (const delay of POST_EDIT_DELAYS_MS) {
      const id = win.setTimeout(() => {
        if (this.host.isTextEditing()) return;
        this.resyncNow(true);
      }, delay);
      this.postEditTimers.push(id);
    }
  }
  onVisualViewportChange() {
    this.host.onResizeCanvas();
    if (!this.host.isIosInput() || this.host.isTextEditing() || this.nudgeInFlight) return;
    const win = this.getWin();
    if (!win) return;
    this.clearTimers(this.viewportTimers, win);
    for (const delay of VIEWPORT_DEBOUNCE_DELAYS_MS) {
      const id = win.setTimeout(() => {
        if (this.host.isTextEditing() || this.nudgeInFlight) return;
        this.resyncNow(false);
      }, delay);
      this.viewportTimers.push(id);
    }
  }
  dispose() {
    const win = this.getWin();
    this.clearTimers(this.postEditTimers, win);
    this.clearTimers(this.viewportTimers, win);
    this.cancelNudge(win);
  }
};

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
function reorderElements(elements, selectedIds, direction) {
  const selected = (element) => selectedIds.has(element.id);
  const result = [...elements];
  if (direction === "front") return [...result.filter((element) => !selected(element)), ...result.filter(selected)];
  if (direction === "back") return [...result.filter(selected), ...result.filter((element) => !selected(element))];
  if (direction === "forward") {
    for (let index = result.length - 2; index >= 0; index--) {
      if (selected(result[index]) && !selected(result[index + 1])) [result[index], result[index + 1]] = [result[index + 1], result[index]];
    }
  } else {
    for (let index = 1; index < result.length; index++) {
      if (selected(result[index]) && !selected(result[index - 1])) [result[index], result[index - 1]] = [result[index - 1], result[index]];
    }
  }
  return result;
}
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
function rotateBox(box, degrees) {
  const result = structuredClone(box);
  result.rotation = ((result.rotation + degrees) % 360 + 360) % 360;
  result.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return result;
}
function snapRotationAngle(degrees, options) {
  var _a;
  const norm = (degrees % 360 + 360) % 360;
  if ((options == null ? void 0 : options.step) && options.step > 0) {
    return { angle: Math.round(norm / options.step) * options.step % 360, snapped: true };
  }
  const threshold = (_a = options == null ? void 0 : options.snapThreshold) != null ? _a : 5;
  const target = Math.round(norm / 45) * 45 % 360;
  const diff = Math.abs((norm - target + 540) % 360 - 180);
  if (diff <= threshold) return { angle: target, snapped: true };
  return { angle: norm, snapped: false };
}
function rotateBoxFromBottomHandle(box, point, options) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const rawDegrees = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI - 90;
  const snapped = snapRotationAngle(rawDegrees, (options == null ? void 0 : options.shiftKey) ? { step: 15 } : { snapThreshold: 5 });
  const result = structuredClone(box);
  result.rotation = snapped.angle;
  result.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return { box: result, angle: Math.round(snapped.angle) % 360, snapped: snapped.snapped };
}
function rotateBoxToPoint(box, point) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const degrees = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI + 90;
  const result = structuredClone(box);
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
function resetImageCrop(image) {
  if (image.crop.x === 0 && image.crop.y === 0 && image.crop.width === 1 && image.crop.height === 1) return structuredClone(image);
  const fullWidth = image.width / image.crop.width;
  const fullHeight = image.height / image.crop.height;
  const visibleSourceCenterX = image.crop.x + image.crop.width / 2;
  const visibleSourceCenterY = image.crop.y + image.crop.height / 2;
  const localShiftX = (0.5 - visibleSourceCenterX) * fullWidth;
  const localShiftY = (0.5 - visibleSourceCenterY) * fullHeight;
  const radians = image.rotation * Math.PI / 180;
  const currentCenterX = image.x + image.width / 2;
  const currentCenterY = image.y + image.height / 2;
  const fullCenterX = currentCenterX + localShiftX * Math.cos(radians) - localShiftY * Math.sin(radians);
  const fullCenterY = currentCenterY + localShiftX * Math.sin(radians) + localShiftY * Math.cos(radians);
  const result = structuredClone(image);
  result.x = fullCenterX - fullWidth / 2;
  result.y = fullCenterY - fullHeight / 2;
  result.width = fullWidth;
  result.height = fullHeight;
  result.crop = { x: 0, y: 0, width: 1, height: 1 };
  result.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return result;
}

// src/selection/controller.ts
var SelectionController = class {
  constructor() {
    this.ids = /* @__PURE__ */ new Set();
    this.drag = null;
    this.imageEditMode = null;
    this.connectorPolylines = null;
  }
  get dragHud() {
    var _a, _b;
    return (_b = (_a = this.drag) == null ? void 0 : _a.hud) != null ? _b : null;
  }
  get endpointAttachTargetId() {
    var _a, _b;
    return ((_a = this.drag) == null ? void 0 : _a.kind) === "endpoint" ? (_b = this.drag.attachTargetId) != null ? _b : null : null;
  }
  get lastStartedOnBottomRotateHandle() {
    var _a;
    return ((_a = this.drag) == null ? void 0 : _a.kind) === "rotate" && this.drag.rotateAnchor === "bottom";
  }
  /** World-space drag origin, used by magnetic alignment while moving. */
  get dragStart() {
    var _a, _b;
    return (_b = (_a = this.drag) == null ? void 0 : _a.start) != null ? _b : null;
  }
  /** Union bounds of the pre-drag originals for the active gesture. */
  dragOriginalBounds() {
    if (!this.drag) return null;
    return unionBounds([...this.drag.originals.values()]);
  }
  polylineFor(allElements, element) {
    var _a;
    if (element.type !== "shape" || element.routing !== "orthogonal" || !element.startElementId || !element.endElementId) return null;
    if (!this.connectorPolylines) this.connectorPolylines = orthogonalConnectorPolylines(allElements);
    return (_a = this.connectorPolylines.get(element.id)) != null ? _a : null;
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
    this.connectorPolylines = null;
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
  start(elements, hitCandidates, pointerId, world, zoom, additive, mode = "lasso", touchFriendly = false) {
    this.connectorPolylines = null;
    const handleTol = (touchFriendly ? 22 : 14) / zoom;
    const selectedImage = this.singleEditableImage(elements);
    const rotatableBox = this.singleRotatableBox(elements);
    const singleLine = this.singleEditableLine(elements);
    const imageHandle = selectedImage && this.imageEditMode === "crop" ? this.imageCropHandleAt(selectedImage, world, zoom, handleTol) : null;
    const topRotationHit = rotatableBox && !isLineLikeShape(rotatableBox) && this.imageEditMode === "rotate" && this.boxRotationHandleAt(rotatableBox, world, zoom, handleTol);
    const bottomRotationHit = rotatableBox && !isLineLikeShape(rotatableBox) && !imageHandle && !topRotationHit && this.imageEditMode !== "crop" && this.boxBottomRotationHandleAt(rotatableBox, world, zoom, handleTol);
    const rotationAnchor = topRotationHit ? "top" : bottomRotationHit ? "bottom" : void 0;
    const endpointHit = !imageHandle && !rotationAnchor && singleLine ? this.lineEndpointAt(singleLine, world, handleTol, elements) : null;
    const boxHandleHit = !imageHandle && !rotationAnchor && !endpointHit && rotatableBox && !isLineLikeShape(rotatableBox) ? this.singleBoxResizeHandleAt(rotatableBox, world, zoom, handleTol) : null;
    const handle = imageHandle || rotationAnchor || endpointHit || boxHandleHit || singleLine ? null : this.resizeHandleAt(elements, world, zoom, handleTol);
    const hit = imageHandle ? selectedImage : rotationAnchor ? rotatableBox : endpointHit ? singleLine : boxHandleHit ? rotatableBox : handle ? this.selected(elements)[0] : this.hitElement(hitCandidates, world, zoom, elements);
    if (hit && !this.ids.has(hit.id)) {
      if (!additive) this.ids.clear();
      this.ids.add(hit.id);
    } else if (hit && additive) {
      this.ids.delete(hit.id);
      this.drag = null;
      this.imageEditMode = null;
      return;
    }
    if (this.ids.size !== 1 || hit && rotatableBox && hit.id !== rotatableBox.id) this.imageEditMode = null;
    const originals = /* @__PURE__ */ new Map();
    for (const element of this.selected(elements)) originals.set(element.id, structuredClone(element));
    this.drag = {
      pointerId,
      kind: imageHandle ? "crop" : rotationAnchor ? "rotate" : endpointHit ? "endpoint" : boxHandleHit || handle ? "resize" : hit ? "move" : mode === "rectangle" ? "marquee" : "lasso",
      start: world,
      current: world,
      handle: handle != null ? handle : void 0,
      boxHandle: boxHandleHit != null ? boxHandleHit : void 0,
      imageHandle: imageHandle != null ? imageHandle : void 0,
      rotateAnchor: rotationAnchor,
      endpoint: endpointHit != null ? endpointHit : void 0,
      attachTargetId: null,
      hud: null,
      originals,
      baseSelection: additive ? new Set(this.ids) : /* @__PURE__ */ new Set(),
      lasso: [world],
      changed: false,
      touchFriendly
    };
    if (!hit && !additive) this.ids.clear();
  }
  update(elements, point, zoom, selectionCandidates = elements, modifiers) {
    const drag = this.drag;
    if (!drag) return false;
    this.connectorPolylines = null;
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
        const polyline = this.polylineFor(elements, element);
        if (drag.kind === "marquee" ? elementIntersectsBounds(element, bounds, polyline) : elementIntersectsLasso(element, drag.lasso, polyline)) selected.add(element.id);
      }
      this.ids = selected;
      return false;
    }
    const deadzone = drag.kind === "move" ? (drag.touchFriendly ? 8 : 5) / zoom : 0.4 / zoom;
    if (!drag.changed && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < deadzone) return false;
    const editable = this.selected(elements).filter((element) => !element.locked);
    if (!editable.length) return false;
    drag.changed = true;
    if (drag.kind === "crop" && editable.length === 1 && editable[0].type === "image") {
      const source = drag.originals.get(editable[0].id);
      if (!source || source.type !== "image" || !drag.imageHandle) return false;
      const next = cropImageFromHandle(source, drag.imageHandle, point, 24 / zoom);
      Object.assign(editable[0], next);
      drag.hud = { label: `${Math.round(editable[0].width)} \xD7 ${Math.round(editable[0].height)}`, snapped: false, point };
    } else if (drag.kind === "rotate" && editable.length === 1 && isBoxElement(editable[0])) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isBoxElement(source)) return false;
      if (drag.rotateAnchor === "bottom") {
        const res = rotateBoxFromBottomHandle(source, point, { shiftKey: modifiers == null ? void 0 : modifiers.shiftKey });
        Object.assign(editable[0], res.box);
        drag.hud = { label: `${res.angle}\xB0`, snapped: res.snapped, point };
      } else {
        const next = rotateBoxToPoint(source, point);
        Object.assign(editable[0], next);
        drag.hud = { label: `${Math.round(next.rotation) % 360}\xB0`, snapped: false, point };
      }
    } else if (drag.kind === "endpoint" && editable.length === 1 && isLineLikeShape(editable[0]) && drag.endpoint) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isLineLikeShape(source)) return false;
      const shape = editable[0];
      const otherBoundId = drag.endpoint === "start" ? source.endElementId : source.startElementId;
      shape.routing = void 0;
      const res = updateLineEndpoint(shape, source, drag.endpoint, point, { shiftKey: modifiers == null ? void 0 : modifiers.shiftKey });
      let attachTarget = null;
      for (let i = elements.length - 1; i >= 0; i -= 1) {
        const cand = elements[i];
        if (cand.id === shape.id || cand.locked || cand.type === "stroke" || isLineLikeShape(cand) || cand.id === otherBoundId) continue;
        if (hitTestElement(cand, point, 10 / zoom)) {
          attachTarget = cand.id;
          break;
        }
      }
      drag.attachTargetId = attachTarget;
      drag.hud = {
        label: attachTarget ? "\u5438\u9644\u8FDE\u7EBF" : `${res.length}px \xB7 ${res.angle}\xB0`,
        snapped: Boolean(attachTarget) || res.snapped,
        point
      };
    } else if (drag.kind === "resize" && drag.boxHandle && editable.length === 1 && isBoxElement(editable[0])) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isBoxElement(source)) return false;
      const lockAspect = editable[0].type === "image" ? !(modifiers == null ? void 0 : modifiers.shiftKey) : Boolean(modifiers == null ? void 0 : modifiers.shiftKey);
      resizeBoxFromHandle(editable[0], source, drag.boxHandle, point, { lockAspect });
      drag.hud = { label: `${Math.round(editable[0].width)} \xD7 ${Math.round(editable[0].height)}`, snapped: false, point };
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
  finish(elements, point, zoom, selectionCandidates = elements, modifiers) {
    var _a, _b;
    if (!this.drag) return null;
    this.connectorPolylines = null;
    this.update(elements, point, zoom, selectionCandidates, modifiers);
    const drag = this.drag;
    this.drag = null;
    if (!drag.changed) return null;
    if (drag.kind === "endpoint" && drag.endpoint) {
      const selected = this.selected(elements);
      if (selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked) {
        const shape = selected[0];
        const orig = drag.originals.get(shape.id);
        const origRouting = orig && isLineLikeShape(orig) ? orig.routing : void 0;
        if (drag.endpoint === "start") shape.startElementId = (_a = drag.attachTargetId) != null ? _a : void 0;
        else shape.endElementId = (_b = drag.attachTargetId) != null ? _b : void 0;
        if (shape.startElementId && shape.endElementId && shape.startElementId !== shape.endElementId) {
          const startEl = elements.find((el) => el.id === shape.startElementId);
          const endEl = elements.find((el) => el.id === shape.endElementId);
          if (startEl && endEl) {
            shape.routing = origRouting != null ? origRouting : "orthogonal";
            const synced = syncConnectorGeometry(shape, startEl, endEl);
            Object.assign(shape, synced);
          } else {
            shape.routing = void 0;
          }
        } else {
          shape.routing = void 0;
        }
      }
    }
    return {
      before: [...drag.originals.values()].map((element) => structuredClone(element)),
      after: this.selected(elements).map((element) => structuredClone(element))
    };
  }
  cancel(elements) {
    if (!this.drag) return false;
    const drag = this.drag;
    this.drag = null;
    this.connectorPolylines = null;
    if (!drag.changed) return false;
    for (const element of elements) {
      const original = drag.originals.get(element.id);
      if (original) Object.assign(element, structuredClone(original));
    }
    return true;
  }
  resizeHandleAt(elements, point, zoom, tolerance = 14 / zoom) {
    const selected = this.selected(elements);
    if (!selected.length || selected.some((element) => element.locked)) return null;
    const bounds = unionBounds(selected);
    if (!bounds) return null;
    for (const [handle, position] of Object.entries(handlePoints(bounds))) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }
  singleBoxResizeHandleAt(box, point, zoom, tolerance) {
    const pts = boxHandlePoints(box);
    const corners = ["nw", "ne", "se", "sw"];
    for (const handle of corners) {
      if (Math.hypot(point.x - pts[handle].x, point.y - pts[handle].y) <= tolerance) return handle;
    }
    const edges = [];
    if (box.width * zoom >= 56) edges.push("n", "s");
    if (box.height * zoom >= 56) edges.push("e", "w");
    for (const handle of edges) {
      if (Math.hypot(point.x - pts[handle].x, point.y - pts[handle].y) <= tolerance) return handle;
    }
    return null;
  }
  singleEditableImage(elements) {
    const selected = this.selected(elements);
    return selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
  }
  singleRotatableBox(elements) {
    const selected = this.selected(elements);
    return selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked ? selected[0] : null;
  }
  singleEditableLine(elements) {
    const selected = this.selected(elements);
    return selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked ? selected[0] : null;
  }
  lineEndpointAt(shape, point, tolerance, allElements) {
    const endpoints = lineEndpoints(shape, this.polylineFor(allElements, shape));
    const dStart = Math.hypot(point.x - endpoints.start.x, point.y - endpoints.start.y);
    const dEnd = Math.hypot(point.x - endpoints.end.x, point.y - endpoints.end.y);
    if (dStart <= tolerance && dStart <= dEnd) return "start";
    if (dEnd <= tolerance) return "end";
    return null;
  }
  imageCropHandleAt(image, point, zoom, tolerance = 14 / zoom) {
    for (const [handle, position] of Object.entries(imageCropHandlePoints(image))) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }
  boxRotationHandleAt(box, point, zoom, tolerance = 14 / zoom) {
    const position = boxRotationHandlePoint(box, 34 / zoom);
    return Math.hypot(point.x - position.x, point.y - position.y) <= tolerance;
  }
  boxBottomRotationHandleAt(box, point, zoom, tolerance = 14 / zoom) {
    const position = boxBottomRotationHandlePoint(box, 28 / zoom);
    return Math.hypot(point.x - position.x, point.y - position.y) <= tolerance;
  }
  hitElement(candidates, point, zoom, allElements = candidates) {
    const tolerance = 8 / zoom;
    for (let index = candidates.length - 1; index >= 0; index--) {
      const element = candidates[index];
      if (hitTestElement(element, point, tolerance, this.polylineFor(allElements, element))) return element;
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
  const baseBrush = stroke.brush ? (() => {
    const next = {
      kind: stroke.brush.kind,
      color: stroke.brush.color,
      size: stroke.brush.size,
      opacity: stroke.brush.opacity,
      pressure: stroke.brush.pressure
    };
    if (stroke.brush.inkEngine !== void 0) next.inkEngine = stroke.brush.inkEngine;
    if (stroke.brush.stabilization !== void 0) next.stabilization = stroke.brush.stabilization;
    if (stroke.brush.taper !== void 0) next.taper = stroke.brush.taper;
    return next;
  })() : void 0;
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
  if (totalLen > chord * 1.28) return null;
  const maxAllowed = Math.max(10, chord * 0.1);
  const meanAllowed = Math.max(6, chord * 0.055);
  let sum = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], start, end);
    if (d > maxAllowed) return null;
    sum += d;
  }
  if (points.length > 2 && sum / (points.length - 2) > meanAllowed) return null;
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
var HOLD_DELAY_MS = 450;
var STILLNESS_RADIUS_PX = 10;
var HoldToShapeScheduler = class {
  constructor() {
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
    this.lastMovedAt = 0;
    this.snappedStrokeId = null;
  }
  clear() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
    this.lastMovedAt = 0;
    this.snappedStrokeId = null;
  }
  isSnapped(strokeId) {
    return this.snappedStrokeId === strokeId;
  }
  setAnchor(strokeId, point) {
    this.strokeId = strokeId;
    this.anchor = { x: point.x, y: point.y };
    this.lastMovedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.snappedStrokeId = null;
  }
  schedule(stroke, zoom, isEnabled, isStillActive, onSnapped) {
    if (!isEnabled() || stroke.points.length < 6 || this.snappedStrokeId === stroke.id) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const latest = stroke.points[stroke.points.length - 1];
    if (this.strokeId !== stroke.id) {
      this.strokeId = stroke.id;
      this.anchor = { x: latest.x, y: latest.y };
      this.lastMovedAt = now;
      this.snappedStrokeId = null;
    }
    const stillnessRadius = STILLNESS_RADIUS_PX / Math.max(0.1, zoom);
    if (!this.anchor || Math.hypot(latest.x - this.anchor.x, latest.y - this.anchor.y) > stillnessRadius) {
      this.anchor = { x: latest.x, y: latest.y };
      this.lastMovedAt = now;
    }
    if (this.timer) return;
    this.armTimer(Math.max(40, HOLD_DELAY_MS - (now - this.lastMovedAt)), stroke, isEnabled, isStillActive, onSnapped);
  }
  armTimer(delayMs, stroke, isEnabled, isStillActive, onSnapped) {
    this.timer = window.setTimeout(() => {
      var _a;
      this.timer = 0;
      if (!isEnabled() || !isStillActive(stroke) || this.snappedStrokeId === stroke.id) return;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const elapsed = now - this.lastMovedAt;
      if (elapsed < HOLD_DELAY_MS - 15) {
        this.armTimer(Math.max(30, HOLD_DELAY_MS - elapsed), stroke, isEnabled, isStillActive, onSnapped);
        return;
      }
      const recognized = recognizeHoldShape(stroke.points);
      if (!recognized) return;
      this.snappedStrokeId = stroke.id;
      stroke.points = recognized.points;
      if (((_a = stroke.brush) == null ? void 0 : _a.inkEngine) === "calligraphy") {
        stroke.brush.taper = 0;
        stroke.brush.stabilization = 0;
      }
      stroke.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      onSnapped(stroke);
    }, delayMs);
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
  const inkEngine = rawBrush.inkEngine === "classic" || rawBrush.inkEngine === "calligraphy" ? rawBrush.inkEngine : void 0;
  const stabilization = typeof rawBrush.stabilization === "number" && Number.isFinite(rawBrush.stabilization) ? Math.min(1, Math.max(0, rawBrush.stabilization)) : void 0;
  const taper = typeof rawBrush.taper === "number" && Number.isFinite(rawBrush.taper) ? Math.min(1, Math.max(0, rawBrush.taper)) : void 0;
  const repairedBrush = {
    kind,
    color: typeof rawBrush.color === "string" && rawBrush.color ? rawBrush.color : color2,
    size: Math.max(0.1, finite2(rawBrush.size, size)),
    opacity: Math.min(1, Math.max(0.01, finite2(rawBrush.opacity, opacity))),
    pressure
  };
  if (inkEngine !== void 0) repairedBrush.inkEngine = inkEngine;
  if (stabilization !== void 0) repairedBrush.stabilization = stabilization;
  if (taper !== void 0) repairedBrush.taper = taper;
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
    brush: repairedBrush,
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
var REPAIR_SHAPE_KINDS = /* @__PURE__ */ new Set(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);
function allocateRepairId(value, prefix, seenIds, warnings, index, label) {
  let id = typeof value.id === "string" && value.id ? value.id : makeId(prefix);
  if (seenIds.has(id)) {
    id = makeId(prefix);
    warnings.push(`${label} #${index + 1} ID \u91CD\u590D\uFF0C\u5DF2\u5206\u914D\u65B0 ID`);
  }
  seenIds.add(id);
  return id;
}
function repairText(value, seenIds, warnings, index) {
  const width = Math.max(24, finite2(value.width, 220));
  const height = Math.max(24, finite2(value.height, 140));
  const variant = value.variant === "sticky" ? "sticky" : "text";
  const text = typeof value.text === "string" ? value.text : "";
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = allocateRepairId(value, "text", seenIds, warnings, index, "\u6587\u672C");
  return {
    id,
    type: "text",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    x: finite2(value.x, 0),
    y: finite2(value.y, 0),
    width,
    height,
    rotation: (finite2(value.rotation, 0) % 360 + 360) % 360,
    text,
    fontSize: Math.min(96, Math.max(10, finite2(value.fontSize, variant === "sticky" ? 18 : 20))),
    color: typeof value.color === "string" && value.color ? value.color : "#1c1c1e",
    backgroundColor: typeof value.backgroundColor === "string" && value.backgroundColor ? value.backgroundColor : void 0,
    variant
  };
}
function repairNoteCard(value, seenIds, warnings, index) {
  if (typeof value.path !== "string" || !value.path || !isVaultRelativePath(value.path)) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u7B14\u8BB0\u5361\u7247\uFF1A\u8DEF\u5F84\u975E\u6CD5\u6216\u975E\u4ED3\u5E93\u76F8\u5BF9\u8DEF\u5F84`);
    return null;
  }
  const width = finite2(value.width, 260);
  const height = finite2(value.height, 150);
  if (!(width > 0) || !(height > 0)) {
    warnings.push(`\u8DF3\u8FC7\u7B2C ${index + 1} \u4E2A\u7B14\u8BB0\u5361\u7247\uFF1A\u5C3A\u5BF8\u65E0\u6548`);
    return null;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = allocateRepairId(value, "note", seenIds, warnings, index, "\u7B14\u8BB0\u5361\u7247");
  return {
    id,
    type: "note",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    path: value.path,
    x: finite2(value.x, 0),
    y: finite2(value.y, 0),
    width,
    height,
    rotation: (finite2(value.rotation, 0) % 360 + 360) % 360,
    title: typeof value.title === "string" && value.title ? value.title : void 0
  };
}
function repairShape(value, seenIds, warnings, index) {
  const rawKind = typeof value.kind === "string" && REPAIR_SHAPE_KINDS.has(value.kind) ? value.kind : "rectangle";
  if (value.kind !== rawKind) warnings.push(`\u56FE\u5F62 #${index + 1} \u7C7B\u578B\u672A\u77E5\uFF0C\u5DF2\u56DE\u9000\u4E3A\u77E9\u5F62`);
  const width = Math.max(12, finite2(value.width, 160));
  const height = Math.max(12, finite2(value.height, 100));
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = allocateRepairId(value, "shape", seenIds, warnings, index, "\u56FE\u5F62");
  return {
    id,
    type: "shape",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : now,
    locked: value.locked === true || void 0,
    kind: rawKind,
    x: finite2(value.x, 0),
    y: finite2(value.y, 0),
    width,
    height,
    rotation: (finite2(value.rotation, 0) % 360 + 360) % 360,
    strokeColor: typeof value.strokeColor === "string" && value.strokeColor ? value.strokeColor : "#1c1c1e",
    fillColor: typeof value.fillColor === "string" && value.fillColor ? value.fillColor : void 0,
    strokeWidth: Math.min(32, Math.max(1, finite2(value.strokeWidth, 2.5))),
    opacity: value.opacity !== void 0 ? Math.min(1, Math.max(0.05, finite2(value.opacity, 1))) : void 0,
    label: typeof value.label === "string" && value.label ? value.label : void 0,
    labelFontSize: value.labelFontSize !== void 0 ? Math.min(72, Math.max(10, finite2(value.labelFontSize, 14))) : void 0,
    startElementId: typeof value.startElementId === "string" && value.startElementId ? value.startElementId : void 0,
    endElementId: typeof value.endElementId === "string" && value.endElementId ? value.endElementId : void 0,
    lineStyle: value.lineStyle === "solid" || value.lineStyle === "dashed" ? value.lineStyle : void 0,
    routing: value.routing === "straight" || value.routing === "orthogonal" ? value.routing : void 0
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
    } else if (item.type === "image" || !item.type && typeof item.path === "string" && item.type !== "note") {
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
      const obsidianDark = isObsidianDarkTheme();
      const darkCanvas = drawBackground && isDarkPaper(settings.paper, obsidianDark);
      ctx.save();
      ctx.scale(plan.effectiveScale, plan.effectiveScale);
      if (drawBackground) {
        drawPaperBackground(
          ctx,
          plan.cssWidth,
          plan.cssHeight,
          { x: -plan.bounds.minX, y: -plan.bounds.minY, zoom: 1 },
          settings.paper,
          obsidianDark
        );
      }
      ctx.translate(-plan.bounds.minX, -plan.bounds.minY);
      const orthoPolylines = orthogonalConnectorPolylines(this.host.getData().elements);
      for (const element of sourceElements) {
        visitElement(element, {
          image: (image) => {
            var _a;
            const img = (_a = tempImages.get(image.path)) != null ? _a : this.host.boardAssets.get(image.path);
            drawImageElement(ctx, image, img, img);
          },
          stroke: (stroke) => {
            const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
            const brush2 = resolveBrushForStroke(adapted, settings);
            if (isCalligraphyBrush(brush2)) {
              drawCalligraphyStroke(ctx, adapted, brush2, true, this.host.strokePathCache, null);
            } else {
              drawStrokeElement(ctx, adapted, settings, true, this.host.strokePathCache, null);
            }
          },
          text: (text) => drawTextElement(ctx, text, false, darkCanvas),
          note: (note) => {
            var _a, _b;
            return drawNoteCardElement(ctx, note, (_b = (_a = this.host).getNotePreview) == null ? void 0 : _b.call(_a, note.path), darkCanvas);
          },
          shape: (shape) => {
            var _a;
            return drawShapeElement(ctx, shape, false, (_a = orthoPolylines.get(shape.id)) != null ? _a : null, darkCanvas);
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

// src/assets/note-preview-cache.ts
var import_obsidian10 = require("obsidian");
var MAX_CACHE_ENTRIES = 64;
var NotePreviewCache = class {
  constructor(app, onLoaded) {
    this.app = app;
    this.onLoaded = onLoaded;
    this.cache = /* @__PURE__ */ new Map();
    this.pending = /* @__PURE__ */ new Set();
    this.notifyTimer = 0;
  }
  get(path) {
    return this.cache.get(path);
  }
  ensure(path) {
    const cached = this.cache.get(path);
    if (cached) return cached;
    if (this.pending.has(path)) return void 0;
    const entry = this.app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof import_obsidian10.TFile)) {
      const missing = { title: noteBaseTitle(path), excerpt: "", missing: true };
      this.set(path, missing);
      return missing;
    }
    this.pending.add(path);
    void this.app.vault.cachedRead(entry).then(
      (content) => {
        this.pending.delete(path);
        this.set(path, {
          title: entry.basename,
          excerpt: buildNoteExcerpt(content),
          missing: false
        });
        this.scheduleNotify();
      },
      () => {
        this.pending.delete(path);
        this.set(path, { title: entry.basename, excerpt: "", missing: true });
        this.scheduleNotify();
      }
    );
    return void 0;
  }
  invalidate(path) {
    this.cache.delete(path);
  }
  clear() {
    if (this.notifyTimer) window.clearTimeout(this.notifyTimer);
    this.notifyTimer = 0;
    this.cache.clear();
    this.pending.clear();
  }
  set(path, preview) {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== void 0) this.cache.delete(oldest);
    }
    this.cache.set(path, preview);
  }
  scheduleNotify() {
    if (this.notifyTimer) return;
    this.notifyTimer = window.setTimeout(() => {
      this.notifyTimer = 0;
      this.onLoaded();
    }, 40);
  }
};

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
var import_obsidian11 = require("obsidian");
function isConfigurableTool(tool) {
  return tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser" || tool === "eraser" || tool === "select";
}
var PREVIEW_SAMPLE_POINTS = [
  { x: 18, y: 44, pressure: 0.22, time: 0 },
  { x: 34, y: 34, pressure: 0.42, time: 28 },
  { x: 56, y: 21, pressure: 0.68, time: 58 },
  { x: 82, y: 17, pressure: 0.85, time: 92 },
  { x: 112, y: 26, pressure: 0.72, time: 130 },
  { x: 140, y: 38, pressure: 0.48, time: 162 },
  { x: 162, y: 42, pressure: 0.78, time: 205 },
  { x: 188, y: 29, pressure: 0.66, time: 242 },
  { x: 214, y: 18, pressure: 0.82, time: 278 },
  { x: 238, y: 36, pressure: 0.64, time: 312 },
  { x: 256, y: 45, pressure: 0.44, time: 334 },
  { x: 278, y: 36, pressure: 0.28, time: 350 },
  { x: 298, y: 22, pressure: 0.14, time: 362 }
];
function drawLiveBrushPreview(canvas, brush2, darkCanvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const cssW = 320;
  const cssH = 64;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.save();
  ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.08)" : "rgba(60, 60, 67, 0.09)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(14, 46);
  ctx.lineTo(cssW - 14, 46);
  ctx.stroke();
  ctx.restore();
  const displayColor = adaptInkColorForCanvas(brush2.color, darkCanvas);
  const previewBrush = { ...brush2, size: Math.min(18, brush2.size) };
  ctx.save();
  ctx.globalAlpha = previewBrush.opacity;
  if (isCalligraphyBrush(previewBrush)) {
    const built = buildCalligraphyPath(PREVIEW_SAMPLE_POINTS, previewBrush, true);
    ctx.fillStyle = displayColor;
    ctx.fill(built.path);
  } else if (previewBrush.pressure !== "off") {
    const outline = pressureOutline(PREVIEW_SAMPLE_POINTS, previewBrush.size, previewBrush.pressure);
    ctx.fillStyle = displayColor;
    ctx.fill(outlineToPath(outline));
  } else {
    const line = smoothCenterline(PREVIEW_SAMPLE_POINTS);
    ctx.strokeStyle = displayColor;
    ctx.lineWidth = previewBrush.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(centerlineToPath(line));
  }
  ctx.restore();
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
    var _a, _b, _c, _d, _e, _f;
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
    (0, import_obsidian11.setIcon)(close, "x");
    close.addEventListener("click", this.actions.close, { signal });
    let refreshPreview = () => {
    };
    const addRange = (label, minimum, maximum, step, current, format, apply, parent = this.panel) => {
      const section = parent.createDiv({ cls: "infinite-board-brush-section infinite-board-range-section" });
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
        const value = Number(input.value);
        apply(value);
        output.textContent = format(value);
        this.actions.updateButtons();
        refreshPreview();
        this.actions.scheduleRender();
      }, { signal });
      input.addEventListener("change", () => {
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
    };
    const addNamedOptions = (label, values, current, labels, apply, dataAttr, parent = this.panel) => {
      const section = parent.createDiv({ cls: "infinite-board-brush-section" });
      section.createDiv({ cls: "infinite-board-brush-label", text: label });
      const options = section.createDiv({ cls: "infinite-board-options" });
      for (const value of values) {
        const attr = { type: "button", "aria-pressed": current === value ? "true" : "false" };
        if (dataAttr) attr[dataAttr] = value;
        const option = options.createEl("button", {
          cls: `infinite-board-option${current === value ? " is-active" : ""}`,
          text: labels[value],
          attr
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
      const card = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions("\u64E6\u9664\u65B9\u5F0F", ["partial", "stroke"], eraser.mode, { partial: "\u5C40\u90E8\u64E6\u9664", stroke: "\u6574\u7B14\u64E6\u9664" }, (value) => eraser.mode = value, void 0, card);
      card.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange("\u5927\u5C0F", 12, 96, 1, eraser.size, (value) => `${Math.round(value)} px`, (value) => eraser.size = value, card);
      return;
    }
    if (tool === "select") {
      const card = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions("\u9009\u62E9\u65B9\u5F0F", ["lasso", "rectangle"], this.settings.selectionMode, { lasso: "\u81EA\u7531\u5957\u7D22", rectangle: "\u77E9\u5F62\u6846\u9009" }, (value) => this.settings.selectionMode = value, void 0, card);
      return;
    }
    const colorConfig = activeColorConfig();
    if (!colorConfig || !isColorTool(tool)) return;
    const darkCanvas = isDarkPaper(this.settings.paper);
    const preview = this.panel.createDiv({ cls: "infinite-board-brush-preview", attr: { "aria-label": "\u7B14\u5237\u6548\u679C\u9884\u89C8" } });
    if (tool === "pen" || tool === "ballpoint") {
      const brush3 = this.settings.brushes[tool];
      const previewCanvas = preview.createEl("canvas", {
        cls: "infinite-board-brush-preview-canvas",
        attr: { width: "320", height: "64", "aria-label": "\u5B9E\u65F6\u7B14\u8FF9\u5F15\u64CE\u9884\u89C8" }
      });
      refreshPreview = () => drawLiveBrushPreview(previewCanvas, brush3, darkCanvas);
      refreshPreview();
    } else {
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
      refreshPreview = () => {
        var _a2;
        const config = activeColorConfig();
        if (config) {
          previewStroke.style.strokeWidth = `${Math.min(24, config.size)}px`;
          previewStroke.style.opacity = String((_a2 = config.opacity) != null ? _a2 : 1);
        }
      };
    }
    if (tool === "laser") {
      const laser2 = this.settings.laser;
      const laserCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addRange("\u7C97\u7EC6", 1, 16, 0.5, laser2.size, (value) => `${value} px`, (value) => laser2.size = value, laserCard);
      laserCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange("\u505C\u7559\u65F6\u95F4", 1, 10, 1, laser2.holdMs / 1e3, (value) => `${value} \u79D2`, (value) => laser2.holdMs = value * 1e3, laserCard);
      laserCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange("\u5149\u6655", 0, 24, 1, laser2.glow, (value) => value === 0 ? "\u5173\u95ED" : `${value} px`, (value) => laser2.glow = value, laserCard);
      return;
    }
    const brush2 = this.settings.brushes[tool];
    this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u5E38\u7528\u7B14\u5237" });
    const presetCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
    const presetRow = presetCard.createDiv({ cls: "infinite-board-preset-row", attr: { role: "group", "aria-label": "\u5E38\u7528\u7B14\u5237\u6536\u85CF" } });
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
      (0, import_obsidian11.setIcon)(remove, "x");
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
    this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u7B14\u8FF9\u53C2\u6570" });
    const paramCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
    addRange("\u7C97\u7EC6", 1, maximumSize, 0.5, brush2.size, (value) => `${value} px`, (value) => brush2.size = value, paramCard);
    paramCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    addRange("\u900F\u660E\u5EA6", 10, 100, 1, Math.round(brush2.opacity * 100), (value) => `${Math.round(value)}%`, (value) => brush2.opacity = value / 100, paramCard);
    if (tool !== "highlighter") {
      const pressureValues = ["off", "soft", "standard", "strong"];
      const index = Math.max(0, pressureValues.indexOf(brush2.pressure));
      paramCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange("\u538B\u611F\u5F3A\u5EA6", 0, 3, 1, index, (value) => `${Math.round(value / 3 * 100)}%`, (value) => {
        brush2.pressure = pressureValues[Math.max(0, Math.min(3, Math.round(value)))];
      }, paramCard);
      const currentEngine = brush2.inkEngine === "classic" ? "classic" : "calligraphy";
      this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u7B14\u950B\u5F15\u64CE" });
      const engineCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions(
        "\u7B14\u8FF9\u98CE\u683C",
        ["calligraphy", "classic"],
        currentEngine,
        { calligraphy: "\u4E66\u6CD5\u7B14\u950B", classic: "\u7ECF\u5178\u539F\u7248" },
        (value) => {
          brush2.inkEngine = value;
        },
        "data-ink-engine",
        engineCard
      );
      if (currentEngine === "calligraphy") {
        const defaultStab = tool === "pen" ? 0.38 : 0.48;
        const defaultTaper = tool === "pen" ? 0.65 : 0.15;
        engineCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        addRange("\u7A33\u7B14\u9632\u6296", 0, 100, 5, Math.round(((_e = brush2.stabilization) != null ? _e : defaultStab) * 100), (value) => `${Math.round(value)}%`, (value) => {
          brush2.stabilization = value / 100;
        }, engineCard);
        engineCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        addRange("\u7B14\u950B\u51FA\u950B", 0, 100, 5, Math.round(((_f = brush2.taper) != null ? _f : defaultTaper) * 100), (value) => `${Math.round(value)}%`, (value) => {
          brush2.taper = value / 100;
        }, engineCard);
      }
    }
  }
};

// src/ui/note-picker-modal.ts
var import_obsidian12 = require("obsidian");
var InsertNoteCardModal = class extends import_obsidian12.FuzzySuggestModal {
  constructor(app, onSelect) {
    super(app);
    this.onSelect = onSelect;
    this.setPlaceholder("\u641C\u7D22\u5E76\u9009\u62E9\u8981\u63D2\u5165\u7684 Markdown \u7B14\u8BB0\u2026");
    this.emptyStateText = "\u6CA1\u6709\u627E\u5230\u5339\u914D\u7684\u7B14\u8BB0";
  }
  getItems() {
    return this.app.vault.getMarkdownFiles().slice().sort((a, b) => a.path.localeCompare(b.path));
  }
  getItemText(file) {
    return file.path;
  }
  onChooseItem(file) {
    this.onSelect(file);
  }
};

// src/ui/text-editor-overlay.ts
var import_obsidian13 = require("obsidian");
var TextEditorOverlay = class {
  constructor(parent, callbacks) {
    this.parent = parent;
    this.callbacks = callbacks;
    this.wrapper = null;
    this.textarea = null;
    this.controller = null;
    this.activeElement = null;
    this.anchorWorld = null;
    this.darkCanvas = false;
    this.composing = false;
    this.closed = false;
    this.openedAt = 0;
  }
  isActive() {
    return this.activeElement !== null && this.wrapper !== null;
  }
  activeElementId() {
    var _a, _b;
    return (_b = (_a = this.activeElement) == null ? void 0 : _a.id) != null ? _b : null;
  }
  open(element, camera, anchorWorld = null, darkCanvas = false) {
    var _a, _b, _c, _d, _e;
    if (this.activeElement && this.activeElement.id !== element.id) {
      this.commitAndClose();
    } else if (((_a = this.activeElement) == null ? void 0 : _a.id) === element.id) {
      this.anchorWorld = anchorWorld;
      this.darkCanvas = darkCanvas;
      this.reposition(camera, anchorWorld, darkCanvas);
      (_b = this.textarea) == null ? void 0 : _b.focus();
      return;
    }
    this.closed = false;
    this.composing = false;
    this.openedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.activeElement = element;
    this.anchorWorld = anchorWorld;
    this.darkCanvas = darkCanvas;
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;
    const isContainer = element.type === "shape" && element.kind === "container";
    const isLineLike = element.type === "shape" && (element.kind === "line" || element.kind === "arrow");
    const kindCls = element.type === "text" && element.variant === "sticky" ? " is-sticky" : isContainer ? " is-container-title" : isLineLike ? " is-line-label" : element.type === "shape" ? " is-shape-label" : "";
    const wrapper = this.parent.createDiv({
      cls: `infinite-board-text-editor${kindCls}`,
      attr: { role: "dialog", "aria-label": element.type === "text" ? "\u7F16\u8F91\u6587\u5B57" : "\u7F16\u8F91\u56FE\u5F62\u6807\u7B7E" }
    });
    const textarea = wrapper.createEl("textarea", {
      cls: "infinite-board-text-editor-input",
      attr: {
        placeholder: element.type === "text" ? element.variant === "sticky" ? "\u8F93\u5165\u4FBF\u7B7E\u5185\u5BB9\u2026" : "\u8F93\u5165\u6587\u5B57\u2026" : "\u8F93\u5165\u56FE\u5F62\u6807\u7B7E\u2026",
        spellcheck: "false",
        "aria-label": element.type === "text" ? "\u6587\u672C\u5185\u5BB9" : "\u56FE\u5F62\u6807\u7B7E"
      }
    });
    textarea.value = element.type === "text" ? element.text : (_c = element.label) != null ? _c : "";
    const doneBtn = wrapper.createEl("button", {
      cls: "infinite-board-text-editor-done",
      text: "\u5B8C\u6210",
      attr: { type: "button", "aria-label": "\u5B8C\u6210\u7F16\u8F91", title: "\u5B8C\u6210 (Cmd/Ctrl+Enter \u6216 Esc)" }
    });
    this.wrapper = wrapper;
    this.textarea = textarea;
    this.reposition(camera);
    wrapper.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      if (event.target !== textarea && event.target !== doneBtn) {
        event.preventDefault();
        textarea.focus({ preventScroll: true });
      }
    }, { signal });
    wrapper.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    wrapper.addEventListener("dblclick", (event) => event.stopPropagation(), { signal });
    doneBtn.addEventListener("pointerdown", (event) => event.preventDefault(), { signal });
    doneBtn.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    doneBtn.addEventListener("click", () => this.commitAndClose(), { signal });
    textarea.addEventListener("input", () => this.autoSizeTextarea(), { signal });
    textarea.addEventListener("compositionstart", () => {
      this.composing = true;
    }, { signal });
    textarea.addEventListener("compositionend", () => {
      this.composing = false;
    }, { signal });
    textarea.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (this.composing || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.commitAndClose();
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey || element.type === "shape" && !event.shiftKey)) {
        event.preventDefault();
        this.commitAndClose();
      }
    }, { signal });
    textarea.addEventListener("blur", () => {
      if (this.closed || this.composing) return;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - this.openedAt < 180) {
        window.requestAnimationFrame(() => {
          if (!this.closed && this.textarea === textarea) {
            textarea.focus({ preventScroll: true });
          }
        });
        return;
      }
      this.commitAndClose();
    }, { signal });
    this.autoSizeTextarea();
    (_e = (_d = this.callbacks).onChange) == null ? void 0 : _e.call(_d);
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    window.setTimeout(() => {
      if (!this.closed && this.textarea === textarea && document.activeElement !== textarea) {
        textarea.focus({ preventScroll: true });
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 0);
  }
  reposition(camera, anchorWorld = this.anchorWorld, darkCanvas = this.darkCanvas) {
    var _a, _b, _c, _d;
    const el = this.activeElement;
    const wrapper = this.wrapper;
    if (!el || !wrapper) return;
    this.darkCanvas = darkCanvas;
    const isContainer = el.type === "shape" && el.kind === "container";
    const isLineLike = el.type === "shape" && (el.kind === "line" || el.kind === "arrow");
    const isCylinder = el.type === "shape" && el.kind === "cylinder";
    const isTouch = Boolean(import_obsidian13.Platform.isMobile || import_obsidian13.Platform.isTablet);
    const minFs = isTouch ? 16 : 12;
    if (isContainer) {
      const baseFs2 = (_a = el.labelFontSize) != null ? _a : 13;
      const w2 = Math.max(150, Math.min(280, el.width * camera.zoom - 24));
      const h2 = Math.max(32, Math.round(baseFs2 * camera.zoom * 1.75));
      const sx = camera.x + (el.x + 12) * camera.zoom;
      const sy = camera.y + (el.y + 12) * camera.zoom;
      wrapper.style.setProperty("--ib-editor-x", `${sx}px`);
      wrapper.style.setProperty("--ib-editor-y", `${sy}px`);
      wrapper.style.setProperty("--ib-editor-w", `${w2}px`);
      wrapper.style.setProperty("--ib-editor-h", `${h2}px`);
      wrapper.style.setProperty("--ib-editor-rot", `${el.rotation}deg`);
      wrapper.style.setProperty("--ib-editor-fs", `${Math.max(minFs, baseFs2 * camera.zoom)}px`);
      wrapper.style.setProperty("--ib-editor-color", darkCanvas ? "#f2f2f7" : "#1c1c1e");
      wrapper.style.setProperty("--ib-editor-bg", darkCanvas ? "rgba(44,44,48,0.98)" : "rgba(255,255,255,0.98)");
      this.autoSizeTextarea();
      return;
    }
    const baseFs = el.type === "text" ? el.fontSize : (_b = el.labelFontSize) != null ? _b : 14;
    const worldCx = anchorWorld ? anchorWorld.x : el.x + el.width / 2;
    const cylinderOffset = isCylinder ? Math.max(6, Math.min(el.height * 0.15, el.width * 0.16)) : 0;
    const worldCy = (anchorWorld ? anchorWorld.y : el.y + el.height / 2) + cylinderOffset;
    const cx = camera.x + worldCx * camera.zoom;
    const cy = camera.y + worldCy * camera.zoom;
    const w = isLineLike ? Math.max(160, Math.min(300, el.width * camera.zoom)) : Math.max(110, el.width * camera.zoom);
    const h = isLineLike ? Math.max(34, Math.round(baseFs * camera.zoom * 1.75)) : Math.max(48, el.height * camera.zoom - (isCylinder ? cylinderOffset * camera.zoom : 0));
    const fontSize = Math.max(minFs, Math.min(96, baseFs * camera.zoom));
    const color2 = el.type === "text" ? el.variant === "sticky" ? el.color : el.backgroundColor ? isLightColor(el.backgroundColor) ? el.color : adaptInkColorForCanvas(el.color, true) : adaptInkColorForCanvas(el.color, darkCanvas) : isLineLike ? darkCanvas ? "#f2f2f7" : "#1c1c1e" : el.fillColor && isLightColor(el.fillColor) ? "#1c1c1e" : darkCanvas ? "#f2f2f7" : "#1c1c1e";
    const bg = el.type === "text" ? el.variant === "sticky" ? (_c = el.backgroundColor) != null ? _c : "#fff3a3" : (_d = el.backgroundColor) != null ? _d : darkCanvas ? "rgba(34,34,38,0.96)" : "rgba(255,255,255,0.96)" : isLineLike ? darkCanvas ? "rgba(44,44,48,0.98)" : "rgba(255,255,255,0.98)" : "transparent";
    wrapper.style.setProperty("--ib-editor-x", `${cx - w / 2}px`);
    wrapper.style.setProperty("--ib-editor-y", `${cy - h / 2}px`);
    wrapper.style.setProperty("--ib-editor-w", `${w}px`);
    wrapper.style.setProperty("--ib-editor-h", `${h}px`);
    wrapper.style.setProperty("--ib-editor-rot", `${isLineLike ? 0 : el.rotation}deg`);
    wrapper.style.setProperty("--ib-editor-fs", `${fontSize}px`);
    wrapper.style.setProperty("--ib-editor-color", color2);
    wrapper.style.setProperty("--ib-editor-bg", bg);
    this.autoSizeTextarea();
  }
  autoSizeTextarea() {
    var _a, _b;
    const el = this.activeElement;
    const textarea = this.textarea;
    if (!el || !textarea) return;
    if (el.type === "shape" && el.kind !== "container" && el.kind !== "line" && el.kind !== "arrow") {
      textarea.rows = Math.max(1, Math.min(6, ((_b = (_a = textarea.value.match(/\n/g)) == null ? void 0 : _a.length) != null ? _b : 0) + 1));
    }
  }
  commitAndClose() {
    var _a, _b;
    if (this.closed || !this.activeElement || !this.textarea) return;
    const id = this.activeElement.id;
    const textarea = this.textarea;
    this.closed = true;
    if (document.activeElement === textarea) {
      textarea.blur();
    }
    const nextText = textarea.value;
    this.teardown(true);
    this.callbacks.onCommit(id, nextText);
    (_b = (_a = this.callbacks).onChange) == null ? void 0 : _b.call(_a);
  }
  cancel() {
    var _a, _b;
    if (this.closed || !this.activeElement) return;
    const id = this.activeElement.id;
    const textarea = this.textarea;
    this.closed = true;
    if (textarea && document.activeElement === textarea) {
      textarea.blur();
    }
    this.teardown(true);
    this.callbacks.onCancel(id);
    (_b = (_a = this.callbacks).onChange) == null ? void 0 : _b.call(_a);
  }
  dispose() {
    this.teardown(false);
  }
  teardown(deferIosRemoval = false) {
    var _a;
    this.closed = true;
    this.composing = false;
    this.activeElement = null;
    this.anchorWorld = null;
    (_a = this.controller) == null ? void 0 : _a.abort();
    this.controller = null;
    this.textarea = null;
    if (this.wrapper) {
      const wrapper = this.wrapper;
      this.wrapper = null;
      if (deferIosRemoval && import_obsidian13.Platform.isIosApp) {
        wrapper.classList.add("is-closing");
        window.requestAnimationFrame(() => wrapper.remove());
      } else {
        wrapper.remove();
      }
    }
  }
};

// src/ui/board-minimap.ts
var import_obsidian14 = require("obsidian");
var MAP_WIDTH = 176;
var MAP_HEIGHT = 104;
var PADDING = 120;
function minimapRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
var BoardMinimapView = class {
  constructor(container, host) {
    this.container = container;
    this.host = host;
    this.canvas = null;
    this.bookmarksRow = null;
    this.toggleButton = null;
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
    (0, import_obsidian14.setIcon)(closeBtn, "x");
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
  attachToggleButton(button) {
    this.toggleButton = button;
    this.syncToggleState();
  }
  syncToggleState() {
    if (!this.toggleButton) return;
    const open = this.isOpen;
    this.toggleButton.classList.toggle("is-active", open);
    this.toggleButton.setAttribute("aria-pressed", open ? "true" : "false");
  }
  get isOpen() {
    return !this.container.hidden;
  }
  toggle() {
    this.container.hidden = !this.container.hidden;
    this.syncToggleState();
    if (!this.container.hidden) {
      this.renderBookmarks();
      this.drawNow();
    }
  }
  hide() {
    this.container.hidden = true;
    this.syncToggleState();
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
      new import_obsidian14.Notice("\u6BCF\u5F20\u753B\u677F\u6700\u591A\u4FDD\u5B58 12 \u4E2A\u533A\u57DF\u4E66\u7B7E\u3002", 2600);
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
    new import_obsidian14.Notice(`\u5DF2\u4FDD\u5B58\u4E66\u7B7E\uFF1A${next.name}`, 2e3);
  }
  renderBookmarks() {
    const row = this.bookmarksRow;
    if (!row) return;
    row.empty();
    const bookmarks = this.host.getBookmarks();
    row.hidden = false;
    if (bookmarks.length === 0) {
      row.createSpan({ cls: "infinite-board-bookmark-empty", text: "\u70B9\u300C+ \u4E66\u7B7E\u300D\u4FDD\u5B58\u5F53\u524D\u89C6\u89D2" });
      return;
    }
    for (const bm of bookmarks) {
      const chip = row.createEl("button", {
        cls: "infinite-board-bookmark-chip",
        attr: { type: "button", "aria-label": `\u8DF3\u8F6C\u5230${bm.name}`, "data-bookmark-id": bm.id }
      });
      chip.createSpan({ cls: "infinite-board-bookmark-dot", attr: { "aria-hidden": "true" } });
      chip.createSpan({ text: bm.name });
      const remove = chip.createSpan({ cls: "infinite-board-bookmark-remove", attr: { role: "button", "aria-label": "\u5220\u9664\u4E66\u7B7E" } });
      (0, import_obsidian14.setIcon)(remove, "x");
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
    const canvas = this.canvas;
    if (!canvas || this.container.hidden) return;
    this.lastDrawAt = performance.now();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const paper = this.host.getPaper();
    const darkCanvas = isDarkPaper(paper);
    const dpr = 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = paperBackgroundColor(paper);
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
    const orthoPolylines = orthogonalConnectorPolylines(data.elements);
    for (const element of data.elements) {
      visitElement(element, {
        image: (image) => {
          ctx.fillStyle = "rgba(0, 122, 255, 0.22)";
          ctx.strokeStyle = "rgba(0, 122, 255, 0.5)";
          ctx.lineWidth = 0.8;
          ctx.fillRect(toX(image.x), toY(image.y), Math.max(2, image.width * scale), Math.max(2, image.height * scale));
          ctx.strokeRect(toX(image.x), toY(image.y), Math.max(2, image.width * scale), Math.max(2, image.height * scale));
        },
        text: (text) => {
          var _a;
          ctx.fillStyle = text.variant === "sticky" ? (_a = text.backgroundColor) != null ? _a : "#fff3a3" : darkCanvas ? "rgba(235, 235, 245, 0.22)" : "rgba(60, 60, 67, 0.16)";
          ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.22)" : "rgba(0, 0, 0, 0.18)";
          ctx.lineWidth = 0.7;
          ctx.fillRect(toX(text.x), toY(text.y), Math.max(2, text.width * scale), Math.max(2, text.height * scale));
          ctx.strokeRect(toX(text.x), toY(text.y), Math.max(2, text.width * scale), Math.max(2, text.height * scale));
        },
        note: (note) => {
          ctx.fillStyle = darkCanvas ? "#3a3a40" : "#ffffff";
          ctx.strokeStyle = darkCanvas ? "rgba(10, 132, 255, 0.75)" : "rgba(0, 122, 255, 0.65)";
          ctx.lineWidth = 0.9;
          ctx.fillRect(toX(note.x), toY(note.y), Math.max(3, note.width * scale), Math.max(3, note.height * scale));
          ctx.strokeRect(toX(note.x), toY(note.y), Math.max(3, note.width * scale), Math.max(3, note.height * scale));
        },
        shape: (shape) => {
          var _a;
          ctx.strokeStyle = adaptInkColorForCanvas(shape.strokeColor, darkCanvas);
          ctx.fillStyle = (_a = shape.fillColor) != null ? _a : "transparent";
          ctx.lineWidth = Math.max(0.8, shape.strokeWidth * scale);
          const x = toX(shape.x);
          const y = toY(shape.y);
          const w = Math.max(2, shape.width * scale);
          const h = Math.max(2, shape.height * scale);
          const dashed = shape.lineStyle === "dashed" || shape.kind === "container" && shape.lineStyle !== "solid";
          ctx.setLineDash(dashed ? [3, 2] : []);
          if (shape.kind === "line" || shape.kind === "arrow") {
            const poly = orthoPolylines.get(shape.id);
            ctx.beginPath();
            if (poly && poly.length >= 2) {
              ctx.moveTo(toX(poly[0].x), toY(poly[0].y));
              for (let i = 1; i < poly.length; i += 1) ctx.lineTo(toX(poly[i].x), toY(poly[i].y));
            } else {
              ctx.moveTo(x, y + h / 2);
              ctx.lineTo(x + w, y + h / 2);
            }
            ctx.stroke();
          } else if (shape.kind === "container") {
            ctx.fillStyle = "rgba(0, 122, 255, 0.06)";
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
          } else if (shape.kind === "cylinder") {
            const ry = Math.max(1, Math.min(h * 0.3, w * 0.16));
            ctx.beginPath();
            ctx.moveTo(x, y + ry);
            ctx.lineTo(x, y + h - ry);
            ctx.ellipse(x + w / 2, y + h - ry, w / 2, ry, 0, Math.PI, 0, true);
            ctx.lineTo(x + w, y + ry);
            ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI, false);
            ctx.closePath();
            if (shape.fillColor) ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI * 2);
            ctx.stroke();
          } else if (shape.kind === "ellipse") {
            ctx.beginPath();
            ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
            if (shape.fillColor) ctx.fill();
            ctx.stroke();
          } else if (shape.kind === "diamond") {
            ctx.beginPath();
            ctx.moveTo(x + w / 2, y);
            ctx.lineTo(x + w, y + h / 2);
            ctx.lineTo(x + w / 2, y + h);
            ctx.lineTo(x, y + h / 2);
            ctx.closePath();
            if (shape.fillColor) ctx.fill();
            ctx.stroke();
          } else if (shape.kind === "pill") {
            minimapRoundedRect(ctx, x, y, w, h, Math.min(w, h) / 2);
            if (shape.fillColor) ctx.fill();
            ctx.stroke();
          } else {
            if (shape.fillColor) ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
          }
          ctx.setLineDash([]);
        },
        stroke: (stroke) => {
          var _a, _b, _c, _d, _e, _f, _g;
          if (stroke.points.length === 0) return;
          ctx.strokeStyle = adaptInkColorForCanvas((_b = (_a = stroke.brush) == null ? void 0 : _a.color) != null ? _b : stroke.color, darkCanvas);
          ctx.globalAlpha = Math.min(0.85, (_e = (_d = (_c = stroke.brush) == null ? void 0 : _c.opacity) != null ? _d : stroke.opacity) != null ? _e : 1);
          ctx.lineWidth = Math.max(0.8, Math.min(2.2, ((_g = (_f = stroke.brush) == null ? void 0 : _f.size) != null ? _g : stroke.size) * scale));
          ctx.beginPath();
          const step = Math.max(1, Math.floor(stroke.points.length / 24));
          for (let i = 0; i < stroke.points.length; i += step) {
            const px = toX(stroke.points[i].x);
            const py = toY(stroke.points[i].y);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const last = stroke.points[stroke.points.length - 1];
          ctx.lineTo(toX(last.x), toY(last.y));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      });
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
    ctx.fillStyle = darkCanvas ? "rgba(10, 132, 255, 0.14)" : "rgba(0, 122, 255, 0.10)";
    ctx.strokeStyle = darkCanvas ? "#0a84ff" : "#007aff";
    ctx.lineWidth = 1.4;
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeRect(vx, vy, vw, vh);
  }
};

// src/ui/canvas-paste-controller.ts
var import_obsidian15 = require("obsidian");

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
    (0, import_obsidian15.setIcon)(paste.createSpan({ cls: "infinite-board-canvas-paste-icon" }), "clipboard-paste");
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
    (0, import_obsidian15.setIcon)(cancel, "x");
    uiEvents.registerDomEvent(this.target, "paste", (event) => void this.onPaste(event));
    uiEvents.registerDomEvent(this.target, "input", () => {
      if (this.target.textContent) this.target.setText("");
    });
    uiEvents.registerDomEvent(this.target, "click", () => {
      if (useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet)) this.requestSystemPasteFromToolbarGesture();
    });
    uiEvents.registerDomEvent(this.menu, "touchstart", (event) => event.stopPropagation(), { passive: true });
    uiEvents.registerDomEvent(paste, "click", () => {
      if (useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet)) {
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
    if (useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet) && this.host.getTouchCount() > 0) {
      this.cancelLongPress();
      return;
    }
    this.cancelLongPress();
    const point = this.host.eventPoint(event);
    const directSystemPaste = useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet);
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
    const requestSystemPaste = press.ready && useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet);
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
    if (useSystemPasteTarget(import_obsidian15.Platform.isIosApp, import_obsidian15.Platform.isTablet)) {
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
    if (import_obsidian15.Platform.isIosApp && !this.menu.hidden) return;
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
        new import_obsidian15.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7528\u7684\u56FE\u7247\u3002", 3500);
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
        new import_obsidian15.Notice("\u526A\u8D34\u677F\u4E2D\u6CA1\u6709\u53EF\u7C98\u8D34\u7684\u56FE\u7247\u3002", 3500);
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
var import_obsidian16 = require("obsidian");

// src/selection/stroke-style.ts
var FONT_SIZE_PRESETS = [12, 14, 18, 24, 32];
function defaultShapeLabelFontSize(shape) {
  return shape.kind === "container" ? 13 : 14;
}
function elementFontSize(element) {
  var _a;
  if (element.type === "text") return element.fontSize;
  if (element.type === "shape") return (_a = element.labelFontSize) != null ? _a : defaultShapeLabelFontSize(element);
  return null;
}
function stepFontSizeValue(current, direction, max = 96) {
  let step;
  if (direction > 0) {
    step = current < 20 ? 2 : current < 40 ? 4 : 8;
  } else {
    step = current <= 20 ? 2 : current <= 40 ? 4 : 8;
  }
  const next = current + direction * step;
  return Math.round(Math.min(max, Math.max(10, next)));
}
function clampStrokeSize(stroke, size) {
  const max = stroke.tool === "highlighter" ? 64 : 16;
  return Number(Math.min(max, Math.max(1, size)).toFixed(1));
}
function recolorSelectedElements(elements, selectedIds, color2, target, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a, _b, _c, _d;
  const isTransparent = target === "fill" && color2 === "transparent";
  if (!isTransparent && !/^#[0-9a-f]{6}$/i.test(color2)) return null;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "stroke" && target === "ink") {
      const currentColor = ((_b = (_a = element.brush) == null ? void 0 : _a.color) != null ? _b : element.color).toLowerCase();
      if (currentColor === color2.toLowerCase()) continue;
      before.push(element);
      after.push({
        ...element,
        color: color2,
        brush: element.brush ? { ...element.brush, color: color2 } : void 0,
        updatedAt: now
      });
    } else if (element.type === "text") {
      if (target === "ink") {
        if (element.color.toLowerCase() === color2.toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, color: color2, updatedAt: now });
      } else {
        const nextBg = isTransparent ? void 0 : color2;
        if (((_c = element.backgroundColor) != null ? _c : "").toLowerCase() === (nextBg != null ? nextBg : "").toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, backgroundColor: nextBg, updatedAt: now });
      }
    } else if (element.type === "shape") {
      if (target === "ink") {
        if (element.strokeColor.toLowerCase() === color2.toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, strokeColor: color2, updatedAt: now });
      } else {
        const nextFill = isTransparent ? void 0 : color2;
        if (((_d = element.fillColor) != null ? _d : "").toLowerCase() === (nextFill != null ? nextFill : "").toLowerCase()) continue;
        before.push(element);
        after.push({ ...element, fillColor: nextFill, updatedAt: now });
      }
    }
  }
  return after.length > 0 ? { before, after } : null;
}
function adjustSelectedFontOrWidth(elements, selectedIds, factor, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a, _b;
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "stroke") {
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
    } else if (element.type === "text") {
      const nextFontSize = Number(Math.min(96, Math.max(10, element.fontSize * factor)).toFixed(1));
      if (Math.abs(nextFontSize - element.fontSize) < 0.2) continue;
      before.push(element);
      after.push({ ...element, fontSize: nextFontSize, updatedAt: now });
    } else if (element.type === "shape") {
      const nextWidth = Number(Math.min(24, Math.max(1, element.strokeWidth * factor)).toFixed(1));
      if (Math.abs(nextWidth - element.strokeWidth) < 0.1) continue;
      before.push(element);
      after.push({ ...element, strokeWidth: nextWidth, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}
function setSelectedFontSize(elements, selectedIds, fontSize, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a;
  if (!Number.isFinite(fontSize) || fontSize <= 0) return null;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "text") {
      const next = Math.round(Math.min(96, Math.max(10, fontSize)));
      if (Math.abs(next - element.fontSize) < 0.1) continue;
      before.push(element);
      after.push({ ...element, fontSize: next, updatedAt: now });
    } else if (element.type === "shape") {
      const clamped = Math.round(Math.min(72, Math.max(10, fontSize)));
      const def = defaultShapeLabelFontSize(element);
      const next = clamped === def ? void 0 : clamped;
      const cur = (_a = element.labelFontSize) != null ? _a : def;
      if (Math.abs(clamped - cur) < 0.1 && element.labelFontSize === next) continue;
      before.push(element);
      after.push({ ...element, labelFontSize: next, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}
function stepSelectedFontSize(elements, selectedIds, direction, now = (/* @__PURE__ */ new Date()).toISOString()) {
  var _a;
  const before = [];
  const after = [];
  for (const element of elements) {
    if (element.locked || !selectedIds.has(element.id)) continue;
    if (element.type === "text") {
      const next = stepFontSizeValue(element.fontSize, direction, 96);
      if (Math.abs(next - element.fontSize) < 0.1) continue;
      before.push(element);
      after.push({ ...element, fontSize: next, updatedAt: now });
    } else if (element.type === "shape") {
      const def = defaultShapeLabelFontSize(element);
      const cur = (_a = element.labelFontSize) != null ? _a : def;
      const nextVal = stepFontSizeValue(cur, direction, 72);
      if (Math.abs(nextVal - cur) < 0.1) continue;
      const next = nextVal === def ? void 0 : nextVal;
      before.push(element);
      after.push({ ...element, labelFontSize: next, updatedAt: now });
    }
  }
  return after.length > 0 ? { before, after } : null;
}

// src/ui/selection-toolbar-view.ts
var ACTION_GROUP = {
  "open-note": "primary",
  "crop": "primary",
  "stroke-style": "primary",
  "arrange-menu": "arrange",
  "connect-arrow": "arrange",
  "group": "arrange",
  "ungroup": "arrange",
  "duplicate": "transform",
  "delete": "danger",
  "more-menu": "danger"
};
var INK_STYLE_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30", "#8e44ad"];
var FILL_STYLE_COLORS = ["#fff3a3", "#ffd6e7", "#d6ecff", "#d7f5dc", "#e8dcff", "#ffffff", "transparent"];
function currentInkColor(elements) {
  var _a, _b;
  for (const el of elements) {
    if (el.locked) continue;
    if (el.type === "stroke") return ((_b = (_a = el.brush) == null ? void 0 : _a.color) != null ? _b : el.color).toLowerCase();
    if (el.type === "text") return el.color.toLowerCase();
    if (el.type === "shape") return el.strokeColor.toLowerCase();
  }
  return null;
}
function currentFillColor(elements) {
  var _a, _b;
  for (const el of elements) {
    if (el.locked) continue;
    if (el.type === "text") return ((_a = el.backgroundColor) != null ? _a : "transparent").toLowerCase();
    if (el.type === "shape" && el.kind !== "line" && el.kind !== "arrow") return ((_b = el.fillColor) != null ? _b : "transparent").toLowerCase();
  }
  return null;
}
function currentWidthLabel(elements) {
  var _a, _b;
  const first = elements.find((el) => !el.locked && (el.type === "stroke" || el.type === "shape"));
  if (!first) return "\u2014";
  if (first.type === "shape") return `${Number(first.strokeWidth.toFixed(1))}px`;
  if (first.type === "stroke") return `${Number(((_b = (_a = first.brush) == null ? void 0 : _a.size) != null ? _b : first.size).toFixed(1))}px`;
  return "\u2014";
}
function currentFontSummary(elements) {
  const sizes = [];
  for (const el of elements) {
    if (el.locked) continue;
    const size = elementFontSize(el);
    if (size !== null) sizes.push(size);
  }
  if (sizes.length === 0) return { uniform: null, label: "\u2014" };
  const first = Math.round(sizes[0]);
  const allSame = sizes.every((size) => Math.abs(size - sizes[0]) < 0.25);
  return allSame ? { uniform: first, label: `${first}px` } : { uniform: null, label: "\u6DF7\u5408" };
}
var SelectionToolbarView = class {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.el = null;
    this.stylePopover = null;
    this.arrangePopover = null;
    this.morePopover = null;
    this.widthStepper = null;
    this.fillRow = null;
    this.fontRow = null;
    this.fontReadout = null;
    this.sizeReadout = null;
    this.extraRow = null;
    this.routingGroup = null;
    this.activePopover = "none";
    this.lastSelectionSig = "";
    this.lastLayoutSig = "";
    this.lastToolbarPosKey = "";
    this.lastPopoverPosKey = "";
    this.cachedToolbarW = 0;
    this.cachedToolbarH = 0;
    this.cachedPopDims = /* @__PURE__ */ new Map();
    this.buttons = /* @__PURE__ */ new Map();
    this.moreRows = /* @__PURE__ */ new Map();
    this.arrangeButtons = /* @__PURE__ */ new Map();
    this.inkSwatches = /* @__PURE__ */ new Map();
    this.fillSwatches = /* @__PURE__ */ new Map();
    this.fontChips = /* @__PURE__ */ new Map();
    this.routingButtons = /* @__PURE__ */ new Map();
    this.lineStyleButtons = /* @__PURE__ */ new Map();
    this.separators = [];
  }
  get styleOpen() {
    return this.activePopover === "style";
  }
  set styleOpen(value) {
    this.activePopover = value ? "style" : this.activePopover === "style" ? "none" : this.activePopover;
  }
  togglePopover(target) {
    this.activePopover = this.activePopover === target ? "none" : target;
    this.lastPopoverPosKey = "";
    this.update();
  }
  closePopovers() {
    if (this.activePopover === "none") return;
    this.activePopover = "none";
    this.lastPopoverPosKey = "";
    this.update();
  }
  build(parent, uiEvents) {
    this.buttons.clear();
    this.moreRows.clear();
    this.arrangeButtons.clear();
    this.inkSwatches.clear();
    this.fillSwatches.clear();
    this.fontChips.clear();
    this.routingButtons.clear();
    this.lineStyleButtons.clear();
    this.separators.length = 0;
    this.cachedPopDims.clear();
    this.activePopover = "none";
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    uiEvents.registerDomEvent(toolbar, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(toolbar, "touchstart", (event) => event.stopPropagation(), { passive: true });
    const actions = [
      ["open-note", "external-link", "\u6253\u5F00\u5173\u8054\u7B14\u8BB0", () => this.callbacks.openNote()],
      ["crop", "crop", "\u88C1\u526A", () => this.callbacks.toggleImageEditMode("crop")],
      ["stroke-style", "palette", "\u989C\u8272\u3001\u7C97\u7EC6\u4E0E\u5B57\u53F7", () => this.togglePopover("style")],
      ["arrange-menu", "layout-grid", "\u5BF9\u9F50\u4E0E\u6392\u5217", () => this.togglePopover("arrange")],
      ["connect-arrow", "arrow-right", "\u8FDE\u63A5\u7BAD\u5934", () => this.callbacks.connectArrow()],
      ["group", "group", "\u7EC4\u5408\u9009\u4E2D\u5143\u7D20", () => this.callbacks.groupSelection()],
      ["ungroup", "ungroup", "\u53D6\u6D88\u7EC4\u5408", () => this.callbacks.ungroupSelection()],
      ["duplicate", "copy-plus", "\u5EFA\u7ACB\u526F\u672C", () => this.callbacks.duplicate()],
      ["delete", "trash-2", "\u5220\u9664", () => this.callbacks.deleteSelection()],
      ["more-menu", "more-horizontal", "\u66F4\u591A\u64CD\u4F5C", () => this.togglePopover("more")]
    ];
    let lastGroup = null;
    for (const [key, icon, label, action] of actions) {
      const group = ACTION_GROUP[key];
      if (lastGroup && group !== lastGroup && key !== "more-menu") {
        const sep = toolbar.createDiv({ cls: "infinite-board-selection-sep", attr: { role: "separator" } });
        this.separators.push({ el: sep, before: lastGroup, after: group });
      }
      lastGroup = group;
      const isDanger = key === "delete";
      const button = toolbar.createEl("button", {
        cls: `infinite-board-selection-action${isDanger ? " is-danger" : ""}`,
        attr: { type: "button", "aria-label": label, title: label, "data-action": key }
      });
      (0, import_obsidian16.setIcon)(button, icon);
      uiEvents.registerDomEvent(button, "click", action);
      this.buttons.set(key, button);
    }
    const bindPopoverGuards = (el) => {
      uiEvents.registerDomEvent(el, "pointerdown", (event) => event.stopPropagation());
      uiEvents.registerDomEvent(el, "touchstart", (event) => event.stopPropagation(), { passive: true });
      uiEvents.registerDomEvent(el, "dblclick", (event) => event.stopPropagation());
    };
    const popover = parent.createDiv({
      cls: "infinite-board-style-popover",
      attr: { role: "dialog", "aria-label": "\u8C03\u6574\u9009\u4E2D\u5143\u7D20\u6837\u5F0F" }
    });
    popover.hidden = true;
    bindPopoverGuards(popover);
    const inkRow = popover.createDiv({ cls: "infinite-board-style-row" });
    inkRow.createSpan({ cls: "infinite-board-style-row-label", text: "\u989C\u8272" });
    const inkSwatchesWrap = inkRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const color2 of INK_STYLE_COLORS) {
      const swatch = inkSwatchesWrap.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": `\u6539\u4E3A\u989C\u8272 ${color2}`, "data-recolor": color2 }
      });
      swatch.style.setProperty("--swatch-color", color2);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color2, "ink"));
      this.inkSwatches.set(color2.toLowerCase(), swatch);
    }
    const stepper = inkRow.createDiv({ cls: "infinite-board-style-stepper", attr: { role: "group", "aria-label": "\u7EBF\u6761\u7C97\u7EC6" } });
    const thinner = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "\u2212",
      attr: { type: "button", "aria-label": "\u53D8\u7EC6", title: "\u53D8\u7EC6", "data-size-action": "thinner" }
    });
    const readout = stepper.createSpan({ cls: "infinite-board-style-size-value", text: "\u2014" });
    const thicker = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "+",
      attr: { type: "button", "aria-label": "\u53D8\u7C97", title: "\u53D8\u7C97", "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));
    const fillRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-style-fill-row" });
    fillRow.createSpan({ cls: "infinite-board-style-row-label", text: "\u5E95\u8272" });
    const fillSwatchesWrap = fillRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const fill of FILL_STYLE_COLORS) {
      const isClear = fill === "transparent";
      const swatch = fillSwatchesWrap.createEl("button", {
        cls: `infinite-board-style-swatch${isClear ? " is-transparent" : ""}`,
        attr: {
          type: "button",
          "aria-label": isClear ? "\u6E05\u9664\u5E95\u8272" : `\u8BBE\u7F6E\u5E95\u8272 ${fill}`,
          title: isClear ? "\u6E05\u9664\u5E95\u8272" : fill,
          "data-refill": fill
        }
      });
      if (!isClear) swatch.style.setProperty("--swatch-color", fill);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(fill, "fill"));
      this.fillSwatches.set(fill.toLowerCase(), swatch);
    }
    const fontRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-font-row" });
    fontRow.createSpan({ cls: "infinite-board-style-row-label", text: "\u5B57\u53F7" });
    const fontGroup = fontRow.createDiv({ cls: "infinite-board-style-extra-group infinite-board-font-presets", attr: { role: "group", "aria-label": "\u7EDF\u4E00\u9009\u62E9\u5B57\u53F7" } });
    for (const preset of FONT_SIZE_PRESETS) {
      const chip = fontGroup.createEl("button", {
        cls: "infinite-board-font-chip",
        text: String(preset),
        attr: { type: "button", "aria-label": `\u5B57\u53F7\u8BBE\u4E3A ${preset}`, title: `${preset}px`, "data-font-size": String(preset) }
      });
      uiEvents.registerDomEvent(chip, "click", () => this.callbacks.setFontSize(preset));
      this.fontChips.set(preset, chip);
    }
    const fontStepper = fontRow.createDiv({ cls: "infinite-board-style-stepper infinite-board-font-stepper", attr: { role: "group", "aria-label": "\u52A0\u5927\u6216\u7F29\u5C0F\u5B57\u53F7" } });
    const fontDown = fontStepper.createEl("button", {
      cls: "infinite-board-font-step",
      text: "A\u2212",
      attr: { type: "button", "aria-label": "\u7F29\u5C0F\u5B57\u53F7", title: "\u7F29\u5C0F\u5B57\u53F7 (Cmd/Ctrl+Shift+<)", "data-font-step": "down" }
    });
    const fontReadout = fontStepper.createSpan({ cls: "infinite-board-style-size-value infinite-board-font-value", text: "\u2014" });
    const fontUp = fontStepper.createEl("button", {
      cls: "infinite-board-font-step",
      text: "A+",
      attr: { type: "button", "aria-label": "\u52A0\u5927\u5B57\u53F7", title: "\u52A0\u5927\u5B57\u53F7 (Cmd/Ctrl+Shift+>)", "data-font-step": "up" }
    });
    uiEvents.registerDomEvent(fontDown, "click", () => this.callbacks.stepFontSize(-1));
    uiEvents.registerDomEvent(fontUp, "click", () => this.callbacks.stepFontSize(1));
    const extraRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-style-extra-row" });
    extraRow.hidden = true;
    const routingGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": "\u8FDE\u7EBF\u65B9\u5F0F" } });
    for (const [routing, label] of [["straight", "\u76F4\u7EBF"], ["orthogonal", "\u6298\u7EBF"]]) {
      const button = routingGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": `${label}\u8FDE\u7EBF`, title: label, "data-routing": routing }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setRouting(routing));
      this.routingButtons.set(routing, button);
    }
    const flipButton = routingGroup.createEl("button", {
      cls: "infinite-board-style-chip",
      text: "\u21C4 \u53CD\u8F6C",
      attr: { type: "button", "aria-label": "\u53CD\u8F6C\u8FDE\u7EBF\u65B9\u5411", title: "\u53CD\u8F6C\u8FDE\u7EBF\u65B9\u5411", "data-action": "flip-connector" }
    });
    uiEvents.registerDomEvent(flipButton, "click", () => this.callbacks.flipConnector());
    const styleGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": "\u7EBF\u6761\u6837\u5F0F" } });
    for (const [style, label] of [["solid", "\u5B9E\u7EBF"], ["dashed", "\u865A\u7EBF"]]) {
      const button = styleGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": `${label}\u63CF\u8FB9`, title: label, "data-line-style": style }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setLineStyle(style));
      this.lineStyleButtons.set(style, button);
    }
    const arrangePopover = parent.createDiv({
      cls: "infinite-board-arrange-popover",
      attr: { role: "dialog", "aria-label": "\u5BF9\u9F50\u4E0E\u6392\u5217" }
    });
    arrangePopover.hidden = true;
    bindPopoverGuards(arrangePopover);
    const addArrangeRow = (label, items) => {
      const row = arrangePopover.createDiv({ cls: "infinite-board-arrange-row" });
      row.createSpan({ cls: "infinite-board-style-row-label", text: label });
      const group = row.createDiv({ cls: "infinite-board-arrange-group" });
      for (const [key, icon, title, action] of items) {
        const btn = group.createEl("button", {
          cls: "infinite-board-arrange-btn",
          attr: { type: "button", "aria-label": title, title, "data-action": key }
        });
        (0, import_obsidian16.setIcon)(btn, icon);
        uiEvents.registerDomEvent(btn, "click", action);
        this.arrangeButtons.set(key, btn);
      }
    };
    addArrangeRow("\u6C34\u5E73", [
      ["align-left", "align-start-vertical", "\u5DE6\u5BF9\u9F50", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "\u6C34\u5E73\u5C45\u4E2D", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "\u53F3\u5BF9\u9F50", () => this.callbacks.align("right")]
    ]);
    addArrangeRow("\u5782\u76F4", [
      ["align-top", "align-start-horizontal", "\u9876\u5BF9\u9F50", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "\u5782\u76F4\u5C45\u4E2D", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "\u5E95\u5BF9\u9F50", () => this.callbacks.align("bottom")]
    ]);
    addArrangeRow("\u5206\u5E03", [
      ["distribute-horizontal", "columns-3", "\u6C34\u5E73\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "\u5782\u76F4\u7B49\u8DDD\u5206\u5E03", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "\u7F51\u683C\u5F0F\u6574\u7406", () => this.callbacks.gridArrange()]
    ]);
    const morePopover = parent.createDiv({
      cls: "infinite-board-more-popover",
      attr: { role: "menu", "aria-label": "\u66F4\u591A\u64CD\u4F5C" }
    });
    morePopover.hidden = true;
    bindPopoverGuards(morePopover);
    const moreActions = [
      ["edit-text", "pencil", "\u7F16\u8F91\u6587\u5B57", () => this.callbacks.editText()],
      ["rotate", "rotate-cw", "\u987A\u65F6\u9488\u65CB\u8F6C 90\xB0", () => this.callbacks.rotate90()],
      ["open", "image", "\u6253\u5F00\u56FE\u7247\u67E5\u770B", () => this.callbacks.openImage()],
      ["reset-crop", "rotate-ccw", "\u8FD8\u539F\u88C1\u526A", () => {
        var _a, _b;
        return (_b = (_a = this.callbacks).resetImageCrop) == null ? void 0 : _b.call(_a);
      }],
      ["layer-front", "bring-to-front", "\u7F6E\u4E8E\u9876\u5C42", () => this.callbacks.reorderLayer("front")],
      ["layer-back", "send-to-back", "\u7F6E\u4E8E\u5E95\u5C42", () => this.callbacks.reorderLayer("back")],
      ["duplicate-more", "copy-plus", "\u5EFA\u7ACB\u526F\u672C", () => this.callbacks.duplicate()],
      ["ungroup-more", "ungroup", "\u53D6\u6D88\u7EC4\u5408", () => this.callbacks.ungroupSelection()],
      ["lock", "lock-keyhole", "\u9501\u5B9A", () => this.callbacks.toggleLock()],
      ["copy-image", "clipboard-copy", "\u590D\u5236\u4E3A\u9AD8\u6E05\u56FE\u7247", () => this.callbacks.copySelectionAsImage()]
    ];
    for (const [key, icon, label, action] of moreActions) {
      const row = morePopover.createEl("button", {
        cls: "infinite-board-more-row",
        attr: { type: "button", role: "menuitem", "aria-label": label, "data-action": key }
      });
      const iconSlot = row.createSpan({ cls: "infinite-board-more-icon", attr: { "aria-hidden": "true" } });
      (0, import_obsidian16.setIcon)(iconSlot, icon);
      row.createSpan({ cls: "infinite-board-more-label", text: label });
      uiEvents.registerDomEvent(row, "click", () => {
        this.closePopovers();
        action();
      });
      this.moreRows.set(key, row);
    }
    this.stylePopover = popover;
    this.arrangePopover = arrangePopover;
    this.morePopover = morePopover;
    this.widthStepper = stepper;
    this.fillRow = fillRow;
    this.fontRow = fontRow;
    this.fontReadout = fontReadout;
    this.sizeReadout = readout;
    this.extraRow = extraRow;
    this.routingGroup = routingGroup;
    this.el = toolbar;
  }
  update() {
    var _a, _b, _c, _d;
    const toolbar = this.el;
    if (!toolbar) return;
    if (this.callbacks.getTool() !== "select" && toolbar.hidden && (!this.stylePopover || this.stylePopover.hidden) && (!this.arrangePopover || this.arrangePopover.hidden) && (!this.morePopover || this.morePopover.hidden) && this.lastSelectionSig === "") {
      return;
    }
    const editingText = Boolean((_b = (_a = this.callbacks).isTextEditing) == null ? void 0 : _b.call(_a));
    const dragging = Boolean((_d = (_c = this.callbacks).isDragging) == null ? void 0 : _d.call(_c));
    const rawSelected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const rawSingleBox = rawSelected.length === 1 && isBoxElement(rawSelected[0]) ? rawSelected[0] : null;
    if (!dragging && !editingText) {
      if (!rawSingleBox && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
      if (rawSingleBox && rawSingleBox.type !== "image" && this.callbacks.getEditMode() === "crop") {
        this.callbacks.setImageEditMode(null);
      }
    }
    const selected = this.callbacks.getTool() === "select" && !editingText && !dragging ? rawSelected : [];
    const sig = selected.map((el) => el.id).join(",");
    if (sig !== this.lastSelectionSig) {
      this.lastSelectionSig = sig;
      if (selected.length === 0) this.activePopover = "none";
      this.lastPopoverPosKey = "";
    }
    const allBoxes = selected.length > 0 && selected.every(isBoxElement);
    const singleBox = allBoxes && selected.length === 1;
    const singleItem = singleBox ? selected[0] : null;
    const multipleBoxes = allBoxes && selected.length > 1;
    const hasStylable = selected.some((element) => !element.locked && (element.type === "stroke" || element.type === "text" || element.type === "shape"));
    const hasWidthAdjustable = selected.some((element) => !element.locked && (element.type === "stroke" || element.type === "shape"));
    const hasFillable = selected.some((element) => !element.locked && (element.type === "text" || element.type === "shape" && !isLineLikeShape(element)));
    const hasTextOrShape = selected.some((element) => !element.locked && (element.type === "text" || element.type === "shape"));
    const canConnect = selected.length === 2 && selected.every((element) => !element.locked && !isLineLikeShape(element));
    const grouped = selected.length > 0 && this.callbacks.isSelectionGrouped();
    const canGroup = selected.filter((element) => !element.locked).length >= 2;
    const anyUnlocked = selected.some((element) => !element.locked);
    const shapes = selected.filter((element) => element.type === "shape" && !element.locked);
    if (!hasStylable && this.activePopover === "style") this.activePopover = "none";
    if (!multipleBoxes && this.activePopover === "arrange") this.activePopover = "none";
    toolbar.hidden = selected.length === 0;
    if (selected.length === 0) {
      if (this.stylePopover) this.stylePopover.hidden = true;
      if (this.arrangePopover) this.arrangePopover.hidden = true;
      if (this.morePopover) this.morePopover.hidden = true;
      this.lastLayoutSig = "";
      this.lastToolbarPosKey = "";
      this.lastPopoverPosKey = "";
      return;
    }
    const visibleGroups = /* @__PURE__ */ new Set();
    for (const [key, button] of this.buttons) {
      let visible = false;
      if (key === "open-note") visible = Boolean((singleItem == null ? void 0 : singleItem.type) === "note");
      else if (key === "crop") visible = Boolean((singleItem == null ? void 0 : singleItem.type) === "image");
      else if (key === "stroke-style") visible = hasStylable;
      else if (key === "arrange-menu") visible = multipleBoxes;
      else if (key === "connect-arrow") visible = canConnect;
      else if (key === "group") visible = canGroup && !grouped;
      else if (key === "ungroup") visible = grouped && multipleBoxes;
      else if (key === "duplicate") visible = !multipleBoxes;
      else if (key === "delete") visible = true;
      else if (key === "more-menu") visible = true;
      button.hidden = !visible;
      button.disabled = false;
      button.classList.remove("is-active");
      button.removeAttribute("aria-pressed");
      if (visible) visibleGroups.add(ACTION_GROUP[key]);
    }
    const deleteBtn = this.buttons.get("delete");
    if (deleteBtn) deleteBtn.disabled = !anyUnlocked;
    const cropBtn = this.buttons.get("crop");
    if (cropBtn && (singleItem == null ? void 0 : singleItem.type) === "image") {
      const locked = Boolean(singleItem.locked);
      cropBtn.disabled = locked;
      const active = !locked && this.callbacks.getEditMode() === "crop";
      cropBtn.classList.toggle("is-active", active);
      cropBtn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    const styleBtn = this.buttons.get("stroke-style");
    if (styleBtn) {
      const active = this.activePopover === "style" && hasStylable;
      styleBtn.classList.toggle("is-active", active);
      styleBtn.setAttribute("aria-pressed", active ? "true" : "false");
      styleBtn.setAttribute("aria-expanded", active ? "true" : "false");
    }
    const arrangeBtn = this.buttons.get("arrange-menu");
    if (arrangeBtn) {
      const active = this.activePopover === "arrange" && multipleBoxes;
      arrangeBtn.classList.toggle("is-active", active);
      arrangeBtn.setAttribute("aria-pressed", active ? "true" : "false");
      arrangeBtn.setAttribute("aria-expanded", active ? "true" : "false");
      arrangeBtn.disabled = selected.some((el) => el.locked);
    }
    const moreBtn = this.buttons.get("more-menu");
    if (moreBtn) {
      const active = this.activePopover === "more";
      moreBtn.classList.toggle("is-active", active);
      moreBtn.setAttribute("aria-pressed", active ? "true" : "false");
      moreBtn.setAttribute("aria-expanded", active ? "true" : "false");
    }
    const groupOrder = ["primary", "arrange", "transform", "danger"];
    for (const sep of this.separators) {
      const beforeIdx = groupOrder.indexOf(sep.before);
      const afterIdx = groupOrder.indexOf(sep.after);
      const hasLeft = groupOrder.slice(0, beforeIdx + 1).some((g) => visibleGroups.has(g));
      const hasRight = visibleGroups.has(sep.after);
      const isLastBetween = !this.separators.some((other) => other !== sep && groupOrder.indexOf(other.before) > beforeIdx && groupOrder.indexOf(other.after) <= afterIdx && visibleGroups.has(other.before));
      sep.el.hidden = !(hasLeft && hasRight && isLastBetween);
    }
    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const layoutSig = `${sig}|${this.activePopover}|${hasFillable ? 1 : 0}|${hasTextOrShape ? 1 : 0}|${shapes.length}|${grouped ? 1 : 0}`;
    const needMeasure = layoutSig !== this.lastLayoutSig || this.cachedToolbarW === 0;
    if (needMeasure) {
      this.cachedToolbarW = toolbar.offsetWidth;
      this.cachedToolbarH = Math.max(46, toolbar.offsetHeight || 50);
    }
    const screenX = camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom;
    const screenY = camera.y + bounds.minY * camera.zoom;
    const halfWidth = Math.max(24, this.cachedToolbarW / 2);
    const toolbarLeft = Math.round(Math.max(halfWidth + 8, Math.min(canvasSize.width - halfWidth - 8, screenX)) * 2) / 2;
    const bottomReserve = import_obsidian16.Platform.isMobile && window.matchMedia("(max-width: 700px)").matches ? 124 : 76;
    const toolbarHeight = this.cachedToolbarH;
    const hasQuickAddAbove = singleBox && !selected[0].locked && supportsQuickAddHandles(selected[0]) && !this.callbacks.getEditMode();
    const selectionToolbarOffset = toolbarHeight + (hasQuickAddAbove ? 54 : 18);
    const toolbarTop = Math.round(Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset)) * 2) / 2;
    const tbPosKey = `${toolbarLeft},${toolbarTop}`;
    if (tbPosKey !== this.lastToolbarPosKey) {
      this.lastToolbarPosKey = tbPosKey;
      toolbar.style.left = `${toolbarLeft}px`;
      toolbar.style.top = `${toolbarTop}px`;
    }
    if (this.stylePopover) this.stylePopover.hidden = this.activePopover !== "style";
    if (this.arrangePopover) this.arrangePopover.hidden = this.activePopover !== "arrange";
    if (this.morePopover) this.morePopover.hidden = this.activePopover !== "more";
    if (this.activePopover === "none") return;
    if (this.activePopover === "style") {
      const activeInk = currentInkColor(selected);
      for (const [color2, swatch] of this.inkSwatches) {
        const active = activeInk === color2;
        swatch.classList.toggle("is-active", active);
        swatch.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (this.widthStepper) this.widthStepper.hidden = !hasWidthAdjustable;
      if (this.sizeReadout) this.sizeReadout.setText(currentWidthLabel(selected));
      const activeFill = currentFillColor(selected);
      for (const [fill, swatch] of this.fillSwatches) {
        const active = activeFill === fill;
        swatch.classList.toggle("is-active", active);
        swatch.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (this.fillRow) this.fillRow.hidden = !hasFillable;
      if (this.fontRow) this.fontRow.hidden = !hasTextOrShape;
      if (hasTextOrShape) {
        const fontSummary = currentFontSummary(selected);
        if (this.fontReadout) this.fontReadout.setText(fontSummary.label);
        for (const [preset, chip] of this.fontChips) {
          const active = fontSummary.uniform === preset;
          chip.classList.toggle("is-active", active);
          chip.setAttribute("aria-pressed", active ? "true" : "false");
        }
      }
      const lineShapes = shapes.filter((shape) => isLineLikeShape(shape));
      if (this.extraRow) this.extraRow.hidden = shapes.length === 0;
      if (this.routingGroup) this.routingGroup.hidden = lineShapes.length === 0;
      if (shapes.length > 0) {
        const routings = lineShapes.map((shape) => {
          var _a2;
          return (_a2 = shape.routing) != null ? _a2 : "straight";
        });
        const activeRouting = routings.length > 0 && routings.every((value) => value === routings[0]) ? routings[0] : null;
        for (const [routing, button] of this.routingButtons) {
          const active = routing === activeRouting;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-pressed", active ? "true" : "false");
        }
        const styles = shapes.map((shape) => {
          var _a2;
          return (_a2 = shape.lineStyle) != null ? _a2 : shape.kind === "container" ? "dashed" : "solid";
        });
        const activeStyle = styles.every((value) => value === styles[0]) ? styles[0] : null;
        for (const [style, button] of this.lineStyleButtons) {
          const active = style === activeStyle;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-pressed", active ? "true" : "false");
        }
      }
    } else if (this.activePopover === "arrange") {
      const anyLocked = selected.some((el) => el.locked);
      for (const [key, btn] of this.arrangeButtons) {
        btn.disabled = anyLocked || key.startsWith("distribute-") && selected.length < 3;
      }
    } else if (this.activePopover === "more") {
      const singleLocked = Boolean(singleItem == null ? void 0 : singleItem.locked);
      for (const [key, row] of this.moreRows) {
        let visible = false;
        if (key === "edit-text") visible = Boolean(singleItem && (singleItem.type === "text" || singleItem.type === "shape") && !singleLocked);
        else if (key === "rotate") visible = Boolean(singleItem && isBoxElement(singleItem) && !isLineLikeShape(singleItem) && !singleLocked);
        else if (key === "open") visible = Boolean((singleItem == null ? void 0 : singleItem.type) === "image");
        else if (key === "reset-crop") visible = Boolean(
          (singleItem == null ? void 0 : singleItem.type) === "image" && !singleLocked && (singleItem.crop.x !== 0 || singleItem.crop.y !== 0 || singleItem.crop.width !== 1 || singleItem.crop.height !== 1)
        );
        else if (key === "layer-front" || key === "layer-back") visible = shapes.length > 0;
        else if (key === "duplicate-more") visible = multipleBoxes;
        else if (key === "ungroup-more") visible = grouped && !multipleBoxes;
        else if (key === "lock") {
          visible = true;
          const allLocked = selected.every((el) => el.locked);
          const labelEl = row.querySelector(".infinite-board-more-label");
          const label = allLocked ? "\u89E3\u9501" : "\u9501\u5B9A";
          row.setAttribute("aria-label", label);
          if (labelEl) labelEl.textContent = label;
          const iconSlot = row.querySelector(".infinite-board-more-icon");
          if (iconSlot) (0, import_obsidian16.setIcon)(iconSlot, allLocked ? "lock-open" : "lock-keyhole");
        } else if (key === "copy-image") visible = true;
        row.hidden = !visible;
      }
    }
    const activeEl = this.activePopover === "style" ? this.stylePopover : this.activePopover === "arrange" ? this.arrangePopover : this.morePopover;
    if (!activeEl) return;
    const cached = this.cachedPopDims.get(this.activePopover);
    if (needMeasure || !cached) {
      const fallbackW = this.activePopover === "style" ? 320 : this.activePopover === "arrange" ? 210 : 188;
      const fallbackH = this.activePopover === "style" ? 132 : this.activePopover === "arrange" ? 136 : 180;
      const dims2 = {
        w: Math.max(160, activeEl.offsetWidth || fallbackW),
        h: Math.max(44, activeEl.offsetHeight || fallbackH)
      };
      this.cachedPopDims.set(this.activePopover, dims2);
      this.lastLayoutSig = layoutSig;
    }
    const dims = this.cachedPopDims.get(this.activePopover);
    const popLeft = Math.round(Math.max(8, Math.min(canvasSize.width - dims.w - 8, toolbarLeft - dims.w / 2)) * 2) / 2;
    const aboveTop = toolbarTop - dims.h - 8;
    const belowTop = toolbarTop + toolbarHeight + 8;
    const elementBottom = camera.y + bounds.maxY * camera.zoom;
    const hasBottomRotateKnob = singleBox && !isLineLikeShape(selected[0]) && !selected[0].locked && !this.callbacks.getEditMode();
    const belowCardTop = elementBottom + (hasBottomRotateKnob ? 48 : 12);
    const popTop = Math.round((aboveTop >= 8 ? aboveTop : belowCardTop + dims.h <= canvasSize.height - 104 ? belowCardTop : Math.max(8, Math.min(canvasSize.height - dims.h - 8, belowTop))) * 2) / 2;
    const popPosKey = `${this.activePopover}:${popLeft},${popTop}`;
    if (popPosKey !== this.lastPopoverPosKey) {
      this.lastPopoverPosKey = popPosKey;
      activeEl.style.setProperty("--ib-style-x", `${popLeft}px`);
      activeEl.style.setProperty("--ib-style-y", `${popTop}px`);
    }
  }
};

// src/ui/quick-add-handles.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var HANDLE_OFFSET = 34;
var BOTTOM_HANDLE_OFFSET = 62;
var DIRECTIONS = [
  { dir: "top", label: "\u5411\u4E0A\u5EF6\u4F38\u65B0\u8282\u70B9" },
  { dir: "right", label: "\u5411\u53F3\u5EF6\u4F38\u65B0\u8282\u70B9" },
  { dir: "bottom", label: "\u5411\u4E0B\u5EF6\u4F38\u65B0\u8282\u70B9" },
  { dir: "left", label: "\u5411\u5DE6\u5EF6\u4F38\u65B0\u8282\u70B9" }
];
function createPlusIcon() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.4");
  svg.setAttribute("stroke-linecap", "round");
  for (const [x1, y1, x2, y2] of [["12", "5", "12", "19"], ["5", "12", "19", "12"]]) {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    svg.appendChild(line);
  }
  return svg;
}
var QuickAddHandlesView = class {
  constructor(parent, host) {
    this.parent = parent;
    this.host = host;
    this.layer = null;
    this.buttons = /* @__PURE__ */ new Map();
    this.controller = null;
    this.lastCoordsKey = "";
  }
  build() {
    this.dispose();
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;
    const layer = this.parent.createDiv({ cls: "infinite-board-quick-add-layer" });
    layer.hidden = true;
    for (const { dir, label } of DIRECTIONS) {
      const button = layer.createEl("button", {
        cls: "infinite-board-quick-add",
        attr: { type: "button", "aria-label": label, title: label, "data-quick-dir": dir }
      });
      button.appendChild(createPlusIcon());
      button.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
      button.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.host.quickAdd(dir);
      }, { signal });
      this.buttons.set(dir, button);
    }
    this.layer = layer;
  }
  update() {
    var _a, _b;
    const layer = this.layer;
    if (!layer) return;
    if ((_b = (_a = this.host).isCameraInteracting) == null ? void 0 : _b.call(_a)) {
      if (!layer.hidden) layer.hidden = true;
      return;
    }
    const bounds = this.host.getTargetBounds();
    if (!bounds) {
      if (!layer.hidden) layer.hidden = true;
      this.lastCoordsKey = "";
      return;
    }
    if (layer.hidden) layer.hidden = false;
    const camera = this.host.getCamera();
    const centerX = Math.round((camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom) * 2) / 2;
    const centerY = Math.round((camera.y + (bounds.minY + bounds.maxY) / 2 * camera.zoom) * 2) / 2;
    const minX = Math.round((camera.x + bounds.minX * camera.zoom) * 2) / 2;
    const maxX = Math.round((camera.x + bounds.maxX * camera.zoom) * 2) / 2;
    const minY = Math.round((camera.y + bounds.minY * camera.zoom) * 2) / 2;
    const maxY = Math.round((camera.y + bounds.maxY * camera.zoom) * 2) / 2;
    const key = `${minX},${minY},${maxX},${maxY}`;
    if (key === this.lastCoordsKey) return;
    this.lastCoordsKey = key;
    this.place("top", centerX, minY - HANDLE_OFFSET);
    this.place("right", maxX + HANDLE_OFFSET, centerY);
    this.place("bottom", centerX, maxY + BOTTOM_HANDLE_OFFSET);
    this.place("left", minX - HANDLE_OFFSET, centerY);
  }
  dispose() {
    var _a, _b;
    (_a = this.controller) == null ? void 0 : _a.abort();
    this.controller = null;
    (_b = this.layer) == null ? void 0 : _b.remove();
    this.layer = null;
    this.buttons.clear();
    this.lastCoordsKey = "";
  }
  place(direction, x, y) {
    const button = this.buttons.get(direction);
    if (!button) return;
    button.style.setProperty("--ib-quick-x", `${x}px`);
    button.style.setProperty("--ib-quick-y", `${y}px`);
  }
};

// src/view/infinite-board-view.ts
var import_obsidian26 = require("obsidian");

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
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
  const target = event.target;
  if (((_a = actions.isTextEditing) == null ? void 0 : _a.call(actions)) || event.isComposing || (target == null ? void 0 : target.tagName) === "TEXTAREA" || (target == null ? void 0 : target.tagName) === "INPUT" || (target == null ? void 0 : target.isContentEditable)) {
    return;
  }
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
  } else if (command && event.shiftKey && actions.hasSelection() && (event.key === ">" || event.key === ".")) {
    event.preventDefault();
    (_b = actions.stepSelectionFontSize) == null ? void 0 : _b.call(actions, 1);
  } else if (command && event.shiftKey && actions.hasSelection() && (event.key === "<" || event.key === ",")) {
    event.preventDefault();
    (_c = actions.stepSelectionFontSize) == null ? void 0 : _c.call(actions, -1);
  } else if ((event.key === "Delete" || event.key === "Backspace") && actions.hasSelection()) {
    event.preventDefault();
    actions.deleteSelection();
  } else if (event.key === "Escape") {
    if ((_d = actions.isConnectModeActive) == null ? void 0 : _d.call(actions)) {
      (_e = actions.cancelConnectMode) == null ? void 0 : _e.call(actions);
      return;
    }
    if ((_f = actions.isInsertMenuOpen) == null ? void 0 : _f.call(actions)) {
      (_g = actions.hideInsertMenu) == null ? void 0 : _g.call(actions);
      return;
    }
    if ((_h = actions.isPaperMenuOpen) == null ? void 0 : _h.call(actions)) {
      (_i = actions.hidePaperMenu) == null ? void 0 : _i.call(actions);
      return;
    }
    if (actions.isBoardMenuOpen()) {
      actions.hideBoardMenu();
      return;
    }
    if (actions.hasSelection()) {
      actions.clearSelection();
      return;
    }
    if ((_j = actions.isShapeBarOpen) == null ? void 0 : _j.call(actions)) {
      (_k = actions.hideShapeBar) == null ? void 0 : _k.call(actions);
      return;
    }
    actions.clearSelection();
  } else if (event.key === "Tab" && !command && ((_l = actions.quickAddRight) == null ? void 0 : _l.call(actions))) {
    event.preventDefault();
  } else if ((event.key === "Enter" || event.key === "F2") && !command && !event.shiftKey && ((_m = actions.editSelectedText) == null ? void 0 : _m.call(actions))) {
    event.preventDefault();
  } else {
    const tool = TOOL_KEY_MAP[event.key];
    if (tool) actions.setTool(tool);
  }
}

// src/view/board-sync-controller.ts
var import_obsidian17 = require("obsidian");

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
    this.sourceSchemaVersion = SCHEMA_VERSION;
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
          if (existing && !(existing instanceof import_obsidian17.TFolder)) throw new Error("Migration backup folder is not a directory");
          if (!existing) await this.host.app.vault.createFolder(path);
        },
        read: async (path) => {
          const backup = this.host.app.vault.getAbstractFileByPath(path);
          return backup instanceof import_obsidian17.TFile ? this.host.app.vault.read(backup) : null;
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
      new import_obsidian17.Notice("\u753B\u5E03\u6570\u636E\u65E0\u6CD5\u8BFB\u53D6\uFF0C\u539F\u6587\u4EF6\u672A\u88AB\u8986\u76D6\u3002\u70B9\u51FB\u201C\u4FDD\u5B58\u5931\u8D25\u201D\u53EF\u4ECE\u539F\u6587\u4EF6\u751F\u6210\u5B89\u5168\u4FEE\u590D\u526F\u672C\u3002", 8e3);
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
        new import_obsidian17.Notice("\u672C\u5730\u5185\u5BB9\u5DF2\u53E6\u5B58\u4E3A\u51B2\u7A81\u526F\u672C\uFF0C\u8BF7\u5728\u6587\u4EF6\u5217\u8868\u4E2D\u67E5\u627E\u201C\u672C\u5730\u51B2\u7A81\u201D\u6587\u4EF6\u3002", 5e3);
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
    if (!(file instanceof import_obsidian17.TFile)) throw new Error(`Conflict copy is unavailable: ${path}`);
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
      const path = (0, import_obsidian17.normalizePath)(`${parent}/${name}.${this.boardExtension}`);
      if (path === file.path) return;
      const existing = this.host.app.vault.getAbstractFileByPath(path);
      if (existing && existing !== file) throw new Error("\u5DF2\u6709\u540C\u540D\u6587\u4EF6\uFF0C\u8BF7\u6362\u4E00\u4E2A\u540D\u79F0\u3002");
      await this.host.app.fileManager.renameFile(file, path);
      new import_obsidian17.Notice("\u753B\u677F\u5DF2\u91CD\u547D\u540D\u3002", 2e3);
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
        if (this.saveRetry.fail()) new import_obsidian17.Notice("\u65E0\u9650\u753B\u5E03\u4FDD\u5B58\u5931\u8D25\uFF0C\u5185\u5BB9\u4ECD\u4FDD\u7559\u5728\u5F53\u524D\u89C6\u56FE\u4E2D\u3002\u53EF\u70B9\u51FB\u4FDD\u5B58\u72B6\u6001\u91CD\u8BD5\u6216\u53E6\u5B58\u6062\u590D\u526F\u672C\u3002", 7e3);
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
    const conflictPath = (0, import_obsidian17.normalizePath)(`${parent}/${file.basename} (\u672C\u5730\u51B2\u7A81 ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const externalPath = (0, import_obsidian17.normalizePath)(`${parent}/${file.basename} (\u540C\u6B65\u7248\u672C ${stamp} ${makeId("copy")}).${this.boardExtension}`);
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
      new import_obsidian17.Notice(`${reason}\u3002\u672C\u5730\u5185\u5BB9\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${conflictPath}`, 9e3);
    } else {
      console.error("Infinite Board: conflict backup failed", copies.failures);
      this.host.onSetSaveState("error", copies.localPath ? "\u672C\u5730\u5DF2\u53E6\u5B58\uFF0C\u5916\u90E8\u526F\u672C\u521B\u5EFA\u5931\u8D25" : "\u51B2\u7A81\u526F\u672C\u521B\u5EFA\u5931\u8D25");
      new import_obsidian17.Notice(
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
    let path = (0, import_obsidian17.normalizePath)(`${parent}/${file.basename} (${label} ${stamp}).${this.boardExtension}`);
    if (this.host.app.vault.getAbstractFileByPath(path)) {
      path = (0, import_obsidian17.normalizePath)(`${parent}/${file.basename} (${label} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    }
    const snapshot = cloneBoard(this.host.getData());
    const session = this.host.boardSession.currentForFile(file);
    const retained = session ? this.host.unsavedRecovery.list().find((entry) => entry.key === `${this.host.recoveryOwnerId}:${session.id}`) : void 0;
    snapshot.revision = createBoardRevision();
    const raw = serializeBoard(snapshot);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("Recovery copy verification failed");
    if (retained) this.host.unsavedRecovery.complete(retained);
    new import_obsidian17.Notice(`\u6062\u590D\u526F\u672C\u5DF2\u4FDD\u5B58\u4E3A\uFF1A${path}`, 7e3);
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
var import_obsidian23 = require("obsidian");

// src/ui/creative-toolbar-view.ts
var import_obsidian18 = require("obsidian");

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
  if (import_obsidian18.Platform.isPhone) bindPhoneToolbarSwipe(toolbar, rail, signal);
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
  (0, import_obsidian18.setIcon)(toggle, "chevron-down");
  toggle.addEventListener("click", () => {
    const collapsed = toolbar.classList.toggle("is-collapsed");
    (0, import_obsidian18.setIcon)(toggle, collapsed ? "pen-line" : "chevron-down");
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
    else (0, import_obsidian18.setIcon)(button, definition.icon);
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
var import_obsidian19 = require("obsidian");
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
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "\u753B\u677F\u8BBE\u7F6E" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u753B\u677F\u8BBE\u7F6E\u83DC\u5355", title: "\u5173\u95ED" }
    });
    (0, import_obsidian19.setIcon)(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });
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
    (0, import_obsidian19.setIcon)(toggleIcon, "sparkles");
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
      { icon: "file-plus-2", label: "\u65B0\u5EFA\u65E0\u9650\u753B\u5E03", action: () => this.actions.createNewBoard() },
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
      (0, import_obsidian19.setIcon)(iconEl, item.icon);
      button.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: item.label });
      const chevron = button.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      (0, import_obsidian19.setIcon)(chevron, "chevron-right");
      button.addEventListener("click", item.action, { signal });
    });
    const feedbackCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-feedback-card" });
    const footer = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": `\u590D\u5236\u53CD\u9988\u90AE\u7BB1 ${FEEDBACK_EMAIL}` }
    });
    const mailIcon = footer.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    (0, import_obsidian19.setIcon)(mailIcon, "mail");
    footer.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: "\u610F\u89C1\u53CD\u9988" });
    footer.createSpan({ cls: "infinite-board-freeform-value", text: FEEDBACK_EMAIL });
    footer.addEventListener("click", () => this.actions.copyFeedbackEmail(), { signal });
  }
};

// src/ui/paper-menu-panel.ts
var import_obsidian20 = require("obsidian");
var PaperMenuPanel = class {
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
    var _a, _b, _c, _d;
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    const obsidianDark = isObsidianDarkTheme();
    const effectiveToneKey = resolvePaperTone(this.settings.paper, obsidianDark);
    const activeTone = (_a = PAPER_TONES[effectiveToneKey]) != null ? _a : PAPER_TONES.classic;
    const darkCanvas = isDarkPaper(this.settings.paper, obsidianDark);
    const followTheme = this.settings.paper.followObsidianTheme !== false;
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "\u7EB8\u5F20\u4E0E\u80CC\u666F" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u7EB8\u5F20\u4E0E\u80CC\u666F\u83DC\u5355", title: "\u5173\u95ED" }
    });
    (0, import_obsidian20.setIcon)(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u7EB8\u5F20\u7EB9\u8DEF" });
    const patternCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });
    const patternGrid = patternCard.createDiv({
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
        cls: `infinite-board-paper-thumb is-${pattern}${activeTone.isDark ? " is-dark" : ""}`,
        attr: { "aria-hidden": "true" }
      });
      const activeDensityKey = (_b = this.settings.paper.density) != null ? _b : "standard";
      const thumbStep = ((_c = PAPER_DENSITIES[activeDensityKey]) != null ? _c : PAPER_DENSITIES.standard).thumbSize;
      thumb.style.setProperty("--paper-preview-bg", activeTone.bg);
      thumb.style.setProperty("--paper-preview-line", activeTone.line);
      thumb.style.setProperty("--paper-preview-step", `${thumbStep}px`);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }
    patternCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    const densityRow = patternCard.createDiv({
      cls: `infinite-board-density-row${this.settings.paper.pattern === "plain" ? " is-disabled" : ""}`,
      attr: { role: "group", "aria-label": "\u7EBF\u6761\u95F4\u8DDD" }
    });
    densityRow.createSpan({ cls: "infinite-board-density-label", text: "\u95F4\u8DDD" });
    const densityTrack = densityRow.createDiv({ cls: "infinite-board-density-track" });
    const currentDensity = (_d = this.settings.paper.density) != null ? _d : "standard";
    for (const density of PAPER_DENSITY_ORDER) {
      const meta = PAPER_DENSITIES[density];
      const selected = currentDensity === density;
      const chip = densityTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: meta.label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `\u7EBF\u6761\u95F4\u8DDD\uFF1A${meta.label}`,
          "data-paper-density": density
        }
      });
      chip.disabled = this.settings.paper.pattern === "plain";
      chip.addEventListener("click", () => this.actions.setPaperDensity(density), { signal });
    }
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u58C1\u7EB8\u989C\u8272" });
    const colorCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });
    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: "\u6D45\u8272\u7EB8\u5F20" });
    const lightRow = colorCard.createDiv({
      cls: "infinite-board-tone-row",
      attr: { role: "group", "aria-label": "\u6D45\u8272\u7EB8\u5F20" }
    });
    for (const tone of LIGHT_PAPER_TONES) {
      this.appendToneChip(lightRow, tone, effectiveToneKey === tone, signal);
    }
    colorCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: "\u6DF1\u8272\u58C1\u7EB8" });
    const darkRow = colorCard.createDiv({
      cls: "infinite-board-tone-row is-dark-row",
      attr: { role: "group", "aria-label": "\u6DF1\u8272\u58C1\u7EB8" }
    });
    for (const tone of DARK_PAPER_TONES) {
      this.appendToneChip(darkRow, tone, effectiveToneKey === tone, signal);
    }
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "\u5916\u89C2\u8054\u52A8" });
    const syncCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const toggle = syncCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${followTheme ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": followTheme ? "true" : "false",
        "aria-label": "\u8DDF\u968F Obsidian \u6DF1\u8272\u5916\u89C2",
        "data-paper-follow-theme": "true"
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    (0, import_obsidian20.setIcon)(toggleIcon, "moon");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: "\u8DDF\u968F Obsidian \u6DF1\u8272\u5916\u89C2" });
    const desc = followTheme ? obsidianDark ? "\u5F53\u524D\u5DF2\u968F\u6DF1\u8272\u4E3B\u9898\u81EA\u52A8\u5207\u6362" : "\u6DF1\u8272\u4E3B\u9898\u4E0B\u81EA\u52A8\u5207\u6362\u6DF1\u8272\u58C1\u7EB8" : "\u5DF2\u9501\u5B9A\u4E3A\u624B\u52A8\u9009\u62E9\u7684\u58C1\u7EB8";
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-desc", text: desc });
    const iosSwitch = toggle.createSpan({
      cls: `infinite-board-ios-switch${followTheme ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    toggle.addEventListener("click", () => this.actions.toggleFollowObsidianTheme(), { signal });
    if (darkCanvas) {
      this.container.createDiv({
        cls: "infinite-board-paper-hint",
        text: "\u6DF1\u8272\u58C1\u7EB8\u4E0B\u81EA\u52A8\u53CD\u8272\u663E\u793A\u9ED1\u8272\u7B14\u8FF9\u4E0E\u6587\u5B57\uFF0C\u4E0D\u6539\u52A8\u539F\u7B14\u8BB0\u6587\u4EF6\u3002"
      });
    }
  }
  appendToneChip(container, tone, selected, signal) {
    const meta = PAPER_TONES[tone];
    const chip = container.createEl("button", {
      cls: `infinite-board-tone-chip${meta.isDark ? " is-dark-tone" : ""}${selected ? " is-active" : ""}`,
      attr: {
        type: "button",
        "aria-pressed": selected ? "true" : "false",
        "aria-label": `\u58C1\u7EB8\u989C\u8272\uFF1A${meta.label}`,
        "data-paper-tone": tone
      }
    });
    const dot = chip.createSpan({
      cls: `infinite-board-tone-dot${meta.isDark ? " is-dark" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    dot.style.setProperty("--tone-dot-bg", meta.bg);
    chip.createSpan({ text: meta.label });
    chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
  }
};

// src/ui/insert-menu-panel.ts
var import_obsidian21 = require("obsidian");
var InsertMenuPanel = class {
  constructor(container, actions) {
    this.container = container;
    this.actions = actions;
    this.listenerController = null;
  }
  dispose() {
    var _a;
    (_a = this.listenerController) == null ? void 0 : _a.abort();
    this.listenerController = null;
  }
  render() {
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "\u63D2\u5165\u5143\u7D20" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "\u5173\u95ED\u63D2\u5165\u83DC\u5355", title: "\u5173\u95ED" }
    });
    (0, import_obsidian21.setIcon)(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });
    const bento = this.container.createDiv({ cls: "infinite-board-insert-bento", attr: { role: "group", "aria-label": "\u5E38\u7528\u5143\u7D20" } });
    const stickyBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-sticky",
      attr: { type: "button", "aria-label": "\u63D2\u5165\u4FBF\u5229\u8D34", "data-insert": "sticky" }
    });
    const stickyArt = stickyBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniSticky = stickyArt.createSpan({ cls: "infinite-board-mini-sticky" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-med" });
    stickyBtn.createSpan({ cls: "infinite-board-bento-label", text: "\u4FBF\u5229\u8D34" });
    stickyBtn.addEventListener("click", () => this.actions.insertText("sticky"), { signal });
    const textBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-text",
      attr: { type: "button", "aria-label": "\u63D2\u5165\u6587\u5B57\u6846", "data-insert": "text" }
    });
    const textArt = textBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    textArt.createSpan({ cls: "infinite-board-mini-aa", text: "Aa" });
    textBtn.createSpan({ cls: "infinite-board-bento-label", text: "\u6587\u5B57\u6846" });
    textBtn.addEventListener("click", () => this.actions.insertText("text"), { signal });
    const noteBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-note",
      attr: { type: "button", "aria-label": "\u63D2\u5165Obsidian \u7B14\u8BB0\u5361\u7247", "data-insert": "note" }
    });
    const noteArt = noteBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniCard = noteArt.createSpan({ cls: "infinite-board-mini-note" });
    const miniHeader = miniCard.createSpan({ cls: "infinite-board-mini-note-head" });
    miniHeader.createSpan({ cls: "infinite-board-mini-note-dot" });
    miniHeader.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniCard.createSpan({ cls: "infinite-board-mini-line" });
    noteBtn.createSpan({ cls: "infinite-board-bento-label", text: "\u7B14\u8BB0\u5361\u7247" });
    noteBtn.addEventListener("click", () => this.actions.insertNoteCard(), { signal });
    const imgBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-image",
      attr: { type: "button", "aria-label": "\u63D2\u5165\u56FE\u7247", "data-insert": "image" }
    });
    const imgArt = imgBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniPhoto = imgArt.createSpan({ cls: "infinite-board-mini-photo" });
    (0, import_obsidian21.setIcon)(miniPhoto, "image-plus");
    imgBtn.createSpan({ cls: "infinite-board-bento-label", text: "\u63D2\u5165\u56FE\u7247" });
    imgBtn.addEventListener("click", () => this.actions.insertImage(), { signal });
  }
};

// src/ui/shape-palette-bar.ts
var import_obsidian22 = require("obsidian");
var SVG_NS2 = "http://www.w3.org/2000/svg";
var SHAPE_ITEMS = [
  { kind: "rectangle", label: "\u77E9\u5F62", group: "flow" },
  { kind: "diamond", label: "\u83F1\u5F62", group: "flow" },
  { kind: "pill", label: "\u8D77\u6B62\u80F6\u56CA", group: "flow" },
  { kind: "ellipse", label: "\u5706\u5F62", group: "flow" },
  { kind: "cylinder", label: "\u6570\u636E\u5E93", group: "architecture" },
  { kind: "container", label: "\u5206\u7EC4\u6846", group: "architecture" },
  { kind: "line", label: "\u76F4\u7EBF", group: "connector" },
  { kind: "arrow", label: "\u7BAD\u5934", group: "connector" }
];
var GROUP_LABELS = {
  flow: "\u6D41\u7A0B\u56FE\u5F62",
  architecture: "\u67B6\u6784\u56FE\u5F62",
  connector: "\u8FDE\u7EBF"
};
function createIconShell() {
  const svg = document.createElementNS(SVG_NS2, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  return svg;
}
function appendShape(svg, tag, attributes) {
  const node = document.createElementNS(SVG_NS2, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  svg.appendChild(node);
}
function createShapeIcon(kind) {
  const svg = createIconShell();
  if (kind === "rectangle") {
    appendShape(svg, "rect", { x: "4", y: "5.5", width: "16", height: "13", rx: "3", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "diamond") {
    appendShape(svg, "path", {
      d: "M 10.9 4.5 Q 12 3.4 13.1 4.5 L 19.5 10.9 Q 20.6 12 19.5 13.1 L 13.1 19.5 Q 12 20.6 10.9 19.5 L 4.5 13.1 Q 3.4 12 4.5 10.9 Z",
      fill: "currentColor",
      "fill-opacity": "0.09"
    });
  } else if (kind === "pill") {
    appendShape(svg, "rect", { x: "3.5", y: "7.25", width: "17", height: "9.5", rx: "4.75", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "ellipse") {
    appendShape(svg, "circle", { cx: "12", cy: "12", r: "7.75", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "cylinder") {
    appendShape(svg, "path", { d: "M 5.5 7.5 V 16.5 A 6.5 2.6 0 0 0 18.5 16.5 V 7.5", fill: "currentColor", "fill-opacity": "0.09" });
    appendShape(svg, "ellipse", { cx: "12", cy: "7.5", rx: "6.5", ry: "2.6" });
    appendShape(svg, "path", { d: "M 5.5 12 A 6.5 2.6 0 0 0 18.5 12", "stroke-opacity": "0.42" });
  } else if (kind === "container") {
    appendShape(svg, "rect", { x: "4", y: "5", width: "16", height: "14", rx: "3", "stroke-dasharray": "3 2.5" });
    appendShape(svg, "rect", { x: "6.5", y: "7.5", width: "6.5", height: "2.4", rx: "1.2", fill: "currentColor", "fill-opacity": "0.42", stroke: "none" });
  } else if (kind === "line") {
    appendShape(svg, "line", { x1: "5.5", y1: "18.5", x2: "18.5", y2: "5.5" });
  } else {
    appendShape(svg, "line", { x1: "5.5", y1: "18.5", x2: "18.2", y2: "5.8" });
    appendShape(svg, "polyline", { points: "11.5,5.8 18.2,5.8 18.2,12.5" });
  }
  return svg;
}
function createConnectIcon() {
  const svg = createIconShell();
  appendShape(svg, "circle", { cx: "5.75", cy: "6.25", r: "2.35", fill: "currentColor", "fill-opacity": "0.16" });
  appendShape(svg, "circle", { cx: "18.25", cy: "17.75", r: "2.35", fill: "currentColor", "fill-opacity": "0.22" });
  appendShape(svg, "path", { d: "M 8.1 6.25 H 9.75 Q 12 6.25 12 8.5 V 15.5 Q 12 17.75 14.25 17.75 H 15.9" });
  return svg;
}
var ShapePaletteBar = class {
  constructor(container, actions) {
    this.container = container;
    this.actions = actions;
    this.controller = null;
    this.dock = "left";
    this.collapsed = false;
    this.connectModeActive = false;
    this.dockButton = null;
    this.collapseButton = null;
    this.connectButton = null;
  }
  render() {
    this.dispose();
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    const head = this.container.createDiv({ cls: "infinite-board-shape-bar-head" });
    const dockButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": "\u5207\u6362\u56FE\u5F62\u5DE5\u5177\u6761\u4F4D\u7F6E",
        title: "\u5207\u6362\u56FE\u5F62\u5DE5\u5177\u6761\u4F4D\u7F6E",
        "data-shape-bar-dock": ""
      }
    });
    (0, import_obsidian22.setIcon)(dockButton, "panel-left");
    dockButton.addEventListener("click", () => this.actions.cycleDock(), { signal });
    this.dockButton = dockButton;
    const collapseButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": "\u6536\u8D77\u56FE\u5F62\u5DE5\u5177\u6761",
        title: "\u6536\u8D77\u56FE\u5F62\u5DE5\u5177\u6761",
        "aria-expanded": "true",
        "data-shape-bar-collapse": ""
      }
    });
    (0, import_obsidian22.setIcon)(collapseButton, "chevron-up");
    collapseButton.addEventListener("click", () => this.actions.toggleCollapsed(), { signal });
    this.collapseButton = collapseButton;
    const closeButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": "\u5173\u95ED\u56FE\u5F62\u5DE5\u5177\u6761",
        title: "\u5173\u95ED\u56FE\u5F62\u5DE5\u5177\u6761",
        "data-shape-bar-close": ""
      }
    });
    (0, import_obsidian22.setIcon)(closeButton, "x");
    closeButton.addEventListener("click", () => this.actions.close(), { signal });
    const body = this.container.createDiv({ cls: "infinite-board-shape-bar-body" });
    for (const group of ["flow", "architecture", "connector"]) {
      const groupEl = body.createDiv({
        cls: `infinite-board-shape-bar-group is-${group}`,
        attr: { role: "group", "aria-label": GROUP_LABELS[group] }
      });
      for (const item of SHAPE_ITEMS.filter((candidate) => candidate.group === group)) {
        const button = groupEl.createEl("button", {
          cls: "infinite-board-shape-bar-item",
          attr: {
            type: "button",
            "aria-label": `\u63D2\u5165${item.label}`,
            title: item.label,
            "data-shape-kind": item.kind
          }
        });
        const icon = button.createSpan({ cls: "infinite-board-shape-bar-icon", attr: { "aria-hidden": "true" } });
        icon.appendChild(createShapeIcon(item.kind));
        button.addEventListener("click", () => this.actions.insertShape(item.kind), { signal });
      }
    }
    const connectButton = body.createEl("button", {
      cls: "infinite-board-shape-bar-item infinite-board-shape-bar-connect",
      attr: {
        type: "button",
        "aria-label": "\u5FEB\u901F\u8FDE\u7EBF\u6A21\u5F0F",
        title: "\u5FEB\u901F\u8FDE\u7EBF\u6A21\u5F0F",
        "aria-pressed": "false",
        "data-shape-connect-mode": ""
      }
    });
    const connectIcon = connectButton.createSpan({ cls: "infinite-board-shape-bar-icon", attr: { "aria-hidden": "true" } });
    connectIcon.appendChild(createConnectIcon());
    connectButton.addEventListener("click", () => this.actions.toggleConnectMode(), { signal });
    this.connectButton = connectButton;
    this.applyState();
  }
  dispose() {
    var _a;
    (_a = this.controller) == null ? void 0 : _a.abort();
    this.controller = null;
    this.dockButton = null;
    this.collapseButton = null;
    this.connectButton = null;
  }
  setDock(dock) {
    this.dock = dock;
    this.applyState();
  }
  setCollapsed(collapsed) {
    this.collapsed = collapsed;
    this.applyState();
  }
  setConnectModeActive(active) {
    this.connectModeActive = active;
    this.applyState();
  }
  applyState() {
    const el = this.container;
    el.classList.toggle("is-dock-left", this.dock === "left");
    el.classList.toggle("is-dock-top", this.dock === "top");
    el.classList.toggle("is-dock-right", this.dock === "right");
    el.classList.toggle("is-collapsed", this.collapsed);
    if (this.dockButton) {
      const dockMeta = {
        left: { icon: "panel-left", label: "\u505C\u9760\u5728\u5DE6\u4FA7\uFF08\u70B9\u51FB\u5207\u6362\u81F3\u9876\u90E8\uFF09" },
        top: { icon: "panel-top", label: "\u505C\u9760\u5728\u9876\u90E8\uFF08\u70B9\u51FB\u5207\u6362\u81F3\u53F3\u4FA7\uFF09" },
        right: { icon: "panel-right", label: "\u505C\u9760\u5728\u53F3\u4FA7\uFF08\u70B9\u51FB\u5207\u6362\u81F3\u5DE6\u4FA7\uFF09" }
      };
      const meta = dockMeta[this.dock];
      (0, import_obsidian22.setIcon)(this.dockButton, meta.icon);
      this.dockButton.setAttribute("aria-label", meta.label);
      this.dockButton.setAttribute("title", meta.label);
    }
    if (this.collapseButton) {
      const label = this.collapsed ? "\u5C55\u5F00\u56FE\u5F62\u5DE5\u5177\u6761" : "\u6536\u8D77\u56FE\u5F62\u5DE5\u5177\u6761";
      (0, import_obsidian22.setIcon)(this.collapseButton, this.collapsed ? "shapes" : "minimize-2");
      this.collapseButton.setAttribute("aria-label", label);
      this.collapseButton.setAttribute("title", label);
      this.collapseButton.setAttribute("aria-expanded", this.collapsed ? "false" : "true");
    }
    if (this.connectButton) {
      this.connectButton.classList.toggle("is-active", this.connectModeActive);
      this.connectButton.setAttribute("aria-pressed", this.connectModeActive ? "true" : "false");
    }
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
  host.contentEl.toggleClass("is-desktop", import_obsidian23.Platform.isDesktop);
  host.contentEl.toggleClass("is-phone", import_obsidian23.Platform.isPhone);
  host.contentEl.toggleClass("is-tablet", import_obsidian23.Platform.isTablet);
  host.addHeaderAction("sliders-horizontal", "\u753B\u677F\u8BBE\u7F6E", () => host.toggleBoardMenu());
  host.addHeaderAction("palette", "\u7EB8\u5F20\u4E0E\u80CC\u666F", () => host.togglePaperMenu());
  host.addHeaderAction("shapes", "\u56FE\u5F62\u5DE5\u5177\u6761", () => host.toggleShapeBar());
  host.addHeaderAction("plus", "\u63D2\u5165\u5143\u7D20", () => host.toggleInsertMenu());
  host.addHeaderAction("redo-2", "\u91CD\u505A", () => host.redo());
  host.addHeaderAction("undo-2", "\u64A4\u9500", () => host.undo());
  let brushPanel;
  let brushPanelView;
  let boardMenuEl;
  let boardMenuView;
  let paperMenuEl;
  let paperMenuView;
  const toolbarUi = createCreativeToolbar(host.contentEl, {
    selectTool: (tool) => {
      if (host.getTool() === tool && isConfigurableTool(tool)) host.toggleBrushPanel(false);
      else host.setTool(tool);
    },
    selectColor: (color2) => host.applyToolbarColor(color2, "preset"),
    openMoreColors: () => {
      if (!isColorTool(host.getTool())) return;
      host.hideBoardMenu();
      host.hidePaperMenu();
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
  (0, import_obsidian23.setIcon)(zoomOutBtn, "minus");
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
  (0, import_obsidian23.setIcon)(zoomInBtn, "plus");
  host.uiEvents.registerDomEvent(zoomInBtn, "click", () => host.zoomByStep(1.25));
  zoomPillEl.createSpan({ cls: "infinite-board-zoom-divider", attr: { role: "separator", "aria-hidden": "true" } });
  const fitBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-fit",
    attr: { type: "button", "aria-label": "\u9002\u5E94\u5C4F\u5E55", title: "\u9002\u5E94\u5C4F\u5E55\uFF08\u9002\u5408\u5185\u5BB9\uFF09", "data-fit-content": "true" }
  });
  (0, import_obsidian23.setIcon)(fitBtn, "maximize");
  host.uiEvents.registerDomEvent(fitBtn, "click", () => host.fitContent());
  const minimapBtn = host.contentEl.createEl("button", {
    cls: "infinite-board-minimap-toggle",
    attr: { type: "button", "aria-label": "\u8FF7\u4F60\u5730\u56FE\u4E0E\u4E66\u7B7E", "aria-pressed": "false", title: "\u5BFC\u822A\u5730\u56FE\u4E0E\u4E66\u7B7E" }
  });
  (0, import_obsidian23.setIcon)(minimapBtn, "map");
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
    attr: { role: "dialog", "aria-label": "\u753B\u677F\u8BBE\u7F6E" }
  });
  boardMenuEl.hidden = true;
  boardMenuView = new BoardMenuPanel(boardMenuEl, host.settings, {
    close: () => host.hideBoardMenu(),
    toggleHoldToShape: () => {
      host.settings.holdToShape = !host.settings.holdToShape;
      host.saveSettings();
      boardMenuView.render();
    },
    createNewBoard: () => {
      host.hideBoardMenu();
      host.createNewBoard();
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
        () => new import_obsidian23.Notice(`\u5DF2\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 2800),
        () => new import_obsidian23.Notice(`\u8BF7\u624B\u52A8\u590D\u5236\u53CD\u9988\u90AE\u7BB1\uFF1A${FEEDBACK_EMAIL}`, 4e3)
      ));
    }
  });
  paperMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu infinite-board-paper-menu",
    attr: { role: "dialog", "aria-label": "\u7EB8\u5F20\u4E0E\u80CC\u666F" }
  });
  paperMenuEl.hidden = true;
  paperMenuView = new PaperMenuPanel(paperMenuEl, host.settings, {
    close: () => host.hidePaperMenu(),
    setPaperPattern: (pattern) => {
      host.settings.paper.pattern = pattern;
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    setPaperDensity: (density) => {
      host.settings.paper.density = density;
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    setPaperTone: (tone) => {
      applyPaperToneSelection(host.settings.paper, tone);
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    toggleFollowObsidianTheme: () => {
      toggleFollowObsidianTheme(host.settings.paper);
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    }
  });
  const insertMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu infinite-board-insert-menu",
    attr: { role: "dialog", "aria-label": "\u63D2\u5165\u5143\u7D20" }
  });
  insertMenuEl.hidden = true;
  const insertMenuView = new InsertMenuPanel(insertMenuEl, {
    close: () => host.hideInsertMenu(),
    insertText: (variant) => {
      host.hideInsertMenu();
      host.insertText(variant);
    },
    insertNoteCard: () => {
      host.hideInsertMenu();
      host.openNotePicker();
    },
    insertImage: () => {
      host.hideInsertMenu();
      host.openImagePicker();
    }
  });
  const shapeBarEl = host.contentEl.createDiv({
    cls: "infinite-board-shape-bar is-dock-left",
    attr: { role: "toolbar", "aria-label": "\u56FE\u5F62\u5DE5\u5177\u6761" }
  });
  shapeBarEl.hidden = true;
  const shapeBarView = new ShapePaletteBar(shapeBarEl, {
    insertShape: (kind) => host.insertShape(kind),
    toggleConnectMode: () => host.toggleConnectMode(),
    cycleDock: () => host.cycleShapeBarDock(),
    toggleCollapsed: () => host.toggleShapeBarCollapsed(),
    close: () => host.hideShapeBar()
  });
  shapeBarView.render();
  host.uiEvents.registerDomEvent(host.contentEl, "pointerdown", (event) => {
    if (!host.isTextEditing() || !(event.target instanceof Node)) return;
    const insideEditor = event.target instanceof Element && Boolean(event.target.closest(".infinite-board-text-editor"));
    if (!insideEditor) host.commitTextEditor(false);
  }, { capture: true });
  host.uiEvents.registerDomEvent(host.contentEl, "pointerdown", (event) => {
    if (!insertMenuEl.hidden && event.target instanceof Node && !insertMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hideInsertMenu();
    }
    if (!boardMenuEl.hidden && event.target instanceof Node && !boardMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hideBoardMenu();
    }
    if (!paperMenuEl.hidden && event.target instanceof Node && !paperMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hidePaperMenu();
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
    if (paperMenuEl && !paperMenuEl.hidden) host.hidePaperMenu();
    if (insertMenuEl && !insertMenuEl.hidden) host.hideInsertMenu();
    if (brushPanel.hidden) return;
    brushPanel.hidden = true;
    host.setBrushPanelColorOnly(false);
    brushPanelView.dispose();
    host.updateToolButtons();
  };
  host.uiEvents.registerDomEvent(canvas, "pointerdown", dismissSettings, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(canvas, "touchstart", dismissSettings, { passive: true });
  if (import_obsidian23.Platform.isPhone) {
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
  let tabletFingerTap = null;
  let lastTabletTap = null;
  let handTap = null;
  let lastHandTap = null;
  const canvasLocalPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  host.uiEvents.registerDomEvent(canvas, "pointerdown", (event) => {
    if (!host.isEditingAllowed()) return;
    if (import_obsidian23.Platform.isTablet && !import_obsidian23.Platform.isPhone && event.pointerType === "touch" && !host.isPenActive() && host.getTool() === "select") {
      if (host.getTouchPointers().size > 0 || tabletFingerTap) {
        tabletFingerTap = null;
      } else {
        tabletFingerTap = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
      }
    } else if (event.pointerType === "touch") {
      tabletFingerTap = null;
    }
    if (host.getTool() === "hand" && event.button === 0 && event.pointerType !== "touch") {
      handTap = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
    }
    if (host.hasCanvasPasteProxy()) host.releaseCanvasPasteProxy();
    host.beginCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerDown(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointermove", (event) => {
    if (!host.isEditingAllowed()) return;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId && !tabletFingerTap.moved) {
      if (Math.hypot(event.clientX - tabletFingerTap.x, event.clientY - tabletFingerTap.y) > 10 || host.getTouchPointers().size > 1) {
        tabletFingerTap.moved = true;
      }
    }
    if (handTap && handTap.pointerId === event.pointerId && !handTap.moved) {
      if (Math.hypot(event.clientX - handTap.x, event.clientY - handTap.y) > 5) {
        handTap.moved = true;
      }
    }
    host.updateCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerMove(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointerup", (event) => {
    if (!host.isEditingAllowed()) return;
    let pendingTabletTap = null;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId) {
      pendingTabletTap = tabletFingerTap;
      tabletFingerTap = null;
    }
    let pendingHandTap = null;
    if (handTap && handTap.pointerId === event.pointerId) {
      pendingHandTap = handTap;
      handTap = null;
    }
    host.finishCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerUp(event, "up");
    const now = performance.now();
    if (pendingTabletTap && !pendingTabletTap.moved && !host.isPenActive() && host.getTool() === "select" && now - pendingTabletTap.time <= 350) {
      const screen2 = canvasLocalPoint(event);
      const prev = lastTabletTap;
      const isDouble = prev !== null && now - prev.time <= 500 && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= 32;
      lastTabletTap = isDouble ? null : { x: event.clientX, y: event.clientY, time: now };
      host.handleTabletFingerTap(screen2, isDouble);
    }
    if (pendingHandTap && !pendingHandTap.moved && host.getTool() === "hand" && now - pendingHandTap.time <= 350) {
      const prev = lastHandTap;
      const isDouble = prev !== null && now - prev.time <= 500 && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= 28;
      if (isDouble) {
        lastHandTap = null;
        host.handleHandDoubleTap(canvasLocalPoint(event));
      } else {
        lastHandTap = { x: event.clientX, y: event.clientY, time: now };
      }
    }
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointercancel", (event) => {
    if (!host.isEditingAllowed()) return;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId) tabletFingerTap = null;
    if (handTap && handTap.pointerId === event.pointerId) handTap = null;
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
  host.uiEvents.registerDomEvent(canvas, "dblclick", (event) => {
    host.onCanvasDoubleClick(event);
  });
  host.uiEvents.registerDomEvent(canvas, "keydown", (event) => host.onKeyDown(event));
  host.uiEvents.registerDomEvent(canvas, "paste", (event) => void host.onPaste(event));
  const resizeObserver = new ResizeObserver(() => host.resizeCanvas());
  resizeObserver.observe(host.contentEl);
  resizeObserver.observe(canvas);
  return {
    toolbarUi,
    toolbar: toolbarUi.toolbar,
    palette: toolbarUi.palette,
    zoomPillEl,
    zoomLabelEl,
    minimapToggleBtn: minimapBtn,
    minimapEl,
    statusEl,
    diagnosticsEl,
    brushPanel,
    brushPanelView,
    boardMenuEl,
    boardMenuView,
    paperMenuEl,
    paperMenuView,
    insertMenuEl,
    insertMenuView,
    shapeBarEl,
    shapeBarView,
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
    window.clearTimeout(this.cameraSettleTimer);
    this.cameraSettleTimer = 0;
    this.cameraInteracting = false;
    this.host.invalidateSceneCache();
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
var import_obsidian24 = require("obsidian");

// src/selection/alignment-guides.ts
var EPSILON = 0.01;
function computeAlignmentGuides(movingBounds, candidates, excludedIds, threshold) {
  var _a, _b;
  const guides = [];
  if (!Number.isFinite(threshold) || threshold <= 0) return { dx: 0, dy: 0, guides };
  const movingXs = [movingBounds.minX, (movingBounds.minX + movingBounds.maxX) / 2, movingBounds.maxX];
  const movingYs = [movingBounds.minY, (movingBounds.minY + movingBounds.maxY) / 2, movingBounds.maxY];
  const candidateBounds = [];
  let bestX = null;
  let bestY = null;
  for (const element of candidates) {
    if (excludedIds.has(element.id)) continue;
    const bounds = elementBounds(element);
    candidateBounds.push(bounds);
    const candidateXs = [bounds.minX, (bounds.minX + bounds.maxX) / 2, bounds.maxX];
    const candidateYs = [bounds.minY, (bounds.minY + bounds.maxY) / 2, bounds.maxY];
    for (const movingX of movingXs) {
      for (const candidateX of candidateXs) {
        const delta = candidateX - movingX;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!bestX || distance < bestX.distance)) bestX = { delta, distance };
      }
    }
    for (const movingY of movingYs) {
      for (const candidateY of candidateYs) {
        const delta = candidateY - movingY;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!bestY || distance < bestY.distance)) bestY = { delta, distance };
      }
    }
  }
  const dx = bestX ? bestX.delta : 0;
  const dy = bestY ? bestY.delta : 0;
  if (!bestX && !bestY) return { dx, dy, guides };
  const snapped = {
    minX: movingBounds.minX + dx,
    maxX: movingBounds.maxX + dx,
    minY: movingBounds.minY + dy,
    maxY: movingBounds.maxY + dy
  };
  const snappedXs = [snapped.minX, (snapped.minX + snapped.maxX) / 2, snapped.maxX];
  const snappedYs = [snapped.minY, (snapped.minY + snapped.maxY) / 2, snapped.maxY];
  for (const bounds of candidateBounds) {
    if (bestX) {
      const candidateXs = [bounds.minX, (bounds.minX + bounds.maxX) / 2, bounds.maxX];
      if (candidateXs.some((value) => snappedXs.some((snappedX) => Math.abs(value - snappedX) <= EPSILON))) {
        guides.push({
          axis: "x",
          value: (_a = snappedXs.find((snappedX) => candidateXs.some((value) => Math.abs(value - snappedX) <= EPSILON))) != null ? _a : snappedXs[0],
          start: Math.min(snapped.minY, bounds.minY),
          end: Math.max(snapped.maxY, bounds.maxY)
        });
      }
    }
    if (bestY) {
      const candidateYs = [bounds.minY, (bounds.minY + bounds.maxY) / 2, bounds.maxY];
      if (candidateYs.some((value) => snappedYs.some((snappedY) => Math.abs(value - snappedY) <= EPSILON))) {
        guides.push({
          axis: "y",
          value: (_b = snappedYs.find((snappedY) => candidateYs.some((value) => Math.abs(value - snappedY) <= EPSILON))) != null ? _b : snappedYs[0],
          start: Math.min(snapped.minX, bounds.minX),
          end: Math.max(snapped.maxX, bounds.maxX)
        });
      }
    }
  }
  return { dx, dy, guides };
}

// src/selection/flowchart.ts
var QUICK_ADD_GAP = 96;
var DEFAULT_FLOW_NODE_WIDTH = 160;
var DEFAULT_FLOW_NODE_HEIGHT = 100;
function visualBounds(element) {
  const bounds = elementBounds(element);
  if (element.type !== "shape") return bounds;
  const pad = element.strokeWidth / 2;
  return {
    minX: bounds.minX + pad,
    minY: bounds.minY + pad,
    maxX: bounds.maxX - pad,
    maxY: bounds.maxY - pad
  };
}
function defaultShapeSize(kind) {
  switch (kind) {
    case "line":
    case "arrow":
      return { width: 180, height: 24 };
    case "diamond":
      return { width: 130, height: 130 };
    case "pill":
      return { width: 168, height: 76 };
    case "cylinder":
      return { width: 140, height: 150 };
    case "container":
      return { width: 320, height: 220 };
    default:
      return { width: 160, height: 108 };
  }
}
function createShapeElement(kind, center, now, id) {
  const size = defaultShapeSize(kind);
  const isLine = kind === "line" || kind === "arrow";
  const element = {
    id,
    type: "shape",
    createdAt: now,
    updatedAt: now,
    kind,
    x: center.x - size.width / 2,
    y: center.y - size.height / 2,
    width: size.width,
    height: size.height,
    rotation: 0,
    strokeColor: kind === "container" ? "#007aff" : "#1c1c1e",
    fillColor: isLine || kind === "container" ? void 0 : "#e8f2ff",
    strokeWidth: 2.5
  };
  if (kind === "container") element.lineStyle = "dashed";
  return element;
}
function createConnectorElement(startEl, endEl, routing, now, id) {
  const draft = {
    id,
    type: "shape",
    createdAt: now,
    updatedAt: now,
    kind: "arrow",
    x: 0,
    y: 0,
    width: 100,
    height: 24,
    rotation: 0,
    strokeColor: "#007aff",
    strokeWidth: 2.5,
    startElementId: startEl.id,
    endElementId: endEl.id,
    routing
  };
  return syncConnectorGeometry(draft, startEl, endEl, now);
}
function flipConnectorDirection(connector, now) {
  return {
    ...connector,
    startElementId: connector.endElementId,
    endElementId: connector.startElementId,
    rotation: ((connector.rotation + 180) % 360 + 360) % 360,
    updatedAt: now
  };
}
function planQuickAdd(source, direction, now, nextId) {
  if (source.locked) return null;
  if (source.type === "shape" && (source.kind === "line" || source.kind === "arrow")) return null;
  const bounds = visualBounds(source);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const cloneSource = source.type === "shape" && source.kind !== "container";
  let node;
  if (cloneSource) {
    const clone = structuredClone(source);
    node = {
      ...clone,
      id: nextId(),
      createdAt: now,
      updatedAt: now,
      locked: void 0,
      label: void 0,
      rotation: 0,
      startElementId: void 0,
      endElementId: void 0,
      routing: void 0
    };
  } else {
    node = createShapeElement("rectangle", { x: centerX, y: centerY }, now, nextId());
    node.width = DEFAULT_FLOW_NODE_WIDTH;
    node.height = DEFAULT_FLOW_NODE_HEIGHT;
  }
  if (direction === "right") {
    node.x = bounds.maxX + QUICK_ADD_GAP;
    node.y = centerY - node.height / 2;
  } else if (direction === "left") {
    node.x = bounds.minX - QUICK_ADD_GAP - node.width;
    node.y = centerY - node.height / 2;
  } else if (direction === "bottom") {
    node.x = centerX - node.width / 2;
    node.y = bounds.maxY + QUICK_ADD_GAP;
  } else {
    node.x = centerX - node.width / 2;
    node.y = bounds.minY - QUICK_ADD_GAP - node.height;
  }
  const connector = createConnectorElement(source, node, "orthogonal", now, nextId());
  return { node, connector };
}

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
    this.draggingConnectedIds = /* @__PURE__ */ new Set();
    /** Transient magnetic alignment lines; never persisted. */
    this.alignmentGuides = [];
    this.connectModeActive = false;
    this.connectModeStartId = null;
    this.connectorDragOriginals = /* @__PURE__ */ new Map();
    this.lastTap = null;
    this.activeTapStart = null;
  }
  get connectStartId() {
    return this.connectModeActive ? this.connectModeStartId : null;
  }
  selectedElements() {
    return this.host.selection.selected(this.host.getData().elements);
  }
  startSelection(pointerId, screen2, additive) {
    if (!this.host.isEditingAllowed()) return;
    if (this.connectModeActive) {
      this.handleConnectModeClick(screen2);
      return;
    }
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen2);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    const touchFriendly = Boolean(import_obsidian24.Platform.isMobile || import_obsidian24.Platform.isTablet);
    this.host.selection.start(data.elements, candidates, pointerId, world, data.camera.zoom, additive, this.host.getSelectionMode(), touchFriendly);
    const editMode = this.host.selection.editMode;
    const groups = this.host.getBoardGroups();
    if (groups && editMode === null && this.host.selection.selectedIds.size > 0) {
      const liveIds = new Set(data.elements.map((el) => el.id));
      const expanded = expandIdsWithGroups(this.host.selection.selectedIds, groups, liveIds);
      this.host.selection.expandSelected(data.elements, expanded);
    }
    let tappedId = null;
    if (!additive) {
      const hitTol = 10 / Math.max(0.1, data.camera.zoom);
      for (let i = candidates.length - 1; i >= 0; i--) {
        const cand = candidates[i];
        if (hitTestElement(cand, world, hitTol)) {
          tappedId = cand.id;
          break;
        }
      }
      if (!tappedId && this.host.selection.selectedIds.size === 1) {
        tappedId = [...this.host.selection.selectedIds][0];
      }
    }
    this.activeTapStart = additive ? null : {
      world,
      elementId: tappedId,
      onRotateHandle: this.host.selection.lastStartedOnBottomRotateHandle
    };
    this.host.setActiveInputPersistent(false);
    this.host.scheduleRender();
  }
  updateSelection(point) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const candidates = this.selectionCandidates(point);
    const target = this.draggingSelectionActive ? this.snapMovePoint(point, data) : point;
    if (!this.draggingSelectionActive) this.alignmentGuides = [];
    const shiftKey = Boolean((_b = (_a = this.host).isShiftPressed) == null ? void 0 : _b.call(_a));
    if (this.host.selection.update(data.elements, target, data.camera.zoom, candidates, { shiftKey })) {
      const justPromoted = !this.draggingSelectionActive;
      this.draggingSelectionActive = true;
      for (const id of this.host.selection.selectedIds) this.host.strokePathCache.delete(id);
      const synced = syncConnectedShapes(data.elements, this.host.selection.selectedIds);
      let newlyConnected = false;
      for (const orig of synced.before) {
        if (!this.connectorDragOriginals.has(orig.id)) this.connectorDragOriginals.set(orig.id, orig);
        if (!this.draggingConnectedIds.has(orig.id)) {
          this.draggingConnectedIds.add(orig.id);
          newlyConnected = true;
        }
      }
      for (const conn of synced.after) this.host.spatialIndex.upsert(conn);
      for (const element of this.host.selection.selected(data.elements)) this.host.spatialIndex.upsert(element);
      if (justPromoted || newlyConnected) this.host.invalidateSceneCache();
    }
    this.host.scheduleRender();
  }
  finishSelection(point) {
    var _a, _b, _c, _d;
    const data = this.host.getData();
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    this.draggingConnectedIds.clear();
    const target = wasDragging ? this.snapMovePoint(point, data) : point;
    this.alignmentGuides = [];
    const shiftKey = Boolean((_b = (_a = this.host).isShiftPressed) == null ? void 0 : _b.call(_a));
    const edit = this.host.selection.finish(data.elements, target, data.camera.zoom, this.selectionCandidates(point), { shiftKey });
    const tapStart = this.activeTapStart;
    this.activeTapStart = null;
    let committed = false;
    if (edit !== null) {
      const synced = syncConnectedShapes(data.elements, this.host.selection.selectedIds);
      for (const orig of synced.before) {
        if (!this.connectorDragOriginals.has(orig.id)) this.connectorDragOriginals.set(orig.id, orig);
      }
      const before = [...edit.before];
      const after = [...edit.after];
      for (const [id, orig] of this.connectorDragOriginals) {
        const current = data.elements.find((el) => el.id === id);
        if (current) {
          before.push(orig);
          after.push(structuredClone(current));
        }
      }
      committed = this.host.submitEdit(new UpdateElementsCommand(before, after), true);
    }
    this.connectorDragOriginals.clear();
    if (wasDragging && !committed) this.host.invalidateSceneCache();
    if (!committed && !wasDragging && tapStart && this.host.isEditingAllowed()) {
      const now = Date.now();
      const prev = this.lastTap;
      const tapDistLimit = 28 / Math.max(0.1, data.camera.zoom);
      const isDoubleTap = prev !== null && now - prev.time <= 500 && Math.hypot(tapStart.world.x - prev.world.x, tapStart.world.y - prev.world.y) <= tapDistLimit;
      if (isDoubleTap && prev) {
        this.lastTap = null;
        if (tapStart.onRotateHandle && prev.onRotateHandle && tapStart.elementId) {
          const box = data.elements.find((el) => el.id === tapStart.elementId);
          if (box && isBoxElement(box) && !box.locked && Math.abs(box.rotation) > 0.01) {
            const after = { ...structuredClone(box), rotation: 0, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
            this.recordSelectionUpdate([box], [after], "\u5F52\u6B63\u89D2\u5EA6");
            new import_obsidian24.Notice("\u5DF2\u5F52\u6B63\u4E3A 0\xB0", 1400);
          }
        } else if (tapStart.elementId && prev.elementId === tapStart.elementId) {
          const tapped = data.elements.find((el) => el.id === tapStart.elementId);
          if ((tapped == null ? void 0 : tapped.type) === "note") {
            void this.openSelectedNote();
          } else if (tapped && (tapped.type === "text" || tapped.type === "shape") && !tapped.locked) {
            (_d = (_c = this.host).openTextEditor) == null ? void 0 : _d.call(_c, tapped);
          }
        }
      } else {
        this.lastTap = { time: now, ...tapStart };
      }
    } else if (committed || wasDragging) {
      this.lastTap = null;
    }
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
    this.draggingConnectedIds.clear();
    this.alignmentGuides = [];
    if (this.host.selection.cancel(data.elements)) {
      for (const id of affectedIds) this.host.strokePathCache.delete(id);
      for (const [id, orig] of this.connectorDragOriginals) {
        const idx = data.elements.findIndex((el) => el.id === id);
        if (idx >= 0) {
          data.elements[idx] = orig;
          this.host.spatialIndex.upsert(orig);
        }
      }
      for (const element of data.elements) {
        if (affectedIds.has(element.id)) this.host.spatialIndex.upsert(element);
      }
      this.host.invalidateSceneCache();
    } else if (wasDragging) {
      this.host.invalidateSceneCache();
    }
    this.connectorDragOriginals.clear();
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
    new import_obsidian24.Notice(`\u5DF2\u590D\u5236 ${selected.length} \u4E2A\u5143\u7D20\u3002`, 1800);
  }
  pasteCopiedElements() {
    if (!this.host.isEditingAllowed()) return;
    if (!this.elementClipboard.length) {
      new import_obsidian24.Notice("\u5F53\u524D\u6CA1\u6709\u5DF2\u590D\u5236\u7684\u753B\u5E03\u5143\u7D20\u3002", 2200);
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
    const nextElements = this.host.getData().elements.map((el) => {
      const idx = after.findIndex((item) => item.id === el.id);
      return idx >= 0 ? after[idx] : el;
    });
    const movedIds = new Set(after.map((item) => item.id));
    const synced = syncConnectedShapes(nextElements, movedIds);
    const mergedBefore = [...before, ...synced.before];
    const mergedAfter = [...after, ...synced.after];
    const command = new UpdateElementsCommand(mergedBefore, mergedAfter, label);
    if (!this.host.submitEdit(command)) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  handleSingleTapAt(screen2) {
    if (!this.host.isEditingAllowed()) return false;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen2);
    const tolerance = 14 / Math.max(0.1, data.camera.zoom);
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!hitTestElement(el, world, tolerance)) continue;
      const groups = this.host.getBoardGroups();
      if (groups) {
        const liveIds = new Set(data.elements.map((item) => item.id));
        const expanded = expandIdsWithGroups(/* @__PURE__ */ new Set([el.id]), groups, liveIds);
        this.host.selection.setSelected(expanded);
      } else {
        this.host.selection.setSelected([el.id]);
      }
      this.host.scheduleRender();
      return true;
    }
    if (this.host.selection.selectedIds.size > 0) {
      this.host.selection.clear();
      this.host.scheduleRender();
    }
    return false;
  }
  handleDoubleTapAt(screen2) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return false;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen2);
    const tolerance = 14 / Math.max(0.1, data.camera.zoom);
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!hitTestElement(el, world, tolerance)) continue;
      if (el.type === "note") {
        this.host.selection.setSelected([el.id]);
        this.host.setToolSelect();
        void this.openSelectedNote();
        return true;
      }
      if ((el.type === "text" || el.type === "shape") && !el.locked) {
        this.host.selection.setSelected([el.id]);
        this.host.setToolSelect();
        (_b = (_a = this.host).openTextEditor) == null ? void 0 : _b.call(_a, el);
        return true;
      }
    }
    return false;
  }
  toggleSelectedImageEditMode(mode) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].locked) return;
    if (mode === "crop" && selected[0].type !== "image") return;
    if (mode === "rotate" && !isBoxElement(selected[0])) return;
    this.host.selection.toggleImageEditMode(mode);
    this.host.scheduleRender();
  }
  resetSelectedImageCrop() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image" || selected[0].locked) return;
    const before = selected[0];
    if (before.crop.x === 0 && before.crop.y === 0 && before.crop.width === 1 && before.crop.height === 1) return;
    const after = resetImageCrop(before);
    this.recordSelectionUpdate([before], [after], "\u8FD8\u539F\u56FE\u7247\u88C1\u526A");
  }
  async openSelectedImage() {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image") return;
    const file = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(file instanceof import_obsidian24.TFile)) {
      new import_obsidian24.Notice("\u627E\u4E0D\u5230\u56FE\u7247\u9644\u4EF6\u3002", 2400);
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
  recolorSelection(color2, target = "ink") {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = recolorSelectedElements(this.host.getData().elements, this.host.selection.selectedIds, color2, target);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, target === "fill" ? "\u4FEE\u6539\u5E95\u8272" : "\u4FEE\u6539\u5143\u7D20\u989C\u8272");
  }
  scaleSelectionStrokeSize(factor) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = adjustSelectedFontOrWidth(this.host.getData().elements, this.host.selection.selectedIds, factor);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "\u8C03\u6574\u7C97\u7EC6\u6216\u5B57\u53F7");
  }
  setSelectionFontSize(fontSize) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = setSelectedFontSize(this.host.getData().elements, this.host.selection.selectedIds, fontSize);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "\u8C03\u6574\u5B57\u53F7");
  }
  stepSelectionFontSize(direction) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = stepSelectedFontSize(this.host.getData().elements, this.host.selection.selectedIds, direction);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "\u8C03\u6574\u5B57\u53F7");
  }
  viewportCenterWorld() {
    const size = this.host.getCanvasSize();
    return this.host.screenToWorld({
      x: Math.max(120, size.width / 2),
      y: Math.max(120, size.height / 2)
    });
  }
  insertTextBox(variant, openEditor = true) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const width = variant === "sticky" ? 220 : 240;
    const height = variant === "sticky" ? 180 : 68;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const element = {
      id: makeId("text"),
      type: "text",
      createdAt: now,
      updatedAt: now,
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
      rotation: 0,
      text: "",
      fontSize: variant === "sticky" ? 18 : 20,
      color: "#1c1c1e",
      backgroundColor: variant === "sticky" ? "#fff3a3" : void 0,
      variant
    };
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element }], variant === "sticky" ? "\u63D2\u5165\u4FBF\u5229\u8D34" : "\u63D2\u5165\u6587\u5B57\u6846"))) {
      return null;
    }
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    if (openEditor) (_b = (_a = this.host).openTextEditor) == null ? void 0 : _b.call(_a, element);
    return element;
  }
  insertNoteCard(file) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const width = 260;
    const height = 156;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const element = {
      id: makeId("note"),
      type: "note",
      createdAt: now,
      updatedAt: now,
      path: file.path,
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
      rotation: 0,
      title: file.basename
    };
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element }], "\u63D2\u5165\u7B14\u8BB0\u5361\u7247"))) {
      return null;
    }
    (_b = (_a = this.host).invalidateNotePreview) == null ? void 0 : _b.call(_a, file.path);
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return element;
  }
  insertShape(kind) {
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const element = createShapeElement(kind, center, now, makeId("shape"));
    const data = this.host.getData();
    const index = kind === "container" ? 0 : data.elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index, element }], "\u63D2\u5165\u56FE\u5F62"))) {
      return null;
    }
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return element;
  }
  connectSelectedWithArrow() {
    if (!this.host.isEditingAllowed()) return null;
    const selected = this.selectedElements().filter((el) => !el.locked && !isLineLikeShape(el));
    if (selected.length !== 2) return null;
    return this.connectElementsWithArrow(selected[0].id, selected[1].id, "straight");
  }
  connectElementsWithArrow(startId, endId, routing = "orthogonal") {
    if (!this.host.isEditingAllowed()) return null;
    if (!startId || !endId || startId === endId) return null;
    const data = this.host.getData();
    const startEl = data.elements.find((element) => element.id === startId);
    const endEl = data.elements.find((element) => element.id === endId);
    if (!startEl || !endEl || startEl.locked || endEl.locked) return null;
    if (isLineLikeShape(startEl) || isLineLikeShape(endEl)) return null;
    this.host.settleInputForCommand();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const connector = createConnectorElement(startEl, endEl, routing, now, makeId("shape"));
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element: connector }], "\u8FDE\u63A5\u7BAD\u5934"))) {
      return null;
    }
    this.host.selection.setSelected([connector.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return connector;
  }
  startConnectMode() {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return;
    this.connectModeActive = true;
    this.connectModeStartId = null;
    this.host.setToolSelect();
    (_b = (_a = this.host).onConnectModeChanged) == null ? void 0 : _b.call(_a, true);
    this.host.scheduleRender();
    new import_obsidian24.Notice("\u5FEB\u901F\u8FDE\u7EBF\uFF1A\u5148\u70B9\u8D77\u70B9\uFF0C\u518D\u70B9\u7EC8\u70B9\uFF08Esc \u53D6\u6D88\uFF09\u3002", 2600);
  }
  cancelConnectMode() {
    var _a, _b;
    if (!this.connectModeActive && !this.connectModeStartId) return;
    this.connectModeActive = false;
    this.connectModeStartId = null;
    this.lastTap = null;
    this.activeTapStart = null;
    (_b = (_a = this.host).onConnectModeChanged) == null ? void 0 : _b.call(_a, false);
    this.host.scheduleRender();
  }
  handleConnectModeClick(screen2) {
    var _a, _b;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen2);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    let hit = null;
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const element = candidates[index];
      if (element.locked || isLineLikeShape(element)) continue;
      if (hitTestElement(element, world, tolerance)) {
        hit = element;
        break;
      }
    }
    if (!hit) {
      new import_obsidian24.Notice("\u5FEB\u901F\u8FDE\u7EBF\uFF1A\u8BF7\u70B9\u9009\u4E00\u4E2A\u56FE\u5F62\u6216\u5361\u7247\u3002", 2e3);
      return;
    }
    if (!this.connectModeStartId) {
      this.connectModeStartId = hit.id;
      this.host.selection.setSelected([hit.id]);
      this.host.scheduleRender();
      new import_obsidian24.Notice("\u5DF2\u9009\u8D77\u70B9\uFF0C\u8BF7\u70B9\u51FB\u7EC8\u70B9\uFF08Esc \u53D6\u6D88\uFF09\u3002", 2e3);
      return;
    }
    if (this.connectModeStartId === hit.id) {
      new import_obsidian24.Notice("\u8D77\u70B9\u5DF2\u9009\u4E2D\uFF0C\u8BF7\u70B9\u51FB\u53E6\u4E00\u4E2A\u5143\u7D20\u4F5C\u4E3A\u7EC8\u70B9\u3002", 1800);
      return;
    }
    const startId = this.connectModeStartId;
    this.connectModeStartId = null;
    const created = this.connectElementsWithArrow(startId, hit.id, "orthogonal");
    if (created) {
      this.connectModeActive = false;
      (_b = (_a = this.host).onConnectModeChanged) == null ? void 0 : _b.call(_a, false);
      new import_obsidian24.Notice("\u5DF2\u521B\u5EFA\u76F4\u89D2\u6298\u7EBF\u7BAD\u5934\u3002", 1800);
    }
  }
  setSelectedRouting(routing) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element) => element.type === "shape" && !element.locked && isLineLikeShape(element));
    if (!before.length) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const after = before.map((element) => ({ ...element, routing, updatedAt: now }));
    this.recordSelectionUpdate(before, after, "\u5207\u6362\u8FDE\u7EBF\u65B9\u5F0F");
  }
  setSelectedLineStyle(style) {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element) => element.type === "shape" && !element.locked);
    if (!before.length) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const after = before.map((element) => ({ ...element, lineStyle: style, updatedAt: now }));
    this.recordSelectionUpdate(before, after, "\u5207\u6362\u7EBF\u6761\u6837\u5F0F");
  }
  flipSelectedConnector() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element) => element.type === "shape" && !element.locked && isLineLikeShape(element));
    if (!before.length) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const after = before.map((element) => flipConnectorDirection(element, now));
    this.recordSelectionUpdate(before, after, "\u53CD\u8F6C\u8FDE\u7EBF\u65B9\u5411");
  }
  reorderSelectionLayer(direction) {
    if (!this.host.isEditingAllowed()) return;
    if (!this.host.selection.selectedIds.size) return;
    this.host.settleInputForCommand();
    const data = this.host.getData();
    const beforeIds = data.elements.map((element) => element.id);
    const afterIds = reorderElements(data.elements, this.host.selection.selectedIds, direction).map((element) => element.id);
    if (beforeIds.length === afterIds.length && beforeIds.every((id, index) => id === afterIds[index])) return;
    if (!this.host.submitEdit(new ReorderElementsCommand(beforeIds, afterIds))) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }
  quickAddConnectedNode(direction) {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return null;
    const selected = this.selectedElements();
    if (selected.length !== 1) return null;
    const source = selected[0];
    if (source.locked || !supportsQuickAddHandles(source)) return null;
    this.host.settleInputForCommand();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const plan = planQuickAdd(source, direction, now, () => makeId("shape"));
    if (!plan) return null;
    const startIndex = this.host.getData().elements.length;
    const command = new InsertElementsCommand([
      { index: startIndex, element: plan.node },
      { index: startIndex + 1, element: plan.connector }
    ], "\u5FEB\u6377\u5EF6\u4F38\u8282\u70B9");
    if (!this.host.submitEdit(command)) return null;
    this.host.selection.setSelected([plan.node.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    (_b = (_a = this.host).openTextEditor) == null ? void 0 : _b.call(_a, plan.node);
    return plan.node;
  }
  snapMovePoint(point, data) {
    var _a, _b, _c;
    const drag = this.host.selection.dragView;
    const start = this.host.selection.dragStart;
    const originals = this.host.selection.dragOriginalBounds();
    if (!drag || drag.kind !== "move" || !start || !originals) {
      this.alignmentGuides = [];
      return point;
    }
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const moving = {
      minX: originals.minX + dx,
      minY: originals.minY + dy,
      maxX: originals.maxX + dx,
      maxY: originals.maxY + dy
    };
    const threshold = 6 / data.camera.zoom;
    const queryBounds = (_c = (_b = (_a = this.host).getViewportBounds) == null ? void 0 : _b.call(_a)) != null ? _c : {
      minX: moving.minX - 600,
      minY: moving.minY - 600,
      maxX: moving.maxX + 600,
      maxY: moving.maxY + 600
    };
    const rawCandidates = this.host.spatialIndex.query(data.elements, queryBounds);
    const movingCx = (moving.minX + moving.maxX) / 2;
    const movingCy = (moving.minY + moving.maxY) / 2;
    const boxCandidates = rawCandidates.filter(
      (element) => element.type !== "stroke" && !isLineLikeShape(element) && !this.host.selection.selectedIds.has(element.id) && !this.draggingConnectedIds.has(element.id)
    );
    let candidates = boxCandidates;
    if (boxCandidates.length > 64) {
      candidates = boxCandidates.map((element) => {
        const cx = isBoxElement(element) ? element.x + element.width / 2 : movingCx;
        const cy = isBoxElement(element) ? element.y + element.height / 2 : movingCy;
        return { element, dist: Math.hypot(cx - movingCx, cy - movingCy) };
      }).sort((a, b) => a.dist - b.dist).slice(0, 64).map((entry) => entry.element);
    }
    const snap = computeAlignmentGuides(moving, candidates, this.host.selection.selectedIds, threshold);
    this.alignmentGuides = snap.guides;
    return { x: point.x + snap.dx, y: point.y + snap.dy };
  }
  rotateSelectedBy90() {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((el) => isBoxElement(el) && !el.locked && !isLineLikeShape(el));
    if (!before.length) return;
    const after = before.map((el) => isBoxElement(el) ? rotateBox(el, 90) : el);
    this.recordSelectionUpdate(before, after, "\u65CB\u8F6C 90\xB0");
  }
  editSelectedText() {
    var _a, _b;
    if (!this.host.isEditingAllowed()) return false;
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].locked) return false;
    const target = selected[0];
    if (target.type === "text" || target.type === "shape") {
      (_b = (_a = this.host).openTextEditor) == null ? void 0 : _b.call(_a, target);
      return true;
    }
    return false;
  }
  commitTextEdit(elementId, nextText) {
    if (!this.host.isEditingAllowed()) return;
    const target = this.host.getData().elements.find((el) => el.id === elementId);
    if (!target || target.locked) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (target.type === "text") {
      if (target.text === nextText) return;
      const updated = { ...target, text: nextText, updatedAt: now };
      this.recordSelectionUpdate([target], [updated], "\u7F16\u8F91\u6587\u5B57");
    } else if (target.type === "shape") {
      const normalized = nextText.trim() || void 0;
      if (target.label === normalized) return;
      const updated = { ...target, label: normalized, updatedAt: now };
      this.recordSelectionUpdate([target], [updated], "\u7F16\u8F91\u56FE\u5F62\u6807\u7B7E");
    }
  }
  async openSelectedNote() {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "note") return;
    const entry = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(entry instanceof import_obsidian24.TFile)) {
      new import_obsidian24.Notice("\u627E\u4E0D\u5230\u5173\u8054\u7684\u7B14\u8BB0\u6587\u4EF6\uFF0C\u53EF\u80FD\u5DF2\u88AB\u79FB\u52A8\u6216\u5220\u9664\u3002", 3200);
      return;
    }
    await this.host.app.workspace.getLeaf("tab").openFile(entry);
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
    new import_obsidian24.Notice(`\u5DF2\u7EC4\u5408 ${result.memberIds.length} \u4E2A\u5143\u7D20\u3002`, 2200);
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
    new import_obsidian24.Notice("\u5DF2\u53D6\u6D88\u7EC4\u5408\u3002", 2200);
  }
  async copySelectionAsImage() {
    await this.host.copySelectionAsImage();
  }
  resetSession() {
    this.draggingSelectionActive = false;
    this.draggingConnectedIds.clear();
    this.alignmentGuides = [];
    this.connectorDragOriginals.clear();
    this.connectModeActive = false;
    this.connectModeStartId = null;
    this.lastTap = null;
    this.activeTapStart = null;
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
var InfiniteBoardView = class extends import_obsidian25.FileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.recoveryOwnerId = makeId("view");
    this.uiEvents = new import_obsidian26.Component();
    this.data = {
      schemaVersion: SCHEMA_VERSION,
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
    this.paperMenuView = null;
    this.insertMenuView = null;
    this.shapeBarView = null;
    this.shapeBarCollapsed = false;
    this.quickAddView = null;
    this.orthoCache = null;
    this.elementLookupCache = null;
    this.shiftKeyPressed = false;
    this.textEditorOverlay = null;
    this.minimapView = null;
    this.brushPanelColorOnly = false;
    this.colorSources = /* @__PURE__ */ new Map();
    this.headerActionEls = [];
    this.frame = 0;
    this.presentationFrame = 0;
    this.presentationUntil = 0;
    this.currentStroke = null;
    this.useIosTouchEvents = import_obsidian25.Platform.isIosApp;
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
        return file instanceof import_obsidian25.TFile ? this.app.vault.getResourcePath(file) : null;
      },
      onImageReady: () => {
        this.invalidateSceneCache();
        this.scheduleRender();
      }
    });
    this.notePreviews = new NotePreviewCache(this.app, () => {
      this.invalidateSceneCache();
      this.scheduleRender();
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
    this.iosViewportResync = new IosViewportResyncController({
      getContentEl: () => {
        var _a;
        return (_a = this.contentEl) != null ? _a : null;
      },
      getInputFrame: () => this.inputFrame,
      isIosInput: () => this.useIosTouchEvents,
      isTextEditing: () => {
        var _a;
        return Boolean((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive());
      },
      onResizeCanvas: () => this.resizeCanvas(),
      onTrace: (event, details) => this.traceInput(event, details)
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
      getCanvasSize: () => {
        var _a, _b, _c, _d;
        return { width: (_b = (_a = this.canvas) == null ? void 0 : _a.clientWidth) != null ? _b : 0, height: (_d = (_c = this.canvas) == null ? void 0 : _c.clientHeight) != null ? _d : 0 };
      },
      getViewportBounds: () => this.canvas ? this.viewport.viewportBounds() : null,
      setToolSelect: () => this.setTool("select"),
      openTextEditor: (el) => this.openTextEditorFor(el),
      invalidateNotePreview: (path) => this.notePreviews.invalidate(path),
      isEditingAllowed: () => this.editingAllowed,
      isShiftPressed: () => this.shiftKeyPressed,
      setActiveInputPersistent: (value) => {
        this.activeInputPersistent = value;
      },
      screenToWorld: (point) => this.screenToWorld(point),
      settleInputForCommand: () => this.settleInputForCommand(),
      submitEdit: (cmd, alreadyApplied) => this.submitEdit(cmd, alreadyApplied),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleSave: () => this.scheduleSave(),
      scheduleRender: () => this.scheduleRender(),
      onConnectModeChanged: (active) => {
        var _a, _b;
        (_a = this.shapeBarView) == null ? void 0 : _a.setConnectModeActive(active);
        (_b = this.contentEl) == null ? void 0 : _b.classList.toggle("is-connect-mode", active);
      }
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
      rotate90: () => this.selectionActions.rotateSelectedBy90(),
      toggleImageEditMode: (mode) => this.selectionActions.toggleSelectedImageEditMode(mode),
      resetImageCrop: () => this.selectionActions.resetSelectedImageCrop(),
      toggleLock: () => this.selectionActions.toggleSelectionLock(),
      openImage: () => void this.selectionActions.openSelectedImage(),
      openNote: () => void this.selectionActions.openSelectedNote(),
      editText: () => this.selectionActions.editSelectedText(),
      connectArrow: () => {
        this.selectionActions.connectSelectedWithArrow();
      },
      deleteSelection: () => this.deleteSelection(),
      align: (alignment) => this.selectionActions.alignSelection(alignment),
      distribute: (direction) => this.selectionActions.distributeSelection(direction),
      gridArrange: () => this.selectionActions.gridArrangeSelection(),
      recolorSelection: (color2, target) => this.selectionActions.recolorSelection(color2, target),
      scaleStrokeSize: (factor) => this.selectionActions.scaleSelectionStrokeSize(factor),
      setFontSize: (size) => this.selectionActions.setSelectionFontSize(size),
      stepFontSize: (direction) => this.selectionActions.stepSelectionFontSize(direction),
      groupSelection: () => this.selectionActions.groupSelection(),
      ungroupSelection: () => this.selectionActions.ungroupSelection(),
      isSelectionGrouped: () => this.selectionActions.isSelectionGrouped(),
      copySelectionAsImage: () => void this.selectionActions.copySelectionAsImage(),
      isTextEditing: () => {
        var _a;
        return Boolean((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive());
      },
      isDragging: () => {
        var _a;
        const kind = (_a = this.selection.dragView) == null ? void 0 : _a.kind;
        return this.selectionActions.draggingSelectionActive || kind === "move" || kind === "resize" || kind === "rotate" || kind === "endpoint" || kind === "crop";
      },
      getTool: () => this.tool,
      getSelected: () => this.selectionActions.selectedElements(),
      getBounds: () => this.selection.bounds(this.data.elements),
      getCamera: () => this.data.camera,
      getCanvasSize: () => ({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }),
      getEditMode: () => this.selection.editMode,
      setImageEditMode: (mode) => this.selection.setImageEditMode(mode),
      setRouting: (routing) => this.selectionActions.setSelectedRouting(routing),
      setLineStyle: (style) => this.selectionActions.setSelectedLineStyle(style),
      flipConnector: () => this.selectionActions.flipSelectedConnector(),
      reorderLayer: (direction) => this.selectionActions.reorderSelectionLayer(direction)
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
      getNotePreview: (path) => this.notePreviews.get(path),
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
      if (file instanceof import_obsidian25.TFile) {
        void this.syncController.onExternalModify(file);
        this.boardAssets.onVaultFile(file.path, this.data.elements);
        if (file.extension === "md") {
          this.notePreviews.invalidate(file.path);
          if (this.data.elements.some((el) => el.type === "note" && el.path === file.path)) {
            this.invalidateSceneCache();
            this.scheduleRender();
          }
        }
      }
    }));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof import_obsidian25.TFile) this.boardAssets.onVaultFile(file.path, this.data.elements);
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
    var _a, _b, _c, _d, _e, _f, _g;
    this.uiEvents.unload();
    this.toolControllers.reset();
    this.cancelImageImports();
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    (_a = this.textEditorOverlay) == null ? void 0 : _a.dispose();
    this.textEditorOverlay = null;
    (_b = this.insertMenuView) == null ? void 0 : _b.dispose();
    this.insertMenuView = null;
    this.notePreviews.clear();
    (_c = this.minimapView) == null ? void 0 : _c.dispose();
    this.viewport.reset(true);
    this.selectionActions.resetSession();
    this.orthoCache = null;
    this.elementLookupCache = null;
    (_d = this.shapeBarView) == null ? void 0 : _d.setConnectModeActive(false);
    (_e = this.contentEl) == null ? void 0 : _e.classList.remove("is-connect-mode");
    (_f = this.quickAddView) == null ? void 0 : _f.update();
    for (const frame of [this.frame, this.presentationFrame]) {
      if (frame) window.cancelAnimationFrame(frame);
    }
    this.frame = this.presentationFrame = 0;
    this.presentationUntil = 0;
    (_g = this.resizeObserver) == null ? void 0 : _g.disconnect();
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
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l;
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
        new import_obsidian25.Notice("\u5C1A\u672A\u5B89\u5168\u4FDD\u5B58\uFF0C\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u4FDD\u7559\u5728\u63D2\u4EF6\u5185\u5B58\u3002\u82E5\u6807\u7B7E\u5DF2\u5173\u95ED\uFF0C\u8BF7\u8FD0\u884C\u201C\u6062\u590D\u672C\u6B21\u4F1A\u8BDD\u672A\u4FDD\u5B58\u753B\u677F\u201D\u3002\u8BF7\u52FF\u9000\u51FA Obsidian \u6216\u505C\u7528\u63D2\u4EF6\u3002", 15e3);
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
    (_d = this.paperMenuView) == null ? void 0 : _d.dispose();
    this.paperMenuView = null;
    (_e = this.insertMenuView) == null ? void 0 : _e.dispose();
    this.insertMenuView = null;
    (_f = this.textEditorOverlay) == null ? void 0 : _f.commitAndClose();
    (_g = this.textEditorOverlay) == null ? void 0 : _g.dispose();
    this.textEditorOverlay = null;
    this.notePreviews.clear();
    (_h = this.minimapView) == null ? void 0 : _h.dispose();
    this.minimapView = null;
    this.syncController.clearTimers();
    this.syncController.boardTitleEl = null;
    this.syncController.damagedRawContent = null;
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.viewport.reset(false);
    this.iosViewportResync.dispose();
    this.selectionActions.resetSession();
    this.orthoCache = null;
    this.elementLookupCache = null;
    (_i = this.shapeBarView) == null ? void 0 : _i.setConnectModeActive(false);
    (_j = this.contentEl) == null ? void 0 : _j.classList.remove("is-connect-mode");
    (_k = this.quickAddView) == null ? void 0 : _k.update();
    (_l = this.resizeObserver) == null ? void 0 : _l.disconnect();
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
        var _a, _b, _c, _d, _e, _f, _g, _h, _i;
        (_a = this.toolbarUi) == null ? void 0 : _a.dispose();
        (_b = this.brushPanelView) == null ? void 0 : _b.dispose();
        (_c = this.boardMenuView) == null ? void 0 : _c.dispose();
        (_d = this.paperMenuView) == null ? void 0 : _d.dispose();
        (_e = this.insertMenuView) == null ? void 0 : _e.dispose();
        (_f = this.textEditorOverlay) == null ? void 0 : _f.dispose();
        this.iosViewportResync.dispose();
        (_g = this.minimapView) == null ? void 0 : _g.dispose();
        (_h = this.shapeBarView) == null ? void 0 : _h.dispose();
        (_i = this.quickAddView) == null ? void 0 : _i.dispose();
      },
      toggleBoardMenu: () => this.toggleBoardMenu(),
      hideBoardMenu: () => this.hideBoardMenu(),
      togglePaperMenu: () => this.togglePaperMenu(),
      hidePaperMenu: () => this.hidePaperMenu(),
      toggleInsertMenu: () => this.toggleInsertMenu(),
      hideInsertMenu: () => this.hideInsertMenu(),
      toggleShapeBar: () => this.toggleShapeBar(),
      hideShapeBar: () => this.hideShapeBar(),
      toggleShapeBarCollapsed: () => this.toggleShapeBarCollapsed(),
      cycleShapeBarDock: () => this.cycleShapeBarDock(),
      toggleConnectMode: () => this.toggleConnectMode(),
      insertText: (variant) => {
        this.selectionActions.insertTextBox(variant, true);
      },
      openNotePicker: () => this.openNotePicker(),
      insertShape: (kind) => {
        this.selectionActions.insertShape(kind);
      },
      isTextEditing: () => {
        var _a;
        return Boolean((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive());
      },
      commitTextEditor: (clearSelection) => this.commitTextEditor(clearSelection),
      onCanvasDoubleClick: (event) => this.onCanvasDoubleClick(event),
      handleTabletFingerTap: (screen2, isDoubleTap) => {
        if (isDoubleTap) this.selectionActions.handleDoubleTapAt(screen2);
        else this.selectionActions.handleSingleTapAt(screen2);
      },
      handleHandDoubleTap: (screen2) => {
        this.selectionActions.handleDoubleTapAt(screen2);
      },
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
      createNewBoard: () => {
        var _a, _b, _c, _d;
        void ((_d = (_c = this.plugin).createBoard) == null ? void 0 : _d.call(_c, (_b = (_a = this.file) == null ? void 0 : _a.parent) == null ? void 0 : _b.path));
      },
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
    this.minimapView.attachToggleButton(refs.minimapToggleBtn);
    this.syncController.statusEl = refs.statusEl;
    this.diagnosticsEl = refs.diagnosticsEl;
    this.buildDiagnosticsPanel();
    this.brushPanel = refs.brushPanel;
    this.brushPanelView = refs.brushPanelView;
    this.boardMenuEl = refs.boardMenuEl;
    this.boardMenuView = refs.boardMenuView;
    this.paperMenuEl = refs.paperMenuEl;
    this.paperMenuView = refs.paperMenuView;
    this.insertMenuEl = refs.insertMenuEl;
    this.insertMenuView = refs.insertMenuView;
    this.shapeBarEl = refs.shapeBarEl;
    this.shapeBarView = refs.shapeBarView;
    this.shapeBarView.setDock(this.plugin.settings.shapeBarDock);
    this.shapeBarView.setCollapsed(this.shapeBarCollapsed);
    this.quickAddView = new QuickAddHandlesView(this.contentEl, {
      getCamera: () => this.data.camera,
      getTargetBounds: () => this.quickAddTargetBounds(),
      isCameraInteracting: () => this.viewport.cameraInteracting,
      quickAdd: (direction) => {
        this.selectionActions.quickAddConnectedNode(direction);
      }
    });
    this.quickAddView.build();
    this.uiEvents.registerDomEvent(window, "keydown", (event) => {
      if (event.key === "Shift") this.shiftKeyPressed = true;
    });
    this.uiEvents.registerDomEvent(window, "keyup", (event) => {
      if (event.key === "Shift") this.shiftKeyPressed = false;
    });
    this.uiEvents.registerDomEvent(window, "blur", () => {
      this.shiftKeyPressed = false;
    });
    this.textEditorOverlay = new TextEditorOverlay(this.contentEl, {
      onCommit: (id, nextText) => {
        this.selectionActions.commitTextEdit(id, nextText);
        this.invalidateSceneCache();
        this.scheduleRender();
        this.iosViewportResync.schedulePostEditResync();
      },
      onCancel: () => {
        this.invalidateSceneCache();
        this.scheduleRender();
        this.iosViewportResync.schedulePostEditResync();
      },
      onChange: () => {
        this.invalidateSceneCache();
        this.scheduleRender();
      }
    });
    this.buildSelectionToolbar();
    this.imageInput = refs.imageInput;
    this.buildCanvasPasteMenu();
    this.canvas = refs.canvas;
    this.context = refs.context;
    this.registerInputWindowEvents();
    this.resizeObserver = refs.resizeObserver;
    this.syncCanvasSurfaceTheme();
    this.setTool(this.tool, false);
    this.resizeCanvas();
    this.viewport.scheduleResizePersistenceReady();
    this.setSaveState(this.canSave ? this.dirty ? "unsaved" : "saved" : "error");
    this.updateDiagnostics();
    this.syncHeaderActionStates();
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
      isTextEditing: () => {
        var _a;
        return Boolean((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive());
      },
      commitTextEditor: (clearSelection) => this.commitTextEditor(clearSelection),
      onViewportGeometryChanged: () => this.iosViewportResync.onVisualViewportChange(),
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
    new import_obsidian25.Notice(`iPad \u8F93\u5165\u5DF2\u5207\u6362\u4E3A ${this.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : "\u539F\u751F Touch\uFF08\u65E7\uFF09"}\u3002`, 3e3);
  }
  isCanvasInputEvent(event) {
    var _a;
    if (!((_a = this.canvas) == null ? void 0 : _a.isConnected)) return false;
    return event.composedPath().includes(this.canvas);
  }
  setTool(tool, persist = true) {
    var _a, _b;
    const previousTool = this.tool;
    const transition = planToolTransition(previousTool, tool, this.drawingPointer !== null, this.activeInputPersistent);
    if (transition.finishActiveInput) {
      if (transition.cancelActiveSelection) this.cancelSelection();
      this.finishActiveInput(transition.persistFinishedInput);
    }
    if (transition.clearSelection) {
      (_a = this.textEditorOverlay) == null ? void 0 : _a.commitAndClose();
      if (this.selection.selectedIds.size > 0 || this.selection.activePointerId !== null) {
        this.cancelSelection();
        this.selection.clear();
      }
    }
    if (transition.clearEraserPreview) this.eraserPreview = null;
    this.tool = tool;
    if (previousTool !== tool) {
      this.brushPanelColorOnly = false;
      if (this.brushPanel) this.brushPanel.hidden = true;
      (_b = this.brushPanelView) == null ? void 0 : _b.dispose();
    }
    this.toolControllers.activate(tool);
    this.updateToolButtons();
    if (this.canvas) this.canvas.dataset.tool = tool;
    if (persist) {
      this.plugin.settings.activeTool = tool;
      void this.plugin.saveSettings();
    }
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    if (previousTool !== tool || transition.clearSelection || transition.clearEraserPreview || transition.finishActiveInput) {
      this.scheduleRender();
    }
  }
  updateToolButtons() {
    var _a;
    const darkCanvas = isDarkPaper(this.plugin.settings.paper);
    this.toolbar.querySelectorAll("[data-tool]").forEach((element) => {
      const buttonTool = element.dataset.tool;
      const active = buttonTool === this.tool;
      element.toggleClass("is-active", active);
      element.setAttribute("aria-pressed", active ? "true" : "false");
      if (isColorTool(buttonTool)) {
        const config = buttonTool === "laser" ? this.plugin.settings.laser : this.plugin.settings.brushes[buttonTool];
        const displayInk = darkCanvas && isNearBlackNeutral(config.color) ? "#f2f2f7" : config.color;
        element.style.setProperty("--infinite-board-ink", displayInk);
      }
    });
    const colorConfig = this.activeColorConfig();
    const source = isColorTool(this.tool) && colorConfig ? this.colorSource(this.tool, colorConfig.color) : null;
    this.palette.toggleClass("is-disabled", !colorConfig);
    this.palette.querySelectorAll("[data-color]").forEach((button) => {
      var _a2;
      const swatchColor = (_a2 = button.dataset.color) != null ? _a2 : "";
      const active = source === "preset" && swatchColor.toLowerCase() === (colorConfig == null ? void 0 : colorConfig.color.toLowerCase());
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = !colorConfig;
      if (darkCanvas && isNearBlackNeutral(swatchColor)) {
        button.setAttribute("data-adaptive-ink", "true");
      } else {
        button.removeAttribute("data-adaptive-ink");
      }
    });
    const more = this.palette.querySelector(".infinite-board-more-colors");
    if (more) {
      const active = source === "more";
      more.toggleClass("is-active", active);
      more.setAttribute("aria-pressed", active ? "true" : "false");
      more.setAttribute("aria-expanded", !this.brushPanel.hidden && this.brushPanelColorOnly ? "true" : "false");
      more.disabled = !colorConfig;
      const customColor = (_a = colorConfig == null ? void 0 : colorConfig.color) != null ? _a : "#202022";
      more.style.setProperty("--infinite-board-custom-color", darkCanvas && isNearBlackNeutral(customColor) ? "#f2f2f7" : customColor);
    }
  }
  toggleBoardMenu() {
    var _a, _b;
    if (!this.boardMenuEl) return;
    if (!this.boardMenuEl.hidden) {
      this.hideBoardMenu();
      return;
    }
    this.hidePaperMenu();
    this.hideInsertMenu();
    this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    this.updateToolButtons();
    this.boardMenuEl.hidden = false;
    (_b = this.boardMenuView) == null ? void 0 : _b.render();
    this.syncHeaderActionStates();
  }
  hideBoardMenu() {
    var _a;
    if (!this.boardMenuEl || this.boardMenuEl.hidden) return;
    this.boardMenuEl.hidden = true;
    (_a = this.boardMenuView) == null ? void 0 : _a.dispose();
    this.syncHeaderActionStates();
  }
  togglePaperMenu() {
    var _a, _b;
    if (!this.paperMenuEl) return;
    if (!this.paperMenuEl.hidden) {
      this.hidePaperMenu();
      return;
    }
    this.hideBoardMenu();
    this.hideInsertMenu();
    if (this.brushPanel) this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    this.updateToolButtons();
    this.paperMenuEl.hidden = false;
    (_b = this.paperMenuView) == null ? void 0 : _b.render();
    this.syncHeaderActionStates();
  }
  hidePaperMenu() {
    var _a;
    if (!this.paperMenuEl || this.paperMenuEl.hidden) return;
    this.paperMenuEl.hidden = true;
    (_a = this.paperMenuView) == null ? void 0 : _a.dispose();
    this.syncHeaderActionStates();
  }
  toggleInsertMenu() {
    var _a, _b;
    if (!this.insertMenuEl) return;
    if (!this.insertMenuEl.hidden) {
      this.hideInsertMenu();
      return;
    }
    this.hideBoardMenu();
    this.hidePaperMenu();
    if (this.brushPanel) this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    this.updateToolButtons();
    this.insertMenuEl.hidden = false;
    (_b = this.insertMenuView) == null ? void 0 : _b.render();
    this.syncHeaderActionStates();
  }
  hideInsertMenu() {
    var _a;
    if (!this.insertMenuEl || this.insertMenuEl.hidden) return;
    this.insertMenuEl.hidden = true;
    (_a = this.insertMenuView) == null ? void 0 : _a.dispose();
    this.syncHeaderActionStates();
  }
  insertTextBox() {
    this.selectionActions.insertTextBox("text", true);
  }
  insertStickyNote() {
    this.selectionActions.insertTextBox("sticky", true);
  }
  openNotePicker() {
    if (!this.editingAllowed) return;
    new InsertNoteCardModal(this.app, (file) => {
      this.selectionActions.insertNoteCard(file);
    }).open();
  }
  insertShape(kind) {
    this.selectionActions.insertShape(kind);
  }
  openTextEditorFor(element) {
    var _a;
    if (!this.textEditorOverlay || element.locked) return;
    this.hideInsertMenu();
    this.hidePaperMenu();
    this.hideBoardMenu();
    if (this.brushPanel && !this.brushPanel.hidden) {
      this.brushPanel.hidden = true;
      this.brushPanelColorOnly = false;
      (_a = this.brushPanelView) == null ? void 0 : _a.dispose();
    }
    const anchor = element.type === "shape" && isLineLikeShape(element) ? (() => {
      const pts = this.orthoPointsFor(element);
      return pts && pts.length >= 2 ? polylineMidpoint(pts) : null;
    })() : null;
    this.textEditorOverlay.open(element, this.data.camera, anchor, isDarkPaper(this.plugin.settings.paper));
  }
  commitTextEditor(clearSelection = false) {
    var _a;
    if (!((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive())) return;
    this.textEditorOverlay.commitAndClose();
    if (clearSelection && this.selection.selectedIds.size > 0) {
      this.selection.clear();
      this.invalidateSceneCache();
      this.scheduleRender();
    }
  }
  onCanvasDoubleClick(event) {
    var _a, _b;
    if (!this.editingAllowed) return;
    if ((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive()) return;
    const world = this.screenToWorld(this.eventPoint(event));
    const tolerance = 10 / this.data.camera.zoom;
    const candidates = this.spatialIndex.query(this.data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (((_b = this.textEditorOverlay) == null ? void 0 : _b.activeElementId()) === el.id) continue;
      const poly = el.type === "shape" && el.routing === "orthogonal" ? this.orthoPointsFor(el) : null;
      if (!hitTestElement(el, world, tolerance, poly)) continue;
      if (el.type === "note") {
        this.selection.setSelected([el.id]);
        this.setTool("select");
        void this.selectionActions.openSelectedNote();
        return;
      }
      if ((el.type === "text" || el.type === "shape") && !el.locked) {
        this.selection.setSelected([el.id]);
        this.setTool("select");
        this.openTextEditorFor(el);
        return;
      }
    }
  }
  elementLookup() {
    if (!this.elementLookupCache) {
      const map = /* @__PURE__ */ new Map();
      for (const el of this.data.elements) map.set(el.id, el);
      this.elementLookupCache = map;
    }
    return this.elementLookupCache;
  }
  orthoPointsFor(shape) {
    var _a;
    if (shape.routing !== "orthogonal" || !shape.startElementId || !shape.endElementId) return null;
    if (this.selectionActions.draggingSelectionActive && this.selectionActions.draggingConnectedIds.has(shape.id)) {
      const lookup = this.elementLookup();
      const startEl = lookup.get(shape.startElementId);
      const endEl = lookup.get(shape.endElementId);
      return startEl && endEl ? computeOrthogonalConnectorPoints(startEl, endEl) : null;
    }
    if (!this.orthoCache) this.orthoCache = orthogonalConnectorPolylines(this.data.elements);
    return (_a = this.orthoCache.get(shape.id)) != null ? _a : null;
  }
  quickAddTargetBounds() {
    var _a;
    if (this.tool !== "select") return null;
    if ((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive()) return null;
    if (this.selectionActions.draggingSelectionActive) return null;
    if (this.selection.dragView !== null) return null;
    if (this.selection.editMode !== null) return null;
    const selected = this.selectionActions.selectedElements();
    if (selected.length !== 1) return null;
    const element = selected[0];
    if (element.locked || !supportsQuickAddHandles(element)) return null;
    return elementBounds(element);
  }
  toggleShapeBar() {
    if (!this.shapeBarEl) return;
    if (!this.shapeBarEl.hidden) {
      this.hideShapeBar();
      return;
    }
    this.hideInsertMenu();
    this.hidePaperMenu();
    this.hideBoardMenu();
    this.shapeBarEl.hidden = false;
    this.syncHeaderActionStates();
    this.scheduleRender();
  }
  hideShapeBar() {
    if (!this.shapeBarEl || this.shapeBarEl.hidden) return;
    this.shapeBarEl.hidden = true;
    this.selectionActions.cancelConnectMode();
    this.syncHeaderActionStates();
    this.scheduleRender();
  }
  toggleShapeBarCollapsed() {
    var _a;
    this.shapeBarCollapsed = !this.shapeBarCollapsed;
    (_a = this.shapeBarView) == null ? void 0 : _a.setCollapsed(this.shapeBarCollapsed);
  }
  cycleShapeBarDock() {
    var _a;
    const order = ["left", "top", "right"];
    const current = this.plugin.settings.shapeBarDock;
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.plugin.settings.shapeBarDock = next;
    (_a = this.shapeBarView) == null ? void 0 : _a.setDock(next);
    void this.plugin.saveSettings();
  }
  toggleConnectMode() {
    if (this.selectionActions.connectModeActive) this.selectionActions.cancelConnectMode();
    else this.selectionActions.startConnectMode();
  }
  syncHeaderActionStates() {
    const stateMap = {
      "\u56FE\u5F62\u5DE5\u5177\u6761": Boolean(this.shapeBarEl && !this.shapeBarEl.hidden),
      "\u7EB8\u5F20\u4E0E\u80CC\u666F": Boolean(this.paperMenuEl && !this.paperMenuEl.hidden),
      "\u63D2\u5165\u5143\u7D20": Boolean(this.insertMenuEl && !this.insertMenuEl.hidden),
      "\u753B\u677F\u8BBE\u7F6E": Boolean(this.boardMenuEl && !this.boardMenuEl.hidden)
    };
    for (const button of this.headerActionEls) {
      const label = button.getAttribute("aria-label") || button.getAttribute("title") || "";
      if (!(label in stateMap)) continue;
      const active = stateMap[label];
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }
  syncCanvasSurfaceTheme() {
    var _a, _b, _c, _d;
    const bg = paperBackgroundColor(this.plugin.settings.paper);
    const dark = isDarkPaper(this.plugin.settings.paper);
    (_a = this.contentEl) == null ? void 0 : _a.toggleClass("is-dark-canvas", dark);
    (_b = this.contentEl) == null ? void 0 : _b.style.setProperty("--infinite-board-canvas-bg", bg);
    if (this.inputFrame) {
      this.inputFrame.style.setProperty("--infinite-board-canvas-bg", bg);
      const frameDoc = this.inputFrame.contentDocument;
      (_c = frameDoc == null ? void 0 : frameDoc.documentElement) == null ? void 0 : _c.style.setProperty("--infinite-board-canvas-bg", bg);
      (_d = frameDoc == null ? void 0 : frameDoc.body) == null ? void 0 : _d.style.setProperty("--infinite-board-canvas-bg", bg);
    }
  }
  toggleBrushPanel(colorOnly = false) {
    var _a;
    if (!isConfigurableTool(this.tool)) this.setTool("pen");
    const closeExisting = !this.brushPanel.hidden && this.brushPanelColorOnly === colorOnly;
    if (!closeExisting) {
      this.hideBoardMenu();
      this.hidePaperMenu();
    }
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
    var _a, _b, _c;
    this.syncCanvasSurfaceTheme();
    if (this.paperMenuEl && !this.paperMenuEl.hidden) (_a = this.paperMenuView) == null ? void 0 : _a.render();
    if (this.toolbar && this.palette) this.updateToolButtons();
    (_b = this.minimapView) == null ? void 0 : _b.drawNow();
    if ((_c = this.textEditorOverlay) == null ? void 0 : _c.isActive()) {
      this.textEditorOverlay.reposition(this.data.camera, void 0, isDarkPaper(this.plugin.settings.paper));
    }
    this.invalidateSceneCache();
    this.scheduleRender();
  }
  invalidateSceneCache() {
    this.orthoCache = null;
    this.elementLookupCache = null;
    this.sceneRenderer.invalidate();
  }
  rebuildSpatialIndex() {
    this.orthoCache = null;
    this.elementLookupCache = null;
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
    var _a, _b, _c;
    const dragSet = this.selectionActions.draggingSelectionActive ? this.selection.selectedIds : null;
    const connectedDragIds = this.selectionActions.draggingSelectionActive && this.selectionActions.draggingConnectedIds.size > 0 ? this.selectionActions.draggingConnectedIds : null;
    const paper = this.plugin.settings.paper;
    const darkCanvas = isDarkPaper(paper);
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
        var _a2, _b2, _c2;
        const editingId = (_b2 = (_a2 = this.textEditorOverlay) == null ? void 0 : _a2.activeElementId()) != null ? _b2 : null;
        for (const element of this.visibleElements()) {
          if (element.id === ((_c2 = this.currentStroke) == null ? void 0 : _c2.id)) continue;
          if (dragSet == null ? void 0 : dragSet.has(element.id)) continue;
          if (connectedDragIds == null ? void 0 : connectedDragIds.has(element.id)) continue;
          visitElement(element, {
            image: (image) => this.drawImage(context, image),
            stroke: (stroke) => this.drawStroke(context, stroke, darkCanvas),
            text: (text) => drawTextElement(context, text, editingId === text.id, darkCanvas),
            note: (note) => this.drawNoteCard(context, note, darkCanvas),
            shape: (shape) => drawShapeElement(context, shape, editingId === shape.id, this.orthoPointsFor(shape), darkCanvas)
          });
        }
      },
      drawDynamicWorld: (context) => {
        var _a2, _b2;
        const editingId = (_b2 = (_a2 = this.textEditorOverlay) == null ? void 0 : _a2.activeElementId()) != null ? _b2 : null;
        if (dragSet) {
          for (const element of this.selectionActions.selectedElements()) {
            visitElement(element, {
              image: (image) => this.drawImage(context, image),
              stroke: (stroke) => this.drawStroke(context, stroke, darkCanvas),
              text: (text) => drawTextElement(context, text, editingId === text.id, darkCanvas),
              note: (note) => this.drawNoteCard(context, note, darkCanvas),
              shape: (shape) => drawShapeElement(context, shape, editingId === shape.id, this.orthoPointsFor(shape), darkCanvas)
            });
          }
        }
        if (connectedDragIds) {
          const lookup = this.elementLookup();
          for (const id of connectedDragIds) {
            if (dragSet == null ? void 0 : dragSet.has(id)) continue;
            const element = lookup.get(id);
            if (!element || element.type !== "shape") continue;
            drawShapeElement(context, element, editingId === element.id, this.orthoPointsFor(element), darkCanvas);
          }
        }
        if (this.currentStroke) {
          this.drawStroke(context, this.currentStroke, darkCanvas);
          this.observeHoldToShape(this.currentStroke);
        }
        this.toolControllers.renderOverlays(context);
        this.drawEraserPreview(context);
        this.drawSelection(context);
      }
    });
    if ((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive()) this.textEditorOverlay.reposition(this.data.camera, void 0, darkCanvas);
    if (!this.currentStroke) {
      this.selectionToolbarView.update();
      (_b = this.quickAddView) == null ? void 0 : _b.update();
      this.updateZoomPill();
      (_c = this.minimapView) == null ? void 0 : _c.scheduleUpdate();
    }
  }
  visibleElements() {
    const includeIds = new Set(this.selection.selectedIds);
    if (this.currentStroke) includeIds.add(this.currentStroke.id);
    const visible = this.spatialIndex.query(this.data.elements, this.viewport.viewportBounds(), includeIds);
    this.boardAssets.updateVisible(visible);
    return visible;
  }
  drawStroke(ctx, stroke, darkCanvas = isDarkPaper(this.plugin.settings.paper)) {
    var _a;
    const isComplete = ((_a = this.currentStroke) == null ? void 0 : _a.id) !== stroke.id;
    const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
    const brush2 = resolveBrushForStroke(adapted, this.plugin.settings);
    const count = isCalligraphyBrush(brush2) ? drawCalligraphyStroke(
      ctx,
      adapted,
      brush2,
      isComplete,
      this.strokePathCache,
      isComplete ? null : this.activeStrokeCache
    ) : drawStrokeElement(
      ctx,
      adapted,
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
  drawNoteCard(ctx, item, darkCanvas = isDarkPaper(this.plugin.settings.paper)) {
    const preview = this.notePreviews.ensure(item.path);
    drawNoteCardElement(ctx, item, preview, darkCanvas);
  }
  drawEraserPreview(ctx) {
    if (this.tool !== "eraser" || !this.eraserPreview) return;
    drawEraserPreviewOverlay(ctx, this.eraserPreview, this.plugin.settings.eraser.size, this.data.camera.zoom);
  }
  drawSelection(ctx) {
    var _a, _b;
    if (this.tool !== "select") return;
    const selected = this.selectionActions.selectedElements();
    const selectedOrtho = selected.length === 1 && selected[0].type === "shape" && selected[0].routing === "orthogonal" ? this.orthoPointsFor(selected[0]) : null;
    const connectStartId = this.selectionActions.connectStartId;
    const connectStartEl = connectStartId ? this.elementLookup().get(connectStartId) : void 0;
    const connectStartBounds = connectStartEl ? elementBounds(connectStartEl) : null;
    const attachTargetId = this.selection.endpointAttachTargetId;
    const attachTargetEl = attachTargetId ? this.elementLookup().get(attachTargetId) : void 0;
    const attachTargetBounds = attachTargetEl ? elementBounds(attachTargetEl) : null;
    drawSelectionOverlay(
      ctx,
      selected,
      this.selection.bounds(this.data.elements),
      this.selection.editMode,
      this.selection.dragView,
      this.data.camera.zoom,
      (_b = (_a = this.textEditorOverlay) == null ? void 0 : _a.activeElementId()) != null ? _b : null,
      this.selectionActions.alignmentGuides,
      selectedOrtho,
      connectStartBounds,
      this.selection.dragHud,
      attachTargetBounds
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
    var _a;
    (_a = this.textEditorOverlay) == null ? void 0 : _a.commitAndClose();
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
  observeHoldToShape(stroke) {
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
  appendStrokeSamples(samples) {
    var _a;
    const stroke = this.currentStroke;
    if (!stroke || this.holdShapeScheduler.isSnapped(stroke.id)) return;
    let appended = false;
    const minStep = Math.max(0.05, Math.min(0.45, 0.24 / Math.max(0.25, this.data.camera.zoom)));
    for (const sample of samples) {
      const world = this.screenToWorld(this.eventPoint(sample));
      const previous = stroke.points[stroke.points.length - 1];
      if (!previous || Math.hypot(world.x - previous.x, world.y - previous.y) > minStep) {
        stroke.points.push(this.makePoint(world, sample, (_a = previous == null ? void 0 : previous.pressure) != null ? _a : 0.25));
        appended = true;
      }
    }
    if (appended) this.observeHoldToShape(stroke);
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
    var _a, _b, _c;
    const nextBrush = {
      kind: preset.kind,
      color: preset.color,
      size: preset.size,
      opacity: preset.opacity,
      pressure: preset.pressure
    };
    if (preset.kind !== "highlighter") {
      nextBrush.inkEngine = (_a = preset.inkEngine) != null ? _a : "calligraphy";
      nextBrush.stabilization = (_b = preset.stabilization) != null ? _b : preset.kind === "pen" ? 0.38 : 0.48;
      nextBrush.taper = (_c = preset.taper) != null ? _c : preset.kind === "pen" ? 0.65 : 0.15;
    }
    this.plugin.settings.brushes[preset.kind] = nextBrush;
    this.colorSources.set(preset.kind, inferredColorSource(preset.color));
    this.setTool(preset.kind, true);
    this.updateToolButtons();
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    void this.plugin.saveSettings();
    this.scheduleRender();
  }
  onKeyDown(event) {
    handleBoardKeyDown(event, {
      isTextEditing: () => {
        var _a;
        return Boolean((_a = this.textEditorOverlay) == null ? void 0 : _a.isActive());
      },
      isInsertMenuOpen: () => Boolean(this.insertMenuEl && !this.insertMenuEl.hidden),
      hideInsertMenu: () => this.hideInsertMenu(),
      isShapeBarOpen: () => Boolean(this.shapeBarEl && !this.shapeBarEl.hidden),
      hideShapeBar: () => this.hideShapeBar(),
      isConnectModeActive: () => this.selectionActions.connectModeActive,
      cancelConnectMode: () => this.selectionActions.cancelConnectMode(),
      quickAddRight: () => this.selectionActions.quickAddConnectedNode("right") !== null,
      editSelectedText: () => this.selectionActions.editSelectedText(),
      stepSelectionFontSize: (direction) => this.selectionActions.stepSelectionFontSize(direction),
      hasSelection: () => this.selection.selectedIds.size > 0,
      hasClipboard: () => this.elementClipboard.length > 0,
      isBoardMenuOpen: () => Boolean(this.boardMenuEl && !this.boardMenuEl.hidden),
      hideBoardMenu: () => this.hideBoardMenu(),
      isPaperMenuOpen: () => Boolean(this.paperMenuEl && !this.paperMenuEl.hidden),
      hidePaperMenu: () => this.hidePaperMenu(),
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
      new import_obsidian25.Notice("\u5DF2\u6536\u5230\u5916\u90E8\u6587\u4EF6\uFF0C\u4F46\u7CFB\u7EDF\u672A\u63D0\u4F9B\u53EF\u5BFC\u5165\u7684\u56FE\u7247\u6570\u636E\u3002\u8BF7\u4F7F\u7528\u201C\u63D2\u5165\u56FE\u7247\u201D\u6216\u957F\u6309\u7C98\u8D34\u3002", 5e3);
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
var InfiniteBoardPlugin = class extends import_obsidian27.Plugin {
  constructor() {
    super(...arguments);
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.unsavedRecovery = new UnsavedBoardRecovery();
    this.saveSettingsTimer = 0;
    this.pendingSettingsSave = null;
    this.resolvePendingSettingsSave = null;
    this.welcomeService = new WelcomeGuideService(
      this.app,
      VIEW_TYPE,
      () => this.settings,
      () => this.saveSettings()
    );
  }
  async onload() {
    if (!runtimeMatchesManifest(this.manifest.version)) {
      new import_obsidian27.Notice(`Infinite Board \u6587\u4EF6\u5C1A\u672A\u540C\u6B65\u5B8C\u6574\uFF1A\u8FD0\u884C\u65F6\u4EE3\u7801 ${RUNTIME_VERSION}\uFF0C\u6E05\u5355 ${this.manifest.version}\u3002\u8BF7\u7B49\u5F85 Obsidian Sync \u5B8C\u6210\u540E\u5F7B\u5E95\u9000\u51FA\u5E76\u91CD\u65B0\u6253\u5F00 Obsidian\u3002`, 12e3);
    }
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new InfiniteBoardView(leaf, this));
    this.registerExtensions([BOARD_EXTENSION2], VIEW_TYPE);
    const syncMobileFocus = (leaf) => {
      const active = import_obsidian27.Platform.isPhone && (leaf == null ? void 0 : leaf.view.getViewType()) === VIEW_TYPE;
      document.body.classList.toggle("infinite-board-mobile-focus", active);
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", syncMobileFocus));
    this.registerEvent(this.app.workspace.on("css-change", () => this.refreshOpenViews()));
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file instanceof import_obsidian27.TFolder) {
        menu.addItem((item) => {
          item.setTitle("\u65B0\u5EFA\u65E0\u9650\u753B\u5E03").setIcon("pen-tool").onClick(() => void this.createBoard(file.path));
        });
      } else if (file instanceof import_obsidian27.TFile) {
        menu.addItem((item) => {
          item.setTitle("\u5728\u6B64\u6587\u4EF6\u5939\u65B0\u5EFA\u65E0\u9650\u753B\u5E03").setIcon("pen-tool").onClick(() => {
            var _a, _b;
            return void this.createBoard((_b = (_a = file.parent) == null ? void 0 : _a.path) != null ? _b : "");
          });
        });
      }
    }));
    this.app.workspace.onLayoutReady(() => syncMobileFocus(this.app.workspace.activeLeaf));
    this.addRibbonIcon("pen-tool", "\u65B0\u5EFA\u65E0\u9650\u753B\u5E03", () => void this.createBoard());
    registerPluginCommands(this, () => this.app.workspace.getActiveViewOfType(InfiniteBoardView));
    registerBoardEmbedProcessor(this, () => this.settings);
    this.addSettingTab(new InfiniteBoardSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => void this.provisionWelcomeGuide());
  }
  onunload() {
    this.welcomeService.unloading = true;
    if (this.saveSettingsTimer) {
      window.clearTimeout(this.saveSettingsTimer);
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.saveData(this.settings).finally(() => resolve == null ? void 0 : resolve());
    }
    if (this.unsavedRecovery.size) {
      new import_obsidian27.Notice("\u63D2\u4EF6\u5185\u4ECD\u6709\u672A\u843D\u76D8\u7684\u4F1A\u8BDD\u6062\u590D\u5185\u5BB9\u3002\u9000\u51FA\u6216\u91CD\u8F7D\u53EF\u80FD\u4E22\u5931\uFF0C\u8BF7\u5148\u4FDD\u5B58\u6062\u590D\u526F\u672C\u3002", 15e3);
    }
    document.body.classList.remove("infinite-board-mobile-focus");
  }
  async saveUnsavedSnapshot(snapshot) {
    await saveEmergencyUnsavedSnapshot(this.app, this.unsavedRecovery, snapshot);
  }
  saveSettings() {
    if (!this.pendingSettingsSave) {
      this.pendingSettingsSave = new Promise((resolve) => {
        this.resolvePendingSettingsSave = resolve;
      });
    }
    if (this.saveSettingsTimer) window.clearTimeout(this.saveSettingsTimer);
    this.saveSettingsTimer = window.setTimeout(() => {
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.saveData(this.settings).finally(() => resolve == null ? void 0 : resolve());
    }, 350);
    return this.pendingSettingsSave;
  }
  async loadSettings() {
    const loaded = await this.loadData();
    this.settings = mergeSettings(loaded);
  }
  async createBoard(targetFolderPath) {
    const folder = targetFolderPath === void 0 ? "Infinite Boards" : targetFolderPath ? (0, import_obsidian27.normalizePath)(targetFolderPath) : "";
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const prefix = folder ? `${folder}/` : "";
    let candidate = (0, import_obsidian27.normalizePath)(`${prefix}\u65E0\u9650\u753B\u5E03 ${stamp}.${BOARD_EXTENSION2}`);
    let suffix = 2;
    while (this.app.vault.getAbstractFileByPath(candidate)) {
      candidate = (0, import_obsidian27.normalizePath)(`${prefix}\u65E0\u9650\u753B\u5E03 ${stamp} ${suffix}.${BOARD_EXTENSION2}`);
      suffix += 1;
    }
    const file = await this.app.vault.create(candidate, serializeBoard(emptyBoard()));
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
