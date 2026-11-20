import { BoardElement, BoardImage, Stroke } from "./types";

/** Adding a persistent type makes every handler set a compile-time obligation. */
export interface ElementHandlers<Result> {
  stroke(element: Stroke): Result;
  image(element: BoardImage): Result;
}

export function visitElement<Result>(element: BoardElement, handlers: ElementHandlers<Result>): Result {
  switch (element.type) {
    case "stroke": return handlers.stroke(element);
    case "image": return handlers.image(element);
    default: return unsupported(element);
  }
}

function unsupported(element: never): never {
  throw new Error(`Unsupported persistent element: ${String((element as { type?: unknown }).type)}`);
}

export function referencedAssetPaths(element: BoardElement): readonly string[] {
  return visitElement(element, { stroke: () => [], image: image => [image.path] });
}
