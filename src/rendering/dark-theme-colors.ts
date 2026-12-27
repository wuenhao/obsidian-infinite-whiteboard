import { Stroke } from "../model/types";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const DARK_INK_ADAPTED = "#f2f2f7";

function parseHexColor(color: string): Rgb | null {
  const trimmed = color.trim();
  const m6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(trimmed);
  if (m6) {
    return {
      r: parseInt(m6[1], 16),
      g: parseInt(m6[2], 16),
      b: parseInt(m6[3], 16)
    };
  }
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(trimmed);
  if (m3) {
    return {
      r: parseInt(m3[1] + m3[1], 16),
      g: parseInt(m3[2] + m3[2], 16),
      b: parseInt(m3[3] + m3[3], 16)
    };
  }
  return null;
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function rgbToHex({ r, g, b }: Rgb): string {
  const clamp = (v: number): string => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function liftDarkColoredInk({ r, g, b }: Rgb, minLightness = 0.56): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (l >= minLightness) return rgbToHex({ r, g, b });
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const targetL = minLightness;
  const targetS = Math.min(0.88, Math.max(0.45, s));
  const c = (1 - Math.abs(2 * targetL - 1)) * targetS;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = targetL - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) { rp = c; gp = x; }
  else if (h < 120) { rp = x; gp = c; }
  else if (h < 180) { gp = c; bp = x; }
  else if (h < 240) { gp = x; bp = c; }
  else if (h < 300) { rp = x; bp = c; }
  else { rp = c; bp = x; }
  return rgbToHex({ r: (rp + m) * 255, g: (gp + m) * 255, b: (bp + m) * 255 });
}

export function isNearBlackNeutral(color: string): boolean {
  const rgb = parseHexColor(color);
  if (!rgb) return false;
  const chroma = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
  return relativeLuminance(rgb) < 0.16 && chroma <= 38;
}

export function isLightColor(color: string): boolean {
  const rgb = parseHexColor(color);
  if (!rgb) return true;
  return relativeLuminance(rgb) >= 0.45;
}

/**
 * Display-only adaptive ink color for dark canvas wallpapers.
 * Never mutates stored `.board` element data.
 */
const darkInkCache = new Map<string, string>();
const MAX_DARK_INK_CACHE = 256;

export function adaptInkColorForCanvas(color: string, darkCanvas: boolean): string {
  if (!darkCanvas) return color;
  const cached = darkInkCache.get(color);
  if (cached !== undefined) return cached;
  let result = color;
  if (isNearBlackNeutral(color)) {
    result = DARK_INK_ADAPTED;
  } else {
    const rgb = parseHexColor(color);
    if (rgb && relativeLuminance(rgb) < 0.14) result = liftDarkColoredInk(rgb, 0.56);
  }
  if (darkInkCache.size >= MAX_DARK_INK_CACHE) {
    const oldest = darkInkCache.keys().next().value;
    if (oldest !== undefined) darkInkCache.delete(oldest);
  }
  darkInkCache.set(color, result);
  return result;
}

/**
 * Returns a lightweight view-only stroke proxy with adapted color when needed.
 * Preserves `stroke.id` and `stroke.points` so Path2D caches stay hot and
 * `drawStrokeElement` remains completely untouched.
 */
export function adaptStrokeForDarkCanvas(stroke: Stroke, darkCanvas: boolean): Stroke {
  if (!darkCanvas) return stroke;
  const rawColor = stroke.brush?.color ?? stroke.color;
  const adapted = adaptInkColorForCanvas(rawColor, true);
  if (adapted === rawColor) return stroke;
  return {
    ...stroke,
    color: adapted,
    brush: stroke.brush ? { ...stroke.brush, color: adapted } : undefined
  };
}
