import { App, Component } from "obsidian";
import { resolveDocument } from "../platform/dom-guards";
import { t } from "../i18n";
import { IosInputMode } from "../platform/stylus";
import { InputFlightRecorder } from "../platform/input-flight-recorder";
import { DiagnosticCategory, PluginDiagnosticsLog } from "../platform/plugin-diagnostics-log";
import { InputToolMetrics, TrackedInputTool } from "../platform/input-tool-metrics";
import { BoardHealthSnapshot } from "../assets/board-health";
import { BoardHistory } from "../history/board-history";
import { BoardAssetCoordinator } from "../assets/board-asset-coordinator";
import { SceneRenderer } from "../rendering/scene-renderer";
import { BoardData, Stroke, Tool } from "../model/types";
import { BoardDiagnosticsPanel, formatTouchDetails, formatTraceNumber, formatTraceTarget } from "../ui/diagnostics-panel";
import { RapidTapSequence } from "../ui/rapid-tap-sequence";

export interface InputDiagnosticsHost {
  readonly app: App;
  getManifestVersion(): string;
  getChannelId?(): string;
  getUseIosTouchEvents(): boolean;
  getIosInputMode(): IosInputMode;
  getIosStylusTouchConfirmed(): boolean;
  hasInputFrame(): boolean;
  getCanvas(): HTMLCanvasElement | undefined;
  getData(): BoardData;
  getTouchPointerCount(): number;
  getActiveInputSource(): "pointer" | "touch" | null;
  getStylusTouchId(): number | null;
  getDrawingPointer(): number | null;
  getPenPointer(): number | null;
  getCurrentStroke(): Stroke | null;
  getTool(): Tool;
  isDirty(): boolean;
  isSaving(): boolean;
  getRuntimeMeta?(): {
    saveState: string;
    canSave: boolean;
    editingAllowed: boolean;
    conflictDetected: boolean;
    obsidianTheme: string;
    canvasTheme: string;
    paperSummary: string;
    brushEngine: string;
    holdToShape: boolean;
    uiScale: string;
    shapeBarDock: string;
  };
  getSceneRenderer(): SceneRenderer;
  getHistory(): BoardHistory;
  getBoardAssets(): BoardAssetCoordinator;
  getBoardHealth(): BoardHealthSnapshot | null;
  getPluginTelemetry?(): {
    settingsDiskWrites: number;
    settingsWritesSkippedUnchanged: number;
    lastSettingsSaveMs: number;
    previousSessionErrors?: readonly string[];
  };
  toggleIosInputMode(): void;
}

export class InputDiagnosticsTracker {
  panel: BoardDiagnosticsPanel | null = null;
  readonly statusTaps = new RapidTapSequence(5, 1500);
  diagnosticsVisible = false;
  diagnosticTimer = 0;
  lastDiagnosticUpdate = 0;
  lastInputType = "";
  pencilDetected = false;
  lastPressure = 0;
  sampleRate = 0;
  lastSampleTime = 0;
  coalescedSamples = 0;
  lastOutlinePointCount = 0;
  recentPointerEvents: string[] = [];
  penPointerStarts = 0;
  stylusTouchStarts = 0;
  stylusHandoffs = 0;
  pointerFallbackStrokes = 0;
  orphanedStylusRecoveries = 0;
  maxEventLoopDelay = 0;
  lastSaveDuration = 0;
  maxSaveDuration = 0;
  inputDocumentScrolls = 0;
  hostDocumentScrolls = 0;
  hostDocumentPenStarts = 0;
  scribbleTouchCancels = 0;
  recoveredPointerStarts = 0;
  stylusTouchFallbackStarts = 0;
  presentationRecoveryFrames = 0;
  lastHitTarget = "--";
  readonly inputTrace = new InputFlightRecorder();
  readonly pluginLog = new PluginDiagnosticsLog(300);
  readonly inputToolMetrics = new InputToolMetrics();
  activeDiagnosticTool: TrackedInputTool | null = null;
  lastTracedMoveAt = 0;
  private lastStallLogAt = 0;

  constructor(private readonly host: InputDiagnosticsHost) {}

  buildPanel(containerEl: HTMLElement, uiEvents: Component): void {
    this.panel = new BoardDiagnosticsPanel(containerEl, this.host.app, {
      hide: () => this.hide(containerEl),
      reset: () => this.reset(),
      toggleInputMode: () => this.host.toggleIosInputMode(),
      getSnapshot: () => {
        const canvas = this.host.getCanvas();
        const rect = canvas?.getBoundingClientRect();
        const data = this.host.getData();
        const elements = data.elements;
        const elementCounts = { stroke: 0, image: 0, text: 0, note: 0, shape: 0 };
        let totalPoints = 0;
        for (const element of elements) {
          elementCounts[element.type] += 1;
          if (element.type === "stroke") totalPoints += element.points.length;
        }
        const meta = this.host.getRuntimeMeta?.() ?? {
          saveState: this.host.isSaving() ? "saving" : (this.host.isDirty() ? "unsaved" : "saved"),
          canSave: true,
          editingAllowed: true,
          conflictDetected: false,
          obsidianTheme: resolveDocument(canvas)?.body?.classList.contains("theme-dark") ? "dark" : "light",
          canvasTheme: "unknown",
          paperSummary: "unknown",
          brushEngine: "unknown",
          holdToShape: true,
          uiScale: "auto",
          shapeBarDock: "left"
        };
        return {
          manifestVersion: this.host.getManifestVersion(),
          channelId: this.host.getChannelId?.() ?? "infinite-board-dev",
          useIosTouchEvents: this.host.getUseIosTouchEvents(),
          iosInputMode: this.host.getIosInputMode(),
          iosStylusTouchConfirmed: this.host.getIosStylusTouchConfirmed(),
          hasInputFrame: this.host.hasInputFrame(),
          pencilDetected: this.pencilDetected,
          lastInputType: this.lastInputType || t("diagnostics.input.undetected"),
          lastPressure: this.lastPressure,
          sampleRate: this.sampleRate,
          coalescedSamples: this.coalescedSamples,
          currentStrokePoints: this.host.getCurrentStroke()?.points.length ?? 0,
          lastOutlinePointCount: this.lastOutlinePointCount,
          touchPointerCount: this.host.getTouchPointerCount(),
          penPointerStarts: this.penPointerStarts,
          stylusTouchStarts: this.stylusTouchStarts,
          stylusHandoffs: this.stylusHandoffs,
          pointerFallbackStrokes: this.pointerFallbackStrokes,
          orphanedStylusRecoveries: this.orphanedStylusRecoveries,
          activeInputSource: this.host.getActiveInputSource(),
          stylusTouchId: this.host.getStylusTouchId(),
          maxEventLoopDelay: this.maxEventLoopDelay,
          lastSaveDuration: this.lastSaveDuration,
          maxSaveDuration: this.maxSaveDuration,
          inputDocumentScrolls: this.inputDocumentScrolls,
          hostDocumentScrolls: this.hostDocumentScrolls,
          hostDocumentPenStarts: this.hostDocumentPenStarts,
          scribbleTouchCancels: this.scribbleTouchCancels,
          recoveredPointerStarts: this.recoveredPointerStarts,
          stylusTouchFallbackStarts: this.stylusTouchFallbackStarts,
          presentationRecoveryFrames: this.presentationRecoveryFrames,
          lastHitTarget: this.lastHitTarget,
          viewport: rect ? `${Math.round(rect.width)} × ${Math.round(rect.height)}` : "--",
          clientSize: `${canvas?.clientWidth ?? 0}x${canvas?.clientHeight ?? 0}`,
          schemaVersion: data.schemaVersion,
          revisionGeneration: data.revision.generation,
          totalElements: elements.length,
          totalPoints,
          elementCounts,
          saveState: meta.saveState,
          canSave: meta.canSave,
          editingAllowed: meta.editingAllowed,
          conflictDetected: meta.conflictDetected,
          obsidianTheme: meta.obsidianTheme,
          canvasTheme: meta.canvasTheme,
          paperSummary: meta.paperSummary,
          activeTool: this.host.getTool(),
          brushEngine: meta.brushEngine,
          holdToShape: meta.holdToShape,
          uiScale: meta.uiScale,
          shapeBarDock: meta.shapeBarDock,
          renderMetrics: this.host.getSceneRenderer().metricsSnapshot(),
          recentPointerEvents: this.recentPointerEvents,
          historyUsage: this.host.getHistory().usage,
          imageCache: this.host.getBoardAssets().cacheStats,
          health: this.host.getBoardHealth(),
          inputTrace: this.inputTrace,
          inputToolMetrics: this.inputToolMetrics,
          pluginLog: this.pluginLog,
          pluginTelemetry: this.host.getPluginTelemetry?.()
        };
      }
    });
    this.panel.build(uiEvents);
  }

  toggle(containerEl: HTMLElement): void {
    this.setVisible(containerEl, !this.diagnosticsVisible);
  }

  setVisible(containerEl: HTMLElement, visible: boolean): void {
    this.diagnosticsVisible = visible;
    containerEl.hidden = !visible;
    if (visible) this.traceInput("diagnostics-open", "user");
    this.update();
  }

  hide(containerEl: HTMLElement): void {
    this.setVisible(containerEl, false);
  }

  scheduleUpdate(): void {
    if (!this.diagnosticsVisible || this.diagnosticTimer) return;
    const delay = Math.max(0, 250 - (performance.now() - this.lastDiagnosticUpdate));
    this.diagnosticTimer = window.setTimeout(() => {
      this.diagnosticTimer = 0;
      this.lastDiagnosticUpdate = performance.now();
      this.update();
    }, delay);
  }

  update(): void {
    this.panel?.update();
  }

  clearTimer(): void {
    window.clearTimeout(this.diagnosticTimer);
    this.diagnosticTimer = 0;
  }

  startHeartbeat(registerInterval: (id: number) => void): void {
    let expectedHeartbeat = performance.now() + 250;
    registerInterval(window.setInterval(() => {
      const now = performance.now();
      const doc = resolveDocument(this.host.getCanvas());
      if (!doc || doc.visibilityState === "visible") {
        const delay = Math.max(0, now - expectedHeartbeat);
        this.maxEventLoopDelay = Math.max(this.maxEventLoopDelay, delay);
        if (delay >= 120 && now - this.lastStallLogAt >= 2000) {
          this.lastStallLogAt = now;
          this.traceInput("event-loop-delay", `${Math.round(delay)}ms`);
          this.logEvent("perf", "event-loop-stall", `${Math.round(delay)}ms`);
        }
        this.scheduleUpdate();
      }
      expectedHeartbeat = now + 250;
    }, 250));
  }

  attachMirror(target: PluginDiagnosticsLog | null, sessionTag: string): void {
    this.pluginLog.setMirror(target, sessionTag);
  }

  logEvent(category: DiagnosticCategory, event: string, detail = ""): void {
    this.pluginLog.record(category, event, detail);
    this.scheduleUpdate();
  }

  logError(event: string, error: unknown): void {
    this.pluginLog.recordError(event, error);
    this.scheduleUpdate();
  }

  recordCameraChangeWithoutWrite(): void {
    this.pluginLog.recordCameraChangeWithoutWrite();
    this.scheduleUpdate();
  }

  recordExternalModifyIgnored(): void {
    this.pluginLog.recordExternalModifyIgnored();
    this.scheduleUpdate();
  }

  buildReport(): string {
    if (!this.panel) return "";
    return this.panel.buildReport();
  }

  async copyReport(openIssue = false): Promise<void> {
    if (!this.panel) return;
    await this.panel.copyReport(openIssue);
  }

  traceInput(event: string, details: string): void {
    if (!this.host.getUseIosTouchEvents() && !this.diagnosticsVisible) return;
    const state = [
      `src=${this.host.getActiveInputSource() ?? "idle"}`,
      `touch=${this.host.getStylusTouchId() ?? "-"}`,
      `draw=${this.host.getDrawingPointer() ?? "-"}`,
      `pen=${this.host.getPenPointer() ?? "-"}`,
      `stroke=${this.host.getCurrentStroke()?.points.length ?? 0}`,
      `tool=${this.host.getTool()}`,
      `dirty=${this.host.isDirty() ? 1 : 0}`,
      `saving=${this.host.isSaving() ? 1 : 0}`
    ].join(" ");
    this.inputTrace.record(performance.now(), event, details, state);
    this.scheduleUpdate();
  }

  traceMove(event: string, details: string): void {
    const now = performance.now();
    if (now - this.lastTracedMoveAt < 200) return;
    this.lastTracedMoveAt = now;
    this.traceInput(event, details);
  }

  pointerDetails(event: PointerEvent): string {
    if (!this.host.getUseIosTouchEvents() && !this.diagnosticsVisible) return "";
    if (event.type === "pointermove" && performance.now() - this.lastTracedMoveAt < 200) return "";
    const canvas = this.host.getCanvas();
    const phase = event.eventPhase === Event.CAPTURING_PHASE ? "capture" : event.eventPhase === Event.AT_TARGET ? "target" : event.eventPhase === Event.BUBBLING_PHASE ? "bubble" : "none";
    const captured = canvas?.hasPointerCapture(event.pointerId) ? 1 : 0;
    this.lastHitTarget = (this.diagnosticsVisible || event.target !== canvas)
      ? formatTraceTarget(canvas?.ownerDocument.elementFromPoint(event.clientX, event.clientY) ?? null)
      : formatTraceTarget(event.target);
    return `id=${event.pointerId} type=${event.pointerType || "unknown"} pressure=${formatTraceNumber(event.pressure, 3)} buttons=${event.buttons} phase=${phase} captured=${captured} target=${formatTraceTarget(event.target)} hit=${this.lastHitTarget} ts=${formatTraceNumber(event.timeStamp, 1)}`;
  }

  touchDetails(event: TouchEvent): string {
    return formatTouchDetails(event);
  }

  traceNumber(value: number | undefined, digits: number): string {
    return formatTraceNumber(value, digits);
  }

  reset(): void {
    this.inputTrace.reset();
    this.pluginLog.reset();
    this.penPointerStarts = 0;
    this.stylusTouchStarts = 0;
    this.stylusHandoffs = 0;
    this.pointerFallbackStrokes = 0;
    this.orphanedStylusRecoveries = 0;
    this.maxEventLoopDelay = 0;
    this.lastSaveDuration = 0;
    this.maxSaveDuration = 0;
    this.inputDocumentScrolls = 0;
    this.hostDocumentScrolls = 0;
    this.hostDocumentPenStarts = 0;
    this.scribbleTouchCancels = 0;
    this.recoveredPointerStarts = 0;
    this.stylusTouchFallbackStarts = 0;
    this.presentationRecoveryFrames = 0;
    this.host.getSceneRenderer().resetMetrics();
    this.inputToolMetrics.reset();
    this.activeDiagnosticTool = null;
    this.lastHitTarget = "--";
    this.lastTracedMoveAt = 0;
    this.traceInput("diagnostics-reset", "user");
    this.update();
  }

  recordPointerEvent(kind: string, event: PointerEvent): void {
    this.recentPointerEvents.push(`${kind} · ${event.pointerType || "unknown"} #${event.pointerId}`);
    if (this.recentPointerEvents.length > 8) this.recentPointerEvents.shift();
    this.scheduleUpdate();
  }

  recordInput(event: PointerEvent, sampleCount = 1, inputType?: string): void {
    this.lastInputType = inputType ?? event.pointerType ?? "unknown";
    if (this.lastInputType.startsWith("pen")) this.pencilDetected = true;
    this.lastPressure = event.pressure;
    this.coalescedSamples = sampleCount;
    const now = performance.now();
    if (this.lastSampleTime > 0) {
      const elapsed = now - this.lastSampleTime;
      if (elapsed > 0) {
        const instantaneous = Math.min(1000, Math.round(sampleCount * 1000 / elapsed));
        this.sampleRate = this.sampleRate === 0 ? instantaneous : Math.round(this.sampleRate * 0.75 + instantaneous * 0.25);
      }
    }
    this.lastSampleTime = now;
    this.scheduleUpdate();
  }

  updateTouchSampleRate(touch: Touch, timeStamp: number): void {
    const now = timeStamp;
    if (this.lastSampleTime > 0) {
      const elapsed = now - this.lastSampleTime;
      if (elapsed > 0) {
        const instantaneous = Math.min(1000, Math.round(1000 / elapsed));
        this.sampleRate = this.sampleRate === 0 ? instantaneous : Math.round(this.sampleRate * 0.75 + instantaneous * 0.25);
      }
    }
    this.lastSampleTime = now;
    this.lastPressure = touch.force;
    this.coalescedSamples = 1;
  }
}
