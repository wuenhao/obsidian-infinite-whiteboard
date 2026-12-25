import { emptyBoard } from "../model/board";
import { BoardData, BrushKind, Camera, Point, Stroke } from "../model/types";
import { serializeBoard } from "../persistence/serialization";
import {
  GUIDE_EN_META,
  GUIDE_EN_STROKES,
  GUIDE_EN_STYLES,
  GUIDE_META,
  GUIDE_STROKES,
  GUIDE_STYLES
} from "./guide-strokes.generated";

export const WELCOME_FOLDER = "Infinite Boards";
export const WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/无限白板入门.board`;
export const WELCOME_BOARD_PATH_EN = `${WELCOME_FOLDER}/Infinite Whiteboard Guide.board`;
export const WELCOME_GUIDE_VERSION = 7;
export const WELCOME_BOARD_LATEST_PATH = `${WELCOME_FOLDER}/无限白板入门 (v${WELCOME_GUIDE_VERSION}).board`;
export const WELCOME_BOARD_LATEST_PATH_EN = `${WELCOME_FOLDER}/Infinite Whiteboard Guide (v${WELCOME_GUIDE_VERSION}).board`;
export const WELCOME_BOARD_V2_PATH = WELCOME_BOARD_LATEST_PATH;
export const FEEDBACK_EMAIL = "wuenhao@hotmail.com";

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

function decodePoints(encoded: string): Point[] {
  const nums = encoded.split(" ");
  const points: Point[] = [];
  let qx = 0;
  let qy = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const dx = Number(nums[i]);
    const dy = Number(nums[i + 1]);
    if (i === 0) {
      qx = dx;
      qy = dy;
    } else {
      qx += dx;
      qy += dy;
    }
    points.push({ x: qx / 10, y: qy / 10, pressure: 0.5, time: points.length * 12 });
  }
  return points;
}

export function createWelcomeBoard(locale: "zh" | "en" = "zh"): BoardData {
  const board = emptyBoard();
  const isEn = locale === "en";
  const docId = isEn ? WELCOME_DOCUMENT_ID_EN : WELCOME_DOCUMENT_ID;
  const meta = isEn ? GUIDE_EN_META : GUIDE_META;
  const strokeList = isEn ? GUIDE_EN_STROKES : GUIDE_STROKES;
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
    const [styleIndex, encoded] = strokeList[i];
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
      points: decodePoints(encoded),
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
