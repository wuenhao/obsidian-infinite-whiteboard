import { App, TFile } from "obsidian";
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
import { computeContentChecksum, extractSnapshotAssetPaths, utf8ByteLength } from "./recovery-validation";
import { serializeBoard } from "./serialization";
import { UnsavedBoardRecovery } from "./unsaved-recovery";

const BACKOFF_MS = [2000, 5000, 15000, 60000] as const;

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
  draft?: RecoveryTextDraftV1;
}

interface PendingSessionWrite {
  timer: number;
  params: CaptureRecoveryParams;
  retries: number;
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
  private degradedReason: string | null = null;
  private initialized = false;
  private readonly pendingByScope = new Map<string, PendingSessionWrite>();
  private readonly inFlightScopes = new Set<string>();
  private readonly queuedByScope = new Map<string, CaptureRecoveryParams>();
  private mutationVersion = 0;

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

  get degradationReason(): string | null {
    return this.degradedReason;
  }

  get activeChannel(): string {
    return this.channel;
  }

  get quotaConfig(): RecoveryQuotaConfig {
    return this.quota;
  }

  /** Allows deterministic store injection in Node tests. */
  configureForTest(store: RecoveryStore, vaultScope: string, channel: string, quota = getRecoveryQuota(false)): void {
    this.store.close();
    this.store = store;
    this.vaultScope = vaultScope;
    this.channel = channel;
    this.quota = quota;
    this.degradedReason = store.mode === "memory-fallback" ? "injected-memory" : null;
    this.initialized = true;
  }

  async init(app: App, channel: string, isMobile: boolean): Promise<void> {
    if (this.initialized) return;
    this.channel = channel || "infinite-board";
    this.quota = getRecoveryQuota(isMobile);
    const scopeInfo = resolveVaultRecoveryScope(app);
    if (!scopeInfo.persistentCapable || !scopeInfo.vaultScope) {
      this.vaultScope = `mem-${makeId("scope")}`;
      this.degradedReason = scopeInfo.reason ?? "unsupported-host-storage";
      this.store = new MemoryRecoveryStore();
      this.initialized = true;
      return;
    }
    this.vaultScope = scopeInfo.vaultScope;
    if (!hasIndexedDbSupport()) {
      this.degradedReason = "indexeddb-unavailable";
      this.store = new MemoryRecoveryStore();
      this.initialized = true;
      return;
    }
    try {
      this.store = await IndexedDbRecoveryStore.open();
      this.degradedReason = null;
    } catch {
      this.degradedReason = "indexeddb-open-failed";
      this.store = new MemoryRecoveryStore();
    }
    this.initialized = true;
  }

  scopeKeyFor(documentId: string, writerId: string, sessionId: string): string {
    return makeRecoveryScopeKey(this.vaultScope ?? "mem", this.channel, documentId, writerId, sessionId);
  }

  scheduleCheckpoint(
    scopeKey: string,
    delayMs: number,
    getParams: () => CaptureRecoveryParams | null,
    isBlocked?: () => boolean
  ): void {
    const existing = this.pendingByScope.get(scopeKey);
    if (existing?.timer) {
      window.clearTimeout(existing.timer);
    }
    const safeDelay = Math.max(200, delayMs);
    this.mutationVersion += 1;
    const arm = (): void => {
      const timer = window.setTimeout(() => {
        const entry = this.pendingByScope.get(scopeKey);
        if (!entry) return;
        entry.timer = 0;
        if (isBlocked?.()) {
          // M-R2: never serialize mid-stroke or during active drag/preview.
          arm();
          return;
        }
        const fresh = getParams();
        if (!fresh) {
          this.pendingByScope.delete(scopeKey);
          return;
        }
        this.pendingByScope.delete(scopeKey);
        void this.captureImmediate(fresh);
      }, safeDelay);
      this.pendingByScope.set(scopeKey, { timer, params: existing?.params as CaptureRecoveryParams, retries: existing?.retries ?? 0 });
    };
    arm();
  }

  cancelPendingCheckpoint(documentId: string, writerId: string, sessionId: string): void {
    const scopeKey = this.scopeKeyFor(documentId, writerId, sessionId);
    const existing = this.pendingByScope.get(scopeKey);
    if (existing?.timer) window.clearTimeout(existing.timer);
    this.pendingByScope.delete(scopeKey);
  }

  async captureImmediate(params: CaptureRecoveryParams): Promise<RecoveryPutResult> {
    const scopeKey = this.scopeKeyFor(params.documentId, params.writerId, params.sessionId);
    const existingPending = this.pendingByScope.get(scopeKey);
    if (existingPending?.timer) {
      window.clearTimeout(existingPending.timer);
      existingPending.timer = 0;
    }
    if (this.inFlightScopes.has(scopeKey)) {
      this.queuedByScope.set(scopeKey, params);
      return { stored: false, reason: "stale" };
    }
    this.inFlightScopes.add(scopeKey);
    this.mutationVersion += 1;
    try {
      const result = await this.writeSnapshot(scopeKey, params);
      if (result.stored) {
        this.pendingByScope.delete(scopeKey);
      } else if (result.reason === "error" && (existingPending?.retries ?? 0) < BACKOFF_MS.length) {
        const retries = (existingPending?.retries ?? 0) + 1;
        const delay = BACKOFF_MS[Math.min(retries - 1, BACKOFF_MS.length - 1)];
        const timer = window.setTimeout(() => {
          this.pendingByScope.delete(scopeKey);
          void this.captureImmediate(params);
        }, delay);
        this.pendingByScope.set(scopeKey, { timer, params, retries });
      }
      return result;
    } finally {
      this.inFlightScopes.delete(scopeKey);
      const next = this.queuedByScope.get(scopeKey);
      if (next) {
        this.queuedByScope.delete(scopeKey);
        void this.captureImmediate(next);
      }
    }
  }

  private async writeSnapshot(scopeKey: string, params: CaptureRecoveryParams): Promise<RecoveryPutResult> {
    if (!this.vaultScope) return { stored: false, reason: "error" };
    try {
      const board = params.board ?? (params.raw ? parseBoard(params.raw) : null);
      const raw = params.raw ?? (params.board ? serializeBoard(params.board) : "");
      if (!raw) return { stored: false, reason: "error" };
      const assetPaths = board ? extractSnapshotAssetPaths(board) : [];
      const byteLength = utf8ByteLength(raw);
      const snapshot: RecoverySnapshotV1 = {
        formatVersion: 1,
        snapshotId: makeId("rec"),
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
        checksum: computeContentChecksum(raw),
        reason: params.reason,
        raw,
        assetPaths,
        hasDraft: Boolean(params.draft),
        draftElementId: params.draft?.elementId,
        draftRevision: params.draft?.draftRevision,
        draft: params.draft
      };
      return await this.store.putIfNewer(snapshot, this.quota);
    } catch {
      return { stored: false, reason: "error" };
    }
  }

  async acknowledgeSaved(scopeKey: string, sequence: number, snapshotId?: string): Promise<boolean> {
    this.mutationVersion += 1;
    try {
      return await this.store.acknowledge(scopeKey, sequence, snapshotId);
    } catch {
      return false;
    }
  }

  async listPendingMetadata(): Promise<RecoveryMetadata[]> {
    if (!this.vaultScope) return [];
    try {
      return await this.store.listPendingMetadata(this.vaultScope, this.channel);
    } catch {
      return [];
    }
  }

  async readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null> {
    try {
      return await this.store.readSnapshot(snapshotId);
    } catch {
      return null;
    }
  }

  async markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean> {
    try {
      return await this.store.markBoardRecoveredKeepDraft(snapshotId);
    } catch {
      return false;
    }
  }

  async discardSnapshot(snapshotId: string): Promise<boolean> {
    this.mutationVersion += 1;
    try {
      return await this.store.deleteSnapshot(snapshotId);
    } catch {
      return false;
    }
  }

  /**
   * Startup reconciliation (CR23): if the target file on disk already matches a
   * persisted snapshot byte-for-byte and has no draft, auto-acknowledge cleanly.
   */
  async scanUnresolvedOnStartup(app: App): Promise<RecoveryMetadata[]> {
    const pending = await this.listPendingMetadata();
    const unresolved: RecoveryMetadata[] = [];
    for (const meta of pending) {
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
        const snap = await this.readSnapshot(meta.snapshotId);
        if (!snap) continue;
        const diskRaw = await app.vault.read(entry);
        if (diskRaw === snap.raw) {
          await this.acknowledgeSaved(meta.scopeKey, meta.sequence, meta.snapshotId);
          continue;
        }
      } catch {
        // Keep unresolved if disk cannot be read safely.
      }
      unresolved.push(meta);
    }
    return unresolved;
  }

  async listProtectedAssetPaths(): Promise<ReadonlySet<string>> {
    // CR30 (B-R3): if persistent IndexedDB failed to open despite host support, prior persisted snapshots may exist!
    if (this.degradedReason === "indexeddb-open-failed") {
      throw new Error("Persistent recovery store unavailable; refusing attachment cleanup");
    }
    const refs = new Set<string>();
    if (this.vaultScope) {
      try {
        const persisted = await this.store.listProtectedAssetPathsForVault(this.vaultScope);
        for (const p of persisted) refs.add(p);
      } catch {
        throw new Error("Failed to read persisted recovery asset references");
      }
    }
    for (const queued of this.queuedByScope.values()) {
      const board = queued.board ?? (queued.raw ? parseBoard(queued.raw) : null);
      if (board) {
        for (const el of board.elements) {
          for (const p of referencedAssetPaths(el)) refs.add(p);
        }
      }
    }
    for (const snapshot of this.sessionMemory.list()) {
      try {
        const parsed = parseBoard(snapshot.raw);
        for (const el of parsed.elements) {
          for (const p of referencedAssetPaths(el)) refs.add(p);
        }
      } catch {
        throw new Error("Unparseable in-memory recovery snapshot");
      }
    }
    return refs;
  }

  dispose(): void {
    for (const entry of this.pendingByScope.values()) {
      if (entry.timer) window.clearTimeout(entry.timer);
    }
    this.pendingByScope.clear();
    this.queuedByScope.clear();
    this.inFlightScopes.clear();
    this.store.close();
  }
}
