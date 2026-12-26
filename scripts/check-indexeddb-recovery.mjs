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

  // 3. CR33: TWO concurrent open pages writing simultaneously (connection 1 stays open!)
  const page1 = await context.newPage();
  const page2 = await context.newPage();
  await Promise.all([page1.goto("http://recovery.test/"), page2.goto("http://recovery.test/")]);
  await Promise.all([page1.addScriptTag({ content: scriptText }), page2.addScriptTag({ content: scriptText })]);
  const writePage = (writerId, sessionId, seq) => async ({ wId, sId, q }) => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const quota = R.getRecoveryQuota(false);
    const scopeKey = R.makeRecoveryScopeKey("v-idb", "infinite-board-dev", "doc-1", wId, sId);
    const raw = JSON.stringify({ schemaVersion: 6, w: wId, s: q });
    const res = await store.putIfNewer({
      formatVersion: 1, snapshotId: `snap-${wId}-${q}`, scopeKey,
      vaultScope: "v-idb", channel: "infinite-board-dev", writerId: wId, sessionId: sId,
      sequence: q, sourcePath: "Boards/test.board", documentId: "doc-1", baseRevisionId: "rev-0",
      editRevision: q, sourceSchemaVersion: 6, capturedAt: Date.now() + q,
      byteLength: R.utf8ByteLength(raw), checksum: R.computeContentChecksum(raw),
      reason: "save-failed", raw, assetPaths: [], hasDraft: false
    }, quota);
    const count = (await store.listPendingMetadata("v-idb", "infinite-board-dev")).length;
    store.close();
    return { stored: res.stored, count };
  };
  const [p1Res, p2Res] = await Promise.all([
    page1.evaluate(writePage("w2", "2", 20), { wId: "w2", sId: "2", q: 20 }),
    page2.evaluate(writePage("w3", "3", 30), { wId: "w3", sId: "3", q: 30 })
  ]);
  assert.equal(p1Res.stored, true, `${label}: concurrent page1 write must succeed`);
  assert.equal(p2Res.stored, true, `${label}: concurrent page2 write must succeed`);

  const finalCheck = await page1.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const pending = await store.listPendingMetadata("v-idb", "infinite-board-dev");
    // CR35: verify readback of S11 remains intact & valid after concurrent writes
    const s11 = pending.find((m) => m.snapshotId === "snap-11");
    const s11Full = s11 ? await store.readSnapshot(s11.snapshotId) : null;
    // CR36: acknowledging a never-seen scope returns false without inserting head rows
    const ackUnknown = await store.acknowledge("v-idb|infinite-board-dev|never-seen|w|99", 1);
    store.close();
    return { total: pending.length, s11Ok: s11Full?.raw === '{"schemaVersion":6,"s":11}', ackUnknown };
  });
  assert.equal(finalCheck.total, 3, `${label}: all 3 concurrent writers (w1, w2, w3) must coexist`);
  assert.equal(finalCheck.s11Ok, true, `${label}: prior S11 record must stay intact`);
  assert.equal(finalCheck.ackUnknown, false, `${label}: ack on unknown scope must not create head rows`);

  console.log(`✓ ${label} real IndexedDB recovery E2E passed (reload, CR07/CR08, CR33 concurrent dual-page, CR35/CR36)`);
} finally {
  await browser.close();
}
