import { Camera } from "../model/types";
import { Bounds } from "../selection/geometry";

export interface SceneCacheResult {
  canvas: HTMLCanvasElement;
  reused: boolean;
  cachedCamera: Camera | null;
  transformed: boolean;
  unavailable?: boolean;
  srcX?: number;
  srcY?: number;
  generation?: number;
}

const MAX_OVERSCAN_CACHE_WIDTH = 3600;
const MAX_OVERSCAN_CACHE_HEIGHT = 2800;

export function sceneCacheKey(width: number, height: number, camera: Camera): string {
  return `${width}x${height}:${camera.x}:${camera.y}:${camera.zoom}`;
}

export function canReuseSceneCache(valid: boolean, cachedKey: string, nextKey: string): boolean {
  return valid && cachedKey === nextKey;
}

export class SceneCache {
  private canvas: HTMLCanvasElement | null = null;
  private valid = false;
  private key = "";
  private cachedCamera: Camera | null = null;
  private cachedSourceWidth = 0;
  private cachedSourceHeight = 0;
  private cachedRatio = 1;
  private generation = 0;
  private noOverscanSize: { width: number; height: number } | null = null;

  private computeRatio(source: HTMLCanvasElement, cssWidth?: number): number {
    if (cssWidth && cssWidth > 0) return source.width / Math.max(1, cssWidth);
    if (typeof source.getBoundingClientRect === "function") {
      const w = source.getBoundingClientRect().width;
      if (w > 0) return source.width / Math.max(1, w);
    }
    return 1;
  }

  resolve(
    source: HTMLCanvasElement,
    camera: Camera,
    build: (context: CanvasRenderingContext2D, cacheCamera: Camera, cacheCssWidth: number, cacheCssHeight: number) => void,
    allowTransformFallback = false,
    overscanCss = 0,
    cssWidth?: number,
    cssHeight?: number
  ): SceneCacheResult {
    const nextKey = sceneCacheKey(source.width, source.height, camera);
    const ratio = this.computeRatio(source, cssWidth);
    if (ratio !== this.cachedRatio) this.valid = false;
    let padPx = 0;
    if (this.noOverscanSize && (source.width !== this.noOverscanSize.width || source.height !== this.noOverscanSize.height)) {
      this.noOverscanSize = null;
    }
    if (overscanCss > 0 && !this.noOverscanSize) {
      const rawPad = Math.round(overscanCss * ratio);
      if (source.width + rawPad * 2 <= MAX_OVERSCAN_CACHE_WIDTH && source.height + rawPad * 2 <= MAX_OVERSCAN_CACHE_HEIGHT) {
        padPx = rawPad;
      }
    }
    const targetW = source.width + padPx * 2;
    const targetH = source.height + padPx * 2;
    if (!this.canvas) this.canvas = source.ownerDocument.createElement("canvas");
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.valid = false;
      this.cachedCamera = null;
    }

    if (
      this.valid &&
      this.cachedCamera &&
      this.cachedSourceWidth === source.width &&
      this.cachedSourceHeight === source.height &&
      camera.zoom === this.cachedCamera.zoom
    ) {
      if (padPx === 0 && canReuseSceneCache(this.valid, this.key, nextKey)) {
        return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: false, srcX: 0, srcY: 0, generation: this.generation };
      }
      if (padPx > 0) {
        const offsetX = Math.round((this.cachedCamera.x - camera.x) * ratio);
        const offsetY = Math.round((this.cachedCamera.y - camera.y) * ratio);
        if (offsetX >= 0 && offsetY >= 0 && offsetX + source.width <= this.canvas.width && offsetY + source.height <= this.canvas.height) {
          return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: false, srcX: offsetX, srcY: offsetY, generation: this.generation };
        }
      }
    }

    if (
      allowTransformFallback &&
      this.valid &&
      this.cachedCamera &&
      this.cachedSourceWidth === source.width &&
      this.cachedSourceHeight === source.height
    ) {
      return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: true, srcX: 0, srcY: 0, generation: this.generation };
    }

    this.valid = false;
    let context = this.canvas.getContext("2d");
    if (!context && padPx > 0) {
      this.noOverscanSize = { width: source.width, height: source.height };
      padPx = 0;
      this.canvas.width = source.width;
      this.canvas.height = source.height;
      context = this.canvas.getContext("2d");
    }
    if (!context) {
      return { canvas: this.canvas, reused: false, cachedCamera: null, transformed: false, unavailable: true, srcX: 0, srcY: 0, generation: this.generation };
    }
    const padCss = padPx / Math.max(0.01, ratio);
    const cacheCamera: Camera = { x: camera.x + padCss, y: camera.y + padCss, zoom: camera.zoom };
    const cacheCssW = cssWidth && cssWidth > 0 ? cssWidth + padCss * 2 : this.canvas.width / Math.max(0.01, ratio);
    const cacheCssH = cssHeight && cssHeight > 0 ? cssHeight + padCss * 2 : this.canvas.height / Math.max(0.01, ratio);
    build(context, cacheCamera, cacheCssW, cacheCssH);
    this.valid = true;
    this.key = nextKey;
    this.cachedCamera = cacheCamera;
    this.cachedSourceWidth = source.width;
    this.cachedSourceHeight = source.height;
    this.cachedRatio = ratio;
    this.generation += 1;
    return { canvas: this.canvas, reused: false, cachedCamera: this.cachedCamera, transformed: false, srcX: padPx, srcY: padPx, generation: this.generation };
  }

  hasValidCache(source: HTMLCanvasElement): boolean {
    return Boolean(this.valid && this.canvas && this.cachedSourceWidth === source.width && this.cachedSourceHeight === source.height);
  }

  canModifyAt(source: HTMLCanvasElement, camera: Camera, cssWidth?: number): boolean {
    if (!this.valid || !this.canvas || !this.cachedCamera) return false;
    if (this.cachedSourceWidth !== source.width || this.cachedSourceHeight !== source.height) return false;
    if (camera.zoom !== this.cachedCamera.zoom || this.computeRatio(source, cssWidth) !== this.cachedRatio) return false;
    if (this.canvas.width === source.width && this.canvas.height === source.height) {
      return this.key === sceneCacheKey(source.width, source.height, camera);
    }
    const ratio = this.cachedRatio;
    const offsetX = Math.round((this.cachedCamera.x - camera.x) * ratio);
    const offsetY = Math.round((this.cachedCamera.y - camera.y) * ratio);
    return offsetX >= 0 && offsetY >= 0 && offsetX + source.width <= this.canvas.width && offsetY + source.height <= this.canvas.height;
  }

  stamp(
    source: HTMLCanvasElement,
    camera: Camera,
    draw: (context: CanvasRenderingContext2D) => void,
    cssWidth?: number
  ): boolean {
    if (!this.canModifyAt(source, camera, cssWidth)) return false;
    const context = this.canvas!.getContext("2d");
    if (!context) return false;
    const cacheCamera = this.cachedCamera!;
    const ratio = this.cachedRatio;
    context.save();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.translate(cacheCamera.x, cacheCamera.y);
    context.scale(cacheCamera.zoom, cacheCamera.zoom);
    draw(context);
    context.restore();
    this.generation += 1;
    return true;
  }

  patchRegion(
    source: HTMLCanvasElement,
    camera: Camera,
    worldBounds: Bounds,
    drawBackground: (context: CanvasRenderingContext2D, width: number, height: number, cacheCamera: Camera) => void,
    drawWorld: (context: CanvasRenderingContext2D) => void,
    cssWidth?: number
  ): boolean {
    if (!this.canModifyAt(source, camera, cssWidth)) return false;
    const context = this.canvas!.getContext("2d");
    if (!context) return false;
    const cacheCamera = this.cachedCamera!;
    // Clip on backing-store pixel boundaries, including fractional CSS widths.
    const ratio = this.cachedRatio;
    const cacheCssW = this.canvas!.width / ratio;
    const cacheCssH = this.canvas!.height / ratio;
    const cx = Math.max(0, Math.floor((cacheCamera.x + worldBounds.minX * cacheCamera.zoom) * ratio) - 2);
    const cy = Math.max(0, Math.floor((cacheCamera.y + worldBounds.minY * cacheCamera.zoom) * ratio) - 2);
    const cw = Math.min(this.canvas!.width, Math.ceil((cacheCamera.x + worldBounds.maxX * cacheCamera.zoom) * ratio) + 2) - cx;
    const ch = Math.min(this.canvas!.height, Math.ceil((cacheCamera.y + worldBounds.maxY * cacheCamera.zoom) * ratio) + 2) - cy;
    if (cw <= 0 || ch <= 0) return true;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.beginPath();
    context.rect(cx, cy, cw, ch);
    context.clip();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawBackground(context, cacheCssW, cacheCssH, cacheCamera);
    context.save();
    context.translate(cacheCamera.x, cacheCamera.y);
    context.scale(cacheCamera.zoom, cacheCamera.zoom);
    drawWorld(context);
    context.restore();
    context.restore();
    this.generation += 1;
    return true;
  }

  invalidate(): void {
    this.valid = false;
  }

  release(): void {
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
    this.canvas = null;
    this.noOverscanSize = null;
    this.valid = false;
    this.key = "";
    this.cachedCamera = null;
    this.cachedSourceWidth = 0;
    this.cachedSourceHeight = 0;
    this.cachedRatio = 1;
    this.generation = 0;
  }
}
