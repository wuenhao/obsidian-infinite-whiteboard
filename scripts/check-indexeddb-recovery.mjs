import assert from "node:assert/strict";
import esbuild from "esbuild";
import { chromium, webkit } from "playwright";

const useWebKit = process.env.UI_BROWSER === "webkit";
const browserType = useWebKit ? webkit : chromium;
const label = useWebKit ? "WebKit" : "Chrome";

const bundle = await esbuild.build({
  stdin: {
    contents: `
      export { IndexedDbRecoveryStore } from "./src/persistence/indexeddb-recovery-store";
      export { getRecoveryQuota } from "./src/persistence/recovery-retention";
      export { computeContentChecksum, utf8ByteLength } from "./src/persistence/recovery-validation";
      export { makeRecoveryScopeKey } from "./src/persistence/recovery-types";
    `,
    resolveDir: process.cwd(),
    loader: "ts"
  },
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "RecoveryTest",
  target: "es2020",
  external: ["obsidian"],
  write: false,
  logLevel: "silent"
});

const scriptText = bundle.outputFiles[0].text;
const browser = await browserType.launch(useWebKit ? { headless: true } : { channel: "chrome", headless: true });
try {
  const context = await browser.newContext();
  await context.route("http://recovery.test/", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body>recovery-test</body></html>" })
  );
  const page = await context.newPage();
  await page.goto("http://recovery.test/");
  await page.addScriptTag({ content: scriptText });

  // 1. Write S10 & S11, ack S10 (must keep S11), reject late S10, then close DB
  const writeResult = await page.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const quota = R.getRecoveryQuota(false);
    const scopeKey = R.makeRecoveryScopeKey("v-idb", "infinite-board-dev", "doc-1", "w1", "1");
    const makeSnap = (seq, id, raw, draft) => ({
      formatVersion: 1,
      snapshotId: id,
      scopeKey,
      vaultScope: "v-idb",
      channel: "infinite-board-dev",
      writerId: "w1",
      sessionId: "1",
      sequence: seq,
      sourcePath: "Boards/test.board",
      documentId: "doc-1",
      baseRevisionId: "rev-0",
      editRevision: seq,
      sourceSchemaVersion: 6,
      capturedAt: Date.now() + seq,
      byteLength: R.utf8ByteLength(raw),
      checksum: R.computeContentChecksum(raw),
      reason: "checkpoint",
      raw,
      assetPaths: ["Boards/test.assets/pic.png"],
      hasDraft: Boolean(draft),
      draftElementId: draft?.elementId,
      draft
    });
    const r10 = await store.putIfNewer(makeSnap(10, "snap-10", '{"schemaVersion":6,"s":10}'), quota);
    const r11 = await store.putIfNewer(makeSnap(11, "snap-11", '{"schemaVersion":6,"s":11}', {
      elementId: "t1", elementType: "text", text: "草稿-IDB", composing: false, draftRevision: 11
    }), quota);
    const acked = await store.acknowledge(scopeKey, 10);
    const late10 = await store.putIfNewer(makeSnap(10, "snap-10-late", '{"schemaVersion":6,"s":10}'), quota);
    const pending = await store.listPendingMetadata("v-idb", "infinite-board-dev");
    const protectedRefs = [...(await store.listProtectedAssetPaths("v-idb", "infinite-board-dev"))];
    store.close();
    return { r10, r11, acked, late10, pendingCount: pending.length, pendingSeq: pending[0]?.sequence, protectedRefs };
  });

  assert.equal(writeResult.r10.stored, true);
  assert.equal(writeResult.r11.stored, true);
  assert.equal(writeResult.acked, true);
  assert.equal(writeResult.late10.stored, false);
  assert.equal(writeResult.late10.reason, "stale");
  assert.equal(writeResult.pendingCount, 1);
  assert.equal(writeResult.pendingSeq, 11);
  assert.deepEqual(writeResult.protectedRefs, ["Boards/test.assets/pic.png"]);

  // 2. Full page reload -> reopen real IndexedDB -> verify S11 & draft survive process reload!
  await page.reload();
  await page.addScriptTag({ content: scriptText });
  const reloaded = await page.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const pending = await store.listPendingMetadata("v-idb", "infinite-board-dev");
    const snap = pending[0] ? await store.readSnapshot(pending[0].snapshotId) : null;
    store.close();
    return { count: pending.length, raw: snap?.raw, draftText: snap?.draft?.text };
  });
  assert.equal(reloaded.count, 1, `${label}: S11 must survive full page reload`);
  assert.equal(reloaded.raw, '{"schemaVersion":6,"s":11}');
  assert.equal(reloaded.draftText, "草稿-IDB");

  // 3. Second concurrent page writing distinct writerId does not clobber w1
  const page2 = await context.newPage();
  await page2.goto("http://recovery.test/");
  await page2.addScriptTag({ content: scriptText });
  const concurrentCount = await page2.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const quota = R.getRecoveryQuota(false);
    const scopeKey = R.makeRecoveryScopeKey("v-idb", "infinite-board-dev", "doc-1", "w2", "2");
    const raw = '{"schemaVersion":6,"s":20}';
    await store.putIfNewer({
      formatVersion: 1, snapshotId: "snap-w2-20", scopeKey,
      vaultScope: "v-idb", channel: "infinite-board-dev", writerId: "w2", sessionId: "2",
      sequence: 20, sourcePath: "Boards/test.board", documentId: "doc-1", baseRevisionId: "rev-0",
      editRevision: 20, sourceSchemaVersion: 6, capturedAt: Date.now() + 50,
      byteLength: R.utf8ByteLength(raw), checksum: R.computeContentChecksum(raw),
      reason: "save-failed", raw, assetPaths: [], hasDraft: false
    }, quota);
    const pending = await store.listPendingMetadata("v-idb", "infinite-board-dev");
    store.close();
    return pending.length;
  });
  assert.equal(concurrentCount, 2, `${label}: concurrent writerId must retain both recovery branches`);

  console.log(`✓ ${label} real IndexedDB recovery E2E passed (persist across reload, CR07/CR08 tx, concurrent writers, protected asset refs)`);
} finally {
  await browser.close();
}
