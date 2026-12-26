import { Component, FileView, Notice, Platform, setIcon } from "obsidian";
import { t } from "../i18n";
import { BrushKind, BrushPreset, LanguageSetting, PaperDensity, PaperPattern, PaperTone, PluginSettings, ScreenPoint, ShapeBarDock, ShapeKind, TextVariant, Tool, UiScale } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import { applyPaperToneSelection, toggleFollowObsidianTheme } from "../rendering/paper-background";
import { ColorSource, isColorTool } from "../ui/creative-toolbar";
import { createCreativeToolbar, CreativeToolbarView } from "../ui/creative-toolbar-view";
import { BrushSettingsPanel, isConfigurableTool } from "../ui/brush-settings-panel";
import { BoardMenuPanel } from "../ui/board-menu-panel";
import { PaperMenuPanel } from "../ui/paper-menu-panel";
import { InsertMenuPanel } from "../ui/insert-menu-panel";
import { PhoneAnnotateBar } from "../ui/phone-annotate-bar";
import { PhoneMenuPanel } from "../ui/phone-menu-panel";
import { ShapePaletteBar } from "../ui/shape-palette-bar";
import { bindPhoneGestures } from "../ui/touch-controls";

export interface BoardUiRefs {
  toolbarUi: CreativeToolbarView;
  toolbar: HTMLElement;
  palette: HTMLElement;
  zoomPillEl: HTMLElement;
  zoomLabelEl: HTMLButtonElement;
  minimapToggleBtn: HTMLButtonElement;
  minimapEl: HTMLElement;
  statusEl: HTMLElement;
  diagnosticsEl: HTMLElement;
  brushPanel: HTMLElement;
  brushPanelView: BrushSettingsPanel;
  boardMenuEl: HTMLElement;
  boardMenuView: { render(): void; dispose(): void };
  paperMenuEl: HTMLElement;
  paperMenuView: PaperMenuPanel;
  insertMenuEl: HTMLElement;
  insertMenuView: InsertMenuPanel;
  shapeBarEl: HTMLElement;
  shapeBarView: ShapePaletteBar;
  phoneTitleEl: HTMLElement | null;
  phoneReaderDockEl: HTMLElement | null;
  phoneZoomToastEl: HTMLElement | null;
  phoneAnnotateBarEl: HTMLElement | null;
  phoneAnnotateBarView: PhoneAnnotateBar | null;
  imageInput: HTMLInputElement;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  resizeObserver: ResizeObserver;
}

export interface BoardUiHost {
  readonly contentEl: HTMLElement;
  readonly uiEvents: Component;
  readonly settings: PluginSettings;
  getTool(): Tool;
  getZoom(): number;
  getDisplayTitle(): string;
  isEditingAllowed(): boolean;
  isTextEditing(): boolean;
  commitTextEditor(clearSelection?: boolean): void;
  isPenActive(): boolean;
  isPhoneFingerActive(): boolean;
  isPhoneAnnotateMode(): boolean;
  setPhoneAnnotateMode(active: boolean): void;
  handlePhoneReaderTap(screen: ScreenPoint, isDoubleTap: boolean): void;
  getTouchPointers(): Map<number, ScreenPoint>;
  getDrawingPointer(): number | null;
  hasCanvasPasteProxy(): boolean;
  isCanvasPasteMenuHidden(): boolean;
  hasInputFrame(): boolean;
  usesCanvasPointerInput(): boolean;
  isCanSave(): boolean;
  isDirty(): boolean;
  clearHeaderActions(): void;
  addHeaderAction(icon: Parameters<FileView["addAction"]>[0], label: string, action: (event: MouseEvent) => void, actionKey?: string): void;
  disposePreviousUi(): void;
  toggleBoardMenu(): void;
  hideBoardMenu(): void;
  togglePaperMenu(): void;
  hidePaperMenu(): void;
  toggleInsertMenu(): void;
  hideInsertMenu(): void;
  toggleShapeBar(): void;
  hideShapeBar(): void;
  toggleShapeBarCollapsed(): void;
  cycleShapeBarDock(): void;
  setShapeBarDock(dock: ShapeBarDock): void;
  setShapeBarOffsetY(ratio: number): void;
  toggleConnectMode(): void;
  insertText(variant: TextVariant): void;
  openNotePicker(): void;
  insertShape(kind: ShapeKind): void;
  onCanvasDoubleClick(event: MouseEvent): void;
  handleTabletFingerTap(screen: ScreenPoint, isDoubleTap: boolean): void;
  handleHandDoubleTap(screen: ScreenPoint): void;
  fitContent(): void;
  openImagePicker(): void;
  undo(): void;
  redo(): void;
  setTool(tool: Tool, persist?: boolean): void;
  toggleBrushPanel(colorOnly?: boolean): void;
  setBrushPanelColorOnly(value: boolean): void;
  renderBrushPanel(): void;
  applyToolbarColor(color: string, source: ColorSource): void;
  colorSource(tool: BrushKind | "laser", color: string): ColorSource;
  setMoreColor(tool: BrushKind | "laser"): void;
  applyBrushPreset(preset: BrushPreset): void;
  toggleMinimap(): void;
  updateToolButtons(): void;
  saveSettings(): void;
  refreshOpenViews(): void;
  scheduleRender(): void;
  createNewBoard(): void;
  openExportModal(): void;
  inspectAndRecoverImages(): Promise<void>;
  createCompleteBackup(): Promise<void>;
  openDiagnostics(): void;
  setUiScale(scale: UiScale): void;
  setLanguage(language: LanguageSetting): void;
  openWelcomeGuide(): void;
  zoomByStep(factor: number): void;
  handleSaveStatusClick(): void;
  openSaveRecovery(): void;
  buildDiagnosticsPanel(): void;
  buildSelectionToolbar(): void;
  buildCanvasPasteMenu(): void;
  registerHostScribbleGuard(): void;
  createDrawingCanvas(): HTMLCanvasElement;
  importImages(files: File[]): Promise<void>;
  hideCanvasPasteMenu(): void;
  releaseCanvasPasteProxy(): void;
  beginCanvasLongPress(event: PointerEvent): void;
  updateCanvasLongPress(event: PointerEvent): void;
  cancelCanvasLongPress(pointerId?: number): void;
  finishCanvasLongPress(event: PointerEvent): void;
  handleContextMenu(event: MouseEvent): void;
  onPhoneFingerPointer(event: PointerEvent): void;
  cancelPhoneFingerInput(): void;
  updateTouchGesture(): void;
  resetTouchGesture(): void;
  clearEraserPreview(): void;
  onCanvasPointerDown(event: PointerEvent): void;
  onCanvasPointerMove(event: PointerEvent): void;
  onCanvasPointerUp(event: PointerEvent, kind: "up" | "cancel"): void;
  onLostPointerCapture(event: PointerEvent): void;
  onWheel(event: WheelEvent): void;
  registerInputDocumentDropTarget(target: Document): void;
  registerImageDropTarget(target: HTMLElement): void;
  onKeyDown(event: KeyboardEvent): void;
  onPaste(event: ClipboardEvent): Promise<void>;
  registerInputWindowEvents(): void;
  resizeCanvas(): void;
  scheduleResizePersistenceReady(): void;
  setSaveState(state: "saved" | "unsaved" | "error"): void;
  updateDiagnostics(): void;
}

export function buildBoardUi(host: BoardUiHost): BoardUiRefs {
  host.uiEvents.unload();
  host.uiEvents.load();
  host.clearHeaderActions();
  host.disposePreviousUi();
  host.contentEl.empty();
  host.contentEl.addClass("infinite-board-view");
  host.contentEl.toggleClass("is-desktop", Platform.isDesktop);
  host.contentEl.toggleClass("is-phone", Platform.isPhone);
  host.contentEl.toggleClass("is-tablet", Platform.isTablet);
  host.contentEl.toggleClass("is-win", Boolean(Platform.isWin));
  host.contentEl.toggleClass("is-macos", Boolean(Platform.isMacOS));
  const activeScale: UiScale = host.settings.uiScale ?? "auto";
  host.contentEl.toggleClass("is-ui-compact", activeScale === "compact");
  host.contentEl.toggleClass("is-ui-standard", activeScale === "standard");

  // Obsidian places newer ItemView actions to the visual left. Register in
  // reverse order so the title bar reads left-to-right as requested.
  // Diagnostics is hidden from the title bar; open via BoardMenuPanel or five
  // rapid taps on the save status without consuming another header action slot.
  if (Platform.isPhone) {
    // Phone opens in clean Reader Mode with just 2 header icons: Annotate & Settings.
    host.addHeaderAction("settings", t("header.settings"), () => host.toggleBoardMenu(), "settings");
    host.addHeaderAction("pencil", t("phone.annotate"), () => host.setPhoneAnnotateMode(true), "annotate");
  } else {
    host.addHeaderAction("settings", t("header.settings"), () => host.toggleBoardMenu(), "settings");
    host.addHeaderAction("sticky-note", t("header.paper"), () => host.togglePaperMenu(), "paper");
    host.addHeaderAction("shapes", t("header.shapes"), () => host.toggleShapeBar(), "shapes");
    host.addHeaderAction("plus", t("header.insert"), () => host.toggleInsertMenu(), "insert");
    host.addHeaderAction("redo-2", t("header.redo"), () => host.redo(), "redo");
    host.addHeaderAction("undo-2", t("header.undo"), () => host.undo(), "undo");
  }

  let brushPanel!: HTMLElement;
  let brushPanelView!: BrushSettingsPanel;
  let boardMenuEl!: HTMLElement;
  let boardMenuView!: { render(): void; dispose(): void };
  let paperMenuEl!: HTMLElement;
  let paperMenuView!: PaperMenuPanel;

  const toolbarUi = createCreativeToolbar(host.contentEl, {
    selectTool: (tool) => {
      if (host.getTool() === tool && isConfigurableTool(tool)) host.toggleBrushPanel(false);
      else host.setTool(tool);
    },
    selectColor: (color) => host.applyToolbarColor(color, "preset"),
    openMoreColors: () => {
      if (!isColorTool(host.getTool())) return;
      host.hideBoardMenu();
      host.hidePaperMenu();
      host.setBrushPanelColorOnly(true);
      brushPanel.hidden = false;
      host.renderBrushPanel();
      host.updateToolButtons();
    },
    collapse: () => {
      brushPanel.hidden = true;
      brushPanelView.dispose();
      host.updateToolButtons();
    }
  });

  const zoomPillEl = host.contentEl.createDiv({
    cls: "infinite-board-zoom-pill",
    attr: { role: "group", "aria-label": t("zoom.groupAria") }
  });
  host.uiEvents.registerDomEvent(zoomPillEl, "pointerdown", (event) => event.stopPropagation());
  host.uiEvents.registerDomEvent(zoomPillEl, "touchstart", (event) => event.stopPropagation(), { passive: true });
  const zoomOutBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-out",
    attr: { type: "button", "aria-label": t("zoom.out"), title: t("zoom.out") }
  });
  setIcon(zoomOutBtn, "minus");
  host.uiEvents.registerDomEvent(zoomOutBtn, "click", () => host.zoomByStep(1 / 1.25));
  const zoomLabelEl = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-value",
    attr: { type: "button", "aria-label": t("zoom.valueAria"), title: t("zoom.valueTooltip") },
    text: `${Math.round(host.getZoom() * 100)}%`
  });
  host.uiEvents.registerDomEvent(zoomLabelEl, "click", () => host.fitContent());
  const zoomInBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-in",
    attr: { type: "button", "aria-label": t("zoom.in"), title: t("zoom.in") }
  });
  setIcon(zoomInBtn, "plus");
  host.uiEvents.registerDomEvent(zoomInBtn, "click", () => host.zoomByStep(1.25));
  zoomPillEl.createSpan({ cls: "infinite-board-zoom-divider", attr: { role: "separator", "aria-hidden": "true" } });
  const fitBtn = zoomPillEl.createEl("button", {
    cls: "infinite-board-zoom-btn infinite-board-zoom-fit",
    attr: { type: "button", "aria-label": t("zoom.fit"), title: t("zoom.fitTooltip"), "data-fit-content": "true" }
  });
  setIcon(fitBtn, "maximize");
  host.uiEvents.registerDomEvent(fitBtn, "click", () => host.fitContent());

  let phoneTitleEl: HTMLElement | null = null;
  let phoneReaderDockEl: HTMLElement | null = null;
  let phoneZoomToastEl: HTMLElement | null = null;
  let phoneAnnotateBarEl: HTMLElement | null = null;
  let phoneAnnotateBarView: PhoneAnnotateBar | null = null;
  let minimapBtn: HTMLButtonElement;
  if (Platform.isPhone) {
    phoneTitleEl = host.contentEl.createDiv({
      cls: "infinite-board-phone-title",
      text: host.getDisplayTitle()
    });
    phoneReaderDockEl = host.contentEl.createDiv({
      cls: "infinite-board-phone-reader-dock",
      attr: { role: "group", "aria-label": t("phone.readerDockAria") }
    });
    host.uiEvents.registerDomEvent(phoneReaderDockEl, "pointerdown", (event) => event.stopPropagation());
    host.uiEvents.registerDomEvent(phoneReaderDockEl, "touchstart", (event) => event.stopPropagation(), { passive: true });
    const phoneFitBtn = phoneReaderDockEl.createEl("button", {
      cls: "infinite-board-phone-dock-btn infinite-board-phone-fit",
      attr: { type: "button", "aria-label": t("zoom.fit"), title: t("zoom.fitTooltip"), "data-fit-content": "true", "data-phone-fit": "true" }
    });
    setIcon(phoneFitBtn, "maximize");
    host.uiEvents.registerDomEvent(phoneFitBtn, "click", () => host.fitContent());
    phoneReaderDockEl.createSpan({ cls: "infinite-board-zoom-divider", attr: { role: "separator", "aria-hidden": "true" } });
    minimapBtn = phoneReaderDockEl.createEl("button", {
      cls: "infinite-board-minimap-toggle",
      attr: { type: "button", "aria-label": t("minimap.toggleAria"), "aria-pressed": "false", title: t("minimap.toggleTitle") }
    });
    setIcon(minimapBtn, "map");
    host.uiEvents.registerDomEvent(minimapBtn, "pointerdown", (event) => event.stopPropagation());
    host.uiEvents.registerDomEvent(minimapBtn, "touchstart", (event) => event.stopPropagation(), { passive: true });
    host.uiEvents.registerDomEvent(minimapBtn, "click", () => host.toggleMinimap());

    phoneZoomToastEl = host.contentEl.createDiv({
      cls: "infinite-board-phone-zoom-toast",
      attr: { "aria-live": "polite" },
      text: `${Math.round(host.getZoom() * 100)}%`
    });

    phoneAnnotateBarEl = host.contentEl.createDiv({
      cls: "infinite-board-phone-annotate-bar"
    });
    phoneAnnotateBarEl.hidden = true;
    phoneAnnotateBarView = new PhoneAnnotateBar(phoneAnnotateBarEl, {
      selectTool: (tool) => host.setTool(tool, false),
      selectColor: (color) => host.applyToolbarColor(color, "preset")
    });
    phoneAnnotateBarView.render();
  } else {
    minimapBtn = host.contentEl.createEl("button", {
      cls: "infinite-board-minimap-toggle",
      attr: { type: "button", "aria-label": t("minimap.toggleAria"), "aria-pressed": "false", title: t("minimap.toggleTitle") }
    });
    setIcon(minimapBtn, "map");
    host.uiEvents.registerDomEvent(minimapBtn, "pointerdown", (event) => event.stopPropagation());
    host.uiEvents.registerDomEvent(minimapBtn, "touchstart", (event) => event.stopPropagation(), { passive: true });
    host.uiEvents.registerDomEvent(minimapBtn, "click", () => host.toggleMinimap());
  }

  const minimapEl = host.contentEl.createDiv({
    cls: "infinite-board-minimap",
    attr: { role: "region", "aria-label": t("minimap.toggleTitle") }
  });
  minimapEl.hidden = true;

  const statusEl = host.contentEl.createDiv({ cls: "infinite-board-save-status" });
  statusEl.setAttribute("role", "button");
  statusEl.setAttribute("tabindex", "0");
  statusEl.setAttribute("aria-label", t("save.initialAria"));
  host.uiEvents.registerDomEvent(statusEl, "click", () => host.handleSaveStatusClick());
  host.uiEvents.registerDomEvent(statusEl, "keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      host.openSaveRecovery();
    }
  });

  const diagnosticsEl = host.contentEl.createDiv({ cls: "infinite-board-diagnostics" });
  diagnosticsEl.hidden = true;

  brushPanel = host.contentEl.createDiv({ cls: "infinite-board-brush-panel" });
  brushPanel.hidden = true;
  brushPanelView = new BrushSettingsPanel(brushPanel, host.settings, {
    close: () => {
      brushPanel.hidden = true;
      host.setBrushPanelColorOnly(false);
      brushPanelView.dispose();
      host.updateToolButtons();
    },
    updateButtons: () => host.updateToolButtons(),
    saveSettings: () => host.saveSettings(),
    scheduleRender: () => host.scheduleRender(),
    colorSource: (tool, color) => host.colorSource(tool, color),
    setMoreColor: (tool) => host.setMoreColor(tool),
    applyPreset: (preset) => host.applyBrushPreset(preset)
  });

  boardMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu",
    attr: { role: "dialog", "aria-label": t("boardMenu.title") }
  });
  boardMenuEl.hidden = true;
  boardMenuView = Platform.isPhone
    ? new PhoneMenuPanel(boardMenuEl, host.settings, {
        close: () => host.hideBoardMenu(),
        setPaperTone: (tone: PaperTone) => {
          applyPaperToneSelection(host.settings.paper, tone);
          host.saveSettings();
          host.refreshOpenViews();
          boardMenuView.render();
        },
        setPaperPattern: (pattern: PaperPattern) => {
          host.settings.paper.pattern = pattern;
          host.saveSettings();
          host.refreshOpenViews();
          boardMenuView.render();
        },
        toggleFollowObsidianTheme: () => {
          toggleFollowObsidianTheme(host.settings.paper);
          host.saveSettings();
          host.refreshOpenViews();
          boardMenuView.render();
        },
        openExport: () => {
          host.hideBoardMenu();
          host.openExportModal();
        },
        copyFeedbackEmail: () => {
          void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
            () => new Notice(t("boardMenu.emailCopied", { email: FEEDBACK_EMAIL }), 2800),
            () => new Notice(t("boardMenu.emailManual", { email: FEEDBACK_EMAIL }), 4000)
          );
        }
      })
    : new BoardMenuPanel(boardMenuEl, host.settings, {
        close: () => host.hideBoardMenu(),
        toggleHoldToShape: () => {
          host.settings.holdToShape = !host.settings.holdToShape;
          host.saveSettings();
          boardMenuView.render();
        },
        setUiScale: (scale: UiScale) => {
          host.setUiScale(scale);
          boardMenuView.render();
        },
        setLanguage: (language: LanguageSetting) => {
          host.setLanguage(language);
        },
        createNewBoard: () => {
          host.hideBoardMenu();
          host.createNewBoard();
        },
        openExport: () => {
          host.hideBoardMenu();
          host.openExportModal();
        },
        openHealth: () => {
          host.hideBoardMenu();
          void host.inspectAndRecoverImages();
        },
        createBackup: () => {
          host.hideBoardMenu();
          void host.createCompleteBackup();
        },
        openDiagnostics: () => {
          host.hideBoardMenu();
          host.openDiagnostics();
        },
        openWelcomeGuide: () => {
          host.hideBoardMenu();
          host.openWelcomeGuide();
        },
        copyFeedbackEmail: () => {
          void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
            () => new Notice(t("boardMenu.emailCopied", { email: FEEDBACK_EMAIL }), 2800),
            () => new Notice(t("boardMenu.emailManual", { email: FEEDBACK_EMAIL }), 4000)
          );
        }
      });
  paperMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu infinite-board-paper-menu",
    attr: { role: "dialog", "aria-label": t("paper.title") }
  });
  paperMenuEl.hidden = true;
  paperMenuView = new PaperMenuPanel(paperMenuEl, host.settings, {
    close: () => host.hidePaperMenu(),
    setPaperPattern: (pattern: PaperPattern) => {
      host.settings.paper.pattern = pattern;
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    setPaperDensity: (density: PaperDensity) => {
      host.settings.paper.density = density;
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    setPaperTone: (tone: PaperTone) => {
      applyPaperToneSelection(host.settings.paper, tone);
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    },
    toggleFollowObsidianTheme: () => {
      toggleFollowObsidianTheme(host.settings.paper);
      host.saveSettings();
      host.refreshOpenViews();
      paperMenuView.render();
    }
  });
  const insertMenuEl = host.contentEl.createDiv({
    cls: "infinite-board-canvas-menu infinite-board-insert-menu",
    attr: { role: "dialog", "aria-label": t("insert.title") }
  });
  insertMenuEl.hidden = true;
  const insertMenuView = new InsertMenuPanel(insertMenuEl, {
    close: () => host.hideInsertMenu(),
    insertText: (variant) => {
      host.hideInsertMenu();
      host.insertText(variant);
    },
    insertNoteCard: () => {
      host.hideInsertMenu();
      host.openNotePicker();
    },
    insertImage: () => {
      host.hideInsertMenu();
      host.openImagePicker();
    }
  });

  const shapeBarEl = host.contentEl.createDiv({
    cls: "infinite-board-shape-bar is-dock-left",
    attr: { role: "toolbar", "aria-label": t("shapes.barAria") }
  });
  shapeBarEl.hidden = true;
  const shapeBarView = new ShapePaletteBar(shapeBarEl, {
    insertShape: (kind) => host.insertShape(kind),
    toggleConnectMode: () => host.toggleConnectMode(),
    cycleDock: () => host.cycleShapeBarDock(),
    toggleCollapsed: () => host.toggleShapeBarCollapsed(),
    close: () => host.hideShapeBar(),
    onDockChange: (dock) => host.setShapeBarDock(dock),
    onOffsetYChange: (ratio) => host.setShapeBarOffsetY(ratio)
  });
  shapeBarView.render();
  host.uiEvents.registerDomEvent(host.contentEl, "pointerdown", (event) => {
    if (!host.isTextEditing() || !(event.target instanceof Node)) return;
    const insideEditor = event.target instanceof Element && Boolean(event.target.closest(".infinite-board-text-editor"));
    if (!insideEditor) host.commitTextEditor(false);
  }, { capture: true });
  host.uiEvents.registerDomEvent(host.contentEl, "pointerdown", (event) => {
    if (!insertMenuEl.hidden && event.target instanceof Node && !insertMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hideInsertMenu();
    }
    if (!boardMenuEl.hidden && event.target instanceof Node && !boardMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hideBoardMenu();
    }
    if (!paperMenuEl.hidden && event.target instanceof Node && !paperMenuEl.contains(event.target)) {
      const target = event.target instanceof Element ? event.target.closest(".infinite-board-header-action, .view-action") : null;
      if (!target) host.hidePaperMenu();
    }
  });

  const imageInput = host.contentEl.createEl("input", {
    cls: "infinite-board-file-input",
    attr: { type: "file", accept: "image/*", multiple: "", "aria-label": t("toolbar.pickImageAria") }
  });
  host.uiEvents.registerDomEvent(imageInput, "change", () => {
    const files = Array.from(imageInput.files ?? []);
    imageInput.value = "";
    if (files.length) void host.importImages(files);
  });

  host.registerHostScribbleGuard();
  const canvas = host.createDrawingCanvas();
  const dismissSettings = (): void => {
    if (!host.isCanvasPasteMenuHidden()) host.hideCanvasPasteMenu();
    if (boardMenuEl && !boardMenuEl.hidden) host.hideBoardMenu();
    if (paperMenuEl && !paperMenuEl.hidden) host.hidePaperMenu();
    if (insertMenuEl && !insertMenuEl.hidden) host.hideInsertMenu();
    if (brushPanel.hidden) return;
    brushPanel.hidden = true;
    host.setBrushPanelColorOnly(false);
    brushPanelView.dispose();
    host.updateToolButtons();
  };
  host.uiEvents.registerDomEvent(canvas, "pointerdown", dismissSettings, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(canvas, "touchstart", dismissSettings, { passive: true });
  if (Platform.isPhone) {
    let readerTap: { id: number; x: number; y: number; time: number; moved: boolean } | null = null;
    let lastReaderTap: { x: number; y: number; time: number } | null = null;
    host.uiEvents.register(bindPhoneGestures(canvas, (points, moving) => {
      if (!host.isEditingAllowed()) return;
      if (points.length >= 2) host.cancelCanvasLongPress();
      if (host.isPenActive()) return;
      if (host.isPhoneFingerActive()) {
        if (points.length < 2) return;
        host.cancelPhoneFingerInput();
      }
      const touchPointers = host.getTouchPointers();
      const sameContacts = points.length === touchPointers.size && points.every((point) => touchPointers.has(point.id));
      touchPointers.clear();
      for (const point of points) touchPointers.set(point.id, { x: point.x, y: point.y });
      if (moving && sameContacts) host.updateTouchGesture();
      else host.resetTouchGesture();
    }, (event) => {
      if (!host.isPhoneAnnotateMode()) return;
      host.onPhoneFingerPointer(event);
    }));
    host.uiEvents.registerDomEvent(canvas, "touchstart", (event) => {
      if (host.isPhoneAnnotateMode()) { readerTap = null; return; }
      if (event.touches.length !== 1) { readerTap = null; return; }
      const touch = event.touches[0];
      const rect = canvas.getBoundingClientRect();
      readerTap = { id: touch.identifier, x: touch.clientX - rect.left, y: touch.clientY - rect.top, time: performance.now(), moved: false };
    }, { passive: true });
    host.uiEvents.registerDomEvent(canvas, "touchmove", (event) => {
      if (!readerTap || event.touches.length !== 1) { readerTap = null; return; }
      const touch = event.touches[0];
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      if (Math.hypot(x - readerTap.x, y - readerTap.y) > 10) readerTap.moved = true;
    }, { passive: true });
    host.uiEvents.registerDomEvent(canvas, "touchend", () => {
      const pending = readerTap;
      readerTap = null;
      if (!pending || pending.moved || host.isPhoneAnnotateMode()) return;
      const now = performance.now();
      if (now - pending.time > 320) return;
      const prev = lastReaderTap;
      const isDouble = prev !== null && (now - prev.time) <= 360 && Math.hypot(pending.x - prev.x, pending.y - prev.y) <= 28;
      lastReaderTap = isDouble ? null : { x: pending.x, y: pending.y, time: now };
      host.handlePhoneReaderTap({ x: pending.x, y: pending.y }, isDouble);
    }, { passive: true });
    host.uiEvents.registerDomEvent(canvas, "touchcancel", () => { readerTap = null; }, { passive: true });
  }
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Canvas 2D is unavailable");

  host.uiEvents.registerDomEvent(canvas, "pointerleave", () => {
    if (host.getDrawingPointer() === null) {
      host.clearEraserPreview();
      host.scheduleRender();
    }
  });
  // Track clean single-finger taps on tablet (select tool) and mouse double-clicks in hand tool
  // so sticky notes, text boxes, shapes, and note cards stay effortlessly editable without touching
  // the frozen Apple Pencil input block or interfering with pan/pinch gestures.
  let tabletFingerTap: { pointerId: number; x: number; y: number; time: number; moved: boolean } | null = null;
  let lastTabletTap: { x: number; y: number; time: number } | null = null;
  let handTap: { pointerId: number; x: number; y: number; time: number; moved: boolean } | null = null;
  let lastHandTap: { x: number; y: number; time: number } | null = null;
  const canvasLocalPoint = (event: PointerEvent): ScreenPoint => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  host.uiEvents.registerDomEvent(canvas, "pointerdown", (event) => {
    if (!host.isEditingAllowed()) return;
    if (Platform.isTablet && !Platform.isPhone && event.pointerType === "touch" && !host.isPenActive() && host.getTool() === "select") {
      if (host.getTouchPointers().size > 0 || tabletFingerTap) {
        tabletFingerTap = null;
      } else {
        tabletFingerTap = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
      }
    } else if (event.pointerType === "touch") {
      tabletFingerTap = null;
    }
    if (host.getTool() === "hand" && event.button === 0 && event.pointerType !== "touch") {
      handTap = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
    }
    if (host.hasCanvasPasteProxy()) host.releaseCanvasPasteProxy();
    if (!(Platform.isPhone && !host.isPhoneAnnotateMode())) host.beginCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerDown(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointermove", (event) => {
    if (!host.isEditingAllowed()) return;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId && !tabletFingerTap.moved) {
      if (Math.hypot(event.clientX - tabletFingerTap.x, event.clientY - tabletFingerTap.y) > 10 || host.getTouchPointers().size > 1) {
        tabletFingerTap.moved = true;
      }
    }
    if (handTap && handTap.pointerId === event.pointerId && !handTap.moved) {
      if (Math.hypot(event.clientX - handTap.x, event.clientY - handTap.y) > 5) {
        handTap.moved = true;
      }
    }
    host.updateCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerMove(event);
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointerup", (event) => {
    if (!host.isEditingAllowed()) return;
    let pendingTabletTap: typeof tabletFingerTap = null;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId) {
      pendingTabletTap = tabletFingerTap;
      tabletFingerTap = null;
    }
    let pendingHandTap: typeof handTap = null;
    if (handTap && handTap.pointerId === event.pointerId) {
      pendingHandTap = handTap;
      handTap = null;
    }
    host.finishCanvasLongPress(event);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerUp(event, "up");
    const now = performance.now();
    if (pendingTabletTap && !pendingTabletTap.moved && !host.isPenActive() && host.getTool() === "select" && (now - pendingTabletTap.time) <= 350) {
      const screen = canvasLocalPoint(event);
      const prev = lastTabletTap;
      const isDouble = prev !== null && (now - prev.time) <= 500 && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= 32;
      lastTabletTap = isDouble ? null : { x: event.clientX, y: event.clientY, time: now };
      host.handleTabletFingerTap(screen, isDouble);
    }
    if (pendingHandTap && !pendingHandTap.moved && host.getTool() === "hand" && (now - pendingHandTap.time) <= 350) {
      const prev = lastHandTap;
      const isDouble = prev !== null && (now - prev.time) <= 500 && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= 28;
      if (isDouble) {
        lastHandTap = null;
        host.handleHandDoubleTap(canvasLocalPoint(event));
      } else {
        lastHandTap = { x: event.clientX, y: event.clientY, time: now };
      }
    }
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "pointercancel", (event) => {
    if (!host.isEditingAllowed()) return;
    if (tabletFingerTap && tabletFingerTap.pointerId === event.pointerId) tabletFingerTap = null;
    if (handTap && handTap.pointerId === event.pointerId) handTap = null;
    host.cancelCanvasLongPress(event.pointerId);
    if (host.usesCanvasPointerInput()) host.onCanvasPointerUp(event, "cancel");
  }, { passive: false });
  host.uiEvents.registerDomEvent(canvas, "lostpointercapture", (event) => {
    if (host.usesCanvasPointerInput()) host.onLostPointerCapture(event);
  });
  host.uiEvents.registerDomEvent(canvas, "wheel", (event) => host.onWheel(event), { passive: false });
  if (host.hasInputFrame()) {
    host.registerInputDocumentDropTarget(canvas.ownerDocument);
    host.registerImageDropTarget(host.contentEl);
  } else {
    host.registerImageDropTarget(canvas);
  }
  host.uiEvents.registerDomEvent(canvas, "contextmenu", (event) => {
    host.handleContextMenu(event);
  });
  host.uiEvents.registerDomEvent(canvas, "dblclick", (event) => {
    host.onCanvasDoubleClick(event);
  });
  host.uiEvents.registerDomEvent(canvas, "keydown", (event) => host.onKeyDown(event));
  host.uiEvents.registerDomEvent(canvas, "paste", (event) => void host.onPaste(event));

  const resizeObserver = new ResizeObserver(() => host.resizeCanvas());
  resizeObserver.observe(host.contentEl);
  resizeObserver.observe(canvas);

  return {
    toolbarUi,
    toolbar: toolbarUi.toolbar,
    palette: toolbarUi.palette,
    zoomPillEl,
    zoomLabelEl,
    minimapToggleBtn: minimapBtn,
    minimapEl,
    statusEl,
    diagnosticsEl,
    brushPanel,
    brushPanelView,
    boardMenuEl,
    boardMenuView,
    paperMenuEl,
    paperMenuView,
    insertMenuEl,
    insertMenuView,
    shapeBarEl,
    shapeBarView,
    phoneTitleEl,
    phoneReaderDockEl,
    phoneZoomToastEl,
    phoneAnnotateBarEl,
    phoneAnnotateBarView,
    imageInput,
    canvas,
    context,
    resizeObserver
  };
}
