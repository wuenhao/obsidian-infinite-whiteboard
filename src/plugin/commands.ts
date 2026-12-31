import { Notice, Plugin, TFolder } from "obsidian";
import { t } from "../i18n";
import { makeId } from "../model/board";
import { PluginSettings } from "../model/types";
import { restoreBoardBundle } from "../persistence/board-bundle";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoverySnapshotV1 } from "../persistence/recovery-types";
import { SaveRecoveredSnapshotResult } from "./recovery-copy-service";
import { UnsavedBoardRecovery, UnsavedBoardSnapshot } from "../persistence/unsaved-recovery";
import { nextPaperPattern, paperPatternLabel } from "../rendering/paper-background";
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
  readonly recoveryCoordinator?: BoardRecoveryCoordinator;
  saveSettings(): Promise<void>;
  refreshOpenViews(): void;
  createBoard(): Promise<void>;
  openWelcomeGuide(): void;
  openRecoveryModal?(): void;
  copyDiagnosticReport?(options?: { openIssue?: boolean }): Promise<void>;
  saveUnsavedSnapshot(snapshot: UnsavedBoardSnapshot): Promise<{ unappliedDraft: { text: string } | null } | void>;
  savePersistedRecoverySnapshot?(snapshot: RecoverySnapshotV1): Promise<SaveRecoveredSnapshotResult>;
}

export function registerPluginCommands(
  plugin: CommandPluginHost,
  getActiveView: () => BoardCommandView | null
): void {
  plugin.addCommand({
    id: "create-board",
    name: t("command.createBoard"),
    callback: () => void plugin.createBoard()
  });
  plugin.addCommand({
    id: "open-welcome-guide",
    name: t("command.openWelcome"),
    callback: () => plugin.openWelcomeGuide()
  });
  plugin.addCommand({
    id: "recover-unlinked-board-images",
    name: t("command.recoverImages"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.inspectAndRecoverImages();
      return true;
    }
  });
  plugin.addCommand({
    id: "backup-active-board",
    name: t("command.backupBoard"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) void view.createCompleteBackup();
      return true;
    }
  });
  plugin.addCommand({
    id: "restore-board-backup",
    name: t("command.restoreBackup"),
    callback: () => new RestoreBundleModal(plugin.app, async (folder) => {
      const root = "Infinite Board Restores";
      const entry = plugin.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof TFolder)) throw new Error(t("modal.restoreRootOccupied"));
      if (!entry) await plugin.app.vault.createFolder(root);
      const path = await restoreBoardBundle(bundleStorage(plugin.app), folder, `${root}/${makeId("restored")}`);
      new Notice(t("modal.restoreDone", { path }), 8000);
    }).open()
  });
  plugin.addCommand({
    id: "recover-unsaved-session",
    name: t("command.recoverUnsaved"),
    callback: () => {
      if (plugin.openRecoveryModal) {
        plugin.openRecoveryModal();
        return;
      }
      new UnsavedRecoveryModal(
        plugin.app,
        plugin.unsavedRecovery,
        (snapshot) => plugin.saveUnsavedSnapshot(snapshot),
        plugin.recoveryCoordinator,
        plugin.savePersistedRecoverySnapshot
          ? (snapshot) => plugin.savePersistedRecoverySnapshot!(snapshot)
          : undefined
      ).open();
    }
  });
  plugin.addCommand({
    id: "export-active-board",
    name: t("command.exportBoard"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openExportModal();
      return true;
    }
  });
  plugin.addCommand({
    id: "cycle-paper-pattern",
    name: t("command.cyclePaper"),
    callback: () => {
      const next = nextPaperPattern(plugin.settings.paper.pattern);
      plugin.settings.paper.pattern = next;
      void plugin.saveSettings();
      plugin.refreshOpenViews();
      new Notice(t("paper.cycledNotice", { label: paperPatternLabel(next) }), 2200);
    }
  });
  plugin.addCommand({
    id: "insert-text-box",
    name: t("command.insertText"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertTextBox();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-sticky-note",
    name: t("command.insertSticky"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertStickyNote();
      return true;
    }
  });
  plugin.addCommand({
    id: "insert-note-card",
    name: t("command.insertNote"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.openNotePicker();
      return true;
    }
  });
  plugin.addCommand({
    id: "copy-diagnostic-report",
    name: t("command.copyDiagnostics"),
    callback: () => { void plugin.copyDiagnosticReport?.(); }
  });
  plugin.addCommand({
    id: "insert-arrow-shape",
    name: t("command.insertShape"),
    checkCallback: (checking) => {
      const view = getActiveView();
      if (!view) return false;
      if (!checking) view.insertShape("arrow");
      return true;
    }
  });
}
