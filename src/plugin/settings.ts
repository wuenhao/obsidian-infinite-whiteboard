import { DEFAULT_EXPORT_FOLDER, normalizeExportFolderPath } from "../export/board-exporter";
import { BoardBookmark, BrushConfig, BrushKind, BrushPreset, DarkPaperTone, DEFAULT_SETTINGS, EraserMode, InkEngine, LanguageSetting, LaserConfig, PaperDensity, PaperPattern, PaperTone, PluginSettings, PressureMode, SelectionMode, ShapeBarDock, Tool, UiScale } from "../model/types";

const TOOLS: Tool[] = ["ballpoint", "pen", "highlighter", "laser", "eraser", "select", "hand"];
const INK_ENGINES: InkEngine[] = ["classic", "calligraphy"];
const PRESSURE_MODES: PressureMode[] = ["off", "soft", "standard", "strong"];
const ERASER_MODES: EraserMode[] = ["partial", "stroke"];
const SELECTION_MODES: SelectionMode[] = ["lasso", "rectangle"];
const PAPER_PATTERNS: PaperPattern[] = ["grid", "dots", "ruled", "plain"];
const PAPER_DENSITIES: PaperDensity[] = ["compact", "standard", "wide"];
const PAPER_TONES: PaperTone[] = ["classic", "warm", "pure", "dark", "midnight"];
const DARK_PAPER_TONES: DarkPaperTone[] = ["dark", "midnight"];
const SHAPE_BAR_DOCKS: ShapeBarDock[] = ["left", "top", "right"];
const UI_SCALES: UiScale[] = ["auto", "compact", "standard"];
const LANGUAGES: LanguageSetting[] = ["auto", "zh", "en"];

function numberInRange(value: unknown, fallback: number, minimum: number, maximum: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
}

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function brush(kind: BrushKind, loaded: Partial<BrushConfig> | undefined): BrushConfig {
  const defaults = DEFAULT_SETTINGS.brushes[kind];
  const base: BrushConfig = {
    kind,
    color: color(loaded?.color, defaults.color),
    size: numberInRange(loaded?.size, defaults.size, 0.5, 64),
    opacity: numberInRange(loaded?.opacity, defaults.opacity, 0.01, 1),
    pressure: loaded?.pressure && PRESSURE_MODES.includes(loaded.pressure) ? loaded.pressure : defaults.pressure
  };
  if (kind !== "highlighter") {
    base.inkEngine = loaded?.inkEngine && INK_ENGINES.includes(loaded.inkEngine) ? loaded.inkEngine : (defaults.inkEngine ?? "calligraphy");
    base.stabilization = numberInRange(loaded?.stabilization, defaults.stabilization ?? 0.38, 0, 1);
    base.taper = numberInRange(loaded?.taper, defaults.taper ?? (kind === "pen" ? 0.65 : 0.15), 0, 1);
  }
  return base;
}

function laser(loaded: Partial<LaserConfig> | undefined): LaserConfig {
  const defaults = DEFAULT_SETTINGS.laser;
  return {
    color: color(loaded?.color, defaults.color),
    opacity: numberInRange(loaded?.opacity, defaults.opacity ?? 1, 0.1, 1),
    size: numberInRange(loaded?.size, defaults.size, 1, 64),
    holdMs: numberInRange(loaded?.holdMs, defaults.holdMs, 0, 10000),
    fadeMs: numberInRange(loaded?.fadeMs, defaults.fadeMs, 50, 5000),
    glow: numberInRange(loaded?.glow, defaults.glow, 0, 64)
  };
}

const BRUSH_KINDS: BrushKind[] = ["ballpoint", "pen", "highlighter"];

function cloneValue<T>(value: T): T {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value)) as T;
}

function mergeFavoriteBrushes(loaded: unknown): BrushPreset[] {
  if (!Array.isArray(loaded)) return cloneValue(DEFAULT_SETTINGS.favoriteBrushes);
  const out: BrushPreset[] = [];
  for (const item of loaded) {
    if (out.length >= 6) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item as Partial<BrushPreset>;
    if (typeof raw.id !== "string" || !raw.id) continue;
    const kind = raw.kind && BRUSH_KINDS.includes(raw.kind) ? raw.kind : "pen";
    out.push({ id: raw.id, ...brush(kind, raw) });
  }
  return out;
}

function mergeBoardGroups(loaded: unknown): Record<string, Record<string, string[]>> {
  const out: Record<string, Record<string, string[]>> = {};
  if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) return out;
  for (const [docId, groupMap] of Object.entries(loaded as Record<string, unknown>)) {
    if (!docId || !groupMap || typeof groupMap !== "object" || Array.isArray(groupMap)) continue;
    const cleanGroups: Record<string, string[]> = {};
    for (const [gid, ids] of Object.entries(groupMap as Record<string, unknown>)) {
      if (!gid || !Array.isArray(ids)) continue;
      const validIds = [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];
      if (validIds.length >= 2) cleanGroups[gid] = validIds;
    }
    if (Object.keys(cleanGroups).length > 0) out[docId] = cleanGroups;
  }
  return out;
}

function mergeBoardBookmarks(loaded: unknown): Record<string, BoardBookmark[]> {
  const out: Record<string, BoardBookmark[]> = {};
  if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) return out;
  for (const [docId, list] of Object.entries(loaded as Record<string, unknown>)) {
    if (!docId || !Array.isArray(list)) continue;
    const clean: BoardBookmark[] = [];
    for (const item of list) {
      if (clean.length >= 12) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const bm = item as Partial<BoardBookmark>;
      if (typeof bm.id !== "string" || !bm.id || typeof bm.name !== "string" || !bm.name.trim()) continue;
      const cam = bm.camera;
      if (!cam || typeof cam.x !== "number" || !Number.isFinite(cam.x) || typeof cam.y !== "number" || !Number.isFinite(cam.y) || typeof cam.zoom !== "number" || !Number.isFinite(cam.zoom) || cam.zoom <= 0) continue;
      clean.push({ id: bm.id, name: bm.name.trim().slice(0, 24), camera: { x: cam.x, y: cam.y, zoom: Math.min(8, Math.max(0.1, cam.zoom)) } });
    }
    if (clean.length > 0) out[docId] = clean;
  }
  return out;
}

export function mergeSettings(loaded: Partial<PluginSettings> | null): PluginSettings {
  const activeTool = loaded?.activeTool && TOOLS.includes(loaded.activeTool) ? loaded.activeTool : DEFAULT_SETTINGS.activeTool;
  return {
    ...cloneValue(DEFAULT_SETTINGS),
    ...loaded,
    activeTool,
    brushes: {
      ballpoint: brush("ballpoint", loaded?.brushes?.ballpoint),
      pen: brush("pen", loaded?.brushes?.pen),
      highlighter: brush("highlighter", loaded?.brushes?.highlighter)
    },
    laser: laser(loaded?.laser),
    eraser: {
      mode: loaded?.eraser?.mode && ERASER_MODES.includes(loaded.eraser.mode) ? loaded.eraser.mode : DEFAULT_SETTINGS.eraser.mode,
      size: numberInRange(loaded?.eraser?.size, DEFAULT_SETTINGS.eraser.size, 12, 96)
    },
    selectionMode: loaded?.selectionMode && SELECTION_MODES.includes(loaded.selectionMode) ? loaded.selectionMode : DEFAULT_SETTINGS.selectionMode,
    paper: {
      pattern: loaded?.paper?.pattern && PAPER_PATTERNS.includes(loaded.paper.pattern) ? loaded.paper.pattern : DEFAULT_SETTINGS.paper.pattern,
      tone: loaded?.paper?.tone && PAPER_TONES.includes(loaded.paper.tone) ? loaded.paper.tone : DEFAULT_SETTINGS.paper.tone,
      followObsidianTheme: typeof loaded?.paper?.followObsidianTheme === "boolean" ? loaded.paper.followObsidianTheme : true,
      darkTone: loaded?.paper?.darkTone && DARK_PAPER_TONES.includes(loaded.paper.darkTone) ? loaded.paper.darkTone : "dark",
      density: loaded?.paper?.density && PAPER_DENSITIES.includes(loaded.paper.density) ? loaded.paper.density : "standard"
    },
    holdToShape: typeof loaded?.holdToShape === "boolean" ? loaded.holdToShape : DEFAULT_SETTINGS.holdToShape,
    favoriteBrushes: mergeFavoriteBrushes(loaded?.favoriteBrushes),
    boardGroups: mergeBoardGroups(loaded?.boardGroups),
    boardBookmarks: mergeBoardBookmarks(loaded?.boardBookmarks),
    shapeBarDock: loaded?.shapeBarDock && SHAPE_BAR_DOCKS.includes(loaded.shapeBarDock) ? loaded.shapeBarDock : DEFAULT_SETTINGS.shapeBarDock,
    shapeBarOffsetY: numberInRange(loaded?.shapeBarOffsetY, 0.5, 0, 1),
    uiScale: loaded?.uiScale && UI_SCALES.includes(loaded.uiScale) ? loaded.uiScale : "auto",
    language: loaded?.language && LANGUAGES.includes(loaded.language) ? loaded.language : "auto",
    exportDestination: loaded?.exportDestination === "system" ? "system" : "vault",
    exportFolder: typeof loaded?.exportFolder === "string"
      ? (normalizeExportFolderPath(loaded.exportFolder) ?? DEFAULT_EXPORT_FOLDER)
      : DEFAULT_EXPORT_FOLDER,
    onboarding: {
      welcomeGuideVersion: numberInRange(
        loaded?.onboarding?.welcomeGuideVersion,
        DEFAULT_SETTINGS.onboarding.welcomeGuideVersion,
        0,
        100
      )
    }
  };
}
