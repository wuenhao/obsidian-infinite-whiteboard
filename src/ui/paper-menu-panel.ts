import { setIcon } from "obsidian";
import { t } from "../i18n";
import { PaperDensity, PaperPattern, PaperTone, PluginSettings } from "../model/types";
import {
  DARK_PAPER_TONES,
  isDarkPaper,
  isObsidianDarkTheme,
  LIGHT_PAPER_TONES,
  PAPER_DENSITIES,
  PAPER_DENSITY_ORDER,
  paperDensityLabel,
  PAPER_PATTERN_ORDER,
  paperPatternLabel,
  PAPER_TONES,
  paperToneLabel,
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
    this.container.setAttribute("aria-label", t("paper.title"));

    const obsidianDark = isObsidianDarkTheme();
    const effectiveToneKey = resolvePaperTone(this.settings.paper, obsidianDark);
    const activeTone = PAPER_TONES[effectiveToneKey] ?? PAPER_TONES.classic;
    const darkCanvas = isDarkPaper(this.settings.paper, obsidianDark);
    const followTheme = this.settings.paper.followObsidianTheme !== false;

    // Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: t("paper.title") });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": t("paper.closeAria"), title: t("common.close") }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // Group 1: Paper Pattern (4-column live-tinted preview thumbnails)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("paper.patternSection") });
    const patternCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });
    const patternGrid = patternCard.createDiv({
      cls: "infinite-board-paper-grid",
      attr: { role: "group", "aria-label": t("paper.patternSection") }
    });
    for (const pattern of PAPER_PATTERN_ORDER) {
      const selected = this.settings.paper.pattern === pattern;
      const label = paperPatternLabel(pattern);
      const card = patternGrid.createEl("button", {
        cls: `infinite-board-paper-card${selected ? " is-active" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": t("paper.patternAria", { label }),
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
      thumb.style.setProperty("--paper-preview-dot", activeTone.dot);
      thumb.style.setProperty("--paper-preview-step", `${thumbStep}px`);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }

    patternCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });
    const densityRow = patternCard.createDiv({
      cls: `infinite-board-density-row${this.settings.paper.pattern === "plain" ? " is-disabled" : ""}`,
      attr: { role: "group", "aria-label": t("paper.densityGroupAria") }
    });
    densityRow.createSpan({ cls: "infinite-board-density-label", text: t("paper.densityLabel") });
    const densityTrack = densityRow.createDiv({ cls: "infinite-board-density-track" });
    const currentDensity: PaperDensity = this.settings.paper.density ?? "standard";
    for (const density of PAPER_DENSITY_ORDER) {
      const label = paperDensityLabel(density);
      const selected = currentDensity === density;
      const chip = densityTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": t("paper.densityAria", { label }),
          "data-paper-density": density
        }
      });
      chip.disabled = this.settings.paper.pattern === "plain";
      chip.addEventListener("click", () => this.actions.setPaperDensity(density), { signal });
    }

    // Group 2: Wallpaper Color (Light row + Dark row)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("paper.colorSection") });
    const colorCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });

    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: t("paper.lightRow") });
    const lightRow = colorCard.createDiv({
      cls: "infinite-board-tone-row",
      attr: { role: "group", "aria-label": t("paper.lightRow") }
    });
    for (const tone of LIGHT_PAPER_TONES) {
      this.appendToneChip(lightRow, tone, effectiveToneKey === tone, signal);
    }

    colorCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });

    colorCard.createDiv({ cls: "infinite-board-paper-sublabel", text: t("paper.darkRow") });
    const darkRow = colorCard.createDiv({
      cls: "infinite-board-tone-row is-dark-row",
      attr: { role: "group", "aria-label": t("paper.darkRow") }
    });
    for (const tone of DARK_PAPER_TONES) {
      this.appendToneChip(darkRow, tone, effectiveToneKey === tone, signal);
    }

    // Group 3: Theme Sync Toggle
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("paper.syncSection") });
    const syncCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const toggle = syncCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${followTheme ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": followTheme ? "true" : "false",
        "aria-label": t("paper.followDark"),
        "data-paper-follow-theme": "true"
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(toggleIcon, "moon");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: t("paper.followDark") });
    const desc = followTheme
      ? (obsidianDark ? t("paper.followDescDarkOn") : t("paper.followDescLightOn"))
      : t("paper.followDescOff");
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
        text: t("paper.darkHint")
      });
    }
  }

  private appendToneChip(container: HTMLElement, tone: PaperTone, selected: boolean, signal: AbortSignal): void {
    const meta = PAPER_TONES[tone];
    const label = paperToneLabel(tone);
    const chip = container.createEl("button", {
      cls: `infinite-board-tone-chip${meta.isDark ? " is-dark-tone" : ""}${selected ? " is-active" : ""}`,
      attr: {
        type: "button",
        "aria-pressed": selected ? "true" : "false",
        "aria-label": t("paper.toneAria", { label }),
        "data-paper-tone": tone
      }
    });
    const dot = chip.createSpan({
      cls: `infinite-board-tone-dot${meta.isDark ? " is-dark" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    dot.style.setProperty("--tone-dot-bg", meta.bg);
    chip.createSpan({ text: label });
    chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
  }
}
