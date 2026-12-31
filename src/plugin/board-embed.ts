import { App, MarkdownRenderChild, Plugin, TFile } from "obsidian";
import { resolveDocument } from "../platform/dom-guards";
import { t } from "../i18n";
import { buildNoteExcerpt, noteBaseTitle } from "../assets/note-excerpt";
import { NotePreview } from "../assets/note-preview-cache";
import { parseBoard } from "../model/board";
import { visitElement } from "../model/element-visitor";
import { BoardData, PluginSettings } from "../model/types";
import { drawImageElement, drawStrokeElement, resolveBrushForStroke } from "../rendering/canvas-painter";
import { drawCalligraphyStroke, isCalligraphyBrush } from "../rendering/ink-engine";
import { drawNoteCardElement, drawShapeElement, drawTextElement } from "../rendering/element-painter";
import { adaptStrokeForDarkCanvas } from "../rendering/dark-theme-colors";
import { drawPaperBackground, isDarkPaper, isObsidianDarkTheme } from "../rendering/paper-background";
import { orthogonalConnectorPolylines, unionBounds } from "../selection/geometry";

const PREVIEW_WIDTH = 560;
const PREVIEW_HEIGHT = 280;

export function renderBoardPreviewToCanvas(
  canvas: HTMLCanvasElement,
  board: BoardData,
  settings: PluginSettings,
  images: ReadonlyMap<string, HTMLImageElement | HTMLCanvasElement> = new Map(),
  notePreviews: ReadonlyMap<string, NotePreview> = new Map()
): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = PREVIEW_WIDTH;
  const cssH = PREVIEW_HEIGHT;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const obsidianDark = isObsidianDarkTheme();
  const darkCanvas = isDarkPaper(settings.paper, obsidianDark);
  const bounds = unionBounds(board.elements);
  if (!bounds) {
    drawPaperBackground(ctx, cssW, cssH, { x: 0, y: 0, zoom: 1 }, settings.paper, obsidianDark);
    return true;
  }

  const padding = 28;
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min(1.5, Math.min((cssW - padding * 2) / worldW, (cssH - padding * 2) / worldH));
  const offsetX = (cssW - worldW * scale) / 2 - bounds.minX * scale;
  const offsetY = (cssH - worldH * scale) / 2 - bounds.minY * scale;

  drawPaperBackground(ctx, cssW, cssH, { x: offsetX, y: offsetY, zoom: scale }, settings.paper, obsidianDark);
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const cache = new Map<string, { pointCount: number; path: Path2D }>();
  const orthoPolylines = orthogonalConnectorPolylines(board.elements);
  for (const element of board.elements) {
    visitElement(element, {
      image: (image) => {
        const img = images.get(image.path);
        drawImageElement(ctx, image, img && typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement ? img : undefined, img);
      },
      stroke: (stroke) => {
        const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
        const brush = resolveBrushForStroke(adapted, settings);
        if (isCalligraphyBrush(brush)) {
          drawCalligraphyStroke(ctx, adapted, brush, true, cache, null);
        } else {
          drawStrokeElement(ctx, adapted, settings, true, cache, null);
        }
      },
      text: (text) => drawTextElement(ctx, text, false, darkCanvas),
      note: (note) => drawNoteCardElement(ctx, note, notePreviews.get(note.path), darkCanvas),
      shape: (shape) => drawShapeElement(ctx, shape, false, orthoPolylines.get(shape.id) ?? null, darkCanvas)
    });
  }
  ctx.restore();
  return true;
}

function releaseEmbedImage(img: HTMLImageElement): void {
  img.onload = null;
  img.onerror = null;
  img.src = "";
}

function downscaleEmbedImage(img: HTMLImageElement, maxDim: number): HTMLImageElement | HTMLCanvasElement | null {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const maxNatural = Math.max(nw, nh);
  if (nw <= 0 || nh <= 0) return null;
  if (maxNatural <= maxDim) return img;
  const doc = resolveDocument(img);
  if (!doc) return null;
  const scale = maxDim / maxNatural;
  const canvas = doc.createElement("canvas");
  canvas.width = Math.max(1, Math.round(nw * scale));
  canvas.height = Math.max(1, Math.round(nh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function loadEmbedImage(app: App, path: string, maxDim: number): Promise<HTMLImageElement | HTMLCanvasElement | null> {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (value: HTMLImageElement | null): void => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      let preview: HTMLImageElement | HTMLCanvasElement | null = null;
      try {
        if (value) preview = downscaleEmbedImage(value, maxDim);
      } catch {
        // A failed canvas allocation must not retain the full image or stall the queue.
      }
      if (preview !== img) releaseEmbedImage(img);
      resolve(preview);
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = app.vault.getResourcePath(file);
  });
}

// Bound retained previews per embed, including square images. Decode in small
// rolling batches so increasing the path count never increases concurrency.
const EMBED_PIXEL_BUDGET = 8 * 1024 * 1024;
const EMBED_IMAGE_CONCURRENCY = 2;
const EMBED_MAX_NOTES = 64;
const EMBED_CONCURRENCY = 4;

async function runBounded<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  shouldContinue: () => boolean
): Promise<void> {
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (shouldContinue()) {
      const idx = nextIndex;
      if (idx >= items.length) return;
      nextIndex += 1;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}

async function loadEmbedNotePreviews(
  app: App,
  paths: readonly string[],
  shouldContinue: () => boolean
): Promise<Map<string, NotePreview>> {
  const result = new Map<string, NotePreview>();
  const unique = [...new Set(paths)].slice(0, EMBED_MAX_NOTES);
  await runBounded(unique, EMBED_CONCURRENCY, async (path) => {
    const entry = app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof TFile)) {
      result.set(path, { title: noteBaseTitle(path), excerpt: "", missing: true });
      return;
    }
    try {
      const content = await app.vault.cachedRead(entry);
      if (!shouldContinue()) return;
      result.set(path, { title: entry.basename, excerpt: buildNoteExcerpt(content), missing: false });
    } catch {
      if (!shouldContinue()) return;
      result.set(path, { title: entry.basename, excerpt: "", missing: true });
    }
  }, shouldContinue);
  return result;
}

function releaseEmbedSource(src: HTMLImageElement | HTMLCanvasElement): void {
  if (!("naturalWidth" in src)) {
    src.width = 1;
    src.height = 1;
    return;
  }
  releaseEmbedImage(src);
}

interface CachedEmbedImage {
  readonly img: HTMLImageElement | HTMLCanvasElement;
  readonly file: TFile;
  readonly mtime: number;
  readonly size: number;
}

function toEmbedImageMap(cache: ReadonlyMap<string, CachedEmbedImage>): Map<string, HTMLImageElement | HTMLCanvasElement> {
  const out = new Map<string, HTMLImageElement | HTMLCanvasElement>();
  for (const [path, entry] of cache) out.set(path, entry.img);
  return out;
}

function releaseEmbedImages(map: Map<string, CachedEmbedImage>): void {
  for (const entry of map.values()) releaseEmbedSource(entry.img);
  map.clear();
}

export interface ObsidianEmbedContext {
  app: App;
  containerEl: HTMLElement;
  sourcePath?: string;
  displayMode?: boolean;
  showInline?: boolean;
}

export interface ObsidianEmbedComponent extends MarkdownRenderChild {
  loadFile(): void | Promise<void>;
}

export type ObsidianEmbedCreator = (
  ctx: ObsidianEmbedContext,
  file: TFile,
  subpath: string
) => ObsidianEmbedComponent;

export interface ObsidianEmbedRegistry {
  embedByExtension?: Record<string, ObsidianEmbedCreator>;
  registerExtension?: (ext: string, creator: ObsidianEmbedCreator) => void;
  unregisterExtension?: (ext: string) => void;
}

/**
 * Native Obsidian embed component for `.board` files.
 * Works across Live Preview, Reading View, and Hover Preview via `embedRegistry`,
 * and also serves as the lifecycle child for the `registerMarkdownPostProcessor` fallback.
 */
export class BoardEmbedComponent extends MarkdownRenderChild implements ObsidianEmbedComponent {
  private readonly app: App;
  private readonly file: TFile;
  private readonly getSettings: () => PluginSettings;
  private canvasEl: HTMLCanvasElement | null = null;
  private titleEl: HTMLSpanElement | null = null;
  private metaEl: HTMLSpanElement | null = null;
  private decodedImages = new Map<string, CachedEmbedImage>();
  private notePreviews = new Map<string, NotePreview>();
  private referencedImagePaths = new Set<string>();
  private referencedNotePaths = new Set<string>();
  private loadedBoard: BoardData | null = null;
  private loadSeq = 0;
  private initialLoadPromise: Promise<void> | null = null;
  private reloadTimer = 0;
  private disposed = false;
  private mounted = false;

  constructor(
    ctx: ObsidianEmbedContext,
    file: TFile,
    _subpath: string,
    getSettings: () => PluginSettings
  ) {
    super(ctx.containerEl);
    this.app = ctx.app;
    this.file = file;
    this.getSettings = getSettings;
  }

  private ensureDom(): void {
    if (this.mounted || this.disposed) return;
    this.mounted = true;
    const host = this.containerEl;
    host.empty();
    host.addClass("infinite-board-embed-host");
    host.dataset.infiniteBoardRendered = "true";

    const card = host.createDiv({ cls: "infinite-board-embed-card" });
    const canvas = card.createEl("canvas", {
      cls: "infinite-board-embed-canvas",
      attr: { "aria-label": t("embed.previewAria", { name: this.file.basename }) }
    });
    const footer = card.createDiv({ cls: "infinite-board-embed-footer" });
    const titleEl = footer.createSpan({ cls: "infinite-board-embed-title", text: this.file.basename });
    const metaEl = footer.createSpan({ cls: "infinite-board-embed-meta", text: t("embed.loading") });
    const openBtn = footer.createEl("button", {
      cls: "infinite-board-embed-open",
      text: t("embed.open"),
      attr: { type: "button", "aria-label": t("embed.openAria", { name: this.file.basename }) }
    });
    const openTarget = (event: MouseEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      const target = this.app.vault.getAbstractFileByPath(this.file.path);
      const fileToOpen = target instanceof TFile ? target : this.file;
      void this.app.workspace.getLeaf("tab").openFile(fileToOpen);
    };
    openBtn.addEventListener("click", openTarget);
    card.addEventListener("click", openTarget);

    this.canvasEl = canvas;
    this.titleEl = titleEl;
    this.metaEl = metaEl;
  }

  onload(): void {
    if (this.disposed) return;
    this.ensureDom();
    this.registerEvent(this.app.workspace.on("css-change", () => {
      if (!this.disposed && this.loadedBoard && this.canvasEl) {
        renderBoardPreviewToCanvas(this.canvasEl, this.loadedBoard, this.getSettings(), toEmbedImageMap(this.decodedImages), this.notePreviews);
      }
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file.path === this.file.path || this.referencedNotePaths.has(file.path)) {
        this.scheduleReload();
      } else if (this.referencedImagePaths.has(file.path)) {
        this.scheduleReload(file.path);
      }
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (file === this.file || file.path === this.file.path) {
        this.titleEl?.setText(this.file.basename);
        this.scheduleReload();
      } else if (this.referencedImagePaths.has(oldPath) || this.referencedImagePaths.has(file.path)) {
        this.scheduleReload(oldPath);
      } else if (this.referencedNotePaths.has(oldPath) || this.referencedNotePaths.has(file.path)) {
        this.scheduleReload();
      }
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      if (file.path === this.file.path) {
        // MIN-R2: invalidate any in-flight reload before clearing preview resources.
        this.loadSeq += 1;
        if (this.reloadTimer) {
          window.clearTimeout(this.reloadTimer);
          this.reloadTimer = 0;
        }
        this.loadedBoard = null;
        releaseEmbedImages(this.decodedImages);
        this.notePreviews.clear();
        if (this.canvasEl) {
          this.canvasEl.width = 1;
          this.canvasEl.height = 1;
        }
        this.titleEl?.setText(this.file.basename);
        this.metaEl?.setText(t("embed.error"));
        return;
      }
      if (this.referencedImagePaths.has(file.path)) this.scheduleReload(file.path);
      else if (this.referencedNotePaths.has(file.path)) this.scheduleReload();
    }));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (this.referencedImagePaths.has(file.path) || this.referencedNotePaths.has(file.path)) {
        this.scheduleReload();
      }
    }));
    if (!this.initialLoadPromise) {
      this.initialLoadPromise = this.reload();
    }
  }

  loadFile(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.ensureDom();
    if (!this.initialLoadPromise) {
      this.initialLoadPromise = this.reload();
    }
    return this.initialLoadPromise;
  }

  private scheduleReload(evictImagePath?: string): void {
    if (this.disposed) return;
    // M7-04: immediately invalidate any in-flight reload so stale decodes can never commit back into cache.
    this.loadSeq += 1;
    if (evictImagePath) {
      const oldEntry = this.decodedImages.get(evictImagePath);
      if (oldEntry) {
        releaseEmbedSource(oldEntry.img);
        this.decodedImages.delete(evictImagePath);
      }
    }
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    this.reloadTimer = window.setTimeout(() => {
      this.reloadTimer = 0;
      void this.reload();
    }, 180);
  }

  private async reload(): Promise<void> {
    if (this.disposed || !this.canvasEl || !this.titleEl || !this.metaEl) return;
    const seq = ++this.loadSeq;
    const stillCurrent = (): boolean => !this.disposed && seq === this.loadSeq;
    const canvas = this.canvasEl;
    const titleEl = this.titleEl;
    const metaEl = this.metaEl;
    try {
      const raw = await this.app.vault.read(this.file);
      if (!stillCurrent()) return;
      const board = parseBoard(raw);
      this.loadedBoard = board;
      titleEl.setText(this.file.basename);
      const strokeCount = board.elements.filter((e) => e.type === "stroke").length;
      const imageElements = board.elements.filter((e) => e.type === "image");
      const noteElements = board.elements.filter((e) => e.type === "note");
      const cardCount = board.elements.filter((e) => e.type === "text" || e.type === "note" || e.type === "shape").length;
      this.referencedImagePaths = new Set(imageElements.map((e) => e.path));
      this.referencedNotePaths = new Set(noteElements.map((e) => e.path));
      metaEl.setText(
        cardCount > 0
          ? t("embed.metaFull", { strokes: strokeCount, images: imageElements.length, cards: cardCount })
          : t("embed.metaBasic", { strokes: strokeCount, images: imageElements.length })
      );
      renderBoardPreviewToCanvas(canvas, board, this.getSettings(), toEmbedImageMap(this.decodedImages), this.notePreviews);

      const uniqueImagePaths = [...this.referencedImagePaths];
      const maxDim = Math.max(1, Math.min(PREVIEW_WIDTH,
        Math.floor(Math.sqrt(EMBED_PIXEL_BUDGET / Math.max(1, uniqueImagePaths.length)))));
      const uniqueNotePaths = [...this.referencedNotePaths].slice(0, EMBED_MAX_NOTES);
      const nextImages = new Map<string, CachedEmbedImage>();
      const newlyLoaded: Array<HTMLImageElement | HTMLCanvasElement> = [];

      // Recheck cached sizes when a board gains images and the per-path share shrinks.
      for (const [path, cached] of this.decodedImages) {
        const img = cached.img;
        const dim = "naturalWidth" in img ? Math.max(img.naturalWidth, img.naturalHeight) : Math.max(img.width, img.height);
        const file = this.referencedImagePaths.has(path) && this.app.vault.getAbstractFileByPath(path);
        if (file instanceof TFile && file === cached.file && cached.mtime === (file.stat?.mtime ?? 0) && cached.size === (file.stat?.size ?? 0)
            && dim > 0 && dim <= maxDim && (!("complete" in img) || img.complete)) {
          nextImages.set(path, cached);
        } else {
          releaseEmbedSource(img);
          this.decodedImages.delete(path);
        }
      }
      const imageTask = runBounded(uniqueImagePaths, EMBED_IMAGE_CONCURRENCY, async (path) => {
        if (nextImages.has(path)) return;
        const entry = this.app.vault.getAbstractFileByPath(path);
        if (!(entry instanceof TFile)) return;
        const mtime = entry.stat?.mtime ?? 0;
        const size = entry.stat?.size ?? 0;
        const img = await loadEmbedImage(this.app, path, maxDim);
        if (!img) return;
        if (!stillCurrent()) {
          releaseEmbedSource(img);
          return;
        }
        newlyLoaded.push(img);
        nextImages.set(path, { img, file: entry, mtime, size });
      }, stillCurrent);

      const noteTask = uniqueNotePaths.length > 0
        ? loadEmbedNotePreviews(this.app, uniqueNotePaths, stillCurrent)
        : Promise.resolve(new Map<string, NotePreview>());

      const [, nextNotes] = await Promise.all([imageTask, noteTask]);
      if (!stillCurrent()) {
        for (const img of newlyLoaded) releaseEmbedSource(img);
        return;
      }
      this.decodedImages = nextImages;
      this.notePreviews = nextNotes;
      renderBoardPreviewToCanvas(canvas, board, this.getSettings(), toEmbedImageMap(this.decodedImages), this.notePreviews);
    } catch {
      if (!stillCurrent()) return;
      this.loadedBoard = null;
      releaseEmbedImages(this.decodedImages);
      this.notePreviews.clear();
      canvas.width = 1;
      canvas.height = 1;
      titleEl.setText(this.file.basename);
      metaEl.setText(t("embed.error"));
    }
  }

  onunload(): void {
    this.disposed = true;
    this.loadSeq += 1;
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    this.reloadTimer = 0;
    this.loadedBoard = null;
    releaseEmbedImages(this.decodedImages);
    this.notePreviews.clear();
    this.referencedImagePaths.clear();
    this.referencedNotePaths.clear();
    if (this.canvasEl) {
      this.canvasEl.width = 1;
      this.canvasEl.height = 1;
    }
    this.canvasEl = null;
    this.titleEl = null;
    this.metaEl = null;
    this.initialLoadPromise = null;
    this.mounted = false;
    delete this.containerEl.dataset.infiniteBoardRendered;
    this.containerEl.removeClass("infinite-board-embed-host");
    this.containerEl.empty();
  }
}

export function registerBoardEmbedProcessor(plugin: Plugin, getSettings: () => PluginSettings): void {
  const activeEmbeds = new Set<BoardEmbedComponent>();
  const trackEmbed = (child: BoardEmbedComponent): BoardEmbedComponent => {
    activeEmbeds.add(child);
    child.register(() => activeEmbeds.delete(child));
    return child;
  };
  const cleanupActiveEmbeds = (): void => {
    for (const child of [...activeEmbeds]) {
      activeEmbeds.delete(child);
      try { child.unload(); } catch { /* best-effort teardown */ }
    }
  };
  const registry = (plugin.app as unknown as { embedRegistry?: ObsidianEmbedRegistry }).embedRegistry;
  // MIN7-02: require visible embedByExtension map + unregisterExtension so unload can strictly prove ownership.
  if (
    registry &&
    typeof registry.registerExtension === "function" &&
    typeof registry.unregisterExtension === "function" &&
    registry.embedByExtension &&
    typeof registry.embedByExtension === "object"
  ) {
    const creator: ObsidianEmbedCreator = (ctx, file, subpath) =>
      trackEmbed(new BoardEmbedComponent(ctx, file, subpath, getSettings));
    let registered = false;
    try {
      registry.registerExtension("board", creator);
      registered = true;
    } catch (error) {
      console.warn("Infinite Board: native embedRegistry registration failed; falling back to post-processor", error);
    }
    if (registered) {
      plugin.register(() => {
        cleanupActiveEmbeds();
        if (registry.embedByExtension?.["board"] === creator) {
          registry.unregisterExtension?.("board");
        }
      });
      return;
    }
  }

  plugin.register(cleanupActiveEmbeds);
  plugin.registerMarkdownPostProcessor((el, ctx) => {
    const embeds = el.querySelectorAll<HTMLElement>(".internal-embed");
    for (const embed of Array.from(embeds)) {
      const src = embed.getAttribute("src");
      if (!src) continue;
      const target = plugin.app.metadataCache.getFirstLinkpathDest(src, ctx.sourcePath);
      if (!(target instanceof TFile) || target.extension !== "board") continue;
      if (embed.dataset.infiniteBoardRendered === "true" || embed.querySelector(".infinite-board-embed-card")) continue;
      const child = trackEmbed(new BoardEmbedComponent(
        { app: plugin.app, containerEl: embed, sourcePath: ctx.sourcePath },
        target,
        "",
        getSettings
      ));
      ctx.addChild(child);
      void child.loadFile();
    }
  });
}
