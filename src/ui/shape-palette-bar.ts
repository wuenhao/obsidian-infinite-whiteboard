import { setIcon } from "obsidian";
import { isDomElement, resolveDocument } from "../platform/dom-guards";
import { t } from "../i18n";
import { ShapeBarDock, ShapeKind } from "../model/types";

export interface ShapePaletteBarActions {
  insertShape(kind: ShapeKind): void;
  toggleConnectMode(): void;
  cycleDock(): void;
  toggleCollapsed(): void;
  close(): void;
  onDockChange?(dock: ShapeBarDock): void;
  onOffsetYChange?(ratio: number): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

interface ShapeItem {
  kind: ShapeKind;
  group: "flow" | "architecture" | "connector";
}

const SHAPE_ITEMS: readonly ShapeItem[] = [
  { kind: "rectangle", group: "flow" },
  { kind: "diamond", group: "flow" },
  { kind: "pill", group: "flow" },
  { kind: "ellipse", group: "flow" },
  { kind: "cylinder", group: "architecture" },
  { kind: "container", group: "architecture" },
  { kind: "line", group: "connector" },
  { kind: "arrow", group: "connector" }
];

function createIconShell(doc?: Document | null): SVGSVGElement {
  const targetDoc = doc ?? resolveDocument();
  if (!targetDoc) throw new Error("Document unavailable for SVG icon");
  const svg = targetDoc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.65");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  return svg;
}

function appendShape(svg: SVGSVGElement, tag: string, attributes: Record<string, string>): void {
  const node = svg.ownerDocument.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  svg.appendChild(node);
}

export function createShapeIcon(kind: ShapeKind, doc?: Document | null): SVGSVGElement {
  const svg = createIconShell(doc);
  if (kind === "rectangle") {
    appendShape(svg, "rect", { x: "4", y: "5.5", width: "16", height: "13", rx: "3", fill: "currentColor", "fill-opacity": "0.05" });
  } else if (kind === "diamond") {
    appendShape(svg, "path", {
      d: "M 10.9 4.5 Q 12 3.4 13.1 4.5 L 19.5 10.9 Q 20.6 12 19.5 13.1 L 13.1 19.5 Q 12 20.6 10.9 19.5 L 4.5 13.1 Q 3.4 12 4.5 10.9 Z",
      fill: "currentColor",
      "fill-opacity": "0.05"
    });
  } else if (kind === "pill") {
    appendShape(svg, "rect", { x: "3.5", y: "7.25", width: "17", height: "9.5", rx: "4.75", fill: "currentColor", "fill-opacity": "0.05" });
  } else if (kind === "ellipse") {
    appendShape(svg, "circle", { cx: "12", cy: "12", r: "7.75", fill: "currentColor", "fill-opacity": "0.05" });
  } else if (kind === "cylinder") {
    appendShape(svg, "path", { d: "M 5.5 7.5 V 16.5 A 6.5 2.6 0 0 0 18.5 16.5 V 7.5", fill: "currentColor", "fill-opacity": "0.05" });
    appendShape(svg, "ellipse", { cx: "12", cy: "7.5", rx: "6.5", ry: "2.6" });
    appendShape(svg, "path", { d: "M 5.5 12 A 6.5 2.6 0 0 0 18.5 12", "stroke-opacity": "0.42" });
  } else if (kind === "container") {
    appendShape(svg, "rect", { x: "4", y: "5", width: "16", height: "14", rx: "3", "stroke-dasharray": "3 2.5" });
    appendShape(svg, "rect", { x: "6.5", y: "7.5", width: "6.5", height: "2.4", rx: "1.2", fill: "currentColor", "fill-opacity": "0.38", stroke: "none" });
  } else if (kind === "line") {
    appendShape(svg, "line", { x1: "5.5", y1: "18.5", x2: "18.5", y2: "5.5" });
  } else {
    appendShape(svg, "line", { x1: "5.5", y1: "18.5", x2: "18.2", y2: "5.8" });
    appendShape(svg, "polyline", { points: "11.5,5.8 18.2,5.8 18.2,12.5" });
  }
  return svg;
}

function createConnectIcon(): SVGSVGElement {
  const svg = createIconShell();
  appendShape(svg, "circle", { cx: "5.75", cy: "6.25", r: "2.35", fill: "currentColor", "fill-opacity": "0.1" });
  appendShape(svg, "circle", { cx: "18.25", cy: "17.75", r: "2.35", fill: "currentColor", "fill-opacity": "0.14" });
  appendShape(svg, "path", { d: "M 8.1 6.25 H 9.75 Q 12 6.25 12 8.5 V 15.5 Q 12 17.75 14.25 17.75 H 15.9" });
  return svg;
}

/**
 * Apple Freeform style floating shape palette: dockable (left / top / right),
 * collapsible to a single round handle and closable. All icons are built with
 * createElementNS and CSS custom properties; no HTML strings are injected.
 */
export class ShapePaletteBar {
  private controller: AbortController | null = null;
  private dock: ShapeBarDock = "left";
  private collapsed = false;
  private connectModeActive = false;
  private offsetYRatio = 0.5;
  private snapTimer = 0;
  private dragRafId = 0;
  private snapRafId = 0;
  private pendingTransform: { x: number; y: number } | null = null;
  private resetDragState: (() => void) | null = null;
  private dockButton: HTMLButtonElement | null = null;
  private collapseButton: HTMLButtonElement | null = null;
  private connectButton: HTMLButtonElement | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: ShapePaletteBarActions
  ) {}

  render(): void {
    this.dispose();
    const controller = new AbortController();
    this.controller = controller;
    const signal = controller.signal;

    this.container.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
    this.container.addEventListener("touchstart", (event) => event.stopPropagation(), { signal, passive: true });
    this.container.empty();
    this.container.setAttribute("aria-label", t("shapes.barAria"));

    const head = this.container.createDiv({ cls: "infinite-board-shape-bar-head" });
    head.createDiv({ cls: "infinite-board-shape-bar-grip", attr: { "aria-hidden": "true", title: t("shapes.gripTitle") } });

    interface DragSample { y: number; t: number }
    interface DragState {
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startY: number;
      currentX: number;
      currentY: number;
      minTop: number;
      maxTop: number;
      parentW: number;
      dock: ShapeBarDock;
      moved: boolean;
      samples: DragSample[];
    }

    let drag: DragState | null = null;
    let suppressNextClick = false;
    let suppressTimer = 0;

    const flushTransform = (): void => {
      this.dragRafId = 0;
      const pending = this.pendingTransform;
      if (!pending) return;
      this.pendingTransform = null;
      this.container.style.setProperty("--ib-shape-x", `${pending.x.toFixed(1)}px`);
      this.container.style.setProperty("--ib-shape-y", `${pending.y.toFixed(1)}px`);
    };

    const scheduleTransform = (x: number, y: number): void => {
      this.pendingTransform = { x, y };
      if (!this.dragRafId) {
        this.dragRafId = window.requestAnimationFrame(flushTransform);
      }
    };

    const rubberBand = (val: number, min: number, max: number): number => {
      if (val < min) return min + (val - min) * 0.22;
      if (val > max) return max + (val - max) * 0.22;
      return val;
    };

    const releaseCapture = (pointerId: number): void => {
      try {
        if (this.container.hasPointerCapture?.(pointerId)) {
          this.container.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors when the browser already dropped pointer capture.
      }
    };

    const cancelDrag = (syncPos = true): void => {
      if (!drag) return;
      const active = drag;
      drag = null;
      this.container.classList.remove("is-dragging");
      if (this.dragRafId) {
        window.cancelAnimationFrame(this.dragRafId);
        this.dragRafId = 0;
      }
      this.pendingTransform = null;
      releaseCapture(active.pointerId);
      if (syncPos) this.syncPosition();
    };
    this.resetDragState = () => cancelDrag(false);

    this.container.addEventListener("pointerdown", (event) => {
      if (this.dock === "top" || this.collapsed || event.button !== 0) return;
      const target = isDomElement(event.target) ? event.target : null;
      if (target?.closest("button.infinite-board-shape-bar-control")) return;
      const parentW = this.container.parentElement?.clientWidth || window.innerWidth || 1024;
      if (parentW <= 720) return;
      if (drag) cancelDrag(false);
      this.cancelSnapAnimations();
      const { minTop, maxTop } = this.computeBounds();
      const startY = minTop + (maxTop - minTop) * Math.max(0, Math.min(1, this.offsetYRatio));
      drag = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startY,
        currentX: 0,
        currentY: startY,
        minTop,
        maxTop,
        parentW,
        dock: this.dock,
        moved: false,
        samples: [{ y: event.clientY, t: event.timeStamp || performance.now() }]
      };
    }, { signal });

    const finishDrag = (event: PointerEvent): void => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const active = drag;
      drag = null;
      this.container.classList.remove("is-dragging");
      if (this.dragRafId) {
        window.cancelAnimationFrame(this.dragRafId);
        this.dragRafId = 0;
      }
      this.pendingTransform = null;
      releaseCapture(active.pointerId);
      if (!active.moved) return;

      suppressNextClick = true;
      if (suppressTimer) window.clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => { suppressNextClick = false; }, 140);

      // Compute vertical velocity (px/ms) over recent samples
      let vy = 0;
      if (active.samples.length >= 2) {
        const first = active.samples[0];
        const last = active.samples[active.samples.length - 1];
        const dt = Math.max(1, last.t - first.t);
        vy = (last.y - first.y) / dt;
      }

      // Check horizontal dock flip (left <-> right when dragged across 36% of parent width)
      const dx = event.clientX - active.startClientX;
      const flipThreshold = active.parentW * 0.36;
      let dockChanged = false;
      if (active.dock === "left" && dx > flipThreshold) {
        this.dock = "right";
        dockChanged = true;
      } else if (active.dock === "right" && dx < -flipThreshold) {
        this.dock = "left";
        dockChanged = true;
      }

      const { minTop, maxTop } = dockChanged ? this.computeBounds() : { minTop: active.minTop, maxTop: active.maxTop };
      const span = maxTop - minTop;
      const clampedCurrent = Math.max(minTop, Math.min(maxTop, active.currentY));
      const projected = Math.max(minTop, Math.min(maxTop, clampedCurrent + Math.max(-140, Math.min(140, vy * 140))));
      let nextRatio = span > 1 ? (projected - minTop) / span : 0.5;

      // Magnetic snap to Apple detents: top (0), center (0.5), bottom (1.0)
      const detents = [0, 0.5, 1];
      let snappedToDetent = false;
      for (const detent of detents) {
        const detentY = minTop + span * detent;
        if (Math.abs(projected - detentY) <= 56) {
          nextRatio = detent;
          snappedToDetent = true;
          break;
        }
      }
      if (!snappedToDetent && Math.abs(vy) > 0.35) {
        nextRatio = vy < 0 ? (nextRatio < 0.65 ? 0 : 0.5) : (nextRatio > 0.35 ? 1 : 0.5);
      }

      const targetRatio = Math.max(0, Math.min(1, Number(nextRatio.toFixed(3))));
      const targetY = minTop + span * targetRatio;
      const fromY = active.currentY;
      this.offsetYRatio = targetRatio;

      if (dockChanged) {
        this.container.style.removeProperty("--ib-shape-x");
        this.applyState();
        this.actions.onDockChange?.(this.dock);
      }

      this.animateSnap(active.currentX, fromY, targetY);
      this.actions.onOffsetYChange?.(this.offsetYRatio);
    };

    window.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (event.isTrusted && event.pointerType === "mouse" && (event.buttons & 1) === 0) {
        finishDrag(event);
        return;
      }
      const dx = event.clientX - drag.startClientX;
      const dy = event.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        this.container.classList.add("is-dragging");
        try {
          this.container.setPointerCapture(event.pointerId);
        } catch {
          // Ignore capture errors on synthetic or already-released pointers.
        }
      }
      const now = event.timeStamp || performance.now();
      drag.samples.push({ y: event.clientY, t: now });
      while (drag.samples.length > 2 && now - drag.samples[0].t > 90) {
        drag.samples.shift();
      }
      const rawY = drag.startY + dy;
      drag.currentY = rubberBand(rawY, drag.minTop, drag.maxTop);
      // Allow subtle horizontal pull toward the opposite edge (left <-> right)
      const pullTowardOpposite = drag.dock === "left" ? dx > 0 : dx < 0;
      drag.currentX = pullTowardOpposite ? dx * 0.45 : dx * 0.14;
      scheduleTransform(drag.currentX, drag.currentY);
      event.preventDefault();
    }, { signal });

    window.addEventListener("pointerup", finishDrag, { signal });
    window.addEventListener("pointercancel", (event) => {
      if (drag && event.pointerId === drag.pointerId) cancelDrag(true);
    }, { signal });
    window.addEventListener("blur", () => cancelDrag(true), { signal });
    this.container.addEventListener("lostpointercapture", (event) => {
      if (drag && drag.pointerId === event.pointerId) cancelDrag(true);
    }, { signal });
    this.container.addEventListener("click", (event) => {
      if (!suppressNextClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });
    signal.addEventListener("abort", () => {
      if (suppressTimer) window.clearTimeout(suppressTimer);
    }, { once: true });

    const dockButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": t("shapes.dockLeft"),
        title: t("shapes.dockLeft"),
        "data-shape-bar-dock": ""
      }
    });
    setIcon(dockButton, "panel-left");
    dockButton.addEventListener("click", () => this.actions.cycleDock(), { signal });
    this.dockButton = dockButton;

    const collapseButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": t("shapes.collapse"),
        title: t("shapes.collapse"),
        "aria-expanded": "true",
        "data-shape-bar-collapse": ""
      }
    });
    setIcon(collapseButton, "chevron-up");
    collapseButton.addEventListener("click", () => this.actions.toggleCollapsed(), { signal });
    this.collapseButton = collapseButton;

    const closeButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": t("shapes.close"),
        title: t("shapes.close"),
        "data-shape-bar-close": ""
      }
    });
    setIcon(closeButton, "x");
    closeButton.addEventListener("click", () => this.actions.close(), { signal });

    const body = this.container.createDiv({ cls: "infinite-board-shape-bar-body" });

    const groups = ["flow", "architecture", "connector"] as const;
    groups.forEach((group, index) => {
      if (index > 0) {
        body.createDiv({ cls: "infinite-board-shape-bar-sep", attr: { "aria-hidden": "true" } });
      }
      const groupEl = body.createDiv({
        cls: `infinite-board-shape-bar-group is-${group}`,
        attr: { role: "group", "aria-label": t(`shapes.group.${group}`) }
      });
      for (const item of SHAPE_ITEMS.filter((candidate) => candidate.group === group)) {
        const label = t(`shapes.kind.${item.kind}`);
        const button = groupEl.createEl("button", {
          cls: "infinite-board-shape-bar-item",
          attr: {
            type: "button",
            "aria-label": t("shapes.insertAria", { label }),
            title: label,
            "data-shape-kind": item.kind
          }
        });
        const icon = button.createSpan({ cls: "infinite-board-shape-bar-icon", attr: { "aria-hidden": "true" } });
        icon.appendChild(createShapeIcon(item.kind));
        button.addEventListener("click", () => this.actions.insertShape(item.kind), { signal });
      }
    });

    body.createDiv({ cls: "infinite-board-shape-bar-sep", attr: { "aria-hidden": "true" } });

    const connectButton = body.createEl("button", {
      cls: "infinite-board-shape-bar-item infinite-board-shape-bar-connect",
      attr: {
        type: "button",
        "aria-label": t("shapes.connectMode"),
        title: t("shapes.connectMode"),
        "aria-pressed": "false",
        "data-shape-connect-mode": ""
      }
    });
    const connectIcon = connectButton.createSpan({ cls: "infinite-board-shape-bar-icon", attr: { "aria-hidden": "true" } });
    connectIcon.appendChild(createConnectIcon());
    connectButton.addEventListener("click", () => this.actions.toggleConnectMode(), { signal });
    this.connectButton = connectButton;

    this.applyState();
  }

  dispose(): void {
    this.resetDragState?.();
    this.resetDragState = null;
    this.controller?.abort();
    this.controller = null;
    this.cancelSnapAnimations();
    if (this.dragRafId) {
      window.cancelAnimationFrame(this.dragRafId);
      this.dragRafId = 0;
    }
    this.pendingTransform = null;
    this.dockButton = null;
    this.collapseButton = null;
    this.connectButton = null;
  }

  private cancelSnapAnimations(): void {
    if (this.snapTimer) {
      window.clearTimeout(this.snapTimer);
      this.snapTimer = 0;
    }
    if (this.snapRafId) {
      window.cancelAnimationFrame(this.snapRafId);
      this.snapRafId = 0;
    }
    this.container.classList.remove("is-snapping");
  }

  private computeBounds(): { minTop: number; maxTop: number } {
    const parentH = this.container.parentElement?.clientHeight || window.innerHeight || 720;
    const barH = this.container.offsetHeight || (this.collapsed ? 40 : 410);
    const minTop = 14;
    const bottomReserve = parentH < 520 ? 16 : this.dock === "right" ? 76 : 24;
    const maxTop = Math.max(minTop, parentH - barH - bottomReserve);
    return { minTop, maxTop };
  }

  private animateSnap(fromX: number, fromY: number, toY: number): void {
    this.cancelSnapAnimations();
    const isTouchFormFactor = this.container.parentElement?.classList.contains("is-tablet")
      || this.container.parentElement?.classList.contains("is-phone");
    if (isTouchFormFactor) {
      const start = performance.now();
      const duration = 220;
      const tick = (now: number): void => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const x = fromX * (1 - eased);
        const y = fromY + (toY - fromY) * eased;
        this.container.style.setProperty("--ib-shape-x", `${x.toFixed(1)}px`);
        this.container.style.setProperty("--ib-shape-y", `${y.toFixed(1)}px`);
        if (t < 1) {
          this.snapRafId = window.requestAnimationFrame(tick);
        } else {
          this.snapRafId = 0;
          this.container.style.removeProperty("--ib-shape-x");
        }
      };
      this.snapRafId = window.requestAnimationFrame(tick);
      return;
    }
    this.container.classList.add("is-snapping");
    this.container.style.removeProperty("--ib-shape-x");
    this.container.style.setProperty("--ib-shape-y", `${toY.toFixed(1)}px`);
    this.snapTimer = window.setTimeout(() => {
      this.snapTimer = 0;
      this.container.classList.remove("is-snapping");
    }, 300);
  }

  setOffsetY(ratio: number): void {
    this.offsetYRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0.5;
    this.syncPosition();
  }

  syncPosition(): void {
    if (this.dock === "top") {
      this.container.style.removeProperty("--ib-shape-x");
      this.container.style.removeProperty("--ib-shape-y");
      return;
    }
    const { minTop, maxTop } = this.computeBounds();
    const y = minTop + (maxTop - minTop) * this.offsetYRatio;
    this.container.style.removeProperty("--ib-shape-x");
    this.container.style.setProperty("--ib-shape-y", `${y.toFixed(1)}px`);
  }

  setDock(dock: ShapeBarDock): void {
    this.resetDragState?.();
    this.dock = dock;
    this.applyState();
  }

  setCollapsed(collapsed: boolean): void {
    this.resetDragState?.();
    this.collapsed = collapsed;
    this.applyState();
  }

  setConnectModeActive(active: boolean): void {
    this.connectModeActive = active;
    this.applyState();
  }

  private applyState(): void {
    const el = this.container;
    el.classList.toggle("is-dock-left", this.dock === "left");
    el.classList.toggle("is-dock-top", this.dock === "top");
    el.classList.toggle("is-dock-right", this.dock === "right");
    el.classList.toggle("is-collapsed", this.collapsed);
    if (this.dockButton) {
      const dockMeta: Record<ShapeBarDock, { icon: string; label: string }> = {
        left: { icon: "panel-left", label: t("shapes.dockLeft") },
        top: { icon: "panel-top", label: t("shapes.dockTop") },
        right: { icon: "panel-right", label: t("shapes.dockRight") }
      };
      const meta = dockMeta[this.dock];
      setIcon(this.dockButton, meta.icon);
      this.dockButton.setAttribute("aria-label", meta.label);
      this.dockButton.setAttribute("title", meta.label);
    }
    if (this.collapseButton) {
      const label = this.collapsed ? t("shapes.expand") : t("shapes.collapse");
      setIcon(this.collapseButton, this.collapsed ? "shapes" : "minimize-2");
      this.collapseButton.setAttribute("aria-label", label);
      this.collapseButton.setAttribute("title", label);
      this.collapseButton.setAttribute("aria-expanded", this.collapsed ? "false" : "true");
    }
    if (this.connectButton) {
      this.connectButton.classList.toggle("is-active", this.connectModeActive);
      this.connectButton.setAttribute("aria-pressed", this.connectModeActive ? "true" : "false");
    }
    this.syncPosition();
  }
}
