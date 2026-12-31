import assert from "node:assert/strict";
import { context, deferred, harness, imageFile, waitFor } from "../tests/helpers/view-harness.mjs";

for (const outcome of ["local-save", "external-reload", "intermediate", "stale-error", "divergent", "real-rollback"]) {
  const { view, files, contents, created } = harness();
  await view.onLoadFile(files.a);
  const session = view.boardSession.currentForFile(files.a);
  const baseline = contents.get(files.a.path);
  const gate = deferred();
  const read = view.app.vault.read;
  view.app.vault.read = async () => {
    const raw = await gate.promise;
    if (outcome === "stale-error") throw new Error("late read failure");
    return raw;
  };
  const delayed = view.checkExternalModify(files.a, session);
  view.app.vault.read = read;
  let stale = baseline;
  if (outcome !== "local-save" && outcome !== "real-rollback") {
    const newer = JSON.parse(baseline);
    newer.revision = { ...newer.revision, revisionId: "a-child", parentRevisionId: "a-root", ancestors: ["a-root"], generation: 1 };
    if (outcome === "intermediate" || outcome === "divergent") {
      stale = JSON.stringify(newer);
      const parent = outcome === "intermediate" ? "a-child" : "a-sibling";
      newer.revision = { ...newer.revision, revisionId: "a-latest", parentRevisionId: parent, ancestors: [parent, "a-root"], generation: 2 };
    }
    contents.set(files.a.path, JSON.stringify(newer));
    await view.checkExternalModify(files.a, session);
  } else {
    await view.importImages([imageFile("added.png")], { x: 40, y: 60 });
    assert.equal(await view.saveNow(), "saved");
  }
  const latest = contents.get(files.a.path);
  const rollback = outcome === "real-rollback";
  if (rollback) contents.set(files.a.path, baseline);
  gate.resolve(stale);
  await delayed;
  const copies = created.filter(path => path.endsWith(".board"));
  const conflict = rollback || outcome === "divergent";
  assert.equal(view.conflictDetected, conflict, outcome);
  assert.equal(view.canSave, !conflict, outcome);
  assert.equal(copies.length, conflict ? 2 : 0, outcome);
  assert.equal(contents.get(files.a.path), rollback ? baseline : latest);
  if (conflict) assert.ok(copies.some(path => contents.get(path) === stale));
  if (rollback) {
    assert.ok(copies.some(path => JSON.parse(contents.get(path)).elements.length === 1));
  }
  console.log("✓ external read across a revision change:", outcome);
}

// P1-01: 3-way interleaving where the 2nd confirmation read is ALSO superseded by a newer revision
{
  const { view, files, contents, created } = harness();
  await view.onLoadFile(files.a);
  const session = view.boardSession.currentForFile(files.a);
  const v0 = contents.get(files.a.path);
  const makeChild = (base, id, parent, ancestors, gen) => {
    const obj = JSON.parse(base);
    obj.revision = { ...obj.revision, revisionId: id, parentRevisionId: parent, ancestors, generation: gen };
    return JSON.stringify(obj);
  };
  const v1 = makeChild(v0, "a-v1", "a-root", ["a-root"], 1);
  const v2 = makeChild(v1, "a-v2", "a-v1", ["a-v1", "a-root"], 2);
  const gate1 = deferred();
  const gate2 = deferred();
  const gate2Started = deferred();
  const origRead = view.app.vault.read;
  view.app.vault.read = () => gate1.promise;
  const delayedA = view.checkExternalModify(files.a, session);
  // B advances disk + view to V1 while A's 1st read is pending
  view.app.vault.read = origRead;
  contents.set(files.a.path, v1);
  await view.checkExternalModify(files.a, session);
  // A's 1st read returns stale V0 -> triggers A's 2nd confirmation read (gate2)
  view.app.vault.read = () => {
    gate2Started.resolve();
    return gate2.promise;
  };
  gate1.resolve(v0);
  await waitFor(gate2Started.promise, "P1-01 A 2nd confirmation read");
  // C advances disk + view to V2 while A's 2nd read is pending
  view.app.vault.read = origRead;
  contents.set(files.a.path, v2);
  await view.checkExternalModify(files.a, session);
  // A's 2nd read returns stale V1 -> MUST NOT misclassify as rollback conflict!
  gate2.resolve(v1);
  await delayedA;
  assert.equal(view.conflictDetected, false, "P1-01: superseded 2nd read must NOT trigger conflict");
  assert.equal(view.canSave, true, "P1-01: board must stay writable");
  assert.equal(created.filter(p => p.endsWith(".board")).length, 0, "P1-01: no spurious conflict copies");
  assert.equal(contents.get(files.a.path), v2);
  // Verify a genuine rollback from V2 back to V1 AFTER advancement settles IS still protected!
  view.app.vault.read = origRead;
  contents.set(files.a.path, v1);
  await view.checkExternalModify(files.a, session);
  assert.equal(view.conflictDetected, true, "P1-01: genuine rollback after stabilization MUST protect conflict");
  assert.equal(view.canSave, false);
  assert.equal(created.filter(p => p.endsWith(".board")).length, 2);
  console.log("✓ P1-01 3-way superseded confirmation read avoids false conflict while genuine rollback still protects");
}

{
  const { view, files, binaryPaths, notices, delayBinaryWrite, activateOtherLeaf } = harness();
  await view.onOpen();
  await view.onLoadFile(files.a);
  const { gate, started } = delayBinaryWrite();
  const importing = view.importImages([imageFile("one.png"), imageFile("two.png")], { x: 50, y: 60 });
  await waitFor(started.promise, "inactive leaf attachment write");
  activateOtherLeaf();
  gate.resolve();
  await importing;
  assert.equal(view.data.elements.length, 0);
  assert.equal(binaryPaths.length, 1);
  assert.ok(notices.some((message) => message.includes("Boards/a.assets")));
  console.log("✓ switching to another Obsidian tab cancels the old view's import");
}

{
  const { view, files, binaryPaths, notices, loggedErrors } = harness();
  await view.onLoadFile(files.a);
  await view.importImages([
    imageFile("one.png"),
    { name: "notes.txt", type: "text/plain", arrayBuffer: async () => new ArrayBuffer(1) }
  ], { x: 50, y: 60 });
  assert.equal(view.data.elements.length, 1);
  assert.equal(binaryPaths.length, 1);
  assert.equal(loggedErrors.length, 1);
  assert.equal(loggedErrors[0][1], "notes.txt");
  assert.ok(notices.some((message) => message.includes("1 张失败")));
  const undone = view.history.undo(view.data);
  assert.equal(undone.elements.length, 0);
  assert.equal(binaryPaths.length, 1, "undo must not delete the attachment");
  console.log("✓ partial batch failure keeps one undoable success and retains its attachment");
}

{
  const { view, files, binaryPaths, notices, delayBinaryWrite } = harness();
  await view.onLoadFile(files.a);
  const { gate, started } = delayBinaryWrite();
  const importing = view.importImages([imageFile("one.png"), imageFile("two.png")], { x: 50, y: 60 });
  await waitFor(started.promise, "switch test attachment write");
  await view.onLoadFile(files.b);
  gate.resolve();
  await importing;
  assert.equal(view.data.revision.documentId, "b");
  assert.equal(view.data.elements.length, 0);
  assert.equal(binaryPaths.length, 1);
  assert.ok(binaryPaths[0].startsWith("Boards/a.assets/"));
  assert.ok(notices.some((message) => message.includes("Boards/a.assets") && message.includes("检查并恢复")));
  console.log("✓ switched-board image import leaves only a recoverable original attachment");
}

{
  const { view, files, binaryPaths, notices, delayBinaryWrite } = harness();
  await view.onLoadFile(files.a);
  const { gate, started } = delayBinaryWrite();
  const importing = view.importImages([imageFile("one.png"), imageFile("two.png")], { x: 50, y: 60 });
  await waitFor(started.promise, "close test attachment write");
  await view.onUnloadFile(files.a);
  assert.equal(view.file, null, "closing the page must not wait for a large image write");
  gate.resolve();
  await importing;
  assert.equal(view.data.elements.length, 0);
  assert.equal(binaryPaths.length, 1);
  assert.ok(notices.some((message) => message.includes("Boards/a.assets")));
  console.log("✓ closing a board stops later images without deleting the in-flight attachment");
}

{
  const { view, files, binaryPaths, notices, delayBinaryWrite } = harness();
  await view.onLoadFile(files.a);
  const { gate, started } = delayBinaryWrite();
  const importing = view.importImages([imageFile("one.png"), imageFile("two.png")], { x: 50, y: 60 });
  await waitFor(started.promise, "rename and close attachment write");
  files.a.path = "Boards/renamed.board";
  files.a.basename = "renamed";
  await view.onUnloadFile(files.a);
  gate.resolve();
  await importing;
  assert.equal(view.data.elements.length, 0);
  assert.equal(binaryPaths.length, 1);
  assert.ok(binaryPaths[0].startsWith("Boards/a.assets/"));
  assert.ok(notices.some((message) => message.includes("Boards/a.assets") && message.includes("旧附件目录")));
  console.log("✓ rename plus close reports the exact old attachment folder");
}

{
  const { view, files, binaryPaths, delayBinaryWrite } = harness();
  await view.onLoadFile(files.a);
  const { gate, started } = delayBinaryWrite();
  const importing = view.importImages([imageFile("one.png")], { x: 50, y: 60 });
  await waitFor(started.promise, "rename test attachment write");
  files.a.path = "Boards/renamed.board";
  files.a.basename = "renamed";
  gate.resolve();
  await importing;
  assert.equal(view.data.elements.length, 1);
  assert.equal(view.data.elements[0].path, binaryPaths[0]);
  assert.ok(binaryPaths[0].startsWith("Boards/a.assets/"));
  console.log("✓ renaming the current board keeps its original attachment reference");
}

{
  const { view, files, contents, created, delayRead } = harness();
  await view.onLoadFile(files.a);
  const token = view.boardSession.currentForFile(files.a);
  const gate = delayRead();
  const oldExternal = view.checkExternalModify(files.a, token);
  await view.onLoadFile(files.b);
  const newer = JSON.parse(contents.get(files.a.path));
  newer.camera.x = 77;
  newer.revision = {
    documentId: "a", revisionId: "a-child", parentRevisionId: "a-root", ancestors: ["a-root"], generation: 1
  };
  gate.resolve(JSON.stringify(newer));
  await oldExternal;
  assert.equal(view.data.revision.documentId, "b");
  assert.equal(view.data.camera.x, 0);
  assert.deepEqual(created, []);
  console.log("✓ delayed external update cannot reload or protect the next board");
}

{
  const { view, files, contents, writes, delayRead } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 12;
  view.markDirty();
  const gate = delayRead();
  const oldSave = view.saveNow();
  await view.onLoadFile(files.b);
  gate.resolve(contents.get(files.a.path));
  await oldSave;
  assert.equal(view.data.revision.documentId, "b");
  assert.equal(view.saveState.lastSavedContent, contents.get(files.b.path));
  assert.deepEqual(writes, []);
  console.log("✓ delayed old-board read cannot save or change the new board");
}

{
  const { view, files, contents, writes, delayWrite } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 12;
  view.markDirty();
  const { gate, started } = delayWrite();
  const oldSave = view.saveNow();
  await waitFor(started.promise, "old-board modify");
  await view.onLoadFile(files.b);
  gate.resolve();
  await oldSave;
  assert.equal(view.data.revision.documentId, "b");
  assert.equal(view.saveState.lastSavedContent, contents.get(files.b.path));
  assert.deepEqual(writes, [files.a.path]);
  console.log("✓ delayed old-board write completes only against its original file");
}

{
  const { view, files, contents, delayWrite } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 12;
  view.markDirty();
  const { gate, started } = delayWrite();
  const save = view.saveNow();
  await waitFor(started.promise, "unload test modify");
  const unload = view.onUnloadFile(files.a);
  await Promise.resolve();
  assert.equal(view.file, files.a, "unload must wait for the active write");
  gate.resolve();
  await Promise.all([save, unload]);
  assert.equal(view.file, null);
  assert.equal(JSON.parse(contents.get(files.a.path)).revision.generation, 1);
  console.log("✓ unload waits for its in-flight write before releasing the file");
}

{
  const { view, files } = harness();
  delete view.traceInput;
  await view.onLoadFile(files.a);
  view.data.camera.x = 24;
  view.markDirty();
  view.syncController.saveTimer = 0;
  view.finishActiveInput(false);
  assert.ok(view.syncController.saveTimer !== 0, "M01: non-mutating finishActiveInput(false) must restore pending auto-save when dirty");
  view.syncController.clearTimers();
  console.log("✓ M01 non-mutating input restores pending auto-save on dirty board");
}

{
  const { view, files, contents, delayRead } = harness();
  await view.onLoadFile(files.a);
  const token = view.boardSession.currentForFile(files.a);
  contents.set(files.a.path, "");
  const gate = delayRead();
  const ext = view.checkExternalModify(files.a, token);
  gate.resolve("");
  await ext;
  assert.equal(view.syncController.loadFailed, true, "M02: truncated empty external file must enter loadFailed");
  assert.equal(view.canSave, false, "M02: truncated empty external file must enter read-only mode");
  console.log("✓ M02 externally truncated empty file triggers read-only protection");
}

{
  const { view, files, contents, delayWrite } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 33;
  view.markDirty();
  const { gate, started } = delayWrite();
  const oldSave = view.saveNow();
  await waitFor(started.promise, "M04 unload race write");
  const delayedUnload = view.onUnloadFile(files.a);
  await Promise.resolve();
  await view.onLoadFile(files.b);
  gate.resolve();
  await Promise.all([oldSave, delayedUnload]);
  assert.equal(view.file, files.b, "M04: delayed unload of A must not clear newly loaded file B");
  assert.equal(view.data.revision.documentId, "b", "M04: delayed unload of A must not overwrite B data");
  assert.equal(JSON.parse(contents.get(files.b.path)).camera.x, 0);
  console.log("✓ M04 delayed unload of A does not tear down newly loaded B");
}

{
  const { view, files, binaryPaths } = harness();
  await view.onLoadFile(files.a);
  const readGate = deferred();
  const prevNavigator = context.navigator;
  const prevFile = context.File;
  context.File = class FileStub {
    constructor(parts, name, opts) { this.parts = parts; this.name = name; this.type = opts?.type ?? ""; }
    async arrayBuffer() { return new ArrayBuffer(4); }
  };
  context.navigator = {
    clipboard: {
      read: () => readGate.promise
    }
  };
  try {
    const pasting = view.pasteController.importFromClipboard();
    await view.onLoadFile(files.b);
    readGate.resolve([{
      types: ["image/png"],
      getType: async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })
    }]);
    await pasting;
    assert.equal(view.data.revision.documentId, "b");
    assert.equal(view.data.elements.length, 0, "M05: clipboard read started on A must not import into B");
    assert.equal(binaryPaths.length, 0, "M05: stale clipboard read must not write attachment");
  } finally {
    context.navigator = prevNavigator;
    context.File = prevFile;
  }
  console.log("✓ M05 stale clipboard read started on A does not import into B");
}

// BLOCKER-01: A edits (rev 10, save in-flight) -> edits again (rev 11) -> onUnloadFile -> B opens -> A's rev 11 MUST be preserved
{
  const { view, files, contents, delayWrite } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 10;
  view.markDirty();
  const { gate, started } = delayWrite();
  const oldSave = view.saveNow();
  await waitFor(started.promise, "BLOCKER-01 rev 10 save");
  view.data.elements.push({
    id: "a-rev-11", type: "stroke", tool: "pen", color: "#111", size: 3,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [{ x: 1, y: 2, pressure: 0.5, time: 0 }]
  });
  view.markDirty();
  const delayedUnload = view.onUnloadFile(files.a);
  await Promise.resolve();
  await view.onLoadFile(files.b);
  gate.resolve();
  await Promise.all([oldSave, delayedUnload]);
  assert.equal(view.file, files.b, "BLOCKER-01: B must remain active");
  assert.equal(view.data.revision.documentId, "b");
  assert.equal(JSON.parse(contents.get(files.b.path)).elements.length, 0, "BLOCKER-01: B must not be contaminated");
  const recoveryFiles = [...contents.entries()].filter(([path, raw]) => path !== files.a.path && path !== files.b.path && raw.includes("a-rev-11"));
  assert.equal(recoveryFiles.length, 1, "BLOCKER-01: A's detached final edit (a-rev-11) must be saved to a recovery copy");
  console.log("✓ BLOCKER-01 detached unload preserves A's final edit (rev 11) without contaminating B");
}

// BLOCKER-01 fallback: when detached recovery copy creation also fails, unsavedRecovery retains A's rev 11
{
  const { view, files, contents, delayWrite } = harness();
  await view.onLoadFile(files.a);
  view.data.camera.x = 10;
  view.markDirty();
  const { gate, started } = delayWrite();
  const oldSave = view.saveNow();
  await waitFor(started.promise, "BLOCKER-01 fallback rev 10 save");
  view.data.elements.push({
    id: "a-rev-11-mem", type: "stroke", tool: "pen", color: "#111", size: 3,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [{ x: 3, y: 4, pressure: 0.5, time: 0 }]
  });
  view.markDirty();
  const origCreate = view.app.vault.create;
  view.app.vault.create = async () => { throw new Error("disk full"); };
  const delayedUnload = view.onUnloadFile(files.a);
  await Promise.resolve();
  await view.onLoadFile(files.b);
  gate.resolve();
  await Promise.all([oldSave, delayedUnload]);
  view.app.vault.create = origCreate;
  assert.equal(view.file, files.b, "BLOCKER-01 fallback: B must stay open and unharmed");
  const retained = view.plugin.unsavedRecovery.list().find((s) => s.raw.includes("a-rev-11-mem"));
  assert.ok(retained, "BLOCKER-01 fallback: unsavedRecovery must retain A's final edit when recovery copy write fails");
  assert.equal(JSON.parse(contents.get(files.b.path)).elements.length, 0);
  console.log("✓ BLOCKER-01 fallback captures detached edit into unsavedRecovery when Vault create fails");
}
