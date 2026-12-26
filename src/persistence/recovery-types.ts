export type RecoveryStorageMode = "indexeddb" | "memory-fallback";

export type RecoveryReason =
  | "checkpoint"
  | "save-failed"
  | "background"
  | "unload"
  | "conflict-failed"
  | "draft";

export interface RecoveryTextDraftV1 {
  readonly elementId: string;
  readonly elementType: "text" | "shape";
  readonly text: string;
  readonly composing: boolean;
  readonly draftRevision: number;
}

export interface RecoveryMetadata {
  readonly formatVersion: 1;
  readonly snapshotId: string;
  readonly scopeKey: string;
  readonly vaultScope: string;
  readonly channel: string;
  readonly writerId: string;
  readonly sessionId: string;
  readonly sequence: number;
  readonly sourcePath: string;
  readonly documentId: string;
  readonly baseRevisionId: string;
  readonly editRevision: number;
  readonly sourceSchemaVersion: number;
  readonly capturedAt: number;
  readonly byteLength: number;
  readonly checksum: string;
  readonly reason: RecoveryReason;
  readonly assetPaths: readonly string[];
  readonly hasDraft: boolean;
  readonly draftElementId?: string;
  readonly draftRevision?: number;
  readonly boardCopyVerified?: boolean;
}

export interface RecoverySnapshotV1 extends RecoveryMetadata {
  readonly raw: string;
  readonly draft?: RecoveryTextDraftV1;
}

export interface RecoveryHeadRecord {
  readonly scopeKey: string;
  readonly vaultScope: string;
  readonly channel: string;
  readonly latestSnapshotId: string;
  readonly latestSequence: number;
  readonly latestDraftRevision?: number;
  readonly ackedSequence: number;
  readonly ackedDraftRevision?: number;
  readonly updatedAt: number;
}

export interface RecoveryPutResult {
  readonly stored: boolean;
  readonly reason?: "stale" | "quota" | "oversized" | "error";
  readonly evictedCount?: number;
}

export function makeRecoveryScopeKey(
  vaultScope: string,
  channel: string,
  documentId: string,
  writerId: string,
  sessionId: string
): string {
  return `${vaultScope}|${channel}|${documentId}|${writerId}|${sessionId}`;
}

export function toRecoveryMetadata(snapshot: RecoverySnapshotV1): RecoveryMetadata {
  return {
    formatVersion: snapshot.formatVersion,
    snapshotId: snapshot.snapshotId,
    scopeKey: snapshot.scopeKey,
    vaultScope: snapshot.vaultScope,
    channel: snapshot.channel,
    writerId: snapshot.writerId,
    sessionId: snapshot.sessionId,
    sequence: snapshot.sequence,
    sourcePath: snapshot.sourcePath,
    documentId: snapshot.documentId,
    baseRevisionId: snapshot.baseRevisionId,
    editRevision: snapshot.editRevision,
    sourceSchemaVersion: snapshot.sourceSchemaVersion,
    capturedAt: snapshot.capturedAt,
    byteLength: snapshot.byteLength,
    checksum: snapshot.checksum,
    reason: snapshot.reason,
    assetPaths: [...snapshot.assetPaths],
    hasDraft: Boolean(snapshot.draft),
    draftElementId: snapshot.draft?.elementId,
    draftRevision: snapshot.draft?.draftRevision,
    boardCopyVerified: snapshot.boardCopyVerified
  };
}
