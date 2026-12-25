import { App, FuzzySuggestModal, Modal, Notice, Platform, Setting, TFile, TFolder } from "obsidian";
import { BoardHealthSnapshot } from "../assets/board-health";
import { DEFAULT_EXPORT_FOLDER, ExportDestination, ExportFormat, ExportOptions, ExportScope, normalizeExportFolderPath } from "../export/board-exporter";
import { BundleStorage } from "../persistence/board-bundle";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";

export class DiagnosticReportModal extends Modal {
  constructor(app: App, private readonly report: string) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "输入诊断日志" });
    this.contentEl.createDiv({ text: `长按或全选复制下面的日志，发送到 ${FEEDBACK_EMAIL} 即可帮助我快速定位问题。` });
    const text = this.contentEl.createEl("textarea", {
      cls: "infinite-board-diagnostic-report",
      attr: { readonly: "", "aria-label": "输入诊断日志" }
    });
    text.value = this.report;
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const copy = actions.createEl("button", { text: "复制日志", attr: { type: "button" } });
    copy.addEventListener("click", () => {
      void navigator.clipboard?.writeText(this.report).then(
        () => new Notice("诊断日志已复制。", 2400),
        () => {
          text.focus();
          text.select();
          new Notice("请手动全选复制上方日志。", 2800);
        }
      );
    });
    const select = actions.createEl("button", { cls: "mod-cta", text: "全选日志", attr: { type: "button" } });
    select.addEventListener("click", () => {
      text.focus();
      text.select();
    });
  }
}

export class RenameBoardModal extends Modal {
  private input?: HTMLInputElement;

  constructor(app: App, private readonly currentName: string, private readonly rename: (name: string) => Promise<void>) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("重命名画板");
    const form = this.contentEl.createEl("form", { cls: "infinite-board-rename-form" });
    form.createEl("label", { text: "画板名称", attr: { for: "infinite-board-rename-input" } });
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
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    actions.createEl("button", { cls: "mod-cta", text: "完成", attr: { type: "submit" } });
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
      new Notice(error instanceof Error ? error.message : "画板重命名失败，请稍后重试。", 5000);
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
    private readonly saveRecoveryCopy: () => Promise<void>,
    private readonly createRepairCopy?: () => Promise<void>
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(this.createRepairCopy ? "原文件已受保护（未修改）" : "保存失败，当前内容仍在");
    this.contentEl.createDiv({
      text: this.createRepairCopy
        ? "检测到原画板包含旧格式或异常字段。为保护你的笔记，原文件未做任何改动。你可以从原文件提取可识别的笔迹与图片，生成一份全新的安全修复副本并打开继续编辑。"
        : "画板还保留在当前页面。你可以重试保存；若担心同步或存储异常，也可以先另存一份恢复副本。"
    });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "稍后处理", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.createRepairCopy) {
      const repair = actions.createEl("button", { cls: "mod-cta", text: "从损坏文件生成安全修复副本", attr: { type: "button" } });
      repair.addEventListener("click", () => void this.runAction(repair, this.createRepairCopy!));
    }
    const backup = actions.createEl("button", { text: "另存恢复副本", attr: { type: "button" } });
    backup.addEventListener("click", () => void this.runAction(backup, this.saveRecoveryCopy));
    if (this.canRetry) {
      const retry = actions.createEl("button", { cls: "mod-cta", text: "立即重试", attr: { type: "button" } });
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
      new Notice("操作失败。请保持当前画板打开并检查存储空间或 Sync 状态。", 6000);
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
    private readonly openConflictCopy: () => Promise<void>
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("同步冲突已保护");
    this.contentEl.createDiv({ text: "当前画板没有被同步内容覆盖。本地内容已另存为独立冲突副本，原画板保持停止保存。" });
    this.contentEl.createDiv({ cls: "infinite-board-recovery-path", text: `冲突副本：${this.conflictPath}` });
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "关闭", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    const open = actions.createEl("button", { cls: "mod-cta", text: "打开冲突副本", attr: { type: "button" } });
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
      new Notice("无法打开冲突副本，请在文件列表中按上方路径查找。", 6000);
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
    private readonly recover: () => void,
    private readonly trashUnlinked?: () => Promise<void>,
    private readonly elementCounts?: { strokes: number; images: number }
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "画板健康与附件管理" });
    this.contentEl.createDiv({ text: `画板文件：${(this.health.boardBytes / 1024 / 1024).toFixed(2)} MB` });
    if (this.elementCounts) {
      this.contentEl.createDiv({ text: `元素统计：笔迹 ${this.elementCounts.strokes} 条 · 图片 ${this.elementCounts.images} 张` });
    }
    this.contentEl.createDiv({ text: `已引用图片：${this.health.referencedImages} 张；缺失附件：${this.health.missingImages} 张；未关联附件：${this.health.unlinkedPaths.length} 张` });
    if (this.health.missingImages > 0) {
      this.contentEl.createDiv({ text: "缺失附件仍需等待 Obsidian Sync 下载完成。插件会在后台进行有界重试。" });
    }
    let confirmTrashButton: HTMLButtonElement | null = null;
    if (this.health.unlinkedPaths.length > 0) {
      this.contentEl.createDiv({ text: "未关联附件存在于当前画板的 .assets 文件夹，但画板 JSON 没有记录其位置。恢复后会按网格放到当前视口，可撤销；清理会移入系统回收站，绝不永久删除。" });
      const list = this.contentEl.createEl("ul");
      for (const path of this.health.unlinkedPaths.slice(0, 12)) list.createEl("li", { text: path.split("/").pop() ?? path });
      if (this.health.unlinkedPaths.length > 12) list.createEl("li", { text: `另有 ${this.health.unlinkedPaths.length - 12} 张……` });
    }
    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const close = actions.createEl("button", { text: "关闭", attr: { type: "button" } });
    close.addEventListener("click", () => this.close());
    if (this.health.unlinkedPaths.length > 0 && this.trashUnlinked) {
      let armed = false;
      confirmTrashButton = actions.createEl("button", { text: "移入回收站", attr: { type: "button" } });
      confirmTrashButton.addEventListener("click", () => {
        if (!armed) {
          armed = true;
          confirmTrashButton!.setText(`确认移入回收站（${this.health.unlinkedPaths.length} 张）`);
          confirmTrashButton!.addClass("mod-warning");
          return;
        }
        confirmTrashButton!.disabled = true;
        void this.trashUnlinked!().then(() => this.close()).catch(error => {
          console.error("Infinite Board: trash unlinked attachments failed", error);
          confirmTrashButton!.disabled = false;
          new Notice("移入回收站失败，附件未被修改。", 5000);
        });
      });
    }
    if (this.health.unlinkedPaths.length > 0) {
      const apply = actions.createEl("button", { cls: "mod-cta", text: `恢复 ${this.health.unlinkedPaths.length} 张图片`, attr: { type: "button" } });
      apply.addEventListener("click", () => {
        this.close();
        this.recover();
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
    this.setTitle("从完整备份恢复新画板");
    this.contentEl.createDiv({ text: "输入备份文件夹在当前仓库中的相对路径。恢复会创建新目录，原画板和备份保持不变。" });
    const form = this.contentEl.createEl("form");
    const input = form.createEl("input", { attr: { type: "text", "aria-label": "备份文件夹路径", placeholder: "Infinite Board Backups/…", required: "" } });
    const submit = form.createEl("button", { cls: "mod-cta", text: "验证并恢复", attr: { type: "submit" } });
    form.addEventListener("submit", event => {
      event.preventDefault(); submit.disabled = true;
      void this.restore(input.value.trim()).then(() => this.close()).catch(error => {
        submit.disabled = false;
        new Notice(error instanceof Error ? error.message : "备份恢复失败，原文件保持不变。", 8000);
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
    this.setPlaceholder("搜索或选择导出目标文件夹…");
    this.emptyStateText = "没有匹配的文件夹";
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
    if (folder === "") return "/（仓库根目录）";
    if (this.currentBoardFolder && folder === this.currentBoardFolder) return `${folder}（当前画板目录）`;
    if (folder === DEFAULT_EXPORT_FOLDER) return `${folder}（默认导出目录）`;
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
    private readonly currentBoardFolder = ""
  ) {
    super(app);
    this.destination = initialDestination;
    this.folderPath = normalizeExportFolderPath(initialFolder) ?? DEFAULT_EXPORT_FOLDER;
  }

  onOpen(): void {
    this.setTitle("导出当前画板");
    new Setting(this.contentEl)
      .setName("导出格式")
      .setDesc("PNG 适合发微信/插入文档，PDF 适合打印与归档。")
      .addDropdown(dropdown => dropdown
        .addOption("png", "PNG 图片（高清）")
        .addOption("pdf", "PDF 文档（单页高清）")
        .setValue(this.format)
        .onChange(value => { this.format = value as ExportFormat; }));

    new Setting(this.contentEl)
      .setName("导出范围")
      .addDropdown(dropdown => {
        dropdown.addOption("all", "整个画板内容");
        if (this.hasSelection) dropdown.addOption("selection", "仅当前选中元素");
        dropdown.setValue(this.exportScope).onChange(value => { this.exportScope = value as ExportScope; });
      });

    let folderSetting: Setting | null = null;
    new Setting(this.contentEl)
      .setName("导出位置")
      .setDesc("可保存到 Obsidian 仓库任意文件夹，或导出到本机系统目录。")
      .addDropdown(dropdown => dropdown
        .addOption("vault", "保存到 Obsidian 仓库文件夹")
        .addOption("system", Platform.isMobileApp ? "通过系统分享 / 存储到文件" : "另存到本机文件夹（弹出系统目录选择）")
        .setValue(this.destination)
        .onChange(value => {
          this.destination = value === "system" ? "system" : "vault";
          if (folderSetting) folderSetting.settingEl.hidden = this.destination !== "vault";
        }));

    folderSetting = new Setting(this.contentEl)
      .setClass("infinite-board-export-folder-setting")
      .setName("目标文件夹")
      .setDesc("留空或填 / 表示仓库根目录；输入新路径会自动创建多级文件夹。");
    folderSetting.addText(text => {
      text.setPlaceholder(DEFAULT_EXPORT_FOLDER)
        .setValue(this.folderPath || "/")
        .onChange(value => { this.folderPath = value; });
      folderSetting!.addButton(button => button
        .setButtonText("选择文件夹")
        .onClick(() => {
          new ExportFolderPickerModal(this.app, this.currentBoardFolder, (chosen) => {
            this.folderPath = chosen;
            text.setValue(chosen || "/");
          }).open();
        }));
    });
    folderSetting.settingEl.hidden = this.destination !== "vault";

    new Setting(this.contentEl)
      .setName("清晰度倍率")
      .setDesc("超大画板会自动限制在 8192px 内以保证设备稳定。")
      .addDropdown(dropdown => dropdown
        .addOption("1", "1× 标准")
        .addOption("2", "2× 高清（推荐）")
        .addOption("3", "3× 超清")
        .setValue(String(this.scale))
        .onChange(value => { this.scale = Number(value) as 1 | 2 | 3; }));

    new Setting(this.contentEl)
      .setName("包含纸张背景")
      .setDesc("关闭后 PNG 为透明背景，PDF 始终使用纯白/纸张底色。")
      .addToggle(toggle => toggle
        .setValue(this.includeBackground)
        .onChange(value => { this.includeBackground = value; }));

    const actions = this.contentEl.createDiv({ cls: "infinite-board-crop-actions" });
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", { cls: "mod-cta", text: "立即导出", attr: { type: "button" } });
    confirm.addEventListener("click", () => {
      const rawFolder = this.folderPath.trim() === "/" ? "" : this.folderPath;
      if (this.destination === "vault" && normalizeExportFolderPath(rawFolder) === null) {
        new Notice("目标文件夹路径无效，请使用仓库相对路径（不能包含 ..、: 或 \\）。", 4500);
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
        new Notice(error instanceof Error ? error.message : "导出失败，请重试。", 6000);
      });
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export function bundleStorage(app: App): BundleStorage {
  const file = (path: string): TFile => {
    const entry = app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof TFile)) throw new Error(`备份文件不可用：${path}`);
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
