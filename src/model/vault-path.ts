/** Persistent resources must stay portable and inside the Vault namespace. */
export function isVaultRelativePath(value: string): boolean {
  return value.length > 0 && !/[\\:\u0000-\u001f]/.test(value)
    && value.split("/").every(part => part !== "" && part !== "." && part !== "..");
}
