import { setIcon } from "obsidian";
import { ShapeBarDock, ShapeKind } from "../model/types";

export interface ShapePaletteBarActions {
  insertShape(kind: ShapeKind): void;
  toggleConnectMode(): void;
  cycleDock(): void;
  toggleCollapsed(): void;
  close(): void;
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
  svg.setAttribute("stroke-width", "1.8");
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
    appendShape(svg, "rect", { x: "3.5", y: "5", width: "17", height: "14", rx: "3", fill: "currentColor", "fill-opacity": "0.10" });
  } else if (kind === "diamond") {
    appendShape(svg, "polygon", { points: "12,3 21,12 12,21 3,12", fill: "currentColor", "fill-opacity": "0.10" });
  } else if (kind === "pill") {
    appendShape(svg, "rect", { x: "2.5", y: "7", width: "19", height: "10", rx: "5", fill: "currentColor", "fill-opacity": "0.10" });
  } else if (kind === "ellipse") {
    appendShape(svg, "ellipse", { cx: "12", cy: "12", rx: "8.5", ry: "8.5", fill: "currentColor", "fill-opacity": "0.10" });
  } else if (kind === "cylinder") {
    appendShape(svg, "path", { d: "M5 7.5 V16.5 A7 3 0 0 0 19 16.5 V7.5", fill: "currentColor", "fill-opacity": "0.10" });
    appendShape(svg, "ellipse", { cx: "12", cy: "7.5", rx: "7", ry: "3" });
  } else if (kind === "container") {
    appendShape(svg, "rect", { x: "3.5", y: "5", width: "17", height: "14", rx: "3", "stroke-dasharray": "3 2.4" });
    appendShape(svg, "rect", { x: "6.5", y: "8", width: "6", height: "2.6", rx: "1.3", fill: "currentColor", "fill-opacity": "0.35", stroke: "none" });
  } else if (kind === "line") {
    appendShape(svg, "line", { x1: "4", y1: "18", x2: "20", y2: "6" });
  } else {
    appendShape(svg, "line", { x1: "4", y1: "12", x2: "18.5", y2: "12" });
    appendShape(svg, "polyline", { points: "13.5,7 19.5,12 13.5,17" });
  }
  return svg;
}

function createConnectIcon(): SVGSVGElement {
  const svg = createIconShell();
  appendShape(svg, "rect", { x: "2.5", y: "3.5", width: "7", height: "6", rx: "1.6" });
  appendShape(svg, "rect", { x: "14.5", y: "14.5", width: "7", height: "6", rx: "1.6" });
  appendShape(svg, "path", { d: "M9.5 6.5 H12 V17.5 H14.5" });
  appendShape(svg, "polyline", { points: "12.5,15 14.8,17.5 12.5,20" });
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
    this.dockButton = null;
    this.collapseButton = null;
    this.connectButton = null;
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
  }
}
