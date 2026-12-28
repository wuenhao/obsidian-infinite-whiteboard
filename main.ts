import * as obsidian from "obsidian";
import { Notice, Platform, Plugin, TFile, TFolder, normalizePath } from "obsidian";
import { InFlightAssetRegistry } from "./src/assets/in-flight-asset-registry";
import { setActiveLanguage, setHostLocaleReader, t } from "./src/i18n";
import { emptyBoard } from "./src/model/board";
import { deepClone } from "./src/model/clone";
import { DEFAULT_SETTINGS, LanguageSetting, PluginSettings } from "./src/model/types";
import { BoardRecoveryCoordinator } from "./src/persistence/recovery-coordinator";
import { RecoverySnapshotV1 } from "./src/persistence/recovery-types";
import { serializeBoard } from "./src/persistence/serialization";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "./src/persistence/unsaved-recovery";
import { RUNTIME_VERSION, runtimeMatchesManifest } from "./src/platform/runtime-integrity";
import { registerBoardEmbedProcessor } from "./src/plugin/board-embed";
import { registerPluginCommands } from "./src/plugin/commands";
import { saveEmergencyUnsavedSnapshot, SaveRecoveredSnapshotResult, saveRecoveredSnapshotCopy } from "./src/plugin/recovery-copy-service";
import { mergeSettings } from "./src/plugin/settings";
import { InfiniteBoardSettingTab } from "./src/plugin/settings-tab";
import { WelcomeGuideService } from "./src/plugin/welcome-service";
import { UnsavedRecoveryModal } from "./src/ui/unsaved-recovery-modal";
import { BOARD_EXTENSION, InfiniteBoardView, VIEW_TYPE } from "./src/view/infinite-board-view";

export default class InfiniteBoardPlugin extends Plugin {
  settings: PluginSettings = deepClone(DEFAULT_SETTINGS);
  readonly unsavedRecovery = new UnsavedBoardRecovery();
  readonly recoveryCoordinator = new BoardRecoveryCoordinator(this.unsavedRecovery);
  readonly inFlightAssets = new InFlightAssetRegistry();
  private saveSettingsTimer = 0;
  private ribbonIconEl: HTMLElement | null = null;
  private hadPersistedSettings = false;
  private startupRecoveryNotice: Notice | null = null;
  private readonly activeRecoveryModals = new Set<UnsavedRecoveryModal>();
  private pendingSettingsSave: Promise<void> | null = null;
  private resolvePendingSettingsSave: (() => void) | null = null;
  private rejectPendingSettingsSave: ((error: unknown) => void) | null = null;
  private settingsWriteChain: Promise<void> = Promise.resolve();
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
    this.ribbonIconEl = this.addRibbonIcon("pen-tool", t("app.ribbonNewBoard"), () => void this.createBoard());
    registerPluginCommands(this, () => this.app.workspace.getActiveViewOfType(InfiniteBoardView));
    registerBoardEmbedProcessor(this, () => this.settings);
    this.addSettingTab(new InfiniteBoardSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => {
      void this.provisionWelcomeGuide();
      void this.initCrashRecovery();
    });
  }

  openRecoveryModal(): void {
    if (this.welcomeService.unloading) return;
    const modal = new UnsavedRecoveryModal(
      this.app,
      this.unsavedRecovery,
      (snapshot) => this.saveUnsavedSnapshot(snapshot),
      this.recoveryCoordinator,
      (snapshot) => this.savePersistedRecoverySnapshot(snapshot)
    );
    const origOnClose = modal.onClose.bind(modal);
    modal.onClose = () => {
      this.activeRecoveryModals.delete(modal);
      origOnClose();
    };
    this.activeRecoveryModals.add(modal);
    modal.open();
  }

  private async initCrashRecovery(): Promise<void> {
    await this.recoveryCoordinator.init(this.app, this.manifest.id, Boolean(Platform.isMobile));
    if (!this.welcomeService.unloading) await this.scanStartupRecovery();
  }

  private async scanStartupRecovery(): Promise<void> {
    const { unresolved, readFailed } = await this.recoveryCoordinator.scanUnresolvedOnStartup(this.app);
    if ((!unresolved.length && !readFailed) || this.welcomeService.unloading) return;
    this.startupRecoveryNotice?.hide();
    const frag = document.createDocumentFragment();
    if (readFailed) {
      frag.createSpan({ text: `${t("modal.recoveryReadError")} ` });
      const retry = frag.createEl("button", { text: t("modal.recoveryRetry"), attr: { type: "button" } });
      retry.addEventListener("click", () => {
        if (this.welcomeService.unloading || retry.disabled) return;
        retry.disabled = true;
        notice.hide();
        this.startupRecoveryNotice = null;
        void this.scanStartupRecovery();
      });
    }
    if (unresolved.length) frag.createSpan({ text: `${t("modal.recoveryFoundNotice", { count: unresolved.length })} ` });
    const btn = frag.createEl("button", { text: t("modal.recoveryViewBtn"), attr: { type: "button" } });
    const notice = new Notice(frag, 0);
    this.startupRecoveryNotice = notice;
    btn.addEventListener("click", () => {
      if (this.startupRecoveryNotice === notice) this.startupRecoveryNotice = null;
      notice.hide();
      if (this.welcomeService.unloading) return;
      this.openRecoveryModal();
    });
  }

  onunload(): void {
    this.welcomeService.dispose();
    this.startupRecoveryNotice?.hide();
    this.startupRecoveryNotice = null;
    for (const modal of [...this.activeRecoveryModals]) {
      this.activeRecoveryModals.delete(modal);
      modal.close();
    }
    this.recoveryCoordinator.dispose();
    if (this.saveSettingsTimer) {
      window.clearTimeout(this.saveSettingsTimer);
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      const reject = this.rejectPendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.rejectPendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.enqueueSettingsWrite().then(
        () => resolve?.(),
        (error) => {
          console.error("Infinite Board: settings save failed on unload", error);
          reject?.(error);
        }
      );
    }
    if (this.unsavedRecovery.size) {
      new Notice(t("app.unloadUnsaved"), 15000);
    }
  }

  async saveUnsavedSnapshot(
    snapshot: UnsavedBoardSnapshot
  ): Promise<{ unappliedDraft: { text: string } | null; promotedSnapshot: UnsavedBoardSnapshot | null }> {
    const result = await saveEmergencyUnsavedSnapshot(
      this.app,
      this.unsavedRecovery,
      snapshot,
      this.recoveryCoordinator
    );
    return { unappliedDraft: result.unappliedDraft, promotedSnapshot: result.promotedSnapshot };
  }

  savePersistedRecoverySnapshot(snapshot: RecoverySnapshotV1): Promise<SaveRecoveredSnapshotResult> {
    return saveRecoveredSnapshotCopy(this.app, this.recoveryCoordinator, snapshot);
  }

  private enqueueSettingsWrite(): Promise<void> {
    const snapshot = deepClone(this.settings);
    const next = this.settingsWriteChain.catch(() => undefined).then(() => this.saveData(snapshot));
    this.settingsWriteChain = next;
    return next;
  }

  saveSettings(): Promise<void> {
    if (!this.pendingSettingsSave) {
      this.pendingSettingsSave = new Promise<void>((resolve, reject) => {
        this.resolvePendingSettingsSave = resolve;
        this.rejectPendingSettingsSave = reject;
      });
    }
    if (this.saveSettingsTimer) window.clearTimeout(this.saveSettingsTimer);
    this.saveSettingsTimer = window.setTimeout(() => {
      this.saveSettingsTimer = 0;
      const resolve = this.resolvePendingSettingsSave;
      const reject = this.rejectPendingSettingsSave;
      this.resolvePendingSettingsSave = null;
      this.rejectPendingSettingsSave = null;
      this.pendingSettingsSave = null;
      void this.enqueueSettingsWrite().then(() => resolve?.(), (error) => reject?.(error));
    }, 350);
    return this.pendingSettingsSave;
  }

  private async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<PluginSettings> | null;
    this.hadPersistedSettings = loaded !== null && typeof loaded === "object";
    this.settings = mergeSettings(loaded);
    setActiveLanguage(this.settings.language);
  }

  async setLanguage(language: LanguageSetting): Promise<void> {
    this.settings.language = language;
    setActiveLanguage(language);
    this.ribbonIconEl?.setAttribute("aria-label", t("app.ribbonNewBoard"));
    if (this.ribbonIconEl?.hasAttribute("title")) {
      this.ribbonIconEl.setAttribute("title", t("app.ribbonNewBoard"));
    }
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
    return this.welcomeService.provision(this.hadPersistedSettings);
  }

  openWelcomeGuide(): void {
    this.welcomeService.open();
  }

  createFreshWelcomeGuide(): Promise<void> {
    return this.welcomeService.createFresh();
  }
}
