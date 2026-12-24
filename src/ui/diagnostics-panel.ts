import { App, Component, Notice, Platform, setIcon } from "obsidian";
import { DiagnosticReportModal } from "./board-modals";
import { BUILD_FINGERPRINT, RUNTIME_VERSION, runtimeMatchesManifest } from "../platform/runtime-integrity";
import { diagnosticCounterSnapshot } from "../platform/diagnostic-snapshot";
import { InputFlightRecorder } from "../platform/input-flight-recorder";
import { InputToolMetrics } from "../platform/input-tool-metrics";
import { RenderMetricsSnapshot } from "../rendering/render-metrics";
import { BoardHealthSnapshot } from "../assets/board-health";
import { ImageCacheStats } from "../assets/image-assets";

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
  totalElements: number;
  totalPoints: number;
  renderMetrics: RenderMetricsSnapshot;
  recentPointerEvents: string[];
  historyUsage: { undoCount: number; redoCount: number; estimatedBytes: number };
  imageCache: Readonly<ImageCacheStats>;
  health: BoardHealthSnapshot | null;
  inputTrace: InputFlightRecorder;
  inputToolMetrics: InputToolMetrics;
}

const DIAGNOSTIC_LABELS = [
  "Apple Pencil", "iOS输入通道", "最近输入", "压感", "采样率", "合并采样", "原始点", "平滑轮廓",
  "触摸点", "Pencil 双通道", "Touch 接管", "Pointer 后备完成", "触笔状态自动回收", "当前输入状态",
  "主线程最大停顿", "最近/最长保存", "飞行记录", "输入隔离", "运行/清单版本", "滚动（输入/宿主）",
  "宿主起笔", "Scribble 防护", "Move 恢复起笔", "Touch 后备起笔", "画笔起笔/完成", "呈现恢复帧",
  "渲染帧/最慢帧", "场景缓存构建/命中", "最慢缓存构建", "最近命中", "画布尺寸", "像素倍率"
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
    const header = this.el.createDiv({ cls: "infinite-board-diagnostics-header" });
    header.createDiv({ cls: "infinite-board-diagnostics-title", text: "iPad 输入诊断" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-diagnostics-close",
      attr: { type: "button", "aria-label": "隐藏输入诊断", title: "隐藏输入诊断" }
    });
    setIcon(close, "x");
    uiEvents.registerDomEvent(close, "click", () => this.callbacks.hide());
    this.bodyEl = this.el.createDiv({ cls: "infinite-board-diagnostics-body" });
    for (const label of DIAGNOSTIC_LABELS) {
      const row = this.bodyEl.createDiv({ cls: "infinite-board-diagnostics-row" });
      row.createSpan({ text: label });
      this.valueEls.set(label, row.createSpan({ text: "--" }));
    }
    this.eventsEl = this.bodyEl.createDiv({ cls: "infinite-board-diagnostics-events" });
    const actions = this.el.createDiv({ cls: "infinite-board-diagnostics-actions" });
    const copy = actions.createEl("button", { cls: "mod-cta infinite-board-diagnostics-copy", text: "复制诊断日志", attr: { type: "button" } });
    const reset = actions.createEl("button", { text: "开始新记录", attr: { type: "button" } });
    const hide = actions.createEl("button", { text: "关闭诊断", attr: { type: "button", "aria-label": "关闭输入诊断" } });
    this.inputModeButton = actions.createEl("button", { attr: { type: "button" } });
    copy.addEventListener("click", () => void this.copyReport());
    reset.addEventListener("click", () => this.callbacks.reset());
    hide.addEventListener("click", () => this.callbacks.hide());
    this.inputModeButton.addEventListener("click", () => this.callbacks.toggleInputMode());
  }

  update(): void {
    const s = this.callbacks.getSnapshot();
    if (s.activeInputSource !== null || !this.eventsEl) return;
    const rows: Array<[string, string]> = [
      ["Apple Pencil", s.pencilDetected ? "已检测到" : "尚未检测到"],
      ["iOS输入通道", s.useIosTouchEvents ? (s.iosInputMode === "pointer-capture" ? "Canvas Pointer Capture" : (s.iosStylusTouchConfirmed ? "原生 Stylus Touch（旧）" : "原生 Touch（旧）")) : "Pointer Events"],
      ["最近输入", s.lastInputType],
      ["压感", s.lastPressure.toFixed(3)],
      ["采样率", `${s.sampleRate} 点/秒`],
      ["合并采样", `${s.coalescedSamples} 点`],
      ["原始点", `${s.currentStrokePoints}`],
      ["平滑轮廓", `${s.lastOutlinePointCount} 点`],
      ["触摸点", `${s.touchPointerCount}`],
      ["Pencil 双通道", `P ${s.penPointerStarts} / T ${s.stylusTouchStarts}`],
      ["Touch 接管", `${s.stylusHandoffs} 次`],
      ["Pointer 后备完成", `${s.pointerFallbackStrokes} 笔`],
      ["触笔状态自动回收", `${s.orphanedStylusRecoveries} 次`],
      ["当前输入状态", `${s.activeInputSource ?? "空闲"} / ${s.stylusTouchId ?? "-"}`],
      ["主线程最大停顿", `${Math.round(s.maxEventLoopDelay)} ms`],
      ["最近/最长保存", `${Math.round(s.lastSaveDuration)} / ${Math.round(s.maxSaveDuration)} ms`],
      ["飞行记录", `${s.inputTrace.size} 条`],
      ["输入隔离", s.hasInputFrame ? "iPad 子文档" : "主文档"],
      ["运行/清单版本", `${RUNTIME_VERSION} / ${s.manifestVersion}`],
      ["构建标识", BUILD_FINGERPRINT],
      ["滚动（输入/宿主）", `${s.inputDocumentScrolls} / ${s.hostDocumentScrolls}`],
      ["宿主起笔", `${s.hostDocumentPenStarts} 次`],
      ["Scribble 防护", `${s.scribbleTouchCancels} 个 Touch 阶段`],
      ["Move 恢复起笔", `${s.recoveredPointerStarts} 次`],
      ["Touch 后备起笔", `${s.stylusTouchFallbackStarts} 次`],
      ["画笔起笔/完成", s.inputToolMetrics.compactSummary()],
      ["呈现恢复帧", `${s.presentationRecoveryFrames} 帧`],
      ["渲染帧/最慢帧", `${s.renderMetrics.renderFrames} / ${s.renderMetrics.maxRenderDurationMs.toFixed(1)} ms`],
      ["场景缓存构建/命中", `${s.renderMetrics.sceneCacheBuilds} / ${s.renderMetrics.sceneCacheHits}`],
      ["最慢缓存构建", `${s.renderMetrics.maxSceneCacheBuildDurationMs.toFixed(1)} ms`],
      ["最近命中", s.lastHitTarget],
      ["画布尺寸", s.viewport],
      ["像素倍率", `${Math.min(window.devicePixelRatio || 1, 3).toFixed(2)}×`]
    ];
    for (const [label, value] of rows) {
      this.valueEls.get(label)?.setText(value);
    }
    this.eventsEl.setText(s.recentPointerEvents.slice(-4).join("\n") || "尚无输入事件");
    this.inputModeButton.setText(s.iosInputMode === "pointer-capture" ? "切换到原生 Touch（旧）" : "切换到新 Pointer");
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
    const report = s.inputTrace.report({
      manifestVersion: s.manifestVersion,
      runtimeVersion: RUNTIME_VERSION,
      buildFingerprint: BUILD_FINGERPRINT,
      iosApp: s.useIosTouchEvents,
      iosInputMode: s.iosInputMode,
      inputDocument: s.hasInputFrame ? "isolated-child" : "host",
      runtimeMatchesManifest: runtimeMatchesManifest(s.manifestVersion),
      platform: diagnosticPlatformSummary(),
      viewport: s.clientSize,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 3),
      visibility: document.visibilityState,
      orientation: screen.orientation?.type ?? "unknown",
      elements: s.totalElements,
      points: s.totalPoints,
      historyUndoCount: s.historyUsage.undoCount,
      historyRedoCount: s.historyUsage.redoCount,
      historyEstimatedBytes: s.historyUsage.estimatedBytes,
      imageCacheEntries: s.imageCache.entries,
      imageCacheEstimatedBytes: s.imageCache.estimatedBytes,
      imageCacheVisibleEntries: s.imageCache.visibleEntries,
      imagePendingRetries: s.imageCache.pendingRetries,
      boardBytes: s.health?.boardBytes ?? 0,
      referencedImages: s.health?.referencedImages ?? 0,
      missingImages: s.health?.missingImages ?? 0,
      unlinkedImages: s.health?.unlinkedPaths.length ?? 0,
      pencilConfirmed: s.iosStylusTouchConfirmed,
      ...counters,
      renderFrames: s.renderMetrics.renderFrames,
      maxRenderDurationMs: Number(s.renderMetrics.maxRenderDurationMs.toFixed(1)),
      sceneCacheBuilds: s.renderMetrics.sceneCacheBuilds,
      sceneCacheHits: s.renderMetrics.sceneCacheHits,
      maxSceneCacheBuildDurationMs: Number(s.renderMetrics.maxSceneCacheBuildDurationMs.toFixed(1)),
      toolInputMetrics: s.inputToolMetrics.reportSummary(),
      lastHitTarget: s.lastHitTarget
    });
    try {
      await navigator.clipboard.writeText(report);
      new Notice("输入诊断日志已复制，请直接粘贴发给我。", 3500);
    } catch (error) {
      console.error("Infinite Board: diagnostic copy failed", error);
      new DiagnosticReportModal(this.app, report).open();
      new Notice("自动复制失败，已打开可手动复制的日志。", 4500);
    }
  }
}
