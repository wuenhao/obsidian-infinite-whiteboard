import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { relative } from "node:path";
import esbuild from "esbuild";

const base = process.argv[2] ?? "02253e1";
assert.match(base, /^[a-zA-Z0-9._/-]+$/, "invalid local comparison revision");
const source = `export { parseBoard } from './src/model/board'; export { serializeBoard } from './src/persistence/serialization'; export { ElementSpatialIndex } from './src/rendering/spatial-index'; export { createLargeBoardFixture } from './tests/fixtures/large-board';`;
async function load(baseline) {
  const result = await esbuild.build({
    stdin: { contents: source, resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent",
    plugins: baseline ? [{ name: "local-git-baseline", setup(build) {
      build.onLoad({ filter: /\.ts$/ }, args => ({ contents: execFileSync("git", ["show", `${base}:${relative(process.cwd(), args.path)}`], { encoding: "utf8" }), loader: "ts" }));
    } }] : []
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
function measure(module) {
  const board = module.createLargeBoardFixture(), raw = module.serializeBoard(board);
  const times = { parse: [], serialize: [], index: [], query: [] };
  for (let run = 0; run < 9; run++) {
    let start = performance.now(); module.parseBoard(raw); const parse = performance.now() - start;
    start = performance.now(); module.serializeBoard(board); const serialize = performance.now() - start;
    const index = new module.ElementSpatialIndex(); start = performance.now(); index.rebuild(board.elements); const build = performance.now() - start;
    start = performance.now(); index.query(board.elements, { minX: 0, minY: 0, maxX: 800, maxY: 600 }); const query = performance.now() - start;
    if (run > 1) { times.parse.push(parse); times.serialize.push(serialize); times.index.push(build); times.query.push(query); }
  }
  return { serializedBytes: Buffer.byteLength(raw), mediansMs: Object.fromEntries(Object.entries(times).map(([name, values]) => [name, Number(values.sort((a,b) => a-b)[3].toFixed(2))])) };
}
console.log(JSON.stringify({ scale: { strokes: 1500, points: 100000, images: 20 }, localBaseline: base, baseline: measure(await load(true)), current: measure(await load(false)), evidence: "Node median of seven warm runs; not device frame latency" }, null, 2));
