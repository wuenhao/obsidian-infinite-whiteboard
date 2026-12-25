import { Camera, DarkPaperTone, LightPaperTone, PaperDensity, PaperPattern, PaperSettings, PaperTone } from "../model/types";

export interface PaperToneMeta {
  label: string;
  bg: string;
  line: string;
  alpha: number;
  isDark: boolean;
}

export const PAPER_TONES: Record<PaperTone, PaperToneMeta> = {
  classic: { label: "经典米灰", bg: "#f7f7f5", line: "#d8d8d4", alpha: 0.36, isDark: false },
  warm: { label: "护眼暖黄", bg: "#fbf7e9", line: "#d7ccb0", alpha: 0.42, isDark: false },
  pure: { label: "纯白", bg: "#ffffff", line: "#dcdce0", alpha: 0.36, isDark: false },
  dark: { label: "深邃炭黑", bg: "#1e1e20", line: "#3c3c44", alpha: 0.50, isDark: true },
  midnight: { label: "午夜墨蓝", bg: "#161c26", line: "#2d3b52", alpha: 0.54, isDark: true }
};

export const LIGHT_PAPER_TONES: readonly LightPaperTone[] = ["classic", "warm", "pure"];
export const DARK_PAPER_TONES: readonly DarkPaperTone[] = ["dark", "midnight"];

export const PAPER_PATTERNS: Record<PaperPattern, string> = {
  grid: "方格",
  dots: "点阵",
  ruled: "横线",
  plain: "空白"
};

export const PAPER_PATTERN_ORDER: readonly PaperPattern[] = ["grid", "dots", "ruled", "plain"];

export const PAPER_DENSITIES: Record<PaperDensity, { label: string; spacing: number; thumbSize: number }> = {
  compact: { label: "紧凑", spacing: 24, thumbSize: 7 },
  standard: { label: "标准", spacing: 32, thumbSize: 9 },
  wide: { label: "宽松", spacing: 44, thumbSize: 12 }
};

export const PAPER_DENSITY_ORDER: readonly PaperDensity[] = ["compact", "standard", "wide"];

export function paperSpacing(paper: PaperSettings): number {
  return (PAPER_DENSITIES[paper.density ?? "standard"] ?? PAPER_DENSITIES.standard).spacing;
}

export function nextPaperPattern(current: PaperPattern): PaperPattern {
  const index = PAPER_PATTERN_ORDER.indexOf(current);
  return PAPER_PATTERN_ORDER[(index + 1) % PAPER_PATTERN_ORDER.length];
}

export function isObsidianDarkTheme(doc?: Document | null): boolean {
  const target = doc ?? (typeof document !== "undefined" ? document : null);
  return target?.body?.classList?.contains("theme-dark") ?? false;
}

export function resolvePaperTone(paper: PaperSettings, obsidianDark = isObsidianDarkTheme()): PaperTone {
  const rawTone: PaperTone = paper.tone in PAPER_TONES ? paper.tone : "classic";
  const follow = paper.followObsidianTheme !== false;
  if (!follow) return rawTone;
  if (obsidianDark) {
    return PAPER_TONES[rawTone].isDark ? rawTone : (paper.darkTone === "midnight" ? "midnight" : "dark");
  }
  return rawTone;
}

export function isDarkPaper(paper: PaperSettings, obsidianDark = isObsidianDarkTheme()): boolean {
  return PAPER_TONES[resolvePaperTone(paper, obsidianDark)].isDark;
}

export function paperBackgroundColor(paper: PaperSettings, obsidianDark = isObsidianDarkTheme()): string {
  return PAPER_TONES[resolvePaperTone(paper, obsidianDark)].bg;
}

export function applyPaperToneSelection(
  paper: PaperSettings,
  selectedTone: PaperTone,
  obsidianDark = isObsidianDarkTheme()
): void {
  const isDark = PAPER_TONES[selectedTone]?.isDark ?? false;
  if (paper.followObsidianTheme !== false) {
    if (obsidianDark && isDark) {
      paper.darkTone = selectedTone as DarkPaperTone;
    } else if (!obsidianDark && !isDark) {
      paper.tone = selectedTone;
    } else {
      paper.tone = selectedTone;
      if (isDark) paper.darkTone = selectedTone as DarkPaperTone;
      paper.followObsidianTheme = false;
    }
  } else {
    paper.tone = selectedTone;
    if (isDark) paper.darkTone = selectedTone as DarkPaperTone;
  }
}

export function toggleFollowObsidianTheme(paper: PaperSettings): void {
  const next = paper.followObsidianTheme === false;
  paper.followObsidianTheme = next;
  if (next && PAPER_TONES[paper.tone]?.isDark) {
    paper.darkTone = paper.tone as DarkPaperTone;
    paper.tone = "classic";
  }
}

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera,
  paper: PaperSettings,
  obsidianDark = isObsidianDarkTheme()
): void {
  const tone = PAPER_TONES[resolvePaperTone(paper, obsidianDark)];
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, width, height);

  if (paper.pattern === "plain") return;
  const base = paperSpacing(paper) * camera.zoom;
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
