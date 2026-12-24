import { NotePreview, noteBaseTitle } from "../assets/note-excerpt";
import { BoardNoteCard, BoardShape, BoardText } from "../model/types";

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

export function drawTextElement(
  ctx: CanvasRenderingContext2D,
  item: BoardText,
  hideTextForEditor = false
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const isSticky = item.variant === "sticky";
  const pad = isSticky ? 16 : 8;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);

  if (isSticky) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.14)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 5;
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.fillStyle = item.backgroundColor ?? "#fff3a3";
    ctx.fill();
    ctx.restore();

    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 10);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (item.backgroundColor) {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 8);
    ctx.fillStyle = item.backgroundColor;
    ctx.fill();
  } else if (!item.text.trim() && !hideTextForEditor) {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, 8);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(60, 60, 67, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!hideTextForEditor) {
    const content = item.text.trim().length > 0 ? item.text : "双击输入文字";
    const isPlaceholder = item.text.trim().length === 0;
    const fontSize = Math.max(10, Math.min(96, item.fontSize));
    const lineHeight = fontSize * 1.42;
    ctx.save();
    roundedRectPath(ctx, -hw + 2, -hh + 2, Math.max(1, item.width - 4), Math.max(1, item.height - 4), isSticky ? 8 : 6);
    ctx.clip();
    ctx.font = `${isSticky ? "500" : "400"} ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = isPlaceholder ? "rgba(60, 60, 67, 0.45)" : item.color;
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
  preview?: NotePreview
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;
  const pad = 16;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);

  // Elevated Apple Freeform card surface
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.12)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, -hw, -hh, item.width, item.height, 14);
  ctx.strokeStyle = preview?.missing ? "rgba(255, 149, 0, 0.55)" : "rgba(60, 60, 67, 0.16)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Clip interior for accent bar and text
  ctx.save();
  roundedRectPath(ctx, -hw, -hh, item.width, item.height, 14);
  ctx.clip();

  // Top blue accent bar
  ctx.fillStyle = preview?.missing ? "#ff9500" : "#007aff";
  ctx.fillRect(-hw, -hh, item.width, 4);

  // Small document icon
  const iconX = -hw + pad;
  const iconY = -hh + 18;
  ctx.strokeStyle = preview?.missing ? "#ff9500" : "#007aff";
  ctx.lineWidth = 1.5;
  roundedRectPath(ctx, iconX, iconY, 13, 16, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(iconX + 3, iconY + 6);
  ctx.lineTo(iconX + 10, iconY + 6);
  ctx.moveTo(iconX + 3, iconY + 10);
  ctx.lineTo(iconX + 9, iconY + 10);
  ctx.stroke();

  // Title
  const title = item.title || preview?.title || noteBaseTitle(item.path);
  ctx.font = `600 15px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = "#1c1c1e";
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const titleLines = wrapCanvasText(ctx, title, Math.max(20, item.width - pad * 2 - 22), 1);
  ctx.fillText(titleLines[0] ?? title, iconX + 20, -hh + 18);

  // Divider
  ctx.strokeStyle = "rgba(60, 60, 67, 0.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-hw + pad, -hh + 44);
  ctx.lineTo(hw - pad, -hh + 44);
  ctx.stroke();

  // Body excerpt
  ctx.font = `400 12.5px ${CANVAS_FONT_FAMILY}`;
  if (preview?.missing) {
    ctx.fillStyle = "#b25e00";
    ctx.fillText("找不到笔记文件（可能已移动或删除）", -hw + pad, -hh + 54);
  } else {
    const excerpt = preview?.excerpt ?? "正在载入笔记预览…";
    ctx.fillStyle = "#3c3c43";
    const bodyMaxH = Math.max(18, item.height - 84);
    const bodyLines = wrapCanvasText(ctx, excerpt || "（空白笔记）", Math.max(20, item.width - pad * 2), Math.max(1, Math.floor(bodyMaxH / 18)));
    let by = -hh + 54;
    for (const line of bodyLines) {
      if (by > hh - 30) break;
      ctx.fillText(line, -hw + pad, by);
      by += 18;
    }
  }

  // Footer path
  ctx.font = `400 11px ${CANVAS_FONT_FAMILY}`;
  ctx.fillStyle = "rgba(60, 60, 67, 0.56)";
  const footerLines = wrapCanvasText(ctx, item.path, Math.max(20, item.width - pad * 2), 1);
  ctx.fillText(footerLines[0] ?? item.path, -hw + pad, hh - 22);

  ctx.restore();
  ctx.restore();
}

export function drawShapeElement(
  ctx: CanvasRenderingContext2D,
  item: BoardShape,
  hideLabelForEditor = false
): void {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  const hw = item.width / 2;
  const hh = item.height / 2;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(item.rotation * Math.PI / 180);
  ctx.globalAlpha = item.opacity ?? 1;
  ctx.strokeStyle = item.strokeColor;
  ctx.lineWidth = item.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (item.kind === "rectangle") {
    roundedRectPath(ctx, -hw, -hh, item.width, item.height, Math.min(12, item.width / 6, item.height / 6));
    if (item.fillColor) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (item.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, Math.PI * 2);
    if (item.fillColor) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (item.kind === "diamond") {
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    if (item.fillColor) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (item.kind === "line") {
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.stroke();
  } else if (item.kind === "arrow") {
    const headLen = Math.min(item.width * 0.4, Math.max(12, item.strokeWidth * 4));
    const headHalfW = Math.min(Math.max(6, item.strokeWidth * 2.4), Math.max(8, hh));
    const shaftEnd = hw - headLen * 0.72;
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(shaftEnd, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(hw - headLen, -headHalfW);
    ctx.lineTo(hw - headLen, headHalfW);
    ctx.closePath();
    ctx.fillStyle = item.strokeColor;
    ctx.fill();
  }

  if (item.label && !hideLabelForEditor) {
    const fontSize = 14;
    ctx.font = `500 ${fontSize}px ${CANVAS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (item.kind === "line" || item.kind === "arrow") {
      const measured = ctx.measureText(item.label).width;
      const pw = Math.min(Math.max(36, item.width), measured + 16);
      const ph = 24;
      roundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, 12);
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(60, 60, 67, 0.16)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#1c1c1e";
      ctx.fillText(item.label, 0, 0.5, pw - 10);
    } else {
      const lines = wrapCanvasText(ctx, item.label, Math.max(20, item.width - 20), Math.max(1, Math.floor((item.height - 16) / 20)));
      const totalH = lines.length * 20;
      let ly = -totalH / 2 + 10;
      ctx.fillStyle = "#1c1c1e";
      for (const line of lines) {
        ctx.fillText(line, 0, ly);
        ly += 20;
      }
    }
  }

  ctx.restore();
}
