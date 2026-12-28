import assert from "node:assert/strict";
import vm from "node:vm";
import esbuild from "esbuild";
import { TestFile, TestFolder, harness } from "../tests/helpers/view-harness.mjs";

const bundled = await esbuild.build({
  stdin: {
    contents: `
      export { BoardRecoveryCoordinator } from "./src/persistence/recovery-coordinator";
      export { MemoryRecoveryStore } from "./src/persistence/recovery-store";
      export { getRecoveryQuota, selectEvictableSnapshotIds } from "./src/persistence/recovery-retention";
      export { computeContentChecksum, utf8ByteLength, validateRecoverySnapshot } from "./src/persistence/recovery-validation";
      export { makeRecoveryScopeKey } from "./src/persistence/recovery-types";
      export { UnsavedBoardRecovery } from "./src/persistence/unsaved-recovery";
      export { resolveVaultRecoveryScope } from "./src/platform/recovery-scope";
      export { preserveConflictCopies } from "./src/persistence/conflict-copies";
      export { saveRecoveredSnapshotCopy, saveEmergencyUnsavedSnapshot } from "./src/plugin/recovery-copy-service";
      export { UnsavedRecoveryModal } from "./src/ui/unsaved-recovery-modal";
      export { TextEditorOverlay } from "./src/ui/text-editor-overlay";
      export { InFlightAssetRegistry } from "./src/assets/in-flight-asset-registry";
      export { emptyBoard, parseBoard } from "./src/model/board";
      export { serializeBoard } from "./src/persistence/serialization";
    `,
    resolveDir: process.cwd(),
    loader: "ts"
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["obsidian"],
  write: false,
  logLevel: "silent"
});

const ctx = {
  module: { exports: {} },
  require: () => ({
    TFile: TestFile,
    TFolder: TestFolder,
    Modal: class {},
    Notice: class {},
    Platform: { isMobile: false, isTablet: false, isPhone: false },
    normalizePath: (p) => p
  }),
  window: { setTimeout, clearTimeout },
  crypto: globalThis.crypto,
  TextEncoder,
  TextDecoder,
  console
};
vm.runInNewContext(bundled.outputFiles[0].text, ctx);
const M = ctx.module.exports;

function makeMockApp(initialFiles = new Map(), localStorageMap = new Map(), hasLocalStorageApi = true) {
  const files = new Map();
  const contents = new Map(initialFiles);
  for (const p of contents.keys()) {
    const f = Object.assign(new TestFile(), { path: p, basename: p.split("/").pop().replace(/\.board$/i, ""), extension: "board", stat: { mtime: 1000, size: contents.get(p).length } });
    files.set(p, f);
  }
  const app = {
    vault: {
      getAbstractFileByPath: (p) => files.get(p) ?? null,
      createFolder: async (p) => { files.set(p, Object.assign(new TestFolder(), { path: p })); },
      create: async (p, raw) => {
        const f = Object.assign(new TestFile(), { path: p, basename: p.split("/").pop().replace(/\.board$/i, ""), extension: "board", stat: { mtime: Date.now(), size: raw.length } });
        files.set(p, f);
        contents.set(p, raw);
        return f;
      },
      read: async (f) => {
        if (!contents.has(f.path)) throw new Error(`missing: ${f.path}`);
        return contents.get(f.path);
      }
    }
  };
  if (hasLocalStorageApi) {
    app.loadLocalStorage = (k) => localStorageMap.get(k) ?? null;
    app.saveLocalStorage = (k, v) => { localStorageMap.set(k, v); };
  }
  return { app, files, contents };
}

function makeBoardJson(docId, markerId, imagePath) {
  const b = M.emptyBoard();
  b.revision.documentId = docId;
  const now = "2026-12-26T00:00:00.000Z";
  if (markerId) {
    b.elements.push({
      id: markerId, type: "stroke", tool: "pen", color: "#111", size: 3,
      createdAt: now, updatedAt: now,
      points: [{ x: 1, y: 2, pressure: 0.5, time: 0 }]
    });
  }
  if (imagePath) {
    b.elements.push({
      id: "img-rec", type: "image", createdAt: now, updatedAt: now,
      path: imagePath, x: 0, y: 0, width: 100, height: 100, rotation: 0,
      crop: { x: 0, y: 0, width: 1, height: 1 }
    });
  }
  return M.serializeBoard(b);
}

// CR03, CR04, CR07, CR08: checkpoint write, exact sequence ack (S10 ack keeps S11), late S10 rejected
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "vault-A", "infinite-board-dev");
  const r10 = makeBoardJson("doc-1", "s10");
  const r11 = makeBoardJson("doc-1", "s11");
  const res10 = await coord.captureImmediate({
    writerId: "w1", sessionId: "1", sourcePath: "Boards/a.board", documentId: "doc-1",
    baseRevisionId: "rev0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw: r10
  });
  assert.equal(res10.stored, true);
  const res11 = await coord.captureImmediate({
    writerId: "w1", sessionId: "1", sourcePath: "Boards/a.board", documentId: "doc-1",
    baseRevisionId: "rev0", editRevision: 11, sourceSchemaVersion: 6, reason: "checkpoint", raw: r11
  });
  assert.equal(res11.stored, true);

  // CR07: acknowledging S10 must keep S11
  const scopeKey = coord.scopeKeyFor("doc-1", "w1", "1");
  await coord.acknowledgeSaved(scopeKey, 10);
  let pending = await coord.listPendingMetadata();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].sequence, 11);

  // CR08: late S10 write must be rejected
  const late10 = await coord.captureImmediate({
    writerId: "w1", sessionId: "1", sourcePath: "Boards/a.board", documentId: "doc-1",
    baseRevisionId: "rev0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw: r10
  });
  assert.equal(late10.stored, false);
  assert.equal(late10.reason, "stale");
  console.log("✓ CR03/CR04/CR07/CR08 checkpoint, sequence-exact ack, and stale-write rejection");
}

// CR10, CR15, CR16: dual views independent; same-name Vaults & dev/release channels strictly isolated
{
  const store = new M.MemoryRecoveryStore();
  const cA = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const cB = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const cDev = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  cA.configureForTest(store, "vault-scope-1", "infinite-board");
  cB.configureForTest(store, "vault-scope-2", "infinite-board");
  cDev.configureForTest(store, "vault-scope-1", "infinite-board-dev");

  await cA.captureImmediate({ writerId: "view-1", sessionId: "1", sourcePath: "Boards/same.board", documentId: "doc-same", baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-same", "v1") });
  await cA.captureImmediate({ writerId: "view-2", sessionId: "2", sourcePath: "Boards/same.board", documentId: "doc-same", baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-same", "v2") });
  await cB.captureImmediate({ writerId: "view-1", sessionId: "1", sourcePath: "Boards/same.board", documentId: "doc-same", baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-same", "other-vault") });
  await cDev.captureImmediate({ writerId: "view-1", sessionId: "1", sourcePath: "Boards/same.board", documentId: "doc-same", baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-same", "dev-chan") });

  assert.equal((await cA.listPendingMetadata()).length, 2, "CR10: dual views must stay independent");
  assert.equal((await cB.listPendingMetadata()).length, 1, "CR15: vault scopes must isolate");
  assert.equal((await cDev.listPendingMetadata()).length, 1, "CR16: dev/release channels must isolate");
  console.log("✓ CR10/CR15/CR16 dual-view, multi-Vault, and dev/release isolation");
}

// CR12: conflict copy readback verification failure leaves localPath null and records failure
{
  const b = M.emptyBoard();
  const res = await M.preserveConflictCopies({
    board: b,
    localPath: "local.board",
    externalPath: "ext.board",
    externalContent: "external",
    create: async () => {},
    read: async () => "corrupted-readback"
  });
  assert.equal(res.localPath, null, "CR12: failed local readback must clear localPath");
  assert.equal(res.externalPath, null, "CR12: failed external readback must clear externalPath");
  assert.equal(res.failures.length, 2);
  console.log("✓ CR12 conflict copy readback mismatch fails closed");
}

// CR13/CR14, CR21, CR22, CR23: draft preserved even if target deleted; unique recovery path; verified copy acks; clean restart zero notices
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "vault-x", "infinite-board-dev");
  const baseRaw = makeBoardJson("doc-r", "s1");
  const { app, contents } = makeMockApp(new Map([["Boards/r.board", baseRaw]]));

  await coord.captureImmediate({
    writerId: "w1", sessionId: "1", sourcePath: "Boards/r.board", documentId: "doc-r",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "unload",
    raw: baseRaw,
    draft: { elementId: "deleted-el", elementType: "text", text: "孤立草稿", composing: true, draftRevision: 5 }
  });
  const pending = await coord.listPendingMetadata();
  assert.equal(pending.length, 1);
  const snap = await coord.readSnapshot(pending[0].snapshotId);
  const saved = await M.saveRecoveredSnapshotCopy(app, coord, snap);
  assert.equal(saved.completion.boardCopyVerified, true);
  assert.equal(saved.completion.draftResolved, false, "B-R2: unapplied orphan draft must NOT report draftResolved=true");
  assert.equal(saved.unappliedDraft?.text, "孤立草稿", "CR13/14: deleted target element must return unappliedDraft instead of silently dropping");
  const stillPending = await coord.listPendingMetadata();
  assert.equal(stillPending.length, 1, "CR27 (B-R2): orphan draft snapshot MUST remain in pending store until user explicitly disposes it");
  assert.equal(stillPending[0].boardCopyVerified, true);
  assert.equal((await coord.readSnapshot(stillPending[0].snapshotId)).draft?.text, "孤立草稿");
  await coord.discardSnapshot(stillPending[0].snapshotId);
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR27: explicit discard removes resolved orphan draft");

  // CR34: verified recovery copy with NO unapplied draft acknowledges persisted record cleanly
  await coord.captureImmediate({
    writerId: "w-clean", sessionId: "9", sourcePath: "Boards/r.board", documentId: "doc-r",
    baseRevisionId: "r0", editRevision: 9, sourceSchemaVersion: 6, reason: "save-failed", raw: baseRaw
  });
  const snapClean = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
  const resClean = await M.saveRecoveredSnapshotCopy(app, coord, snapClean);
  assert.equal(resClean.completion.boardCopyVerified, true);
  assert.equal(resClean.completion.draftResolved, true);
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR34: verified copy with no orphan draft clears record");

  // CR23: snapshot identical to disk without draft auto-acknowledges cleanly on startup
  await coord.captureImmediate({
    writerId: "w2", sessionId: "2", sourcePath: "Boards/r.board", documentId: "doc-r",
    baseRevisionId: "r0", editRevision: 6, sourceSchemaVersion: 6, reason: "checkpoint", raw: baseRaw
  });
  const { unresolved, readFailed } = await coord.scanUnresolvedOnStartup(app);
  assert.equal(readFailed, false);
  assert.equal(unresolved.length, 0, "CR23: clean restart matching disk must produce zero false notices");
  assert.equal((await coord.listPendingMetadata()).length, 0);
  console.log("✓ CR13/CR14/CR21/CR22/CR23 draft preservation, verified copy ack & clean startup reconciliation");
}

// R07: a failed list/read is retryable, a concurrently removed record is not an error.
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-r07", "infinite-board-dev");
  const sourcePath = "Boards/retry.board";
  const raw = makeBoardJson("doc-retry", "s1");
  const { app } = makeMockApp(new Map([[sourcePath, raw]]));
  await coord.captureImmediate({ writerId: "w", sessionId: "1", sourcePath, documentId: "doc-retry",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw });
  const list = store.listPendingMetadata.bind(store);
  const read = store.readSnapshot.bind(store);
  store.listPendingMetadata = async () => { throw new Error("list offline"); };
  assert.equal((await coord.scanUnresolvedOnStartup(app)).readFailed, true);
  store.listPendingMetadata = list;
  store.readSnapshot = async () => { throw new Error("read offline"); };
  const failed = await coord.scanUnresolvedOnStartup(app);
  assert.equal(failed.readFailed, true);
  assert.equal(failed.unresolved.length, 1);
  assert.equal((await coord.listPendingMetadata()).length, 1);
  store.readSnapshot = async () => null;
  const missing = await coord.scanUnresolvedOnStartup(app);
  assert.equal(missing.readFailed, false);
  assert.equal(missing.unresolved.length, 0);
  store.readSnapshot = read;
  assert.equal((await coord.scanUnresolvedOnStartup(app)).readFailed, false);
  assert.equal((await coord.listPendingMetadata()).length, 0);
  coord.dispose();
  console.log("✓ R07 startup list/read errors retain pending records for retry");
}

// CR17, CR18, CR19: unsupported host storage degrades to memory; quota never evicts sole unresolved snapshot; checksum catches corruption
{
  const { app: oldApp } = makeMockApp(new Map(), new Map(), false);
  const scopeRes = M.resolveVaultRecoveryScope(oldApp);
  assert.equal(scopeRes.persistentCapable, false, "CR17: missing loadLocalStorage must degrade cleanly");

  const tinyQuota = { softBytes: 200, hardBytes: 500, totalBytes: 600, maxUnresolved: 5, checkpointExpiryMs: 1000, reminderDays: 30 };
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-q", "infinite-board-dev", tinyQuota);
  const small1 = makeBoardJson("doc-q1", "a");
  const small2 = makeBoardJson("doc-q2", "b");
  assert.equal((await coord.captureImmediate({ writerId: "w1", sessionId: "1", sourcePath: "a.board", documentId: "doc-q1", baseRevisionId: "r", editRevision: 1, sourceSchemaVersion: 6, reason: "save-failed", raw: small1 })).stored, true);
  const over = await coord.captureImmediate({ writerId: "w2", sessionId: "2", sourcePath: "b.board", documentId: "doc-q2", baseRevisionId: "r", editRevision: 1, sourceSchemaVersion: 6, reason: "save-failed", raw: small2 });
  assert.equal(over.stored, false, "CR18: exceeding quota must refuse new snapshot");
  assert.equal((await coord.listPendingMetadata()).length, 1, "CR18: sole unresolved snapshot must NEVER be evicted");

  const validSnap = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
  assert.equal(M.validateRecoverySnapshot({ ...validSnap, raw: validSnap.raw + " " }, "v-q", "infinite-board-dev", 1024).ok, false, "CR19: checksum mismatch must be rejected");
  console.log("✓ CR17/CR18/CR19 graceful fallback, quota protection & corruption checksum");
}

// CR20: unresolved persisted recovery snapshot blocks trashUnlinkedAttachments from removing referenced orphan image
{
  const h = harness();
  const imgPath = "Boards/a.assets/cr20-protected.png";
  h.contents.set(imgPath, "png");
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-cr20", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  h.view.syncController.host.recoveryCoordinator = coord;
  await coord.captureImmediate({
    writerId: "other-crash", sessionId: "99", sourcePath: "Boards/a.board", documentId: "a",
    baseRevisionId: "r0", editRevision: 9, sourceSchemaVersion: 6, reason: "save-failed",
    raw: makeBoardJson("a", "s99", imgPath)
  });
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.ioController.trashUnlinkedAttachments([imgPath], session);
  assert.equal(h.trashed.length, 0, "CR20: image referenced by unresolved recovery snapshot must NOT be trashed");
  console.log("✓ CR20 unresolved persisted recovery snapshot protects orphan assets from cleanup");
}

// CR01/CR02: legacy board browse, zoom/pan, and laser produce zero recovery snapshots
{
  const h = harness();
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-cr01", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  h.view.syncController.host.recoveryCoordinator = coord;
  await h.view.onLoadFile(h.files.a);
  h.view.syncController.sourceSchemaVersion = 4;
  h.view.data.camera.x = 123;
  h.view.markDirty(false);
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR01/CR02: camera/legacy browse must produce zero recovery snapshots");
  console.log("✓ CR01/CR02 legacy browse & camera changes produce zero recovery snapshots");
}

// CR25 (B-R1): V10 serializes -> user edits V11 -> V10 write fails -> V10 NEVER tagged as seq=11; V11 saved under seq=11
{
  const h = harness();
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-cr25", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  h.view.syncController.host.recoveryCoordinator = coord;
  await h.view.onLoadFile(h.files.a);
  const now = "2026-12-26T00:00:00.000Z";
  h.view.data.elements.push({ id: "v10-stroke", type: "stroke", tool: "pen", color: "#111", size: 3, createdAt: now, updatedAt: now, points: [{ x: 1, y: 1, pressure: 0.5, time: 0 }] });
  h.view.markDirty();
  const rev10 = h.view.syncController.revision;
  let releaseWrite;
  const started = new Promise((res) => {
    const origProcess = h.view.app.vault.process;
    h.view.app.vault.process = async (f, updater) => {
      updater(h.contents.get(f.path));
      res();
      await new Promise((r) => { releaseWrite = r; });
      h.view.app.vault.process = origProcess;
      throw new Error("simulated write failure for v10");
    };
  });
  const savePromise = h.view.saveNow();
  await started;
  // User edits V11 while V10 write is in flight
  h.view.data.elements.push({ id: "v11-stroke", type: "stroke", tool: "pen", color: "#111", size: 3, createdAt: now, updatedAt: now, points: [{ x: 2, y: 2, pressure: 0.5, time: 1 }] });
  h.view.markDirty();
  const rev11 = h.view.syncController.revision;
  assert.ok(rev11 > rev10);
  releaseWrite();
  await savePromise;
  await new Promise((r) => setTimeout(r, 30));
  const pending = await coord.listPendingMetadata();
  assert.ok(pending.length >= 1, "CR25: must persist recovery snapshot on failed write");
  const latestMeta = pending.reduce((a, b) => (a.sequence >= b.sequence ? a : b));
  const latestSnap = await coord.readSnapshot(latestMeta.snapshotId);
  assert.equal(latestMeta.sequence, rev11);
  assert.ok(latestSnap.raw.includes("v11-stroke"), "CR25: highest sequence snapshot MUST contain v11-stroke, NEVER mislabeled v10!");
  console.log("✓ CR25 (B-R1) failed V10 write never mislabels V10 content as V11 sequence");
}

// CR26 (M-R1): three consecutive draft edits on the same board revision persist the latest composing draft
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr26", "infinite-board-dev");
  const raw = makeBoardJson("doc-d", "s1");
  for (const [rev, text] of [[1, "草稿1"], [2, "草稿2"], [3, "草稿3"]]) {
    const res = await coord.captureImmediate({
      writerId: "w-d", sessionId: "1", sourcePath: "Boards/d.board", documentId: "doc-d",
      baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
      draft: { elementId: "t1", elementType: "text", text, composing: true, draftRevision: rev }
    });
    assert.equal(res.stored, true, `CR26: draftRevision=${rev} must be accepted on same editRevision`);
  }
  const pending = await coord.listPendingMetadata();
  const snap = await coord.readSnapshot(pending[0].snapshotId);
  assert.equal(snap.draft.text, "草稿3");
  assert.equal(snap.draft.composing, true);
  assert.equal(snap.draft.draftRevision, 3);
  console.log("✓ CR26 (M-R1) consecutive IME drafts on same board revision retain latest composing draft");
}

// CR28 (M-R2): checkpoint does NOT serialize while input is active; succeeds once input finishes
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr28", "infinite-board-dev");
  let active = true;
  let serializeCalls = 0;
  const scopeKey = coord.scopeKeyFor("doc-28", "w-28", "1");
  coord.scheduleCheckpoint(
    scopeKey,
    200,
    () => {
      serializeCalls += 1;
      return {
        writerId: "w-28", sessionId: "1", sourcePath: "Boards/28.board", documentId: "doc-28",
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson("doc-28", "s28")
      };
    },
    () => active
  );
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(serializeCalls, 0, "CR28: must NEVER serialize while input is active");
  active = false;
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(serializeCalls, 1, "CR28: checkpoint must run once input ends");
  assert.equal((await coord.listPendingMetadata()).length, 1);
  coord.dispose();
  console.log("✓ CR28 (M-R2) active input defers checkpoint serialization until idle");
}

// CR30, CR31, CR32 (B-R3): degraded IDB blocks cleanup, mid-scan recovery write cancels cleanup, active import blocks cleanup
{
  // CR30: indexeddb-open-failed must fail closed on attachment cleanup
  const h30 = harness();
  const p30 = "Boards/a.assets/cr30.png";
  h30.contents.set(p30, "png");
  const coord30 = new M.BoardRecoveryCoordinator(h30.view.plugin.unsavedRecovery);
  coord30.configureForTest(new M.MemoryRecoveryStore(), "v-cr30", "infinite-board-dev");
  coord30.degradedReason = "indexeddb-open-failed";
  h30.view.plugin.recoveryCoordinator = coord30;
  await h30.view.onLoadFile(h30.files.a);
  await h30.view.ioController.trashUnlinkedAttachments([p30], h30.view.boardSession.currentForFile(h30.files.a));
  assert.equal(h30.trashed.length, 0, "CR30 (B-R3): degraded IDB open failure must conservatively block cleanup");

  // CR31: mid-scan recovery write referencing target asset cancels cleanup
  const h31 = harness();
  const p31 = "Boards/a.assets/cr31.png";
  h31.contents.set(p31, "png");
  const store31 = new M.MemoryRecoveryStore();
  const coord31 = new M.BoardRecoveryCoordinator(h31.view.plugin.unsavedRecovery);
  coord31.configureForTest(store31, "v-cr31", "infinite-board-dev");
  h31.view.plugin.recoveryCoordinator = coord31;
  await h31.view.onLoadFile(h31.files.a);
  const origRead31 = h31.view.app.vault.read;
  let reads31 = 0;
  h31.view.app.vault.read = async (f) => {
    const val = await origRead31.call(h31.view.app.vault, f);
    if (f.path === h31.files.a.path) {
      reads31 += 1;
      if (reads31 === 2) {
        await coord31.captureImmediate({
          writerId: "other-closed-view", sessionId: "77", sourcePath: "Boards/other.board", documentId: "doc-o",
          baseRevisionId: "r0", editRevision: 3, sourceSchemaVersion: 6, reason: "unload",
          raw: makeBoardJson("doc-o", "s77", p31)
        });
      }
    }
    return val;
  };
  await h31.view.ioController.trashUnlinkedAttachments([p31], h31.view.boardSession.currentForFile(h31.files.a));
  assert.equal(h31.trashed.length, 0, "CR31 (B-R3): asset added to recovery store mid-scan must not be trashed");

  // CR32: active imageImportTasks blocks attachment cleanup
  const h32 = harness();
  const p32 = "Boards/a.assets/cr32.png";
  h32.contents.set(p32, "png");
  await h32.view.onLoadFile(h32.files.a);
  const fakeTask = { cancelled: false };
  h32.view.imageImportTasks.add(fakeTask);
  await h32.view.ioController.trashUnlinkedAttachments([p32], h32.view.boardSession.currentForFile(h32.files.a));
  h32.view.imageImportTasks.delete(fakeTask);
  assert.equal(h32.trashed.length, 0, "CR32 (B-R3): active image import must block attachment cleanup");
  console.log("✓ CR30/CR31/CR32 (B-R3) degraded IDB, mid-scan recovery write & active import block attachment cleanup");
}

// CR29 (M-R3) & CR36 (M-R5): fast backoff proves dispose cancels retries; 100 normal acks create zero heads
{
  let putCalls = 0;
  const failingStore = new M.MemoryRecoveryStore();
  const origPut = failingStore.putIfNewer.bind(failingStore);
  failingStore.putIfNewer = async () => { putCalls += 1; throw new Error("idb write error"); };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(failingStore, "v-cr29", "infinite-board-dev", M.getRecoveryQuota(false), [25, 50]);
  const r = await coord.captureImmediate({
    writerId: "w-29", sessionId: "1", sourcePath: "a.board", documentId: "d29",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "save-failed", raw: makeBoardJson("d29", "s")
  });
  assert.equal(r.stored, false);
  assert.equal(coord.sessionMemory.size, 1, "M-R4: failed persisted write must mirror into emergency session memory");
  coord.dispose();
  const callsAtDispose = putCalls;
  await new Promise((res) => setTimeout(res, 100));
  assert.equal(putCalls, callsAtDispose, "CR29 (M-R3): zero writes allowed after dispose() past first retry backoff (25ms)");

  // CR36: 100 normal open/save/close acknowledgments with no prior recovery snapshots create 0 head rows
  const cleanStore = new M.MemoryRecoveryStore();
  const coord36 = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord36.configureForTest(cleanStore, "v-cr36", "infinite-board-dev");
  for (let i = 0; i < 100; i += 1) {
    assert.equal(await coord36.acknowledgeSaved(coord36.scopeKeyFor(`doc-${i}`, "w", String(i)), 1), false);
  }
  assert.equal((await coord36.listPendingMetadata()).length, 0);
  cleanStore.putIfNewer = origPut;
  console.log("✓ CR29/CR36 (M-R3/M-R4/M-R5) runtime fallback, dispose cancels 25ms retry & zero head growth on clean sessions");
}

// CR37 (B3-01): S10 -> ACK10(draftRev=0) -> S10/D1 -> reload retains draft
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr37", "infinite-board-dev");
  const raw = makeBoardJson("doc-37", "s10");
  const scopeKey = coord.scopeKeyFor("doc-37", "w", "1");
  assert.equal((await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/37.board", documentId: "doc-37",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw
  })).stored, true);
  await coord.acknowledgeSaved(scopeKey, 10, undefined, 0);
  assert.equal((await coord.listPendingMetadata()).length, 0);
  assert.equal((await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/37.board", documentId: "doc-37",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "新草稿D1", composing: true, draftRevision: 1 }
  })).stored, true);
  const pending = await coord.listPendingMetadata();
  assert.equal(pending.length, 1, "CR37: draft D1 at same board sequence S10 MUST remain visible after ACK10");
  assert.equal((await coord.readSnapshot(pending[0].snapshotId)).draft.text, "新草稿D1");
  console.log("✓ CR37 (B3-01) S10 -> ACK10 -> S10/D1 keeps draft visible");
}

// CR38 (B3-01): S10/D1 written -> late ACK10(draftRev=0) keeps draft -> S11+ACK11(draftRev=1) resolves
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr38", "infinite-board-dev");
  const raw = makeBoardJson("doc-38", "s10");
  const scopeKey = coord.scopeKeyFor("doc-38", "w", "1");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/38.board", documentId: "doc-38",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "迟到ACK保护草稿", composing: false, draftRevision: 1 }
  });
  await coord.acknowledgeSaved(scopeKey, 10, undefined, 0);
  assert.equal((await coord.listPendingMetadata()).length, 1, "CR38: late ACK10(draftRev=0) MUST NOT delete D1");
  await coord.acknowledgeSaved(scopeKey, 11, undefined, 1);
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR38: committed S11+ACK11(draftRev=1) resolves draft");
  console.log("✓ CR38 (B3-01) late board ACK preserves newer draft until committed");
}

// CR39 (B3-01): discarding one snapshot at same sequence keeps sibling unresolved draft visible
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr39", "infinite-board-dev");
  const raw = makeBoardJson("doc-39", "s10");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/39.board", documentId: "doc-39",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D1-keep", composing: false, draftRevision: 1 }
  });
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/39.board", documentId: "doc-39",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D2-discard", composing: false, draftRevision: 2 }
  });
  const before = await coord.listPendingMetadata();
  assert.equal(before.length, 2);
  const d2 = before.find((m) => m.draftRevision === 2);
  await coord.discardSnapshot(d2.snapshotId);
  const after = await coord.listPendingMetadata();
  assert.equal(after.length, 1, "CR39: discarding D2 must NOT advance ack watermark and hide D1");
  assert.equal(after[0].draftRevision, 1);
  console.log("✓ CR39 (B3-01) single-row discard leaves sibling draft visible");
}

// CR40 (B3-01/M3-03): orphan draft (boardCopyVerified=true) survives normal ACK and quota pressure
{
  const store = new M.MemoryRecoveryStore();
  const quota = { ...M.getRecoveryQuota(false), totalBytes: 2500, hardBytes: 2500, maxUnresolved: 5 };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr40", "infinite-board-dev", quota);
  const raw = makeBoardJson("doc-40", "s10");
  const scopeKey = coord.scopeKeyFor("doc-40", "w", "1");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/40.board", documentId: "doc-40",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "deleted-id", elementType: "text", text: "孤儿草稿必须存活", composing: false, draftRevision: 1 }
  });
  const orphanMeta = (await coord.listPendingMetadata())[0];
  await coord.markBoardRecoveredKeepDraft(orphanMeta.snapshotId);
  await coord.acknowledgeSaved(scopeKey, 100, undefined, 99);
  assert.equal((await coord.listPendingMetadata()).length, 1, "CR40: orphan draft survives normal ACK");
  // Trigger quota pressure with 2 more checkpoints on same scope
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/40.board", documentId: "doc-40",
    baseRevisionId: "r0", editRevision: 101, sourceSchemaVersion: 6, reason: "checkpoint", raw
  });
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/40.board", documentId: "doc-40",
    baseRevisionId: "r0", editRevision: 102, sourceSchemaVersion: 6, reason: "checkpoint", raw
  });
  const surviving = await coord.listPendingMetadata();
  assert.ok(surviving.some((m) => m.snapshotId === orphanMeta.snapshotId), "CR40: orphan draft survives 2-row cap and quota pressure");
  console.log("✓ CR40 (B3-01/M3-03) verified-board orphan draft survives ACK & quota pressure");
}

// CR41 (B3-02): failed V10 write while actively drawing V11 preserves complete stroke points & pressures
{
  const h = harness();
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-cr41", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  h.view.syncController.host.recoveryCoordinator = coord;
  await h.view.onLoadFile(h.files.a);
  const now = new Date().toISOString();
  h.view.data.elements.push({ id: "v10-stroke", type: "stroke", tool: "pen", color: "#111", size: 3, createdAt: now, updatedAt: now, points: [{ x: 1, y: 1, pressure: 0.4, time: 0 }] });
  h.view.markDirty();
  const rev10 = h.view.syncController.revision;

  let releaseWrite;
  const startedWrite = new Promise((r) => {
    const origProcess = h.view.app.vault.process;
    h.view.app.vault.process = async (f, fn) => {
      r();
      await new Promise((res) => { releaseWrite = res; });
      h.view.app.vault.process = origProcess;
      throw new Error("v10 write failed");
    };
  });
  const savePromise = h.view.saveNow();
  await startedWrite;

  // Start next stroke V11 (active input, only first sample point so far!)
  const stroke11 = { id: "v11-full-stroke", type: "stroke", tool: "pen", color: "#222", size: 4, createdAt: now, updatedAt: now, points: [{ x: 10, y: 10, pressure: 0.2, time: 1 }] };
  h.view.markDirty(false);
  h.view.currentStroke = stroke11;
  h.view.drawingPointer = 7;
  h.view.data.elements.push(stroke11);
  const rev11 = h.view.syncController.revision;
  assert.ok(rev11 > rev10);

  // V10 fails while stroke V11 is STILL active
  releaseWrite();
  await savePromise;
  await new Promise((r) => setTimeout(r, 30));
  const midPending = await coord.listPendingMetadata();
  assert.ok(midPending.every((m) => m.sequence < rev11), "CR41: half-drawn active stroke MUST NOT occupy V11 recovery sequence");

  // User appends remaining samples and finishes stroke V11
  stroke11.points.push({ x: 50, y: 60, pressure: 0.65, time: 20 });
  stroke11.points.push({ x: 99, y: 123, pressure: 0.91, time: 40 });
  h.view.currentStroke = null;
  h.view.drawingPointer = null;
  h.view.scheduleSave(900);
  await new Promise((r) => setTimeout(r, 300));
  const afterPending = await coord.listPendingMetadata();
  const latest = afterPending.find((m) => m.sequence === rev11);
  assert.ok(latest, "CR41: completed stroke V11 must be persisted after input finishes");
  const snap = await coord.readSnapshot(latest.snapshotId);
  const parsed = M.parseBoard(snap.raw);
  const recoveredStroke = parsed.elements.find((el) => el.id === "v11-full-stroke");
  assert.equal(recoveredStroke.points.length, 3, "CR41: must preserve ALL stroke sample points");
  assert.equal(recoveredStroke.points[2].x, 99);
  assert.equal(recoveredStroke.points[2].y, 123);
  assert.equal(recoveredStroke.points[2].pressure, 0.91);
  coord.dispose();
  console.log("✓ CR41 (B3-02) failed V10 during active V11 stroke preserves full trajectory & pressure");
}

// CR42 & CR43 (B3-03): completing D1 never cancels D2; stale D1 retry never overwrites D2
{
  const store = new M.MemoryRecoveryStore();
  let releaseFirst;
  let callCount = 0;
  const origPut = store.putIfNewer.bind(store);
  store.putIfNewer = async (snap, q) => {
    callCount += 1;
    if (callCount === 1) {
      await new Promise((res) => { releaseFirst = res; });
    }
    return origPut(snap, q);
  };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr42", "infinite-board-dev", M.getRecoveryQuota(false), [40, 80]);
  const raw = makeBoardJson("doc-42", "s1");
  const scopeKey = coord.scopeKeyFor("doc-42", "w", "1");
  const p1 = coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/42.board", documentId: "doc-42",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D1", composing: true, draftRevision: 1 }
  });
  await new Promise((r) => setTimeout(r, 15));
  // Schedule D2 while D1 is still in flight
  coord.scheduleCheckpoint(scopeKey, 200, () => ({
    writerId: "w", sessionId: "1", sourcePath: "Boards/42.board", documentId: "doc-42",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D2", composing: false, draftRevision: 2 }
  }));
  releaseFirst();
  await p1;
  await new Promise((r) => setTimeout(r, 280));
  const pending42 = await coord.listPendingMetadata();
  assert.equal(pending42[0].draftRevision, 2, "CR42: completing D1 must NEVER cancel newly scheduled D2");
  coord.dispose();

  // CR43: failed D1 schedules retry; D2 succeeds before retry fires; D1 retry must NOT overwrite or cancel D2
  const store43 = new M.MemoryRecoveryStore();
  let calls43 = 0;
  const origPut43 = store43.putIfNewer.bind(store43);
  store43.putIfNewer = async (snap, q) => {
    calls43 += 1;
    if (snap.draft?.draftRevision === 1) throw new Error("transient d1 fail");
    return origPut43(snap, q);
  };
  const coord43 = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord43.configureForTest(store43, "v-cr43", "infinite-board-dev", M.getRecoveryQuota(false), [40, 80]);
  await coord43.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/43.board", documentId: "doc-43",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D1-fail", composing: true, draftRevision: 1 }
  });
  await coord43.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/43.board", documentId: "doc-43",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "t1", elementType: "text", text: "D2-ok", composing: false, draftRevision: 2 }
  });
  const callsAfterD2 = calls43;
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(calls43, callsAfterD2, "CR43: stale D1 retry must not run after newer D2 succeeded");
  assert.equal((await coord43.listPendingMetadata())[0].draftRevision, 2);
  coord43.dispose();
  console.log("✓ CR42/CR43 (B3-03) in-flight completion & stale retries never cancel or overwrite newer checkpoints");
}

// CR44 (B3-04): Vault-wide in-flight import registry blocks View B cleanup while View A batch imports
{
  const registry = new M.InFlightAssetRegistry();
  const hA = harness();
  const hB = harness();
  // Share same contents & inFlightAssets across two views
  const sharedPath = "Boards/a.assets/cr44-first.png";
  hB.contents = hA.contents;
  hA.view.plugin.inFlightAssets = registry;
  hA.view.ioController.host.inFlightAssets = registry;
  hB.view.plugin.inFlightAssets = registry;
  hB.view.ioController.host.inFlightAssets = registry;
  await hA.view.onLoadFile(hA.files.a);
  await hB.view.onLoadFile(hB.files.a);
  // View A starts import & writes first image (paused before InsertElementsCommand)
  const tok = registry.beginImport();
  const releasePath = registry.protectPath(sharedPath);
  hA.contents.set(sharedPath, "png-bytes");
  // View B attempts cleanup while View A is still decoding image 2
  await hB.view.ioController.trashUnlinkedAttachments([sharedPath], hB.view.boardSession.currentForFile(hB.files.a));
  assert.equal(hB.trashed.length, 0, "CR44: View B must NOT trash View A's in-flight imported attachment");
  releasePath();
  registry.endImport(tok);
  console.log("✓ CR44 (B3-04) vault-wide in-flight import blocks sibling view cleanup");
}

// CR45 (B3-04): uninitialized coordinator and cross-store fingerprint mutation fail closed
{
  const h = harness();
  const p = "Boards/a.assets/cr45.png";
  h.contents.set(p, "png");
  const uninitCoord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  h.view.plugin.recoveryCoordinator = uninitCoord;
  await h.view.onLoadFile(h.files.a);
  await h.view.ioController.trashUnlinkedAttachments([p], h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.trashed.length, 0, "CR45: uninitialized coordinator must fail closed");
  // Simulate second-window mutation during final verifyUnchanged disk read
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-cr45", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  let injected = false;
  const origRead = h.view.app.vault.read;
  h.view.app.vault.read = async (f) => {
    const val = await origRead.call(h.view.app.vault, f);
    if (!injected && f.path === h.files.a.path) {
      injected = true;
      // Directly mutate backing store bypassing coordinator mutationVersion!
      await store.putIfNewer({
        formatVersion: 1, snapshotId: "other-win-snap", scopeKey: "v-cr45|other|d|w|99",
        vaultScope: "v-cr45", channel: "other", writerId: "w", sessionId: "99",
        sequence: 1, sourcePath: "Boards/other.board", documentId: "d", baseRevisionId: "r0",
        editRevision: 1, sourceSchemaVersion: 6, capturedAt: Date.now(),
        byteLength: 10, checksum: "abc", reason: "save-failed", raw: "{}", assetPaths: [p], hasDraft: false
      }, M.getRecoveryQuota(false));
    }
    return val;
  };
  await h.view.ioController.trashUnlinkedAttachments([p], h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.trashed.length, 0, "CR45: second-window store mutation during final check must abort cleanup");
  console.log("✓ CR45 (B3-04) uninitialized coordinator & cross-window store mutation fail closed");
}

// CR46 (M3-02): runtime IDB failure preserves full IME draft in emergency session memory
{
  const failingStore = new M.MemoryRecoveryStore();
  failingStore.putIfNewer = async () => { throw new Error("quota/runtime error"); };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(failingStore, "v-cr46", "infinite-board-dev", M.getRecoveryQuota(false), []);
  const raw = makeBoardJson("doc-46", "s1");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/46.board", documentId: "doc-46",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "orphan-el", elementType: "text", text: "内存回退IME草稿", composing: true, draftRevision: 3 }
  });
  // Older failed retry must NOT overwrite newer memory draft
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/46.board", documentId: "doc-46",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "orphan-el", elementType: "text", text: "旧草稿不应覆盖", composing: true, draftRevision: 1 }
  });
  assert.equal(mem.size, 1);
  assert.equal(mem.list()[0].draft.text, "内存回退IME草稿");
  const vault = new Map();
  const app = {
    vault: {
      getAbstractFileByPath: (p) => (p === "Infinite Board Recoveries" ? new TestFolder() : (vault.has(p) ? Object.assign(new TestFile(), { path: p }) : null)),
      createFolder: async () => {},
      create: async (p, c) => { vault.set(p, c); return Object.assign(new TestFile(), { path: p }); },
      read: async (f) => vault.get(f.path)
    }
  };
  const saved = await M.saveEmergencyUnsavedSnapshot(app, mem, mem.list()[0]);
  assert.equal(saved.unappliedDraft.text, "内存回退IME草稿");
  assert.equal(mem.size, 1, "CR46: orphan draft must remain in emergency memory after board copy save");
  assert.equal(mem.list()[0].boardCopyVerified, true);
  coord.dispose();
  console.log("✓ CR46 (M3-02) runtime failure retains full IME draft & orphan draft in emergency memory");
}

// CR47 (M3-03): at maxUnresolved, existing scope updates succeed while new scope fails with evictedCount=0
{
  const store = new M.MemoryRecoveryStore();
  const quota = { ...M.getRecoveryQuota(false), maxUnresolved: 2, totalBytes: 1_000_000, hardBytes: 100_000 };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr47", "infinite-board-dev", quota);
  const raw = makeBoardJson("doc-47", "s1");
  assert.equal((await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "a.board", documentId: "d1",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw
  })).stored, true);
  assert.equal((await coord.captureImmediate({
    writerId: "w", sessionId: "2", sourcePath: "b.board", documentId: "d2",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw
  })).stored, true);
  // Updating existing scope 1 MUST still succeed
  assert.equal((await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "a.board", documentId: "d1",
    baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "checkpoint", raw
  })).stored, true);
  // Adding new scope 3 MUST fail with evictedCount === 0 and preserve existing scopes
  const rejected = await coord.captureImmediate({
    writerId: "w", sessionId: "3", sourcePath: "c.board", documentId: "d3",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw
  });
  assert.equal(rejected.stored, false);
  assert.equal(rejected.reason, "quota");
  assert.equal(rejected.evictedCount, 0);
  assert.equal((await coord.listPendingMetadata()).length, 3, "CR47: old records (2 in scope 1 + 1 in scope 2) must stay intact");
  console.log("✓ CR47 (M3-03) maxUnresolved permits existing scope updates and rejects new scope without evicting");
}

// CR48 (M3-04): dispose() while init() is awaiting DB open immediately closes late-opened store
{
  let closed = false;
  let resolveOpen;
  const openPromise = new Promise((res) => { resolveOpen = res; });
  const kv = new Map();
  const fakeApp = {
    loadLocalStorage: (k) => kv.get(k),
    saveLocalStorage: (k, v) => { kv.set(k, v); }
  };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initPromise = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openPromise;
      return {
        mode: "indexeddb",
        putIfNewer: async () => ({ stored: true }),
        acknowledge: async () => false,
        listPendingMetadata: async () => [],
        readSnapshot: async () => null,
        markBoardRecoveredKeepDraft: async () => false,
        deleteSnapshot: async () => false,
        listProtectedAssetPaths: async () => new Set(),
        listProtectedAssetPathsForVault: async () => new Set(),
        close: () => { closed = true; }
      };
    });
    coord.dispose();
    resolveOpen();
    await initPromise;
    assert.equal(closed, true, "CR48: late-opened store after dispose() must be closed immediately");
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR48 (M3-04) dispose() during async init() closes late-opened store");
}

// M3-01 & MIN3-02: createRecoveryCopy ACKs frozen revision only; camera-only markCameraDirty skips checkpoints
{
  const h = harness();
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(h.view.plugin.unsavedRecovery);
  coord.configureForTest(store, "v-m301", "infinite-board-dev");
  h.view.plugin.recoveryCoordinator = coord;
  h.view.syncController.host.recoveryCoordinator = coord;
  await h.view.onLoadFile(h.files.a);
  // MIN3-02: camera-only markCameraDirty must NOT trigger persistent recovery checkpoint
  h.view.markCameraDirty();
  assert.equal(h.view.hasPersistentContentDirty, false, "MIN3-02: camera-only change must not mark persistent content dirty");
  // M3-01: capture V10 copy, advance revision to V11 during async create, verify V11 snapshot is NOT acked
  h.view.markDirty();
  const rev10 = h.view.syncController.revision;
  const session = h.view.boardSession.currentForFile(h.files.a);
  const frozenSnapshot = structuredClone(h.view.data);
  let releaseCreate;
  const origCreate = h.view.app.vault.create;
  let createStarted;
  const started = new Promise((r) => { createStarted = r; });
  h.view.app.vault.create = async (p, c) => {
    createStarted();
    await new Promise((r) => { releaseCreate = r; });
    return origCreate.call(h.view.app.vault, p, c);
  };
  const copyPromise = h.view.syncController.createRecoveryCopy("备份", {
    file: h.files.a, session, snapshot: frozenSnapshot, editRevision: rev10, committedDraftRevision: 0, hasPendingDraft: false
  });
  await started;
  h.view.markDirty();
  const rev11 = h.view.syncController.revision;
  await coord.captureImmediate({
    writerId: h.view.recoveryOwnerId, sessionId: String(session.id), sourcePath: h.files.a.path,
    documentId: h.view.data.revision.documentId, baseRevisionId: h.view.data.revision.revisionId,
    editRevision: rev11, sourceSchemaVersion: 6, reason: "checkpoint", raw: M.serializeBoard(h.view.data)
  });
  releaseCreate();
  await copyPromise;
  await new Promise((r) => setTimeout(r, 20));
  const remaining = await coord.listPendingMetadata();
  assert.equal(remaining.length, 1, "M3-01: recovery copy of V10 must NOT acknowledge newer V11");
  assert.equal(remaining[0].sequence, rev11);
  coord.dispose();
  console.log("✓ M3-01 & MIN3-02 frozen recovery copy ACK & camera-only dirty separation");
}

// CR51 (B4-01): dirty board + open text editor + repeated 600ms autosave retries NEVER starve IME draft checkpoint
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr51", "infinite-board-dev");
  const h = harness({ recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  const now = new Date().toISOString();
  h.view.data.elements.push({ id: "t-51", type: "text", variant: "text", text: "原文", x: 0, y: 0, width: 200, height: 60, fontSize: 18, color: "#111", rotation: 0, createdAt: now, updatedAt: now });
  h.view.markDirty();
  h.view.textEditorOverlay = {
    isActive: () => true,
    isComposing: () => true,
    hasUnsavedDraft: () => true,
    peekTypedDraft: () => ({ elementId: "t-51", elementType: "text", text: "未提交IME草稿-CR51" }),
    commitAndClose: () => true,
    cancel: () => {},
    dispose: () => {}
  };
  h.view.draftRevisionCounter = 1;
  h.view.scheduleDraftRecoveryCheckpoint();
  // Fire repeated defer-input autosave retries every 250ms (faster than 800ms draft delay)
  for (let i = 0; i < 6; i += 1) {
    assert.equal(await h.view.saveNow(), "deferred");
    await new Promise((r) => setTimeout(r, 200));
  }
  const pending = await coord.listPendingMetadata();
  assert.ok(pending.length >= 1, "CR51 (B4-01): repeated defer-input retries MUST NOT starve IME draft checkpoint");
  const snap = await coord.readSnapshot(pending[0].snapshotId);
  assert.equal(snap?.draft?.text, "未提交IME草稿-CR51");
  coord.dispose();
  clearTimeout(h.view.syncController.saveTimer);
  console.log("✓ CR51 (B4-01) repeated autosave defer-input retries never starve IME draft checkpoint");
}

// CR52 (B4-02): forced failing IDB + orphan IME draft survives normal save, createRecoveryCopy & failed unload
{
  const failingStore = new M.MemoryRecoveryStore();
  failingStore.putIfNewer = async () => { throw new Error("idb outage"); };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(failingStore, "v-cr52", "infinite-board-dev", M.getRecoveryQuota(false), []);
  const h = harness({ unsavedRecovery: mem, recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  const key = `${h.view.recoveryOwnerId}:${session.id}`;
  mem.capture(key, h.files.a.path, M.serializeBoard(h.view.data), {
    draft: { elementId: "missing-el", elementType: "text", text: "孤儿内存草稿-CR52", composing: true, draftRevision: 3 },
    editRevision: h.view.syncController.revision
  });
  // 1) Normal saveNow must NOT clear unresolved emergency draft
  h.view.markDirty();
  assert.equal(await h.view.saveNow(), "saved");
  assert.equal(mem.size, 1, "CR52: normal saveNow must preserve unresolved emergency draft");
  assert.equal(mem.list()[0].draft?.text, "孤儿内存草稿-CR52");
  // 2) createRecoveryCopy with pending draft must mark boardCopyVerified instead of deleting draft
  await h.view.syncController.createRecoveryCopy("备份", {
    file: h.files.a, session, snapshot: structuredClone(h.view.data),
    editRevision: h.view.syncController.revision, committedDraftRevision: 0, hasPendingDraft: true,
    pendingDraft: { elementId: "missing-el", elementType: "text", text: "孤儿内存草稿-CR52", composing: true, draftRevision: 3 }
  });
  assert.equal(mem.size, 1, "CR52: createRecoveryCopy with pending draft must keep emergency draft");
  assert.equal(mem.list()[0].boardCopyVerified, true);
  // 3) B5-01: newer draft-less board snapshot MUST succeed in active slot while orphan D3 stays intact
  const vNew = h.view.syncController.revision + 1;
  const capturedNew = mem.capture(key, h.files.a.path, M.serializeBoard(h.view.data), { editRevision: vNew });
  assert.equal(capturedNew, true, "CR52 (B5-01): newer board snapshot must not be blocked by orphan draft D3");
  assert.equal(mem.size, 2, "CR52 (B5-01): both orphan draft D3 and newer board must coexist");
  assert.ok(mem.list().some((s) => s.boardCopyVerified && s.draft?.text === "孤儿内存草稿-CR52"));
  assert.ok(mem.list().some((s) => !s.boardCopyVerified && s.editRevision === vNew));
  // 4) Actual failed onUnloadFile (vault.create throws) must keep orphan draft intact and capture unload draft
  const origCreate52 = h.view.app.vault.create;
  h.view.app.vault.create = async () => { throw new Error("unload disk full"); };
  h.view.markDirty();
  h.view.markDirty();
  h.view.preservedUncommittedDraft = { elementId: "missing-el-2", elementType: "text", text: "卸载失败草稿-CR52" };
  h.view.draftRevisionCounter = 5;
  await assert.rejects(() => h.view.onUnloadFile(h.files.a), /unload disk full/);
  h.view.app.vault.create = origCreate52;
  assert.ok(mem.list().some((s) => s.boardCopyVerified && s.draft?.text === "孤儿内存草稿-CR52"), "CR52: failed onUnloadFile must preserve orphan draft");
  assert.ok(mem.list().some((s) => !s.boardCopyVerified && s.draft?.text === "卸载失败草稿-CR52"), "CR52: failed onUnloadFile must capture new emergency draft");
  coord.dispose();
  console.log("✓ CR52 (B4-02) orphan emergency draft survives normal save, recovery copy, draft-less retry & failed unload");
}

// CR53 (B4-03): replaced TFile (same path, same mtime, same size, new object) after confirm/scan/batch item 1 is skipped
{
  const h = harness();
  const p1 = "Boards/a.assets/cr53-1.png";
  const p2 = "Boards/a.assets/cr53-2.png";
  h.contents.set(p1, "1");
  h.contents.set(p2, "2");
  await h.view.onLoadFile(h.files.a);
  const origFile1 = h.view.app.vault.getAbstractFileByPath(p1);
  origFile1.stat = { mtime: 100, size: 1 };
  const origFile2 = h.view.app.vault.getAbstractFileByPath(p2);
  origFile2.stat = { mtime: 100, size: 1 };
  const confirmed = [
    { path: p1, entry: origFile1, identity: { path: p1, mtime: 100, size: 1 } },
    { path: p2, entry: origFile2, identity: { path: p2, mtime: 100, size: 1 } }
  ];
  // Simulate Sync replacing p2 with a brand-new TFile object with identical path, mtime, size
  h.fileObjects.set(p2, Object.assign(new TestFile(), { path: p2, stat: { mtime: 100, size: 1 } }));
  await h.view.ioController.trashUnlinkedAttachments([p1, p2], h.view.boardSession.currentForFile(h.files.a), confirmed);
  assert.deepEqual(h.trashed, [p1], "CR53 (B4-03): replaced same-path/mtime/size TFile p2 must NEVER be trashed");

  // Mid-batch replacement: replace p4 INSIDE vault.trash(p3)
  const p3 = "Boards/a.assets/cr53-3.png";
  const p4 = "Boards/a.assets/cr53-4.png";
  h.contents.set(p3, "3");
  h.contents.set(p4, "4");
  const origFile3 = h.view.app.vault.getAbstractFileByPath(p3);
  origFile3.stat = { mtime: 200, size: 1 };
  const origFile4 = h.view.app.vault.getAbstractFileByPath(p4);
  origFile4.stat = { mtime: 200, size: 1 };
  const confirmedMid = [
    { path: p3, entry: origFile3, identity: { path: p3, mtime: 200, size: 1 } },
    { path: p4, entry: origFile4, identity: { path: p4, mtime: 200, size: 1 } }
  ];
  const origTrash53 = h.view.app.vault.trash;
  h.view.app.vault.trash = async (f, sys) => {
    if (f.path === p3) {
      h.fileObjects.set(p4, Object.assign(new TestFile(), { path: p4, stat: { mtime: 200, size: 1 } }));
    }
    return origTrash53.call(h.view.app.vault, f, sys);
  };
  await h.view.ioController.trashUnlinkedAttachments([p3, p4], h.view.boardSession.currentForFile(h.files.a), confirmedMid);
  h.view.app.vault.trash = origTrash53;
  assert.deepEqual(h.trashed, [p1, p3], "CR53 (M5-04): mid-batch replacement of p4 during trash(p3) must skip p4");
  console.log("✓ CR53 (B4-03) replaced TFile after confirmation & mid-batch is skipped even with identical stat");
}

// CR54 (M4-01): captureImmediate during pending async init() migrates cleanly to opened persistent store
{
  let resolveOpen;
  const openGate = new Promise((r) => { resolveOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const targetStore = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initPromise = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      return targetStore;
    });
    // Capture snapshot while DB open is still pending
    await coord.captureImmediate({
      writerId: "w-54", sessionId: "1", sourcePath: "Boards/54.board", documentId: "doc-54",
      baseRevisionId: "r0", editRevision: 3, sourceSchemaVersion: 6, reason: "background",
      raw: makeBoardJson("doc-54", "s54"),
      draft: { elementId: "t54", elementType: "text", text: "初始化期草稿", composing: false, draftRevision: 1 }
    });
    resolveOpen();
    await initPromise;
    const migrated = await coord.listPendingMetadata();
    assert.equal(migrated.length, 1, "CR54 (M4-01): pre-init snapshot must migrate into opened store");
    assert.equal((await coord.readSnapshot(migrated[0].snapshotId))?.draft?.text, "初始化期草稿");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR54 (M4-01) snapshot captured during pending init() migrates cleanly to opened store");
}

// CR55 (M4-02): degraded indexeddb-unavailable marks references untrusted and blocks attachment cleanup
{
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = undefined;
  try {
    await coord.init(fakeApp, "infinite-board-dev", false);
    assert.equal(coord.canVerifyPersistentReferences.trusted, false);
    assert.equal(coord.canVerifyPersistentReferences.reason, "indexeddb-unavailable");
    const h = harness({ recoveryCoordinator: coord });
    const p = "Boards/a.assets/cr55.png";
    h.contents.set(p, "png");
    await h.view.onLoadFile(h.files.a);
    await h.view.ioController.trashUnlinkedAttachments([p], h.view.boardSession.currentForFile(h.files.a));
    assert.equal(h.trashed.length, 0, "CR55 (M4-02): untrusted indexeddb-unavailable mode must block attachment cleanup");
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR55 (M4-02) indexeddb-unavailable degrades trust and blocks attachment cleanup");
}

// CR57 (M4-03): reverting typed draft back to original via real TextEditorOverlay commit acknowledges persisted draft
{
  function makeEditorNode(tag) {
    const listeners = new Map();
    return {
      tag, value: "", rows: 1, style: { setProperty() {} }, classList: { add() {} },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, extra = {}) {
        for (const fn of [...(listeners.get(type) ?? [])]) fn({ preventDefault() {}, stopPropagation() {}, ...extra });
      },
      createEl(childTag) { return makeEditorNode(childTag); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
      focus() {}, blur() {}, setSelectionRange() {}, remove() {}
    };
  }
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr57", "infinite-board-dev");
  const h = harness({ recoveryCoordinator: coord });
  const board = JSON.parse(makeBoardJson("doc-57", "s1"));
  const textEl = { id: "t57", type: "text", variant: "text", text: "原文", x: 0, y: 0, width: 200, height: 60, fontSize: 18, color: "#111", rotation: 0, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  board.elements.push(textEl);
  h.contents.set(h.files.a.path, JSON.stringify(board));
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  const origDoc = ctx.document;
  const origAC = ctx.AbortController;
  ctx.document = { ...(origDoc ?? {}), activeElement: null };
  ctx.AbortController = AbortController;
  try {
    const parent = {
      createDiv: () => makeEditorNode("div"),
      createEl: (tag) => makeEditorNode(tag),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
    };
    const overlay = new M.TextEditorOverlay(parent, {
      onCommit: (id, nextText) => h.view.handleTextEditorCommit(id, nextText),
      onCancel: () => h.view.clearPendingDraftRecoveryCheckpoint(),
      onDraftInput: () => {
        h.view.draftRevisionCounter += 1;
        h.view.scheduleDraftRecoveryCheckpoint();
      }
    });
    h.view.textEditorOverlay = overlay;
    const loadedText = h.view.data.elements.find((el) => el.id === "t57");
    assert.ok(loadedText, "CR57: loaded text element t57 must exist");
    overlay.open(loadedText, { x: 0, y: 0, zoom: 1 });
    overlay.textarea.value = "临时修改";
    overlay.textarea.dispatch("input");
    await coord.captureImmediate({
      writerId: h.view.recoveryOwnerId, sessionId: String(session.id), sourcePath: h.files.a.path,
      documentId: h.view.data.revision.documentId, baseRevisionId: h.view.data.revision.revisionId,
      editRevision: h.view.syncController.revision, sourceSchemaVersion: 6, reason: "draft",
      raw: M.serializeBoard(h.view.data),
      draft: { elementId: "t57", elementType: "text", text: "临时修改", composing: false, draftRevision: h.view.draftRevisionCounter }
    });
    assert.equal((await coord.listPendingMetadata()).length, 1);
    // Revert back to original text and commit through the REAL TextEditorOverlay -> handleTextEditorCommit path
    overlay.textarea.value = "原文";
    overlay.commitAndClose(false);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal((await coord.listPendingMetadata()).length, 0, "CR57: real TextEditorOverlay reverted clean commit must clear stale draft");
  } finally {
    ctx.document = origDoc;
    ctx.AbortController = origAC;
  }
  coord.dispose();
  console.log("✓ CR57 (M4-03) real TextEditorOverlay reverted clean commit acknowledges stale persisted draft");
}

// CR58 (MIN4-01): real viewport zoomByStep / onWheel / fitContent keep persistent content clean & 0 checkpoints even after delay
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr58", "infinite-board-dev");
  const h = harness({ recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  h.view.canvas = { clientWidth: 1000, clientHeight: 800, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }) };
  h.view.viewport.zoomByStep(1.25);
  h.view.viewport.onWheel({ clientX: 500, clientY: 400, deltaX: 12, deltaY: -40, ctrlKey: true, metaKey: false, preventDefault: () => {} });
  h.view.viewport.fitContent();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(h.view.hasPersistentContentDirty, false, "CR58 (MIN4-01): viewport zoom/wheel/fit must NOT mark persistent content dirty");
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR58 (MIN4-01): camera operations must produce 0 recovery checkpoints even after delay");
  assert.equal(coord.pendingByScope.size, 0, "CR58 (MIN4-01): camera operations must leave 0 pending timers");
  coord.dispose();
  clearTimeout(h.view.syncController.saveTimer);
  console.log("✓ CR58 (MIN4-01) real viewport zoomByStep, onWheel & fitContent keep persistent content clean after delay");
}

// CR59 (MIN4-02): 200 distinct sessions bound latestVersionByScope <= 128 and idle heads <= 64
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr59", "infinite-board-dev");
  const raw = makeBoardJson("doc-59", "s1");
  for (let i = 0; i < 200; i += 1) {
    const scopeKey = coord.scopeKeyFor(`doc-${i}`, "w", String(i));
    await coord.captureImmediate({
      writerId: "w", sessionId: String(i), sourcePath: `Boards/${i}.board`, documentId: `doc-${i}`,
      baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw
    });
    await coord.acknowledgeSaved(scopeKey, 1);
  }
  assert.ok(coord.latestVersionByScope.size <= 128, `CR59: version cursors must be bounded (got ${coord.latestVersionByScope.size})`);
  coord.dispose();
  console.log("✓ CR59 (MIN4-02) 200 sessions keep coordinator version cursors bounded");
}

// CR44 upgraded (M4-04): two real views sharing ONE Vault via harness({ sharedState, inFlightAssets, workspaceLeaves })
{
  const sharedRegistry = new M.InFlightAssetRegistry();
  const leaves = [];
  const hA = harness({ inFlightAssets: sharedRegistry, workspaceLeaves: leaves });
  const hB = harness({ sharedState: hA.sharedState, inFlightAssets: sharedRegistry, workspaceLeaves: leaves });
  leaves.push({ view: hA.view }, { view: hB.view });
  await hA.view.onLoadFile(hA.files.a);
  await hB.view.onLoadFile(hB.files.a);
  // Real Vault-shared batch import paused before image 2 write
  let binCalls = 0;
  let releaseImg2;
  const img1Written = new Promise((res) => {
    const origCreateBin = hA.view.app.vault.createBinary;
    hA.view.app.vault.createBinary = async (p, buf) => {
      binCalls += 1;
      if (binCalls === 2) {
        res();
        await new Promise((r) => { releaseImg2 = r; });
      }
      return origCreateBin.call(hA.view.app.vault, p, buf);
    };
  });
  const importPromise = hA.view.importImages([
    { name: "one.png", type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) },
    { name: "two.png", type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) }
  ], { x: 0, y: 0 });
  await img1Written;
  const writtenFirst = [...hA.binaries.keys()][0];
  assert.ok(writtenFirst, "CR44-real: first image must be written into shared Vault before pause");
  await hB.view.ioController.trashUnlinkedAttachments([writtenFirst], hB.view.boardSession.currentForFile(hB.files.a));
  assert.equal(hB.trashed.length, 0, "CR44-real: View B must NOT trash View A's in-flight batch image");
  releaseImg2();
  await importPromise;
  assert.ok(hA.view.data.elements.some((el) => el.type === "image" && el.path === writtenFirst));
  console.log("✓ CR44-real (M4-04) real shared-Vault batch import blocks sibling view cleanup");
}

// CR45 upgraded (M4-04): coordinator wired at view construction + mutation strictly during FINAL verifyUnchanged read
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr45r", "infinite-board-dev");
  const h = harness({ recoveryCoordinator: coord });
  const p = "Boards/a.assets/cr45-real.png";
  h.contents.set(p, "png");
  await h.view.onLoadFile(h.files.a);
  const origRead = h.view.app.vault.read;
  let readCount = 0;
  h.view.app.vault.read = async (f) => {
    const val = await origRead.call(h.view.app.vault, f);
    if (f.path === h.files.a.path) {
      readCount += 1;
      // Read 1 = initial disk read; Read 2 = first verifyUnchanged (after initial recovery scan passed)
      if (readCount === 2) {
        await store.putIfNewer({
          formatVersion: 1, snapshotId: "cr45-final-race", scopeKey: "v-cr45r|other|d|w|9",
          vaultScope: "v-cr45r", channel: "other", writerId: "w", sessionId: "9",
          sequence: 1, sourcePath: "Boards/other.board", documentId: "d", baseRevisionId: "r0",
          editRevision: 1, sourceSchemaVersion: 6, capturedAt: Date.now(),
          byteLength: 10, checksum: "abc", reason: "save-failed", raw: "{}", assetPaths: [p], hasDraft: false
        }, M.getRecoveryQuota(false));
      }
    }
    return val;
  };
  await h.view.ioController.trashUnlinkedAttachments([p], h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.trashed.length, 0, "CR45-real: second-connection mutation during FINAL verifyUnchanged must abort cleanup");
  assert.ok(readCount >= 2, "CR45-real: must have reached final verifyUnchanged window");

  // Also hit per-file verifyUnchanged(path) window (readCount === 3)
  const p2 = "Boards/a.assets/cr45-perfile.png";
  h.contents.set(p2, "png2");
  let readCountPerFile = 0;
  h.view.app.vault.read = async (f) => {
    const val = await origRead.call(h.view.app.vault, f);
    if (f.path === h.files.a.path) {
      readCountPerFile += 1;
      if (readCountPerFile === 3) {
        await store.putIfNewer({
          formatVersion: 1, snapshotId: "cr45-perfile-race", scopeKey: "v-cr45r|other|d2|w|10",
          vaultScope: "v-cr45r", channel: "other", writerId: "w", sessionId: "10",
          sequence: 1, sourcePath: "Boards/other2.board", documentId: "d2", baseRevisionId: "r0",
          editRevision: 1, sourceSchemaVersion: 6, capturedAt: Date.now(),
          byteLength: 10, checksum: "abc", reason: "save-failed", raw: "{}", assetPaths: [p2], hasDraft: false
        }, M.getRecoveryQuota(false));
      }
    }
    return val;
  };
  await h.view.ioController.trashUnlinkedAttachments([p2], h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.trashed.length, 0, "CR45-real: mutation during per-file verifyUnchanged(path) must abort cleanup");
  assert.ok(readCountPerFile >= 3, "CR45-real: must have reached per-file verifyUnchanged(path) window");
  coord.dispose();
  console.log("✓ CR45-real (M4-04) mutation during FINAL & per-file verifyUnchanged aborts cleanup");
}

// CR56 (M4-03): UnsavedRecoveryModal shows verified orphan draft alongside newer normal checkpoint & keeps row when discard fails
{
  const makeDomEl = (tag = "div", spec = {}) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag,
      cls: spec.cls ?? "",
      attr: spec.attr ? { ...spec.attr } : {},
      text: spec.text ?? "",
      value: "",
      disabled: false,
      children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeDomEl("div", s); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeDomEl(t, s); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr56", "infinite-board-dev");
  const raw = makeBoardJson("doc-56", "s1");
  // S10/D1 verified orphan draft + S11 newer normal checkpoint in the SAME scope
  await coord.captureImmediate({
    writerId: "w-56", sessionId: "1", sourcePath: "Boards/56.board", documentId: "doc-56",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "gone-id", elementType: "text", text: "孤儿草稿-CR56", composing: false, draftRevision: 1 }
  });
  const orphanMeta = (await coord.listPendingMetadata())[0];
  await coord.markBoardRecoveredKeepDraft(orphanMeta.snapshotId);
  await coord.captureImmediate({
    writerId: "w-56", sessionId: "1", sourcePath: "Boards/56.board", documentId: "doc-56",
    baseRevisionId: "r0", editRevision: 11, sourceSchemaVersion: 6, reason: "checkpoint", raw
  });
  const newerMeta = (await coord.listPendingMetadata()).find((m) => m.sequence === 11);
  // Force discardSnapshot to fail (return false)
  coord.discardSnapshot = async () => false;
  const modal = new M.UnsavedRecoveryModal({}, coord.sessionMemory, async () => {}, coord, async () => ({ unappliedDraft: null }));
  modal.contentEl = makeDomEl("div");
  const listEl = makeDomEl("div");
  await modal.renderEntries(listEl);
  const renderedIds = listEl.children.map((r) => r.attr["data-recovery-snapshot-id"]);
  assert.ok(renderedIds.includes(orphanMeta.snapshotId), "CR56: verified orphan draft S10/D1 MUST stay visible beside newer S11");
  assert.ok(renderedIds.includes(newerMeta.snapshotId), "CR56: newer checkpoint S11 must also render");
  const orphanRow = listEl.children.find((r) => r.attr["data-recovery-snapshot-id"] === orphanMeta.snapshotId);
  const discardBtn = orphanRow.querySelector(".infinite-board-recovery-discard");
  assert.ok(discardBtn, "CR56: orphan row must expose discard button");
  discardBtn.dispatch("click"); // arm
  discardBtn.dispatch("click"); // confirm (fails!)
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(orphanRow.removed, false, "CR56: failed discardSnapshot MUST keep row in modal");
  assert.equal(discardBtn.disabled, false, "CR56: failed discardSnapshot MUST re-enable discard button");
  coord.dispose();
  console.log("✓ CR56 (M4-03) modal keeps orphan draft visible beside newer checkpoint and preserves row on failed discard");
}

// CR41-real-pointer (M4-04): drive real onPointerDown -> onPointerMove -> failed V10 write -> onPointerUp
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr41p", "infinite-board-dev");
  const h = harness({ recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  h.view.tool = "pen";
  h.view.canvas = {
    clientWidth: 1000, clientHeight: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {}
  };
  h.view.data.elements.push({ id: "v10-base", type: "stroke", tool: "pen", color: "#111", size: 3, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), points: [{ x: 1, y: 1, pressure: 0.3, time: 0 }] });
  h.view.markDirty();
  const rev10 = h.view.syncController.revision;
  let releaseWrite;
  const startedWrite = new Promise((r) => {
    const origProcess = h.view.app.vault.process;
    h.view.app.vault.process = async () => {
      r();
      await new Promise((res) => { releaseWrite = res; });
      h.view.app.vault.process = origProcess;
      throw new Error("v10 write failed during real pen stroke");
    };
  });
  const savePromise = h.view.saveNow();
  await startedWrite;
  const mkEv = (type, x, y, pressure, timeStamp) => ({
    type, pointerId: 7, pointerType: "pen", button: 0, buttons: type === "pointerup" ? 0 : 1,
    clientX: x, clientY: y, pressure, timeStamp,
    shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
    getCoalescedEvents: () => [],
    preventDefault: () => {},
    stopPropagation: () => {}
  });
  h.view.onPointerDown(mkEv("pointerdown", 10, 10, 0.25, 100));
  const rev11 = h.view.syncController.revision;
  assert.ok(rev11 > rev10, "CR41-real: pen down must advance editRevision");
  h.view.onPointerMove(mkEv("pointermove", 55, 65, 0.62, 120));
  releaseWrite();
  await savePromise;
  await new Promise((r) => setTimeout(r, 30));
  const midPending = await coord.listPendingMetadata();
  assert.ok(midPending.every((m) => m.sequence < rev11), "CR41-real: mid-stroke V11 must NOT be serialized while pointer is down");
  h.view.onPointerUp(mkEv("pointerup", 120, 140, 0.88, 150), "up");
  await new Promise((r) => setTimeout(r, 320));
  const afterPending = await coord.listPendingMetadata();
  const latest = afterPending.find((m) => m.sequence === rev11);
  assert.ok(latest, "CR41-real: completed real-pointer stroke V11 must be persisted after pointerup");
  const parsed = M.parseBoard((await coord.readSnapshot(latest.snapshotId)).raw);
  const stroke = parsed.elements.find((el) => el.type === "stroke" && el.id !== "v10-base");
  assert.ok(stroke && stroke.points.length >= 3, "CR41-real: recovered stroke must retain all real pointer points");
  const lastPt = stroke.points[stroke.points.length - 1];
  assert.equal(lastPt.x, 120);
  assert.equal(lastPt.y, 140);
  assert.equal(lastPt.pressure, 0.88);
  coord.dispose();
  clearTimeout(h.view.syncController.saveTimer);
  console.log("✓ CR41-real (M4-04) real pointerdown/move/up during failed V10 preserves full stroke & pressure");
}

// CR61 (B5-01, MIN5-01): orphan draft D3, newer board V11 & another element D4 all coexist independently
{
  const mem = new M.UnsavedBoardRecovery();
  const raw10 = makeBoardJson("doc-61", "v10");
  const raw11 = makeBoardJson("doc-61", "v11");
  const d3 = { elementId: "el-a", elementType: "text", text: "孤儿D3", composing: false, draftRevision: 3 };
  const d4 = { elementId: "el-b", elementType: "text", text: "新草稿D4", composing: true, draftRevision: 4 };
  mem.capture("w:1", "Boards/61.board", raw10, { draft: d3, editRevision: 10 });
  const snap10 = mem.list()[0];
  // MIN5-01: draft-less snapshot MUST NOT be promoted to orphan draft
  mem.capture("w:no-draft", "Boards/nd.board", raw10, { editRevision: 1 });
  const noDraftSnap = mem.list().find((s) => s.key === "w:no-draft");
  assert.equal(mem.markBoardRecoveredKeepDraft(noDraftSnap), false, "MIN5-01: draft-less snapshot must reject orphan promotion");
  mem.complete(noDraftSnap);
  // Promote V10/D3 into independent orphan slot
  assert.equal(mem.markBoardRecoveredKeepDraft(snap10, { elementId: "el-a", draftRevision: 3 }), true);
  // Same session captures V11 (no draft) -> MUST succeed and coexist with D3
  assert.equal(mem.capture("w:1", "Boards/61.board", raw11, { editRevision: 11 }), true);
  assert.equal(mem.size, 2);
  // Same session captures D4 on another element -> D3 MUST STILL exist
  assert.equal(mem.capture("w:1", "Boards/61.board", raw11, { draft: d4, editRevision: 12 }), true);
  const all = mem.list();
  const orphanD3 = all.find((s) => s.boardCopyVerified && s.draft?.text === "孤儿D3");
  const activeD4 = all.find((s) => !s.boardCopyVerified && s.draft?.text === "新草稿D4");
  assert.ok(orphanD3 && activeD4, "CR61 (B5-01): orphan D3 and active V12/D4 must coexist independently");
  // Discarding D3 MUST leave V12/D4 intact
  assert.equal(mem.complete(orphanD3), true);
  assert.equal(mem.size, 1);
  assert.equal(mem.list()[0].draft?.text, "新草稿D4");
  console.log("✓ CR61 (B5-01/MIN5-01) orphan draft D3, newer board V11 & D4 coexist independently");
}

// CR62 (M5-01): pre-init ACK/discard prevents resurrection on init(); stale retry after save ACK cannot resurrect
{
  let resolveOpen;
  const openGate = new Promise((r) => { resolveOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const targetStore = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initPromise = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      return targetStore;
    });
    const raw = makeBoardJson("doc-62", "s1");
    await coord.captureImmediate({
      writerId: "w-62", sessionId: "1", sourcePath: "Boards/62.board", documentId: "doc-62",
      baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft", raw,
      draft: { elementId: "t62", elementType: "text", text: "已撤销草稿", composing: false, draftRevision: 1 }
    });
    // Acknowledge (e.g. text reverted to original) BEFORE DB finishes opening
    const preScope = coord.scopeKeyFor("doc-62", "w-62", "1");
    await coord.acknowledgeSaved(preScope, 5, undefined, 1);
    // Also capture a second scope and explicitly discard it before init completes
    await coord.captureImmediate({
      writerId: "w-62b", sessionId: "2", sourcePath: "Boards/62b.board", documentId: "doc-62b",
      baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-62b", "s2")
    });
    const pendingBefore = await coord.listPendingMetadata();
    const discardTarget = pendingBefore.find((m) => m.documentId === "doc-62b");
    assert.ok(discardTarget);
    await coord.discardSnapshot(discardTarget.snapshotId);
    resolveOpen();
    await initPromise;
    assert.equal((await coord.listPendingMetadata()).length, 0, "CR62 (M5-01): ACKed & discarded pre-init entries must NOT reappear after init");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }

  // First runtime IDB write fails before head exists -> normal save ACKs -> old retry must NOT resurrect
  let allowWrite = false;
  const flakyStore = new M.MemoryRecoveryStore();
  const origPut = flakyStore.putIfNewer.bind(flakyStore);
  flakyStore.putIfNewer = async (snap, q) => {
    if (!allowWrite) throw new Error("first idb fail");
    return origPut(snap, q);
  };
  const coord2 = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord2.configureForTest(flakyStore, "v-cr62r", "infinite-board-dev", M.getRecoveryQuota(false), [30]);
  const sk2 = coord2.scopeKeyFor("doc-62r", "w", "1");
  await coord2.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/62r.board", documentId: "doc-62r",
    baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "save-failed", raw: makeBoardJson("doc-62r", "s5")
  });
  await coord2.acknowledgeSaved(sk2, 5, undefined, 0);
  allowWrite = true;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await coord2.listPendingMetadata()).length, 0, "CR62 (M5-01): stale retry after ACK must NOT resurrect snapshot");
  coord2.dispose();
  console.log("✓ CR62 (M5-01) pre-init ACK/discard and post-ACK retries never resurrect resolved snapshots");
}

// CR63 (M5-02): preInitByScope is strictly bounded & released on init success, init failure & dispose
{
  let rejectOpen;
  const openGate = new Promise((_, rej) => { rejectOpen = rej; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initPromise = coord.init(fakeApp, "infinite-board-dev", false, async () => openGate);
    for (let i = 0; i < 25; i += 1) {
      await coord.captureImmediate({
        writerId: "w", sessionId: String(i), sourcePath: `Boards/${i}.board`, documentId: `doc-${i}`,
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson(`doc-${i}`, "s1")
      });
    }
    assert.ok(coord.preInitPendingCount <= 16, `CR63: preInitPendingCount must be <= 16 (got ${coord.preInitPendingCount})`);
    assert.ok(coord.preInitPendingBytes <= 16 * 1024 * 1024);
    rejectOpen(new Error("open failed"));
    await initPromise;
    assert.equal(coord.preInitPendingCount, 0, "CR63: init failure must clear preInit queue");
    assert.equal(coord.preInitPendingBytes, 0);
    assert.equal(coord.sessionMemory.size, 25, "CR63: emergency sessionMemory must retain all 25 distinct sessions");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR63 (M5-02) pre-init queue stays bounded and clears cleanly on failure/exit");
}

// CR64 (M5-03): continuous ordinary checkpoints preserve idle window; draft checkpoints keep earlier deadline
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr64", "infinite-board-dev");
  const scopeOrd = coord.scopeKeyFor("doc-ord", "w", "1");
  let ordCalls = 0;
  for (let i = 0; i < 4; i += 1) {
    coord.scheduleCheckpoint(
      scopeOrd,
      260,
      () => {
        ordCalls += 1;
        return {
          writerId: "w", sessionId: "1", sourcePath: "Boards/ord.board", documentId: "doc-ord",
          baseRevisionId: "r0", editRevision: i + 1, sourceSchemaVersion: 6, reason: "checkpoint",
          raw: makeBoardJson("doc-ord", `s${i}`)
        };
      },
      undefined,
      "ordinary"
    );
    await new Promise((r) => setTimeout(r, 120));
  }
  assert.equal(ordCalls, 0, "CR64 (M5-03): continuous ordinary strokes must defer until genuine idle pause");
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(ordCalls, 1, "CR64 (M5-03): ordinary checkpoint must fire once after idle pause");

  // Draft checkpoint preserves earlier deadline even when repeated ordinary/draft calls arrive
  const scopeDraft = coord.scopeKeyFor("doc-drf", "w", "2");
  let draftCalls = 0;
  const start = Date.now();
  coord.scheduleCheckpoint(
    scopeDraft,
    300,
    () => {
      draftCalls += 1;
      return {
        writerId: "w", sessionId: "2", sourcePath: "Boards/drf.board", documentId: "doc-drf",
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "draft",
        raw: makeBoardJson("doc-drf", "s1"),
        draft: { elementId: "t", elementType: "text", text: "IME", composing: true, draftRevision: draftCalls }
      };
    },
    undefined,
    "draft"
  );
  await new Promise((r) => setTimeout(r, 150));
  coord.scheduleCheckpoint(
    scopeDraft,
    400,
    () => ({
      writerId: "w", sessionId: "2", sourcePath: "Boards/drf.board", documentId: "doc-drf",
      baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
      raw: makeBoardJson("doc-drf", "s1")
    }),
    undefined,
    "ordinary"
  );
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(draftCalls, 1, `CR64 (M5-03): draft checkpoint must fire near original 300ms deadline (elapsed=${Date.now() - start}ms)`);
  coord.dispose();
  console.log("✓ CR64 (M5-03) ordinary checkpoints preserve idle pause while IME drafts fire on deadline");
}

// CR65 (B6-01): async orphan promotion preserves D3 across V11/D4 replacement, respects explicit discard & isolates detached draft
{
  // Part A: V11/D4 replaces V10/D3 while vault.create() is paused
  const mem = new M.UnsavedBoardRecovery();
  const raw10 = makeBoardJson("doc-65", "v10");
  const raw11 = makeBoardJson("doc-65", "v11");
  const d3 = { elementId: "gone-3", elementType: "text", text: "异步孤儿D3", composing: false, draftRevision: 3 };
  const d4 = { elementId: "el-4", elementType: "text", text: "更新草稿D4", composing: true, draftRevision: 4 };
  mem.capture("w:65", "Boards/65.board", raw10, { draft: d3, editRevision: 10 });
  const snap10 = mem.list()[0];
  let releaseCreate;
  let createEntered;
  const createEnteredP = new Promise((r) => { createEntered = r; });
  const createdFiles = new Map();
  const app = {
    vault: {
      getAbstractFileByPath: (p) => createdFiles.get(p) ?? null,
      createFolder: async (p) => { createdFiles.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        createEntered();
        await new Promise((r) => { releaseCreate = r; });
        const f = Object.assign(new TestFile(), { path: p, content });
        createdFiles.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const savePromise = M.saveEmergencyUnsavedSnapshot(app, mem, snap10);
  await createEnteredP;
  // Replace active slot with V11/D4 while V10/D3 copy is in flight
  assert.equal(mem.capture("w:65", "Boards/65.board", raw11, { draft: d4, editRevision: 11 }), true);
  releaseCreate();
  const res = await savePromise;
  assert.ok(res.unappliedDraft?.text === "异步孤儿D3");
  assert.ok(res.promotedSnapshot?.boardCopyVerified === true);
  const listAfter = mem.list();
  assert.equal(listAfter.length, 2, "CR65: both V11/D4 and independent orphan D3 must survive async replacement");
  assert.ok(listAfter.some((s) => s.boardCopyVerified && s.draft?.text === "异步孤儿D3"));
  assert.ok(listAfter.some((s) => !s.boardCopyVerified && s.editRevision === 11 && s.draft?.text === "更新草稿D4"));

  // Part B: explicit discard while vault.create() is paused MUST NOT resurrect D3
  const memB = new M.UnsavedBoardRecovery();
  memB.capture("w:65b", "Boards/65b.board", raw10, { draft: d3, editRevision: 10 });
  const snapB = memB.list()[0];
  let releaseB;
  let enteredB;
  const enteredBP = new Promise((r) => { enteredB = r; });
  const filesB = new Map();
  const appB = {
    vault: {
      getAbstractFileByPath: (p) => filesB.get(p) ?? null,
      createFolder: async (p) => { filesB.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        enteredB();
        await new Promise((r) => { releaseB = r; });
        const f = Object.assign(new TestFile(), { path: p, content });
        filesB.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const saveB = M.saveEmergencyUnsavedSnapshot(appB, memB, snapB);
  await enteredBP;
  assert.equal(memB.complete(snapB), true);
  releaseB();
  const resB = await saveB;
  assert.equal(resB.promotedSnapshot, null, "CR65: explicitly discarded snapshot must NOT resurrect");
  assert.equal(memB.size, 0, "CR65: explicitly discarded snapshot must stay deleted");

  // Part C: detached createRecoveryCopy for board A while board B is loaded uses frozen pendingDraft only
  const memC = new M.UnsavedBoardRecovery();
  const h = harness({ unsavedRecovery: memC });
  await h.view.onLoadFile(h.files.a);
  const sessA = h.view.boardSession.currentForFile(h.files.a);
  const boardASnap = structuredClone(h.view.data);
  const draftA = { elementId: "gone-a", elementType: "text", text: "画板A草稿", composing: false, draftRevision: 2 };
  memC.capture(`${h.view.recoveryOwnerId}:${sessA.id}`, h.files.a.path, M.serializeBoard(boardASnap), { draft: draftA, editRevision: 1 });
  // Switch view to board B with a DIFFERENT active draft
  await h.view.onLoadFile(h.files.b);
  h.view.preservedUncommittedDraft = { elementId: "el-b", elementType: "text", text: "画板B草稿" };
  h.view.draftRevisionCounter = 99;
  await h.view.syncController.createRecoveryCopy("分离备份", {
    file: h.files.a,
    session: sessA,
    snapshot: boardASnap,
    editRevision: 1,
    committedDraftRevision: 0,
    hasPendingDraft: true,
    pendingDraft: draftA
  });
  const orphanA = memC.list().find((s) => s.boardCopyVerified && s.sourcePath === h.files.a.path);
  assert.ok(orphanA && orphanA.draft?.text === "画板A草稿", "CR65: detached copy must use frozen board A draft, never board B draft");
  console.log("✓ CR65 (B6-01) async orphan promotion survives replacement, respects discard & isolates detached draft");
}

// CR69 (MIN6-01): after memory orphan promotion, Copy & Discard work in the SAME modal without reopening
{
  const makeEl = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag,
      cls: spec.cls ?? "",
      attr: spec.attr ? { ...spec.attr } : {},
      text: spec.text ?? "",
      value: "",
      disabled: false,
      children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() {
        removed = true;
        if (parent) {
          const idx = parent.children.indexOf(el);
          if (idx >= 0) parent.children.splice(idx, 1);
        }
      }
    };
    return el;
  };
  const mem = new M.UnsavedBoardRecovery();
  const raw = makeBoardJson("doc-69", "v1");
  mem.capture("w:69", "Boards/69.board", raw, {
    draft: { elementId: "gone-69", elementType: "text", text: "弹窗原地晋升草稿-CR69", composing: false, draftRevision: 1 },
    editRevision: 1
  });
  const files69 = new Map();
  const app69 = {
    vault: {
      getAbstractFileByPath: (p) => files69.get(p) ?? null,
      createFolder: async (p) => { files69.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        const f = Object.assign(new TestFile(), { path: p, content });
        files69.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  let closed = false;
  let copiedText = null;
  const prevNav = ctx.navigator;
  ctx.navigator = { clipboard: { writeText: async (txt) => { copiedText = txt; } } };
  try {
    const modal = new M.UnsavedRecoveryModal(
      app69,
      mem,
      async (snap) => {
        const res = await M.saveEmergencyUnsavedSnapshot(app69, mem, snap);
        return { unappliedDraft: res.unappliedDraft, promotedSnapshot: res.promotedSnapshot };
      }
    );
    modal.contentEl = makeEl("div");
    modal.close = () => { closed = true; };
    const listEl = makeEl("div");
    await modal.renderEntries(listEl);
    const row = listEl.children[0];
    assert.ok(row);
    const actionsDiv = row.children[1];
    const saveBtn = actionsDiv.children[0];
    const copyBtn = actionsDiv.children[1];
    saveBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(mem.size, 1, "CR69: orphan draft must remain in memory after copy");
    assert.equal(mem.list()[0].boardCopyVerified, true);
    const draftBox = row.querySelector(".infinite-board-recovery-draft-box");
    assert.ok(draftBox && draftBox.value === "弹窗原地晋升草稿-CR69", "CR69: draft textarea must appear in same modal");
    copyBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(copiedText, "弹窗原地晋升草稿-CR69", "CR69: Copy in same modal after promotion must copy orphan draft");
    const discardBtn = row.querySelector(".infinite-board-recovery-discard");
    assert.ok(discardBtn);
    discardBtn.dispatch("click"); // arm
    discardBtn.dispatch("click"); // confirm discard on rebound promotedSnapshot!
    assert.equal(mem.size, 0, "CR69 (MIN6-01): Discard in same modal after promotion MUST succeed without reopening");
    assert.equal(row.removed, true);
    assert.equal(closed, true, "CR69: modal must close after last row is discarded");
  } finally {
    ctx.navigator = prevNav;
  }
  console.log("✓ CR69 (MIN6-01) promoted memory orphan draft can be copied & discarded in the same modal");
}

// CR66 (M6-01): pre-init explicit discard clears store + exact emergency mirror + reopened modal; failed delete keeps both
{
  const makeEl66 = (tag = "div", spec = {}) => {
    const children = [];
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl66("div", s); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl66(t, s); children.push(c); return c; },
      querySelector() { return null; },
      setText(t) { el.text = t; },
      addEventListener() {},
      remove() {}
    };
    return el;
  };
  let resolveOpen;
  const openGate = new Promise((r) => { resolveOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const targetStore = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initPromise = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      return targetStore;
    });
    await coord.captureImmediate({
      writerId: "w-66", sessionId: "1", sourcePath: "Boards/66.board", documentId: "doc-66",
      baseRevisionId: "r0", editRevision: 3, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-66", "s3"),
      draft: { elementId: "t66", elementType: "text", text: "初始化丢弃草稿-CR66", composing: false, draftRevision: 1 }
    });
    const meta = (await coord.listPendingMetadata())[0];
    assert.ok(meta && mem.size === 1);
    // Failed discard MUST preserve both store & sessionMemory mirror
    const origDel = coord.store.deleteSnapshot.bind(coord.store);
    coord.store.deleteSnapshot = async () => false;
    assert.equal(await coord.discardSnapshot(meta.snapshotId), false);
    assert.equal(mem.size, 1, "CR66: failed discard must preserve sessionMemory mirror");
    assert.equal((await coord.listPendingMetadata()).length, 1, "CR66: failed discard must preserve pending entry");
    // Successful discard clears store AND exact memory mirror
    coord.store.deleteSnapshot = origDel;
    assert.equal(await coord.discardSnapshot(meta.snapshotId), true);
    assert.equal(mem.size, 0, "CR66 (M6-01): successful discard must clear exact sessionMemory mirror");
    resolveOpen();
    await initPromise;
    assert.equal((await coord.listPendingMetadata()).length, 0);
    assert.equal(mem.size, 0);
    const modal = new M.UnsavedRecoveryModal({}, mem, async () => {}, coord, async () => ({ unappliedDraft: null }));
    modal.contentEl = makeEl66("div");
    const listEl = makeEl66("div");
    await modal.renderEntries(listEl);
    assert.equal(listEl.children.filter((c) => c.cls === "infinite-board-recovery-row").length, 0, "CR66: reopened modal must show 0 rows");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }

  // Runtime first write fails (creates mirror) -> retry succeeds -> exact mirror cleared while unrelated snapshot stays
  let failOnce = true;
  const memR = new M.UnsavedBoardRecovery();
  const storeR = new M.MemoryRecoveryStore();
  const origPutR = storeR.putIfNewer.bind(storeR);
  storeR.putIfNewer = async (snap, q) => {
    if (failOnce) { failOnce = false; throw new Error("transient outage"); }
    return origPutR(snap, q);
  };
  const coordR = new M.BoardRecoveryCoordinator(memR);
  coordR.configureForTest(storeR, "v-cr66r", "infinite-board-dev", M.getRecoveryQuota(false), [25]);
  memR.capture("other:9", "Boards/other.board", makeBoardJson("doc-other", "s1"), { editRevision: 1 });
  await coordR.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/66r.board", documentId: "doc-66r",
    baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "save-failed", raw: makeBoardJson("doc-66r", "s2")
  });
  assert.equal(memR.size, 2);
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(memR.size, 1, "CR66: retry success must clear its exact mirror only");
  assert.equal(memR.list()[0].sourcePath, "Boards/other.board");
  coordR.dispose();
  console.log("✓ CR66 (M6-01) explicit discard & retry success reconcile exact emergency mirrors without leaking or clobbering");
}

// CR67 (M6-02): in-flight failed write after ACK watermark never creates emergency mirror or retries; queued resolved write skipped; higher draft survives
{
  let rejectPut;
  let putEntered;
  const putEnteredP = new Promise((r) => { putEntered = r; });
  const store = new M.MemoryRecoveryStore();
  const origPut = store.putIfNewer.bind(store);
  let blockFirst = true;
  store.putIfNewer = async (snap, q) => {
    if (blockFirst) {
      blockFirst = false;
      putEntered();
      await new Promise((_, rej) => { rejectPut = rej; });
    }
    return origPut(snap, q);
  };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr67", "infinite-board-dev", M.getRecoveryQuota(false), [25]);
  const sk = coord.scopeKeyFor("doc-67", "w", "1");
  const firstP = coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/67.board", documentId: "doc-67",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-67", "v10")
  });
  await putEnteredP;
  // Queue a second write for the SAME resolved V10 while first write is in flight
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/67.board", documentId: "doc-67",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw: makeBoardJson("doc-67", "v10b")
  });
  // Normal save succeeds and ACKs V10 BEFORE first putIfNewer fails
  await coord.acknowledgeSaved(sk, 10, undefined, 0);
  rejectPut(new Error("late idb failure"));
  await firstP;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR67 (M6-02): resolved V10 must not persist after late failure or queue dequeue");
  assert.equal(mem.size, 0, "CR67 (M6-02): resolved V10 must NOT re-enter emergency sessionMemory");
  // Same editRevision=10 with HIGHER draftRevision=2 > 0 MUST still be accepted and preserved!
  const resDraft = await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/67.board", documentId: "doc-67",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw: makeBoardJson("doc-67", "v10"),
    draft: { elementId: "t67", elementType: "text", text: "高版本草稿-CR67", composing: true, draftRevision: 2 }
  });
  assert.equal(resDraft.stored, true, "CR67: higher draftRevision on same ACKed editRevision must still persist");
  assert.equal((await coord.listPendingMetadata()).length, 1);
  coord.dispose();
  console.log("✓ CR67 (M6-02) in-flight failed & queued writes obey ACK watermark while preserving higher draftRevision");
}

// CR68 (M6-03): expired/cleared draft deadline NEVER triggers ordinary Pencil checkpoint prematurely
{
  const store = new M.MemoryRecoveryStore();
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(store, "v-cr68", "infinite-board-dev");
  const sk = coord.scopeKeyFor("doc-68", "w", "1");
  let draftActive = true;
  let ordCalls = 0;
  let draftCalls = 0;
  // 0ms: draft scheduled for 250ms
  coord.scheduleCheckpoint(
    sk,
    250,
    () => {
      draftCalls += 1;
      if (!draftActive) return null;
      return {
        writerId: "w", sessionId: "1", sourcePath: "Boards/68.board", documentId: "doc-68",
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "draft",
        raw: makeBoardJson("doc-68", "d1"),
        draft: { elementId: "t", elementType: "text", text: "draft", composing: false, draftRevision: 1 }
      };
    },
    undefined,
    "draft"
  );
  // 80ms: draft becomes resolved/null (even WITHOUT clearPendingDraftCheckpoint!)
  await new Promise((r) => setTimeout(r, 80));
  draftActive = false;
  // 150ms: Pencil stroke finishes -> ordinary scheduled for 500ms (due ~650ms)
  await new Promise((r) => setTimeout(r, 70));
  coord.scheduleCheckpoint(
    sk,
    500,
    () => {
      ordCalls += 1;
      return {
        writerId: "w", sessionId: "1", sourcePath: "Boards/68.board", documentId: "doc-68",
        baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson("doc-68", "o2")
      };
    },
    undefined,
    "ordinary"
  );
  // 330ms: old 250ms draft deadline has passed, ordinary 500ms deadline has NOT passed!
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(draftCalls, 1, "CR68: expired draft timer fired once and returned null");
  assert.equal(ordCalls, 0, "CR68 (M6-03): expired draft deadline MUST NOT trigger ordinary Pencil checkpoint early");
  // Wait past ordinary 500ms idle pause
  await new Promise((r) => setTimeout(r, 380));
  assert.equal(ordCalls, 1, "CR68 (M6-03): ordinary checkpoint must fire once its own idle deadline arrives");

  // Also verify clearPendingDraftCheckpoint clears draft timer while preserving ordinary deadline
  const sk2 = coord.scopeKeyFor("doc-68b", "w", "2");
  let draft2Calls = 0;
  let ord2Calls = 0;
  coord.scheduleCheckpoint(
    sk2,
    220,
    () => { draft2Calls += 1; return null; },
    undefined,
    "draft"
  );
  coord.scheduleCheckpoint(
    sk2,
    400,
    () => {
      ord2Calls += 1;
      return {
        writerId: "w", sessionId: "2", sourcePath: "Boards/68b.board", documentId: "doc-68b",
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson("doc-68b", "o1")
      };
    },
    undefined,
    "ordinary"
  );
  coord.clearPendingDraftCheckpoint("doc-68b", "w", "2");
  await new Promise((r) => setTimeout(r, 270));
  assert.equal(draft2Calls, 0, "CR68: clearPendingDraftCheckpoint must cancel draft callback");
  assert.equal(ord2Calls, 0, "CR68: ordinary deadline must stay intact");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(ord2Calls, 1, "CR68: ordinary checkpoint must still fire on its own deadline");
  coord.dispose();
  console.log("✓ CR68 (M6-03) expired & cleared draft deadlines never prematurely trigger ordinary Pencil checkpoints");
}

// CR70: memory mirror discard blocks background retry; promoted orphan from mirror survives retry success & reconciles
{
  const makeEl70 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag,
      cls: spec.cls ?? "",
      attr: spec.attr ? { ...spec.attr } : {},
      text: spec.text ?? "",
      value: "",
      disabled: false,
      children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl70("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl70(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() {
        removed = true;
        if (parent) {
          const idx = parent.children.indexOf(el);
          if (idx >= 0) parent.children.splice(idx, 1);
        }
      }
    };
    return el;
  };

  // Part A: discard memory mirror -> background retry MUST NOT resurrect it
  let putCallsA = 0;
  const storeA = new M.MemoryRecoveryStore();
  storeA.putIfNewer = async () => {
    putCallsA += 1;
    throw new Error("idb outage");
  };
  const memA = new M.UnsavedBoardRecovery();
  const coordA = new M.BoardRecoveryCoordinator(memA);
  coordA.configureForTest(storeA, "v-cr70a", "infinite-board-dev", M.getRecoveryQuota(false), [30]);
  await coordA.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/70a.board", documentId: "doc-70a",
    baseRevisionId: "r0", editRevision: 4, sourceSchemaVersion: 6, reason: "draft",
    raw: makeBoardJson("doc-70a", "v4"),
    draft: { elementId: "gone-70a", elementType: "text", text: "丢弃后禁止复活", composing: false, draftRevision: 1 }
  });
  assert.equal(putCallsA, 1);
  assert.equal(memA.size, 1);
  const modalA = new M.UnsavedRecoveryModal({}, memA, async () => {}, coordA, async () => ({ unappliedDraft: null }));
  modalA.contentEl = makeEl70("div");
  modalA.close = () => {};
  const listA = makeEl70("div");
  await modalA.renderEntries(listA);
  const discardA = listA.children[0].querySelector(".infinite-board-recovery-discard");
  discardA.dispatch("click"); // arm
  discardA.dispatch("click"); // confirm
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(memA.size, 0, "CR70-A: discarded memory mirror must stay deleted after retry window");
  assert.equal((await coordA.listPendingMetadata()).length, 0, "CR70-A: background retry must not write discarded mirror to store");
  assert.equal(putCallsA, 1, "CR70-A: discarded mirror must cancel retry before hitting store again");
  coordA.dispose();

  // Part B: orphan draft promoted from runtime mirror -> background retry succeeds -> stays intact & reconciles
  let failOnceB = true;
  const storeB = new M.MemoryRecoveryStore();
  const origPutB = storeB.putIfNewer.bind(storeB);
  storeB.putIfNewer = async (snap, q) => {
    if (failOnceB) { failOnceB = false; throw new Error("transient outage"); }
    return origPutB(snap, q);
  };
  const memB = new M.UnsavedBoardRecovery();
  const coordB = new M.BoardRecoveryCoordinator(memB);
  coordB.configureForTest(storeB, "v-cr70b", "infinite-board-dev", M.getRecoveryQuota(false), [40]);
  const files70 = new Map();
  const app70 = {
    vault: {
      getAbstractFileByPath: (p) => files70.get(p) ?? null,
      createFolder: async (p) => { files70.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        const f = Object.assign(new TestFile(), { path: p, content });
        files70.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  await coordB.captureImmediate({
    writerId: "w", sessionId: "2", sourcePath: "Boards/70b.board", documentId: "doc-70b",
    baseRevisionId: "r0", editRevision: 7, sourceSchemaVersion: 6, reason: "draft",
    raw: makeBoardJson("doc-70b", "v7"),
    draft: { elementId: "gone-70b", elementType: "text", text: "孤儿晋升重试草稿-CR70", composing: false, draftRevision: 3 }
  });
  assert.equal(memB.size, 1);
  let closedB = false;
  const modalB = new M.UnsavedRecoveryModal(
    app70,
    memB,
    async (snap) => {
      const res = await M.saveEmergencyUnsavedSnapshot(app70, memB, snap);
      return { unappliedDraft: res.unappliedDraft, promotedSnapshot: res.promotedSnapshot };
    },
    coordB,
    async () => ({ unappliedDraft: null })
  );
  modalB.contentEl = makeEl70("div");
  modalB.close = () => { closedB = true; };
  const listB = makeEl70("div");
  await modalB.renderEntries(listB);
  const rowB = listB.children[0];
  rowB.children[1].children[0].dispatch("click"); // save copy -> promotes mirror to orphan O
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(memB.size, 1);
  assert.equal(memB.list()[0].boardCopyVerified, true);
  // Wait for 40ms retry to succeed against storeB
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(memB.size, 1, "CR70-B: retry success MUST NOT wipe already-promoted orphan draft");
  assert.equal(memB.list()[0].boardCopyVerified, true);
  const persistedB = await coordB.listPendingMetadata();
  assert.equal(persistedB.length, 1, "CR70-B: retried snapshot must exist in store");
  assert.equal(persistedB[0].boardCopyVerified, true, "CR70-B: retried snapshot must inherit boardCopyVerified=true");
  assert.equal((await coordB.readSnapshot(persistedB[0].snapshotId))?.draft?.text, "孤儿晋升重试草稿-CR70");
  // Reopening a second modal must show exactly 1 deduplicated row
  const modalB2 = new M.UnsavedRecoveryModal(app70, memB, async () => {}, coordB, async () => ({ unappliedDraft: null }));
  modalB2.contentEl = makeEl70("div");
  const listB2 = makeEl70("div");
  await modalB2.renderEntries(listB2);
  assert.equal(listB2.children.filter((c) => c.cls === "infinite-board-recovery-row").length, 1, "CR70-B: reopened modal must deduplicate orphan & persisted record");
  // Clicking Discard twice in the ORIGINAL open modal deletes BOTH persisted record AND orphan O
  const discardB = rowB.querySelector(".infinite-board-recovery-discard");
  discardB.dispatch("click"); // arm
  discardB.dispatch("click"); // confirm
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coordB.listPendingMetadata()).length, 0, "CR70-B: discarding from original modal must delete persisted snapshot");
  assert.equal(memB.size, 0, "CR70-B: discarding from original modal must delete promoted orphan");
  assert.equal(closedB, true, "CR70-B: original modal must close cleanly");
  coordB.dispose();
  console.log("✓ CR70 memory mirror discard blocks retry & promoted orphan survives retry success with full reconciliation");
}

// CR71 (B7-01): reverse order — background retry transfers mirror WHILE vault.create() is paused; D3 still promotes & survives pruning
{
  let failOnce = true;
  let releaseRetry;
  let retryAllowed;
  const retryGate = new Promise((r) => { retryAllowed = r; });
  const store = new M.MemoryRecoveryStore();
  const origPut = store.putIfNewer.bind(store);
  store.putIfNewer = async (snap, q) => {
    if (failOnce) { failOnce = false; throw new Error("first fail"); }
    if (snap.editRevision === 7 && releaseRetry !== false) {
      await retryGate;
    }
    return origPut(snap, q);
  };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr71", "infinite-board-dev", M.getRecoveryQuota(false), [15]);
  const files71 = new Map();
  let createEntered;
  const createEnteredP = new Promise((r) => { createEntered = r; });
  let releaseCreate;
  const createGate = new Promise((r) => { releaseCreate = r; });
  const app71 = {
    vault: {
      getAbstractFileByPath: (p) => files71.get(p) ?? null,
      createFolder: async (p) => { files71.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        createEntered();
        await createGate;
        const f = Object.assign(new TestFile(), { path: p, content });
        files71.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/71.board", documentId: "doc-71",
    baseRevisionId: "r0", editRevision: 7, sourceSchemaVersion: 6, reason: "draft",
    raw: makeBoardJson("doc-71", "v7"),
    draft: { elementId: "gone-71", elementType: "text", text: "反向孤儿-CR71", composing: false, draftRevision: 3 }
  });
  const snap71 = mem.list()[0];
  assert.ok(snap71 && snap71.mirrorId);
  // Start recovery copy and pause inside vault.create()
  const copyP = M.saveEmergencyUnsavedSnapshot(app71, mem, snap71, coord);
  await createEnteredP;
  // Let background retry succeed FIRST while vault.create() is still paused
  retryAllowed();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await coord.listPendingMetadata()).length, 1, "CR71: retry must have persisted record");
  // Now resume vault.create() -> MUST still promote orphan D3 (NOT treat as discarded!)
  releaseCreate();
  const res = await copyP;
  assert.equal(res.unappliedDraft?.text, "反向孤儿-CR71", "CR71 (B7-01): transferred mirror MUST NOT be treated as discarded");
  assert.equal(res.promotedSnapshot?.boardCopyVerified, true);
  // Append 2 newer versions in the same scope so history pruning runs
  releaseRetry = false;
  for (const rev of [8, 9]) {
    await coord.captureImmediate({
      writerId: "w", sessionId: "1", sourcePath: "Boards/71.board", documentId: "doc-71",
      baseRevisionId: "r0", editRevision: rev, sourceSchemaVersion: 6, reason: "checkpoint",
      raw: makeBoardJson("doc-71", `v${rev}`)
    });
  }
  const reopened = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  reopened.configureForTest(store, "v-cr71", "infinite-board-dev");
  const pendingAfter = await reopened.listPendingMetadata();
  const orphanAfter = pendingAfter.find((m) => m.boardCopyVerified && m.hasDraft);
  assert.ok(orphanAfter, "CR71: promoted orphan D3 must survive pruning and reopen");
  assert.equal((await reopened.readSnapshot(orphanAfter.snapshotId))?.draft?.text, "反向孤儿-CR71");
  coord.dispose();
  reopened.dispose();
  console.log("✓ CR71 (B7-01) reverse-order background transfer still promotes orphan D3 and protects it across pruning");
}

// CR72 (B7-02): orphan promoted on temporary store during pending init() keeps boardCopyVerified=true after migration, ACK & pruning
{
  let releaseOpen;
  const openGate = new Promise((r) => { releaseOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const targetStore = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  const files72 = new Map();
  const app72 = {
    vault: {
      getAbstractFileByPath: (p) => files72.get(p) ?? null,
      createFolder: async (p) => { files72.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        const f = Object.assign(new TestFile(), { path: p, content });
        files72.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initP = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      return targetStore;
    });
    await coord.captureImmediate({
      writerId: "w-72", sessionId: "1", sourcePath: "Boards/72.board", documentId: "doc-72",
      baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-72", "v5"),
      draft: { elementId: "gone-72", elementType: "text", text: "预初始化孤儿-CR72", composing: false, draftRevision: 2 }
    });
    const preMeta = (await coord.listPendingMetadata())[0];
    const preSnap = await coord.readSnapshot(preMeta.snapshotId);
    const saved = await M.saveRecoveredSnapshotCopy(app72, coord, preSnap);
    assert.equal(saved.completion.boardCopyVerified, true);
    assert.equal(saved.completion.draftResolved, false);
    assert.equal((await coord.listPendingMetadata())[0].boardCopyVerified, true);
    // Finish IDB open -> migrate to targetStore
    releaseOpen();
    await initP;
    const sk = coord.scopeKeyFor("doc-72", "w-72", "1");
    // Ordinary ACK + 2 newer versions + reopen
    await coord.acknowledgeSaved(sk, 6, undefined, 2);
    for (const rev of [7, 8]) {
      await coord.captureImmediate({
        writerId: "w-72", sessionId: "1", sourcePath: "Boards/72.board", documentId: "doc-72",
        baseRevisionId: "r0", editRevision: rev, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson("doc-72", `v${rev}`)
      });
    }
    const reopened = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
    reopened.configureForTest(targetStore, coord.scope, "infinite-board-dev");
    const surviving = (await reopened.listPendingMetadata()).find((m) => m.boardCopyVerified && m.hasDraft);
    assert.ok(surviving, "CR72 (B7-02): migrated orphan MUST retain boardCopyVerified=true across ACK and pruning");
    assert.equal((await reopened.readSnapshot(surviving.snapshotId))?.draft?.text, "预初始化孤儿-CR72");
    coord.dispose();
    reopened.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR72 (B7-02) pre-init promoted orphan preserves boardCopyVerified=true across migration, ACK & pruning");
}

// CR73 (M7-01): store read error during memory-row discard keeps BOTH layers and DOM row intact
{
  const makeEl73 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl73("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl73(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr73", "infinite-board-dev");
  const raw = makeBoardJson("doc-73", "v1");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/73.board", documentId: "doc-73",
    baseRevisionId: "r0", editRevision: 3, sourceSchemaVersion: 6, reason: "draft", raw,
    draft: { elementId: "gone-73", elementType: "text", text: "读取异常保留草稿-CR73", composing: false, draftRevision: 1 }
  });
  const persistedId = (await coord.listPendingMetadata())[0].snapshotId;
  // Seed mirror sharing the same persistedId (as happens after runtime retry succeeds)
  mem.capture("w:1", "Boards/73.board", raw, {
    draft: { elementId: "gone-73", elementType: "text", text: "读取异常保留草稿-CR73", composing: false, draftRevision: 1 },
    editRevision: 3,
    mirrorId: persistedId
  });
  const orphan = mem.promoteOrphanDraft(mem.list()[0]);
  assert.ok(orphan);
  // Force store readSnapshot to throw (simulating transient IDB transaction failure)
  const origRead = store.readSnapshot.bind(store);
  store.readSnapshot = async () => { throw new Error("readonly tx failed"); };
  // Render modal directly with memory item (skip persisted dedup by temporarily calling renderEntries with failing list)
  const origList = coord.listPendingMetadata.bind(coord);
  const origListStatus = coord.listPendingMetadataStatus.bind(coord);
  coord.listPendingMetadata = async () => [];
  coord.listPendingMetadataStatus = async () => ({ status: "ok", items: [] });
  const modal = new M.UnsavedRecoveryModal({}, mem, async () => {}, coord, async () => ({ unappliedDraft: null }));
  modal.contentEl = makeEl73("div");
  const listEl = makeEl73("div");
  await modal.renderEntries(listEl);
  coord.listPendingMetadata = origList;
  coord.listPendingMetadataStatus = origListStatus;
  const row = listEl.children[0];
  const discardBtn = row.querySelector(".infinite-board-recovery-discard");
  discardBtn.dispatch("click"); // arm
  discardBtn.dispatch("click"); // confirm -> read throws!
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(row.removed, false, "CR73 (M7-01): read error must keep DOM row open");
  assert.equal(discardBtn.disabled, false, "CR73 (M7-01): read error must re-enable discard button");
  assert.equal(mem.size, 1, "CR73 (M7-01): read error must preserve memory orphan");
  store.readSnapshot = origRead;
  assert.equal((await coord.listPendingMetadata()).length, 1, "CR73 (M7-01): read error must preserve persisted record");
  coord.dispose();
  console.log("✓ CR73 (M7-01) store read error during discard keeps persisted, memory orphan & DOM row intact");
}

// CR74 (M7-02): consecutive write failures with orphan promotion in between keep exactly 1 logical record
{
  let putCalls = 0;
  const store = new M.MemoryRecoveryStore();
  store.putIfNewer = async () => {
    putCalls += 1;
    throw new Error("persistent outage");
  };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr74", "infinite-board-dev", M.getRecoveryQuota(false), [20, 20]);
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/74.board", documentId: "doc-74",
    baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "draft",
    raw: makeBoardJson("doc-74", "v2"),
    draft: { elementId: "gone-74", elementType: "text", text: "连续失败孤儿-CR74", composing: false, draftRevision: 1 }
  });
  assert.equal(mem.size, 1);
  const orphan = mem.promoteOrphanDraft(mem.list()[0]);
  assert.ok(orphan && orphan.boardCopyVerified);
  // Wait for 2nd (and 3rd) failing retry to fire
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(putCalls >= 2, "CR74: at least 2 failing writes must have executed");
  assert.equal(mem.size, 1, "CR74 (M7-02): repeated failures must NOT duplicate active snapshot beside live orphan");
  assert.equal(mem.list()[0].boardCopyVerified, true);
  assert.equal(mem.complete(orphan), true);
  assert.equal(mem.size, 0, "CR74: discarding orphan clears completely");
  coord.dispose();
  console.log("✓ CR74 (M7-02) consecutive write failures after orphan promotion keep exactly 1 logical record");
}

// CR75 (M7-03): real onUnloadFile with IDB success + Vault primary/recovery both failing shares mirrorId so 1 discard clears both
{
  const makeEl75 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl75("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl75(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr75", "infinite-board-dev");
  const h = harness({ unsavedRecovery: mem, recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("vault process fail"); };
  h.view.app.vault.create = async () => { throw new Error("vault create fail"); };
  await assert.rejects(() => h.view.onUnloadFile(h.files.a));
  const pending = await coord.listPendingMetadata();
  assert.equal(pending.length, 1);
  assert.equal(mem.size, 1);
  assert.equal(mem.list()[0].mirrorId, pending[0].snapshotId, "CR75 (M7-03): unchanged unload fallback must share exact snapshotId/mirrorId");
  // Confirm single modal discard clears BOTH persisted and emergency memory layers
  const modal = new M.UnsavedRecoveryModal({}, mem, async () => {}, coord, async () => ({ unappliedDraft: null }));
  modal.contentEl = makeEl75("div");
  modal.close = () => {};
  const listEl = makeEl75("div");
  await modal.renderEntries(listEl);
  assert.equal(listEl.children.filter((c) => c.cls === "infinite-board-recovery-row").length, 1);
  const discardBtn = listEl.children[0].querySelector(".infinite-board-recovery-discard");
  discardBtn.dispatch("click"); // arm
  discardBtn.dispatch("click"); // confirm
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR75: persisted unload snapshot must be deleted");
  assert.equal(mem.size, 0, "CR75 (M7-03): matching emergency fallback mirror must ALSO be deleted");
  clearTimeout(h.view.syncController.saveTimer);
  coord.dispose();
  console.log("✓ CR75 (M7-03) real onUnloadFile shares snapshotId/mirrorId so single discard clears both layers");
}

// CR77 (B8-01): pre-init verified orphan survives same-scope newer captures BEFORE init() open completes
{
  let releaseOpen;
  const openGate = new Promise((r) => { releaseOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const targetStore = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  const files77 = new Map();
  const app77 = {
    vault: {
      getAbstractFileByPath: (p) => files77.get(p) ?? null,
      createFolder: async (p) => { files77.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        const f = Object.assign(new TestFile(), { path: p, content });
        files77.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initP = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      return targetStore;
    });
    // T1: capture V5/D2 before init finishes
    await coord.captureImmediate({
      writerId: "w-77", sessionId: "1", sourcePath: "Boards/77.board", documentId: "doc-77",
      baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-77", "v5"),
      draft: { elementId: "gone-77", elementType: "text", text: "独立预初始化孤儿-CR77", composing: false, draftRevision: 2 }
    });
    // T2: promote D2 to verified orphan while init() is still paused
    const preMeta = (await coord.listPendingMetadata())[0];
    const preSnap = await coord.readSnapshot(preMeta.snapshotId);
    const saved = await M.saveRecoveredSnapshotCopy(app77, coord, preSnap);
    assert.equal(saved.completion.boardCopyVerified, true);
    assert.equal(saved.completion.draftResolved, false);
    // T3: BEFORE releaseOpen(), capture two newer versions in the SAME scope
    await coord.captureImmediate({
      writerId: "w-77", sessionId: "1", sourcePath: "Boards/77.board", documentId: "doc-77",
      baseRevisionId: "r0", editRevision: 6, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-77", "v6"),
      draft: { elementId: "other-77", elementType: "text", text: "同会话新草稿-V6", composing: true, draftRevision: 3 }
    });
    await coord.captureImmediate({
      writerId: "w-77", sessionId: "1", sourcePath: "Boards/77.board", documentId: "doc-77",
      baseRevisionId: "r0", editRevision: 7, sourceSchemaVersion: 6, reason: "checkpoint",
      raw: makeBoardJson("doc-77", "v7")
    });
    assert.equal(coord.preInitPendingCount, 2, "CR77 (B8-01): orphan and normal pre-init entry must stay isolated");
    // T4: release IDB open -> migrate -> ordinary ACK -> prune with newer versions -> reopen
    releaseOpen();
    await initP;
    const sk = coord.scopeKeyFor("doc-77", "w-77", "1");
    await coord.acknowledgeSaved(sk, 8, undefined, 3);
    for (const rev of [9, 10]) {
      await coord.captureImmediate({
        writerId: "w-77", sessionId: "1", sourcePath: "Boards/77.board", documentId: "doc-77",
        baseRevisionId: "r0", editRevision: rev, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson("doc-77", `v${rev}`)
      });
    }
    const reopened = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
    reopened.configureForTest(targetStore, coord.scope, "infinite-board-dev");
    const orphan = (await reopened.listPendingMetadata()).find((m) => m.boardCopyVerified && m.hasDraft);
    assert.ok(orphan, "CR77 (B8-01): original D2 orphan MUST survive pre-init same-scope captures, migration, ACK & pruning");
    assert.equal((await reopened.readSnapshot(orphan.snapshotId))?.draft?.text, "独立预初始化孤儿-CR77");
    coord.dispose();
    reopened.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR77 (B8-01) pre-init verified orphan stays isolated across same-scope captures before migration");
}

// CR78 (B8-02): markBoardRecoveredKeepDraft failure retains orphan directly even when active memory slot holds newer V13
{
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr78", "infinite-board-dev");
  const raw10 = makeBoardJson("doc-78", "v10");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/78.board", documentId: "doc-78",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "draft", raw: raw10,
    draft: { elementId: "gone-78", elementType: "text", text: "兜底孤儿-CR78", composing: false, draftRevision: 3 }
  });
  const snap10 = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
  const files78 = new Map();
  let createEntered;
  const createEnteredP = new Promise((r) => { createEntered = r; });
  let releaseCreate;
  const createGate = new Promise((r) => { releaseCreate = r; });
  const app78 = {
    vault: {
      getAbstractFileByPath: (p) => files78.get(p) ?? null,
      createFolder: async (p) => { files78.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        createEntered();
        await createGate;
        const f = Object.assign(new TestFile(), { path: p, content });
        files78.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  // Start recovery copy on V10/D3 and pause inside vault.create()
  const copyP = M.saveRecoveredSnapshotCopy(app78, coord, snap10);
  await createEnteredP;
  // Prune V10/D3 out of persistent store by writing V11 and V12
  for (const rev of [11, 12]) {
    await coord.captureImmediate({
      writerId: "w", sessionId: "1", sourcePath: "Boards/78.board", documentId: "doc-78",
      baseRevisionId: "r0", editRevision: rev, sourceSchemaVersion: 6, reason: "checkpoint",
      raw: makeBoardJson("doc-78", `v${rev}`)
    });
  }
  assert.equal(await coord.readSnapshot(snap10.snapshotId), null, "CR78: V10 must be pruned before mark runs");
  // Place newer V13 in the active session memory slot
  assert.equal(mem.capture("w:1", "Boards/78.board", makeBoardJson("doc-78", "v13"), { editRevision: 13 }), true);
  // Sanity: markMirrorBoardVerified on an unknown mirrorId MUST return false (B8-02)
  assert.equal(mem.markMirrorBoardVerified(snap10.snapshotId), false, "CR78 (B8-02): markMirrorBoardVerified must return false when no record matches");
  // Release recovery copy -> markBoardRecoveredKeepDraft fails -> direct retainVerifiedOrphan MUST succeed
  releaseCreate();
  const res = await copyP;
  assert.equal(res.unappliedDraft?.text, "兜底孤儿-CR78");
  assert.equal(mem.size, 2, "CR78 (B8-02): BOTH newer active V13 and independent orphan D3 MUST coexist");
  assert.ok(mem.list().some((s) => !s.boardCopyVerified && s.editRevision === 13), "CR78: active V13 preserved");
  const orphan78 = mem.list().find((s) => s.boardCopyVerified && s.draft?.text === "兜底孤儿-CR78");
  assert.ok(orphan78, "CR78 (B8-02): orphan D3 preserved directly despite newer V13 in active slot");
  assert.equal(orphan78.mirrorId, snap10.snapshotId);
  coord.dispose();
  console.log("✓ CR78 (B8-02) mark failure retains verified orphan directly alongside newer active V13");
}

// CR79-A (M8-01 Path A): queued capture preserves pre-allocated snapshotId across dequeue
{
  const store = new M.MemoryRecoveryStore();
  let releaseFirst;
  const firstGate = new Promise((r) => { releaseFirst = r; });
  let firstEntered;
  const firstEnteredP = new Promise((r) => { firstEntered = r; });
  const origPut = store.putIfNewer.bind(store);
  store.putIfNewer = async (snap, q) => {
    if (snap.editRevision === 1) {
      firstEntered();
      await firstGate;
    }
    return origPut(snap, q);
  };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr79a", "infinite-board-dev");
  const p1 = coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/79a.board", documentId: "doc-79a",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
    raw: makeBoardJson("doc-79a", "v1")
  }, 0, undefined, "rec-first-79a");
  await firstEnteredP;
  // Queue a second capture with pre-allocated ID while first is still in flight
  const qRes = await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/79a.board", documentId: "doc-79a",
    baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "unload",
    raw: makeBoardJson("doc-79a", "v2")
  }, 0, undefined, "rec-unload-79a");
  assert.equal(qRes.stored, false);
  releaseFirst();
  await p1;
  await new Promise((r) => setTimeout(r, 30));
  const pending = await coord.listPendingMetadata();
  assert.ok(pending.some((m) => m.snapshotId === "rec-unload-79a"), "CR79-A (M8-01): queued unload must keep its exact pre-allocated snapshotId");
  coord.dispose();
  console.log("✓ CR79-A (M8-01) queued capture preserves pre-allocated snapshotId on dequeue");
}

// CR79-B (M8-01 Path B): stale duplicate matching existing checkpoint links alias so discarding canonical clears emergency mirror
{
  const makeEl79 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl79("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl79(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr79b", "infinite-board-dev");
  const h = harness({ unsavedRecovery: mem, recoveryCoordinator: coord });
  await h.view.onLoadFile(h.files.a);
  h.view.markDirty();
  const session = h.view.boardSession.currentForFile(h.files.a);
  const raw = M.serializeBoard(h.view.data);
  // Seed canonical persisted checkpoint X at the exact current editRevision
  await coord.captureImmediate({
    writerId: h.view.recoveryOwnerId,
    sessionId: String(session.id),
    sourcePath: h.files.a.path,
    documentId: h.view.data.revision.documentId,
    baseRevisionId: h.view.data.revision.revisionId,
    editRevision: h.view.syncController.revision,
    sourceSchemaVersion: h.view.syncController.sourceSchemaVersion,
    reason: "checkpoint",
    raw
  }, 0, undefined, "rec-canonical-79b");
  // Fail Vault save & recovery copy during real onUnloadFile -> store returns stale -> alias linked
  h.view.app.vault.process = async () => { throw new Error("vault fail"); };
  h.view.app.vault.create = async () => { throw new Error("create fail"); };
  await assert.rejects(() => h.view.onUnloadFile(h.files.a));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coord.listPendingMetadata()).length, 1);
  assert.equal(mem.size, 1);
  assert.notEqual(mem.list()[0].mirrorId, "rec-canonical-79b", "CR79-B setup: unload fallback has distinct pre-allocated ID Y");
  // Modal deduplicates to canonical row X -> single discard clears BOTH X and aliased memory mirror Y
  const modal = new M.UnsavedRecoveryModal({}, mem, async () => {}, coord, async () => ({ unappliedDraft: null }));
  modal.contentEl = makeEl79("div");
  modal.close = () => {};
  const listEl = makeEl79("div");
  await modal.renderEntries(listEl);
  assert.equal(listEl.children.filter((c) => c.cls === "infinite-board-recovery-row").length, 1);
  const discardBtn = listEl.children[0].querySelector(".infinite-board-recovery-discard");
  discardBtn.dispatch("click");
  discardBtn.dispatch("click");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR79-B: canonical X deleted");
  assert.equal(mem.size, 0, "CR79-B (M8-01): aliased emergency mirror Y MUST also be cleared");
  clearTimeout(h.view.syncController.saveTimer);
  coord.dispose();
  console.log("✓ CR79-B (M8-01) stale duplicate links alias so discarding canonical clears emergency mirror");
}

// CR80 (M8-02): modal disables discard during save AND explicit discard during in-flight copy prevents orphan resurrection
{
  const makeEl80 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl80("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl80(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr80", "infinite-board-dev");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/80.board", documentId: "doc-80",
    baseRevisionId: "r0", editRevision: 4, sourceSchemaVersion: 6, reason: "draft",
    raw: makeBoardJson("doc-80", "v4"),
    draft: { elementId: "gone-80", elementType: "text", text: "已丢弃禁止复活-CR80", composing: false, draftRevision: 1 }
  });
  const snap80 = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
  const files80 = new Map();
  let createEntered;
  const createEnteredP = new Promise((r) => { createEntered = r; });
  let releaseCreate;
  const createGate = new Promise((r) => { releaseCreate = r; });
  const app80 = {
    vault: {
      getAbstractFileByPath: (p) => files80.get(p) ?? null,
      createFolder: async (p) => { files80.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        createEntered();
        await createGate;
        const f = Object.assign(new TestFile(), { path: p, content });
        files80.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  // Part A: modal mutual exclusion disables discard while save is in flight
  const copyP = M.saveRecoveredSnapshotCopy(app80, coord, snap80);
  const modal = new M.UnsavedRecoveryModal({}, mem, async () => {}, coord, async () => {
    await createGate;
    return { unappliedDraft: { text: "x" } };
  });
  modal.contentEl = makeEl80("div");
  modal.close = () => {};
  const listEl = makeEl80("div");
  await modal.renderEntries(listEl);
  const row = listEl.children[0];
  const buttons = row.children[1].children;
  const saveBtn = buttons[0];
  const discardBtn = row.querySelector(".infinite-board-recovery-discard");
  saveBtn.dispatch("click");
  assert.equal(saveBtn.disabled, true, "CR80: saveBtn must be disabled while saving");
  assert.equal(discardBtn.disabled, true, "CR80 (M8-02): discardBtn must be disabled while saving");
  // Part B: direct discard during paused copy I/O prevents any orphan resurrection after release
  await createEnteredP;
  assert.equal(await coord.discardSnapshot(snap80.snapshotId), true);
  releaseCreate();
  await copyP;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coord.listPendingMetadata()).length, 0, "CR80 (M8-02): persisted store must stay empty");
  assert.equal(mem.size, 0, "CR80 (M8-02): emergency memory must NOT resurrect discarded draft");
  const reopenList = makeEl80("div");
  await modal.renderEntries(reopenList);
  assert.equal(reopenList.children.filter((c) => c.cls === "infinite-board-recovery-row").length, 0, "CR80: reopened modal must show 0 rows");
  coord.dispose();
  console.log("✓ CR80 (M8-02) row mutual exclusion and explicit discard prevent late orphan resurrection");
}

// CR81 (M8-03): reverse-order background transfer of normal (draft-less & applicable-draft) snapshots executes exact ACK
{
  const makeBoardWithText81 = (docId, textId, text) => {
    const now = new Date().toISOString();
    const b = M.emptyBoard();
    b.revision.documentId = docId;
    b.elements.push({
      id: textId,
      type: "text",
      variant: "text",
      x: 10,
      y: 10,
      width: 120,
      height: 40,
      text,
      color: "#111111",
      fontSize: 16,
      rotation: 0,
      createdAt: now,
      updatedAt: now
    });
    return M.serializeBoard(b);
  };
  for (const mode of ["draftless", "applicable-draft"]) {
    let failOnce = true;
    let retryAllowed;
    const retryGate = new Promise((r) => { retryAllowed = r; });
    const store = new M.MemoryRecoveryStore();
    const origPut = store.putIfNewer.bind(store);
    store.putIfNewer = async (snap, q) => {
      if (failOnce) { failOnce = false; throw new Error("first fail"); }
      if (snap.editRevision === 7) await retryGate;
      return origPut(snap, q);
    };
    const mem = new M.UnsavedBoardRecovery();
    const coord = new M.BoardRecoveryCoordinator(mem);
    coord.configureForTest(store, `v-cr81-${mode}`, "infinite-board-dev", M.getRecoveryQuota(false), [15]);
    const files81 = new Map();
    let createEntered;
    const createEnteredP = new Promise((r) => { createEntered = r; });
    let releaseCreate;
    const createGate = new Promise((r) => { releaseCreate = r; });
    const app81 = {
      vault: {
        getAbstractFileByPath: (p) => files81.get(p) ?? null,
        createFolder: async (p) => { files81.set(p, new TestFolder(p)); },
        create: async (p, content) => {
          createEntered();
          await createGate;
          const f = Object.assign(new TestFile(), { path: p, content });
          files81.set(p, f);
          return f;
        },
        read: async (f) => f.content
      }
    };
    const draft = mode === "applicable-draft"
      ? { elementId: "txt-81", elementType: "text", text: "已应用草稿-CR81", composing: false, draftRevision: 2 }
      : undefined;
    await coord.captureImmediate({
      writerId: "w", sessionId: "1", sourcePath: `Boards/81-${mode}.board`, documentId: `doc-81-${mode}`,
      baseRevisionId: "r0", editRevision: 7, sourceSchemaVersion: 6, reason: draft ? "draft" : "checkpoint",
      raw: makeBoardWithText81(`doc-81-${mode}`, "txt-81", "orig"),
      draft
    });
    const memSnap = mem.list()[0];
    assert.ok(memSnap && memSnap.mirrorId);
    const copyP = M.saveEmergencyUnsavedSnapshot(app81, mem, memSnap, coord);
    await createEnteredP;
    // Background retry persists snapshot FIRST while recovery copy I/O is paused
    retryAllowed();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal((await coord.listPendingMetadata()).length, 1, `CR81 (${mode}): retry must have persisted record`);
    // Release copy I/O -> exact snapshotId ACK MUST clear persisted record
    releaseCreate();
    const res = await copyP;
    assert.equal(res.unappliedDraft, null);
    const reopened = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
    reopened.configureForTest(store, `v-cr81-${mode}`, "infinite-board-dev");
    assert.equal((await reopened.listPendingMetadata()).length, 0, `CR81 (${mode}): reopened store MUST have 0 residual records`);
    assert.equal(mem.size, 0, `CR81 (${mode}): emergency memory MUST be empty`);
    coord.dispose();
    reopened.dispose();
  }
  console.log("✓ CR81 (M8-03) reverse-order background transfer ACKs draft-less & applicable-draft copies cleanly");
}

// CR82 (B9-01): active slot replaced before V5 orphan promotion + openStore() rejects -> BOTH D2 orphan and V6 survive in memory
{
  let rejectOpen;
  const openGate = new Promise((_, rej) => { rejectOpen = rej; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  const files82 = new Map();
  let createEntered;
  const createEnteredP = new Promise((r) => { createEntered = r; });
  let releaseCreate;
  const createGate = new Promise((r) => { releaseCreate = r; });
  const app82 = {
    vault: {
      getAbstractFileByPath: (p) => files82.get(p) ?? null,
      createFolder: async (p) => { files82.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        createEntered();
        await createGate;
        const f = Object.assign(new TestFile(), { path: p, content });
        files82.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initP = coord.init(fakeApp, "infinite-board-dev", false, async () => openGate);
    await coord.captureImmediate({
      writerId: "w-82", sessionId: "1", sourcePath: "Boards/82.board", documentId: "doc-82",
      baseRevisionId: "r0", editRevision: 5, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-82", "v5"),
      draft: { elementId: "gone-82", elementType: "text", text: "开库失败保留孤儿-CR82", composing: false, draftRevision: 2 }
    });
    const preSnap = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
    const copyP = M.saveRecoveredSnapshotCopy(app82, coord, preSnap);
    await createEnteredP;
    // Capture V6 BEFORE V5 orphan promotion finishes, replacing the active memory slot & preInitByScope
    await coord.captureImmediate({
      writerId: "w-82", sessionId: "1", sourcePath: "Boards/82.board", documentId: "doc-82",
      baseRevisionId: "r0", editRevision: 6, sourceSchemaVersion: 6, reason: "checkpoint",
      raw: makeBoardJson("doc-82", "v6")
    });
    releaseCreate();
    await copyP;
    // Now reject openStore() so temp store is replaced by fresh MemoryRecoveryStore and pre-init queues clear
    rejectOpen(new Error("idb open failed"));
    await initP;
    assert.equal(coord.degradationReason, "indexeddb-open-failed");
    assert.ok(mem.list().some((s) => s.boardCopyVerified && s.draft?.text === "开库失败保留孤儿-CR82"), "CR82 (B9-01): D2 orphan must survive openStore failure");
    assert.ok(mem.list().some((s) => !s.boardCopyVerified && s.editRevision === 6), "CR82 (B9-01): V6 active snapshot must coexist beside D2");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR82 (B9-01) pre-init orphan survives active-slot replacement and openStore failure");
}

// CR83 (M9-01): modal exact-identity dedup compensates when initial stale alias lookup failed
for (const action of ["save", "discard"]) {
  const makeEl83 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl83("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl83(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr83", "infinite-board-dev");
  const raw = makeBoardJson("doc-83", "v10");
  await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/83.board", documentId: "doc-83",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "checkpoint", raw
  }, 0, undefined, "rec-canon-83");
  // Inject failure during stale alias lookup so coordinator cannot link alias Y
  const origList = store.listPendingMetadata.bind(store);
  store.listPendingMetadata = async () => { throw new Error("transient list error"); };
  const staleRes = await coord.captureImmediate({
    writerId: "w", sessionId: "1", sourcePath: "Boards/83.board", documentId: "doc-83",
    baseRevisionId: "r0", editRevision: 10, sourceSchemaVersion: 6, reason: "unload", raw
  }, 0, undefined, "rec-alias-83");
  assert.equal(staleRes.reason, "stale");
  store.listPendingMetadata = origList;
  // Seed same-session memory mirror Y + unrelated session memory snapshot Z (must NOT be touched)
  mem.capture("w:1", "Boards/83.board", raw, { editRevision: 10, mirrorId: "rec-alias-83" });
  mem.capture("other:2", "Boards/83.board", raw, { editRevision: 10, mirrorId: "rec-other-83" });
  // Modal deduplicates Y against X and registers verified duplicate alias; Z stays visible separately
  const { app } = makeMockApp();
  const modal = new M.UnsavedRecoveryModal(app, mem, async () => {}, coord,
    snap => M.saveRecoveredSnapshotCopy(app, coord, snap));
  modal.contentEl = makeEl83("div");
  modal.close = () => {};
  const listEl = makeEl83("div");
  await modal.renderEntries(listEl);
  const rows = listEl.children.filter((c) => c.cls === "infinite-board-recovery-row");
  assert.equal(rows.length, 2, "CR83: canonical X and unrelated session Z visible; Y deduplicated");
  const button = action === "save" ? rows[0].children[1].children[0] : rows[0].querySelector(".infinite-board-recovery-discard");
  button.dispatch("click");
  button.dispatch("click");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await coord.listPendingMetadata()).length, 0);
  assert.equal(mem.size, 1, "CR83 (M9-01): alias Y cleared, unrelated session Z preserved");
  assert.equal(mem.list()[0].mirrorId, "rec-other-83");
  coord.dispose();
  console.log(`✓ CR83 ${action} clears only the verified alias and preserves other sessions`);
}

// CR84 (M9-02): exact ACK failure (false & reject) keeps row open for ACK-only retry without duplicate recovery files
{
  const makeEl84 = (tag = "div", spec = {}, parent = null) => {
    const listeners = new Map();
    const children = [];
    let removed = false;
    const el = {
      tag, cls: spec.cls ?? "", attr: spec.attr ? { ...spec.attr } : {}, text: spec.text ?? "", value: "", disabled: false, children,
      get removed() { return removed; },
      empty() { children.length = 0; },
      createDiv(s = {}) { const c = makeEl84("div", s, el); children.push(c); return c; },
      createEl(t, s = {}) { const c = makeEl84(t, s, el); children.push(c); return c; },
      querySelector(sel) {
        for (const c of children) {
          if (sel.startsWith(".") && c.cls.split(" ").includes(sel.slice(1))) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
        return null;
      },
      setText(t) { el.text = t; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatch(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn(); },
      remove() { removed = true; if (parent) { const idx = parent.children.indexOf(el); if (idx >= 0) parent.children.splice(idx, 1); } }
    };
    return el;
  };
  for (const failMode of ["false", "reject"]) {
    const store = new M.MemoryRecoveryStore();
    const origAck = store.acknowledge.bind(store);
    let failAck = true;
    store.acknowledge = async (...args) => {
      if (failAck) {
        failAck = false;
        if (failMode === "reject") throw new Error("ack tx failed");
        return false;
      }
      return origAck(...args);
    };
    const mem = new M.UnsavedBoardRecovery();
    const coord = new M.BoardRecoveryCoordinator(mem);
    coord.configureForTest(store, `v-cr84-${failMode}`, "infinite-board-dev");
    const raw = makeBoardJson(`doc-84-${failMode}`, "v2");
    await coord.captureImmediate({
      writerId: "w", sessionId: "1", sourcePath: `Boards/84-${failMode}.board`, documentId: `doc-84-${failMode}`,
      baseRevisionId: "r0", editRevision: 2, sourceSchemaVersion: 6, reason: "checkpoint", raw
    }, 0, undefined, `rec-84-${failMode}`);
    mem.capture("w:1", `Boards/84-${failMode}.board`, raw, { editRevision: 2, mirrorId: `rec-84-${failMode}` });
    let createCalls = 0;
    const files84 = new Map();
    const app84 = {
      vault: {
        getAbstractFileByPath: (p) => files84.get(p) ?? null,
        createFolder: async (p) => { files84.set(p, new TestFolder(p)); },
        create: async (p, content) => {
          createCalls += 1;
          const f = Object.assign(new TestFile(), { path: p, content });
          files84.set(p, f);
          return f;
        },
        read: async (f) => f.content
      }
    };
    const modal = new M.UnsavedRecoveryModal(
      app84,
      mem,
      async () => {},
      coord,
      (snap) => M.saveRecoveredSnapshotCopy(app84, coord, snap)
    );
    modal.contentEl = makeEl84("div");
    modal.close = () => {};
    const listEl = makeEl84("div");
    await modal.renderEntries(listEl);
    const row = listEl.children[0];
    const saveBtn = row.children[1].children[0];
    saveBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createCalls, 1, `CR84 (${failMode}): recovery copy created once`);
    assert.equal(row.removed, false, `CR84 (${failMode}): failed ACK must keep row open`);
    assert.equal(saveBtn.disabled, false, `CR84 (${failMode}): saveBtn re-enabled for ACK-only retry`);
    assert.equal((await coord.listPendingMetadata()).length, 1, `CR84 (${failMode}): persisted record still pending`);
    assert.equal(mem.size, 1, `CR84 (${failMode}): mirror NOT prematurely cleared on failed ACK`);
    // Second click retries ONLY ACK -> 0 extra files created
    saveBtn.dispatch("click");
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createCalls, 1, `CR84 (${failMode}): retry MUST NOT create duplicate recovery file`);
    assert.equal(row.removed, true, `CR84 (${failMode}): row removed after ACK succeeds`);
    assert.equal((await coord.listPendingMetadata()).length, 0);
    assert.equal(mem.size, 0);
    coord.dispose();
  }
  console.log("✓ CR84 (M9-02) exact ACK false/reject keeps row open for ACK-only retry without duplicate files");
}

// CR85 (M9-03): pre-init unified 16-entry budget counts both normal scopes and independent orphans
{
  let releaseOpen;
  const openGate = new Promise((r) => { releaseOpen = r; });
  const kv = new Map();
  const fakeApp = { loadLocalStorage: (k) => kv.get(k), saveLocalStorage: (k, v) => { kv.set(k, v); } };
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  const files85 = new Map();
  const app85 = {
    vault: {
      getAbstractFileByPath: (p) => files85.get(p) ?? null,
      createFolder: async (p) => { files85.set(p, new TestFolder(p)); },
      create: async (p, content) => {
        const f = Object.assign(new TestFile(), { path: p, content });
        files85.set(p, f);
        return f;
      },
      read: async (f) => f.content
    }
  };
  const prevIdb = ctx.indexedDB;
  ctx.indexedDB = { open: () => ({}) };
  try {
    const initP = coord.init(fakeApp, "infinite-board-dev", false, async () => {
      await openGate;
      throw new Error("open failed");
    });
    await coord.captureImmediate({
      writerId: "w-o", sessionId: "0", sourcePath: "Boards/85-o.board", documentId: "doc-85-o",
      baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "draft",
      raw: makeBoardJson("doc-85-o", "v1"),
      draft: { elementId: "gone-85", elementType: "text", text: "预算内孤儿-CR85", composing: false, draftRevision: 1 }
    });
    const orphanSnap = await coord.readSnapshot((await coord.listPendingMetadata())[0].snapshotId);
    await M.saveRecoveredSnapshotCopy(app85, coord, orphanSnap);
    for (let i = 1; i <= 16; i += 1) {
      await coord.captureImmediate({
        writerId: "w-n", sessionId: String(i), sourcePath: `Boards/85-${i}.board`, documentId: `doc-85-${i}`,
        baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "checkpoint",
        raw: makeBoardJson(`doc-85-${i}`, `v${i}`)
      });
    }
    assert.ok(coord.preInitPendingCount <= 16, `CR85 (M9-03): combined pre-init count must stay <= 16 (got ${coord.preInitPendingCount})`);
    releaseOpen();
    await initP;
    assert.ok(mem.list().some((s) => s.boardCopyVerified && s.draft?.text === "预算内孤儿-CR85"), "CR85: verified orphan preserved after open failure");
    coord.dispose();
  } finally {
    ctx.indexedDB = prevIdb;
  }
  console.log("✓ CR85 (M9-03) unified pre-init 16-entry budget counts orphans and preserves them on open failure");
}

// CR86 (MIN9-01): aliasesByCanonical enforces global cap across repeated stale duplicates on one canonical ID
{
  const store = new M.MemoryRecoveryStore();
  const mem = new M.UnsavedBoardRecovery();
  const coord = new M.BoardRecoveryCoordinator(mem);
  coord.configureForTest(store, "v-cr86", "infinite-board-dev");
  for (let i = 0; i < 300; i += 1) {
    coord.registerVerifiedDuplicateAlias("canon-86", `alias-${i}`);
  }
  let total = 0;
  for (const s of coord.aliasesByCanonical.values()) total += s.size;
  assert.ok(total <= 256, `CR86 (MIN9-01): total aliases across all sets must stay <= 256 (got ${total})`);
  coord.dispose();
  console.log("✓ CR86 (MIN9-01) global alias cap stays <= 256 under repeated duplicates on one canonical ID");
}
