import { App, FuzzySuggestModal, TFile } from "obsidian";

export class InsertNoteCardModal extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private readonly onSelect: (file: TFile) => void
  ) {
    super(app);
    this.setPlaceholder("搜索并选择要插入的 Markdown 笔记…");
    this.emptyStateText = "没有找到匹配的笔记";
  }

  getItems(): TFile[] {
    return this.app.vault.getMarkdownFiles().slice().sort((a, b) => a.path.localeCompare(b.path));
  }

  getItemText(file: TFile): string {
    return file.path;
  }

  onChooseItem(file: TFile): void {
    this.onSelect(file);
  }
}
