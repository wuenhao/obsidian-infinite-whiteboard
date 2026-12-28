# Infinite Whiteboard · 无限白板

**Apple Freeform, finally inside your vault.**  
**把苹果「无边记」装进 Obsidian —— 一张画板，iPad / Mac / Windows / 手机无缝续写。**

> **iPadOS · macOS · Windows · iOS · Android** · **100% Local-First** · **Zero Telemetry** · **ZH / EN (Follow Obsidian)**

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/hero-showcase.png" alt="Infinite Whiteboard hero showcase" width="100%">
</p>

---

### Auto Dark Paper & Crisp Dot Grids · 深色壁纸自动反色

Switch Obsidian to dark mode and your canvas follows — soft dark wallpaper, crisp dot grids, and automatic ink inversion **without touching a single byte of your `.board` file**.

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/showcase-dark-paper.png" alt="Light and dark paper comparison" width="100%">
</p>

---

### Silky Calligraphy & Instant Flowcharts · 丝滑手写与流程图

Real corner-safe calligraphy stabilization and speed taper. Pause half a second to snap wobbly strokes into crisp lines and shapes — or tap any `+` handle on the dockable shape bar to grow a diagram in seconds.

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/showcase-flow-ink.png" alt="Calligraphy brush panel and instant flowcharts" width="100%">
</p>

---

### Native to Obsidian · 笔记变卡片，画板嵌笔记

Drop any note onto a board as a live excerpt card. Embed any board back inside Markdown with `![[Your Board.board]]` — rendered natively in **Live Preview, Reading View, Page Preview hover, and Obsidian Canvas**, refreshing automatically on save with theme-aware ink inversion and zero extra PNG clutter.

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/showcase-obsidian-native.png" alt="Linked note cards and live Markdown embed preview" width="100%">
</p>

---

### One Board, Every Device · 多端自适应与灵活导出

Full **Chinese & English** UI (follows Obsidian automatically), adaptive toolbar scaling for every screen size, and **PNG / PDF export** straight to any Vault or local folder.

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/showcase-everywhere.png" alt="Cross-platform tablet, export modal, and phone views" width="100%">
</p>

---

## Highlights · 新版亮点

- **Writing & Brushes** — Fountain pen, ballpoint, highlighter, laser, partial/full eraser, **calligraphy ink engine (New)**, **6 favorite presets (New)** & **Hold-to-Shape (New)**.
- **Paper & Views** — Grid / crisp dots / ruled / plain, 3 densities, 5 light & dark tones, **auto dark ink inversion (New)**, **preset zoom stops + Fit to Screen + content-anchored minimap & bookmarks (New)**.
- **Diagrams & Notes** — **Dockable shape bar with 8 flowchart/arch shapes & 4-way `+` connectors (New)**, **sticky notes, text boxes & linked note cards (New)**, **live Markdown embeds (New)**.
- **Export & Controls** — **PNG / PDF to any Vault or local folder (New)**, **Copy Selection as HD Image (New)**, **ZH/EN with Follow Obsidian, adaptive toolbar size & Phone Reader-First mode with one-tap Quick Markup (New)**.

## Built to Protect Your Notes · 绝不丢笔记

- **100% Local-First** — No servers, no accounts, no telemetry, no network requests.
- **Zero Legacy Damage** — Opening legacy `.board` files performs zero writes. Schema v6 keeps continuous v1–v5 migration, immutable pre-migration backups, and locked legacy stroke rendering. *If you use Obsidian Sync, please update **all** devices before editing **any** existing `.board` file (editing any v5 board upgrades it to v6, which v0.4.84 opens as read-only recovery).*
- **Local Crash Recovery** — Local IndexedDB checkpoints (requires Obsidian 1.8.7+ with IndexedDB available; falls back to in-session memory recovery otherwise) and emergency session recovery protect unsaved strokes and uncommitted text drafts across crashes, forced closes, or disk write errors, saving verified recovery copies without ever overwriting original boards.
- **Sync Conflict Protection** — Parallel edits across devices are preserved as conflict copies instead of being silently overwritten.

## Quick Start · 3 步上手

1. Open **Settings → Community plugins → Browse**, search **Infinite Whiteboard**, install and enable.
2. Click the pen icon in the ribbon (or right-click any folder → **New infinite whiteboard**).
3. Write, drop screenshots or notes, draw flowcharts — everything saves locally as `.board` and syncs across devices.

> Need help or have an idea? Email **贤思齐** at [wuxiansiqi@gmail.com](mailto:wuxiansiqi@gmail.com).  
> Tip: Tap **Saved** (top-right corner) **5 times** inside any board to open the diagnostics panel, then tap **Copy**.

---

<details>
<summary>Development & License</summary>

Minimum Obsidian version: `1.5.0` · Supported: iPadOS, macOS, Windows, iOS, Android · Schema: `v6`

```bash
npm ci
npm run check
npm run dev
```

Architecture: [ARCHITECTURE.md](./docs/ARCHITECTURE.md) · Changelog: [CHANGELOG.md](./CHANGELOG.md) · License: [MIT](./LICENSE)

</details>
