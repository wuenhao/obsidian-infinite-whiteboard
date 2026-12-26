import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { chromium, webkit } from "playwright";
import esbuild from "esbuild";

const baseline = "02253e1";
async function bundle(old) {
  const result = await esbuild.build({ entryPoints: ["main.ts"], bundle: true, platform: "browser", format: "cjs", external: ["obsidian"], write: false, logLevel: "silent",
    plugins: old ? [{ name: "stable-source", setup(build) { build.onLoad({ filter: /\.ts$/ }, args => ({ contents: execFileSync("git", ["show", `${baseline}:${relative(process.cwd(), args.path)}`], { encoding: "utf8" }), loader: "ts" })); } }] : [] });
  return `${result.outputFiles[0].text}\nwindow.RenderView=InfiniteBoardView;window.RenderSettings=DEFAULT_SETTINGS;`;
}
const old = await bundle(true), current = await bundle(false);
const samples = JSON.parse(await readFile("tests/fixtures/stroke-display-reference.json", "utf8"));
const engine = process.env.UI_BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: "chrome", headless: true } : { headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  await page.setContent('<canvas width="800" height="600"></canvas>');
  await page.evaluate(() => {
    class Host { constructor() { this.app = { vault: {} }; } }
    window.module = { exports: {} };
    window.require = () => ({ Component: Host, FileView: Host, MarkdownRenderChild: Host, Modal: Host, Plugin: Host, PluginSettingTab: Host, Setting: Host, TFile: Host, TFolder: Host, Platform: { isIosApp: false }, normalizePath: path => path });
  });
  async function pixels(source) {
    await page.addScriptTag({ content: source });
    const data = await page.evaluate(async samples => {
      const canvas = document.querySelector("canvas"), context = canvas.getContext("2d");
      context.setTransform(1, 0, 0, 1, 0, 0); context.globalAlpha = 1;
      context.fillStyle = "#f7f7f5"; context.fillRect(0, 0, 800, 600);
      const view = new window.RenderView({}, { settings: structuredClone(window.RenderSettings) });
      for (let index = 0; index < samples.length; index++) for (const [column, tool] of ["pen", "ballpoint", "highlighter"].entries()) {
        context.save(); context.translate(40 + column * 240, 60 + index * 125); context.scale(2, 2);
        view.drawStroke(context, { id: `${index}-${tool}`, type: "stroke", tool, color: column === 2 ? "#ffd60a" : "#123456", size: column === 2 ? 12 : 3.6,
          opacity: column === 2 ? .32 : 1, brush: { kind: tool, color: column === 2 ? "#ffd60a" : "#123456", size: column === 2 ? 12 : 3.6, opacity: column === 2 ? .32 : 1, pressure: column === 2 ? "off" : "strong" }, points: samples[index].points });
        context.restore();
      }
      const zigzag = Array.from({ length: 40 }, (_, i) => ({ x: i * 2.2, y: i % 6 < 3 ? -6 : 6, pressure: 0.5, time: i * 4 }));
      context.save(); context.translate(40, 520);
      view.drawStroke(context, { id: "legacy-thick-zigzag", type: "stroke", tool: "pen", color: "#123456", size: 14, opacity: 1,
        brush: { kind: "pen", color: "#123456", size: 14, opacity: 1, pressure: "strong" }, points: zigzag });
      context.restore();
      context.save(); context.translate(320, 520); context.scale(2, 2);
      view.drawStroke(context, { id: "legacy-no-brush", type: "stroke", tool: "pen", color: "#123456", size: 4, opacity: 1, points: samples[0].points });
      context.restore();
      const source = document.createElement("canvas"); source.width = 80; source.height = 60;
      const drawing = source.getContext("2d"); drawing.fillStyle = "#38a"; drawing.fillRect(0, 0, 80, 60); drawing.fillStyle = "#fa2"; drawing.fillRect(20, 10, 30, 35);
      const image = new Image(); image.src = source.toDataURL(); await image.decode();
      view.boardAssets.get = () => image;
      view.drawImage(context, { id: "image", type: "image", path: "sample.png", x: 630, y: 440, width: 120, height: 90, rotation: 35, crop: { x: .1, y: .2, width: .7, height: .6 } });
      return canvas.toDataURL();
    }, samples);
    return createHash("sha256").update(data).digest("hex");
  }
  const before = await pixels(old), after = await pixels(current);
  assert.equal(after, before, "baseline and current strokes/cropped rotated image pixels differ");
  console.log(`✓ ${process.env.UI_BROWSER === "webkit" ? "WebKit" : "Chrome"} old/new stroke and transformed-image pixels match: ${after}`);
} finally { await browser.close(); }
