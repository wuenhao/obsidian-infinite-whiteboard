import { App, FileView, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { makeId, parseBoard } from "../model/board";
import { createBoardRevision } from "../model/revision";
import { PluginSettings } from "../model/types";
import { serializeBoard } from "../persistence/serialization";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";
import {
  FEEDBACK_EMAIL,
  openOrCreateWelcomeBoard,
  sameWelcomeAsset,
  WELCOME_BOARD_PATH,
  WELCOME_BOARD_V2_PATH,
  WELCOME_GUIDE_VERSION
} from "../onboarding/guide-board";

export class WelcomeGuideService {
  private openingWelcome: Promise<void> | null = null;
  private creatingWelcome: Promise<{ file: TFile; created: boolean }> | null = null;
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

  async provision(): Promise<void> {
    if (this.unloading || this.getSettings().onboarding.welcomeGuideVersion >= WELCOME_GUIDE_VERSION) return;
    try {
      const { created } = await this.ensureWelcomeGuide();
      if (this.unloading) return;
      const fragment = document.createDocumentFragment();
      fragment.append(
        created
          ? "无限白板已更新！已为你准备手写功能介绍画板。"
          : "无限白板已更新！可打开手写功能介绍了解新功能。"
      );
      const link = document.createElement("a");
      link.textContent = " 立即打开 ";
      link.href = "#";
      link.className = "infinite-board-notice-link";
      link.addEventListener("click", event => {
        event.preventDefault();
        if (created) this.open();
        else void this.createFresh();
      });
      fragment.append(link, `（反馈：${FEEDBACK_EMAIL}）`);
      new Notice(fragment, 12000);
    } catch (error) {
      console.error("Infinite Board: automatic welcome guide creation failed", error);
      if (!this.unloading) new Notice("无法自动创建无限白板入门，请检查仓库空间或同名路径后重试。", 7000);
    }
  }

  open(): void {
    if (this.openingWelcome) return;
    this.openingWelcome = this.showWelcomeBoard().catch(error => {
      console.error("Infinite Board: welcome guide failed", error);
      if (!this.unloading) new Notice("无法打开无限白板入门，请检查仓库空间或同名文件后重试。", 7000);
    }).finally(() => { this.openingWelcome = null; });
  }

  async createFresh(): Promise<void> {
    try {
      const { file } = await this.createWelcomeGuide(WELCOME_BOARD_V2_PATH);
      if (this.unloading) return;
      const workspace = this.app.workspace;
      const existing = workspace.getLeavesOfType(this.viewType).find(leaf => leaf.view instanceof FileView && leaf.view.file === file);
      if (existing) await workspace.revealLeaf(existing);
      else await workspace.getLeaf("tab").openFile(file);
      new Notice(`已打开新版手写介绍：${file.path}`, 5000);
    } catch (error) {
      console.error("Infinite Board: fresh welcome guide creation failed", error);
      new Notice("无法创建新版入门画板，请检查同名文件或存储空间。", 6000);
    }
  }

  private ensureWelcomeGuide(): Promise<{ file: TFile; created: boolean }> {
    if (!this.creatingWelcome) {
      this.creatingWelcome = this.createWelcomeGuide(WELCOME_BOARD_PATH).then(async result => {
        await this.rememberWelcomeGuide();
        return result;
      }).finally(() => { this.creatingWelcome = null; });
    }
    return this.creatingWelcome;
  }

  private async createWelcomeGuide(boardPath = WELCOME_BOARD_PATH): Promise<{ file: TFile; created: boolean }> {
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
      ensureAsset: async (path, bytes) => {
        checkActive();
        if (!vault.getAbstractFileByPath(path)) {
          try {
            await vault.createBinary(path, bytes);
            return;
          } catch (error) {
            if (!vault.getAbstractFileByPath(path)) throw error;
          }
        }
        const entry = vault.getAbstractFileByPath(path);
        if (!(entry instanceof TFile) || entry.stat.size !== bytes.byteLength || !sameWelcomeAsset(await vault.readBinary(entry), bytes)) {
          throw new Error(`Guide asset path is occupied: ${path}`);
        }
      },
      createBoard: (path, raw) => {
        checkActive();
        return vault.create(path, raw);
      }
    }, boardPath);
  }

  private async showWelcomeBoard(): Promise<void> {
    const { file } = await this.ensureWelcomeGuide();
    if (this.unloading) return;
    const workspace = this.app.workspace;
    const existing = workspace.getLeavesOfType(this.viewType).find(leaf => leaf.view instanceof FileView && leaf.view.file === file);
    if (existing) await workspace.revealLeaf(existing);
    else await workspace.getLeaf("tab").openFile(file);
  }
}

export async function saveEmergencyUnsavedSnapshot(
  app: App,
  recovery: UnsavedBoardRecovery,
  snapshot: UnsavedBoardSnapshot
): Promise<void> {
  const slash = snapshot.sourcePath.lastIndexOf("/");
  const basename = snapshot.sourcePath.slice(slash + 1).replace(/\.board$/i, "");
  const root = "Infinite Board Recoveries";
  const existing = app.vault.getAbstractFileByPath(root);
  if (existing && !(existing instanceof TFolder)) throw new Error("Recovery root is not a directory");
  if (!existing) await app.vault.createFolder(root);
  const path = normalizePath(`${root}/${basename} (会话恢复 ${makeId("copy")}).board`);
  const board = parseBoard(snapshot.raw);
  board.revision = createBoardRevision();
  const raw = serializeBoard(board);
  const file = await app.vault.create(path, raw);
  if (await app.vault.read(file) !== raw) throw new Error("Emergency recovery verification failed");
  recovery.complete(snapshot);
  new Notice(`会话内容已另存并验证：${path}`, 8000);
}
