/**
 * Cross-window, popout-window, iframe, and Node-test safe DOM guards.
 * Avoids `instanceof Node`/`Element` (fails across realms) and bare `document`.
 */
export function isDomNode(value: unknown): value is Node {
  return Boolean(value && typeof value === "object" && typeof (value as Node).nodeType === "number");
}

export function isDomElement(value: unknown): value is Element {
  return Boolean(value && typeof value === "object" && (value as Node).nodeType === 1);
}

export function isHtmlButton(value: unknown): value is HTMLButtonElement {
  return isDomElement(value) && value.tagName === "BUTTON";
}

export function resolveDocument(node?: { ownerDocument?: Document | null } | null): Document | null {
  if (node?.ownerDocument) return node.ownerDocument;
  if (typeof activeDocument !== "undefined") return activeDocument;
  if (typeof window !== "undefined" && window.document) return window.document;
  return null;
}
