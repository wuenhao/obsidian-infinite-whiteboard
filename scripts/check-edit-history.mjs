import assert from "node:assert/strict";
import { harness, imageFile, TestFile, TestView } from "../tests/helpers/view-harness.mjs";

const { view, files, contents } = harness();
view.scheduleSave = () => {};
view.queueSave = TestView.prototype.queueSave.bind(view);
await view.onLoadFile(files.a);
await view.importImages([imageFile("original.png")], { x: 100, y: 100 });
const original = structuredClone(view.data.elements[0]);
await view.importImages([imageFile("second.png")], { x: 900, y: 900 });
const second = structuredClone(view.data.elements[1]);
const start = { x: 100, y: 100 };
const end = { x: 140, y: 125 };
const startPreview = () => {
  view.startSelection(7, start, false);
  view.updateSelection(end);
  assert.equal(view.data.elements[0].x, original.x + 40);
};

startPreview();
view.undo();
assert.deepEqual(Array.from(view.data.elements, element => element.id), [original.id]);
assert.deepEqual(structuredClone(view.data.elements[0]), original, "undo of an unrelated edit must not keep a temporary drag");
assert.equal(view.selection.activePointerId, null);
assert.equal(view.history.usage.undoCount, 1);

startPreview();
view.redo();
assert.equal(view.selection.activePointerId, null);
assert.deepEqual(structuredClone(view.data.elements[0]), original, "redo also cancels an unfinished drag");
assert.deepEqual(structuredClone(view.data.elements[1]), second);

startPreview();
assert.equal(view.finishSelection(end), true);
assert.equal(view.history.usage.undoCount, 3, "one completed move must produce one command");
view.undo();
assert.deepEqual(structuredClone(view.data.elements[0]), original);
view.redo();
assert.equal(view.data.elements[0].x, original.x + 40);
view.selection.setSelected([original.id]);
view.deleteSelection();
assert.deepEqual(Array.from(view.data.elements, element => element.id), [second.id]);
view.undo();
assert.deepEqual(Array.from(view.data.elements, element => element.id), [original.id, second.id]);
assert.equal(await view.saveNow(), "saved");
const saved = JSON.parse(contents.get(files.a.path));
assert.deepEqual(saved.elements.map(element => element.id), [original.id, second.id]);
assert.equal(saved.elements[0].x, original.x + 40);
console.log("✓ undo/redo discard unfinished selection previews; completed moves and deletions remain single reversible edits and save in order");

{
  const { view, files } = harness();
  view.scheduleSave = () => {};
  await view.onLoadFile(files.a);
  await view.importImages([imageFile("preview-delete.png")], start);
  const original = structuredClone(view.data.elements[0]);
  view.startSelection(9, start, false);
  view.updateSelection(end);
  assert.equal(view.data.elements[0].x, original.x + 40);
  view.deleteSelection();
  assert.equal(view.selection.activePointerId, null, "delete ends the temporary drag");
  assert.equal(view.data.elements.length, 0);
  view.undo();
  assert.deepEqual(structuredClone(view.data.elements[0]), original, "undo restores committed geometry, not the drag preview");
  console.log("✓ deleting during a drag cancels the preview and undo restores the committed geometry");
}

{
  const { view, files } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  await view.onLoadFile(files.a);
  await view.importImages([imageFile("empty-history.png")], start);
  view.history.clear();
  assert.equal(await view.saveNow(), "saved");
  const before = JSON.stringify(view.data.elements);
  const revision = view.revision;
  view.startSelection(8, start, false);
  view.updateSelection(end);
  view.undo();
  assert.equal(JSON.stringify(view.data.elements), before);
  assert.equal(view.selection.activePointerId, null);
  assert.equal(view.dirty, false, "cancelling a preview with empty history must not create a persistent change");
  assert.equal(view.revision, revision);
  assert.equal(await view.saveNow(), "clean");
  assert.equal(view.history.usage.undoCount, 0);
  assert.equal(view.history.usage.redoCount, 0);
  console.log("✓ cancelling a preview with empty history leaves document revision and save state clean");
}

{
  // M09: duplicate remaps internal connector endpoint IDs and clears external bindings
  const { view, files } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  await view.onLoadFile(files.a);
  const now = "2026-12-26T00:00:00.000Z";
  const nodeA = { id: "node-a", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 0, y: 0, width: 120, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 };
  const nodeB = { id: "node-b", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 300, y: 0, width: 120, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 };
  const arrow = { id: "arrow-ab", type: "shape", kind: "arrow", createdAt: now, updatedAt: now, x: 120, y: 30, width: 180, height: 0, rotation: 0, strokeColor: "#111", strokeWidth: 2, startElementId: "node-a", endElementId: "node-b", routing: "orthogonal" };
  view.data.elements.push(nodeA, nodeB, arrow);
  view.spatialIndex.rebuild(view.data.elements);
  view.selection.setSelected(["node-a", "node-b", "arrow-ab"]);
  view.duplicateSelection();
  assert.equal(view.data.elements.length, 6);
  const [dupA, dupB, dupArrow] = view.data.elements.slice(3);
  assert.equal(dupArrow.startElementId, dupA.id, "M09: duplicated arrow must point to duplicated start node");
  assert.equal(dupArrow.endElementId, dupB.id, "M09: duplicated arrow must point to duplicated end node");
  assert.notEqual(dupA.id, nodeA.id);
  assert.notEqual(dupB.id, nodeB.id);
  // Duplicating connector alone clears external bindings & orthogonal routing
  view.selection.setSelected(["arrow-ab"]);
  view.duplicateSelection();
  const standaloneArrow = view.data.elements[6];
  assert.equal(standaloneArrow.startElementId, undefined, "M09: standalone duplicated arrow must clear startElementId");
  assert.equal(standaloneArrow.endElementId, undefined, "M09: standalone duplicated arrow must clear endElementId");
  assert.equal(standaloneArrow.routing, undefined, "M09: standalone duplicated arrow must clear orthogonal routing");
  console.log("✓ M09 duplicating connectors remaps internal endpoints and detaches external bindings");
}

{
  // M16: finishSelection updates spatialIndex to final drop position
  const { view, files } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  await view.onLoadFile(files.a);
  await view.importImages([imageFile("drag-sync.png")], { x: 100, y: 100 });
  const movedId = view.data.elements[0].id;
  view.startSelection(12, { x: 100, y: 100 }, false);
  view.updateSelection({ x: 600, y: 600 });
  assert.equal(view.finishSelection({ x: 600, y: 600 }), true);
  const atOld = view.spatialIndex.query(view.data.elements, { minX: 90, minY: 90, maxX: 110, maxY: 110 });
  const atNew = view.spatialIndex.query(view.data.elements, { minX: 590, minY: 590, maxX: 610, maxY: 610 });
  assert.equal(atOld.some((e) => e.id === movedId), false, "M16: old drag start must no longer hit moved element");
  assert.equal(atNew.some((e) => e.id === movedId), true, "M16: final drop position must hit moved element in spatialIndex");
  console.log("✓ M16 completed selection drag syncs spatial index to final position");
}

{
  // M17: group/ungroup participate in unified undo/redo + marquee expands partial group
  const { view, files } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  view.plugin.saveSettings = async () => {};
  await view.onLoadFile(files.a);
  const now = "2026-12-26T00:00:00.000Z";
  const a = { id: "g-a", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 0, y: 0, width: 80, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 };
  const b = { id: "g-b", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 400, y: 0, width: 80, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 };
  view.data.elements.push(a, b);
  view.spatialIndex.rebuild(view.data.elements);
  view.selection.setSelected(["g-a", "g-b"]);
  view.selectionActions.groupSelection();
  assert.equal(view.selectionActions.isSelectionGrouped(), true);
  // Marquee around only g-a must expand to include g-b
  view.plugin.settings.selectionMode = "rectangle";
  view.selection.clear();
  view.startSelection(21, { x: -20, y: -20 }, false);
  view.updateSelection({ x: 100, y: 100 });
  view.finishSelection({ x: 100, y: 100 });
  assert.equal(view.selection.selectedIds.has("g-a"), true);
  assert.equal(view.selection.selectedIds.has("g-b"), true, "M17: marquee selecting one member must expand to full group");
  // Undo group -> ungrouped; redo group -> grouped
  view.undo();
  assert.equal(view.selectionActions.isSelectionGrouped(), false, "M17: undo must revert groupSelection");
  view.redo();
  view.selection.setSelected(["g-a"]);
  assert.equal(view.selectionActions.isSelectionGrouped(), true, "M17: redo must restore groupSelection");
  // Ungroup -> undo restores group
  view.selectionActions.ungroupSelection();
  assert.equal(view.selectionActions.isSelectionGrouped(), false);
  view.undo();
  view.selection.setSelected(["g-a"]);
  assert.equal(view.selectionActions.isSelectionGrouped(), true, "M17: undo must revert ungroupSelection");
  console.log("✓ M17 group/ungroup undo/redo and marquee group expansion work cleanly");
}

{
  // M15: onUnloadFile disposes shapeBarView, quickAddView, phoneAnnotateBarView
  const { view, files } = harness();
  await view.onLoadFile(files.a);
  let disposedShape = 0;
  let disposedQuick = 0;
  let disposedPhone = 0;
  view.shapeBarView = { setConnectModeActive() {}, dispose() { disposedShape += 1; } };
  view.quickAddView = { dispose() { disposedQuick += 1; } };
  view.phoneAnnotateBarView = { dispose() { disposedPhone += 1; } };
  await view.onUnloadFile(files.a);
  assert.equal(disposedShape, 1, "M15: onUnloadFile must dispose shapeBarView");
  assert.equal(disposedQuick, 1, "M15: onUnloadFile must dispose quickAddView");
  assert.equal(disposedPhone, 1, "M15: onUnloadFile must dispose phoneAnnotateBarView");
  assert.equal(view.shapeBarView, null);
  assert.equal(view.quickAddView, null);
  assert.equal(view.phoneAnnotateBarView, null);
  console.log("✓ M15 onUnloadFile disposes shapeBarView, quickAddView, and phoneAnnotateBarView");
}

{
  // M21: commitTextEdit auto-grows text height atomically with text in one undoable command
  const { view, files } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  await view.onLoadFile(files.a);
  const now = "2026-12-26T00:00:00.000Z";
  const textEl = { id: "m21-text", type: "text", variant: "text", createdAt: now, updatedAt: now, x: 10, y: 10, width: 240, height: 68, rotation: 0, text: "Hi", fontSize: 16, color: "#111" };
  view.data.elements.push(textEl);
  view.spatialIndex.rebuild(view.data.elements);
  const longText = Array.from({ length: 8 }, (_, i) => `Line ${i + 1}: Long note content that should expand box height`).join("\n");
  view.selectionActions.commitTextEdit("m21-text", longText);
  const grown = view.data.elements[0];
  assert.equal(grown.text, longText);
  assert.ok(grown.height > 150, `M21: text height must grow past 150, got ${grown.height}`);
  view.undo();
  assert.equal(view.data.elements[0].text, "Hi");
  assert.equal(view.data.elements[0].height, 68, "M21: undo must restore original height 68");
  console.log("✓ M21 commitTextEdit auto-grows long text height in a single undoable command");
}

{
  // M22: vault rename rebinds unlocked note card on writable v6 board, leaves legacy unedited board untouched (B01)
  const { view, files, contents, writes } = harness();
  view.scheduleSave = () => {};
  view.queueSave = TestView.prototype.queueSave.bind(view);
  const listeners = new Map();
  view.app.vault.on = (name, cb) => { listeners.set(name, cb); return {}; };
  await view.onOpen();
  await view.onLoadFile(files.a);
  const now = "2026-12-26T00:00:00.000Z";
  view.data.elements.push({ id: "nc-1", type: "note", createdAt: now, updatedAt: now, path: "Notes/old.md", title: "old", x: 0, y: 0, width: 260, height: 156, rotation: 0 });
  const renamedMd = Object.assign(new TestFile(), { path: "Notes/new.md", basename: "new", extension: "md" });
  listeners.get("rename")(renamedMd, "Notes/old.md");
  assert.equal(view.data.elements[0].path, "Notes/new.md");
  assert.equal(view.data.elements[0].title, "new");
  view.undo();
  assert.equal(view.data.elements[0].path, "Notes/old.md");
  assert.equal(view.data.elements[0].title, "old");

  // Unedited legacy board (sourceSchemaVersion < SCHEMA_VERSION) must NOT be mutated or written on external rename (B01)
  view.syncController.sourceSchemaVersion = 5;
  view.syncController.state.initialize(contents.get(files.a.path));
  writes.length = 0;
  listeners.get("rename")(renamedMd, "Notes/old.md");
  assert.equal(view.data.elements[0].path, "Notes/old.md", "M22/B01: unedited legacy board must not mutate on external rename");
  assert.equal(view.dirty, false);
  assert.equal(writes.length, 0);

  // Also verify NotePreviewCache discards stale in-flight reads after invalidate and clear
  const noteFile = Object.assign(new TestFile(), { path: "Notes/stale.md", basename: "stale", extension: "md" });
  const resolvers = [];
  let notifyCount = 0;
  view.notePreviews.onLoaded = () => { notifyCount += 1; };
  view.app.vault.getAbstractFileByPath = (p) => (p === "Notes/stale.md" ? noteFile : null);
  view.app.vault.cachedRead = () => new Promise((resolve) => { resolvers.push(resolve); });
  assert.equal(view.notePreviews.ensure("Notes/stale.md"), undefined);
  view.notePreviews.invalidate("Notes/stale.md");
  resolvers[0]("stale after invalidate");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(view.notePreviews.get("Notes/stale.md"), undefined, "M22: stale read after invalidate must be discarded");
  assert.equal(notifyCount, 0);
  assert.equal(view.notePreviews.ensure("Notes/stale.md"), undefined);
  view.notePreviews.clear();
  resolvers[1]("stale after clear");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(view.notePreviews.get("Notes/stale.md"), undefined, "M22: stale read after clear must be discarded");
  assert.equal(notifyCount, 0);

  console.log("✓ M22 note card rename rebinds undoably on v6, preserves B01 on legacy boards, and guards stale preview reads");
}

// MAJOR-04, MAJOR-05, MAJOR-06
{
  const { view, files, contents, writes } = harness();
  const baseBoard = JSON.parse(contents.get(files.a.path));
  const now = "2026-12-26T00:00:00.000Z";
  baseBoard.elements = [
    { id: "m04-a", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 0, y: 0, width: 100, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 },
    { id: "m04-b", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now, x: 140, y: 0, width: 100, height: 60, rotation: 0, strokeColor: "#111", strokeWidth: 2 },
    { id: "m05-t", type: "text", variant: "text", createdAt: now, updatedAt: now, x: 0, y: 120, width: 160, height: 40, rotation: 0, text: "很长的未修改文本内容测试", fontSize: 18, color: "#111" }
  ];
  contents.set(files.a.path, JSON.stringify(baseBoard));
  await view.onLoadFile(files.a);
  view.plugin.saveSettings = async () => {};
  writes.length = 0;

  // MAJOR-04: group, ungroup, undo, redo must NOT dirty board or trigger board saves
  view.selection.setSelected(["m04-a", "m04-b"]);
  view.selectionActions.groupSelection();
  assert.equal(view.dirty, false, "MAJOR-04: grouping must not dirty .board");
  view.undo();
  assert.equal(view.dirty, false, "MAJOR-04: undoing group must not dirty .board");
  view.redo();
  assert.equal(view.dirty, false, "MAJOR-04: redoing group must not dirty .board");
  view.selection.setSelected(["m04-a", "m04-b"]);
  view.selectionActions.ungroupSelection();
  assert.equal(view.dirty, false, "MAJOR-04: ungrouping must not dirty .board");
  assert.equal(writes.length, 0, "MAJOR-04: settings-only group commands must perform zero .board writes");

  // MAJOR-05: committing unchanged text must NOT resize height or dirty board
  const origHeight = view.data.elements[2].height;
  assert.equal(view.selectionActions.commitTextEdit("m05-t", "很长的未修改文本内容测试"), true);
  assert.equal(view.data.elements[2].height, origHeight, "MAJOR-05: unchanged text must not auto-grow");
  assert.equal(view.dirty, false, "MAJOR-05: unchanged text must not dirty board");

  // MAJOR-06: invalidating 100 unrelated Markdown files allocates zero entries
  for (let i = 0; i < 100; i++) view.notePreviews.invalidate(`Notes/unrelated-${i}.md`);
  assert.equal(view.notePreviews.pendingTokens.size, 0, "MAJOR-06: unrelated invalidations must not retain entries");
  console.log("✓ MAJOR-04 settings-only group commands, MAJOR-05 unchanged text no-op, MAJOR-06 bounded NotePreviewCache tokens");
}
