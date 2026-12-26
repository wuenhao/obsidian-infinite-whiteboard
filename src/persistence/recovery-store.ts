import { RecoveryQuotaConfig, selectEvictableSnapshotIds } from "./recovery-retention";
import {
  RecoveryHeadRecord,
  RecoveryMetadata,
  RecoveryPutResult,
  RecoverySnapshotV1,
  RecoveryStorageMode,
  toRecoveryMetadata
} from "./recovery-types";

export interface RecoveryStore {
  readonly mode: RecoveryStorageMode;
  putIfNewer(snapshot: RecoverySnapshotV1, quota: RecoveryQuotaConfig): Promise<RecoveryPutResult>;
  acknowledge(scopeKey: string, sequence: number, snapshotId?: string): Promise<boolean>;
  listPendingMetadata(vaultScope: string, channel: string): Promise<RecoveryMetadata[]>;
  readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null>;
  markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean>;
  deleteSnapshot(snapshotId: string): Promise<boolean>;
  listProtectedAssetPaths(vaultScope: string, channel: string): Promise<Set<string>>;
  listProtectedAssetPathsForVault(vaultScope: string): Promise<Set<string>>;
  close(): void;
}

export class MemoryRecoveryStore implements RecoveryStore {
  readonly mode: RecoveryStorageMode = "memory-fallback";
  private readonly snapshots = new Map<string, RecoverySnapshotV1>();
  private readonly metadata = new Map<string, RecoveryMetadata>();
  private readonly heads = new Map<string, RecoveryHeadRecord>();

  async putIfNewer(snapshot: RecoverySnapshotV1, quota: RecoveryQuotaConfig): Promise<RecoveryPutResult> {
    if (snapshot.byteLength > quota.hardBytes) {
      return { stored: false, reason: "oversized" };
    }
    const existingHead = this.heads.get(snapshot.scopeKey);
    const incomingDraftRev = snapshot.draft?.draftRevision ?? 0;
    if (existingHead) {
      const olderThanLatest =
        snapshot.sequence < existingHead.latestSequence ||
        (snapshot.sequence === existingHead.latestSequence && incomingDraftRev <= (existingHead.latestDraftRevision ?? 0));
      const olderThanAcked =
        snapshot.sequence <= existingHead.ackedSequence &&
        !(snapshot.draft && incomingDraftRev > (existingHead.ackedDraftRevision ?? 0));
      if (olderThanLatest || olderThanAcked) {
        return { stored: false, reason: "stale" };
      }
    }
    const scopeRecords = [...this.metadata.values()].filter(
      (m) => m.vaultScope === snapshot.vaultScope && m.channel === snapshot.channel
    );
    const { evictIds, canFit } = selectEvictableSnapshotIds(scopeRecords, this.heads, snapshot.byteLength, snapshot.capturedAt, quota);
    for (const id of evictIds) {
      this.snapshots.delete(id);
      this.metadata.delete(id);
    }
    if (!canFit) {
      return { stored: false, reason: "quota", evictedCount: evictIds.length };
    }
    const meta = toRecoveryMetadata(snapshot);
    this.snapshots.set(snapshot.snapshotId, snapshot);
    this.metadata.set(snapshot.snapshotId, meta);
    this.heads.set(snapshot.scopeKey, {
      scopeKey: snapshot.scopeKey,
      vaultScope: snapshot.vaultScope,
      channel: snapshot.channel,
      latestSnapshotId: snapshot.snapshotId,
      latestSequence: snapshot.sequence,
      latestDraftRevision: Math.max(existingHead?.latestDraftRevision ?? 0, incomingDraftRev),
      ackedSequence: existingHead?.ackedSequence ?? -1,
      ackedDraftRevision: existingHead?.ackedDraftRevision ?? 0,
      updatedAt: snapshot.capturedAt
    });
    // Keep at most 2 latest snapshots per active scope.
    const sameScope = [...this.metadata.values()]
      .filter((m) => m.scopeKey === snapshot.scopeKey)
      .sort((a, b) => (b.sequence !== a.sequence ? b.sequence - a.sequence : (b.draftRevision ?? 0) - (a.draftRevision ?? 0)));
    for (let i = 2; i < sameScope.length; i += 1) {
      this.snapshots.delete(sameScope[i].snapshotId);
      this.metadata.delete(sameScope[i].snapshotId);
    }
    return { stored: true, evictedCount: evictIds.length };
  }

  async acknowledge(scopeKey: string, sequence: number, snapshotId?: string): Promise<boolean> {
    if (snapshotId) {
      const target = this.metadata.get(snapshotId);
      if (!target || target.scopeKey !== scopeKey || target.sequence > sequence) return false;
      this.metadata.delete(snapshotId);
      this.snapshots.delete(snapshotId);
      const hasRemainingForScope = [...this.metadata.values()].some((m) => m.scopeKey === scopeKey);
      const existingHead = this.heads.get(scopeKey);
      if (existingHead && !hasRemainingForScope) {
        this.heads.set(scopeKey, {
          ...existingHead,
          ackedSequence: Math.max(existingHead.ackedSequence, sequence),
          ackedDraftRevision: Math.max(existingHead.ackedDraftRevision ?? 0, target.draftRevision ?? 0),
          updatedAt: Date.now()
        });
      }
      return true;
    }
    const existingHead = this.heads.get(scopeKey);
    if (!existingHead && ![...this.metadata.values()].some((m) => m.scopeKey === scopeKey)) {
      return false;
    }
    const nextAcked = Math.max(existingHead?.ackedSequence ?? -1, sequence);
    if (existingHead) {
      this.heads.set(scopeKey, { ...existingHead, ackedSequence: nextAcked, updatedAt: Date.now() });
    }
    let removed = false;
    for (const [id, meta] of [...this.metadata.entries()]) {
      if (meta.scopeKey !== scopeKey) continue;
      if (meta.sequence <= nextAcked && !meta.boardCopyVerified) {
        this.metadata.delete(id);
        this.snapshots.delete(id);
        removed = true;
      }
    }
    return removed;
  }

  async listPendingMetadata(vaultScope: string, channel: string): Promise<RecoveryMetadata[]> {
    const out: RecoveryMetadata[] = [];
    for (const meta of this.metadata.values()) {
      if (meta.vaultScope !== vaultScope || meta.channel !== channel) continue;
      const head = this.heads.get(meta.scopeKey);
      if (head && meta.sequence <= head.ackedSequence) continue;
      out.push(meta);
    }
    return out.sort((a, b) => {
      if (a.scopeKey === b.scopeKey) {
        if (b.sequence !== a.sequence) return b.sequence - a.sequence;
        return (b.draftRevision ?? 0) - (a.draftRevision ?? 0);
      }
      return b.capturedAt - a.capturedAt;
    });
  }

  async readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null> {
    return this.snapshots.get(snapshotId) ?? null;
  }

  async markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean> {
    const snap = this.snapshots.get(snapshotId);
    const meta = this.metadata.get(snapshotId);
    if (!snap || !meta) return false;
    this.snapshots.set(snapshotId, { ...snap, boardCopyVerified: true });
    this.metadata.set(snapshotId, { ...meta, boardCopyVerified: true });
    return true;
  }

  async deleteSnapshot(snapshotId: string): Promise<boolean> {
    const meta = this.metadata.get(snapshotId);
    if (meta) {
      const head = this.heads.get(meta.scopeKey);
      if (head) {
        this.heads.set(meta.scopeKey, {
          ...head,
          ackedSequence: Math.max(head.ackedSequence, meta.sequence),
          updatedAt: Date.now()
        });
      }
    }
    const hadMeta = this.metadata.delete(snapshotId);
    const hadSnap = this.snapshots.delete(snapshotId);
    return hadMeta || hadSnap;
  }

  async listProtectedAssetPaths(vaultScope: string, channel: string): Promise<Set<string>> {
    const refs = new Set<string>();
    const pending = await this.listPendingMetadata(vaultScope, channel);
    for (const meta of pending) {
      for (const path of meta.assetPaths) refs.add(path);
    }
    return refs;
  }

  async listProtectedAssetPathsForVault(vaultScope: string): Promise<Set<string>> {
    const refs = new Set<string>();
    for (const meta of this.metadata.values()) {
      if (meta.vaultScope !== vaultScope) continue;
      const head = this.heads.get(meta.scopeKey);
      if (head && meta.sequence <= head.ackedSequence && !meta.boardCopyVerified) continue;
      for (const path of meta.assetPaths) refs.add(path);
    }
    return refs;
  }

  close(): void {
    // Nothing to release for in-memory store.
  }
}
