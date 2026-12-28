import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { createBoardBundle, restoreBoardBundle } = await loadTypescript("src/persistence/board-bundle.ts");
const text = new Map(), binary = new Map(), folders = new Set();
const storage = {
  async readText(path) { assert.ok(text.has(path), `missing text: ${path}`); return text.get(path); },
  async readBinary(path) { assert.ok(binary.has(path), `missing binary: ${path}`); return binary.get(path).slice(0); },
  async createFolder(path) { assert.equal(folders.has(path), false, "never overwrite an existing directory"); folders.add(path); },
  async createText(path, value) { assert.equal(text.has(path), false); text.set(path, value); },
  async createBinary(path, value) { assert.equal(binary.has(path), false); binary.set(path, value.slice(0)); }
};
const raw = await readFile("tests/fixtures/formats/v5.board", "utf8");
binary.set("Fixture.assets/sample.png", Uint8Array.from([1, 2, 3, 255]).buffer);
const manifest = await createBoardBundle(storage, { folder: "Portable", sourcePath: "Fixture.board", raw });
assert.equal(manifest.complete, true); assert.equal(text.get("Portable/document.board"), raw);
const restored = await restoreBoardBundle(storage, "Portable", "Restored");
const board = JSON.parse(text.get(restored));
assert.equal(board.elements[0].path, "Restored/assets/00000.png");
assert.deepEqual(binary.get(board.elements[0].path), binary.get("Fixture.assets/sample.png"));
assert.deepEqual(board.elements.map(element => element.id), ["image-fixture", "stroke-fixture"]);
assert.equal(board.elements[0].rotation, 90); assert.deepEqual(board.elements[1].points.map(point => point.pressure), [.15, .8, .3]);
console.log("✓ complete backup restores original geometry, order, pressure and remapped binary resources");
await assert.rejects(restoreBoardBundle(storage, "Portable", "Restored"));
assert.equal(text.get("Portable/document.board"), raw);
console.log("✓ restore refuses existing destinations without overwriting sources");
binary.set("Portable/assets/00000.png", Uint8Array.from([9]).buffer);
await assert.rejects(restoreBoardBundle(storage, "Portable", "Corrupt"), /checksum/);
assert.equal(folders.has("Corrupt"), false);
console.log("✓ corrupt resources are rejected before creating the restore destination");
const incomplete = await createBoardBundle({ ...storage, async readBinary() { throw new Error("not synced"); } }, { folder: "Incomplete", sourcePath: "Fixture.board", raw });
assert.equal(incomplete.complete, false); assert.deepEqual(incomplete.missingPaths, ["Fixture.assets/sample.png"]);
await assert.rejects(restoreBoardBundle(storage, "Incomplete", "MustNotRestore"), /incomplete/);
console.log("✓ missing Sync attachments produce a clearly incomplete package, never a success restore");
const badManifest = structuredClone(manifest); badManifest.resources[0].file = "../escape.png";
text.set("Portable/manifest.json", JSON.stringify(badManifest));
await assert.rejects(restoreBoardBundle(storage, "Portable", "Escaped"), /Unsafe/);
assert.equal(folders.has("Escaped"), false);
console.log("✓ untrusted package paths cannot escape the bundle or destination");
