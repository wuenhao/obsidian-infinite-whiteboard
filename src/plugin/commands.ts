import { Notice, Plugin, TFolder } from "obsidian";
import { makeId } from "../model/board";
import { PluginSettings } from "../model/types";
import { restoreBoardBundle } from "../persistence/board-bundle";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";
import { nextPaperPattern, PAPER_PATTERNS } from "../rendering/paper-background";
import { bundleStorage, RestoreBundleModal } from "../ui/board-modals";
import { UnsavedRecoveryModal } from "../ui/unsaved-recovery-modal";

export interface BoardCommandView {
  inspectAndRecoverImages(): Promise<void>;
  createCompleteBackup(): Promise<void>;
  openExportModal(): void;
  insertTextBox(): void;
  insertStickyNote(): void;
  openNotePicker(): void;
  insertShape(kind: "rectangle" | "ellipse" | "diamond" | "line" | "arrow"): void;
}

export interface CommandPluginHost extends Plugin {
  settings: PluginSettings;
  readonly unsavedRecovery: UnsavedBoardRecovery;
  saveSettings(): Promise<void>;
  refreshOpenViews(): void;
  createBoard(): Promise<void>;
  openWelcomeGuide(): void;
  saveUnsavedSnapshot(snapshot: UnsavedBoardSnapshot): Promise<void>;
}

export function registerPluginCommands(
  plugin: CommandPluginHost,
  getActiveView: () => BoardCommandView | null
): void {
  plugin.addCommand({
    id: "create-board",
    name: "新建无限画布",
    callback: () => void plugin.createBoard()
  });
  plugin.addCommand({
    id: "open-welcome-guide",
    name: "打开无限白板入门",
    callback: () => plugin.openWelcomeGuide()
  });
  plugin.addCommand({
    id: "recover-unlinked-board-images",
    name: "检查并恢复当前画板图片",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.inspectAndRecoverImages();
      return true;
    }
  });
  plugin.addCommand({
    id: "backup-active-board",
    name: "完整备份当前画板（含图片附件）",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.createCompleteBackup();
      return true;
    }
  });
  plugin.addCommand({
    id: "restore-board-backup",
    name: "从完整备份恢复新画板",
    callback: () => new RestoreBundleModal(plugin.app, async (folder) => {
      const root = "Infinite Board Restores";
      const entry = plugin.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof TFolder)) throw new Error("恢复目录被同名文件占用。");
      if (!entry) await plugin.app.vault.createFolder(root);
      const path = await restoreBoardBundle(bundleStorage(plugin.app), folder, `${root}/${makeId("restored")}`);
      new Notice(`已恢复到新画板：${path}`, 8000);
    }).open()
  });
  plugin.addCommand({
    id: "recover-unsaved-session",
    name: "恢复本次会话未保存画板",
    callback: () => new UnsavedRecoveryModal(
      plugin.app,
      plugin.unsavedRecovery,
      (snapshot) => plugin.saveUnsavedSnapshot(snapshot)
    ).open()
  });
  plugin.addCommand({
    id: "export-active-board",
    name: "导出当前画板（PNG / PDF）",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openExportModal();
      return true;
    }
  });
  plugin.addCommand({
    id: "cycle-paper-pattern",
    name: "切换画布纸张背景",
    callback: () => {
      const next = nextPaperPattern(plugin.settings.paper.pattern);
      plugin.settings.paper.pattern = next;
      void plugin.saveSettings();
      plugin.refreshOpenViews();
      new Notice(`已切换纸张背景：${PAPER_PATTERNS[next]}`, 2200);
    }
  });
  plugin.addCommand({
    id: "insert-text-box",
    name: "插入文字框",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertTextBox();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-sticky-note",
    name: "插入便利贴",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertStickyNote();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-note-card",
    name: "插入 Obsidian 笔记卡片",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openNotePicker();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-arrow-shape",
    name: "插入箭头",
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertShape("arrow");
      return true;
    }
  });
}
