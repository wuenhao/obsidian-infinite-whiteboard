import { App, Component, Notice, Platform, setIcon } from "obsidian";
import { MessageKey, t } from "../i18n";
import { resolveDocument } from "../platform/dom-guards";
import { DiagnosticReportModal } from "./board-modals";
import { BUILD_FINGERPRINT, RUNTIME_VERSION, runtimeMatchesManifest } from "../platform/runtime-integrity";
import { diagnosticCounterSnapshot } from "../platform/diagnostic-snapshot";
import { InputFlightRecorder } from "../platform/input-flight-recorder";
import { InputToolMetrics } from "../platform/input-tool-metrics";
import { RenderMetricsSnapshot } from "../rendering/render-metrics";
import { BoardHealthSnapshot } from "../assets/board-health";
import { ImageCacheStats } from "../assets/image-assets";
import {
  formatShareableIssueReport,
  GITHUB_ISSUES_NEW_URL,
  PluginDiagnosticsLog
} from "../platform/plugin-diagnostics-log";

export function formatTraceNumber(value: number | undefined, digits: number): string {
  return Number.isFinite(value) ? Number(value).toFixed(digits) : "?";
}

const TRACE_TAGS = new Set(["CANVAS", "BUTTON", "INPUT", "TEXTAREA", "DIV", "SPAN", "BODY", "HTML", "IFRAME", "svg", "path"]);

export function formatTraceTarget(target: EventTarget | null): string {
  // Document-wide scroll and hit tests may target unrelated notes with user-defined CSS classes.
  const tag = (target as Element | null)?.tagName;
  return tag && TRACE_TAGS.has(tag) ? tag.toLowerCase() : "?";
}

export function formatTouchDetails(event: TouchEvent): string {
  const describe = (list: TouchList): string => Array.from(list).slice(0, 5).map((item) => {
    const touch = item as Touch & { touchType?: string };
    return `${touch.identifier}:${touch.touchType ?? "?"}:r${formatTraceNumber(touch.radiusX, 1)}/${formatTraceNumber(touch.radiusY, 1)}:f${formatTraceNumber(touch.force, 3)}`;
  }).join(",") || "-";
  return `touches=[${describe(event.touches)}] changed=[${describe(event.changedTouches)}] target=${formatTraceTarget(event.target)} ts=${formatTraceNumber(event.timeStamp, 1)}`;
}

export function diagnosticPlatformSummary(): string {
  const mode = Platform.isDesktopApp
    ? "desktop-app"
    : Platform.isMobileApp
      ? "mobile-app"
      : Platform.isDesktop
        ? "desktop"
        : "mobile";
  const os = Platform.isIosApp
    ? "ios"
    : Platform.isAndroidApp
      ? "android"
      : Platform.isMacOS
        ? "macos"
        : Platform.isWin
          ? "windows"
          : Platform.isLinux
            ? "linux"
            : "unknown";
  const screen = Platform.isTablet ? "tablet" : Platform.isPhone ? "phone" : "screen";
  return `${mode}/${os}/${screen}${Platform.isSafari ? "/safari" : ""}`;
}

export interface DiagnosticsSnapshotInput {
  manifestVersion: string;
  channelId: string;
  useIosTouchEvents: boolean;
  iosInputMode: "pointer-capture" | "native-touch";
  iosStylusTouchConfirmed: boolean;
  hasInputFrame: boolean;
  pencilDetected: boolean;
  lastInputType: string;
  lastPressure: number;
  sampleRate: number;
  coalescedSamples: number;
  currentStrokePoints: number;
  lastOutlinePointCount: number;
  touchPointerCount: number;
  penPointerStarts: number;
  stylusTouchStarts: number;
  stylusHandoffs: number;
  pointerFallbackStrokes: number;
  orphanedStylusRecoveries: number;
  activeInputSource: "pointer" | "touch" | null;
  stylusTouchId: number | null;
  maxEventLoopDelay: number;
  lastSaveDuration: number;
  maxSaveDuration: number;
  inputDocumentScrolls: number;
  hostDocumentScrolls: number;
  hostDocumentPenStarts: number;
  scribbleTouchCancels: number;
  recoveredPointerStarts: number;
  stylusTouchFallbackStarts: number;
  presentationRecoveryFrames: number;
  lastHitTarget: string;
  viewport: string;
  clientSize: string;
  schemaVersion: number;
  revisionGeneration: number;
  totalElements: number;
  totalPoints: number;
  elementCounts: { stroke: number; image: number; text: number; note: number; shape: number };
  saveState: string;
  canSave: boolean;
  editingAllowed: boolean;
  conflictDetected: boolean;
  obsidianTheme: string;
  canvasTheme: string;
  paperSummary: string;
  activeTool: string;
  brushEngine: string;
  holdToShape: boolean;
  uiScale: string;
  shapeBarDock: string;
  renderMetrics: RenderMetricsSnapshot;
  recentPointerEvents: string[];
  historyUsage: { undoCount: number; redoCount: number; estimatedBytes: number };
  imageCache: Readonly<ImageCacheStats>;
  health: BoardHealthSnapshot | null;
  inputTrace: InputFlightRecorder;
  inputToolMetrics: InputToolMetrics;
  pluginLog: PluginDiagnosticsLog;
  pluginTelemetry?: {
    settingsDiskWrites: number;
    settingsWritesSkippedUnchanged: number;
    lastSettingsSaveMs: number;
    previousSessionErrors?: readonly string[];
  };
}

const DIAGNOSTIC_GROUPS: ReadonlyArray<{ titleKey: MessageKey; labelKeys: readonly MessageKey[] }> = [
  {
    titleKey: "diag.groupEnv",
    labelKeys: ["diag.kVersion", "diag.kBuild", "diag.kPlatform", "diag.kTool", "diag.kElements", "diag.kState"]
  },
  {
    titleKey: "diag.groupPerf",
    labelKeys: ["diag.kSaves", "diag.kErrors", "diag.kFrames", "diag.kCache", "diag.kLoop", "diag.kImages"]
  },
  {
    titleKey: "diag.groupInput",
    labelKeys: ["diag.kChannel", "diag.kPencil", "diag.kSample", "diag.kDual", "diag.kStroke", "diag.kViewport"]
  }
];

export class BoardDiagnosticsPanel {
  private readonly valueEls = new Map<string, HTMLElement>();
  private bodyEl!: HTMLElement;
  private eventsEl!: HTMLElement;
  private inputModeButton!: HTMLButtonElement;

  constructor(
    private readonly el: HTMLElement,
    private readonly app: App,
    private readonly callbacks: {
      hide(): void;
      reset(): void;
      toggleInputMode(): void;
      getSnapshot(): DiagnosticsSnapshotInput;
    }
  ) {}

  build(uiEvents: Component): void {
    this.valueEls.clear();
    this.el.empty();
    const header = this.el.createDiv({ cls: "infinite-board-freeform-header infinite-board-diagnostics-header" });
    header.createDiv({ cls: "infinite-board-freeform-title infinite-board-diagnostics-title", text: t("diag.title") });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close infinite-board-diagnostics-close",
      attr: { type: "button", "aria-label": t("diag.closeAria"), title: t("common.close") }
    });
    setIcon(close, "x");
    uiEvents.registerDomEvent(close, "click", () => this.callbacks.hide());
    this.bodyEl = this.el.createDiv({ cls: "infinite-board-diagnostics-body" });
    for (const group of DIAGNOSTIC_GROUPS) {
      this.bodyEl.createDiv({ cls: "infinite-board-freeform-section-label", text: t(group.titleKey) });
      const card = this.bodyEl.createDiv({ cls: "infinite-board-freeform-card infinite-board-diagnostics-card" });
      group.labelKeys.forEach((labelKey, idx) => {
        if (idx > 0) card.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        const row = card.createDiv({ cls: "infinite-board-diagnostics-row" });
        row.createSpan({ cls: "infinite-board-diagnostics-key", text: t(labelKey) });
        this.valueEls.set(labelKey, row.createSpan({ cls: "infinite-board-diagnostics-val", text: "--" }));
      });
    }
    this.bodyEl.createDiv({ cls: "infinite-board-freeform-section-label", text: t("diag.eventsSection") });
    const eventCard = this.bodyEl.createDiv({ cls: "infinite-board-freeform-card infinite-board-diagnostics-events-card" });
    this.eventsEl = eventCard.createDiv({ cls: "infinite-board-diagnostics-events" });
    const actions = this.el.createDiv({ cls: "infinite-board-diagnostics-actions" });
    const copy = actions.createEl("button", { cls: "infinite-board-diagnostics-copy", text: t("diag.copyBtn"), attr: { type: "button" } });
    const issue = actions.createEl("button", { cls: "infinite-board-diagnostics-issue", text: t("diag.issueBtn"), attr: { type: "button" } });
    const reset = actions.createEl("button", { cls: "infinite-board-diagnostics-btn", text: t("diag.resetBtn"), attr: { type: "button" } });
    this.inputModeButton = actions.createEl("button", { cls: "infinite-board-diagnostics-btn", attr: { type: "button" } });
    copy.addEventListener("click", () => void this.copyReport(false));
    issue.addEventListener("click", () => void this.copyReport(true));
    reset.addEventListener("click", () => this.callbacks.reset());
    this.inputModeButton.addEventListener("click", () => this.callbacks.toggleInputMode());
  }

  update(): void {
    const s = this.callbacks.getSnapshot();
    if (s.activeInputSource !== null || !this.eventsEl) return;
    const ec = s.elementCounts;
    const hitTotal = s.renderMetrics.sceneCacheBuilds + s.renderMetrics.sceneCacheHits;
    const hitRate = hitTotal > 0 ? `${Math.round(s.renderMetrics.sceneCacheHits / hitTotal * 100)}%` : "—";
    const rows: Array<[MessageKey, string]> = [
      ["diag.kVersion", `${RUNTIME_VERSION} / ${s.manifestVersion}`],
      ["diag.kBuild", BUILD_FINGERPRINT],
      ["diag.kPlatform", `${diagnosticPlatformSummary()} · ${s.obsidianTheme}/${s.canvasTheme}`],
      ["diag.kTool", `${s.activeTool} · ${s.brushEngine}`],
      ["diag.kElements", t("diag.elementsSummary", { total: s.totalElements, stroke: ec.stroke, image: ec.image, text: ec.text, note: ec.note, shape: ec.shape })],
      ["diag.kState", `${s.saveState}${s.conflictDetected ? t("diag.conflictTag") : ""}`],
      ["diag.kSaves", `B:${s.pluginLog.saveSuccessCount}/${s.pluginLog.saveErrorCount} · S:${s.pluginTelemetry?.settingsDiskWrites ?? 0} · ${Math.round(s.lastSaveDuration)}/${Math.round(s.maxSaveDuration)}ms`],
      ["diag.kErrors", s.pluginLog.errorCount > 0 ? `${s.pluginLog.errorCount} (${s.pluginLog.lastError.slice(0, 22)})` : "0"],
      ["diag.kFrames", `${s.renderMetrics.renderFrames} · max ${s.renderMetrics.maxRenderDurationMs.toFixed(1)}ms (>50:${s.renderMetrics.slowFrames50})`],
      ["diag.kCache", t("diag.cacheSummary", { rate: hitRate, builds: s.renderMetrics.sceneCacheBuilds, hits: s.renderMetrics.sceneCacheHits })],
      ["diag.kLoop", `${Math.round(s.maxEventLoopDelay)} ms`],
      ["diag.kImages", t("diag.imagesSummary", { entries: s.imageCache.entries, missing: s.health?.missingImages ?? 0 })],
      ["diag.kChannel", s.useIosTouchEvents ? (s.iosInputMode === "pointer-capture" ? "iPad Pointer Capture" : t("diag.channelNativeTouch")) : "Pointer Events"],
      ["diag.kPencil", s.pencilDetected ? t("diag.detected") : t("diag.notDetected")],
      ["diag.kSample", `${s.sampleRate}/s · ${s.lastPressure.toFixed(2)}`],
      ["diag.kDual", t("diag.dualSummary", { pen: s.penPointerStarts, touch: s.stylusTouchStarts, recover: s.orphanedStylusRecoveries })],
      ["diag.kStroke", s.inputToolMetrics.compactSummary()],
      ["diag.kViewport", `${s.viewport} @${Math.min(window.devicePixelRatio || 1, 3).toFixed(1)}×`]
    ];
    for (const [labelKey, value] of rows) {
      this.valueEls.get(labelKey)?.setText(value);
    }
    const latest = s.pluginLog.orderedEntries(6).map((e) => `[${e.category}] ${e.event}${e.detail ? ` · ${e.detail}` : ""}`);
    this.eventsEl.setText(latest.length ? latest.join("\n") : (s.recentPointerEvents.slice(-4).join("\n") || t("diag.eventsEmpty")));
    this.inputModeButton.hidden = !s.useIosTouchEvents;
    this.inputModeButton.setText(s.iosInputMode === "pointer-capture" ? t("diag.toggleNativeTouch") : t("diag.togglePointerCapture"));
  }

  buildReport(): string {
    const s = this.callbacks.getSnapshot();
    const counters = diagnosticCounterSnapshot({
      orphanRecoveries: s.orphanedStylusRecoveries,
      inputDocumentScrolls: s.inputDocumentScrolls,
      hostDocumentScrolls: s.hostDocumentScrolls,
      hostDocumentPenStarts: s.hostDocumentPenStarts,
      scribbleTouchCancels: s.scribbleTouchCancels,
      recoveredPointerStarts: s.recoveredPointerStarts,
      stylusTouchFallbackStarts: s.stylusTouchFallbackStarts,
      presentationRecoveryFrames: s.presentationRecoveryFrames,
      maxEventLoopDelayMs: s.maxEventLoopDelay,
      lastSaveMs: s.lastSaveDuration,
      maxSaveMs: s.maxSaveDuration
    });
    const hitTotal = s.renderMetrics.sceneCacheBuilds + s.renderMetrics.sceneCacheHits;
    return s.pluginLog.formatReport({
      startedAt: s.pluginLog.startedAt,
      environment: {
        channelId: s.channelId,
        manifestVersion: s.manifestVersion,
        runtimeVersion: RUNTIME_VERSION,
        buildFingerprint: BUILD_FINGERPRINT,
        runtimeMatchesManifest: runtimeMatchesManifest(s.manifestVersion),
        platform: diagnosticPlatformSummary(),
        viewport: s.clientSize,
        pixelRatio: Number(Math.min(window.devicePixelRatio || 1, 3).toFixed(2)),
        visibility: resolveDocument(this.el)?.visibilityState ?? "unknown",
        orientation: screen.orientation?.type ?? "unknown",
        obsidianTheme: s.obsidianTheme,
        canvasTheme: s.canvasTheme,
        paper: s.paperSummary,
        activeTool: s.activeTool,
        brushEngine: s.brushEngine,
        holdToShape: s.holdToShape,
        uiScale: s.uiScale,
        shapeBarDock: s.shapeBarDock
      },
      boardAndStorage: {
        schemaVersion: s.schemaVersion,
        revisionGeneration: s.revisionGeneration,
        totalElements: s.totalElements,
        strokes: s.elementCounts.stroke,
        totalPoints: s.totalPoints,
        images: s.elementCounts.image,
        texts: s.elementCounts.text,
        noteCards: s.elementCounts.note,
        shapes: s.elementCounts.shape,
        saveState: s.saveState,
        canSave: s.canSave,
        editingAllowed: s.editingAllowed,
        conflictDetected: s.conflictDetected,
        saveSuccessCount: s.pluginLog.saveSuccessCount,
        saveErrorCount: s.pluginLog.saveErrorCount,
        lastSaveError: s.pluginLog.lastSaveError,
        lastSaveMs: counters.lastSaveMs,
        maxSaveMs: counters.maxSaveMs,
        undoCount: s.historyUsage.undoCount,
        redoCount: s.historyUsage.redoCount,
        historyEstimatedBytes: s.historyUsage.estimatedBytes,
        boardBytes: s.health?.boardBytes ?? 0,
        imageCacheEntries: s.imageCache.entries,
        imageCacheEstimatedBytes: s.imageCache.estimatedBytes,
        imageCacheVisibleEntries: s.imageCache.visibleEntries,
        imagePendingRetries: s.imageCache.pendingRetries,
        referencedImages: s.health?.referencedImages ?? 0,
        missingImages: s.health?.missingImages ?? 0,
        unlinkedImages: s.health?.unlinkedPaths.length ?? 0
      },
      syncAndWrites: {
        autoSaveDebounceMs: s.useIosTouchEvents ? 3000 : 2500,
        settingsSaveDebounceMs: 1000,
        cameraOnlySavesEnabled: false,
        boardDiskWrites: s.pluginLog.saveSuccessCount,
        boardWriteErrors: s.pluginLog.saveErrorCount,
        lastWriteReason: s.pluginLog.lastWriteReason,
        cameraMovesWithoutDiskWrite: s.pluginLog.cameraChangesSuppressed,
        settingsDiskWrites: s.pluginTelemetry?.settingsDiskWrites ?? 0,
        settingsWritesSkippedUnchanged: s.pluginTelemetry?.settingsWritesSkippedUnchanged ?? 0,
        lastSettingsSaveMs: Math.round(s.pluginTelemetry?.lastSettingsSaveMs ?? 0),
        externalModifyEvents: s.pluginLog.externalModifyCount,
        externalModifyIgnoredSelf: s.pluginLog.externalModifyIgnoredCount,
        externalReloads: s.pluginLog.externalReloadCount,
        conflictsDetected: s.pluginLog.conflictCount
      },
      performance: {
        renderFrames: s.renderMetrics.renderFrames,
        maxRenderDurationMs: Number(s.renderMetrics.maxRenderDurationMs.toFixed(1)),
        slowFrames50ms: s.renderMetrics.slowFrames50,
        slowFrames120ms: s.renderMetrics.slowFrames120,
        sceneCacheBuilds: s.renderMetrics.sceneCacheBuilds,
        sceneCacheHits: s.renderMetrics.sceneCacheHits,
        sceneCacheHitRate: hitTotal > 0 ? `${Math.round(s.renderMetrics.sceneCacheHits / hitTotal * 100)}%` : "n/a",
        maxSceneCacheBuildDurationMs: Number(s.renderMetrics.maxSceneCacheBuildDurationMs.toFixed(1)),
        maxEventLoopDelayMs: counters.maxEventLoopDelayMs
      },
      input: {
        iosApp: s.useIosTouchEvents,
        iosInputMode: s.iosInputMode,
        inputDocument: s.hasInputFrame ? "isolated-child" : "host",
        pencilDetected: s.pencilDetected,
        pencilConfirmed: s.iosStylusTouchConfirmed,
        penPointerStarts: s.penPointerStarts,
        stylusTouchStarts: s.stylusTouchStarts,
        stylusHandoffs: s.stylusHandoffs,
        pointerFallbackStrokes: s.pointerFallbackStrokes,
        orphanRecoveries: counters.orphanRecoveries,
        scribbleTouchCancels: counters.scribbleTouchCancels,
        recoveredPointerStarts: counters.recoveredPointerStarts,
        stylusTouchFallbackStarts: counters.stylusTouchFallbackStarts,
        presentationRecoveryFrames: counters.presentationRecoveryFrames,
        inputDocumentScrolls: counters.inputDocumentScrolls,
        hostDocumentScrolls: counters.hostDocumentScrolls,
        hostDocumentPenStarts: counters.hostDocumentPenStarts,
        toolInputMetrics: s.inputToolMetrics.reportSummary(),
        lastHitTarget: s.lastHitTarget
      },
      previousSessionErrors: s.pluginTelemetry?.previousSessionErrors,
      inputTraceLines: s.inputTrace.tailLines(80)
    });
  }

  async copyReport(openIssue = false): Promise<void> {
    const shareable = formatShareableIssueReport(this.buildReport(), t("diag.sharePrompt"));
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard-unavailable");
      await navigator.clipboard.writeText(shareable);
      new Notice(openIssue ? t("diag.copiedIssueNotice") : t("diag.copiedNotice"), 3800);
      if (openIssue) {
        window.open(GITHUB_ISSUES_NEW_URL, "_blank", "noopener");
      }
    } catch (error) {
      console.error("Infinite Board: diagnostic copy failed", error);
      new DiagnosticReportModal(this.app, shareable).open();
      new Notice(t("diag.copyFailedNotice"), 4500);
    }
  }
}
