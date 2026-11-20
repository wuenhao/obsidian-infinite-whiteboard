type RecordValue = Record<string, unknown>;
const rootKeys = new Set(["schemaVersion", "updatedAt", "camera", "elements", "revision", "strokes", "images"]);
const strokeKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "tool", "color", "size", "opacity", "brush", "points"]);
const imageKeys = new Set(["id", "type", "createdAt", "updatedAt", "locked", "path", "x", "y", "width", "height", "rotation", "crop"]);
const brushKeys = new Set(["kind", "color", "size", "opacity", "pressure"]);
const pointKeys = new Set(["x", "y", "pressure", "time"]);
const cameraKeys = new Set(["x", "y", "zoom"]);
const cropKeys = new Set(["x", "y", "width", "height"]);
const revisionKeys = new Set(["documentId", "revisionId", "parentRevisionId", "ancestors", "generation"]);

function record(value: unknown): value is RecordValue { return !!value && typeof value === "object" && !Array.isArray(value); }
function keys(value: RecordValue, allowed: Set<string>, label: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`Unknown persistent field ${label}.${key}`);
}
function numbers(value: RecordValue, names: readonly string[], label: string): void {
  for (const name of names) if (value[name] !== undefined && (typeof value[name] !== "number" || !Number.isFinite(value[name]))) throw new Error(`Invalid numeric field ${label}.${name}`);
}
function strings(value: RecordValue, names: readonly string[], label: string): void {
  for (const name of names) if (value[name] !== undefined && typeof value[name] !== "string") throw new Error(`Invalid text field ${label}.${name}`);
}

/** Reject unrecognized persistent semantics instead of stripping them on save. */
export function validateDocumentContract(source: RecordValue): void {
  keys(source, rootKeys, "board");
  const version = source.schemaVersion ?? 1;
  if (typeof version === "number" && version >= 3 && (source.strokes !== undefined || source.images !== undefined)) throw new Error("Legacy collections in current document");
  if (typeof version === "number" && version < 3 && (source.elements !== undefined || source.revision !== undefined)) throw new Error("Unsupported fields in legacy document");
  strings(source, ["updatedAt"], "board");
  if (source.camera !== undefined) {
    if (!record(source.camera)) throw new Error("Invalid camera");
    keys(source.camera, cameraKeys, "camera"); numbers(source.camera, ["x", "y", "zoom"], "camera");
  }
  if (record(source.revision)) {
    keys(source.revision, revisionKeys, "revision");
    strings(source.revision, ["documentId", "revisionId"], "revision");
    const revision = source.revision;
    if (revision.parentRevisionId !== null && typeof revision.parentRevisionId !== "string") throw new Error("Invalid revision parent");
    if (!Array.isArray(revision.ancestors) || revision.ancestors.length > 32 || revision.ancestors.some(id => typeof id !== "string" || !id)) throw new Error("Invalid revision ancestors");
    if (new Set(revision.ancestors).size !== revision.ancestors.length) throw new Error("Duplicate revision ancestors");
    if (typeof revision.generation !== "number" || !Number.isSafeInteger(revision.generation) || revision.generation < 0) throw new Error("Invalid revision generation");
  }
  for (const list of [source.elements, source.strokes, source.images]) {
    if (!Array.isArray(list)) continue;
    for (const element of list) {
      if (!record(element)) throw new Error("Invalid persistent element");
      if (element.type !== "stroke" && element.type !== "image") throw new Error("Unknown persistent element type");
      keys(element, element.type === "stroke" ? strokeKeys : imageKeys, "element");
      strings(element, ["id", "createdAt", "updatedAt"], "element");
      if (typeof version === "number" && version >= 3 && (typeof element.id !== "string" || !element.id)) throw new Error("Missing stable element ID");
      if (element.locked !== undefined && typeof element.locked !== "boolean") throw new Error("Invalid element lock");
      if (element.type === "image") {
        numbers(element, ["x", "y", "width", "height", "rotation"], "image");
        if (element.crop !== undefined) {
          if (!record(element.crop)) throw new Error("Invalid crop");
          keys(element.crop, cropKeys, "crop"); numbers(element.crop, ["x", "y", "width", "height"], "crop");
        }
      } else {
        numbers(element, ["size", "opacity"], "stroke"); strings(element, ["color"], "stroke");
        if (element.brush !== undefined) {
          if (!record(element.brush)) throw new Error("Invalid brush");
          keys(element.brush, brushKeys, "brush"); numbers(element.brush, ["size", "opacity"], "brush"); strings(element.brush, ["color"], "brush");
          if (element.brush.kind !== undefined && element.brush.kind !== element.tool) throw new Error("Inconsistent brush kind");
          if (element.brush.pressure !== undefined && !["off", "soft", "standard", "strong"].includes(String(element.brush.pressure))) throw new Error("Invalid pressure mode");
        }
        if (!Array.isArray(element.points)) throw new Error("Invalid points");
        for (const point of element.points) {
          if (!record(point)) throw new Error("Invalid point");
          keys(point, pointKeys, "point"); numbers(point, ["x", "y", "pressure", "time"], "point");
        }
      }
    }
  }
}
