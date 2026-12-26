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
  read?(path: string): Promise<string>;
}): Promise<ConflictCopyResult> {
  const result: ConflictCopyResult = { localPath: null, externalPath: null, failures: [] };
  const snapshot = cloneBoard(request.board);
  snapshot.updatedAt = new Date().toISOString();
  snapshot.revision = createBoardRevision();
  const localRaw = serializeBoard(snapshot);
  try {
    await request.create(request.localPath, localRaw);
    if (request.read) {
      const readback = await request.read(request.localPath);
      if (readback !== localRaw) throw new Error("Local conflict copy readback verification failed");
    }
    result.localPath = request.localPath;
  } catch (error) { result.failures.push(error); }
  if (request.externalContent !== undefined) {
    try {
      await request.create(request.externalPath, request.externalContent);
      if (request.read) {
        const readback = await request.read(request.externalPath);
        if (readback !== request.externalContent) throw new Error("External conflict copy readback verification failed");
      }
      result.externalPath = request.externalPath;
    } catch (error) { result.failures.push(error); }
  }
  return result;
}
