import { Notice, Platform, Plugin, TFile, TFolder, WorkspaceLeaf, normalizePath } from "obsidian";
import { emptyBoard } from "./src/model/board";
import { DEFAULT_SETTINGS, PluginSettings } from "./src/model/types";
import { serializeBoard } from "./src/persistence/serialization";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "./src/persistence/unsaved-recovery";
import { RUNTIME_VERSION, runtimeMatchesManifest } from "./src/platform/runtime-integrity";
import { registerBoardEmbedProcessor } from "./src/plugin/board-embed";
import { registerPluginCommands } from "./src/plugin/commands";
import { mergeSettings } from "./src/plugin/settings";
import { InfiniteBoardSettingTab } from "./src/plugin/settings-tab";
import { saveEmergencyUnsavedSnapshot, WelcomeGuideService } from "./src/plugin/welcome-service";
import { BOARD_EXTENSION, InfiniteBoardView, VIEW_TYPE } from "./src/view/infinite-board-view";

export default class InfiniteBoardPlugin extends Plugin {
  settings: PluginSettings = structuredClone(DEFAULT_SETTINGS);
  readonly unsavedRecovery = new UnsavedBoardRecovery();
  private saveSettingsTimer = 0;
  private pendingSettingsSave: Promise<void> | null = null;
  private resolvePendingSettingsSave: (() => void) | null = null;
  private readonly welcomeService = new WelcomeGuideService(
    this.app,
    VIEW_TYPE,
    () => this.settings,
    () => this.saveSettings()
  );

  async onload(): Promise<void> {
    if (!runtimeMatchesManifest(this.manifest.version)) {
      new Notice(`Infinite Board 文件尚未同步完整：运行时代码 ${RUNTIME_VERSION}，清单 ${this.manifest.version}。请等待 Obsidian Sync 完成后彻底退出并重新打开 Obsidian。`, 12000);
    }
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new InfiniteBoardView(leaf, this));
    this.registerExtensions([BOARD_EXTENSION], VIEW_TYPE);
    const syncMobileFocus = (leaf: WorkspaceLeaf | null): void => {
      const active = Platform.isPhone && leaf?.view.getViewType() === VIEW_TYPE;
      document.body.classList.toggle("infinite-board-mobile-focus", active);
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", syncMobileFocus));
    this.registerEvent(this.app.workspace.on("css-change", () => this.refreshOpenViews()));
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file instanceof TFolder) {
        menu.addItem((item) => {
          item
            .setTitle("新建无限画布")
            .setIcon("pen-tool")
            .onClick(() => void this.createBoard(file.path));
        });
      } else if (file instanceof TFile) {
        menu.addItem((item) => {
          item
            .setTitle("在此文件夹新建无限画布")
            .setIcon("pen-tool")
            .onClick(() => void this.createBoard(file.parent?.path ?? ""));
        });
      }
    }));
    this.app.workspace.onLayoutReady(() => syncMobileFocus(this.app.workspace.activeLeaf));

    this.addRibbonIcon("pen-tool", "新建无限画布", () => void this.createBoard());
    registerPluginCommands(this, () => this.app.workspace.getActiveViewOfType(InfiniteBoardView));
    registerBoardEmbedProcessor(this, () => this.settings);
    this.addSettingTab(new InfiniteBoardSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => void this.provisionWelcomeGuide());
  }

  onunload(): void {
    this.welcomeService.unloading = true;
    if (this.saveSettingsTimer) {
      window.clearTimeout(this.saveSettingsTimer);
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.saveData(this.settings).finally(() => resolve?.());
    }
    if (this.unsavedRecovery.size) {
      new Notice("插件内仍有未落盘的会话恢复内容。退出或重载可能丢失，请先保存恢复副本。", 15000);
    }
    document.body.classList.remove("infinite-board-mobile-focus");
  }

  async saveUnsavedSnapshot(snapshot: UnsavedBoardSnapshot): Promise<void> {
    await saveEmergencyUnsavedSnapshot(this.app, this.unsavedRecovery, snapshot);
  }

  saveSettings(): Promise<void> {
    if (!this.pendingSettingsSave) {
      this.pendingSettingsSave = new Promise<void>((resolve) => {
        this.resolvePendingSettingsSave = resolve;
      });
    }
    if (this.saveSettingsTimer) window.clearTimeout(this.saveSettingsTimer);
    this.saveSettingsTimer = window.setTimeout(() => {
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.saveData(this.settings).finally(() => resolve?.());
    }, 350);
    return this.pendingSettingsSave;
  }

  private async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<PluginSettings> | null;
    this.settings = mergeSettings(loaded);
  }

  async createBoard(targetFolderPath?: string): Promise<void> {
    const folder = targetFolderPath === undefined
      ? "Infinite Boards"
      : (targetFolderPath ? normalizePath(targetFolderPath) : "");
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const prefix = folder ? `${folder}/` : "";
    let candidate = normalizePath(`${prefix}无限画布 ${stamp}.${BOARD_EXTENSION}`);
    let suffix = 2;
    while (this.app.vault.getAbstractFileByPath(candidate)) {
      candidate = normalizePath(`${prefix}无限画布 ${stamp} ${suffix}.${BOARD_EXTENSION}`);
      suffix += 1;
    }
    const file = await this.app.vault.create(candidate, serializeBoard(emptyBoard()));
    await this.app.workspace.getLeaf("tab").openFile(file);
  }

  refreshOpenViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof InfiniteBoardView) leaf.view.refreshPaperAppearance();
    }
  }

  private provisionWelcomeGuide(): Promise<void> {
    return this.welcomeService.provision();
  }

  openWelcomeGuide(): void {
    this.welcomeService.open();
  }

  createFreshWelcomeGuide(): Promise<void> {
    return this.welcomeService.createFresh();
  }
}
