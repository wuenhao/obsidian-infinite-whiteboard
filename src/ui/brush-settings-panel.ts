import { deepClone } from "../model/clone";
import { setIcon } from "obsidian";
import { t } from "../i18n";
import { BrushConfig, BrushKind, BrushPreset, EraserMode, InkEngine, PluginSettings, Point, PressureMode, SelectionMode, Tool } from "../model/types";
import { adaptInkColorForCanvas } from "../rendering/dark-theme-colors";
import { buildCalligraphyPath, isCalligraphyBrush } from "../rendering/ink-engine";
import { isDarkPaper } from "../rendering/paper-background";
import { centerlineToPath, outlineToPath } from "../rendering/active-stroke-cache";
import { pressureOutline, smoothCenterline } from "../rendering/stroke-geometry";
import { ColorSource, isColorTool, MORE_COLORS } from "./creative-toolbar";
import { bindRangeDrag } from "./touch-controls";

export type ConfigurableTool = BrushKind | "laser" | "eraser" | "select";

export function isConfigurableTool(tool: Tool): tool is ConfigurableTool {
  return tool === "ballpoint" || tool === "pen" || tool === "highlighter" || tool === "laser" || tool === "eraser" || tool === "select";
}

export interface BrushPanelActions {
  close(): void;
  updateButtons(): void;
  saveSettings(): void;
  scheduleRender(): void;
  colorSource(tool: BrushKind | "laser", color: string): ColorSource;
  setMoreColor(tool: BrushKind | "laser"): void;
  applyPreset(preset: BrushPreset): void;
}

/** Realistic synthetic handwriting sample: gentle entry -> firm curve -> crisp sweep -> flick-out tail. */
const PREVIEW_SAMPLE_POINTS: readonly Point[] = [
  { x: 18, y: 44, pressure: 0.22, time: 0 },
  { x: 34, y: 34, pressure: 0.42, time: 28 },
  { x: 56, y: 21, pressure: 0.68, time: 58 },
  { x: 82, y: 17, pressure: 0.85, time: 92 },
  { x: 112, y: 26, pressure: 0.72, time: 130 },
  { x: 140, y: 38, pressure: 0.48, time: 162 },
  { x: 162, y: 42, pressure: 0.78, time: 205 },
  { x: 188, y: 29, pressure: 0.66, time: 242 },
  { x: 214, y: 18, pressure: 0.82, time: 278 },
  { x: 238, y: 36, pressure: 0.64, time: 312 },
  { x: 256, y: 45, pressure: 0.44, time: 334 },
  { x: 278, y: 36, pressure: 0.28, time: 350 },
  { x: 298, y: 22, pressure: 0.14, time: 362 }
];

function drawLiveBrushPreview(canvas: HTMLCanvasElement, brush: BrushConfig, darkCanvas: boolean): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const cssW = 320;
  const cssH = 64;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  // Subtle baseline guide rule
  ctx.save();
  ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.08)" : "rgba(60, 60, 67, 0.09)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(14, 46);
  ctx.lineTo(cssW - 14, 46);
  ctx.stroke();
  ctx.restore();

  const displayColor = adaptInkColorForCanvas(brush.color, darkCanvas);
  const previewBrush: BrushConfig = { ...brush, size: Math.min(18, brush.size) };
  ctx.save();
  ctx.globalAlpha = previewBrush.opacity;
  if (isCalligraphyBrush(previewBrush)) {
    const built = buildCalligraphyPath(PREVIEW_SAMPLE_POINTS, previewBrush, { paper: brush.opacity === 1 });
    ctx.fillStyle = displayColor;
    ctx.fill(built.path);
  } else if (previewBrush.pressure !== "off") {
    const outline = pressureOutline(PREVIEW_SAMPLE_POINTS as Point[], previewBrush.size, previewBrush.pressure);
    ctx.fillStyle = displayColor;
    ctx.fill(outlineToPath(outline, previewBrush.inkEngine === "classic"));
  } else {
    const line = smoothCenterline(PREVIEW_SAMPLE_POINTS as Point[]);
    ctx.strokeStyle = displayColor;
    ctx.lineWidth = previewBrush.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(centerlineToPath(line));
  }
  ctx.restore();
}

/** Owns the settings DOM and disposes listeners from every previous render. */
export class BrushSettingsPanel {
  private listeners: AbortController | null = null;
  private readonly rangeCleanups: Array<() => void> = [];

  constructor(
    private readonly panel: HTMLElement,
    private readonly settings: PluginSettings,
    private readonly actions: BrushPanelActions
  ) {}

  dispose(): void {
    this.listeners?.abort();
    this.listeners = null;
    for (const cleanup of this.rangeCleanups.splice(0)) cleanup();
  }

  render(tool: Tool, colorOnlyRequested: boolean): void {
    this.dispose();
    this.panel.empty();
    if (!isConfigurableTool(tool)) {
      this.panel.hidden = true;
      return;
    }
    const signal = (this.listeners = new AbortController()).signal;
    const names: Record<ConfigurableTool, string> = {
      ballpoint: t("tool.ballpoint"), pen: t("tool.pen"), highlighter: t("tool.highlighter"),
      laser: t("tool.laser"), eraser: t("tool.eraserShort"), select: t("tool.select")
    };
    const colorOnly = colorOnlyRequested && isColorTool(tool);
    const activeColorConfig = () => isColorTool(tool) ? tool === "laser" ? this.settings.laser : this.settings.brushes[tool] : null;
    this.panel.toggleClass("is-color-panel", colorOnly);
    this.panel.style.setProperty("--infinite-board-panel-ink", activeColorConfig()?.color ?? "#202022");
    const header = this.panel.createDiv({ cls: "infinite-board-brush-header" });
    header.createDiv({ cls: "infinite-board-brush-title", text: colorOnly ? t("brush.colorTitle") : names[tool] });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close",
      attr: { type: "button", "aria-label": t("brush.closeAria"), title: t("brush.closeAria") }
    });
    setIcon(close, "x");
    close.addEventListener("click", this.actions.close, { signal });

    let refreshPreview = (): void => {};

    const addRange = (
      label: string, minimum: number, maximum: number, step: number, current: number,
      format: (value: number) => string, apply: (value: number) => void,
      parent: HTMLElement = this.panel
    ): void => {
      const section = parent.createDiv({ cls: "infinite-board-brush-section infinite-board-range-section" });
      const heading = section.createDiv({ cls: "infinite-board-range-heading" });
      heading.createSpan({ text: label });
      const output = heading.createEl("output", { text: format(current) });
      const input = section.createEl("input", {
        cls: "infinite-board-range",
        attr: { type: "range", min: String(minimum), max: String(maximum), step: String(step), value: String(current), "aria-label": label }
      });
      if (colorOnly) input.addClass("is-opacity-range");
      this.rangeCleanups.push(bindRangeDrag(input));
      input.addEventListener("input", () => {
        const value = Number(input.value);
        apply(value);
        output.textContent = format(value);
        this.actions.updateButtons();
        refreshPreview();
        this.actions.scheduleRender();
      }, { signal });
      input.addEventListener("change", () => {
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
    };

    const addNamedOptions = <Value extends string>(
      label: string, values: readonly Value[], current: Value, labels: Record<Value, string>, apply: (value: Value) => void, dataAttr?: string,
      parent: HTMLElement = this.panel
    ): void => {
      const section = parent.createDiv({ cls: "infinite-board-brush-section" });
      section.createDiv({ cls: "infinite-board-brush-label", text: label });
      const options = section.createDiv({ cls: "infinite-board-options" });
      for (const value of values) {
        const attr: Record<string, string> = { type: "button", "aria-pressed": current === value ? "true" : "false" };
        if (dataAttr) attr[dataAttr] = value;
        const option = options.createEl("button", {
          cls: `infinite-board-option${current === value ? " is-active" : ""}`,
          text: labels[value],
          attr
        });
        option.addEventListener("click", () => {
          apply(value);
          this.actions.saveSettings();
          this.render(tool, colorOnlyRequested);
          this.actions.scheduleRender();
        }, { signal });
      }
    };

    if (colorOnly) {
      const colorConfig = activeColorConfig();
      if (!colorConfig || !isColorTool(tool)) {
        this.panel.hidden = true;
        return;
      }
      const source = this.actions.colorSource(tool, colorConfig.color);
      const grid = this.panel.createDiv({ cls: "infinite-board-color-grid", attr: { role: "group", "aria-label": t("toolbar.moreColors") } });
      for (const color of MORE_COLORS) {
        const active = source === "more" && color.toLowerCase() === colorConfig.color.toLowerCase();
        const swatch = grid.createEl("button", {
          cls: `infinite-board-color-cell${active ? " is-active" : ""}`,
          attr: { type: "button", "aria-label": t("toolbar.pickColor", { color }), "aria-pressed": active ? "true" : "false" }
        });
        swatch.style.setProperty("--infinite-board-cell-color", color);
        swatch.addEventListener("click", () => {
          colorConfig.color = color;
          this.actions.setMoreColor(tool);
          this.actions.saveSettings();
          this.actions.updateButtons();
          this.render(tool, colorOnlyRequested);
          this.actions.scheduleRender();
        }, { signal });
      }
      const opacity = tool === "laser" ? (this.settings.laser.opacity ?? 1) : this.settings.brushes[tool].opacity;
      addRange(t("brush.opacity"), 10, 100, 1, Math.round(opacity * 100), (value) => `${Math.round(value)}%`, (value) => {
        if (tool === "laser") this.settings.laser.opacity = value / 100;
        else this.settings.brushes[tool].opacity = value / 100;
      });
      const valueRow = this.panel.createDiv({ cls: "infinite-board-color-value" });
      const dot = valueRow.createSpan({ cls: "infinite-board-color-value-dot", attr: { "aria-hidden": "true" } });
      dot.style.backgroundColor = colorConfig.color;
      valueRow.createEl("output", { text: colorConfig.color.toUpperCase() });
      return;
    }

    if (tool === "eraser") {
      const eraser = this.settings.eraser;
      const card = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions<EraserMode>(t("brush.eraserMode"), ["partial", "stroke"], eraser.mode, { partial: t("brush.eraserPartial"), stroke: t("brush.eraserStroke") }, (value) => eraser.mode = value, undefined, card);
      card.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange(t("brush.size"), 12, 96, 1, eraser.size, (value) => `${Math.round(value)} px`, (value) => eraser.size = value, card);
      return;
    }
    if (tool === "select") {
      const card = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions<SelectionMode>(t("brush.selectMode"), ["lasso", "rectangle"], this.settings.selectionMode, { lasso: t("brush.lasso"), rectangle: t("brush.rectangle") }, (value) => this.settings.selectionMode = value, undefined, card);
      return;
    }

    const colorConfig = activeColorConfig();
    if (!colorConfig || !isColorTool(tool)) return;
    const darkCanvas = isDarkPaper(this.settings.paper);
    const preview = this.panel.createDiv({ cls: "infinite-board-brush-preview", attr: { "aria-label": t("brush.previewAria") } });

    if (tool === "pen" || tool === "ballpoint") {
      const brush = this.settings.brushes[tool];
      const previewCanvas = preview.createEl("canvas", {
        cls: "infinite-board-brush-preview-canvas",
        attr: { width: "320", height: "64", "aria-label": t("brush.livePreviewAria") }
      });
      refreshPreview = () => drawLiveBrushPreview(previewCanvas, brush, darkCanvas);
      refreshPreview();
    } else {
      const previewSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      previewSvg.setAttribute("class", "infinite-board-brush-preview-svg");
      previewSvg.setAttribute("viewBox", "0 0 320 64");
      previewSvg.setAttribute("aria-hidden", "true");
      const previewStroke = document.createElementNS("http://www.w3.org/2000/svg", "path");
      previewStroke.setAttribute("class", `infinite-board-brush-preview-stroke is-${tool}`);
      previewStroke.setAttribute("d", "M 18 42 C 76 12, 126 14, 166 34 S 246 54, 302 20");
      previewStroke.style.stroke = colorConfig.color;
      previewStroke.style.color = colorConfig.color;
      const previewOpacity = tool === "laser" ? (this.settings.laser.opacity ?? 1) : this.settings.brushes[tool].opacity;
      previewStroke.style.opacity = String(previewOpacity);
      previewStroke.style.strokeWidth = `${Math.min(24, tool === "laser" ? this.settings.laser.size : this.settings.brushes[tool].size)}px`;
      previewSvg.appendChild(previewStroke);
      preview.appendChild(previewSvg);
      refreshPreview = () => {
        const config = activeColorConfig();
        if (config) {
          previewStroke.style.strokeWidth = `${Math.min(24, config.size)}px`;
          previewStroke.style.opacity = String(config.opacity ?? 1);
        }
      };
    }

    if (tool === "laser") {
      const laser = this.settings.laser;
      const laserCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addRange(t("brush.thickness"), 1, 16, 0.5, laser.size, (value) => `${value} px`, (value) => laser.size = value, laserCard);
      laserCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange(t("brush.holdSeconds"), 1, 10, 1, laser.holdMs / 1000, (value) => t("brush.secondsValue", { value }), (value) => laser.holdMs = value * 1000, laserCard);
      laserCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange(t("brush.glow"), 0, 24, 1, laser.glow, (value) => value === 0 ? t("common.off") : `${value} px`, (value) => laser.glow = value, laserCard);
      return;
    }

    const brush = this.settings.brushes[tool];
    this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: t("brush.favorites") });
    const presetCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
    const presetRow = presetCard.createDiv({ cls: "infinite-board-preset-row", attr: { role: "group", "aria-label": t("brush.favoritesAria") } });
    const shortKind: Record<BrushKind, string> = { ballpoint: t("tool.ballpointShort"), pen: t("tool.penShort"), highlighter: t("tool.highlighterShort") };
    for (const preset of this.settings.favoriteBrushes) {
      const chip = presetRow.createDiv({
        cls: "infinite-board-preset-chip",
        attr: { "data-preset-id": preset.id }
      });
      const applyBtn = chip.createEl("button", {
        cls: "infinite-board-preset-apply",
        attr: {
          type: "button",
          "aria-label": t("brush.presetAria", { kind: shortKind[preset.kind], size: preset.size, color: preset.color })
        }
      });
      const dot = applyBtn.createSpan({ cls: "infinite-board-preset-dot", attr: { "aria-hidden": "true" } });
      dot.style.setProperty("--preset-color", preset.color);
      applyBtn.createSpan({ cls: "infinite-board-preset-label", text: `${shortKind[preset.kind]} ${preset.size}` });
      const remove = chip.createEl("button", {
        cls: "infinite-board-preset-remove",
        attr: { type: "button", "aria-label": t("brush.presetRemoveAria"), title: t("common.remove") }
      });
      setIcon(remove, "x");
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.settings.favoriteBrushes = this.settings.favoriteBrushes.filter((item) => item.id !== preset.id);
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
      chip.addEventListener("click", (event) => {
        if ((event.target as Element | null)?.closest(".infinite-board-preset-remove")) return;
        this.actions.applyPreset(preset);
      }, { signal });
    }
    if (this.settings.favoriteBrushes.length < 6) {
      const addPreset = presetRow.createEl("button", {
        cls: "infinite-board-preset-add",
        text: t("brush.presetAdd"),
        attr: { type: "button", "aria-label": t("brush.presetAddAria") }
      });
      addPreset.addEventListener("click", () => {
        const id = `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        this.settings.favoriteBrushes = [...this.settings.favoriteBrushes, { id, ...deepClone(brush) }].slice(0, 6);
        this.actions.saveSettings();
        this.render(tool, colorOnlyRequested);
      }, { signal });
    }

    const maximumSize = tool === "highlighter" ? 64 : 16;
    this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: t("brush.params") });
    const paramCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
    addRange(t("brush.thickness"), 1, maximumSize, 0.5, brush.size, (value) => `${value} px`, (value) => brush.size = value, paramCard);
    paramCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    addRange(t("brush.alpha"), 10, 100, 1, Math.round(brush.opacity * 100), (value) => `${Math.round(value)}%`, (value) => brush.opacity = value / 100, paramCard);
    if (tool !== "highlighter") {
      const pressureValues: PressureMode[] = ["off", "soft", "standard", "strong"];
      const index = Math.max(0, pressureValues.indexOf(brush.pressure));
      paramCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
      addRange(t("brush.pressure"), 0, 3, 1, index, (value) => `${Math.round(value / 3 * 100)}%`, (value) => {
        brush.pressure = pressureValues[Math.max(0, Math.min(3, Math.round(value)))];
      }, paramCard);
      const currentEngine: InkEngine = brush.inkEngine === "classic" ? "classic" : "calligraphy";
      this.panel.createDiv({ cls: "infinite-board-freeform-section-label", text: t("brush.engineSection") });
      const engineCard = this.panel.createDiv({ cls: "infinite-board-freeform-card infinite-board-brush-card" });
      addNamedOptions<InkEngine>(
        t("brush.engineLabel"),
        ["calligraphy", "classic"],
        currentEngine,
        { calligraphy: t("brush.engineCalligraphy"), classic: t("brush.engineClassic") },
        (value) => { brush.inkEngine = value; },
        "data-ink-engine",
        engineCard
      );
      if (currentEngine === "calligraphy") {
        const defaultStab = tool === "pen" ? 0.38 : 0.48;
        const defaultTaper = tool === "pen" ? 0.65 : 0.15;
        engineCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        addRange(t("brush.stabilization"), 0, 100, 5, Math.round((brush.stabilization ?? defaultStab) * 100), (value) => `${Math.round(value)}%`, (value) => {
          brush.stabilization = value / 100;
        }, engineCard);
        engineCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
        addRange(t("brush.taper"), 0, 100, 5, Math.round((brush.taper ?? defaultTaper) * 100), (value) => `${Math.round(value)}%`, (value) => {
          brush.taper = value / 100;
        }, engineCard);
      }
    }
  }
}
