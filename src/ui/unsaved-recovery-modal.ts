import { App, Modal, Notice } from "obsidian";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";

/** A forced-close recovery action; available even when the source view is gone. */
export class UnsavedRecoveryModal extends Modal {
  constructor(app: App, private readonly recovery: UnsavedBoardRecovery, private readonly saveCopy: (snapshot: UnsavedBoardSnapshot) => Promise<void>) { super(app); }

  onOpen(): void {
    this.setTitle("恢复本次会话未保存画板");
    this.contentEl.createDiv({ text: "以下内容暂存在当前插件内存中，尚未落盘。请勿退出 Obsidian 或停用插件；释放存储空间后另存为恢复副本。" });
    if (!this.recovery.size) { this.contentEl.createDiv({ text: "当前没有待恢复的会话内容。" }); return; }
    for (const snapshot of this.recovery.list()) {
      const row = this.contentEl.createDiv();
      row.createDiv({ text: snapshot.sourcePath });
      const save = row.createEl("button", { text: "另存恢复副本", attr: { type: "button" } });
      save.addEventListener("click", () => {
        save.disabled = true;
        void this.saveCopy(snapshot).then(() => {
          row.remove();
          if (!this.recovery.size) this.close();
        }).catch(error => {
          save.disabled = false;
          console.error("Infinite Board: emergency recovery failed", error);
          new Notice("仍无法保存，会话恢复内容继续保留。请勿退出或停用插件。", 10000);
        });
      });
    }
  }

  onClose(): void { this.contentEl.empty(); }
}
