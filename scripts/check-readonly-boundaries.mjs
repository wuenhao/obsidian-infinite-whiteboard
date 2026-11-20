import assert from "node:assert/strict";
import { harness, imageFile, fixture } from "../tests/helpers/view-harness.mjs";

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.protectConflict("test", h.view.boardSession.currentForFile(h.files.a));
  const before = JSON.stringify(h.view.data);
  await h.view.importImages([imageFile("after-conflict.png")], { x: 0, y: 0 });
  assert.equal(JSON.stringify(h.view.data), before, "conflict-protected board cannot accept imported content");
  assert.equal(h.binaryPaths.length, 0, "read-only import must not write attachments");
  console.log("✓ conflict protection blocks imports before attachment writes");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.importImages([imageFile("original.png")], { x: 0, y: 0 });
  h.view.canSave = false;
  h.view.elementClipboard = structuredClone(h.view.data.elements);
  const before = JSON.stringify(h.view.data);
  h.view.deleteSelection(); h.view.duplicateSelection(); h.view.pasteCopiedElements();
  h.view.undo(); h.view.redo(); h.view.eraseAt({ x: 0, y: 0 });
  assert.equal(JSON.stringify(h.view.data), before);
  console.log("✓ protected edit actions and history cannot change persistent elements");
}

{
  const h = harness();
  const bad = JSON.parse(fixture("a"));
  bad.elements = [{ id: "bad", type: "stroke", tool: "pen", points: [{ x: 0, y: 0, pressure: .5, time: 0 }, { x: "broken", y: 1 }] }];
  const original = JSON.stringify(bad); h.contents.set(h.files.a.path, original);
  await h.view.onLoadFile(h.files.a);
  assert.equal(h.view.canSave, false, "partially damaged stroke must not become writable");
  await h.view.saveNow();
  assert.equal(h.contents.get(h.files.a.path), original);
  console.log("✓ partially damaged strokes preserve the exact original bytes");
}

for (const path of ["/Users/private/image.png", "C:/private/image.png", "../escape.png", "a/../escape.png", "https://site/img.png", "a\\image.png"]) {
  const h = harness(); const bad = JSON.parse(fixture("a"));
  bad.elements = [{ id: "image", type: "image", path, x: 0, y: 0, width: 100, height: 100 }];
  const original = JSON.stringify(bad); h.contents.set(h.files.a.path, original);
  await h.view.onLoadFile(h.files.a); assert.equal(h.view.canSave, false);
  await h.view.saveNow(); assert.equal(h.contents.get(h.files.a.path), original);
}
console.log("✓ absolute, external and escaping image references cannot enter writable boards");
