import { App, Modal, Notice } from "obsidian";
import { t } from "../i18n";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";

/** A forced-close recovery action; available even when the source view is gone. */
export class UnsavedRecoveryModal extends Modal {
  constructor(app: App, private readonly recovery: UnsavedBoardRecovery, private readonly saveCopy: (snapshot: UnsavedBoardSnapshot) => Promise<void>) { super(app); }

  onOpen(): void {
    this.setTitle(t("modal.unsavedTitle"));
    this.contentEl.createDiv({ text: t("modal.unsavedDesc") });
    if (!this.recovery.size) { this.contentEl.createDiv({ text: t("modal.unsavedEmpty") }); return; }
    for (const snapshot of this.recovery.list()) {
      const row = this.contentEl.createDiv();
      row.createDiv({ text: snapshot.sourcePath });
      const save = row.createEl("button", { text: t("modal.unsavedSave"), attr: { type: "button" } });
      save.addEventListener("click", () => {
        save.disabled = true;
        void this.saveCopy(snapshot).then(() => {
          row.remove();
          if (!this.recovery.size) this.close();
        }).catch(error => {
          save.disabled = false;
          console.error("Infinite Board: emergency recovery failed", error);
          new Notice(t("modal.unsavedFailed"), 10000);
        });
      });
    }
  }

  onClose(): void { this.contentEl.empty(); }
}
