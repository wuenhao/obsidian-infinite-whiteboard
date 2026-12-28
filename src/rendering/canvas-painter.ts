import { BoardElement, BoardImage, BrushConfig, BrushKind, PluginSettings, ScreenPoint, Stroke } from "../model/types";
import { Bounds, boxBottomCenterPoint, boxBottomRotationHandlePoint, boxCorners, boxHandlePoints, boxRotationHandlePoint, boxTopCenterPoint, handlePoints, isBoxElement, isLineLikeShape, lineEndpoints } from "../selection/geometry";
import { ImageEditMode, SelectionDragHud } from "../selection/controller";
import { AlignmentGuide } from "../selection/alignment-guides";
import { pressureOutline, pressureScale, smoothCenterline } from "./stroke-geometry";
import { strokeCompositeOperation } from "./stroke-paint";
import { ActiveStrokeCache, centerlineToPath, outlineToPath } from "./active-stroke-cache";

export function resolveBrushForStroke(stroke: Stroke, settings: PluginSettings): BrushConfig {
  if (stroke.brush) return stroke.brush;
  const kind: BrushKind = stroke.tool === "highlighter" ? "highlighter" : stroke.tool === "ballpoint" ? "ballpoint" : "pen";
  return {
    kind,
    color: stroke.color,
    size: stroke.size,
    opacity: stroke.opacity ?? (kind === "highlighter" ? 0.32 : 1),
    pressure: settings.brushes[kind].pressure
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
      path = outlineToPath(outline, brush.inkEngine === "classic");
    } else {
      const centerline = smoothCenterline(stroke.points);
      outlineCount = centerline.length;
      path = centerlineToPath(centerline);
    }
    if (isComplete) {
      if (strokePathCache.size >= 12000) {
        const oldest = strokePathCache.keys().next().value;
        if (oldest !== undefined) strokePathCache.delete(oldest);
      }
      strokePathCache.set(stroke.id, { pointCount: stroke.points.length, path });
    }
  }

  const composite = strokeCompositeOperation(brush.kind);
  const needsStateSave = brush.opacity < 0.999 || composite !== "source-over";
  if (needsStateSave) {
    ctx.save();
    ctx.globalAlpha = brush.opacity;
    ctx.globalCompositeOperation = composite;
  }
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
  if (needsStateSave) ctx.restore();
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
  const source = renderSource ?? image;
  const isCanvasSource = Boolean(
    source &&
    source !== image &&
    typeof (source as HTMLCanvasElement).width === "number" &&
    typeof (source as HTMLCanvasElement).height === "number" &&
    (source as HTMLCanvasElement).width > 0 &&
    (source as HTMLCanvasElement).height > 0
  );
  if (isCanvasSource || (image?.complete && image.naturalWidth)) {
    const srcW = isCanvasSource ? (source as HTMLCanvasElement).width : image!.naturalWidth;
    const srcH = isCanvasSource ? (source as HTMLCanvasElement).height : image!.naturalHeight;
    ctx.drawImage(
      source!,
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

function drawRoundedHandlePill(
  ctx: CanvasRenderingContext2D,
  center: ScreenPoint,
  width: number,
  height: number,
  angleDeg: number
): void {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(hw, hh);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angleDeg * Math.PI / 180);
  ctx.beginPath();
  ctx.moveTo(-hw + r, -hh);
  ctx.lineTo(hw - r, -hh);
  ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
  ctx.lineTo(hw, hh - r);
  ctx.quadraticCurveTo(hw, hh, hw - r, hh);
  ctx.lineTo(-hw + r, hh);
  ctx.quadraticCurveTo(-hw, hh, -hw, hh - r);
  ctx.lineTo(-hw, -hh + r);
  ctx.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawRotateGlyph(ctx: CanvasRenderingContext2D, center: ScreenPoint, zoom: number, active: boolean): void {
  const r = 4.6 / zoom;
  const startAngle = Math.PI * 0.24;
  const endAngle = Math.PI * 1.72;
  const ink = active ? "#007aff" : "#48484a";
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 1.25 / zoom;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(center.x, center.y, r, startAngle, endAngle, false);
  ctx.stroke();

  // Sleek filled triangular arrowhead aligned precisely along arc tangent
  const tx = center.x + Math.cos(endAngle) * r;
  const ty = center.y + Math.sin(endAngle) * r;
  const ux = -Math.sin(endAngle);
  const uy = Math.cos(endAngle);
  const nx = Math.cos(endAngle);
  const ny = Math.sin(endAngle);
  const fwd = 1.55 / zoom;
  const back = 1.55 / zoom;
  const halfW = 1.75 / zoom;
  ctx.beginPath();
  ctx.moveTo(tx + ux * fwd, ty + uy * fwd);
  ctx.lineTo(tx - ux * back + nx * halfW, ty - uy * back + ny * halfW);
  ctx.lineTo(tx - ux * back - nx * halfW, ty - uy * back - ny * halfW);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDragHudPill(ctx: CanvasRenderingContext2D, hud: SelectionDragHud, zoom: number): void {
  const fs = 12 / zoom;
  ctx.save();
  ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  const textW = ctx.measureText(hud.label).width;
  const padX = 8 / zoom;
  const pw = textW + padX * 2;
  const ph = 22 / zoom;
  const px = hud.point.x + 16 / zoom;
  const py = hud.point.y - ph - 14 / zoom;
  const r = ph / 2;
  ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
  ctx.shadowBlur = 8 / zoom;
  ctx.shadowOffsetY = 2 / zoom;
  ctx.fillStyle = hud.snapped ? "#007aff" : "rgba(28, 28, 30, 0.9)";
  ctx.beginPath();
  ctx.moveTo(px + r, py);
  ctx.lineTo(px + pw - r, py);
  ctx.quadraticCurveTo(px + pw, py, px + pw, py + r);
  ctx.lineTo(px + pw, py + ph - r);
  ctx.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
  ctx.lineTo(px + r, py + ph);
  ctx.quadraticCurveTo(px, py + ph, px, py + ph - r);
  ctx.lineTo(px, py + r);
  ctx.quadraticCurveTo(px, py, px + r, py);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(hud.label, px + pw / 2, py + ph / 2 + 0.5 / zoom);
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
  connectStartBounds: Bounds | null = null,
  dragHud: SelectionDragHud | null = null,
  attachTargetBounds: Bounds | null = null
): void {
  ctx.save();
  ctx.strokeStyle = "#007aff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([]);
  const hideForEditor = editingElementId !== null && selected.length === 1 && selected[0].id === editingElementId;
  if (attachTargetBounds) {
    const pad = 5 / zoom;
    const x = attachTargetBounds.minX - pad;
    const y = attachTargetBounds.minY - pad;
    const w = attachTargetBounds.maxX - attachTargetBounds.minX + pad * 2;
    const h = attachTargetBounds.maxY - attachTargetBounds.minY + pad * 2;
    ctx.save();
    ctx.strokeStyle = "rgba(52, 199, 89, 0.28)";
    ctx.lineWidth = 8 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = "#34c759";
    ctx.lineWidth = 2.4 / zoom;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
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
  const singleLine = selected.length === 1 && isLineLikeShape(selected[0]) && !selected[0].locked ? selected[0] : null;
  if (singleLine && !hideForEditor) {
    const poly = selectedOrthoPolyline && selectedOrthoPolyline.length >= 2 ? selectedOrthoPolyline : null;
    const endpoints = lineEndpoints(singleLine, poly);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0, 122, 255, 0.24)";
    ctx.lineWidth = 8 / zoom;
    ctx.beginPath();
    if (poly) {
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i].x, poly[i].y);
    } else {
      ctx.moveTo(endpoints.start.x, endpoints.start.y);
      ctx.lineTo(endpoints.end.x, endpoints.end.y);
    }
    ctx.stroke();
    ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = 2 / zoom;
    ctx.strokeStyle = "#007aff";
    ctx.fillStyle = "#ffffff";
    for (const pt of [endpoints.start, endpoints.end]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (bounds && !hideForEditor) {
    const editableImage = selected.length === 1 && selected[0].type === "image" && !selected[0].locked ? selected[0] : null;
    const rotatableBox = selected.length === 1 && isBoxElement(selected[0]) && !selected[0].locked ? selected[0] : null;
    const activeEditMode = editMode === "crop" && editableImage ? "crop" : editMode === "rotate" && rotatableBox ? "rotate" : null;
    if (rotatableBox) {
      const corners = boxCorners(rotatableBox);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    }
    if (selected.length > 0 && selected.every((element) => !element.locked)) {
      if (editableImage && activeEditMode === "crop") {
        ctx.save();
        const cx = editableImage.x + editableImage.width / 2;
        const cy = editableImage.y + editableImage.height / 2;
        const hw = editableImage.width / 2;
        const hh = editableImage.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate(editableImage.rotation * Math.PI / 180);

        // Rule-of-thirds composition grid while actively cropping
        if (dragView?.kind === "crop") {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
          ctx.lineWidth = 1 / zoom;
          ctx.beginPath();
          for (const f of [-1 / 6, 1 / 6]) {
            ctx.moveTo(editableImage.width * f, -hh);
            ctx.lineTo(editableImage.width * f, hh);
            ctx.moveTo(-hw, editableImage.height * f);
            ctx.lineTo(hw, editableImage.height * f);
          }
          ctx.stroke();
        }

        // Dashed active crop frame
        ctx.strokeStyle = "#007aff";
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.strokeRect(-hw, -hh, editableImage.width, editableImage.height);
        ctx.setLineDash([]);

        // Crisp Apple Photos / Freeform corner L-brackets & edge bars
        const arm = Math.min(22 / zoom, hw * 0.45, hh * 0.45);
        const edgeBar = Math.min(22 / zoom, Math.min(editableImage.width, editableImage.height) * 0.35);
        const drawBrackets = (stroke: string, width: number): void => {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          // 4 corner L-brackets
          ctx.moveTo(-hw, -hh + arm); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + arm, -hh);
          ctx.moveTo(hw - arm, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + arm);
          ctx.moveTo(hw, hh - arm); ctx.lineTo(hw, hh); ctx.lineTo(hw - arm, hh);
          ctx.moveTo(-hw + arm, hh); ctx.lineTo(-hw, hh); ctx.lineTo(-hw, hh - arm);
          // 4 edge midpoint bars
          if (editableImage.width * zoom >= 56) {
            ctx.moveTo(-edgeBar / 2, -hh); ctx.lineTo(edgeBar / 2, -hh);
            ctx.moveTo(-edgeBar / 2, hh); ctx.lineTo(edgeBar / 2, hh);
          }
          if (editableImage.height * zoom >= 56) {
            ctx.moveTo(-hw, -edgeBar / 2); ctx.lineTo(-hw, edgeBar / 2);
            ctx.moveTo(hw, -edgeBar / 2); ctx.lineTo(hw, edgeBar / 2);
          }
          ctx.stroke();
        };
        ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        drawBrackets("#ffffff", 6 / zoom);
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        drawBrackets("#007aff", 3 / zoom);
        ctx.restore();
      } else if (rotatableBox && !activeEditMode) {
        const pts = boxHandlePoints(rotatableBox);
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        // 4 rotated edge pill handles when the edge is wide/tall enough on screen
        if (rotatableBox.width * zoom >= 56) {
          drawRoundedHandlePill(ctx, pts.n, 18 / zoom, 5.5 / zoom, rotatableBox.rotation);
          drawRoundedHandlePill(ctx, pts.s, 18 / zoom, 5.5 / zoom, rotatableBox.rotation);
        }
        if (rotatableBox.height * zoom >= 56) {
          drawRoundedHandlePill(ctx, pts.e, 5.5 / zoom, 18 / zoom, rotatableBox.rotation);
          drawRoundedHandlePill(ctx, pts.w, 5.5 / zoom, 18 / zoom, rotatableBox.rotation);
        }
        // 4 rotated corner circular handles
        for (const corner of [pts.nw, pts.ne, pts.se, pts.sw]) {
          ctx.beginPath();
          ctx.arc(corner.x, corner.y, 5.5 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        // Direct bottom-centered rotation handle (Apple single-arc knob)
        const rotatingNow = dragView?.kind === "rotate";
        const bottomAnchor = boxBottomCenterPoint(rotatableBox);
        const rotatePt = boxBottomRotationHandlePoint(rotatableBox, 28 / zoom);
        const knobR = 10 / zoom;
        const stemDx = rotatePt.x - bottomAnchor.x;
        const stemDy = rotatePt.y - bottomAnchor.y;
        const stemLen = Math.max(0.001, Math.hypot(stemDx, stemDy));
        const stemEndX = rotatePt.x - (stemDx / stemLen) * knobR;
        const stemEndY = rotatePt.y - (stemDy / stemLen) * knobR;
        ctx.save();
        ctx.strokeStyle = rotatingNow ? "#007aff" : "rgba(0, 122, 255, 0.38)";
        ctx.lineWidth = 1.15 / zoom;
        ctx.beginPath();
        ctx.moveTo(bottomAnchor.x, bottomAnchor.y);
        ctx.lineTo(stemEndX, stemEndY);
        ctx.stroke();
        ctx.shadowColor = "rgba(0, 0, 0, 0.14)";
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 1.5;
        ctx.lineWidth = (rotatingNow ? 1.4 : 0.9) / zoom;
        ctx.strokeStyle = rotatingNow ? "#007aff" : "rgba(60, 60, 67, 0.14)";
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(rotatePt.x, rotatePt.y, knobR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawRotateGlyph(ctx, rotatePt, zoom, rotatingNow);
      } else if (!activeEditMode) {
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.lineWidth = 1.75 / zoom;
        for (const point of Object.values(handlePoints(bounds))) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 6 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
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
  ctx.setLineDash([]);
  if (dragHud) drawDragHudPill(ctx, dragHud, zoom);
  ctx.restore();
}
