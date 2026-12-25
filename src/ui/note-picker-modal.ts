import { App, FuzzySuggestModal, TFile } from "obsidian";
import { t } from "../i18n";

export class InsertNoteCardModal extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private readonly onSelect: (file: TFile) => void
  ) {
    super(app);
    this.setPlaceholder(t("modal.notePickerPlaceholder"));
    this.emptyStateText = t("modal.notePickerEmpty");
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
