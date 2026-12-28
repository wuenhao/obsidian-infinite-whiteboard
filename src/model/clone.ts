/**
 * Cross-platform deep clone helper that falls back cleanly on older WebViews
 * where `globalThis.structuredClone` may be unavailable.
 */
export function deepClone<T>(value: T): T {
  return typeof globalThis.structuredClone === "function"
    ? globalThis.structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}
