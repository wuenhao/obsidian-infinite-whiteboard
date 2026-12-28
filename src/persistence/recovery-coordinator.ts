import { App, Notice, TFile } from "obsidian";
import { t } from "../i18n";
import { makeId, parseBoard } from "../model/board";
import { referencedAssetPaths } from "../model/element-visitor";
import { BoardData } from "../model/types";
import { hasIndexedDbSupport, resolveVaultRecoveryScope } from "../platform/recovery-scope";
import { IndexedDbRecoveryStore } from "./indexeddb-recovery-store";
import { getRecoveryQuota, RecoveryQuotaConfig } from "./recovery-retention";
import { MemoryRecoveryStore, RecoveryStore } from "./recovery-store";
import {
  makeRecoveryScopeKey,
  RecoveryMetadata,
  RecoveryPutResult,
  RecoveryReason,
  RecoverySnapshotV1,
  RecoveryStorageMode,
  RecoveryTextDraftV1
} from "./recovery-types";
import { computeContentChecksum, computeContentMetrics, extractSnapshotAssetPaths, utf8ByteLength } from "./recovery-validation";
import { serializeBoard } from "./serialization";
import { UnsavedBoardRecovery } from "./unsaved-recovery";

const BACKOFF_MS = [2000, 5000, 15000, 60000] as const;
const MAX_VERSION_CURSORS = 128;
const MAX_DISCARDED_SNAPSHOT_IDS = 256;
const PRE_INIT_MAX_ENTRIES = 16;
const PRE_INIT_MAX_BYTES = 16 * 1024 * 1024;

interface PreInitEntry {
  params: CaptureRecoveryParams;
  byteLength: number;
  tempSnapshotId?: string;
  boardCopyVerified?: boolean;
}

export type RecoveryReadResult =
  | { readonly status: "found"; readonly snapshot: RecoverySnapshotV1 }
  | { readonly status: "missing" }
  | { readonly status: "error" };

interface AckWatermark {
  sequence: number;
  draftRevision: number;
}

export interface CaptureRecoveryParams {
  writerId: string;
  sessionId: string;
  sourcePath: string;
  documentId: string;
  baseRevisionId: string;
  editRevision: number;
  sourceSchemaVersion: number;
  reason: RecoveryReason;
  board?: BoardData;
  raw?: string;
  assetPaths?: string[];
  draft?: RecoveryTextDraftV1;
}

export type CheckpointScheduleMode = "ordinary" | "draft";

interface PendingSessionWrite {
  timer: number;
  token: number;
  ordinaryDueAt?: number;
  ordinaryDelayMs?: number;
  draftDueAt?: number;
  draftDelayMs?: number;
  ordinaryGetParams?: () => CaptureRecoveryParams | null;
  draftGetParams?: () => CaptureRecoveryParams | null;
  isBlocked?: () => boolean;
}

interface RetryTimerEntry {
  timer: number;
  token: number;
  sequence: number;
  draftRevision: number;
}

interface VersionCursor {
  sequence: number;
  draftRevision: number;
  token: number;
}

function compareVersions(aSeq: number, aDraft: number, bSeq: number, bDraft: number): number {
  if (aSeq !== bSeq) return aSeq - bSeq;
  return aDraft - bDraft;
}

function draftsEqual(a?: RecoveryTextDraftV1, b?: RecoveryTextDraftV1): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.elementId === b.elementId &&
    a.elementType === b.elementType &&
    a.text === b.text &&
    a.draftRevision === b.draftRevision
  );
}

/**
 * Plugin-owned crash recovery coordinator.
 * Uses IndexedDB when Vault-scoped storage and IDB readwrite are available,
 * and degrades cleanly to MemoryRecoveryStore otherwise.
 */
export class BoardRecoveryCoordinator {
  private store: RecoveryStore = new MemoryRecoveryStore();
  private vaultScope: string | null = null;
  private channel = "infinite-board";
  private quota: RecoveryQuotaConfig = getRecoveryQuota(false);
  private backoffMs: readonly number[] = BACKOFF_MS;
  private degradedReason: string | null = null;
  private initialized = false;
  private nextToken = 1;
  private readonly pendingByScope = new Map<string, PendingSessionWrite>();
  private readonly inFlightScopes = new Set<string>();
  private readonly queuedByScope = new Map<string, { params: CaptureRecoveryParams; token: number; snapshotId: string }>();
  private readonly retryTimersByScope = new Map<string, RetryTimerEntry>();
  private readonly latestVersionByScope = new Map<string, VersionCursor>();
  private readonly preInitByScope = new Map<string, PreInitEntry>();
  private readonly preInitOrphansById = new Map<string, { scopeKey: string; entry: PreInitEntry }>();
  private readonly ackedWatermarkByScope = new Map<string, AckWatermark>();
  private readonly discardedSnapshotIds = new Set<string>();
  private readonly verifiedOrphanSnapshotIds = new Set<string>();
  private readonly aliasesByCanonical = new Map<string, Set<string>>();
  private totalAliasCount = 0;
  private preInitBytes = 0;
  private mutationVersion = 0;
  private disposed = false;
  private lastWarningAt = 0;

  constructor(readonly sessionMemory: UnsavedBoardRecovery) {}

  get refMutationVersion(): number {
    return this.mutationVersion;
  }

  get storageMode(): RecoveryStorageMode {
    return this.store.mode;
  }

  get scope(): string | null {
    return this.vaultScope;
  }

  get canVerifyPersistentReferences(): { readonly trusted: boolean; readonly reason?: string } {
    if (!this.initialized || this.disposed) {
      return { trusted: false, reason: "not-initialized" };
    }
    if (this.store.mode === "indexeddb") {
      return { trusted: true };
    }
    if (this.degradedReason === "injected-memory") {
      return { trusted: true };
    }
    return { trusted: false, reason: this.degradedReason ?? "persistent-store-unavailable" };
  }

  get degradationReason(): string | null {
    return this.degradedReason;
  }

  get activeChannel(): string {
    return this.channel;
  }

  get quotaConfig(): RecoveryQuotaConfig {
    return this.quota;
  }

  get preInitPendingCount(): number {
    return this.preInitByScope.size + this.preInitOrphansById.size;
  }

  get preInitPendingBytes(): number {
    return this.preInitBytes;
  }

  isExplicitlyDiscarded(snapshotId: string): boolean {
    return this.isDiscardedSnapshotId(snapshotId);
  }

  private isDiscardedSnapshotId(snapshotId: string): boolean {
    return this.discardedSnapshotIds.has(snapshotId) || this.sessionMemory.wasMirrorDiscarded(snapshotId);
  }

  private isVerifiedOrphanId(snapshotId: string): boolean {
    return this.verifiedOrphanSnapshotIds.has(snapshotId) || this.sessionMemory.wasMirrorPromotedToOrphan(snapshotId);
  }

  private recordVerifiedOrphanId(snapshotId: string): void {
    this.verifiedOrphanSnapshotIds.delete(snapshotId);
    this.verifiedOrphanSnapshotIds.add(snapshotId);
    while (this.verifiedOrphanSnapshotIds.size > MAX_DISCARDED_SNAPSHOT_IDS) {
      const oldest = this.verifiedOrphanSnapshotIds.values().next().value;
      if (oldest === undefined) break;
      this.verifiedOrphanSnapshotIds.delete(oldest);
    }
  }

  private recordDiscardedSnapshotId(snapshotId: string): void {
    this.discardedSnapshotIds.delete(snapshotId);
    this.discardedSnapshotIds.add(snapshotId);
    while (this.discardedSnapshotIds.size > MAX_DISCARDED_SNAPSHOT_IDS) {
      const oldest = this.discardedSnapshotIds.values().next().value;
      if (oldest === undefined) break;
      this.discardedSnapshotIds.delete(oldest);
    }
  }

  private linkAliasSnapshot(canonicalId: string, aliasId: string): void {
    if (!canonicalId || !aliasId || canonicalId === aliasId) return;
    let set = this.aliasesByCanonical.get(canonicalId);
    if (set?.has(aliasId)) return;
    // MIN9-01: enforce global cap across all canonical sets combined.
    while (this.totalAliasCount >= MAX_DISCARDED_SNAPSHOT_IDS) {
      const oldestCanonical = this.aliasesByCanonical.keys().next().value;
      if (oldestCanonical === undefined) break;
      const oldestSet = this.aliasesByCanonical.get(oldestCanonical);
      if (!oldestSet || oldestSet.size === 0) {
        this.aliasesByCanonical.delete(oldestCanonical);
        continue;
      }
      const oldestAlias = oldestSet.values().next().value;
      if (oldestAlias === undefined) {
        this.aliasesByCanonical.delete(oldestCanonical);
        continue;
      }
      oldestSet.delete(oldestAlias);
      this.totalAliasCount = Math.max(0, this.totalAliasCount - 1);
      if (oldestSet.size === 0) this.aliasesByCanonical.delete(oldestCanonical);
    }
    set = this.aliasesByCanonical.get(canonicalId);
    if (!set) {
      set = new Set<string>();
      this.aliasesByCanonical.set(canonicalId, set);
    }
    if (!set.has(aliasId)) {
      set.add(aliasId);
      this.totalAliasCount += 1;
    }
  }

  /** M9-01: allow modal exact-identity dedup to compensate if async stale alias linking previously failed. */
  registerVerifiedDuplicateAlias(canonicalId: string, aliasId: string): void {
    if (!canonicalId || !aliasId || canonicalId === aliasId) return;
    if (this.isDiscardedSnapshotId(canonicalId) || this.isDiscardedSnapshotId(aliasId)) return;
    this.linkAliasSnapshot(canonicalId, aliasId);
  }

  private discardAliasesFor(canonicalId: string): void {
    const aliases = this.aliasesByCanonical.get(canonicalId);
    if (!aliases) return;
    this.aliasesByCanonical.delete(canonicalId);
    this.totalAliasCount = Math.max(0, this.totalAliasCount - aliases.size);
    for (const aliasId of aliases) {
      this.recordDiscardedSnapshotId(aliasId);
      this.sessionMemory.recordDiscardedMirrorId(aliasId);
      this.removePreInitOrphan(aliasId);
      for (const [scopeKey, entry] of [...this.preInitByScope.entries()]) {
        if (entry.tempSnapshotId === aliasId) {
          this.removePreInitEntry(scopeKey);
        }
      }
      this.sessionMemory.completeExactMirror(aliasId, true);
    }
  }

  /** B9-01: before clearing pre-init queues on init failure/degradation, protect every verified orphan in memory. */
  private retainPreInitOrphansInMemory(): void {
    const candidates: PreInitEntry[] = [];
    for (const rec of this.preInitOrphansById.values()) {
      candidates.push(rec.entry);
    }
    for (const entry of this.preInitByScope.values()) {
      const isVerified = Boolean(
        entry.boardCopyVerified ||
        (entry.tempSnapshotId && this.isVerifiedOrphanId(entry.tempSnapshotId))
      );
      if (isVerified) candidates.push(entry);
    }
    for (const entry of candidates) {
      const item = entry.params;
      if (!item.draft) continue;
      if (entry.tempSnapshotId && this.isDiscardedSnapshotId(entry.tempSnapshotId)) continue;
      const raw = item.raw ?? (item.board ? serializeBoard(item.board) : "");
      if (!raw) continue;
      this.sessionMemory.retainVerifiedOrphan({
        key: `${item.writerId}:${item.sessionId}`,
        sourcePath: item.sourcePath,
        raw,
        draft: item.draft,
        editRevision: item.editRevision,
        mirrorId: entry.tempSnapshotId
      });
    }
  }

  private clearPreInitQueue(): void {
    this.preInitByScope.clear();
    this.preInitOrphansById.clear();
    this.preInitBytes = 0;
  }

  private removePreInitEntry(scopeKey: string): void {
    const existing = this.preInitByScope.get(scopeKey);
    if (!existing) return;
    this.preInitByScope.delete(scopeKey);
    this.preInitBytes = Math.max(0, this.preInitBytes - existing.byteLength);
  }

  private removePreInitOrphan(snapshotId: string): void {
    const existing = this.preInitOrphansById.get(snapshotId);
    if (!existing) return;
    this.preInitOrphansById.delete(snapshotId);
    this.preInitBytes = Math.max(0, this.preInitBytes - existing.entry.byteLength);
  }

  private movePreInitEntryToOrphan(snapshotId: string): boolean {
    if (this.preInitOrphansById.has(snapshotId)) return true;
    for (const [scopeKey, entry] of [...this.preInitByScope.entries()]) {
      if (entry.tempSnapshotId === snapshotId) {
        this.preInitByScope.delete(scopeKey);
        entry.boardCopyVerified = true;
        this.preInitOrphansById.set(snapshotId, { scopeKey, entry });
        return true;
      }
    }
    return false;
  }

  private isResolvedByWatermark(scopeKey: string, seq: number, draftRev: number, hasDraft: boolean): boolean {
    const wm = this.ackedWatermarkByScope.get(scopeKey);
    if (!wm) return false;
    return seq <= wm.sequence && !(hasDraft && draftRev > wm.draftRevision);
  }

  private enforceWatermarkBound(): void {
    if (this.ackedWatermarkByScope.size <= MAX_VERSION_CURSORS) return;
    for (const key of this.ackedWatermarkByScope.keys()) {
      if (this.ackedWatermarkByScope.size <= MAX_VERSION_CURSORS) break;
      if (this.pendingByScope.has(key) || this.inFlightScopes.has(key) || this.retryTimersByScope.has(key)) continue;
      this.ackedWatermarkByScope.delete(key);
    }
  }

  /** Allows deterministic store injection in Node tests. */
  configureForTest(
    store: RecoveryStore,
    vaultScope: string,
    channel: string,
    quota = getRecoveryQuota(false),
    backoffMs: readonly number[] = BACKOFF_MS
  ): void {
    this.store.close();
    this.store = store;
    this.vaultScope = vaultScope;
    this.channel = channel;
    this.quota = quota;
    this.backoffMs = backoffMs;
    this.degradedReason = store.mode === "memory-fallback" ? "injected-memory" : null;
    this.initialized = true;
    this.disposed = false;
  }

  async init(
    app: App,
    channel: string,
    isMobile: boolean,
    openStore: () => Promise<RecoveryStore> = () => IndexedDbRecoveryStore.open()
  ): Promise<void> {
    if (this.initialized || this.disposed) return;
    this.channel = channel || "infinite-board";
    this.quota = getRecoveryQuota(isMobile);
    const scopeInfo = resolveVaultRecoveryScope(app);
    if (!scopeInfo.persistentCapable || !scopeInfo.vaultScope) {
      this.vaultScope = `mem-${makeId("scope")}`;
      this.degradedReason = scopeInfo.reason ?? "unsupported-host-storage";
      this.store = new MemoryRecoveryStore();
      this.retainPreInitOrphansInMemory();
      this.clearPreInitQueue();
      this.initialized = true;
      return;
    }
    this.vaultScope = scopeInfo.vaultScope;
    if (!hasIndexedDbSupport()) {
      this.degradedReason = "indexeddb-unavailable";
      this.store = new MemoryRecoveryStore();
      this.retainPreInitOrphansInMemory();
      this.clearPreInitQueue();
      this.initialized = true;
      return;
    }
    try {
      const opened = await openStore();
      if (this.disposed) {
        // M3-04: plugin unloaded while DB open was in flight; close late connection immediately.
        this.clearPreInitQueue();
        opened.close();
        return;
      }
      // M5-01 + M5-02 + B8-01: migrate independently retained pre-init orphans FIRST, then coalesced normal entries.
      const pendingOrphans: Array<{ origScopeKey: string; entry: PreInitEntry; orphanId?: string }> = [
        ...this.preInitOrphansById.entries()
      ].map(([orphanId, rec]) => ({ origScopeKey: rec.scopeKey, entry: rec.entry, orphanId }));
      const pendingNormal: Array<{ origScopeKey: string; entry: PreInitEntry; orphanId?: string }> = [
        ...this.preInitByScope.entries()
      ]
        .sort(([, a], [, b]) =>
          compareVersions(a.params.editRevision, a.params.draft?.draftRevision ?? 0, b.params.editRevision, b.params.draft?.draftRevision ?? 0)
        )
        .map(([origScopeKey, entry]) => ({ origScopeKey, entry }));
      const pendingMigration = [...pendingOrphans, ...pendingNormal];
      this.store = opened;
      this.degradedReason = null;
      this.initialized = true;
      for (const { origScopeKey, entry, orphanId } of pendingMigration) {
        if (orphanId) {
          this.removePreInitOrphan(orphanId);
        } else {
          this.removePreInitEntry(origScopeKey);
        }
        if (this.disposed) {
          this.clearPreInitQueue();
          opened.close();
          return;
        }
        const item = entry.params;
        if (entry.tempSnapshotId && this.isDiscardedSnapshotId(entry.tempSnapshotId)) {
          continue;
        }
        const entryVerified = Boolean(
          orphanId ||
          entry.boardCopyVerified ||
          (entry.tempSnapshotId && this.isVerifiedOrphanId(entry.tempSnapshotId))
        );
        const draftRev = item.draft?.draftRevision ?? 0;
        if (!entryVerified && this.isResolvedByWatermark(origScopeKey, item.editRevision, draftRev, Boolean(item.draft))) {
          continue;
        }
        const resolvedScopeKey = this.scopeKeyFor(item.documentId, item.writerId, item.sessionId);
        if (!entryVerified && this.isResolvedByWatermark(resolvedScopeKey, item.editRevision, draftRev, Boolean(item.draft))) {
          continue;
        }
        const result = await this.writeSnapshot(resolvedScopeKey, item, entry.tempSnapshotId, entryVerified);
        if (this.disposed) {
          this.clearPreInitQueue();
          opened.close();
          return;
        }
        // M6-01 + M6-02 + B7-02: reconcile discards or ACKs that arrived while migration write was in flight.
        if (entry.tempSnapshotId && this.isDiscardedSnapshotId(entry.tempSnapshotId)) {
          if (result.stored) {
            try { await opened.deleteSnapshot(entry.tempSnapshotId); } catch { /* best-effort */ }
          }
          continue;
        }
        const entryVerifiedAfter = Boolean(
          entryVerified ||
          entry.boardCopyVerified ||
          (entry.tempSnapshotId && this.isVerifiedOrphanId(entry.tempSnapshotId))
        );
        if (
          !entryVerifiedAfter &&
          (this.isResolvedByWatermark(origScopeKey, item.editRevision, draftRev, Boolean(item.draft)) ||
            this.isResolvedByWatermark(resolvedScopeKey, item.editRevision, draftRev, Boolean(item.draft)))
        ) {
          if (result.stored) {
            const wm = this.ackedWatermarkByScope.get(resolvedScopeKey) ?? this.ackedWatermarkByScope.get(origScopeKey);
            if (wm) {
              try { await opened.acknowledge(resolvedScopeKey, wm.sequence, undefined, wm.draftRevision); } catch { /* best-effort */ }
            }
          }
          continue;
        }
        if (result.stored || result.reason === "stale") {
          if (entry.tempSnapshotId) {
            if (result.stored && entryVerifiedAfter) {
              try { await opened.markBoardRecoveredKeepDraft(entry.tempSnapshotId); } catch { /* best-effort */ }
            }
            this.sessionMemory.completeExactMirror(entry.tempSnapshotId, false, "transfer");
          } else {
            this.sessionMemory.completeIfResolved(
              `${item.writerId}:${item.sessionId}`,
              item.editRevision,
              draftRev
            );
          }
        } else if (entryVerifiedAfter && item.draft) {
          // B8-01: if migrating a verified orphan fails (e.g. quota), retain it explicitly in orphanDrafts and warn.
          const raw = item.raw ?? (item.board ? serializeBoard(item.board) : "");
          if (raw) {
            this.sessionMemory.retainVerifiedOrphan({
              key: `${item.writerId}:${item.sessionId}`,
              sourcePath: item.sourcePath,
              raw,
              draft: item.draft,
              editRevision: item.editRevision,
              mirrorId: entry.tempSnapshotId
            });
            new Notice(t("modal.unsavedFailed"), 7000);
          }
        }
      }
      this.clearPreInitQueue();
      return;
    } catch {
      if (this.disposed) {
        this.clearPreInitQueue();
        return;
      }
      this.degradedReason = "indexeddb-open-failed";
      this.store = new MemoryRecoveryStore();
      this.retainPreInitOrphansInMemory();
      this.clearPreInitQueue();
    }
    this.initialized = true;
  }

  scopeKeyFor(documentId: string, writerId: string, sessionId: string): string {
    return makeRecoveryScopeKey(this.vaultScope ?? "mem", this.channel, documentId, writerId, sessionId);
  }

  private armPendingTimer(scopeKey: string, entry: PendingSessionWrite): void {
    if (entry.timer) {
      window.clearTimeout(entry.timer);
      entry.timer = 0;
    }
    if (this.disposed) return;
    const nextDueAt = Math.min(entry.draftDueAt ?? Infinity, entry.ordinaryDueAt ?? Infinity);
    if (!Number.isFinite(nextDueAt)) {
      if (this.pendingByScope.get(scopeKey) === entry) {
        this.pendingByScope.delete(scopeKey);
        this.pruneVersionCursorIfIdle(scopeKey);
      }
      return;
    }
    const token = entry.token;
    const delay = Math.max(0, nextDueAt - Date.now());
    this.pendingByScope.set(scopeKey, entry);
    entry.timer = window.setTimeout(() => {
      if (this.disposed) return;
      const current = this.pendingByScope.get(scopeKey);
      if (!current || current !== entry || current.token !== token) return;
      current.timer = 0;
      const now = Date.now();
      const draftDue = current.draftDueAt !== undefined && current.draftDueAt <= now;
      const ordinaryDue = current.ordinaryDueAt !== undefined && current.ordinaryDueAt <= now;
      if (!draftDue && !ordinaryDue) {
        this.armPendingTimer(scopeKey, current);
        return;
      }
      if (current.isBlocked?.()) {
        // M-R2: never serialize mid-stroke or during active drag/preview; defer only due side(s).
        if (draftDue) current.draftDueAt = now + (current.draftDelayMs ?? 800);
        if (ordinaryDue) current.ordinaryDueAt = now + (current.ordinaryDelayMs ?? 900);
        this.armPendingTimer(scopeKey, current);
        return;
      }
      if (draftDue) {
        const getDraft = current.draftGetParams;
        current.draftDueAt = undefined;
        current.draftDelayMs = undefined;
        current.draftGetParams = undefined;
        const freshDraft = getDraft?.() ?? null;
        if (freshDraft) {
          if (this.pendingByScope.get(scopeKey)?.token === token) {
            this.pendingByScope.delete(scopeKey);
          }
          void this.captureImmediate(freshDraft, 0, token);
          return;
        }
        // M6-03: expired/committed draft MUST NOT trigger ordinary capture before ordinaryDueAt.
        if (!ordinaryDue) {
          this.armPendingTimer(scopeKey, current);
          return;
        }
      }
      if (ordinaryDue) {
        const getOrdinary = current.ordinaryGetParams;
        current.ordinaryDueAt = undefined;
        current.ordinaryDelayMs = undefined;
        current.ordinaryGetParams = undefined;
        const freshOrdinary = getOrdinary?.() ?? null;
        if (freshOrdinary) {
          if (current.draftDueAt !== undefined) {
            this.armPendingTimer(scopeKey, current);
          } else if (this.pendingByScope.get(scopeKey)?.token === token) {
            this.pendingByScope.delete(scopeKey);
          }
          void this.captureImmediate(freshOrdinary, 0, token);
          return;
        }
      }
      this.armPendingTimer(scopeKey, current);
    }, delay);
  }

  scheduleCheckpoint(
    scopeKey: string,
    delayMs: number,
    getParams: () => CaptureRecoveryParams | null,
    isBlocked?: () => boolean,
    mode: CheckpointScheduleMode = "ordinary"
  ): void {
    if (this.disposed) return;
    const safeDelay = Math.max(200, delayMs);
    const desiredDueAt = Date.now() + safeDelay;
    const existing = this.pendingByScope.get(scopeKey);
    const entry: PendingSessionWrite = existing ?? {
      timer: 0,
      token: this.nextToken++
    };
    entry.token = this.nextToken++;
    entry.isBlocked = isBlocked ?? entry.isBlocked;
    this.mutationVersion += 1;

    // M5-03 + B4-01 + M6-03:
    // - Separate draftDueAt and ordinaryDueAt on a single physical timer.
    // - "draft" preserves an earlier deadline so continuous typing never starves IME drafts.
    // - "ordinary" always resets ordinaryDueAt to preserve a genuine Pencil writing pause.
    if (mode === "draft") {
      entry.draftDueAt = entry.draftDueAt !== undefined ? Math.min(entry.draftDueAt, desiredDueAt) : desiredDueAt;
      entry.draftDelayMs = safeDelay;
      entry.draftGetParams = getParams;
    } else {
      entry.ordinaryDueAt = desiredDueAt;
      entry.ordinaryDelayMs = safeDelay;
      entry.ordinaryGetParams = getParams;
    }
    this.armPendingTimer(scopeKey, entry);
  }

  clearPendingDraftCheckpoint(documentId: string, writerId: string, sessionId: string): void {
    const scopeKey = this.scopeKeyFor(documentId, writerId, sessionId);
    const existing = this.pendingByScope.get(scopeKey);
    if (!existing) return;
    existing.draftDueAt = undefined;
    existing.draftDelayMs = undefined;
    existing.draftGetParams = undefined;
    this.armPendingTimer(scopeKey, existing);
  }

  cancelPendingCheckpoint(documentId: string, writerId: string, sessionId: string): void {
    const scopeKey = this.scopeKeyFor(documentId, writerId, sessionId);
    const existing = this.pendingByScope.get(scopeKey);
    if (existing?.timer) window.clearTimeout(existing.timer);
    this.pendingByScope.delete(scopeKey);
    const retryEntry = this.retryTimersByScope.get(scopeKey);
    if (retryEntry?.timer) window.clearTimeout(retryEntry.timer);
    this.retryTimersByScope.delete(scopeKey);
    this.pruneVersionCursorIfIdle(scopeKey);
  }

  private pruneVersionCursorIfIdle(scopeKey: string): void {
    if (
      this.pendingByScope.has(scopeKey) ||
      this.inFlightScopes.has(scopeKey) ||
      this.queuedByScope.has(scopeKey) ||
      this.retryTimersByScope.has(scopeKey)
    ) {
      return;
    }
    this.latestVersionByScope.delete(scopeKey);
  }

  private enforceVersionCursorBound(): void {
    if (this.latestVersionByScope.size <= MAX_VERSION_CURSORS) return;
    for (const key of this.latestVersionByScope.keys()) {
      if (this.latestVersionByScope.size <= MAX_VERSION_CURSORS) break;
      if (
        this.pendingByScope.has(key) ||
        this.inFlightScopes.has(key) ||
        this.queuedByScope.has(key) ||
        this.retryTimersByScope.has(key)
      ) {
        continue;
      }
      this.latestVersionByScope.delete(key);
    }
  }

  async captureImmediate(
    params: CaptureRecoveryParams,
    retryAttempt = 0,
    sourceToken?: number,
    preferredSnapshotId?: string
  ): Promise<RecoveryPutResult> {
    if (this.disposed) return { stored: false, reason: "error" };
    const scopeKey = this.scopeKeyFor(params.documentId, params.writerId, params.sessionId);
    const attemptSnapshotId = preferredSnapshotId ?? makeId("rec");
    const myToken = sourceToken ?? this.nextToken++;
    const incomingSeq = params.editRevision;
    const incomingDraftRev = params.draft?.draftRevision ?? 0;
    const hasDraft = Boolean(params.draft);
    const latest = this.latestVersionByScope.get(scopeKey);

    // M6-02: never write or retry snapshots already discarded or resolved by a newer ACK watermark.
    if (
      this.isDiscardedSnapshotId(attemptSnapshotId) ||
      this.isResolvedByWatermark(scopeKey, incomingSeq, incomingDraftRev, hasDraft)
    ) {
      return { stored: false, reason: "stale" };
    }

    if (retryAttempt > 0) {
      // B3-03 + M5-01: stale retry must never overwrite newer content.
      if (latest && compareVersions(incomingSeq, incomingDraftRev, latest.sequence, latest.draftRevision) < 0) {
        return { stored: false, reason: "stale" };
      }
      if (latest && compareVersions(incomingSeq, incomingDraftRev, latest.sequence, latest.draftRevision) === 0 && myToken < latest.token) {
        return { stored: false, reason: "stale" };
      }
    } else {
      if (!latest || compareVersions(incomingSeq, incomingDraftRev, latest.sequence, latest.draftRevision) >= 0) {
        this.latestVersionByScope.delete(scopeKey);
        this.latestVersionByScope.set(scopeKey, { sequence: incomingSeq, draftRevision: incomingDraftRev, token: myToken });
        this.enforceVersionCursorBound();
      }
      const existingPending = this.pendingByScope.get(scopeKey);
      if (existingPending && existingPending.token < myToken) {
        if (existingPending.timer) window.clearTimeout(existingPending.timer);
        this.pendingByScope.delete(scopeKey);
      }
      const existingRetry = this.retryTimersByScope.get(scopeKey);
      if (existingRetry?.timer) {
        window.clearTimeout(existingRetry.timer);
        this.retryTimersByScope.delete(scopeKey);
      }
    }

    if (!this.initialized) {
      // M5-01 + M5-02 + M6-01: coalesce pre-init captures by scope and bind exact mirrorId.
      const raw = params.raw ?? (params.board ? serializeBoard(params.board) : "");
      if (raw) {
        this.sessionMemory.capture(`${params.writerId}:${params.sessionId}`, params.sourcePath, raw, {
          draft: params.draft,
          editRevision: params.editRevision,
          mirrorId: attemptSnapshotId
        });
        const byteLength = utf8ByteLength(raw) + (params.draft ? utf8ByteLength(params.draft.text) : 0);
        const maxPreInitBytes = Math.min(this.quota.totalBytes, PRE_INIT_MAX_BYTES);
        const existingPre = this.preInitByScope.get(scopeKey);
        const isNewerOrEq = !existingPre || compareVersions(
          incomingSeq,
          incomingDraftRev,
          existingPre.params.editRevision,
          existingPre.params.draft?.draftRevision ?? 0
        ) >= 0;
        if (isNewerOrEq && byteLength <= maxPreInitBytes) {
          if (existingPre) {
            const existingVerified = Boolean(
              existingPre.boardCopyVerified ||
              (existingPre.tempSnapshotId && this.isVerifiedOrphanId(existingPre.tempSnapshotId))
            );
            if (existingVerified && existingPre.tempSnapshotId) {
              this.movePreInitEntryToOrphan(existingPre.tempSnapshotId);
            } else {
              this.removePreInitEntry(scopeKey);
            }
          }
          for (const oldKey of [...this.preInitByScope.keys()]) {
            if (this.preInitPendingCount < PRE_INIT_MAX_ENTRIES && this.preInitBytes + byteLength <= maxPreInitBytes) {
              break;
            }
            const oldEntry = this.preInitByScope.get(oldKey);
            const oldVerified = Boolean(
              oldEntry && (oldEntry.boardCopyVerified || (oldEntry.tempSnapshotId && this.isVerifiedOrphanId(oldEntry.tempSnapshotId)))
            );
            if (oldVerified && oldEntry?.tempSnapshotId) {
              this.movePreInitEntryToOrphan(oldEntry.tempSnapshotId);
            } else {
              this.removePreInitEntry(oldKey);
            }
          }
          if (this.preInitPendingCount < PRE_INIT_MAX_ENTRIES && this.preInitBytes + byteLength <= maxPreInitBytes) {
            this.preInitByScope.set(scopeKey, {
              params: { ...params, raw },
              byteLength,
              tempSnapshotId: attemptSnapshotId
            });
            this.preInitBytes += byteLength;
          }
        }
      }
    }

    if (this.inFlightScopes.has(scopeKey)) {
      const prev = this.queuedByScope.get(scopeKey);
      if (!prev || compareVersions(incomingSeq, incomingDraftRev, prev.params.editRevision, prev.params.draft?.draftRevision ?? 0) >= 0) {
        // M8-01 Path A: preserve exact pre-allocated snapshotId across queueing.
        this.queuedByScope.set(scopeKey, { params, token: myToken, snapshotId: attemptSnapshotId });
      }
      return { stored: false, reason: "stale" };
    }
    this.inFlightScopes.add(scopeKey);
    this.mutationVersion += 1;
    try {
      const result = await this.writeSnapshot(scopeKey, params, attemptSnapshotId);
      if (this.disposed) return result;
      // M6-02: re-check explicit discard and ACK watermark AFTER async store write settles.
      const discardedNow = this.isDiscardedSnapshotId(attemptSnapshotId);
      const resolvedNow = this.isResolvedByWatermark(scopeKey, incomingSeq, incomingDraftRev, hasDraft);
      if (discardedNow || resolvedNow) {
        if (result.stored) {
          if (discardedNow) {
            try { await this.store.deleteSnapshot(attemptSnapshotId); } catch { /* best-effort */ }
          } else {
            const wm = this.ackedWatermarkByScope.get(scopeKey);
            if (wm) {
              try { await this.store.acknowledge(scopeKey, wm.sequence, undefined, wm.draftRevision); } catch { /* best-effort */ }
            }
          }
        }
        return { stored: false, reason: "stale" };
      }
      if (result.stored) {
        // M6-01 + B7-01: transfer active mirror without marking it discarded so an in-flight copy can still promote.
        if (this.initialized) {
          if (this.isVerifiedOrphanId(attemptSnapshotId)) {
            try { await this.store.markBoardRecoveredKeepDraft(attemptSnapshotId); } catch { /* best-effort */ }
          }
          this.sessionMemory.completeExactMirror(attemptSnapshotId, false, "transfer");
        }
        // B3-03: only clear pending/retry entries owned by this write (never cancel a newer D2).
        const pendingNow = this.pendingByScope.get(scopeKey);
        if (pendingNow && pendingNow.token === myToken) {
          if (pendingNow.timer) window.clearTimeout(pendingNow.timer);
          this.pendingByScope.delete(scopeKey);
        }
        const retryNow = this.retryTimersByScope.get(scopeKey);
        if (retryNow && retryNow.token <= myToken) {
          if (retryNow.timer) window.clearTimeout(retryNow.timer);
          this.retryTimersByScope.delete(scopeKey);
        }
      } else if (result.reason === "stale" && this.vaultScope) {
        // M8-01 Path B: if an identical raw+draft snapshot already exists, bind attemptSnapshotId as its alias.
        try {
          const raw = params.raw ?? (params.board ? serializeBoard(params.board) : "");
          if (raw) {
            const expectedChecksum = computeContentChecksum(raw, params.draft?.text);
            const metas = await this.store.listPendingMetadata(this.vaultScope, this.channel);
            for (const meta of metas) {
              if (
                meta.scopeKey !== scopeKey ||
                meta.sequence !== incomingSeq ||
                (meta.draftRevision ?? 0) !== incomingDraftRev ||
                meta.checksum !== expectedChecksum
              ) {
                continue;
              }
              const existing = await this.store.readSnapshot(meta.snapshotId);
              if (existing && existing.raw === raw && draftsEqual(existing.draft, params.draft)) {
                this.linkAliasSnapshot(existing.snapshotId, attemptSnapshotId);
                break;
              }
            }
          }
        } catch {
          // Best-effort identity linking; never fail the stale return itself.
        }
      } else if (result.reason !== "stale") {
        // M-R4 + M3-02 + M6-01: runtime fallback mirror preserves draft + revision with exact mirrorId.
        const raw = params.raw ?? (params.board ? serializeBoard(params.board) : "");
        if (raw) {
          this.sessionMemory.capture(`${params.writerId}:${params.sessionId}`, params.sourcePath, raw, {
            draft: params.draft,
            editRevision: params.editRevision,
            mirrorId: attemptSnapshotId
          });
        }
        const now = Date.now();
        if (now - this.lastWarningAt > 60_000) {
          this.lastWarningAt = now;
          new Notice(t("modal.unsavedFailed"), 7000);
        }
        const latestAfter = this.latestVersionByScope.get(scopeKey);
        const superseded = Boolean(
          this.queuedByScope.has(scopeKey) ||
          (this.pendingByScope.get(scopeKey)?.token ?? -1) > myToken ||
          (latestAfter && compareVersions(incomingSeq, incomingDraftRev, latestAfter.sequence, latestAfter.draftRevision) < 0)
        );
        // M-R3 + B3-03: bounded retry backoff only while this version remains newest.
        if (!superseded && result.reason === "error" && retryAttempt < this.backoffMs.length) {
          const delay = this.backoffMs[retryAttempt];
          const retryToken = this.nextToken++;
          this.latestVersionByScope.set(scopeKey, { sequence: incomingSeq, draftRevision: incomingDraftRev, token: retryToken });
          const timer = window.setTimeout(() => {
            const currentRetry = this.retryTimersByScope.get(scopeKey);
            if (!currentRetry || currentRetry.token !== retryToken) return;
            this.retryTimersByScope.delete(scopeKey);
            if (this.disposed) return;
            if (this.isDiscardedSnapshotId(attemptSnapshotId)) return;
            const latestAtFire = this.latestVersionByScope.get(scopeKey);
            if (latestAtFire && compareVersions(incomingSeq, incomingDraftRev, latestAtFire.sequence, latestAtFire.draftRevision) < 0) {
              return;
            }
            void this.captureImmediate(params, retryAttempt + 1, retryToken, attemptSnapshotId);
          }, delay);
          this.retryTimersByScope.set(scopeKey, { timer, token: retryToken, sequence: incomingSeq, draftRevision: incomingDraftRev });
        }
      }
      return result;
    } finally {
      this.inFlightScopes.delete(scopeKey);
      const next = this.queuedByScope.get(scopeKey);
      if (next && !this.disposed) {
        this.queuedByScope.delete(scopeKey);
        if (
          this.isDiscardedSnapshotId(next.snapshotId) ||
          this.isResolvedByWatermark(
            scopeKey,
            next.params.editRevision,
            next.params.draft?.draftRevision ?? 0,
            Boolean(next.params.draft)
          )
        ) {
          this.pruneVersionCursorIfIdle(scopeKey);
        } else {
          // M8-01 Path A: pass through original snapshotId when dequeuing.
          void this.captureImmediate(next.params, 0, next.token, next.snapshotId);
        }
      }
    }
  }

  private async writeSnapshot(
    scopeKey: string,
    params: CaptureRecoveryParams,
    preferredSnapshotId?: string,
    boardCopyVerified?: boolean
  ): Promise<RecoveryPutResult> {
    if (!this.vaultScope) return { stored: false, reason: "error" };
    try {
      let assetPaths: string[];
      if (params.assetPaths !== undefined) {
        assetPaths = params.assetPaths;
      } else {
        const board = params.board ?? (params.raw ? parseBoard(params.raw) : null);
        assetPaths = board ? extractSnapshotAssetPaths(board) : [];
      }
      const raw = params.raw ?? (params.board ? serializeBoard(params.board) : "");
      if (!raw) return { stored: false, reason: "error" };
      const { byteLength, checksum } = computeContentMetrics(raw, params.draft?.text);
      const snapshotId = preferredSnapshotId ?? makeId("rec");
      const verifiedOrphan = Boolean(
        params.draft &&
        (boardCopyVerified || (preferredSnapshotId && this.isVerifiedOrphanId(preferredSnapshotId)))
      );
      const snapshot: RecoverySnapshotV1 = {
        formatVersion: 1,
        snapshotId,
        scopeKey,
        vaultScope: this.vaultScope,
        channel: this.channel,
        writerId: params.writerId,
        sessionId: params.sessionId,
        sequence: params.editRevision,
        sourcePath: params.sourcePath,
        documentId: params.documentId,
        baseRevisionId: params.baseRevisionId,
        editRevision: params.editRevision,
        sourceSchemaVersion: params.sourceSchemaVersion,
        capturedAt: Date.now(),
        byteLength,
        checksum,
        reason: params.reason,
        raw,
        assetPaths,
        hasDraft: Boolean(params.draft),
        draftElementId: params.draft?.elementId,
        draftRevision: params.draft?.draftRevision,
        draft: params.draft,
        ...(verifiedOrphan ? { boardCopyVerified: true } : {})
      };
      const putRes = await this.store.putIfNewer(snapshot, this.quota);
      if (!this.initialized && putRes.stored) {
        const pre = this.preInitByScope.get(scopeKey);
        if (pre) pre.tempSnapshotId = snapshotId;
      }
      return putRes;
    } catch {
      return { stored: false, reason: "error" };
    }
  }

  async acknowledgeSaved(scopeKey: string, sequence: number, snapshotId?: string, ackedDraftRevision?: number): Promise<boolean> {
    this.mutationVersion += 1;
    if (!snapshotId) {
      const prev = this.ackedWatermarkByScope.get(scopeKey);
      const nextWm: AckWatermark = {
        sequence: Math.max(prev?.sequence ?? -1, sequence),
        draftRevision: ackedDraftRevision !== undefined
          ? Math.max(prev?.draftRevision ?? 0, ackedDraftRevision)
          : (prev?.draftRevision ?? 0)
      };
      this.ackedWatermarkByScope.delete(scopeKey);
      this.ackedWatermarkByScope.set(scopeKey, nextWm);
      this.enforceWatermarkBound();
      const pre = this.preInitByScope.get(scopeKey);
      const preVerified = Boolean(pre?.boardCopyVerified || (pre?.tempSnapshotId && this.isVerifiedOrphanId(pre.tempSnapshotId)));
      if (pre && !preVerified && this.isResolvedByWatermark(scopeKey, pre.params.editRevision, pre.params.draft?.draftRevision ?? 0, Boolean(pre.params.draft))) {
        if (pre.tempSnapshotId) this.sessionMemory.completeExactMirror(pre.tempSnapshotId, false, "discard");
        this.removePreInitEntry(scopeKey);
      }
      const queued = this.queuedByScope.get(scopeKey);
      if (queued && this.isResolvedByWatermark(scopeKey, queued.params.editRevision, queued.params.draft?.draftRevision ?? 0, Boolean(queued.params.draft))) {
        this.queuedByScope.delete(scopeKey);
      }
    }
    let ok = false;
    try {
      ok = await this.store.acknowledge(scopeKey, sequence, snapshotId, ackedDraftRevision);
      this.pruneVersionCursorIfIdle(scopeKey);
    } catch {
      return false;
    }
    // M9-02: clean up pre-init queues, mirror IDs & aliases for exact snapshotId ONLY after store ACK commits.
    if (ok && snapshotId) {
      this.removePreInitOrphan(snapshotId);
      const pre = this.preInitByScope.get(scopeKey);
      if (pre && pre.tempSnapshotId === snapshotId) {
        this.recordDiscardedSnapshotId(snapshotId);
        this.sessionMemory.recordDiscardedMirrorId(snapshotId);
        this.sessionMemory.completeExactMirror(snapshotId);
        this.removePreInitEntry(scopeKey);
      }
      this.discardAliasesFor(snapshotId);
    }
    return ok;
  }

  get degradedModeReason(): string | null {
    return this.degradedReason;
  }

  async listPendingMetadataStatus(): Promise<{ status: "ok" | "error"; items: RecoveryMetadata[]; reason?: string }> {
    if (!this.vaultScope) return { status: "ok", items: [] };
    try {
      const items = await this.store.listPendingMetadata(this.vaultScope, this.channel);
      return { status: "ok", items };
    } catch (error) {
      return {
        status: "error",
        items: [],
        reason: error instanceof Error ? error.message : "read-failed"
      };
    }
  }

  async listPendingMetadata(): Promise<RecoveryMetadata[]> {
    const result = await this.listPendingMetadataStatus();
    return result.items;
  }

  async readSnapshotStatus(snapshotId: string): Promise<RecoveryReadResult> {
    try {
      const snapshot = await this.store.readSnapshot(snapshotId);
      if (!snapshot) return { status: "missing" };
      return { status: "found", snapshot };
    } catch {
      return { status: "error" };
    }
  }

  async readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null> {
    const res = await this.readSnapshotStatus(snapshotId);
    return res.status === "found" ? res.snapshot : null;
  }

  async markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean> {
    if (this.isDiscardedSnapshotId(snapshotId)) return false;
    let ok = false;
    try {
      ok = await this.store.markBoardRecoveredKeepDraft(snapshotId);
    } catch {
      return false;
    }
    if (!ok) return false;
    if (this.isDiscardedSnapshotId(snapshotId)) return false;
    // B7-02 + B8-01 + B9-01 + M9-03: propagate orphan protection to bounded pre-init orphan queue and memory mirror.
    this.recordVerifiedOrphanId(snapshotId);
    let fallbackSnap: RecoverySnapshotV1 | null = null;
    if (!this.initialized) {
      const moved = this.movePreInitEntryToOrphan(snapshotId);
      if (!moved && !this.preInitOrphansById.has(snapshotId)) {
        fallbackSnap = await this.readSnapshot(snapshotId);
        if (fallbackSnap?.draft && !this.isDiscardedSnapshotId(snapshotId)) {
          const maxPreInitBytes = Math.min(this.quota.totalBytes, PRE_INIT_MAX_BYTES);
          for (const oldKey of [...this.preInitByScope.keys()]) {
            if (this.preInitPendingCount < PRE_INIT_MAX_ENTRIES && this.preInitBytes + fallbackSnap.byteLength <= maxPreInitBytes) {
              break;
            }
            const oldEntry = this.preInitByScope.get(oldKey);
            const oldVerified = Boolean(
              oldEntry && (oldEntry.boardCopyVerified || (oldEntry.tempSnapshotId && this.isVerifiedOrphanId(oldEntry.tempSnapshotId)))
            );
            if (oldVerified && oldEntry?.tempSnapshotId) {
              this.movePreInitEntryToOrphan(oldEntry.tempSnapshotId);
            } else {
              this.removePreInitEntry(oldKey);
            }
          }
          if (this.preInitPendingCount < PRE_INIT_MAX_ENTRIES && this.preInitBytes + fallbackSnap.byteLength <= maxPreInitBytes) {
            this.preInitOrphansById.set(snapshotId, {
              scopeKey: fallbackSnap.scopeKey,
              entry: {
                params: {
                  writerId: fallbackSnap.writerId,
                  sessionId: fallbackSnap.sessionId,
                  sourcePath: fallbackSnap.sourcePath,
                  documentId: fallbackSnap.documentId,
                  baseRevisionId: fallbackSnap.baseRevisionId,
                  editRevision: fallbackSnap.editRevision,
                  sourceSchemaVersion: fallbackSnap.sourceSchemaVersion,
                  reason: fallbackSnap.reason,
                  raw: fallbackSnap.raw,
                  draft: fallbackSnap.draft
                },
                byteLength: fallbackSnap.byteLength,
                tempSnapshotId: snapshotId,
                boardCopyVerified: true
              }
            });
            this.preInitBytes += fallbackSnap.byteLength;
          } else {
            this.sessionMemory.retainVerifiedOrphan({
              key: `${fallbackSnap.writerId}:${fallbackSnap.sessionId}`,
              sourcePath: fallbackSnap.sourcePath,
              raw: fallbackSnap.raw,
              draft: fallbackSnap.draft,
              editRevision: fallbackSnap.editRevision,
              mirrorId: snapshotId
            });
            new Notice(t("modal.unsavedFailed"), 7000);
          }
        }
      }
    }
    const mirrorProtected = this.sessionMemory.markMirrorBoardVerified(snapshotId);
    if (!this.initialized && !mirrorProtected && !this.isDiscardedSnapshotId(snapshotId)) {
      const queued = this.preInitOrphansById.get(snapshotId)?.entry;
      const draft = queued?.params.draft ?? fallbackSnap?.draft;
      const raw = queued
        ? (queued.params.raw ?? (queued.params.board ? serializeBoard(queued.params.board) : ""))
        : (fallbackSnap?.raw ?? "");
      const writerId = queued?.params.writerId ?? fallbackSnap?.writerId;
      const sessionId = queued?.params.sessionId ?? fallbackSnap?.sessionId;
      const sourcePath = queued?.params.sourcePath ?? fallbackSnap?.sourcePath;
      const editRevision = queued?.params.editRevision ?? fallbackSnap?.editRevision;
      if (draft && raw && writerId && sessionId && sourcePath) {
        const retained = this.sessionMemory.retainVerifiedOrphan({
          key: `${writerId}:${sessionId}`,
          sourcePath,
          raw,
          draft,
          editRevision,
          mirrorId: snapshotId
        });
        if (!retained && !this.isDiscardedSnapshotId(snapshotId)) {
          return false;
        }
      }
    }
    return true;
  }

  async discardSnapshot(snapshotId: string): Promise<boolean> {
    this.mutationVersion += 1;
    let deleted = false;
    try {
      deleted = await this.store.deleteSnapshot(snapshotId);
    } catch {
      return false;
    }
    if (!deleted) return false;
    // M6-01 + M8-02: remove exact pre-init entry/orphan and exact sessionMemory mirror ONLY after store delete succeeds.
    this.recordDiscardedSnapshotId(snapshotId);
    this.sessionMemory.recordDiscardedMirrorId(snapshotId);
    this.removePreInitOrphan(snapshotId);
    for (const [scopeKey, entry] of [...this.preInitByScope.entries()]) {
      if (entry.tempSnapshotId === snapshotId) {
        this.removePreInitEntry(scopeKey);
      }
    }
    this.sessionMemory.completeExactMirror(snapshotId, true);
    this.discardAliasesFor(snapshotId);
    return true;
  }

  /**
   * Startup reconciliation (CR23): if the target file on disk already matches a
   * persisted snapshot byte-for-byte and has no draft, auto-acknowledge cleanly.
   */
  async scanUnresolvedOnStartup(app: App): Promise<{ unresolved: RecoveryMetadata[]; readFailed: boolean }> {
    const pending = await this.listPendingMetadataStatus();
    const unresolved: RecoveryMetadata[] = [];
    let readFailed = pending.status === "error";
    for (const meta of pending.items) {
      if (meta.hasDraft) {
        unresolved.push(meta);
        continue;
      }
      const entry = app.vault.getAbstractFileByPath(meta.sourcePath);
      if (!(entry instanceof TFile)) {
        unresolved.push(meta);
        continue;
      }
      try {
        const result = await this.readSnapshotStatus(meta.snapshotId);
        if (result.status === "missing") continue;
        if (result.status === "error") {
          readFailed = true;
        } else if (await app.vault.read(entry) === result.snapshot.raw) {
          if (await this.acknowledgeSaved(meta.scopeKey, meta.sequence, meta.snapshotId)) continue;
          readFailed = true;
        }
      } catch {
        // Keep unresolved if disk cannot be read safely.
      }
      unresolved.push(meta);
    }
    return { unresolved, readFailed };
  }

  async listProtectedAssetState(): Promise<{ refs: ReadonlySet<string>; fingerprint: string }> {
    // B3-04 + M4-02: fail closed whenever persistent recovery references cannot be trusted.
    const trust = this.canVerifyPersistentReferences;
    if (!trust.trusted) {
      throw new Error(`Persistent recovery references untrusted (${trust.reason}); refusing attachment cleanup`);
    }
    const refs = new Set<string>();
    let storeFingerprint = "";
    if (this.vaultScope) {
      try {
        if (typeof this.store.readVaultReferenceState === "function") {
          const state = await this.store.readVaultReferenceState(this.vaultScope);
          for (const p of state.refs) refs.add(p);
          storeFingerprint = state.fingerprint;
        } else {
          const persisted = await this.store.listProtectedAssetPathsForVault(this.vaultScope);
          for (const p of persisted) refs.add(p);
          storeFingerprint = [...persisted].sort().join(",");
        }
      } catch (error) {
        throw error instanceof Error ? error : new Error("Failed to read persisted recovery asset references");
      }
    }
    const queuedParts: string[] = [];
    for (const [k, queued] of this.queuedByScope.entries()) {
      queuedParts.push(`${k}:${queued.token}:${queued.params.editRevision}`);
      const board = queued.params.board ?? (queued.params.raw ? parseBoard(queued.params.raw) : null);
      if (board) {
        for (const el of board.elements) {
          for (const p of referencedAssetPaths(el)) refs.add(p);
        }
      }
    }
    const memParts: string[] = [];
    for (const snapshot of this.sessionMemory.list()) {
      memParts.push(`${snapshot.key}:${snapshot.capturedAt}`);
      try {
        const parsed = parseBoard(snapshot.raw);
        for (const el of parsed.elements) {
          for (const p of referencedAssetPaths(el)) refs.add(p);
        }
      } catch {
        throw new Error("Unparseable in-memory recovery snapshot");
      }
    }
    const fingerprint = `${storeFingerprint}::m=${this.mutationVersion}::q=${queuedParts.sort().join(",")}::s=${memParts.sort().join(",")}`;
    return { refs, fingerprint };
  }

  async listProtectedAssetPaths(): Promise<ReadonlySet<string>> {
    return (await this.listProtectedAssetState()).refs;
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.pendingByScope.values()) {
      if (entry.timer) window.clearTimeout(entry.timer);
    }
    for (const retryEntry of this.retryTimersByScope.values()) {
      if (retryEntry.timer) window.clearTimeout(retryEntry.timer);
    }
    this.pendingByScope.clear();
    this.retryTimersByScope.clear();
    this.queuedByScope.clear();
    this.inFlightScopes.clear();
    this.latestVersionByScope.clear();
    this.ackedWatermarkByScope.clear();
    this.discardedSnapshotIds.clear();
    this.verifiedOrphanSnapshotIds.clear();
    this.aliasesByCanonical.clear();
    this.totalAliasCount = 0;
    this.clearPreInitQueue();
    this.store.close();
  }
}
