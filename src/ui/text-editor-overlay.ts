import { BoardShape, BoardText, Camera } from "../model/types";

export type EditableTextElement = BoardText | BoardShape;

export interface TextEditorCallbacks {
  onCommit(elementId: string, nextText: string): void;
  onCancel(elementId: string): void;
  onChange?(): void;
}

/**
 * Ephemeral inline DOM editor mounted inside the host view contentEl
 * (never inside the iPad Pencil isolated iframe) for editing BoardText
 * or BoardShape labels with full IME composition safety.
 */
export class TextEditorOverlay {
  private wrapper: HTMLElement | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private controller: AbortController | null = null;
  private activeElement: EditableTextElement | null = null;
  private composing = false;
  private closed = false;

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

  open(element: EditableTextElement, camera: Camera): void {
    if (this.activeElement && this.activeElement.id !== element.id) {
      this.commitAndClose();
    } else if (this.activeElement?.id === element.id) {
      this.reposition(camera);
      this.textarea?.focus();
      return;
    }

    this.closed = false;
    this.composing = false;
    this.activeElement = element;
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;

    const wrapper = this.parent.createDiv({
      cls: `infinite-board-text-editor${element.type === "text" && element.variant === "sticky" ? " is-sticky" : element.type === "shape" ? " is-shape-label" : ""}`,
      attr: { role: "dialog", "aria-label": element.type === "text" ? "编辑文字" : "编辑图形标签" }
    });
    const textarea = wrapper.createEl("textarea", {
      cls: "infinite-board-text-editor-input",
      attr: {
        placeholder: element.type === "text" ? "输入文字…（Cmd/Ctrl+Enter 完成）" : "输入图形标签…",
        spellcheck: "false",
        "aria-label": element.type === "text" ? "文本内容" : "图形标签"
      }
    });
    textarea.value = element.type === "text" ? element.text : (element.label ?? "");

    this.wrapper = wrapper;
    this.textarea = textarea;
    this.reposition(camera);

    wrapper.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    wrapper.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    wrapper.addEventListener("dblclick", (event) => event.stopPropagation(), { signal });

    textarea.addEventListener("compositionstart", () => { this.composing = true; }, { signal });
    textarea.addEventListener("compositionend", () => { this.composing = false; }, { signal });
    textarea.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (this.composing || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.commitAndClose();
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey || (element.type === "shape" && !event.shiftKey))) {
        event.preventDefault();
        this.commitAndClose();
      }
    }, { signal });
    textarea.addEventListener("blur", () => {
      if (this.closed || this.composing) return;
      this.commitAndClose();
    }, { signal });

    this.callbacks.onChange?.();
    window.setTimeout(() => {
      if (!this.closed && this.textarea === textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 0);
  }

  reposition(camera: Camera): void {
    const el = this.activeElement;
    const wrapper = this.wrapper;
    if (!el || !wrapper) return;
    const isLineLike = el.type === "shape" && (el.kind === "line" || el.kind === "arrow");
    const cx = camera.x + (el.x + el.width / 2) * camera.zoom;
    const cy = camera.y + (el.y + el.height / 2) * camera.zoom;
    const w = isLineLike ? Math.max(140, Math.min(260, el.width * camera.zoom)) : Math.max(64, el.width * camera.zoom);
    const h = isLineLike ? 40 : Math.max(40, el.height * camera.zoom);
    const fontSize = el.type === "text" ? Math.max(10, Math.min(96, el.fontSize * camera.zoom)) : Math.max(12, 14 * camera.zoom);
    const color = el.type === "text" ? el.color : "#1c1c1e";
    const bg = el.type === "text"
      ? (el.variant === "sticky" ? (el.backgroundColor ?? "#fff3a3") : (el.backgroundColor ?? "rgba(255,255,255,0.92)"))
      : "rgba(255,255,255,0.95)";

    wrapper.style.setProperty("--ib-editor-x", `${cx - w / 2}px`);
    wrapper.style.setProperty("--ib-editor-y", `${cy - h / 2}px`);
    wrapper.style.setProperty("--ib-editor-w", `${w}px`);
    wrapper.style.setProperty("--ib-editor-h", `${h}px`);
    wrapper.style.setProperty("--ib-editor-rot", `${isLineLike ? 0 : el.rotation}deg`);
    wrapper.style.setProperty("--ib-editor-fs", `${fontSize}px`);
    wrapper.style.setProperty("--ib-editor-color", color);
    wrapper.style.setProperty("--ib-editor-bg", bg);
  }

  commitAndClose(): void {
    if (this.closed || !this.activeElement || !this.textarea) return;
    const id = this.activeElement.id;
    const nextText = this.textarea.value;
    this.teardown();
    this.callbacks.onCommit(id, nextText);
    this.callbacks.onChange?.();
  }

  cancel(): void {
    if (this.closed || !this.activeElement) return;
    const id = this.activeElement.id;
    this.teardown();
    this.callbacks.onCancel(id);
    this.callbacks.onChange?.();
  }

  dispose(): void {
    this.teardown();
  }

  private teardown(): void {
    this.closed = true;
    this.composing = false;
    this.activeElement = null;
    this.controller?.abort();
    this.controller = null;
    this.textarea = null;
    if (this.wrapper) {
      this.wrapper.remove();
      this.wrapper = null;
    }
  }
}
