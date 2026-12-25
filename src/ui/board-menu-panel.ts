import { setIcon } from "obsidian";
import { PluginSettings } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";

export interface BoardMenuPanelActions {
  close(): void;
  toggleHoldToShape(): void;
  createNewBoard(): void;
  openExport(): void;
  openHealth(): void;
  createBackup(): void;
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

    // Popover Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: "画板设置" });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": "关闭画板设置菜单", title: "关闭" }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // Group 1: Writing Assistance (iOS Switch)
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

    // Group 2: Board Tools (Grouped Inset Rows with Leading Icons & Trailing Chevrons)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: "画板工具" });
    const toolsCard = this.container.createDiv({ cls: "infinite-board-freeform-card" });
    const items: Array<{ icon: string; label: string; action: () => void }> = [
      { icon: "file-plus-2", label: "新建无限画布", action: () => this.actions.createNewBoard() },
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

    // Group 3: Feedback & Support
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
