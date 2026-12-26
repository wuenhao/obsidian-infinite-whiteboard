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
  // CR48 (M4-04): install unhandledrejection listener on ALL pages in the context.
  await context.addInitScript(() => {
    window.__unhandledRejections = [];
    window.addEventListener("unhandledrejection", (ev) => {
      window.__unhandledRejections.push(String(ev.reason));
    });
  });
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
      byteLength: R.utf8ByteLength(raw) + (draft ? R.utf8ByteLength(draft.text) : 0),
      checksum: R.computeContentChecksum(raw, draft?.text),
      reason: "checkpoint",
      raw,
      assetPaths: ["Boards/test.assets/pic.png"],
      hasDraft: Boolean(draft),
      draftElementId: draft?.elementId,
      draftRevision: draft?.draftRevision,
      draft
    });
    const r10 = await store.putIfNewer(makeSnap(10, "snap-10", '{"schemaVersion":6,"s":10}'), quota);
    const r11 = await store.putIfNewer(makeSnap(11, "snap-11", '{"schemaVersion":6,"s":11}', {
      elementId: "t1", elementType: "text", text: "草稿-IDB", composing: false, draftRevision: 11
    }), quota);
    const acked = await store.acknowledge(scopeKey, 10, undefined, 0);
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

  // 3. CR33: TWO concurrent open pages racing on the SAME scopeKey AND distinct scopes!
  const page1 = await context.newPage();
  const page2 = await context.newPage();
  await Promise.all([page1.goto("http://recovery.test/"), page2.goto("http://recovery.test/")]);
  await Promise.all([page1.addScriptTag({ content: scriptText }), page2.addScriptTag({ content: scriptText })]);
  const writeSameScope = async ({ seq, draftRev, text }) => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const quota = R.getRecoveryQuota(false);
    const scopeKey = R.makeRecoveryScopeKey("v-idb", "infinite-board-dev", "doc-race", "w-shared", "shared");
    const raw = JSON.stringify({ schemaVersion: 6, s: seq });
    const draft = { elementId: "t1", elementType: "text", text, composing: false, draftRevision: draftRev };
    const res = await store.putIfNewer({
      formatVersion: 1, snapshotId: `race-${seq}-${draftRev}`, scopeKey,
      vaultScope: "v-idb", channel: "infinite-board-dev", writerId: "w-shared", sessionId: "shared",
      sequence: seq, sourcePath: "Boards/race.board", documentId: "doc-race", baseRevisionId: "rev-0",
      editRevision: seq, sourceSchemaVersion: 6, capturedAt: Date.now() + draftRev,
      byteLength: R.utf8ByteLength(raw) + R.utf8ByteLength(draft.text),
      checksum: R.computeContentChecksum(raw, draft.text),
      reason: "draft", raw, assetPaths: [], hasDraft: true, draftElementId: "t1", draftRevision: draftRev, draft
    }, quota);
    store.close();
    return res;
  };
  const [race1, race2] = await Promise.all([
    page1.evaluate(writeSameScope, { seq: 10, draftRev: 1, text: "r1" }),
    page2.evaluate(writeSameScope, { seq: 10, draftRev: 2, text: "r2" })
  ]);
  assert.ok(race1.stored || race2.stored, `${label}: CR33 same-scope race must persist at least the winner`);
  // M5-04 (CR33): NO manual backfill — assert directly on the raw reopened DB winner of the concurrent race.
  await page1.reload();
  await page1.addScriptTag({ content: scriptText });
  const raceWinner = await page1.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const sk = R.makeRecoveryScopeKey("v-idb", "infinite-board-dev", "doc-race", "w-shared", "shared");
    const pending = (await store.listPendingMetadata("v-idb", "infinite-board-dev")).filter((m) => m.scopeKey === sk);
    const snap = pending[0] ? await store.readSnapshot(pending[0].snapshotId) : null;
    store.close();
    return { text: snap?.draft?.text, draftRev: snap?.draft?.draftRevision };
  });
  assert.equal(raceWinner.draftRev, 2, `${label}: CR33 raw reopened DB winner must be D2`);
  assert.equal(raceWinner.text, "r2", `${label}: CR33 raw reopened DB draft text must be r2`);

  // 4. CR37, CR38, CR39, CR40, CR45, CR47, CR48, CR36 (head count + pruning) on real IndexedDB!
  const matrix = await page1.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const quota = R.getRecoveryQuota(false);
    const makeSnap = (vault, ch, doc, w, sess, seq, id, raw, draft, assets = []) => ({
      formatVersion: 1, snapshotId: id,
      scopeKey: R.makeRecoveryScopeKey(vault, ch, doc, w, sess),
      vaultScope: vault, channel: ch, writerId: w, sessionId: sess,
      sequence: seq, sourcePath: `Boards/${doc}.board`, documentId: doc, baseRevisionId: "r0",
      editRevision: seq, sourceSchemaVersion: 6, capturedAt: Date.now() + seq,
      byteLength: R.utf8ByteLength(raw) + (draft ? R.utf8ByteLength(draft.text) : 0),
      checksum: R.computeContentChecksum(raw, draft?.text),
      reason: draft ? "draft" : "checkpoint", raw, assetPaths: assets,
      hasDraft: Boolean(draft), draftElementId: draft?.elementId, draftRevision: draft?.draftRevision, draft
    });

    // CR37: S10 -> ACK10(draftRev=0) -> S10/D1 survives
    const raw37 = '{"schemaVersion":6,"c":37}';
    const sk37 = R.makeRecoveryScopeKey("v-m", "ch", "d37", "w", "1");
    await store.putIfNewer(makeSnap("v-m", "ch", "d37", "w", "1", 10, "s37-b", raw37), quota);
    await store.acknowledge(sk37, 10, undefined, 0);
    const cr37Put = await store.putIfNewer(makeSnap("v-m", "ch", "d37", "w", "1", 10, "s37-d", raw37, {
      elementId: "t", elementType: "text", text: "cr37", composing: true, draftRevision: 1
    }), quota);
    // CR38: late ACK10(draftRev=0) preserves D1
    await store.acknowledge(sk37, 10, undefined, 0);
    const cr37Pending = await store.listPendingMetadata("v-m", "ch");

    // CR39: discard one of two same-seq drafts keeps the other visible
    const sk39 = R.makeRecoveryScopeKey("v-m", "ch", "d39", "w", "1");
    await store.putIfNewer(makeSnap("v-m", "ch", "d39", "w", "1", 10, "s39-1", raw37, {
      elementId: "t", elementType: "text", text: "d1", composing: false, draftRevision: 1
    }), quota);
    await store.putIfNewer(makeSnap("v-m", "ch", "d39", "w", "1", 10, "s39-2", raw37, {
      elementId: "t", elementType: "text", text: "d2", composing: false, draftRevision: 2
    }), quota);
    await store.deleteSnapshot("s39-2");
    const cr39Pending = (await store.listPendingMetadata("v-m", "ch")).filter((m) => m.scopeKey === sk39);

    // CR40: orphan draft survives ACK & 2-row cap
    const sk40 = R.makeRecoveryScopeKey("v-m", "ch", "d40", "w", "1");
    await store.putIfNewer(makeSnap("v-m", "ch", "d40", "w", "1", 10, "s40-o", raw37, {
      elementId: "gone", elementType: "text", text: "orphan-idb", composing: false, draftRevision: 1
    }), quota);
    await store.markBoardRecoveredKeepDraft("s40-o");
    await store.acknowledge(sk40, 50, undefined, 50);
    await store.putIfNewer(makeSnap("v-m", "ch", "d40", "w", "1", 51, "s40-n1", raw37), quota);
    await store.putIfNewer(makeSnap("v-m", "ch", "d40", "w", "1", 52, "s40-n2", raw37), quota);
    const cr40Pending = (await store.listPendingMetadata("v-m", "ch")).filter((m) => m.scopeKey === sk40);

    // CR77-IDB (B8-01): pre-verified orphan inserted AFTER newer versions on same scope still persists independently
    const sk77 = R.makeRecoveryScopeKey("v-m", "ch", "d77", "w", "1");
    await store.putIfNewer(makeSnap("v-m", "ch", "d77", "w", "1", 7, "s77-n7", raw37), quota);
    await store.putIfNewer({
      ...makeSnap("v-m", "ch", "d77", "w", "1", 5, "s77-orphan", raw37, {
        elementId: "gone77", elementType: "text", text: "orphan-after-newer-idb", composing: false, draftRevision: 2
      }),
      boardCopyVerified: true
    }, quota);
    await store.acknowledge(sk77, 10, undefined, 5);
    await store.putIfNewer(makeSnap("v-m", "ch", "d77", "w", "1", 11, "s77-n11", raw37), quota);
    await store.putIfNewer(makeSnap("v-m", "ch", "d77", "w", "1", 12, "s77-n12", raw37), quota);
    const cr77Pending = (await store.listPendingMetadata("v-m", "ch")).filter((m) => m.scopeKey === sk77);

    // CR45: second real IndexedDB connection mutates vault reference fingerprint
    const store2 = await R.IndexedDbRecoveryStore.open();
    const stateBefore = await store.readVaultReferenceState("v-45");
    await store2.putIfNewer(makeSnap("v-45", "ch2", "d45", "w2", "2", 1, "s45-x", raw37, undefined, ["Boards/x.assets/new.png"]), quota);
    const stateAfter = await store.readVaultReferenceState("v-45");
    store2.close();

    // CR47: maxUnresolved allows existing update and rejects new scope with evictedCount=0
    const q47 = { ...quota, maxUnresolved: 1 };
    await store.putIfNewer(makeSnap("v-47", "ch", "d47a", "w", "1", 1, "s47-a1", raw37), q47);
    const cr47Update = await store.putIfNewer(makeSnap("v-47", "ch", "d47a", "w", "1", 2, "s47-a2", raw37), q47);
    const cr47Reject = await store.putIfNewer(makeSnap("v-47", "ch", "d47b", "w", "2", 1, "s47-b1", raw37), q47);

    // CR36: verify directly in IDB objectStore("heads") that clean ACKs create 0 heads AND pruning caps idle heads!
    const countHeads = async (vaultFilter) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("infinite-board-recovery-v1", 3);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction(["heads"], "readonly");
      const all = await new Promise((res, rej) => {
        const r = tx.objectStore("heads").getAll();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      db.close();
      return all.filter((h) => h.vaultScope === vaultFilter).length;
    };
    await store.acknowledge("v-clean|ch|never|w|1", 1);
    const cleanHeads = await countHeads("v-clean");
    for (let i = 0; i < 6; i += 1) {
      const sk = R.makeRecoveryScopeKey("v-prune", "ch", `dp${i}`, "w", String(i));
      await store.putIfNewer(makeSnap("v-prune", "ch", `dp${i}`, "w", String(i), 1, `sp-${i}`, raw37), quota);
      await store.acknowledge(sk, 1, undefined, 0, { maxIdleHeads: 3, idleHeadTtlMs: 60_000, now: Date.now() + i });
    }
    const prunedHeads = await countHeads("v-prune");
    // CR59 (MIN4-02): explicit deleteSnapshot on last row also prunes idle heads!
    for (let i = 0; i < 6; i += 1) {
      await store.putIfNewer(makeSnap("v-delprune", "ch", `dd${i}`, "w", String(i), 1, `sd-${i}`, raw37), quota);
      await store.deleteSnapshot(`sd-${i}`, { maxIdleHeads: 3, idleHeadTtlMs: 60_000, now: Date.now() + i });
    }
    const deletePrunedHeads = await countHeads("v-delprune");

    // CR48: injected request failure inside readwrite tx throws cleanly, rolls back dup-key, 0 unhandled rejections
    let abortedCaught = false;
    try {
      await store.runTx(["heads"], "readwrite", async (tx) => {
        const badReq = tx.objectStore("heads").add({ scopeKey: "dup-key", vaultScope: "v-err", channel: "ch", latestSnapshotId: "", latestSequence: 0, ackedSequence: 0, updatedAt: 0 });
        await new Promise((r, rej) => { badReq.onsuccess = r; badReq.onerror = () => rej(badReq.error); });
        const badReq2 = tx.objectStore("heads").add({ scopeKey: "dup-key", vaultScope: "v-err", channel: "ch", latestSnapshotId: "", latestSequence: 0, ackedSequence: 0, updatedAt: 0 });
        await new Promise((r, rej) => { badReq2.onsuccess = r; badReq2.onerror = () => rej(badReq2.error); });
      });
    } catch {
      abortedCaught = true;
    }
    const dupKeyHeads = await countHeads("v-err");

    store.close();
    return {
      cr37Stored: cr37Put.stored,
      cr37DraftSurvives: cr37Pending.some((m) => m.snapshotId === "s37-d"),
      cr39RemainingIds: cr39Pending.map((m) => m.snapshotId),
      cr40HasOrphan: cr40Pending.some((m) => m.snapshotId === "s40-o"),
      cr77HasOrphan: cr77Pending.some((m) => m.snapshotId === "s77-orphan" && m.boardCopyVerified),
      cr45FingerprintChanged: stateBefore.fingerprint !== stateAfter.fingerprint,
      cr45ProtectedNew: stateAfter.refs.has("Boards/x.assets/new.png"),
      cr47Update: cr47Update.stored,
      cr47Reject,
      cleanHeads,
      prunedHeads,
      deletePrunedHeads,
      abortedCaught,
      dupKeyHeads
    };
  });

  // M5-04 (CR48): assert page1 unhandledRejections BEFORE reload clears page globals!
  const preReloadRejections = await page1.evaluate(() => window.__unhandledRejections);
  assert.equal(preReloadRejections.length, 0, `${label}/page1 (pre-reload): unexpected unhandled rejections: ${preReloadRejections.join("; ")}`);
  assert.equal(matrix.dupKeyHeads, 0, `${label}: CR48 aborted transaction must roll back dup-key`);

  // CR37 real reload verification (M4-04): reopen DB after full page reload and confirm S10/D1 survives
  await page1.reload();
  await page1.addScriptTag({ content: scriptText });
  const cr37Reload = await page1.evaluate(async () => {
    const R = window.RecoveryTest;
    const store = await R.IndexedDbRecoveryStore.open();
    const pending = await store.listPendingMetadata("v-m", "ch");
    const target = pending.find((m) => m.snapshotId === "s37-d");
    const snap = target ? await store.readSnapshot(target.snapshotId) : null;
    const orphan40 = pending.find((m) => m.snapshotId === "s40-o" && m.boardCopyVerified);
    const orphan77 = pending.find((m) => m.snapshotId === "s77-orphan" && m.boardCopyVerified);
    const orphan77Snap = orphan77 ? await store.readSnapshot(orphan77.snapshotId) : null;
    store.close();
    return {
      found: Boolean(target),
      text: snap?.draft?.text,
      orphan40Found: Boolean(orphan40),
      orphan77Found: Boolean(orphan77),
      orphan77Text: orphan77Snap?.draft?.text
    };
  });
  assert.equal(cr37Reload.found, true, `${label}: CR37 S10/D1 must survive full page reload`);
  assert.equal(cr37Reload.text, "cr37", `${label}: CR37 reloaded draft text mismatch`);
  assert.equal(cr37Reload.orphan40Found, true, `${label}: CR40 verified orphan must survive full page reload`);
  assert.equal(cr37Reload.orphan77Found, true, `${label}: CR77-IDB verified orphan inserted after newer version must survive full page reload`);
  assert.equal(cr37Reload.orphan77Text, "orphan-after-newer-idb", `${label}: CR77-IDB reloaded orphan draft text mismatch`);

  assert.equal(matrix.cr37Stored, true, `${label}: CR37 S10/D1 must store after ACK10`);
  assert.equal(matrix.cr37DraftSurvives, true, `${label}: CR37/CR38 draft must survive late ACK10`);
  assert.deepEqual(matrix.cr39RemainingIds, ["s39-1"], `${label}: CR39 discarding s39-2 must keep s39-1`);
  assert.equal(matrix.cr40HasOrphan, true, `${label}: CR40 orphan draft must survive ACK & 2-row cap`);
  assert.equal(matrix.cr77HasOrphan, true, `${label}: CR77-IDB orphan draft must survive ACK & 2-row cap`);
  assert.equal(matrix.cr45FingerprintChanged, true, `${label}: CR45 second connection mutation must change fingerprint`);
  assert.equal(matrix.cr45ProtectedNew, true, `${label}: CR45 second connection asset must be protected`);
  assert.equal(matrix.cr47Update, true, `${label}: CR47 existing scope update allowed at maxUnresolved`);
  assert.equal(matrix.cr47Reject.stored, false, `${label}: CR47 new scope rejected at maxUnresolved`);
  assert.equal(matrix.cr47Reject.evictedCount, 0, `${label}: CR47 rejected write must evict 0 rows`);
  assert.equal(matrix.cleanHeads, 0, `${label}: CR36 clean acks must create 0 head rows in IDB`);
  assert.ok(matrix.prunedHeads <= 3, `${label}: CR36 idle heads must be bounded (got ${matrix.prunedHeads})`);
  assert.ok(matrix.deletePrunedHeads <= 3, `${label}: CR59 deleteSnapshot idle heads must be bounded (got ${matrix.deletePrunedHeads})`);
  assert.equal(matrix.abortedCaught, true, `${label}: CR48 duplicate-key tx error must reject cleanly`);

  // Verify ZERO unhandled rejections across ALL pages (page, page1, page2)
  for (const [name, p] of [["page", page], ["page1", page1], ["page2", page2]]) {
    const rejections = await p.evaluate(() => window.__unhandledRejections);
    assert.equal(rejections.length, 0, `${label}/${name}: unexpected unhandled rejections: ${rejections.join("; ")}`);
  }

  console.log(`✓ ${label} real IndexedDB recovery E2E passed (reload, CR07/CR08, CR33 same-scope winner, CR35/CR36/CR59 heads, CR37 reload-CR40, CR45, CR47, CR48 all-pages)`);
} finally {
  await browser.close();
}
