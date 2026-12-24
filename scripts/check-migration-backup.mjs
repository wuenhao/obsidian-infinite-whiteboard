import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";
import { harness } from "../tests/helpers/view-harness.mjs";

const { ensureMigrationBackup } = await loadTypescript("src/persistence/migration-backup.ts");
const raw = await readFile("tests/fixtures/formats/v4.board", "utf8");
const files = new Map();
const storage = { async ensureFolder() {}, async read(path) { return files.get(path) ?? null; }, async create(path, contents) { assert.equal(files.has(path), false); files.set(path, contents); } };
const request = { filePath: "Boards/old.board", raw, fromSchema: 4, createId: () => "unique" };
const first = await ensureMigrationBackup(storage, request);
assert.equal(files.get(first), raw);
assert.equal(await ensureMigrationBackup(storage, request), first);
assert.equal(files.size, 1);
console.log("✓ immutable migration backup preserves exact original bytes and deduplicates verified content");
await assert.rejects(ensureMigrationBackup({ ...storage, async create() { throw new Error("full disk"); } }, { ...request, filePath: "Boards/other.board" }), /full disk/);
await assert.rejects(ensureMigrationBackup({ ...storage, async read() { return null; }, async create() {} }, { ...request, filePath: "Boards/lost.board" }), /verification failed/);
console.log("✓ full disk and failed readback cannot authorize a migration write");

{
  const h = harness(); h.contents.set(h.files.a.path, raw);
  await h.view.onLoadFile(h.files.a);
  assert.equal(h.created.length, 0); assert.equal(h.writes.length, 0);
  h.view.data.camera.x = 17; h.view.markDirty();
  await h.view.saveNow();
  assert.ok(h.created.some(path => h.contents.get(path) === raw), "first migration write must back up the exact legacy source");
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).schemaVersion, 6);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 17);
  console.log("✓ opening legacy content is read-only I/O; first edited save verifies backup before upgrading");
}
{
  const h = harness(); h.contents.set(h.files.a.path, raw);
  await h.view.onLoadFile(h.files.a); h.view.data.camera.x = 18; h.view.markDirty();
  h.view.app.vault.create = async () => { throw new Error("backup unavailable"); };
  await h.view.saveNow(); clearTimeout(h.view.saveTimer);
  assert.equal(h.contents.get(h.files.a.path), raw, "failed backup must prevent schema migration");
  assert.equal(h.view.dirty, true);
  console.log("✓ failed migration backup leaves the source bytes untouched and the edit dirty");
}
