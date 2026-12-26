import { compareRecoveryOrder, isSnapshotUnresolved, RecoveryQuotaConfig, selectEvictableSnapshotIds } from "./recovery-retention";
import {
  RecoveryHeadRecord,
  RecoveryMetadata,
  RecoveryPutResult,
  RecoverySnapshotV1,
  RecoveryStorageMode,
  toRecoveryMetadata
} from "./recovery-types";

export interface VaultReferenceState {
  readonly refs: Set<string>;
  readonly fingerprint: string;
}

export function buildReferenceFingerprint(
  metas: readonly RecoveryMetadata[],
  heads: readonly RecoveryHeadRecord[]
): string {
  const metaParts = metas
    .map((m) => `${m.snapshotId}:${m.scopeKey}:${m.sequence}:${m.draftRevision ?? 0}:${m.boardCopyVerified ? 1 : 0}:${m.capturedAt}:${[...m.assetPaths].sort().join(",")}`)
    .sort();
  const headParts = heads
    .map((h) => `${h.scopeKey}:${h.latestSequence}:${h.latestDraftRevision ?? 0}:${h.ackedSequence}:${h.ackedDraftRevision ?? 0}:${h.updatedAt}`)
    .sort();
  return `${metaParts.join("|")}#${headParts.join("|")}`;
}

export const MAX_IDLE_HEADS_PER_CHANNEL = 64;
export const IDLE_HEAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface RecoveryHeadPruneOptions {
  readonly maxIdleHeads?: number;
  readonly idleHeadTtlMs?: number;
  readonly now?: number;
}

export interface RecoveryStore {
  readonly mode: RecoveryStorageMode;
  putIfNewer(snapshot: RecoverySnapshotV1, quota: RecoveryQuotaConfig): Promise<RecoveryPutResult>;
  acknowledge(
    scopeKey: string,
    sequence: number,
    snapshotId?: string,
    ackedDraftRevision?: number,
    pruneOptions?: RecoveryHeadPruneOptions
  ): Promise<boolean>;
  listPendingMetadata(vaultScope: string, channel: string): Promise<RecoveryMetadata[]>;
  readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null>;
  markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean>;
  deleteSnapshot(snapshotId: string, pruneOptions?: RecoveryHeadPruneOptions): Promise<boolean>;
  listProtectedAssetPaths(vaultScope: string, channel: string): Promise<Set<string>>;
  listProtectedAssetPathsForVault(vaultScope: string): Promise<Set<string>>;
  readVaultReferenceState?(vaultScope: string): Promise<VaultReferenceState>;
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
    const isVerifiedOrphan = Boolean(snapshot.boardCopyVerified && snapshot.hasDraft);
    let newerThanHead = !existingHead;
    if (existingHead) {
      const olderThanLatest =
        snapshot.sequence < existingHead.latestSequence ||
        (snapshot.sequence === existingHead.latestSequence && incomingDraftRev <= (existingHead.latestDraftRevision ?? 0));
      const olderThanAcked =
        snapshot.sequence <= existingHead.ackedSequence &&
        !(snapshot.draft && incomingDraftRev > (existingHead.ackedDraftRevision ?? 0));
      newerThanHead = !olderThanLatest;
      if (!isVerifiedOrphan && (olderThanLatest || olderThanAcked)) {
        return { stored: false, reason: "stale" };
      }
    }
    const scopeRecords = [...this.metadata.values()].filter(
      (m) => m.vaultScope === snapshot.vaultScope && m.channel === snapshot.channel
    );
    const { evictIds, canFit } = selectEvictableSnapshotIds(
      scopeRecords,
      this.heads,
      { scopeKey: snapshot.scopeKey, byteLength: snapshot.byteLength },
      snapshot.capturedAt,
      quota
    );
    // M3-03: reject before evicting anything so a failed write never deletes old records.
    if (!canFit) {
      return { stored: false, reason: "quota", evictedCount: 0 };
    }
    for (const id of evictIds) {
      this.snapshots.delete(id);
      this.metadata.delete(id);
    }
    const meta = toRecoveryMetadata(snapshot);
    this.snapshots.set(snapshot.snapshotId, snapshot);
    this.metadata.set(snapshot.snapshotId, meta);
    this.heads.set(snapshot.scopeKey, {
      scopeKey: snapshot.scopeKey,
      vaultScope: snapshot.vaultScope,
      channel: snapshot.channel,
      latestSnapshotId: newerThanHead ? snapshot.snapshotId : existingHead!.latestSnapshotId,
      latestSequence: Math.max(existingHead?.latestSequence ?? -1, snapshot.sequence),
      latestDraftRevision: Math.max(existingHead?.latestDraftRevision ?? 0, incomingDraftRev),
      ackedSequence: existingHead?.ackedSequence ?? -1,
      ackedDraftRevision: existingHead?.ackedDraftRevision ?? 0,
      updatedAt: snapshot.capturedAt
    });
    // Keep at most 2 latest snapshots per active scope PLUS any verified-board orphan drafts.
    const sameScope = [...this.metadata.values()]
      .filter((m) => m.scopeKey === snapshot.scopeKey)
      .sort(compareRecoveryOrder);
    for (let i = 2; i < sameScope.length; i += 1) {
      const candidate = sameScope[i];
      if (candidate.boardCopyVerified && candidate.hasDraft) continue;
      this.snapshots.delete(candidate.snapshotId);
      this.metadata.delete(candidate.snapshotId);
    }
    return { stored: true, evictedCount: evictIds.length };
  }

  async acknowledge(
    scopeKey: string,
    sequence: number,
    snapshotId?: string,
    ackedDraftRevision?: number,
    pruneOptions?: RecoveryHeadPruneOptions
  ): Promise<boolean> {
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
          ackedDraftRevision: Math.max(existingHead.ackedDraftRevision ?? 0, ackedDraftRevision ?? target.draftRevision ?? 0),
          updatedAt: pruneOptions?.now ?? Date.now()
        });
        this.pruneIdleHeads(existingHead.vaultScope, existingHead.channel, scopeKey, pruneOptions);
      }
      return true;
    }
    const existingHead = this.heads.get(scopeKey);
    const hasScopeMetas = [...this.metadata.values()].some((m) => m.scopeKey === scopeKey);
    if (!existingHead && !hasScopeMetas) {
      return false;
    }
    const nextAckedSeq = Math.max(existingHead?.ackedSequence ?? -1, sequence);
    const nextAckedDraftRev = ackedDraftRevision !== undefined
      ? Math.max(existingHead?.ackedDraftRevision ?? 0, ackedDraftRevision)
      : (existingHead?.ackedDraftRevision ?? 0);
    const now = pruneOptions?.now ?? Date.now();
    const nextHead: RecoveryHeadRecord | undefined = existingHead
      ? {
          ...existingHead,
          latestSequence: Math.max(existingHead.latestSequence, nextAckedSeq),
          ackedSequence: nextAckedSeq,
          ackedDraftRevision: nextAckedDraftRev,
          updatedAt: now
        }
      : undefined;
    if (nextHead) {
      this.heads.set(scopeKey, nextHead);
    }
    let removed = false;
    for (const [id, meta] of [...this.metadata.entries()]) {
      if (meta.scopeKey !== scopeKey) continue;
      if (nextHead && !isSnapshotUnresolved(meta, nextHead)) {
        this.metadata.delete(id);
        this.snapshots.delete(id);
        removed = true;
      } else if (!nextHead && meta.sequence <= nextAckedSeq && !(meta.boardCopyVerified && meta.hasDraft) && !(meta.hasDraft && (meta.draftRevision ?? 0) > nextAckedDraftRev)) {
        this.metadata.delete(id);
        this.snapshots.delete(id);
        removed = true;
      }
    }
    if (nextHead) {
      this.pruneIdleHeads(nextHead.vaultScope, nextHead.channel, scopeKey, pruneOptions);
    }
    return removed;
  }

  private pruneIdleHeads(
    vaultScope: string,
    channel: string,
    protectedScopeKey: string,
    options?: RecoveryHeadPruneOptions
  ): void {
    const now = options?.now ?? Date.now();
    const ttl = options?.idleHeadTtlMs ?? IDLE_HEAD_TTL_MS;
    const maxIdle = Math.max(1, options?.maxIdleHeads ?? MAX_IDLE_HEADS_PER_CHANNEL);
    const activeScopes = new Set<string>();
    for (const meta of this.metadata.values()) {
      if (meta.vaultScope === vaultScope && meta.channel === channel) {
        activeScopes.add(meta.scopeKey);
      }
    }
    const idle: RecoveryHeadRecord[] = [];
    for (const head of this.heads.values()) {
      if (head.vaultScope !== vaultScope || head.channel !== channel) continue;
      if (activeScopes.has(head.scopeKey)) continue;
      if (head.scopeKey !== protectedScopeKey && now - head.updatedAt > ttl) {
        this.heads.delete(head.scopeKey);
        continue;
      }
      idle.push(head);
    }
    if (idle.length <= maxIdle) return;
    idle.sort((a, b) => a.updatedAt - b.updatedAt);
    let toRemove = idle.length - maxIdle;
    for (const candidate of idle) {
      if (toRemove <= 0) break;
      if (candidate.scopeKey === protectedScopeKey) continue;
      this.heads.delete(candidate.scopeKey);
      toRemove -= 1;
    }
  }

  async listPendingMetadata(vaultScope: string, channel: string): Promise<RecoveryMetadata[]> {
    const out: RecoveryMetadata[] = [];
    for (const meta of this.metadata.values()) {
      if (meta.vaultScope !== vaultScope || meta.channel !== channel) continue;
      if (!isSnapshotUnresolved(meta, this.heads.get(meta.scopeKey))) continue;
      out.push(meta);
    }
    return out.sort((a, b) => {
      if (a.scopeKey === b.scopeKey) return compareRecoveryOrder(a, b);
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

  async deleteSnapshot(snapshotId: string, pruneOptions?: RecoveryHeadPruneOptions): Promise<boolean> {
    const meta = this.metadata.get(snapshotId);
    const hadMeta = this.metadata.delete(snapshotId);
    const hadSnap = this.snapshots.delete(snapshotId);
    if (meta) {
      // B3-01: only advance scope ack watermark when NO sibling snapshots remain.
      const hasRemaining = [...this.metadata.values()].some((m) => m.scopeKey === meta.scopeKey);
      const head = this.heads.get(meta.scopeKey);
      if (head && !hasRemaining) {
        this.heads.set(meta.scopeKey, {
          ...head,
          ackedSequence: Math.max(head.ackedSequence, meta.sequence),
          ackedDraftRevision: Math.max(head.ackedDraftRevision ?? 0, meta.draftRevision ?? 0),
          updatedAt: pruneOptions?.now ?? Date.now()
        });
        this.pruneIdleHeads(head.vaultScope, head.channel, meta.scopeKey, pruneOptions);
      }
    }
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
    return (await this.readVaultReferenceState(vaultScope)).refs;
  }

  async readVaultReferenceState(vaultScope: string): Promise<VaultReferenceState> {
    const metas: RecoveryMetadata[] = [];
    const heads: RecoveryHeadRecord[] = [];
    const refs = new Set<string>();
    for (const h of this.heads.values()) {
      if (h.vaultScope === vaultScope) heads.push(h);
    }
    for (const meta of this.metadata.values()) {
      if (meta.vaultScope !== vaultScope) continue;
      metas.push(meta);
      if (!isSnapshotUnresolved(meta, this.heads.get(meta.scopeKey))) continue;
      for (const path of meta.assetPaths) refs.add(path);
    }
    return { refs, fingerprint: buildReferenceFingerprint(metas, heads) };
  }

  close(): void {
    // Nothing to release for in-memory store.
  }
}
