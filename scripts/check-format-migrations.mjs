import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { parseBoard } = await loadTypescript("src/model/board.ts");
const { serializeBoard } = await loadTypescript("src/persistence/serialization.ts");

for (let version = 1; version <= 5; version++) {
  const raw = await readFile(`tests/fixtures/formats/v${version}.board`, "utf8");
  const migrated = parseBoard(raw);
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(migrated.elements.map(element => element.id), ["image-fixture", "stroke-fixture"]);
  const [image, stroke] = migrated.elements;
  assert.deepEqual({ x: image.x, y: image.y, width: image.width, height: image.height }, { x: 100, y: 200, width: 300, height: 180 });
  assert.equal(image.path, "Fixture.assets/sample.png"); assert.equal(image.locked, true);
  assert.equal(image.rotation, version >= 4 ? 90 : 0);
  assert.deepEqual(image.crop, version >= 4 ? { x: .1, y: .2, width: .7, height: .6 } : { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual(stroke.points.map(point => point.pressure), [.15, .8, .3]);
  assert.equal(stroke.brush.pressure, "strong"); assert.equal(stroke.brush.color, "#123456");
  const saved = serializeBoard(migrated);
  assert.equal(serializeBoard(parseBoard(saved)), saved, "repeated round trips must be stable");
  assert.equal(parseBoard(raw).revision.documentId, migrated.revision.documentId);
  console.log(`✓ fixed schema v${version} fixture migrates with stable order, pressure, brush, geometry and resource references`);
}

const raw = JSON.parse(await readFile("tests/fixtures/formats/v5.board", "utf8"));
for (const change of [
  board => { board.futureField = "must survive"; },
  board => { board.elements[0].caption = "must survive"; },
  board => { board.elements[1].points[0].futurePressure = .6; },
  board => { board.elements[1].brush.newRenderingMode = "future"; },
  board => { board.camera.futurePosition = 3; },
  board => { board.elements[0].crop.futureMask = "future"; },
  board => { board.elements[0].type = "text"; },
  board => { board.schemaVersion = 6; },
  board => { board.schemaVersion = "5"; },
  board => { board.revision.generation = -1; },
  board => { board.revision.ancestors = [12]; },
  board => { board.elements[1].points[0].pressure = "broken"; }
]) {
  const board = structuredClone(raw); change(board);
  assert.throws(() => parseBoard(JSON.stringify(board)));
}
console.log("✓ unknown persisted semantics, future schemas and malformed numeric/revision fields are protected instead of silently rewritten");
