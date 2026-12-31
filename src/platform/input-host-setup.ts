import { App, Component, normalizePath } from "obsidian";
import { isHtmlButton } from "./dom-guards";
import { t } from "../i18n";
import { Tool } from "../model/types";
import { isStylusOnlyTouchList, shouldStartStylusTouchFallback } from "./stylus";
import { InputToolMetrics } from "./input-tool-metrics";
import { formatTouchDetails, formatTraceTarget } from "../ui/diagnostics-panel";

export interface InputHostSetupCallbacks {
  readonly app: App;
  readonly pluginId: string;
  readonly contentEl: HTMLElement;
  readonly uiEvents: Component;
  readonly useIosTouchEvents: boolean;
  readonly inputToolMetrics: InputToolMetrics;
  getCanvas(): HTMLCanvasElement;
  getPasteProxy(): HTMLElement | null;
  getTool(): Tool;
  isEditingAllowed(): boolean;
  isTextEditing(): boolean;
  commitTextEditor(clearSelection?: boolean): void;
  onViewportGeometryChanged(): void;
  usesCanvasPointerInput(): boolean;
  isCanvasInputEvent(event: Event): boolean;
  pointInsideView(clientX: number, clientY: number): boolean;
  hasDrawingPointer(): boolean;
  getActiveInputSource(): "pointer" | "touch" | null;
  recordInputDocumentScroll(): void;
  recordHostDocumentScroll(): void;
  recordHostDocumentPenStart(): void;
  recordScribbleTouchCancel(): void;
  recordStylusTouchFallbackStart(): void;
  pointerDetails(event: PointerEvent): string;
  traceInput(event: string, details: string): void;
  onPointerDown(event: PointerEvent): void;
  onPointerMove(event: PointerEvent): void;
  onPointerUp(event: PointerEvent, kind?: string): void;
  onTouchStart(event: TouchEvent, allowPointerFallback?: boolean): void;
  onTouchMove(event: TouchEvent, allowPointerFallback?: boolean): void;
  onTouchEnd(event: TouchEvent, kind: string, allowPointerFallback?: boolean): void;
  onStylusTouchMove?(clientX: number, clientY: number): void;
  onStylusTouchEnd?(): void;
  onInputSettled?: () => void;
  onInputFrameCreated(frame: HTMLIFrameElement): void;
}

export function createIsolatedDrawingCanvas(
  app: App,
  contentEl: HTMLElement,
  pluginId: string,
  useIosTouchEvents: boolean,
  onInputFrameCreated: (frame: HTMLIFrameElement) => void
): HTMLCanvasElement {
  if (!useIosTouchEvents) {
    return contentEl.createEl("canvas", {
      cls: "infinite-board-canvas",
      attr: { tabindex: "0", "aria-label": t("common.board") }
    });
  }

  const frame = contentEl.createEl("iframe", {
    cls: "infinite-board-input-frame",
    attr: { title: t("canvas.inputLayer"), tabindex: "-1" }
  });
  const frameDocument = frame.contentDocument;
  if (!frameDocument) throw new Error("iPad input document is unavailable");

  const stylesheetPath = normalizePath(`${app.vault.configDir}/plugins/${pluginId}/styles.css`);
  const inputMarkup = new DOMParser().parseFromString(
    [
      "<!doctype html>",
      '<html class="infinite-board-input-document">',
      "<head>",
      '<link rel="stylesheet" data-infinite-board-stylesheet>',
      "</head>",
      '<body class="infinite-board-input-body">',
      '<canvas class="infinite-board-canvas"></canvas>',
      "</body>",
      "</html>"
    ].join(""),
    "text/html"
  );
  const stylesheet = inputMarkup.querySelector<HTMLLinkElement>("link[data-infinite-board-stylesheet]");
  if (!stylesheet) throw new Error("iPad input stylesheet template is unavailable");
  stylesheet.href = app.vault.adapter.getResourcePath(stylesheetPath);
  frameDocument.replaceChild(
    frameDocument.adoptNode(inputMarkup.documentElement),
    frameDocument.documentElement
  );
  const canvas = frameDocument.querySelector<HTMLCanvasElement>("canvas.infinite-board-canvas");
  if (!canvas) throw new Error("iPad input canvas is unavailable");
  canvas.setAttribute("aria-label", t("common.board"));
  onInputFrameCreated(frame);
  return canvas;
}

export function registerScribbleGuard(
  target: Document | HTMLElement,
  scope: "input" | "host",
  host: InputHostSetupCallbacks
): void {
  if (!host.useIosTouchEvents) return;
  const guard = (event: TouchEvent): void => {
    if (!isStylusOnlyTouchList(event.changedTouches)) return;
    if (event.cancelable) event.preventDefault();
    host.recordScribbleTouchCancel();
    if (scope === "input" && host.isEditingAllowed() && host.usesCanvasPointerInput()) {
      if (event.type === "touchstart" && shouldStartStylusTouchFallback(true, host.hasDrawingPointer(), true)) {
        host.recordStylusTouchFallbackStart();
        host.inputToolMetrics.recordRecovery(host.getTool(), "stylus-touch-fallback");
        host.traceInput("stylus-touch-fallback-start", formatTouchDetails(event));
        host.onTouchStart(event, true);
      } else if (host.getActiveInputSource() === "touch" && event.type === "touchmove") {
        if (event.changedTouches.length > 0) host.onStylusTouchMove?.(event.changedTouches[0].clientX, event.changedTouches[0].clientY);
        host.onTouchMove(event, true);
      } else if (host.getActiveInputSource() === "touch" && event.type === "touchend") {
        host.onStylusTouchEnd?.();
        host.onTouchEnd(event, "end", true);
        host.onInputSettled?.();
      } else if (host.getActiveInputSource() === "touch" && event.type === "touchcancel") {
        host.onStylusTouchEnd?.();
        host.onTouchEnd(event, "cancel", true);
        host.onInputSettled?.();
      }
    }
    if (event.type !== "touchmove") {
      host.traceInput("scribble-touch-cancelled", `${scope} ${event.type} ${formatTouchDetails(event)}`);
    }
  };
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
    if (target.nodeType === Node.DOCUMENT_NODE) {
      host.uiEvents.registerDomEvent(target as Document, type, guard, { capture: true, passive: false });
    } else {
      host.uiEvents.registerDomEvent(target as HTMLElement, type, guard, { capture: true, passive: false });
    }
  }
}

export function registerInputWindowEvents(host: InputHostSetupCallbacks): void {
  const canvas = host.getCanvas();
  const inputWindow = canvas.ownerDocument.defaultView;
  if (!inputWindow) throw new Error("Drawing input window is unavailable");
  const inputDocument = canvas.ownerDocument;
  const swallowedPointers = new Set<number>();
  const swallowedTouches = new Set<number>();
  let swallowController: AbortController | null = null;
  const releaseSwallowListeners = (): void => {
    if (swallowedPointers.size > 0 || swallowedTouches.size > 0) return;
    swallowController?.abort();
    swallowController = null;
  };
  const ensureSwallowListeners = (): void => {
    if (swallowController) return;
    const controller = new AbortController();
    swallowController = controller;
    const opts: AddEventListenerOptions = { capture: true, passive: false, signal: controller.signal };
    inputWindow.addEventListener("pointermove", (event) => {
      if (!swallowedPointers.has(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, opts);
    inputWindow.addEventListener("pointerup", (event) => {
      if (!swallowedPointers.delete(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    }, opts);
    inputWindow.addEventListener("pointercancel", (event) => {
      if (!swallowedPointers.delete(event.pointerId)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    }, opts);
    inputWindow.addEventListener("touchmove", (event) => {
      if (swallowedTouches.size === 0) return;
      for (let i = 0; i < event.changedTouches.length; i++) {
        if (swallowedTouches.has(event.changedTouches[i].identifier)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
      }
    }, opts);
    const finishTouch = (event: TouchEvent): void => {
      if (swallowedTouches.size === 0) return;
      let matched = false;
      for (let i = 0; i < event.changedTouches.length; i++) {
        if (swallowedTouches.delete(event.changedTouches[i].identifier)) matched = true;
      }
      if (!matched) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      releaseSwallowListeners();
    };
    inputWindow.addEventListener("touchend", finishTouch, opts);
    inputWindow.addEventListener("touchcancel", finishTouch, opts);
  };
  host.uiEvents.register(() => {
    swallowedPointers.clear();
    swallowedTouches.clear();
    swallowController?.abort();
    swallowController = null;
  });
  host.uiEvents.registerDomEvent(inputWindow, "pointerdown", (event) => {
    if (!host.isTextEditing()) return;
    if (!host.isCanvasInputEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowedPointers.add(event.pointerId);
    ensureSwallowListeners();
    host.commitTextEditor(true);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchstart", (event) => {
    if (!host.isTextEditing()) return;
    if (!host.isCanvasInputEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    for (let i = 0; i < event.changedTouches.length; i++) {
      swallowedTouches.add(event.changedTouches[i].identifier);
    }
    ensureSwallowListeners();
    host.commitTextEditor(true);
  }, { capture: true, passive: false });
  registerScribbleGuard(inputDocument, "input", host);
  host.uiEvents.registerDomEvent(inputDocument, "selectstart", (event) => {
    const target = event.target as Node | null;
    if (host.getPasteProxy()?.contains(target)) return;
    if (!host.useIosTouchEvents || inputDocument === host.contentEl.ownerDocument) {
      const el = target?.nodeType === 1 ? target as HTMLElement : target?.parentElement;
      if (!el || !host.contentEl.contains(el)) return;
      if (el.isContentEditable || el.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
    }
    event.preventDefault();
    host.traceInput("selectstart-blocked", `target=${formatTraceTarget(event.target)}`);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "resize", () => {
    host.onViewportGeometryChanged();
  }, { passive: true });
  if (typeof window !== "undefined" && window.visualViewport) {
    const visualViewport = window.visualViewport;
    const onVisualViewport = (): void => host.onViewportGeometryChanged();
    visualViewport.addEventListener("resize", onVisualViewport, { passive: true });
    visualViewport.addEventListener("scroll", onVisualViewport, { passive: true });
    host.uiEvents.register(() => {
      visualViewport.removeEventListener("resize", onVisualViewport);
      visualViewport.removeEventListener("scroll", onVisualViewport);
    });
  }
  host.uiEvents.registerDomEvent(inputDocument, "scroll", (event) => {
    host.recordInputDocumentScroll();
    host.traceInput("input-scroll", `target=${formatTraceTarget(event.target)}`);
    if (host.useIosTouchEvents && !host.isTextEditing()) host.onViewportGeometryChanged();
  }, { capture: true, passive: true });
  const hostDocument = host.contentEl.ownerDocument;
  if (inputDocument !== hostDocument) {
    host.uiEvents.registerDomEvent(hostDocument, "pointerdown", (event) => {
      if (event.pointerType !== "pen" || !host.pointInsideView(event.clientX, event.clientY)) return;
      host.recordHostDocumentPenStart();
      host.traceInput("host-pointerdown", host.pointerDetails(event));
    }, { capture: true, passive: true });
    host.uiEvents.registerDomEvent(hostDocument, "scroll", (event) => {
      host.recordHostDocumentScroll();
      host.traceInput("host-scroll", `target=${formatTraceTarget(event.target)}`);
      if (host.useIosTouchEvents && !host.isTextEditing()) host.onViewportGeometryChanged();
    }, { capture: true, passive: true });
  }
  host.uiEvents.registerDomEvent(inputWindow, "pointerdown", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    if (host.isCanvasInputEvent(event)) host.onPointerDown(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchstart", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    if (host.isCanvasInputEvent(event)) host.onTouchStart(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointermove", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerMove(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointerup", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerUp(event);
    host.onInputSettled?.();
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "pointercancel", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onPointerUp(event, "cancel");
    host.onInputSettled?.();
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchmove", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchMove(event);
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchend", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchEnd(event, "end");
    host.onInputSettled?.();
  }, { capture: true, passive: false });
  host.uiEvents.registerDomEvent(inputWindow, "touchcancel", (event) => {
    if (!host.isEditingAllowed() || host.usesCanvasPointerInput()) return;
    host.onTouchEnd(event, "cancel");
    host.onInputSettled?.();
  }, { capture: true, passive: false });
}

export function registerHostScribbleAndPenButtons(host: InputHostSetupCallbacks): void {
  if (!host.useIosTouchEvents) return;
  const contentEl = host.contentEl;
  registerScribbleGuard(contentEl, "host", host);
  let penButtonPress: { pointerId: number; button: HTMLButtonElement; startX: number; startY: number } | null = null;
  let lastPenActivatedButton: HTMLButtonElement | null = null;
  let suppressPenClickUntil = 0;
  let dispatchingPenButtonClick = false;
  const closestButton = (target: EventTarget | null): HTMLButtonElement | null => {
    if (!target || typeof (target as Element).closest !== "function") return null;
    const button = (target as Element).closest("button");
    return isHtmlButton(button) && contentEl.contains(button) ? button : null;
  };
  host.uiEvents.registerDomEvent(contentEl, "pointerdown", (event) => {
    if (event.pointerType !== "pen") return;
    const button = closestButton(event.target);
    penButtonPress = button ? { pointerId: event.pointerId, button, startX: event.clientX, startY: event.clientY } : null;
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "pointerup", (event) => {
    const press = penButtonPress;
    if (!press || event.pointerId !== press.pointerId) return;
    penButtonPress = null;
    const hit = press.button.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    const rect = press.button.getBoundingClientRect();
    const slop = 10;
    const withinPaddedRect = event.clientX >= rect.left - slop
      && event.clientX <= rect.right + slop
      && event.clientY >= rect.top - slop
      && event.clientY <= rect.bottom + slop;
    const withinTapDistance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY) <= 18;
    if (!(hit && press.button.contains(hit)) && !(withinPaddedRect && withinTapDistance)) return;
    lastPenActivatedButton = press.button;
    suppressPenClickUntil = performance.now() + 700;
    dispatchingPenButtonClick = true;
    press.button.click();
    dispatchingPenButtonClick = false;
    host.traceInput("pen-button-activated", formatTraceTarget(press.button));
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "pointercancel", (event) => {
    if (penButtonPress?.pointerId === event.pointerId) penButtonPress = null;
  }, { capture: true, passive: true });
  host.uiEvents.registerDomEvent(contentEl, "click", (event) => {
    if (dispatchingPenButtonClick || !event.isTrusted || performance.now() >= suppressPenClickUntil) return;
    const button = closestButton(event.target);
    if (!button || button !== lastPenActivatedButton) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    lastPenActivatedButton = null;
  }, { capture: true, passive: false });
}
