import { App, Component, Notice, Platform, setIcon } from "obsidian";
import { DiagnosticReportModal } from "./board-modals";
import { BUILD_FINGERPRINT, RUNTIME_VERSION, runtimeMatchesManifest } from "../platform/runtime-integrity";
import { diagnosticCounterSnapshot } from "../platform/diagnostic-snapshot";
import { InputFlightRecorder } from "../platform/input-flight-recorder";
import { InputToolMetrics } from "../platform/input-tool-metrics";
import { RenderMetricsSnapshot } from "../rendering/render-metrics";
import { BoardHealthSnapshot } from "../assets/board-health";
import { ImageCacheStats } from "../assets/image-assets";
import { PluginDiagnosticsLog } from "../platform/plugin-diagnostics-log";

export function formatTraceNumber(value: number | undefined, digits: number): string {
  return Number.isFinite(value) ? Number(value).toFixed(digits) : "?";
}

export function formatTraceTarget(target: EventTarget | null): string {
  if (!target || typeof (target as Element).tagName !== "string") return "?";
  const element = target as Element;
  const classes = Array.from(element.classList).slice(0, 2).join(".");
  return `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ""}`;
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
}

const DIAGNOSTIC_GROUPS: ReadonlyArray<{ title: string; labels: readonly string[] }> = [
  {
    title: "环境与画板",
    labels: ["运行/清单版本", "构建标识", "平台与外观", "当前工具/引擎", "画板元素", "编辑/保存状态"]
  },
  {
    title: "存储与性能",
    labels: ["保存计数/耗时", "错误计数", "渲染帧/慢帧", "场景缓存", "主线程最大停顿", "图片缓存/附件"]
  },
  {
    title: "输入与 Pencil",
    labels: ["输入通道", "Apple Pencil", "采样率/压感", "双通道/恢复", "画笔起笔/完成", "画布尺寸"]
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
    header.createDiv({ cls: "infinite-board-freeform-title infinite-board-diagnostics-title", text: "插件诊断与日志" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close infinite-board-diagnostics-close",
      attr: { type: "button", "aria-label": "关闭诊断与日志", title: "关闭" }
    });
    setIcon(close, "x");
    uiEvents.registerDomEvent(close, "click", () => this.callbacks.hide());
    this.bodyEl = this.el.createDiv({ cls: "infinite-board-diagnostics-body" });
    for (const group of DIAGNOSTIC_GROUPS) {
      this.bodyEl.createDiv({ cls: "infinite-board-freeform-section-label", text: group.title });
      const card = this.bodyEl.createDiv({ cls: "infinite-board-freeform-card infinite-board-diagnostics-card" });
      group.labels.forEach((label, idx) => {
        if (idx > 0) card.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        const row = card.createDiv({ cls: "infinite-board-diagnostics-row" });
        row.createSpan({ cls: "infinite-board-diagnostics-key", text: label });
        this.valueEls.set(label, row.createSpan({ cls: "infinite-board-diagnostics-val", text: "--" }));
      });
    }
    this.bodyEl.createDiv({ cls: "infinite-board-freeform-section-label", text: "最近插件事件" });
    const eventCard = this.bodyEl.createDiv({ cls: "infinite-board-freeform-card infinite-board-diagnostics-events-card" });
    this.eventsEl = eventCard.createDiv({ cls: "infinite-board-diagnostics-events" });
    const actions = this.el.createDiv({ cls: "infinite-board-diagnostics-actions" });
    const copy = actions.createEl("button", { cls: "infinite-board-diagnostics-copy", text: "复制完整诊断日志", attr: { type: "button" } });
    const reset = actions.createEl("button", { cls: "infinite-board-diagnostics-btn", text: "清空记录", attr: { type: "button" } });
    this.inputModeButton = actions.createEl("button", { cls: "infinite-board-diagnostics-btn", attr: { type: "button" } });
    copy.addEventListener("click", () => void this.copyReport());
    reset.addEventListener("click", () => this.callbacks.reset());
    this.inputModeButton.addEventListener("click", () => this.callbacks.toggleInputMode());
  }

  update(): void {
    const s = this.callbacks.getSnapshot();
    if (s.activeInputSource !== null || !this.eventsEl) return;
    const ec = s.elementCounts;
    const hitTotal = s.renderMetrics.sceneCacheBuilds + s.renderMetrics.sceneCacheHits;
    const hitRate = hitTotal > 0 ? `${Math.round(s.renderMetrics.sceneCacheHits / hitTotal * 100)}%` : "—";
    const rows: Array<[string, string]> = [
      ["运行/清单版本", `${RUNTIME_VERSION} / ${s.manifestVersion}`],
      ["构建标识", BUILD_FINGERPRINT],
      ["平台与外观", `${diagnosticPlatformSummary()} · ${s.obsidianTheme}/${s.canvasTheme}`],
      ["当前工具/引擎", `${s.activeTool} · ${s.brushEngine}`],
      ["画板元素", `${s.totalElements}（笔${ec.stroke}/图${ec.image}/文${ec.text}/卡${ec.note}/形${ec.shape}）`],
      ["编辑/保存状态", `${s.saveState}${s.conflictDetected ? " · 冲突" : ""}`],
      ["保存计数/耗时", `ok ${s.pluginLog.saveSuccessCount} / err ${s.pluginLog.saveErrorCount} · ${Math.round(s.lastSaveDuration)}/${Math.round(s.maxSaveDuration)}ms`],
      ["错误计数", s.pluginLog.errorCount > 0 ? `${s.pluginLog.errorCount}（${s.pluginLog.lastError.slice(0, 22)}）` : "0"],
      ["渲染帧/慢帧", `${s.renderMetrics.renderFrames} · max ${s.renderMetrics.maxRenderDurationMs.toFixed(1)}ms (>50:${s.renderMetrics.slowFrames50})`],
      ["场景缓存", `${hitRate}（建${s.renderMetrics.sceneCacheBuilds}/命${s.renderMetrics.sceneCacheHits}）`],
      ["主线程最大停顿", `${Math.round(s.maxEventLoopDelay)} ms`],
      ["图片缓存/附件", `${s.imageCache.entries}张 · 缺${s.health?.missingImages ?? 0}`],
      ["输入通道", s.useIosTouchEvents ? (s.iosInputMode === "pointer-capture" ? "iPad Pointer Capture" : "原生 Touch（旧）") : "Pointer Events"],
      ["Apple Pencil", s.pencilDetected ? "已检测到" : "未检测到"],
      ["采样率/压感", `${s.sampleRate}/s · ${s.lastPressure.toFixed(2)}`],
      ["双通道/恢复", `P${s.penPointerStarts}/T${s.stylusTouchStarts} · 回${s.orphanedStylusRecoveries}`],
      ["画笔起笔/完成", s.inputToolMetrics.compactSummary()],
      ["画布尺寸", `${s.viewport} @${Math.min(window.devicePixelRatio || 1, 3).toFixed(1)}×`]
    ];
    for (const [label, value] of rows) {
      this.valueEls.get(label)?.setText(value);
    }
    const latest = s.pluginLog.orderedEntries(6).map((e) => `[${e.category}] ${e.event}${e.detail ? ` · ${e.detail}` : ""}`);
    this.eventsEl.setText(latest.length ? latest.join("\n") : (s.recentPointerEvents.slice(-4).join("\n") || "尚无事件记录"));
    this.inputModeButton.hidden = !s.useIosTouchEvents;
    this.inputModeButton.setText(s.iosInputMode === "pointer-capture" ? "切换旧原生 Touch" : "切换 Pointer Capture");
  }

  private async copyReport(): Promise<void> {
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
    const report = s.pluginLog.formatReport({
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
        visibility: document.visibilityState,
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
      inputTraceLines: s.inputTrace.tailLines(80)
    });
    try {
      await navigator.clipboard.writeText(report);
      new Notice("完整诊断日志已复制，请直接粘贴发给我。", 3500);
    } catch (error) {
      console.error("Infinite Board: diagnostic copy failed", error);
      new DiagnosticReportModal(this.app, report).open();
      new Notice("自动复制失败，已打开可手动复制的日志。", 4500);
    }
  }
}
