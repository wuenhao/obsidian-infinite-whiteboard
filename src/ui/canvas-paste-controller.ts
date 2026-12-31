import { Component, Notice, Platform, setIcon } from "obsidian";
import { t } from "../i18n";
import { ScreenPoint } from "../model/types";
import { extensionForImageMime } from "../assets/image-assets";
import { BoardSessionToken } from "../persistence/board-session";
import { isStylusPointer } from "../platform/stylus";
import { isDomNode } from "../platform/dom-guards";
import { pasteMenuPointFromClient, pasteMenuPosition, useSystemPasteTarget } from "./canvas-paste-position";

export interface CanvasPasteHost {
  getContentEl(): HTMLElement;
  getCanvas(): HTMLCanvasElement;
  getInputFrame(): HTMLIFrameElement | null;
  getUseIosTouchEvents(): boolean;
  isEditingAllowed(): boolean;
  isPenActive(): boolean;
  getTouchCount(): number;
  getCurrentSession(): BoardSessionToken | null;
  isCurrentSession(session: BoardSessionToken): boolean;
  importImages(files: File[], expectedSession?: BoardSessionToken): Promise<void>;
  traceInput(event: string, details: string): void;
  getTool?(): string;
  isDraggingSelection?(): boolean;
  hasHoldShapePreview?(): boolean;
  hasActiveMovedStroke?(): boolean;
  cancelStationaryStylusInputForPaste?(): void;
}

export class CanvasPasteController {
  menu!: HTMLElement;
  actions!: HTMLElement;
  target!: HTMLElement;
  proxy: HTMLElement | null = null;
  private proxyTimer = 0;
  private point: ScreenPoint = { x: 0, y: 0 };
  private longPress: { pointerId: number; clientX: number; clientY: number; timer: number; ready: boolean; isStylus: boolean } | null = null;
  private ignoreContextMenuUntil = 0;

  constructor(private readonly host: CanvasPasteHost) {}

  build(uiEvents: Component): void {
    const contentEl = this.host.getContentEl();
    this.menu = contentEl.createDiv({ cls: "infinite-board-canvas-paste-menu", attr: { "aria-label": t("paste.aria") } });
    this.menu.hidden = true;
    this.actions = this.menu.createDiv({ cls: "infinite-board-canvas-paste-actions", attr: { role: "group", "aria-label": t("paste.groupAria") } });
    const paste = this.actions.createEl("button", {
      cls: "infinite-board-canvas-paste-action",
      attr: { type: "button" }
    });
    setIcon(paste.createSpan({ cls: "infinite-board-canvas-paste-icon" }), "clipboard-paste");
    paste.createSpan({ cls: "infinite-board-canvas-paste-label", text: t("paste.action") });
    this.target = this.actions.createDiv({
      cls: "infinite-board-canvas-paste-target",
      attr: { contenteditable: "true", role: "textbox", "aria-label": t("paste.targetAria"), "data-placeholder": t("paste.action"), tabindex: "0", inputmode: "none" }
    });
    this.target.hidden = true;
    const cancel = this.actions.createEl("button", {
      cls: "infinite-board-canvas-paste-dismiss",
      attr: { type: "button", "aria-label": t("paste.closeAria"), title: t("common.close") }
    });
    setIcon(cancel, "x");
    uiEvents.registerDomEvent(this.target, "paste", (event) => void this.onPaste(event));
    uiEvents.registerDomEvent(this.target, "input", () => {
      if (this.target.textContent) this.target.setText("");
    });
    uiEvents.registerDomEvent(this.target, "click", () => {
      if (useSystemPasteTarget(Platform.isIosApp, Platform.isTablet)) this.requestSystemPasteFromToolbarGesture();
    });
    uiEvents.registerDomEvent(this.menu, "touchstart", (event) => event.stopPropagation(), { passive: true });
    uiEvents.registerDomEvent(paste, "click", () => {
      if (useSystemPasteTarget(Platform.isIosApp, Platform.isTablet)) {
        this.requestSystemPasteFromToolbarGesture();
        return;
      }
      this.hide();
      void this.importFromClipboard();
    });
    uiEvents.registerDomEvent(cancel, "click", () => this.hide());
    uiEvents.registerDomEvent(contentEl, "pointerdown", (event) => {
      if (!this.menu.hidden && isDomNode(event.target) && !this.menu.contains(event.target)) this.hide();
    });
  }

  beginLongPress(event: PointerEvent): void {
    const stylus = isStylusPointer(event);
    const directSystemPaste = useSystemPasteTarget(Platform.isIosApp, Platform.isTablet);
    if (stylus) {
      this.cancelLongPress();
      if (!directSystemPaste || this.host.isPenActive()) return;
      const tool = this.host.getTool?.() ?? "pen";
      if (tool === "eraser" || tool === "laser") return;
    } else {
      if (event.pointerType !== "touch" || this.host.isPenActive()) return;
      if (directSystemPaste && this.host.getTouchCount() > 0) {
        this.cancelLongPress();
        return;
      }
    }
    this.cancelLongPress();
    const timer = window.setTimeout(() => {
      const press = this.longPress;
      if (!press || press.timer !== timer) return;
      if (!this.host.isEditingAllowed()) {
        this.cancelLongPress();
        return;
      }
      if (press.isStylus) {
        if (
          this.host.isDraggingSelection?.()
          || this.host.hasHoldShapePreview?.()
          || this.host.hasActiveMovedStroke?.()
        ) {
          this.cancelLongPress(event.pointerId);
          return;
        }
        this.longPress = null;
        this.host.cancelStationaryStylusInputForPaste?.();
        this.showMenu(press.clientX, press.clientY);
        return;
      }
      if (directSystemPaste) {
        if (this.host.getTouchCount() > 1) {
          this.cancelLongPress(event.pointerId);
          return;
        }
        press.ready = true;
        return;
      }
      this.longPress = null;
      this.showMenu(event.clientX, event.clientY);
    }, 560);
    this.longPress = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, timer, ready: false, isStylus: stylus };
  }

  updateLongPress(event: PointerEvent): void {
    const press = this.longPress;
    if (!press || press.pointerId !== event.pointerId) return;
    if (press.isStylus && (this.host.isDraggingSelection?.() || this.host.hasHoldShapePreview?.() || this.host.hasActiveMovedStroke?.())) {
      this.cancelLongPress(event.pointerId);
      return;
    }
    const threshold = press.isStylus ? 8 : 10;
    if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > threshold) this.cancelLongPress(event.pointerId);
  }

  updateLongPressPoint(clientX: number, clientY: number): void {
    const press = this.longPress;
    if (!press || !press.isStylus) return;
    if (this.host.isDraggingSelection?.() || this.host.hasHoldShapePreview?.() || this.host.hasActiveMovedStroke?.()) {
      this.cancelLongPress();
      return;
    }
    if (Math.hypot(clientX - press.clientX, clientY - press.clientY) > 8) {
      this.cancelLongPress();
    }
  }

  cancelLongPress(pointerId?: number): void {
    const press = this.longPress;
    if (!press || (pointerId !== undefined && press.pointerId !== pointerId)) return;
    window.clearTimeout(press.timer);
    this.longPress = null;
  }

  finishLongPress(event: PointerEvent): void {
    const press = this.longPress;
    if (!press || press.pointerId !== event.pointerId) return;
    if (press.isStylus) {
      this.cancelLongPress(event.pointerId);
      return;
    }
    const requestSystemPaste = press.ready && useSystemPasteTarget(Platform.isIosApp, Platform.isTablet);
    this.cancelLongPress(event.pointerId);
    if (!requestSystemPaste) return;
    this.requestSystemPaste(press.clientX, press.clientY);
  }

  requestSystemPaste(clientX: number, clientY: number): void {
    this.point = this.pastePointFromClient(clientX, clientY);
    this.ignoreContextMenuUntil = performance.now() + 750;
    const canvas = this.host.getCanvas();
    const doc = canvas.ownerDocument;
    this.releaseProxy();
    const proxy = doc.createElement("div");
    proxy.contentEditable = "true";
    proxy.setAttribute("inputmode", "none");
    const left = Math.max(0, Math.min(canvas.clientWidth - 44, clientX - 22));
    const top = Math.max(0, Math.min(canvas.clientHeight - 44, clientY - 22));
    proxy.className = "infinite-board-paste-proxy";
    proxy.style.setProperty("--infinite-board-paste-left", `${left}px`);
    proxy.style.setProperty("--infinite-board-paste-top", `${top}px`);
    doc.body.appendChild(proxy);
    this.proxy = proxy;
    let pasteReceived = false;
    proxy.addEventListener("paste", (event) => {
      pasteReceived = true;
      void this.onPaste(event);
    });
    proxy.focus({ preventScroll: true });
    let accepted = false;
    try {
      accepted = doc.execCommand("paste");
    } catch (error) {
      this.host.traceInput("paste-command-error", error instanceof Error ? error.name : "unknown");
    }
    this.host.traceInput("paste-command", accepted ? "accepted" : "rejected");
    if (!accepted && !pasteReceived) {
      this.releaseProxy();
      this.showNativeTarget();
      return;
    }
    if (this.proxy === proxy) this.proxyTimer = window.setTimeout(() => {
      if (this.proxy === proxy) this.host.traceInput("paste-command-timeout", "no-paste-event-after-15s");
      this.releaseProxy();
    }, 15000);
  }

  releaseProxy(): void {
    window.clearTimeout(this.proxyTimer);
    this.proxyTimer = 0;
    this.proxy?.remove();
    this.proxy = null;
  }

  pastePointFromClient(clientX: number, clientY: number): ScreenPoint {
    const rect = this.host.getContentEl().getBoundingClientRect();
    const frame = this.host.getInputFrame()?.getBoundingClientRect();
    return pasteMenuPointFromClient(
      { x: clientX, y: clientY }, { x: rect.left, y: rect.top },
      frame ? { x: frame.left, y: frame.top } : undefined
    );
  }

  showMenu(clientX: number, clientY: number): void {
    this.showMenuAt(this.pastePointFromClient(clientX, clientY));
  }

  showMenuAt(point: ScreenPoint): void {
    this.point = point;
    this.actions.hidden = false;
    this.actions.querySelector(".infinite-board-canvas-paste-action")?.removeAttribute("hidden");
    this.target.hidden = true;
    this.menu.hidden = false;
    this.position();
  }

  position(): void {
    const contentEl = this.host.getContentEl();
    const position = pasteMenuPosition(
      this.point,
      { width: this.menu.offsetWidth, height: this.menu.offsetHeight },
      { width: contentEl.clientWidth, height: contentEl.clientHeight }
    );
    this.menu.style.left = `${position.x}px`;
    this.menu.style.top = `${position.y}px`;
  }

  handleContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (!this.host.isEditingAllowed()) return;
    if (this.longPress?.isStylus) {
      const press = this.longPress;
      if (this.host.isDraggingSelection?.() || this.host.hasHoldShapePreview?.() || this.host.hasActiveMovedStroke?.()) {
        this.cancelLongPress(press.pointerId);
        return;
      }
      this.cancelLongPress(press.pointerId);
      this.host.cancelStationaryStylusInputForPaste?.();
      this.requestSystemPaste(press.clientX, press.clientY);
      return;
    }
    if ((event as PointerEvent).pointerType === "pen" || this.host.isPenActive()) return;
    if (useSystemPasteTarget(Platform.isIosApp, Platform.isTablet)) {
      const press = this.longPress;
      if (press) {
        if (this.host.getTouchCount() > 1) {
          this.cancelLongPress(press.pointerId);
          return;
        }
        this.cancelLongPress(press.pointerId);
        this.requestSystemPaste(press.clientX, press.clientY);
        return;
      }
      if (performance.now() < this.ignoreContextMenuUntil) return;
    }
    this.cancelLongPress();
    if (Platform.isIosApp && !this.menu.hidden) return;
    this.showMenu(event.clientX, event.clientY);
  }

  refreshLabels(): void {
    this.menu?.setAttribute("aria-label", t("paste.aria"));
    this.actions?.setAttribute("aria-label", t("paste.groupAria"));
    const label = this.menu?.querySelector(".infinite-board-canvas-paste-label");
    if (label) label.textContent = t("paste.action");
    this.target?.setAttribute("aria-label", t("paste.targetAria"));
    this.target?.setAttribute("data-placeholder", t("paste.action"));
    const cancel = this.menu?.querySelector(".infinite-board-canvas-paste-dismiss");
    if (cancel) {
      cancel.setAttribute("aria-label", t("paste.closeAria"));
      cancel.setAttribute("title", t("common.close"));
    }
  }

  hide(): void {
    if (this.menu) this.menu.hidden = true;
  }

  requestSystemPasteFromToolbarGesture(): void {
    this.showNativeTarget();
    this.target.focus({ preventScroll: true });
    let accepted = false;
    try {
      accepted = this.host.getContentEl().ownerDocument.execCommand("paste");
    } catch (error) {
      this.host.traceInput("paste-command-error", error instanceof Error ? error.name : "unknown");
    }
    this.host.traceInput("paste-command", `toolbar-click-${accepted ? "accepted" : "rejected"}`);
  }

  showNativeTarget(): void {
    this.actions.hidden = false;
    this.actions.querySelector(".infinite-board-canvas-paste-action")?.setAttribute("hidden", "");
    this.target.hidden = false;
    this.menu.hidden = false;
    this.position();
    if (!this.host.getUseIosTouchEvents()) this.target.focus({ preventScroll: true });
  }

  async importFromClipboard(): Promise<void> {
    if (!this.host.isEditingAllowed()) return;
    const session = this.host.getCurrentSession();
    if (!session) return;
    const clipboard = navigator.clipboard as Clipboard & { read?: () => Promise<ClipboardItem[]> };
    if (!clipboard?.read) {
      this.showNativeTarget();
      return;
    }
    try {
      const items = await clipboard.read();
      if (!this.host.isCurrentSession(session) || !this.host.isEditingAllowed()) return;
      const files: File[] = [];
      for (const item of items) {
        for (const type of item.types.filter((value) => value.startsWith("image/"))) {
          const blob = await item.getType(type);
          if (!this.host.isCurrentSession(session) || !this.host.isEditingAllowed()) return;
          files.push(new File([blob], `clipboard-${Date.now()}.${extensionForImageMime(type)}`, { type }));
        }
      }
      if (!this.host.isCurrentSession(session) || !this.host.isEditingAllowed()) return;
      if (!files.length) {
        new Notice(t("paste.emptyClipboard"), 3500);
        return;
      }
      await this.host.importImages(files, session);
    } catch (error) {
      if (!this.host.isCurrentSession(session)) return;
      this.host.traceInput("clipboard-read-denied", error instanceof Error ? error.name : "unknown");
      this.showNativeTarget();
    }
  }

  async onPaste(event: ClipboardEvent): Promise<void> {
    if (!this.host.isEditingAllowed()) { event.preventDefault(); return; }
    const session = this.host.getCurrentSession();
    const pastedIntoToolbar = event.target === this.target;
    if (pastedIntoToolbar) {
      event.preventDefault();
      this.hide();
      this.target.blur();
    }
    const data = event.clipboardData;
    const candidates = [
      ...Array.from(data?.files ?? []),
      ...Array.from(data?.items ?? []).map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file): file is File => file !== null)
    ];
    const unique = new Map<string, File>();
    for (const file of candidates) {
      if (file.type.startsWith("image/")) unique.set(`${file.name}:${file.size}:${file.type}`, file);
    }
    const files = [...unique.values()];
    if (event.target === this.proxy) this.host.traceInput("paste-event", `images=${files.length}`);
    if (!files.length) {
      if (pastedIntoToolbar || event.target === this.proxy) {
        event.preventDefault();
        new Notice(t("paste.noPasteImage"), 3500);
      }
      if (event.target === this.proxy) this.releaseProxy();
      return;
    }
    event.preventDefault();
    if (event.target === this.proxy) this.releaseProxy();
    await this.host.importImages(files, session ?? undefined);
    this.hide();
  }
}
