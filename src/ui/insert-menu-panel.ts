import { setIcon } from "obsidian";
import { ShapeKind, TextVariant } from "../model/types";

export interface InsertMenuPanelActions {
  close(): void;
  insertText(variant: TextVariant): void;
  insertNoteCard(): void;
  insertShape(kind: ShapeKind): void;
  insertImage(): void;
}

const SHAPE_ITEMS: ReadonlyArray<{ kind: ShapeKind; icon: string; label: string }> = [
  { kind: "rectangle", icon: "square", label: "矩形" },
  { kind: "ellipse", icon: "circle", label: "圆形" },
  { kind: "diamond", icon: "diamond", label: "菱形" },
  { kind: "line", icon: "minus", label: "直线" },
  { kind: "arrow", icon: "arrow-right", label: "箭头" }
];

/**
 * Apple Freeform-inspired floating insert menu for text, sticky notes,
 * Obsidian linked note cards, geometric shapes/arrows, and images.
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

    // Group 1: Text & Cards
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "文字与卡片" });
    const textCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const textRows: Array<{ icon: string; label: string; desc: string; attr: string; action: () => void }> = [
      { icon: "type", label: "文字框", desc: "自由排版说明文字，双击编辑", attr: "text", action: () => this.actions.insertText("text") },
      { icon: "sticky-note", label: "便利贴", desc: "彩色便签卡片，适合头脑风暴", attr: "sticky", action: () => this.actions.insertText("sticky") },
      { icon: "file-text", label: "Obsidian 笔记卡片", desc: "关联仓库 Markdown，双击打开", attr: "note", action: () => this.actions.insertNoteCard() }
    ];
    textRows.forEach((item, index) => {
      if (index > 0) textCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });
      const btn = textCard.createEl("button", {
        cls: "infinite-board-freeform-row",
        attr: { type: "button", "aria-label": `插入${item.label}`, "data-insert": item.attr }
      });
      const iconEl = btn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
      setIcon(iconEl, item.icon);
      const copy = btn.createSpan({ cls: "infinite-board-freeform-copy" });
      copy.createSpan({ cls: "infinite-board-freeform-row-title", text: item.label });
      copy.createSpan({ cls: "infinite-board-freeform-row-desc", text: item.desc });
      const chevron = btn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      setIcon(chevron, "chevron-right");
      btn.addEventListener("click", item.action, { signal });
    });

    // Group 2: Geometric Shapes & Arrows
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "图形与箭头" });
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
      setIcon(iconEl, shape.icon);
      btn.createSpan({ cls: "infinite-board-insert-shape-label", text: shape.label });
      btn.addEventListener("click", () => this.actions.insertShape(shape.kind), { signal });
    }

    // Group 3: Media
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "媒体" });
    const mediaCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const imgBtn = mediaCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": "插入图片", "data-insert": "image" }
    });
    const imgIcon = imgBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(imgIcon, "image-plus");
    imgBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: "插入图片" });
    const imgChevron = imgBtn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
    setIcon(imgChevron, "chevron-right");
    imgBtn.addEventListener("click", () => this.actions.insertImage(), { signal });
  }
}
