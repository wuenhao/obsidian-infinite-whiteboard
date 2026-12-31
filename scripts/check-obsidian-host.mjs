import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";

// Launch a separate test process/profile. Never connect to the daily instance.
const root = await mkdtemp(join(tmpdir(), "infinite-board-host-test-"));
const vault = join(root, "SyntheticVault");
const profile = join(root, "profile");
const prepared = process.env.OBSIDIAN_PREPARED_TEST_VAULT;
const checkWelcome = process.env.OBSIDIAN_CHECK_WELCOME;
const oldSettings = { activeTool: "pen", eraser: { mode: "stroke", size: 47 }, selectionMode: "rectangle" };
if (prepared) {
  execFileSync(process.execPath, ["scripts/verify-device-vault.mjs", prepared], { stdio: "pipe" });
  await cp(prepared, vault, { recursive: true, errorOnExist: true, force: false });
} else {
  execFileSync(process.execPath, ["scripts/create-test-vault.mjs", vault], { stdio: "pipe" });
  execFileSync(process.execPath, ["scripts/install-dev.mjs", join(vault, ".obsidian/plugins/infinite-board-dev")], { stdio: "pipe" });
}
if (checkWelcome === "upgrade") {
  assert.ok(!prepared, "the upgrade check requires a fresh isolated Vault");
  await writeFile(join(vault, ".obsidian/plugins/infinite-board-dev/data.json"), JSON.stringify(oldSettings), { flag: "wx" });
}
await writeFile(join(vault, ".obsidian/community-plugins.json"), '["infinite-board-dev"]');
console.log(`Isolated test root: ${root}`);
await mkdir(profile);
await writeFile(join(profile, "obsidian.json"), JSON.stringify({ vaults: { foundationtest: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));
const child = spawn(process.env.OBSIDIAN_EXECUTABLE ?? "/Applications/Obsidian.app/Contents/MacOS/Obsidian", [`--remote-debugging-port=0`, `--user-data-dir=${profile}`], { stdio: ["ignore", "pipe", "pipe"] });
let browser;
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Isolated host did not expose a browser endpoint")), 20000);
    const onData = data => { const match = data.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } };
    child.stdout.on("data", onData); child.stderr.on("data", onData);
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("exit", () => { clearTimeout(timer); reject(new Error("Isolated host exited")); });
  });
  browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? await context.waitForEvent("page", { timeout: 15000 });
  await page.waitForLoadState("domcontentloaded");
  await page.waitForFunction(() => typeof app !== "undefined" && app.vault, null, { timeout: 20000 });
  const opened = await page.evaluate(() => app.vault.adapter.getBasePath());
  assert.equal(opened, vault, "refusing to test another Vault");
  await page.waitForFunction(() => app.workspace.layoutReady, null, { timeout: 20000 });
  await page.getByText("信任仓库作者并启用插件", { exact: true }).click();
  await page.waitForFunction(() => app.plugins.plugins["infinite-board-dev"], null, { timeout: 15000 });
  const guideSupported = await page.evaluate(() => !!app.commands.commands["infinite-board-dev:open-welcome-guide"]);
  if (guideSupported) await page.keyboard.press("Escape");
  if (checkWelcome === "1" || checkWelcome === "upgrade") {
    const path = "Infinite Boards/无限白板入门.board";
    if (checkWelcome === "upgrade") {
      // B02: existing users upgrading must NOT trigger silent data.json writes or auto-create guide files on startup.
      await page.waitForTimeout(300);
      const rawAfterBoot = await readFile(join(vault, ".obsidian/plugins/infinite-board-dev/data.json"), "utf8");
      assert.equal(rawAfterBoot, JSON.stringify(oldSettings), "upgrade startup must not rewrite existing data.json");
      assert.equal(await page.evaluate(p => !!app.vault.getAbstractFileByPath(p), path), false, "upgrade startup must not auto-create guide board");
      await page.evaluate(() => app.commands.executeCommandById("infinite-board-dev:open-welcome-guide"));
    }
    await page.waitForFunction(path => !!app.vault.getAbstractFileByPath(path), path, { timeout: 15000 });
    if (checkWelcome === "1") {
      assert.notEqual(await page.evaluate(() => app.workspace.getActiveFile()?.path), path, "automatic creation must leave the active document alone");
    }
    const settings = await page.evaluate(async () => {
      const plugin = app.plugins.plugins["infinite-board-dev"];
      await (plugin.welcomeService?.creatingWelcome ?? plugin.creatingWelcome);
      return plugin.loadData();
    });
    assert.equal(settings.onboarding.welcomeGuideVersion, 7);
    if (checkWelcome === "upgrade") {
      for (const [key, value] of Object.entries(oldSettings)) assert.deepEqual(settings[key], value);
    }
    if (checkWelcome === "1") {
      await page.evaluate(() => app.commands.executeCommandById("infinite-board-dev:open-welcome-guide"));
    }
    await page.waitForFunction(path => app.workspace.getActiveFile()?.path === path && document.querySelector(".infinite-board-canvas"), path);
    const guide = await page.evaluate(async path => {
      const file = app.vault.getAbstractFileByPath(path);
      const raw = await app.vault.read(file);
      const data = JSON.parse(raw);
      return {
        schema: data.schemaVersion,
        ids: data.elements.map(item => item.id),
        imageCount: data.elements.filter(item => item.type === "image").length,
        strokeCount: data.elements.filter(item => item.type === "stroke").length
      };
    }, path);
    assert.equal(guide.schema, 6);
    assert.equal(guide.imageCount, 0);
    assert.ok(guide.strokeCount > 1000);
    assert.equal(guide.ids[0], "guide-cover");
    assert.ok(guide.ids.includes("guide-practice-box"));
    assert.ok(guide.ids.includes("guide-practice-check"));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const guideCanvas = page.locator(".infinite-board-canvas:visible");
    await guideCanvas.screenshot({ path: join(root, "welcome-cover.jpg"), type: "jpeg" });
    await page.evaluate(() => {
      const view = app.workspace.getLeavesOfType("infinite-board-view")[0].view;
      const box = view.data.elements.find(element => element.id === "guide-practice-box");
      const practiceY = box.points[0].y;
      view.data.camera = { x: 20, y: 70 - practiceY, zoom: 1 };
      view.scheduleRender();
    });
    const guideBounds = await guideCanvas.boundingBox();
    await page.mouse.move(guideBounds.x + 370, guideBounds.y + 110);
    await page.mouse.down();
    await page.mouse.move(guideBounds.x + 420, guideBounds.y + 140, { steps: 8 });
    await page.mouse.up();
    const editedRaw = await page.evaluate(async () => {
      const view = app.workspace.getLeavesOfType("infinite-board-view")[0].view;
      await view.saveNow();
      return app.vault.read(view.file);
    });
    assert.equal(JSON.parse(editedRaw).elements.length, guide.ids.length + 1);
    await guideCanvas.screenshot({ path: join(root, "welcome-practice.jpg"), type: "jpeg" });
    const retained = await page.evaluate(async path => {
      const file = app.vault.getAbstractFileByPath(path);
      await app.commands.executeCommandById("infinite-board-dev:open-welcome-guide");
      const plugin = app.plugins.plugins["infinite-board-dev"];
      await (plugin.welcomeService?.openingWelcome ?? plugin.openingWelcome);
      return { raw: await app.vault.read(file), leaves: app.workspace.getLeavesOfType("infinite-board-view").filter(leaf => leaf.view.file === file).length };
    }, path);
    assert.equal(retained.raw, editedRaw);
    assert.equal(retained.leaves, 1);
    console.log(`✓ actual ${checkWelcome === "upgrade" ? "upgrade with existing settings" : "fresh install"} creates the guide without switching tabs, saves a practice stroke and reuses the edited board`);
    await page.evaluate(() => app.workspace.getLeavesOfType("infinite-board-view").forEach(leaf => leaf.detach()));
  } else if (guideSupported) {
    await page.waitForFunction(path => !!app.vault.getAbstractFileByPath(path), "Infinite Boards/无限白板入门.board", { timeout: 15000 });
  }
  await page.evaluate(async () => {
    const leaf = app.workspace.getLeaf("tab");
    await leaf.openFile(app.vault.getAbstractFileByPath("Synthetic.board"));
    window.foundationView = leaf.view;
  });
  const canvas = page.locator(".infinite-board-canvas");
  await canvas.waitFor({ state: "visible" });
  assert.equal(await page.evaluate(() => window.foundationView.canSave), true);
  // Issue #1 host regression (m5): listen BEFORE openFile, cover full 2500ms desktop debounce window AND close/unload
  const browseWriteCheck = await page.evaluate(async () => {
    const v6Path = "Issue1V6BrowseCheck.board";
    const v6Raw = JSON.stringify({
      schemaVersion: 6,
      updatedAt: new Date().toISOString(),
      revision: { documentId: "issue1-v6-check", revisionId: "r0", parentRevisionId: null, ancestors: [], generation: 0 },
      camera: { x: 0, y: 0, zoom: 1 },
      elements: []
    });
    const prevFile = window.foundationView.file;
    const prevLeaf = window.foundationView.leaf;
    const v6File = await app.vault.create(v6Path, v6Raw);
    let modifyEvents = 0;
    const ref = app.vault.on("modify", (f) => {
      if (f && f.path === v6Path) modifyEvents += 1;
    });
    let result = { sourceSchema: 0, modifyEvents: -1, dirty: true, saveSuccessCount: -1, cameraSuppressed: 0 };
    try {
      await prevLeaf.openFile(v6File);
      const v6View = prevLeaf.view;
      v6View.viewport.fitContent();
      v6View.viewport.zoomByStep(1);
      for (let i = 0; i < 4; i += 1) {
        v6View.viewport.onWheel({ preventDefault() {}, clientX: 400, clientY: 300, ctrlKey: i % 2 === 0, metaKey: false, deltaX: 30, deltaY: -35 });
      }
      // Wait past the full 2500ms desktop autosave debounce window
      await new Promise((r) => setTimeout(r, 2800));
      result = {
        sourceSchema: v6View.syncController.sourceSchemaVersion,
        modifyEvents,
        dirty: v6View.dirty,
        saveSuccessCount: v6View.diagnostics.pluginLog.saveSuccessCount,
        cameraSuppressed: v6View.diagnostics.pluginLog.cameraChangesSuppressed
      };
      // Exercise onUnloadFile by switching back to prevFile and verify still 0 modify events
      await prevLeaf.openFile(prevFile);
      window.foundationView = prevLeaf.view;
      await new Promise((r) => setTimeout(r, 200));
      result.modifyEvents = modifyEvents;
      return result;
    } finally {
      app.vault.offref(ref);
      await app.vault.delete(v6File);
    }
  });
  assert.equal(browseWriteCheck.sourceSchema, 6, "Issue #1 host check must run on a schema v6 board");
  assert.equal(browseWriteCheck.modifyEvents, 0, `Issue #1 host check: open+browse+2.8s+close must emit 0 modify events (got ${JSON.stringify(browseWriteCheck)})`);
  assert.equal(browseWriteCheck.dirty, false, "Issue #1 host check: browsing/zooming must keep board clean");
  assert.equal(browseWriteCheck.saveSuccessCount, 0, "Issue #1 host check: open+browse must record 0 real save-ok writes");
  assert.ok(browseWriteCheck.cameraSuppressed >= 5, `Issue #1 host check: camera moves must be counted in diagnostics (got ${JSON.stringify(browseWriteCheck)})`);
  console.log("✓ Issue #1 actual Obsidian host (v6): open + fit + zoom + wheel + 2.8s + close produces 0 vault modify events & 0 save-ok logs");
  const box = await canvas.boundingBox();
  assert.ok(box.width > 100 && box.height > 100);
  await page.mouse.move(box.x + 300, box.y + 220);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 300, { steps: 12 });
  await page.mouse.up();
  const saved = await page.evaluate(async () => {
    const view = window.foundationView; const result = await view.saveNow();
    return { result, count: view.data.elements.length, raw: await app.vault.read(view.file) };
  });
  assert.equal(saved.result, "saved"); assert.equal(saved.count, 3); assert.equal(JSON.parse(saved.raw).elements.length, 3);
  await page.evaluate(async () => { window.foundationView.undo(); await window.foundationView.saveNow(); });
  assert.equal(await page.evaluate(() => window.foundationView.data.elements.length), 2);
  await page.evaluate(async () => { window.foundationView.redo(); await window.foundationView.saveNow(); });
  assert.equal(await page.evaluate(() => window.foundationView.data.elements.length), 3);
  console.log("✓ actual Obsidian loads the development plugin, draws with pointer events, saves and undoes/redoes");

  const selectionPreview = await page.evaluate(() => {
    const view = window.foundationView;
    const original = structuredClone(view.data.elements.find(element => element.type === "image"));
    view.selection.setSelected([original.id]);
    view.duplicateSelection();
    const duplicate = view.data.elements.at(-1);
    // Begin a transient selection transform through the view adapter. Keep the
    // gesture unfinished while the real header action replays history below.
    const start = { x: original.x + original.width / 2, y: original.y + original.height / 2 };
    view.selection.setSelected([original.id]);
    view.selection.start(view.data.elements, [view.data.elements[0]], 77, start, view.data.camera.zoom, false);
    view.updateSelection({ x: start.x + 40, y: start.y + 25 });
    return { original: JSON.parse(JSON.stringify(original)), duplicateId: duplicate.id, previewX: view.data.elements[0].x };
  });
  assert.equal(selectionPreview.previewX, selectionPreview.original.x + 40);
  await page.evaluate(() => document.querySelectorAll(".notice").forEach(el => el.remove()));
  await page.locator('.view-header [aria-label="撤销"]').click();
  const cancelledUndo = await page.evaluate(async () => {
    const view = window.foundationView;
    await view.saveNow();
    return { board: JSON.parse(await app.vault.read(view.file)), active: view.selection.activePointerId };
  });
  assert.deepEqual(cancelledUndo.board.elements.find(element => element.id === selectionPreview.original.id), selectionPreview.original);
  assert.equal(cancelledUndo.board.elements.some(element => element.id === selectionPreview.duplicateId), false);
  assert.equal(cancelledUndo.active, null);
  await page.locator('.view-header [aria-label="重做"]').click();
  assert.equal(await page.evaluate(id => window.foundationView.data.elements.some(element => element.id === id), selectionPreview.duplicateId), true);
  await page.evaluate(() => document.querySelectorAll(".notice").forEach(el => el.remove()));
  await page.locator('.view-header [aria-label="撤销"]').click();
  await page.evaluate(() => window.foundationView.saveNow());
  assert.equal(await page.evaluate(() => window.foundationView.data.elements.length), 3);
  console.log("✓ actual Obsidian header undo restores unfinished image preview before saving; redo replays the intended command");

  await page.evaluate(() => window.foundationView.createCompleteBackup());
  const backup = await page.evaluate(() => app.vault.getFiles().find(file => file.path.startsWith("Infinite Board Backups/") && file.name === "manifest.json")?.parent.path);
  assert.ok(backup);
  await page.evaluate(() => app.commands.executeCommandById("infinite-board-dev:restore-board-backup"));
  await page.getByRole("textbox", { name: "备份文件夹路径" }).fill(backup);
  await page.getByRole("button", { name: "验证并恢复" }).click();
  await page.waitForFunction(() => app.vault.getFiles().some(file => file.path.startsWith("Infinite Board Restores/") && file.extension === "board"));
  const restored = await page.evaluate(async () => {
    const file = app.vault.getFiles().find(file => file.path.startsWith("Infinite Board Restores/") && file.extension === "board");
    const board = JSON.parse(await app.vault.read(file));
    return { count: board.elements.length, imagePresent: !!app.vault.getAbstractFileByPath(board.elements.find(element => element.type === "image").path) };
  });
  assert.equal(restored.count, 3); assert.equal(restored.imagePresent, true);
  console.log("✓ actual backup and restore commands verify and recreate a separate document with attachments");

  const legacy = await readFile("tests/fixtures/formats/v4.board", "utf8");
  await page.evaluate(async raw => {
    const file = await app.vault.create("Legacy.board", raw);
    await window.foundationView.leaf.openFile(file);
    window.foundationView = app.workspace.activeLeaf.view;
    window.foundationView.data.camera.x += 7; window.foundationView.markDirty();
    await window.foundationView.saveNow();
  }, legacy);
  const migrated = await page.evaluate(async () => ({
    schema: JSON.parse(await app.vault.read(app.vault.getAbstractFileByPath("Legacy.board"))).schemaVersion,
    backups: await Promise.all(app.vault.getFiles().filter(file => file.path.startsWith("Legacy.board.backups/")).map(file => app.vault.read(file)))
  }));
  assert.equal(migrated.schema, 6); assert.ok(migrated.backups.includes(legacy));
  console.log("✓ actual Vault migration creates a verified original-byte backup before schema-v6 writeback");

  const conflict = await page.evaluate(async () => {
    const view = window.foundationView;
    view.data.camera.x = 123; view.markDirty();
    const external = JSON.parse(await app.vault.read(view.file)); external.camera.x = 999;
    external.revision.revisionId = "external-host-test"; external.revision.ancestors = [view.data.revision.revisionId];
    const raw = JSON.stringify(external); await app.vault.modify(view.file, raw);
    await view.checkExternalModify(view.file, view.boardSession.currentForFile(view.file));
    const before = JSON.stringify(view.data); view.deleteSelection(); await view.saveNow();
    return { protected: !view.canSave, source: await app.vault.read(view.file), external: raw, unchanged: before === JSON.stringify(view.data), copy: view.conflictRecovery.currentPath };
  });
  assert.equal(conflict.protected, true); assert.equal(conflict.source, conflict.external); assert.equal(conflict.unchanged, true); assert.ok(conflict.copy);
  console.log("✓ actual file-change conflict preserves external bytes and exposes the local recovery copy");

  const closeFailure = await page.evaluate(async () => {
    const view = window.foundationView;
    await view.leaf.openFile(app.vault.getAbstractFileByPath("Synthetic.board"));
    window.foundationView = view.leaf.view;
    const active = window.foundationView;
    active.data.camera.x = 654; active.markDirty();
    const process = app.vault.process, create = app.vault.create;
    app.vault.process = async () => { throw new Error("injected primary storage failure"); };
    app.vault.create = async () => { throw new Error("injected recovery storage failure"); };
    let rejected = false;
    try { await active.leaf.openFile(app.vault.getAbstractFileByPath("Legacy.board")); }
    catch { rejected = true; }
    finally { app.vault.process = process; app.vault.create = create; }
    return { rejected, retained: active.data.camera.x === 654, source: active.file?.path, leafSource: active.leaf.view.file?.path };
  });
  console.log(`Actual close-failure behavior: ${JSON.stringify(closeFailure)}`);
  assert.ok(closeFailure.retained && closeFailure.source === "Synthetic.board" && closeFailure.leafSource === "Synthetic.board", "host must not silently discard an unsafe unload");
  await page.evaluate(() => window.foundationView.saveNow());
  console.log("✓ actual failed close keeps the original view and unsaved content, then permits retry");
  const diagnostics = await context.newCDPSession(page);
  await diagnostics.send("HeapProfiler.collectGarbage");
  const domBefore = await diagnostics.send("Memory.getDOMCounters");
  await page.evaluate(async () => {
    const leaf = window.foundationView.leaf;
    for (let index = 0; index < 30; index++) {
      await leaf.openFile(app.vault.getAbstractFileByPath(index % 2 ? "Synthetic.board" : "Legacy.board"));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    window.foundationView = leaf.view;
  });
  await diagnostics.send("HeapProfiler.collectGarbage");
  const domAfter = await diagnostics.send("Memory.getDOMCounters");
  console.log(`Actual thirty-switch DOM counters: ${JSON.stringify({ before: domBefore, after: domAfter })}`);
  assert.ok(domAfter.nodes < domBefore.nodes + 1000, "repeated file switches must not retain a full new UI tree per session");
  assert.ok(domAfter.jsEventListeners < domBefore.jsEventListeners + 150, "repeated file switches must not accumulate session listeners");
  await diagnostics.detach();
  console.log("✓ actual repeated board switching releases old UI trees and event listeners after GC");
  {
    const embedBoardPath = "EmbedTarget.board";
    const embedMdPath = "EmbedPreviewCheck.md";
    const canvasPath = "CanvasEmbedCheck.canvas";
    await page.evaluate(async ({ mdPath, boardPath }) => {
      const existingMd = app.vault.getAbstractFileByPath(mdPath);
      if (existingMd) await app.vault.delete(existingMd);
      const existingBoard = app.vault.getAbstractFileByPath(boardPath);
      if (existingBoard) await app.vault.delete(existingBoard);
      const srcRaw = await app.vault.read(app.vault.getAbstractFileByPath("Synthetic.board"));
      const srcBoard = JSON.parse(srcRaw);
      srcBoard.revision = {
        documentId: "embed-target-doc",
        revisionId: "embed-target-rev-0",
        parentRevisionId: null,
        ancestors: [],
        generation: 0
      };
      await app.vault.create(boardPath, JSON.stringify(srcBoard));
      const mdFile = await app.vault.create(mdPath, "![[EmbedTarget.board]]\n\n[[EmbedTarget.board]]\n");
      const leaf = app.workspace.getLeaf("tab");
      await leaf.openFile(mdFile, { state: { mode: "source", source: false } });
      window.embedCheckLeaf = leaf;
    }, { mdPath: embedMdPath, boardPath: embedBoardPath });

    await page.waitForSelector(".infinite-board-embed-host .infinite-board-embed-card canvas.infinite-board-embed-canvas", { timeout: 10000 });
    await page.waitForFunction(() => {
      const cards = document.querySelectorAll(".infinite-board-embed-host .infinite-board-embed-card");
      if (cards.length !== 1) return false;
      const meta = cards[0].querySelector(".infinite-board-embed-meta")?.textContent ?? "";
      return meta && !meta.includes("加载") && !meta.toLowerCase().includes("loading");
    }, null, { timeout: 10000 });
    const livePreview = await page.evaluate(() => {
      const cards = document.querySelectorAll(".infinite-board-embed-host .infinite-board-embed-card");
      const card = cards[0];
      const canvas = card.querySelector("canvas.infinite-board-embed-canvas");
      const ctx = canvas.getContext("2d");
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonZeroAlpha = 0;
      let minLuma = 255;
      let maxLuma = 0;
      for (let i = 0; i < pixels.length; i += 64) {
        const a = pixels[i + 3];
        if (a > 0) nonZeroAlpha += 1;
        const luma = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
      return {
        cardCount: cards.length,
        width: canvas.width,
        height: canvas.height,
        nonZeroAlpha,
        lumaSpread: maxLuma - minLuma,
        title: card.querySelector(".infinite-board-embed-title")?.textContent ?? ""
      };
    });
    assert.equal(livePreview.cardCount, 1, "Live Preview must render exactly 1 .board embed card");
    assert.ok(livePreview.width > 0 && livePreview.height > 0, "Live Preview canvas must have dimensions");
    assert.ok(livePreview.nonZeroAlpha > 0 && livePreview.lumaSpread > 0, `Live Preview canvas must contain non-blank pixels: ${JSON.stringify(livePreview)}`);
    assert.ok(livePreview.title.includes("EmbedTarget"), `Live Preview title must include EmbedTarget (got ${livePreview.title})`);
    console.log(`✓ actual Obsidian Live Preview renders ![[EmbedTarget.board]] (${livePreview.width}x${livePreview.height}, lumaSpread=${livePreview.lumaSpread})`);

    await page.evaluate(async () => {
      const leaf = window.embedCheckLeaf;
      await leaf.setViewState({ ...leaf.getViewState(), state: { ...leaf.getViewState().state, mode: "preview" } });
    });
    await page.waitForSelector(".markdown-preview-view .infinite-board-embed-host .infinite-board-embed-card canvas.infinite-board-embed-canvas", { timeout: 10000 });
    await page.waitForFunction(() => {
      const cards = document.querySelectorAll(".markdown-preview-view .infinite-board-embed-host .infinite-board-embed-card");
      if (cards.length !== 1) return false;
      const meta = cards[0].querySelector(".infinite-board-embed-meta")?.textContent ?? "";
      return meta && !meta.includes("加载") && !meta.toLowerCase().includes("loading");
    }, null, { timeout: 10000 });
    const readingView = await page.evaluate(() => {
      const cards = document.querySelectorAll(".markdown-preview-view .infinite-board-embed-host .infinite-board-embed-card");
      const canvas = cards[0].querySelector("canvas.infinite-board-embed-canvas");
      const meta = cards[0].querySelector(".infinite-board-embed-meta")?.textContent ?? "";
      const ctx = canvas.getContext("2d");
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonZeroAlpha = 0;
      let minLuma = 255;
      let maxLuma = 0;
      for (let i = 0; i < pixels.length; i += 64) {
        if (pixels[i + 3] > 0) nonZeroAlpha += 1;
        const luma = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
      return { cardCount: cards.length, width: canvas.width, height: canvas.height, meta, nonZeroAlpha, lumaSpread: maxLuma - minLuma };
    });
    assert.equal(readingView.cardCount, 1, "Reading View must render exactly 1 .board embed card");
    assert.ok(readingView.width > 10 && readingView.height > 10, `Reading View canvas must exceed 1x1 error canvas (got ${readingView.width}x${readingView.height})`);
    assert.ok(readingView.nonZeroAlpha > 0 && readingView.lumaSpread > 0, `Reading View canvas must contain non-blank pixels: ${JSON.stringify(readingView)}`);
    assert.ok(!/无法预览|Preview unavailable|无法加载|Unable to load|失败/.test(readingView.meta), `Reading View meta must not report an error (got ${readingView.meta})`);
    console.log(`✓ actual Obsidian Reading View renders ![[EmbedTarget.board]] (${readingView.width}x${readingView.height}, lumaSpread=${readingView.lumaSpread})`);

    // Host check 1: live modify refresh updates the open embedded board card automatically
    const liveRefresh = await page.evaluate(async (boardPath) => {
      const metaEl = document.querySelector(".markdown-preview-view .infinite-board-embed-meta");
      const beforeMeta = metaEl?.textContent ?? "";
      const file = app.vault.getAbstractFileByPath(boardPath);
      const origRaw = await app.vault.read(file);
      const parsed = JSON.parse(origRaw);
      const now = new Date().toISOString();
      parsed.elements.push({
        id: "embed-live-refresh-stroke",
        type: "stroke",
        tool: "pen",
        color: "#007aff",
        size: 4,
        opacity: 1,
        createdAt: now,
        updatedAt: now,
        brush: { kind: "pen", color: "#007aff", size: 4, opacity: 1, pressure: "off" },
        points: [{ x: 40, y: 40, pressure: 0.5, time: 0 }, { x: 120, y: 80, pressure: 0.5, time: 16 }]
      });
      await app.vault.modify(file, JSON.stringify(parsed));
      return { beforeMeta, origRaw };
    }, embedBoardPath);
    await page.waitForFunction(
      (prev) => {
        const meta = document.querySelector(".markdown-preview-view .infinite-board-embed-meta")?.textContent ?? "";
        return meta && meta !== prev && !meta.includes("加载") && !meta.toLowerCase().includes("loading");
      },
      liveRefresh.beforeMeta,
      { timeout: 10000 }
    );
    const updatedMeta = await page.evaluate(() => document.querySelector(".markdown-preview-view .infinite-board-embed-meta")?.textContent ?? "");
    assert.ok(/(?:^|\D)3\s*(?:笔迹|strokes?)/.test(updatedMeta) && !/无法预览|Preview unavailable|无法加载|Unable to load|失败/.test(updatedMeta), `Live refresh must reflect 3 strokes without error (got ${updatedMeta})`);
    await page.evaluate(async ({ boardPath, raw }) => {
      await app.vault.modify(app.vault.getAbstractFileByPath(boardPath), raw);
    }, { boardPath: embedBoardPath, raw: liveRefresh.origRaw });
    await page.waitForFunction(
      (prev) => (document.querySelector(".markdown-preview-view .infinite-board-embed-meta")?.textContent ?? "") === prev,
      liveRefresh.beforeMeta,
      { timeout: 10000 }
    );
    console.log(`✓ embedded .board card refreshes live on save (${liveRefresh.beforeMeta} -> ${updatedMeta} -> restored)`);

    // Host check 2: Page Preview (hover preview) renders ![[EmbedTarget.board]] inside popover
    const hoverInfo = await page.evaluate(({ mdPath, boardPath }) => {
      const linkEl = document.querySelector(".markdown-preview-view a.internal-link");
      if (!linkEl) return { found: false };
      app.workspace.trigger("hover-link", {
        event: new MouseEvent("mouseover", { bubbles: true, cancelable: true }),
        source: "preview",
        hoverParent: window.embedCheckLeaf.view,
        targetEl: linkEl,
        linktext: boardPath,
        sourcePath: mdPath
      });
      return { found: true };
    }, { mdPath: embedMdPath, boardPath: embedBoardPath });
    assert.equal(hoverInfo.found, true, "Reading View must expose internal link for hover preview");
    await page.waitForFunction(() => {
      const c = document.querySelector(".popover.hover-popover .infinite-board-embed-card canvas.infinite-board-embed-canvas");
      const meta = document.querySelector(".popover.hover-popover .infinite-board-embed-meta")?.textContent ?? "";
      return Boolean(c && c.width > 10 && c.height > 10 && meta && !meta.includes("加载") && !meta.toLowerCase().includes("loading"));
    }, null, { timeout: 10000 });
    const hoverCanvas = await page.evaluate(() => {
      const c = document.querySelector(".popover.hover-popover .infinite-board-embed-card canvas.infinite-board-embed-canvas");
      return { width: c?.width ?? 0, height: c?.height ?? 0 };
    });
    assert.ok(hoverCanvas.width > 0 && hoverCanvas.height > 0, "Hover preview popover must render a non-empty canvas");
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.querySelectorAll(".popover.hover-popover").forEach((el) => el.remove()));
    console.log(`✓ Obsidian Page Preview hover popover renders EmbedTarget.board (${hoverCanvas.width}x${hoverCanvas.height})`);

    await page.locator(".markdown-preview-view .infinite-board-embed-open").click();
    await page.waitForFunction((boardPath) =>
      app.workspace.getLeavesOfType("infinite-board-view").some((leaf) => leaf.view.file?.path === boardPath),
      embedBoardPath,
      { timeout: 10000 }
    );
    console.log("✓ clicking Open on the embedded board card opens EmbedTarget.board in InfiniteBoardView");

    await page.evaluate(async (mdPath) => {
      const embedLeaf = window.embedCheckLeaf;
      if (embedLeaf) embedLeaf.detach();
      for (const leaf of app.workspace.getLeavesOfType("infinite-board-view")) {
        if (leaf !== window.foundationView?.leaf) leaf.detach();
      }
      const mdFile = app.vault.getAbstractFileByPath(mdPath);
      if (mdFile) await app.vault.delete(mdFile);
      delete window.embedCheckLeaf;
    }, embedMdPath);

    // Host check 3: Obsidian Canvas file node referencing EmbedTarget.board renders cleanly
    await page.evaluate(async ({ cPath, boardPath }) => {
      const existing = app.vault.getAbstractFileByPath(cPath);
      if (existing) await app.vault.delete(existing);
      const doc = {
        nodes: [{ id: "board-node-1", type: "file", file: boardPath, x: 0, y: 0, width: 640, height: 360 }],
        edges: []
      };
      const cFile = await app.vault.create(cPath, JSON.stringify(doc, null, 2));
      const leaf = app.workspace.getLeaf("tab");
      await leaf.openFile(cFile);
      window.canvasCheckLeaf = leaf;
    }, { cPath: canvasPath, boardPath: embedBoardPath });
    await page.waitForSelector(".canvas-node .infinite-board-canvas, .canvas-node .infinite-board-embed-card canvas.infinite-board-embed-canvas", { timeout: 10000 });
    const canvasNodeInfo = await page.evaluate(() => {
      const el = document.querySelector(".canvas-node .infinite-board-embed-card canvas.infinite-board-embed-canvas, .canvas-node .infinite-board-canvas");
      const ctx = el?.getContext?.("2d");
      let nonZeroAlpha = 0;
      let minLuma = 255;
      let maxLuma = 0;
      if (ctx && el.width > 0 && el.height > 0) {
        const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
        for (let i = 0; i < pixels.length; i += 64) {
          if (pixels[i + 3] > 0) nonZeroAlpha += 1;
          const luma = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
          if (luma < minLuma) minLuma = luma;
          if (luma > maxLuma) maxLuma = luma;
        }
      }
      return { tag: el?.tagName ?? "", width: el?.width ?? 0, height: el?.height ?? 0, cls: el?.className ?? "", nonZeroAlpha, lumaSpread: maxLuma - minLuma };
    });
    assert.ok(canvasNodeInfo.width > 10 && canvasNodeInfo.height > 10, `Canvas board node must exceed 1x1 error canvas: ${JSON.stringify(canvasNodeInfo)}`);
    assert.ok(canvasNodeInfo.nonZeroAlpha > 0 && canvasNodeInfo.lumaSpread > 0, `Canvas board node must contain non-blank pixels: ${JSON.stringify(canvasNodeInfo)}`);
    console.log(`✓ Obsidian Canvas node renders EmbedTarget.board (${canvasNodeInfo.cls} ${canvasNodeInfo.width}x${canvasNodeInfo.height}, lumaSpread=${canvasNodeInfo.lumaSpread})`);
    await page.evaluate(async ({ cPath, boardPath }) => {
      window.canvasCheckLeaf?.detach();
      delete window.canvasCheckLeaf;
      const cFile = app.vault.getAbstractFileByPath(cPath);
      if (cFile) await app.vault.delete(cFile);
      const bFile = app.vault.getAbstractFileByPath(boardPath);
      if (bFile) await app.vault.delete(bFile);
    }, { cPath: canvasPath, boardPath: embedBoardPath });
  }
  if (prepared) {
    await page.evaluate(async () => {
      const leaf = window.foundationView.leaf;
      await leaf.openFile(app.vault.getAbstractFileByPath("Large - 1500 strokes 100000 points 20 images.board"));
      window.foundationView = leaf.view;
      (window.foundationView.fitContent?.() ?? window.foundationView.viewport?.fitContent?.());
    });
    await page.waitForFunction(() => {
      const view = window.foundationView;
      return view.data.elements.filter(element => element.type === "image").every(element => {
        const image = view.boardAssets.get(element.path);
        return image?.naturalWidth === 3000 && image.naturalHeight === 2000;
      });
    }, null, { timeout: 30000 });
    const large = await page.evaluate(async () => {
      const view = window.foundationView;
      await view.saveNow(); view.sceneRenderer.resetMetrics();
      for (let frame = 0; frame < 60; frame++) await new Promise(resolve => requestAnimationFrame(() => { view.render(); resolve(); }));
      const result = { elements: view.data.elements.length, points: view.data.elements.reduce((sum, element) => sum + (element.type === "stroke" ? element.points.length : 0), 0), images: view.boardAssets.cacheStats, render: view.sceneRenderer.metricsSnapshot() };
      await view.leaf.openFile(app.vault.getAbstractFileByPath("Synthetic.board"));
      window.foundationView = view.leaf.view;
      result.afterRelease = view.boardAssets.cacheStats;
      return result;
    });
    assert.equal(large.elements, 1520); assert.equal(large.points, 100000);
    assert.equal(large.images.visibleEntries, 20); assert.equal(large.images.estimatedBytes, 480000000);
    assert.ok(large.render.sceneCacheHits >= 59);
    assert.ok(large.afterRelease.estimatedBytes < large.images.estimatedBytes);
    console.log(`Actual synthetic large-board desktop result: ${JSON.stringify(large)}`);
    console.log("✓ actual desktop Vault loads all full-resolution resources, reuses static frames and releases large-board decoded cache on switch");
  }
  {
    const beforeRecoveryFiles = await page.evaluate(() =>
      app.vault.getFiles().filter(file => file.path.includes("会话恢复")).map(file => file.path)
    );
    const detached = await page.evaluate(async () => {
      const view = window.foundationView;
      const targetSessionId = String(view.boardSession.currentForFile(view.file).id);
      const targetWriterId = view.recoveryOwnerId;
      const coord = app.plugins.plugins["infinite-board-dev"].recoveryCoordinator;
      view.data.camera.x = 876; view.markDirty();
      const targetSeq = view.syncController.revision;
      // CR49: seed a stale historical snapshot with the SAME path and SAME sequence from another session.
      const decoyRaw = JSON.stringify({ ...view.data, camera: { x: 111, y: 0, zoom: 1 } });
      await coord.captureImmediate({
        writerId: "decoy-writer", sessionId: targetSessionId, sourcePath: "Synthetic.board",
        documentId: view.data.revision.documentId, baseRevisionId: view.data.revision.revisionId,
        editRevision: targetSeq, sourceSchemaVersion: 6, reason: "save-failed", raw: decoyRaw
      });
      const originalProcess = app.vault.process, originalCreate = app.vault.create;
      app.vault.process = async () => { throw new Error("forced close primary failure"); };
      app.vault.create = async () => { throw new Error("forced close recovery failure"); };
      let finished;
      const closed = new Promise(resolve => { finished = resolve; });
      const unload = view.onUnloadFile.bind(view);
      view.onUnloadFile = async file => { try { return await unload(file); } finally { finished(); } };
      try {
        view.leaf.detach();
        await closed;
        const pending = await coord.listPendingMetadata();
        const targetMeta = pending.find(m => m.sourcePath === "Synthetic.board" && m.writerId === targetWriterId && m.sessionId === targetSessionId);
        return {
          targetSnapshotId: targetMeta?.snapshotId ?? "",
          targetSessionId,
          targetSeq,
          attached: !!view.containerEl.isConnected,
          content: view.data.camera.x,
          file: view.file?.path,
          memoryRecoveryCount: view.plugin.unsavedRecovery?.size ?? 0
        };
      } finally { app.vault.process = originalProcess; app.vault.create = originalCreate; }
    });
    console.log(`Actual forced-tab-close behavior: ${JSON.stringify(detached)}`);
    assert.ok(
      detached.attached || detached.memoryRecoveryCount > 0 || Boolean(detached.targetSnapshotId),
      "forced tab close must retain an attached view, emergency memory snapshot, or persisted recovery snapshot"
    );
    assert.ok(detached.targetSnapshotId, "CR49: must capture exact target snapshotId for active writer+session");
    await page.evaluate(() => app.commands.executeCommandById("infinite-board-dev:recover-unsaved-session"));
    const exactSelector = `.infinite-board-recovery-row[data-recovery-snapshot-id="${detached.targetSnapshotId}"]`;
    await page.waitForSelector(exactSelector);
    await page.locator(exactSelector).getByRole("button", { name: "另存恢复副本", exact: true }).click();
    await page.waitForFunction(
      ({ prevPaths, targetId }) => {
        const prevSet = new Set(prevPaths);
        const fileCreated = app.vault.getFiles().some(file => file.path.includes("会话恢复") && !prevSet.has(file.path));
        const rowGone = !document.querySelector(`.infinite-board-recovery-row[data-recovery-snapshot-id="${targetId}"]`);
        return fileCreated && rowGone && app.plugins.plugins["infinite-board-dev"].unsavedRecovery.size === 0;
      },
      { prevPaths: beforeRecoveryFiles, targetId: detached.targetSnapshotId },
      { timeout: 10000 }
    );
    const recovered = await page.evaluate(async (prevPaths) => {
      const prevSet = new Set(prevPaths);
      const createdFiles = app.vault.getFiles().filter(file => file.path.includes("会话恢复") && !prevSet.has(file.path));
      if (createdFiles.length !== 1) return { count: createdFiles.length, x: null };
      return { count: 1, x: JSON.parse(await app.vault.read(createdFiles[0])).camera.x };
    }, beforeRecoveryFiles);
    assert.equal(recovered.count, 1, "CR49: exactly one new recovery file must be created");
    assert.equal(recovered.x, 876, "CR49: must recover the exact target snapshotId (876), never the same-path same-sessionId decoy (111)");
    console.log("✓ forced tab closure retains an actionable plugin-session snapshot and CR49 exact snapshotId selection saves it");
  }
  // Host check 4: 2-cycle plugin disable -> re-enable hot-reload safety (no duplicate ribbons/commands/embed leaks)
  {
    const hotReloadErrors = [];
    const onPageError = (err) => hotReloadErrors.push(err?.stack ? String(err.stack) : String(err));
    page.on("pageerror", onPageError);
    try {
      const countRibbons = () =>
        document.querySelectorAll('.side-dock-ribbon-action[aria-label="新建无限画布"], .side-dock-ribbon-action[aria-label="New Infinite Board"]').length;
      for (let cycle = 1; cycle <= 2; cycle += 1) {
        const disabled = await page.evaluate(async (ribbonFnSrc) => {
          const getRibbons = eval(`(${ribbonFnSrc})`);
          await app.plugins.disablePlugin("infinite-board-dev");
          return {
            hasPlugin: Boolean(app.plugins.plugins["infinite-board-dev"]),
            hasEmbed: Boolean(app.embedRegistry?.embedByExtension?.board),
            hasCmd: Boolean(app.commands.commands["infinite-board-dev:open-welcome-guide"]),
            ribbons: getRibbons()
          };
        }, countRibbons.toString());
        assert.deepEqual(disabled, { hasPlugin: false, hasEmbed: false, hasCmd: false, ribbons: 0 }, `Hot-reload cycle ${cycle} disable must leave zero plugin/embed/command/ribbon residue`);

        const enabled = await page.evaluate(async (ribbonFnSrc) => {
          const getRibbons = eval(`(${ribbonFnSrc})`);
          await app.plugins.enablePlugin("infinite-board-dev");
          return {
            hasPlugin: Boolean(app.plugins.plugins["infinite-board-dev"]),
            embedType: typeof app.embedRegistry?.embedByExtension?.board,
            hasCmd: Boolean(app.commands.commands["infinite-board-dev:open-welcome-guide"]),
            ribbons: getRibbons()
          };
        }, countRibbons.toString());
        assert.deepEqual(enabled, { hasPlugin: true, embedType: "function", hasCmd: true, ribbons: 1 }, `Hot-reload cycle ${cycle} enable must restore exactly 1 plugin/embed/command/ribbon`);
      }
      await page.evaluate(async () => {
        const leaf = app.workspace.getLeaf("tab");
        await leaf.openFile(app.vault.getAbstractFileByPath("Synthetic.board"));
        window.hotReloadLeaf = leaf;
      });
      await page.waitForFunction(() => {
        const el = window.hotReloadLeaf?.view?.containerEl?.querySelector(".infinite-board-canvas");
        return Boolean(el && el.width > 10 && el.height > 10);
      }, null, { timeout: 10000 });
      await page.evaluate(async () => {
        window.hotReloadLeaf?.detach();
        delete window.hotReloadLeaf;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
      assert.equal(hotReloadErrors.length, 0, `Hot-reload must emit 0 uncaught page errors: ${hotReloadErrors.join("; ")}`);
      console.log("✓ 2-cycle plugin disable/re-enable hot-reload leaves zero duplicate commands, ribbons or embed leaks");
    } finally {
      page.off("pageerror", onPageError);
    }
  }
  console.log(JSON.stringify({ isolatedProfile: profile, vault, url: page.url(), title: await page.title(), text: (await page.locator("body").innerText()).slice(0, 1000) }, null, 2));
} finally {
  if (browser) await browser.close();
  if (child.exitCode === null) child.kill("SIGTERM");
  console.log(`Isolated host evidence directory: ${root}`);
}
