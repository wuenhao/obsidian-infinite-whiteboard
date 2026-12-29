type RecordValue = Record<string, unknown>;
const rootKeys = new Set(["schemaVersion", "updatedAt", "camera", "elements", "revision", "strokes", "images"]);
const strokeKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "tool", "color", "size", "opacity", "brush", "points"]);
const imageKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "path", "x", "y", "width", "height", "rotation", "crop"]);
const textKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "x", "y", "width", "height", "rotation", "text", "fontSize", "color", "backgroundColor", "variant"]);
const noteKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "path", "x", "y", "width", "height", "rotation", "title"]);
const shapeKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "kind", "x", "y", "width", "height", "rotation", "strokeColor", "fillColor", "strokeWidth", "opacity", "label", "labelFontSize", "startElementId", "endElementId", "lineStyle", "routing"]);
const validShapeKinds = new Set(["rectangle", "ellipse", "diamond", "pill", "cylinder", "container", "line", "arrow"]);
const brushKeys = new Set(["kind", "color", "size", "opacity", "pressure", "inkEngine", "stabilization", "taper"]);
const pointKeys = new Set(["x", "y", "pressure", "time"]);
const cameraKeys = new Set(["x", "y", "zoom"]);
const cropKeys = new Set(["x", "y", "width", "height"]);
const revisionKeys = new Set(["documentId", "revisionId", "parentRevisionId", "ancestors", "generation"]);
function record(value: unknown): value is RecordValue { return !!value && typeof value === "object" && !Array.isArray(value); }
function keys(value: RecordValue, allowed: Set<string>, label: string): void {
  for (const key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key) && !allowed.has(key)) throw new Error(`Unknown persistent field ${label}.${key}`);
  }
}
function checkFinite(value: unknown, label: string, name: string): void {
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) throw new Error(`Invalid numeric field ${label}.${name}`);
}
function checkString(value: unknown, label: string, name: string): void {
  if (value !== undefined && typeof value !== "string") throw new Error(`Invalid text field ${label}.${name}`);
}

function validatePointFast(point: unknown): void {
  if (!point || typeof point !== "object" || Array.isArray(point)) throw new Error("Invalid point");
  const p = point as RecordValue;
  for (const key in p) {
    if (key !== "x" && key !== "y" && key !== "pressure" && key !== "time") {
      if (Object.prototype.hasOwnProperty.call(p, key) && !pointKeys.has(key)) throw new Error(`Unknown persistent field point.${key}`);
    }
  }
  const x = p.x;
  if (x !== undefined && (typeof x !== "number" || !Number.isFinite(x))) throw new Error("Invalid numeric field point.x");
  const y = p.y;
  if (y !== undefined && (typeof y !== "number" || !Number.isFinite(y))) throw new Error("Invalid numeric field point.y");
  const pressure = p.pressure;
  if (pressure !== undefined && (typeof pressure !== "number" || !Number.isFinite(pressure))) throw new Error("Invalid numeric field point.pressure");
  const time = p.time;
  if (time !== undefined && (typeof time !== "number" || !Number.isFinite(time))) throw new Error("Invalid numeric field point.time");
}

function validateElementList(list: unknown, version: unknown): void {
  if (!Array.isArray(list)) return;
  const items: unknown[] = list;
  const requireId = typeof version === "number" && version >= 3;
  for (let i = 0; i < items.length; i++) {
    const element = items[i];
    if (!record(element)) throw new Error("Invalid persistent element");
    if (element.type !== "stroke" && element.type !== "image" && element.type !== "text" && element.type !== "note" && element.type !== "shape") {
      throw new Error("Unknown persistent element type");
    }
    if ((element.type === "text" || element.type === "note" || element.type === "shape") && (typeof version !== "number" || version < 6)) {
      throw new Error("Unsupported element type in legacy document");
    }
    const allowedKeys = element.type === "stroke" ? strokeKeys
      : element.type === "image" ? imageKeys
      : element.type === "text" ? textKeys
      : element.type === "note" ? noteKeys
      : shapeKeys;
    keys(element, allowedKeys, "element");
    checkString(element.id, "element", "id");
    checkString(element.createdAt, "element", "createdAt");
    checkString(element.updatedAt, "element", "updatedAt");
    if (requireId && (typeof element.id !== "string" || !element.id)) throw new Error("Missing stable element ID");
    if (element.locked !== undefined && typeof element.locked !== "boolean") throw new Error("Invalid element lock");
    if (element.type === "image") {
      checkFinite(element.x, "image", "x");
      checkFinite(element.y, "image", "y");
      checkFinite(element.width, "image", "width");
      checkFinite(element.height, "image", "height");
      checkFinite(element.rotation, "image", "rotation");
      if (element.crop !== undefined) {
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
      if (element.lineStyle !== undefined && element.lineStyle !== "solid" && element.lineStyle !== "dashed") throw new Error("Invalid shape line style");
      if (element.routing !== undefined && element.routing !== "straight" && element.routing !== "orthogonal") throw new Error("Invalid connector routing");
    } else {
      checkFinite(element.size, "stroke", "size");
      checkFinite(element.opacity, "stroke", "opacity");
      checkString(element.color, "stroke", "color");
      if (element.brush !== undefined) {
        if (!record(element.brush)) throw new Error("Invalid brush");
        keys(element.brush, brushKeys, "brush");
        checkFinite(element.brush.size, "brush", "size");
        checkFinite(element.brush.opacity, "brush", "opacity");
        checkString(element.brush.color, "brush", "color");
        if (element.brush.kind !== undefined && element.brush.kind !== element.tool) throw new Error("Inconsistent brush kind");
        const pressure = element.brush.pressure;
        if (pressure !== undefined && pressure !== "off" && pressure !== "soft" && pressure !== "standard" && pressure !== "strong") {
          throw new Error("Invalid pressure mode");
        }
        const inkEngine = element.brush.inkEngine;
        if (inkEngine !== undefined && inkEngine !== "classic" && inkEngine !== "calligraphy") {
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

/** Reject unrecognized persistent semantics instead of stripping them on save. */
export function validateDocumentContract(source: RecordValue): void {
  keys(source, rootKeys, "board");
  const version = source.schemaVersion ?? 1;
  if (typeof version === "number" && version >= 3 && (source.strokes !== undefined || source.images !== undefined)) throw new Error("Legacy collections in current document");
  if (typeof version === "number" && version < 3 && (source.elements !== undefined || source.revision !== undefined)) throw new Error("Unsupported fields in legacy document");
  checkString(source.updatedAt, "board", "updatedAt");
  if (source.camera !== undefined) {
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
    if (!Array.isArray(revision.ancestors) || revision.ancestors.length > 32 || revision.ancestors.some(id => typeof id !== "string" || !id)) throw new Error("Invalid revision ancestors");
    if (new Set(revision.ancestors).size !== revision.ancestors.length) throw new Error("Duplicate revision ancestors");
    if (typeof revision.generation !== "number" || !Number.isSafeInteger(revision.generation) || revision.generation < 0) throw new Error("Invalid revision generation");
  }
  validateElementList(source.elements, version);
  validateElementList(source.strokes, version);
  validateElementList(source.images, version);
}
