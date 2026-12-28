import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const target = process.argv[2] ?? "";
assert.ok(isAbsolute(target), "provide the absolute prepared device Vault path");
const manifest = JSON.parse(await readFile(join(target, "device-fixture.json"), "utf8"));
assert.equal(manifest.format, "infinite-whiteboard-device-fixture"); assert.equal(manifest.version, 1); assert.equal(manifest.complete, true);
for (const file of manifest.files) {
  assert.equal(isAbsolute(file.path), false);
  const path = resolve(target, file.path);
  assert.ok(path.startsWith(`${resolve(target)}/`), "fixture path escapes its root");
  const raw = await readFile(path);
  assert.equal(raw.length, file.bytes); assert.equal(createHash("sha256").update(raw).digest("hex"), file.sha256);
}
const { parseBoard } = await loadTypescript("src/model/board.ts");
const board = parseBoard(await readFile(join(target, "Large - 1500 strokes 100000 points 20 images.board"), "utf8"));
assert.equal(board.elements.filter(element => element.type === "stroke").length, 1500);
assert.equal(board.elements.reduce((sum, element) => sum + (element.type === "stroke" ? element.points.length : 0), 0), 100000);
const images = board.elements.filter(element => element.type === "image"); assert.equal(images.length, 20);
for (const image of images) {
  const raw = await readFile(join(target, image.path));
  assert.equal(raw.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(raw.readUInt32BE(16), 3000); assert.equal(raw.readUInt32BE(20), 2000);
}
for (let version = 1; version <= 5; version++) assert.equal(parseBoard(await readFile(join(target, `Historical v${version}.board`), "utf8")).schemaVersion, 6);
for (const path of ["Protected - future schema.board", "Protected - invalid point.board"]) {
  const raw = await readFile(join(target, path), "utf8"); assert.throws(() => parseBoard(raw));
}
assert.equal(JSON.parse(await readFile(join(target, ".obsidian/plugins/infinite-board-dev/manifest.json"), "utf8")).id, "infinite-board-dev");
if (manifest.buildFingerprint) {
  const installed = await readFile(join(target, ".obsidian/plugins/infinite-board-dev/main.js"), "utf8");
  assert.ok(installed.includes(JSON.stringify(manifest.buildFingerprint)), "installed bundle does not match the recorded build identity");
  assert.equal(JSON.parse(await readFile(join(target, ".obsidian/plugins/infinite-board-dev/manifest.json"), "utf8")).version, manifest.runtimeVersion);
}
assert.deepEqual(JSON.parse(await readFile(join(target, ".obsidian/community-plugins.json"), "utf8")), []);
console.log(`✓ verified ${manifest.files.length} file hashes, exact board scale, all 20 full-resolution PNGs, historical/readonly samples and disabled development installation`);
