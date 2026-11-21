import { App, Modal } from "obsidian";

export class WelcomeBoardModal extends Modal {
  private openGuide = false;

  constructor(app: App, private readonly onChoice: (openGuide: boolean) => void) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("欢迎使用无限白板");
    this.contentEl.createEl("p", { text: "打开手写入门画布，看看每个工具怎么用。板上留了练习区，你可以直接写几笔。" });
    const actions = this.contentEl.createDiv({ cls: "modal-button-container" });
    actions.createEl("button", { text: "稍后" }).addEventListener("click", () => this.close());
    actions.createEl("button", { text: "打开入门画布", cls: "mod-cta" }).addEventListener("click", () => {
      this.openGuide = true;
      this.close();
    });
  }

  onClose(): void {
    this.contentEl.empty();
    this.onChoice(this.openGuide);
  }
}
