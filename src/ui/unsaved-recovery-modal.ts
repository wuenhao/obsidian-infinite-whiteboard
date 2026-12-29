import { App, Modal, Notice } from "obsidian";
import { t } from "../i18n";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoveryMetadata, RecoverySnapshotV1 } from "../persistence/recovery-types";
import { computeContentChecksum } from "../persistence/recovery-validation";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function draftsEqual(
  a?: { elementId: string; text: string; draftRevision: number },
  b?: { elementId: string; text: string; draftRevision: number }
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.elementId === b.elementId && a.text === b.text && a.draftRevision === b.draftRevision;
}

function sameRecoveryVersion(mem: UnsavedBoardSnapshot, snap: RecoverySnapshotV1): boolean {
  const key = `${snap.writerId}:${snap.sessionId}`;
  return (mem.key === key || mem.key.startsWith(`${key}::orphan::`)) &&
    (mem.editRevision === snap.editRevision || (mem.editRevision === undefined && mem.mirrorId === snap.snapshotId)) &&
    mem.sourcePath === snap.sourcePath && mem.raw === snap.raw && draftsEqual(mem.draft, snap.draft);
}

/** Recovery dialog supporting both persistent (IndexedDB) and in-memory snapshots. */
export class UnsavedRecoveryModal extends Modal {
  constructor(
    app: App,
    private readonly recovery: UnsavedBoardRecovery,
    private readonly saveCopy: (
      snapshot: UnsavedBoardSnapshot
    ) => Promise<{ unappliedDraft: { text: string } | null; promotedSnapshot?: UnsavedBoardSnapshot | null } | void>,
    private readonly coordinator?: BoardRecoveryCoordinator,
    private readonly savePersistedCopy?: (
      snapshot: RecoverySnapshotV1
    ) => Promise<{
      path?: string;
      unappliedDraft: { text: string } | null;
      completion?: { boardCopyVerified: boolean; draftResolved: boolean; ackFailed?: boolean };
    }>
  ) {
    super(app);
  }

  private degradedBannerEl: HTMLElement | null = null;

  onOpen(): void {
    this.titleEl.setText(t("modal.unsavedTitle"));
    this.contentEl.addClass("infinite-board-recovery-modal");
    this.contentEl.createDiv({ cls: "infinite-board-recovery-desc", text: t("modal.unsavedDesc") });
    this.degradedBannerEl = this.contentEl.createDiv({ cls: "infinite-board-recovery-warning" });
    this.degradedBannerEl.hidden = true;
    const listEl = this.contentEl.createDiv({ cls: "infinite-board-recovery-list" });
    void this.renderEntries(listEl);
  }

  private async renderEntries(listEl: HTMLElement): Promise<void> {
    listEl.empty();
    if (this.degradedBannerEl) {
      if (this.coordinator?.degradedModeReason) {
        this.degradedBannerEl.setText(t("modal.recoveryDegradedNotice"));
        this.degradedBannerEl.hidden = false;
      } else {
        this.degradedBannerEl.hidden = true;
      }
    }
    const memoryItems = this.recovery.list();
    let persistedReadFailed = false;
    let allPersisted: RecoveryMetadata[] = [];
    if (this.coordinator) {
      const status = await this.coordinator.listPendingMetadataStatus();
      if (status.status === "error") {
        persistedReadFailed = true;
      } else {
        allPersisted = status.items;
      }
    }
    if (persistedReadFailed) {
      const errRow = listEl.createDiv({ cls: "infinite-board-recovery-error" });
      errRow.createSpan({ text: `${t("modal.recoveryReadError")} ` });
      const retryBtn = errRow.createEl("button", { text: t("modal.recoveryRetry"), attr: { type: "button" } });
      retryBtn.addEventListener("click", () => {
        void this.renderEntries(listEl);
      });
    }
    // Show only the latest normal checkpoint per session scope, EXCEPT verified-board orphan drafts
    // (M4-03): every unresolved orphan draft remains individually visible until handled or dismissed.
    const seenScopes = new Set<string>();
    const persistedItems: RecoveryMetadata[] = [];
    for (const item of allPersisted) {
      if (item.boardCopyVerified && item.hasDraft) {
        persistedItems.push(item);
        continue;
      }
      if (seenScopes.has(item.scopeKey)) continue;
      seenScopes.add(item.scopeKey);
      persistedItems.push(item);
    }

    if (!memoryItems.length && !persistedItems.length) {
      if (!persistedReadFailed) {
        listEl.createDiv({ cls: "infinite-board-recovery-empty", text: t("modal.unsavedEmpty") });
      }
      return;
    }

    const modeLabel = this.coordinator?.storageMode === "indexeddb"
      ? t("modal.recoveryModePersistent")
      : t("modal.recoveryModeMemory");

    // M-R6: exact raw+draft deduplication (checksum is only a pre-filter).
    const persistedByPath = new Map<string, RecoveryMetadata[]>();
    for (const item of persistedItems) {
      const list = persistedByPath.get(item.sourcePath);
      if (list) list.push(item);
      else persistedByPath.set(item.sourcePath, [item]);
    }
    const uniqueMemoryItems: UnsavedBoardSnapshot[] = [];
    // Bind aliases to the exact objects verified for this rendering of the dialog.
    const verifiedMirrors = new Map<UnsavedBoardSnapshot, string>();
    for (const mem of memoryItems) {
      const candidates = persistedByPath.get(mem.sourcePath);
      if (!candidates?.length || !this.coordinator) {
        uniqueMemoryItems.push(mem);
        continue;
      }
      const memChecksum = computeContentChecksum(mem.raw, mem.draft?.text);
      let exactMatch = false;
      for (const meta of candidates) {
        if (meta.checksum !== memChecksum) continue;
        const fullSnap = await this.coordinator.readSnapshot(meta.snapshotId);
        if (fullSnap && sameRecoveryVersion(mem, fullSnap)) {
          verifiedMirrors.set(mem, fullSnap.snapshotId);
          if (mem.mirrorId && mem.mirrorId !== fullSnap.snapshotId) {
            this.coordinator.registerVerifiedDuplicateAlias(fullSnap.snapshotId, mem.mirrorId);
          }
          exactMatch = true;
          break;
        }
      }
      if (!exactMatch) uniqueMemoryItems.push(mem);
    }

    for (const meta of persistedItems) {
      const row = listEl.createDiv({
        cls: "infinite-board-recovery-row",
        attr: {
          "data-recovery-kind": "persisted",
          "data-recovery-path": meta.sourcePath,
          "data-recovery-seq": String(meta.sequence),
          "data-recovery-snapshot-id": meta.snapshotId,
          "data-recovery-session-id": meta.sessionId
        }
      });
      const info = row.createDiv({ cls: "infinite-board-recovery-info" });
      info.createDiv({ cls: "infinite-board-recovery-path", text: meta.sourcePath });
      const statusTag = meta.boardCopyVerified ? " · board saved, draft pending" : "";
      const detail = `${modeLabel} · #${meta.sequence} · ${formatBytes(meta.byteLength)} · ${new Date(meta.capturedAt).toLocaleString()} · ${meta.reason}${statusTag}`;
      info.createDiv({ cls: "infinite-board-recovery-meta", text: detail });

      const actions = row.createDiv({ cls: "infinite-board-recovery-actions" });
      const renderOrphanDraftFallback = (draftText: string): void => {
        if (row.querySelector(".infinite-board-recovery-draft-box")) return;
        const box = row.createEl("textarea", {
          cls: "infinite-board-recovery-draft-box",
          attr: { readonly: "true", rows: "3" }
        });
        box.value = draftText;
      };

      let rowBusy = false;
      let verifiedPath: string | null = null;
      let verifiedSnapshot: RecoverySnapshotV1 | null = null;
      let discardBtn: HTMLButtonElement | null = null;
      const saveBtn = actions.createEl("button", { text: t("modal.unsavedSave"), attr: { type: "button" } });
      if (meta.boardCopyVerified) {
        saveBtn.disabled = true;
        void this.coordinator?.readSnapshot(meta.snapshotId).then((snap) => {
          if (snap?.draft) renderOrphanDraftFallback(snap.draft.text);
        });
      }
      saveBtn.addEventListener("click", () => {
        if (!this.coordinator || !this.savePersistedCopy || rowBusy) return;
        rowBusy = true;
        saveBtn.disabled = true;
        if (discardBtn) discardBtn.disabled = true;
        const finishVerifiedRow = (snapshot: RecoverySnapshotV1 | null): void => {
          if (snapshot) {
            // Clear any identical in-memory duplicate only after verified disk readback & ACK succeeded.
            for (const mem of this.recovery.list()) {
              if ((mem.mirrorId === snapshot.snapshotId || verifiedMirrors.get(mem) === snapshot.snapshotId) &&
                  sameRecoveryVersion(mem, snapshot)) {
                this.recovery.complete(mem);
              }
            }
          }
          row.remove();
          if (!listEl.children.length) this.close();
        };
        if (verifiedPath !== null) {
          // M9-02: recovery copy already verified on disk — retry ONLY persistent ACK (no duplicate file).
          void this.coordinator.acknowledgeSaved(meta.scopeKey, meta.sequence, meta.snapshotId).then((acked) => {
            if (!acked) {
              rowBusy = false;
              saveBtn.disabled = false;
              if (discardBtn) discardBtn.disabled = false;
              new Notice(t("modal.unsavedFailed"), 7000);
              return;
            }
            finishVerifiedRow(verifiedSnapshot);
          }).catch(() => {
            rowBusy = false;
            saveBtn.disabled = false;
            if (discardBtn) discardBtn.disabled = false;
            new Notice(t("modal.unsavedFailed"), 7000);
          });
          return;
        }
        void this.coordinator.readSnapshot(meta.snapshotId).then(async (snapshot) => {
          if (!snapshot) throw new Error("Snapshot missing");
          const result = await this.savePersistedCopy!(snapshot);
          if (result.unappliedDraft) {
            // B-R2: keep row open with selectable draft text and discard button until explicitly handled!
            rowBusy = false;
            if (discardBtn) discardBtn.disabled = false;
            renderOrphanDraftFallback(result.unappliedDraft.text);
            new Notice(t("modal.recoveryMissingDraft"), 9000);
            return;
          }
          if (result.completion?.ackFailed) {
            // M9-02: copy is verified on disk, keep row open for ACK-only retry (no duplicate file creation).
            verifiedPath = result.path ?? "verified";
            verifiedSnapshot = snapshot;
            rowBusy = false;
            saveBtn.disabled = false;
            if (discardBtn) discardBtn.disabled = false;
            return;
          }
          finishVerifiedRow(snapshot);
        }).catch((error) => {
          rowBusy = false;
          saveBtn.disabled = false;
          if (discardBtn) discardBtn.disabled = false;
          console.error("Infinite Board: persisted recovery failed", error);
          new Notice(t("modal.unsavedFailed"), 10000);
        });
      });

      if (meta.hasDraft && this.coordinator) {
        const draftBtn = actions.createEl("button", { text: t("modal.recoveryCopyDraftBtn"), attr: { type: "button" } });
        draftBtn.addEventListener("click", () => {
          void this.coordinator!.readSnapshot(meta.snapshotId).then(async (snap) => {
            if (!snap?.draft) return;
            if (typeof navigator?.clipboard?.writeText !== "function") {
              renderOrphanDraftFallback(snap.draft.text);
              return;
            }
            try {
              await navigator.clipboard.writeText(snap.draft.text);
              new Notice(t("modal.recoveryDraftCopied"), 3000);
            } catch {
              renderOrphanDraftFallback(snap.draft.text);
            }
          }).catch(() => {});
        });
      }

      if (this.coordinator) {
        let armed = false;
        discardBtn = actions.createEl("button", {
          cls: "infinite-board-recovery-discard",
          text: t("modal.recoveryDiscardBtn"),
          attr: { type: "button" }
        });
        const btn = discardBtn;
        btn.addEventListener("click", () => {
          if (rowBusy) return;
          if (!armed) {
            armed = true;
            btn.setText(t("modal.recoveryDiscardConfirm"));
            return;
          }
          rowBusy = true;
          btn.disabled = true;
          saveBtn.disabled = true;
          void this.coordinator!.discardSnapshot(meta.snapshotId).then((deleted) => {
            if (!deleted) {
              rowBusy = false;
              btn.disabled = false;
              if (!meta.boardCopyVerified) saveBtn.disabled = false;
              new Notice(t("modal.unsavedFailed"), 7000);
              return;
            }
            row.remove();
            if (!listEl.children.length) this.close();
          }).catch(() => {
            rowBusy = false;
            btn.disabled = false;
            if (!meta.boardCopyVerified) saveBtn.disabled = false;
            new Notice(t("modal.unsavedFailed"), 7000);
          });
        });
      }
    }

    for (const snapshot of uniqueMemoryItems) {
      let currentSnapshot = snapshot;
      const row = listEl.createDiv({
        cls: "infinite-board-recovery-row",
        attr: {
          "data-recovery-kind": "memory",
          "data-recovery-path": snapshot.sourcePath
        }
      });
      const info = row.createDiv({ cls: "infinite-board-recovery-info" });
      info.createDiv({ cls: "infinite-board-recovery-path", text: snapshot.sourcePath });
      const statusTag = currentSnapshot.boardCopyVerified ? " · board saved, draft pending" : "";
      const metaEl = info.createDiv({
        cls: "infinite-board-recovery-meta",
        text: `${t("modal.recoveryModeMemory")}${statusTag}`
      });
      const actions = row.createDiv({ cls: "infinite-board-recovery-actions" });
      const renderMemoryOrphanDraft = (draftText: string): void => {
        if (row.querySelector(".infinite-board-recovery-draft-box")) return;
        const box = row.createEl("textarea", {
          cls: "infinite-board-recovery-draft-box",
          attr: { readonly: "true", rows: "3" }
        });
        box.value = draftText;
      };
      let rowBusy = false;
      let discardBtn: HTMLButtonElement | null = null;
      const save = actions.createEl("button", { text: t("modal.unsavedSave"), attr: { type: "button" } });
      if (currentSnapshot.boardCopyVerified) {
        save.disabled = true;
        if (currentSnapshot.draft) renderMemoryOrphanDraft(currentSnapshot.draft.text);
      }
      save.addEventListener("click", () => {
        if (rowBusy) return;
        rowBusy = true;
        save.disabled = true;
        if (discardBtn) discardBtn.disabled = true;
        void this.saveCopy(currentSnapshot).then((res) => {
          if (res && res.unappliedDraft) {
            // MIN6-01: rebind row actions immediately to the newly promoted orphan snapshot object.
            if (res.promotedSnapshot) {
              currentSnapshot = res.promotedSnapshot;
              metaEl.setText(`${t("modal.recoveryModeMemory")} · board saved, draft pending`);
            }
            rowBusy = false;
            if (discardBtn) discardBtn.disabled = false;
            renderMemoryOrphanDraft(res.unappliedDraft.text);
            new Notice(t("modal.recoveryMissingDraft"), 9000);
            return;
          }
          row.remove();
          if (!listEl.children.length) this.close();
        }).catch((error) => {
          rowBusy = false;
          save.disabled = false;
          if (discardBtn) discardBtn.disabled = false;
          console.error("Infinite Board: emergency recovery failed", error);
          new Notice(t("modal.unsavedFailed"), 10000);
        });
      });
      if (currentSnapshot.draft || currentSnapshot.boardCopyVerified) {
        if (currentSnapshot.draft) {
          const copyBtn = actions.createEl("button", { text: t("modal.recoveryCopyDraftBtn"), attr: { type: "button" } });
          copyBtn.addEventListener("click", () => {
            const draftText = currentSnapshot.draft?.text;
            if (draftText === undefined) return;
            if (typeof navigator?.clipboard?.writeText !== "function") {
              renderMemoryOrphanDraft(draftText);
              return;
            }
            void navigator.clipboard.writeText(draftText).then(
              () => { new Notice(t("modal.recoveryDraftCopied"), 3000); },
              () => { renderMemoryOrphanDraft(draftText); }
            );
          });
        }
        let armed = false;
        discardBtn = actions.createEl("button", {
          cls: "infinite-board-recovery-discard",
          text: t("modal.recoveryDiscardBtn"),
          attr: { type: "button" }
        });
        const btn = discardBtn;
        btn.addEventListener("click", () => {
          if (rowBusy) return;
          if (!armed) {
            armed = true;
            btn.setText(t("modal.recoveryDiscardConfirm"));
            return;
          }
          const mirrorId = currentSnapshot.mirrorId;
          if (mirrorId && this.coordinator) {
            rowBusy = true;
            btn.disabled = true;
            save.disabled = true;
            void this.coordinator.readSnapshotStatus(mirrorId).then(async (lookup) => {
              if (lookup.status === "error") {
                // M7-01: read failure must NOT be treated as missing; preserve both layers & row.
                rowBusy = false;
                btn.disabled = false;
                if (!currentSnapshot.boardCopyVerified) save.disabled = false;
                new Notice(t("modal.unsavedFailed"), 7000);
                return;
              }
              if (lookup.status === "found") {
                const deleted = await this.coordinator!.discardSnapshot(mirrorId);
                if (!deleted) {
                  rowBusy = false;
                  btn.disabled = false;
                  if (!currentSnapshot.boardCopyVerified) save.disabled = false;
                  new Notice(t("modal.unsavedFailed"), 7000);
                  return;
                }
                this.recovery.complete(currentSnapshot);
              } else if (!this.recovery.complete(currentSnapshot)) {
                rowBusy = false;
                btn.disabled = false;
                if (!currentSnapshot.boardCopyVerified) save.disabled = false;
                new Notice(t("modal.unsavedFailed"), 7000);
                return;
              }
              row.remove();
              if (!listEl.children.length) this.close();
            }).catch(() => {
              rowBusy = false;
              btn.disabled = false;
              if (!currentSnapshot.boardCopyVerified) save.disabled = false;
              new Notice(t("modal.unsavedFailed"), 7000);
            });
            return;
          }
          if (!this.recovery.complete(currentSnapshot)) {
            new Notice(t("modal.unsavedFailed"), 7000);
            return;
          }
          row.remove();
          if (!listEl.children.length) this.close();
        });
      }
    }

    const footer = this.contentEl.createDiv({ cls: "infinite-board-recovery-footer" });
    const laterBtn = footer.createEl("button", { text: t("modal.recoveryLaterBtn"), attr: { type: "button" } });
    laterBtn.addEventListener("click", () => this.close());
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
