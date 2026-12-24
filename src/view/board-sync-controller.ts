import { App, Component, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { cloneBoard, emptyBoard, makeId, parseBoardWithSourceVersion } from "../model/board";
import { normalizedBoardName } from "../model/board-file-name";
import { createBoardRevision } from "../model/revision";
import { BoardData } from "../model/types";
import { BoardSession, BoardSessionToken } from "../persistence/board-session";
import { preserveConflictCopies } from "../persistence/conflict-copies";
import { ConflictRecoveryState } from "../persistence/conflict-recovery";
import { externalBoardUpdateDecision } from "../persistence/external-update";
import { BoardSaveCoordinator } from "../persistence/save-coordinator";
import { SaveRetryPolicy } from "../persistence/save-retry";
import { serializeBoard } from "../persistence/serialization";
import { UnsavedBoardRecovery } from "../persistence/unsaved-recovery";
import { ConflictRecoveryModal, RenameBoardModal, SaveRecoveryModal } from "../ui/board-modals";
import { RapidTapSequence } from "../ui/rapid-tap-sequence";

export type SaveState = "saved" | "unsaved" | "saving" | "error" | "conflict";
export type SaveResult = "saved" | "clean" | "deferred" | "conflict" | "error" | "stale";

export interface BoardSyncHost {
  readonly app: App;
  readonly boardSession: BoardSession;
  readonly unsavedRecovery: UnsavedBoardRecovery;
  readonly recoveryOwnerId: string;
  readonly statusTaps: RapidTapSequence;
  getFile(): TFile | null;
  getData(): BoardData;
  setData(data: BoardData): void;
  isEditingAllowed(): boolean;
  isInputActive(): boolean;
  rebuildSpatialIndex(): void;
  clearSpatialIndex(): void;
  clearHistory(): void;
  commitHistory(): void;
  clearSelection(): void;
  clearStrokePathCache(): void;
  invalidateSceneCache(): void;
  releaseBoardAssets(): void;
  cancelSelection(): void;
  finishActiveInput(scheduleSave: boolean): void;
  cancelImageImports(session: BoardSessionToken): void;
  createRepairCopyFromDamaged(): Promise<void>;
  toggleDiagnostics(): void;
  traceInput(event: string, details: string): void;
  recordSaveDuration(durationMs: number): void;
  scheduleDiagnostics(): void;
  scheduleRender(): void;
  onScheduleSave(delay?: number): void;
  onSetSaveState(state: SaveState, detail?: string): void;
}

export class BoardSyncController {
  readonly saveCoordinator: BoardSaveCoordinator<TFile>;
  readonly saveRetry = new SaveRetryPolicy();
  readonly conflictRecovery = new ConflictRecoveryState();
  canSave = true;
  damagedRawContent: string | null = null;
  saveTimer = 0;
  externalCheckTimer = 0;
  visibleSaveState: SaveState = "saved";
  statusEl!: HTMLElement;
  boardTitleEl: HTMLElement | null = null;

  constructor(private readonly host: BoardSyncHost, private readonly boardExtension: string) {
    this.saveCoordinator = new BoardSaveCoordinator({
      read: (file) => this.host.app.vault.read(file),
      process: (file, update) => this.host.app.vault.process(file, update),
      backup: {
        ensureFolder: async (path) => {
          const existing = this.host.app.vault.getAbstractFileByPath(path);
          if (existing && !(existing instanceof TFolder)) throw new Error("Migration backup folder is not a directory");
          if (!existing) await this.host.app.vault.createFolder(path);
        },
        read: async (path) => {
          const backup = this.host.app.vault.getAbstractFileByPath(path);
          return backup instanceof TFile ? this.host.app.vault.read(backup) : null;
        },
        create: async (path, raw) => { await this.host.app.vault.create(path, raw); }
      }
    });
  }

  get state() { return this.saveCoordinator.state; }
  get flights() { return this.saveCoordinator.flights; }
  get sourceSchemaVersion(): number { return this.saveCoordinator.sourceSchemaVersion; }
  set sourceSchemaVersion(value: number) { this.saveCoordinator.sourceSchemaVersion = value; }
  get dirty(): boolean { return this.state.dirty; }
  get revision(): number { return this.state.revision; }
  get isSaving(): boolean { return this.state.saving; }
  get lastSavedContent(): string { return this.state.lastSavedContent; }
  get conflictDetected(): boolean { return this.state.conflictDetected; }

  async loadDataFromFile(file: TFile, session: BoardSessionToken): Promise<void> {
    let raw = "";
    try {
      raw = await this.host.app.vault.read(file);
      if (!this.host.boardSession.isCurrent(session)) return;
      const parsed = parseBoardWithSourceVersion(raw);
      this.host.setData(parsed.board);
      this.sourceSchemaVersion = parsed.sourceSchemaVersion;
      this.damagedRawContent = null;
      this.host.rebuildSpatialIndex();
      this.host.invalidateSceneCache();
      this.canSave = true;
      this.state.initialize(raw);
      this.host.onSetSaveState("saved");
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session)) return;
      console.error("Infinite Board: failed to read board", error);
      this.host.setData(emptyBoard());
      this.damagedRawContent = raw || null;
      this.host.clearSpatialIndex();
      this.host.invalidateSceneCache();
      this.canSave = false;
      this.host.onSetSaveState("error", "原文件未修改，点击查看修复选项");
      new Notice("画布数据无法读取，原文件未被覆盖。点击“保存失败”可从原文件生成安全修复副本。", 8000);
    }
  }

  setSaveState(state: SaveState, detail?: string): void {
    if (!this.statusEl) return;
    const labels: Record<SaveState, string> = {
      saved: "已保存",
      unsaved: "未保存",
      saving: "正在保存…",
      error: "保存失败",
      conflict: "检测到同步冲突"
    };
    this.visibleSaveState = state;
    this.statusEl.className = `infinite-board-save-status is-${state}`;
    this.statusEl.setText(detail ? `${labels[state]} · ${detail}` : labels[state]);
    const actionable = state === "error" || state === "conflict";
    this.statusEl.toggleClass("is-actionable", actionable);
    this.statusEl.setAttribute("aria-disabled", "false");
    this.statusEl.setAttribute("title", actionable ? "点击查看恢复选项" : labels[state]);
    this.statusEl.setAttribute("aria-label", actionable ? `${labels[state]}，点击查看恢复选项` : `${labels[state]}，1500毫秒内快速点击五次打开输入诊断`);
  }

  openSaveRecovery(): void {
    if (this.visibleSaveState === "conflict") {
      if (!this.conflictRecovery.currentPath) {
        new Notice("本地内容已另存为冲突副本，请在文件列表中查找“本地冲突”文件。", 5000);
        return;
      }
      const path = this.conflictRecovery.currentPath;
      new ConflictRecoveryModal(this.host.app, path, () => this.openConflictCopy(path)).open();
      return;
    }
    if (this.visibleSaveState !== "error") return;
    new SaveRecoveryModal(
      this.host.app,
      this.canSave && !this.conflictDetected,
      () => void this.saveNow(),
      async () => { await this.createRecoveryCopy("保存失败恢复"); },
      this.damagedRawContent ? () => this.host.createRepairCopyFromDamaged() : undefined
    ).open();
  }

  private async openConflictCopy(path: string): Promise<void> {
    const file = this.host.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(`Conflict copy is unavailable: ${path}`);
    await this.host.app.workspace.getLeaf("tab").openFile(file);
  }

  handleSaveStatusClick(): void {
    if (this.visibleSaveState === "error" || this.visibleSaveState === "conflict") {
      this.host.statusTaps.reset();
      this.openSaveRecovery();
      return;
    }
    if (this.host.statusTaps.register(performance.now())) this.host.toggleDiagnostics();
  }

  registerBoardTitleRename(containerEl: HTMLElement, uiEvents: Component): void {
    const leaf = containerEl.closest(".workspace-leaf");
    const title = leaf?.querySelector<HTMLElement>(".view-header-title") ?? null;
    if (!title || title === this.boardTitleEl) return;
    this.boardTitleEl = title;
    title.addClass("infinite-board-title-rename-target");
    title.setAttribute("role", "button");
    title.setAttribute("tabindex", "0");
    title.setAttribute("aria-label", "重命名画板");
    title.setAttribute("title", "点击重命名画板");
    const open = (): void => this.openRenameBoardModal();
    uiEvents.registerDomEvent(title, "click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open();
    });
    uiEvents.registerDomEvent(title, "keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    });
  }

  private openRenameBoardModal(): void {
    const currentFile = this.host.getFile();
    if (!currentFile) return;
    new RenameBoardModal(this.host.app, currentFile.basename, async (rawName) => {
      const name = normalizedBoardName(rawName);
      if (!name) throw new Error("请输入名称，且不要使用 / \\ : * ? \" < > | 等字符。");
      const file = this.host.getFile();
      if (!file) throw new Error("当前画板已关闭，请重新打开后再重命名。");
      const parent = file.parent?.path ?? "";
      const path = normalizePath(`${parent}/${name}.${this.boardExtension}`);
      if (path === file.path) return;
      const existing = this.host.app.vault.getAbstractFileByPath(path);
      if (existing && existing !== file) throw new Error("已有同名文件，请换一个名称。");
      await this.host.app.fileManager.renameFile(file, path);
      new Notice("画板已重命名。", 2000);
    }).open();
  }

  queueSave(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.commitHistory();
    this.markDirty();
    this.scheduleSave();
  }

  scheduleSave(delay = 1200): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.saveNow(), delay);
  }

  markDirty(invalidateScene = true): void {
    if (!this.state.markDirty(this.canSave)) return;
    if (invalidateScene) this.host.invalidateSceneCache();
    this.host.onSetSaveState("unsaved");
  }

  async saveNow(): Promise<SaveResult> {
    window.clearTimeout(this.saveTimer);
    const file = this.host.getFile();
    if (!file) return "stale";
    const session = this.host.boardSession.currentForFile(file);
    if (!session) return "stale";
    const decision = this.state.decideSave(this.canSave, this.host.isInputActive());
    if (decision === "skip") return this.conflictDetected ? "conflict" : !this.canSave ? "error" : "clean";
    if (decision === "defer-input") {
      this.host.onScheduleSave(600);
      return "deferred";
    }
    if (decision === "defer-saving") return "deferred";

    const saveStartedAt = performance.now();
    this.host.traceInput("save-start", `revision=${this.revision} elements=${this.host.getData().elements.length}`);
    this.host.onSetSaveState("saving");
    const revisionAtStart = this.revision;
    const operation = (async (): Promise<SaveResult> => {
      try {
        const result = await this.saveCoordinator.write({
          file,
          board: () => this.host.getData(),
          isCurrent: () => this.host.boardSession.isCurrent(session),
          inputActive: () => this.host.isInputActive(),
          mayCommit: () => !this.host.boardSession.isCurrent(session) || (this.canSave && !this.conflictDetected && !this.host.isInputActive()),
          createId: () => makeId("original")
        });
        if (result.kind === "stale") return "stale";
        if (result.kind !== "saved") {
          this.state.failWrite();
          if (result.kind === "conflict") await this.protectConflict("提交保存时检测到其他修改", session, result.externalContent);
          else this.host.onSetSaveState("unsaved");
          return result.kind === "conflict" ? "conflict" : "deferred";
        }
        const data = this.host.getData();
        data.updatedAt = result.savedAt;
        data.revision = result.revision;
        this.sourceSchemaVersion = data.schemaVersion;
        this.state.completeWrite(result.content, revisionAtStart);
        this.saveRetry.reset();
        if (!this.dirty) {
          const retained = this.host.unsavedRecovery.list().find((snapshot) => snapshot.key === `${this.host.recoveryOwnerId}:${session.id}`);
          if (retained) this.host.unsavedRecovery.complete(retained);
        }
        this.host.onSetSaveState(this.dirty ? "unsaved" : "saved");
        return this.dirty ? "deferred" : "saved";
      } catch (error) {
        if (!this.host.boardSession.isCurrent(session)) return "stale";
        console.error("Infinite Board: save failed", error);
        this.state.failWrite();
        this.host.onSetSaveState("error");
        if (this.saveRetry.fail()) new Notice("无限画布保存失败，内容仍保留在当前视图中。可点击保存状态重试或另存恢复副本。", 7000);
        return "error";
      } finally {
        if (this.host.boardSession.isCurrent(session)) {
          const duration = performance.now() - saveStartedAt;
          this.host.recordSaveDuration(duration);
          this.host.traceInput("save-end", `duration=${Math.round(duration)}ms dirty=${this.dirty ? 1 : 0}`);
          this.host.scheduleDiagnostics();
          if (this.state.finishSave()) this.host.onScheduleSave(this.saveRetry.delayMs);
        }
      }
    })();
    return this.flights.track(session, operation);
  }

  async onExternalModify(file: TFile): Promise<void> {
    const current = this.host.getFile();
    const session = this.host.boardSession.currentForPath(file.path);
    if (!session || !current || file.path !== current.path || this.conflictDetected) return;
    window.clearTimeout(this.externalCheckTimer);
    this.externalCheckTimer = window.setTimeout(() => void this.checkExternalModify(file, session), 120);
  }

  async checkExternalModify(file: TFile, session: BoardSessionToken): Promise<void> {
    const current = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !current || file.path !== current.path || this.conflictDetected) return;
    try {
      const raw = await this.host.app.vault.read(file);
      const afterRead = this.host.getFile();
      if (!this.host.boardSession.isCurrent(session) || !afterRead || file.path !== afterRead.path || this.conflictDetected) return;
      const decision = this.state.classifyExternal(raw);
      if (decision === "ignore") return;
      if (decision === "conflict") {
        await this.protectConflict("Obsidian Sync 更新与本地未保存内容重叠", session, raw);
        return;
      }
      const parsedExternal = parseBoardWithSourceVersion(raw);
      const external = parsedExternal.board;
      const updateDecision = externalBoardUpdateDecision(this.host.getData().revision, external.revision);
      if (updateDecision === "protect-older") {
        await this.protectConflict("检测到较旧的同步版本，当前画板未被覆盖", session, raw);
        return;
      }
      if (updateDecision === "protect-diverged") {
        await this.protectConflict("检测到并行修改的同步版本，当前画板未被覆盖", session, raw);
        return;
      }
      if (updateDecision === "protect-inconsistent") {
        await this.protectConflict("同步版本内容与版本标识不一致，当前画板未被覆盖", session, raw);
        return;
      }

      this.host.setData(external);
      this.sourceSchemaVersion = parsedExternal.sourceSchemaVersion;
      this.host.rebuildSpatialIndex();
      this.state.acceptExternal(raw);
      this.host.clearHistory();
      this.host.clearSelection();
      this.host.clearStrokePathCache();
      this.host.invalidateSceneCache();
      this.host.releaseBoardAssets();
      this.host.onSetSaveState("saved", "已载入同步更新");
      this.host.scheduleRender();
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session)) return;
      console.error("Infinite Board: external update failed", error);
      this.host.onSetSaveState("error", "无法读取同步更新");
    }
  }

  async protectConflict(reason: string, session: BoardSessionToken, externalContent?: string): Promise<void> {
    const file = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !file || this.conflictDetected) return;
    this.host.cancelSelection();
    this.host.finishActiveInput(false);
    this.host.cancelImageImports(session);
    this.state.detectConflict();
    this.canSave = false;
    window.clearTimeout(this.saveTimer);
    const parent = file.parent?.path ?? "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const conflictPath = normalizePath(`${parent}/${file.basename} (本地冲突 ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const externalPath = normalizePath(`${parent}/${file.basename} (同步版本 ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const copies = await preserveConflictCopies({
      board: this.host.getData(),
      localPath: conflictPath,
      externalPath,
      externalContent,
      create: async (path, raw) => { await this.host.app.vault.create(path, raw); }
    });
    if (!this.host.boardSession.isCurrent(session)) return;
    if (copies.localPath) this.conflictRecovery.record(copies.localPath);
    else this.conflictRecovery.clear();
    if (copies.failures.length === 0) {
      this.host.onSetSaveState("conflict", "本地内容已另存");
      new Notice(`${reason}。本地内容已保存为：${conflictPath}`, 9000);
    } else {
      console.error("Infinite Board: conflict backup failed", copies.failures);
      this.host.onSetSaveState("error", copies.localPath ? "本地已另存，外部副本创建失败" : "冲突副本创建失败");
      new Notice(
        copies.localPath
          ? `本地内容已保存在 ${conflictPath}，但同步版本副本创建失败。原画板已停止保存，请检查存储。`
          : "检测到同步冲突，但冲突副本创建失败。请勿关闭当前画布。",
        9000
      );
    }
  }

  async createRecoveryCopy(label: string): Promise<string> {
    const file = this.host.getFile();
    if (!file) throw new Error("当前画板已关闭，无法创建恢复副本。");
    const parent = file.parent?.path ?? "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    let path = normalizePath(`${parent}/${file.basename} (${label} ${stamp}).${this.boardExtension}`);
    if (this.host.app.vault.getAbstractFileByPath(path)) {
      path = normalizePath(`${parent}/${file.basename} (${label} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    }
    const snapshot = cloneBoard(this.host.getData());
    const session = this.host.boardSession.currentForFile(file);
    const retained = session ? this.host.unsavedRecovery.list().find((entry) => entry.key === `${this.host.recoveryOwnerId}:${session.id}`) : undefined;
    snapshot.revision = createBoardRevision();
    const raw = serializeBoard(snapshot);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("Recovery copy verification failed");
    if (retained) this.host.unsavedRecovery.complete(retained);
    new Notice(`恢复副本已保存为：${path}`, 7000);
    return path;
  }

  clearTimers(): void {
    window.clearTimeout(this.saveTimer);
    window.clearTimeout(this.externalCheckTimer);
    this.saveTimer = 0;
    this.externalCheckTimer = 0;
  }

  resetSession(): void {
    this.clearTimers();
    this.boardTitleEl = null;
    this.damagedRawContent = null;
    this.canSave = false;
    this.state.initialize("");
    this.saveRetry.reset();
  }
}
