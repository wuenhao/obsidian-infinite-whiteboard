import { setIcon } from "obsidian";
import { ShapeKind, TextVariant } from "../model/types";

export interface InsertMenuPanelActions {
  close(): void;
  insertText(variant: TextVariant): void;
  insertNoteCard(): void;
  insertShape(kind: ShapeKind): void;
  insertImage(): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createShapeSvg(kind: ShapeKind): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  if (kind === "rectangle") {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "3.5");
    rect.setAttribute("y", "5");
    rect.setAttribute("width", "17");
    rect.setAttribute("height", "14");
    rect.setAttribute("rx", "3");
    rect.setAttribute("fill", "currentColor");
    rect.setAttribute("fill-opacity", "0.10");
    svg.appendChild(rect);
  } else if (kind === "ellipse") {
    const circle = document.createElementNS(SVG_NS, "ellipse");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("rx", "8.5");
    circle.setAttribute("ry", "8.5");
    circle.setAttribute("fill", "currentColor");
    circle.setAttribute("fill-opacity", "0.10");
    svg.appendChild(circle);
  } else if (kind === "diamond") {
    const poly = document.createElementNS(SVG_NS, "polygon");
    poly.setAttribute("points", "12,3 21,12 12,21 3,12");
    poly.setAttribute("fill", "currentColor");
    poly.setAttribute("fill-opacity", "0.10");
    svg.appendChild(poly);
  } else if (kind === "line") {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", "4");
    line.setAttribute("y1", "18");
    line.setAttribute("x2", "20");
    line.setAttribute("y2", "6");
    svg.appendChild(line);
  } else {
    const shaft = document.createElementNS(SVG_NS, "line");
    shaft.setAttribute("x1", "4");
    shaft.setAttribute("y1", "12");
    shaft.setAttribute("x2", "18.5");
    shaft.setAttribute("y2", "12");
    const head = document.createElementNS(SVG_NS, "polyline");
    head.setAttribute("points", "13.5,7 19.5,12 13.5,17");
    svg.appendChild(shaft);
    svg.appendChild(head);
  }
  return svg;
}

const SHAPE_ITEMS: ReadonlyArray<{ kind: ShapeKind; label: string }> = [
  { kind: "rectangle", label: "矩形" },
  { kind: "ellipse", label: "圆形" },
  { kind: "diamond", label: "菱形" },
  { kind: "line", label: "直线" },
  { kind: "arrow", label: "箭头" }
];

/**
 * Apple Freeform-inspired visual Bento insert popover for sticky notes,
 * text boxes, Obsidian linked note cards, images, and geometric shapes/arrows.
 */
export class InsertMenuPanel {
  private listenerController: AbortController | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: InsertMenuPanelActions
  ) {}

  dispose(): void {
    this.listenerController?.abort();
    this.listenerController = null;
  }

  render(): void {
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;

    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();

    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "插入元素" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "关闭插入菜单", title: "关闭" }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // 2×2 Visual Bento Grid
    const bento = this.container.createDiv({ cls: "infinite-board-insert-bento", attr: { role: "group", "aria-label": "常用元素" } });

    const stickyBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-sticky",
      attr: { type: "button", "aria-label": "插入便利贴", "data-insert": "sticky" }
    });
    const stickyArt = stickyBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniSticky = stickyArt.createSpan({ cls: "infinite-board-mini-sticky" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-med" });
    stickyBtn.createSpan({ cls: "infinite-board-bento-label", text: "便利贴" });
    stickyBtn.addEventListener("click", () => this.actions.insertText("sticky"), { signal });

    const textBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-text",
      attr: { type: "button", "aria-label": "插入文字框", "data-insert": "text" }
    });
    const textArt = textBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    textArt.createSpan({ cls: "infinite-board-mini-aa", text: "Aa" });
    textBtn.createSpan({ cls: "infinite-board-bento-label", text: "文字框" });
    textBtn.addEventListener("click", () => this.actions.insertText("text"), { signal });

    const noteBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-note",
      attr: { type: "button", "aria-label": "插入Obsidian 笔记卡片", "data-insert": "note" }
    });
    const noteArt = noteBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniCard = noteArt.createSpan({ cls: "infinite-board-mini-note" });
    const miniHeader = miniCard.createSpan({ cls: "infinite-board-mini-note-head" });
    miniHeader.createSpan({ cls: "infinite-board-mini-note-dot" });
    miniHeader.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniCard.createSpan({ cls: "infinite-board-mini-line" });
    noteBtn.createSpan({ cls: "infinite-board-bento-label", text: "笔记卡片" });
    noteBtn.addEventListener("click", () => this.actions.insertNoteCard(), { signal });

    const imgBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-image",
      attr: { type: "button", "aria-label": "插入图片", "data-insert": "image" }
    });
    const imgArt = imgBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniPhoto = imgArt.createSpan({ cls: "infinite-board-mini-photo" });
    setIcon(miniPhoto, "image-plus");
    imgBtn.createSpan({ cls: "infinite-board-bento-label", text: "插入图片" });
    imgBtn.addEventListener("click", () => this.actions.insertImage(), { signal });

    // Geometric Shapes & Arrows bar
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "图形与连线" });
    const shapeCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-insert-shapes-card" });
    const shapeGrid = shapeCard.createDiv({ cls: "infinite-board-insert-shapes", attr: { role: "group", "aria-label": "插入图形" } });
    for (const shape of SHAPE_ITEMS) {
      const btn = shapeGrid.createEl("button", {
        cls: "infinite-board-insert-shape-btn",
        attr: {
          type: "button",
          "aria-label": `插入${shape.label}`,
          title: shape.label,
          "data-insert-shape": shape.kind
        }
      });
      const iconEl = btn.createSpan({ cls: "infinite-board-insert-shape-icon", attr: { "aria-hidden": "true" } });
      iconEl.appendChild(createShapeSvg(shape.kind));
      btn.createSpan({ cls: "infinite-board-insert-shape-label", text: shape.label });
      btn.addEventListener("click", () => this.actions.insertShape(shape.kind), { signal });
    }

    this.container.createDiv({
      cls: "infinite-board-insert-tip",
      text: "选中两张卡片后点击工具条箭头可一键智能连线"
    });
  }
}
