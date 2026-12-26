import { App, Modal, Notice } from "obsidian";
import { t } from "../i18n";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoveryMetadata, RecoverySnapshotV1 } from "../persistence/recovery-types";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

/** Recovery dialog supporting both persistent (IndexedDB) and in-memory snapshots. */
export class UnsavedRecoveryModal extends Modal {
  constructor(
    app: App,
    private readonly recovery: UnsavedBoardRecovery,
    private readonly saveCopy: (snapshot: UnsavedBoardSnapshot) => Promise<void>,
    private readonly coordinator?: BoardRecoveryCoordinator,
    private readonly savePersistedCopy?: (snapshot: RecoverySnapshotV1) => Promise<{ unappliedDraft: { text: string } | null }>
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("modal.unsavedTitle"));
    this.contentEl.addClass("infinite-board-recovery-modal");
    this.contentEl.createDiv({ cls: "infinite-board-recovery-desc", text: t("modal.unsavedDesc") });
    const listEl = this.contentEl.createDiv({ cls: "infinite-board-recovery-list" });
    void this.renderEntries(listEl);
  }

  private async renderEntries(listEl: HTMLElement): Promise<void> {
    listEl.empty();
    const memoryItems = this.recovery.list();
    const persistedItems: RecoveryMetadata[] = this.coordinator
      ? await this.coordinator.listPendingMetadata()
      : [];

    if (!memoryItems.length && !persistedItems.length) {
      listEl.createDiv({ cls: "infinite-board-recovery-empty", text: t("modal.unsavedEmpty") });
      return;
    }

    const modeLabel = this.coordinator?.storageMode === "indexeddb"
      ? t("modal.recoveryModePersistent")
      : t("modal.recoveryModeMemory");

    for (const meta of persistedItems) {
      const row = listEl.createDiv({ cls: "infinite-board-recovery-row" });
      const info = row.createDiv({ cls: "infinite-board-recovery-info" });
      info.createDiv({ cls: "infinite-board-recovery-path", text: meta.sourcePath });
      const detail = `${modeLabel} · ${formatBytes(meta.byteLength)} · ${new Date(meta.capturedAt).toLocaleString()} · ${meta.reason}`;
      info.createDiv({ cls: "infinite-board-recovery-meta", text: detail });

      const actions = row.createDiv({ cls: "infinite-board-recovery-actions" });
      const saveBtn = actions.createEl("button", { text: t("modal.unsavedSave"), attr: { type: "button" } });
      saveBtn.addEventListener("click", () => {
        if (!this.coordinator || !this.savePersistedCopy) return;
        saveBtn.disabled = true;
        void this.coordinator.readSnapshot(meta.snapshotId).then(async (snapshot) => {
          if (!snapshot) throw new Error("Snapshot missing");
          const result = await this.savePersistedCopy!(snapshot);
          if (result.unappliedDraft) {
            new Notice(t("modal.recoveryMissingDraft"), 9000);
          }
          row.remove();
          if (!listEl.children.length) this.close();
        }).catch((error) => {
          saveBtn.disabled = false;
          console.error("Infinite Board: persisted recovery failed", error);
          new Notice(t("modal.unsavedFailed"), 10000);
        });
      });

      if (meta.hasDraft && this.coordinator) {
        const draftBtn = actions.createEl("button", { text: t("modal.recoveryCopyDraftBtn"), attr: { type: "button" } });
        draftBtn.addEventListener("click", () => {
          void this.coordinator!.readSnapshot(meta.snapshotId).then(async (snap) => {
            if (!snap?.draft) return;
            await navigator.clipboard?.writeText(snap.draft.text);
            new Notice(t("modal.recoveryDraftCopied"), 3000);
          }).catch(() => {});
        });
      }

      if (this.coordinator) {
        let armed = false;
        const discardBtn = actions.createEl("button", {
          cls: "infinite-board-recovery-discard",
          text: t("modal.recoveryDiscardBtn"),
          attr: { type: "button" }
        });
        discardBtn.addEventListener("click", () => {
          if (!armed) {
            armed = true;
            discardBtn.setText(t("modal.recoveryDiscardConfirm"));
            return;
          }
          discardBtn.disabled = true;
          void this.coordinator!.discardSnapshot(meta.snapshotId).then(() => {
            row.remove();
            if (!listEl.children.length) this.close();
          });
        });
      }
    }

    for (const snapshot of memoryItems) {
      const row = listEl.createDiv({ cls: "infinite-board-recovery-row" });
      const info = row.createDiv({ cls: "infinite-board-recovery-info" });
      info.createDiv({ cls: "infinite-board-recovery-path", text: snapshot.sourcePath });
      info.createDiv({ cls: "infinite-board-recovery-meta", text: t("modal.recoveryModeMemory") });
      const actions = row.createDiv({ cls: "infinite-board-recovery-actions" });
      const save = actions.createEl("button", { text: t("modal.unsavedSave"), attr: { type: "button" } });
      save.addEventListener("click", () => {
        save.disabled = true;
        void this.saveCopy(snapshot).then(() => {
          row.remove();
          if (!listEl.children.length) this.close();
        }).catch((error) => {
          save.disabled = false;
          console.error("Infinite Board: emergency recovery failed", error);
          new Notice(t("modal.unsavedFailed"), 10000);
        });
      });
    }

    const footer = this.contentEl.createDiv({ cls: "infinite-board-recovery-footer" });
    const laterBtn = footer.createEl("button", { text: t("modal.recoveryLaterBtn"), attr: { type: "button" } });
    laterBtn.addEventListener("click", () => this.close());
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
