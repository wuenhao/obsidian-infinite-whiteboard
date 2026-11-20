import assert from "node:assert/strict";
import { harness, imageFile, context, ImageStub, TestFile } from "../tests/helpers/view-harness.mjs";

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  const target = new EventTarget(); let calls = 0;
  for (let index = 0; index < 60; index++) {
    h.view.uiEvents.load();
    h.view.uiEvents.registerDomEvent(target, "probe", () => calls++);
    target.dispatchEvent(new Event("probe"));
    assert.equal(calls, index + 1, "only the current session may observe an input event");
    await h.view.onLoadFile(index % 2 ? h.files.a : h.files.b);
    target.dispatchEvent(new Event("probe"));
    assert.equal(calls, index + 1);
    assert.equal(h.view.uiEvents.cleanups.length, 0);
  }
  console.log("✓ sixty session switches release scoped DOM listeners without accumulating callbacks");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.importImages([imageFile("a.png")], { x: 0, y: 0 });
  h.view.undo();
  await h.view.onUnloadFile(h.files.a); await h.view.onLoadFile(h.files.b);
  h.view.redo();
  assert.equal(h.view.data.elements.length, 0, "redo from A must not insert an image into B");
  assert.equal(h.view.history.usage.redoCount, 0);
  console.log("✓ opening a new board clears previous undo/redo history");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.importImages([imageFile("a.png")], { x: 0, y: 0 });
  const sameId = structuredClone(h.view.data.elements[0]); sameId.x = 777;
  const other = JSON.parse(h.contents.get(h.files.b.path)); other.elements = [sameId];
  h.contents.set(h.files.b.path, JSON.stringify(other));
  await h.view.onUnloadFile(h.files.a); await h.view.onLoadFile(h.files.b);
  h.view.undo();
  assert.equal(h.view.data.elements.length, 1); assert.equal(h.view.data.elements[0].x, 777);
  console.log("✓ identical element IDs in different documents cannot cross-apply old undo commands");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.frame = 31; h.view.presentationFrame = 32;
  h.view.strokePathCache.set("old", {}); h.view.touchPointers.set(10, { x: 0, y: 0 });
  h.view.selection.setSelected(["old"]); h.view.drawingPointer = 9;
  await h.view.onLoadFile(h.files.a);
  assert.equal(h.view.frame, 0); assert.equal(h.view.presentationFrame, 0);
  assert.equal(h.view.strokePathCache.size, 0); assert.equal(h.view.touchPointers.size, 0);
  assert.equal(h.view.selection.selectedIds.size, 0); assert.equal(h.view.drawingPointer, null);
  console.log("✓ reopening the same file resets frame handles, cached geometry and input state");
}

for (const mode of ["switch", "reopen", "close"]) {
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.canvas = { clientWidth: 800, clientHeight: 600 };
  const asset = Object.assign(new TestFile(), { path: "Boards/a.assets/recovery.png" });
  h.view.app.vault.getAbstractFileByPath = path => path === asset.path ? asset : null;
  h.view.app.vault.getResourcePath = () => "resource:test";
  let pending;
  context.Image = class { naturalWidth = 800; naturalHeight = 600; set src(_value) { pending = this; } };
  try {
    const recovering = h.view.recoverImagePaths([asset.path]);
    assert.ok(pending);
    if (mode === "close") await h.view.onUnloadFile(h.files.a);
    else await h.view.onLoadFile(mode === "switch" ? h.files.b : h.files.a);
    pending.onload(); await recovering;
    assert.equal(h.view.data.elements.length, 0, "late recovery must not mutate another session");
    assert.equal(h.binaryPaths.length, 0);
  } finally { context.Image = ImageStub; }
  console.log(`✓ delayed recovery is cancelled on ${mode} without changing another session`);
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.canvas = { clientWidth: 800, clientHeight: 600 };
  const asset = Object.assign(new TestFile(), { path: "Boards/a.assets/recovery.png" });
  h.view.app.vault.getAbstractFileByPath = path => path === asset.path ? asset : null;
  h.view.app.vault.getResourcePath = () => "resource:test";
  const oldSession = h.view.boardSession.currentForFile(h.files.a);
  await h.view.onLoadFile(h.files.b);
  await h.view.recoverImagePaths([asset.path], oldSession);
  assert.equal(h.view.data.elements.length, 0);
  console.log("✓ stale recovery dialog confirmation cannot start a task on a new board");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.canvas = { clientWidth: 800, clientHeight: 600 };
  const asset = Object.assign(new TestFile(), { path: "Boards/a.assets/recovery.png" });
  h.view.app.vault.getAbstractFileByPath = path => path === asset.path ? asset : null;
  h.view.app.vault.getResourcePath = () => "resource:test";
  h.view.queueSave = () => h.view.markDirty();
  await h.view.recoverImagePaths([asset.path]);
  assert.equal(h.view.data.elements.length, 1);
  assert.equal(h.view.history.usage.undoCount, 1);
  await h.view.recoverImagePaths([asset.path]);
  assert.equal(h.view.data.elements.length, 1);
  h.view.undo();
  assert.equal(h.view.data.elements.length, 0);
  console.log("✓ recovery inserts once, saves, and records a single undoable command");
}
