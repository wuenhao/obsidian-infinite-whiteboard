import { RecoveryTextDraftV1 } from "./recovery-types";

export interface UnsavedBoardSnapshot {
  readonly key: string;
  readonly sourcePath: string;
  readonly raw: string;
  readonly capturedAt: string;
  readonly draft?: RecoveryTextDraftV1;
  readonly editRevision?: number;
  readonly boardCopyVerified?: boolean;
}

export interface CaptureMemoryOptions {
  readonly draft?: RecoveryTextDraftV1;
  readonly editRevision?: number;
}

function compareMemoryVersion(
  aRev: number | undefined,
  aDraftRev: number,
  bRev: number | undefined,
  bDraftRev: number
): number {
  const revA = aRev ?? -1;
  const revB = bRev ?? -1;
  if (revA !== revB) return revA - revB;
  return aDraftRev - bDraftRev;
}

/** Emergency session memory only; never pretend this survives process exit. */
export class UnsavedBoardRecovery {
  private readonly snapshots = new Map<string, UnsavedBoardSnapshot>();

  get size(): number { return this.snapshots.size; }

  capture(key: string, sourcePath: string, raw: string, options?: CaptureMemoryOptions): boolean {
    const existing = this.snapshots.get(key);
    if (existing) {
      const incomingRev = options?.editRevision;
      const incomingDraftRev = options?.draft?.draftRevision ?? 0;
      const existingDraftRev = existing.draft?.draftRevision ?? 0;
      // B4-02: never overwrite a verified-board orphan draft with a draft-less write or same/older draft.
      if (existing.boardCopyVerified && existing.draft) {
        if (!options?.draft || incomingDraftRev <= existingDraftRev) {
          return false;
        }
      }
      // M3-02: never allow an older failed retry to overwrite a newer emergency snapshot.
      if (
        (incomingRev !== undefined || existing.editRevision !== undefined) &&
        compareMemoryVersion(incomingRev, incomingDraftRev, existing.editRevision, existingDraftRev) < 0
      ) {
        return false;
      }
      if (
        incomingRev !== undefined &&
        existing.editRevision === incomingRev &&
        incomingDraftRev < existingDraftRev
      ) {
        return false;
      }
    }
    this.snapshots.set(
      key,
      Object.freeze({
        key,
        sourcePath,
        raw,
        capturedAt: new Date().toISOString(),
        ...(options?.draft ? { draft: Object.freeze({ ...options.draft }) } : {}),
        ...(options?.editRevision !== undefined ? { editRevision: options.editRevision } : {})
      })
    );
    return true;
  }

  list(): readonly UnsavedBoardSnapshot[] { return [...this.snapshots.values()]; }

  markBoardRecoveredKeepDraft(snapshot: UnsavedBoardSnapshot): boolean {
    if (this.snapshots.get(snapshot.key) !== snapshot) return false;
    this.snapshots.set(snapshot.key, Object.freeze({ ...snapshot, boardCopyVerified: true }));
    return true;
  }

  /** Clear only if savedRevision & committedDraftRevision fully cover this emergency snapshot. */
  completeIfResolved(key: string, savedRevision: number, committedDraftRevision: number): boolean {
    const existing = this.snapshots.get(key);
    if (!existing) return false;
    if (existing.boardCopyVerified && existing.draft) return false;
    if (existing.editRevision !== undefined && existing.editRevision > savedRevision) return false;
    if (existing.draft && existing.draft.draftRevision > committedDraftRevision) return false;
    return this.snapshots.delete(key);
  }

  /** Clear only the exact snapshot that was successfully written and verified. */
  complete(snapshot: UnsavedBoardSnapshot): boolean {
    if (this.snapshots.get(snapshot.key) !== snapshot) return false;
    return this.snapshots.delete(snapshot.key);
  }
}
