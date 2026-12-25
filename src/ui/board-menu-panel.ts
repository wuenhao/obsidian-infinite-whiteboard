import { setIcon } from "obsidian";
import { t } from "../i18n";
import { LanguageSetting, PluginSettings, UiScale } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";

export interface BoardMenuPanelActions {
  close(): void;
  openPaper?: () => void;
  toggleHoldToShape(): void;
  setUiScale(scale: UiScale): void;
  setLanguage(language: LanguageSetting): void;
  createNewBoard(): void;
  openExport(): void;
  openHealth(): void;
  createBackup(): void;
  openDiagnostics(): void;
  openWelcomeGuide(): void;
  copyFeedbackEmail(): void;
}

/**
 * Apple Freeform-inspired grouped-inset popover for board settings and tools.
 * Paper pattern, wallpaper colors, and theme sync live in `PaperMenuPanel`.
 */
export class BoardMenuPanel {
  private listenerController: AbortController | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly settings: PluginSettings,
    private readonly actions: BoardMenuPanelActions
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
    this.container.setAttribute("aria-label", t("boardMenu.title"));

    // Popover Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: t("boardMenu.title") });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": t("boardMenu.closeAria"), title: t("common.close") }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    if (this.actions.openPaper) {
      const openPaper = this.actions.openPaper;
      const paperCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-phone-paper-card" });
      const paperBtn = paperCard.createEl("button", {
        cls: "infinite-board-freeform-row",
        attr: { type: "button", "aria-label": t("header.paper"), "data-action": "open-paper" }
      });
      const paperIcon = paperBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
      setIcon(paperIcon, "sticky-note");
      paperBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("header.paper") });
      const paperChevron = paperBtn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      setIcon(paperChevron, "chevron-right");
      paperBtn.addEventListener("click", () => openPaper(), { signal });
    }

    // Group 1: Writing Assistance (iOS Switch)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("boardMenu.assistSection") });
    const assistCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const shapeOn = this.settings.holdToShape;
    const toggle = assistCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${shapeOn ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": shapeOn ? "true" : "false",
        "aria-label": t("boardMenu.holdToShape")
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(toggleIcon, "sparkles");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: t("boardMenu.holdToShape") });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-desc", text: t("boardMenu.holdToShapeDesc") });
    const iosSwitch = toggle.createSpan({
      cls: `infinite-board-ios-switch${shapeOn ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    toggle.addEventListener("click", () => this.actions.toggleHoldToShape(), { signal });

    // Group 2: Display (Toolbar Size + Language)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("boardMenu.displaySection") });
    const displayCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const scaleRow = displayCard.createDiv({
      cls: "infinite-board-freeform-scale-row",
      attr: { role: "group", "aria-label": t("boardMenu.uiScale") }
    });
    scaleRow.createSpan({ cls: "infinite-board-density-label", text: t("boardMenu.uiScale") });
    const scaleTrack = scaleRow.createDiv({ cls: "infinite-board-density-track" });
    const activeScale: UiScale = this.settings.uiScale ?? "auto";
    for (const [scale, label] of [
      ["auto", t("boardMenu.scaleAuto")],
      ["compact", t("boardMenu.scaleCompact")],
      ["standard", t("boardMenu.scaleStandard")]
    ] as const) {
      const selected = activeScale === scale;
      const chip = scaleTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": t("boardMenu.uiScaleAria", { label }),
          "data-ui-scale": scale
        }
      });
      chip.addEventListener("click", () => this.actions.setUiScale(scale), { signal });
    }

    displayCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });
    const langRow = displayCard.createDiv({
      cls: "infinite-board-freeform-scale-row",
      attr: { role: "group", "aria-label": t("boardMenu.language") }
    });
    langRow.createSpan({ cls: "infinite-board-density-label", text: t("boardMenu.language") });
    const langTrack = langRow.createDiv({ cls: "infinite-board-density-track" });
    const activeLang: LanguageSetting = this.settings.language ?? "auto";
    for (const [lang, label] of [
      ["auto", t("boardMenu.langAuto")],
      ["zh", t("boardMenu.langZh")],
      ["en", t("boardMenu.langEn")]
    ] as const) {
      const selected = activeLang === lang;
      const chip = langTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": t("boardMenu.languageAria", { label }),
          "data-language": lang
        }
      });
      chip.addEventListener("click", () => this.actions.setLanguage(lang), { signal });
    }

    // Group 3: Board Tools (Grouped Inset Rows with Leading Icons & Trailing Chevrons)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("boardMenu.toolsSection") });
    const toolsCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const items: Array<{ icon: string; label: string; action: () => void }> = [
      { icon: "file-plus-2", label: t("boardMenu.newBoard"), action: () => this.actions.createNewBoard() },
      { icon: "download", label: t("boardMenu.export"), action: () => this.actions.openExport() },
      { icon: "image", label: t("boardMenu.health"), action: () => this.actions.openHealth() },
      { icon: "archive", label: t("boardMenu.backup"), action: () => this.actions.createBackup() },
      { icon: "help-circle", label: t("boardMenu.guide"), action: () => this.actions.openWelcomeGuide() }
    ];
    items.forEach((item, index) => {
      if (index > 0) toolsCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });
      const button = toolsCard.createEl("button", {
        cls: "infinite-board-freeform-row",
        attr: { type: "button", "aria-label": item.label }
      });
      const iconEl = button.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
      setIcon(iconEl, item.icon);
      button.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: item.label });
      const chevron = button.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      setIcon(chevron, "chevron-right");
      button.addEventListener("click", item.action, { signal });
    });

    // Group 4: Diagnostics & Feedback
    const feedbackCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-feedback-card" });
    const diagBtn = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": t("boardMenu.diagnosticsAria"), "data-action": "open-diagnostics" }
    });
    const diagIcon = diagBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(diagIcon, "activity");
    diagBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("boardMenu.diagnostics") });
    const diagChevron = diagBtn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
    setIcon(diagChevron, "chevron-right");
    diagBtn.addEventListener("click", () => this.actions.openDiagnostics(), { signal });

    feedbackCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });
    const footer = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": t("boardMenu.feedbackAria", { email: FEEDBACK_EMAIL }) }
    });
    const mailIcon = footer.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(mailIcon, "mail");
    footer.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("boardMenu.feedback") });
    footer.createSpan({ cls: "infinite-board-freeform-value", text: FEEDBACK_EMAIL });
    footer.addEventListener("click", () => this.actions.copyFeedbackEmail(), { signal });
  }
}
