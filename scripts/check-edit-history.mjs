import assert from "node:assert/strict";
import { harness, imageFile, TestView } from "../tests/helpers/view-harness.mjs";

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
