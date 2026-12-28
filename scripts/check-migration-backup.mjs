import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";
import { harness } from "../tests/helpers/view-harness.mjs";

const { ensureMigrationBackup, isProtectedBackupBoardPath, restoreCopyParentFolder, bytesEqual } = await loadTypescript("src/persistence/migration-backup.ts");
const { BoardSaveCoordinator } = await loadTypescript("src/persistence/save-coordinator.ts");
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
  h.view.app.vault.createBinary = async () => { throw new Error("backup unavailable"); };
  await h.view.saveNow(); clearTimeout(h.view.saveTimer);
  assert.equal(h.contents.get(h.files.a.path), raw, "failed backup must prevent schema migration");
  assert.equal(h.view.dirty, true);
  console.log("✓ failed migration backup leaves the source bytes untouched and the edit dirty");
}

// B02 binary exact-byte backup (UTF-8 BOM + CRLF preserved byte-for-byte)
{
  const bomCrlf = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(raw.replace(/\n/g, "\r\n"))]);
  const binFiles = new Map();
  const binStorage = {
    async ensureFolder() {},
    async read() { throw new Error("text read must not be used when binary storage exists"); },
    async create() { throw new Error("text create must not be used when binary storage exists"); },
    async readBinary(path) { return binFiles.get(path)?.slice(0) ?? null; },
    async createBinary(path, buf) { assert.equal(binFiles.has(path), false); binFiles.set(path, new Uint8Array(buf).slice().buffer); }
  };
  const backupPath = await ensureMigrationBackup(binStorage, {
    filePath: "Boards/bom.board", raw, rawBytes: bomCrlf.buffer, fromSchema: 4, createId: () => "bin-id"
  });
  assert.equal(bytesEqual(binFiles.get(backupPath), bomCrlf), true);
  assert.equal(await ensureMigrationBackup(binStorage, {
    filePath: "Boards/bom.board", raw, rawBytes: bomCrlf.buffer, fromSchema: 4, createId: () => "bin-id-2"
  }), backupPath);
  assert.equal(binFiles.size, 1);
  await assert.rejects(ensureMigrationBackup({
    ...binStorage,
    async readBinary() { return new Uint8Array([1, 2, 3]).buffer; },
    async createBinary() {}
  }, { filePath: "Boards/corrupt-rb.board", raw, rawBytes: bomCrlf.buffer, fromSchema: 4, createId: () => "rb" }), /verification failed/);
  console.log("✓ binary migration backup preserves exact raw bytes (BOM/CRLF) and rejects mismatched readback");
}

// B01 zero silent writes / no schema upgrade from resize, zoom, fit, wheel, or hand-tool pan
{
  const h = harness();
  h.contents.set(h.files.a.path, raw);
  await h.view.onLoadFile(h.files.a);
  h.view.queueSave = h.view.syncController.queueSave.bind(h.view.syncController);
  let width = 800;
  let height = 600;
  const fakeCanvas = {
    isConnected: true,
    width: 800,
    height: 600,
    get clientWidth() { return width; },
    get clientHeight() { return height; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    focus() {},
    ownerDocument: { elementFromPoint: () => null }
  };
  h.view.canvas = fakeCanvas;
  h.view.viewport.resizeCameraPersistenceReady = true;
  width = 1024;
  height = 768;
  h.view.viewport.resizeCanvas();
  h.view.viewport.zoomByStep(1);
  h.view.viewport.fitContent();
  h.view.viewport.onWheel({ preventDefault() {}, clientX: 200, clientY: 200, ctrlKey: false, metaKey: false, deltaX: 20, deltaY: 30 });
  // R02: Real hand-tool pan via Pointer and Stylus Touch must not dirty or upgrade legacy boards
  h.view.tool = "hand";
  const makePtr = (type, id, x, y, t, pointerType = "mouse") => ({
    type, pointerId: id, pointerType, button: 0, buttons: 1, clientX: x, clientY: y, pressure: 0.5, timeStamp: t,
    shiftKey: false, ctrlKey: false, metaKey: false,
    preventDefault() {}, stopPropagation() {}, getCoalescedEvents: () => []
  });
  h.view.onPointerDown(makePtr("pointerdown", 10, 100, 100, 1));
  h.view.onPointerMove(makePtr("pointermove", 10, 160, 140, 2));
  h.view.onPointerUp(makePtr("pointerup", 10, 160, 140, 3));
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.dirty, false, "hand-tool pointer pan must not dirty legacy board");

  h.view.useIosTouchEvents = true;
  const makeTouchEv = (id, x, y, t) => ({
    touches: [{ identifier: id, clientX: x, clientY: y, force: 0.5, touchType: "stylus" }],
    changedTouches: [{ identifier: id, clientX: x, clientY: y, force: 0.5, touchType: "stylus" }],
    timeStamp: t,
    preventDefault() {}
  });
  h.view.onTouchStart(makeTouchEv(20, 100, 100, 10), true);
  h.view.onTouchMove(makeTouchEv(20, 140, 130, 11), true);
  h.view.onTouchEnd(makeTouchEv(20, 140, 130, 12), "end", true);
  clearTimeout(h.view.saveTimer);
  h.view.useIosTouchEvents = false;
  assert.equal(h.view.dirty, false, "hand-tool stylus touch pan must not dirty legacy board");
  assert.equal(h.writes.length, 0);
  assert.equal(h.created.length, 0);
  assert.equal(await h.view.saveNow(), "clean");
  assert.equal(h.contents.get(h.files.a.path), raw);

  // R01: Real normal Pointer pen stroke on legacy v4 board MUST mark dirty, back up raw bytes, and save v6
  const initialCount = h.view.data.elements.length;
  h.view.tool = "pen";
  h.view.onPointerDown(makePtr("pointerdown", 30, 100, 100, 20, "pen"));
  h.view.onPointerMove(makePtr("pointermove", 30, 150, 150, 21, "pen"));
  h.view.onPointerUp(makePtr("pointerup", 30, 150, 150, 22, "pen"));
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.dirty, true, "R01: first normal pointer pen stroke on legacy board must mark dirty");
  assert.equal(await h.view.saveNow(), "saved");
  const migratedPointer = JSON.parse(h.contents.get(h.files.a.path));
  assert.equal(migratedPointer.schemaVersion, 6);
  assert.equal(migratedPointer.elements.length, initialCount + 1);
  assert.ok(h.binaryPaths.some((path) => path.includes(".board.backups/") && bytesEqual(h.binaries.get(path), new TextEncoder().encode(raw))));
  console.log("✓ B01/R01/R02 resize/zoom/fit/wheel/hand-pan produce zero writes; real pointer pen stroke migrates safely");
}

// R01: Real Stylus Touch fallback stroke on legacy v4 board MUST mark dirty and persist
{
  const h = harness();
  h.contents.set(h.files.a.path, raw);
  await h.view.onLoadFile(h.files.a);
  h.view.canvas = {
    isConnected: true, width: 800, height: 600, clientWidth: 800, clientHeight: 600,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    focus() {},
    ownerDocument: { elementFromPoint: () => null }
  };
  h.view.tool = "pen";
  h.view.useIosTouchEvents = true;
  const initialCount = h.view.data.elements.length;
  const makeTouchEv = (id, x, y, t, ended = false) => ({
    touches: ended ? [] : [{ identifier: id, clientX: x, clientY: y, force: 0.6, touchType: "stylus" }],
    changedTouches: [{ identifier: id, clientX: x, clientY: y, force: 0.6, touchType: "stylus" }],
    timeStamp: t,
    preventDefault() {}
  });
  h.view.onTouchStart(makeTouchEv(40, 200, 200, 1), true);
  h.view.onTouchMove(makeTouchEv(40, 240, 230, 2), true);
  h.view.onTouchEnd(makeTouchEv(40, 240, 230, 3, true), "end", true);
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.dirty, true, "R01: stylus touch fallback stroke on legacy board must mark dirty");
  assert.equal(await h.view.saveNow(), "saved");
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).elements.length, initialCount + 1);
  console.log("✓ R01 stylus touch fallback stroke on legacy board persists cleanly");
}

// R05: requireBinaryBackup aborts without binary storage; text/binary mismatch returns conflict
{
  const coordinatorNoBin = new BoardSaveCoordinator({
    async read() { return raw; },
    async process() { throw new Error("must not write without binary backup"); },
    requireBinaryBackup: true,
    backup: { async ensureFolder() {}, async read() { return null; }, async create() {} }
  });
  coordinatorNoBin.state.initialize(raw);
  coordinatorNoBin.sourceSchemaVersion = 4;
  await assert.rejects(
    coordinatorNoBin.write({
      file: { path: "Boards/nobin.board" },
      board: () => ({ ...JSON.parse(raw), schemaVersion: 6 }),
      isCurrent: () => true,
      inputActive: () => false,
      mayCommit: () => true,
      createId: () => "id"
    }),
    /Binary migration backup storage is unavailable/
  );

  const tampered = raw.replace('"x": 20', '"x": 999');
  const coordinatorRace = new BoardSaveCoordinator({
    async read() { return raw; },
    async readBinary() { return new TextEncoder().encode(tampered).buffer; },
    async process() { throw new Error("must not write on mismatched binary snapshot"); },
    requireBinaryBackup: true,
    backup: {
      async ensureFolder() {},
      async read() { return null; },
      async create() {},
      async readBinary() { return null; },
      async createBinary() {}
    }
  });
  coordinatorRace.state.initialize(raw);
  coordinatorRace.sourceSchemaVersion = 4;
  const raceResult = await coordinatorRace.write({
    file: { path: "Boards/race.board" },
    board: () => ({ ...JSON.parse(raw), schemaVersion: 6 }),
    isCurrent: () => true,
    inputActive: () => false,
    mayCommit: () => true,
    createId: () => "id"
  });
  assert.equal(raceResult.kind, "conflict");
  console.log("✓ R05 missing binary backup aborts; read/readBinary mismatch triggers conflict");
}

// B02 protected backup paths are read-only and cannot be overwritten
{
  const hasManifest = (p) => p === "CustomExports/bundle1/manifest.json";
  assert.equal(isProtectedBackupBoardPath("Boards/old.board.backups/schema-4-abc.board"), true);
  assert.equal(isProtectedBackupBoardPath("Infinite Board Backups/b1/document.board"), true);
  assert.equal(isProtectedBackupBoardPath("CustomExports/bundle1/document.board", hasManifest), true);
  assert.equal(isProtectedBackupBoardPath("Boards/normal.board", hasManifest), false);
  assert.equal(restoreCopyParentFolder("Boards/old.board.backups/schema-4-abc.board"), "Boards");
  assert.equal(restoreCopyParentFolder("Infinite Board Backups/b1/document.board"), "");
  assert.equal(restoreCopyParentFolder("Sub/Infinite Board Backups/b1/document.board"), "Sub");
  assert.equal(restoreCopyParentFolder("Bundle/document.board"), "");
  assert.equal(restoreCopyParentFolder("Sub/Bundle/document.board"), "Sub");

  for (const backupFile of [
    { path: "Boards/old.board.backups/schema-4-abc.board", basename: "schema-4-abc", parent: { path: "Boards/old.board.backups" } },
    { path: "Infinite Board Backups/backup-1/document.board", basename: "document", parent: { path: "Infinite Board Backups/backup-1" } }
  ]) {
    const h = harness();
    h.contents.set(backupFile.path, raw);
    if (backupFile.path.endsWith("/document.board")) {
      h.contents.set("Infinite Board Backups/backup-1/manifest.json", "{}");
    }
    await h.view.onLoadFile(backupFile);
    assert.equal(h.view.canSave, false, `${backupFile.path} must open read-only`);
    assert.equal(h.view.editingAllowed, false);
    h.view.markDirty();
    await h.view.saveNow();
    assert.equal(h.writes.length, 0);
    assert.equal(h.contents.get(backupFile.path), raw);
    const restoredPath = await h.view.syncController.createRecoveryCopy("Restored");
    assert.equal(isProtectedBackupBoardPath(restoredPath), false, "restore copy must live outside backup folders");
    assert.equal(h.contents.get(backupFile.path), raw);
  }

  const coordinator = new BoardSaveCoordinator({
    async read() { return raw; },
    async process() { throw new Error("must not reach process"); },
    backup: { async ensureFolder() {}, async read() { return null; }, async create() {} }
  });
  await assert.rejects(
    coordinator.write({
      file: { path: "Boards/old.board.backups/schema-4-abc.board" },
      board: () => JSON.parse(raw),
      isCurrent: () => true,
      inputActive: () => false,
      mayCommit: () => true,
      createId: () => "id"
    }),
    /Cannot overwrite protected backup board/
  );
  console.log("✓ B02 migration and bundle backups open read-only and reject writes at coordinator boundary");
}

// R06: corrupted backups keep protectedBackupPath and repair copies go outside backup folders
{
  const damagedBackupRaw = raw.replace('"elements": [', '"elements": [{"id":"bad","type":"stroke","points":"broken"},');
  for (const [backupFile, manifestPath] of [
    [{ path: "Boards/old.board.backups/schema-4-bad.board", basename: "schema-4-bad", parent: { path: "Boards/old.board.backups" } }, null],
    [{ path: "CustomBundle/document.board", basename: "document", parent: { path: "CustomBundle" } }, "CustomBundle/manifest.json"]
  ]) {
    const h = harness();
    h.contents.set(backupFile.path, damagedBackupRaw);
    if (manifestPath) h.contents.set(manifestPath, "{}");
    await h.view.onLoadFile(backupFile);
    assert.equal(h.view.syncController.protectedBackupPath, backupFile.path, "corrupted backup must retain protected identity");
    assert.equal(h.view.canSave, false);
    h.view.app.workspace.getLeaf = () => ({ openFile: async () => {} });
    await h.view.ioController.createRepairCopyFromDamaged();
    const repaired = h.created.find((p) => p !== backupFile.path);
    assert.ok(repaired, "repair copy must be created");
    assert.equal(isProtectedBackupBoardPath(repaired, (m) => m === manifestPath), false, `repair copy must be outside backup dir: ${repaired}`);
    assert.equal(h.contents.get(backupFile.path), damagedBackupRaw);
  }
  console.log("✓ R06 corrupted backups retain read-only identity and write repair copies outside backup folders");
}
