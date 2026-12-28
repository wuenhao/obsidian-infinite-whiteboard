export interface ImageResourceAdapter {
  resourceUrl(path: string): string | null;
  onReady(): void;
}

export interface ImageRetryScheduler {
  schedule(callback: () => void, delayMs: number): number;
  cancel(timer: number): void;
}

export interface ImageCacheLimits {
  maxImages: number;
  maxDecodedBytes: number;
  hardMaxDecodedBytes?: number;
  maxMipmapBytes?: number;
  maxConcurrentLoads?: number;
}

export interface ImageCacheStats {
  entries: number;
  estimatedBytes: number;
  visibleEntries: number;
  pendingRetries: number;
}

export const DEFAULT_IMAGE_CACHE_LIMITS: Readonly<ImageCacheLimits> = {
  maxImages: 24,
  maxDecodedBytes: 96 * 1024 * 1024
};

const RETRY_DELAYS_MS = [250, 1000, 3000, 10000, 30000, 60000] as const;

export interface ImagePathElement {
  type: string;
  path?: string;
}

/** The small, cross-browser subset of DataTransfer used by image import. */
export interface ImageTransferItem {
  kind: string;
  type: string;
  getAsFile(): File | null;
}

export interface ImageTransfer {
  files?: ArrayLike<File>;
  items?: ArrayLike<ImageTransferItem>;
  types?: ArrayLike<string>;
}

export function referencesImagePath(elements: readonly ImagePathElement[], path: string): boolean {
  return elements.some((element) => element.type === "image" && element.path === path);
}

export function unreferencedImagePaths(elements: readonly ImagePathElement[], candidates: readonly string[]): string[] {
  const referenced = new Set(elements.filter((element) => element.type === "image" && element.path).map((element) => element.path as string));
  return candidates.filter((path) => looksLikeImage(path) && !referenced.has(path));
}

export function extensionForImageMime(mime: string): string {
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif"
  };
  return extensions[mime.toLowerCase()] ?? "png";
}

export function looksLikeImage(name: string): boolean {
  return /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(name);
}

export function imageFilesFromTransfer(transfer: ImageTransfer | null | undefined): File[] {
  if (!transfer) return [];
  const candidates = [
    ...Array.from(transfer.files ?? []),
    ...Array.from(transfer.items ?? []).map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file): file is File => file !== null)
  ];
  const unique = new Map<string, File>();
  for (const file of candidates) {
    if (file.type.startsWith("image/") || looksLikeImage(file.name)) unique.set(`${file.name}:${file.size}:${file.type}`, file);
  }
  return [...unique.values()];
}

/**
 * iOS may withhold the File object until drop. Accept its image-flavoured
 * dragover event so that the later drop is still delivered to the board.
 */
export function acceptsImageTransfer(transfer: ImageTransfer | null | undefined): boolean {
  if (imageFilesFromTransfer(transfer).length > 0) return true;
  return Array.from(transfer?.items ?? []).some((item) => item.kind === "file" && item.type.startsWith("image/"));
}

/**
 * iPadOS split view commonly exposes only the generic Files marker during
 * dragover, then supplies the image MIME and File object at drop time.
 */
export function acceptsFileTransfer(transfer: ImageTransfer | null | undefined): boolean {
  if (!transfer) return false;
  if (Array.from(transfer.types ?? []).includes("Files")) return true;
  if ((transfer.files?.length ?? 0) > 0) return true;
  return Array.from(transfer.items ?? []).some((item) => item.kind === "file");
}

export function readImageDimensions(
  file: File,
  fallback = { width: 800, height: 600 },
  timeoutMs = 10_000
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (dimensions: { width: number; height: number }): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      image.src = "";
      URL.revokeObjectURL(url);
      resolve(dimensions);
    };
    const timer = window.setTimeout(() => finish(fallback), timeoutMs);
    image.onload = () => finish({ width: image.naturalWidth || fallback.width, height: image.naturalHeight || fallback.height });
    image.onerror = () => finish(fallback);
    image.src = url;
  });
}

export function readImageUrlDimensions(
  url: string,
  fallback = { width: 800, height: 600 },
  timeoutMs = 10_000
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (dimensions: { width: number; height: number }): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      image.src = "";
      resolve(dimensions);
    };
    const timer = window.setTimeout(() => finish(fallback), timeoutMs);
    image.onload = () => finish({ width: image.naturalWidth || fallback.width, height: image.naturalHeight || fallback.height });
    image.onerror = () => finish(fallback);
    image.src = url;
  });
}

const DEFAULT_MAX_MIPMAP_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_CONCURRENT_LOADS = 6;
const MIPMAP_TIERS = [256, 512, 1024, 1536] as const;

interface MipmapEntry {
  path: string;
  tier: number;
  canvas: HTMLCanvasElement;
}

/** Owns decoded browser images without retaining duplicate resources. */
export class ImageAssetCache {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly mipmaps = new Map<string, MipmapEntry>();
  private readonly mipmapBytes = new Map<string, number>();
  private totalMipmapBytes = 0;
  private readonly estimatedBytes = new Map<string, number>();
  private readonly retryAttempts = new Map<string, number>();
  private readonly retryTimers = new Map<string, number>();
  private readonly inFlightLoads = new Set<string>();
  private readonly loadQueue: string[] = [];
  private readonly deferredOverBudget = new Set<string>();
  private visible = new Set<string>();
  private visibilityManaged = false;
  private decodedBytes = 0;

  constructor(
    private readonly adapter: ImageResourceAdapter,
    private readonly createImage: () => HTMLImageElement = () => new Image(),
    private readonly scheduler: ImageRetryScheduler = {
      schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
      cancel: (timer) => window.clearTimeout(timer)
    },
    private readonly limits: ImageCacheLimits = DEFAULT_IMAGE_CACHE_LIMITS
  ) {}

  private get maxConcurrentLoads(): number {
    return Math.max(1, this.limits.maxConcurrentLoads ?? DEFAULT_MAX_CONCURRENT_LOADS);
  }

  private get maxMipmapBytes(): number {
    return Math.max(0, this.limits.maxMipmapBytes ?? DEFAULT_MAX_MIPMAP_BYTES);
  }

  private get hardMaxDecodedBytes(): number {
    return this.limits.hardMaxDecodedBytes ?? Math.max(256 * 1024 * 1024, this.limits.maxDecodedBytes * 3);
  }

  get stats(): Readonly<ImageCacheStats> {
    return {
      entries: this.images.size,
      estimatedBytes: this.decodedBytes,
      visibleEntries: [...this.visible].filter((path) => this.images.has(path)).length,
      pendingRetries: this.retryTimers.size
    };
  }

  isVisible(path: string): boolean {
    return !this.visibilityManaged || this.visible.has(path);
  }

  retainVisible(paths: Iterable<string>): void {
    this.visibilityManaged = true;
    const nextVisible = new Set(paths);
    let changed = nextVisible.size !== this.visible.size;
    if (!changed) {
      for (const path of nextVisible) {
        if (!this.visible.has(path)) {
          changed = true;
          break;
        }
      }
    }
    if (changed) this.deferredOverBudget.clear();
    this.visible = nextVisible;
    for (const path of this.retryTimers.keys()) {
      if (!this.visible.has(path)) this.clearRetry(path);
    }
    if (this.loadQueue.length > 0) {
      const retained = this.loadQueue.filter((path) => this.visible.has(path));
      this.loadQueue.length = 0;
      this.loadQueue.push(...retained);
    }
    for (const path of this.visible) this.load(path);
    this.enforceBudget();
  }

  get(path: string): HTMLImageElement | undefined {
    const image = this.images.get(path);
    if (image) {
      this.images.delete(path);
      this.images.set(path, image);
    }
    return image;
  }

  private mipmapKey(path: string, tier: number): string {
    return `${path}\0${tier}`;
  }

  private hasMipmapForPath(path: string): boolean {
    for (const entry of this.mipmaps.values()) {
      if (entry.path === path) return true;
    }
    return false;
  }

  private findReusableMipmap(path: string, minTier: number, targetDoc?: Document): { key: string; entry: MipmapEntry } | null {
    let bestKey: string | null = null;
    let bestEntry: MipmapEntry | null = null;
    for (const [key, entry] of this.mipmaps.entries()) {
      if (entry.path !== path) continue;
      if (targetDoc && entry.canvas.ownerDocument && entry.canvas.ownerDocument !== targetDoc) continue;
      if (minTier === 0) {
        // Fallback when full-resolution HTMLImageElement was evicted: pick the highest retained tier.
        if (!bestEntry || entry.tier > bestEntry.tier) {
          bestKey = key;
          bestEntry = entry;
        }
      } else if (entry.tier >= minTier && entry.tier <= minTier * 2) {
        // Reuse nearby tier to prevent rebuild thrashing across differently sized instances or zoom steps.
        if (!bestEntry || entry.tier < bestEntry.tier) {
          bestKey = key;
          bestEntry = entry;
        }
      }
    }
    return bestKey && bestEntry ? { key: bestKey, entry: bestEntry } : null;
  }

  /**
   * Returns a downscaled cached canvas when the source image is much larger
   * than its on-screen physical pixel draw size, cutting GPU upload and memory bandwidth on mobile.
   * Never alters the Vault source file; zooming in automatically returns the full image.
   */
  getRenderSource(path: string, screenWidthPx: number, screenHeightPx: number, targetDoc?: Document): CanvasImageSource | undefined {
    const image = this.get(path);
    if (!image) {
      const retained = this.findReusableMipmap(path, 0, targetDoc) ?? this.findReusableMipmap(path, 0);
      if (retained) {
        this.mipmaps.delete(retained.key);
        this.mipmaps.set(retained.key, retained.entry);
        return retained.entry.canvas;
      }
      return undefined;
    }
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) return image;
    const needed = Math.max(screenWidthPx, screenHeightPx);
    const naturalMax = Math.max(image.naturalWidth, image.naturalHeight);
    if (needed <= 0 || naturalMax <= needed * 1.4) return image;
    let tier = 0;
    for (const candidate of MIPMAP_TIERS) {
      if (needed <= candidate) {
        tier = candidate;
        break;
      }
    }
    if (!tier || naturalMax <= tier * 1.25) return image;

    const doc = targetDoc ?? image.ownerDocument;
    const reusable = this.findReusableMipmap(path, tier, doc);
    if (reusable) {
      this.mipmaps.delete(reusable.key);
      this.mipmaps.set(reusable.key, reusable.entry);
      return reusable.entry.canvas;
    }

    if (!doc) return image;
    const scale = tier / naturalMax;
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return image;
    ctx.drawImage(image, 0, 0, width, height);
    const key = this.mipmapKey(path, tier);
    this.dropMipmapKey(key);
    const bytes = width * height * 4;
    this.mipmaps.set(key, { path, tier, canvas });
    this.mipmapBytes.set(key, bytes);
    this.totalMipmapBytes += bytes;
    this.enforceMipmapBudget();
    return canvas;
  }

  load(path: string): void {
    if (this.images.has(path) || this.retryTimers.has(path) || this.deferredOverBudget.has(path) || this.loadQueue.includes(path)) return;
    if (this.inFlightLoads.size >= this.maxConcurrentLoads) {
      this.loadQueue.push(path);
      return;
    }
    this.startLoad(path);
  }

  private startLoad(path: string): void {
    const resourceUrl = this.adapter.resourceUrl(path);
    if (!resourceUrl) {
      this.scheduleRetry(path);
      return;
    }
    const image = this.createImage();
    this.inFlightLoads.add(path);
    image.onload = () => {
      this.inFlightLoads.delete(path);
      if (this.images.get(path) !== image) {
        this.drainLoadQueue();
        return;
      }
      const size = image.naturalWidth * image.naturalHeight * 4;
      const bytes = Number.isFinite(size) ? Math.max(0, size) : 0;
      this.decodedBytes += bytes - (this.estimatedBytes.get(path) ?? 0);
      this.estimatedBytes.set(path, bytes);
      this.clearRetry(path);
      this.enforceBudget();
      this.adapter.onReady();
      this.drainLoadQueue();
    };
    image.onerror = () => {
      this.inFlightLoads.delete(path);
      if (this.images.get(path) !== image) {
        this.drainLoadQueue();
        return;
      }
      image.onload = null;
      image.onerror = null;
      this.images.delete(path);
      this.decodedBytes -= this.estimatedBytes.get(path) ?? 0;
      this.estimatedBytes.delete(path);
      this.scheduleRetry(path);
      this.drainLoadQueue();
    };
    this.images.set(path, image);
    image.src = resourceUrl;
    this.enforceBudget();
  }

  private drainLoadQueue(): void {
    while (this.inFlightLoads.size < this.maxConcurrentLoads && this.loadQueue.length > 0) {
      const next = this.loadQueue.shift()!;
      if (!this.isVisible(next) || this.images.has(next) || this.retryTimers.has(next)) continue;
      this.startLoad(next);
    }
  }

  private dropMipmapKey(key: string): void {
    const mipmap = this.mipmaps.get(key);
    if (mipmap) {
      mipmap.canvas.width = 1;
      mipmap.canvas.height = 1;
      this.mipmaps.delete(key);
    }
    const bytes = this.mipmapBytes.get(key) ?? 0;
    if (bytes > 0) {
      this.totalMipmapBytes = Math.max(0, this.totalMipmapBytes - bytes);
      this.mipmapBytes.delete(key);
    }
  }

  private dropMipmapsForPath(path: string): void {
    for (const [key, entry] of [...this.mipmaps.entries()]) {
      if (entry.path === path) this.dropMipmapKey(key);
    }
  }

  private enforceMipmapBudget(): void {
    while (this.totalMipmapBytes > this.maxMipmapBytes && this.mipmaps.size > 0) {
      const oldest = this.mipmaps.keys().next().value;
      if (oldest === undefined) break;
      this.dropMipmapKey(oldest);
    }
  }

  delete(path: string, preserveDeferred = false, preserveMipmaps = false): void {
    const image = this.images.get(path);
    if (image) {
      image.onload = null;
      image.onerror = null;
      image.src = "";
    }
    this.inFlightLoads.delete(path);
    const queuedIdx = this.loadQueue.indexOf(path);
    if (queuedIdx >= 0) this.loadQueue.splice(queuedIdx, 1);
    if (!preserveDeferred) this.deferredOverBudget.delete(path);
    if (!preserveMipmaps) this.dropMipmapsForPath(path);
    this.images.delete(path);
    this.decodedBytes -= this.estimatedBytes.get(path) ?? 0;
    this.estimatedBytes.delete(path);
    this.clearRetry(path);
  }

  release(): void {
    for (const path of [...this.images.keys()]) this.delete(path);
    for (const key of [...this.mipmaps.keys()]) this.dropMipmapKey(key);
    for (const timer of this.retryTimers.values()) this.scheduler.cancel(timer);
    this.retryTimers.clear();
    this.retryAttempts.clear();
    this.inFlightLoads.clear();
    this.deferredOverBudget.clear();
    this.loadQueue.length = 0;
    this.totalMipmapBytes = 0;
    this.visible.clear();
    this.visibilityManaged = false;
    this.decodedBytes = 0;
  }

  private clearRetry(path: string): void {
    const timer = this.retryTimers.get(path);
    if (timer !== undefined) this.scheduler.cancel(timer);
    this.retryTimers.delete(path);
    this.retryAttempts.delete(path);
  }

  private scheduleRetry(path: string): void {
    if (this.visibilityManaged && !this.visible.has(path)) return;
    if (this.retryTimers.has(path)) return;
    const attempt = this.retryAttempts.get(path) ?? 0;
    if (attempt >= RETRY_DELAYS_MS.length) return;
    this.retryAttempts.set(path, attempt + 1);
    const timer = this.scheduler.schedule(() => {
      this.retryTimers.delete(path);
      if (this.isVisible(path)) this.load(path);
    }, RETRY_DELAYS_MS[attempt]);
    this.retryTimers.set(path, timer);
  }

  private enforceBudget(): void {
    while (this.images.size > this.limits.maxImages || this.decodedBytes > this.limits.maxDecodedBytes) {
      const offscreen = [...this.images.keys()].find((path) => !this.visible.has(path));
      if (!offscreen) break; // Visible images retain their original resolution within the hard ceiling.
      this.delete(offscreen);
    }
    const hardLimit = this.hardMaxDecodedBytes;
    while (this.decodedBytes > hardLimit && this.images.size > 0) {
      const offscreen = [...this.images.keys()].find((path) => !this.visible.has(path));
      const victim = offscreen ?? this.images.keys().next().value;
      if (victim === undefined) break;
      const isVisible = this.visible.has(victim);
      let keepMipmap = isVisible && this.hasMipmapForPath(victim);
      if (isVisible && !keepMipmap) {
        const victimImage = this.images.get(victim);
        const doc = victimImage?.ownerDocument;
        if (victimImage && doc && victimImage.complete && victimImage.naturalWidth > 0 && victimImage.naturalHeight > 0) {
          const naturalMax = Math.max(victimImage.naturalWidth, victimImage.naturalHeight);
          const tier = naturalMax > 1024 ? 512 : 256;
          if (naturalMax > tier) {
            const scale = tier / naturalMax;
            const width = Math.max(1, Math.round(victimImage.naturalWidth * scale));
            const height = Math.max(1, Math.round(victimImage.naturalHeight * scale));
            const canvas = doc.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(victimImage, 0, 0, width, height);
              const key = this.mipmapKey(victim, tier);
              this.dropMipmapKey(key);
              const bytes = width * height * 4;
              this.mipmaps.set(key, { path: victim, tier, canvas });
              this.mipmapBytes.set(key, bytes);
              this.totalMipmapBytes += bytes;
              this.enforceMipmapBudget();
              keepMipmap = true;
            }
          }
        }
      }
      if (isVisible) this.deferredOverBudget.add(victim);
      this.delete(victim, true, keepMipmap);
    }
  }
}
