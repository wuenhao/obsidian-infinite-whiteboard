import { Platform } from "obsidian";
import { t } from "../i18n";
import { BoardShape, BoardText, Camera, ScreenPoint } from "../model/types";
import { adaptInkColorForCanvas, isLightColor } from "../rendering/dark-theme-colors";

export type EditableTextElement = BoardText | BoardShape;

export interface TextEditorCallbacks {
  onCommit(elementId: string, nextText: string): void;
  onCancel(elementId: string): void;
  onChange?(): void;
}

/**
 * Ephemeral inline DOM editor mounted inside the host view contentEl
 * (never inside the iPad Pencil isolated iframe) for editing BoardText
 * or BoardShape labels with full IME composition safety and a touch-friendly Done pill.
 */
export class TextEditorOverlay {
  private wrapper: HTMLElement | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private controller: AbortController | null = null;
  private activeElement: EditableTextElement | null = null;
  private anchorWorld: ScreenPoint | null = null;
  private darkCanvas = false;
  private composing = false;
  private pendingCommitAfterComposition = false;
  private initialValue = "";
  private closed = false;
  private openedAt = 0;

  constructor(
    private readonly parent: HTMLElement,
    private readonly callbacks: TextEditorCallbacks
  ) {}

  isActive(): boolean {
    return this.activeElement !== null && this.wrapper !== null;
  }

  activeElementId(): string | null {
    return this.activeElement?.id ?? null;
  }

  hasUnsavedDraft(): boolean {
    if (this.closed || !this.activeElement || !this.textarea) return false;
    if (this.activeElement.type === "shape") {
      return (this.textarea.value.trim() || "") !== (this.initialValue.trim() || "");
    }
    return this.textarea.value !== this.initialValue;
  }

  peekDraft(): { id: string; text: string } | null {
    if (this.closed || !this.activeElement || !this.textarea) return null;
    return { id: this.activeElement.id, text: this.textarea.value };
  }

  open(element: EditableTextElement, camera: Camera, anchorWorld: ScreenPoint | null = null, darkCanvas = false): void {
    if (this.activeElement && this.activeElement.id !== element.id) {
      this.commitAndClose(true);
    } else if (this.activeElement?.id === element.id) {
      this.anchorWorld = anchorWorld;
      this.darkCanvas = darkCanvas;
      this.reposition(camera, anchorWorld, darkCanvas);
      this.textarea?.focus();
      return;
    }

    this.closed = false;
    this.composing = false;
    this.pendingCommitAfterComposition = false;
    this.openedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.activeElement = element;
    this.anchorWorld = anchorWorld;
    this.darkCanvas = darkCanvas;
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;

    const isContainer = element.type === "shape" && element.kind === "container";
    const isLineLike = element.type === "shape" && (element.kind === "line" || element.kind === "arrow");
    const kindCls = element.type === "text" && element.variant === "sticky"
      ? " is-sticky"
      : isContainer
        ? " is-container-title"
        : isLineLike
          ? " is-line-label"
          : element.type === "shape"
            ? " is-shape-label"
            : "";
    const wrapper = this.parent.createDiv({
      cls: `infinite-board-text-editor${kindCls}`,
      attr: { role: "dialog", "aria-label": element.type === "text" ? t("editor.ariaText") : t("editor.ariaShape") }
    });
    const textarea = wrapper.createEl("textarea", {
      cls: "infinite-board-text-editor-input",
      attr: {
        placeholder: element.type === "text" ? (element.variant === "sticky" ? t("editor.placeholderSticky") : t("editor.placeholderText")) : t("editor.placeholderShape"),
        spellcheck: "false",
        "aria-label": element.type === "text" ? t("editor.fieldText") : t("editor.fieldShape")
      }
    });
    this.initialValue = element.type === "text" ? element.text : (element.label ?? "");
    textarea.value = this.initialValue;

    const doneBtn = wrapper.createEl("button", {
      cls: "infinite-board-text-editor-done",
      text: t("editor.done"),
      attr: { type: "button", "aria-label": t("editor.doneAria"), title: t("editor.doneTitle") }
    });

    this.wrapper = wrapper;
    this.textarea = textarea;
    this.reposition(camera);

    wrapper.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      if (event.target !== textarea && event.target !== doneBtn) {
        event.preventDefault();
        textarea.focus({ preventScroll: true });
      }
    }, { signal });
    wrapper.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    wrapper.addEventListener("dblclick", (event) => event.stopPropagation(), { signal });
    doneBtn.addEventListener("pointerdown", (event) => event.preventDefault(), { signal });
    doneBtn.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    doneBtn.addEventListener("click", () => this.commitAndClose(false), { signal });

    textarea.addEventListener("input", () => this.autoSizeTextarea(), { signal });
    textarea.addEventListener("compositionstart", () => { this.composing = true; }, { signal });
    textarea.addEventListener("compositionend", () => {
      this.composing = false;
      if (this.pendingCommitAfterComposition && !this.closed) {
        this.pendingCommitAfterComposition = false;
        this.commitAndClose(true);
      }
    }, { signal });
    textarea.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (this.composing || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.commitAndClose(false);
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey || (element.type === "shape" && !event.shiftKey))) {
        event.preventDefault();
        this.commitAndClose(false);
      }
    }, { signal });
    textarea.addEventListener("blur", () => {
      if (this.closed) return;
      if (this.composing) {
        this.pendingCommitAfterComposition = true;
        return;
      }
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - this.openedAt < 180) {
        window.requestAnimationFrame(() => {
          if (!this.closed && this.textarea === textarea) {
            textarea.focus({ preventScroll: true });
          }
        });
        return;
      }
      this.commitAndClose(false);
    }, { signal });

    this.autoSizeTextarea();
    this.callbacks.onChange?.();
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    window.setTimeout(() => {
      if (!this.closed && this.textarea === textarea && document.activeElement !== textarea) {
        textarea.focus({ preventScroll: true });
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 0);
  }

  reposition(camera: Camera, anchorWorld: ScreenPoint | null = this.anchorWorld, darkCanvas = this.darkCanvas): void {
    const el = this.activeElement;
    const wrapper = this.wrapper;
    if (!el || !wrapper) return;
    this.darkCanvas = darkCanvas;
    const isContainer = el.type === "shape" && el.kind === "container";
    const isLineLike = el.type === "shape" && (el.kind === "line" || el.kind === "arrow");
    const isCylinder = el.type === "shape" && el.kind === "cylinder";
    const isTouch = Boolean(Platform.isMobile || Platform.isTablet);
    const minFs = isTouch ? 16 : 12;

    if (isContainer) {
      const baseFs = el.labelFontSize ?? 13;
      const w = Math.max(150, Math.min(280, el.width * camera.zoom - 24));
      const h = Math.max(32, Math.round(baseFs * camera.zoom * 1.75));
      const sx = camera.x + (el.x + 12) * camera.zoom;
      const sy = camera.y + (el.y + 12) * camera.zoom;
      wrapper.style.setProperty("--ib-editor-x", `${sx}px`);
      wrapper.style.setProperty("--ib-editor-y", `${sy}px`);
      wrapper.style.setProperty("--ib-editor-w", `${w}px`);
      wrapper.style.setProperty("--ib-editor-h", `${h}px`);
      wrapper.style.setProperty("--ib-editor-rot", `${el.rotation}deg`);
      wrapper.style.setProperty("--ib-editor-fs", `${Math.max(minFs, baseFs * camera.zoom)}px`);
      wrapper.style.setProperty("--ib-editor-color", darkCanvas ? "#f2f2f7" : "#1c1c1e");
      wrapper.style.setProperty("--ib-editor-bg", darkCanvas ? "rgba(44,44,48,0.98)" : "rgba(255,255,255,0.98)");
      this.autoSizeTextarea();
      return;
    }

    const baseFs = el.type === "text" ? el.fontSize : (el.labelFontSize ?? 14);
    const worldCx = anchorWorld ? anchorWorld.x : el.x + el.width / 2;
    const cylinderOffset = isCylinder ? Math.max(6, Math.min(el.height * 0.15, el.width * 0.16)) : 0;
    const worldCy = (anchorWorld ? anchorWorld.y : el.y + el.height / 2) + cylinderOffset;
    const cx = camera.x + worldCx * camera.zoom;
    const cy = camera.y + worldCy * camera.zoom;
    const w = isLineLike ? Math.max(160, Math.min(300, el.width * camera.zoom)) : Math.max(110, el.width * camera.zoom);
    const h = isLineLike
      ? Math.max(34, Math.round(baseFs * camera.zoom * 1.75))
      : Math.max(48, el.height * camera.zoom - (isCylinder ? cylinderOffset * camera.zoom : 0));
    const fontSize = Math.max(minFs, Math.min(96, baseFs * camera.zoom));
    const color = el.type === "text"
      ? (el.variant === "sticky"
        ? el.color
        : el.backgroundColor
          ? (isLightColor(el.backgroundColor) ? el.color : adaptInkColorForCanvas(el.color, true))
          : adaptInkColorForCanvas(el.color, darkCanvas))
      : isLineLike
        ? (darkCanvas ? "#f2f2f7" : "#1c1c1e")
        : (el.fillColor && isLightColor(el.fillColor) ? "#1c1c1e" : (darkCanvas ? "#f2f2f7" : "#1c1c1e"));
    const bg = el.type === "text"
      ? (el.variant === "sticky"
        ? (el.backgroundColor ?? "#fff3a3")
        : (el.backgroundColor ?? (darkCanvas ? "rgba(34,34,38,0.96)" : "rgba(255,255,255,0.96)")))
      : isLineLike
        ? (darkCanvas ? "rgba(44,44,48,0.98)" : "rgba(255,255,255,0.98)")
        : "transparent";

    wrapper.style.setProperty("--ib-editor-x", `${cx - w / 2}px`);
    wrapper.style.setProperty("--ib-editor-y", `${cy - h / 2}px`);
    wrapper.style.setProperty("--ib-editor-w", `${w}px`);
    wrapper.style.setProperty("--ib-editor-h", `${h}px`);
    wrapper.style.setProperty("--ib-editor-rot", `${isLineLike ? 0 : el.rotation}deg`);
    wrapper.style.setProperty("--ib-editor-fs", `${fontSize}px`);
    wrapper.style.setProperty("--ib-editor-color", color);
    wrapper.style.setProperty("--ib-editor-bg", bg);
    this.autoSizeTextarea();
  }

  private autoSizeTextarea(): void {
    const el = this.activeElement;
    const textarea = this.textarea;
    if (!el || !textarea) return;
    if (el.type === "shape" && el.kind !== "container" && el.kind !== "line" && el.kind !== "arrow") {
      textarea.rows = Math.max(1, Math.min(6, (textarea.value.match(/\n/g)?.length ?? 0) + 1));
    }
  }

  commitAndClose(force = false): void {
    if (this.closed || !this.activeElement || !this.textarea) return;
    if (!force && this.composing) {
      this.pendingCommitAfterComposition = true;
      return;
    }
    this.pendingCommitAfterComposition = false;
    const id = this.activeElement.id;
    const textarea = this.textarea;
    this.closed = true;
    if (document.activeElement === textarea) {
      textarea.blur();
    }
    const nextText = textarea.value;
    this.teardown(true);
    this.callbacks.onCommit(id, nextText);
    this.callbacks.onChange?.();
  }

  cancel(): void {
    if (this.closed || !this.activeElement) return;
    const id = this.activeElement.id;
    const textarea = this.textarea;
    this.closed = true;
    if (textarea && document.activeElement === textarea) {
      textarea.blur();
    }
    this.teardown(true);
    this.callbacks.onCancel(id);
    this.callbacks.onChange?.();
  }

  dispose(): void {
    this.teardown(false);
  }

  private teardown(deferIosRemoval = false): void {
    this.closed = true;
    this.composing = false;
    this.pendingCommitAfterComposition = false;
    this.initialValue = "";
    this.activeElement = null;
    this.anchorWorld = null;
    this.controller?.abort();
    this.controller = null;
    this.textarea = null;
    if (this.wrapper) {
      const wrapper = this.wrapper;
      this.wrapper = null;
      if (deferIosRemoval && Platform.isIosApp) {
        wrapper.classList.add("is-closing");
        window.requestAnimationFrame(() => wrapper.remove());
      } else {
        wrapper.remove();
      }
    }
  }
}
