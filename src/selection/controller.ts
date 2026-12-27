import { deepClone } from "../model/clone";
import { t } from "../i18n";
import { BoardElement, BoardShape, BoxElement, ScreenPoint, SelectionMode } from "../model/types";
import {
  BoxResizeHandle,
  Bounds,
  ImageCropHandle,
  ResizeHandle,
  boxBottomRotationHandlePoint,
  boxHandlePoints,
  boxRotationHandlePoint,
  elementIntersectsLasso,
  elementIntersectsBounds,
  handlePoints,
  hitTestElement,
  imageCropHandlePoints,
  isBoxElement,
  isLineLikeShape,
  lineEndpoints,
  orthogonalConnectorPolylines,
  resizeBoxFromHandle,
  scaleElementFromAnchor,
  syncConnectorGeometry,
  translateElement,
  unionBounds,
  updateLineEndpoint
} from "./geometry";
import { cropImageFromHandle, rotateBoxFromBottomHandle, rotateBoxToPoint } from "./operations";

export type ImageEditMode = "crop" | "rotate" | null;

export interface SelectionDragHud {
  label: string;
  snapped: boolean;
  point: ScreenPoint;
}

export interface SelectionDragView {
  kind: "move" | "resize" | "crop" | "rotate" | "endpoint" | "lasso" | "marquee";
  lasso: readonly ScreenPoint[];
}

export interface SelectionEdit {
  before: BoardElement[];
  after: BoardElement[];
}

type SelectionDrag = {
  pointerId: number;
  kind: "move" | "resize" | "crop" | "rotate" | "endpoint" | "lasso" | "marquee";
  start: ScreenPoint;
  current: ScreenPoint;
  handle?: ResizeHandle;
  boxHandle?: BoxResizeHandle;
  imageHandle?: ImageCropHandle;
  rotateAnchor?: "top" | "bottom";
  endpoint?: "start" | "end";
  attachTargetId?: string | null;
  hud?: SelectionDragHud | null;
  originals: Map<string, BoardElement>;
  baseSelection: Set<string>;
  lasso: ScreenPoint[];
  changed: boolean;
  touchFriendly: boolean;
};

export class SelectionController {
  private ids = new Set<string>();
  private drag: SelectionDrag | null = null;
  private imageEditMode: ImageEditMode = null;
  private connectorPolylines: Map<string, ScreenPoint[]> | null = null;

  get dragHud(): SelectionDragHud | null {
    return this.drag?.hud ?? null;
  }

  get endpointAttachTargetId(): string | null {
    return this.drag?.kind === "endpoint" ? (this.drag.attachTargetId ?? null) : null;
  }

  get lastStartedOnBottomRotateHandle(): boolean {
    return this.drag?.kind === "rotate" && this.drag.rotateAnchor === "bottom";
  }

  getActiveMoveDelta(): { dx: number; dy: number; originals: ReadonlyMap<string, BoardElement> } | null {
    if (!this.drag || this.drag.kind !== "move" || !this.drag.changed) return null;
    return {
      dx: this.drag.current.x - this.drag.start.x,
      dy: this.drag.current.y - this.drag.start.y,
      originals: this.drag.originals
    };
  }

  /** World-space drag origin, used by magnetic alignment while moving. */
  get dragStart(): ScreenPoint | null {
    return this.drag?.start ?? null;
  }

  /** Union bounds of the pre-drag originals for the active gesture. */
  dragOriginalBounds(): Bounds | null {
    if (!this.drag) return null;
    return unionBounds([...this.drag.originals.values()]);
  }

  private polylineFor(allElements: readonly BoardElement[], element: BoardElement): readonly ScreenPoint[] | null {
    if (element.type !== "shape" || element.routing !== "orthogonal" || !element.startElementId || !element.endElementId) return null;
    if (!this.connectorPolylines) this.connectorPolylines = orthogonalConnectorPolylines(allElements);
    return this.connectorPolylines.get(element.id) ?? null;
  }

  get selectedIds(): ReadonlySet<string> {
    return this.ids;
  }

  get activePointerId(): number | null {
    return this.drag?.pointerId ?? null;
  }

  get dragView(): SelectionDragView | null {
    return this.drag ? { kind: this.drag.kind, lasso: this.drag.lasso } : null;
  }

  get editMode(): ImageEditMode {
    return this.imageEditMode;
  }

  setImageEditMode(mode: ImageEditMode): void {
    this.imageEditMode = mode;
    this.drag = null;
  }

  toggleImageEditMode(mode: Exclude<ImageEditMode, null>): void {
    this.setImageEditMode(this.imageEditMode === mode ? null : mode);
  }

  setSelected(ids: Iterable<string>): void {
    const next = new Set(ids);
    const changed = next.size !== this.ids.size || [...next].some((id) => !this.ids.has(id));
    this.ids = next;
    if (changed || this.ids.size !== 1) this.imageEditMode = null;
  }

  expandSelected(elements: BoardElement[], extraIds: Iterable<string>): void {
    let added = false;
    for (const id of extraIds) {
      if (!this.ids.has(id)) {
        this.ids.add(id);
        added = true;
      }
    }
    if (!added) return;
    if (this.ids.size !== 1) this.imageEditMode = null;
    if (this.drag) {
      for (const element of elements) {
        if (this.ids.has(element.id) && !this.drag.originals.has(element.id)) {
          this.drag.originals.set(element.id, deepClone(element));
        }
      }
      this.drag.baseSelection = new Set(this.ids);
    }
  }

  clear(): void {
    this.ids.clear();
    this.drag = null;
    this.imageEditMode = null;
    this.connectorPolylines = null;
  }

  selected(elements: BoardElement[]): BoardElement[] {
    if (this.ids.size === 0) return [];
    return elements.filter((element) => this.ids.has(element.id));
  }

  bounds(elements: BoardElement[]): Bounds | null {
    return unionBounds(this.selected(elements));
  }

  transferPointer(pointerId: number): void {
    if (this.drag) this.drag.pointerId = pointerId;
  }

  start(elements: BoardElement[], hitCandidates: readonly BoardElement[], pointerId: number, world: ScreenPoint, zoom: number, additive: boolean, mode: SelectionMode = "lasso", touchFriendly = false): void {
    this.connectorPolylines = null;
    const handleTol = (touchFriendly ? 22 : 14) / zoom;
    const selectedImage = this.singleEditableImage(elements);
    const rotatableBox = this.singleRotatableBox(elements);
    const singleLine = this.singleEditableLine(elements);
    const imageHandle = selectedImage && this.imageEditMode === "crop" ? this.imageCropHandleAt(selectedImage, world, zoom, handleTol) : null;
    const topRotationHit = rotatableBox && !isLineLikeShape(rotatableBox) && this.imageEditMode === "rotate" && this.boxRotationHandleAt(rotatableBox, world, zoom, handleTol);
    const bottomRotationHit = rotatableBox && !isLineLikeShape(rotatableBox) && !imageHandle && !topRotationHit && this.imageEditMode !== "crop" && this.boxBottomRotationHandleAt(rotatableBox, world, zoom, handleTol);
    const rotationAnchor: "top" | "bottom" | undefined = topRotationHit ? "top" : bottomRotationHit ? "bottom" : undefined;
    const endpointHit = !imageHandle && !rotationAnchor && singleLine ? this.lineEndpointAt(singleLine, world, handleTol, elements) : null;
    const boxHandleHit = !imageHandle && !rotationAnchor && !endpointHit && rotatableBox && !isLineLikeShape(rotatableBox)
      ? this.singleBoxResizeHandleAt(rotatableBox, world, zoom, handleTol)
      : null;
    const handle = imageHandle || rotationAnchor || endpointHit || boxHandleHit || singleLine ? null : this.resizeHandleAt(elements, world, zoom, handleTol);
    const hit = imageHandle ? selectedImage
      : rotationAnchor ? rotatableBox
        : endpointHit ? singleLine
          : boxHandleHit ? rotatableBox
            : handle ? this.selected(elements)[0]
              : this.hitElement(hitCandidates, world, zoom, elements);
    if (hit && !this.ids.has(hit.id)) {
      if (!additive) this.ids.clear();
      this.ids.add(hit.id);
    } else if (hit && additive) {
      this.ids.delete(hit.id);
      this.drag = null;
      this.imageEditMode = null;
      return;
    }
    if (this.ids.size !== 1 || (hit && rotatableBox && hit.id !== rotatableBox.id)) this.imageEditMode = null;
    const originals = new Map<string, BoardElement>();
    for (const element of this.selected(elements)) originals.set(element.id, deepClone(element));
    this.drag = {
      pointerId,
      kind: imageHandle ? "crop"
        : rotationAnchor ? "rotate"
          : endpointHit ? "endpoint"
            : (boxHandleHit || handle) ? "resize"
              : hit ? "move"
                : mode === "rectangle" ? "marquee" : "lasso",
      start: world,
      current: world,
      handle: handle ?? undefined,
      boxHandle: boxHandleHit ?? undefined,
      imageHandle: imageHandle ?? undefined,
      rotateAnchor: rotationAnchor,
      endpoint: endpointHit ?? undefined,
      attachTargetId: null,
      hud: null,
      originals,
      baseSelection: additive ? new Set(this.ids) : new Set<string>(),
      lasso: [world],
      changed: false,
      touchFriendly
    };
    if (!hit && !additive) this.ids.clear();
  }

  update(elements: BoardElement[], point: ScreenPoint, zoom: number, selectionCandidates: readonly BoardElement[] = elements, modifiers?: { shiftKey?: boolean }): boolean {
    const drag = this.drag;
    if (!drag) return false;
    this.connectorPolylines = null;
    drag.current = point;
    if (drag.kind === "lasso" || drag.kind === "marquee") {
      const previous = drag.lasso[drag.lasso.length - 1];
      if (drag.kind === "marquee") drag.lasso = [drag.start, point];
      else if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 2 / zoom) drag.lasso.push(point);
      const selected = new Set(drag.baseSelection);
      const bounds = {
        minX: Math.min(drag.start.x, point.x),
        minY: Math.min(drag.start.y, point.y),
        maxX: Math.max(drag.start.x, point.x),
        maxY: Math.max(drag.start.y, point.y)
      };
      for (const element of selectionCandidates) {
        const polyline = this.polylineFor(elements, element);
        if (drag.kind === "marquee" ? elementIntersectsBounds(element, bounds, polyline) : elementIntersectsLasso(element, drag.lasso, polyline)) selected.add(element.id);
      }
      this.ids = selected;
      return false;
    }
    const deadzone = drag.kind === "move"
      ? (drag.touchFriendly ? 8 : 5) / zoom
      : 0.4 / zoom;
    if (!drag.changed && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < deadzone) return false;
    const editable = this.selected(elements).filter((element) => !element.locked);
    if (!editable.length) return false;
    drag.changed = true;
    if (drag.kind === "crop" && editable.length === 1 && editable[0].type === "image") {
      const source = drag.originals.get(editable[0].id);
      if (!source || source.type !== "image" || !drag.imageHandle) return false;
      const next = cropImageFromHandle(source, drag.imageHandle, point, 24 / zoom);
      Object.assign(editable[0], next);
      drag.hud = { label: `${Math.round(editable[0].width)} × ${Math.round(editable[0].height)}`, snapped: false, point };
    } else if (drag.kind === "rotate" && editable.length === 1 && isBoxElement(editable[0])) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isBoxElement(source)) return false;
      if (drag.rotateAnchor === "bottom") {
        const res = rotateBoxFromBottomHandle(source, point, { shiftKey: modifiers?.shiftKey });
        Object.assign(editable[0], res.box);
        drag.hud = { label: `${res.angle}°`, snapped: res.snapped, point };
      } else {
        const next = rotateBoxToPoint(source, point);
        Object.assign(editable[0], next);
        drag.hud = { label: `${Math.round(next.rotation) % 360}°`, snapped: false, point };
      }
    } else if (drag.kind === "endpoint" && editable.length === 1 && isLineLikeShape(editable[0]) && drag.endpoint) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isLineLikeShape(source)) return false;
      const shape = editable[0];
      const otherBoundId = drag.endpoint === "start" ? source.endElementId : source.startElementId;
      // While dragging an endpoint, detach temporary orthogonal routing so the line follows the pointer cleanly.
      shape.routing = undefined;
      const res = updateLineEndpoint(shape, source, drag.endpoint, point, { shiftKey: modifiers?.shiftKey });
      let attachTarget: string | null = null;
      for (let i = elements.length - 1; i >= 0; i -= 1) {
        const cand = elements[i];
        if (cand.id === shape.id || cand.locked || cand.type === "stroke" || isLineLikeShape(cand) || cand.id === otherBoundId) continue;
        if (hitTestElement(cand, point, 10 / zoom)) {
          attachTarget = cand.id;
          break;
        }
      }
      drag.attachTargetId = attachTarget;
      drag.hud = {
        label: attachTarget ? t("selection.snapConnector") : `${res.length}px · ${res.angle}°`,
        snapped: Boolean(attachTarget) || res.snapped,
        point
      };
    } else if (drag.kind === "resize" && drag.boxHandle && editable.length === 1 && isBoxElement(editable[0])) {
      const source = drag.originals.get(editable[0].id);
      if (!source || !isBoxElement(source)) return false;
      const lockAspect = editable[0].type === "image" ? !modifiers?.shiftKey : Boolean(modifiers?.shiftKey);
      resizeBoxFromHandle(editable[0], source, drag.boxHandle, point, { lockAspect });
      drag.hud = { label: `${Math.round(editable[0].width)} × ${Math.round(editable[0].height)}`, snapped: false, point };
    } else if (drag.kind === "resize" && drag.handle) {
      const originals = [...drag.originals.values()].filter((element) => !element.locked);
      const sourceBounds = unionBounds(originals);
      if (!sourceBounds) return false;
      const anchor = {
        x: drag.handle.includes("w") ? sourceBounds.maxX : sourceBounds.minX,
        y: drag.handle.includes("n") ? sourceBounds.maxY : sourceBounds.minY
      };
      const width = Math.max(1 / zoom, sourceBounds.maxX - sourceBounds.minX);
      const height = Math.max(1 / zoom, sourceBounds.maxY - sourceBounds.minY);
      const scale = Math.max(32 / zoom / Math.max(width, height), Math.hypot(point.x - anchor.x, point.y - anchor.y) / Math.hypot(width, height));
      for (const element of editable) {
        const source = drag.originals.get(element.id);
        if (source) scaleElementFromAnchor(element, source, anchor, scale);
      }
    } else {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      for (const element of editable) {
        const source = drag.originals.get(element.id);
        if (source) translateElement(element, source, dx, dy);
      }
    }
    return true;
  }

  finish(elements: BoardElement[], point: ScreenPoint, zoom: number, selectionCandidates: readonly BoardElement[] = elements, modifiers?: { shiftKey?: boolean }): SelectionEdit | null {
    if (!this.drag) return null;
    this.connectorPolylines = null;
    this.update(elements, point, zoom, selectionCandidates, modifiers);
    const drag = this.drag;
    this.drag = null;
    if (!drag.changed) return null;
    if (drag.kind === "endpoint" && drag.endpoint) {
      const selected = this.selected(elements);
      if (selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked) {
        const shape = selected[0];
        const orig = drag.originals.get(shape.id);
        const origRouting = orig && isLineLikeShape(orig) ? orig.routing : undefined;
        if (drag.endpoint === "start") shape.startElementId = drag.attachTargetId ?? undefined;
        else shape.endElementId = drag.attachTargetId ?? undefined;
        if (shape.startElementId && shape.endElementId && shape.startElementId !== shape.endElementId) {
          const startEl = elements.find((el) => el.id === shape.startElementId);
          const endEl = elements.find((el) => el.id === shape.endElementId);
          if (startEl && endEl) {
            shape.routing = origRouting ?? "orthogonal";
            const synced = syncConnectorGeometry(shape, startEl, endEl);
            Object.assign(shape, synced);
          } else {
            shape.routing = undefined;
          }
        } else {
          shape.routing = undefined;
        }
      }
    }
    return {
      before: [...drag.originals.values()].map((element) => deepClone(element)),
      after: this.selected(elements).map((element) => deepClone(element))
    };
  }

  cancel(elements: BoardElement[]): boolean {
    if (!this.drag) return false;
    const drag = this.drag;
    this.drag = null;
    this.connectorPolylines = null;
    if (!drag.changed) return false;
    for (const element of elements) {
      const original = drag.originals.get(element.id);
      if (original) Object.assign(element, deepClone(original));
    }
    return true;
  }

  private resizeHandleAt(elements: BoardElement[], point: ScreenPoint, zoom: number, tolerance = 14 / zoom): ResizeHandle | null {
    const selected = this.selected(elements);
    if (!selected.length || selected.some((element) => element.locked)) return null;
    const bounds = unionBounds(selected);
    if (!bounds) return null;
    for (const [handle, position] of Object.entries(handlePoints(bounds)) as Array<[ResizeHandle, ScreenPoint]>) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }

  private singleBoxResizeHandleAt(box: BoxElement, point: ScreenPoint, zoom: number, tolerance: number): BoxResizeHandle | null {
    const pts = boxHandlePoints(box);
    const corners: BoxResizeHandle[] = ["nw", "ne", "se", "sw"];
    for (const handle of corners) {
      if (Math.hypot(point.x - pts[handle].x, point.y - pts[handle].y) <= tolerance) return handle;
    }
    const edges: BoxResizeHandle[] = [];
    if (box.width * zoom >= 56) edges.push("n", "s");
    if (box.height * zoom >= 56) edges.push("e", "w");
    for (const handle of edges) {
      if (Math.hypot(point.x - pts[handle].x, point.y - pts[handle].y) <= tolerance) return handle;
    }
    return null;
  }

  private singleEditableImage(elements: BoardElement[]) {
    const selected = this.selected(elements);
    return selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
  }

  private singleRotatableBox(elements: BoardElement[]): BoxElement | null {
    const selected = this.selected(elements);
    return selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked ? selected[0] : null;
  }

  private singleEditableLine(elements: BoardElement[]): BoardShape | null {
    const selected = this.selected(elements);
    return selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked ? selected[0] : null;
  }

  private lineEndpointAt(shape: BoardShape, point: ScreenPoint, tolerance: number, allElements: readonly BoardElement[]): "start" | "end" | null {
    const endpoints = lineEndpoints(shape, this.polylineFor(allElements, shape));
    const dStart = Math.hypot(point.x - endpoints.start.x, point.y - endpoints.start.y);
    const dEnd = Math.hypot(point.x - endpoints.end.x, point.y - endpoints.end.y);
    if (dStart <= tolerance && dStart <= dEnd) return "start";
    if (dEnd <= tolerance) return "end";
    return null;
  }

  private imageCropHandleAt(image: Extract<BoardElement, { type: "image" }>, point: ScreenPoint, zoom: number, tolerance = 14 / zoom): ImageCropHandle | null {
    for (const [handle, position] of Object.entries(imageCropHandlePoints(image)) as Array<[ImageCropHandle, ScreenPoint]>) {
      if (Math.hypot(point.x - position.x, point.y - position.y) <= tolerance) return handle;
    }
    return null;
  }

  private boxRotationHandleAt(box: BoxElement, point: ScreenPoint, zoom: number, tolerance = 14 / zoom): boolean {
    const position = boxRotationHandlePoint(box, 34 / zoom);
    return Math.hypot(point.x - position.x, point.y - position.y) <= tolerance;
  }

  private boxBottomRotationHandleAt(box: BoxElement, point: ScreenPoint, zoom: number, tolerance = 14 / zoom): boolean {
    const position = boxBottomRotationHandlePoint(box, 28 / zoom);
    return Math.hypot(point.x - position.x, point.y - position.y) <= tolerance;
  }

  private hitElement(candidates: readonly BoardElement[], point: ScreenPoint, zoom: number, allElements: readonly BoardElement[] = candidates): BoardElement | null {
    const tolerance = 8 / zoom;
    for (let index = candidates.length - 1; index >= 0; index--) {
      const element = candidates[index];
      if (hitTestElement(element, point, tolerance, this.polylineFor(allElements, element))) return element;
    }
    return null;
  }
}
