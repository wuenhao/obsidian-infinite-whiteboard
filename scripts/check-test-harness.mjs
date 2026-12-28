import assert from "node:assert/strict";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { test, completeTests } = await loadTypescript("tests/test-harness.ts");
let finish;
const gate = new Promise(resolve => { finish = resolve; });
let completed = false;
test("async harness verification", async () => { await gate; completed = true; });
const waiting = completeTests();
assert.equal(completed, false);
finish(); await waiting; assert.equal(completed, true);
const fresh = await loadTypescript("tests/test-harness.ts");
// Same module URL may be cached, but Promise.all must still reject a new failure.
fresh.test("intentional async rejection", async () => { await Promise.resolve(); throw new Error("expected delayed assertion"); });
await assert.rejects(fresh.completeTests(), /expected delayed assertion/);
console.log("✓ async test completion is awaited and delayed assertion failure rejects the suite");
