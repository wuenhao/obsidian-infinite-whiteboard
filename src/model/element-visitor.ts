import { BoardElement, BoardImage, BoardNoteCard, BoardShape, BoardText, Stroke } from "./types";

/** Adding a persistent type makes every handler set a compile-time obligation. */
export interface ElementHandlers<Result> {
  stroke(element: Stroke): Result;
  image(element: BoardImage): Result;
  text(element: BoardText): Result;
  note(element: BoardNoteCard): Result;
  shape(element: BoardShape): Result;
}

export function visitElement<Result>(element: BoardElement, handlers: ElementHandlers<Result>): Result {
  switch (element.type) {
    case "stroke": return handlers.stroke(element);
    case "image": return handlers.image(element);
    case "text": return handlers.text(element);
    case "note": return handlers.note(element);
    case "shape": return handlers.shape(element);
    default: return unsupported(element);
  }
}

function unsupported(element: never): never {
  throw new Error(`Unsupported persistent element: ${String((element as { type?: unknown }).type)}`);
}

export function referencedAssetPaths(element: BoardElement): readonly string[] {
  return visitElement(element, {
    stroke: () => [],
    image: image => [image.path],
    text: () => [],
    note: () => [],
    shape: () => []
  });
}
