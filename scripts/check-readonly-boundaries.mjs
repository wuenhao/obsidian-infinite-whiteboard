import assert from "node:assert/strict";
import { deferred, harness, imageFile, fixture, waitFor } from "../tests/helpers/view-harness.mjs";

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.protectConflict("test", h.view.boardSession.currentForFile(h.files.a));
  const before = JSON.stringify(h.view.data);
  await h.view.importImages([imageFile("after-conflict.png")], { x: 0, y: 0 });
  assert.equal(JSON.stringify(h.view.data), before, "conflict-protected board cannot accept imported content");
  assert.equal(h.binaryPaths.length, 0, "read-only import must not write attachments");
  console.log("✓ conflict protection blocks imports before attachment writes");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  await h.view.importImages([imageFile("original.png")], { x: 0, y: 0 });
  h.view.canSave = false;
  h.view.elementClipboard = structuredClone(h.view.data.elements);
  const before = JSON.stringify(h.view.data);
  h.view.deleteSelection(); h.view.duplicateSelection(); h.view.pasteCopiedElements();
  h.view.undo(); h.view.redo(); h.view.eraseAt({ x: 0, y: 0 });
  assert.equal(JSON.stringify(h.view.data), before);
  console.log("✓ protected edit actions and history cannot change persistent elements");
}

{
  const h = harness();
  const bad = JSON.parse(fixture("a"));
  bad.elements = [{ id: "bad", type: "stroke", tool: "pen", points: [{ x: 0, y: 0, pressure: .5, time: 0 }, { x: "broken", y: 1 }] }];
  const original = JSON.stringify(bad); h.contents.set(h.files.a.path, original);
  await h.view.onLoadFile(h.files.a);
  assert.equal(h.view.canSave, false, "partially damaged stroke must not become writable");
  await h.view.saveNow();
  assert.equal(h.contents.get(h.files.a.path), original);
  console.log("✓ partially damaged strokes preserve the exact original bytes");
}

for (const path of ["/Users/private/image.png", "C:/private/image.png", "../escape.png", "a/../escape.png", "https://site/img.png", "a\\image.png"]) {
  const h = harness(); const bad = JSON.parse(fixture("a"));
  bad.elements = [{ id: "image", type: "image", path, x: 0, y: 0, width: 100, height: 100 }];
  const original = JSON.stringify(bad); h.contents.set(h.files.a.path, original);
  await h.view.onLoadFile(h.files.a); assert.equal(h.view.canSave, false);
  await h.view.saveNow(); assert.equal(h.contents.get(h.files.a.path), original);
}
console.log("✓ absolute, external and escaping image references cannot enter writable boards");

// B05: damaged / future schema / conflict-protected boards must not trash attachments
{
  const h = harness();
  const damaged = JSON.parse(fixture("a"));
  damaged.elements = [{ id: "bad", type: "stroke", tool: "pen", points: "corrupt" }];
  h.contents.set(h.files.a.path, JSON.stringify(damaged));
  h.contents.set("Boards/a.assets/real.png", "png");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.inspectAndRecoverImages();
  await h.view.ioController.trashUnlinkedAttachments(["Boards/a.assets/real.png"], session);
  assert.equal(h.trashed.length, 0, "damaged board must never trash attachments");
  console.log("✓ B05 damaged board blocks attachment inspection and cleanup");
}

{
  const h = harness();
  const future = JSON.parse(fixture("a"));
  future.schemaVersion = 99;
  h.contents.set(h.files.a.path, JSON.stringify(future));
  h.contents.set("Boards/a.assets/future.png", "png");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.ioController.trashUnlinkedAttachments(["Boards/a.assets/future.png"], session);
  assert.equal(h.trashed.length, 0, "future schema board must never trash attachments");
  console.log("✓ B05 future schema board blocks attachment cleanup");
}

{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  h.contents.set("Boards/a.assets/conflict.png", "png");
  await h.view.protectConflict("test", session);
  await h.view.ioController.trashUnlinkedAttachments(["Boards/a.assets/conflict.png"], session);
  assert.equal(h.trashed.length, 0, "conflict-protected board must never trash attachments");
  console.log("✓ B05 conflict-protected board blocks attachment cleanup");
}

// B05: cross-board reference check skips shared assets while trashing truly orphaned ones
{
  const h = harness();
  const sharedPath = "Boards/a.assets/shared.png";
  const orphanPath = "Boards/a.assets/orphan.png";
  const otherBoard = JSON.parse(fixture("b"));
  otherBoard.elements = [{ id: "img-1", type: "image", path: sharedPath, x: 0, y: 0, width: 100, height: 100 }];
  h.contents.set(h.files.b.path, JSON.stringify(otherBoard));
  h.contents.set(sharedPath, "shared");
  h.contents.set(orphanPath, "orphan");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.ioController.trashUnlinkedAttachments([sharedPath, orphanPath, "Boards/other.assets/nope.png"], session);
  assert.deepEqual(h.trashed, [orphanPath], "only genuinely unreferenced assets in current board's folder may be trashed");
  console.log("✓ B05 cross-board check protects shared assets and trashes only confirmed orphans");
}

// B05 / N02: unreadable sibling board cancels cleanup conservatively; partial trash reports accurate counts
{
  const h = harness();
  const orphanPath = "Boards/a.assets/orphan.png";
  h.contents.set(orphanPath, "orphan");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  const origCachedRead = h.view.app.vault.cachedRead;
  h.view.app.vault.cachedRead = async (f) => {
    if (f.path === h.files.b.path) throw new Error("sync unreadable");
    return origCachedRead.call(h.view.app.vault, f);
  };
  await h.view.ioController.trashUnlinkedAttachments([orphanPath], session);
  assert.equal(h.trashed.length, 0, "unreadable sibling board must cancel cleanup");
  h.view.app.vault.cachedRead = origCachedRead;

  const first = "Boards/a.assets/one.png";
  const second = "Boards/a.assets/two.png";
  h.contents.set(first, "1");
  h.contents.set(second, "2");
  const origTrash = h.view.app.vault.trash;
  h.view.app.vault.trash = async (f) => {
    if (f.path === second) throw new Error("trash error");
    return origTrash.call(h.view.app.vault, f);
  };
  h.notices.length = 0;
  await h.view.ioController.trashUnlinkedAttachments([first, second], session);
  assert.deepEqual(h.trashed, [first]);
  assert.ok(h.notices.some((msg) => msg.includes("成功 1") || (msg.includes("1 个") && msg.includes("失败 1") && msg.includes("跳过 0"))), `expected exact partial failure notice, got: ${JSON.stringify(h.notices)}`);
  console.log("✓ B05/N02 unreadable sibling board cancels cleanup and partial failure reports accurate counts");
}

// R03: external corrupt/future update locks board and blocks attachment cleanup; valid successor restores editing
{
  for (const mutate of [
    () => "{broken json",
    () => JSON.stringify({ ...JSON.parse(fixture("a")), schemaVersion: 99 })
  ]) {
    const h = harness();
    h.contents.set("Boards/a.assets/keep.png", "png");
    await h.view.onLoadFile(h.files.a);
    const session = h.view.boardSession.currentForFile(h.files.a);
    h.contents.set(h.files.a.path, mutate());
    await h.view.checkExternalModify(h.files.a, session);
    assert.equal(h.view.syncController.loadFailed, true);
    assert.equal(h.view.canSave, false);
    await h.view.ioController.trashUnlinkedAttachments(["Boards/a.assets/keep.png"], session);
    assert.equal(h.trashed.length, 0, "external corrupt/future update must block cleanup");
    // Valid causal successor restores loadFailed=false and canSave=true
    const recovered = JSON.parse(fixture("a"));
    recovered.revision = {
      documentId: "a",
      revisionId: "a-recovered",
      parentRevisionId: "a-root",
      ancestors: ["a-root"],
      generation: 1
    };
    h.contents.set(h.files.a.path, JSON.stringify(recovered));
    await h.view.checkExternalModify(h.files.a, session);
    assert.equal(h.view.syncController.loadFailed, false);
    assert.equal(h.view.canSave, true, "valid external recovery must restore editing permission");
  }
  console.log("✓ R03 external corrupt/future update disables cleanup and valid recovery restores editing");
}

// R04: disk-referenced asset and delayed-read mid-scan memory/disk mutations cannot be trashed
{
  const h = harness();
  const imgPath = "Boards/a.assets/disk-ref.png";
  const initialBoard = JSON.parse(fixture("a"));
  initialBoard.elements = [{ id: "img-1", type: "image", path: imgPath, x: 0, y: 0, width: 100, height: 100 }];
  h.contents.set(h.files.a.path, JSON.stringify(initialBoard));
  h.contents.set(imgPath, "png");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  h.view.data.elements = []; // unsaved deletion in memory; disk still references imgPath
  await h.view.ioController.trashUnlinkedAttachments([imgPath], session);
  assert.equal(h.trashed.length, 0, "disk-referenced asset must not be trashed");

  // Timing 1: mid-scan memory reference added while reading sibling board
  const hMem = harness();
  const pMem = "Boards/a.assets/mid-mem.png";
  hMem.contents.set(pMem, "png");
  await hMem.view.onLoadFile(hMem.files.a);
  const sMem = hMem.view.boardSession.currentForFile(hMem.files.a);
  const gateMem = deferred();
  const startedMem = deferred();
  const origMemCached = hMem.view.app.vault.cachedRead;
  hMem.view.app.vault.cachedRead = async (f) => {
    if (f.path === hMem.files.b.path) {
      startedMem.resolve();
      await gateMem.promise;
    }
    return origMemCached.call(hMem.view.app.vault, f);
  };
  const runMem = hMem.view.ioController.trashUnlinkedAttachments([pMem], sMem);
  await waitFor(startedMem.promise, "R04 mid-scan memory read");
  hMem.view.data.elements.push({ id: "late-img", type: "image", path: pMem, x: 0, y: 0, width: 10, height: 10 });
  gateMem.resolve();
  await runMem;
  assert.equal(hMem.trashed.length, 0, "R04: asset referenced mid-scan in memory must not be trashed");

  // Timing 2: mid-scan disk board mutated while reading sibling board
  const hDisk = harness();
  const pDisk = "Boards/a.assets/mid-disk.png";
  hDisk.contents.set(pDisk, "png");
  await hDisk.view.onLoadFile(hDisk.files.a);
  const sDisk = hDisk.view.boardSession.currentForFile(hDisk.files.a);
  const gateDisk = deferred();
  const startedDisk = deferred();
  const origDiskCached = hDisk.view.app.vault.cachedRead;
  hDisk.view.app.vault.cachedRead = async (f) => {
    if (f.path === hDisk.files.b.path) {
      startedDisk.resolve();
      await gateDisk.promise;
    }
    return origDiskCached.call(hDisk.view.app.vault, f);
  };
  const runDisk = hDisk.view.ioController.trashUnlinkedAttachments([pDisk], sDisk);
  await waitFor(startedDisk.promise, "R04 mid-scan disk read");
  const updatedA = JSON.parse(hDisk.contents.get(hDisk.files.a.path));
  updatedA.elements = [{ id: "disk-img", type: "image", path: pDisk, x: 0, y: 0, width: 10, height: 10 }];
  hDisk.contents.set(hDisk.files.a.path, JSON.stringify(updatedA));
  gateDisk.resolve();
  await runDisk;
  assert.equal(hDisk.trashed.length, 0, "R04: mid-scan disk mutation must abort cleanup");
  console.log("✓ R04 disk-referenced assets and delayed-read mid-scan memory/disk races remain protected");
}

// R07: sibling board with JSON-escaped slash path protects shared asset; corrupt sibling aborts cleanup
{
  const h = harness();
  const sharedPath = "Boards/a.assets/escaped-shared.png";
  const orphanPath = "Boards/a.assets/orphan2.png";
  const otherRaw = JSON.stringify({
    ...JSON.parse(fixture("b")),
    elements: [{ id: "img-esc", type: "image", path: sharedPath, x: 0, y: 0, width: 100, height: 100 }]
  }).replaceAll("Boards/a.assets/escaped-shared.png", "Boards\\/a.assets\\/escaped-shared.png");
  h.contents.set(h.files.b.path, otherRaw);
  h.contents.set(sharedPath, "shared");
  h.contents.set(orphanPath, "orphan");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.ioController.trashUnlinkedAttachments([sharedPath, orphanPath], session);
  assert.deepEqual(h.trashed, [orphanPath], "JSON-escaped path in sibling board must be recognized via parseBoard");

  h.trashed.length = 0;
  h.contents.set(h.files.b.path, "{not-valid-board");
  h.contents.set(orphanPath, "orphan");
  await h.view.ioController.trashUnlinkedAttachments([orphanPath], session);
  assert.equal(h.trashed.length, 0, "unparseable sibling board must cancel cleanup");
  console.log("✓ R07 JSON-escaped sibling paths parsed accurately and corrupt sibling cancels cleanup");
}

// R08: exact counts when missing + trashed + mid-loop session invalidation (no double counting)
{
  const h = harness();
  const pMissing = "Boards/a.assets/missing.png";
  const pOk = "Boards/a.assets/ok.png";
  const pLater = "Boards/a.assets/later.png";
  h.contents.set(pOk, "ok");
  h.contents.set(pLater, "later");
  await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  const origTrash = h.view.app.vault.trash;
  h.view.app.vault.trash = async (f) => {
    await origTrash.call(h.view.app.vault, f);
    if (f.path === pOk) h.view.boardSession.end(session); // invalidate before pLater
  };
  h.notices.length = 0;
  await h.view.ioController.trashUnlinkedAttachments([pMissing, pOk, pLater], session);
  assert.deepEqual(h.trashed, [pOk]);
  assert.ok(h.notices.some((msg) => msg.includes("1 个") && msg.includes("2 个")), `expected 1 trashed + 2 skipped (no double count), got: ${JSON.stringify(h.notices)}`);
  console.log("✓ R08 exact trashed/skipped counts without double counting");
}

// BLOCKER-02: open-view unsaved refs, Markdown links/embeds, unsavedRecovery snapshots, last-await race & TFile identity replacement
{
  // 1. Open unsaved board view referencing asset from A
  const hOpen = harness();
  const pOpen = "Boards/a.assets/open-view-ref.png";
  hOpen.contents.set(pOpen, "png");
  await hOpen.view.onLoadFile(hOpen.files.a);
  const sOpen = hOpen.view.boardSession.currentForFile(hOpen.files.a);
  hOpen.view.app.workspace.getLeavesOfType = () => [{
    view: { getLiveAssetRefs: () => [pOpen] }
  }];
  await hOpen.view.ioController.trashUnlinkedAttachments([pOpen], sOpen);
  assert.equal(hOpen.trashed.length, 0, "BLOCKER-02: asset referenced by another open unsaved board view must not be trashed");

  // 2. Markdown resolvedLinks and unresolvedLinks basename
  const hMd = harness();
  const pResolved = "Boards/a.assets/md-resolved.png";
  const pUnresolved = "Boards/a.assets/md-embed.png";
  const pOrphan = "Boards/a.assets/md-orphan.png";
  hMd.contents.set(pResolved, "png");
  hMd.contents.set(pUnresolved, "png");
  hMd.contents.set(pOrphan, "png");
  await hMd.view.onLoadFile(hMd.files.a);
  const sMd = hMd.view.boardSession.currentForFile(hMd.files.a);
  hMd.view.app.metadataCache = {
    resolvedLinks: { "Notes/doc.md": { [pResolved]: 1 } },
    unresolvedLinks: { "Notes/draft.md": { "md-embed.png|400": 1 } }
  };
  await hMd.view.ioController.trashUnlinkedAttachments([pResolved, pUnresolved, pOrphan], sMd);
  assert.deepEqual(hMd.trashed, [pOrphan], "BLOCKER-02: Markdown resolved/unresolved embeds must protect referenced assets");

  // 3. unsavedRecovery snapshot ref (and fail-closed on unparseable snapshot)
  const hRec = harness();
  const pRec = "Boards/a.assets/recovery-ref.png";
  hRec.contents.set(pRec, "png");
  await hRec.view.onLoadFile(hRec.files.a);
  const sRec = hRec.view.boardSession.currentForFile(hRec.files.a);
  const recBoard = JSON.parse(fixture("a"));
  recBoard.elements = [{ id: "rec-img", type: "image", path: pRec, x: 0, y: 0, width: 10, height: 10 }];
  hRec.view.plugin.unsavedRecovery.capture("rec-1", hRec.files.a.path, JSON.stringify(recBoard));
  await hRec.view.ioController.trashUnlinkedAttachments([pRec], sRec);
  assert.equal(hRec.trashed.length, 0, "BLOCKER-02: asset referenced in unsavedRecovery snapshot must not be trashed");

  // 4. Last-await race: sibling board stat changes / open view adds ref DURING final vault.read(file)
  const hRace = harness();
  const pRace = "Boards/a.assets/last-await.png";
  hRace.contents.set(pRace, "png");
  await hRace.view.onLoadFile(hRace.files.a);
  const sRace = hRace.view.boardSession.currentForFile(hRace.files.a);
  let openRefs = [];
  hRace.view.app.workspace.getLeavesOfType = () => [{ view: { getLiveAssetRefs: () => openRefs } }];
  let readCalls = 0;
  const origReadRace = hRace.view.app.vault.read;
  hRace.view.app.vault.read = async (f) => {
    const val = await origReadRace.call(hRace.view.app.vault, f);
    if (f.path === hRace.files.a.path) {
      readCalls += 1;
      if (readCalls === 3) openRefs = [pRace]; // added right inside final await before trash!
    }
    return val;
  };
  await hRace.view.ioController.trashUnlinkedAttachments([pRace], sRace);
  assert.equal(hRace.trashed.length, 0, "BLOCKER-02: reference added inside last await before vault.trash must cancel cleanup");

  // 5. Target TFile replaced (stat.mtime changed) right before vault.trash
  const hStat = harness();
  const pStat = "Boards/a.assets/replaced.png";
  hStat.contents.set(pStat, "png");
  await hStat.view.onLoadFile(hStat.files.a);
  const sStat = hStat.view.boardSession.currentForFile(hStat.files.a);
  const origGetFile = hStat.view.app.vault.getAbstractFileByPath;
  let lookCount = 0;
  hStat.view.app.vault.getAbstractFileByPath = (p) => {
    const entry = origGetFile.call(hStat.view.app.vault, p);
    if (p === pStat && entry) {
      lookCount += 1;
      entry.stat = { mtime: lookCount >= 2 ? 9999 : 1000, size: 100 };
    }
    return entry;
  };
  await hStat.view.ioController.trashUnlinkedAttachments([pStat], sStat);
  assert.equal(hStat.trashed.length, 0, "BLOCKER-02: replaced TFile identity must skip trash");
  console.log("✓ BLOCKER-02 unified attachment guard blocks open-view, Markdown, recovery, last-await race & replaced TFile");
}
