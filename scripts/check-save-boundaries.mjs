import assert from "node:assert/strict";
import { harness, fixture, waitFor, TestFile, TextEditorOverlay, context as harnessContext } from "../tests/helpers/view-harness.mjs";

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  const session = h.view.boardSession.currentForFile(h.files.a);
  const sync = h.view.syncController;
  const delays = [];
  sync.scheduleSave = delay => delays.push(delay);
  h.view.data.camera.x = 31;
  h.view.markDirty();
  const read = h.view.app.vault.read;
  h.view.app.vault.read = async () => { throw new Error("temporary read failure"); };
  await sync.checkExternalModify(h.files.a, session);
  assert.equal(h.view.canSave, false);
  h.view.drawingPointer = 7;
  h.view.app.vault.read = read;
  delays.length = 0;
  await sync.checkExternalModify(h.files.a, session);
  assert.equal(delays.length, 1, "R08 must reschedule while drawing");
  assert.equal(await sync.saveNow(), "deferred");
  assert.equal(delays.at(-1), 600);
  h.view.drawingPointer = null;
  await sync.saveNow();
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 31);
  console.log("✓ R08 read recovery reschedules even during input, then defers and saves");
}

{
  const { view, files, contents } = harness();
  const board = JSON.parse(fixture("a"));
  const line = (id, y, size) => ({
    id, type: "stroke", tool: "pen", size, color: "#000000",
    createdAt: board.updatedAt, updatedAt: board.updatedAt,
    points: [0, 100].map(x => ({ x, y, pressure: 1, time: x }))
  });
  // Its indexed edge is 60 world units away, outside the former 48-unit margin.
  board.elements.push(line("target", 0, 2), line("wide", 360, 600));
  contents.set(files.a.path, JSON.stringify(board));
  await view.onLoadFile(files.a);
  view.canvas = { width: 1000, height: 800, clientWidth: 1000, clientHeight: 800 };
  view.sceneRenderer.canPatchAt = () => true;
  let redrawn = [];
  view.drawStaticElements = (_, elements) => { redrawn = elements.map(e => e.id); };
  view.sceneRenderer.patchRegion = (_canvas, _camera, _dirty, _paper, paint) => { paint({}); return true; };
  view.eraseSamplesAt([{ x: 50, y: 0 }], 5);
  assert.ok(redrawn.includes("wide"), "R05 partial erase must repaint adjacent scaled stroke");
  console.log("✓ R05 partial erasure includes pressure overhang from a scaled stroke");
}

{
  const { view } = harness();
  const popout = { defaultView: {} };
  view.plugin.manifest = { id: "infinite-board-dev" };
  view.canvas = { ownerDocument: popout };
  view.contentEl = { ownerDocument: popout, contains: el => el.inside };
  let selectStart;
  view.uiEvents = { register() {}, registerDomEvent(target, name, handler) {
    if (target === popout && name === "selectstart") selectStart = handler;
  } };
  view.registerInputWindowEvents();
  const blocked = target => {
    let prevented = false;
    selectStart({ target, preventDefault() { prevented = true; } });
    return prevented;
  };
  const inside = { nodeType: 1, inside: true, closest: () => null };
  assert.equal(blocked({ ...inside, inside: false }), false);
  assert.equal(blocked({ ...inside, closest: () => inside }), false);
  assert.equal(blocked({ nodeType: 3, parentElement: inside }), true);
  assert.equal(blocked(inside), true);
  console.log("✓ R06 popout selectstart respects host bounds and editor controls across realms");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 23; h.view.markDirty();
  h.view.drawingPointer = 7; h.view.penPointer = 7;
  await h.view.onUnloadFile(h.files.a);
  clearTimeout(h.view.saveTimer);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 23, "closing active input must flush its last edit");
  assert.equal(h.view.file, null);
  console.log("✓ unloading ends active input before flushing the last document edit");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("original write failed"); };
  await h.view.onUnloadFile(h.files.a);
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.file, null);
  assert.ok(h.created.some(path => JSON.parse(h.contents.get(path)).camera.x === 42), "failed close must protect the latest content in a recovery copy");
  console.log("✓ a failed final write creates a recovery copy before releasing the board");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("original write failed"); };
  h.view.app.vault.create = async () => { throw new Error("recovery write failed"); };
  await assert.rejects(h.view.onUnloadFile(h.files.a), /recovery write failed/);
  clearTimeout(h.view.saveTimer);
  assert.equal(h.view.file, h.files.a);
  assert.ok(h.view.boardSession.currentForFile(h.files.a));
  assert.equal(h.view.data.camera.x, 42);
  assert.equal(h.view.plugin.unsavedRecovery.size, 1);
  assert.equal(JSON.parse(h.view.plugin.unsavedRecovery.list()[0].raw).camera.x, 42);
  console.log("✓ a failed original and recovery write refuse normal unload and retain the session");
}

{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 12;
  h.view.markDirty();
  const { gate, started } = h.delayWrite();
  const saving = h.view.saveNow();
  await waitFor(started.promise, "concurrent write boundary");
  const external = JSON.parse(fixture("a"));
  external.camera.x = 999;
  external.revision.revisionId = "remote-child";
  external.revision.ancestors = ["a-root"];
  const externalRaw = JSON.stringify(external);
  h.contents.set(h.files.a.path, externalRaw);
  gate.resolve();
  await saving;
  assert.equal(h.contents.get(h.files.a.path), externalRaw, "latest external content must survive a pending local write");
  assert.ok(h.created.some(path => JSON.parse(h.contents.get(path)).camera.x === 12), "local content must survive in a conflict copy");
  assert.ok(h.created.some(path => h.contents.get(path) === externalRaw), "observed external bytes must also be backed up");
  assert.equal(h.view.canSave, false);
  console.log("✓ an external update inside the pending write boundary preserves both versions");
}

{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 12;
  h.view.markDirty();
  const { gate, started } = h.delayWrite();
  const saving = h.view.saveNow();
  await waitFor(started.promise, "external event during write");
  const raw = JSON.parse(fixture("a")); raw.camera.x = 777;
  const externalRaw = JSON.stringify(raw);
  h.contents.set(h.files.a.path, externalRaw);
  await h.view.checkExternalModify(h.files.a, h.view.boardSession.currentForFile(h.files.a));
  gate.resolve(); await saving;
  assert.equal(h.contents.get(h.files.a.path), externalRaw);
  assert.equal(h.view.conflictDetected, true);
  assert.equal(h.view.canSave, false);
  console.log("✓ observing a conflict while a write is pending cannot resume the old write");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 42; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("storage unavailable"); };
  await h.view.saveNow();
  assert.equal(h.view.dirty, true);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 0);
  assert.equal(h.view.data.revision.generation, 0);
  clearTimeout(h.view.saveTimer);
  console.log("✓ failed atomic writes retain dirty state without advancing the document revision");
}

{
  const first = harness(), second = harness();
  second.view.app.vault = first.view.app.vault;
  await first.view.onLoadFile(first.files.a); await second.view.onLoadFile(first.files.a);
  first.view.data.camera.x = 101; first.view.markDirty();
  second.view.data.camera.x = 202; second.view.markDirty();
  const { gate, started } = first.delayWrite();
  const savingFirst = first.view.saveNow(), savingSecond = second.view.saveNow();
  await waitFor(started.promise, "two views atomic write"); gate.resolve();
  const results = await Promise.all([savingFirst, savingSecond]);
  assert.deepEqual([...results].sort(), ["conflict", "saved"]);
  const winner = JSON.parse(first.contents.get(first.files.a.path)).camera.x;
  assert.ok(winner === 101 || winner === 202);
  assert.ok(first.created.some(path => JSON.parse(first.contents.get(path)).camera.x === (winner === 101 ? 202 : 101)));
  clearTimeout(first.view.saveTimer); clearTimeout(second.view.saveTimer);
  console.log("✓ two real view adapters sharing one Vault preserve the losing branch as a conflict copy");
}

{
  const h = harness(); await h.view.onLoadFile(h.files.a);
  h.view.data.camera.x = 99; h.view.markDirty();
  const delays = [];
  h.view.scheduleSave = delay => { delays.push(delay); };
  const workingProcess = h.view.app.vault.process;
  h.view.app.vault.process = async () => { throw new Error("persistent storage outage"); };
  for (let attempt = 0; attempt < 10; attempt++) await h.view.saveNow();
  assert.ok(delays[9] > delays[0] && delays.every(delay => delay <= 60000), "repeated storage errors must back off instead of polling every 500ms");
  assert.equal(h.notices.filter(message => message.includes("无限画布保存失败")).length, 1, "retries must not flood error Notices");
  assert.equal(h.view.dirty, true);
  h.view.app.vault.process = workingProcess;
  assert.equal(await h.view.saveNow(), "saved");
  h.view.data.camera.x = 100; h.view.markDirty();
  h.view.app.vault.process = async () => { throw new Error("new outage"); };
  await h.view.saveNow();
  assert.equal(delays.at(-1), delays[0]);
  assert.equal(h.notices.filter(message => message.includes("无限画布保存失败")).length, 2);
  console.log("✓ persistent storage outage backs off with bounded retry delay and one actionable error notice");
}

// B03: unloading or backgrounding with an active text/label draft commits it before locking/saving
{
  const makeTextBoard = (docId, text) => JSON.stringify({
    ...JSON.parse(fixture(docId)),
    elements: [{
      id: "t1", type: "text", variant: "text", text, x: 10, y: 20, width: 240, height: 68,
      fontSize: 20, color: "#111111", rotation: 0,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
    }]
  });

  // Unload normal save path
  const h = harness();
  h.contents.set(h.files.a.path, makeTextBoard("a", "old text"));
  await h.view.onLoadFile(h.files.a);
  let closed = false;
  h.view.textEditorOverlay = {
    isActive: () => !closed,
    hasUnsavedDraft: () => !closed,
    commitAndClose: (force) => {
      assert.equal(force, true, "unload must force-flush active text draft");
      if (closed) return;
      closed = true;
      h.view.selectionActions.commitTextEdit("t1", "draft before unload");
    },
    cancel: () => { closed = true; },
    dispose: () => { closed = true; }
  };
  await h.view.onUnloadFile(h.files.a);
  clearTimeout(h.view.saveTimer);
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).elements[0].text, "draft before unload");

  // Unload recovery-copy path when primary write fails
  const hFail = harness();
  hFail.contents.set(hFail.files.a.path, makeTextBoard("a", "old text"));
  await hFail.view.onLoadFile(hFail.files.a);
  let closedFail = false;
  hFail.view.textEditorOverlay = {
    isActive: () => !closedFail,
    hasUnsavedDraft: () => !closedFail,
    commitAndClose: () => {
      if (closedFail) return;
      closedFail = true;
      hFail.view.selectionActions.commitTextEdit("t1", "draft in recovery");
    },
    cancel: () => { closedFail = true; },
    dispose: () => { closedFail = true; }
  };
  hFail.view.app.vault.process = async () => { throw new Error("disk full"); };
  await hFail.view.onUnloadFile(hFail.files.a);
  clearTimeout(hFail.view.saveTimer);
  assert.ok(
    hFail.created.some((p) => JSON.parse(hFail.contents.get(p)).elements[0].text === "draft in recovery"),
    "B03: recovery copy created on failed unload must include active text draft"
  );

  // Background flush path
  const hBg = harness();
  hBg.contents.set(hBg.files.a.path, makeTextBoard("a", "old text"));
  await hBg.view.onLoadFile(hBg.files.a);
  let closedBg = false;
  hBg.view.textEditorOverlay = {
    isActive: () => !closedBg,
    hasUnsavedDraft: () => !closedBg,
    commitAndClose: (force) => {
      assert.equal(force, true);
      if (closedBg) return;
      closedBg = true;
      hBg.view.selectionActions.commitTextEdit("t1", "draft before background");
    },
    cancel: () => { closedBg = true; },
    dispose: () => { closedBg = true; }
  };
  hBg.view.finishInputForBackground();
  assert.equal(await hBg.view.saveNow(), "saved");
  assert.equal(JSON.parse(hBg.contents.get(hBg.files.a.path)).elements[0].text, "draft before background");
  console.log("✓ B03 unload, failed-unload recovery and background flush preserve active text drafts");
}

// B04: external Sync update while editing a text draft enters conflict protection and preserves draft in local copy
{
  const baseBoard = {
    ...JSON.parse(fixture("a")),
    elements: [{
      id: "t1", type: "text", variant: "text", text: "original", x: 10, y: 20, width: 240, height: 68,
      fontSize: 20, color: "#111111", rotation: 0,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
    }]
  };
  for (const [label, externalElements] of [
    ["external-deletes-element", []],
    ["external-modifies-element", [{ ...baseBoard.elements[0], text: "remote edit" }]]
  ]) {
    const h = harness();
    h.contents.set(h.files.a.path, JSON.stringify(baseBoard));
    await h.view.onLoadFile(h.files.a);
    let draftOpen = true;
    h.view.textEditorOverlay = {
      isActive: () => draftOpen,
      hasUnsavedDraft: () => draftOpen,
      commitAndClose: (force) => {
        assert.equal(force, true, "protectConflict must force-flush draft before snapshotting");
        if (!draftOpen) return;
        draftOpen = false;
        h.view.selectionActions.commitTextEdit("t1", "local draft");
      },
      cancel: () => { draftOpen = false; },
      dispose: () => { draftOpen = false; }
    };
    const remoteBoard = {
      ...baseBoard,
      revision: { documentId: "a", revisionId: "a-remote", parentRevisionId: "a-root", ancestors: ["a-root"], generation: 1 },
      elements: externalElements
    };
    const remoteRaw = JSON.stringify(remoteBoard);
    h.contents.set(h.files.a.path, remoteRaw);
    await h.view.checkExternalModify(h.files.a, h.view.boardSession.currentForFile(h.files.a));
    assert.equal(h.view.conflictDetected, true, `${label}: must enter conflict protection`);
    assert.equal(h.view.canSave, false);
    assert.equal(h.contents.get(h.files.a.path), remoteRaw, `${label}: external bytes untouched`);
    assert.ok(
      h.created.some((p) => JSON.parse(h.contents.get(p)).elements?.[0]?.text === "local draft"),
      `${label}: local conflict copy must contain latest draft`
    );
  }
  console.log("✓ B04 external Sync during active text draft preserves both remote and local draft copies");
}

// M20: IME composition defers blur/non-force commit until compositionend; force commit flushes immediately
{
  function makeMockNode(tag) {
    const listeners = new Map();
    return {
      tag, value: "", rows: 1, style: { setProperty() {} },
      classList: { add() {} },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, extra = {}) {
        for (const fn of [...(listeners.get(type) ?? [])]) {
          fn({ preventDefault() {}, stopPropagation() {}, ...extra });
        }
      },
      createEl(childTag) { return makeMockNode(childTag); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 64, height: 28 }; },
      focus() {}, blur() {}, setSelectionRange() {}, remove() {}
    };
  }
  const origDoc = harnessContext.document;
  const origWin = harnessContext.window;
  harnessContext.document = { ...origDoc, activeElement: null };
  harnessContext.window = {
    ...origWin,
    setTimeout: () => 0,
    requestAnimationFrame: (cb) => { cb(); return 0; }
  };
  try {
    const commits = [];
    const parent = {
      createDiv: () => makeMockNode("div"),
      createEl: (tag) => makeMockNode(tag),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
    };
    const overlay = new TextEditorOverlay(parent, {
      onCommit: (id, text) => commits.push({ id, text }),
      onCancel: () => {}
    });
    const textEl = {
      id: "t1", type: "text", variant: "text", text: "你好", x: 0, y: 0, width: 200, height: 60,
      fontSize: 20, color: "#111111", rotation: 0,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
    };
    overlay.open(textEl, { x: 0, y: 0, zoom: 1 });
    const ta = overlay.textarea;
    assert.equal(overlay.hasUnsavedDraft(), false);
    ta.dispatch("compositionstart");
    ta.value = "你好ni";
    assert.equal(overlay.hasUnsavedDraft(), true);
    ta.dispatch("blur");
    assert.equal(commits.length, 0, "M20: blur during IME composition must not commit prematurely");
    ta.value = "你好世界";
    ta.dispatch("compositionend");
    assert.deepEqual(commits, [{ id: "t1", text: "你好世界" }], "M20: compositionend must flush deferred commit with final text");

    // Force commit during composition (unload/background/conflict)
    overlay.open(textEl, { x: 0, y: 0, zoom: 1 });
    const ta2 = overlay.textarea;
    ta2.dispatch("compositionstart");
    ta2.value = "你好强制";
    overlay.commitAndClose(true);
    assert.deepEqual(commits.at(-1), { id: "t1", text: "你好强制" }, "force commit must flush immediately even mid-IME");
    console.log("✓ M20 IME composition defers blur commit until compositionend and force-flushes on unload/conflict");
  } finally {
    harnessContext.document = origDoc;
    harnessContext.window = origWin;
  }
}

// U01: mobile soft-keyboard visualViewport clamping keeps inline editor & done pill visible above keyboard
{
  function makeStyleMockNode(tag, styles = new Map()) {
    const listeners = new Map();
    return {
      tag, value: "", rows: 1, styles,
      style: { setProperty(k, v) { styles.set(k, v); } },
      classList: { add() {} },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, extra = {}) {
        for (const fn of [...(listeners.get(type) ?? [])]) {
          fn({ preventDefault() {}, stopPropagation() {}, ...extra });
        }
      },
      createEl(childTag) { return makeStyleMockNode(childTag); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 64, height: 28 }; },
      focus() {}, blur() {}, setSelectionRange() {}, remove() {}
    };
  }
  const origDoc = harnessContext.document;
  const origWin = harnessContext.window;
  const origMobile = harnessContext.platform.isMobile;
  const vpListeners = new Map();
  const mockViewport = {
    offsetTop: 0,
    height: 320,
    addEventListener(type, fn) {
      if (!vpListeners.has(type)) vpListeners.set(type, []);
      vpListeners.get(type).push(fn);
    },
    removeEventListener() {}
  };
  harnessContext.platform.isMobile = true;
  harnessContext.document = { ...origDoc, activeElement: null };
  harnessContext.window = {
    ...origWin,
    visualViewport: mockViewport,
    setTimeout: () => 0,
    requestAnimationFrame: (cb) => { cb(); return 0; }
  };
  try {
    const styles = new Map();
    const parent = {
      createDiv: () => makeStyleMockNode("div", styles),
      createEl: (tag) => makeStyleMockNode(tag, styles),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 })
    };
    const overlay = new TextEditorOverlay(parent, { onCommit: () => {}, onCancel: () => {} });
    const textEl = {
      id: "u01-t", type: "text", variant: "text", text: "Hello", x: 50, y: 600, width: 200, height: 80,
      fontSize: 18, color: "#111111", rotation: 0,
      createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
    };
    overlay.open(textEl, { x: 0, y: 0, zoom: 1 });
    overlay.reposition({ x: 0, y: 0, zoom: 1 });
    const y = Number.parseFloat(styles.get("--ib-editor-y"));
    const h = Number.parseFloat(styles.get("--ib-editor-h"));
    assert.ok(Number.isFinite(y) && Number.isFinite(h));
    assert.ok(y + h <= 320 - 12 - 44 + 0.01, `U01: editor bottom (${y + h}) + done pill must stay above visualViewport height 320`);

    // MAJOR-09: narrow 320px phone viewport clamps editor width & right edge inside viewport
    parent.getBoundingClientRect = () => ({ top: 0, width: 320, height: 568 });
    overlay.reposition({ x: 0, y: 0, zoom: 3 });
    const nx = Number.parseFloat(styles.get("--ib-editor-x"));
    const nw = Number.parseFloat(styles.get("--ib-editor-w"));
    assert.ok(Number.isFinite(nx) && Number.isFinite(nw));
    assert.ok(nw <= 320 - 24 + 0.01 && nx + nw <= 320 - 12 + 0.01, `MAJOR-09: narrow editor (${nx}, w=${nw}) must stay inside 320px viewport`);
    overlay.dispose();
    console.log("✓ U01 mobile TextEditorOverlay clamps above visualViewport soft keyboard");
  } finally {
    harnessContext.platform.isMobile = origMobile;
    harnessContext.document = origDoc;
    harnessContext.window = origWin;
  }
}

// BLOCKER-04: transient vault.read() failure during Sync check captures active text draft & recovers cleanly when readable again
{
  function makeDraftNode(tag) {
    const listeners = new Map();
    return {
      tag, value: "", rows: 1, style: { setProperty() {} },
      classList: { add() {} },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, extra = {}) {
        for (const fn of [...(listeners.get(type) ?? [])]) {
          fn({ preventDefault() {}, stopPropagation() {}, ...extra });
        }
      },
      createEl(childTag) { return makeDraftNode(childTag); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 64, height: 28 }; },
      focus() {}, blur() {}, setSelectionRange() {}, remove() {}
    };
  }
  const origDoc = harnessContext.document;
  const origWin = harnessContext.window;
  harnessContext.document = { ...origDoc, activeElement: null };
  harnessContext.window = {
    ...origWin,
    setTimeout: () => 0,
    requestAnimationFrame: (cb) => { cb(); return 0; }
  };
  try {
    const h = harness();
    const textBoard = JSON.parse(fixture("a"));
    textBoard.elements = [{
      id: "b04-t", type: "text", variant: "text", text: "原文", x: 0, y: 0, width: 200, height: 60,
      fontSize: 18, color: "#111111", rotation: 0,
      createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z"
    }];
    h.contents.set(h.files.a.path, JSON.stringify(textBoard));
    await h.view.onLoadFile(h.files.a);
    const session = h.view.boardSession.currentForFile(h.files.a);

    let rejectedDraft = null;
    const overlay = new TextEditorOverlay({
      createDiv: () => makeDraftNode("div"),
      createEl: (tag) => makeDraftNode(tag),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
    }, {
      onCommit: (id, nextText) => h.view.selectionActions.commitTextEdit(id, nextText),
      onCancel: () => {},
      onRejectedDraft: (draft) => {
        rejectedDraft = draft;
        h.view.preservedUncommittedDraft = draft;
      }
    });
    h.view.textEditorOverlay = overlay;
    overlay.open(h.view.data.elements[0], { x: 0, y: 0, zoom: 1 });
    overlay.textarea.value = "未提交草稿-B04";

    const origRead = h.view.app.vault.read;
    h.view.app.vault.read = async () => { throw new Error("transient io"); };
    await h.view.syncController.checkExternalModify(h.files.a, session);
    assert.equal(h.view.canSave, false, "BLOCKER-04: read failure must lock writes");
    assert.equal(h.view.syncController.transientReadError, true);
    assert.equal(h.view.preservedUncommittedDraft?.text, "未提交草稿-B04", "BLOCKER-04: draft must be captured before locking");

    // Non-force close while locked must keep editor open and NOT destroy draft
    const committed = overlay.commitAndClose(false);
    assert.equal(committed, false, "BLOCKER-04: rejected commit must return false");
    assert.equal(overlay.isActive(), true, "BLOCKER-04: non-force commit must keep editor open when rejected");
    assert.equal(rejectedDraft?.text, "未提交草稿-B04");

    // Closing the board while reads still fail MUST retain draft in unsavedRecovery
    let unloadThrew = false;
    try { await h.view.onUnloadFile(h.files.a); } catch { unloadThrew = true; }
    assert.equal(unloadThrew, true, "BLOCKER-04: failed readback during recovery copy must report failure");
    const retainedDraft = h.view.plugin.unsavedRecovery.list().find((s) => s.raw.includes("未提交草稿-B04"));
    assert.ok(retainedDraft, "BLOCKER-04: unsavedRecovery must preserve active draft when recovery copy readback fails");

    // Closing the board once vault.read recovers writes the recovery copy containing the draft
    h.view.app.vault.read = origRead;
    const hCopy = harness();
    hCopy.contents.set(hCopy.files.a.path, JSON.stringify(textBoard));
    await hCopy.view.onLoadFile(hCopy.files.a);
    const sCopy = hCopy.view.boardSession.currentForFile(hCopy.files.a);
    const overlayCopy = new TextEditorOverlay({
      createDiv: () => makeDraftNode("div"),
      createEl: (tag) => makeDraftNode(tag),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
    }, {
      onCommit: (id, nextText) => hCopy.view.selectionActions.commitTextEdit(id, nextText),
      onCancel: () => {},
      onRejectedDraft: (draft) => { hCopy.view.preservedUncommittedDraft = draft; }
    });
    hCopy.view.textEditorOverlay = overlayCopy;
    overlayCopy.open(hCopy.view.data.elements[0], { x: 0, y: 0, zoom: 1 });
    overlayCopy.textarea.value = "未提交草稿-B04-copy";
    const origReadCopy = hCopy.view.app.vault.read;
    hCopy.view.app.vault.read = async () => { throw new Error("transient io"); };
    await hCopy.view.syncController.checkExternalModify(hCopy.files.a, sCopy);
    hCopy.view.app.vault.read = origReadCopy;
    await hCopy.view.onUnloadFile(hCopy.files.a);
    const recoveryWithDraft = [...hCopy.contents.entries()].filter(([p, raw]) => p !== hCopy.files.a.path && raw.includes("未提交草稿-B04-copy"));
    assert.equal(recoveryWithDraft.length, 1, "BLOCKER-04: unload after read failure must persist uncommitted draft in recovery copy");

    // Recovery check: transient read failure unlocks when subsequent read returns unchanged lastSavedContent
    const h2 = harness();
    await h2.view.onLoadFile(h2.files.a);
    const s2 = h2.view.boardSession.currentForFile(h2.files.a);
    const origRead2 = h2.view.app.vault.read;
    h2.view.app.vault.read = async () => { throw new Error("transient io"); };
    await h2.view.syncController.checkExternalModify(h2.files.a, s2);
    assert.equal(h2.view.canSave, false);
    h2.view.app.vault.read = origRead2;
    await h2.view.syncController.checkExternalModify(h2.files.a, s2);
    assert.equal(h2.view.canSave, true, "BLOCKER-04: transient I/O error must recover when file becomes readable with identical content");
    assert.equal(h2.view.syncController.loadFailed, false);
    h.view.app.vault.read = origRead;
    console.log("✓ BLOCKER-04 Sync read failure preserves active draft & transient I/O error recovers cleanly");
  } finally {
    harnessContext.document = origDoc;
    harnessContext.window = origWin;
  }
}

// Issue #1 regression: opening/browsing/panning/zooming/fitting a v6 board produces 0 disk writes,
// rapid desktop edits coalesce to >= 2500ms, save-ok tracks ONLY real disk writes,
// content edit + camera move persist together in 1 write, and self external modify is counted.
{
  const h = harness();
  await h.view.onLoadFile(h.files.a);
  assert.equal(h.view.diagnostics.pluginLog.saveSuccessCount, 0, "Issue #1: initial load must NOT record fake save-ok");
  let w = 1000;
  let ht = 800;
  h.view.canvas = {
    isConnected: true,
    width: w,
    height: ht,
    get clientWidth() { return w; },
    get clientHeight() { return ht; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: ht }),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    focus() {},
    ownerDocument: { elementFromPoint: () => null }
  };
  h.view.viewport.zoomByStep(1);
  for (let i = 0; i < 5; i += 1) {
    h.view.viewport.onWheel({ preventDefault() {}, clientX: 400, clientY: 300, ctrlKey: i % 2 === 0, metaKey: false, deltaX: 25, deltaY: -40 });
  }
  h.view.viewport.fitContent();
  const makePtr = (type, id, x, y, t) => ({
    type, pointerId: id, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y, pressure: 0.5, timeStamp: t,
    shiftKey: false, ctrlKey: false, metaKey: false,
    preventDefault() {}, stopPropagation() {}, getCoalescedEvents: () => []
  });
  h.view.tool = "hand";
  h.view.onPointerDown(makePtr("pointerdown", 11, 100, 100, 1));
  h.view.onPointerMove(makePtr("pointermove", 11, 180, 160, 2));
  h.view.onPointerUp(makePtr("pointerup", 11, 180, 160, 3));
  assert.equal(h.view.dirty, false, "Issue #1: camera browse/zoom/fit/hand-pan must keep v6 board clean");
  assert.equal(h.view.syncController.saveTimer, 0, "Issue #1: camera-only actions must NOT arm saveTimer");
  assert.ok(h.view.diagnostics.pluginLog.cameraChangesSuppressed >= 4, "Issue #1: camera moves must increment suppressed counter");
  await h.view.onUnloadFile(h.files.a);
  assert.equal(h.writes.length, 0, "Issue #1: browse-only open+close must perform 0 disk writes");
  assert.equal(h.view.diagnostics.pluginLog.saveSuccessCount, 0, "Issue #1: 0 disk writes must keep saveSuccessCount=0");

  // A real content command can arrive while the same pointer is panning.
  const pan = harness();
  pan.view.canvas = h.view.canvas;
  const listeners = new Map();
  pan.view.app.vault.on = (name, cb) => { listeners.set(name, cb); return {}; };
  await pan.view.onOpen();
  const board = JSON.parse(fixture("b"));
  board.elements.push({ id: "n", type: "note", path: "Notes/old.md", x: 0, y: 0, width: 200, height: 100,
    rotation: 0, createdAt: board.updatedAt, updatedAt: board.updatedAt });
  pan.contents.set(pan.files.b.path, JSON.stringify(board));
  await pan.view.onLoadFile(pan.files.b);
  pan.view.tool = "hand";
  pan.view.onPointerDown(makePtr("pointerdown", 12, 100, 100, 4));
  pan.view.onPointerMove(makePtr("pointermove", 12, 160, 120, 5));
  listeners.get("rename")(Object.assign(new TestFile(), { path: "Notes/new.md", basename: "new", extension: "md" }), "Notes/old.md");
  pan.view.onPointerUp(makePtr("pointerup", 12, 160, 120, 6));
  assert.equal(pan.view.dirty, true, "pan must not swallow the note rebind");
  assert.equal(pan.view.hasPersistentContentDirty, true);
  await pan.view.onUnloadFile(pan.files.b);
  assert.equal(JSON.parse(pan.contents.get(pan.files.b.path)).elements[0].path, "Notes/new.md");
  assert.deepEqual(pan.writes, [pan.files.b.path]);

  // Reopen and verify desktop coalescing >= 2500ms, iOS >= 3000ms, queueSave routing (m1), and accurate save-ok logging
  await h.view.onLoadFile(h.files.a);
  const delays = [];
  const origSched = h.view.syncController.scheduleSave.bind(h.view.syncController);
  h.view.syncController.scheduleSave = (d) => { delays.push(d); };
  h.view.markDirty();
  h.view.scheduleSave(900);
  assert.equal(delays.at(-1), 2500, "Issue #1: desktop scheduleSave(900) must coalesce to >= 2500ms");
  h.view.syncController.queueSave();
  assert.equal(delays.at(-1), 2500, "m1: syncController.queueSave() must route through unified >=2500ms debounce");
  h.view.useIosTouchEvents = true;
  h.view.scheduleSave(900);
  assert.equal(delays.at(-1), 3000, "Issue #1: iOS scheduleSave(900) must coalesce to >= 3000ms");
  h.view.syncController.queueSave();
  assert.equal(delays.at(-1), 3000, "m1: iOS syncController.queueSave() must route through unified >=3000ms debounce");
  h.view.useIosTouchEvents = false;
  h.view.syncController.scheduleSave = origSched;

  // Content edit (with CJK text for UTF-8 byte verification) + camera pan + mid-save reason mutation (m3)
  h.view.data.camera.x = 77;
  h.view.data.elements.push({
    id: "txt-utf8", type: "text", variant: "text", text: "中文测试内容",
    x: 0, y: 0, width: 200, height: 60, fontSize: 18, color: "#111", rotation: 0,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
  });
  h.view.lastDirtyReason = "stroke";
  h.view.markCameraDirty();
  const { gate: writeGate, started: writeStarted } = h.delayWrite();
  const savingPromise = h.view.saveNow();
  await waitFor(writeStarted.promise, "m3 write start");
  h.view.lastDirtyReason = "edit";
  writeGate.resolve();
  assert.equal(await savingPromise, "saved");
  assert.equal(h.writes.length, 1, "Issue #1: content edit + camera move must persist in 1 write");
  assert.equal(JSON.parse(h.contents.get(h.files.a.path)).camera.x, 77);
  assert.equal(h.view.diagnostics.pluginLog.saveSuccessCount, 1, "Issue #1: real write increments saveSuccessCount to 1");
  const lastSaveEvent = h.view.diagnostics.pluginLog.orderedEntries().filter((e) => e.category === "save" && e.event === "save-ok").at(-1);
  assert.ok(lastSaveEvent?.detail.includes("reason=stroke"), `m3: save-ok must keep reason captured at save start (got ${lastSaveEvent?.detail})`);
  const loggedBytesMatch = lastSaveEvent?.detail.match(/bytes=(\d+)/);
  const actualSavedContent = h.contents.get(h.files.a.path);
  const expectedUtf8Bytes = new TextEncoder().encode(actualSavedContent).byteLength;
  assert.equal(Number(loggedBytesMatch?.[1]), expectedUtf8Bytes, "m3: save-ok bytes must equal exact UTF-8 byte length");
  assert.ok(expectedUtf8Bytes > actualSavedContent.length, "m3: CJK board UTF-8 bytes must exceed JS string length");

  // External modify with identical bytes increments ignored counter cleanly
  const session = h.view.boardSession.currentForFile(h.files.a);
  await h.view.syncController.checkExternalModify(h.files.a, session);
  assert.equal(h.view.diagnostics.pluginLog.externalModifyCount, 1);
  assert.equal(h.view.diagnostics.pluginLog.externalModifyIgnoredCount, 1);
  assert.equal(h.writes.length, 1);

  // m2: single-point conflict counting (exactly +1, never double-counted) & read error does not bump saveErrorCount
  const external = JSON.parse(h.contents.get(h.files.a.path));
  external.revision.revisionId = "diverged-m2";
  external.revision.ancestors = [];
  external.camera.x = 555;
  h.contents.set(h.files.a.path, JSON.stringify(external));
  await h.view.syncController.checkExternalModify(h.files.a, session);
  assert.equal(h.view.diagnostics.pluginLog.conflictCount, 1, "m2: conflict must be counted exactly once");
  assert.equal(h.view.diagnostics.pluginLog.saveErrorCount, 0, "m2: conflict must not bump saveErrorCount");
  console.log("✓ Issue #1 + m1/m2/m3 regression: 0 writes on browse, unified debounce, exact UTF-8 bytes/reason, single-point conflict count");
}
