/** Persistent resources must stay portable and inside the Vault namespace. */
export function isVaultRelativePath(value: string): boolean {
  if (value.length === 0) return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || value[i] === "\\" || value[i] === ":") return false;
  }
  return value.split("/").every(part => part !== "" && part !== "." && part !== "..");
}
