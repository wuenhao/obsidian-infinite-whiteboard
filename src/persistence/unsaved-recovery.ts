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

/**
 * Emergency session memory only; never pretend this survives process exit.
 * B5-01: keeps latest active board snapshot per session key SEPARATE from
 * independently keyed verified-board orphan drafts so neither can overwrite
 * or block the other.
 */
export class UnsavedBoardRecovery {
  private readonly snapshots = new Map<string, UnsavedBoardSnapshot>();
  private readonly orphanDrafts = new Map<string, UnsavedBoardSnapshot>();
  private orphanSeq = 0;

  get size(): number {
    return this.snapshots.size + this.orphanDrafts.size;
  }

  capture(key: string, sourcePath: string, raw: string, options?: CaptureMemoryOptions): boolean {
    const existing = this.snapshots.get(key);
    if (existing) {
      const incomingRev = options?.editRevision;
      const incomingDraftRev = options?.draft?.draftRevision ?? 0;
      const existingDraftRev = existing.draft?.draftRevision ?? 0;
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

  list(): readonly UnsavedBoardSnapshot[] {
    return [...this.snapshots.values(), ...this.orphanDrafts.values()];
  }

  /**
   * Promotes a snapshot containing a verified unresolved draft into an independent
   * orphan draft slot, freeing the session key for newer board snapshots (B5-01).
   * MIN5-01: rejects draft-less snapshots or mismatched draft identities.
   */
  markBoardRecoveredKeepDraft(
    snapshot: UnsavedBoardSnapshot,
    expectedDraft?: Pick<RecoveryTextDraftV1, "elementId" | "draftRevision">
  ): boolean {
    if (!snapshot.draft) return false;
    if (
      expectedDraft &&
      (snapshot.draft.elementId !== expectedDraft.elementId ||
        snapshot.draft.draftRevision !== expectedDraft.draftRevision)
    ) {
      return false;
    }
    if (this.orphanDrafts.get(snapshot.key) === snapshot) {
      return true;
    }
    if (this.snapshots.get(snapshot.key) !== snapshot) return false;
    this.snapshots.delete(snapshot.key);
    this.orphanSeq += 1;
    const orphanKey = `${snapshot.key}::orphan::${this.orphanSeq}`;
    this.orphanDrafts.set(
      orphanKey,
      Object.freeze({
        ...snapshot,
        key: orphanKey,
        draft: Object.freeze({ ...snapshot.draft }),
        boardCopyVerified: true
      })
    );
    return true;
  }

  /** Clear only the latest active board snapshot when resolved; NEVER touches orphanDrafts. */
  completeIfResolved(key: string, savedRevision: number, committedDraftRevision: number): boolean {
    const existing = this.snapshots.get(key);
    if (!existing) return false;
    if (existing.editRevision !== undefined && existing.editRevision > savedRevision) return false;
    if (existing.draft && existing.draft.draftRevision > committedDraftRevision) return false;
    return this.snapshots.delete(key);
  }

  /** Clear only the exact snapshot or orphan draft that was verified or explicitly discarded. */
  complete(snapshot: UnsavedBoardSnapshot): boolean {
    if (this.snapshots.get(snapshot.key) === snapshot) {
      return this.snapshots.delete(snapshot.key);
    }
    if (this.orphanDrafts.get(snapshot.key) === snapshot) {
      return this.orphanDrafts.delete(snapshot.key);
    }
    return false;
  }
}
