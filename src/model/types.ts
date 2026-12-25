export const SCHEMA_VERSION = 6;

export type BrushKind = "ballpoint" | "pen" | "highlighter";
export type InkEngine = "classic" | "calligraphy";
export type PressureMode = "off" | "soft" | "standard" | "strong";
export type EraserMode = "partial" | "stroke";
export type SelectionMode = "lasso" | "rectangle";
export type PaperPattern = "grid" | "dots" | "ruled" | "plain";
export type PaperDensity = "compact" | "standard" | "wide";
export type LightPaperTone = "classic" | "warm" | "pure";
export type DarkPaperTone = "dark" | "midnight";
export type PaperTone = LightPaperTone | DarkPaperTone;
export type Tool = BrushKind | "laser" | "eraser" | "select" | "hand";

export interface PaperSettings {
  pattern: PaperPattern;
  tone: PaperTone;
  followObsidianTheme?: boolean;
  darkTone?: DarkPaperTone;
  density?: PaperDensity;
}

export interface BrushConfig {
  kind: BrushKind;
  color: string;
  size: number;
  opacity: number;
  pressure: PressureMode;
  inkEngine?: InkEngine;
  stabilization?: number;
  taper?: number;
}

export interface BrushPreset extends BrushConfig {
  id: string;
}

export interface BoardBookmark {
  id: string;
  name: string;
  camera: Camera;
}

export interface LaserConfig {
  color: string;
  opacity?: number;
  size: number;
  holdMs: number;
  fadeMs: number;
  glow: number;
}

export interface PluginSettings {
  activeTool: Tool;
  brushes: Record<BrushKind, BrushConfig>;
  laser: LaserConfig;
  eraser: { mode: EraserMode; size: number };
  selectionMode: SelectionMode;
  paper: PaperSettings;
  holdToShape: boolean;
  favoriteBrushes: BrushPreset[];
  boardGroups: Record<string, Record<string, string[]>>;
  boardBookmarks: Record<string, BoardBookmark[]>;
  shapeBarDock: ShapeBarDock;
  shapeBarOffsetY?: number;
  uiScale?: UiScale;
  language?: LanguageSetting;
  exportDestination?: "vault" | "system";
  exportFolder?: string;
  onboarding: {
    welcomeGuideVersion: number;
  };
}

export const DEFAULT_SETTINGS: PluginSettings = {
  activeTool: "pen",
  brushes: {
    ballpoint: { kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft", inkEngine: "calligraphy", stabilization: 0.48, taper: 0.15 },
    pen: { kind: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, pressure: "strong", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    highlighter: { kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.32, pressure: "off" }
  },
  laser: { color: "#ff3b30", opacity: 1, size: 5, holdMs: 2000, fadeMs: 500, glow: 12 },
  eraser: { mode: "partial", size: 28 },
  selectionMode: "lasso",
  paper: { pattern: "grid", tone: "classic", followObsidianTheme: true, darkTone: "dark", density: "standard" },
  holdToShape: true,
  favoriteBrushes: [
    { id: "preset-black-ball", kind: "ballpoint", color: "#1c1c1e", size: 2.2, opacity: 1, pressure: "soft", inkEngine: "calligraphy", stabilization: 0.48, taper: 0.15 },
    { id: "preset-blue-pen", kind: "pen", color: "#007aff", size: 3.6, opacity: 1, pressure: "strong", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    { id: "preset-red-pen", kind: "pen", color: "#ff3b30", size: 3.2, opacity: 1, pressure: "standard", inkEngine: "calligraphy", stabilization: 0.38, taper: 0.65 },
    { id: "preset-yellow-hl", kind: "highlighter", color: "#ffd60a", size: 18, opacity: 0.35, pressure: "off" }
  ],
  boardGroups: {},
  boardBookmarks: {},
  shapeBarDock: "left",
  shapeBarOffsetY: 0.5,
  uiScale: "auto",
  language: "auto",
  exportDestination: "vault",
  exportFolder: "Infinite Board Exports",
  onboarding: { welcomeGuideVersion: 0 }
};

export interface Point {
  x: number;
  y: number;
  pressure: number;
  time: number;
}

export interface ElementBase {
  id: string;
  type: "stroke" | "image" | "text" | "note" | "shape";
  createdAt: string;
  updatedAt: string;
  locked?: boolean;
}

export interface Stroke extends ElementBase {
  id: string;
  type: "stroke";
  tool: BrushKind;
  color: string;
  size: number;
  opacity?: number;
  brush?: BrushConfig;
  points: Point[];
}

export interface LaserStroke {
  id: string;
  points: Point[];
  config: LaserConfig;
  completedAt: number | null;
}

export interface BoardImage extends ElementBase {
  id: string;
  type: "image";
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  crop: { x: number; y: number; width: number; height: number };
}

export type TextVariant = "text" | "sticky";

export interface BoardText extends ElementBase {
  id: string;
  type: "text";
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  text: string;
  fontSize: number;
  color: string;
  backgroundColor?: string;
  variant: TextVariant;
}

export interface BoardNoteCard extends ElementBase {
  id: string;
  type: "note";
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  title?: string;
}

export type ShapeKind = "rectangle" | "ellipse" | "diamond" | "pill" | "cylinder" | "container" | "line" | "arrow";
export type ShapeLineStyle = "solid" | "dashed";
export type ConnectorRouting = "straight" | "orthogonal";
export type ShapeBarDock = "left" | "top" | "right";
export type UiScale = "auto" | "compact" | "standard";
export type LanguageSetting = "auto" | "zh" | "en";

export interface BoardShape extends ElementBase {
  id: string;
  type: "shape";
  kind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number;
  opacity?: number;
  label?: string;
  labelFontSize?: number;
  startElementId?: string;
  endElementId?: string;
  lineStyle?: ShapeLineStyle;
  routing?: ConnectorRouting;
}

export type BoxElement = BoardImage | BoardText | BoardNoteCard | BoardShape;

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardData {
  schemaVersion: number;
  updatedAt: string;
  revision: BoardRevision;
  camera: Camera;
  elements: BoardElement[];
}

export interface BoardRevision {
  documentId: string;
  revisionId: string;
  parentRevisionId: string | null;
  ancestors: string[];
  generation: number;
}

export type BoardElement = Stroke | BoardImage | BoardText | BoardNoteCard | BoardShape;

export interface ScreenPoint {
  x: number;
  y: number;
}
