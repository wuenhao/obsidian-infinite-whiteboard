import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import esbuild from "esbuild";

const BUDGETS = {
  parseMs: 80,
  serializeWarmMs: 15,
  indexMs: 25,
  queryMs: 5,
  mainJsBytes: 1_415_577 // 1.35 MiB
};

const source = `
  export { parseBoard } from './src/model/board';
  export { serializeBoard } from './src/persistence/serialization';
  export { ElementSpatialIndex } from './src/rendering/spatial-index';
  export { createLargeBoardFixture } from './tests/fixtures/large-board';
`;

const built = await esbuild.build({
  stdin: { contents: source, resolveDir: process.cwd() },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  logLevel: "silent"
});
const mod = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.floor(sorted.length / 2)].toFixed(2));
}

const board = mod.createLargeBoardFixture();
const raw = mod.serializeBoard(board);
const serializedBytes = Buffer.byteLength(raw);

// Warm up once for V8 JIT & serialization WeakMap cache
mod.parseBoard(raw);
mod.serializeBoard(board);

const parseRuns = [];
const serializeWarmRuns = [];
const serializeMutatedRuns = [];
const indexRuns = [];
const queryRuns = [];

for (let i = 0; i < 7; i++) {
  let t = performance.now();
  mod.parseBoard(raw);
  parseRuns.push(performance.now() - t);

  t = performance.now();
  mod.serializeBoard(board);
  serializeWarmRuns.push(performance.now() - t);

  // Mutate a single stroke's updatedAt to verify incremental cache hit speed
  const firstStroke = board.elements.find((e) => e.type === "stroke");
  if (firstStroke) firstStroke.updatedAt = new Date(1700000000000 + i).toISOString();
  t = performance.now();
  mod.serializeBoard(board);
  serializeMutatedRuns.push(performance.now() - t);

  const index = new mod.ElementSpatialIndex();
  t = performance.now();
  index.rebuild(board.elements);
  indexRuns.push(performance.now() - t);

  t = performance.now();
  index.query(board.elements, { minX: 0, minY: 0, maxX: 800, maxY: 600 });
  queryRuns.push(performance.now() - t);
}

const mainStat = await stat("main.js");
const summary = {
  scale: { elements: board.elements.length, points: 100000, serializedBytes },
  mediansMs: {
    parseMs: median(parseRuns),
    serializeWarmMs: median(serializeWarmRuns),
    serializeMutatedMs: median(serializeMutatedRuns),
    indexMs: median(indexRuns),
    queryMs: median(queryRuns)
  },
  mainJsBytes: mainStat.size,
  budgets: BUDGETS
};

console.log(`PERF_BUDGET_SUMMARY ${JSON.stringify(summary)}`);

assert.ok(summary.mediansMs.parseMs <= BUDGETS.parseMs, `parseMs ${summary.mediansMs.parseMs}ms > budget ${BUDGETS.parseMs}ms`);
assert.ok(summary.mediansMs.serializeWarmMs <= BUDGETS.serializeWarmMs, `serializeWarmMs ${summary.mediansMs.serializeWarmMs}ms > budget ${BUDGETS.serializeWarmMs}ms`);
assert.ok(summary.mediansMs.serializeMutatedMs <= BUDGETS.serializeWarmMs, `serializeMutatedMs ${summary.mediansMs.serializeMutatedMs}ms > budget ${BUDGETS.serializeWarmMs}ms`);
assert.ok(summary.mediansMs.indexMs <= BUDGETS.indexMs, `indexMs ${summary.mediansMs.indexMs}ms > budget ${BUDGETS.indexMs}ms`);
assert.ok(summary.mediansMs.queryMs <= BUDGETS.queryMs, `queryMs ${summary.mediansMs.queryMs}ms > budget ${BUDGETS.queryMs}ms`);
assert.ok(summary.mainJsBytes <= BUDGETS.mainJsBytes, `main.js ${summary.mainJsBytes} bytes > budget ${BUDGETS.mainJsBytes} bytes`);

console.log("✓ performance and bundle budgets passed");
