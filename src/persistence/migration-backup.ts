import { isVaultRelativePath } from "../model/vault-path";

export interface MigrationBackupStorage {
  ensureFolder(path: string): Promise<void>;
  read(path: string): Promise<string | null>;
  create(path: string, contents: string): Promise<void>;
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

export async function ensureMigrationBackup(
  storage: MigrationBackupStorage,
  request: { filePath: string; raw: string; fromSchema: number; createId(): string }
): Promise<string> {
  if (!isVaultRelativePath(request.filePath)) throw new Error("Invalid migration source path");
  const folder = `${request.filePath}.backups`;
  await storage.ensureFolder(folder);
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
