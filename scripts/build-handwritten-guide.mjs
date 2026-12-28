// Builds src/onboarding/guide-strokes.generated.ts: the handwritten feature guide
// expressed as pen strokes (text, icons, tags, frames). No raster images are used.
//
// Chinese glyph centerlines come from hanzi-writer-data (derived from Make Me a
// Hanzi, Arphic Public License) and Latin glyphs from the Hershey simplex font.
// Both are build-time devDependencies only; the plugin bundles just the resulting strokes.
//
// Usage: npm run guide:build
import fs from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { GUIDE_CONTENT, GUIDE_CONTENT_EN } from "./guide-content.mjs";

const require = createRequire(import.meta.url);
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const hershey = require("hersheytext/hersheytext.json").futural;

const W = 620;
const INK = "#2a3440";
const BLUE = "#1f4e6b";
const ACCENT = "#d1432d";
const FRAME = "#8fa1b0";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261224);
const between = (min, max) => min + (max - min) * rnd();

const styles = [];
const styleIndex = (tool, color, size, opacity = 1) => {
  const key = `${tool}|${color}|${size}|${opacity}`;
  let index = styles.findIndex(item => item.key === key);
  if (index < 0) { styles.push({ key, tool, color, size, opacity }); index = styles.length - 1; }
  return index;
};
const strokes = [];
const ink = (color, size) => styleIndex("ballpoint", color, size, 1);
const marker = (color, size, opacity = 0.42) => styleIndex("highlighter", color, size, opacity);

function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

/** Catmull-Rom through the control points, then uniform arc-length spacing. */
function resample(points, step) {
  if (points.length < 2) return points.map(p => [p[0], p[1]]);
  const dense = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n - 1, i + 2)];
    const segments = n === 2 ? 1 : 8;
    for (let k = 0; k < segments; k++) {
      const t = k / segments, t2 = t * t, t3 = t2 * t;
      dense.push([
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ]);
    }
  }
  dense.push([points[n - 1][0], points[n - 1][1]]);
  const out = [dense[0]];
  let carry = 0;
  for (let i = 1; i < dense.length; i++) {
    let from = dense[i - 1];
    let length = dist(from, dense[i]);
    while (carry + length >= step) {
      const t = (step - carry) / length;
      from = [from[0] + (dense[i][0] - from[0]) * t, from[1] + (dense[i][1] - from[1]) * t];
      out.push(from);
      length = dist(from, dense[i]);
      carry = 0;
    }
    carry += length;
  }
  const last = dense[dense.length - 1];
  if (dist(out[out.length - 1], last) > step * 0.35) out.push(last); else out[out.length - 1] = last;
  return out;
}

/** Smooth hand tremor along the stroke. */
function wobble(points, amplitude) {
  const p1 = between(0, 6.28), p2 = between(0, 6.28), p3 = between(0, 6.28), p4 = between(0, 6.28);
  let s = 0;
  return points.map((point, index) => {
    if (index > 0) s += dist(point, points[index - 1]);
    return [
      point[0] + amplitude * (Math.sin(s * 0.043 + p1) * 0.7 + Math.sin(s * 0.11 + p2) * 0.3),
      point[1] + amplitude * (Math.sin(s * 0.051 + p3) * 0.7 + Math.sin(s * 0.13 + p4) * 0.3)
    ];
  });
}

function emit(style, points, id) {
  if (points.length === 1) points = [points[0], [points[0][0] + 0.35, points[0][1] + 0.2]];
  if (points.length < 2) return;
  strokes.push({ style, points, id });
}

/** Straight-line uniform spacing (no spline overshoot) for polygons with long edges. */
function linearResample(points, step) {
  const out = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    let from = points[i - 1];
    let length = dist(from, points[i]);
    while (carry + length >= step) {
      const t = (step - carry) / length;
      from = [from[0] + (points[i][0] - from[0]) * t, from[1] + (points[i][1] - from[1]) * t];
      out.push(from);
      length = dist(from, points[i]);
      carry = 0;
    }
    carry += length;
  }
  out.push(points[points.length - 1]);
  return out;
}

// ---------- Chinese glyphs ----------
const missing = new Set();
const hanziCache = new Map();
function hanzi(ch) {
  if (hanziCache.has(ch)) return hanziCache.get(ch);
  const file = `node_modules/hanzi-writer-data/${ch}.json`;
  let medians = null;
  if (fs.existsSync(file)) medians = JSON.parse(fs.readFileSync(file, "utf8")).medians;
  else missing.add(ch);
  hanziCache.set(ch, medians);
  return medians;
}

function drawHanzi(ch, cellX, cellY, size, color, weight) {
  const medians = hanzi(ch);
  if (!medians) return;
  const scale = size * between(0.93, 1.02);
  const angle = between(-0.05, 0.05);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const shear = between(-0.03, 0.05);
  const cx = cellX + size * 0.5 + between(-0.035, 0.035) * size;
  const cy = cellY + size * 0.5 + between(-0.035, 0.035) * size;
  const step = Math.max(2.4, size * 0.11);
  for (const median of medians) {
    const jitterX = between(-0.012, 0.012) * size, jitterY = between(-0.012, 0.012) * size;
    const mapped = median.map(([mx, my]) => {
      const u = mx / 1024 - 0.5, v = (900 - my) / 1024 - 0.5;
      const ux = u + shear * v;
      return [cx + jitterX + (ux * cos - v * sin) * scale, cy + jitterY + (ux * sin + v * cos) * scale];
    });
    emit(ink(color, weight), wobble(resample(mapped, step), size * 0.004));
  }
}

// ---------- Latin glyphs (Hershey simplex, slight italic) ----------
const H_BASE = 22, H_CAP = 21;
const boundsCache = new Map();
function hersheyGlyph(ch) {
  const code = ch.charCodeAt(0) - 33;
  return hershey.chars[code] ?? null;
}
function hersheyBounds(ch) {
  if (boundsCache.has(ch)) return boundsCache.get(ch);
  const glyph = hersheyGlyph(ch);
  let result = null;
  if (glyph) {
    const xs = [];
    for (const part of glyph.d.split(/(?=M)/)) {
      const numbers = part.match(/-?\d+(?:\.\d+)?/g) ?? [];
      for (let i = 0; i + 1 < numbers.length; i += 2) xs.push(Number(numbers[i]));
    }
    result = xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : { min: 0, max: 2 };
  }
  boundsCache.set(ch, result);
  return result;
}
function hersheyAdvance(ch, scale) {
  if (ch === " ") return 0;
  const bounds = hersheyBounds(ch);
  return bounds ? (bounds.max - bounds.min + 4.5) * scale : 0;
}
function drawLatin(ch, x, baseline, size, color, weight) {
  const glyph = hersheyGlyph(ch);
  if (!glyph) { missing.add(ch); return; }
  const scale = size * 0.74 / H_CAP;
  const left = hersheyBounds(ch)?.min ?? 0;
  const shear = 0.12 + between(-0.03, 0.03);
  const lift = between(-0.02, 0.02) * size;
  for (const part of glyph.d.split(/(?=M)/)) {
    const numbers = part.match(/-?\d+(?:\.\d+)?/g);
    if (!numbers || numbers.length < 4) continue;
    const pts = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      const gx = Number(numbers[i]), gy = Number(numbers[i + 1]);
      pts.push([x + (gx - left) * scale + (H_BASE - gy) * scale * shear, baseline + lift + (gy - H_BASE) * scale]);
    }
    emit(ink(color, weight), wobble(resample(pts, Math.max(2.2, size * 0.1)), size * 0.004));
  }
}

// ---------- Text layout ----------
const LATIN = /[A-Za-z0-9@._\-+%\/,:;!?()&']/;
const SOFT_PUNCT = new Set(["，", "。", "、", "：", "！", "？", "）", "；", ",", ".", ":", "!", "?", ")"]);
const CJK_PUNCT_WIDTH = { "，": 0.55, "。": 0.6, "、": 0.55, "：": 0.55, "！": 0.5, "？": 0.8, "；": 0.55, "（": 0.5, "）": 0.5, "·": 0.5, "—": 1.9, "→": 1.2 };

function tokenize(text, size) {
  const tokens = [];
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === " ") { tokens.push({ kind: "space", width: size * 0.32 }); continue; }
    if (LATIN.test(ch)) {
      let word = ch;
      while (i + 1 < chars.length && LATIN.test(chars[i + 1])) word += chars[++i];
      const scale = size * 0.74 / H_CAP;
      let width = 0;
      for (const letter of word) width += hersheyAdvance(letter, scale);
      tokens.push({ kind: "latin", text: word, width });
      continue;
    }
    if (CJK_PUNCT_WIDTH[ch]) { tokens.push({ kind: "punct", ch, width: CJK_PUNCT_WIDTH[ch] * size }); continue; }
    tokens.push({ kind: "cjk", ch, width: size * 1.02 });
  }
  return tokens;
}

function wrap(tokens, maxWidth) {
  const lines = [];
  let line = [], used = 0;
  for (const token of tokens) {
    const soft = token.kind === "punct" && SOFT_PUNCT.has(token.ch);
    if (used + token.width > maxWidth && line.length && !soft && token.kind !== "space") {
      while (line.length && line[line.length - 1].kind === "space") line.pop();
      lines.push(line); line = []; used = 0;
    }
    if (token.kind === "space" && !line.length) continue;
    line.push(token); used += token.width;
  }
  if (line.length) lines.push(line);
  return lines.length ? lines : [[]];
}

function measure(text, size) {
  return tokenize(text, size).reduce((sum, token) => sum + token.width, 0);
}

function punct(token, x, y, size, color, weight) {
  const s = size;
  const line = (pts, wob = 0.004) => emit(ink(color, weight), wobble(resample(pts.map(([px, py]) => [x + px * s, y + py * s]), Math.max(2, s * 0.09)), s * wob));
  switch (token.ch) {
    case "，": case "、": line([[0.26, 0.76], [0.31, 0.84], [0.25, 0.95]]); break;
    case "；": line([[0.26, 0.4], [0.27, 0.43]]); line([[0.26, 0.76], [0.31, 0.84], [0.25, 0.95]]); break;
    case "。": {
      const ring = Array.from({ length: 9 }, (_, i) => [0.26 + Math.cos(i / 8 * 6.4) * 0.09, 0.84 + Math.sin(i / 8 * 6.4) * 0.09]);
      line(ring, 0.002); break;
    }
    case "：": line([[0.26, 0.38], [0.27, 0.42]]); line([[0.26, 0.82], [0.27, 0.86]]); break;
    case "！": line([[0.24, 0.12], [0.25, 0.62]]); line([[0.25, 0.84], [0.26, 0.87]]); break;
    case "？": line([[0.1, 0.25], [0.2, 0.12], [0.45, 0.14], [0.5, 0.32], [0.3, 0.5], [0.28, 0.62]]); line([[0.28, 0.84], [0.29, 0.87]]); break;
    case "（": line([[0.36, 0.05], [0.18, 0.3], [0.17, 0.62], [0.34, 0.92]]); break;
    case "）": line([[0.1, 0.05], [0.28, 0.3], [0.29, 0.62], [0.12, 0.92]]); break;
    case "·": line([[0.25, 0.5], [0.26, 0.53]]); break;
    case "—": line([[0, 0.5], [1.8, 0.5]]); break;
    case "→": line([[0, 0.5], [1.1, 0.5]]); line([[0.8, 0.28], [1.1, 0.5], [0.8, 0.72]]); break;
    default: break;
  }
}

/** Draw wrapped text and return its height. */
function writeText(text, x, y, size, color, weight, maxWidth = W, lineHeight = 1.45) {
  const lines = wrap(tokenize(text, size), maxWidth);
  const phase = between(0, 6.28);
  lines.forEach((tokens, row) => {
    let cursor = x;
    const top = y + row * size * lineHeight;
    for (const token of tokens) {
      const drift = Math.sin((cursor - x) * 0.012 + phase) * size * 0.025;
      if (token.kind === "cjk") drawHanzi(token.ch, cursor, top + drift, size, color, weight);
      else if (token.kind === "punct") punct(token, cursor, top + drift, size, color, weight);
      else if (token.kind === "latin") {
        let letterX = cursor;
        const scale = size * 0.74 / H_CAP;
        for (const letter of token.text) {
          drawLatin(letter, letterX, top + drift + size * 0.86, size, color, weight);
          letterX += hersheyAdvance(letter, scale);
        }
      }
      cursor += token.width;
    }
  });
  return lines.length * size * lineHeight;
}

// ---------- Shapes ----------
function roundedRectPath(x, y, w, h, r) {
  const pts = [];
  const arc = (cx, cy, from) => { for (let i = 0; i <= 5; i++) { const a = from + (i / 5) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  pts.push([x + r, y]);
  arc(x + w - r, y + r, -Math.PI / 2);
  arc(x + w - r, y + h - r, 0);
  arc(x + r, y + h - r, Math.PI / 2);
  arc(x + r, y + r, Math.PI);
  pts.push([x + r + 10, y - 0.5]);
  return pts;
}

function frame(x, y, w, h, r, color, weight, dashed = false, firstId) {
  const base = linearResample(roundedRectPath(x, y, w, h, r), 3);
  if (!dashed) { emit(ink(color, weight), wobble(base, 1.1)); return; }
  const outline = base;
  let run = [], length = 0, drawing = true, first = true;
  const dash = 13, gap = 9;
  for (let i = 0; i < outline.length; i++) {
    if (drawing) run.push(outline[i]);
    if (i > 0) length += dist(outline[i], outline[i - 1]);
    const limit = drawing ? dash : gap;
    if (length >= limit) {
      if (drawing && run.length > 1) { emit(ink(color, weight), run, first ? firstId : undefined); first = false; }
      run = []; length = 0; drawing = !drawing;
      if (drawing) run.push(outline[i]);
    }
  }
}

function swipe(x0, x1, y, thickness, color, opacity = 0.42) {
  const pts = [];
  const steps = Math.max(2, Math.round((x1 - x0) / 40));
  for (let i = 0; i <= steps; i++) pts.push([x0 + (x1 - x0) * i / steps, y + Math.sin(i * 1.3) * 1.6 - i / steps * 3]);
  emit(marker(color, thickness, opacity), resample(pts, 5));
}

// ---------- Icons (sampled in a real browser from SVG paths) ----------
const ICON_PATHS = {
  cursor: "M5 3l3 17 4-6 7-1Z M12 14l4 6",
  hand: "M11 19c-2-2-7-7-5-9 1-1 3 1 4 2V5c0-2 3-2 3 0v5-6c0-2 3-2 3 0v6-3c0-2 3-2 3 0v5c0 5-2 8-5 8Z",
  ball: "M4 20l1-5L16 4q2-2 4 1L9 17Z M14 6l4 4 M5 21h13",
  pen: "M3 21l5-13 8-3 4 4-3 8Z M3 21l8-8 M12 12l0 .2 M16 5l2-2 4 4-2 2",
  marker: "M4 17l2-6 9-8 5 5-9 9-6 1Z M13 6l5 5 M3 21l16-1",
  laser: "M12 3l2 6 6 2-6 2-2 7-2-7-6-2 6-2Z M20 3v4 M18 5h4",
  eraser: "M3 13l9-9q2-2 4 0l5 5q1 2-1 4l-7 7H9Z M9 8l9 9 M13 20h8",
  colors: "M9 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0 M21 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0 M15 18a4 4 0 1 0-8 0 4 4 0 0 0 8 0",
  undo: "M9 5L3 11l6 5 M3 11h11c6 0 8 8 1 9",
  picture: "M3 3h18v18H3Z M4 17l5-5 4 4 4-5 4 5 M8 7v1",
  fit: "M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6",
  crop: "M7 3v14h14 M3 7h14v14",
  trash: "M3 6h18 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7",
  align: "M4 3v18 M8 5h11v4H8Z M8 14h7v4H8Z",
  mail: "M3 5h18v14H3Z M3 7l9 6 9-6",
  spark: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z",
  grid: "M4 4h6v6H4Z M14 4h6v6h-6Z M4 14h6v6H4Z M14 14h6v6h-6Z",
  paper: "M4 4h16v16H4Z M4 10h16 M4 15h16 M10 4v16",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  download: "M12 3v12 M7 10l5 5 5-5 M4 20h16",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z M9 12l2 2 4-4",
  sync: "M4 12a8 8 0 0 1 14-5 M20 4v4h-4 M20 12a8 8 0 0 1-14 5 M4 20v-4h4",
  repair: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 8v8 M8 12h8",
  speed: "M13 2L5 14h6l-1 8 8-12h-6Z",
  heart: "M12 21C4 14 2 9 5 6c3-3 6-1 7 2 1-3 4-5 7-2 3 3 1 8-7 15Z"
};
const iconSamples = {};
async function sampleIcons() {
  const browser = await chromium.launch(process.env.UI_BROWSER === "chromium" ? {} : { channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.setContent('<svg xmlns="http://www.w3.org/2000/svg" id="s"></svg>');
    Object.assign(iconSamples, await page.evaluate(icons => {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.getElementById("s");
      const result = {};
      for (const [name, d] of Object.entries(icons)) {
        result[name] = [];
        for (const sub of d.split(/(?=M)/)) {
          const path = document.createElementNS(ns, "path");
          path.setAttribute("d", sub.trim());
          svg.appendChild(path);
          const length = path.getTotalLength();
          const count = Math.max(2, Math.ceil(length / 0.7));
          const points = [];
          for (let i = 0; i <= count; i++) { const p = path.getPointAtLength(length * i / count); points.push([p.x, p.y]); }
          result[name].push(points);
        }
      }
      return result;
    }, ICON_PATHS));
  } finally {
    await browser.close();
  }
}

function icon(name, x, y, size, color, weight, backdrop) {
  const parts = iconSamples[name];
  if (!parts) throw new Error(`Unknown icon: ${name}`);
  const scale = size / 24;
  if (backdrop) {
    const cx = x + size / 2, cy = y + size / 2, r = size * 0.55;
    const dab = Array.from({ length: 7 }, (_, i) => [cx + Math.cos(i * 1.1 + 0.4) * r * (0.35 + i * 0.07), cy + Math.sin(i * 1.1 + 0.4) * r * (0.35 + i * 0.07)]);
    emit(marker(backdrop, size * 0.62, 0.38), resample(dab, 4));
  }
  const tilt = between(-0.06, 0.06);
  for (const part of parts) {
    const pts = part.map(([px, py]) => {
      const u = (px - 12) * scale, v = (py - 12) * scale;
      return [x + size / 2 + u * Math.cos(tilt) - v * Math.sin(tilt), y + size / 2 + u * Math.sin(tilt) + v * Math.cos(tilt)];
    });
    emit(ink(color, weight), wobble(resample(pts, Math.max(2.4, size * 0.09)), size * 0.012));
  }
}

function newTag(x, y, isEn = false) {
  const w = isEn ? 58 : 34;
  const h = 30;
  emit(ink(ACCENT, 2), wobble(linearResample(roundedRectPath(x, y, w, h, 9), 2.5), 0.7));
  if (isEn) {
    const labelSize = 18;
    const textW = measure("NEW", labelSize);
    writeText("NEW", x + (w - textW) / 2, y + 6, labelSize, ACCENT, 2.0);
  } else {
    drawHanzi("新", x + 4, y + 2, 24, ACCENT, 2.1);
  }
  emit(ink(ACCENT, 1.8), resample([[x + w + 3, y - 1], [x + w + 8, y - 6]], 3));
  emit(ink(ACCENT, 1.8), resample([[x + w + 5, y + 6], [x + w + 11, y + 4]], 3));
  return w;
}

// ---------- Compose the guides (ZH + EN) ----------
await sampleIcons();

function composeGuide(content, opts) {
  styles.length = 0;
  strokes.length = 0;
  const NEW_STYLE_NOTE = content.legend;
  let y = 14;

  // Title block
  const titleSize = opts.titleSize;
  swipe(22, 22 + measure(content.title, titleSize) + 8, y + titleSize * 0.88, 24, "#f4c542", 0.5);
  writeText(content.title, 22, y, titleSize, INK, 3.4);
  icon("pen", W - 106, y + 4, 72, BLUE, 3, "#9ed0e6");
  y += opts.titleStep;
  writeText(content.subtitle, 26, y, opts.subtitleSize, BLUE, 2.5);
  y += opts.subtitleStep;
  const verText = `${content.versionPrefix ?? "版本"} ${manifest.version}`;
  writeText(verText, 26, y, opts.metaSize, INK, 1.6);
  const tagX = opts.isEn ? 210 : W / 2 - 40;
  const tagW = newTag(tagX, y - 6, opts.isEn);
  writeText(NEW_STYLE_NOTE, tagX + tagW + 18, y, opts.metaSize, INK, 1.6);
  y += 44;

  const TITLE_X = 76;
  for (const section of content.sections) {
    const top = y;
    y += 18;
    icon(section.icon, 24, y + 2, 32, BLUE, 2.3, "#f4c542");
    const headSize = opts.headSize;
    swipe(TITLE_X - 4, TITLE_X + measure(section.title, headSize) + 4, y + headSize * 0.92, 13, "#8fd0e6", 0.5);
    writeText(section.title, TITLE_X, y, headSize, BLUE, 2.8);
    y += opts.headStep;
    for (const item of section.items) {
      icon(item.icon, 28, y + 2, 28, BLUE, 2.1);
      const itemTitleSize = opts.itemTitleSize;
      writeText(item.title, TITLE_X, y, itemTitleSize, BLUE, 2.2);
      if (item.new) {
        const titleEnd = TITLE_X + measure(item.title, itemTitleSize);
        const badgeW = opts.isEn ? 60 : 36;
        if (titleEnd + badgeW + 22 <= W - 18) newTag(titleEnd + 10, y - 1, opts.isEn);
        else newTag(W - badgeW - 22, y - 1, opts.isEn);
      }
      const descHeight = writeText(item.text, TITLE_X, y + opts.descOffsetY, opts.descSize, INK, 1.55, W - TITLE_X - 24, 1.38);
      y += opts.descOffsetY + descHeight + opts.itemGap;
    }
    frame(8, top, W - 16, y - top, 20, FRAME, 1.8);
    y += 20;
  }

  // Practice area
  const practiceTop = y;
  y += 18;
  icon("pen", 24, y + 2, 32, ACCENT, 2.3, "#f4c542");
  swipe(TITLE_X - 4, TITLE_X + measure(content.practice.title, opts.headSize) + 4, y + opts.headSize * 0.92, 13, "#f4c542", 0.5);
  writeText(content.practice.title, TITLE_X, y, opts.headSize, BLUE, 2.8);
  y += opts.headStep;
  y += writeText(content.practice.text, 28, y, opts.descSize, INK, 1.55, W - 56, 1.38) + 10;
  const practiceRect = { x: 30, y, width: W - 60, height: 210 };
  frame(practiceRect.x, practiceRect.y, practiceRect.width, practiceRect.height, 16, ACCENT, 1.8, true, "guide-practice-box");
  y += practiceRect.height + 22;
  frame(8, practiceTop, W - 16, y - practiceTop, 20, FRAME, 1.8);
  y += 20;

  // Contact (always last)
  const contactTop = y;
  const c = content.contact;
  y += 18;
  icon("heart", 24, y + 2, 32, ACCENT, 2.3, "#f4a7a0");
  swipe(TITLE_X - 4, TITLE_X + measure(c.title, opts.headSize) + 4, y + opts.headSize * 0.92, 13, "#f4a7a0", 0.5);
  writeText(c.title, TITLE_X, y, opts.headSize, ACCENT, 2.8);
  y += opts.headStep;
  for (const line of c.lines) y += writeText(line, 28, y, opts.contactSize, INK, 1.8, W - 56, 1.38);
  y += 10;
  icon("mail", 28, y + 2, 32, BLUE, 2.3);
  const emailSize = 32;
  writeText(c.email, 76, y, emailSize, BLUE, 2.8);
  const emailWidth = measure(c.email, emailSize);
  emit(ink(ACCENT, 2.3), wobble(resample([[74, y + emailSize * 1.12], [76 + emailWidth * 0.5, y + emailSize * 1.16], [76 + emailWidth, y + emailSize * 1.1]], 5), 0.8));
  y += 58;
  y += writeText(c.tip, 28, y, opts.metaSize - 1, INK, 1.55, W - 56, 1.38) + 8;
  writeText(c.signature, W - 28 - measure(c.signature, 26), y, 26, BLUE, 2.3);
  y += 50;
  frame(8, contactTop, W - 16, y - contactTop, 20, ACCENT, 1.8);
  y += 14;

  const q = value => Math.round(value * 10);
  const encoded = strokes.map(stroke => {
    let px = 0, py = 0;
    const parts = [];
    stroke.points.forEach(([x, y2], index) => {
      const qx = q(x), qy = q(y2);
      parts.push(index === 0 ? `${qx} ${qy}` : `${qx - px} ${qy - py}`);
      px = qx; py = qy;
    });
    return [stroke.style, parts.join(" ")];
  });
  const ids = {};
  if (strokes.length > 0 && !strokes[0].id) strokes[0].id = "guide-cover";
  strokes.forEach((stroke, index) => { if (stroke.id) ids[index] = stroke.id; });
  return {
    styles: styles.map(s => [s.tool, s.color, s.size, s.opacity]),
    meta: { width: W, height: Math.ceil(y), practice: practiceRect, ids },
    encoded,
    rawStrokes: strokes.map(s => ({ style: s.style, points: s.points })),
    palette: styles.map(s => ({ tool: s.tool, color: s.color, size: s.size, opacity: s.opacity })),
    count: strokes.length,
    points: strokes.reduce((sum, stroke) => sum + stroke.points.length, 0)
  };
}

const zh = composeGuide(GUIDE_CONTENT, {
  isEn: false,
  titleSize: 74, titleStep: 92,
  subtitleSize: 34, subtitleStep: 56,
  metaSize: 22, headSize: 36, headStep: 56,
  itemTitleSize: 27, descOffsetY: 37, descSize: 22,
  itemGap: 16, contactSize: 24
});

const en = composeGuide(GUIDE_CONTENT_EN, {
  isEn: true,
  titleSize: 54, titleStep: 72,
  subtitleSize: 29, subtitleStep: 48,
  metaSize: 21, headSize: 30, headStep: 48,
  itemTitleSize: 23, descOffsetY: 32, descSize: 19,
  itemGap: 14, contactSize: 22
});

if (missing.size) {
  console.error(`Missing glyphs (not in hanzi-writer-data / Hershey): ${[...missing].join(" ")}`);
  process.exit(1);
}

function encodeGuideStrokesB64(encodedTuples) {
  const bytes = [];
  const writeVarint = (value) => {
    let v = value;
    while (v >= 0x80) {
      bytes.push((v % 128) | 0x80);
      v = Math.floor(v / 128);
    }
    bytes.push(v);
  };
  const zigzag = (n) => (n < 0 ? -n * 2 - 1 : n * 2);
  writeVarint(encodedTuples.length);
  for (const [styleIndex, encoded] of encodedTuples) {
    const nums = encoded.split(" ");
    writeVarint(styleIndex);
    writeVarint(nums.length >> 1);
    for (let i = 0; i < nums.length; i++) {
      writeVarint(zigzag(Number(nums[i])));
    }
  }
  return Buffer.from(bytes).toString("base64");
}

const zhB64 = encodeGuideStrokesB64(zh.encoded);
const enB64 = encodeGuideStrokesB64(en.encoded);
const output = `// Generated by scripts/build-handwritten-guide.mjs from scripts/guide-content.mjs. Do not edit.
// Pen strokes packed with ZigZag LEB128 varint + Base64 (tenths of a pixel; first point absolute, rest deltas).
// Chinese stroke centerlines derive from Make Me a Hanzi (Arphic Public License); Latin from Hershey simplex.
export const GUIDE_STYLES: ReadonlyArray<readonly [string, string, number, number]> = ${JSON.stringify(zh.styles)};
export const GUIDE_META = ${JSON.stringify(zh.meta)} as const;
export const GUIDE_STROKES_B64 = ${JSON.stringify(zhB64)};
export const GUIDE_EN_STYLES: ReadonlyArray<readonly [string, string, number, number]> = ${JSON.stringify(en.styles)};
export const GUIDE_EN_META = ${JSON.stringify(en.meta)} as const;
export const GUIDE_EN_STROKES_B64 = ${JSON.stringify(enB64)};
`;
fs.writeFileSync("src/onboarding/guide-strokes.generated.ts", output);
console.log(`guide zh: ${zh.count} strokes, ${zh.points} pts, ${W}x${zh.meta.height}`);
console.log(`guide en: ${en.count} strokes, ${en.points} pts, ${W}x${en.meta.height}`);
console.log(`guide file: ${(Buffer.byteLength(output) / 1024).toFixed(0)} KB`);

// Optional visual check: GUIDE_PREVIEW=/tmp/guide-en.png renders the strokes on paper.
if (process.env.GUIDE_PREVIEW) {
  const target = process.env.GUIDE_PREVIEW_LOCALE === "zh" ? zh : en;
  const browser = await chromium.launch(process.env.UI_BROWSER === "chromium" ? {} : { channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: target.meta.height + 20 }, deviceScaleFactor: 1.5 });
    await page.setContent('<body style="margin:0"><canvas id="c"></canvas></body>');
    await page.evaluate(({ strokes: list, styles: palette, width, height: boardHeight }) => {
      const canvas = document.getElementById("c");
      canvas.width = width; canvas.height = boardHeight + 20;
      canvas.style.width = `${width}px`; canvas.style.height = `${boardHeight + 20}px`;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#f7f7f5"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const { style, points: pts } of list) {
        const s = palette[style];
        ctx.globalAlpha = s.opacity; ctx.strokeStyle = s.color; ctx.lineWidth = s.size;
        ctx.beginPath();
        pts.forEach(([x, y2], i) => (i ? ctx.lineTo(x, y2) : ctx.moveTo(x, y2)));
        ctx.stroke();
      }
    }, { strokes: target.rawStrokes, styles: target.palette, width: W, height: target.meta.height });
    await page.locator("#c").screenshot({ path: process.env.GUIDE_PREVIEW });
  } finally {
    await browser.close();
  }
}
