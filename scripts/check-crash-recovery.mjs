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
      export { saveRecoveredSnapshotCopy } from "./src/plugin/recovery-copy-service";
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
    Notice: class {},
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
  const unresolved = await coord.scanUnresolvedOnStartup(app);
  assert.equal(unresolved.length, 0, "CR23: clean restart matching disk must produce zero false notices");
  assert.equal((await coord.listPendingMetadata()).length, 0);
  console.log("✓ CR13/CR14/CR21/CR22/CR23 draft preservation, verified copy ack & clean startup reconciliation");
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

// CR29 (M-R3) & CR36 (M-R5): disposed stops retries; 100 normal acks without snapshots create zero heads
{
  let putCalls = 0;
  const failingStore = new M.MemoryRecoveryStore();
  const origPut = failingStore.putIfNewer.bind(failingStore);
  failingStore.putIfNewer = async () => { putCalls += 1; throw new Error("idb write error"); };
  const coord = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord.configureForTest(failingStore, "v-cr29", "infinite-board-dev");
  const r = await coord.captureImmediate({
    writerId: "w-29", sessionId: "1", sourcePath: "a.board", documentId: "d29",
    baseRevisionId: "r0", editRevision: 1, sourceSchemaVersion: 6, reason: "save-failed", raw: makeBoardJson("d29", "s")
  });
  assert.equal(r.stored, false);
  assert.equal(coord.sessionMemory.size, 1, "M-R4: failed persisted write must mirror into emergency session memory");
  coord.dispose();
  const callsAtDispose = putCalls;
  await new Promise((res) => setTimeout(res, 100));
  assert.equal(putCalls, callsAtDispose, "CR29 (M-R3): zero writes allowed after dispose()");

  // CR36: 100 normal open/save/close acknowledgments with no prior recovery snapshots create 0 head rows
  const cleanStore = new M.MemoryRecoveryStore();
  const coord36 = new M.BoardRecoveryCoordinator(new M.UnsavedBoardRecovery());
  coord36.configureForTest(cleanStore, "v-cr36", "infinite-board-dev");
  for (let i = 0; i < 100; i += 1) {
    assert.equal(await coord36.acknowledgeSaved(coord36.scopeKeyFor(`doc-${i}`, "w", String(i)), 1), false);
  }
  assert.equal((await coord36.listPendingMetadata()).length, 0);
  cleanStore.putIfNewer = origPut;
  console.log("✓ CR29/CR36 (M-R3/M-R4/M-R5) runtime fallback, dispose stops retries & zero head growth on clean sessions");
}
