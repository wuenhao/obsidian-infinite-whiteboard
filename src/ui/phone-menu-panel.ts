import { setIcon } from "obsidian";
import { t } from "../i18n";
import { PaperPattern, PaperTone, PluginSettings } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import {
  DARK_PAPER_TONES,
  isObsidianDarkTheme,
  LIGHT_PAPER_TONES,
  PAPER_PATTERN_ORDER,
  paperPatternLabel,
  PAPER_TONES,
  paperToneLabel,
  resolvePaperTone
} from "../rendering/paper-background";

export interface PhoneMenuPanelActions {
  close(): void;
  setPaperTone(tone: PaperTone): void;
  setPaperPattern(pattern: PaperPattern): void;
  toggleFollowObsidianTheme(): void;
  openExport(): void;
  copyFeedbackEmail(): void;
}

/**
 * Minimal single-screen reader menu built specifically for phones.
 * No desktop settings, no submenus, no scrolling.
 */
export class PhoneMenuPanel {
  private listenerController: AbortController | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly settings: PluginSettings,
    private readonly actions: PhoneMenuPanelActions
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

    const obsidianDark = isObsidianDarkTheme();
    const activeToneKey = resolvePaperTone(this.settings.paper, obsidianDark);
    const followTheme = this.settings.paper.followObsidianTheme !== false;

    // Header
    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: t("phone.menuTitle") });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": t("boardMenu.closeAria"), title: t("common.close") }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // Card 1: Reading Paper (inline tone dots + pattern chips + system theme toggle)
    this.container.createDiv({ cls: "infinite-board-freeform-section-label", text: t("phone.bgSection") });
    const bgCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-phone-bg-card" });

    const toneRow = bgCard.createDiv({
      cls: "infinite-board-phone-tone-row",
      attr: { role: "group", "aria-label": t("paper.colorSection") }
    });
    const allTones: PaperTone[] = [...LIGHT_PAPER_TONES, ...DARK_PAPER_TONES];
    for (const tone of allTones) {
      const meta = PAPER_TONES[tone];
      const selected = activeToneKey === tone;
      const chip = toneRow.createEl("button", {
        cls: `infinite-board-phone-tone-dot${selected ? " is-active" : ""}${meta.isDark ? " is-dark" : ""}`,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": paperToneLabel(tone),
          title: paperToneLabel(tone),
          "data-paper-tone": tone
        }
      });
      const fill = chip.createSpan({ cls: "infinite-board-phone-tone-fill" });
      fill.style.backgroundColor = meta.bg;
      chip.addEventListener("click", () => this.actions.setPaperTone(tone), { signal });
    }

    bgCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });

    const patternRow = bgCard.createDiv({
      cls: "infinite-board-phone-pattern-row",
      attr: { role: "group", "aria-label": t("paper.patternSection") }
    });
    const patternTrack = patternRow.createDiv({ cls: "infinite-board-density-track" });
    for (const pattern of PAPER_PATTERN_ORDER) {
      const selected = this.settings.paper.pattern === pattern;
      const label = paperPatternLabel(pattern);
      const chip = patternTrack.createEl("button", {
        cls: `infinite-board-density-chip${selected ? " is-active" : ""}`,
        text: label,
        attr: {
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          "aria-label": t("paper.patternAria", { label }),
          "data-paper-pattern": pattern
        }
      });
      chip.addEventListener("click", () => this.actions.setPaperPattern(pattern), { signal });
    }

    bgCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });

    const syncRow = bgCard.createEl("button", {
      cls: `infinite-board-freeform-row infinite-board-freeform-switch-row${followTheme ? " is-active" : ""}`,
      attr: {
        type: "button",
        role: "switch",
        "aria-checked": followTheme ? "true" : "false",
        "aria-label": t("paper.followDark")
      }
    });
    const syncIcon = syncRow.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(syncIcon, "moon");
    syncRow.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("paper.followDark") });
    const iosSwitch = syncRow.createSpan({
      cls: `infinite-board-ios-switch${followTheme ? " is-on" : ""}`,
      attr: { "aria-hidden": "true" }
    });
    iosSwitch.createSpan({ cls: "infinite-board-ios-switch-thumb" });
    syncRow.addEventListener("click", () => this.actions.toggleFollowObsidianTheme(), { signal });

    // Card 2: Export & Feedback
    const actionCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-phone-action-card" });
    const exportBtn = actionCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": t("boardMenu.export"), "data-action": "export" }
    });
    const exportIcon = exportBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(exportIcon, "download");
    exportBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("boardMenu.export") });
    const exportChevron = exportBtn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
    setIcon(exportChevron, "chevron-right");
    exportBtn.addEventListener("click", () => this.actions.openExport(), { signal });

    actionCard.createDiv({ cls: "infinite-board-freeform-inset-sep", attr: { role: "separator" } });

    const feedbackBtn = actionCard.createEl("button", {
      cls: "infinite-board-freeform-row",
      attr: { type: "button", "aria-label": t("boardMenu.feedbackAria", { email: FEEDBACK_EMAIL }) }
    });
    const mailIcon = feedbackBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
    setIcon(mailIcon, "mail");
    feedbackBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("boardMenu.feedback") });
    feedbackBtn.createSpan({ cls: "infinite-board-freeform-value", text: FEEDBACK_EMAIL });
    feedbackBtn.addEventListener("click", () => this.actions.copyFeedbackEmail(), { signal });
  }
}
