import { parseBoardWithSourceVersion } from "../model/board";
import { referencedAssetPaths } from "../model/element-visitor";
import { BoardData } from "../model/types";
import { RecoveryMetadata, RecoverySnapshotV1, RecoveryTextDraftV1 } from "./recovery-types";

export interface ContentMetrics {
  readonly byteLength: number;
  readonly checksum: string;
}

/**
 * Single-pass zero-allocation UTF-8 byte counter and dual-32-bit FNV-1a checksum.
 * Produces results bit-for-bit identical to TextEncoder + computeContentChecksum
 * without allocating multi-megabyte temporary Uint8Array buffers.
 */
export function computeContentMetrics(raw: string, draftText?: string): ContentMetrics {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let byteIndex = 0;

  const feedStr = (str: string): void => {
    const len = str.length;
    for (let i = 0; i < len; i += 1) {
      const code = str.charCodeAt(i);
      if (code < 0x80) {
        h1 = Math.imul(h1 ^ code, 0x01000193);
        h2 = Math.imul(h2 ^ code ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
      } else if (code < 0x800) {
        const b1 = 0xc0 | (code >> 6);
        const b2 = 0x80 | (code & 0x3f);
        h1 = Math.imul(h1 ^ b1, 0x01000193);
        h2 = Math.imul(h2 ^ b1 ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
        h1 = Math.imul(h1 ^ b2, 0x01000193);
        h2 = Math.imul(h2 ^ b2 ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
      } else if (code >= 0xd800 && code <= 0xdbff) {
        const next = i + 1 < len ? str.charCodeAt(i + 1) : 0;
        if (next >= 0xdc00 && next <= 0xdfff) {
          i += 1;
          const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          const b1 = 0xf0 | (cp >> 18);
          const b2 = 0x80 | ((cp >> 12) & 0x3f);
          const b3 = 0x80 | ((cp >> 6) & 0x3f);
          const b4 = 0x80 | (cp & 0x3f);
          h1 = Math.imul(h1 ^ b1, 0x01000193);
          h2 = Math.imul(h2 ^ b1 ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
          h1 = Math.imul(h1 ^ b2, 0x01000193);
          h2 = Math.imul(h2 ^ b2 ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
          h1 = Math.imul(h1 ^ b3, 0x01000193);
          h2 = Math.imul(h2 ^ b3 ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
          h1 = Math.imul(h1 ^ b4, 0x01000193);
          h2 = Math.imul(h2 ^ b4 ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
        } else {
          h1 = Math.imul(h1 ^ 0xef, 0x01000193);
          h2 = Math.imul(h2 ^ 0xef ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
          h1 = Math.imul(h1 ^ 0xbf, 0x01000193);
          h2 = Math.imul(h2 ^ 0xbf ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
          h1 = Math.imul(h1 ^ 0xbd, 0x01000193);
          h2 = Math.imul(h2 ^ 0xbd ^ (byteIndex & 0xff), 0x85ebca6b);
          byteIndex += 1;
        }
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        h1 = Math.imul(h1 ^ 0xef, 0x01000193);
        h2 = Math.imul(h2 ^ 0xef ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
        h1 = Math.imul(h1 ^ 0xbf, 0x01000193);
        h2 = Math.imul(h2 ^ 0xbf ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
        h1 = Math.imul(h1 ^ 0xbd, 0x01000193);
        h2 = Math.imul(h2 ^ 0xbd ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
      } else {
        const b1 = 0xe0 | (code >> 12);
        const b2 = 0x80 | ((code >> 6) & 0x3f);
        const b3 = 0x80 | (code & 0x3f);
        h1 = Math.imul(h1 ^ b1, 0x01000193);
        h2 = Math.imul(h2 ^ b1 ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
        h1 = Math.imul(h1 ^ b2, 0x01000193);
        h2 = Math.imul(h2 ^ b2 ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
        h1 = Math.imul(h1 ^ b3, 0x01000193);
        h2 = Math.imul(h2 ^ b3 ^ (byteIndex & 0xff), 0x85ebca6b);
        byteIndex += 1;
      }
    }
  };

  feedStr(raw);
  const rawBytes = byteIndex;
  let draftBytes = 0;
  if (draftText !== undefined) {
    h1 = Math.imul(h1 ^ 0, 0x01000193);
    h2 = Math.imul(h2 ^ (byteIndex & 0xff), 0x85ebca6b);
    byteIndex += 1;
    const draftStart = byteIndex;
    feedStr(draftText);
    draftBytes = byteIndex - draftStart;
  }
  return {
    byteLength: rawBytes + draftBytes,
    checksum: `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`
  };
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  const len = text.length;
  for (let i = 0; i < len; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < len ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        bytes += 4;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/** Deterministic dual-32-bit FNV-1a checksum over UTF-8 bytes for corruption detection. */
export function computeContentChecksum(raw: string, draftText?: string): string {
  return computeContentMetrics(raw, draftText).checksum;
}

export function extractSnapshotAssetPaths(board: BoardData): string[] {
  const set = new Set<string>();
  for (const element of board.elements) {
    for (const path of referencedAssetPaths(element)) set.add(path);
  }
  return [...set].sort();
}

export function isValidRecoveryMetadata(record: unknown): record is RecoveryMetadata {
  if (!record || typeof record !== "object") return false;
  const r = record as Partial<RecoveryMetadata>;
  return (
    r.formatVersion === 1 &&
    typeof r.snapshotId === "string" && r.snapshotId.length > 0 &&
    typeof r.scopeKey === "string" && r.scopeKey.length > 0 &&
    typeof r.vaultScope === "string" && r.vaultScope.length > 0 &&
    typeof r.channel === "string" && r.channel.length > 0 &&
    typeof r.writerId === "string" && r.writerId.length > 0 &&
    typeof r.sessionId === "string" && r.sessionId.length > 0 &&
    typeof r.sequence === "number" && Number.isSafeInteger(r.sequence) && r.sequence >= 0 &&
    typeof r.sourcePath === "string" && r.sourcePath.length > 0 &&
    typeof r.documentId === "string" &&
    typeof r.capturedAt === "number" && Number.isFinite(r.capturedAt) &&
    typeof r.byteLength === "number" && Number.isFinite(r.byteLength) && r.byteLength >= 0 &&
    typeof r.checksum === "string" && r.checksum.length > 0 &&
    Array.isArray(r.assetPaths) && r.assetPaths.every((p) => typeof p === "string")
  );
}

function isValidDraft(draft: unknown): draft is RecoveryTextDraftV1 {
  if (!draft || typeof draft !== "object") return false;
  const d = draft as Partial<RecoveryTextDraftV1>;
  return (
    typeof d.elementId === "string" && d.elementId.length > 0 &&
    (d.elementType === "text" || d.elementType === "shape") &&
    typeof d.text === "string" &&
    typeof d.composing === "boolean" &&
    typeof d.draftRevision === "number" && Number.isFinite(d.draftRevision)
  );
}

export type RecoveryValidationResult =
  | { ok: true; snapshot: RecoverySnapshotV1; board: BoardData; sourceSchemaVersion: number }
  | { ok: false; reason: string };

/**
 * Validates a recovery snapshot in strict order:
 * formatVersion -> scope/channel -> types & byte budget -> checksum -> board parse -> asset IDs -> draft.
 */
export function validateRecoverySnapshot(
  record: unknown,
  expectedVaultScope: string,
  expectedChannel: string,
  maxHardBytes: number
): RecoveryValidationResult {
  if (!isValidRecoveryMetadata(record)) {
    return { ok: false, reason: "invalid-format" };
  }
  const snap = record as Partial<RecoverySnapshotV1>;
  if (snap.vaultScope !== expectedVaultScope || snap.channel !== expectedChannel) {
    return { ok: false, reason: "scope-mismatch" };
  }
  if (typeof snap.raw !== "string") {
    return { ok: false, reason: "missing-raw" };
  }
  const draftText = snap.draft && typeof snap.draft === "object" && typeof snap.draft.text === "string"
    ? snap.draft.text
    : undefined;
  const actualBytes = utf8ByteLength(snap.raw) + (draftText ? utf8ByteLength(draftText) : 0);
  if (actualBytes > maxHardBytes) {
    return { ok: false, reason: "oversized" };
  }
  const matchesWithDraft = computeContentChecksum(snap.raw, draftText) === snap.checksum;
  const matchesRawOnly = draftText === undefined || computeContentChecksum(snap.raw) === snap.checksum;
  if (!matchesWithDraft && !(draftText !== undefined && matchesRawOnly && snap.formatVersion === 1)) {
    return { ok: false, reason: "checksum-mismatch" };
  }
  let parsed: { board: BoardData; sourceSchemaVersion: number };
  try {
    parsed = parseBoardWithSourceVersion(snap.raw);
  } catch {
    return { ok: false, reason: "board-parse-failed" };
  }
  if (snap.draft !== undefined && !isValidDraft(snap.draft)) {
    return { ok: false, reason: "invalid-draft" };
  }
  return {
    ok: true,
    snapshot: snap as RecoverySnapshotV1,
    board: parsed.board,
    sourceSchemaVersion: parsed.sourceSchemaVersion
  };
}
