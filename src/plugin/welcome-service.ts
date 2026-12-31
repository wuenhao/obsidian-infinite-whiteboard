import { App, FileView, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { resolveDocument } from "../platform/dom-guards";
import { getLocale, t } from "../i18n";
import { makeId } from "../model/board";
import { PluginSettings } from "../model/types";
import {
  FEEDBACK_EMAIL,
  isCurrentWelcomeGuideContent,
  openOrCreateWelcomeBoard,
  welcomeBoardLatestPathForLocale,
  welcomeBoardPathForLocale,
  WELCOME_FOLDER,
  WELCOME_GUIDE_VERSION
} from "../onboarding/guide-board";

export class WelcomeGuideService {
  private openingWelcome: Promise<void> | null = null;
  private creatingWelcome: Promise<{ file: TFile; created: boolean }> | null = null;
  private activeNotice: Notice | null = null;
  unloading = false;

  constructor(
    private readonly app: App,
    private readonly viewType: string,
    private readonly getSettings: () => PluginSettings,
    private readonly saveSettings: () => Promise<void>
  ) {}

  private async rememberWelcomeGuide(): Promise<void> {
    const settings = this.getSettings();
    if (this.unloading || settings.onboarding.welcomeGuideVersion >= WELCOME_GUIDE_VERSION) return;
    settings.onboarding.welcomeGuideVersion = WELCOME_GUIDE_VERSION;
    try {
      await this.saveSettings();
    } catch (error) {
      console.error("Infinite Board: welcome version could not be saved", error);
    }
  }

  private showNotice(message: string | DocumentFragment, duration: number): void {
    this.activeNotice?.hide();
    this.activeNotice = new Notice(message, duration);
  }

  dispose(): void {
    this.unloading = true;
    this.activeNotice?.hide();
    this.activeNotice = null;
  }

  async provision(isExistingUser = false): Promise<void> {
    if (this.unloading || this.getSettings().onboarding.welcomeGuideVersion >= WELCOME_GUIDE_VERSION) return;
    if (isExistingUser) {
      // B02: existing users upgrading must never trigger silent data.json writes or folder/board creation on startup.
      const doc = resolveDocument(this.app.workspace.containerEl);
      const fragment = doc ? doc.createDocumentFragment() : createFragment();
      fragment.append(t("welcome.updatedExisting"));
      const link = fragment.createEl("a", {
        text: t("welcome.openNow"),
        href: "#",
        cls: "infinite-board-notice-link"
      });
      link.addEventListener("click", (event) => {
        event.preventDefault();
        if (this.unloading) return;
        this.activeNotice?.hide();
        this.activeNotice = null;
        this.open();
      });
      fragment.append(link, t("welcome.feedbackSuffix", { email: FEEDBACK_EMAIL }));
      this.showNotice(fragment, 12000);
      return;
    }
    try {
      const { created } = await this.ensureWelcomeGuide();
      if (this.unloading) return;
      const doc = resolveDocument(this.app.workspace.containerEl);
      const fragment = doc ? doc.createDocumentFragment() : createFragment();
      fragment.append(created ? t("welcome.updatedCreated") : t("welcome.updatedExisting"));
      const link = fragment.createEl("a", {
        text: t("welcome.openNow"),
        href: "#",
        cls: "infinite-board-notice-link"
      });
      link.addEventListener("click", event => {
        event.preventDefault();
        if (this.unloading) return;
        this.activeNotice?.hide();
        this.activeNotice = null;
        this.open();
      });
      fragment.append(link, t("welcome.feedbackSuffix", { email: FEEDBACK_EMAIL }));
      this.showNotice(fragment, 12000);
    } catch (error) {
      console.error("Infinite Board: automatic welcome guide creation failed", error);
      if (!this.unloading) this.showNotice(t("welcome.autoCreateFailed"), 7000);
    }
  }

  open(): void {
    if (this.openingWelcome) return;
    this.openingWelcome = this.showWelcomeBoard().catch(error => {
      console.error("Infinite Board: welcome guide failed", error);
      if (!this.unloading) new Notice(t("welcome.openFailed"), 7000);
    }).finally(() => { this.openingWelcome = null; });
  }

  async createFresh(): Promise<void> {
    try {
      const locale = getLocale();
      const baseName = locale === "en" ? "Infinite Whiteboard Guide" : "无限白板入门";
      let targetPath = welcomeBoardLatestPathForLocale(locale);
      if (this.app.vault.getAbstractFileByPath(targetPath)) {
        const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
        targetPath = normalizePath(`${WELCOME_FOLDER}/${baseName} (v${WELCOME_GUIDE_VERSION} ${stamp}).board`);
        if (this.app.vault.getAbstractFileByPath(targetPath)) {
          targetPath = normalizePath(`${WELCOME_FOLDER}/${baseName} (v${WELCOME_GUIDE_VERSION} ${stamp} ${makeId("guide")}).board`);
        }
      }
      const { file } = await this.createWelcomeGuide(targetPath, locale);
      if (this.unloading) return;
      const workspace = this.app.workspace;
      const existing = workspace.getLeavesOfType(this.viewType).find(leaf => leaf.view instanceof FileView && leaf.view.file === file);
      if (existing) workspace.setActiveLeaf(existing, { focus: true });
      else await workspace.getLeaf("tab").openFile(file);
      new Notice(t("welcome.freshCreated", { path: file.path }), 5000);
    } catch (error) {
      console.error("Infinite Board: fresh welcome guide creation failed", error);
      new Notice(t("welcome.freshFailed"), 6000);
    }
  }

  private async resolveLatestGuidePath(locale: "zh" | "en"): Promise<string> {
    const primary = welcomeBoardPathForLocale(locale);
    const existing = this.app.vault.getAbstractFileByPath(primary);
    if (!existing) return primary;
    if (existing instanceof TFile) {
      try {
        const raw = await this.app.vault.read(existing);
        if (isCurrentWelcomeGuideContent(raw)) return primary;
      } catch {
        // Leave unreadable existing file untouched and place the latest guide alongside it.
      }
    }
    return welcomeBoardLatestPathForLocale(locale);
  }

  private ensureWelcomeGuide(): Promise<{ file: TFile; created: boolean }> {
    if (!this.creatingWelcome) {
      const locale = getLocale();
      this.creatingWelcome = this.resolveLatestGuidePath(locale).then(async targetPath => {
        const result = await this.createWelcomeGuide(targetPath, locale);
        await this.rememberWelcomeGuide();
        return result;
      }).finally(() => { this.creatingWelcome = null; });
    }
    return this.creatingWelcome;
  }

  private async createWelcomeGuide(boardPath?: string, locale: "zh" | "en" = getLocale()): Promise<{ file: TFile; created: boolean }> {
    const targetPath = boardPath ?? welcomeBoardPathForLocale(locale);
    const vault = this.app.vault;
    const checkActive = (): void => {
      if (this.unloading) throw new Error("Plugin unloaded during guide creation");
    };
    return openOrCreateWelcomeBoard<TFile>({
      findBoard: path => {
        const entry = vault.getAbstractFileByPath(path);
        if (entry && !(entry instanceof TFile)) throw new Error(`Guide path is occupied: ${path}`);
        return entry instanceof TFile ? entry : null;
      },
      ensureFolder: async path => {
        checkActive();
        const entry = vault.getAbstractFileByPath(path);
        if (entry instanceof TFolder) return;
        if (entry) throw new Error(`Guide folder path is occupied: ${path}`);
        try {
          await vault.createFolder(path);
        } catch (error) {
          if (!(vault.getAbstractFileByPath(path) instanceof TFolder)) throw error;
        }
      },
      createBoard: (path, raw) => {
        checkActive();
        return vault.create(path, raw);
      }
    }, targetPath, locale);
  }

  private async showWelcomeBoard(): Promise<void> {
    const { file } = await this.ensureWelcomeGuide();
    if (this.unloading) return;
    const workspace = this.app.workspace;
    const existing = workspace.getLeavesOfType(this.viewType).find(leaf => leaf.view instanceof FileView && leaf.view.file === file);
    if (existing) workspace.setActiveLeaf(existing, { focus: true });
    else await workspace.getLeaf("tab").openFile(file);
  }
}

export { saveEmergencyUnsavedSnapshot } from "./recovery-copy-service";
