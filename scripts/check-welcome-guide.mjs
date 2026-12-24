import assert from "node:assert/strict";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const guide = await loadTypescript("src/onboarding/guide-board.ts");
const boardModule = await loadTypescript("src/model/board.ts");
const serialization = await loadTypescript("src/persistence/serialization.ts");
const board = guide.createWelcomeBoard();
const raw = serialization.serializeBoard(board);
const parsed = boardModule.parseBoard(raw);

assert.equal(guide.FEEDBACK_EMAIL, "wuenhao@hotmail.com");
assert.equal(guide.WELCOME_GUIDE_VERSION, 4);
assert.equal(parsed.schemaVersion, 5);
assert.equal(parsed.revision.documentId, "infinite-board-welcome-guide-v4");
assert.equal(guide.isCurrentWelcomeGuideContent(raw), true);
assert.equal(guide.isCurrentWelcomeGuideContent(JSON.stringify({ revision: { documentId: "infinite-board-welcome-guide-v2" } })), false);
assert.equal(guide.isCurrentWelcomeGuideContent("{bad json"), false);

const images = parsed.elements.filter(element => element.type === "image");
const strokes = parsed.elements.filter(element => element.type === "stroke");
assert.equal(images.length, 0, "handwritten guide must contain zero raster images");
assert.ok(strokes.length > 1000, `expected >1000 handwritten strokes, got ${strokes.length}`);
assert.equal(parsed.elements[0].id, "guide-cover", "first element must be guide-cover");

const practiceBox = strokes.find(element => element.id === "guide-practice-box");
const practiceCheck = strokes.find(element => element.id === "guide-practice-check");
assert.ok(practiceBox && practiceBox.locked === true, "practice box frame must exist and be locked");
assert.ok(practiceCheck && practiceCheck.locked !== true, "practice check stroke must exist and be unlocked");
assert.ok(strokes.every(element => element.brush?.pressure === "off"), "guide strokes must disable pressure variance");
assert.ok(strokes.some(element => element.tool === "ballpoint"), "guide must use ballpoint brush");
assert.ok(strokes.some(element => element.tool === "highlighter"), "guide must use highlighter brush");

for (const width of [320, 390, 620, 1024]) {
  const { x, y, zoom } = guide.welcomeCoverCamera(width);
  assert.ok(x >= 12 && y >= 50);
  assert.ok(width - (x + zoom * 620) >= 11.99, "the cover must fit the initial viewport");
}

const files = new Map();
let createdBoards = 0;
const storage = {
  findBoard: path => files.get(path)?.kind === "board" ? files.get(path) : null,
  async ensureFolder(path) { if (!files.has(path)) files.set(path, { kind: "folder", path }); },
  async createBoard(path, content) {
    createdBoards += 1;
    const file = { kind: "board", path, content };
    files.set(path, file);
    return file;
  }
};
const first = await guide.openOrCreateWelcomeBoard(storage);
const second = await guide.openOrCreateWelcomeBoard(storage);
assert.equal(first.created, true);
assert.equal(second.created, false);
assert.equal(createdBoards, 1);
assert.equal(second.file, first.file);
assert.deepEqual(
  boardModule.parseBoard(second.file.content).elements.length,
  parsed.elements.length
);

files.clear();
await assert.rejects(guide.openOrCreateWelcomeBoard({
  ...storage,
  async ensureFolder() { throw new Error("injected folder failure"); }
}), /injected folder failure/);
assert.equal(files.has(guide.WELCOME_BOARD_PATH), false, "an incomplete guide must never be published as a board");
const retried = await guide.openOrCreateWelcomeBoard(storage);
assert.equal(retried.created, true);
assert.equal(createdBoards, 2);

console.log(`✓ pure-stroke welcome guide v3 produces ${strokes.length} native strokes, 0 images, schema-v5, unlocked practice strokes and idempotent creation`);
