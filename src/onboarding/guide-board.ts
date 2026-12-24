import { emptyBoard } from "../model/board";
import { BoardData, BoardImage, Camera, Stroke } from "../model/types";
import { serializeBoard } from "../persistence/serialization";
import { GUIDE_ART } from "./guide-art.generated";

export const WELCOME_FOLDER = "Infinite Boards";
export const WELCOME_BOARD_PATH = `${WELCOME_FOLDER}/无限白板入门.board`;
export const WELCOME_BOARD_V2_PATH = `${WELCOME_FOLDER}/无限白板入门 (新版).board`;
export const WELCOME_ASSET_FOLDER = `${WELCOME_FOLDER}/无限白板入门.assets`;
export const WELCOME_GUIDE_VERSION = 2;
export const FEEDBACK_EMAIL = "wuenhao@hotmail.com";

const WELCOME_DETERMINISTIC_TIMESTAMP = "2026-12-24T00:00:00.000Z";
const WELCOME_DOCUMENT_ID = "infinite-board-welcome-guide-v2";

interface WelcomeStorage<File> {
  findBoard(path: string): File | null;
  ensureFolder(path: string): Promise<void>;
  ensureAsset(path: string, bytes: ArrayBuffer): Promise<void>;
  createBoard(path: string, raw: string): Promise<File>;
}

export function welcomeCoverCamera(viewportWidth: number): Camera {
  const coverWidth = GUIDE_ART[0].width;
  const zoom = Math.min(1, Math.max(0.1, (viewportWidth - 24) / coverWidth));
  return { x: Math.max(12, (viewportWidth - coverWidth * zoom) / 2), y: 18, zoom };
}

function assetPath(art: (typeof GUIDE_ART)[number]): string {
  return `${WELCOME_ASSET_FOLDER}/${art.id}-${art.hash}.jpg`;
}

export function createWelcomeBoard(): BoardData {
  const board = emptyBoard();
  board.updatedAt = WELCOME_DETERMINISTIC_TIMESTAMP;
  board.revision = {
    documentId: WELCOME_DOCUMENT_ID,
    revisionId: `${WELCOME_DOCUMENT_ID}-r0`,
    parentRevisionId: null,
    ancestors: [],
    generation: 0
  };
  board.camera = welcomeCoverCamera(350);
  const timestamp = board.updatedAt;
  let nextY = 0;
  for (const art of GUIDE_ART) {
    const practiceImage = art.id === "doodle";
    const image: BoardImage = {
      type: "image", id: `guide-${art.id}`, createdAt: timestamp, updatedAt: timestamp,
      path: assetPath(art), x: practiceImage ? 25 : 0, y: nextY,
      width: art.width, height: art.height, rotation: practiceImage ? -4 : 0,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      locked: practiceImage ? undefined : true
    };
    board.elements.push(image);
    if (!practiceImage) nextY += art.height + 24;
  }

  const ink = (id: string, coordinates: number[][], color: string, size: number, opacity = 1): Stroke => {
    const tool = opacity < 1 ? "highlighter" : "ballpoint";
    return {
      type: "stroke", id: `guide-${id}`, createdAt: timestamp, updatedAt: timestamp,
      tool, color, size, opacity, brush: { kind: tool, color, size, opacity, pressure: "off" },
      points: coordinates.map(([x, y], index) => ({ x, y: nextY + y, time: index * 12, pressure: 0.5 }))
    };
  };
  board.elements.push(
    ink("practice-underline", [[320, 111], [372, 108], [423, 109], [484, 106], [553, 107]], "#efbd50", 15, 0.4),
    ink("practice-arrow", [[208, 37], [241, 28], [271, 31], [298, 48], [312, 65]], "#315e79", 4),
    ink("practice-arrowhead", [[293, 61], [312, 65], [307, 48]], "#315e79", 4),
    ink("practice-line", [[315, 171], [380, 171], [445, 173], [505, 171], [566, 173]], "#7498a5", 2),
    ink("practice-check", [[324, 85], [336, 96], [343, 89], [360, 66]], "#315e79", 5)
  );
  return board;
}

/** Attachments are installed before the board is created. Retries reuse verified bytes. */
export async function openOrCreateWelcomeBoard<File>(
  storage: WelcomeStorage<File>,
  boardPath = WELCOME_BOARD_PATH
): Promise<{ file: File; created: boolean }> {
  const existing = storage.findBoard(boardPath);
  if (existing) return { file: existing, created: false };
  await storage.ensureFolder(WELCOME_FOLDER);
  await storage.ensureFolder(WELCOME_ASSET_FOLDER);
  for (const art of GUIDE_ART) {
    const decoded = atob(art.base64);
    const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0));
    await storage.ensureAsset(assetPath(art), bytes.buffer);
  }
  const board = createWelcomeBoard();
  try {
    return { file: await storage.createBoard(boardPath, serializeBoard(board)), created: true };
  } catch (error) {
    const concurrent = storage.findBoard(boardPath);
    if (concurrent) return { file: concurrent, created: false };
    throw error;
  }
}

export function sameWelcomeAsset(left: ArrayBuffer, right: ArrayBuffer): boolean {
  if (left.byteLength !== right.byteLength) return false;
  const expected = new Uint8Array(right);
  return new Uint8Array(left).every((byte, index) => byte === expected[index]);
}
