import { BoardData } from "../model/types";
import { BoardHistory } from "./board-history";
import { Command } from "./command-history";

/** Shared permission/history boundary for completed persistent edits and history replay. */
export class BoardEditCoordinator {
  constructor(private readonly allowed: () => boolean, private readonly history: BoardHistory) {}

  submit(board: BoardData, command: Command<BoardData>, alreadyApplied = false): BoardData | null {
    if (!this.allowed()) return null;
    const next = alreadyApplied ? board : command.execute(board);
    this.history.recordApplied(command);
    return next;
  }

  peekUndoPersistsToBoard(): boolean {
    return this.history.peekUndoPersistsToBoard();
  }

  peekRedoPersistsToBoard(): boolean {
    return this.history.peekRedoPersistsToBoard();
  }

  undo(board: BoardData): BoardData | null {
    if (!this.allowed()) return null;
    const previous = this.history.undo(board);
    return previous === board ? null : previous;
  }

  redo(board: BoardData): BoardData | null {
    if (!this.allowed()) return null;
    const next = this.history.redo(board);
    return next === board ? null : next;
  }
}
