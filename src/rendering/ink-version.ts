// v6 readers accept opaque IDs. Keep the renderer version through re-keying
// without adding a brush enum that would break older readers.
const PAPER_PREFIX = "stroke-ink-p1-";

export function isPaperStroke(id: string): boolean {
  return id.startsWith(PAPER_PREFIX);
}

export function versionStrokeId(id: string, paper: boolean): string {
  return paper ? PAPER_PREFIX + id : id;
}
