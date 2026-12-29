import { BoardData, BoardRevision, SCHEMA_VERSION } from "../model/types";
import { advanceBoardRevision } from "../model/revision";
import { BoardSaveState } from "./save-state";
import { BoardSaveFlights } from "./board-session";
import { serializeBoard } from "./serialization";
import { MigrationBackupStorage, ensureMigrationBackup, isProtectedBackupBoardPath } from "./migration-backup";
import { writeBoardIfUnchanged } from "./atomic-board-write";

interface SaveStorage<File> {
  read(file: File): Promise<string>;
  readBinary?(file: File): Promise<ArrayBuffer>;
  process(file: File, update: (raw: string) => string): Promise<string>;
  hasSiblingManifest?(manifestPath: string): boolean;
  requireBinaryBackup?: boolean;
  backup: MigrationBackupStorage;
}

export interface SerializedSaveSnapshot {
  readonly raw: string;
  readonly documentId: string;
  readonly baseRevisionId: string;
  readonly savedAt: string;
}

export type CoordinatedWriteResult =
  | { kind: "saved"; content: string; savedAt: string; revision: BoardRevision }
  | { kind: "conflict"; externalContent: string }
  | { kind: "deferred" | "stale" };

/** Owns persistent write/backup decisions. Host timers, input ownership and UI stay outside. */
export class BoardSaveCoordinator<File extends { path: string }> {
  readonly state = new BoardSaveState();
  readonly flights = new BoardSaveFlights();
  sourceSchemaVersion = SCHEMA_VERSION;

  constructor(private readonly storage: SaveStorage<File>) {}

  async write(request: {
    file: File;
    board(): BoardData;
    isCurrent(): boolean;
    inputActive(): boolean;
    mayCommit(): boolean;
    createId(): string;
    onSerialized?(snapshot: SerializedSaveSnapshot): void;
  }): Promise<CoordinatedWriteResult> {
    if (isProtectedBackupBoardPath(request.file.path, this.storage.hasSiblingManifest?.bind(this.storage))) {
      throw new Error("Cannot overwrite protected backup board");
    }
    const expected = this.state.lastSavedContent;
    const sourceSchemaVersion = this.sourceSchemaVersion;
    const current = await this.storage.read(request.file);
    if (!request.isCurrent()) return { kind: "stale" };
    if (current !== expected) return { kind: "conflict", externalContent: current };
    if (request.inputActive()) return { kind: "deferred" };
    if (sourceSchemaVersion < request.board().schemaVersion) {
      if (this.storage.requireBinaryBackup && (!this.storage.readBinary || !this.storage.backup.readBinary || !this.storage.backup.createBinary)) {
        throw new Error("Binary migration backup storage is unavailable");
      }
      const rawBytes = this.storage.readBinary ? await this.storage.readBinary(request.file) : undefined;
      if (!request.isCurrent()) return { kind: "stale" };
      if (request.inputActive()) return { kind: "deferred" };
      if (rawBytes) {
        const decoded = new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(rawBytes));
        if (decoded !== expected && !(decoded.startsWith("\uFEFF") && decoded.slice(1) === expected)) {
          return { kind: "conflict", externalContent: decoded };
        }
      }
      await ensureMigrationBackup(this.storage.backup, {
        filePath: request.file.path, raw: expected, rawBytes, fromSchema: sourceSchemaVersion, createId: () => request.createId()
      });
      if (!request.isCurrent()) return { kind: "stale" };
      if (request.inputActive()) return { kind: "deferred" };
    }
    const board = request.board();
    const savedAt = new Date().toISOString();
    const revision = advanceBoardRevision(board.revision);
    const content = serializeBoard({ ...board, updatedAt: savedAt, revision });
    request.onSerialized?.({
      raw: content,
      documentId: board.revision.documentId,
      baseRevisionId: board.revision.revisionId,
      savedAt
    });
    this.state.beginWrite(content);
    const result = await writeBoardIfUnchanged(
      { process: update => this.storage.process(request.file, update) }, expected, content, () => request.mayCommit()
    );
    if (!request.isCurrent()) return { kind: "stale" };
    if (result.kind === "conflict") return result;
    if (result.kind === "cancelled") return { kind: "deferred" };
    return { kind: "saved", content, savedAt, revision };
  }
}
