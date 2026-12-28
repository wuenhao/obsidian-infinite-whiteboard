import assert from "node:assert/strict";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";
import { harness } from "../tests/helpers/view-harness.mjs";

const { elementBounds, unionBounds } = await loadTypescript("src/selection/geometry.ts");
for (const count of [100000, 201000, 1000000]) {
  const stroke = { id: "long", type: "stroke", tool: "pen", color: "#202022", size: 4,
    points: Array.from({ length: count }, (_, index) => ({ x: index, y: index % 31, pressure: .5, time: index })) };
  const bounds = elementBounds(stroke);
  assert.deepEqual(bounds, { minX: -2, minY: -2, maxX: count + 1, maxY: 32 });
  const h = harness(); await h.view.onLoadFile(h.files.a); h.view.data.elements = [stroke];
  assert.deepEqual(JSON.parse(JSON.stringify(h.view.contentBounds())), bounds);
  console.log(`✓ ${count} samples support element and complete-board bounds without argument expansion`);
}
const image = { id: "rotated", type: "image", x: 0, y: 0, width: 200, height: 100, rotation: 90 };
const bounds = unionBounds([image]);
assert.ok(Math.abs(bounds.minX - 50) < 1e-8); assert.ok(Math.abs(bounds.minY + 50) < 1e-8);
assert.ok(Math.abs(bounds.maxX - 150) < 1e-8); assert.ok(Math.abs(bounds.maxY - 150) < 1e-8);
const h = harness(); await h.view.onLoadFile(h.files.a); h.view.data.elements = [image];
const fit = h.view.contentBounds(); assert.ok(Math.abs(fit.minX - 50) < 1e-8); assert.ok(Math.abs(fit.minY + 50) < 1e-8);
assert.equal(unionBounds([]), null);
console.log("✓ fit-content uses actual rotated image bounds and handles empty boards");
{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.selection.start([], [], 1, { x: 0, y: 0 }, 1, false, "lasso");
  h.view.selection.drag.lasso = Array.from({ length: 201000 }, (_, index) => ({ x: index, y: index % 31 }));
  assert.equal(h.view.selectionCandidates({ x: 210000, y: 20 }).length, 0);
  console.log("✓ a 201000-point lasso candidate query avoids unbounded argument expansion");
}
