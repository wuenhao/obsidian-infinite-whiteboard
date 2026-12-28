import { Component, Platform, setIcon } from "obsidian";
import { t } from "../i18n";
import { BoardElement, BoardShape, Camera, ConnectorRouting, ShapeLineStyle, Tool } from "../model/types";
import { ImageEditMode } from "../selection/controller";
import { Bounds, isBoxElement, isLineLikeShape, supportsQuickAddHandles } from "../selection/geometry";
import { Alignment, Distribution } from "../selection/operations";
import { elementFontSize, FONT_SIZE_PRESETS } from "../selection/stroke-style";

export interface SelectionToolbarCallbacks {
  duplicate(): void;
  rotate90(): void;
  toggleImageEditMode(mode: Exclude<ImageEditMode, null>): void;
  resetImageCrop?(): void;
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
  setFontSize(size: number): void;
  stepFontSize(direction: 1 | -1): void;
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
  isCameraInteracting?(): boolean;
  getTool(): Tool;
  getSelected(): BoardElement[];
  getBounds(): Bounds | null;
  getCamera(): Camera;
  getCanvasSize(): { width: number; height: number };
  getEditMode(): ImageEditMode | null;
  setImageEditMode(mode: ImageEditMode | null): void;
}

type ActivePopover = "none" | "style" | "arrange" | "more";
type ActionGroup = "primary" | "arrange" | "transform" | "danger";

const ACTION_GROUP: Record<string, ActionGroup> = {
  "open-note": "primary",
  "crop": "primary",
  "stroke-style": "primary",
  "arrange-menu": "arrange",
  "connect-arrow": "arrange",
  "group": "arrange",
  "ungroup": "arrange",
  "duplicate": "transform",
  "delete": "danger",
  "more-menu": "danger"
};

const INK_STYLE_COLORS = ["#1c1c1e", "#007aff", "#34c759", "#ffd60a", "#ff3b30", "#8e44ad"] as const;
const FILL_STYLE_COLORS = ["#fff3a3", "#ffd6e7", "#d6ecff", "#d7f5dc", "#e8dcff", "#ffffff", "transparent"] as const;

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

function currentWidthLabel(elements: readonly BoardElement[]): string {
  const first = elements.find((el) => !el.locked && (el.type === "stroke" || el.type === "shape"));
  if (!first) return "—";
  if (first.type === "shape") return `${Number(first.strokeWidth.toFixed(1))}px`;
  if (first.type === "stroke") return `${Number((first.brush?.size ?? first.size).toFixed(1))}px`;
  return "—";
}

function currentFontSummary(elements: readonly BoardElement[]): { uniform: number | null; label: string } {
  const sizes: number[] = [];
  for (const el of elements) {
    if (el.locked) continue;
    const size = elementFontSize(el);
    if (size !== null) sizes.push(size);
  }
  if (sizes.length === 0) return { uniform: null, label: "—" };
  const first = Math.round(sizes[0]);
  const allSame = sizes.every((size) => Math.abs(size - sizes[0]) < 0.25);
  return allSame ? { uniform: first, label: `${first}px` } : { uniform: null, label: t("common.mixed") };
}

export class SelectionToolbarView {
  el: HTMLElement | null = null;
  private stylePopover: HTMLElement | null = null;
  private arrangePopover: HTMLElement | null = null;
  private morePopover: HTMLElement | null = null;
  private widthStepper: HTMLElement | null = null;
  private fillRow: HTMLElement | null = null;
  private fontRow: HTMLElement | null = null;
  private fontReadout: HTMLElement | null = null;
  private sizeReadout: HTMLElement | null = null;
  private extraRow: HTMLElement | null = null;
  private routingGroup: HTMLElement | null = null;
  private activePopover: ActivePopover = "none";
  private lastSelectionSig = "";
  private lastLayoutSig = "";
  private lastToolbarPosKey = "";
  private lastPopoverPosKey = "";
  private cachedToolbarW = 0;
  private cachedToolbarH = 0;
  private cachedPopDims = new Map<ActivePopover, { w: number; h: number }>();

  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly moreRows = new Map<string, HTMLButtonElement>();
  private readonly arrangeButtons = new Map<string, HTMLButtonElement>();
  private readonly inkSwatches = new Map<string, HTMLButtonElement>();
  private readonly fillSwatches = new Map<string, HTMLButtonElement>();
  private readonly fontChips = new Map<number, HTMLButtonElement>();
  private readonly routingButtons = new Map<string, HTMLButtonElement>();
  private readonly lineStyleButtons = new Map<string, HTMLButtonElement>();
  private readonly separators: Array<{ el: HTMLElement; before: ActionGroup; after: ActionGroup }> = [];

  constructor(private readonly callbacks: SelectionToolbarCallbacks) {}

  rebuild(parent: HTMLElement, uiEvents: Component): void {
    const prevPopover = this.activePopover;
    this.el?.remove();
    this.stylePopover?.remove();
    this.arrangePopover?.remove();
    this.morePopover?.remove();
    this.el = null;
    this.stylePopover = null;
    this.arrangePopover = null;
    this.morePopover = null;
    this.cachedToolbarW = 0;
    this.cachedToolbarH = 0;
    this.lastLayoutSig = "";
    this.lastToolbarPosKey = "";
    this.lastPopoverPosKey = "";
    this.build(parent, uiEvents);
    this.activePopover = prevPopover;
    this.update();
  }

  get styleOpen(): boolean {
    return this.activePopover === "style";
  }

  set styleOpen(value: boolean) {
    this.activePopover = value ? "style" : this.activePopover === "style" ? "none" : this.activePopover;
  }

  private togglePopover(target: Exclude<ActivePopover, "none">): void {
    this.activePopover = this.activePopover === target ? "none" : target;
    this.lastPopoverPosKey = "";
    this.update();
  }

  private closePopovers(): void {
    if (this.activePopover === "none") return;
    this.activePopover = "none";
    this.lastPopoverPosKey = "";
    this.update();
  }

  build(parent: HTMLElement, uiEvents: Component): void {
    this.buttons.clear();
    this.moreRows.clear();
    this.arrangeButtons.clear();
    this.inkSwatches.clear();
    this.fillSwatches.clear();
    this.fontChips.clear();
    this.routingButtons.clear();
    this.lineStyleButtons.clear();
    this.separators.length = 0;
    this.cachedPopDims.clear();
    this.activePopover = "none";

    const toolbar = parent.createDiv({ cls: "infinite-board-selection-toolbar" });
    toolbar.hidden = true;
    uiEvents.registerDomEvent(toolbar, "pointerdown", (event) => event.stopPropagation());
    uiEvents.registerDomEvent(toolbar, "touchstart", (event) => event.stopPropagation(), { passive: true });

    const actions: Array<[string, string, string, () => void]> = [
      ["open-note", "external-link", t("selection.openNote"), () => this.callbacks.openNote()],
      ["crop", "crop", t("selection.crop"), () => this.callbacks.toggleImageEditMode("crop")],
      ["stroke-style", "palette", t("selection.style"), () => this.togglePopover("style")],
      ["arrange-menu", "layout-grid", t("selection.arrange"), () => this.togglePopover("arrange")],
      ["connect-arrow", "arrow-right", t("selection.connect"), () => this.callbacks.connectArrow()],
      ["group", "group", t("selection.group"), () => this.callbacks.groupSelection()],
      ["ungroup", "ungroup", t("selection.ungroup"), () => this.callbacks.ungroupSelection()],
      ["duplicate", "copy-plus", t("selection.duplicate"), () => this.callbacks.duplicate()],
      ["delete", "trash-2", t("selection.delete"), () => this.callbacks.deleteSelection()],
      ["more-menu", "more-horizontal", t("selection.more"), () => this.togglePopover("more")]
    ];

    let lastGroup: ActionGroup | null = null;
    for (const [key, icon, label, action] of actions) {
      const group = ACTION_GROUP[key];
      if (lastGroup && group !== lastGroup && key !== "more-menu") {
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

    const bindPopoverGuards = (el: HTMLElement): void => {
      uiEvents.registerDomEvent(el, "pointerdown", (event) => event.stopPropagation());
      uiEvents.registerDomEvent(el, "touchstart", (event) => event.stopPropagation(), { passive: true });
      uiEvents.registerDomEvent(el, "dblclick", (event) => event.stopPropagation());
    };

    // 1. Style popover (color, stroke width, fill, font size, connector/line style)
    const popover = parent.createDiv({
      cls: "infinite-board-style-popover",
      attr: { role: "dialog", "aria-label": t("selection.styleDialog") }
    });
    popover.hidden = true;
    bindPopoverGuards(popover);
    const styleCard = popover.createDiv({ cls: "infinite-board-freeform-card infinite-board-popover-card" });

    const inkRow = styleCard.createDiv({ cls: "infinite-board-style-row" });
    inkRow.createSpan({ cls: "infinite-board-style-row-label", text: t("selection.color") });
    const inkSwatchesWrap = inkRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const color of INK_STYLE_COLORS) {
      const swatch = inkSwatchesWrap.createEl("button", {
        cls: "infinite-board-style-swatch",
        attr: { type: "button", "aria-label": t("selection.recolorAria", { color }), "data-recolor": color }
      });
      swatch.style.setProperty("--swatch-color", color);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(color, "ink"));
      this.inkSwatches.set(color.toLowerCase(), swatch);
    }
    const stepper = inkRow.createDiv({ cls: "infinite-board-style-stepper", attr: { role: "group", "aria-label": t("selection.strokeWidthAria") } });
    const thinner = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "−",
      attr: { type: "button", "aria-label": t("selection.thinner"), title: t("selection.thinner"), "data-size-action": "thinner" }
    });
    const readout = stepper.createSpan({ cls: "infinite-board-style-size-value", text: "—" });
    const thicker = stepper.createEl("button", {
      cls: "infinite-board-style-size-btn",
      text: "+",
      attr: { type: "button", "aria-label": t("selection.thicker"), title: t("selection.thicker"), "data-size-action": "thicker" }
    });
    uiEvents.registerDomEvent(thinner, "click", () => this.callbacks.scaleStrokeSize(0.8));
    uiEvents.registerDomEvent(thicker, "click", () => this.callbacks.scaleStrokeSize(1.25));

    const fillRow = styleCard.createDiv({ cls: "infinite-board-style-row infinite-board-style-fill-row" });
    fillRow.createSpan({ cls: "infinite-board-style-row-label", text: t("selection.fill") });
    const fillSwatchesWrap = fillRow.createDiv({ cls: "infinite-board-style-swatches" });
    for (const fill of FILL_STYLE_COLORS) {
      const isClear = fill === "transparent";
      const swatch = fillSwatchesWrap.createEl("button", {
        cls: `infinite-board-style-swatch${isClear ? " is-transparent" : ""}`,
        attr: {
          type: "button",
          "aria-label": isClear ? t("selection.fillClear") : t("selection.fillSet", { color: fill }),
          title: isClear ? t("selection.fillClear") : fill,
          "data-refill": fill
        }
      });
      if (!isClear) swatch.style.setProperty("--swatch-color", fill);
      uiEvents.registerDomEvent(swatch, "click", () => this.callbacks.recolorSelection(fill, "fill"));
      this.fillSwatches.set(fill.toLowerCase(), swatch);
    }

    const fontRow = styleCard.createDiv({ cls: "infinite-board-style-row infinite-board-font-row" });
    fontRow.createSpan({ cls: "infinite-board-style-row-label", text: t("selection.fontSize") });
    const fontGroup = fontRow.createDiv({ cls: "infinite-board-style-extra-group infinite-board-font-presets", attr: { role: "group", "aria-label": t("selection.fontGroupAria") } });
    for (const preset of FONT_SIZE_PRESETS) {
      const chip = fontGroup.createEl("button", {
        cls: "infinite-board-font-chip",
        text: String(preset),
        attr: { type: "button", "aria-label": t("selection.fontPresetAria", { size: preset }), title: `${preset}px`, "data-font-size": String(preset) }
      });
      uiEvents.registerDomEvent(chip, "click", () => this.callbacks.setFontSize(preset));
      this.fontChips.set(preset, chip);
    }
    const fontStepper = fontRow.createDiv({ cls: "infinite-board-style-stepper infinite-board-font-stepper", attr: { role: "group", "aria-label": t("selection.fontStepAria") } });
    const fontDown = fontStepper.createEl("button", {
      cls: "infinite-board-font-step",
      text: "A−",
      attr: { type: "button", "aria-label": t("selection.fontDown"), title: t("selection.fontDownTitle"), "data-font-step": "down" }
    });
    const fontReadout = fontStepper.createSpan({ cls: "infinite-board-style-size-value infinite-board-font-value", text: "—" });
    const fontUp = fontStepper.createEl("button", {
      cls: "infinite-board-font-step",
      text: "A+",
      attr: { type: "button", "aria-label": t("selection.fontUp"), title: t("selection.fontUpTitle"), "data-font-step": "up" }
    });
    uiEvents.registerDomEvent(fontDown, "click", () => this.callbacks.stepFontSize(-1));
    uiEvents.registerDomEvent(fontUp, "click", () => this.callbacks.stepFontSize(1));

    const extraRow = styleCard.createDiv({ cls: "infinite-board-style-row infinite-board-style-extra-row" });
    extraRow.hidden = true;
    const routingGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": t("selection.routingAria") } });
    for (const [routing, label] of [["straight", t("selection.routingStraight")], ["orthogonal", t("selection.routingOrthogonal")]] as const) {
      const button = routingGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": t("selection.routingItemAria", { label }), title: label, "data-routing": routing }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setRouting(routing));
      this.routingButtons.set(routing, button);
    }
    const flipButton = routingGroup.createEl("button", {
      cls: "infinite-board-style-chip",
      text: t("selection.flip"),
      attr: { type: "button", "aria-label": t("selection.flipAria"), title: t("selection.flipAria"), "data-action": "flip-connector" }
    });
    uiEvents.registerDomEvent(flipButton, "click", () => this.callbacks.flipConnector());

    const styleGroup = extraRow.createDiv({ cls: "infinite-board-style-extra-group", attr: { role: "group", "aria-label": t("selection.lineStyleAria") } });
    for (const [style, label] of [["solid", t("selection.lineSolid")], ["dashed", t("selection.lineDashed")]] as const) {
      const button = styleGroup.createEl("button", {
        cls: "infinite-board-style-chip",
        text: label,
        attr: { type: "button", "aria-label": t("selection.lineStyleItemAria", { label }), title: label, "data-line-style": style }
      });
      uiEvents.registerDomEvent(button, "click", () => this.callbacks.setLineStyle(style));
      this.lineStyleButtons.set(style, button);
    }

    // 2. Arrange popover (alignment & distribution grouped cleanly in 3 rows)
    const arrangePopover = parent.createDiv({
      cls: "infinite-board-arrange-popover",
      attr: { role: "dialog", "aria-label": t("selection.arrange") }
    });
    arrangePopover.hidden = true;
    bindPopoverGuards(arrangePopover);
    const arrangeCard = arrangePopover.createDiv({ cls: "infinite-board-freeform-card infinite-board-popover-card" });

    const addArrangeRow = (label: string, items: Array<[string, string, string, () => void]>): void => {
      const row = arrangeCard.createDiv({ cls: "infinite-board-arrange-row" });
      row.createSpan({ cls: "infinite-board-style-row-label", text: label });
      const group = row.createDiv({ cls: "infinite-board-arrange-group" });
      for (const [key, icon, title, action] of items) {
        const btn = group.createEl("button", {
          cls: "infinite-board-arrange-btn",
          attr: { type: "button", "aria-label": title, title, "data-action": key }
        });
        setIcon(btn, icon);
        uiEvents.registerDomEvent(btn, "click", action);
        this.arrangeButtons.set(key, btn);
      }
    };
    addArrangeRow(t("selection.arrangeHorizontal"), [
      ["align-left", "align-start-vertical", t("selection.alignLeft"), () => this.callbacks.align("left")],
      ["align-center-x", "align-center-vertical", t("selection.alignCenterX"), () => this.callbacks.align("center-x")],
      ["align-right", "align-end-vertical", t("selection.alignRight"), () => this.callbacks.align("right")]
    ]);
    addArrangeRow(t("selection.arrangeVertical"), [
      ["align-top", "align-start-horizontal", t("selection.alignTop"), () => this.callbacks.align("top")],
      ["align-center-y", "align-center-horizontal", t("selection.alignCenterY"), () => this.callbacks.align("center-y")],
      ["align-bottom", "align-end-horizontal", t("selection.alignBottom"), () => this.callbacks.align("bottom")]
    ]);
    addArrangeRow(t("selection.arrangeDistribute"), [
      ["distribute-horizontal", "columns-3", t("selection.distHorizontal"), () => this.callbacks.distribute("horizontal")],
      ["distribute-vertical", "rows-3", t("selection.distVertical"), () => this.callbacks.distribute("vertical")],
      ["grid-arrange", "layout-grid", t("selection.gridArrange"), () => this.callbacks.gridArrange()]
    ]);

    // 3. More popover (secondary context actions)
    const morePopover = parent.createDiv({
      cls: "infinite-board-more-popover",
      attr: { role: "menu", "aria-label": t("selection.more") }
    });
    morePopover.hidden = true;
    bindPopoverGuards(morePopover);
    const moreCard = morePopover.createDiv({ cls: "infinite-board-freeform-card infinite-board-more-card" });

    const moreActions: Array<[string, string, string, () => void]> = [
      ["edit-text", "pencil", t("selection.editText"), () => this.callbacks.editText()],
      ["rotate", "rotate-cw", t("selection.rotate90"), () => this.callbacks.rotate90()],
      ["open", "image", t("selection.openImage"), () => this.callbacks.openImage()],
      ["reset-crop", "rotate-ccw", t("selection.resetCrop"), () => this.callbacks.resetImageCrop?.()],
      ["layer-front", "bring-to-front", t("selection.layerFront"), () => this.callbacks.reorderLayer("front")],
      ["layer-back", "send-to-back", t("selection.layerBack"), () => this.callbacks.reorderLayer("back")],
      ["duplicate-more", "copy-plus", t("selection.duplicate"), () => this.callbacks.duplicate()],
      ["ungroup-more", "ungroup", t("selection.ungroup"), () => this.callbacks.ungroupSelection()],
      ["lock", "lock-keyhole", t("selection.lock"), () => this.callbacks.toggleLock()],
      ["copy-image", "clipboard-copy", t("selection.copyImage"), () => this.callbacks.copySelectionAsImage()]
    ];
    for (const [key, icon, label, action] of moreActions) {
      const row = moreCard.createEl("button", {
        cls: "infinite-board-more-row",
        attr: { type: "button", role: "menuitem", "aria-label": label, "data-action": key }
      });
      const iconSlot = row.createSpan({ cls: "infinite-board-more-icon", attr: { "aria-hidden": "true" } });
      setIcon(iconSlot, icon);
      row.createSpan({ cls: "infinite-board-more-label", text: label });
      uiEvents.registerDomEvent(row, "click", () => {
        this.closePopovers();
        action();
      });
      this.moreRows.set(key, row);
    }

    this.stylePopover = popover;
    this.arrangePopover = arrangePopover;
    this.morePopover = morePopover;
    this.widthStepper = stepper;
    this.fillRow = fillRow;
    this.fontRow = fontRow;
    this.fontReadout = fontReadout;
    this.sizeReadout = readout;
    this.extraRow = extraRow;
    this.routingGroup = routingGroup;
    this.el = toolbar;
  }

  update(): void {
    const toolbar = this.el;
    if (!toolbar) return;
    if (
      this.callbacks.getTool() !== "select"
      && toolbar.hidden
      && (!this.stylePopover || this.stylePopover.hidden)
      && (!this.arrangePopover || this.arrangePopover.hidden)
      && (!this.morePopover || this.morePopover.hidden)
      && this.lastSelectionSig === ""
    ) {
      return;
    }

    if (this.callbacks.isCameraInteracting?.()) {
      if (!toolbar.hidden) toolbar.hidden = true;
      if (this.stylePopover && !this.stylePopover.hidden) this.stylePopover.hidden = true;
      if (this.arrangePopover && !this.arrangePopover.hidden) this.arrangePopover.hidden = true;
      if (this.morePopover && !this.morePopover.hidden) this.morePopover.hidden = true;
      return;
    }

    const editingText = Boolean(this.callbacks.isTextEditing?.());
    const dragging = Boolean(this.callbacks.isDragging?.());
    const rawSelected = this.callbacks.getTool() === "select" ? this.callbacks.getSelected() : [];
    const rawSingleBox = rawSelected.length === 1 && isBoxElement(rawSelected[0]) ? rawSelected[0] : null;
    if (!dragging && !editingText) {
      if (!rawSingleBox && this.callbacks.getEditMode()) this.callbacks.setImageEditMode(null);
      if (rawSingleBox && rawSingleBox.type !== "image" && this.callbacks.getEditMode() === "crop") {
        this.callbacks.setImageEditMode(null);
      }
    }
    const selected = this.callbacks.getTool() === "select" && !editingText && !dragging ? rawSelected : [];
    const sig = selected.map((el) => el.id).join(",");
    if (sig !== this.lastSelectionSig) {
      this.lastSelectionSig = sig;
      if (selected.length === 0) this.activePopover = "none";
      this.lastPopoverPosKey = "";
    }

    const allBoxes = selected.length > 0 && selected.every(isBoxElement);
    const singleBox = allBoxes && selected.length === 1;
    const singleItem = singleBox ? selected[0] : null;
    const multipleBoxes = allBoxes && selected.length > 1;
    const hasStylable = selected.some((element) => !element.locked && (element.type === "stroke" || element.type === "text" || element.type === "shape"));
    const hasWidthAdjustable = selected.some((element) => !element.locked && (element.type === "stroke" || element.type === "shape"));
    const hasFillable = selected.some((element) => !element.locked && (element.type === "text" || (element.type === "shape" && !isLineLikeShape(element))));
    const hasTextOrShape = selected.some((element) => !element.locked && (element.type === "text" || element.type === "shape"));
    const canConnect = selected.length === 2
      && selected.every((element) => !element.locked && !isLineLikeShape(element));
    const grouped = selected.length > 0 && this.callbacks.isSelectionGrouped();
    const canGroup = selected.filter((element) => !element.locked).length >= 2;
    const anyUnlocked = selected.some((element) => !element.locked);
    const shapes = selected.filter((element): element is BoardShape => element.type === "shape" && !element.locked);

    if (!hasStylable && this.activePopover === "style") this.activePopover = "none";
    if (!multipleBoxes && this.activePopover === "arrange") this.activePopover = "none";

    toolbar.hidden = selected.length === 0;
    if (selected.length === 0) {
      if (this.stylePopover) this.stylePopover.hidden = true;
      if (this.arrangePopover) this.arrangePopover.hidden = true;
      if (this.morePopover) this.morePopover.hidden = true;
      this.lastLayoutSig = "";
      this.lastToolbarPosKey = "";
      this.lastPopoverPosKey = "";
      return;
    }

    // Update primary compact toolbar (4–6 high-frequency buttons max)
    const visibleGroups = new Set<ActionGroup>();
    for (const [key, button] of this.buttons) {
      let visible = false;
      if (key === "open-note") visible = Boolean(singleItem?.type === "note");
      else if (key === "crop") visible = Boolean(singleItem?.type === "image");
      else if (key === "stroke-style") visible = hasStylable;
      else if (key === "arrange-menu") visible = multipleBoxes;
      else if (key === "connect-arrow") visible = canConnect;
      else if (key === "group") visible = canGroup && !grouped;
      else if (key === "ungroup") visible = grouped && multipleBoxes;
      else if (key === "duplicate") visible = !multipleBoxes;
      else if (key === "delete") visible = true;
      else if (key === "more-menu") visible = true;

      button.hidden = !visible;
      button.disabled = false;
      button.classList.remove("is-active");
      button.removeAttribute("aria-pressed");
      if (visible) visibleGroups.add(ACTION_GROUP[key]);
    }

    const deleteBtn = this.buttons.get("delete");
    if (deleteBtn) deleteBtn.disabled = !anyUnlocked;
    const cropBtn = this.buttons.get("crop");
    if (cropBtn && singleItem?.type === "image") {
      const locked = Boolean(singleItem.locked);
      cropBtn.disabled = locked;
      const active = !locked && this.callbacks.getEditMode() === "crop";
      cropBtn.classList.toggle("is-active", active);
      cropBtn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    const styleBtn = this.buttons.get("stroke-style");
    if (styleBtn) {
      const active = this.activePopover === "style" && hasStylable;
      styleBtn.classList.toggle("is-active", active);
      styleBtn.setAttribute("aria-pressed", active ? "true" : "false");
      styleBtn.setAttribute("aria-expanded", active ? "true" : "false");
    }
    const arrangeBtn = this.buttons.get("arrange-menu");
    if (arrangeBtn) {
      const active = this.activePopover === "arrange" && multipleBoxes;
      arrangeBtn.classList.toggle("is-active", active);
      arrangeBtn.setAttribute("aria-pressed", active ? "true" : "false");
      arrangeBtn.setAttribute("aria-expanded", active ? "true" : "false");
      arrangeBtn.disabled = selected.some((el) => el.locked);
    }
    const moreBtn = this.buttons.get("more-menu");
    if (moreBtn) {
      const active = this.activePopover === "more";
      moreBtn.classList.toggle("is-active", active);
      moreBtn.setAttribute("aria-pressed", active ? "true" : "false");
      moreBtn.setAttribute("aria-expanded", active ? "true" : "false");
    }

    const groupOrder: ActionGroup[] = ["primary", "arrange", "transform", "danger"];
    for (const sep of this.separators) {
      const beforeIdx = groupOrder.indexOf(sep.before);
      const afterIdx = groupOrder.indexOf(sep.after);
      const hasLeft = groupOrder.slice(0, beforeIdx + 1).some((g) => visibleGroups.has(g));
      const hasRight = visibleGroups.has(sep.after);
      const isLastBetween = !this.separators.some((other) => other !== sep && groupOrder.indexOf(other.before) > beforeIdx && groupOrder.indexOf(other.after) <= afterIdx && visibleGroups.has(other.before));
      sep.el.hidden = !(hasLeft && hasRight && isLastBetween);
    }

    const bounds = this.callbacks.getBounds();
    if (!bounds) return;
    const camera = this.callbacks.getCamera();
    const canvasSize = this.callbacks.getCanvasSize();
    const layoutSig = `${sig}|${this.activePopover}|${hasFillable ? 1 : 0}|${hasTextOrShape ? 1 : 0}|${shapes.length}|${grouped ? 1 : 0}`;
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
    const hasQuickAddAbove = singleBox && !selected[0].locked && supportsQuickAddHandles(selected[0]) && !this.callbacks.getEditMode();
    const selectionToolbarOffset = toolbarHeight + (hasQuickAddAbove ? 54 : 18);
    const toolbarTop = Math.round(Math.max(12, Math.min(canvasSize.height - bottomReserve, screenY - selectionToolbarOffset)) * 2) / 2;
    const tbPosKey = `${toolbarLeft},${toolbarTop}`;
    if (tbPosKey !== this.lastToolbarPosKey) {
      this.lastToolbarPosKey = tbPosKey;
      toolbar.style.left = `${toolbarLeft}px`;
      toolbar.style.top = `${toolbarTop}px`;
    }

    // Mutually exclusive popover visibility
    if (this.stylePopover) this.stylePopover.hidden = this.activePopover !== "style";
    if (this.arrangePopover) this.arrangePopover.hidden = this.activePopover !== "arrange";
    if (this.morePopover) this.morePopover.hidden = this.activePopover !== "more";

    if (this.activePopover === "none") return;

    if (this.activePopover === "style") {
      const activeInk = currentInkColor(selected);
      for (const [color, swatch] of this.inkSwatches) {
        const active = activeInk === color;
        swatch.classList.toggle("is-active", active);
        swatch.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (this.widthStepper) this.widthStepper.hidden = !hasWidthAdjustable;
      if (this.sizeReadout) this.sizeReadout.setText(currentWidthLabel(selected));

      const activeFill = currentFillColor(selected);
      const fillableItems = selected.filter((el) => el.type === "text" || (el.type === "shape" && !isLineLikeShape(el)));
      const allFillableAreSticky = fillableItems.length > 0 && fillableItems.every((el) => el.type === "text" && el.variant === "sticky");
      const clearLabel = allFillableAreSticky ? t("selection.fillResetSticky") : t("selection.fillClear");
      for (const [fill, swatch] of this.fillSwatches) {
        const active = activeFill === fill;
        swatch.classList.toggle("is-active", active);
        swatch.setAttribute("aria-pressed", active ? "true" : "false");
        if (fill === "transparent") {
          swatch.setAttribute("aria-label", clearLabel);
          swatch.setAttribute("title", clearLabel);
        }
      }
      if (this.fillRow) this.fillRow.hidden = !hasFillable;

      if (this.fontRow) this.fontRow.hidden = !hasTextOrShape;
      if (hasTextOrShape) {
        const fontSummary = currentFontSummary(selected);
        if (this.fontReadout) this.fontReadout.setText(fontSummary.label);
        for (const [preset, chip] of this.fontChips) {
          const active = fontSummary.uniform === preset;
          chip.classList.toggle("is-active", active);
          chip.setAttribute("aria-pressed", active ? "true" : "false");
        }
      }

      const lineShapes = shapes.filter((shape) => isLineLikeShape(shape));
      if (this.extraRow) this.extraRow.hidden = shapes.length === 0;
      if (this.routingGroup) this.routingGroup.hidden = lineShapes.length === 0;
      if (shapes.length > 0) {
        const routings = lineShapes.map((shape) => shape.routing ?? "straight");
        const activeRouting = routings.length > 0 && routings.every((value) => value === routings[0]) ? routings[0] : null;
        const hasBoundConnector = lineShapes.some((shape) => Boolean(shape.startElementId && shape.endElementId));
        for (const [routing, button] of this.routingButtons) {
          const active = routing === activeRouting;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-pressed", active ? "true" : "false");
          button.disabled = routing === "orthogonal" && !hasBoundConnector;
        }
        const styles = shapes.map((shape) => shape.lineStyle ?? (shape.kind === "container" ? "dashed" : "solid"));
        const activeStyle = styles.every((value) => value === styles[0]) ? styles[0] : null;
        for (const [style, button] of this.lineStyleButtons) {
          const active = style === activeStyle;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-pressed", active ? "true" : "false");
        }
      }
    } else if (this.activePopover === "arrange") {
      const anyLocked = selected.some((el) => el.locked);
      for (const [key, btn] of this.arrangeButtons) {
        btn.disabled = anyLocked || (key.startsWith("distribute-") && selected.length < 3);
      }
    } else if (this.activePopover === "more") {
      const singleLocked = Boolean(singleItem?.locked);
      for (const [key, row] of this.moreRows) {
        let visible = false;
        if (key === "edit-text") visible = Boolean(singleItem && (singleItem.type === "text" || singleItem.type === "shape") && !singleLocked);
        else if (key === "rotate") visible = Boolean(singleItem && isBoxElement(singleItem) && !isLineLikeShape(singleItem) && !singleLocked);
        else if (key === "open") visible = Boolean(singleItem?.type === "image");
        else if (key === "reset-crop") visible = Boolean(
          singleItem?.type === "image" && !singleLocked
          && (singleItem.crop.x !== 0 || singleItem.crop.y !== 0 || singleItem.crop.width !== 1 || singleItem.crop.height !== 1)
        );
        else if (key === "layer-front" || key === "layer-back") visible = shapes.length > 0;
        else if (key === "duplicate-more") visible = multipleBoxes;
        else if (key === "ungroup-more") visible = grouped && !multipleBoxes;
        else if (key === "lock") {
          visible = true;
          const allLocked = selected.every((el) => el.locked);
          const labelEl = row.querySelector(".infinite-board-more-label");
          const label = allLocked ? t("selection.unlock") : t("selection.lock");
          row.setAttribute("aria-label", label);
          if (labelEl) labelEl.textContent = label;
          const iconSlot = row.querySelector<HTMLElement>(".infinite-board-more-icon");
          if (iconSlot) setIcon(iconSlot, allLocked ? "lock-open" : "lock-keyhole");
        } else if (key === "copy-image") visible = true;
        row.hidden = !visible;
      }
    }

    const activeEl = this.activePopover === "style"
      ? this.stylePopover
      : this.activePopover === "arrange"
        ? this.arrangePopover
        : this.morePopover;
    if (!activeEl) return;

    const cached = this.cachedPopDims.get(this.activePopover);
    if (needMeasure || !cached) {
      const fallbackW = this.activePopover === "style" ? 320 : this.activePopover === "arrange" ? 210 : 188;
      const fallbackH = this.activePopover === "style" ? 132 : this.activePopover === "arrange" ? 136 : 180;
      const dims = {
        w: Math.max(160, activeEl.offsetWidth || fallbackW),
        h: Math.max(44, activeEl.offsetHeight || fallbackH)
      };
      this.cachedPopDims.set(this.activePopover, dims);
      this.lastLayoutSig = layoutSig;
    }
    const dims = this.cachedPopDims.get(this.activePopover)!;
    const popLeft = Math.round(Math.max(8, Math.min(canvasSize.width - dims.w - 8, toolbarLeft - dims.w / 2)) * 2) / 2;
    const aboveTop = toolbarTop - dims.h - 8;
    const belowTop = toolbarTop + toolbarHeight + 8;
    const elementBottom = camera.y + bounds.maxY * camera.zoom;
    const hasBottomRotateKnob = singleBox && !isLineLikeShape(selected[0]) && !selected[0].locked && !this.callbacks.getEditMode();
    const belowCardTop = elementBottom + (hasBottomRotateKnob ? 48 : 12);
    const popTop = Math.round((aboveTop >= 8
      ? aboveTop
      : belowCardTop + dims.h <= canvasSize.height - 104
        ? belowCardTop
        : Math.max(8, Math.min(canvasSize.height - dims.h - 8, belowTop))) * 2) / 2;
    const popPosKey = `${this.activePopover}:${popLeft},${popTop}`;
    if (popPosKey !== this.lastPopoverPosKey) {
      this.lastPopoverPosKey = popPosKey;
      activeEl.style.setProperty("--ib-style-x", `${popLeft}px`);
      activeEl.style.setProperty("--ib-style-y", `${popTop}px`);
    }
  }
}
