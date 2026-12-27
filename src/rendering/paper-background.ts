import { t } from "../i18n";
import { Camera, DarkPaperTone, LightPaperTone, PaperDensity, PaperPattern, PaperSettings, PaperTone } from "../model/types";

export interface PaperToneMeta {
  label: string;
  bg: string;
  line: string;
  dot: string;
  alpha: number;
  dotAlpha: number;
  isDark: boolean;
}

export const PAPER_TONES: Record<PaperTone, PaperToneMeta> = {
  classic: { label: "经典米灰", bg: "#f7f7f5", line: "#d8d8d4", dot: "#9e9e98", alpha: 0.36, dotAlpha: 0.78, isDark: false },
  warm: { label: "护眼暖黄", bg: "#fbf7e9", line: "#d7ccb0", dot: "#ab9b77", alpha: 0.42, dotAlpha: 0.80, isDark: false },
  pure: { label: "纯白", bg: "#ffffff", line: "#dcdce0", dot: "#a2a2a8", alpha: 0.36, dotAlpha: 0.78, isDark: false },
  dark: { label: "深邃炭黑", bg: "#1e1e20", line: "#3c3c44", dot: "#6c6c76", alpha: 0.50, dotAlpha: 0.86, isDark: true },
  midnight: { label: "午夜墨蓝", bg: "#161c26", line: "#2d3b52", dot: "#556c8f", alpha: 0.54, dotAlpha: 0.88, isDark: true }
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

export function paperToneLabel(tone: PaperTone): string {
  return t(`paper.tone.${tone}`);
}

export function paperPatternLabel(pattern: PaperPattern): string {
  return t(`paper.pattern.${pattern}`);
}

export function paperDensityLabel(density: PaperDensity): string {
  return t(`paper.density.${density}`);
}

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

const DOT_TILE_SIZE = 64;
const MAX_DOT_TILES_PER_DOC = 8;
const DOT_PATTERN_THRESHOLD = 400;
const dotTileCache = new WeakMap<Document, Map<string, HTMLCanvasElement>>();

function getDotTileCanvas(doc: Document, color: string, radiusPx: number): HTMLCanvasElement | null {
  let map = dotTileCache.get(doc);
  if (!map) {
    map = new Map<string, HTMLCanvasElement>();
    dotTileCache.set(doc, map);
  }
  const key = `${color}:${radiusPx}`;
  const cached = map.get(key);
  if (cached) return cached;
  const tile = doc.createElement("canvas");
  tile.width = DOT_TILE_SIZE;
  tile.height = DOT_TILE_SIZE;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) return null;
  tileCtx.fillStyle = color;
  tileCtx.beginPath();
  tileCtx.arc(DOT_TILE_SIZE / 2, DOT_TILE_SIZE / 2, radiusPx, 0, Math.PI * 2);
  tileCtx.fill();
  if (map.size >= MAX_DOT_TILES_PER_DOC) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = map.get(oldestKey);
      if (oldest) {
        oldest.width = 1;
        oldest.height = 1;
      }
      map.delete(oldestKey);
    }
  }
  map.set(key, tile);
  return tile;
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
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  const base = paperSpacing(paper) * camera.zoom;
  if (!Number.isFinite(base) || base < 9) return;

  ctx.save();
  ctx.globalAlpha = tone.alpha;

  if (paper.pattern === "grid") {
    let lineStep = base;
    for (let i = 0; i < 32 && (width / lineStep > 4096 || height / lineStep > 4096); i++) lineStep *= 2;
    const offsetX = ((camera.x % lineStep) + lineStep) % lineStep;
    const offsetY = ((camera.y % lineStep) + lineStep) % lineStep;
    ctx.beginPath();
    for (let x = offsetX; x < width; x += lineStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = offsetY; y < height; y += lineStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "ruled") {
    let lineStep = base;
    for (let i = 0; i < 32 && height / lineStep > 4096; i++) lineStep *= 2;
    const offsetY = ((camera.y % lineStep) + lineStep) % lineStep;
    ctx.beginPath();
    for (let y = offsetY; y < height; y += lineStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = tone.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (paper.pattern === "dots") {
    let dotStep = base;
    for (let i = 0; i < 32 && (width / dotStep) * (height / dotStep) > 25_000; i++) dotStep *= 2;
    const offsetX = ((camera.x % dotStep) + dotStep) % dotStep;
    const offsetY = ((camera.y % dotStep) + dotStep) % dotStep;
    const dotRadius = Math.max(1.1, Math.min(2.6, camera.zoom * 1.45));
    const estimatedDots = (width / dotStep) * (height / dotStep);
    if (estimatedDots > DOT_PATTERN_THRESHOLD && typeof DOMMatrix === "function" && typeof ctx.createPattern === "function") {
      const doc = ctx.canvas?.ownerDocument ?? (typeof document !== "undefined" ? document : null);
      if (doc) {
        const rTile = Math.min(
          DOT_TILE_SIZE * 0.45,
          Math.max(0.5, Math.round(((dotRadius / dotStep) * DOT_TILE_SIZE) * 2) / 2)
        );
        const tile = getDotTileCanvas(doc, tone.dot, rTile);
        const pattern = tile ? ctx.createPattern(tile, "repeat") : null;
        if (pattern && typeof pattern.setTransform === "function") {
          const scale = dotStep / DOT_TILE_SIZE;
          pattern.setTransform(new DOMMatrix().translate(offsetX - dotStep / 2, offsetY - dotStep / 2).scale(scale, scale));
          ctx.fillStyle = pattern;
          ctx.globalAlpha = tone.dotAlpha;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
          return;
        }
      }
    }
    ctx.fillStyle = tone.dot;
    ctx.globalAlpha = tone.dotAlpha;
    ctx.beginPath();
    for (let y = offsetY; y < height; y += dotStep) {
      for (let x = offsetX; x < width; x += dotStep) {
        ctx.moveTo(x + dotRadius, y);
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }

  ctx.restore();
}
