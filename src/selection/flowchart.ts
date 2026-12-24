import { BoardElement, BoardShape, ConnectorRouting, ScreenPoint, ShapeKind } from "../model/types";
import { Bounds, elementBounds, syncConnectorGeometry } from "./geometry";

export type QuickAddDirection = "top" | "right" | "bottom" | "left";

/** World-space gap between a source node and a quick-added neighbour. */
export const QUICK_ADD_GAP = 96;
export const DEFAULT_FLOW_NODE_WIDTH = 160;
export const DEFAULT_FLOW_NODE_HEIGHT = 100;

/**
 * Placement bounds without the stroke half-width padding that
 * elementBounds adds for shapes, so the quick-add gap stays exact.
 */
function visualBounds(element: BoardElement): Bounds {
  const bounds = elementBounds(element);
  if (element.type !== "shape") return bounds;
  const pad = element.strokeWidth / 2;
  return {
    minX: bounds.minX + pad,
    minY: bounds.minY + pad,
    maxX: bounds.maxX - pad,
    maxY: bounds.maxY - pad
  };
}

export interface QuickAddPlan {
  node: BoardShape;
  connector: BoardShape;
}

export function defaultShapeSize(kind: ShapeKind): { width: number; height: number } {
  switch (kind) {
    case "line":
    case "arrow":
      return { width: 180, height: 24 };
    case "diamond":
      return { width: 130, height: 130 };
    case "pill":
      return { width: 168, height: 76 };
    case "cylinder":
      return { width: 140, height: 150 };
    case "container":
      return { width: 320, height: 220 };
    default:
      return { width: 160, height: 108 };
  }
}

export function createShapeElement(kind: ShapeKind, center: ScreenPoint, now: string, id: string): BoardShape {
  const size = defaultShapeSize(kind);
  const isLine = kind === "line" || kind === "arrow";
  const element: BoardShape = {
    id,
    type: "shape",
    createdAt: now,
    updatedAt: now,
    kind,
    x: center.x - size.width / 2,
    y: center.y - size.height / 2,
    width: size.width,
    height: size.height,
    rotation: 0,
    strokeColor: kind === "container" ? "#007aff" : "#1c1c1e",
    fillColor: isLine || kind === "container" ? undefined : "#e8f2ff",
    strokeWidth: 2.5
  };
  if (kind === "container") element.lineStyle = "dashed";
  return element;
}

export function createConnectorElement(
  startEl: BoardElement,
  endEl: BoardElement,
  routing: ConnectorRouting,
  now: string,
  id: string
): BoardShape {
  const draft: BoardShape = {
    id,
    type: "shape",
    createdAt: now,
    updatedAt: now,
    kind: "arrow",
    x: 0,
    y: 0,
    width: 100,
    height: 24,
    rotation: 0,
    strokeColor: "#007aff",
    strokeWidth: 2.5,
    startElementId: startEl.id,
    endElementId: endEl.id,
    routing
  };
  return syncConnectorGeometry(draft, startEl, endEl, now);
}

/** Swap connector endpoints and rotate the segment 180° so the head flips. */
export function flipConnectorDirection(connector: BoardShape, now: string): BoardShape {
  return {
    ...connector,
    startElementId: connector.endElementId,
    endElementId: connector.startElementId,
    rotation: ((connector.rotation + 180) % 360 + 360) % 360,
    updatedAt: now
  };
}

/**
 * Plan one quick-add gesture: a neighbour node in the requested direction plus
 * a smart orthogonal arrow back to the source. Both are inserted by a single
 * command so one undo removes the node and its connector together.
 */
export function planQuickAdd(
  source: BoardElement,
  direction: QuickAddDirection,
  now: string,
  nextId: () => string
): QuickAddPlan | null {
  if (source.locked) return null;
  if (source.type === "shape" && (source.kind === "line" || source.kind === "arrow")) return null;
  const bounds = visualBounds(source);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const cloneSource = source.type === "shape" && source.kind !== "container";
  let node: BoardShape;
  if (cloneSource) {
    const clone = structuredClone(source as BoardShape);
    node = {
      ...clone,
      id: nextId(),
      createdAt: now,
      updatedAt: now,
      locked: undefined,
      label: undefined,
      rotation: 0,
      startElementId: undefined,
      endElementId: undefined,
      routing: undefined
    };
  } else {
    node = createShapeElement("rectangle", { x: centerX, y: centerY }, now, nextId());
    node.width = DEFAULT_FLOW_NODE_WIDTH;
    node.height = DEFAULT_FLOW_NODE_HEIGHT;
  }

  if (direction === "right") {
    node.x = bounds.maxX + QUICK_ADD_GAP;
    node.y = centerY - node.height / 2;
  } else if (direction === "left") {
    node.x = bounds.minX - QUICK_ADD_GAP - node.width;
    node.y = centerY - node.height / 2;
  } else if (direction === "bottom") {
    node.x = centerX - node.width / 2;
    node.y = bounds.maxY + QUICK_ADD_GAP;
  } else {
    node.x = centerX - node.width / 2;
    node.y = bounds.minY - QUICK_ADD_GAP - node.height;
  }

  const connector = createConnectorElement(source, node, "orthogonal", now, nextId());
  return { node, connector };
}
