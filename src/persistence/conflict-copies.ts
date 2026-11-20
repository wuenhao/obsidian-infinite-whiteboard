import { cloneBoard } from "../model/board";
import { createBoardRevision } from "../model/revision";
import { BoardData } from "../model/types";
import { serializeBoard } from "./serialization";

export interface ConflictCopyResult {
  localPath: string | null;
  externalPath: string | null;
  failures: unknown[];
}

/** Preserve independently: failure to back up one branch must not skip the other. */
export async function preserveConflictCopies(request: {
  board: BoardData;
  localPath: string;
  externalPath: string;
  externalContent?: string;
  create(path: string, raw: string): Promise<void>;
}): Promise<ConflictCopyResult> {
  const result: ConflictCopyResult = { localPath: null, externalPath: null, failures: [] };
  const snapshot = cloneBoard(request.board);
  snapshot.updatedAt = new Date().toISOString();
  snapshot.revision = createBoardRevision();
  try {
    await request.create(request.localPath, serializeBoard(snapshot));
    result.localPath = request.localPath;
  } catch (error) { result.failures.push(error); }
  if (request.externalContent !== undefined) {
    try {
      await request.create(request.externalPath, request.externalContent);
      result.externalPath = request.externalPath;
    } catch (error) { result.failures.push(error); }
  }
  return result;
}
