import { t } from "../i18n";
import { Camera } from "../model/types";
import { QuickAddDirection } from "../selection/flowchart";
import { Bounds } from "../selection/geometry";

export interface QuickAddHandlesHost {
  getCamera(): Camera;
  getTargetBounds(): Bounds | null;
  isCameraInteracting?(): boolean;
  quickAdd(direction: QuickAddDirection): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const HANDLE_OFFSET = 34;
const BOTTOM_HANDLE_OFFSET = 62;

const DIRECTIONS: ReadonlyArray<{ dir: QuickAddDirection; labelKey: "quickAdd.top" | "quickAdd.right" | "quickAdd.bottom" | "quickAdd.left" }> = [
  { dir: "top", labelKey: "quickAdd.top" },
  { dir: "right", labelKey: "quickAdd.right" },
  { dir: "bottom", labelKey: "quickAdd.bottom" },
  { dir: "left", labelKey: "quickAdd.left" }
];

function createPlusIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.4");
  svg.setAttribute("stroke-linecap", "round");
  for (const [x1, y1, x2, y2] of [["12", "5", "12", "19"], ["5", "12", "19", "12"]]) {
    const line = doc.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    svg.appendChild(line);
  }
  return svg;
}

/**
 * Four directional "+" handles around a single selected box element.
 * Mounted on the host view contentEl, never inside the isolated Pencil iframe.
 */
export class QuickAddHandlesView {
  private layer: HTMLElement | null = null;
  private readonly buttons = new Map<QuickAddDirection, HTMLButtonElement>();
  private controller: AbortController | null = null;
  private lastCoordsKey = "";

  constructor(
    private readonly parent: HTMLElement,
    private readonly host: QuickAddHandlesHost
  ) {}

  build(): void {
    this.dispose();
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;

    const layer = this.parent.createDiv({ cls: "infinite-board-quick-add-layer" });
    layer.hidden = true;
    for (const { dir, labelKey } of DIRECTIONS) {
      const label = t(labelKey);
      const button = layer.createEl("button", {
        cls: "infinite-board-quick-add",
        attr: { type: "button", "aria-label": label, title: label, "data-quick-dir": dir }
      });
      button.appendChild(createPlusIcon(this.parent.ownerDocument));
      button.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
      button.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.host.quickAdd(dir);
      }, { signal });
      this.buttons.set(dir, button);
    }
    this.layer = layer;
  }

  update(): void {
    const layer = this.layer;
    if (!layer) return;
    if (this.host.isCameraInteracting?.()) {
      if (!layer.hidden) layer.hidden = true;
      return;
    }
    const bounds = this.host.getTargetBounds();
    if (!bounds) {
      if (!layer.hidden) layer.hidden = true;
      this.lastCoordsKey = "";
      return;
    }
    if (layer.hidden) layer.hidden = false;
    const camera = this.host.getCamera();
    const centerX = Math.round((camera.x + ((bounds.minX + bounds.maxX) / 2) * camera.zoom) * 2) / 2;
    const centerY = Math.round((camera.y + ((bounds.minY + bounds.maxY) / 2) * camera.zoom) * 2) / 2;
    const minX = Math.round((camera.x + bounds.minX * camera.zoom) * 2) / 2;
    const maxX = Math.round((camera.x + bounds.maxX * camera.zoom) * 2) / 2;
    const minY = Math.round((camera.y + bounds.minY * camera.zoom) * 2) / 2;
    const maxY = Math.round((camera.y + bounds.maxY * camera.zoom) * 2) / 2;
    const key = `${minX},${minY},${maxX},${maxY}`;
    if (key === this.lastCoordsKey) return;
    this.lastCoordsKey = key;
    this.place("top", centerX, minY - HANDLE_OFFSET);
    this.place("right", maxX + HANDLE_OFFSET, centerY);
    this.place("bottom", centerX, maxY + BOTTOM_HANDLE_OFFSET);
    this.place("left", minX - HANDLE_OFFSET, centerY);
  }

  refreshLabels(): void {
    for (const { dir, labelKey } of DIRECTIONS) {
      const btn = this.buttons.get(dir);
      if (!btn) continue;
      const label = t(labelKey);
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    }
  }

  dispose(): void {
    this.controller?.abort();
    this.controller = null;
    this.layer?.remove();
    this.layer = null;
    this.buttons.clear();
    this.lastCoordsKey = "";
  }

  private place(direction: QuickAddDirection, x: number, y: number): void {
    const button = this.buttons.get(direction);
    if (!button) return;
    button.style.setProperty("--ib-quick-x", `${x}px`);
    button.style.setProperty("--ib-quick-y", `${y}px`);
  }
}
