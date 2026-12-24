import { Camera, PaperPattern, PaperSettings, PaperTone } from "../model/types";

export const PAPER_TONES: Record<PaperTone, { label: string; bg: string; line: string; alpha: number }> = {
  classic: { label: "经典米灰", bg: "#f7f7f5", line: "#d8d8d4", alpha: 0.36 },
  warm: { label: "护眼暖黄", bg: "#fbf7e9", line: "#d7ccb0", alpha: 0.42 },
  pure: { label: "纯白", bg: "#ffffff", line: "#dcdce0", alpha: 0.36 }
};

export const PAPER_PATTERNS: Record<PaperPattern, string> = {
  grid: "方格",
  dots: "点阵",
  ruled: "横线",
  plain: "空白"
};

export const PAPER_PATTERN_ORDER: readonly PaperPattern[] = ["grid", "dots", "ruled", "plain"];

export function nextPaperPattern(current: PaperPattern): PaperPattern {
  const index = PAPER_PATTERN_ORDER.indexOf(current);
  return PAPER_PATTERN_ORDER[(index + 1) % PAPER_PATTERN_ORDER.length];
}

export function paperBackgroundColor(paper: PaperSettings): string {
  return (PAPER_TONES[paper.tone] ?? PAPER_TONES.classic).bg;
}

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera,
  paper: PaperSettings
): void {
  const tone = PAPER_TONES[paper.tone] ?? PAPER_TONES.classic;
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, width, height);

  if (paper.pattern === "plain") return;
  const base = 32 * camera.zoom;
  if (base < 9) return;
  const offsetX = ((camera.x % base) + base) % base;
  const offsetY = ((camera.y % base) + base) % base;

  ctx.save();
  ctx.globalAlpha = tone.alpha;

  if (paper.pattern === "grid") {
    ctx.beginPath();
    for (let x = offsetX; x < width; x += base) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = offsetY; y < height; y += base) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "ruled") {
    ctx.beginPath();
    for (let y = offsetY; y < height; y += base) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "dots") {
    const radius = Math.max(0.9, Math.min(2, camera.zoom * 1.15));
    ctx.fillStyle = tone.line;
    ctx.globalAlpha = Math.min(0.85, tone.alpha * 1.6);
    for (let y = offsetY; y < height; y += base) {
      for (let x = offsetX; x < width; x += base) {
        ctx.fillRect(x - radius / 2, y - radius / 2, radius, radius);
      }
    }
  }

  ctx.restore();
}
