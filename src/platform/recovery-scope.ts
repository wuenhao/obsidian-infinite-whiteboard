import { App } from "obsidian";
import { makeId } from "../model/board";

export const VAULT_SCOPE_STORAGE_KEY = "infinite-board.recovery.vault-scope.v1";

export interface VaultScopeResult {
  readonly vaultScope: string | null;
  readonly persistentCapable: boolean;
  readonly reason?: string;
}

interface ObsidianLocalStorageApp {
  loadLocalStorage?(key: string): unknown;
  saveLocalStorage?(key: string, value: unknown): void;
}

function generateOpaqueScopeId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall back to makeId below.
  }
  return makeId("vscope");
}

/**
 * Resolves a random, Vault-scoped opaque identifier via Obsidian's per-Vault
 * localStorage API (1.8.7+). Never derives identity from Vault name, file path,
 * or undocumented internal fields.
 */
export function resolveVaultRecoveryScope(app: App): VaultScopeResult {
  const host = app as unknown as ObsidianLocalStorageApp;
  if (typeof host.loadLocalStorage !== "function" || typeof host.saveLocalStorage !== "function") {
    return { vaultScope: null, persistentCapable: false, reason: "unsupported-host-storage" };
  }
  try {
    const existing = host.loadLocalStorage(VAULT_SCOPE_STORAGE_KEY);
    if (typeof existing === "string" && existing.trim().length > 0) {
      return { vaultScope: existing.trim(), persistentCapable: true };
    }
    const candidate = generateOpaqueScopeId();
    host.saveLocalStorage(VAULT_SCOPE_STORAGE_KEY, candidate);
    const reread = host.loadLocalStorage(VAULT_SCOPE_STORAGE_KEY);
    if (typeof reread === "string" && reread.trim().length > 0) {
      return { vaultScope: reread.trim(), persistentCapable: true };
    }
    return { vaultScope: null, persistentCapable: false, reason: "scope-verify-failed" };
  } catch {
    return { vaultScope: null, persistentCapable: false, reason: "scope-storage-error" };
  }
}

export function hasIndexedDbSupport(): boolean {
  try {
    return typeof globalThis.indexedDB !== "undefined" && typeof globalThis.indexedDB.open === "function";
  } catch {
    return false;
  }
}
