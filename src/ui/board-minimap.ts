import { Component, Notice, setIcon } from "obsidian";
import { t } from "../i18n";
import { makeId } from "../model/board";
import { visitElement } from "../model/element-visitor";
import { BoardBookmark, BoardData, Camera, PaperSettings, ScreenPoint } from "../model/types";
import { adaptInkColorForCanvas } from "../rendering/dark-theme-colors";
import { isDarkPaper, paperBackgroundColor } from "../rendering/paper-background";
import { Bounds, orthogonalConnectorPolylines, unionBounds } from "../selection/geometry";
import {
  clampMinimapViewport,
  computeMinimapBounds,
  MINIMAP_HEIGHT,
  MINIMAP_PADDING,
  MINIMAP_WIDTH
} from "./board-minimap-bounds";

export { computeMinimapBounds };

export interface BoardMinimapHost {
  getData(): BoardData;
  getPaper(): PaperSettings;
  getCanvasSize(): { width: number; height: number };
  getBookmarks(): BoardBookmark[];
  setBookmarks(next: BoardBookmark[]): void;
  saveSettings(): void;
  jumpToCamera(camera: Camera): void;
  panCameraCenterTo(worldX: number, worldY: number): void;
}

const MAP_WIDTH = MINIMAP_WIDTH;
const MAP_HEIGHT = MINIMAP_HEIGHT;
const PADDING = MINIMAP_PADDING;

function minimapRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export class BoardMinimapView {
  private canvas: HTMLCanvasElement | null = null;
  private bookmarksRow: HTMLElement | null = null;
  private toggleButton: HTMLButtonElement | null = null;
  private timer = 0;
  private dragFrame = 0;
  private lastDrawAt = 0;
  private dragging = false;
  private dragPointerId: number | null = null;
  private cachedDragOrtho: Map<string, ScreenPoint[]> | null = null;
  private contentCanvas: HTMLCanvasElement | null = null;
  private contentSig = "";
  private lastTransform: { bounds: Bounds; scale: number; offsetX: number; offsetY: number } | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly host: BoardMinimapHost
  ) {}

  build(uiEvents: Component, onClose: () => void): void {
    this.container.empty();
    this.container.hidden = true;
    uiEvents.registerDomEvent(this.container, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(this.container, "touchstart", (event) => event.stopPropagation(), { passive: true });

    const header = this.container.createDiv({ cls: "infinite-board-minimap-header" });
    header.createSpan({ cls: "infinite-board-minimap-title", text: t("minimap.title") });
    const actions = header.createDiv({ cls: "infinite-board-minimap-actions" });
    const addBtn = actions.createEl("button", {
      cls: "infinite-board-minimap-add",
      text: t("minimap.add"),
      attr: { type: "button", "aria-label": t("minimap.addAria") }
    });
    const closeBtn = actions.createEl("button", {
      cls: "infinite-board-minimap-close",
      attr: { type: "button", "aria-label": t("minimap.closeAria"), title: t("common.close") }
    });
    setIcon(closeBtn, "x");
    uiEvents.registerDomEvent(addBtn, "click", () => this.addBookmark());
    uiEvents.registerDomEvent(closeBtn, "click", onClose);

    const canvas = this.container.createEl("canvas", {
      cls: "infinite-board-minimap-canvas",
      attr: { width: String(MAP_WIDTH * 2), height: String(MAP_HEIGHT * 2), "aria-label": t("minimap.canvasAria") }
    });
    this.canvas = canvas;

    const panFromEvent = (event: PointerEvent): void => {
      const transform = this.lastTransform;
      if (!transform) return;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / Math.max(1, rect.width) * MAP_WIDTH;
      const y = (event.clientY - rect.top) / Math.max(1, rect.height) * MAP_HEIGHT;
      const worldX = transform.bounds.minX + (x - transform.offsetX) / transform.scale;
      const worldY = transform.bounds.minY + (y - transform.offsetY) / transform.scale;
      this.host.panCameraCenterTo(worldX, worldY);
      this.scheduleDragDraw();
    };
    const stopDrag = (event?: PointerEvent): void => {
      if (!this.dragging) return;
      if (event && this.dragPointerId !== null && event.pointerId !== this.dragPointerId) return;
      const pid = this.dragPointerId;
      this.dragging = false;
      this.dragPointerId = null;
      this.cachedDragOrtho = null;
      if (this.dragFrame) {
        window.cancelAnimationFrame(this.dragFrame);
        this.dragFrame = 0;
      }
      if (pid !== null) {
        try {
          if (typeof canvas.hasPointerCapture === "function" && canvas.hasPointerCapture(pid)) {
            canvas.releasePointerCapture(pid);
          }
        } catch {
          // Ignore release errors when the browser already dropped pointer capture.
        }
      }
      this.drawNow();
    };
    uiEvents.registerDomEvent(canvas, "pointerdown", (event) => {
      if (this.dragging) return;
      event.preventDefault();
      this.dragging = true;
      this.dragPointerId = event.pointerId;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture errors on synthetic or already-released pointers.
      }
      panFromEvent(event);
    });
    uiEvents.registerDomEvent(canvas, "pointermove", (event) => {
      if (!this.dragging || event.pointerId !== this.dragPointerId) return;
      panFromEvent(event);
    });
    uiEvents.registerDomEvent(canvas, "pointerup", stopDrag);
    uiEvents.registerDomEvent(canvas, "pointercancel", stopDrag);
    uiEvents.registerDomEvent(canvas, "lostpointercapture", () => stopDrag());
    uiEvents.registerDomEvent(window, "blur", () => stopDrag());

    this.bookmarksRow = this.container.createDiv({ cls: "infinite-board-bookmark-row" });
    this.renderBookmarks();
  }

  attachToggleButton(button: HTMLButtonElement): void {
    this.toggleButton = button;
    this.syncToggleState();
  }

  private syncToggleState(): void {
    if (!this.toggleButton) return;
    const open = this.isOpen;
    this.toggleButton.classList.toggle("is-active", open);
    this.toggleButton.setAttribute("aria-pressed", open ? "true" : "false");
  }

  get isOpen(): boolean {
    return !this.container.hidden;
  }

  toggle(): void {
    this.container.hidden = !this.container.hidden;
    this.syncToggleState();
    if (!this.container.hidden) {
      this.renderBookmarks();
      this.drawNow();
    }
  }

  hide(): void {
    this.container.hidden = true;
    this.syncToggleState();
    this.clearTimer();
    this.dragging = false;
    this.dragPointerId = null;
    this.cachedDragOrtho = null;
    this.releaseContentCache();
  }

  scheduleUpdate(): void {
    if (this.container.hidden || this.timer) return;
    const delay = Math.max(0, 120 - (performance.now() - this.lastDrawAt));
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.drawNow();
    }, delay);
  }

  private scheduleDragDraw(): void {
    if (this.container.hidden || this.dragFrame) return;
    this.dragFrame = window.requestAnimationFrame(() => {
      this.dragFrame = 0;
      this.drawNow();
    });
  }

  dispose(): void {
    this.clearTimer();
    this.dragging = false;
    this.dragPointerId = null;
    this.cachedDragOrtho = null;
    this.releaseContentCache();
    this.lastTransform = null;
  }

  private releaseContentCache(): void {
    if (this.contentCanvas) {
      this.contentCanvas.width = 1;
      this.contentCanvas.height = 1;
    }
    this.contentCanvas = null;
    this.contentSig = "";
  }

  private clearTimer(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.dragFrame) window.cancelAnimationFrame(this.dragFrame);
    this.dragFrame = 0;
  }

  private addBookmark(): void {
    const existing = this.host.getBookmarks();
    if (existing.length >= 12) {
      new Notice(t("minimap.limitNotice"), 2600);
      return;
    }
    const camera = this.host.getData().camera;
    const next: BoardBookmark = {
      id: makeId("bm"),
      name: t("minimap.defaultName", { n: existing.length + 1 }),
      camera: { x: camera.x, y: camera.y, zoom: camera.zoom }
    };
    this.host.setBookmarks([...existing, next]);
    this.host.saveSettings();
    this.renderBookmarks();
    this.drawNow();
    new Notice(t("minimap.savedNotice", { name: next.name }), 2000);
  }

  refreshLanguage(): void {
    this.container.setAttribute("aria-label", t("minimap.toggleTitle"));
    const titleEl = this.container.querySelector(".infinite-board-minimap-title");
    if (titleEl) titleEl.textContent = t("minimap.title");
    const addBtn = this.container.querySelector(".infinite-board-minimap-add");
    if (addBtn) {
      addBtn.textContent = t("minimap.add");
      addBtn.setAttribute("aria-label", t("minimap.addAria"));
    }
    const closeBtn = this.container.querySelector(".infinite-board-minimap-close");
    if (closeBtn) {
      closeBtn.setAttribute("aria-label", t("minimap.closeAria"));
      closeBtn.setAttribute("title", t("common.close"));
    }
    this.canvas?.setAttribute("aria-label", t("minimap.canvasAria"));
    this.renderBookmarks();
  }

  renderBookmarks(): void {
    const row = this.bookmarksRow;
    if (!row) return;
    row.empty();
    const bookmarks = this.host.getBookmarks();
    row.hidden = false;
    if (bookmarks.length === 0) {
      row.createSpan({ cls: "infinite-board-bookmark-empty", text: t("minimap.empty") });
      return;
    }
    for (const bm of bookmarks) {
      const chip = row.createDiv({
        cls: "infinite-board-bookmark-chip",
        attr: { "data-bookmark-id": bm.id }
      });
      const applyBtn = chip.createEl("button", {
        cls: "infinite-board-bookmark-apply",
        attr: { type: "button", "aria-label": t("minimap.jumpAria", { name: bm.name }) }
      });
      applyBtn.createSpan({ cls: "infinite-board-bookmark-dot", attr: { "aria-hidden": "true" } });
      applyBtn.createSpan({ text: bm.name });
      const remove = chip.createEl("button", {
        cls: "infinite-board-bookmark-remove",
        attr: { type: "button", "aria-label": t("minimap.removeAria"), title: t("common.remove") }
      });
      setIcon(remove, "x");
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.host.setBookmarks(this.host.getBookmarks().filter((item) => item.id !== bm.id));
        this.host.saveSettings();
        this.renderBookmarks();
        this.drawNow();
      });
      chip.addEventListener("click", (event) => {
        if ((event.target as Element | null)?.closest(".infinite-board-bookmark-remove")) return;
        this.host.jumpToCamera({ ...bm.camera });
        this.drawNow();
      });
    }
  }

  drawNow(): void {
    const canvas = this.canvas;
    if (!canvas || this.container.hidden) return;
    this.lastDrawAt = performance.now();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const paper = this.host.getPaper();
    const darkCanvas = isDarkPaper(paper);
    const dpr = 2;
    const data = this.host.getData();
    const canvasSize = this.host.getCanvasSize();
    const viewWorld: Bounds = {
      minX: -data.camera.x / data.camera.zoom,
      minY: -data.camera.y / data.camera.zoom,
      maxX: (Math.max(1, canvasSize.width) - data.camera.x) / data.camera.zoom,
      maxY: (Math.max(1, canvasSize.height) - data.camera.y) / data.camera.zoom
    };
    let transform = this.dragging && this.lastTransform ? this.lastTransform : null;
    if (!transform) {
      const contentBounds = unionBounds(data.elements);
      const bounds = computeMinimapBounds(contentBounds, viewWorld, PADDING);
      const worldW = Math.max(1, bounds.maxX - bounds.minX);
      const worldH = Math.max(1, bounds.maxY - bounds.minY);
      const scale = Math.min((MAP_WIDTH - 8) / worldW, (MAP_HEIGHT - 8) / worldH);
      const offsetX = (MAP_WIDTH - worldW * scale) / 2;
      const offsetY = (MAP_HEIGHT - worldH * scale) / 2;
      transform = { bounds, scale, offsetX, offsetY };
      this.lastTransform = transform;
    }
    const { bounds, scale, offsetX, offsetY } = transform;

    const firstEl = data.elements.length > 0 ? data.elements[0] : null;
    const lastEl = data.elements.length > 0 ? data.elements[data.elements.length - 1] : null;
    const bookmarks = this.host.getBookmarks();
    const nextSig = `${data.elements.length}|${firstEl?.id ?? ""}:${firstEl?.updatedAt ?? ""}|${lastEl?.id ?? ""}:${lastEl?.updatedAt ?? ""}|${paper.tone}:${paper.darkTone ?? ""}:${paper.pattern}:${paper.followObsidianTheme !== false ? 1 : 0}|${darkCanvas ? 1 : 0}|${bookmarks.length}|${Math.round(bounds.minX)},${Math.round(bounds.minY)},${Math.round(bounds.maxX)},${Math.round(bounds.maxY)}`;
    if (!this.contentCanvas) {
      this.contentCanvas = canvas.ownerDocument.createElement("canvas");
      this.contentCanvas.width = MAP_WIDTH * dpr;
      this.contentCanvas.height = MAP_HEIGHT * dpr;
      this.contentSig = "";
    }
    const toX = (wx: number) => offsetX + (wx - bounds.minX) * scale;
    const toY = (wy: number) => offsetY + (wy - bounds.minY) * scale;
    if (this.contentSig !== nextSig) {
      const bgCtx = this.contentCanvas.getContext("2d");
      if (bgCtx) {
        this.contentSig = nextSig;
        bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bgCtx.fillStyle = paperBackgroundColor(paper);
        bgCtx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
        let orthoPolylines: Map<string, ScreenPoint[]>;
        if (this.dragging && this.cachedDragOrtho) {
          orthoPolylines = this.cachedDragOrtho;
        } else if (data.elements.some((el) => el.type === "shape" && el.routing === "orthogonal")) {
          orthoPolylines = orthogonalConnectorPolylines(data.elements);
          if (this.dragging) this.cachedDragOrtho = orthoPolylines;
        } else {
          orthoPolylines = new Map();
          if (this.dragging) this.cachedDragOrtho = orthoPolylines;
        }
        for (const element of data.elements) {
          visitElement(element, {
            image: (image) => {
              bgCtx.fillStyle = "rgba(0, 122, 255, 0.22)";
              bgCtx.strokeStyle = "rgba(0, 122, 255, 0.5)";
              bgCtx.lineWidth = 0.8;
              bgCtx.fillRect(toX(image.x), toY(image.y), Math.max(2, image.width * scale), Math.max(2, image.height * scale));
              bgCtx.strokeRect(toX(image.x), toY(image.y), Math.max(2, image.width * scale), Math.max(2, image.height * scale));
            },
            text: (text) => {
              bgCtx.fillStyle = text.variant === "sticky"
                ? (text.backgroundColor ?? "#fff3a3")
                : (darkCanvas ? "rgba(235, 235, 245, 0.22)" : "rgba(60, 60, 67, 0.16)");
              bgCtx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.22)" : "rgba(0, 0, 0, 0.18)";
              bgCtx.lineWidth = 0.7;
              bgCtx.fillRect(toX(text.x), toY(text.y), Math.max(2, text.width * scale), Math.max(2, text.height * scale));
              bgCtx.strokeRect(toX(text.x), toY(text.y), Math.max(2, text.width * scale), Math.max(2, text.height * scale));
            },
            note: (note) => {
              bgCtx.fillStyle = darkCanvas ? "#3a3a40" : "#ffffff";
              bgCtx.strokeStyle = darkCanvas ? "rgba(10, 132, 255, 0.75)" : "rgba(0, 122, 255, 0.65)";
              bgCtx.lineWidth = 0.9;
              bgCtx.fillRect(toX(note.x), toY(note.y), Math.max(3, note.width * scale), Math.max(3, note.height * scale));
              bgCtx.strokeRect(toX(note.x), toY(note.y), Math.max(3, note.width * scale), Math.max(3, note.height * scale));
            },
            shape: (shape) => {
              bgCtx.strokeStyle = adaptInkColorForCanvas(shape.strokeColor, darkCanvas);
              bgCtx.fillStyle = shape.fillColor ?? "transparent";
              bgCtx.lineWidth = Math.max(0.8, shape.strokeWidth * scale);
              const x = toX(shape.x);
              const y = toY(shape.y);
              const w = Math.max(2, shape.width * scale);
              const h = Math.max(2, shape.height * scale);
              const dashed = shape.lineStyle === "dashed" || (shape.kind === "container" && shape.lineStyle !== "solid");
              bgCtx.setLineDash(dashed ? [3, 2] : []);
              if (shape.kind === "line" || shape.kind === "arrow") {
                const poly = orthoPolylines.get(shape.id);
                bgCtx.beginPath();
                if (poly && poly.length >= 2) {
                  bgCtx.moveTo(toX(poly[0].x), toY(poly[0].y));
                  for (let i = 1; i < poly.length; i += 1) bgCtx.lineTo(toX(poly[i].x), toY(poly[i].y));
                } else {
                  bgCtx.moveTo(x, y + h / 2);
                  bgCtx.lineTo(x + w, y + h / 2);
                }
                bgCtx.stroke();
              } else if (shape.kind === "container") {
                bgCtx.fillStyle = "rgba(0, 122, 255, 0.06)";
                bgCtx.fillRect(x, y, w, h);
                bgCtx.strokeRect(x, y, w, h);
              } else if (shape.kind === "cylinder") {
                const ry = Math.max(1, Math.min(h * 0.3, w * 0.16));
                bgCtx.beginPath();
                bgCtx.moveTo(x, y + ry);
                bgCtx.lineTo(x, y + h - ry);
                bgCtx.ellipse(x + w / 2, y + h - ry, w / 2, ry, 0, Math.PI, 0, true);
                bgCtx.lineTo(x + w, y + ry);
                bgCtx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI, false);
                bgCtx.closePath();
                if (shape.fillColor) bgCtx.fill();
                bgCtx.stroke();
                bgCtx.beginPath();
                bgCtx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI * 2);
                bgCtx.stroke();
              } else if (shape.kind === "ellipse") {
                bgCtx.beginPath();
                bgCtx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
                if (shape.fillColor) bgCtx.fill();
                bgCtx.stroke();
              } else if (shape.kind === "diamond") {
                bgCtx.beginPath();
                bgCtx.moveTo(x + w / 2, y);
                bgCtx.lineTo(x + w, y + h / 2);
                bgCtx.lineTo(x + w / 2, y + h);
                bgCtx.lineTo(x, y + h / 2);
                bgCtx.closePath();
                if (shape.fillColor) bgCtx.fill();
                bgCtx.stroke();
              } else if (shape.kind === "pill") {
                minimapRoundedRect(bgCtx, x, y, w, h, Math.min(w, h) / 2);
                if (shape.fillColor) bgCtx.fill();
                bgCtx.stroke();
              } else {
                if (shape.fillColor) bgCtx.fillRect(x, y, w, h);
                bgCtx.strokeRect(x, y, w, h);
              }
              bgCtx.setLineDash([]);
            },
            stroke: (stroke) => {
              if (stroke.points.length === 0) return;
              bgCtx.strokeStyle = adaptInkColorForCanvas(stroke.brush?.color ?? stroke.color, darkCanvas);
              bgCtx.globalAlpha = Math.min(0.85, stroke.brush?.opacity ?? stroke.opacity ?? 1);
              bgCtx.lineWidth = Math.max(0.8, Math.min(2.2, (stroke.brush?.size ?? stroke.size) * scale));
              bgCtx.beginPath();
              const step = Math.max(1, Math.floor(stroke.points.length / 24));
              for (let i = 0; i < stroke.points.length; i += step) {
                const px = toX(stroke.points[i].x);
                const py = toY(stroke.points[i].y);
                if (i === 0) bgCtx.moveTo(px, py);
                else bgCtx.lineTo(px, py);
              }
              const last = stroke.points[stroke.points.length - 1];
              bgCtx.lineTo(toX(last.x), toY(last.y));
              bgCtx.stroke();
              bgCtx.globalAlpha = 1;
            }
          });
        }
        // Bookmark pins
        for (const bm of bookmarks) {
          const cx = (Math.max(1, canvasSize.width) / 2 - bm.camera.x) / bm.camera.zoom;
          const cy = (Math.max(1, canvasSize.height) / 2 - bm.camera.y) / bm.camera.zoom;
          bgCtx.fillStyle = "#ff3b30";
          bgCtx.beginPath();
          bgCtx.arc(toX(cx), toY(cy), 2.5, 0, Math.PI * 2);
          bgCtx.fill();
        }
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.contentCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT);

    // Active viewport box (clamped inside minimap edges so panning far outside stays visible)
    const { x: vx, y: vy, w: vw, h: vh } = clampMinimapViewport(
      {
        x: toX(viewWorld.minX),
        y: toY(viewWorld.minY),
        w: (viewWorld.maxX - viewWorld.minX) * scale,
        h: (viewWorld.maxY - viewWorld.minY) * scale
      },
      MAP_WIDTH,
      MAP_HEIGHT
    );
    ctx.fillStyle = darkCanvas ? "rgba(10, 132, 255, 0.14)" : "rgba(0, 122, 255, 0.10)";
    ctx.strokeStyle = darkCanvas ? "#0a84ff" : "#007aff";
    ctx.lineWidth = 1.4;
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeRect(vx, vy, vw, vh);
  }
}
