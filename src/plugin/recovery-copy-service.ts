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
}

export interface SaveEmergencySnapshotResult {
  readonly path: string;
  readonly unappliedDraft: RecoveryTextDraftV1 | null;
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
  snapshot: UnsavedBoardSnapshot
): Promise<SaveEmergencySnapshotResult> {
  const board = parseBoard(snapshot.raw);
  const unappliedDraft = applyRecoveryDraftToBoard(board, snapshot.draft);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  await ensureRecoveryFolder(app);
  const path = uniqueRecoveryPath(app, snapshot.sourcePath, `${t("welcome.sessionRecoverySuffix")} ${makeId("copy")}`);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) throw new Error("Emergency recovery verification failed");
  if (unappliedDraft === null) {
    recovery.complete(snapshot);
  } else {
    // M3-02: retain orphan draft in emergency session memory until explicitly handled/dismissed.
    recovery.markBoardRecoveredKeepDraft(snapshot);
  }
  new Notice(t("modal.unsavedSaved", { path }), 8000);
  return { path, unappliedDraft };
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
    await coordinator.acknowledgeSaved(snapshot.scopeKey, snapshot.sequence, snapshot.snapshotId);
  } else {
    // B-R2: NEVER delete an unresolved orphan draft until the user explicitly handles or discards it.
    await coordinator.markBoardRecoveredKeepDraft(snapshot.snapshotId);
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
