import { App, TFile } from "obsidian";
import { buildNoteExcerpt, NotePreview, noteBaseTitle } from "./note-excerpt";

export { buildNoteExcerpt, noteBaseTitle };
export type { NotePreview };

const MAX_CACHE_ENTRIES = 64;

export class NotePreviewCache {
  private readonly cache = new Map<string, NotePreview>();
  private readonly pending = new Set<string>();
  private readonly pathVersions = new Map<string, number>();
  private generation = 0;
  private notifyTimer = 0;

  constructor(
    private readonly app: App,
    private readonly onLoaded: () => void
  ) {}

  get(path: string): NotePreview | undefined {
    return this.cache.get(path);
  }

  ensure(path: string): NotePreview | undefined {
    const cached = this.cache.get(path);
    if (cached) return cached;
    if (this.pending.has(path)) return undefined;
    const entry = this.app.vault.getAbstractFileByPath(path);
    if (!(entry instanceof TFile)) {
      const missing: NotePreview = { title: noteBaseTitle(path), excerpt: "", missing: true };
      this.set(path, missing);
      return missing;
    }
    const startGen = this.generation;
    const startPathVer = this.pathVersions.get(path) ?? 0;
    this.pending.add(path);
    void this.app.vault.cachedRead(entry).then(
      (content) => {
        if (this.generation !== startGen || (this.pathVersions.get(path) ?? 0) !== startPathVer) return;
        this.pending.delete(path);
        this.set(path, {
          title: entry.basename,
          excerpt: buildNoteExcerpt(content),
          missing: false
        });
        this.scheduleNotify();
      },
      () => {
        if (this.generation !== startGen || (this.pathVersions.get(path) ?? 0) !== startPathVer) return;
        this.pending.delete(path);
        this.set(path, { title: entry.basename, excerpt: "", missing: true });
        this.scheduleNotify();
      }
    );
    return undefined;
  }

  invalidate(path: string): void {
    this.cache.delete(path);
    this.pending.delete(path);
    this.pathVersions.set(path, (this.pathVersions.get(path) ?? 0) + 1);
  }

  clear(): void {
    this.generation += 1;
    if (this.notifyTimer) window.clearTimeout(this.notifyTimer);
    this.notifyTimer = 0;
    this.pathVersions.clear();
    this.cache.clear();
    this.pending.clear();
  }

  private set(path: string, preview: NotePreview): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(path, preview);
  }

  private scheduleNotify(): void {
    if (this.notifyTimer) return;
    this.notifyTimer = window.setTimeout(() => {
      this.notifyTimer = 0;
      this.onLoaded();
    }, 40);
  }
}
