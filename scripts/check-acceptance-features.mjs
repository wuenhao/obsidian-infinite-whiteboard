import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";
import { chromium, webkit } from "playwright";

const root = process.cwd();
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

function loadObsidianCss() {
  const archive = fs.readFileSync(process.env.OBSIDIAN_ASAR || "/Applications/Obsidian.app/Contents/Resources/obsidian.asar");
  const header = JSON.parse(archive.subarray(16, 16 + archive.readUInt32LE(12)));
  const entry = header.files["app.css"];
  const start = 8 + archive.readUInt32LE(4) + Number(entry.offset);
  return archive.subarray(start, start + entry.size).toString();
}

const hostCSS = loadObsidianCss();
const mainJs = read("main.js");
const stylesCss = read("styles.css");
const manifestVersion = JSON.parse(read("manifest.json")).version;

// Bundle helper exports for SettingTab smoke test + repair check
const helperBundle = await esbuild.build({
  stdin: {
    contents: `
      export { InfiniteBoardSettingTab } from './src/plugin/settings-tab';
      export { DEFAULT_SETTINGS } from './src/model/types';
      export { recognizeHoldShape } from './src/tools/hold-to-shape';
      export { repairDamagedBoard } from './src/model/board-repair';
      export { parseBoard } from './src/model/board';
      export { drawPaperBackground, resolvePaperTone, isDarkPaper, paperSpacing } from './src/rendering/paper-background';
      export { adaptInkColorForCanvas } from './src/rendering/dark-theme-colors';
      export { buildCalligraphyGeometry, buildCalligraphyPath } from './src/rendering/ink-engine';
      export { serializeBoard } from './src/persistence/serialization';
      export { eraseStrokeAt } from './src/tools/stroke-eraser';
      export { renderBoardPreviewToCanvas } from './src/plugin/board-embed';
      export { validateDocumentContract } from './src/model/document-contract';
    `,
    resolveDir: root
  },
  bundle: true,
  platform: "browser",
  format: "cjs",
  external: ["obsidian"],
  write: false,
  logLevel: "silent"
});
const helperJs = helperBundle.outputFiles[0].text;

// Helper: test Obsidian DOM polyfills injected into Playwright page
const domPolyfills = `
  const proto = HTMLElement.prototype;
  if (!proto.empty) proto.empty = function () { this.replaceChildren(); };
  if (!proto.setText) proto.setText = function (text) { this.textContent = text; };
  if (!proto.addClass) proto.addClass = function (name) { this.classList.add(name); };
  if (!proto.removeClass) proto.removeClass = function (name) { this.classList.remove(name); };
  if (!proto.toggleClass) proto.toggleClass = function (name, on) { this.classList.toggle(name, on); };
  if (!proto.createEl) proto.createEl = function (tag, options = {}) {
    const el = document.createElement(tag);
    if (options.cls) el.className = options.cls;
    if (options.text) el.textContent = options.text;
    for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
    this.append(el); return el;
  };
  if (!proto.createDiv) proto.createDiv = function (options) { return this.createEl('div', options); };
  if (!proto.createSpan) proto.createSpan = function (options) { return this.createEl('span', options); };
`;

const browserEngineName = process.env.UI_BROWSER === "webkit" ? "webkit" : "chromium";
const engine = browserEngineName === "webkit" ? webkit : chromium;
const launchOpts = engine === chromium && process.env.UI_BROWSER !== "chromium"
  ? { channel: "chrome", headless: true }
  : { headless: true };
const label = browserEngineName === "webkit" ? "WebKit" : (process.env.UI_BROWSER === "chromium" ? "Chromium" : "Chrome");

const browser = await engine.launch(launchOpts);
try {
  // ===== 1. Feature E2E in Browser (Paper, Hold-to-Shape, Export, Grid Arrange, Safe Trash, Repair, SettingTab) =====
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setContent('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div class="infinite-board-view"></div></body>');
  await page.addStyleTag({ content: hostCSS });
  await page.addStyleTag({ content: stylesCss });
  await page.evaluate(({ polyfills }) => {
    eval(polyfills);
    document.body.className = "theme-light";
    window.notices = [];
    class TestFile {
      constructor(path) {
        this.path = path;
        this.name = path.split("/").pop();
        this.basename = this.name.replace(/\.[^.]+$/, "");
        this.parent = { path: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" };
        this.stat = { size: 128 };
      }
    }
    class TestFolder {
      constructor(path, children = []) { this.path = path; this.children = children; }
    }
    class Host {
      constructor(leafOrApp) {
        this.leaf = leafOrApp;
        this.app = leafOrApp?.app ?? leafOrApp ?? { vault: {}, workspace: {} };
        this.contentEl = document.querySelector(".infinite-board-view");
        this.containerEl = this.contentEl;
        this.cleanups = [];
      }
      registerDomEvent(el, type, fn, options) { el.addEventListener(type, fn, options); this.register(() => el.removeEventListener(type, fn, options)); }
      register(fn) { this.cleanups.push(fn); }
      load() {}
      unload() { for (const cleanup of this.cleanups.splice(0)) cleanup(); }
      addAction(_icon, label) {
        const button = document.createElement("button");
        button.title = label;
        button.dataset.icon = _icon;
        button.className = "clickable-icon";
        return button;
      }
      async onOpen() {}
      async onLoadFile(file) { this.file = file; }
      async onUnloadFile(file) { if (this.file === file) this.file = null; }
      registerInterval() {}
      registerEvent() {}
    }
    class SettingStub {
      constructor(containerEl) {
        this.el = containerEl.createDiv({ cls: "setting-item" });
        this.name = ""; this.desc = "";
      }
      setName(name) { this.name = name; this.el.createSpan({ text: name }); return this; }
      setDesc(desc) { this.desc = desc; this.el.createSpan({ text: String(desc) }); return this; }
      setHeading() { this.el.addClass("setting-item-heading"); return this; }
      addDropdown(cb) {
        const ctrl = { addOption() { return ctrl; }, setValue() { return ctrl; }, onChange() { return ctrl; } };
        cb(ctrl); return this;
      }
      addToggle(cb) {
        const ctrl = { setValue() { return ctrl; }, onChange() { return ctrl; } };
        cb(ctrl); return this;
      }
      addButton(cb) {
        const el = this.el;
        const ctrl = { setButtonText(t) { el?.createSpan({ text: t }); return ctrl; }, setCta() { return ctrl; }, onClick() { return ctrl; } };
        cb(ctrl); return this;
      }
    }
    window.TestFile = TestFile;
    window.TestFolder = TestFolder;
    let stampTick = 0;
    window.__mockHostLang = "zh";
    window.moment = () => ({ format: () => `2026-12-24 15-00-${String(stampTick++).padStart(2, "0")}` });
    window.module = { exports: {} };
    window.require = () => ({
      Component: Host,
      FileView: Host,
      MarkdownRenderChild: Host,
      Modal: class {
        constructor(app) {
          this.app = app;
          this.modalEl = document.createElement("div");
          this.modalEl.className = "modal";
          this.titleEl = document.createElement("div");
          this.titleEl.className = "modal-title";
          this.titleEl.setText = (text) => { this.title = text; this.titleEl.textContent = text; };
          this.modalEl.appendChild(this.titleEl);
          this.contentEl = document.createElement("div");
          this.modalEl.appendChild(this.contentEl);
        }
        setTitle(title) { this.title = title; return this; }
        open() {
          document.body.appendChild(this.modalEl);
          this.onOpen?.();
        }
        close() {
          this.onClose?.();
          this.modalEl.remove();
        }
      },
      Plugin: Host,
      PluginSettingTab: Host,
      FuzzySuggestModal: Host,
      Setting: SettingStub,
      Notice: class { constructor(message) { window.notices.push(String(message)); } },
      TFile: TestFile,
      TFolder: TestFolder,
      Platform: { isDesktop: true, isTablet: false, isPhone: false, isIosApp: false },
      getLanguage: () => window.__mockHostLang,
      normalizePath: (p) => p.replace(/^\/+/, "").replace(/\/+/g, "/"),
      setIcon(el, name) { el.innerHTML = `<svg data-icon="${name}" class="svg-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"></circle></svg>`; }
    });
  }, { polyfills: domPolyfills });

  await page.addScriptTag({ content: mainJs + "\nwindow.ViewUnderTest = InfiniteBoardView; window.SettingsUnderTest = DEFAULT_SETTINGS;" });
  await page.evaluate((code) => {
    const saved = window.module.exports;
    const mod = { exports: {} };
    const fn = new Function("module", "exports", "require", code);
    fn(mod, mod.exports, window.require);
    window.Helpers = mod.exports;
    window.module.exports = saved;
  }, helperJs);

  // 1a. Paper Backgrounds: 4 patterns x 5 tones render distinct pixels & dark theme auto-sync works
  const paperResult = await page.evaluate(() => {
    const patterns = ["grid", "dots", "ruled", "plain"];
    const tones = ["classic", "warm", "pure", "dark", "midnight"];
    const canvas = document.createElement("canvas");
    canvas.width = 240; canvas.height = 180;
    const ctx = canvas.getContext("2d");
    const samples = {};
    for (const pattern of patterns) {
      for (const tone of tones) {
        window.Helpers.drawPaperBackground(ctx, 240, 180, { x: 0, y: 0, zoom: 1 }, { pattern, tone, followObsidianTheme: false }, false);
        samples[`${pattern}:${tone}`] = canvas.toDataURL();
      }
    }
    const classicPatternSet = new Set(patterns.map((p) => samples[`${p}:classic`]));
    const gridToneSet = new Set(tones.map((t) => samples[`grid:${t}`]));
    const autoDarkTone = window.Helpers.resolvePaperTone({ pattern: "grid", tone: "classic", followObsidianTheme: true, darkTone: "dark" }, true);
    const autoMidnightTone = window.Helpers.resolvePaperTone({ pattern: "grid", tone: "warm", followObsidianTheme: true, darkTone: "midnight" }, true);
    const lockedLightTone = window.Helpers.resolvePaperTone({ pattern: "grid", tone: "classic", followObsidianTheme: false, darkTone: "dark" }, true);
    const adaptedBlack = window.Helpers.adaptInkColorForCanvas("#1c1c1e", true);
    const lightBlack = window.Helpers.adaptInkColorForCanvas("#1c1c1e", false);
    return {
      classicPatternCount: classicPatternSet.size,
      gridToneCount: gridToneSet.size,
      autoDarkTone,
      autoMidnightTone,
      lockedLightTone,
      adaptedBlack,
      lightBlack
    };
  });
  assert.equal(paperResult.classicPatternCount, 4, "all 4 paper patterns must render distinct pixels");
  assert.equal(paperResult.gridToneCount, 5, "all 5 paper tones (3 light + 2 dark) must render distinct pixels");
  assert.equal(paperResult.autoDarkTone, "dark", "followObsidianTheme switches light classic to dark in dark theme");
  assert.equal(paperResult.autoMidnightTone, "midnight", "followObsidianTheme respects saved midnight darkTone");
  assert.equal(paperResult.lockedLightTone, "classic", "followObsidianTheme=false keeps manual light tone in dark theme");
  assert.equal(paperResult.adaptedBlack, "#f2f2f7", "black ink adapts to soft white on dark wallpaper");
  assert.equal(paperResult.lightBlack, "#1c1c1e", "black ink stays untouched on light paper");

  // Setup mock vault + plugin + view for interactive feature checks
  const featureResult = await page.evaluate(async (manifestVersion) => {
    const files = new Map();
    const binaries = new Map();
    const folders = new Set(["Infinite Boards", "Boards", "Boards/Demo.assets"]);
    const trashed = [];
    const deleted = [];
    let savedSettingsCount = 0;

    const validStroke = (id, x, y) => ({
      id, type: "stroke", tool: "pen", color: "#111111", size: 3, opacity: 1,
      brush: { kind: "pen", color: "#111111", size: 3, opacity: 1, pressure: "off" },
      points: [{ x, y, pressure: 0.5, time: 0 }, { x: x + 60, y: y + 4, pressure: 0.5, time: 10 }, { x: x + 120, y: y, pressure: 0.5, time: 20 }]
    });

    const boardFile = new window.TestFile("Boards/Demo.board");
    const unlinkedAsset = new window.TestFile("Boards/Demo.assets/orphan.png");
    const initialBoard = {
      schemaVersion: 6,
      updatedAt: "2026-12-24T00:00:00.000Z",
      revision: { documentId: "doc-e2e", revisionId: "rev-0", parentRevisionId: null, ancestors: [], generation: 0 },
      camera: { x: 0, y: 0, zoom: 1 },
      elements: [
        validStroke("s1", 20, 20),
        validStroke("s2", 250, 30),
        validStroke("s3", 50, 200),
        validStroke("s4", 300, 220)
      ]
    };
    files.set(boardFile.path, JSON.stringify(initialBoard));
    binaries.set(unlinkedAsset.path, new Uint8Array([1, 2, 3, 4]).buffer);

    const vault = {
      configDir: ".obsidian",
      async read(file) { return files.get(file.path) ?? ""; },
      async cachedRead(file) { return files.get(file.path) ?? ""; },
      async create(path, content) {
        const f = new window.TestFile(path);
        files.set(path, content);
        return f;
      },
      async createBinary(path, buffer) {
        const f = new window.TestFile(path);
        binaries.set(path, buffer);
        return f;
      },
      async createFolder(path) { folders.add(path); },
      async process(file, update) {
        const next = update(files.get(file.path) ?? "");
        files.set(file.path, next);
        return next;
      },
      async trash(file, system) { trashed.push({ path: file.path, system }); binaries.delete(file.path); },
      async delete(file) { deleted.push(file.path); },
      getAbstractFileByPath(path) {
        if (path === boardFile.path) return boardFile;
        if (path === unlinkedAsset.path && binaries.has(path)) return unlinkedAsset;
        if (files.has(path)) return new window.TestFile(path);
        if (path === "Boards/Demo.assets") return new window.TestFolder(path, binaries.has(unlinkedAsset.path) ? [unlinkedAsset] : []);
        if (folders.has(path)) return new window.TestFolder(path);
        return null;
      },
      getResourcePath: (file) => `app://local/${file.path}`,
      on: () => ({})
    };
    const workspace = {
      on: () => ({}),
      getLeaf: () => ({ openFile: async () => {} })
    };
    const app = { vault, workspace, fileManager: { renameFile: async () => {} } };
    const settings = structuredClone(window.SettingsUnderTest);
    let createdBoardFolder = null;
    const plugin = {
      manifest: { id: "infinite-board-dev", version: manifestVersion },
      settings,
      unsavedRecovery: { list: () => [], complete: () => {}, completeIfResolved: () => {}, capture: () => {}, size: 0 },
      saveSettings: async () => { savedSettingsCount += 1; },
      refreshOpenViews: () => { view.refreshPaperAppearance(); },
      openWelcomeGuide: () => {},
      createBoard: async (folderPath) => { createdBoardFolder = folderPath ?? ""; }
    };
    const view = new window.ViewUnderTest({ app }, plugin);
    view.app = app;
    await view.onLoadFile(boardFile);

    // 1a-extra. BoardMenuPanel "新建无限画布" quick action + scoped CSS hide rule for built-in "..." button
    view.toggleBoardMenu();
    const newBoardBtn = document.querySelector('[aria-label="新建无限画布"]');
    newBoardBtn?.click();
    const mockLeaf = document.createElement("div");
    mockLeaf.className = "workspace-leaf-content";
    mockLeaf.setAttribute("data-type", "infinite-board-view");
    const mockActions = mockLeaf.createDiv({ cls: "view-actions" });
    const mockMore = mockActions.createEl("button", { cls: "view-action", attr: { "aria-label": "More options" } });
    const mockThirdParty = mockActions.createEl("button", { cls: "view-action", attr: { "aria-label": "Third-party action" } });
    const mockOurs = mockActions.createEl("button", { cls: "view-action infinite-board-header-action" });
    document.body.appendChild(mockLeaf);
    const moreHidden = getComputedStyle(mockMore).display === "none";
    const thirdPartyVisible = getComputedStyle(mockThirdParty).display !== "none";
    const oursVisible = getComputedStyle(mockOurs).display !== "none";
    mockLeaf.remove();
    view.hideBoardMenu();

    // 1b. Paper tile & tone chip interaction inside standalone PaperMenuPanel + non-destructive dark ink check
    view.togglePaperMenu();
    document.querySelector('[data-paper-pattern="dots"]')?.click();
    document.querySelector('[data-paper-tone="warm"]')?.click();
    document.querySelector('[data-paper-density="compact"]')?.click();
    const paperAfterClick = { ...plugin.settings.paper, savedSettingsCount };
    // Verify switching Obsidian body to theme-dark adapts canvas visually WITHOUT mutating stored stroke color
    document.body.className = "theme-dark";
    view.refreshPaperAppearance();
    const darkActive = view.contentEl.classList.contains("is-dark-canvas");
    const rawStrokeColor = view.data.elements[0]?.color;
    // Render dark canvas pixel check: background #1e1e20, adapted stroke #f2f2f7
    const dkCanvas = document.createElement("canvas");
    dkCanvas.width = 200; dkCanvas.height = 80;
    const dkCtx = dkCanvas.getContext("2d");
    window.Helpers.drawPaperBackground(dkCtx, 200, 80, { x: 0, y: 0, zoom: 1 }, plugin.settings.paper, true);
    view.drawStroke(dkCtx, view.data.elements[0], true);
    const dkBg = [...dkCtx.getImageData(2, 2, 1, 1).data];
    let brightPixels = 0;
    const dkAll = dkCtx.getImageData(0, 0, 200, 80).data;
    for (let i = 0; i < dkAll.length; i += 4) {
      if (dkAll[i] > 200 && dkAll[i + 1] > 200 && dkAll[i + 2] > 200) brightPixels++;
    }
    const exportBlob = await view.ioController.renderElementsToBlob([view.data.elements[0]], 1, "image/png", true);
    const exportIsDark = exportBlob ? await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        const px = g.getImageData(1, 1, 1, 1).data;
        URL.revokeObjectURL(img.src);
        resolve(px[0] < 60 && px[1] < 60 && px[2] < 60);
      };
      img.onerror = () => resolve(false);
      img.src = URL.createObjectURL(exportBlob.blob);
    }) : false;
    document.body.className = "theme-light";
    view.refreshPaperAppearance();
    view.hidePaperMenu();

    // 1c. Phase 1 Handwriting Quality: corner preservation, anti-jitter, velocity modulation,
    // speed-aware taper, zero white cracks, persistence round-trip, and live Canvas brush preview.
    const penBrush = { kind: "pen", color: "#1c1c1e", size: 4, opacity: 1, pressure: "strong", inkEngine: "calligraphy", stabilization: 0.55, taper: 0.7 };
    const cornerPts = [];
    for (let i = 0; i <= 10; i++) cornerPts.push({ x: 10 + i * 5, y: 20, pressure: 0.5, time: i * 16 });
    for (let i = 1; i <= 10; i++) cornerPts.push({ x: 60, y: 20 + i * 5, pressure: 0.5, time: 160 + i * 16 });
    const measureInk = (options) => {
      const cornerGeom = window.Helpers.buildCalligraphyGeometry(cornerPts, penBrush, options);
      let minCornerDist = Infinity;
      for (const p of cornerGeom.samples) {
        const d = Math.hypot(p.x - 60, p.y - 20);
        if (d < minCornerDist) minCornerDist = d;
      }

      // Anti-jitter check: high stabilization reduces lateral variance vs 0
      const jitterPts = Array.from({ length: 24 }, (_, i) => ({
        x: 10 + i * 3,
        y: 40 + (i % 2 === 0 ? 1.8 : -1.8),
        pressure: 0.5,
        time: i * 18
      }));
      const rawGeom = window.Helpers.buildCalligraphyGeometry(jitterPts, { ...penBrush, stabilization: 0 }, options);
      const stabGeom = window.Helpers.buildCalligraphyGeometry(jitterPts, { ...penBrush, stabilization: 0.7 }, options);
      const lateralStd = (pts) => {
        const ys = pts.slice(4, pts.length - 4).map((p) => p.y);
        const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
        return Math.sqrt(ys.reduce((a, y) => a + (y - mean) * (y - mean), 0) / ys.length);
      };
      const rawJitter = lateralStd(rawGeom.samples);
      const stabJitter = lateralStd(stabGeom.samples);

      // Velocity modulation check (constant pressure -> width varies with speed)
      const velPts = [];
      let vx = 10;
      for (let i = 0; i <= 24; i++) {
        const speed = i < 6 ? 1.2 : i < 16 ? 7.5 : 1.2;
        vx += speed;
        velPts.push({ x: vx, y: 40, pressure: 0.5, time: i * 8 });
      }
      const velGeom = window.Helpers.buildCalligraphyGeometry(velPts, { ...penBrush, taper: 0 }, options);
      const midVelRadii = velGeom.radii.slice(4, velGeom.radii.length - 4);
      const velRatio = Math.max(...midVelRadii) / Math.min(...midVelRadii);

      // Speed-aware exit taper: fast flick tapers sharply, slow stop stays fuller
      const fastFlickPts = Array.from({ length: 18 }, (_, i) => ({ x: 10 + i * 6, y: 30, pressure: 0.55, time: i * 6 }));
      const slowStopPts = Array.from({ length: 18 }, (_, i) => ({ x: 10 + i * 6, y: 30, pressure: 0.55, time: i < 12 ? i * 6 : 72 + (i - 12) * 45 }));
      const fastGeom = window.Helpers.buildCalligraphyGeometry(fastFlickPts, penBrush, options);
      const slowGeom = window.Helpers.buildCalligraphyGeometry(slowStopPts, penBrush, options);
      const fastEndR = fastGeom.radii[fastGeom.radii.length - 1];
      const fastMidR = fastGeom.radii[Math.floor(fastGeom.radii.length / 2)];
      const slowEndR = slowGeom.radii[slowGeom.radii.length - 1];

      // Thick calligraphy zigzag zero white-crack pixel check
      const calCanvas = document.createElement("canvas");
      calCanvas.width = 240; calCanvas.height = 140;
      const calCtx = calCanvas.getContext("2d");
      calCtx.fillStyle = "#ffffff";
      calCtx.fillRect(0, 0, 240, 140);
      const calZzPts = Array.from({ length: 50 }, (_, i) => ({
        x: 30 + i * 3.2,
        y: 70 + Math.sin(i * 0.85) * 14,
        pressure: i < 20 ? 0.2 : 0.9,
        time: i * 5
      }));
      const calZz = window.Helpers.buildCalligraphyPath(calZzPts, { ...penBrush, size: 12 }, options);
      calCtx.fillStyle = "#ff3b30";
      calCtx.fill(calZz.path);
      const calData = calCtx.getImageData(0, 0, 240, 140).data;
      const isRedPx = (x, y) => { const idx = (y * 240 + x) * 4; return calData[idx] > 200 && calData[idx + 1] < 100 && calData[idx + 2] < 100; };
      const isWhitePx = (x, y) => { const idx = (y * 240 + x) * 4; return calData[idx] > 240 && calData[idx + 1] > 240 && calData[idx + 2] > 240; };
      let calCrackPixels = 0;
      for (let y = 30; y < 110; y++) {
        for (let x = 35; x < 185; x++) {
          if (!isWhitePx(x, y)) continue;
          let redSides = 0;
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            for (let step = 1; step <= 4; step++) {
              const nx = x + dx * step, ny = y + dy * step;
              if (nx >= 0 && nx < 240 && ny >= 0 && ny < 140 && isRedPx(nx, ny)) { redSides++; break; }
            }
          }
          if (redSides === 4) calCrackPixels++;
        }
      }
      return { minCornerDist, rawJitter, stabJitter, velRatio, fastEndR, fastMidR, slowEndR, calCrackPixels };
    };

    // Persistence round-trip: new calligraphy stroke keeps fields; legacy stroke stays undefined
    const roundTripBoard = {
      schemaVersion: 6,
      updatedAt: "2026-12-25T00:00:00.000Z",
      revision: { documentId: "doc-ink", revisionId: "rev-ink", parentRevisionId: null, ancestors: [], generation: 0 },
      camera: { x: 0, y: 0, zoom: 1 },
      elements: [
        { id: "cal-1", type: "stroke", tool: "pen", color: "#1c1c1e", size: 3.4, opacity: 1, brush: penBrush, points: cornerPts },
        { id: "leg-1", type: "stroke", tool: "pen", color: "#1c1c1e", size: 3.4, opacity: 1, brush: { kind: "pen", color: "#1c1c1e", size: 3.4, opacity: 1, pressure: "strong" }, points: cornerPts }
      ]
    };
    const parsedRt = window.Helpers.parseBoard(window.Helpers.serializeBoard(roundTripBoard));
    const rtCalBrush = parsedRt.elements[0]?.brush;
    const rtLegBrush = parsedRt.elements[1]?.brush;

    // Paper spacing density renders 3 distinct grid backgrounds
    const densitySamples = new Set();
    for (const density of ["compact", "standard", "wide"]) {
      const dc = document.createElement("canvas");
      dc.width = 240; dc.height = 180;
      const dg = dc.getContext("2d");
      window.Helpers.drawPaperBackground(dg, 240, 180, { x: 0, y: 0, zoom: 1 }, { pattern: "grid", tone: "classic", density, followObsidianTheme: false }, false);
      densitySamples.add(dc.toDataURL());
    }

    // Live Canvas brush preview check for pen
    view.setTool("pen", false);
    view.toggleBrushPanel(false);
    const previewCanvas = document.querySelector(".infinite-board-brush-preview-canvas");
    const previewBefore = previewCanvas ? previewCanvas.toDataURL() : "";
    const taperSlider = document.querySelector('input[aria-label="笔锋出锋"]');
    if (taperSlider) {
      taperSlider.value = "0";
      taperSlider.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const previewAfter = previewCanvas ? previewCanvas.toDataURL() : "";
    view.brushPanel.hidden = true;
    view.brushPanelView?.dispose();

    // Verify partial erase preserves calligraphy brush metadata on split fragments
    const splitErase = window.Helpers.eraseStrokeAt(
      { id: "er-cal", type: "stroke", tool: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, brush: penBrush, points: cornerPts },
      { x: 60, y: 20 },
      12,
      () => "er-cal-frag"
    );
    const erasedFragBrush = splitErase.fragments[0]?.brush;
    const legacyErase = window.Helpers.eraseStrokeAt(
      { id: "er-leg", type: "stroke", tool: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, brush: { kind: "pen", color: "#1c1c1e", size: 3.6, opacity: 1, pressure: "strong" }, points: cornerPts },
      { x: 60, y: 20 },
      12,
      () => "er-leg-frag"
    );
    const erasedLegacyEngine = legacyErase.fragments[0]?.brush?.inkEngine;

    // Verify fitContent clears cameraInteracting immediately for instant crisp render
    view.viewport.markCameraInteracting();
    const interactingBeforeFit = view.viewport.cameraInteracting;
    view.viewport.fitContent();
    const interactingAfterFit = view.viewport.cameraInteracting;

    const inkQualityCheck = {
      ...measureInk(true),
      paper: measureInk({ paper: true }),
      rtCalEngine: rtCalBrush?.inkEngine,
      rtCalStab: rtCalBrush?.stabilization,
      rtCalTaper: rtCalBrush?.taper,
      rtLegEngine: rtLegBrush?.inkEngine,
      erasedFragEngine: erasedFragBrush?.inkEngine,
      erasedFragStab: erasedFragBrush?.stabilization,
      erasedFragTaper: erasedFragBrush?.taper,
      erasedLegacyEngine,
      interactingBeforeFit,
      interactingAfterFit,
      densityCount: densitySamples.size,
      hasLivePreviewCanvas: Boolean(previewCanvas),
      previewChangedOnTaper: Boolean(previewBefore && previewAfter && previewBefore !== previewAfter)
    };

    // 2. Hold-to-Shape E2E (non-destructive preview + 2-step undo: restore raw -> delete)
    plugin.settings.holdToShape = true;
    const beforeShapeCount = view.data.elements.length;
    const linePoints = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i * 18, y: 400 + Math.sin(i) * 1.2, pressure: 0.5, time: i * 16 }));
    const snappedLine = window.Helpers.recognizeHoldShape(linePoints);
    const shapeStroke = view.createPersistentStroke(linePoints[0]);
    shapeStroke.points = linePoints.map((p) => ({ ...p }));
    const rawBrushTaper = shapeStroke.brush?.taper;
    const rawBrushStab = shapeStroke.brush?.stabilization;
    const rawPointsJson = JSON.stringify(linePoints.map((p) => [p.x, p.y]));
    view.data.elements.push(shapeStroke);
    view.currentStroke = shapeStroke;
    view.drawingPointer = 42;
    view.holdShapeScheduler.schedule(
      shapeStroke, 1, () => true, (t) => view.currentStroke === t,
      () => { view.activeStrokeCache.invalidate(shapeStroke.id); }
    );
    await new Promise((r) => setTimeout(r, 620));
    const snapPreview = view.holdShapeScheduler.getPreview(shapeStroke.id);
    const rawUntouchedBeforeUp = JSON.stringify(shapeStroke.points.map((p) => [p.x, p.y])) === rawPointsJson
      && shapeStroke.brush?.taper === rawBrushTaper
      && shapeStroke.brush?.stabilization === rawBrushStab;
    const previewMatchesSnapped = snappedLine !== null && snapPreview !== null
      && JSON.stringify(snapPreview.points.map((p) => [p.x, p.y])) === JSON.stringify(snappedLine.points.map((p) => [p.x, p.y]));
    view.finishActiveInput(false);
    const afterShapePush = view.data.elements.length;
    const finalizedShape = view.data.elements.find((e) => e.id === shapeStroke.id);
    const heldPointCount = finalizedShape?.points.length ?? 0;
    const heldMatchesSnapped = snappedLine !== null && finalizedShape
      && JSON.stringify(finalizedShape.points.map((p) => [p.x, p.y])) === JSON.stringify(snappedLine.points.map((p) => [p.x, p.y]));
    const heldTaperZero = finalizedShape?.brush?.taper === 0 && finalizedShape?.brush?.stabilization === 0;
    view.undo();
    const afterFirstShapeUndo = view.data.elements.length;
    const restoredRawStroke = view.data.elements.find((e) => e.id === shapeStroke.id);
    const firstUndoRestoredRaw = Boolean(
      restoredRawStroke
      && JSON.stringify(restoredRawStroke.points.map((p) => [p.x, p.y])) === rawPointsJson
      && restoredRawStroke.brush?.taper === rawBrushTaper
      && restoredRawStroke.brush?.stabilization === rawBrushStab
    );
    view.undo();
    const afterShapeUndo = view.data.elements.length;

    // Also test ellipse & rectangle recognition
    const rectPts = [
      { x: 0, y: 0, pressure: 0.5, time: 0 }, { x: 50, y: 0, pressure: 0.5, time: 10 },
      { x: 100, y: 0, pressure: 0.5, time: 20 }, { x: 100, y: 40, pressure: 0.5, time: 30 },
      { x: 100, y: 80, pressure: 0.5, time: 40 }, { x: 50, y: 80, pressure: 0.5, time: 50 },
      { x: 0, y: 80, pressure: 0.5, time: 60 }, { x: 0, y: 40, pressure: 0.5, time: 70 },
      { x: 0, y: 2, pressure: 0.5, time: 80 }
    ];
    const ellipsePts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 23) * Math.PI * 2;
      return { x: 100 + Math.cos(a) * 60, y: 100 + Math.sin(a) * 40, pressure: 0.5, time: i * 15 };
    });
    const rectRecognized = window.Helpers.recognizeHoldShape(rectPts)?.kind ?? null;
    const ellipseRecognized = window.Helpers.recognizeHoldShape(ellipsePts)?.kind ?? null;

    // 3. PNG & PDF Export E2E (using real browser HTMLCanvasElement.toBlob)
    await view.ioController.exportBoard({ format: "png", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5" });
    await view.ioController.exportBoard({ format: "png", scope: "all", scale: 1, includeBackground: false, backgroundColor: "#f7f7f5" });
    await view.ioController.exportBoard({ format: "pdf", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5" });
    const exportedEntries = [...binaries.entries()].filter(([k]) => k.startsWith("Infinite Board Exports/"));
    const pngBuffers = exportedEntries
      .filter(([k]) => k.endsWith(".png"))
      .map(([, buf]) => new Uint8Array(buf));
    const pngChecks = pngBuffers.map((u) => u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47);
    const pngBgDiffers = pngBuffers.length === 2 && (pngBuffers[0].length !== pngBuffers[1].length || pngBuffers[0].some((b, i) => b !== pngBuffers[1][i]));
    const pdfEntry = exportedEntries.find(([k]) => k.endsWith(".pdf"));
    const pdfText = pdfEntry ? new TextDecoder("latin1").decode(new Uint8Array(pdfEntry[1])) : "";
    const pdfOk = pdfText.startsWith("%PDF-1.4") && pdfText.trimEnd().endsWith("%%EOF");

    // 3b. Custom export destination folders (nested path, vault root, unsafe rejection)
    await view.ioController.exportBoard({ format: "png", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5", destination: "vault", folderPath: "Custom Exports/Arch/2026" });
    const nestedExport = [...binaries.entries()].find(([k]) => k.startsWith("Custom Exports/Arch/2026/") && k.endsWith(".png"));
    const nestedBytes = nestedExport ? new Uint8Array(nestedExport[1]) : new Uint8Array();
    const nestedExportOk = Boolean(
      nestedExport &&
      nestedBytes[0] === 0x89 && nestedBytes[1] === 0x50 && nestedBytes[2] === 0x4e && nestedBytes[3] === 0x47 &&
      folders.has("Custom Exports") &&
      folders.has("Custom Exports/Arch") &&
      folders.has("Custom Exports/Arch/2026") &&
      plugin.settings.exportFolder === "Custom Exports/Arch/2026"
    );
    await view.ioController.exportBoard({ format: "pdf", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5", destination: "vault", folderPath: "" });
    const rootExport = [...binaries.entries()].find(([k]) => !k.includes("/") && k.endsWith(".pdf"));
    const rootPdfText = rootExport ? new TextDecoder("latin1").decode(new Uint8Array(rootExport[1])) : "";
    const rootExportOk = Boolean(rootExport && rootPdfText.startsWith("%PDF-1.4") && rootPdfText.trimEnd().endsWith("%%EOF"));
    const binariesBeforeBad = binaries.size;
    let badFolderRejected = false;
    try {
      await view.ioController.exportBoard({ format: "png", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5", destination: "vault", folderPath: "../escape" });
    } catch {
      badFolderRejected = true;
    }
    const badFolderClean = badFolderRejected && binaries.size === binariesBeforeBad;
    // 3c. M26: Missing image resource must abort export without writing any file
    const missingImgEl = { id: "m26-missing-img", type: "image", createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z", path: "Boards/missing-asset.png", x: 0, y: 0, width: 100, height: 100, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } };
    view.data.elements.push(missingImgEl);
    const binariesBeforeMissing = binaries.size;
    let missingImgRejected = false;
    try {
      await view.ioController.exportBoard({ format: "png", scope: "all", scale: 1, includeBackground: true, backgroundColor: "#f7f7f5", destination: "vault", folderPath: "Infinite Board Exports" });
    } catch {
      missingImgRejected = true;
    }
    view.data.elements.pop();
    const missingResourceBlocked = missingImgRejected && binaries.size === binariesBeforeMissing;
    plugin.settings.exportFolder = "Infinite Board Exports";

    // 4a. Grid Arrange + Undo
    const beforeGrid = view.data.elements.map((e) => ({ id: e.id, x: e.points[0].x, y: e.points[0].y }));
    view.selection.setSelected(["s1", "s2", "s3", "s4"]);
    view.selectionActions.gridArrangeSelection();
    const afterGrid = view.data.elements.map((e) => ({ id: e.id, x: e.points[0].x, y: e.points[0].y }));
    view.undo();
    const afterGridUndo = view.data.elements.map((e) => ({ id: e.id, x: e.points[0].x, y: e.points[0].y }));

    // 4b. Safe Attachment Trash (never vault.delete)
    const session = view.boardSession.currentForFile(boardFile);
    await view.ioController.trashUnlinkedAttachments([unlinkedAsset.path], session);

    // 5. Damaged Board Safe Repair (original bytes untouched)
    const damagedFile = new window.TestFile("Boards/Damaged.board");
    const damagedRaw = JSON.stringify({
      schemaVersion: 6,
      camera: { x: 0, y: 0, zoom: 1 },
      elements: [validStroke("good-1", 10, 10), { id: "bad", type: "stroke", points: "corrupt" }]
    });
    files.set(damagedFile.path, damagedRaw);
    await view.onLoadFile(damagedFile);
    const damagedCanSave = view.canSave;
    await view.createRepairCopyFromDamaged();
    const repairEntry = [...files.entries()].find(([k]) => k.includes("安全修复") && k.endsWith(".board"));
    const repairedParsed = repairEntry ? window.Helpers.parseBoard(repairEntry[1]) : null;
    const originalUnchanged = files.get(damagedFile.path) === damagedRaw;

    // 6. PluginSettingTab smoke test
    const tab = new window.Helpers.InfiniteBoardSettingTab(app, plugin);
    tab.containerEl = document.createElement("div");
    tab.display();
    const tabText = tab.containerEl.textContent || "";
    const settingTabHasDiagButtons = tabText.includes("一键复制诊断日志") && tabText.includes("复制并去 GitHub 反馈");

    // 7. Phase 2A E2E checks (batch recolor/resize, group/ungroup, brush favorites, copy-as-image fallback, minimap + bookmark, embed preview)
    await view.onLoadFile(boardFile);
    view.selection.setSelected(["s1", "s2"]);
    view.selectionActions.recolorSelection("#ff3b30");
    view.selectionActions.scaleSelectionStrokeSize(1.5);
    const s1AfterStyle = view.data.elements.find((e) => e.id === "s1");
    const styleOk = s1AfterStyle?.color === "#ff3b30" && s1AfterStyle?.size === 4.5;
    view.undo();
    view.undo();

    view.selection.setSelected(["s1", "s2"]);
    view.selectionActions.groupSelection();
    const groupedOk = view.selectionActions.isSelectionGrouped();
    // Verify serialized .board stays strictly Schema v5 with ZERO extra keys
    window.Helpers.validateDocumentContract(JSON.parse(JSON.stringify(view.data)));
    view.selection.setSelected(["s1"]);
    view.selectionActions.startSelection(99, { x: 40, y: 20 }, false);
    const groupExpandedSize = view.selection.selectedIds.size;
    view.selection.setSelected(["s1", "s2"]);
    view.selectionActions.ungroupSelection();
    const ungroupedOk = !view.selectionActions.isSelectionGrouped();

    // Brush favorite apply
    const favBeforeCount = plugin.settings.favoriteBrushes.length;
    view.applyBrushPreset(plugin.settings.favoriteBrushes[1]);
    const favAppliedTool = view.tool;

    // Copy selection as PNG: empty selection does nothing; clipboard failure opens confirmation modal without silent Vault write (M27)
    view.selection.clear();
    const binariesBeforeEmptyCopy = binaries.size;
    await view.ioController.copySelectionAsImage("selection");
    const emptyCopyNoWrite = binaries.size === binariesBeforeEmptyCopy && !document.querySelector(".modal");
    view.selection.setSelected(["s1"]);
    await view.ioController.copySelectionAsImage("selection");
    const copyImageExports = [...binaries.keys()].filter((k) => k.includes("-选区-") && k.endsWith(".png"));
    const clipboardModalBtn = document.querySelector(".modal .infinite-board-crop-actions button");
    const copyFallbackPrompted = Boolean(clipboardModalBtn);
    clipboardModalBtn?.click();

    // Minimap toggle + bookmark add + jump + delete
    view.toggleMinimap();
    const minimapOpen = view.minimapView?.isOpen === true;
    document.querySelector(".infinite-board-minimap-add")?.click();
    const bmCountAfterAdd = (plugin.settings.boardBookmarks[view.data.revision.documentId] ?? []).length;
    const savedCam = { ...view.data.camera };
    view.data.camera.x = 777;
    document.querySelector(".infinite-board-bookmark-chip")?.click();
    const jumpedBack = view.data.camera.x === savedCam.x;
    view.minimapView?.hide();

    // 8. Phase 2B E2E checks (Insert menu, text/sticky inline editor, note card, shapes, smart arrow connector + undo)
    view.toggleInsertMenu();
    const insertMenuOpen = Boolean(view.insertMenuEl && !view.insertMenuEl.hidden);
    const insertMenuHasShapes = Boolean(document.querySelector('[data-insert-shape]'));
    view.hideInsertMenu();

    // 8b. 独立图形工具条：打开 / 停靠循环 / 收起 / 展开 / 关闭 + 新图形
    view.toggleShapeBar();
    const shapeBarEl = document.querySelector('.infinite-board-shape-bar');
    const shapeBarOpen = Boolean(shapeBarEl && !shapeBarEl.hidden);
    const dockInitialLeft = shapeBarEl?.classList.contains('is-dock-left') === true;
    document.querySelector('[data-shape-bar-dock]')?.click();
    const dockTop = shapeBarEl?.classList.contains('is-dock-top') === true;
    document.querySelector('[data-shape-bar-dock]')?.click();
    const dockRight = shapeBarEl?.classList.contains('is-dock-right') === true;
    const dockSaved = plugin.settings.shapeBarDock;
    document.querySelector('[data-shape-bar-collapse]')?.click();
    const shapeBarCollapsed = shapeBarEl?.classList.contains('is-collapsed') === true;
    document.querySelector('[data-shape-bar-collapse]')?.click();
    const shapeBarExpanded = shapeBarEl?.classList.contains('is-collapsed') === false;
    const shapeButtonCount = document.querySelectorAll('[data-shape-kind]').length;

    document.querySelector('[data-shape-kind="rectangle"]')?.click();
    const rectInserted = view.data.elements.at(-1);
    const rectOk = rectInserted?.type === "shape" && rectInserted.kind === "rectangle";

    document.querySelector('[data-shape-kind="cylinder"]')?.click();
    const cylinderInserted = view.data.elements.at(-1);
    const cylinderOk = cylinderInserted?.type === "shape" && cylinderInserted.kind === "cylinder";

    const elementsBeforeContainer = view.data.elements.length;
    document.querySelector('[data-shape-kind="container"]')?.click();
    const containerBottom = view.data.elements[0];
    const containerOk = containerBottom?.type === "shape" && containerBottom.kind === "container"
      && view.data.elements.length === elementsBeforeContainer + 1;

    document.querySelector('[data-shape-bar-close]')?.click();
    const shapeBarClosed = Boolean(shapeBarEl && shapeBarEl.hidden);

    // 8c. 四向 + 快捷延伸：一次插入节点 + 正交箭头，一步撤销
    view.textEditorOverlay?.commitAndClose();
    const quickSource = view.selectionActions.insertShape('rectangle');
    view.selection.setSelected([quickSource.id]);
    const quickHandleCount = document.querySelectorAll('[data-quick-dir]').length;
    const elementsBeforeQuick = view.data.elements.length;
    document.querySelector('[data-quick-dir="right"]')?.click();
    const elementsAfterQuick = view.data.elements.length;
    const quickNode = view.data.elements.at(-2);
    const quickConnector = view.data.elements.at(-1);
    const quickAddOk = elementsAfterQuick === elementsBeforeQuick + 2
      && quickNode?.type === "shape" && quickNode.kind === "rectangle"
      && quickConnector?.type === "shape" && quickConnector.kind === "arrow" && quickConnector.routing === "orthogonal";
    view.textEditorOverlay?.commitAndClose();
    view.undo();
    const quickAddUndone = view.data.elements.length === elementsBeforeQuick;

    // 8d. 连线格式：切换 orthogonal / dashed 与反转方向
    const flowA = view.selectionActions.insertShape('rectangle');
    const flowB = view.selectionActions.insertShape('rectangle');
    view.selectionActions.recordSelectionUpdate([flowB], [{ ...structuredClone(flowB), x: flowB.x + 320 }], '移动节点');
    const styledConnector = view.selectionActions.connectElementsWithArrow(flowA.id, flowB.id, 'straight');
    view.selection.setSelected([styledConnector.id]);
    view.selectionActions.setSelectedRouting('orthogonal');
    view.selectionActions.setSelectedLineStyle('dashed');
    const styledAfter = view.data.elements.find((element) => element.id === styledConnector.id);
    const routingStyleOk = styledAfter?.routing === "orthogonal" && styledAfter?.lineStyle === "dashed";
    view.selectionActions.flipSelectedConnector();
    const flippedAfter = view.data.elements.find((element) => element.id === styledConnector.id);
    const flipOk = flippedAfter?.startElementId === flowB.id && flippedAfter?.endElementId === flowA.id;

    const sticky = view.selectionActions.insertTextBox("sticky", true);
    const editorOpenOnInsert = view.textEditorOverlay?.isActive() === true;
    const toolbarHiddenWhileEditing = Boolean(view.selectionToolbarView?.el?.hidden);
    const editorInput = document.querySelector(".infinite-board-text-editor-input");
    const doneBtn = document.querySelector(".infinite-board-text-editor-done");
    if (editorInput) {
      editorInput.value = "Phase 2B 便利贴验证";
      if (doneBtn) doneBtn.click();
      else view.textEditorOverlay.commitAndClose();
    }
    const stickyAfterCommit = view.data.elements.find((e) => e.id === sticky?.id);
    const stickyTextOk = stickyAfterCommit?.text === "Phase 2B 便利贴验证";

    // CR50 (MIN3-01): 90°-rotated sticky keeps unrotated Done button outside wrapper, unoccluded, inside viewport & commits
    let rotatedDoneOk = false;
    if (stickyAfterCommit) {
      stickyAfterCommit.rotation = 90;
      view.textEditorOverlay?.open(stickyAfterCommit, view.data.camera, null, false);
      const rotWrapper = document.querySelector(".infinite-board-text-editor");
      const rotDone = document.querySelector(".infinite-board-text-editor-done");
      const rotInput = document.querySelector(".infinite-board-text-editor-input");
      if (rotWrapper && rotDone && rotInput) {
        const dRect = rotDone.getBoundingClientRect();
        const cx = dRect.left + dRect.width / 2;
        const cy = dRect.top + dRect.height / 2;
        const topHit = document.elementFromPoint(cx, cy);
        const isUnoccluded = topHit === rotDone || rotDone.contains(topHit);
        const isOutsideWrapper = !rotWrapper.contains(rotDone);
        const isUnrotated = getComputedStyle(rotDone).transform === "none";
        const isInViewport = dRect.left >= 0 && dRect.top >= 0 && dRect.right <= window.innerWidth && dRect.bottom <= window.innerHeight;
        rotInput.value = "CR50 旋转完成";
        rotDone.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        const afterRot = view.data.elements.find((e) => e.id === stickyAfterCommit.id);
        rotatedDoneOk = isOutsideWrapper && isUnrotated && isUnoccluded && isInViewport && afterRot?.text === "CR50 旋转完成";
      }
      if (!rotatedDoneOk) throw new Error("CR50: rotated sticky Done button must sit outside rotated wrapper, unrotated, unoccluded, inside viewport, and commit on click");
    }

    // Unclipped sibling style popover + fill swatch update check
    view.selection.setSelected([sticky.id]);
    view.render();
    document.querySelector('[data-action="stroke-style"]')?.click();
    const popEl = document.querySelector(".infinite-board-style-popover");
    const popRect = popEl?.getBoundingClientRect();
    const stylePopoverVisible = Boolean(popEl && !popEl.hidden && popRect && popRect.width >= 160 && popRect.height >= 40 && popRect.left >= 0 && popRect.top >= 0 && popRect.right <= window.innerWidth && popRect.bottom <= window.innerHeight);
    document.querySelector('[data-refill="#d6ecff"]')?.click();
    const stickyBgOk = view.data.elements.find((e) => e.id === sticky?.id)?.backgroundColor === "#d6ecff";
    document.querySelector('[data-action="stroke-style"]')?.click();

    // Smart arrow connector follows moved endpoint and undoes in 1 step
    const shapeA = view.selectionActions.insertShape("ellipse");
    const noteFile = new window.TestFile("Notes/Linked.md");
    files.set(noteFile.path, "# Linked Note\nHello from Obsidian vault.");
    const noteCard = view.selectionActions.insertNoteCard(noteFile);
    view.selection.setSelected([shapeA.id, noteCard.id]);
    const connector = view.selectionActions.connectSelectedWithArrow();
    const connectorRotBefore = connector?.rotation ?? 0;
    const noteMoved = { ...structuredClone(noteCard), y: noteCard.y + 180 };
    view.selectionActions.recordSelectionUpdate([noteCard], [noteMoved], "移动笔记卡片");
    const connectorAfterMove = view.data.elements.find((e) => e.id === connector?.id);
    const connectorFollowed = Boolean(connectorAfterMove && Math.abs(connectorAfterMove.rotation - connectorRotBefore) > 5);
    view.undo();
    const connectorAfterUndo = view.data.elements.find((e) => e.id === connector?.id);
    const connectorUndoOk = Boolean(connectorAfterUndo && Math.abs(connectorAfterUndo.rotation - connectorRotBefore) < 0.01);

    // Markdown embed preview renders all 5 element types cleanly (including notePreviews map for M23)
    const embedCanvas = document.createElement("canvas");
    const embedNotePreviews = new Map([[noteCard.path, { title: "Demo", excerpt: "Live embed excerpt", missing: false }]]);
    const embedRendered = window.Helpers.renderBoardPreviewToCanvas(embedCanvas, view.data, plugin.settings, new Map(), embedNotePreviews);
    const embedHasPixels = embedRendered && embedCanvas.width > 0 && embedCanvas.height > 0;

    // Verify compact primary bar + mutually exclusive popovers + mixed font-size adjustment
    const visibleBarButtons = () => [...document.querySelectorAll(".infinite-board-selection-toolbar .infinite-board-selection-action")].filter((b) => !b.hidden).length;
    view.selection.setSelected([shapeA.id]);
    view.render();
    const singleBarCount = visibleBarButtons();
    view.selection.setSelected([shapeA.id, sticky.id]);
    view.render();
    const multiBarCount = visibleBarButtons();
    document.querySelector('[data-action="stroke-style"]')?.click();
    const styleOpenNow = !document.querySelector(".infinite-board-style-popover")?.hidden;
    document.querySelector('[data-font-size="24"]')?.click();
    const unified24 = view.data.elements.find((e) => e.id === shapeA.id)?.labelFontSize === 24
      && view.data.elements.find((e) => e.id === sticky.id)?.fontSize === 24;
    document.querySelector('[data-font-step="up"]')?.click();
    const stepped28 = view.data.elements.find((e) => e.id === shapeA.id)?.labelFontSize === 28
      && view.data.elements.find((e) => e.id === sticky.id)?.fontSize === 28;
    view.undo();
    view.undo();
    view.selection.setSelected([shapeA.id, sticky.id]);
    view.render();
    document.querySelector('[data-action="stroke-style"]')?.click();
    document.querySelector('[data-action="arrange-menu"]')?.click();
    const arrangeMutexOk = !document.querySelector(".infinite-board-arrange-popover")?.hidden
      && Boolean(document.querySelector(".infinite-board-style-popover")?.hidden);
    document.querySelector('[data-action="more-menu"]')?.click();
    const moreMutexOk = !document.querySelector(".infinite-board-more-popover")?.hidden
      && Boolean(document.querySelector(".infinite-board-arrange-popover")?.hidden);
    document.querySelector('[data-action="more-menu"]')?.click();
    const compactToolbarDetail = { singleBarCount, multiBarCount, styleOpenNow, unified24, stepped28, arrangeMutexOk, moreMutexOk };
    const compactToolbarOk = singleBarCount <= 4 && multiBarCount <= 6 && styleOpenNow && unified24 && stepped28 && arrangeMutexOk && moreMutexOk;

    // 8e. 四向 + 仅对流程图节点图形显示；便利贴/文字/笔记卡/分组框均隐藏
    view.textEditorOverlay?.commitAndClose();
    const quickHiddenFor = (el) => {
      view.selection.setSelected([el.id]);
      view.render();
      const ql = document.querySelector('.infinite-board-quick-add-layer');
      return Boolean(ql && ql.hidden);
    };
    const quickHiddenOnSticky = quickHiddenFor(sticky);
    const plainTextBox = view.selectionActions.insertTextBox("text", false);
    const movedPlainText = { ...structuredClone(plainTextBox), x: plainTextBox.x + 400 };
    view.selectionActions.recordSelectionUpdate([plainTextBox], [movedPlainText], "移动文字框");
    const quickHiddenOnText = quickHiddenFor(movedPlainText);
    const quickHiddenOnNote = quickHiddenFor(noteCard);
    const quickHiddenOnContainer = quickHiddenFor(containerBottom);
    const handleSource = view.selectionActions.insertShape('rectangle');
    view.selection.setSelected([handleSource.id]);
    view.render();
    const quickLayer = document.querySelector('.infinite-board-quick-add-layer');
    const quickLayerVisible = Boolean(quickLayer && !quickLayer.hidden);

    // 8f. Regression #1: Sticky note double-click edit (with 4px micro-wobble + stays open > 200ms) + grouped sticky
    view.textEditorOverlay?.commitAndClose();
    view.setTool("select");
    view.data.camera = { x: 0, y: 0, zoom: 1 };
    const stickyCreated = view.selectionActions.insertTextBox("sticky", false);
    const stickyRect = { ...structuredClone(stickyCreated), x: 640, y: 80 };
    view.selectionActions.recordSelectionUpdate([stickyCreated], [stickyRect], "移动便利贴");
    const cRect = view.canvas.getBoundingClientRect();
    const sx = cRect.left + stickyRect.x + stickyRect.width / 2;
    const sy = cRect.top + stickyRect.y + stickyRect.height / 2;
    view.selection.clear();
    const firePtr = (type, x, y, pointerId) => {
      view.canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, pointerId, pointerType: "mouse",
        button: 0, buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
        clientX: x, clientY: y, isPrimary: true
      }));
    };
    firePtr("pointerdown", sx, sy, 201);
    firePtr("pointerup", sx, sy, 201);
    firePtr("pointerdown", sx + 4, sy + 2, 202);
    firePtr("pointermove", sx + 4, sy + 2, 202);
    firePtr("pointerup", sx + 4, sy + 2, 202);
    const stickyEditorOpened = Boolean(document.querySelector(".infinite-board-text-editor"));
    // Simulate spurious immediate blur during open window (<180ms)
    document.querySelector(".infinite-board-text-editor-input")?.dispatchEvent(new FocusEvent("blur"));
    await new Promise((r) => setTimeout(r, 210));
    const stickyEditorStayedOpen = Boolean(document.querySelector(".infinite-board-text-editor"));
    const seInput = document.querySelector(".infinite-board-text-editor-input");
    if (seInput) seInput.value = "双击编辑成功";
    view.textEditorOverlay?.commitAndClose();
    const stickyDoubleEditOk = view.data.elements.find((e) => e.id === stickyRect.id)?.text === "双击编辑成功";

    // Grouped sticky note double-click edit
    view.selection.setSelected([stickyRect.id, plainTextBox.id]);
    view.selectionActions.groupSelection();
    view.selection.clear();
    firePtr("pointerdown", sx, sy, 203);
    firePtr("pointerup", sx, sy, 203);
    firePtr("pointerdown", sx + 2, sy, 204);
    firePtr("pointerup", sx + 2, sy, 204);
    const groupedStickyEditorOpened = Boolean(document.querySelector(".infinite-board-text-editor"));
    view.textEditorOverlay?.commitAndClose();
    view.selection.setSelected([stickyRect.id, plainTextBox.id]);
    view.selectionActions.ungroupSelection();

    // Hand tool double-click edit
    view.setTool("hand");
    view.selection.clear();
    const handDoubleEdited = view.selectionActions.handleDoubleTapAt({ x: stickyRect.x + stickyRect.width / 2, y: stickyRect.y + stickyRect.height / 2 });
    view.textEditorOverlay?.commitAndClose();
    view.setTool("select");

    // 8g. Regression #3: Image crop end-to-end (crop mode stays alive during drag + crop rect changes + reset-crop restores)
    const cropImg = {
      id: "e2e-crop-img", type: "image", path: "Boards/Demo.assets/crop.png",
      createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z",
      x: 640, y: 340, width: 200, height: 150, rotation: 0,
      crop: { x: 0, y: 0, width: 1, height: 1 }
    };
    view.data.elements.push(cropImg);
    view.spatialIndex.upsert(cropImg);
    view.data.camera = { x: 0, y: 0, zoom: 1 };
    view.selection.setSelected([cropImg.id]);
    view.render();
    document.querySelector('[data-action="crop"]')?.click();
    const cropModeEntered = view.selection.editMode === "crop";
    const seX = cRect.left + cropImg.x + cropImg.width;
    const seY = cRect.top + cropImg.y + cropImg.height;
    firePtr("pointerdown", seX, seY, 301);
    firePtr("pointermove", seX - 60, seY - 40, 301);
    view.selectionToolbarView.update();
    const cropModeSurvivedDrag = view.selection.editMode === "crop";
    firePtr("pointerup", seX - 60, seY - 40, 301);
    const imgAfterCrop = view.data.elements.find((e) => e.id === cropImg.id);
    const cropAppliedOk = Boolean(imgAfterCrop && imgAfterCrop.crop.width < 0.8 && imgAfterCrop.crop.height < 0.8 && imgAfterCrop.width < 150 && imgAfterCrop.height < 120);
    // Open more menu and click reset-crop
    view.selection.setSelected([cropImg.id]);
    view.selectionToolbarView.update();
    document.querySelector('[data-action="more-menu"]')?.click();
    const resetCropBtn = document.querySelector('[data-action="reset-crop"]');
    const resetCropVisible = Boolean(resetCropBtn && !resetCropBtn.hidden);
    resetCropBtn?.click();
    const imgAfterReset = view.data.elements.find((e) => e.id === cropImg.id);
    const cropResetOk = Boolean(imgAfterReset && imgAfterReset.crop.x === 0 && imgAfterReset.crop.y === 0 && imgAfterReset.crop.width === 1 && imgAfterReset.crop.height === 1 && Math.abs(imgAfterReset.width - 200) < 0.1);

    // 8h. Regression #4: Hold-to-Shape end-to-end via fast pointermoves + pause + pointerup (no tail spike!) + continued drawing cancels preview
    view.setTool("pen");
    view.selection.clear();
    const elemCountBeforeHold = view.data.elements.length;
    firePtr("pointerdown", cRect.left + 80, cRect.top + 520, 401);
    for (let i = 1; i <= 10; i++) {
      firePtr("pointermove", cRect.left + 80 + i * 22, cRect.top + 520 + Math.sin(i * 0.7) * 3, 401);
    }
    await new Promise((r) => setTimeout(r, 580));
    const heldStroke = view.currentStroke;
    const heldSnappedBeforeUp = Boolean(heldStroke && view.holdShapeScheduler.isSnapped(heldStroke.id));
    const heldPreviewLenBeforeUp = heldStroke ? (view.holdShapeScheduler.getPreview(heldStroke.id)?.points.length ?? 0) : 0;
    // Slight pen lift wobble must NOT append a spike point after snap
    firePtr("pointerup", cRect.left + 320, cRect.top + 560, 401);
    const finalizedStroke = view.data.elements.at(-1);
    const noTailSpikeAfterSnap = view.data.elements.length === elemCountBeforeHold + 1 && finalizedStroke?.points.length === heldPreviewLenBeforeUp;
    // Continued drawing past cancel threshold cancels preview and preserves raw samples
    firePtr("pointerdown", cRect.left + 80, cRect.top + 560, 402);
    for (let i = 1; i <= 10; i++) {
      firePtr("pointermove", cRect.left + 80 + i * 22, cRect.top + 560 + Math.sin(i * 0.7) * 3, 402);
    }
    await new Promise((r) => setTimeout(r, 580));
    const contStroke = view.currentStroke;
    const contSnappedBeforeMove = Boolean(contStroke && view.holdShapeScheduler.isSnapped(contStroke.id));
    const contRawCountBeforeMove = contStroke?.points.length ?? 0;
    firePtr("pointermove", cRect.left + 80 + 260, cRect.top + 600, 402);
    const contCanceledAfterMove = Boolean(contStroke && !view.holdShapeScheduler.isSnapped(contStroke.id));
    const contRawAppended = Boolean(contStroke && contStroke.points.length > contRawCountBeforeMove);
    firePtr("pointerup", cRect.left + 80 + 260, cRect.top + 600, 402);
    const contFinalizedStroke = view.data.elements.at(-1);
    const contCommittedRaw = Boolean(contFinalizedStroke && contFinalizedStroke.points.length >= contRawCountBeforeMove + 1);
    // Compare both phases with the same raster backend (Chrome may switch on repeated reads).
    const liftCanvas = document.createElement("canvas");
    liftCanvas.width = 240;
    liftCanvas.height = 140;
    const liftCtx = liftCanvas.getContext("2d", { willReadFrequently: true });
    const penEvent = (type, id, x, y, pressure) => view.canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: "pen", isPrimary: true,
      button: 0, buttons: type === "pointerup" ? 0 : 1, pressure,
      clientX: cRect.left + x, clientY: cRect.top + y
    }));
    const liftDiffs = [];
    const longLiftDiffs = [];
    for (const [kind, size, pressure, stabilization, taper] of [
      ["pen", 13.5, "strong", 0.38, 0.65], ["ballpoint", 2.5, "soft", 0, 0]
    ]) {
      const original = plugin.settings.brushes[kind];
      plugin.settings.brushes[kind] = { ...original, kind, size, pressure, stabilization, taper, inkEngine: "calligraphy" };
      view.setTool(kind, false);
      penEvent("pointerdown", 403, 30, 30, 0.2);
      for (let i = 1; i <= 100; i++) {
        const x = i <= 60 ? 30 + 2 * i : 150 - Math.max(0, i - 92) * 2;
        const y = i <= 60 ? 30 : 30 + Math.min(32, i - 60) * 2 - Math.max(0, i - 92);
        penEvent("pointermove", 403, x, y, i < 50 ? 0.2 : 0.85);
      }
      const captureInk = (stroke) => {
        liftCtx.clearRect(0, 0, 240, 140);
        view.drawStroke(liftCtx, stroke, false);
        return new Uint32Array(liftCtx.getImageData(0, 0, 240, 140).data.buffer);
      };
      const ink = view.currentStroke;
      const live = captureInk(ink);
      penEvent("pointerup", 403, 134, 86, 0);
      const final = view.data.elements.at(-1);
      const done = captureInk(final);
      if (ink.id !== final.id || final.points.length !== 101 || !live.some(Boolean)) throw new Error("missing live pen samples");
      liftDiffs.push(live.reduce((sum, px, i) => sum + Number(px !== done[i]), 0));
      if (!final.id.startsWith("stroke-ink-p1-")) throw new Error("new ink must keep its paper renderer");
      penEvent("pointerdown", 404, 20, 70, 0.2);
      let x, y;
      for (let i = 1; i <= 310; i++) {
        x = 20 + Math.min(i % 200, 200 - i % 200) * 2;
        y = 70 + 35 * Math.sin(i * 0.08);
        penEvent("pointermove", 404, x, y, i < 40 ? 0.2 : 0.85);
        if (i % 31 === 0) captureInk(view.currentStroke);
      }
      const long = view.currentStroke;
      const lastLive = captureInk(long);
      penEvent("pointerup", 404, x, y, 0);
      const completed = view.data.elements.at(-1);
      if (completed.id !== long.id || completed.points.length < 300 || !lastLive.some(Boolean)) throw new Error("lost long stroke");
      view.strokePathCache.delete(completed.id);
      const rebuilt = captureInk(completed);
      longLiftDiffs.push(lastLive.reduce((sum, px, i) => sum + Number(px !== rebuilt[i]), 0));
      plugin.settings.brushes[kind] = original;
    }
    // Zoom then complete two strokes synchronously, without a presentation frame between them.
    view.render();
    const beforeDots = view.data.elements.length;
    const buildsBefore = view.sceneRenderer.metricsSnapshot().sceneCacheBuilds;
    view.canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -24, clientX: cRect.left + 400, clientY: cRect.top + 350 }));
    for (const id of [404, 405]) {
      penEvent("pointerdown", id, id, 350, 0.6);
      penEvent("pointerup", id, id === 404 ? id : id + 12, 350, 0);
    }
    view.render();
    const dots = view.data.elements.slice(beforeDots);
    const deferredCounts = [view.deferredStaticStrokes.length, view.sceneRenderer.metricsSnapshot().sceneCacheBuilds - buildsBefore];
    await new Promise((resolve) => setTimeout(resolve, 240));
    view.render();
    const shortInk = [dots.length, dots[0]?.points.length, dots[1]?.points.length, ...deferredCounts, view.deferredStaticStrokes.length];
    view.undo();
    if (view.data.elements.length !== beforeDots + 1) throw new Error("short stroke undo");
    view.redo();
    if (view.data.elements.at(-1)?.id !== dots[1]?.id) throw new Error("short stroke redo");
    view.setTool("select");

    // 8i. Verify all 7 new polish/spec requirements:
    // #6 Header icons (paper = sticky-note, settings = settings)
    const paperActionIcon = view.headerActionEls.find((el) => el.title === "纸张与背景")?.dataset.icon ?? "";
    const settingsActionIcon = view.headerActionEls.find((el) => el.title === "画板设置")?.dataset.icon ?? "";
    // #2 Unified Freeform card inside all 3 selection popovers
    const popoverCardsOk = Boolean(
      document.querySelector(".infinite-board-style-popover .infinite-board-freeform-card")
      && document.querySelector(".infinite-board-arrange-popover .infinite-board-freeform-card")
      && document.querySelector(".infinite-board-more-popover .infinite-board-freeform-card")
    );
    const moreCardInnerBg = getComputedStyle(document.querySelector(".infinite-board-more-popover .infinite-board-more-card")).backgroundColor;
    const moreColorsBtn = document.querySelector(".infinite-board-toolbar-swatch.infinite-board-more-colors");
    const moreColorsWasActive = moreColorsBtn?.classList.contains("is-active") ?? false;
    moreColorsBtn?.classList.add("is-active");
    const moreColorsActiveShadow = moreColorsBtn ? getComputedStyle(moreColorsBtn.querySelector(".infinite-board-swatch-fill")).boxShadow : "";
    if (!moreColorsWasActive) moreColorsBtn?.classList.remove("is-active");
    // #3 & #4 Single-column shape rail + vertical drag magnetic snap
    view.shapeBarView?.setDock("left");
    view.toggleShapeBar();
    const shapeBarWidth = view.shapeBarEl.getBoundingClientRect().width;
    const shapeBarHead = view.shapeBarEl.querySelector(".infinite-board-shape-bar-head");
    const gripRect = shapeBarHead.getBoundingClientRect();
    shapeBarHead.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 501, button: 0, clientX: gripRect.left + 10, clientY: gripRect.top + 5 }));
    shapeBarHead.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 501, button: 0, clientX: gripRect.left + 10, clientY: 20 }));
    shapeBarHead.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 501, button: 0, clientX: gripRect.left + 10, clientY: 20 }));
    const shapeBarSnappedTop = plugin.settings.shapeBarOffsetY === 0;
    // Also verify dragging from anywhere on .infinite-board-shape-bar-body snaps smoothly
    const shapeBarBody = view.shapeBarEl.querySelector(".infinite-board-shape-bar-body");
    const bodyRect = shapeBarBody.getBoundingClientRect();
    shapeBarBody.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 502, button: 0, clientX: bodyRect.left + 10, clientY: bodyRect.top + 40 }));
    shapeBarBody.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 502, button: 0, clientX: bodyRect.left + 10, clientY: window.innerHeight - 20 }));
    shapeBarBody.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 502, button: 0, clientX: bodyRect.left + 10, clientY: window.innerHeight - 20 }));
    const shapeBarBodySnappedBottom = plugin.settings.shapeBarOffsetY === 1;
    // Regression: releasing mouse outside the narrow bar (on window) must stop dragging immediately
    const beforeReleaseY = view.shapeBarEl.style.getPropertyValue("--ib-shape-y");
    const beforeReleaseOffset = plugin.settings.shapeBarOffsetY;
    shapeBarBody.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 503, pointerType: "mouse", button: 0, buttons: 1, clientX: bodyRect.left + 10, clientY: bodyRect.top + 40 }));
    window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 503, pointerType: "mouse", button: 0, buttons: 0, clientX: bodyRect.left + 200, clientY: bodyRect.top + 40 }));
    shapeBarBody.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 503, pointerType: "mouse", button: 0, buttons: 0, clientX: bodyRect.left + 10, clientY: 60 }));
    const shapeBarNoStickyDrag = !view.shapeBarEl.classList.contains("is-dragging")
      && view.shapeBarEl.style.getPropertyValue("--ib-shape-y") === beforeReleaseY
      && plugin.settings.shapeBarOffsetY === beforeReleaseOffset;
    // Collapsed shape palette icon centering check across left, right, and top docks
    const collapsedCenterChecks = [];
    for (const d of ["left", "right", "top"]) {
      view.shapeBarView?.setDock(d);
      view.shapeBarView?.setCollapsed(true);
      const barRect = view.shapeBarEl.getBoundingClientRect();
      const grip = view.shapeBarEl.querySelector(".infinite-board-shape-bar-grip");
      const gripDisplay = grip ? getComputedStyle(grip).display : "none";
      const dockBtn = view.shapeBarEl.querySelector("[data-shape-bar-dock]");
      const closeBtn = view.shapeBarEl.querySelector("[data-shape-bar-close]");
      const dockDisplay = dockBtn ? getComputedStyle(dockBtn).display : "none";
      const closeDisplay = closeBtn ? getComputedStyle(closeBtn).display : "none";
      const svg = view.shapeBarEl.querySelector("button[data-shape-bar-collapse] > svg");
      const svgRect = svg?.getBoundingClientRect();
      const dx = svgRect ? Math.abs((svgRect.left + svgRect.width / 2) - (barRect.left + barRect.width / 2)) : 99;
      const dy = svgRect ? Math.abs((svgRect.top + svgRect.height / 2) - (barRect.top + barRect.height / 2)) : 99;
      collapsedCenterChecks.push({ dock: d, gripDisplay, dockDisplay, closeDisplay, dx: Number(dx.toFixed(2)), dy: Number(dy.toFixed(2)) });
    }
    view.shapeBarView?.setCollapsed(false);
    view.shapeBarView?.setDock("left");
    // Verify resting connect button and selection action are transparent (no nested white card / gray box)
    const connectRestingBg = getComputedStyle(view.shapeBarEl.querySelector(".infinite-board-shape-bar-connect")).backgroundColor;
    const selActionEl = document.querySelector(".infinite-board-selection-toolbar .infinite-board-selection-action");
    const selActionWasActive = selActionEl?.classList.contains("is-active") ?? false;
    selActionEl?.classList.remove("is-active");
    const selectionActionRestingBg = selActionEl ? getComputedStyle(selActionEl).backgroundColor : "";
    if (selActionWasActive) selActionEl?.classList.add("is-active");
    view.hideShapeBar();
    // #5 Plugin-wide diagnostics via BoardMenuPanel
    view.toggleBoardMenu();
    document.querySelector('[data-action="open-diagnostics"]')?.click();
    const diagPanelOpen = Boolean(view.diagnosticsEl && !view.diagnosticsEl.hidden);
    const diagTitle = view.diagnosticsEl.querySelector(".infinite-board-diagnostics-title")?.textContent ?? "";
    const diagEventsLogged = view.diagnostics.pluginLog.size > 0;
    const diagIssueBtnPresent = Boolean(view.diagnosticsEl.querySelector(".infinite-board-diagnostics-issue"));
    const diagNoOverflow = view.diagnosticsEl.scrollWidth <= view.diagnosticsEl.clientWidth + 2;
    const hostNote = document.body.createDiv({ cls: "private-client-omega" });
    hostNote.dispatchEvent(new Event("scroll"));
    hostNote.remove();
    const atIso = new Date().toISOString();
    const previous = new window.module.exports.default({
      loadLocalStorage: () => [
        { atIso, category: "error", event: "board-load-fail", detail: "[s1] SyntaxError:json-parse" },
        { atIso, category: "error", event: "board-load-fail", detail: "private-client-omega\n```" }
      ]
    });
    previous.loadPreviousSessionErrors();
    plugin.previousSessionErrors = previous.previousSessionErrors;
    const copyBtn = view.diagnosticsEl.querySelector(".infinite-board-diagnostics-copy");
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    let copied = "";
    let fallback = "";
    try {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async text => { copied = text; }
      } });
      copyBtn.click();
      await Promise.resolve();
      navigator.clipboard.writeText = async () => { throw new Error("denied"); };
      copyBtn.click();
      await Promise.resolve();
      const manual = document.querySelector(".modal .infinite-board-diagnostic-report");
      fallback = manual?.value ?? "";
      manual?.closest(".modal")?.remove();
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else delete navigator.clipboard;
    }
    const diagPrivacyOk = [copied, fallback].every(text => text.includes("input-scroll")
      && text.includes("[s1] SyntaxError:json-parse") && !text.includes("private-client-omega"));
    const diagReportText = view.buildDiagnosticReport();
    const diagReportV3Ok = diagReportText.includes("Infinite Whiteboard Diagnostic Report (v3)")
      && diagReportText.includes("privacy: sanitized-diagnostics (no-board-content, paths-redacted, error-codes-only)")
      && diagReportText.includes("[Sync & Write Telemetry]")
      && diagReportText.includes("cameraOnlySavesEnabled: false");
    view.diagnostics.hide(view.diagnosticsEl);
    // #7 Windows / compact UI scale keeps bottom dock compact & aligned
    view.toggleBoardMenu();
    document.querySelector('[data-ui-scale="compact"]')?.click();
    const compactScaleClass = view.contentEl.classList.contains("is-ui-compact");
    const compactDockScale = getComputedStyle(view.contentEl).getPropertyValue("--ib-dock-scale").trim();
    view.hideBoardMenu();
    document.body.classList.remove("is-ui-compact");
    view.setUiScale("auto");

    // Dot-grid paper contrast check (classic light + dark)
    const dotVisibility = [];
    for (const tone of ["classic", "dark"]) {
      const c = document.createElement("canvas");
      c.width = 200; c.height = 200;
      const cx = c.getContext("2d");
      window.Helpers.drawPaperBackground(cx, 200, 200, { x: 0, y: 0, zoom: 1 }, { pattern: "dots", tone, density: "standard", followObsidianTheme: false }, tone === "dark");
      const img = cx.getImageData(0, 0, 200, 200).data;
      const bgR = img[4], bgG = img[5], bgB = img[6];
      let dotPixels = 0;
      let maxDelta = 0;
      for (let i = 0; i < img.length; i += 4) {
        const d = Math.abs(img[i] - bgR) + Math.abs(img[i + 1] - bgG) + Math.abs(img[i + 2] - bgB);
        if (d > 18) dotPixels += 1;
        if (d > maxDelta) maxDelta = d;
      }
      dotVisibility.push({ tone, dotPixels, maxDelta });
    }

    // Bilingual live-switch check (BoardMenuPanel [data-language="en"] + Follow Obsidian)
    view.toggleBoardMenu();
    document.querySelector('[data-language="en"]')?.click();
    const enLangSaved = plugin.settings.language === "en";
    const enBoardMenuTitle = document.querySelector(".infinite-board-canvas-menu:not(.infinite-board-paper-menu):not(.infinite-board-insert-menu) .infinite-board-freeform-title")?.textContent ?? "";
    const enPaperHeaderTitle = view.headerActionEls.find((el) => el.dataset.actionKey === "paper")?.title ?? "";
    const enBoardMenuOverflow = (() => {
      const m = document.querySelector(".infinite-board-canvas-menu:not(.infinite-board-paper-menu):not(.infinite-board-insert-menu)");
      return m ? m.scrollWidth > m.clientWidth + 2 : false;
    })();
    view.hideBoardMenu();
    view.togglePaperMenu();
    const enPaperTitle = view.paperMenuEl.querySelector(".infinite-board-freeform-title")?.textContent ?? "";
    const enPaperOverflow = view.paperMenuEl.scrollWidth > view.paperMenuEl.clientWidth + 2;
    view.hidePaperMenu();
    view.toggleBoardMenu();
    document.querySelector('[data-language="auto"]')?.click();
    window.__mockHostLang = "en";
    view.refreshLanguage();
    const autoFollowEn = view.headerActionEls.find((el) => el.dataset.actionKey === "paper")?.title === "Paper & Background";
    window.__mockHostLang = "zh-CN";
    view.refreshLanguage();
    const autoFollowZh = view.headerActionEls.find((el) => el.dataset.actionKey === "paper")?.title === "纸张与背景";
    view.hideBoardMenu();

    // Rebind a linked note mid-pan, then deliver a pre-save Vault read out of order.
    const events = new Map();
    vault.on = (name, cb) => { events.set(name, cb); return {}; };
    await view.onOpen();
    const linked = new window.TestFile("Boards/Linked.board");
    const oldRaw = JSON.stringify({ ...initialBoard, elements: [{ ...noteCard, path: "Notes/old.md" }] });
    files.set(linked.path, oldRaw);
    await view.onLoadFile(linked);
    const read = vault.read;
    let releaseRead;
    vault.read = () => new Promise(resolve => { releaseRead = resolve; });
    const pending = view.checkExternalModify(linked, view.boardSession.currentForFile(linked));
    vault.read = read;
    view.setTool("hand", false);
    firePtr("pointerdown", 180, 200, 821);
    firePtr("pointermove", 240, 230, 821);
    view.render();
    const panActive = view.drawingPointer === 821 && !view.dirty;
    events.get("rename")(Object.assign(new window.TestFile("Notes/new.md"), { extension: "md" }), "Notes/old.md");
    firePtr("pointerup", 240, 230, 821);
    const saved = await view.saveNow();
    releaseRead(oldRaw);
    await pending;
    const rebindOk = panActive && saved === "saved" && view.canSave && !view.conflictDetected
      && JSON.parse(files.get(linked.path)).elements[0].path === "Notes/new.md";

    return {
      rebindOk,
      paperAfterClick,
      newBoardCheck: { createdBoardFolder, moreHidden, thirdPartyVisible, oursVisible },
      darkInkCheck: { darkActive, rawStrokeColor, dkBg, brightPixels, exportIsDark },
      inkQualityCheck,
      snappedLineKind: snappedLine?.kind ?? null,
      rawUntouchedBeforeUp,
      previewMatchesSnapped,
      heldPointCount,
      heldMatchesSnapped,
      heldTaperZero,
      beforeShapeCount,
      afterShapePush,
      afterFirstShapeUndo,
      firstUndoRestoredRaw,
      afterShapeUndo,
      rectRecognized,
      ellipseRecognized,
      exportedCount: exportedEntries.length,
      pngChecks,
      pngBgDiffers,
      pdfOk,
      nestedExportOk,
      rootExportOk,
      badFolderClean,
      missingResourceBlocked,
      gridChanged: JSON.stringify(beforeGrid) !== JSON.stringify(afterGrid),
      gridUndoRestored: JSON.stringify(beforeGrid) === JSON.stringify(afterGridUndo),
      trashed,
      deletedCount: deleted.length,
      damagedCanSave,
      repairedElementCount: repairedParsed?.elements.length ?? 0,
      repairedSchema: repairedParsed?.schemaVersion ?? 0,
      originalUnchanged,
      settingTabHasEmail: tabText.includes("wuxiansiqi@gmail.com"),
      settingTabHasPaper: tabText.includes("纸张"),
      settingTabHasShape: tabText.includes("停顿"),
      settingTabHasDiagButtons,
      styleOk,
      groupedOk,
      groupExpandedSize,
      ungroupedOk,
      favBeforeCount,
      favAppliedTool,
      copyImageExportCount: copyImageExports.length,
      emptyCopyNoWrite,
      copyFallbackPrompted,
      minimapOpen,
      bmCountAfterAdd,
      jumpedBack,
      embedHasPixels,
      insertMenuOpen,
      insertMenuHasShapes,
      shapeBarOpen,
      dockInitialLeft,
      dockTop,
      dockRight,
      dockSaved,
      shapeBarCollapsed,
      shapeBarExpanded,
      shapeButtonCount,
      shapeBarClosed,
      cylinderOk,
      containerOk,
      quickHandleCount,
      quickLayerVisible,
      quickHiddenOnSticky,
      quickHiddenOnText,
      quickHiddenOnNote,
      quickHiddenOnContainer,
      stickyEditorOpened,
      stickyEditorStayedOpen,
      stickyDoubleEditOk,
      groupedStickyEditorOpened,
      handDoubleEdited,
      cropModeEntered,
      cropModeSurvivedDrag,
      cropAppliedOk,
      resetCropVisible,
      cropResetOk,
      heldSnappedBeforeUp,
      noTailSpikeAfterSnap,
      contSnappedBeforeMove,
      contCanceledAfterMove,
      contRawAppended,
      contCommittedRaw, liftDiffs, longLiftDiffs, shortInk,
      paperActionIcon,
      settingsActionIcon,
      popoverCardsOk,
      moreCardInnerBg,
      moreColorsActiveShadow,
      shapeBarWidth,
      shapeBarSnappedTop,
      shapeBarBodySnappedBottom,
      shapeBarNoStickyDrag,
      collapsedCenterChecks,
      connectRestingBg,
      selectionActionRestingBg,
      diagPanelOpen,
      diagTitle,
      diagEventsLogged,
      diagIssueBtnPresent,
      diagNoOverflow,
      diagReportV3Ok,
      diagPrivacyOk,
      compactScaleClass,
      compactDockScale,
      dotVisibility,
      enLangSaved,
      enBoardMenuTitle,
      enPaperHeaderTitle,
      enBoardMenuOverflow,
      enPaperTitle,
      enPaperOverflow,
      autoFollowEn,
      autoFollowZh,
      quickAddOk,
      quickAddUndone,
      routingStyleOk,
      flipOk,
      rectOk,
      editorOpenOnInsert,
      toolbarHiddenWhileEditing,
      stickyTextOk,
      stylePopoverVisible,
      stickyBgOk,
      compactToolbarOk,
      compactToolbarDetail,
      connectorFollowed,
      connectorUndoOk
    };
  }, manifestVersion);

  assert.equal(featureResult.paperAfterClick.pattern, "dots");
  assert.equal(featureResult.paperAfterClick.tone, "warm");
  assert.equal(featureResult.paperAfterClick.density, "compact");
  assert.ok(featureResult.paperAfterClick.savedSettingsCount >= 3);
  assert.equal(featureResult.newBoardCheck.createdBoardFolder, "Boards", "BoardMenuPanel 新建无限画布 must pass active board folder");
  assert.equal(featureResult.newBoardCheck.moreHidden, true, "built-in more-options (...) button must be hidden on infinite board views");
  assert.equal(featureResult.newBoardCheck.thirdPartyVisible, true, "third-party view-action buttons must remain visible on infinite board views");
  assert.equal(featureResult.newBoardCheck.oursVisible, true, "custom infinite-board header actions must remain visible");
  assert.equal(featureResult.darkInkCheck.darkActive, true, "theme-dark must activate is-dark-canvas");
  assert.equal(featureResult.darkInkCheck.rawStrokeColor, "#111111", "dark wallpaper must NEVER mutate stored .board stroke color");
  assert.ok(featureResult.darkInkCheck.dkBg[0] < 50 && featureResult.darkInkCheck.dkBg[1] < 50 && featureResult.darkInkCheck.dkBg[2] < 50, `dark canvas bg must be dark: ${JSON.stringify(featureResult.darkInkCheck.dkBg)}`);
  assert.ok(featureResult.darkInkCheck.brightPixels > 20, `black ink stroke must render as bright visible pixels on dark wallpaper: brightPixels=${featureResult.darkInkCheck.brightPixels}`);
  assert.equal(featureResult.darkInkCheck.exportIsDark, true, "PNG export in dark mode must follow current dark screen background");
  // Phase 1 Handwriting Quality Assertions
  const iq = featureResult.inkQualityCheck;
  for (const sample of [iq, iq.paper]) {
    assert.ok(sample.minCornerDist < 1.8, `calligraphy smoothing must preserve sharp 90deg corners: minCornerDist=${sample.minCornerDist}`);
    assert.ok(sample.stabJitter < sample.rawJitter * 0.65, `stabilization must reduce hand jitter: stab=${sample.stabJitter} raw=${sample.rawJitter}`);
    assert.ok(sample.velRatio >= 1.22, `constant-pressure stroke must modulate width by speed: velRatio=${sample.velRatio}`);
    assert.ok(sample.fastEndR < sample.fastMidR * 0.55, `fast flick-out stroke must taper cleanly: end=${sample.fastEndR} mid=${sample.fastMidR}`);
    assert.ok(sample.slowEndR > sample.fastEndR * 1.35, `slow deliberate stop must stay fuller than fast flick: slow=${sample.slowEndR} fast=${sample.fastEndR}`);
    assert.equal(sample.calCrackPixels, 0, `thick calligraphy zigzag must have zero white cracks: cracks=${sample.calCrackPixels}`);
  }
  console.log(label, "paper", iq.paper);
  assert.equal(iq.rtCalEngine, "calligraphy", "serialization must preserve inkEngine on calligraphy strokes");
  assert.equal(iq.rtCalStab, 0.55, "serialization must preserve stabilization");
  assert.equal(iq.rtCalTaper, 0.7, "serialization must preserve taper");
  assert.equal(iq.rtLegEngine, undefined, "legacy strokes must NOT gain inkEngine during parse/serialize");
  assert.equal(iq.erasedFragEngine, "calligraphy", "partial erase must preserve inkEngine on calligraphy fragments");
  assert.equal(iq.erasedFragStab, 0.55, "partial erase must preserve stabilization");
  assert.equal(iq.erasedFragTaper, 0.7, "partial erase must preserve taper");
  assert.equal(iq.erasedLegacyEngine, undefined, "partial erase must NOT inject inkEngine onto legacy strokes");
  assert.equal(iq.interactingBeforeFit, true, "camera interaction flag should be active before fitContent");
  assert.equal(iq.interactingAfterFit, false, "fitContent must immediately clear cameraInteracting for crisp render");
  assert.equal(iq.densityCount, 3, "compact/standard/wide paper densities must render 3 distinct grids");
  assert.equal(iq.hasLivePreviewCanvas, true, "pen brush panel must render real-engine live preview canvas");
  assert.equal(iq.previewChangedOnTaper, true, "adjusting taper slider must redraw live preview canvas pixels");
  assert.equal(featureResult.snappedLineKind, "line");
  assert.equal(featureResult.rawUntouchedBeforeUp, true, "Hold-to-Shape preview must NOT mutate raw stroke points or brush before pen-up");
  assert.equal(featureResult.previewMatchesSnapped, true, "Hold-to-Shape preview must match recognized collinear line after 520ms");
  assert.ok(featureResult.heldPointCount >= 2 && featureResult.heldMatchesSnapped, "Hold-to-Shape must commit recognized collinear line on pen-up");
  assert.equal(featureResult.heldTaperZero, true, "Hold-to-Shape must zero taper & stabilization on committed snapped calligraphy geometry");
  assert.equal(featureResult.afterShapePush, featureResult.beforeShapeCount + 1);
  assert.equal(featureResult.afterFirstShapeUndo, featureResult.beforeShapeCount + 1, "1st undo after Hold-to-Shape must keep the stroke and restore raw samples");
  assert.equal(featureResult.firstUndoRestoredRaw, true, "1st undo after Hold-to-Shape must restore exact raw points and original brush snapshot");
  assert.equal(featureResult.afterShapeUndo, featureResult.beforeShapeCount, "2nd undo after Hold-to-Shape must delete the stroke");
  assert.equal(featureResult.rectRecognized, "rectangle");
  assert.equal(featureResult.ellipseRecognized, "ellipse");
  assert.equal(featureResult.exportedCount, 3);
  assert.deepEqual(featureResult.pngChecks, [true, true], "PNG exports must have valid PNG magic bytes");
  assert.equal(featureResult.pngBgDiffers, true, "PNG export with paper background must differ from transparent PNG");
  assert.equal(featureResult.pdfOk, true, "PDF export must have valid PDF 1.4 header and %%EOF trailer");
  assert.equal(featureResult.nestedExportOk, true, "PNG export must create nested target folders and persist exportFolder");
  assert.equal(featureResult.rootExportOk, true, "PDF export to vault root must save valid PDF at root path");
  assert.equal(featureResult.badFolderClean, true, "Unsafe export folder path must be rejected without writing files");
  assert.equal(featureResult.missingResourceBlocked, true, "M26: Export with missing image must abort without writing a broken file");
  assert.equal(featureResult.gridChanged, true, "Grid arrange must move selected elements");
  assert.equal(featureResult.gridUndoRestored, true, "Undo must restore positions before grid arrange");
  assert.equal(featureResult.trashed.length, 1);
  assert.equal(featureResult.trashed[0].system, true, "Unlinked attachments must go to system recycle bin");
  assert.equal(featureResult.deletedCount, 0, "Unlinked cleanup must never call vault.delete");
  assert.equal(featureResult.damagedCanSave, false, "Damaged board must open read-only");
  assert.equal(featureResult.repairedSchema, 6);
  assert.equal(featureResult.repairedElementCount, 1);
  assert.equal(featureResult.originalUnchanged, true, "Original damaged file must remain byte-for-byte untouched");
  assert.equal(featureResult.settingTabHasEmail, true);
  assert.equal(featureResult.settingTabHasPaper, true);
  assert.equal(featureResult.settingTabHasShape, true);
  assert.equal(featureResult.styleOk, true, "Batch stroke recolor/resize must update selected strokes");
  assert.equal(featureResult.groupedOk, true, "Group action must group selected elements in settings");
  assert.ok(featureResult.groupExpandedSize >= 2, "Selecting a grouped element must expand selection to group members");
  assert.equal(featureResult.ungroupedOk, true, "Ungroup action must dissolve group");
  assert.ok(featureResult.favBeforeCount >= 4 && featureResult.favAppliedTool === "pen", "Brush favorite preset must switch tool and style");
  assert.equal(featureResult.emptyCopyNoWrite, true, "Copy selection as image with empty selection must abort without writing files");
  assert.equal(featureResult.copyImageExportCount, 0, "Clipboard failure must NOT silently write a Vault file");
  assert.equal(featureResult.copyFallbackPrompted, true, "Clipboard failure must prompt user with confirmation modal");
  assert.equal(featureResult.minimapOpen, true, "Minimap toggle must open minimap");
  assert.equal(featureResult.bmCountAfterAdd, 1, "Bookmark button must save region bookmark");
  assert.equal(featureResult.jumpedBack, true, "Clicking bookmark must restore saved camera");
  assert.equal(featureResult.embedHasPixels, true, "Markdown embed preview canvas must render");
  assert.equal(featureResult.insertMenuOpen, true, "Insert menu popover must open");
  assert.equal(featureResult.insertMenuHasShapes, false, "Insert menu must no longer contain the shape section");
  assert.equal(featureResult.shapeBarOpen, true, "Shape palette bar must open from the header action");
  assert.equal(featureResult.dockInitialLeft, true, "Shape palette bar must default to the left dock");
  assert.equal(featureResult.dockTop, true, "Dock toggle must move the shape bar to the top");
  assert.equal(featureResult.dockRight, true, "Dock toggle must move the shape bar to the right");
  assert.equal(featureResult.dockSaved, "right", "Dock preference must persist into plugin settings");
  assert.equal(featureResult.shapeBarCollapsed, true, "Collapse button must collapse the shape bar");
  assert.equal(featureResult.shapeBarExpanded, true, "Collapse button must expand the shape bar again");
  assert.equal(featureResult.shapeButtonCount, 8, "Shape bar must expose the 8 flowchart and architecture shapes");
  assert.equal(featureResult.shapeBarClosed, true, "Close button must hide the shape bar");
  assert.equal(featureResult.rectOk, true, "Shape bar must insert a rectangle shape");
  assert.equal(featureResult.cylinderOk, true, "Shape bar must insert a cylinder shape");
  assert.equal(featureResult.containerOk, true, "Container frames must be inserted at the bottom layer (index 0)");
  assert.equal(featureResult.quickHandleCount, 4, "Single box selection must expose four quick-add handles");
  assert.equal(featureResult.quickLayerVisible, true, "Quick-add handles must be visible for a flowchart node shape");
  assert.equal(featureResult.quickHiddenOnSticky, true, "Quick-add handles must be hidden on sticky notes");
  assert.equal(featureResult.quickHiddenOnText, true, "Quick-add handles must be hidden on text boxes");
  assert.equal(featureResult.quickHiddenOnNote, true, "Quick-add handles must be hidden on note cards");
  assert.equal(featureResult.quickHiddenOnContainer, true, "Quick-add handles must be hidden on containers");
  assert.equal(featureResult.stickyEditorOpened, true, "Double-clicking sticky note with 4px wobble must open editor");
  assert.equal(featureResult.stickyEditorStayedOpen, true, "Sticky note editor must stay open past spurious open-window blur");
  assert.equal(featureResult.stickyDoubleEditOk, true, "Double-clicked sticky note edit must persist new text");
  assert.equal(featureResult.groupedStickyEditorOpened, true, "Double-clicking a grouped sticky note must open editor");
  assert.equal(featureResult.handDoubleEdited, true, "Double-clicking sticky note in hand tool must open editor");
  assert.equal(featureResult.cropModeEntered, true, "Clicking crop button must enter crop mode");
  assert.equal(featureResult.cropModeSurvivedDrag, true, "Crop mode must stay active during crop handle drag (never killed on frame 1)");
  assert.equal(featureResult.cropAppliedOk, true, "Dragging se crop handle must shrink image bounds and crop rect");
  assert.equal(featureResult.resetCropVisible, true, "More menu must expose 还原裁剪 when image is cropped");
  assert.equal(featureResult.cropResetOk, true, "Clicking 还原裁剪 must restore full image bounds and crop {0,0,1,1}");
  assert.equal(featureResult.heldSnappedBeforeUp, true, "Rapid pointermoves + hold pause must snap Hold-to-Shape before pointerup");
  assert.equal(featureResult.noTailSpikeAfterSnap, true, "Lifting pointer after snap must not append a stray tail spike");
  assert.equal(featureResult.contSnappedBeforeMove, true, "Second Hold-to-Shape stroke must enter snap preview before continued move");
  assert.equal(featureResult.contCanceledAfterMove, true, "Continuing to draw past cancel threshold must cancel Hold-to-Shape preview");
  assert.equal(featureResult.contRawAppended, true, "Continued move after canceling preview must append raw stroke sample");
  assert.deepEqual(featureResult.longLiftDiffs, [0, 0], "multi-chunk live ink must match cold reconstruction");
  assert.deepEqual(featureResult.liftDiffs, [0, 0], "pen and ballpoint must match final ink at lift");
  assert.deepEqual(featureResult.shortInk, [2, 1, 2, 2, 0, 0], "zoom defers both sub-frame marks until settle without a scene rebuild");
  console.log(label, { calCrackPixels: iq.calCrackPixels, liftDiffs: featureResult.liftDiffs, longLiftDiffs: featureResult.longLiftDiffs, shortInk: featureResult.shortInk });
  assert.equal(featureResult.contCommittedRaw, true, "Pen-up after canceling preview must commit full raw stroke without losing samples");
  assert.equal(featureResult.paperActionIcon, "sticky-note", "Paper header button must use sticky-note paper icon");
  assert.equal(featureResult.settingsActionIcon, "settings", "Settings header button must use settings gear icon");
  assert.equal(featureResult.popoverCardsOk, true, "Style, arrange, and more popovers must wrap rows in unified .infinite-board-freeform-card");
  assert.equal(featureResult.moreCardInnerBg, "rgba(0, 0, 0, 0)", "More popover inner card must be transparent to prevent double-card bezel");
  assert.equal(featureResult.moreColorsActiveShadow, "none", "Custom rainbow color swatch must not render an extra outer blue ring when active");
  assert.ok(featureResult.shapeBarWidth > 30 && featureResult.shapeBarWidth <= 68, `Left/right shape bar must be slim single-column: width=${featureResult.shapeBarWidth}`);
  assert.equal(featureResult.shapeBarSnappedTop, true, "Dragging shape bar head to top must magnetically snap shapeBarOffsetY to 0");
  assert.equal(featureResult.shapeBarBodySnappedBottom, true, "Dragging anywhere on shape bar body to bottom must magnetically snap shapeBarOffsetY to 1");
  assert.equal(featureResult.shapeBarNoStickyDrag, true, "Releasing mouse outside the shape bar must terminate drag immediately with no sticky movement");
  for (const check of featureResult.collapsedCenterChecks) {
    assert.equal(check.gripDisplay, "none", `Collapsed shape bar (${check.dock}) must hide drag grip`);
    assert.equal(check.dockDisplay, "none", `Collapsed shape bar (${check.dock}) must hide dock button`);
    assert.equal(check.closeDisplay, "none", `Collapsed shape bar (${check.dock}) must hide close button`);
    assert.ok(check.dx <= 1 && check.dy <= 1, `Collapsed shape bar icon (${check.dock}) must be centered: dx=${check.dx}, dy=${check.dy}`);
  }
  assert.equal(featureResult.connectRestingBg, "rgba(0, 0, 0, 0)", "Resting connect button must match shape bar items with transparent background");
  assert.equal(featureResult.selectionActionRestingBg, "rgba(0, 0, 0, 0)", "Resting selection toolbar button must have transparent background (no gray box)");
  assert.equal(featureResult.diagPanelOpen, true, "BoardMenuPanel 诊断与日志 must open diagnostics panel");
  assert.equal(featureResult.diagTitle, "插件诊断与日志", "Diagnostics panel must use plugin-wide title");
  assert.equal(featureResult.diagEventsLogged, true, "Plugin-wide diagnostics log must capture non-pen events");
  assert.equal(featureResult.diagIssueBtnPresent, true, "Diagnostics panel must expose GitHub feedback button");
  assert.equal(featureResult.diagNoOverflow, true, "Diagnostics panel buttons must not overflow horizontally");
  assert.equal(featureResult.diagReportV3Ok, true, "Diagnostics report must use v3 format with privacy note and sync telemetry");
  assert.equal(featureResult.diagPrivacyOk, true, "Copy and manual fallback must exclude private DOM classes and raw storage strings");
  assert.equal(featureResult.rebindOk, true, "A note rename during hand pan must persist and a delayed old read must not lock the board");
  assert.equal(featureResult.settingTabHasDiagButtons, true, "Settings tab must expose one-click diagnostics copy and GitHub feedback buttons");
  assert.equal(featureResult.compactScaleClass, true, "Selecting compact UI scale must apply is-ui-compact class");
  assert.equal(featureResult.compactDockScale, "0.84", "Compact UI scale must set --ib-dock-scale to 0.84");
  for (const dv of featureResult.dotVisibility) {
    assert.ok(dv.dotPixels >= 25 && dv.maxDelta >= 60, `Dot-grid paper (${dv.tone}) must render crisp visible dots: ${JSON.stringify(dv)}`);
  }
  assert.equal(featureResult.enLangSaved, true, "Clicking EN in BoardMenuPanel must persist language=en");
  assert.equal(featureResult.enBoardMenuTitle, "Board Settings", "BoardMenuPanel must switch immediately to English");
  assert.equal(featureResult.enPaperHeaderTitle, "Paper & Background", "Header action tooltips must switch immediately to English");
  assert.equal(featureResult.enBoardMenuOverflow, false, "English BoardMenuPanel must not overflow horizontally");
  assert.equal(featureResult.enPaperTitle, "Paper & Background", "PaperMenuPanel must switch immediately to English");
  assert.equal(featureResult.enPaperOverflow, false, "English PaperMenuPanel must not overflow horizontally");
  assert.equal(featureResult.autoFollowEn, true, "Auto language mode must follow Obsidian getLanguage()=en");
  assert.equal(featureResult.autoFollowZh, true, "Auto language mode must follow Obsidian getLanguage()=zh-CN");
  assert.equal(featureResult.quickAddOk, true, "Quick add must insert a node plus an orthogonal arrow in one command");
  assert.equal(featureResult.quickAddUndone, true, "One undo must remove both the quick-added node and its arrow");
  assert.equal(featureResult.routingStyleOk, true, "Connector routing and line style must switch to orthogonal and dashed");
  assert.equal(featureResult.flipOk, true, "Flip must swap connector endpoints");
  assert.equal(featureResult.editorOpenOnInsert, true, "Inserting sticky note must open inline text editor");
  assert.equal(featureResult.toolbarHiddenWhileEditing, true, "Selection toolbar must hide while inline text editor is active");
  assert.equal(featureResult.stickyTextOk, true, "Inline text editor Done button must persist sticky note text");
  assert.equal(featureResult.stylePopoverVisible, true, "Style format popover must render unclipped inside viewport bounds");
  assert.equal(featureResult.stickyBgOk, true, "Fill swatch click must update sticky note backgroundColor");
  assert.equal(featureResult.compactToolbarOk, true, `Compact toolbar checks failed: ${JSON.stringify(featureResult.compactToolbarDetail)}`);
  assert.equal(featureResult.connectorFollowed, true, "Smart arrow connector must follow moved endpoint");
  assert.equal(featureResult.connectorUndoOk, true, "Single undo must restore both moved card and connector");
  assert.deepEqual(pageErrors, [], `Feature E2E page errors: ${pageErrors.join("; ")}`);
  await context.close();

  // 2. Light & Dark Mode HMI Integrity across Desktop / Tablet / Phone
  const viewports = [
    { mode: "desktop", width: 1280, height: 800 },
    { mode: "tablet", width: 1024, height: 820 },
    { mode: "phone", width: 390, height: 844 }
  ];
  for (const theme of ["theme-light", "theme-dark"]) {
    for (const vp of viewports) {
      const vpCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.mode !== "desktop",
        isMobile: vp.mode !== "desktop",
        deviceScaleFactor: 1
      });
      const vpPage = await vpCtx.newPage();
      const errs = [];
      vpPage.on("pageerror", (e) => errs.push(e.message));
      await vpPage.setContent('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div class="infinite-board-view"></div></body>');
      await vpPage.addStyleTag({ content: hostCSS });
      await vpPage.addStyleTag({ content: stylesCss });
      await vpPage.addStyleTag({ content: "html,body{margin:0;width:100%;height:100%}.infinite-board-view{height:100%}" });
      await vpPage.evaluate(({ mode, theme, polyfills }) => {
        eval(polyfills);
        document.body.className = `${theme} ${mode === "desktop" ? "" : "is-mobile"} is-${mode}`;
        class Host {
          constructor(leafOrApp) {
            this.leaf = leafOrApp;
            this.app = leafOrApp?.app ?? { vault: { configDir: ".obsidian", adapter: { getResourcePath: () => "" }, getAbstractFileByPath: () => null } };
            this.contentEl = document.querySelector(".infinite-board-view");
            this.cleanups = [];
          }
          registerDomEvent(el, type, fn, options) { el.addEventListener(type, fn, options); this.register(() => el.removeEventListener(type, fn, options)); }
          register(fn) { this.cleanups.push(fn); }
          load() {}
          unload() { for (const cleanup of this.cleanups.splice(0)) cleanup(); }
          addAction() { return document.createElement("button"); }
        }
        window.module = { exports: {} };
        window.require = () => ({
          Component: Host, FileView: Host, MarkdownRenderChild: Host, Modal: Host, FuzzySuggestModal: Host, Plugin: Host, PluginSettingTab: Host, Setting: class {}, Notice: Host, TFile: Host, TFolder: Host,
          Platform: { isDesktop: mode === "desktop", isTablet: mode === "tablet", isPhone: mode === "phone", isIosApp: mode !== "desktop" },
          getLanguage: () => "zh",
          normalizePath: (p) => p,
          setIcon(el, name) { el.innerHTML = `<svg data-icon="${name}" class="svg-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"></circle></svg>`; }
        });
      }, { mode: vp.mode, theme, polyfills: domPolyfills });
      await vpPage.addScriptTag({ content: mainJs + "\nwindow.ViewUnderTest = InfiniteBoardView; window.SettingsUnderTest = DEFAULT_SETTINGS;" });
      const check = await vpPage.evaluate(async (manifestVersion) => {
        const view = new window.ViewUnderTest({}, {
          manifest: { id: "infinite-board-dev", version: manifestVersion },
          settings: structuredClone(window.SettingsUnderTest),
          saveSettings: async () => {},
          refreshOpenViews: () => {},
          openWelcomeGuide: () => {},
          unsavedRecovery: { list: () => [], complete: () => {}, capture: () => {}, size: 0 }
        });
        view.buildUi();
        view.toggleBoardMenu();
        const inViewport = (selector) => {
          const el = document.querySelector(selector);
          if (!el) return { found: false };
          const r = el.getBoundingClientRect();
          return {
            found: true,
            width: r.width,
            height: r.height,
            inside: r.width > 0 && r.height > 0 && r.left >= -2 && r.top >= -2 && r.right <= window.innerWidth + 2 && r.bottom <= window.innerHeight + 2
          };
        };
        const menu = inViewport('.infinite-board-canvas-menu[aria-label="画板设置"]');
        const menuText = document.querySelector('.infinite-board-canvas-menu[aria-label="画板设置"]')?.textContent ?? "";
        view.hideBoardMenu();
        view.togglePaperMenu();
        const paperMenu = inViewport('.infinite-board-paper-menu[aria-label="纸张与背景"]');
        const paperDarkAuto = document.body.classList.contains("theme-dark")
          ? view.contentEl.classList.contains("is-dark-canvas")
          : !view.contentEl.classList.contains("is-dark-canvas");
        const fitBtnInPill = inViewport('.infinite-board-zoom-pill [data-fit-content="true"]');
        const zoomBefore = document.querySelector(".infinite-board-zoom-value")?.textContent;
        document.querySelector('[aria-label="放大画布"]')?.click();
        view.updateZoomPill();
        const zoomAfter = document.querySelector(".infinite-board-zoom-value")?.textContent;

        // Open shape bar + select a node + open style popover to verify Obsidian app.css
        // tablet/phone button padding rules never crush icons to 0px or squash circles.
        view.hidePaperMenu();
        view.toggleShapeBar();
        const shapeCtrls = [...document.querySelectorAll(".infinite-board-shape-bar-control")].map((btn) => {
          const svg = btn.querySelector("svg");
          const sr = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
          return { w: btn.offsetWidth, h: btn.offsetHeight, sw: sr.width, sh: sr.height };
        });
        view.toggleShapeBarCollapsed();
        const collapsedBtn = document.querySelector(".infinite-board-shape-bar.is-collapsed [data-shape-bar-collapse]");
        const collapsedRect = { width: collapsedBtn?.offsetWidth ?? 0, height: collapsedBtn?.offsetHeight ?? 0 };
        const collapsedSvg = collapsedBtn?.querySelector("svg")?.getBoundingClientRect() ?? { width: 0, height: 0 };
        view.toggleShapeBarCollapsed();
        view.hideShapeBar();

        const minimapBtn = document.querySelector(".infinite-board-minimap-toggle");
        const minimapRect = { width: minimapBtn?.offsetWidth ?? 0, height: minimapBtn?.offsetHeight ?? 0 };
        const minimapBox = minimapBtn?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0, height: 0 };
        const zoomBox = document.querySelector(".infinite-board-zoom-pill")?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0, height: 0 };
        const statusBox = document.querySelector(".infinite-board-save-status")?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0, height: 0 };
        const toolbarBox = document.querySelector(".infinite-board-toolbar")?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0, height: 0 };
        const lum = (el) => {
          const m = el ? getComputedStyle(el).backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/) : null;
          if (!m) return -1;
          return 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
        };
        const savedPaper = structuredClone(view.plugin.settings.paper);
        view.plugin.settings.paper.followObsidianTheme = false;
        view.plugin.settings.paper.tone = "dark";
        view.refreshPaperAppearance();
        const darkCanvasActive = view.contentEl.classList.contains("is-dark-canvas");
        const darkChromeLum = {
          zoom: lum(document.querySelector(".infinite-board-zoom-pill")),
          status: lum(document.querySelector(".infinite-board-save-status")),
          toolbar: lum(document.querySelector(".infinite-board-toolbar")),
          readerDock: lum(document.querySelector(".infinite-board-phone-reader-dock")),
          annotateBar: lum(document.querySelector(".infinite-board-phone-annotate-bar"))
        };
        view.plugin.settings.paper = savedPaper;
        view.refreshPaperAppearance();
        const phoneReaderDock = document.querySelector(".infinite-board-phone-reader-dock");
        const phoneReaderDockBox = phoneReaderDock?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
        const phoneAnnotateHeaderBefore = view.headerActionEls.length;
        const phoneFitFound = inViewport('.infinite-board-phone-reader-dock [data-fit-content="true"]');
        const phoneSaveHiddenWhenSaved = document.querySelector(".infinite-board-save-status")
          ? getComputedStyle(document.querySelector(".infinite-board-save-status")).display === "none"
          : false;
        let phoneAnnotateCheck = null;
        if (phoneReaderDock) {
          view.setPhoneAnnotateMode(true);
          const barEl = document.querySelector(".infinite-board-phone-annotate-bar");
          const barBox = barEl?.getBoundingClientRect() ?? { width: 0, height: 0, bottom: 0 };
          phoneAnnotateCheck = {
            headerCountReader: phoneAnnotateHeaderBefore,
            headerCountAnnotate: view.headerActionEls.length,
            headerActiveInAnnotate: view.headerActionEls[0]?.classList.contains("is-active") ?? false,
            dockHiddenInAnnotate: getComputedStyle(phoneReaderDock).display === "none",
            barVisible: Boolean(barEl && !barEl.hidden && barBox.width > 0 && barBox.height > 0),
            barHeight: barBox.height,
            barBottom: barBox.bottom,
            tools: barEl?.querySelectorAll("[data-phone-tool]").length ?? 0,
            colors: barEl?.querySelectorAll("[data-phone-color]").length ?? 0,
            colorLabelsLocalized: [...(barEl?.querySelectorAll("[data-phone-color]") ?? [])].every((el) => {
              const label = el.getAttribute("aria-label") || "";
              return label.length > 0 && !label.startsWith("#");
            }),
            closeButtons: barEl?.querySelectorAll('[data-phone-action="close"]').length ?? 0,
            insertButtons: barEl?.querySelectorAll('[data-phone-action="insert"]').length ?? 0
          };
          barEl?.querySelector('[data-phone-action="close"]')?.click();
          phoneAnnotateCheck.closedViaPill = view.phoneAnnotateMode === false && view.tool === "hand" && !(view.headerActionEls[0]?.classList.contains("is-active") ?? false);
        }
        const phoneTitlePresent = Boolean(document.querySelector(".infinite-board-phone-title"));
        const phoneChromeLum = {
          readerDock: lum(document.querySelector(".infinite-board-phone-reader-dock")),
          annotateBar: lum(document.querySelector(".infinite-board-phone-annotate-bar"))
        };
        const lightChromeLum = {
          zoom: lum(document.querySelector(".infinite-board-zoom-pill")),
          status: lum(document.querySelector(".infinite-board-save-status")),
          toolbar: lum(document.querySelector(".infinite-board-toolbar")),
          readerDock: lum(document.querySelector(".infinite-board-phone-reader-dock")),
          annotateBar: lum(document.querySelector(".infinite-board-phone-annotate-bar"))
        };
        const minimapSvg = minimapBtn?.querySelector("svg")?.getBoundingClientRect() ?? { width: 0, height: 0 };
        const zoomSvgs = [...document.querySelectorAll(".infinite-board-zoom-btn svg")].map((svg) => {
          const r = svg.getBoundingClientRect();
          return { w: r.width, h: r.height };
        });

        const now = "2026-12-25T00:00:00.000Z";
        view.data.elements.push({
          id: "hmi-rect",
          type: "shape",
          kind: "rectangle",
          x: 200,
          y: 200,
          width: 160,
          height: 100,
          rotation: 0,
          strokeColor: "#007aff",
          fillColor: "#e8f2ff",
          strokeWidth: 2.5,
          createdAt: now,
          updatedAt: now
        });
        view.setTool("select");
        view.viewport.reset(true);
        view.selection.setSelected(["hmi-rect"]);
        view.selectionToolbarView.styleOpen = true;
        view.selectionToolbarView.update();
        view.quickAddView?.update();
        const quickBtns = [...document.querySelectorAll(".infinite-board-quick-add")].map((btn) => {
          const sr = btn.querySelector("svg")?.getBoundingClientRect() ?? { width: 0, height: 0 };
          return { w: btn.offsetWidth, h: btn.offsetHeight, sw: sr.width, sh: sr.height };
        });
        const swatches = [...document.querySelectorAll(".infinite-board-style-swatch")].map((btn) => ({
          w: btn.offsetWidth, h: btn.offsetHeight
        }));
        const fontChips = [...document.querySelectorAll(".infinite-board-font-chip")].map((btn) => ({
          w: btn.offsetWidth, h: btn.offsetHeight
        }));
        // Check arrange & more popovers geometry on tablet/desktop
        view.selectionToolbarView.togglePopover?.("arrange");
        view.selection.setSelected(["hmi-rect", "hmi-rect"]);
        const moreBtnEl = document.querySelector('[data-action="more-menu"]');
        moreBtnEl?.click();
        const moreRows = [...document.querySelectorAll(".infinite-board-more-row")].filter((el) => !el.hidden).map((el) => {
          const sr = el.querySelector("svg")?.getBoundingClientRect() ?? { width: 0, height: 0 };
          return { w: el.offsetWidth, h: el.offsetHeight, sw: sr.width, sh: sr.height };
        });
        moreBtnEl?.click();
        view.selection.setSelected(["hmi-rect"]);
        view.selectionToolbarView.styleOpen = true;
        view.selectionToolbarView.update();

        // E2E: double-tap shape (with realistic 1.5px jitter) -> click wrapper padding stays open
        // -> type text -> single-click canvas outside shape commits, clears selection, no move/drag.
        const canvasEl = view.canvas;
        const canvasRect = canvasEl.getBoundingClientRect();
        const shapeCx = canvasRect.left + 200 + 80;
        const shapeCy = canvasRect.top + 200 + 50;
        const dispatchPointer = (target, type, x, y, pointerId) => {
          target.dispatchEvent(new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId,
            pointerType: "mouse",
            button: 0,
            buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
            clientX: x,
            clientY: y,
            isPrimary: true
          }));
        };
        view.spatialIndex.upsert(view.data.elements.find((e) => e.id === "hmi-rect"));
        view.selection.clear();
        dispatchPointer(canvasEl, "pointerdown", shapeCx, shapeCy, 101);
        dispatchPointer(canvasEl, "pointerup", shapeCx, shapeCy, 101);
        dispatchPointer(canvasEl, "pointerdown", shapeCx + 1.5, shapeCy + 1, 102);
        dispatchPointer(canvasEl, "pointermove", shapeCx + 1.5, shapeCy + 1, 102);
        dispatchPointer(canvasEl, "pointerup", shapeCx + 1.5, shapeCy + 1, 102);
        // Also fire native dblclick right after pointerup #2 to verify no race steals focus
        canvasEl.dispatchEvent(new MouseEvent("dblclick", {
          bubbles: true,
          cancelable: true,
          clientX: shapeCx + 1.5,
          clientY: shapeCy + 1
        }));
        const editorEl = document.querySelector(".infinite-board-text-editor");
        const editorInput = editorEl?.querySelector("textarea");
        const editorOpened = Boolean(editorEl && editorInput);
        const editorFocusedOnOpen = document.activeElement === editorInput;

        // Clicking empty padding area inside the shape editor wrapper must keep editor open
        let stayedOpenAfterPaddingClick = false;
        if (editorEl && editorInput) {
          editorEl.dispatchEvent(new PointerEvent("pointerdown", {
            bubbles: true, cancelable: true, pointerId: 103, pointerType: "mouse", clientX: shapeCx, clientY: shapeCy - 35
          }));
          stayedOpenAfterPaddingClick = document.querySelector(".infinite-board-text-editor") !== null;
          editorInput.value = "流程节点A";
          editorInput.dispatchEvent(new Event("input", { bubbles: true }));
        }

        // Single-click blank canvas OUTSIDE the shape must commit, close editor, deselect, and not move/drag
        const outX = canvasRect.left + 80;
        const outY = canvasRect.top + 80;
        dispatchPointer(canvasEl, "pointerdown", outX, outY, 104);
        dispatchPointer(canvasEl, "pointermove", outX + 20, outY + 20, 104);
        dispatchPointer(canvasEl, "pointerup", outX + 20, outY + 20, 104);
        const closedImmediately = document.querySelector(".infinite-board-text-editor:not(.is-closing)") === null;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const rectAfter = view.data.elements.find((e) => e.id === "hmi-rect");
        // Pixel test: thick tight-zigzag red stroke must have ZERO white crack pixels along interior
        // AND high-pressure segment must be measurably wider than low-pressure segment.
        const zzCanvas = document.createElement("canvas");
        zzCanvas.width = 240;
        zzCanvas.height = 140;
        const zzCtx = zzCanvas.getContext("2d");
        zzCtx.fillStyle = "#ffffff";
        zzCtx.fillRect(0, 0, 240, 140);
        const zzPoints = [];
        for (let i = 0; i <= 60; i++) {
          zzPoints.push({
            x: 30 + i * 2.8,
            y: 70 + Math.sin(i * 0.85) * 14,
            pressure: i < 25 ? 0.12 : 0.9,
            time: i * 4
          });
        }
        view.drawStroke(zzCtx, {
          id: "zz-crack-test",
          type: "stroke",
          tool: "pen",
          color: "#ff3b30",
          size: 14,
          opacity: 1,
          brush: { kind: "pen", color: "#ff3b30", size: 14, opacity: 1, pressure: "strong" },
          points: zzPoints
        });
        const img = zzCtx.getImageData(0, 0, 240, 140).data;
        const isWhite = (x, y) => {
          const idx = (y * 240 + x) * 4;
          return img[idx] > 240 && img[idx + 1] > 240 && img[idx + 2] > 240;
        };
        let whiteCracksOnCenterline = 0;
        for (const p of zzPoints.slice(2, -2)) {
          if (isWhite(Math.round(p.x), Math.round(p.y))) whiteCracksOnCenterline += 1;
        }
        const columnInkCount = (x) => {
          let count = 0;
          for (let y = 0; y < 140; y++) if (!isWhite(x, y)) count += 1;
          return count;
        };
        let lowSum = 0;
        let highSum = 0;
        for (let x = 45; x < 85; x++) lowSum += columnInkCount(x);
        for (let x = 135; x < 175; x++) highSum += columnInkCount(x);
        const zigzagCheck = { whiteCracksOnCenterline, lowAvgHeight: lowSum / 40, highAvgHeight: highSum / 40 };

        const textEditFlow = {
          editorOpened,
          editorFocusedOnOpen,
          stayedOpenAfterPaddingClick,
          closedImmediately,
          closedAfterOutsideClick: document.querySelector(".infinite-board-text-editor") === null,
          label: rectAfter?.label ?? null,
          x: rectAfter?.x ?? null,
          y: rectAfter?.y ?? null,
          selectedCount: view.selection.selectedIds.size,
          hasActiveDrag: view.selection.dragView !== null,
          elementCount: view.data.elements.length
        };

        // Verify single-click pen selection (no 3-step hover trap) + 2nd-click opens brush panel.
        view.setTool("pen", false);
        const ballBtn = document.querySelector('[data-tool="ballpoint"]');
        const ballObj = ballBtn?.querySelector(".infinite-board-stationery-object");
        const inactiveTransform = ballObj ? getComputedStyle(ballObj).transform : "";
        ballBtn?.click();
        const afterFirstClickTool = view.tool;
        const afterFirstClickActive = ballBtn?.classList.contains("is-active") ?? false;
        const isDesktopView = document.querySelector(".infinite-board-view")?.classList.contains("is-desktop") ?? false;
        if (isDesktopView) await new Promise((resolve) => setTimeout(resolve, 200));
        const activeTransform = ballObj ? getComputedStyle(ballObj).transform : "";
        const panelHiddenAfterFirst = view.brushPanel?.hidden ?? true;
        ballBtn?.click();
        const panelOpenAfterSecond = view.brushPanel ? !view.brushPanel.hidden : false;
        view.brushPanel.hidden = true;
        view.brushPanelView?.dispose();
        const penTapCheck = {
          afterFirstClickTool,
          afterFirstClickActive,
          inactiveTransform,
          activeTransform,
          panelHiddenAfterFirst,
          panelOpenAfterSecond
        };

        return {
          menu,
          paperMenu,
          paperDarkAuto,
          fitBtnInPill,
          zoom: inViewport(".infinite-board-zoom-pill"),
          status: inViewport(".infinite-board-save-status"),
          toolbar: inViewport(".infinite-board-toolbar"),
          menuText,
          zoomBefore,
          zoomAfter,
          shapeCtrls,
          collapsed: { w: collapsedRect.width, h: collapsedRect.height, sw: collapsedSvg.width, sh: collapsedSvg.height },
          minimap: { w: minimapRect.width, h: minimapRect.height, sw: minimapSvg.width, sh: minimapSvg.height },
          bottomLayout: {
            toolbarRight: toolbarBox.right,
            toolbarBottom: toolbarBox.bottom,
            zoomLeft: zoomBox.left,
            zoomRight: zoomBox.right,
            zoomTop: zoomBox.top,
            zoomBottom: zoomBox.bottom,
            statusLeft: statusBox.left,
            statusRight: statusBox.right,
            statusTop: statusBox.top,
            statusBottom: statusBox.bottom,
            minimapLeft: minimapBox.left,
            minimapTop: minimapBox.top,
            minimapBottom: minimapBox.bottom
          },
          darkCanvasChrome: {
            darkCanvasActive,
            lightChromeLum,
            darkChromeLum
          },
          phoneReaderCheck: {
            dockBox: { width: phoneReaderDockBox.width, height: phoneReaderDockBox.height, bottom: phoneReaderDockBox.bottom },
            fitFound: phoneFitFound,
            saveHiddenWhenSaved: phoneSaveHiddenWhenSaved,
            titlePresent: phoneTitlePresent,
            chromeLum: phoneChromeLum,
            annotate: phoneAnnotateCheck
          },
          zoomSvgs,
          quickBtns,
          swatches,
          fontChips,
          moreRows,
          textEditFlow,
          zigzagCheck,
          penTapCheck,
          tier1ActiveCheck: (() => {
            const viewEl = document.querySelector(".infinite-board-view");
            const probe = (cls) => {
              const btn = document.createElement("button");
              btn.className = `${cls} is-active`;
              viewEl.appendChild(btn);
              const cs = getComputedStyle(btn);
              const res = { cls, bg: cs.backgroundColor, color: cs.color };
              btn.remove();
              return res;
            };
            const probeNested = (parentCls, childCls) => {
              const wrap = document.createElement("div");
              wrap.className = parentCls;
              const btn = document.createElement("button");
              btn.className = `${childCls} is-active`;
              wrap.appendChild(btn);
              viewEl.appendChild(wrap);
              const cs = getComputedStyle(btn);
              const res = { cls: `${parentCls} > ${childCls}`, bg: cs.backgroundColor, color: cs.color };
              wrap.remove();
              return res;
            };
            return [
              (() => {
                const leaf = document.querySelector('.workspace-leaf-content[data-type="infinite-board-view"]');
                const actions = leaf?.querySelector(".view-actions") ?? viewEl;
                const btn = document.createElement("button");
                btn.className = "clickable-icon view-action infinite-board-header-action is-active";
                actions.appendChild(btn);
                const cs = getComputedStyle(btn);
                const res = { cls: "real-header-action", bg: cs.backgroundColor, color: cs.color };
                btn.remove();
                return res;
              })(),
              probe("infinite-board-header-action"),
              probeNested("infinite-board-toolbar", "infinite-board-navigation-tool"),
              probeNested("infinite-board-canvas-menu", "infinite-board-density-chip"),
              probeNested("infinite-board-brush-panel", "infinite-board-option"),
              probe("infinite-board-selection-action"),
              probe("infinite-board-font-chip"),
              probe("infinite-board-style-chip"),
              probe("infinite-board-shape-bar-item infinite-board-shape-bar-connect"),
              probe("infinite-board-minimap-toggle")
            ];
          })()
        };
      }, manifestVersion);
      assert.deepEqual(errs, [], `${theme}/${vp.mode} page errors: ${errs.join("; ")}`);
      assert.ok(check.menu.found && check.menu.inside, `${theme}/${vp.mode} BoardMenuPanel clipped or missing: ${JSON.stringify(check.menu)}`);
      assert.ok(check.paperMenu.found && check.paperMenu.inside, `${theme}/${vp.mode} PaperMenuPanel clipped or missing: ${JSON.stringify(check.paperMenu)}`);
      assert.equal(check.paperDarkAuto, true, `${theme}/${vp.mode} canvas dark/light mode must follow Obsidian theme`);
      if (vp.mode !== "phone") {
        assert.ok(check.fitBtnInPill.found && check.fitBtnInPill.inside, `${theme}/${vp.mode} fit-to-screen button inside zoom pill clipped or missing: ${JSON.stringify(check.fitBtnInPill)}`);
        assert.ok(check.zoom.found && check.zoom.inside, `${theme}/${vp.mode} ZoomPill clipped or missing: ${JSON.stringify(check.zoom)}`);
        assert.ok(check.status.found && check.status.inside, `${theme}/${vp.mode} SaveStatus clipped or missing: ${JSON.stringify(check.status)}`);
        assert.ok(check.toolbar.found && check.toolbar.width > 0, `${theme}/${vp.mode} CreativeToolbar missing`);
        assert.notEqual(check.zoomAfter, check.zoomBefore, `${theme}/${vp.mode} ZoomPill zoom-in must update label`);
      }
      assert.ok(check.menuText.includes("wuxiansiqi@gmail.com"), `${theme}/${vp.mode} feedback email missing in BoardMenuPanel`);
      assert.equal(check.shapeCtrls.length, 3, `${theme}/${vp.mode} must render 3 shape bar control buttons`);
      for (const c of check.shapeCtrls) {
        assert.ok(c.w >= 26 && c.h >= 26 && c.sw >= 12 && c.sh >= 12, `${theme}/${vp.mode} shape bar control icon crushed: ${JSON.stringify(c)}`);
      }
      assert.ok(check.collapsed.w >= 38 && check.collapsed.h >= 38 && check.collapsed.sw >= 14 && check.collapsed.sh >= 14, `${theme}/${vp.mode} collapsed shape bar icon crushed: ${JSON.stringify(check.collapsed)}`);
      assert.ok(check.minimap.w >= 32 && Math.abs(check.minimap.w - check.minimap.h) <= 2 && check.minimap.sw >= 14 && check.minimap.sh >= 14, `${theme}/${vp.mode} minimap toggle distorted or icon crushed: ${JSON.stringify(check.minimap)}`);
      if (vp.mode === "desktop" || vp.mode === "tablet") {
        const bl = check.bottomLayout;
        assert.ok(Math.abs(bl.toolbarBottom - bl.zoomBottom) <= 1, `${theme}/${vp.mode} toolbar & zoom pill bottom edges must align: ${JSON.stringify(bl)}`);
        assert.ok(Math.abs(bl.toolbarBottom - bl.minimapBottom) <= 1, `${theme}/${vp.mode} toolbar & minimap bottom edges must align: ${JSON.stringify(bl)}`);
        assert.ok(bl.zoomLeft > bl.toolbarRight, `${theme}/${vp.mode} zoom pill must sit to the right of bottom toolbar: ${JSON.stringify(bl)}`);
        const gap = bl.minimapLeft - bl.zoomRight;
        assert.ok(gap >= 6 && gap <= 12, `${theme}/${vp.mode} zoom pill must sit next to minimap with ~8px gap: gap=${gap} ${JSON.stringify(bl)}`);
      }
      if (vp.mode === "phone") {
        const pr = check.phoneReaderCheck;
        assert.ok(pr.fitFound.found && pr.fitFound.inside, `${theme}/phone reader dock fit button missing/clipped: ${JSON.stringify(pr)}`);
        assert.ok(pr.dockBox.width > 0 && pr.dockBox.height > 0 && pr.dockBox.bottom <= vp.height - 110, `${theme}/phone reader dock must clear 101pt navbar: ${JSON.stringify(pr)}`);
        assert.equal(pr.saveHiddenWhenSaved, true, `${theme}/phone Saved pill must stay hidden in clean reading view`);
        assert.ok(pr.annotate && pr.annotate.headerCountReader === 1 && pr.annotate.headerCountAnnotate === 1, `${theme}/phone header must keep exactly 1 stable icon: ${JSON.stringify(pr)}`);
        assert.equal(pr.annotate.headerActiveInAnnotate, true, `${theme}/phone Annotate icon must highlight while open`);
        assert.equal(pr.annotate.closedViaPill, true, `${theme}/phone clicking × in pill must close markup mode and restore hand tool`);
        assert.equal(pr.annotate.dockHiddenInAnnotate, true, `${theme}/phone reader dock must hide in Annotate Mode`);
        assert.equal(pr.annotate.barVisible, true, `${theme}/phone annotate bar must show in Annotate Mode`);
        assert.ok(pr.annotate.barHeight <= 48 && pr.annotate.barBottom <= vp.height - 110, `${theme}/phone annotate bar must be compact and clear 101pt navbar: ${JSON.stringify(pr)}`);
        assert.equal(pr.annotate.tools, 3, `${theme}/phone annotate bar must have 3 quick tools`);
        assert.equal(pr.annotate.colors, 4, `${theme}/phone annotate bar must have 4 quick colors`);
        assert.equal(pr.annotate.colorLabelsLocalized, true, `${theme}/phone annotate swatch aria-labels must be localized color names (not raw hex)`);
        assert.equal(pr.annotate.closeButtons, 1, `${theme}/phone annotate bar must include 1 close button`);
        assert.equal(pr.annotate.insertButtons, 0, `${theme}/phone annotate bar must NOT include insert button`);
        assert.equal(pr.titlePresent, true, `${theme}/phone must render inline title below header`);
        for (const key of ["readerDock", "annotateBar"]) {
          if (theme === "theme-light") assert.ok(pr.chromeLum[key] > 200, `theme-light phone ${key} should stay bright, got ${JSON.stringify(pr.chromeLum)}`);
          else assert.ok(pr.chromeLum[key] >= 0 && pr.chromeLum[key] < 90, `theme-dark phone ${key} should use dark chrome, got ${JSON.stringify(pr.chromeLum)}`);
        }
      }
      if (vp.mode !== "phone") {
        for (const s of check.zoomSvgs) {
          assert.ok(s.w >= 10 && s.h >= 10, `${theme}/${vp.mode} zoom icon crushed: ${JSON.stringify(s)}`);
        }
      }
      assert.equal(check.quickBtns.length, 4, `${theme}/${vp.mode} must render 4 quick-add handles`);
      for (const q of check.quickBtns) {
        assert.ok(q.w >= 20 && q.w <= 30 && Math.abs(q.w - q.h) <= 2 && q.sw >= 12 && q.sh >= 12, `${theme}/${vp.mode} quick-add handle distorted or icon crushed: ${JSON.stringify(q)}`);
      }
      assert.ok(check.swatches.length >= 6, `${theme}/${vp.mode} must render style swatches`);
      for (const sw of check.swatches) {
        assert.ok(sw.w >= 20 && sw.w <= 26 && Math.abs(sw.w - sw.h) <= 2, `${theme}/${vp.mode} style swatch squashed into oval: ${JSON.stringify(sw)}`);
      }
      assert.equal(check.fontChips.length, 5, `${theme}/${vp.mode} must render 5 font preset chips`);
      for (const fc of check.fontChips) {
        assert.ok(fc.w >= 26 && fc.h >= 24, `${theme}/${vp.mode} font chip crushed: ${JSON.stringify(fc)}`);
      }
      assert.ok(check.moreRows.length >= 3, `${theme}/${vp.mode} must render visible more-menu rows`);
      for (const mr of check.moreRows) {
        assert.ok(mr.w >= 120 && mr.h >= 30 && mr.sw >= 14 && mr.sh >= 14, `${theme}/${vp.mode} more-menu row or icon crushed: ${JSON.stringify(mr)}`);
      }
      assert.ok(check.textEditFlow.editorOpened, `${theme}/${vp.mode} double-tap shape must open text editor: ${JSON.stringify(check.textEditFlow)}`);
      assert.ok(check.textEditFlow.editorFocusedOnOpen, `${theme}/${vp.mode} text editor textarea must be focused synchronously on open: ${JSON.stringify(check.textEditFlow)}`);
      assert.ok(check.textEditFlow.stayedOpenAfterPaddingClick, `${theme}/${vp.mode} clicking padding inside shape editor must keep editor open: ${JSON.stringify(check.textEditFlow)}`);
      assert.ok(check.textEditFlow.closedImmediately, `${theme}/${vp.mode} single-click outside shape must immediately close/hide editor: ${JSON.stringify(check.textEditFlow)}`);
      assert.ok(check.textEditFlow.closedAfterOutsideClick, `${theme}/${vp.mode} single-click outside shape must remove editor DOM after rAF: ${JSON.stringify(check.textEditFlow)}`);
      assert.equal(check.textEditFlow.label, "流程节点A", `${theme}/${vp.mode} shape label must persist after outside click`);
      assert.equal(check.textEditFlow.x, 200, `${theme}/${vp.mode} double-tap jitter must not move shape x`);
      assert.equal(check.textEditFlow.y, 200, `${theme}/${vp.mode} double-tap jitter must not move shape y`);
      assert.equal(check.textEditFlow.selectedCount, 0, `${theme}/${vp.mode} outside canvas click must clear selection`);
      assert.equal(check.textEditFlow.hasActiveDrag, false, `${theme}/${vp.mode} outside canvas click must not start marquee/lasso drag`);
      assert.equal(check.textEditFlow.elementCount, 1, `${theme}/${vp.mode} outside canvas click must not create stray elements`);
      assert.equal(check.zigzagCheck.whiteCracksOnCenterline, 0, `${theme}/${vp.mode} thick zigzag stroke must have zero interior white cracks: ${JSON.stringify(check.zigzagCheck)}`);
      assert.ok(check.zigzagCheck.highAvgHeight > check.zigzagCheck.lowAvgHeight * 1.15, `${theme}/${vp.mode} high-pressure stroke half must be wider than low-pressure half: ${JSON.stringify(check.zigzagCheck)}`);
      assert.equal(check.penTapCheck.afterFirstClickTool, "ballpoint", `${theme}/${vp.mode} 1st click must immediately select ballpoint`);
      assert.equal(check.penTapCheck.afterFirstClickActive, true, `${theme}/${vp.mode} 1st click must mark ballpoint active`);
      if (vp.mode !== "phone") {
        assert.notEqual(check.penTapCheck.activeTransform, check.penTapCheck.inactiveTransform, `${theme}/${vp.mode} active pen transform must lift via GPU translate3d`);
      }
      assert.equal(check.penTapCheck.panelHiddenAfterFirst, true, `${theme}/${vp.mode} 1st click must not open brush panel`);
      assert.equal(check.penTapCheck.panelOpenAfterSecond, true, `${theme}/${vp.mode} 2nd click must open brush panel`);
      const expectedBlue = theme === "theme-dark" ? "rgb(10, 132, 255)" : "rgb(0, 122, 255)";
      for (const item of check.tier1ActiveCheck) {
        assert.equal(item.bg, expectedBlue, `${theme}/${vp.mode} Tier-1 active bg mismatch on ${item.cls}: got ${item.bg}`);
        assert.equal(item.color, "rgb(255, 255, 255)", `${theme}/${vp.mode} Tier-1 active color mismatch on ${item.cls}: got ${item.color}`);
      }
      await vpCtx.close();
    }
  }

  console.log(`✓ ${label} feature E2E & HMI acceptance passed (paper 4×3, hold-to-shape, PNG/PDF export, grid arrange, safe trash, repair copy, SettingTab, light/dark × 3 form factors)`);
} finally {
  await browser.close();
}
