import { Platform } from "obsidian";
import { resolveDocument } from "../platform/dom-guards";
import { t } from "../i18n";
import { BoardShape, BoardText, Camera, ScreenPoint } from "../model/types";
import { adaptInkColorForCanvas, isLightColor } from "../rendering/dark-theme-colors";
import {
  clampEditorAndDoneToVisualViewport,
  clampEditorRectToVisualViewport,
  EditorParentRect,
  EditorVisualViewport
} from "./editor-viewport-geometry";

export type EditableTextElement = BoardText | BoardShape;
export { clampEditorAndDoneToVisualViewport, clampEditorRectToVisualViewport };
export type { EditorParentRect, EditorVisualViewport };

export interface RejectedTextDraft {
  elementId: string;
  elementType: "text" | "shape";
  text: string;
}

export interface TextEditorCallbacks {
  onCommit(elementId: string, nextText: string): boolean | void;
  onCancel(elementId: string): void;
  onRejectedDraft?(draft: RejectedTextDraft): void;
  onDraftInput?(): void;
  onChange?(): void;
}

/**
 * Ephemeral inline DOM editor mounted inside the host view contentEl
 * (never inside the iPad Pencil isolated iframe) for editing BoardText
 * or BoardShape labels with full IME composition safety and a touch-friendly Done pill.
 */
export class TextEditorOverlay {
  private wrapper: HTMLElement | null = null;
  private doneBtn: HTMLButtonElement | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private controller: AbortController | null = null;
  private activeElement: EditableTextElement | null = null;
  private anchorWorld: ScreenPoint | null = null;
  private lastCamera: Camera | null = null;
  private darkCanvas = false;
  private composing = false;
  private pendingCommitAfterComposition = false;
  private initialValue = "";
  private closed = false;
  private committing = false;
  private openedAt = 0;

  constructor(
    private readonly parent: HTMLElement,
    private readonly callbacks: TextEditorCallbacks
  ) {}

  isActive(): boolean {
    return this.activeElement !== null && this.wrapper !== null;
  }

  isComposing(): boolean {
    return this.composing;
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

  peekTypedDraft(): RejectedTextDraft | null {
    if (this.closed || !this.activeElement || !this.textarea) return null;
    return {
      elementId: this.activeElement.id,
      elementType: this.activeElement.type,
      text: this.textarea.value
    };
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

    // MIN3-01: mount Done button on parent (outside rotated wrapper) so it never rotates off-screen.
    const doneBtn = this.parent.createEl("button", {
      cls: "infinite-board-text-editor-done",
      text: t("editor.done"),
      attr: { type: "button", "aria-label": t("editor.doneAria"), title: t("editor.doneTitle") }
    });

    this.wrapper = wrapper;
    this.doneBtn = doneBtn;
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

    textarea.addEventListener("input", () => {
      this.autoSizeTextarea();
      this.callbacks.onDraftInput?.();
    }, { signal });
    textarea.addEventListener("compositionstart", () => { this.composing = true; }, { signal });
    textarea.addEventListener("compositionupdate", () => {
      this.callbacks.onDraftInput?.();
    }, { signal });
    textarea.addEventListener("compositionend", () => {
      this.composing = false;
      this.callbacks.onDraftInput?.();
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
      if (this.closed || this.committing) return;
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
    const onViewportChange = () => {
      if (!this.closed && this.lastCamera) {
        this.reposition(this.lastCamera, this.anchorWorld, this.darkCanvas);
      }
    };
    window.visualViewport?.addEventListener("resize", onViewportChange, { signal });
    window.visualViewport?.addEventListener("scroll", onViewportChange, { signal });
    this.callbacks.onChange?.();
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    window.setTimeout(() => {
      if (!this.closed && this.textarea === textarea && resolveDocument(textarea)?.activeElement !== textarea) {
        textarea.focus({ preventScroll: true });
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 0);
  }

  reposition(camera: Camera, anchorWorld: ScreenPoint | null = this.anchorWorld, darkCanvas = this.darkCanvas): void {
    const el = this.activeElement;
    const wrapper = this.wrapper;
    if (!el || !wrapper) return;
    this.lastCamera = { ...camera };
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
      const parentRect = this.parent.getBoundingClientRect();
      const doneRect = this.doneBtn?.getBoundingClientRect();
      const layout = clampEditorAndDoneToVisualViewport(
        sx,
        sy,
        w,
        h,
        el.rotation,
        parentRect,
        Platform.isMobile ? (window.visualViewport ?? null) : null,
        { width: doneRect && doneRect.width > 0 ? doneRect.width : 64, height: doneRect && doneRect.height > 0 ? doneRect.height : 28 }
      );
      wrapper.style.setProperty("--ib-editor-x", `${layout.x}px`);
      wrapper.style.setProperty("--ib-editor-y", `${layout.y}px`);
      wrapper.style.setProperty("--ib-editor-w", `${layout.w}px`);
      wrapper.style.setProperty("--ib-editor-h", `${layout.h}px`);
      wrapper.style.setProperty("--ib-editor-rot", `${el.rotation}deg`);
      wrapper.style.setProperty("--ib-editor-fs", `${Math.max(minFs, baseFs * camera.zoom)}px`);
      wrapper.style.setProperty("--ib-editor-color", darkCanvas ? "#f2f2f7" : "#1c1c1e");
      wrapper.style.setProperty("--ib-editor-bg", darkCanvas ? "rgba(44,44,48,0.98)" : "rgba(255,255,255,0.98)");
      this.doneBtn?.style.setProperty("--ib-done-x", `${layout.doneX}px`);
      this.doneBtn?.style.setProperty("--ib-done-y", `${layout.doneY}px`);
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

    const rotDeg = isLineLike ? 0 : el.rotation;
    const parentRect = this.parent.getBoundingClientRect();
    const doneRect = this.doneBtn?.getBoundingClientRect();
    const layout = clampEditorAndDoneToVisualViewport(
      cx - w / 2,
      cy - h / 2,
      w,
      h,
      rotDeg,
      parentRect,
      Platform.isMobile ? (window.visualViewport ?? null) : null,
      { width: doneRect && doneRect.width > 0 ? doneRect.width : 64, height: doneRect && doneRect.height > 0 ? doneRect.height : 28 }
    );

    wrapper.style.setProperty("--ib-editor-x", `${layout.x}px`);
    wrapper.style.setProperty("--ib-editor-y", `${layout.y}px`);
    wrapper.style.setProperty("--ib-editor-w", `${layout.w}px`);
    wrapper.style.setProperty("--ib-editor-h", `${layout.h}px`);
    wrapper.style.setProperty("--ib-editor-rot", `${rotDeg}deg`);
    wrapper.style.setProperty("--ib-editor-fs", `${fontSize}px`);
    wrapper.style.setProperty("--ib-editor-color", color);
    wrapper.style.setProperty("--ib-editor-bg", bg);
    this.doneBtn?.style.setProperty("--ib-done-x", `${layout.doneX}px`);
    this.doneBtn?.style.setProperty("--ib-done-y", `${layout.doneY}px`);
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

  commitAndClose(force = false): boolean {
    if (this.closed || this.committing || !this.activeElement || !this.textarea) return false;
    if (!force && this.composing) {
      this.pendingCommitAfterComposition = true;
      return false;
    }
    this.pendingCommitAfterComposition = false;
    const active = this.activeElement;
    const id = active.id;
    const textarea = this.textarea;
    const nextText = textarea.value;
    const hadChanges = this.hasUnsavedDraft();
    this.committing = true;
    let accepted: boolean | void;
    try {
      accepted = this.callbacks.onCommit(id, nextText);
    } finally {
      this.committing = false;
    }
    if (accepted === false) {
      if (hadChanges) {
        this.callbacks.onRejectedDraft?.({ elementId: id, elementType: active.type, text: nextText });
      }
      if (!force) return false;
      this.closed = true;
      if (resolveDocument(textarea)?.activeElement === textarea) {
        textarea.blur();
      }
      this.teardown(true);
      this.callbacks.onChange?.();
      return false;
    }
    this.closed = true;
    if (resolveDocument(textarea)?.activeElement === textarea) {
      textarea.blur();
    }
    this.teardown(true);
    this.callbacks.onChange?.();
    return true;
  }

  cancel(): void {
    if (this.closed || !this.activeElement) return;
    const id = this.activeElement.id;
    const textarea = this.textarea;
    this.closed = true;
    if (textarea && resolveDocument(textarea)?.activeElement === textarea) {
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
    this.lastCamera = null;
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
    if (this.doneBtn) {
      const doneBtn = this.doneBtn;
      this.doneBtn = null;
      if (deferIosRemoval && Platform.isIosApp) {
        doneBtn.classList.add("is-closing");
        window.requestAnimationFrame(() => doneBtn.remove());
      } else {
        doneBtn.remove();
      }
    }
  }
}
