import { emptyBoard } from "../model/board";
import { BoardData, BrushKind, Camera, Point, Stroke } from "../model/types";
import { serializeBoard } from "../persistence/serialization";
import {
  GUIDE_EN_META,
  GUIDE_EN_STROKES_B64,
  GUIDE_EN_STYLES,
  GUIDE_META,
  GUIDE_STROKES_B64,
  GUIDE_STYLES
} from "./guide-strokes.generated";

export const WELCOME_FOLDER = "Infinite Boards";
export const WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/无限白板入门.board`;
export const WELCOME_BOARD_PATH_EN = `${WELCOME_FOLDER}/Infinite Whiteboard Guide.board`;
export const WELCOME_GUIDE_VERSION = 7;
export const WELCOME_BOARD_LATEST_PATH = `${WELCOME_FOLDER}/无限白板入门 (v${WELCOME_GUIDE_VERSION}).board`;
export const WELCOME_BOARD_LATEST_PATH_EN = `${WELCOME_FOLDER}/Infinite Whiteboard Guide (v${WELCOME_GUIDE_VERSION}).board`;
export const WELCOME_BOARD_V2_PATH = WELCOME_BOARD_LATEST_PATH;
export const FEEDBACK_EMAIL = "wuxiansiqi@gmail.com";

const WELCOME_DETERMINISTIC_TIMESTAMP = "2026-12-24T00:00:00.000Z";
export const WELCOME_DOCUMENT_ID = `infinite-board-welcome-guide-v${WELCOME_GUIDE_VERSION}`;
export const WELCOME_DOCUMENT_ID_EN = `infinite-board-welcome-guide-v${WELCOME_GUIDE_VERSION}-en`;

export function welcomeBoardPathForLocale(locale: "zh" | "en"): string {
  return locale === "en" ? WELCOME_BOARD_PATH_EN : WELCOME_BOARD_PATH;
}

export function welcomeBoardLatestPathForLocale(locale: "zh" | "en"): string {
  return locale === "en" ? WELCOME_BOARD_LATEST_PATH_EN : WELCOME_BOARD_LATEST_PATH;
}

export function isCurrentWelcomeGuideContent(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { revision?: { documentId?: unknown } } | null;
    const id = parsed?.revision?.documentId;
    return id === WELCOME_DOCUMENT_ID || id === WELCOME_DOCUMENT_ID_EN;
  } catch {
    return false;
  }
}

interface WelcomeStorage<File> {
  findBoard(path: string): File | null;
  ensureFolder(path: string): Promise<void>;
  createBoard(path: string, raw: string): Promise<File>;
}

export function welcomeCoverCamera(viewportWidth: number): Camera {
  const coverWidth = GUIDE_META.width;
  const zoom = Math.min(1, Math.max(0.1, (viewportWidth - 24) / coverWidth));
  return { x: Math.max(12, (viewportWidth - coverWidth * zoom) / 2), y: 56, zoom };
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const clean = b64.replace(/=+$/, "");
  const out = new Uint8Array((clean.length * 3) >> 2);
  let pos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_CHARS.indexOf(clean[i]);
    const b = B64_CHARS.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    out[pos++] = (a << 2) | (b >> 4);
    if (c >= 0) out[pos++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[pos++] = ((c & 3) << 6) | d;
  }
  return out;
}

function decodeGuideStrokes(b64: string): Array<{ styleIndex: number; points: Point[] }> {
  const bytes = decodeBase64(b64);
  let offset = 0;
  const readVarint = (): number => {
    let result = 0;
    let factor = 1;
    while (offset < bytes.length) {
      const byte = bytes[offset++];
      result += (byte & 0x7f) * factor;
      if ((byte & 0x80) === 0) return result;
      factor *= 128;
    }
    return result;
  };
  const unzigzag = (u: number): number => (u % 2 === 1 ? -((u + 1) / 2) : u / 2);
  const count = readVarint();
  const strokes: Array<{ styleIndex: number; points: Point[] }> = [];
  for (let s = 0; s < count; s++) {
    const styleIndex = readVarint();
    const pointCount = readVarint();
    const points: Point[] = [];
    let qx = 0;
    let qy = 0;
    for (let i = 0; i < pointCount; i++) {
      const dx = unzigzag(readVarint());
      const dy = unzigzag(readVarint());
      if (i === 0) {
        qx = dx;
        qy = dy;
      } else {
        qx += dx;
        qy += dy;
      }
      points.push({ x: qx / 10, y: qy / 10, pressure: 0.5, time: i * 12 });
    }
    strokes.push({ styleIndex, points });
  }
  return strokes;
}

export function createWelcomeBoard(locale: "zh" | "en" = "zh"): BoardData {
  const board = emptyBoard();
  const isEn = locale === "en";
  const docId = isEn ? WELCOME_DOCUMENT_ID_EN : WELCOME_DOCUMENT_ID;
  const meta = isEn ? GUIDE_EN_META : GUIDE_META;
  const strokeList = decodeGuideStrokes(isEn ? GUIDE_EN_STROKES_B64 : GUIDE_STROKES_B64);
  const styleList = isEn ? GUIDE_EN_STYLES : GUIDE_STYLES;

  board.updatedAt = WELCOME_DETERMINISTIC_TIMESTAMP;
  board.revision = {
    documentId: docId,
    revisionId: `${docId}-r0`,
    parentRevisionId: null,
    ancestors: [],
    generation: 0
  };
  board.camera = welcomeCoverCamera(350);
  const timestamp = board.updatedAt;
  const idMap = meta.ids as Readonly<Record<string, string>>;

  for (let i = 0; i < strokeList.length; i++) {
    const { styleIndex, points } = strokeList[i];
    const [toolName, color, size, opacity] = styleList[styleIndex];
    const tool: BrushKind = toolName === "highlighter" ? "highlighter" : "ballpoint";
    const stroke: Stroke = {
      type: "stroke",
      id: idMap[String(i)] ?? `guide-s-${i}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      tool,
      color,
      size,
      opacity,
      brush: { kind: tool, color, size, opacity, pressure: "off" },
      points,
      locked: true
    };
    board.elements.push(stroke);
  }

  // Unlocked interactive practice strokes inside the dashed box so users can select, move, or erase them.
  const p = meta.practice;
  const editableInk = (id: string, coords: number[][], color: string, size: number, opacity = 1): Stroke => {
    const tool: BrushKind = opacity < 1 ? "highlighter" : "ballpoint";
    return {
      type: "stroke",
      id: `guide-${id}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      tool,
      color,
      size,
      opacity,
      brush: { kind: tool, color, size, opacity, pressure: "off" },
      points: coords.map(([dx, dy], index) => ({ x: p.x + dx, y: p.y + dy, time: index * 12, pressure: 0.5 }))
    };
  };
  board.elements.push(
    editableInk("practice-underline", [[46, 132], [116, 128], [186, 130], [256, 126], [312, 129]], "#f4c542", 14, 0.44),
    editableInk("practice-check", [[352, 112], [372, 134], [392, 108], [428, 76]], "#1f4e6b", 5),
    editableInk("practice-wave", [[48, 168], [108, 158], [168, 174], [228, 160], [288, 170]], "#2a3440", 3)
  );
  return board;
}

export async function openOrCreateWelcomeBoard<File>(
  storage: WelcomeStorage<File>,
  boardPath = WELCOME_BOARD_PATH,
  locale: "zh" | "en" = "zh"
): Promise<{ file: File; created: boolean }> {
  const existing = storage.findBoard(boardPath);
  if (existing) return { file: existing, created: false };
  await storage.ensureFolder(WELCOME_FOLDER);
  const board = createWelcomeBoard(locale);
  try {
    return { file: await storage.createBoard(boardPath, serializeBoard(board)), created: true };
  } catch (error) {
    const concurrent = storage.findBoard(boardPath);
    if (concurrent) return { file: concurrent, created: false };
    throw error;
  }
}
