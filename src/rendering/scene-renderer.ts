import { Camera } from "../model/types";
import { RenderMetrics, RenderMetricsSnapshot } from "./render-metrics";
import { SceneCache } from "./scene-cache";

export interface SceneRenderFrame {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  camera: Camera;
  cssWidth?: number;
  cssHeight?: number;
  isCameraInteracting?: boolean;
  paperColor?: string;
  drawBackground: (context: CanvasRenderingContext2D, width: number, height: number) => void;
  drawStaticWorld: (context: CanvasRenderingContext2D) => void;
  drawDynamicWorld: (context: CanvasRenderingContext2D) => void;
}

export class SceneRenderer {
  private readonly cache = new SceneCache();
  private readonly metrics = new RenderMetrics();

  render(frame: SceneRenderFrame): void {
    const frameStartedAt = performance.now();
    const hasCssSize = Boolean(frame.cssWidth && frame.cssWidth > 0 && frame.cssHeight && frame.cssHeight > 0);
    const rect = hasCssSize
      ? { width: frame.cssWidth!, height: frame.cssHeight! }
      : frame.canvas.getBoundingClientRect();
    const ratio = frame.canvas.width / Math.max(1, rect.width);
    const cacheStartedAt = performance.now();
    const scene = this.cache.resolve(frame.canvas, frame.camera, (context) => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      frame.drawBackground(context, rect.width, rect.height);
      context.save();
      context.translate(frame.camera.x, frame.camera.y);
      context.scale(frame.camera.zoom, frame.camera.zoom);
      frame.drawStaticWorld(context);
      context.restore();
    }, Boolean(frame.isCameraInteracting));
    const cacheDuration = performance.now() - cacheStartedAt;
    if (scene.reused) this.metrics.recordCacheHit();
    else this.metrics.recordCacheBuild(cacheDuration);

    const context = frame.context;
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
    } else {
      context.drawImage(scene.canvas, 0, 0);
    }
    context.restore();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.save();
    context.translate(frame.camera.x, frame.camera.y);
    context.scale(frame.camera.zoom, frame.camera.zoom);
    frame.drawDynamicWorld(context);
    context.restore();
    this.metrics.recordFrame(performance.now() - frameStartedAt);
  }

  hasValidCache(canvas: HTMLCanvasElement): boolean {
    return this.cache.hasValidCache(canvas);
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
    this.cache.invalidate();
  }

  release(): void {
    this.cache.release();
  }

  metricsSnapshot(): RenderMetricsSnapshot {
    return this.metrics.snapshot();
  }

  resetMetrics(): void {
    this.metrics.reset();
  }
}
