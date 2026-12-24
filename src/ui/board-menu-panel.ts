import { setIcon } from "obsidian";
import { PaperPattern, PaperTone, PluginSettings } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import { PAPER_PATTERNS, PAPER_PATTERN_ORDER, PAPER_TONES } from "../rendering/paper-background";

export interface BoardMenuPanelActions {
  close(): void;
  setPaperPattern(pattern: PaperPattern): void;
  setPaperTone(tone: PaperTone): void;
  toggleHoldToShape(): void;
  openExport(): void;
  openHealth(): void;
  createBackup(): void;
  openWelcomeGuide(): void;
  copyFeedbackEmail(): void;
}

const TONE_ORDER: readonly PaperTone[] = ["classic", "warm", "pure"];

/**
 * Apple Freeform-inspired grouped-inset popover for board and paper controls.
 * Uses semantic Freeform light/dark tokens, explicit button resets to block
 * Obsidian app.css button shadows, and native-feeling iOS switch / chevron rows.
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

    this.container.addEventListener("pointerdown", event => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", event => event.stopPropagation(), { signal, passive: true });

    this.container.empty();

    // Popover Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "画板与纸张" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "关闭画板与纸张菜单", title: "关闭" }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // Group 1: Paper Background (Pattern + Tone)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "纸张背景" });
    const paperCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-paper-card" });

    const activeTone = PAPER_TONES[this.settings.paper.tone] ?? PAPER_TONES.classic;
    const patternGrid = paperCard.createDiv({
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
        cls: `infinite-board-paper-thumb is-${pattern}`,
        attr: { "aria-hidden": "true" }
      });
      thumb.style.setProperty("--paper-preview-bg", activeTone.bg);
      thumb.style.setProperty("--paper-preview-line", activeTone.line);
      card.createSpan({ cls: "infinite-board-paper-label", text: label });
      card.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }

    paperCard.createDiv({ cls: "infinite-board-freeform-divider", attr: { role: "separator" } });

    const toneRow = paperCard.createDiv({
      cls: "infinite-board-tone-row",
      attr: { role: "group", "aria-label": "纸张底色" }
    });
    for (const tone of TONE_ORDER) {
      const meta = PAPER_TONES[tone];
      const selected = this.settings.paper.tone === tone;
      const chip = toneRow.createEl("button", {
        cls: `infinite-board-tone-chip${selected ? " is-active" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": `纸张底色：${meta.label}`,
          "data-paper-tone": tone
        }
      });
      const dot = chip.createSpan({ cls: "infinite-board-tone-dot", attr: { "aria-hidden": "true" } });
      dot.style.setProperty("--tone-dot-bg", meta.bg);
      chip.createSpan({ text: meta.label });
      chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
    }

    // Group 2: Writing Assistance (iOS Switch)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "书写辅助" });
    const assistCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const shapeOn = this.settings.holdToShape;
    const toggle = assistCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${shapeOn ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": shapeOn ? "true" : "false",
        "aria-label": "停顿自动拉直"
      }
    });
    const toggleIcon = toggle.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(toggleIcon, "sparkles");
    const toggleCopy = toggle.createSpan({ cls: "infinite-board-freeform-copy" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-title", text: "停顿自动拉直" });
    toggleCopy.createSpan({ cls: "infinite-board-freeform-row-desc", text: "画线、圆或矩形停顿自动规整" });
    const iosSwitch = toggle.createSpan({
      cls: `infinite-board-ios-switch${shapeOn ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    toggle.addEventListener("click", () => this.actions.toggleHoldToShape(), { signal });

    // Group 3: Board Tools (Grouped Inset Rows with Leading Icons & Trailing Chevrons)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "画板工具" });
    const toolsCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const items: Array<{ icon: string; label: string; action: () => void }> = [
      { icon: "download", label: "导出画板（PNG / PDF）", action: () => this.actions.openExport() },
      { icon: "image", label: "画板健康与附件管理", action: () => this.actions.openHealth() },
      { icon: "archive", label: "完整备份当前画板", action: () => this.actions.createBackup() },
      { icon: "help-circle", label: "手写使用指南", action: () => this.actions.openWelcomeGuide() }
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

    // Group 4: Feedback & Support
    const feedbackCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-freeform-feedback-card" });
    const footer = feedbackCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": `复制反馈邮箱 ${FEEDBACK_EMAIL}` }
    });
    const mailIcon = footer.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(mailIcon, "mail");
    footer.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: "意见反馈" });
    footer.createSpan({ cls: "infinite-board-freeform-value", text: FEEDBACK_EMAIL });
    footer.addEventListener("click", () => this.actions.copyFeedbackEmail(), { signal });
  }
}
