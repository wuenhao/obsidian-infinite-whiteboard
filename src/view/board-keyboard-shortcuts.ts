import { Tool } from "../model/types";

export interface BoardShortcutActions {
  isTextEditing?(): boolean;
  isInsertMenuOpen?(): boolean;
  hideInsertMenu?(): void;
  isShapeBarOpen?(): boolean;
  hideShapeBar?(): void;
  isConnectModeActive?(): boolean;
  cancelConnectMode?(): void;
  quickAddRight?(): boolean;
  editSelectedText?(): boolean;
  stepSelectionFontSize?(direction: 1 | -1): void;
  hasSelection(): boolean;
  hasClipboard(): boolean;
  isBoardMenuOpen(): boolean;
  hideBoardMenu(): void;
  isPaperMenuOpen?(): boolean;
  hidePaperMenu?(): void;
  undo(): void;
  redo(): void;
  duplicateSelection(): void;
  copySelection(): void;
  pasteCopiedElements(): void;
  groupSelection(): void;
  ungroupSelection(): void;
  deleteSelection(): void;
  clearSelection(): void;
  setTool(tool: Tool): void;
}

const TOOL_KEY_MAP: Record<string, Tool> = {
  "1": "select",
  "2": "hand",
  "3": "ballpoint",
  "4": "pen",
  "5": "highlighter",
  "6": "laser",
  "7": "eraser"
};

export function handleBoardKeyDown(event: KeyboardEvent, actions: BoardShortcutActions): void {
  const target = event.target as HTMLElement | null;
  if (
    event.defaultPrevented ||
    actions.isTextEditing?.() ||
    event.isComposing ||
    target?.tagName === "TEXTAREA" ||
    target?.tagName === "INPUT" ||
    target?.isContentEditable
  ) {
    return;
  }
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && key === "z") {
    event.preventDefault();
    event.shiftKey ? actions.redo() : actions.undo();
  } else if (command && key === "y") {
    event.preventDefault();
    actions.redo();
  } else if (command && key === "d" && actions.hasSelection()) {
    event.preventDefault();
    actions.duplicateSelection();
  } else if (command && key === "c" && actions.hasSelection()) {
    event.preventDefault();
    actions.copySelection();
  } else if (command && key === "v" && actions.hasClipboard()) {
    event.preventDefault();
    actions.pasteCopiedElements();
  } else if (command && key === "g" && actions.hasSelection()) {
    event.preventDefault();
    if (event.shiftKey) actions.ungroupSelection();
    else actions.groupSelection();
  } else if (command && event.shiftKey && actions.hasSelection() && (event.key === ">" || event.key === ".")) {
    event.preventDefault();
    actions.stepSelectionFontSize?.(1);
  } else if (command && event.shiftKey && actions.hasSelection() && (event.key === "<" || event.key === ",")) {
    event.preventDefault();
    actions.stepSelectionFontSize?.(-1);
  } else if ((event.key === "Delete" || event.key === "Backspace") && actions.hasSelection()) {
    event.preventDefault();
    actions.deleteSelection();
  } else if (event.key === "Escape") {
    if (actions.isConnectModeActive?.()) {
      actions.cancelConnectMode?.();
      return;
    }
    if (actions.isInsertMenuOpen?.()) {
      actions.hideInsertMenu?.();
      return;
    }
    if (actions.isPaperMenuOpen?.()) {
      actions.hidePaperMenu?.();
      return;
    }
    if (actions.isBoardMenuOpen()) {
      actions.hideBoardMenu();
      return;
    }
    if (actions.hasSelection()) {
      actions.clearSelection();
      return;
    }
    if (actions.isShapeBarOpen?.()) {
      actions.hideShapeBar?.();
      return;
    }
    actions.clearSelection();
  } else if (event.key === "Tab" && !command && !event.shiftKey && !event.altKey && !event.repeat && actions.quickAddRight?.()) {
    event.preventDefault();
  } else if ((event.key === "Enter" || event.key === "F2") && !command && !event.shiftKey && actions.editSelectedText?.()) {
    event.preventDefault();
  } else {
    const tool = TOOL_KEY_MAP[event.key];
    if (tool) actions.setTool(tool);
  }
}
