import { parseBoard } from "../model/board";
import { createBoardRevision } from "../model/revision";
import { referencedAssetPaths } from "../model/element-visitor";
import { isVaultRelativePath } from "../model/vault-path";
import { serializeBoard } from "./serialization";

export interface BundleStorage {
  readText(path: string): Promise<string>;
  readBinary(path: string): Promise<ArrayBuffer>;
  createFolder(path: string): Promise<void>;
  createText(path: string, contents: string): Promise<void>;
  createBinary(path: string, contents: ArrayBuffer): Promise<void>;
}

interface BundleFile { file: string; sha256: string; bytes: number }
interface BundleResource extends BundleFile { sourcePath: string }
export interface BoardBundleManifest {
  format: "infinite-whiteboard-backup";
  version: 1;
  sourcePath: string;
  board: BundleFile;
  resources: BundleResource[];
  missingPaths: string[];
  complete: boolean;
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
async function checksum(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("SHA-256 is unavailable; backup verification cannot proceed");
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const result = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(result), value => value.toString(16).padStart(2, "0")).join("");
}
function safePath(path: string): void { if (!isVaultRelativePath(path)) throw new Error("Unsafe bundle path"); }
function imagePaths(raw: string): string[] {
  return [...new Set(parseBoard(raw).elements.flatMap(referencedAssetPaths))];
}
async function verify(contents: ArrayBuffer | Uint8Array, entry: BundleFile): Promise<void> {
  if (contents.byteLength !== entry.bytes || await checksum(contents) !== entry.sha256) throw new Error(`Bundle checksum mismatch: ${entry.file}`);
}

/** Writes a new directory; incomplete packages remain clearly marked and recoverable. */
export async function createBoardBundle(storage: BundleStorage, request: { folder: string; sourcePath: string; raw: string }): Promise<BoardBundleManifest> {
  safePath(request.folder); safePath(request.sourcePath);
  const paths = imagePaths(request.raw);
  const boardBytes = encode(request.raw);
  const manifest: BoardBundleManifest = {
    format: "infinite-whiteboard-backup", version: 1, sourcePath: request.sourcePath,
    board: { file: "document.board", sha256: await checksum(boardBytes), bytes: boardBytes.byteLength },
    resources: [], missingPaths: [], complete: false
  };
  await storage.createFolder(request.folder);
  await storage.createFolder(`${request.folder}/assets`);
  await storage.createText(`${request.folder}/document.board`, request.raw);
  await verify(encode(await storage.readText(`${request.folder}/document.board`)), manifest.board);
  for (const [index, path] of paths.entries()) {
    try {
      const contents = await storage.readBinary(path);
      const extension = path.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10) || "bin";
      const file = `assets/${String(index).padStart(5, "0")}.${extension}`;
      const resource = { sourcePath: path, file, sha256: await checksum(contents), bytes: contents.byteLength };
      await storage.createBinary(`${request.folder}/${file}`, contents);
      await verify(await storage.readBinary(`${request.folder}/${file}`), resource);
      manifest.resources.push(resource);
    } catch { manifest.missingPaths.push(path); }
  }
  manifest.complete = manifest.missingPaths.length === 0;
  await storage.createText(`${request.folder}/manifest.json`, JSON.stringify(manifest, null, 2));
  if (await storage.readText(`${request.folder}/manifest.json`) !== JSON.stringify(manifest, null, 2)) throw new Error("Backup manifest verification failed");
  return manifest;
}

function readManifest(raw: string): BoardBundleManifest {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object") throw new Error("Invalid backup manifest");
  const manifest = value as BoardBundleManifest;
  if (manifest.format !== "infinite-whiteboard-backup" || manifest.version !== 1 || manifest.complete !== true
    || !Array.isArray(manifest.missingPaths) || manifest.missingPaths.length || !Array.isArray(manifest.resources)
    || typeof manifest.sourcePath !== "string" || !manifest.board || manifest.board.file !== "document.board") throw new Error("Unsupported or incomplete backup");
  safePath(manifest.sourcePath);
  const sources = new Set<string>(), files = new Set<string>();
  for (const entry of [manifest.board, ...manifest.resources]) {
    if (!entry || typeof entry.file !== "string" || typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256)
      || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || files.has(entry.file)) throw new Error("Invalid bundle resource metadata");
    safePath(entry.file); files.add(entry.file);
  }
  for (const resource of manifest.resources) {
    if (typeof resource.sourcePath !== "string" || sources.has(resource.sourcePath) || !resource.file.startsWith("assets/")) throw new Error("Invalid bundle resource mapping");
    safePath(resource.sourcePath); sources.add(resource.sourcePath);
  }
  return manifest;
}

/** Restores only into a new directory; validation completes before creating it. */
export async function restoreBoardBundle(storage: BundleStorage, folder: string, destination: string): Promise<string> {
  safePath(folder); safePath(destination);
  const manifest = readManifest(await storage.readText(`${folder}/manifest.json`));
  const original = await storage.readText(`${folder}/document.board`);
  await verify(encode(original), manifest.board);
  const paths = imagePaths(original);
  const bySource = new Map(manifest.resources.map(resource => [resource.sourcePath, resource]));
  if (paths.length !== bySource.size || paths.some(path => !bySource.has(path))) throw new Error("Backup has missing or unrelated resources");
  // Verify one resource at a time to avoid retaining every decoded image at once.
  for (const resource of manifest.resources) await verify(await storage.readBinary(`${folder}/${resource.file}`), resource);
  await storage.createFolder(destination);
  await storage.createFolder(`${destination}/assets`);
  for (const resource of manifest.resources) {
    const contents = await storage.readBinary(`${folder}/${resource.file}`);
    await verify(contents, resource);
    await storage.createBinary(`${destination}/${resource.file}`, contents);
    await verify(await storage.readBinary(`${destination}/${resource.file}`), resource);
  }
  const board = parseBoard(original);
  for (const element of board.elements) if (element.type === "image") {
    const resource = bySource.get(element.path);
    if (!resource) throw new Error("Unmapped restored resource");
    element.path = `${destination}/${resource.file}`;
  }
  board.revision = createBoardRevision();
  const path = `${destination}/Restored.board`;
  const content = serializeBoard(board);
  await storage.createText(path, content);
  if (await storage.readText(path) !== content) throw new Error("Restored board verification failed");
  return path;
}
