import { App, MarkdownRenderChild, Plugin, TFile } from "obsidian";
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
  images: ReadonlyMap<string, HTMLImageElement> = new Map(),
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
        drawImageElement(ctx, image, img, img);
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

function loadEmbedImage(app: App, path: string): Promise<HTMLImageElement | null> {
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
      if (!value) img.src = "";
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = app.vault.getResourcePath(file);
  });
}

const EMBED_MAX_IMAGES = 64;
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

function releaseEmbedImage(img: HTMLImageElement): void {
  img.onload = null;
  img.onerror = null;
  img.src = "";
}

function releaseEmbedImages(map: Map<string, HTMLImageElement>): void {
  for (const img of map.values()) releaseEmbedImage(img);
  map.clear();
}

export function registerBoardEmbedProcessor(plugin: Plugin, getSettings: () => PluginSettings): void {
  plugin.registerMarkdownPostProcessor((el, ctx) => {
    const embeds = el.querySelectorAll<HTMLElement>(".internal-embed");
    for (const embed of Array.from(embeds)) {
      const src = embed.getAttribute("src");
      if (!src) continue;
      const target = plugin.app.metadataCache.getFirstLinkpathDest(src, ctx.sourcePath);
      if (!(target instanceof TFile) || target.extension !== "board") continue;
      if (embed.dataset.infiniteBoardRendered === "true") continue;
      embed.dataset.infiniteBoardRendered = "true";

      const card = document.createElement("div");
      card.className = "infinite-board-embed-card";
      const canvas = card.createEl("canvas", {
        cls: "infinite-board-embed-canvas",
        attr: { "aria-label": t("embed.previewAria", { name: target.basename }) }
      });
      const footer = card.createDiv({ cls: "infinite-board-embed-footer" });
      const titleEl = footer.createSpan({ cls: "infinite-board-embed-title", text: target.basename });
      const metaEl = footer.createSpan({ cls: "infinite-board-embed-meta", text: t("embed.loading") });
      const openBtn = footer.createEl("button", {
        cls: "infinite-board-embed-open",
        text: t("embed.open"),
        attr: { type: "button", "aria-label": t("embed.openAria", { name: target.basename }) }
      });
      openBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        void plugin.app.workspace.getLeaf("tab").openFile(target);
      });
      card.addEventListener("click", () => {
        void plugin.app.workspace.getLeaf("tab").openFile(target);
      });
      embed.empty();
      embed.appendChild(card);

      const child = new MarkdownRenderChild(card);
      const targetFile = target;
      let decodedImages = new Map<string, HTMLImageElement>();
      let notePreviews = new Map<string, NotePreview>();
      let referencedImagePaths = new Set<string>();
      let referencedNotePaths = new Set<string>();
      let loadedBoard: BoardData | null = null;
      let loadSeq = 0;
      let reloadTimer = 0;
      let disposed = false;

      const reload = async (): Promise<void> => {
        const seq = ++loadSeq;
        const stillCurrent = (): boolean => !disposed && seq === loadSeq;
        try {
          const raw = await plugin.app.vault.read(targetFile);
          if (!stillCurrent()) return;
          const board = parseBoard(raw);
          loadedBoard = board;
          titleEl.setText(targetFile.basename);
          const strokeCount = board.elements.filter((e) => e.type === "stroke").length;
          const imageElements = board.elements.filter((e) => e.type === "image");
          const noteElements = board.elements.filter((e) => e.type === "note");
          const cardCount = board.elements.filter((e) => e.type === "text" || e.type === "note" || e.type === "shape").length;
          referencedImagePaths = new Set(imageElements.map((e) => e.path));
          referencedNotePaths = new Set(noteElements.map((e) => e.path));
          metaEl.setText(cardCount > 0 ? t("embed.metaFull", { strokes: strokeCount, images: imageElements.length, cards: cardCount }) : t("embed.metaBasic", { strokes: strokeCount, images: imageElements.length }));
          renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages, notePreviews);

          const uniqueImagePaths = [...referencedImagePaths].slice(0, EMBED_MAX_IMAGES);
          const uniqueNotePaths = [...referencedNotePaths].slice(0, EMBED_MAX_NOTES);
          const nextImages = new Map<string, HTMLImageElement>();
          const newlyLoaded: HTMLImageElement[] = [];

          const imageTask = runBounded(uniqueImagePaths, EMBED_CONCURRENCY, async (path) => {
            const existing = decodedImages.get(path);
            if (existing && existing.complete && existing.naturalWidth > 0) {
              nextImages.set(path, existing);
              return;
            }
            const img = await loadEmbedImage(plugin.app, path);
            if (!img) return;
            if (!stillCurrent()) {
              releaseEmbedImage(img);
              return;
            }
            newlyLoaded.push(img);
            nextImages.set(path, img);
          }, stillCurrent);

          const noteTask = uniqueNotePaths.length > 0
            ? loadEmbedNotePreviews(plugin.app, uniqueNotePaths, stillCurrent)
            : Promise.resolve(new Map<string, NotePreview>());

          const [, nextNotes] = await Promise.all([imageTask, noteTask]);
          if (!stillCurrent()) {
            for (const img of newlyLoaded) releaseEmbedImage(img);
            return;
          }
          for (const [oldPath, oldImg] of decodedImages) {
            if (nextImages.get(oldPath) !== oldImg) releaseEmbedImage(oldImg);
          }
          decodedImages = nextImages;
          notePreviews = nextNotes;
          renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages, notePreviews);
        } catch {
          if (!stillCurrent()) return;
          loadedBoard = null;
          releaseEmbedImages(decodedImages);
          notePreviews.clear();
          canvas.width = 1;
          canvas.height = 1;
          titleEl.setText(targetFile.basename);
          metaEl.setText(t("embed.error"));
        }
      };

      const scheduleReload = (evictImagePath?: string): void => {
        if (disposed) return;
        if (evictImagePath) {
          const oldImg = decodedImages.get(evictImagePath);
          if (oldImg) {
            releaseEmbedImage(oldImg);
            decodedImages.delete(evictImagePath);
          }
        }
        if (reloadTimer) window.clearTimeout(reloadTimer);
        reloadTimer = window.setTimeout(() => {
          reloadTimer = 0;
          void reload();
        }, 180);
      };

      child.registerEvent(plugin.app.workspace.on("css-change", () => {
        if (!disposed && loadedBoard) {
          renderBoardPreviewToCanvas(canvas, loadedBoard, getSettings(), decodedImages, notePreviews);
        }
      }));
      child.registerEvent(plugin.app.vault.on("modify", (file) => {
        if (file.path === targetFile.path || referencedNotePaths.has(file.path)) {
          scheduleReload();
        } else if (referencedImagePaths.has(file.path)) {
          scheduleReload(file.path);
        }
      }));
      child.registerEvent(plugin.app.vault.on("rename", (file, oldPath) => {
        if (file === targetFile) {
          titleEl.setText(targetFile.basename);
          scheduleReload();
        } else if (referencedImagePaths.has(oldPath) || referencedImagePaths.has(file.path)) {
          scheduleReload(oldPath);
        } else if (referencedNotePaths.has(oldPath) || referencedNotePaths.has(file.path)) {
          scheduleReload();
        }
      }));
      child.registerEvent(plugin.app.vault.on("delete", (file) => {
        if (file.path === targetFile.path) {
          // MIN-R2: invalidate any in-flight reload before clearing preview resources.
          loadSeq += 1;
          if (reloadTimer) {
            window.clearTimeout(reloadTimer);
            reloadTimer = 0;
          }
          loadedBoard = null;
          releaseEmbedImages(decodedImages);
          notePreviews.clear();
          canvas.width = 1;
          canvas.height = 1;
          titleEl.setText(targetFile.basename);
          metaEl.setText(t("embed.error"));
          return;
        }
        if (referencedImagePaths.has(file.path)) scheduleReload(file.path);
        else if (referencedNotePaths.has(file.path)) scheduleReload();
      }));
      child.registerEvent(plugin.app.vault.on("create", (file) => {
        if (referencedImagePaths.has(file.path) || referencedNotePaths.has(file.path)) {
          scheduleReload();
        }
      }));
      child.register(() => {
        disposed = true;
        if (reloadTimer) window.clearTimeout(reloadTimer);
        reloadTimer = 0;
        loadedBoard = null;
        releaseEmbedImages(decodedImages);
        notePreviews.clear();
        referencedImagePaths.clear();
        referencedNotePaths.clear();
        canvas.width = 1;
        canvas.height = 1;
      });
      ctx.addChild(child);

      void reload();
    }
  });
}
