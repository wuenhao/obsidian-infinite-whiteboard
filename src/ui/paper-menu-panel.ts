import { setIcon } from "obsidian";
import { PaperDensity, PaperPattern, PaperTone, PluginSettings } from "../model/types";
import {
  DARK_PAPER_TONES,
  isDarkPaper,
  isObsidianDarkTheme,
  LIGHT_PAPER_TONES,
  PAPER_DENSITIES,
  PAPER_DENSITY_ORDER,
  PAPER_PATTERNS,
  PAPER_PATTERN_ORDER,
  PAPER_TONES,
  resolvePaperTone
} from "../rendering/paper-background";

export interface PaperMenuPanelActions {
  close(): void;
  setPaperPattern(pattern: PaperPattern): void;
  setPaperDensity(density: PaperDensity): void;
  setPaperTone(tone: PaperTone): void;
  toggleFollowObsidianTheme(): void;
}

/**
 * Dedicated Apple Freeform-inspired popover for paper pattern, light/dark
 * wallpaper color, and automatic Obsidian dark-theme synchronization.
 */
export class PaperMenuPanel {
  private listenerController: AbortController | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly settings: PluginSettings,
    private readonly actions: PaperMenuPanelActions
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

    const obsidianDark = isObsidianDarkTheme();
    const effectiveToneKey = resolvePaperTone(this.settings.paper, obsidianDark);
    const activeTone = PAPER_TONES[effectiveToneKey] ?? PAPER_TONES.classic;
    const darkCanvas = isDarkPaper(this.settings.paper, obsidianDark);
    const followTheme = this.settings.paper.followObsidianTheme !== false;

    // Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "纸张与背景" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "关闭纸张与背景菜单", title: "关闭" }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // Group 1: Paper Pattern (4-column live-tinted preview thumbnails)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "纸张纹路" });
    const patternCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });
    const patternGrid = patternCard.createDiv({
      cls: "infinite-board-paper-grid",
      attr: { role: "group", "aria-label": "纸张纹路" }
    });
    for (const pattern of PAPER_PATTERN_ORDER) {
      const selected = this.settings.paper.pattern === pattern;
      const label = PAPER_PATTERNS[pattern];
      const card = patternGrid.createEl("button", {
        cls: `infinite-board-paper-card${selected ? " is-active" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `纸张纹路：${label}`,
          "data-paper-pattern": pattern
        }
      });
      const thumb = card.createSpan({
        cls: `infinite-board-paper-thumb is-${pattern}${activeTone.isDark ? " is-dark" : ""}`,
        attr: { "aria-hidden": "true" }
      });
      const activeDensityKey: PaperDensity = this.settings.paper.density ?? "standard";
      const thumbStep = (PAPER_DENSITIES[activeDensityKey] ?? PAPER_DENSITIES.standard).thumbSize;
      thumb.style.setProperty("--paper-preview-bg", activeTone.bg);
      thumb.style.setProperty("--paper-preview-line", activeTone.line);
      thumb.style.setProperty("--paper-preview-step", `${thumbStep}px`);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }

    patternCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    const densityRow = patternCard.createDiv({
      cls: `infinite-board-density-row${this.settings.paper.pattern === "plain" ? " is-disabled" : ""}`,
      attr: { role: "group", "aria-label": "线条间距" }
    });
    densityRow.createSpan({ cls: "infinite-board-density-label", text: "间距" });
    const densityTrack = densityRow.createDiv({ cls: "infinite-board-density-track" });
    const currentDensity: PaperDensity = this.settings.paper.density ?? "standard";
    for (const density of PAPER_DENSITY_ORDER) {
      const meta = PAPER_DENSITIES[density];
      const selected = currentDensity === density;
      const chip = densityTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: meta.label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `线条间距：${meta.label}`,
          "data-paper-density": density
        }
      });
      chip.disabled = this.settings.paper.pattern === "plain";
      chip.addEventListener("click", () => this.actions.setPaperDensity(density), { signal });
    }

    // Group 2: Wallpaper Color (Light row + Dark row)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "壁纸颜色" });
    const colorCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });

    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: "浅色纸张" });
    const lightRow = colorCard.createDiv({
      cls: "infinite-board-tone-row",
      attr: { role: "group", "aria-label": "浅色纸张" }
    });
    for (const tone of LIGHT_PAPER_TONES) {
      this.appendToneChip(lightRow, tone, effectiveToneKey === tone, signal);
    }

    colorCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });

    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: "深色壁纸" });
    const darkRow = colorCard.createDiv({
      cls: "infinite-board-tone-row is-dark-row",
      attr: { role: "group", "aria-label": "深色壁纸" }
    });
    for (const tone of DARK_PAPER_TONES) {
      this.appendToneChip(darkRow, tone, effectiveToneKey === tone, signal);
    }

    // Group 3: Theme Sync Toggle
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "外观联动" });
    const syncCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const toggle = syncCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${followTheme ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": followTheme ? "true" : "false",
        "aria-label": "跟随 Obsidian 深色外观",
        "data-paper-follow-theme": "true"
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(toggleIcon, "moon");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: "跟随 Obsidian 深色外观" });
    const desc = followTheme
      ? (obsidianDark ? "当前已随深色主题自动切换" : "深色主题下自动切换深色壁纸")
      : "已锁定为手动选择的壁纸";
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-desc", text: desc });
    const iosSwitch = toggle.createSpan({
      cls: `infinite-board-ios-switch${followTheme ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    toggle.addEventListener("click", () => this.actions.toggleFollowObsidianTheme(), { signal });

    if (darkCanvas) {
      this.container.createDiv({
        cls: "infinite-board-paper-hint",
        text: "深色壁纸下自动反色显示黑色笔迹与文字，不改动原笔记文件。"
      });
    }
  }

  private appendToneChip(container: HTMLElement, tone: PaperTone, selected: boolean, signal: AbortSignal): void {
    const meta = PAPER_TONES[tone];
    const chip = container.createEl("button", {
      cls: `infinite-board-tone-chip${meta.isDark ? " is-dark-tone" : ""}${selected ? " is-active" : ""}`,
      attr: {
        type: "button",
        "aria-pressed": selected ? "true" : "false",
        "aria-label": `壁纸颜色：${meta.label}`,
        "data-paper-tone": tone
      }
    });
    const dot = chip.createSpan({
      cls: `infinite-board-tone-dot${meta.isDark ? " is-dark" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    dot.style.setProperty("--tone-dot-bg", meta.bg);
    chip.createSpan({ text: meta.label });
    chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
  }
}
