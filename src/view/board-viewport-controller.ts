import { BoardData, ScreenPoint } from "../model/types";
import { persistedCameraResizeDelta } from "../platform/canvas-resize";
import { Bounds, unionBounds } from "../selection/geometry";

export const ZOOM_PRESET_STEPS = [
  0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 6, 8
] as const;

export function nextZoomStep(currentZoom: number, direction: 1 | -1): number {
  const eps = 0.005;
  if (direction === 1) {
    for (const step of ZOOM_PRESET_STEPS) {
      if (step > currentZoom + eps) return step;
    }
    return ZOOM_PRESET_STEPS[ZOOM_PRESET_STEPS.length - 1];
  }
  for (let i = ZOOM_PRESET_STEPS.length - 1; i >= 0; i -= 1) {
    const step = ZOOM_PRESET_STEPS[i];
    if (step < currentZoom - eps) return step;
  }
  return ZOOM_PRESET_STEPS[0];
}

export interface BoardViewportHost {
  getCanvas(): HTMLCanvasElement | undefined;
  getData(): BoardData;
  isEditingAllowed(): boolean;
  isReadOnlyNavigation?: () => boolean;
  canPersistCameraChange?: () => boolean;
  getCameraSettleMs?: () => number;
  getMaxDpr?: () => number;
  isInputActive?: () => boolean;
  onCameraSettled?: () => void;
  onZoomChanged?: (percent: number) => void;
  markDirty(invalidateScene?: boolean): void;
  queueSave(): void;
  scheduleSave(delay?: number): void;
  invalidateSceneCache(): void;
  scheduleRender(): void;
  scheduleDiagnostics(): void;
}

export class BoardViewportController {
  lastCanvasCssWidth = 0;
  lastCanvasCssHeight = 0;
  resizeCameraPersistenceReady = false;
  resizePersistenceFrame = 0;
  cameraInteracting = false;
  cameraSettleTimer = 0;
  private cameraSettleDeferred = false;
  lastZoomPercent = -1;
  zoomPillEl!: HTMLElement;
  zoomLabelEl!: HTMLButtonElement;
  lastTouchCenter: ScreenPoint | null = null;
  lastPinchDistance = 0;

  constructor(private readonly host: BoardViewportHost) {}

  private canPersistCamera(): boolean {
    return this.host.canPersistCameraChange
      ? this.host.canPersistCameraChange()
      : !this.host.isReadOnlyNavigation?.();
  }

  attachZoomPill(pillEl: HTMLElement, labelEl: HTMLButtonElement): void {
    this.zoomPillEl = pillEl;
    this.zoomLabelEl = labelEl;
    this.lastZoomPercent = Math.round(this.host.getData().camera.zoom * 100);
  }

  updateZoomPill(notify = false): void {
    const percent = Math.round(this.host.getData().camera.zoom * 100);
    if (percent === this.lastZoomPercent) return;
    this.lastZoomPercent = percent;
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = `${percent}%`;
    if (notify) this.host.onZoomChanged?.(percent);
  }

  zoomToAt(screen: ScreenPoint, targetZoom: number): void {
    const camera = this.host.getData().camera;
    const oldZoom = camera.zoom;
    const newZoom = Math.min(8, Math.max(0.1, targetZoom));
    const worldX = (screen.x - camera.x) / oldZoom;
    const worldY = (screen.y - camera.y) / oldZoom;
    camera.zoom = newZoom;
    camera.x = screen.x - worldX * newZoom;
    camera.y = screen.y - worldY * newZoom;
  }

  zoomAt(screen: ScreenPoint, factor: number): void {
    this.zoomToAt(screen, this.host.getData().camera.zoom * factor);
  }

  zoomByStep(factor: number): void {
    const canvas = this.host.getCanvas();
    if (!this.host.isEditingAllowed() || !canvas) return;
    const currentZoom = this.host.getData().camera.zoom;
    const direction: 1 | -1 = factor >= 1 ? 1 : -1;
    const targetZoom = nextZoomStep(currentZoom, direction);
    if (Math.abs(targetZoom - currentZoom) < 1e-6) return;
    this.zoomToAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, targetZoom);
    this.markCameraInteracting();
    if (this.canPersistCamera()) {
      this.host.markDirty(false);
      this.host.scheduleSave(2500);
    }
    this.updateZoomPill(true);
    this.host.scheduleRender();
  }

  fitContent(): void {
    const canvas = this.host.getCanvas();
    if (!this.host.isEditingAllowed() || !canvas) return;
    const data = this.host.getData();
    const bounds = unionBounds(data.elements);
    if (!bounds) {
      data.camera = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2, zoom: 1 };
    } else {
      const padding = 80;
      const width = Math.max(1, bounds.maxX - bounds.minX);
      const height = Math.max(1, bounds.maxY - bounds.minY);
      const zoom = Math.min(3, Math.max(0.1, Math.min((canvas.clientWidth - padding * 2) / width, (canvas.clientHeight - padding * 2) / height)));
      data.camera.zoom = zoom;
      data.camera.x = canvas.clientWidth / 2 - (bounds.minX + width / 2) * zoom;
      data.camera.y = canvas.clientHeight / 2 - (bounds.minY + height / 2) * zoom;
    }
    window.clearTimeout(this.cameraSettleTimer);
    this.cameraSettleTimer = 0;
    this.cameraSettleDeferred = false;
    this.cameraInteracting = false;
    this.host.invalidateSceneCache();
    if (this.canPersistCamera()) this.host.queueSave();
    this.updateZoomPill(true);
    this.host.scheduleRender();
  }

  markCameraInteracting(): void {
    this.cameraInteracting = true;
    this.cameraSettleDeferred = false;
    window.clearTimeout(this.cameraSettleTimer);
    const settleMs = this.host.getCameraSettleMs?.() ?? 110;
    this.cameraSettleTimer = window.setTimeout(() => {
      this.cameraSettleTimer = 0;
      if (this.host.isInputActive?.()) {
        this.cameraSettleDeferred = true;
        return;
      }
      this.cameraInteracting = false;
      this.host.onCameraSettled?.();
      this.host.scheduleRender();
    }, settleMs);
  }

  flushDeferredCameraSettle(): void {
    if (!this.cameraSettleDeferred || this.host.isInputActive?.()) return;
    this.cameraSettleDeferred = false;
    this.markCameraInteracting();
  }

  viewportBounds(padding = 80): Bounds {
    const canvas = this.host.getCanvas()!;
    const camera = this.host.getData().camera;
    return {
      minX: (-camera.x - padding) / camera.zoom,
      minY: (-camera.y - padding) / camera.zoom,
      maxX: (canvas.clientWidth - camera.x + padding) / camera.zoom,
      maxY: (canvas.clientHeight - camera.y + padding) / camera.zoom
    };
  }

  resizeCanvas(): void {
    const canvas = this.host.getCanvas();
    if (!canvas?.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    const maxDpr = this.host.getMaxDpr?.() ?? 3;
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      const delta = persistedCameraResizeDelta(
        this.lastCanvasCssWidth > 0 && this.lastCanvasCssHeight > 0
          ? { width: this.lastCanvasCssWidth, height: this.lastCanvasCssHeight }
          : null,
        { width: rect.width, height: rect.height },
        this.resizeCameraPersistenceReady
      );
      if (delta && this.host.isEditingAllowed() && !this.host.isReadOnlyNavigation?.()) {
        const camera = this.host.getData().camera;
        camera.x += delta.x;
        camera.y += delta.y;
        this.host.invalidateSceneCache();
      }
      canvas.width = width;
      canvas.height = height;
    }
    this.lastCanvasCssWidth = rect.width;
    this.lastCanvasCssHeight = rect.height;
    this.host.scheduleDiagnostics();
    this.host.scheduleRender();
  }

  scheduleResizePersistenceReady(): void {
    this.resizePersistenceFrame = window.requestAnimationFrame(() => {
      this.resizePersistenceFrame = window.requestAnimationFrame(() => {
        this.resizePersistenceFrame = 0;
        this.resizeCameraPersistenceReady = true;
      });
    });
  }

  onWheel(event: WheelEvent): void {
    if (!this.host.isEditingAllowed()) return;
    event.preventDefault();
    const point = this.eventPoint(event);
    const camera = this.host.getData().camera;
    if (event.ctrlKey || event.metaKey) {
      this.zoomAt(point, Math.exp(-event.deltaY * 0.01));
    } else {
      camera.x -= event.deltaX;
      camera.y -= event.deltaY;
    }
    this.markCameraInteracting();
    if (this.canPersistCamera()) {
      this.host.markDirty(false);
      this.host.scheduleSave(2500);
    }
    this.updateZoomPill(true);
    this.host.scheduleRender();
  }

  resetTouchGesture(touchPointers: Map<number, ScreenPoint>): void {
    const values = [...touchPointers.values()];
    this.lastTouchCenter = values.length ? this.center(values) : null;
    this.lastPinchDistance = values.length >= 2 ? this.distance(values[0], values[1]) : 0;
  }

  updateTouchGesture(touchPointers: Map<number, ScreenPoint>): void {
    const values = [...touchPointers.values()];
    if (!values.length) return;
    const center = this.center(values);
    const camera = this.host.getData().camera;
    if (values.length >= 2 && this.lastPinchDistance > 0) {
      if (this.lastTouchCenter) {
        camera.x += center.x - this.lastTouchCenter.x;
        camera.y += center.y - this.lastTouchCenter.y;
      }
      const dist = this.distance(values[0], values[1]);
      this.zoomAt(center, dist / this.lastPinchDistance);
      this.lastPinchDistance = dist;
    } else if (this.lastTouchCenter) {
      camera.x += center.x - this.lastTouchCenter.x;
      camera.y += center.y - this.lastTouchCenter.y;
    }
    this.lastTouchCenter = center;
    this.markCameraInteracting();
    if (this.canPersistCamera()) this.host.markDirty(false);
    this.updateZoomPill(true);
    this.host.scheduleRender();
  }

  eventPoint(event: MouseEvent | PointerEvent | WheelEvent): ScreenPoint {
    const rect = this.host.getCanvas()!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  screenToWorld(point: ScreenPoint): ScreenPoint {
    const camera = this.host.getData().camera;
    return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
  }

  center(points: ScreenPoint[]): ScreenPoint {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length
    };
  }

  distance(a: ScreenPoint, b: ScreenPoint): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  reset(clearCssSize = true): void {
    window.clearTimeout(this.cameraSettleTimer);
    this.cameraSettleTimer = 0;
    this.cameraSettleDeferred = false;
    this.cameraInteracting = false;
    if (this.resizePersistenceFrame) window.cancelAnimationFrame(this.resizePersistenceFrame);
    this.resizePersistenceFrame = 0;
    this.resizeCameraPersistenceReady = false;
    if (clearCssSize) this.lastCanvasCssWidth = this.lastCanvasCssHeight = 0;
    this.lastTouchCenter = null;
    this.lastPinchDistance = 0;
  }
}
