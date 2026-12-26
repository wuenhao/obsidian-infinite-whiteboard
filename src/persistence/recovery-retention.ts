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

/**
 * Selects only evictable recovery snapshots (priority: acknowledged -> superseded older
 * checkpoints -> expired superseded). NEVER evicts the sole unresolved snapshot of any scope.
 */
export function selectEvictableSnapshotIds(
  records: readonly RecoveryMetadata[],
  heads: ReadonlyMap<string, RecoveryHeadRecord>,
  incomingBytes: number,
  now: number,
  quota: RecoveryQuotaConfig
): { evictIds: string[]; canFit: boolean } {
  const byScope = new Map<string, RecoveryMetadata[]>();
  let totalBytes = 0;
  for (const rec of records) {
    totalBytes += rec.byteLength;
    const list = byScope.get(rec.scopeKey);
    if (list) list.push(rec);
    else byScope.set(rec.scopeKey, [rec]);
  }
  for (const list of byScope.values()) {
    list.sort((a, b) => b.sequence - a.sequence);
  }

  const acked: RecoveryMetadata[] = [];
  const superseded: RecoveryMetadata[] = [];
  const expiredSuperseded: RecoveryMetadata[] = [];

  for (const [scopeKey, list] of byScope) {
    const head = heads.get(scopeKey);
    const ackedSeq = head?.ackedSequence ?? -1;
    list.forEach((rec, index) => {
      if (rec.sequence <= ackedSeq) {
        acked.push(rec);
      } else if (index > 0) {
        if (now - rec.capturedAt > quota.checkpointExpiryMs) {
          expiredSuperseded.push(rec);
        } else {
          superseded.push(rec);
        }
      }
      // index === 0 && rec.sequence > ackedSeq: sole latest unresolved snapshot — NEVER auto-evict!
    });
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
  const unresolvedScopes = new Set<string>();
  for (const [scopeKey, list] of byScope) {
    const head = heads.get(scopeKey);
    const ackedSeq = head?.ackedSequence ?? -1;
    if (list.some((rec) => rec.sequence > ackedSeq || rec.boardCopyVerified)) {
      unresolvedScopes.add(scopeKey);
    }
  }
  return {
    evictIds,
    canFit: incomingBytes <= quota.hardBytes && projected <= quota.totalBytes && unresolvedScopes.size <= Math.max(1, quota.maxUnresolved)
  };
}
