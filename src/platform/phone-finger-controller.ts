import { BoardData, Point, ScreenPoint, Stroke, Tool } from "../model/types";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { supportsPhoneFingerDrawing } from "../ui/touch-controls";

export interface PhoneFingerHost {
  isEditingAllowed(): boolean;
  getTool(): Tool;
  getCanvas(): HTMLCanvasElement;
  getTouchPointerCount(): number;
  getDrawingPointer(): number | null;
  setDrawingPointer(id: number | null): void;
  setActiveInputSource(source: "pointer" | "touch" | null): void;
  setActivePointerStartedAt(ts: number): void;
  setActiveInputPersistent(value: boolean): void;
  isActiveInputPersistent(): boolean;
  setEraserPreview(point: ScreenPoint | null): void;
  setLastEraserPoint(point: ScreenPoint | null): void;
  getCurrentStroke(): Stroke | null;
  setCurrentStroke(stroke: Stroke | null): void;
  getData(): BoardData;
  getSpatialIndex(): ElementSpatialIndex;
  deleteStrokePathCache(id: string): void;
  clearSaveTimer(): void;
  restorePendingSaveIfDirty?(): void;
  pushHistory(): void;
  commitHistory(): void;
  markDirty(invalidateScene?: boolean): void;
  invalidateSceneCache(): void;
  scheduleRender(): void;
  eventPoint(event: PointerEvent): ScreenPoint;
  screenToWorld(point: ScreenPoint): ScreenPoint;
  makePoint(world: ScreenPoint, event: PointerEvent, fallbackPressure?: number): Point;
  pointerSamples(event: PointerEvent): PointerEvent[];
  recordToolStart(tool: Tool): void;
  clearActiveDiagnosticTool(): void;
  recordInput(event: PointerEvent, sampleCount?: number, inputType?: string): void;
  createPersistentStroke(point: Point): Stroke;
  appendStrokeSamples(samples: PointerEvent[]): void;
  createLaserStroke(point: Point): void;
  appendLaserPoint(point: Point): void;
  finishLaserStroke(point: Point): void;
  isLaserDrawing(): boolean;
  isSelectionActive(): boolean;
  startSelection(pointerId: number, screen: ScreenPoint, additive: boolean): void;
  updateSelection(world: ScreenPoint): void;
  finishSelection(world: ScreenPoint): boolean;
  cancelSelection(): void;
  eraseAlongPath(world: ScreenPoint): void;
  finishActiveInput(scheduleSave: boolean): void;
  beginCanvasLongPress(event: PointerEvent): void;
  updateCanvasLongPress(event: PointerEvent): void;
  cancelCanvasLongPress(pointerId?: number): void;
}

export class PhoneFingerController {
  private input: { pointerId: number; down: PointerEvent; started: boolean } | null = null;
  private activeDrawingPointer: number | null = null;

  constructor(private readonly host: PhoneFingerHost) {}

  get drawingPointer(): number | null {
    return this.activeDrawingPointer;
  }

  reset(): void {
    this.input = null;
    this.activeDrawingPointer = null;
  }

  onPointer(event: PointerEvent): void {
    if (!this.host.isEditingAllowed()) return;
    if (!supportsPhoneFingerDrawing(this.host.getTool())) {
      if (event.type === "pointerdown") this.host.beginCanvasLongPress(event);
      else if (event.type === "pointermove") this.host.updateCanvasLongPress(event);
      else this.host.cancelCanvasLongPress(event.pointerId);
      return;
    }

    const active = this.input;
    if (event.type === "pointerdown") {
      if (active && active.pointerId !== event.pointerId) this.cancel();
      if (!this.input) this.input = { pointerId: event.pointerId, down: event, started: false };
      return;
    }
    if (!active || active.pointerId !== event.pointerId) return;

    if (event.type === "pointermove") {
      if (!active.started) {
        if (this.host.getTouchPointerCount() > 1) {
          this.cancel();
          return;
        }
        this.activeDrawingPointer = active.pointerId;
        this.startDrawing(active.down);
        active.started = true;
      }
      this.moveDrawing(event);
      return;
    }

    if (event.type === "pointerup" && !active.started) {
      this.activeDrawingPointer = active.pointerId;
      this.startDrawing(active.down);
      active.started = true;
    }
    if (active.started) this.finishDrawing(event, event.type === "pointercancel" ? "cancel" : "up");
    this.reset();
  }

  cancel(): void {
    const active = this.input;
    this.host.cancelCanvasLongPress(active?.pointerId);
    if (active?.started && this.activeDrawingPointer === active.pointerId && this.host.getDrawingPointer() === active.pointerId) {
      const currentStroke = this.host.getCurrentStroke();
      const tool = this.host.getTool();
      if (currentStroke) {
        const elements = this.host.getData().elements;
        const index = elements.findIndex((element) => element.id === currentStroke.id);
        if (index >= 0) elements.splice(index, 1);
        this.host.getSpatialIndex().remove(currentStroke.id);
        this.host.deleteStrokePathCache(currentStroke.id);
        this.host.setCurrentStroke(null);
        this.host.clearActiveDiagnosticTool();
        this.host.invalidateSceneCache();
      } else if (tool === "select") {
        this.host.cancelSelection();
      } else if (tool === "laser") {
        this.host.finishActiveInput(false);
      } else if (tool === "eraser") {
        this.host.commitHistory();
      }
      this.host.setDrawingPointer(null);
      this.host.setActiveInputSource(null);
      this.host.setActivePointerStartedAt(0);
      this.host.setLastEraserPoint(null);
      this.host.setEraserPreview(null);
      this.host.setActiveInputPersistent(true);
      this.host.scheduleRender();
      this.host.restorePendingSaveIfDirty?.();
    }
    this.reset();
  }

  private startDrawing(event: PointerEvent): void {
    const screen = this.host.eventPoint(event);
    const tool = this.host.getTool();
    this.host.clearSaveTimer();
    this.host.setDrawingPointer(event.pointerId);
    this.host.setActiveInputSource("pointer");
    this.host.setActivePointerStartedAt(event.timeStamp);
    try {
      this.host.getCanvas().setPointerCapture(event.pointerId);
    } catch {
      // Phone WebViews can reject capture for a short-lived direct touch.
    }
    if (tool === "eraser") {
      this.host.setEraserPreview(this.host.screenToWorld(screen));
      this.host.setActiveInputPersistent(false);
      this.host.setLastEraserPoint(null);
      this.host.pushHistory();
      this.host.eraseAlongPath(this.host.screenToWorld(screen));
    } else if (tool === "select") {
      this.host.setActiveInputPersistent(false);
      this.host.startSelection(event.pointerId, screen, false);
    } else if (tool === "laser") {
      this.host.recordToolStart(tool);
      this.host.createLaserStroke(this.host.makePoint(this.host.screenToWorld(screen), event, 0.5));
    } else {
      this.host.recordToolStart(tool);
      this.host.setActiveInputPersistent(true);
      this.host.markDirty(false);
      const stroke = this.host.createPersistentStroke(this.host.makePoint(this.host.screenToWorld(screen), event));
      this.host.setCurrentStroke(stroke);
      this.host.getData().elements.push(stroke);
      this.host.getSpatialIndex().upsert(stroke);
    }
    event.preventDefault();
    this.host.scheduleRender();
  }

  private moveDrawing(event: PointerEvent): void {
    if (this.host.getDrawingPointer() !== event.pointerId) return;
    const screen = this.host.eventPoint(event);
    const tool = this.host.getTool();
    if (tool === "eraser") {
      this.host.setEraserPreview(this.host.screenToWorld(screen));
      for (const sample of this.host.pointerSamples(event)) {
        this.host.eraseAlongPath(this.host.screenToWorld(this.host.eventPoint(sample)));
      }
    } else if (tool === "select" && this.host.isSelectionActive()) {
      this.host.updateSelection(this.host.screenToWorld(screen));
    } else if (tool === "laser" && this.host.isLaserDrawing()) {
      const samples = this.host.pointerSamples(event);
      this.host.recordInput(event, samples.length, "touch");
      for (const sample of samples) {
        this.host.appendLaserPoint(this.host.makePoint(this.host.screenToWorld(this.host.eventPoint(sample)), sample, 0.5));
      }
    } else if (this.host.getCurrentStroke()) {
      const samples = this.host.pointerSamples(event);
      this.host.recordInput(event, samples.length, "touch");
      this.host.appendStrokeSamples(samples);
    }
    event.preventDefault();
    this.host.scheduleRender();
  }

  private finishDrawing(event: PointerEvent, kind: "up" | "cancel"): void {
    if (this.host.getDrawingPointer() !== event.pointerId) return;
    const tool = this.host.getTool();
    if (tool === "select" && this.host.isSelectionActive()) {
      if (kind === "cancel") {
        this.host.cancelSelection();
        this.host.finishActiveInput(false);
      } else {
        const changed = this.host.finishSelection(this.host.screenToWorld(this.host.eventPoint(event)));
        this.host.finishActiveInput(changed);
      }
      event.preventDefault();
      return;
    }
    if (tool === "eraser" && kind === "up") this.host.eraseAlongPath(this.host.screenToWorld(this.host.eventPoint(event)));
    if (this.host.getCurrentStroke()) this.host.appendStrokeSamples([event]);
    if (tool === "laser" && this.host.isLaserDrawing()) {
      this.host.finishLaserStroke(this.host.makePoint(this.host.screenToWorld(this.host.eventPoint(event)), event, 0.5));
    }
    this.host.setEraserPreview(null);
    this.host.finishActiveInput(kind === "up" && this.host.isActiveInputPersistent());
    event.preventDefault();
  }
}
