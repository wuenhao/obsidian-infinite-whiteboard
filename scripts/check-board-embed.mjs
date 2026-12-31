import assert from "node:assert/strict";
import vm from "node:vm";
import { build } from "esbuild";

class TestFile {
  constructor(path) {
    this.path = path;
    const base = path.split("/").pop() ?? path;
    const dot = base.lastIndexOf(".");
    this.basename = dot >= 0 ? base.slice(0, dot) : base;
    this.extension = dot >= 0 ? base.slice(dot + 1) : "";
  }
}

class MockComponent {
  constructor() {
    this._cleanups = [];
    this._loaded = false;
  }
  load() {
    if (this._loaded) return;
    this._loaded = true;
    this.onload?.();
  }
  unload() {
    if (!this._loaded) return;
    this._loaded = false;
    this.onunload?.();
    for (const fn of this._cleanups.splice(0)) fn();
  }
  register(fn) {
    this._cleanups.push(fn);
  }
  registerEvent(ref) {
    this._cleanups.push(() => ref?.off?.());
  }
}

class MockMarkdownRenderChild extends MockComponent {
  constructor(containerEl) {
    super();
    this.containerEl = containerEl;
  }
}

function makeEmitter() {
  const listeners = new Map();
  return {
    on(name, cb) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(cb);
      return { off: () => listeners.get(name)?.delete(cb) };
    },
    emit(name, ...args) {
      for (const cb of [...(listeners.get(name) ?? [])]) cb(...args);
    },
    count(name) {
      return listeners.get(name)?.size ?? 0;
    }
  };
}

function makeMockEl(tag = "div", spec = {}) {
  const listeners = new Map();
  const classes = new Set((spec.cls ?? "").split(" ").filter(Boolean));
  const children = [];
  const el = {
    tag,
    dataset: {},
    text: spec.text ?? "",
    width: 0,
    height: 0,
    children,
    addClass(cls) { classes.add(cls); },
    removeClass(cls) { classes.delete(cls); },
    hasClass(cls) { return classes.has(cls); },
    empty() { children.length = 0; },
    setText(t) { el.text = t; },
    getAttribute(k) { return spec.attr?.[k] ?? null; },
    createDiv(s = {}) { const c = makeMockEl("div", s); children.push(c); return c; },
    createSpan(s = {}) { const c = makeMockEl("span", s); children.push(c); return c; },
    createEl(t, s = {}) { const c = makeMockEl(t, s); children.push(c); return c; },
    appendChild(c) { children.push(c); return c; },
    querySelector(sel) {
      for (const c of children) {
        if (sel.startsWith(".") && c.hasClass(sel.slice(1))) return c;
        const nested = c.querySelector(sel);
        if (nested) return nested;
      }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      for (const c of children) {
        if (sel.startsWith(".") && c.hasClass(sel.slice(1))) out.push(c);
        out.push(...c.querySelectorAll(sel));
      }
      return out;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) {
        fn({ preventDefault() {}, stopPropagation() {}, ...event });
      }
    },
    getContext() {
      return {
        setTransform() {},
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        fillRect() {},
        strokeRect() {},
        clearRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        bezierCurveTo() {},
        closePath() {},
        stroke() {},
        fill() {},
        arc() {},
        ellipse() {},
        rect() {},
        roundRect() {},
        clip() {},
        setLineDash() {},
        drawImage() {},
        fillText() {},
        measureText: (t) => ({ width: String(t).length * 8 }),
        createPattern: () => null,
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeStyle: "",
        fillStyle: "",
        lineWidth: 1,
        lineCap: "round",
        lineJoin: "round",
        globalAlpha: 1,
        font: ""
      };
    }
  };
  return el;
}

const bundled = await build({
  stdin: {
    contents: `
      export { registerBoardEmbedProcessor, BoardEmbedComponent } from "./src/plugin/board-embed";
      export { emptyBoard } from "./src/model/board";
      export { serializeBoard } from "./src/persistence/serialization";
      export { DEFAULT_SETTINGS } from "./src/model/types";
    `,
    resolveDir: process.cwd(),
    loader: "ts"
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["obsidian"],
  write: false,
  logLevel: "silent"
});

const ctx = {
  module: { exports: {} },
  require: () => ({
    TFile: TestFile,
    MarkdownRenderChild: MockMarkdownRenderChild,
    Component: MockComponent,
    Plugin: MockComponent
  }),
  window: {
    setTimeout,
    clearTimeout,
    devicePixelRatio: 1
  },
  document: {
    body: { classList: { contains: () => false } },
    createElement: (tag) => makeMockEl(tag)
  },
  Path2D: class {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
    bezierCurveTo() {}
    closePath() {}
  },
  HTMLCanvasElement: class {},
  console
};
ctx.activeDocument = ctx.document;
ctx.window.document = ctx.document;
vm.runInNewContext(bundled.outputFiles[0].text, ctx);
const M = ctx.module.exports;

function makeBoardRaw(strokeId = "s1") {
  const b = M.emptyBoard();
  b.elements.push({
    id: strokeId,
    type: "stroke",
    tool: "pen",
    color: "#111111",
    size: 4,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    points: [
      { x: 10, y: 10, pressure: 0.5, time: 0 },
      { x: 90, y: 60, pressure: 0.6, time: 16 }
    ]
  });
  return M.serializeBoard(b);
}

// Test 1: Native embedRegistry registration, Live Preview/Reading View mount, modify refresh, cleanup & ownership-safe unregister
{
  const wsEmitter = makeEmitter();
  const vaultEmitter = makeEmitter();
  const file = new TestFile("Boards/Demo.board");
  const files = new Map([[file.path, makeBoardRaw("s1")]]);
  const openedFiles = [];
  const embedByExtension = {};
  let unregisterCalls = 0;
  let postProcessorRegistered = false;

  const app = {
    vault: {
      on: (...args) => vaultEmitter.on(...args),
      getAbstractFileByPath: (p) => (p === file.path ? file : null),
      read: async (f) => files.get(f.path)
    },
    workspace: {
      on: (...args) => wsEmitter.on(...args),
      getLeaf: () => ({ openFile: async (f) => { openedFiles.push(f.path); } })
    },
    metadataCache: { getFirstLinkpathDest: () => file },
    embedRegistry: {
      embedByExtension,
      registerExtension(ext, creator) { embedByExtension[ext] = creator; },
      unregisterExtension(ext) {
        unregisterCalls += 1;
        delete embedByExtension[ext];
      }
    }
  };

  const cleanups = [];
  const plugin = {
    app,
    register(fn) { cleanups.push(fn); },
    registerMarkdownPostProcessor() { postProcessorRegistered = true; }
  };

  M.registerBoardEmbedProcessor(plugin, () => M.DEFAULT_SETTINGS);
  assert.equal(typeof embedByExtension.board, "function", "must register native 'board' embed extension");
  assert.equal(postProcessorRegistered, false, "must NOT register competing post-processor when native embedRegistry succeeds");

  const host = makeMockEl("span", { cls: "internal-embed" });
  const component = embedByExtension.board({ app, containerEl: host, sourcePath: "Note.md" }, file, "");
  await component.loadFile();
  component.load();

  assert.equal(host.hasClass("infinite-board-embed-host"), true);
  assert.equal(host.dataset.infiniteBoardRendered, "true");
  const card = host.querySelector(".infinite-board-embed-card");
  const canvas = host.querySelector(".infinite-board-embed-canvas");
  const titleEl = host.querySelector(".infinite-board-embed-title");
  assert.ok(card && canvas && titleEl);
  assert.equal(titleEl.text, "Demo");
  assert.ok(canvas.width > 0 && canvas.height > 0);
  assert.equal(vaultEmitter.count("modify"), 1);
  assert.equal(wsEmitter.count("css-change"), 1);

  // Click opens target board in tab
  card.dispatch("click");
  assert.deepEqual(openedFiles, ["Boards/Demo.board"]);

  // Modify triggers debounced refresh without throwing
  files.set(file.path, makeBoardRaw("s2"));
  vaultEmitter.emit("modify", file);
  await new Promise((r) => setTimeout(r, 230));
  assert.ok(canvas.width > 0 && canvas.height > 0);

  // Unload cleans up listeners, resets canvas and host state
  component.unload();
  assert.equal(vaultEmitter.count("modify"), 0);
  assert.equal(wsEmitter.count("css-change"), 0);
  assert.equal(canvas.width, 1);
  assert.equal(canvas.height, 1);
  assert.equal(host.hasClass("infinite-board-embed-host"), false);
  assert.equal(host.dataset.infiniteBoardRendered, undefined);
  assert.equal(host.children.length, 0);

  // Plugin unload unregisters when still owned
  for (const fn of cleanups) fn();
  assert.equal(unregisterCalls, 1);
  assert.equal(embedByExtension.board, undefined);

  // Ownership guard: must NOT unregister if another plugin replaced embedByExtension.board
  const cleanups2 = [];
  const plugin2 = {
    app,
    register(fn) { cleanups2.push(fn); },
    registerMarkdownPostProcessor() {}
  };
  M.registerBoardEmbedProcessor(plugin2, () => M.DEFAULT_SETTINGS);
  const foreignCreator = () => new MockMarkdownRenderChild(makeMockEl("div"));
  embedByExtension.board = foreignCreator;
  for (const fn of cleanups2) fn();
  assert.equal(unregisterCalls, 1, "must NOT unregister another plugin's board embed handler");
  assert.equal(embedByExtension.board, foreignCreator);
  console.log("✓ native embedRegistry registers .board, renders, refreshes, opens, cleans up and guards ownership");
}

// Test 2: Graceful fallback to registerMarkdownPostProcessor when embedRegistry is unavailable or throws
{
  for (const mode of ["missing", "throws"]) {
    const wsEmitter = makeEmitter();
    const vaultEmitter = makeEmitter();
    const boardFile = new TestFile("Boards/Fallback.board");
    const pngFile = new TestFile("Assets/photo.png");
    let processor = null;
    const addedChildren = [];

    const app = {
      vault: {
        on: (...args) => vaultEmitter.on(...args),
        getAbstractFileByPath: (p) => (p === boardFile.path ? boardFile : null),
        read: async () => makeBoardRaw("s-fb")
      },
      workspace: {
        on: (...args) => wsEmitter.on(...args),
        getLeaf: () => ({ openFile: async () => {} })
      },
      metadataCache: {
        getFirstLinkpathDest: (src) => (src.endsWith(".board") ? boardFile : pngFile)
      },
      ...(mode === "throws"
        ? { embedRegistry: { registerExtension() { throw new Error("unsupported host"); } } }
        : {})
    };

    const plugin = {
      app,
      register() {},
      registerMarkdownPostProcessor(fn) { processor = fn; }
    };

    M.registerBoardEmbedProcessor(plugin, () => M.DEFAULT_SETTINGS);
    assert.equal(typeof processor, "function", `fallback (${mode}) must register markdown post processor`);

    const container = makeMockEl("div");
    const boardEmbed = makeMockEl("span", { cls: "internal-embed", attr: { src: "Boards/Fallback.board" } });
    const pngEmbed = makeMockEl("span", { cls: "internal-embed", attr: { src: "Assets/photo.png" } });
    container.appendChild(boardEmbed);
    container.appendChild(pngEmbed);

    const postCtx = {
      sourcePath: "Note.md",
      addChild(child) {
        addedChildren.push(child);
        child.load();
      }
    };

    processor(container, postCtx);
    processor(container, postCtx); // idempotent on re-run
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(addedChildren.length, 1, `fallback (${mode}) must mount only 1 child for .board and ignore non-.board`);
    assert.ok(boardEmbed.querySelector(".infinite-board-embed-card"));
    assert.equal(pngEmbed.querySelector(".infinite-board-embed-card"), null);

    addedChildren[0].unload();
    assert.equal(vaultEmitter.count("modify"), 0);
  }
  console.log("✓ embedRegistry missing/throwing falls back cleanly to registerMarkdownPostProcessor");
}

// Test 3 (CR76 / M7-04 / MIN7-02 / MIN7-04):
// - Stale in-flight image decode is invalidated immediately on replace/delete while note cachedRead is pending
// - load() + loadFile() only read the board once (MIN7-04)
// - Missing embedByExtension falls back to registerMarkdownPostProcessor (MIN7-02)
{
  const createdImages = [];
  class MockImage {
    constructor() {
      this.naturalWidth = 100;
      this.naturalHeight = 80;
      this.complete = false;
      this.onload = null;
      this.onerror = null;
      this._src = "";
      createdImages.push(this);
    }
    set src(v) {
      this._src = v;
      if (v) {
        queueMicrotask(() => {
          this.complete = true;
          this.onload?.();
        });
      }
    }
    get src() { return this._src; }
  }
  const prevImg = ctx.Image;
  ctx.Image = MockImage;
  try {
    const wsEmitter = makeEmitter();
    const vaultEmitter = makeEmitter();
    const boardFile = new TestFile("Boards/ImgRace.board");
    const noteFile = new TestFile("Notes/Slow.md");
    let imgFile = Object.assign(new TestFile("Boards/ImgRace.assets/a.png"), { stat: { mtime: 1, size: 10 } });
    const now = "2026-01-01T00:00:00.000Z";
    const board = M.emptyBoard();
    board.elements.push(
      { id: "i1", type: "image", path: imgFile.path, x: 0, y: 0, width: 100, height: 80, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 }, createdAt: now, updatedAt: now },
      { id: "n1", type: "note", path: noteFile.path, x: 120, y: 0, width: 180, height: 100, rotation: 0, createdAt: now, updatedAt: now }
    );
    const boardRaw = M.serializeBoard(board);
    let boardReads = 0;
    let releaseNote;
    let noteEntered;
    const noteEnteredP = new Promise((r) => { noteEntered = r; });
    const appFiles = new Map([[boardFile.path, boardFile], [noteFile.path, noteFile], [imgFile.path, imgFile]]);
    const app = {
      vault: {
        on: (...args) => vaultEmitter.on(...args),
        getAbstractFileByPath: (p) => appFiles.get(p) ?? null,
        getResourcePath: (f) => `app://local/${f.path}?v=${f.stat?.mtime ?? 0}`,
        read: async () => { boardReads += 1; return boardRaw; },
        cachedRead: async () => {
          noteEntered();
          if (releaseNote === "immediate") return "# note";
          await new Promise((r) => { releaseNote = r; });
          return "# slow note";
        }
      },
      workspace: {
        on: (...args) => wsEmitter.on(...args),
        getLeaf: () => ({ openFile: async () => {} })
      },
      metadataCache: { getFirstLinkpathDest: () => boardFile },
      embedRegistry: {
        embedByExtension: {},
        registerExtension(ext, creator) { this.embedByExtension[ext] = creator; },
        unregisterExtension(ext) { delete this.embedByExtension[ext]; }
      }
    };
    const host = makeMockEl("span", { cls: "internal-embed" });
    const comp = new M.BoardEmbedComponent({ app, containerEl: host, sourcePath: "Note.md" }, boardFile, "", () => M.DEFAULT_SETTINGS);
    // MIN7-04: calling load() and loadFile() sequentially performs ONLY 1 initial board read
    comp.load();
    const firstLoadP = comp.loadFile();
    await noteEnteredP;
    assert.equal(boardReads, 1, "MIN7-04: load() + loadFile() must coalesce into 1 initial board read");
    assert.equal(createdImages.length, 1);
    const staleImg = createdImages[0];

    // M7-04 Part A: Replace image A with a new TFile (mtime=2) while note cachedRead is still pending
    imgFile = Object.assign(new TestFile("Boards/ImgRace.assets/a.png"), { stat: { mtime: 2, size: 20 } });
    appFiles.set(imgFile.path, imgFile);
    vaultEmitter.emit("modify", imgFile);
    releaseNote();
    await firstLoadP;
    assert.equal(staleImg.src, "", "CR76 (M7-04): invalidated in-flight stale image MUST be released");
    assert.equal(comp.decodedImages.size, 0, "CR76 (M7-04): stale image MUST NOT enter decodedImages cache");
    releaseNote = "immediate";
    await new Promise((r) => setTimeout(r, 230));
    assert.equal(createdImages.length, 2, "CR76 (M7-04): debounced reload must fetch fresh replacement image");
    assert.ok(createdImages[1].src.includes("v=2"), `CR76: expected v=2 src, got ${JSON.stringify(createdImages.map((i) => i.src))}`);

    // M7-04 Part B: Delete image A -> must evict cache and NOT keep deleted image
    appFiles.delete(imgFile.path);
    vaultEmitter.emit("delete", imgFile);
    await new Promise((r) => setTimeout(r, 230));
    assert.equal(comp.decodedImages.size, 0, "CR76 (M7-04): deleted image must stay evicted from cache");
    comp.unload();

    // R04: 33 distinct large images all get a budgeted preview, including the last path.
    ctx.Image = class extends MockImage {
      constructor() { super(); this.naturalWidth = this.naturalHeight = 4096; }
    };
    const manyBoard = M.emptyBoard();
    for (let i = 1; i <= 33; i++) {
      const path = `Boards/ImgRace.assets/${i}.png`;
      appFiles.set(path, new TestFile(path));
      manyBoard.elements.push({ ...board.elements[0], id: `image-${i}`, path, x: i * 110 });
    }
    app.vault.read = async () => M.serializeBoard(manyBoard);
    const newEmbed = () => new M.BoardEmbedComponent({ app, containerEl: makeMockEl("span"), sourcePath: "Note.md" }, boardFile, "", () => M.DEFAULT_SETTINGS);
    const many = newEmbed();
    many.load();
    await many.loadFile();
    assert.equal(many.decodedImages.size, 33);
    assert.ok(many.decodedImages.get(manyBoard.elements[32].path).img.width > 1);
    const pixels = [...many.decodedImages.values()].reduce((sum, { img }) => sum + img.width * img.height, 0);
    assert.ok(pixels <= 8 * 1024 * 1024);
    assert.ok(createdImages.slice(-33).every(img => !img.src), "release oversized originals");
    many.unload();

    const previousCreate = ctx.document.createElement;
    ctx.document.createElement = () => ({ getContext: () => null });
    try {
      const failed = newEmbed();
      failed.load();
      await failed.loadFile();
      assert.equal(failed.decodedImages.size, 0);
      assert.ok(createdImages.slice(-33).every(img => !img.src), "failed thumbnails must also release originals");
      failed.unload();
    } finally {
      ctx.document.createElement = previousCreate;
    }

    // MIN7-02: embedRegistry missing embedByExtension falls back cleanly to post-processor
    let fallbackRegistered = false;
    M.registerBoardEmbedProcessor({
      app: {
        ...app,
        embedRegistry: { registerExtension() {}, unregisterExtension() {} }
      },
      register() {},
      registerMarkdownPostProcessor() { fallbackRegistered = true; }
    }, () => M.DEFAULT_SETTINGS);
    assert.equal(fallbackRegistered, true, "MIN7-02: invisible embedByExtension must fall back to post-processor");
  } finally {
    ctx.Image = prevImg;
  }
  console.log("✓ CR76 (M7-04/MIN7-02/MIN7-04) stale decode invalidated, initial load coalesced & opaque registry falls back");
}
