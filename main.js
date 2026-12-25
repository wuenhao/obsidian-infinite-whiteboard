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
    ballpoint: { kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft" },
    pen: { kind: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, pressure: "strong" },
    highlighter: { kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.32, pressure: "off" }
  },
  laser: { color: "#ff3b30", opacity: 1, size: 5, holdMs: 2e3, fadeMs: 500, glow: 12 },
  eraser: { mode: "partial", size: 28 },
  selectionMode: "lasso",
  paper: { pattern: "grid", tone: "classic", followObsidianTheme: true, darkTone: "dark" },
  holdToShape: true,
  favoriteBrushes: [
    { id: "preset-black-ball", kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft" },
    { id: "preset-blue-pen", kind: "pen", color: "#007aff", size: 3.6, opacity: 1, pressure: "strong" },
    { id: "preset-red-pen", kind: "pen", color: "#ff3b30", size: 3.2, opacity: 1, pressure: "standard" },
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
      brush: element2.brush ? {
        kind: element2.brush.kind,
        color: element2.brush.color,
        size: element2.brush.size,
        opacity: element2.brush.opacity,
        pressure: element2.brush.pressure
      } : void 0,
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
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        for (const point of Object.values(imageCropHandlePoints(editableImage))) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 6 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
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
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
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
        drawStrokeElement(ctx, adaptStrokeForDarkCanvas(stroke, darkCanvas), settings, true, cache, null);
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
var GUIDE_META = { "width": 620, "height": 3589, "practice": { "x": 30, "y": 3010.2000000000007, "width": 560, "height": 210 }, "ids": { "0": "guide-cover", "5509": "guide-practice-box" } };
var GUIDE_STROKES = [[0, "220 791 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 0 50 -1 50 0 50 -2 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 49 -3 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -2 50 -1 50 -2 50 0 50 -1 50 0 50 0 50 1 50 1 50 2 50 2 50 2 50 3 50 2 50 1 50 2 50 1 49 2 50 2 50 1 50 0 50 1 50 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 50 -2 50 -3 50 -3 50 -3 50 -3 50 -3 51 -3"], [1, "431 279 79 1 79 -13 80 -13 61 -3"], [1, "333 470 79 -4 79 -13 81 -10 81 -10 81 -9 75 14"], [1, "537 297 19 67 -20 79 -23 77 -35 75 -46 68 -61 55 -68 33"], [1, "580 491 22 68 -11 79 10 78 73 27 80 0 79 -17 16 -75 2 -38"], [1, "1120 292 72 -9 14 46 -23 72 41 69 -39 34 -36 -12"], [1, "1076 263 31 69 2 81 0 82 -1 84 -6 82 -11 81 2 32"], [1, "1344 289 73 -25 80 0 -1 77 -18 80 -11 57"], [1, "1344 385 96 -22"], [1, "1337 483 96 -10"], [1, "1297 258 31 71 4 81 1 81 -2 80 -4 80 -6 80 59 -15 50 -38"], [1, "1537 501 -21 59 -51 38"], [1, "1337 498 51 65 55 61 59 57 67 43 99 13"], [1, "2068 218 8 63 -51 62 -63 64"], [1, "1875 405 36 65 4 83 4 82 15 95"], [1, "1905 419 78 11 82 -6 82 -7 81 -12 72 15 -11 80 -16 79 -16 80 -31 72 -4 46"], [1, "1934 557 65 1 79 -9 90 5"], [1, "1934 688 64 6 82 -6 102 -2"], [1, "2546 452 81 -3 79 -21 79 -10"], [1, "2642 214 38 48 1 81 1 82 -1 81 -2 83 -2 83 -9 82 2 61"], [1, "2657 472 -21 73 -37 72 -46 67 -38 46"], [1, "2702 513 57 48"], [1, "3033 281 -73 17 -91 60"], [1, "2803 333 29 68 -5 82 -11 82 -22 78 -36 72 -29 39"], [1, "2846 497 78 -21 77 -3 -16 80 -28 76 -47 64 -67 43 -43 11"], [1, "2844 546 56 60 50 66 59 58 73 32 56 10"], [2, "5608 648 -24 32 -25 32 -27 29 -32 23 -39 7 -40 -4 -39 -10 -37 -15 -33 -22 -27 -29 -17 -37 -11 -38 -6 -39 -1 -40 5 -40 13 -37 24 -32 29 -28 31 -25 34 -21 36 -18 38 -12 40 -2 39 6 38 13 36 16 35 20 33 23 30 26 25 31 17 36 6 39 0 40 -3 40 -6 40 -8 39 -8 39 -8 39 -7 38"], [3, "5199 891 18 -64 18 -63 19 -66 22 -67 22 -66 22 -66 45 -42 63 -26 63 -27 63 -30 61 16 55 42 52 47 -16 67 -18 67 -21 67 -26 62 -69 20 -67 22 -67 25 -65 27 -66 27 -68 27 -43 15"], [3, "5196 905 47 -50 47 -53 47 -55 47 -57 60 -69"], [3, "5464 591 4 2"], [3, "5588 361 46 -52 53 17 49 42 36 47 -57 55"], [4, "478 1096 -35 -2 -34 17 -35 12 -20 4"], [4, "357 1173 37 0 36 -8 36 -10 14 1"], [4, "291 1235 36 -1 36 -8 37 -5 38 -5 37 -5 37 -4 32 1 13 4"], [4, "403 1118 18 28 6 37 4 37 4 37 1 37 -9 36 -28 3 -22 -11"], [4, "699 1118 -5 34 -9 34"], [4, "715 1128 36 0 37 -5 37 -4 35 8 -27 31"], [4, "753 1200 36 -7 40 -5"], [4, "737 1154 7 29 -8 37 2 31 36 -9 37 -5 37 1 6 31 -8 37 -11 35 -29 1 -18 -14"], [4, "663 1299 36 0 37 -6 37 -6 35 6"], [4, "1018 1174 37 -3 36 -11 18 -1"], [4, "1058 1179 9 32 -10 43"], [4, "1006 1284 34 -1 34 -16 33 -16 12 -6"], [4, "1111 1202 35 0 37 -9 36 -8 10 20 -4 37 -6 37 -9 36 -25 19 -26 -16"], [4, "1158 1100 16 26 -4 37 -4 36 -10 36 -16 34 -21 31 -26 27 -39 26"], [4, "1399 1102 4 29 -23 30 -8 27 36 -11 31 -3"], [4, "1432 1152 23 37"], [4, "1374 1217 11 33 -2 38 -5 37 -4 21"], [4, "1389 1228 34 -6 19 16 1 37 1 37 -2 35 -31 -10"], [4, "1392 1263 32 -4"], [4, "1388 1295 36 -4"], [4, "1539 1120 -12 26 -34 21"], [4, "1482 1106 7 33 -1 38 16 31 37 5 31 -11 -1 -26"], [4, "1556 1243 -13 26 -37 18"], [4, "1484 1232 10 33 -2 37 6 37 35 12 38 0 26 -15 0 -39"], [4, "1789 1096 5 31 -17 33 -22 31 -24 28 -28 25 -23 15"], [4, "1813 1122 22 26 27 26 29 24 35 11 42 4"], [4, "1761 1225 14 30 -5 37 -17 33 -31 25"], [4, "1828 1197 14 28 4 37 2 37 1 37 3 34"], [4, "2104 1118 2 31 -18 33 -18 33 32 3 14 -5"], [4, "2135 1170 -5 32 -23 30 -22 30 29 1 21 -7"], [4, "2059 1331 34 -7 32 -18 26 -16"], [4, "2168 1157 37 -3 36 -9 26 6 -3 37 -11 36 -36 -1"], [4, "2205 1161 0 32 -19 32 -29 34"], [4, "2167 1273 16 30 8 44"], [4, "2187 1273 32 -5 36 -9 8 30 -13 21"], [4, "2200 1335 33 -11 42 -3"], [5, "302 1669 8 20 -2 24 -4 24 -6 23 -11 22 -10 14"], [5, "339 1645 7 20 -7 28"], [5, "313 1707 23 -8 12 -1"], [5, "311 1739 23 -7 5 18 -3 24 -2 24 2 9"], [5, "435 1665 -22 4 -24 14"], [5, "368 1676 8 20 -2 24 -5 24 -8 23 -12 21 -6 8"], [5, "384 1720 22 -7 21 2 -5 23 -9 22 -16 18 -21 11 -15 3"], [5, "380 1729 14 19 13 20 16 18 21 10 14 4"], [5, "528 1693 22 1 24 -4 23 -3 24 -4 30 0"], [5, "580 1641 12 14 1 24 -1 24 0 25 -1 24 0 24 -2 24 -1 28"], [5, "584 1698 -10 22 -14 19 -16 19 -17 16 -19 15 -8 4"], [5, "598 1699 13 19 16 19 17 17 20 12 24 4 10 2"], [5, "551 1776 23 1 24 -4 26 0"], [5, "843 1642 -21 6 -16 16 -9 20 -6 21 -4 22 0 22 2 21 8 21 18 12 22 3 21 -4 17 -14 11 -19 6 -21 5 -21 1 -22 -2 -22 -6 -21 -15 -15 -22 -4 -10 0"], [5, "934 1767 -2 16 2 -16"], [5, "1074 1646 -16 16 -15 15 -16 16 -15 16 -14 16 -13 18 3 17 22 3 22 -1 22 -2 22 -3 22 -2"], [5, "1075 1645 -3 22 -3 22 -4 22 -3 22 -3 22 -3 22 -4 21 -1 11"], [5, "1138 1769 -4 15 4 -15"], [5, "1233 1642 -21 7 -13 17 -1 22 15 15 21 6 21 6 19 9 13 18 2 22 -8 20 -15 15 -21 7 -22 1 -22 -4 -17 -12 -7 -21 4 -21 14 -18 17 -12 22 -6 21 -5 21 -7 13 -17 2 -22 -14 -15 -21 -4 -23 1"], [5, "1418 1646 -15 15 -15 16 -16 15 -15 16 -15 17 -13 17 4 17 22 3 22 -1 22 -3 22 -2 21 -2"], [5, "1418 1646 -3 22 -3 22 -4 22 -3 22 -3 21 -3 22 -3 22 -1 11"], [6, "2786 1563 26 -1 25 -1 25 -2 25 0 25 -1 25 -1 25 2 24 7 20 14 16 19 10 23 4 24 0 26 -1 25 0 25 0 24 0 25 -3 24 -8 23 -14 19 -19 15 -22 9 -23 4 -24 0 -24 0 -24 1 -24 1 -24 1 -25 1 -24 -1 -23 -7 -20 -14 -15 -18 -10 -22 -4 -24 0 -25 -1 -25 0 -25 -1 -26 0 -25 3 -26 10 -23 15 -20 20 -14 23 -9 25 -3 26 -1 25 -1 25 -1 18 -1"], [7, "2807 1599 24 18"], [7, "2781 1641 26 -1 25 -6 24 -3"], [7, "2785 1656 12 16"], [7, "2838 1644 -3 23 -9 11"], [7, "2752 1693 25 0 25 -6 26 -6 27 -2"], [7, "2767 1725 25 -2 26 -7 25 -5 11 1"], [7, "2810 1691 8 20 0 26 -1 26 -17 3 -8 -5"], [7, "2782 1735 -10 33"], [7, "2824 1732 20 13"], [7, "2915 1614 -7 18 -25 14"], [7, "2868 1644 9 22 -1 27 -4 26 -8 25 -12 24 -8 9"], [7, "2882 1689 22 -6 26 -6 26 1"], [7, "2909 1691 11 12 0 27 -1 26 -1 26 -1 32"], [8, "3070 1550 21 -21 21 -21 8 -8"], [8, "3090 1620 28 -9 32 -11"], [5, "3290 1661 23 0 24 -5 26 -4"], [5, "3294 1687 24 -1 24 -6 19 0"], [5, "3316 1633 10 18 0 24 -6 30"], [5, "3266 1716 24 -1 23 -5 24 -3 25 -3 21 2"], [5, "3318 1719 -17 15 -17 17 -18 16 -26 15"], [5, "3300 1740 2 24 -2 24 16 0 24 -15"], [5, "3362 1714 -6 18 -14 8"], [5, "3313 1727 17 11 17 17 17 16 20 14 24 4 14 0"], [5, "3521 1675 23 -1 24 -6 25 -3"], [5, "3480 1730 23 -1 24 -5 23 -5 24 -4 24 -4 24 -3 17 5"], [5, "3556 1720 9 16 2 24 1 24 -12 15 -18 -9"], [5, "3515 1754 -10 22 -9 13"], [5, "3597 1747 20 14 16 19"], [5, "3723 1682 22 1 24 -4 24 -4 23 -5 28 0"], [5, "3767 1632 12 14 1 24 1 24 0 25 0 24 -1 24 -1 24 0 24"], [5, "3776 1684 -10 21 -13 20 -16 19 -17 17 -25 18"], [5, "3786 1688 14 19 16 18 17 17 21 11 32 5"], [5, "3741 1765 24 0 24 -4 24 0"], [5, "3933 1667 9 19 -1 25 -2 24 -6 23 -9 23 -11 17"], [5, "3972 1640 8 20 -7 30"], [5, "3948 1703 22 -8 14 -1"], [5, "3947 1737 23 -7 7 16 -2 24 -1 24 2 13"], [5, "4072 1658 -22 4 -24 15"], [5, "4007 1671 9 20 -1 24 -3 24 -7 24 -11 21 -8 11"], [5, "4022 1714 21 -7 22 1 -3 24 -9 23 -14 19 -21 11 -18 4"], [5, "4017 1729 15 19 14 20 16 18 21 11 19 5"], [5, "4194 1642 21 16"], [5, "4173 1673 24 -1 24 -5 16 -2"], [5, "4178 1684 10 14"], [5, "4221 1680 -5 21 -7 8"], [5, "4145 1718 23 0 23 -5 24 -5 18 -1"], [5, "4161 1745 23 -2 24 -6 27 -3"], [5, "4197 1719 7 19 -2 24 -2 22 -20 -6"], [5, "4171 1757 -10 28"], [5, "4207 1754 17 11"], [5, "4290 1655 -8 17 -20 11"], [5, "4245 1680 7 21 -2 24 -5 23 -9 23 -15 21"], [5, "4261 1716 20 -5 24 -5 18 1"], [5, "4282 1718 8 12 -1 24 -2 25 -1 24 -2 19"], [5, "4365 1699 23 -3 29 -6"], [5, "4392 1648 10 15 0 24 -1 24 -1 24 -4 10"], [5, "4356 1758 21 -1 21 -12 23 -13"], [5, "4441 1644 18 18"], [5, "4495 1630 -2 18 -20 17"], [5, "4423 1680 11 21 5 23 3 9"], [5, "4432 1678 23 0 24 -5 24 -3 21 8 -8 22 -8 23"], [5, "4465 1679 6 20 -4 18"], [5, "4448 1695 11 12"], [5, "4495 1686 -12 22"], [5, "4445 1731 23 -4 32 0"], [5, "4442 1740 7 23 -2 24 -1 16"], [5, "4451 1745 22 -1 23 -1 2 24 0 24 -13 3"], [5, "4455 1774 30 -4"], [5, "4450 1800 23 -5 9 -1"], [9, "470 2495 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "279 2591 12 -28 12 -28 12 -29 12 -28 11 -29 12 -28 21 -18 28 -9 29 -9 28 -9 25 11 20 24 18 24 -11 29 -12 29 -11 29 -13 26 -30 7 -29 7 -29 7 -29 7 -29 7 -29 7 -19 4"], [10, "276 2592 22 -20 22 -20 22 -20 23 -20 28 -25"], [10, "413 2473 3 2"], [10, "470 2376 23 -21 23 10 22 22 15 24 -26 23"], [11, "720 2611 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "873 2406 39 0 40 -6 38 -5 7 31 -18 28"], [3, "820 2468 38 1 39 -6 40 -2 39 -1 40 -2 24 21 -14 37 -17 36 -37 -16"], [3, "932 2322 16 4 -3 39 -3 40 -3 39 -3 40 -3 40 -3 40 -3 36"], [3, "1008 2353 30 32"], [3, "1224 2332 -1 37 -8 39"], [3, "1238 2348 38 -2 39 -8 39 -6 38 3 -12 29 -10 10"], [3, "1283 2420 37 -11 44 -8"], [3, "1261 2376 10 30 -6 40 2 38 37 -13 39 -8 39 -5 18 26 -4 39 -6 39 -24 21 -32 -21"], [3, "1204 2537 38 -2 39 -10 39 -8 42 2"], [3, "1648 2401 38 -3 38 -11 28 -3"], [3, "1629 2328 11 28 -4 40 -5 39 -1 39 34 -12 38 -10 39 -6 33 9 -4 40 -5 39 -11 38 -31 0 -18 -12"], [3, "1574 2520 39 -1 38 -8 39 -8 39 -4 16 6"], [3, "1967 2352 38 3 40 -5 39 -6 33 -1"], [3, "1964 2405 19 31 5 39 9 35"], [3, "1982 2409 30 2 39 -7 39 -4 19 26 -9 39 -9 38"], [3, "2002 2453 39 -5 34 0"], [3, "2029 2416 11 31 -6 42"], [3, "2003 2503 38 -9 45 -8"], [3, "1920 2467 17 34 -2 39 13 27 39 -9 38 -6 39 -6 40 -3 27 -6"], [3, "2141 2462 15 29 -4 40 -4 39 -3 24"], [3, "2315 2343 2 35 -20 34 -19 19"], [3, "2324 2375 38 -9 24 -3"], [3, "2338 2390 24 21"], [3, "2418 2318 3 34 -21 33 -10 11"], [3, "2429 2354 39 -7 36 -9"], [3, "2431 2377 33 25"], [3, "2436 2424 -37 2 -35 18 -42 14"], [3, "2315 2488 39 -2 39 -9 38 -11 20 -2"], [3, "2281 2548 39 -4 39 -10 38 -9 39 -8 39 -6 29 4"], [3, "2363 2452 15 31 -1 40 3 40 23 30 39 6 39 -2 39 -8 15 -29 -1 -33"], [12, "330 3109 6 -27 5 -26 14 -23 20 -19 19 -19 19 -20 19 -19 20 -19 19 -19 20 -18 25 3 12 20 -19 20 -19 21 -19 20 -19 21 -19 20 -18 21 -19 20 -22 16 -23 14 -25 15"], [12, "454 2935 19 20 19 20 12 12"], [12, "339 3124 28 0 27 1 28 0 27 0 27 0 28 0"], [13, "814 2883 11 26 0 29 0 30 -1 30 -2 30 -3 29 2 18"], [13, "830 2888 25 1 29 -6 29 -5 29 -4 26 6 1 26 0 30 0 29 2 30 1 30 -1 29 0 23"], [13, "859 2903 12 25 3 11"], [13, "872 2907 25 -3 25 1 -8 15"], [13, "881 2930 26 -3 22 -1"], [13, "861 2952 7 28 -2 35"], [13, "875 2954 28 -5 26 3 1 30 0 28"], [13, "890 2966 10 23 -6 30 -18 23 -20 7"], [13, "910 3017 26 23"], [13, "832 3070 20 -6 30 -3 30 -3 30 -3 20 -1"], [13, "1079 2925 29 -4 31 -7"], [13, "1083 2979 28 -6 27 -6"], [13, "1098 2925 9 25 0 30 -3 34"], [13, "1072 3036 26 -3 26 -14 23 -14"], [13, "1157 2903 3 24 -17 28"], [13, "1166 2932 29 -6 29 -8 13 -1"], [13, "1138 2975 29 -3 29 -6 29 -5 29 -2 11 2"], [13, "1187 2863 14 14 1 30 0 29 0 30 1 29 0 30 -2 29 0 36"], [13, "1206 2972 -19 22 -17 24 -20 22 -23 17"], [13, "1209 2974 16 24 19 22 24 16 29 7"], [13, "1381 2879 3 26 -14 26 -16 16"], [13, "1394 2914 29 -7 19 -3"], [13, "1403 2927 19 16"], [13, "1460 2870 3 25 -15 25 -9 10"], [13, "1476 2896 30 -5 29 -7"], [13, "1477 2917 27 19"], [13, "1481 2953 -28 1 -27 14 -35 12"], [13, "1385 3000 29 0 29 -7 29 -8 18 -2"], [13, "1365 3046 29 -2 29 -7 28 -7 29 -6 30 -5 28 2"], [13, "1425 2971 13 23 -1 29 3 30 15 25 28 7 30 -1 29 -4 21 -14 -3 -37"], [5, "816 3235 -3 22 -7 25"], [5, "823 3247 24 -1 23 -4 24 -3 24 1 -5 18 -9 7"], [5, "851 3290 23 -5 29 -5"], [5, "840 3262 4 18 -5 23 -3 24 23 -6 24 -4 24 -2 14 12 -5 24 -5 23 -12 21 -25 -16"], [5, "791 3359 24 0 24 -5 23 -5 28 3"], [5, "1096 3235 11 18 -2 24 0 24 1 25 0 24 0 24 -11 15 -26 -13"], [5, "1053 3296 -10 22 -14 21"], [5, "1147 3300 19 15 17 26"], [5, "1299 3226 25 19"], [5, "1261 3255 -6 22 -7 18"], [5, "1265 3267 22 -4 24 -3 24 -2 24 -1 10 13 -12 13"], [5, "1278 3294 22 0 24 -6 9 13 -17 16"], [5, "1308 3315 10 22 1 24 -3 24 -14 8 -19 -12"], [5, "1237 3336 23 3 24 -3 24 -1 24 -1 24 0 24 -1 14 7"], [5, "1490 3379 11 16 -9 18 -4 8"], [5, "1626 3255 23 2 24 -4 24 -4 18 -1"], [5, "1621 3290 10 19 3 24 4 19"], [5, "1636 3293 18 0 24 -4 24 -3 8 18 -7 23 -4 19"], [5, "1651 3318 24 -4 19 0"], [5, "1663 3292 7 19 -4 24"], [5, "1642 3348 23 -5 26 -5"], [5, "1598 3326 10 20 -2 24 11 13 23 -6 24 -4 24 -4 24 -2 11 -4"], [5, "1727 3317 8 19 -4 24 -3 24 -2 12"], [5, "1832 3241 1 20 -11 22 -12 21 18 4 11 -4"], [5, "1854 3276 -3 20 -14 20 -14 20 9 8 28 -10"], [5, "1801 3388 22 -3 21 -13 24 -14"], [5, "1868 3296 12 19 3 24 2 24 4 17"], [5, "1880 3296 18 0 24 -5 24 -5 18 2 -1 24 -2 24 -2 24 -5 23"], [5, "1896 3337 23 -6 22 -2"], [5, "1910 3302 7 18 0 24 -3 21"], [5, "1893 3378 22 -6 24 -4 8 -1"], [5, "2079 3246 1 19 -13 20 -14 20 10 10 15 -4"], [5, "2094 3280 -5 20 -16 19 -16 18 10 7 27 -8"], [5, "2034 3386 22 -2 21 -12 22 -12"], [5, "2115 3300 24 -2 23 -8 12 0"], [5, "2109 3330 24 -2 23 -6 31 -4"], [5, "2127 3242 13 17 1 24 3 24 5 24 6 24 10 22 13 20 19 14 9 -22 3 -17"], [5, "2173 3333 -5 22 -16 18 -19 14 -30 12"], [5, "2158 3252 22 20"], [5, "2284 3383 11 16 -8 18 -5 8"], [5, "2394 3260 24 0 23 -7 25 -3"], [5, "2417 3267 2 18 -12 21 -14 20 -7 7"], [5, "2417 3300 23 -7 11 10 -8 23 -11 22 -15 18 -18 17 -18 8"], [5, "2402 3322 17 15"], [5, "2475 3271 8 17 0 24 0 30"], [5, "2509 3233 12 17 0 24 1 24 2 25 1 24 1 24 -3 20 -26 -13"], [5, "2593 3293 24 -2 23 -7 15 -2"], [5, "2628 3230 10 19 -3 24 -1 24 -1 24 -1 24 0 24 -2 24 -15 0 -14 -7"], [5, "2577 3353 21 -8 18 -15 20 -14 11 -8"], [5, "2672 3245 9 22 3 24 1 8"], [5, "2682 3246 23 -2 24 -4 4 18 -7 23 -2 15"], [5, "2689 3274 26 -5"], [5, "2687 3296 25 -9"], [5, "2652 3323 24 -3 23 -4 24 -4 24 -2 11 2"], [5, "2695 3321 6 21 3 30"], [5, "2705 3350 30 -6"], [5, "2661 3338 1 21 -12 21 -11 11"], [5, "2672 3355 16 16 20 14 21 12 24 2 18 -2"], [5, "2854 3244 3 20 -12 21 -13 21 13 8 14 -4"], [5, "2878 3275 -2 21 -14 20 -15 19 12 6 22 -9"], [5, "2820 3387 22 -3 21 -12 23 -13"], [5, "2893 3271 9 21 0 24 -1 24 -1 24 -4 24 1 11"], [5, "2907 3277 21 -3 23 -7 23 -4 3 24 1 24 1 24 1 24 1 24 -4 23 -23 -4 -11 -2"], [5, "2947 3286 2 22 -8 23 -14 19 -15 13"], [5, "2917 3309 17 18 17 17 10 19"], [5, "3099 3399 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "312 3956 11 -25 10 -25 11 -25 11 -25 10 -26 11 -25 18 -16 26 -9 25 -9 26 -8 22 9 18 20 17 21 -9 26 -10 25 -10 26 -12 24 -26 7 -25 7 -26 7 -25 7 -26 6 -26 7 -16 4"], [12, "313 3959 20 -19 19 -18 20 -19 20 -19 24 -22"], [12, "431 3854 4 2"], [12, "484 3766 20 -19 20 8 18 19 13 21 -23 20"], [13, "849 3701 4 24 -15 25 -17 24 -18 24 -18 16"], [13, "841 3754 29 -5 13 -1"], [13, "819 3792 29 -4 26 -6"], [13, "811 3830 29 -3 38 -9"], [13, "836 3796 9 25 -1 29 -1 28 25 -15 10 -8"], [13, "895 3740 11 27 -1 29 -2 30 -3 30 -4 35"], [13, "913 3745 27 -1 29 -5 25 -1 1 29 -1 30 0 29 -1 30 -1 29 -21 6 -16 -9"], [13, "959 3768 2 27 -12 27 -19 23 -13 10"], [13, "922 3793 18 23 19 23 9 21"], [13, "1103 3706 0 26 -16 24 -15 13"], [13, "1112 3738 29 -5 18 -1"], [13, "1123 3748 16 16"], [13, "1183 3695 1 26 -18 23 -7 7"], [13, "1191 3730 29 -3 27 -4"], [13, "1197 3744 23 20"], [13, "1193 3780 -27 0 -28 12 -32 8"], [13, "1099 3817 30 1 29 -5 29 -6 15 0"], [13, "1073 3863 29 -1 29 -6 30 -4 29 -5 30 -2 20 4"], [13, "1132 3793 11 24 -4 29 1 30 16 23 28 6 30 1 29 -5 12 -21 0 -23"], [5, "822 4114 24 1 24 -4 23 -5 18 -1"], [5, "855 4060 11 17 -1 24 -1 24 -5 23"], [5, "819 4157 24 0 24 -6 20 4 -8 23 -12 21 -17 17 -22 11 -23 7 -15 2"], [5, "826 4172 20 12 17 16 18 17 20 14 21 11 24 1 19 1"], [5, "1026 4129 23 -1 24 -6 8 1"], [5, "1050 4073 10 18 -1 24 -2 24 0 24 0 25 0 24 -16 2 -9 -5"], [5, "1007 4182 20 -5 20 -13 21 -14"], [5, "1100 4111 24 -1 23 -6 12 0"], [5, "1120 4064 9 18 -1 24 -5 27"], [5, "1084 4143 23 -1 24 -4 24 -2 31 3"], [5, "1082 4172 23 0 24 -4 24 -4 25 2"], [5, "1136 4150 10 18 -1 24 -1 24 -3 23 -26 -12"], [5, "1099 4188 13 15"], [5, "1274 4099 23 1 23 -6 24 -5 20 -2"], [5, "1254 4090 9 21 -1 24 -3 24 -5 24 -9 23 -11 21 -12 15"], [5, "1286 4164 24 0 23 -6 24 -5 16 -1"], [5, "1310 4114 12 13 0 24 1 24 0 24 -3 16"], [5, "1267 4229 23 0 24 -3 24 -3 24 -3 24 -1 13 4"], [5, "1373 4179 20 14 4 8"], [5, "1497 4102 24 -1 24 -7 23 -6 10 -1"], [5, "1480 4099 10 19 -1 24 -6 23 -14 20 -14 12"], [5, "1510 4126 23 -8 13 -1"], [5, "1499 4145 10 21 1 10"], [5, "1509 4142 23 -7 0 19"], [5, "1518 4172 28 -7"], [5, "1530 4056 14 18 6 23 9 23 12 21 16 18 19 15 15 -7 2 -20"], [5, "1583 4103 1 21 -10 22 -16 18 -11 8"], [5, "1568 4060 21 15"], [5, "1495 4196 -5 23 -4 12"], [5, "1510 4193 12 21 20 13 23 5 24 -3 -5 -20 -6 -9"], [5, "1538 4182 22 14"], [5, "1590 4186 21 13 7 8"], [5, "1714 4213 11 17 -8 17 -5 8"], [5, "1828 4081 -2 23 -6 23"], [5, "1836 4088 23 -1 24 -5 24 -3 23 3 -16 23"], [5, "1865 4132 23 -6 27 -5"], [5, "1857 4100 5 18 -5 24 0 22 23 -7 24 -5 24 -2 8 17 -4 24 -6 23 -15 11 -18 -12"], [5, "1812 4202 23 -1 24 -5 23 -5 25 3"], [5, "2096 4053 21 12 6 7"], [5, "2058 4085 -5 22 -7 20"], [5, "2063 4103 22 -5 23 -4 24 -3 24 -3 21 7 -16 21"], [5, "2077 4125 23 -1 23 -7 16 9 -20 22"], [5, "2107 4147 11 21 3 24 -1 25 -10 16 -26 -14"], [5, "2034 4175 23 3 24 -4 24 -2 24 -2 24 -2 24 -2 23 6"], [5, "2262 4104 24 0 23 -4 24 -4 24 -4 24 -3 25 0 11 3"], [5, "2322 4049 4 22 -5 23 -9 23 -12 21 -15 19 -17 17 -20 15"], [5, "2314 4131 3 24 0 24 -3 24 -4 28"], [5, "2323 4128 23 -2 23 -3 5 21 2 25 2 24 2 24 -12 12 -16 -8"], [5, "2325 4159 22 -6 11 0"], [5, "2325 4189 23 -6 13 1"], [5, "2476 4112 23 -2 23 -8 11 0"], [5, "2512 4063 4 21 -8 23 -8 23 -9 22 16 5 23 -7 10 1"], [5, "2513 4135 6 19 0 24 0 24 0 25 3 11"], [5, "2468 4193 21 0 22 -9 22 -10 9 -4"], [5, "2553 4099 24 -3 24 -3 -8 20 -16 19 -18 15 -12 7"], [5, "2588 4132 21 9 15 14"], [5, "2553 4170 24 0 24 -5 12 1"], [5, "2576 4175 7 21 -5 19"], [5, "2534 4224 24 0 24 -3 24 -3 24 -1 12 4"], [5, "2814 4077 -23 1 -22 10 -28 7"], [5, "2706 4116 24 -1 23 -4 24 -2 24 -3 25 -3 24 -2 12 5"], [5, "2735 4134 9 21 6 30"], [5, "2746 4133 21 2 24 -3 25 -3 12 13 -6 23 -2 15"], [5, "2766 4158 24 -4 16 1"], [5, "2757 4180 18 -4 24 -3 10 -1"], [5, "2777 4089 9 16 0 24 -1 24 0 24 0 24 -5 23"], [5, "2754 4204 24 0 24 -4 17 2"], [5, "2720 4235 24 1 24 -2 24 -3 24 -1 25 -1 15 5"], [5, "2958 4210 11 17 -8 18 -5 7"], [5, "3077 4091 24 1 24 -4 23 -4 17 -1"], [5, "3073 4119 12 19 5 24 5 18"], [5, "3093 4125 19 0 24 -5 24 -2 8 18 -5 24 -3 18"], [5, "3103 4147 24 -4 19 0"], [5, "3116 4125 8 20 -3 24"], [5, "3098 4177 23 -5 25 -5"], [5, "3054 4161 11 20 0 24 11 13 23 -6 24 -4 24 -4 24 -2 10 -4"], [5, "3183 4148 9 18 -2 24 -2 24 -1 12"], [5, "3300 4090 24 1 24 -3 25 -1 24 -3 26 4"], [5, "3330 4066 10 19 2 19"], [5, "3383 4059 3 21 -12 24"], [5, "3317 4116 9 20 5 27"], [5, "3325 4116 21 1 24 -3 23 3 -4 22 -7 21"], [5, "3334 4139 21 -4 18 0"], [5, "3333 4155 24 -1 20 1"], [5, "3282 4188 24 1 24 -3 24 -2 24 -1 24 -1 24 -1 13 6"], [5, "3349 4156 9 16 -1 24 -2 24 -2 18"], [5, "3528 4084 7 22 -2 25 -2 24 -3 23 -4 24 -2 24"], [5, "3537 4085 23 1 24 -2 24 -2 24 -2 10 13 -2 24 -2 24 0 25 -1 24 0 23 -3 24"], [5, "3573 4097 -5 20 -17 18 -9 7"], [5, "3576 4119 23 -5 -1 15 -15 19 -20 14 -25 8"], [5, "3569 4129 18 14 20 14 28 6"], [5, "3581 4161 13 12"], [5, "3570 4183 19 21"], [5, "3527 4219 16 -4 24 0 24 -1 24 0 10 3"], [5, "3763 4079 24 0 24 -6 23 -5 10 0"], [5, "3750 4114 12 19 5 24 4 11"], [5, "3760 4115 21 -2 24 -5 24 -5 19 8 -6 23 -9 31"], [5, "3778 4137 23 -5 22 -2"], [5, "3773 4156 18 0 24 -4 11 -2"], [5, "3786 4083 11 9 0 25 -1 24 -1 24 -6 23 -16 19 -21 12 -31 10"], [5, "3742 4174 23 7 20 15 19 15 20 12 22 10 24 0 20 -1"], [5, "4024 4067 2 18 -17 25"], [5, "3985 4109 7 22 -2 24 -2 24 -3 24 -1 23"], [5, "3997 4114 23 -1 24 -6 20 0 4 18 -1 24 0 24 -1 25 -1 24 -19 0"], [5, "3997 4155 23 -6 24 -1"], [5, "3993 4188 23 -5 25 0"], [5, "3989 4226 22 -5 24 -2 16 2"], [5, "4215 4077 1 21 -13 20 -20 22"], [5, "4209 4119 23 -2 1 18 -12 21 -14 20 -25 20"], [5, "4204 4133 11 9"], [5, "4189 4144 12 16"], [5, "4247 4138 23 -3 24 -5 12 1"], [5, "4264 4075 10 19 -3 24 -4 24 -7 23 -17 17 -22 9"], [5, "4276 4149 12 20 17 18 26 6"], [5, "4295 4094 19 16"], [5, "4185 4205 -10 22 -8 11"], [5, "4215 4207 9 19"], [5, "4251 4207 16 21"], [5, "4293 4204 17 16 6 16"], [5, "4445 4236 -9 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "333 4750 9 -26 8 -25 10 -26 20 -18 20 -17 20 -18 20 -18 20 -18 20 3 19 19 19 19 6 21 -19 19 -19 19 -20 19 -19 18 -19 19 -23 11 -27 4 -27 3 -22 -11"], [12, "443 4612 19 19 19 19 24 25"], [12, "314 4797 27 -1 26 -1 27 0 27 -1 27 -1 27 -1 28 -1 11 -1"], [13, "816 4567 29 3 30 -4 29 -2 30 -2 29 -2 29 6"], [13, "857 4539 14 23 4 30"], [13, "933 4524 6 23 -11 27 -5 14"], [13, "826 4599 -7 27 -6 22"], [13, "833 4611 27 1 29 -5 30 -3 29 -2 27 8 -22 22"], [13, "830 4660 26 25"], [13, "959 4664 -25 4 -16 10"], [13, "883 4625 8 25 -7 29 -14 26 -22 20 -27 12 -13 4"], [13, "894 4679 14 25 20 22 21 20 29 6 11 2"], [13, "1150 4530 13 22 -1 30 -2 29 -6 11"], [13, "1106 4584 23 24"], [13, "1209 4560 -3 22 -27 21"], [13, "1074 4638 29 0 30 -4 29 -4 30 -3 29 -2 29 4"], [13, "1134 4648 -1 27 -17 24 -21 21 -32 17"], [13, "1163 4633 12 24 -3 29 2 30 19 20 30 3 29 -3 16 -17 0 -37"], [13, "1385 4532 2 26 -14 26 -16 15"], [13, "1396 4559 28 -6 20 -3"], [13, "1404 4573 19 17"], [13, "1464 4519 3 25 -15 25 -10 10"], [13, "1474 4544 30 -5 29 -7"], [13, "1482 4568 26 19"], [13, "1481 4599 -28 1 -26 13 -35 11"], [13, "1387 4649 29 0 29 -6 29 -8 19 -2"], [13, "1364 4692 29 -2 29 -7 29 -6 29 -6 30 -5 28 3"], [13, "1426 4620 12 22 -1 30 2 30 14 25 29 7 29 0 30 -4 20 -14 -2 -36"], [5, "821 4934 22 20"], [5, "914 4913 -2 17 -18 14"], [5, "833 4976 23 1 24 -5 24 -5 10 0"], [5, "788 5014 24 0 24 -4 24 -3 24 -3 24 -2 24 -2 23 0 10 4"], [5, "856 4908 15 14 -1 24 1 25 1 24 1 24 1 24 0 24 1 29"], [5, "1123 4917 -22 4 -21 13 -11 4"], [5, "1067 4957 22 -3 23 -6 24 -5 12 2"], [5, "1095 4934 7 19 3 28"], [5, "1098 4957 -13 20 -24 18"], [5, "1110 4951 19 14 21 11 28 0"], [5, "1069 5000 23 -4 23 -7 8 9 5 14 18 8 -6 24 -21 1"], [5, "1094 5000 1 21 -15 19 -9 6"], [5, "1023 4928 21 12 5 7"], [5, "1005 4992 23 -6 17 5 -5 23 12 22 -4 10"], [5, "1014 5056 23 -3 23 -1 24 7 23 7 24 4 24 3 29 -8"], [5, "1240 4937 9 21 0 24 0 25 2 20"], [5, "1247 4939 23 -3 17 3 2 25 1 24 1 24 -1 14"], [5, "1251 4981 21 -5"], [5, "1253 5020 28 -7"], [5, "1315 4922 11 20 1 24 -1 24 -2 24 -7 24 -11 21 -16 19 -11 7"], [5, "1335 4933 19 -9 18 -4 3 24 2 25 3 24 2 24 2 24 1 24 -18 3 -12 -6"], [5, "1335 4965 29 -5"], [5, "1330 5008 23 -6 11 0"], [5, "1462 4993 24 -2 23 -7 31 -8"], [5, "1484 4929 9 21 0 24 3 24 7 23 9 22 14 20 19 10 5 -24 1 -9"], [5, "1532 4998 -4 21 -15 20 -19 14 -28 14"], [5, "1517 4936 22 17"], [5, "1564 4965 8 22 -1 24 1 22"], [5, "1592 4919 12 15 0 24 0 24 1 24 1 25 2 24 -2 21 -20 -6 -7 -5"], [5, "1796 4917 -23 0 -22 11 -22 6 -9 3"], [5, "1679 4966 24 -1 24 -4 24 -4 24 -3 24 -3 24 -2 19 3"], [5, "1712 4983 10 20 6 32"], [5, "1721 4980 22 2 24 -4 24 -3 17 9 -6 23 -4 21"], [5, "1740 5003 24 -4 17 0"], [5, "1732 5025 19 -4 24 -3 13 -2"], [5, "1753 4935 9 16 0 24 -1 24 -1 24 0 25 -5 29"], [5, "1728 5054 24 0 24 -3 20 1"], [5, "1695 5085 24 1 23 -3 24 -3 24 -2 24 -1 22 5"], [5, "1984 4909 10 16 0 24 -4 23"], [5, "2002 4949 22 -7 18 -1"], [5, "1957 4976 10 20 5 26"], [5, "1965 4977 22 0 24 -5 20 6 -11 23"], [5, "1973 5021 20 -6 24 -4 18 3"], [5, "1943 5036 -10 22 -9 17"], [5, "1970 5039 13 25"], [5, "2001 5033 14 26"], [5, "2036 5027 18 16 16 24"], [5, "2163 5058 11 16 -8 18 -5 8"], [5, "2261 4937 23 1 24 -5 24 -4 24 -4 24 -4 28 6"], [5, "2337 4935 3 20 -13 20 -15 19 -16 18 -19 15 -20 13 -11 6"], [5, "2314 4960 12 20 1 25 1 24 -1 24 2 26"], [5, "2357 4988 20 12 20 14 15 19"], [5, "2547 4915 2 20 -12 21 -15 19 -18 17 -19 15 -10 5"], [5, "2560 4940 15 18 17 17 18 16 21 10 26 6"], [5, "2528 4992 23 -1 31 -3"], [5, "2499 5025 24 1 24 -4 24 -2 24 -1 20 4"], [5, "2560 5029 -17 16 -15 18 19 3 23 -5 23 -2"], [5, "2580 5043 17 17 12 21"], [5, "2747 4912 20 17"], [5, "2807 4900 -1 19 -17 17"], [5, "2746 4950 24 -1 24 -5 23 -5 10 -1"], [5, "2749 4977 24 -2 23 -5 27 -2"], [5, "2723 5011 24 -1 23 -5 24 -4 24 -3 24 -3 13 3"], [5, "2775 4955 8 21 -3 23"], [5, "2734 5028 13 19 9 20"], [5, "2742 5029 22 1 24 -5 23 -5 24 -1 6 20 -10 19"], [5, "2771 5035 4 22 5 10"], [5, "2802 5026 5 20 -5 16"], [5, "2714 5077 23 0 24 -4 24 -3 25 -2 24 -3 24 -2 26 4"], [5, "2963 4906 6 20 -11 21 -13 20 -15 19 -15 17"], [5, "2950 4973 5 22 1 25 -1 24 1 30"], [5, "3012 4910 21 11 7 10"], [5, "2988 4961 24 1 24 -4 23 -6 15 0"], [5, "2994 5010 23 0 24 -4 29 -2"], [5, "3023 4963 7 21 1 24 1 24 -4 14"], [5, "2974 5054 24 1 24 -4 24 -2 24 -2 26 4"], [5, "3141 4941 23 2 24 -5 23 -5 24 -4 24 -3 24 -4 23 1 10 5"], [5, "3221 4936 8 20 2 24 2 24 1 24 2 24 2 31"], [5, "3240 4973 21 11 24 18"], [5, "3415 4924 24 0 24 -5 23 -5 20 -1"], [5, "3447 4927 -1 19 -11 14"], [5, "3387 4970 14 19 4 24 4 24 5 20"], [5, "3397 4970 23 -1 24 -6 24 -4 24 -4 24 -2 12 18 -1 24 -2 24 -4 24 0 12"], [5, "3432 4973 8 16 2 24 6 30"], [5, "3473 4965 9 20 1 24 -2 28"], [5, "3450 4996 19 -5"], [5, "3451 5021 19 -5"], [5, "3423 5052 20 -5 24 -3 24 -3 24 -1"], [5, "3633 4906 2 17 -11 21 -9 13"], [5, "3605 4954 8 21 1 24 1 24 2 8"], [5, "3616 4959 24 -3 20 1 0 24 -2 24 -5 23 1 11"], [5, "3622 4993 24 -4"], [5, "3620 5029 23 -7"], [5, "3708 4892 5 20 -10 21 -13 21 -15 18"], [5, "3693 4956 24 -5 24 -1 3 21 -1 24 -1 25 -7 23 -14 17 -23 -15"], [5, "3685 4986 21 22"], [5, "3884 4893 25 17"], [5, "3848 4926 -5 23 -5 18"], [5, "3857 4941 22 -6 24 -5 23 -4 24 -4 12 12 -12 14"], [5, "3867 4964 22 -2 23 -8 10 11 -16 18"], [5, "3898 4983 10 22 3 24 -1 24 -14 9 -20 -10"], [5, "3826 5014 23 1 24 -5 24 -3 24 -3 24 -3 24 -3 14 5"], [5, "4100 5066 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "430 5415 8 26 8 25 9 24 26 9 25 8 14 10 -25 7 -26 8 -19 15 -7 25 -7 26 -8 24 -6 -26 -6 -26 -6 -26 -20 -15 -25 -9 -26 -9 18 -10 25 -8 26 -9 9 -25 9 -26 8 -24"], [12, "534 5410 -1 28 0 23"], [12, "506 5441 27 0 22 1"], [13, "808 5406 25 20"], [13, "797 5451 24 19"], [13, "806 5576 -1 -27 12 -27 14 -29"], [13, "875 5392 2 22 -14 22"], [13, "843 5434 12 26 4 21"], [13, "854 5436 27 -6 26 4 -8 28 -3 14"], [13, "862 5459 25 -5"], [13, "860 5476 29 -8"], [13, "871 5480 13 13"], [13, "836 5508 29 -5 29 -8 11 0"], [13, "872 5518 18 12 -9 28 -20 9 -11 -6"], [13, "867 5510 -9 25 -20 22 -14 9"], [13, "938 5399 6 24 -11 27 -19 33"], [13, "934 5468 29 -6 26 -6"], [13, "943 5471 8 24 -6 29 -15 25 -27 18"], [13, "909 5507 21 19 20 22 23 20 34 4"], [13, "1157 5389 14 22 -1 29 -1 30 -5 9"], [13, "1117 5438 23 22"], [13, "1218 5408 -2 21 -27 22"], [13, "1086 5496 29 -2 29 -6 29 -4 30 -4 29 -4 27 3"], [13, "1146 5501 -1 27 -15 25 -21 21 -30 18"], [13, "1177 5490 12 23 -2 30 3 30 21 17 30 1 29 -5 11 -21 0 -32"], [13, "1390 5394 1 26 -15 25 -16 14"], [13, "1399 5418 28 -7 18 -3"], [13, "1402 5430 17 16"], [13, "1464 5379 1 26 -16 24 -8 9"], [13, "1476 5406 29 -6 28 -6"], [13, "1480 5425 24 18"], [13, "1476 5457 -28 2 -26 13 -33 10"], [13, "1386 5503 29 0 29 -7 29 -8 15 -1"], [13, "1361 5547 29 -2 29 -7 29 -7 29 -6 29 -4 23 3"], [13, "1423 5480 11 23 -2 29 2 30 16 23 29 5 29 -2 29 -6 13 -20 0 -27"], [5, "796 5798 7 18 -1 25 0 22"], [5, "828 5751 11 18 0 25 0 24 0 24 0 24 -1 24 -1 30"], [5, "886 5752 7 19 -9 23 -11 22 -16 22"], [5, "889 5802 24 -3 24 -6 13 0"], [5, "891 5812 24 21"], [5, "859 5851 10 19 4 24 4 19"], [5, "873 5849 23 0 24 -4 21 5 -4 22 -10 19"], [5, "897 5858 6 21 -4 18"], [5, "880 5909 22 -6 24 -1 13 3"], [5, "1027 5764 7 22 -1 25 -2 24 -3 24 0 15"], [5, "1042 5769 23 -4 9 14 0 24 -1 24 -1 24 -2 24"], [5, "1035 5819 20 -4"], [5, "1037 5871 23 -6"], [5, "1084 5799 23 0 24 -4 24 -4 24 -3 9 2"], [5, "1138 5742 10 18 -2 24 -1 24 0 24 0 25 -1 24 -2 18 -22 -6 -8 -3"], [5, "1090 5829 21 22"], [5, "1244 5794 24 -2 23 -7 16 -2"], [5, "1272 5733 11 16 0 24 0 24 1 24 1 24 2 24 0 21 -29 -8"], [5, "1231 5858 21 -8 19 -15 20 -14 13 -8"], [5, "1365 5750 -8 17 -22 11 -8 5"], [5, "1315 5746 8 20 2 25 16 15 24 0 24 -6 2 -26"], [5, "1326 5829 8 22 -1 24 0 23"], [5, "1336 5837 22 -8 22 0 5 20 1 24 -3 21 -12 -3"], [5, "1336 5861 31 -5"], [5, "1339 5891 23 -5 16 1"], [5, "1512 5777 24 0 23 -6 26 -3"], [5, "1468 5831 24 0 23 -5 24 -5 24 -4 24 -3 25 -3 18 4"], [5, "1541 5825 10 16 1 24 1 24 -11 17 -20 -10"], [5, "1503 5854 -10 22 -9 14"], [5, "1586 5853 20 13 16 20"], [5, "1714 5887 11 16 -8 18 -5 7"], [5, "1843 5737 0 21 -14 20 -12 10"], [5, "1846 5759 24 -4 14 -1"], [5, "1855 5769 13 13"], [5, "1906 5729 1 21 -15 19 -6 6"], [5, "1912 5753 24 -3 22 -4"], [5, "1913 5768 19 16"], [5, "1912 5797 -23 0 -22 10 -26 6"], [5, "1834 5828 24 1 24 -4 23 -6 12 0"], [5, "1814 5860 24 -1 23 -4 24 -4 24 -3 25 -3 16 4"], [5, "1865 5810 8 20 -3 24 1 24 13 19 24 5 24 0 23 -4 10 -17 0 -19"], [5, "2123 5739 22 18"], [5, "2088 5788 23 -2 24 -5 23 -5 24 -2 9 3"], [5, "2117 5788 8 20 -3 24 -11 21 -12 10"], [5, "2142 5787 8 14 0 24 1 24 -2 21 -21 -5"], [5, "2103 5813 -12 27"], [5, "2158 5809 21 13 11 13"], [5, "2057 5749 23 20"], [5, "2032 5811 23 -6 15 9 -8 22 9 22 -2 9"], [5, "2031 5879 22 -3 24 -3 23 9 22 9 23 8 24 5 24 -2 11 -4"], [5, "2324 5795 23 0 24 -5 23 -5 30 -1"], [5, "2374 5739 10 18 -1 24 0 25 1 24 1 24 -11 11 -23 -7"], [5, "2328 5818 19 17"], [5, "2280 5745 24 19"], [5, "2260 5813 23 -6 14 10 -7 22 10 22 -3 10"], [5, "2259 5881 23 -3 23 -2 23 8 23 8 23 7 24 3 24 -4 9 -3"], [5, "2522 5771 8 19 -2 24 -4 24 -7 23 -13 21 -17 17 -12 7"], [5, "2536 5782 22 -8 23 -3 -4 22 -4 24 -3 24 -3 24 2 24 18 14 24 3 23 -5 8 -22 2 -15"], [5, "2769 5766 -22 4 -20 14 -16 8"], [5, "2690 5820 23 -3 23 -6 24 -6 8 0"], [5, "2737 5783 6 17 0 24 0 25 -1 24 -1 24 2 12"], [5, "2736 5816 -8 21 -13 20 -16 19 -6 7"], [5, "2745 5832 17 11"], [5, "2805 5758 10 16 -1 24 -1 25 0 21"], [5, "2784 5805 -6 28"], [5, "2830 5790 22 10 11 12"], [5, "2835 5821 1 20 -10 22 -14 20 -17 17 -19 14 -20 10"], [5, "3002 5751 4 18 -13 23"], [5, "2971 5796 9 21 1 24 0 25 0 24 1 19"], [5, "2984 5797 23 -3 23 -6 20 -3 4 23 2 24 2 24 2 24 0 22 -18 -5"], [5, "2982 5836 22 -7 22 -2"], [5, "2990 5869 22 -7 23 0"], [5, "2988 5902 22 -6 24 -3 13 2"], [5, "3176 5781 24 0 28 -3"], [5, "3151 5818 24 0 24 -4 28 -2"], [5, "3197 5819 -14 19 -13 20 18 1 27 -7"], [5, "3210 5836 14 27"], [5, "3234 5815 23 -1 24 -6 22 -2 -3 23 -4 24 -8 23 -14 16 -20 -14"], [5, "3263 5755 6 20 -5 24 -6 23 -8 23 -11 22 -14 19 -14 15"], [5, "3392 5761 23 19"], [5, "3374 5802 21 13"], [5, "3387 5905 -1 -22 10 -22 10 -22 4 -8"], [5, "3461 5748 10 18 1 24 -3 18"], [5, "3431 5775 16 16"], [5, "3503 5756 -5 17 -14 13"], [5, "3432 5807 9 20 -1 25 -1 24 -5 31"], [5, "3449 5811 22 -4 24 -6 7 20 1 24 2 24 2 24 -12 14 -19 -9"], [5, "3449 5841 24 -5 12 0"], [5, "3447 5867 22 -2 16 -3"], [5, "3644 5769 1 21 -13 20 -12 10"], [5, "3648 5798 24 -2 23 -5 31 -5"], [5, "3623 5843 23 -1 24 -4 24 -4 24 -3 24 -2 13 5"], [5, "3674 5745 12 17 -1 24 -2 24 -2 24 -5 24 -10 22 -17 16 -22 11 -21 6"], [5, "3688 5847 12 20 16 19 17 18 21 9 23 5"], [5, "3876 5915 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "318 6372 18 -19 19 -20 18 -19 19 -19 18 -19 19 -19 24 -10 24 13 19 19 19 19 20 20 10 24 -10 25 -19 19 -19 20 -19 19 -19 19 -19 18 -28 0 -25 -4 -18 -21 -18 -20 -17 -20 -18 -20"], [12, "395 6312 19 19 20 19 19 18 19 19 19 19 17 16"], [12, "445 6464 27 1 27 0 26 0 19 0"], [13, "782 6286 30 -3 38 -8"], [13, "819 6217 12 18 -1 30 -3 29 -3 29 -3 30 -3 29 -4 36"], [13, "820 6286 -10 27 -17 24 -23 27"], [13, "835 6302 11 14"], [13, "902 6203 -5 24 -27 26"], [13, "901 6234 30 -4 -5 19 -11 9"], [13, "858 6267 12 26 3 16"], [13, "866 6265 27 1 30 -6 29 1 -6 26 -8 10"], [13, "881 6304 27 -5 31 -6"], [13, "907 6266 -3 26 -16 25 -30 22"], [13, "892 6317 20 21 6 28 -3 30 -14 22 -26 -13"], [13, "903 6325 -15 23 -24 18 -11 5"], [13, "914 6339 -13 25 -22 20 -29 15"], [13, "954 6309 -9 21 -16 10"], [13, "927 6346 16 23 23 18 37 7"], [13, "1130 6286 21 -8 29 -6 29 -5 27 5 -18 27"], [13, "1111 6276 9 26 -4 29 -7 29 -13 27 -19 22 -17 11"], [13, "1167 6218 11 21 -2 30 -3 30 -7 22"], [13, "1138 6327 30 -3 28 -3 -2 27 -14 26 -20 21 -28 11 -22 5"], [13, "1129 6343 25 14 20 22 22 21 24 17 30 5 18 2"], [13, "1339 6288 28 -6 28 -8"], [13, "1370 6223 11 19 0 30 1 30 1 30 2 29 2 30 -13 16 -19 -9"], [13, "1330 6353 25 -11 23 -19 17 -15"], [13, "1440 6207 25 16"], [13, "1416 6241 -4 35"], [13, "1423 6257 27 -10 29 -6 29 -2 -10 23"], [13, "1433 6271 -17 23 -13 13"], [13, "1431 6285 24 1 -12 27 -17 24 -29 24"], [13, "1420 6297 13 8"], [13, "1410 6316 11 12"], [13, "1469 6280 28 -8 1 20 -9 10"], [13, "1460 6292 25 14 24 16 30 5 14 -1"], [13, "1438 6336 29 -5 18 -2"], [13, "1424 6365 29 -4 29 -7 31 -1"], [13, "1463 6359 9 26 -4 26 -22 -7"], [13, "1430 6382 -13 33"], [13, "1493 6378 27 14 10 13"], [5, "783 6621 22 2 24 -4 24 -4 24 -4 24 -3 24 -2 24 -1 9 5"], [5, "814 6650 9 20 5 27"], [5, "823 6655 23 -3 21 3 -12 25"], [5, "830 6694 22 -7 17 1"], [5, "895 6614 10 13 0 24 0 24 0 24 0 24 -1 25 -17 3 -16 -9"], [5, "1029 6634 10 18 -1 24 -3 24 17 -3 18 -16 17 -16"], [5, "1081 6618 19 18"], [5, "1140 6612 7 21 -5 24 -9 23 -11 21 -17 17 -20 14 -16 7"], [5, "1129 6692 17 16 16 18 2 10"], [5, "1235 6645 24 -2 24 -5"], [5, "1265 6593 9 16 -2 25 -2 24 -1 24 0 24 -1 24 -7 18 -19 -11"], [5, "1225 6698 21 -7 19 -15 17 -11"], [5, "1327 6586 20 16"], [5, "1300 6611 -6 28"], [5, "1310 6621 22 -6 24 -4 24 -1 -8 20"], [5, "1319 6635 -15 18 -12 11"], [5, "1315 6646 20 2 -11 21 -15 19 -19 15 -9 4"], [5, "1302 6660 9 8"], [5, "1295 6673 9 11"], [5, "1345 6642 23 -5 1 15 -8 9"], [5, "1338 6655 19 14 18 15 24 6 14 1"], [5, "1316 6691 24 -2 16 -1"], [5, "1305 6711 24 -1 23 -4 28 1"], [5, "1333 6716 6 21 -4 23 -19 -8"], [5, "1308 6726 -14 26"], [5, "1361 6725 21 12 8 12"], [5, "1457 6673 23 4 24 -4 24 -3 24 -2 24 -2 24 -1 22 7"], [5, "1747 6594 11 18 0 25 2 24 2 24 2 24 2 24 -17 6 -19 -7"], [5, "1709 6660 -9 23 -11 20"], [5, "1800 6652 20 14 18 23"], [5, "1958 6593 -3 18 -14 15"], [5, "1927 6621 11 19 3 24 2 24 1 24 0 25 1 29"], [5, "1943 6645 23 -8 11 -1"], [5, "1947 6680 22 -8 11 -1"], [5, "1906 6724 20 0 22 -11 22 -10 18 -8"], [5, "1995 6613 9 19 -2 24 -14 17"], [5, "2009 6618 21 -10 8 17 2 23 22 6 18 -1"], [5, "1994 6683 24 -4 22 -3 1 22 -9 22 -16 18 -22 11 -17 4"], [5, "1996 6696 20 13 17 18 19 15 20 10 31 2"], [5, "2164 6733 11 17 -8 18 -5 7"], [5, "2243 6691 22 -4 22 -10 21 -11 22 -11 21 -11 18 -2 -5 24 -6 24 -24 -1"], [5, "2315 6588 10 19 1 24 -1 24 -1 25 -1 27"], [5, "2277 6644 12 18 -1 24 3 24 10 21 23 8 24 2 24 0 24 -2 19 -11 -1 -24 -1 -11"], [5, "2479 6616 22 2 24 -4 24 -5 24 -3 24 -3 24 -2 20 5"], [5, "2500 6646 9 20 4 23"], [5, "2513 6644 23 -3 18 7 -11 20"], [5, "2521 6684 23 -6 14 1"], [5, "2576 6610 10 14 0 24 1 24 0 24 -1 24 -4 20 -26 -11"], [5, "2721 6627 11 19 0 24 -3 24 17 -3 17 -17 17 -16"], [5, "2774 6610 20 19"], [5, "2830 6599 7 21 -4 24 -8 23 -11 21 -17 18 -20 14 -15 7"], [5, "2823 6686 17 16 16 18 3 9"], [5, "2961 6612 24 -1 25 -3"], [5, "2952 6632 10 28"], [5, "2956 6630 23 0 23 -4 -2 17"], [5, "2965 6655 23 -5 24 -1"], [5, "2978 6586 8 16 -2 24 -3 24 -1 24 0 12"], [5, "2975 6658 -16 18 -20 14 -8 3"], [5, "2989 6660 15 13"], [5, "3045 6585 0 20 -12 21 -12 15"], [5, "3040 6625 24 -4 22 -3"], [5, "3059 6630 -1 21 -16 18 -24 10"], [5, "3026 6642 18 15 18 16 21 11 22 3"], [5, "2980 6694 24 1 24 -4 17 -1"], [5, "3006 6701 6 19 -5 27"], [5, "3019 6721 23 -5 9 1"], [5, "2970 6713 10 20 3 13"], [5, "2942 6754 23 1 24 -2 24 -2 24 -1 24 -1 21 5"], [5, "3182 6577 1 21 -13 20 -13 11"], [5, "3190 6600 23 -4 15 -2"], [5, "3197 6612 14 13"], [5, "3250 6565 1 21 -14 20 -7 6"], [5, "3252 6593 24 -3 23 -5"], [5, "3255 6606 20 16"], [5, "3258 6631 -23 1 -22 10 -27 7"], [5, "3178 6672 24 0 24 -5 24 -5 13 -1"], [5, "3156 6702 24 -2 24 -4 23 -5 24 -4 24 -2 20 3"], [5, "3209 6648 8 19 -2 24 1 24 12 20 23 5 24 0 24 -4 12 -15 0 -23"], [5, "3365 6642 23 -3 24 -6"], [5, "3399 6588 9 16 -2 24 -1 25 -1 24 0 24 -1 25 -7 17 -20 -9"], [5, "3354 6696 22 -8 19 -15 17 -13"], [5, "3461 6580 20 15"], [5, "3433 6611 -5 28"], [5, "3440 6616 22 -7 23 -5 24 -2 -8 21"], [5, "3450 6633 -15 18 -12 11"], [5, "3447 6642 20 1 -10 22 -15 19 -19 16 -9 5"], [5, "3433 6653 10 7"], [5, "3426 6668 8 10"], [5, "3475 6636 22 -6 2 16 -9 9"], [5, "3469 6652 20 13 19 14 23 5 14 1"], [5, "3447 6683 24 -2 15 -2"], [5, "3434 6711 23 -3 24 -4 28 0"], [5, "3465 6707 7 21 -4 23 -20 -7"], [5, "3442 6724 -13 27"], [5, "3492 6723 21 12 8 12"], [5, "3596 6623 24 -2 23 -6 11 0"], [5, "3624 6563 10 16 -1 25 -1 24 0 24 0 24 1 25 -2 21 -19 -1 -8 -5"], [5, "3581 6685 21 -4 20 -14 21 -12 8 -4"], [5, "3690 6559 9 20 -5 28"], [5, "3706 6586 23 -4 13 1"], [5, "3662 6617 10 21 6 30"], [5, "3673 6613 22 0 24 -3 20 7 -7 23 -5 18"], [5, "3678 6640 22 -5 17 0"], [5, "3679 6664 22 -4 16 0"], [5, "3648 6688 24 0 24 -2 24 -3 24 -1 25 4"], [5, "3688 6663 10 10 0 25 0 24 0 32"], [5, "3875 6742 -10 17 -19 0 -10 -16 7 -17 19 -3 13 21"], [12, "389 7152 -9 -26 -20 -17 -26 -5 -25 9 -17 21 -3 27 10 24 22 15 27 2 23 -12 15 -22 2 -17"], [12, "543 7142 -8 -25 -21 -17 -26 -4 -26 10 -17 22 -3 27 10 25 21 16 26 2 24 -12 14 -22 2 -17"], [12, "469 7270 -9 -25 -20 -17 -27 -4 -25 10 -16 21 -3 27 11 24 22 16 27 2 24 -13 14 -22 3 -17"], [13, "842 7050 28 20"], [13, "805 7100 28 -1 30 -6 18 1"], [13, "826 7123 11 17"], [13, "864 7109 -10 32"], [13, "824 7154 28 -2 37 -7"], [13, "802 7145 7 27 -6 29 -10 28 -19 26"], [13, "862 7163 -19 21 -19 15"], [13, "870 7193 -20 19 -28 20"], [13, "880 7221 -20 20 -21 21 -25 17"], [13, "900 7094 29 -2 29 -5 35 2"], [13, "934 7094 -20 30"], [13, "901 7125 8 27 -1 29 -1 29 1 11"], [13, "909 7130 29 -4 28 1 2 28 1 30 -1 38"], [13, "925 7149 13 22 -2 29 -6 29 -15 25 -32 19"], [13, "947 7234 23 19 16 25"], [13, "1151 7035 -2 25 -20 22 -22 20 -12 7"], [13, "1143 7079 29 -5 15 10 -18 24 -11 11"], [13, "1109 7131 28 -1 29 -7 28 -8 21 13 -17 31"], [13, "1148 7132 5 27 -7 11"], [13, "1102 7185 21 -6 29 -5 29 -5 28 0"], [13, "1089 7129 10 25 -2 29 1 30 11 27 27 12 29 3 30 0 30 -4 29 -6 4 -29 -1 -25"], [13, "1420 7106 28 -2 29 -7 28 -3"], [13, "1418 7048 7 20 -6 30 -6 29 -4 29 16 4 28 -8 30 -5 30 -3 13 18 -6 29 -7 29 -11 27 -24 0 -15 -11"], [13, "1351 7204 29 0 29 -5 30 -5 29 -4 23 5"], [13, "1713 7038 9 25 -7 25"], [13, "1669 7059 19 21"], [13, "1764 7049 -10 21 -12 9"], [13, "1642 7094 -6 28 -3 15"], [13, "1650 7105 28 1 30 -3 29 -4 30 -2 28 6 -16 23"], [13, "1672 7116 12 25 3 16"], [13, "1684 7120 25 0 30 -3 -4 24"], [13, "1690 7151 26 -2 32 -1"], [13, "1661 7176 6 26 -3 30"], [13, "1674 7189 24 -6 30 -3 29 -2 10 22 -4 29 -28 -9"], [13, "1701 7157 9 17 0 30 -2 30 -1 36"], [13, "1934 7066 11 26 -1 29 -3 30 -5 29 -10 28 -15 25 -8 13"], [13, "1959 7076 28 2 29 -4 30 -4 26 7 2 26 0 30 1 30 0 30 1 30 -3 29 -25 -1 -12 -6"], [13, "1970 7127 29 0 38 -6"], [13, "1968 7168 29 1 30 -5 17 2"], [13, "1994 7077 13 7 0 29 -1 30 -1 30 -1 30 -1 39"], [13, "2203 7045 2 25 -16 26 -18 17"], [13, "2209 7073 29 -6 20 -3"], [13, "2218 7084 18 17"], [13, "2282 7030 2 25 -16 25 -10 10"], [13, "2291 7061 29 -4 30 -7"], [13, "2295 7073 26 20"], [13, "2296 7112 -28 1 -27 13 -37 11"], [13, "2196 7161 29 0 29 -6 28 -8 21 -2"], [13, "2167 7203 29 -2 28 -7 29 -6 29 -5 29 -5 31 3"], [13, "2233 7132 11 23 -3 29 1 30 12 26 28 7 30 1 29 -4 23 -12 0 -39"], [13, "2503 7073 26 -2 27 0 -11 26"], [13, "2496 7118 28 -7 35 -3"], [13, "2485 7069 6 25 -5 29 -8 29 -11 28 -14 26 -24 28"], [13, "2486 7161 4 29 -4 32"], [13, "2495 7163 23 -1 29 -4 11 18 -3 30 -23 -1"], [13, "2522 7135 7 25 -2 29 -2 30 -4 30 2 20"], [13, "2590 7112 6 27 -1 30 -2 27"], [13, "2627 7067 13 20 -2 30 -2 29 -1 30 0 30 0 30 -7 25 -32 -16"], [5, "822 7417 2 21 -12 21 -14 14"], [5, "832 7442 23 -6 16 -2"], [5, "837 7454 15 14"], [5, "891 7409 2 20 -13 21 -8 8"], [5, "896 7430 23 -4 25 -6"], [5, "899 7446 21 15"], [5, "897 7473 -22 1 -22 12 -29 10"], [5, "817 7515 24 -1 23 -5 24 -7 15 -2"], [5, "800 7553 23 -2 24 -6 23 -6 24 -5 24 -4 23 1"], [5, "851 7491 10 18 -2 24 1 24 11 21 24 5 24 -1 24 -4 16 -13 -1 -28"], [5, "1053 7441 21 -2 22 2 -10 18"], [5, "1048 7475 23 -6 25 -1"], [5, "1040 7440 6 21 -4 24 -6 23 -9 23 -12 21 -14 15"], [5, "1044 7507 3 23 -2 24"], [5, "1048 7512 19 -1 24 -3 6 18 -3 24 -17 -6"], [5, "1067 7487 5 21 0 24 -2 24 -1 24 1 11"], [5, "1116 7474 6 21 -1 24 0 19"], [5, "1151 7434 9 16 0 24 -1 25 0 24 0 24 1 24 -13 10 -17 -10"], [5, "1274 7445 23 2 24 -3 24 -4 26 -1"], [5, "1302 7448 -2 19 -13 15"], [5, "1236 7487 13 20 3 24 1 24 5 26"], [5, "1248 7493 23 0 24 -5 24 -2 25 -3 24 -2 19 11 -2 24 -3 24 -4 23 -6 27"], [5, "1287 7494 8 16 0 24 0 24 3 11"], [5, "1330 7487 7 20 0 24 -1 25 -4 9"], [5, "1299 7519 20 -4"], [5, "1298 7548 20 -4"], [5, "1265 7579 21 -4 24 -1 24 -1 30 0"], [5, "1456 7481 24 -1 24 -5 20 -1"], [5, "1494 7415 9 15 -2 24 -2 24 -2 24 -2 24 -3 24 -3 23 0 11"], [5, "1493 7490 -8 21 -12 21 -15 19 -11 10"], [5, "1502 7499 16 14"], [5, "1602 7438 -22 5 -26 15"], [5, "1537 7455 6 21 -3 24 -6 23 -9 22 -13 20 -7 7"], [5, "1547 7499 24 -5 21 2 -7 23 -11 22 -16 17 -30 11"], [5, "1541 7514 16 19 13 19 17 18 22 8 11 2"], [5, "1682 7458 23 3 24 -4 24 -4 24 -4 24 -3 24 -2 24 -1 10 6"], [5, "1706 7485 9 21 5 27"], [5, "1719 7490 22 -2 22 3 -13 25"], [5, "1724 7526 23 -6 17 1"], [5, "1791 7453 9 13 0 24 0 24 0 24 -1 24 -1 25 -16 3 -16 -9"], [5, "1919 7470 8 21 -1 24 6 16 22 -15"], [5, "1952 7433 10 14 -1 25 -1 24 -1 24 -2 24 -3 24 -1 21"], [5, "2009 7428 4 20 -10 22 -18 27"], [5, "1994 7488 24 -4 24 -6 18 -3"], [5, "2022 7492 7 20 -5 24 -15 19 -21 12 -20 6"], [5, "1978 7507 17 15 15 19 16 18 20 13 24 6 10 2"], [5, "2145 7444 24 0 23 -4 24 -3 25 -2 29 3"], [5, "2176 7430 13 19 3 15"], [5, "2230 7420 2 21 -7 19"], [5, "2181 7489 23 -5 23 -5 24 -5 9 0"], [5, "2168 7480 8 21 -1 25 -3 23 -8 24 -14 24"], [5, "2140 7484 5 22 21 3"], [5, "2125 7540 22 -3 19 -8"], [5, "2149 7550 -7 23 -11 15"], [5, "2194 7505 32 -3"], [5, "2211 7510 -1 13"], [5, "2197 7533 23 -7 1 16"], [5, "2194 7552 23 -4 10 1"], [5, "2211 7550 0 13"], [5, "2186 7503 6 22 -1 25 -1 24 17 -2 25 -2"], [5, "2221 7465 14 15 5 24 6 23 9 23 11 21 16 18 18 -1 5 -26"], [5, "2267 7502 5 21 -7 23 -11 21 -17 18 -9 8"], [5, "2253 7453 21 15"], [5, "2404 7427 10 20 5 26"], [5, "2415 7431 20 -1 24 -5 15 12 -8 23 -7 8"], [5, "2420 7451 23 -6 15 0"], [5, "2420 7469 22 -4 14 -4"], [5, "2365 7492 24 0 24 -4 24 -4 24 -2 24 -2 22 3"], [5, "2386 7500 6 19 0 24 -3 13"], [5, "2420 7494 6 21 0 24 -1 24 -1 25 3 17"], [5, "2398 7516 19 -5"], [5, "2398 7541 19 -5"], [5, "2369 7562 23 0 23 -9 29 -12"], [5, "2445 7513 24 -3 19 3 -7 22 -13 21 -20 13 -12 2"], [5, "2440 7524 18 14 17 18 19 15 21 7 20 2"], [5, "2656 7425 -6 20 -18 15 -20 10"], [5, "2658 7445 24 0 7 13 -17 17 -19 15 -20 13 -24 11"], [5, "2633 7466 15 14"], [5, "2680 7499 -17 15 -19 15 -25 13"], [5, "2664 7513 24 -4 15 9 -13 20 -16 19 -18 16 -20 12 -23 9 -18 3"], [5, "2636 7535 20 20"], [5, "2880 7436 21 12 6 8"], [5, "2819 7504 24 0 23 -5 24 -4 24 -3 24 -3 24 -3 19 4"], [5, "2867 7521 -2 21 -16 19 -21 13"], [5, "2916 7525 18 17 17 17 3 13"], [5, "3064 7467 24 -1 23 -6 23 -6 11 -1"], [5, "3098 7415 10 17 1 24 0 24 -4 17"], [5, "3071 7511 24 -2 23 -7 14 8 -8 22 -12 21 -19 16 -21 11 -25 5"], [5, "3075 7524 20 11 19 15 19 15 21 12 24 4 30 -1"], [5, "3331 7416 9 20 -4 20"], [5, "3301 7433 18 16"], [5, "3374 7418 -7 17 -10 9"], [5, "3276 7464 -3 22 -1 13"], [5, "3284 7468 23 -1 24 -5 23 -5 24 -4 24 2 -12 21"], [5, "3306 7480 11 20 3 13"], [5, "3318 7479 20 -1 23 -5 -1 20"], [5, "3321 7504 21 -3 26 -3"], [5, "3298 7531 7 20 0 25"], [5, "3310 7535 19 -7 24 -4 24 -4 10 17 -1 24 -24 -4"], [5, "3335 7512 9 13 1 25 0 24 1 30"], [5, "3504 7430 9 20 -1 24 -2 24 -5 24 -8 23 -12 21 -5 7"], [5, "3516 7432 23 1 24 -4 24 -4 21 6 0 23 1 24 0 24 1 24 1 25 -6 22 -25 -10"], [5, "3532 7475 24 -1 29 -6"], [5, "3526 7509 24 -1 23 -4 13 0"], [5, "3549 7437 10 6 0 24 0 24 -1 25 -1 24 0 28"], [5, "3751 7428 0 21 -14 19 -11 10"], [5, "3756 7448 23 -4 14 -1"], [5, "3759 7457 13 13"], [5, "3810 7416 0 21 -20 24"], [5, "3814 7439 24 -3 21 -4"], [5, "3819 7454 19 16"], [5, "3817 7480 -23 1 -22 9 -24 7"], [5, "3745 7515 24 0 23 -4 24 -6 10 0"], [5, "3720 7550 24 -1 24 -5 24 -4 24 -3 24 -2 13 3"], [5, "3769 7494 8 19 -2 24 1 24 14 18 24 4 24 -1 23 -5 6 -20 0 -14"], [5, "3958 7567 11 16 -8 18 -5 8"], [5, "4048 7516 23 3 24 -4 24 -3 24 -3 24 -2 24 -2 19 7"], [5, "4309 7423 5 20 -11 22 -12 21 -13 20 -10 11"], [5, "4308 7464 30 -8"], [5, "4296 7490 23 -5 13 -3"], [5, "4284 7523 24 -6 20 -6"], [5, "4305 7493 9 20 0 25 8 11 14 -13"], [5, "4372 7457 23 -5 24 -6 3 20 -7 17"], [5, "4371 7479 24 -5 23 -6 24 -5 12 1"], [5, "4375 7495 24 -5 26 -4"], [5, "4375 7512 24 -5 24 -4"], [5, "4373 7534 22 -4 23 -6 21 0"], [5, "4385 7415 11 17 0 24 1 24 1 24 1 24 1 27"], [5, "4334 7475 21 -6 -5 24 9 14 -4 23 -10 23 -14 17"], [5, "4341 7538 23 6 21 12 22 11 24 4 29 -4"], [5, "4502 7497 24 -3 23 -7 24 -5"], [5, "4533 7428 10 18 -1 25 -1 24 -2 24 -2 24 17 -4 22 -19"], [5, "4582 7483 23 -1 24 -5 23 -6 3 19 -3 23 -4 24 -8 23 -16 7 -13 -9"], [5, "4603 7486 4 20 -8 23 -12 21 -17 18 -23 17"], [5, "4727 7488 24 -3 23 -8 13 -2"], [5, "4757 7427 10 18 -1 24 0 24 1 24 0 24 0 24 -2 18 -28 -9"], [5, "4712 7553 18 -7 19 -16 18 -16 12 -10"], [5, "4822 7423 -1 21 -14 20 -11 10"], [5, "4825 7453 23 -6 2 15 -15 21"], [5, "4794 7492 11 20 5 20"], [5, "4806 7492 22 -1 23 -7 22 2 -3 24 -8 12"], [5, "4781 7538 24 -2 24 -5 24 -3 24 -4 23 2"], [5, "4829 7495 7 20 -4 23 -10 22 -17 17 -18 9"], [5, "4835 7535 16 17 15 19 23 8 14 3"], [5, "4997 7580 -10 17 -19 0 -11 -16 8 -17 19 -3 13 21"], [12, "436 7927 8 26 8 25 10 25 24 10 24 11 8 11 -26 9 -26 9 -18 17 -11 25 -11 25 -11 -14 -8 -25 -8 -26 -24 -12 -25 -12 -15 -12 26 -9 26 -9 21 -15 11 -25 11 -25 5 -13"], [13, "831 7896 4 25 -14 26 -15 25 -18 24 -10 10"], [13, "826 7964 5 29 -1 29 -2 30 -1 39"], [13, "907 7887 25 15"], [13, "878 7924 29 -1 29 -7 28 -4"], [13, "884 7948 16 33"], [13, "896 7945 27 -4 24 6 -10 12"], [13, "904 7974 27 -9 19 1"], [13, "860 7990 -3 28 -3 15"], [13, "871 8005 29 -7 29 -6 29 -5 24 7 -15 17"], [13, "879 8024 28 -3 29 -7 25 1"], [13, "913 8024 7 25 0 29 -17 13 -16 -8"], [13, "1075 7957 29 -3 29 -8 11 -1"], [13, "1066 7990 9 26 16 8 28 -11 11 -7"], [13, "1136 7970 7 26 -3 24"], [13, "1095 7901 13 20 2 29 1 30 0 29 -2 30 2 28 25 -15 14 -11"], [13, "1155 7923 29 -3 29 -6 29 -5 23 3"], [13, "1193 7923 -2 33"], [13, "1167 7954 11 27 0 30 -3 29 2 13"], [13, "1178 7964 28 -4 28 -4 7 27 2 29 3 30 -1 19"], [13, "1194 7978 13 22 -2 30 -4 29 -13 27 -23 19 -24 8"], [13, "1224 8065 23 19 18 26"], [13, "1427 7903 4 22 -16 30"], [13, "1389 7958 11 26 2 30 0 29 0 30 2 25"], [13, "1410 7963 28 -3 29 -8 24 -4 5 28 2 30 2 30 2 29 2 30 -23 -6"], [13, "1414 8007 27 -9 28 -2"], [13, "1408 8047 27 -8 29 -1"], [13, "1413 8090 28 -8 29 -4 17 2"], [13, "1650 7947 29 1 38 -4"], [13, "1608 7993 29 1 29 -5 29 -4 12 2"], [13, "1674 8003 -18 22 -15 25 16 6 28 -9 12 -2"], [13, "1692 8020 17 25 1 10"], [13, "1719 7993 29 0 29 -7 28 -4 2 24 -5 29 -8 29 -13 26 -24 -4 -12 -9"], [13, "1759 7912 8 25 -6 29 -7 29 -10 28 -12 26 -16 25 -25 28"], [13, "1892 7969 30 -2 28 -8 20 -1"], [13, "1926 7894 12 19 -1 30 -1 29 0 30 1 29 2 30 -5 26 -29 -17"], [13, "1870 8040 26 -4 24 -18 25 -16 17 -10"], [13, "2009 7903 26 15 7 11"], [13, "1985 7966 30 0 29 -6 28 -2"], [13, "1992 8001 15 29"], [13, "2048 7988 7 23 -10 28 -11 19"], [13, "1963 8065 29 1 30 -3 29 -3 30 -2 25 6"], [13, "2203 7938 27 1 30 -6 29 -5 29 -5 23 1"], [13, "2257 7891 11 22 -2 30 -7 26"], [13, "2221 7972 13 20 3 30 2 29 8 34"], [13, "2234 7977 29 -1 28 -9 18 13 0 30 1 29 2 30 -5 9"], [13, "2243 8008 26 -10 16 0"], [13, "2250 8035 26 -9 14 0"], [13, "2253 8063 26 -9 16 0"], [13, "2175 8094 29 3 29 -5 30 -4 29 -3 30 -3 30 -3 28 6"], [5, "821 8276 23 0 24 -4 24 -5 18 -2"], [5, "819 8306 11 19 4 24 5 19"], [5, "832 8305 18 0 24 -5 23 -4 10 17 -6 24 -4 21"], [5, "845 8336 24 -5 19 -1"], [5, "859 8310 8 19 -4 24"], [5, "843 8362 23 -6 26 -6"], [5, "796 8341 11 21 -1 24 10 14 23 -7 24 -5 24 -5 24 -2 12 -5"], [5, "923 8332 9 17 -2 24 -3 24 -1 13"], [5, "1039 8257 1 19 -12 21 -13 20 12 9 14 -4"], [5, "1060 8290 -4 20 -15 19 -15 18 12 7 25 -9"], [5, "1011 8396 21 -4 21 -13 21 -13"], [5, "1083 8309 23 -3 23 -8 11 0"], [5, "1078 8341 23 -3 23 -7 31 -6"], [5, "1089 8252 14 16 2 24 4 24 5 23 8 23 11 22 14 20 20 11 7 -22 2 -17"], [5, "1143 8337 -4 22 -14 19 -19 15 -29 13"], [5, "1122 8257 22 19"], [5, "1266 8402 11 16 -8 18 -5 8"], [5, "1391 8273 0 21 -17 22"], [5, "1397 8291 24 -5 9 0"], [5, "1401 8297 12 7"], [5, "1443 8263 2 21 -14 23"], [5, "1451 8284 23 -6 15 -2"], [5, "1454 8294 14 7"], [5, "1403 8320 14 9"], [5, "1445 8305 -7 23"], [5, "1353 8344 24 -1 24 -5 24 -4 24 -3 24 -4 24 -3 15 4"], [5, "1389 8355 7 22 -1 25 -3 27"], [5, "1398 8361 22 -5 7 20 1 24 1 24 -20 -1"], [5, "1403 8383 14 -4"], [5, "1399 8404 18 -5"], [5, "1449 8362 6 21 2 26"], [5, "1465 8345 12 19 2 24 2 24 -9 15 -16 -7"], [5, "1622 8273 23 17"], [5, "1610 8301 20 13 7 10"], [5, "1579 8350 23 2 24 -3 24 -2 25 -1 24 -1 24 -1 23 5"], [5, "1666 8259 13 15 -4 24 -3 24 -3 24 -8 23 -13 20 -19 15 -22 10 -15 3"], [5, "1685 8375 19 16 17 17 7 16"], [5, "1836 8406 11 17 -8 17 -5 8"], [5, "1953 8264 7 21 -2 24 -2 25 -2 23 -4 24 -3 24 0 9"], [5, "1962 8271 21 2 24 -2 24 -2 24 -1 17 7 -2 24 -2 25 -1 24 -1 24 -1 24 -4 24 0 8"], [5, "1985 8280 10 30"], [5, "1995 8281 21 -1 19 5 -8 9"], [5, "2000 8305 21 -2 17 1"], [5, "1986 8318 4 22 -3 27"], [5, "1989 8319 24 -2 19 6 -1 24 -2 20"], [5, "2000 8334 6 20 -7 23 -17 17 -14 4"], [5, "2017 8376 19 20"], [5, "1953 8410 18 -3 24 -1 24 -1 24 0 13 0"], [5, "2176 8318 24 -1 24 -5 23 -7 21 -2"], [5, "2172 8344 12 20 5 17"], [5, "2182 8351 23 -9 11 14 -7 10"], [5, "2195 8376 31 -7"], [5, "2162 8408 21 0 22 -10 28 -13"], [5, "2215 8270 17 14 5 23 7 24 8 22 9 23 12 21 15 18 19 15 13 -12 3 -19"], [5, "2282 8335 2 22 -9 23 -13 20 -18 16 -14 10"], [5, "2262 8275 25 17"], [5, "2444 8261 20 14 6 11"], [5, "2381 8319 24 1 24 -4 24 -3 24 -3 24 -1 24 -1 14 5"], [5, "2453 8339 23 6 11 15 -7 23 -10 22 -16 13 -24 -15"], [5, "2450 8321 -1 19 -13 20 -16 19 -18 16 -20 13 -11 5"], [5, "2601 8318 24 -2 23 -6 13 -1"], [5, "2629 8261 11 15 1 24 -1 25 0 24 -1 24 -1 24 -1 31"], [5, "2635 8321 -4 24 -12 21 -14 20 -8 9"], [5, "2643 8336 17 20"], [5, "2685 8285 22 1 24 -5 25 -1"], [5, "2701 8314 24 0 27 -4"], [5, "2701 8344 24 -3 24 0"], [5, "2718 8321 6 20 -4 28"], [5, "2693 8375 23 0 25 -4 23 2"], [5, "2671 8279 9 18 1 24 0 24 0 25 -1 24 2 23 23 -7 24 -2 24 -1 24 4"], [5, "2855 8410 11 16 -8 18 -5 8"], [5, "2978 8273 1 21 -13 20 -12 12"], [5, "2985 8298 23 -6 14 -2"], [5, "2995 8304 14 13"], [5, "3041 8264 1 20 -13 20 -7 7"], [5, "3049 8288 24 -4 22 -5"], [5, "3050 8300 20 15"], [5, "3054 8325 -22 1 -22 11 -26 9"], [5, "2977 8366 24 0 23 -6 23 -7 13 -1"], [5, "2955 8400 23 -3 24 -5 24 -6 23 -4 24 -4 18 2"], [5, "3005 8345 9 19 -2 24 1 24 14 19 24 3 24 -2 24 -5 9 -17 0 -20"], [5, "3241 8265 9 18 -1 25 1 25"], [5, "3215 8302 -11 22 -6 9"], [5, "3278 8289 21 12 13 17"], [5, "3186 8366 23 1 24 -3 24 -4 24 -4 31 0"], [5, "3241 8341 8 20 -5 23 -12 21 -19 15 -23 7"], [5, "3255 8369 12 19 16 18 17 17 20 11 28 4"], [5, "3431 8264 2 21 -13 20 -13 20 -16 18 -7 6"], [5, "3418 8315 2 23 -2 24 -3 24 -3 30"], [5, "3490 8258 20 13"], [5, "3462 8286 23 0 24 -4 23 -1"], [5, "3466 8301 11 27"], [5, "3476 8302 23 -2 19 7 -9 8"], [5, "3480 8330 23 -5 15 1"], [5, "3447 8339 -4 22 -3 12"], [5, "3456 8352 24 -5 24 -3 24 -3 18 8 -13 11"], [5, "3459 8366 23 -1 24 -4 20 2"], [5, "3486 8369 4 21 -1 24 -15 9 -12 -7"], [5, "3657 8286 21 21"], [5, "3744 8264 -3 17 -18 13"], [5, "3660 8329 24 1 24 -4 24 -4 10 0"], [5, "3619 8364 23 1 24 -4 24 -3 24 -2 25 -2 24 -1 22 1 9 3"], [5, "3687 8259 15 15 -2 24 0 24 0 24 -1 24 0 24 0 24 0 28"], [5, "3917 8272 -22 4 -21 13 -18 8"], [5, "3841 8327 23 -1 24 -5 23 -5 11 0"], [5, "3883 8291 6 17 1 24 0 24 0 24 -1 25 3 16"], [5, "3888 8323 -7 22 -13 20 -16 18 -7 8"], [5, "3896 8342 18 12"], [5, "3955 8263 10 16 0 24 -1 25 1 24"], [5, "3936 8315 -5 29"], [5, "3988 8302 21 10 13 14"], [5, "3988 8328 2 20 -10 22 -14 20 -17 17 -20 15 -21 10"], [5, "4134 8260 5 17 -14 27"], [5, "4099 8302 10 20 2 25 2 24 1 24 2 27"], [5, "4114 8305 23 -3 23 -7 22 -2 6 15 4 24 3 24 3 24 2 25 -10 8 -9 -2"], [5, "4117 8346 22 -8 25 -3"], [5, "4122 8376 22 -7 26 -2"], [5, "4122 8415 22 -7 24 -4 17 1"], [5, "4326 8288 23 0 29 -3"], [5, "4299 8326 23 0 24 -4 31 -2"], [5, "4347 8331 -15 18 -12 20 15 2 30 -8"], [5, "4363 8344 14 28"], [5, "4384 8325 23 -1 23 -5 22 -2 0 21 -5 24 -7 23 -12 20 -25 -14"], [5, "4418 8262 6 20 -5 24 -6 24 -8 22 -11 22 -14 20 -17 18"], [5, "4577 8249 25 16"], [5, "4530 8288 23 -1 24 -4 24 -3 24 -3 24 -1 9 3"], [5, "4565 8293 6 20 -1 32"], [5, "4606 8286 5 21 0 24 2 10"], [5, "4544 8305 -9 22 -9 15"], [5, "4624 8305 22 11 14 15"], [5, "4548 8359 24 0 24 -6 20 6 -11 21 -15 19 -20 14 -23 8 -21 2"], [5, "4560 8377 21 12 18 16 19 14 22 10 24 1 12 0"], [5, "4744 8300 24 -3 24 -6 9 0"], [5, "4724 8341 23 -2 23 -8 30 -6"], [5, "4766 8251 10 15 0 24 -2 25 -1 24 -5 23 -10 22 -17 18 -18 9"], [5, "4780 8353 17 24"], [5, "4812 8261 8 21 0 25 -3 24 -1 20"], [5, "4823 8266 23 -1 22 -1 4 21 0 24 0 25 -2 21"], [5, "4836 8285 10 17 -3 24 -3 24 -7 23 -12 21 -18 16 -18 9"], [5, "4842 8343 6 22 -3 24 9 21 23 4 24 -3 8 -19 0 -18"], [5, "4989 8285 24 -2 25 -6"], [5, "4982 8304 12 27"], [5, "4989 8307 22 -1 24 -5 -1 17"], [5, "4994 8332 22 -7 25 -2"], [5, "5004 8259 9 15 0 24 0 24 0 24 1 12"], [5, "5009 8332 -15 19 -26 18"], [5, "5023 8336 17 12"], [5, "5072 8257 2 21 -10 22 -11 15"], [5, "5073 8294 24 -4 22 -4"], [5, "5086 8297 0 20 -14 20 -23 11"], [5, "5057 8309 19 13 19 16 21 9 24 2"], [5, "5016 8365 24 -1 24 -4 17 -2"], [5, "5043 8372 7 19 -3 27"], [5, "5057 8393 23 -7 9 0"], [5, "5006 8386 11 20 5 13"], [5, "4978 8428 24 0 24 -4 24 -2 24 -3 24 -2 20 4"], [5, "5239 8418 -9 17 -20 1 -10 -16 8 -17 19 -3 12 21"], [14, "278 2079 31 0 30 0 31 0 31 0 31 0 32 -1 32 0 31 -1 32 -2 31 -1 31 -2 30 -1 30 -1 29 0 29 0 29 1 28 1 28 2 29 2 28 3 29 2 29 2 29 1 29 1 30 0 30 0 30 0 31 0 30 -1 30 0 29 0 30 1 29 0 29 1 29 1 28 1 29 0 30 0 29 0 30 -2 30 -1 31 -3 32 -2 31 -3 32 -2 32 -2 32 -1 32 -1 32 0 31 1 31 1 30 1 31 1 29 0 30 1 30 0 29 0 30 0 29 -1 30 0 31 0 30 0 31 1 30 2 31 1 30 2 30 3 30 2 30 2 29 1 29 1 28 1 28 -1 28 -1 28 -1 28 -2 28 -1 29 -2 29 -1 30 -1 30 0 30 0 31 0 31 0 31 0 31 -1 30 0 31 -1 31 -2 30 -1 30 -2 30 -2 30 -2 29 0 30 -1 30 0 31 1 31 2 31 2 31 2 32 2 32 2 32 2 31 1 32 0 31 1 31 0 30 -1 30 0 29 0 29 0 29 1 28 1 29 1 28 1 29 1 29 1 29 0 30 0 29 0 30 -2 31 -2 30 -2 30 -2 29 -3 30 -2 29 -2 29 -1 29 0 29 0 28 0 29 1 29 0 29 1 29 0 30 1 31 -1 31 0 31 -1 32 0 32 0 32 0 31 0 32 1 32 2 31 1 30 3 31 2 30 2 29 2 30 2 30 1 30 0 30 0 30 -1 30 -2 31 -1 31 -1 31 -1 30 -1 31 -1 31 0 30 0 30 0 29 1 29 -1 28 0 29 -1 28 -1 27 -2 28 -2 29 -2 28 -2 29 -2 29 -1 30 0 30 0 30 1 31 2 31 1 30 2 31 2 31 2 30 1 30 1 30 1 29 0 30 0 29 4 30 5 27 13 27 14 22 21 23 23 17 26 15 28 10 30 6 31 4 30 2 30 1 29 2 29 0 28 0 28 0 28 -1 27 -1 28 -1 29 -1 29 -1 29 -1 30 -1 31 -1 30 0 31 0 30 0 30 0 30 0 29 0 29 0 29 -1 30 -1 29 -1 30 -1 31 -2 31 -2 32 -1 32 -2 32 -1 32 -1 33 0 32 0 31 1 31 1 30 1 30 2 29 1 29 2 29 2 29 1 29 1 30 1 30 0 30 1 30 0 30 -1 30 0 30 0 30 0 28 1 29 0 28 1 28 1 27 1 28 2 29 1 29 0 29 1 31 0 31 0 31 -1 32 -1 31 -2 32 -2 31 -2 31 -2 31 -2 30 -1 30 -2 30 -1 30 0 30 0 31 0 31 0 31 1 31 0 32 0 32 1 31 0 31 -1 31 0 30 -1 29 0 29 -1 28 0 27 -1 28 1 28 0 28 1 29 1 29 2 30 2 30 2 30 2 30 2 31 2 30 1 29 1 30 0 29 0 29 0 28 -1 30 -1 29 -1 30 -1 31 0 31 -1 32 -1 32 0 32 0 33 0 32 1 32 0 31 0 31 0 30 -1 30 0 29 -2 29 -1 29 -2 30 -2 29 -1 30 -2 31 -2 30 -1 31 -1 30 0 30 0 30 1 29 1 29 1 28 2 28 1 27 2 28 1 28 1 28 1 29 0 30 0 30 0 31 0 31 0 32 0 31 0 31 1 31 1 31 1 30 1 30 1 30 2 30 1 30 1 31 1 30 1 32 0 31 -1 32 -1 32 -1 32 -2 31 -2 32 -1 30 -2 30 -2 29 -1 29 -1 28 -1 28 0 28 0 28 0 29 0 29 0 29 0 30 0 30 0 30 0 30 -1 30 -1 30 -1 29 -1 29 0 28 -1 29 0 29 0 29 1 29 1 30 1 31 2 31 2 32 2 32 2 33 2 32 2 32 1 32 1 31 0 30 0 30 0 30 -1 30 -1 29 0 30 -1 29 -1 31 0 30 0 31 0 30 1 31 -5 30 -4 30 -13 26 -13 26 -21 20 -22 20 -26 13 -29 11 -30 5 -32 3 -31 0 -32 -1 -32 0 -32 0 -31 1 -30 1 -30 1 -30 1 -30 1 -29 1 -28 0 -29 0 -29 0 -29 -1 -29 0 -29 0 -30 1 -30 1 -30 1 -30 2 -30 2 -30 3 -30 2 -29 1 -30 1 -29 1 -28 0 -29 -1 -28 -1 -28 -2 -29 -2 -29 -2 -29 -1 -29 -1 -30 -1 -31 0 -31 -1 -31 1 -32 0 -32 0 -31 -1 -32 -1 -31 -1 -31 -1 -31 -2 -30 -1 -31 -2 -30 -1 -29 -1 -30 0 -30 1 -30 1 -31 2 -30 2 -31 3 -31 2 -32 2 -31 1 -31 1 -31 1 -30 0 -30 0 -30 -1 -29 0 -29 0 -28 0 -29 0 -28 1 -28 1 -28 1 -28 1 -29 1 -29 0 -29 -1 -30 -1 -30 -1 -30 -3 -31 -2 -30 -2 -31 -3 -30 -2 -30 -1 -30 -1 -29 0 -30 0 -29 1 -29 1 -30 0 -30 1 -30 1 -30 0 -31 0 -31 -1 -32 0 -32 0 -32 -1 -32 1 -32 0 -32 2 -31 1 -31 2 -30 3 -30 2 -30 2 -29 2 -30 1 -29 0 -29 0 -29 -1 -29 -1 -30 -1 -30 -2 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 0 -29 0 -29 0 -28 0 -29 -1 -28 -2 -28 -2 -28 -2 -29 -1 -29 -2 -29 -1 -29 -1 -31 0 -30 1 -31 1 -32 2 -31 2 -32 2 -31 2 -31 2 -31 1 -31 1 -30 0 -30 0 -30 0 -30 0 -30 0 -30 0 -31 0 -30 1 -31 1 -31 2 -31 1 -32 1 -31 1 -31 0 -32 -1 -30 -1 -31 -2 -30 -2 -30 -2 -29 -3 -28 -2 -29 -2 -28 -1 -28 -1 -28 0 -29 0 -28 1 -29 1 -29 0 -30 1 -30 0 -30 -1 -30 0 -31 -1 -30 0 -30 -1 -30 0 -29 0 -29 1 -30 1 -29 2 -29 3 -29 2 -29 2 -30 3 -30 1 -31 1 -31 1 -31 -3 -32 -6 -30 -10 -29 -15 -26 -18 -23 -23 -20 -23 -15 -28 -12 -27 -5 -30 -4 -29 1 -30 0 -30 1 -31 1 -30 0 -32 0 -31 1 -32 0 -33 -1 -32 0 -31 0 -32 -1 -30 0 -30 0 -30 0 -28 1 -29 1 -28 1 -28 2 -28 2 -29 2 -29 2 -29 2 -30 1 -30 1 -30 1 -30 0 -30 0 -30 -1 -29 -1 -28 -1 -29 -1 -28 -1 -29 -1 -29 -1 -29 -1 -30 0 -30 0 -32 0 -31 0 -33 0 -32 0 -32 0 -32 -1 -32 0 -31 -2 -30 -1 -31 -2 -29 -1 -30 -2 -30 -1 -29 -2 -30 -1 -31 0 -30 0 -31 1 -31 1 -31 1 -31 1 -30 2 -29 2 -30 1 -28 2 -28 1 -28 1 -27 0 -28 0 -28 0 -28 0 -29 0 -30 0 -30 0 -31 0 -30 1 -31 1 -31 1 -31 1 -30 1 -30 2 -30 0 -30 1 -30 0 -29 0 -30 -1 -31 -1 -31 -2 -32 -1 -32 -2 -32 -2 -32 -2 -32 -2 -32 -1 -31 -1 -31 -1 -30 0 -29 0 -29 0 -29 1 -28 0 -28 1 -29 0 -29 0 -29 -1 -30 0 -30 -1 -30 0 -30 -1 -30 -1 -30 0 -29 0 -29 1 -28 1 -28 1 -28 1 -29 2 -28 2 -30 2 -30 2 -30 2 -31 2 -32 0 -32 1 -32 0 -32 0 -32 -1 -31 -1 -31 -1 -31 -1 -30 0 -30 -1 -30 0 -29 0 -30 0 -31 0 -31 0 -31 0 -31 0 -31 0 -31 0 -31 -1 -30 -1 -30 -2 -28 -1 -29 -2 -28 -2 -27 -2 -28 -1 -28 -2 -28 0 -28 -1 -29 0 -30 1 -30 1 -31 1 -30 2 -31 1 -31 1 -30 2 -30 1 -30 0 -29 1 -29 0 -30 0 -30 0 -30 0 -31 0 -31 0 -32 1 -32 0 -32 1 -33 2 -32 1 -31 2 -32 1 -30 1 -30 1 -30 1 -29 0 -28 -1 -29 -1 -29 -1 -29 -1 -29 -2 -30 -2 -30 -2 -30 -2 -30 -1 -30 -1 -30 -1 -29 0 -29 0 -28 0 -28 0 -28 1 -28 0 -29 0 -28 -1 -30 0 -29 -1 -31 -1 -31 -1 -32 -1 -32 0 -32 -1 -32 0 -31 0 -31 1 -31 4 -30 6 -29 11 -28 16 -27 19 -24 23 -22 26 -19 28 -15 29 -12 30 -6 30 -5 30 -3 30 -2 29 -2 4 0"], [9, "470 9341 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "400 9418 -22 -22 -20 -23 -19 -25 -15 -27 1 -31 28 -1 24 18 7 -15 -1 -31 -1 -31 4 -29 28 -4 10 27 1 31 0 29 0 -30 -1 -31 1 -31 25 -13 16 22 1 31 0 30 0 13 -1 -30 14 -24 25 12 2 32 0 31 -1 32 -3 31 -9 30 -17 26 -26 15 -30 -3 -27 -8"], [11, "720 9457 50 2 50 1 50 2 50 2 50 1 50 1 50 1 50 -1 50 0 50 -1 50 -2 50 -2 50 -2 50 -2 50 -3 50 -2 49 -4 50 -3 50 -4 50 -3 50 -4 50 -3 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 0 50 0 50 1 50 1 50 2 50 1 50 2 49 2 50 2 18 1"], [3, "856 9216 38 2 39 -6 38 -6 27 -2"], [3, "847 9268 18 32 6 39 7 29"], [3, "877 9267 31 0 39 -7 38 -4 11 31 -10 38 -6 28"], [3, "894 9309 39 -6 29 -1"], [3, "918 9269 10 32 -6 38"], [3, "887 9356 38 -9 40 -8"], [3, "816 9324 17 35 -2 40 19 19 38 -9 39 -7 40 -6 39 -3 13 -6"], [3, "1023 9312 13 30 -4 39 -6 39 -2 18"], [3, "1191 9234 37 1 39 -6 39 -6 40 -4 39 -3 47 6"], [3, "1291 9159 3 35 -13 38 -18 35 -20 34 -25 31 -41 31"], [3, "1258 9297 0 40 -4 52"], [3, "1272 9294 29 2 39 -6 39 -5 16 28 -2 40 -20 14 -21 -13"], [3, "1307 9249 15 18 0 40 0 39 -1 40 0 40 -1 37"], [3, "1629 9237 38 -1 38 -9 31 -2"], [3, "1628 9168 8 28 -9 38 -9 38 -6 39 30 -6 39 -8 39 -6 39 2 -3 38 -11 38 -12 38 -27 20 -29 -21"], [3, "1540 9364 38 0 40 -7 39 -6 40 -4 20 7"], [3, "2028 9215 -1 34 -21 24"], [3, "2039 9250 39 -6 50 -11"], [3, "2067 9175 15 30 -3 39 -8 40"], [3, "2001 9300 39 -3 38 -8 39 -6 41 3"], [3, "2047 9305 -1 34 -24 30 -19 14"], [3, "2084 9294 8 33 -1 39 31 20 38 -6 6 -34 1 -19"], [3, "1946 9184 36 32"], [3, "1910 9293 38 -10 23 13 -13 36 9 50"], [3, "1906 9395 37 -4 38 1 37 13 38 13 38 11 39 5 50 -11"], [3, "2272 9252 39 -4 38 -11 21 -2"], [3, "2329 9164 17 28 -3 39 -2 40 0 39 0 39 0 40 -10 30 -45 -19"], [3, "2250 9358 34 -12 31 -25 32 -23 14 -10"], [3, "2395 9198 39 0 38 -10 8 24 -21 34 -26 29 -32 23 -38 13"], [3, "2402 9219 32 19 30 26 32 24 37 12 44 0"], [3, "2393 9340 39 -1 38 -9 18 0"], [3, "2374 9391 38 0 39 -5 40 -6 47 4"], [3, "2435 9295 14 23 1 39 0 40 -1 40 0 23"], [12, "420 9944 -19 -18 -19 -19 -16 -21 -13 -23 1 -25 25 -1 22 17 6 -14 0 -27 -1 -27 3 -26 25 -5 9 24 0 26 1 26 -1 -28 -2 -28 1 -27 21 -12 15 19 0 27 1 27 0 11 0 -27 12 -21 23 10 3 27 1 27 0 26 -2 27 -8 26 -14 22 -23 14 -27 -3 -25 -7"], [13, "842 9760 29 1 29 -4 30 -5 16 0"], [13, "809 9825 29 -1 29 -4 30 -4 29 -3 30 -2 18 6"], [13, "882 9763 8 25 -6 29 -8 29 -13 26 -19 23 -24 17 -14 6"], [13, "890 9830 8 25 -2 30 7 28 29 8 29 0 26 -11 1 -34"], [13, "1100 9744 28 -4 0 19 -5 26 11 27 -27 0"], [13, "1079 9734 9 26 -1 30 -1 29 -3 30 -6 29 -4 28"], [13, "1176 9742 26 -8 28 3 -6 29 -9 28 -2 13"], [13, "1170 9781 33 -7"], [13, "1172 9810 33 -3"], [13, "1155 9737 9 27 -1 30 -2 29 -3 30 -5 29 4 22 33 -22"], [13, "1234 9812 -10 21 -17 12"], [13, "1169 9810 18 24 19 23 21 21 26 12 23 4"], [13, "1385 9736 29 2 30 -4 29 -5 26 -1"], [13, "1385 9769 14 24 4 29 6 27"], [13, "1403 9774 23 1 29 -5 29 -4 14 19 -8 28 -7 30"], [13, "1418 9809 30 -4 25 -1"], [13, "1435 9780 9 24 -5 31"], [13, "1408 9843 29 -6 33 -7"], [13, "1351 9822 13 25 -2 30 10 19 29 -7 29 -5 29 -5 30 -2 21 -5"], [13, "1516 9809 11 22 -4 29 -4 30 -2 19"], [13, "1633 9744 28 1 30 -5 29 -4 29 -3 30 -3 30 1 11 4"], [13, "1711 9692 1 26 -12 28 -14 26 -16 25 -20 22 -23 20 -15 9"], [13, "1682 9793 -1 29 -6 29 1 11"], [13, "1687 9794 21 1 30 -4 29 -4 15 18 -2 29 -12 19 -20 -13"], [13, "1716 9763 11 14 -1 29 -2 30 -2 30 -2 29 -2 33"], [5, "802 10139 24 0 23 -2 -5 23 -8 23 -13 20 -19 15 -21 6"], [5, "800 10161 18 17 16 17 17 27"], [5, "865 10130 23 -1 24 -5 6 16 -7 23 -10 22 -14 20 -19 15 -14 7"], [5, "862 10157 16 15 13 20 14 20 16 18 22 9 17 4"], [5, "1010 10147 24 -2 23 -6 15 -1"], [5, "1040 10086 9 17 -1 24 0 24 -1 24 1 25 0 24 -3 21 -26 -11"], [5, "1000 10205 21 -6 20 -14 20 -13 12 -7"], [5, "1137 10105 -10 17 -22 9 -8 5"], [5, "1087 10095 7 22 1 24 17 15 24 1 23 -5 2 -25"], [5, "1091 10179 7 22 -2 24 -1 22"], [5, "1098 10189 23 -7 22 1 3 21 0 24 -7 18 -9 -3"], [5, "1102 10218 30 -4"], [5, "1100 10243 23 -4 15 2"], [5, "1254 10128 24 -1 24 -5 23 -6 22 -2"], [5, "1248 10152 12 20 5 18"], [5, "1261 10154 23 -8 11 13 -7 11"], [5, "1269 10187 21 -7 9 0"], [5, "1239 10218 22 0 22 -10 29 -14"], [5, "1290 10075 17 13 5 24 6 23 8 23 9 23 12 21 15 20 18 15 15 -9 5 -21"], [5, "1359 10143 2 22 -9 22 -13 20 -18 16 -16 12"], [5, "1342 10078 25 17"], [5, "1482 10096 24 21"], [5, "1465 10138 21 17"], [5, "1480 10242 -2 -22 10 -23 11 -28"], [5, "1544 10083 21 14"], [5, "1516 10116 23 -2 24 -5 24 -6 12 1"], [5, "1578 10121 27 17"], [5, "1533 10123 -5 19 -14 12"], [5, "1551 10133 -2 20 -3 15 23 -7 12 -2"], [5, "1576 10146 14 15"], [5, "1545 10175 -2 20 -16 18 -18 16 -13 6"], [5, "1541 10204 3 23 10 13 22 -17"], [5, "1608 10186 -19 6 -10 7"], [5, "1556 10188 19 13 19 16 20 12 29 1"], [5, "1700 10133 24 -2 23 -7 12 -1"], [5, "1730 10087 4 21 -8 23 -9 23 -9 22 21 0 28 -5"], [5, "1736 10152 6 21 0 25 -1 24 0 24 2 13"], [5, "1690 10217 22 -3 23 -9 24 -12"], [5, "1791 10102 6 20 -9 22 -12 22 -13 18"], [5, "1802 10124 13 19 17 17 22 9 12 3"], [5, "1823 10186 -20 5 -16 15"], [5, "1771 10183 5 21 0 24 10 20 24 3 23 -8 3 -21 0 -10"], [5, "1981 10088 -22 3 -22 11 -16 6"], [5, "1905 10142 23 -1 24 -7 30 -4"], [5, "1948 10101 6 16 -1 24 0 24 -1 25 -2 24 3 23"], [5, "1946 10143 -7 23 -13 20 -17 17 -9 6"], [5, "1956 10156 18 19"], [5, "2021 10066 -3 19 -16 18 -21 18"], [5, "2019 10095 24 -3 -3 20 -16 19 -18 15 -17 9"], [5, "2002 10115 14 10"], [5, "2045 10147 -17 16 -17 17 -20 13"], [5, "2033 10162 24 -5 8 15 -13 20 -14 20 -17 17 -20 13 -22 10 -11 2"], [5, "2010 10182 17 16"], [5, "2156 10119 24 -1 29 -5"], [5, "2127 10162 24 0 23 -6 31 -3"], [5, "2177 10162 -12 19 -11 22 17 0 28 -9"], [5, "2194 10177 17 27"], [5, "2217 10153 23 -2 23 -6 22 -3 1 21 -2 24 -5 24 -10 21 -26 -14"], [5, "2243 10087 8 19 -3 24 -3 24 -6 24 -9 22 -12 21 -15 18"], [5, "2398 10086 0 21 -13 21 -13 20 26 2"], [5, "2412 10117 -5 20 -15 19 -14 18 19 0 14 -5"], [5, "2360 10217 22 -3 22 -11 13 -8"], [5, "2462 10079 22 17"], [5, "2439 10110 -6 22 -2 9"], [5, "2448 10115 21 0 23 -5 24 2 -12 21"], [5, "2443 10140 -4 21 -21 24"], [5, "2435 10176 2 24 -2 24 -3 25"], [5, "2461 10156 24 -1 31 -4"], [5, "2482 10166 -16 16"], [5, "2457 10184 4 23 -2 24 0 12"], [5, "2467 10182 24 -2 22 1 -1 24 -2 24 -3 19"], [5, "2468 10207 30 -4"], [5, "2463 10239 23 -5 12 1"], [5, "2617 10089 22 11 7 10"], [5, "2584 10142 23 -1 24 -5 32 -3"], [5, "2628 10171 22 6 -3 21 -8 23 -15 15 -19 -12"], [5, "2619 10149 -1 20 -13 21 -15 19 -24 22"], [5, "2686 10084 6 20 -7 23 -13 20 -8 11"], [5, "2680 10148 23 -4 24 -7 14 0"], [5, "2699 10149 8 19 -6 23 -12 21 -19 15 -17 5"], [5, "2667 10172 18 16 14 20 17 18 21 11 25 5"], [5, "2836 10223 11 16 -8 18 -5 7"], [5, "2960 10129 24 2 24 -4 23 -5 32 -4"], [5, "2999 10070 10 20 -5 23 -8 23 -10 22 -13 21 -14 19 -18 17 -19 14 -8 5"], [5, "2986 10176 23 0 24 -4 22 -2"], [5, "3010 10178 6 21 -5 20"], [5, "2960 10229 24 1 24 -3 24 -2 24 -2 29 5"], [5, "3152 10101 23 3 24 -3 24 -4 24 -2 24 -2 24 -2 26 8"], [5, "3232 10103 6 21 -1 24 0 24 -1 24 -1 24 -2 26"], [5, "3242 10140 19 12 21 18"], [5, "3442 10072 -4 21 -17 17 -23 14"], [5, "3439 10102 24 -4 16 6 -15 19 -9 10"], [5, "3404 10136 9 20 -1 24 -5 23 -11 22 -21 18"], [5, "3420 10143 22 -1 21 -4 24 -5 16 8 -1 24 0 25 0 24 -1 23 -19 3 -10 -3"], [5, "3431 10171 24 0 28 -4"], [5, "3427 10197 23 0 24 -4 13 -1"], [5, "3446 10143 7 14 0 24 -1 24 -2 32"], [5, "3623 10078 2 21 -11 22 -12 21 27 0"], [5, "3646 10114 -3 20 -14 20 -12 19 19 -1 14 -6"], [5, "3599 10216 22 -4 20 -13 13 -9"], [5, "3688 10072 23 17"], [5, "3671 10102 -3 23 -2 9"], [5, "3676 10107 20 -1 24 -6 23 1 -9 22"], [5, "3680 10132 -1 21 -20 26"], [5, "3670 10170 5 23 0 25 0 26"], [5, "3694 10148 23 -3 32 -6"], [5, "3720 10156 -14 18"], [5, "3696 10172 7 22 0 25 2 13"], [5, "3702 10175 23 -4 23 0 2 24 1 24 -2 20"], [5, "3710 10198 29 -5"], [5, "3708 10227 22 -7 13 0"], [5, "3856 10075 22 10 10 10"], [5, "3820 10139 23 -2 23 -5 24 -6 11 2"], [5, "3865 10163 23 6 0 20 -7 24 -12 20 -25 -13"], [5, "3860 10141 0 19 -11 21 -14 19 -17 18 -9 8"], [5, "3924 10070 7 19 -5 23 -12 22 -9 14"], [5, "3919 10134 23 -5 24 -7 16 -1"], [5, "3940 10139 9 19 -5 23 -10 22 -18 16 -20 9"], [5, "3909 10164 18 15 16 19 16 18 21 13 23 5 9 2"], [5, "4062 10102 10 21 1 24 -1 24 -5 23 -8 23 -10 18"], [5, "4077 10105 23 -6 5 22 2 24 1 24 2 24 1 24 -15 10 -12 -6"], [5, "4076 10143 16 -4"], [5, "4075 10176 21 -4"], [5, "4150 10078 24 17"], [5, "4126 10119 24 0 23 -6 33 -2"], [5, "4153 10149 -14 18 -16 17"], [5, "4179 10133 22 11 9 9"], [5, "4173 10159 7 20 -8 23 -18 16 -25 9"], [5, "4133 10175 19 14 16 18 19 15 21 9 23 2"], [5, "4320 10086 24 -1 22 -6 19 -1"], [5, "4310 10100 13 22"], [5, "4319 10105 22 -7 24 -5 19 4 -9 8"], [5, "4324 10120 24 -6 24 -4 14 -1"], [5, "4339 10071 9 18 0 24 -3 14"], [5, "4290 10133 -5 30"], [5, "4293 10136 20 -1 24 -5 24 -4 24 -4 24 -4 12 12 -14 13"], [5, "4308 10148 10 22"], [5, "4313 10151 22 -7 -3 14"], [5, "4318 10164 24 -4"], [5, "4356 10140 9 21"], [5, "4364 10142 23 -6 -2 12"], [5, "4365 10156 28 -4"], [5, "4309 10178 24 1 24 -5 24 -4 9 -1"], [5, "4314 10196 23 0 24 -5 25 -3"], [5, "4330 10170 8 21 0 14"], [5, "4357 10164 5 21 -4 17"], [5, "4297 10215 24 -1 23 -5 24 -3 24 -3 17 3"], [5, "4335 10218 -19 14 -19 14 -25 11"], [5, "4333 10227 0 24 18 -3 13 -9"], [5, "4396 10214 -11 13"], [5, "4358 10212 19 15 20 14 22 9 28 2"], [5, "4488 10154 23 4 24 -2 24 -2 24 -1 24 -2 25 0 29 8"], [5, "4799 10086 9 16 0 24 -4 21"], [5, "4817 10119 22 -7 17 1"], [5, "4767 10150 10 20 5 25"], [5, "4784 10151 23 0 24 -5 18 9 -11 20"], [5, "4789 10192 20 -6 24 -3 16 2"], [5, "4758 10205 -9 22 -9 16"], [5, "4782 10210 12 24"], [5, "4818 10205 14 25"], [5, "4849 10201 18 16 14 23"], [5, "4969 10099 19 -10 23 -2 3 20 -4 24 -2 17"], [5, "4970 10125 26 -6"], [5, "4969 10152 22 -7 10 -4"], [5, "4951 10088 10 21 2 24 0 24 -1 24 3 22 21 -12 19 -10"], [5, "4997 10165 17 17 8 14"], [5, "5057 10113 20 -1 22 -4 3 22 -1 24 -8 23 -23 -7"], [5, "5041 10113 11 8 1 24 1 24 1 24 0 25 1 24 1 24"], [5, "5239 10138 23 -2 24 -7 30 -4"], [5, "5259 10079 12 17 0 24 -2 25 -5 23 -14 20 -16 10"], [5, "5276 10144 15 18 16 19 7 17"], [5, "5196 10091 23 20"], [5, "5176 10150 22 -8 11 13 -3 22 7 24"], [5, "5176 10215 23 -4 23 -2 23 6 23 7 24 6 24 2 27 -8"], [5, "5446 10242 -10 17 -19 1 -11 -16 8 -18 19 -2 13 21"], [12, "328 10602 27 -1 26 -1 27 -1 26 -2 27 -1 26 -2 27 -2 11 15 1 26 1 26 1 27 1 26 2 27 1 27 -3 23 -27 1 -27 1 -27 2 -26 1 -27 2 -27 1 -27 2 -8 -20 -1 -28 -2 -27 -2 -27 -1 -28 -2 -27 -2 -27 -1 -19"], [12, "326 10677 27 -2 27 -2 28 -2 27 -2 27 -2 27 -1 27 -2 11 -1"], [12, "334 10737 27 -1 27 -2 27 -2 27 -1 27 -2 27 -1 26 -2 11 -1"], [12, "400 10596 1 27 2 27 1 26 2 27 1 26 2 26 2 27 0 11"], [13, "868 10589 22 18"], [13, "951 10563 -4 23 -10 11"], [13, "861 10636 29 -4 28 -7 29 -7 21 2"], [13, "901 10556 13 22 -1 30 1 30 0 29 1 30 2 14"], [13, "907 10635 -12 26 -19 22 -17 14"], [13, "932 10651 26 15 14 18"], [13, "818 10558 30 24"], [13, "787 10635 28 -7 18 9 -9 27 14 27 -3 13"], [13, "790 10723 28 -5 29 -4 28 9 28 9 29 7 29 2 33 -9"], [13, "1115 10544 6 24 -13 26 -15 25 -17 24 -17 18"], [13, "1112 10609 5 29 1 30 -1 29 -1 30 2 16"], [13, "1179 10535 8 24 -10 28 -13 28 -17 25"], [13, "1175 10615 28 -10 29 -9 24 7 -19 27"], [13, "1194 10628 14 20 2 29 1 30 1 30 -24 -4 -11 -6"], [13, "1162 10671 -6 29 -6 15"], [13, "1235 10665 23 19 15 24"], [13, "1348 10649 28 -6 28 -10 11 -1"], [13, "1377 10565 13 15 -1 29 -1 30 -2 30 -6 27"], [13, "1338 10716 26 -3 26 -14 26 -15"], [13, "1402 10665 28 -7 27 -13 26 -14 25 -15 15 12 -6 29 -8 28 -23 -8"], [13, "1465 10545 12 24 -2 30 -3 30 -4 29 -5 37"], [13, "1432 10604 7 25 -2 30 -1 29 10 28 25 15 29 5 29 -3 27 -11 5 -29 1 -24"], [13, "1643 10554 10 26 -2 30 -2 30 -3 29 -5 30 -5 29 1 16"], [13, "1657 10564 28 1 29 -4 30 -2 30 -2 21 8 0 25 -1 30 -1 30 0 29 0 30 -2 28 -2 27"], [13, "1703 10574 -5 26 -20 22 -16 13"], [13, "1705 10604 29 -7 4 16 -17 24 -23 19 -27 12 -15 3"], [13, "1692 10620 22 17 24 18 28 10 13 -1"], [13, "1710 10663 19 16"], [13, "1704 10690 26 28"], [13, "1647 10738 18 -5 30 -1 29 -1 30 -1 23 4"], [13, "1966 10597 29 0 29 -5 25 -2"], [13, "1957 10537 7 21 -7 29 -6 29 -6 30 21 -1 29 -5 29 -4 29 2 4 24 -8 29 -8 28 -17 24 -29 -20"], [13, "1891 10687 29 2 29 -5 29 -4 30 -3 18 6"], [13, "2218 10616 29 -2 29 -6 29 -8 13 20 -13 28"], [13, "2185 10671 30 0 29 -7 29 -5 29 -3 30 -3 27 6 -6 29 -9 28 -21 6 -14 -7"], [13, "2258 10554 13 1 0 30 0 29 1 30 0 29 0 30 1 30 0 38"], [13, "2326 10566 25 23"], [13, "2502 10558 0 26 -17 24 -13 12"], [13, "2508 10581 29 -5 14 0"], [13, "2508 10598 15 15"], [13, "2580 10551 1 25 -23 31"], [13, "2586 10578 28 -6 23 -2"], [13, "2583 10594 25 19"], [13, "2539 10612 -3 25 -19 22 -23 20 -25 17 -26 12"], [13, "2557 10627 19 13 23 19 26 15 29 4 14 1"], [13, "2515 10675 29 -1 38 -5"], [13, "2492 10711 23 25"], [13, "2529 10699 16 21"], [13, "2581 10692 -1 24 -23 32"], [13, "2478 10753 29 1 30 -4 29 -2 30 -2 34 5"], [5, "866 10918 9 16 0 24 -5 23"], [5, "881 10956 23 -7 17 1"], [5, "828 10986 10 20 4 27"], [5, "846 10986 23 0 23 -5 21 7 -13 22"], [5, "852 11028 21 -5 24 -3 18 2"], [5, "816 11040 -10 22 -10 16"], [5, "844 11049 12 24"], [5, "880 11042 13 27"], [5, "913 11040 18 16 14 24"], [5, "1042 10926 0 21 -12 21 -10 20 25 -2"], [5, "1054 10960 -4 21 -15 19 -11 19 23 -5 9 -4"], [5, "1011 11053 21 -4 21 -13 11 -6"], [5, "1103 10918 22 16"], [5, "1083 10952 -6 30"], [5, "1087 10954 21 -1 23 -5 23 3 -14 19"], [5, "1085 10981 -3 20 -19 23"], [5, "1082 11012 3 24 -1 24 -1 22"], [5, "1104 10995 24 -2 29 -5"], [5, "1127 11001 -14 16"], [5, "1103 11018 5 22 -1 24 1 10"], [5, "1111 11019 23 -3 20 2 1 24 -2 24 -2 14"], [5, "1112 11041 29 -5"], [5, "1109 11069 23 -6 10 0"], [5, "1272 10924 22 11 9 9"], [5, "1241 10984 23 -2 23 -6 24 -5 9 1"], [5, "1282 11006 23 5 -2 21 -7 23 -13 18 -22 -12"], [5, "1277 10987 0 19 -11 21 -14 19 -17 18 -7 6"], [5, "1340 10915 7 20 -5 23 -12 21 -8 12"], [5, "1338 10982 24 -5 23 -7 15 -1"], [5, "1360 10981 9 19 -5 23 -10 22 -18 15 -18 8"], [5, "1325 11011 18 16 16 18 16 18 21 11 29 5"], [5, "1459 10929 9 21 1 24 0 24 -4 24 -8 23 -10 18"], [5, "1476 10935 22 -7 6 22 2 24 2 25 2 24 2 24 -15 10 -13 -5"], [5, "1476 10972 16 -4"], [5, "1473 11008 21 -4"], [5, "1546 10907 24 16"], [5, "1523 10954 24 -1 23 -6 24 -4 8 0"], [5, "1547 10975 -13 18 -16 18"], [5, "1575 10965 21 10 10 10"], [5, "1572 10989 7 20 -7 23 -18 16 -25 10"], [5, "1533 11006 19 13 16 18 19 16 22 9 23 1"], [5, "1736 10921 24 0 23 -4 15 0"], [5, "1731 10936 10 21"], [5, "1741 10940 23 -6 24 -3 14 9 -7 3"], [5, "1742 10956 24 -4 24 -2 11 0"], [5, "1762 10905 7 20 -1 24 -4 11"], [5, "1706 10967 -7 27"], [5, "1715 10971 20 0 24 -3 24 -3 24 -2 24 -2 0 17 -9 7"], [5, "1723 10978 8 22"], [5, "1730 10981 23 -4 -5 12"], [5, "1734 11000 23 -2"], [5, "1765 10977 8 21"], [5, "1779 10978 23 -4 -3 11"], [5, "1779 10992 27 -1"], [5, "1725 11013 24 1 24 -3 29 -2"], [5, "1727 11024 24 2 24 -4 21 -1"], [5, "1746 11001 6 22 -1 13"], [5, "1770 10995 4 22 -5 14"], [5, "1707 11041 23 0 24 -3 25 -2 24 0 11 3"], [5, "1747 11048 -19 12 -21 13 -22 8"], [5, "1745 11056 -2 24 19 -3 11 -7"], [5, "1803 11047 -11 11"], [5, "1764 11046 18 16 19 15 22 10 23 2"], [5, "1915 10976 24 -2 23 -6 24 -4 24 -5 24 -4 24 -4 19 4"], [5, "1978 10912 11 20 -5 24 -8 22 -10 23 -12 20 -16 19 -17 16 -17 12"], [5, "1969 11019 5 23 5 24 3 12"], [5, "1977 11023 22 -8 23 -7 21 5 -3 23 -8 13"], [5, "1985 11067 21 -7 23 -5 18 0"], [5, "2165 10917 4 20 -11 22 -13 20 -14 20 -16 16"], [5, "2152 10974 6 23 -1 24 -2 24 -2 24 2 9"], [5, "2182 10944 7 21 1 24 -3 25 0 16"], [5, "2193 10946 23 -3 15 11 -2 24 1 24 -2 28"], [5, "2201 10967 9 18 -1 24 -4 24 -12 21 -24 11"], [5, "2212 11045 18 22"], [5, "2249 10964 5 21 0 31"], [5, "2273 10923 11 17 -1 25 -1 24 1 24 1 24 0 25 -10 14 -18 -10"], [5, "2358 10988 24 -5 28 -7"], [5, "2376 10926 11 11 1 25 1 24 0 24 -3 18"], [5, "2355 11046 22 -3 21 -12 17 -10"], [5, "2399 11002 23 -6 21 -11 21 -12 21 -11 6 18 -4 24 -11 12 -11 -5"], [5, "2446 10907 11 19 0 24 0 25 -1 24 -2 26"], [5, "2421 10955 6 20 0 25 2 24 11 21 21 11 24 3 24 -3 19 -14 0 -24 -1 -12"], [5, "2605 10926 8 22 0 24 0 24 -1 24 -2 24 -1 32"], [5, "2615 10929 22 1 24 -2 25 -2 24 -2 15 7 0 25 0 24 1 24 1 24 2 24 -3 23 2 13"], [5, "2653 10939 -3 21 -16 18 -10 9"], [5, "2658 10965 24 -6 1 15 -13 20 -19 14 -28 9"], [5, "2651 10972 18 13 20 14 22 8 11 0"], [5, "2666 11006 15 13"], [5, "2658 11031 21 22"], [5, "2617 11069 15 -4 24 -1 24 0 24 -1 15 4"], [5, "2820 10933 9 21 0 25 -1 24 -1 24 -3 25 0 26"], [5, "2837 10936 22 1 24 -4 24 -3 24 -2 12 11 0 24 0 24 1 24 1 24 2 25 -2 25"], [5, "2872 10949 -4 20 -16 19 -9 7"], [5, "2870 10966 24 -6 0 15 -14 20 -19 15 -25 9"], [5, "2862 10976 18 14 21 13 30 5"], [5, "2880 11011 14 11"], [5, "2873 11035 20 20"], [5, "2834 11074 16 -4 24 -2 24 -2 24 -1 11 3"], [5, "3024 10976 23 -2 24 -6 16 -2"], [5, "3057 10916 10 16 0 24 0 24 -1 24 -1 25 -2 24 -1 30"], [5, "3062 10975 -6 22 -13 21 -14 19 -12 12"], [5, "3071 10988 9 13"], [5, "3107 10964 24 -1 23 -5 9 1"], [5, "3092 11003 24 0 24 -4 23 -3 23 3"], [5, "3124 11004 7 17 1 24 -1 24 -19 -3 -9 -3"], [5, "3101 11029 -13 28"], [5, "3155 11024 18 16 9 17"], [5, "3286 11059 10 16 -8 18 -5 7"], [5, "3374 10942 23 2 24 -3 24 -4 24 -3 24 -2 25 -2 26 6"], [5, "3401 10968 10 21 5 25"], [5, "3412 10971 23 -2 19 5 -11 22"], [5, "3423 11011 22 -6 15 1"], [5, "3478 10939 10 13 1 24 0 24 0 24 0 25 -1 24 -20 -5 -10 -6"], [5, "3637 10923 5 21 -12 21 -12 21 -20 22"], [5, "3633 10976 5 23 1 24 0 24 1 29"], [5, "3663 10932 12 20 6 22"], [5, "3676 10936 21 -2 24 -6 9 16 -10 14"], [5, "3687 10968 22 -2 23 -1"], [5, "3657 11002 24 -2 23 -5 24 -5 24 -4 15 3"], [5, "3699 10969 7 13 2 24 2 24 2 24 2 31"], [5, "3700 11000 -12 21 -16 18 -18 13"], [5, "3711 11000 15 18 17 17 22 8 16 2"], [5, "3847 10952 23 1 24 -5 24 -5 23 -6 10 0"], [5, "3891 10909 7 19 -8 23 -10 22 -12 21 -14 20 -15 19 -18 17 -7 6"], [5, "3851 10993 10 22 -1 24 -2 24 1 24"], [5, "3893 10983 22 -2 23 -8 9 11 -16 19"], [5, "3919 11002 15 17 5 24 1 24 -8 22 -24 -8"], [5, "3873 11035 24 -2 23 -6 24 -4 24 -4 17 3"], [5, "4089 10945 23 -1 24 -5 23 -6 17 -2"], [5, "4163 10963 1 22 -9 22 -15 19 -18 16 -15 10"], [5, "4115 10987 20 14 20 14 18 16 11 15"], [5, "4072 10945 9 14 1 24 1 24 0 24 0 24 -1 24 18 2 24 -4 24 -2 24 -3 24 0 8 3"], [5, "4278 10996 23 -5 28 -7"], [5, "4300 10942 10 16 0 24 0 24 -4 31"], [5, "4269 11051 22 -4 21 -11 16 -9"], [5, "4341 10979 23 -3 24 -7 21 -5"], [5, "4332 11006 9 21 3 12"], [5, "4341 11010 22 -7 -2 19"], [5, "4342 11031 25 -6"], [5, "4317 11060 22 -3 22 -11 12 -6"], [5, "4361 10927 13 16 3 24 5 24 6 23 9 23 13 20 17 17 13 -11 3 -23"], [5, "4413 10987 1 21 -11 21 -14 20 -21 20"], [5, "4395 10929 22 14"], [5, "4529 10971 24 -2 23 -6 24 -5 7 18 -9 20"], [5, "4501 11016 24 -1 23 -6 24 -4 24 -3 25 -3 18 9 -5 24 -8 23 -24 -6"], [5, "4556 10926 10 1 1 24 2 24 1 24 1 24 2 24 1 24 2 25"], [5, "4614 10932 20 18"], [5, "4756 10927 0 21 -13 20 -10 9"], [5, "4769 10946 24 -5 10 0"], [5, "4768 10959 13 11"], [5, "4820 10924 2 21 -18 24"], [5, "4828 10943 23 -6 17 -2"], [5, "4823 10957 19 15"], [5, "4793 10971 -2 20 -16 18 -18 16 -20 14 -19 9"], [5, "4807 10984 16 11 20 14 21 12 32 3"], [5, "4774 11022 24 -1 30 -5"], [5, "4759 11052 18 20"], [5, "4787 11038 12 16"], [5, "4824 11033 -1 20 -17 25"], [5, "4744 11087 24 1 24 -4 24 -2 24 -2 25 4"], [5, "4945 11009 23 2 24 -4 24 -3 24 -3 24 -3 24 -1 18 6"], [5, "5205 10923 3 20 -11 21 -12 21 -15 20 -11 11"], [5, "5205 10966 31 -6"], [5, "5187 10992 24 -4 14 -2"], [5, "5175 11024 24 -4 21 -5"], [5, "5195 10995 8 20 -1 24 7 14 15 -13"], [5, "5265 10962 24 -3 23 -6 4 20 -8 18"], [5, "5263 10983 24 -4 23 -5 24 -4 13 2"], [5, "5269 11004 24 -4 26 -2"], [5, "5269 11020 24 -5 25 -2"], [5, "5261 11041 22 -3 24 -5 21 1"], [5, "5280 10925 10 16 -1 24 1 25 0 24 0 24 0 28"], [5, "5230 10981 22 -5 -5 24 7 15 -4 22 -10 22 -15 18"], [5, "5230 11047 22 7 20 13 21 12 23 7 32 -3"], [5, "5409 10951 11 20 5 19"], [5, "5424 10959 22 -9 10 14 -8 16"], [5, "5428 10988 27 -6"], [5, "5432 10992 7 20 0 24 -3 16"], [5, "5446 11013 16 -5"], [5, "5403 11014 11 19 0 24"], [5, "5397 11068 22 -1 22 -11 22 -11"], [5, "5489 10943 9 16 0 24 0 24 -3 24 -8 22 -17 17 -18 9"], [5, "5470 10980 15 16"], [5, "5462 11031 21 -9 9 -9"], [5, "5517 10922 11 17 -3 24 -2 24 0 25 0 24 4 24 20 11 24 -3 7 -20 0 -11"], [5, "5548 10959 -3 18 -11 12"], [5, "5531 11009 21 12 5 9"], [5, "5633 10960 24 -1 23 -8 14 -1"], [5, "5662 10922 4 21 -8 23 -8 22 -6 22 23 -5 25 -4"], [5, "5666 10977 6 22 0 24 -1 24 -1 24 2 19"], [5, "5619 11045 22 -2 22 -10 27 -12"], [5, "5706 10971 24 -2 23 -7 16 -2"], [5, "5695 11006 23 -3 23 -5 24 -5 29 1"], [5, "5728 10917 9 19 -4 24 -3 24 -5 23 1 20 23 -6 21 1 -13 21 -11 20"], [5, "5724 11053 18 16 17 23"], [5, "5894 11082 -9 17 -19 0 -11 -15 8 -18 19 -2 12 20"], [12, "391 11417 -26 0 -27 1 -21 6 2 27 0 27 1 16"], [12, "465 11421 28 0 27 0 22 6 1 27 1 27 0 15"], [12, "319 11570 0 26 1 27 6 21 27 -1 27 -1 15 0"], [12, "544 11565 1 28 0 27 -5 22 -27 1 -27 1 -15 1"], [13, "958 11402 -27 3 -27 12 -22 8"], [13, "866 11468 29 -2 29 -6 29 -4 29 -3 13 3"], [13, "911 11423 11 20 -1 30 -4 16"], [13, "887 11501 13 25 7 27"], [13, "890 11498 28 1 29 -6 10 19 -10 15"], [13, "905 11534 27 0 30 1"], [13, "820 11403 25 16 6 9"], [13, "794 11477 29 -7 18 9 -6 29 11 36"], [13, "799 11555 28 -5 29 -2 28 10 28 11 28 8 30 5 32 -7"], [13, "1158 11389 2 25 -16 25 -19 23 -21 21 -23 18 -25 15"], [13, "1171 11418 15 19 20 22 21 20 27 11 37 5"], [13, "1122 11490 29 0 30 -6 15 0"], [13, "1103 11525 13 23 6 29 4 18"], [13, "1124 11527 27 1 30 -5 27 4 -3 28 -11 12"], [13, "1133 11578 25 1 29 -4 24 2"], [13, "1376 11436 9 27 -1 30 -3 30 -5 29 -3 25"], [13, "1389 11441 20 3 30 -4 29 -4 30 -4 14 9 1 30 1 30 0 30 0 29 -7 28 -32 -13"], [13, "1434 11382 14 21 -3 29 -5 29 -10 29 -17 24 -22 14"], [13, "1446 11478 19 17 21 27"], [13, "1704 11356 30 21"], [13, "1646 11404 -5 26 -5 25"], [13, "1660 11412 27 -1 29 -6 30 -5 29 -4 17 15 -16 17"], [13, "1682 11433 -6 24 -26 22"], [13, "1738 11434 27 11 15 16"], [13, "1712 11457 -1 24 -18 24 -21 21 -23 18 -33 17"], [13, "1726 11479 20 18 25 16 26 15 28 5 26 1"], [13, "1672 11537 14 22 9 37"], [13, "1688 11535 27 0 29 -6 24 8 -13 29"], [13, "1699 11575 27 0 29 -5 18 3"], [5, "789 11843 23 3 24 -5 24 -3 24 -3 24 -3 24 -3 30 6"], [5, "1050 11760 3 20 -11 21 -13 21 -14 19 -11 11"], [5, "1052 11801 30 -7"], [5, "1030 11826 24 -4 14 -2"], [5, "1023 11858 24 -4 21 -4"], [5, "1044 11831 8 21 -2 24 7 12 16 -13"], [5, "1112 11797 23 -3 24 -5 3 20 -9 17"], [5, "1107 11818 24 -4 23 -5 24 -3 12 2"], [5, "1114 11837 24 -3 26 -3"], [5, "1110 11858 24 -4 24 -3"], [5, "1108 11876 22 -3 24 -5 21 1"], [5, "1126 11760 11 17 -1 24 -1 24 0 24 0 25 0 27"], [5, "1075 11819 22 -5 -6 23 8 15 -4 23 -11 21 -14 17"], [5, "1074 11881 22 8 21 13 21 12 23 5 30 -3"], [5, "1234 11811 24 -1 23 -7 14 0"], [5, "1265 11754 9 16 0 24 0 25 0 24 1 24 1 25 -9 15 -18 -12"], [5, "1220 11871 22 -4 19 -14 21 -13 11 -7"], [5, "1329 11760 21 13 4 7"], [5, "1310 11815 24 0 23 -5 21 -1"], [5, "1313 11841 12 22"], [5, "1358 11827 5 19 -8 23 -8 13"], [5, "1293 11890 24 1 24 -3 24 -2 24 -1 18 5"], [5, "1541 11780 24 -3 23 -6 9 0"], [5, "1517 11821 24 -1 24 -5 23 -6 23 -1"], [5, "1541 11833 -3 22 -15 18 -11 7"], [5, "1568 11820 5 21 -2 24 14 17 24 0 12 -16 1 -19"], [5, "1490 11753 24 19"], [5, "1454 11821 23 -3 21 1 -9 22 6 23 -1 17"], [5, "1453 11889 22 -1 24 -3 23 9 22 9 22 8 24 6 24 -2 16 -4"], [5, "1714 11904 11 17 -8 18 -5 7"], [5, "1926 11760 -22 -1 -23 10 -23 7 -13 2"], [5, "1849 11799 24 -1 23 -5 24 -6 12 -1"], [5, "1808 11841 23 -1 23 -5 24 -5 24 -5 24 -3 23 -4 26 3"], [5, "1878 11774 4 16 -8 23 -8 23 -10 22 -13 20 -15 19 -18 17 -10 8"], [5, "1866 11850 4 24 0 24 -2 24 1 11"], [5, "1875 11852 21 -2 24 -6 9 15 1 24 2 25 -7 16 -9 -2"], [5, "1877 11881 22 -8 11 1"], [5, "1877 11904 22 -7 12 0"], [5, "1879 11923 22 -7 22 -1"], [5, "2040 11780 24 1 24 -4 16 -1"], [5, "2065 11789 -2 19 -14 19 19 1 28 -5"], [5, "2088 11808 15 24"], [5, "2041 11864 23 0 24 -5 10 0"], [5, "2067 11834 7 20 0 25 -4 8"], [5, "2030 11897 22 2 23 -7 23 -7 11 -4"], [5, "2120 11806 7 19 0 24 -1 24"], [5, "2152 11770 11 16 0 24 -1 24 0 25 1 24 0 24 -14 7 -16 -10"], [5, "2287 11786 24 -1 26 -4"], [5, "2276 11803 11 29"], [5, "2282 11803 22 0 23 -4 0 18"], [5, "2288 11830 23 -6 25 0"], [5, "2302 11760 9 15 -2 24 -2 24 -1 24 1 15"], [5, "2305 11829 -15 18 -20 14 -9 3"], [5, "2316 11838 16 13"], [5, "2370 11762 2 21 -12 21 -12 15"], [5, "2365 11801 24 -3 23 -2"], [5, "2384 11805 0 20 -15 19 -26 11"], [5, "2354 11813 18 15 18 16 20 12 26 5"], [5, "2307 11872 24 2 24 -4 19 0"], [5, "2335 11876 6 19 -5 28"], [5, "2349 11899 24 -5 10 0"], [5, "2296 11890 11 20 4 15"], [5, "2267 11931 24 2 24 -2 24 -2 24 0 24 -1 24 5"], [5, "2493 11787 24 -3 13 9 -12 20"], [5, "2500 11828 22 -8 9 1"], [5, "2488 11818 5 22 3 17 23 -4 8 17 -4 24 -8 23 -19 1 -11 -7"], [5, "2604 11785 -4 19 -23 19"], [5, "2536 11844 24 -2 23 -5 24 -4 22 2"], [5, "2553 11771 10 16 1 24 0 24 -1 25 -1 24 -2 24 13 3 17 -15"], [5, "2571 11850 15 17 17 18 19 14 24 4"], [5, "2770 11765 1 19 -15 19 -16 17"], [5, "2718 11819 11 19 2 24 1 24 4 23"], [5, "2726 11821 23 2 24 -3 24 -3 24 -4 15 11 -4 24 -5 23 -5 24 -7 24"], [5, "2736 11862 20 0 24 -4 23 1"], [5, "2740 11899 20 2 24 -2 26 -1"], [5, "2924 11814 23 -1 24 -5 24 -3"], [5, "2958 11742 11 15 -1 24 -2 24 -1 24 -1 24 -2 24 -3 24 -1 20"], [5, "2955 11818 -7 22 -12 21 -14 19 -13 14"], [5, "2967 11835 17 15"], [5, "3074 11770 -22 4 -28 17"], [5, "3000 11786 8 21 -2 24 -5 23 -8 23 -11 21 -11 12"], [5, "3016 11831 23 -5 24 0 -6 23 -10 22 -15 19 -20 13 -15 3"], [5, "3009 11845 16 19 13 19 17 18 21 10 18 4"], [5, "3202 11916 -10 17 -19 0 -11 -15 8 -18 19 -2 13 20"], [12, "398 12280 -20 18 -20 19 -20 18 -15 19 20 18 20 18 20 18 9 8"], [12, "315 12352 27 2 27 1 27 1 27 1 27 1 27 5 23 14 15 23 4 26 -11 25 -21 15 -25 7"], [13, "791 12298 29 -6 33 -9"], [13, "817 12230 12 23 0 30 1 30 2 29 1 30 1 29 -17 7 -14 -7"], [13, "783 12377 24 -13 21 -21 23 -20"], [13, "873 12227 23 18"], [13, "857 12275 29 -5 32 -7"], [13, "891 12277 -17 22 15 5 18 -4"], [13, "903 12281 13 19"], [13, "862 12327 8 26 -1 30 -4 30"], [13, "872 12333 28 -6 6 25 3 29 1 30 -21 2"], [13, "877 12357 20 -5"], [13, "872 12378 22 -5"], [13, "940 12235 7 24 -9 29 -18 34"], [13, "938 12306 28 -10 24 -6"], [13, "952 12311 9 24 -6 29 -14 26 -19 16"], [13, "919 12337 20 21 18 24 21 20 37 9"], [13, "1107 12227 5 23 -13 27 -16 25 -17 24 -21 23"], [13, "1109 12287 28 -9 13 -2"], [13, "1088 12320 28 -5 26 -6"], [13, "1077 12358 29 -4 28 -10 18 -3"], [13, "1102 12326 11 23 0 30 -1 29 26 -13 13 -10"], [13, "1190 12226 13 22 0 29 -4 28"], [13, "1159 12272 18 17"], [13, "1240 12242 -2 22 -20 19"], [13, "1169 12309 11 25 0 30 -2 29 -5 38"], [13, "1184 12309 28 -5 27 0 2 29 3 30 3 29 -2 29 -29 -9"], [13, "1187 12350 28 -7 12 -1"], [13, "1186 12379 27 -4 17 -1"], [13, "1423 12276 28 -1 29 -7 26 -3"], [13, "1407 12219 9 20 -5 30 -4 29 -4 30 19 2 28 -7 30 -4 29 -2 10 21 -5 30 -6 29 -13 26 -24 -7 -11 -8"], [13, "1357 12373 28 1 30 -6 29 -5 29 -4 22 6"], [13, "1745 12230 -27 2 -27 13 -31 10"], [13, "1617 12285 29 -2 30 -6 29 -4 29 -5 30 -4 28 -3 13 4"], [13, "1657 12306 13 25 10 35"], [13, "1665 12308 26 0 29 -5 29 -5 14 17 -6 29 -1 15"], [13, "1692 12333 29 -6 18 0"], [13, "1684 12363 23 -5 30 -5 10 -2"], [13, "1703 12250 12 19 2 30 2 30 1 29 2 30 -4 26"], [13, "1679 12387 29 -1 29 -5 20 1"], [13, "1646 12424 29 0 29 -4 30 -4 30 -3 29 -2 16 5"], [13, "1926 12237 4 24 -15 26 -17 25 -18 23 -11 10"], [13, "1913 12304 4 29 0 29 -1 30 0 37"], [13, "1934 12309 28 -4 35 -8"], [13, "1961 12240 10 15 -3 30 -3 29 -7 33"], [13, "1931 12349 10 26 4 27"], [13, "1944 12349 28 -3 14 15 -9 17"], [13, "1955 12393 28 -7 10 2"], [13, "2022 12231 9 24 -10 29 -11 27 -13 21"], [13, "2019 12307 28 -7 39 -9"], [13, "2042 12303 8 23 -6 29 -13 27 -20 21 -24 14"], [13, "2002 12344 21 19 17 24 20 22 25 15 23 3"], [5, "844 12582 0 20 -14 19 -24 20"], [5, "844 12612 24 -1 24 -3 25 -2"], [5, "830 12635 6 22 -6 23 -8 23 -10 21 22 3 24 -1 24 1 24 4 26 9"], [5, "843 12644 22 -1 24 -3 10 14 -2 24 -2 24 -3 24 -5 24 -11 20 -23 -12"], [5, "857 12655 11 15"], [5, "770 12684 23 5 24 -3 24 -2 24 -1 24 -1 24 -1 24 -1 22 7"], [5, "852 12698 11 16"], [5, "1023 12632 19 15 3 8"], [5, "1008 12712 13 4 15 -20 16 -23"], [5, "1088 12598 6 20 -8 23 -12 21 -10 11"], [5, "1090 12646 23 -6 24 -5 4 15 -16 17"], [5, "1086 12671 7 21 -7 23 -15 19 -21 11 -13 3"], [5, "1099 12695 12 20 16 18 18 15 29 6"], [5, "1255 12599 3 20 -11 22 -1 17 19 -4"], [5, "1280 12631 -2 20 -14 20 -3 18 26 -12"], [5, "1241 12721 21 -7 17 -14 7 -4"], [5, "1314 12591 27 17"], [5, "1314 12630 20 -4 22 -4 -5 24"], [5, "1311 12664 23 -7 28 -4"], [5, "1302 12629 6 21 -3 24 -6 23 -9 23 -13 20 -7 8"], [5, "1305 12689 5 24 -2 24 1 9"], [5, "1315 12693 20 -9 24 -5 23 -1 3 23 1 24 -17 10"], [5, "1320 12715 23 -5 27 -4"], [5, "1330 12695 5 21 1 15"], [5, "1347 12686 8 17 2 24 0 14"], [5, "1475 12618 24 -1 23 -7 14 0"], [5, "1506 12581 3 21 -9 23 -10 22 -8 22 24 -4 27 -4"], [5, "1509 12645 6 18 -2 25 -1 24 -1 24 2 15"], [5, "1463 12704 21 0 23 -9 26 -10"], [5, "1546 12595 10 21 2 10"], [5, "1561 12599 22 -7 14 10 -8 8"], [5, "1560 12619 23 -3 13 1"], [5, "1539 12636 23 -1 23 -4 24 -4 9 1"], [5, "1547 12641 6 20 -1 24 -3 8"], [5, "1586 12637 8 9 -1 24 -1 24 0 24 -1 25 -1 18"], [5, "1560 12664 19 -4"], [5, "1559 12679 21 -4"], [5, "1527 12705 24 -1 24 -4 24 -3 24 -3 15 4"], [5, "1703 12619 24 -2 32 -5"], [5, "1729 12580 10 19 -1 24 -4 24"], [5, "1677 12658 23 2 24 -6 23 -5 24 -5 13 1"], [5, "1790 12601 -18 12 -13 20 -14 20 -16 18 -16 19 -17 17 -24 18"], [5, "1717 12676 7 22 -1 24 0 20"], [5, "1729 12683 23 -8 14 11 1 25 -2 24 2 14"], [5, "1729 12708 22 -4"], [5, "1728 12738 26 -3"], [5, "1813 12622 20 -10 6 14 -11 21 9 19 16 18 1 23 -19 -2 -10 -5"], [5, "1790 12615 10 11 0 24 1 25 0 24 1 24 0 24 1 31"], [5, "1945 12581 4 18 -14 20 -10 21 22 -6 28 -5"], [5, "1966 12613 17 25"], [5, "1925 12665 8 21 -1 24 -2 25 -2 18"], [5, "1942 12666 21 -4 15 7 2 24 1 24 1 25 -23 0"], [5, "1940 12691 22 -3"], [5, "1938 12716 25 -3"], [5, "2038 12586 -6 17 -25 17"], [5, "2001 12578 7 21 0 24 8 22 23 4 24 -3 1 -24"], [5, "2053 12674 -8 17 -25 16"], [5, "2003 12664 7 20 -1 25 4 23 20 11 25 -1 23 -6 0 -22 0 -11"], [5, "2224 12596 21 -4 23 -1 0 22 -5 30"], [5, "2223 12628 27 -7"], [5, "2225 12649 23 -7 8 -3"], [5, "2206 12596 9 21 2 24 0 25 -1 24 5 13 27 -15"], [5, "2278 12642 -6 18 -12 11"], [5, "2239 12667 20 13 20 15 14 17"], [5, "2158 12593 20 14 5 9"], [5, "2135 12660 23 -4 22 -2 -9 22 4 24 4 18"], [5, "2133 12725 22 0 24 -3 23 7 23 8 23 7 24 3 24 -3 12 -4"], [5, "2367 12616 12 20 2 24 0 24 0 24 4 21"], [5, "2379 12621 22 5 24 -1 24 -2 24 -3 24 -3 13 8 -3 24 -4 24 -4 24 -7 23 -5 21"], [5, "2411 12649 9 21 3 21"], [5, "2425 12657 22 -6 18 8 -12 18"], [5, "2428 12687 23 -5 15 2"], [5, "2393 12725 15 -4 24 -1 24 -1 28 -1"], [5, "2613 12736 11 17 -8 18 -5 7"], [5, "2696 12698 22 -5 22 -10 22 -10 22 -11 22 -11 18 -3 -6 24 -7 23 -23 0"], [5, "2765 12596 10 20 -1 24 -2 24 -2 24 -3 26"], [5, "2730 12653 11 18 -2 25 1 24 11 20 23 7 24 2 24 -1 24 -3 16 -14 -1 -31"], [5, "2973 12597 2 19 -15 19 -4 17 23 -8 19 -2"], [5, "2995 12626 14 23"], [5, "2952 12673 7 21 -2 24 -4 24 -2 12"], [5, "2967 12675 22 -4 11 11 1 24 0 24 -4 22 -18 -7"], [5, "2966 12697 20 -3"], [5, "2964 12720 23 -3"], [5, "3063 12607 -8 17 -22 13"], [5, "3027 12598 4 21 0 24 11 19 24 2 18 -11 -1 -14"], [5, "3067 12683 -9 17 -23 12"], [5, "3026 12679 5 21 -1 24 5 24 23 5 24 -1 14 -13 0 -21"], [5, "3163 12649 -3 24 -3 11"], [5, "3196 12632 17 17"], [5, "3179 12589 12 16 0 24 0 25 0 24 -1 24 -1 24 0 30"], [5, "3218 12631 24 -1 23 -5 24 -5 15 1"], [5, "3244 12585 9 17 -5 24 -6 23 -9 23 -11 22 -14 19 -10 7"], [5, "3243 12683 9 15"], [5, "3299 12667 -6 18 -9 8"], [5, "3262 12657 7 21 -3 24 -9 22 -16 17 -17 9"], [5, "3270 12703 12 20 16 18 21 11 14 3"], [5, "3424 12586 -1 21 -15 20 -14 12"], [5, "3430 12609 24 -3 24 -6 26 -4"], [5, "3414 12635 9 19 5 30"], [5, "3423 12634 23 -2 23 -4 19 8 -7 23 -11 10"], [5, "3431 12660 23 -7 12 0"], [5, "3431 12672 22 -4 14 1"], [5, "3426 12685 -1 21 -16 18 -19 15 -23 14"], [5, "3434 12701 24 -3 23 0 -9 23 -14 19 -19 15 -23 9 -22 4"], [5, "3426 12714 20 11 18 17 20 14 22 8 24 1 11 -1"], [5, "3651 12760 -9 17 -20 0 -10 -16 7 -17 19 -2 13 20"], [12, "340 13094 5 26 4 27 5 27 4 28 5 27 5 27 5 27 6 25 15 -22 16 -22 15 -22 25 -8 26 -4 27 -4 0 -12 -22 -17 -22 -16 -22 -16 -22 -16 -22 -17 -22 -16 -29 -21"], [12, "432 13234 15 23 14 23 20 30"], [13, "889 13096 0 25 -16 21"], [13, "892 13123 28 -4 29 -9 12 -1"], [13, "917 13062 12 22 0 30 -6 35"], [13, "867 13163 29 -3 29 -6 30 -5 36 1"], [13, "900 13170 2 25 -17 24 -16 13"], [13, "930 13161 7 25 0 29 21 18 29 -2 10 -21 -1 -23"], [13, "821 13072 29 25"], [13, "795 13156 29 -8 19 7 -10 28 12 27 -2 15"], [13, "799 13241 28 -2 29 -1 28 10 28 9 28 9 29 5 29 -3 19 -6"], [13, "1062 13136 29 -5 28 -9 15 -3"], [13, "1100 13072 12 21 -1 29 -1 30 0 29 0 30 1 30 -11 18 -29 -11"], [13, "1047 13216 25 -11 22 -19 23 -19 10 -8"], [13, "1153 13086 30 -2 28 -8 5 18 -15 26 -18 23 -24 18 -27 11"], [13, "1153 13105 25 13 23 19 25 15 29 6 29 -1"], [13, "1155 13194 29 -2 28 -8 13 -1"], [13, "1134 13232 28 -2 29 -6 29 -6 34 1"], [13, "1186 13162 11 16 1 30 0 29 1 30 0 15"], [13, "1406 13111 28 -2 29 -7 27 -3"], [13, "1395 13049 9 21 -4 29 -5 29 -3 30 18 2 28 -8 29 -6 29 -2 12 20 -5 29 -5 29 -12 27 -24 -5 -12 -8"], [13, "1344 13207 29 0 28 -7 29 -6 30 -4 21 5"], [13, "1624 13140 28 -6 37 -11"], [13, "1653 13063 12 22 0 30 2 30 3 29 2 30 2 30 -15 11 -18 -9"], [13, "1616 13200 25 -9 23 -18 25 -21"], [13, "1718 13152 28 -9"], [13, "1696 13104 12 26 2 29 0 30 11 14 27 -23"], [13, "1795 13114 -8 20 -22 16"], [13, "1745 13068 14 21 0 30 1 30 3 29 5 29 24 16 29 -2 11 -22 0 -18"], [13, "1943 13074 12 25 5 29"], [13, "1956 13074 28 1 30 -3 20 13 -10 28 -1 13"], [13, "1964 13101 29 -6 15 1"], [13, "1965 13123 26 -5 21 -3"], [13, "1886 13152 28 1 30 -4 30 -3 29 -2 30 -1 30 -2 31 6"], [13, "1930 13166 13 25 6 29"], [13, "1945 13165 28 -1 27 -1 29 -1 5 24 -12 27"], [13, "1963 13191 29 -4 17 1"], [13, "1956 13216 25 -4 38 0"], [13, "1976 13167 8 21 -1 30 -2 30 -4 14"], [13, "1944 13241 29 2 30 -5 14 2"], [13, "1907 13272 29 2 30 -2 29 -1 30 0 28 1 13 5"], [13, "2179 13116 29 -5 27 -3 0 26 -11 18"], [13, "2193 13161 27 -4 18 0"], [13, "2174 13158 13 24 0 29 11 16 24 -17 11 -8"], [13, "2282 13064 7 24 -12 28 -16 25 -8 12"], [13, "2271 13141 29 -4 29 -7 27 -4"], [13, "2301 13147 12 23 -8 28 -16 25 -25 17 -36 10"], [13, "2251 13173 20 16 20 23 19 22 21 21 27 10 28 4"], [13, "2448 13136 29 -4 28 -10 22 -3"], [13, "2483 13063 14 14 0 30 0 30 0 29 0 30 -1 30 -2 29 1 20"], [13, "2491 13137 -7 29 -15 26 -16 25 -17 20"], [13, "2505 13151 22 26"], [13, "2546 13074 22 21"], [13, "2609 13054 -4 22 -17 19"], [13, "2545 13123 29 -2 28 -9 23 -3"], [13, "2549 13165 30 -2 28 -8 18 1"], [13, "2524 13208 29 -2 29 -7 30 -5 29 -5 20 4"], [13, "2576 13132 12 11 1 30 0 30 0 29 1 30 0 25"], [13, "2752 13140 28 0 29 -7 29 -7 37 -6"], [13, "2744 13186 30 -2 37 -6"], [13, "2773 13189 1 31"], [13, "2726 13235 27 3 28 -10 28 -11 24 -9"], [13, "2808 13061 15 23 5 29 8 28 8 29 11 27 13 27 17 24 22 20 15 -21 6 -27"], [13, "2859 13076 27 11 8 9"], [5, "862 13463 0 20 -12 16"], [5, "869 13479 23 -5 32 -8"], [5, "890 13432 10 18 0 24 -4 26"], [5, "848 13513 24 -3 23 -6 24 -5 26 0"], [5, "874 13516 2 20 -14 20 -12 10"], [5, "898 13510 6 20 1 24 19 12 23 -5 4 -20 -1 -13"], [5, "812 13446 23 19"], [5, "790 13512 22 -8 15 7 -7 23 11 22 -3 9"], [5, "795 13579 23 -4 23 -1 23 7 24 6 23 6 24 2 31 -9"], [5, "1029 13475 11 18 6 23 4 16"], [5, "1040 13476 21 0 24 -3 24 -3 24 -2 13 12 -8 23 -7 5"], [5, "1053 13526 16 -5 24 -2 24 -3 30 2"], [5, "1081 13427 13 16 -1 24 0 24 0 24 0 25 -1 24 0 24 0 12"], [5, "1263 13420 1 20 -12 21 -14 12"], [5, "1274 13444 24 -4 15 -1"], [5, "1280 13458 14 15"], [5, "1326 13413 3 20 -14 20 -7 8"], [5, "1337 13436 24 -3 24 -5"], [5, "1341 13454 20 16"], [5, "1338 13479 -22 0 -22 11 -29 7"], [5, "1262 13520 24 0 24 -4 24 -6 15 -1"], [5, "1240 13555 24 -1 24 -5 24 -4 24 -3 24 -3 23 3"], [5, "1292 13497 10 19 -2 24 1 24 11 21 23 7 24 0 24 -2 17 -11 0 -29"], [5, "1544 13427 24 18"], [5, "1509 13479 24 -2 23 -6 24 -5 24 -4 12 3"], [5, "1537 13481 9 19 -3 24 -10 22 -14 14"], [5, "1563 13473 8 14 1 24 0 25 0 24 -23 -5"], [5, "1525 13505 -12 27"], [5, "1577 13502 21 12 12 14"], [5, "1475 13439 24 20"], [5, "1450 13505 23 -7 16 7 -8 23 9 22 -1 13"], [5, "1445 13574 23 -4 23 -4 23 8 23 9 23 8 23 5 25 -1 17 -5"], [5, "1807 13434 -23 -1 -21 12 -26 10"], [5, "1720 13448 8 19 -2 24 -5 24 -9 22 -15 19 -17 11"], [5, "1731 13491 23 -1 24 -4 24 -3 24 -3 13 4"], [5, "1733 13524 10 20 4 24 2 13"], [5, "1745 13524 22 1 24 -4 23 1 -1 22 -11 14"], [5, "1752 13575 22 -5 24 -2 19 2"], [5, "1916 13456 22 1 24 -5 24 -4 24 -4 24 -3 24 -3 21 5"], [5, "1936 13482 10 21 4 23"], [5, "1950 13484 22 -3 18 6 -11 20"], [5, "1955 13520 23 -8 14 1"], [5, "2015 13447 9 14 1 24 0 24 0 24 0 24 -5 20 -26 -10"], [5, "2157 13458 22 0 24 -5 24 -5 23 -4 17 1"], [5, "2202 13420 9 19 -1 24 -5 20"], [5, "2173 13485 10 17 3 24 2 24 6 26"], [5, "2185 13485 23 -1 23 -7 14 12 0 24 1 24 -2 29"], [5, "2193 13516 22 -8 12 -1"], [5, "2194 13535 22 -8 10 0"], [5, "2196 13560 22 -7 12 0"], [5, "2140 13584 24 2 23 -5 24 -3 24 -3 25 -3 24 -3 19 5"], [5, "2359 13485 24 -4 23 -7 13 -2"], [5, "2390 13427 12 16 -1 24 0 24 0 24 1 24 2 24 -3 22 -26 -10"], [5, "2350 13544 20 -8 18 -16 20 -14 10 -7"], [5, "2455 13420 23 17"], [5, "2440 13460 24 -3 23 -6 20 -4"], [5, "2445 13477 10 12"], [5, "2482 13459 3 20 -8 17"], [5, "2431 13506 23 -2 24 -5 23 -5 15 0"], [5, "2455 13511 2 18 -9 23 11 12 23 8 22 11 15 13"], [5, "2487 13524 3 21 -11 21 -18 16 -22 9 -10 1"], [5, "2410 13540 23 -1 24 -5 24 -5 24 -3 29 2"], [5, "2578 13486 23 -3 23 -7 11 -1"], [5, "2608 13425 8 19 -2 24 -1 25 0 24 0 24 -1 25 -5 19 -24 -12"], [5, "2567 13540 20 -6 21 -13 25 -18"], [5, "2657 13506 24 -6"], [5, "2643 13464 8 22 -1 24 -2 24 3 20 20 -14 10 -7"], [5, "2728 13478 -7 16 -22 13"], [5, "2684 13433 11 18 -3 24 -1 24 0 25 1 24 13 19 23 4 19 -9 3 -26"], [5, "2839 13437 11 20 6 23"], [5, "2849 13437 23 -1 24 -4 18 9 -6 23 -2 12"], [5, "2861 13459 23 -7 13 0"], [5, "2861 13478 21 -5 18 -4"], [5, "2799 13503 23 0 24 -5 24 -3 24 -3 24 -3 24 -2 20 0 9 2"], [5, "2835 13511 12 20 7 24"], [5, "2846 13514 23 -2 21 -2 24 -2 7 18 -9 24"], [5, "2863 13533 24 -4 15 0"], [5, "2855 13552 21 -4 31 -2"], [5, "2877 13516 7 17 1 24 0 24 -3 14"], [5, "2851 13571 24 0 23 -5 13 1"], [5, "2823 13598 24 0 24 -3 24 -2 25 -2 24 -1 11 4"], [5, "3052 13470 23 -5 22 -3 -1 22 -8 13"], [5, "3065 13506 22 -5 14 0"], [5, "3048 13509 11 19 0 24 11 9 20 -15 6 -5"], [5, "3135 13429 6 20 -9 23 -13 20 -5 9"], [5, "3124 13490 23 -5 24 -7 20 -4"], [5, "3150 13495 10 18 -7 24 -13 20 -19 14 -27 9"], [5, "3113 13515 18 12 16 18 16 18 19 16 23 5 18 1"], [5, "3299 13422 22 15"], [5, "3275 13458 23 -1 24 -4 11 1"], [5, "3286 13475 8 13"], [5, "3317 13465 -9 25"], [5, "3281 13501 23 -2 27 -4"], [5, "3272 13494 4 22 -5 23 -9 23 -13 17"], [5, "3314 13507 -16 17 -13 11"], [5, "3320 13530 -17 16 -21 15"], [5, "3328 13551 -16 16 -17 17 -18 11"], [5, "3342 13454 24 -1 23 -4 25 2"], [5, "3372 13453 -16 24"], [5, "3345 13480 6 22 -1 24 -1 28"], [5, "3353 13479 23 -3 23 3 -1 24 1 24 -2 25"], [5, "3360 13497 10 18 -2 24 -6 24 -15 18 -21 11"], [5, "3382 13565 19 16 11 19"], [5, "3550 13419 -1 20 -15 19 -17 16 -9 7"], [5, "3544 13454 24 -4 13 7 -13 21 -9 9"], [5, "3520 13496 22 -2 24 -6 23 -7 17 9 -11 27"], [5, "3557 13496 6 21 -6 10"], [5, "3524 13541 17 -5 24 -6 23 -5 23 -1"], [5, "3507 13495 10 20 0 24 3 24 9 22 22 9 24 2 24 -1 24 -3 23 -7 4 -21 -3 -23"], [5, "3787 13441 -22 2 -22 10 -27 10"], [5, "3699 13494 22 0 24 -5 23 -5 22 -1"], [5, "3748 13457 10 5 -1 24 -2 25 -1 24 -1 24 -2 24 -1 21"], [5, "3751 13494 -8 22 -15 19 -17 17 -14 13"], [5, "3759 13519 22 16"], [5, "3790 13493 8 17 4 24 3 24"], [5, "3807 13504 21 -6 22 -4 6 19 -11 21"], [5, "3812 13545 22 -7 27 1"], [5, "3950 13471 13 23"], [5, "4006 13466 -10 23"], [5, "3927 13520 23 -1 23 -6 24 -5 18 -1"], [5, "3970 13427 11 14 0 25 0 24 -1 24 0 24 -2 25 -2 24 0 20"], [5, "3979 13517 -12 21 -15 19 -24 21"], [5, "3986 13534 19 18"], [5, "4027 13467 9 21 0 24 0 24 1 25 -4 17"], [5, "4039 13471 21 -2 20 4 -2 24 0 24 -1 25 -6 26"], [5, "4038 13510 23 -5"], [5, "4038 13541 23 -4"], [5, "3997 13584 24 0 24 -2 25 -2 24 -1 17 4"], [5, "4182 13441 0 20 -12 22 -10 19 27 -2"], [5, "4205 13468 -4 20 -14 20 -14 19 19 0 18 -5"], [5, "4153 13570 22 -2 22 -11 18 -10"], [5, "4218 13488 11 20 3 24 2 24 3 11"], [5, "4228 13492 19 1 24 -4 24 -4 11 11 -2 24 -2 24 -6 23 0 10"], [5, "4241 13526 24 -5 18 0"], [5, "4255 13494 6 19 0 24 -3 16"], [5, "4242 13565 22 -5 29 -3"], [5, "4428 13598 -10 17 -19 0 -11 -15 8 -18 19 -2 12 20"], [12, "324 13948 27 -1 27 -1 21 7 1 28 1 27 -15 15 -27 2 -28 3 -6 -23 -2 -27 -1 -24"], [12, "451 13943 28 -2 27 -1 22 6 2 26 1 27 -15 15 -27 1 -27 2 -7 -23 -1 -26 -2 -24"], [12, "331 14073 26 -1 27 -1 21 7 1 28 1 27 -15 15 -28 2 -26 2 -7 -23 -1 -27 -1 -25"], [12, "456 14068 26 -1 27 -1 21 7 1 27 2 27 -15 14 -27 1 -27 2 -7 -23 -1 -27 -1 -25"], [13, "823 13932 10 26 0 30 0 29 -1 30 -3 29 0 33"], [13, "838 13933 28 0 29 -3 30 -3 29 -3 15 13 -1 30 1 29 1 30 2 30 2 30 -1 33"], [13, "880 13941 -5 25 -19 22 -11 10"], [13, "884 13972 29 -7 0 19 -17 24 -23 19 -31 10"], [13, "869 13985 23 16 25 17 37 6"], [13, "892 14025 18 14"], [13, "886 14048 25 26"], [13, "836 14098 18 -5 30 -1 29 -2 30 -1 14 4"], [13, "1128 13894 26 14 8 10"], [13, "1081 13965 23 0 29 -6 29 -7 29 -6 37 -3"], [13, "1166 13962 13 24 -5 30 -12 27 -20 22 -27 13 -37 9"], [13, "1108 14000 25 14 23 19 22 20 24 18 25 16 29 3 38 1"], [13, "1340 14026 29 3 29 -6 29 -5 29 -4 30 -4 29 -3 24 7"], [13, "1662 13903 6 25 -13 26 -15 26 -18 24 -15 16"], [13, "1667 13954 38 -9"], [13, "1642 13986 29 -6 18 -2"], [13, "1635 14025 29 -5 27 -7"], [13, "1656 13990 10 25 -1 29 7 19 21 -18"], [13, "1741 13948 29 -4 28 -7 6 23 -10 23"], [13, "1735 13980 29 -5 29 -6 30 -5 17 2"], [13, "1744 14002 29 -4 34 -4"], [13, "1747 14024 29 -6 31 -3"], [13, "1739 14045 27 -4 29 -6 27 1"], [13, "1760 13905 14 21 -1 30 0 29 0 30 1 30 0 38"], [13, "1694 13976 27 -7 -6 28 8 19 -2 27 -11 28 -20 24"], [13, "1699 14053 27 9 25 16 26 15 29 8 29 -2 12 -1"], [13, "1945 13908 2 22 -17 25 -16 25 11 11 21 -4"], [13, "1966 13945 -5 24 -18 23 -19 23 11 11 33 -10"], [13, "1885 14084 27 -3 25 -15 29 -18"], [13, "1998 13938 9 25 -1 30 -1 30 -1 29 -6 21"], [13, "2012 13943 28 -2 26 1 -1 29 -2 29 -1 30 -2 30 -7 11"], [13, "2018 13990 29 -5"], [13, "2013 14033 30 -5"], [13, "1966 14082 29 1 30 -3 29 -1 30 -2 24 6"], [13, "2252 13903 2 25 -16 25 -19 23 -22 20 -24 18 -24 14"], [13, "2270 13929 14 20 20 22 22 20 25 13 39 6"], [13, "2215 14006 29 1 30 -5 16 0"], [13, "2203 14040 12 23 6 29 4 19"], [13, "2216 14044 28 1 29 -4 28 3 -3 28 -11 12"], [13, "2225 14091 24 1 29 -3 24 3"], [5, "860 14277 -5 20 -18 17 -20 11"], [5, "860 14301 25 -2 7 12 -16 18 -18 16 -19 14 -25 13"], [5, "835 14321 15 13"], [5, "882 14349 -17 15 -18 16 -25 15"], [5, "868 14364 24 -5 15 8 -12 20 -15 19 -17 17 -20 14 -22 10 -21 5"], [5, "838 14390 21 19"], [5, "1074 14312 0 20 -11 16"], [5, "1083 14334 23 -5 31 -8"], [5, "1100 14282 10 18 1 24 -4 25"], [5, "1067 14362 23 -3 24 -6 24 -5 24 1"], [5, "1093 14364 1 21 -14 19 -11 9"], [5, "1110 14360 6 20 1 24 20 11 23 -6 2 -20 -1 -12"], [5, "1029 14296 23 19"], [5, "1006 14363 22 -8 14 8 -5 22 7 30"], [5, "1008 14427 23 -4 23 0 23 6 24 7 23 6 24 1 30 -8"], [5, "1245 14281 10 21 1 24 1 24 0 24 -1 24 -2 25 2 12"], [5, "1259 14283 23 -1 24 -4 24 -4 24 -4 18 5 2 20 1 25 2 24 2 24 3 24 1 23 1 23"], [5, "1298 14291 -2 21 -15 20 -11 11"], [5, "1298 14318 24 -8 4 13 -12 21 -17 17 -21 11 -12 3"], [5, "1295 14328 19 12 21 13 23 6 12 -1"], [5, "1311 14364 16 11"], [5, "1305 14383 22 21"], [5, "1261 14431 15 -5 24 -2 24 -3 24 -3 19 2"], [5, "1494 14293 12 18 1 24 -1 24 -5 24 -9 22 -16 18 -10 7"], [5, "1554 14272 9 19 -1 24 -4 9"], [5, "1515 14336 24 -2 23 -6 20 -3"], [5, "1513 14374 23 -5 23 -7 17 5 -1 25 -1 24 4 25"], [5, "1772 14281 -22 3 -22 10 -25 9"], [5, "1682 14338 23 -1 23 -5 24 -5 19 -1"], [5, "1734 14300 10 5 0 24 -1 25 -1 24 0 24 -1 24 -1 17"], [5, "1735 14341 -8 23 -14 19 -17 18 -12 11"], [5, "1747 14361 22 16"], [5, "1773 14340 9 17 4 24 3 22"], [5, "1790 14344 21 -7 22 -3 4 20 -9 18"], [5, "1796 14386 21 -7 27 0"], [5, "1934 14274 2 21 -11 21 -13 14"], [5, "1948 14298 23 -5 16 -2"], [5, "1953 14307 16 13"], [5, "2001 14261 3 21 -12 20 -8 9"], [5, "2012 14284 23 -4 25 -5"], [5, "2018 14303 21 16"], [5, "2014 14331 -23 1 -21 11 -29 10"], [5, "1938 14366 24 -1 24 -5 23 -6 15 -2"], [5, "1918 14404 23 -2 24 -6 23 -6 24 -5 24 -4 23 2"], [5, "1967 14348 10 18 0 25 2 24 11 20 24 6 24 0 24 -4 17 -11 -1 -30"], [5, "2229 14271 22 18"], [5, "2193 14322 24 -2 23 -6 24 -5 24 -3 10 3"], [5, "2220 14321 8 20 -3 24 -10 21 -13 11"], [5, "2249 14316 8 14 0 24 1 24 -2 22 -21 -4"], [5, "2209 14351 -12 27"], [5, "2263 14345 21 12 12 13"], [5, "2159 14281 23 19"], [5, "2135 14345 23 -7 15 8 -8 23 9 22 -2 10"], [5, "2134 14415 23 -4 23 -3 23 7 23 9 23 8 24 4 24 -3 12 -4"], [5, "2365 14296 23 2 24 -5 24 -5 24 -4 24 -3 24 -3 19 5"], [5, "2393 14322 9 20 5 23"], [5, "2402 14321 22 -3 18 7 -11 19"], [5, "2410 14358 22 -7 14 1"], [5, "2469 14289 10 13 1 24 0 24 1 25 0 24 -5 19 -25 -11"], [5, "2627 14283 3 18 -12 21 -12 22 14 5 13 -4"], [5, "2653 14314 -3 20 -13 20 -15 20 14 5 22 -9"], [5, "2594 14426 21 -5 20 -14 20 -14"], [5, "2677 14306 9 20 1 24 1 24 0 25 -3 12"], [5, "2688 14309 22 -3 21 1 -1 24 0 24 0 24 -4 28"], [5, "2693 14349 22 -5"], [5, "2690 14379 22 -6"], [5, "2652 14424 24 -1 24 -4 24 -3 24 -3 16 4"], [5, "2864 14267 4 20 -12 22 -14 20 -16 18 -18 16 -17 11"], [5, "2880 14287 13 15 18 16 19 16 22 8 29 2"], [5, "2844 14348 23 -2 24 -6 12 0"], [5, "2833 14375 12 18 7 24 4 13"], [5, "2847 14378 23 -1 23 -5 23 2 -2 23 -7 9"], [5, "2860 14414 20 0 24 -5 19 1"], [5, "3051 14309 24 0 24 -4 24 -6 26 -3"], [5, "3040 14336 12 19 6 20"], [5, "3055 14344 23 -8 13 11 -8 14"], [5, "3063 14370 22 -8 10 1"], [5, "3032 14405 21 1 22 -10 23 -9 10 -5"], [5, "3089 14259 17 13 4 24 6 24 8 23 9 22 10 22 14 20 17 17 20 5 7 -31"], [5, "3159 14328 2 21 -9 23 -13 20 -18 16 -20 14"], [5, "3143 14266 21 12 5 7"], [5, "3304 14262 -1 21 -15 19 -19 18"], [5, "3303 14293 23 -4 0 15 -16 19"], [5, "3273 14329 7 20 -1 24 -5 24 -9 23 -10 15"], [5, "3284 14326 22 -2 23 -5 9 16 0 24 0 24 -1 24 -13 9 -10 -4"], [5, "3288 14357 24 -5 12 -2"], [5, "3288 14377 23 -4 14 -3"], [5, "3302 14330 6 13 -1 24 0 25 -1 21"], [5, "3351 14290 24 -2 23 -6 17 6 -4 24 -16 10 -9 -6"], [5, "3377 14293 -4 21 -20 21"], [5, "3359 14343 -3 19 -8 13"], [5, "3363 14359 24 -3 28 -6"], [5, "3349 14388 23 -2 24 -5 24 -3 16 2"], [5, "3381 14332 9 12 0 24 -1 24 0 25 0 27"], [5, "3524 14276 1 18 -13 20 -13 20 11 8 15 -3"], [5, "3545 14307 -4 20 -15 19 -16 19 11 7 25 -7"], [5, "3477 14420 21 -4 21 -12 23 -14"], [5, "3566 14304 8 20 -1 25 -1 24 -1 24 -5 15"], [5, "3575 14308 23 -2 21 1 -2 24 -1 24 -2 24 -6 31"], [5, "3580 14347 24 -5"], [5, "3578 14376 24 -4"], [5, "3537 14421 24 1 24 -3 24 -1 24 -1 18 4"], [5, "3735 14409 10 16 -8 18 -5 8"], [5, "3820 14321 23 -2 24 -6 11 0"], [5, "3850 14255 10 18 -2 24 -1 24 0 25 0 24 0 24 -2 18 -19 -2 -7 -4"], [5, "3803 14375 21 -6 20 -14 21 -12 9 -5"], [5, "3912 14259 4 20 -11 21 -14 20 -6 7"], [5, "3904 14310 24 -4 23 -6 14 -1"], [5, "3865 14371 22 -4 23 -8 22 -9 22 -10 7 13 -6 24 -21 -6"], [5, "3917 14320 7 19 -1 24 -4 31"], [5, "3889 14344 7 21 -3 24 7 23 21 9 24 2 25 -1 17 -11 2 -25 0 -9"], [5, "4079 14303 23 -2 31 -6"], [5, "4050 14348 24 0 23 -7 24 -5 9 1"], [5, "4105 14345 -13 19 -11 21 15 3 30 -11"], [5, "4120 14362 15 19 1 8"], [5, "4139 14340 23 -3 23 -6 22 -4 3 19 -3 24 -4 24 -10 22 -20 -4 -9 -5"], [5, "4169 14270 8 19 -3 24 -3 24 -7 24 -8 23 -12 21 -18 23"], [5, "4289 14287 23 2 24 -5 24 -4 24 -4 24 -3 23 6"], [5, "4366 14287 3 20 -13 20 -15 19 -17 18 -19 15 -26 16"], [5, "4346 14313 11 20 2 24 1 24 -1 25 2 22"], [5, "4385 14337 20 13 20 14 14 18"], [5, "4533 14286 24 0 24 -3 23 -5 32 -4"], [5, "4545 14316 9 21 2 24 -1 24 -3 24 -1 20"], [5, "4553 14319 21 -1 24 -6 20 -1 6 20 2 24 2 24 1 24 -2 24 -23 -7"], [5, "4575 14288 8 16 1 24 1 24 -2 16"], [5, "4568 14346 24 -3 19 -3"], [5, "4502 14379 23 2 24 -4 24 -4 24 -3 24 -2 24 -3 29 5"], [5, "4728 14309 24 -2 23 -8 22 -5"], [5, "4736 14274 10 21 3 24 -2 13"], [5, "4774 14257 8 19 -2 24 -6 24"], [5, "4706 14340 22 -1 24 -7 23 -6 21 -3"], [5, "4743 14354 6 22 -1 24 -5 24 0 10"], [5, "4749 14354 23 -6 7 20 3 24 2 24 -14 11 -9 -4"], [5, "4752 14382 20 -4"], [5, "4751 14398 22 -4"], [5, "4822 14267 8 19 -8 23 -9 22 -15 24"], [5, "4818 14327 23 -7 22 -9 10 -1"], [5, "4837 14330 6 19 -4 24 -11 21 -27 17"], [5, "4805 14350 17 15 16 18 17 18 20 11 22 2"], [5, "4961 14303 23 -2 24 -7 15 7 -4 24 -15 14 -12 -7"], [5, "4989 14271 4 22 -9 23 -12 21 -21 19"], [5, "5035 14295 10 20 4 23"], [5, "5050 14295 22 -4 13 11 -9 17"], [5, "5056 14332 22 -6 9 1"], [5, "4959 14371 23 1 24 -5 24 -4 24 -3 24 -3 27 4"], [5, "5024 14342 7 21 1 24 0 24 3 31"], [5, "5024 14372 -15 19 -18 16 -20 14 -14 6"], [5, "5038 14371 18 16 18 16 21 12 30 4"], [5, "5221 14429 -9 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "327 14772 1 27 0 26 1 27 1 27 1 26 1 27 1 27 1 37"], [12, "381 14797 26 -2 27 -1 27 -1 27 -1 26 0 3 25 -4 24 -27 1 -27 1 -27 1 -27 1 -24 -3 -1 -26 0 -19"], [12, "379 14910 27 0 27 -1 27 -1 7 22 1 27 -26 2 -28 1 -27 0 -9 -19 0 -30"], [13, "809 14804 28 -3 28 -6 -4 29 -10 28 -16 25 -23 19 -22 12"], [13, "815 14831 23 20 23 20 16 24"], [13, "887 14815 28 -1 29 -6 29 -6 24 0"], [13, "938 14750 12 22 0 29 1 30 2 29 2 30 1 30 -14 7 -27 -10"], [13, "890 14846 27 26"], [13, "1150 14738 34 20"], [13, "1103 14782 28 3 29 -4 30 -3 29 -3 12 4"], [13, "1186 14787 -2 25 -19 22 -24 17 -29 8 -32 -1"], [13, "1131 14803 25 14 22 20 24 18 25 15 30 2 24 0"], [13, "1131 14873 6 26 -11 27 -28 22"], [13, "1179 14863 7 26 -2 30 1 39"], [13, "1381 14914 14 20 -10 21 -6 10"], [13, "1534 14758 3 24 -16 25 -20 22 -22 15"], [13, "1565 14730 25 14 19 23 19 23 22 20 27 9 36 2"], [13, "1521 14844 28 -1 28 -8 29 -8 19 5 -1 30 -3 29 -8 29 -22 6 -19 -9"], [13, "1563 14848 2 25 -14 26 -20 22 -25 17"], [13, "1784 14772 28 2 29 -4 30 -3 30 -3 29 -1 29 1 12 4"], [13, "1857 14722 2 26 -12 28 -15 26 -16 25 -20 22 -23 19 -14 9"], [13, "1833 14822 -1 29 -6 29 0 12"], [13, "1837 14824 22 2 29 -3 30 -3 15 17 -3 30 -11 19 -21 -13"], [13, "1864 14792 11 14 -1 30 -2 29 -2 30 -2 29 -2 34"], [13, "2117 14783 28 -2 29 -6 28 -4"], [13, "2113 14723 7 20 -6 30 -6 29 -5 29 17 4 28 -7 30 -5 29 -3 13 18 -7 29 -7 29 -12 27 -23 -2 -14 -10"], [13, "2048 14879 28 1 30 -6 29 -5 29 -4 23 5"], [13, "2346 14768 13 24 2 30 1 30 1 29 -2 30 -1 34"], [13, "2362 14776 20 1 29 -6 29 -5 29 -6 23 5 5 14 2 30 3 30 2 29 2 30 2 30 -18 12 -28 -9"], [13, "2407 14797 5 25 -6 29 -12 27 -14 18"], [13, "2373 14824 18 23 19 24 8 20"], [13, "2453 14788 7 27 -5 29 -8 28 -14 26 -10 12"], [13, "2427 14820 20 23 19 23 14 27"], [13, "2598 14808 30 -1 29 -7 20 -1"], [13, "2629 14729 13 18 0 29 -1 30 -2 29 -1 30 -3 29 -3 30 0 13"], [13, "2633 14810 -10 26 -17 25 -19 22 -7 8"], [13, "2642 14833 21 18"], [13, "2713 14736 2 25 -14 26 -23 30"], [13, "2709 14783 29 -5 10 15 -17 24 -19 23 -22 20 -31 21"], [13, "2694 14805 20 15 23 19 25 16 28 7 24 2"], [13, "2683 14878 11 26 5 30"], [13, "2696 14877 27 -1 29 -2 2 25 -10 13"], [13, "2706 14927 27 -6 31 2"], [13, "2894 14759 29 -3 34 -8"], [13, "2882 14784 14 26 3 10"], [13, "2895 14789 28 -2 28 -8 3 23"], [13, "2906 14822 27 -9 33 -3"], [13, "2917 14729 13 18 0 29 1 30 0 29 3 23"], [13, "2922 14817 -17 24 -23 19 -12 6"], [13, "2943 14822 22 16"], [13, "3000 14726 5 25 -12 28 -15 22"], [13, "3003 14772 29 -5 29 -6"], [13, "3028 14776 2 25 -16 25 -32 17"], [13, "2988 14794 24 16 22 19 26 14 37 4"], [13, "2938 14868 29 0 29 -7 26 -2"], [13, "2970 14872 10 22 -3 38"], [13, "2986 14900 29 -7 13 -1"], [13, "2925 14895 15 24 7 19"], [13, "2889 14947 29 1 29 -5 29 -4 30 -4 29 -2 35 4"], [13, "3139 14784 29 -3 33 -8"], [13, "3147 14834 29 -6 27 -6"], [13, "3169 14788 9 18 2 30 1 30 -4 14"], [13, "3133 14897 26 -2 26 -14 32 -16"], [13, "3208 14763 15 23 5 29 9 34"], [13, "3226 14765 29 -3 29 -5 29 1 1 27 -4 29 -5 29"], [13, "3244 14806 29 -7 20 -1"], [13, "3245 14843 27 -8 25 -5"], [13, "3252 14768 11 13 1 30 1 29 1 30 1 29 -4 13"], [13, "3227 14880 28 0 29 -7 24 0"], [13, "3193 14924 29 0 29 -5 29 -3 30 -3 29 -1 13 4"], [5, "867 15091 -4 20 -18 17 -24 12"], [5, "870 15115 24 0 11 11 -16 18 -18 16 -20 14 -22 11 -11 5"], [5, "840 15134 16 16"], [5, "893 15171 -17 14 -19 15 -20 13 -9 3"], [5, "877 15190 24 -4 20 6 -13 21 -14 19 -18 17 -19 14 -22 10 -31 8"], [5, "849 15212 23 22"], [5, "1075 15129 0 21 -11 15"], [5, "1078 15152 24 -4 30 -7"], [5, "1098 15106 10 18 0 24 -4 24"], [5, "1063 15186 23 -2 24 -5 24 -4 24 1"], [5, "1086 15187 1 21 -14 20 -11 8"], [5, "1107 15183 6 20 1 24 19 12 24 -4 3 -21 -1 -12"], [5, "1027 15117 23 20"], [5, "1005 15182 22 -7 14 9 -6 22 7 29"], [5, "1009 15242 23 -3 23 0 24 8 23 7 23 7 24 2 30 -7"], [5, "1265 15114 8 22 -1 24 -1 25 -3 24 -3 23 -3 32"], [5, "1276 15118 22 1 24 -3 24 -2 24 -2 16 7 -1 24 -1 25 -1 24 0 24 1 24 -4 23 1 15"], [5, "1314 15128 -4 20 -16 18 -11 9"], [5, "1312 15150 24 -6 1 14 -14 20 -19 14 -22 10 -9 1"], [5, "1303 15161 18 14 20 14 22 8 10 -1"], [5, "1321 15195 15 12"], [5, "1312 15220 20 22"], [5, "1268 15257 16 -4 24 0 24 -1 24 -1 16 4"], [5, "1492 15119 10 19 0 24 -2 24 -6 23 -12 21 -17 17 -7 4"], [5, "1548 15104 8 20 -6 32"], [5, "1509 15164 24 0 23 -4 20 -2"], [5, "1505 15205 23 -3 23 -5 15 9 -2 24 -2 24 3 23"], [5, "1681 15131 9 21 0 24 -2 24 -1 24"], [5, "1697 15135 22 -2 22 0 0 24 0 24 1 24 -2 14"], [5, "1707 15155 10 18 -1 24 -3 24 -7 23 -17 17 -15 8"], [5, "1727 15232 19 22"], [5, "1788 15105 11 14 -1 24 0 24 -1 24 -5 17"], [5, "1803 15162 23 -7 18 -3"], [5, "1757 15213 11 19 5 23 2 14"], [5, "1771 15215 22 -2 24 -7 12 14 -13 27"], [5, "1781 15266 20 -7 31 -2"], [5, "1975 15094 23 9 7 7"], [5, "1936 15134 23 2 24 -3 24 -3 24 -3 17 2"], [5, "2006 15136 -1 20 -14 20 -19 15 -23 8 -23 2 -11 -1"], [5, "1956 15147 20 11 18 16 20 15 20 12 23 5 30 -1"], [5, "1963 15206 6 20 -8 23 -17 18 -9 5"], [5, "2003 15205 6 21 -1 24 0 24 1 13"], [5, "2201 15161 21 -1 23 -6 24 -6 10 11 -2 25 -2 24 -10 22 -23 -6"], [5, "2232 15100 10 20 -2 24 -3 24 -6 23 -9 23 -15 20"], [5, "2160 15102 20 14 6 9"], [5, "2134 15171 23 -6 21 -1 -7 23 8 22 1 21"], [5, "2138 15242 23 -2 23 -3 23 7 23 8 23 7 24 4 24 -2 16 -6"], [5, "2381 15109 2 18 -12 21 -11 21 27 -3"], [5, "2400 15143 -3 18 -14 20 -12 21 22 -4 11 -5"], [5, "2350 15241 22 -5 20 -14 14 -9"], [5, "2446 15098 0 20 -13 21 11 8 19 -3"], [5, "2450 15126 23 -4 0 17 -14 20"], [5, "2413 15170 24 -2 23 -6 24 -4 27 1"], [5, "2442 15173 -10 18 -21 14"], [5, "2434 15195 21 10 11 21 1 24 -9 22 -25 -10"], [5, "2438 15195 -11 19 -25 18"], [5, "2454 15210 -9 21 -17 17 -27 18"], [5, "2496 15182 -18 10 -10 12"], [5, "2467 15206 15 19 18 16 22 8 16 0"], [5, "2613 15251 11 17 -8 18 -5 7"], [5, "2698 15171 24 -3 23 -8 11 0"], [5, "2720 15113 11 14 1 25 0 24 0 24 -5 15"], [5, "2696 15230 22 -4 20 -13 20 -14 7 -5"], [5, "2796 15095 5 21 -11 21 -12 21 -11 14"], [5, "2784 15154 23 -6 24 -5 20 6 0 24 -2 24 -2 24 -5 24 -11 20 -29 -13"], [5, "2777 15180 25 17"], [5, "2763 15235 22 -6 19 -14 15 -10"], [5, "2987 15109 3 20 -10 21 -15 20 -15 13"], [5, "2981 15152 24 -4 24 -5 23 0 9 16 0 25 0 24 0 24 -4 24 -12 19 -26 -12"], [5, "2978 15186 30 14"], [5, "2961 15237 22 -2 21 -11 22 -11"], [5, "3148 15159 24 -3 22 -8 10 0"], [5, "3171 15099 10 15 1 24 1 24 1 24 1 24 2 24 0 22 -25 -6"], [5, "3131 15223 19 -7 19 -15 25 -19"], [5, "3225 15118 11 12 1 25 2 24 1 24 1 24 -1 24 1 14"], [5, "3206 15169 27 -9"], [5, "3205 15195 28 -9"], [5, "3197 15224 22 -5 12 -9"], [5, "3258 15103 13 14 2 24 2 24 1 24 1 25 1 24 -1 24 2 17"], [5, "3274 15153 23 -7 13 1"], [5, "3276 15187 24 -6 12 1"], [5, "3281 15219 23 -6 22 1"], [5, "3417 15140 23 0 24 -6 24 -6 13 -1"], [5, "3378 15206 23 1 24 -4 23 -5 24 -3 24 -4 24 -3 23 1 9 3"], [5, "3423 15161 10 19 1 25 -2 24 -7 22 -14 20 -10 7"], [5, "3470 15141 12 4 2 24 2 24 2 24 2 24 2 24 2 25"], [5, "3615 15164 24 -1 23 -5 24 -6 20 -2"], [5, "3609 15187 12 20 5 18"], [5, "3624 15193 23 -8 11 14 -7 10"], [5, "3632 15218 31 -6"], [5, "3604 15252 21 -1 23 -9 27 -13"], [5, "3654 15111 17 14 4 23 6 24 8 23 9 22 12 21 15 19 19 15 13 -13 3 -18"], [5, "3722 15177 2 21 -9 23 -14 19 -18 16 -15 10"], [5, "3701 15118 25 18"], [5, "3830 15170 23 -4 23 -7 9 0"], [5, "3857 15110 10 15 -1 25 0 24 -1 24 1 24 0 25 -2 21 -24 -8"], [5, "3817 15234 20 -7 19 -14 26 -19"], [5, "3913 15131 10 13 0 24 0 24 0 25 -1 24 -2 24 1 12"], [5, "3888 15176 27 -9"], [5, "3887 15203 29 -9"], [5, "3881 15237 22 -6 12 -8"], [5, "3945 15110 12 15 1 24 1 24 0 24 0 25 -1 24 -2 24 1 13"], [5, "3960 15162 22 -7 13 1"], [5, "3959 15194 23 -6 12 1"], [5, "3959 15226 23 -5 22 1"], [5, "4089 15174 23 0 23 -4 24 -6 18 -2"], [5, "4072 15169 9 20 -2 24 -5 23 -10 22 -24 19"], [5, "4086 15215 22 -7 10 14 -4 24 -15 11 -8 -7"], [5, "4121 15104 13 19 1 24 3 24 7 24 8 23 10 21 13 21 16 17 21 12 7 -21 3 -15"], [5, "4177 15193 1 21 -11 22 -16 18 -24 17"], [5, "4165 15124 24 16"], [5, "4300 15130 8 21 0 25 -2 24 -1 24 -4 24 -2 20"], [5, "4316 15136 17 2 24 -3 24 -4 24 -3 16 1 1 22 0 24 0 24 -1 24 0 24 -5 22 -31 -10"], [5, "4343 15156 2 21 -7 23 -12 21 -10 11"], [5, "4318 15174 13 20 13 20 4 13"], [5, "4387 15151 3 22 -6 24 -9 22 -20 25"], [5, "4364 15176 14 19 14 20 7 19"], [5, "4490 15177 24 -3 23 -7 19 -3"], [5, "4518 15109 11 13 0 24 0 24 0 24 -1 24 0 24 -2 24 0 18"], [5, "4522 15176 -6 22 -13 21 -14 19 -9 10"], [5, "4532 15191 18 14"], [5, "4585 15105 3 20 -10 22 -13 20 -7 8"], [5, "4589 15146 23 -6 11 10 -13 21 -14 19 -17 18 -18 16 -12 8"], [5, "4575 15167 17 11 20 14 21 12 23 6 23 0"], [5, "4564 15233 10 20 6 26"], [5, "4577 15231 21 -2 24 -5 6 20 -10 13"], [5, "4587 15271 22 -6 26 0"], [5, "4773 15272 -10 16 -19 1 -10 -16 7 -17 19 -3 13 21"], [14, "288 8917 31 1 31 2 30 1 30 1 29 2 29 0 29 0 28 1 28 -1 28 0 28 0 28 1 29 1 29 1 29 1 30 2 30 2 30 2 30 2 31 1 30 0 31 0 30 -1 30 -2 29 -1 30 -3 29 -2 29 -1 30 -2 29 -1 30 0 31 -1 30 0 31 1 32 0 32 0 32 -1 32 -1 32 -1 32 -1 31 -1 31 -1 31 -1 30 -1 30 0 30 1 29 1 29 2 29 2 29 3 29 2 30 2 29 2 30 1 30 1 31 0 30 -1 30 0 30 -1 30 0 29 -1 29 0 29 1 28 0 28 1 29 1 28 0 28 0 29 0 29 -1 29 -2 30 -2 31 -2 31 -3 31 -2 31 -2 32 -1 31 -1 31 -1 31 1 31 1 31 1 30 1 30 1 30 1 30 1 30 0 30 0 31 0 30 0 31 -1 31 1 32 0 31 1 32 2 31 2 31 2 31 2 30 2 30 1 29 1 29 1 28 0 28 -1 29 -2 28 -1 28 -2 28 -2 29 -1 29 -2 30 0 30 -1 30 0 30 0 30 0 30 0 31 0 29 -1 30 -1 29 -1 30 -2 29 -2 29 -1 29 -1 29 -1 30 1 30 0 30 2 31 2 32 2 31 2 32 2 32 2 32 2 32 1 32 0 31 0 31 0 31 -1 30 0 30 0 29 0 30 1 29 0 29 1 30 1 29 1 30 1 30 0 31 -1 30 -1 31 -2 30 -2 30 -2 30 -3 29 -2 30 -2 28 -1 29 -1 28 0 28 0 28 1 28 1 28 0 29 1 29 1 30 0 30 0 30 0 31 -1 31 0 32 0 31 0 31 1 31 1 30 2 31 2 30 2 30 2 30 2 30 2 30 1 30 1 30 -1 31 -1 31 -1 31 -1 32 -2 31 3 31 4 29 12 28 13 23 20 22 21 16 25 13 27 7 29 4 29 0 28 -1 29 -2 28 -2 28 -1 28 -1 29 -1 29 -1 29 0 30 0 31 0 32 0 31 0 32 0 33 0 31 -1 32 -1 31 -1 31 -1 30 -1 30 -1 30 -1 30 -1 30 0 30 0 31 1 31 1 31 1 31 2 31 2 31 2 31 2 30 1 29 2 29 1 28 1 28 0 28 0 27 0 28 -1 28 0 29 0 29 -1 30 0 30 0 31 1 31 0 30 1 31 1 30 0 30 1 29 0 29 0 30 -1 29 -1 30 -2 31 -2 31 -2 31 -2 32 -2 32 -1 33 -2 32 -1 32 -1 32 0 31 0 30 1 30 0 29 1 29 1 28 1 29 1 29 0 29 0 30 1 30 -1 30 0 30 0 30 0 30 0 30 0 29 1 28 1 29 1 28 2 28 1 28 2 28 2 29 2 29 1 30 1 31 1 31 0 32 -1 32 0 32 -2 32 -1 31 -1 31 -2 30 -1 31 -1 29 -1 30 -1 30 0 31 0 30 0 31 0 31 0 32 0 31 0 32 -1 31 -1 30 -1 30 -2 30 -1 29 -1 28 -2 28 -1 27 -1 28 0 28 0 28 1 29 1 30 2 30 1 30 2 30 2 31 2 30 1 30 2 30 0 29 1 29 0 29 0 30 0 29 0 30 -1 30 0 31 1 32 0 32 0 32 1 33 1 32 1 32 1 32 1 31 0 30 0 30 0 29 -1 29 -1 29 -2 29 -2 29 -2 30 -2 30 -2 30 -2 30 -1 31 -1 30 -1 30 0 29 1 29 0 28 1 28 0 28 1 28 0 28 1 28 0 29 0 29 -1 31 0 30 -1 32 0 31 0 32 0 31 0 32 1 31 2 30 1 31 2 30 2 30 2 30 2 30 1 30 2 31 1 31 0 32 0 32 0 32 -1 31 -1 31 -1 31 -2 30 -1 29 -1 29 0 28 -1 28 0 28 0 28 0 28 0 29 0 29 0 29 0 30 -1 31 -1 30 -1 30 -7 30 -6 29 -15 26 -15 26 -22 20 -22 21 -26 14 -27 13 -28 7 -29 5 -29 3 -29 2 -28 2 -28 2 -29 3 -28 2 -29 2 -29 1 -30 1 -29 0 -30 0 -30 0 -30 -1 -31 -1 -29 0 -30 -1 -30 0 -29 1 -29 0 -29 1 -28 0 -29 0 -29 0 -29 -1 -30 -1 -30 -2 -31 -2 -31 -2 -31 -3 -32 -2 -32 -1 -32 -2 -32 0 -31 0 -32 1 -31 1 -31 1 -30 2 -30 1 -30 1 -30 1 -29 0 -30 0 -30 0 -30 0 -30 0 -30 0 -31 1 -30 1 -31 1 -31 2 -30 2 -30 2 -30 2 -29 1 -29 1 -29 0 -28 -1 -28 -1 -28 -2 -28 -2 -28 -2 -28 -1 -29 -2 -30 -1 -29 -1 -30 0 -31 0 -31 0 -30 0 -31 0 -31 0 -31 -1 -30 -1 -31 -1 -30 -2 -30 -1 -29 -1 -30 -1 -30 0 -30 0 -30 2 -31 1 -31 2 -31 3 -32 2 -31 2 -32 2 -32 1 -32 1 -31 0 -31 0 -31 -1 -30 0 -30 -1 -29 0 -29 0 -28 1 -29 0 -28 1 -29 1 -29 1 -29 0 -30 0 -30 -1 -29 -2 -31 -2 -30 -2 -30 -3 -29 -2 -30 -2 -29 -2 -29 -1 -29 0 -29 0 -28 1 -29 1 -29 1 -28 1 -30 1 -29 0 -31 1 -30 -1 -31 0 -32 0 -32 0 -31 0 -32 0 -32 1 -31 2 -32 2 -30 2 -31 2 -30 2 -30 2 -30 1 -30 1 -30 0 -29 -1 -31 -1 -30 -2 -31 -1 -31 -2 -30 -2 -31 -1 -31 -1 -31 0 -31 0 -30 0 -29 0 -29 0 -29 0 -28 -1 -29 -1 -27 -2 -28 -1 -28 -2 -29 -2 -28 -1 -29 -1 -30 0 -30 1 -30 1 -30 2 -31 2 -31 2 -30 2 -31 2 -30 2 -30 1 -30 0 -29 0 -30 0 -29 0 -30 0 -30 0 -30 0 -30 0 -31 1 -32 1 -31 1 -32 1 -32 1 -32 0 -32 0 -32 -1 -31 -2 -31 -2 -30 -5 -30 -7 -27 -12 -26 -16 -24 -18 -20 -22 -17 -24 -13 -26 -10 -27 -4 -29 -3 -29 0 -29 0 -30 0 -30 -1 -30 0 -30 1 -31 0 -30 1 -30 1 -30 1 -30 1 -28 2 -29 2 -28 2 -27 1 -28 1 -28 1 -28 0 -29 0 -29 -1 -30 -1 -31 -2 -31 -1 -31 -2 -32 -1 -31 -2 -31 -1 -31 -1 -31 0 -30 -1 -30 0 -30 0 -29 0 -31 0 -30 0 -31 0 -32 0 -32 -1 -31 -1 -32 -2 -32 -1 -31 -1 -31 -1 -30 -1 -30 0 -29 0 -28 0 -28 1 -28 2 -28 1 -28 2 -29 2 -29 2 -30 2 -30 1 -30 1 -30 1 -30 1 -30 0 -29 0 -29 -1 -29 0 -29 -1 -29 0 -28 0 -30 0 -29 1 -31 0 -31 1 -31 1 -33 1 -32 0 -32 0 -32 0 -32 -1 -32 -1 -31 -1 -30 -2 -30 -2 -29 -2 -30 -2 -29 -2 -30 -2 -30 -1 -30 -1 -31 0 -30 0 -31 1 -31 0 -30 1 -30 1 -29 1 -29 1 -28 0 -28 0 -27 0 -28 0 -28 0 -28 0 -29 -1 -29 0 -30 1 -31 0 -31 1 -31 2 -31 1 -31 2 -31 2 -30 2 -30 1 -30 2 -30 1 -30 1 -30 0 -30 -1 -31 0 -31 -2 -32 -1 -32 -1 -32 -2 -32 -1 -32 -1 -31 -1 -31 0 -30 -1 -30 0 -29 0 -28 1 -28 0 -28 -1 -29 0 -28 -1 -29 -1 -30 -1 -30 -1 -30 -2 -30 -1 -30 -2 -30 -1 -29 -1 -29 0 -29 0 -28 1 -29 1 -28 1 -29 2 -29 2 -30 2 -30 1 -31 2 -32 1 -32 1 -32 0 -32 1 -32 0 -32 -1 -31 0 -31 0 -30 0 -30 0 -30 1 -29 0 -30 1 -30 1 -31 1 -30 1 -31 1 -31 0 -31 0 -31 0 -30 -1 -30 -1 -29 -2 -29 -2 -28 -2 -27 -2 -28 -2 -27 -1 -28 -2 -29 -1 -29 0 -29 0 -30 0 -31 0 -31 1 -30 0 -31 1 -31 0 -30 1 -30 0 -30 -1 -30 0 -29 -1 -30 0 -30 0 -31 -1 -31 0 -31 1 -32 1 -32 1 -33 2 -32 2 -32 2 -31 2 -31 1 -30 2 -29 1 -29 4 -29 6 -28 9 -26 14 -26 16 -23 20 -20 22 -18 26 -14 27 -11 28 -5 29 -4 30 -1 30 0 30 -1 3 0"], [9, "470 16187 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "278 16036 31 0 31 0 30 0 31 -1 30 0 30 -1 31 -1 30 -1 10 22 1 31 0 30 1 31 0 30 1 31 1 31 1 31 -14 19 -30 2 -30 1 -30 1 -30 1 -29 1 -30 0 -30 0 -26 -6 -1 -31 -1 -32 -1 -31 -1 -31 -1 -31 -1 -31 -1 -30 -1 -35"], [10, "301 16239 22 -22 21 -22 21 -22 24 10 22 20 24 11 18 -25 18 -25 20 -10 19 22 19 23 12 13"], [10, "351 16095 0 14"], [11, "720 16303 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "830 16013 15 34 1 40 1 40 0 39 -3 40 -3 40 3 19"], [3, "850 16016 37 -1 39 -7 39 -6 40 -6 28 9 3 35 1 39 2 40 3 39 4 39 -1 36 2 34"], [3, "914 16027 -4 34 -25 32 -18 18"], [3, "917 16071 38 -12 6 22 -21 33 -29 27 -35 18 -17 4"], [3, "905 16088 31 20 34 21 38 10 19 -2"], [3, "932 16140 26 19"], [3, "923 16177 37 34"], [3, "857 16254 24 -8 39 -4 40 -4 39 -3 30 3"], [3, "1254 16004 35 19 8 12"], [3, "1184 16097 30 0 39 -9 38 -10 39 -9 36 -6 14 3"], [3, "1296 16088 15 33 -8 39 -16 36 -28 28 -35 18 -50 13"], [3, "1215 16137 33 19 29 27 29 27 30 24 34 21 39 3 45 1"], [3, "1589 16237 17 27 -13 29 -8 13"], [3, "1786 15997 1 35 -21 34 -18 18"], [3, "1792 16034 38 -8 23 -3"], [3, "1805 16052 22 21"], [3, "1887 15979 2 34 -32 42"], [3, "1892 16021 39 -7 35 -8"], [3, "1901 16043 32 25"], [3, "1899 16089 -37 3 -35 18 -41 13"], [3, "1778 16145 39 -1 38 -9 39 -10 18 -2"], [3, "1749 16205 38 -4 39 -10 38 -9 39 -8 39 -5 25 4"], [3, "1823 16114 14 31 -3 39 3 40 23 28 39 5 39 -3 38 -9 11 -31 -1 -26"], [3, "2152 16003 34 20 10 14"], [3, "2099 16110 38 -5 36 -10 -1 32 -4 40 -4 40 25 4 23 -16"], [3, "2240 16059 39 -5 38 -9 8 32 -20 32"], [3, "2260 16131 34 -13 39 -2"], [3, "2230 16113 12 31 -3 40 4 39 29 22 40 3 39 -4 23 -24 1 -33"], [3, "2583 16080 38 -1 39 -9 34 -3"], [3, "2570 16005 9 28 -8 39 -9 39 -7 39 28 -2 38 -9 40 -7 39 1 5 31 -9 39 -11 37 -21 32 -38 -25"], [3, "2493 16208 38 1 38 -8 39 -7 39 -4 24 7"], [3, "2874 16013 6 32 -16 36 -19 35 26 10 21 -6"], [3, "2909 16078 -3 34 -22 33 -18 33 35 -7 23 -10"], [3, "2838 16237 36 -5 34 -21 28 -17"], [3, "3017 16010 -4 28 -28 28 -19 14"], [3, "2943 16080 18 31 3 39 1 39 12 25 36 -32"], [3, "2975 16134 39 -8 36 -16 17 -2"], [3, "2990 16071 20 28 9 38 15 37 20 34 29 26 25 -11 4 -47"], [3, "3228 16047 39 -6 25 13 -21 36"], [3, "3240 16112 35 -13 16 1"], [3, "3220 16099 9 35 3 32 38 -9 17 26 -7 39 -12 37 -30 9 -23 -15"], [3, "3409 16050 -7 32 -39 32"], [3, "3301 16147 39 -2 39 -9 39 -5 39 4"], [3, "3334 16027 16 25 1 39 1 39 -1 39 -1 40 -3 39 18 13 32 -29"], [3, "3359 16152 26 27 26 28 31 25 43 6"], [12, "316 16811 10 -25 11 -25 10 -24 11 -25 10 -25 10 -24 19 -16 25 -8 26 -8 25 -8 22 9 19 20 16 21 -10 25 -11 24 -10 24 -12 23 -27 5 -26 5 -27 6 -26 6 -27 6 -27 6 -17 4"], [12, "312 16808 20 -19 21 -19 20 -18 21 -19 25 -22"], [12, "433 16702 3 2"], [12, "483 16614 21 -19 20 9 19 20 13 21 -22 21"], [13, "863 16549 26 13 8 10"], [13, "815 16625 24 0 29 -7 29 -6 29 -7 29 -6 10 3"], [13, "898 16619 12 24 -6 29 -12 28 -20 21 -27 14 -28 9 -12 2"], [13, "838 16655 26 15 21 20 22 20 24 19 25 16 29 4 38 1"], [13, "1142 16535 27 13 7 8"], [13, "1087 16577 -5 28 -8 25"], [13, "1102 16591 26 -8 29 -7 29 -5 30 -4 25 8 -19 25"], [13, "1117 16620 28 -2 28 -10 19 10 -23 27"], [13, "1152 16646 15 25 4 30 0 30 -12 20 -32 -16"], [13, "1066 16682 28 2 30 -6 29 -5 30 -3 29 -4 30 -4 27 6"], [13, "1426 16617 28 -3 29 -8 22 -4"], [13, "1417 16562 8 21 -4 29 -4 30 -2 29 24 -7 29 -9 28 -6 28 2 -2 29 -5 29 -7 29 -21 9 -19 -12"], [13, "1367 16707 28 -2 29 -7 29 -6 29 -5 14 4"], [13, "1665 16567 4 25 -15 26 -17 24 -19 23 -11 11"], [13, "1647 16632 6 27 0 30 -1 30 -1 36"], [13, "1703 16583 29 -1 29 -8 16 0"], [13, "1689 16625 13 24 8 35"], [13, "1694 16622 25 -1 29 -6 29 -5 17 17 -12 27 -8 19"], [13, "1719 16647 29 -6 22 -1"], [13, "1712 16678 26 -7 32 0"], [13, "1730 16592 14 15 0 30 -1 29 -2 29 -9 28 -22 19 -31 12"], [13, "1679 16688 27 8 23 18 24 18 24 17 28 7 28 -1"], [13, "2003 16581 -28 3 -26 15 -32 13"], [13, "1896 16654 28 0 29 -6 29 -6 28 -2"], [13, "1957 16603 13 18 0 30 -1 30 -2 29 -2 30 0 27"], [13, "1960 16650 -12 26 -18 24 -21 22 -17 16"], [13, "1973 16668 25 26"], [13, "2025 16608 9 26 -1 30 0 31"], [13, "2066 16558 14 19 0 29 -1 30 0 30 1 29 1 30 -2 28 -25 -1 -17 -9"], [13, "2186 16603 10 26 1 30 -3 29 -1 21"], [13, "2198 16604 28 -3 24 4 -1 30 1 29 0 36"], [13, "2212 16624 11 22 -1 30 -4 29 -12 27 -32 23"], [13, "2235 16717 22 24"], [13, "2301 16570 12 18 0 30 0 29 -1 30 -5 11"], [13, "2318 16633 27 -8 19 -4"], [13, "2266 16698 13 24 6 29 2 12"], [13, "2288 16699 28 -2 28 -8 9 23 -13 25"], [13, "2296 16755 26 -8 33 -1"], [6, "2620 16516 25 0 25 -1 25 0 25 1 25 0 25 1 24 3 23 8 20 15 16 19 10 23 4 25 0 26 -1 25 1 25 0 25 0 25 -2 24 -8 24 -13 20 -19 15 -22 10 -23 5 -24 1 -24 1 -25 0 -24 1 -25 1 -24 1 -25 -3 -23 -8 -21 -15 -15 -20 -10 -24 -4 -25 0 -27 -1 -26 0 -26 0 -26 0 -26 4 -25 10 -23 15 -20 21 -14 23 -8 25 -3 25 -1 25 -2 25 -1 18 -1"], [7, "2641 16556 23 17"], [7, "2617 16597 26 -2 25 -6 21 -3"], [7, "2625 16608 12 15"], [7, "2669 16597 -4 23 -8 10"], [7, "2589 16647 25 -1 26 -7 25 -6 22 -2"], [7, "2603 16674 25 -3 26 -7 32 -5"], [7, "2644 16645 8 20 0 26 -1 27 -24 -6"], [7, "2615 16689 -10 32"], [7, "2654 16678 19 12"], [7, "2746 16568 -8 19 -23 13"], [7, "2695 16600 9 22 -1 27 -4 26 -8 25 -16 28"], [7, "2711 16640 22 -7 25 -6 22 0"], [7, "2738 16639 10 12 -1 27 0 26 -1 27 -1 25"], [8, "2902 16512 22 -21 21 -21 7 -8"], [8, "2922 16582 29 -9 31 -11"], [5, "863 16921 10 16 -1 24 -4 22"], [5, "876 16963 23 -8 17 0"], [5, "831 16990 10 20 4 26"], [5, "847 16990 22 0 24 -6 19 8 -11 21"], [5, "851 17030 20 -6 24 -4 17 3"], [5, "822 17049 -9 22 -9 16"], [5, "848 17053 12 24"], [5, "883 17048 14 26"], [5, "915 17040 18 16 14 23"], [5, "1010 16952 23 0 24 -4 21 0"], [5, "1044 16958 9 17 0 24 -1 24 -1 24 -11 15 -20 -11"], [5, "1085 16939 22 -1 24 -3 24 -2 13 4"], [5, "1113 16944 -3 19 -7 8"], [5, "1086 16967 8 20 0 24 -3 24 0 15"], [5, "1099 16975 24 -2 24 -2 5 19 -1 25 1 24 -2 14"], [5, "1110 16988 11 18 -2 24 -5 23 -11 22 -19 14 -15 6"], [5, "1132 17061 18 17 12 21"], [5, "1241 16974 23 -2 24 -6 17 -1"], [5, "1269 16911 10 12 0 24 -1 24 -2 24 -1 24 -2 24 -3 24 0 21"], [5, "1275 16977 -6 23 -13 21 -13 20 -16 17"], [5, "1285 16994 16 20"], [5, "1320 16943 18 17"], [5, "1371 16921 -1 19 -17 19"], [5, "1311 16981 24 0 24 -4 24 -2"], [5, "1314 17012 24 0 24 -4 10 1"], [5, "1296 17055 23 0 24 -3 24 -2 24 0 10 4"], [5, "1457 16993 21 1 24 -5 23 -5 19 1 -2 25 -3 24 -4 24 -11 21 -24 -12"], [5, "1492 16926 14 17 -3 24 -4 24 -5 23 -9 23 -11 21 -16 18 -16 9"], [5, "1558 16997 8 18 4 24 3 24 2 9"], [5, "1570 16996 23 -2 23 -2 5 20 -5 23 -7 11"], [5, "1577 17059 23 -6 22 1"], [5, "1723 16936 10 20 7 28"], [5, "1741 16940 20 0 24 -5 19 7 -12 24"], [5, "1749 16982 21 -6 24 -4 13 2"], [5, "1683 17006 23 1 24 -3 25 -3 24 -3 24 -2 24 -1 24 4"], [5, "1752 17010 2 19 11 9 24 -5 16 11 -4 24 -10 22 -19 4 -15 -12"], [5, "1916 16972 24 -2 32 -7"], [5, "1950 16916 9 17 -2 24 -1 24 -1 25 -1 24 0 24 -5 19 -26 -11"], [5, "1905 17029 21 -7 19 -14 26 -16"], [5, "2051 16940 -23 2 -22 10 -14 4"], [5, "1974 16990 24 -2 24 -4 24 -3 24 -2 10 3"], [5, "2017 16952 9 20 -1 24 -1 24 -1 25 -6 20"], [5, "2006 17009 -22 12"], [5, "1974 17017 8 20 3 24 3 18"], [5, "1987 17045 19 -3"], [5, "2033 17010 24 -2 8 16 -6 24 -7 28"], [5, "2034 17035 22 -4"], [5, "1995 17072 22 -3 24 -2 10 -3"], [5, "2215 16993 -7 22 -16 18 -17 17 -19 16 -24 13"], [5, "2183 16960 21 10 13 21 10 21 12 21 13 20 15 18 23 7 20 6"], [5, "2413 16922 21 12 7 8"], [5, "2371 16982 19 0 23 -5 24 -6 23 -5 24 -5 12 2"], [5, "2440 16982 10 20 -5 24 -10 22 -16 18 -21 12 -23 8 -15 2"], [5, "2391 17010 21 12 17 16 18 17 19 15 21 13 23 4 24 0 10 0"], [5, "2646 16920 26 17"], [5, "2605 16954 -4 22 -5 19"], [5, "2614 16965 21 -7 24 -5 24 -3 24 -4 15 11 -13 16"], [5, "2627 16989 23 -2 23 -8 12 11 -17 19"], [5, "2655 17009 12 21 4 24 -1 24 -12 12 -23 -11"], [5, "2588 17040 23 1 24 -5 24 -4 24 -3 24 -3 24 -3 17 5"], [5, "2830 16985 24 -1 23 -5 24 -7 21 -2"], [5, "2824 17010 11 20 4 17"], [5, "2834 17014 23 -8 10 13 -7 10"], [5, "2844 17043 22 -7 8 0"], [5, "2815 17075 21 0 22 -10 28 -13"], [5, "2873 16934 17 14 3 24 6 23 7 23 9 23 12 21 15 19 20 13 10 -18 3 -14"], [5, "2935 16997 1 22 -9 22 -14 20 -19 16 -15 11"], [5, "2917 16939 24 16"], [5, "3115 16930 -22 4 -20 13 -14 5"], [5, "3049 16966 14 19"], [5, "3080 16957 12 12"], [5, "3121 16947 -6 17 -11 11"], [5, "3026 17015 21 0 23 -6 24 -6 23 -5 9 2"], [5, "3085 16985 6 15 1 25 1 24 0 24 3 22"], [5, "3085 17014 -11 21 -16 18 -18 16 -13 7"], [5, "3097 17021 21 17"], [5, "3180 16922 0 21 -14 19 -17 17 -8 5"], [5, "3177 16983 -1 20 -16 19 -16 13"], [5, "3185 17026 1 20 -13 20 -16 18 -19 15 -15 9"], [5, "3323 16923 -1 20 -15 18 -25 21"], [5, "3322 16957 23 -4 12 9 -13 21 -8 7"], [5, "3294 17003 23 -1 23 -6 23 -7 15 13 -11 23"], [5, "3326 16999 6 21 -5 9"], [5, "3296 17043 16 -5 24 -6 24 -4 20 0"], [5, "3283 16997 9 20 0 25 3 24 11 21 22 8 24 2 24 0 24 -4 22 -8 -1 -24 -1 -16"], [5, "3515 16930 5 20 -12 21 -13 20 -15 19 -13 13"], [5, "3505 16988 6 22 0 24 0 24 -1 25 1 13"], [5, "3557 16945 24 0 23 -6 17 -1"], [5, "3539 16975 11 19 6 24 2 9"], [5, "3547 16976 20 0 24 -4 23 -4 20 8 -8 23 -8 24"], [5, "3563 17002 23 -4 21 -1"], [5, "3563 17029 21 -5 29 0"], [5, "3574 16953 12 12 1 24 0 24 -1 24 -4 24 -15 19 -21 11 -13 4"], [5, "3535 17037 22 6 19 15 19 15 20 14 21 11 24 1 11 0"], [5, "3791 16952 -22 2 -22 11 -21 8"], [5, "3705 17004 23 0 24 -4 24 -5 18 0"], [5, "3753 16968 10 15 -1 25 -1 24 -1 24 -1 24 0 15"], [5, "3756 17004 -11 21 -14 19 -18 17 -10 9"], [5, "3769 17019 19 21"], [5, "3806 16974 7 22 -1 24 1 21"], [5, "3840 16936 11 16 0 24 0 24 0 24 1 24 1 24 -7 19 -27 -14"], [5, "3943 16950 9 21 1 24 -1 24 0 20"], [5, "3952 16953 23 -2 21 3 0 24 2 24 0 33"], [5, "3961 16973 10 18 1 24 -3 24 -8 23 -18 15 -9 4"], [5, "3985 17051 19 21"], [5, "4039 16928 11 15 1 24 0 24 0 24 -3 12"], [5, "4055 16981 22 -6 16 -2"], [5, "4015 17034 11 19 5 24 3 12"], [5, "4029 17032 23 -1 23 -6 9 17 -10 22"], [5, "4039 17081 21 -6 29 -1"], [5, "4182 17069 11 16 -8 18 -5 8"], [5, "4280 16978 24 0 24 -3 0 19 -9 23 -11 21 -17 17 -21 12 -14 2"], [5, "4278 17000 17 17 16 18 16 18 4 13"], [5, "4351 16968 23 0 24 -6 12 11 -7 23 -10 22 -12 22 -16 17 -21 13 -9 5"], [5, "4347 16995 15 15 13 20 14 21 15 19 20 12 27 7"], [5, "4531 16973 24 1 24 -3 24 -5 23 -1"], [5, "4494 17021 23 3 24 -4 24 -3 24 -3 24 -2 24 -3 24 1 8 5"], [5, "4569 16923 13 10 0 24 -1 24 -1 25 0 24 -1 24 -5 13"], [5, "4522 17034 7 21 -4 24 22 -1 23 -5 24 -4 24 -3 9 4"], [5, "4623 17028 11 18 3 24 2 27"], [5, "4738 16944 22 -7 2 17 -1 22 10 21 -24 -1"], [5, "4721 16939 10 20 2 24 1 24 1 25 -1 24 -2 24 0 11"], [5, "4809 16972 24 -1 23 -8 19 -2"], [5, "4833 16929 7 16 -6 24 -8 22 -14 20 -7 7"], [5, "4824 16999 2 25 -2 24 -4 25"], [5, "4829 17001 22 -5 9 17 2 24 2 24 -12 10 -11 -5"], [5, "4829 17026 18 -4"], [5, "4831 17042 19 -5"], [5, "4776 16966 13 14"], [5, "4759 17027 23 -7 2 18 5 22 0 14"], [5, "4759 17074 24 1 23 8 23 7 23 7 24 -1 23 -5"], [5, "4951 16953 9 21 2 25 0 24 0 24 2 16"], [5, "4966 16954 22 -5 11 14 1 24 2 24 0 25 0 24"], [5, "4964 17004 19 -6"], [5, "4971 17055 22 -6"], [5, "5010 16985 23 -1 23 -5 24 -5 24 -4 8 2"], [5, "5063 16921 11 18 0 24 2 25 2 24 1 24 2 24 0 18 -22 -4 -9 -4"], [5, "5022 17013 24 21"], [5, "5215 16928 2 20 -11 22 -13 20 -20 23"], [5, "5204 16984 5 24 0 24 -1 24 1 21"], [5, "5226 16983 6 20 0 24 2 15"], [5, "5260 16916 1 21 -13 20 -12 12"], [5, "5260 16955 23 -8 12 8 -13 20 -16 18 -20 14 -11 6"], [5, "5251 16965 20 11 19 15 21 13 23 4 19 -3"], [5, "5283 17005 -17 16 -17 12"], [5, "5298 17020 -16 15 -18 17 -14 8"], [5, "5297 17035 -3 20 -18 17 -19 14 -18 9"], [5, "5413 16946 23 -4 23 -3 -1 22 -9 13"], [5, "5426 16986 22 -4 14 0"], [5, "5408 16983 11 19 -1 24 10 11 20 -14 8 -6"], [5, "5496 16910 6 19 -10 22 -13 21 -7 9"], [5, "5489 16974 23 -5 24 -6 21 -4"], [5, "5511 16972 8 19 -7 23 -13 20 -20 14 -28 9"], [5, "5470 16993 18 13 15 18 16 18 18 16 23 7 19 1"], [5, "5671 17081 -10 17 -19 1 -11 -16 8 -18 19 -2 12 20"], [12, "328 17471 27 -1 27 -1 27 -1 27 -1 27 -1 27 -1 27 -1 11 -1"], [12, "329 17544 27 -2 26 -2 27 -1 27 -2 27 -1 27 -1 27 -1 11 0"], [12, "333 17619 26 -2 27 -1 26 -2 27 -1 26 -1 27 -1 27 -1 11 -1"], [13, "828 17391 3 26 -15 26 -16 15"], [13, "838 17412 28 -7 19 -3"], [13, "845 17430 18 16"], [13, "908 17374 3 25 -15 25 -9 10"], [13, "921 17401 29 -5 29 -7"], [13, "923 17423 26 18"], [13, "923 17454 -28 2 -26 14 -35 12"], [13, "829 17507 29 -1 29 -6 29 -9 18 -2"], [13, "809 17551 29 -2 29 -7 29 -7 29 -6 29 -6 28 3"], [13, "862 17480 13 23 -2 30 3 29 14 25 29 6 30 -1 29 -6 19 -16 -2 -34"], [13, "1114 17389 26 15 7 11"], [13, "1069 17474 28 -4 28 -6 -1 22 -4 30 -4 29 17 7 19 -14"], [13, "1181 17431 29 -4 29 -7 7 24 -16 25"], [13, "1192 17490 25 -10 30 -1"], [13, "1174 17476 8 24 -2 29 2 30 21 18 30 2 30 -3 20 -16 1 -28"], [13, "1361 17469 30 -3 28 -6 4 24 -7 29 -11 27 -18 24 -25 16 -14 3"], [13, "1365 17495 23 18 22 20 22 20 9 17"], [13, "1441 17447 29 -2 28 -9 17 12 -5 30 -8 28 -11 28 -19 22 -32 23"], [13, "1441 17480 20 16 19 23 19 23 21 21 25 14 38 6"], [13, "1662 17409 3 25 -13 26 -16 25 -18 24 -7 7"], [13, "1663 17460 34 -10"], [13, "1639 17492 29 -6 19 -4"], [13, "1624 17532 28 -6 32 -9"], [13, "1649 17497 12 24 -1 30 -1 28 28 -20"], [13, "1737 17456 29 -2 29 -8 17 -1"], [13, "1766 17408 4 25 -9 29 -10 27 -1 22 29 -6 37 -3"], [13, "1729 17542 29 -1 29 -6 30 -3 18 4"], [13, "1778 17473 8 21 -1 30 -1 29 0 25"], [13, "1707 17438 17 20"], [13, "1681 17503 28 -6 -3 27 7 27 -2 13"], [13, "1690 17564 29 3 27 12 27 12 28 7 39 -5"], [13, "1986 17394 12 22 -1 30 -7 29"], [13, "2003 17438 29 -2 24 -3"], [13, "1892 17493 29 1 30 -5 29 -3 30 -3 29 -3 30 -2 26 6"], [13, "1983 17491 7 22 -2 29 -2 30 -1 30 3 13"], [13, "2010 17515 27 13 10 15"], [13, "2217 17422 13 23 -1 30 -3 30 -8 28 -14 26 -29 25"], [13, "2287 17401 9 25 -7 37"], [13, "2237 17476 28 0 29 -5 23 -2"], [13, "2230 17518 28 -4 29 -6 18 11 -2 30 -3 29 4 26"], [6, "2617 17354 25 0 25 -1 26 0 25 1 26 0 25 1 25 4 24 8 21 15 16 20 11 23 4 26 0 26 -1 25 0 25 0 25 0 25 -3 25 -8 23 -15 20 -19 15 -22 9 -24 4 -24 0 -24 0 -24 1 -24 0 -24 1 -24 0 -24 -2 -23 -9 -19 -15 -16 -20 -10 -23 -3 -26 -1 -26 0 -26 -1 -27 -1 -26 0 -26 2 -26 10 -23 15 -20 19 -14 23 -8 25 -3 25 -1 25 -1 25 -1 18 0"], [7, "2653 17405 23 17"], [7, "2629 17443 26 -1 26 -6 19 -2"], [7, "2634 17460 12 16"], [7, "2679 17445 -4 23 -8 9"], [7, "2600 17495 25 0 26 -6 26 -6 21 0"], [7, "2616 17522 25 -2 25 -6 31 -4"], [7, "2655 17495 8 20 0 26 -1 27 -23 -7"], [7, "2632 17536 -10 32"], [7, "2668 17526 19 12"], [7, "2757 17421 -8 19 -22 12"], [7, "2710 17451 9 23 -1 26 -4 26 -9 25 -16 25"], [7, "2726 17491 22 -6 25 -6 21 1"], [7, "2750 17490 10 13 0 26 0 26 -1 27 -1 23"], [8, "2902 17350 22 -21 21 -21 7 -8"], [8, "2922 17420 29 -9 31 -11"], [5, "783 17821 23 -3 23 -8 20 -3"], [5, "814 17758 10 16 -1 24 -1 24 -1 24 0 24 0 25 -2 23 -20 -3 -8 -4"], [5, "766 17886 20 -7 19 -16 20 -14 19 -13"], [5, "866 17816 20 -9 24 -6 19 6 -7 23 -8 9"], [5, "889 17811 5 22 -5 10"], [5, "863 17857 21 -8 24 -5 20 0"], [5, "856 17809 6 21 -1 24 -1 24 4 23 19 15 24 3 23 -2 22 -10 6 -22 1 -14"], [5, "1084 17753 3 21 -13 20 -15 19 -16 18 -18 16 -27 17"], [5, "1090 17779 14 19 16 18 18 17 22 8 27 6"], [5, "1064 17853 21 -9 23 -1 -2 22 -9 22 -24 -11"], [5, "1053 17843 4 22 -2 24 2 24 20 14 24 4 24 -2 23 -8 4 -23 0 -13"], [5, "1319 17755 22 9 7 7"], [5, "1283 17793 23 1 24 -4 23 -5 25 -2"], [5, "1271 17789 8 18 -3 24 -4 24 -7 24 -10 22 -13 20 -10 12"], [5, "1296 17831 24 0 24 -5 31 -6"], [5, "1322 17804 3 21 -9 22 -11 22 16 4 24 -5 32 -1"], [5, "1268 17903 24 1 24 -5 24 -3 24 -3 24 -2 19 4"], [5, "1336 17843 7 19 -1 24 -1 24 -1 25 2 10"], [5, "1483 17782 13 18 5 24 8 25"], [5, "1496 17785 21 0 24 -4 24 -5 23 1 0 22 -7 23 -6 25"], [5, "1517 17816 23 -5 23 -1"], [5, "1514 17843 19 0 23 -5 9 -2"], [5, "1528 17787 10 17 0 24 0 25 0 24 -4 28"], [5, "1505 17878 24 0 24 -4 26 -4"], [5, "1463 17916 24 0 24 -4 24 -4 24 -3 24 -2 24 -3 25 5"], [5, "1720 17768 4 16 -10 22 -8 11"], [5, "1694 17817 9 20 2 24 4 31"], [5, "1705 17825 23 -4 19 2 1 24 0 25 -3 30"], [5, "1713 17855 24 -4"], [5, "1717 17892 21 -7"], [5, "1792 17758 6 20 -10 22 -12 21 -13 16"], [5, "1785 17816 24 -5 23 -1 4 22 0 24 -1 24 -6 24 -16 10 -18 -12"], [5, "1772 17850 22 21"], [5, "1936 17772 1 21 -12 20 -15 13"], [5, "1943 17794 23 -4 17 -2"], [5, "1948 17805 14 14"], [5, "1999 17761 2 21 -14 20 -8 8"], [5, "2004 17789 24 -3 24 -4"], [5, "2012 17803 21 16"], [5, "2011 17828 -23 0 -22 10 -29 8"], [5, "1929 17864 24 1 24 -5 23 -5 17 -2"], [5, "1910 17900 23 0 24 -5 24 -4 24 -4 24 -3 24 3"], [5, "1960 17844 9 19 -2 24 1 24 9 22 23 7 24 1 24 -3 19 -9 0 -32"], [5, "2169 17773 21 12 5 8"], [5, "2126 17846 23 -4 23 -7 -1 19 -4 24 -3 24 14 4 16 -11"], [5, "2217 17807 24 -4 23 -6 5 19 -13 21"], [5, "2229 17853 20 -9 24 -2"], [5, "2210 17840 6 19 -2 24 2 24 18 13 24 1 24 -4 15 -15 0 -20"], [5, "2392 17776 3 20 -12 21 -14 20 -21 23"], [5, "2383 17828 4 23 0 24 -1 25 0 26"], [5, "2404 17832 24 -3 26 -6"], [5, "2422 17779 8 13 -2 24 -2 24 -6 23"], [5, "2398 17867 8 21 4 21"], [5, "2408 17861 23 -2 10 13 -7 12"], [5, "2417 17901 30 -5"], [5, "2470 17772 6 19 -8 23 -9 22 -9 14"], [5, "2472 17830 23 -5 30 -7"], [5, "2485 17829 6 19 -5 24 -11 21 -18 17 -15 9"], [5, "2459 17861 17 16 15 19 16 18 21 11 15 2"], [5, "2625 17828 23 -2 23 -7 22 -8 17 -3"], [5, "2614 17824 10 19 0 25 -4 24 -9 22 -21 19"], [5, "2628 17872 22 -9 11 14 -4 24 -14 9 -8 -5"], [5, "2653 17756 14 18 3 24 5 23 9 23 9 22 12 21 16 19 18 16 20 2 3 -31"], [5, "2714 17835 3 21 -10 22 -15 19 -22 18"], [5, "2699 17771 24 14"], [5, "2874 17760 11 18 1 24 -3 22"], [5, "2888 17795 23 -3 19 -4"], [5, "2807 17842 24 -1 23 -5 24 -4 24 -4 24 -3 24 -4 17 5"], [5, "2878 17836 7 17 0 24 1 25 4 31"], [5, "2901 17854 22 9 9 12"], [5, "3068 17773 12 18 0 24 -1 24 -5 24 -9 22 -15 19 -15 11"], [5, "3128 17753 9 19 -1 24 -5 11"], [5, "3086 17821 23 0 24 -4 24 -4"], [5, "3083 17862 23 -4 24 -5 19 3 -1 24 -1 24 0 25 3 8"], [5, "3285 17757 22 12 8 11"], [5, "3247 17814 23 -1 24 -5 24 -4 12 2"], [5, "3295 17842 22 6 -2 21 -9 22 -12 21 -25 -14"], [5, "3291 17819 -2 19 -13 21 -15 18 -17 18 -13 9"], [5, "3360 17752 6 20 -8 23 -12 21 -12 14"], [5, "3349 17818 24 -4 23 -6 18 0"], [5, "3371 17822 8 19 -6 23 -12 22 -18 15 -23 9"], [5, "3333 17848 18 17 14 20 15 18 20 14 31 7"], [5, "3552 17768 10 12 0 24 -1 24 -1 24 -1 24 -6 28"], [5, "3568 17837 23 -5 27 -4"], [5, "3483 17913 23 4 24 -3 24 -2 25 -2 24 -1 24 -1 25 7"], [5, "3782 17766 2 19 -15 19 -16 18"], [5, "3728 17822 12 19 2 24 3 24 5 25"], [5, "3736 17826 23 3 24 -3 24 -3 24 -5 18 8 -3 24 -4 24 -5 24 -8 29"], [5, "3747 17861 20 0 24 -3 25 0"], [5, "3752 17905 19 2 24 -2 28 -1"], [5, "3928 17832 24 -2 23 -6 21 -2"], [5, "3958 17765 11 15 -1 24 -1 24 0 25 -1 24 -1 24 -3 24 0 12"], [5, "3957 17836 -6 22 -12 21 -14 20 -10 12"], [5, "3972 17850 17 14"], [5, "4067 17785 -22 6 -26 16"], [5, "3999 17800 8 20 -2 24 -5 24 -7 23 -12 21 -7 8"], [5, "4015 17847 24 -6 22 1 -6 23 -9 23 -16 18 -21 12 -8 1"], [5, "4014 17858 16 18 15 19 17 17 23 7 12 2"], [5, "4184 17902 11 17 -8 18 -5 7"], [5, "4281 17813 24 -1 23 -3 0 20 -8 22 -12 21 -17 18 -21 11 -12 2"], [5, "4281 17839 18 17 16 18 15 18 4 12"], [5, "4350 17804 24 -1 23 -6 12 11 -7 24 -9 22 -12 21 -17 17 -20 13 -8 4"], [5, "4346 17834 16 14 13 20 14 20 15 19 21 11 25 5"], [5, "4535 17805 23 1 24 -4 24 -5 22 -2"], [5, "4498 17851 24 2 24 -4 24 -4 24 -3 24 -2 24 -3 31 6"], [5, "4568 17753 14 10 0 24 1 25 1 24 1 24 0 25 -4 12"], [5, "4531 17865 8 21 -2 23 21 -1 23 -6 24 -4 24 -3 8 3"], [5, "4624 17856 12 17 4 24 4 27"], [5, "4746 17785 23 1 24 -4 24 -4 24 -4 21 1"], [5, "4792 17746 8 19 -2 24 -5 22"], [5, "4764 17811 10 17 1 24 2 24 6 30"], [5, "4773 17815 24 -1 23 -6 16 10 0 24 0 24 2 25 -5 10"], [5, "4783 17844 21 -7 14 0"], [5, "4785 17868 22 -7 11 0"], [5, "4788 17890 22 -7 14 0"], [5, "4724 17917 23 3 24 -4 24 -3 25 -2 24 -3 24 -2 26 5"], [5, "4954 17815 24 -3 23 -8 11 -1"], [5, "4981 17758 11 16 0 24 -1 25 1 24 1 24 1 24 -7 17 -21 -9"], [5, "4946 17875 20 -8 19 -16 19 -15 8 -5"], [5, "5044 17758 23 16"], [5, "5032 17792 23 -3 23 -7 18 -3"], [5, "5034 17810 10 12"], [5, "5071 17793 2 20 -7 16"], [5, "5022 17835 23 -2 23 -5 24 -5 12 1"], [5, "5045 17841 1 18 -8 23 13 11 23 8 21 11 13 12"], [5, "5076 17852 3 21 -11 21 -19 16 -29 8"], [5, "5005 17871 24 -2 23 -4 24 -5 24 -3 26 1"], [5, "5177 17823 24 -3 23 -7 18 -2"], [5, "5209 17766 10 17 -1 24 0 24 0 24 1 25 0 24 -11 12 -14 -7"], [5, "5161 17884 19 -3 21 -13 20 -13 16 -10"], [5, "5244 17826 24 -3 24 -5 24 -4 17 2"], [5, "5286 17826 8 12 1 24 1 25 0 24 -9 14 -21 -10"], [5, "5440 17783 24 0 24 -5 23 -5 11 0"], [5, "5400 17845 23 2 23 -5 24 -4 24 -3 24 -3 24 -3 24 5"], [5, "5450 17801 8 20 -1 24 -4 24 -11 22 -22 20"], [5, "5494 17782 11 5 0 24 0 25 0 24 0 24 0 24 0 17"], [5, "5670 17924 -9 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "334 18274 27 0 26 1 21 8 -1 26 -2 27 -16 12 -27 -1 -27 -1 -4 -24 2 -27 1 -24"], [12, "458 18280 27 0 26 1 21 9 -2 26 -1 27 -17 13 -27 -1 -26 -1 -4 -24 1 -27 2 -25"], [12, "327 18400 27 1 27 1 21 8 -1 26 -1 26 -16 12 -26 -1 -27 -2 -3 -24 2 -27 1 -25"], [12, "452 18405 27 2 27 2 21 9 -1 27 -2 27 -16 13 -27 -2 -27 -1 -4 -24 1 -27 1 -25"], [13, "821 18246 10 26 0 30 0 29 -1 30 -3 30 0 32"], [13, "836 18256 28 0 29 -3 30 -3 29 -3 13 15 0 30 1 30 1 29 2 30 2 30 -1 30"], [13, "881 18265 -5 25 -19 22 -10 9"], [13, "878 18289 29 -6 -1 19 -17 24 -24 17 -30 10"], [13, "873 18305 23 17 24 16 37 7"], [13, "890 18346 18 15"], [13, "884 18367 25 26"], [13, "831 18415 19 -4 29 -2 30 -1 30 -1 13 4"], [13, "1084 18251 29 0 29 -5 36 -1"], [13, "1046 18315 25 1 29 -5 29 -6 30 -5 16 1"], [13, "1091 18256 13 23 -3 30 -4 29 -12 27 -18 23 -15 10"], [13, "1144 18250 8 21 -1 30 -2 30 -2 30 -1 29 2 14"], [13, "1235 18223 -3 25 -19 23 -22 17"], [13, "1230 18287 -6 25 -21 21 -23 16"], [13, "1237 18338 -3 26 -17 24 -22 20 -24 16 -33 13"], [13, "1428 18287 28 -2 29 -8 21 -2"], [13, "1421 18229 7 22 -5 29 -5 29 -3 30 26 -9 29 -7 29 -4 24 7 -5 30 -6 29 -10 28 -24 -1 -12 -9"], [13, "1366 18379 29 -1 29 -6 30 -5 29 -3 12 4"], [13, "1667 18220 -1 26 -18 24 -11 9"], [13, "1668 18255 29 -3 30 -6"], [13, "1625 18298 29 0 29 -6 29 -6 20 0"], [13, "1683 18258 5 25 -11 27 -19 23 -28 15"], [13, "1700 18303 18 18"], [13, "1737 18264 11 25 5 30"], [13, "1748 18264 27 -1 22 9 -15 24"], [13, "1756 18311 28 -7 16 2"], [13, "1685 18335 9 26 -3 30 -1 30"], [13, "1696 18343 28 -1 29 -6 8 23 -1 30 -1 29 -16 -6"], [13, "1701 18381 28 -6 15 2"], [13, "1693 18415 28 -5 19 -1"], [13, "1941 18241 4 23 -17 24 -7 24 28 -10 27 -5"], [13, "1972 18279 19 29"], [13, "1918 18340 10 26 0 30 -3 30 -2 18"], [13, "1935 18339 26 -6 16 12 2 29 2 30 -1 28 -25 -4"], [13, "1934 18368 26 -5"], [13, "1936 18401 29 -4"], [13, "2053 18247 -8 22 -28 18"], [13, "2006 18235 7 26 0 30 13 25 29 3 27 -8 -3 -23"], [13, "2067 18350 -9 21 -29 17"], [13, "2015 18343 9 26 -1 29 6 29 28 9 29 -1 23 -12 -2 -33"], [13, "2220 18231 0 26 -23 29"], [13, "2232 18252 29 -5 14 -1"], [13, "2231 18267 15 10"], [13, "2285 18217 3 25 -19 30"], [13, "2297 18250 29 -6 20 -3"], [13, "2306 18259 17 10"], [13, "2232 18287 18 11"], [13, "2289 18280 -10 28"], [13, "2170 18323 29 -1 29 -5 30 -5 29 -4 30 -3 30 -4 27 5"], [13, "2216 18337 8 27 -2 30 -5 37"], [13, "2227 18343 27 -5 9 23 2 29 0 30 -13 9 -12 -6"], [13, "2234 18378 18 -5"], [13, "2231 18398 22 -6"], [13, "2291 18341 7 25 1 34"], [13, "2317 18324 14 23 1 30 3 29 -8 25 -24 -12"], [13, "2496 18259 27 20"], [13, "2481 18294 25 17 6 9"], [13, "2443 18355 29 1 29 -4 30 -3 29 -2 30 -2 29 -1 20 6"], [13, "2543 18241 14 19 -5 29 -5 30 -6 29 -11 27 -18 24 -25 16 -27 11 -11 2"], [13, "2562 18378 23 19 20 22 6 15"], [6, "2904 18193 25 -1 25 0 24 0 25 0 24 1 24 0 25 3 23 8 20 14 16 20 10 23 4 24 0 26 0 24 0 25 0 25 0 25 -3 25 -8 23 -15 21 -20 16 -24 10 -25 4 -26 1 -26 1 -26 1 -26 1 -26 1 -25 1 -26 -3 -23 -8 -21 -15 -15 -20 -9 -24 -4 -25 1 -26 1 -26 1 -26 0 -26 1 -26 5 -25 10 -23 16 -19 21 -15 23 -8 25 -3 26 -1 25 -2 25 -1 18 -1"], [7, "2923 18239 23 18"], [7, "2898 18279 26 0 26 -5 21 -2"], [7, "2902 18295 12 16"], [7, "2947 18283 -5 23 -9 10"], [7, "2865 18329 24 1 26 -5 26 -6 23 0"], [7, "2875 18358 26 -2 25 -6 34 -3"], [7, "2922 18328 7 20 -2 26 -2 27 -24 -7"], [7, "2891 18371 -12 32"], [7, "2932 18367 18 13"], [7, "3026 18260 -8 19 -24 12"], [7, "2978 18288 9 23 -3 26 -5 26 -9 24 -19 28"], [7, "2991 18333 22 -6 26 -4 23 1"], [7, "3015 18331 10 13 -2 27 -1 26 -2 26 -2 26"], [8, "3178 18188 21 -21 21 -21 8 -8"], [8, "3198 18258 28 -9 32 -11"], [5, "795 18654 24 -2 30 -6"], [5, "826 18602 9 17 -2 24 -1 24 0 24 0 24 0 24 -7 18 -24 -12"], [5, "781 18715 21 -7 19 -14 24 -15"], [5, "923 18623 -22 2 -22 10 -14 4"], [5, "850 18674 24 -1 24 -4 24 -2 24 -1 9 3"], [5, "892 18638 9 20 -1 24 -1 24 0 24 -5 19"], [5, "885 18693 -21 11"], [5, "853 18700 9 19 4 24 2 17"], [5, "868 18725 19 -3"], [5, "907 18696 24 -1 8 17 -6 23 -7 27"], [5, "910 18721 22 -4"], [5, "869 18756 22 -3 24 -2 9 -2"], [5, "1089 18671 -5 22 -13 20 -16 18 -17 17 -20 14 -8 4"], [5, "1053 18634 22 9 15 19 12 21 13 21 14 19 16 19 21 8 30 8"], [5, "1310 18604 20 14 6 11"], [5, "1252 18662 24 1 24 -4 24 -3 24 -3 24 -2 24 1 9 3"], [5, "1326 18680 22 5 11 16 -6 23 -9 22 -17 9 -21 -13"], [5, "1318 18661 0 18 -13 21 -15 19 -18 16 -26 14"], [5, "1457 18656 23 -1 24 -6 14 0"], [5, "1490 18599 11 15 -1 25 -1 24 -2 24 -1 24 -2 25 -3 24 0 10"], [5, "1495 18657 -6 24 -12 21 -14 19 -9 11"], [5, "1505 18679 15 21"], [5, "1546 18625 22 2 24 -4 26 -1"], [5, "1562 18657 24 0 27 -3"], [5, "1559 18690 24 -2 25 0"], [5, "1580 18660 5 21 -5 29"], [5, "1549 18720 23 0 24 -3 25 2"], [5, "1531 18621 8 18 0 24 -1 25 -1 24 -2 24 0 24 21 -5 24 -2 24 0 29 4"], [5, "1715 18746 10 16 -8 18 -5 7"], [5, "1825 18610 9 21 0 24 -1 25 -1 24 -3 24 -2 24 1 9"], [5, "1841 18612 20 2 24 -3 24 -2 24 -1 17 7 0 24 0 25 -1 24 1 24 1 24 -3 24 0 9"], [5, "1859 18624 9 22 2 8"], [5, "1872 18628 22 -1 19 5 -7 9"], [5, "1878 18647 22 -1 16 0"], [5, "1864 18661 5 22 -2 27"], [5, "1872 18668 23 -3 19 6 0 24 -1 19"], [5, "1882 18677 7 20 -6 23 -16 17 -13 4"], [5, "1898 18716 20 20"], [5, "1836 18753 17 -4 24 -1 24 0 24 -1 13 0"], [5, "2060 18743 11 16 -8 18 -5 7"], [5, "2163 18618 24 1 23 -4 24 -3 24 -3 24 -2 15 4"], [5, "2195 18602 12 19 3 14"], [5, "2248 18587 4 20 -8 22"], [5, "2189 18654 23 0 24 -4 29 -4"], [5, "2221 18631 9 20 -3 18"], [5, "2162 18680 24 0 24 -5 24 -3 23 -3 24 -2 25 3"], [5, "2194 18684 -8 17 -19 13"], [5, "2252 18684 22 9 11 9"], [5, "2209 18696 -4 21 -16 18 -19 14 -13 6"], [5, "2222 18710 24 -5 8 15 -10 22 -17 17 -22 9 -24 4"], [5, "2214 18719 18 15 19 15 20 14 23 7 25 3"], [5, "2384 18616 24 -1 23 -6 25 -1"], [5, "2366 18668 21 0 24 -6 23 -5 31 -4"], [5, "2394 18622 11 19 1 24 -2 24 -9 23 -20 21"], [5, "2434 18618 8 17 2 24 1 24 1 24 4 28"], [5, "2499 18596 -1 20 -15 19 -13 12"], [5, "2501 18641 -4 20 -16 18 -14 11"], [5, "2516 18680 -1 21 -12 20 -18 17 -20 14 -18 8"], [5, "2674 18602 -22 4 -21 12 -29 12"], [5, "2585 18669 22 -1 23 -7 23 -6 25 -3"], [5, "2632 18621 11 3 1 24 1 24 0 24 1 24 0 25 1 28"], [5, "2640 18663 -7 23 -13 20 -16 19 -15 16"], [5, "2652 18688 24 15"], [5, "2679 18661 10 16 5 23 6 27"], [5, "2696 18670 20 -7 23 -6 9 17 -9 25"], [5, "2707 18710 21 -8 29 -1"], [5, "2853 18590 0 21 -19 24"], [5, "2863 18613 24 -4 12 0"], [5, "2865 18621 13 9"], [5, "2911 18583 2 20 -16 26"], [5, "2917 18605 24 -4 17 -3"], [5, "2924 18615 14 8"], [5, "2866 18643 15 10"], [5, "2913 18631 -8 23"], [5, "2813 18667 24 0 24 -3 24 -3 24 -3 24 -2 24 -2 17 1 9 3"], [5, "2850 18685 7 21 -1 24 -4 24 -1 9"], [5, "2860 18682 23 -3 8 17 1 25 0 24 -8 12 -13 -7"], [5, "2864 18712 15 -3"], [5, "2860 18734 19 -4"], [5, "2908 18688 6 21 1 30"], [5, "2932 18674 12 19 0 24 2 25 -4 23 -23 -12"], [5, "3090 18614 24 15"], [5, "3075 18642 21 12 8 8"], [5, "3051 18694 24 0 23 -5 24 -3 24 -3 24 -3 24 -3 21 4"], [5, "3129 18597 14 14 -1 24 -2 24 -2 24 -7 23 -11 21 -18 16 -22 11 -12 3"], [5, "3157 18706 20 14 18 16 8 14"], [5, "3303 18741 11 16 -8 18 -5 7"], [5, "3388 18656 24 -3 23 -7 11 -1"], [5, "3415 18591 11 18 -2 24 1 24 1 25 1 24 1 24 -1 18 -18 0 -9 -5"], [5, "3371 18711 21 -7 19 -14 21 -13 8 -6"], [5, "3473 18593 5 20 -10 22 -13 20 -5 8"], [5, "3473 18639 23 -4 24 -8 13 -1"], [5, "3437 18704 22 -4 23 -9 22 -10 21 -11 8 14 -5 24 -21 -4"], [5, "3486 18651 9 19 -1 24 -2 31"], [5, "3459 18674 8 21 -2 24 7 22 22 9 24 2 24 -1 18 -12 1 -24 0 -10"], [5, "3642 18626 24 0 28 -4"], [5, "3617 18664 23 0 24 -5 29 -2"], [5, "3666 18670 -13 18 -11 22 18 0 26 -8"], [5, "3680 18684 15 27"], [5, "3700 18659 23 -2 23 -6 22 -2 0 23 -4 24 -5 24 -13 17 -22 -14"], [5, "3727 18597 7 20 -3 24 -5 24 -7 23 -10 23 -13 20 -13 15"], [5, "3927 18587 9 18 -1 25 -5 24"], [5, "3937 18620 23 -2 20 -2"], [5, "3850 18670 23 0 24 -3 24 -3 24 -2 24 -2 24 -2 22 5"], [5, "3926 18664 6 18 -1 24 -2 24 -1 25 2 11"], [5, "3946 18687 21 11 9 13"], [5, "4110 18625 11 18 1 24 -1 24 -4 24 -9 22 -15 19 -13 11"], [5, "4164 18603 10 19 -2 24 -4 9"], [5, "4128 18667 24 -2 23 -6 22 -4"], [5, "4123 18706 23 -5 23 -7 18 3 -1 24 -1 24 4 30"], [5, "4343 18634 23 1 24 -4 24 -4 11 0"], [5, "4378 18594 4 20 -7 23 -9 22 -8 23 24 -4 24 -4 26 1"], [5, "4338 18714 24 1 24 -3 24 -2 24 -1 17 4"], [5, "4387 18649 7 16 0 24 -1 25 0 24 -1 13"], [5, "4306 18607 20 14 5 8"], [5, "4279 18671 23 -5 18 5 -9 22 7 23 3 18"], [5, "4276 18746 23 -3 24 -3 23 8 22 10 22 9 24 6 24 -1 18 -3"], [5, "4545 18611 2 19 -11 22 -13 20 15 7 12 -3"], [5, "4565 18642 -3 20 -15 19 -15 19 16 5 22 -8"], [5, "4514 18747 22 -4 20 -12 19 -12"], [5, "4584 18666 23 -3 23 -8 11 0"], [5, "4584 18695 23 -3 23 -7 30 -5"], [5, "4589 18606 15 16 3 24 5 24 6 23 9 23 11 21 14 20 20 13 8 -22 2 -17"], [5, "4646 18692 -4 22 -14 20 -19 14 -26 12"], [5, "4625 18613 22 19"], [5, "4815 18598 3 18 -14 25"], [5, "4783 18641 9 21 1 24 0 24 -1 24 2 21"], [5, "4796 18643 23 -4 24 -7 20 -3 4 21 2 24 2 24 1 24 2 24 -19 -2"], [5, "4798 18682 22 -7 23 -3"], [5, "4799 18713 22 -7 23 -2"], [5, "4796 18750 22 -6 24 -4 15 2"], [5, "4996 18644 24 -1 29 -4"], [5, "4966 18686 23 0 24 -5 30 -2"], [5, "5016 18688 -13 19 -11 21 16 2 28 -9"], [5, "5030 18704 15 27"], [5, "5055 18680 23 -1 23 -7 22 -3 0 22 -4 24 -5 24 -12 20 -25 -14"], [5, "5085 18617 7 20 -4 24 -4 24 -7 23 -10 22 -13 20 -16 18"], [5, "5187 18629 12 18 6 19"], [5, "5202 18633 22 -9 13 11 -9 15"], [5, "5209 18662 22 -9 9 0"], [5, "5217 18662 8 20 0 24 -3 17"], [5, "5228 18695 19 -6"], [5, "5186 18687 12 20 1 27"], [5, "5179 18743 19 -1 22 -10 21 -11 13 -7"], [5, "5267 18611 23 -4 22 -2 2 21 -3 24 -7 17"], [5, "5273 18646 23 -7"], [5, "5274 18676 25 -11"], [5, "5257 18613 11 18 2 24 2 24 0 24 0 25 -1 24 11 6 21 -19"], [5, "5325 18667 -2 19 -17 15"], [5, "5276 18679 14 13 16 18 17 17 22 10 28 4"], [5, "5443 18618 23 -5 -4 19 3 21 -1 19 -16 -6"], [5, "5427 18611 8 21 0 25 -1 24 -1 24 -4 24 -2 23"], [5, "5501 18646 24 1 24 -6 14 0"], [5, "5526 18610 5 17 -8 23 -11 21 -18 19"], [5, "5516 18670 0 25 -5 23 -4 19"], [5, "5525 18675 22 -3 5 20 0 24 -1 24 -20 -5"], [5, "5519 18696 17 -3"], [5, "5519 18716 18 -3"], [5, "5475 18639 11 14"], [5, "5454 18692 23 -4 -3 20 4 30"], [5, "5453 18737 23 3 22 10 22 9 23 8 24 -3 12 -2"], [5, "5688 18768 -9 17 -20 1 -10 -16 8 -17 19 -3 12 21"], [12, "317 19105 27 -1 27 0 27 -1 27 -1 27 -1 27 -1 28 -1 27 -1 9 20 1 27 0 27 1 27 0 28 1 27 0 28 0 28 -13 17 -27 1 -28 1 -28 0 -27 1 -28 1 -27 0 -28 0 -23 -5 -1 -27 -1 -27 0 -27 0 -27 -1 -26 0 -27 0 -27 0 -30"], [12, "331 19278 19 -19 19 -19 19 -19 20 10 20 20 21 11 16 -22 17 -21 18 -7 18 21 18 20 10 13"], [12, "380 19152 0 13"], [13, "797 19131 29 -4 29 -9 11 -1"], [13, "826 19055 13 20 1 30 1 30 2 30 2 30 3 29 0 25 -24 2 -14 -7"], [13, "782 19202 25 -10 23 -20 31 -23"], [13, "962 19077 -28 3 -26 15 -19 8"], [13, "870 19142 29 -3 29 -7 29 -6 29 -4 17 3"], [13, "913 19096 14 23 2 29 2 30 1 29 -4 31"], [13, "918 19169 -27 16"], [13, "876 19179 12 23 7 29 6 26"], [13, "896 19212 24 -6"], [13, "948 19169 30 -3 14 17 -6 29 -3 30 -2 10"], [13, "952 19202 28 -7"], [13, "900 19251 26 -5 30 -5 14 -4"], [13, "1160 19142 -6 27 -17 25 -19 22 -21 21 -33 22"], [13, "1112 19100 27 11 19 23 15 26 16 25 18 24 20 22 26 9 36 9"], [13, "1365 19085 10 26 -2 30 -1 30 -3 30 -5 30 -4 29 1 14"], [13, "1381 19089 27 1 30 -3 30 -3 29 -2 21 7 0 27 -1 30 -1 29 0 30 1 30 -2 27 -1 25"], [13, "1430 19104 -5 25 -20 22 -15 12"], [13, "1432 19134 29 -6 3 16 -17 24 -23 19 -27 12 -13 3"], [13, "1419 19146 22 17 24 17 28 10 13 -1"], [13, "1435 19192 18 16"], [13, "1427 19214 26 28"], [13, "1373 19268 18 -5 30 -1 30 -1 30 -1 21 5"], [13, "1667 19102 13 23 0 29 -3 30 -7 29 -13 26 -21 21 -9 6"], [13, "1740 19081 11 24 -7 39"], [13, "1693 19155 29 -1 29 -6 23 -2"], [13, "1686 19204 29 -4 29 -6 18 9 -2 30 -2 30 4 28"], [5, "866 19438 10 16 -1 25 -5 22"], [5, "882 19476 23 -6 17 0"], [5, "835 19507 10 20 4 26"], [5, "847 19508 22 0 24 -4 20 7 -12 22"], [5, "852 19548 20 -6 24 -3 18 3"], [5, "823 19565 -10 22 -10 16"], [5, "844 19569 12 25"], [5, "882 19568 13 26"], [5, "914 19558 18 17 14 24"], [5, "1010 19511 21 1 23 -4 24 -5 16 5 -4 24 -4 23 -7 23 -14 18 -20 -13"], [5, "1049 19449 12 17 -5 24 -5 23 -7 23 -10 22 -14 20 -17 17 -13 6"], [5, "1104 19516 8 18 2 24 2 32"], [5, "1118 19518 23 -1 23 0 2 20 -6 23 -8 9"], [5, "1126 19579 22 -5 21 3"], [5, "1287 19459 10 19 5 27"], [5, "1301 19459 20 0 24 -4 16 10 -13 21"], [5, "1308 19500 21 -6 24 -2 10 2"], [5, "1243 19523 23 1 24 -2 24 -3 25 -2 24 -1 24 -1 18 5"], [5, "1308 19522 1 20 12 7 24 -4 13 15 -7 24 -12 20 -19 -3 -9 -9"], [5, "1477 19467 24 0 24 -3 24 -2 24 -1 24 -1 12 5"], [5, "1507 19446 11 19 3 17"], [5, "1566 19433 3 20 -9 22"], [5, "1562 19488 -23 1 -23 7 -10 3"], [5, "1491 19511 20 20"], [5, "1528 19503 12 16"], [5, "1581 19493 -8 18 -15 11"], [5, "1472 19551 23 0 25 -3 24 -2 24 -1 24 -2 14 5"], [5, "1534 19531 6 18 -1 24 -1 24 2 28"], [5, "1537 19551 -15 19 -18 16 -21 11 -12 4"], [5, "1548 19552 14 19 18 17 20 13 24 5 8 2"], [5, "1722 19458 23 21"], [5, "1779 19450 -1 18 -18 22"], [5, "1707 19496 12 19 6 23 3 9"], [5, "1723 19499 22 -3 24 -4 22 -3 13 14 -7 23 -3 12"], [5, "1734 19521 23 -4 21 -2"], [5, "1732 19541 23 -5 31 -6"], [5, "1683 19576 24 0 24 -5 24 -3 24 -2 25 -3 24 -2 15 5"], [5, "1750 19496 10 9 1 25 1 24 0 24 1 24 1 25"], [5, "1940 19588 11 17 -9 18 -4 7"], [5, "2039 19471 15 20"], [5, "2102 19466 -13 24"], [5, "2019 19519 24 -1 23 -6 24 -5 11 1"], [5, "2065 19435 9 15 -2 24 -2 24 -2 24 -3 24 -3 24 -3 24 -2 14"], [5, "2064 19519 -12 21 -15 19 -17 17 -7 6"], [5, "2078 19526 10 15"], [5, "2132 19448 10 12 -1 24 -2 24 -2 24 -5 9"], [5, "2146 19498 24 -5 15 -1"], [5, "2102 19542 8 21 2 29"], [5, "2110 19545 22 0 24 -4 13 14 -14 20"], [5, "2116 19582 21 0 24 -2 9 2"], [5, "2258 19475 9 22 1 24 -2 24 0 19"], [5, "2268 19476 23 -3 20 3 0 24 1 25 0 31"], [5, "2281 19497 10 17 0 24 -3 24 -9 22 -18 16 -8 3"], [5, "2302 19572 19 20"], [5, "2355 19456 11 14 0 24 1 25 0 24 -4 11"], [5, "2369 19504 23 -7 15 -3"], [5, "2329 19555 11 20 5 23 3 11"], [5, "2343 19560 23 -2 23 -6 8 17 -10 21"], [5, "2351 19602 21 -7 28 -1"], [5, "2490 19489 24 -1 23 -6 24 -7 25 -4"], [5, "2485 19520 13 20 6 19"], [5, "2502 19520 22 -9 13 11 -8 14"], [5, "2508 19553 21 -8 10 1"], [5, "2482 19587 21 -1 22 -10 21 -11 10 -4"], [5, "2532 19437 18 13 5 23 7 24 8 23 9 22 11 21 15 19 18 16 19 -1 5 -28"], [5, "2599 19500 3 22 -8 22 -13 21 -17 17 -19 13"], [5, "2581 19442 26 17"], [5, "2732 19470 22 2 24 -3 24 -3 24 -2 19 2"], [5, "2780 19434 7 19 -3 24 -7 21"], [5, "2746 19499 9 17 0 25 1 24 3 28"], [5, "2757 19506 24 0 23 -5 14 12 -2 24 -1 24 0 24 -5 8"], [5, "2761 19533 22 -6 13 1"], [5, "2765 19557 22 -6 11 0"], [5, "2765 19575 22 -6 13 1"], [5, "2702 19602 23 4 24 -3 24 -2 24 -1 25 -1 24 -1 22 6"], [5, "2935 19497 24 -4 23 -8 10 -1"], [5, "2962 19442 11 16 -1 25 0 24 1 24 1 24 2 24 -9 15 -19 -9"], [5, "2925 19554 20 -9 19 -15 19 -15 7 -5"], [5, "3025 19437 23 16"], [5, "3014 19475 24 -3 23 -7 17 -3"], [5, "3016 19493 10 12"], [5, "3051 19476 3 20 -8 15"], [5, "3003 19522 23 -2 23 -5 24 -5 11 0"], [5, "3026 19521 2 18 -9 23 14 11 23 8 21 11 12 10"], [5, "3059 19537 2 21 -11 21 -19 15 -28 8"], [5, "2988 19554 24 -1 24 -6 24 -4 24 -4 24 2"], [5, "3157 19505 23 -4 23 -9 9 -1"], [5, "3176 19442 10 18 0 24 1 24 1 24 1 24 2 24 -3 18 -24 -9"], [5, "3142 19562 20 -8 19 -15 20 -14 7 -5"], [5, "3238 19438 4 20 -9 22 -17 28"], [5, "3234 19490 24 -6 22 -9 12 -1"], [5, "3200 19553 22 -5 22 -10 21 -11 22 -11 5 16 -6 23 -18 -6"], [5, "3248 19500 9 19 0 24 -2 29"], [5, "3221 19521 8 20 -1 24 9 22 24 6 24 0 24 -4 12 -17 0 -27"], [5, "3445 19496 24 0 23 -5 28 -3"], [5, "3441 19530 24 -1 24 -4 24 -3 29 4"], [5, "3459 19469 9 19 0 25 -3 24 -12 20 -11 8"], [5, "3486 19445 10 18 2 24 0 24 0 24 -1 25 1 21"], [5, "3405 19453 22 21"], [5, "3378 19515 23 -4 21 0 -8 23 8 22 0 15"], [5, "3381 19582 22 -2 24 -2 23 7 22 9 23 7 24 4 24 -2 14 -4"], [5, "3642 19469 24 1 23 -3 24 -5 15 0"], [5, "3643 19490 20 18"], [5, "3720 19477 -7 17 -10 9"], [5, "3616 19527 24 0 24 -3 24 -2 24 -2 24 -2 25 4"], [5, "3677 19429 11 13 0 24 0 24 0 24 -1 25 -1 24 -2 24 0 21"], [5, "3682 19527 -15 19 -17 17 -19 14 -19 8"], [5, "3693 19527 15 19 16 18 17 17 24 6 14 3"], [5, "3875 19597 -9 17 -20 1 -10 -16 7 -18 19 -2 13 20"], [12, "365 19942 1 27 1 28 1 27 1 27 0 27 1 27 14 13 28 0 27 -1 27 0 27 0 27 0 26 0"], [12, "320 19992 26 -1 27 -1 26 0 27 -1 27 -1 26 0 13 13 0 27 0 27 0 28 1 27 0 28 0 27"], [13, "818 19958 29 -3 39 -9"], [13, "843 19919 13 23 0 30 -4 11"], [13, "790 20000 29 -3 29 -8 29 -7 29 -6 30 -6 29 3"], [13, "845 19999 19 13"], [13, "804 20032 28 -4 29 -8 26 -4"], [13, "850 20033 -16 24 -21 21 -29 15"], [13, "842 20056 2 29 15 7 17 -12"], [13, "906 20037 -26 14"], [13, "861 20049 25 16 13 15"], [13, "888 19902 17 20 3 29 7 29 7 29 10 28 12 26 17 25 22 20 16 -16 5 -25"], [13, "955 19996 4 24 -13 27 -17 24 -25 25"], [13, "933 19921 27 19"], [13, "1133 19911 20 17"], [13, "1198 19901 -1 23 -12 11"], [13, "1077 19952 28 -1 29 -5 30 -4 29 -4 30 -3 29 -3 13 5"], [13, "1108 19966 8 27 -2 29 0 14"], [13, "1120 19971 26 -9 15 15 1 30 -22 12"], [13, "1124 19990 21 -5"], [13, "1122 20014 22 -6"], [13, "1187 19965 7 26 1 21"], [13, "1221 19952 9 27 1 30 -23 5"], [13, "1108 20054 29 1 29 -5 30 -5 27 3 -3 30 -8 28 -31 -3"], [13, "1159 20060 -4 24 -20 21 -26 16 -21 7"], [13, "1418 19956 29 -2 28 -8 27 -4"], [13, "1405 19897 8 20 -5 29 -5 29 -5 30 17 2 28 -8 30 -6 29 -4 12 19 -5 29 -7 29 -11 28 -24 -2 -13 -9"], [13, "1346 20056 29 -1 29 -7 29 -6 29 -5 22 4"], [13, "1673 19912 29 27"], [13, "1631 19976 29 -1 29 -7 21 -1"], [13, "1677 19995 24 10 -7 28 -9 28 -21 6 -8 -8"], [13, "1665 19978 1 25 -13 27 -19 22 -13 12"], [13, "1747 19898 3 25 -13 27 -20 27"], [13, "1744 19952 30 -3 31 -4"], [13, "1728 19990 28 -3 28 -7 22 8 -17 19"], [13, "1753 19992 8 23 -2 30 4 20"], [13, "1769 20036 29 -7"], [13, "1722 20019 0 26 -15 25 -23 23"], [13, "1736 20051 22 20 24 17 27 12 36 2"], [13, "1899 19959 30 -2 28 -10 15 -1"], [13, "1931 19914 5 25 -8 28 -9 29 -3 24 29 -7 27 -4"], [13, "1942 19984 9 25 1 30 0 29 0 30 4 20"], [13, "1893 20061 27 -3 27 -13 30 -14"], [13, "1989 19972 29 -3 28 -9 17 -3"], [13, "1977 20012 29 -3 29 -7 29 -6 33 2"], [13, "2015 19908 11 23 -2 29 -4 30 -5 29 6 20 28 -8 20 6 -15 26 -10 20"], [13, "2009 20072 23 19 22 28"], [5, "851 20316 0 21 -11 15"], [5, "858 20335 23 -5 30 -8"], [5, "869 20287 10 18 0 24 -3 24"], [5, "836 20363 24 -3 23 -6 24 -5 23 1"], [5, "860 20369 1 21 -14 19 -10 8"], [5, "884 20361 6 20 1 24 20 10 23 -6 2 -21 -1 -10"], [5, "802 20297 22 19"], [5, "783 20361 22 -8 14 9 -6 22 7 28"], [5, "783 20424 22 -3 24 0 23 7 23 7 24 5 24 1 27 -7"], [5, "1033 20332 11 18 6 23 4 16"], [5, "1047 20331 21 0 24 -4 24 -2 24 -3 12 14 -15 26"], [5, "1061 20381 17 -5 24 -2 24 -3 28 1"], [5, "1089 20284 12 16 -1 24 0 25 0 24 -1 24 0 25 0 24 0 11"], [5, "1260 20300 9 21 0 25 -1 24 -1 24 -3 24 -3 24 2 11"], [5, "1273 20300 23 0 24 -4 24 -3 24 -3 17 5 0 23 0 24 0 24 1 24 1 25 -2 22 1 19"], [5, "1312 20310 -3 21 -15 19 -12 11"], [5, "1310 20335 23 -7 3 14 -14 20 -18 16 -22 11 -10 2"], [5, "1305 20344 19 14 20 13 23 6 10 0"], [5, "1317 20380 15 12"], [5, "1313 20399 21 21"], [5, "1269 20444 15 -5 24 -1 24 -2 24 -1 17 3"], [5, "1493 20292 11 18 0 24 -2 24 -5 24 -10 22 -16 18 -12 8"], [5, "1555 20275 9 19 -3 24 -4 9"], [5, "1516 20336 24 -1 23 -4 22 -3"], [5, "1505 20380 23 -4 24 -5 17 5 -1 24 -2 24 2 28"], [5, "1815 20293 -24 0 -19 13 -22 10 -10 6"], [5, "1720 20314 10 18 -1 24 -3 24 -6 23 -12 21 -18 17 -8 5"], [5, "1736 20355 23 -2 24 -6 23 -5 24 -4 23 2"], [5, "1736 20391 11 19 6 24 4 17"], [5, "1750 20395 23 0 23 -6 24 -4 8 19 -13 24"], [5, "1764 20445 22 -7 24 -4 24 1"], [5, "1904 20343 24 -3 23 -7 12 0"], [5, "1936 20280 9 19 -2 23 -1 25 -1 24 0 24 -1 24 -2 18 -26 -7"], [5, "1887 20402 21 -6 20 -14 21 -13 9 -7"], [5, "1995 20282 4 20 -11 21 -14 20 -7 8"], [5, "1988 20328 23 -5 24 -7 13 -1"], [5, "1950 20393 22 -4 23 -9 22 -9 22 -11 8 13 -6 23 -21 -3"], [5, "2000 20337 7 19 -2 24 -4 30"], [5, "1974 20361 6 21 -3 24 7 22 22 8 25 2 24 -2 16 -13 2 -32"], [5, "2255 20281 -23 -1 -21 11 -23 7 -15 4"], [5, "2177 20332 24 0 24 -6 23 -6 11 0"], [5, "2135 20374 23 0 24 -5 24 -4 24 -3 24 -3 24 -3 20 0 13 3"], [5, "2211 20296 11 19 4 24 3 24 2 24 0 25 -5 23 -16 8 -19 -9"], [5, "2355 20353 24 -3 23 -8 23 -5"], [5, "2389 20283 11 14 0 24 0 24 0 24 -1 24 -1 25 -2 24 0 16"], [5, "2393 20351 -7 23 -12 21 -15 19 -6 7"], [5, "2406 20375 18 13"], [5, "2437 20332 23 -1 23 -7 23 -3"], [5, "2425 20371 9 20 -1 25 1 20"], [5, "2435 20370 21 -3 24 -5 24 -4 14 11 -1 24 -2 24 -6 23 -25 -8"], [5, "2459 20333 6 19 -4 24 -10 22 -6 8"], [5, "2469 20384 22 10 6 9"], [5, "2613 20422 10 16 -8 18 -5 8"], [5, "2771 20310 24 1 24 -4 24 -4 15 1"], [5, "2807 20315 0 20 -14 20 -15 19 -18 13"], [5, "2800 20333 9 22 -1 24 -1 25 1 9"], [5, "2827 20353 21 13 11 16"], [5, "2733 20285 22 19"], [5, "2710 20348 23 -5 14 9 -4 22 7 23 -5 7"], [5, "2708 20414 23 -3 23 0 23 8 22 9 23 7 24 4 30 -7"], [5, "2960 20272 2 19 -15 19 -3 17 23 -8 18 -1"], [5, "2981 20302 14 24"], [5, "2942 20349 6 22 -1 24 -4 24 -2 12"], [5, "2951 20352 22 -4 12 11 0 25 0 24 -4 21 -17 -7"], [5, "2948 20371 20 -2"], [5, "2948 20396 22 -2"], [5, "3046 20282 -8 17 -22 13"], [5, "3010 20275 5 21 -1 25 12 19 24 2 17 -10 -1 -13"], [5, "3056 20363 -9 17 -22 11"], [5, "3013 20355 6 21 -1 24 5 23 23 6 24 0 14 -14 0 -21"], [5, "3188 20275 2 20 -11 21 -14 20 -15 19 -11 9"], [5, "3184 20319 22 -9 10 -1"], [5, "3173 20344 23 -5 17 -3"], [5, "3164 20376 24 -4 25 -6"], [5, "3184 20348 8 19 -1 24 6 16 21 -16"], [5, "3256 20273 8 19 -5 30"], [5, "3230 20298 11 13"], [5, "3289 20283 -6 18 -9 9"], [5, "3229 20325 8 21 -1 24 -1 26"], [5, "3242 20329 23 -2 23 -2 2 23 1 24 -1 24"], [5, "3252 20347 10 19 -3 24 -6 23 -18 17 -19 7"], [5, "3274 20404 18 16 8 15"], [5, "3433 20257 25 19"], [5, "3389 20297 -1 22 -4 21"], [5, "3400 20314 21 -7 24 -6 24 -5 24 -4 15 9 -16 19"], [5, "3417 20341 23 -2 23 -7 16 -2"], [5, "3442 20344 9 18 0 24 5 22"], [5, "3460 20374 22 -7 12 0"], [5, "3411 20366 3 21 -12 21 -15 19 -10 8"], [5, "3420 20386 17 15 20 13 22 12 22 9 24 2 30 -5"], [5, "3621 20291 20 -7 11 10 -11 21 11 20 1 19 -22 -3"], [5, "3602 20290 11 19 2 24 1 24 1 24 -1 24 0 29"], [5, "3693 20268 20 13 8 11"], [5, "3657 20330 24 -2 23 -6 24 -5 23 -4 25 2"], [5, "3709 20351 23 1 13 14 -6 24 -7 23 -14 18 -22 -16"], [5, "3698 20333 3 19 -8 22 -14 20 -17 17 -22 16"], [5, "3896 20280 13 11 0 25 1 24 1 24 1 24 -4 17"], [5, "3918 20345 23 -2 27 -5"], [5, "3852 20342 12 19 3 24 6 23"], [5, "3834 20420 23 1 24 -4 24 -3 24 -3 24 -2 25 -2 17 5"], [5, "4076 20275 21 11 7 10"], [5, "4042 20343 23 -5 22 -7 2 17 -1 25 -1 24 14 3 15 -16"], [5, "4127 20278 12 19 5 19"], [5, "4141 20279 21 -4 23 1 -8 22"], [5, "4148 20311 22 -8 17 0"], [5, "4131 20337 24 -1 23 -7 12 0"], [5, "4114 20370 24 -2 23 -5 24 -4 24 -3 14 3"], [5, "4152 20340 8 19 -5 24 -12 21 -27 15"], [5, "4162 20371 14 19 17 18 20 11 20 4"], [5, "4346 20292 -22 2 -22 11 -15 6"], [5, "4266 20347 24 -2 23 -6 29 -4"], [5, "4311 20306 6 16 -1 25 -1 24 -2 24 -2 24 2 19"], [5, "4310 20348 -8 23 -14 20 -17 16 -8 6"], [5, "4317 20360 18 18"], [5, "4382 20272 -4 19 -16 18 -20 17"], [5, "4383 20298 24 -3 -5 20 -16 18 -19 15 -15 7"], [5, "4363 20318 14 10"], [5, "4404 20347 -17 16 -17 17 -19 12"], [5, "4392 20366 24 -4 6 15 -13 20 -15 19 -18 17 -21 13 -29 10"], [5, "4370 20388 15 15"], [5, "4548 20435 -9 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "330 20795 26 -1 27 0 27 0 26 -1 26 0 27 0 26 0 11 16 0 27 0 27 0 27 1 26 0 27 1 26 -4 23 -27 -1 -26 -1 -27 0 -26 0 -27 -1 -27 0 -26 1 -7 -20 0 -27 -1 -27 0 -26 0 -27 0 -27 -1 -26 0 -18"], [12, "327 20869 27 0 27 0 27 0 28 0 27 0 27 0 27 -1 11 0"], [12, "334 20930 27 0 27 -1 27 0 26 -1 27 -1 26 0 27 -1 11 0"], [12, "402 20789 0 27 1 27 1 27 1 27 1 27 0 27 1 28 0 11"], [13, "822 20756 4 24 -13 26 -15 26 11 12 23 -4"], [13, "851 20805 -3 25 -17 24 -17 23 22 3 24 -9"], [13, "792 20931 27 -3 26 -14 25 -14"], [13, "934 20759 -2 21 -22 20 -18 12"], [13, "874 20813 13 23 1 30 0 29 2 27 24 -17 12 -10"], [13, "901 20856 29 -5 27 -11 17 -2"], [13, "920 20802 15 21 5 29 9 28 13 27 20 21 23 5 6 -29 2 -16"], [13, "1089 20773 29 -4 19 10 -15 27"], [13, "1097 20821 27 -10 12 1"], [13, "1080 20810 7 26 2 24 29 -6 13 18 -4 29 -8 29 -22 8 -18 -12"], [13, "1226 20770 -4 24 -29 24"], [13, "1148 20849 29 -2 29 -6 29 -4 30 2"], [13, "1169 20759 12 18 2 30 0 30 0 30 0 30 -2 30 12 13 26 -23"], [13, "1190 20849 20 20 20 22 23 19 35 6"], [13, "1416 20749 12 25 1 29 0 24"], [13, "1371 20784 29 0 21 0"], [13, "1353 20824 28 0 36 -15"], [13, "1503 20757 -13 19 -24 12"], [13, "1457 20736 7 26 -1 30 12 25 29 5 29 -4 4 -31"], [13, "1406 20843 10 26 -1 30 -3 29 -3 27"], [13, "1422 20847 25 -2 29 -4 10 25 2 30 2 29 -3 29 -28 -7"], [13, "1425 20879 27 -8 12 2"], [13, "1420 20911 28 -5 16 2"], [13, "1677 20751 13 26 7 32"], [13, "1686 20751 29 -2 29 -3 26 9 -7 26 -10 20"], [13, "1700 20781 29 -6 18 0"], [13, "1703 20808 26 -5 23 -5"], [13, "1716 20810 19 18"], [13, "1630 20845 29 1 30 -4 29 -3 30 -3 29 -2 30 -2 32 6"], [13, "1685 20860 14 25 5 18"], [13, "1692 20862 29 -1 30 -4 19 12 -14 16"], [13, "1709 20899 27 -5 34 0"], [13, "1722 20894 9 26 -2 30 -30 -4"], [13, "1680 20914 -13 26 -6 10"], [13, "1762 20914 25 15 18 21"], [13, "1972 20809 28 0 29 -6 26 -1"], [13, "1969 20746 8 22 -6 29 -5 29 -5 29 19 1 29 -6 30 -4 29 2 6 22 -6 29 -8 29 -15 25 -32 -18"], [13, "1907 20900 29 2 29 -5 30 -4 29 -2 20 6"], [13, "2202 20788 30 -2 29 -6 29 -4 30 -4 29 -2 11 4"], [13, "2232 20759 15 23 3 18"], [13, "2301 20742 4 24 -10 26"], [13, "2300 20802 -28 3 -27 11 -11 4"], [13, "2216 20835 24 23"], [13, "2264 20826 15 18"], [13, "2323 20809 -9 22 -17 14"], [13, "2199 20886 28 -1 30 -6 29 -4 29 -5 30 -4 13 5"], [13, "2273 20856 8 22 0 30 -1 30 4 32"], [13, "2272 20881 -17 25 -21 21 -25 16 -13 6"], [13, "2286 20879 19 22 23 19 26 13 36 4"], [13, "2511 20757 28 27"], [13, "2587 20742 -2 22 -25 28"], [13, "2490 20800 14 23 7 29 3 13"], [13, "2505 20801 27 -3 29 -5 28 -4 22 13 -11 27 -7 22"], [13, "2521 20832 29 -5 29 -3"], [13, "2520 20858 28 -6 30 -4 13 -4"], [13, "2454 20895 29 1 29 -5 30 -3 29 -3 30 -3 29 -2 27 5"], [13, "2540 20804 12 11 0 29 -1 30 -1 29 -1 30 -2 36"], [5, "783 21182 24 -1 23 -6 24 -4 24 -4 24 -4 24 -4 26 3"], [5, "854 21112 10 19 -5 24 -9 23 -11 21 -12 21 -16 19 -17 17 -26 18"], [5, "836 21224 4 24 4 24 3 15"], [5, "841 21227 22 -7 23 -7 23 1 -2 23 -10 18"], [5, "848 21277 20 -7 24 -6 21 0"], [5, "1085 21113 11 12 -1 24 -1 24 -2 24 -1 24 -7 31"], [5, "1104 21184 24 -5 28 -4"], [5, "1016 21255 23 4 24 -2 24 -2 24 -2 24 -1 25 -1 28 8"], [5, "1304 21105 -1 21 -17 18 -23 16"], [5, "1300 21138 24 -5 17 4 -13 20 -10 12"], [5, "1269 21173 11 19 0 24 -2 25 -9 22 -21 22"], [5, "1283 21175 23 -1 20 -6 24 -5 20 5 0 23 2 25 2 24 1 24 -13 12 -17 -5"], [5, "1298 21206 24 -1 30 -6"], [5, "1295 21235 24 0 23 -6 16 -2"], [5, "1313 21176 9 14 2 24 0 24 1 24 0 11"], [5, "1481 21143 24 0 24 -4 24 -2 24 -1 30 3"], [5, "1511 21119 11 19 2 14"], [5, "1568 21112 2 19 -9 20"], [5, "1565 21161 -23 1 -23 8 -9 2"], [5, "1498 21184 18 19"], [5, "1534 21172 11 16"], [5, "1584 21168 -9 17 -14 10"], [5, "1477 21224 23 0 24 -3 24 -2 25 -2 24 -2 8 5"], [5, "1538 21199 5 18 -2 24 -2 24 1 25"], [5, "1533 21225 -15 19 -18 16 -21 11 -10 4"], [5, "1548 21219 15 19 18 17 20 11 27 5"], [5, "1731 21111 24 22"], [5, "1797 21100 0 18 -20 24"], [5, "1719 21152 12 18 7 23 3 11"], [5, "1734 21154 22 -3 23 -4 23 -5 19 10 -7 23 -5 19"], [5, "1746 21175 24 -5 23 -3"], [5, "1746 21201 23 -6 24 -4 11 -3"], [5, "1690 21232 24 0 24 -5 24 -3 24 -3 24 -3 24 -2 23 4"], [5, "1761 21151 10 8 1 24 1 25 1 24 1 24 1 31"], [5, "1954 21160 24 0 24 -4 24 -6 13 0"], [5, "1986 21110 10 17 0 24 -2 25 -4 18"], [5, "1954 21204 24 -1 24 -6 16 7 -9 22 -13 21 -18 15 -22 11 -30 6"], [5, "1960 21215 20 12 18 16 18 16 20 14 22 7 24 1 10 0"], [5, "2148 21187 24 -4 31 -7"], [5, "2168 21128 10 17 -1 24 0 24 1 25 1 24 0 24 -24 -3"], [5, "2129 21241 20 -6 19 -15 20 -16"], [5, "2214 21164 23 -3 23 -7 11 -2"], [5, "2238 21116 10 18 0 24 -5 27"], [5, "2202 21194 23 -2 24 -6 23 -4 30 0"], [5, "2202 21229 23 -3 24 -5 24 -6 24 1"], [5, "2252 21201 10 18 1 24 0 24 -4 20 -24 -9"], [5, "2219 21243 14 14"], [5, "2427 21113 19 14 9 12"], [5, "2358 21178 24 1 23 -3 24 -3 24 -3 24 -2 24 -2 21 5"], [5, "2439 21200 23 5 14 14 -6 24 -8 22 -14 19 -21 -12 -9 -5"], [5, "2431 21179 1 19 -13 20 -14 20 -17 17 -20 13 -14 7"], [5, "2572 21175 24 -1 24 -7 18 -2"], [5, "2601 21106 12 13 1 25 0 24 0 24 0 24 0 24 -2 25 1 16"], [5, "2606 21176 -6 22 -13 21 -15 19 -7 7"], [5, "2620 21195 18 14"], [5, "2666 21112 4 20 -11 22 -18 26"], [5, "2671 21149 24 -5 10 11 -13 21 -15 19 -17 17 -18 16 -9 4"], [5, "2659 21170 16 11 19 15 20 13 23 7 24 1"], [5, "2649 21233 11 20 5 26"], [5, "2662 21231 22 -1 24 -3 5 20 -8 12"], [5, "2671 21270 22 -5 26 1"], [5, "2836 21263 11 16 -8 18 -5 8"], [5, "3005 21112 9 16 -1 25 -5 25"], [5, "3021 21153 23 -5 19 1"], [5, "2967 21183 9 19 5 29"], [5, "2983 21182 23 1 23 -4 22 6 -13 24"], [5, "2988 21224 20 -5 24 -2 20 3"], [5, "2955 21243 -10 22 -11 17"], [5, "2984 21245 12 26"], [5, "3015 21243 13 28"], [5, "3052 21243 17 17 15 25"], [5, "3165 21147 22 -7 4 16 -1 22 9 21 -23 0"], [5, "3152 21140 11 19 1 25 1 24 1 24 -2 24 -1 28"], [5, "3216 21167 24 -1 23 -7 27 -5"], [5, "3239 21117 6 20 -7 23 -7 23 -9 23 4 12 24 -4 24 -4 17 0"], [5, "3196 21249 24 -1 23 -4 24 -3 24 -4 27 3"], [5, "3250 21181 7 15 1 24 0 25 1 24 3 30"], [5, "3406 21265 11 16 -8 18 -5 7"], [5, "3501 21172 24 -2 23 -6 14 -1"], [5, "3535 21113 11 11 -1 24 -1 24 -1 25 -1 24 -1 24 -3 24 0 13"], [5, "3533 21172 -8 24 -13 20 -16 18 -6 6"], [5, "3543 21194 14 18"], [5, "3575 21152 24 1 24 -5 23 -5 11 0"], [5, "3586 21128 10 20 -3 27"], [5, "3621 21116 6 20 -3 23 -6 16"], [5, "3558 21187 24 0 24 -4 24 -4 24 -2 24 3"], [5, "3570 21201 9 22 4 24"], [5, "3578 21201 21 -1 24 -4 24 2 -4 23 -8 22"], [5, "3595 21220 24 -3 13 0"], [5, "3603 21186 7 20 -4 31"], [5, "3584 21247 23 -4 23 -3"], [5, "3601 21261 -20 12 -25 13"], [5, "3623 21259 19 15 13 19"], [5, "3755 21124 2 19 -12 22 -12 20 18 4 8 -3"], [5, "3778 21159 -4 21 -14 19 -14 19 18 1 18 -7"], [5, "3729 21260 21 -4 20 -14 17 -12"], [5, "3792 21173 24 -4 31 -8"], [5, "3791 21207 23 -4 23 -8 27 -5"], [5, "3801 21121 13 16 3 24 5 24 7 23 9 22 13 21 16 18 16 -5 4 -28"], [5, "3851 21202 -4 22 -14 19 -19 15 -23 11"], [5, "3834 21124 22 17"], [5, "3976 21264 11 17 -8 18 -5 7"], [5, "4133 21112 23 17"], [5, "4090 21150 -4 22 -4 17"], [5, "4099 21156 18 1 23 -4 24 -4 24 -2 17 10 -15 18"], [5, "4115 21173 -2 19 -23 23"], [5, "4159 21174 21 12 7 9"], [5, "4111 21221 24 1 23 -4 25 -2"], [5, "4141 21229 6 21 -5 11"], [5, "4081 21268 23 2 24 -3 25 -2 24 -1 24 -1 21 5"], [5, "4354 21120 3 18 -13 20 -16 18"], [5, "4300 21177 12 18 4 24 4 24 7 25"], [5, "4312 21176 23 1 24 -4 23 -4 24 -5 19 7 -2 24 -3 24 -2 25 -7 29"], [5, "4327 21216 20 -1 24 -4 25 -1"], [5, "4331 21256 20 1 24 -3 27 -2"], [5, "4574 21160 23 0 24 -5 21 -2"], [5, "4573 21110 5 17 -6 24 -6 23 -5 23 14 3 24 -6 24 -3 24 0 7 17 -7 23 -7 23 -12 21 -19 -6 -8 -7"], [5, "4515 21233 23 2 24 -4 24 -3 24 -2 17 5"], [5, "4782 21153 24 0 24 -6 23 -5 16 -1"], [5, "4793 21208 24 -3 23 -5 23 -3 8 2"], [5, "4753 21265 23 0 23 -4 24 -5 24 -3 24 -3 24 -3 22 0 13 4"], [5, "5030 21123 -22 5 -20 14 -21 11"], [5, "4960 21185 24 -3 22 -8 18 -3"], [5, "4997 21144 8 15 1 24 2 24 0 24 1 24 3 14"], [5, "4999 21185 -7 22 -13 21 -17 23"], [5, "5008 21196 18 12"], [5, "5031 21165 10 19 8 27"], [5, "5045 21170 19 -2 23 -6 24 -4 4 20 -7 11"], [5, "5056 21210 20 -7 24 -6 21 0"], [5, "5059 21108 14 15 0 24 2 25 2 24 1 24 2 24 3 33"], [5, "5260 21106 25 17"], [5, "5234 21145 23 1 24 -5 24 -6 20 -2"], [5, "5214 21136 9 20 -2 24 -3 24 -7 23 -9 22 -18 24"], [5, "5308 21164 -22 4 -22 11 -7 4"], [5, "5245 21179 10 20 0 24 -3 24 19 -2 17 -11"], [5, "5263 21210 23 -3 23 -8 21 -4"], [5, "5276 21176 14 18 8 23 12 20 16 19 20 13 11 -15 1 -15"], [5, "5280 21252 19 18"], [5, "5476 21094 0 20 -16 19 -17 17 -9 6"], [5, "5468 21131 24 -4 13 7 -13 21 -9 10"], [5, "5443 21174 22 -2 23 -6 24 -8 18 9 -12 27"], [5, "5480 21171 5 21 -5 10"], [5, "5443 21220 17 -6 23 -5 24 -6 23 -1"], [5, "5430 21167 9 20 -1 24 3 24 9 22 22 10 24 2 24 -1 24 -3 24 -6 4 -22 -2 -23"], [5, "5688 21272 -10 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "332 21648 28 1 27 2 28 2 27 1 28 2 27 1 28 2 11 0"], [12, "330 21725 27 2 27 1 27 2 27 1 27 1 27 1 27 1 11 0"], [12, "327 21799 27 1 27 1 27 1 27 1 27 1 27 1 26 2 11 0"], [13, "845 21596 -1 26 -17 24 -17 13"], [13, "857 21624 29 -4 18 -1"], [13, "859 21637 15 17"], [13, "928 21588 0 25 -18 23 -9 8"], [13, "928 21620 30 -3 28 -4"], [13, "932 21636 23 20"], [13, "929 21666 -27 -1 -28 12 -34 7"], [13, "830 21710 29 1 30 -4 28 -6 16 -1"], [13, "806 21751 29 -1 29 -5 30 -4 30 -3 29 -3 23 5"], [13, "871 21684 9 25 -5 29 -1 30 14 24 29 7 30 1 29 -4 14 -20 2 -25"], [13, "1096 21599 26 14 7 10"], [13, "1054 21690 28 -5 27 -9 0 23 -3 29 -3 29 17 5 19 -14"], [13, "1163 21641 29 -5 29 -8 6 23 -15 26"], [13, "1177 21695 25 -12 29 -3"], [13, "1153 21681 8 24 -1 29 2 30 23 15 30 0 29 -4 17 -19 0 -25"], [13, "1375 21642 11 26 0 30 -1 29 -3 30 -2 25"], [13, "1389 21646 21 2 28 -6 29 -6 29 -6 16 6 4 30 2 29 2 30 1 29 -3 29 -34 -9"], [13, "1435 21585 15 21 -1 29 -3 29 -8 29 -15 25 -22 17"], [13, "1449 21680 19 17 24 25"], [13, "1715 21581 9 25 -6 20"], [13, "1664 21598 7 27 15 11 30 -7 29 -3 24 -5"], [13, "1779 21589 1 27 -7 26"], [13, "1607 21714 28 1 29 -6 29 -6 24 0"], [13, "1641 21666 12 25 0 30 -1 29 0 30 3 11"], [13, "1691 21657 8 25 -1 29 0 30 0 30 -4 27"], [13, "1660 21741 26 -5"], [13, "1656 21782 30 -8"], [13, "1739 21648 5 24 -12 28 -13 19"], [13, "1748 21697 28 -8 28 2 -19 26"], [13, "1747 21712 6 26 -10 27 -22 20 -14 8"], [13, "1760 21747 16 24 21 21 36 10"], [13, "1908 21618 28 -3 29 -6 -9 23 -9 9"], [13, "1926 21642 23 19"], [13, "1885 21680 28 -3 29 -7 29 -5 -3 28"], [13, "1935 21680 8 21 -2 29 -1 30 -13 21 -22 -12"], [13, "1993 21611 29 -2 30 -5 29 -1 11 3"], [13, "2027 21617 -11 32"], [13, "1996 21648 8 27 -3 30 -3 38"], [13, "2007 21654 29 -4 28 -1 2 28 0 29 -1 30 -2 12"], [13, "2023 21673 13 21 -3 30 -6 29 -15 25 -25 16 -15 5"], [13, "2043 21763 22 20 10 19"], [13, "2200 21613 9 26 4 26"], [13, "2237 21598 10 22 0 29 -1 21"], [13, "2287 21584 1 26 -14 26 -12 15"], [13, "2286 21632 29 -4 30 -4"], [13, "2298 21644 23 20"], [13, "2228 21680 7 27 -4 37"], [13, "2236 21679 27 -1 28 -4 6 26 -2 30 -3 19"], [13, "2255 21699 7 24 -7 28 -17 24 -27 13 -13 1"], [13, "2265 21733 6 27 2 29 28 9 29 -1 16 -19 1 -24"], [5, "809 22003 24 -1 23 -5 23 -6 24 -7 10 0"], [5, "853 21945 8 17 -8 23 -9 23 -10 21 -12 21 -16 19 -17 17 -14 10"], [5, "814 22034 11 21 1 24 -1 24 2 23"], [5, "848 22060 24 -2 23 -7 26 -5"], [5, "877 22012 11 15 2 24 1 24 -3 18"], [5, "844 22106 24 -1 23 -4 24 -4 24 -3 14 4"], [5, "1042 21949 1 21 -13 20 -11 9"], [5, "1050 21972 23 -5 14 -1"], [5, "1054 21981 14 13"], [5, "1103 21939 2 21 -19 25"], [5, "1109 21962 24 -3 21 -4"], [5, "1114 21973 20 15"], [5, "1113 22003 -23 1 -22 11 -24 6"], [5, "1036 22039 24 0 24 -5 23 -6 10 0"], [5, "1020 22069 24 -2 23 -5 24 -4 24 -4 24 -2 14 3"], [5, "1069 22016 9 20 -2 24 2 24 15 18 24 3 24 -1 24 -5 5 -19 0 -15"], [5, "1270 21956 21 12 5 8"], [5, "1233 22030 22 -4 23 -7 -1 18 -3 24 -4 24 14 5 16 -12"], [5, "1324 21988 23 -4 23 -6 5 19 -13 21"], [5, "1332 22037 20 -9 24 -3"], [5, "1318 22022 6 19 -2 24 1 24 19 14 24 0 23 -4 15 -15 1 -21"], [5, "1475 22001 12 17 7 24 5 15"], [5, "1486 22000 22 -1 24 -5 24 -3 24 -3 12 13 -13 27"], [5, "1500 22047 16 -5 24 -4 24 -4 28 0"], [5, "1523 21954 14 15 0 24 1 24 1 24 1 25 1 24 1 24 0 10"], [5, "1693 22004 24 -2 22 -8 10 -1"], [5, "1717 21965 5 21 -6 24 -8 23 -2 21 23 -6 20 -4"], [5, "1722 22020 7 21 1 24 1 24 1 24 3 14"], [5, "1684 22089 21 -2 22 -11 21 -11"], [5, "1778 21961 3 20 -11 22 -12 21 -9 9"], [5, "1791 21983 17 16 20 14 23 4 12 1"], [5, "1772 22027 23 -4 13 -3"], [5, "1755 22050 6 22 -1 24 -2 20"], [5, "1764 22053 22 -5 3 20 2 24 -5 21 -14 -6"], [5, "1767 22073 14 -4"], [5, "1765 22090 16 -4"], [5, "1802 22050 5 22 3 16"], [5, "1821 22030 8 18 2 24 2 25 1 22 -23 -5"], [5, "1981 22013 -6 22 -14 20 -17 17 -18 17 -26 17"], [5, "1948 21979 21 10 15 19 11 21 12 21 14 20 16 18 22 7 24 6"], [5, "2146 22009 24 -1 24 -3 -4 23 -8 23 -13 21 -18 16 -24 7"], [5, "2148 22031 18 16 17 18 15 19 3 8"], [5, "2211 22003 23 -1 24 -5 8 14 -7 24 -10 22 -12 20 -19 16 -17 10"], [5, "2210 22028 15 14 14 20 14 20 16 18 22 9 20 4"], [5, "2387 21959 1 21 -11 21 -14 20 -18 21"], [5, "2384 21999 27 -7"], [5, "2370 22025 23 -4 14 -2"], [5, "2356 22054 23 -4 24 -6"], [5, "2373 22029 8 20 -1 24 2 20 20 -14"], [5, "2446 22001 24 -1 23 -6 12 0"], [5, "2472 21961 3 21 -8 23 -9 22 5 13 24 -4 23 0"], [5, "2437 22063 23 0 24 -3 24 -1 12 3"], [5, "2475 22013 6 18 -1 24 -1 24 0 16"], [5, "2417 21983 13 16"], [5, "2403 22033 23 -4 -4 23 4 30"], [5, "2405 22083 23 4 22 11 22 11 23 5 27 -3"], [5, "2660 21954 8 20 -5 15"], [5, "2619 21971 5 22 13 8 23 -6 24 -3 19 -5"], [5, "2709 21960 1 21 -6 21"], [5, "2568 22062 22 0 24 -5 24 -5 19 -1"], [5, "2597 22019 10 21 -1 24 0 24 2 32"], [5, "2639 22011 6 20 -1 24 0 25 0 24 -4 22"], [5, "2611 22086 21 -4"], [5, "2610 22116 23 -6"], [5, "2680 22006 3 21 -9 22 -11 15"], [5, "2682 22046 23 -7 22 1 -15 21"], [5, "2686 22061 5 21 -9 23 -17 16 -11 6"], [5, "2693 22088 14 19 17 17 28 7"], [5, "2890 22013 -7 22 -14 20 -17 17 -18 17 -26 16"], [5, "2859 21979 21 10 14 20 11 21 12 21 14 20 15 17 23 7 21 6"], [5, "3077 21977 24 2 24 -4 24 -4 15 -1"], [5, "3073 22007 10 19 4 24 4 17"], [5, "3087 22008 19 0 24 -5 23 -2 6 19 -6 24 -3 16"], [5, "3098 22038 24 -4 17 -1"], [5, "3115 22013 6 20 -3 23"], [5, "3094 22066 23 -6 24 -5"], [5, "3052 22048 11 21 -2 24 13 11 23 -6 24 -4 24 -4 31 -5"], [5, "3174 22040 9 18 -3 24 -3 24 -1 10"], [5, "3251 22032 24 -1 23 -5 20 -1"], [5, "3283 21963 10 15 -1 24 -1 24 -1 25 -1 24 -2 24 -2 24 0 8"], [5, "3281 22036 -7 21 -12 21 -15 20 -9 9"], [5, "3297 22045 16 14"], [5, "3391 21989 -22 5 -25 14"], [5, "3329 21998 7 21 -3 24 -4 24 -9 23 -18 26"], [5, "3338 22048 24 -5 21 3 -7 23 -10 22 -17 17 -27 10"], [5, "3335 22059 16 18 14 20 17 17 22 8 11 3"], [5, "3536 21951 21 12 5 8"], [5, "3493 22009 19 0 24 -4 23 -5 24 -5 24 -4 8 2"], [5, "3559 22005 8 20 -6 23 -10 22 -17 17 -22 11 -23 6 -10 1"], [5, "3512 22035 20 12 17 17 17 17 19 15 20 14 24 2 28 2"], [5, "3742 21956 5 20 -12 21 -13 21 -15 19 -13 13"], [5, "3735 22013 2 24 -1 24 -1 24 -3 24 2 11"], [5, "3780 21989 1 21 -18 21"], [5, "3786 22013 24 -2 24 -5 22 -3"], [5, "3751 22058 23 0 24 -5 24 -2 24 -3 22 -1 13 4"], [5, "3802 21954 14 15 -1 24 0 24 0 24 0 24 0 25 0 24 0 25"], [5, "3963 21974 19 -9 22 -1 1 21 -4 24 -2 12"], [5, "3958 22000 25 -6"], [5, "3961 22028 22 -7 9 -3"], [5, "3942 21968 10 21 1 24 0 24 -1 25 7 15 21 -13 13 -7"], [5, "3985 22040 17 17 7 13"], [5, "4044 21988 21 -2 21 -3 1 24 -2 24 -12 19 -17 -8"], [5, "4027 21986 11 9 0 24 1 24 0 25 0 24 1 24 0 17"], [5, "4151 21984 23 2 24 -4 24 -4 24 -4 24 -3 24 -2 23 5"], [5, "4173 22012 9 20 5 24"], [5, "4186 22013 23 -3 18 6 -11 21"], [5, "4192 22050 23 -7 14 1"], [5, "4251 21977 9 13 1 24 0 25 0 24 0 24 -4 20 -27 -9"], [5, "4388 21977 22 -3 23 -8 -1 17 -9 12"], [5, "4401 21997 21 15"], [5, "4365 22033 23 -4 23 -6 24 -6 8 12 -6 11"], [5, "4409 22028 8 16 0 24 1 25 -5 23 -25 -10"], [5, "4458 21968 24 -2 23 -6 24 -3 13 2"], [5, "4490 21969 -2 20 -5 8"], [5, "4461 22001 8 22 0 24 -2 24 1 11"], [5, "4476 22001 23 -4 23 -4 5 21 2 24 1 25 -1 16"], [5, "4487 22018 12 16 -1 24 -3 25 -9 22 -18 16 -19 8"], [5, "4509 22091 19 15 11 17"], [5, "4622 21965 9 21 4 25"], [5, "4652 21946 10 17 0 24 1 22"], [5, "4695 21938 3 20 -11 22 -12 16"], [5, "4697 21975 24 -4 28 -5"], [5, "4705 21989 22 18"], [5, "4646 22024 7 21 -3 24 0 11"], [5, "4657 22025 22 -1 23 -7 10 19 -1 24 -2 25"], [5, "4671 22035 7 20 -4 23 -12 21 -20 13 -19 5"], [5, "4679 22065 6 22 1 24 20 10 24 0 21 -9 0 -30"], [5, "4869 21955 0 21 -13 21 -10 20 25 -2"], [5, "4882 21986 -5 20 -14 19 -12 19 23 -5 9 -3"], [5, "4834 22083 22 -4 20 -12 11 -6"], [5, "4932 21945 21 17"], [5, "4911 21979 -7 30"], [5, "4914 21983 21 -1 23 -5 23 4 -14 18"], [5, "4916 22008 -4 20 -18 22"], [5, "4905 22042 3 23 -2 24 -1 22"], [5, "4934 22024 24 -2 29 -4"], [5, "4951 22031 -15 16"], [5, "4929 22044 5 23 -2 24 1 10"], [5, "4933 22046 23 -2 21 2 0 24 -2 25 -2 13"], [5, "4937 22070 29 -5"], [5, "4938 22096 23 -6 10 1"], [5, "5043 21998 9 21 3 24 3 17"], [5, "5054 22003 22 -8 23 -3 7 18 -4 24 -2 17"], [5, "5064 22022 32 -5"], [5, "5074 22000 6 21 -3 22"], [5, "5065 22054 21 -8 9 -3"], [5, "5144 21941 3 21 -11 21 -19 26"], [5, "5144 21980 23 -8 8 13 -13 20 -15 19 -16 18 -17 17 -19 15 -9 6"], [5, "5137 21993 16 17 19 16 19 14 22 9 22 2"], [5, "5123 22062 10 18 5 28"], [5, "5135 22064 22 -2 23 -3 1 21 -7 9"], [5, "5140 22097 22 -1 25 0"], [5, "5304 21960 8 21 0 24 0 24 -1 24 -3 25 -1 29"], [5, "5313 21962 22 0 24 -3 24 -3 24 -3 14 9 0 24 0 24 1 24 2 24 1 24 -2 23 1 9"], [5, "5349 21971 -3 21 -16 18 -9 9"], [5, "5352 21993 23 -6 2 14 -14 20 -18 16 -28 10"], [5, "5345 22003 19 13 20 13 31 5"], [5, "5361 22037 15 12"], [5, "5355 22060 21 21"], [5, "5313 22099 15 -4 24 -2 24 -2 25 -1 13 3"], [5, "5549 22109 -9 17 -19 1 -11 -16 8 -17 19 -3 13 21"], [14, "285 15764 30 -1 30 -1 30 -1 30 0 29 1 29 2 29 1 28 2 28 2 28 1 28 1 29 1 28 1 29 0 30 0 29 -1 31 1 31 0 31 1 31 1 31 1 32 2 31 1 31 2 30 1 31 1 30 0 30 -1 30 -2 30 -1 30 -3 30 -2 31 -2 30 -2 31 -1 32 -1 31 -1 32 0 31 0 32 1 31 0 31 0 30 0 30 0 29 -1 29 -1 29 -1 28 -1 28 -1 28 0 29 1 28 1 29 2 29 2 30 2 30 3 30 2 30 2 30 1 30 1 30 0 30 0 29 -1 30 -1 29 0 29 -1 29 -1 29 0 29 0 29 1 30 0 31 0 31 1 31 -1 31 0 32 -2 32 -1 32 -3 32 -2 32 -2 31 -2 31 -2 31 -1 30 0 30 0 29 1 30 1 29 1 30 2 30 1 29 1 31 1 30 1 30 0 31 0 30 0 31 0 30 0 30 1 29 1 29 1 29 2 29 2 28 2 28 1 28 1 28 1 28 0 29 -1 29 -1 29 -2 30 -2 31 -2 31 -2 30 -2 32 -1 31 -1 31 0 30 0 31 0 30 0 30 0 30 0 30 0 30 -1 30 -2 30 -1 30 -1 31 -1 31 -1 32 0 31 1 32 1 32 2 31 2 32 2 31 3 31 2 30 2 30 1 29 1 29 0 28 0 29 -1 28 -1 29 0 29 -1 28 0 30 1 29 0 30 1 30 0 30 1 30 0 30 0 30 -1 30 -2 29 -2 29 -2 29 -2 28 -3 29 -2 29 -1 29 -1 29 -1 29 1 31 0 30 1 31 2 31 1 32 1 32 1 32 0 32 0 31 0 32 0 31 0 31 0 30 0 30 1 30 2 30 1 29 2 30 2 30 2 30 2 30 1 31 1 30 4 31 4 28 12 27 12 23 18 21 19 15 24 13 25 7 28 3 29 0 30 -2 30 -2 30 -2 30 -2 30 -1 29 -1 29 -1 29 0 29 0 28 0 29 1 28 1 30 0 30 1 30 1 32 0 31 0 32 0 33 0 32 -1 32 0 32 0 31 0 30 0 30 1 30 1 30 1 29 2 30 2 30 2 31 2 30 1 31 2 31 1 31 0 30 0 31 0 29 -1 29 -1 29 -1 28 -1 27 -2 28 -1 27 -1 28 0 29 -1 29 0 30 0 30 0 30 0 31 0 31 0 31 0 31 -1 30 -1 30 -2 30 -1 30 -2 29 -1 30 -2 30 -1 31 -1 31 0 32 0 32 1 32 1 32 1 32 2 32 2 31 1 31 2 30 1 29 2 29 0 28 1 29 0 28 0 29 0 29 0 29 0 30 0 30 0 30 0 30 1 30 1 29 1 29 1 29 1 28 1 29 1 28 0 28 -1 29 0 29 -2 30 -1 31 -2 31 -2 32 -2 32 -2 32 -2 32 -1 32 -1 31 -1 31 0 31 0 30 1 30 0 29 1 30 0 30 1 31 0 30 -1 31 0 32 0 31 -1 31 -1 30 0 31 0 29 0 29 0 28 1 28 2 28 1 28 2 27 2 28 2 29 2 29 2 30 1 30 1 31 1 30 0 31 -1 30 -1 31 -1 30 -1 29 -1 30 -1 29 0 30 -1 30 0 30 0 30 0 32 0 32 0 32 0 32 0 33 0 32 -1 31 -1 32 -1 30 -2 30 -2 29 -2 29 -1 29 -2 29 -1 28 -1 29 0 30 0 29 1 30 1 31 1 30 2 30 2 29 1 30 1 29 1 28 1 28 1 28 0 28 0 28 0 29 0 29 0 30 0 31 0 31 1 32 1 32 1 32 1 31 2 32 1 31 1 31 1 30 1 30 0 30 -1 30 -1 30 -1 30 -2 31 -2 31 -2 31 -2 32 -1 31 -2 32 -1 30 0 30 -1 30 0 29 0 28 1 28 0 28 0 27 0 28 0 28 0 29 -6 29 -5 30 -14 27 -15 27 -21 22 -21 22 -26 15 -27 14 -28 7 -28 4 -29 1 -28 -1 -28 -1 -28 0 -28 0 -28 1 -28 2 -29 1 -29 3 -30 2 -30 3 -30 2 -31 1 -31 1 -31 1 -30 0 -31 -1 -30 -1 -30 -1 -30 -1 -30 -1 -29 0 -30 0 -30 0 -30 0 -30 0 -31 0 -31 0 -31 0 -32 -1 -32 -1 -32 -2 -32 -2 -31 -3 -32 -2 -31 -2 -31 -1 -30 -1 -29 0 -30 1 -29 1 -28 2 -29 1 -29 2 -29 1 -29 2 -29 0 -30 1 -30 0 -30 0 -30 0 -30 0 -30 0 -30 1 -29 1 -29 1 -29 2 -29 2 -28 2 -29 1 -28 1 -29 0 -28 -1 -30 -1 -29 -2 -30 -2 -31 -2 -31 -2 -31 -2 -32 -1 -32 -1 -32 -1 -31 0 -32 0 -31 0 -30 1 -31 0 -30 -1 -30 0 -30 -1 -30 -1 -30 -1 -30 -1 -30 -1 -31 0 -30 0 -31 1 -32 2 -31 2 -31 2 -31 2 -30 3 -30 2 -30 1 -29 1 -29 1 -28 0 -28 -1 -28 -1 -28 0 -28 -1 -29 -1 -28 0 -29 0 -30 1 -30 0 -30 1 -30 0 -31 0 -30 -1 -31 -1 -30 -1 -30 -3 -30 -2 -29 -2 -30 -2 -29 -2 -30 -1 -29 -1 -30 0 -30 1 -30 1 -31 1 -32 1 -31 2 -32 1 -32 1 -32 0 -32 0 -32 0 -31 0 -31 0 -31 0 -30 1 -29 1 -30 1 -29 2 -29 2 -29 2 -29 2 -29 1 -30 1 -29 0 -30 -1 -31 -1 -30 -1 -30 -2 -30 -2 -30 -2 -29 -2 -30 -1 -28 -1 -29 0 -28 0 -29 0 -28 0 -28 0 -29 0 -28 -1 -30 -1 -29 -1 -31 -2 -30 -1 -31 -1 -32 -1 -31 0 -32 0 -31 1 -31 2 -31 2 -31 2 -31 3 -30 2 -30 2 -30 1 -30 1 -30 0 -30 0 -30 0 -31 -1 -31 0 -31 -1 -32 0 -31 1 -31 0 -32 1 -30 1 -31 0 -30 -2 -29 -5 -27 -10 -25 -15 -23 -19 -19 -23 -17 -26 -12 -29 -9 -30 -4 -31 -2 -31 0 -31 1 -30 0 -29 0 -29 -1 -29 0 -29 0 -29 0 -29 0 -30 0 -30 1 -30 1 -30 1 -30 0 -30 1 -30 1 -29 0 -29 0 -28 -1 -28 -1 -28 -2 -28 -1 -28 -2 -29 -2 -29 -2 -30 -2 -30 -2 -31 -1 -32 -1 -31 0 -32 0 -32 0 -31 1 -31 1 -31 0 -30 1 -30 1 -30 0 -30 0 -30 0 -30 -1 -31 0 -32 0 -31 -1 -32 0 -32 1 -31 0 -31 1 -30 2 -30 1 -29 2 -28 2 -28 2 -28 2 -28 1 -28 2 -28 0 -29 0 -29 0 -30 -1 -30 -1 -30 -1 -31 -1 -30 -1 -30 -1 -29 -1 -30 -1 -29 0 -29 0 -29 0 -29 0 -30 0 -30 0 -31 0 -31 -1 -32 -1 -32 -1 -33 -1 -32 -2 -32 -1 -32 -2 -31 -2 -30 -1 -30 -1 -30 0 -29 0 -29 1 -30 1 -29 1 -30 2 -30 1 -30 2 -30 2 -31 1 -30 1 -30 1 -30 0 -29 1 -28 0 -28 -1 -28 0 -27 0 -28 0 -28 1 -29 0 -29 1 -30 1 -31 1 -31 1 -31 2 -31 0 -32 1 -31 0 -31 0 -31 -1 -30 -1 -30 -2 -30 -2 -30 -2 -30 -2 -30 -2 -31 -1 -32 -2 -31 -1 -32 0 -32 0 -32 0 -31 0 -31 0 -30 1 -30 0 -29 1 -28 0 -28 -1 -28 0 -28 -1 -29 0 -28 -1 -29 0 -30 -1 -30 1 -30 0 -30 1 -30 1 -30 2 -29 2 -30 2 -29 2 -28 2 -29 1 -29 2 -29 1 -30 0 -30 0 -31 0 -31 -1 -32 -1 -32 -1 -33 -1 -32 0 -32 -1 -32 -1 -31 0 -30 0 -30 0 -30 1 -29 0 -29 0 -30 0 -30 -1 -30 0 -30 -2 -31 -1 -31 -2 -30 -1 -31 -2 -30 -2 -29 -2 -29 -1 -28 -1 -28 0 -28 0 -27 1 -28 1 -28 1 -29 2 -29 1 -30 2 -30 1 -31 1 -31 1 -32 0 -31 0 -31 0 -30 0 -30 0 -30 0 -30 0 -30 1 -30 1 -30 1 -31 1 -31 1 -32 2 -32 1 -32 1 -32 1 -32 4 -31 4 -30 10 -29 12 -26 16 -23 20 -20 21 -16 25 -12 26 -9 28 -4 28 -2 29 -1 29 -1 30 -2 4 0"], [9, "470 23033 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [10, "414 22879 -2 31 -2 31 -2 32 -2 31 -1 32 -1 17"], [10, "344 22978 21 23 21 23 20 23 24 -10 22 -20 22 -21 11 -9"], [10, "294 23118 31 2 31 2 30 1 31 2 30 1 31 1 30 1 12 0"], [11, "720 23149 50 2 50 2 50 1 50 2 50 2 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -1 50 -2 50 -1 50 -2 50 -3 50 -2 50 -3 49 -3 50 -3 50 -3 50 -3 50 -3 50 -3 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 0 50 0 50 0 50 1 50 2 50 1 50 2 50 2 50 2 50 2 50 2 50 1 50 2 50 1 50 1 50 1 50 1 50 1 49 -1 50 -1 50 -1 50 -2 50 -2 50 -2 50 -2 50 -2 50 -3"], [3, "886 22883 34 -14 38 -10 16 25 -15 16"], [3, "879 22935 35 -9 39 -8 25 0"], [3, "863 22870 12 35 -2 40 19 31 39 4 39 -5 36 -14 -3 -42"], [3, "798 23049 38 4 39 -8 39 -7 39 -6 40 -6 39 -5 45 7"], [3, "959 22990 19 28 0 39 0 40 -9 36 -44 -18"], [3, "873 23063 32 32"], [3, "1218 22917 11 35 1 38 38 -10 39 -9 40 -6 38 -10"], [3, "1401 22899 10 35 -11 38 -2 16"], [3, "1293 22845 24 16 -1 40 -1 40 -1 40 -1 40 -2 40 -9 26"], [3, "1218 23034 18 32 -5 39 32 -1 39 -10 39 -8 39 -5 16 2"], [3, "1398 23033 17 33 2 39 2 30"], [3, "1588 23100 18 26 -13 30 -8 13"], [3, "1837 22863 -1 33 -25 31 -28 27 -21 15"], [3, "1836 22912 39 -9 38 0 -15 33 -22 32 -29 28 -31 24 -35 18 -39 9"], [3, "1823 22943 34 18 30 25 32 23 34 18 38 5 36 -3"], [3, "1792 23045 18 31 5 39 8 31"], [3, "1807 23040 37 0 40 -5 38 0 11 29 -8 39 -21 27"], [3, "1835 23096 39 -5 34 0"], [3, "1854 23053 9 35 -6 38"], [3, "1831 23142 35 -5 44 -4"], [3, "2159 22874 8 32 -19 34 -22 33 -25 31 -19 18"], [3, "2134 22969 8 37 0 40 -3 39 2 40"], [3, "2212 22905 5 34 -17 35 -32 39"], [3, "2247 22854 31 22 22 32 23 31 31 24 39 7 23 3"], [3, "2192 23025 36 -2 38 -11 39 -11 12 25 -4 39 -7 39 -25 24 -29 -19"], [3, "2230 23030 4 33 -19 34 -23 32 -16 14"], [3, "2568 22946 37 -1 39 -7 30 -2"], [3, "2562 22870 8 28 -8 39 -9 38 -6 39 33 -7 39 -7 39 -4 36 7 -7 39 -10 39 -13 37 -30 8 -22 -17"], [3, "2481 23061 39 1 38 -6 39 -5 40 -2 18 8"], [3, "2866 22888 16 33 2 39 -2 40 -2 39 -4 39 -4 37"], [3, "2896 22890 27 2 39 -8 39 -8 39 -7 15 25 2 39 3 40 2 39 2 40 1 39 -21 21 -35 -11"], [3, "2925 22942 39 -3 46 -8"], [3, "2919 22990 15 33 6 34"], [3, "2935 23000 36 -12 27 14 -14 27"], [3, "2947 23041 37 -10 21 2"], [3, "3323 22837 16 30 -2 40 -7 29"], [3, "3350 22883 38 -9 33 -5"], [3, "3263 22878 19 32 -2 36"], [3, "3197 22970 38 -2 39 -9 39 -6 39 -6 39 -5 40 -6 38 5"], [3, "3331 22957 13 30 -1 40 -2 33"], [3, "3279 22984 -10 38 -11 24"], [3, "3405 22971 -2 35 -20 35 -24 31 -29 27 -33 21 -35 18 -18 7"], [12, "426 23434 1 28 1 28 0 27 1 28 1 27 0 15"], [12, "369 23528 20 19 19 19 20 18 20 -11 17 -20 18 -20 8 -10"], [12, "333 23649 27 -1 27 -1 27 0 27 -1 27 -1 27 -1 27 -1 11 0"], [13, "866 23427 27 -9 28 -4 -5 28"], [13, "864 23454 26 -6 29 -3 13 1"], [13, "847 23417 8 26 -1 29 18 20 30 2 30 -3 14 -20 -1 -16"], [13, "802 23530 28 4 30 -4 29 -2 30 -2 29 -2 30 -1 16 8"], [13, "912 23503 12 22 0 30 0 30 -16 14 -22 -11"], [13, "853 23549 22 24"], [13, "1100 23453 8 26 0 29 29 -7 29 -5 29 -5 31 -6"], [13, "1232 23445 7 26 -9 28 -2 13"], [13, "1157 23401 17 12 -1 30 -1 30 -1 29 -1 30 -1 29 -8 22"], [13, "1099 23538 13 25 -5 29 24 1 29 -6 29 -4 30 -4 14 3"], [13, "1228 23538 12 25 1 30 1 24"], [13, "1427 23401 -4 27 -4 27 -4 27 -4 26 -4 27 -4 27 -4 27 -2 12"], [13, "1426 23402 27 0 27 -1 27 1 26 5 17 20 2 26 -8 25 -19 19 -26 8 -27 1 -27 0 -35 0"], [13, "1590 23407 -2 27 -3 27 -2 27 -2 27 -3 27 -2 26 -2 27 -1 12"], [13, "1591 23406 14 24 13 23 14 24 14 23 13 24 14 23 13 24 14 23 7 13"], [13, "1724 23405 -3 27 -2 27 -2 27 -3 27 -2 27 -2 27 -2 27 -1 11"], [13, "1912 23457 -11 -24 -19 -19 -26 -6 -27 2 -23 14 -19 19 -13 23 -10 25 -4 27 0 27 7 26 15 22 22 15 26 2 27 -6 21 -16 17 -21 7 -35"], [13, "1854 23533 27 0 20 0"], [13, "2154 23404 -27 4 -26 13 -36 14"], [13, "2042 23482 28 -1 29 -6 28 -7 29 -3"], [13, "2102 23430 13 5 0 29 -1 30 0 30 -1 30 -1 29 0 31"], [13, "2109 23478 -10 28 -17 24 -20 22 -19 18"], [13, "2119 23507 29 20"], [13, "2165 23477 11 19 5 29 5 32"], [13, "2182 23485 25 -8 28 -6 9 21 -12 29"], [13, "2190 23538 26 -9 36 -1"], [13, "2411 23401 -3 27 -4 26 -4 27 -4 27 -3 26 -4 27 -4 27 -2 12"], [13, "2411 23400 27 0 27 0 27 0 26 6 18 20 2 27 -9 25 -19 19 -25 9 -27 1 -27 0 -35 -1"], [13, "2589 23401 -4 26 -4 27 -4 27 -4 26 -4 27 -4 26 -4 27 -2 13"], [13, "2589 23399 27 0 27 0 26 3 22 16 12 23 7 27 -2 26 -5 27 -10 25 -14 23 -20 18 -24 11 -27 2 -27 0 -23 0"], [13, "2758 23399 -3 27 -3 27 -4 27 -3 27 -3 27 -3 27 -4 27 -1 12"], [13, "2759 23399 28 0 27 0 26 0 27 0 16 0"], [13, "2747 23493 27 0 28 0 22 0"], [5, "789 23790 23 4 24 -4 24 -3 24 -2 24 -2 25 -1 28 6"], [5, "817 23825 9 21 4 25"], [5, "829 23827 22 -2 21 6 -13 22"], [5, "832 23864 23 -6 15 1"], [5, "894 23794 9 13 0 24 0 24 -1 24 -1 24 -2 24 -20 -3 -11 -7"], [5, "1082 23800 -1 21 -13 16"], [5, "1092 23820 23 -4 24 -7 9 0"], [5, "1110 23774 9 18 -1 24 -5 27"], [5, "1067 23850 24 -2 23 -5 24 -4 28 2"], [5, "1097 23853 0 20 -15 19 -13 10"], [5, "1115 23848 4 20 0 24 17 14 24 -3 7 -20 0 -14"], [5, "1033 23781 23 20"], [5, "1010 23846 24 -7 15 7 -9 22 9 23 -3 10"], [5, "1010 23909 23 -2 23 0 23 8 23 8 23 7 24 3 24 -4 10 -3"], [5, "1258 23808 24 1 24 -3 24 -2 24 -2 25 -1 11 4"], [5, "1288 23783 11 19 3 25"], [5, "1345 23769 4 20 -8 23 -8 16"], [5, "1270 23834 16 18"], [5, "1255 23860 14 16"], [5, "1260 23940 4 -22 14 -20 12 -16"], [5, "1319 23847 21 0 18 5 -7 23 -17 6 -9 -6"], [5, "1307 23841 6 21 -3 24 1 24 12 19 24 4 24 0 20 -8 1 -30"], [5, "1482 23784 9 21 -1 24 0 25 -1 24 -3 24 -2 24 1 11"], [5, "1498 23784 23 1 24 -4 24 -3 24 -3 18 5 3 21 0 25 1 24 1 24 1 24 -1 22 0 19"], [5, "1519 23820 24 -1 23 -6 17 -2"], [5, "1522 23842 24 -1 23 -5 14 -1"], [5, "1505 23861 23 -3 24 -5 24 -2 17 10 -9 23 -19 -3"], [5, "1540 23795 7 9 1 25 0 24 0 24 0 24 0 14"], [5, "1494 23930 17 -4 24 -2 24 -2 24 -2 19 0"], [5, "1714 23912 11 17 -8 18 -5 7"], [5, "1810 23774 21 13 5 9"], [5, "1798 23825 22 18"], [5, "1815 23929 -1 -21 10 -21 11 -22 6 -11"], [5, "1864 23788 24 0 24 -5 21 -2"], [5, "1872 23813 24 -1 23 -5 13 0"], [5, "1888 23759 10 17 0 25 -4 31"], [5, "1846 23839 24 0 24 -4 24 -4 24 -3 24 -1 9 4"], [5, "1872 23856 7 21 -1 24 -4 24 -2 16"], [5, "1883 23859 22 -3 23 -2 3 23 1 24 2 24 -8 20 -17 -8"], [5, "1881 23884 28 -3"], [5, "1882 23907 30 -3"], [5, "2027 23792 7 22 -1 24 -3 24 -4 24 0 22"], [5, "2039 23794 22 -3 3 22 -2 24 -1 25 -1 24 -3 22"], [5, "2038 23845 15 -4"], [5, "2032 23899 21 -6"], [5, "2078 23830 23 -4 27 -6"], [5, "2105 23760 10 15 -1 25 -2 24 -2 23 -2 24 -3 24 -3 24 -2 24"], [5, "2104 23833 -8 22 -14 20 -13 17"], [5, "2112 23850 15 13"], [5, "2199 23795 -22 5 -26 13"], [5, "2137 23818 9 20 -2 25 -6 23 -13 20 -13 10"], [5, "2150 23848 20 -6 24 -4 18 2"], [5, "2172 23850 8 8 -1 24 -1 25 -1 24 -1 24 -1 9"], [5, "2325 23761 22 16"], [5, "2289 23795 23 1 24 -6 23 -6 28 -4"], [5, "2275 23797 9 20 -3 24 -4 24 -6 23 -9 23 -12 21 -13 16"], [5, "2294 23839 24 -3 23 -6 24 -5 24 -4 12 2"], [5, "2312 23807 9 20 3 33"], [5, "2351 23799 6 21 -7 24"], [5, "2330 23857 22 -7 12 1"], [5, "2308 23880 24 -3 23 -4 -3 20 -12 20 -19 16 -22 10 -22 5"], [5, "2305 23893 21 11 19 14 21 13 23 8 24 -1 12 -2"], [5, "2562 23777 -21 4 -21 11 -27 12"], [5, "2482 23841 22 -1 23 -7 23 -7 21 -3"], [5, "2525 23798 10 4 1 24 1 24 0 24 1 24 0 24 1 20"], [5, "2531 23838 -6 23 -14 20 -15 19 -13 13"], [5, "2545 23859 23 14"], [5, "2570 23830 10 16 5 24 6 23"], [5, "2585 23842 20 -8 22 -5 7 19 -9 21"], [5, "2594 23882 21 -8 27 -1"], [5, "2740 23771 1 20 -12 20 -14 20 11 10 16 -4"], [5, "2758 23814 -4 20 -16 19 -14 18 19 1 18 -5"], [5, "2701 23912 22 -2 21 -11 20 -10"], [5, "2824 23780 -4 17 -19 16 -14 8"], [5, "2776 23821 9 21 -2 24 -2 24 4 16 26 -19"], [5, "2792 23853 24 -4 23 -8 12 -1"], [5, "2807 23815 10 19 3 24 6 23 11 22 17 17 15 -9 6 -27"], [5, "2952 23792 24 -2 13 9 -12 20"], [5, "2962 23836 21 -8 9 1"], [5, "2947 23826 4 21 3 18 24 -4 7 18 -4 24 -9 22 -19 -1 -10 -6"], [5, "3064 23796 -4 19 -24 19"], [5, "2999 23853 24 -1 24 -5 24 -3 21 3"], [5, "3015 23784 10 15 0 24 0 24 0 25 -2 24 -2 24 14 1 16 -14"], [5, "3029 23857 15 17 16 18 19 15 25 4"], [5, "3200 23774 11 20 2 24 0 18"], [5, "3164 23804 24 -2 16 0"], [5, "3156 23836 22 -1 28 -14"], [5, "3277 23776 -9 16 -19 11"], [5, "3237 23759 6 21 0 24 12 19 24 2 23 -4 0 -25"], [5, "3198 23848 9 21 0 24 -1 24 -2 21"], [5, "3212 23850 21 -3 23 -4 8 19 3 25 3 24 -3 23 -21 -6"], [5, "3215 23877 23 -7 9 1"], [5, "3214 23901 23 -6 12 2"], [5, "3410 23777 11 21 6 26"], [5, "3422 23778 23 -3 24 -3 22 7 -5 21 -9 17"], [5, "3431 23798 23 -6 16 0"], [5, "3431 23819 22 -5 18 -5"], [5, "3441 23821 16 14"], [5, "3370 23852 24 0 24 -4 24 -3 23 -3 24 -3 24 -2 28 4"], [5, "3417 23860 12 21 4 14"], [5, "3418 23861 24 -1 24 -5 16 9 -11 14"], [5, "3434 23891 22 -5 28 -1"], [5, "3450 23892 8 21 -2 24 -24 -2"], [5, "3416 23904 -10 22 -6 8"], [5, "3477 23905 21 12 15 17"], [5, "3631 23915 11 17 -8 18 -5 7"], [5, "3775 23760 25 17"], [5, "3742 23796 22 1 24 -4 24 -4 24 -3 12 2"], [5, "3800 23797 -6 20 -24 19"], [5, "3777 23807 22 10 16 12"], [5, "3749 23821 6 22 14 8 24 -7 24 -4 9 -3"], [5, "3827 23803 6 21 -2 24"], [5, "3733 23873 10 21 2 24 3 17"], [5, "3749 23880 23 -2 24 -5 24 -4 24 -2 15 12 -1 25 -2 24 -24 -4"], [5, "3785 23852 5 19 -9 22 7 11 26 -8"], [5, "3811 23881 16 25"], [5, "3991 23779 23 1 23 -5 23 2 -9 23"], [5, "3990 23813 21 0 24 -4 32 -1"], [5, "3976 23776 7 20 -3 24 -5 24 -6 23 -9 22 -13 21 -16 19"], [5, "4007 23827 13 16"], [5, "4058 23818 -4 19 -10 10"], [5, "3993 23858 23 0 24 -4 24 -4 15 1"], [5, "3976 23893 24 0 23 -4 25 -2 24 -2 24 0 11 3"], [5, "4008 23862 8 20 -3 24 -10 22 -18 15"], [5, "4047 23855 7 20 0 24 0 24 2 28"], [5, "4189 23789 10 21 2 24 1 24 0 24 -1 24 -1 24 2 12"], [5, "4200 23791 22 0 24 -5 24 -4 24 -4 18 6 2 21 1 24 2 24 2 24 3 24 1 23 1 21"], [5, "4243 23801 -1 21 -15 19 -11 11"], [5, "4242 23824 23 -7 4 13 -12 21 -18 16 -21 12 -10 3"], [5, "4238 23832 19 12 21 13 23 6 12 -1"], [5, "4254 23871 16 11"], [5, "4248 23888 23 21"], [5, "4209 23935 15 -5 24 -3 24 -2 24 -3 19 2"], [5, "4428 23789 11 19 -1 24 -3 24 -6 23 -11 22 -16 17 -9 6"], [5, "4487 23772 8 20 -7 31"], [5, "4444 23835 23 -1 24 -5 20 -3"], [5, "4439 23875 23 -5 24 -5 15 6 -2 24 -2 24 2 24"], [5, "4612 23888 23 -5 21 -10 22 -11 21 -12 21 -12 20 -7 -1 22 -5 24 -14 14 -13 -8"], [5, "4676 23782 12 19 1 24 0 24 0 24 -1 32"], [5, "4641 23838 12 17 0 24 3 24 9 22 22 9 24 2 24 0 24 -2 23 -6 2 -24 -3 -19"], [5, "4910 23772 4 20 -11 21 -14 20 -16 19 -18 16 -15 10"], [5, "4921 23791 15 17 18 17 19 15 21 10 31 5"], [5, "4892 23854 23 -2 24 -5 10 0"], [5, "4865 23887 23 -1 24 -4 24 -5 24 -3 25 3"], [5, "4927 23887 -16 16 -14 20 14 5 24 -7 28 -5"], [5, "4948 23896 18 17 14 21"], [5, "5142 23767 3 18 -16 25"], [5, "5107 23809 9 21 -1 25 0 24 -2 24 0 24"], [5, "5121 23812 23 -2 24 -5 21 0 4 18 1 24 0 25 1 24 0 24 -19 0"], [5, "5122 23850 23 -6 24 -1"], [5, "5125 23885 23 -5 24 0"], [5, "5119 23923 22 -4 24 -3 16 3"], [5, "5321 23817 24 -1 30 -4"], [5, "5295 23859 23 0 24 -5 31 -3"], [5, "5346 23861 -13 18 -13 22 15 2 30 -9"], [5, "5362 23877 15 27"], [5, "5381 23856 23 -1 23 -6 22 -3 1 20 -4 24 -6 24 -11 21 -26 -12"], [5, "5411 23788 7 20 -4 24 -5 23 -8 23 -10 22 -12 21 -18 19"], [5, "5568 23788 21 -8 23 -6 8 16 -8 8"], [5, "5565 23815 21 -6 24 -5 14 0"], [5, "5557 23775 8 22 0 24 13 18 24 2 24 -4 19 -11 -3 -22"], [5, "5521 23887 23 2 23 -5 24 -5 24 -3 24 -3 24 -3 23 5"], [5, "5614 23851 12 17 1 24 1 24 -7 20 -24 -11"], [5, "5564 23892 20 19"], [5, "5781 23822 6 22 3 21 23 -7 23 -5 24 -4 16 -5"], [5, "5885 23812 4 21 -8 30"], [5, "5823 23778 14 11 -1 24 -1 24 -1 24 -1 24 -2 24 -5 8"], [5, "5781 23885 10 20 -4 24 23 -4 23 -5 24 -4 26 -1"], [5, "5881 23888 9 20 1 24 1 15"], [5, "6016 23935 -10 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [12, "429 24272 10 25 11 25 12 24 26 9 26 9 9 10 -24 10 -25 10 -18 18 -9 26 -9 25 -12 -12 -11 -25 -11 -24 -25 -10 -26 -8 -16 -10 24 -9 25 -10 19 -15 9 -25 10 -25 4 -13"], [13, "850 24240 -2 25 -18 24 -16 12"], [13, "855 24268 30 -2 28 -7 29 -4"], [13, "840 24293 10 25 7 35"], [13, "855 24292 28 -2 30 -6 19 15 -9 28 -12 6"], [13, "859 24323 27 -8 14 1"], [13, "863 24343 27 -6 16 2"], [13, "853 24357 -2 25 -20 22 -23 19 -24 13"], [13, "862 24376 30 -4 25 4 -12 26 -18 24 -25 16 -28 10 -19 2"], [13, "856 24392 24 16 23 20 23 18 28 9 38 2"], [13, "1103 24263 1 25 -21 31"], [13, "1110 24295 29 -6 38 -9"], [13, "1068 24339 28 -2 29 -7 28 -7 38 -5"], [13, "1099 24359 7 27 -2 36"], [13, "1112 24372 27 -10 29 -6 15 18 -1 30 -26 0"], [13, "1128 24240 14 18 0 30 0 29 0 30 -1 29 -1 30 -3 29 1 22"], [13, "1204 24296 10 25 -1 30 1 27"], [13, "1239 24238 14 20 -1 30 0 30 1 30 2 29 1 30 -3 25 -34 -11"], [13, "1439 24288 -2 25 -16 19"], [13, "1444 24315 29 -3 29 -7 11 0"], [13, "1470 24253 10 23 -3 29 -8 32"], [13, "1417 24348 29 -1 29 -4 30 -4 33 3"], [13, "1449 24356 -1 25 -19 22 -16 11"], [13, "1477 24350 5 25 -2 29 20 17 30 -3 8 -24 1 -17"], [13, "1383 24262 26 26"], [13, "1344 24344 29 -7 18 10 -12 26 10 28 -4 12"], [13, "1342 24418 27 -1 29 1 27 11 28 11 28 10 29 5 29 -4 12 -2"], [13, "1661 24275 29 1 29 -6 29 -5 24 -2"], [13, "1753 24294 1 25 -13 27 -17 24 -23 19 -23 14"], [13, "1691 24322 23 18 23 18 22 20 15 23"], [13, "1643 24266 12 16 0 30 0 29 -1 30 -1 30 -3 29 16 11 29 -4 30 -2 29 -2 30 -1 21 6"], [13, "1961 24252 22 29"], [13, "2026 24236 1 27 -12 27 -13 26 -15 26 -17 24 -20 22 -22 19 -25 17"], [13, "1933 24313 26 3 29 -4 30 -4 29 -5 22 -1 5 19 -6 29 -6 29 -9 28 -18 19 -28 -18"], [13, "2000 24348 23 27"], [13, "2195 24257 9 27 -1 29 -1 30 -3 30 -4 29 -5 29 1 15"], [13, "2206 24262 28 0 29 -3 30 -4 30 -2 21 8 0 25 -1 29 -1 30 0 30 0 29 -2 28 -2 27"], [13, "2254 24274 -5 25 -20 23 -15 13"], [13, "2255 24302 29 -7 4 16 -18 24 -23 19 -26 13 -15 3"], [13, "2245 24318 23 18 24 17 28 9 14 0"], [13, "2261 24359 19 15"], [13, "2255 24387 25 28"], [13, "2200 24439 18 -5 30 -1 29 -2 30 0 23 4"], [13, "2484 24258 13 22 -1 30 -3 29 -7 29 -12 27 -20 22 -17 12"], [13, "2559 24234 10 24 -3 29 -6 11"], [13, "2505 24316 28 -1 29 -6 27 -3"], [13, "2499 24366 28 -6 29 -7 22 4 -3 30 -3 30 3 36"], [5, "850 24644 1 20 -12 18"], [5, "858 24664 23 -4 23 -8 12 -2"], [5, "875 24612 11 17 1 24 -2 31"], [5, "840 24698 24 -2 23 -6 24 -5 31 0"], [5, "867 24698 3 20 -13 20 -14 12"], [5, "890 24693 7 19 1 24 16 15 24 -1 10 -16 -2 -23"], [5, "798 24628 20 13 5 8"], [5, "777 24696 22 -7 18 4 -8 23 11 22 0 15"], [5, "782 24765 22 -3 24 -1 23 6 23 7 24 7 24 3 24 -2 20 -6"], [5, "1020 24653 12 17 7 23 5 18"], [5, "1034 24653 22 -1 23 -5 24 -4 24 -3 18 8 -5 23 -9 11"], [5, "1047 24703 16 -6 24 -4 24 -3 24 -3 9 2"], [5, "1069 24600 14 15 0 24 1 25 1 24 1 24 1 24 0 24 1 19"], [5, "1264 24645 24 2 24 -2 24 -5 32 -2"], [5, "1305 24650 10 15 -2 24 -2 24 -7 21"], [5, "1225 24744 23 5 24 -2 24 -2 24 -2 24 -1 24 -1 24 0 16 8"], [5, "1494 24630 11 19 2 24 1 24 1 24 -4 13"], [5, "1504 24633 21 -1 24 -7 16 10 -1 25 0 24 1 24 -6 19"], [5, "1514 24661 23 -9 10 1"], [5, "1515 24683 22 -7 11 1"], [5, "1512 24713 23 -7 12 1"], [5, "1454 24742 23 2 24 -5 24 -4 24 -3 24 -4 24 -3 24 -1 11 5"], [5, "1525 24755 -17 13 -18 17 -11 7"], [5, "1559 24751 21 13 18 16 4 8"], [5, "1746 24603 -4 20 -17 18 -18 15 -8 6"], [5, "1739 24634 23 -5 18 3 -13 21 -17 18 -18 15 -22 11 -21 5"], [5, "1731 24644 21 11 20 14 20 14 22 8 24 -1 12 -1"], [5, "1713 24717 22 0 24 -5 24 -4 19 1"], [5, "1748 24687 10 20 0 24 0 24 -13 10 -17 -6"], [5, "1721 24735 -13 21 -6 10"], [5, "1788 24731 20 13 15 18"], [5, "1907 24709 23 3 24 -4 24 -3 24 -3 24 -3 24 -1 24 6"], [5, "2157 24607 7 20 -10 22 -10 22 -13 20 -14 19"], [5, "2160 24648 22 -8 10 -1"], [5, "2141 24683 23 -5 16 -4"], [5, "2137 24714 23 -5 24 -8"], [5, "2152 24687 10 19 1 24 4 20 20 -18"], [5, "2219 24643 24 -4 22 -8 10 16 -8 24"], [5, "2222 24668 24 -5 23 -7 24 -5 18 0"], [5, "2226 24690 24 -4 29 -6"], [5, "2232 24711 23 -7 28 -5"], [5, "2228 24730 22 -5 23 -6 26 -2"], [5, "2236 24605 13 16 0 24 2 24 2 24 2 24 2 24 1 15"], [5, "2184 24668 22 -8 -2 23 3 17 5 20 -7 23 -12 20 -7 7"], [5, "2192 24738 23 5 21 12 22 11 23 7 24 -3 16 -3"], [5, "2410 24599 -2 21 -15 19 -14 11"], [5, "2415 24624 24 -3 23 -5 25 -4"], [5, "2404 24648 8 20 5 29"], [5, "2414 24647 23 -2 24 -4 16 10 -7 23 -11 7"], [5, "2421 24673 23 -7 11 1"], [5, "2420 24689 22 -5 14 2"], [5, "2418 24695 -2 20 -16 18 -19 15 -21 12"], [5, "2425 24711 24 -3 22 2 -10 22 -15 19 -20 14 -22 8 -18 2"], [5, "2412 24725 20 13 17 16 19 15 23 7 31 2"], [5, "2607 24614 1 21 -17 24"], [5, "2613 24640 23 -4 31 -6"], [5, "2579 24674 23 -1 23 -5 24 -5 30 -3"], [5, "2600 24692 6 22 -1 30"], [5, "2612 24700 22 -7 23 -4 11 16 0 24 -21 -1"], [5, "2625 24595 11 15 1 24 0 25 -1 24 0 24 -1 24 -2 25 1 16"], [5, "2688 24644 8 21 -1 24 1 21"], [5, "2719 24597 11 17 -1 24 0 24 1 24 1 25 1 24 -4 19 -26 -10"], [5, "2849 24622 18 17 3 8"], [5, "2904 24608 4 22 -9 23 -9 23 -10 21 -13 21 -15 19 -16 17 -19 15 -7 5"], [5, "2828 24678 21 3 24 -4 24 -5 24 -4 23 -4 6 11 -3 24 -3 24 -4 23 -10 22 -19 0 -14 -9"], [5, "2888 24705 22 22"], [5, "3099 24583 22 16"], [5, "3052 24621 24 0 24 -3 24 -2 24 -2 23 0 8 4"], [5, "3082 24640 10 21 2 12"], [5, "3085 24641 23 -1 23 -1 -6 21"], [5, "3095 24669 23 -5 20 1"], [5, "3045 24692 9 20 -2 25 -3 27"], [5, "3060 24689 20 1 24 -3 24 -2 24 -2 24 0 6 19 -1 24 -3 24 -14 14 -20 -10"], [5, "3079 24709 10 21 3 16"], [5, "3087 24710 22 0 23 0 0 21"], [5, "3093 24739 22 -5 20 3"], [5, "3262 24622 21 13 5 8"], [5, "3249 24667 23 18"], [5, "3264 24776 -1 -21 10 -21 11 -22 7 -12"], [5, "3318 24632 24 0 24 -6 22 -3"], [5, "3321 24654 23 -2 24 -6 14 0"], [5, "3346 24597 10 17 0 24 -1 25 -3 7"], [5, "3294 24682 24 -1 24 -6 23 -4 24 -4 24 -2 11 3"], [5, "3323 24694 7 21 -1 24 -3 24 -2 17"], [5, "3337 24700 21 -4 24 -3 2 23 2 24 1 24 -6 22 -19 -8"], [5, "3332 24727 29 -5"], [5, "3331 24748 30 -4"], [5, "3502 24617 8 22 -1 24 -1 24 -1 25 -3 24 -3 24 0 11"], [5, "3516 24621 22 1 24 -4 24 -2 24 -3 18 7 0 21 0 24 0 24 1 24 1 24 -1 23 -1 21"], [5, "3552 24629 -3 21 -15 19 -12 10"], [5, "3553 24658 23 -6 4 13 -14 20 -18 16 -22 11 -11 2"], [5, "3546 24666 19 13 19 14 23 7 11 0"], [5, "3563 24703 16 12"], [5, "3553 24725 22 22"], [5, "3511 24768 15 -4 24 -1 24 -2 24 -1 19 3"], [5, "3734 24747 11 17 -8 18 -5 7"], [5, "3859 24639 22 2 24 -4 24 -3 24 -3 17 2"], [5, "3907 24605 7 19 -2 24 -6 20"], [5, "3877 24669 9 17 1 25 1 24 5 27"], [5, "3891 24673 23 0 23 -5 14 12 -1 24 0 24 -4 30"], [5, "3896 24703 21 -6 13 0"], [5, "3893 24722 22 -7 10 1"], [5, "3893 24743 22 -6 13 1"], [5, "3840 24766 23 4 24 -3 24 -2 24 -1 24 -1 24 -2 21 7"], [5, "4052 24654 24 -3 23 -8 9 0"], [5, "4080 24604 10 16 0 24 0 24 0 25 1 24 1 24 -12 9 -15 -8"], [5, "4042 24714 21 -8 18 -16 25 -18"], [5, "4141 24604 22 16"], [5, "4130 24638 24 -3 23 -6 16 -2"], [5, "4129 24650 9 12"], [5, "4167 24639 2 20 -8 15"], [5, "4118 24679 22 -2 24 -5 24 -4 9 1"], [5, "4143 24683 1 18 -9 23 16 10 22 9 21 12 8 8"], [5, "4169 24695 1 21 -11 21 -19 14 -26 7"], [5, "4103 24711 24 -1 24 -5 24 -4 24 -2 21 2"], [5, "4282 24653 17 19"], [5, "4342 24639 -10 25"], [5, "4268 24695 23 -3 23 -7 23 -7 9 0"], [5, "4308 24611 11 13 0 24 0 25 0 24 0 24 -2 24 -1 24 1 10"], [5, "4312 24694 -10 22 -14 20 -21 23"], [5, "4327 24702 12 13"], [5, "4376 24620 11 11 0 24 0 24 -3 32"], [5, "4390 24667 23 -6 14 -2"], [5, "4350 24716 9 19 5 28"], [5, "4363 24713 23 -1 24 -6 12 14 -11 20"], [5, "4372 24754 21 -1 32 -2"], [5, "4512 24632 8 21 -1 24 -3 24 -2 21"], [5, "4522 24633 23 -2 21 3 -2 24 0 24 -1 25 -1 10"], [5, "4532 24655 9 18 -2 25 -4 23 -9 22 -19 16 -12 5"], [5, "4550 24731 17 22"], [5, "4609 24607 10 15 -1 24 -2 25 -2 24 -4 13"], [5, "4626 24664 23 -6 17 -3"], [5, "4577 24712 9 20 4 24 2 12"], [5, "4590 24716 22 0 24 -6 9 17 -13 23"], [5, "4597 24764 21 -6 29 0"], [5, "4731 24617 24 0 23 -4 21 -2"], [5, "4753 24628 0 19 -15 19 15 5 23 -7 11 -1"], [5, "4780 24647 17 25"], [5, "4727 24703 24 0 24 -6 14 0"], [5, "4757 24675 7 20 1 24 -4 13"], [5, "4719 24744 22 2 23 -7 23 -8 17 -6"], [5, "4817 24641 8 19 1 24 0 28"], [5, "4848 24606 13 15 0 24 0 24 0 25 2 24 1 24 -3 23 -29 -15"], [5, "4954 24630 23 -2 24 -5 19 -1"], [5, "4961 24641 7 16 0 24 -1 24 -5 20"], [5, "4997 24631 5 7 -1 24 -1 24 0 24 -1 24 -1 24 0 12"], [5, "4972 24665 15 -4"], [5, "4971 24692 14 -4"], [5, "4941 24734 22 0 22 -9 25 -13"], [5, "5051 24611 -3 19 -20 19"], [5, "5019 24647 7 21 -2 24 11 10 14 -12"], [5, "5048 24652 9 18 -1 25 -7 23 -13 20 -17 16"], [5, "5083 24654 21 -4 11 13 -3 24 -13 14 -10 -6"], [5, "5068 24653 8 11 0 24 -1 24 0 25 -1 24 -1 31"], [5, "5211 24632 24 -1 23 -5 24 -6 15 -1"], [5, "5186 24692 22 0 24 -5 24 -5 24 -4 23 -4 25 3"], [5, "5238 24634 12 12 0 25 -2 24 -5 23 -12 21 -19 15 -22 11 -8 2"], [5, "5253 24684 12 21 15 19 16 18 17 16 24 5 18 3"], [5, "5422 24659 24 -1 23 -5 24 -7 23 -3"], [5, "5410 24688 12 19 5 19"], [5, "5427 24691 22 -8 12 12 -8 12"], [5, "5435 24723 22 -8 9 0"], [5, "5407 24757 21 0 22 -10 22 -11 8 -3"], [5, "5461 24613 17 14 4 24 6 23 8 23 9 23 11 22 15 19 18 15 16 -9 4 -22"], [5, "5523 24676 2 22 -10 22 -13 20 -18 17 -18 13"], [5, "5509 24614 25 17"], [5, "5654 24619 2 21 -12 21 -12 11"], [5, "5666 24639 23 -5 14 -2"], [5, "5668 24651 15 13"], [5, "5719 24606 2 20 -13 21 -5 6"], [5, "5727 24629 24 -4 22 -5"], [5, "5731 24646 21 15"], [5, "5731 24669 -22 1 -22 11 -26 8"], [5, "5656 24707 24 0 24 -5 23 -6 12 -1"], [5, "5638 24741 23 -2 24 -5 24 -5 24 -5 24 -3 17 3"], [5, "5686 24686 10 19 0 25 2 24 14 19 23 4 25 0 23 -4 10 -17 -1 -21"], [5, "811 24932 21 11 8 9"], [5, "779 25004 23 -5 22 -6 2 16 -2 24 -1 24 12 10 18 -14"], [5, "866 24965 23 -4 23 -7 9 17 -12 24"], [5, "879 25013 20 -10 26 -3"], [5, "864 24999 8 18 0 24 3 24 17 15 24 1 24 -3 19 -10 -1 -28"], [5, "1062 25085 -10 16 -19 1 -11 -16 8 -17 19 -3 12 21"], [12, "435 25423 24 10 25 10 25 10 22 11 0 26 -1 27 -2 26 -6 26 -13 24 -18 19 -22 16 -24 11 -27 4 -24 -11 -23 -14 -19 -19 -14 -23 -8 -26 -1 -27 0 -28 1 -27 13 -19 25 -10 25 -9 26 -10 11 -4"], [12, "389 25533 19 19 20 -8 20 -19 17 -16"], [13, "872 25384 33 20"], [13, "830 25426 -4 27 -3 20"], [13, "838 25432 27 -3 29 -6 29 -5 29 -3 -11 30"], [13, "853 25467 29 -5 32 -6"], [13, "832 25505 29 -2 29 -7 29 -7 26 -1"], [13, "867 25511 -3 24 -18 23 -24 17 -17 8"], [13, "898 25502 10 24 -1 29 14 24 29 4 30 -3 16 -16 0 -33"], [13, "1095 25421 29 -3 29 -6"], [13, "1081 25442 15 34"], [13, "1092 25441 27 -2 29 -5 -1 20"], [13, "1099 25476 27 -9 29 -1"], [13, "1110 25387 12 18 0 30 0 30 1 29 2 13"], [13, "1121 25471 -17 24 -31 21"], [13, "1138 25478 20 14"], [13, "1193 25388 3 25 -12 27 -12 17"], [13, "1192 25430 29 -6 25 -5"], [13, "1216 25433 1 26 -17 24 -27 13"], [13, "1179 25446 23 16 23 19 27 11 28 3"], [13, "1131 25521 29 0 29 -6 20 -2"], [13, "1163 25526 9 23 -3 33"], [13, "1177 25546 39 -8"], [13, "1117 25546 14 24 7 15"], [13, "1084 25595 29 0 29 -5 29 -4 30 -3 30 -2 22 5"], [13, "1418 25386 1 24 -18 24 -20 23 -19 15"], [13, "1424 25425 28 -8 30 -3 -6 22 -15 26 -20 22 -22 20 -25 16 -27 11 -13 3"], [13, "1414 25447 26 12 24 18 24 17 27 13 28 5 34 -5"], [13, "1385 25527 15 21 5 29 7 27"], [13, "1400 25531 28 -2 29 -5 29 -3 15 18 -5 29 -5 29 -12 0"], [13, "1419 25568 29 -5 28 -1"], [13, "1440 25529 8 27 -3 31"], [13, "1421 25600 26 -6 36 -4"], [13, "1652 25397 6 24 -15 26 -17 25 -19 23 -13 10"], [13, "1638 25468 5 29 0 30 -2 30 1 28"], [13, "1698 25423 3 26 -13 26 -23 27"], [13, "1720 25391 23 17 17 25 17 24 24 17 29 6 15 2"], [13, "1684 25509 26 -2 29 -7 28 -8 7 22 -4 30 -7 28 -21 10 -17 -11"], [13, "1712 25518 2 24 -15 26 -17 24 -11 8"], [13, "1977 25447 28 -2 28 -8 22 -3"], [13, "1965 25394 8 21 -3 29 -5 30 -2 29 25 -7 29 -7 29 -6 27 4 -3 30 -5 29 -8 29 -21 7 -18 -11"], [13, "1913 25540 29 0 29 -7 29 -6 30 -4 14 5"], [13, "2169 25466 -2 30 -3 15"], [13, "2207 25443 23 20"], [13, "2185 25389 15 19 3 30 1 30 1 29 1 30 0 29 0 30 2 12"], [13, "2242 25446 29 -2 28 -7 29 -8 22 -1"], [13, "2269 25385 12 20 -5 29 -6 30 -9 28 -12 27 -16 26 -14 12"], [13, "2272 25506 11 18"], [13, "2340 25481 -6 23 -11 11"], [13, "2297 25468 10 26 -3 29 -9 29 -19 22 -22 13"], [13, "2309 25526 15 24 21 21 25 14 20 2"], [13, "2506 25383 0 25 -17 25 -14 13"], [13, "2508 25412 30 -4 28 -8 29 -5"], [13, "2501 25435 12 24 8 34"], [13, "2513 25442 28 -4 29 -7 19 13 -7 29 -12 7"], [13, "2517 25467 27 -10 14 0"], [13, "2524 25491 27 -7 16 1"], [13, "2520 25502 -1 24 -19 24 -22 20 -23 14"], [13, "2530 25522 29 -5 26 2 -11 28 -17 24 -24 18 -27 11 -18 3"], [13, "2518 25532 25 14 22 19 25 16 28 7 38 0"], [5, "852 25777 24 1 24 -3 29 -2"], [5, "883 25741 2 21 -9 23 -10 22 1 14 24 -3 24 -3 13 2"], [5, "841 25854 24 0 25 -2 24 -2 24 1 8 2"], [5, "889 25798 6 17 -1 24 -2 24 -2 29"], [5, "815 25754 22 20"], [5, "791 25811 23 -5 14 9 -9 21 9 23 -1 10"], [5, "788 25879 23 -3 23 0 23 9 22 10 22 9 24 4 27 -4"], [5, "1022 25761 9 22 0 24 -1 24 -1 24 -3 25 -2 24 1 11"], [5, "1035 25765 22 1 24 -3 24 -2 24 -2 17 6 1 22 0 25 0 24 2 24 1 24 -1 22 0 20"], [5, "1078 25776 -3 21 -16 18 -11 10"], [5, "1076 25798 24 -6 3 14 -14 20 -18 15 -22 10 -10 1"], [5, "1070 25807 19 14 20 13 22 9 12 -1"], [5, "1083 25845 15 13"], [5, "1078 25864 21 23"], [5, "1033 25909 15 -4 24 -1 24 -1 24 -1 18 4"], [5, "1273 25765 11 18 0 25 -2 24 -4 24 -10 22 -16 18 -13 9"], [5, "1333 25751 8 19 -2 25 -4 10"], [5, "1292 25815 23 1 24 -4 22 -2"], [5, "1287 25855 23 -3 24 -5 18 5 -2 24 -1 24 3 30"], [5, "1457 25828 23 4 24 -2 24 -2 25 -1 24 -1 24 -1 25 8"], [5, "1715 25795 24 -1 24 -6 11 0"], [5, "1738 25749 10 18 -2 24 -6 30"], [5, "1685 25835 24 0 23 -5 24 -4 22 -1"], [5, "1737 25831 6 20 2 30"], [5, "1749 25857 24 -3"], [5, "1715 25845 -1 20 -13 20 -25 21"], [5, "1722 25868 18 15 20 13 21 11 22 10 24 2 24 -3 10 -2"], [5, "1796 25799 23 -3 13 10 -10 15"], [5, "1803 25830 22 -7 11 1"], [5, "1788 25821 5 22 3 24 22 7 24 -1 10 -18 1 -9"], [5, "1964 25744 0 20 -14 20 -16 17 -13 10"], [5, "1960 25776 23 -7 24 -2 -8 20 -13 20 -17 18 -18 15 -21 13 -25 8"], [5, "1953 25789 22 10 19 14 21 13 22 10 24 0 20 -2"], [5, "1934 25856 11 18 4 24 6 18"], [5, "1948 25855 24 -1 23 -5 24 -1 7 17 -3 24 -13 18"], [5, "1965 25883 24 -5 21 -1"], [5, "1977 25857 6 22 -3 23"], [5, "1963 25909 21 -5 27 -4"], [5, "2169 25765 4 20 -13 20 -14 20 -16 18 -8 6"], [5, "2159 25819 4 23 -1 24 -2 24 1 19"], [5, "2204 25782 1 21 -11 21 -18 20"], [5, "2219 25760 19 14 13 20 14 19 20 13 30 5"], [5, "2191 25851 22 -2 23 -6 21 -4 5 19 -3 24 -7 23 -19 1 -10 -6"], [5, "2213 25856 1 20 -12 21 -15 18 -7 6"], [5, "2389 25900 11 16 -8 18 -5 8"], [5, "2497 25810 -5 24 -4 10"], [5, "2525 25793 16 17"], [5, "2515 25754 10 17 -2 24 -3 24 -3 24 -3 24 -4 24 -2 24"], [5, "2550 25800 24 0 24 -4 23 -4 14 2"], [5, "2581 25754 7 18 -8 23 -8 22 -11 22 -13 20 -16 18 -8 4"], [5, "2570 25846 7 15"], [5, "2623 25832 -8 18 -9 7"], [5, "2592 25822 4 22 -6 23 -11 22 -19 15 -15 6"], [5, "2595 25866 11 21 14 19 22 11 9 2"], [5, "2749 25748 -1 21 -14 19 -12 9"], [5, "2757 25774 25 -3 23 -6 22 -3"], [5, "2743 25791 9 20 6 27"], [5, "2756 25791 23 -2 24 -5 14 13 -7 23 -9 3"], [5, "2760 25819 23 -7 10 1"], [5, "2764 25833 22 -5 12 2"], [5, "2758 25843 -1 20 -17 18 -18 15 -18 10"], [5, "2764 25857 24 -3 20 3 -10 22 -14 20 -21 12 -23 8 -12 1"], [5, "2758 25873 20 12 18 16 20 14 23 6 29 0"], [5, "2978 25814 22 -2 24 -7 22 -8 12 -1"], [5, "2957 25812 9 20 -1 24 -5 24 -11 21 -17 14"], [5, "2975 25856 23 -9 7 17 -5 23 -19 0"], [5, "3001 25746 13 19 2 24 5 23 8 23 10 23 13 20 16 18 20 13 11 -15 2 -17"], [5, "3061 25823 1 21 -11 22 -16 18 -18 14"], [5, "3041 25762 23 13"], [5, "3186 25748 22 16"], [5, "3165 25787 23 -2 24 -6 19 -3"], [5, "3168 25801 11 14"], [5, "3211 25791 -3 21 -7 9"], [5, "3136 25837 22 -2 23 -6 24 -6 21 -2"], [5, "3152 25860 23 -3 23 -7 31 -5"], [5, "3188 25831 8 18 1 24 0 25 -22 -4"], [5, "3164 25871 -8 31"], [5, "3203 25866 18 11"], [5, "3278 25763 -6 17 -21 13"], [5, "3237 25789 10 20 0 25 -3 24 -6 23 -15 27"], [5, "3251 25828 20 -7 24 -6 21 0"], [5, "3278 25827 10 11 1 24 0 24 1 25 0 24"], [5, "3412 25783 24 2 24 -3 24 -4 19 -1"], [5, "3407 25812 11 19 2 24 5 20"], [5, "3423 25818 19 1 24 -4 23 -3 10 17 -6 23 -5 22"], [5, "3436 25844 24 -3 19 -1"], [5, "3452 25816 6 20 -4 24"], [5, "3427 25873 23 -5 27 -5"], [5, "3382 25852 10 20 -1 24 9 15 24 -6 24 -4 24 -4 24 -1 14 -4"], [5, "3515 25843 8 18 -3 24 -3 24 -2 14"], [5, "3604 25835 24 -1 23 -7 24 -3"], [5, "3637 25762 11 14 -1 24 -1 24 -2 24 -1 24 -1 24 -4 24 0 19"], [5, "3638 25837 -7 22 -12 21 -14 20 -13 15"], [5, "3653 25851 17 14"], [5, "3752 25786 -22 5 -21 12 -7 6"], [5, "3682 25804 8 20 -2 24 -5 24 -7 23 -11 21 -11 13"], [5, "3698 25849 24 -6 23 -1 -5 23 -9 23 -14 19 -20 14 -16 5"], [5, "3692 25861 16 18 14 19 18 17 22 9 15 2"], [5, "3856 25905 11 16 -9 18 -5 7"], [5, "3969 25793 24 1 23 -5 24 -4 24 -4 24 -3 21 6"], [5, "4046 25791 2 19 -13 21 -15 19 -17 17 -19 15 -25 15"], [5, "4025 25818 11 20 2 24 0 24 0 24 2 21"], [5, "4059 25843 20 13 20 13 13 17"], [5, "4211 25766 24 0 24 -5 23 -5 11 -1"], [5, "4198 25786 11 19 4 12"], [5, "4210 25796 19 -7 24 -4 24 -4 23 2 -5 24"], [5, "4228 25774 11 20 4 11"], [5, "4260 25768 4 21 -5 12"], [5, "4213 25816 23 -5 24 -4 28 -7"], [5, "4208 25826 -6 20 -17 16"], [5, "4214 25848 -3 20 -17 18 -22 19"], [5, "4208 25880 2 24 1 32"], [5, "4247 25811 -5 20 -14 16"], [5, "4252 25828 23 -4 27 -6"], [5, "4245 25840 10 21 2 12"], [5, "4255 25841 21 -4 24 -3 1 21 -4 12"], [5, "4255 25859 30 -6"], [5, "4259 25869 24 -6 10 -2"], [5, "4262 25879 -9 20 -19 15 -8 4"], [5, "4263 25889 24 -6 4 15 -15 18 -21 11 -23 5"], [5, "4255 25895 21 11 20 13 23 6 21 -2"], [5, "4435 25756 18 19"], [5, "4502 25743 -2 18 -18 18"], [5, "4432 25791 24 0 24 -4 24 -5 10 0"], [5, "4438 25819 24 0 24 -4 27 -1"], [5, "4409 25854 24 0 24 -3 24 -3 24 -3 24 -2 15 5"], [5, "4464 25796 6 21 -3 24"], [5, "4415 25873 12 20 8 20"], [5, "4428 25869 21 2 24 -3 24 -4 24 0 6 20 -11 20"], [5, "4459 25877 3 22 4 11"], [5, "4485 25871 4 20 -7 16"], [5, "4392 25918 23 2 24 -3 24 -2 24 -2 25 -2 24 -1 27 4"], [5, "4657 25769 24 2 24 -3 24 -4 17 0"], [5, "4644 25767 8 20 -2 24 -4 24 -5 24 -10 22 -12 21 -9 10"], [5, "4710 25776 -14 17 -7 10"], [5, "4668 25808 12 19 8 30"], [5, "4680 25807 23 -2 24 -3 14 13 -5 23 -1 12"], [5, "4689 25834 23 -5 12 0"], [5, "4689 25849 24 -4 11 -2"], [5, "4707 25854 8 20 1 25 -11 15 -18 -8"], [5, "4672 25873 -10 22 -5 10"], [5, "4737 25872 20 13 11 16"], [5, "4890 25755 5 20 -12 21 -14 21 -15 18 -11 10"], [5, "4883 25808 2 24 -1 24 -1 24 -2 32"], [5, "4922 25786 1 21 -17 20"], [5, "4927 25808 24 -2 24 -5 20 -1"], [5, "4893 25852 24 1 24 -4 24 -2 24 -3 22 1 9 3"], [5, "4946 25754 13 15 -1 24 -1 24 0 25 0 24 0 24 0 25 0 19"], [5, "5118 25916 -10 17 -19 0 -10 -16 8 -17 19 -2 12 20"], [12, "331 26370 5 -26 12 -25 17 -20 23 -15 25 -8 27 -2 27 7 23 13 17 15"], [12, "533 26270 0 26 -3 24 -27 -1 -20 0"], [12, "530 26369 -5 27 -11 25 -18 21 -22 15 -26 9 -27 1 -26 -5 -24 -13 -17 -15"], [12, "329 26471 -1 -27 4 -23 26 1 19 0"], [13, "885 26209 -8 25 -22 19 -28 14"], [13, "885 26243 30 0 9 14 -21 21 -23 19 -25 16 -35 16"], [13, "853 26264 18 18"], [13, "914 26302 -22 17 -23 19 -34 18"], [13, "893 26325 30 -4 20 9 -17 24 -20 23 -22 19 -25 16 -27 12 -31 6"], [13, "851 26356 25 25"], [13, "1098 26256 20 23"], [13, "1073 26313 29 -4 32 -7"], [13, "1075 26336 12 26"], [13, "1122 26322 1 25 -13 29"], [13, "1062 26391 27 -3 26 -13 16 -8"], [13, "1192 26239 9 25 -6 30"], [13, "1158 26271 4 28 20 3 29 -7 15 -5"], [13, "1238 26259 2 26 -7 22"], [13, "1156 26336 30 -2 28 -8 12 -1"], [13, "1188 26346 -21 17"], [13, "1136 26370 7 28 1 26"], [13, "1144 26374 28 -4 29 -6 30 -4 20 13 -3 29 -12 22 -20 -10"], [13, "1164 26375 6 26 -1 14"], [13, "1194 26370 7 25 -2 27"], [13, "1360 26235 13 25 2 30 0 30 -1 30 -2 30 -2 35"], [13, "1379 26239 21 1 29 -7 29 -7 29 -6 17 13 2 29 3 30 3 30 2 29 3 30 -3 29 -28 -4 -11 -4"], [13, "1403 26277 29 -3 36 -7"], [13, "1404 26309 12 24 6 27"], [13, "1419 26316 27 -10 22 9 -10 23"], [13, "1429 26354 27 -9 18 2"], [13, "1716 26220 11 23 -2 30 -7 26"], [13, "1736 26256 29 -6 27 -2"], [13, "1667 26248 14 24 -2 29"], [13, "1619 26314 29 0 29 -6 30 -4 29 -3 30 -4 30 -3 26 0 12 4"], [13, "1717 26311 9 23 -2 29 -3 29"], [13, "1681 26330 -9 28 -10 20"], [13, "1773 26325 -2 26 -16 25 -19 23 -22 20 -25 15 -27 14 -23 8"], [13, "1946 26224 4 25 -16 25 -16 24 -20 23 -7 7"], [13, "1935 26288 3 29 -1 30 -2 29 -1 37"], [13, "1982 26232 12 25 6 27"], [13, "1995 26235 25 -2 29 -7 12 18 -14 20"], [13, "2000 26270 27 -2 30 -1"], [13, "1958 26316 30 -2 29 -6 29 -5 30 -5 21 4"], [13, "2019 26276 7 16 1 29 0 30 0 29 1 30 0 11"], [13, "2016 26318 -16 25 -20 22 -26 17"], [13, "2034 26318 17 24 20 22 28 11 19 2"], [13, "2167 26296 29 -4 28 -10 23 -5"], [13, "2209 26219 12 23 -3 30 -1 29 0 30 -1 30 0 29 -8 20 -28 -14"], [13, "2144 26370 25 -10 23 -19 24 -17 19 -14"], [13, "2291 26228 32 21"], [13, "2276 26282 24 -3 29 -8 16 14 -15 20"], [13, "2274 26327 26 -8 29 -7 19 1"], [13, "2262 26280 10 24 -2 30 -6 29 -8 28 -13 26 -13 17"], [5, "804 26600 10 21 1 24 0 24 -2 25 -2 24 -2 23"], [5, "819 26606 17 1 24 -5 24 -5 24 -4 10 15 1 24 2 24 2 24 2 24 1 25 -11 15 -23 -8"], [5, "835 26640 23 -1 28 -5"], [5, "832 26668 10 20 4 21"], [5, "846 26670 22 -7 17 9 -9 16"], [5, "853 26698 23 -6 13 2"], [5, "1087 26587 9 18 0 24 -4 20"], [5, "1107 26618 23 -5 21 -3"], [5, "1050 26616 12 19 0 23"], [5, "1013 26667 23 0 24 -6 24 -4 24 -4 24 -3 24 -4 26 3"], [5, "1093 26663 8 18 0 25 -1 22"], [5, "1064 26677 -6 23 -7 16"], [5, "1139 26671 -1 21 -12 21 -14 20 -18 16 -20 14 -21 12 -13 5"], [5, "1257 26612 20 14 4 8"], [5, "1253 26754 -1 -22 12 -21 12 -21 6 -11"], [5, "1292 26652 11 19 6 29"], [5, "1307 26653 18 0 24 -5 23 -5 20 4 -7 23 -8 7"], [5, "1312 26697 20 -6 24 -4 24 -3 10 2"], [5, "1333 26601 14 15 -2 24 0 24 0 24 0 24 0 24 0 25 -1 11"], [5, "1517 26591 23 9 7 8"], [5, "1479 26627 -4 22 -3 17"], [5, "1488 26630 23 0 24 -5 24 -4 24 -3 19 8 -16 18"], [5, "1514 26643 -5 19 -18 17"], [5, "1551 26642 24 21"], [5, "1477 26707 23 -1 24 -4 24 -3 24 -4 25 3"], [5, "1529 26671 8 21 -5 23 -10 22 -17 17 -30 12"], [5, "1542 26709 15 13 16 18 18 16 23 7 19 2"], [5, "1595 26669 21 19"], [5, "1702 26615 6 22 -1 24 -3 24 -4 24 0 18"], [5, "1714 26621 23 -4 10 14 -1 24 -2 24 -2 24 -3 28"], [5, "1711 26673 20 -4"], [5, "1706 26721 23 -5"], [5, "1759 26657 23 1 24 -3 24 -4 24 -3 12 3"], [5, "1816 26599 9 19 -2 24 -2 24 -1 24 -1 24 -1 24 -2 18 -18 0 -13 -6"], [5, "1761 26682 22 24"], [5, "1947 26602 3 20 -14 20 -14 19 -21 20"], [5, "1937 26656 3 24 -1 24 -3 24 -1 28"], [5, "1969 26613 10 21 4 22"], [5, "1982 26614 21 0 24 -4 8 17 -11 13"], [5, "1986 26643 22 -1 24 2"], [5, "1951 26679 24 -1 24 -3 24 -2 24 -3 15 5"], [5, "1997 26650 6 13 0 24 -1 25 0 24 0 31"], [5, "1999 26686 -14 20 -17 17 -20 11"], [5, "2011 26681 14 20 16 18 21 11 16 3"], [5, "2184 26587 -8 18 -19 16"], [5, "2144 26614 11 19 4 24 16 -2 11 -13"], [5, "2185 26626 15 18"], [5, "2208 26613 23 -2 24 -6 20 -2 -2 23 -6 23 -17 7 -8 -5"], [5, "2232 26614 1 20 -13 20 -20 21"], [5, "2156 26686 11 20 4 23 7 22"], [5, "2172 26689 23 0 24 -4 23 -5 21 5 -2 25 -3 23 -5 23"], [5, "2185 26716 24 -3 27 -1"], [5, "2206 26694 8 20 -2 21"], [5, "2186 26740 19 0 24 -3 20 0"], [5, "2383 26609 23 1 24 -3 24 -4 30 0"], [5, "2368 26644 8 21 1 24 -3 24 -1 19"], [5, "2380 26659 18 -6 24 -3 24 -3 24 -1 22 1 4 22 0 24 -1 24 -9 22 -29 -13"], [5, "2400 26613 7 21 -3 23 -9 23 -11 15"], [5, "2409 26674 17 18"], [5, "2443 26612 8 20 -3 24 -6 23 -10 22 -9 12"], [5, "2450 26673 16 15 8 13"], [5, "2611 26602 4 20 -12 21 -13 20 -16 18 -6 6"], [5, "2598 26661 5 23 0 24 -2 24 2 18"], [5, "2641 26622 2 21 -10 22 -17 19"], [5, "2658 26593 18 13 14 20 16 19 20 11 29 4"], [5, "2630 26690 22 -2 23 -7 21 -5 4 20 -2 24 -7 23 -27 -6"], [5, "2653 26693 2 20 -12 21 -20 24"], [5, "2837 26732 11 17 -8 18 -5 7"], [5, "2970 26580 3 20 -12 20 -15 20 -15 18 -18 17"], [5, "2962 26633 2 24 -2 24 -2 24 -4 24 0 16"], [5, "3026 26577 4 20 -10 22 -12 21 -18 22"], [5, "3013 26641 24 -6 23 -5 22 5 -19 23"], [5, "3027 26656 10 16 -1 24 -1 24 -2 24 -17 0 -12 -7"], [5, "3001 26683 -8 23 -6 13"], [5, "3061 26686 17 17 11 21"], [5, "3187 26601 3 16 -11 22 -9 11"], [5, "3156 26649 8 20 0 24 3 32"], [5, "3170 26650 23 -3 20 1 -1 24 -1 25 -6 23 0 9"], [5, "3170 26680 24 -3"], [5, "3171 26719 22 -7"], [5, "3258 26585 4 20 -11 22 -12 21 -15 18"], [5, "3245 26647 24 -4 23 -2 3 22 -1 24 -2 24 -7 23 -15 14 -21 -14"], [5, "3236 26676 20 22"], [5, "3414 26596 1 21 -13 20 -14 13"], [5, "3420 26621 23 -5 16 -2"], [5, "3427 26628 14 13"], [5, "3478 26585 1 21 -14 20 -8 8"], [5, "3482 26608 24 -3 24 -5"], [5, "3486 26623 20 16"], [5, "3488 26650 -22 0 -22 11 -29 8"], [5, "3408 26690 24 0 23 -5 24 -6 15 -1"], [5, "3382 26728 24 -2 24 -5 23 -4 24 -4 24 -3 22 2"], [5, "3437 26672 9 19 -3 24 1 24 11 20 24 5 24 0 24 -3 15 -14 0 -26"], [5, "3701 26598 22 18"], [5, "3665 26647 23 -2 24 -5 24 -4 24 -2 9 3"], [5, "3690 26650 7 20 -3 23 -11 22 -14 11"], [5, "3719 26646 7 15 -1 24 0 24 -3 21 -20 -5"], [5, "3677 26677 -13 27"], [5, "3732 26672 20 13 11 13"], [5, "3631 26608 22 20"], [5, "3604 26668 23 -7 14 9 -9 23 9 22 -3 10"], [5, "3600 26740 23 -4 23 -2 23 8 23 10 22 8 24 5 24 -2 12 -4"], [5, "3843 26618 23 1 24 -5 24 -5 24 -5 24 -4 30 5"], [5, "3922 26609 4 19 -13 21 -15 19 -16 18 -18 16 -20 14 -13 7"], [5, "3901 26637 12 20 2 24 1 24 0 24 2 28"], [5, "3941 26668 21 12 20 14 16 19"], [5, "4123 26601 3 20 -12 21 -15 20 -16 17 -20 15 -11 7"], [5, "4132 26621 15 18 17 16 19 16 21 10 27 5"], [5, "4103 26679 23 -1 32 -4"], [5, "4076 26711 23 -1 24 -4 24 -3 25 -2 21 4"], [5, "4133 26710 -16 16 -15 19 18 3 23 -6 24 -3"], [5, "4156 26723 18 16 12 21"], [5, "4306 26598 24 20"], [5, "4273 26659 24 -1 22 -8 1 18 -13 21 -14 20 -19 18"], [5, "4309 26691 4 23 -1 24 0 26"], [5, "4335 26670 -6 16"], [5, "4324 26691 16 13"], [5, "4363 26646 22 -3 23 -6 13 9 -6 9"], [5, "4350 26646 10 20 -1 25 -3 23 -10 22 -20 21"], [5, "4381 26594 10 16 0 25 0 24 -4 20"], [5, "4368 26685 24 -3 19 1 -6 23 -11 21 -18 16 -18 4"], [5, "4373 26695 18 14 16 19 17 17 23 6 11 1"], [5, "4500 26663 0 24 -2 15"], [5, "4531 26651 18 17"], [5, "4513 26607 12 17 2 24 1 24 1 24 1 24 0 24 2 24"], [5, "4581 26605 11 18 2 24 -3 21"], [5, "4558 26638 17 15"], [5, "4627 26617 -1 17 -15 16"], [5, "4569 26668 9 21 1 24 -2 24 -1 23"], [5, "4580 26670 23 -4 22 -1 4 23 4 24 4 24 -2 23 -25 -9"], [5, "4583 26699 30 -5"], [5, "4581 26719 23 -4 10 0"], [5, "4733 26651 -3 24 -4 15"], [5, "4764 26636 15 19"], [5, "4749 26592 10 18 -1 24 -2 24 -2 24 -2 24 -3 24 -1 25"], [5, "4822 26591 10 18 -2 24 -6 22"], [5, "4794 26623 15 16"], [5, "4865 26605 -3 18 -17 15"], [5, "4796 26658 7 21 -3 24 -5 24 -4 24"], [5, "4809 26660 23 -2 22 -1 2 24 0 24 1 24 -4 23 -25 -10"], [5, "4807 26688 31 -3"], [5, "4807 26713 23 -3 10 1"], [5, "5001 26604 17 18"], [5, "5064 26591 -4 19 -17 14"], [5, "4998 26634 24 1 24 -3 31 -3"], [5, "5000 26662 24 0 24 -3 24 1"], [5, "4972 26692 23 1 24 -2 24 -2 24 -2 24 0 9 4"], [5, "5030 26640 5 22 -5 21"], [5, "4978 26714 11 20 6 19"], [5, "4988 26715 21 2 24 -2 24 -3 23 4 -1 22 -10 13"], [5, "5019 26721 1 23 4 9"], [5, "5044 26716 3 20 -7 14"], [5, "4953 26758 24 3 24 -2 24 -1 24 0 25 -1 24 0 20 6"], [5, "5179 26647 24 -3 31 -6"], [5, "5211 26591 9 17 -2 25 -2 24 -1 24 0 24 -1 24 -10 13 -16 -8"], [5, "5162 26702 22 -6 20 -13 26 -15"], [5, "5274 26587 8 20 -6 24"], [5, "5282 26609 23 -5 11 0"], [5, "5243 26633 9 21 4 25"], [5, "5250 26636 22 -1 24 -4 14 11 -9 23 -3 11"], [5, "5257 26657 22 -6 15 0"], [5, "5257 26680 23 -5 13 0"], [5, "5227 26707 24 -1 24 -3 24 -2 25 -3 16 4"], [5, "5266 26680 9 12 -1 24 -1 24 -1 25"], [5, "5446 26760 -9 17 -20 1 -10 -16 8 -18 19 -2 12 21"], [12, "435 27097 -27 2 -26 8 -23 14 -19 19 -14 23 -9 26 -2 27 5 27 10 25 17 21 21 17 24 10 27 5 27 -2 26 -8 24 -14 20 -19 15 -23 9 -26 3 -27 -3 -27 -10 -25 -15 -21 -21 -17 -24 -12 -31 -6"], [12, "433 27158 -1 27 -1 26 -1 27 -1 19"], [12, "381 27202 27 1 28 2 27 1 19 1"], [13, "799 27130 29 -3 28 -9 16 -2"], [13, "836 27072 12 21 -1 29 -1 30 0 30 1 29 1 30 -14 13 -24 -12"], [13, "781 27204 24 -6 24 -18 24 -17 14 -11"], [13, "890 27082 13 24 5 22"], [13, "904 27089 27 -9 29 -2 -9 28"], [13, "912 27125 27 -8 25 0"], [13, "891 27150 10 27 -2 29 0 25"], [13, "898 27146 29 -2 28 -8 12 22 1 29 0 35"], [13, "920 27169 13 20 -1 30 -9 28 -23 18 -24 8"], [13, "948 27236 23 19 14 21"], [13, "1074 27157 29 -3 28 -8 15 0"], [13, "1105 27086 15 12 0 30 1 30 0 30 -5 22"], [13, "1070 27229 27 -4 27 -14 27 -14"], [13, "1153 27126 29 -2 29 -7 29 -4 34 1"], [13, "1212 27126 3 25 -14 26 -17 24 -19 22 -22 20 -18 13"], [13, "1188 27157 13 25 2 30 -1 30 0 29 4 19"], [13, "1232 27190 24 17 22 19 5 11"], [13, "1387 27102 29 2 30 -5 29 -5 24 -1"], [13, "1384 27140 13 23 3 30 6 24"], [13, "1402 27144 23 0 29 -6 29 -4 13 20 -8 28 -7 28"], [13, "1417 27178 29 -5 24 -1"], [13, "1435 27143 8 24 -6 30"], [13, "1411 27212 29 -6 33 -7"], [13, "1352 27190 13 25 -2 30 11 18 29 -8 29 -5 29 -5 30 -3 19 -5"], [13, "1512 27175 10 22 -4 29 -5 30 -2 17"], [13, "1613 27169 29 -3 29 -9 23 -3"], [13, "1650 27081 13 18 1 30 0 30 1 30 0 30 -1 30 0 39"], [13, "1651 27174 -7 27 -14 26 -16 25 -10 12"], [13, "1669 27185 21 16"], [13, "1779 27105 -27 8 -29 19"], [13, "1705 27125 10 25 -1 30 -4 29 -9 29 -20 32"], [13, "1722 27177 29 -7 25 2 -6 29 -11 28 -20 22 -32 14"], [13, "1716 27193 20 22 19 23 22 20 27 9 14 2"], [13, "1980 27062 26 21"], [13, "1929 27106 -4 28 -3 20"], [13, "1943 27125 27 -9 29 -4 30 -3 25 -2 1 21 -15 15"], [13, "1977 27140 5 23 -10 28 -10 28 22 11 27 13 25 16 22 19 8 10"], [13, "2011 27173 6 25 -10 28 -18 23 -26 15 -37 8"], [13, "1886 27197 29 3 29 -5 30 -5 29 -3 30 -3 29 -3 30 -2 21 7"], [13, "2249 27086 2 24 -15 25 -18 23 -21 21 -24 17 -11 7"], [13, "2268 27107 17 20 22 19 23 18 28 7 25 2"], [13, "2217 27186 29 -1 29 -6 24 -2"], [13, "2217 27230 30 0 28 -6 27 -3"], [13, "2251 27194 9 21 1 30 -4 20"], [13, "2190 27273 29 0 29 -4 30 -4 29 -2 30 0 10 4"], [13, "2498 27071 2 24 -15 26 -17 24 -19 23 -14 12"], [13, "2475 27143 4 29 -2 30 -3 29 -2 33"], [13, "2502 27137 5 24 -2 29 0 23"], [13, "2556 27057 1 25 -16 24 -20 18"], [13, "2557 27103 28 -8 20 6 -17 24 -20 22 -24 18 -26 13"], [13, "2538 27115 25 14 22 20 24 17 28 9 31 -2"], [13, "2579 27173 -22 18 -25 16"], [13, "2595 27198 -21 18 -23 19 -23 13"], [13, "2596 27219 -5 24 -22 20 -24 17 -31 13"], [13, "2784 27052 -2 25 -19 23 -16 13"], [13, "2790 27082 30 -2 29 -6 30 -3"], [13, "2771 27106 11 25 6 35"], [13, "2785 27111 29 -1 29 -5 21 14 -9 28 -13 8"], [13, "2793 27139 28 -7 14 1"], [13, "2795 27162 27 -5 17 3"], [13, "2786 27172 -3 25 -20 22 -23 18 -25 13"], [13, "2793 27195 29 -3 27 3 -13 27 -18 24 -25 16 -28 9 -21 2"], [13, "2786 27208 24 16 21 21 24 18 27 11 30 3 11 0"], [5, "789 27480 24 -1 23 -6 17 -2"], [5, "820 27422 10 17 -1 24 0 24 0 25 1 24 1 24 -11 11 -15 -7"], [5, "776 27539 19 -3 21 -12 21 -13 15 -9"], [5, "862 27482 24 -1 24 -4 24 -3 17 3"], [5, "895 27489 9 12 1 24 0 25 1 24 -9 14 -21 -11"], [5, "1029 27476 24 1 23 -6 24 -4 24 -5 24 -3 20 5"], [5, "1106 27469 1 19 -13 21 -15 19 -16 17 -19 15 -25 16"], [5, "1088 27492 11 21 1 24 0 25 -1 24 2 19"], [5, "1120 27521 21 12 19 14 11 15"], [5, "1285 27458 24 1 24 -4 24 -3 10 0"], [5, "1241 27515 23 3 24 -2 24 -2 24 -2 24 -1 25 -1 23 7"], [5, "1285 27478 9 20 -2 25 -5 23 -11 22 -22 19"], [5, "1333 27461 11 5 0 24 0 25 -1 24 0 24 -1 24 0 17"], [5, "1489 27445 5 16 -10 22 -11 15"], [5, "1460 27500 10 19 2 24 1 24 3 12"], [5, "1472 27504 23 -4 22 -3 1 24 0 24 -2 24 -2 17"], [5, "1475 27535 25 -5"], [5, "1481 27576 23 -9"], [5, "1562 27430 6 20 -9 22 -12 21 -17 24"], [5, "1554 27494 23 -5 24 -5 7 20 -1 24 0 25 -4 24 -9 22 -21 -4 -11 -8"], [5, "1540 27529 23 22"], [5, "1728 27470 24 1 24 -4 20 -1"], [5, "1755 27426 10 18 -1 24 -6 31"], [5, "1681 27510 24 0 23 -5 24 -4 24 -3 24 -2 24 -3 23 0 9 3"], [5, "1808 27441 2 21 -13 20 -15 19 -16 18 -17 16 -18 16 -19 15 -27 15"], [5, "1819 27530 -21 5 -22 9 -17 7"], [5, "1751 27523 5 22 -1 24 12 20 24 4 24 -3 13 -16 -1 -16"], [5, "1950 27465 24 1 24 -5 23 -4 17 -1"], [5, "1947 27496 12 18 4 24 6 18"], [5, "1963 27497 19 -1 23 -5 24 -3 8 19 -5 24 -2 17"], [5, "1975 27522 24 -5 18 -1"], [5, "1989 27501 8 19 -2 23"], [5, "1973 27552 23 -6 24 -6"], [5, "1926 27537 12 20 0 24 11 12 23 -6 24 -5 24 -4 24 -3 8 -4"], [5, "2056 27527 9 18 -1 24 -2 24 -1 11"], [5, "2127 27503 24 -2 23 -7 25 -4"], [5, "2157 27425 11 14 0 24 0 24 0 25 0 24 0 24 -2 24 1 22"], [5, "2165 27504 -6 22 -11 22 -13 20 -13 16"], [5, "2176 27516 17 13"], [5, "2274 27442 -22 5 -20 13 -7 6"], [5, "2209 27463 9 20 -1 25 -3 24 -6 23 -10 22 -11 14"], [5, "2222 27510 23 -6 23 -3 -3 24 -8 23 -14 20 -19 14 -16 5"], [5, "2220 27521 17 17 15 19 18 16 21 9 18 2"], [5, "2360 27469 23 2 24 -6 23 -4 24 -5 24 -3 24 -3 26 4"], [5, "2391 27499 10 20 5 25"], [5, "2401 27499 22 -3 20 4 -11 23"], [5, "2409 27531 22 -7 16 1"], [5, "2466 27459 10 12 1 24 1 25 0 24 0 24 -1 24 -21 -4 -9 -6"], [5, "2599 27482 10 18 -1 24 -3 24 15 1 18 -17 20 -19"], [5, "2650 27464 19 19"], [5, "2709 27457 6 21 -5 24 -8 23 -11 21 -17 18 -19 14 -20 9"], [5, "2703 27545 16 16 16 18 3 11"], [5, "2855 27440 11 19 7 29"], [5, "2870 27444 23 1 23 -5 22 4 -15 27"], [5, "2879 27483 20 -7 24 -3 15 2"], [5, "2832 27525 22 1 24 -4 24 -5 24 -5 15 4 -3 23 -6 24 -11 22 -20 0 -12 -8"], [5, "2888 27486 3 20 -8 22 -12 21 -16 19 -18 16 -19 13"], [5, "3055 27461 24 0 24 -4 24 -6 30 -4"], [5, "3097 27421 6 19 -8 23 -10 22 -12 21 -14 20 -17 18 -20 18"], [5, "3059 27509 9 22 -1 24 -2 24 1 21"], [5, "3098 27496 22 -1 23 -8 6 13 -14 15"], [5, "3122 27514 15 17 4 24 0 24 -9 22 -22 -11"], [5, "3083 27547 24 -2 24 -5 23 -3 24 -3 13 3"], [5, "3295 27438 3 20 -12 21 -13 20 -15 19 -9 8"], [5, "3276 27497 5 23 -1 25 -2 24 0 24"], [5, "3304 27492 5 19 -1 25 1 17"], [5, "3345 27428 1 21 -13 21 -14 14"], [5, "3341 27461 24 -7 14 6 -13 20 -16 18 -19 15 -17 9"], [5, "3329 27471 20 11 19 15 20 14 23 5 23 -2"], [5, "3363 27519 -17 16 -19 13"], [5, "3378 27533 -17 15 -17 17 -17 10"], [5, "3379 27552 -3 20 -17 17 -20 14 -22 10"], [5, "3531 27416 -1 21 -15 18 -13 10"], [5, "3537 27441 25 -1 23 -5 25 -2"], [5, "3527 27457 8 20 5 28"], [5, "3532 27462 23 -1 24 -4 16 12 -8 23 -10 5"], [5, "3541 27483 23 -5 11 1"], [5, "3540 27499 23 -3 12 2"], [5, "3535 27511 -2 20 -17 17 -19 15 -20 10"], [5, "3546 27529 24 -3 21 4 -10 22 -15 18 -21 13 -23 7 -15 1"], [5, "3533 27541 19 13 17 17 19 15 22 8 33 3"], [5, "3736 27446 24 -1 29 -5"], [5, "3722 27470 12 20 5 16"], [5, "3734 27477 23 -5 22 1 -9 18"], [5, "3744 27501 23 -7 16 0"], [5, "3714 27522 11 18 6 24 3 14"], [5, "3724 27524 23 -3 24 -4 23 2 -1 24 -4 24 -9 2"], [5, "3739 27548 24 -5 16 -2"], [5, "3750 27526 7 21 -3 17"], [5, "3738 27576 22 -7 22 -2"], [5, "3810 27472 8 21 0 24 1 24"], [5, "3841 27426 12 17 0 24 1 24 1 25 2 24 1 24 -2 21 -26 -11"], [5, "3941 27474 22 1 24 -5 24 -5 23 -5 30 -1"], [5, "3993 27420 12 14 1 24 1 25 0 24 0 24 0 25 -1 24 0 27"], [5, "3999 27477 -9 22 -13 20 -15 19 -17 18 -19 15 -8 5"], [5, "4011 27480 14 19 16 18 18 17 21 11 32 4"], [5, "3967 27559 24 -1 24 -4 25 -1"], [5, "4182 27571 11 16 -8 18 -5 8"], [5, "4318 27435 23 3 24 -3 24 -2 15 0"], [5, "4305 27431 7 21 -3 23 -5 24 -7 23 -10 21 -14 20 -7 7"], [5, "4365 27444 -14 17 -8 8"], [5, "4327 27468 10 21 7 28"], [5, "4338 27472 24 -1 23 -2 12 14 -7 23 0 9"], [5, "4344 27494 23 -4 11 1"], [5, "4347 27514 24 -4 11 -2"], [5, "4362 27512 7 21 0 24 -13 12 -15 -7"], [5, "4328 27534 -10 21 -6 9"], [5, "4391 27534 19 15 10 15"], [5, "4568 27428 24 20"], [5, "4525 27482 19 1 24 -5 24 -4 24 -4 25 0"], [5, "4587 27481 8 21 -7 23 -12 21 -19 16 -22 9 -26 4"], [5, "4538 27506 19 13 17 18 17 17 18 15 21 12 24 3 21 1"], [5, "4749 27436 5 20 -11 22 -12 21 -14 20 -10 11"], [5, "4750 27484 3 24 1 24 0 25 1 31"], [5, "4785 27464 2 21 -15 21"], [5, "4794 27484 24 -4 23 -7 20 -4"], [5, "4766 27530 23 -1 24 -6 24 -4 24 -5 22 -1 8 2"], [5, "4806 27427 14 14 0 24 1 24 1 25 2 24 2 24 1 25 1 17"], [5, "4962 27464 24 2 23 -5 24 -5 24 -4 24 -3 21 6"], [5, "5043 27458 1 20 -13 20 -16 18 -17 17 -19 15 -27 17"], [5, "5017 27486 10 21 1 24 -1 24 -1 24 1 20"], [5, "5052 27511 21 13 20 14 11 16"], [5, "5198 27468 24 -1 31 -5"], [5, "5170 27511 24 0 23 -5 24 -6 11 2"], [5, "5220 27511 -13 19 -12 21 13 5 22 -8 11 -3"], [5, "5235 27528 15 19 2 9"], [5, "5256 27502 23 -2 23 -6 23 -5 4 19 -3 24 -4 23 -9 23 -19 1 -13 -8"], [5, "5286 27435 9 19 -4 24 -4 24 -7 24 -8 22 -12 22 -15 19 -6 7"], [5, "5446 27588 -10 17 -19 1 -11 -16 8 -17 19 -3 13 21"], [12, "320 27963 27 1 27 1 27 1 27 2 28 1 27 2 27 2 37 2"], [12, "387 27969 1 -28 19 -10 26 1 27 0 26 2 0 27 -1 9"], [12, "359 27969 1 27 1 27 1 27 1 27 1 26 1 27 3 25 27 1 27 0 27 1 27 1 16 -14 3 -27 2 -27 3 -26 2 -27 3 -26 2 -27 1 -12"], [12, "407 28019 -2 27 -2 27 -2 33"], [12, "459 28025 -1 27 -1 26 -2 33"], [13, "825 27920 28 -4 0 19 1 26 -1 23 -16 -6"], [13, "809 27918 11 26 1 30 0 30 -1 30 -3 29 0 31"], [13, "901 27917 6 25 -14 26 -14 26 -17 24 -11 11"], [13, "888 27994 3 29 -1 29 -1 38"], [13, "910 27991 29 -2 29 -4 29 -4 17 5"], [13, "952 27912 13 21 -1 30 0 30 1 29 1 30 1 30 -15 9 -17 -10"], [13, "911 28012 20 22"], [13, "1115 27896 6 24 -13 27 -15 26 -18 23 -10 12"], [13, "1109 27962 4 29 1 29 0 30 1 36"], [13, "1153 27935 1 25 -18 25"], [13, "1165 27961 29 -4 28 -9 23 -4"], [13, "1128 28015 29 -3 29 -7 29 -5 29 -6 34 2"], [13, "1182 27893 18 17 0 30 1 29 2 30 2 29 2 29 2 30 1 17"], [13, "1393 27902 4 25 -15 25 -16 25 -19 24 -12 11"], [13, "1378 27972 3 29 -2 30 -2 30 -2 32"], [13, "1451 27946 28 -4 29 -8 15 14 -15 34"], [13, "1441 27974 23 -3 29 -6 29 -5 30 0"], [13, "1451 28002 29 -5 28 -6 17 0"], [13, "1453 28023 29 -3 29 -6"], [13, "1448 28047 28 -4 30 -5 22 1"], [13, "1477 27895 14 20 -3 30 -2 29 -1 30 -1 30 -1 38"], [13, "1398 27964 26 -6 -8 28 -8 27 17 12 -10 28 -16 25 -11 11"], [13, "1389 28048 28 7 25 15 27 14 27 11 30 1 30 -5"], [13, "1715 27888 28 21"], [13, "1675 27930 29 3 29 -4 29 -5 30 -2"], [13, "1658 27924 9 24 -4 30 -5 29 -10 28 -12 28 -18 24 -9 9"], [13, "1695 27972 30 -1 29 -6 27 2 -6 29 -11 17"], [13, "1678 27995 29 1 29 -5 30 -3 29 -3 32 4"], [13, "1694 28022 28 -1 30 -4 29 0"], [13, "1724 27940 11 9 -1 30 0 30 0 30 -1 29 -1 30 -13 6 -19 -7"], [13, "1678 28037 25 18"], [13, "1659 28092 26 -6 32 -21"], [13, "1804 28039 -23 10 -13 9"], [13, "1742 28040 17 23 22 21 25 15 30 3"], [13, "1898 27974 29 -4 29 -9 14 -1"], [13, "1932 27900 13 18 1 30 -1 30 0 30 -1 29 -1 30 -3 29 1 16"], [13, "1939 27977 -8 27 -15 26 -17 24 -12 16"], [13, "1949 28007 16 15"], [13, "2013 27911 4 25 -12 27 -15 25 -19 23"], [13, "2021 27936 16 22 20 21 27 11 21 3"], [13, "1992 28002 29 -4 23 -4"], [13, "1978 28032 22 23"], [13, "2003 28024 16 19"], [13, "2043 28010 3 25 -10 27 -8 12"], [13, "1970 28086 28 0 30 -5 29 -4 32 4"], [13, "2207 27940 29 2 30 -3 29 -4 29 -5 21 3"], [13, "2263 27879 12 21 0 30 -1 30 1 31"], [13, "2268 27938 -18 23 -21 21 -24 17 -23 9"], [13, "2285 27942 20 22 23 19 26 15 29 5 16 1"], [13, "2223 28012 14 25 9 37"], [13, "2240 28014 29 -2 29 -5 23 9 -7 29 -5 27"], [13, "2253 28040 27 -6 18 1"], [13, "2253 28069 29 -5 14 4"], [13, "2192 28096 29 3 29 -4 30 -1 30 -2 29 -1 36 7"], [5, "798 28276 20 13 5 7"], [5, "782 28322 22 17"], [5, "803 28428 -1 -20 10 -22 10 -22 5 -10"], [5, "848 28287 24 -1 24 -6 19 -3"], [5, "856 28310 24 -2 23 -6 12 -1"], [5, "874 28253 10 17 0 24 -4 30"], [5, "833 28339 24 -2 23 -6 24 -5 24 -4 30 1"], [5, "854 28351 7 21 0 24 -3 24 -2 14"], [5, "869 28350 21 -4 24 -3 1 24 2 24 2 24 -10 16 -14 -6"], [5, "868 28379 27 -5"], [5, "868 28401 29 -5"], [5, "1019 28296 24 -3 29 -6"], [5, "1024 28341 23 -5 24 -6"], [5, "1038 28300 8 14 1 24 2 25 -3 14"], [5, "1013 28394 21 -2 21 -12 28 -16"], [5, "1076 28278 13 18 4 24 8 30"], [5, "1089 28281 23 -3 24 -5 24 -1 4 20 -4 24 -4 28"], [5, "1105 28315 23 -5 18 -2"], [5, "1106 28348 21 -7 22 -4"], [5, "1112 28283 9 11 1 24 1 24 1 24 1 24 -3 14"], [5, "1095 28376 23 -1 24 -6 21 -2"], [5, "1061 28415 24 0 24 -4 24 -3 24 -3 24 -3 14 4"], [5, "1259 28287 22 18"], [5, "1236 28325 19 15"], [5, "1253 28432 -1 -22 11 -21 16 -28"], [5, "1299 28293 8 20 -7 23 -17 18"], [5, "1310 28293 21 -4 12 10 -2 24 15 15 29 -2"], [5, "1306 28359 23 -5 20 3 -7 23 -12 21 -20 13 -29 9"], [5, "1290 28374 19 12 18 17 18 15 21 12 24 2 16 1"], [5, "1489 28273 8 21 -2 24 -3 24 -7 24 -9 22 -15 22"], [5, "1504 28281 23 1 24 -4 24 -4 16 10 -1 24 0 24 0 24 -1 24 0 24 -16 8 -14 -6"], [5, "1512 28322 24 -2 27 -4"], [5, "1512 28351 24 0 24 -4 10 1"], [5, "1530 28279 10 7 -1 24 -1 25 -2 24 -1 24 -1 21"], [5, "1701 28284 24 1 24 -4 19 -1"], [5, "1725 28293 -2 19 -16 19 15 4 23 -6 11 0"], [5, "1750 28313 14 26"], [5, "1697 28372 24 0 24 -5 13 0"], [5, "1722 28342 6 20 -1 24 -5 11"], [5, "1680 28406 22 3 23 -7 23 -7 16 -6"], [5, "1784 28314 6 20 -1 24 -2 26"], [5, "1821 28278 11 16 -1 24 -2 24 -2 24 0 24 0 24 -9 18 -24 -15"], [5, "1935 28262 5 16 -10 23 -9 15"], [5, "1906 28319 10 19 3 24 2 24 3 12"], [5, "1920 28324 23 -5 22 -2 2 24 0 24 -1 24 -1 17"], [5, "1925 28352 25 -5"], [5, "1928 28393 23 -9"], [5, "2012 28246 7 19 -9 23 -11 21 -16 23"], [5, "2005 28313 23 -5 24 -5 7 20 0 24 0 25 -3 24 -9 22 -21 -6 -10 -6"], [5, "1994 28347 19 14 4 8"], [5, "2149 28274 8 22 -1 24 -2 24 -2 25 -4 24 -2 31"], [5, "2158 28277 22 1 24 -3 24 -2 24 -2 15 7 -1 24 -1 24 0 24 0 25 0 24 -3 22 1 13"], [5, "2196 28287 -4 21 -16 18 -11 9"], [5, "2201 28311 23 -5 2 14 -15 19 -19 15 -30 10"], [5, "2190 28323 18 14 20 14 22 8 10 -1"], [5, "2204 28356 14 12"], [5, "2198 28377 20 22"], [5, "2149 28414 16 -3 24 -1 24 -1 24 0 15 3"], [5, "2390 28277 11 18 0 25 -1 24 -5 23 -9 23 -15 19 -15 11"], [5, "2449 28256 9 19 -2 24 -4 11"], [5, "2408 28325 23 -1 24 -4 24 -3"], [5, "2403 28366 23 -4 23 -5 19 2 -1 24 -1 24 0 24 2 9"], [5, "2612 28408 10 16 -8 18 -5 7"], [5, "2746 28279 1 21 -19 24"], [5, "2751 28310 24 -2 24 -6 21 -2"], [5, "2772 28260 9 16 -1 25 -1 24 -4 13"], [5, "2716 28346 24 0 24 -4 24 -3 24 -3 24 -1 8 3"], [5, "2760 28351 -2 21 -14 20 -19 15 -19 8"], [5, "2786 28345 9 19 -2 24 4 24 19 12 24 1 24 -3 5 -22 0 -14"], [5, "2986 28323 24 -1 23 -6 26 -4"], [5, "2979 28361 23 -2 24 -5 24 -4 27 2"], [5, "2999 28299 9 20 1 24 -4 24 -12 20 -8 7"], [5, "3025 28273 11 17 1 24 1 24 1 24 0 24 1 18"], [5, "2942 28282 22 19"], [5, "2917 28346 23 -6 20 1 -7 22 9 22 0 13"], [5, "2921 28412 23 -4 23 -2 23 6 23 8 24 6 24 2 23 -5 9 -3"], [5, "3165 28290 11 21 2 24 0 24 2 24 3 15"], [5, "3175 28293 22 4 24 -1 24 -2 24 -3 22 -1 8 14 -4 24 -3 24 -4 24 -9 22 0 8"], [5, "3205 28323 8 21 3 18"], [5, "3220 28331 23 -5 15 10 -10 14"], [5, "3217 28361 23 -5 13 2"], [5, "3187 28393 15 -4 25 -2 24 -1 22 -1"], [5, "3386 28308 10 19 0 24 1 22 21 -12 8 -6"], [5, "3418 28270 11 13 0 24 0 24 0 24 0 25 -2 24 -1 32"], [5, "3476 28261 5 20 -9 23 -12 21 -8 11"], [5, "3464 28327 24 -4 23 -7 23 -4"], [5, "3493 28330 8 20 -4 24 -12 20 -19 14 -28 10"], [5, "3451 28346 18 14 16 19 16 18 18 15 24 6 21 3"], [5, "3624 28266 24 21"], [5, "3599 28327 23 -2 24 -7 20 -3"], [5, "3610 28352 11 22"], [5, "3648 28334 2 21 -11 28"], [5, "3596 28399 22 0 23 -8 26 -12"], [5, "3695 28268 12 10 0 24 1 24 0 25 -4 15"], [5, "3711 28322 22 -8 20 -3"], [5, "3670 28373 11 19 5 23 4 16"], [5, "3683 28372 23 0 24 -6 20 8 -7 23 -8 8"], [5, "3691 28417 21 0 24 -3 11 2"], [5, "3855 28416 11 16 -8 18 -5 7"], [5, "3965 28299 22 -7 2 17 1 22 10 21 -23 -2"], [5, "3954 28292 11 20 2 24 2 24 2 25 0 24 -2 24 1 11"], [5, "4036 28320 24 -1 24 -7 18 -3"], [5, "4061 28278 8 16 -5 24 -8 23 -19 26"], [5, "4058 28346 3 24 -1 24 -2 25"], [5, "4064 28346 21 -5 10 18 2 24 4 24 -13 8 -10 -4"], [5, "4062 28370 17 -5"], [5, "4065 28390 18 -4"], [5, "4005 28320 15 13"], [5, "3993 28375 23 -7 2 18 6 22 1 13"], [5, "3996 28422 24 1 23 7 22 7 24 7 23 -2 23 -6"], [5, "4173 28286 6 22 -2 25 -3 24 -4 24 -1 17"], [5, "4189 28294 23 -3 9 14 -2 24 -2 24 -2 24 -3 27"], [5, "4185 28341 20 -4"], [5, "4178 28392 23 -5"], [5, "4231 28324 22 2 24 -3 24 -3 24 -3 12 3"], [5, "4294 28267 8 19 -3 24 -1 24 -2 24 -1 24 -1 25 -3 17 -19 -1 -12 -5"], [5, "4240 28353 21 24"], [5, "4396 28335 24 -2 23 -7 12 -1"], [5, "4428 28279 9 19 -2 24 0 24 1 24 0 25 0 24 -10 10 -19 -10"], [5, "4381 28395 21 -6 20 -15 20 -13 10 -6"], [5, "4457 28341 24 -2 23 -9 21 -3"], [5, "4477 28275 9 20 1 24 4 24 5 24 9 22 12 21 16 19 17 -2 6 -31"], [5, "4522 28347 -5 21 -15 19 -20 14 -26 11"], [5, "4508 28290 24 18"], [5, "4623 28306 14 19 3 24 3 24 2 24 5 20"], [5, "4632 28309 22 3 24 -3 24 -3 24 -5 23 -4 13 8 -1 24 -2 24 -2 24 -6 23 -3 20"], [5, "4665 28339 10 20 4 21"], [5, "4682 28345 22 -7 18 7 -10 18"], [5, "4687 28376 22 -6 14 1"], [5, "4654 28407 15 -4 24 -3 24 -3 27 -3"], [5, "4894 28436 -10 17 -19 1 -11 -16 8 -18 19 -2 12 21"], [14, "281 22617 28 1 28 2 29 2 29 2 29 2 29 1 30 1 31 1 30 0 31 -1 30 -1 30 -2 31 -2 30 -2 29 -2 30 -1 29 -1 30 -1 29 0 30 0 30 0 30 1 31 -1 31 0 31 -1 32 -1 32 -2 32 -1 32 -2 32 -1 31 0 32 0 30 1 30 1 30 2 30 2 29 2 29 3 29 2 29 1 29 1 30 1 29 0 30 -1 30 0 30 0 31 -1 30 0 30 0 29 1 30 1 29 1 29 0 28 1 28 0 28 0 29 -2 28 -1 29 -2 29 -3 29 -2 30 -2 31 -2 31 -2 31 -1 31 0 32 0 31 1 32 1 31 1 31 1 30 1 30 0 31 0 30 0 29 0 30 0 30 0 31 0 30 0 31 1 31 2 32 2 31 2 32 2 31 3 31 1 30 1 31 1 29 0 30 -1 29 -2 28 -1 28 -2 28 -2 28 -1 29 -1 28 -1 29 0 29 0 30 0 29 0 30 0 31 0 30 -1 30 -1 30 -2 30 -2 30 -2 29 -1 30 -1 29 -1 29 0 29 1 29 1 30 2 30 2 31 3 31 2 31 1 31 2 32 1 32 0 33 0 31 0 32 0 31 -1 31 0 31 1 30 0 30 1 29 1 30 2 29 1 29 0 30 0 29 0 30 -2 30 -1 31 -2 30 -3 30 -2 31 -3 30 -1 30 -2 29 -1 29 0 29 1 28 0 29 1 28 1 28 0 28 1 28 0 29 -1 29 0 30 -1 30 0 30 0 31 0 31 1 32 1 31 2 31 2 31 3 31 2 30 2 30 2 30 1 30 0 30 0 30 -1 30 -1 31 -1 30 -2 31 -1 32 -1 31 -1 32 0 31 0 32 0 31 0 31 0 31 0 30 -1 30 -1 29 -2 29 -2 28 3 28 3 25 11 25 12 21 20 20 21 14 26 13 28 8 31 4 31 3 32 0 32 0 31 0 31 0 31 -1 30 -1 30 -1 30 -1 30 -1 30 -1 31 -1 30 -1 31 0 32 0 31 1 31 1 31 1 31 2 30 2 30 2 28 2 29 2 27 1 28 1 28 1 28 0 28 0 29 0 29 0 30 -1 30 0 31 -1 30 0 31 0 30 1 30 0 29 1 30 1 29 0 29 0 30 1 29 -1 31 0 31 -2 31 -1 32 -2 33 -2 32 -2 32 -2 32 -2 32 -1 31 -1 30 -1 30 0 30 0 29 0 28 1 29 1 29 1 30 1 29 1 30 0 31 1 30 0 30 0 30 -1 29 0 30 0 28 0 28 0 28 1 28 1 28 1 28 2 29 2 29 1 30 2 31 2 31 1 32 1 32 1 32 0 31 -1 31 0 31 -2 30 -1 31 -2 29 -1 30 -1 30 -2 31 0 30 -1 32 0 31 0 32 0 31 0 32 0 31 0 31 -1 30 0 29 -1 29 -1 28 -2 28 -1 28 -2 28 -1 28 -1 28 0 29 -1 30 0 30 1 30 1 30 2 30 2 30 1 30 2 30 2 29 2 29 1 29 1 29 0 29 0 30 0 31 0 31 0 31 0 32 0 33 0 32 0 33 1 32 0 31 1 31 1 30 1 30 1 29 0 30 0 29 0 29 -1 29 -2 30 -1 30 -2 31 -2 30 -2 31 -2 30 -2 30 -1 29 -1 29 -1 28 0 28 0 28 1 27 0 28 1 29 1 28 0 30 1 30 0 31 0 31 -1 31 0 32 -1 31 0 31 0 31 0 31 1 30 1 30 1 30 1 30 2 30 2 30 2 31 2 32 2 32 1 32 1 31 0 32 0 31 0 31 -1 30 -1 29 -2 29 -1 28 -1 28 -1 28 -1 28 0 29 0 29 0 29 -3 29 -5 30 -10 28 -14 27 -18 23 -22 21 -24 18 -28 12 -30 10 -31 3 -31 2 -32 -1 -31 -1 -31 0 -31 1 -30 1 -30 1 -29 2 -29 3 -29 2 -28 2 -28 2 -29 2 -28 0 -29 1 -29 0 -29 -1 -30 -1 -30 0 -30 0 -30 -1 -30 1 -30 0 -30 1 -29 0 -30 1 -29 0 -29 0 -28 -1 -29 -1 -29 -2 -30 -2 -29 -3 -30 -2 -31 -2 -31 -2 -31 -1 -32 -1 -32 1 -32 0 -32 1 -32 1 -31 2 -31 1 -31 0 -30 1 -30 0 -30 0 -30 0 -29 0 -30 0 -30 0 -30 1 -30 1 -30 2 -31 2 -30 2 -31 2 -30 2 -31 1 -30 1 -30 0 -29 -1 -29 -1 -28 -2 -29 -1 -28 -2 -28 -2 -28 -1 -28 -1 -28 -1 -29 0 -29 0 -30 0 -30 0 -31 0 -30 -1 -31 0 -31 -2 -31 -1 -31 -2 -31 -1 -30 -2 -30 0 -30 -1 -30 1 -29 1 -30 2 -30 2 -30 2 -31 2 -31 2 -31 2 -32 1 -32 1 -32 0 -31 0 -32 0 -31 -1 -31 0 -31 0 -30 0 -30 1 -29 1 -29 1 -28 1 -29 0 -28 1 -29 -1 -29 -1 -29 -1 -30 -2 -29 -2 -30 -3 -30 -2 -30 -2 -30 -2 -30 -1 -30 0 -29 0 -29 0 -29 1 -29 1 -28 1 -29 1 -29 0 -28 0 -30 0 -29 -1 -31 0 -30 0 -31 0 -32 0 -32 1 -32 2 -31 2 -32 2 -32 2 -31 3 -31 1 -30 2 -30 0 -30 0 -30 0 -30 -1 -30 -2 -30 -1 -30 -2 -30 -1 -31 -1 -31 -1 -30 0 -31 0 -31 0 -31 0 -30 0 -30 -1 -30 0 -29 -2 -29 -1 -28 -2 -28 -2 -28 -2 -28 -1 -28 -1 -29 0 -28 1 -29 1 -30 1 -29 2 -31 3 -30 2 -31 1 -30 2 -31 1 -31 0 -30 0 -30 0 -30 0 -29 0 -30 0 -30 0 -29 1 -30 1 -30 1 -31 2 -31 1 -31 0 -31 -1 -32 -5 -31 -7 -29 -15 -28 -17 -22 -23 -23 -24 -14 -29 -14 -29 -6 -31 -4 -30 0 -31 1 -29 1 -30 2 -29 1 -30 1 -29 0 -30 1 -30 0 -30 0 -31 0 -30 0 -31 0 -30 0 -30 0 -29 1 -29 1 -28 1 -28 2 -28 1 -28 2 -27 2 -29 1 -28 1 -30 1 -30 0 -30 0 -31 -1 -31 -1 -32 -2 -31 -1 -31 -2 -31 -2 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -30 0 -30 0 -32 0 -31 0 -32 0 -32 0 -32 -1 -32 0 -31 -1 -31 -2 -30 -1 -30 -1 -29 -1 -28 -1 -28 0 -28 0 -29 0 -28 1 -29 2 -29 2 -30 1 -30 2 -30 2 -30 2 -30 2 -30 1 -29 1 -29 0 -28 0 -29 0 -28 -1 -29 0 -29 0 -30 -1 -30 0 -31 0 -32 1 -32 0 -32 1 -33 1 -32 0 -32 1 -31 0 -31 0 -30 -1 -30 -1 -30 -2 -29 -1 -30 -2 -30 -2 -30 -2 -30 -2 -31 -2 -31 -1 -31 -1 -30 0 -31 0 -29 1 -30 0 -28 1 -28 1 -28 1 -28 1 -27 0 -28 0 -28 0 -29 0 -30 0 -30 0 -30 0 -31 0 -31 0 -31 1 -31 1 -30 1 -31 1 -30 2 -29 2 -30 2 -30 2 -30 1 -30 1 -31 1 -31 0 -32 -1 -32 0 -33 -2 -32 -1 -32 -1 -31 -2 -31 -1 -30 -1 -30 -1 -28 -1 -29 0 -28 0 -29 0 -28 0 -29 0 -29 0 -30 0 -30 -1 -30 -1 -30 -1 -30 -1 -30 -2 -29 -1 -29 -2 -28 -1 -29 -1 -28 0 -28 0 -29 1 -29 1 -30 2 -30 1 -31 2 -32 2 -32 2 -32 1 -32 1 -32 1 -31 1 -31 0 -31 0 -30 0 -30 0 -30 -1 -30 0 -30 0 -30 1 -30 0 -31 1 -31 1 -32 1 -31 1 -30 1 -31 0 -29 0 -30 0 -28 -1 -28 -1 -28 -2 -27 -2 -28 -2 -28 -2 -28 -2 -29 -2 -30 -1 -30 -1 -30 0 -31 -1 -31 5 -30 5 -30 14 -27 14 -27 20 -22 22 -20 25 -16 27 -13 29 -8 29 -5 29 -4 30 -3 29 -4 24 -3"], [9, "470 29349 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "279 29449 12 -28 11 -29 11 -28 11 -28 12 -28 11 -29 21 -18 28 -9 29 -10 29 -9 25 11 21 23 20 23 -10 29 -11 28 -11 28 -13 25 -29 7 -30 6 -29 7 -30 7 -29 6 -30 7 -19 5"], [15, "276 29445 22 -21 23 -21 23 -21 23 -20 28 -26"], [15, "411 29328 4 2"], [15, "468 29229 23 -21 23 9 22 22 15 24 -25 23"], [16, "720 29465 50 2 50 1 50 2 50 1 50 1 50 1 50 0 50 0 50 -1 50 -1 50 -2 50 -2 50 -2 50 -3 50 -2 50 -3 49 -3 50 -4 50 -4 50 -4 50 -3 50 -4 50 -3 50 -2 50 -2 50 -1 50 -2 50 -1 50 -1 50 -1 50 -1"], [3, "868 29173 35 31"], [3, "798 29283 38 -7 36 -12 2 26 -5 39 -5 39 13 19 38 -35"], [3, "927 29277 39 -4 38 -11 46 -9"], [3, "923 29323 39 -4 32 -5"], [3, "952 29334 0 38"], [3, "901 29399 36 -6 35 -18 19 -13"], [3, "978 29160 21 26 2 40 5 39 7 39 11 38 17 36 24 32 30 2 8 -42"], [3, "1038 29186 36 32"], [3, "1215 29193 34 31"], [3, "1145 29295 38 -7 36 -10 -1 32 -4 39 -4 39 24 1 26 -25"], [3, "1274 29289 39 -3 38 -11 40 -7"], [3, "1272 29341 39 -4 29 -2"], [3, "1299 29347 1 36"], [3, "1257 29408 37 -5 36 -18 14 -9"], [3, "1323 29187 22 28 2 39 7 39 8 39 13 37 18 35 25 30 25 -9 5 -33"], [3, "1370 29206 36 32"], [3, "1729 29173 -38 0 -36 19 -37 14 -22 5"], [3, "1599 29255 39 -2 38 -9 38 -12 15 0"], [3, "1528 29328 39 -1 39 -9 39 -7 39 -6 40 -6 39 -6 34 1 14 4"], [3, "1651 29200 19 31 6 39 4 39 4 39 0 39 -10 39 -30 4 -23 -11"], [3, "1948 29192 -1 37 -8 41"], [3, "1966 29204 38 -2 40 -8 39 -6 39 1 -4 28 -15 15"], [3, "2016 29281 37 -11 46 -9"], [3, "1994 29230 10 29 -5 40 -2 39 36 -10 38 -9 39 -5 25 18 -4 40 -5 39 -16 36 -44 -24"], [3, "1928 29402 39 -1 38 -9 39 -9 46 3"], [5, "331 29760 24 0 24 -5 23 -7 24 -6 13 -1"], [5, "378 29701 9 17 -8 23 -9 22 -11 22 -13 21 -15 19 -17 16 -19 14"], [5, "335 29794 10 21 1 25 -1 24 1 26"], [5, "375 29815 24 -1 23 -7 28 -5"], [5, "399 29772 11 15 1 25 0 24 -3 20"], [5, "363 29868 24 -1 24 -4 24 -4 24 -3 17 4"], [5, "534 29739 22 2 24 -5 24 -4 23 -4 24 -3 24 -3 26 7"], [5, "615 29738 8 20 1 24 1 25 1 24 0 24 1 24"], [5, "627 29770 20 11 22 18"], [5, "791 29743 23 0 24 -4 24 -4 22 -2"], [5, "824 29747 -2 19 -13 14"], [5, "763 29789 12 20 3 24 2 24 5 22"], [5, "775 29791 24 -1 23 -5 24 -4 24 -3 24 -3 15 15 -2 24 -3 24 -4 24 -4 18"], [5, "806 29792 8 16 1 24 4 32"], [5, "847 29784 7 20 0 24 -4 30"], [5, "822 29816 20 -5"], [5, "820 29838 20 -5"], [5, "787 29872 21 -5 24 -2 24 -3 26 -1"], [5, "1013 29730 4 16 -11 22 -10 15"], [5, "983 29779 9 20 2 24 1 24 3 12"], [5, "992 29784 23 -4 22 -2 1 24 -1 24 -3 24 -2 16"], [5, "997 29814 25 -4"], [5, "1003 29858 23 -9"], [5, "1087 29715 6 20 -10 22 -12 21 -17 22"], [5, "1075 29779 24 -4 24 -4 6 20 -1 25 -1 24 -5 24 -10 21 -21 -6 -9 -7"], [5, "1066 29813 22 23"], [5, "1201 29773 24 -2 24 -7 13 -1"], [5, "1235 29718 11 16 0 24 -1 24 -1 24 -1 24 -2 24 -2 24 0 9"], [5, "1240 29778 -5 24 -12 21 -15 19 -8 11"], [5, "1251 29796 16 20"], [5, "1289 29743 22 1 24 -4 26 -2"], [5, "1305 29774 24 -1 27 -4"], [5, "1302 29808 24 -3 24 -1"], [5, "1326 29779 5 20 -4 29"], [5, "1294 29836 23 -1 24 -3 24 1"], [5, "1275 29736 9 18 0 24 0 25 -1 24 -1 24 0 24 22 -6 25 -3 24 -1 26 4"], [5, "1458 29734 14 18 5 24 8 27"], [5, "1469 29735 21 2 24 -3 24 -3 23 2 2 21 -7 23 -7 27"], [5, "1490 29768 23 -4 24 -1"], [5, "1487 29797 19 0 24 -3 10 -1"], [5, "1504 29741 10 17 0 24 0 24 0 25 -4 30"], [5, "1479 29830 24 2 24 -4 28 -2"], [5, "1433 29868 24 2 24 -3 24 -3 24 -1 24 -2 25 -1 27 6"], [5, "1683 29735 -3 22 -6 24"], [5, "1695 29745 23 0 24 -3 24 -2 23 3 -6 17 -8 7"], [5, "1723 29792 23 -4 28 -4"], [5, "1708 29761 4 19 -5 23 -1 24 23 -6 24 -3 24 -1 11 15 -4 24 -5 23 -14 16 -22 -15"], [5, "1661 29859 23 0 24 -3 24 -4 27 4"], [5, "1928 29743 9 19 -1 24 -3 24 -6 23 -11 22 -16 18 -13 9"], [5, "1947 29750 21 -9 23 -5 -2 23 -3 23 -2 24 -2 24 3 24 17 15 24 2 24 -6 9 -19 2 -19"], [5, "2178 29733 1 21 -13 20 -15 19 -17 18 -19 15 -10 6"], [5, "2183 29753 13 17 17 17 18 16 22 8 22 3"], [5, "2173 29794 7 17 -1 25 -1 24 0 24 3 12"], [5, "2400 29713 27 17"], [5, "2359 29746 -4 22 -6 20"], [5, "2365 29758 22 -6 24 -5 23 -4 24 -4 18 8 -14 19"], [5, "2376 29780 23 -2 22 -8 15 9 -19 21"], [5, "2412 29803 11 21 4 24 -1 24 -11 14 -24 -12"], [5, "2335 29833 23 1 24 -5 24 -3 24 -4 24 -3 25 -3 19 5"], [5, "2581 29866 10 16 -8 18 -5 8"], [5, "2700 29746 23 1 24 -3 24 -4 20 -1"], [5, "2698 29776 12 19 4 24 5 20"], [5, "2711 29780 19 0 23 -4 24 -3 11 16 -5 23 -5 23"], [5, "2724 29804 24 -4 20 -1"], [5, "2740 29780 8 20 -3 25"], [5, "2722 29836 23 -5 27 -5"], [5, "2675 29815 12 20 -1 24 9 16 23 -6 24 -5 24 -4 24 -2 16 -4"], [5, "2809 29808 9 18 -2 24 -3 24 -1 14"], [5, "2973 29715 2 21 -12 21 -14 20 -15 18 -18 17 -17 11"], [5, "2984 29736 13 17 18 17 18 16 22 8 27 3"], [5, "2977 29782 7 17 0 24 -1 24 0 25 4 18"], [5, "3142 29721 9 21 0 24 1 24 -1 25 -1 21 -3 24 1 24"], [5, "3152 29719 21 2 24 -3 24 -4 24 -2 22 2 6 19 0 25 1 24 1 24 1 24 1 24 -2 31"], [5, "3176 29743 12 9"], [5, "3234 29727 -13 18"], [5, "3180 29765 24 -1 31 -5"], [5, "3160 29790 24 -2 23 -4 24 -4 22 2"], [5, "3202 29725 5 21 -4 23 -11 22 -16 18 -18 12"], [5, "3221 29784 19 14 27 10"], [5, "3195 29812 21 -7 3 19 -16 3"], [5, "3186 29805 2 23 9 20 24 1 17 -12 0 -13"], [5, "3154 29878 20 -5 24 -2 24 -2 24 -2 16 1"], [5, "3376 29861 11 16 -8 18 -5 7"], [5, "3501 29723 24 1 24 -1 24 -4 23 -4 15 0"], [5, "3506 29757 7 21 -1 25 -3 24 -6 23 -5 26"], [5, "3521 29755 20 0 24 -4 21 -1 8 15 -1 25 -1 24 -2 24 -2 24 -16 8 -12 -6"], [5, "3548 29724 7 16 -2 25 -2 24 -5 21"], [5, "3529 29786 23 -1 22 -3"], [5, "3455 29819 23 4 24 -3 25 -2 24 -2 24 -1 24 -2 25 0 14 7"], [5, "3764 29712 10 16 0 24 -4 21"], [5, "3781 29750 22 -6 16 0"], [5, "3740 29778 11 19 5 26"], [5, "3749 29779 23 0 23 -5 18 9 -11 20"], [5, "3760 29819 20 -5 25 -3 15 2"], [5, "3728 29833 -9 22 -9 15"], [5, "3750 29836 12 24"], [5, "3783 29833 14 26"], [5, "3819 29828 18 16 15 23"], [5, "3920 29777 23 -5 28 -8"], [5, "3942 29717 10 18 1 25 1 24 2 24 1 24 1 24 -11 10 -14 -8"], [5, "3913 29837 19 -11 17 -17 19 -18"], [5, "3986 29713 20 15"], [5, "3971 29752 24 -4 27 -7"], [5, "4000 29760 -14 18 12 4 15 -4"], [5, "4010 29761 12 15"], [5, "3978 29799 7 22 -1 24 -2 26"], [5, "3987 29798 22 -5 6 20 3 24 1 25 -17 3"], [5, "3988 29823 17 -4"], [5, "3986 29843 18 -4"], [5, "4042 29719 7 20 -7 23 -15 29"], [5, "4038 29779 23 -7 19 -5"], [5, "4051 29781 7 20 -3 24 -11 21 -16 14"], [5, "4025 29802 17 17 14 19 18 17 23 6 8 2"], [5, "4172 29712 4 19 -10 22 -13 21 -14 20 -13 12"], [5, "4170 29755 23 -8 9 -1"], [5, "4157 29782 23 -5 18 -4"], [5, "4145 29810 24 -3 22 -8 11 -1"], [5, "4167 29786 9 20 0 24 3 20 26 -18"], [5, "4233 29711 11 18 1 24 -3 19"], [5, "4210 29743 15 13"], [5, "4271 29723 -2 17 -13 14"], [5, "4220 29776 9 20 0 24 -1 24 -3 26"], [5, "4231 29773 23 -3 21 2 1 24 3 24 3 24 -7 19 -17 -9"], [5, "4230 29803 31 -6"], [5, "4231 29829 22 -3 12 -1"], [5, "4392 29714 21 19"], [5, "4350 29783 23 -5 22 -6 1 16 -3 24 -3 24 10 8 21 -20"], [5, "4424 29781 24 -2 23 -7 27 -5"], [5, "4424 29811 24 -3 19 -3"], [5, "4440 29814 1 23"], [5, "4411 29850 22 -4 22 -11 10 -7"], [5, "4454 29709 13 16 1 24 4 24 5 24 7 23 11 22 15 19 17 -2 4 -23"], [5, "4491 29724 22 20"], [5, "4633 29719 20 19"], [5, "4592 29782 23 -4 22 -7 -2 22 -4 24 -3 24 16 -4 14 -12"], [5, "4664 29779 24 -2 24 -6 23 -4"], [5, "4660 29806 23 -1 17 -2"], [5, "4678 29812 0 22"], [5, "4649 29849 23 -3 21 -11 8 -5"], [5, "4695 29713 12 17 1 24 3 24 4 24 8 23 11 22 16 17 12 -14 2 -13"], [5, "4726 29728 20 20"], [5, "4863 29873 -10 17 -19 1 -11 -16 8 -17 19 -3 12 21"], [8, "460 30102 30 0 30 0 30 0 30 0 30 0"], [8, "700 30102 30 0 30 0 30 0 30 0 30 0"], [8, "940 30102 30 0 30 0 30 0 30 0 30 0"], [8, "1180 30102 30 0 30 0 30 0 30 0 30 0"], [8, "1420 30102 30 0 30 0 30 0 30 0 30 0"], [8, "1660 30102 30 0 30 0 30 0 30 0 30 0"], [8, "1900 30102 30 0 30 0 30 0 30 0 30 0"], [8, "2140 30102 30 0 30 0 30 0 30 0 30 0"], [8, "2380 30102 30 0 30 0 30 0 30 0 30 0"], [8, "2620 30102 30 0 30 0 30 0 30 0 30 0"], [8, "2860 30102 30 0 30 0 30 0 30 0 30 0"], [8, "3100 30102 30 0 30 0 30 0 30 0 30 0"], [8, "3340 30102 30 0 30 0 30 0 30 0 30 0"], [8, "3580 30102 30 0 30 0 30 0 30 0 30 0"], [8, "3820 30102 30 0 30 0 30 0 30 0 30 0"], [8, "4060 30102 30 0 30 0 30 0 30 0 30 0"], [8, "4300 30102 30 0 30 0 30 0 30 0 30 0"], [8, "4540 30102 30 0 30 0 30 0 30 0 30 0"], [8, "4780 30102 30 0 30 0 30 0 30 0 30 0"], [8, "5020 30102 30 0 30 0 30 0 30 0 30 0"], [8, "5260 30102 30 0 30 0 30 0 30 0 30 0"], [8, "5500 30102 30 0 30 0 30 0 30 0 30 0"], [8, "5740 30102 30 5 28 7 27 14 23 19 21 21"], [8, "5900 30282 0 30 0 30 0 30 0 30 0 30"], [8, "5900 30522 0 30 0 30 0 30 0 30 0 30"], [8, "5900 30762 0 30 0 30 0 30 0 30 0 30"], [8, "5900 31002 0 30 0 30 0 30 0 30 0 30"], [8, "5900 31242 0 30 0 30 0 30 0 30 0 30"], [8, "5900 31482 0 30 0 30 0 30 0 30 0 30"], [8, "5900 31722 0 30 0 30 0 30 0 30 0 30"], [8, "5900 31962 0 30 0 30 -2 30 -4 29 -11 28"], [8, "5799 32189 -29 8 -29 5 -30 0 -30 0 -30 0"], [8, "5561 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5321 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "5081 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4841 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4601 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4361 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "4121 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3881 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3641 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3401 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "3161 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2921 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2681 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2441 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "2201 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1961 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1721 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1481 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1241 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "1001 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "761 32202 -30 0 -30 0 -30 0 -30 0 -30 0"], [8, "521 32202 -30 0 -30 0 -30 -5 -29 -7 -27 -14"], [8, "306 32082 -4 -29 -2 -30 0 -30 0 -30 0 -30"], [8, "300 31843 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 31603 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 31363 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 31123 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 30883 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 30643 0 -30 0 -30 0 -30 0 -30 0 -30"], [8, "300 30403 0 -30 0 -30 0 -30 0 -30 1 -30"], [8, "351 30147 23 -19 27 -13 28 -8 30 -5 30 -1"], [14, "285 28930 32 1 31 0 31 0 30 0 30 -1 29 0 30 1 29 0 29 2 29 1 29 2 30 2 30 3 30 1 30 2 30 1 30 0 31 -1 30 -1 29 -1 30 -2 29 -2 28 -1 29 -2 28 -1 28 0 28 -1 28 0 29 0 29 0 29 0 30 0 31 -1 30 -1 32 -2 31 -2 31 -1 32 -1 31 -1 31 -1 31 1 30 1 31 1 30 2 30 3 30 2 30 2 30 2 30 1 31 1 31 0 31 0 31 -1 32 0 31 0 32 0 31 0 31 1 30 1 30 1 29 1 29 0 29 1 28 0 28 -1 28 -2 29 -2 28 -2 29 -2 29 -3 29 -2 30 -2 30 -1 30 0 31 0 30 0 30 1 30 1 29 1 30 0 29 1 29 0 29 0 29 -1 29 0 30 0 30 0 30 0 31 1 31 2 32 1 32 3 32 2 32 2 32 2 31 1 32 1 31 0 30 0 30 -1 30 -1 30 -2 29 -2 30 -1 29 -1 30 -1 29 0 30 0 31 0 30 0 30 0 31 0 30 -1 30 -1 30 -2 30 -2 29 -2 29 -1 28 -2 28 -1 28 0 28 0 28 1 29 2 28 2 30 2 29 2 30 2 30 1 31 1 31 1 31 0 32 0 31 0 30 0 31 0 31 0 30 1 30 1 30 1 29 1 30 2 30 0 31 1 31 0 31 -1 31 -2 31 -2 32 -2 32 -3 31 -2 32 -2 31 -1 31 -1 30 -1 30 0 29 1 29 0 29 1 28 0 28 1 29 0 28 -1 29 0 29 -1 30 -1 29 0 30 0 30 1 30 1 31 1 29 3 30 2 30 2 29 3 29 1 28 2 29 1 29 0 29 -1 29 -1 30 -1 30 -1 30 -1 31 -1 32 -1 31 0 32 0 32 5 31 4 29 13 28 14 24 19 22 20 16 24 13 25 8 26 4 28 2 28 -1 28 0 29 0 30 0 31 1 31 0 31 1 32 1 32 1 32 0 31 0 31 0 31 -1 30 -1 30 -1 30 -2 30 -2 30 -2 31 -2 30 -2 31 -1 32 -2 31 0 32 -1 31 0 31 1 31 0 29 1 29 1 29 1 28 1 28 0 27 0 28 0 28 0 29 0 29 -1 30 0 30 0 30 1 31 0 30 1 30 1 30 2 30 2 29 2 29 2 29 1 29 2 30 1 30 1 31 0 31 -1 32 0 32 -1 32 -2 33 -1 32 -2 32 -1 31 -1 31 -1 30 0 29 0 30 -1 29 1 29 0 29 0 29 0 30 -1 30 -1 30 -1 31 -1 30 -1 30 -2 30 -1 29 -2 29 -1 28 -1 28 0 27 0 28 1 28 1 29 1 29 2 30 2 30 2 31 1 31 2 32 1 31 1 32 0 31 1 31 0 30 -1 31 0 30 0 29 0 30 0 31 1 30 0 31 1 32 1 32 1 31 -3 32 -4 31 -12 28 -14 27 -20 22 -22 20 -26 15 -29 11 -30 6 -32 3 -32 0 -32 -1 -31 -2 -32 0 -31 -1 -30 0 -31 1 -29 0 -30 0 -30 0 -29 -1 -29 -1 -30 -1 -30 -1 -30 -1 -30 -1 -30 0 -31 0 -30 0 -31 2 -30 2 -30 2 -29 2 -30 3 -28 2 -29 1 -28 2 -28 0 -28 0 -28 0 -28 -1 -29 0 -29 -1 -29 0 -30 -1 -31 1 -30 0 -31 1 -32 0 -31 0 -31 1 -31 -1 -30 -1 -31 -1 -30 -2 -30 -3 -30 -2 -29 -2 -30 -2 -31 -2 -30 -1 -31 0 -31 0 -31 1 -31 1 -32 2 -32 1 -32 1 -31 1 -31 1 -31 0 -30 0 -30 0 -29 -1 -29 1 -29 0 -28 1 -29 1 -28 2 -29 2 -29 2 -29 2 -29 2 -30 1 -30 0 -30 0 -30 -1 -30 -2 -30 -1 -30 -2 -29 -2 -29 -2 -29 -1 -29 -1 -29 -1 -28 0 -29 0 -29 0 -30 0 -30 0 -30 0 -31 -1 -32 -1 -31 -2 -32 -1 -32 -2 -32 -1 -32 0 -31 0 -31 1 -31 1 -31 2 -30 2 -30 2 -29 3 -30 2 -30 1 -29 1 -30 1 -31 0 -30 0 -31 -1 -30 0 -31 -1 -31 0 -30 1 -31 0 -29 1 -30 1 -29 0 -28 1 -29 0 -28 -1 -27 -1 -28 -1 -29 -2 -28 -3 -29 -2 -29 -3 -30 -2 -30 -1 -30 -1 -31 0 -30 0 -31 1 -31 1 -31 1 -30 1 -30 1 -30 0 -30 0 -30 0 -30 0 -29 0 -30 0 -31 0 -30 1 -31 1 -31 1 -32 2 -32 2 -32 3 -32 2 -31 1 -32 1 -31 1 -31 -1 -30 0 -30 -2 -29 -1 -29 -2 -29 -2 -28 -1 -29 -1 -29 -1 -29 0 -29 0 -29 0 -30 0 -30 0 -30 0 -30 -1 -30 -2 -30 -1 -30 -2 -29 -2 -29 -1 -29 -1 -28 -1 -29 0 -28 1 -29 2 -29 1 -29 3 -29 2 -30 2 -31 2 -31 1 -31 -2 -31 -4 -31 -9 -28 -14 -26 -16 -23 -22 -20 -23 -15 -26 -12 -27 -5 -28 -4 -29 0 -29 0 -29 0 -29 0 -30 0 -31 -1 -31 0 -32 -1 -32 -1 -32 -1 -33 -1 -32 -1 -32 0 -31 -1 -31 1 -30 0 -30 2 -29 1 -29 2 -30 2 -29 2 -30 2 -30 2 -30 1 -30 1 -31 1 -30 0 -30 0 -30 0 -29 -1 -29 0 -28 -1 -28 0 -28 -1 -27 0 -28 1 -29 0 -29 1 -29 0 -30 1 -31 0 -31 0 -32 -1 -31 0 -32 -2 -31 -1 -30 -2 -31 -2 -30 -2 -29 -2 -30 -2 -30 -1 -31 -1 -31 -1 -31 0 -31 1 -32 0 -32 1 -32 1 -32 1 -31 1 -30 1 -30 1 -29 0 -29 0 -28 0 -28 0 -28 0 -28 0 -29 0 -29 0 -29 1 -30 1 -30 1 -30 2 -30 2 -30 1 -30 2 -29 2 -29 1 -29 1 -28 0 -29 0 -29 -1 -29 -1 -30 -1 -31 -2 -31 -1 -32 -2 -32 -1 -33 -1 -32 -1 -32 -1 -32 0 -31 0 -31 0 -30 0 -29 0 -30 0 -29 0 -30 -1 -30 -1 -30 -1 -30 1 -31 3 -30 8 -29 12 -27 16 -25 20 -21 23 -19 27 -12 28 -10 31 -2 31 -2 32 1 32 0 32 0 8 0"], [17, "470 33077 -24 32 -33 22 -39 -6 -36 -18 -18 -35 -6 -39 9 -39 26 -29 34 -21 39 -9 38 10 35 19 29 28 12 37 -3 40 -7 39 -7 39"], [15, "418 33180 -24 -20 -23 -22 -21 -22 -21 -23 -17 -25 -14 -28 -5 -30 8 -29 20 -22 28 -12 29 7 22 21 15 5 17 -24 26 -14 29 6 24 18 13 27 -1 30 -10 30 -15 27 -18 25 -19 25 -21 23 -26 28"], [18, "720 33193 50 1 50 1 50 1 50 1 50 1 50 1 50 0 50 -1 50 -1 50 -1 50 -2 50 -2 50 -3 50 -2 50 -3 50 -3 49 -4 50 -3 50 -4 50 -3 50 -4 50 -4 50 -4 33 -3"], [19, "787 32955 39 -1 38 -10 38 -4"], [19, "806 32968 15 29 2 40 1 39 -5 32"], [19, "874 32949 13 34 1 39 2 40 1 39 2 40 2 51"], [19, "838 33019 29 -10"], [19, "837 33058 33 -9"], [19, "783 33125 35 0 37 -15 37 -16 17 -8"], [19, "927 32941 29 34"], [19, "1007 32919 -3 30 -25 33"], [19, "923 33012 39 -2 38 -11 27 -2"], [19, "910 33076 39 -2 38 -9 39 -8 39 3"], [19, "960 33024 16 31 -4 40 -14 36 -26 30 -17 10"], [19, "982 33078 19 34 25 31 31 20 33 9"], [19, "1355 32917 -37 -1 -36 17 -38 11 -24 4"], [19, "1283 32937 -1 31 -29 27 13 15 46 -5"], [19, "1336 32972 -11 32 -30 25 -31 24 -16 27 39 -9 39 -8 27 -1"], [19, "1343 33037 31 38"], [19, "1292 33076 15 27 0 40 -7 37 -39 -17"], [19, "1230 33112 -19 35 -14 22"], [19, "1361 33103 33 22 20 28"], [19, "1648 32962 -35 9 -33 20 -15 5"], [19, "1558 33035 29 0 39 -10 39 -9 38 -9 42 -3"], [19, "1602 32986 15 22 0 40 1 40 -1 39 -17 17 -20 -12"], [19, "1538 33100 33 1 36 -15 37 -15 23 -10"], [19, "1666 32902 15 33 2 39 7 39 10 39 15 36 20 35 26 29 32 10 8 -48"], [19, "1740 33035 -7 35 -27 29 -34 19 -20 7"], [19, "1715 32937 41 26"], [20, "325 33508 25 1 26 -4 26 -3 27 -3 26 -2 34 5"], [20, "394 33463 3 23 -7 25 -11 24 -15 22 -17 20 -20 17 -19 12"], [20, "380 33539 2 26 -2 27 -4 26 -5 27"], [20, "382 33539 26 -2 24 0 4 23 1 27 1 27 1 26 -18 6 -11 -6"], [20, "386 33577 25 -6 10 1"], [20, "387 33606 25 -6 13 2"], [20, "567 33514 26 -2 26 -5 24 -3"], [20, "611 33459 9 21 -1 26 -2 27 -3 26 -3 35"], [20, "606 33520 -11 22 -17 21 -22 21"], [20, "622 33532 18 18"], [20, "654 33489 7 21 -1 26 -1 26 0 23"], [20, "669 33490 23 -4 22 3 -1 26 0 26 -1 26 -2 14"], [20, "663 33525 29 -6"], [20, "661 33552 31 -5"], [20, "662 33580 24 -5 12 -4"], [20, "586 33607 -7 25 -10 21"], [20, "607 33609 10 24 20 17 26 7 26 1 15 -14 -10 -28"], [20, "644 33598 20 20"], [20, "706 33593 23 14 7 12"], [20, "819 33493 26 22"], [20, "799 33538 20 18"], [20, "808 33649 1 -24 12 -24 12 -23 5 -9"], [20, "862 33531 26 -1 26 -7 27 -5"], [20, "891 33477 11 17 -1 26 -1 26 -5 21"], [20, "843 33585 26 -2 26 -6 26 -5 26 -4 24 2"], [20, "904 33587 -17 17 -15 21 2 14 25 -7 33 -6"], [20, "924 33601 16 20 14 28"], [20, "1076 33630 12 17 -9 20 -5 8"], [20, "1247 33487 10 21 5 26 2 11"], [20, "1256 33491 23 -1 26 -4 23 8 -7 25 -6 25"], [20, "1273 33517 27 -4 12 1"], [20, "1268 33542 26 -5 17 -2"], [20, "1242 33563 7 24 2 31"], [20, "1248 33566 25 -1 26 -4 26 -3 17 14 -3 26 -4 26 -25 -7"], [20, "1281 33489 7 21 0 26 -1 27 -4 23"], [20, "1261 33598 25 -1 25 -6"], [20, "1305 33573 13 22"], [20, "1207 33481 23 23"], [20, "1173 33548 26 -4 19 6 -10 24 10 24 -4 17"], [20, "1179 33620 24 0 26 1 25 10 24 11 25 8 25 6 27 -3 11 -3"], [20, "1440 33501 26 0 26 -5 18 -2"], [20, "1467 33507 -1 20 -15 21 20 1 32 -7"], [20, "1497 33525 17 27"], [20, "1441 33589 25 -2 26 -6 12 0"], [20, "1471 33559 8 22 1 26 -3 11"], [20, "1429 33627 24 2 25 -8 25 -10 14 -5"], [20, "1529 33521 8 21 1 27 1 26"], [20, "1565 33486 14 17 0 26 0 27 1 26 2 26 2 26 -13 12 -21 -12"], [20, "1744 33461 12 20 1 26 -3 25"], [20, "1762 33497 26 -2 20 -3"], [20, "1672 33546 26 0 26 -5 26 -4 27 -3 26 -3 26 -3 20 5"], [20, "1748 33546 8 18 1 27 0 26 2 26 3 10"], [20, "1774 33565 24 11 11 13"], [20, "1920 33511 26 -2 26 -6 12 -1"], [20, "1916 33538 6 24 12 9 25 -9 13 -7"], [20, "1978 33519 4 23 -4 22"], [20, "1946 33455 10 18 -1 26 -2 26 -2 27 -4 26 -3 26 21 -6 19 -13"], [20, "1999 33482 26 -1 26 -5 26 -3 23 3"], [20, "2030 33484 1 22 -6 9"], [20, "2002 33511 7 24 -2 26 -5 26 -1 14"], [20, "2019 33520 26 -3 25 -4 6 22 -1 27 0 26 -3 21"], [20, "2032 33533 10 19 -4 26 -7 25 -12 24 -20 16 -28 9"], [20, "2049 33613 20 18 14 24"], [20, "2183 33512 26 -1 26 -6 25 -7 28 -4"], [20, "2174 33544 12 21 5 21"], [20, "2187 33546 25 -9 14 12 -10 14"], [20, "2194 33583 24 -9 11 1"], [20, "2163 33617 23 0 24 -11 24 -11 11 -5"], [20, "2225 33454 19 15 3 26 6 26 8 25 9 25 11 23 16 22 19 18 19 -5 6 -29"], [20, "2298 33529 2 23 -10 25 -15 22 -18 18 -22 16"], [20, "2280 33459 28 19"], [20, "2456 33512 27 0 25 -5 18 -1"], [20, "2483 33465 11 20 -2 26 -6 30"], [20, "2407 33549 25 0 26 -3 27 -4 26 -3 26 -2 27 -2 23 4"], [20, "2541 33485 -1 23 -16 21 -18 20 -19 18 -20 17 -21 16 -22 15 -26 13"], [20, "2465 33575 6 24 -2 26 -2 23"], [20, "2479 33582 25 -8 23 2 0 26 -1 27 -16 11"], [20, "2476 33611 32 -5"], [20, "2471 33636 25 -6 15 1"], [20, "2716 33467 -3 24 -3 24 -4 24 -3 23 -3 24 -3 24 -3 24 -2 11"], [20, "2716 33467 25 0 24 -1 23 1 24 5 15 17 2 24 -11 21 -20 12 -17 6"], [20, "2704 33553 24 -1 24 0 24 0 23 5 15 18 3 23 -7 23 -17 16 -22 8 -24 1 -24 0 -31 -1"], [20, "2861 33527 -3 24 -3 24 -2 24 -1 24 12 20 23 4 23 -5 19 -15 16 -15"], [20, "2953 33527 -3 24 -2 24 -3 23 -2 24 -2 23"], [20, "3096 33522 -3 24 -3 24 -2 24 -3 24 -3 24 -4 24 -12 20 -20 13 -23 3 -24 -10"], [20, "3093 33548 -17 -18 -22 -8 -23 2 -21 13 -15 18 -9 23 0 24 9 22 18 15 24 4 23 -6 23 -20"], [20, "3181 33618 11 18 -8 20 -6 8"], [20, "317 33861 25 -3 24 0 -8 25 -10 24 -16 21 -23 13 -16 4"], [20, "314 33885 19 18 19 18 17 26"], [20, "403 33811 5 22 -11 24 -18 27"], [20, "400 33855 25 -8 26 -5 13 13 -12 15"], [20, "408 33873 6 22 -7 26 -12 23 -18 19 -24 13"], [20, "419 33916 12 24 16 21 18 19 27 8"], [20, "656 33795 -5 21 -19 14"], [20, "619 33828 10 22 1 26 10 16 23 -19"], [20, "683 33838 23 -10 15 10 -1 26 -8 25 -22 -7"], [20, "665 33833 9 12 2 26 1 27 1 26 2 26"], [20, "575 33801 24 19"], [20, "552 33876 26 -4 20 4 -8 25 11 24 -2 10"], [20, "559 33944 25 -3 26 -2 25 8 25 9 25 9 26 4 26 -3 14 -4"], [20, "826 33835 5 23 -2 23 25 -7 26 -7 25 -5 26 -3 17 3"], [20, "873 33794 12 21 -5 26 -9 25 -10 24 -14 23 -16 20 -19 18 -20 14"], [20, "858 33903 26 -6 23 -3 -2 25 -12 23 -18 19 -24 10 -31 6"], [20, "856 33918 21 14 19 18 20 17 23 14 26 2 18 2"], [20, "913 33811 27 22"], [20, "1043 33864 14 20 5 26 8 35"], [20, "1059 33867 23 -2 26 -7 25 -3 7 19 -3 26 -3 26 -7 8"], [20, "1072 33902 26 -6 18 -1"], [20, "1082 33800 13 16 1 27 1 26 2 26 -3 33"], [20, "1075 33938 23 -8 26 -8"], [20, "1167 33824 23 -6 15 10 -11 25 11 18 18 20 0 25 -25 -3 -10 -3"], [20, "1149 33828 11 9 1 26 1 26 1 27 1 26 0 27 1 19"], [20, "1320 33796 7 22 -12 23 -12 23 -16 22 -12 14"], [20, "1317 33858 3 26 2 26 0 27 -1 26 2 10"], [20, "1357 33833 2 22 -18 24"], [20, "1369 33859 26 -4 25 -8 24 -4"], [20, "1335 33907 26 -2 25 -6 26 -5 26 -4 24 -3 13 3"], [20, "1386 33795 16 15 0 26 0 26 2 26 2 27 1 26 2 26 2 25"], [20, "1577 33836 3 22 -12 23 -12 12"], [20, "1584 33864 26 -3 26 -7 31 -5"], [20, "1609 33808 12 16 2 26 0 27 -4 22"], [20, "1524 33918 26 -1 26 -6 26 -5 26 -4 26 -4 26 -4 23 -1 9 3"], [20, "1577 33935 13 20 9 34"], [20, "1591 33936 22 -2 26 -6 23 6 -12 30"], [20, "1603 33978 21 -1 26 -5 19 0"], [20, "1812 33798 25 20"], [20, "1767 33869 26 -5 24 -7 2 17 -2 27 -2 26 15 2 22 -21"], [20, "1934 33807 -25 5 -21 15 -9 6"], [20, "1862 33830 11 20 0 27 -2 26 -8 25 -15 22 -16 14"], [20, "1878 33863 25 -1 25 -6 30 -5"], [20, "1906 33872 10 13 0 27 0 26 0 26 -1 31"], [20, "1892 33902 25 8 25 9 9 12"], [20, "2095 33846 -24 5 -23 14 -13 7"], [20, "2029 33899 19 -1 26 -6 25 -7 26 -7 25 -6 14 1"], [20, "2063 33860 10 13 1 27 1 26 1 27 -2 25 -26 -12"], [20, "2010 33943 21 1 24 -11 24 -11 23 -10"], [20, "2098 33804 12 21 2 26 4 26 7 26 10 24 13 24 15 21 20 17 17 -8 3 -26"], [20, "2156 33897 -3 23 -16 21 -22 14 -20 9"], [20, "2141 33823 24 11 6 7"], [20, "2301 33874 3 10"], [20, "2301 33980 2 10"], [10, "323 34303 30 1 31 0 31 1 30 0 30 1 31 0 30 0 30 0 10 21 -1 29 -1 30 0 30 -1 30 0 31 -6 24 -30 0 -30 0 -30 0 -29 0 -30 1 -30 0 -30 0 -30 0 -4 -27 1 -31 0 -30 0 -31 1 -30 0 -31 0 -18"], [10, "325 34332 24 17 25 17 24 18 25 17 26 16 26 -16 25 -16 26 -17 26 -17 25 -17"], [3, "803 34351 5 33 5 34 5 34 6 34 5 33"], [3, "898 34352 -13 31 -13 31 -13 31 -14 32 -13 31 -4 11"], [3, "897 34352 5 33 6 34 5 33 5 34 5 33"], [3, "995 34351 -14 31 -13 31 -14 31 -13 32 -14 31 -4 11"], [3, "1046 34347 -4 34 -5 33 -4 34 -1 34 16 28 33 6 34 -7 26 -21 23 -21"], [3, "1178 34346 -4 34 -4 34 -4 34 -4 34 -3 33"], [3, "1224 34415 34 0 34 1 35 1 34 -1 15 -17 -12 -32 -26 -21 -33 -3 -32 12 -26 21 -17 29 -8 33 4 33 20 27 30 14 34 -1 30 -17 21 -19"], [3, "1426 34346 -3 34 -3 34 -3 33 -4 34 -3 33"], [3, "1422 34395 24 -23 28 -21 33 -5 33 7 14 30 -1 34 -4 34 -4 33 -3 31"], [3, "1629 34265 -4 34 -5 34 -4 34 -5 33 -5 34 -5 34 -4 34 -2 16"], [3, "1611 34397 25 -23 27 -20 33 -6 33 7 14 30 -3 35 -4 33 -6 34 -4 32"], [3, "1943 34341 -4 34 -4 34 -4 34 -4 34 -3 32"], [3, "1940 34379 -23 -25 -31 -13 -34 4 -28 17 -22 26 -12 32 1 33 13 31 26 22 34 5 32 -9 34 -29"], [3, "2060 34349 -30 15 -24 23 -14 31 -3 34 9 33 24 24 32 9 33 -5 28 -19 21 -27 12 -32 -2 -34 -15 -31 -27 -21 -43 -2"], [3, "2384 34353 -16 -29 -32 -8 -33 6 -26 21 -14 31 -5 33 11 32 31 12 34 -3 26 -21 7 -13"], [3, "2317 34318 -25 23 -15 30 -6 33 9 33 11 13"], [3, "2387 34318 -8 33 -7 33 -8 32 9 28 33 6 27 -21 16 -30 6 -33 -6 -33 -13 -31 -23 -24 -31 -14 -33 -8 -34 4 -32 11 -29 16 -24 25 -16 30 -12 31 -1 34 8 33 15 31 26 22 31 13 34 6 33 -5 32 -12 28 -20"], [3, "2401 34319 -8 33 -7 33 -8 33 9 32"], [3, "2521 34267 -4 34 -3 34 -4 34 -4 34 -3 34 -4 34 -4 34 -1 15"], [3, "2506 34400 25 -24 27 -20 34 -6 33 7 14 29 -2 34 -3 33 -4 34 -4 31"], [3, "2762 34350 -30 15 -25 23 -14 31 -3 34 9 32 23 25 32 9 33 -5 28 -19 20 -26 12 -32 -3 -33 -14 -30 -27 -21 -43 -2"], [3, "2958 34263 -4 34 -5 34 -4 34 -5 33 -4 34 -4 34 2 33 29 17 22 -1"], [3, "2912 34347 34 0 34 0 16 0"], [3, "3060 34342 -4 34 -5 33 -4 34 -4 34 -5 32"], [3, "3055 34390 25 -23 27 -20 33 -6 33 7 14 30 -3 34 -4 34 -5 33 -4 32"], [3, "3185 34391 25 -23 28 -20 33 -6 33 7 14 29 -2 34 -4 33 -5 34 -4 31"], [3, "3515 34345 -4 34 -3 34 -3 33 -3 34 -3 33"], [3, "3512 34382 -23 -26 -31 -12 -34 3 -29 18 -21 26 -12 32 2 34 13 30 27 22 33 5 32 -9 33 -29"], [3, "3589 34266 23 1 -24 -1"], [3, "3589 34348 -5 34 -4 34 -5 33 -5 34 -4 33"], [3, "3657 34264 -4 34 -3 34 -3 33 -4 34 -3 34 -4 34 -3 33 -2 15"], [3, "3707 34460 -5 23 5 -23"], [3, "3922 34380 -23 -25 -31 -11 -34 3 -29 18 -21 26 -12 32 1 34 13 30 26 22 34 5 32 -9 33 -28"], [3, "4043 34344 -30 15 -25 24 -14 30 -4 34 9 33 23 24 32 10 34 -5 28 -19 21 -26 12 -32 -1 -34 -14 -30 -27 -21 -42 -2"], [3, "4194 34351 -5 34 -5 33 -4 33 -5 34 -5 33"], [3, "4186 34399 25 -23 27 -21 33 -6 33 7 14 30 -2 33 -4 34 -5 33 -4 32"], [3, "4319 34399 25 -23 27 -20 33 -6 33 7 14 30 -3 34 -5 33 -5 34 -5 31"], [15, "764 34602 51 -1 50 -2 50 -2 49 -1 50 -1 49 0 50 1 51 1 50 0 51 -1 50 -1 49 -1 49 0 47 1 48 2 48 3 48 4 49 3 50 2 51 0 51 0 51 0 51 0 51 0 50 1 50 1 50 1 50 0 51 -1 51 -3 52 -2 52 -3 52 -1 51 -1 51 1 49 1 49 2 48 1 48 0 49 0 48 -1 50 0 50 1 50 2 50 2 50 2 49 1 48 0 49 -1 48 -3 50 -3 49 -2 51 -2 52 -1 52 -1 53 0 52 -1 51 -2 51 -2 50 -3 50 -2 49 -1 50 0 50 2 51 2 51 2 50 1 51 0 49 0 49 -2 48 -1 48 0 47 0 48 0 28 1"], [5, "330 34881 22 -3 -1 16 2 22 -5 14 -10 -4"], [5, "321 34880 9 21 0 24 0 24 -1 24 -3 23 1 21"], [5, "391 34880 3 20 -11 21 -12 20 -14 19 -6 6"], [5, "379 34939 3 24 -2 24 -1 28"], [5, "394 34938 23 -1 24 -4 24 -2 10 3"], [5, "432 34874 10 18 -2 24 1 24 0 24 1 24 0 24 -17 0 -8 -6"], [5, "400 34955 16 18"], [5, "592 34872 10 12 0 23 -1 24 0 24 -1 24 -5 23"], [5, "612 34940 23 -6 25 -4"], [5, "527 35011 23 3 24 -3 24 -3 24 -2 24 -2 24 -2 19 7"], [5, "770 34868 24 17"], [5, "727 34935 22 -4 23 -9 4 14 -3 24 -2 23 15 -1 16 -13"], [5, "815 34877 6 21 -6 23 -15 15"], [5, "826 34881 23 -4 9 12 -2 24 19 10 22 -1"], [5, "822 34946 23 -4 17 6 -7 23 -12 21 -20 13 -25 8"], [5, "810 34957 19 14 16 18 17 16 23 7 23 3"], [5, "1007 34860 0 20 -14 19 -17 17 -10 8"], [5, "1005 34888 23 -6 24 -1 -10 21 -13 20 -16 18 -19 14 -21 12 -19 4"], [5, "1002 34904 21 11 19 14 20 13 21 10 24 1 19 -2"], [5, "980 34970 11 18 5 24 5 17"], [5, "994 34969 23 -1 24 -4 23 0 6 18 -4 24 -11 13"], [5, "1009 34993 24 -3 20 -1"], [5, "1024 34971 7 22 -2 22"], [5, "1005 35021 21 -4 26 -2"], [5, "1179 34876 24 -2 23 -6 16 -1"], [5, "1158 34913 23 -1 23 -6 24 -5 24 -3"], [5, "1194 34882 9 19 -2 23 -9 22 -16 16"], [5, "1220 34873 9 20 1 24 1 21"], [5, "1258 34881 7 21 2 26"], [5, "1287 34850 9 19 2 24 3 24 1 24 -24 -7"], [5, "1212 34973 24 0 23 -5 23 -3"], [5, "1239 34944 9 19 1 24 -3 11"], [5, "1188 35013 24 -1 24 -4 23 -3 24 -3 24 -3 15 4"], [5, "1408 34871 11 19 7 26"], [5, "1417 34870 20 -1 23 -6 17 8 -11 22"], [5, "1427 34914 20 -8 24 -4 11 1"], [5, "1367 34940 23 0 24 -5 23 -4 24 -4 23 -4 24 -3 19 4"], [5, "1429 34939 2 19 12 7 23 -6 14 13 -5 24 -11 21 -18 -1 -11 -8"], [5, "1662 34858 -22 3 -21 10 -26 10"], [5, "1579 34914 22 0 24 -5 23 -5 20 -1"], [5, "1624 34873 10 5 -1 24 0 24 -1 24 -1 24 -1 24 0 18"], [5, "1629 34912 -8 22 -14 20 -17 17 -12 11"], [5, "1637 34934 22 15"], [5, "1671 34913 9 16 4 24 3 23"], [5, "1684 34918 20 -6 22 -3 4 20 -9 19"], [5, "1690 34960 21 -7 26 0"], [5, "1809 34910 24 -2 31 -6"], [5, "1842 34852 8 20 -2 24 -1 24 -1 24 -1 24 0 24 -11 11 -16 -8"], [5, "1797 34969 19 -8 19 -15 18 -15 7 -6"], [5, "1886 34865 10 19 3 12"], [5, "1901 34865 23 -3 19 6 -11 13"], [5, "1906 34888 22 -1 16 1"], [5, "1868 34909 9 21 2 11"], [5, "1878 34911 22 -4 -2 21"], [5, "1882 34937 24 -5"], [5, "1918 34906 11 30"], [5, "1924 34902 22 -2 3 17"], [5, "1933 34927 29 -4"], [5, "1863 34965 23 -1 24 -3 24 -4 24 -2 19 3"], [5, "1911 34939 5 19 -2 24 -1 24 1 26"], [5, "1910 34965 -15 19 -17 16 -20 10"], [5, "1918 34972 16 17 20 14 31 6"], [5, "2059 34860 2 20 -13 20 -15 20 -16 18 -10 9"], [5, "2049 34912 5 22 -1 24 -2 24 -1 25"], [5, "2113 34855 4 19 -11 21 -13 20 -21 20"], [5, "2104 34908 24 -2 23 -6 24 -3"], [5, "2117 34913 6 19 -1 24 -2 24 -1 24 2 22"], [5, "2124 34946 23 -7 12 1"], [5, "2125 34977 22 -7 16 1"], [5, "2313 34846 8 19 -2 24 -4 15"], [5, "2328 34877 23 -4 19 -1"], [5, "2278 34871 11 19 -2 20"], [5, "2241 34919 24 0 24 -4 23 -3 24 -2 24 -3 24 -2 17 4"], [5, "2312 34916 7 19 -1 24 -2 18"], [5, "2287 34927 -7 23 -7 14"], [5, "2356 34926 -2 21 -13 20 -16 18 -19 15 -21 11 -28 11"], [5, "2452 34873 23 -5 21 5 -4 23 -5 28"], [5, "2456 34891 5 21 -1 24 24 -3 20 1 -1 24 -4 24 -11 17 -15 -9"], [5, "2439 34967 22 -3 20 -12 8 -4"], [5, "2512 34864 24 -3 29 -4"], [5, "2517 34864 5 22 -3 24"], [5, "2545 34859 7 15 0 24 1 25"], [5, "2529 34882 15 -4"], [5, "2526 34898 13 -4"], [5, "2508 34918 22 -4 22 -8 9 -5"], [5, "2558 34880 24 -4 1 15 -15 18 -9 7"], [5, "2565 34894 20 12 17 15"], [5, "2573 34933 -21 7 -30 6"], [5, "2550 34945 5 19 0 24 2 30"], [5, "2534 34953 -23 17"], [5, "2537 34966 -7 19 -17 12"], [5, "2580 34938 -14 22"], [5, "2557 34954 16 17 18 15 30 6"], [5, "2690 34989 11 17 -13 23"], [5, "2847 34886 -22 5 -20 11 -10 5"], [5, "2788 34931 18 -1 23 -6 23 -6 24 -6 28 -3"], [5, "2820 34897 8 13 0 24 0 24 0 24 -9 13 -15 -8"], [5, "2773 34968 20 1 22 -9 22 -10 16 -7"], [5, "2850 34846 9 20 1 23 4 24 6 23 9 22 12 21 15 18 20 10 6 -23 1 -9"], [5, "2896 34928 -4 22 -15 18 -21 12 -14 5"], [5, "2886 34869 25 15"], [5, "3064 34839 2 20 -12 21 -15 19 -17 17 -18 15 -17 10"], [5, "3078 34863 14 17 16 18 18 16 21 11 29 6"], [5, "3044 34919 23 0 24 -5 10 1"], [5, "3013 34949 23 0 24 -4 24 -3 24 -2 25 4"], [5, "3070 34953 -17 15 -15 18 14 6 23 -5 29 -4"], [5, "3094 34966 17 17 12 21"], [5, "3238 34867 24 -1 23 -5 28 -4"], [5, "3226 34896 12 19 5 24 4 8"], [5, "3242 34902 21 -2 24 -5 23 -5 13 14 -7 23 -5 21"], [5, "3254 34922 24 -4 18 -1"], [5, "3252 34944 19 -1 30 -5"], [5, "3263 34877 10 10 1 24 0 25 -1 24 -8 22 -19 15 -22 10 -18 5"], [5, "3226 34959 22 7 19 15 20 15 20 12 23 7 24 0 11 0"], [5, "3426 34912 -2 24 -3 11"], [5, "3457 34906 18 14"], [5, "3438 34861 10 16 0 24 -1 24 -1 24 -1 24 -2 24 -1 22"], [5, "3478 34905 23 -2 23 -7 17 10 -13 27"], [5, "3465 34946 23 -1 24 -4 24 -3 24 -2 16 3"], [5, "3496 34863 10 16 -2 24 -1 24 -3 24 -5 24 -13 20 -28 15"], [5, "3507 34950 12 21 15 19 18 15 28 6"], [5, "3660 34876 23 -1 32 -6"], [5, "3662 34898 24 -2 22 -4"], [5, "3641 34923 23 -2 24 -6 25 -3"], [5, "3683 34845 6 21 -2 24 -5 23 -11 22 -23 19"], [5, "3732 34863 23 -4 -1 18 7 19 9 20 -19 0 -9 -4"], [5, "3727 34861 5 18 0 24 -1 26"], [5, "3677 34942 7 22 -2 25"], [5, "3688 34947 18 -4 24 -3 22 1 1 22 -5 22 -18 -10"], [5, "3706 34927 8 14 0 24 -1 24 -1 32"], [5, "3894 34853 2 20 -14 20 -14 19 -17 17 -13 11"], [5, "3882 34900 0 23 -2 24 -3 24 -4 24 0 9"], [5, "3940 34849 3 20 -11 21 -13 21 -14 16"], [5, "3926 34908 24 -6 23 -4 16 9 -17 18"], [5, "3945 34927 9 17 -2 24 -2 24 -4 21 -24 -10"], [5, "3915 34954 -8 22 -5 11"], [5, "3972 34954 17 17 9 20"], [5, "4130 34849 21 19"], [5, "4088 34883 -4 22 -4 18"], [5, "4092 34900 22 -6 24 -4 24 -3 24 -2 1 17 -9 10"], [5, "4108 34926 23 -1 24 -5 11 1"], [5, "4129 34930 7 18 -2 24 4 18"], [5, "4143 34959 23 -5 9 0"], [5, "4097 34950 0 20 -13 20 -23 20"], [5, "4107 34971 16 16 19 15 21 12 21 10 24 1 20 -2"], [5, "4316 34863 3 20 -13 20 -13 20 -16 18 -9 9"], [5, "4308 34918 5 22 -1 24 -3 24 0 20"], [5, "4368 34864 23 19"], [5, "4341 34913 23 0 24 -5 31 -4"], [5, "4346 34937 12 25"], [5, "4397 34927 2 20 -10 22 -11 14"], [5, "4323 34995 23 1 24 -3 24 -1 24 -2 23 5"], [5, "4539 35013 -10 17 -19 -1 -9 -17 11 -16 19 2 8 17"], [10, "4441 35341 25 0 25 0 25 0 26 0 25 0 25 0 25 0 26 0 25 0 25 0 25 0 26 0 25 0 25 0 25 0 25 0 25 0 26 1 25 0 25 0"], [10, "5136 35248 8 27 2 38"], [10, "5172 35225 10 24 0 31 1 35"], [10, "5212 35240 31 -2 25 4 -11 29 -21 23 -36 12"], [10, "5205 35256 25 17 22 21 25 17 31 4 14 1"], [10, "5158 35328 9 28 -4 30 0 16"], [10, "5173 35334 28 0 30 -6 16 17 -1 31 -3 30"], [10, "5192 35349 12 23 -5 31 -13 27 -27 14 -28 4"], [10, "5220 35407 25 17 19 23"], [10, "5421 35261 16 22 6 30 11 38"], [10, "5441 35260 28 -3 31 -6 30 -5 29 5 -3 30 -8 30 -19 22"], [10, "5467 35302 30 -6 29 -2"], [10, "5492 35261 9 25 -1 31 -5 11"], [10, "5459 35341 28 -9 41 -5"], [10, "5422 35374 -8 29 -9 22"], [10, "5448 35379 13 28 24 19 30 7 30 3 22 -14 -16 -36"], [10, "5488 35356 26 22"], [10, "5569 35348 28 13 16 18"], [10, "5744 35227 29 11 9 9"], [10, "5693 35275 29 3 31 -4 31 -4 30 -3 17 4"], [10, "5782 35276 -1 25 -18 24 -24 19 -29 9 -37 0"], [10, "5722 35295 26 15 24 19 24 19 27 15 29 4 34 0"], [10, "5730 35369 8 25 -10 29 -30 26"], [10, "5785 35365 9 26 -1 31 1 31 2 13"], [8, "279 32672 29 1 30 0 29 0 30 -1 31 -2 30 -2 30 -2 30 -2 29 -2 30 -1 29 -1 29 0 29 0 28 0 29 0 30 0 29 0 30 -1 30 -1 31 -1 32 -1 31 -2 32 -1 32 -1 32 0 32 0 32 1 31 2 31 2 30 2 31 2 29 3 30 2 30 1 29 1 30 0 29 0 30 0 31 -1 30 0 31 -1 30 0 31 1 30 0 30 1 30 0 30 1 29 0 29 0 28 0 28 -1 28 -2 28 -2 28 -3 28 -2 29 -2 29 -2 30 -2 30 0 30 0 31 0 31 1 31 1 31 1 30 1 31 1 31 1 30 0 30 0 30 0 29 -1 30 0 30 1 30 0 31 1 31 2 31 2 31 2 32 2 32 2 32 2 31 1 32 0 31 -1 31 -1 30 -1 30 -2 29 -2 29 -1 29 -2 28 -1 29 0 28 -1 29 0 29 0 29 1 30 -1 30 0 30 -1 30 -1 30 -2 30 -1 29 -2 30 -1 29 -1 29 -1 29 1 29 1 28 1 29 2 29 2 29 3 29 2 30 1 31 2 31 0 31 1 32 0 32 -1 32 0 31 0 32 0 31 0 31 1 31 1 31 1 30 1 29 0 30 1 30 0 30 -1 30 -1 30 -2 30 -2 31 -3 31 -2 31 -3 31 -1 30 -2 31 0 30 0 30 0 29 1 29 1 28 1 29 0 28 1 27 0 28 0 29 -1 28 0 29 0 29 0 30 0 30 1 30 1 31 2 31 2 30 3 31 2 31 2 30 1 30 1 30 0 29 0 30 -1 29 -1 30 -2 30 -1 31 -2 30 -1 31 0 32 -1 31 0 32 0 32 0 32 0 32 0 32 -1 31 -1 30 -2 30 -1 30 -2 29 -2 29 -2 29 -1 29 0 29 0 28 6 29 6 26 15 27 16 22 22 21 23 16 26 13 28 8 29 5 30 1 30 -1 30 -1 30 -1 30 -2 30 -2 31 -1 31 -2 31 -1 31 -1 31 0 31 0 31 1 30 1 29 1 29 2 28 1 27 2 28 2 28 1 28 1 28 1 29 0 29 0 30 0 31 0 30 0 31 0 30 0 31 1 30 0 29 1 30 1 29 1 30 2 29 1 30 0 31 1 31 0 31 0 32 -1 33 -1 32 -2 32 -2 32 -2 32 -2 31 -2 30 -1 29 -2 30 -1 28 0 29 0 29 0 29 0 29 1 30 0 30 0 30 1 30 0 30 -1 30 0 30 -1 29 0 28 -1 28 0 28 -1 28 0 28 1 29 1 29 1 29 2 30 2 31 2 32 2 32 2 31 1 32 2 32 1 31 0 31 0 30 0 30 -1 30 -1 30 -1 30 -1 31 0 30 -1 31 -1 32 0 31 0 32 -4 31 -5 30 -13 28 -13 26 -21 21 -21 20 -27 14 -28 11 -30 5 -31 3 -32 0 -32 -2 -31 -1 -32 0 -31 0 -31 0 -30 0 -30 1 -29 0 -29 0 -29 -1 -28 0 -29 -1 -29 -1 -28 -1 -29 0 -30 0 -29 0 -30 1 -30 2 -30 2 -30 3 -30 2 -30 2 -29 2 -30 2 -29 0 -28 1 -29 -1 -28 0 -29 -1 -29 -1 -29 -1 -30 -1 -30 0 -30 0 -31 0 -31 1 -32 0 -32 0 -32 0 -31 -1 -32 -1 -31 -2 -32 -2 -30 -2 -31 -3 -30 -2 -29 -1 -30 -1 -30 -1 -30 1 -30 1 -30 1 -30 1 -31 2 -31 2 -31 1 -31 1 -31 0 -30 0 -30 0 -30 0 -29 0 -29 0 -29 1 -28 1 -28 1 -28 2 -28 2 -28 2 -29 1 -28 1 -30 1 -29 0 -30 -1 -31 -2 -30 -1 -31 -2 -31 -3 -30 -2 -31 -1 -30 -1 -30 -1 -30 -1 -29 0 -30 1 -30 0 -29 0 -30 0 -31 -1 -30 0 -31 -2 -32 -1 -31 -1 -32 -1 -32 0 -32 0 -32 0 -32 1 -31 2 -30 2 -30 3 -30 2 -29 2 -30 2 -28 1 -29 1 -29 0 -29 0 -29 -1 -29 0 -30 -1 -30 0 -30 -1 -30 1 -30 0 -30 0 -30 1 -30 0 -29 1 -29 -1 -28 -1 -29 -1 -28 -2 -28 -2 -29 -3 -29 -2 -29 -2 -29 -2 -30 -1 -31 0 -31 0 -31 1 -32 1 -32 2 -31 1 -32 1 -31 1 -31 1 -31 0 -30 0 -30 -1 -30 0 -30 0 -30 1 -30 1 -30 1 -31 2 -30 2 -31 2 -31 2 -32 1 -31 1 -31 1 -31 0 -30 -1 -30 -1 -30 -2 -29 -2 -29 -2 -28 -2 -29 -1 -28 -1 -28 -1 -28 0 -28 0 -29 0 -29 0 -29 0 -30 0 -30 -1 -31 -1 -30 -2 -30 -1 -31 -2 -30 -1 -30 0 -30 0 -29 0 -30 2 -29 2 -29 2 -30 2 -29 2 -31 2 -30 2 -31 1 -31 -2 -31 -5 -30 -9 -29 -14 -26 -18 -24 -21 -20 -24 -15 -26 -12 -27 -5 -29 -4 -29 0 -29 1 -30 1 -29 1 -31 1 -31 0 -31 1 -32 0 -33 1 -32 0 -33 -1 -32 0 -31 0 -31 0 -30 0 -30 0 -29 1 -29 1 -29 2 -29 1 -30 2 -29 2 -30 2 -30 1 -30 2 -31 0 -30 1 -30 0 -29 -1 -29 -1 -28 -1 -29 -2 -27 -1 -28 -2 -28 -1 -28 -1 -29 0 -30 -1 -30 0 -31 0 -31 0 -31 0 -32 0 -32 0 -31 -1 -31 0 -31 -1 -30 -2 -30 -1 -30 -2 -30 -1 -30 -1 -31 -1 -31 -1 -31 0 -31 1 -32 1 -32 1 -31 1 -32 2 -30 2 -30 2 -29 2 -29 1 -28 1 -28 1 -28 0 -28 0 -28 0 -29 0 -29 0 -29 -1 -30 0 -30 1 -31 0 -30 1 -30 1 -30 1 -29 1 -29 0 -29 1 -29 0 -29 0 -29 -1 -30 -1 -31 -1 -31 -2 -32 -2 -32 -2 -32 1 -32 3 -32 8 -30 13 -28 16 -25 21 -22 23 -18 27 -13 28 -10 31 -4 30 -3 31 -1 30 -2 30 -1 4 -1"]];

// src/onboarding/guide-board.ts
var WELCOME_FOLDER = "Infinite Boards";
var WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/\u65E0\u9650\u767D\u677F\u5165\u95E8.board`;
var WELCOME_GUIDE_VERSION = 6;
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
var PRESSURE_MODES = ["off", "soft", "standard", "strong"];
var ERASER_MODES = ["partial", "stroke"];
var SELECTION_MODES = ["lasso", "rectangle"];
var PAPER_PATTERNS2 = ["grid", "dots", "ruled", "plain"];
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
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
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
      darkTone: ((_i = loaded == null ? void 0 : loaded.paper) == null ? void 0 : _i.darkTone) && DARK_PAPER_TONES2.includes(loaded.paper.darkTone) ? loaded.paper.darkTone : "dark"
    },
    holdToShape: typeof (loaded == null ? void 0 : loaded.holdToShape) === "boolean" ? loaded.holdToShape : DEFAULT_SETTINGS.holdToShape,
    favoriteBrushes: mergeFavoriteBrushes(loaded == null ? void 0 : loaded.favoriteBrushes),
    boardGroups: mergeBoardGroups(loaded == null ? void 0 : loaded.boardGroups),
    boardBookmarks: mergeBoardBookmarks(loaded == null ? void 0 : loaded.boardBookmarks),
    shapeBarDock: (loaded == null ? void 0 : loaded.shapeBarDock) && SHAPE_BAR_DOCKS.includes(loaded.shapeBarDock) ? loaded.shapeBarDock : DEFAULT_SETTINGS.shapeBarDock,
    onboarding: {
      welcomeGuideVersion: numberInRange(
        (_j = loaded == null ? void 0 : loaded.onboarding) == null ? void 0 : _j.welcomeGuideVersion,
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
    const deadzone = drag.kind === "move" ? (drag.touchFriendly ? 6 : 3) / zoom : 0.4 / zoom;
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
    this.lastResetAt = 0;
  }
  clear() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    this.anchor = null;
    this.strokeId = null;
    this.lastResetAt = 0;
  }
  setAnchor(strokeId, point) {
    this.strokeId = strokeId;
    this.anchor = { x: point.x, y: point.y };
    this.lastResetAt = 0;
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
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (this.timer && now - this.lastResetAt < 80) {
      return;
    }
    this.lastResetAt = now;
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
            drawStrokeElement(ctx, adaptStrokeForDarkCanvas(stroke, darkCanvas), settings, true, this.host.strokePathCache, null);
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
    (0, import_obsidian11.setIcon)(close, "x");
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
    const selected = this.callbacks.getTool() === "select" && !editingText && !dragging ? this.callbacks.getSelected() : [];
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
    if (!singleBox && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    if (singleItem && singleItem.type !== "image" && this.callbacks.getEditMode() === "crop") {
      this.callbacks.setImageEditMode(null);
    }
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
    const hasQuickAddAbove = singleBox && selected[0].type !== "image" && !selected[0].locked && !isLineLikeShape(selected[0]) && !this.callbacks.getEditMode();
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
    const belowCardTop = elementBottom + 12;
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
    var _a;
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
      thumb.style.setProperty("--paper-preview-bg", activeTone.bg);
      thumb.style.setProperty("--paper-preview-line", activeTone.line);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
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
    const tappedId = this.host.selection.selectedIds.size === 1 ? [...this.host.selection.selectedIds][0] : null;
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
      const tapDistLimit = 24 / Math.max(0.1, data.camera.zoom);
      const isDoubleTap = prev !== null && now - prev.time <= 400 && Math.hypot(tapStart.world.x - prev.world.x, tapStart.world.y - prev.world.y) <= tapDistLimit;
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
    if (source.locked || isLineLikeShape(source)) return null;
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
    if (element.locked || element.type === "image") return null;
    if (!isBoxElement(element) || isLineLikeShape(element)) return null;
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
        if (this.currentStroke) this.drawStroke(context, this.currentStroke, darkCanvas);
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
    const count = drawStrokeElement(
      ctx,
      adaptStrokeForDarkCanvas(stroke, darkCanvas),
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
  async createBoard() {
    const folder = "Infinite Boards";
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const path = (0, import_obsidian27.normalizePath)(`${folder}/\u65E0\u9650\u753B\u5E03 ${stamp}.${BOARD_EXTENSION2}`);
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
