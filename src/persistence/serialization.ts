import { BoardData, BoardElement } from "../model/types";
import { visitElement } from "../model/element-visitor";

function persistentElement(element: BoardElement): BoardElement {
  const base = {
    id: element.id,
    type: element.type,
    createdAt: element.createdAt,
    updatedAt: element.updatedAt,
    locked: element.locked
  };
  return visitElement<BoardElement>(element, {
    image: element => ({
      ...base,
      type: "image",
      path: element.path,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
      crop: { ...element.crop }
    }),
    stroke: element => ({
    ...base,
    type: "stroke",
    tool: element.tool,
    color: element.color,
    size: element.size,
    opacity: element.opacity,
    brush: element.brush ? {
      kind: element.brush.kind, color: element.brush.color, size: element.brush.size,
      opacity: element.brush.opacity, pressure: element.brush.pressure
    } : undefined,
    points: element.points.map(point => ({ x: point.x, y: point.y, pressure: point.pressure, time: point.time }))
    })
  });
}

export function serializeBoard(board: BoardData): string {
  const persistent: BoardData = {
    schemaVersion: board.schemaVersion,
    updatedAt: board.updatedAt,
    revision: {
      documentId: board.revision.documentId,
      revisionId: board.revision.revisionId,
      parentRevisionId: board.revision.parentRevisionId,
      ancestors: [...board.revision.ancestors],
      generation: board.revision.generation
    },
    camera: { x: board.camera.x, y: board.camera.y, zoom: board.camera.zoom },
    elements: board.elements.map(persistentElement)
  };
  return JSON.stringify(persistent);
}

export function isExternalContent(current: string, lastSaved: string, pendingWrite: string): boolean {
  return current !== lastSaved && current !== pendingWrite;
}
