export type DiagnosticCategory =
  | "lifecycle"
  | "tool"
  | "edit"
  | "text"
  | "crop"
  | "shape"
  | "save"
  | "asset"
  | "export"
  | "ui"
  | "error";

export interface PluginDiagnosticEntry {
  seq: number;
  atIso: string;
  relMs: number;
  category: DiagnosticCategory;
  event: string;
  detail: string;
}

export interface DiagnosticReportSections {
  startedAt: string;
  environment: Readonly<Record<string, string | number | boolean>>;
  boardAndStorage: Readonly<Record<string, string | number | boolean>>;
  performance: Readonly<Record<string, string | number | boolean>>;
  input: Readonly<Record<string, string | number | boolean>>;
  inputTraceLines: readonly string[];
}

function sanitizeDetail(raw: string): string {
  // Strip any accidental multi-line dumps and clamp length to keep memory & clipboard bounded.
  return raw.replace(/\s+/g, " ").trim().slice(0, 180);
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
  errorCount = 0;
  lastError = "none";
  saveSuccessCount = 0;
  saveErrorCount = 0;
  lastSaveError = "none";

  constructor(private readonly limit = 300) {}

  get size(): number {
    return this.entries.length;
  }

  get startedAt(): string {
    return this.startedAtIso;
  }

  record(category: DiagnosticCategory, event: string, detail = ""): void {
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const entry: PluginDiagnosticEntry = {
      seq: ++this.sequence,
      atIso: new Date().toISOString(),
      relMs: Math.max(0, nowMs - this.startedAtMs),
      category,
      event: sanitizeDetail(event),
      detail: sanitizeDetail(detail)
    };
    this.categoryCounts.set(category, (this.categoryCounts.get(category) ?? 0) + 1);
    if (category === "error") {
      this.errorCount += 1;
      this.lastError = entry.detail ? `${entry.event}: ${entry.detail}` : entry.event;
    } else if (category === "save") {
      if (event === "save-ok") this.saveSuccessCount += 1;
      else if (event === "save-fail") {
        this.saveErrorCount += 1;
        this.lastSaveError = entry.detail || "save-fail";
      }
    }
    if (this.entries.length < this.limit) {
      this.entries.push(entry);
      return;
    }
    this.entries[this.nextIndex] = entry;
    this.nextIndex = (this.nextIndex + 1) % this.limit;
  }

  recordError(event: string, error: unknown): void {
    const msg = error instanceof Error
      ? `${error.name}: ${error.message}`
      : (typeof error === "string" || typeof error === "number" || typeof error === "boolean" ? String(error) : "unknown");
    this.record("error", event, msg);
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

  categorySummary(): string {
    if (this.categoryCounts.size === 0) return "none";
    return [...this.categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([cat, count]) => `${cat}=${count}`)
      .join(", ");
  }

  reset(): void {
    this.entries = [];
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
  }

  formatReport(sections: DiagnosticReportSections): string {
    const fmt = (obj: Readonly<Record<string, string | number | boolean>>): string[] =>
      Object.entries(obj).map(([k, v]) => `${k}: ${v}`);
    const timeline = this.orderedEntries(120).map((e) => {
      const suffix = e.detail ? ` | ${e.detail}` : "";
      return `${String(e.seq).padStart(4, "0")} +${(e.relMs / 1000).toFixed(2)}s [${e.category}] ${e.event}${suffix}`;
    });
    const trace = sections.inputTraceLines.slice(-80);
    return [
      "Infinite Whiteboard Diagnostic Report (v2)",
      `generatedAt: ${new Date().toISOString()}`,
      `sessionStartedAt: ${sections.startedAt}`,
      `eventSummary: ${this.categorySummary()}`,
      `errors: ${this.errorCount} (last=${this.lastError})`,
      "",
      "[Environment & Config]",
      ...fmt(sections.environment),
      "",
      "[Board & Storage]",
      ...fmt(sections.boardAndStorage),
      "",
      "[Render & Performance]",
      ...fmt(sections.performance),
      "",
      "[Input & Apple Pencil]",
      ...fmt(sections.input),
      "",
      "[Plugin Event Timeline]",
      ...(timeline.length ? timeline : ["(no plugin events)"]),
      "",
      "[Input Flight Trace (tail)]",
      ...(trace.length ? trace : ["(no input trace)"])
    ].join("\n");
  }
}
