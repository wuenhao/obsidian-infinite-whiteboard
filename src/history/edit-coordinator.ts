import { BoardData } from "../model/types";
import { BoardHistory } from "./board-history";
import { Command } from "./command-history";

/** Shared permission/history boundary for completed persistent edits. No per-point work. */
export class BoardEditCoordinator {
  constructor(private readonly allowed: () => boolean, private readonly history: BoardHistory) {}

  submit(board: BoardData, command: Command<BoardData>, alreadyApplied = false): BoardData | null {
    if (!this.allowed()) return null;
    const next = alreadyApplied ? board : command.execute(board);
    this.history.recordApplied(command);
    return next;
  }
}
