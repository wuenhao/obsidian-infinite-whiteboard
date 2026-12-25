import * as obsidian from "obsidian";
import { Notice, Platform, Plugin, TFile, TFolder, WorkspaceLeaf, normalizePath } from "obsidian";
import { setActiveLanguage, setHostLocaleReader, t } from "./src/i18n";
import { emptyBoard } from "./src/model/board";
import { DEFAULT_SETTINGS, LanguageSetting, PluginSettings } from "./src/model/types";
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
    setHostLocaleReader(() => (obsidian as { getLanguage?: () => string }).getLanguage?.());
    await this.loadSettings();
    if (!runtimeMatchesManifest(this.manifest.version)) {
      new Notice(t("app.syncIncomplete", { runtime: RUNTIME_VERSION, manifest: this.manifest.version }), 12000);
    }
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
            .setTitle(t("app.menuNewBoard"))
            .setIcon("pen-tool")
            .onClick(() => void this.createBoard(file.path));
        });
      } else if (file instanceof TFile) {
        menu.addItem((item) => {
          item
            .setTitle(t("app.menuNewBoardHere"))
            .setIcon("pen-tool")
            .onClick(() => void this.createBoard(file.parent?.path ?? ""));
        });
      }
    }));
    this.app.workspace.onLayoutReady(() => syncMobileFocus(this.app.workspace.activeLeaf));

    this.addRibbonIcon("pen-tool", t("app.ribbonNewBoard"), () => void this.createBoard());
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
      new Notice(t("app.unloadUnsaved"), 15000);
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
    setActiveLanguage(this.settings.language);
  }

  async setLanguage(language: LanguageSetting): Promise<void> {
    this.settings.language = language;
    setActiveLanguage(language);
    this.refreshOpenViewsLanguage();
    await this.saveSettings();
  }

  refreshOpenViewsLanguage(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof InfiniteBoardView) leaf.view.refreshLanguage();
    }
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
    const baseName = t("common.newBoardName");
    let candidate = normalizePath(`${prefix}${baseName} ${stamp}.${BOARD_EXTENSION}`);
    let suffix = 2;
    while (this.app.vault.getAbstractFileByPath(candidate)) {
      candidate = normalizePath(`${prefix}${baseName} ${stamp} ${suffix}.${BOARD_EXTENSION}`);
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
