export interface UnsavedBoardSnapshot {
  readonly key: string;
  readonly sourcePath: string;
  readonly raw: string;
  readonly capturedAt: string;
}

/** Emergency session memory only; never pretend this survives process exit. */
export class UnsavedBoardRecovery {
  private readonly snapshots = new Map<string, UnsavedBoardSnapshot>();

  get size(): number { return this.snapshots.size; }

  capture(key: string, sourcePath: string, raw: string): void {
    this.snapshots.set(key, Object.freeze({ key, sourcePath, raw, capturedAt: new Date().toISOString() }));
  }

  list(): readonly UnsavedBoardSnapshot[] { return [...this.snapshots.values()]; }

  /** Clear only the exact snapshot that was successfully written and verified. */
  complete(snapshot: UnsavedBoardSnapshot): boolean {
    if (this.snapshots.get(snapshot.key) !== snapshot) return false;
    return this.snapshots.delete(snapshot.key);
  }
}
