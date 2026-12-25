import { App, MarkdownRenderChild, Plugin, TFile } from "obsidian";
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
        attr: { "aria-label": `画板预览：${target.basename}` }
      });
      const footer = card.createDiv({ cls: "infinite-board-embed-footer" });
      const titleEl = footer.createSpan({ cls: "infinite-board-embed-title", text: target.basename });
      const metaEl = footer.createSpan({ cls: "infinite-board-embed-meta", text: "正在载入预览…" });
      const openBtn = footer.createEl("button", {
        cls: "infinite-board-embed-open",
        text: "打开画板",
        attr: { type: "button", "aria-label": `打开画板 ${target.basename}` }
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
      const decodedImages = new Map<string, HTMLImageElement>();
      let loadedBoard: BoardData | null = null;
      let disposed = false;
      child.registerEvent(plugin.app.workspace.on("css-change", () => {
        if (!disposed && loadedBoard) {
          renderBoardPreviewToCanvas(canvas, loadedBoard, getSettings(), decodedImages);
        }
      }));
      child.register(() => {
        disposed = true;
        loadedBoard = null;
        for (const img of decodedImages.values()) {
          img.onload = null;
          img.onerror = null;
          img.src = "";
        }
        decodedImages.clear();
        canvas.width = 1;
        canvas.height = 1;
      });
      ctx.addChild(child);

      void (async () => {
        try {
          const raw = await plugin.app.vault.read(target);
          if (disposed) return;
          const board = parseBoard(raw);
          loadedBoard = board;
          const strokeCount = board.elements.filter((e) => e.type === "stroke").length;
          const imageElements = board.elements.filter((e) => e.type === "image");
          const cardCount = board.elements.filter((e) => e.type === "text" || e.type === "note" || e.type === "shape").length;
          metaEl.setText(cardCount > 0 ? `${strokeCount} 笔迹 · ${imageElements.length} 图片 · ${cardCount} 卡片/图形` : `${strokeCount} 笔迹 · ${imageElements.length} 图片`);
          renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages);

          const uniquePaths = [...new Set(imageElements.map((e) => e.path))].slice(0, 12);
          if (uniquePaths.length > 0) {
            await Promise.all(uniquePaths.map(async (path) => {
              const img = await loadEmbedImage(plugin.app, path);
              if (img && !disposed) decodedImages.set(path, img);
            }));
            if (!disposed && decodedImages.size > 0) {
              renderBoardPreviewToCanvas(canvas, board, getSettings(), decodedImages);
            }
          }
        } catch {
          if (disposed) return;
          titleEl.setText(target.basename);
          metaEl.setText("无法预览（点击打开或检查修复副本）");
        }
      })();
    }
  });
}
