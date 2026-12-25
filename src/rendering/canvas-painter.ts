import { BoardElement, BoardImage, BrushConfig, BrushKind, PluginSettings, ScreenPoint, Stroke } from "../model/types";
import { boxCorners, boxRotationHandlePoint, boxTopCenterPoint, handlePoints, imageCropHandlePoints, isBoxElement } from "../selection/geometry";
import { ImageEditMode } from "../selection/controller";
import { AlignmentGuide } from "../selection/alignment-guides";
import { pressureOutline, pressureScale, smoothCenterline } from "./stroke-geometry";
import { strokeCompositeOperation } from "./stroke-paint";
import { ActiveStrokeCache, centerlineToPath, outlineToPath } from "./active-stroke-cache";

export function resolveBrushForStroke(stroke: Stroke, settings: PluginSettings): BrushConfig {
  if (stroke.brush) return stroke.brush;
  const kind: BrushKind = stroke.tool === "highlighter" ? "highlighter" : stroke.tool === "ballpoint" ? "ballpoint" : "pen";
  return {
    ...settings.brushes[kind],
    kind,
    color: stroke.color,
    size: stroke.size,
    opacity: stroke.opacity ?? (kind === "highlighter" ? 0.32 : 1)
  };
}

export function drawStrokeElement(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  settings: PluginSettings,
  isComplete: boolean,
  strokePathCache: Map<string, { pointCount: number; path: Path2D }>,
  activeStrokeCache: ActiveStrokeCache | null
): number {
  if (stroke.points.length === 0) return 0;
  const brush = resolveBrushForStroke(stroke, settings);
  const isOutline = brush.kind !== "highlighter" && brush.pressure !== "off" && stroke.points.length > 1;
  let outlineCount = 0;

  if (!isComplete && activeStrokeCache && stroke.points.length > 1) {
    const resolved = activeStrokeCache.resolve(stroke, brush);
    outlineCount = resolved.outlineCount;
    ctx.save();
    ctx.globalAlpha = brush.opacity;
    ctx.globalCompositeOperation = strokeCompositeOperation(brush.kind);
    if (isOutline) {
      ctx.fillStyle = brush.color;
      for (const path of resolved.bakedPaths) ctx.fill(path);
      ctx.fill(resolved.tailPath);
    } else {
      ctx.strokeStyle = brush.color;
      ctx.lineWidth = brush.size;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const path of resolved.bakedPaths) ctx.stroke(path);
      ctx.stroke(resolved.tailPath);
    }
    ctx.restore();
    return outlineCount;
  }

  const cached = strokePathCache.get(stroke.id);
  let path: Path2D;
  if (isComplete && cached?.pointCount === stroke.points.length) {
    path = cached.path;
  } else {
    if (isOutline) {
      const outline = pressureOutline(stroke.points, brush.size, brush.pressure);
      outlineCount = outline.length;
      path = outlineToPath(outline);
    } else {
      const centerline = smoothCenterline(stroke.points);
      outlineCount = centerline.length;
      path = centerlineToPath(centerline);
    }
    if (isComplete) strokePathCache.set(stroke.id, { pointCount: stroke.points.length, path });
  }

  ctx.save();
  ctx.globalAlpha = brush.opacity;
  ctx.globalCompositeOperation = strokeCompositeOperation(brush.kind);
  if (isOutline) {
    ctx.fillStyle = brush.color;
    ctx.fill(path);
  } else if (stroke.points.length > 1) {
    ctx.strokeStyle = brush.color;
    ctx.lineWidth = brush.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fillStyle = brush.color;
    const pointScale = brush.pressure === "off" ? 1 : pressureScale(stroke.points[0].pressure, brush.pressure);
    ctx.beginPath();
    ctx.arc(stroke.points[0].x, stroke.points[0].y, brush.size * pointScale / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return outlineCount;
}

export function drawImageElement(
  ctx: CanvasRenderingContext2D,
  item: BoardImage,
  image: HTMLImageElement | undefined,
  renderSource?: CanvasImageSource
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  if (image?.complete && image.naturalWidth) {
    const source = renderSource ?? image;
    const srcW = source instanceof HTMLCanvasElement ? source.width : image.naturalWidth;
    const srcH = source instanceof HTMLCanvasElement ? source.height : image.naturalHeight;
    ctx.drawImage(
      source,
      srcW * item.crop.x,
      srcH * item.crop.y,
      srcW * item.crop.width,
      srcH * item.crop.height,
      -item.width / 2,
      -item.height / 2,
      item.width,
      item.height
    );
    ctx.restore();
    return;
  }
  ctx.fillStyle = "rgba(128, 128, 128, 0.12)";
  ctx.fillRect(-item.width / 2, -item.height / 2, item.width, item.height);
  ctx.restore();
}

export function drawEraserPreviewOverlay(
  ctx: CanvasRenderingContext2D,
  eraserPreview: ScreenPoint,
  eraserSize: number,
  zoom: number
): void {
  const radius = eraserSize / 2 / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.arc(eraserPreview.x, eraserPreview.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.fill();
  ctx.strokeStyle = "rgba(28, 28, 30, 0.72)";
  ctx.lineWidth = 1.25 / zoom;
  ctx.setLineDash([4 / zoom, 3 / zoom]);
  ctx.stroke();
  ctx.restore();
}

export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  selected: readonly BoardElement[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null,
  editMode: ImageEditMode | null,
  dragView: { kind: string; lasso: readonly ScreenPoint[] } | null,
  zoom: number,
  editingElementId: string | null = null,
  guides: readonly AlignmentGuide[] = [],
  selectedOrthoPolyline: readonly ScreenPoint[] | null = null,
  connectStartBounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null
): void {
  ctx.save();
  ctx.strokeStyle = "#007aff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([]);
  const hideForEditor = editingElementId !== null && selected.length === 1 && selected[0].id === editingElementId;
  if (connectStartBounds) {
    const pad = 5 / zoom;
    const x = connectStartBounds.minX - pad;
    const y = connectStartBounds.minY - pad;
    const w = connectStartBounds.maxX - connectStartBounds.minX + pad * 2;
    const h = connectStartBounds.maxY - connectStartBounds.minY + pad * 2;
    ctx.save();
    ctx.strokeStyle = "rgba(0, 122, 255, 0.28)";
    ctx.lineWidth = 7 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = "#007aff";
    ctx.lineWidth = 2.2 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
  if (selectedOrthoPolyline && selectedOrthoPolyline.length >= 2 && selected.length === 1 && !hideForEditor) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.24)";
    ctx.lineWidth = 8 / zoom;
    ctx.beginPath();
    ctx.moveTo(selectedOrthoPolyline[0].x, selectedOrthoPolyline[0].y);
    for (let i = 1; i < selectedOrthoPolyline.length; i += 1) {
      ctx.lineTo(selectedOrthoPolyline[i].x, selectedOrthoPolyline[i].y);
    }
    ctx.stroke();
    ctx.lineWidth = 1.75 / zoom;
    ctx.strokeStyle = "#007aff";
    ctx.fillStyle = "#ffffff";
    const endpoints = [selectedOrthoPolyline[0], selectedOrthoPolyline[selectedOrthoPolyline.length - 1]];
    for (const pt of endpoints) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (bounds && !hideForEditor) {
    const editableImage = selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
    const rotatableBox = selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked ? selected[0] : null;
    const activeEditMode = editMode === "crop" && editableImage ? "crop" : editMode === "rotate" && rotatableBox ? "rotate" : null;
    if (rotatableBox && activeEditMode) {
      const corners = boxCorners(rotatableBox);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    } else if (selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked) {
      const corners = boxCorners(selected[0]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    }
    if (selected.length > 0 && selected.every((element) => !element.locked)) {
      const points = editableImage && activeEditMode === "crop"
        ? Object.values(imageCropHandlePoints(editableImage))
        : activeEditMode === "rotate" ? [] : Object.values(handlePoints(bounds));
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
      ctx.lineWidth = 1.75 / zoom;
      for (const point of points) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 6 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      if (rotatableBox && activeEditMode === "rotate") {
        const top = boxTopCenterPoint(rotatableBox);
        const handle = boxRotationHandlePoint(rotatableBox, 34 / zoom);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(handle.x, handle.y);
        ctx.stroke();
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, 7.5 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  if (guides.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#007aff";
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.92;
    const tick = 4 / zoom;
    for (const guide of guides) {
      ctx.beginPath();
      if (guide.axis === "x") {
        ctx.moveTo(guide.value, guide.start);
        ctx.lineTo(guide.value, guide.end);
        ctx.moveTo(guide.value - tick, guide.start);
        ctx.lineTo(guide.value + tick, guide.start);
        ctx.moveTo(guide.value - tick, guide.end);
        ctx.lineTo(guide.value + tick, guide.end);
      } else {
        ctx.moveTo(guide.start, guide.value);
        ctx.lineTo(guide.end, guide.value);
        ctx.moveTo(guide.start, guide.value - tick);
        ctx.lineTo(guide.start, guide.value + tick);
        ctx.moveTo(guide.end, guide.value - tick);
        ctx.lineTo(guide.end, guide.value + tick);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  if (dragView?.kind === "lasso" && dragView.lasso.length > 1) {
    ctx.fillStyle = "rgba(0, 122, 255, 0.10)";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.9)";
    ctx.beginPath();
    ctx.moveTo(dragView.lasso[0].x, dragView.lasso[0].y);
    for (const point of dragView.lasso.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (dragView?.kind === "marquee" && dragView.lasso.length === 2) {
    const start = dragView.lasso[0];
    const end = dragView.lasso[1];
    ctx.fillStyle = "rgba(0, 122, 255, 0.08)";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.9)";
    ctx.fillRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
    ctx.strokeRect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  }
  ctx.restore();
}
