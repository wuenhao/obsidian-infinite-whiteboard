import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { smoothCenterline, pressureOutline } = await loadTypescript("src/rendering/stroke-geometry.ts");
const samples = JSON.parse(await readFile("tests/fixtures/stroke-display-reference.json", "utf8"));
const digest = points => createHash("sha256").update(JSON.stringify(points.map(point =>
  [point.x, point.y, point.pressure, point.time].map(value => Math.round(value * 1e6) / 1e6)))).digest("hex");
for (const sample of samples) {
  assert.equal(digest(smoothCenterline(sample.points)), sample.centerline, `${sample.name} centerline changed`);
  assert.equal(digest(pressureOutline(sample.points, 3.6, "strong")), sample.outline, `${sample.name} pressure outline changed`);
}
console.log("✓ baseline corner, hook, curve and jitter samples retain centerline and pressure geometry to 1e-6");
