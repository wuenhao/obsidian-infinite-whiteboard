import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cloneBoard, emptyBoard, makeId, parseBoard, parseBoardWithSourceVersion } from "../src/model/board";
import { deepClone } from "../src/model/clone";
import { clampEditorAndDoneToVisualViewport } from "../src/ui/editor-viewport-geometry";
import { repairDamagedBoard } from "../src/model/board-repair";
import { recognizeHoldShape } from "../src/tools/hold-to-shape";
import { arrangeElementsInGrid } from "../src/selection/grid-arrange";
import { adjustSelectedFontOrWidth, recolorSelectedStrokes, scaleSelectedStrokesSize, setSelectedFontSize, stepSelectedFontSize } from "../src/selection/stroke-style";
import { expandIdsWithGroups, groupElementIds, hasGroupInSelection, pruneBoardGroups, ungroupElementIds } from "../src/selection/group-store";
import { buildExportTargetPath, buildSinglePagePdfFromJpeg, DEFAULT_EXPORT_FOLDER, MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS_DESKTOP, MAX_EXPORT_PIXELS_MOBILE, normalizeExportFolderPath, planExportDimensions } from "../src/export/board-exporter";
import { drawPaperBackground, nextPaperPattern, PAPER_TONES } from "../src/rendering/paper-background";
import { normalizeLocaleTag, resolveLocale, setActiveLanguage, t } from "../src/i18n";
import { ZH } from "../src/i18n/zh";
import { EN } from "../src/i18n/en";
import { SCHEMA_VERSION } from "../src/model/types";
import { mergeSettings } from "../src/plugin/settings";
import { appendFoldedCapsules } from "../src/rendering/folded-capsules";
import { isPaperStroke, versionStrokeId } from "../src/rendering/ink-version";
import { PaperStrokePath, buildCalligraphyGeometry, computeCalligraphyRadii, geometryToPaths, resampleCentripetal } from "../src/rendering/ink-engine";
import { getFoldedCapsuleGeometry, pressureOutline, pressureScale, resampleCenterline, smoothCenterline, stabilizePressure } from "../src/rendering/stroke-geometry";
import { ActiveStrokeCache, LiveStrokeBounds, outlineToPath } from "../src/rendering/active-stroke-cache";
import { resolveBrushForStroke } from "../src/rendering/canvas-painter";
import { applyIncrementalIndexAndCacheDiff, buildSnappedStroke, eraseStrokeSamplesBatch, HoldToShapeScheduler } from "../src/tools/board-edit-helpers";
import { strokeCompositeOperation } from "../src/rendering/stroke-paint";
import { appendLaserPoint, createLaserStroke, isLaserExpired, laserAlpha } from "../src/tools/laser-state";
import { SnapshotHistory } from "../src/history/snapshot-history";
import { Command, CommandHistory } from "../src/history/command-history";
import { BoardHistory, HISTORY_MEMORY_BUDGET_BYTES } from "../src/history/board-history";
import { isExternalContent, serializeBoard, serializeBoardUncached } from "../src/persistence/serialization";
import { boundsIntersect, boxBottomRotationHandlePoint, boxHandlePoints, boxLocalToWorld, computeOrthogonalConnectorPoints, elementBounds, elementIntersectsBounds, elementIntersectsLasso, hitTestElement, imageCropHandlePoints, imageRotationHandlePoint, lineEndpoints, orthogonalConnectorPolylines, resizeBoxFromHandle, resizeImageFromHandle, scaleElementFromAnchor, supportsQuickAddHandles, syncConnectedShapes, syncConnectorGeometry, translateElement, updateLineEndpoint } from "../src/selection/geometry";
import { computeAlignmentGuides } from "../src/selection/alignment-guides";
import { createConnectorElement, createShapeElement, flipConnectorDirection, planQuickAdd } from "../src/selection/flowchart";
import { BoardImage, BoardNoteCard, BoardShape, BoardText, Point, Stroke } from "../src/model/types";
import { alignElements, cropImage, cropImageFromHandle, distributeElements, reorderElements, resetImageCrop, rotateBoxFromBottomHandle, rotateBoxToPoint, rotateImage, rotateImageToPoint, snapRotationAngle } from "../src/selection/operations";
import { handleBoardKeyDown } from "../src/view/board-keyboard-shortcuts";
import { buildNoteExcerpt } from "../src/assets/note-excerpt";
import { measureTextElementRequiredHeight } from "../src/rendering/element-painter";
import { findStylusTouch, isStylusOnlyTouchList, isStylusPointer, shouldRecoverMissingStylus, shouldRecoverPenPointerMove, shouldStartStylusTouchFallback, usesCanvasPointerCapture, usesNativeStylusTouch } from "../src/platform/stylus";
import { IosViewportResyncController, resetAncestorScrollOffsets } from "../src/platform/ios-viewport-resync";
import { SelectionController } from "../src/selection/controller";
import { DeleteElementsCommand, InsertElementsCommand, ReorderElementsCommand, UpdateBoardGroupsCommand, UpdateElementsCommand } from "../src/history/element-commands";
import { BoardEditCoordinator } from "../src/history/edit-coordinator";
import { ElementSpatialIndex } from "../src/rendering/spatial-index";
import { LaserController } from "../src/tools/laser-controller";
import { planToolTransition, ToolController, ToolControllerRegistry } from "../src/tools/registry";
import { eraseStrokeAt, eraseWholeStrokeAt, sampleEraserPath } from "../src/tools/stroke-eraser";
import { InputFlightRecorder } from "../src/platform/input-flight-recorder";
import { classifyDiagnosticError, formatShareableIssueReport, PluginDiagnosticsLog, redactDiagnosticText, sanitizePersistedIssues } from "../src/platform/plugin-diagnostics-log";
import { isDomElement, isDomNode, isHtmlButton } from "../src/platform/dom-guards";
import { SettingsWriteQueue } from "../src/plugin/settings-write-queue";
import { BUILD_FINGERPRINT, RUNTIME_VERSION, runtimeMatchesManifest } from "../src/platform/runtime-integrity";
import { InputToolMetrics } from "../src/platform/input-tool-metrics";
import { canReuseSceneCache, sceneCacheKey } from "../src/rendering/scene-cache";
import { SceneCache } from "../src/rendering/scene-cache";
import { RenderMetrics } from "../src/rendering/render-metrics";
import { SceneRenderer } from "../src/rendering/scene-renderer";
import { BoardSaveState } from "../src/persistence/save-state";
import { ConflictRecoveryState } from "../src/persistence/conflict-recovery";
import { BoardSaveFlights, BoardSession } from "../src/persistence/board-session";
import { externalBoardUpdateDecision } from "../src/persistence/external-update";
import { acceptsFileTransfer, acceptsImageTransfer, extensionForImageMime, imageFilesFromTransfer, ImageAssetCache, looksLikeImage, readImageUrlDimensions, referencesImagePath, unreferencedImagePaths } from "../src/assets/image-assets";
import { ImageImportService } from "../src/assets/image-import-service";
import { ImageImportTask } from "../src/assets/image-import-task";
import { BoardAssetCoordinator } from "../src/assets/board-asset-coordinator";
import { boardHealthSnapshot } from "../src/assets/board-health";
import { persistedCameraResizeDelta } from "../src/platform/canvas-resize";
import { diagnosticCounterSnapshot } from "../src/platform/diagnostic-snapshot";
import { normalizedBoardName } from "../src/model/board-file-name";
import { advanceBoardRevision, compareBoardRevisions, createBoardRevision } from "../src/model/revision";
import { supportsPhoneFingerDrawing } from "../src/ui/touch-controls";
import { bindPhoneToolbarSwipe, PhoneRailSwipe } from "../src/ui/phone-rail-swipe";
import { pasteMenuPointFromClient, pasteMenuPosition, useSystemPasteTarget } from "../src/ui/canvas-paste-position";
import { RapidTapSequence } from "../src/ui/rapid-tap-sequence";
import { inferredColorSource, isColorTool, MORE_COLORS, TOOLBAR_PRESET_COLORS } from "../src/ui/creative-toolbar";
import { clampMinimapViewport, computeMinimapBounds } from "../src/ui/board-minimap-bounds";
import { computeContentChecksum, computeContentMetrics, utf8ByteLength } from "../src/persistence/recovery-validation";
import { BoardViewportController, nextZoomStep, ZOOM_PRESET_STEPS } from "../src/view/board-viewport-controller";
import { test } from "./test-harness";

test("iPad clipboard fallback uses a system-editable target; other platforms keep the clipboard action", () => {
  assert.equal(useSystemPasteTarget(true, true), true);
  assert.equal(useSystemPasteTarget(true, false), false);
  assert.equal(useSystemPasteTarget(false, true), false);
});

test("rapid status tap sequence triggers on the fifth tap and resets after a pause", () => {
  const taps = new RapidTapSequence(5, 1500);
  for (let index = 0; index < 4; index += 1) assert.equal(taps.register(index * 180), false);
  assert.equal(taps.register(720), true);
  assert.equal(taps.register(900), false);
  assert.equal(taps.register(2600), false);
});

test("paste control stays in the View and prefers space above the touch", () => {
  assert.deepEqual(pasteMenuPointFromClient({ x: 300, y: 220 }, { x: 100, y: 50 }), { x: 200, y: 170 });
  assert.deepEqual(pasteMenuPointFromClient({ x: 200, y: 100 }, { x: 100, y: 50 }, { x: 130, y: 90 }), { x: 230, y: 140 });
  assert.deepEqual(pasteMenuPosition({ x: 200, y: 220 }, { width: 180, height: 52 }, { width: 400, height: 300 }), { x: 110, y: 156 });
  assert.deepEqual(pasteMenuPosition({ x: 390, y: 8 }, { width: 180, height: 52 }, { width: 400, height: 300 }), { x: 210, y: 20 });
  assert.deepEqual(pasteMenuPosition({ x: 0, y: 290 }, { width: 180, height: 52 }, { width: 220, height: 300 }), { x: 10, y: 226 });
});

test("save state tracks revisions and only clears the completed revision", () => {
  const state = new BoardSaveState();
  state.initialize("base");
  assert.equal(state.markDirty(true), true);
  assert.equal(state.snapshot().revision, 1);
  assert.equal(state.decideSave(true, false), "start");
  const revisionAtStart = state.snapshot().revision;
  state.beginWrite("first");
  state.markDirty(true);
  state.completeWrite("first", revisionAtStart);
  assert.equal(state.snapshot().dirty, true);
  assert.equal(state.finishSave(), true);
});

test("save state defers active input and requests another save while saving", () => {
  const state = new BoardSaveState();
  state.initialize("base");
  state.markDirty(true);
  assert.equal(state.decideSave(true, true), "defer-input");
  assert.equal(state.decideSave(true, false), "start");
  assert.equal(state.decideSave(true, false), "defer-saving");
  assert.equal(state.snapshot().resaveRequested, true);
});

test("save state ignores its own pending write and protects overlapping Sync updates", () => {
  const state = new BoardSaveState();
  state.initialize("base");
  state.markDirty(true);
  assert.equal(state.decideSave(true, false), "start");
  state.beginWrite("pending");
  assert.equal(state.classifyExternal("pending"), "ignore");
  assert.equal(state.classifyExternal("remote"), "conflict");
  state.detectConflict();
  assert.equal(state.markDirty(true), false);
});

test("clean save state accepts an external Sync reload", () => {
  const state = new BoardSaveState();
  state.initialize("base");
  assert.equal(state.classifyExternal("remote"), "reload");
  assert.equal(state.classifyExternal("remote", true), "conflict");
  state.acceptExternal("remote");
  assert.equal(state.classifyExternal("remote"), "ignore");
});

test("board revision ancestry accepts newer Sync content and protects old or parallel branches", () => {
  const base = createBoardRevision();
  const newer = advanceBoardRevision(base);
  const newest = advanceBoardRevision(newer);
  const sibling = advanceBoardRevision(base);
  assert.equal(compareBoardRevisions(base, newer), "newer");
  assert.equal(compareBoardRevisions(newest, newer), "older");
  assert.equal(compareBoardRevisions(newer, sibling), "diverged");
  assert.equal(compareBoardRevisions(newer, createBoardRevision()), "unrelated");
});

test("external board updates reload only a causal successor", () => {
  const base = createBoardRevision();
  const newer = advanceBoardRevision(base);
  const sibling = advanceBoardRevision(base);
  assert.equal(externalBoardUpdateDecision(base, newer), "reload");
  assert.equal(externalBoardUpdateDecision(newer, base), "protect-older");
  assert.equal(externalBoardUpdateDecision(newer, sibling), "protect-diverged");
  assert.equal(externalBoardUpdateDecision(newer, createBoardRevision()), "protect-diverged");
  assert.equal(externalBoardUpdateDecision(newer, newer), "protect-inconsistent");
});

test("schema v4 boards migrate to a stable schema-v5 revision and preserve it through serialization", () => {
  const migrated = parseBoard(JSON.stringify({
    schemaVersion: 4,
    updatedAt: "2026-09-23T00:00:00.000Z",
    camera: { x: 0, y: 0, zoom: 1 },
    elements: []
  }));
  assert.equal(migrated.schemaVersion, 6);
  assert.ok(migrated.revision.documentId.startsWith("legacy-board-"));
  const roundTrip = parseBoard(serializeBoard(migrated));
  assert.deepEqual(roundTrip.revision, migrated.revision);
});

test("failed writes remain dirty and a conflict blocks all later save starts", () => {
  const state = new BoardSaveState();
  state.initialize("base");
  state.markDirty(true);
  assert.equal(state.decideSave(true, false), "start");
  state.beginWrite("pending");
  state.failWrite();
  assert.equal(state.snapshot().pendingWriteContent, null);
  assert.equal(state.snapshot().dirty, true);
  assert.equal(state.finishSave(), true);
  state.detectConflict();
  assert.equal(state.decideSave(true, false), "skip");
});

test("conflict recovery exposes only the copy recorded for the current board", () => {
  const recovery = new ConflictRecoveryState();
  assert.equal(recovery.currentPath, null);
  recovery.record("Infinite Boards/demo 本地冲突 2026-09-24.board");
  assert.equal(recovery.currentPath, "Infinite Boards/demo 本地冲突 2026-09-24.board");
  recovery.clear();
  assert.equal(recovery.currentPath, null);
});

test("stale board work cannot become current after a switch or a same-path reopen", async () => {
  const sessions = new BoardSession();
  const firstFile = { path: "Boards/one.board" };
  const first = sessions.begin(firstFile);
  let finishRead: (() => void) | undefined;
  const oldRead = new Promise<void>((resolve) => { finishRead = resolve; });
  const secondFile = { path: "Boards/two.board" };
  const second = sessions.begin(secondFile);
  finishRead?.();
  await oldRead;
  assert.equal(sessions.isCurrent(first), false);
  assert.equal(sessions.currentForPath("Boards/one.board"), null);
  sessions.end(first);
  assert.equal(sessions.isCurrent(second), true);
  const reopened = sessions.begin({ path: "Boards/two.board" });
  assert.equal(sessions.isCurrent(second), false);
  assert.equal(sessions.isCurrent(reopened), true);
  reopened.file.path = "Boards/renamed.board";
  assert.equal(sessions.currentForPath("Boards/two.board"), null);
  assert.equal(sessions.currentForPath("Boards/renamed.board"), reopened);
  assert.equal(sessions.currentForFile(reopened.file), reopened);
  sessions.end(reopened);
  assert.equal(sessions.currentForPath("Boards/renamed.board"), null);
});

test("board unload waits only for its own in-flight save", async () => {
  const sessions = new BoardSession();
  const first = sessions.begin({ path: "Boards/one.board" });
  const second = sessions.begin({ path: "Boards/two.board" });
  const flights = new BoardSaveFlights();
  let finishWrite: (() => void) | undefined;
  const write = new Promise<void>((resolve) => { finishWrite = resolve; });
  const tracked = flights.track(first, write);
  let completed = false;
  const waiting = flights.wait(first).then(() => { completed = true; });
  await flights.wait(second);
  assert.equal(completed, false);
  finishWrite?.();
  await Promise.all([tracked, waiting]);
  assert.equal(completed, true);
  await flights.wait(first);
});

test("image helpers normalize MIME types and recognize supported file names", () => {
  assert.equal(extensionForImageMime("IMAGE/JPEG"), "jpg");
  assert.equal(extensionForImageMime("image/heic"), "heic");
  assert.equal(extensionForImageMime("application/octet-stream"), "png");
  assert.equal(looksLikeImage("Screenshot.JPEG"), true);
  assert.equal(looksLikeImage("notes.pdf"), false);
  assert.equal(referencesImagePath([{ type: "stroke" }, { type: "image", path: "board.assets/a.png" }], "board.assets/a.png"), true);
  assert.equal(referencesImagePath([{ type: "image", path: "board.assets/a.png" }], "board.assets/b.png"), false);
  assert.deepEqual(unreferencedImagePaths(
    [{ type: "image", path: "board.assets/a.png" }],
    ["board.assets/a.png", "board.assets/b.jpg", "board.assets/readme.txt"]
  ), ["board.assets/b.jpg"]);
});

test("image import service writes attachments and leaves board mutation to its caller", async () => {
  const folders: string[] = [];
  const writes: Array<{ path: string; contents: ArrayBuffer }> = [];
  const service = new ImageImportService({
    ensureFolder: async (path) => { folders.push(path); },
    writeBinary: async (path, contents) => { writes.push({ path, contents }); }
  }, async () => ({ width: 1440, height: 900 }));
  const file = { name: "Screenshot.PNG", type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) };
  const rejected = { name: "notes.txt", type: "text/plain", arrayBuffer: async () => new ArrayBuffer(1) };
  let id = 0;
  const result = await service.import({
    files: [file, rejected], folderPath: "Boards/demo.assets", placement: { x: 100, y: 200 },
    createId: (prefix) => `${prefix}-${++id}`, now: () => "2026-09-23T00:00:00.000Z"
  });
  assert.deepEqual(folders, ["Boards/demo.assets"]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, "Boards/demo.assets/image-1.png");
  assert.equal(result.failures.length, 1);
  assert.equal(result.cancelled, false);
  assert.deepEqual(result.writtenPaths, ["Boards/demo.assets/image-1.png"]);
  assert.deepEqual(result.images, [{
    id: "image-2", type: "image", createdAt: "2026-09-23T00:00:00.000Z", updatedAt: "2026-09-23T00:00:00.000Z",
    path: "Boards/demo.assets/image-1.png", x: -260, y: -25, width: 720, height: 450, rotation: 0,
    crop: { x: 0, y: 0, width: 1, height: 1 }
  }]);
});

test("image import stops after an in-flight attachment write and keeps it recoverable", async () => {
  const writes: string[] = [];
  let finishWrite: (() => void) | undefined;
  let writeStarted: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { finishWrite = resolve; });
  const started = new Promise<void>((resolve) => { writeStarted = resolve; });
  const service = new ImageImportService({
    ensureFolder: async () => {},
    writeBinary: async (path) => {
      writes.push(path);
      writeStarted?.();
      await gate;
    }
  }, async () => ({ width: 800, height: 600 }));
  const sessions = new BoardSession();
  const file = { path: "Boards/demo.board", basename: "demo", parent: { path: "Boards" } };
  const session = sessions.begin(file);
  const task = new ImageImportTask(sessions, session, file, "Boards/demo.assets", { x: 50, y: 60 });
  const files = ["one.png", "two.png", "three.png"].map((name) => ({
    name, type: "image/png", arrayBuffer: async () => new ArrayBuffer(4)
  }));
  let id = 0;
  const importing = service.import({
    files, folderPath: task.folderPath, placement: task.placement,
    createId: () => `image-${++id}`, now: () => "2026-09-23T00:00:00.000Z",
    shouldContinue: () => task.active
  });
  await started;
  task.cancel();
  finishWrite?.();
  const result = await importing;
  assert.equal(result.cancelled, true);
  assert.equal(result.images.length, 1);
  assert.equal(result.failures.length, 0);
  assert.equal(writes.length, 1);
  assert.deepEqual(result.writtenPaths, writes);
  assert.equal(task.active, false);
});

test("image import cancelled before starting does not create an attachment folder", async () => {
  let folders = 0;
  const service = new ImageImportService({
    ensureFolder: async () => { folders += 1; },
    writeBinary: async () => { throw new Error("unexpected write"); }
  }, async () => ({ width: 1, height: 1 }));
  const result = await service.import({
    files: [{ name: "photo.png", type: "image/png", arrayBuffer: async () => new ArrayBuffer(1) }],
    folderPath: "Boards/demo.assets", placement: { x: 0, y: 0 },
    createId: () => "id", now: () => "2026-09-23T00:00:00.000Z", shouldContinue: () => false
  });
  assert.equal(folders, 0);
  assert.deepEqual(result.images, []);
  assert.deepEqual(result.writtenPaths, []);
  assert.equal(result.cancelled, true);
});

test("failed attachment writes never produce a board image reference", async () => {
  const service = new ImageImportService({
    ensureFolder: async () => {},
    writeBinary: async () => { throw new Error("disk full"); }
  }, async () => ({ width: 800, height: 600 }));
  const result = await service.import({
    files: [{ name: "photo.png", type: "image/png", arrayBuffer: async () => new ArrayBuffer(2) }],
    folderPath: "Boards/demo.assets", placement: { x: 0, y: 0 },
    createId: () => "image-id", now: () => "2026-09-23T00:00:00.000Z"
  });
  assert.equal(result.cancelled, false);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.images, []);
  assert.deepEqual(result.writtenPaths, []);
});

test("board asset coordinator reports health and refreshes a referenced Sync attachment", () => {
  const retries: Array<() => void> = [];
  const coordinator = new BoardAssetCoordinator({
    resourceUrl: () => null,
    onImageReady: () => undefined,
    scheduler: { schedule: (callback) => { retries.push(callback); return retries.length; }, cancel: () => undefined }
  });
  const health = coordinator.inspect(
    [{ type: "image", path: "Boards/demo.assets/a.png" }, { type: "stroke" }],
    ["Boards/demo.assets/a.png", "Boards/demo.assets/b.jpg", "Boards/demo.assets/readme.txt"],
    (path) => path === "Boards/demo.assets/a.png"
  );
  assert.deepEqual(health, {
    referencedPaths: ["Boards/demo.assets/a.png"], missing: 0, unlinkedPaths: ["Boards/demo.assets/b.jpg"]
  });
  assert.equal(coordinator.onVaultFile("Boards/demo.assets/a.png", [{ type: "image", path: "Boards/demo.assets/a.png" }]), true);
  assert.equal(retries.length, 1);
  assert.equal(coordinator.onVaultFile("Boards/demo.assets/other.png", [{ type: "image", path: "Boards/demo.assets/a.png" }]), false);
  coordinator.release();
});

test("board assets decode only visible references and defer offscreen Sync attachments", () => {
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const coordinator = new BoardAssetCoordinator({
    resourceUrl: (path) => `resource:${path}`,
    onImageReady: () => undefined,
    createImage: () => {
      const image = { src: "", naturalWidth: 1920, naturalHeight: 1080, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    scheduler: { schedule: () => 1, cancel: () => undefined },
    cacheLimits: { maxImages: 1, maxDecodedBytes: 64 * 1024 * 1024 }
  });
  const references = [
    { type: "image", path: "Boards/demo.assets/a.png" },
    { type: "image", path: "Boards/demo.assets/b.png" }
  ];
  coordinator.updateVisible([references[0]]);
  assert.equal(images.length, 1);
  assert.equal(coordinator.onVaultFile(references[1].path, references), true);
  assert.equal(images.length, 1);
  coordinator.updateVisible([references[1]]);
  assert.equal(images.length, 2);
  assert.equal(coordinator.get(references[0].path), undefined);
  assert.equal(coordinator.get(references[1].path)?.naturalWidth, 1920);
  coordinator.release();
});

test("offscreen attachment updates discard stale decoded content before the next viewport", () => {
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const path = "Boards/demo.assets/updated.png";
  const elements = [{ type: "image", path }];
  const coordinator = new BoardAssetCoordinator({
    resourceUrl: () => "resource:updated.png",
    onImageReady: () => undefined,
    createImage: () => {
      const image = { src: "", naturalWidth: images.length === 0 ? 100 : 200, naturalHeight: 100, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    scheduler: { schedule: () => 1, cancel: () => undefined }
  });
  coordinator.updateVisible(elements);
  images[0].onload?.();
  coordinator.updateVisible([]);
  assert.equal(coordinator.onVaultFile(path, elements), true);
  assert.equal(images[0].src, "");
  assert.equal(coordinator.get(path), undefined);
  assert.equal(images.length, 1, "an offscreen update must not decode immediately");
  coordinator.updateVisible(elements);
  assert.equal(images.length, 2);
  assert.equal(coordinator.get(path)?.naturalWidth, 200);
  coordinator.release();
});

test("a visible Sync attachment arriving later retries its original image without downscaling", () => {
  let available = false;
  let ready = 0;
  const cancelled: number[] = [];
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const path = "Boards/demo.assets/late.png";
  const coordinator = new BoardAssetCoordinator({
    resourceUrl: () => available ? "resource:late.png" : null,
    onImageReady: () => { ready += 1; },
    createImage: () => {
      const image = { src: "", naturalWidth: 4096, naturalHeight: 2048, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    scheduler: { schedule: () => 7, cancel: (timer) => { cancelled.push(timer); } }
  });
  const elements = [{ type: "image", path }];
  coordinator.updateVisible(elements);
  assert.equal(coordinator.cacheStats.pendingRetries, 1);
  available = true;
  assert.equal(coordinator.onVaultFile(path, elements), true);
  assert.deepEqual(cancelled, [7]);
  assert.equal(images.length, 1);
  images[0].onload?.();
  assert.equal(coordinator.get(path)?.naturalWidth, 4096);
  assert.equal(ready, 1);
  coordinator.release();
});

test("board health snapshot centralizes attachment diagnostics without retaining mutable arrays", () => {
  const paths = ["Boards/demo.assets/orphan.png"];
  const snapshot = boardHealthSnapshot(123.9, { referencedPaths: ["Boards/demo.assets/a.png"], missing: 1, unlinkedPaths: paths });
  paths.push("Boards/demo.assets/later.png");
  assert.deepEqual(snapshot, { boardBytes: 123, referencedImages: 1, missingImages: 1, unlinkedPaths: ["Boards/demo.assets/orphan.png"] });
});

test("startup canvas resizes do not create persisted camera edits", () => {
  assert.equal(persistedCameraResizeDelta({ width: 400, height: 300 }, { width: 600, height: 500 }, false), null);
  assert.deepEqual(persistedCameraResizeDelta({ width: 400, height: 300 }, { width: 600, height: 500 }, true), { x: 100, y: 100 });
  assert.equal(persistedCameraResizeDelta({ width: 400, height: 300 }, { width: 400, height: 300 }, true), null);
});

test("image transfer accepts iOS image drags before their File becomes available", () => {
  const image = { name: "photo.heic", size: 42, type: "image/heic" } as File;
  assert.equal(acceptsImageTransfer({ items: [{ kind: "file", type: "image/heic", getAsFile: () => null }] }), true);
  assert.equal(acceptsImageTransfer({ items: [{ kind: "file", type: "text/plain", getAsFile: () => null }] }), false);
  assert.deepEqual(imageFilesFromTransfer({
    files: [image],
    items: [{ kind: "file", type: "image/heic", getAsFile: () => image }]
  }), [image]);
});

test("file transfer accepts iPad split-view drags before the image MIME is available", () => {
  assert.equal(acceptsFileTransfer({ types: ["Files"], items: [] }), true);
  assert.equal(acceptsFileTransfer({ items: [{ kind: "file", type: "", getAsFile: () => null }] }), true);
  assert.equal(acceptsFileTransfer({ types: ["text/plain"], items: [] }), false);
});

test("image cache reuses decoded resources and releases handlers", () => {
  let created = 0;
  let ready = 0;
  const images: Array<{ src: string; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => path === "missing" ? null : `resource:${path}`, onReady: () => { ready += 1; } },
    () => {
      created += 1;
      const image = { src: "", onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => undefined }
  );
  cache.load("a.png");
  cache.load("a.png");
  cache.load("missing");
  assert.equal(created, 1);
  assert.equal(cache.get("a.png"), images[0] as unknown as HTMLImageElement);
  images[0].onload?.();
  assert.equal(ready, 1);
  cache.release();
  assert.equal(cache.get("a.png"), undefined);
  assert.equal(images[0].onload, null);
  assert.equal(images[0].onerror, null);
  assert.equal(images[0].src, "");
});

test("image cache retains visible full-resolution images and evicts offscreen entries by decoded budget", () => {
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => `resource:${path}`, onReady: () => undefined },
    () => {
      const image = { src: "", naturalWidth: 4, naturalHeight: 4, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => undefined },
    { maxImages: 2, maxDecodedBytes: 64 }
  );
  cache.retainVisible(["visible.png"]);
  images[0].onload?.();
  cache.load("offscreen.png");
  images[1].onload?.();
  assert.equal(cache.get("visible.png"), images[0] as unknown as HTMLImageElement);
  assert.equal(cache.get("offscreen.png"), undefined);
  assert.equal(images[1].src, "");
  assert.deepEqual(cache.stats, { entries: 1, estimatedBytes: 64, visibleEntries: 1, pendingRetries: 0 });

  cache.retainVisible(["next.png"]);
  assert.equal(images.length, 3);
  images[2].onload?.();
  assert.equal(cache.get("visible.png"), undefined);
  assert.equal(cache.get("next.png"), images[2] as unknown as HTMLImageElement);
  assert.equal(images[2].naturalWidth, 4);
  assert.deepEqual(cache.stats, { entries: 1, estimatedBytes: 64, visibleEntries: 1, pendingRetries: 0 });
});

test("image cache also bounds the count of undecoded offscreen images", () => {
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => `resource:${path}`, onReady: () => undefined },
    () => ({ src: "", onload: null, onerror: null } as unknown as HTMLImageElement),
    { schedule: () => 1, cancel: () => undefined },
    { maxImages: 2, maxDecodedBytes: Number.POSITIVE_INFINITY }
  );
  cache.retainVisible(["visible.png"]);
  cache.load("old.png");
  cache.load("new.png");
  assert.equal(cache.get("visible.png") !== undefined, true);
  assert.equal(cache.get("old.png"), undefined);
  assert.equal(cache.get("new.png") !== undefined, true);
  assert.equal(cache.stats.entries, 2);
  cache.release();
});

test("all visible images retain original dimensions even when they exceed the soft cache budget", () => {
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => `resource:${path}`, onReady: () => undefined },
    () => {
      const image = { src: "", naturalWidth: 10, naturalHeight: 10, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => undefined },
    { maxImages: 1, maxDecodedBytes: 100 }
  );
  cache.retainVisible(["a.png", "b.png"]);
  for (const image of images) image.onload?.();
  assert.equal(cache.get("a.png"), images[0] as unknown as HTMLImageElement);
  assert.equal(cache.get("b.png"), images[1] as unknown as HTMLImageElement);
  assert.deepEqual(cache.stats, { entries: 2, estimatedBytes: 800, visibleEntries: 2, pendingRetries: 0 });
  cache.retainVisible(["b.png"]);
  assert.equal(cache.get("a.png"), undefined);
  assert.equal(cache.get("b.png")?.naturalWidth, 10);
  assert.deepEqual(cache.stats, { entries: 1, estimatedBytes: 400, visibleEntries: 1, pendingRetries: 0 });
});

test("offscreen Sync retry is cancelled and an arriving attachment loads only when visible again", () => {
  let available = false;
  const timers: Array<() => void> = [];
  const cancelled: number[] = [];
  let created = 0;
  const cache = new ImageAssetCache(
    { resourceUrl: () => available ? "resource:late.png" : null, onReady: () => undefined },
    () => { created += 1; return { src: "", onload: null, onerror: null } as unknown as HTMLImageElement; },
    { schedule: (callback) => { timers.push(callback); return timers.length; }, cancel: (timer) => { cancelled.push(timer); } }
  );
  cache.retainVisible(["late.png"]);
  assert.equal(cache.stats.pendingRetries, 1);
  cache.retainVisible([]);
  assert.deepEqual(cancelled, [1]);
  available = true;
  timers[0](); // A callback already queued when cancellation occurred must stay offscreen.
  assert.equal(created, 0);
  cache.retainVisible(["late.png"]);
  assert.equal(created, 1);
});

test("failed image decoding releases the cache entry so a later Sync event can retry", () => {
  let created = 0;
  const images: Array<{ src: string; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const retries: Array<() => void> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => `resource:${path}`, onReady: () => undefined },
    () => {
      created += 1;
      const image = { src: "", onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    { schedule: (callback) => { retries.push(callback); return retries.length; }, cancel: () => undefined }
  );
  cache.load("late.png");
  images[0].onerror?.();
  assert.equal(cache.get("late.png"), undefined);
  assert.equal(retries.length, 1);
  retries[0]();
  assert.equal(created, 2);
});

test("image cache retries when the referenced Sync attachment is not in the Vault yet", () => {
  let available = false;
  let created = 0;
  const retries: Array<() => void> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: () => available ? "resource:late.png" : null, onReady: () => undefined },
    () => { created += 1; return { src: "", onload: null, onerror: null } as unknown as HTMLImageElement; },
    { schedule: (callback) => { retries.push(callback); return retries.length; }, cancel: () => undefined }
  );
  cache.load("late.png");
  assert.equal(created, 0);
  assert.equal(retries.length, 1);
  available = true;
  retries[0]();
  assert.equal(created, 1);
});

test("diagnostic counter snapshots are stable, integral and non-negative", () => {
  assert.deepEqual(diagnosticCounterSnapshot({
    orphanRecoveries: 1.2, inputDocumentScrolls: -1, hostDocumentScrolls: 2,
    hostDocumentPenStarts: 3, scribbleTouchCancels: 4, recoveredPointerStarts: 5,
    stylusTouchFallbackStarts: 6, presentationRecoveryFrames: 7,
    maxEventLoopDelayMs: 8.7, lastSaveMs: 9.2, maxSaveMs: 10.8
  }), {
    orphanRecoveries: 1, inputDocumentScrolls: 0, hostDocumentScrolls: 2,
    hostDocumentPenStarts: 3, scribbleTouchCancels: 4, recoveredPointerStarts: 5,
    stylusTouchFallbackStarts: 6, presentationRecoveryFrames: 7,
    maxEventLoopDelayMs: 9, lastSaveMs: 9, maxSaveMs: 11
  });
});

test("runtime identity detects a partially synced plugin release", () => {
  const manifestVersion = (JSON.parse(readFileSync("manifest.json", "utf8")) as { version: string }).version;
  assert.equal(RUNTIME_VERSION, manifestVersion);
  assert.equal(BUILD_FINGERPRINT.includes(RUNTIME_VERSION), true);
  assert.equal(runtimeMatchesManifest(manifestVersion), true);
  assert.equal(runtimeMatchesManifest("0.4.37"), false);
});

test("creative toolbar colors keep preset and more-color selection mutually exclusive", () => {
  assert.equal(isColorTool("highlighter"), true);
  assert.equal(isColorTool("eraser"), false);
  assert.equal(inferredColorSource(TOOLBAR_PRESET_COLORS[0]), "preset");
  assert.equal(inferredColorSource("#9564de"), "more");
  assert.equal(MORE_COLORS.length, 48);
  assert.equal(MORE_COLORS.some((color) => TOOLBAR_PRESET_COLORS.includes(color as typeof TOOLBAR_PRESET_COLORS[number])), false);
});

test("board rename names preserve the extension and reject cross-platform-invalid path characters", () => {
  assert.equal(normalizedBoardName("  学习笔记.board  "), "学习笔记");
  assert.equal(normalizedBoardName("新画板"), "新画板");
  assert.equal(normalizedBoardName(""), null);
  assert.equal(normalizedBoardName("章节/一"), null);
  assert.equal(normalizedBoardName("章节:一"), null);
});

test("phone finger drawing activates only persistent pens and the eraser", () => {
  assert.equal(supportsPhoneFingerDrawing("ballpoint"), true);
  assert.equal(supportsPhoneFingerDrawing("pen"), true);
  assert.equal(supportsPhoneFingerDrawing("highlighter"), true);
  assert.equal(supportsPhoneFingerDrawing("eraser"), true);
  assert.equal(supportsPhoneFingerDrawing("select"), true);
  assert.equal(supportsPhoneFingerDrawing("laser"), true);
  assert.equal(supportsPhoneFingerDrawing("hand"), false);
});

test("phone stationery rail computes scaled scrolling and distinguishes a swipe from a tap", () => {
  const swipe = new PhoneRailSwipe();
  const contact = (x: number, y = 200) => [{ identifier: 7, clientX: x, clientY: y }];
  swipe.start(contact(300), 50, 0.88);
  assert.deepEqual(swipe.move(contact(298)), { scrollLeft: null, preventDefault: false });
  const horizontal = swipe.move(contact(278));
  assert.equal(horizontal.preventDefault, true);
  assert.ok(Math.abs((horizontal.scrollLeft ?? 0) - 75) < 1e-6);
  assert.equal(swipe.end(), true);

  swipe.start(contact(300), 50);
  assert.equal(swipe.end(), false, "a tap must remain a normal tool click");
  swipe.start(contact(300), 50);
  assert.deepEqual(swipe.move(contact(298, 180)), { scrollLeft: null, preventDefault: true });
  assert.equal(swipe.end(), true);
  swipe.start(contact(300), 50);
  assert.deepEqual(swipe.move([{ identifier: 7, clientX: 280, clientY: 200 }, { identifier: 8, clientX: 285, clientY: 200 }]), { scrollLeft: null, preventDefault: true });
  assert.equal(swipe.end(), false);
});

test("phone toolbar touch and pointer events stop at the box while taps remain clickable", () => {
  const toolbar = new EventTarget() as unknown as HTMLElement;
  const rail = Object.assign(new EventTarget(), {
    scrollLeft: 50, clientWidth: 88, scrollWidth: 244,
    getBoundingClientRect: () => ({ width: 77.44 }),
    classList: {
      values: new Set<string>(),
      add(name: string) { this.values.add(name); },
      remove(name: string) { this.values.delete(name); },
      contains(name: string) { return this.values.has(name); }
    }
  }) as unknown as HTMLElement;
  let scrollLeft = 50;
  Object.defineProperty(rail, "scrollLeft", {
    get: () => scrollLeft,
    set: (value: number) => { scrollLeft = Math.max(0, Math.min(156, value)); }
  });
  const controller = new AbortController();
  bindPhoneToolbarSwipe(toolbar, rail, controller.signal);
  const touch = (type: string, x: number): Event => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ identifier: 1, clientX: x, clientY: 200 }] });
    toolbar.dispatchEvent(event);
    return event;
  };
  assert.equal(touch("touchstart", 300).cancelBubble, true);
  assert.equal(touch("touchend", 300).defaultPrevented, false);
  const tapClick = new Event("click", { bubbles: true, cancelable: true });
  toolbar.dispatchEvent(tapClick);
  assert.equal(tapClick.defaultPrevented, false);

  touch("touchstart", 300);
  const moved = touch("touchmove", 278);
  assert.equal(moved.cancelBubble, true);
  assert.equal(moved.defaultPrevented, true);
  assert.ok(Math.abs(rail.scrollLeft - 75) < 1e-6);
  assert.equal(rail.classList.contains("is-dragging"), true);
  touch("touchend", 278);
  assert.equal(rail.classList.contains("is-dragging"), false);
  const swipeClick = new Event("click", { bubbles: true, cancelable: true });
  toolbar.dispatchEvent(swipeClick);
  assert.equal(swipeClick.defaultPrevented, true);

  rail.scrollLeft = 156;
  touch("touchstart", 300);
  const atEdge = touch("touchmove", 278);
  assert.equal(rail.scrollLeft, 156);
  assert.equal(atEdge.defaultPrevented, true);
  assert.equal(atEdge.cancelBubble, true);
  touch("touchend", 278);

  const touchPointer = new Event("pointermove", { bubbles: true, cancelable: true });
  Object.defineProperty(touchPointer, "pointerType", { value: "touch" });
  toolbar.dispatchEvent(touchPointer);
  assert.equal(touchPointer.cancelBubble, true);
  controller.abort();
  assert.equal(touch("touchstart", 300).cancelBubble, false);
});

test("scene cache identity changes with canvas size and camera movement", () => {
  const camera = { x: 10, y: 20, zoom: 1 };
  assert.equal(sceneCacheKey(2048, 1536, camera), sceneCacheKey(2048, 1536, { ...camera }));
  assert.notEqual(sceneCacheKey(2048, 1536, camera), sceneCacheKey(2048, 1536, { ...camera, x: 11 }));
  assert.notEqual(sceneCacheKey(2048, 1536, camera), sceneCacheKey(2049, 1536, camera));
});

test("scene cache reuse requires both valid content and an unchanged camera key", () => {
  const key = sceneCacheKey(2048, 1536, { x: 10, y: 20, zoom: 1 });
  assert.equal(canReuseSceneCache(true, key, key), true);
  assert.equal(canReuseSceneCache(false, key, key), false);
  assert.equal(canReuseSceneCache(true, key, sceneCacheKey(2048, 1536, { x: 11, y: 20, zoom: 1 })), false);
});

test("M05 scene cache remembers failed overscan until viewport resize", () => {
  const widths: number[] = [];
  const surface = {
    width: 0, height: 0,
    getContext() { widths.push(this.width); return this.width === 900 ? null : {}; }
  };
  const source = { width: 800, height: 600, ownerDocument: { createElement: () => surface } } as unknown as HTMLCanvasElement;
  const cache = new SceneCache();
  const resolve = () => cache.resolve(source, { x: 0, y: 0, zoom: 1 }, () => {}, false, 50);
  assert.equal(resolve().srcX, 0);
  assert.equal(resolve().reused, true);
  cache.invalidate();
  assert.equal(resolve().srcX, 0);
  assert.deepEqual(widths, [900, 800, 800]);
  source.width = 810;
  assert.equal(resolve().srcX, 50);
  assert.equal(surface.width, 910);
  cache.release();
});

test("scene cache builds once, reuses, invalidates and releases its backing canvas", () => {
  let builds = 0;
  let created = 0;
  const context = {} as CanvasRenderingContext2D;
  const cacheCanvas = { width: 300, height: 150, getContext: () => context } as unknown as HTMLCanvasElement;
  const source = {
    width: 2048,
    height: 1536,
    ownerDocument: { createElement: () => { created += 1; return cacheCanvas; } }
  } as unknown as HTMLCanvasElement;
  const camera = { x: 10, y: 20, zoom: 1 };
  const cache = new SceneCache();
  const first = cache.resolve(source, camera, () => { builds += 1; });
  const second = cache.resolve(source, camera, () => { builds += 1; });
  assert.equal(first.reused, false);
  assert.equal(second.reused, true);
  assert.equal(builds, 1);
  assert.equal(created, 1);
  cache.invalidate();
  assert.equal(cache.resolve(source, camera, () => { builds += 1; }).reused, false);
  cache.release();
  assert.equal(cacheCanvas.width, 1);
  assert.equal(cacheCanvas.height, 1);
  cache.resolve(source, camera, () => { builds += 1; });
  assert.equal(created, 2);
  assert.equal(builds, 3);
});

test("render metrics remain bounded aggregates and reset without retaining frames", () => {
  const metrics = new RenderMetrics();
  metrics.recordFrame(4);
  metrics.recordFrame(18);
  metrics.recordFrame(60);
  metrics.recordFrame(130);
  metrics.recordCacheBuild(11);
  metrics.recordCacheBuild(7);
  metrics.recordCacheHit();
  assert.deepEqual(metrics.snapshot(), {
    renderFrames: 4,
    slowFrames50: 2,
    slowFrames120: 1,
    maxRenderDurationMs: 130,
    sceneCacheBuilds: 2,
    sceneCacheHits: 1,
    maxSceneCacheBuildDurationMs: 11
  });
  metrics.reset();
  assert.deepEqual(metrics.snapshot(), {
    renderFrames: 0,
    slowFrames50: 0,
    slowFrames120: 0,
    maxRenderDurationMs: 0,
    sceneCacheBuilds: 0,
    sceneCacheHits: 0,
    maxSceneCacheBuildDurationMs: 0
  });
});

test("scene renderer preserves static-before-dynamic paint order and reuses the scene", () => {
  const calls: string[] = [];
  const context = {
    save: () => calls.push("save"),
    restore: () => calls.push("restore"),
    setTransform: () => calls.push("transform"),
    translate: () => calls.push("translate"),
    scale: () => calls.push("scale"),
    drawImage: () => calls.push("composite"),
    globalAlpha: 1,
    globalCompositeOperation: "source-over"
  } as unknown as CanvasRenderingContext2D;
  const cacheContext = {
    save: () => calls.push("cache-save"),
    restore: () => calls.push("cache-restore"),
    setTransform: () => calls.push("cache-transform"),
    translate: () => calls.push("cache-translate"),
    scale: () => calls.push("cache-scale")
  } as unknown as CanvasRenderingContext2D;
  const cachedCanvas = { width: 0, height: 0, getContext: () => cacheContext } as unknown as HTMLCanvasElement;
  const canvas = {
    width: 200,
    height: 100,
    ownerDocument: { createElement: () => cachedCanvas },
    getBoundingClientRect: () => ({ width: 100, height: 50 })
  } as unknown as HTMLCanvasElement;
  const renderer = new SceneRenderer();
  const render = (): void => renderer.render({
    canvas,
    context,
    camera: { x: 4, y: 5, zoom: 1.5 },
    drawBackground: () => calls.push("background"),
    drawStaticWorld: () => calls.push("static"),
    drawDynamicWorld: () => calls.push("dynamic")
  });
  render();
  render();
  assert.equal(calls.filter((call) => call === "background").length, 1);
  assert.equal(calls.filter((call) => call === "static").length, 1);
  assert.equal(calls.filter((call) => call === "composite").length, 2);
  assert.equal(calls.filter((call) => call === "dynamic").length, 2);
  assert.ok(calls.indexOf("static") < calls.indexOf("composite"));
  assert.ok(calls.indexOf("composite") < calls.indexOf("dynamic"));
  const metrics = renderer.metricsSnapshot();
  assert.equal(metrics.renderFrames, 2);
  assert.equal(metrics.sceneCacheBuilds, 1);
  assert.equal(metrics.sceneCacheHits, 1);
});

test("Stylus Touch fallback starts only when Pointer input missed the contact", () => {
  assert.equal(shouldStartStylusTouchFallback(true, false, true), true);
  assert.equal(shouldStartStylusTouchFallback(true, true, true), false);
  assert.equal(shouldStartStylusTouchFallback(false, false, true), false);
  assert.equal(shouldStartStylusTouchFallback(true, false, false), false);
});

test("iPad recovers a missing pen down only from a pressing move on the canvas", () => {
  const move = (pointerType: string, buttons: number, pressure: number) => ({ pointerType, buttons, pressure });
  assert.equal(shouldRecoverPenPointerMove(move("pen", 1, 0.2), false, true), true);
  assert.equal(shouldRecoverPenPointerMove(move("pen", 1, 0.2), true, true), false);
  assert.equal(shouldRecoverPenPointerMove(move("pen", 0, 0), false, true), false);
  assert.equal(shouldRecoverPenPointerMove(move("touch", 1, 0.5), false, true), false);
  assert.equal(shouldRecoverPenPointerMove(move("pen", 1, 0.2), false, false), false);
});

test("iPad Scribble guard cancels only an all-stylus Touch stream", () => {
  assert.equal(isStylusOnlyTouchList([{ touchType: "stylus" }]), true);
  assert.equal(isStylusOnlyTouchList([{ touchType: "stylus" }, { touchType: "stylus" }]), true);
  assert.equal(isStylusOnlyTouchList([{ touchType: "direct" }]), false);
  assert.equal(isStylusOnlyTouchList([{ touchType: "stylus" }, { touchType: "direct" }]), false);
  assert.equal(isStylusOnlyTouchList([{}]), false);
  assert.equal(isStylusOnlyTouchList([]), false);
});

test("v1 board migrates and legacy stroke receives an immutable brush snapshot", () => {
  const board = parseBoard(JSON.stringify({
    schemaVersion: 1,
    camera: { x: 2, y: 3, zoom: 1 },
    strokes: [{ id: "s", type: "stroke", tool: "pen", color: "#123456", size: 4, points: [{ x: 1, y: 2, pressure: 0.5, time: 1 }] }],
    images: []
  }));
  assert.equal(board.schemaVersion, SCHEMA_VERSION);
  const stroke = board.elements[0];
  assert.equal(stroke.type, "stroke");
  if (stroke.type !== "stroke") throw new Error("Expected a stroke");
  assert.equal(stroke.brush?.color, "#123456");
  assert.equal(stroke.brush?.size, 4);
});

test("schema v3 images migrate through v5 without changing their visual rectangle", () => {
  const board = parseBoard(JSON.stringify({
    schemaVersion: 3,
    camera: { x: 0, y: 0, zoom: 1 },
    elements: [{ id: "image", type: "image", createdAt: "a", updatedAt: "a", path: "image.png", x: 10, y: 20, width: 300, height: 200 }]
  }));
  const image = board.elements[0] as BoardImage;
  assert.equal(board.schemaVersion, 6);
  assert.equal(image.rotation, 0);
  assert.deepEqual(image.crop, { x: 0, y: 0, width: 1, height: 1 });
  assert.deepEqual({ x: image.x, y: image.y, width: image.width, height: image.height }, { x: 10, y: 20, width: 300, height: 200 });
});

test("future schemas and malformed persistent elements are rejected", () => {
  assert.throws(() => parseBoard(JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 })));
  assert.throws(() => parseBoard(JSON.stringify({ schemaVersion: 2, strokes: [{}], images: [] })));
  assert.throws(() => parseBoard(JSON.stringify({ schemaVersion: 2, strokes: {}, images: [] })));
  assert.throws(() => parseBoard(JSON.stringify({ schemaVersion: 3, elements: [
    { id: "same", type: "image", path: "a.png", x: 0, y: 0, width: 1, height: 1 },
    { id: "same", type: "image", path: "b.png", x: 0, y: 0, width: 1, height: 1 }
  ] })));
  assert.throws(() => parseBoard(JSON.stringify({ schemaVersion: 5, updatedAt: "2026-09-23T00:00:00.000Z", camera: {}, elements: [], revision: {} })));
});

test("cloneBoard is isolated from the source", () => {
  const source = emptyBoard();
  const clone = cloneBoard(source);
  clone.camera.x = 99;
  assert.equal(source.camera.x, 0);
});

test("settings merge preserves defaults and validates active tool", () => {
  const settings = mergeSettings({ activeTool: "invalid" as never, brushes: { pen: { color: "#ffffff", size: "huge" } } as never });
  assert.equal(settings.activeTool, "pen");
  assert.equal(settings.brushes.pen.color, "#ffffff");
  assert.equal(settings.brushes.pen.size, 3.6);
  assert.equal(settings.brushes.pen.pressure, "strong");
  assert.equal(settings.eraser.mode, "partial");
  assert.equal(settings.eraser.size, 28);
  assert.equal(settings.onboarding.welcomeGuideVersion, 0);
  assert.equal(mergeSettings({ eraser: { mode: "stroke", size: 44 }, selectionMode: "rectangle" }).eraser.mode, "stroke");
  assert.equal(mergeSettings({ eraser: { mode: "stroke", size: 44 }, selectionMode: "rectangle" }).selectionMode, "rectangle");
  assert.equal(mergeSettings({ onboarding: { welcomeGuideVersion: 1 } }).onboarding.welcomeGuideVersion, 1);
  assert.equal(mergeSettings({ onboarding: { welcomeGuideVersion: 999 } }).onboarding.welcomeGuideVersion, 100);
});

test("strong pressure remains smooth and more expressive than soft pressure", () => {
  assert.ok(pressureScale(1, "strong") - pressureScale(0.1, "strong") > pressureScale(1, "soft") - pressureScale(0.1, "soft"));
  const values = stabilizePressure([0.1, 1, 0.1, 1], "strong");
  for (let index = 1; index < values.length; index++) assert.ok(Math.abs(values[index] - values[index - 1]) <= 0.030001);
});

test("centerline smoothing keeps samples, bounds displacement and softens jitter", () => {
  const jitter = [
    { x: 0, y: 0, pressure: 0.2, time: 0 },
    { x: 10, y: 1, pressure: 0.4, time: 10 },
    { x: 20, y: -1, pressure: 0.6, time: 20 },
    { x: 30, y: 0, pressure: 0.8, time: 30 }
  ];
  const jitterBefore = structuredClone(jitter);
  const smoothedJitter = smoothCenterline(jitter);
  assert.deepEqual(jitter, jitterBefore, "smoothing must not mutate persistent samples");
  assert.equal(smoothedJitter.length, jitter.length, "smoothing must not change the sample count");
  assert.deepEqual(
    smoothedJitter.map(({ pressure, time }) => ({ pressure, time })),
    jitter.map(({ pressure, time }) => ({ pressure, time })),
    "smoothing may only move x and y; pressure and time stay as captured"
  );
  assert.equal(smoothedJitter[0].x, jitter[0].x);
  assert.equal(smoothedJitter[0].y, jitter[0].y);
  assert.equal(smoothedJitter[smoothedJitter.length - 1].x, jitter[jitter.length - 1].x);
  assert.equal(smoothedJitter[smoothedJitter.length - 1].y, jitter[jitter.length - 1].y);
  const deviationBefore = Math.abs(jitter[1].y) + Math.abs(jitter[2].y);
  const deviationAfter = Math.abs(smoothedJitter[1].y) + Math.abs(smoothedJitter[2].y);
  assert.ok(deviationAfter < deviationBefore, `small straight-line jitter should soften: ${deviationAfter} vs ${deviationBefore}`);

  const capturedMinY = Math.min(...jitter.map((point) => point.y));
  const capturedMaxY = Math.max(...jitter.map((point) => point.y));
  for (const point of smoothedJitter) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), "smoothed samples must stay finite");
    assert.ok(point.y >= capturedMinY && point.y <= capturedMaxY, "smoothed samples must stay inside the captured stroke bounds");
  }

  const repeat = smoothCenterline(jitter);
  assert.deepEqual(
    repeat.map(({ x, y }) => ({ x, y })),
    smoothedJitter.map(({ x, y }) => ({ x, y })),
    "smoothed output must be deterministic for the same captured samples"
  );
  assert.deepEqual(
    smoothCenterline([{ x: 4, y: 7, pressure: 0.5, time: 0 }]),
    [{ x: 4, y: 7, pressure: 0.5, time: 0 }],
    "strokes below the smoothing threshold stay exactly as captured"
  );
});

test("highlighter uses stable source-over compositing instead of Safari multiply", () => {
  assert.equal(strokeCompositeOperation("highlighter"), "source-over");
  assert.equal(strokeCompositeOperation("pen"), "source-over");
  assert.equal(strokeCompositeOperation("ballpoint"), "source-over");
});

test("laser lifecycle fades and never enters serialized board data", () => {
  const stroke = createLaserStroke({ x: 0, y: 0, pressure: 0.5, time: 0 }, { color: "#f00", size: 5, holdMs: 100, fadeMs: 50, glow: 8 });
  appendLaserPoint(stroke, { x: 1, y: 0, pressure: 0.5, time: 1 });
  stroke.completedAt = 10;
  assert.equal(laserAlpha(stroke, 110), 1);
  assert.equal(laserAlpha(stroke, 135), 0.5);
  assert.equal(isLaserExpired(stroke, 160), true);
  const board = emptyBoard() as ReturnType<typeof emptyBoard> & { laserStrokes?: unknown[] };
  board.laserStrokes = [stroke];
  assert.equal(serializeBoard(board).includes("laser"), false);
});

test("laser controller owns transient input lifecycle and clears on deactivation", () => {
  let now = 100;
  let animationStops = 0;
  const config = { color: "#f00", size: 5, holdMs: 100, fadeMs: 50, glow: 8 };
  const controller = new LaserController(() => config, () => now, () => { animationStops += 1; });
  const input = (x: number) => ({
    pointerId: 7,
    point: { x, y: 0, pressure: 0.5, time: now },
    source: "stylus-touch" as const
  });

  controller.onInputStart(input(0));
  config.color = "#0f0";
  controller.onInputMove(input(10));
  controller.onInputEnd(input(20));
  assert.equal(controller.isDrawing, false);
  assert.equal(controller.visibleStrokes[0].points.length, 3);
  assert.equal(controller.visibleStrokes[0].config.color, "#f00");
  now = 251;
  controller.pruneExpired();
  assert.equal(controller.hasStrokes, false);

  controller.onInputStart(input(30));
  controller.onDeactivate();
  assert.equal(controller.hasStrokes, false);
  assert.equal(controller.isDrawing, false);
  assert.equal(animationStops, 1);
});

test("tool controller registry deactivates before activating the next tool", () => {
  const events: string[] = [];
  const controller = (name: string): ToolController => ({
    onActivate: () => events.push(`${name}:activate`),
    onDeactivate: () => events.push(`${name}:deactivate`),
    onInputStart: () => {},
    onInputMove: () => {},
    onInputEnd: () => {},
    renderOverlay: () => {}
  });
  const registry = new ToolControllerRegistry();
  registry.register("laser", controller("laser"));
  registry.register("pen", controller("pen"));
  registry.activate("laser");
  registry.activate("pen");
  registry.activate("pen");
  registry.deactivate();
  registry.activate("pen");
  assert.deepEqual(events, ["laser:activate", "laser:deactivate", "pen:activate", "pen:deactivate", "pen:activate"]);
});

test("tool controller registry reset clears the active controller for a new board session", () => {
  const events: string[] = [];
  const controller: ToolController = {
    onActivate: () => events.push("activate"),
    onDeactivate: () => events.push("deactivate"),
    onInputStart: () => {},
    onInputMove: () => {},
    onInputEnd: () => {},
    renderOverlay: () => {}
  };
  const registry = new ToolControllerRegistry();
  registry.register("laser", controller);
  registry.activate("laser");
  registry.reset();
  registry.reset();
  registry.activate("laser");
  assert.deepEqual(events, ["activate", "deactivate", "activate"]);
});

test("tool transitions keep selection and eraser cleanup out of the input router", () => {
  assert.deepEqual(planToolTransition("select", "hand", true, true), {
    finishActiveInput: true, cancelActiveSelection: true, persistFinishedInput: false,
    clearSelection: true, clearEraserPreview: true
  });
  assert.deepEqual(planToolTransition("pen", "select", true, true), {
    finishActiveInput: true, cancelActiveSelection: false, persistFinishedInput: true,
    clearSelection: false, clearEraserPreview: true
  });
  assert.deepEqual(planToolTransition("eraser", "eraser", true, true), {
    finishActiveInput: false, cancelActiveSelection: false, persistFinishedInput: true,
    clearSelection: true, clearEraserPreview: false
  });
  assert.equal(planToolTransition("laser", "pen", true, false).persistFinishedInput, false);
});

test("snapshot history remains backward compatible", () => {
  const history = new SnapshotHistory();
  const board = emptyBoard();
  history.push(board);
  board.camera.x = 20;
  const previous = history.undo(board);
  assert.equal(previous?.camera.x, 0);
  assert.equal(history.redo(previous ?? board)?.camera.x, 20);
});

test("command history supports future fine-grained edits", () => {
  const history = new CommandHistory<number>();
  const add: Command<number> = { label: "add", execute: (state) => state + 2, undo: (state) => state - 2 };
  let state = history.execute(add, 1);
  assert.equal(state, 3);
  state = history.undo(state);
  assert.equal(state, 1);
  assert.equal(history.redo(state), 3);
});

test("history memory budget evicts old commands but preserves the newest undo", () => {
  const history = new CommandHistory<number>(50, 12);
  const add = (amount: number, estimatedBytes: number): Command<number> => ({
    label: `add ${amount}`, estimatedBytes,
    execute: (value) => value + amount, undo: (value) => value - amount
  });
  let value = history.execute(add(1, 6), 0);
  value = history.execute(add(2, 6), value);
  value = history.execute(add(3, 6), value);
  assert.deepEqual(history.usage, { undoCount: 2, redoCount: 0, estimatedBytes: 12 });
  value = history.undo(value);
  assert.equal(value, 3);
  assert.deepEqual(history.usage, { undoCount: 1, redoCount: 1, estimatedBytes: 12 });
  value = history.undo(value);
  assert.equal(value, 1);
  value = history.redo(value);
  assert.equal(value, 3);
  value = history.execute(add(10, 24), value);
  assert.equal(value, 13);
  assert.deepEqual(history.usage, { undoCount: 1, redoCount: 0, estimatedBytes: 24 });
  assert.equal(history.undo(value), 3);
});

test("board history adapts existing mutations into chronological commands", () => {
  const history = new BoardHistory();
  let board = emptyBoard();
  history.begin(board, "move");
  board.camera.x = 42;
  history.commit(board);
  board = history.undo(board);
  assert.equal(board.camera.x, 0);
  board = history.redo(board);
  assert.equal(board.camera.x, 42);
  assert.equal(HISTORY_MEMORY_BUDGET_BYTES, 32 * 1024 * 1024);
});

test("external content detection ignores this view's pending write", () => {
  assert.equal(isExternalContent("next", "old", "next"), false);
  assert.equal(isExternalContent("remote", "old", "next"), true);
});

test("serialization whitelists schema-v5 image and revision fields and rejects transient element state", () => {
  const board = emptyBoard();
  const image = imageElement("image", 0) as BoardImage & { previewCache?: unknown };
  image.rotation = 90;
  image.crop = { x: 0.1, y: 0.2, width: 0.7, height: 0.6 };
  image.previewCache = { deviceOnly: true };
  board.elements = [image];
  const raw = serializeBoard(board);
  assert.equal(raw.includes("previewCache"), false);
  assert.equal(raw.includes("\n"), false);
  const parsed = parseBoard(raw);
  assert.equal((parsed.elements[0] as BoardImage).rotation, 90);
  assert.deepEqual((parsed.elements[0] as BoardImage).crop, image.crop);
});

test("v2 image and stroke migrate into one stable paint-order array", () => {
  const board = parseBoard(JSON.stringify({
    schemaVersion: 2,
    strokes: [{ id: "s", type: "stroke", tool: "pen", color: "#000000", size: 2, points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }] }],
    images: [{ id: "i", type: "image", path: "assets/i.png", x: 0, y: 0, width: 100, height: 50 }]
  }));
  assert.deepEqual(board.elements.map((element) => element.id), ["i", "s"]);
});

test("selection geometry supports stroke movement and precise hit testing", () => {
  const now = new Date().toISOString();
  const source: Stroke = { id: "s", type: "stroke", createdAt: now, updatedAt: now, tool: "pen", color: "#000000", size: 2, points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }, { x: 10, y: 0, pressure: 0.5, time: 1 }] };
  const moved = structuredClone(source);
  assert.equal(hitTestElement(source, { x: 5, y: 1 }, 1), true);
  assert.equal(hitTestElement(source, { x: 5, y: 20 }, 1), false);
  translateElement(moved, source, 5, 7);
  assert.deepEqual(elementBounds(moved), { minX: 4, minY: 6, maxX: 16, maxY: 8 });
});

test("image corner resizing preserves aspect ratio and opposite corner", () => {
  const now = new Date().toISOString();
  const source: BoardImage = { id: "i", type: "image", createdAt: now, updatedAt: now, path: "assets/i.png", x: 10, y: 20, width: 100, height: 50, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } };
  const resized = structuredClone(source);
  resizeImageFromHandle(resized, source, "se", { x: 210, y: 120 }, 20);
  assert.equal(resized.width / resized.height, 2);
  assert.equal(resized.x, 10);
  assert.equal(resized.y, 20);
});

test("rotated image bounds and hit testing use its transformed geometry", () => {
  const image = imageElement("rotated", 0);
  image.width = 100;
  image.height = 20;
  image.rotation = 90;
  const bounds = elementBounds(image);
  assert.ok(Math.abs(bounds.minX - 40) < 1e-6);
  assert.ok(Math.abs(bounds.maxX - 60) < 1e-6);
  assert.equal(hitTestElement(image, { x: 50, y: 45 }, 0), true);
  assert.equal(hitTestElement(image, { x: 10, y: 10 }, 0), false);
});

test("image crop and reset preserve source fractions and recover full geometry", () => {
  const image = imageElement("crop", 0);
  image.width = 100;
  image.height = 80;
  const cropped = cropImage(image, { left: 0.1, right: 0.2, top: 0.25, bottom: 0 });
  assert.deepEqual(cropped.crop, { x: 0.1, y: 0.25, width: 0.7, height: 0.75 });
  assert.equal(cropped.width, 70);
  assert.equal(cropped.height, 60);
  const reset = resetImageCrop(cropped);
  assert.deepEqual(reset.crop, { x: 0, y: 0, width: 1, height: 1 });
  assert.ok(Math.abs(reset.x - image.x) < 1e-6);
  assert.ok(Math.abs(reset.y - image.y) < 1e-6);
  assert.ok(Math.abs(reset.width - image.width) < 1e-6);
  assert.ok(Math.abs(reset.height - image.height) < 1e-6);
  assert.equal(rotateImage(image, -90).rotation, 270);
});

test("image crop and rotation handles follow the image rotation", () => {
  const image = imageElement("handles", 10);
  image.y = 20;
  image.width = 100;
  image.height = 60;
  assert.deepEqual(imageCropHandlePoints(image), {
    nw: { x: 10, y: 20 }, n: { x: 60, y: 20 }, ne: { x: 110, y: 20 }, e: { x: 110, y: 50 },
    se: { x: 110, y: 80 }, s: { x: 60, y: 80 }, sw: { x: 10, y: 80 }, w: { x: 10, y: 50 }
  });
  image.rotation = 90;
  const rotated = imageCropHandlePoints(image);
  assert.ok(Math.abs(rotated.n.x - 90) < 1e-6);
  assert.ok(Math.abs(rotated.n.y - 50) < 1e-6);
  const rotation = imageRotationHandlePoint(image, 30);
  assert.ok(Math.abs(rotation.x - 120) < 1e-6);
  assert.ok(Math.abs(rotation.y - 50) < 1e-6);
});

test("crop handles update source fractions, geometry and minimum size", () => {
  const image = imageElement("crop-handles", 0);
  image.width = 100;
  image.height = 80;
  const left = cropImageFromHandle(image, "w", { x: 20, y: 40 }, 24);
  assert.deepEqual(left.crop, { x: 0.2, y: 0, width: 0.8, height: 1 });
  assert.deepEqual({ x: left.x, y: left.y, width: left.width, height: left.height }, { x: 20, y: 0, width: 80, height: 80 });
  const corner = cropImageFromHandle(image, "se", { x: 70, y: 50 }, 24);
  assert.deepEqual(corner.crop, { x: 0, y: 0, width: 0.7, height: 0.625 });
  const clamped = cropImageFromHandle(image, "nw", { x: 99, y: 79 }, 24);
  assert.ok(Math.abs(clamped.width - 24) < 1e-6);
  assert.ok(Math.abs(clamped.height - 24) < 1e-6);
});

test("free rotation follows the pointer around the image center", () => {
  const image = imageElement("rotate-free", 0);
  image.width = 100;
  image.height = 80;
  assert.equal(rotateImageToPoint(image, { x: 50, y: -20 }).rotation, 0);
  assert.equal(rotateImageToPoint(image, { x: 120, y: 40 }).rotation, 90);
  assert.equal(rotateImageToPoint(image, { x: 50, y: 100 }).rotation, 180);
});

test("layer ordering preserves the relative order of a multi-selection", () => {
  const now = new Date().toISOString();
  const elements: BoardImage[] = ["a", "b", "c", "d"].map((id) => ({ id, type: "image", createdAt: now, updatedAt: now, path: `${id}.png`, x: 0, y: 0, width: 10, height: 10, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } }));
  assert.deepEqual(reorderElements(elements, new Set(["b", "c"]), "front").map((element) => element.id), ["a", "d", "b", "c"]);
  assert.deepEqual(reorderElements(elements, new Set(["b", "c"]), "back").map((element) => element.id), ["b", "c", "a", "d"]);
  assert.deepEqual(reorderElements(elements, new Set(["b"]), "forward").map((element) => element.id), ["a", "c", "b", "d"]);
});

test("alignment and distribution preserve relative element sizes", () => {
  const elements = [imageElement("a", 0), imageElement("b", 30), imageElement("c", 100)];
  const ids = new Set(elements.map((element) => element.id));
  const aligned = alignElements(elements, ids, "top") as BoardImage[];
  assert.deepEqual(aligned.map((element) => element.y), [0, 0, 0]);
  const distributed = distributeElements(elements, ids, "horizontal") as BoardImage[];
  assert.ok(Math.abs(distributed[1].x - 50) < 1e-6);
  assert.deepEqual(distributed.map((element) => element.width), [10, 10, 10]);
});

test("freeform lasso selects enclosed strokes and images", () => {
  const now = new Date().toISOString();
  const image: BoardImage = { id: "i", type: "image", createdAt: now, updatedAt: now, path: "i.png", x: 2, y: 2, width: 4, height: 4, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } };
  const lasso = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.equal(elementIntersectsLasso(image, lasso), true);
  assert.equal(elementIntersectsLasso(lineStroke("crossing", -20, 20), [{ x: -5, y: -5 }, { x: 5, y: -5 }, { x: 5, y: 5 }, { x: -5, y: 5 }]), true);
});

test("rectangle selection intersects crossing strokes and enclosed images", () => {
  const image = imageElement("inside", 2);
  const crossing = lineStroke("crossing", -20, 20);
  const bounds = { minX: -5, minY: -5, maxX: 5, maxY: 5 };
  assert.equal(elementIntersectsBounds(image, bounds), true);
  assert.equal(elementIntersectsBounds(crossing, bounds), true);
  const rotated = imageElement("rotated-miss", 0);
  rotated.y = 45;
  rotated.width = 100;
  rotated.height = 10;
  rotated.rotation = 45;
  assert.equal(elementIntersectsBounds(rotated, { minX: 12, minY: 85, maxX: 15, maxY: 88 }), false);
});

test("iPad stylus classification keeps pen authoritative and rejects ordinary touch", () => {
  assert.equal(isStylusPointer({ pointerType: "pen", width: 20, height: 20, pressure: 0.5 }), true);
  assert.equal(isStylusPointer({ pointerType: "touch", width: 1, height: 1, pressure: 0.3 }), true);
  assert.equal(isStylusPointer({ pointerType: "touch", width: 12, height: 12, pressure: 0.5 }), false);
});

test("confirmed iPad Pencil accepts delayed or fixed pressure without accepting a palm", () => {
  const touch = (radius: number, force: number) => ({
    identifier: 9,
    radiusX: radius,
    radiusY: radius,
    force
  }) as Touch;
  const list = (items: Touch[]) => ({
    length: items.length,
    item: (index: number) => items[index] ?? null,
    [Symbol.iterator]: function* () { yield* items; }
  }) as unknown as TouchList;

  assert.equal(findStylusTouch(list([touch(1, 0)])), null);
  assert.equal(findStylusTouch(list([touch(1, 0)]), true)?.identifier, 9);
  assert.equal(findStylusTouch(list([touch(1, 0.5)]), true)?.identifier, 9);
  assert.equal(findStylusTouch(list([touch(12, 0)]), true), null);
});

test("iPad recovers an orphaned Stylus Touch only after its identifier leaves all touch lists", () => {
  const touch = (identifier: number) => ({ identifier }) as Touch;
  const list = (items: Touch[]) => ({
    length: items.length,
    item: (index: number) => items[index] ?? null,
    [Symbol.iterator]: function* () { yield* items; }
  }) as unknown as TouchList;

  assert.equal(shouldRecoverMissingStylus(list([]), list([]), 9), true);
  assert.equal(shouldRecoverMissingStylus(list([touch(9)]), list([touch(3)]), 9), false);
  assert.equal(shouldRecoverMissingStylus(list([]), list([touch(9)]), 9), false);
});

test("iPad input modes are mutually exclusive instead of mixing Pointer and Touch", () => {
  assert.equal(usesNativeStylusTouch(true, "native-touch"), true);
  assert.equal(usesNativeStylusTouch(true, "pointer-capture"), false);
  assert.equal(usesNativeStylusTouch(false, "native-touch"), false);
  assert.equal(usesCanvasPointerCapture(true, "pointer-capture"), true);
  assert.equal(usesCanvasPointerCapture(true, "native-touch"), false);
  assert.equal(usesCanvasPointerCapture(false, "pointer-capture"), false);
});

test("input flight recorder is bounded, resettable and exports state transitions", () => {
  const recorder = new InputFlightRecorder(2);
  recorder.record(1, "first", "a", "idle");
  recorder.record(2, "second", "b", "touch=9");
  recorder.record(3, "third", "c", "idle");
  const report = recorder.report({ version: "test", iosApp: true });
  assert.equal(recorder.size, 2);
  assert.equal(report.includes("first"), false);
  assert.equal(report.includes("second"), true);
  assert.equal(report.includes("touch=9"), true);
  recorder.reset();
  assert.equal(recorder.size, 0);
});

test("input flight recorder preserves chronological order after repeated ring rollover", () => {
  const recorder = new InputFlightRecorder(3);
  for (let sequence = 1; sequence <= 8; sequence += 1) {
    recorder.record(sequence, `event-${sequence}`, "details", "idle");
  }
  const report = recorder.report({ version: "test" });
  assert.equal(report.includes("event-5"), false);
  assert.ok(report.indexOf("event-6") < report.indexOf("event-7"));
  assert.ok(report.indexOf("event-7") < report.indexOf("event-8"));
});

test("tool input metrics aggregate starts, completions and recoveries without tracking moves", () => {
  const metrics = new InputToolMetrics();
  const pen = metrics.recordStart("pen", "pointer");
  metrics.recordCompletion(pen);
  metrics.recordRecovery("pen", "pointer-move");
  metrics.recordRecovery("ballpoint", "stylus-touch-fallback");
  const ballpoint = metrics.recordStart("ballpoint", "touch");
  metrics.recordCompletion(ballpoint);
  assert.equal(metrics.recordStart("eraser", "pointer"), null);

  const snapshot = metrics.snapshot();
  assert.deepEqual(snapshot.pen, {
    starts: 1,
    completions: 1,
    pointerStarts: 1,
    touchStarts: 0,
    pointerMoveRecoveries: 1,
    stylusTouchFallbacks: 0
  });
  assert.equal(snapshot.ballpoint.touchStarts, 1);
  assert.equal(snapshot.ballpoint.stylusTouchFallbacks, 1);
  assert.equal(metrics.reportSummary().includes("ballpoint[start=1,complete=1,pointer=0,touch=1"), true);

  metrics.reset();
  assert.equal(metrics.snapshot().pen.starts, 0);
  assert.equal(metrics.compactSummary(), `${t("diag.toolShortPen")} 0/0 · ${t("diag.toolShortBallpoint")} 0/0 · ${t("diag.toolShortHighlighter")} 0/0 · ${t("diag.toolShortLaser")} 0/0`);
});

function imageElement(id: string, x: number): BoardImage {
  const now = new Date().toISOString();
  return { id, type: "image", createdAt: now, updatedAt: now, path: `${id}.png`, x, y: 0, width: 10, height: 10, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } };
}

function lineStroke(id: string, startX: number, endX: number): Stroke {
  const now = new Date().toISOString();
  return {
    id,
    type: "stroke",
    createdAt: now,
    updatedAt: now,
    tool: "pen",
    color: "#000000",
    size: 2,
    points: [
      { x: startX, y: 0, pressure: 0.2, time: 0 },
      { x: endX, y: 0, pressure: 0.8, time: 100 }
    ]
  };
}

test("local eraser splits a sparse stroke at exact circle intersections", () => {
  const stroke = lineStroke("source", 0, 100);
  let fragmentNumber = 0;
  const result = eraseStrokeAt(stroke, { x: 50, y: 0 }, 9, () => `fragment-${++fragmentNumber}`);
  assert.equal(result.changed, true);
  assert.equal(result.fragments.length, 2);
  assert.equal(result.fragments[0].id, "source");
  assert.equal(result.fragments[1].id, "fragment-1");
  const firstEnd = result.fragments[0].points[result.fragments[0].points.length - 1];
  assert.ok(Math.abs(firstEnd.x - 40) < 1e-6);
  assert.ok(Math.abs(result.fragments[1].points[0].x - 60) < 1e-6);
  assert.ok(Math.abs(firstEnd.pressure - 0.44) < 1e-6);
  assert.ok(Math.abs(result.fragments[1].points[0].pressure - 0.56) < 1e-6);
});

test("local eraser preserves misses and removes a covered dot", () => {
  const stroke = lineStroke("source", 0, 10);
  const miss = eraseStrokeAt(stroke, { x: 100, y: 100 }, 10, () => "unused");
  assert.equal(miss.changed, false);
  assert.equal(miss.fragments[0], stroke);
  const dot = { ...structuredClone(stroke), points: [stroke.points[0]] };
  assert.deepEqual(eraseStrokeAt(dot, { x: 0, y: 0 }, 2, () => "unused").fragments, []);
});

test("whole-stroke eraser switches between hit removal and miss preservation", () => {
  const stroke = lineStroke("source", 0, 100);
  assert.equal(eraseWholeStrokeAt(stroke, { x: 50, y: 1 }, 2).fragments.length, 0);
  const miss = eraseWholeStrokeAt(stroke, { x: 50, y: 50 }, 2);
  assert.equal(miss.changed, false);
  assert.equal(miss.fragments[0], stroke);
});

test("group scaling moves images and strokes around one shared anchor", () => {
  const image = imageElement("image", 10);
  const stroke = lineStroke("stroke", 30, 40);
  const scaledImage = structuredClone(image);
  const scaledStroke = structuredClone(stroke);
  scaleElementFromAnchor(scaledImage, image, { x: 0, y: 0 }, 2);
  scaleElementFromAnchor(scaledStroke, stroke, { x: 0, y: 0 }, 2);
  assert.deepEqual({ x: scaledImage.x, width: scaledImage.width }, { x: 20, width: 20 });
  assert.deepEqual(scaledStroke.points.map((point) => point.x), [60, 80]);
  assert.equal(scaledStroke.size, 4);
});

test("eraser path sampling fills gaps between sparse input events", () => {
  const samples = sampleEraserPath({ x: 0, y: 0 }, { x: 30, y: 0 }, 7);
  assert.deepEqual(samples[samples.length - 1], { x: 30, y: 0 });
  let previous = { x: 0, y: 0 };
  for (const sample of samples) {
    assert.ok(Math.hypot(sample.x - previous.x, sample.y - previous.y) <= 7);
    previous = sample;
  }
});

test("one local eraser gesture is restored by one board-history undo", () => {
  const history = new BoardHistory();
  let board = emptyBoard();
  const unrelated = imageElement("unrelated", 300);
  board.elements = [lineStroke("source", 0, 100), unrelated];
  history.beginElements(board, "local erase");
  const erased = eraseStrokeAt(board.elements[0] as Stroke, { x: 50, y: 0 }, 9, () => "fragment");
  board.elements = [...erased.fragments, unrelated];
  history.commit(board);
  assert.equal(board.elements.length, 3);
  assert.equal(history.usage.undoCount, 1);
  board = history.undo(board);
  assert.equal(board.elements.length, 2);
  assert.deepEqual((board.elements[0] as Stroke).points.map((point) => point.x), [0, 100]);
  assert.equal(board.elements[1], unrelated);
  board = history.redo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["source", "fragment", "unrelated"]);
  assert.equal(board.elements[2], unrelated);
});

test("recovering images records only inserted elements as one undo step", () => {
  const history = new BoardHistory();
  let board = emptyBoard();
  const existing = lineStroke("existing", 0, 20);
  const recovered = [imageElement("recovered-a", 10), imageElement("recovered-b", 30)];
  board.elements = [existing];
  history.beginElements(board, "recover images");
  board.elements.push(...recovered);
  history.commit(board);
  assert.equal(history.usage.undoCount, 1);
  board = history.undo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing"]);
  assert.equal(board.elements[0], existing);
  board = history.redo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing", "recovered-a", "recovered-b"]);
});

test("a no-op element gesture consumes no history memory", () => {
  const history = new BoardHistory();
  const board = emptyBoard();
  board.elements.push(lineStroke("untouched", 0, 10));
  history.beginElements(board);
  history.commit(board);
  assert.deepEqual(history.usage, { undoCount: 0, redoCount: 0, estimatedBytes: 0 });
});

test("element history snapshots a camera change without retaining a mutable camera reference", () => {
  const history = new BoardHistory();
  let board = emptyBoard();
  history.beginElements(board);
  board.camera.x = 42;
  history.commit(board);
  board.camera.x = 80;
  board = history.undo(board);
  assert.equal(board.camera.x, 0);
  board = history.redo(board);
  assert.equal(board.camera.x, 42);
});

test("SelectionController cancels an interrupted drag without leaving partial data", () => {
  const elements = [imageElement("a", 0)];
  const selection = new SelectionController();
  selection.start(elements, elements, 1, { x: 5, y: 5 }, 1, false);
  assert.equal(selection.update(elements, { x: 25, y: 5 }, 1), true);
  assert.equal(elements[0].x, 20);
  assert.equal(selection.cancel(elements), true);
  assert.equal(elements[0].x, 0);
});

test("SelectionController produces a compact before/after edit only on completion", () => {
  const elements = [imageElement("a", 0), imageElement("b", 100)];
  const selection = new SelectionController();
  selection.start(elements, elements, 1, { x: 5, y: 5 }, 1, false);
  const edit = selection.finish(elements, { x: 15, y: 5 }, 1);
  assert.equal(edit?.before.length, 1);
  assert.equal(edit?.after[0].type === "image" ? edit.after[0].x : -1, 10);
});

test("SelectionController supports rectangle selection and multi-element resize", () => {
  const elements = [imageElement("a", 0), imageElement("b", 30), imageElement("far", 200)];
  const selection = new SelectionController();
  selection.start(elements, [], 1, { x: -5, y: -5 }, 1, false, "rectangle");
  selection.update(elements, { x: 50, y: 20 }, 1);
  selection.finish(elements, { x: 50, y: 20 }, 1);
  assert.deepEqual([...selection.selectedIds], ["a", "b"]);

  selection.start(elements, [], 2, { x: 40, y: 10 }, 1, false, "rectangle");
  const edit = selection.finish(elements, { x: 80, y: 20 }, 1);
  assert.equal(edit?.before.length, 2);
  assert.ok((elements[0] as BoardImage).width > 10);
  assert.ok((elements[1] as BoardImage).x > 30);
});

test("SelectionController records one crop edit and restores a cancelled crop", () => {
  const image = imageElement("crop-controller", 0);
  image.width = 100;
  image.height = 80;
  const elements = [image];
  const selection = new SelectionController();
  selection.setSelected([image.id]);
  selection.setImageEditMode("crop");
  selection.start(elements, elements, 1, { x: 0, y: 40 }, 1, false);
  assert.equal(selection.dragView?.kind, "crop");
  const edit = selection.finish(elements, { x: 20, y: 40 }, 1);
  assert.equal(edit?.before.length, 1);
  assert.equal((edit?.after[0] as BoardImage).crop.x, 0.2);

  selection.setImageEditMode("crop");
  const current = elements[0] as BoardImage;
  selection.start(elements, elements, 2, imageCropHandlePoints(current).e, 1, false);
  selection.update(elements, { x: 60, y: 40 }, 1);
  assert.equal(selection.cancel(elements), true);
  assert.equal((elements[0] as BoardImage).width, 80);
});

test("SelectionController supports free rotation and blocks locked image editing", () => {
  const image = imageElement("rotate-controller", 0);
  image.width = 100;
  image.height = 80;
  const elements = [image];
  const selection = new SelectionController();
  selection.setSelected([image.id]);
  selection.setImageEditMode("rotate");
  selection.start(elements, elements, 1, imageRotationHandlePoint(image, 34), 1, false);
  assert.equal(selection.dragView?.kind, "rotate");
  const edit = selection.finish(elements, { x: 120, y: 40 }, 1);
  assert.equal((edit?.after[0] as BoardImage).rotation, 90);

  image.locked = true;
  selection.setImageEditMode("crop");
  selection.start(elements, elements, 2, imageCropHandlePoints(image).n, 1, false);
  assert.notEqual(selection.dragView?.kind, "crop");
  assert.equal(selection.update(elements, { x: 50, y: 20 }, 1), false);
});

test("element commands undo edits without cloning unrelated board elements", () => {
  let board = emptyBoard();
  board.elements = [imageElement("a", 0), imageElement("b", 100)];
  const moved = structuredClone(board.elements[0]) as BoardImage;
  moved.x = 30;
  const update = new UpdateElementsCommand([board.elements[0]], [moved]);
  board = update.execute(board);
  assert.equal((board.elements[0] as BoardImage).x, 30);
  board = update.undo(board);
  assert.equal((board.elements[0] as BoardImage).x, 0);

  const inserted = imageElement("c", 200);
  const insert = new InsertElementsCommand([{ index: 1, element: inserted }]);
  board = insert.execute(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["a", "c", "b"]);
  board = insert.undo(board);
  const remove = new DeleteElementsCommand([{ index: 0, element: board.elements[0] }]);
  board = remove.execute(board);
  board = remove.undo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["a", "b"]);

  const reorder = new ReorderElementsCommand(["a", "b"], ["b", "a"]);
  board = reorder.execute(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["b", "a"]);
  board = reorder.undo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["a", "b"]);
});

test("board history records an applied element edit as one undoable command", () => {
  const history = new BoardHistory();
  let board = emptyBoard();
  board.elements = [imageElement("a", 0), imageElement("b", 100)];
  const moved = structuredClone(board.elements[0]) as BoardImage;
  moved.x = 40;
  const command = new UpdateElementsCommand([board.elements[0]], [moved]);
  board = command.execute(board);
  history.recordApplied(command);

  board = history.undo(board);
  assert.equal((board.elements[0] as BoardImage).x, 0);
  assert.equal((board.elements[1] as BoardImage).x, 100);
  board = history.redo(board);
  assert.equal((board.elements[0] as BoardImage).x, 40);
  assert.equal((board.elements[1] as BoardImage).x, 100);
});

test("completed strokes use element history and preserve later unrelated content", () => {
  const history = new BoardHistory();
  const existing = imageElement("existing", 0);
  const stroke = lineStroke("new-stroke", 0, 10);
  let board = emptyBoard();
  board.elements = [existing, stroke];
  history.recordApplied(new InsertElementsCommand([{ index: 1, element: stroke }], "书写笔迹"));

  const later = imageElement("later", 20);
  board.elements.push(later);
  board = history.undo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing", "later"]);
  assert.equal(board.elements[1], later);
  board = history.redo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing", "new-stroke", "later"]);
});

test("imported images use element history and preserve later edits on undo", () => {
  const history = new BoardHistory();
  const existing = imageElement("existing", 0);
  const imported = [imageElement("import-a", 10), imageElement("import-b", 20)];
  let board = emptyBoard();
  board.elements = [existing, ...imported];
  history.recordApplied(new InsertElementsCommand(imported.map((element, index) => ({ index: index + 1, element })), "导入图片"));

  const later = imageElement("later", 30);
  board.elements.push(later);
  board = history.undo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing", "later"]);
  assert.equal(board.elements[1], later);
  board = history.redo(board);
  assert.deepEqual(board.elements.map((element) => element.id), ["existing", "import-a", "import-b", "later"]);
});

test("R01 undo and redo own only successful inserts, including collisions with existing IDs", () => {
  const original = lineStroke("A", 0, 10);
  const board = { ...emptyBoard(), elements: [original] };
  const command = new InsertElementsCommand([
    { index: 0, element: lineStroke("A", 30, 40) },
    { index: 1, element: lineStroke("B", 50, 60) }
  ]);
  const after = command.execute(board);
  assert.deepEqual(after.elements.map(e => e.id), ["A", "B"]);
  const undone = command.undo(after);
  assert.deepEqual(undone.elements, [original]);
  assert.deepEqual(command.undo(command.execute(undone)).elements, [original]);
  const candidates: string[] = [];
  const id = makeId(versionStrokeId("stroke", true), {
    has: candidate => candidates.push(candidate) === 1
  });
  assert.equal(candidates.length, 2);
  assert.ok(candidates.every(isPaperStroke));
  assert.equal(id, candidates[1]);
  if (typeof globalThis.crypto?.randomUUID === "function") {
    assert.match(id, /^stroke-ink-p1-stroke-[a-f0-9-]{36}$/);
  }
});

test("R05 spatial index tracks scaled stroke widths across edits and rebuilds", () => {
  const index = new ElementSpatialIndex();
  const stroke = lineStroke("wide", 0, 100);
  index.rebuild([stroke]);
  assert.ok(index.has(stroke.id));
  index.upsert({ ...stroke, size: 420 });
  assert.equal(index.maxStrokeWidth, 420);
  index.replace(stroke.id, [lineStroke("fragment", 0, 10)]);
  assert.ok(!index.has(stroke.id) && index.has("fragment"));
  assert.ok(index.maxStrokeWidth >= 2);
  index.rebuild([stroke]);
  assert.equal(index.maxStrokeWidth, 2);
});

test("spatial index returns only elements intersecting queried cells", () => {
  const elements = [imageElement("near", 0), imageElement("far", 2000)];
  const index = new ElementSpatialIndex(100);
  index.rebuild(elements);
  assert.deepEqual(index.query(elements, { minX: -20, minY: -20, maxX: 50, maxY: 50 }).map((element) => element.id), ["near"]);
  elements[0].x = 1000;
  index.upsert(elements[0]);
  assert.deepEqual(index.query(elements, { minX: -20, minY: -20, maxX: 50, maxY: 50 }), []);
  assert.equal(index.query(elements, { minX: 990, minY: -20, maxX: 1050, maxY: 50 })[0], elements[0]);
});

test("spatial index keeps layer order through eraser splits and selected offscreen elements", () => {
  const before = [imageElement("bottom", 0), lineStroke("stroke", 0, 40), imageElement("top", 20)];
  const index = new ElementSpatialIndex(20);
  index.rebuild(before);
  const first = lineStroke("stroke", 0, 10);
  const second = lineStroke("fragment", 30, 40);
  const after = [before[0], first, second, before[2]];
  index.replace("stroke", [first, second]);
  const region = { minX: -10, minY: -10, maxX: 60, maxY: 20 };
  assert.deepEqual(index.query(after, region).map((element) => element.id), after.map((element) => element.id));
  assert.equal(index.query(after, region)[0], before[0]);

  const offscreen = { minX: 1000, minY: 1000, maxX: 1010, maxY: 1010 };
  assert.deepEqual(index.query(after, offscreen, new Set(["top", "bottom"])).map((element) => element.id), ["bottom", "top"]);
  index.replace("stroke", []);
  assert.deepEqual(index.query([before[0], second, before[2]], region).map((element) => element.id), ["bottom", "fragment", "top"]);
});

test("spatial index bounds its cell scan for enormous viewports", () => {
  const elements = [imageElement("left", -2000), imageElement("right", 2000)];
  const index = new ElementSpatialIndex(10);
  index.rebuild(elements);
  const hugeViewport = { minX: -1_000_000, minY: -1_000_000, maxX: 1_000_000, maxY: 1_000_000 };
  assert.deepEqual(index.query(elements, hugeViewport).map((element) => element.id), ["left", "right"]);
});

test("spatial index matches a full scan for rotated and globally indexed images", () => {
  const rotated = imageElement("rotated", 0);
  rotated.width = 100;
  rotated.height = 30;
  rotated.rotation = 45;
  const huge = imageElement("huge", -100000);
  huge.width = 200000;
  huge.height = 200000;
  const elements = [rotated, imageElement("far", 3000), huge];
  const index = new ElementSpatialIndex(10);
  index.rebuild(elements);
  const viewports = [
    { minX: -20, minY: -20, maxX: 100, maxY: 100 },
    { minX: 2990, minY: -10, maxX: 3020, maxY: 40 },
    { minX: 200001, minY: 200001, maxX: 200010, maxY: 200010 }
  ];
  for (const viewport of viewports) {
    const expected = elements.filter((element) => boundsIntersect(elementBounds(element), viewport));
    assert.deepEqual(index.query(elements, viewport).map((element) => element.id), expected.map((element) => element.id));
  }
});

test("spatial index safely handles an element spanning thousands of cells", () => {
  const huge = imageElement("huge", -100000);
  huge.width = 200000;
  huge.height = 200000;
  const index = new ElementSpatialIndex(10);
  index.rebuild([huge]);
  assert.equal(index.query([huge], { minX: 0, minY: 0, maxX: 10, maxY: 10 })[0]?.id, "huge");
});

test("repairDamagedBoard rescues valid data from malformed legacy JSON and returns null on garbage", () => {
  assert.equal(repairDamagedBoard("not json at all"), null);
  assert.equal(repairDamagedBoard("[]"), null);
  const damaged = JSON.stringify({
    schemaVersion: 5,
    camera: { x: 12, y: 34, zoom: 1.5 },
    extraUnknown: true,
    elements: [
      {
        id: "s1", type: "stroke", tool: "pen", color: "#111111", size: 3, opacity: 1,
        points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }, { x: "bad", y: 5, pressure: 0.5, time: 10 }, { x: 20, y: 10, pressure: 0.6, time: 20 }]
      },
      { id: "s1", type: "image", path: "Boards/ok.png", x: 10, y: 10, width: 100, height: 80, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } },
      { id: "bad-img", type: "image", path: "../escape.png", x: 0, y: 0, width: 10, height: 10 }
    ]
  });
  const repaired = repairDamagedBoard(damaged);
  assert.ok(repaired);
  assert.ok(repaired);
  assert.equal(repaired.board.elements.length, 2);
  const stroke = repaired.board.elements[0] as Stroke;
  assert.equal(stroke.points.length, 2);
  assert.notEqual(repaired.board.elements[0].id, repaired.board.elements[1].id);
  assert.ok(repaired.warnings.length >= 3);
  const roundTrip = parseBoard(serializeBoard(repaired.board));
  assert.equal(roundTrip.elements.length, 2);
});

test("parseBoardWithSourceVersion returns original schema version in one pass and serializeBoard cache stays exact", () => {
  const legacy = JSON.stringify({
    schemaVersion: 2,
    camera: { x: 1, y: 2, zoom: 1 },
    strokes: [{ id: "s1", type: "stroke", tool: "pen", color: "#123456", size: 3, points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }, { x: 10, y: 10, pressure: 0.6, time: 10 }] }],
    images: []
  });
  const result = parseBoardWithSourceVersion(legacy);
  assert.equal(result.sourceSchemaVersion, 2);
  assert.equal(result.board.schemaVersion, SCHEMA_VERSION);

  const first = serializeBoard(result.board);
  const second = serializeBoard(result.board);
  assert.equal(second, first);

  const stroke = result.board.elements[0] as Stroke;
  stroke.color = "#abcdef";
  if (stroke.brush) stroke.brush.color = "#abcdef";
  const mutated = serializeBoard(result.board);
  assert.ok(mutated.includes("#abcdef"));
  assert.ok(!mutated.includes("#123456"));
  assert.equal(JSON.stringify(parseBoard(mutated)), serializeBoard(parseBoard(mutated)));
});

test("recognizeHoldShape snaps lines, circles, rectangles and rejects casual scribbles", () => {
  const line = Array.from({ length: 12 }, (_, i) => ({ x: i * 15, y: Math.sin(i) * 1.2, pressure: 0.5, time: i * 10 }));
  assert.equal(recognizeHoldShape(line)?.kind, "line");

  const circle = Array.from({ length: 32 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 31;
    return { x: 100 + Math.cos(a) * 60, y: 100 + Math.sin(a) * 60, pressure: 0.4, time: i * 10 };
  });
  assert.equal(recognizeHoldShape(circle)?.kind, "ellipse");

  const rect: Array<{ x: number; y: number; pressure: number; time: number }> = [];
  const corners = [[0, 0], [160, 0], [160, 100], [0, 100], [0, 0]];
  for (let side = 0; side < 4; side++) {
    const [x1, y1] = corners[side];
    const [x2, y2] = corners[side + 1];
    for (let s = 0; s < 6; s++) {
      const t = s / 6;
      rect.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, pressure: 0.5, time: rect.length * 8 });
    }
  }
  rect.push({ x: 0, y: 0, pressure: 0.5, time: rect.length * 8 });
  const rectangle = recognizeHoldShape(rect);
  assert.equal(rectangle?.kind, "rectangle");
  const arrow = recognizeHoldShape([[0, 0], [100, 0], [200, 0], [300, 0], [260, 30], [300, 0], [260, -30]]
    .map(([x, y], time) => ({ x, y, time, pressure: 0.5 })));
  assert.equal(arrow?.kind, "arrow");
  for (const shape of [rectangle, arrow]) {
    assert.ok(shape && shape.points.every((p, i, pts) => !i || p.time > pts[i - 1].time), "snap segments keep increasing time");
  }

  const scribble = Array.from({ length: 24 }, (_, i) => ({ x: i * 8, y: (i % 2 === 0 ? -25 : 25), pressure: 0.5, time: i * 10 }));
  assert.equal(recognizeHoldShape(scribble), null);
});

test("arrangeElementsInGrid lays out unlocked selected items cleanly and supports undo", () => {
  const elements = [
    { ...imageElement("a", 10), y: 10 },
    { ...imageElement("b", 40), y: 20 },
    { ...imageElement("c", 20), y: 80 },
    { ...imageElement("d", 50), y: 90 }
  ];
  const selected = new Set(["a", "b", "c", "d"]);
  const result = arrangeElementsInGrid(elements, selected, { gap: 24 });
  assert.ok(result);
  assert.equal(result.before.length, 4);
  assert.equal(result.after.length, 4);
  const first = result.after[0] as BoardImage;
  const second = result.after[1] as BoardImage;
  const third = result.after[2] as BoardImage;
  assert.equal(first.x, 10);
  assert.equal(first.y, 10);
  assert.equal(second.x, 10 + first.width + 24);
  assert.equal(second.y, 10);
  assert.equal(third.x, 10);
  assert.equal(third.y, 10 + first.height + 24);

  const lockedOnly = [{ ...imageElement("l1", 0), locked: true }, { ...imageElement("l2", 50), locked: true }];
  assert.equal(arrangeElementsInGrid(lockedOnly, new Set(["l1", "l2"])), null);
});

test("export planner clamps oversized canvases and PDF builder outputs valid PDF 1.4 structure", () => {
  const huge = { ...imageElement("h", 0), width: 10000, height: 5000 };
  const plan = planExportDimensions([huge], 3);
  assert.ok(plan);
  assert.ok(plan.pixelWidth <= 8192);
  assert.ok(plan.pixelHeight <= 8192);

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildSinglePagePdfFromJpeg(fakeJpeg, 200, 100, 200, 100);
  const text = new TextDecoder().decode(pdf);
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.includes("/DCTDecode"));
  assert.ok(text.includes("xref\n0 6\n"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
});

test("paper settings merge safely and cycle deterministically", () => {
  const merged = mergeSettings({ paper: { pattern: "invalid" as never, tone: "warm" }, holdToShape: false });
  assert.equal(merged.paper.pattern, "grid");
  assert.equal(merged.paper.tone, "warm");
  assert.equal(merged.holdToShape, false);
  assert.equal(nextPaperPattern("grid"), "dots");
  assert.equal(nextPaperPattern("dots"), "ruled");
  assert.equal(nextPaperPattern("ruled"), "plain");
  assert.equal(nextPaperPattern("plain"), "grid");
});

test("recolorSelectedStrokes and scaleSelectedStrokesSize update unlocked strokes cleanly", () => {
  const mk = (id: string, x: number, color: string, size: number, locked?: boolean): Stroke => ({
    id, type: "stroke", tool: "pen", color, size, opacity: 1, locked,
    createdAt: "2026-12-24T00:00:00.000Z", updatedAt: "2026-12-24T00:00:00.000Z",
    brush: { kind: "pen", color, size, opacity: 1, pressure: "standard" },
    points: [{ x, y: 10, pressure: 0.5, time: 0 }, { x: x + 20, y: 10, pressure: 0.5, time: 10 }]
  });
  const s1 = mk("s1", 10, "#111111", 3);
  const s2 = mk("s2", 40, "#222222", 4, true);
  const recolored = recolorSelectedStrokes([s1, s2], new Set(["s1", "s2"]), "#ff3b30");
  assert.ok(recolored);
  assert.equal(recolored.after.length, 1);
  assert.equal(recolored.after[0].id, "s1");
  assert.equal(recolored.after[0].color, "#ff3b30");
  assert.equal(recolored.after[0].brush?.color, "#ff3b30");

  const scaled = scaleSelectedStrokesSize([s1, s2], new Set(["s1", "s2"]), 2);
  assert.ok(scaled);
  assert.equal(scaled.after.length, 1);
  assert.equal(scaled.after[0].size, 6);
  assert.equal(scaled.after[0].brush?.size, 6);
});

test("group-store manages grouping, expansion, pruning and ungrouping cleanly", () => {
  const grouped = groupElementIds(undefined, new Set(["a", "b"]), () => "g1");
  assert.ok(grouped);
  const live = new Set(["a", "b", "c"]);
  assert.deepEqual([...expandIdsWithGroups(new Set(["a"]), grouped.groups, live)].sort(), ["a", "b"]);
  assert.equal(hasGroupInSelection(grouped.groups, new Set(["b"])), true);
  assert.equal(hasGroupInSelection(grouped.groups, new Set(["c"])), false);
  const pruned = pruneBoardGroups(grouped.groups, new Set(["a", "c"]));
  assert.deepEqual(pruned, {});
  const ungrouped = ungroupElementIds(grouped.groups, new Set(["a"]));
  assert.equal(ungrouped.removed, 1);
  assert.deepEqual(ungrouped.groups, {});
});

test("mergeSettings safely validates favoriteBrushes, boardGroups and boardBookmarks", () => {
  const merged = mergeSettings({
    favoriteBrushes: [
      { id: "p1", kind: "pen", color: "#007aff", size: 99, opacity: 1, pressure: "strong" },
      { id: "", kind: "pen", color: "bad", size: 2, opacity: 1, pressure: "off" }
    ],
    boardGroups: {
      doc1: { g1: ["a", "b"], tooSmall: ["onlyOne"] }
    },
    boardBookmarks: {
      doc1: [
        { id: "b1", name: "封面", camera: { x: 10, y: 20, zoom: 1.5 } },
        { id: "bad", name: "坏坐标", camera: { x: NaN, y: 0, zoom: 1 } }
      ]
    }
  });
  assert.equal(merged.favoriteBrushes.length, 1);
  assert.equal(merged.favoriteBrushes[0].size, 64);
  assert.deepEqual(merged.boardGroups, { doc1: { g1: ["a", "b"] } });
  assert.equal(merged.boardBookmarks.doc1.length, 1);
  assert.equal(merged.boardBookmarks.doc1[0].name, "封面");

  const legacy = mergeSettings(null);
  assert.ok(legacy.favoriteBrushes.length >= 4);
  assert.deepEqual(legacy.boardGroups, {});
  assert.deepEqual(legacy.boardBookmarks, {});
});

test("schema v6 text, note and shape elements roundtrip cleanly and reject unsafe note paths", () => {
  const board = emptyBoard();
  const now = "2026-12-24T00:00:00.000Z";
  const text: BoardText = {
    id: "t1", type: "text", createdAt: now, updatedAt: now,
    x: 100, y: 120, width: 220, height: 160, rotation: 15,
    text: "你好世界", fontSize: 18, color: "#1c1c1e", backgroundColor: "#fff3a3", variant: "sticky"
  };
  const note: BoardNoteCard = {
    id: "n1", type: "note", createdAt: now, updatedAt: now,
    path: "Notes/Idea.md", x: 420, y: 120, width: 260, height: 156, rotation: 0, title: "Idea"
  };
  const shape: BoardShape = {
    id: "sh1", type: "shape", createdAt: now, updatedAt: now,
    kind: "arrow", x: 326, y: 188, width: 88, height: 24, rotation: 0,
    strokeColor: "#007aff", strokeWidth: 2.5, label: "关联",
    startElementId: "t1", endElementId: "n1"
  };
  board.elements.push(text, note, shape);
  const raw = serializeBoard(board);
  const parsed = parseBoard(raw);
  assert.equal(parsed.schemaVersion, 6);
  assert.equal(parsed.elements.length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.elements[0])), JSON.parse(JSON.stringify(text)));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.elements[1])), JSON.parse(JSON.stringify(note)));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.elements[2])), JSON.parse(JSON.stringify(shape)));
  assert.equal(serializeBoard(parsed), raw);

  // Reject unsafe note path traversal or URLs
  const badNote = structuredClone(board);
  (badNote.elements[1] as BoardNoteCard).path = "../secrets.md";
  assert.throws(() => parseBoard(JSON.stringify(badNote)));
  (badNote.elements[1] as BoardNoteCard).path = "https://example.com/note.md";
  assert.throws(() => parseBoard(JSON.stringify(badNote)));

  // Reject v6 element inside a v5 document
  assert.throws(() => parseBoard(JSON.stringify({ ...board, schemaVersion: 5 })));
});

test("box geometry, arrow hit-testing, rotation and smart connectors follow moved endpoints", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const a: BoardText = {
    id: "a", type: "text", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 200, height: 100, rotation: 0,
    text: "Start", fontSize: 18, color: "#1c1c1e", variant: "sticky"
  };
  const b: BoardNoteCard = {
    id: "b", type: "note", createdAt: now, updatedAt: now,
    path: "B.md", x: 400, y: 0, width: 200, height: 100, rotation: 0
  };
  const draft: BoardShape = {
    id: "conn", type: "shape", createdAt: now, updatedAt: now,
    kind: "arrow", x: 0, y: 0, width: 80, height: 24, rotation: 0,
    strokeColor: "#007aff", strokeWidth: 2, startElementId: "a", endElementId: "b"
  };
  const connected = syncConnectorGeometry(draft, a, b, now);
  assert.ok(connected.width > 150 && connected.width < 200);
  assert.equal(Math.round(connected.rotation), 0);
  assert.equal(hitTestElement(connected, { x: 300, y: 50 }, 4), true);
  assert.equal(hitTestElement(connected, { x: 300, y: 120 }, 4), false);

  // Moving b down must update connected arrow rotation and record before/after
  const elements = [a, { ...b, y: 300 }, connected];
  const synced = syncConnectedShapes(elements, new Set(["b"]), now);
  assert.equal(synced.before.length, 1);
  assert.equal(synced.after.length, 1);
  assert.ok((elements[2] as BoardShape).rotation > 20 && (elements[2] as BoardShape).rotation < 60);

  // Scaling a text element scales fontSize proportionally
  const scaledText = structuredClone(a);
  scaleElementFromAnchor(scaledText, a, { x: 0, y: 0 }, 1.5);
  assert.equal(scaledText.width, 300);
  assert.equal(scaledText.fontSize, 27);

  // Rotating a sticky note updates its angle
  const rotated = rotateBoxToPoint(a, { x: 300, y: 50 });
  assert.equal(Math.round(rotated.rotation), 90);

  // Translating a note card moves x/y cleanly
  const movedNote = structuredClone(b);
  translateElement(movedNote, b, 25, -10);
  assert.equal(movedNote.x, 425);
  assert.equal(movedNote.y, -10);
});

test("repairDamagedBoard recovers text, note and shape elements cleanly", () => {
  const raw = JSON.stringify({
    schemaVersion: 6,
    elements: [
      { id: "t", type: "text", variant: "sticky", text: "ok", x: 1, y: 2, width: 200, height: 100 },
      { id: "n", type: "note", path: "Folder/A.md", x: 3, y: 4, width: 240, height: 150 },
      { id: "bad-n", type: "note", path: "../escape.md", x: 0, y: 0, width: 100, height: 100 },
      { id: "s", type: "shape", kind: "diamond", x: 10, y: 20, width: 100, height: 100 }
    ]
  });
  const result = repairDamagedBoard(raw);
  assert.ok(result);
  assert.equal(result.board.elements.length, 3);
  assert.ok(result.warnings.length >= 1);
  assert.deepEqual(result.board.elements.map((el) => el.type), ["text", "note", "shape"]);
});

test("handleBoardKeyDown suppresses shortcuts while editing text or IME composing", () => {
  let toolSwitched = false;
  let deleted = false;
  const actions = {
    isTextEditing: () => true,
    hasSelection: () => true,
    hasClipboard: () => false,
    isBoardMenuOpen: () => false,
    hideBoardMenu: () => {},
    undo: () => {},
    redo: () => {},
    duplicateSelection: () => {},
    copySelection: () => {},
    pasteCopiedElements: () => {},
    groupSelection: () => {},
    ungroupSelection: () => {},
    deleteSelection: () => { deleted = true; },
    clearSelection: () => {},
    setTool: () => { toolSwitched = true; }
  };
  handleBoardKeyDown({ key: "4", ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, preventDefault() {} } as KeyboardEvent, actions);
  handleBoardKeyDown({ key: "Backspace", ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, preventDefault() {} } as KeyboardEvent, actions);
  assert.equal(toolSwitched, false);
  assert.equal(deleted, false);

  handleBoardKeyDown(
    { key: "Backspace", ctrlKey: false, metaKey: false, shiftKey: false, isComposing: true, preventDefault() {} } as KeyboardEvent,
    { ...actions, isTextEditing: () => false }
  );
  assert.equal(deleted, false);
});

test("buildNoteExcerpt strips frontmatter and markdown syntax cleanly", () => {
  const excerpt = buildNoteExcerpt("---\ntags: [a]\n---\n# Title\n\nSee [[Target|My Link]] and `code`.\n");
  assert.equal(excerpt.includes("tags:"), false);
  assert.ok(excerpt.includes("My Link"));
  assert.ok(excerpt.includes("code"));
});

test("schema v6 accepts pill, cylinder and container shapes plus optional lineStyle and routing", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const board = emptyBoard();
  const pill: BoardShape = {
    id: "pill", type: "shape", createdAt: now, updatedAt: now,
    kind: "pill", x: 10, y: 20, width: 168, height: 76, rotation: 0,
    strokeColor: "#1c1c1e", fillColor: "#e8f2ff", strokeWidth: 2.5
  };
  const cylinder: BoardShape = { ...pill, id: "cyl", kind: "cylinder", width: 140, height: 150 };
  const container: BoardShape = { ...pill, id: "group", kind: "container", width: 320, height: 220, fillColor: undefined, lineStyle: "dashed" };
  const connector: BoardShape = {
    id: "conn", type: "shape", createdAt: now, updatedAt: now,
    kind: "arrow", x: 100, y: 40, width: 180, height: 24, rotation: 0,
    strokeColor: "#007aff", strokeWidth: 2.5, startElementId: "pill", endElementId: "cyl",
    routing: "orthogonal", lineStyle: "dashed"
  };
  board.elements.push(pill, cylinder, container, connector);
  const raw = serializeBoard(board);
  const parsed = parseBoard(raw);
  assert.equal(parsed.schemaVersion, 6);
  assert.equal(parsed.elements.length, 4);
  assert.equal(serializeBoard(parsed), raw);
  assert.equal((parsed.elements[0] as BoardShape).kind, "pill");
  assert.equal((parsed.elements[1] as BoardShape).kind, "cylinder");
  assert.equal((parsed.elements[2] as BoardShape).kind, "container");
  assert.equal((parsed.elements[2] as BoardShape).lineStyle, "dashed");
  assert.equal((parsed.elements[3] as BoardShape).routing, "orthogonal");
  assert.equal((parsed.elements[3] as BoardShape).lineStyle, "dashed");

  const reject = (patch: Record<string, unknown>): void => {
    const mutated = JSON.parse(raw) as { elements: Array<Record<string, unknown>> };
    Object.assign(mutated.elements[3], patch);
    assert.throws(() => parseBoard(JSON.stringify(mutated)));
  };
  reject({ lineStyle: "dotted" });
  reject({ routing: "curved" });
  reject({ kind: "hexagon" });
  reject({ unexpectedField: 1 });
});

test("computeAlignmentGuides snaps to the nearest edge or centre and reports reference lines", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const anchorElement: BoardText = {
    id: "anchor", type: "text", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 200, height: 100, rotation: 0,
    text: "A", fontSize: 18, color: "#1c1c1e", variant: "text"
  };
  const moving = { minX: 204, minY: 300, maxX: 364, maxY: 400 };
  const snap = computeAlignmentGuides(moving, [anchorElement], new Set<string>(), 6);
  assert.equal(snap.dx, -4);
  assert.equal(snap.dy, 0);
  assert.ok(snap.guides.some((guide) => guide.axis === "x" && Math.abs(guide.value - 200) < 0.01));

  const far = computeAlignmentGuides({ minX: 400, minY: 400, maxX: 560, maxY: 500 }, [anchorElement], new Set<string>(), 6);
  assert.equal(far.dx, 0);
  assert.equal(far.dy, 0);
  assert.equal(far.guides.length, 0);

  const excluded = computeAlignmentGuides(moving, [anchorElement], new Set(["anchor"]), 6);
  assert.equal(excluded.dx, 0);
  assert.equal(excluded.guides.length, 0);
});

test("quick add inserts a neighbour node and an orthogonal arrow in one reversible command", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const board = emptyBoard();
  const source: BoardShape = {
    id: "src", type: "shape", createdAt: now, updatedAt: now,
    kind: "rectangle", x: 100, y: 100, width: 160, height: 100, rotation: 0,
    strokeColor: "#1c1c1e", fillColor: "#e8f2ff", strokeWidth: 2.5, label: "开始"
  };
  board.elements.push(source);
  let counter = 0;
  const nextId = (): string => "new-" + (counter += 1);
  const plan = planQuickAdd(source, "right", now, nextId);
  assert.ok(plan);
  assert.equal(plan.node.kind, "rectangle");
  assert.equal(plan.node.width, 160);
  assert.equal(plan.node.height, 100);
  assert.equal(plan.node.x, 100 + 160 + 96);
  assert.equal(plan.node.label, undefined);
  assert.equal(plan.connector.kind, "arrow");
  assert.equal(plan.connector.routing, "orthogonal");
  assert.equal(plan.connector.startElementId, "src");
  assert.equal(plan.connector.endElementId, plan.node.id);

  const command = new InsertElementsCommand([
    { index: board.elements.length, element: plan.node },
    { index: board.elements.length + 1, element: plan.connector }
  ], "快捷延伸节点");
  const inserted = command.execute(board);
  assert.equal(inserted.elements.length, 3);
  const undone = command.undo(inserted);
  assert.deepEqual(undone.elements.map((element) => element.id), ["src"]);

  const containerSource: BoardShape = { ...source, id: "group", kind: "container", width: 320, height: 220 };
  const fromContainer = planQuickAdd(containerSource, "bottom", now, nextId);
  assert.ok(fromContainer);
  assert.equal(fromContainer.node.kind, "rectangle");
  assert.equal(fromContainer.node.width, 160);
  assert.equal(fromContainer.node.height, 100);
  assert.equal(fromContainer.node.y, 100 + 220 + 96);

  const arrowSource: BoardShape = { ...source, id: "arr", kind: "arrow" };
  assert.equal(planQuickAdd(arrowSource, "left", now, nextId), null);
});

test("flipConnectorDirection swaps endpoints and rotates the segment 180 degrees", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const connector: BoardShape = {
    id: "conn", type: "shape", createdAt: now, updatedAt: now,
    kind: "arrow", x: 100, y: 50, width: 180, height: 24, rotation: 30,
    strokeColor: "#007aff", strokeWidth: 2.5, startElementId: "a", endElementId: "b", routing: "straight"
  };
  const flipped = flipConnectorDirection(connector, now);
  assert.equal(flipped.startElementId, "b");
  assert.equal(flipped.endElementId, "a");
  assert.equal(flipped.rotation, 210);
  assert.equal(flipped.x, connector.x);
  assert.equal(flipped.width, connector.width);
  assert.equal(flipped.routing, "straight");
});

test("orthogonal connector routes stay axis-aligned and hit-test along the polyline", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const a: BoardText = {
    id: "a", type: "text", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 200, height: 100, rotation: 0,
    text: "A", fontSize: 18, color: "#1c1c1e", variant: "text"
  };
  const b: BoardText = {
    id: "b", type: "text", createdAt: now, updatedAt: now,
    x: 400, y: 260, width: 200, height: 100, rotation: 0,
    text: "B", fontSize: 18, color: "#1c1c1e", variant: "text"
  };
  const points = computeOrthogonalConnectorPoints(a, b);
  assert.equal(points.length, 4);
  for (let index = 0; index < points.length - 1; index += 1) {
    const dx = Math.abs(points[index + 1].x - points[index].x);
    const dy = Math.abs(points[index + 1].y - points[index].y);
    assert.ok(dx < 1e-6 || dy < 1e-6, "every connector segment must stay axis-aligned");
  }
  assert.ok(points[0].x >= 200);
  assert.ok(points[3].x <= 400);

  const connector = createConnectorElement(a, b, "orthogonal", now, "conn");
  assert.equal(connector.routing, "orthogonal");
  const polylines = orthogonalConnectorPolylines([a, b, connector]);
  const polyline = polylines.get("conn");
  assert.ok(polyline);
  assert.equal(hitTestElement(connector, { x: polyline[1].x, y: (polyline[1].y + polyline[2].y) / 2 }, 4, polyline), true);
  assert.equal(hitTestElement(connector, { x: 100, y: 500 }, 4, polyline), false);
  assert.equal(orthogonalConnectorPolylines([a, b, { ...connector, routing: "straight" }]).size, 0);
});

test("mergeSettings validates shapeBarDock and falls back to the left dock", () => {
  assert.equal(mergeSettings(null).shapeBarDock, "left");
  assert.equal(mergeSettings({ shapeBarDock: "top" }).shapeBarDock, "top");
  assert.equal(mergeSettings({ shapeBarDock: "right" }).shapeBarDock, "right");
  assert.equal(mergeSettings({ shapeBarDock: "bottom" as never }).shapeBarDock, "left");
  assert.equal(mergeSettings({ shapeBarDock: 3 as never }).shapeBarDock, "left");
});

test("createShapeElement gives container frames a dashed default and keeps connector defaults", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const container = createShapeElement("container", { x: 500, y: 400 }, now, "group");
  assert.equal(container.kind, "container");
  assert.equal(container.lineStyle, "dashed");
  assert.equal(container.fillColor, undefined);
  assert.equal(container.x, 500 - container.width / 2);
  const pill = createShapeElement("pill", { x: 0, y: 0 }, now, "pill");
  assert.equal(pill.fillColor, "#e8f2ff");
  assert.equal(pill.lineStyle, undefined);
});

test("computeOrthogonalConnectorPoints deduplicates aligned nodes and Esc prioritizes deselecting before closing shape bar", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const left: BoardText = {
    id: "left", type: "text", createdAt: now, updatedAt: now,
    x: 0, y: 100, width: 160, height: 80, rotation: 0,
    text: "Start", fontSize: 16, color: "#1c1c1e", variant: "text"
  };
  const right: BoardText = {
    id: "right", type: "text", createdAt: now, updatedAt: now,
    x: 320, y: 100, width: 160, height: 80, rotation: 0,
    text: "End", fontSize: 16, color: "#1c1c1e", variant: "text"
  };
  const aligned = computeOrthogonalConnectorPoints(left, right);
  assert.equal(aligned.length, 3);
  assert.equal(aligned[0].y, aligned[2].y);

  const calls: string[] = [];
  const makeActions = (opts: { connect?: boolean; selected?: boolean; shapeBar?: boolean }) => ({
    isConnectModeActive: () => Boolean(opts.connect),
    cancelConnectMode: () => { calls.push("cancelConnect"); },
    isInsertMenuOpen: () => false,
    hideInsertMenu: () => { calls.push("hideInsert"); },
    isBoardMenuOpen: () => false,
    hideBoardMenu: () => { calls.push("hideBoard"); },
    isShapeBarOpen: () => Boolean(opts.shapeBar),
    hideShapeBar: () => { calls.push("hideShapeBar"); },
    hasSelection: () => Boolean(opts.selected),
    hasClipboard: () => false,
    undo: () => {},
    redo: () => {},
    duplicateSelection: () => {},
    copySelection: () => {},
    pasteCopiedElements: () => {},
    groupSelection: () => {},
    ungroupSelection: () => {},
    deleteSelection: () => {},
    clearSelection: () => { calls.push("clearSelection"); },
    setTool: () => {}
  });
  const esc = { key: "Escape", ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, target: null, preventDefault() {} } as unknown as KeyboardEvent;
  handleBoardKeyDown(esc, makeActions({ connect: true, selected: true, shapeBar: true }));
  assert.deepEqual(calls, ["cancelConnect"]);
  calls.length = 0;
  handleBoardKeyDown(esc, makeActions({ selected: true, shapeBar: true }));
  assert.deepEqual(calls, ["clearSelection"]);
  calls.length = 0;
  handleBoardKeyDown(esc, makeActions({ selected: false, shapeBar: true }));
  assert.deepEqual(calls, ["hideShapeBar"]);
});

test("computeAlignmentGuides snaps flowchart nodes spaced across the viewport", () => {
  const now = "2026-12-24T00:00:00.000Z";
  const anchor: BoardText = {
    id: "anchor", type: "text", createdAt: now, updatedAt: now,
    x: 100, y: 100, width: 160, height: 100, rotation: 0,
    text: "Anchor", fontSize: 16, color: "#1c1c1e", variant: "text"
  };
  // Separated by 260px horizontally, but top edge is within 4px of anchor.y (100).
  const moving = { minX: 520, minY: 104, maxX: 680, maxY: 204 };
  const snap = computeAlignmentGuides(moving, [anchor], new Set(), 6);
  assert.equal(snap.dy, -4);
  assert.ok(snap.guides.some((guide) => guide.axis === "y" && Math.abs(guide.value - 100) < 0.01));
});

test("resizeBoxFromHandle scales single axes freely and keeps rotated opposite anchors pinned", () => {
  const now = "2026-12-25T00:00:00.000Z";
  const src: BoardShape = {
    id: "r", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 100, y: 100, width: 160, height: 100, rotation: 0,
    strokeColor: "#007aff", strokeWidth: 2
  };
  const widened = structuredClone(src);
  resizeBoxFromHandle(widened, src, "e", { x: 320, y: 150 });
  assert.equal(widened.width, 220);
  assert.equal(widened.height, 100);
  assert.equal(widened.x, 100);

  const aspect = structuredClone(src);
  resizeBoxFromHandle(aspect, src, "se", { x: 340, y: 210 }, { lockAspect: true });
  assert.ok(Math.abs(aspect.width / aspect.height - 1.6) < 1e-4);

  const rotated: BoardShape = { ...src, rotation: 45 };
  const targetW = boxHandlePoints(rotated).e;
  const pull = boxLocalToWorld(rotated, { x: rotated.x + rotated.width + 60, y: rotated.y + rotated.height / 2 });
  const after = structuredClone(rotated);
  resizeBoxFromHandle(after, rotated, "e", pull);
  const pinnedBefore = boxHandlePoints(rotated).w;
  const pinnedAfter = boxHandlePoints(after).w;
  assert.ok(Math.abs(after.width - 220) < 1e-3);
  assert.ok(Math.abs(after.height - 100) < 1e-3);
  assert.ok(Math.hypot(pinnedAfter.x - pinnedBefore.x, pinnedAfter.y - pinnedBefore.y) < 1e-3);
  assert.ok(Math.hypot(targetW.x - pull.x, targetW.y - pull.y) > 50);
});

test("bottom rotation handle snaps to 0/45/90 degrees and Shift forces 15-degree steps", () => {
  const now = "2026-12-25T00:00:00.000Z";
  assert.deepEqual(snapRotationAngle(87), { angle: 90, snapped: true });
  assert.deepEqual(snapRotationAngle(358), { angle: 0, snapped: true });
  assert.deepEqual(snapRotationAngle(22, { step: 15 }), { angle: 15, snapped: true });

  const box: BoardShape = {
    id: "rot", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 100, y: 100, width: 100, height: 80, rotation: 0,
    strokeColor: "#007aff", strokeWidth: 2
  };
  // Center is (150, 140); bottom handle at 0° is (150, 140 + 68).
  const bh = boxBottomRotationHandlePoint(box, 28);
  assert.ok(Math.abs(bh.x - 150) < 1e-6 && Math.abs(bh.y - 208) < 1e-6);
  const res0 = rotateBoxFromBottomHandle(box, { x: 152, y: 208 });
  assert.equal(res0.angle, 0);
  assert.equal(res0.snapped, true);
  // Drag right-side slightly off 90° (center->point angle ~ -3° => rotation ~ -93° -> 270°)
  const res270 = rotateBoxFromBottomHandle(box, { x: 250, y: 143 });
  assert.equal(res270.angle, 270);
  assert.equal(res270.snapped, true);
});

test("free arrow endpoint drag updates length/angle, attaches to nodes, and detaches cleanly", () => {
  const now = "2026-12-25T00:00:00.000Z";
  const a: BoardShape = {
    id: "a", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 0, y: 100, width: 120, height: 80, rotation: 0, strokeColor: "#007aff", strokeWidth: 2
  };
  const b: BoardShape = {
    id: "b", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 300, y: 100, width: 120, height: 80, rotation: 0, strokeColor: "#007aff", strokeWidth: 2
  };
  const arrow: BoardShape = {
    id: "arr", type: "shape", kind: "arrow", createdAt: now, updatedAt: now,
    x: 140, y: 128, width: 120, height: 24, rotation: 0, strokeColor: "#007aff", strokeWidth: 2
  };
  const updated = structuredClone(arrow);
  const res = updateLineEndpoint(updated, arrow, "end", { x: 260, y: 143 });
  assert.equal(res.angle, 0);
  assert.equal(res.snapped, true);

  const elements = [a, b, arrow];
  const controller = new SelectionController();
  controller.setSelected(["arr"]);
  const eps = lineEndpoints(arrow);
  controller.start(elements, elements, 1, eps.start, 1, false);
  assert.equal(controller.dragView?.kind, "endpoint");
  controller.finish(elements, { x: 60, y: 140 }, 1);
  assert.equal(arrow.startElementId, "a");

  controller.start(elements, elements, 2, lineEndpoints(arrow).end, 1, false);
  controller.finish(elements, { x: 360, y: 140 }, 1);
  assert.equal(arrow.endElementId, "b");
  assert.equal(arrow.routing, "orthogonal");

  controller.start(elements, elements, 3, { x: 300, y: 140 }, 1, false);
  // Drag endpoint from orthogonal polyline end into empty space to detach
  const detachEnd = lineEndpoints(arrow, orthogonalConnectorPolylines(elements).get("arr")).end;
  controller.start(elements, elements, 4, detachEnd, 1, false);
  controller.finish(elements, { x: 520, y: 400 }, 1);
  assert.equal(arrow.endElementId, undefined);
  assert.equal(arrow.routing, undefined);
});

test("Enter and F2 trigger inline text editing when a shape or text is selected", () => {
  let edited = 0;
  const actions = {
    editSelectedText: () => { edited += 1; return true; },
    hasSelection: () => true,
    hasClipboard: () => false,
    isBoardMenuOpen: () => false,
    hideBoardMenu: () => {},
    undo: () => {}, redo: () => {}, duplicateSelection: () => {}, copySelection: () => {},
    pasteCopiedElements: () => {}, groupSelection: () => {}, ungroupSelection: () => {},
    deleteSelection: () => {}, clearSelection: () => {}, setTool: () => {}
  };
  const mk = (key: string) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, target: null, preventDefault() {} } as unknown as KeyboardEvent);
  handleBoardKeyDown(mk("Enter"), actions);
  handleBoardKeyDown(mk("F2"), actions);
  assert.equal(edited, 2);
});

test("move drag deadzone ignores tap jitter for desktop and touch so double-tap stays reliable", () => {
  const now = "2026-12-25T00:00:00.000Z";
  const box: BoardShape = {
    id: "tap-box", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 100, y: 100, width: 140, height: 90, rotation: 0, strokeColor: "#007aff", strokeWidth: 2
  };
  const elements = [box];
  const controller = new SelectionController();

  // Desktop: 2px jitter must NOT start a move drag
  controller.start(elements, elements, 1, { x: 170, y: 145 }, 1, false, "lasso", false);
  assert.equal(controller.update(elements, { x: 172, y: 145 }, 1, elements), false);
  assert.equal(controller.finish(elements, { x: 172, y: 145 }, 1, elements), null);
  assert.equal(box.x, 100);
  assert.equal(box.y, 100);

  // Touch: 5px jitter must NOT start a move drag
  controller.start(elements, elements, 2, { x: 170, y: 145 }, 1, false, "lasso", true);
  assert.equal(controller.update(elements, { x: 175, y: 145 }, 1, elements), false);
  assert.equal(controller.finish(elements, { x: 175, y: 145 }, 1, elements), null);
  assert.equal(box.x, 100);

  // Real drag (>= 8px) moves cleanly on both
  controller.start(elements, elements, 3, { x: 170, y: 145 }, 1, false, "lasso", true);
  assert.equal(controller.update(elements, { x: 182, y: 155 }, 1, elements), true);
  const edit = controller.finish(elements, { x: 182, y: 155 }, 1, elements);
  assert.ok(edit !== null);
  assert.equal(box.x, 112);
  assert.equal(box.y, 110);
});

test("ios viewport resync zeroes scrolled ancestors and runs 2-frame WKWebView nudge", () => {
  const docRoot = { scrollTop: 120, scrollLeft: 0, parentElement: null };
  const docBody = { scrollTop: 64, scrollLeft: 8, parentElement: docRoot };
  const parent = { scrollTop: 18, scrollLeft: 0, parentElement: docBody, ownerDocument: { body: docBody, documentElement: docRoot } };
  const contentEl = { scrollTop: 40, scrollLeft: 5, parentElement: parent, ownerDocument: { body: docBody, documentElement: docRoot } };
  assert.equal(resetAncestorScrollOffsets(contentEl), 4);
  assert.equal(contentEl.scrollTop, 0);
  assert.equal(parent.scrollTop, 0);
  assert.equal(docBody.scrollTop, 0);
  assert.equal(docRoot.scrollTop, 0);

  const classes = new Set<string>();
  const frameDocBody = { scrollTop: 22, scrollLeft: 0 };
  const frameDocRoot = { scrollTop: 0, scrollLeft: 0 };
  const frameScrolls: Array<[number, number]> = [];
  const winScrolls: Array<[number, number]> = [];
  const timers: Array<{ id: number; delay: number; fn: () => void; cleared: boolean }> = [];
  const rafs: Array<{ id: number; fn: () => void; cancelled: boolean }> = [];
  let nextId = 1;
  let editing = false;
  let resizes = 0;
  const traces: string[] = [];

  const mockWin = {
    scrollX: 0,
    scrollY: 160,
    scrollTo: (x: number, y: number) => { winScrolls.push([x, y]); mockWin.scrollX = x; mockWin.scrollY = y; },
    visualViewport: { offsetTop: 160, offsetLeft: 0 },
    setTimeout: (fn: () => void, delay: number) => { const id = nextId++; timers.push({ id, delay, fn, cleared: false }); return id; },
    clearTimeout: (id: number) => { const t = timers.find((x) => x.id === id); if (t) t.cleared = true; },
    requestAnimationFrame: (fn: () => void) => { const id = nextId++; rafs.push({ id, fn, cancelled: false }); return id; },
    cancelAnimationFrame: (id: number) => { const r = rafs.find((x) => x.id === id); if (r) r.cancelled = true; }
  };

  const ctrl = new IosViewportResyncController({
    getContentEl: () => contentEl,
    getInputFrame: () => ({
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
      contentDocument: { body: frameDocBody, documentElement: frameDocRoot },
      contentWindow: { scrollTo: (x, y) => frameScrolls.push([x, y]) }
    }),
    isIosInput: () => true,
    isTextEditing: () => editing,
    onResizeCanvas: () => { resizes += 1; },
    onTrace: (e) => traces.push(e),
    win: mockWin
  });

  ctrl.schedulePostEditResync();
  assert.deepEqual(timers.map((t) => t.delay), [60, 280, 520]);

  // First post-edit timer fires while not editing: clears scroll + starts 2-frame nudge
  timers[0].fn();
  assert.equal(frameDocBody.scrollTop, 0);
  assert.ok(classes.has("is-ios-frame-resync"));
  assert.deepEqual(winScrolls.slice(0, 2), [[0, 0], [0, 1]]);
  assert.equal(rafs.length, 1);

  // Frame 2 restores scrollTo(0, 0), removes class, resizes canvas, emits trace
  rafs[0].fn();
  assert.equal(mockWin.scrollY, 0);
  assert.equal(classes.has("is-ios-frame-resync"), false);
  assert.ok(resizes >= 2);
  assert.ok(traces.includes("ios-viewport-resync"));

  // While editing is active, post-edit timers & viewport change must not nudge
  const scrollsBefore = winScrolls.length;
  editing = true;
  timers[1].fn();
  ctrl.onVisualViewportChange();
  assert.equal(winScrolls.length, scrollsBefore);

  // Dispose cancels all pending timers and rAF
  ctrl.dispose();
  assert.ok(timers.every((t) => t.cleared));
});

test("pressureOutline attaches capsule geometry only for self-folding thick strokes", () => {
  const gentle: Array<{ x: number; y: number; pressure: number; time: number }> = [];
  for (let i = 0; i < 20; i++) {
    gentle.push({ x: i * 10, y: 100 + Math.sin(i * 0.2) * 8, pressure: 0.4, time: i * 8 });
  }
  const gentleOutline = pressureOutline(gentle, 3.6, "strong");
  assert.equal(getFoldedCapsuleGeometry(gentleOutline), undefined);

  const zigzag: Array<{ x: number; y: number; pressure: number; time: number }> = [];
  for (let i = 0; i < 40; i++) {
    zigzag.push({ x: 50 + i * 2.2, y: 100 + (i % 6 < 3 ? -6 : 6), pressure: 0.5, time: i * 4 });
  }
  const foldedOutline = pressureOutline(zigzag, 14, "strong");
  const capsule = getFoldedCapsuleGeometry(foldedOutline);
  assert.ok(capsule !== undefined);
  assert.equal(capsule.samples.length, capsule.radii.length);
  assert.ok(capsule.samples.length > 20);

  // Verify legacy quadratic path vs opt-in folded capsule path isolation (B06)
  const prevPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  const recordOps = (run: () => void): string[] => {
    const ops: string[] = [];
    (globalThis as { Path2D: unknown }).Path2D = class FakePath2D {
      moveTo() { ops.push("moveTo"); }
      lineTo() { ops.push("lineTo"); }
      quadraticCurveTo() { ops.push("quadraticCurveTo"); }
      arc() { ops.push("arc"); }
      closePath() { ops.push("closePath"); }
      addPath() { ops.push("addPath"); }
    };
    run();
    return ops;
  };
  try {
    const legacyOps = recordOps(() => { outlineToPath(foldedOutline); });
    assert.ok(legacyOps.includes("quadraticCurveTo"));
    assert.ok(!legacyOps.includes("arc"));

    const classicOps = recordOps(() => { outlineToPath(foldedOutline, true); });
    assert.ok(classicOps.includes("arc"));
  } finally {
    (globalThis as { Path2D?: unknown }).Path2D = prevPath2D;
  }

  // Verify resolveBrushForStroke never leaks calligraphy defaults onto brush-less legacy strokes (B06)
  const settings = mergeSettings(null);
  assert.equal(settings.brushes.pen.inkEngine, "calligraphy");
  const legacyNoBrush: Stroke = {
    id: "legacy-no-brush", type: "stroke", tool: "pen", color: "#123456", size: 4, opacity: 1,
    createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z",
    points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }]
  };
  const resolved = resolveBrushForStroke(legacyNoBrush, settings);
  assert.equal(resolved.inkEngine, undefined);
  assert.equal(resolved.stabilization, undefined);
  assert.equal(resolved.taper, undefined);
});

test("HoldToShapeScheduler throttles timer churn during rapid 240Hz samples", () => {
  const scheduler = new HoldToShapeScheduler();
  const prevWindow = globalThis.window;
  let clearCount = 0;
  let setCount = 0;
  let timerFn: (() => void) | null = null;
  let idSeq = 1;
  (globalThis as unknown as { window: unknown }).window = {
    setTimeout: (fn: () => void) => { setCount += 1; timerFn = fn; return idSeq++; },
    clearTimeout: () => { clearCount += 1; timerFn = null; }
  };
  try {
    const stroke: Stroke = {
      id: "s-hold", type: "stroke", tool: "pen", color: "#000", size: 3,
      createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z",
      points: []
    };
    for (let i = 0; i < 20; i++) {
      stroke.points.push({ x: i * 10, y: 0, pressure: 0.5, time: i * 4 });
      scheduler.schedule(stroke, 1, () => true, () => true, () => {});
    }
    assert.equal(setCount, 1);
    assert.equal(clearCount, 0);
    assert.ok(timerFn !== null);
    scheduler.clear();
  } finally {
    (globalThis as unknown as { window: unknown }).window = prevWindow;
  }
});

test("BoardShape.labelFontSize round-trips safely and font-size ops support single and mixed multi-selection", () => {
  const now = "2026-12-25T00:00:00.000Z";
  const board = emptyBoard();
  const rect: BoardShape = {
    id: "fs-shape", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 10, y: 10, width: 160, height: 100, rotation: 0, strokeColor: "#007aff", strokeWidth: 2,
    label: "节点", labelFontSize: 24
  };
  const text: BoardText = {
    id: "fs-text", type: "text", variant: "text", createdAt: now, updatedAt: now,
    x: 200, y: 10, width: 160, height: 60, rotation: 0, text: "说明", fontSize: 16, color: "#1c1c1e"
  };
  board.elements.push(rect, text);
  const parsed = parseBoard(serializeBoard(board));
  const parsedShape = parsed.elements.find((e) => e.id === "fs-shape") as BoardShape;
  assert.equal(parsedShape.labelFontSize, 24);

  const repaired = repairDamagedBoard(serializeBoard(board));
  assert.equal((repaired?.board.elements.find((e) => e.id === "fs-shape") as BoardShape)?.labelFontSize, 24);

  // Uniform preset set across mixed shape + text selection
  const selectedIds = new Set(["fs-shape", "fs-text"]);
  const uniformEdit = setSelectedFontSize(parsed.elements, selectedIds, 18, now);
  assert.ok(uniformEdit !== null);
  assert.equal((uniformEdit.after[0] as BoardShape).labelFontSize, 18);
  assert.equal((uniformEdit.after[1] as BoardText).fontSize, 18);

  // Setting back to shape default (14) omits optional labelFontSize cleanly
  const defaultEdit = setSelectedFontSize(parsed.elements, new Set(["fs-shape"]), 14, now);
  assert.equal((defaultEdit?.after[0] as BoardShape).labelFontSize, undefined);

  // Relative step preserves hierarchy across mixed multi-selection (shape 24 -> 28, text 16 -> 18)
  const stepUp = stepSelectedFontSize(parsed.elements, selectedIds, 1, now);
  assert.equal((stepUp?.after[0] as BoardShape).labelFontSize, 28);
  assert.equal((stepUp?.after[1] as BoardText).fontSize, 18);

  // Clamping: shape max 72, text max 96
  const clamped = setSelectedFontSize(parsed.elements, selectedIds, 120, now);
  assert.equal((clamped?.after[0] as BoardShape).labelFontSize, 72);
  assert.equal((clamped?.after[1] as BoardText).fontSize, 96);

  // Keyboard shortcut Cmd/Ctrl + Shift + > / <
  const steps: number[] = [];
  const baseActions = {
    stepSelectionFontSize: (d: 1 | -1) => { steps.push(d); },
    hasSelection: () => true, hasClipboard: () => false, isBoardMenuOpen: () => false,
    hideBoardMenu: () => {}, undo: () => {}, redo: () => {}, duplicateSelection: () => {},
    copySelection: () => {}, pasteCopiedElements: () => {}, groupSelection: () => {},
    ungroupSelection: () => {}, deleteSelection: () => {}, clearSelection: () => {}, setTool: () => {}
  };
  handleBoardKeyDown({ key: ">", ctrlKey: false, metaKey: true, shiftKey: true, isComposing: false, target: null, preventDefault() {} } as unknown as KeyboardEvent, baseActions);
  handleBoardKeyDown({ key: "<", ctrlKey: false, metaKey: true, shiftKey: true, isComposing: false, target: null, preventDefault() {} } as unknown as KeyboardEvent, baseActions);
  assert.deepEqual(steps, [1, -1]);
});

test("supportsQuickAddHandles enables 4-way + only on flowchart node shapes", () => {
  const now = "2026-12-25T00:00:00.000Z";
  for (const kind of ["rectangle", "ellipse", "diamond", "pill", "cylinder"] as const) {
    assert.equal(supportsQuickAddHandles(createShapeElement(kind, { x: 0, y: 0 }, now, `s-${kind}`)), true);
  }
  for (const kind of ["container", "line", "arrow"] as const) {
    assert.equal(supportsQuickAddHandles(createShapeElement(kind, { x: 0, y: 0 }, now, `s-${kind}`)), false);
  }
  const sticky: BoardText = {
    id: "st", type: "text", variant: "sticky", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 200, height: 180, rotation: 0, text: "", fontSize: 18, color: "#1c1c1e", backgroundColor: "#fff3a3"
  };
  const text: BoardText = { ...sticky, id: "tx", variant: "text", backgroundColor: undefined };
  const note: BoardNoteCard = {
    id: "nt", type: "note", createdAt: now, updatedAt: now, path: "a.md", title: "A",
    x: 0, y: 0, width: 260, height: 156, rotation: 0
  };
  assert.equal(supportsQuickAddHandles(sticky), false);
  assert.equal(supportsQuickAddHandles(text), false);
  assert.equal(supportsQuickAddHandles(note), false);
  assert.equal(supportsQuickAddHandles(imageElement("im", 0)), false);
});

test("recognizeHoldShape accepts slightly bowed natural freehand lines while rejecting arcs", () => {
  const bowed = Array.from({ length: 16 }, (_, i) => {
    const t = i / 15;
    return { x: t * 200, y: Math.sin(t * Math.PI) * 14, pressure: 0.5, time: i * 12 };
  });
  assert.equal(recognizeHoldShape(bowed)?.kind, "line");

  const arc = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 15) * Math.PI;
    return { x: 100 + Math.cos(a) * 80, y: 100 - Math.sin(a) * 80, pressure: 0.5, time: i * 12 };
  });
  assert.equal(recognizeHoldShape(arc), null);
});

test("HoldToShapeScheduler stores non-destructive preview after rapid moves and cancels when drawing continues", async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis)
  };
  try {
    const scheduler = new HoldToShapeScheduler();
    const stroke: Stroke = {
      id: "hs-1", type: "stroke", tool: "pen", color: "#111111", size: 3, opacity: 1,
      createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z",
      brush: { kind: "pen", color: "#111111", size: 3, opacity: 1, pressure: "standard", inkEngine: "calligraphy", stabilization: 0.4, taper: 0.6 },
      points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }]
    };
    scheduler.setAnchor(stroke.id, stroke.points[0]);
    let snappedCount = 0;
    for (let i = 1; i <= 10; i++) {
      stroke.points.push({ x: i * 20, y: Math.sin(i * 0.6) * 2, pressure: 0.5, time: i * 5 });
      scheduler.schedule(stroke, 1, () => true, () => true, () => { snappedCount += 1; });
    }
    const rawSnapshot = structuredClone(stroke.points);
    assert.equal(scheduler.isSnapped(stroke.id), false);
    await new Promise((r) => setTimeout(r, 560));
    assert.equal(snappedCount, 1);
    assert.equal(scheduler.isSnapped(stroke.id), true);
    const preview = scheduler.getPreview(stroke.id);
    assert.ok(preview !== null && preview.kind === "line");
    // Original raw stroke samples and brush settings must remain untouched
    assert.deepEqual(stroke.points, rawSnapshot);
    assert.equal(stroke.brush?.taper, 0.6);
    assert.equal(stroke.brush?.stabilization, 0.4);
    // buildSnappedStroke produces snapped geometry with zeroed taper/stabilization without mutating raw stroke
    const snapped = buildSnappedStroke(stroke, preview);
    assert.equal(scheduler.displayStroke(stroke), scheduler.displayStroke(stroke));
    assert.deepEqual(snapped.points, preview.points);
    assert.equal(snapped.brush?.taper, 0);
    assert.equal(snapped.brush?.stabilization, 0);
    assert.equal(stroke.brush?.taper, 0.6);
    assert.equal(stroke.brush?.stabilization, 0.4);
    // Continuing to draw past cancel threshold cancels preview cleanly
    assert.equal(scheduler.shouldCancelPreview(stroke.id, { x: 205, y: 0 }, 1), false);
    assert.equal(scheduler.shouldCancelPreview(stroke.id, { x: 250, y: 40 }, 1), true);
    assert.equal(scheduler.cancelPreview(stroke.id, { x: 250, y: 40 }), true);
    assert.equal(scheduler.isSnapped(stroke.id), false);
    assert.equal(scheduler.getPreview(stroke.id), null);
    assert.equal(scheduler.displayStroke(stroke), stroke);
    scheduler.clear();
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test("PluginDiagnosticsLog records bounded multi-category events and formats structured report", () => {
  const log = new PluginDiagnosticsLog(5);
  log.record("lifecycle", "view-load", "ok");
  log.record("tool", "tool-switch", "pen->select");
  log.record("save", "save-ok", "12ms");
  log.record("save", "save-fail", "disk-full");
  log.recordError("export-fail", new Error("quota exceeded"));
  log.record("shape", "hold-snap", "line"); // rolls out view-load (limit 5)
  assert.equal(log.size, 5);
  assert.equal(log.saveSuccessCount, 1);
  assert.equal(log.saveErrorCount, 1);
  assert.equal(log.lastSaveError, "disk-full");
  assert.equal(log.errorCount, 1);
  assert.ok(log.lastError.includes("quota-exceeded"));
  const report = log.formatReport({
    startedAt: log.startedAt,
    environment: { platform: "desktop/win/screen" },
    boardAndStorage: { totalElements: 12 },
    performance: { renderFrames: 42 },
    input: { pencilDetected: false },
    inputTraceLines: ["0001 t=1.0ms test"]
  });
  assert.ok(report.includes("[Environment & Config]"));
  assert.ok(report.includes("[Board & Storage]"));
  assert.ok(report.includes("[Render & Performance]"));
  assert.ok(report.includes("[Input & Apple Pencil]"));
  assert.ok(report.includes("[Plugin Event Timeline]"));
  assert.ok(report.includes("hold-snap"));
  assert.ok(!report.includes("view-load"));
});

test("PluginDiagnosticsLog v3 tracks sync/write telemetry, redacts local paths, and formats shareable issue report", () => {
  const log = new PluginDiagnosticsLog(10);
  log.record("save", "settings-save-ok", "4ms");
  log.recordSettingsSaveSkipped();
  log.recordSettingsSaveSkipped();
  log.recordCameraChangeWithoutWrite();
  log.recordCameraChangeWithoutWrite();
  log.recordCameraChangeWithoutWrite();
  log.recordExternalModifyIgnored();
  log.record("sync", "external-reload", "rev=3");
  log.record("sync", "conflict-detected", "diverged");
  log.record("error", "io-err", "Failed opening /Users/alice/Vault/secret.board and C:\\Users\\bob\\notes.md");
  assert.equal(log.settingsSaveCount, 1);
  assert.equal(log.settingsSaveSkippedCount, 2);
  assert.equal(log.cameraChangesSuppressed, 3);
  assert.equal(log.externalModifyCount, 3);
  assert.equal(log.externalModifyIgnoredCount, 1);
  assert.equal(log.externalReloadCount, 1);
  assert.equal(log.conflictCount, 1);
  assert.equal(redactDiagnosticText("open /Users/alice/my.board").includes("alice"), false);
  assert.equal(redactDiagnosticText("open C:\\Users\\bob\\doc.md").includes("bob"), false);
  assert.equal(log.lastError.includes("alice"), false);
  assert.equal(log.lastError.includes("bob"), false);
  const report = log.formatReport({
    startedAt: log.startedAt,
    environment: { platform: "desktop-app/macos/screen" },
    boardAndStorage: { totalElements: 2 },
    syncAndWrites: { cameraOnlySavesEnabled: false, boardDiskWrites: 0 },
    performance: { renderFrames: 10 },
    input: { pencilDetected: false },
    inputTraceLines: []
  });
  assert.ok(report.includes("Infinite Whiteboard Diagnostic Report (v3)"));
  assert.ok(report.includes("privacy: sanitized-diagnostics (no-board-content, paths-redacted, error-codes-only)"));
  assert.ok(report.includes("[Sync & Write Telemetry]"));
  assert.ok(report.includes("cameraOnlySavesEnabled: false"));
  const shareable = formatShareableIssueReport(report + "\n/Users/charlie/extra.board", "Please paste:");
  assert.ok(shareable.startsWith("Please paste:\n\n```text\n"));
  assert.ok(shareable.endsWith("\n```"));
  assert.equal(shareable.includes("charlie"), false);
});

test("M1 SettingsWriteQueue serializes A->B->A without skipping final write and invalidates on error", async () => {
  const queue = new SettingsWriteQueue<{ v: string }>();
  const written: string[] = [];
  let skipped = 0;
  let releaseB!: () => void;
  const bStarted = new Promise<void>((resolve) => {
    queue.initialize(JSON.stringify({ v: "A" }));
    // Unchanged A -> A skips disk write
    void queue.enqueue({ v: "A" }, async (s) => { written.push(s.v); }, { onSkipped: () => { skipped += 1; } });
    // Enqueue B (blocks inside async write) then immediately revert to A before B finishes
    const pB = queue.enqueue({ v: "B" }, async (s) => {
      written.push(s.v);
      resolve();
      await new Promise<void>((r) => { releaseB = r; });
    });
    const pA = queue.enqueue({ v: "A" }, async (s) => { written.push(s.v); }, { onSkipped: () => { skipped += 1; } });
    void Promise.all([pB, pA]);
  });
  await bStarted;
  releaseB();
  // Drain queue by awaiting one trailing unchanged A -> A (must skip since final saved state is A)
  await queue.enqueue({ v: "A" }, async (s) => { written.push(s.v); }, { onSkipped: () => { skipped += 1; } });
  assert.deepEqual(written, ["B", "A"], "A->B->A must write B then revert back to A on disk");
  assert.equal(skipped, 2, "only the initial and trailing unchanged A writes may be skipped");

  // Failure invalidates cache so a following write with same snapshot still writes
  let failOnce = true;
  let errorCalls = 0;
  const q2 = new SettingsWriteQueue<{ v: string }>();
  q2.initialize(JSON.stringify({ v: "A" }));
  await assert.rejects(() => q2.enqueue({ v: "B" }, async () => {
    if (failOnce) { failOnce = false; throw new Error("disk full"); }
  }, { onError: () => { errorCalls += 1; } }));
  assert.equal(errorCalls, 1);
  let savedAfterError = false;
  await q2.enqueue({ v: "A" }, async () => { savedAfterError = true; });
  assert.equal(savedAfterError, true, "cache must be invalidated after write failure");
});

test("M2 diagnostics redacts spaces, CJK paths, vault paths, emails, and classifies errors without leaking messages", () => {
  const samples = [
    "/Users/alice/My Vault/私人资料.board",
    "/Volumes/Work Drive/secret.board",
    "/storage/emulated/0/Obsidian/隐私.board",
    "C:\\Users\\bob\\My Notes\\机密.md",
    "Private Folder/机密.board",
    "contact alice@example.com"
  ];
  for (const sample of samples) {
    const redacted = redactDiagnosticText(`err ${sample}`);
    for (const leaked of ["alice", "Vault", "私人", "Work", "emulated", "隐私", "bob", "机密", "Private", "example.com"]) {
      assert.equal(redacted.includes(leaked), false, `expected '${leaked}' to be redacted from '${redacted}'`);
    }
  }
  const parseErr = new SyntaxError('Unexpected token "绝密正文" in JSON at position 12');
  const classifiedParse = classifyDiagnosticError(parseErr);
  assert.equal(classifiedParse, "SyntaxError:json-parse");
  const rawErr = new Error("Failed reading /Users/alice/My Vault/私人.board");
  const classifiedRaw = classifyDiagnosticError(rawErr);
  assert.equal(classifiedRaw, "Error:unclassified");
  const log = new PluginDiagnosticsLog(10);
  log.recordError("parse-fail", parseErr);
  assert.equal(log.lastError.includes("绝密"), false);
  const shareable = formatShareableIssueReport(log.formatReport({
    startedAt: log.startedAt,
    environment: {},
    boardAndStorage: {},
    performance: {},
    input: {},
    inputTraceLines: []
  }) + "\n/Users/alice/My Vault/私人资料.board");
  assert.ok(shareable.includes("privacy: sanitized-diagnostics (no-board-content, paths-redacted, error-codes-only)"));
  assert.equal(shareable.includes("私人资料"), false);
  assert.equal(shareable.includes("alice"), false);
});

test("diagnostic storage and mirror retain only known issue fields and error codes", () => {
  const log = new PluginDiagnosticsLog();
  const mirror = new PluginDiagnosticsLog();
  log.setMirror(mirror, "s3");
  log.recordError("board-load-fail", Object.assign(new Error("private message"), { name: "PrivateProject", code: "SECRET_TOKEN" }));
  log.recordError("save-exception", Object.assign(new Error("disk full"), { code: "ENOSPC" }));
  assert.equal(mirror.lastError, "save-exception: [s3] Error:ENOSPC:quota-exceeded");
  assert.doesNotMatch(JSON.stringify(mirror.orderedStickyIssues()), /private|secret/i);
  const clean = mirror.exportSanitizedIssueTail();
  const bad = [
    { ...clean[0], atIso: "private" }, { ...clean[0], category: "private" },
    { ...clean[0], event: "private" }, { ...clean[0], detail: "private note\n```" },
    { ...clean[0], detail: "a".repeat(50000) }, { ...clean[0], detail: { value: "private" } }
  ];
  assert.deepEqual(sanitizePersistedIssues(clean), clean);
  assert.equal(clean.length, 2);
  assert.doesNotMatch(JSON.stringify(sanitizePersistedIssues(bad)), /private|```|a{200}/);
  assert.equal(sanitizePersistedIssues(Array(30).fill(clean[0])).length, 10);
});

test("Diagnostics burst folding, sticky critical ring, cross-board mirror, and dom-guards work cleanly", () => {
  const pluginLog = new PluginDiagnosticsLog(20);
  const viewLog = new PluginDiagnosticsLog(4, 3);
  viewLog.setMirror(pluginLog, "s9");
  // Burst folding: 3 identical consecutive events inside 2s occupy 1 ring slot while counting accurately
  viewLog.record("save", "save-fail", "Error:quota-exceeded");
  viewLog.record("save", "save-fail", "Error:quota-exceeded");
  viewLog.record("save", "save-fail", "Error:quota-exceeded");
  assert.equal(viewLog.size, 1);
  assert.equal(viewLog.saveErrorCount, 3);
  assert.equal(viewLog.orderedEntries()[0].repeats, 3);
  // Sticky ring survives > limit routine events
  viewLog.recordError("sync-err", new Error("network down"));
  for (let i = 0; i < 6; i += 1) {
    viewLog.record("tool", "tool-switch", `t${i}`);
  }
  assert.equal(viewLog.size, 4);
  assert.equal(viewLog.stickySize, 2);
  const formatted = viewLog.formatReport({
    startedAt: viewLog.startedAt,
    environment: {},
    boardAndStorage: {},
    performance: {},
    input: {},
    previousSessionErrors: ["2026-12-30T00:00:00.000Z [error] old-err | Error:timeout"],
    inputTraceLines: []
  });
  assert.ok(formatted.includes("[Previous Session Critical Issues]"));
  assert.ok(formatted.includes("[Recent Critical Issues (Sticky)]"));
  assert.ok(formatted.includes("(×3)"));
  assert.ok(formatted.includes("old-err"));
  // Mirror forwarded opaque tag s9 to pluginLog
  assert.ok(pluginLog.orderedEntries().some((e) => e.detail.includes("[s9]")));
  assert.ok(viewLog.exportSanitizedIssueTail(10).length <= 10);
  // Cross-realm dom-guards accept plain node-shaped objects
  assert.equal(isDomNode({ nodeType: 3 }), true);
  assert.equal(isDomNode(null), false);
  assert.equal(isDomElement({ nodeType: 1, tagName: "DIV" }), true);
  assert.equal(isDomElement({ nodeType: 3 }), false);
  assert.equal(isHtmlButton({ nodeType: 1, tagName: "BUTTON" }), true);
  assert.equal(isHtmlButton({ nodeType: 1, tagName: "DIV" }), false);
});

test("mergeSettings validates shapeBarOffsetY and uiScale safely", () => {
  const valid = mergeSettings({ shapeBarOffsetY: 0.8, uiScale: "compact" });
  assert.equal(valid.shapeBarOffsetY, 0.8);
  assert.equal(valid.uiScale, "compact");
  const clamped = mergeSettings({ shapeBarOffsetY: 2.5, uiScale: "bogus" as never });
  assert.equal(clamped.shapeBarOffsetY, 1);
  assert.equal(clamped.uiScale, "auto");
});

test("normalizeExportFolderPath and buildExportTargetPath validate vault destinations", () => {
  assert.equal(normalizeExportFolderPath(undefined), DEFAULT_EXPORT_FOLDER);
  assert.equal(normalizeExportFolderPath(null), DEFAULT_EXPORT_FOLDER);
  assert.equal(normalizeExportFolderPath(""), "");
  assert.equal(normalizeExportFolderPath("  /  "), "");
  assert.equal(normalizeExportFolderPath(" /Projects//2026/Diagrams/ "), "Projects/2026/Diagrams");
  assert.equal(normalizeExportFolderPath("../escape"), null);
  assert.equal(normalizeExportFolderPath("a\\b"), null);
  assert.equal(normalizeExportFolderPath("C:foo"), null);
  assert.equal(buildExportTargetPath("", "demo.png"), "demo.png");
  assert.equal(buildExportTargetPath("Projects/2026", "demo.pdf"), "Projects/2026/demo.pdf");
});

test("mergeSettings validates exportDestination and exportFolder safely", () => {
  const defaults = mergeSettings(null);
  assert.equal(defaults.exportDestination, "vault");
  assert.equal(defaults.exportFolder, DEFAULT_EXPORT_FOLDER);
  const custom = mergeSettings({ exportDestination: "system", exportFolder: "Exports/Board/" });
  assert.equal(custom.exportDestination, "system");
  assert.equal(custom.exportFolder, "Exports/Board");
  const root = mergeSettings({ exportDestination: "invalid" as never, exportFolder: "/" });
  assert.equal(root.exportDestination, "vault");
  assert.equal(root.exportFolder, "");
  const unsafe = mergeSettings({ exportFolder: "../secret" });
  assert.equal(unsafe.exportFolder, DEFAULT_EXPORT_FOLDER);
});

test("i18n module resolves locales, interpolates placeholders, and keeps ZH/EN key parity", () => {
  const zhKeys = Object.keys(ZH).sort();
  const enKeys = Object.keys(EN).sort();
  assert.deepEqual(enKeys, zhKeys, "EN and ZH dictionaries must contain the exact same keys");
  assert.equal(normalizeLocaleTag("zh-CN"), "zh");
  assert.equal(normalizeLocaleTag("zh-TW"), "zh");
  assert.equal(normalizeLocaleTag("en-US"), "en");
  assert.equal(normalizeLocaleTag("fr"), "en");
  assert.equal(resolveLocale("zh", "en-US"), "zh");
  assert.equal(resolveLocale("en", "zh-CN"), "en");
  assert.equal(resolveLocale("auto", "zh-Hans"), "zh");
  assert.equal(resolveLocale("auto", "en-GB"), "en");
  setActiveLanguage("en");
  assert.equal(t("header.paper"), "Paper & Background");
  assert.equal(t("selection.copiedNotice", { count: 3 }), "Copied 3 item(s).");
  setActiveLanguage("zh");
  assert.equal(t("header.paper"), "纸张与背景");
  assert.equal(t("selection.copiedNotice", { count: 3 }), "已复制 3 个元素。");
  setActiveLanguage("auto");
});

test("mergeSettings validates language setting and paper tones expose dot visibility metadata", () => {
  assert.equal(mergeSettings(null).language, "auto");
  assert.equal(mergeSettings({ language: "zh" }).language, "zh");
  assert.equal(mergeSettings({ language: "en" }).language, "en");
  assert.equal(mergeSettings({ language: "jp" as never }).language, "auto");
  for (const [key, meta] of Object.entries(PAPER_TONES)) {
    assert.match(meta.dot, /^#[0-9a-f]{6}$/i, `paper tone ${key} must define hex dot color`);
    assert.ok(meta.dotAlpha >= 0.7 && meta.dotAlpha <= 1, `paper tone ${key} dotAlpha must stay clearly visible`);
  }
});

test("huge folded calligraphy strokes cap resampling and chunk Path2D output", () => {
  const pts = [];
  for (let i = 0; i < 8000; i++) {
    const cluster = i >= 3000 && i < 3600;
    const x = cluster ? 100 + (i % 3) * 0.25 : 100 + Math.sin(i * 0.28) * 140 + (i % 2) * 0.8;
    const y = cluster ? 200 + (i % 2) * 0.25 : 200 + Math.cos(i * 0.31) * 90 + (i % 3) * 0.7;
    pts.push({ x, y, pressure: 0.4 + 0.3 * Math.sin(i * 0.1), time: i * 4 });
  }
  const brush = {
    kind: "pen" as const,
    color: "#1c1c1e",
    size: 7.5,
    opacity: 1,
    pressure: "standard" as const,
    inkEngine: "calligraphy" as const,
    stabilization: 0.42,
    taper: 0.65
  };
  const started = performance.now();
  const geom = buildCalligraphyGeometry(pts, brush, true);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 200, `buildCalligraphyGeometry took too long: ${elapsed.toFixed(1)}ms`);
  assert.ok(geom.samples.length <= 16000, `samples exploded to ${geom.samples.length}`);
  assert.equal(geom.hasFold, true);

  const prevPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  class StubPath2D {
    ops = 0;
    moveTo() { this.ops++; }
    lineTo() { this.ops++; }
    arc() { this.ops++; }
    quadraticCurveTo() { this.ops++; }
    closePath() { this.ops++; }
  }
  (globalThis as { Path2D?: unknown }).Path2D = StubPath2D;
  try {
    const paths = geometryToPaths(geom);
    assert.ok(paths.length > 1, `expected chunked Path2D[], got ${paths.length}`);
    for (const p of paths) {
      assert.ok((p as unknown as StubPath2D).ops <= 1600, `chunk exceeded safe subpath budget: ${(p as unknown as StubPath2D).ops}`);
    }
  } finally {
    (globalThis as { Path2D?: unknown }).Path2D = prevPath2D;
  }
});

test("minimap bounds stay anchored to board content while panning or zooming and fall back when empty", () => {
  const content = { minX: 100, minY: 200, maxX: 2100, maxY: 1200 };
  const normalView = { minX: 400, minY: 300, maxX: 1200, maxY: 900 };
  const farView = { minX: 9000, minY: -5000, maxX: 9800, maxY: -4400 };
  const zoomedOutView = { minX: -5000, minY: -5000, maxX: 15000, maxY: 15000 };

  const base = computeMinimapBounds(content, normalView, 120);
  // padX = max(120, 2000 * 0.08) = 160; padY = max(120, 1000 * 0.08) = 120
  assert.deepEqual(base, { minX: -60, minY: 80, maxX: 2260, maxY: 1320 });
  assert.deepEqual(computeMinimapBounds(content, farView, 120), base);
  assert.deepEqual(computeMinimapBounds(content, zoomedOutView, 120), base);

  assert.deepEqual(computeMinimapBounds(null, normalView, 120), {
    minX: 280,
    minY: 180,
    maxX: 1320,
    maxY: 1020
  });
});

test("minimap viewport indicator clamps cleanly inside edges with minimum size", () => {
  assert.deepEqual(clampMinimapViewport({ x: 40, y: 20, w: 50, h: 30 }, 176, 104), {
    x: 40, y: 20, w: 50, h: 30
  });
  // Tiny zoomed-in box expands to minimum 8px centered
  assert.deepEqual(clampMinimapViewport({ x: 50, y: 50, w: 2, h: 4 }, 176, 104), {
    x: 47, y: 48, w: 8, h: 8
  });
  // Panned far outside clamps to nearest inner edge
  assert.deepEqual(clampMinimapViewport({ x: 400, y: -200, w: 24, h: 16 }, 176, 104), {
    x: 151, y: 1, w: 24, h: 16
  });
  // Zoomed far out caps inside [1, 1, 175, 103]
  assert.deepEqual(clampMinimapViewport({ x: -100, y: -80, w: 500, h: 300 }, 176, 104), {
    x: 1, y: 1, w: 174, h: 102
  });
});

test("zoom step ladder walks preset stops cleanly and snaps arbitrary zoom levels", () => {
  const up: number[] = [ZOOM_PRESET_STEPS[0]];
  for (let i = 1; i < ZOOM_PRESET_STEPS.length; i += 1) {
    up.push(nextZoomStep(up[up.length - 1], 1));
  }
  assert.deepEqual(up, [...ZOOM_PRESET_STEPS]);
  assert.equal(nextZoomStep(8, 1), 8);

  const down: number[] = [ZOOM_PRESET_STEPS[ZOOM_PRESET_STEPS.length - 1]];
  for (let i = 1; i < ZOOM_PRESET_STEPS.length; i += 1) {
    down.push(nextZoomStep(down[down.length - 1], -1));
  }
  assert.deepEqual(down, [...ZOOM_PRESET_STEPS].reverse());
  assert.equal(nextZoomStep(0.1, -1), 0.1);

  assert.equal(nextZoomStep(0.37, 1), 0.5);
  assert.equal(nextZoomStep(0.37, -1), 0.33);
  assert.equal(nextZoomStep(0.88, 1), 1);
  assert.equal(nextZoomStep(0.88, -1), 0.75);

  // Values rounding to 100% must advance past 100% instead of appearing stuck
  assert.equal(nextZoomStep(0.996, 1), 1.25);
  assert.equal(nextZoomStep(1.004, -1), 0.75);
});

test("M02 empty external file content is never ignored as a pending write", () => {
  assert.equal(isExternalContent("", '{"schemaVersion":6}', null), true);
  assert.equal(isExternalContent("", "", null), false);

  const clean = new BoardSaveState();
  clean.initialize('{"schemaVersion":6}');
  assert.equal(clean.classifyExternal(""), "reload");

  const dirty = new BoardSaveState();
  dirty.initialize('{"schemaVersion":6}');
  dirty.markDirty(true);
  assert.equal(dirty.classifyExternal(""), "conflict");
});

test("M07 stroke serialization cache invalidates on interior point mutation or reorder", () => {
  const board = emptyBoard();
  const stroke: Stroke = {
    id: "m07-stroke", type: "stroke", tool: "pen", color: "#111111", size: 3,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [
      { x: 0, y: 0, pressure: 0.5, time: 0 },
      { x: 10, y: 20, pressure: 0.5, time: 10 },
      { x: 30, y: 40, pressure: 0.6, time: 20 },
      { x: 100, y: 100, pressure: 0.5, time: 30 }
    ]
  };
  board.elements.push(stroke);
  const first = serializeBoard(board);
  assert.ok(first.includes('"x":10,"y":20'));

  // Mutate interior point x/y without changing updatedAt, pointCount, or endpoints
  stroke.points[1].x = 12;
  stroke.points[1].y = 25;
  const second = serializeBoard(board);
  assert.ok(second.includes('"x":12,"y":25'));

  // Mutate interior point pressure & time
  stroke.points[2].pressure = 0.9;
  stroke.points[2].time = 25;
  const third = serializeBoard(board);
  assert.ok(third.includes('"pressure":0.9,"time":25'));

  // Swap two interior points (sums unchanged, weighted checksum must catch!)
  const tmp = stroke.points[1];
  stroke.points[1] = stroke.points[2];
  stroke.points[2] = tmp;
  const fourth = serializeBoard(board);
  const parsed = parseBoard(fourth);
  const pts = (parsed.elements[0] as Stroke).points;
  assert.equal(pts[1].x, 30);
  assert.equal(pts[2].x, 12);

  // BLOCKER-03: exact numerical collision counterexample ([0,100,0,100,0] vs [0,0,200,0,0])
  // Both have len=5, first=0, last=0, sumX=200, weighted=822
  const collisionBoard = emptyBoard();
  const collisionStroke: Stroke = {
    id: "b03-collision", type: "stroke", tool: "pen", color: "#111111", size: 3,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [0, 100, 0, 100, 0].map((x) => ({ x, y: 0, pressure: 0, time: 0 }))
  };
  collisionBoard.elements.push(collisionStroke);
  const beforeCollision = serializeBoard(collisionBoard);
  assert.equal(beforeCollision, serializeBoardUncached(collisionBoard));
  collisionStroke.points[1].x = 0;
  collisionStroke.points[2].x = 200;
  collisionStroke.points[3].x = 0;
  const afterCollision = serializeBoard(collisionBoard);
  assert.equal(afterCollision, serializeBoardUncached(collisionBoard));
  assert.ok(afterCollision.includes('"x":200'));
  assert.notEqual(afterCollision, beforeCollision);
});

test("M19 eraser exact tangency and endpoint touch leave stroke intact while crossing splits cleanly", () => {
  const stroke: Stroke = {
    id: "m19-line", type: "stroke", tool: "pen", color: "#000000", size: 4,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [
      { x: 0, y: 0, pressure: 0.5, time: 0 },
      { x: 200, y: 0, pressure: 0.5, time: 100 }
    ]
  };
  // Total radius = eraserRadius (8) + strokeRadius (2) = 10 -> exact tangency at y = 10
  const tangent = eraseStrokeAt(stroke, { x: 100, y: 10 }, 8, () => "frag-t");
  assert.equal(tangent.changed, false);
  assert.equal(tangent.fragments.length, 1);
  assert.equal(tangent.fragments[0].points.length, 2);
  assert.equal(tangent.fragments[0].points[1].x, 200);

  // Endpoint-only touch at (210, 0) with total radius 10
  const endpoint = eraseStrokeAt(stroke, { x: 210, y: 0 }, 8, () => "frag-e");
  assert.equal(endpoint.changed, false);
  assert.equal(endpoint.fragments.length, 1);

  // True crossing splits cleanly into two fragments [0, 90] and [110, 200]
  let seq = 0;
  const crossed = eraseStrokeAt(stroke, { x: 100, y: 0 }, 8, () => `frag-${++seq}`);
  assert.equal(crossed.changed, true);
  assert.equal(crossed.fragments.length, 2);
  assert.equal(crossed.fragments[0].points[0].x, 0);
  assert.ok(Math.abs(crossed.fragments[0].points[1].x - 90) < 1e-6);
  assert.ok(Math.abs(crossed.fragments[1].points[0].x - 110) < 1e-6);
  assert.equal(crossed.fragments[1].points[1].x, 200);
});

test("M08 applyIncrementalIndexAndCacheDiff rebuilds spatial order on non-tail undo insertion", () => {
  const now = "2026-12-26T00:00:00.000Z";
  const a = createShapeElement("rectangle", { x: 0, y: 0 }, now, "m08-a");
  const b = createShapeElement("rectangle", { x: 10, y: 10 }, now, "m08-b");
  const c = createShapeElement("rectangle", { x: 20, y: 20 }, now, "m08-c");
  const index = new ElementSpatialIndex(512);
  const cache = new Map<string, { pointCount: number; path: Path2D }>();
  const initial = [a, b, c];
  index.rebuild(initial);

  const afterDelete = [a, c];
  applyIncrementalIndexAndCacheDiff(initial, afterDelete, index, cache);
  assert.deepEqual(index.query(afterDelete, { minX: -200, minY: -200, maxX: 400, maxY: 400 }).map((e) => e.id), ["m08-a", "m08-c"]);

  const afterUndo = [a, b, c];
  applyIncrementalIndexAndCacheDiff(afterDelete, afterUndo, index, cache);
  assert.deepEqual(index.query(afterUndo, { minX: -200, minY: -200, maxX: 400, maxY: 400 }).map((e) => e.id), ["m08-a", "m08-b", "m08-c"]);
});

test("M18 & N05 layout ops exclude bound connectors and cluster rows deterministically", () => {
  const now = "2026-12-26T00:00:00.000Z";
  const n1 = createShapeElement("rectangle", { x: 0, y: 0 }, now, "n1");
  const n2 = createShapeElement("rectangle", { x: 400, y: 200 }, now, "n2");
  const arrow = createConnectorElement(n1, n2, "orthogonal", now, "arr-1");
  const selected = new Set([n1.id, n2.id, arrow.id]);

  // Grid arrange skips bound connector
  const arranged = arrangeElementsInGrid([n1, n2, arrow], selected);
  assert.ok(arranged !== null);
  assert.deepEqual(arranged.before.map((e) => e.id), ["n1", "n2"]);
  const afterGridAll = [arranged.after[0], arranged.after[1], arrow];
  const synced = syncConnectedShapes(afterGridAll, new Set(["n1", "n2"]));
  assert.equal(synced.after.length, 1);
  assert.equal(synced.after[0].id, "arr-1");

  // Align & distribute skip bound connector
  const aligned = alignElements([n1, n2, arrow], selected, "top");
  assert.equal((aligned[2] as BoardShape).y, arrow.y);
  const n3 = createShapeElement("rectangle", { x: 800, y: 0 }, now, "n3");
  const distributed = distributeElements([n1, n2, n3, arrow], new Set(["n1", "n2", "n3", "arr-1"]), "horizontal");
  assert.equal((distributed[3] as BoardShape).x, arrow.x);

  // N05 transitive row clustering: minY = 0, 23, 46 all stay in row 0 under any permutation
  const r1 = { ...createShapeElement("rectangle", { x: 300, y: 0 }, now, "r1"), x: 300, y: 0 };
  const r2 = { ...createShapeElement("rectangle", { x: 100, y: 23 }, now, "r2"), x: 100, y: 23 };
  const r3 = { ...createShapeElement("rectangle", { x: 200, y: 46 }, now, "r3"), x: 200, y: 46 };
  const orderA = arrangeElementsInGrid([r1, r2, r3], new Set(["r1", "r2", "r3"]), { columns: 3 })!.before.map((e) => e.id);
  const orderB = arrangeElementsInGrid([r3, r1, r2], new Set(["r1", "r2", "r3"]), { columns: 3 })!.before.map((e) => e.id);
  assert.deepEqual(orderA, ["r2", "r3", "r1"]);
  assert.deepEqual(orderB, orderA);
});

test("M17 UpdateBoardGroupsCommand participates in BoardHistory undo/redo", () => {
  const board = emptyBoard();
  const history = new BoardHistory();
  const coordinator = new BoardEditCoordinator(() => true, history);
  let groups: Record<string, string[]> | null = null;
  const cmd = new UpdateBoardGroupsCommand(
    null,
    { g1: ["a", "b"] },
    (next) => { groups = next; },
    "group"
  );
  const after = coordinator.submit(board, cmd);
  assert.ok(after !== null);
  assert.deepEqual(groups, { g1: ["a", "b"] });
  const undone = coordinator.undo(after);
  assert.ok(undone !== null);
  assert.equal(groups, null);
  const redone = coordinator.redo(undone);
  assert.ok(redone !== null);
  assert.deepEqual(groups, { g1: ["a", "b"] });
});

test("M21 measureTextElementRequiredHeight grows long CJK and multiline text without shrinking", () => {
  const shortBox = { width: 240, height: 68, fontSize: 16, variant: "text" as const };
  assert.equal(measureTextElementRequiredHeight(shortBox, "", null), 68);
  assert.ok(measureTextElementRequiredHeight(shortBox, "Hello", null) <= 68);

  const largeBox = { width: 240, height: 300, fontSize: 16, variant: "text" as const };
  assert.ok(measureTextElementRequiredHeight(largeBox, "Short line", null) < largeBox.height);

  const longText = Array.from({ length: 10 }, (_, i) => `第${i + 1}行：这是一段比较长的中文说明文字用于验证自动扩高逻辑`).join("\n");
  const required = measureTextElementRequiredHeight(shortBox, longText, null);
  assert.ok(required > 200, `expected long text height > 200, got ${required}`);
});

test("M11 huge calligraphy stroke resampling covers full trajectory without mid-stroke truncation", () => {
  const pts = Array.from({ length: 1200 }, (_, i) => {
    const t = i / 1199;
    return {
      x: t * 25000,
      y: Math.sin(t * Math.PI) * 4000,
      pressure: 0.5,
      time: i * 4
    };
  });
  const resampled = resampleCentripetal(pts, 0.9, 16000);
  assert.ok(resampled.length <= 16000, `expected <= 16000 samples, got ${resampled.length}`);
  assert.equal(resampled[0].x, 0);
  assert.equal(resampled[resampled.length - 1].x, 25000);
  const nearMid = resampled.some((p) => p.x > 11500 && p.x < 13500 && p.y > 3500);
  assert.equal(nearMid, true, "global resampling must preserve midpoint curve instead of jumping to end");
});

test("M14 extreme finite coordinates stay bounded in spatial index and classic resampling", () => {
  const index = new ElementSpatialIndex(512);
  const extreme: BoardShape = {
    id: "m14-extreme", type: "shape", kind: "rectangle",
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    x: 1e20, y: -1e20, width: 100, height: 100, rotation: 0, strokeColor: "#000", strokeWidth: 2
  };
  index.upsert(extreme);
  const found = index.query([extreme], { minX: -1e20, minY: -1e20, maxX: 1e20, maxY: 1e20 });
  assert.equal(found.length, 1);

  const far = resampleCenterline([
    { x: 0, y: 0, pressure: 0.5, time: 0 },
    { x: 1e9, y: 0, pressure: 0.5, time: 100 }
  ], 0.9);
  assert.ok(far.length <= 200_001, `expected bounded resample length, got ${far.length}`);
  assert.equal(far[far.length - 1].x, 1e9);
});

test("M24 & M25 export plan removes 0.05 floor clipping and enforces platform pixel budgets", () => {
  const wideLeft = createShapeElement("rectangle", { x: 0, y: 0 }, "2026-12-26T00:00:00.000Z", "w-l");
  const wideRight = createShapeElement("rectangle", { x: 200_000, y: 10_000 }, "2026-12-26T00:00:00.000Z", "w-r");
  const widePlan = planExportDimensions([wideLeft, wideRight], 2);
  assert.ok(widePlan !== null);
  assert.ok(widePlan.effectiveScale < 0.05, `expected scale < 0.05 to prevent clipping, got ${widePlan.effectiveScale}`);
  assert.ok(widePlan.cssWidth * widePlan.effectiveScale <= MAX_EXPORT_DIMENSION + 1e-6);

  const bigA = createShapeElement("rectangle", { x: 0, y: 0 }, "2026-12-26T00:00:00.000Z", "b-a");
  const bigB = createShapeElement("rectangle", { x: 10_000, y: 10_000 }, "2026-12-26T00:00:00.000Z", "b-b");
  const desktopPlan = planExportDimensions([bigA, bigB], 2, 40, MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS_DESKTOP)!;
  assert.ok(desktopPlan.pixelWidth * desktopPlan.pixelHeight <= MAX_EXPORT_PIXELS_DESKTOP * 1.01);
  const mobilePlan = planExportDimensions([bigA, bigB], 2, 40, MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS_MOBILE)!;
  assert.ok(mobilePlan.pixelWidth * mobilePlan.pixelHeight <= MAX_EXPORT_PIXELS_MOBILE * 1.01);
});

test("M12 eraseStrokeSamplesBatch returns null cleanly on bbox hit with geometry miss", () => {
  const stroke: Stroke = {
    id: "m12-diag", type: "stroke", tool: "pen", color: "#000", size: 2,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
    points: [
      { x: 0, y: 0, pressure: 0.5, time: 0 },
      { x: 200, y: 200, pressure: 0.5, time: 10 }
    ]
  };
  const index = new ElementSpatialIndex(512);
  const cache = new Map<string, { pointCount: number; path: Path2D }>();
  index.rebuild([stroke]);
  // (180, 20) is well inside bbox [0..200, 0..200] but far from the diagonal
  const miss = eraseStrokeSamplesBatch([stroke], [{ x: 180, y: 20 }], 5, false, index, cache, () => "unused");
  assert.equal(miss, null);

  let seq = 0;
  const hit = eraseStrokeSamplesBatch([stroke], [{ x: 100, y: 100 }], 5, false, index, cache, () => `frag-${++seq}`);
  assert.ok(hit !== null && hit.length === 2);
});

test("M13 ImageAssetCache enforces hard decoded ceiling, bounded concurrency, and dimension timeout", async () => {
  const images: Array<{ src: string; naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null }> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (path) => `resource:${path}`, onReady: () => undefined },
    () => {
      const image = { src: "", naturalWidth: 5, naturalHeight: 5, onload: null, onerror: null };
      images.push(image);
      return image as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => undefined },
    { maxImages: 2, maxDecodedBytes: 64, hardMaxDecodedBytes: 160, maxConcurrentLoads: 2 }
  );
  cache.retainVisible(["1.png", "2.png", "3.png", "4.png"]);
  assert.equal(images.length, 2, "must cap initial concurrent image decodes to maxConcurrentLoads");
  // Finishing image 0 (100 B) drains image 2; finishing image 1 (total 200 B > 160 B hard limit) evicts oldest
  images[0].onload?.();
  assert.equal(images.length, 3, "completing an in-flight image must start the next queued image");
  images[1].onload?.();
  assert.ok(cache.stats.estimatedBytes <= 160, `expected hard ceiling <= 160, got ${cache.stats.estimatedBytes}`);
  assert.equal(cache.get("1.png"), undefined, "oldest visible entry must be evicted past hard ceiling");
  assert.equal(images[0].src, "");
  cache.release();

  // Verify readImageUrlDimensions times out cleanly with fallback
  const prevImage = (globalThis as { Image?: unknown }).Image;
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { Image: unknown }).Image = class StallingImage {
    naturalWidth = 0;
    naturalHeight = 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src = "";
  };
  (globalThis as { window?: unknown }).window = { setTimeout, clearTimeout };
  try {
    const dims = await readImageUrlDimensions("https://example.invalid/slow.png", { width: 321, height: 123 }, 20);
    assert.deepEqual(dims, { width: 321, height: 123 });
  } finally {
    (globalThis as { Image?: unknown }).Image = prevImage;
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test("N06 monotonic scaling never reverses out-of-range valid sizes and N09 reorder skips locked items", () => {
  const now = "2026-12-26T00:00:00.000Z";
  const thickStroke: Stroke = {
    id: "n06-s", type: "stroke", tool: "pen", color: "#000", size: 22,
    createdAt: now, updatedAt: now, points: [{ x: 0, y: 0, pressure: 0.5, time: 0 }]
  };
  assert.equal(scaleSelectedStrokesSize([thickStroke], new Set(["n06-s"]), 1.25, now), null);
  assert.equal(scaleSelectedStrokesSize([thickStroke], new Set(["n06-s"]), 0.8, now)?.after[0].size, 16);

  const bigText: BoardText = {
    id: "n06-t", type: "text", variant: "text", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 200, height: 80, rotation: 0, text: "A", fontSize: 110, color: "#000"
  };
  const bigShape: BoardShape = {
    id: "n06-sh", type: "shape", kind: "rectangle", createdAt: now, updatedAt: now,
    x: 0, y: 0, width: 100, height: 60, rotation: 0, strokeColor: "#000", strokeWidth: 30
  };
  assert.equal(adjustSelectedFontOrWidth([bigText, bigShape], new Set(["n06-t", "n06-sh"]), 1.25, now), null);
  const shrunk = adjustSelectedFontOrWidth([bigText, bigShape], new Set(["n06-t", "n06-sh"]), 0.8, now);
  assert.equal((shrunk?.after[0] as BoardText).fontSize, 88);
  assert.equal((shrunk?.after[1] as BoardShape).strokeWidth, 24);

  // N09: passing unlocked-only IDs keeps locked elements stationary
  const a = createShapeElement("rectangle", { x: 0, y: 0 }, now, "n09-a");
  const locked = { ...createShapeElement("rectangle", { x: 20, y: 0 }, now, "n09-l"), locked: true as const };
  const c = createShapeElement("rectangle", { x: 40, y: 0 }, now, "n09-c");
  const unlockedIds = new Set(["n09-a"]);
  const reordered = reorderElements([a, locked, c], unlockedIds, "front").map((e) => e.id);
  assert.deepEqual(reordered, ["n09-l", "n09-c", "n09-a"]);
});

test("U02 planQuickAdd avoids overlapping existing nodes and preserves 4-arg behavior", () => {
  const now = "2026-12-26T00:00:00.000Z";
  let seq = 0;
  const nextId = () => `u02-${++seq}`;
  const source = createShapeElement("rectangle", { x: 100, y: 100 }, now, "u02-src");
  const unblocked = planQuickAdd(source, "right", now, nextId);
  assert.ok(unblocked);
  const blocker = createShapeElement("rectangle", {
    x: unblocked.node.x + unblocked.node.width / 2,
    y: unblocked.node.y + unblocked.node.height / 2
  }, now, "u02-blocker");
  blocker.width = unblocked.node.width;
  blocker.height = unblocked.node.height;

  const avoided = planQuickAdd(source, "right", now, nextId, [source, blocker]);
  assert.ok(avoided);
  const a = avoided.node;
  const b = blocker;
  const pad = 12;
  const overlaps =
    a.x < b.x + b.width + pad &&
    a.x + a.width > b.x - pad &&
    a.y < b.y + b.height + pad &&
    a.y + a.height > b.y - pad;
  assert.equal(overlaps, false, "quick-add node must not overlap existing blocker");
  assert.equal(avoided.connector.endElementId, avoided.node.id);
  assert.equal(avoided.connector.startElementId, source.id);
});

test("N15 InputToolMetrics.compactSummary localizes short labels for zh and en", () => {
  const metrics = new InputToolMetrics();
  const pen = metrics.recordStart("pen", "pointer");
  metrics.recordCompletion(pen);
  metrics.recordStart("ballpoint", "pointer");
  metrics.recordStart("highlighter", "touch");
  metrics.recordStart("laser", "pointer");
  try {
    setActiveLanguage("zh");
    const zhSummary = metrics.compactSummary();
    assert.ok(zhSummary.includes("钢 1/1"));
    assert.ok(zhSummary.includes("圆 1/0"));
    assert.ok(zhSummary.includes("荧 1/0"));
    assert.ok(zhSummary.includes("激 1/0"));

    setActiveLanguage("en");
    const enSummary = metrics.compactSummary();
    assert.ok(enSummary.includes("Pen 1/1"));
    assert.ok(enSummary.includes("Ball 1/0"));
    assert.ok(enSummary.includes("Hi 1/0"));
    assert.ok(enSummary.includes("Las 1/0"));
    assert.equal(/[\u4e00-\u9fff]/.test(enSummary), false, "English compactSummary must not contain CJK characters");
  } finally {
    setActiveLanguage("auto");
  }
});

test("BLOCKER-05 classic resampleCenterline covers full trajectory & tail loop at 200k, 250k, 1M and 150k tiny segments", () => {
  const buildWithTailLoop = (count: number, step: number) => {
    const pts = new Array(count);
    const loopStart = Math.floor(count * 0.9);
    for (let i = 0; i < count; i++) {
      if (i < loopStart) {
        pts[i] = { x: i * step, y: Math.sin(i * 0.01) * 5, pressure: 0.4 + (i % 5) * 0.05, time: i };
      } else {
        const u = (i - loopStart) / Math.max(1, count - 1 - loopStart);
        pts[i] = { x: loopStart * step + u * 200, y: Math.sin(u * Math.PI * 2) * 250, pressure: 0.85, time: i };
      }
    }
    pts[0].pressure = 0.23;
    pts[count - 1].pressure = 0.91;
    return pts;
  };

  for (const [count, step] of [[150_000, 1.5], [200_000, 0.5], [250_000, 0.5], [1_000_000, 0.5]] as const) {
    const pts = buildWithTailLoop(count, step);
    const origFirst = { ...pts[0] };
    const origLast = { ...pts[pts.length - 1] };
    const resampled = resampleCenterline(pts, 0.9);
    assert.ok(resampled.length <= 200_000, `count=${count} exceeded cap: ${resampled.length}`);
    assert.deepEqual(pts[0], origFirst, "input start point must stay unmutated");
    assert.deepEqual(pts[pts.length - 1], origLast, "input end point must stay unmutated");
    assert.equal(resampled[0].x, origFirst.x);
    assert.equal(resampled[0].pressure, origFirst.pressure);
    assert.equal(resampled[resampled.length - 1].x, origLast.x);
    assert.equal(resampled[resampled.length - 1].pressure, origLast.pressure);

    // Final 15% of output must contain the distinct +/-250 tail loop (zero premature truncation!)
    const tail = resampled.slice(Math.floor(resampled.length * 0.85));
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of tail) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    assert.ok(maxY > 200 && minY < -200, `count=${count} tail loop missing: minY=${minY} maxY=${maxY}`);
  }
});

test("MAJOR-01 oversized visible image defers without reload thrash; MAJOR-03 floors & bounds export pixels; MAJOR-08 deepClone fallback", () => {
  // MAJOR-01
  type MockImg = { naturalWidth: number; naturalHeight: number; src: string; onload: (() => void) | null; onerror: (() => void) | null };
  const created: MockImg[] = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (p) => `app://${p}`, onReady: () => {} },
    () => {
      const img: MockImg = { naturalWidth: 4000, naturalHeight: 4000, src: "", onload: null, onerror: null };
      created.push(img);
      queueMicrotask(() => img.onload?.());
      return img as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => {} },
    { maxImages: 4, maxDecodedBytes: 10 * 1024 * 1024, hardMaxDecodedBytes: 20 * 1024 * 1024 }
  );
  cache.retainVisible(["huge.png"]);
  // Simulate load complete (~64 MB > 20 MB hardLimit)
  created[0].onload?.();
  assert.equal(cache.get("huge.png"), undefined, "MAJOR-01: single oversized image must be evicted under hard ceiling");
  cache.retainVisible(["huge.png"]);
  assert.equal(created.length, 1, "MAJOR-01: identical visible set must not thrash-reload deferred oversized image");
  cache.retainVisible(["huge.png", "other.png"]);
  assert.ok(created.length >= 2, "MAJOR-01: changing visible set resets admission");
  cache.release();

  // MAJOR-03: Codex exact 5000x4000 mobile counterexample + non-finite guards
  const rect: BoardShape = {
    id: "m03-exp", type: "shape", kind: "rectangle",
    x: 0, y: 0, width: 5000 - 96, height: 4000 - 96, rotation: 0,
    strokeColor: "#000", strokeWidth: 2,
    createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z"
  };
  const mobilePlan = planExportDimensions([rect], 2, 48, 8192, 16_777_216);
  assert.ok(mobilePlan);
  assert.ok(
    mobilePlan.pixelWidth * mobilePlan.pixelHeight <= 16_777_216,
    `MAJOR-03: ${mobilePlan.pixelWidth}x${mobilePlan.pixelHeight}=${mobilePlan.pixelWidth * mobilePlan.pixelHeight} exceeded 16,777,216`
  );
  assert.equal(planExportDimensions([rect], Number.NaN), null);
  assert.equal(planExportDimensions([rect], -1), null);
  assert.equal(planExportDimensions([{ ...rect, width: Number.POSITIVE_INFINITY }], 1), null);

  // MAJOR-08: deepClone works when structuredClone is absent
  const orig = (globalThis as { structuredClone?: unknown }).structuredClone;
  (globalThis as { structuredClone?: unknown }).structuredClone = undefined;
  try {
    const src = { a: 1, nested: { b: [2, 3] } };
    const copy = deepClone(src);
    assert.deepEqual(copy, src);
    copy.nested.b[0] = 99;
    assert.equal(src.nested.b[0], 2);
  } finally {
    (globalThis as { structuredClone?: unknown }).structuredClone = orig;
  }

  // CR50 (MIN3-01): rotated text editor + unrotated Done button stay strictly inside visualViewport
  for (const rotationDeg of [85, 90, 180]) {
    const parentRect = { left: 20, top: 0, width: 320, height: 640 };
    const viewport = { offsetLeft: 60, offsetTop: 12, width: 220, height: 320 };
    const layout = clampEditorAndDoneToVisualViewport(180, 260, 240, 120, rotationDeg, parentRect, viewport, { width: 64, height: 28 });
    const rad = (rotationDeg * Math.PI) / 180;
    const aabbW = layout.w * Math.abs(Math.cos(rad)) + layout.h * Math.abs(Math.sin(rad));
    const aabbH = layout.w * Math.abs(Math.sin(rad)) + layout.h * Math.abs(Math.cos(rad));
    const cx = layout.x + layout.w / 2;
    const cy = layout.y + layout.h / 2;
    const visLeft = viewport.offsetLeft - parentRect.left + 12;
    const visRight = viewport.offsetLeft + viewport.width - parentRect.left - 12;
    const visTop = viewport.offsetTop - parentRect.top + 12;
    const visBottom = viewport.offsetTop + viewport.height - parentRect.top - 12;
    assert.ok(cx - aabbW / 2 >= visLeft - 0.5 && cx + aabbW / 2 <= visRight + 0.5, `CR50 rot=${rotationDeg}: editor horizontal bounds escaped viewport`);
    assert.ok(cy - aabbH / 2 >= visTop - 0.5 && cy + aabbH / 2 <= visBottom + 0.5, `CR50 rot=${rotationDeg}: editor vertical bounds escaped viewport`);
    assert.ok(layout.doneX >= visLeft - 0.5 && layout.doneX + 64 <= visRight + 0.5, `CR50 rot=${rotationDeg}: Done horizontal bounds escaped viewport`);
    assert.ok(layout.doneY >= visTop - 0.5 && layout.doneY + 28 <= visBottom + 0.5, `CR50 rot=${rotationDeg}: Done vertical bounds escaped viewport`);
  }
  // Narrow split-screen width < 110px (at 90°, rotated AABB width equals unrotated h)
  const narrow = clampEditorAndDoneToVisualViewport(0, 0, 220, 100, 90, { left: 0, top: 0, width: 120, height: 400 }, { offsetLeft: 0, offsetTop: 0, width: 120, height: 300 }, { width: 64, height: 28 });
  assert.ok(narrow.h <= 96.01 && narrow.w <= 240.01, `CR50 narrow split-screen rotated AABB must fit inside 96x240: ${JSON.stringify(narrow)}`);
  assert.ok(narrow.doneX >= 12 - 0.5 && narrow.doneX + 64 <= 108 + 0.5, "CR50 narrow split-screen Done button must fit inside viewport");
});

test("R03 failed fallback allocation retries once without changing the visible set", () => {
  for (const recovers of [true, false]) {
    const retries: Array<() => void> = [];
    const images: HTMLImageElement[] = [];
    const doc = { createElement: () => ({
      getContext: () => recovers && images.length > 1 ? { drawImage() {} } : null
    }) };
    const cache = new ImageAssetCache(
      { resourceUrl: p => p, onReady() {} },
      () => {
        const img = { complete: true, naturalWidth: 2048, naturalHeight: 2048, ownerDocument: doc } as unknown as HTMLImageElement;
        images.push(img);
        return img;
      },
      { schedule: cb => retries.push(cb), cancel() {} },
      { maxImages: 1, maxDecodedBytes: 1024, hardMaxDecodedBytes: 1024, maxMipmapBytes: 256 ** 2 * 4 }
    );
    cache.retainVisible(["large"]);
    images[0].onload?.({} as Event);
    assert.equal(retries.length, 1);
    retries[0]();
    images[1].onload?.({} as Event);
    cache.retainVisible(["large"]);
    assert.equal(Boolean(cache.getRenderSource("large", 100, 100)), recovers);
    assert.equal(retries.length, 1);
    assert.equal(images.length, 2);
    cache.release();
  }
});

test("R03 visible fallbacks survive competing large tiers and out-of-order loads", () => {
  const doc = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }) }) };
  const images: HTMLImageElement[] = [];
  const cache = new ImageAssetCache(
    { resourceUrl: p => p, onReady() {} },
    () => {
      const img = { complete: true, naturalWidth: 2048, naturalHeight: 2048, ownerDocument: doc } as unknown as HTMLImageElement;
      images.push(img);
      return img;
    },
    { schedule: () => 1, cancel() {} },
    { maxImages: 3, maxConcurrentLoads: 3, maxDecodedBytes: 16 * 1024 ** 2, hardMaxDecodedBytes: 16 * 1024 ** 2,
      maxMipmapBytes: 3 * 256 ** 2 * 4 }
  );
  const paths = ["pending", "first", "second"];
  cache.retainVisible(paths);
  const settle = (i: number) => images[i].onload?.({} as Event);
  settle(1);
  settle(2);
  assert.equal(cache.get("pending"), images[0], "do not evict an in-flight decode");
  settle(0);
  const floor = cache.getRenderSource("first", 100, 100) as HTMLCanvasElement;
  assert.equal(floor.width, 256);
  assert.equal(cache.getRenderSource("pending", 900, 900), images[0], "never return a discarded 1px canvas");
  assert.equal(cache.getRenderSource("first", 100, 100), floor);
  assert.equal(floor.width, 256);
  cache.retainVisible(paths);
  assert.equal(images.length, 3);
  cache.release();
});

test("iPad multi-tier image mipmap reuses nearby tiers and survives hard-budget eviction", () => {
  const createdDocs: Array<{ width: number; height: number; ownerDocument: unknown; getContext: () => unknown }> = [];
  const fakeDoc = {
    createElement: (tag: string) => {
      assert.equal(tag, "canvas");
      const canvas = {
        width: 0,
        height: 0,
        ownerDocument: fakeDoc,
        getContext: () => ({ drawImage: () => {} })
      };
      createdDocs.push(canvas);
      return canvas;
    }
  };
  const fakeImages: Array<Record<string, unknown>> = [];
  const cache = new ImageAssetCache(
    { resourceUrl: (p) => `app://${p}`, onReady: () => {} },
    () => {
      const img: Record<string, unknown> = { complete: true, naturalWidth: 2732, naturalHeight: 2048, ownerDocument: fakeDoc, src: "" };
      fakeImages.push(img);
      return img as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => {} },
    { maxImages: 2, maxDecodedBytes: 30 * 1024 * 1024, hardMaxDecodedBytes: 10 * 1024 * 1024, maxMipmapBytes: 8 * 1024 * 1024 }
  );

  cache.retainVisible(["big.png"]);
  // Load settles above hardMaxDecodedBytes (2732*2048*4 ~= 22.3MB > 10MB).
  // Build mipmap FIRST before hard eviction to simulate real board draw followed by RAM pressure from a 2nd image.
  const cache2 = new ImageAssetCache(
    { resourceUrl: (p) => `app://${p}`, onReady: () => {} },
    () => {
      const img: Record<string, unknown> = { complete: true, naturalWidth: 2732, naturalHeight: 2048, ownerDocument: fakeDoc, src: "" };
      fakeImages.push(img);
      return img as unknown as HTMLImageElement;
    },
    { schedule: () => 1, cancel: () => {} },
    { maxImages: 4, maxDecodedBytes: 30 * 1024 * 1024, hardMaxDecodedBytes: 25 * 1024 * 1024, maxMipmapBytes: 8 * 1024 * 1024 }
  );
  cache2.retainVisible(["a.png"]);
  const mip256 = cache2.getRenderSource("a.png", 210, 157, fakeDoc as unknown as Document) as { width: number; height: number };
  assert.equal(mip256.width, 256, "small draw selects 256px mipmap tier");
  const mipReused = cache2.getRenderSource("a.png", 240, 180, fakeDoc as unknown as Document);
  assert.equal(mipReused, mip256, "nearby size reuses cached mipmap without rebuilding");
  const mip512 = cache2.getRenderSource("a.png", 420, 315, fakeDoc as unknown as Document) as { width: number; height: number };
  assert.equal(mip512.width, 512, "larger draw selects 512px mipmap tier");
  const mipReusedMid = cache2.getRenderSource("a.png", 360, 270, fakeDoc as unknown as Document);
  assert.equal(mipReusedMid, mip512, "intermediate size reuses higher nearby tier without thrashing");

  // Second 22MB image triggers hard-budget eviction of a.png raw HTMLImageElement, retaining its mipmap!
  const imgA = cache2.get("a.png") as unknown as { onload?: () => void };
  imgA.onload?.();
  cache2.retainVisible(["a.png", "b.png"]);
  const imgB = cache2.get("b.png") as unknown as { onload?: () => void };
  imgB.onload?.();
  assert.equal(cache2.get("a.png"), undefined, "raw decoded image evicted under hard ceiling");
  const fallbackMip = cache2.getRenderSource("a.png", 210, 157, fakeDoc as unknown as Document);
  assert.equal(fallbackMip, mip512, "retained highest mipmap stays available after raw eviction");

  // Refresh/delete drops retained mipmaps cleanly.
  cache2.delete("a.png");
  assert.equal(cache2.getRenderSource("a.png", 210, 157, fakeDoc as unknown as Document), undefined);

  cache.release();
  cache2.release();
  assert.ok(createdDocs.length >= 2);
});

test("computeContentMetrics matches TextEncoder UTF-8 byte length and dual FNV-1a checksum bit-for-bit", () => {
  const encoder = new TextEncoder();
  const refChecksum = (raw: string, draftText?: string): string => {
    const input = draftText === undefined ? raw : `${raw}\0${draftText}`;
    const bytes = encoder.encode(input);
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < bytes.length; i += 1) {
      const b = bytes[i];
      h1 ^= b;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= b ^ (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
  };
  const cases: Array<[string, string | undefined]> = [
    ["hello world", undefined],
    ["无限白板入门 (v7)", "测试草稿中文"],
    ["emoji 🎨✍️🚀 + 汉字 + café", "🔥\uD83D"],
    ["unpaired low \uDC00 and high \uD800 tail", "end"]
  ];
  for (const [raw, draft] of cases) {
    const metrics = computeContentMetrics(raw, draft);
    const expectedBytes = encoder.encode(raw).byteLength + (draft !== undefined ? encoder.encode(draft).byteLength : 0);
    assert.equal(metrics.byteLength, expectedBytes, `byteLength mismatch for ${JSON.stringify([raw, draft])}`);
    assert.equal(utf8ByteLength(raw), encoder.encode(raw).byteLength);
    assert.equal(metrics.checksum, refChecksum(raw, draft), `checksum mismatch for ${JSON.stringify([raw, draft])}`);
    assert.equal(computeContentChecksum(raw, draft), metrics.checksum);
  }
});

test("SceneCache.stamp draws incrementally only when camera and dimensions match a valid cache", () => {
  const ops: string[] = [];
  const offscreen = {
    width: 0,
    height: 0,
    getContext: () => ({
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      setTransform: (...args: number[]) => ops.push(`transform:${args.join(",")}`),
      translate: (x: number, y: number) => ops.push(`translate:${x},${y}`),
      scale: (x: number, y: number) => ops.push(`scale:${x},${y}`)
    })
  };
  const source = {
    width: 800,
    height: 600,
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    ownerDocument: { createElement: () => offscreen }
  } as unknown as HTMLCanvasElement;

  const cache = new SceneCache();
  assert.equal(cache.stamp(source, { x: 10, y: 20, zoom: 2 }, () => ops.push("draw")), false, "cannot stamp onto invalid cache");
  const built = cache.resolve(source, { x: 10, y: 20, zoom: 2 }, () => ops.push("build"));
  assert.equal(built.reused, false);
  ops.length = 0;
  assert.equal(cache.stamp(source, { x: 10, y: 20, zoom: 2 }, () => ops.push("draw")), true, "stamps onto matching valid cache");
  assert.deepEqual(ops, ["save", "transform:2,0,0,2,0,0", "translate:10,20", "scale:2,2", "draw", "restore"]);
  assert.equal(cache.resolve(source, { x: 10, y: 20, zoom: 2 }, () => ops.push("rebuild")).reused, true, "cache remains valid after stamp");
  assert.equal(cache.stamp(source, { x: 11, y: 20, zoom: 2 }, () => ops.push("bad")), false, "rejects mismatched camera");
  cache.release();
});

test("SceneCache.hasValidCache tracks build, invalidation, and dimension changes", () => {
  const offscreen = { width: 0, height: 0, getContext: () => ({}) };
  const source = {
    width: 800,
    height: 600,
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    ownerDocument: { createElement: () => offscreen }
  } as unknown as HTMLCanvasElement;
  const cache = new SceneCache();
  assert.equal(cache.hasValidCache(source), false);
  cache.resolve(source, { x: 0, y: 0, zoom: 1 }, () => {});
  assert.equal(cache.hasValidCache(source), true);
  assert.equal(cache.hasValidCache({ ...source, width: 1024 } as HTMLCanvasElement), false);
  cache.invalidate();
  assert.equal(cache.hasValidCache(source), false);
  cache.release();
});

test("BoardViewportController defers camera settle while input is active and skips redundant cache invalidation", () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  let nextId = 1;
  const timers = new Map<number, () => void>();
  (globalThis as { window?: unknown }).window = {
    setTimeout: (fn: () => void) => {
      const id = nextId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {}
  };
  try {
    let inputActive = true;
    let invalidateCount = 0;
    let settledCount = 0;
    let renderCount = 0;
    const controller = new BoardViewportController({
      getCanvas: () => undefined,
      getData: () => emptyBoard(),
      isEditingAllowed: () => true,
      getCameraSettleMs: () => 180,
      isInputActive: () => inputActive,
      onCameraSettled: () => { settledCount += 1; },
      markDirty: () => {},
      queueSave: () => {},
      scheduleSave: () => {},
      invalidateSceneCache: () => { invalidateCount += 1; },
      scheduleRender: () => { renderCount += 1; },
      scheduleDiagnostics: () => {}
    });

    controller.markCameraInteracting();
    assert.equal(controller.cameraInteracting, true);
    assert.equal(timers.size, 1);

    // Timer expires while Pencil/touch input is still active: must stay interacting and not invalidate.
    const firstCb = [...timers.values()][0];
    timers.clear();
    firstCb();
    assert.equal(controller.cameraInteracting, true);
    assert.equal(invalidateCount, 0);
    assert.equal(settledCount, 0);
    assert.equal(renderCount, 0);

    // Flushing while still active is a no-op.
    controller.flushDeferredCameraSettle();
    assert.equal(timers.size, 0);

    // Once input ends, flushing re-arms the settle timer and settles cleanly without invalidateSceneCache().
    inputActive = false;
    controller.flushDeferredCameraSettle();
    assert.equal(controller.cameraInteracting, true);
    assert.equal(timers.size, 1);
    const secondCb = [...timers.values()][0];
    timers.clear();
    secondCb();
    assert.equal(controller.cameraInteracting, false);
    assert.equal(invalidateCount, 0);
    assert.equal(settledCount, 1);
    assert.equal(renderCount, 1);
  } finally {
    if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test("drawPaperBackground uses CanvasPattern fast path for dense dots and falls back to arc for sparse dots", () => {
  const prevDOMMatrix = (globalThis as { DOMMatrix?: unknown }).DOMMatrix;
  class FakeDOMMatrix {
    ops: string[] = [];
    translate(x: number, y: number) { this.ops.push(`t:${Math.round(x)},${Math.round(y)}`); return this; }
    scale(x: number, y: number) { this.ops.push(`s:${x.toFixed(3)},${y.toFixed(3)}`); return this; }
  }
  (globalThis as { DOMMatrix?: unknown }).DOMMatrix = FakeDOMMatrix;
  try {
    const makeCtx = (hasPattern: boolean) => {
      const stats = { arcCalls: 0, createPatternCalls: 0, setTransformCalls: 0, fillRectCalls: 0 };
      const tileCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: "", beginPath: () => {}, arc: () => {}, fill: () => {} })
      };
      const fakeDoc = { createElement: () => tileCanvas };
      const ctx = {
        canvas: { ownerDocument: fakeDoc },
        fillStyle: "" as unknown,
        globalAlpha: 1,
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        moveTo: () => {},
        arc: () => { stats.arcCalls += 1; },
        fill: () => {},
        fillRect: () => { stats.fillRectCalls += 1; },
        ...(hasPattern ? {
          createPattern: () => {
            stats.createPatternCalls += 1;
            return {
              setTransform: () => { stats.setTransformCalls += 1; }
            };
          }
        } : {})
      } as unknown as CanvasRenderingContext2D;
      return { ctx, stats };
    };

    const dense = makeCtx(true);
    drawPaperBackground(dense.ctx, 1366, 1024, { x: -200, y: -200, zoom: 0.42 }, { pattern: "dots", tone: "warm", density: "compact", followObsidianTheme: false }, false);
    assert.equal(dense.stats.createPatternCalls, 1);
    assert.equal(dense.stats.setTransformCalls, 1);
    assert.equal(dense.stats.arcCalls, 0);
    assert.equal(dense.stats.fillRectCalls, 2);

    const sparse = makeCtx(true);
    drawPaperBackground(sparse.ctx, 200, 200, { x: 0, y: 0, zoom: 1 }, { pattern: "dots", tone: "classic", density: "standard", followObsidianTheme: false }, false);
    assert.equal(sparse.stats.createPatternCalls, 0);
    assert.ok(sparse.stats.arcCalls > 0);

    const fallback = makeCtx(false);
    drawPaperBackground(fallback.ctx, 1366, 1024, { x: -200, y: -200, zoom: 0.42 }, { pattern: "dots", tone: "warm", density: "compact", followObsidianTheme: false }, false);
    assert.ok(fallback.stats.arcCalls > 0);
  } finally {
    if (prevDOMMatrix === undefined) delete (globalThis as { DOMMatrix?: unknown }).DOMMatrix;
    else (globalThis as { DOMMatrix?: unknown }).DOMMatrix = prevDOMMatrix;
  }
});

test("ElementSpatialIndex.remove and repeated replace preserve strict z-order including renormalization", () => {
  const index = new ElementSpatialIndex();
  const mk = (id: string, x: number): Stroke => ({
    id,
    type: "stroke",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    tool: "pen",
    color: "#111111",
    size: 2,
    opacity: 1,
    points: [{ x, y: 10, pressure: 0.5, time: 0 }, { x: x + 20, y: 10, pressure: 0.5, time: 10 }]
  });
  const a = mk("a", 0);
  const b = mk("b", 50);
  const c = mk("c", 100);
  const allBounds = { minX: -10, minY: -10, maxX: 500, maxY: 50 };
  index.rebuild([a, b, c]);
  assert.deepEqual(index.query([], allBounds).map((el) => el.id), ["a", "b", "c"]);

  // Repeatedly split the middle stroke 50 times (forcing subSpan < 1e-12 renormalization).
  let currentId = "b";
  const expectedMiddle: string[] = [];
  for (let i = 0; i < 50; i += 1) {
    const leftId = `b-left-${i}`;
    const rightId = i % 2 === 0 ? currentId : `b-right-${i}`;
    const left = mk(leftId, 50);
    const right = mk(rightId, 60);
    index.replace(currentId, [left, right]);
    expectedMiddle.push(leftId);
    currentId = rightId;
  }
  expectedMiddle.push(currentId);
  const ordered = index.query([], allBounds).map((el) => el.id);
  assert.equal(ordered[0], "a");
  assert.equal(ordered[ordered.length - 1], "c");
  assert.deepEqual(ordered.slice(1, -1), expectedMiddle);

  // Removing a middle fragment preserves remaining order in O(1).
  index.remove(expectedMiddle[10]);
  const afterRemove = index.query([], allBounds).map((el) => el.id);
  assert.equal(afterRemove.length, ordered.length - 1);
  assert.equal(afterRemove[0], "a");
  assert.equal(afterRemove[afterRemove.length - 1], "c");
});

test("SelectionController.getActiveMoveDelta tracks active move drags and selected() fast-paths empty sets", () => {
  const mk = (id: string, x: number): Stroke => ({
    id,
    type: "stroke",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    tool: "pen",
    color: "#111111",
    size: 2,
    opacity: 1,
    points: [{ x, y: 10, pressure: 0.5, time: 0 }, { x: x + 140, y: 10, pressure: 0.5, time: 10 }]
  });
  const s = mk("s1", 10);
  const controller = new SelectionController();
  assert.deepEqual(controller.selected([s]), []);
  assert.equal(controller.getActiveMoveDelta(), null);

  controller.setSelected(["s1"]);
  controller.start([s], [s], 1, { x: 45, y: 10 }, 1, false, "lasso", false);
  // Before exceeding deadzone, no active move delta is reported.
  assert.equal(controller.getActiveMoveDelta(), null);
  assert.equal(controller.update([s], { x: 75, y: 35 }, 1, [s]), true);
  const delta = controller.getActiveMoveDelta();
  assert.ok(delta);
  assert.equal(delta.dx, 30);
  assert.equal(delta.dy, 25);
  assert.ok(delta.originals.get("s1"));
  controller.finish([s], { x: 75, y: 35 }, 1, [s]);
  assert.equal(controller.getActiveMoveDelta(), null);
});

test("computeContentMetrics inlined fast path matches UTF-8 FNV-1a reference across mixed inputs", () => {
  const encoder = new TextEncoder();
  const refMetrics = (raw: string, draftText?: string) => {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    let byteIndex = 0;
    const feed = (bytes: Uint8Array) => {
      for (let i = 0; i < bytes.length; i += 1) {
        const b = bytes[i];
        h1 = Math.imul(h1 ^ b, 0x01000193);
        h2 = Math.imul(h2 ^ b ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
      }
    };
    const rawBytes = encoder.encode(raw);
    feed(rawBytes);
    let total = rawBytes.length;
    if (draftText !== undefined) {
      feed(new Uint8Array([0]));
      const draftBytes = encoder.encode(draftText);
      feed(draftBytes);
      total += draftBytes.length;
    }
    return {
      byteLength: total,
      checksum: `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`
    };
  };

  for (const [raw, draft] of [
    ["", undefined],
    ["{\"elements\":[1,2,3]}", undefined],
    ["中文测试😀\u00e9\u07ff\ud800lone\udc00", "草稿内容🚀"],
    ["a".repeat(2000) + "白板", ""]
  ] as Array<[string, string | undefined]>) {
    assert.deepEqual(computeContentMetrics(raw, draft), refMetrics(raw, draft));
  }
});

test("SceneCache overscan reuses 1:1 on small pans, stamps after pan, and rebuilds past margin", () => {
  const noop = () => {};
  const ctxOps: string[] = [];
  const offscreen = {
    width: 0,
    height: 0,
    getContext: () => ({
      save: () => ctxOps.push("save"),
      restore: () => ctxOps.push("restore"),
      setTransform: (...args: number[]) => ctxOps.push(`t:${args.join(",")}`),
      translate: (x: number, y: number) => ctxOps.push(`tr:${x},${y}`),
      scale: (x: number, y: number) => ctxOps.push(`sc:${x},${y}`),
      beginPath: noop,
      rect: noop,
      clip: noop
    })
  };
  const source = {
    width: 800,
    height: 600,
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    ownerDocument: { createElement: () => offscreen }
  } as unknown as HTMLCanvasElement;

  const cache = new SceneCache();
  let builds = 0;
  const first = cache.resolve(source, { x: 100, y: 100, zoom: 1 }, () => { builds += 1; }, false, 50, 400, 300);
  assert.equal(first.reused, false);
  assert.equal(offscreen.width, 1000);
  assert.equal(offscreen.height, 800);
  assert.equal(first.srcX, 100);
  assert.equal(first.srcY, 100);

  // Small pan of (+20, -15) stays strictly inside 50px overscan margin -> 1:1 reuse!
  const panned = cache.resolve(source, { x: 120, y: 85, zoom: 1 }, () => { builds += 1; }, false, 50, 400, 300);
  assert.equal(panned.reused, true);
  assert.equal(panned.transformed, false);
  assert.equal(panned.srcX, 60); // 100 - 20*2
  assert.equal(panned.srcY, 130); // 100 + 15*2
  assert.equal(builds, 1);

  // Stamping works at the panned camera using cachedCamera origin!
  ctxOps.length = 0;
  assert.equal(cache.stamp(source, { x: 120, y: 85, zoom: 1 }, () => ctxOps.push("draw"), 400), true);
  assert.ok(ctxOps.includes("tr:150,150"));
  assert.ok(ctxOps.includes("draw"));

  // A fractional CSS resize can preserve backing dimensions but change the transform.
  assert.equal(cache.canModifyAt(source, { x: 120, y: 85, zoom: 1 }, 400.1), false);
  assert.equal(cache.canModifyAt(source, { x: 120, y: 85, zoom: 1.0000001 }, 400), false);
  const resized = cache.resolve(source, { x: 120, y: 85, zoom: 1 }, noop, true, 50, 400.1, 300);
  assert.equal(resized.reused, false);
  assert.equal(cache.resolve(source, { x: 120, y: 85, zoom: 1 }, noop, false, 50, 400, 300).reused, false);

  // Panning beyond the 50px margin triggers a rebuild.
  const far = cache.resolve(source, { x: 180, y: 100, zoom: 1 }, () => { builds += 1; }, false, 50, 400, 300);
  assert.equal(far.reused, false);
  assert.equal(builds, 2);
  cache.release();
});

test("SceneCache.patchRegion clips to dirty world bounds, bumps generation, and rejects zoomed cache", () => {
  const ops: string[] = [];
  const offscreen = {
    width: 0,
    height: 0,
    getContext: () => ({
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      setTransform: () => {},
      translate: () => {},
      scale: () => {},
      beginPath: () => ops.push("begin"),
      rect: (x: number, y: number, w: number, h: number) => ops.push(`rect:${x},${y},${w},${h}`),
      clip: () => ops.push("clip")
    })
  };
  const source = {
    width: 800,
    height: 600,
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    ownerDocument: { createElement: () => offscreen }
  } as unknown as HTMLCanvasElement;

  const cache = new SceneCache();
  assert.equal(cache.patchRegion(source, { x: 0, y: 0, zoom: 1 }, { minX: 10, minY: 10, maxX: 50, maxY: 40 }, () => {}, () => {}, 400), false);
  const built = cache.resolve(source, { x: 0, y: 0, zoom: 1 }, () => {}, false, 0, 400, 300);
  ops.length = 0;
  const ok = cache.patchRegion(
    source,
    { x: 0, y: 0, zoom: 1 },
    { minX: 10, minY: 20, maxX: 50, maxY: 60 },
    () => ops.push("bg"),
    () => ops.push("world"),
    400
  );
  assert.equal(ok, true);
  assert.ok(ops.includes("clip"));
  assert.ok(ops.includes("rect:18,38,84,84"));
  assert.ok(ops.includes("bg"));
  assert.ok(ops.includes("world"));
  assert.equal(cache.patchRegion(source, { x: 0, y: 0, zoom: 2 }, { minX: 10, minY: 20, maxX: 50, maxY: 60 }, () => {}, () => {}, 400), false);
  const reused = cache.resolve(source, { x: 0, y: 0, zoom: 1 }, () => {}, false, 0, 400, 300);
  assert.equal(reused.reused, true);
  assert.equal((reused.generation ?? 0) > (built.generation ?? 0), true);
  cache.release();
});

test("SceneRenderer uses 2x2 idle commit and clipped partial blit for active strokes", () => {
  const blits: number[][] = [];
  let dynamicDraws = 0;
  const noop = () => {};
  const offscreen = {
    width: 0,
    height: 0,
    getContext: () => ({
      save: noop, restore: noop, setTransform: noop, translate: noop, scale: noop,
      beginPath: noop, rect: noop, clip: noop
    })
  };
  const canvas = {
    width: 800,
    height: 600,
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    ownerDocument: { createElement: () => offscreen }
  } as unknown as HTMLCanvasElement;
  const context = {
    save: noop, restore: noop, setTransform: noop, translate: noop, scale: noop,
    beginPath: noop, rect: noop, clip: noop,
    globalAlpha: 1, globalCompositeOperation: "source-over",
    drawImage: (...args: number[]) => { blits.push(args.slice(1)); }
  } as unknown as CanvasRenderingContext2D;

  const renderer = new SceneRenderer();
  const baseFrame = {
    canvas,
    context,
    camera: { x: 0, y: 0, zoom: 1 },
    cssWidth: 400,
    cssHeight: 300,
    drawBackground: noop,
    drawStaticWorld: noop,
    drawDynamicWorld: () => { dynamicDraws += 1; }
  };

  // Frame 1: cold full blit (idle)
  renderer.render({ ...baseFrame, dynamicDirtyRect: "none" });
  assert.equal(blits.length, 1);
  assert.deepEqual(blits[0], [0, 0]);
  assert.equal(dynamicDraws, 1);

  // Frame 2: idle presentation frame -> tiny 2x2 blit, skips drawDynamicWorld!
  blits.length = 0; dynamicDraws = 0;
  renderer.render({ ...baseFrame, dynamicDirtyRect: "none" });
  assert.equal(blits.length, 1);
  assert.deepEqual(blits[0], [0, 0, 2, 2, 0, 0, 2, 2]);
  assert.equal(dynamicDraws, 0);

  // Frame 3: active stroke dirty rect -> clipped partial blit!
  blits.length = 0; dynamicDraws = 0;
  renderer.render({ ...baseFrame, dynamicDirtyRect: { x: 100, y: 50, width: 120, height: 80 } });
  assert.equal(blits.length, 1);
  assert.deepEqual(blits[0], [100, 50, 120, 80, 100, 50, 120, 80]);
  assert.equal(dynamicDraws, 1);

  // Lift followed by a dot before the next RAF must copy both stamps and clear the old overlay.
  blits.length = 0;
  for (const x of [40, 140]) {
    assert.ok(renderer.stampOnCache(canvas, baseFrame.camera, noop, 400, { minX: x, maxX: x + 4, minY: 28, maxY: 34 }));
  }
  renderer.render({ ...baseFrame, dynamicDirtyRect: "none" });
  assert.deepEqual(blits[0], [78, 50, 212, 80, 78, 50, 212, 80]);
  renderer.render({ ...baseFrame, dynamicDirtyRect: "none" });
  assert.deepEqual(blits[1], [0, 0, 2, 2, 0, 0, 2, 2]);
  // A patch between stamps must force the full blit.
  renderer.patchRegion(canvas, baseFrame.camera, { minX: 0, minY: 0, maxX: 30, maxY: 30 }, noop, noop, 400);
  renderer.stampOnCache(canvas, baseFrame.camera, noop, 400, { minX: 50, minY: 50, maxX: 51, maxY: 51 });
  renderer.render({ ...baseFrame, dynamicDirtyRect: "none" });
  assert.deepEqual(blits[2], [0, 0]);
  renderer.release();
});

test("calligraphy geometry keeps smooth ribbons for realistic curves while preserving fold protection on thick zigzags", () => {
  const ballpointBrush = {
    kind: "ballpoint" as const,
    color: "#1c1c1e",
    size: 2.5,
    opacity: 1,
    pressure: "soft" as const,
    inkEngine: "calligraphy" as const,
    stabilization: 0,
    taper: 0
  };
  const penBrush = {
    kind: "pen" as const,
    color: "#1c1c1e",
    size: 13.5,
    opacity: 1,
    pressure: "strong" as const,
    inkEngine: "calligraphy" as const,
    stabilization: 0.38,
    taper: 0.65
  };
  const smoothCurve = Array.from({ length: 48 }, (_, i) => ({
    x: 10 + i * 2.2,
    y: 40 + Math.sin(i * 0.22) * 16 + (i % 2 === 0 ? 0.14 : -0.14),
    pressure: 0.48 + 0.08 * Math.sin(i * 0.3),
    time: i * 8
  }));
  const ballGeom = buildCalligraphyGeometry(smoothCurve, ballpointBrush, true);
  assert.equal(ballGeom.hasFold, false, "realistic ballpoint curve with minor digitizer noise must not fall back to folded capsules");
  const gentlePenCurve = Array.from({ length: 48 }, (_, i) => ({
    x: 10 + i * 4.5,
    y: 40 + Math.sin(i * 0.14) * 14,
    pressure: 0.45 + 0.15 * Math.sin(i * 0.2),
    time: i * 8
  }));
  const penGeom = buildCalligraphyGeometry(gentlePenCurve, penBrush, true);
  assert.equal(penGeom.hasFold, false, "smooth fountain pen curve must not fall back to folded capsules");

  // 180-degree quantized 0.49px ping-pong jitter on a straight ballpoint stroke collapses cleanly.
  const pingPongPts = Array.from({ length: 32 }, (_, i) => ({
    x: 20,
    y: 100 - i * 0.49 + (i % 4 === 2 ? 0.98 : 0),
    pressure: 0.35,
    time: i * 4
  }));
  const pingPongGeom = buildCalligraphyGeometry(pingPongPts, ballpointBrush, true);
  assert.equal(pingPongGeom.hasFold, false, "0.49px 180-degree ping-pong jitter must not trigger folded capsules");

  // Long ballpoint stroke with a single sharp Chinese hook (竖钩) uses hybrid smooth ribbon + local corner capsules.
  const hookPts = [];
  for (let i = 0; i <= 50; i++) hookPts.push({ x: 50, y: 20 + i * 1.4, pressure: 0.45, time: i * 6 });
  for (let i = 1; i <= 10; i++) hookPts.push({ x: 50 - i * 1.1, y: 90 - i * 1.0, pressure: 0.35, time: 300 + i * 6 });
  const hookGeom = buildCalligraphyGeometry(hookPts, ballpointBrush, true);
  assert.equal(hookGeom.hasFold, true, "sharp Chinese hook should mark a local fold");
  const prevArcPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  let totalArcs = 0;
  const areas: number[] = [];
  class CountingPath2D {
    private x = 0;
    private y = 0;
    private startX = 0;
    private startY = 0;
    private area = 0;
    moveTo(x: number, y: number) {
      this.x = this.startX = x;
      this.y = this.startY = y;
      this.area = 0;
    }
    lineTo(x: number, y: number) {
      this.area += this.x * y - this.y * x;
      this.x = x;
      this.y = y;
    }
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) { this.lineTo(x, y); }
    arc(_x: number, _y: number, r: number, _a: number, _b: number, ccw: boolean) {
      totalArcs++;
      this.area += (ccw ? -1 : 1) * 2 * Math.PI * r * r;
    }
    closePath() { this.lineTo(this.startX, this.startY); areas.push(this.area); }
  }
  (globalThis as { Path2D?: unknown }).Path2D = CountingPath2D;
  try {
    const hookPaths = geometryToPaths(hookGeom);
    assert.equal(hookPaths.length, 1, "hybrid hook stroke should render in a single Path2D");
    assert.ok(areas.length > totalArcs && areas.every(area => area > 0), "ribbons, circles and bridges wind clockwise together");
    assert.ok(totalArcs > 0 && totalArcs < 20, `expected local corner capsules only (<20 arcs), got ${totalArcs}`);
  } finally {
    if (prevArcPath2D === undefined) delete (globalThis as { Path2D?: unknown }).Path2D;
    else (globalThis as { Path2D?: unknown }).Path2D = prevArcPath2D;
  }

  const thickZigzag = Array.from({ length: 50 }, (_, i) => ({
    x: 30 + i * 3.2,
    y: 70 + Math.sin(i * 0.85) * 14,
    pressure: i < 20 ? 0.2 : 0.9,
    time: i * 5
  }));
  const zzGeom = buildCalligraphyGeometry(thickZigzag, { ...penBrush, size: 12 }, true);
  assert.equal(zzGeom.hasFold, true, "tight thick zigzag must still trigger capsule fold protection");

  const steadyPts = Array.from({ length: 30 }, (_, i) => ({
    x: 10 + i * 4,
    y: 20,
    pressure: 0.5,
    time: i * 8
  }));
  const velOnlyRadii = computeCalligraphyRadii(steadyPts, penBrush, { isComplete: false, hasStylusPressure: false });
  const forcedPressureRadii = computeCalligraphyRadii(steadyPts, penBrush, { isComplete: false, hasStylusPressure: true });
  assert.notEqual(
    velOnlyRadii[Math.floor(velOnlyRadii.length / 2)],
    forcedPressureRadii[Math.floor(forcedPressureRadii.length / 2)],
    "explicit hasStylusPressure override must control pressure vs velocity radius mapping"
  );
});

test("ActiveStrokeCache latches stroke-wide hasStylusPressure across baked chunks and tail", () => {
  const prevPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  const recordedPaths: Array<{ ops: number }> = [];
  class FakePath2D {
    ops = 0;
    constructor() { recordedPaths.push(this); }
    moveTo() { this.ops += 1; }
    lineTo() { this.ops += 1; }
    quadraticCurveTo() { this.ops += 1; }
    bezierCurveTo() { this.ops += 1; }
    arc() { this.ops += 1; }
    closePath() { this.ops += 1; }
    addPath() { this.ops += 1; }
  }
  (globalThis as { Path2D?: unknown }).Path2D = FakePath2D;
  try {
    const brush = {
      kind: "pen" as const,
      color: "#1c1c1e",
      size: 6,
      opacity: 1,
      pressure: "strong" as const,
      inkEngine: "calligraphy" as const,
      stabilization: 0.3,
      taper: 0
    };
    const cache = new ActiveStrokeCache();
    // First 20 points vary pressure strongly; points 20..139 hold constant pressure 0.85.
    const points = Array.from({ length: 140 }, (_, i) => ({
      x: i * 3,
      y: 50,
      pressure: i < 20 ? 0.2 + (i / 20) * 0.65 : 0.85,
      time: i * 8
    }));
    const stroke: Stroke = {
      id: "long-stroke-pressure-latch",
      type: "stroke",
      createdAt: "2026-12-27T00:00:00.000Z",
      updatedAt: "2026-12-27T00:00:00.000Z",
      tool: "pen",
      color: brush.color,
      size: brush.size,
      opacity: brush.opacity,
      brush,
      points
    };
    const short = { ...stroke, points: points.slice(0, 110) };
    const live = cache.resolve(short, brush);
    assert.equal(cache.resolve(short, brush).tailPath, live.tailPath);
    assert.equal(cache.takeExact(short)?.paths[0], live.tailPath, "unchanged tip reuses the final path");
    cache.resolve(short, brush);
    short.points.push(points[110]);
    assert.equal(cache.takeExact(short), undefined, "a final up sample requires a new path");
    cache.resolve(short, brush);
    assert.equal(cache.takeExact({ ...short, points: [...short.points] }), undefined, "preview arrays cannot promote stale ink");
    const sparse = { ...stroke, points: Array.from({ length: 78 }, (_, i) => ({
      x: 40 * (i % 2), y: i * 0.4, pressure: 0.8, time: i * 4
    })) };
    const parts = cache.resolve(sparse, { ...brush, stabilization: 0 }).tailParts;
    assert.ok(parts && parts.length > 1, "fast folded tails must not produce a single unbounded capsule path");
    const resolved = cache.resolve(stroke, brush);
    assert.ok(resolved.bakedPaths.length >= 1, "long stroke must bake at least one prefix chunk");
    // Verify tail chunk uses stroke-wide pressure (0.5) instead of falling back to velocity mode.
    const tailOnlyRadii = computeCalligraphyRadii(points.slice(44), brush, { isComplete: false, entryTaper: false, exitTaper: true });
    const latchedTailRadii = computeCalligraphyRadii(points.slice(44), brush, { isComplete: false, entryTaper: false, exitTaper: true, hasStylusPressure: true });
    const mid = Math.floor(tailOnlyRadii.length / 2);
    assert.ok(Math.abs(tailOnlyRadii[mid] - latchedTailRadii[mid]) > 0.2, "steady tail should differ from pressure-latched tail");
    // Confirm the cache's internal state latched min/max pressure across the full stroke.
    const internalState = (cache as unknown as { state: { minPressure: number; maxPressure: number; scannedPressureCount: number } }).state;
    assert.equal(internalState.scannedPressureCount, points.length);
    assert.ok(internalState.maxPressure - internalState.minPressure > 0.5, "stroke-wide pressure span must stay latched");
  } finally {
    if (prevPath2D === undefined) delete (globalThis as { Path2D?: unknown }).Path2D;
    else (globalThis as { Path2D?: unknown }).Path2D = prevPath2D;
  }
});

test("cold scene clip skips prefetched strokes but retains edge ink and unknown bounds", () => {
  const index = new ElementSpatialIndex();
  const outside = lineStroke("prefetch", 152, 165);
  const edge = lineStroke("edge", 101, 130);
  index.rebuild([outside, edge]);
  const clip = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  assert.equal(index.strokeHitsCache(outside, clip), false);
  assert.equal(index.strokeHitsCache(edge, clip), true);
  assert.equal(index.strokeHitsCache({ ...outside }, clip), true);
});

test("paper renderer survives splitting without changing legacy IDs or raw samples", () => {
  for (const paper of [false, true]) {
    const stroke = lineStroke(versionStrokeId("stroke-original", paper), 0, 100);
    const original = deepClone(stroke);
    const result = eraseStrokeAt(stroke, { x: 50, y: 0 }, 9, () => "stroke-split");
    assert.equal(result.fragments.length, 2);
    assert.equal(result.fragments[0].id, stroke.id);
    assert.equal(isPaperStroke(result.fragments[1].id), paper);
    assert.deepEqual(stroke, original);
  }
});

test("paper ink has deterministic prefix, final up-sample and cold geometry across frame cadences", () => {
  const previous = globalThis.Path2D;
  class RecordedPath {
    commands: number[][] = [];
    moveTo(...args: number[]) { this.commands.push([1, ...args]); }
    lineTo(...args: number[]) { this.commands.push([2, ...args]); }
    quadraticCurveTo(...args: number[]) { this.commands.push([3, ...args]); }
    arc(...args: number[]) { this.commands.push([4, ...args]); }
    closePath() { this.commands.push([5]); }
    addPath(path: RecordedPath) { this.commands.push(...path.commands); }
  }
  (globalThis as { Path2D?: unknown }).Path2D = RecordedPath;
  try {
    const brush = { ...mergeSettings(null).brushes.pen, size: 13.5, pressure: "strong" as const,
      inkEngine: "calligraphy" as const, stabilization: 0.38, taper: 0.65 };
    const points = Array.from({ length: 322 }, (_, i) => ({
      x: i * 2, y: 15 * Math.sin(i / 9), time: i * 4, pressure: i < 30 ? 0.2 : 0.85
    }));
    // Compare flattened commands, since reordering subpaths can change edge pixels
    // even when coverage and nonzero winding are mathematically equivalent.
    const indices = Array.from({ length: 35 }, (_, i) => i);
    const radii = indices.map(i => 2 + i / 35);
    const plain = new Path2D(), packed = new Path2D();
    appendFoldedCapsules(plain, points, radii, indices, false);
    appendFoldedCapsules(packed, points, radii, indices, true);
    assert.deepEqual(packed, plain, "packing must preserve every disk and inter-pack bridge in order");
    const original = deepClone(points);
    const cold = new PaperStrokePath().finish(points, brush);
    const replayed = [...points.slice(0, 128), ...points.slice(126)];
    assert.deepEqual(new PaperStrokePath().finish(replayed, brush), cold);
    const retrace = points.slice(126, 128).map(p => ({ ...p, time: p.time + 8 }));
    const genuine = new PaperStrokePath().finish([...points.slice(0, 128), ...retrace], brush);
    assert.ok(genuine.paths.length > 1, "forward-time retraces cross the chunk boundary");
    for (const step of [7, 61, 129]) {
      const stroke = lineStroke(versionStrokeId("stroke-new", true), 0, 1);
      stroke.points = [];
      const cache = new ActiveStrokeCache();
      let prefix: Path2D | undefined;
      for (let i = 0; i < points.length - 1; i += step) {
        stroke.points.push(...points.slice(i, Math.min(i + step, points.length - 1)));
        const live = cache.resolve(stroke, brush);
        prefix ??= live.bakedPaths[0];
        if (prefix) assert.equal(live.bakedPaths[0], prefix);
      }
      stroke.points.push(points[points.length - 1]);
      const completed = cache.takeExact(stroke, brush);
      assert.ok(prefix);
      assert.equal(completed?.paths[0], prefix);
      assert.deepEqual(completed, cold);
    }
    assert.deepEqual(points, original);
  } finally {
    if (previous === undefined) delete (globalThis as { Path2D?: unknown }).Path2D;
    else (globalThis as { Path2D?: unknown }).Path2D = previous;
  }
});

test("stabilization smoothly damps multi-sample hand tremor for pen and ballpoint while preserving corners and chunk seams", () => {
  const lateralStd = (pts: readonly Point[]) => {
    const mid = pts.slice(Math.floor(pts.length * 0.25), Math.ceil(pts.length * 0.75));
    const ys = mid.map((p) => p.y);
    const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
    return Math.sqrt(ys.reduce((a, y) => a + (y - mean) * (y - mean), 0) / ys.length);
  };
  for (const period of [12, 16]) {
    const wobble = Array.from({ length: 84 }, (_, i) => ({
      x: 10 + i * 2.5,
      y: 50 + 3 * Math.sin((i * Math.PI * 2) / period),
      pressure: 0.5,
      time: i * 8
    }));
    const rawStd = lateralStd(wobble);
    for (const kind of ["pen", "ballpoint"] as const) {
      const baseBrush = {
        ...mergeSettings(null).brushes[kind],
        size: kind === "pen" ? 3.6 : 2.2,
        pressure: "standard" as const,
        inkEngine: "calligraphy" as const,
        taper: 0
      };
      const stds = [0, 0.38, 0.7, 1].map((stab) => {
        const geom = buildCalligraphyGeometry(wobble, { ...baseBrush, stabilization: stab }, { paper: true });
        return lateralStd(geom.samples);
      });
      // 0% stabilization must preserve raw stroke amplitude (allowing slight arc-length resampling weighting).
      assert.ok(Math.abs(stds[0] - rawStd) < 0.15, `${kind} p=${period}: 0% must stay raw (${stds[0]} vs ${rawStd})`);
      // Strictly monotonic damping as stabilization increases.
      assert.ok(stds[1] < stds[0] && stds[2] < stds[1] && stds[3] < stds[2], `${kind} p=${period}: must decrease monotonically ${stds.join(" -> ")}`);
      if (period === 12) {
        assert.ok(stds[3] < rawStd * 0.30, `${kind} p=${period}: 100% must cut tremor >70% (${stds[3]} vs ${rawStd})`);
      }
    }
  }

  // Sharp 90° corner must stay crisp even at 100% stabilization.
  const corner: Point[] = [];
  for (let i = 0; i <= 14; i++) corner.push({ x: 20 + i * 4, y: 20, pressure: 0.6, time: i * 10 });
  for (let i = 1; i <= 14; i++) corner.push({ x: 76, y: 20 + i * 4, pressure: 0.6, time: (14 + i) * 10 });
  for (const kind of ["pen", "ballpoint"] as const) {
    const brush = { ...mergeSettings(null).brushes[kind], stabilization: 1 };
    const geom = buildCalligraphyGeometry(corner, brush, { paper: true });
    const minCornerDist = Math.min(...geom.samples.map((p) => Math.hypot(p.x - 76, p.y - 20)));
    assert.ok(minCornerDist < 1.0, `${kind} 100% stabilization rounded 90° corner: ${minCornerDist}`);
  }

  // Chunked live vs cold PaperStrokePath must stay bit-identical across stab=0, 0.48, 1.0.
  const previous = (globalThis as { Path2D?: unknown }).Path2D;
  class RecordingPath2D {
    commands: Array<[string, ...unknown[]]> = [];
    moveTo(...args: unknown[]) { this.commands.push(["M", ...args]); }
    lineTo(...args: unknown[]) { this.commands.push(["L", ...args]); }
    quadraticCurveTo(...args: unknown[]) { this.commands.push(["Q", ...args]); }
    arc(...args: unknown[]) { this.commands.push(["A", ...args]); }
    closePath() { this.commands.push(["Z"]); }
    addPath(p: RecordingPath2D) { this.commands.push(...p.commands); }
  }
  (globalThis as { Path2D?: unknown }).Path2D = RecordingPath2D;
  try {
    const longPts = Array.from({ length: 322 }, (_, i) => ({
      x: i * 2.2,
      y: 25 + 14 * Math.sin(i / 11) + 2.5 * Math.sin((i * Math.PI * 2) / 12),
      time: i * 6,
      pressure: 0.3 + 0.5 * Math.abs(Math.sin(i / 18))
    }));
    for (const stab of [0, 0.48, 1]) {
      const brush = { ...mergeSettings(null).brushes.ballpoint, stabilization: stab };
      const cold = new PaperStrokePath().finish(longPts, brush);
      const stroke = lineStroke(versionStrokeId("stroke-stab", true), 0, 1);
      stroke.points = [];
      const cache = new ActiveStrokeCache();
      for (let i = 0; i < longPts.length - 1; i += 29) {
        stroke.points.push(...longPts.slice(i, Math.min(i + 29, longPts.length - 1)));
        cache.resolve(stroke, brush);
      }
      stroke.points.push(longPts[longPts.length - 1]);
      const completed = cache.takeExact(stroke, brush);
      assert.deepEqual(completed, cold, `PaperStrokePath chunk mismatch at stab=${stab}`);
    }
  } finally {
    if (previous === undefined) delete (globalThis as { Path2D?: unknown }).Path2D;
    else (globalThis as { Path2D?: unknown }).Path2D = previous;
  }
});

test("LiveStrokeBounds includes sparse turns, retains out-and-back movement and resets on preview changes", () => {
  const bounds = new LiveStrokeBounds();
  const stroke = lineStroke("live", 0, 4);
  assert.equal(bounds.moved(stroke.points, 8), false);
  stroke.points.push({ x: 180, y: -90, pressure: 1, time: 105 }, { x: 0, y: 0, pressure: 0.1, time: 110 });
  assert.equal(bounds.moved(stroke.points, 8), true);
  for (const brush of [
    { ...mergeSettings(null).brushes.pen, size: 13.5, stabilization: 0.38, taper: 0.65 },
    { ...mergeSettings(null).brushes.ballpoint, size: 2.5, stabilization: 0, taper: 0 }
  ]) {
    const box = bounds.bounds({ ...stroke, brush });
    for (const p of buildCalligraphyGeometry(stroke.points, brush).outline) {
      assert.ok(p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY);
    }
  }
  assert.equal(bounds.moved(lineStroke("live", 0, 1).points, 8), false);
  bounds.clear();
});

test("Batch 1 B03/M10: history collects deleted image refs, makeId/InsertElements deduplicate, and repair preserves p1 prefix", () => {
  const img: BoardImage = {
    id: "img-history-1",
    type: "image",
    createdAt: "2026-12-28T00:00:00.000Z",
    updatedAt: "2026-12-28T00:00:00.000Z",
    path: "Test.assets/photo.png",
    x: 10, y: 10, width: 100, height: 80, rotation: 0,
    crop: { x: 0, y: 0, width: 1, height: 1 }
  };
  const board = emptyBoard();
  board.elements = [img];
  const history = new BoardHistory();
  history.recordApplied(new DeleteElementsCommand([{ index: 0, element: img }]));
  assert.equal(history.collectAssetRefs().has("Test.assets/photo.png"), true, "undo stack must retain deleted image ref");

  // Move to redo stack: must remain protected.
  const undone = history.undo({ ...board, elements: [] });
  assert.equal(undone.elements.length, 1);
  assert.equal(history.collectAssetRefs().has("Test.assets/photo.png"), true, "redo stack must retain image ref");

  // M10: InsertElementsCommand deduplicates duplicate IDs within the same batch.
  const s1 = lineStroke("dup-batch", 0, 10);
  const s2 = lineStroke("dup-batch", 20, 30);
  const inserted = new InsertElementsCommand([{ index: 0, element: s1 }, { index: 1, element: s2 }]).execute(emptyBoard());
  assert.equal(inserted.elements.length, 1, "same-batch duplicate IDs must only insert once");

  // M10: makeId avoids collisions against usedIds.
  const used = new Set<string>(["stroke-a"]);
  const next = makeId("stroke", used);
  assert.ok(next.startsWith("stroke-") && !used.has(next));

  // M10: repairDamagedBoard preserves stroke-ink-p1- prefix on duplicate ID repair.
  const p1Id = versionStrokeId("stroke-same", true);
  const p1A = lineStroke(p1Id, 0, 10);
  const p1B = lineStroke(p1Id, 20, 30);
  const repaired = repairDamagedBoard(JSON.stringify({
    schemaVersion: 6,
    updatedAt: "2026-12-28T00:00:00.000Z",
    camera: { x: 0, y: 0, zoom: 1 },
    elements: [p1A, p1B]
  }));
  assert.ok(repaired);
  assert.equal(repaired.board.elements.length, 2);
  assert.equal(isPaperStroke(repaired.board.elements[0].id), true);
  assert.equal(isPaperStroke(repaired.board.elements[1].id), true, "duplicate repaired p1 stroke must keep p1 prefix");
  assert.notEqual(repaired.board.elements[0].id, repaired.board.elements[1].id);
});
