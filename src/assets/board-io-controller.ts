import { deepClone } from "../model/clone";
import { resolveDocument } from "../platform/dom-guards";
import { DiagnosticCategory } from "../platform/plugin-diagnostics-log";
import { App, Notice, Platform, TFile, TFolder, normalizePath } from "obsidian";
import { t } from "../i18n";
import { BoardData, BoardElement, PluginSettings, ScreenPoint } from "../model/types";
import { makeId, parseBoard } from "../model/board";
import { repairDamagedBoard } from "../model/board-repair";
import { referencedAssetPaths, visitElement } from "../model/element-visitor";
import { isProtectedBackupBoardPath, restoreCopyParentFolder } from "../persistence/migration-backup";
import { serializeBoard } from "../persistence/serialization";
import { createBoardBundle } from "../persistence/board-bundle";
import { BoardSession, BoardSessionToken } from "../persistence/board-session";
import { InsertElementsCommand } from "../history/element-commands";
import { Command } from "../history/command-history";
import { UnsavedBoardRecovery } from "../persistence/unsaved-recovery";
import {
  captureAttachmentCandidates,
  collectMarkdownProtectedRefs,
  collectOpenViewAssetRefs,
  collectRecoverySnapshotAssetRefs,
  computeSiblingBoardStamp,
  ConfirmedAttachmentCandidate,
  fileIdentityMatches,
  hasAnyOpenViewActiveImport,
  listSiblingBoardFiles
} from "./attachment-reference-guard";
import { InFlightAssetRegistry } from "./in-flight-asset-registry";
import { looksLikeImage, readImageUrlDimensions } from "./image-assets";
import { BoardAssetCoordinator } from "./board-asset-coordinator";
import { buildNoteExcerpt } from "./note-excerpt";
import { NotePreview } from "./note-preview-cache";
import { boardHealthSnapshot, BoardHealthSnapshot } from "./board-health";
import { ImageImportService } from "./image-import-service";
import { ImageImportTask } from "./image-import-task";
import { prepareImageRecovery } from "./image-recovery-service";
import { buildExportTargetPath, buildSinglePagePdfFromJpeg, DEFAULT_EXPORT_FOLDER, ExportDestination, ExportOptions, ExportScope, MAX_EXPORT_PIXELS_DESKTOP, MAX_EXPORT_PIXELS_MOBILE, normalizeExportFolderPath, planExportDimensions } from "../export/board-exporter";
import { drawImageElement, drawStrokeElement, resolveBrushForStroke } from "../rendering/canvas-painter";
import { drawCalligraphyStroke, isCalligraphyBrush } from "../rendering/ink-engine";
import { drawNoteCardElement, drawShapeElement, drawTextElement } from "../rendering/element-painter";
import { adaptStrokeForDarkCanvas } from "../rendering/dark-theme-colors";
import { drawPaperBackground, isDarkPaper, isObsidianDarkTheme, paperBackgroundColor } from "../rendering/paper-background";
import { orthogonalConnectorPolylines } from "../selection/geometry";
import { bundleStorage, ClipboardFallbackModal, ExportBoardModal, ImageRecoveryModal } from "../ui/board-modals";

const BOARD_EXTENSION = "board";

export interface BoardIoHost {
  readonly app: App;
  readonly boardSession: BoardSession;
  readonly boardAssets: BoardAssetCoordinator;
  readonly imageImportTasks: Set<ImageImportTask>;
  readonly imageRecoverySessions: Set<BoardSessionToken>;
  readonly strokePathCache: Map<string, { pointCount: number; path: Path2D }>;
  readonly unsavedRecovery?: UnsavedBoardRecovery;
  readonly inFlightAssets?: InFlightAssetRegistry;
  readonly viewType?: string;
  readonly ownerView?: unknown;
  getAdditionalProtectedRefs?(): Promise<ReadonlySet<string>>;
  getAdditionalProtectedRefsState?(): Promise<{ refs: ReadonlySet<string>; fingerprint: string }>;
  getAdditionalProtectedRefsVersion?(): number;
  canTrustRecoveryReferences?(): { readonly trusted: boolean; readonly reason?: string };
  getNotePreview?(path: string): NotePreview | undefined;
  getFile(): TFile | null;
  getData(): BoardData;
  getSettings(): PluginSettings;
  saveSettings?(): Promise<void>;
  getCanvasSize(): { width: number; height: number };
  getLastSavedContent(): string;
  getDamagedRawContent(): string | null;
  isEditingAllowed(): boolean;
  isCanSave(): boolean;
  isConflictDetected(): boolean;
  isReadFailed?(): boolean;
  isProtectedBackup?(): boolean;
  isSaving?(): boolean;
  hasPendingExternalCheck?(): boolean;
  isUnloadingSession(session: BoardSessionToken): boolean;
  getSelectedIds(): ReadonlySet<string>;
  getSelectedElements(): BoardElement[];
  setSelected(ids: string[]): void;
  setToolSelect(): void;
  screenToWorld(point: ScreenPoint): ScreenPoint;
  settleInputForCommand(): void;
  cancelSelection(): void;
  finishActiveInput(scheduleSave: boolean): void;
  submitEdit(command: Command<BoardData>): boolean;
  scheduleSave(): void;
  saveNow(): Promise<string>;
  scheduleRender(): void;
  logDiagnosticEvent?(category: DiagnosticCategory, event: string, detail?: string): void;
  logDiagnosticError?(event: string, error: unknown): void;
}

export class BoardIoController {
  private readonly trashingSessions = new Set<BoardSessionToken>();

  constructor(private readonly host: BoardIoHost) {}

  currentBoardHealth(): BoardHealthSnapshot | null {
    const file = this.host.getFile();
    if (!file) return null;
    const folderPath = normalizePath(`${file.parent?.path ?? ""}/${file.basename}.assets`);
    const folder = this.host.app.vault.getAbstractFileByPath(folderPath);
    const candidates = folder instanceof TFolder
      ? folder.children.filter((child): child is TFile => child instanceof TFile && looksLikeImage(child.name)).map((child) => child.path)
      : [];
    const health = this.host.boardAssets.inspect(
      this.host.getData().elements,
      candidates,
      (path) => this.host.app.vault.getAbstractFileByPath(path) instanceof TFile
    );
    return boardHealthSnapshot(file.stat.size, health);
  }

  async importImages(files: File[], placement?: ScreenPoint, expectedSession?: BoardSessionToken): Promise<void> {
    if (!this.host.isEditingAllowed()) return;
    const file = this.host.getFile();
    if (!file || files.length === 0) return;
    let session: BoardSessionToken | null;
    if (expectedSession) {
      if (!this.host.boardSession.isCurrent(expectedSession) || file.path !== expectedSession.file.path) return;
      session = expectedSession;
    } else {
      session = this.host.boardSession.currentForFile(file);
    }
    if (!session) return;
    const parent = file.parent?.path ?? "";
    const folder = normalizePath(`${parent}/${file.basename}.assets`);
    const importer = new ImageImportService({
      ensureFolder: async (path) => {
        if (!this.host.app.vault.getAbstractFileByPath(path)) await this.host.app.vault.createFolder(path);
      },
      writeBinary: async (path, contents) => { await this.host.app.vault.createBinary(path, contents); }
    });
    const center = placement ?? (() => {
      const size = this.host.getCanvasSize();
      return this.host.screenToWorld({ x: size.width / 2, y: size.height / 2 });
    })();
    const task = new ImageImportTask(this.host.boardSession, session, file, folder, center);
    this.host.imageImportTasks.add(task);
    const importToken = this.host.inFlightAssets?.beginImport();
    const pathDisposers: Array<() => void> = [];
    let result;
    try {
      try {
        result = await importer.import({
          files,
          folderPath: task.folderPath,
          placement: task.placement,
          createId: makeId,
          now: () => new Date().toISOString(),
          shouldContinue: () => task.active && this.host.isEditingAllowed(),
          onBeforeWritePath: (path) => {
            if (this.host.inFlightAssets) {
              pathDisposers.push(this.host.inFlightAssets.protectPath(path));
            }
          }
        });
      } catch (error) {
        if (!task.active) {
          this.notifyInterruptedImport(task, 0);
          return;
        }
        console.error("Infinite Board: failed to create attachment folder", error);
        new Notice(t("io.folderCreateFailed"), 5000);
        return;
      } finally {
        this.host.imageImportTasks.delete(task);
      }
      if (!task.active || result.cancelled || !this.host.isEditingAllowed()) {
        this.notifyInterruptedImport(task, result.writtenPaths.length);
        return;
      }
      if (files.length > 1) new Notice(t("io.importing", { count: files.length }), 2500);
      for (const failure of result.failures) console.error("Infinite Board: image import failed", failure.file.name, failure.error);
      if (result.images.length > 0) {
        this.host.settleInputForCommand();
        const startIndex = this.host.getData().elements.length;
        const command = new InsertElementsCommand(
          result.images.map((element, index) => ({ index: startIndex + index, element })),
          t("cmd.importImages")
        );
        if (!this.host.submitEdit(command)) return;
        this.host.setSelected(result.images.map((image) => image.id));
        for (const image of result.images) this.host.boardAssets.refresh(image.path);
        this.host.setToolSelect();
        this.host.scheduleSave();
        this.host.scheduleRender();
        this.host.logDiagnosticEvent?.("asset", "image-import-ok", `count=${result.images.length} failed=${result.failures.length}`);
        const failed = result.failures.length ? t("io.importedFailedSuffix", { count: result.failures.length }) : "";
        new Notice(t("io.imported", { count: result.images.length, failed }), 4000);
      } else {
        this.host.logDiagnosticEvent?.("asset", "image-import-fail", `failed=${result.failures.length}`);
        new Notice(t("io.importFailed"), 5000);
      }
    } finally {
      for (const release of pathDisposers) release();
      if (importToken !== undefined) this.host.inFlightAssets?.endImport(importToken);
    }
  }

  cancelImports(session?: BoardSessionToken): void {
    for (const task of this.host.imageImportTasks) {
      if (!session || task.session === session) task.cancel();
    }
  }

  private notifyInterruptedImport(task: ImageImportTask, writtenCount: number): void {
    if (writtenCount === 0) {
      new Notice(t("io.importStoppedNone", { path: task.file.path }), 6000);
      return;
    }
    const currentFolder = normalizePath(`${task.file.parent?.path ?? ""}/${task.file.basename}.assets`);
    const hint = currentFolder === task.folderPath ? t("io.importHintRecover") : t("io.importHintRenamed");
    new Notice(t("io.importStoppedSome", { path: task.file.path, count: writtenCount, folder: task.folderPath, hint }), 10000);
  }

  private canTrashUnlinkedAttachments(session: BoardSessionToken): boolean {
    const file = this.host.getFile();
    return Boolean(
      file &&
      file.path === session.file.path &&
      this.host.boardSession.isCurrent(session) &&
      !this.host.isUnloadingSession(session) &&
      this.host.isEditingAllowed() &&
      this.host.isCanSave() &&
      !this.host.isConflictDetected() &&
      !this.host.isReadFailed?.() &&
      !this.host.isProtectedBackup?.() &&
      !this.host.isSaving?.() &&
      !this.host.hasPendingExternalCheck?.() &&
      this.host.imageImportTasks.size === 0 &&
      this.host.imageRecoverySessions.size === 0 &&
      !this.host.inFlightAssets?.hasActiveImports() &&
      !hasAnyOpenViewActiveImport(this.host.app, this.host.viewType ?? "infinite-board-view") &&
      (this.host.canTrustRecoveryReferences?.().trusted ?? true) &&
      this.host.getDamagedRawContent() === null
    );
  }

  async inspectAndRecoverImages(): Promise<void> {
    const file = this.host.getFile();
    const session = file ? this.host.boardSession.currentForFile(file) : null;
    if (!session) return;
    if (this.host.isReadFailed?.() || this.host.getDamagedRawContent() !== null) {
      new Notice(t("io.healthUnavailableDamaged"), 6000);
      return;
    }
    const health = this.currentBoardHealth();
    if (!health) return;
    // B4-03: freeze exact TFile identity, mtime and size BEFORE confirmation UI is shown.
    const confirmedCandidates = captureAttachmentCandidates(this.host.app, health.unlinkedPaths);
    let strokes = 0;
    let images = 0;
    for (const element of this.host.getData().elements) {
      if (element.type === "stroke") strokes += 1;
      else if (element.type === "image") images += 1;
    }
    const baseEditable = Boolean(
      this.host.isEditingAllowed() &&
      this.host.isCanSave() &&
      !this.host.isConflictDetected() &&
      !this.host.isProtectedBackup?.() &&
      this.host.getDamagedRawContent() === null
    );
    const trust = this.host.canTrustRecoveryReferences?.() ?? { trusted: true };
    if (baseEditable && !trust.trusted && health.unlinkedPaths.length > 0) {
      // M4-02: explain clearly why cleanup is disabled while persistent recovery refs are untrusted.
      new Notice(t("io.trashSkippedCrossCheck"), 7000);
    }
    const canTrash = this.canTrashUnlinkedAttachments(session);
    new ImageRecoveryModal(
      this.host.app,
      health,
      baseEditable ? () => void this.recoverImagePaths(health.unlinkedPaths, session) : undefined,
      canTrash ? async () => { await this.trashUnlinkedAttachments(health.unlinkedPaths, session, confirmedCandidates); } : undefined,
      { strokes, images }
    ).open();
  }

  private async trashUnlinkedAttachments(
    paths: readonly string[],
    session: BoardSessionToken,
    confirmedCandidates?: readonly ConfirmedAttachmentCandidate[]
  ): Promise<void> {
    if (!this.canTrashUnlinkedAttachments(session) || this.trashingSessions.has(session)) {
      new Notice(t("io.trashBlockedReadOnly"), 6000);
      return;
    }
    // B4-03: always freeze identity map before ANY await (supports both modal and direct callers).
    const frozenList = confirmedCandidates ?? captureAttachmentCandidates(this.host.app, paths);
    const confirmedByPath = new Map<string, ConfirmedAttachmentCandidate>();
    for (const item of frozenList) confirmedByPath.set(item.path, item);
    this.trashingSessions.add(session);
    try {
      await this.trashUnlinkedAttachmentsInner(paths, session, confirmedByPath);
    } finally {
      this.trashingSessions.delete(session);
    }
  }

  private async trashUnlinkedAttachmentsInner(
    paths: readonly string[],
    session: BoardSessionToken,
    confirmedByPath: ReadonlyMap<string, ConfirmedAttachmentCandidate>
  ): Promise<void> {
    const file = this.host.getFile()!;
    let startDiskRaw: string;
    try {
      startDiskRaw = await this.host.app.vault.read(file);
    } catch (error) {
      console.error("Infinite Board: aborted attachment cleanup due to unreadable current board", error);
      new Notice(t("io.trashBlockedReadOnly"), 6000);
      return;
    }
    if (!this.canTrashUnlinkedAttachments(session) || startDiskRaw !== this.host.getLastSavedContent()) {
      new Notice(t("io.trashBlockedReadOnly"), 6000);
      return;
    }
    let diskBoard;
    try {
      diskBoard = parseBoard(startDiskRaw);
    } catch (error) {
      console.error("Infinite Board: aborted attachment cleanup due to unparseable current board", error);
      new Notice(t("io.trashBlockedReadOnly"), 6000);
      return;
    }

    const startRevision = this.host.getData().revision.revisionId;
    const folderPath = normalizePath(`${file.parent?.path ?? ""}/${file.basename}.assets`);
    const folderPrefix = `${folderPath}/`;
    const currentRefs = () => {
      const refs = new Set(this.host.getData().elements.flatMap(referencedAssetPaths));
      const ownerLive = (this.host.ownerView as { getLiveAssetRefs?: () => readonly string[] } | undefined)?.getLiveAssetRefs?.();
      if (ownerLive) {
        for (const ref of ownerLive) refs.add(ref);
      }
      return refs;
    };
    const diskRefs = new Set(diskBoard.elements.flatMap(referencedAssetPaths));
    const liveReferenced = currentRefs();
    for (const ref of diskRefs) liveReferenced.add(ref);
    const viewType = this.host.viewType ?? "infinite-board-view";

    const initialRecoveryRefs = collectRecoverySnapshotAssetRefs(this.host.unsavedRecovery);
    if (!initialRecoveryRefs.ok) {
      new Notice(t("io.trashSkippedCrossCheck"), 7000);
      return;
    }
    let extraProtectedRefs: ReadonlySet<string> = new Set();
    let startExtraVersion = this.host.getAdditionalProtectedRefsVersion?.() ?? 0;
    let startExtraFingerprint: string | null = null;
    const startInFlightVersion = this.host.inFlightAssets?.version ?? 0;
    if (this.host.getAdditionalProtectedRefsState) {
      try {
        const state = await this.host.getAdditionalProtectedRefsState();
        extraProtectedRefs = state.refs;
        startExtraFingerprint = state.fingerprint;
      } catch (error) {
        console.error("Infinite Board: aborted attachment cleanup due to extra reference state failure", error);
        new Notice(t("io.trashSkippedCrossCheck"), 7000);
        return;
      }
      if (!this.canTrashUnlinkedAttachments(session) || this.host.getData().revision.revisionId !== startRevision) {
        new Notice(t("io.trashBlockedReadOnly"), 6000);
        return;
      }
      startExtraVersion = this.host.getAdditionalProtectedRefsVersion?.() ?? startExtraVersion;
    } else if (this.host.getAdditionalProtectedRefs) {
      try {
        extraProtectedRefs = await this.host.getAdditionalProtectedRefs();
      } catch (error) {
        console.error("Infinite Board: aborted attachment cleanup due to extra reference check failure", error);
        new Notice(t("io.trashSkippedCrossCheck"), 7000);
        return;
      }
      if (!this.canTrashUnlinkedAttachments(session) || this.host.getData().revision.revisionId !== startRevision) {
        new Notice(t("io.trashBlockedReadOnly"), 6000);
        return;
      }
      startExtraVersion = this.host.getAdditionalProtectedRefsVersion?.() ?? startExtraVersion;
    }

    let skipped = 0;
    const candidates: string[] = [];
    const seen = new Set<string>();
    const openViewRefsInitial = collectOpenViewAssetRefs(this.host.app, viewType, this.host.ownerView);
    for (const path of paths) {
      if (seen.has(path)) continue;
      seen.add(path);
      if (
        !path.startsWith(folderPrefix) ||
        liveReferenced.has(path) ||
        openViewRefsInitial.has(path) ||
        initialRecoveryRefs.refs.has(path) ||
        extraProtectedRefs.has(path)
      ) {
        skipped += 1;
        continue;
      }
      candidates.push(path);
    }

    const mdRefsInitial = collectMarkdownProtectedRefs(this.host.app, candidates);
    let safeCandidates: string[] = [];
    for (const candidate of candidates) {
      if (mdRefsInitial.has(candidate)) skipped += 1;
      else safeCandidates.push(candidate);
    }

    const startSiblingStamp = safeCandidates.length > 0 && typeof this.host.app.vault.getFiles === "function"
      ? computeSiblingBoardStamp(listSiblingBoardFiles(this.host.app, file.path, BOARD_EXTENSION))
      : null;
    if (safeCandidates.length > 0 && typeof this.host.app.vault.getFiles === "function") {
      const otherBoards = listSiblingBoardFiles(this.host.app, file.path, BOARD_EXTENSION);
      const inUseElsewhere = new Set<string>();
      for (const other of otherBoards) {
        let raw: string;
        try {
          raw = typeof this.host.app.vault.cachedRead === "function"
            ? await this.host.app.vault.cachedRead(other)
            : await this.host.app.vault.read(other);
        } catch (error) {
          console.error("Infinite Board: aborted attachment cleanup due to unreadable board", other.path, error);
          new Notice(t("io.trashSkippedCrossCheck"), 7000);
          return;
        }
        let parsedOther;
        try {
          parsedOther = parseBoard(raw);
        } catch (error) {
          console.error("Infinite Board: aborted attachment cleanup due to unparseable board", other.path, error);
          new Notice(t("io.trashSkippedCrossCheck"), 7000);
          return;
        }
        if (!this.canTrashUnlinkedAttachments(session) || this.host.getData().revision.revisionId !== startRevision) {
          new Notice(t("io.trashBlockedReadOnly"), 6000);
          return;
        }
        for (const element of parsedOther.elements) {
          for (const ref of referencedAssetPaths(element)) inUseElsewhere.add(ref);
        }
      }
      if (inUseElsewhere.size > 0) {
        const before = safeCandidates.length;
        safeCandidates = safeCandidates.filter((candidate) => !inUseElsewhere.has(candidate));
        skipped += before - safeCandidates.length;
      }
    }

    const verifySyncInvariants = (targetPath?: string): boolean => {
      if (!this.canTrashUnlinkedAttachments(session) || this.host.getData().revision.revisionId !== startRevision) return false;
      if ((this.host.inFlightAssets?.version ?? 0) !== startInFlightVersion) return false;
      if (
        startSiblingStamp !== null &&
        computeSiblingBoardStamp(listSiblingBoardFiles(this.host.app, file.path, BOARD_EXTENSION)) !== startSiblingStamp
      ) {
        return false;
      }
      if (this.host.getAdditionalProtectedRefsVersion && this.host.getAdditionalProtectedRefsVersion() !== startExtraVersion) {
        return false;
      }
      const recoveryNow = collectRecoverySnapshotAssetRefs(this.host.unsavedRecovery);
      if (!recoveryNow.ok) return false;
      if (targetPath !== undefined) {
        if (currentRefs().has(targetPath) || diskRefs.has(targetPath)) return false;
        if (this.host.inFlightAssets?.isProtected(targetPath)) return false;
        if (recoveryNow.refs.has(targetPath)) return false;
        if (extraProtectedRefs.has(targetPath)) return false;
        if (collectOpenViewAssetRefs(this.host.app, viewType, this.host.ownerView).has(targetPath)) return false;
        if (collectMarkdownProtectedRefs(this.host.app, [targetPath]).has(targetPath)) return false;
      }
      return true;
    };

    const verifyUnchanged = async (targetPath?: string): Promise<boolean> => {
      if (!verifySyncInvariants(targetPath)) return false;
      let freshDiskRaw: string;
      try {
        freshDiskRaw = await this.host.app.vault.read(file);
      } catch {
        return false;
      }
      if (freshDiskRaw !== startDiskRaw) return false;
      // B3-04: query persisted recovery reference state as the LAST async step before trash()
      // so cross-window/cross-connection mutations during disk read always abort cleanup.
      if (this.host.getAdditionalProtectedRefsState) {
        try {
          const freshState = await this.host.getAdditionalProtectedRefsState();
          if (startExtraFingerprint !== null && freshState.fingerprint !== startExtraFingerprint) {
            return false;
          }
          extraProtectedRefs = freshState.refs;
          startExtraVersion = this.host.getAdditionalProtectedRefsVersion?.() ?? startExtraVersion;
        } catch {
          return false;
        }
        if (targetPath !== undefined && extraProtectedRefs.has(targetPath)) return false;
      } else if (this.host.getAdditionalProtectedRefs) {
        try {
          extraProtectedRefs = await this.host.getAdditionalProtectedRefs();
          startExtraVersion = this.host.getAdditionalProtectedRefsVersion?.() ?? startExtraVersion;
        } catch {
          return false;
        }
        if (targetPath !== undefined && extraProtectedRefs.has(targetPath)) return false;
      }
      return verifySyncInvariants(targetPath);
    };

    if (safeCandidates.length > 0 && !(await verifyUnchanged())) {
      new Notice(t("io.trashBlockedReadOnly"), 6000);
      return;
    }

    let trashed = 0;
    let failed = 0;
    for (let index = 0; index < safeCandidates.length; index += 1) {
      const path = safeCandidates[index];
      const confirmed = confirmedByPath.get(path);
      if (!confirmed) {
        skipped += 1;
        continue;
      }
      const preEntry = this.host.app.vault.getAbstractFileByPath(path);
      if (!(preEntry instanceof TFile) || !fileIdentityMatches(preEntry, confirmed.identity, confirmed.entry)) {
        skipped += 1;
        continue;
      }
      if (!(await verifyUnchanged(path))) {
        skipped += safeCandidates.length - index;
        break;
      }
      const entry = this.host.app.vault.getAbstractFileByPath(path);
      if (!(entry instanceof TFile) || !fileIdentityMatches(entry, confirmed.identity, confirmed.entry)) {
        skipped += 1;
        continue;
      }
      try {
        await this.host.app.vault.trash(entry, true);
        trashed += 1;
      } catch (error) {
        console.error("Infinite Board: failed to trash unlinked attachment", path, error);
        failed += 1;
      }
    }
    if (trashed > 0 || failed > 0) {
      this.host.logDiagnosticEvent?.("asset", "image-trash", `trashed=${trashed} failed=${failed} skipped=${skipped}`);
    }
    if (failed > 0) {
      new Notice(t("io.trashedPartial", { trashed, failed, skipped }), 7000);
    } else if (trashed === 0 && skipped > 0) {
      new Notice(t("io.trashSkippedInUse", { count: skipped }), 6000);
    } else if (skipped > 0) {
      new Notice(t("io.trashedWithSkipped", { count: trashed, skipped }), 6000);
    } else {
      new Notice(t("io.trashed", { count: trashed }), 5000);
    }
  }

  async recoverImagePaths(paths: readonly string[], expectedSession?: BoardSessionToken): Promise<void> {
    const file = this.host.getFile();
    const session = expectedSession ?? (file ? this.host.boardSession.currentForFile(file) : null);
    if (!paths.length || !session || !this.host.boardSession.isCurrent(session) || this.host.imageRecoverySessions.has(session)) return;
    this.host.imageRecoverySessions.add(session);
    const recoveryToken = this.host.inFlightAssets?.beginImport();
    try {
      await this.recoverImagesInSession(paths, session);
    } catch (error) {
      console.error("Infinite Board: image recovery failed", error);
      if (this.host.boardSession.isCurrent(session)) new Notice(t("io.recoveryFailed"), 5000);
    } finally {
      if (recoveryToken !== undefined) this.host.inFlightAssets?.endImport(recoveryToken);
      this.host.imageRecoverySessions.delete(session);
    }
  }

  private async recoverImagesInSession(paths: readonly string[], session: BoardSessionToken): Promise<void> {
    const active = (): boolean =>
      this.host.boardSession.isCurrent(session) &&
      !this.host.isUnloadingSession(session) &&
      this.host.isCanSave() &&
      !this.host.isConflictDetected();
    if (!active()) return;
    const size = this.host.getCanvasSize();
    const center = this.host.screenToWorld({ x: size.width / 2, y: size.height / 2 });
    const prepared = await prepareImageRecovery({
      paths,
      center,
      active,
      referenced: path => this.host.getData().elements.some(element => element.type === "image" && element.path === path),
      dimensions: async path => {
        const file = this.host.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? readImageUrlDimensions(this.host.app.vault.getResourcePath(file)) : null;
      },
      createId: () => makeId("image"),
      now: () => new Date().toISOString()
    });
    if (prepared.cancelled || !active()) return;
    const recovered = prepared.images;
    if (prepared.failedPaths.length) new Notice(t("io.recoveryPartial", { count: prepared.failedPaths.length }), 5000);
    if (!recovered.length) {
      new Notice(t("io.recoveryEmpty"), 3500);
      return;
    }
    if (!active()) return;
    this.host.settleInputForCommand();
    const startIndex = this.host.getData().elements.length;
    const command = new InsertElementsCommand(recovered.map((element, index) => ({ index: startIndex + index, element })), t("cmd.recoverImages"));
    if (!this.host.submitEdit(command)) return;
    this.host.setSelected(recovered.map((image) => image.id));
    for (const image of recovered) this.host.boardAssets.load(image.path);
    this.host.setToolSelect();
    this.host.scheduleSave();
    const saved = await this.host.saveNow();
    if (!this.host.boardSession.isCurrent(session)) return;
    this.host.scheduleRender();
    new Notice(
      saved === "saved" || saved === "clean"
        ? t("io.recoveryDoneSaved", { count: recovered.length })
        : t("io.recoveryDoneUnsaved", { count: recovered.length }),
      5000
    );
  }

  openExportModal(initialScope: ExportScope = "all"): void {
    const file = this.host.getFile();
    if (!file) return;
    const hasSelection = this.host.getSelectedIds().size > 0;
    const settings = this.host.getSettings();
    const currentBoardFolder = file.parent?.path && file.parent.path !== "/" ? file.parent.path : "";
    const initialDestination: ExportDestination = settings.exportDestination ?? "vault";
    const initialFolder = settings.exportFolder ?? DEFAULT_EXPORT_FOLDER;
    new ExportBoardModal(
      this.host.app,
      hasSelection,
      paperBackgroundColor(settings.paper),
      (options) => this.exportBoard(options),
      initialDestination,
      initialFolder,
      currentBoardFolder,
      initialScope
    ).open();
  }

  private async ensureVaultFolder(folderPath: string): Promise<void> {
    if (!folderPath) return;
    const segments = folderPath.split("/").filter(Boolean);
    let prefix = "";
    for (const segment of segments) {
      prefix = prefix ? `${prefix}/${segment}` : segment;
      const existing = this.host.app.vault.getAbstractFileByPath(prefix);
      if (existing && !(existing instanceof TFolder)) {
        throw new Error(t("io.exportDirOccupied", { path: prefix }));
      }
      if (!existing) await this.host.app.vault.createFolder(prefix);
    }
  }

  private async renderElementsToBlob(
    sourceElements: readonly BoardElement[],
    scale: number,
    mime: "image/png" | "image/jpeg",
    drawBackground: boolean,
    allBoardElements?: readonly BoardElement[]
  ): Promise<{ blob: Blob; pixelWidth: number; pixelHeight: number; cssWidth: number; cssHeight: number } | null> {
    const elementsSnapshot = sourceElements.map((el) => deepClone(el));
    const plan = planExportDimensions(
      elementsSnapshot,
      scale,
      undefined,
      undefined,
      Platform.isMobileApp ? MAX_EXPORT_PIXELS_MOBILE : MAX_EXPORT_PIXELS_DESKTOP
    );
    if (!plan) return null;
    const orthoSource = (allBoardElements ?? this.host.getData().elements).map((el) => deepClone(el));
    const orthoPolylines = orthogonalConnectorPolylines(orthoSource);
    const settingsSnapshot = deepClone(this.host.getSettings());
    const notePreviews = new Map<string, NotePreview>();
    const exportStrokePathCache = new Map<string, { pointCount: number; path: Path2D }>();

    const tempImages = new Map<string, HTMLImageElement>();
    const releaseTempImage = (path: string): void => {
      const img = tempImages.get(path);
      if (!img) return;
      img.onload = null;
      img.onerror = null;
      img.src = "";
      tempImages.delete(path);
    };
    const releaseAllTempImages = (): void => {
      for (const path of [...tempImages.keys()]) releaseTempImage(path);
    };

    const remainingImageUses = new Map<string, number>();
    const missingImages: string[] = [];
    const missingImageSet = new Set<string>();
    const uncachedNotePaths = new Set<string>();
    for (const element of elementsSnapshot) {
      if (element.type === "note") {
        const preview = this.host.getNotePreview?.(element.path);
        if (preview && !preview.missing) notePreviews.set(element.path, preview);
        else uncachedNotePaths.add(element.path);
        continue;
      }
      if (element.type !== "image") continue;
      const entry = this.host.app.vault.getAbstractFileByPath(element.path);
      if (!(entry instanceof TFile)) {
        if (!missingImageSet.has(element.path)) {
          missingImageSet.add(element.path);
          missingImages.push(element.path);
        }
        continue;
      }
      remainingImageUses.set(element.path, (remainingImageUses.get(element.path) ?? 0) + 1);
    }

    const missingNotes: string[] = [];
    if (uncachedNotePaths.size > 0) {
      const queue = [...uncachedNotePaths];
      let nextIdx = 0;
      const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
        while (nextIdx < queue.length) {
          const path = queue[nextIdx++];
          const entry = this.host.app.vault.getAbstractFileByPath(path);
          if (!(entry instanceof TFile)) {
            missingNotes.push(path);
            continue;
          }
          try {
            const content = typeof this.host.app.vault.cachedRead === "function"
              ? await this.host.app.vault.cachedRead(entry)
              : await this.host.app.vault.read(entry);
            notePreviews.set(path, { title: entry.basename, excerpt: buildNoteExcerpt(content), missing: false });
          } catch {
            missingNotes.push(path);
          }
        }
      });
      await Promise.all(workers);
    }
    if (missingImages.length > 0 || missingNotes.length > 0) {
      throw new Error(t("io.exportIncompleteResources", { images: missingImages.length, notes: missingNotes.length }));
    }

    const hostDoc = resolveDocument(this.host.app.workspace.containerEl);
    if (!hostDoc) throw new Error(t("io.canvasError"));
    const exportCanvas = hostDoc.createElement("canvas");
    exportCanvas.width = plan.pixelWidth;
    exportCanvas.height = plan.pixelHeight;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) {
      throw new Error(t("io.canvasError"));
    }

    try {
      const obsidianDark = isObsidianDarkTheme(hostDoc);
      const darkCanvas = drawBackground && (Platform.isPhone ? obsidianDark : isDarkPaper(settingsSnapshot.paper, obsidianDark));
      ctx.save();
      if (drawBackground) {
        if (Platform.isPhone) {
          const cssBg = hostDoc.body
            ? getComputedStyle(hostDoc.body).getPropertyValue("--background-primary").trim()
            : "";
          ctx.fillStyle = cssBg || (obsidianDark ? "#1e1e1e" : "#ffffff");
          ctx.fillRect(0, 0, plan.pixelWidth, plan.pixelHeight);
        } else {
          drawPaperBackground(
            ctx,
            plan.pixelWidth,
            plan.pixelHeight,
            { x: -plan.bounds.minX * plan.effectiveScale, y: -plan.bounds.minY * plan.effectiveScale, zoom: plan.effectiveScale },
            settingsSnapshot.paper,
            obsidianDark
          );
        }
      }
      ctx.scale(plan.effectiveScale, plan.effectiveScale);
      ctx.translate(-plan.bounds.minX, -plan.bounds.minY);
      for (const element of elementsSnapshot) {
        if (element.type === "image") {
          let img = tempImages.get(element.path);
          if (!img) {
            const entry = this.host.app.vault.getAbstractFileByPath(element.path);
            if (!(entry instanceof TFile)) {
              throw new Error(t("io.exportIncompleteResources", { images: 1, notes: 0 }));
            }
            const loaded = await loadTemporaryImage(this.host.app.vault.getResourcePath(entry), 5000);
            if (!loaded || !loaded.complete || loaded.naturalWidth <= 0) {
              throw new Error(t("io.exportIncompleteResources", { images: 1, notes: 0 }));
            }
            img = loaded;
            tempImages.set(element.path, img);
          }
          drawImageElement(ctx, element, img, img);
          const left = (remainingImageUses.get(element.path) ?? 1) - 1;
          if (left <= 0) {
            remainingImageUses.delete(element.path);
            releaseTempImage(element.path);
          } else {
            remainingImageUses.set(element.path, left);
          }
          continue;
        }
        visitElement(element, {
          image: () => {},
          stroke: stroke => {
            const adapted = adaptStrokeForDarkCanvas(stroke, darkCanvas);
            const brush = resolveBrushForStroke(adapted, settingsSnapshot);
            if (isCalligraphyBrush(brush)) {
              drawCalligraphyStroke(ctx, adapted, brush, true, exportStrokePathCache, null);
            } else {
              drawStrokeElement(ctx, adapted, settingsSnapshot, true, exportStrokePathCache, null);
            }
          },
          text: text => drawTextElement(ctx, text, false, darkCanvas),
          note: note => drawNoteCardElement(ctx, note, notePreviews.get(note.path), darkCanvas),
          shape: shape => drawShapeElement(ctx, shape, false, orthoPolylines.get(shape.id) ?? null, darkCanvas)
        });
      }
      ctx.restore();
      const blob = await new Promise<Blob | null>(resolve => exportCanvas.toBlob(resolve, mime, mime === "image/jpeg" ? 0.92 : undefined));
      if (!blob) throw new Error(mime === "image/png" ? t("io.encodePngError") : t("io.encodePdfError"));
      return { blob, pixelWidth: plan.pixelWidth, pixelHeight: plan.pixelHeight, cssWidth: plan.cssWidth, cssHeight: plan.cssHeight };
    } finally {
      exportStrokePathCache.clear();
      releaseAllTempImages();
      exportCanvas.width = 1;
      exportCanvas.height = 1;
    }
  }

  async copySelectionAsImage(scope: "selection" | "all" = "selection"): Promise<void> {
    const file = this.host.getFile();
    if (!file) return;
    const selected = this.host.getSelectedElements();
    if (scope === "selection" && selected.length === 0) {
      new Notice(t("io.copyEmpty"), 3000);
      return;
    }
    const allElements = this.host.getData().elements;
    const sourceElements = scope === "selection" ? selected : allElements;
    let rendered;
    try {
      rendered = await this.renderElementsToBlob(sourceElements, 2, "image/png", true, allElements);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : t("modal.exportFailed"), 6000);
      return;
    }
    if (!rendered) {
      new Notice(t("io.copyEmpty"), 3000);
      return;
    }
    const clipboard = navigator.clipboard as (Clipboard & { write?: (items: ClipboardItem[]) => Promise<void> }) | undefined;
    if (typeof ClipboardItem !== "undefined" && typeof clipboard?.write === "function") {
      try {
        await clipboard.write([new ClipboardItem({ "image/png": rendered.blob })]);
        new Notice(t("io.copyDone", { width: rendered.pixelWidth, height: rendered.pixelHeight }), 3500);
        return;
      } catch (error) {
        console.error("Infinite Board: clipboard image write failed", error);
      }
    }
    new ClipboardFallbackModal(this.host.app, () => this.openExportModal(scope)).open();
  }

  private async exportBoard(options: ExportOptions): Promise<void> {
    const file = this.host.getFile();
    if (!file) return;
    const fileBasename = file.basename;
    const destination: ExportDestination = options.destination ?? "vault";
    let normalizedFolder = "";
    if (destination === "vault") {
      const rawFolder = options.folderPath !== undefined
        ? options.folderPath
        : (this.host.getSettings().exportFolder ?? DEFAULT_EXPORT_FOLDER);
      const checked = normalizeExportFolderPath(rawFolder);
      if (checked === null) {
        throw new Error(t("modal.exportInvalidFolder"));
      }
      normalizedFolder = checked;
    }

    const allElements = this.host.getData().elements;
    const sourceElements = options.scope === "selection" ? this.host.getSelectedElements() : allElements;
    const drawBackground = options.includeBackground || options.format === "pdf";
    const rendered = await this.renderElementsToBlob(
      sourceElements,
      options.scale,
      options.format === "png" ? "image/png" : "image/jpeg",
      drawBackground,
      allElements
    );
    if (!rendered) {
      new Notice(t("io.exportEmpty"), 3500);
      return;
    }

    const settings = this.host.getSettings();
    let settingsChanged = false;
    if (options.destination !== undefined && settings.exportDestination !== destination) {
      settings.exportDestination = destination;
      settingsChanged = true;
    }
    if (destination === "vault" && options.folderPath !== undefined && settings.exportFolder !== normalizedFolder) {
      settings.exportFolder = normalizedFolder;
      settingsChanged = true;
    }
    if (settingsChanged) void this.host.saveSettings?.();

    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const ext = options.format === "pdf" ? "pdf" : "png";
    const fileName = `${fileBasename}-${stamp}.${ext}`;

    let bytes: ArrayBuffer;
    if (options.format === "png") {
      bytes = await rendered.blob.arrayBuffer();
    } else {
      const jpeg = new Uint8Array(await rendered.blob.arrayBuffer());
      const pdf = buildSinglePagePdfFromJpeg(jpeg, rendered.pixelWidth, rendered.pixelHeight, rendered.cssWidth, rendered.cssHeight);
      bytes = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
    }

    if (destination === "system") {
      const mime = options.format === "pdf" ? "application/pdf" : "image/png";
      const exportBlob = options.format === "png" ? rendered.blob : new Blob([bytes], { type: mime });
      const outcome = await saveBlobToSystem(exportBlob, fileName, options.format, resolveDocument(this.host.app.workspace.containerEl));
      this.host.logDiagnosticEvent?.("export", "export-ok", `fmt=${options.format} scope=${options.scope} scale=${options.scale}x dest=system outcome=${outcome}`);
      if (outcome === "cancelled") {
        new Notice(t("io.exportCancelled"), 2400);
      } else if (outcome === "saved") {
        new Notice(t("io.exportSavedSystem", { file: fileName, width: rendered.pixelWidth, height: rendered.pixelHeight }), 5000);
      } else if (outcome === "shared") {
        new Notice(t("io.exportShared", { file: fileName }), 5000);
      } else {
        new Notice(t("io.exportDownloaded", { file: fileName, width: rendered.pixelWidth, height: rendered.pixelHeight }), 5000);
      }
      return;
    }

    await this.ensureVaultFolder(normalizedFolder);
    let targetPath = normalizePath(buildExportTargetPath(normalizedFolder, fileName));
    if (this.host.app.vault.getAbstractFileByPath(targetPath)) {
      const uniqueName = `${fileBasename}-${stamp}-${makeId("exp").slice(-4)}.${ext}`;
      targetPath = normalizePath(buildExportTargetPath(normalizedFolder, uniqueName));
    }
    await this.host.app.vault.createBinary(targetPath, bytes);
    this.host.logDiagnosticEvent?.("export", "export-ok", `fmt=${options.format} scope=${options.scope} scale=${options.scale}x dest=vault`);
    new Notice(t("io.exportSavedVault", { path: targetPath, width: rendered.pixelWidth, height: rendered.pixelHeight }), 6000);
  }

  async createRepairCopyFromDamaged(): Promise<void> {
    const file = this.host.getFile();
    const rawDamaged = this.host.getDamagedRawContent();
    if (!file || !rawDamaged) throw new Error(t("io.repairNoRaw"));
    const repaired = repairDamagedBoard(rawDamaged);
    if (!repaired) {
      throw new Error(t("io.repairInvalidJson"));
    }
    const isBackup = isProtectedBackupBoardPath(
      file.path,
      (manifestPath) => this.host.app.vault.getAbstractFileByPath(manifestPath) instanceof TFile
    );
    const parent = isBackup ? restoreCopyParentFolder(file.path) : (file.parent?.path ?? "");
    const stamp = window.moment().format("YYYY-MM-DD HH-mm-ss");
    const prefix = parent ? `${parent}/` : "";
    const path = normalizePath(`${prefix}${file.basename} (${t("io.safeRepairSuffix")} ${stamp} ${makeId("fix")}).${BOARD_EXTENSION}`);
    const raw = serializeBoard(repaired.board);
    const created = await this.host.app.vault.create(path, raw);
    if (await this.host.app.vault.read(created) !== raw) throw new Error(t("io.repairVerifyFailed"));
    const warnings = repaired.warnings.length ? t("io.repairWarnings", { count: repaired.warnings.length }) : "";
    this.host.logDiagnosticEvent?.("recovery", "repair-copy-created", `warnings=${repaired.warnings.length}`);
    new Notice(t("io.repairDone", { warnings, path }), 9000);
    await this.host.app.workspace.getLeaf("tab").openFile(created);
  }

  async createCompleteBackup(): Promise<void> {
    const file = this.host.getFile();
    if (!file) return;
    const sourcePath = file.path;
    const session = this.host.boardSession.currentForFile(file);
    if (!session) return;
    this.host.cancelSelection();
    this.host.finishActiveInput(false);
    const raw = this.host.isCanSave() || this.host.isConflictDetected()
      ? serializeBoard(this.host.getData())
      : this.host.getLastSavedContent();
    if (!raw) { new Notice(t("io.backupNoSource"), 6000); return; }
    try {
      const root = "Infinite Board Backups";
      const entry = this.host.app.vault.getAbstractFileByPath(root);
      if (entry && !(entry instanceof TFolder)) throw new Error(t("io.backupDirOccupied"));
      if (!entry) await this.host.app.vault.createFolder(root);
      const folder = `${root}/${makeId("backup")}`;
      const result = await createBoardBundle(bundleStorage(this.host.app), { folder, sourcePath, raw });
      new Notice(
        result.complete
          ? t("io.backupDone", { folder })
          : t("io.backupPartial", { count: result.missingPaths.length, folder }),
        10000
      );
    } catch (error) {
      console.error("Infinite Board: complete backup failed", error);
      new Notice(t("io.backupFailed"), 8000);
    }
  }
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    createWritable(): Promise<{
      write(data: Blob): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

async function saveBlobToSystem(
  blob: Blob,
  fileName: string,
  format: "png" | "pdf",
  doc?: Document | null
): Promise<"saved" | "shared" | "downloaded" | "cancelled"> {
  const mime = format === "pdf" ? "application/pdf" : "image/png";
  if (Platform.isMobileApp && typeof navigator.share === "function" && typeof File !== "undefined") {
    try {
      const shareFile = new File([blob], fileName, { type: mime });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (!nav.canShare || nav.canShare({ files: [shareFile] })) {
        await navigator.share({ files: [shareFile], title: fileName });
        return "shared";
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      console.error("Infinite Board: system share failed, falling back to download", error);
    }
  }

  const picker = (window as SaveFilePickerWindow).showSaveFilePicker;
  if (!Platform.isMobileApp && typeof picker === "function") {
    try {
      const handle = await picker({
        suggestedName: fileName,
        types: [
          {
            description: format === "pdf" ? "PDF Document" : "PNG Image",
            accept: { [mime]: [format === "pdf" ? ".pdf" : ".png"] }
          }
        ]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return "saved";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      console.error("Infinite Board: showSaveFilePicker failed, falling back to download", error);
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const targetDoc = doc ?? resolveDocument();
    if (!targetDoc?.body) return "cancelled";
    const link = targetDoc.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    targetDoc.body.appendChild(link);
    link.click();
    link.remove();
    return "downloaded";
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

function loadTemporaryImage(url: string, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (!result) img.src = "";
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}
