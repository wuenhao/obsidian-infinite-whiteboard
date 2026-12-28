/**
 * Plugin/Vault-wide registry of in-flight image imports and recovery sessions.
 * Protects newly written attachment paths across ALL open views from the moment
 * before createBinary() runs until InsertElementsCommand commits or aborts.
 */
export class InFlightAssetRegistry {
  private readonly activeTokens = new Set<symbol>();
  private readonly pathRefCounts = new Map<string, number>();
  private mutVersion = 0;

  get version(): number {
    return this.mutVersion;
  }

  beginImport(): symbol {
    const token = Symbol("in-flight-import");
    this.activeTokens.add(token);
    this.mutVersion += 1;
    return token;
  }

  endImport(token: symbol): void {
    if (this.activeTokens.delete(token)) {
      this.mutVersion += 1;
    }
  }

  protectPath(path: string): () => void {
    this.pathRefCounts.set(path, (this.pathRefCounts.get(path) ?? 0) + 1);
    this.mutVersion += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = (this.pathRefCounts.get(path) ?? 1) - 1;
      if (next <= 0) this.pathRefCounts.delete(path);
      else this.pathRefCounts.set(path, next);
      this.mutVersion += 1;
    };
  }

  hasActiveImports(): boolean {
    return this.activeTokens.size > 0;
  }

  isProtected(path: string): boolean {
    return (this.pathRefCounts.get(path) ?? 0) > 0;
  }

  snapshotPaths(): Set<string> {
    return new Set(this.pathRefCounts.keys());
  }
}
