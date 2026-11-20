import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";
import { requireBranch } from "./install-safety.mjs";

await requireBranch("dev");
const target = process.argv[2] ?? "";
assert.ok(isAbsolute(target), "usage: npm run test:vault -- <absolute NEW test Vault directory>");
// Non-recursive creation refuses every existing Vault, including the daily one.
await mkdir(target);
await mkdir(join(target, ".obsidian", "plugins", "infinite-board-dev"), { recursive: true });
await mkdir(join(target, "Synthetic.assets"));
await writeFile(join(target, ".obsidian", "community-plugins.json"), "[]\n");
await writeFile(join(target, "Synthetic.assets", "sample.png"), await readFile("tests/fixtures/image-import-smoke.png"));
const now = new Date().toISOString();
await writeFile(join(target, "Synthetic.board"), JSON.stringify({
  schemaVersion: 5, updatedAt: now,
  revision: { documentId: `synthetic-${randomUUID()}`, revisionId: `revision-${randomUUID()}`, parentRevisionId: null, ancestors: [], generation: 0 },
  camera: { x: 180, y: 160, zoom: 1 },
  elements: [
    { id: "synthetic-image", type: "image", createdAt: now, updatedAt: now, path: "Synthetic.assets/sample.png", x: 0, y: 0, width: 200, height: 160, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } },
    { id: "synthetic-stroke", type: "stroke", createdAt: now, updatedAt: now, tool: "pen", color: "#202022", size: 3.6, opacity: 1,
      brush: { kind: "pen", color: "#202022", size: 3.6, opacity: 1, pressure: "strong" },
      points: [{ x: 240, y: 20, pressure: 0.3, time: 0 }, { x: 260, y: 60, pressure: 0.7, time: 20 }, { x: 300, y: 30, pressure: 0.5, time: 40 }] }
  ]
}));
console.log(`✓ created synthetic test Vault: ${target}; no user files copied; plugins initially disabled`);
