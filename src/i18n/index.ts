import { EN } from "./en";
import { MessageKey, ZH } from "./zh";

export type { MessageKey };
export type LanguageSetting = "auto" | "zh" | "en";
export type ResolvedLocale = "zh" | "en";

let activeSetting: LanguageSetting = "auto";
let hostLocaleReader: (() => string | null | undefined) | null = null;

export function setHostLocaleReader(reader: (() => string | null | undefined) | null): void {
  hostLocaleReader = reader;
}

export function normalizeLocaleTag(tag: string | null | undefined): ResolvedLocale {
  const normalized = (tag ?? "").trim().toLowerCase();
  return normalized.startsWith("zh") ? "zh" : "en";
}

export function detectObsidianLocale(): ResolvedLocale {
  const candidates: Array<string | null | undefined> = [];
  try {
    if (hostLocaleReader) candidates.push(hostLocaleReader());
  } catch {
    // Ignore host API unavailability in minimal test stubs.
  }
  try {
    if (typeof window !== "undefined") {
      candidates.push(window.localStorage?.getItem("language"));
      const momentFn = (window as { moment?: { locale?: () => string } }).moment;
      if (typeof momentFn?.locale === "function") candidates.push(momentFn.locale());
    }
  } catch {
    // Ignore storage access restrictions.
  }
  try {
    if (typeof navigator !== "undefined") candidates.push(navigator.language);
  } catch {
    // Ignore navigator absence.
  }
  for (const tag of candidates) {
    if (typeof tag === "string" && tag.trim().length > 0) {
      return normalizeLocaleTag(tag);
    }
  }
  return "en";
}

export function resolveLocale(setting: LanguageSetting | undefined, hostTag?: string | null): ResolvedLocale {
  if (setting === "zh" || setting === "en") return setting;
  if (hostTag !== undefined) return normalizeLocaleTag(hostTag);
  return detectObsidianLocale();
}

export function setActiveLanguage(setting: LanguageSetting | undefined): ResolvedLocale {
  activeSetting = setting === "zh" || setting === "en" ? setting : "auto";
  return resolveLocale(activeSetting);
}

export function getActiveLanguageSetting(): LanguageSetting {
  return activeSetting;
}

export function getLocale(): ResolvedLocale {
  return resolveLocale(activeSetting);
}

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const dict = getLocale() === "zh" ? ZH : EN;
  const template = dict[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = vars[name];
    return value === undefined ? `{${name}}` : String(value);
  });
}
