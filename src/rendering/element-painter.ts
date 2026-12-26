import { NotePreview, noteBaseTitle } from "../assets/note-excerpt";
import { t } from "../i18n";
import { BoardNoteCard, BoardShape, BoardText, ScreenPoint } from "../model/types";
import { polylineMidpoint } from "../selection/geometry";
import { adaptInkColorForCanvas, isLightColor } from "./dark-theme-colors";

const CANVAS_FONT_FAMILY = `-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 24
): string[] {
  const lines: string[] = [];
  const safeMax = Math.max(12, maxWidth);
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    if (para.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const candidate = current + ch;
      if (current && ctx.measureText(candidate).width > safeMax) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = candidate;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
  }
  return lines;
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;
function getTextMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx !== undefined) return cachedMeasureCtx;
  if (typeof document === "undefined") {
    cachedMeasureCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    cachedMeasureCtx = canvas.getContext("2d");
  } catch {
    cachedMeasureCtx = null;
  }
  return cachedMeasureCtx;
}

function estimateWrapLineCount(text: string, maxWidth: number, fontSize: number, maxLines: number): number {
  const safeMax = Math.max(12, maxWidth);
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  let lines = 0;
  for (const para of paragraphs) {
    if (lines >= maxLines) break;
    if (para.length === 0) {
      lines += 1;
      continue;
    }
    let width = 0;
    let hasChar = false;
    for (let i = 0; i < para.length; i++) {
      const ch = para[i];
      const cw = ch.charCodeAt(0) > 0x2e80 ? fontSize : fontSize * 0.58;
      if (hasChar && width + cw > safeMax) {
        lines += 1;
        if (lines >= maxLines) break;
        width = cw;
      } else {
        width += cw;
        hasChar = true;
      }
    }
    if (hasChar && lines < maxLines) lines += 1;
  }
  return Math.max(1, lines);
}

export function measureTextElementRequiredHeight(
  item: Pick<BoardText, "width" | "height" | "fontSize" | "variant">,
  text: string,
  ctx?: CanvasRenderingContext2D | null
): number {
  if (!text.trim()) return item.height;
  const isSticky = item.variant === "sticky";
  const pad = isSticky ? 18 : 8;
  const fontSize = Math.max(10, Math.min(96, item.fontSize));
  const lineHeight = fontSize * (isSticky ? 1.48 : 1.42);
  const innerW = Math.max(12, item.width - pad * 2);
  const measureCtx = ctx !== undefined ? ctx : getTextMeasureContext();
  let lineCount: number;
  if (measureCtx) {
    measureCtx.font = `${isSticky ? "500" : "400"} ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    lineCount = Math.max(1, wrapCanvasText(measureCtx, text, innerW, 400).length);
  } else {
    lineCount = estimateWrapLineCount(text, innerW, fontSize, 400);
  }
  return Math.min(4000, Math.ceil(pad * 2 + lineCount * lineHeight));
}

export function drawTextElement(
  ctx: CanvasRenderingContext2D,
  item: BoardText,
  hideTextForEditor = false,
  darkCanvas = false
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const isSticky = item.variant === "sticky";
  const pad = isSticky ? 18 : 8;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);

  if (isSticky) {
    // Tactile Apple Freeform sticky note elevation + subtle warm lighting
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.13)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.fillStyle = item.backgroundColor ?? "#fff3a3";
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, -hh, 0, hh);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0.24)");
    sheen.addColorStop(0.55, "rgba(255, 255, 255, 0)");
    sheen.addColorStop(1, "rgba(0, 0, 0, 0.045)");
    ctx.fillStyle = sheen;
    ctx.fillRect(-hw, -hh, item.width, item.height);

    // Subtle top specular highlight edge
    ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 0.5);
    ctx.lineTo(hw - 2, -hh + 0.5);
    ctx.stroke();
    ctx.restore();

    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 6);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.07)";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (item.backgroundColor) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.06)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.fillStyle = item.backgroundColor;
    ctx.fill();
    ctx.restore();
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.strokeStyle = "rgba(60, 60, 67, 0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (!item.text.trim() && !hideTextForEditor) {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = darkCanvas ? "rgba(235, 235, 245, 0.28)" : "rgba(60, 60, 67, 0.30)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!hideTextForEditor) {
    const isPlaceholder = item.text.trim().length === 0;
    const content = isPlaceholder ? (isSticky ? t("canvas.placeholder.sticky") : t("canvas.placeholder.text")) : item.text;
    const fontSize = Math.max(10, Math.min(96, item.fontSize));
    const lineHeight = fontSize * (isSticky ? 1.48 : 1.42);
    ctx.save();
    roundedRectPath(ctx, -hw + 2, -hh + 2, Math.max(1, item.width - 4), Math.max(1, item.height - 4), isSticky ? 5 : 8);
    ctx.clip();
    ctx.font = `${isSticky ? "500" : "400"} ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const textInk = isSticky
      ? item.color
      : item.backgroundColor
        ? (isLightColor(item.backgroundColor) ? item.color : adaptInkColorForCanvas(item.color, true))
        : adaptInkColorForCanvas(item.color, darkCanvas);
    ctx.fillStyle = isPlaceholder
      ? (darkCanvas && !isSticky && (!item.backgroundColor || !isLightColor(item.backgroundColor)) ? "rgba(235, 235, 245, 0.45)" : "rgba(60, 60, 67, 0.42)")
      : textInk;
    const innerW = Math.max(12, item.width - pad * 2);
    const maxLines = Math.max(1, Math.floor((item.height - pad * 2) / lineHeight) + 1);
    const lines = wrapCanvasText(ctx, content, innerW, maxLines);
    let y = -hh + pad;
    for (const line of lines) {
      if (y > hh - 4) break;
      ctx.fillText(line, -hw + pad, y);
      y += lineHeight;
    }
    ctx.restore();
  }

  ctx.restore();
}

export function drawNoteCardElement(
  ctx: CanvasRenderingContext2D,
  item: BoardNoteCard,
  preview?: NotePreview,
  darkCanvas = false
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const pad = 16;
  const radius = 16;
  const isMissing = Boolean(preview?.missing);
  const accent = isMissing ? (darkCanvas ? "#ff9f0a" : "#ff9500") : (darkCanvas ? "#0a84ff" : "#007aff");

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);

  // Elevated Apple Freeform Link Card surface
  ctx.save();
  ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.36)" : "rgba(0, 0, 0, 0.11)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 7;
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.fillStyle = darkCanvas ? "#2c2c30" : "#ffffff";
  ctx.fill();
  ctx.restore();

  // Clip interior for header band, body and footer strip
  ctx.save();
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.clip();

  // Soft tinted header band (replaces harsh solid bar)
  const headerH = 46;
  ctx.fillStyle = isMissing
    ? (darkCanvas ? "rgba(255, 159, 10, 0.16)" : "rgba(255, 149, 0, 0.09)")
    : (darkCanvas ? "rgba(10, 132, 255, 0.16)" : "rgba(0, 122, 255, 0.065)");
  ctx.fillRect(-hw, -hh, item.width, headerH);

  // Bottom hairline under header band
  ctx.strokeStyle = isMissing
    ? (darkCanvas ? "rgba(255, 159, 10, 0.28)" : "rgba(255, 149, 0, 0.16)")
    : (darkCanvas ? "rgba(10, 132, 255, 0.26)" : "rgba(0, 122, 255, 0.12)");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh + headerH - 0.5);
  ctx.lineTo(hw, -hh + headerH - 0.5);
  ctx.stroke();

  // Rounded app badge with white vector document glyph
  const badgeSize = 26;
  const badgeX = -hw + 12;
  const badgeY = -hh + (headerH - badgeSize) / 2;
  roundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 7);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.45;
  roundedRectPath(ctx, badgeX + 7, badgeY + 5.5, 12, 15, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(badgeX + 9.5, badgeY + 10.5);
  ctx.lineTo(badgeX + 16.5, badgeY + 10.5);
  ctx.moveTo(badgeX + 9.5, badgeY + 14.5);
  ctx.lineTo(badgeX + 15, badgeY + 14.5);
  ctx.stroke();

  // Title
  const title = item.title || preview?.title || noteBaseTitle(item.path);
  ctx.font = `600 14.5px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const maxTitleW = Math.max(24, item.width - 78);
  const rawTitle = wrapCanvasText(ctx, title, maxTitleW, 1)[0] ?? title;
  const displayTitle = rawTitle.length < title.length ? `${rawTitle.slice(0, Math.max(1, rawTitle.length - 1))}…` : rawTitle;
  ctx.fillText(displayTitle, badgeX + badgeSize + 9, -hh + headerH / 2 + 0.5);

  // Subtle open-link arrow cue (↗) on the right
  ctx.font = `600 13px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = isMissing
    ? (darkCanvas ? "rgba(255, 159, 10, 0.88)" : "rgba(178, 94, 0, 0.78)")
    : (darkCanvas ? "rgba(10, 132, 255, 0.88)" : "rgba(0, 122, 255, 0.72)");
  ctx.textAlign = "right";
  ctx.fillText("↗", hw - 13, -hh + headerH / 2 + 0.5);

  // Body excerpt
  ctx.font = `400 12.5px ${CANVAS_FONT_FAMILY}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (isMissing) {
    ctx.fillStyle = darkCanvas ? "#ff9f0a" : "#b25e00";
    ctx.fillText(t("canvas.noteMissing"), -hw + pad, -hh + headerH + 12);
  } else {
    const excerpt = preview?.excerpt ?? t("canvas.noteLoading");
    ctx.fillStyle = darkCanvas ? "#c7c7cc" : "#3c3c43";
    const footerH = 26;
    const bodyMaxH = Math.max(18, item.height - headerH - footerH - 16);
    const bodyLines = wrapCanvasText(ctx, excerpt || t("canvas.noteEmpty"), Math.max(20, item.width - pad * 2), Math.max(1, Math.floor(bodyMaxH / 18.5)));
    let by = -hh + headerH + 11;
    for (const line of bodyLines) {
      if (by > hh - footerH - 6) break;
      ctx.fillText(line, -hw + pad, by);
      by += 18.5;
    }
  }

  // Soft frosted footer strip for vault path
  const footerH = 26;
  ctx.fillStyle = darkCanvas ? "rgba(255, 255, 255, 0.05)" : "rgba(60, 60, 67, 0.045)";
  ctx.fillRect(-hw, hh - footerH, item.width, footerH);
  ctx.font = `400 11px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = darkCanvas ? "rgba(235, 235, 245, 0.56)" : "rgba(60, 60, 67, 0.58)";
  ctx.textBaseline = "middle";
  const footerLines = wrapCanvasText(ctx, item.path, Math.max(20, item.width - pad * 2), 1);
  ctx.fillText(footerLines[0] ?? item.path, -hw + pad, hh - footerH / 2 + 0.5);

  ctx.restore();

  // Outer hairline border
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, radius);
  ctx.strokeStyle = isMissing
    ? (darkCanvas ? "rgba(255, 159, 10, 0.55)" : "rgba(255, 149, 0, 0.50)")
    : (darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.13)");
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

function drawOrthogonalConnector(
  ctx: CanvasRenderingContext2D,
  item: BoardShape,
  points: readonly ScreenPoint[],
  hideLabelForEditor: boolean,
  darkCanvas = false
): void {
  const strokeColor = adaptInkColorForCanvas(item.strokeColor, darkCanvas);
  ctx.save();
  ctx.globalAlpha = item.opacity ?? 1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = item.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (item.lineStyle === "dashed") ctx.setLineDash([7, 5]);

  const last = points[points.length - 1];
  let previous = points[points.length - 2];
  let dirX = last.x - previous.x;
  let dirY = last.y - previous.y;
  let length = Math.hypot(dirX, dirY);
  for (let index = points.length - 2; index >= 0 && length <= 1e-3; index -= 1) {
    previous = points[index];
    dirX = last.x - previous.x;
    dirY = last.y - previous.y;
    length = Math.hypot(dirX, dirY);
  }
  if (length <= 1e-3) {
    ctx.restore();
    return;
  }
  const ux = dirX / length;
  const uy = dirY / length;
  const headLen = Math.min(18, Math.max(13, item.strokeWidth * 4.4));
  const headHalfW = Math.max(6.5, item.strokeWidth * 2.5);
  const notch = { x: last.x - ux * headLen * 0.72, y: last.y - uy * headLen * 0.72 };

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length - 1; index += 1) ctx.lineTo(points[index].x, points[index].y);
  if (item.kind === "arrow") ctx.lineTo(notch.x, notch.y);
  else ctx.lineTo(last.x, last.y);
  ctx.stroke();

  if (item.kind === "arrow") {
    ctx.setLineDash([]);
    const perpX = -uy;
    const perpY = ux;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(last.x - ux * headLen + perpX * headHalfW, last.y - uy * headLen + perpY * headHalfW);
    ctx.lineTo(notch.x, notch.y);
    ctx.lineTo(last.x - ux * headLen - perpX * headHalfW, last.y - uy * headLen - perpY * headHalfW);
    ctx.closePath();
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }

  ctx.setLineDash([]);
  if (item.label && !hideLabelForEditor) {
    const mid = polylineMidpoint(points);
    const fontSize = item.labelFontSize ?? 14;
    ctx.font = `500 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const measured = ctx.measureText(item.label).width;
    const padX = Math.max(9, Math.round(fontSize * 0.65));
    const pw = Math.min(Math.max(38, measured + padX * 2), 420);
    const ph = Math.max(24, Math.round(fontSize * 1.65));
    ctx.save();
    ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    roundedRectPath(ctx, mid.x - pw / 2, mid.y - ph / 2, pw, ph, ph / 2);
    ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
    ctx.fill();
    ctx.restore();
    roundedRectPath(ctx, mid.x - pw / 2, mid.y - ph / 2, pw, ph, ph / 2);
    ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
    ctx.fillText(item.label, mid.x, mid.y + 0.5, pw - padX);
  }
  ctx.restore();
}

function drawContainerTitle(ctx: CanvasRenderingContext2D, item: BoardShape, darkCanvas = false): void {
  const title = item.label || t("canvas.groupDefault");
  const fontSize = item.labelFontSize ?? 13;
  ctx.font = `600 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
  const measured = ctx.measureText(title).width;
  const padX = Math.max(10, Math.round(fontSize * 0.72));
  const pw = Math.min(Math.max(44, measured + padX * 2), Math.max(44, item.width - 24));
  const ph = Math.max(24, Math.round(fontSize * 1.75));
  const x = -item.width / 2 + 12;
  const y = -item.height / 2 + 12;
  ctx.save();
  ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  roundedRectPath(ctx, x, y, pw, ph, ph / 2);
  ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
  ctx.fill();
  ctx.restore();
  roundedRectPath(ctx, x, y, pw, ph, ph / 2);
  ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, x + padX, y + ph / 2 + 0.5, Math.max(12, pw - padX * 2));
}

export function drawShapeElement(
  ctx: CanvasRenderingContext2D,
  item: BoardShape,
  hideLabelForEditor = false,
  orthoWorldPoints: readonly ScreenPoint[] | null = null,
  darkCanvas = false
): void {
  if (orthoWorldPoints && orthoWorldPoints.length >= 2 && (item.kind === "line" || item.kind === "arrow")) {
    drawOrthogonalConnector(ctx, item, orthoWorldPoints, hideLabelForEditor, darkCanvas);
    return;
  }

  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const dashed = item.lineStyle === "dashed" || (item.kind === "container" && item.lineStyle !== "solid");
  const capRy = Math.max(6, Math.min(hh * 0.3, item.width * 0.16));
  const strokeColor = adaptInkColorForCanvas(item.strokeColor, darkCanvas);

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  ctx.globalAlpha = item.opacity ?? 1;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = item.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dashed) ctx.setLineDash([7, 5]);

  const drawClosedFill = (): void => {
    if (!item.fillColor) return;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.075)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = item.fillColor;
    ctx.fill();
    ctx.restore();
  };

  if (item.kind === "rectangle") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, Math.min(14, item.width / 6, item.height / 6));
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "pill") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, Math.min(item.width, item.height) / 2);
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, Math.PI * 2);
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "diamond") {
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    drawClosedFill();
    ctx.stroke();
  } else if (item.kind === "cylinder") {
    const topY = -hh + capRy;
    const bottomY = hh - capRy;
    ctx.beginPath();
    ctx.moveTo(-hw, topY);
    ctx.lineTo(-hw, bottomY);
    ctx.ellipse(0, bottomY, Math.max(1, hw), capRy, 0, Math.PI, 0, true);
    ctx.lineTo(hw, topY);
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI, false);
    ctx.closePath();
    drawClosedFill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = item.fillColor ?? (darkCanvas ? "rgba(44, 44, 48, 0.72)" : "rgba(255, 255, 255, 0.9)");
    ctx.fill();
    ctx.fillStyle = darkCanvas ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.32)";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(0, topY, Math.max(1, hw), capRy, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (item.kind === "container") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 16);
    ctx.save();
    ctx.fillStyle = darkCanvas ? "rgba(10, 132, 255, 0.10)" : "rgba(0, 122, 255, 0.04)";
    ctx.fill();
    if (item.fillColor) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.restore();
    ctx.stroke();
  } else if (item.kind === "line") {
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.stroke();
  } else if (item.kind === "arrow") {
    const headLen = Math.min(item.width * 0.42, Math.max(13, item.strokeWidth * 4.4));
    const headHalfW = Math.min(Math.max(6.5, item.strokeWidth * 2.5), Math.max(9, hh));
    const notchX = hw - headLen * 0.72;
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(notchX, 0);
    ctx.stroke();

    // Sleek barbed chevron arrowhead
    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(hw - headLen, -headHalfW);
    ctx.lineTo(notchX, 0);
    ctx.lineTo(hw - headLen, headHalfW);
    ctx.closePath();
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }

  // Dashes must never leak into the label capsule or container title borders.
  ctx.setLineDash([]);

  if (item.kind === "container") {
    if (!hideLabelForEditor) drawContainerTitle(ctx, item, darkCanvas);
  } else if (item.label && !hideLabelForEditor) {
    const fontSize = item.labelFontSize ?? 14;
    ctx.font = `500 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (item.kind === "line" || item.kind === "arrow") {
      const measured = ctx.measureText(item.label).width;
      const padX = Math.max(9, Math.round(fontSize * 0.65));
      const pw = Math.min(Math.max(38, item.width), measured + padX * 2);
      const ph = Math.max(24, Math.round(fontSize * 1.65));
      ctx.save();
      ctx.shadowColor = darkCanvas ? "rgba(0, 0, 0, 0.34)" : "rgba(0, 0, 0, 0.08)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      roundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = darkCanvas ? "rgba(44, 44, 48, 0.94)" : "rgba(255, 255, 255, 0.96)";
      ctx.fill();
      ctx.restore();
      roundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.strokeStyle = darkCanvas ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 60, 67, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = darkCanvas ? "#f2f2f7" : "#1c1c1e";
      ctx.fillText(item.label, 0, 0.5, Math.max(12, pw - padX));
    } else {
      const labelCenterY = item.kind === "cylinder" ? capRy : 0;
      const lineH = Math.max(16, Math.round(fontSize * 1.38));
      const lines = wrapCanvasText(ctx, item.label, Math.max(20, item.width - 20), Math.max(1, Math.floor((item.height - 16) / lineH)));
      const totalH = lines.length * lineH;
      let ly = labelCenterY - totalH / 2 + lineH / 2;
      const hasLightFill = Boolean(item.fillColor && isLightColor(item.fillColor));
      ctx.fillStyle = hasLightFill ? "#1c1c1e" : (darkCanvas ? "#f2f2f7" : "#1c1c1e");
      for (const line of lines) {
        ctx.fillText(line, 0, ly);
        ly += lineH;
      }
    }
  }

  ctx.restore();
}
