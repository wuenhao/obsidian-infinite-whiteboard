import { App, FuzzySuggestModal, Modal, Notice, Platform, Setting, TFile, TFolder } from "obsidian";
import { t } from "../i18n";
import { BoardHealthSnapshot } from "../assets/board-health";
import { DEFAULT_EXPORT_FOLDER, ExportDestination, ExportFormat, ExportOptions, ExportScope, normalizeExportFolderPath } from "../export/board-exporter";
import { BundleStorage } from "../persistence/board-bundle";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import { GITHUB_ISSUES_NEW_URL } from "../platform/plugin-diagnostics-log";

export class DiagnosticReportModal extends Modal {
  constructor(app: App, private readonly report: string) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("modal.diagTitle"));
    this.contentEl.empty();
    this.contentEl.createDiv({ text: t("modal.diagDesc", { email: FEEDBACK_EMAIL }) });
    const text = this.contentEl.createEl("textarea", {
      cls: "infinite-board-diagnostic-report",
      attr: { readonly: "", "aria-label": t("modal.diagAria") }
    });
    text.value = this.report;
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const copy = actions.createEl("button", { cls: "mod-cta", text: t("modal.diagCopy"), attr: { type: "button" } });
    copy.addEventListener("click", () => {
      if (!navigator.clipboard?.writeText) {
        text.focus();
        text.select();
        new Notice(t("modal.diagCopyManual"), 2800);
        return;
      }
      void navigator.clipboard.writeText(this.report).then(
        () => new Notice(t("modal.diagCopied"), 2400),
        () => {
          text.focus();
          text.select();
          new Notice(t("modal.diagCopyManual"), 2800);
        }
      );
    });
    const select = actions.createEl("button", { text: t("modal.diagSelectAll"), attr: { type: "button" } });
    select.addEventListener("click", () => {
      text.focus();
      text.select();
    });
    const issue = actions.createEl("button", { text: t("modal.diagOpenIssue"), attr: { type: "button" } });
    issue.addEventListener("click", () => {
      window.open(GITHUB_ISSUES_NEW_URL, "_blank", "noopener");
    });
  }
}

export class RenameBoardModal extends Modal {
  private input?: HTMLInputElement;

  constructor(app: App, private readonly currentName: string, private readonly rename: (name: string) => Promise<void>) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("modal.renameTitle"));
    const form = this.contentEl.createEl("form", { cls: "infinite-board-rename-form" });
    form.createEl("label", { text: t("modal.renameLabel"), attr: { for: "infinite-board-rename-input" } });
    this.input = form.createEl("input", {
      attr: {
        id: "infinite-board-rename-input",
        type: "text",
        value: this.currentName,
        maxlength: "120",
        autocomplete: "off"
      }
    });
    const actions = form.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: t("common.cancel"), attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    actions.createEl("button", { cls: "mod-cta", text: t("common.done"), attr: { type: "submit" } });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = this.input?.value ?? "";
      void this.submit(name);
    });
    window.setTimeout(() => {
      this.input?.focus();
      this.input?.select();
    }, 0);
  }

  private async submit(name: string): Promise<void> {
    try {
      await this.rename(name);
      this.close();
    } catch (error) {
      console.error("Infinite Board: rename failed", error);
      new Notice(error instanceof Error ? error.message : t("modal.renameFailed"), 5000);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class SaveRecoveryModal extends Modal {
  constructor(
    app: App,
    private readonly canRetry: boolean,
    private readonly retry: () => void,
    private readonly saveRecoveryCopy?: () => Promise<void>,
    private readonly createRepairCopy?: () => Promise<void>,
    private readonly copyDiagnostics?: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.createRepairCopy ? t("modal.recoveryDamagedTitle") : t("modal.recoveryErrorTitle"));
    this.contentEl.createDiv({
      text: this.createRepairCopy ? t("modal.recoveryDamagedDesc") : t("modal.recoveryErrorDesc")
    });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: t("modal.recoveryLater"), attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.copyDiagnostics) {
      const diag = actions.createEl("button", { text: t("modal.copyDiagBtn"), attr: { type: "button" } });
      diag.addEventListener("click", () => this.copyDiagnostics!());
    }
    if (this.createRepairCopy) {
      const repair = actions.createEl("button", { cls: "mod-cta", text: t("modal.recoveryRepair"), attr: { type: "button" } });
      repair.addEventListener("click", () => void this.runAction(repair, this.createRepairCopy!));
    }
    if (this.saveRecoveryCopy) {
      const backup = actions.createEl("button", { text: t("modal.recoveryBackup"), attr: { type: "button" } });
      backup.addEventListener("click", () => void this.runAction(backup, this.saveRecoveryCopy!));
    }
    if (this.canRetry) {
      const retry = actions.createEl("button", { cls: "mod-cta", text: t("modal.recoveryRetry"), attr: { type: "button" } });
      retry.addEventListener("click", () => {
        this.retry();
        this.close();
      });
    }
  }

  private async runAction(button: HTMLButtonElement, action: () => Promise<void>): Promise<void> {
    button.disabled = true;
    try {
      await action();
      this.close();
    } catch (error) {
      console.error("Infinite Board: recovery action failed", error);
      button.disabled = false;
      new Notice(t("modal.recoveryFailed"), 6000);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ConflictRecoveryModal extends Modal {
  constructor(
    app: App,
    private readonly conflictPath: string,
    private readonly openConflictCopy: () => Promise<void>,
    private readonly copyDiagnostics?: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("modal.conflictTitle"));
    this.contentEl.createDiv({ text: t("modal.conflictDesc") });
    this.contentEl.createDiv({ cls: "infinite-board-recovery-path", text: t("modal.conflictPath", { path: this.conflictPath }) });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: t("common.close"), attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.copyDiagnostics) {
      const diag = actions.createEl("button", { text: t("modal.copyDiagBtn"), attr: { type: "button" } });
      diag.addEventListener("click", () => this.copyDiagnostics!());
    }
    const open = actions.createEl("button", { cls: "mod-cta", text: t("modal.conflictOpen"), attr: { type: "button" } });
    open.addEventListener("click", () => void this.openCopy(open));
  }

  private async openCopy(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    try {
      await this.openConflictCopy();
      this.close();
    } catch (error) {
      console.error("Infinite Board: open conflict copy failed", error);
      button.disabled = false;
      new Notice(t("modal.conflictOpenFailed"), 6000);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ImageRecoveryModal extends Modal {
  constructor(
    app: App,
    private readonly health: BoardHealthSnapshot,
    private readonly recover?: () => void,
    private readonly trashUnlinked?: () => Promise<void>,
    private readonly elementCounts?: { strokes: number; images: number }
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: t("modal.healthTitle") });
    this.contentEl.createDiv({ text: t("modal.healthSize", { mb: (this.health.boardBytes / 1024 / 1024).toFixed(2) }) });
    if (this.elementCounts) {
      this.contentEl.createDiv({ text: t("modal.healthCounts", { strokes: this.elementCounts.strokes, images: this.elementCounts.images }) });
    }
    this.contentEl.createDiv({
      text: t("modal.healthRefs", {
        refs: this.health.referencedImages,
        missing: this.health.missingImages,
        unlinked: this.health.unlinkedPaths.length
      })
    });
    if (this.health.missingImages > 0) {
      this.contentEl.createDiv({ text: t("modal.healthMissingTip") });
    }
    let confirmTrashButton: HTMLButtonElement | null = null;
    if (this.health.unlinkedPaths.length > 0) {
      this.contentEl.createDiv({ text: t("modal.healthUnlinkedTip") });
      const list = this.contentEl.createEl("ul");
      for (const path of this.health.unlinkedPaths.slice(0, 12)) list.createEl("li", { text: path.split("/").pop() ?? path });
      if (this.health.unlinkedPaths.length > 12) list.createEl("li", { text: t("modal.healthMore", { count: this.health.unlinkedPaths.length - 12 }) });
    }
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: t("common.close"), attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.health.unlinkedPaths.length > 0 && this.trashUnlinked) {
      let armed = false;
      confirmTrashButton = actions.createEl("button", { text: t("modal.healthTrash"), attr: { type: "button" } });
      confirmTrashButton.addEventListener("click", () => {
        if (!armed) {
          armed = true;
          confirmTrashButton!.setText(t("modal.healthTrashConfirm", { count: this.health.unlinkedPaths.length }));
          confirmTrashButton!.addClass("mod-warning");
          return;
        }
        confirmTrashButton!.disabled = true;
        void this.trashUnlinked!().then(() => this.close()).catch(error => {
          console.error("Infinite Board: trash unlinked attachments failed", error);
          confirmTrashButton!.disabled = false;
          new Notice(t("modal.healthTrashFailed"), 5000);
        });
      });
    }
    if (this.health.unlinkedPaths.length > 0 && this.recover) {
      const apply = actions.createEl("button", { cls: "mod-cta", text: t("modal.healthRecover", { count: this.health.unlinkedPaths.length }), attr: { type: "button" } });
      apply.addEventListener("click", () => {
        this.close();
        this.recover!();
      });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class RestoreBundleModal extends Modal {
  constructor(app: App, private readonly restore: (folder: string) => Promise<void>) { super(app); }
  onOpen(): void {
    this.titleEl.setText(t("modal.restoreTitle"));
    this.contentEl.createDiv({ text: t("modal.restoreDesc") });
    const form = this.contentEl.createEl("form");
    const input = form.createEl("input", { attr: { type: "text", "aria-label": t("modal.restoreAria"), placeholder: "Infinite Board Backups/…", required: "" } });
    const submit = form.createEl("button", { cls: "mod-cta", text: t("modal.restoreSubmit"), attr: { type: "submit" } });
    form.addEventListener("submit", event => {
      event.preventDefault(); submit.disabled = true;
      void this.restore(input.value.trim()).then(() => this.close()).catch(error => {
        submit.disabled = false;
        new Notice(error instanceof Error ? error.message : t("modal.restoreFailed"), 8000);
      });
    });
  }
  onClose(): void { this.contentEl.empty(); }
}

export class ExportFolderPickerModal extends FuzzySuggestModal<string> {
  constructor(
    app: App,
    private readonly currentBoardFolder: string,
    private readonly onSelect: (folder: string) => void
  ) {
    super(app);
    this.setPlaceholder(t("modal.folderPickerPlaceholder"));
    this.emptyStateText = t("modal.folderPickerEmpty");
  }

  getItems(): string[] {
    const allFiles = typeof this.app.vault.getAllLoadedFiles === "function"
      ? this.app.vault.getAllLoadedFiles()
      : [];
    const vaultFolders = allFiles
      .filter((entry): entry is TFolder => entry instanceof TFolder)
      .map((folder) => (folder.path === "/" ? "" : folder.path))
      .sort((a, b) => a.localeCompare(b));
    const seen = new Set<string>();
    const ordered: string[] = [];
    const push = (value: string): void => {
      if (seen.has(value)) return;
      seen.add(value);
      ordered.push(value);
    };
    if (this.currentBoardFolder) push(this.currentBoardFolder);
    push(DEFAULT_EXPORT_FOLDER);
    push("");
    for (const folder of vaultFolders) push(folder);
    return ordered;
  }

  getItemText(folder: string): string {
    if (folder === "") return t("modal.folderRootLabel");
    if (this.currentBoardFolder && folder === this.currentBoardFolder) return t("modal.folderCurrentLabel", { folder });
    if (folder === DEFAULT_EXPORT_FOLDER) return t("modal.folderDefaultLabel", { folder });
    return folder;
  }

  onChooseItem(folder: string): void {
    this.onSelect(folder);
  }
}

export class ExportBoardModal extends Modal {
  private format: ExportFormat = "png";
  private exportScope: ExportScope = "all";
  private scale: 1 | 2 | 3 = 2;
  private includeBackground = true;
  private destination: ExportDestination;
  private folderPath: string;

  constructor(
    app: App,
    private readonly hasSelection: boolean,
    private readonly defaultBackgroundColor: string,
    private readonly onExport: (options: ExportOptions) => Promise<void>,
    initialDestination: ExportDestination = "vault",
    initialFolder: string = DEFAULT_EXPORT_FOLDER,
    private readonly currentBoardFolder = "",
    initialScope: ExportScope = "all"
  ) {
    super(app);
    this.destination = initialDestination;
    this.folderPath = normalizeExportFolderPath(initialFolder) ?? DEFAULT_EXPORT_FOLDER;
    this.exportScope = initialScope === "selection" && hasSelection ? "selection" : "all";
  }

  onOpen(): void {
    this.titleEl.setText(t("modal.exportTitle"));
    new Setting(this.contentEl)
      .setName(t("modal.exportFormat"))
      .setDesc(t("modal.exportFormatDesc"))
      .addDropdown(dropdown => dropdown
        .addOption("png", t("modal.exportFormatPng"))
        .addOption("pdf", t("modal.exportFormatPdf"))
        .setValue(this.format)
        .onChange(value => { this.format = value as ExportFormat; }));

    new Setting(this.contentEl)
      .setName(t("modal.exportScope"))
      .addDropdown(dropdown => {
        dropdown.addOption("all", t("modal.exportScopeAll"));
        if (this.hasSelection) dropdown.addOption("selection", t("modal.exportScopeSelection"));
        dropdown.setValue(this.exportScope).onChange(value => { this.exportScope = value as ExportScope; });
      });

    let folderSetting: Setting | null = null;
    new Setting(this.contentEl)
      .setName(t("modal.exportDest"))
      .setDesc(t("modal.exportDestDesc"))
      .addDropdown(dropdown => dropdown
        .addOption("vault", t("modal.exportDestVault"))
        .addOption("system", Platform.isMobileApp ? t("modal.exportDestSystemMobile") : t("modal.exportDestSystemDesktop"))
        .setValue(this.destination)
        .onChange(value => {
          this.destination = value === "system" ? "system" : "vault";
          if (folderSetting) folderSetting.settingEl.hidden = this.destination !== "vault";
        }));

    folderSetting = new Setting(this.contentEl)
      .setClass("infinite-board-export-folder-setting")
      .setName(t("modal.exportFolder"))
      .setDesc(t("modal.exportFolderDesc"));
    folderSetting.addText(text => {
      text.setPlaceholder(DEFAULT_EXPORT_FOLDER)
        .setValue(this.folderPath || "/")
        .onChange(value => { this.folderPath = value; });
      folderSetting.addButton(button => button
        .setButtonText(t("modal.exportFolderBtn"))
        .onClick(() => {
          new ExportFolderPickerModal(this.app, this.currentBoardFolder, (chosen) => {
            this.folderPath = chosen;
            text.setValue(chosen || "/");
          }).open();
        }));
    });
    folderSetting.settingEl.hidden = this.destination !== "vault";

    new Setting(this.contentEl)
      .setName(t("modal.exportScale"))
      .setDesc(t("modal.exportScaleDesc"))
      .addDropdown(dropdown => dropdown
        .addOption("1", t("modal.exportScale1"))
        .addOption("2", t("modal.exportScale2"))
        .addOption("3", t("modal.exportScale3"))
        .setValue(String(this.scale))
        .onChange(value => { this.scale = Number(value) as 1 | 2 | 3; }));

    new Setting(this.contentEl)
      .setName(t("modal.exportBg"))
      .setDesc(t("modal.exportBgDesc"))
      .addToggle(toggle => toggle
        .setValue(this.includeBackground)
        .onChange(value => { this.includeBackground = value; }));

    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: t("common.cancel"), attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", { cls: "mod-cta", text: t("modal.exportConfirm"), attr: { type: "button" } });
    confirm.addEventListener("click", () => {
      const rawFolder = this.folderPath.trim() === "/" ? "" : this.folderPath;
      if (this.destination === "vault" && normalizeExportFolderPath(rawFolder) === null) {
        new Notice(t("modal.exportInvalidFolder"), 4500);
        return;
      }
      confirm.disabled = true;
      void this.onExport({
        format: this.format,
        scope: this.exportScope,
        scale: this.scale,
        includeBackground: this.includeBackground,
        backgroundColor: this.defaultBackgroundColor,
        destination: this.destination,
        folderPath: rawFolder
      }).then(() => this.close()).catch(error => {
        console.error("Infinite Board: export failed", error);
        confirm.disabled = false;
        new Notice(error instanceof Error ? error.message : t("modal.exportFailed"), 6000);
      });
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ClipboardFallbackModal extends Modal {
  constructor(
    app: App,
    private readonly onOpenExport: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("modal.clipboardFallbackTitle"));
    this.contentEl.createDiv({ text: t("modal.clipboardFallbackDesc") });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: t("common.cancel"), attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", { cls: "mod-cta", text: t("modal.clipboardFallbackConfirm"), attr: { type: "button" } });
    confirm.addEventListener("click", () => {
      this.close();
      this.onOpenExport();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export function bundleStorage(app: App): BundleStorage {
  const file = (path: string): TFile => {
    const entry = app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof TFile)) throw new Error(t("modal.bundleFileMissing", { path }));
    return entry;
  };
  return {
    readText: path => app.vault.read(file(path)),
    readBinary: path => app.vault.readBinary(file(path)),
    createFolder: async path => { await app.vault.createFolder(path); },
    createText: async (path, text) => { await app.vault.create(path, text); },
    createBinary: async (path, content) => { await app.vault.createBinary(path, content); }
  };
}
