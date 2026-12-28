import { RecoveryHeadRecord, RecoveryMetadata } from "./recovery-types";

export interface RecoveryQuotaConfig {
  readonly softBytes: number;
  readonly hardBytes: number;
  readonly totalBytes: number;
  readonly maxUnresolved: number;
  readonly checkpointExpiryMs: number;
  readonly reminderDays: number;
}

const MIB = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export const MOBILE_RECOVERY_QUOTA: RecoveryQuotaConfig = {
  softBytes: 16 * MIB,
  hardBytes: 32 * MIB,
  totalBytes: 64 * MIB,
  maxUnresolved: 10,
  checkpointExpiryMs: 7 * DAY_MS,
  reminderDays: 30
};

export const DESKTOP_RECOVERY_QUOTA: RecoveryQuotaConfig = {
  softBytes: 32 * MIB,
  hardBytes: 64 * MIB,
  totalBytes: 128 * MIB,
  maxUnresolved: 20,
  checkpointExpiryMs: 7 * DAY_MS,
  reminderDays: 30
};

export function getRecoveryQuota(isMobile: boolean): RecoveryQuotaConfig {
  return isMobile ? MOBILE_RECOVERY_QUOTA : DESKTOP_RECOVERY_QUOTA;
}

/** Deterministic newest-first ordering shared by both recovery store backends. */
export function compareRecoveryOrder(a: RecoveryMetadata, b: RecoveryMetadata): number {
  if (b.sequence !== a.sequence) return b.sequence - a.sequence;
  const draftDiff = (b.draftRevision ?? 0) - (a.draftRevision ?? 0);
  if (draftDiff !== 0) return draftDiff;
  return b.capturedAt - a.capturedAt;
}

/**
 * Shared resolution predicate used by listing, ACK, retention, and asset protection.
 * A normal board ACK (with ackedDraftRevision below a snapshot's draftRevision) NEVER
 * hides or resolves an uncommitted draft, and a verified board copy with a pending
 * orphan draft remains unresolved until explicitly dismissed or acknowledged by snapshotId.
 */
export function isSnapshotUnresolved(
  meta: RecoveryMetadata,
  head: RecoveryHeadRecord | undefined
): boolean {
  if (meta.boardCopyVerified && meta.hasDraft) return true;
  if (!head) return true;
  if (meta.sequence > head.ackedSequence) return true;
  if (meta.hasDraft && (meta.draftRevision ?? 0) > (head.ackedDraftRevision ?? 0)) return true;
  return false;
}

export interface IncomingRecoveryWrite {
  readonly scopeKey: string;
  readonly byteLength: number;
}

/**
 * Selects only evictable recovery snapshots (priority: acknowledged -> superseded older
 * checkpoints -> expired superseded). NEVER evicts the sole unresolved snapshot of any scope
 * or any verified-board orphan draft. Computes canFit before returning eviction IDs so a
 * rejected write never deletes existing records.
 */
export function selectEvictableSnapshotIds(
  records: readonly RecoveryMetadata[],
  heads: ReadonlyMap<string, RecoveryHeadRecord>,
  incoming: number | IncomingRecoveryWrite,
  now: number,
  quota: RecoveryQuotaConfig
): { evictIds: string[]; canFit: boolean } {
  const incomingBytes = typeof incoming === "number" ? incoming : incoming.byteLength;
  const incomingScopeKey = typeof incoming === "number" ? null : incoming.scopeKey;

  if (incomingBytes > quota.hardBytes) {
    return { evictIds: [], canFit: false };
  }

  const byScope = new Map<string, RecoveryMetadata[]>();
  const unresolvedScopes = new Set<string>();
  let totalBytes = 0;
  for (const rec of records) {
    totalBytes += rec.byteLength;
    const list = byScope.get(rec.scopeKey);
    if (list) list.push(rec);
    else byScope.set(rec.scopeKey, [rec]);
  }
  for (const [scopeKey, list] of byScope) {
    list.sort(compareRecoveryOrder);
    const head = heads.get(scopeKey);
    if (list.some((rec) => isSnapshotUnresolved(rec, head))) {
      unresolvedScopes.add(scopeKey);
    }
  }

  const maxScopes = Math.max(1, quota.maxUnresolved);
  const scopeCountOk = incomingScopeKey === null
    ? unresolvedScopes.size <= maxScopes
    : unresolvedScopes.has(incomingScopeKey) || (unresolvedScopes.size + 1) <= maxScopes;
  if (!scopeCountOk) {
    return { evictIds: [], canFit: false };
  }

  const acked: RecoveryMetadata[] = [];
  const superseded: RecoveryMetadata[] = [];
  const expiredSuperseded: RecoveryMetadata[] = [];

  for (const [scopeKey, list] of byScope) {
    const head = heads.get(scopeKey);
    let unresolvedIndex = 0;
    for (const rec of list) {
      if (!isSnapshotUnresolved(rec, head)) {
        acked.push(rec);
        continue;
      }
      if (rec.boardCopyVerified && rec.hasDraft) {
        // Orphan draft whose board copy was saved: NEVER auto-evict under quota pressure.
        unresolvedIndex += 1;
        continue;
      }
      if (unresolvedIndex > 0) {
        if (now - rec.capturedAt > quota.checkpointExpiryMs) {
          expiredSuperseded.push(rec);
        } else {
          superseded.push(rec);
        }
      }
      unresolvedIndex += 1;
    }
  }

  const sortOldest = (a: RecoveryMetadata, b: RecoveryMetadata) => a.capturedAt - b.capturedAt;
  acked.sort(sortOldest);
  expiredSuperseded.sort(sortOldest);
  superseded.sort(sortOldest);

  const evictIds: string[] = [];
  let projected = totalBytes + incomingBytes;
  for (const group of [acked, expiredSuperseded, superseded]) {
    for (const rec of group) {
      if (projected <= quota.totalBytes) break;
      evictIds.push(rec.snapshotId);
      projected -= rec.byteLength;
    }
  }

  if (projected > quota.totalBytes) {
    return { evictIds: [], canFit: false };
  }
  return { evictIds, canFit: true };
}
