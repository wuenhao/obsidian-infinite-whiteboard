import { deepClone } from "../model/clone";
import { t } from "../i18n";
import { BoardData, BoardElement, Camera } from "../model/types";
import { BoardGroupsMap } from "../selection/group-store";
import { Command } from "./command-history";

function cloneElements(elements: readonly BoardElement[]): BoardElement[] {
  return elements.map((element) => deepClone(element));
}

function estimatedBytes(value: unknown): number {
  return JSON.stringify(value).length * 2;
}

/** One undo step for replacements, removals and insertions in the same gesture. */
export class ReplaceElementsCommand implements Command<BoardData> {
  readonly estimatedBytes: number;
  private readonly before: IndexedElement[];
  private readonly after: IndexedElement[];
  private readonly changedIds: Set<string>;
  private readonly beforeCamera?: Camera;
  private readonly afterCamera?: Camera;

  constructor(
    before: readonly IndexedElement[],
    after: readonly IndexedElement[],
    readonly label = t("cmd.edit"),
    beforeCamera?: Camera,
    afterCamera?: Camera
  ) {
    this.before = before.map((entry) => ({ index: entry.index, element: deepClone(entry.element) }));
    this.after = after.map((entry) => ({ index: entry.index, element: deepClone(entry.element) }));
    this.beforeCamera = beforeCamera ? { ...beforeCamera } : undefined;
    this.afterCamera = afterCamera ? { ...afterCamera } : undefined;
    this.changedIds = new Set([...this.before, ...this.after].map((entry) => entry.element.id));
    this.estimatedBytes = estimatedBytes([this.before, this.after, this.beforeCamera, this.afterCamera]);
  }

  execute(state: BoardData): BoardData {
    return this.apply(state, this.after, this.afterCamera);
  }

  undo(state: BoardData): BoardData {
    return this.apply(state, this.before, this.beforeCamera);
  }

  private apply(state: BoardData, entries: readonly IndexedElement[], camera?: Camera): BoardData {
    const elements = state.elements.filter((element) => !this.changedIds.has(element.id));
    for (const entry of entries) {
      elements.splice(Math.min(entry.index, elements.length), 0, deepClone(entry.element));
    }
    return { ...state, elements, camera: camera ? { ...camera } : state.camera };
  }

  collectAssetRefs(out: Set<string>): void {
    for (const entry of this.before) {
      if (entry.element.type === "image") out.add(entry.element.path);
    }
    for (const entry of this.after) {
      if (entry.element.type === "image") out.add(entry.element.path);
    }
  }
}

export class UpdateElementsCommand implements Command<BoardData> {
  readonly label: string;
  readonly estimatedBytes: number;
  private readonly before: BoardElement[];
  private readonly after: BoardElement[];

  constructor(before: readonly BoardElement[], after: readonly BoardElement[], label = t("cmd.transform")) {
    this.label = label;
    this.before = cloneElements(before);
    this.after = cloneElements(after);
    this.estimatedBytes = estimatedBytes([this.before, this.after]);
  }

  execute(state: BoardData): BoardData {
    return this.apply(state, this.after);
  }

  undo(state: BoardData): BoardData {
    return this.apply(state, this.before);
  }

  private apply(state: BoardData, replacements: readonly BoardElement[]): BoardData {
    const byId = new Map(replacements.map((element) => [element.id, element]));
    return {
      ...state,
      elements: state.elements.map((element) => {
        const replacement = byId.get(element.id);
        return replacement ? deepClone(replacement) : element;
      })
    };
  }

  collectAssetRefs(out: Set<string>): void {
    for (const element of this.before) {
      if (element.type === "image") out.add(element.path);
    }
    for (const element of this.after) {
      if (element.type === "image") out.add(element.path);
    }
  }
}

export interface IndexedElement {
  index: number;
  element: BoardElement;
}

export class DeleteElementsCommand implements Command<BoardData> {
  readonly label = t("cmd.delete");
  readonly estimatedBytes: number;
  private readonly entries: IndexedElement[];

  constructor(entries: readonly IndexedElement[]) {
    this.entries = entries.map((entry) => ({ index: entry.index, element: deepClone(entry.element) }));
    this.estimatedBytes = estimatedBytes(this.entries);
  }

  execute(state: BoardData): BoardData {
    const ids = new Set(this.entries.map((entry) => entry.element.id));
    return { ...state, elements: state.elements.filter((element) => !ids.has(element.id)) };
  }

  undo(state: BoardData): BoardData {
    const elements = [...state.elements];
    for (const entry of [...this.entries].sort((a, b) => a.index - b.index)) {
      elements.splice(Math.min(entry.index, elements.length), 0, deepClone(entry.element));
    }
    return { ...state, elements };
  }

  collectAssetRefs(out: Set<string>): void {
    for (const entry of this.entries) {
      if (entry.element.type === "image") out.add(entry.element.path);
    }
  }
}

export class InsertElementsCommand implements Command<BoardData> {
  // recordApplied() also accepts strokes already inserted by the input handler.
  private insertedIds: Set<string> | null = null;
  readonly label: string;
  readonly estimatedBytes: number;
  private readonly entries: IndexedElement[];

  constructor(entries: readonly IndexedElement[], label = t("cmd.insert")) {
    this.label = label;
    this.entries = entries.map((entry) => ({ index: entry.index, element: deepClone(entry.element) }));
    this.estimatedBytes = estimatedBytes(this.entries);
  }

  execute(state: BoardData): BoardData {
    const existing = new Set(state.elements.map((element) => element.id));
    const inserted = new Set<string>();
    const elements = [...state.elements];
    for (const entry of [...this.entries].sort((a, b) => a.index - b.index)) {
      if (!existing.has(entry.element.id)) {
        existing.add(entry.element.id);
        inserted.add(entry.element.id);
        elements.splice(Math.min(entry.index, elements.length), 0, deepClone(entry.element));
      }
    }
    this.insertedIds = inserted;
    return { ...state, elements };
  }

  undo(state: BoardData): BoardData {
    const ids = this.insertedIds ?? new Set(this.entries.map((entry) => entry.element.id));
    return { ...state, elements: state.elements.filter((element) => !ids.has(element.id)) };
  }

  collectAssetRefs(out: Set<string>): void {
    for (const entry of this.entries) {
      if (entry.element.type === "image") out.add(entry.element.path);
    }
  }
}

export class ReorderElementsCommand implements Command<BoardData> {
  readonly label = t("cmd.reorder");
  readonly estimatedBytes: number;

  constructor(private readonly beforeIds: readonly string[], private readonly afterIds: readonly string[]) {
    this.estimatedBytes = estimatedBytes([beforeIds, afterIds]);
  }

  execute(state: BoardData): BoardData {
    return this.apply(state, this.afterIds);
  }

  undo(state: BoardData): BoardData {
    return this.apply(state, this.beforeIds);
  }

  private apply(state: BoardData, order: readonly string[]): BoardData {
    const byId = new Map(state.elements.map((element) => [element.id, element]));
    const ordered = order.map((id) => byId.get(id)).filter((element): element is BoardElement => element !== undefined);
    const included = new Set(order);
    return { ...state, elements: [...ordered, ...state.elements.filter((element) => !included.has(element.id))] };
  }
}

export class UpdateBoardGroupsCommand implements Command<BoardData> {
  readonly estimatedBytes: number;
  readonly persistsToBoard = false;
  private readonly before: BoardGroupsMap | null;
  private readonly after: BoardGroupsMap | null;

  constructor(
    before: BoardGroupsMap | null,
    after: BoardGroupsMap | null,
    private readonly applyGroups: (groups: BoardGroupsMap | null) => void,
    readonly label: string
  ) {
    this.before = before ? deepClone(before) : null;
    this.after = after ? deepClone(after) : null;
    this.estimatedBytes = estimatedBytes([this.before, this.after]);
  }

  execute(state: BoardData): BoardData {
    this.applyGroups(this.after ? deepClone(this.after) : null);
    return { ...state };
  }

  undo(state: BoardData): BoardData {
    this.applyGroups(this.before ? deepClone(this.before) : null);
    return { ...state };
  }
}
