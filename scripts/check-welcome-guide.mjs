import assert from "node:assert/strict";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";

const guide = await loadTypescript("src/onboarding/guide-board.ts");
const boardModule = await loadTypescript("src/model/board.ts");
const serialization = await loadTypescript("src/persistence/serialization.ts");
const board = guide.createWelcomeBoard();
const raw = serialization.serializeBoard(board);
const parsed = boardModule.parseBoard(raw);
assert.equal(guide.FEEDBACK_EMAIL, "wuenhao@hotmail.com");
assert.equal(guide.WELCOME_GUIDE_VERSION, 2);
assert.equal(parsed.schemaVersion, 5);
assert.equal(parsed.elements.filter(element => element.type === "image").length, 8);
assert.equal(parsed.elements.filter(element => element.id === "guide-feedback").length, 1);
assert.equal(parsed.elements.filter(element => element.type === "stroke").length, 5);
assert.equal(parsed.revision.documentId, "infinite-board-welcome-guide-v2");
assert.ok(parsed.elements.some(element => element.id === "guide-practice-check"));
assert.ok(parsed.elements.filter(element => element.type === "image").every(element => element.id === "guide-doodle" || element.locked === true));
assert.ok(parsed.elements.filter(element => element.type === "stroke").every(element => element.brush?.pressure === "off"));
for (const width of [320, 390, 600, 1024]) {
  const { x, y, zoom } = guide.welcomeCoverCamera(width);
  assert.ok(x >= 12 && y > 0);
  assert.ok(width - (x + zoom * 600) >= 11.99, "the cover must fit the initial viewport");
}

const files = new Map();
let createdBoards = 0;
const storage = {
  findBoard: path => files.get(path)?.kind === "board" ? files.get(path) : null,
  async ensureFolder(path) { if (!files.has(path)) files.set(path, { kind: "folder", path }); },
  async ensureAsset(path, bytes) {
    const previous = files.get(path);
    if (previous) assert.equal(previous.bytes.byteLength, bytes.byteLength);
    else files.set(path, { kind: "asset", path, bytes: new Uint8Array(bytes) });
  },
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
assert.deepEqual(boardModule.parseBoard(second.file.content).elements.map(element => element.id), parsed.elements.map(element => element.id));
const writtenImages = boardModule.parseBoard(first.file.content).elements.filter(element => element.type === "image");
assert.ok(writtenImages.every(element => files.get(element.path)?.kind === "asset"));

files.clear();
await assert.rejects(guide.openOrCreateWelcomeBoard({
  ...storage,
  async ensureAsset(path, bytes) {
    if (path.includes("/tools-")) throw new Error("injected attachment failure");
    await storage.ensureAsset(path, bytes);
  }
}), /injected attachment failure/);
assert.equal(files.has(guide.WELCOME_BOARD_PATH), false, "an incomplete guide must never be published as a board");
const retried = await guide.openOrCreateWelcomeBoard(storage);
assert.equal(retried.created, true);
assert.equal(createdBoards, 2);
console.log("✓ welcome guide produces schema-v5 locked instruction cards, editable strokes and idempotent Vault creation");
