export interface AtomicTextStorage {
  process(update: (current: string) => string): Promise<string>;
}

export type AtomicBoardWriteResult =
  | { kind: "saved" }
  | { kind: "conflict"; externalContent: string }
  | { kind: "cancelled" };

class WriteConflict extends Error {
  constructor(readonly content: string) { super("Board changed before commit"); }
}
class WriteCancelled extends Error {}

/** The host owns the atomic boundary; this is not a cross-device transaction. */
export async function writeBoardIfUnchanged(
  storage: AtomicTextStorage,
  expectedContent: string,
  content: string,
  mayCommit: () => boolean
): Promise<AtomicBoardWriteResult> {
  try {
    await storage.process(current => {
      if (current !== expectedContent) throw new WriteConflict(current);
      if (!mayCommit()) throw new WriteCancelled();
      return content;
    });
    return { kind: "saved" };
  } catch (error) {
    if (error instanceof WriteConflict) return { kind: "conflict", externalContent: error.content };
    if (error instanceof WriteCancelled) return { kind: "cancelled" };
    throw error;
  }
}
