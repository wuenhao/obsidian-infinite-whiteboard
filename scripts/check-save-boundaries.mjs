import assert from "node:assert/strict";
import { harness, fixture, waitFor } from "../tests/helpers/view-harness.mjs";

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 23; h.view.markDirty();
  h.view.drawingPointer = 7; h.view.penPointer = 7;
  await h.view.onUnloadFile(h.files.a);
  clearTimeout(h.view.saveTimer);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 23, "closing active input must flush its last edit");
  assert.equal(h.view.file, null);
  console.log("✓ unloading ends active input before flushing the last document edit");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("original write failed"); };
  await h.view.onUnloadFile(h.files.a);
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.file, null);
  assert.ok(h.created.some(path => JSON.parse(h.contents.get(path)).camera.x === 42), "failed close must protect the latest content in a recovery copy");
  console.log("✓ a failed final write creates a recovery copy before releasing the board");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("original write failed"); };
  h.view.app.vault.create = async () => { throw new Error("recovery write failed"); };
  await assert.rejects(h.view.onUnloadFile(h.files.a), /recovery write failed/);
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.file, h.files.a);
  assert.ok(h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.view.data.camera.x, 42);
  console.log("✓ a failed original and recovery write refuse normal unload and retain the session");
}

{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 12;
  h.view.markDirty();
  const { gate, started } = h.delayWrite();
  const saving = h.view.saveNow();
  await waitFor(started.promise, "concurrent write boundary");
  const external = JSON.parse(fixture("a"));
  external.camera.x = 999;
  external.revision.revisionId = "remote-child";
  external.revision.ancestors = ["a-root"];
  const externalRaw = JSON.stringify(external);
  h.contents.set(h.files.a.path, externalRaw);
  gate.resolve();
  await saving;
  assert.equal(h.contents.get(h.files.a.path), externalRaw, "latest external content must survive a pending local write");
  assert.ok(h.created.some(path => JSON.parse(h.contents.get(path)).camera.x === 12), "local content must survive in a conflict copy");
  assert.ok(h.created.some(path => h.contents.get(path) === externalRaw), "observed external bytes must also be backed up");
  assert.equal(h.view.canSave, false);
  console.log("✓ an external update inside the pending write boundary preserves both versions");
}

{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 12;
  h.view.markDirty();
  const { gate, started } = h.delayWrite();
  const saving = h.view.saveNow();
  await waitFor(started.promise, "external event during write");
  const raw = JSON.parse(fixture("a")); raw.camera.x = 777;
  const externalRaw = JSON.stringify(raw);
  h.contents.set(h.files.a.path, externalRaw);
  await h.view.checkExternalModify(h.files.a, h.view.boardSession.currentForFile(h.files.a));
  gate.resolve(); await saving;
  assert.equal(h.contents.get(h.files.a.path), externalRaw);
  assert.equal(h.view.conflictDetected, true);
  assert.equal(h.view.canSave, false);
  console.log("✓ observing a conflict while a write is pending cannot resume the old write");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("storage unavailable"); };
  await h.view.saveNow();
  assert.equal(h.view.dirty, true);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 0);
  assert.equal(h.view.data.revision.generation, 0);
  clearTimeout(h.view.saveTimer);
  console.log("✓ failed atomic writes retain dirty state without advancing the document revision");
}
