import { RecoveryTextDraftV1 } from "./recovery-types";

export interface UnsavedBoardSnapshot {
  readonly key: string;
  readonly sourcePath: string;
  readonly raw: string;
  readonly capturedAt: string;
  readonly draft?: RecoveryTextDraftV1;
  readonly editRevision?: number;
  readonly boardCopyVerified?: boolean;
  readonly mirrorId?: string;
}

export interface CaptureMemoryOptions {
  readonly draft?: RecoveryTextDraftV1;
  readonly editRevision?: number;
  readonly mirrorId?: string;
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
const MAX_MIRROR_TRACKING = 256;

function recordBounded(set: Set<string>, id: string): void {
  set.delete(id);
  set.add(id);
  while (set.size > MAX_MIRROR_TRACKING) {
    const oldest = set.values().next().value;
    if (oldest === undefined) break;
    set.delete(oldest);
  }
}

export class UnsavedBoardRecovery {
  private readonly snapshots = new Map<string, UnsavedBoardSnapshot>();
  private readonly orphanDrafts = new Map<string, UnsavedBoardSnapshot>();
  private readonly knownSnapshots = new WeakSet<UnsavedBoardSnapshot>();
  private readonly discardedSnapshots = new WeakSet<UnsavedBoardSnapshot>();
  private readonly transferredSnapshots = new WeakSet<UnsavedBoardSnapshot>();
  private readonly promotedOrphans = new WeakMap<UnsavedBoardSnapshot, UnsavedBoardSnapshot>();
  private readonly discardedMirrorIds = new Set<string>();
  private readonly promotedMirrorIds = new Set<string>();
  private orphanSeq = 0;

  get size(): number {
    return this.snapshots.size + this.orphanDrafts.size;
  }

  wasDiscarded(snapshot: UnsavedBoardSnapshot): boolean {
    return this.discardedSnapshots.has(snapshot);
  }

  wasMirrorDiscarded(mirrorId: string): boolean {
    return this.discardedMirrorIds.has(mirrorId);
  }

  recordDiscardedMirrorId(mirrorId: string): void {
    recordBounded(this.discardedMirrorIds, mirrorId);
  }

  wasMirrorPromotedToOrphan(mirrorId: string): boolean {
    return this.promotedMirrorIds.has(mirrorId);
  }

  hasLiveOrphanForMirror(mirrorId: string): boolean {
    for (const entry of this.orphanDrafts.values()) {
      if (entry.mirrorId === mirrorId) return true;
    }
    return false;
  }

  capture(key: string, sourcePath: string, raw: string, options?: CaptureMemoryOptions): boolean {
    if (options?.mirrorId && this.discardedMirrorIds.has(options.mirrorId)) {
      return false;
    }
    // M7-02: if a live orphan draft already exists for this mirrorId, never create a duplicate active snapshot.
    if (options?.mirrorId && this.hasLiveOrphanForMirror(options.mirrorId)) {
      return false;
    }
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
    const frozen: UnsavedBoardSnapshot = Object.freeze({
      key,
      sourcePath,
      raw,
      capturedAt: new Date().toISOString(),
      ...(options?.draft ? { draft: Object.freeze({ ...options.draft }) } : {}),
      ...(options?.editRevision !== undefined ? { editRevision: options.editRevision } : {}),
      ...(options?.mirrorId !== undefined ? { mirrorId: options.mirrorId } : {})
    });
    this.knownSnapshots.add(frozen);
    this.snapshots.set(key, frozen);
    return true;
  }

  list(): readonly UnsavedBoardSnapshot[] {
    return [...this.snapshots.values(), ...this.orphanDrafts.values()];
  }

  /**
   * Promotes a snapshot containing a verified unresolved draft into an independent
   * orphan draft slot, freeing the session key for newer board snapshots (B5-01, B6-01).
   * Succeeds even if the active slot was replaced by a newer snapshot during async I/O,
   * while refusing foreign/draft-less/mismatched or explicitly discarded snapshots.
   */
  promoteOrphanDraft(
    snapshot: UnsavedBoardSnapshot,
    expectedDraft?: Pick<RecoveryTextDraftV1, "elementId" | "draftRevision">
  ): UnsavedBoardSnapshot | null {
    if (!snapshot.draft) return null;
    if (!this.knownSnapshots.has(snapshot)) return null;
    if (this.discardedSnapshots.has(snapshot)) return null;
    if (
      expectedDraft &&
      (snapshot.draft.elementId !== expectedDraft.elementId ||
        snapshot.draft.draftRevision !== expectedDraft.draftRevision)
    ) {
      return null;
    }
    if (this.orphanDrafts.get(snapshot.key) === snapshot) {
      return snapshot;
    }
    const alreadyPromoted = this.promotedOrphans.get(snapshot);
    if (alreadyPromoted) {
      return this.orphanDrafts.get(alreadyPromoted.key) === alreadyPromoted ? alreadyPromoted : null;
    }
    if (this.snapshots.get(snapshot.key) === snapshot) {
      this.snapshots.delete(snapshot.key);
    }
    this.orphanSeq += 1;
    const orphanKey = `${snapshot.key}::orphan::${this.orphanSeq}`;
    const orphan: UnsavedBoardSnapshot = Object.freeze({
      ...snapshot,
      key: orphanKey,
      draft: Object.freeze({ ...snapshot.draft }),
      boardCopyVerified: true
    });
    this.knownSnapshots.add(orphan);
    this.orphanDrafts.set(orphanKey, orphan);
    this.promotedOrphans.set(snapshot, orphan);
    if (snapshot.mirrorId) {
      recordBounded(this.promotedMirrorIds, snapshot.mirrorId);
    }
    return orphan;
  }

  /**
   * Boolean wrapper around promoteOrphanDraft for callers that only check success.
   */
  markBoardRecoveredKeepDraft(
    snapshot: UnsavedBoardSnapshot,
    expectedDraft?: Pick<RecoveryTextDraftV1, "elementId" | "draftRevision">
  ): boolean {
    return this.promoteOrphanDraft(snapshot, expectedDraft) !== null;
  }

  /** Clear only the latest active board snapshot when resolved; NEVER touches orphanDrafts. */
  completeIfResolved(key: string, savedRevision: number, committedDraftRevision: number): boolean {
    const existing = this.snapshots.get(key);
    if (!existing) return false;
    if (existing.editRevision !== undefined && existing.editRevision > savedRevision) return false;
    if (existing.draft && existing.draft.draftRevision > committedDraftRevision) return false;
    this.snapshots.delete(key);
    this.discardedSnapshots.add(existing);
    return true;
  }

  /**
   * B8-02: Directly retains a verified unresolved draft in the independent orphanDrafts
   * collection, bypassing active-slot revision competition.
   */
  retainVerifiedOrphan(params: {
    key: string;
    sourcePath: string;
    raw: string;
    draft: RecoveryTextDraftV1;
    editRevision?: number;
    mirrorId?: string;
  }): UnsavedBoardSnapshot | null {
    if (!params.draft) return null;
    if (params.mirrorId) {
      if (this.discardedMirrorIds.has(params.mirrorId)) return null;
      for (const entry of this.orphanDrafts.values()) {
        if (
          entry.mirrorId === params.mirrorId &&
          entry.draft?.elementId === params.draft.elementId &&
          entry.draft?.draftRevision === params.draft.draftRevision
        ) {
          return entry;
        }
      }
    }
    this.orphanSeq += 1;
    const orphanKey = `${params.key}::orphan::${this.orphanSeq}`;
    const orphan: UnsavedBoardSnapshot = Object.freeze({
      key: orphanKey,
      sourcePath: params.sourcePath,
      raw: params.raw,
      capturedAt: new Date().toISOString(),
      draft: Object.freeze({ ...params.draft }),
      ...(params.editRevision !== undefined ? { editRevision: params.editRevision } : {}),
      ...(params.mirrorId !== undefined ? { mirrorId: params.mirrorId } : {}),
      boardCopyVerified: true
    });
    this.knownSnapshots.add(orphan);
    this.orphanDrafts.set(orphanKey, orphan);
    if (params.mirrorId) {
      recordBounded(this.promotedMirrorIds, params.mirrorId);
    }
    return orphan;
  }

  markMirrorBoardVerified(mirrorId: string): boolean {
    let protectedAny = this.hasLiveOrphanForMirror(mirrorId);
    for (const entry of [...this.snapshots.values()]) {
      if (entry.mirrorId === mirrorId && entry.draft) {
        if (this.promoteOrphanDraft(entry)) {
          protectedAny = true;
        }
      }
    }
    if (protectedAny) {
      recordBounded(this.promotedMirrorIds, mirrorId);
    }
    return protectedAny;
  }

  /** Clear only entries matching an exact recovery mirrorId; never deletes by session key alone. */
  completeExactMirror(
    mirrorId: string,
    includeOrphans = true,
    reason: "discard" | "transfer" = "discard"
  ): boolean {
    let deleted = false;
    for (const [key, entry] of [...this.snapshots.entries()]) {
      if (entry.mirrorId === mirrorId) {
        this.snapshots.delete(key);
        if (reason === "transfer") {
          // B7-01: background persistence transfer MUST NOT mark an in-flight copy as explicitly discarded.
          this.transferredSnapshots.add(entry);
        } else {
          this.discardedSnapshots.add(entry);
        }
        deleted = true;
      }
    }
    if (includeOrphans && reason === "discard") {
      for (const [key, entry] of [...this.orphanDrafts.entries()]) {
        if (entry.mirrorId === mirrorId) {
          this.orphanDrafts.delete(key);
          this.discardedSnapshots.add(entry);
          deleted = true;
        }
      }
    }
    return deleted;
  }

  /** Clear only the exact snapshot or orphan draft that was verified or explicitly discarded. */
  complete(snapshot: UnsavedBoardSnapshot): boolean {
    let deleted = false;
    if (this.snapshots.get(snapshot.key) === snapshot) {
      this.snapshots.delete(snapshot.key);
      this.discardedSnapshots.add(snapshot);
      deleted = true;
    } else if (this.orphanDrafts.get(snapshot.key) === snapshot) {
      this.orphanDrafts.delete(snapshot.key);
      this.discardedSnapshots.add(snapshot);
      deleted = true;
    }
    if (snapshot.mirrorId) {
      // M7-02: explicit discard removes all entries sharing the exact mirrorId and blocks future retries.
      const siblingsDeleted = this.completeExactMirror(snapshot.mirrorId, true, "discard");
      if (deleted || siblingsDeleted) {
        recordBounded(this.discardedMirrorIds, snapshot.mirrorId);
        return true;
      }
    }
    return deleted;
  }
}
