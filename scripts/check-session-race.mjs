import assert from "node:assert/strict";
import { harness, imageFile, waitFor } from "../tests/helpers/view-harness.mjs";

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
