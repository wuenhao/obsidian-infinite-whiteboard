import { compareRecoveryOrder, isSnapshotUnresolved, RecoveryQuotaConfig, selectEvictableSnapshotIds } from "./recovery-retention";
import {
  buildReferenceFingerprint,
  IDLE_HEAD_TTL_MS,
  MAX_IDLE_HEADS_PER_CHANNEL,
  RecoveryHeadPruneOptions,
  RecoveryStore,
  VaultReferenceState
} from "./recovery-store";
import {
  RecoveryHeadRecord,
  RecoveryMetadata,
  RecoveryPutResult,
  RecoverySnapshotV1,
  RecoveryStorageMode,
  toRecoveryMetadata
} from "./recovery-types";
import { isValidRecoveryMetadata } from "./recovery-validation";

const DB_NAME = "infinite-board-recovery-v1";
const DB_VERSION = 3;
const STORE_SNAPSHOTS = "snapshots";
const STORE_METADATA = "metadata";
const STORE_HEADS = "heads";

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

export class IndexedDbRecoveryStore implements RecoveryStore {
  readonly mode: RecoveryStorageMode = "indexeddb";

  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory | undefined = typeof indexedDB !== "undefined" ? indexedDB : undefined): Promise<IndexedDbRecoveryStore> {
    if (!factory || typeof factory.open !== "function") {
      throw new Error("IndexedDB unavailable");
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      const req = factory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        const tx = req.transaction;
        if (!database.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          database.createObjectStore(STORE_SNAPSHOTS, { keyPath: "snapshotId" });
        }
        let meta: IDBObjectStore;
        if (!database.objectStoreNames.contains(STORE_METADATA)) {
          meta = database.createObjectStore(STORE_METADATA, { keyPath: "snapshotId" });
        } else {
          meta = tx!.objectStore(STORE_METADATA);
        }
        if (!meta.indexNames.contains("byVaultChannel")) {
          meta.createIndex("byVaultChannel", ["vaultScope", "channel"], { unique: false });
        }
        if (!meta.indexNames.contains("byScopeKey")) {
          meta.createIndex("byScopeKey", "scopeKey", { unique: false });
        }
        if (!meta.indexNames.contains("byVaultScope")) {
          meta.createIndex("byVaultScope", "vaultScope", { unique: false });
        }
        let heads: IDBObjectStore;
        if (!database.objectStoreNames.contains(STORE_HEADS)) {
          heads = database.createObjectStore(STORE_HEADS, { keyPath: "scopeKey" });
        } else {
          heads = tx!.objectStore(STORE_HEADS);
        }
        if (!heads.indexNames.contains("byVaultChannel")) {
          heads.createIndex("byVaultChannel", ["vaultScope", "channel"], { unique: false });
        }
        if (!heads.indexNames.contains("byVaultScope")) {
          heads.createIndex("byVaultScope", "vaultScope", { unique: false });
        }
      };
      req.onsuccess = () => {
        const database = req.result;
        if (settled) {
          // M-R5: close late-opened connection after onblocked already rejected.
          try {
            database.close();
          } catch {
            // Closing an already-closing or rejected connection is best-effort.
          }
          return;
        }
        settled = true;
        database.onversionchange = () => {
          try {
            database.close();
          } catch {
            // Closing an already-closing or rejected connection is best-effort.
          }
        };
        resolve(database);
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        reject(req.error ?? new Error("Failed to open recovery IndexedDB"));
      };
      req.onblocked = () => {
        if (settled) return;
        settled = true;
        reject(new Error("Recovery IndexedDB open blocked"));
      };
    });

    // Verify readwrite capability immediately so restricted WebViews degrade cleanly.
    try {
      const probe = db.transaction([STORE_HEADS], "readwrite");
      await transactionDone(probe);
    } catch (error) {
      db.close();
      throw error;
    }

    return new IndexedDbRecoveryStore(db);
  }

  /**
   * M3-04: unified transaction lifecycle wrapper ensuring transactionDone() rejections
   * never escape as unhandled rejections and errors always abort cleanly before rethrowing.
   */
  private async runTx<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => Promise<T>
  ): Promise<T> {
    const tx = this.db.transaction(stores, mode);
    const done = transactionDone(tx);
    done.catch(() => {});
    try {
      const result = await work(tx);
      await done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // Transaction may already have finished or aborted.
      }
      await done.catch(() => {});
      throw error;
    }
  }

  async putIfNewer(snapshot: RecoverySnapshotV1, quota: RecoveryQuotaConfig): Promise<RecoveryPutResult> {
    if (snapshot.byteLength > quota.hardBytes) {
      return { stored: false, reason: "oversized" };
    }
    return this.runTx([STORE_SNAPSHOTS, STORE_METADATA, STORE_HEADS], "readwrite", async (tx) => {
      const snapStore = tx.objectStore(STORE_SNAPSHOTS);
      const metaStore = tx.objectStore(STORE_METADATA);
      const headStore = tx.objectStore(STORE_HEADS);

      const existingHead = (await requestToPromise(headStore.get(snapshot.scopeKey))) as RecoveryHeadRecord | undefined;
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

      const scopeIndex = metaStore.index("byVaultChannel");
      const rawMetas = (await requestToPromise(scopeIndex.getAll([snapshot.vaultScope, snapshot.channel]))) as unknown[];
      const validMetas = rawMetas.filter(isValidRecoveryMetadata);
      const scopedHeadsRaw = (await requestToPromise(
        headStore.indexNames.contains("byVaultChannel")
          ? headStore.index("byVaultChannel").getAll([snapshot.vaultScope, snapshot.channel])
          : headStore.getAll()
      )) as RecoveryHeadRecord[];
      const headMap = new Map<string, RecoveryHeadRecord>();
      for (const h of scopedHeadsRaw) {
        if (h && typeof h.scopeKey === "string") headMap.set(h.scopeKey, h);
      }

      const { evictIds, canFit } = selectEvictableSnapshotIds(
        validMetas,
        headMap,
        { scopeKey: snapshot.scopeKey, byteLength: snapshot.byteLength },
        snapshot.capturedAt,
        quota
      );
      // M3-03: reject before evicting anything so a failed write never deletes old records.
      if (!canFit) {
        return { stored: false, reason: "quota", evictedCount: 0 };
      }
      for (const id of evictIds) {
        snapStore.delete(id);
        metaStore.delete(id);
      }

      const meta = toRecoveryMetadata(snapshot);
      snapStore.put(snapshot);
      metaStore.put(meta);
      headStore.put({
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

      // Retain at most 2 latest snapshots for this scope PLUS any verified-board orphan drafts.
      const sameScope = validMetas.filter((m) => m.scopeKey === snapshot.scopeKey);
      sameScope.push(meta);
      sameScope.sort(compareRecoveryOrder);
      for (let i = 2; i < sameScope.length; i += 1) {
        const candidate = sameScope[i];
        if (candidate.boardCopyVerified && candidate.hasDraft) continue;
        snapStore.delete(candidate.snapshotId);
        metaStore.delete(candidate.snapshotId);
      }

      return { stored: true, evictedCount: evictIds.length };
    });
  }

  private async pruneIdleHeadsInTx(
    metaStore: IDBObjectStore,
    headStore: IDBObjectStore,
    vaultScope: string,
    channel: string,
    protectedScopeKey: string,
    options?: RecoveryHeadPruneOptions
  ): Promise<void> {
    const now = options?.now ?? Date.now();
    const ttl = options?.idleHeadTtlMs ?? IDLE_HEAD_TTL_MS;
    const maxIdle = Math.max(1, options?.maxIdleHeads ?? MAX_IDLE_HEADS_PER_CHANNEL);
    const channelMetasRaw = (await requestToPromise(
      metaStore.index("byVaultChannel").getAll([vaultScope, channel])
    )) as unknown[];
    const activeScopes = new Set<string>();
    for (const raw of channelMetasRaw) {
      if (isValidRecoveryMetadata(raw)) activeScopes.add(raw.scopeKey);
    }
    const channelHeadsRaw = (await requestToPromise(
      headStore.indexNames.contains("byVaultChannel")
        ? headStore.index("byVaultChannel").getAll([vaultScope, channel])
        : headStore.getAll()
    )) as RecoveryHeadRecord[];
    const idle: RecoveryHeadRecord[] = [];
    for (const h of channelHeadsRaw) {
      if (!h || h.vaultScope !== vaultScope || h.channel !== channel) continue;
      if (activeScopes.has(h.scopeKey)) continue;
      if (h.scopeKey !== protectedScopeKey && now - h.updatedAt > ttl) {
        headStore.delete(h.scopeKey);
        continue;
      }
      idle.push(h);
    }
    if (idle.length <= maxIdle) return;
    idle.sort((a, b) => a.updatedAt - b.updatedAt);
    let toRemove = idle.length - maxIdle;
    for (const candidate of idle) {
      if (toRemove <= 0) break;
      if (candidate.scopeKey === protectedScopeKey) continue;
      headStore.delete(candidate.scopeKey);
      toRemove -= 1;
    }
  }

  async acknowledge(
    scopeKey: string,
    sequence: number,
    snapshotId?: string,
    ackedDraftRevision?: number,
    pruneOptions?: RecoveryHeadPruneOptions
  ): Promise<boolean> {
    return this.runTx([STORE_SNAPSHOTS, STORE_METADATA, STORE_HEADS], "readwrite", async (tx) => {
      const snapStore = tx.objectStore(STORE_SNAPSHOTS);
      const metaStore = tx.objectStore(STORE_METADATA);
      const headStore = tx.objectStore(STORE_HEADS);

      if (snapshotId) {
        const targetRaw = (await requestToPromise(metaStore.get(snapshotId))) as unknown;
        if (!isValidRecoveryMetadata(targetRaw) || targetRaw.scopeKey !== scopeKey || targetRaw.sequence > sequence) {
          return false;
        }
        metaStore.delete(snapshotId);
        snapStore.delete(snapshotId);
        const scopeMetasRaw = (await requestToPromise(metaStore.index("byScopeKey").getAll(scopeKey))) as unknown[];
        const remaining = scopeMetasRaw.filter(isValidRecoveryMetadata).some((m) => m.snapshotId !== snapshotId);
        const existingHead = (await requestToPromise(headStore.get(scopeKey))) as RecoveryHeadRecord | undefined;
        if (existingHead && !remaining) {
          headStore.put({
            ...existingHead,
            ackedSequence: Math.max(existingHead.ackedSequence, sequence),
            ackedDraftRevision: Math.max(existingHead.ackedDraftRevision ?? 0, ackedDraftRevision ?? targetRaw.draftRevision ?? 0),
            updatedAt: pruneOptions?.now ?? Date.now()
          });
          await this.pruneIdleHeadsInTx(metaStore, headStore, existingHead.vaultScope, existingHead.channel, scopeKey, pruneOptions);
        }
        return true;
      }

      const existingHead = (await requestToPromise(headStore.get(scopeKey))) as RecoveryHeadRecord | undefined;
      const scopeMetasRaw = (await requestToPromise(metaStore.index("byScopeKey").getAll(scopeKey))) as unknown[];
      const scopeMetas = scopeMetasRaw.filter(isValidRecoveryMetadata);
      if (!existingHead && !scopeMetas.length) {
        // M-R5: do NOT create head records for normal sessions that never wrote a recovery snapshot.
        return false;
      }
      const nextAckedSeq = Math.max(existingHead?.ackedSequence ?? -1, sequence);
      const nextAckedDraftRev = ackedDraftRevision !== undefined
        ? Math.max(existingHead?.ackedDraftRevision ?? 0, ackedDraftRevision)
        : (existingHead?.ackedDraftRevision ?? 0);
      const nextHead: RecoveryHeadRecord | undefined = existingHead
        ? {
            ...existingHead,
            latestSequence: Math.max(existingHead.latestSequence, nextAckedSeq),
            ackedSequence: nextAckedSeq,
            ackedDraftRevision: nextAckedDraftRev,
            updatedAt: pruneOptions?.now ?? Date.now()
          }
        : undefined;
      if (nextHead) {
        headStore.put(nextHead);
      }

      let removed = false;
      for (const meta of scopeMetas) {
        const unresolved = nextHead
          ? isSnapshotUnresolved(meta, nextHead)
          : !(meta.sequence <= nextAckedSeq && !(meta.boardCopyVerified && meta.hasDraft) && !(meta.hasDraft && (meta.draftRevision ?? 0) > nextAckedDraftRev));
        if (!unresolved) {
          metaStore.delete(meta.snapshotId);
          snapStore.delete(meta.snapshotId);
          removed = true;
        }
      }
      if (nextHead) {
        await this.pruneIdleHeadsInTx(metaStore, headStore, nextHead.vaultScope, nextHead.channel, scopeKey, pruneOptions);
      }
      return removed;
    });
  }

  async listPendingMetadata(vaultScope: string, channel: string): Promise<RecoveryMetadata[]> {
    return this.runTx([STORE_METADATA, STORE_HEADS], "readonly", async (tx) => {
      const metaStore = tx.objectStore(STORE_METADATA);
      const headStore = tx.objectStore(STORE_HEADS);
      const rawMetas = (await requestToPromise(
        metaStore.index("byVaultChannel").getAll([vaultScope, channel])
      )) as unknown[];
      const rawHeads = (await requestToPromise(
        headStore.indexNames.contains("byVaultChannel")
          ? headStore.index("byVaultChannel").getAll([vaultScope, channel])
          : headStore.getAll()
      )) as RecoveryHeadRecord[];

      const headMap = new Map<string, RecoveryHeadRecord>();
      for (const h of rawHeads) {
        if (h && typeof h.scopeKey === "string") headMap.set(h.scopeKey, h);
      }

      const out: RecoveryMetadata[] = [];
      for (const raw of rawMetas) {
        if (!isValidRecoveryMetadata(raw)) continue; // CR19: skip corrupt metadata without hiding valid entries.
        if (!isSnapshotUnresolved(raw, headMap.get(raw.scopeKey))) continue;
        out.push(raw);
      }
      return out.sort((a, b) => {
        if (a.scopeKey === b.scopeKey) return compareRecoveryOrder(a, b);
        return b.capturedAt - a.capturedAt;
      });
    });
  }

  async readSnapshot(snapshotId: string): Promise<RecoverySnapshotV1 | null> {
    return this.runTx([STORE_SNAPSHOTS], "readonly", async (tx) => {
      const record = (await requestToPromise(tx.objectStore(STORE_SNAPSHOTS).get(snapshotId))) as RecoverySnapshotV1 | undefined;
      return record ?? null;
    });
  }

  async markBoardRecoveredKeepDraft(snapshotId: string): Promise<boolean> {
    return this.runTx([STORE_SNAPSHOTS, STORE_METADATA], "readwrite", async (tx) => {
      const snapStore = tx.objectStore(STORE_SNAPSHOTS);
      const metaStore = tx.objectStore(STORE_METADATA);
      const snap = (await requestToPromise(snapStore.get(snapshotId))) as RecoverySnapshotV1 | undefined;
      const meta = (await requestToPromise(metaStore.get(snapshotId))) as unknown;
      if (!snap || !isValidRecoveryMetadata(meta)) {
        return false;
      }
      snapStore.put({ ...snap, boardCopyVerified: true });
      metaStore.put({ ...meta, boardCopyVerified: true });
      return true;
    });
  }

  async deleteSnapshot(snapshotId: string, pruneOptions?: RecoveryHeadPruneOptions): Promise<boolean> {
    return this.runTx([STORE_SNAPSHOTS, STORE_METADATA, STORE_HEADS], "readwrite", async (tx) => {
      const snapStore = tx.objectStore(STORE_SNAPSHOTS);
      const metaStore = tx.objectStore(STORE_METADATA);
      const headStore = tx.objectStore(STORE_HEADS);

      const meta = (await requestToPromise(metaStore.get(snapshotId))) as unknown;
      snapStore.delete(snapshotId);
      metaStore.delete(snapshotId);
      if (isValidRecoveryMetadata(meta)) {
        // B3-01: only advance scope ack watermark when NO sibling snapshots remain.
        const scopeMetasRaw = (await requestToPromise(metaStore.index("byScopeKey").getAll(meta.scopeKey))) as unknown[];
        const hasRemaining = scopeMetasRaw.filter(isValidRecoveryMetadata).some((m) => m.snapshotId !== snapshotId);
        const head = (await requestToPromise(headStore.get(meta.scopeKey))) as RecoveryHeadRecord | undefined;
        if (head && !hasRemaining) {
          headStore.put({
            ...head,
            ackedSequence: Math.max(head.ackedSequence, meta.sequence),
            ackedDraftRevision: Math.max(head.ackedDraftRevision ?? 0, meta.draftRevision ?? 0),
            updatedAt: pruneOptions?.now ?? Date.now()
          });
          await this.pruneIdleHeadsInTx(metaStore, headStore, head.vaultScope, head.channel, meta.scopeKey, pruneOptions);
        }
        return true;
      }
      return false;
    });
  }

  async listProtectedAssetPaths(vaultScope: string, channel: string): Promise<Set<string>> {
    const refs = new Set<string>();
    const pending = await this.listPendingMetadata(vaultScope, channel);
    for (const meta of pending) {
      for (const path of meta.assetPaths) refs.add(path);
    }
    return refs;
  }

  /**
   * Cross-channel asset-only protection (B-R3): reads ONLY opaque assetPaths across
   * all channels sharing the same vaultScope so dev/release never delete each other's
   * recovery-referenced attachments, without ever exposing snapshot bodies.
   */
  async listProtectedAssetPathsForVault(vaultScope: string): Promise<Set<string>> {
    return (await this.readVaultReferenceState(vaultScope)).refs;
  }

  async readVaultReferenceState(vaultScope: string): Promise<VaultReferenceState> {
    return this.runTx([STORE_METADATA, STORE_HEADS], "readonly", async (tx) => {
      const metaStore = tx.objectStore(STORE_METADATA);
      const headStore = tx.objectStore(STORE_HEADS);
      const rawMetas = (await requestToPromise(
        metaStore.indexNames.contains("byVaultScope")
          ? metaStore.index("byVaultScope").getAll(vaultScope)
          : metaStore.getAll()
      )) as unknown[];
      const rawHeads = (await requestToPromise(
        headStore.indexNames.contains("byVaultScope")
          ? headStore.index("byVaultScope").getAll(vaultScope)
          : headStore.getAll()
      )) as RecoveryHeadRecord[];

      const metas: RecoveryMetadata[] = [];
      for (const raw of rawMetas) {
        // B3-04: fail closed if any recovery metadata in this vault is corrupt.
        if (!isValidRecoveryMetadata(raw)) {
          throw new Error("Corrupt recovery metadata detected; refusing attachment cleanup");
        }
        if (raw.vaultScope === vaultScope) metas.push(raw);
      }
      const heads: RecoveryHeadRecord[] = [];
      const headMap = new Map<string, RecoveryHeadRecord>();
      for (const h of rawHeads) {
        if (h && typeof h.scopeKey === "string" && h.vaultScope === vaultScope) {
          heads.push(h);
          headMap.set(h.scopeKey, h);
        }
      }
      const refs = new Set<string>();
      for (const meta of metas) {
        if (!isSnapshotUnresolved(meta, headMap.get(meta.scopeKey))) continue;
        for (const path of meta.assetPaths) refs.add(path);
      }
      return { refs, fingerprint: buildReferenceFingerprint(metas, heads) };
    });
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // Ignore already-closed DB errors during plugin teardown.
    }
  }
}
