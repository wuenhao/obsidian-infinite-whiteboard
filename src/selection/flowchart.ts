import { deepClone } from "../model/clone";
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

const QUICK_ADD_COLLISION_PAD = 12;
const QUICK_ADD_PERP_GAP = 36;
const QUICK_ADD_FALLBACK_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, -1],
  [0, 2],
  [0, -2],
  [1, 0],
  [1, 1],
  [1, -1],
  [1, 2],
  [1, -2],
  [2, 0]
];

function isQuickAddObstacle(element: BoardElement, sourceId: string): boolean {
  if (element.id === sourceId || element.type === "stroke") return false;
  if (element.type === "shape" && (element.kind === "container" || element.kind === "line" || element.kind === "arrow")) {
    return false;
  }
  return true;
}

function rectsOverlapPadded(
  x: number,
  y: number,
  width: number,
  height: number,
  other: { minX: number; minY: number; maxX: number; maxY: number },
  pad: number
): boolean {
  return (
    x < other.maxX + pad &&
    x + width > other.minX - pad &&
    y < other.maxY + pad &&
    y + height > other.minY - pad
  );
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
  nextId: () => string,
  existingElements?: readonly BoardElement[]
): QuickAddPlan | null {
  if (source.locked) return null;
  if (source.type === "shape" && (source.kind === "line" || source.kind === "arrow")) return null;
  const bounds = visualBounds(source);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const cloneSource = source.type === "shape" && source.kind !== "container";
  let node: BoardShape;
  if (cloneSource) {
    const clone = deepClone(source as BoardShape);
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

  let baseX: number;
  let baseY: number;
  if (direction === "right") {
    baseX = bounds.maxX + QUICK_ADD_GAP;
    baseY = centerY - node.height / 2;
  } else if (direction === "left") {
    baseX = bounds.minX - QUICK_ADD_GAP - node.width;
    baseY = centerY - node.height / 2;
  } else if (direction === "bottom") {
    baseX = centerX - node.width / 2;
    baseY = bounds.maxY + QUICK_ADD_GAP;
  } else {
    baseX = centerX - node.width / 2;
    baseY = bounds.minY - QUICK_ADD_GAP - node.height;
  }

  node.x = baseX;
  node.y = baseY;

  if (existingElements?.length) {
    const obstacleBounds = existingElements
      .filter((element) => isQuickAddObstacle(element, source.id))
      .map((element) => visualBounds(element));
    const collidesAt = (cx: number, cy: number): boolean =>
      obstacleBounds.some((other) => rectsOverlapPadded(cx, cy, node.width, node.height, other, QUICK_ADD_COLLISION_PAD));

    if (obstacleBounds.length && collidesAt(baseX, baseY)) {
      let px = 0;
      let py = 0;
      let qx = 0;
      let qy = 0;
      if (direction === "right") {
        px = node.width + QUICK_ADD_GAP;
        qy = node.height + QUICK_ADD_PERP_GAP;
      } else if (direction === "left") {
        px = -(node.width + QUICK_ADD_GAP);
        qy = node.height + QUICK_ADD_PERP_GAP;
      } else if (direction === "bottom") {
        py = node.height + QUICK_ADD_GAP;
        qx = node.width + QUICK_ADD_PERP_GAP;
      } else {
        py = -(node.height + QUICK_ADD_GAP);
        qx = node.width + QUICK_ADD_PERP_GAP;
      }

      let placed = false;
      for (const [p, q] of QUICK_ADD_FALLBACK_OFFSETS) {
        const cx = baseX + p * px + q * qx;
        const cy = baseY + p * py + q * qy;
        if (!collidesAt(cx, cy)) {
          node.x = cx;
          node.y = cy;
          placed = true;
          break;
        }
      }
      if (!placed) {
        outer: for (let p = 2; p <= 6; p += 1) {
          for (const q of [0, 1, -1, 2, -2]) {
            const cx = baseX + p * px + q * qx;
            const cy = baseY + p * py + q * qy;
            if (!collidesAt(cx, cy)) {
              node.x = cx;
              node.y = cy;
              placed = true;
              break outer;
            }
          }
        }
      }
      if (!placed) {
        node.x = baseX + 7 * px;
        node.y = baseY + 7 * py;
      }
    }
  }

  const connector = createConnectorElement(source, node, "orthogonal", now, nextId());
  return { node, connector };
}
