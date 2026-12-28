import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { parseBoard } = await loadTypescript("src/model/board.ts");
const { serializeBoard } = await loadTypescript("src/persistence/serialization.ts");

for (let version = 1; version <= 6; version++) {
  const raw = await readFile(`tests/fixtures/formats/v${version}.board`, "utf8");
  const migrated = parseBoard(raw);
  assert.equal(migrated.schemaVersion, 6);
  const expectedIds = version >= 6
    ? ["image-fixture", "stroke-fixture", "text-fixture", "note-fixture", "shape-fixture"]
    : ["image-fixture", "stroke-fixture"];
  assert.deepEqual(migrated.elements.map(element => element.id), expectedIds);
  const [image, stroke] = migrated.elements;
  assert.deepEqual({ x: image.x, y: image.y, width: image.width, height: image.height }, { x: 100, y: 200, width: 300, height: 180 });
  assert.equal(image.path, "Fixture.assets/sample.png"); assert.equal(image.locked, true);
  assert.equal(image.rotation, version >= 4 ? 90 : 0);
  assert.deepEqual(image.crop, version >= 4 ? { x: .1, y: .2, width: .7, height: .6 } : { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(stroke.points.map(point => point.pressure), [.15, .8, .3]);
  assert.equal(stroke.brush.pressure, "strong"); assert.equal(stroke.brush.color, "#123456");
  if (version >= 6) {
    const [, , text, note, shape] = migrated.elements;
    assert.equal(text.type, "text"); assert.equal(text.variant, "sticky"); assert.equal(text.text, "Phase 2B 便利贴");
    assert.equal(note.type, "note"); assert.equal(note.path, "Notes/Guide.md");
    assert.equal(shape.type, "shape"); assert.equal(shape.kind, "arrow"); assert.equal(shape.startElementId, "text-fixture");
  }
  const saved = serializeBoard(migrated);
  assert.equal(serializeBoard(parseBoard(saved)), saved, "repeated round trips must be stable");
  assert.equal(parseBoard(raw).revision.documentId, migrated.revision.documentId);
  console.log(`✓ fixed schema v${version} fixture migrates with stable order, pressure, brush, geometry and resource references`);
}

const rawV5 = JSON.parse(await readFile("tests/fixtures/formats/v5.board", "utf8"));
for (const change of [
  board => { board.elements[0].type = "text"; },
  board => { board.elements.push({ id: "t", type: "text", x: 0, y: 0, width: 100, height: 60, rotation: 0, text: "hi", fontSize: 16, color: "#000000", variant: "text" }); },
  board => { board.elements.push({ id: "n", type: "note", path: "A.md", x: 0, y: 0, width: 100, height: 60, rotation: 0 }); },
  board => { board.elements.push({ id: "s", type: "shape", kind: "rectangle", x: 0, y: 0, width: 100, height: 60, rotation: 0, strokeColor: "#000000", strokeWidth: 2 }); }
]) {
  const board = structuredClone(rawV5); change(board);
  assert.throws(() => parseBoard(JSON.stringify(board)));
}

const raw = JSON.parse(await readFile("tests/fixtures/formats/v6.board", "utf8"));
for (const change of [
  board => { board.futureField = "must survive"; },
  board => { board.elements[0].caption = "must survive"; },
  board => { board.elements[1].points[0].futurePressure = .6; },
  board => { board.elements[1].brush.newRenderingMode = "future"; },
  board => { board.camera.futurePosition = 3; },
  board => { board.elements[0].crop.futureMask = "future"; },
  board => { board.elements[2].futureTextFlag = true; },
  board => { board.elements[2].variant = "callout"; },
  board => { board.elements[3].path = "../secret.md"; },
  board => { board.elements[3].path = "https://evil.com/a.md"; },
  board => { board.elements[3].cachedExcerpt = "must not persist"; },
  board => { board.elements[4].kind = "star"; },
  board => { board.elements[4].futureConnector = 1; },
  board => { board.elements[0].type = "video"; },
  board => { board.schemaVersion = 7; },
  board => { board.schemaVersion = "6"; },
  board => { board.revision.generation = -1; },
  board => { board.revision.ancestors = [12]; },
  board => { board.elements[1].points[0].pressure = "broken"; }
]) {
  const board = structuredClone(raw); change(board);
  assert.throws(() => parseBoard(JSON.stringify(board)));
}
console.log("✓ unknown persisted semantics, future schemas and malformed numeric/revision fields are protected instead of silently rewritten");
