import { isVaultRelativePath } from "../model/vault-path";

export interface MigrationBackupStorage {
  ensureFolder(path: string): Promise<void>;
  read(path: string): Promise<string | null>;
  create(path: string, contents: string): Promise<void>;
  readBinary?(path: string): Promise<ArrayBuffer | null>;
  createBinary?(path: string, contents: ArrayBuffer): Promise<void>;
}

function normalizePathSegments(path: string): string[] {
  return path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
}

/** Identifies immutable migration backups and bundle document.board files. */
export function isProtectedBackupBoardPath(
  path: string,
  hasSiblingManifest?: (manifestPath: string) => boolean
): boolean {
  const segments = normalizePathSegments(path);
  if (segments.length < 2) return false;
  const parents = segments.slice(0, -1);
  if (parents.some((segment) => segment.toLowerCase().endsWith(".board.backups"))) return true;
  const fileName = segments[segments.length - 1];
  if (fileName.toLowerCase() !== "document.board") return false;
  if (parents.some((segment) => segment === "Infinite Board Backups")) return true;
  const dir = parents.join("/");
  return Boolean(hasSiblingManifest?.(dir ? `${dir}/manifest.json` : "manifest.json"));
}

/** Chooses a safe writable folder outside backup directories for restore copies. */
export function restoreCopyParentFolder(filePath: string): string {
  const segments = normalizePathSegments(filePath);
  if (segments.length < 2) return "";
  const parents = segments.slice(0, -1);
  const backupIndex = parents.findIndex((segment) => segment.toLowerCase().endsWith(".board.backups"));
  if (backupIndex >= 0) return parents.slice(0, backupIndex).join("/");
  const bundleRootIndex = parents.findIndex((segment) => segment === "Infinite Board Backups");
  if (bundleRootIndex >= 0) return parents.slice(0, bundleRootIndex).join("/");
  if (segments[segments.length - 1].toLowerCase() === "document.board" && parents.length >= 1) {
    return parents.slice(0, -1).join("/");
  }
  return parents.join("/");
}

export function bytesEqual(a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array): boolean {
  const left = a instanceof Uint8Array ? a : new Uint8Array(a);
  const right = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/** Non-cryptographic lookup key; exact byte comparison is the authority. */
function contentKey(content: string): string {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < content.length; index++) {
    first = Math.imul(first ^ content.charCodeAt(index), 16777619);
    second = Math.imul(second, 33) ^ content.charCodeAt(index);
  }
  return `${content.length}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

function binaryContentKey(bytes: Uint8Array): string {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < bytes.byteLength; index++) {
    first = Math.imul(first ^ bytes[index], 16777619);
    second = Math.imul(second, 33) ^ bytes[index];
  }
  return `b${bytes.byteLength}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

export async function ensureMigrationBackup(
  storage: MigrationBackupStorage,
  request: { filePath: string; raw: string; rawBytes?: ArrayBuffer; fromSchema: number; createId(): string }
): Promise<string> {
  if (!isVaultRelativePath(request.filePath)) throw new Error("Invalid migration source path");
  const folder = `${request.filePath}.backups`;
  await storage.ensureFolder(folder);
  if (request.rawBytes && storage.readBinary && storage.createBinary) {
    const expectedBytes = new Uint8Array(request.rawBytes);
    const preferred = `${folder}/schema-${request.fromSchema}-${binaryContentKey(expectedBytes)}.board`;
    let path = preferred;
    const existing = await storage.readBinary(path);
    if (existing !== null && bytesEqual(existing, expectedBytes)) return path;
    if (existing !== null) path = `${folder}/schema-${request.fromSchema}-${request.createId()}.board`;
    const copy = expectedBytes.slice().buffer;
    try {
      await storage.createBinary(path, copy);
    } catch (error) {
      // Another view may have created the same immutable original concurrently.
      const concurrent = await storage.readBinary(path);
      if (concurrent === null || !bytesEqual(concurrent, expectedBytes)) throw error;
    }
    const readback = await storage.readBinary(path);
    if (readback === null || !bytesEqual(readback, expectedBytes)) throw new Error("Migration backup verification failed");
    return path;
  }
  const preferred = `${folder}/schema-${request.fromSchema}-${contentKey(request.raw)}.board`;
  let path = preferred;
  const existing = await storage.read(path);
  if (existing === request.raw) return path;
  if (existing !== null) path = `${folder}/schema-${request.fromSchema}-${request.createId()}.board`;
  try {
    await storage.create(path, request.raw);
  } catch (error) {
    // Another view may have created the same immutable original concurrently.
    if (await storage.read(path) !== request.raw) throw error;
  }
  if (await storage.read(path) !== request.raw) throw new Error("Migration backup verification failed");
  return path;
}
