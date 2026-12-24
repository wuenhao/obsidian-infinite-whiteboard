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
  getTool(): Tool;
  getSelected(): BoardElement[];
  getBounds(): Bounds | null;
  getCamera(): Camera;
  getCanvasSize(): { width: number; height: number };
  getEditMode(): ImageEditMode | null;
  setImageEditMode(mode: ImageEditMode | null): void;
}

const SINGLE_ACTIONS = new Set(["duplicate", "crop", "rotate", "lock", "open", "delete"]);
const MULTI_ACTIONS = new Set([
  "align-left", "align-center-x", "align-right",
  "align-top", "align-center-y", "align-bottom",
  "distribute-horizontal", "distribute-vertical", "grid-arrange"
]);

export class SelectionToolbarView {
  el: HTMLElement | null = null;
  private readonly buttons = new Map<string, HTMLButtonElement>();

  constructor(private readonly callbacks: SelectionToolbarCallbacks) {}

  build(parent: HTMLElement, uiEvents: Component): void {
    this.buttons.clear();
    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    const actions: Array<[string, string, string, () => void]> = [
      ["duplicate", "copy-plus", "建立副本", () => this.callbacks.duplicate()],
      ["crop", "crop", "裁剪", () => this.callbacks.toggleImageEditMode("crop")],
      ["rotate", "rotate-cw", "旋转", () => this.callbacks.toggleImageEditMode("rotate")],
      ["lock", "lock-keyhole", "锁定", () => this.callbacks.toggleLock()],
      ["open", "image", "打开图片查看", () => this.callbacks.openImage()],
      ["delete", "trash-2", "删除", () => this.callbacks.deleteSelection()],
      ["align-left", "align-start-vertical", "左对齐", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "水平居中", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "右对齐", () => this.callbacks.align("right")],
      ["align-top", "align-start-horizontal", "顶对齐", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "垂直居中", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "底对齐", () => this.callbacks.align("bottom")],
      ["distribute-horizontal", "columns-3", "水平等距分布", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "垂直等距分布", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "网格式整理", () => this.callbacks.gridArrange()]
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
    this.el = toolbar;
  }

  update(): void {
    const toolbar = this.el;
    if (!toolbar) return;
    const selected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const allImages = selected.length > 0 && selected.every((element) => element.type === "image");
    const single = allImages && selected.length === 1;
    const multiple = allImages && selected.length > 1;
    const deleteOnly = selected.length > 0 && !allImages;
    if (!single && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
    toolbar.hidden = !single && !multiple && !deleteOnly;
    if (!single && !multiple && !deleteOnly) return;
    for (const [key, button] of this.buttons) {
      button.hidden = !(single ? SINGLE_ACTIONS.has(key) : multiple ? MULTI_ACTIONS.has(key) : key === "delete");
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
      for (const buttonKey of MULTI_ACTIONS) {
        const element = this.buttons.get(buttonKey);
        if (element) element.disabled = disabled || (buttonKey.startsWith("distribute-") && selected.length < 3);
      }
    } else {
      const deleteButton = this.buttons.get("delete");
      if (deleteButton) deleteButton.disabled = !selected.some((element) => !element.locked);
    }
    toolbar.classList.toggle("is-single-image", single);
    toolbar.classList.toggle("is-multi-image", multiple);
    toolbar.classList.toggle("is-stroke-selection", deleteOnly);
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
