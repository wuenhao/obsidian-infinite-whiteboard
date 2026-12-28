import { App, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { t } from "../i18n";
import { makeId, parseBoard } from "../model/board";
import { createBoardRevision } from "../model/revision";
import { BoardData } from "../model/types";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoverySnapshotV1, RecoveryTextDraftV1 } from "../persistence/recovery-types";
import { validateRecoverySnapshot } from "../persistence/recovery-validation";
import { serializeBoard } from "../persistence/serialization";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";

const RECOVERY_ROOT = "Infinite Board Recoveries";

export interface RecoveryCompletion {
  readonly boardCopyVerified: boolean;
  readonly draftResolved: boolean;
  readonly ackFailed?: boolean;
}

export interface SaveEmergencySnapshotResult {
  readonly path: string;
  readonly unappliedDraft: RecoveryTextDraftV1 | null;
  readonly promotedSnapshot: UnsavedBoardSnapshot | null;
}

export interface SaveRecoveredSnapshotResult {
  readonly path: string;
  readonly missingAssets: string[];
  readonly unappliedDraft: RecoveryTextDraftV1 | null;
  readonly completion: RecoveryCompletion;
}

/** Shared helper: applies an uncommitted text/shape draft when its target exists & is unlocked. */
export function applyRecoveryDraftToBoard(
  board: BoardData,
  draft?: RecoveryTextDraftV1
): RecoveryTextDraftV1 | null {
  if (!draft) return null;
  const target = board.elements.find((el) => el.id === draft.elementId);
  if (target && !target.locked && target.type === draft.elementType) {
    const now = new Date().toISOString();
    if (target.type === "text") {
      target.text = draft.text;
      target.updatedAt = now;
    } else if (target.type === "shape") {
      target.label = draft.text.trim() || undefined;
      target.updatedAt = now;
    }
    return null;
  }
  return draft;
}

async function ensureRecoveryFolder(app: App): Promise<void> {
  const existing = app.vault.getAbstractFileByPath(RECOVERY_ROOT);
  if (existing && !(existing instanceof TFolder)) throw new Error("Recovery root is not a directory");
  if (!existing) await app.vault.createFolder(RECOVERY_ROOT);
}

function uniqueRecoveryPath(app: App, sourcePath: string, suffix: string): string {
  const slash = sourcePath.lastIndexOf("/");
  const basename = sourcePath.slice(slash + 1).replace(/\.board$/i, "") || "board";
  let candidate = normalizePath(`${RECOVERY_ROOT}/${basename} (${suffix}).board`);
  if (!app.vault.getAbstractFileByPath(candidate)) return candidate;
  let seq = 1;
  while (app.vault.getAbstractFileByPath(candidate)) {
    candidate = normalizePath(`${RECOVERY_ROOT}/${basename} (${suffix} ${makeId("copy")}-${seq}).board`);
    seq += 1;
  }
  return candidate;
}

export async function saveEmergencyUnsavedSnapshot(
  app: App,
  recovery: UnsavedBoardRecovery,
  snapshot: UnsavedBoardSnapshot,
  coordinator?: BoardRecoveryCoordinator
): Promise<SaveEmergencySnapshotResult> {
  // B6-01: freeze expected draft identity BEFORE any async file I/O.
  const frozenDraftId = snapshot.draft
    ? Object.freeze({ elementId: snapshot.draft.elementId, draftRevision: snapshot.draft.draftRevision })
    : undefined;
  const board = parseBoard(snapshot.raw);
  const unappliedDraft = applyRecoveryDraftToBoard(board, snapshot.draft);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  await ensureRecoveryFolder(app);
  const path = uniqueRecoveryPath(app, snapshot.sourcePath, `${t("welcome.sessionRecoverySuffix")} ${makeId("copy")}`);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) throw new Error("Emergency recovery verification failed");
  if (unappliedDraft === null) {
    // M8-03: if the memory snapshot was transferred to persistent storage during async copy I/O,
    // execute an exact snapshotId ACK so it does not reappear on reopen.
    if (snapshot.mirrorId && coordinator) {
      const lookup = await coordinator.readSnapshotStatus(snapshot.mirrorId);
      if (lookup.status === "error") {
        throw new Error("Failed to verify transferred recovery snapshot status");
      }
      if (lookup.status === "found") {
        const acked = await coordinator.acknowledgeSaved(
          lookup.snapshot.scopeKey,
          lookup.snapshot.sequence,
          snapshot.mirrorId
        );
        if (!acked) {
          throw new Error("Failed to acknowledge transferred recovery snapshot");
        }
      }
      recovery.recordDiscardedMirrorId(snapshot.mirrorId);
      if (coordinator.sessionMemory !== recovery) {
        coordinator.sessionMemory.recordDiscardedMirrorId(snapshot.mirrorId);
      }
    }
    recovery.complete(snapshot);
    new Notice(t("modal.unsavedSaved", { path }), 8000);
    return { path, unappliedDraft: null, promotedSnapshot: null };
  }
  // M8-02: never resurrect a snapshot explicitly discarded during async copy I/O.
  if (snapshot.mirrorId && coordinator?.isExplicitlyDiscarded(snapshot.mirrorId)) {
    new Notice(t("modal.unsavedSaved", { path }), 8000);
    return { path, unappliedDraft: null, promotedSnapshot: null };
  }
  // M3-02 + B6-01 + B7-01 + MIN6-01: promote orphan draft independently even if active slot was replaced or transferred.
  const promotedSnapshot = recovery.promoteOrphanDraft(snapshot, frozenDraftId);
  if (!promotedSnapshot) {
    if (recovery.wasDiscarded(snapshot)) {
      new Notice(t("modal.unsavedSaved", { path }), 8000);
      return { path, unappliedDraft: null, promotedSnapshot: null };
    }
    throw new Error("Failed to preserve unapplied emergency recovery draft");
  }
  if (promotedSnapshot.mirrorId && coordinator && !coordinator.isExplicitlyDiscarded(promotedSnapshot.mirrorId)) {
    const lookup = await coordinator.readSnapshotStatus(promotedSnapshot.mirrorId);
    if (lookup.status === "found" && !coordinator.isExplicitlyDiscarded(promotedSnapshot.mirrorId)) {
      await coordinator.markBoardRecoveredKeepDraft(promotedSnapshot.mirrorId);
    }
  }
  new Notice(t("modal.unsavedSaved", { path }), 8000);
  return { path, unappliedDraft, promotedSnapshot };
}

export async function saveRecoveredSnapshotCopy(
  app: App,
  coordinator: BoardRecoveryCoordinator,
  snapshot: RecoverySnapshotV1
): Promise<SaveRecoveredSnapshotResult> {
  const scope = coordinator.scope;
  if (!scope) throw new Error("Recovery scope unavailable");
  const validated = validateRecoverySnapshot(
    snapshot,
    scope,
    coordinator.activeChannel,
    coordinator.quotaConfig.hardBytes
  );
  if (!validated.ok) {
    throw new Error(`Invalid recovery snapshot: ${validated.reason}`);
  }
  const board = validated.board;
  const unappliedDraft = applyRecoveryDraftToBoard(board, snapshot.draft);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  const missingAssets = snapshot.assetPaths.filter(
    (assetPath) => !(app.vault.getAbstractFileByPath(assetPath) instanceof TFile)
  );
  await ensureRecoveryFolder(app);
  const path = uniqueRecoveryPath(app, snapshot.sourcePath, `${t("welcome.sessionRecoverySuffix")} ${makeId("copy")}`);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) {
    throw new Error("Recovery copy readback verification failed");
  }
  if (unappliedDraft === null) {
    // M9-02: check exact ACK result; never report cleanup as done if persistent ACK failed.
    const acked = await coordinator.acknowledgeSaved(snapshot.scopeKey, snapshot.sequence, snapshot.snapshotId);
    if (!acked) {
      new Notice(t("modal.unsavedSaved", { path }), 8000);
      new Notice(t("modal.unsavedFailed"), 8000);
      return {
        path,
        missingAssets,
        unappliedDraft: null,
        completion: {
          boardCopyVerified: true,
          draftResolved: false,
          ackFailed: true
        }
      };
    }
  } else {
    // M8-02: re-check explicit discard before and after persistent mark to prevent late orphan resurrection.
    if (coordinator.isExplicitlyDiscarded(snapshot.snapshotId)) {
      return {
        path,
        missingAssets,
        unappliedDraft: null,
        completion: { boardCopyVerified: true, draftResolved: true }
      };
    }
    // B-R2 + B7-02 + B8-02: NEVER delete an unresolved orphan draft; fallback directly to independent orphan slot.
    const marked = await coordinator.markBoardRecoveredKeepDraft(snapshot.snapshotId);
    if (!marked) {
      if (coordinator.isExplicitlyDiscarded(snapshot.snapshotId)) {
        return {
          path,
          missingAssets,
          unappliedDraft: null,
          completion: { boardCopyVerified: true, draftResolved: true }
        };
      }
      const retained = coordinator.sessionMemory.retainVerifiedOrphan({
        key: `${snapshot.writerId}:${snapshot.sessionId}`,
        sourcePath: snapshot.sourcePath,
        raw: snapshot.raw,
        draft: unappliedDraft,
        editRevision: snapshot.editRevision,
        mirrorId: snapshot.snapshotId
      });
      if (!retained) {
        throw new Error("Failed to preserve unapplied recovered draft in emergency orphan storage");
      }
    }
  }
  if (missingAssets.length > 0) {
    new Notice(t("modal.recoverySavedMissingAssets", { path, count: missingAssets.length }), 10000);
  } else {
    new Notice(t("modal.unsavedSaved", { path }), 8000);
  }
  return {
    path,
    missingAssets,
    unappliedDraft,
    completion: {
      boardCopyVerified: true,
      draftResolved: unappliedDraft === null
    }
  };
}
