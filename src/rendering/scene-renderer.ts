import { Camera } from "../model/types";
import { Bounds } from "../selection/geometry";
import { RenderMetrics, RenderMetricsSnapshot } from "./render-metrics";
import { SceneCache } from "./scene-cache";

export interface PixelDirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SceneRenderFrame {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  camera: Camera;
  cssWidth?: number;
  cssHeight?: number;
  overscanCss?: number;
  dynamicDirtyRect?: "none" | "full" | PixelDirtyRect;
  isCameraInteracting?: boolean;
  paperColor?: string;
  drawBackground: (context: CanvasRenderingContext2D, width: number, height: number, cacheCamera?: Camera) => void;
  drawStaticWorld: (context: CanvasRenderingContext2D, cacheCamera?: Camera, cacheCssWidth?: number, cacheCssHeight?: number) => void;
  drawDynamicWorld: (context: CanvasRenderingContext2D) => void;
}

export class SceneRenderer {
  private readonly cache = new SceneCache();
  private readonly metrics = new RenderMetrics();
  private lastBlittedGeneration = -1;
  private lastBlittedSrcX = -1;
  private lastBlittedSrcY = -1;
  private lastBlittedW = 0;
  private lastBlittedH = 0;
  private lastDynamicRect: null | "full" | PixelDirtyRect = "full";

  render(frame: SceneRenderFrame): void {
    const frameStartedAt = performance.now();
    const hasCssSize = Boolean(frame.cssWidth && frame.cssWidth > 0 && frame.cssHeight && frame.cssHeight > 0);
    const rect = hasCssSize
      ? { width: frame.cssWidth!, height: frame.cssHeight! }
      : frame.canvas.getBoundingClientRect();
    const ratio = frame.canvas.width / Math.max(1, rect.width);
    const cacheStartedAt = performance.now();
    const scene = this.cache.resolve(frame.canvas, frame.camera, (context, cacheCamera, cacheCssW, cacheCssH) => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      frame.drawBackground(context, cacheCssW, cacheCssH, cacheCamera);
      context.save();
      context.translate(cacheCamera.x, cacheCamera.y);
      context.scale(cacheCamera.zoom, cacheCamera.zoom);
      frame.drawStaticWorld(context, cacheCamera, cacheCssW, cacheCssH);
      context.restore();
    }, Boolean(frame.isCameraInteracting), frame.overscanCss ?? 0, rect.width, rect.height);
    const cacheDuration = performance.now() - cacheStartedAt;
    if (scene.reused) this.metrics.recordCacheHit();
    else this.metrics.recordCacheBuild(cacheDuration);

    const srcX = scene.srcX ?? 0;
    const srcY = scene.srcY ?? 0;
    const gen = scene.generation ?? -1;
    const dynamicCamX = !scene.transformed && scene.cachedCamera ? scene.cachedCamera.x - srcX / ratio : frame.camera.x;
    const dynamicCamY = !scene.transformed && scene.cachedCamera ? scene.cachedCamera.y - srcY / ratio : frame.camera.y;
    const context = frame.context;
    const canPartialBlit = scene.reused
      && !scene.transformed
      && gen === this.lastBlittedGeneration
      && srcX === this.lastBlittedSrcX
      && srcY === this.lastBlittedSrcY
      && frame.canvas.width === this.lastBlittedW
      && frame.canvas.height === this.lastBlittedH;

    // Case 1: Idle presentation frame (tiny 2x2 blit satisfies WebKit Metal commit without copying millions of pixels).
    if (canPartialBlit && frame.dynamicDirtyRect === "none" && this.lastDynamicRect === null) {
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
      const pw = Math.min(2, frame.canvas.width);
      const ph = Math.min(2, frame.canvas.height);
      context.drawImage(scene.canvas, srcX, srcY, pw, ph, 0, 0, pw, ph);
      context.restore();
      this.metrics.recordFrame(performance.now() - frameStartedAt);
      return;
    }

    // Case 2: Clipped dirty-rect clear or active stroke redraw.
    if (
      canPartialBlit && (
        (frame.dynamicDirtyRect === "none" && this.lastDynamicRect !== "full" && this.lastDynamicRect !== null)
        || (typeof frame.dynamicDirtyRect === "object" && this.lastDynamicRect !== "full")
      )
    ) {
      const prev = typeof this.lastDynamicRect === "object" ? this.lastDynamicRect : null;
      const next = typeof frame.dynamicDirtyRect === "object" ? frame.dynamicDirtyRect : null;
      const minX = Math.max(0, Math.floor(prev && next ? Math.min(prev.x, next.x) : (prev ?? next)!.x));
      const minY = Math.max(0, Math.floor(prev && next ? Math.min(prev.y, next.y) : (prev ?? next)!.y));
      const maxX = Math.min(frame.canvas.width, Math.ceil(prev && next ? Math.max(prev.x + prev.width, next.x + next.width) : ((prev ?? next)!.x + (prev ?? next)!.width)));
      const maxY = Math.min(frame.canvas.height, Math.ceil(prev && next ? Math.max(prev.y + prev.height, next.y + next.height) : ((prev ?? next)!.y + (prev ?? next)!.height)));
      const uw = maxX - minX;
      const uh = maxY - minY;
      if (uw <= 0 || uh <= 0) {
        this.lastDynamicRect = next;
        this.metrics.recordFrame(performance.now() - frameStartedAt);
        return;
      }
      if (uw * uh < 0.55 * frame.canvas.width * frame.canvas.height) {
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.globalAlpha = 1;
        context.globalCompositeOperation = "source-over";
        context.drawImage(scene.canvas, srcX + minX, srcY + minY, uw, uh, minX, minY, uw, uh);
        if (next) {
          context.beginPath();
          context.rect(minX, minY, uw, uh);
          context.clip();
          context.setTransform(ratio, 0, 0, ratio, 0, 0);
          context.translate(dynamicCamX, dynamicCamY);
          context.scale(frame.camera.zoom, frame.camera.zoom);
          frame.drawDynamicWorld(context);
        }
        context.restore();
        this.lastDynamicRect = next;
        this.metrics.recordFrame(performance.now() - frameStartedAt);
        return;
      }
    }

    // Case 3: Full blit.
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    if (scene.transformed && scene.cachedCamera) {
      context.fillStyle = frame.paperColor ?? "#f7f7f5";
      context.fillRect(0, 0, frame.canvas.width, frame.canvas.height);
      context.imageSmoothingQuality = "low";
      const scale = frame.camera.zoom / scene.cachedCamera.zoom;
      const tx = (frame.camera.x - scene.cachedCamera.x * scale) * ratio;
      const ty = (frame.camera.y - scene.cachedCamera.y * scale) * ratio;
      if (scale > 1.01) {
        const sx = Math.max(0, -tx / scale);
        const sy = Math.max(0, -ty / scale);
        const sRight = Math.min(scene.canvas.width, (frame.canvas.width - tx) / scale);
        const sBottom = Math.min(scene.canvas.height, (frame.canvas.height - ty) / scale);
        const sw = sRight - sx;
        const sh = sBottom - sy;
        if (sw > 0 && sh > 0) {
          context.drawImage(scene.canvas, sx, sy, sw, sh, tx + sx * scale, ty + sy * scale, sw * scale, sh * scale);
        }
      } else {
        context.drawImage(scene.canvas, tx, ty, scene.canvas.width * scale, scene.canvas.height * scale);
      }
    } else if (srcX === 0 && srcY === 0 && scene.canvas.width === frame.canvas.width && scene.canvas.height === frame.canvas.height) {
      context.drawImage(scene.canvas, 0, 0);
    } else {
      context.drawImage(scene.canvas, srcX, srcY, frame.canvas.width, frame.canvas.height, 0, 0, frame.canvas.width, frame.canvas.height);
    }
    context.restore();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.save();
    context.translate(dynamicCamX, dynamicCamY);
    context.scale(frame.camera.zoom, frame.camera.zoom);
    frame.drawDynamicWorld(context);
    context.restore();

    if (!scene.transformed) {
      this.lastBlittedGeneration = gen;
      this.lastBlittedSrcX = srcX;
      this.lastBlittedSrcY = srcY;
      this.lastBlittedW = frame.canvas.width;
      this.lastBlittedH = frame.canvas.height;
      this.lastDynamicRect = frame.dynamicDirtyRect === "none"
        ? null
        : (typeof frame.dynamicDirtyRect === "object" ? frame.dynamicDirtyRect : "full");
    } else {
      this.lastBlittedGeneration = -1;
      this.lastDynamicRect = "full";
    }
    this.metrics.recordFrame(performance.now() - frameStartedAt);
  }

  hasValidCache(canvas: HTMLCanvasElement): boolean {
    return this.cache.hasValidCache(canvas);
  }

  canPatchAt(canvas: HTMLCanvasElement, camera: Camera, cssWidth?: number): boolean {
    return this.cache.canModifyAt(canvas, camera, cssWidth);
  }

  patchRegion(
    canvas: HTMLCanvasElement,
    camera: Camera,
    worldBounds: Bounds,
    drawBackground: (context: CanvasRenderingContext2D, width: number, height: number, cacheCamera: Camera) => void,
    drawWorld: (context: CanvasRenderingContext2D) => void,
    cssWidth?: number
  ): boolean {
    return this.cache.patchRegion(canvas, camera, worldBounds, drawBackground, drawWorld, cssWidth);
  }

  stampOnCache(
    canvas: HTMLCanvasElement,
    camera: Camera,
    draw: (context: CanvasRenderingContext2D) => void,
    cssWidth?: number
  ): boolean {
    return this.cache.stamp(canvas, camera, draw, cssWidth);
  }

  invalidate(): void {
    this.lastBlittedGeneration = -1;
    this.lastDynamicRect = "full";
    this.cache.invalidate();
  }

  release(): void {
    this.lastBlittedGeneration = -1;
    this.lastDynamicRect = "full";
    this.cache.release();
  }

  metricsSnapshot(): RenderMetricsSnapshot {
    return this.metrics.snapshot();
  }

  resetMetrics(): void {
    this.metrics.reset();
  }
}
