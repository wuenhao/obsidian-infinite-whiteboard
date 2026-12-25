import { setIcon } from "obsidian";
import { ShapeBarDock, ShapeKind } from "../model/types";

export interface ShapePaletteBarActions {
  insertShape(kind: ShapeKind): void;
  toggleConnectMode(): void;
  cycleDock(): void;
  toggleCollapsed(): void;
  close(): void;
  onOffsetYChange?(ratio: number): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

interface ShapeItem {
  kind: ShapeKind;
  label: string;
  group: "flow" | "architecture" | "connector";
}

const SHAPE_ITEMS: readonly ShapeItem[] = [
  { kind: "rectangle", label: "矩形", group: "flow" },
  { kind: "diamond", label: "菱形", group: "flow" },
  { kind: "pill", label: "起止胶囊", group: "flow" },
  { kind: "ellipse", label: "圆形", group: "flow" },
  { kind: "cylinder", label: "数据库", group: "architecture" },
  { kind: "container", label: "分组框", group: "architecture" },
  { kind: "line", label: "直线", group: "connector" },
  { kind: "arrow", label: "箭头", group: "connector" }
];

const GROUP_LABELS: Record<ShapeItem["group"], string> = {
  flow: "流程图形",
  architecture: "架构图形",
  connector: "连线"
};

function createIconShell(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  return svg;
}

function appendShape(svg: SVGSVGElement, tag: string, attributes: Record<string, string>): void {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  svg.appendChild(node);
}

export function createShapeIcon(kind: ShapeKind): SVGSVGElement {
  const svg = createIconShell();
  if (kind === "rectangle") {
    appendShape(svg, "rect", { x: "4", y: "5.5", width: "16", height: "13", rx: "3", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "diamond") {
    appendShape(svg, "path", {
      d: "M 10.9 4.5 Q 12 3.4 13.1 4.5 L 19.5 10.9 Q 20.6 12 19.5 13.1 L 13.1 19.5 Q 12 20.6 10.9 19.5 L 4.5 13.1 Q 3.4 12 4.5 10.9 Z",
      fill: "currentColor",
      "fill-opacity": "0.09"
    });
  } else if (kind === "pill") {
    appendShape(svg, "rect", { x: "3.5", y: "7.25", width: "17", height: "9.5", rx: "4.75", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "ellipse") {
    appendShape(svg, "circle", { cx: "12", cy: "12", r: "7.75", fill: "currentColor", "fill-opacity": "0.09" });
  } else if (kind === "cylinder") {
    appendShape(svg, "path", { d: "M 5.5 7.5 V 16.5 A 6.5 2.6 0 0 0 18.5 16.5 V 7.5", fill: "currentColor", "fill-opacity": "0.09" });
    appendShape(svg, "ellipse", { cx: "12", cy: "7.5", rx: "6.5", ry: "2.6" });
    appendShape(svg, "path", { d: "M 5.5 12 A 6.5 2.6 0 0 0 18.5 12", "stroke-opacity": "0.42" });
  } else if (kind === "container") {
    appendShape(svg, "rect", { x: "4", y: "5", width: "16", height: "14", rx: "3", "stroke-dasharray": "3 2.5" });
    appendShape(svg, "rect", { x: "6.5", y: "7.5", width: "6.5", height: "2.4", rx: "1.2", fill: "currentColor", "fill-opacity": "0.42", stroke: "none" });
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
  appendShape(svg, "circle", { cx: "5.75", cy: "6.25", r: "2.35", fill: "currentColor", "fill-opacity": "0.16" });
  appendShape(svg, "circle", { cx: "18.25", cy: "17.75", r: "2.35", fill: "currentColor", "fill-opacity": "0.22" });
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

    const head = this.container.createDiv({ cls: "infinite-board-shape-bar-head" });
    head.createDiv({ cls: "infinite-board-shape-bar-grip", attr: { "aria-hidden": "true", title: "上下拖动位置" } });

    const clampY = (y: number): { y: number; minTop: number; maxTop: number } => {
      const parentH = this.container.parentElement?.clientHeight || window.innerHeight || 720;
      const barH = this.container.offsetHeight || 360;
      const minTop = 14;
      const bottomReserve = parentH < 520 ? 20 : 122;
      const maxTop = Math.max(minTop, parentH - barH - bottomReserve);
      return { y: Math.max(minTop, Math.min(maxTop, y)), minTop, maxTop };
    };
    let drag: { pointerId: number; startClientY: number; startY: number; currentY: number; moved: boolean } | null = null;
    let suppressNextClick = false;
    head.addEventListener("pointerdown", (event) => {
      if (this.dock === "top" || this.collapsed || event.button !== 0) return;
      if (this.container.parentElement && this.container.parentElement.clientWidth <= 720) return;
      const currentRatio = Math.max(0, Math.min(1, this.offsetYRatio));
      const { minTop, maxTop } = clampY(0);
      const startY = minTop + (maxTop - minTop) * currentRatio;
      drag = { pointerId: event.pointerId, startClientY: event.clientY, startY, currentY: startY, moved: false };
    }, { signal });
    head.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dy = event.clientY - drag.startClientY;
      if (!drag.moved && Math.abs(dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        this.container.classList.add("is-dragging");
        try { head.setPointerCapture(event.pointerId); } catch {}
      }
      const next = clampY(drag.startY + dy);
      drag.currentY = next.y;
      this.container.style.setProperty("--ib-shape-y", `${Math.round(next.y)}px`);
      event.preventDefault();
    }, { signal });
    const finishDrag = (event: PointerEvent): void => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const active = drag;
      drag = null;
      this.container.classList.remove("is-dragging");
      if (!active.moved) return;
      suppressNextClick = true;
      window.setTimeout(() => { suppressNextClick = false; }, 120);
      const { minTop, maxTop } = clampY(active.currentY);
      const span = maxTop - minTop;
      let nextRatio = span > 1 ? (active.currentY - minTop) / span : 0.5;
      // Magnetic snap to Apple detents: top (0), center (0.5), bottom (1.0)
      const detents = [0, 0.5, 1];
      for (const detent of detents) {
        const detentY = minTop + span * detent;
        if (Math.abs(active.currentY - detentY) <= 44) {
          nextRatio = detent;
          break;
        }
      }
      this.offsetYRatio = Math.max(0, Math.min(1, Number(nextRatio.toFixed(3))));
      this.container.classList.add("is-snapping");
      if (this.snapTimer) window.clearTimeout(this.snapTimer);
      this.snapTimer = window.setTimeout(() => {
        this.snapTimer = 0;
        this.container.classList.remove("is-snapping");
      }, 220);
      this.syncPosition();
      this.actions.onOffsetYChange?.(this.offsetYRatio);
    };
    head.addEventListener("pointerup", finishDrag, { signal });
    head.addEventListener("pointercancel", finishDrag, { signal });
    head.addEventListener("click", (event) => {
      if (!suppressNextClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });

    const dockButton = head.createEl("button", {
      cls: "infinite-board-shape-bar-control",
      attr: {
        type: "button",
        "aria-label": "切换图形工具条位置",
        title: "切换图形工具条位置",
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
        "aria-label": "收起图形工具条",
        title: "收起图形工具条",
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
        "aria-label": "关闭图形工具条",
        title: "关闭图形工具条",
        "data-shape-bar-close": ""
      }
    });
    setIcon(closeButton, "x");
    closeButton.addEventListener("click", () => this.actions.close(), { signal });

    const body = this.container.createDiv({ cls: "infinite-board-shape-bar-body" });

    for (const group of ["flow", "architecture", "connector"] as const) {
      const groupEl = body.createDiv({
        cls: `infinite-board-shape-bar-group is-${group}`,
        attr: { role: "group", "aria-label": GROUP_LABELS[group] }
      });
      for (const item of SHAPE_ITEMS.filter((candidate) => candidate.group === group)) {
        const button = groupEl.createEl("button", {
          cls: "infinite-board-shape-bar-item",
          attr: {
            type: "button",
            "aria-label": `插入${item.label}`,
            title: item.label,
            "data-shape-kind": item.kind
          }
        });
        const icon = button.createSpan({ cls: "infinite-board-shape-bar-icon", attr: { "aria-hidden": "true" } });
        icon.appendChild(createShapeIcon(item.kind));
        button.addEventListener("click", () => this.actions.insertShape(item.kind), { signal });
      }
    }

    const connectButton = body.createEl("button", {
      cls: "infinite-board-shape-bar-item infinite-board-shape-bar-connect",
      attr: {
        type: "button",
        "aria-label": "快速连线模式",
        title: "快速连线模式",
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
    this.controller?.abort();
    this.controller = null;
    if (this.snapTimer) {
      window.clearTimeout(this.snapTimer);
      this.snapTimer = 0;
    }
    this.dockButton = null;
    this.collapseButton = null;
    this.connectButton = null;
  }

  setOffsetY(ratio: number): void {
    this.offsetYRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0.5;
    this.syncPosition();
  }

  syncPosition(): void {
    if (this.dock === "top") {
      this.container.style.removeProperty("--ib-shape-y");
      return;
    }
    const parentH = this.container.parentElement?.clientHeight || window.innerHeight || 720;
    const barH = this.container.offsetHeight || (this.collapsed ? 40 : 380);
    const minTop = 14;
    const bottomReserve = parentH < 520 ? 20 : 122;
    const maxTop = Math.max(minTop, parentH - barH - bottomReserve);
    const y = Math.round(minTop + (maxTop - minTop) * this.offsetYRatio);
    this.container.style.setProperty("--ib-shape-y", `${y}px`);
  }

  setDock(dock: ShapeBarDock): void {
    this.dock = dock;
    this.applyState();
  }

  setCollapsed(collapsed: boolean): void {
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
        left: { icon: "panel-left", label: "停靠在左侧（点击切换至顶部）" },
        top: { icon: "panel-top", label: "停靠在顶部（点击切换至右侧）" },
        right: { icon: "panel-right", label: "停靠在右侧（点击切换至左侧）" }
      };
      const meta = dockMeta[this.dock];
      setIcon(this.dockButton, meta.icon);
      this.dockButton.setAttribute("aria-label", meta.label);
      this.dockButton.setAttribute("title", meta.label);
    }
    if (this.collapseButton) {
      const label = this.collapsed ? "展开图形工具条" : "收起图形工具条";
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
