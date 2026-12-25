import { Component, Platform, setIcon } from "obsidian";
import { BoardElement, BoardShape, Camera, ConnectorRouting, ShapeLineStyle, Tool } from "../model/types";
import { ImageEditMode } from "../selection/controller";
import { Bounds, isBoxElement, isLineLikeShape } from "../selection/geometry";
import { Alignment, Distribution } from "../selection/operations";

export interface SelectionToolbarCallbacks {
  duplicate(): void;
  rotate90(): void;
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
  setRouting(routing: ConnectorRouting): void;
  setLineStyle(style: ShapeLineStyle): void;
  flipConnector(): void;
  reorderLayer(direction: "front" | "back"): void;
  groupSelection(): void;
  ungroupSelection(): void;
  isSelectionGrouped(): boolean;
  copySelectionAsImage(): void;
  isTextEditing?(): boolean;
  isDragging?(): boolean;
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

type ActionGroup = "primary" | "arrange" | "transform" | "danger";

const ACTION_GROUP: Record<string, ActionGroup> = {
  "edit-text": "primary",
  "open-note": "primary",
  "stroke-style": "primary",
  "connect-arrow": "arrange",
  "group": "arrange",
  "ungroup": "arrange",
  "align-left": "arrange",
  "align-center-x": "arrange",
  "align-right": "arrange",
  "align-top": "arrange",
  "align-center-y": "arrange",
  "align-bottom": "arrange",
  "distribute-horizontal": "arrange",
  "distribute-vertical": "arrange",
  "grid-arrange": "arrange",
  "duplicate": "transform",
  "crop": "transform",
  "rotate": "transform",
  "lock": "transform",
  "open": "transform",
  "copy-image": "transform",
  "delete": "danger"
};

function currentInkColor(elements: readonly BoardElement[]): string | null {
  for (const el of elements) {
    if (el.locked) continue;
    if (el.type === "stroke") return (el.brush?.color ?? el.color).toLowerCase();
    if (el.type === "text") return el.color.toLowerCase();
    if (el.type === "shape") return el.strokeColor.toLowerCase();
  }
  return null;
}

function currentFillColor(elements: readonly BoardElement[]): string | null {
  for (const el of elements) {
    if (el.locked) continue;
    if (el.type === "text") return (el.backgroundColor ?? "transparent").toLowerCase();
    if (el.type === "shape" && el.kind !== "line" && el.kind !== "arrow") return (el.fillColor ?? "transparent").toLowerCase();
  }
  return null;
}

function currentSizeLabel(elements: readonly BoardElement[]): string {
  const first = elements.find((el) => !el.locked && (el.type === "stroke" || el.type === "text" || el.type === "shape"));
  if (!first) return "—";
  if (first.type === "text") return `${Math.round(first.fontSize)}px`;
  if (first.type === "shape") return `${Number(first.strokeWidth.toFixed(1))}px`;
  if (first.type === "stroke") return `${Number((first.brush?.size ?? first.size).toFixed(1))}px`;
  return "—";
}

export class SelectionToolbarView {
  el: HTMLElement | null = null;
  private stylePopover: HTMLElement | null = null;
  private fillRow: HTMLElement | null = null;
  private sizeReadout: HTMLElement | null = null;
  private extraRow: HTMLElement | null = null;
  private routingGroup: HTMLElement | null = null;
  private layerGroup: HTMLElement | null = null;
  private readonly routingButtons = new Map<string, HTMLButtonElement>();
  private readonly lineStyleButtons = new Map<string, HTMLButtonElement>();
  private styleOpen = false;
  private lastSelectionSig = "";
  private lastLayoutSig = "";
  private lastToolbarPosKey = "";
  private lastPopoverPosKey = "";
  private cachedToolbarW = 0;
  private cachedToolbarH = 0;
  private cachedPopW = 0;
  private cachedPopH = 0;
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly inkSwatches = new Map<string, HTMLButtonElement>();
  private readonly fillSwatches = new Map<string, HTMLButtonElement>();
  private readonly separators: Array<{ el: HTMLElement; before: ActionGroup; after: ActionGroup }> = [];

  constructor(private readonly callbacks: SelectionToolbarCallbacks) {}

  build(parent: HTMLElement, uiEvents: Component): void {
    this.buttons.clear();
    this.inkSwatches.clear();
    this.fillSwatches.clear();
    this.routingButtons.clear();
    this.lineStyleButtons.clear();
    this.separators.length = 0;

    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    uiEvents.registerDomEvent(toolbar, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(toolbar, "touchstart", (event) => event.stopPropagation(), { passive: true });

    const actions: Array<[string, string, string, () => void]> = [
      ["edit-text", "pencil", "编辑文字", () => this.callbacks.editText()],
      ["open-note", "external-link", "打开关联笔记", () => this.callbacks.openNote()],
      ["stroke-style", "palette", "修改颜色与样式", () => {
        this.styleOpen = !this.styleOpen;
        this.update();
      }],
      ["connect-arrow", "arrow-right", "连接箭头", () => this.callbacks.connectArrow()],
      ["group", "group", "组合选中元素", () => this.callbacks.groupSelection()],
      ["ungroup", "ungroup", "取消组合", () => this.callbacks.ungroupSelection()],
      ["align-left", "align-start-vertical", "左对齐", () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", "水平居中", () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", "右对齐", () => this.callbacks.align("right")],
      ["align-top", "align-start-horizontal", "顶对齐", () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", "垂直居中", () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", "底对齐", () => this.callbacks.align("bottom")],
      ["distribute-horizontal", "columns-3", "水平等距分布", () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", "垂直等距分布", () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", "网格式整理", () => this.callbacks.gridArrange()],
      ["duplicate", "copy-plus", "建立副本", () => this.callbacks.duplicate()],
      ["crop", "crop", "裁剪", () => this.callbacks.toggleImageEditMode("crop")],
      ["rotate", "rotate-cw", "顺时针旋转 90°", () => this.callbacks.rotate90()],
      ["lock", "lock-keyhole", "锁定", () => this.callbacks.toggleLock()],
      ["open", "image", "打开图片查看", () => this.callbacks.openImage()],
      ["copy-image", "clipboard-copy", "复制为高清图片", () => this.callbacks.copySelectionAsImage()],
      ["delete", "trash-2", "删除", () => this.callbacks.deleteSelection()]
    ];

    let lastGroup: ActionGroup | null = null;
    for (const [key, icon, label, action] of actions) {
      const group = ACTION_GROUP[key];
      if (lastGroup && group !== lastGroup) {
        const sep = toolbar.createDiv({ cls: "infinite-board-selection-sep", attr: { role: "separator" } });
        this.separators.push({ el: sep, before: lastGroup, after: group });
      }
      lastGroup = group;

      const isDanger = key === "delete";
      const button = toolbar.createEl("button", {
        cls: `infinite-board-selection-action${isDanger ? " is-danger" : ""}`,
        attr: { type: "button", "aria-label": label, title: label, "data-action": key }
      });
      setIcon(button, icon);
      uiEvents.registerDomEvent(button, "click", action);
      this.buttons.set(key, button);
    }

    // Mount stylePopover as a sibling of toolbar inside parent so toolbar's
    // horizontal scroll clipping never hides the popover.
    const popover = parent.createDiv({
      cls: "infinite-board-style-popover",
      attr: { role: "dialog", "aria-label": "调整选中元素样式" }
    });
    popover.hidden = true;
    uiEvents.registerDomEvent(popover, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(popover, "touchstart", (event) => event.stopPropagation(), { passive: true });
    uiEvents.registerDomEvent(popover, "dblclick", (event) => event.stopPropagation());

    const inkRow = popover.createDiv({ cls: "infinite-board-style-row" });
    inkRow.createSpan({ cls: "infinite-board-style-row-label", text: "颜色" });
    const inkSwatchesWrap = inkRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const color of INK_STYLE_COLORS) {
      const swatch = inkSwatchesWrap.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": `改为颜色 ${color}`, "data-recolor": color }
      });
      swatch.style.setProperty("--swatch-color", color);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color, "ink"));
      this.inkSwatches.set(color.toLowerCase(), swatch);
    }
    const stepper = inkRow.createDiv({ cls: "infinite-board-style-stepper", attr: { role: "group", "aria-label": "粗细或字号" } });
    const thinner = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "−",
      attr: { type: "button", "aria-label": "变细或缩小字号", title: "变细 / 缩小字号", "data-size-action": "thinner" }
    });
    const readout = stepper.createSpan({ cls: "infinite-board-style-size-value", text: "—" });
    const thicker = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "+",
      attr: { type: "button", "aria-label": "变粗或放大字号", title: "变粗 / 放大字号", "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));

    const fillRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-style-fill-row" });
    fillRow.createSpan({ cls: "infinite-board-style-row-label", text: "底色" });
    const fillSwatchesWrap = fillRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const fill of FILL_STYLE_COLORS) {
      const isClear = fill === "transparent";
      const swatch = fillSwatchesWrap.createEl("button", {
        cls: `infinite-board-style-swatch${isClear ? " is-transparent" : ""}`,
        attr: {
          type: "button",
          "aria-label": isClear ? "清除底色" : `设置底色 ${fill}`,
          title: isClear ? "清除底色" : fill,
          "data-refill": fill
        }
      });
      if (!isClear) swatch.style.setProperty("--swatch-color", fill);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(fill, "fill"));
      this.fillSwatches.set(fill.toLowerCase(), swatch);
    }

    const extraRow = popover.createDiv({ cls: "infinite-board-style-row infinite-board-style-extra-row" });
    extraRow.hidden = true;

    const routingGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": "连线方式" } });
    for (const [routing, label] of [["straight", "直线"], ["orthogonal", "折线"]] as const) {
      const button = routingGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": `${label}连线`, title: label, "data-routing": routing }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setRouting(routing));
      this.routingButtons.set(routing, button);
    }
    const flipButton = routingGroup.createEl("button", {
      cls: "infinite-board-style-chip",
      text: "⇄ 反转",
      attr: { type: "button", "aria-label": "反转连线方向", title: "反转连线方向", "data-action": "flip-connector" }
    });
    uiEvents.registerDomEvent(flipButton, "click", () => this.callbacks.flipConnector());

    const styleGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": "线条样式" } });
    for (const [style, label] of [["solid", "实线"], ["dashed", "虚线"]] as const) {
      const button = styleGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": `${label}描边`, title: label, "data-line-style": style }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setLineStyle(style));
      this.lineStyleButtons.set(style, button);
    }

    const layerGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": "图层顺序" } });
    for (const [layer, label] of [["front", "置顶"], ["back", "置底"]] as const) {
      const button = layerGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": `${label}所选图形`, title: label, "data-layer": layer }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.reorderLayer(layer));
    }

    this.stylePopover = popover;
    this.fillRow = fillRow;
    this.sizeReadout = readout;
    this.extraRow = extraRow;
    this.routingGroup = routingGroup;
    this.layerGroup = layerGroup;
    this.el = toolbar;
  }

  update(): void {
    const toolbar = this.el;
    if (!toolbar) return;
    if (
      this.callbacks.getTool() !== "select"
      && toolbar.hidden
      && (!this.stylePopover || this.stylePopover.hidden)
      && this.lastSelectionSig === ""
    ) {
      return;
    }

    const editingText = Boolean(this.callbacks.isTextEditing?.());
    const dragging = Boolean(this.callbacks.isDragging?.());
    const selected = this.callbacks.getTool() === "select" && !editingText && !dragging ? this.callbacks.getSelected() : [];
    const sig = selected.map((el) => el.id).join(",");
    if (sig !== this.lastSelectionSig) {
      this.lastSelectionSig = sig;
      if (selected.length === 0) this.styleOpen = false;
    }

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
    if (selected.length === 0) {
      if (this.stylePopover && !this.stylePopover.hidden) this.stylePopover.hidden = true;
      this.lastLayoutSig = "";
      this.lastToolbarPosKey = "";
      this.lastPopoverPosKey = "";
      return;
    }

    const visibleGroups = new Set<ActionGroup>();
    for (const [key, button] of this.buttons) {
      let visible = false;
      if (singleItem) {
        visible = SINGLE_BOX_BASE.has(key) && (key !== "ungroup" || grouped);
        if (singleItem.type === "image") visible = visible || key === "crop" || key === "open";
        if (singleItem.type === "note") visible = visible || key === "open-note";
        if (singleItem.type === "text" || singleItem.type === "shape") {
          visible = visible || key === "edit-text" || (key === "stroke-style" && hasStylable);
        }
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
      if (visible) visibleGroups.add(ACTION_GROUP[key]);
    }

    // Show separators only when both sides contain at least one visible button.
    const groupOrder: ActionGroup[] = ["primary", "arrange", "transform", "danger"];
    for (const sep of this.separators) {
      const beforeIdx = groupOrder.indexOf(sep.before);
      const afterIdx = groupOrder.indexOf(sep.after);
      const hasLeft = groupOrder.slice(0, beforeIdx + 1).some((g) => visibleGroups.has(g));
      const hasRight = visibleGroups.has(sep.after);
      const isLastBetween = !this.separators.some((other) => other !== sep && groupOrder.indexOf(other.before) > beforeIdx && groupOrder.indexOf(other.after) <= afterIdx && visibleGroups.has(other.before));
      sep.el.hidden = !(hasLeft && hasRight && isLastBetween);
    }

    if (singleItem) {
      const locked = Boolean(singleItem.locked);
      for (const key of ["crop", "rotate", "edit-text", "stroke-style", "delete"]) {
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
      for (const mode of ["crop"] as const) {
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
      const styleActive = this.styleOpen && hasStylable;
      styleBtn.classList.toggle("is-active", styleActive);
      styleBtn.setAttribute("aria-pressed", styleActive ? "true" : "false");
      styleBtn.setAttribute("aria-expanded", styleActive ? "true" : "false");
    }

    toolbar.classList.toggle("is-single-image", singleBox);
    toolbar.classList.toggle("is-multi-image", multipleBoxes);
    toolbar.classList.toggle("is-stroke-selection", strokeOrMixed);

    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const layoutSig = `${sig}|${this.styleOpen ? 1 : 0}|${hasFillable ? 1 : 0}|${this.callbacks.getEditMode() ?? ""}|${selected.filter((el) => el.type === "shape").length}`;
    const needMeasure = layoutSig !== this.lastLayoutSig || this.cachedToolbarW === 0;
    if (needMeasure) {
      this.cachedToolbarW = toolbar.offsetWidth;
      this.cachedToolbarH = Math.max(46, toolbar.offsetHeight || 50);
    }
    const screenX = camera.x + (bounds.minX + bounds.maxX) / 2 * camera.zoom;
    const screenY = camera.y + bounds.minY * camera.zoom;
    const halfWidth = Math.max(24, this.cachedToolbarW / 2);
    const toolbarLeft = Math.round(Math.max(halfWidth + 8, Math.min(canvasSize.width - halfWidth - 8, screenX)) * 2) / 2;
    const bottomReserve = Platform.isMobile && window.matchMedia("(max-width: 700px)").matches ? 124 : 76;
    const toolbarHeight = this.cachedToolbarH;
    const hasQuickAddAbove = singleBox && selected[0].type !== "image" && !selected[0].locked && !isLineLikeShape(selected[0]) && !this.callbacks.getEditMode();
    const selectionToolbarOffset = toolbarHeight + (hasQuickAddAbove ? 54 : 18);
    const toolbarTop = Math.round(Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset)) * 2) / 2;
    const tbPosKey = `${toolbarLeft},${toolbarTop}`;
    if (tbPosKey !== this.lastToolbarPosKey) {
      this.lastToolbarPosKey = tbPosKey;
      toolbar.style.left = `${toolbarLeft}px`;
      toolbar.style.top = `${toolbarTop}px`;
    }

    // Update & position sibling style popover cleanly without clipping.
    const popover = this.stylePopover;
    if (!popover) return;
    const showPopover = hasStylable && this.styleOpen;
    popover.hidden = !showPopover;
    if (!showPopover) return;

    const activeInk = currentInkColor(selected);
    for (const [color, swatch] of this.inkSwatches) {
      const active = activeInk === color;
      swatch.classList.toggle("is-active", active);
      swatch.setAttribute("aria-pressed", active ? "true" : "false");
    }
    const activeFill = currentFillColor(selected);
    for (const [fill, swatch] of this.fillSwatches) {
      const active = activeFill === fill;
      swatch.classList.toggle("is-active", active);
      swatch.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (this.fillRow) this.fillRow.hidden = !hasFillable;
    if (this.sizeReadout) this.sizeReadout.setText(currentSizeLabel(selected));

    const shapes = selected.filter((element): element is BoardShape => element.type === "shape" && !element.locked);
    const lineShapes = shapes.filter((shape) => isLineLikeShape(shape));
    const boxShapes = shapes.filter((shape) => !isLineLikeShape(shape));
    if (this.extraRow) this.extraRow.hidden = shapes.length === 0;
    if (this.routingGroup) this.routingGroup.hidden = lineShapes.length === 0;
    if (this.layerGroup) this.layerGroup.hidden = boxShapes.length === 0;
    if (shapes.length > 0) {
      const routings = lineShapes.map((shape) => shape.routing ?? "straight");
      const activeRouting = routings.length > 0 && routings.every((value) => value === routings[0]) ? routings[0] : null;
      for (const [routing, button] of this.routingButtons) {
        const active = routing === activeRouting;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      }
      const styles = shapes.map((shape) => shape.lineStyle ?? (shape.kind === "container" ? "dashed" : "solid"));
      const activeStyle = styles.every((value) => value === styles[0]) ? styles[0] : null;
      for (const [style, button] of this.lineStyleButtons) {
        const active = style === activeStyle;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }

    const hasExtra = shapes.length > 0;
    const fallbackH = 52 + (hasFillable ? 40 : 0) + (hasExtra ? 40 : 0);
    if (needMeasure || this.cachedPopW === 0) {
      this.cachedPopW = Math.max(280, popover.offsetWidth || 304);
      this.cachedPopH = Math.max(fallbackH - 4, popover.offsetHeight || fallbackH);
      this.lastLayoutSig = layoutSig;
    }
    const popW = this.cachedPopW;
    const popH = this.cachedPopH;
    const popLeft = Math.round(Math.max(8, Math.min(canvasSize.width - popW - 8, toolbarLeft - popW / 2)) * 2) / 2;
    // Prefer placing the format popover just above the selection toolbar so it
    // never covers the selected card's body text; fall back below when near top.
    const aboveTop = toolbarTop - popH - 8;
    const belowTop = toolbarTop + toolbarHeight + 8;
    const elementBottom = camera.y + bounds.maxY * camera.zoom;
    const belowCardTop = elementBottom + 12;
    const popTop = Math.round((aboveTop >= 8
      ? aboveTop
      : belowCardTop + popH <= canvasSize.height - 104
        ? belowCardTop
        : Math.max(8, Math.min(canvasSize.height - popH - 8, belowTop))) * 2) / 2;
    const popPosKey = `${popLeft},${popTop}`;
    if (popPosKey !== this.lastPopoverPosKey) {
      this.lastPopoverPosKey = popPosKey;
      popover.style.setProperty("--ib-style-x", `${popLeft}px`);
      popover.style.setProperty("--ib-style-y", `${popTop}px`);
    }
  }
}
