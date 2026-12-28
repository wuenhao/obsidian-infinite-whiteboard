import { isPaperStroke, versionStrokeId } from "../rendering/ink-version";
import { deepClone } from "../model/clone";
import { App, Notice, Platform, TFile } from "obsidian";
import { t } from "../i18n";
import { makeId } from "../model/board";
import { BoardData, BoardElement, BoardNoteCard, BoardShape, BoardText, ConnectorRouting, ScreenPoint, SelectionMode, ShapeKind, ShapeLineStyle, TextVariant } from "../model/types";
import { Command } from "../history/command-history";
import { DeleteElementsCommand, InsertElementsCommand, ReorderElementsCommand, UpdateBoardGroupsCommand, UpdateElementsCommand } from "../history/element-commands";
import { measureTextElementRequiredHeight } from "../rendering/element-painter";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { ImageEditMode, SelectionController } from "../selection/controller";
import { Bounds, hitTestElement, isBoxElement, isLineLikeShape, pointBounds, supportsQuickAddHandles, syncConnectedShapes, translateElement } from "../selection/geometry";
import { AlignmentGuide, computeAlignmentGuides } from "../selection/alignment-guides";
import { createConnectorElement, createShapeElement, flipConnectorDirection, planQuickAdd, QuickAddDirection } from "../selection/flowchart";
import { arrangeElementsInGrid } from "../selection/grid-arrange";
import { Alignment, alignElements, Distribution, distributeElements, reorderElements, resetImageCrop, rotateBox } from "../selection/operations";
import { adjustSelectedFontOrWidth, recolorSelectedElements, setSelectedFontSize, stepSelectedFontSize } from "../selection/stroke-style";
import {
  BoardGroupsMap,
  expandIdsWithGroups,
  groupElementIds,
  hasGroupInSelection,
  pruneBoardGroups,
  ungroupElementIds
} from "../selection/group-store";

export interface SelectionActionsHost {
  readonly app: App;
  readonly selection: SelectionController;
  readonly spatialIndex: ElementSpatialIndex;
  readonly strokePathCache: Map<string, { pointCount: number; path: Path2D }>;
  getData(): BoardData;
  getElementLookup?: () => ReadonlyMap<string, BoardElement>;
  getSelectionMode(): SelectionMode;
  getBoardGroups(): BoardGroupsMap | undefined;
  setBoardGroups(groups: BoardGroupsMap | null): void;
  saveSettings(): void;
  copySelectionAsImage(): Promise<void>;
  getCanvasSize(): { width: number; height: number };
  getViewportBounds?(): Bounds | null;
  setToolSelect(): void;
  openTextEditor?(element: BoardText | BoardShape): void;
  invalidateNotePreview?(path: string): void;
  isEditingAllowed(): boolean;
  isShiftPressed?(): boolean;
  setActiveInputPersistent(value: boolean): void;
  screenToWorld(point: ScreenPoint): ScreenPoint;
  settleInputForCommand(): void;
  submitEdit(command: Command<BoardData>, alreadyApplied?: boolean): boolean;
  invalidateSceneCache(): void;
  scheduleSave(): void;
  scheduleRender(): void;
  onConnectModeChanged?(active: boolean): void;
}

export class SelectionActionsController {
  elementClipboard: BoardElement[] = [];
  pasteSequence = 0;
  draggingSelectionActive = false;
  draggingConnectedIds = new Set<string>();
  /** Transient magnetic alignment lines; never persisted. */
  alignmentGuides: AlignmentGuide[] = [];
  connectModeActive = false;
  private connectModeStartId: string | null = null;
  private connectorDragOriginals = new Map<string, BoardShape>();
  private lastTap: { time: number; world: ScreenPoint; elementId: string | null; onRotateHandle: boolean } | null = null;
  private activeTapStart: { world: ScreenPoint; elementId: string | null; onRotateHandle: boolean } | null = null;
  private dragHasConnectors = false;
  private dragBoxCandidates: BoardElement[] | null = null;

  get connectStartId(): string | null {
    return this.connectModeActive ? this.connectModeStartId : null;
  }

  constructor(private readonly host: SelectionActionsHost) {}

  selectedElements(): BoardElement[] {
    const ids = this.host.selection.selectedIds;
    if (ids.size === 0) return [];
    if (ids.size === 1 && this.host.getElementLookup) {
      const onlyId = ids.values().next().value;
      const found = onlyId !== undefined ? this.host.getElementLookup().get(onlyId) : undefined;
      if (found) return [found];
    }
    return this.host.selection.selected(this.host.getData().elements);
  }

  startSelection(pointerId: number, screen: ScreenPoint, additive: boolean): void {
    if (!this.host.isEditingAllowed()) return;
    if (this.connectModeActive) {
      this.handleConnectModeClick(screen);
      return;
    }
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    const touchFriendly = Boolean(Platform.isMobile || Platform.isTablet);
    this.host.selection.start(data.elements, candidates, pointerId, world, data.camera.zoom, additive, this.host.getSelectionMode(), touchFriendly);
    const editMode = this.host.selection.editMode;
    const groups = this.host.getBoardGroups();
    if (groups && editMode === null && this.host.selection.selectedIds.size > 0) {
      const liveIds = new Set(data.elements.map((el) => el.id));
      const expanded = expandIdsWithGroups(this.host.selection.selectedIds, groups, liveIds);
      this.host.selection.expandSelected(data.elements, expanded);
    }
    let tappedId: string | null = null;
    if (!additive) {
      const hitTol = 10 / Math.max(0.1, data.camera.zoom);
      for (let i = candidates.length - 1; i >= 0; i--) {
        const cand = candidates[i];
        if (hitTestElement(cand, world, hitTol)) {
          tappedId = cand.id;
          break;
        }
      }
      if (!tappedId && this.host.selection.selectedIds.size === 1) {
        tappedId = [...this.host.selection.selectedIds][0];
      }
    }
    this.activeTapStart = additive ? null : {
      world,
      elementId: tappedId,
      onRotateHandle: this.host.selection.lastStartedOnBottomRotateHandle
    };
    this.dragHasConnectors = data.elements.some((el) => el.type === "shape" && Boolean(el.startElementId || el.endElementId));
    this.dragBoxCandidates = null;
    this.host.setActiveInputPersistent(false);
    this.host.scheduleRender();
  }

  updateSelection(point: ScreenPoint): void {
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const candidates = this.selectionCandidates(point);
    const target = this.draggingSelectionActive ? this.snapMovePoint(point, data) : point;
    if (!this.draggingSelectionActive) this.alignmentGuides = [];
    const shiftKey = Boolean(this.host.isShiftPressed?.());
    if (this.host.selection.update(data.elements, target, data.camera.zoom, candidates, { shiftKey })) {
      const justPromoted = !this.draggingSelectionActive;
      this.draggingSelectionActive = true;
      const isPureMove = this.host.selection.dragView?.kind === "move";
      if (!isPureMove) {
        for (const id of this.host.selection.selectedIds) this.host.strokePathCache.delete(id);
      }
      let newlyConnected = false;
      if (this.dragHasConnectors) {
        const synced = syncConnectedShapes(data.elements, this.host.selection.selectedIds);
        for (const orig of synced.before) {
          if (!this.connectorDragOriginals.has(orig.id)) this.connectorDragOriginals.set(orig.id, orig);
          if (!this.draggingConnectedIds.has(orig.id)) {
            this.draggingConnectedIds.add(orig.id);
            newlyConnected = true;
          }
        }
        for (const conn of synced.after) this.host.spatialIndex.upsert(conn);
      }
      if (!isPureMove) {
        for (const element of this.host.selection.selected(data.elements)) this.host.spatialIndex.upsert(element);
      }
      if (justPromoted || newlyConnected) this.host.invalidateSceneCache();
    }
    this.host.scheduleRender();
  }

  finishSelection(point: ScreenPoint): boolean {
    const data = this.host.getData();
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    this.draggingConnectedIds.clear();
    const target = wasDragging ? this.snapMovePoint(point, data) : point;
    this.alignmentGuides = [];
    const shiftKey = Boolean(this.host.isShiftPressed?.());
    const edit = this.host.selection.finish(data.elements, target, data.camera.zoom, this.selectionCandidates(point), { shiftKey });
    const tapStart = this.activeTapStart;
    this.activeTapStart = null;
    let committed = false;
    if (edit !== null) {
      const synced = syncConnectedShapes(data.elements, this.host.selection.selectedIds);
      for (const orig of synced.before) {
        if (!this.connectorDragOriginals.has(orig.id)) this.connectorDragOriginals.set(orig.id, orig);
      }
      const before = [...edit.before];
      const after = [...edit.after];
      for (const [id, orig] of this.connectorDragOriginals) {
        const current = data.elements.find((el) => el.id === id);
        if (current) {
          before.push(orig);
          after.push(deepClone(current));
        }
      }
      committed = this.host.submitEdit(new UpdateElementsCommand(before, after), true);
      for (const element of this.host.selection.selected(data.elements)) {
        this.host.spatialIndex.upsert(element);
        this.host.strokePathCache.delete(element.id);
      }
      for (const conn of synced.after) this.host.spatialIndex.upsert(conn);
      for (const id of this.connectorDragOriginals.keys()) {
        const current = data.elements.find((el) => el.id === id);
        if (current) this.host.spatialIndex.upsert(current);
      }
    } else if (this.host.selection.editMode === null && this.host.selection.selectedIds.size > 0) {
      const groups = this.host.getBoardGroups();
      if (groups) {
        const liveIds = new Set(data.elements.map((el) => el.id));
        const expanded = expandIdsWithGroups(this.host.selection.selectedIds, groups, liveIds);
        if (expanded.size > this.host.selection.selectedIds.size) {
          this.host.selection.expandSelected(data.elements, expanded);
        }
      }
    }
    this.connectorDragOriginals.clear();
    this.dragBoxCandidates = null;
    this.dragHasConnectors = false;
    if (wasDragging || committed) this.host.invalidateSceneCache();
    if (!committed && !wasDragging && tapStart && this.host.isEditingAllowed()) {
      const now = Date.now();
      const prev = this.lastTap;
      const tapDistLimit = 28 / Math.max(0.1, data.camera.zoom);
      const isDoubleTap = prev !== null
        && (now - prev.time) <= 500
        && Math.hypot(tapStart.world.x - prev.world.x, tapStart.world.y - prev.world.y) <= tapDistLimit;
      if (isDoubleTap && prev) {
        this.lastTap = null;
        if (tapStart.onRotateHandle && prev.onRotateHandle && tapStart.elementId) {
          const box = data.elements.find((el) => el.id === tapStart.elementId);
          if (box && isBoxElement(box) && !box.locked && Math.abs(box.rotation) > 0.01) {
            const after = { ...deepClone(box), rotation: 0, updatedAt: new Date().toISOString() };
            this.recordSelectionUpdate([box], [after], t("cmd.resetRotation"));
            new Notice(t("selection.resetRotationNotice"), 1400);
          }
        } else if (tapStart.elementId && prev.elementId === tapStart.elementId) {
          const tapped = data.elements.find((el) => el.id === tapStart.elementId);
          if (tapped?.type === "note") {
            void this.openSelectedNote();
          } else if (tapped && (tapped.type === "text" || tapped.type === "shape") && !tapped.locked) {
            this.host.openTextEditor?.(tapped);
          }
        }
      } else {
        this.lastTap = { time: now, ...tapStart };
      }
    } else if (committed || wasDragging) {
      this.lastTap = null;
    }
    this.host.scheduleRender();
    return committed;
  }

  selectionCandidates(point: ScreenPoint): readonly BoardElement[] {
    const data = this.host.getData();
    const drag = this.host.selection.dragView;
    if (!drag || (drag.kind !== "lasso" && drag.kind !== "marquee")) return [];
    const bounds = pointBounds(drag.lasso, point);
    if (!bounds) return [];
    const padding = 8 / data.camera.zoom;
    return this.host.spatialIndex.query(data.elements, {
      minX: bounds.minX - padding,
      minY: bounds.minY - padding,
      maxX: bounds.maxX + padding,
      maxY: bounds.maxY + padding
    });
  }

  cancelSelection(): void {
    const data = this.host.getData();
    const affectedIds = new Set(this.host.selection.selectedIds);
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    this.draggingConnectedIds.clear();
    this.alignmentGuides = [];
    if (this.host.selection.cancel(data.elements)) {
      for (const id of affectedIds) this.host.strokePathCache.delete(id);
      for (const [id, orig] of this.connectorDragOriginals) {
        const idx = data.elements.findIndex((el) => el.id === id);
        if (idx >= 0) {
          data.elements[idx] = orig;
          this.host.spatialIndex.upsert(orig);
        }
      }
      for (const element of data.elements) {
        if (affectedIds.has(element.id)) this.host.spatialIndex.upsert(element);
      }
      this.host.invalidateSceneCache();
    } else if (wasDragging) {
      this.host.invalidateSceneCache();
    }
    this.connectorDragOriginals.clear();
    this.dragBoxCandidates = null;
    this.dragHasConnectors = false;
    this.host.scheduleRender();
  }

  deleteSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    if (!this.host.selection.selectedIds.size) return;
    this.host.settleInputForCommand();
    const entries = this.host.getData().elements
      .map((element, index) => ({ element, index }))
      .filter((entry) => this.host.selection.selectedIds.has(entry.element.id) && !entry.element.locked);
    if (!entries.length) return;
    const command = new DeleteElementsCommand(entries);
    if (!this.host.submitEdit(command)) return;
    this.host.selection.clear();
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  duplicateSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (!selected.length) return;
    const data = this.host.getData();
    const now = new Date().toISOString();
    const offset = 20 / data.camera.zoom;
    const duplicates = this.cloneWithOffset(selected, offset, now);
    const startIndex = data.elements.length;
    const command = new InsertElementsCommand(duplicates.map((element, index) => ({ index: startIndex + index, element })));
    if (!this.host.submitEdit(command)) return;
    this.host.selection.setSelected(duplicates.map((element) => element.id));
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  collectClipboardAssetRefs(): Set<string> {
    const refs = new Set<string>();
    for (const element of this.elementClipboard) {
      if (element.type === "image") refs.add(element.path);
    }
    return refs;
  }

  copySelection(): void {
    const selected = this.selectedElements();
    if (!selected.length) return;
    this.elementClipboard = selected.map((element) => deepClone(element));
    this.pasteSequence = 0;
    new Notice(t("selection.copiedNotice", { count: selected.length }), 1800);
  }

  pasteCopiedElements(): void {
    if (!this.host.isEditingAllowed()) return;
    if (!this.elementClipboard.length) {
      new Notice(t("selection.pasteEmptyNotice"), 2200);
      return;
    }
    this.host.settleInputForCommand();
    const data = this.host.getData();
    this.pasteSequence += 1;
    const offset = 20 * this.pasteSequence / data.camera.zoom;
    const now = new Date().toISOString();
    const duplicates = this.cloneWithOffset(this.elementClipboard, offset, now);
    const startIndex = data.elements.length;
    const command = new InsertElementsCommand(duplicates.map((element, index) => ({ index: startIndex + index, element })));
    if (!this.host.submitEdit(command)) return;
    this.host.selection.setSelected(duplicates.map((element) => element.id));
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  recordSelectionUpdate(before: readonly BoardElement[], after: readonly BoardElement[], label: string): void {
    if (!this.host.isEditingAllowed()) return;
    if (!before.length || JSON.stringify(before) === JSON.stringify(after)) return;
    const nextElements = this.host.getData().elements.map((el) => {
      const idx = after.findIndex((item) => item.id === el.id);
      return idx >= 0 ? after[idx] : el;
    });
    const movedIds = new Set(after.map((item) => item.id));
    const synced = syncConnectedShapes(nextElements, movedIds);
    const mergedBefore = [...before, ...synced.before];
    const mergedAfter = [...after, ...synced.after];
    const command = new UpdateElementsCommand(mergedBefore, mergedAfter, label);
    if (!this.host.submitEdit(command)) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  handleSingleTapAt(screen: ScreenPoint): boolean {
    if (!this.host.isEditingAllowed()) return false;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen);
    const tolerance = 14 / Math.max(0.1, data.camera.zoom);
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!hitTestElement(el, world, tolerance)) continue;
      const groups = this.host.getBoardGroups();
      if (groups) {
        const liveIds = new Set(data.elements.map((item) => item.id));
        const expanded = expandIdsWithGroups(new Set([el.id]), groups, liveIds);
        this.host.selection.setSelected(expanded);
      } else {
        this.host.selection.setSelected([el.id]);
      }
      this.host.scheduleRender();
      return true;
    }
    if (this.host.selection.selectedIds.size > 0) {
      this.host.selection.clear();
      this.host.scheduleRender();
    }
    return false;
  }

  handleDoubleTapAt(screen: ScreenPoint): boolean {
    if (!this.host.isEditingAllowed()) return false;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen);
    const tolerance = 14 / Math.max(0.1, data.camera.zoom);
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!hitTestElement(el, world, tolerance)) continue;
      if (el.type === "note") {
        this.host.selection.setSelected([el.id]);
        this.host.setToolSelect();
        void this.openSelectedNote();
        return true;
      }
      if ((el.type === "text" || el.type === "shape") && !el.locked) {
        this.host.selection.setSelected([el.id]);
        this.host.setToolSelect();
        this.host.openTextEditor?.(el);
        return true;
      }
    }
    return false;
  }

  toggleSelectedImageEditMode(mode: Exclude<ImageEditMode, null>): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].locked) return;
    if (mode === "crop" && selected[0].type !== "image") return;
    if (mode === "rotate" && !isBoxElement(selected[0])) return;
    this.host.selection.toggleImageEditMode(mode);
    this.host.scheduleRender();
  }

  resetSelectedImageCrop(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image" || selected[0].locked) return;
    const before = selected[0];
    if (before.crop.x === 0 && before.crop.y === 0 && before.crop.width === 1 && before.crop.height === 1) return;
    const after = resetImageCrop(before);
    this.recordSelectionUpdate([before], [after], t("cmd.resetCrop"));
  }

  async openSelectedImage(): Promise<void> {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image") return;
    const file = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(file instanceof TFile)) {
      new Notice(t("selection.imageMissingNotice"), 2400);
      return;
    }
    await this.host.app.workspace.getLeaf("tab").openFile(file);
  }

  toggleSelectionLock(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    if (!before.length) return;
    const lock = before.some((element) => !element.locked);
    const after = before.map((element) => ({ ...deepClone(element), locked: lock || undefined, updatedAt: new Date().toISOString() }));
    this.recordSelectionUpdate(before, after, lock ? t("cmd.lock") : t("cmd.unlock"));
  }

  alignSelection(alignment: Alignment): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const elements = this.host.getData().elements;
    const targetIds = new Set(
      elements
        .filter((el) => this.host.selection.selectedIds.has(el.id) && !el.locked && !(el.type === "shape" && el.startElementId && el.endElementId))
        .map((el) => el.id)
    );
    const before = elements.filter((el) => targetIds.has(el.id));
    const next = alignElements(elements, this.host.selection.selectedIds, alignment);
    const after = next.filter((el) => targetIds.has(el.id));
    this.recordSelectionUpdate(before, after, t("cmd.align"));
  }

  distributeSelection(direction: Distribution): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const elements = this.host.getData().elements;
    const targetIds = new Set(
      elements
        .filter((el) => this.host.selection.selectedIds.has(el.id) && !el.locked && !(el.type === "shape" && el.startElementId && el.endElementId))
        .map((el) => el.id)
    );
    const before = elements.filter((el) => targetIds.has(el.id));
    const next = distributeElements(elements, this.host.selection.selectedIds, direction);
    const after = next.filter((el) => targetIds.has(el.id));
    this.recordSelectionUpdate(before, after, t("cmd.distribute"));
  }

  gridArrangeSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const arranged = arrangeElementsInGrid(this.host.getData().elements, this.host.selection.selectedIds);
    if (!arranged) return;
    this.recordSelectionUpdate(arranged.before, arranged.after, t("cmd.grid"));
  }

  recolorSelection(color: string, target: "ink" | "fill" = "ink"): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = recolorSelectedElements(this.host.getData().elements, this.host.selection.selectedIds, color, target);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, target === "fill" ? t("cmd.refill") : t("cmd.recolor"));
  }

  scaleSelectionStrokeSize(factor: number): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = adjustSelectedFontOrWidth(this.host.getData().elements, this.host.selection.selectedIds, factor);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, t("cmd.scaleSize"));
  }

  setSelectionFontSize(fontSize: number): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = setSelectedFontSize(this.host.getData().elements, this.host.selection.selectedIds, fontSize);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, t("cmd.fontSize"));
  }

  stepSelectionFontSize(direction: 1 | -1): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = stepSelectedFontSize(this.host.getData().elements, this.host.selection.selectedIds, direction);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, t("cmd.fontSize"));
  }

  private viewportCenterWorld(): ScreenPoint {
    const size = this.host.getCanvasSize();
    return this.host.screenToWorld({
      x: Math.max(120, size.width / 2),
      y: Math.max(120, size.height / 2)
    });
  }

  insertTextBox(variant: TextVariant, openEditor = true): BoardText | null {
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const width = variant === "sticky" ? 220 : 240;
    const height = variant === "sticky" ? 180 : 68;
    const now = new Date().toISOString();
    const element: BoardText = {
      id: makeId("text"),
      type: "text",
      createdAt: now,
      updatedAt: now,
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
      rotation: 0,
      text: "",
      fontSize: variant === "sticky" ? 18 : 20,
      color: "#1c1c1e",
      backgroundColor: variant === "sticky" ? "#fff3a3" : undefined,
      variant
    };
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element }], variant === "sticky" ? t("cmd.insertSticky") : t("cmd.insertText")))) {
      return null;
    }
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    if (openEditor) this.host.openTextEditor?.(element);
    return element;
  }

  insertNoteCard(file: TFile): BoardNoteCard | null {
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const width = 260;
    const height = 156;
    const now = new Date().toISOString();
    const element: BoardNoteCard = {
      id: makeId("note"),
      type: "note",
      createdAt: now,
      updatedAt: now,
      path: file.path,
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
      rotation: 0,
      title: file.basename
    };
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element }], t("cmd.insertNote")))) {
      return null;
    }
    this.host.invalidateNotePreview?.(file.path);
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return element;
  }

  insertShape(kind: ShapeKind): BoardShape | null {
    if (!this.host.isEditingAllowed()) return null;
    this.host.settleInputForCommand();
    const center = this.viewportCenterWorld();
    const now = new Date().toISOString();
    const element = createShapeElement(kind, center, now, makeId("shape"));
    const data = this.host.getData();
    // Architecture group frames belong underneath the nodes they enclose.
    const index = kind === "container" ? 0 : data.elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index, element }], t("cmd.insertShape")))) {
      return null;
    }
    this.host.selection.setSelected([element.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return element;
  }

  connectSelectedWithArrow(): BoardShape | null {
    if (!this.host.isEditingAllowed()) return null;
    const selected = this.selectedElements().filter((el) => !el.locked && !isLineLikeShape(el));
    if (selected.length !== 2) return null;
    return this.connectElementsWithArrow(selected[0].id, selected[1].id, "straight");
  }

  connectElementsWithArrow(startId: string, endId: string, routing: ConnectorRouting = "orthogonal"): BoardShape | null {
    if (!this.host.isEditingAllowed()) return null;
    if (!startId || !endId || startId === endId) return null;
    const data = this.host.getData();
    const startEl = data.elements.find((element) => element.id === startId);
    const endEl = data.elements.find((element) => element.id === endId);
    if (!startEl || !endEl || startEl.locked || endEl.locked) return null;
    if (isLineLikeShape(startEl) || isLineLikeShape(endEl)) return null;
    this.host.settleInputForCommand();
    const now = new Date().toISOString();
    const connector = createConnectorElement(startEl, endEl, routing, now, makeId("shape"));
    const startIndex = this.host.getData().elements.length;
    if (!this.host.submitEdit(new InsertElementsCommand([{ index: startIndex, element: connector }], t("cmd.connectArrow")))) {
      return null;
    }
    this.host.selection.setSelected([connector.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    return connector;
  }

  startConnectMode(): void {
    if (!this.host.isEditingAllowed()) return;
    this.connectModeActive = true;
    this.connectModeStartId = null;
    this.host.setToolSelect();
    this.host.onConnectModeChanged?.(true);
    this.host.scheduleRender();
    new Notice(t("selection.connectStart"), 2600);
  }

  cancelConnectMode(): void {
    if (!this.connectModeActive && !this.connectModeStartId) return;
    this.connectModeActive = false;
    this.connectModeStartId = null;
    this.lastTap = null;
    this.activeTapStart = null;
    this.host.onConnectModeChanged?.(false);
    this.host.scheduleRender();
  }

  private handleConnectModeClick(screen: ScreenPoint): void {
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    let hit: BoardElement | null = null;
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const element = candidates[index];
      if (element.locked || isLineLikeShape(element)) continue;
      if (hitTestElement(element, world, tolerance)) {
        hit = element;
        break;
      }
    }
    if (!hit) {
      new Notice(t("selection.connectPickNode"), 2000);
      return;
    }
    if (!this.connectModeStartId) {
      this.connectModeStartId = hit.id;
      this.host.selection.setSelected([hit.id]);
      this.host.scheduleRender();
      new Notice(t("selection.connectPickEnd"), 2000);
      return;
    }
    if (this.connectModeStartId === hit.id) {
      new Notice(t("selection.connectSameNode"), 1800);
      return;
    }
    const startId = this.connectModeStartId;
    this.connectModeStartId = null;
    const created = this.connectElementsWithArrow(startId, hit.id, "orthogonal");
    if (created) {
      this.connectModeActive = false;
      this.host.onConnectModeChanged?.(false);
      new Notice(t("selection.connectCreated"), 1800);
    }
  }

  setSelectedRouting(routing: ConnectorRouting): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element): element is BoardShape =>
      element.type === "shape"
      && !element.locked
      && isLineLikeShape(element)
      && (routing !== "orthogonal" || Boolean(element.startElementId && element.endElementId))
    );
    if (!before.length) return;
    const now = new Date().toISOString();
    const after = before.map((element) => ({ ...element, routing, updatedAt: now }));
    this.recordSelectionUpdate(before, after, t("cmd.routing"));
  }

  setSelectedLineStyle(style: ShapeLineStyle): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element): element is BoardShape => element.type === "shape" && !element.locked);
    if (!before.length) return;
    const now = new Date().toISOString();
    const after = before.map((element) => ({ ...element, lineStyle: style, updatedAt: now }));
    this.recordSelectionUpdate(before, after, t("cmd.lineStyle"));
  }

  flipSelectedConnector(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((element): element is BoardShape => element.type === "shape" && !element.locked && isLineLikeShape(element));
    if (!before.length) return;
    const now = new Date().toISOString();
    const after = before.map((element) => flipConnectorDirection(element, now));
    this.recordSelectionUpdate(before, after, t("cmd.flipConnector"));
  }

  reorderSelectionLayer(direction: "front" | "back"): void {
    if (!this.host.isEditingAllowed()) return;
    if (!this.host.selection.selectedIds.size) return;
    this.host.settleInputForCommand();
    const data = this.host.getData();
    const unlockedIds = new Set(
      data.elements
        .filter((element) => this.host.selection.selectedIds.has(element.id) && !element.locked)
        .map((element) => element.id)
    );
    if (!unlockedIds.size) return;
    const beforeIds = data.elements.map((element) => element.id);
    const afterIds = reorderElements(data.elements, unlockedIds, direction).map((element) => element.id);
    if (beforeIds.length === afterIds.length && beforeIds.every((id, index) => id === afterIds[index])) return;
    if (!this.host.submitEdit(new ReorderElementsCommand(beforeIds, afterIds))) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  quickAddConnectedNode(direction: QuickAddDirection): BoardShape | null {
    if (!this.host.isEditingAllowed()) return null;
    const selected = this.selectedElements();
    if (selected.length !== 1) return null;
    const source = selected[0];
    if (source.locked || !supportsQuickAddHandles(source)) return null;
    this.host.settleInputForCommand();
    const now = new Date().toISOString();
    const plan = planQuickAdd(source, direction, now, () => makeId("shape"), this.host.getData().elements);
    if (!plan) return null;
    const startIndex = this.host.getData().elements.length;
    const command = new InsertElementsCommand([
      { index: startIndex, element: plan.node },
      { index: startIndex + 1, element: plan.connector }
    ], t("cmd.quickAdd"));
    if (!this.host.submitEdit(command)) return null;
    this.host.selection.setSelected([plan.node.id]);
    this.host.setToolSelect();
    this.host.scheduleSave();
    this.host.scheduleRender();
    this.host.openTextEditor?.(plan.node);
    return plan.node;
  }

  private snapMovePoint(point: ScreenPoint, data: BoardData): ScreenPoint {
    const drag = this.host.selection.dragView;
    const start = this.host.selection.dragStart;
    const originals = this.host.selection.dragOriginalBounds();
    if (!drag || drag.kind !== "move" || !start || !originals) {
      this.alignmentGuides = [];
      return point;
    }
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const moving = {
      minX: originals.minX + dx,
      minY: originals.minY + dy,
      maxX: originals.maxX + dx,
      maxY: originals.maxY + dy
    };
    const threshold = 6 / data.camera.zoom;
    if (!this.dragBoxCandidates) {
      const queryBounds = this.host.getViewportBounds?.() ?? {
        minX: moving.minX - 600,
        minY: moving.minY - 600,
        maxX: moving.maxX + 600,
        maxY: moving.maxY + 600
      };
      const rawCandidates = this.host.spatialIndex.query(data.elements, queryBounds);
      this.dragBoxCandidates = rawCandidates.filter((element) =>
        element.type !== "stroke"
        && !isLineLikeShape(element)
        && !this.host.selection.selectedIds.has(element.id)
        && !this.draggingConnectedIds.has(element.id)
      );
    }
    const movingCx = (moving.minX + moving.maxX) / 2;
    const movingCy = (moving.minY + moving.maxY) / 2;
    const boxCandidates = this.dragBoxCandidates;
    let candidates = boxCandidates;
    if (boxCandidates.length > 64) {
      candidates = boxCandidates
        .map((element) => {
          const cx = isBoxElement(element) ? element.x + element.width / 2 : movingCx;
          const cy = isBoxElement(element) ? element.y + element.height / 2 : movingCy;
          return { element, dist: Math.hypot(cx - movingCx, cy - movingCy) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 64)
        .map((entry) => entry.element);
    }
    const snap = computeAlignmentGuides(moving, candidates, this.host.selection.selectedIds, threshold);
    this.alignmentGuides = snap.guides;
    return { x: point.x + snap.dx, y: point.y + snap.dy };
  }

  rotateSelectedBy90(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements().filter((el) => isBoxElement(el) && !el.locked && !isLineLikeShape(el));
    if (!before.length) return;
    const after = before.map((el) => isBoxElement(el) ? rotateBox(el, 90) : el);
    this.recordSelectionUpdate(before, after, t("history.rotate90"));
  }

  editSelectedText(): boolean {
    if (!this.host.isEditingAllowed()) return false;
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].locked) return false;
    const target = selected[0];
    if (target.type === "text" || target.type === "shape") {
      this.host.openTextEditor?.(target);
      return true;
    }
    return false;
  }

  commitTextEdit(elementId: string, nextText: string): boolean {
    if (!this.host.isEditingAllowed()) return false;
    const target = this.host.getData().elements.find((el) => el.id === elementId);
    if (!target || target.locked) return false;
    const now = new Date().toISOString();
    if (target.type === "text") {
      if (target.text === nextText) return true;
      const requiredHeight = measureTextElementRequiredHeight(target, nextText);
      const nextHeight = Math.max(target.height, requiredHeight);
      const updated: BoardText = { ...target, text: nextText, height: nextHeight, updatedAt: now };
      this.recordSelectionUpdate([target], [updated], t("history.editText"));
      return true;
    } else if (target.type === "shape") {
      const normalized = nextText.trim() || undefined;
      if (target.label === normalized) return true;
      const updated: BoardShape = { ...target, label: normalized, updatedAt: now };
      this.recordSelectionUpdate([target], [updated], t("history.editShapeLabel"));
      return true;
    }
    return false;
  }

  async openSelectedNote(): Promise<void> {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "note") return;
    const entry = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(entry instanceof TFile)) {
      new Notice(t("selection.noteMissingNotice", { path: selected[0].path }), 3200);
      return;
    }
    await this.host.app.workspace.getLeaf("tab").openFile(entry);
  }

  isSelectionGrouped(): boolean {
    return hasGroupInSelection(this.host.getBoardGroups(), this.host.selection.selectedIds);
  }

  groupSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements().filter((element) => !element.locked);
    if (selected.length < 2) return;
    const liveIds = new Set(this.host.getData().elements.map((element) => element.id));
    const previousGroups = this.host.getBoardGroups();
    const current = pruneBoardGroups(previousGroups ?? {}, liveIds);
    const result = groupElementIds(current, new Set(selected.map((element) => element.id)), () => makeId("group"));
    if (!result) return;
    const submitted = this.host.submitEdit(new UpdateBoardGroupsCommand(
      previousGroups ?? null,
      result.groups,
      (groups) => {
        this.host.setBoardGroups(groups);
        this.host.saveSettings();
      },
      t("history.group")
    ));
    if (!submitted) return;
    this.host.scheduleRender();
    new Notice(t("selection.groupedNotice", { count: result.memberIds.length }), 2200);
  }

  ungroupSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const current = this.host.getBoardGroups();
    if (!current) return;
    const { groups, removed } = ungroupElementIds(current, this.host.selection.selectedIds);
    if (removed === 0) return;
    const nextGroups = Object.keys(groups).length > 0 ? groups : null;
    const submitted = this.host.submitEdit(new UpdateBoardGroupsCommand(
      current,
      nextGroups,
      (next) => {
        this.host.setBoardGroups(next);
        this.host.saveSettings();
      },
      t("history.ungroup")
    ));
    if (!submitted) return;
    this.host.scheduleRender();
    new Notice(t("selection.ungroupedNotice"), 2200);
  }

  async copySelectionAsImage(): Promise<void> {
    await this.host.copySelectionAsImage();
  }

  resetSession(): void {
    this.draggingSelectionActive = false;
    this.draggingConnectedIds.clear();
    this.alignmentGuides = [];
    this.connectorDragOriginals.clear();
    this.connectModeActive = false;
    this.connectModeStartId = null;
    this.lastTap = null;
    this.activeTapStart = null;
    this.dragBoxCandidates = null;
    this.dragHasConnectors = false;
  }

  private cloneWithOffset(sources: readonly BoardElement[], offset: number, now: string): BoardElement[] {
    const idMap = new Map<string, string>();
    const usedIds = new Set(this.host.getData().elements.map((el) => el.id));
    const clones = sources.map((source): BoardElement => {
      const element = deepClone(source);
      const nextId = makeId(versionStrokeId(element.type, element.type === "stroke" && isPaperStroke(element.id)), usedIds);
      usedIds.add(nextId);
      element.id = nextId;
      idMap.set(source.id, element.id);
      element.createdAt = now;
      element.updatedAt = now;
      element.locked = undefined;
      translateElement(element, source, offset, offset);
      return element;
    });
    for (const element of clones) {
      if (element.type !== "shape") continue;
      if (element.startElementId) element.startElementId = idMap.get(element.startElementId);
      if (element.endElementId) element.endElementId = idMap.get(element.endElementId);
      if ((!element.startElementId || !element.endElementId) && element.routing === "orthogonal") {
        element.routing = undefined;
      }
    }
    return clones;
  }
}
