// Run after build. NODE_PATH must resolve Playwright; OBSIDIAN_ASAR supplies
// the installed host CSS. Only host APIs are stubbed; UI methods use main.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium, webkit } = require('playwright');
const baseline = process.argv.includes('--baseline');
const root = path.resolve(__dirname, '..');
const read = name => baseline ? execFileSync('git', ['show', `v0.4.49:${name}`], { cwd: root, encoding: 'utf8' }) : fs.readFileSync(path.join(root, name), 'utf8');
const archive = fs.readFileSync(process.env.OBSIDIAN_ASAR || '/Applications/Obsidian.app/Contents/Resources/obsidian.asar');
const header = JSON.parse(archive.subarray(16, 16 + archive.readUInt32LE(12)));
const entry = header.files['app.css'];
const start = 8 + archive.readUInt32LE(4) + Number(entry.offset);
const hostCSS = archive.subarray(start, start + entry.size).toString();
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'infinite-board-ui-'));

(async () => {
  const engine = process.env.UI_BROWSER === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(engine === chromium && process.env.UI_BROWSER !== 'chromium' ? { channel: 'chrome', headless: true } : { headless: true });
  try {
    for (const mode of ['tablet', 'desktop', 'phone']) {
      const context = await browser.newContext({ hasTouch: mode !== 'desktop', isMobile: mode !== 'desktop', deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewportSize({ width: 1024, height: 820 });
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><div class="infinite-board-view"></div></body>');
      await page.addStyleTag({ content: hostCSS });
      await page.addStyleTag({ content: read('styles.css') });
      await page.addStyleTag({ content: 'html,body{margin:0;width:100%;height:100%}.infinite-board-view{height:100%;background-image:linear-gradient(#e9e9e7 1px,transparent 1px),linear-gradient(90deg,#e9e9e7 1px,transparent 1px);background-size:20px 20px}' });
      await page.evaluate(({ mode, css }) => {
        window.testStylesUrl = URL.createObjectURL(new Blob([css], { type: 'text/css' }));
        document.body.className = `theme-light ${mode === 'desktop' ? '' : 'is-mobile'} is-${mode}`;
        const proto = HTMLElement.prototype;
        proto.empty = function () { this.replaceChildren(); };
        proto.setText = function (text) { this.textContent = text; };
        proto.addClass = function (name) { this.classList.add(name); };
        proto.removeClass = function (name) { this.classList.remove(name); };
        proto.toggleClass = function (name, on) { this.classList.toggle(name, on); };
        proto.createEl = function (tag, options = {}) {
          const el = document.createElement(tag);
          if (options.cls) el.className = options.cls;
          if (options.text) el.textContent = options.text;
          for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
          this.append(el); return el;
        };
        proto.createDiv = function (options) { return this.createEl('div', options); };
        proto.createSpan = function (options) { return this.createEl('span', options); };
        class Host {
          constructor() { this.contentEl = document.querySelector('.infinite-board-view'); this.app = { vault: { configDir: '.obsidian', adapter: { getResourcePath: () => window.testStylesUrl } } }; this.cleanups = []; }
          registerDomEvent(el, type, fn, options) { el.addEventListener(type, fn, options); this.register(() => el.removeEventListener(type, fn, options)); }
          register(fn) { this.cleanups.push(fn); }
          load() {}
          unload() { for (const cleanup of this.cleanups.splice(0)) cleanup(); }
          addAction(icon, label) {
            window.headerActionLabels ??= [];
            window.headerActionLabels.push(label);
            const button = document.createElement('button'); button.title = label; return button;
          }
        }
        window.module = { exports: {} };
        window.require = () => ({
          Component: Host, FileView: Host, MarkdownRenderChild: Host, Modal: Host, FuzzySuggestModal: Host, Plugin: Host, PluginSettingTab: Host, Setting: class {
            setName() { return this; }
            setDesc() { return this; }
            addDropdown() { return this; }
            addToggle() { return this; }
            addButton() { return this; }
          }, Notice: Host, TFile: Host, TFolder: Host,
          Platform: { isDesktop: mode === 'desktop', isTablet: mode === 'tablet', isPhone: mode === 'phone', isIosApp: mode !== 'desktop' },
          getLanguage: () => 'zh',
          normalizePath: p => p,
          setIcon(el, name) {
            const paths = {
              'move': 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
              'mouse-pointer-2': 'M4 3l7 18 3-7 7-3z',
              'chevron-down': 'M6 9l6 6 6-6',
              'chevron-right': 'M9 6l6 6-6 6',
              'pen-line': 'M12 20h9M4 16l-1 5 5-1L20 8l-4-4z',
              'x': 'M6 6l12 12M6 18L18 6',
              'minus': 'M5 12h14',
              'plus': 'M12 5v14M5 12h14',
              'maximize': 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3',
              'map': 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
              'moon': 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
              'sparkles': 'M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.4l-1.9-5.8L4 10.7l6.1-1.9z',
              'download': 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
              'image': 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8.5 8.5h.01M21 15l-5-5L5 21',
              'archive': 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
              'help-circle': 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
              'mail': 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
              'file-plus-2': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M12 18v-6M9 15h6',
              'settings': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
              'sticky-note': 'M21 9l-6-6H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM15 3v6h6',
              'activity': 'M22 12h-4l-3 9L9 3l-3 9H2'
            };
            el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name] || ''}"/></svg>`;
          }
        });
      }, { mode, css: read('styles.css') });
      await page.addScriptTag({ content: read('main.js') + '\nwindow.ViewUnderTest=InfiniteBoardView;window.SettingsUnderTest=DEFAULT_SETTINGS;' });
      await page.evaluate(baseline => {
        const view = new window.ViewUnderTest({}, { manifest: { id: 'infinite-board-dev' }, settings: structuredClone(window.SettingsUnderTest), saveSettings: async () => {}, refreshOpenViews: () => {} });
        const stubMethods = ['buildDiagnosticsPanel','buildSelectionToolbar','buildPastePanel','scheduleRender','scheduleDiagnostics','cancelSelection','resizeCanvas','updateDiagnostics','setSaveState','markDirty','traceInput'];
        if (baseline) stubMethods.push('buildCanvasPasteMenu');
        for (const name of stubMethods) view[name] = () => {};
        view.buildUi();
        window.statusUnderTest = view.statusEl;
        view.context.fillStyle = '#f7f7f5';
        view.context.fillRect(0,0,view.canvas.width,view.canvas.height);
        window.ui = view; view.setTool('highlighter', false);
      }, baseline);
      if (!baseline) {
        const protectedInput = await page.evaluate(() => {
          const view = window.ui;
          const before = JSON.stringify(view.data);
          view.canSave = false;
          window.ViewUnderTest.prototype.setSaveState.call(view, 'conflict', '本地内容已另存');
          const Pointer = view.canvas.ownerDocument.defaultView.PointerEvent;
          for (const type of ['pointerdown', 'pointermove', 'pointerup']) view.canvas.dispatchEvent(new Pointer(type, { pointerId: 901, pointerType: 'pen', button: 0, buttons: type === 'pointerup' ? 0 : 1, pressure: .7, clientX: 220, clientY: 220, bubbles: true }));
          view.deleteSelection(); view.duplicateSelection(); view.undo(); view.redo();
          const result = { unchanged: JSON.stringify(view.data) === before, status: view.statusEl.textContent };
          view.canSave = true;
          window.ViewUnderTest.prototype.setSaveState.call(view, 'saved');
          return result;
        });
        assert.equal(protectedInput.unchanged, true);
        assert.ok(protectedInput.status.includes('同步冲突'));
        await page.evaluate(() => window.ui.showCanvasPasteMenuAt({ x: 300, y: 250 }));
        const target = page.locator('.infinite-board-canvas-paste-target');
        const actions = page.locator('.infinite-board-canvas-paste-actions');
        assert.equal(await target.isVisible(), false, 'paste editor is hidden until clipboard fallback');
        assert.equal(await actions.isVisible(), true, 'all platforms show the Mac-style paste and close row');
        assert.deepEqual(await page.locator('.infinite-board-canvas-paste-actions').evaluate(el => [...el.children].map(child => child.className)), [
          'infinite-board-canvas-paste-action', 'infinite-board-canvas-paste-target', 'infinite-board-canvas-paste-dismiss'
        ]);
        assert.equal(await page.evaluate(() => window.headerActionLabels.includes('输入诊断')), false, 'diagnostics title action is hidden');
        if (mode === 'phone') {
          const liveLabels = () => page.evaluate(() => window.ui.headerActionEls.map(el => el.title));
          // 1. Default Phone Reader Mode (seamless app bg, 1 stable header icon, 0 top occlusion)
          assert.deepEqual(await liveLabels(), ['批注'], 'phone Reader Mode shows only Annotate in header');
          assert.equal(await page.locator('.infinite-board-toolbar').isVisible(), false, 'phone hides desktop stationery dock');
          assert.equal(await page.locator('.infinite-board-zoom-pill').isVisible(), false, 'phone hides permanent top zoom pill');
          assert.equal(await page.locator('.infinite-board-phone-title').isVisible(), true, 'phone shows inline title below header');
          await page.evaluate(() => window.ViewUnderTest.prototype.setSaveState.call(window.ui, 'saved'));
          assert.equal(await page.locator('.infinite-board-save-status').isVisible(), false, 'phone hides Saved pill in clean reading view');
          const readerDock = page.locator('.infinite-board-phone-reader-dock');
          assert.equal(await readerDock.isVisible(), true, 'phone Reader Mode shows bottom-right fit+minimap capsule');
          const dockBox = await readerDock.boundingBox();
          assert.ok(dockBox && dockBox.y + dockBox.height <= 820 - 110, `phone reader dock must clear 101pt floating bottom navbar: ${JSON.stringify(dockBox)}`);
          assert.equal(await readerDock.locator('[data-fit-content="true"]').isVisible(), true, 'phone reader dock includes fit button');
          assert.equal(await readerDock.locator('.infinite-board-minimap-toggle').isVisible(), true, 'phone reader dock includes minimap toggle');

          // Seamless background follows Obsidian app theme (light/dark), NOT paper.tone
          assert.equal(await page.evaluate(() => window.ui.contentEl.classList.contains('is-dark-canvas')), false, 'phone light theme keeps light seamless background');
          await page.evaluate(() => { document.body.classList.replace('theme-light', 'theme-dark'); window.ui.refreshPaperAppearance(); });
          assert.equal(await page.evaluate(() => window.ui.contentEl.classList.contains('is-dark-canvas')), true, 'phone dark theme switches to dark seamless background');
          await page.evaluate(() => { document.body.classList.replace('theme-dark', 'theme-light'); window.ui.refreshPaperAppearance(); });

          // Read-only pinch zoom must NOT dirty the board and should flash zoom toast
          if (!baseline && engine === chromium) {
            await page.evaluate(() => { window.ui.syncController.dirty = false; });
            const cdp = await context.newCDPSession(page);
            const before = await page.evaluate(() => window.ui.data.camera.zoom);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 180, id: 1 }, { x: 250, y: 180, id: 2 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 180, id: 1 }, { x: 300, y: 180, id: 2 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            const after = await page.evaluate(() => window.ui.data.camera.zoom);
            const dirtyAfterPinch = await page.evaluate(() => window.ui.syncController.dirty);
            assert.ok(after > before * 1.8, `phone pinch: ${before} -> ${after}`);
            assert.equal(dirtyAfterPinch, false, 'phone read-only pinch zoom must NOT mark board dirty');
            assert.equal(await page.locator('.infinite-board-phone-zoom-toast.is-visible').isVisible(), true, 'zoom toast flashes after pinch');
            await cdp.detach();
            console.log(`phone reader pinch: ${before} -> ${after}; clean read-only passed`);
          }

          // 2. Light Markup Mode (Option A: [pen|highlighter|eraser] | [4 colors] | [×], header stays ['批注'] highlighted)
          await page.evaluate(() => window.ui.setPhoneAnnotateMode(true));
          assert.deepEqual(await liveLabels(), ['批注'], 'phone header stays rock-solid with single Annotate icon');
          assert.equal(await page.evaluate(() => window.ui.headerActionEls[0].classList.contains('is-active')), true, 'Annotate icon highlights active while markup pill is open');
          assert.equal(await readerDock.isVisible(), false, 'reader dock hides during Annotate Mode');
          const annotateBar = page.locator('.infinite-board-phone-annotate-bar');
          assert.equal(await annotateBar.isVisible(), true, 'compact single-row annotate bar appears');
          const barBox = await annotateBar.boundingBox();
          assert.ok(barBox && barBox.height <= 48 && barBox.y + barBox.height <= 820 - 110, `annotate bar must be compact and clear 101pt navbar: ${JSON.stringify(barBox)}`);
          assert.equal(await annotateBar.locator('[data-phone-tool]').count(), 3, 'annotate bar has 3 quick tools');
          assert.equal(await annotateBar.locator('[data-phone-color]').count(), 4, 'annotate bar has 4 quick colors');
          assert.equal(await annotateBar.locator('[data-phone-action="insert"]').count(), 0, 'phone markup bar has no insert button');
          assert.equal(await annotateBar.locator('[data-phone-action="close"]').count(), 1, 'phone markup bar includes close × button');
          await annotateBar.locator('[data-phone-tool="highlighter"]').click();
          assert.equal(await page.evaluate(() => window.ui.tool), 'highlighter', 'clicking highlighter activates it');
          await annotateBar.locator('[data-phone-color="#ff3b30"]').click();
          assert.equal(await page.evaluate(() => window.ui.plugin.settings.brushes.highlighter.color), '#ff3b30', 'clicking color updates active brush');

          // Clicking × inside the markup pill restores Reader Mode cleanly
          await annotateBar.locator('[data-phone-action="close"]').click();
          assert.deepEqual(await liveLabels(), ['批注'], 'header stays single Annotate icon after closing');
          assert.equal(await page.evaluate(() => window.ui.headerActionEls[0].classList.contains('is-active')), false, 'Annotate icon un-highlights after closing');
          assert.equal(await page.evaluate(() => window.ui.tool), 'hand', 'closing pill restores non-drawing hand tool');
          assert.equal(await readerDock.isVisible(), true, 'closing pill restores reader dock');
          assert.equal(await annotateBar.isVisible(), false, 'closing pill hides annotate bar');

          // Verify 390px narrow phone width keeps everything in viewport
          await page.setViewportSize({ width: 390, height: 844 });
          await page.screenshot({ path: path.join(output, 'phone-reader-390.png') });
          const narrowDock = await readerDock.boundingBox();
          assert.ok(narrowDock && narrowDock.x >= 0 && narrowDock.x + narrowDock.width <= 390 && narrowDock.y + narrowDock.height <= 844 - 110, '390px reader dock fits cleanly');
          assert.deepEqual(errors, []);
          await context.close();
          continue;
        }
        assert.equal(await page.evaluate(() => window.headerActionLabels.includes('纸张与背景')), true, 'paper and background action is exposed in the top bar');
        assert.equal(await page.evaluate(() => window.headerActionLabels.includes('图形工具条')), true, 'shapes action is exposed in the top bar');
        assert.equal(await page.evaluate(() => window.headerActionLabels.includes('画板设置')), true, 'board settings menu action is exposed in the top bar');
        assert.equal(await page.evaluate(() => window.headerActionLabels.includes('适合内容')), false, 'fit-to-screen moved from top bar to bottom-right cluster');
        const menu = await page.locator('.infinite-board-canvas-paste-menu').boundingBox();
        assert.ok(menu.x >= 0 && menu.x + menu.width <= 1024 && menu.y >= 0 && menu.y + menu.height <= 820);
        assert.equal(await page.locator('.infinite-board-paste-panel').count(), 0, 'no second paste overlay');
        await page.screenshot({ path: path.join(output, `${mode}-paste.png`) });
        await page.evaluate(() => window.ui.showNativePasteTarget());
        assert.equal(await target.isVisible(), true, 'clipboard fallback stays in the same contextual control');
        assert.equal(await page.locator('.infinite-board-canvas-paste-action').isVisible(), false, 'fallback keeps the close button and replaces the paste label in place');
        assert.equal(await page.locator('.infinite-board-canvas-paste-dismiss').isVisible(), true);
        assert.equal(await actions.isVisible(), true);
        assert.equal(await page.locator('.infinite-board-canvas-paste-menu').count(), 1);
        await page.evaluate(() => window.ui.hideCanvasPasteMenu());
        await page.evaluate(() => window.ui.toggleInsertMenu());
        const insertMenu = page.locator('.infinite-board-insert-menu');
        assert.equal(await insertMenu.isVisible(), true, 'insert menu opens');
        const insertBox = await insertMenu.boundingBox();
        assert.ok(insertBox && insertBox.width <= 340 && insertBox.x >= 0 && insertBox.x + insertBox.width <= 1024 && insertBox.y >= 0 && insertBox.y + insertBox.height <= 820, 'insert menu stays compact and fits viewport');
        if (mode === 'phone') {
          const shapesEntry = insertMenu.locator('[data-insert="shapes"]');
          assert.equal(await shapesEntry.isVisible(), true, 'phone insert menu exposes shape palette entry');
          await shapesEntry.click();
          assert.equal(await page.locator('.infinite-board-shape-bar').isVisible(), true, 'clicking shape palette entry opens shape bar on phone');
          await page.evaluate(() => window.ui.hideShapeBar());
        } else {
          await page.evaluate(() => window.ui.hideInsertMenu());
        }
        assert.equal(await insertMenu.isVisible(), false, 'insert menu closes');
        await page.evaluate(() => window.ui.toggleBoardMenu());
        const boardMenu = page.locator('.infinite-board-canvas-menu[aria-label="画板设置"]');
        assert.equal(await boardMenu.isVisible(), true, 'board settings menu opens');
        if (mode === 'phone') {
          const paperEntry = boardMenu.locator('[data-action="open-paper"]');
          assert.equal(await paperEntry.isVisible(), true, 'phone board menu exposes paper and background entry');
          await paperEntry.click();
          assert.equal(await page.locator('.infinite-board-paper-menu').isVisible(), true, 'clicking paper entry opens paper menu on phone');
          await page.evaluate(() => { window.ui.hidePaperMenu(); window.ui.toggleBoardMenu(); });
        }
        const menuBox = await boardMenu.boundingBox();
        assert.ok(menuBox && menuBox.width <= 340 && menuBox.x >= 0 && menuBox.x + menuBox.width <= 1024 && menuBox.y >= 0 && menuBox.y + menuBox.height <= 820, 'board menu stays compact and fits viewport');
        const zoomPill = page.locator('.infinite-board-zoom-pill');
        assert.equal(await zoomPill.isVisible(), true, 'Freeform zoom pill is visible');
        const fitBtn = zoomPill.locator('[data-fit-content="true"]');
        assert.equal(await fitBtn.isVisible(), true, 'fit-to-screen button sits in bottom-right zoom pill');
        const zoomBox = await zoomPill.boundingBox();
        const dockBox = await page.locator('.infinite-board-toolbar').boundingBox();
        const overlapsDock = zoomBox.x < dockBox.x + dockBox.width && zoomBox.x + zoomBox.width > dockBox.x && zoomBox.y < dockBox.y + dockBox.height && zoomBox.y + zoomBox.height > dockBox.y;
        assert.equal(overlapsDock, false, 'zoom pill never overlaps bottom stationery dock');
        const beforeZoom = await page.evaluate(() => window.ui.data.camera.zoom);
        await zoomPill.locator('button[aria-label="放大画布"]').click();
        assert.ok((await page.evaluate(() => window.ui.data.camera.zoom)) > beforeZoom, 'zoom pill + button zooms in');
        await page.evaluate(() => { window.ui.data.camera.zoom = 1; window.ui.updateZoomPill(); });
        await page.screenshot({ path: path.join(output, `${mode}-board-menu.png`) });
        await page.evaluate(() => window.ui.togglePaperMenu());
        assert.equal(await boardMenu.isVisible(), false, 'opening paper menu closes board menu');
        const paperMenu = page.locator('.infinite-board-paper-menu[aria-label="纸张与背景"]');
        assert.equal(await paperMenu.isVisible(), true, 'paper and background menu opens');
        const paperBox = await paperMenu.boundingBox();
        assert.ok(paperBox && paperBox.width <= 340 && paperBox.x >= 0 && paperBox.x + paperBox.width <= 1024 && paperBox.y >= 0 && paperBox.y + paperBox.height <= 820, 'paper menu stays compact and fits viewport');
        await page.locator('[data-paper-pattern="dots"]').click();
        await page.locator('[data-paper-tone="warm"]').click();
        await page.locator('[data-paper-density="compact"]').click();
        assert.equal(await page.evaluate(() => window.ui.plugin.settings.paper.pattern), 'dots', 'paper pattern updates immediately from paper menu');
        assert.equal(await page.evaluate(() => window.ui.plugin.settings.paper.tone), 'warm', 'paper tone updates immediately from paper menu');
        assert.equal(await page.evaluate(() => window.ui.plugin.settings.paper.density), 'compact', 'paper density updates immediately from paper menu');
        await page.screenshot({ path: path.join(output, `${mode}-paper-menu.png`) });
        // Simulate Obsidian dark mode switch with followObsidianTheme enabled
        await page.evaluate(() => {
          document.body.className = 'theme-dark';
          window.ui.refreshPaperAppearance();
        });
        assert.equal(await page.evaluate(() => window.ui.contentEl.classList.contains('is-dark-canvas')), true, 'Obsidian theme-dark auto-switches canvas to dark wallpaper');
        await page.locator('[data-paper-tone="midnight"]').click();
        assert.equal(await page.evaluate(() => window.ui.plugin.settings.paper.darkTone), 'midnight', 'selecting midnight in dark mode updates darkTone');
        assert.equal(await page.evaluate(() => window.ui.plugin.settings.paper.tone), 'warm', 'light paper preference is preserved when choosing dark tone in dark mode');
        await page.evaluate(() => {
          const c = window.ui.canvas;
          const g = window.ui.context;
          g.fillStyle = '#161c26';
          g.fillRect(0, 0, c.width, c.height);
        });
        await page.screenshot({ path: path.join(output, `${mode}-dark-mode.png`) });
        // Switch back to light mode and verify saved light paper restores
        await page.evaluate(() => {
          document.body.className = 'theme-light';
          window.ui.refreshPaperAppearance();
          const c = window.ui.canvas;
          const g = window.ui.context;
          g.fillStyle = '#fbf7e9';
          g.fillRect(0, 0, c.width, c.height);
        });
        assert.equal(await page.evaluate(() => window.ui.contentEl.classList.contains('is-dark-canvas')), false, 'Obsidian theme-light restores light wallpaper');
        if (mode === 'desktop') await page.locator('canvas.infinite-board-canvas').click({ position: { x: 30, y: 30 } });
        else await page.frameLocator('.infinite-board-input-frame').locator('canvas').tap({ position: { x: 30, y: 30 } });
        assert.equal(await paperMenu.isVisible(), false, 'tapping canvas dismisses paper menu');
        await page.evaluate(() => { window.ui.plugin.settings.paper = { pattern: 'grid', tone: 'classic', followObsidianTheme: true, darkTone: 'dark' }; window.ui.refreshPaperAppearance(); });
        await page.evaluate(() => {
          for (let index = 0; index < 4; index += 1) window.statusUnderTest.click();
        });
        assert.equal(await page.locator('.infinite-board-diagnostics').isVisible(), false, 'diagnostics stays closed through four status taps');
        await page.evaluate(() => window.statusUnderTest.click());
        assert.equal(await page.locator('.infinite-board-diagnostics').isVisible(), true, 'fifth rapid status tap opens diagnostics');
        await page.evaluate(() => { for (let index = 0; index < 5; index += 1) window.statusUnderTest.click(); });
        assert.equal(await page.locator('.infinite-board-diagnostics').isVisible(), false, 'another five taps closes diagnostics');
        await page.evaluate(() => window.ui.hideCanvasPasteMenu());
        if (mode === 'tablet') {
          const directPaste = await page.evaluate(async () => {
            const view = window.ui;
            let requests = 0;
            const inputDocument = view.canvas.ownerDocument;
            const original = inputDocument.execCommand;
            inputDocument.execCommand = command => { if (command === 'paste') requests++; return true; };
            const touch = { pointerId: 77, pointerType: 'touch', clientX: 300, clientY: 250 };
            view.beginCanvasLongPress(touch);
            view.finishCanvasLongPress(touch); // a short tap is not paste
            const shortTap = requests;
            view.beginCanvasLongPress(touch);
            await new Promise(resolve => setTimeout(resolve, 575));
            const beforeRelease = requests;
            view.finishCanvasLongPress(touch); // direct request in the gesture
            const longPress = requests;
            view.beginCanvasLongPress(touch);
            view.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 250 }));
            view.finishCanvasLongPress(touch); // no second request after contextmenu
            const contextMenu = requests;
            view.beginCanvasLongPress({ ...touch, pointerType: 'pen' });
            view.finishCanvasLongPress(touch);
            view.beginCanvasLongPress(touch);
            view.updateCanvasLongPress({ ...touch, clientX: 325 });
            view.finishCanvasLongPress(touch);
            const afterDrag = requests;
            view.touchPointers.set(77, { x: 300, y: 250 });
            view.beginCanvasLongPress({ ...touch, pointerId: 78 }); // second finger cancels
            view.finishCanvasLongPress({ ...touch, pointerId: 78 });
            view.touchPointers.clear();
            view.releaseCanvasPasteProxy();
            inputDocument.execCommand = original;
            return { shortTap, beforeRelease, longPress, contextMenu, afterDrag, afterPinch: requests, menuHidden: view.canvasPasteMenu.hidden };
          });
        assert.deepEqual(directPaste, { shortTap: 0, beforeRelease: 0, longPress: 1, contextMenu: 2, afterDrag: 2, afterPinch: 2, menuHidden: true });
        const toolbarPaste = await page.evaluate(() => {
          const view = window.ui;
          const document = view.contentEl.ownerDocument;
          const original = document.execCommand;
          let requests = 0;
          document.execCommand = command => { if (command === 'paste') requests += 1; return true; };
          view.showCanvasPasteMenuAt({ x: 300, y: 250 });
          view.canvasPasteActions.querySelector('.infinite-board-canvas-paste-action').click();
          const focusedTarget = document.activeElement === view.canvasPasteTarget;
          const targetVisible = !view.canvasPasteTarget.hidden;
          const closeVisible = !view.canvasPasteActions.querySelector('.infinite-board-canvas-paste-dismiss').hidden;
          document.execCommand = original;
          return { requests, focusedTarget, targetVisible, closeVisible };
        });
        assert.deepEqual(toolbarPaste, { requests: 1, focusedTarget: true, targetVisible: true, closeVisible: true }, 'iPad Paste click invokes system paste from the toolbar gesture');
        const importedTypes = await page.evaluate(async () => {
          const view = window.ui;
          const previousImport = view.importImages;
          const hostDocument = view.contentEl.ownerDocument;
          const previousCommand = hostDocument.execCommand;
          let imported = [];
          let releaseImport;
          let menuHiddenWhenImportStarts = false;
          hostDocument.execCommand = command => {
            const event = new Event('paste', { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'clipboardData', { value: { files: [new File(['image'], 'sample.png', { type: 'image/png' })], items: [] } });
            view.canvasPasteTarget.dispatchEvent(event);
            return command === 'paste';
          };
          view.importImages = files => {
            imported = files.map(file => file.type);
            menuHiddenWhenImportStarts = view.canvasPasteMenu.hidden;
            return new Promise(resolve => { releaseImport = resolve; });
          };
          view.showCanvasPasteMenuAt({ x: 300, y: 250 });
          view.canvasPasteActions.querySelector('.infinite-board-canvas-paste-action').click();
          const hiddenBeforeStorageFinishes = menuHiddenWhenImportStarts;
          releaseImport();
          await new Promise(resolve => setTimeout(resolve, 0));
          view.importImages = previousImport;
          hostDocument.execCommand = previousCommand;
          return { imported, hiddenBeforeStorageFinishes, menuHidden: view.canvasPasteMenu.hidden };
        });
        assert.deepEqual(importedTypes, { imported: ['image/png'], hiddenBeforeStorageFinishes: true, menuHidden: true }, 'confirmed native paste closes the float before asynchronous image import');
          await page.evaluate(() => {
            const view = window.ui;
            const inputDocument = view.canvas.ownerDocument;
            const previousCommand = inputDocument.execCommand;
            inputDocument.execCommand = () => false;
            view.requestCanvasSystemPaste(300, 250);
            inputDocument.execCommand = previousCommand;
          });
          assert.equal(await page.locator('.infinite-board-canvas-paste-target').isVisible(), true, 'rejected command keeps the one-layer fallback');
          // Verify iPad favorite brush delete button is a sibling <button> with >= 24x24 hit target and deletes cleanly
          const presetCheck = await page.evaluate(() => {
            window.ui.hideCanvasPasteMenu();
            const wasHidden = window.ui.brushPanel.hidden;
            if (wasHidden) window.ui.toggleBrushPanel(false);
            const savedPresets = [...window.ui.plugin.settings.favoriteBrushes];
            const before = savedPresets.length;
            const chip = document.querySelector('.infinite-board-preset-chip');
            const applyBtn = chip?.querySelector('button.infinite-board-preset-apply');
            const removeBtn = chip?.querySelector('button.infinite-board-preset-remove');
            const rect = removeBtn?.getBoundingClientRect();
            const isNestedButton = Boolean(removeBtn?.parentElement?.tagName === 'BUTTON');
            if (removeBtn) removeBtn.click();
            const after = window.ui.plugin.settings.favoriteBrushes.length;
            window.ui.plugin.settings.favoriteBrushes = savedPresets;
            window.ui.renderBrushPanel();
            if (wasHidden && !window.ui.brushPanel.hidden) window.ui.toggleBrushPanel(false);
            return { before, after, hasApply: Boolean(applyBtn), isNestedButton, w: rect?.width ?? 0, h: rect?.height ?? 0 };
          });
          assert.equal(presetCheck.hasApply, true, 'favorite brush chip has dedicated apply button');
          assert.equal(presetCheck.isNestedButton, false, 'favorite brush remove button must NOT be nested inside another button');
          assert.ok(presetCheck.w >= 24 && presetCheck.h >= 24, `tablet preset remove hit target must be >= 24x24 (got ${presetCheck.w}x${presetCheck.h})`);
          assert.equal(presetCheck.after, presetCheck.before - 1, 'clicking preset remove button deletes the favorite brush');

          // Verify Apple Pencil stationary 560ms long-press shows Paste menu and discards accidental dot;
          // moving stroke or short tap must NOT open Paste menu.
          const penPasteCheck = await page.evaluate(async () => {
            const view = window.ui;
            const prevTool = view.tool;
            const wasHidden = view.brushPanel.hidden;
            view.hideCanvasPasteMenu();
            view.setTool('pen');
            const penDown = { pointerId: 88, pointerType: 'pen', clientX: 320, clientY: 260, button: 0, pressure: 0.5, timeStamp: 100 };
            // 1. Short tap does NOT open paste menu
            view.beginCanvasLongPress(penDown);
            view.finishCanvasLongPress(penDown);
            await new Promise(resolve => setTimeout(resolve, 600));
            const shortTapHidden = view.canvasPasteMenu.hidden;

            // 2. Moving stroke (> 8px) does NOT open paste menu
            view.beginCanvasLongPress({ ...penDown, pointerId: 89 });
            view.updateCanvasLongPress({ ...penDown, pointerId: 89, clientX: 340 });
            await new Promise(resolve => setTimeout(resolve, 600));
            const moveHidden = view.canvasPasteMenu.hidden;
            view.finishCanvasLongPress({ ...penDown, pointerId: 89 });

            // 3. Stationary 560ms Pencil hold opens Paste menu and removes accidental dot
            const countBefore = view.data.elements.length;
            view.currentStroke = { id: 'accidental-dot', type: 'stroke', tool: 'pen', color: '#111', size: 2, opacity: 1, points: [{ x: 10, y: 10, pressure: 0.5, time: 1 }] };
            view.data.elements.push(view.currentStroke);
            view.spatialIndex.upsert(view.currentStroke);
            view.beginCanvasLongPress({ ...penDown, pointerId: 90 });
            await new Promise(resolve => setTimeout(resolve, 600));
            const holdVisible = !view.canvasPasteMenu.hidden;
            const dotRemoved = view.currentStroke === null && view.data.elements.length === countBefore;
            view.finishCanvasLongPress({ ...penDown, pointerId: 90 });
            const stillVisibleAfterLift = !view.canvasPasteMenu.hidden;
            view.hideCanvasPasteMenu();
            view.setTool(prevTool);
            if (!wasHidden && view.brushPanel.hidden) view.toggleBrushPanel(false);
            else if (wasHidden && !view.brushPanel.hidden) view.toggleBrushPanel(false);
            return { shortTapHidden, moveHidden, holdVisible, dotRemoved, stillVisibleAfterLift };
          });
          assert.deepEqual(penPasteCheck, { shortTapHidden: true, moveHidden: true, holdVisible: true, dotRemoved: true, stillVisibleAfterLift: true }, 'Apple Pencil stationary long-press shows Paste menu without leaving a dot');
          const rapidPen = await page.evaluate(async () => {
            const view = window.ui;
            const prev = view.tool;
            const canvas = view.canvas;
            const win = canvas.ownerDocument.defaultView;
            const pen = (type, id, x) => new win.PointerEvent(type, {
              pointerId: id, pointerType: 'pen', button: 0, buttons: type === 'pointerup' ? 0 : 1,
              pressure: type === 'pointerup' ? 0 : 0.6, clientX: x, clientY: 180, bubbles: true, cancelable: true
            });
            const start = view.data.elements.length;
            view.setTool('pen', false);
            canvas.dispatchEvent(pen('pointerdown', 920, 200));
            // One coalesced excursion comes back inside the paste threshold before the outer event.
            const away = pen('pointermove', 920, 235);
            const back = pen('pointermove', 920, 201);
            Object.defineProperty(back, 'getCoalescedEvents', { value: () => [away, back] });
            canvas.dispatchEvent(back);
            canvas.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 201, clientY: 180 }));
            const retained = view.currentStroke?.points.length === 3 && view.canvasPasteMenu.hidden;
            canvas.dispatchEvent(pen('pointerup', 920, 201));
            view.setTool('eraser', false);
            canvas.dispatchEvent(pen('pointerdown', 921, 700));
            canvas.dispatchEvent(pen('pointerup', 921, 700));
            view.setTool('ballpoint', false);
            canvas.dispatchEvent(pen('pointerdown', 922, 320));
            canvas.dispatchEvent(pen('pointerup', 922, 320));
            // Missing pointerdown: an isolated stylus touch must finish exactly one stroke.
            for (const [type, x] of [['touchstart', 340], ['touchmove', 360], ['touchend', 362]]) {
              const touch = { identifier: 923, touchType: 'stylus', clientX: x, clientY: 180, force: 0.65 };
              const e = new win.Event(type, { bubbles: true, cancelable: true });
              Object.defineProperties(e, { changedTouches: { value: [touch] }, touches: { value: type === 'touchend' ? [] : [touch] } });
              canvas.dispatchEvent(e);
            }
            await new Promise(resolve => setTimeout(resolve, 610));
            const marks = view.data.elements.slice(start).map(el => el.points.length);
            view.setTool(prev, false);
            return { retained, marks, released: !view.currentStroke && view.penPointer === null && view.canvasPasteMenu.hidden };
          });
          assert.deepEqual(rapidPen, { retained: true, marks: [3, 1, 3], released: true }, 'coalesced ink survives contextmenu, eraser switch, tap and stylus fallback');
          await page.evaluate(() => window.ui.hideCanvasPasteMenu());
        }
      }
      const more = page.locator('.infinite-board-more-colors');
      await more.click();
      const colors = await page.locator('.infinite-board-color-cell').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor));
      const widthRatio = await page.locator('.infinite-board-range').evaluate(el => el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width);
      console.log(`${mode}: distinct grid colors=${new Set(colors).size}, slider width ratio=${widthRatio.toFixed(2)}`);
      if (!baseline) { assert.equal(new Set(colors).size, 48); assert.ok(widthRatio > .98); }
      await page.screenshot({ path: path.join(output, `${mode}-colors.png`) });
      await page.locator('.infinite-board-color-cell').nth(30).click();
      assert.equal(await more.getAttribute('aria-pressed'), 'true');
      await page.locator('[data-color]').nth(2).click();
      assert.equal(await more.getAttribute('aria-pressed'), 'false');
      await page.locator('button[data-tool="highlighter"]').click();
      if (!baseline) {
        const tipOffset = await page.evaluate(() => {
          const tip = document.querySelector('.infinite-board-stationery-tip').getBoundingClientRect();
          const body = document.querySelector('.infinite-board-stationery-ballpoint .infinite-board-stationery-object').getBoundingClientRect();
          return (tip.left+tip.width/2)-(body.left+body.width/2);
        });
        assert.ok(Math.abs(tipOffset)<.1,'ballpoint tip must be centered');
        const stationeryTops = await page.evaluate(() => [
          '.infinite-board-stationery-tip', '.infinite-board-stationery-nib',
          '.infinite-board-stationery-chisel', '.infinite-board-stationery-lens',
          '.infinite-board-stationery-rubber'
        ].map(selector => {
          const part = document.querySelector(selector);
          return part.getBoundingClientRect().top - part.closest('.infinite-board-stationery-object').getBoundingClientRect().top;
        }));
        assert.ok(Math.max(...stationeryTops)-Math.min(...stationeryTops)<.1,'inactive stationery tops must align');
        if (mode === 'phone') {
          assert.equal(await page.locator('.infinite-board-save-status').evaluate(el=>getComputedStyle(el).top),'94px');
          const phoneBoxes = await page.evaluate(() => {
            const box = sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
            return {
              zoom: box('.infinite-board-zoom-pill'),
              status: box('.infinite-board-save-status'),
              minimap: box('.infinite-board-minimap-toggle'),
              toolbar: box('.infinite-board-toolbar'),
              vh: window.innerHeight
            };
          });
          const overlaps = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
          assert.equal(overlaps(phoneBoxes.zoom, phoneBoxes.status), false, `phone zoom pill overlaps save status: ${JSON.stringify(phoneBoxes)}`);
          assert.equal(overlaps(phoneBoxes.status, phoneBoxes.minimap), false, `phone save status overlaps minimap toggle: ${JSON.stringify(phoneBoxes)}`);
          assert.equal(overlaps(phoneBoxes.zoom, phoneBoxes.minimap), false, `phone zoom pill overlaps minimap toggle: ${JSON.stringify(phoneBoxes)}`);
          assert.ok(phoneBoxes.status.right <= phoneBoxes.minimap.x - 6, `phone save status must sit left of minimap with >=6px gap: ${JSON.stringify(phoneBoxes)}`);
          assert.ok(phoneBoxes.toolbar.bottom <= phoneBoxes.vh - 110, `phone toolbar must clear 101pt real-device floating bottom navbar: ${JSON.stringify(phoneBoxes)}`);
        }
        assert.ok(await page.locator('.infinite-board-brush-panel').evaluate(el => el.getBoundingClientRect().width <= 289));
        for (const slider of await page.locator('.infinite-board-range').all()) assert.ok(await slider.evaluate(el => el.clientWidth / el.parentElement.clientWidth > .98));
        const size = page.getByRole('slider', { name: '粗细', exact: true });
        await size.fill('12');
        assert.equal(await page.locator('.infinite-board-brush-preview-stroke').evaluate(el => el.style.strokeWidth), '12px');
      }
      await page.screenshot({ path: path.join(output, `${mode}-brush.png`) });
      if (!baseline && mode === 'desktop') {
        await page.evaluate(() => { window.ui.setTool('pen', false); window.ui.toggleBrushPanel(false); });
        assert.equal(await page.locator('.infinite-board-brush-preview-canvas').isVisible(), true, 'pen brush panel shows live canvas preview');
        await page.screenshot({ path: path.join(output, `${mode}-pen-brush.png`) });
        await page.evaluate(() => { window.ui.setTool('highlighter', false); window.ui.toggleBrushPanel(false); });
      }
      if (!baseline && engine === chromium && mode !== 'desktop') {
        const cdp = await context.newCDPSession(page);
        const slider = await page.getByRole('slider', { name:'粗细', exact:true }).boundingBox();
        const y = slider.y + slider.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x:slider.x+20, y, id:1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{ x:slider.x+slider.width-20, y, id:1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
        assert.ok(Number(await page.getByRole('slider',{name:'粗细',exact:true}).inputValue()) > 50, 'finger range drag must update settings');
        await cdp.send('Input.dispatchMouseEvent', { type:'mousePressed', x:slider.x+20,y,button:'left',clickCount:1,pointerType:'pen' });
        await cdp.send('Input.dispatchMouseEvent', { type:'mouseMoved', x:slider.x+slider.width/2,y,button:'left',buttons:1,pointerType:'pen' });
        await cdp.send('Input.dispatchMouseEvent', { type:'mouseReleased', x:slider.x+slider.width/2,y,button:'left',clickCount:1,pointerType:'pen' });
        const size = Number(await page.getByRole('slider',{name:'粗细',exact:true}).inputValue());
        assert.ok(size > 25 && size < 40, 'pen range drag must update settings');
        if (mode === 'phone') {
          const before = await page.evaluate(() => window.ui.data.camera.zoom);
          await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:150,y:180,id:1},{x:250,y:180,id:2}]});
          await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:100,y:180,id:1},{x:300,y:180,id:2}]});
          await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
          const after = await page.evaluate(() => window.ui.data.camera.zoom);
          assert.ok(after > before * 1.8, `phone pinch: ${before} -> ${after}`);
          assert.equal(await page.locator('.infinite-board-brush-panel').isVisible(),false,'canvas touch closes panel');
          await page.locator('button[data-tool="highlighter"]').click();
          console.log(`phone pinch: ${before} -> ${after}; canvas dismissal passed`);
        }
        console.log(`${mode}: finger and pen slider drag passed`);
        await cdp.detach();
      }
      await page.locator('.infinite-board-brush-panel .infinite-board-panel-close').click();
      if (!baseline) {
        for (const tool of ['pen','ballpoint','laser','eraser','select']) {
          await page.locator(`button[data-tool="${tool}"]`).click();
          await page.locator(`button[data-tool="${tool}"]`).click();
          for (const slider of await page.locator('.infinite-board-range').all()) assert.ok(await slider.evaluate(el => el.clientWidth / el.parentElement.clientWidth > .98));
          await page.screenshot({ path:path.join(output, `${mode}-${tool}-settings.png`) });
          if (mode === 'desktop') await page.locator('canvas.infinite-board-canvas').click({position:{x:30,y:30}});
          else await page.frameLocator('.infinite-board-input-frame').locator('canvas').tap({position:{x:30,y:30}});
          assert.equal(await page.locator('.infinite-board-brush-panel').isVisible(),false,'canvas closes tool settings');
        }
        await page.locator('button[data-tool="highlighter"]').click();
      }
      for (const width of [1024, 610, 390, 320]) {
        await page.setViewportSize({ width, height: 820 });
        const measurements = await page.evaluate(() => {
          const rect = el => { const r = el.getBoundingClientRect(); return [r.width,r.height,r.left,r.right]; };
          const toolbar = document.querySelector('.infinite-board-toolbar');
          const rail = document.querySelector('.infinite-board-instrument-rail');
          return { dock:rect(toolbar), circles:[...document.querySelectorAll('.infinite-board-swatch-fill')].map(rect), controls:[...document.querySelectorAll('.infinite-board-navigation-tool,.infinite-board-toolbar-toggle')].map(rect), rail:[rail.clientWidth,rail.scrollWidth] };
        });
        if (!baseline) {
          assert.ok(measurements.dock[2] >= 0 && measurements.dock[3] <= width);
          assert.equal(measurements.circles.length, 6);
          for (const r of measurements.circles) assert.ok(Math.abs(r[0]-r[1]) < .01);
          for (const r of measurements.controls) for (const side of r.slice(0,2)) assert.ok(Math.abs(side-44*(mode === 'phone' ? .80 : 1)) < .01);
          if (width <= 390) assert.ok(measurements.rail[1] > measurements.rail[0] * 2);
        }
        await page.screenshot({ path:path.join(output, `${mode}-${width}.png`) });
        if (!baseline) {
          await more.click();
          const panel = await page.locator('.infinite-board-brush-panel').boundingBox();
          assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
          await page.locator('.infinite-board-brush-panel .infinite-board-panel-close').click();
        }
      }
      if (!baseline) {
        await page.evaluate(() => document.body.classList.replace('theme-light','theme-dark'));
        assert.equal(await page.locator('.infinite-board-swatch-fill').first().evaluate(el => getComputedStyle(el).outlineWidth),'1px');
        await page.screenshot({path:path.join(output,`${mode}-dark.png`)});
        await page.locator('.infinite-board-toolbar-toggle').click();
        const collapsed = await page.locator('.infinite-board-toolbar').boundingBox();
        assert.ok(Math.abs(collapsed.width-collapsed.height)<.01);
        assert.ok(collapsed.width <= 48);
        assert.deepEqual(errors, []);
      }
      await context.close();
    }
    console.log(`Screenshots: ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
