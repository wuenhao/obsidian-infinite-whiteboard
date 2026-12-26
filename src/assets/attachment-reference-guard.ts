import { App, TFile } from "obsidian";
import { parseBoard } from "../model/board";
import { referencedAssetPaths } from "../model/element-visitor";
import { BoardData } from "../model/types";
import { UnsavedBoardRecovery } from "../persistence/unsaved-recovery";

export interface FileStatIdentity {
  readonly path: string;
  readonly mtime: number | undefined;
  readonly size: number | undefined;
}

export interface ConfirmedAttachmentCandidate {
  readonly path: string;
  readonly entry: TFile;
  readonly identity: FileStatIdentity;
}

export function captureFileIdentity(file: TFile): FileStatIdentity {
  return {
    path: file.path,
    mtime: file.stat?.mtime,
    size: file.stat?.size
  };
}

/** B4-03: freeze exact TFile object references + stat metadata before confirmation UI opens. */
export function captureAttachmentCandidates(app: App, paths: readonly string[]): ConfirmedAttachmentCandidate[] {
  const out: ConfirmedAttachmentCandidate[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    if (seen.has(path)) continue;
    seen.add(path);
    const entry = app.vault.getAbstractFileByPath(path);
    if (entry instanceof TFile) {
      out.push({ path, entry, identity: captureFileIdentity(entry) });
    }
  }
  return out;
}

export function fileIdentityMatches(file: TFile, expected: FileStatIdentity, initialEntry?: TFile): boolean {
  if (initialEntry && file !== initialEntry) return false;
  return file.path === expected.path && file.stat?.mtime === expected.mtime && file.stat?.size === expected.size;
}

export function listSiblingBoardFiles(app: App, currentPath: string, boardExtension: string): TFile[] {
  if (typeof app.vault.getFiles !== "function") return [];
  const suffix = `.${boardExtension.toLowerCase()}`;
  return app.vault.getFiles().filter(
    (candidate) => candidate.path !== currentPath && candidate.path.toLowerCase().endsWith(suffix)
  );
}

export function computeSiblingBoardStamp(files: readonly TFile[]): string {
  return files
    .map((entry) => `${entry.path}:${entry.stat?.mtime ?? ""}:${entry.stat?.size ?? ""}`)
    .sort()
    .join("\n");
}

function normalizedBasename(path: string): string {
  const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return (slash >= 0 ? path.slice(slash + 1) : path).trim().toLowerCase();
}

export function collectOpenViewAssetRefs(
  app: App,
  viewType: string,
  excludeView?: unknown
): Set<string> {
  const refs = new Set<string>();
  const leaves = typeof app.workspace?.getLeavesOfType === "function"
    ? app.workspace.getLeavesOfType(viewType)
    : [];
  for (const leaf of leaves) {
    const view = leaf?.view as {
      getLiveAssetRefs?: () => Iterable<string>;
      getInFlightAssetRefs?: () => Iterable<string>;
      data?: BoardData;
    } | undefined;
    if (!view || view === excludeView) continue;
    if (typeof view.getLiveAssetRefs === "function") {
      for (const ref of view.getLiveAssetRefs()) refs.add(ref);
    } else if (Array.isArray(view.data?.elements)) {
      for (const element of view.data.elements) {
        for (const ref of referencedAssetPaths(element)) refs.add(ref);
      }
    }
    if (typeof view.getInFlightAssetRefs === "function") {
      for (const ref of view.getInFlightAssetRefs()) refs.add(ref);
    }
  }
  return refs;
}

export function hasAnyOpenViewActiveImport(app: App, viewType: string): boolean {
  const leaves = typeof app.workspace?.getLeavesOfType === "function"
    ? app.workspace.getLeavesOfType(viewType)
    : [];
  for (const leaf of leaves) {
    const view = leaf?.view as { hasActiveAssetOperations?: () => boolean } | undefined;
    if (typeof view?.hasActiveAssetOperations === "function" && view.hasActiveAssetOperations()) {
      return true;
    }
  }
  return false;
}

export function collectRecoverySnapshotAssetRefs(
  recovery?: UnsavedBoardRecovery
): { refs: Set<string>; ok: boolean } {
  const refs = new Set<string>();
  if (!recovery) return { refs, ok: true };
  for (const snapshot of recovery.list()) {
    try {
      const parsed = parseBoard(snapshot.raw);
      for (const element of parsed.elements) {
        for (const ref of referencedAssetPaths(element)) refs.add(ref);
      }
    } catch {
      return { refs, ok: false };
    }
  }
  return { refs, ok: true };
}

export function collectMarkdownProtectedRefs(
  app: App,
  candidates: readonly string[]
): Set<string> {
  const protectedPaths = new Set<string>();
  if (!candidates.length) return protectedPaths;
  const cache = app.metadataCache;
  if (!cache) return protectedPaths;

  const candidateSet = new Set(candidates);
  const candidateByBasename = new Map<string, string[]>();
  for (const candidate of candidates) {
    const base = normalizedBasename(candidate);
    const list = candidateByBasename.get(base);
    if (list) list.push(candidate);
    else candidateByBasename.set(base, [candidate]);
  }

  const resolved = cache.resolvedLinks;
  if (resolved && typeof resolved === "object") {
    for (const targets of Object.values(resolved)) {
      if (!targets || typeof targets !== "object") continue;
      for (const targetPath of Object.keys(targets)) {
        if (candidateSet.has(targetPath)) protectedPaths.add(targetPath);
      }
    }
  }

  const unresolved = cache.unresolvedLinks;
  if (unresolved && typeof unresolved === "object") {
    for (const targets of Object.values(unresolved)) {
      if (!targets || typeof targets !== "object") continue;
      for (const rawTarget of Object.keys(targets)) {
        const cleaned = rawTarget.split("|")[0].split("#")[0].trim().replace(/\\/g, "/");
        if (!cleaned) continue;
        if (candidateSet.has(cleaned)) {
          protectedPaths.add(cleaned);
          continue;
        }
        const base = normalizedBasename(cleaned);
        const matches = candidateByBasename.get(base);
        if (matches) {
          for (const match of matches) protectedPaths.add(match);
        }
      }
    }
  }

  return protectedPaths;
}
