import { Component, Platform, setIcon } from "obsidian";
import { BoardElement, Camera, Tool } from "../model/types";
import { ImageEditMode } from "../selection/controller";
import { Bounds, isBoxElement, isLineLikeShape } from "../selection/geometry";
import { Alignment, Distribution } from "../selection/operations";

export interface SelectionToolbarCallbacks {
  duplicate(): void;
  toggleImageEditMode(mode: Exclude<ImageEditMode, null>): void;
  toggleLock(): void;
  openImage(): void;
  openNote(): void;
  editText(): void;
  connectArrow(): void;
  deleteSelection(): void;
  align(alignment: Alignment): void;
  distribute(direction: Distribution): void;
  gridArrange(): void;
  recolorSelection(color: string, target: "ink" | "fill"): void;
  scaleStrokeSize(factor: number): void;
  groupSelection(): void;
  ungroupSelection(): void;
  isSelectionGrouped(): boolean;
  copySelectionAsImage(): void;
  getTool(): Tool;
  getSelected(): BoardElement[];
  getBounds(): Bounds | null;
  getCamera(): Camera;
  getCanvasSize(): { width: number; height: number };
  getEditMode(): ImageEditMode | null;
  setImageEditMode(mode: ImageEditMode | null): void;
}

const SINGLE_BOX_BASE = new Set(["duplicate", "rotate", "lock", "copy-image", "ungroup", "delete"]);
const MULTI_BOX_ACTIONS = new Set([
  "connect-arrow", "group", "ungroup",
  "align-left", "align-center-x", "align-right",
  "align-top", "align-center-y", "align-bottom",
  "distribute-horizontal", "distribute-vertical", "grid-arrange",
  "stroke-style", "copy-image", "duplicate", "delete"
]);
const INK_STYLE_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30", "#8e44ad"] as const;
const FILL_STYLE_COLORS = ["#fff3a3", "#ffd6e7", "#d6ecff", "#d7f5dc", "#e8dcff", "#ffffff", "transparent"] as const;

export class SelectionToolbarView {
  el: HTMLElement | null = null;
  private stylePopover: HTMLElement | null = null;
  private fillRow: HTMLElement | null = null;
  private styleOpen = false;
  private readonly buttons = new Map<string, HTMLButtonElement>();

  constructor(private readonly callbacks: SelectionToolbarCallbacks) {}

  build(parent: HTMLElement, uiEvents: Component): void {
    this.buttons.clear();
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    const actions: Array<[string, string, string, () => void]> = [
      ["edit-text", "pencil", "编辑文字", () => this.callbacks.editText()],
      ["open-note", "external-link", "打开关联笔记", () => this.callbacks.openNote()],
      ["connect-arrow", "arrow-right", "连接箭头", () => this.callbacks.connectArrow()],
      ["stroke-style", "palette", "修改颜色与样式", () => {
        this.styleOpen = !this.styleOpen;
        this.update();
      }],
      ["group", "group", "组合选中元素", () => this.callbacks.groupSelection()],
      ["ungroup", "ungroup", "取消组合", () => this.callbacks.ungroupSelection()],
      ["duplicate", "copy-plus", "建立副本", () => this.callbacks.duplicate()],
      ["crop", "crop", "裁剪", () => this.callbacks.toggleImageEditMode("crop")],
      ["rotate", "rotate-cw", "旋转", () => this.callbacks.toggleImageEditMode("rotate")],
      ["lock", "lock-keyhole", "锁定", () => this.callbacks.toggleLock()],
      ["open", "image", "打开图片查看", () => this.callbacks.openImage()],
      ["copy-image", "clipboard-copy", "复制为高清图片", () => this.callbacks.copySelectionAsImage()],
      ["align-left", "align-start-vertical", "左对齐", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "水平居中", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "右对齐", () => this.callbacks.align("right")],
      ["align-top", "align-start-horizontal", "顶对齐", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "垂直居中", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "底对齐", () => this.callbacks.align("bottom")],
      ["distribute-horizontal", "columns-3", "水平等距分布", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "垂直等距分布", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "网格式整理", () => this.callbacks.gridArrange()],
      ["delete", "trash-2", "删除", () => this.callbacks.deleteSelection()]
    ];
    for (const [key, icon, label, action] of actions) {
      const button = toolbar.createEl("button", {
        cls: "infinite-board-selection-action",
        attr: { type: "button", "aria-label": label, title: label, "data-action": key }
      });
      setIcon(button, icon);
      uiEvents.registerDomEvent(button, "click", action);
      this.buttons.set(key, button);
    }

    const popover = toolbar.createDiv({ cls: "infinite-board-style-popover", attr: { role: "group", "aria-label": "调整选中元素样式" } });
    popover.hidden = true;
    uiEvents.registerDomEvent(popover, "pointerdown", (event) => event.stopPropagation());
    const inkRow = popover.createDiv({ cls: "infinite-board-style-row" });
    for (const color of INK_STYLE_COLORS) {
      const swatch = inkRow.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": `改为颜色 ${color}`, "data-recolor": color }
      });
      swatch.style.setProperty("--swatch-color", color);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color, "ink"));
    }
    const thinner = inkRow.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "细",
      attr: { type: "button", "aria-label": "变细或缩小字号", "data-size-action": "thinner" }
    });
    const thicker = inkRow.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "粗",
      attr: { type: "button", "aria-label": "变粗或放大字号", "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));

    const fillRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-style-fill-row" });
    fillRow.createSpan({ cls: "infinite-board-style-row-label", text: "底色" });
    for (const fill of FILL_STYLE_COLORS) {
      const isClear = fill === "transparent";
      const swatch = fillRow.createEl("button", {
        cls: `infinite-board-style-swatch${isClear ? " is-transparent" : ""}`,
        attr: {
          type: "button",
          "aria-label": isClear ? "清除底色" : `设置底色 ${fill}`,
          "data-refill": fill
        }
      });
      if (!isClear) swatch.style.setProperty("--swatch-color", fill);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(fill, "fill"));
    }

    this.stylePopover = popover;
    this.fillRow = fillRow;
    this.el = toolbar;
  }

  update(): void {
    const toolbar = this.el;
    if (!toolbar) return;
    const selected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const allBoxes = selected.length > 0 && selected.every(isBoxElement);
    const singleBox = allBoxes && selected.length === 1;
    const singleItem = singleBox ? selected[0] : null;
    const multipleBoxes = allBoxes && selected.length > 1;
    const strokeOrMixed = selected.length > 0 && !allBoxes;
    const hasStylable = selected.some((element) => !element.locked && (element.type === "stroke" || element.type === "text" || element.type === "shape"));
    const hasFillable = selected.some((element) => !element.locked && (element.type === "text" || (element.type === "shape" && !isLineLikeShape(element))));
    const canConnect = selected.length === 2
      && selected.every((element) => !element.locked && !isLineLikeShape(element));
    const grouped = selected.length > 0 && this.callbacks.isSelectionGrouped();
    const canGroup = selected.filter((element) => !element.locked).length >= 2;
    const anyUnlocked = selected.some((element) => !element.locked);

    if (!singleBox && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    if (singleItem && singleItem.type !== "image" && this.callbacks.getEditMode() === "crop") {
      this.callbacks.setImageEditMode(null);
    }
    if (!hasStylable) this.styleOpen = false;
    toolbar.hidden = selected.length === 0;
    if (selected.length === 0) return;

    for (const [key, button] of this.buttons) {
      let visible = false;
      if (singleItem) {
        visible = SINGLE_BOX_BASE.has(key) && (key !== "ungroup" || grouped);
        if (singleItem.type === "image") visible = visible || key === "crop" || key === "open";
        if (singleItem.type === "note") visible = visible || key === "open-note";
        if (singleItem.type === "text" || singleItem.type === "shape") visible = visible || key === "edit-text" || (key === "stroke-style" && hasStylable);
      } else if (multipleBoxes) {
        visible = MULTI_BOX_ACTIONS.has(key)
          && (key !== "group" || canGroup)
          && (key !== "ungroup" || grouped)
          && (key !== "stroke-style" || hasStylable)
          && (key !== "connect-arrow" || canConnect);
      } else {
        visible = key === "duplicate" || key === "copy-image" || key === "lock" || key === "delete"
          || (key === "stroke-style" && hasStylable)
          || (key === "connect-arrow" && canConnect)
          || (key === "group" && canGroup)
          || (key === "ungroup" && grouped);
      }
      button.hidden = !visible;
      button.disabled = false;
      button.removeAttribute("aria-pressed");
      button.classList.remove("is-active");
    }

    if (singleItem) {
      const locked = Boolean(singleItem.locked);
      for (const key of ["crop", "rotate", "edit-text", "delete"]) {
        const button = this.buttons.get(key);
        if (button) button.disabled = locked;
      }
      const lockButton = this.buttons.get("lock");
      if (lockButton) {
        const label = locked ? "解锁" : "锁定";
        lockButton.setAttribute("aria-label", label);
        lockButton.setAttribute("title", label);
        setIcon(lockButton, locked ? "lock-open" : "lock-keyhole");
      }
      for (const mode of ["crop", "rotate"] as const) {
        const button = this.buttons.get(mode);
        const active = !locked && this.callbacks.getEditMode() === mode;
        button?.classList.toggle("is-active", active);
        button?.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (locked && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    } else if (multipleBoxes) {
      const disabled = selected.some((element) => element.locked);
      for (const buttonKey of MULTI_BOX_ACTIONS) {
        if (buttonKey === "copy-image" || buttonKey === "duplicate" || buttonKey === "ungroup" || buttonKey === "stroke-style") continue;
        const element = this.buttons.get(buttonKey);
        if (element) element.disabled = disabled || (buttonKey.startsWith("distribute-") && selected.length < 3);
      }
    } else {
      const deleteButton = this.buttons.get("delete");
      if (deleteButton) deleteButton.disabled = !anyUnlocked;
      const lockButton = this.buttons.get("lock");
      if (lockButton) {
        const allLocked = selected.every((element) => element.locked);
        const label = allLocked ? "解锁" : "锁定";
        lockButton.setAttribute("aria-label", label);
        lockButton.setAttribute("title", label);
        setIcon(lockButton, allLocked ? "lock-open" : "lock-keyhole");
      }
    }

    const styleBtn = this.buttons.get("stroke-style");
    if (styleBtn) {
      styleBtn.classList.toggle("is-active", this.styleOpen && hasStylable);
      styleBtn.setAttribute("aria-pressed", this.styleOpen && hasStylable ? "true" : "false");
    }
    if (this.fillRow) this.fillRow.hidden = !hasFillable;
    if (this.stylePopover) this.stylePopover.hidden = !(hasStylable && this.styleOpen);

    toolbar.classList.toggle("is-single-image", singleBox);
    toolbar.classList.toggle("is-multi-image", multipleBoxes);
    toolbar.classList.toggle("is-stroke-selection", strokeOrMixed);

    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const screenX = camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom;
    const screenY = camera.y + bounds.minY * camera.zoom;
    const halfWidth = Math.max(24, toolbar.offsetWidth / 2);
    toolbar.style.left = `${Math.max(halfWidth + 7, Math.min(canvasSize.width - halfWidth - 7, screenX))}px`;
    const bottomReserve = Platform.isMobile && window.matchMedia("(max-width: 700px)").matches ? 124 : 64;
    const selectionToolbarOffset = 100;
    toolbar.style.top = `${Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset))}px`;
  }
}
