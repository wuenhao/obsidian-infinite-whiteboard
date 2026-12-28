import { setIcon } from "obsidian";
import { MessageKey, t } from "../i18n";
import { Tool } from "../model/types";
import { isNearBlackNeutral } from "../rendering/dark-theme-colors";

export const PHONE_QUICK_COLORS = ["#1c1c1e", "#ff3b30", "#007aff", "#ffcc00"] as const;
const PHONE_COLOR_LABEL_KEYS: Record<string, MessageKey> = {
  "#1c1c1e": "phone.colorBlack",
  "#ff3b30": "phone.colorRed",
  "#007aff": "phone.colorBlue",
  "#ffcc00": "phone.colorYellow"
};
export type PhoneAnnotateTool = "pen" | "highlighter" | "eraser";

export interface PhoneAnnotateBarActions {
  selectTool(tool: PhoneAnnotateTool): void;
  selectColor(color: string): void;
  close(): void;
}

/**
 * Minimal 46px single-row quick-markup pill for phones.
 * 3 tools (pen / highlighter / eraser) + 4 high-contrast colors + Close (×).
 */
export class PhoneAnnotateBar {
  private listenerController: AbortController | null = null;
  private toolButtons = new Map<PhoneAnnotateTool, HTMLButtonElement>();
  private swatchButtons = new Map<string, HTMLButtonElement>();
  private closeButton: HTMLButtonElement | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: PhoneAnnotateBarActions
  ) {}

  render(): void {
    this.dispose();
    const controller = new AbortController();
    this.listenerController = controller;
    const signal = controller.signal;

    this.container.empty();
    this.container.setAttribute("role", "toolbar");
    this.container.setAttribute("aria-label", t("phone.annotateBarAria"));
    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });

    this.toolButtons.clear();
    this.swatchButtons.clear();

    const tools: Array<{ tool: PhoneAnnotateTool; icon: string; label: string }> = [
      { tool: "pen", icon: "pen-tool", label: t("tool.pen") },
      { tool: "highlighter", icon: "highlighter", label: t("tool.highlighter") },
      { tool: "eraser", icon: "eraser", label: t("tool.eraser") }
    ];
    for (const item of tools) {
      const btn = this.container.createEl("button", {
        cls: "infinite-board-phone-tool",
        attr: {
          type: "button",
          "data-phone-tool": item.tool,
          "aria-label": item.label,
          "aria-pressed": "false",
          title: item.label
        }
      });
      setIcon(btn, item.icon);
      btn.addEventListener("click", () => this.actions.selectTool(item.tool), { signal });
      this.toolButtons.set(item.tool, btn);
    }

    this.container.createSpan({
      cls: "infinite-board-phone-bar-sep",
      attr: { role: "separator", "aria-hidden": "true" }
    });

    for (const color of PHONE_QUICK_COLORS) {
      const labelKey = PHONE_COLOR_LABEL_KEYS[color];
      const label = labelKey ? t(labelKey) : color;
      const btn = this.container.createEl("button", {
        cls: "infinite-board-phone-swatch",
        attr: {
          type: "button",
          "data-phone-color": color,
          "aria-label": label,
          "aria-pressed": "false",
          title: label
        }
      });
      const dot = btn.createSpan({ cls: "infinite-board-phone-swatch-dot" });
      dot.style.backgroundColor = color;
      btn.addEventListener("click", () => this.actions.selectColor(color), { signal });
      this.swatchButtons.set(color.toLowerCase(), btn);
    }

    this.container.createSpan({
      cls: "infinite-board-phone-bar-sep",
      attr: { role: "separator", "aria-hidden": "true" }
    });

    const closeBtn = this.container.createEl("button", {
      cls: "infinite-board-phone-tool infinite-board-phone-close",
      attr: {
        type: "button",
        "data-phone-action": "close",
        "aria-label": t("phone.closeAnnotate"),
        title: t("phone.closeAnnotate")
      }
    });
    setIcon(closeBtn, "x");
    closeBtn.addEventListener("click", () => this.actions.close(), { signal });
    this.closeButton = closeBtn;
  }

  sync(tool: Tool, activeColor: string | null, darkCanvas: boolean): void {
    for (const [key, btn] of this.toolButtons) {
      const active = key === tool;
      btn.toggleClass("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    const colorEnabled = tool === "pen" || tool === "highlighter";
    const normalized = activeColor?.toLowerCase() ?? null;
    for (const [color, btn] of this.swatchButtons) {
      const active = colorEnabled && normalized === color;
      btn.toggleClass("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.disabled = !colorEnabled;
      if (darkCanvas && isNearBlackNeutral(color)) {
        btn.setAttribute("data-adaptive-ink", "true");
      } else {
        btn.removeAttribute("data-adaptive-ink");
      }
    }
  }

  refreshLabels(): void {
    this.container.setAttribute("aria-label", t("phone.annotateBarAria"));
    const labels: Record<PhoneAnnotateTool, string> = {
      pen: t("tool.pen"),
      highlighter: t("tool.highlighter"),
      eraser: t("tool.eraser")
    };
    for (const [key, btn] of this.toolButtons) {
      btn.setAttribute("aria-label", labels[key]);
      btn.setAttribute("title", labels[key]);
    }
    for (const [color, btn] of this.swatchButtons) {
      const labelKey = PHONE_COLOR_LABEL_KEYS[color];
      if (!labelKey) continue;
      const label = t(labelKey);
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    }
    if (this.closeButton) {
      this.closeButton.setAttribute("aria-label", t("phone.closeAnnotate"));
      this.closeButton.setAttribute("title", t("phone.closeAnnotate"));
    }
  }

  dispose(): void {
    this.listenerController?.abort();
    this.listenerController = null;
  }
}
