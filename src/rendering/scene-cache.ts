import { Camera } from "../model/types";

export interface SceneCacheResult {
  canvas: HTMLCanvasElement;
  reused: boolean;
  cachedCamera: Camera | null;
  transformed: boolean;
}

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
  private cachedWidth = 0;
  private cachedHeight = 0;

  resolve(
    source: HTMLCanvasElement,
    camera: Camera,
    build: (context: CanvasRenderingContext2D) => void,
    allowTransformFallback = false
  ): SceneCacheResult {
    const nextKey = sceneCacheKey(source.width, source.height, camera);
    if (!this.canvas) this.canvas = source.ownerDocument.createElement("canvas");
    if (this.canvas.width !== source.width || this.canvas.height !== source.height) {
      this.canvas.width = source.width;
      this.canvas.height = source.height;
      this.valid = false;
      this.cachedCamera = null;
    }
    if (canReuseSceneCache(this.valid, this.key, nextKey)) {
      return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: false };
    }
    if (
      allowTransformFallback &&
      this.valid &&
      this.cachedCamera &&
      this.cachedWidth === source.width &&
      this.cachedHeight === source.height
    ) {
      return { canvas: this.canvas, reused: true, cachedCamera: this.cachedCamera, transformed: true };
    }

    this.valid = false;
    const context = this.canvas.getContext("2d");
    if (!context) return { canvas: this.canvas, reused: false, cachedCamera: null, transformed: false };
    build(context);
    this.valid = true;
    this.key = nextKey;
    this.cachedCamera = { x: camera.x, y: camera.y, zoom: camera.zoom };
    this.cachedWidth = source.width;
    this.cachedHeight = source.height;
    return { canvas: this.canvas, reused: false, cachedCamera: this.cachedCamera, transformed: false };
  }

  hasValidCache(source: HTMLCanvasElement): boolean {
    return Boolean(this.valid && this.canvas && this.cachedWidth === source.width && this.cachedHeight === source.height);
  }

  stamp(
    source: HTMLCanvasElement,
    camera: Camera,
    draw: (context: CanvasRenderingContext2D) => void,
    cssWidth?: number
  ): boolean {
    if (!this.valid || !this.canvas) return false;
    if (this.canvas.width !== source.width || this.canvas.height !== source.height) return false;
    if (this.key !== sceneCacheKey(source.width, source.height, camera)) return false;
    const context = this.canvas.getContext("2d");
    if (!context) return false;
    const width = cssWidth && cssWidth > 0 ? cssWidth : source.getBoundingClientRect().width;
    const ratio = source.width / Math.max(1, width);
    context.save();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.translate(camera.x, camera.y);
    context.scale(camera.zoom, camera.zoom);
    draw(context);
    context.restore();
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
    this.valid = false;
    this.key = "";
    this.cachedCamera = null;
    this.cachedWidth = 0;
    this.cachedHeight = 0;
  }
}
