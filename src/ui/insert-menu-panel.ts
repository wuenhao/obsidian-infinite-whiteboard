import { setIcon } from "obsidian";
import { t } from "../i18n";
import { TextVariant } from "../model/types";

export interface InsertMenuPanelActions {
  close(): void;
  insertText(variant: TextVariant): void;
  insertNoteCard(): void;
  insertImage(): void;
  openShapes?: () => void;
}

/**
 * Apple Freeform-inspired 2×2 Bento insert popover for sticky notes, text
 * boxes, Obsidian linked note cards and images. Shapes and connectors live in
 * the dedicated dockable shape palette bar.
 */
export class InsertMenuPanel {
  private listenerController: AbortController | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: InsertMenuPanelActions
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
    this.container.setAttribute("aria-label", t("insert.title"));

    const header = this.container.createDiv({ cls: "infinite-board-freeform-header" });
    header.createSpan({ cls: "infinite-board-freeform-title", text: t("insert.title") });
    const close = header.createEl("button", {
      cls: "infinite-board-panel-close infinite-board-freeform-close",
      attr: { type: "button", "aria-label": t("insert.closeAria"), title: t("common.close") }
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.actions.close(), { signal });

    // 2×2 Visual Bento Grid
    const bento = this.container.createDiv({ cls: "infinite-board-insert-bento", attr: { role: "group", "aria-label": t("insert.groupAria") } });

    const stickyBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-sticky",
      attr: { type: "button", "aria-label": t("insert.stickyAria"), "data-insert": "sticky" }
    });
    const stickyArt = stickyBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniSticky = stickyArt.createSpan({ cls: "infinite-board-mini-sticky" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line" });
    miniSticky.createSpan({ cls: "infinite-board-mini-line is-med" });
    stickyBtn.createSpan({ cls: "infinite-board-bento-label", text: t("insert.sticky") });
    stickyBtn.addEventListener("click", () => this.actions.insertText("sticky"), { signal });

    const textBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-text",
      attr: { type: "button", "aria-label": t("insert.textAria"), "data-insert": "text" }
    });
    const textArt = textBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    textArt.createSpan({ cls: "infinite-board-mini-aa", text: "Aa" });
    textBtn.createSpan({ cls: "infinite-board-bento-label", text: t("insert.text") });
    textBtn.addEventListener("click", () => this.actions.insertText("text"), { signal });

    const noteBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-note",
      attr: { type: "button", "aria-label": t("insert.noteAria"), "data-insert": "note" }
    });
    const noteArt = noteBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniCard = noteArt.createSpan({ cls: "infinite-board-mini-note" });
    const miniHeader = miniCard.createSpan({ cls: "infinite-board-mini-note-head" });
    miniHeader.createSpan({ cls: "infinite-board-mini-note-dot" });
    miniHeader.createSpan({ cls: "infinite-board-mini-line is-short" });
    miniCard.createSpan({ cls: "infinite-board-mini-line" });
    noteBtn.createSpan({ cls: "infinite-board-bento-label", text: t("insert.note") });
    noteBtn.addEventListener("click", () => this.actions.insertNoteCard(), { signal });

    const imgBtn = bento.createEl("button", {
      cls: "infinite-board-bento-tile is-image",
      attr: { type: "button", "aria-label": t("insert.imageAria"), "data-insert": "image" }
    });
    const imgArt = imgBtn.createSpan({ cls: "infinite-board-bento-art", attr: { "aria-hidden": "true" } });
    const miniPhoto = imgArt.createSpan({ cls: "infinite-board-mini-photo" });
    setIcon(miniPhoto, "image-plus");
    imgBtn.createSpan({ cls: "infinite-board-bento-label", text: t("insert.image") });
    imgBtn.addEventListener("click", () => this.actions.insertImage(), { signal });

    if (this.actions.openShapes) {
      const openShapes = this.actions.openShapes;
      const shapesCard = this.container.createDiv({ cls: "infinite-board-freeform-card infinite-board-insert-shapes-card" });
      const shapesBtn = shapesCard.createEl("button", {
        cls: "infinite-board-freeform-row",
        attr: { type: "button", "aria-label": t("shapes.barAria"), "data-insert": "shapes" }
      });
      const shapesIcon = shapesBtn.createSpan({ cls: "infinite-board-freeform-icon", attr: { "aria-hidden": "true" } });
      setIcon(shapesIcon, "shapes");
      shapesBtn.createSpan({ cls: "infinite-board-freeform-row-title infinite-board-freeform-grow", text: t("shapes.barAria") });
      const shapesChevron = shapesBtn.createSpan({ cls: "infinite-board-freeform-chevron", attr: { "aria-hidden": "true" } });
      setIcon(shapesChevron, "chevron-right");
      shapesBtn.addEventListener("click", () => openShapes(), { signal });
    }
  }
}
