import { Component, Platform, setIcon } from "obsidian";
import { BoardElement, Camera, Tool } from "../model/types";
import { ImageEditMode } from "../selection/controller";
import { Bounds } from "../selection/geometry";
import { Alignment, Distribution } from "../selection/operations";

export interface SelectionToolbarCallbacks {
  duplicate(): void;
  toggleImageEditMode(mode: Exclude<ImageEditMode, null>): void;
  toggleLock(): void;
  openImage(): void;
  deleteSelection(): void;
  align(alignment: Alignment): void;
  distribute(direction: Distribution): void;
  gridArrange(): void;
  recolorSelection(color: string): void;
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

const SINGLE_IMAGE_ACTIONS = new Set(["duplicate", "crop", "rotate", "lock", "open", "copy-image", "ungroup", "delete"]);
const MULTI_IMAGE_ACTIONS = new Set([
  "group", "ungroup",
  "align-left", "align-center-x", "align-right",
  "align-top", "align-center-y", "align-bottom",
  "distribute-horizontal", "distribute-vertical", "grid-arrange",
  "copy-image", "duplicate", "delete"
]);
const STROKE_STYLE_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30", "#8e44ad"] as const;

export class SelectionToolbarView {
  el: HTMLElement | null = null;
  private stylePopover: HTMLElement | null = null;
  private styleOpen = false;
  private readonly buttons = new Map<string, HTMLButtonElement>();

  constructor(private readonly callbacks: SelectionToolbarCallbacks) {}

  build(parent: HTMLElement, uiEvents: Component): void {
    this.buttons.clear();
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    const actions: Array<[string, string, string, () => void]> = [
      ["stroke-style", "palette", "修改笔迹颜色与粗细", () => {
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

    const popover = toolbar.createDiv({ cls: "infinite-board-style-popover", attr: { role: "group", "aria-label": "批量调整笔迹样式" } });
    popover.hidden = true;
    uiEvents.registerDomEvent(popover, "pointerdown", (event) => event.stopPropagation());
    for (const color of STROKE_STYLE_COLORS) {
      const swatch = popover.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": `改为颜色 ${color}`, "data-recolor": color }
      });
      swatch.style.setProperty("--swatch-color", color);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color));
    }
    const thinner = popover.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "细",
      attr: { type: "button", "aria-label": "笔迹变细", "data-size-action": "thinner" }
    });
    const thicker = popover.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "粗",
      attr: { type: "button", "aria-label": "笔迹变粗", "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));

    this.stylePopover = popover;
    this.el = toolbar;
  }

  update(): void {
    const toolbar = this.el;
    if (!toolbar) return;
    const selected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const allImages = selected.length > 0 && selected.every((element) => element.type === "image");
    const hasStrokes = selected.some((element) => element.type === "stroke" && !element.locked);
    const single = allImages && selected.length === 1;
    const multiple = allImages && selected.length > 1;
    const strokeOrMixed = selected.length > 0 && !allImages;
    const grouped = selected.length > 0 && this.callbacks.isSelectionGrouped();
    const canGroup = selected.filter((element) => !element.locked).length >= 2;
    const anyUnlocked = selected.some((element) => !element.locked);

    if (!single && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    if (!strokeOrMixed || !hasStrokes) this.styleOpen = false;
    toolbar.hidden = !single && !multiple && !strokeOrMixed;
    if (!single && !multiple && !strokeOrMixed) return;

    for (const [key, button] of this.buttons) {
      let visible = false;
      if (single) visible = SINGLE_IMAGE_ACTIONS.has(key) && (key !== "ungroup" || grouped);
      else if (multiple) visible = MULTI_IMAGE_ACTIONS.has(key) && (key !== "group" || canGroup) && (key !== "ungroup" || grouped);
      else {
        visible = key === "duplicate" || key === "copy-image" || key === "lock" || key === "delete"
          || (key === "stroke-style" && hasStrokes)
          || (key === "group" && canGroup)
          || (key === "ungroup" && grouped);
      }
      button.hidden = !visible;
      button.disabled = false;
      button.removeAttribute("aria-pressed");
      button.classList.remove("is-active");
    }

    if (single) {
      const image = selected[0];
      const locked = Boolean(image.locked);
      for (const key of ["crop", "rotate", "delete"]) {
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
    } else if (multiple) {
      const disabled = selected.some((element) => element.locked);
      for (const buttonKey of MULTI_IMAGE_ACTIONS) {
        if (buttonKey === "copy-image" || buttonKey === "duplicate" || buttonKey === "ungroup") continue;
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
      const styleBtn = this.buttons.get("stroke-style");
      if (styleBtn) {
        styleBtn.classList.toggle("is-active", this.styleOpen);
        styleBtn.setAttribute("aria-pressed", this.styleOpen ? "true" : "false");
      }
    }

    if (this.stylePopover) {
      this.stylePopover.hidden = !(strokeOrMixed && hasStrokes && this.styleOpen);
    }

    toolbar.classList.toggle("is-single-image", single);
    toolbar.classList.toggle("is-multi-image", multiple);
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
