export const GITHUB_ISSUES_NEW_URL = "https://github.com/wuenhao/obsidian-infinite-whiteboard/issues/new";
export const DIAG_LAST_ERRORS_STORAGE_KEY = "infinite-board.diag.last-errors.v1";

export type DiagnosticCategory =
  | "lifecycle"
  | "tool"
  | "edit"
  | "text"
  | "crop"
  | "shape"
  | "save"
  | "sync"
  | "recovery"
  | "asset"
  | "export"
  | "ui"
  | "perf"
  | "error";

export interface PluginDiagnosticEntry {
  seq: number;
  atIso: string;
  relMs: number;
  category: DiagnosticCategory;
  event: string;
  detail: string;
  repeats?: number;
}

export interface PersistedDiagnosticIssue {
  atIso: string;
  category: string;
  event: string;
  detail: string;
}

export interface DiagnosticReportSections {
  startedAt: string;
  environment: Readonly<Record<string, string | number | boolean>>;
  boardAndStorage: Readonly<Record<string, string | number | boolean>>;
  syncAndWrites?: Readonly<Record<string, string | number | boolean>>;
  performance: Readonly<Record<string, string | number | boolean>>;
  input: Readonly<Record<string, string | number | boolean>>;
  previousSessionErrors?: readonly string[];
  inputTraceLines: readonly string[];
}

export function classifyDiagnosticError(error: unknown): string {
  const rawName = error instanceof Error ? error.name : "Error";
  const name = /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(rawName) ? rawName : "Error";
  const rawCode = (error && typeof error === "object" && "code" in error)
    ? (error as { code?: unknown }).code
    : undefined;
  const code = typeof rawCode === "string" && /^[A-Z0-9_]{2,24}$/.test(rawCode) ? rawCode : "";
  const msg = error instanceof Error
    ? error.message
    : (typeof error === "string" ? error : "");
  let category = "unclassified";
  if (/quota|storage full|disk full|enospc/i.test(msg)) category = "quota-exceeded";
  else if (/json|unexpected token|unexpected end|parse/i.test(msg)) category = "json-parse";
  else if (/network|fetch|offline|econn|enet/i.test(msg)) category = "network";
  else if (/permission|denied|notallowed|eacces|eperm/i.test(msg)) category = "permission-denied";
  else if (/not found|enoent|missing/i.test(msg)) category = "not-found";
  else if (/timeout|timed out|etimedout/i.test(msg)) category = "timeout";
  else if (/readback|verification|verify/i.test(msg)) category = "verify-failed";
  else if (/conflict/i.test(msg)) category = "conflict";
  else if (/backup/i.test(msg)) category = "backup-failed";
  else if (/clipboard/i.test(msg)) category = "clipboard-failed";
  else if (/abort/i.test(msg)) category = "aborted";
  return code ? `${name}:${code}:${category}` : `${name}:${category}`;
}

function redactPathsAndEmails(text: string): string {
  return text
    .replace(/[A-Za-z]:\\(?:[^"'`\r\n]*?\.(?:board|md|json|png|jpe?g|webp|pdf|canvas)|[^\s"'`\r\n]+)/gi, "<local-path>")
    .replace(/\/(?:Users|home|Volumes|storage|var|private|mnt|sdcard)\/(?:[^"'`\r\n]*?\.(?:board|md|json|png|jpe?g|webp|pdf|canvas)|[^\s"'`\r\n]+)/gi, "<local-path>")
    .replace(/(^|[|:=("'[])[^\r\n"'`(=:|[\]]*[\\/][^\r\n"'`|]*?\.(?:board|md|json|png|jpe?g|webp|pdf|canvas)/gi, "$1<vault-path>")
    .replace(/[^\s"'`/\\]+\.board(?=$|[\s"'`),:;])/gi, "<board-file>")
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, "<email>");
}

export function redactDiagnosticText(raw: string): string {
  // Collapse whitespace, redact local/vault paths (including spaces and CJK names) & emails, and bound length.
  return redactPathsAndEmails(raw.replace(/\s+/g, " ")).trim().slice(0, 180);
}

function sanitizeDetail(raw: string): string {
  return redactDiagnosticText(raw);
}

export function formatShareableIssueReport(rawReport: string, promptLine?: string): string {
  const safeBody = rawReport
    .split(/\r?\n/)
    .map((line) => redactPathsAndEmails(line))
    .join("\n")
    .trim();
  const header = promptLine ? `${promptLine.trim()}\n\n` : "";
  return `${header}\`\`\`text\n${safeBody}\n\`\`\``;
}

/**
 * Bounded, always-on, zero-PII ring buffer capturing plugin-wide diagnostic
 * events across Mac, Windows, iPad, iPhone, and Android. Never call from
 * high-frequency pointermove loops; use InputFlightRecorder for raw stylus traces.
 */
export class PluginDiagnosticsLog {
  private entries: PluginDiagnosticEntry[] = [];
  private nextIndex = 0;
  private sequence = 0;
  private startedAtIso = new Date().toISOString();
  private startedAtMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  private categoryCounts = new Map<DiagnosticCategory, number>();
  private stickyIssues: PluginDiagnosticEntry[] = [];
  private mirrorTarget: { log: PluginDiagnosticsLog; tag: string } | null = null;
  errorCount = 0;
  lastError = "none";
  saveSuccessCount = 0;
  saveErrorCount = 0;
  lastSaveError = "none";
  settingsSaveCount = 0;
  settingsSaveSkippedCount = 0;
  externalModifyCount = 0;
  externalModifyIgnoredCount = 0;
  externalReloadCount = 0;
  conflictCount = 0;
  cameraChangesSuppressed = 0;
  lastWriteReason = "none";

  constructor(private readonly limit = 300, private readonly stickyLimit = 20) {}

  get size(): number {
    return this.entries.length;
  }

  get stickySize(): number {
    return this.stickyIssues.length;
  }

  get startedAt(): string {
    return this.startedAtIso;
  }

  setMirror(target: PluginDiagnosticsLog | null, tag = ""): void {
    this.mirrorTarget = target && target !== this ? { log: target, tag: sanitizeDetail(tag).slice(0, 16) } : null;
  }

  record(category: DiagnosticCategory, event: string, detail = ""): void {
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const relMs = Math.max(0, nowMs - this.startedAtMs);
    const cleanEvent = sanitizeDetail(event);
    const cleanDetail = sanitizeDetail(detail);
    this.categoryCounts.set(category, (this.categoryCounts.get(category) ?? 0) + 1);
    if (category === "error") {
      this.errorCount += 1;
      this.lastError = cleanDetail ? `${cleanEvent}: ${cleanDetail}` : cleanEvent;
    } else if (category === "save") {
      if (cleanEvent === "save-ok") this.saveSuccessCount += 1;
      else if (cleanEvent === "settings-save-ok") this.settingsSaveCount += 1;
      else if (cleanEvent === "conflict-detected") this.conflictCount += 1;
      else if (cleanEvent === "save-fail") {
        this.saveErrorCount += 1;
        this.lastSaveError = cleanDetail || "save-fail";
      }
    } else if (category === "sync") {
      if (cleanEvent === "external-reload") {
        this.externalModifyCount += 1;
        this.externalReloadCount += 1;
      } else if (cleanEvent === "conflict-detected") {
        this.externalModifyCount += 1;
        this.conflictCount += 1;
      }
    }

    const isCritical =
      category === "error"
      || cleanEvent === "save-fail"
      || cleanEvent === "conflict-detected"
      || category === "recovery";

    // Consecutive burst folding (2s window): update in place to avoid evicting history.
    const latest = this.entries.length > 0
      ? this.entries[this.entries.length < this.limit ? this.entries.length - 1 : (this.nextIndex + this.limit - 1) % this.limit]
      : undefined;
    if (
      latest
      && latest.category === category
      && latest.event === cleanEvent
      && latest.detail === cleanDetail
      && relMs - latest.relMs <= 2000
    ) {
      latest.repeats = (latest.repeats ?? 1) + 1;
      latest.relMs = relMs;
      latest.atIso = new Date().toISOString();
    } else {
      const entry: PluginDiagnosticEntry = {
        seq: ++this.sequence,
        atIso: new Date().toISOString(),
        relMs,
        category,
        event: cleanEvent,
        detail: cleanDetail
      };
      if (this.entries.length < this.limit) {
        this.entries.push(entry);
      } else {
        this.entries[this.nextIndex] = entry;
        this.nextIndex = (this.nextIndex + 1) % this.limit;
      }
      if (isCritical) {
        this.stickyIssues.push(entry);
        if (this.stickyIssues.length > this.stickyLimit) this.stickyIssues.shift();
      }
    }

    if (this.mirrorTarget) {
      const tagPrefix = this.mirrorTarget.tag ? `[${this.mirrorTarget.tag}] ` : "";
      this.mirrorTarget.log.record(category, cleanEvent, `${tagPrefix}${cleanDetail}`.trim());
    }
  }

  exportSanitizedIssueTail(maxCount = 10): PersistedDiagnosticIssue[] {
    const slice = this.stickyIssues.slice(-Math.max(1, Math.min(20, maxCount)));
    return slice.map((entry) => ({
      atIso: entry.atIso,
      category: entry.category,
      event: entry.event,
      detail: entry.detail
    }));
  }

  recordSettingsSaveSkipped(): void {
    this.settingsSaveSkippedCount += 1;
  }

  recordExternalModifyIgnored(): void {
    this.externalModifyCount += 1;
    this.externalModifyIgnoredCount += 1;
  }

  recordCameraChangeWithoutWrite(): void {
    this.cameraChangesSuppressed += 1;
  }

  recordError(event: string, error: unknown): void {
    this.record("error", event, classifyDiagnosticError(error));
  }

  orderedEntries(maxCount?: number): PluginDiagnosticEntry[] {
    const ordered = this.entries.length < this.limit || this.nextIndex === 0
      ? [...this.entries]
      : this.entries.slice(this.nextIndex).concat(this.entries.slice(0, this.nextIndex));
    if (maxCount !== undefined && maxCount > 0 && ordered.length > maxCount) {
      return ordered.slice(ordered.length - maxCount);
    }
    return ordered;
  }

  orderedStickyIssues(): PluginDiagnosticEntry[] {
    return [...this.stickyIssues];
  }

  categorySummary(): string {
    if (this.categoryCounts.size === 0) return "none";
    return [...this.categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([cat, count]) => `${cat}=${count}`)
      .join(", ");
  }

  reset(): void {
    this.entries = [];
    this.stickyIssues = [];
    this.nextIndex = 0;
    this.sequence = 0;
    this.startedAtIso = new Date().toISOString();
    this.startedAtMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.categoryCounts.clear();
    this.errorCount = 0;
    this.lastError = "none";
    this.saveSuccessCount = 0;
    this.saveErrorCount = 0;
    this.lastSaveError = "none";
    this.settingsSaveCount = 0;
    this.settingsSaveSkippedCount = 0;
    this.externalModifyCount = 0;
    this.externalModifyIgnoredCount = 0;
    this.externalReloadCount = 0;
    this.conflictCount = 0;
    this.cameraChangesSuppressed = 0;
    this.lastWriteReason = "none";
  }

  private formatTimelineEntry(e: PluginDiagnosticEntry): string {
    const suffix = e.detail ? ` | ${e.detail}` : "";
    const repeatTag = e.repeats && e.repeats > 1 ? ` (×${e.repeats})` : "";
    return `${String(e.seq).padStart(4, "0")} +${(e.relMs / 1000).toFixed(2)}s [${e.category}] ${e.event}${suffix}${repeatTag}`;
  }

  formatReport(sections: DiagnosticReportSections): string {
    const fmt = (obj: Readonly<Record<string, string | number | boolean>>): string[] =>
      Object.entries(obj).map(([k, v]) => `${k}: ${v}`);
    const timeline = this.orderedEntries(120).map((e) => this.formatTimelineEntry(e));
    const sticky = this.stickyIssues.map((e) => this.formatTimelineEntry(e));
    const trace = sections.inputTraceLines.slice(-80);
    const lines = [
      "Infinite Whiteboard Diagnostic Report (v3)",
      `generatedAt: ${new Date().toISOString()}`,
      `sessionStartedAt: ${sections.startedAt}`,
      `eventSummary: ${this.categorySummary()}`,
      `errors: ${this.errorCount} (last=${this.lastError})`,
      "privacy: sanitized-diagnostics (no-board-content, paths-redacted, error-codes-only)",
      "",
      "[Environment & Config]",
      ...fmt(sections.environment),
      "",
      "[Board & Storage]",
      ...fmt(sections.boardAndStorage)
    ];
    if (sections.syncAndWrites) {
      lines.push("", "[Sync & Write Telemetry]", ...fmt(sections.syncAndWrites));
    }
    lines.push(
      "",
      "[Render & Performance]",
      ...fmt(sections.performance),
      "",
      "[Input & Apple Pencil]",
      ...fmt(sections.input)
    );
    if (sections.previousSessionErrors && sections.previousSessionErrors.length > 0) {
      lines.push("", "[Previous Session Critical Issues]", ...sections.previousSessionErrors);
    }
    if (sticky.length > 0) {
      lines.push("", "[Recent Critical Issues (Sticky)]", ...sticky);
    }
    lines.push(
      "",
      "[Plugin Event Timeline]",
      ...(timeline.length ? timeline : ["(no plugin events)"]),
      "",
      "[Input Flight Trace (tail)]",
      ...(trace.length ? trace : ["(no input trace)"])
    );
    return lines.join("\n");
  }
}
