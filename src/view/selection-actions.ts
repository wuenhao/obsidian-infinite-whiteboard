import { App, Notice, TFile } from "obsidian";
import { makeId } from "../model/board";
import { BoardData, BoardElement, ScreenPoint, SelectionMode } from "../model/types";
import { Command } from "../history/command-history";
import { DeleteElementsCommand, InsertElementsCommand, UpdateElementsCommand } from "../history/element-commands";
import { ElementSpatialIndex } from "../rendering/spatial-index";
import { ImageEditMode, SelectionController } from "../selection/controller";
import { pointBounds, translateElement } from "../selection/geometry";
import { arrangeElementsInGrid } from "../selection/grid-arrange";
import { Alignment, alignElements, Distribution, distributeElements } from "../selection/operations";
import { recolorSelectedStrokes, scaleSelectedStrokesSize } from "../selection/stroke-style";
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
  getSelectionMode(): SelectionMode;
  getBoardGroups(): BoardGroupsMap | undefined;
  setBoardGroups(groups: BoardGroupsMap | null): void;
  saveSettings(): void;
  copySelectionAsImage(): Promise<void>;
  isEditingAllowed(): boolean;
  setActiveInputPersistent(value: boolean): void;
  screenToWorld(point: ScreenPoint): ScreenPoint;
  settleInputForCommand(): void;
  submitEdit(command: Command<BoardData>, alreadyApplied?: boolean): boolean;
  invalidateSceneCache(): void;
  scheduleSave(): void;
  scheduleRender(): void;
}

export class SelectionActionsController {
  elementClipboard: BoardElement[] = [];
  pasteSequence = 0;
  draggingSelectionActive = false;

  constructor(private readonly host: SelectionActionsHost) {}

  selectedElements(): BoardElement[] {
    return this.host.selection.selected(this.host.getData().elements);
  }

  startSelection(pointerId: number, screen: ScreenPoint, additive: boolean): void {
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const world = this.host.screenToWorld(screen);
    const tolerance = 18 / data.camera.zoom;
    const candidates = this.host.spatialIndex.query(data.elements, {
      minX: world.x - tolerance,
      minY: world.y - tolerance,
      maxX: world.x + tolerance,
      maxY: world.y + tolerance
    });
    this.host.selection.start(data.elements, candidates, pointerId, world, data.camera.zoom, additive, this.host.getSelectionMode());
    const editMode = this.host.selection.editMode;
    const groups = this.host.getBoardGroups();
    if (groups && editMode === null && this.host.selection.selectedIds.size > 0) {
      const liveIds = new Set(data.elements.map((el) => el.id));
      const expanded = expandIdsWithGroups(this.host.selection.selectedIds, groups, liveIds);
      this.host.selection.expandSelected(data.elements, expanded);
    }
    this.host.setActiveInputPersistent(false);
    this.host.scheduleRender();
  }

  updateSelection(point: ScreenPoint): void {
    if (!this.host.isEditingAllowed()) return;
    const data = this.host.getData();
    const candidates = this.selectionCandidates(point);
    if (this.host.selection.update(data.elements, point, data.camera.zoom, candidates)) {
      const justPromoted = !this.draggingSelectionActive;
      this.draggingSelectionActive = true;
      for (const id of this.host.selection.selectedIds) this.host.strokePathCache.delete(id);
      for (const element of this.host.selection.selected(data.elements)) this.host.spatialIndex.upsert(element);
      if (justPromoted) this.host.invalidateSceneCache();
    }
    this.host.scheduleRender();
  }

  finishSelection(point: ScreenPoint): boolean {
    const data = this.host.getData();
    const wasDragging = this.draggingSelectionActive;
    this.draggingSelectionActive = false;
    const edit = this.host.selection.finish(data.elements, point, data.camera.zoom, this.selectionCandidates(point));
    const committed = edit !== null && this.host.submitEdit(new UpdateElementsCommand(edit.before, edit.after), true);
    if (wasDragging && !committed) this.host.invalidateSceneCache();
    this.host.scheduleRender();
    return committed;
  }

  selectionCandidates(point: ScreenPoint): readonly BoardElement[] {
    const data = this.host.getData();
    const drag = this.host.selection.dragView;
    if (!drag || (drag.kind !== "lasso" && drag.kind !== "marquee")) return data.elements;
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
    if (this.host.selection.cancel(data.elements)) {
      for (const id of affectedIds) this.host.strokePathCache.delete(id);
      for (const element of data.elements) {
        if (affectedIds.has(element.id)) this.host.spatialIndex.upsert(element);
      }
      this.host.invalidateSceneCache();
    } else if (wasDragging) {
      this.host.invalidateSceneCache();
    }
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

  copySelection(): void {
    const selected = this.selectedElements();
    if (!selected.length) return;
    this.elementClipboard = selected.map((element) => structuredClone(element));
    this.pasteSequence = 0;
    new Notice(`已复制 ${selected.length} 个元素。`, 1800);
  }

  pasteCopiedElements(): void {
    if (!this.host.isEditingAllowed()) return;
    if (!this.elementClipboard.length) {
      new Notice("当前没有已复制的画布元素。", 2200);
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
    const command = new UpdateElementsCommand(before, after, label);
    if (!this.host.submitEdit(command)) return;
    this.host.scheduleSave();
    this.host.scheduleRender();
  }

  toggleSelectedImageEditMode(mode: Exclude<ImageEditMode, null>): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image" || selected[0].locked) return;
    this.host.selection.toggleImageEditMode(mode);
    this.host.scheduleRender();
  }

  async openSelectedImage(): Promise<void> {
    const selected = this.selectedElements();
    if (selected.length !== 1 || selected[0].type !== "image") return;
    const file = this.host.app.vault.getAbstractFileByPath(selected[0].path);
    if (!(file instanceof TFile)) {
      new Notice("找不到图片附件。", 2400);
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
    const after = before.map((element) => ({ ...structuredClone(element), locked: lock || undefined, updatedAt: new Date().toISOString() }));
    this.recordSelectionUpdate(before, after, lock ? "锁定元素" : "解锁元素");
  }

  alignSelection(alignment: Alignment): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    const next = alignElements(this.host.getData().elements, this.host.selection.selectedIds, alignment);
    const after = next.filter((element) => this.host.selection.selectedIds.has(element.id));
    this.recordSelectionUpdate(before, after, "对齐元素");
  }

  distributeSelection(direction: Distribution): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const before = this.selectedElements();
    const next = distributeElements(this.host.getData().elements, this.host.selection.selectedIds, direction);
    const after = next.filter((element) => this.host.selection.selectedIds.has(element.id));
    this.recordSelectionUpdate(before, after, "等距分布元素");
  }

  gridArrangeSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const arranged = arrangeElementsInGrid(this.host.getData().elements, this.host.selection.selectedIds);
    if (!arranged) return;
    this.recordSelectionUpdate(arranged.before, arranged.after, "网格式整理");
  }

  recolorSelection(color: string): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = recolorSelectedStrokes(this.host.getData().elements, this.host.selection.selectedIds, color);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "修改笔迹颜色");
  }

  scaleSelectionStrokeSize(factor: number): void {
    if (!this.host.isEditingAllowed()) return;
    this.host.settleInputForCommand();
    const edit = scaleSelectedStrokesSize(this.host.getData().elements, this.host.selection.selectedIds, factor);
    if (!edit) return;
    this.recordSelectionUpdate(edit.before, edit.after, "调整笔迹粗细");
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
    const current = pruneBoardGroups(this.host.getBoardGroups() ?? {}, liveIds);
    const result = groupElementIds(current, new Set(selected.map((element) => element.id)), () => makeId("group"));
    if (!result) return;
    this.host.setBoardGroups(result.groups);
    this.host.saveSettings();
    this.host.scheduleRender();
    new Notice(`已组合 ${result.memberIds.length} 个元素。`, 2200);
  }

  ungroupSelection(): void {
    if (!this.host.isEditingAllowed()) return;
    const current = this.host.getBoardGroups();
    if (!current) return;
    const { groups, removed } = ungroupElementIds(current, this.host.selection.selectedIds);
    if (removed === 0) return;
    this.host.setBoardGroups(Object.keys(groups).length > 0 ? groups : null);
    this.host.saveSettings();
    this.host.scheduleRender();
    new Notice("已取消组合。", 2200);
  }

  async copySelectionAsImage(): Promise<void> {
    await this.host.copySelectionAsImage();
  }

  resetSession(): void {
    this.draggingSelectionActive = false;
  }

  private cloneWithOffset(sources: readonly BoardElement[], offset: number, now: string): BoardElement[] {
    return sources.map((source): BoardElement => {
      const element = structuredClone(source);
      element.id = makeId(element.type);
      element.createdAt = now;
      element.updatedAt = now;
      element.locked = undefined;
      translateElement(element, source, offset, offset);
      return element;
    });
  }
}
