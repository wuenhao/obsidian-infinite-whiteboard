export interface SettingsWriteHooks {
  onSkipped?(): void;
  onSaved?(durationMs: number): void;
  onError?(error: unknown): void;
}

/**
 * Serialized settings writer that compares snapshots inside the write chain
 * so concurrent edits such as A -> B -> A never skip the final write, and
 * invalidates its last-saved cache whenever a write fails.
 */
export class SettingsWriteQueue<T> {
  private chain: Promise<void> = Promise.resolve();
  private lastSavedJson: string | null = null;

  initialize(savedJson: string | null): void {
    this.lastSavedJson = savedJson;
  }

  enqueue(
    snapshot: T,
    write: (snapshot: T) => Promise<void>,
    hooks?: SettingsWriteHooks
  ): Promise<void> {
    const nextJson = JSON.stringify(snapshot);
    const next = this.chain.catch(() => undefined).then(async () => {
      if (this.lastSavedJson !== null && nextJson === this.lastSavedJson) {
        hooks?.onSkipped?.();
        return;
      }
      const started = typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        await write(snapshot);
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        this.lastSavedJson = nextJson;
        hooks?.onSaved?.(Math.max(0, now - started));
      } catch (error) {
        // Invalidate cache after any write failure so subsequent retries always persist.
        this.lastSavedJson = null;
        hooks?.onError?.(error);
        throw error;
      }
    });
    this.chain = next;
    return next;
  }
}
