import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const { BoardEditCoordinator } = await loadTypescript("src/history/edit-coordinator.ts");
const { BoardHistory } = await loadTypescript("src/history/board-history.ts");
const { InsertElementsCommand } = await loadTypescript("src/history/element-commands.ts");
const { visitElement, referencedAssetPaths } = await loadTypescript("src/model/element-visitor.ts");
const { parseBoard } = await loadTypescript("src/model/board.ts");
const source = parseBoard(await readFile("tests/fixtures/formats/v5.board", "utf8"));
const empty = { ...source, elements: [] };
const history = new BoardHistory(); let allowed = false;
const edits = new BoardEditCoordinator(() => allowed, history);
const command = new InsertElementsCommand([{ index: 0, element: source.elements[0] }]);
assert.equal(edits.submit(empty, command), null); assert.equal(history.usage.undoCount, 0);
allowed = true;
const next = edits.submit(empty, command); assert.equal(next.elements.length, 1);
assert.equal(history.usage.undoCount, 1); assert.equal(history.undo(next).elements.length, 0);
assert.equal(history.redo(empty).elements.length, 1);
console.log("✓ completed edit contract enforces permissions and produces exactly one reversible command");
assert.deepEqual(source.elements.map(referencedAssetPaths), [["Fixture.assets/sample.png"], []]);
assert.deepEqual(source.elements.map(element => visitElement(element, { image: image => image.path, stroke: stroke => stroke.tool })), ["Fixture.assets/sample.png", "pen"]);
assert.throws(() => visitElement({ type: "future-text" }, { image: () => "image", stroke: () => "stroke" }), /Unsupported/);
console.log("✓ typed element dispatch never silently treats an unknown type as a stroke");

const { preserveConflictCopies } = await loadTypescript("src/persistence/conflict-copies.ts");
const writes = new Map();
const copies = await preserveConflictCopies({ board: source, localPath: "local.board", externalPath: "remote.board", externalContent: "observed external bytes",
  async create(path, raw) { if (path === "local.board") throw new Error("local backup blocked"); writes.set(path, raw); }
});
assert.equal(copies.localPath, null); assert.equal(copies.externalPath, "remote.board");
assert.equal(writes.get("remote.board"), "observed external bytes"); assert.equal(copies.failures.length, 1);
console.log("✓ conflict-copy coordinator preserves observed external bytes even when the local backup fails");

const { UnsavedBoardRecovery } = await loadTypescript("src/persistence/unsaved-recovery.ts");
const recovery = new UnsavedBoardRecovery();
recovery.capture("view1:1", "source.board", "first");
const earlier = recovery.list()[0];
recovery.capture("view1:1", "source.board", "later");
assert.equal(recovery.complete(earlier), false);
assert.equal(recovery.size, 1); assert.equal(recovery.list()[0].raw, "later");
assert.equal(recovery.complete(recovery.list()[0]), true); assert.equal(recovery.size, 0);
console.log("✓ emergency snapshots remain plugin-owned and a late old save cannot discard newer recovery content");
