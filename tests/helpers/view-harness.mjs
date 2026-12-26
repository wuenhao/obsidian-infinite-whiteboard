import assert from "node:assert/strict";
import vm from "node:vm";
import esbuild from "esbuild";

// Exercise the actual FileView adapter with deferred in-memory Vault I/O.
// No Obsidian Vault files or user settings are read or written.
const result = await esbuild.build({
  entryPoints: ["main.ts"], bundle: true, platform: "node", format: "cjs",
  target: "node20", external: ["obsidian"], write: false, logLevel: "silent"
});
const notices = [];
const loggedErrors = [];

export class ImageStub {
  naturalWidth = 800;
  naturalHeight = 600;
  set src(_value) { queueMicrotask(() => this.onload?.()); }
}
export class TestFile {}
export class TestFolder {}
export class ComponentStub {
  cleanups = [];
  load() {}
  unload() { for (const cleanup of this.cleanups.splice(0)) cleanup(); }
  register(cleanup) { this.cleanups.push(cleanup); }
  registerDomEvent(target, type, listener, options) {
    target.addEventListener(type, listener, options);
    this.register(() => target.removeEventListener(type, listener, options));
  }
}

class FileViewStub {
  constructor(leaf) { this.leaf = leaf; this.app = leaf.app; this.file = null; }
  async onOpen() {}
  async onLoadFile(file) { this.file = file; }
  async onUnloadFile(file) { if (this.file === file) this.file = null; }
  registerInterval() {}
  registerDomEvent() {}
  registerEvent() {}
}

export const context = {
  module: { exports: {} },
  require(id) {
    assert.equal(id, "obsidian");
    return {
      Component: ComponentStub, FileView: FileViewStub, MarkdownRenderChild: ComponentStub, Modal: class {}, FuzzySuggestModal: class {}, Plugin: class {}, PluginSettingTab: class {}, Setting: class {
        setName() { return this; }
        setDesc() { return this; }
        addDropdown() { return this; }
        addToggle() { return this; }
        addButton() { return this; }
        setHeading() { return this; }
      }, Notice: class {
        constructor(message) { notices.push(message); }
      },
      TFile: TestFile, TFolder: TestFolder, Platform: context.platform ?? (context.platform = { isIosApp: false }),
      normalizePath: (path) => path, setIcon: () => {}, getLanguage: () => "zh"
    };
  },
  window: { clearTimeout, setTimeout, setInterval: () => 1, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, localStorage: { getItem: (key) => (key === "language" ? "zh" : null) }, moment: () => ({ format: () => "test" }) },
  document: { visibilityState: "visible" },
  Image: ImageStub, URL: { createObjectURL: () => "blob:test", revokeObjectURL: () => {} },
  performance, crypto: globalThis.crypto, structuredClone, TextDecoder, TextEncoder, AbortController,
  Event: globalThis.Event ?? { CAPTURING_PHASE: 1, AT_TARGET: 2, BUBBLING_PHASE: 3 },
  console: {
    log: (...args) => console.log(...args),
    info: (...args) => console.info(...args),
    warn: (...args) => console.warn(...args),
    error: (...args) => loggedErrors.push(args)
  },
  setTimeout, clearTimeout, queueMicrotask
};
vm.runInNewContext(`${result.outputFiles[0].text}\nmodule.exports.TestView = InfiniteBoardView; module.exports.settings = DEFAULT_SETTINGS; module.exports.UnsavedRecovery = UnsavedBoardRecovery; module.exports.TextEditorOverlay = TextEditorOverlay;`, context);
export const { TestView, settings, UnsavedRecovery, TextEditorOverlay } = context.module.exports;

export function fixture(documentId) {
  return JSON.stringify({
    schemaVersion: 6, updatedAt: "2026-09-23T00:00:00.000Z",
    revision: { documentId, revisionId: `${documentId}-root`, parentRevisionId: null, ancestors: [], generation: 0 },
    camera: { x: 0, y: 0, zoom: 1 }, elements: []
  });
}

export function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

export async function waitFor(promise, label) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 2000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function harness(options = {}) {
  notices.length = 0;
  loggedErrors.length = 0;
  const files = options.sharedState?.files ?? {
    a: { path: "Boards/a.board", basename: "a", parent: { path: "Boards" } },
    b: { path: "Boards/b.board", basename: "b", parent: { path: "Boards" } }
  };
  const contents = options.sharedState?.contents ?? new Map([[files.a.path, fixture("a")], [files.b.path, fixture("b")]]);
  const binaries = options.sharedState?.binaries ?? new Map();
  const fileObjects = options.sharedState?.fileObjects ?? new Map();
  const fileObjFor = (path) => {
    let obj = fileObjects.get(path);
    if (!obj) {
      obj = Object.assign(new TestFile(), { path });
      fileObjects.set(path, obj);
    }
    return obj;
  };
  const trashed = [];
  const writes = [];
  const created = [];
  const binaryPaths = [];
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let delayedRead = null;
  let delayedWrite = null;
  let delayedBinary = null;
  let activeLeafChanged = null;
  const vault = {
    async read(file) {
      if (file === files.a && delayedRead) return delayedRead.promise;
      return contents.get(file.path);
    },
    async cachedRead(file) {
      return this.read(file);
    },
    async readBinary(file) {
      if (binaries.has(file.path)) return binaries.get(file.path).slice(0);
      const raw = contents.get(file.path);
      return raw === undefined ? undefined : encoder.encode(raw).buffer;
    },
    async modify(file, content) {
      if (file === files.a && delayedWrite) {
        delayedWrite.started.resolve();
        await delayedWrite.gate.promise;
      }
      contents.set(file.path, content);
      binaries.delete(file.path);
      writes.push(file.path);
    },
    async process(file, update) {
      if (file === files.a && delayedWrite) {
        delayedWrite.started.resolve();
        await delayedWrite.gate.promise;
      }
      // The callback sees the latest bytes inside one synchronous transaction.
      const content = update(contents.get(file.path));
      contents.set(file.path, content);
      binaries.delete(file.path);
      writes.push(file.path);
      return content;
    },
    async create(path, content) { created.push(path); contents.set(path, content); binaries.delete(path); fileObjects.delete(path); return fileObjFor(path); },
    async createFolder() {},
    async createBinary(path, buffer) {
      if (delayedBinary) {
        delayedBinary.started.resolve();
        await delayedBinary.gate.promise;
      }
      const copy = buffer ? new Uint8Array(buffer).slice().buffer : new ArrayBuffer(0);
      binaries.set(path, copy);
      created.push(path);
      binaryPaths.push(path);
      if (path.toLowerCase().endsWith(".board")) contents.set(path, decoder.decode(new Uint8Array(copy)));
      return Object.assign(new TestFile(), { path });
    },
    async trash(file) {
      trashed.push(file.path);
      contents.delete(file.path);
      binaries.delete(file.path);
      fileObjects.delete(file.path);
    },
    getFiles: () => [...new Set([...contents.keys(), ...binaries.keys()])].map((path) => fileObjFor(path)),
    getAbstractFileByPath: path => (contents.has(path) || binaries.has(path)) ? fileObjFor(path) : null,
    on: () => ({})
  };
  const workspace = {
    getLeavesOfType: () => options.workspaceLeaves ?? [],
    on: (name, callback) => {
      if (name === "active-leaf-change") activeLeafChanged = callback;
      return {};
    }
  };
  const view = new TestView(
    { app: { vault, workspace } },
    {
      settings: structuredClone(settings),
      unsavedRecovery: options.unsavedRecovery ?? new UnsavedRecovery(),
      ...(options.recoveryCoordinator ? { recoveryCoordinator: options.recoveryCoordinator } : {}),
      ...(options.inFlightAssets ? { inFlightAssets: options.inFlightAssets } : {})
    }
  );
  for (const name of ["setSaveState", "traceInput", "scheduleDiagnostics", "scheduleRender", "buildUi", "registerBoardTitleRename"]) {
    view[name] = () => {};
  }
  view.setTool = () => {};
  view.queueSave = () => {};
  view.boardAssets.refresh = () => {};
  return {
    view, files, contents, binaries, fileObjects, trashed, writes, created, binaryPaths, notices, loggedErrors,
    sharedState: { files, contents, binaries, fileObjects },
    delayRead: () => (delayedRead = deferred()),
    delayWrite: () => (delayedWrite = { gate: deferred(), started: deferred() }),
    delayBinaryWrite: () => (delayedBinary = { gate: deferred(), started: deferred() }),
    activateOtherLeaf: () => activeLeafChanged?.({})
  };
}

export function imageFile(name) {
  return { name, type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) };
}
