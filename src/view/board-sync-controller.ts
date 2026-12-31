import { App, Component, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { t } from "../i18n";
import { cloneBoard, emptyBoard, makeId, parseBoardWithSourceVersion } from "../model/board";
import { normalizedBoardName } from "../model/board-file-name";
import { createBoardRevision } from "../model/revision";
import { BoardData } from "../model/types";
import { BoardSession, BoardSessionToken } from "../persistence/board-session";
import { preserveConflictCopies } from "../persistence/conflict-copies";
import { ConflictRecoveryState } from "../persistence/conflict-recovery";
import { externalBoardUpdateDecision } from "../persistence/external-update";
import { classifyDiagnosticError } from "../platform/plugin-diagnostics-log";
import { isProtectedBackupBoardPath, restoreCopyParentFolder } from "../persistence/migration-backup";
import { utf8ByteLength } from "../persistence/recovery-validation";
import { BoardSaveCoordinator } from "../persistence/save-coordinator";
import { SaveRetryPolicy } from "../persistence/save-retry";
import { BoardRecoveryCoordinator } from "../persistence/recovery-coordinator";
import { RecoveryTextDraftV1 } from "../persistence/recovery-types";
import { extractSnapshotAssetPaths } from "../persistence/recovery-validation";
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
  readonly recoveryCoordinator?: BoardRecoveryCoordinator;
  readonly recoveryOwnerId: string;
  readonly statusTaps: RapidTapSequence;
  getFile(): TFile | null;
  getData(): BoardData;
  setData(data: BoardData): void;
  isEditingAllowed(): boolean;
  isInputActive(): boolean;
  isInputOrPreviewActive?(): boolean;
  onDeferRecoveryCaptureAfterInput?(): void;
  onSaveCompleted?(savedRevision: number, meta?: { bytes: number; durationMs: number; generation: number; reason: string }): void;
  onSaveError?(error: unknown): void;
  onLoadError?(error: unknown): void;
  onRecoveryCopyCreated?(kind: string): void;
  onConflictDetected?(reasonCode: string): void;
  copyDiagnostics?(): void;
  getWriteReason?(): string;
  onExternalModifyEvent?(kind: "ignored" | "reloaded" | "error", detail?: string): void;
  hasPendingTextDraft?(): boolean;
  getPendingDraftForRecovery?(): RecoveryTextDraftV1 | undefined;
  getCommittedDraftRevision?(): number;
  capturePendingTextDraft?(): void;
  flushPendingTextDraft?(): void;
  cancelPendingTextDraft?(): void;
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
  loadFailed = false;
  transientReadError = false;
  protectedBackupPath: string | null = null;
  damagedRawContent: string | null = null;
  saveTimer = 0;
  externalCheckTimer = 0;
  private externalCheckCount = 0;
  private externalReadId = 0;
  private lastSuccessfulReadId = 0;
  private savedSessionRevisions = new Map<number, number>();
  visibleSaveState: SaveState = "saved";
  statusEl!: HTMLElement;
  boardTitleEl: HTMLElement | null = null;

  constructor(private readonly host: BoardSyncHost, private readonly boardExtension: string) {
    const hasFileAt = (path: string): boolean => this.host.app.vault.getAbstractFileByPath(path) instanceof TFile;
    this.saveCoordinator = new BoardSaveCoordinator({
      read: (file) => this.host.app.vault.read(file),
      readBinary: typeof this.host.app.vault.readBinary === "function"
        ? (file) => this.host.app.vault.readBinary(file)
        : undefined,
      process: (file, update) => this.host.app.vault.process(file, update),
      hasSiblingManifest: hasFileAt,
      requireBinaryBackup: true,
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
        create: async (path, raw) => { await this.host.app.vault.create(path, raw); },
        readBinary: typeof this.host.app.vault.readBinary === "function"
          ? async (path) => {
            const backup = this.host.app.vault.getAbstractFileByPath(path);
            return backup instanceof TFile ? this.host.app.vault.readBinary(backup) : null;
          }
          : undefined,
        createBinary: typeof this.host.app.vault.createBinary === "function"
          ? async (path, rawBytes) => { await this.host.app.vault.createBinary(path, rawBytes); }
          : undefined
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
  get hasPendingExternalCheck(): boolean { return this.externalCheckTimer !== 0 || this.externalCheckCount > 0; }

  async loadDataFromFile(file: TFile, session: BoardSessionToken): Promise<void> {
    const isBackup = isProtectedBackupBoardPath(
      file.path,
      (manifestPath) => this.host.app.vault.getAbstractFileByPath(manifestPath) instanceof TFile
    );
    this.protectedBackupPath = isBackup ? file.path : null;
    let raw = "";
    try {
      raw = await this.host.app.vault.read(file);
      if (!this.host.boardSession.isCurrent(session)) return;
      const parsed = parseBoardWithSourceVersion(raw);
      this.host.setData(parsed.board);
      this.sourceSchemaVersion = parsed.sourceSchemaVersion;
      this.loadFailed = false;
      this.transientReadError = false;
      this.damagedRawContent = null;
      this.host.rebuildSpatialIndex();
      this.host.invalidateSceneCache();
      this.state.initialize(raw);
      if (isBackup) {
        this.canSave = false;
        this.host.onSetSaveState("error", t("save.backupReadOnlyDetail"));
        new Notice(t("save.backupReadOnlyNotice"), 7000);
      } else {
        this.canSave = true;
        this.host.onSetSaveState("saved");
      }
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session)) return;
      console.error("Infinite Board: failed to read board", error);
      this.host.onLoadError?.(error);
      this.host.setData(emptyBoard());
      this.loadFailed = true;
      this.damagedRawContent = raw || null;
      this.host.clearSpatialIndex();
      this.host.invalidateSceneCache();
      this.canSave = false;
      this.host.onSetSaveState("error", t("save.readFailedDetail"));
      new Notice(t("save.readFailedNotice"), 8000);
    }
  }

  setSaveState(state: SaveState, detail?: string): void {
    if (!this.statusEl) return;
    const labels: Record<SaveState, string> = {
      saved: t("save.saved"),
      unsaved: t("save.unsaved"),
      saving: t("save.saving"),
      error: t("save.error"),
      conflict: t("save.conflict")
    };
    this.visibleSaveState = state;
    this.statusEl.className = `infinite-board-save-status is-${state}`;
    this.statusEl.setText(detail ? `${labels[state]} · ${detail}` : labels[state]);
    const actionable = state === "error" || state === "conflict";
    this.statusEl.toggleClass("is-actionable", actionable);
    this.statusEl.setAttribute("aria-disabled", "false");
    this.statusEl.setAttribute("title", actionable ? t("save.actionableTitle") : labels[state]);
    this.statusEl.setAttribute("aria-label", actionable ? t("save.actionableAria", { state: labels[state] }) : t("save.idleAria", { state: labels[state] }));
  }

  openSaveRecovery(): void {
    if (this.visibleSaveState === "conflict") {
      if (!this.conflictRecovery.currentPath) {
        new Notice(t("save.conflictFindManual"), 5000);
        return;
      }
      const path = this.conflictRecovery.currentPath;
      const copyDiag = this.host.copyDiagnostics ? () => this.host.copyDiagnostics?.() : undefined;
      new ConflictRecoveryModal(this.host.app, path, () => this.openConflictCopy(path), copyDiag).open();
      return;
    }
    if (this.visibleSaveState !== "error") return;
    const copyDiag = this.host.copyDiagnostics ? () => this.host.copyDiagnostics?.() : undefined;
    if (this.protectedBackupPath && !this.loadFailed && !this.damagedRawContent) {
      new SaveRecoveryModal(
        this.host.app,
        false,
        () => {},
        async () => { await this.createRecoveryCopy(t("sync.backupRestoreCopy")); },
        undefined,
        copyDiag
      ).open();
      return;
    }
    const isDamaged = this.loadFailed || Boolean(this.damagedRawContent);
    new SaveRecoveryModal(
      this.host.app,
      this.canSave && !this.conflictDetected && !isDamaged,
      () => void this.saveNow(),
      isDamaged ? undefined : async () => { await this.createRecoveryCopy(t("sync.saveFailureRecovery")); },
      this.damagedRawContent ? () => this.host.createRepairCopyFromDamaged() : undefined,
      copyDiag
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
    const prevAttrs = {
      role: title.getAttribute("role"),
      tabindex: title.getAttribute("tabindex"),
      ariaLabel: title.getAttribute("aria-label"),
      title: title.getAttribute("title")
    };
    title.addClass("infinite-board-title-rename-target");
    title.setAttribute("role", "button");
    title.setAttribute("tabindex", "0");
    title.setAttribute("aria-label", t("save.renameAria"));
    title.setAttribute("title", t("save.renameTitle"));
    const restoreAttr = (name: string, prev: string | null): void => {
      if (prev === null) title.removeAttribute(name);
      else title.setAttribute(name, prev);
    };
    uiEvents.register(() => {
      title.removeClass("infinite-board-title-rename-target");
      restoreAttr("role", prevAttrs.role);
      restoreAttr("tabindex", prevAttrs.tabindex);
      restoreAttr("aria-label", prevAttrs.ariaLabel);
      restoreAttr("title", prevAttrs.title);
      if (this.boardTitleEl === title) this.boardTitleEl = null;
    });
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
    if (this.protectedBackupPath) {
      new Notice(t("save.backupReadOnlyNotice"), 5000);
      return;
    }
    new RenameBoardModal(this.host.app, currentFile.basename, async (rawName) => {
      const name = normalizedBoardName(rawName);
      if (!name) throw new Error(t("save.renameInvalid"));
      const file = this.host.getFile();
      if (!file) throw new Error(t("save.renameClosed"));
      const parent = file.parent?.path ?? "";
      const path = normalizePath(`${parent}/${name}.${this.boardExtension}`);
      if (path === file.path) return;
      const existing = this.host.app.vault.getAbstractFileByPath(path);
      if (existing && existing !== file) throw new Error(t("save.renameExists"));
      await this.host.app.fileManager.renameFile(file, path);
      new Notice(t("save.renameDone"), 2000);
    }).open();
  }

  queueSave(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.commitHistory();
    this.markDirty();
    this.host.onScheduleSave();
  }

  scheduleSave(delay = 2500): void {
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
      // B4-01: autosave retry must NEVER reset pending IME draft / recovery checkpoints.
      this.scheduleSave(600);
      return "deferred";
    }
    if (decision === "defer-saving") return "deferred";

    const saveStartedAt = performance.now();
    this.host.traceInput("save-start", `revision=${this.revision} elements=${this.host.getData().elements.length}`);
    this.host.onSetSaveState("saving");
    const revisionAtStart = this.revision;
    const writeReasonAtStart = this.host.getWriteReason?.() || "edit";
    const committedDraftRevAtStart = this.host.getCommittedDraftRevision?.() ?? 0;
    let serializedSnapshot: { raw: string; editRevision: number; documentId: string; baseRevisionId: string } | null = null;
    const operation = (async (): Promise<SaveResult> => {
      try {
        const result = await this.saveCoordinator.write({
          file,
          board: () => this.host.getData(),
          isCurrent: () => this.host.boardSession.isCurrent(session),
          inputActive: () => this.host.isInputActive(),
          mayCommit: () => !this.host.boardSession.isCurrent(session) || (this.canSave && !this.conflictDetected && !this.host.isInputActive()),
          createId: () => makeId("original"),
          onSerialized: (snap) => {
            serializedSnapshot = {
              raw: snap.raw,
              editRevision: this.revision,
              documentId: snap.documentId,
              baseRevisionId: snap.baseRevisionId
            };
          }
        });
        if (result.kind === "stale") return "stale";
        if (result.kind !== "saved") {
          this.state.failWrite();
          if (result.kind === "conflict") await this.protectConflict(t("save.conflictDetectedWrite"), session, result.externalContent, "write-conflict");
          else this.host.onSetSaveState("unsaved");
          return result.kind === "conflict" ? "conflict" : "deferred";
        }
        const data = this.host.getData();
        data.updatedAt = result.savedAt;
        data.revision = result.revision;
        this.sourceSchemaVersion = data.schemaVersion;
        this.state.completeWrite(result.content, revisionAtStart);
        this.savedSessionRevisions.set(
          session.id,
          Math.max(this.savedSessionRevisions.get(session.id) ?? 0, revisionAtStart)
        );
        if (this.savedSessionRevisions.size > 32) {
          const oldest = this.savedSessionRevisions.keys().next().value;
          if (oldest !== undefined) this.savedSessionRevisions.delete(oldest);
        }
        this.saveRetry.reset();
        const completedDurationMs = performance.now() - saveStartedAt;
        try {
          this.host.onSaveCompleted?.(revisionAtStart, {
            bytes: utf8ByteLength(result.content),
            durationMs: completedDurationMs,
            generation: data.revision.generation,
            reason: writeReasonAtStart
          });
        } catch (telemetryError) {
          console.warn("Infinite Board: save telemetry callback failed", telemetryError);
        }
        const recovery = this.host.recoveryCoordinator;
        if (recovery) {
          const scopeKey = recovery.scopeKeyFor(data.revision.documentId, this.host.recoveryOwnerId, String(session.id));
          void recovery.acknowledgeSaved(scopeKey, revisionAtStart, undefined, committedDraftRevAtStart);
        }
        if (!this.dirty) {
          this.host.unsavedRecovery.completeIfResolved(
            `${this.host.recoveryOwnerId}:${session.id}`,
            revisionAtStart,
            committedDraftRevAtStart
          );
        }
        this.host.onSetSaveState(this.dirty ? "unsaved" : "saved");
        return this.dirty ? "deferred" : "saved";
      } catch (error) {
        if (!this.host.boardSession.isCurrent(session)) return "stale";
        console.error("Infinite Board: save failed", error);
        this.host.onSaveError?.(error);
        const recovery = this.host.recoveryCoordinator;
        if (recovery) {
          const data = this.host.getData();
          const currentRev = this.revision;
          const draft = this.host.getPendingDraftForRecovery?.();
          const frozen = serializedSnapshot as { raw: string; editRevision: number; documentId: string; baseRevisionId: string } | null;
          if (frozen && currentRev === frozen.editRevision) {
            void recovery.captureImmediate({
              writerId: this.host.recoveryOwnerId,
              sessionId: String(session.id),
              sourcePath: file.path,
              documentId: frozen.documentId,
              baseRevisionId: frozen.baseRevisionId,
              editRevision: frozen.editRevision,
              sourceSchemaVersion: this.sourceSchemaVersion,
              reason: "save-failed",
              raw: frozen.raw,
              assetPaths: extractSnapshotAssetPaths(data),
              draft
            });
          } else {
            if (frozen) {
              // B-R1: persist the frozen older snapshot strictly under its OWN editRevision first.
              void recovery.captureImmediate({
                writerId: this.host.recoveryOwnerId,
                sessionId: String(session.id),
                sourcePath: file.path,
                documentId: frozen.documentId,
                baseRevisionId: frozen.baseRevisionId,
                editRevision: frozen.editRevision,
                sourceSchemaVersion: this.sourceSchemaVersion,
                reason: "save-failed",
                raw: frozen.raw
              });
            }
            const activeInput = this.host.isInputOrPreviewActive
              ? this.host.isInputOrPreviewActive()
              : this.host.isInputActive();
            if (activeInput) {
              // B3-02: never serialize a half-drawn stroke or active preview under the new revision.
              this.host.onDeferRecoveryCaptureAfterInput?.();
            } else {
              // Capture the latest in-memory edit synchronously under the current revision (never queueing mutable BoardData).
              const freshRaw = serializeBoard(data);
              void recovery.captureImmediate({
                writerId: this.host.recoveryOwnerId,
                sessionId: String(session.id),
                sourcePath: file.path,
                documentId: data.revision.documentId,
                baseRevisionId: data.revision.revisionId,
                editRevision: currentRev,
                sourceSchemaVersion: this.sourceSchemaVersion,
                reason: "save-failed",
                raw: freshRaw,
                assetPaths: extractSnapshotAssetPaths(data),
                draft
              });
            }
          }
        }
        this.state.failWrite();
        this.host.onSetSaveState("error");
        if (this.saveRetry.fail()) new Notice(t("save.failedNotice"), 7000);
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
    this.externalCheckTimer = window.setTimeout(() => {
      this.externalCheckTimer = 0;
      void this.checkExternalModify(file, session);
    }, 120);
  }

  private needsRollbackCheck(raw: string, baseline: string): boolean {
    if (baseline === this.lastSavedContent || raw === this.lastSavedContent) return false;
    if (raw === baseline) return true;
    // A delayed intermediate revision may also have been overtaken by a descendant.
    // Never discard an observed divergent or malformed branch.
    try {
      const external = parseBoardWithSourceVersion(raw).board;
      return externalBoardUpdateDecision(this.host.getData().revision, external.revision) === "protect-older";
    } catch {
      return false;
    }
  }

  async checkExternalModify(file: TFile, session: BoardSessionToken): Promise<void> {
    const current = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !current || file.path !== current.path || this.conflictDetected) return;
    this.externalCheckCount += 1;
    let readId = ++this.externalReadId;
    let baseline = this.lastSavedContent;
    let raw = "";
    let readSucceeded = false;
    try {
      raw = await this.host.app.vault.read(file);
      // A save or a newer Sync check can finish while any read is pending.
      // Re-confirm apparent rollbacks in a bounded loop before creating conflict copies.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (!this.host.boardSession.isCurrent(session) || file.path !== this.host.getFile()?.path || this.conflictDetected) return;
        if (!this.needsRollbackCheck(raw, baseline)) break;
        baseline = this.lastSavedContent;
        readId = ++this.externalReadId;
        raw = await this.host.app.vault.read(file);
      }
      if (!this.host.boardSession.isCurrent(session) || file.path !== this.host.getFile()?.path || this.conflictDetected) return;
      if (this.needsRollbackCheck(raw, baseline)) {
        // Still racing against rapid forward advancement: yield and reschedule one bounded check.
        void this.onExternalModify(file);
        return;
      }
      readSucceeded = true;
      const afterRead = this.host.getFile();
      if (!this.host.boardSession.isCurrent(session) || !afterRead || file.path !== afterRead.path || this.conflictDetected) return;
      this.lastSuccessfulReadId = Math.max(this.lastSuccessfulReadId, readId);
      const decision = this.state.classifyExternal(raw, Boolean(this.host.hasPendingTextDraft?.()));
      if (decision === "ignore") {
        this.host.onExternalModifyEvent?.("ignored");
        if (this.transientReadError && !this.damagedRawContent && !this.conflictDetected) {
          this.transientReadError = false;
          this.loadFailed = false;
          this.canSave = !this.protectedBackupPath;
          this.host.onSetSaveState(
            this.protectedBackupPath ? "error" : (this.dirty ? "unsaved" : "saved"),
            this.protectedBackupPath ? t("save.backupReadOnlyDetail") : undefined
          );
          if (this.canSave && this.dirty && !this.isSaving) {
            this.host.onScheduleSave();
          }
        }
        return;
      }
      if (decision === "conflict") {
        await this.protectConflict(t("save.conflictSyncOverlap"), session, raw, "sync-overlap");
        return;
      }
      const parsedExternal = parseBoardWithSourceVersion(raw);
      const external = parsedExternal.board;
      const updateDecision = externalBoardUpdateDecision(this.host.getData().revision, external.revision);
      if (updateDecision === "protect-older") {
        await this.protectConflict(t("save.conflictOlder"), session, raw, "older");
        return;
      }
      if (updateDecision === "protect-diverged") {
        await this.protectConflict(t("save.conflictDiverged"), session, raw, "diverged");
        return;
      }
      if (updateDecision === "protect-inconsistent") {
        await this.protectConflict(t("save.conflictInconsistent"), session, raw, "inconsistent");
        return;
      }

      this.host.cancelPendingTextDraft?.();
      this.host.setData(external);
      this.sourceSchemaVersion = parsedExternal.sourceSchemaVersion;
      this.loadFailed = false;
      this.transientReadError = false;
      this.damagedRawContent = null;
      this.canSave = !this.protectedBackupPath;
      this.host.rebuildSpatialIndex();
      this.state.acceptExternal(raw);
      this.host.clearHistory();
      this.host.clearSelection();
      this.host.clearStrokePathCache();
      this.host.invalidateSceneCache();
      this.host.releaseBoardAssets();
      this.host.onSetSaveState(
        this.protectedBackupPath ? "error" : "saved",
        this.protectedBackupPath ? t("save.backupReadOnlyDetail") : t("save.syncLoaded")
      );
      this.host.onExternalModifyEvent?.("reloaded", `rev=${external.revision.generation}`);
      this.host.scheduleRender();
    } catch (error) {
      if (!this.host.boardSession.isCurrent(session) || this.conflictDetected) return;
      if (!readSucceeded && readId < this.lastSuccessfulReadId) return;
      console.error("Infinite Board: external update failed", error);
      this.host.onExternalModifyEvent?.("error", classifyDiagnosticError(error));
      this.host.capturePendingTextDraft?.();
      window.clearTimeout(this.saveTimer);
      this.saveTimer = 0;
      this.loadFailed = true;
      this.transientReadError = !readSucceeded;
      this.damagedRawContent = readSucceeded ? (raw || null) : null;
      this.canSave = false;
      this.host.onSetSaveState("error", t("save.syncReadFailed"));
    } finally {
      if (this.host.boardSession.isCurrent(session)) this.externalCheckCount = Math.max(0, this.externalCheckCount - 1);
    }
  }

  async protectConflict(reason: string, session: BoardSessionToken, externalContent?: string, reasonCode = "conflict"): Promise<void> {
    const file = this.host.getFile();
    if (!this.host.boardSession.isCurrent(session) || !file || this.conflictDetected) return;
    this.host.flushPendingTextDraft?.();
    this.host.cancelSelection();
    this.host.finishActiveInput(false);
    this.host.cancelImageImports(session);
    this.state.detectConflict();
    this.host.onConflictDetected?.(reasonCode);
    this.canSave = false;
    window.clearTimeout(this.saveTimer);
    const parent = file.parent?.path ?? "";
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const conflictPath = normalizePath(`${parent}/${file.basename} (${t("sync.localConflictSuffix")} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const externalPath = normalizePath(`${parent}/${file.basename} (${t("sync.syncVersionSuffix")} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    const frozenRevision = this.revision;
    const frozenDocId = this.host.getData().revision.documentId;
    const frozenCommittedDraftRev = this.host.getCommittedDraftRevision?.() ?? 0;
    const frozenHasDraft = Boolean(this.host.getPendingDraftForRecovery?.());
    const copies = await preserveConflictCopies({
      board: this.host.getData(),
      localPath: conflictPath,
      externalPath,
      externalContent,
      create: async (path, raw) => { await this.host.app.vault.create(path, raw); },
      read: async (path) => {
        const entry = this.host.app.vault.getAbstractFileByPath(path);
        if (!(entry instanceof TFile)) throw new Error("Conflict copy missing on readback");
        return this.host.app.vault.read(entry);
      }
    });
    if (!this.host.boardSession.isCurrent(session)) return;
    if (!copies.localPath && this.host.recoveryCoordinator) {
      const data = this.host.getData();
      void this.host.recoveryCoordinator.captureImmediate({
        writerId: this.host.recoveryOwnerId,
        sessionId: String(session.id),
        sourcePath: file.path,
        documentId: data.revision.documentId,
        baseRevisionId: data.revision.revisionId,
        editRevision: this.revision,
        sourceSchemaVersion: this.sourceSchemaVersion,
        reason: "conflict-failed",
        board: data,
        assetPaths: extractSnapshotAssetPaths(data),
        draft: this.host.getPendingDraftForRecovery?.()
      });
    }
    if (copies.localPath) {
      this.conflictRecovery.record(copies.localPath);
      if (this.host.recoveryCoordinator && !frozenHasDraft) {
        const scopeKey = this.host.recoveryCoordinator.scopeKeyFor(frozenDocId, this.host.recoveryOwnerId, String(session.id));
        void this.host.recoveryCoordinator.acknowledgeSaved(scopeKey, frozenRevision, undefined, frozenCommittedDraftRev);
      }
    } else this.conflictRecovery.clear();
    if (copies.failures.length === 0) {
      this.host.onSetSaveState("conflict", t("save.conflictLocalSaved"));
      new Notice(t("save.conflictSavedNotice", { reason, path: conflictPath }), 9000);
    } else {
      console.error("Infinite Board: conflict backup failed", copies.failures);
      this.host.onSetSaveState("error", copies.localPath ? t("save.conflictExternalFailed") : t("save.conflictBackupFailed"));
      new Notice(
        copies.localPath
          ? t("save.conflictPartialNotice", { path: conflictPath })
          : t("save.conflictTotalFailNotice"),
        9000
      );
    }
  }

  async createRecoveryCopy(
    label: string,
    captured?: {
      file: TFile;
      session: BoardSessionToken | null;
      snapshot: BoardData;
      editRevision?: number;
      committedDraftRevision?: number;
    } & (
      | { hasPendingDraft: false; pendingDraft?: undefined }
      | { hasPendingDraft: true; pendingDraft: RecoveryTextDraftV1 }
    )
  ): Promise<string> {
    const file = captured?.file ?? this.host.getFile();
    if (!file) throw new Error(t("save.recoveryClosedError"));
    const isBackup = isProtectedBackupBoardPath(
      file.path,
      (manifestPath) => this.host.app.vault.getAbstractFileByPath(manifestPath) instanceof TFile
    );
    const parent = isBackup ? restoreCopyParentFolder(file.path) : (file.parent?.path ?? "");
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const prefix = parent ? `${parent}/` : "";
    let path = normalizePath(`${prefix}${file.basename} (${label} ${stamp}).${this.boardExtension}`);
    if (this.host.app.vault.getAbstractFileByPath(path)) {
      path = normalizePath(`${prefix}${file.basename} (${label} ${stamp} ${makeId("copy")}).${this.boardExtension}`);
    }
    const frozenSourceBoard = captured?.snapshot ?? this.host.getData();
    const frozenDocumentId = frozenSourceBoard.revision.documentId;
    const frozenSession = captured ? captured.session : this.host.boardSession.currentForFile(file);
    const frozenEditRevision = captured?.editRevision ?? this.revision;
    const frozenCommittedDraftRevision = captured?.committedDraftRevision ?? (this.host.getCommittedDraftRevision?.() ?? 0);
    // B6-01: when a detached/captured session is provided, NEVER read the current view's draft.
    const frozenHasPendingDraft = captured?.hasPendingDraft ?? Boolean(this.host.getPendingDraftForRecovery?.());
    const frozenPendingDraft = captured
      ? (captured.hasPendingDraft ? captured.pendingDraft : undefined)
      : this.host.getPendingDraftForRecovery?.();
    const frozenExpectedDraft = frozenPendingDraft
      ? Object.freeze({ elementId: frozenPendingDraft.elementId, draftRevision: frozenPendingDraft.draftRevision })
      : undefined;
    const frozenRetained = frozenSession
      ? this.host.unsavedRecovery.list().find((entry) => entry.key === `${this.host.recoveryOwnerId}:${frozenSession.id}`)
      : undefined;
    const snapshot = cloneBoard(frozenSourceBoard);
    snapshot.revision = createBoardRevision();
    const raw = serializeBoard(snapshot);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error("Recovery copy verification failed");
    this.host.onRecoveryCopyCreated?.(label);
    if (frozenRetained) {
      if (frozenHasPendingDraft) {
        // MIN5-01 + B6-01: promote matching orphan draft even if active slot was replaced mid-copy.
        const promoted = this.host.unsavedRecovery.promoteOrphanDraft(frozenRetained, frozenExpectedDraft);
        if (promoted) {
          if (promoted.mirrorId && this.host.recoveryCoordinator) {
            void this.host.recoveryCoordinator.markBoardRecoveredKeepDraft(promoted.mirrorId);
          }
        } else if (!frozenRetained.draft) {
          this.host.unsavedRecovery.completeIfResolved(
            frozenRetained.key,
            frozenEditRevision,
            frozenCommittedDraftRevision
          );
        } else if (!this.host.unsavedRecovery.wasDiscarded(frozenRetained)) {
          throw new Error("Failed to preserve orphan recovery draft");
        }
      } else {
        this.host.unsavedRecovery.completeIfResolved(
          frozenRetained.key,
          frozenEditRevision,
          frozenCommittedDraftRevision
        );
      }
    }
    if (frozenSession && this.host.recoveryCoordinator && !frozenHasPendingDraft) {
      const scopeKey = this.host.recoveryCoordinator.scopeKeyFor(
        frozenDocumentId,
        this.host.recoveryOwnerId,
        String(frozenSession.id)
      );
      void this.host.recoveryCoordinator.acknowledgeSaved(scopeKey, frozenEditRevision, undefined, frozenCommittedDraftRevision);
    }
    new Notice(t("save.recoverySaved", { path }), 7000);
    return path;
  }

  clearTimers(): void {
    window.clearTimeout(this.saveTimer);
    window.clearTimeout(this.externalCheckTimer);
    this.saveTimer = 0;
    this.externalCheckTimer = 0;
  }

  lastSavedRevisionForSession(sessionId: number): number {
    return this.savedSessionRevisions.get(sessionId) ?? 0;
  }

  resetSession(): void {
    this.clearTimers();
    this.externalCheckCount = 0;
    this.boardTitleEl = null;
    this.loadFailed = false;
    this.transientReadError = false;
    this.protectedBackupPath = null;
    this.damagedRawContent = null;
    this.canSave = false;
    this.state.initialize("");
    this.saveRetry.reset();
  }
}
