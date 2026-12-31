import { versionStrokeId } from "../rendering/ink-version";
import { classifyDiagnosticError, PluginDiagnosticsLog } from "../platform/plugin-diagnostics-log";
import { resolveDocument } from "../platform/dom-guards";
import { deepClone } from "../model/clone";
import * as obsidian from "obsidian";
import {
  FileView,
  Notice,
  Platform,
  TFile,
  WorkspaceLeaf
} from "obsidian";
import { cloneBoard, makeId } from "../model/board";
import { visitElement } from "../model/element-visitor";
import {
  BoardData,
  BoardElement,
  BoardImage,
  BoardNoteCard,
  BoardShape,
  BoardText,
  BrushConfig,
  BrushKind,
  BrushPreset,
  PluginSettings,
  Point,
  SCHEMA_VERSION,
  ScreenPoint,
  ShapeBarDock,
  ShapeKind,
  Stroke,
  Tool,
  UiScale
} from "../model/types";
import { ActiveStrokeCache, LiveStrokeBounds } from "../rendering/active-stroke-cache";
import {
  drawEraserPreviewOverlay,
  drawImageElement,
  drawSelectionOverlay,
  drawStrokeElement,
  resolveBrushForStroke
} from "../rendering/canvas-painter";
import { drawCalligraphyStroke, isCalligraphyBrush } from "../rendering/ink-engine";
import { drawNoteCardElement, drawShapeElement, drawTextElement } from "../rendering/element-painter";
import { adaptStrokeForDarkCanvas, isNearBlackNeutral } from "../rendering/dark-theme-colors";
import { drawPaperBackground, isDarkPaper, isObsidianDarkTheme, paperBackgroundColor } from "../rendering/paper-background";
import { SceneRenderer } from "../rendering/scene-renderer";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { BoardHistory } from "../history/board-history";
import { BoardEditCoordinator } from "../history/edit-coordinator";
import { Command } from "../history/command-history";
import { InsertElementsCommand, UpdateElementsCommand } from "../history/element-commands";
import { findStylusTouch, findTouch, IosInputMode, isStylusPointer, shouldRecoverMissingStylus, shouldRecoverPenPointerMove, usesCanvasPointerCapture, usesNativeStylusTouch } from "../platform/stylus";
import { createIsolatedDrawingCanvas, InputHostSetupCallbacks, registerHostScribbleAndPenButtons, registerInputWindowEvents } from "../platform/input-host-setup";
import { IosViewportResyncController } from "../platform/ios-viewport-resync";
import { PhoneFingerController } from "../platform/phone-finger-controller";
import { TrackedInputTool } from "../platform/input-tool-metrics";
import { serializeBoard } from "../persistence/serialization";
import { BoardSession, BoardSessionToken } from "../persistence/board-session";
import { UnsavedBoardRecovery } from "../persistence/unsaved-recovery";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoveryTextDraftV1 } from "../persistence/recovery-types";
import { extractSnapshotAssetPaths } from "../persistence/recovery-validation";
import { SelectionController } from "../selection/controller";
import { Bounds, computeOrthogonalConnectorPoints, elementBounds, hitTestElement, isLineLikeShape, orthogonalConnectorPolylines, polylineMidpoint, supportsQuickAddHandles, unionBounds } from "../selection/geometry";
import { planToolTransition, ToolControllerRegistry, ToolInput } from "../tools/registry";
import { LaserController } from "../tools/laser-controller";
import { applyIncrementalIndexAndCacheDiff, buildSnappedStroke, eraseStrokeSamplesBatch, HoldToShapeScheduler } from "../tools/board-edit-helpers";
import { sampleEraserPath } from "../tools/stroke-eraser";
import { acceptsFileTransfer, imageFilesFromTransfer } from "../assets/image-assets";
import { BoardAssetCoordinator } from "../assets/board-asset-coordinator";
import { InFlightAssetRegistry } from "../assets/in-flight-asset-registry";
import { BoardIoController } from "../assets/board-io-controller";
import { ImageImportTask } from "../assets/image-import-task";
import { NotePreviewCache } from "../assets/note-preview-cache";
import { ColorSource, inferredColorSource, isColorTool } from "../ui/creative-toolbar";
import { CreativeToolbarView } from "../ui/creative-toolbar-view";
import { BrushSettingsPanel, isConfigurableTool } from "../ui/brush-settings-panel";
import { BoardMenuPanel } from "../ui/board-menu-panel";
import { PaperMenuPanel } from "../ui/paper-menu-panel";
import { InsertMenuPanel } from "../ui/insert-menu-panel";
import { InsertNoteCardModal } from "../ui/note-picker-modal";
import { PhoneAnnotateBar, PhoneAnnotateTool } from "../ui/phone-annotate-bar";
import { RejectedTextDraft, TextEditorOverlay } from "../ui/text-editor-overlay";
import { BoardMinimapView } from "../ui/board-minimap";
import { CanvasPasteController } from "../ui/canvas-paste-controller";
import { SelectionToolbarView } from "../ui/selection-toolbar-view";
import { QuickAddHandlesView } from "../ui/quick-add-handles";
import { ShapePaletteBar } from "../ui/shape-palette-bar";
import { welcomeCoverCamera } from "../onboarding/guide-board";
import { Component } from "obsidian";
import { setActiveLanguage, setHostLocaleReader, t } from "../i18n";
import { LanguageSetting } from "../model/types";
import { handleBoardKeyDown } from "./board-keyboard-shortcuts";
import { BoardSyncController, SaveState } from "./board-sync-controller";
import { buildBoardUi } from "./board-ui-builder";
import { BoardViewportController } from "./board-viewport-controller";
import { InputDiagnosticsTracker } from "./input-diagnostics-tracker";
import { SelectionActionsController } from "./selection-actions";

export const VIEW_TYPE = "infinite-board-view";
export const BOARD_EXTENSION = "board";

export interface InfiniteBoardPluginHost {
  readonly manifest: { readonly id: string; readonly version: string };
  settings: PluginSettings;
  readonly unsavedRecovery: UnsavedBoardRecovery;
  readonly recoveryCoordinator?: BoardRecoveryCoordinator;
  readonly inFlightAssets?: InFlightAssetRegistry;
  readonly pluginDiagnostics?: PluginDiagnosticsLog;
  readonly previousSessionErrors?: readonly string[];
  readonly lastSettingsSaveMs?: number;
  copyDiagnosticReport?(options?: { openIssue?: boolean; preferredReport?: string }): Promise<void>;
  saveSettings(): Promise<void>;
  refreshOpenViews(): void;
  refreshOpenViewsLanguage?(): void;
  setLanguage?(language: LanguageSetting): Promise<void>;
  openWelcomeGuide(): void;
  createBoard?(folderPath?: string): Promise<void>;
}

export class InfiniteBoardView extends FileView {
  private plugin: InfiniteBoardPluginHost;
  private readonly recoveryOwnerId = makeId("view");
  private readonly uiEvents = new Component();
  private data: BoardData = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    revision: { documentId: makeId("doc"), revisionId: makeId("rev"), parentRevisionId: null, ancestors: [], generation: 0 },
    camera: { x: 0, y: 0, zoom: 1 },
    elements: []
  };
  private readonly boardSession = new BoardSession();
  private readonly syncController: BoardSyncController;
  private readonly diagnostics: InputDiagnosticsTracker;
  private readonly viewport: BoardViewportController;
  private readonly iosViewportResync: IosViewportResyncController;
  private readonly selectionActions: SelectionActionsController;
  private readonly imageImportTasks = new Set<ImageImportTask>();
  private unloadingSession: BoardSessionToken | null = null;
  private readonly imageRecoverySessions = new Set<BoardSessionToken>();
  private inputFrame: HTMLIFrameElement | null = null;
  private canvas!: HTMLCanvasElement;
  private context!: CanvasRenderingContext2D;
  private toolbar!: HTMLElement;
  private palette!: HTMLElement;
  private toolbarUi: CreativeToolbarView | null = null;
  private readonly pasteController: CanvasPasteController;
  private brushPanel!: HTMLElement;
  private brushPanelView: BrushSettingsPanel | null = null;
  private boardMenuEl!: HTMLElement;
  private boardMenuView: BoardMenuPanel | null = null;
  private paperMenuEl!: HTMLElement;
  private paperMenuView: PaperMenuPanel | null = null;
  private insertMenuEl!: HTMLElement;
  private insertMenuView: InsertMenuPanel | null = null;
  private phoneAnnotateMode = false;
  private phoneLastTool: PhoneAnnotateTool = "pen";
  private phoneTitleEl: HTMLElement | null = null;
  private phoneReaderDockEl: HTMLElement | null = null;
  private phoneZoomToastEl: HTMLElement | null = null;
  private phoneZoomToastTimer = 0;
  private phoneAnnotateBarEl: HTMLElement | null = null;
  private phoneAnnotateBarView: PhoneAnnotateBar | null = null;
  private shapeBarEl!: HTMLElement;
  private shapeBarView: ShapePaletteBar | null = null;
  private shapeBarCollapsed = false;
  private quickAddView: QuickAddHandlesView | null = null;
  private orthoCache: Map<string, ScreenPoint[]> | null = null;
  private elementLookupCache: Map<string, BoardElement> | null = null;
  private shiftKeyPressed = false;
  private textEditorOverlay: TextEditorOverlay | null = null;
  private readonly notePreviews: NotePreviewCache;
  private minimapView: BoardMinimapView | null = null;
  private brushPanelColorOnly = false;
  private readonly colorSources = new Map<BrushKind | "laser", ColorSource>();
  private readonly selectionToolbarView: SelectionToolbarView;
  private imageInput!: HTMLInputElement;
  private diagnosticsEl!: HTMLElement;
  private readonly headerActionEls: HTMLElement[] = [];
  private resizeObserver?: ResizeObserver | null;
  private frame = 0;
  private presentationFrame = 0;
  private presentationUntil = 0;
  private tool: Tool;
  private currentStroke: Stroke | null = null;
  private readonly useIosTouchEvents = Platform.isIosApp;
  private iosInputMode: IosInputMode = "pointer-capture";
  private iosStylusTouchConfirmed = false;
  private activeInputSource: "pointer" | "touch" | null = null;
  private stylusTouchId: number | null = null;
  private drawingPointer: number | null = null;
  private activePointerStartedAt = 0;
  private penPointer: number | null = null;
  private stylusPointerIds = new Set<number>();
  private touchPointers = new Map<number, ScreenPoint>();
  private history = new BoardHistory();
  private readonly edits = new BoardEditCoordinator(() => this.editingAllowed, this.history);
  private readonly boardAssets: BoardAssetCoordinator;
  private preservedUncommittedDraft: RejectedTextDraft | null = null;
  private hasPersistentContentDirty = false;
  private persistentContentRevision = 0;
  private lastDirtyReason = "none";
  private pendingPostInputRecovery = false;
  private draftRevisionCounter = 0;
  private committedDraftRevision = 0;
  private strokePathCache = new Map<string, { pointCount: number; path: Path2D }>();
  private readonly liveBounds = new LiveStrokeBounds();
  private readonly activeStrokeCache = new ActiveStrokeCache();
  private readonly holdShapeScheduler = new HoldToShapeScheduler();
  private readonly sceneRenderer = new SceneRenderer();
  private lastDynamicStrokeId: string | null = null;
  private lastStaticSceneCount = -1;
  private deferredStaticStrokes: Stroke[] = [];
  private pendingImageRefresh = false;
  private imageRefreshTimer = 0;
  private orientationResizeTimer = 0;
  private readonly laserController: LaserController;
  private readonly toolControllers = new ToolControllerRegistry();
  private laserFrame = 0;
  private activeInputPersistent = true;
  private lastEraserPoint: ScreenPoint | null = null;
  private eraserPreview: ScreenPoint | null = null;
  private readonly phoneFingerController: PhoneFingerController;
  private readonly ioController: BoardIoController;
  private selection = new SelectionController();
  private spatialIndex = new ElementSpatialIndex();

  // Compatibility accessors used by the frozen Pencil block and automated test harnesses.
  private get editingAllowed(): boolean { return this.canSave && !this.conflictDetected && this.unloadingSession === null; }
  private get canSave(): boolean { return this.syncController.canSave; }
  private set canSave(value: boolean) { this.syncController.canSave = value; }
  get saveState() { return this.syncController.state; }
  private get saveFlights() { return this.syncController.flights; }
  private get dirty(): boolean { return this.syncController.dirty; }
  private get conflictDetected(): boolean { return this.syncController.conflictDetected; }
  private get conflictRecovery() { return this.syncController.conflictRecovery; }
  private get saveTimer(): number { return this.syncController.saveTimer; }
  private set saveTimer(value: number) { this.syncController.saveTimer = value; }
  get statusEl(): HTMLElement { return this.syncController.statusEl; }
  private get elementClipboard(): BoardElement[] { return this.selectionActions.elementClipboard; }
  private set elementClipboard(value: BoardElement[]) { this.selectionActions.elementClipboard = value; }
  private get canvasPasteMenu(): HTMLElement { return this.pasteController.menu; }
  get canvasPasteActions(): HTMLElement { return this.pasteController.actions; }
  get canvasPasteTarget(): HTMLElement { return this.pasteController.target; }
  private get canvasPasteProxy(): HTMLElement | null { return this.pasteController.proxy; }
  private get phoneFingerDrawingPointer(): number | null { return this.phoneFingerController.drawingPointer; }
  private get lastTouchCenter(): ScreenPoint | null { return this.viewport.lastTouchCenter; }
  private set lastTouchCenter(value: ScreenPoint | null) { this.viewport.lastTouchCenter = value; }
  private get inputToolMetrics() { return this.diagnostics.inputToolMetrics; }
  private get activeDiagnosticTool(): TrackedInputTool | null { return this.diagnostics.activeDiagnosticTool; }
  private set activeDiagnosticTool(value: TrackedInputTool | null) { this.diagnostics.activeDiagnosticTool = value; }
  private get recentPointerEvents(): string[] { return this.diagnostics.recentPointerEvents; }
  private get lastInputType(): string { return this.diagnostics.lastInputType; }
  private set lastInputType(value: string) { this.diagnostics.lastInputType = value; }
  private get pencilDetected(): boolean { return this.diagnostics.pencilDetected; }
  private set pencilDetected(value: boolean) { this.diagnostics.pencilDetected = value; }
  private get lastPressure(): number { return this.diagnostics.lastPressure; }
  private set lastPressure(value: number) { this.diagnostics.lastPressure = value; }
  private get penPointerStarts(): number { return this.diagnostics.penPointerStarts; }
  private set penPointerStarts(value: number) { this.diagnostics.penPointerStarts = value; }
  private get stylusTouchStarts(): number { return this.diagnostics.stylusTouchStarts; }
  private set stylusTouchStarts(value: number) { this.diagnostics.stylusTouchStarts = value; }
  private get stylusHandoffs(): number { return this.diagnostics.stylusHandoffs; }
  private set stylusHandoffs(value: number) { this.diagnostics.stylusHandoffs = value; }
  private get pointerFallbackStrokes(): number { return this.diagnostics.pointerFallbackStrokes; }
  private set pointerFallbackStrokes(value: number) { this.diagnostics.pointerFallbackStrokes = value; }
  private get orphanedStylusRecoveries(): number { return this.diagnostics.orphanedStylusRecoveries; }
  private set orphanedStylusRecoveries(value: number) { this.diagnostics.orphanedStylusRecoveries = value; }
  private get recoveredPointerStarts(): number { return this.diagnostics.recoveredPointerStarts; }
  private set recoveredPointerStarts(value: number) { this.diagnostics.recoveredPointerStarts = value; }
  private get presentationRecoveryFrames(): number { return this.diagnostics.presentationRecoveryFrames; }
  private set presentationRecoveryFrames(value: number) { this.diagnostics.presentationRecoveryFrames = value; }

  constructor(leaf: WorkspaceLeaf, plugin: InfiniteBoardPluginHost) {
    super(leaf);
    this.plugin = plugin;
    setHostLocaleReader(() => (obsidian as { getLanguage?: () => string }).getLanguage?.());
    this.tool = plugin.settings.activeTool;

    this.boardAssets = new BoardAssetCoordinator({
      resourceUrl: (path) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? this.app.vault.getResourcePath(file) : null;
      },
      onImageReady: () => this.scheduleImageAssetRefresh(),
      cacheLimits: (Platform.isIosApp || Platform.isMobile)
        ? {
            maxImages: 16,
            maxDecodedBytes: 64 * 1024 * 1024,
            hardMaxDecodedBytes: 144 * 1024 * 1024,
            maxMipmapBytes: 32 * 1024 * 1024,
            maxConcurrentLoads: 4
          }
        : undefined
    });

    this.notePreviews = new NotePreviewCache(this.app, () => {
      this.invalidateSceneCache();
      this.scheduleRender();
    });

    this.diagnostics = new InputDiagnosticsTracker({
      app: this.app,
      getManifestVersion: () => this.plugin.manifest.version,
      getChannelId: () => this.plugin.manifest.id,
      getUseIosTouchEvents: () => this.useIosTouchEvents,
      getIosInputMode: () => this.iosInputMode,
      getIosStylusTouchConfirmed: () => this.iosStylusTouchConfirmed,
      hasInputFrame: () => Boolean(this.inputFrame),
      getCanvas: () => this.canvas,
      getData: () => this.data,
      getTouchPointerCount: () => this.touchPointers.size,
      getActiveInputSource: () => this.activeInputSource,
      getStylusTouchId: () => this.stylusTouchId,
      getDrawingPointer: () => this.drawingPointer,
      getPenPointer: () => this.penPointer,
      getCurrentStroke: () => this.currentStroke,
      getTool: () => this.tool,
      isDirty: () => this.dirty,
      isSaving: () => this.syncController.isSaving,
      getRuntimeMeta: () => {
        const paper = this.plugin.settings.paper;
        const brush = this.tool === "ballpoint" || this.tool === "pen" || this.tool === "highlighter"
          ? (this.plugin.settings.brushes[this.tool].inkEngine ?? "calligraphy")
          : "n/a";
        return {
          saveState: this.saveState.conflictDetected
            ? "conflict"
            : !this.canSave
              ? "readonly"
              : this.saveState.saving
                ? "saving"
                : this.saveState.dirty
                  ? "unsaved"
                  : "saved",
          canSave: this.canSave,
          editingAllowed: this.editingAllowed,
          conflictDetected: this.conflictDetected,
          obsidianTheme: resolveDocument(this.contentEl)?.body?.classList.contains("theme-dark") ? "dark" : "light",
          canvasTheme: this.effectiveDarkCanvas() ? "dark" : "light",
          paperSummary: `${paper.pattern}/${paper.tone}/${paper.density ?? "standard"}/follow=${paper.followObsidianTheme !== false}`,
          brushEngine: brush,
          holdToShape: this.plugin.settings.holdToShape,
          uiScale: this.plugin.settings.uiScale ?? "auto",
          shapeBarDock: this.plugin.settings.shapeBarDock
        };
      },
      getSceneRenderer: () => this.sceneRenderer,
      getHistory: () => this.history,
      getBoardAssets: () => this.boardAssets,
      getBoardHealth: () => this.ioController.currentBoardHealth(),
      getPluginTelemetry: () => ({
        settingsDiskWrites: this.plugin.pluginDiagnostics?.settingsSaveCount ?? 0,
        settingsWritesSkippedUnchanged: this.plugin.pluginDiagnostics?.settingsSaveSkippedCount ?? 0,
        lastSettingsSaveMs: this.plugin.lastSettingsSaveMs ?? 0,
        previousSessionErrors: this.plugin.previousSessionErrors
      }),
      toggleIosInputMode: () => this.toggleIosInputMode()
    });

    this.syncController = new BoardSyncController({
      app: this.app,
      boardSession: this.boardSession,
      unsavedRecovery: this.plugin.unsavedRecovery,
      recoveryCoordinator: this.plugin.recoveryCoordinator,
      recoveryOwnerId: this.recoveryOwnerId,
      statusTaps: this.diagnostics.statusTaps,
      getFile: () => this.file,
      getData: () => this.data,
      setData: (next) => { this.data = next; },
      isEditingAllowed: () => this.editingAllowed,
      isInputActive: () => this.drawingPointer !== null || this.penPointer !== null || this.stylusTouchId !== null || this.touchPointers.size > 0 || (this.useIosTouchEvents && this.viewport.cameraInteracting) || Boolean(this.textEditorOverlay?.isActive()),
      isInputOrPreviewActive: () => this.isInputOrPreviewActive(),
      onDeferRecoveryCaptureAfterInput: () => {
        this.pendingPostInputRecovery = true;
        this.scheduleRecoveryCheckpoint();
      },
      onSaveCompleted: (savedRevision, meta) => {
        if (savedRevision >= this.persistentContentRevision && !this.dirty) {
          this.hasPersistentContentDirty = false;
        }
        const reason = meta?.reason || "edit";
        this.diagnostics.pluginLog.lastWriteReason = reason;
        const gen = meta?.generation ?? this.data.revision.generation;
        const bytes = meta?.bytes ?? 0;
        const dur = Math.round(meta?.durationMs ?? 0);
        this.diagnostics.logEvent("save", "save-ok", `reason=${reason} rev=${gen} bytes=${bytes} dur=${dur}ms`);
        if (!this.dirty) this.lastDirtyReason = "none";
      },
      onSaveError: (error) => {
        const code = classifyDiagnosticError(error);
        this.diagnostics.logEvent("save", "save-fail", code);
        this.diagnostics.logError("save-exception", error);
      },
      onLoadError: (error) => {
        this.diagnostics.logError("board-load-fail", error);
      },
      onRecoveryCopyCreated: (kind) => {
        this.diagnostics.logEvent("recovery", "recovery-copy-created", kind);
      },
      onConflictDetected: (reasonCode) => {
        this.diagnostics.logEvent("sync", "conflict-detected", reasonCode);
      },
      copyDiagnostics: () => {
        const viewReport = this.buildDiagnosticReport();
        if (this.plugin.copyDiagnosticReport) {
          void this.plugin.copyDiagnosticReport(viewReport ? { preferredReport: viewReport } : undefined);
        } else {
          void this.copyDiagnosticReport(false);
        }
      },
      getWriteReason: () => (this.lastDirtyReason === "none" ? "edit" : this.lastDirtyReason),
      onExternalModifyEvent: (kind, detail) => {
        if (kind === "ignored") this.diagnostics.recordExternalModifyIgnored();
        else if (kind === "reloaded") this.diagnostics.logEvent("sync", "external-reload", detail ?? "");
        else this.diagnostics.logEvent("error", "sync-read-fail", detail ?? "");
      },
      hasPendingTextDraft: () => Boolean(this.textEditorOverlay?.hasUnsavedDraft() || this.preservedUncommittedDraft),
      getPendingDraftForRecovery: () => this.buildRecoveryDraft(),
      getCommittedDraftRevision: () => this.committedDraftRevision,
      capturePendingTextDraft: () => this.capturePendingTextDraft(),
      flushPendingTextDraft: () => {
        this.capturePendingTextDraft();
        this.textEditorOverlay?.commitAndClose(true);
      },
      cancelPendingTextDraft: () => {
        this.preservedUncommittedDraft = null;
        this.clearPendingDraftRecoveryCheckpoint();
        this.textEditorOverlay?.cancel();
      },
      rebuildSpatialIndex: () => this.rebuildSpatialIndex(),
      clearSpatialIndex: () => this.spatialIndex.clear(),
      clearHistory: () => this.history.clear(),
      commitHistory: () => this.history.commit(this.data),
      clearSelection: () => this.selection.clear(),
      clearStrokePathCache: () => this.strokePathCache.clear(),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      releaseBoardAssets: () => this.boardAssets.release(),
      cancelSelection: () => this.cancelSelection(),
      finishActiveInput: (save) => this.finishActiveInput(save),
      cancelImageImports: (session) => this.cancelImageImports(session),
      createRepairCopyFromDamaged: () => this.createRepairCopyFromDamaged(),
      toggleDiagnostics: () => this.toggleDiagnostics(),
      traceInput: (event, details) => this.traceInput(event, details),
      recordSaveDuration: (durationMs) => {
        this.diagnostics.lastSaveDuration = durationMs;
        this.diagnostics.maxSaveDuration = Math.max(this.diagnostics.maxSaveDuration, durationMs);
      },
      scheduleDiagnostics: () => this.scheduleDiagnostics(),
      scheduleRender: () => this.scheduleRender(),
      onScheduleSave: (delay) => this.scheduleSave(delay),
      onSetSaveState: (state, detail) => this.setSaveState(state, detail)
    }, BOARD_EXTENSION);

    this.viewport = new BoardViewportController({
      getCanvas: () => this.canvas,
      getData: () => this.data,
      isEditingAllowed: () => this.editingAllowed,
      isReadOnlyNavigation: () => Platform.isPhone && !this.phoneAnnotateMode,
      canPersistCameraChange: () => this.canPersistCameraChange(),
      getCameraSettleMs: () => (Platform.isIosApp || Platform.isMobile ? 180 : 110),
      getMaxDpr: () => (Platform.isIosApp || Platform.isMobile ? 2 : 3),
      isInputActive: () => this.isViewportInputActive(),
      onCameraSettled: () => {
        // Returning inside overscan can otherwise reuse a cache missing deferred ink.
        if (this.deferredStaticStrokes.length) this.sceneRenderer.invalidate();
        if (this.pendingImageRefresh && !this.isViewportInputActive()) this.scheduleImageAssetRefresh();
      },
      onZoomChanged: (percent) => this.flashPhoneZoomToast(percent),
      markDirty: () => this.markCameraDirty(),
      queueSave: () => this.queueSave(),
      scheduleSave: (delay) => this.syncController.scheduleSave(delay),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleRender: () => this.scheduleRender(),
      scheduleDiagnostics: () => this.scheduleDiagnostics()
    });

    this.iosViewportResync = new IosViewportResyncController({
      getContentEl: () => this.contentEl ?? null,
      getInputFrame: () => this.inputFrame,
      isIosInput: () => this.useIosTouchEvents,
      isTextEditing: () => Boolean(this.textEditorOverlay?.isActive()),
      onResizeCanvas: () => this.resizeCanvas(),
      onTrace: (event, details) => this.traceInput(event, details)
    });

    this.selectionActions = new SelectionActionsController({
      app: this.app,
      selection: this.selection,
      spatialIndex: this.spatialIndex,
      strokePathCache: this.strokePathCache,
      getData: () => this.data,
      getElementLookup: () => this.elementLookup(),
      getSelectionMode: () => this.plugin.settings.selectionMode,
      getBoardGroups: () => this.plugin.settings.boardGroups[this.data.revision.documentId],
      setBoardGroups: (next) => {
        const docId = this.data.revision.documentId;
        if (!docId) return;
        if (next && Object.keys(next).length > 0) this.plugin.settings.boardGroups[docId] = next;
        else delete this.plugin.settings.boardGroups[docId];
      },
      saveSettings: () => { void this.plugin.saveSettings(); },
      copySelectionAsImage: () => this.ioController.copySelectionAsImage("selection"),
      getCanvasSize: () => ({ width: this.canvas?.clientWidth ?? 0, height: this.canvas?.clientHeight ?? 0 }),
      getViewportBounds: () => this.canvas ? this.viewport.viewportBounds() : null,
      setToolSelect: () => this.setTool("select"),
      openTextEditor: (el) => this.openTextEditorFor(el),
      invalidateNotePreview: (path) => this.notePreviews.invalidate(path),
      isEditingAllowed: () => this.editingAllowed,
      isShiftPressed: () => this.shiftKeyPressed,
      setActiveInputPersistent: (value) => { this.activeInputPersistent = value; },
      screenToWorld: (point) => this.screenToWorld(point),
      settleInputForCommand: () => this.settleInputForCommand(),
      submitEdit: (cmd, alreadyApplied) => this.submitEdit(cmd, alreadyApplied),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleSave: () => this.scheduleSave(),
      scheduleRender: () => this.scheduleRender(),
      onConnectModeChanged: (active) => {
        this.shapeBarView?.setConnectModeActive(active);
        this.contentEl?.classList.toggle("is-connect-mode", active);
      }
    });

    this.laserController = new LaserController(
      () => this.plugin.settings.laser,
      () => performance.now(),
      () => {
        if (this.laserFrame) window.cancelAnimationFrame(this.laserFrame);
        this.laserFrame = 0;
      }
    );
    this.toolControllers.register("laser", this.laserController);

    this.pasteController = new CanvasPasteController({
      getContentEl: () => this.contentEl,
      getCanvas: () => this.canvas,
      getInputFrame: () => this.inputFrame,
      getUseIosTouchEvents: () => this.useIosTouchEvents,
      isEditingAllowed: () => this.editingAllowed,
      isPenActive: () => this.penPointer !== null,
      getTouchCount: () => this.touchPointers.size,
      getCurrentSession: () => (this.file ? this.boardSession.currentForFile(this.file) : null),
      isCurrentSession: (session) => this.boardSession.isCurrent(session),
      importImages: (files, expectedSession) => this.importImages(files, undefined, expectedSession),
      traceInput: (event, details) => this.traceInput(event, details),
      getTool: () => this.tool,
      isDraggingSelection: () => this.selectionActions.draggingSelectionActive,
      hasHoldShapePreview: () => Boolean(this.currentStroke && this.holdShapeScheduler.getPreview(this.currentStroke.id)),
      hasActiveMovedStroke: () => this.hasActiveMovedStroke(),
      cancelStationaryStylusInputForPaste: () => this.cancelStationaryStylusInputForPaste()
    });

    this.selectionToolbarView = new SelectionToolbarView({
      duplicate: () => this.duplicateSelection(),
      rotate90: () => this.selectionActions.rotateSelectedBy90(),
      toggleImageEditMode: (mode) => this.selectionActions.toggleSelectedImageEditMode(mode),
      resetImageCrop: () => this.selectionActions.resetSelectedImageCrop(),
      toggleLock: () => this.selectionActions.toggleSelectionLock(),
      openImage: () => void this.selectionActions.openSelectedImage(),
      openNote: () => void this.selectionActions.openSelectedNote(),
      editText: () => this.selectionActions.editSelectedText(),
      connectArrow: () => { this.selectionActions.connectSelectedWithArrow(); },
      deleteSelection: () => this.deleteSelection(),
      align: (alignment) => this.selectionActions.alignSelection(alignment),
      distribute: (direction) => this.selectionActions.distributeSelection(direction),
      gridArrange: () => this.selectionActions.gridArrangeSelection(),
      recolorSelection: (color, target) => this.selectionActions.recolorSelection(color, target),
      scaleStrokeSize: (factor) => this.selectionActions.scaleSelectionStrokeSize(factor),
      setFontSize: (size) => this.selectionActions.setSelectionFontSize(size),
      stepFontSize: (direction) => this.selectionActions.stepSelectionFontSize(direction),
      groupSelection: () => this.selectionActions.groupSelection(),
      ungroupSelection: () => this.selectionActions.ungroupSelection(),
      isSelectionGrouped: () => this.selectionActions.isSelectionGrouped(),
      copySelectionAsImage: () => void this.selectionActions.copySelectionAsImage(),
      isTextEditing: () => Boolean(this.textEditorOverlay?.isActive()),
      isDragging: () => {
        const kind = this.selection.dragView?.kind;
        return this.selectionActions.draggingSelectionActive
          || kind === "move" || kind === "resize" || kind === "rotate" || kind === "endpoint" || kind === "crop";
      },
      isCameraInteracting: () => this.viewport.cameraInteracting,
      getTool: () => this.tool,
      getSelected: () => this.selectionActions.selectedElements(),
      getBounds: () => this.selection.bounds(this.data.elements),
      getCamera: () => this.data.camera,
      getCanvasSize: () => ({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }),
      getEditMode: () => this.selection.editMode,
      setImageEditMode: (mode) => this.selection.setImageEditMode(mode),
      setRouting: (routing) => this.selectionActions.setSelectedRouting(routing),
      setLineStyle: (style) => this.selectionActions.setSelectedLineStyle(style),
      flipConnector: () => this.selectionActions.flipSelectedConnector(),
      reorderLayer: (direction) => this.selectionActions.reorderSelectionLayer(direction)
    });

    this.phoneFingerController = new PhoneFingerController({
      isEditingAllowed: () => this.editingAllowed,
      getTool: () => this.tool,
      getCanvas: () => this.canvas,
      getTouchPointerCount: () => this.touchPointers.size,
      getDrawingPointer: () => this.drawingPointer,
      setDrawingPointer: (id) => { this.drawingPointer = id; },
      setActiveInputSource: (src) => { this.activeInputSource = src; },
      setActivePointerStartedAt: (ts) => { this.activePointerStartedAt = ts; },
      setActiveInputPersistent: (val) => { this.activeInputPersistent = val; },
      isActiveInputPersistent: () => this.activeInputPersistent,
      setEraserPreview: (pt) => { this.eraserPreview = pt; },
      setLastEraserPoint: (pt) => { this.lastEraserPoint = pt; },
      getCurrentStroke: () => this.currentStroke,
      setCurrentStroke: (s) => { this.currentStroke = s; },
      getData: () => this.data,
      getSpatialIndex: () => this.spatialIndex,
      deleteStrokePathCache: (id) => { this.strokePathCache.delete(id); },
      clearSaveTimer: () => window.clearTimeout(this.saveTimer),
      restorePendingSaveIfDirty: () => {
        if (this.dirty && this.canSave && !this.conflictDetected && !this.syncController.isSaving && !this.unloadingSession) {
          this.scheduleSave(this.useIosTouchEvents ? 3000 : 900);
        }
      },
      pushHistory: () => this.pushHistory(),
      commitHistory: () => this.history.commit(this.data),
      markDirty: (inv) => this.markDirty(inv),
      invalidateSceneCache: () => this.invalidateSceneCache(),
      scheduleRender: () => this.scheduleRender(),
      eventPoint: (e) => this.eventPoint(e),
      screenToWorld: (p) => this.screenToWorld(p),
      makePoint: (w, e, fb) => this.makePoint(w, e, fb),
      pointerSamples: (e) => this.pointerSamples(e),
      recordToolStart: (t) => { this.activeDiagnosticTool = this.inputToolMetrics.recordStart(t, "pointer"); },
      clearActiveDiagnosticTool: () => { this.activeDiagnosticTool = null; },
      recordInput: (e, sc, it) => this.recordInput(e, sc, it),
      createPersistentStroke: (p) => this.createPersistentStroke(p),
      appendStrokeSamples: (s) => this.appendStrokeSamples(s),
      createLaserStroke: (p) => this.createLaserStroke(p),
      appendLaserPoint: (p) => this.appendLaserPoint(p),
      finishLaserStroke: (p) => this.finishLaserStroke(p),
      isLaserDrawing: () => this.laserController.isDrawing,
      isSelectionActive: () => this.selection.activePointerId !== null,
      startSelection: (pid, s, add) => this.startSelection(pid, s, add),
      updateSelection: (w) => this.updateSelection(w),
      finishSelection: (w) => this.finishSelection(w),
      cancelSelection: () => this.cancelSelection(),
      eraseAlongPath: (w) => this.eraseAlongPath(w),
      finishActiveInput: (save) => this.finishActiveInput(save),
      beginCanvasLongPress: (e) => this.beginCanvasLongPress(e),
      updateCanvasLongPress: (e) => this.updateCanvasLongPress(e),
      cancelCanvasLongPress: (pid) => this.cancelCanvasLongPress(pid)
    });

    this.ioController = new BoardIoController({
      app: this.app,
      boardSession: this.boardSession,
      boardAssets: this.boardAssets,
      imageImportTasks: this.imageImportTasks,
      imageRecoverySessions: this.imageRecoverySessions,
      strokePathCache: this.strokePathCache,
      unsavedRecovery: this.plugin.unsavedRecovery,
      inFlightAssets: this.plugin.inFlightAssets,
      getAdditionalProtectedRefs: () => this.plugin.recoveryCoordinator?.listProtectedAssetPaths() ?? Promise.resolve(new Set()),
      getAdditionalProtectedRefsState: () => this.plugin.recoveryCoordinator
        ? this.plugin.recoveryCoordinator.listProtectedAssetState()
        : Promise.resolve({ refs: new Set<string>(), fingerprint: "no-coordinator" }),
      getAdditionalProtectedRefsVersion: () => this.plugin.recoveryCoordinator?.refMutationVersion ?? 0,
      canTrustRecoveryReferences: () => this.plugin.recoveryCoordinator
        ? this.plugin.recoveryCoordinator.canVerifyPersistentReferences
        : { trusted: true },
      viewType: VIEW_TYPE,
      ownerView: this,
      getNotePreview: (path) => this.notePreviews.get(path),
      getFile: () => this.file,
      getData: () => this.data,
      getSettings: () => this.plugin.settings,
      saveSettings: () => this.plugin.saveSettings(),
      getCanvasSize: () => ({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }),
      getLastSavedContent: () => this.syncController.lastSavedContent,
      getDamagedRawContent: () => this.syncController.damagedRawContent,
      isEditingAllowed: () => this.editingAllowed,
      isCanSave: () => this.canSave,
      isConflictDetected: () => this.conflictDetected,
      isReadFailed: () => this.syncController.loadFailed,
      isProtectedBackup: () => this.syncController.protectedBackupPath !== null,
      isSaving: () => this.syncController.isSaving,
      hasPendingExternalCheck: () => this.syncController.hasPendingExternalCheck,
      isUnloadingSession: (session) => this.unloadingSession === session,
      getSelectedIds: () => this.selection.selectedIds,
      getSelectedElements: () => this.selectionActions.selectedElements(),
      setSelected: (ids) => this.selection.setSelected(ids),
      setToolSelect: () => this.setTool("select"),
      screenToWorld: (p) => this.screenToWorld(p),
      settleInputForCommand: () => this.settleInputForCommand(),
      cancelSelection: () => this.cancelSelection(),
      finishActiveInput: (save) => this.finishActiveInput(save),
      submitEdit: (cmd) => this.submitEdit(cmd),
      scheduleSave: () => this.scheduleSave(),
      saveNow: () => this.saveNow(),
      scheduleRender: () => this.scheduleRender(),
      logDiagnosticEvent: (category, event, detail) => this.diagnostics.logEvent(category, event, detail),
      logDiagnosticError: (event, error) => this.diagnostics.logError(event, error)
    });
  }

  async onOpen(): Promise<void> {
    await super.onOpen();
    this.diagnostics.startHeartbeat((id) => this.registerInterval(id));
    const hostDoc = resolveDocument(this.contentEl);
    if (hostDoc) {
      this.registerDomEvent(hostDoc, "visibilitychange", () => {
        this.traceInput("visibility", hostDoc.visibilityState);
        if (hostDoc.visibilityState === "hidden") {
          this.diagnostics.logEvent("lifecycle", "visibility-hidden", `dirty=${this.dirty ? 1 : 0}`);
          this.capturePendingTextDraft();
          this.finishInputForBackground();
          this.captureBackgroundRecovery("background");
          void this.saveNow();
        }
      });
    }
    this.registerDomEvent(window, "pagehide", () => {
      this.traceInput("pagehide", "window");
      this.capturePendingTextDraft();
      this.finishInputForBackground();
      this.captureBackgroundRecovery("background");
      void this.saveNow();
    });
    this.registerDomEvent(window, "resize", () => this.resizeCanvas());
    this.registerDomEvent(window, "orientationchange", () => {
      if (this.orientationResizeTimer) window.clearTimeout(this.orientationResizeTimer);
      this.orientationResizeTimer = window.setTimeout(() => {
        this.orientationResizeTimer = 0;
        this.resizeCanvas();
      }, 120);
    });
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof TFile) {
        void this.syncController.onExternalModify(file);
        this.boardAssets.onVaultFile(file.path, this.data.elements);
        if (file.extension === "md") {
          this.notePreviews.invalidate(file.path);
          if (this.data.elements.some((el) => el.type === "note" && el.path === file.path)) {
            this.invalidateSceneCache();
            this.scheduleRender();
          }
        }
      }
    }));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof TFile) {
        this.boardAssets.onVaultFile(file.path, this.data.elements);
        if (file.extension === "md") {
          this.notePreviews.invalidate(file.path);
          if (this.data.elements.some((el) => el.type === "note" && el.path === file.path)) {
            this.invalidateSceneCache();
            this.scheduleRender();
          }
        }
      }
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      if (file instanceof TFile && file.extension === "md") {
        this.notePreviews.invalidate(file.path);
        if (this.data.elements.some((el) => el.type === "note" && el.path === file.path)) {
          this.invalidateSceneCache();
          this.scheduleRender();
        }
      }
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (file instanceof TFile) {
        this.boardAssets.onVaultFile(file.path, this.data.elements);
        if (file.extension === "md") {
          this.notePreviews.invalidate(oldPath);
          this.notePreviews.invalidate(file.path);
          const matching = this.data.elements.filter((el): el is BoardNoteCard => el.type === "note" && el.path === oldPath);
          if (matching.length > 0) {
            const canSafelyRebind = this.editingAllowed && (this.syncController.sourceSchemaVersion >= SCHEMA_VERSION || this.dirty);
            const unlocked = matching.filter((el) => !el.locked);
            if (canSafelyRebind && unlocked.length > 0) {
              const now = new Date().toISOString();
              const updated = unlocked.map((el) => ({ ...deepClone(el), path: file.path, title: file.basename, updatedAt: now }));
              if (this.submitEdit(new UpdateElementsCommand(unlocked, updated, t("history.rebindNote")))) {
                this.scheduleSave();
                this.scheduleRender();
                return;
              }
            }
            this.invalidateSceneCache();
            this.scheduleRender();
          }
        }
      }
    }));
    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf !== this.leaf) this.cancelImageImports();
    }));
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.file?.basename ?? t("common.board");
  }

  getIcon(): string {
    return "pen-tool";
  }

  getLiveAssetRefs(): readonly string[] {
    const refs = new Set<string>();
    for (const element of this.data.elements) {
      if (element.type === "image") refs.add(element.path);
    }
    for (const path of this.history.collectAssetRefs()) refs.add(path);
    for (const path of this.selectionActions.collectClipboardAssetRefs()) refs.add(path);
    if (this.plugin.inFlightAssets) {
      for (const path of this.plugin.inFlightAssets.snapshotPaths()) refs.add(path);
    }
    return [...refs];
  }

  getInFlightAssetRefs(): readonly string[] {
    return this.plugin.inFlightAssets ? [...this.plugin.inFlightAssets.snapshotPaths()] : [];
  }

  hasActiveAssetOperations(): boolean {
    return this.imageImportTasks.size > 0 || this.imageRecoverySessions.size > 0 || Boolean(this.plugin.inFlightAssets?.hasActiveImports());
  }

  private registerBoardTitleRename(): void {
    this.syncController.registerBoardTitleRename(this.containerEl, this.uiEvents);
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.resetBoardSessionState();
    const session = this.boardSession.begin(file);
    try {
      await super.onLoadFile(file);
      if (!this.boardSession.isCurrent(session)) return;
      this.diagnostics.attachMirror(this.plugin.pluginDiagnostics ?? null, `s${session.id}`);
      this.conflictRecovery.clear();
      this.viewport.resizeCameraPersistenceReady = false;
      await this.syncController.loadDataFromFile(file, session);
      if (!this.boardSession.isCurrent(session)) return;
      this.diagnostics.logEvent("lifecycle", "board-open", `schema=v${this.syncController.sourceSchemaVersion} elements=${this.data.elements.length}`);
      this.buildUi();
      if (this.data.revision.generation === 0 && this.data.elements[0]?.id === "guide-cover" && this.canvas?.clientWidth) {
        this.data.camera = welcomeCoverCamera(this.canvas.clientWidth);
        this.scheduleRender();
      }
      this.registerBoardTitleRename();
    } catch (error) {
      this.boardSession.end(session);
      throw error;
    }
  }

  private resetBoardSessionState(): void {
    this.uiEvents.unload();
    this.diagnostics.attachMirror(null, "");
    this.toolControllers.reset();
    this.cancelImageImports();
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.textEditorOverlay?.dispose();
    this.textEditorOverlay = null;
    this.preservedUncommittedDraft = null;
    this.hasPersistentContentDirty = false;
    this.persistentContentRevision = 0;
    this.lastDirtyReason = "none";
    this.pendingPostInputRecovery = false;
    this.draftRevisionCounter = 0;
    this.committedDraftRevision = 0;
    this.insertMenuView?.dispose();
    this.insertMenuView = null;
    if (this.phoneZoomToastTimer) {
      window.clearTimeout(this.phoneZoomToastTimer);
      this.phoneZoomToastTimer = 0;
    }
    this.phoneAnnotateBarView?.dispose();
    this.phoneAnnotateBarView = null;
    this.notePreviews.clear();
    this.minimapView?.dispose();
    this.viewport.reset(true);
    this.selectionActions.resetSession();
    this.orthoCache = null;
    this.elementLookupCache = null;
    this.deferredStaticStrokes.length = 0;
    window.clearTimeout(this.imageRefreshTimer);
    this.imageRefreshTimer = 0;
    if (this.orientationResizeTimer) {
      window.clearTimeout(this.orientationResizeTimer);
      this.orientationResizeTimer = 0;
    }
    this.pendingImageRefresh = false;
    this.shapeBarView?.setConnectModeActive(false);
    this.shapeBarView?.dispose();
    this.shapeBarView = null;
    this.quickAddView?.dispose();
    this.quickAddView = null;
    this.contentEl?.classList.remove("is-connect-mode");
    for (const frame of [this.frame, this.presentationFrame]) {
      if (frame) window.cancelAnimationFrame(frame);
    }
    this.frame = this.presentationFrame = 0;
    this.presentationUntil = 0;
    this.resizeObserver?.disconnect();
    this.history.clear();
    this.selection.clear();
    this.strokePathCache.clear();
    this.liveBounds.clear();
    this.activeStrokeCache.clear();
    this.boardAssets.release();
    this.sceneRenderer.release();
    this.clearLaserStrokes();
    this.currentStroke = null;
    this.drawingPointer = this.penPointer = this.stylusTouchId = null;
    this.activeInputSource = null;
    this.activeDiagnosticTool = null;
    this.activePointerStartedAt = 0;
    this.activeInputPersistent = true;
    this.stylusPointerIds.clear();
    this.touchPointers.clear();
    this.lastEraserPoint = this.eraserPreview = null;
    this.phoneFingerController.reset();
    this.cancelCanvasLongPress();
    this.releaseCanvasPasteProxy();
    this.unloadingSession = null;
    this.syncController.resetSession();
  }

  private capturePendingTextDraft(): void {
    const overlay = this.textEditorOverlay;
    if (!overlay?.hasUnsavedDraft()) return;
    const typed = overlay.peekTypedDraft?.();
    if (typed) {
      this.preservedUncommittedDraft = typed;
      return;
    }
    const legacy = overlay.peekDraft?.();
    if (legacy) {
      const target = this.data.elements.find((el) => el.id === legacy.id);
      if (target && (target.type === "text" || target.type === "shape")) {
        this.preservedUncommittedDraft = { elementId: legacy.id, elementType: target.type, text: legacy.text };
      }
    }
  }

  private applyDraftToBoardSnapshotWithStatus(board: BoardData, draft: RejectedTextDraft | null): { snapshot: BoardData; draftApplied: boolean } {
    const snapshot = cloneBoard(board);
    if (!draft) return { snapshot, draftApplied: false };
    const target = snapshot.elements.find((el) => el.id === draft.elementId);
    if (!target || target.locked || target.type !== draft.elementType) return { snapshot, draftApplied: false };
    const now = new Date().toISOString();
    if (target.type === "text") {
      target.text = draft.text;
      target.updatedAt = now;
    } else if (target.type === "shape") {
      target.label = draft.text.trim() || undefined;
      target.updatedAt = now;
    }
    return { snapshot, draftApplied: true };
  }

  async onUnloadFile(file: TFile): Promise<void> {
    const session = this.boardSession.currentForFile(file);
    if (session) this.cancelImageImports(session);
    if (session && this.boardSession.isCurrent(session)) {
      this.capturePendingTextDraft();
      this.textEditorOverlay?.commitAndClose(true);
      this.unloadingSession = session;
      this.finishInputForBackground();
      const draftAtUnload = this.preservedUncommittedDraft;
      const hasUncommittedDraft = draftAtUnload !== null;
      const draftRevAtUnload = this.draftRevisionCounter;
      const committedDraftRevAtUnload = this.committedDraftRevision;
      const unloadRecoveryDraft = this.buildRecoveryDraft();
      const unloadDirty = this.dirty || hasUncommittedDraft;
      this.diagnostics.logEvent("lifecycle", "board-close", `dirty=${unloadDirty ? 1 : 0}`);
      const editRevisionAtUnload = this.syncController.revision;
      const { snapshot: detachedSnapshot, draftApplied: detachedDraftApplied } = this.applyDraftToBoardSnapshotWithStatus(this.data, draftAtUnload);
      const detachedRaw = serializeBoard(detachedSnapshot);
      const recoveryKey = `${this.recoveryOwnerId}:${session.id}`;
      // M7-03: pre-allocate one snapshot/mirror identity shared between coordinator and unchanged fallback capture.
      const unloadSnapshotId = makeId("rec");
      if (unloadDirty && this.plugin.recoveryCoordinator) {
        void this.plugin.recoveryCoordinator.captureImmediate({
          writerId: this.recoveryOwnerId,
          sessionId: String(session.id),
          sourcePath: file.path,
          documentId: detachedSnapshot.revision.documentId,
          baseRevisionId: detachedSnapshot.revision.revisionId,
          editRevision: editRevisionAtUnload,
          sourceSchemaVersion: this.syncController.sourceSchemaVersion,
          reason: "unload",
          raw: detachedRaw,
          assetPaths: extractSnapshotAssetPaths(detachedSnapshot),
          draft: unloadRecoveryDraft
        }, 0, undefined, unloadSnapshotId);
      }
      try {
        await this.saveFlights.wait(session);
        if (this.boardSession.isCurrent(session)) {
          await this.saveNow();
          if (this.boardSession.isCurrent(session) && (this.dirty || this.preservedUncommittedDraft !== null)) {
            const finalDraft = this.preservedUncommittedDraft;
            const { snapshot: finalSnapshot, draftApplied: finalDraftApplied } = this.applyDraftToBoardSnapshotWithStatus(this.data, finalDraft);
            const activePendingDraft = finalDraft && !finalDraftApplied
              ? (this.buildRecoveryDraft() ?? {
                  elementId: finalDraft.elementId,
                  elementType: finalDraft.elementType,
                  text: finalDraft.text,
                  composing: false,
                  draftRevision: this.draftRevisionCounter
                })
              : undefined;
            const baseCapture = {
              file,
              session,
              snapshot: finalSnapshot,
              editRevision: this.syncController.revision,
              committedDraftRevision: finalDraftApplied ? this.draftRevisionCounter : this.committedDraftRevision
            };
            await this.syncController.createRecoveryCopy(
              t("save.closeBackupLabel"),
              activePendingDraft
                ? { ...baseCapture, hasPendingDraft: true, pendingDraft: activePendingDraft }
                : { ...baseCapture, hasPendingDraft: false }
            );
            if (!finalDraft || finalDraftApplied) {
              if (finalDraftApplied) this.committedDraftRevision = this.draftRevisionCounter;
              this.preservedUncommittedDraft = null;
            }
          }
        }
        if (!this.boardSession.isCurrent(session) && unloadDirty) {
          const alreadySaved = !hasUncommittedDraft && this.syncController.lastSavedRevisionForSession(session.id) >= editRevisionAtUnload;
          if (!alreadySaved) {
            const detachedPendingDraft = draftAtUnload && !detachedDraftApplied
              ? (unloadRecoveryDraft ?? {
                  elementId: draftAtUnload.elementId,
                  elementType: draftAtUnload.elementType,
                  text: draftAtUnload.text,
                  composing: false,
                  draftRevision: draftRevAtUnload
                })
              : undefined;
            const baseDetached = {
              file,
              session,
              snapshot: detachedSnapshot,
              editRevision: editRevisionAtUnload,
              committedDraftRevision: detachedDraftApplied ? draftRevAtUnload : committedDraftRevAtUnload
            };
            await this.syncController.createRecoveryCopy(
              t("save.closeBackupLabel"),
              detachedPendingDraft
                ? { ...baseDetached, hasPendingDraft: true, pendingDraft: detachedPendingDraft }
                : { ...baseDetached, hasPendingDraft: false }
            );
          }
        }
      } catch (error) {
        let capturedEmergency = false;
        if (this.boardSession.isCurrent(session)) {
          const { snapshot: recoverySnap, draftApplied } = this.applyDraftToBoardSnapshotWithStatus(this.data, this.preservedUncommittedDraft);
          const recoveryRaw = serializeBoard(recoverySnap);
          const recoveryDraft = draftApplied ? undefined : (this.buildRecoveryDraft() ?? unloadRecoveryDraft);
          const sameDraft =
            recoveryDraft?.elementId === unloadRecoveryDraft?.elementId &&
            recoveryDraft?.text === unloadRecoveryDraft?.text &&
            recoveryDraft?.draftRevision === unloadRecoveryDraft?.draftRevision;
          const matchesFrozenUnload =
            recoveryRaw === detachedRaw &&
            this.syncController.revision === editRevisionAtUnload &&
            sameDraft;
          capturedEmergency = this.plugin.unsavedRecovery.capture(recoveryKey, file.path, recoveryRaw, {
            draft: recoveryDraft,
            editRevision: this.syncController.revision,
            ...(matchesFrozenUnload ? { mirrorId: unloadSnapshotId } : {})
          });
        } else {
          capturedEmergency = this.plugin.unsavedRecovery.capture(recoveryKey, file.path, detachedRaw, {
            draft: detachedDraftApplied ? undefined : unloadRecoveryDraft,
            editRevision: editRevisionAtUnload,
            mirrorId: unloadSnapshotId
          });
        }
        if (!capturedEmergency) {
          console.warn("Infinite Board: unload emergency capture skipped because a newer snapshot already exists", file.path);
        }
        if (this.unloadingSession === session) this.unloadingSession = null;
        if (this.boardSession.isCurrent(session)) {
          this.setSaveState("error", t("save.closeBackupFailed"));
        }
        new Notice(t("save.closeUnsavedNotice"), 15000);
        if (this.boardSession.isCurrent(session)) throw error;
      }
    }
    const shouldTeardownView = session ? this.boardSession.isCurrent(session) : (this.file === file || !this.file);
    if (!shouldTeardownView) {
      this.boardSession.end(session);
      if (this.unloadingSession === session) this.unloadingSession = null;
      return;
    }
    this.uiEvents.unload();
    this.toolbarUi?.dispose();
    this.toolbarUi = null;
    this.brushPanelView?.dispose();
    this.brushPanelView = null;
    this.boardMenuView?.dispose();
    this.boardMenuView = null;
    this.paperMenuView?.dispose();
    this.paperMenuView = null;
    this.insertMenuView?.dispose();
    this.insertMenuView = null;
    this.textEditorOverlay?.dispose();
    this.textEditorOverlay = null;
    this.preservedUncommittedDraft = null;
    this.hasPersistentContentDirty = false;
    this.persistentContentRevision = 0;
    this.lastDirtyReason = "none";
    this.pendingPostInputRecovery = false;
    this.draftRevisionCounter = 0;
    this.committedDraftRevision = 0;
    this.notePreviews.clear();
    this.minimapView?.dispose();
    this.minimapView = null;
    this.syncController.clearTimers();
    this.syncController.boardTitleEl = null;
    this.syncController.damagedRawContent = null;
    this.diagnostics.clearTimer();
    this.holdShapeScheduler.clear();
    this.viewport.reset(false);
    this.iosViewportResync.dispose();
    this.selectionActions.resetSession();
    this.orthoCache = null;
    this.elementLookupCache = null;
    this.deferredStaticStrokes.length = 0;
    window.clearTimeout(this.imageRefreshTimer);
    this.imageRefreshTimer = 0;
    if (this.orientationResizeTimer) {
      window.clearTimeout(this.orientationResizeTimer);
      this.orientationResizeTimer = 0;
    }
    this.pendingImageRefresh = false;
    this.shapeBarView?.setConnectModeActive(false);
    this.shapeBarView?.dispose();
    this.shapeBarView = null;
    this.quickAddView?.dispose();
    this.quickAddView = null;
    this.phoneAnnotateBarView?.dispose();
    this.phoneAnnotateBarView = null;
    if (this.phoneZoomToastTimer) {
      window.clearTimeout(this.phoneZoomToastTimer);
      this.phoneZoomToastTimer = 0;
    }
    this.contentEl?.classList.remove("is-connect-mode");
    this.resizeObserver?.disconnect();
    if (this.frame) window.cancelAnimationFrame(this.frame);
    if (this.presentationFrame) window.cancelAnimationFrame(this.presentationFrame);
    this.frame = this.presentationFrame = 0;
    this.strokePathCache.clear();
    this.liveBounds.clear();
    this.activeStrokeCache.clear();
    this.touchPointers.clear();
    this.sceneRenderer.release();
    this.boardAssets.release();
    this.cancelCanvasLongPress();
    this.releaseCanvasPasteProxy();
    this.clearHeaderActions();
    this.toolControllers.reset();
    try {
      await super.onUnloadFile(file);
    } finally {
      this.boardSession.end(session);
      if (this.unloadingSession === session) this.unloadingSession = null;
    }
  }

  private buildUi(): void {
    const refs = buildBoardUi({
      contentEl: this.contentEl,
      uiEvents: this.uiEvents,
      settings: this.plugin.settings,
      getTool: () => this.tool,
      getZoom: () => this.data.camera.zoom,
      getDisplayTitle: () => this.getDisplayText(),
      isEditingAllowed: () => this.editingAllowed,
      isPenActive: () => this.penPointer !== null,
      isPhoneFingerActive: () => this.phoneFingerDrawingPointer !== null,
      isPhoneAnnotateMode: () => this.phoneAnnotateMode,
      setPhoneAnnotateMode: (active) => this.setPhoneAnnotateMode(active),
      handlePhoneReaderTap: (screen, isDoubleTap) => this.handlePhoneReaderTap(screen, isDoubleTap),
      getTouchPointers: () => this.touchPointers,
      getDrawingPointer: () => this.drawingPointer,
      hasCanvasPasteProxy: () => Boolean(this.canvasPasteProxy),
      isCanvasPasteMenuHidden: () => this.canvasPasteMenu.hidden,
      hasInputFrame: () => Boolean(this.inputFrame),
      usesCanvasPointerInput: () => this.usesCanvasPointerInput(),
      isCanSave: () => this.canSave,
      isDirty: () => this.dirty,
      clearHeaderActions: () => this.clearHeaderActions(),
      addHeaderAction: (icon, label, action, actionKey) => this.addHeaderAction(icon, label, action, actionKey),
      disposePreviousUi: () => {
        this.toolbarUi?.dispose();
        this.brushPanelView?.dispose();
        this.boardMenuView?.dispose();
        this.paperMenuView?.dispose();
        this.insertMenuView?.dispose();
        this.textEditorOverlay?.dispose();
        this.iosViewportResync.dispose();
        this.minimapView?.dispose();
        this.shapeBarView?.dispose();
        this.quickAddView?.dispose();
        this.phoneAnnotateBarView?.dispose();
        if (this.phoneZoomToastTimer) {
          window.clearTimeout(this.phoneZoomToastTimer);
          this.phoneZoomToastTimer = 0;
        }
      },
      toggleBoardMenu: () => this.toggleBoardMenu(),
      hideBoardMenu: () => this.hideBoardMenu(),
      togglePaperMenu: () => this.togglePaperMenu(),
      hidePaperMenu: () => this.hidePaperMenu(),
      toggleInsertMenu: () => this.toggleInsertMenu(),
      hideInsertMenu: () => this.hideInsertMenu(),
      toggleShapeBar: () => this.toggleShapeBar(),
      hideShapeBar: () => this.hideShapeBar(),
      toggleShapeBarCollapsed: () => this.toggleShapeBarCollapsed(),
      cycleShapeBarDock: () => this.cycleShapeBarDock(),
      setShapeBarDock: (dock) => this.setShapeBarDock(dock),
      setShapeBarOffsetY: (ratio) => this.setShapeBarOffsetY(ratio),
      toggleConnectMode: () => this.toggleConnectMode(),
      insertText: (variant) => { this.selectionActions.insertTextBox(variant, true); },
      openNotePicker: () => this.openNotePicker(),
      insertShape: (kind) => { this.selectionActions.insertShape(kind); },
      isTextEditing: () => Boolean(this.textEditorOverlay?.isActive()),
      commitTextEditor: (clearSelection) => this.commitTextEditor(clearSelection),
      onCanvasDoubleClick: (event) => this.onCanvasDoubleClick(event),
      handleTabletFingerTap: (screen, isDoubleTap) => {
        if (isDoubleTap) this.selectionActions.handleDoubleTapAt(screen);
        else this.selectionActions.handleSingleTapAt(screen);
      },
      handleHandDoubleTap: (screen) => { this.selectionActions.handleDoubleTapAt(screen); },
      fitContent: () => this.viewport.fitContent(),
      openImagePicker: () => this.openImagePicker(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      setTool: (tool, persist) => this.setTool(tool, persist),
      toggleBrushPanel: (colorOnly) => this.toggleBrushPanel(colorOnly),
      setBrushPanelColorOnly: (val) => { this.brushPanelColorOnly = val; },
      renderBrushPanel: () => this.renderBrushPanel(),
      applyToolbarColor: (color, source) => this.applyToolbarColor(color, source),
      colorSource: (tool, color) => this.colorSource(tool, color),
      setMoreColor: (tool) => { this.colorSources.set(tool, "more"); },
      applyBrushPreset: (preset) => this.applyBrushPreset(preset),
      toggleMinimap: () => this.toggleMinimap(),
      updateToolButtons: () => this.updateToolButtons(),
      saveSettings: () => { void this.plugin.saveSettings(); },
      refreshOpenViews: () => this.plugin.refreshOpenViews(),
      scheduleRender: () => this.scheduleRender(),
      createNewBoard: () => { void this.plugin.createBoard?.(this.file?.parent?.path); },
      openExportModal: () => this.openExportModal(),
      inspectAndRecoverImages: () => this.inspectAndRecoverImages(),
      createCompleteBackup: () => this.createCompleteBackup(),
      openDiagnostics: () => this.openDiagnostics(),
      setUiScale: (scale) => this.setUiScale(scale),
      setLanguage: (language) => this.setLanguage(language),
      openWelcomeGuide: () => this.plugin.openWelcomeGuide(),
      zoomByStep: (factor) => this.viewport.zoomByStep(factor),
      handleSaveStatusClick: () => this.syncController.handleSaveStatusClick(),
      openSaveRecovery: () => this.syncController.openSaveRecovery(),
      buildDiagnosticsPanel: () => this.buildDiagnosticsPanel(),
      buildSelectionToolbar: () => this.buildSelectionToolbar(),
      buildCanvasPasteMenu: () => this.buildCanvasPasteMenu(),
      registerHostScribbleGuard: () => this.registerHostScribbleGuard(),
      createDrawingCanvas: () => this.createDrawingCanvas(),
      importImages: (files) => this.importImages(files),
      hideCanvasPasteMenu: () => this.hideCanvasPasteMenu(),
      releaseCanvasPasteProxy: () => this.releaseCanvasPasteProxy(),
      beginCanvasLongPress: (event) => this.beginCanvasLongPress(event),
      updateCanvasLongPress: (event) => this.updateCanvasLongPress(event),
      cancelCanvasLongPress: (pid) => this.cancelCanvasLongPress(pid),
      finishCanvasLongPress: (event) => this.finishCanvasLongPress(event),
      handleContextMenu: (event) => this.pasteController.handleContextMenu(event),
      onPhoneFingerPointer: (event) => this.phoneFingerController.onPointer(event),
      cancelPhoneFingerInput: () => this.phoneFingerController.cancel(),
      updateTouchGesture: () => this.updateTouchGesture(),
      resetTouchGesture: () => this.resetTouchGesture(),
      clearEraserPreview: () => { this.eraserPreview = null; },
      onCanvasPointerDown: (event) => this.onCanvasPointerDown(event),
      onCanvasPointerMove: (event) => this.onCanvasPointerMove(event),
      onCanvasPointerUp: (event, kind) => this.onCanvasPointerUp(event, kind),
      onLostPointerCapture: (event) => this.onLostPointerCapture(event),
      onInputSettled: () => this.flushDeferredAfterInput(),
      onWheel: (event) => this.viewport.onWheel(event),
      registerInputDocumentDropTarget: (target) => this.registerInputDocumentDropTarget(target),
      registerImageDropTarget: (target) => this.registerImageDropTarget(target),
      onKeyDown: (event) => this.onKeyDown(event),
      onPaste: (event) => this.pasteController.onPaste(event),
      registerInputWindowEvents: () => this.registerInputWindowEvents(),
      resizeCanvas: () => this.resizeCanvas(),
      scheduleResizePersistenceReady: () => this.viewport.scheduleResizePersistenceReady(),
      setSaveState: (state) => this.setSaveState(state),
      updateDiagnostics: () => this.updateDiagnostics()
    });
    this.toolbarUi = refs.toolbarUi;
    this.toolbar = refs.toolbar;
    this.palette = refs.palette;
    this.phoneTitleEl = refs.phoneTitleEl;
    this.phoneReaderDockEl = refs.phoneReaderDockEl;
    this.phoneZoomToastEl = refs.phoneZoomToastEl;
    this.phoneAnnotateBarEl = refs.phoneAnnotateBarEl;
    this.phoneAnnotateBarView = refs.phoneAnnotateBarView;
    this.viewport.attachZoomPill(refs.zoomPillEl, refs.zoomLabelEl);
    this.minimapView = new BoardMinimapView(refs.minimapEl, {
      getData: () => this.data,
      getPaper: () => Platform.isPhone
        ? { ...this.plugin.settings.paper, pattern: "plain", followObsidianTheme: true, tone: "pure", darkTone: "dark" }
        : this.plugin.settings.paper,
      getCanvasSize: () => ({ width: this.canvas?.clientWidth ?? 0, height: this.canvas?.clientHeight ?? 0 }),
      getBookmarks: () => this.plugin.settings.boardBookmarks[this.data.revision.documentId] ?? [],
      setBookmarks: (next) => {
        const docId = this.data.revision.documentId;
        if (!docId) return;
        if (next.length > 0) this.plugin.settings.boardBookmarks[docId] = next;
        else delete this.plugin.settings.boardBookmarks[docId];
      },
      saveSettings: () => { void this.plugin.saveSettings(); },
      jumpToCamera: (camera) => {
        this.data.camera = camera;
        this.invalidateSceneCache();
        this.scheduleRender();
        if (this.canPersistCameraChange()) {
          this.markCameraDirty();
        }
      },
      panCameraCenterTo: (worldX, worldY) => {
        if (!this.canvas) return;
        this.data.camera.x = this.canvas.clientWidth / 2 - worldX * this.data.camera.zoom;
        this.data.camera.y = this.canvas.clientHeight / 2 - worldY * this.data.camera.zoom;
        this.viewport.markCameraInteracting();
        this.scheduleRender();
        if (this.canPersistCameraChange()) {
          this.markCameraDirty();
        }
      }
    });
    this.minimapView.build(this.uiEvents, () => this.minimapView?.hide());
    this.minimapView.attachToggleButton(refs.minimapToggleBtn);
    this.syncController.statusEl = refs.statusEl;
    this.diagnosticsEl = refs.diagnosticsEl;
    this.buildDiagnosticsPanel();
    this.brushPanel = refs.brushPanel;
    this.brushPanelView = refs.brushPanelView;
    this.boardMenuEl = refs.boardMenuEl;
    this.boardMenuView = refs.boardMenuView;
    this.paperMenuEl = refs.paperMenuEl;
    this.paperMenuView = refs.paperMenuView;
    this.insertMenuEl = refs.insertMenuEl;
    this.insertMenuView = refs.insertMenuView;
    this.shapeBarEl = refs.shapeBarEl;
    this.shapeBarView = refs.shapeBarView;
    this.shapeBarView.setDock(this.plugin.settings.shapeBarDock);
    this.shapeBarView.setCollapsed(this.shapeBarCollapsed);
    this.shapeBarView.setOffsetY(this.plugin.settings.shapeBarOffsetY ?? 0.5);
    this.quickAddView = new QuickAddHandlesView(this.contentEl, {
      getCamera: () => this.data.camera,
      getTargetBounds: () => this.quickAddTargetBounds(),
      isCameraInteracting: () => this.viewport.cameraInteracting,
      quickAdd: (direction) => { this.selectionActions.quickAddConnectedNode(direction); }
    });
    this.quickAddView.build();
    this.uiEvents.registerDomEvent(window, "keydown", (event) => {
      if (event.key === "Shift") this.shiftKeyPressed = true;
    });
    this.uiEvents.registerDomEvent(window, "keyup", (event) => {
      if (event.key === "Shift") this.shiftKeyPressed = false;
    });
    this.uiEvents.registerDomEvent(window, "blur", () => { this.shiftKeyPressed = false; });
    this.textEditorOverlay = new TextEditorOverlay(this.contentEl, {
      onCommit: (id, nextText) => this.handleTextEditorCommit(id, nextText),
      onRejectedDraft: (draft) => {
        this.preservedUncommittedDraft = draft;
      },
      onDraftInput: () => {
        this.draftRevisionCounter += 1;
        this.scheduleDraftRecoveryCheckpoint();
      },
      onCancel: () => {
        this.clearPendingDraftRecoveryCheckpoint();
        this.invalidateSceneCache();
        this.scheduleRender();
        this.iosViewportResync.schedulePostEditResync();
      },
      onChange: () => {
        this.invalidateSceneCache();
        this.scheduleRender();
      }
    });
    this.buildSelectionToolbar();
    this.imageInput = refs.imageInput;
    this.buildCanvasPasteMenu();
    this.canvas = refs.canvas;
    this.context = refs.context;
    this.registerInputWindowEvents();
    this.resizeObserver = refs.resizeObserver;
    this.syncCanvasSurfaceTheme();
    this.setTool(this.tool, false);
    this.resizeCanvas();
    this.viewport.scheduleResizePersistenceReady();
    this.setSaveState(this.canSave ? (this.dirty ? "unsaved" : "saved") : "error");
    this.updateDiagnostics();
    this.syncHeaderActionStates();
    if (Platform.isPhone) {
      this.phoneAnnotateMode = false;
      this.contentEl.toggleClass("is-phone-reader", true);
      this.contentEl.toggleClass("is-phone-annotate", false);
      if (this.phoneTitleEl) this.phoneTitleEl.textContent = this.getDisplayText();
      if (this.phoneAnnotateBarEl) this.phoneAnnotateBarEl.hidden = true;
      this.setTool("hand", false);
    }
  }

  private inputHostCallbacks(): InputHostSetupCallbacks {
    return {
      app: this.app,
      pluginId: this.plugin.manifest.id,
      contentEl: this.contentEl,
      uiEvents: this.uiEvents,
      useIosTouchEvents: this.useIosTouchEvents,
      inputToolMetrics: this.inputToolMetrics,
      getCanvas: () => this.canvas,
      getPasteProxy: () => this.canvasPasteProxy,
      getTool: () => this.tool,
      isEditingAllowed: () => this.editingAllowed,
      isTextEditing: () => Boolean(this.textEditorOverlay?.isActive()),
      commitTextEditor: (clearSelection) => this.commitTextEditor(clearSelection),
      onViewportGeometryChanged: () => this.iosViewportResync.onVisualViewportChange(),
      usesCanvasPointerInput: () => this.usesCanvasPointerInput(),
      isCanvasInputEvent: (event) => this.isCanvasInputEvent(event),
      pointInsideView: (x, y) => this.pointInsideView(x, y),
      hasDrawingPointer: () => this.drawingPointer !== null,
      getActiveInputSource: () => this.activeInputSource,
      recordInputDocumentScroll: () => { this.diagnostics.inputDocumentScrolls += 1; },
      recordHostDocumentScroll: () => { this.diagnostics.hostDocumentScrolls += 1; },
      recordHostDocumentPenStart: () => { this.diagnostics.hostDocumentPenStarts += 1; },
      recordScribbleTouchCancel: () => { this.diagnostics.scribbleTouchCancels += 1; },
      recordStylusTouchFallbackStart: () => { this.diagnostics.stylusTouchFallbackStarts += 1; },
      pointerDetails: (event) => this.pointerDetails(event),
      traceInput: (event, details) => this.traceInput(event, details),
      onPointerDown: (event) => this.onPointerDown(event),
      onPointerMove: (event) => this.onPointerMove(event),
      onPointerUp: (event, kind) => this.onPointerUp(event, kind),
      onTouchStart: (event, fallback) => {
        if (fallback) this.cancelCanvasLongPress();
        this.onTouchStart(event, fallback);
      },
      onTouchMove: (event, fallback) => {
        this.onTouchMove(event, fallback);
        if (this.currentStroke && this.activeInputSource === "touch") this.observeHoldToShape(this.currentStroke);
      },
      onTouchEnd: (event, kind, fallback) => this.onTouchEnd(event, kind, fallback),
      onStylusTouchMove: (x, y) => this.pasteController.updateLongPressPoint(x, y),
      onStylusTouchEnd: () => this.cancelCanvasLongPress(),
      onInputSettled: () => this.flushDeferredAfterInput(),
      onInputFrameCreated: (frame) => { this.inputFrame = frame; }
    };
  }

  private createDrawingCanvas(): HTMLCanvasElement {
    return createIsolatedDrawingCanvas(
      this.app,
      this.contentEl,
      this.plugin.manifest.id,
      this.useIosTouchEvents,
      (frame) => { this.inputFrame = frame; }
    );
  }

  private registerInputWindowEvents(): void { registerInputWindowEvents(this.inputHostCallbacks()); }
  private registerHostScribbleGuard(): void { registerHostScribbleAndPenButtons(this.inputHostCallbacks()); }

  private pointInsideView(clientX: number, clientY: number): boolean {
    const rect = this.contentEl.getBoundingClientRect();
    return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  }

  private activeColorConfig(): BrushConfig | PluginSettings["laser"] | null {
    if (this.tool === "laser") return this.plugin.settings.laser;
    return isColorTool(this.tool) ? this.plugin.settings.brushes[this.tool] : null;
  }

  private colorSource(tool: BrushKind | "laser", color: string): ColorSource {
    const current = this.colorSources.get(tool);
    if (current) return current;
    const inferred = inferredColorSource(color);
    this.colorSources.set(tool, inferred);
    return inferred;
  }

  private applyToolbarColor(color: string, source: ColorSource): void {
    const config = this.activeColorConfig();
    if (!config || !isColorTool(this.tool)) return;
    config.color = color;
    this.colorSources.set(this.tool, source);
    if (source === "preset" && this.brushPanel && !this.brushPanel.hidden && this.brushPanelColorOnly) {
      this.brushPanel.hidden = true;
      this.brushPanelColorOnly = false;
      this.brushPanelView?.dispose();
    } else if (this.brushPanel && !this.brushPanel.hidden) {
      this.renderBrushPanel();
    }
    this.updateToolButtons();
    void this.plugin.saveSettings();
    this.scheduleRender();
  }

  private setLanguage(language: LanguageSetting): void {
    if (this.plugin.setLanguage) {
      void this.plugin.setLanguage(language);
      return;
    }
    this.plugin.settings.language = language;
    setActiveLanguage(language);
    if (this.plugin.refreshOpenViewsLanguage) this.plugin.refreshOpenViewsLanguage();
    else this.refreshLanguage();
    void this.plugin.saveSettings();
  }

  refreshLanguage(): void {
    const headerKeys: Record<string, string> = {
      settings: t("header.settings"),
      paper: t("header.paper"),
      shapes: t("header.shapes"),
      insert: t("header.insert"),
      redo: t("header.redo"),
      undo: t("header.undo"),
      annotate: t("phone.annotate")
    };
    for (const button of this.headerActionEls) {
      const key = button.dataset.actionKey ?? "";
      const label = headerKeys[key];
      if (!label) continue;
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    }
    this.toolbarUi?.refreshLabels();
    if (this.viewport.zoomPillEl) {
      this.viewport.zoomPillEl.setAttribute("aria-label", t("zoom.groupAria"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-out")?.setAttribute("aria-label", t("zoom.out"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-out")?.setAttribute("title", t("zoom.out"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-in")?.setAttribute("aria-label", t("zoom.in"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-in")?.setAttribute("title", t("zoom.in"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-value")?.setAttribute("aria-label", t("zoom.valueAria"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-value")?.setAttribute("title", t("zoom.valueTooltip"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-fit")?.setAttribute("aria-label", t("zoom.fit"));
      this.viewport.zoomPillEl.querySelector(".infinite-board-zoom-fit")?.setAttribute("title", t("zoom.fitTooltip"));
    }
    const minimapToggle = this.contentEl?.querySelector(".infinite-board-minimap-toggle");
    if (minimapToggle) {
      minimapToggle.setAttribute("aria-label", t("minimap.toggleAria"));
      minimapToggle.setAttribute("title", t("minimap.toggleTitle"));
    }
    if (this.phoneReaderDockEl) {
      this.phoneReaderDockEl.setAttribute("aria-label", t("phone.readerDockAria"));
      const phoneFit = this.phoneReaderDockEl.querySelector("[data-phone-fit]");
      phoneFit?.setAttribute("aria-label", t("zoom.fit"));
      phoneFit?.setAttribute("title", t("zoom.fitTooltip"));
    }
    if (this.phoneTitleEl) this.phoneTitleEl.textContent = this.getDisplayText();
    this.phoneAnnotateBarView?.refreshLabels();
    this.minimapView?.refreshLanguage();
    this.pasteController.refreshLabels();
    this.quickAddView?.refreshLabels();
    this.shapeBarView?.render();
    if (this.boardMenuEl && !this.boardMenuEl.hidden) this.boardMenuView?.render();
    else this.boardMenuEl?.setAttribute("aria-label", t("boardMenu.title"));
    if (this.paperMenuEl && !this.paperMenuEl.hidden) this.paperMenuView?.render();
    else this.paperMenuEl?.setAttribute("aria-label", t("paper.title"));
    if (this.insertMenuEl && !this.insertMenuEl.hidden) this.insertMenuView?.render();
    else this.insertMenuEl?.setAttribute("aria-label", t("insert.title"));
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    if (this.diagnosticsEl) {
      this.diagnostics.panel?.build(this.uiEvents);
      if (!this.diagnosticsEl.hidden) this.diagnostics.panel?.update();
    }
    this.selectionToolbarView.rebuild(this.contentEl, this.uiEvents);
    this.syncController.setSaveState(this.syncController.visibleSaveState);
    if (this.syncController.boardTitleEl) {
      this.syncController.boardTitleEl.setAttribute("aria-label", t("save.renameAria"));
      this.syncController.boardTitleEl.setAttribute("title", t("save.renameTitle"));
    }
    this.syncHeaderActionStates();
    this.scheduleRender();
  }

  private addHeaderAction(icon: Parameters<FileView["addAction"]>[0], label: string, action: (event: MouseEvent) => void, actionKey?: string): void {
    const button = this.addAction(icon, label, action);
    button.addClass("infinite-board-header-action");
    if (actionKey) button.dataset.actionKey = actionKey;
    this.headerActionEls.push(button);
  }

  private clearHeaderActions(): void {
    for (const button of this.headerActionEls) button.remove();
    this.headerActionEls.length = 0;
  }

  private buildSelectionToolbar(): void { this.selectionToolbarView.build(this.contentEl, this.uiEvents); }
  private buildCanvasPasteMenu(): void { this.pasteController.build(this.uiEvents); }
  private beginCanvasLongPress(event: PointerEvent): void { this.pasteController.beginLongPress(event); }
  private updateCanvasLongPress(event: PointerEvent): void { this.pasteController.updateLongPress(event); }
  private cancelCanvasLongPress(pointerId?: number): void { this.pasteController.cancelLongPress(pointerId); }
  private finishCanvasLongPress(event: PointerEvent): void { this.pasteController.finishLongPress(event); }
  requestCanvasSystemPaste(clientX: number, clientY: number): void { this.pasteController.requestSystemPaste(clientX, clientY); }
  private releaseCanvasPasteProxy(): void { this.pasteController.releaseProxy(); }
  showCanvasPasteMenuAt(point: ScreenPoint): void { this.pasteController.showMenuAt(point); }
  showNativePasteTarget(): void { this.pasteController.showNativeTarget(); }
  private hideCanvasPasteMenu(): void { this.pasteController.hide(); }

  private hasActiveMovedStroke(): boolean {
    const stroke = this.currentStroke;
    if (!stroke || stroke.points.length <= 1) return false;
    return this.liveBounds.moved(stroke.points, 8 / Math.max(0.1, this.data.camera.zoom));
  }

  private cancelStationaryStylusInputForPaste(): void {
    const stroke = this.currentStroke;
    if (stroke) {
      const idx = this.data.elements.findIndex((el) => el.id === stroke.id);
      if (idx >= 0) this.data.elements.splice(idx, 1);
      this.spatialIndex.remove(stroke.id);
      this.strokePathCache.delete(stroke.id);
      this.activeStrokeCache.invalidate(stroke.id);
      this.holdShapeScheduler.clear();
      this.currentStroke = null;
      this.activeInputPersistent = false;
      this.activeDiagnosticTool = null;
      this.invalidateSceneCache();
      this.scheduleRender();
    }
    if (this.selection.activePointerId !== null) {
      this.cancelSelection();
    }
    this.drawingPointer = null;
    this.penPointer = null;
    this.stylusTouchId = null;
    this.stylusPointerIds.clear();
    this.activeInputSource = null;
    this.lastTouchCenter = null;
    this.activePointerStartedAt = 0;
  }

  private setSaveState(state: SaveState, detail?: string): void {
    this.syncController.setSaveState(state, detail);
  }
  buildDiagnosticReport(): string { return this.diagnostics.buildReport(); }
  copyDiagnosticReport(openIssue = false): Promise<void> { return this.diagnostics.copyReport(openIssue); }
  private toggleDiagnostics(): void { this.diagnostics.toggle(this.diagnosticsEl); }
  private openDiagnostics(): void {
    if (!this.diagnosticsEl) return;
    this.diagnostics.setVisible(this.diagnosticsEl, true);
  }
  private setUiScale(scale: UiScale): void {
    this.plugin.settings.uiScale = scale;
    this.contentEl?.toggleClass("is-ui-compact", scale === "compact");
    this.contentEl?.toggleClass("is-ui-standard", scale === "standard");
    void this.plugin.saveSettings();
    this.diagnostics.logEvent("ui", "ui-scale-change", scale);
    this.shapeBarView?.syncPosition();
    this.scheduleRender();
  }
  private scheduleDiagnostics(): void { this.diagnostics.scheduleUpdate(); }
  private buildDiagnosticsPanel(): void { this.diagnostics.buildPanel(this.diagnosticsEl, this.uiEvents); }
  private updateDiagnostics(): void { this.diagnostics.update(); }
  private traceInput(event: string, details: string): void {
    this.diagnostics.traceInput(event, details);
    if (
      event === "input-finished"
      && details.includes("savedLater=0")
      && this.dirty
      && this.canSave
      && !this.conflictDetected
      && !this.syncController.isSaving
      && !this.unloadingSession
    ) {
      this.scheduleSave(this.useIosTouchEvents ? 3000 : 900);
    }
  }
  private traceMove(event: string, details: string): void { this.diagnostics.traceMove(event, details); }
  private pointerDetails(event: PointerEvent): string { return this.diagnostics.pointerDetails(event); }
  private touchDetails(event: TouchEvent): string { return this.diagnostics.touchDetails(event); }
  private traceNumber(value: number | undefined, digits: number): string { return this.diagnostics.traceNumber(value, digits); }
  private recordPointerEvent(kind: string, event: PointerEvent): void { this.diagnostics.recordPointerEvent(kind, event); }
  private recordInput(event: PointerEvent, sampleCount = 1, inputType?: string): void { this.diagnostics.recordInput(event, sampleCount, inputType); }
  private updateTouchSampleRate(touch: Touch, timeStamp: number): void { this.diagnostics.updateTouchSampleRate(touch, timeStamp); }

  private nativeStylusTouchEnabled(): boolean {
    return usesNativeStylusTouch(this.useIosTouchEvents, this.iosInputMode);
  }

  private usesCanvasPointerInput(): boolean {
    return !this.useIosTouchEvents || usesCanvasPointerCapture(this.useIosTouchEvents, this.iosInputMode);
  }

  private toggleIosInputMode(): void {
    if (!this.useIosTouchEvents) return;
    this.finishActiveInput(this.activeInputPersistent);
    this.iosInputMode = this.iosInputMode === "pointer-capture" ? "native-touch" : "pointer-capture";
    this.traceInput("input-mode", this.iosInputMode);
    this.updateDiagnostics();
    new Notice(t("diag.inputSwitched", { mode: this.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : t("diag.channelNativeTouch") }), 3000);
  }

  private isCanvasInputEvent(event: Event): boolean {
    if (!this.canvas?.isConnected) return false;
    return event.composedPath().includes(this.canvas);
  }

  private setTool(tool: Tool, persist = true): void {
    const previousTool = this.tool;
    if (previousTool !== tool) this.cancelCanvasLongPress();
    const transition = planToolTransition(previousTool, tool, this.drawingPointer !== null, this.activeInputPersistent);
    if (transition.finishActiveInput) {
      if (transition.cancelActiveSelection) this.cancelSelection();
      this.finishActiveInput(transition.persistFinishedInput);
    }
    if (transition.clearSelection) {
      this.textEditorOverlay?.commitAndClose();
      if (this.selection.selectedIds.size > 0 || this.selection.activePointerId !== null) {
        this.cancelSelection();
        this.selection.clear();
      }
    }
    if (transition.clearEraserPreview) this.eraserPreview = null;
    this.tool = tool;
    if (previousTool !== tool) {
      this.diagnostics.logEvent("tool", "tool-switch", `${previousTool}->${tool}`);
      this.brushPanelColorOnly = false;
      if (this.brushPanel) this.brushPanel.hidden = true;
      this.brushPanelView?.dispose();
    }
    this.toolControllers.activate(tool);
    this.updateToolButtons();
    if (this.canvas) this.canvas.dataset.tool = tool;
    if (persist) {
      this.plugin.settings.activeTool = tool;
      void this.plugin.saveSettings();
    }
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    if (previousTool !== tool || transition.clearSelection || transition.clearEraserPreview || transition.finishActiveInput) {
      this.scheduleRender();
    }
  }

  private effectiveDarkCanvas(): boolean {
    return Platform.isPhone ? isObsidianDarkTheme() : isDarkPaper(this.plugin.settings.paper);
  }

  private effectiveCanvasBackground(): string {
    if (!Platform.isPhone) return paperBackgroundColor(this.plugin.settings.paper);
    const target = this.contentEl ?? resolveDocument()?.body ?? null;
    const cssBg = target ? getComputedStyle(target).getPropertyValue("--background-primary").trim() : "";
    if (cssBg) return cssBg;
    return isObsidianDarkTheme() ? "#1e1e1e" : "#ffffff";
  }

  private updateToolButtons(): void {
    const darkCanvas = this.effectiveDarkCanvas();
    this.toolbar.querySelectorAll<HTMLElement>("[data-tool]").forEach((element) => {
      const buttonTool = element.dataset.tool as Tool;
      const active = buttonTool === this.tool;
      element.toggleClass("is-active", active);
      element.setAttribute("aria-pressed", active ? "true" : "false");
      if (isColorTool(buttonTool)) {
        const config = buttonTool === "laser" ? this.plugin.settings.laser : this.plugin.settings.brushes[buttonTool];
        const displayInk = darkCanvas && isNearBlackNeutral(config.color) ? "#f2f2f7" : config.color;
        element.style.setProperty("--infinite-board-ink", displayInk);
      }
    });
    const colorConfig = this.activeColorConfig();
    const source = isColorTool(this.tool) && colorConfig ? this.colorSource(this.tool, colorConfig.color) : null;
    this.palette.toggleClass("is-disabled", !colorConfig);
    this.palette.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((button) => {
      const swatchColor = button.dataset.color ?? "";
      const active = source === "preset" && swatchColor.toLowerCase() === colorConfig?.color.toLowerCase();
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.disabled = !colorConfig;
      if (darkCanvas && isNearBlackNeutral(swatchColor)) {
        button.setAttribute("data-adaptive-ink", "true");
      } else {
        button.removeAttribute("data-adaptive-ink");
      }
    });
    const more = this.palette.querySelector<HTMLButtonElement>(".infinite-board-more-colors");
    if (more) {
      const active = source === "more";
      more.toggleClass("is-active", active);
      more.setAttribute("aria-pressed", active ? "true" : "false");
      more.setAttribute("aria-expanded", !this.brushPanel.hidden && this.brushPanelColorOnly ? "true" : "false");
      more.disabled = !colorConfig;
      const customColor = colorConfig?.color ?? "#202022";
      more.style.setProperty("--infinite-board-custom-color", darkCanvas && isNearBlackNeutral(customColor) ? "#f2f2f7" : customColor);
    }
    this.phoneAnnotateBarView?.sync(this.tool, colorConfig?.color ?? null, darkCanvas);
  }

  private flashPhoneZoomToast(percent: number): void {
    if (!Platform.isPhone || !this.phoneZoomToastEl) return;
    this.phoneZoomToastEl.textContent = `${percent}%`;
    this.phoneZoomToastEl.classList.add("is-visible");
    if (this.phoneZoomToastTimer) window.clearTimeout(this.phoneZoomToastTimer);
    this.phoneZoomToastTimer = window.setTimeout(() => {
      this.phoneZoomToastTimer = 0;
      this.phoneZoomToastEl?.classList.remove("is-visible");
    }, 1100);
  }

  setPhoneAnnotateMode(active: boolean): void {
    if (!Platform.isPhone) return;
    this.phoneAnnotateMode = active;
    this.contentEl?.toggleClass("is-phone-reader", !active);
    this.contentEl?.toggleClass("is-phone-annotate", active);
    this.hideBoardMenu();
    this.hidePaperMenu();
    this.hideInsertMenu();
    this.hideShapeBar();
    if (this.brushPanel) this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    this.brushPanelView?.dispose();
    if (this.phoneZoomToastTimer) {
      window.clearTimeout(this.phoneZoomToastTimer);
      this.phoneZoomToastTimer = 0;
    }
    this.phoneZoomToastEl?.classList.remove("is-visible");
    if (active) {
      const minimapEl = this.contentEl?.querySelector<HTMLElement>(".infinite-board-minimap");
      if (minimapEl && !minimapEl.hidden) this.toggleMinimap();
    }

    if (this.phoneAnnotateBarEl) this.phoneAnnotateBarEl.hidden = !active;
    if (active) {
      this.setTool(this.phoneLastTool, false);
    } else {
      if (this.tool === "pen" || this.tool === "highlighter" || this.tool === "eraser") {
        this.phoneLastTool = this.tool;
      }
      this.commitTextEditor(true);
      this.setTool("hand", false);
      if (this.dirty && this.canSave) this.queueSave();
    }
    this.updateToolButtons();
    this.syncHeaderActionStates();
  }

  private handlePhoneReaderTap(screen: ScreenPoint, isDoubleTap: boolean): void {
    const world = this.screenToWorld(screen);
    const tol = 8 / Math.max(0.1, this.data.camera.zoom);
    for (let i = this.data.elements.length - 1; i >= 0; i -= 1) {
      const el = this.data.elements[i];
      if (el.type === "note" && hitTestElement(el, world, tol)) {
        void this.app.workspace.openLinkText(el.path, this.file?.path ?? "", false);
        return;
      }
    }
    if (!isDoubleTap) return;
    if (this.data.camera.zoom < 1.15) {
      this.viewport.zoomAt(screen, 1.6 / Math.max(0.1, this.data.camera.zoom));
      this.viewport.markCameraInteracting();
      this.viewport.updateZoomPill(true);
      this.scheduleRender();
    } else {
      this.viewport.fitContent();
    }
  }

  private toggleBoardMenu(): void {
    if (!this.boardMenuEl) return;
    if (!this.boardMenuEl.hidden) {
      this.hideBoardMenu();
      return;
    }
    this.hidePaperMenu();
    this.hideInsertMenu();
    this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    this.brushPanelView?.dispose();
    this.updateToolButtons();
    this.boardMenuEl.hidden = false;
    this.boardMenuView?.render();
    this.syncHeaderActionStates();
  }

  private hideBoardMenu(): void {
    if (!this.boardMenuEl || this.boardMenuEl.hidden) return;
    this.boardMenuEl.hidden = true;
    this.boardMenuView?.dispose();
    this.syncHeaderActionStates();
  }

  private togglePaperMenu(): void {
    if (!this.paperMenuEl) return;
    if (!this.paperMenuEl.hidden) {
      this.hidePaperMenu();
      return;
    }
    this.hideBoardMenu();
    this.hideInsertMenu();
    if (this.brushPanel) this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    this.brushPanelView?.dispose();
    if (this.phoneZoomToastTimer) {
      window.clearTimeout(this.phoneZoomToastTimer);
      this.phoneZoomToastTimer = 0;
    }
    this.phoneZoomToastEl?.classList.remove("is-visible");
    this.updateToolButtons();
    this.paperMenuEl.hidden = false;
    this.paperMenuView?.render();
    this.syncHeaderActionStates();
  }

  private hidePaperMenu(): void {
    if (!this.paperMenuEl || this.paperMenuEl.hidden) return;
    this.paperMenuEl.hidden = true;
    this.paperMenuView?.dispose();
    this.syncHeaderActionStates();
  }

  private toggleInsertMenu(): void {
    if (!this.insertMenuEl) return;
    if (!this.insertMenuEl.hidden) {
      this.hideInsertMenu();
      return;
    }
    this.hideBoardMenu();
    this.hidePaperMenu();
    if (this.brushPanel) this.brushPanel.hidden = true;
    this.brushPanelColorOnly = false;
    this.brushPanelView?.dispose();
    if (this.phoneZoomToastTimer) {
      window.clearTimeout(this.phoneZoomToastTimer);
      this.phoneZoomToastTimer = 0;
    }
    this.phoneZoomToastEl?.classList.remove("is-visible");
    this.updateToolButtons();
    this.insertMenuEl.hidden = false;
    this.insertMenuView?.render();
    this.syncHeaderActionStates();
  }

  private hideInsertMenu(): void {
    if (!this.insertMenuEl || this.insertMenuEl.hidden) return;
    this.insertMenuEl.hidden = true;
    this.insertMenuView?.dispose();
    this.syncHeaderActionStates();
  }

  insertTextBox(): void {
    this.selectionActions.insertTextBox("text", true);
  }

  insertStickyNote(): void {
    this.selectionActions.insertTextBox("sticky", true);
  }

  openNotePicker(): void {
    if (!this.editingAllowed) return;
    new InsertNoteCardModal(this.app, (file) => {
      this.selectionActions.insertNoteCard(file);
    }).open();
  }

  insertShape(kind: ShapeKind): void {
    this.selectionActions.insertShape(kind);
  }

  private openTextEditorFor(element: BoardText | BoardShape): void {
    if (!this.textEditorOverlay || element.locked) return;
    this.hideInsertMenu();
    this.hidePaperMenu();
    this.hideBoardMenu();
    if (this.brushPanel && !this.brushPanel.hidden) {
      this.brushPanel.hidden = true;
      this.brushPanelColorOnly = false;
      this.brushPanelView?.dispose();
    }
    const anchor = element.type === "shape" && isLineLikeShape(element)
      ? (() => {
        const pts = this.orthoPointsFor(element);
        return pts && pts.length >= 2 ? polylineMidpoint(pts) : null;
      })()
      : null;
    this.textEditorOverlay.open(element, this.data.camera, anchor, this.effectiveDarkCanvas());
    this.diagnostics.logEvent("text", "editor-open", element.type === "text" ? element.variant : element.kind);
  }

  private commitTextEditor(clearSelection = false): void {
    if (!this.textEditorOverlay?.isActive()) return;
    this.textEditorOverlay.commitAndClose();
    if (clearSelection && this.selection.selectedIds.size > 0) {
      this.selection.clear();
      this.invalidateSceneCache();
      this.scheduleRender();
    }
  }

  private onCanvasDoubleClick(event: MouseEvent): void {
    if (!this.editingAllowed) return;
    if (this.textEditorOverlay?.isActive()) return;
    const world = this.screenToWorld(this.eventPoint(event));
    const tolerance = 10 / this.data.camera.zoom;
    const candidates = this.spatialIndex.query(this.data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (this.textEditorOverlay?.activeElementId() === el.id) continue;
      const poly = el.type === "shape" && el.routing === "orthogonal" ? this.orthoPointsFor(el) : null;
      if (!hitTestElement(el, world, tolerance, poly)) continue;
      if (el.type === "note") {
        this.selection.setSelected([el.id]);
        this.setTool("select");
        void this.selectionActions.openSelectedNote();
        return;
      }
      if ((el.type === "text" || el.type === "shape") && !el.locked) {
        this.selection.setSelected([el.id]);
        this.setTool("select");
        this.openTextEditorFor(el);
        return;
      }
    }
  }

  private elementLookup(): Map<string, BoardElement> {
    if (!this.elementLookupCache) {
      const map = new Map<string, BoardElement>();
      for (const el of this.data.elements) map.set(el.id, el);
      this.elementLookupCache = map;
    }
    return this.elementLookupCache;
  }

  private orthoPointsFor(shape: BoardShape): ScreenPoint[] | null {
    if (shape.routing !== "orthogonal" || !shape.startElementId || !shape.endElementId) return null;
    if (this.selectionActions.draggingSelectionActive && this.selectionActions.draggingConnectedIds.has(shape.id)) {
      const lookup = this.elementLookup();
      const startEl = lookup.get(shape.startElementId);
      const endEl = lookup.get(shape.endElementId);
      return startEl && endEl ? computeOrthogonalConnectorPoints(startEl, endEl) : null;
    }
    if (!this.orthoCache) this.orthoCache = orthogonalConnectorPolylines(this.data.elements);
    return this.orthoCache.get(shape.id) ?? null;
  }

  private quickAddTargetBounds(): Bounds | null {
    if (this.tool !== "select") return null;
    if (this.textEditorOverlay?.isActive()) return null;
    if (this.selectionActions.draggingSelectionActive) return null;
    if (this.selection.dragView !== null) return null;
    if (this.selection.editMode !== null) return null;
    const selected = this.selectionActions.selectedElements();
    if (selected.length !== 1) return null;
    const element = selected[0];
    if (element.locked || !supportsQuickAddHandles(element)) return null;
    return elementBounds(element);
  }

  private toggleShapeBar(): void {
    if (!this.shapeBarEl) return;
    if (!this.shapeBarEl.hidden) {
      this.hideShapeBar();
      return;
    }
    this.hideInsertMenu();
    this.hidePaperMenu();
    this.hideBoardMenu();
    this.shapeBarEl.hidden = false;
    this.shapeBarView?.syncPosition();
    this.syncHeaderActionStates();
    this.scheduleRender();
  }

  private hideShapeBar(): void {
    if (!this.shapeBarEl || this.shapeBarEl.hidden) return;
    this.shapeBarEl.hidden = true;
    this.selectionActions.cancelConnectMode();
    this.syncHeaderActionStates();
    this.scheduleRender();
  }

  private toggleShapeBarCollapsed(): void {
    this.shapeBarCollapsed = !this.shapeBarCollapsed;
    this.shapeBarView?.setCollapsed(this.shapeBarCollapsed);
  }

  private cycleShapeBarDock(): void {
    const order: ShapeBarDock[] = ["left", "top", "right"];
    const current = this.plugin.settings.shapeBarDock;
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.setShapeBarDock(next);
  }

  private setShapeBarDock(dock: ShapeBarDock): void {
    this.plugin.settings.shapeBarDock = dock;
    this.shapeBarView?.setDock(dock);
    this.diagnostics.logEvent("ui", "shape-bar-dock", dock);
    void this.plugin.saveSettings();
  }

  private setShapeBarOffsetY(ratio: number): void {
    this.plugin.settings.shapeBarOffsetY = ratio;
    void this.plugin.saveSettings();
  }

  private toggleConnectMode(): void {
    if (this.selectionActions.connectModeActive) this.selectionActions.cancelConnectMode();
    else this.selectionActions.startConnectMode();
  }

  private syncHeaderActionStates(): void {
    const stateMap: Record<string, boolean> = {
      shapes: Boolean(this.shapeBarEl && !this.shapeBarEl.hidden),
      paper: Boolean(this.paperMenuEl && !this.paperMenuEl.hidden),
      insert: Boolean(this.insertMenuEl && !this.insertMenuEl.hidden),
      settings: Boolean(this.boardMenuEl && !this.boardMenuEl.hidden),
      annotate: Platform.isPhone && this.phoneAnnotateMode
    };
    for (const button of this.headerActionEls) {
      const key = button.dataset.actionKey ?? "";
      if (!(key in stateMap)) continue;
      const active = stateMap[key];
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  private syncCanvasSurfaceTheme(): void {
    const bg = this.effectiveCanvasBackground();
    const dark = this.effectiveDarkCanvas();
    this.contentEl?.toggleClass("is-dark-canvas", dark);
    this.contentEl?.style.setProperty("--infinite-board-canvas-bg", bg);
    if (this.inputFrame) {
      this.inputFrame.style.setProperty("--infinite-board-canvas-bg", bg);
      const frameDoc = this.inputFrame.contentDocument;
      frameDoc?.documentElement?.style.setProperty("--infinite-board-canvas-bg", bg);
      frameDoc?.body?.style.setProperty("--infinite-board-canvas-bg", bg);
    }
  }

  private toggleBrushPanel(colorOnly = false): void {
    if (!isConfigurableTool(this.tool)) this.setTool("pen");
    const closeExisting = !this.brushPanel.hidden && this.brushPanelColorOnly === colorOnly;
    if (!closeExisting) {
      this.hideBoardMenu();
      this.hidePaperMenu();
    }
    this.brushPanelColorOnly = colorOnly;
    this.brushPanel.hidden = closeExisting;
    if (this.brushPanel.hidden) this.brushPanelView?.dispose();
    else this.renderBrushPanel();
    this.updateToolButtons();
  }

  private renderBrushPanel(): void {
    this.brushPanelView?.render(this.tool, this.brushPanelColorOnly);
  }

  private resizeCanvas(): void {
    this.viewport.resizeCanvas();
    this.shapeBarView?.syncPosition();
  }
  private updateZoomPill(): void { this.viewport.updateZoomPill(); }
  refreshPaperAppearance(): void {
    this.syncCanvasSurfaceTheme();
    if (this.paperMenuEl && !this.paperMenuEl.hidden) this.paperMenuView?.render();
    if (this.toolbar && this.palette) this.updateToolButtons();
    this.minimapView?.drawNow();
    if (this.textEditorOverlay?.isActive()) {
      this.textEditorOverlay.reposition(this.data.camera, undefined, this.effectiveDarkCanvas());
    }
    this.invalidateSceneCache();
    this.scheduleRender();
  }
  private commitPendingHoldShapeSnap(): void {
    if (this.currentStroke) return;
    const preview = this.holdShapeScheduler.consumeActivePreview();
    if (!preview) {
      this.holdShapeScheduler.clear();
      return;
    }
    const index = this.data.elements.findIndex((element) => element.id === preview.strokeId);
    if (index < 0) return;
    const rawStroke = this.data.elements[index];
    if (!rawStroke || rawStroke.type !== "stroke") return;
    const snappedStroke = buildSnappedStroke(rawStroke, preview);
    const command = new UpdateElementsCommand([rawStroke], [snappedStroke], t("history.holdToShape"));
    this.data.elements[index] = snappedStroke;
    this.history.recordApplied(command);
    this.spatialIndex.upsert(snappedStroke);
    this.strokePathCache.delete(snappedStroke.id);
    this.activeStrokeCache.invalidate(snappedStroke.id);
  }
  private invalidateSceneCache(): void {
    this.commitPendingHoldShapeSnap();
    this.orthoCache = null;
    this.elementLookupCache = null;
    const candidateId = this.lastDynamicStrokeId;
    this.lastDynamicStrokeId = null;
    if (candidateId && !this.currentStroke && !this.selectionActions.draggingSelectionActive && !this.textEditorOverlay?.isActive() && this.canvas) {
      const lastEl = this.data.elements.length > 0 ? this.data.elements[this.data.elements.length - 1] : null;
      if (lastEl?.type === "stroke" && lastEl.id === candidateId) {
        if (this.deferredStaticStrokes.length === 0 && this.data.elements.length === this.lastStaticSceneCount + 1) {
          const stamped = this.sceneRenderer.stampOnCache(this.canvas, this.data.camera, (ctx) => {
            this.drawStroke(ctx, lastEl, this.effectiveDarkCanvas(), true);
          }, this.viewport.lastCanvasCssWidth, this.liveBounds.bounds(lastEl));
          if (stamped) {
            this.lastStaticSceneCount += 1;
            this.flushDeferredAfterInput();
            return;
          }
        }
        if (
          this.viewport.cameraInteracting
          && this.deferredStaticStrokes.length < 32
          && this.sceneRenderer.hasValidCache(this.canvas)
          && this.data.elements.length === this.lastStaticSceneCount + this.deferredStaticStrokes.length + 1
        ) {
          this.deferredStaticStrokes.push(lastEl);
          this.flushDeferredAfterInput();
          return;
        }
      }
    }
    this.deferredStaticStrokes.length = 0;
    this.lastStaticSceneCount = -1;
    this.sceneRenderer.invalidate();
    if (!this.currentStroke) this.flushDeferredAfterInput();
  }
  private rebuildSpatialIndex(): void {
    this.orthoCache = null;
    this.elementLookupCache = null;
    this.lastDynamicStrokeId = null;
    this.lastStaticSceneCount = -1;
    this.deferredStaticStrokes.length = 0;
    window.clearTimeout(this.imageRefreshTimer);
    this.imageRefreshTimer = 0;
    if (this.orientationResizeTimer) {
      window.clearTimeout(this.orientationResizeTimer);
      this.orientationResizeTimer = 0;
    }
    this.pendingImageRefresh = false;
    this.spatialIndex.rebuild(this.data.elements);
  }

  private scheduleRender(): void {
    if (this.frame) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private drawStaticElements(
    context: CanvasRenderingContext2D,
    elements: readonly BoardElement[],
    _zoom: number,
    darkCanvas: boolean,
    editingId: string | null,
    dragSet: ReadonlySet<string> | null,
    connectedDragIds: ReadonlySet<string> | null,
    cacheClip?: Bounds
  ): void {
    for (const element of elements) {
      if (element.id === this.currentStroke?.id) continue;
      if (dragSet?.has(element.id)) continue;
      if (connectedDragIds?.has(element.id)) continue;
      if (cacheClip && element.type === "stroke" && element.brush?.inkEngine &&
          !this.spatialIndex.strokeHitsCache(element, cacheClip)) continue;
      visitElement(element, {
        image: (image) => this.drawImage(context, image),
        stroke: (stroke) => this.drawStroke(context, stroke, darkCanvas),
        text: (text) => drawTextElement(context, text, editingId === text.id, darkCanvas),
        note: (note) => this.drawNoteCard(context, note, darkCanvas),
        shape: (shape) => drawShapeElement(context, shape, editingId === shape.id, this.orthoPointsFor(shape), darkCanvas)
      });
    }
  }

  private render(): void {
    if (!this.canvas || !this.context) return;
    const dragSet = this.selectionActions.draggingSelectionActive ? this.selection.selectedIds : null;
    const connectedDragIds = this.selectionActions.draggingSelectionActive && this.selectionActions.draggingConnectedIds.size > 0
      ? this.selectionActions.draggingConnectedIds
      : null;
    const paper = this.plugin.settings.paper;
    const darkCanvas = this.effectiveDarkCanvas();
    const paperColor = this.effectiveCanvasBackground();
    if (this.currentStroke) this.observeHoldToShape(this.currentStroke);
    const strokeToDraw = this.currentStroke ? this.holdShapeScheduler.displayStroke(this.currentStroke) : null;
    const hasDrag = Boolean(dragSet || connectedDragIds);
    const hasDeferred = this.deferredStaticStrokes.length > 0;
    const hasLaser = this.laserController.hasStrokes;
    const hasEraser = this.tool === "eraser" && Boolean(this.eraserPreview);
    const hasSelectionOverlay = this.tool === "select" && (
      this.selection.selectedIds.size > 0
      || Boolean(this.selection.dragView)
      || Boolean(this.selectionActions.connectStartId)
    );
    let dynamicDirtyRect: "none" | "full" | { x: number; y: number; width: number; height: number } = "full";
    if (!strokeToDraw && !hasDrag && !hasDeferred && !hasLaser && !hasEraser && !hasSelectionOverlay) {
      dynamicDirtyRect = "none";
    } else if (strokeToDraw && !hasDrag && !hasDeferred && !hasLaser && !hasEraser && !hasSelectionOverlay) {
      const cssW = this.viewport.lastCanvasCssWidth > 0 ? this.viewport.lastCanvasCssWidth : (this.canvas.clientWidth || 1);
      const ratio = this.canvas.width / Math.max(1, cssW);
      const b = this.liveBounds.bounds(strokeToDraw);
      const cam = this.data.camera;
      const padScreen = 3 / ratio;
      const px0 = Math.max(0, Math.floor((cam.x + b.minX * cam.zoom - padScreen) * ratio));
      const py0 = Math.max(0, Math.floor((cam.y + b.minY * cam.zoom - padScreen) * ratio));
      const px1 = Math.min(this.canvas.width, Math.ceil((cam.x + b.maxX * cam.zoom + padScreen) * ratio));
      const py1 = Math.min(this.canvas.height, Math.ceil((cam.y + b.maxY * cam.zoom + padScreen) * ratio));
      dynamicDirtyRect = { x: px0, y: py0, width: Math.max(0, px1 - px0), height: Math.max(0, py1 - py0) };
    }
    this.sceneRenderer.render({
      canvas: this.canvas,
      context: this.context,
      camera: this.data.camera,
      cssWidth: this.viewport.lastCanvasCssWidth,
      cssHeight: this.viewport.lastCanvasCssHeight,
      overscanCss: 96,
      dynamicDirtyRect,
      isCameraInteracting: this.viewport.cameraInteracting,
      paperColor,
      drawBackground: (context, width, height, bgCamera) => {
        if (Platform.isPhone) {
          context.fillStyle = paperColor;
          context.fillRect(0, 0, width, height);
        } else {
          drawPaperBackground(context, width, height, bgCamera ?? this.data.camera, paper);
        }
      },
      drawStaticWorld: (context, cacheCamera, cacheCssW, cacheCssH) => {
        this.deferredStaticStrokes.length = 0;
        this.pendingImageRefresh = false;
        const editingId = this.textEditorOverlay?.activeElementId() ?? null;
        this.lastStaticSceneCount = (!dragSet && !connectedDragIds && !editingId)
          ? (this.data.elements.length - (this.currentStroke ? 1 : 0))
          : -1;
        const visible = this.visibleElements(cacheCamera, cacheCssW, cacheCssH);
        const zoom = cacheCamera?.zoom ?? this.data.camera.zoom;
        const clip = cacheCamera && cacheCssW && cacheCssH ? {
          minX: (-cacheCamera.x - 2) / zoom, minY: (-cacheCamera.y - 2) / zoom,
          maxX: (cacheCssW - cacheCamera.x + 2) / zoom, maxY: (cacheCssH - cacheCamera.y + 2) / zoom
        } : undefined;
        this.drawStaticElements(context, visible, zoom, darkCanvas, editingId, dragSet, connectedDragIds, clip);
      },
      drawDynamicWorld: (context) => {
        const editingId = this.textEditorOverlay?.activeElementId() ?? null;
        if (dragSet) {
          const moveDelta = this.selection.getActiveMoveDelta();
          for (const element of this.selectionActions.selectedElements()) {
            visitElement(element, {
              image: (image) => this.drawImage(context, image),
              stroke: (stroke) => {
                const orig = moveDelta?.originals.get(stroke.id);
                if (moveDelta && orig?.type === "stroke") {
                  context.save();
                  context.translate(moveDelta.dx, moveDelta.dy);
                  this.drawStroke(context, orig, darkCanvas);
                  context.restore();
                } else {
                  this.drawStroke(context, stroke, darkCanvas);
                }
              },
              text: (text) => drawTextElement(context, text, editingId === text.id, darkCanvas),
              note: (note) => this.drawNoteCard(context, note, darkCanvas),
              shape: (shape) => drawShapeElement(context, shape, editingId === shape.id, this.orthoPointsFor(shape), darkCanvas)
            });
          }
        }
        if (connectedDragIds) {
          const lookup = this.elementLookup();
          for (const id of connectedDragIds) {
            if (dragSet?.has(id)) continue;
            const element = lookup.get(id);
            if (!element || element.type !== "shape") continue;
            drawShapeElement(context, element, editingId === element.id, this.orthoPointsFor(element), darkCanvas);
          }
        }
        if (this.deferredStaticStrokes.length > 0) {
          for (const stroke of this.deferredStaticStrokes) {
            this.drawStroke(context, stroke, darkCanvas);
          }
        }
        if (this.currentStroke && strokeToDraw) {
          this.lastDynamicStrokeId = this.currentStroke.id;
          this.drawStroke(context, strokeToDraw, darkCanvas);
        }
        this.toolControllers.renderOverlays(context);
        this.drawEraserPreview(context);
        this.drawSelection(context);
      }
    });
    if (this.textEditorOverlay?.isActive()) this.textEditorOverlay.reposition(this.data.camera, undefined, darkCanvas);
    if (!this.currentStroke) {
      this.selectionToolbarView.update();
      this.quickAddView?.update();
      this.updateZoomPill();
      this.minimapView?.scheduleUpdate();
    }
  }

  private visibleElements(cacheCamera?: { x: number; y: number; zoom: number }, cacheCssW?: number, cacheCssH?: number): BoardElement[] {
    const includeIds = new Set(this.selection.selectedIds);
    if (this.currentStroke) includeIds.add(this.currentStroke.id);
    const bounds = cacheCamera && cacheCssW && cacheCssH
      ? {
          minX: (-cacheCamera.x - 80) / cacheCamera.zoom,
          minY: (-cacheCamera.y - 80) / cacheCamera.zoom,
          maxX: (cacheCssW - cacheCamera.x + 80) / cacheCamera.zoom,
          maxY: (cacheCssH - cacheCamera.y + 80) / cacheCamera.zoom
        }
      : this.viewport.viewportBounds();
    const visible = this.spatialIndex.query(this.data.elements, bounds, includeIds);
    this.boardAssets.updateVisible(visible);
    return visible;
  }

  private drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, darkCanvas = this.effectiveDarkCanvas(), stamping = false): void {
    const isComplete = this.currentStroke?.id !== stroke.id;
    const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
    const brush = resolveBrushForStroke(adapted, this.plugin.settings);
    const count = isCalligraphyBrush(brush)
      ? drawCalligraphyStroke(
          ctx,
          adapted,
          brush,
          isComplete,
          this.strokePathCache,
          isComplete && !stamping ? null : this.activeStrokeCache
        )
      : drawStrokeElement(
          ctx,
          adapted,
          this.plugin.settings,
          isComplete,
          this.strokePathCache,
          isComplete ? null : this.activeStrokeCache
        );
    if (count > 0) this.diagnostics.lastOutlinePointCount = count;
  }

  private drawImage(ctx: CanvasRenderingContext2D, item: BoardImage): void {
    const image = this.boardAssets.get(item.path);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderSource = this.canvas
      ? this.boardAssets.getRenderSource(
          item.path,
          item.width * this.data.camera.zoom * dpr,
          item.height * this.data.camera.zoom * dpr,
          this.canvas.ownerDocument
        )
      : undefined;
    drawImageElement(ctx, item, image, renderSource);
  }

  private drawNoteCard(ctx: CanvasRenderingContext2D, item: BoardNoteCard, darkCanvas = this.effectiveDarkCanvas()): void {
    const preview = this.notePreviews.ensure(item.path);
    drawNoteCardElement(ctx, item, preview, darkCanvas);
  }

  private drawEraserPreview(ctx: CanvasRenderingContext2D): void {
    if (this.tool !== "eraser" || !this.eraserPreview) return;
    drawEraserPreviewOverlay(ctx, this.eraserPreview, this.plugin.settings.eraser.size, this.data.camera.zoom);
  }

  private drawSelection(ctx: CanvasRenderingContext2D): void {
    if (this.tool !== "select") return;
    const selected = this.selectionActions.selectedElements();
    const selectedOrtho = selected.length === 1 && selected[0].type === "shape" && selected[0].routing === "orthogonal"
      ? this.orthoPointsFor(selected[0])
      : null;
    const connectStartId = this.selectionActions.connectStartId;
    const connectStartEl = connectStartId ? this.elementLookup().get(connectStartId) : undefined;
    const connectStartBounds = connectStartEl ? elementBounds(connectStartEl) : null;
    const attachTargetId = this.selection.endpointAttachTargetId;
    const attachTargetEl = attachTargetId ? this.elementLookup().get(attachTargetId) : undefined;
    const attachTargetBounds = attachTargetEl ? elementBounds(attachTargetEl) : null;
    drawSelectionOverlay(
      ctx,
      selected,
      this.selection.bounds(this.data.elements),
      this.selection.editMode,
      this.selection.dragView,
      this.data.camera.zoom,
      this.textEditorOverlay?.activeElementId() ?? null,
      this.selectionActions.alignmentGuides,
      selectedOrtho,
      connectStartBounds,
      this.selection.dragHud,
      attachTargetBounds
    );
  }

  private createPersistentStroke(point: Point): Stroke {
    this.liveBounds.clear();
    this.activeStrokeCache.clear();
    const kind: BrushKind = this.tool === "ballpoint" || this.tool === "highlighter" ? this.tool : "pen";
    const brush = deepClone(this.plugin.settings.brushes[kind]);
    const stroke: Stroke = {
      id: makeId(versionStrokeId("stroke", isCalligraphyBrush(brush) && brush.opacity === 1), this.spatialIndex),
      type: "stroke",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tool: kind,
      color: brush.color,
      size: brush.size,
      opacity: brush.opacity,
      brush,
      points: [point]
    };
    this.holdShapeScheduler.setAnchor(stroke.id, point);
    this.lastDynamicStrokeId = stroke.id;
    return stroke;
  }

  private createLaserStroke(point: Point): void {
    this.laserController.onInputStart(this.laserInput(point));
    this.activeInputPersistent = false;
    this.ensureLaserAnimation();
  }

  private appendLaserPoint(point: Point): void { this.laserController.onInputMove(this.laserInput(point)); }
  private completeLaserStroke(): void {
    if (!this.laserController.isDrawing) return;
    this.laserController.complete();
    this.ensureLaserAnimation();
  }
  private finishLaserStroke(point: Point): void {
    this.laserController.onInputEnd(this.laserInput(point));
    this.ensureLaserAnimation();
  }

  private laserInput(point: Point): ToolInput {
    return {
      pointerId: this.drawingPointer ?? -1,
      point,
      source: this.activeInputSource === "touch" ? "stylus-touch" : "pointer"
    };
  }

  private ensureLaserAnimation(): void {
    if (this.laserFrame || !this.laserController.hasStrokes) return;
    const animate = () => {
      this.laserFrame = 0;
      this.laserController.pruneExpired();
      this.scheduleRender();
      if (this.laserController.hasStrokes) this.laserFrame = window.requestAnimationFrame(animate);
    };
    this.laserFrame = window.requestAnimationFrame(animate);
  }

  private clearLaserStrokes(): void {
    if (this.laserFrame) window.cancelAnimationFrame(this.laserFrame);
    this.laserFrame = 0;
    this.laserController.clear();
    this.scheduleRender();
  }

  private startSelection(pointerId: number, screen: ScreenPoint, additive: boolean): void { this.selectionActions.startSelection(pointerId, screen, additive); }
  private updateSelection(point: ScreenPoint): void { this.selectionActions.updateSelection(point); }
  private finishSelection(point: ScreenPoint): boolean { return this.selectionActions.finishSelection(point); }
  selectionCandidates(point: ScreenPoint): readonly BoardElement[] { return this.selectionActions.selectionCandidates(point); }
  private cancelSelection(): void { this.selectionActions.cancelSelection(); }
  private deleteSelection(): void { this.selectionActions.deleteSelection(); }
  private duplicateSelection(): void { this.selectionActions.duplicateSelection(); }
  private pasteCopiedElements(): void { this.selectionActions.pasteCopiedElements(); }

  private settleInputForCommand(): void {
    this.textEditorOverlay?.commitAndClose(true);
    if (this.selection.activePointerId !== null) this.cancelSelection();
    if (this.drawingPointer !== null || this.penPointer !== null || this.stylusTouchId !== null) {
      this.finishActiveInput(this.activeInputPersistent);
    }
    this.eraserPreview = null;
  }

  private finishInputForBackground(): void {
    this.textEditorOverlay?.commitAndClose(true);
    this.cancelSelection();
    this.finishActiveInput(false);
    this.eraserPreview = null;
    this.clearLaserStrokes();
  }

  // ===== FROZEN APPLE PENCIL INPUT BLOCK (SHA-256 verified by scripts/check-release.mjs) =====
  private onCanvasPointerDown(event: PointerEvent): void {
    // Capture at the drawing surface, after the event has reached its target.
    // This keeps the contact lifecycle local to the canvas and prevents a
    // later move/up retarget from turning into an orphaned stroke.
    if (!isStylusPointer(event)) event.preventDefault();
    try {
      this.canvas.setPointerCapture(event.pointerId);
      this.traceInput("pointercapture-set", `id=${event.pointerId} type=${event.pointerType || "unknown"}`);
    } catch (error) {
      // Older WebViews can reject capture for a transient touch pointer. The
      // normal target event path remains a safe fallback in that case.
      this.traceInput("pointercapture-unavailable", `id=${event.pointerId} ${error instanceof Error ? error.name : "unknown"}`);
    }
    this.onPointerDown(event);
  }

  private onCanvasPointerUp(event: PointerEvent, kind: "up" | "cancel"): void {
    if (event.pointerType !== "pen" && !this.stylusPointerIds.has(event.pointerId)) event.preventDefault();
    this.onPointerUp(event, kind);
  }

  private onCanvasPointerMove(event: PointerEvent): void {
    if (this.useIosTouchEvents && shouldRecoverPenPointerMove(
      event,
      this.drawingPointer !== null,
      this.isCanvasInputEvent(event)
    )) {
      this.recoveredPointerStarts += 1;
      this.inputToolMetrics.recordRecovery(this.tool, "pointer-move");
      this.traceInput("pointerdown-recovered-from-move", this.pointerDetails(event));
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        this.traceInput("recovery-capture-unavailable", `id=${event.pointerId} ${error instanceof Error ? error.name : "unknown"}`);
      }
      this.onPointerDown(event);
    }
    if (event.pointerType !== "pen" && !this.stylusPointerIds.has(event.pointerId)) event.preventDefault();
    this.onPointerMove(event);
  }

  private onLostPointerCapture(event: PointerEvent): void {
    this.traceInput("pointercapture-lost", this.pointerDetails(event));
    if (this.drawingPointer !== event.pointerId) return;
    // A capture loss without pointerup/cancel is a real lifecycle break. Do
    // not leave it to the next Pencil contact to clean up the prior stroke.
    this.finishActiveInput(this.activeInputPersistent);
  }

  private onPointerDown(event: PointerEvent): void {
    this.traceInput("pointerdown", this.pointerDetails(event));
    if (this.activeInputSource === "touch" && this.drawingPointer === event.pointerId) {
      this.traceInput("pointerdown-late-after-touch-fallback", `id=${event.pointerId}`);
      return;
    }
    if (this.useIosTouchEvents && event.pointerType === "pen") {
      this.penPointerStarts += 1;
      if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed) {
        this.traceInput("pointerdown-ignored", "native Stylus Touch is authoritative");
        this.recordPointerEvent("ignored-down", event);
        return;
      }
    }
    // Excalidraw also leaves its mobile canvas unfocused. Desktop keeps focus
    // for keyboard shortcuts and clipboard paste.
    if (!this.useIosTouchEvents) this.canvas.focus({ preventScroll: true });
    const screen = this.eventPoint(event);
    if (this.tool === "eraser") this.eraserPreview = this.screenToWorld(screen);
    const stylus = isStylusPointer(event);

    if (event.pointerType === "touch" && !stylus) {
      // iPadOS normally rejects the palm for us, but WKWebView may still emit
      // touch pointers. Never let those move the camera while Pencil is down.
      if (this.penPointer !== null) return;
      this.recordPointerEvent("down", event);
      this.recordInput(event);
      this.touchPointers.set(event.pointerId, screen);
      this.resetTouchGesture();
      event.preventDefault();
      return;
    }

    if (event.button !== 0 && !stylus) return;
    window.clearTimeout(this.saveTimer);
    if (this.drawingPointer !== null) this.finishActiveInput(false);
    if (stylus) this.stylusPointerIds.add(event.pointerId);
    this.recordPointerEvent("down", event);
    this.recordInput(event, 1, stylus && event.pointerType !== "pen" ? "pen (touch兼容)" : undefined);
    if (stylus) {
      this.penPointer = event.pointerId;
      this.touchPointers.clear();
      this.resetTouchGesture();
    }
    if (this.tool === "hand" || event.button === 1 || event.button === 2) {
      this.activeInputSource = "pointer";
      this.drawingPointer = event.pointerId;
      this.activePointerStartedAt = event.timeStamp;
      this.lastTouchCenter = screen;
      return;
    }

    this.activeInputSource = "pointer";
    this.drawingPointer = event.pointerId;
    this.activePointerStartedAt = event.timeStamp;
    if (this.tool === "select") {
      this.startSelection(event.pointerId, screen, event.shiftKey || event.ctrlKey || event.metaKey);
      if (!stylus) event.preventDefault();
      return;
    } else if (this.tool === "eraser") {
      this.activeInputPersistent = false;
      this.lastEraserPoint = null;
      this.pushHistory();
      this.eraseAlongPath(this.screenToWorld(screen));
    } else if (this.tool === "laser") {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "pointer");
      const world = this.screenToWorld(screen);
      this.createLaserStroke(this.makePoint(world, event));
    } else {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "pointer");
      this.activeInputPersistent = true;
      this.markDirty(false);
      const world = this.screenToWorld(screen);
      this.currentStroke = this.createPersistentStroke(this.makePoint(world, event));
      this.data.elements.push(this.currentStroke);
      this.spatialIndex.upsert(this.currentStroke);
    }
    if (!stylus) event.preventDefault();
    this.scheduleRender();
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed && event.pointerType === "pen") {
      this.traceMove("pointermove-ignored", this.pointerDetails(event));
      return;
    }
    if (this.useIosTouchEvents && event.pointerType === "pen") this.traceMove("pointermove", this.pointerDetails(event));
    const screen = this.eventPoint(event);
    if (this.tool === "eraser") {
      this.eraserPreview = this.screenToWorld(screen);
      this.scheduleRender();
    }
    const stylus = event.pointerType === "pen" || this.stylusPointerIds.has(event.pointerId);
    if (event.pointerType === "touch" && !stylus) {
      if (this.penPointer !== null) return;
      if (!this.touchPointers.has(event.pointerId)) return;
      this.recordInput(event);
      this.touchPointers.set(event.pointerId, screen);
      this.updateTouchGesture();
      event.preventDefault();
      return;
    }

    if (this.drawingPointer !== event.pointerId) return;
    if (this.tool === "hand") {
      this.recordInput(event);
      if (this.lastTouchCenter) {
        this.data.camera.x += screen.x - this.lastTouchCenter.x;
        this.data.camera.y += screen.y - this.lastTouchCenter.y;
      }
      this.lastTouchCenter = screen;
      this.markDirty();
      this.scheduleRender();
      return;
    }

    if (this.tool === "eraser") {
      for (const sample of this.pointerSamples(event)) this.eraseAlongPath(this.screenToWorld(this.eventPoint(sample)));
    } else if (this.tool === "select" && this.selection.activePointerId !== null) {
      this.updateSelection(this.screenToWorld(screen));
    } else if (this.tool === "laser" && this.laserController.isDrawing) {
      const samples = this.pointerSamples(event);
      this.recordInput(event, samples.length, stylus && event.pointerType !== "pen" ? "pen (touch兼容)" : undefined);
      for (const sample of samples) {
        this.appendLaserPoint(this.makePoint(this.screenToWorld(this.eventPoint(sample)), sample, 0.5));
      }
    } else if (this.currentStroke) {
      const samples = this.pointerSamples(event);
      this.recordInput(event, samples.length, stylus && event.pointerType !== "pen" ? "pen (touch兼容)" : undefined);
      this.appendStrokeSamples(samples);
    }
    if (!stylus) event.preventDefault();
    this.scheduleRender();
  }

  private onPointerUp(event: PointerEvent, kind = "up"): void {
    this.traceInput(`pointer${kind}`, this.pointerDetails(event));
    if (this.nativeStylusTouchEnabled() && this.iosStylusTouchConfirmed && event.pointerType === "pen") {
      this.traceInput(`pointer${kind}-ignored`, "native Stylus Touch is authoritative");
      return;
    }
    this.recordPointerEvent(kind, event);
    const stylus = event.pointerType === "pen" || this.stylusPointerIds.has(event.pointerId);
    if (event.pointerType === "touch" && !stylus) {
      this.touchPointers.delete(event.pointerId);
      this.resetTouchGesture();
      this.scheduleSave(900);
      return;
    }
    this.stylusPointerIds.delete(event.pointerId);
    if (this.drawingPointer !== event.pointerId) return;
    if (event.timeStamp < this.activePointerStartedAt) return;
    if (this.tool === "select" && this.selection.activePointerId !== null) {
      if (kind === "cancel") {
        this.cancelSelection();
        this.finishActiveInput(false);
        return;
      }
      const changed = this.finishSelection(this.screenToWorld(this.eventPoint(event)));
      this.finishActiveInput(changed);
      return;
    }
    if (this.tool === "eraser" && kind !== "cancel") this.eraseAlongPath(this.screenToWorld(this.eventPoint(event)));
    if (this.currentStroke) this.appendStrokeSamples([event]);
    if (this.laserController.isDrawing) {
      this.finishLaserStroke(this.makePoint(this.screenToWorld(this.eventPoint(event)), event, 0.5));
    }
    this.finishActiveInput(this.activeInputPersistent);
  }

  private finishActiveInput(scheduleSave: boolean): void {
    const completedStroke = this.currentStroke;
    const completedSource = this.activeInputSource;
    const completedDiagnosticTool = this.activeDiagnosticTool;
    const completedLaser = this.laserController.isDrawing;
    if (this.selection.activePointerId !== null) this.cancelSelection();
    if (this.laserController.isDrawing) this.completeLaserStroke();
    this.drawingPointer = null;
    this.penPointer = null;
    this.stylusTouchId = null;
    this.stylusPointerIds.clear();
    this.activePointerStartedAt = 0;
    this.activeInputSource = null;
    this.currentStroke = null;
    this.activeDiagnosticTool = null;
    this.lastTouchCenter = null;
    this.lastEraserPoint = null;
    if (completedStroke) {
      const index = this.data.elements.findIndex((element) => element.id === completedStroke.id);
      if (index >= 0) {
        this.history.recordApplied(new InsertElementsCommand([{ index, element: completedStroke }], "书写笔迹"));
        this.spatialIndex.upsert(completedStroke);
        if (this.useIosTouchEvents && this.iosStylusTouchConfirmed && completedSource === "pointer") {
          this.pointerFallbackStrokes += 1;
        }
      }
      if (this.useIosTouchEvents) this.keepPresentationActive(650);
      this.invalidateSceneCache();
    } else {
      this.history.commit(this.data);
    }
    if (completedStroke || completedLaser) this.inputToolMetrics.recordCompletion(completedDiagnosticTool);
    this.scheduleRender();
    // iPad can spend noticeable main-thread time serializing and handing a
    // growing board to the Vault. Require a real writing pause so that save
    // work cannot repeatedly start between handwritten characters.
    if (scheduleSave) this.scheduleSave(this.useIosTouchEvents ? 3000 : 900);
    this.activeInputPersistent = true;
    this.traceInput("input-finished", `source=${completedSource ?? "none"} savedLater=${scheduleSave ? 1 : 0}`);
  }

  private keepPresentationActive(durationMs: number): void {
    this.presentationUntil = Math.max(this.presentationUntil, performance.now() + durationMs);
    if (this.presentationFrame) return;
    const tick = (): void => {
      this.presentationFrame = 0;
      if (performance.now() >= this.presentationUntil || document.visibilityState !== "visible") return;
      this.presentationRecoveryFrames += 1;
      this.scheduleRender();
      this.presentationFrame = window.requestAnimationFrame(tick);
    };
    this.presentationFrame = window.requestAnimationFrame(tick);
  }

  private onTouchStart(event: TouchEvent, allowPointerFallback = false): void {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    this.traceInput("touchstart-raw", this.touchDetails(event));
    // After WebKit has positively identified Pencil once, accept its narrow
    // contact even when a new stroke's touchstart arrives before force does.
    // Pointer events are already suppressed in this mode, so rejecting that
    // zero-force start would otherwise drop the whole stroke.
    const touch = findStylusTouch(event.changedTouches, this.iosStylusTouchConfirmed);
    if (!touch) {
      this.traceInput("touchstart-rejected", "no stylus candidate");
      return;
    }
    this.stylusTouchStarts += 1;
    this.traceInput("touchstart-accepted", `id=${touch.identifier} force=${this.traceNumber(touch.force, 3)}`);
    this.iosStylusTouchConfirmed = true;
    window.clearTimeout(this.saveTimer);
    if (this.activeInputSource === "pointer" && this.penPointer !== null) {
      this.stylusHandoffs += 1;
      this.stylusTouchId = touch.identifier;
      this.drawingPointer = touch.identifier;
      this.penPointer = touch.identifier;
      this.activeInputSource = "touch";
      this.activePointerStartedAt = event.timeStamp;
      this.lastInputType = "stylus touch";
      this.pencilDetected = true;
      this.lastPressure = touch.force;
      this.selection.transferPointer(touch.identifier);
      if (this.currentStroke) {
        const world = this.screenToWorld(this.touchPoint(touch));
        const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
        if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.05) {
          this.currentStroke.points.push({ x: world.x, y: world.y, pressure: touch.force || previous.pressure, time: event.timeStamp });
        }
      } else if (this.laserController.isDrawing) {
        const world = this.screenToWorld(this.touchPoint(touch));
        this.appendLaserPoint({ x: world.x, y: world.y, pressure: touch.force || 0.5, time: event.timeStamp });
      }
      this.scheduleDiagnostics();
      return;
    }
    if (this.drawingPointer !== null) this.finishActiveInput(false);
    this.stylusTouchId = touch.identifier;
    this.activeInputSource = "touch";
    this.drawingPointer = touch.identifier;
    this.penPointer = touch.identifier;
    this.activePointerStartedAt = event.timeStamp;
    this.lastInputType = "stylus touch";
    this.pencilDetected = true;
    this.lastPressure = touch.force;
    this.recentPointerEvents.push(`down · stylus #${touch.identifier}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    const world = this.screenToWorld(this.touchPoint(touch));
    if (this.tool === "eraser") this.eraserPreview = world;
    if (this.tool === "select") {
      this.startSelection(touch.identifier, this.touchPoint(touch), false);
    } else if (this.tool === "eraser") {
      this.activeInputPersistent = false;
      this.lastEraserPoint = null;
      this.pushHistory();
      this.eraseAlongPath(world);
    } else if (this.tool === "hand") {
      this.activeInputPersistent = true;
      this.lastTouchCenter = this.touchPoint(touch);
    } else if (this.tool === "laser") {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "touch");
      this.createLaserStroke({ x: world.x, y: world.y, pressure: touch.force > 0 ? touch.force : 0.5, time: event.timeStamp });
    } else {
      this.activeDiagnosticTool = this.inputToolMetrics.recordStart(this.tool, "touch");
      this.activeInputPersistent = true;
      this.markDirty(false);
      this.currentStroke = this.createPersistentStroke({
        x: world.x,
        y: world.y,
        pressure: touch.force > 0 ? touch.force : 0.25,
        time: event.timeStamp
      });
      this.data.elements.push(this.currentStroke);
      this.spatialIndex.upsert(this.currentStroke);
    }
    this.scheduleDiagnostics();
    this.scheduleRender();
  }

  private onTouchMove(event: TouchEvent, allowPointerFallback = false): void {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    if (this.stylusTouchId === null) {
      this.traceMove("touchmove-no-active", this.touchDetails(event));
      return;
    }
    const touch = findTouch(event.touches, this.stylusTouchId);
    if (!touch) {
      this.traceInput("touchmove-orphan", this.touchDetails(event));
      this.orphanedStylusRecoveries += 1;
      this.finishActiveInput(this.activeInputPersistent);
      this.scheduleDiagnostics();
      return;
    }
    this.traceMove("touchmove", this.touchDetails(event));
    const screen = this.touchPoint(touch);
    if (this.tool === "eraser") this.eraserPreview = this.screenToWorld(screen);
    this.updateTouchSampleRate(touch, event.timeStamp);
    if (this.tool === "hand") {
      if (this.lastTouchCenter) {
        this.data.camera.x += screen.x - this.lastTouchCenter.x;
        this.data.camera.y += screen.y - this.lastTouchCenter.y;
      }
      this.lastTouchCenter = screen;
      this.markDirty();
    } else if (this.tool === "select" && this.selection.activePointerId !== null) {
      this.updateSelection(this.screenToWorld(screen));
    } else if (this.tool === "eraser") {
      this.eraseAlongPath(this.screenToWorld(screen));
    } else if (this.tool === "laser" && this.laserController.isDrawing) {
      const world = this.screenToWorld(screen);
      this.appendLaserPoint({
        x: world.x,
        y: world.y,
        pressure: touch.force > 0 ? touch.force : 0.5,
        time: event.timeStamp
      });
    } else if (this.currentStroke) {
      const world = this.screenToWorld(screen);
      const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
      if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.12) {
        this.currentStroke.points.push({
          x: world.x,
          y: world.y,
          pressure: touch.force > 0 ? touch.force : previous.pressure,
          time: event.timeStamp
        });
      }
    }
    this.scheduleDiagnostics();
    this.scheduleRender();
  }

  private onTouchEnd(event: TouchEvent, kind: string, allowPointerFallback = false): void {
    if (!this.nativeStylusTouchEnabled() && !allowPointerFallback) return;
    if (this.stylusTouchId === null) {
      this.traceInput(`touch${kind}-no-active`, this.touchDetails(event));
      return;
    }
    this.traceInput(`touch${kind}-raw`, this.touchDetails(event));
    const touch = findTouch(event.changedTouches, this.stylusTouchId);
    if (!touch) {
      if (shouldRecoverMissingStylus(event.touches, event.changedTouches, this.stylusTouchId)) {
        this.traceInput(`touch${kind}-orphan`, "active identifier absent from all lists");
        this.orphanedStylusRecoveries += 1;
        this.finishActiveInput(this.activeInputPersistent);
        this.scheduleDiagnostics();
      }
      return;
    }
    if (event.timeStamp < this.activePointerStartedAt) {
      this.traceInput(`touch${kind}-late`, `started=${this.activePointerStartedAt.toFixed(1)}`);
      return;
    }
    if (this.tool === "select" && this.selection.activePointerId !== null) {
      if (kind === "cancel") {
        this.cancelSelection();
        this.stylusTouchId = null;
        this.finishActiveInput(false);
        return;
      }
      const changed = this.finishSelection(this.screenToWorld(this.touchPoint(touch)));
      this.recentPointerEvents.push(`${kind} · stylus #${touch.identifier}`);
      if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
      this.stylusTouchId = null;
      this.finishActiveInput(changed);
      return;
    } else if (this.tool === "eraser" && kind !== "cancel") {
      this.eraseAlongPath(this.screenToWorld(this.touchPoint(touch)));
    } else if (this.currentStroke) {
      const world = this.screenToWorld(this.touchPoint(touch));
      const previous = this.currentStroke.points[this.currentStroke.points.length - 1];
      if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.05) {
        this.currentStroke.points.push({ x: world.x, y: world.y, pressure: previous.pressure, time: event.timeStamp });
      }
    } else if (this.laserController.isDrawing) {
      const world = this.screenToWorld(this.touchPoint(touch));
      this.finishLaserStroke({ x: world.x, y: world.y, pressure: touch.force || 0.5, time: event.timeStamp });
    }
    this.recentPointerEvents.push(`${kind} · stylus #${touch.identifier}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    this.stylusTouchId = null;
    this.eraserPreview = null;
    this.finishActiveInput(this.activeInputPersistent);
  }

  private touchPoint(touch: Touch): ScreenPoint {
    const rect = this.canvas.getBoundingClientRect();
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  }
  // ===== END FROZEN APPLE PENCIL INPUT BLOCK =====

  private pointerSamples(event: PointerEvent): PointerEvent[] {
    let samples: PointerEvent[] = [];
    if (typeof event.getCoalescedEvents === "function") {
      try {
        samples = event.getCoalescedEvents();
      } catch {
        // Fall back to the current event when coalesced samples are unavailable.
      }
    }
    const last = samples[samples.length - 1];
    if (!last || last.timeStamp !== event.timeStamp || last.clientX !== event.clientX || last.clientY !== event.clientY) {
      samples.push(event);
    }
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].timeStamp < samples[i - 1].timeStamp) return samples.sort((a, b) => a.timeStamp - b.timeStamp);
    }
    return samples;
  }

  private observeHoldToShape(stroke: Stroke): void {
    if (this.holdShapeScheduler.getPreview(stroke.id)) {
      const latest = stroke.points[stroke.points.length - 1];
      if (latest && this.holdShapeScheduler.shouldCancelPreview(stroke.id, latest, this.data.camera.zoom)) {
        this.holdShapeScheduler.cancelPreview(stroke.id, latest);
        this.activeStrokeCache.invalidate(stroke.id);
        this.strokePathCache.delete(stroke.id);
        this.scheduleRender();
        return;
      }
      return;
    }
    this.holdShapeScheduler.schedule(
      stroke,
      this.data.camera.zoom,
      () => this.plugin.settings.holdToShape,
      (target) => this.currentStroke === target && (this.drawingPointer !== null || this.penPointer !== null || this.stylusTouchId !== null),
      (target) => {
        this.activeStrokeCache.invalidate(target.id);
        this.strokePathCache.delete(target.id);
        this.diagnostics.logEvent("shape", "hold-snap", target.tool);
        this.scheduleRender();
      }
    );
  }

  private appendStrokeSamples(samples: PointerEvent[]): void {
    const stroke = this.currentStroke;
    if (!stroke || !samples.length) return;
    // All coalesced samples in this synchronous batch share one canvas layout.
    const { left, top } = this.canvas.getBoundingClientRect();
    const worldPoint = (sample: PointerEvent) => this.screenToWorld({ x: sample.clientX - left, y: sample.clientY - top });
    if (this.holdShapeScheduler.getPreview(stroke.id)) {
      if (samples.every((sample) => sample.type === "pointerup" || sample.type === "pointercancel")) return;
      let cancelPoint: ScreenPoint | null = null;
      for (const sample of samples) {
        if (sample.type === "pointerup" || sample.type === "pointercancel") continue;
        const world = worldPoint(sample);
        if (this.holdShapeScheduler.shouldCancelPreview(stroke.id, world, this.data.camera.zoom)) {
          cancelPoint = world;
          break;
        }
      }
      if (!cancelPoint) return;
      this.holdShapeScheduler.cancelPreview(stroke.id, cancelPoint);
      this.activeStrokeCache.invalidate(stroke.id);
      this.strokePathCache.delete(stroke.id);
    }
    let appended = false;
    const minStep = Math.max(0.05, Math.min(0.45, 0.24 / Math.max(0.25, this.data.camera.zoom)));
    for (const sample of samples) {
      const world = worldPoint(sample);
      const previous = stroke.points[stroke.points.length - 1];
      if (!previous || Math.hypot(world.x - previous.x, world.y - previous.y) > minStep) {
        stroke.points.push(this.makePoint(world, sample, previous?.pressure ?? 0.25));
        appended = true;
      }
    }
    if (appended) this.observeHoldToShape(stroke);
  }

  private resetTouchGesture(): void { this.viewport.resetTouchGesture(this.touchPointers); }
  private updateTouchGesture(): void { this.viewport.updateTouchGesture(this.touchPointers); }

  eraseAt(point: ScreenPoint): void {
    if (!this.editingAllowed) return;
    const radius = this.plugin.settings.eraser.size / 2 / this.data.camera.zoom;
    this.eraseSamplesAt([point], radius);
  }

  private eraseAlongPath(point: ScreenPoint): void {
    if (!this.editingAllowed) return;
    const radius = this.plugin.settings.eraser.size / 2 / this.data.camera.zoom;
    const samples = sampleEraserPath(this.lastEraserPoint, point, radius * 0.7);
    this.lastEraserPoint = point;
    if (!samples.length) return;
    this.eraseSamplesAt(samples, radius);
  }

  private eraseSamplesAt(samples: readonly ScreenPoint[], radius: number): void {
    const dirtyOut: { bounds: Bounds | null } = { bounds: null };
    // The eraser adds the source stroke's version after allocation. Reserve both
    // possible forms until the batch is committed to the spatial index.
    const fragments = new Set<string>();
    const usedIds = {
      has: (id: string) => fragments.has(id) || this.spatialIndex.has(id) || this.spatialIndex.has(versionStrokeId(id, true))
    };
    const nextElements = eraseStrokeSamplesBatch(
      this.data.elements,
      samples,
      radius,
      this.plugin.settings.eraser.mode === "stroke",
      this.spatialIndex,
      this.strokePathCache,
      () => {
        const id = makeId("stroke", usedIds);
        fragments.add(id);
        return id;
      },
      dirtyOut
    );
    if (!nextElements) return;
    this.data.elements = nextElements;
    this.activeInputPersistent = true;
    const dirty = dirtyOut.bounds;
    if (
      dirty
      && this.canvas
      && !this.viewport.cameraInteracting
      && this.deferredStaticStrokes.length === 0
      && !this.selectionActions.draggingSelectionActive
      && !this.textEditorOverlay?.isActive()
      && this.sceneRenderer.canPatchAt(this.canvas, this.data.camera, this.viewport.lastCanvasCssWidth)
    ) {
      const cssW = this.viewport.lastCanvasCssWidth > 0 ? this.viewport.lastCanvasCssWidth : (this.canvas.clientWidth || 1);
      const cssH = this.viewport.lastCanvasCssHeight > 0 ? this.viewport.lastCanvasCssHeight : (this.canvas.clientHeight || 1);
      const patchScreenW = Math.max(0, (dirty.maxX - dirty.minX) * this.data.camera.zoom);
      const patchScreenH = Math.max(0, (dirty.maxY - dirty.minY) * this.data.camera.zoom);
      if (patchScreenW * patchScreenH <= 0.45 * cssW * cssH) {
        const paper = this.plugin.settings.paper;
        const paperColor = this.effectiveCanvasBackground();
        const darkCanvas = this.effectiveDarkCanvas();
        // Selection scaling can exceed the brush UI limit. Include pressure
        // overhang beyond the indexed half-width plus the device-pixel clip.
        const margin = this.spatialIndex.maxStrokeWidth + 4 * cssW / (this.canvas.width * this.data.camera.zoom);
        const localElements = this.spatialIndex.query(this.data.elements, {
          minX: dirty.minX - margin, minY: dirty.minY - margin,
          maxX: dirty.maxX + margin, maxY: dirty.maxY + margin
        });
        const patched = this.sceneRenderer.patchRegion(
          this.canvas,
          this.data.camera,
          dirty,
          (ctx, width, height, cacheCamera) => {
            if (Platform.isPhone) {
              ctx.fillStyle = paperColor;
              ctx.fillRect(0, 0, width, height);
            } else {
              drawPaperBackground(ctx, width, height, cacheCamera, paper);
            }
          },
          (ctx) => {
            this.drawStaticElements(ctx, localElements, this.data.camera.zoom, darkCanvas, null, null, null);
          },
          this.viewport.lastCanvasCssWidth
        );
        if (patched) {
          this.markDirty(false);
          this.lastStaticSceneCount = this.data.elements.length;
          this.orthoCache = null;
          this.elementLookupCache = null;
          this.scheduleRender();
          return;
        }
      }
    }
    this.markDirty();
    this.scheduleRender();
  }

  private pushHistory(): void { this.history.beginElements(this.data); }

  private submitEdit(command: Command<BoardData>, alreadyApplied = false): boolean {
    const next = this.edits.submit(this.data, command, alreadyApplied);
    if (!next) return false;
    this.acceptCommittedEdit(next, command.persistsToBoard !== false);
    return true;
  }

  private acceptCommittedEdit(next: BoardData, persistsToBoard = true): void {
    const previous = this.data.elements;
    this.data = next;
    applyIncrementalIndexAndCacheDiff(previous, next.elements, this.spatialIndex, this.strokePathCache);
    // Committed commands (e.g. a linked note rename) are content even during a hand pan.
    if (persistsToBoard) this.markContentDirty();
  }

  private undo(): void { this.replayEdit("undo"); }
  private redo(): void { this.replayEdit("redo"); }

  private replayEdit(direction: "undo" | "redo"): void {
    if (!this.editingAllowed) return;
    this.settleInputForCommand();
    const persistsToBoard = direction === "undo"
      ? this.edits.peekUndoPersistsToBoard()
      : this.edits.peekRedoPersistsToBoard();
    const next = this.edits[direction](this.data);
    if (!next) return;
    this.acceptCommittedEdit(next, persistsToBoard);
    this.selection.clear();
    if (persistsToBoard) this.scheduleSave();
    this.scheduleRender();
  }

  private toggleMinimap(): void {
    this.minimapView?.toggle();
  }

  private applyBrushPreset(preset: BrushPreset): void {
    const nextBrush: BrushConfig = {
      kind: preset.kind,
      color: preset.color,
      size: preset.size,
      opacity: preset.opacity,
      pressure: preset.pressure
    };
    if (preset.kind !== "highlighter") {
      nextBrush.inkEngine = preset.inkEngine ?? "calligraphy";
      nextBrush.stabilization = preset.stabilization ?? (preset.kind === "pen" ? 0.38 : 0.48);
      nextBrush.taper = preset.taper ?? (preset.kind === "pen" ? 0.65 : 0.15);
    }
    this.plugin.settings.brushes[preset.kind] = nextBrush;
    this.colorSources.set(preset.kind, inferredColorSource(preset.color));
    this.setTool(preset.kind, true);
    this.updateToolButtons();
    if (this.brushPanel && !this.brushPanel.hidden) this.renderBrushPanel();
    void this.plugin.saveSettings();
    this.scheduleRender();
  }

  private onKeyDown(event: KeyboardEvent): void {
    handleBoardKeyDown(event, {
      isTextEditing: () => Boolean(this.textEditorOverlay?.isActive()),
      isInsertMenuOpen: () => Boolean(this.insertMenuEl && !this.insertMenuEl.hidden),
      hideInsertMenu: () => this.hideInsertMenu(),
      isShapeBarOpen: () => Boolean(this.shapeBarEl && !this.shapeBarEl.hidden),
      hideShapeBar: () => this.hideShapeBar(),
      isConnectModeActive: () => this.selectionActions.connectModeActive,
      cancelConnectMode: () => this.selectionActions.cancelConnectMode(),
      quickAddRight: () => this.selectionActions.quickAddConnectedNode("right") !== null,
      editSelectedText: () => this.selectionActions.editSelectedText(),
      stepSelectionFontSize: (direction) => this.selectionActions.stepSelectionFontSize(direction),
      hasSelection: () => this.selection.selectedIds.size > 0,
      hasClipboard: () => this.elementClipboard.length > 0,
      isBoardMenuOpen: () => Boolean(this.boardMenuEl && !this.boardMenuEl.hidden),
      hideBoardMenu: () => this.hideBoardMenu(),
      isPaperMenuOpen: () => Boolean(this.paperMenuEl && !this.paperMenuEl.hidden),
      hidePaperMenu: () => this.hidePaperMenu(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      duplicateSelection: () => this.duplicateSelection(),
      copySelection: () => this.selectionActions.copySelection(),
      pasteCopiedElements: () => this.pasteCopiedElements(),
      groupSelection: () => this.selectionActions.groupSelection(),
      ungroupSelection: () => this.selectionActions.ungroupSelection(),
      deleteSelection: () => this.deleteSelection(),
      clearSelection: () => {
        this.cancelSelection();
        this.selection.clear();
        this.scheduleRender();
      },
      setTool: (tool) => this.setTool(tool)
    });
  }

  private openImagePicker(): void {
    this.imageInput.value = "";
    try {
      if (typeof this.imageInput.showPicker === "function") this.imageInput.showPicker();
      else this.imageInput.click();
    } catch {
      this.imageInput.click();
    }
  }

  private registerImageDropTarget(target: HTMLElement): void {
    this.uiEvents.registerDomEvent(target, "dragover", (event) => this.acceptImageDrop(event));
    this.uiEvents.registerDomEvent(target, "drop", (event) => this.receiveImageDrop(event));
  }

  private registerInputDocumentDropTarget(target: Document): void {
    this.uiEvents.registerDomEvent(target, "dragover", (event) => this.acceptImageDrop(event), { capture: true });
    this.uiEvents.registerDomEvent(target, "drop", (event) => {
      this.receiveImageDrop(event);
      if (event.defaultPrevented) event.stopPropagation();
    }, { capture: true });
  }

  private acceptImageDrop(event: DragEvent): void {
    if (!acceptsFileTransfer(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  private receiveImageDrop(event: DragEvent): void {
    if (!acceptsFileTransfer(event.dataTransfer)) return;
    event.preventDefault();
    const files = imageFilesFromTransfer(event.dataTransfer);
    if (!files.length) {
      new Notice(t("paste.dropFallback"), 5000);
      return;
    }
    void this.importImages(files, this.screenToWorld(this.eventPoint(event)));
  }

  private async importImages(files: File[], placement?: ScreenPoint, expectedSession?: BoardSessionToken): Promise<void> { await this.ioController.importImages(files, placement, expectedSession); }
  private cancelImageImports(session?: BoardSessionToken): void { this.ioController.cancelImports(session); }
  async inspectAndRecoverImages(): Promise<void> { await this.ioController.inspectAndRecoverImages(); }
  async recoverImagePaths(paths: readonly string[], expectedSession?: BoardSessionToken): Promise<void> { await this.ioController.recoverImagePaths(paths, expectedSession); }
  openExportModal(): void { this.ioController.openExportModal(); }
  private async createRepairCopyFromDamaged(): Promise<void> { await this.ioController.createRepairCopyFromDamaged(); }
  async createCompleteBackup(): Promise<void> { await this.ioController.createCompleteBackup(); }

  contentBounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    return unionBounds(this.data.elements);
  }

  private canPersistCameraChange(): boolean {
    if (!this.editingAllowed) return false;
    if (Platform.isPhone && !this.phoneAnnotateMode) return false;
    if (this.syncController.sourceSchemaVersion < this.data.schemaVersion && !this.dirty) return false;
    return true;
  }

  private isActiveHandPan(): boolean {
    return this.tool === "hand" && !this.currentStroke && (this.drawingPointer !== null || this.stylusTouchId !== null);
  }

  private queueSave(): void {
    if (this.lastDirtyReason === "none") this.lastDirtyReason = "edit";
    this.syncController.queueSave();
  }
  private buildRecoveryDraft(): RecoveryTextDraftV1 | undefined {
    const active = this.textEditorOverlay?.hasUnsavedDraft() ? this.textEditorOverlay.peekTypedDraft?.() : null;
    const draft = active ?? this.preservedUncommittedDraft;
    if (!draft) return undefined;
    return {
      elementId: draft.elementId,
      elementType: draft.elementType,
      text: draft.text,
      composing: Boolean(this.textEditorOverlay?.isComposing?.()),
      draftRevision: Math.max(1, this.draftRevisionCounter)
    };
  }

  private isInputOrPreviewActive(): boolean {
    return Boolean(
      this.drawingPointer !== null ||
      this.penPointer !== null ||
      this.stylusTouchId !== null ||
      this.currentStroke !== null ||
      this.selection.dragView !== null
    );
  }

  private handleTextEditorCommit(id: string, nextText: string): boolean {
    const accepted = this.selectionActions.commitTextEdit(id, nextText);
    if (accepted) {
      this.committedDraftRevision = this.draftRevisionCounter;
      this.preservedUncommittedDraft = null;
      this.clearPendingDraftRecoveryCheckpoint();
      // M4-03 (CR57): if text was reverted to original on a clean board, acknowledge the prior persisted draft.
      if (!this.dirty && this.committedDraftRevision > 0 && this.file) {
        const session = this.boardSession.currentForFile(this.file);
        if (session) {
          if (this.plugin.recoveryCoordinator) {
            const scopeKey = this.plugin.recoveryCoordinator.scopeKeyFor(
              this.data.revision.documentId,
              this.recoveryOwnerId,
              String(session.id)
            );
            void this.plugin.recoveryCoordinator.acknowledgeSaved(
              scopeKey,
              this.syncController.revision,
              undefined,
              this.committedDraftRevision
            );
          }
          this.plugin.unsavedRecovery.completeIfResolved(
            `${this.recoveryOwnerId}:${session.id}`,
            this.syncController.revision,
            this.committedDraftRevision
          );
        }
      }
    }
    this.invalidateSceneCache();
    this.scheduleRender();
    this.iosViewportResync.schedulePostEditResync();
    return accepted;
  }

  private clearPendingDraftRecoveryCheckpoint(): void {
    const recovery = this.plugin.recoveryCoordinator;
    const file = this.file;
    const session = file ? this.boardSession.currentForFile(file) : null;
    if (!recovery || !file || !session) return;
    recovery.clearPendingDraftCheckpoint(this.data.revision.documentId, this.recoveryOwnerId, String(session.id));
  }

  private scheduleDraftRecoveryCheckpoint(): void {
    const recovery = this.plugin.recoveryCoordinator;
    const file = this.file;
    const session = file ? this.boardSession.currentForFile(file) : null;
    if (!recovery || !file || !session) return;
    if (this.syncController.protectedBackupPath) return;
    const expectedSession = session;
    const expectedFile = file;
    const scopeKey = recovery.scopeKeyFor(this.data.revision.documentId, this.recoveryOwnerId, String(expectedSession.id));
    recovery.scheduleCheckpoint(
      scopeKey,
      800,
      () => {
        if (!this.boardSession.isCurrent(expectedSession) || this.file !== expectedFile) return null;
        const draft = this.buildRecoveryDraft();
        if (!draft) return null;
        return {
          writerId: this.recoveryOwnerId,
          sessionId: String(expectedSession.id),
          sourcePath: expectedFile.path,
          documentId: this.data.revision.documentId,
          baseRevisionId: this.data.revision.revisionId,
          editRevision: this.syncController.revision,
          sourceSchemaVersion: this.syncController.sourceSchemaVersion,
          reason: "draft",
          raw: serializeBoard(this.data),
          assetPaths: extractSnapshotAssetPaths(this.data),
          draft
        };
      },
      () => this.isInputOrPreviewActive(),
      "draft"
    );
  }

  private captureBackgroundRecovery(reason: "background" | "unload"): void {
    const recovery = this.plugin.recoveryCoordinator;
    const file = this.file;
    const session = file ? this.boardSession.currentForFile(file) : null;
    const hasDraft = Boolean(this.preservedUncommittedDraft || this.textEditorOverlay?.hasUnsavedDraft());
    if (!recovery || !file || !session) return;
    if (!hasDraft && (!this.dirty || !this.canSave || this.conflictDetected)) return;
    void recovery.captureImmediate({
      writerId: this.recoveryOwnerId,
      sessionId: String(session.id),
      sourcePath: file.path,
      documentId: this.data.revision.documentId,
      baseRevisionId: this.data.revision.revisionId,
      editRevision: this.syncController.revision,
      sourceSchemaVersion: this.syncController.sourceSchemaVersion,
      reason,
      raw: serializeBoard(this.data),
      assetPaths: extractSnapshotAssetPaths(this.data),
      draft: this.buildRecoveryDraft()
    });
  }

  private scheduleRecoveryCheckpoint(overrideDelayMs?: number): void {
    const recovery = this.plugin.recoveryCoordinator;
    const file = this.file;
    const session = file ? this.boardSession.currentForFile(file) : null;
    if (!recovery || !file || !session || !this.canSave || this.conflictDetected) return;
    if (this.syncController.protectedBackupPath || this.syncController.loadFailed || this.syncController.damagedRawContent) return;
    // Stagger ordinary recovery checkpoint past saveNow so both never serialize/hash large boards in the same frame.
    const delay = overrideDelayMs ?? (Platform.isTablet ? 4500 : Platform.isPhone ? 3500 : 4000);
    const expectedSession = session;
    const expectedFile = file;
    const scopeKey = recovery.scopeKeyFor(this.data.revision.documentId, this.recoveryOwnerId, String(expectedSession.id));
    recovery.scheduleCheckpoint(
      scopeKey,
      delay,
      () => {
        if (!this.boardSession.isCurrent(expectedSession) || this.file !== expectedFile || !this.dirty || !this.hasPersistentContentDirty) return null;
        return {
          writerId: this.recoveryOwnerId,
          sessionId: String(expectedSession.id),
          sourcePath: expectedFile.path,
          documentId: this.data.revision.documentId,
          baseRevisionId: this.data.revision.revisionId,
          editRevision: this.syncController.revision,
          sourceSchemaVersion: this.syncController.sourceSchemaVersion,
          reason: "checkpoint",
          raw: serializeBoard(this.data),
          assetPaths: extractSnapshotAssetPaths(this.data),
          draft: this.buildRecoveryDraft()
        };
      },
      () => this.isInputOrPreviewActive(),
      "ordinary"
    );
  }

  private isViewportInputActive(): boolean {
    return this.touchPointers.size > 0
      || this.drawingPointer !== null
      || this.penPointer !== null
      || this.stylusTouchId !== null
      || this.currentStroke !== null;
  }

  private scheduleImageAssetRefresh(): void {
    if (this.isViewportInputActive() || this.viewport.cameraInteracting) {
      this.pendingImageRefresh = true;
      return;
    }
    if (this.imageRefreshTimer) return;
    this.imageRefreshTimer = window.setTimeout(() => {
      this.imageRefreshTimer = 0;
      if (this.isViewportInputActive() || this.viewport.cameraInteracting) {
        this.pendingImageRefresh = true;
        return;
      }
      this.pendingImageRefresh = false;
      this.invalidateSceneCache();
      this.scheduleRender();
    }, 50);
  }

  private flushDeferredAfterInput(): void {
    if (this.penPointer === null && this.touchPointers.size === 0) this.cancelCanvasLongPress();
    this.viewport.flushDeferredCameraSettle();
    if (this.pendingImageRefresh && !this.isViewportInputActive() && !this.viewport.cameraInteracting) {
      this.scheduleImageAssetRefresh();
    }
  }

  private scheduleSave(delay = 2500): void {
    if (!this.dirty) return;
    const minDelay = this.useIosTouchEvents ? 3000 : 2500;
    const effectiveDelay = Math.max(delay, minDelay);
    this.syncController.scheduleSave(effectiveDelay);
    if (this.pendingPostInputRecovery && !this.isInputOrPreviewActive()) {
      this.pendingPostInputRecovery = false;
      this.scheduleRecoveryCheckpoint(200);
    } else if (this.hasPersistentContentDirty) {
      this.scheduleRecoveryCheckpoint();
    }
  }

  private markCameraDirty(): void {
    if (!this.canPersistCameraChange()) return;
    this.diagnostics.recordCameraChangeWithoutWrite();
  }

  private markDirty(invalidateScene = true): void {
    if (this.isActiveHandPan()) {
      this.viewport.markCameraInteracting();
      this.markCameraDirty();
      return;
    }
    this.markContentDirty(invalidateScene);
  }

  private markContentDirty(invalidateScene = true): void {
    if (this.currentStroke || this.activeDiagnosticTool) this.lastDirtyReason = "stroke";
    else if (this.lastDirtyReason === "none") this.lastDirtyReason = "edit";
    this.syncController.markDirty(invalidateScene);
    if (this.canSave && !this.conflictDetected) {
      this.hasPersistentContentDirty = true;
      this.persistentContentRevision = this.syncController.revision;
      if (invalidateScene) this.scheduleRecoveryCheckpoint();
    }
  }
  private saveNow() { return this.syncController.saveNow(); }
  checkExternalModify(file: TFile, session: BoardSessionToken) { return this.syncController.checkExternalModify(file, session); }
  protectConflict(reason: string, session: BoardSessionToken, externalContent?: string) { return this.syncController.protectConflict(reason, session, externalContent); }

  private eventPoint(event: MouseEvent | PointerEvent | WheelEvent): ScreenPoint { return this.viewport.eventPoint(event); }
  private screenToWorld(point: ScreenPoint): ScreenPoint { return this.viewport.screenToWorld(point); }

  private makePoint(point: ScreenPoint, event: PointerEvent, fallbackPressure = 0.25): Point {
    return {
      x: point.x,
      y: point.y,
      pressure: event.pressure > 0 ? event.pressure : fallbackPressure,
      time: event.timeStamp
    };
  }
}
