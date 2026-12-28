export interface NotePreview {
  title: string;
  excerpt: string;
  missing: boolean;
}

const MAX_EXCERPT_LENGTH = 260;

export function buildNoteExcerpt(content: string): string {
  const withoutFrontmatter = content.replace(/^---[\s\S]*?---(?:\r?\n|$)/, "");
  const cleaned = withoutFrontmatter
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/!\[\[[^\]]+\]\]/g, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/^[-*+]\s+/gm, "• ")
    .replace(/[*_~]+/g, "")
    .replace(/\r?\n{2,}/g, "\n")
    .trim();
  if (cleaned.length <= MAX_EXCERPT_LENGTH) return cleaned;
  return `${cleaned.slice(0, MAX_EXCERPT_LENGTH).trimEnd()}…`;
}

export function noteBaseTitle(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.endsWith(".md") ? name.slice(0, -3) : name;
}
