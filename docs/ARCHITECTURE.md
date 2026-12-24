# Infinite Whiteboard Architecture

This document maps the layered module architecture of Infinite Whiteboard (`infinite-board`) after the full decomposition of `main.ts`, along with the invariants and recipes needed for safe continuous iteration.

## Layered Module Map

```text
main.ts                        # Thin Obsidian Plugin entrypoint (~90 lines)
src/
  plugin/                      # Plugin-level commands, settings, welcome guide
    commands.ts                # Command palette registrations
    settings.ts                # Settings merge & validation
    settings-tab.ts            # Obsidian PluginSettingTab
    welcome-service.ts         # Handwritten onboarding provisioning & emergency snapshot save
  view/                        # FileView coordinator and cohesive view controllers
    infinite-board-view.ts     # Thin Obsidian FileView + SHA-256 frozen Apple Pencil block
    board-sync-controller.ts   # Load/save, external Sync protection, conflict copies, title rename
    board-viewport-controller.ts # Camera zoom/pan, wheel/pinch, resize persistence, Zoom Pill
    selection-actions.ts       # Selection hit-test, clipboard, align/distribute/grid, lock/crop
    input-diagnostics-tracker.ts # Flight recorder, event-loop heartbeat, input/save metrics
    board-ui-builder.ts        # DOM assembly & event wiring for toolbar/panels/canvas
    board-keyboard-shortcuts.ts # Keyboard shortcut dispatch (Cmd/Ctrl combos, 1–7 tools)
  model/                       # Pure board data schema, repair, migration, visitor
  persistence/                 # Incremental JSON cache, atomic writes, session tokens, bundles
  history/                     # Undo/redo command history & memory budget
  rendering/                   # Scene bitmap cache, active stroke cache, spatial index, paper styles
  selection/                   # Pure geometry, hit testing, align/distribute/grid layout
  tools/                       # Eraser, Hold-to-Shape, laser tool, tool controller registry
  assets/                      # Image import, mipmap render tiers, health check, IO controller
  export/                      # Dimension clamping & pure-TS JPEG-to-PDF 1.4 export
  platform/                    # Stylus detection, input host isolation, phone finger drawing
  ui/                          # Toolbar, Apple Freeform popover menu, brush panel, modals, paste
  onboarding/                  # Welcome guide board builder & generated handwritten art
```

## Dependency Direction

- `main.ts` → `src/plugin/*`, `src/view/infinite-board-view.ts`
- `src/view/*` → domain layers (`model`, `persistence`, `history`, `rendering`, `selection`, `tools`, `assets`, `platform`, `ui`)
- **Zero circular imports**: no module under `src/` imports `main.ts`. `InfiniteBoardView` talks to the plugin exclusively through the `InfiniteBoardPluginHost` interface.

## Hard Invariants

1. **Zero-loss data compatibility (`SCHEMA_VERSION = 5`)**: Never silently rewrite or overwrite damaged or future-schema `.board` files. Legacy upgrades back up exact original bytes before writing.
2. **Apple Pencil input freeze**: Inside compiled `main.js`, the slice from `"  onCanvasPointerDown(event) {"` to `"  touchPoint(touch) {"` must keep exact SHA-256 `2D6203BF1484DBF7D47B1A8CC84E887F89C639C7ECA5A8286EA4352F951CB7B0` (enforced by `scripts/check-release.mjs` and `scripts/release-baseline.json`). Do not edit those lines without physical-iPad acceptance.
3. **Channel isolation**: Dev builds install only into `infinite-board-dev` via `npm run dev:install`. Never touch `infinite-board` (`public-release`) or user `data.json`.
4. **Performance & rendering baselines**: Preserve `npm run check` (15 foundation checks, `tsc --noEmit`, production `esbuild`, `release:check`), `npm run test:render` (pixel SHA-256 match), and `npm run test:ui` (desktop/tablet/phone Chromium regression).

## Extension Recipes

### Add a new Paper style or tone
1. Extend `PaperPattern` / `PaperTone` and defaults in `src/model/types.ts` and `src/plugin/settings.ts`.
2. Render the pattern in `src/rendering/paper-background.ts`.
3. Add a preview tile/chip in `src/ui/board-menu-panel.ts` and update `styles.css`.

### Add a new Tool
1. Extend `Tool` in `src/model/types.ts` and `planToolTransition` in `src/tools/registry.ts`.
2. Create a controller in `src/tools/` (register it in `InfiniteBoardView`'s `toolControllers`).
3. Add toolbar icon/metadata in `src/ui/creative-toolbar.ts` and shortcut key in `src/view/board-keyboard-shortcuts.ts`.

### Add a new BoardMenu action
1. Add the row/handler prop to `BoardMenuCallbacks` in `src/ui/board-menu-panel.ts`.
2. Wire it in `src/view/board-ui-builder.ts` (`BoardUiHost` → `InfiniteBoardView`).
3. Implement domain logic in a focused controller under `src/assets/`, `src/export/`, or `src/view/`.

### Add a new Export format
1. Add format option & pure serializer in `src/export/board-exporter.ts` (unit test in `tests/core.test.ts`).
2. Add the option in `ExportBoardModal` (`src/ui/board-modals.ts`).
3. Branch encoding in `BoardIoController.exportBoard` (`src/assets/board-io-controller.ts`).

### Add a new Element type (future schema bump)
Follow [ADDING_ELEMENTS.md](ADDING_ELEMENTS.md) and update `src/model/document-contract.ts`, `src/model/element-visitor.ts`, `src/persistence/serialization.ts`, and `src/rendering/canvas-painter.ts`.
